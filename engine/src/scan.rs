//! Finds every project, session and agent that Claude Code has left on this computer. Read only, no network.
use crate::util::{now, owned, re, read_json, user_home};
use serde_json::Value;
use std::collections::HashMap;
use std::fs::{self, DirEntry, File};
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const QUIET: f64 = 20.0 * 60.0; // seconds without news before a working agent is shown as quiet

pub fn claude_home() -> PathBuf {
    std::env::var_os("CLAUDE_CONFIG_DIR").filter(|x| !x.is_empty()).map_or_else(|| user_home().join(".claude"), PathBuf::from)
}
pub fn entries(d: &Path) -> impl Iterator<Item = DirEntry> + use<> {
    fs::read_dir(d).into_iter().flatten().flatten()
}

#[cfg(unix)]
fn alive(pid: i32) -> bool {
    // SAFETY: signal 0 sends nothing, it only asks whether the program exists
    unsafe { libc::kill(pid, 0) == 0 || std::io::Error::last_os_error().raw_os_error() == Some(libc::EPERM) }
}
#[cfg(windows)]
fn alive(pid: i32) -> bool {
    use windows_sys::Win32::{Foundation::CloseHandle, System::Threading::*};
    // SAFETY: the handle is checked before use and closed right after
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid as u32);
        if h.is_null() {
            return false;
        }
        let mut code = 0;
        let ok = GetExitCodeProcess(h, &mut code) != 0 && code == 259;
        CloseHandle(h);
        ok
    }
}

#[derive(Clone, Default, Debug)]
pub struct Open {
    pub status: Option<String>,
    pub name: Option<String>,
}
fn is_session(id: &str) -> bool {
    re!(r"^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$").is_match(id)
}
/// Sessions open right now. Only <pid>.json files are read.
fn open_sessions(home: &Path) -> HashMap<String, Open> {
    entries(&home.join("sessions")).filter(|e| re!(r"^[0-9]+\.json$").is_match(&e.file_name().to_string_lossy())).filter_map(|e| {
        let s = read_json(&e.path())?;
        let pid = i32::try_from(s["pid"].as_i64()?).ok().filter(|p| *p > 0)?;
        let id = owned(&s, "sessionId").filter(|id| is_session(id))?;
        alive(pid).then(|| (id, Open { status: owned(&s, "status"), name: owned(&s, "name") }))
    }).collect()
}

/// One trace on disk: a conversation, or an agent that a conversation sent.
#[derive(Clone, Default, Debug)]
pub struct Found {
    pub agent: bool,
    pub codex: bool,
    pub id: String,
    pub session: String,
    pub project: String,
    pub file: PathBuf,
    pub size: u64,
    pub updated: f64,
    pub open: Option<Open>,
    pub title: Option<String>,
    pub kind: Option<String>,
    pub model: Option<String>,
    pub call: Option<String>,
    pub finished: Option<bool>,
}
impl Found {
    pub fn key(&self) -> String {
        if self.agent { format!("{}.{}", self.session, self.id) } else { self.id.clone() }
    }
}

fn agent_files(dir: &Path, depth: usize, found: &mut Vec<(String, PathBuf)>) {
    for e in entries(dir) {
        let Ok(kind) = e.file_type() else { continue };
        let name = e.file_name().to_string_lossy().into_owned();
        if kind.is_file() && let Some(m) = re!(r"^agent-([A-Za-z0-9_-]+)\.jsonl$").captures(&name) {
            found.push((m[1].to_owned(), e.path()));
        } else if kind.is_dir() && depth < 3 {
            agent_files(&e.path(), depth + 1, found);
        }
    }
}
pub fn stat(f: &Path) -> Option<(u64, f64)> {
    let m = fs::metadata(f).ok()?;
    Some((m.len(), m.modified().ok()?.duration_since(UNIX_EPOCH).ok()?.as_secs_f64()))
}

