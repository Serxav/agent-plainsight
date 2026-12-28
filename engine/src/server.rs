//! The window's own small server. Only this computer reaches it (127.0.0.1), and only with the key made at each start.
use crate::sample::Sample;
use crate::scan::claude_home;
use crate::store::Store;
use crate::util::{cut, now, re, read_json, text, user_home, write_private};
use serde_json::{Map, Value, json};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering::Relaxed};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::Duration;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
const CSP: &str = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const JSON: &str = "application/json; charset=utf-8";
const JS: &str = "text/javascript; charset=utf-8";

macro_rules! page {
    ($($name:literal $kind:expr),* $(,)?) => { &[$((concat!("/", $name), $kind, include_bytes!(concat!("../../web/", $name)))),*] };
}
/// The whole window travels inside the program.
const WEB: &[(&str, &str, &[u8])] = page! {
    "index.html" "text/html; charset=utf-8", "style.css" "text/css; charset=utf-8", "icon.svg" "image/svg+xml", "app.js" JS, "canvas.js" JS, "flow.js" JS, "intro.js" JS, "jobs.js" JS, "journey.js" JS,
    "net.js" JS, "pages.js" JS, "player.js" JS, "text.js" JS, "today.js" JS, "ui.js" JS, "words.js" JS,
};

/// Where a running window writes its address, readable only by its owner, so Claude can find it.
pub fn door_file() -> PathBuf {
    std::env::var_os("PLAINSIGHT_HOME").filter(|x| !x.is_empty()).map_or_else(|| user_home().join(".agent-plainsight"), PathBuf::from).join("window.json")
}
fn prefs_file() -> PathBuf {
    door_file().with_file_name("choices.json")
}
fn prefs() -> Map<String, Value> {
    match read_json(&prefs_file()) {
        Some(Value::Object(m)) => m,
        _ => Map::new(),
    }
}
fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

pub struct Window {
    host: String,
    key: String,
    mine: Arc<Store>,
    samples: Mutex<HashMap<bool, (Sample, Arc<Store>)>>,
    show: Mutex<Option<(f64, Value)>>,
    shown: AtomicU64,
    seen: AtomicU64,
    connected: AtomicU64,
    guests: AtomicUsize,
    closed: AtomicBool,
}
struct Request {
    method: String,
    path: String,
    query: HashMap<String, String>,
    heads: HashMap<String, String>,
    body: Vec<u8>,
}
struct Reply(u16, String, Vec<u8>);
fn ok(v: &Value) -> Reply {
    Reply(200, JSON.into(), v.to_string().into_bytes())
}
fn no(code: u16, why: &str) -> Reply {
    Reply(code, JSON.into(), json!({ "error": why }).to_string().into_bytes())
}
fn is_key(id: &str) -> bool {
    re!(r"^[0-9a-f-]{36}(\.[A-Za-z0-9_-]{1,80})?$").is_match(id)
}

