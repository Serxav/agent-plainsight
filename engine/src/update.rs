//! New versions: asks at most once a day which is the latest, and installs it when the person presses the button.
use crate::server::{VERSION, door_file};
use crate::util::{now, read_json, text, user_home, write_private};
use serde_json::json;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering::Relaxed};

const DAY: f64 = 86_400.0;
/// The installer travels inside: what runs is what was reviewed with this version, and it checks the fingerprints.
const INSTALLER: &str = if cfg!(windows) { include_str!("../../install.ps1") } else { include_str!("../../install.sh") };

/// How this program was installed, and so how it can be updated.
#[derive(Clone, PartialEq, Debug)]
pub enum Place {
    App(PathBuf),
    Command(PathBuf),
    Plugin,
    /// Built by hand: it never asks for new versions.
    Other,
}
/// Ask at the start: once the program has been replaced, the system may no longer know its path.
pub fn place() -> Place {
    std::env::current_exe().map_or(Place::Other, |e| place_of(&e, &user_home(), &door_file().with_file_name("")))
}
fn place_of(exe: &Path, home: &Path, own: &Path) -> Place {
    if let Some(app) = exe.ancestors().find(|a| a.extension().is_some_and(|x| x == "app")) {
        return Place::App(app.to_owned());
    }
    let same = |a: &Path, b: &Path| a == b || a.canonicalize().ok().is_some_and(|a| b.canonicalize().is_ok_and(|b| a == b));
    if same(exe, &home.join(".local/bin").join(if cfg!(windows) { "plainsight.exe" } else { "plainsight" })) {
        return Place::Command(exe.to_owned());
    }
    if exe.starts_with(own) { Place::Plugin } else { Place::Other }
}

fn parts(v: &str) -> Option<[u64; 3]> {
    let n: Vec<u64> = v.trim().split('.').map(str::parse).collect::<Result<_, _>>().ok()?;
    n.try_into().ok()
}
fn newer(a: &str, b: &str) -> bool {
    parts(a).zip(parts(b)).is_some_and(|(a, b)| a > b)
}
fn source() -> String {
    std::env::var("PLAINSIGHT_FROM").ok().filter(|x| !x.is_empty()).unwrap_or_else(|| "https://github.com/Serxav/agent-plainsight/releases/latest/download".into())
}

/// The latest version, only when it is newer than this one. Without a connection it says nothing.
pub fn latest() -> Option<String> {
    static ONE: Mutex<()> = Mutex::new(());
    static FAILED: AtomicU64 = AtomicU64::new(0);
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let file = door_file().with_file_name("update.json");
    let kept = read_json(&file).filter(|v| (0.0..DAY).contains(&(now() - v["at"].as_f64().unwrap_or(0.0)))).and_then(|v| text(&v, "latest").map(str::to_owned));
    let v = match kept {
        Some(v) => v,
        None if (now() as u64) < FAILED.load(Relaxed) + 3600 => return None,
        None => {
            let o = Command::new("curl").args(["-fsSL", "--max-time", "15", "--max-filesize", "100", &format!("{}/VERSION", source())]).stdin(Stdio::null()).output();
            let v = o.ok().filter(|o| o.status.success()).and_then(|o| String::from_utf8(o.stdout).ok()).map(|v| v.trim().to_owned()).filter(|v| parts(v).is_some());
            let Some(v) = v else {
                FAILED.store(now() as u64, Relaxed);
                return None;
            };
            let _ = write_private(&file, &json!({ "at": now(), "latest": v }).to_string());
            v
        }
    };
    newer(&v, VERSION).then_some(v)
}

/// Downloads the latest version and puts it in the place of this one. If anything fails, this one stays.
pub fn install(place: &Place, quiet: bool) -> Result<(), String> {
    let fail = |e: std::io::Error| e.to_string();
    let mut c;
    let mut script = None;
    if cfg!(windows) {
        let f = std::env::temp_dir().join(format!("plainsight-{}.ps1", std::process::id()));
        std::fs::write(&f, INSTALLER).map_err(fail)?;
        c = Command::new("powershell");
        c.args(["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File"]).arg(&f).stdin(Stdio::null());
        script = Some(f);
    } else {
        c = Command::new("sh");
        c.arg("-s").stdin(Stdio::piped());
    }
    if let Place::App(app) = place {
        c.env("PLAINSIGHT_APP", app);
    }
    if quiet {
        c.env("PLAINSIGHT_QUIET", "1").stdout(Stdio::null()).stderr(Stdio::piped());
    }
    let mut p = c.spawn().map_err(fail)?;
    if let Some(mut i) = p.stdin.take() {
        i.write_all(INSTALLER.as_bytes()).map_err(fail)?;
    }
    let o = p.wait_with_output().map_err(fail)?;
    if let Some(f) = script {
        let _ = std::fs::remove_file(f);
    }
    if o.status.success() { Ok(()) } else { Err(String::from_utf8_lossy(&o.stderr).trim().to_owned()) }
}

/// Becomes the new version, with the same address and key, so the open page goes on. Comes back only if it cannot.
pub fn again(exe: &Path, background: bool) {
    let mut c = Command::new(exe);
    c.args(["--again", if background { "--background" } else { "--no-open" }]);
    #[cfg(unix)]
    let _ = std::os::unix::process::CommandExt::exec(&mut c);
    #[cfg(not(unix))]
    if c.spawn().is_ok() {
        std::process::exit(0);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_a_newer_version_counts() {
        assert!(newer("0.1.10", "0.1.9") && newer("1.0.0", "0.9.9") && newer("0.2.0\n", "0.1.9"));
        for v in ["0.1.9", "0.1.8", "", "next", "1.0", "1.0.0-beta", "<html>", "9.9.9.9"] {
            assert!(!newer(v, "0.1.9"), "{v}");
        }
    }
    #[test]
    fn it_knows_how_it_was_installed() {
        let (home, own) = (Path::new("/h"), Path::new("/h/.agent-plainsight"));
        let at = |p: &str| place_of(Path::new(p), home, own);
        assert_eq!(at("/h/Applications/Agent Plainsight.app/Contents/MacOS/engine"), Place::App("/h/Applications/Agent Plainsight.app".into()));
        assert_eq!(at("/h/.agent-plainsight/engine-0.1.0/agent-plainsight-linux-x64"), Place::Plugin);
        assert_eq!(at("/h/dev/engine/target/release/agent-plainsight"), Place::Other);
        #[cfg(unix)]
        assert_eq!(at("/h/.local/bin/plainsight"), Place::Command("/h/.local/bin/plainsight".into()));
    }
}