/// Every session and agent, newest first. Looks at names and dates only: it does not open the traces.
pub fn scan(home: &Path) -> Vec<Found> {
    let (open, mut all) = (open_sessions(home), Vec::new());
    for p in entries(&home.join("projects")).filter(|p| p.file_type().is_ok_and(|t| t.is_dir())) {
        let project = p.file_name().to_string_lossy().into_owned();
        for e in entries(&p.path()) {
            let (name, Ok(kind)) = (e.file_name().to_string_lossy().into_owned(), e.file_type()) else { continue };
            let id = name.strip_suffix(".jsonl").unwrap_or(&name).to_owned();
            if !is_session(&id) {
                continue;
            }
            if kind.is_file() {
                if let Some((size, updated)) = stat(&e.path()) {
                    all.push(Found { open: open.get(&id).cloned(), id, project: project.clone(), file: e.path(), size, updated, ..Default::default() });
                }
            } else if kind.is_dir() {
                let mut files = Vec::new();
                agent_files(&e.path().join("subagents"), 0, &mut files);
                for (agent, file) in files {
                    let Some((size, updated)) = stat(&file) else { continue };
                    let m = read_json(&file.with_extension("meta.json")).unwrap_or(Value::Null);
                    all.push(Found {
                        agent: true, codex: false, id: agent, session: id.clone(), project: project.clone(), size, updated, open: open.get(&id).cloned(),
                        title: owned(&m, "description"), kind: owned(&m, "agentType"), model: owned(&m, "model"), call: owned(&m, "toolUseId"), finished: m["finished"].as_bool(), file,
                    });
                }
            }
        }
    }
    all.sort_by(|a, b| b.updated.total_cmp(&a.updated));
    all
}

/// The title Claude Code gave a session. It is written again and again, so the end of the file is enough.
pub fn session_title(file: &Path) -> Option<String> {
    let mut f = File::open(file).ok()?;
    let size = f.metadata().ok()?.len();
    f.seek(SeekFrom::Start(size.saturating_sub(256 * 1024))).ok()?;
    let mut buf = Vec::new();
    f.take(256 * 1024).read_to_end(&mut buf).ok()?;
    let (mut ai, mut custom) = (None, None);
    for d in String::from_utf8_lossy(&buf).lines().filter(|l| l.contains("-title\"")).filter_map(|l| serde_json::from_str::<Value>(l).ok()) {
        if d["type"] == "custom-title" {
            custom = owned(&d, "customTitle");
        } else if d["type"] == "ai-title" {
            ai = owned(&d, "aiTitle");
        }
    }
    custom.or(ai)
}

/// How an agent is doing: working, quiet, done, error, cut (its session closed before it finished) or unknown.
/// The last message does not tell: most agents that finish well end on a tool call. Claude Code's own mark does.
pub fn agent_state(f: &Found, failed: bool, ended: bool) -> &'static str {
    if failed {
        "error"
    } else if f.finished == Some(true) {
        "done"
    } else if f.open.is_some() {
        if f.finished.is_none() && ended { "done" } else if now() - f.updated > QUIET { "quiet" } else { "working" }
    } else if f.finished == Some(false) {
        "cut"
    } else if ended {
        "done"
    } else {
        "unknown" // older versions of Claude Code did not leave the mark
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn how_an_agent_is_doing() {
        let f = |open: bool, finished, updated| Found { agent: true, open: open.then(Open::default), finished, updated, ..Default::default() };
        assert_eq!(agent_state(&f(false, Some(true), 0.0), true, false), "error");
        assert_eq!(agent_state(&f(false, Some(true), 0.0), false, false), "done");
        assert_eq!(agent_state(&f(false, Some(false), 0.0), false, true), "cut");
        assert_eq!(agent_state(&f(false, None, 0.0), false, false), "unknown");
        assert_eq!(agent_state(&f(true, Some(false), now()), false, false), "working");
        assert_eq!(agent_state(&f(true, Some(false), 0.0), false, false), "quiet");
        assert_eq!(agent_state(&f(true, None, now()), false, true), "done");
        assert!(scan(Path::new("/nothing/here")).is_empty());
    }
}
