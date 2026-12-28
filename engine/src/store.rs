//! Keeps a short summary of every agent and conversation. Several readers share the work, so a huge history never blocks the window.
use crate::codex;
use crate::prices::Cost;
use crate::scan::{Found, agent_state, entries, scan, session_title};
use crate::trace::{Step, Trace};
use crate::util::{base, cut, len16, re};
use serde::Serialize;
use serde_json::{Value, json};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::time::{Duration, Instant};

const KEEP: usize = 6; // whole traces in memory
const TRAIL: usize = 120; // how many marks the small drawing of a job has at most

fn lane(kind: &str) -> Option<usize> {
    ["read", "web", "run", "write", "agent"].iter().position(|l| *l == if kind == "look" { "read" } else { kind })
}

/// The small drawing of a job: one letter per step, lane a-e, capital letter when it failed.
fn trail(steps: &[Step]) -> String {
    let marks: Vec<char> = steps.iter().filter_map(|s| lane(s.kind).map(|l| if s.error.is_some() { b"ABCDE"[l] } else { b"abcde"[l] } as char)).collect();
    if marks.len() <= TRAIL {
        return marks.into_iter().collect();
    }
    (0..TRAIL).map(|i| {
        let part = &marks[i * marks.len() / TRAIL..(i + 1) * marks.len() / TRAIL];
        *part.iter().find(|m| m.is_uppercase()).unwrap_or(&part[0]) // a failure is never hidden by its neighbours
    }).collect()
}

/// The last thing it said, without Markdown marks: what the person would read first.
fn said(steps: &[Step]) -> String {
    let Some(s) = steps.iter().rfind(|s| s.verb == "say") else { return String::new() };
    let x = re!(r"```[\s\S]*?(```|$)").replace_all(&s.what, " ");
    let x = re!(r"(?m)^\s*(#{1,6}|[-*•]|[0-9]+[.)])\s+").replace_all(&x, "");
    let x = re!(r"\*\*|`").replace_all(&x, "");
    let x = x.split_whitespace().collect::<Vec<_>>().join(" ");
    if len16(&x) <= 300 {
        return x;
    }
    format!("{}…", re!(r"\s+\S*$").replace(cut(&x, 300), ""))
}

#[derive(Serialize, Clone, Copy, PartialEq, Debug)]
pub struct Wall {
    pub n: usize,
    pub times: usize,
}
#[derive(PartialEq, Debug, Default)]
pub struct Doubts {
    pub red: Option<usize>,
    pub wall: Option<Wall>,
    pub blind: Option<usize>,
}
/// What deserves a look although the agent says it finished: its last tests failed, it kept hitting the same wall,
/// or it changed programs and never looked at whether they work.
pub fn doubts(steps: &[Step]) -> Doubts {
    let checks = |s: &Step| re!(r"(?i)test|spec\b|jest|check|verif|valid|prueba|comprob").is_match(&format!("{} {}", s.what, s.detail.as_deref().unwrap_or("")));
    // any later check that went well, under whatever name, clears it: better to stay silent than to accuse wrongly
    let red = steps.iter().rfind(|s| s.verb == "test" && s.end.is_some()).filter(|t| t.why == Some("tests")).map(|t| t.n)
        .filter(|n| !steps.iter().any(|s| s.n > *n && s.kind == "run" && s.end.is_some() && s.error.is_none() && checks(s)));
    let (mut same, mut wall) = (HashMap::new(), None::<Wall>);
    for s in steps.iter().filter(|s| s.error.is_some()) {
        let times = same.entry((s.verb, &s.what)).or_insert(0);
        *times += 1;
        if *times >= 4 && *times >= wall.map_or(0, |w| w.times) {
            wall = Some(Wall { n: s.n, times: *times });
        }
    }
    let code = |s: &Step| matches!(s.verb, "write" | "edit") && s.error.is_none() && s.target.as_deref().is_some_and(|t| re!(r"(?i)\.(m?[jt]sx?|cjs|py|rs|go|rb|php|java|kt|swift|c|cc|cpp|h|cs|vue|svelte|html|css|sql|sh)$").is_match(t));
    // it counts only when nothing at all was run, opened or looked at after the first change
    let blind = steps.iter().find(|s| code(s)).map(|s| s.n)
        .filter(|n| !steps.iter().any(|s| s.n > *n && (matches!(s.kind, "run" | "look" | "web" | "agent") && s.verb != "gear")))
        .and_then(|_| steps.iter().rfind(|s| code(s))).map(|s| s.n);
    Doubts { red, wall, blind }
}