pub fn unescape(s: &str) -> String {
    let (b, mut out, mut i) = (s.as_bytes(), Vec::new(), 0);
    while i < b.len() {
        let code = (b[i] == b'%').then(|| s.get(i + 1..i + 3).and_then(|h| u8::from_str_radix(h, 16).ok())).flatten();
        out.push(code.unwrap_or(if b[i] == b'+' { b' ' } else { b[i] }));
        i += if code.is_some() { 3 } else { 1 };
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hear(s: &mut TcpStream) -> Option<Request> {
    let (mut buf, mut piece) = (Vec::new(), [0; 4096]);
    let end = loop {
        if let Some(p) = memchr::memmem::find(&buf, b"\r\n\r\n") {
            break p;
        }
        let n = s.read(&mut piece).ok().filter(|n| *n > 0)?;
        buf.extend_from_slice(&piece[..n]);
        if buf.len() > 32_768 {
            return None;
        }
    };
    let head = String::from_utf8_lossy(&buf[..end]).into_owned();
    let mut lines = head.split("\r\n");
    let mut first = lines.next()?.split(' ');
    let (method, target) = (first.next()?.to_owned(), first.next()?);
    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    let heads: HashMap<_, _> = lines.filter_map(|l| l.split_once(':')).map(|(k, v)| (k.trim().to_ascii_lowercase(), v.trim().to_owned())).collect();
    let size = heads.get("content-length").and_then(|n| n.parse::<usize>().ok()).unwrap_or(0);
    if size > 20_000 {
        return None;
    }
    let mut body = buf.split_off(end + 4);
    while body.len() < size {
        let n = s.read(&mut piece).ok().filter(|n| *n > 0)?;
        body.extend_from_slice(&piece[..n]);
    }
    body.truncate(size);
    let query = query.split('&').filter_map(|p| p.split_once('=')).map(|(k, v)| (unescape(k), unescape(v))).collect();
    Some(Request { method, path: path.to_owned(), query, heads, body })
}
fn answer(s: &mut TcpStream, Reply(code, kind, body): Reply) {
    let why = match code { 200 => "OK", 400 => "Bad Request", 401 => "Unauthorized", 403 => "Forbidden", 404 => "Not Found", 405 => "Method Not Allowed", _ => "Error" };
    let head = format!("HTTP/1.1 {code} {why}\r\ncontent-type: {kind}\r\ncontent-length: {}\r\ncache-control: no-store\r\nx-content-type-options: nosniff\r\nreferrer-policy: no-referrer\r\ncross-origin-resource-policy: same-origin\r\ncontent-security-policy: {CSP}\r\nconnection: close\r\n\r\n", body.len());
    let _ = s.write_all(head.as_bytes()).and_then(|()| s.write_all(&body)).and_then(|()| s.flush());
}

impl Window {
    /// Opens the server. With `idle`, it leaves by itself when nobody has looked for that long.
    pub fn open(idle: Option<Duration>) -> std::io::Result<Arc<Window>> {
        let l = TcpListener::bind(("127.0.0.1", 0))?;
        let mut key = [0u8; 24];
        getrandom::fill(&mut key).map_err(|e| std::io::Error::other(e.to_string()))?;
        let w = Arc::new(Window {
            host: format!("127.0.0.1:{}", l.local_addr()?.port()), key: key.iter().map(|b| format!("{b:02x}")).collect(), mine: Store::start(claude_home(), Some(crate::codex::home()), Duration::from_secs(2)),
            samples: Default::default(), show: Default::default(), shown: AtomicU64::new(0), seen: AtomicU64::new(0), connected: AtomicU64::new(0), guests: AtomicUsize::new(0), closed: AtomicBool::new(false),
        });
        let in_app = std::env::current_exe().is_ok_and(|p| p.to_string_lossy().contains(".app/Contents/MacOS/"));
        write_private(&door_file(), &json!({ "base": format!("http://{}", w.host), "key": w.key, "pid": std::process::id(), "version": VERSION, "app": in_app }).to_string())?;
        let me = w.clone();
        std::thread::spawn(move || {
            for mut s in l.incoming().flatten() {
                if me.guests.fetch_add(1, Relaxed) >= 64 {
                    me.guests.fetch_sub(1, Relaxed);
                    continue;
                }
                let me = me.clone();
                std::thread::spawn(move || {
                    let _ = s.set_read_timeout(Some(Duration::from_secs(10)));
                    let _ = s.set_write_timeout(Some(Duration::from_secs(30)));
                    if let Some(r) = hear(&mut s) {
                        let reply = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| me.serve(&r))).unwrap_or_else(|_| no(500, "failed"));
                        answer(&mut s, reply);
                    }
                    me.guests.fetch_sub(1, Relaxed);
                });
            }
        });
        if let Some(idle) = idle {
            let (me, born) = (w.clone(), now() as u64);
            std::thread::spawn(move || loop {
                std::thread::sleep(Duration::from_secs(5));
                let last = born.max(me.seen.load(Relaxed)).max(me.connected.load(Relaxed));
                if now() as u64 > last + idle.as_secs() {
                    me.close();
                    std::process::exit(0);
                }
            });
        }
        Ok(w)
    }
    pub fn url(&self) -> String {
        format!("http://{}/#{}", self.host, self.key)
    }
    pub fn close(&self) {
        if self.closed.swap(true, Relaxed) {
            return;
        }
        self.mine.stop();
        for (_, (sample, store)) in lock(&self.samples).drain() {
            store.stop();
            drop(sample);
        }
        if read_json(&door_file()).is_some_and(|d| d["pid"] == std::process::id()) {
            let _ = std::fs::remove_file(door_file());
        }
    }

    fn store(&self, mode: Option<&String>) -> Arc<Store> {
        let es = match mode.map(String::as_str) {
            Some("en") => false,
            Some("es") => true,
            _ => return self.mine.clone(),
        };
        let mut all = lock(&self.samples);
        if let Some((_, s)) = all.get(&es) {
            return s.clone();
        }
        let Ok(s) = Sample::new(es) else { return self.mine.clone() };
        let store = Store::start(s.home.clone(), Some(s.home.join("codex")), Duration::from_secs(1));
        all.insert(es, (s, store.clone()));
        store
    }

    fn serve(&self, r: &Request) -> Reply {
        // another website could point its own name at 127.0.0.1: only our exact address is served
        if r.heads.get("host") != Some(&self.host) {
            return no(403, "host");
        }
        if let Some(rest) = r.path.strip_prefix("/api/") {
            let k = r.heads.get("x-plainsight-key").map_or("", String::as_str);
            let same = k.len() == self.key.len() && k.bytes().zip(self.key.bytes()).fold(0, |a, (x, y)| a | (x ^ y)) == 0;
            return if same { self.api(r, rest) } else { no(401, "key") };
        }
        let path = if r.path == "/" { "/index.html" } else { &r.path };
        match WEB.iter().find(|f| f.0 == path && r.method == "GET") {
            Some((_, kind, body)) => Reply(200, (*kind).into(), body.to_vec()),
            None => Reply(404, "text/plain".into(), b"not found".to_vec()),
        }
    }

    fn api(&self, r: &Request, rest: &str) -> Reply {
        let mut parts = rest.split('/');
        let (what, id, extra) = (parts.next().unwrap_or(""), parts.next(), parts.next());
        if id.is_some_and(|id| !is_key(id)) {
            return no(400, "bad id");
        }
        let claude = r.heads.get("x-plainsight-from").is_some_and(|f| f == "claude");
        if claude {
            self.connected.store(now() as u64, Relaxed);
        }
        let mode = r.query.get("mode");
        if r.method == "POST" {
            let Ok(b) = serde_json::from_slice::<Value>(if r.body.is_empty() { b"{}" } else { &r.body }) else { return no(400, "body") };
            return match what {
                "prefs" => self.choose(&b),
                "show" => self.point(&b, &self.store(mode)),
                "reveal" if !matches!(mode.map(String::as_str), Some("en" | "es")) => self.reveal(&b),
                _ => no(404, "not found"),
            };
        }
        if r.method != "GET" {
            return no(405, "method");
        }
        let store = self.store(mode);
        let since = r.query.get("since").and_then(|n| n.parse().ok()).unwrap_or(0);
        match (what, id) {
            ("state", _) => {
                if !claude {
                    self.seen.store(now() as u64, Relaxed);
                }
                let mut v = store.list(since);
                v["show"] = lock(&self.show).as_ref().filter(|(at, _)| now() - at < 120.0).map_or(Value::Null, |(_, v)| v.clone());
                v["claude"] = json!(self.connected.load(Relaxed) > 0);
                v["now"] = json!(now());
                ok(&v)
            }
            ("team", _) => ok(&json!(store.team())),
            ("prefs", _) => ok(&Value::Object(prefs())),
            ("spend", _) => ok(&json!(store.spend())),
            ("find", _) => store.find(r.query.get("q").map_or("", String::as_str)).map_or_else(|| no(404, "not found"), |x| ok(&json!({ "key": x.key }))),
            ("about", _) => ok(&json!({ "version": VERSION })),
            ("run", Some(id)) => {
                let Some(t) = store.trace(id) else { return no(404, "not found") };
                let (row, t) = (store.row(id), lock(&t));
                let children: Vec<_> = store.rows().iter().filter(|x| x.session.as_deref() == Some(id)).map(|x| x.key.clone()).collect();
                ok(&json!({ "rev": t.rev, "row": row.as_deref().filter(|x| x.steps > 0), "task": t.task, "state": row.as_ref().map(|x| x.state), "steps": t.steps.iter().filter(|s| s.rev > since).collect::<Vec<_>>(), "children": children }))
            }
            ("image", Some(id)) => {
                let img = extra.and_then(|n| n.parse().ok()).and_then(|n| { let t = store.trace(id)?; let t = lock(&t); t.image(n) });
                img.map_or_else(|| no(404, "not found"), |(kind, data)| Reply(200, kind, data))
            }
            _ => no(404, "not found"),
        }
    }

    /// The address changes at each start, so a browser would forget: the choices of the window live in a small file.
    fn choose(&self, b: &Value) -> Reply {
        static ONE: Mutex<()> = Mutex::new(());
        let _one = lock(&ONE);
        let mut all = prefs();
        for (k, v) in b.as_object().into_iter().flatten().filter(|(k, _)| re!(r"^[a-z-]{1,24}$").is_match(k)) {
            match v {
                Value::Null => drop(all.remove(k)),
                Value::String(s) => drop(all.insert(k.clone(), json!(cut(s, 200)))),
                Value::Number(_) | Value::Bool(_) => drop(all.insert(k.clone(), v.clone())),
                _ => {}
            }
        }
        let v = Value::Object(all);
        write_private(&prefs_file(), &v.to_string()).map_or_else(|_| no(500, "failed"), |()| ok(&v))
    }

    fn point(&self, b: &Value, store: &Store) -> Reply {
        let row = text(b, "key").map_or_else(|| store.find(text(b, "find").unwrap_or("")), |k| store.row(k));
        let Some(row) = row else { return no(404, "not found") };
        let n = b["step"].as_u64().map(|n| n as usize).filter(|n| *n < row.steps).or_else(|| (b["failure"] == true).then(|| row.fails.last().map(|f| f.n)).flatten());
        let id = self.shown.fetch_add(1, Relaxed) + 1;
        *lock(&self.show) = Some((now(), json!({ "id": id, "key": row.key, "n": n, "note": cut(text(b, "note").unwrap_or(""), 600), "at": (now() * 1000.0) as u64 })));
        ok(&json!({ "key": row.key, "title": row.title, "step": n, "watching": now() as u64 <= self.seen.load(Relaxed) + 6 }))
    }

    /// Shows a file in its folder: only one that this very agent wrote, never a path the page makes up.
    fn reveal(&self, b: &Value) -> Reply {
        let file = text(b, "key").filter(|k| is_key(k)).and_then(|k| {
            let t = self.mine.trace(k)?;
            let t = lock(&t);
            let s = t.steps.get(b["step"].as_u64()? as usize)?;
            (s.kind == "write").then(|| s.target.clone())?
        });
        let Some(file) = file.filter(|f| Path::new(f).is_absolute() && Path::new(f).exists()) else { return no(404, "not found") };
        let mut c = std::process::Command::new(if cfg!(target_os = "macos") { "open" } else if cfg!(windows) { "explorer.exe" } else { "xdg-open" });
        if cfg!(target_os = "macos") {
            c.args(["-R", &file]);
        } else if cfg!(windows) {
            c.arg(format!("/select,{file}"));
        } else {
            c.arg(Path::new(&file).parent().unwrap_or(Path::new("/")));
        }
        crate::util::launch(&mut c);
        ok(&json!({}))
    }
}