fn notes(dir: &Path, depth: usize, found: &mut Vec<PathBuf>) {
    for e in entries(dir) {
        let Ok(kind) = e.file_type() else { continue };
        if found.len() >= 200 {
            return;
        }
        if kind.is_file() && e.file_name().to_string_lossy().ends_with(".md") {
            found.push(e.path());
        } else if kind.is_dir() && depth < 3 {
            notes(&e.path(), depth + 1, found);
        }
    }
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Definition {
    #[serde(rename = "type")]
    pub kind: String,
    pub about: String,
    pub model: Option<String>,
    pub tools: Option<Vec<String>>,
    pub guides: Vec<String>,
    pub body: String,
    pub project: Option<String>,
}
/// One agent as its author wrote it: a short header between --- lines, then its instructions.
pub fn definition(file: &Path) -> Option<Definition> {
    if std::fs::metadata(file).ok()?.len() > 500_000 {
        return None;
    }
    let all = String::from_utf8_lossy(&std::fs::read(file).ok()?).into_owned();
    let m = re!(r"^\x{FEFF}?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$").captures(&all)?;
    let (mut head, mut key) = (HashMap::<String, String>::new(), None::<String>);
    for l in m[1].lines() {
        if let Some(k) = re!(r"^([A-Za-z0-9_-]+):\s*(.*)$").captures(l) {
            key = Some(k[1].to_owned());
            head.insert(k[1].to_owned(), if re!(r"^[|>][+-]?$").is_match(&k[2]) { String::new() } else { k[2].to_owned() });
        } else if let Some(k) = &key && re!(r"^\s+\S").is_match(l) {
            let item = re!(r"^\s*-\s").is_match(l);
            let x = head.entry(k.clone()).or_default();
            x.push(if item { ',' } else { ' ' });
            x.push_str(re!(r"^-\s+").replace(l.trim(), "").as_ref());
        }
    }
    let plain = |s: &str| {
        let s = s.trim();
        let quoted = s.len() > 1 && ((s.starts_with('"') && s.ends_with('"')) || (s.starts_with('\'') && s.ends_with('\'')));
        if quoted { s[1..s.len() - 1].trim() } else { s }.to_owned()
    };
    let get = |k: &str| plain(head.get(k).map_or("", String::as_str));
    let items = |k: &str, max| { let s = get(k); s.strip_prefix('[').unwrap_or(&s).trim_end_matches(']').split(',').map(plain).filter(|x| !x.is_empty()).take(max).collect::<Vec<_>>() };
    let kind = Some(get("name")).filter(|n| !n.is_empty())?;
    Some(Definition {
        kind, about: cut(&get("description").replace("\\n", " "), 600).to_owned(), model: Some(get("model")).filter(|x| !x.is_empty()),
        tools: head.contains_key("tools").then(|| items("tools", 80)), guides: items("skills", 40), body: cut(m[2].trim(), 30_000).to_owned(), project: None,
    })
}

#[derive(Serialize, Clone)]
pub struct Fail {
    pub n: usize,
    pub t: f64,
    pub verb: &'static str,
    pub what: String,
    pub why: &'static str,
}
#[derive(Serialize, Clone)]
pub struct Last {
    verb: &'static str,
    what: String,
    kind: &'static str,
}
struct Money {
    id: String,
    t: f64,
    tokens: f64,
    model: String,
    cost: Cost,
}
type Stamp = (u64, f64, Option<bool>, Option<String>);

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Row {
    pub key: String,
    pub kind: &'static str,
    pub by: &'static str,
    pub session: Option<String>,
    pub call: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub sent: Vec<String>, // the agents this agent sent, by their call
    pub api_error: Option<String>,
    pub title: Option<String>,
    pub task: String,
    #[serde(rename = "type")]
    pub agent: Option<String>,
    pub model: Option<String>,
    pub project: String,
    pub start: Option<f64>,
    pub end: Option<f64>,
    pub updated: f64,
    pub active: f64,
    pub steps: usize,
    pub counts: [usize; 5],
    pub files: usize,
    pub fails: Vec<Fail>,
    pub trail: String,
    pub last: Option<Last>,
    pub said: String,
    pub red: Option<usize>,
    pub wall: Option<Wall>,
    pub blind: Option<usize>,
    pub usd: f64,
    pub tokens: f64,
    pub memory: f64,
    pub guides: usize,
    pub priced: bool,
    pub state: &'static str,
    #[serde(skip)]
    stamp: Stamp,
    #[serde(skip)]
    ended: bool,
    #[serde(skip)]
    cwd: Option<String>,
    #[serde(skip)]
    money: Arc<Vec<Money>>,
    #[serde(skip)]
    rev: u64,
}

fn state_of(f: &Found, agent: bool, failed: bool, ended: bool) -> &'static str {
    if f.codex {
        return codex::state(f, failed, ended);
    }
    if f.agent {
        return agent_state(f, failed, ended);
    }
    match &f.open {
        Some(o) => if o.status.as_deref() == Some("busy") { "working" } else { "open" },
        None if failed => "error",
        None if agent && !ended => "cut", // an agent started by itself always closes with an answer
        None => "done",
    }
}
fn stamp(f: &Found) -> Stamp {
    (f.size, f.updated, f.finished, f.title.clone())
}

fn summary(key: String, f: &Found, t: &Trace) -> Row {
    let (mut counts, mut files, mut fails) = ([0; 5], HashSet::new(), Vec::new());
    for s in &t.steps {
        if let Some(l) = lane(s.kind) {
            counts[l] += 1;
        }
        if let (Some(e), None) = (&s.target, &s.error) && s.kind == "write" {
            files.insert(e);
        }
        if s.error.is_some() {
            fails.push(Fail { n: s.n, t: s.t, verb: s.verb, what: s.what.clone(), why: s.why.unwrap_or("other") });
        }
    }
    let (d, agent) = (doubts(&t.steps), f.agent || t.agent.is_some());
    let project = t.cwd.as_deref().map_or("", base);
    Row {
        kind: if agent { "agent" } else { "session" }, by: if f.codex { "codex" } else { "claude" }, session: f.agent.then(|| f.session.clone()), call: f.call.clone(), sent: if agent { t.steps.iter().filter(|s| s.kind == "agent").filter_map(|s| s.id.clone()).collect() } else { Vec::new() }, api_error: t.api_error.clone(),
        title: if f.agent || f.codex { f.title.clone() } else { session_title(&f.file).or_else(|| f.open.as_ref()?.name.clone()) }, task: cut(&t.task, 240).to_owned(),
        agent: f.kind.clone().or_else(|| t.agent.clone()).or_else(|| f.agent.then(|| "general-purpose".to_owned())), model: t.model.clone().or_else(|| f.model.clone()),
        project: if project.is_empty() { &f.project } else { project }.to_owned(), start: t.first, end: t.last, updated: f.updated, active: t.active(), steps: t.steps.len(), counts, files: files.len(), fails,
        trail: trail(&t.steps), last: t.steps.iter().rfind(|s| s.kind != "you").map(|s| Last { verb: s.verb, what: cut(&s.what, 160).to_owned(), kind: s.kind }), said: said(&t.steps),
        red: d.red, wall: d.wall, blind: d.blind, usd: t.usd(), tokens: t.answers.iter().map(|a| a.prompt + a.out).sum(), memory: t.answers.last().map_or(0.0, |a| a.prompt),
        guides: t.steps.iter().filter(|s| s.verb == "skill").count(), priced: t.priced(), state: state_of(f, agent, t.api_error.is_some(), t.ended), stamp: stamp(f), ended: t.ended, cwd: t.cwd.clone(),
        money: Arc::new(t.answers.iter().map(|a| Money { id: a.id.clone(), t: a.t, tokens: a.prompt + a.out, model: a.model.clone(), cost: a.cost }).collect()), rev: 0, key,
    }
}

type Shared = Arc<Mutex<Trace>>;
#[derive(Default)]
struct Inner {
    rows: BTreeMap<String, Arc<Row>>,
    traces: Vec<(String, Shared)>, // the most recent last
    queue: Vec<Found>,             // the newest last: the next one to read
    reading: HashSet<String>,
    rev: u64,
    gone: u64,
    total: usize,
    team: Option<(Instant, Vec<Definition>)>,
    stop: bool,
}
impl Inner {
    fn keep(&mut self, key: &str, t: &Shared) {
        self.traces.retain(|(k, _)| k != key);
        self.traces.push((key.to_owned(), t.clone()));
        if self.traces.len() > KEEP {
            self.traces.remove(0);
        }
    }
    fn cached(&self, key: &str) -> Option<Shared> {
        self.traces.iter().find(|(k, _)| k == key).map(|(_, t)| t.clone())
    }
}

pub struct Store {
    home: PathBuf,
    codex: Option<PathBuf>,
    inner: Mutex<Inner>,
    news: Condvar,
}
/// A reader that broke must not take the window down with it.
fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl Store {
    pub fn start(home: PathBuf, codex: Option<PathBuf>, every: Duration) -> Arc<Store> {
        let s = Arc::new(Store { home, codex, inner: Mutex::new(Inner { rev: 1, ..Default::default() }), news: Condvar::new() });
        s.refresh();
        let me = s.clone();
        std::thread::spawn(move || {
            while !lock(&me.inner).stop {
                std::thread::sleep(every);
                me.refresh();
            }
        });
        let readers = std::thread::available_parallelism().map_or(1, |n| n.get() / 2).clamp(1, 4); // never the whole computer
        for _ in 0..readers {
            let me = s.clone();
            std::thread::spawn(move || me.work());
        }
        s
    }
    pub fn stop(&self) {
        lock(&self.inner).stop = true;
        self.news.notify_all();
    }

    fn files(&self) -> Vec<Found> {
        let mut all = scan(&self.home);
        if let Some(c) = &self.codex {
            all.extend(codex::scan(c));
            all.sort_by(|a, b| b.updated.total_cmp(&a.updated));
        }
        all
    }

    /// Looks for new or changed files. Opening none of them, it is cheap enough to repeat every two seconds.
    fn refresh(&self) {
        let files = self.files();
        let mut i = lock(&self.inner);
        let seen: HashSet<String> = files.iter().map(Found::key).collect();
        i.total = files.len();
        let mut queue = Vec::new();
        for f in files {
            let key = f.key();
            match i.rows.get(&key) {
                Some(r) if r.stamp == stamp(&f) => {
                    let s = state_of(&f, r.kind == "agent", r.api_error.is_some(), r.ended);
                    if s != r.state {
                        let mut r = Row::clone(r);
                        i.rev += 1;
                        (r.state, r.rev) = (s, i.rev);
                        i.rows.insert(key, Arc::new(r));
                    }
                }
                _ if i.reading.contains(&key) => {}
                _ => queue.push(f),
            }
        }
        queue.reverse();
        i.queue = queue;
        let gone: Vec<String> = i.rows.keys().filter(|k| !seen.contains(*k)).cloned().collect();
        for k in gone {
            i.rows.remove(&k);
            i.traces.retain(|(x, _)| *x != k);
            i.rev += 1;
            i.gone = i.rev;
        }
        drop(i);
        self.news.notify_all();
    }

    fn work(&self) {
        loop {
            let mut i = lock(&self.inner);
            let f = loop {
                if i.stop {
                    return;
                }
                match i.queue.pop() {
                    Some(f) => break f,
                    None => i = self.news.wait(i).unwrap_or_else(|e| e.into_inner()),
                }
            };
            let key = f.key();
            i.reading.insert(key.clone());
            let t = i.cached(&key).unwrap_or_else(|| Arc::new(Mutex::new(Trace::new(&f.file, !f.agent))));
            drop(i);
            let done = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                let mut t = lock(&t);
                t.poll(u64::MAX);
                summary(key.clone(), &f, &t)
            }));
            let mut i = lock(&self.inner);
            i.reading.remove(&key);
            if let Ok(mut row) = done {
                i.keep(&key, &t);
                i.rev += 1;
                row.rev = i.rev;
                i.rows.insert(key, Arc::new(row));
            }
        }
    }

    pub fn rows(&self) -> Vec<Arc<Row>> {
        lock(&self.inner).rows.values().filter(|r| r.steps > 0).cloned().collect()
    }
    pub fn row(&self, key: &str) -> Option<Arc<Row>> {
        lock(&self.inner).rows.get(key).cloned()
    }

    /// What changed after `since`. Conversations where nothing happened are left out.
    pub fn list(&self, since: u64) -> Value {
        let i = lock(&self.inner);
        let since = if i.gone > since { 0 } else { since }; // a job went away: the window needs the whole list again
        let rows: Vec<Arc<Row>> = i.rows.values().filter(|r| r.rev > since && r.steps > 0).cloned().collect();
        let head = json!({ "rev": i.rev, "all": since == 0, "pending": i.queue.len() + i.reading.len(), "total": i.total });
        drop(i);
        let mut out = head;
        out["rows"] = json!(rows.iter().map(|r| &**r).collect::<Vec<_>>());
        out
    }

    /// Money by day, row and model: [day, key, dollars, tokens, model, going over it again, new, written].
    /// Continued conversations repeat old answers: each one is paid once, where it appeared first.
    pub fn spend(&self) -> Vec<Value> {
        let mut rows: Vec<Arc<Row>> = lock(&self.inner).rows.values().cloned().collect();
        rows.sort_by(|a, b| a.start.unwrap_or(0.0).total_cmp(&b.start.unwrap_or(0.0)));
        let (here, mut seen, mut out) = (jiff::tz::TimeZone::system(), HashSet::new(), Vec::new());
        for r in &rows {
            let mut days: Vec<(String, &str, Cost, f64)> = Vec::new();
            for m in r.money.iter().filter(|m| seen.insert(m.id.as_str())) {
                let day = jiff::Timestamp::from_second(m.t as i64).map_or_else(|_| String::new(), |d| here.to_datetime(d).date().to_string());
                let at = days.iter().position(|d| d.0 == day && d.1 == m.model).unwrap_or_else(|| {
                    days.push((day, &m.model, Cost::default(), 0.0));
                    days.len() - 1
                });
                let d = &mut days[at];
                d.2.again += m.cost.again;
                d.2.new += m.cost.new;
                d.2.out += m.cost.out;
                d.3 += m.tokens;
            }
            out.extend(days.iter().map(|(day, model, c, n)| json!([day, r.key, c.total(), n, model, c.again, c.new, c.out])));
        }
        out
    }

    /// The whole trace of one row, up to date.
    pub fn trace(&self, key: &str) -> Option<Shared> {
        let cached = lock(&self.inner).cached(key);
        let t = match cached {
            Some(t) => t,
            None => {
                let f = self.files().into_iter().find(|f| f.key() == key)?;
                Arc::new(Mutex::new(Trace::new(&f.file, !f.agent)))
            }
        };
        lock(&t).poll(u64::MAX);
        let mut i = lock(&self.inner);
        if i.rows.contains_key(key) {
            i.keep(key, &t);
        }
        Some(t)
    }

    /// The agents this person has written: .claude/agents of every project seen, and the ones that serve everywhere.
    pub fn team(&self) -> Vec<Definition> {
        let places = {
            let i = lock(&self.inner);
            if let Some((at, list)) = &i.team && at.elapsed() < Duration::from_secs(10) {
                return list.clone();
            }
            let mut p = vec![(self.home.join("agents"), None)];
            for cwd in i.rows.values().filter_map(|r| r.cwd.as_deref()).filter(|c| Path::new(c).is_absolute()).collect::<std::collections::BTreeSet<_>>() {
                p.push((Path::new(cwd).join(".claude").join("agents"), Some(base(cwd).to_owned())));
            }
            p
        };
        let mut list = Vec::new();
        for (dir, project) in places {
            let mut files = Vec::new();
            notes(&dir, 0, &mut files);
            files.sort();
            list.extend(files.iter().filter_map(|f| definition(f)).map(|d| Definition { project: project.clone(), ..d }));
        }
        lock(&self.inner).team = Some((Instant::now(), list.clone()));
        list
    }

    /// Finds a row by key, by the start of its id, or by words of its title.
    pub fn find(&self, text: &str) -> Option<Arc<Row>> {
        let (q, mut rows) = (text.trim().to_lowercase(), self.rows());
        rows.sort_by(|a, b| b.updated.total_cmp(&a.updated));
        if q.is_empty() {
            return rows.iter().find(|r| r.kind == "agent").or(rows.first()).cloned();
        }
        let by = |f: &dyn Fn(&Row) -> bool| rows.iter().find(|r| f(r)).cloned();
        self.row(&q).or_else(|| by(&|r| r.key.rsplit('.').next().is_some_and(|k| k.starts_with(&q))))
            .or_else(|| by(&|r| format!("{} {}", r.title.as_deref().unwrap_or(""), r.agent.as_deref().unwrap_or("")).to_lowercase().contains(&q)))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn step(n: usize, kind: &'static str, verb: &'static str, what: &str, why: Option<&'static str>) -> Step {
        Step { n, kind, verb, what: what.into(), detail: Some(what.into()), target: Some(what.into()), end: Some(1.0), error: why.map(|_| "x".into()), why, ..Default::default() }
    }
    #[test]
    fn what_deserves_a_look() {
        let red = step(0, "run", "test", "", Some("tests"));
        assert_eq!(doubts(std::slice::from_ref(&red)).red, Some(0));
        assert_eq!(doubts(&[red, step(1, "run", "run", "bash ci.sh && npm test", None)]).red, None, "they passed later, inside another command");
        let fall = |n, what| step(n, "run", "does", what, Some("program"));
        assert_eq!(doubts(&[fall(0, "a"), fall(1, "a"), fall(2, "a")]).wall, None);
        assert_eq!(doubts(&[fall(0, "a"), fall(1, "b"), fall(2, "a"), fall(3, "a"), fall(4, "a")]).wall, Some(Wall { n: 4, times: 4 }));
        assert_eq!(doubts(&[step(0, "write", "edit", "a.js", None)]).blind, Some(0));
        assert_eq!(doubts(&[step(0, "write", "edit", "a.js", None), step(1, "run", "does", "Open it", None)]).blind, None);
        assert_eq!(doubts(&[step(0, "write", "edit", "notes.md", None)]).blind, None, "words need no tests");
    }
    #[test]
    fn an_agent_as_its_author_wrote_it() {
        let f = std::env::temp_dir().join(format!("plainsight-def-{}.md", std::process::id()));
        std::fs::write(&f, "---\r\nname: \"odd-one\"\r\ndescription: >\r\n  Two\r\n  lines\r\ntools:\r\n  - Read\r\n  - Bash(git log:*)\r\n---\r\nBody").unwrap();
        let d = definition(&f).unwrap();
        std::fs::remove_file(&f).unwrap();
        assert_eq!((d.kind.as_str(), d.about.as_str(), d.body.as_str()), ("odd-one", "Two lines", "Body"));
        assert_eq!(d.tools.unwrap(), ["Read", "Bash(git log:*)"]);
    }
}
