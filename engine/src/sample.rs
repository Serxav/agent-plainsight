//! Invented agents, so anyone can try the window before having any of their own. A made-up bakery opens its online shop.
//! It writes traces in the same shape Claude Code does, in a temporary folder, and one agent keeps working while you watch.
use crate::util::now;
use base64::Engine;
use serde_json::{Value, json};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering::Relaxed};
use std::time::{Duration, UNIX_EPOCH};

const CWD: &str = "/home/ana/miga-bakery";
const SHOP: &[u8] = include_bytes!("../assets/shop.png");
const BROKEN: &[u8] = include_bytes!("../assets/shop-broken.png");
const DAY: f64 = 86400.0;

fn uuid(n: u32) -> String {
    format!("5a3b1e00-0000-4000-8000-{n:012}")
}
/// A short number that is always the same for the same words.
fn mark(s: &str) -> String {
    format!("{:016x}", s.bytes().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| (h ^ u64::from(b)).wrapping_mul(0x100_0000_01b3)))
}
/// The number that joins an agent with the action that sent it.
fn call_of(session: u32, title: &str) -> String {
    format!("call_{}", mark(&format!("{}{title}", uuid(session))))
}

enum Act {
    Say(String),
    Ask(String),
    Fail(String),
    Wait(f64),
    Use { tool: &'static str, input: Value, secs: f64, result: Value, bad: bool, id: Option<String> },
}
use Act::*;
fn act(tool: &'static str, input: Value, secs: f64) -> Act {
    Use { tool, input, secs, result: json!("ok"), bad: false, id: None }
}
fn file(tool: &'static str, p: &str, secs: f64) -> Act {
    act(tool, json!({ "file_path": format!("{CWD}/{p}") }), secs)
}
fn read(p: &str) -> Act {
    file("Read", p, 2.0)
}
fn write(p: &str, secs: f64) -> Act {
    file("Write", p, secs)
}
fn edit(p: &str, secs: f64) -> Act {
    file("Edit", p, secs)
}
fn run(command: &str, about: &str, secs: f64) -> Act {
    act("Bash", json!({ "command": command, "description": about }), secs)
}
fn look(p: &str, broken: bool) -> Act {
    let data = base64::engine::general_purpose::STANDARD.encode(if broken { BROKEN } else { SHOP });
    match file("Read", p, 3.0) {
        Use { tool, input, secs, id, .. } => Use { tool, input, secs, id, bad: false, result: json!([{ "type": "image", "source": { "type": "base64", "media_type": "image/png", "data": data } }]) },
        x => x,
    }
}
fn falls(a: Act, why: &str) -> Act {
    match a {
        Use { tool, input, secs, id, .. } => Use { tool, input, secs, id, result: json!(why), bad: true },
        x => x,
    }
}

/// Writes one trace.
struct Writer {
    file: PathBuf,
    name: String,
    t: f64,
    model: &'static str,
    lines: String,
    n: u32,
    memory: u32,
    id: String,
}
impl Writer {
    fn new(file: PathBuf, t: f64, model: &'static str) -> Self {
        let name = file.file_stem().unwrap_or_default().to_string_lossy().into_owned();
        Writer { file, name, t, model, lines: String::new(), n: 0, memory: 9000, id: String::new() }
    }
    fn line(&mut self, mut d: Value) {
        d["timestamp"] = json!(chrono::DateTime::from_timestamp_millis((self.t * 1000.0) as i64).unwrap_or_default().to_rfc3339());
        d["cwd"] = json!(CWD);
        self.lines += &format!("{d}\n");
    }
    fn answer(&mut self, content: Value, stop: &str, out: u32) {
        self.memory += 1400;
        self.n += 1;
        self.line(json!({ "type": "assistant", "message": { "id": format!("msg_{}_{}", self.name, self.n), "model": self.model, "content": [content], "stop_reason": stop,
            "usage": { "input_tokens": 40, "cache_read_input_tokens": self.memory, "cache_creation_input_tokens": 1400, "output_tokens": out } } }));
    }
    fn begin(&mut self, tool: &str, input: &Value, id: Option<String>) {
        self.id = id.unwrap_or_else(|| format!("toolu_{}_{}", self.name, self.n));
        self.answer(json!({ "type": "tool_use", "id": self.id, "name": tool, "input": input }), "tool_use", 420);
    }
    fn result(&mut self, content: &Value, bad: bool) {
        self.line(json!({ "type": "user", "message": { "content": [{ "type": "tool_result", "tool_use_id": self.id, "content": content, "is_error": bad }] } }));
    }
    fn act(&mut self, a: Act) {
        match a {
            Say(x) => {
                self.answer(json!({ "type": "text", "text": x }), "end_turn", 600);
                self.t += 5.0;
            }
            Ask(x) => {
                self.line(json!({ "type": "user", "message": { "content": x } }));
                self.t += 3.0;
            }
            Fail(x) => self.line(json!({ "type": "assistant", "isApiErrorMessage": true, "message": { "model": "<synthetic>", "content": [{ "type": "text", "text": x }] } })),
            Wait(s) => self.t += s,
            Use { tool, input, secs, result, bad, id } => {
                self.begin(tool, &input, id);
                self.t += secs;
                self.result(&result, bad);
                self.t += 2.0;
            }
        }
    }
    fn flush(&mut self) -> std::io::Result<()> {
        if let Some(d) = self.file.parent() {
            fs::create_dir_all(d)?;
        }
        let mut f = fs::OpenOptions::new().append(true).create(true).open(&self.file)?;
        f.write_all(std::mem::take(&mut self.lines).as_bytes())?;
        f.set_modified(UNIX_EPOCH + Duration::from_secs_f64(self.t.min(now())))
    }
}

/// The example. Its folder goes away with it.
pub struct Sample {
    pub home: PathBuf,
    stop: Arc<AtomicBool>,
}
impl Drop for Sample {
    fn drop(&mut self) {
        self.stop.store(true, Relaxed);
        let _ = fs::remove_dir_all(&self.home);
    }
}

struct Maker<'a> {
    s: &'a Value,
    dir: PathBuf,
}
impl Maker<'_> {
    fn text(&self, k: &str) -> String {
        self.s[k].as_str().unwrap_or("").to_owned()
    }
    fn d(&self, k: &str) -> &str {
        self.s["d"][k].as_str().unwrap_or("")
    }
    fn who(&self, k: &str) -> &str {
        self.s["team"][k][0].as_str().unwrap_or("")
    }
    fn send(&self, session: u32, job: &str, secs: f64) -> Act {
        let title = self.s[job][0].as_str().unwrap_or("");
        Use { tool: "Agent", input: json!({ "description": title }), secs, result: json!("ok"), bad: false, id: Some(call_of(session, title)) }
    }
    fn session(&self, n: u32, title: &str, start: f64, ask: &str, acts: Vec<Act>, end: &str) -> std::io::Result<()> {
        let mut w = Writer::new(self.dir.join(format!("{}.jsonl", uuid(n))), start, "claude-opus-5-6");
        w.act(Ask(self.text(ask)));
        acts.into_iter().for_each(|a| w.act(a));
        w.act(Say(self.text(end)));
        w.lines += &format!("{}\n", json!({ "type": "ai-title", "aiTitle": self.s[title], "sessionId": uuid(n) }));
        w.flush()
    }
    /// Another program, Codex, that Claude asked for a second opinion. It keeps its history in its own way.
    fn codex(&self, n: u32, job: &str, start: f64, home: &Path) -> std::io::Result<()> {
        let j = &self.s[job];
        let (mut lines, mut used) = (String::new(), 0);
        let mut line = |t: f64, kind: &str, payload: Value| lines += &format!("{}\n", json!({ "timestamp": chrono::DateTime::from_timestamp_millis((t * 1000.0) as i64).unwrap_or_default().to_rfc3339(), "type": kind, "payload": payload }));
        let program = |command: &str, out: &str| json!({ "type": "CommandExecution", "id": mark(command), "command": ["/bin/zsh", "-lc", command], "status": "completed", "exit_code": 0, "aggregated_output": out });
        line(start, "session_meta", json!({ "source": "exec", "cwd": CWD }));
        line(start, "turn_context", json!({ "model": "gpt-6.3-astra" }));
        let mut t = start;
        for (secs, item) in [
            (0.0, json!({ "type": "UserMessage", "content": [{ "type": "text", "text": j[1] }] })),
            (3.0, program("cat shop/checkout.js", "export function pay(basket) {}")),
            (4.0, program("cat shop/basket.js", "export function add(bread) {}")),
            (19.0, program("node --test shop/checkout.test.js", "18 passing")),
            (4.0, json!({ "type": "ImageView", "id": "view", "path": format!("{CWD}/photos/shop-2.png") })),
            (5.0, json!({ "type": "AgentMessage", "content": [{ "type": "Text", "text": j[2] }] })),
        ] {
            let from = t;
            t += secs + 1.0;
            used += 9_000;
            line(t, "event_msg", json!({ "type": "item_completed", "item": item, "started_at_ms": from * 1000.0, "completed_at_ms": t * 1000.0 }));
            line(t, "event_msg", json!({ "type": "token_count", "info": { "total_token_usage": { "total_tokens": used }, "last_token_usage": { "input_tokens": 8_700, "cached_input_tokens": 7_000, "cache_write_input_tokens": 0, "output_tokens": 300 } } }));
        }
        line(t, "event_msg", json!({ "type": "task_complete" }));
        let dir = home.join("codex/sessions/2026/12/01");
        fs::create_dir_all(&dir)?;
        let file = dir.join(format!("rollout-2026-12-01T10-00-00-{}.jsonl", uuid(n)));
        fs::write(&file, lines)?;
        fs::File::options().append(true).open(&file)?.set_modified(UNIX_EPOCH + Duration::from_secs_f64(t))?;
        fs::write(home.join("codex/session_index.jsonl"), json!({ "id": uuid(n), "thread_name": j[0] }).to_string())
    }
    #[allow(clippy::too_many_arguments)]
    fn agent(&self, n: u32, job: &str, kind: &str, model: &'static str, start: f64, acts: Vec<Act>, finished: bool) -> std::io::Result<Writer> {
        let j = &self.s[job];
        let title = j[0].as_str().unwrap_or("");
        let file = self.dir.join(uuid(n)).join("subagents").join(format!("agent-a{}.jsonl", &mark(&format!("{n}{title}"))[..15]));
        let mut w = Writer::new(file, start, model);
        w.act(Ask(j[1].as_str().unwrap_or("").to_owned()));
        acts.into_iter().for_each(|a| w.act(a));
        if let Some(end) = j[2].as_str() {
            w.act(Say(end.to_owned()));
        }
        w.flush()?;
        fs::write(w.file.with_extension("meta.json"), json!({ "agentType": kind, "description": title, "toolUseId": call_of(n, title), "spawnDepth": 1, "finished": finished }).to_string())?;
        Ok(w)
    }
}

impl Sample {
    pub fn new(es: bool) -> std::io::Result<Sample> {
        let all: Value = serde_json::from_str(include_str!("../assets/sample.json"))?;
        let mut id = [0u8; 8];
        getrandom::fill(&mut id).map_err(|e| std::io::Error::other(e.to_string()))?;
        let home = std::env::temp_dir().join(format!("plainsight-sample-{:016x}", u64::from_ne_bytes(id)));
        fs::create_dir(&home)?;
        let me = Sample { home: home.clone(), stop: Arc::default() };
        me.fill(&all[if es { "es" } else { "en" }], &home)?;
        Ok(me)
    }

    fn fill(&self, s: &Value, home: &Path) -> std::io::Result<()> {
        const OPUS: &str = "claude-opus-5-6";
        const SONNET: &str = "claude-sonnet-5-6";
        const HAIKU: &str = "claude-haiku-5-5";
        let m = Maker { s, dir: home.join("projects/-home-ana-miga-bakery") };
        let (now, d) = (now(), |k| m.d(k));
        let page = |tool, k: &str, v: &str, secs| act(tool, json!({ k: v }), secs);

        let mut acts = vec![read("data/breads.json"), m.send(4, "check", 160.0)];
        acts.extend((1..10).map(|i| edit(&format!("pages/bread-{i}.html"), 4.0)));
        acts.push(run("npm test", d("tests"), 21.0));
        m.session(4, "allergens", now - 9.0 * DAY, "allergensAsk", acts, "allergensEnd")?;
        m.agent(4, "check", m.who("check"), HAIKU, now - 9.0 * DAY + 20.0, vec![read("pages/index.html"), page("Grep", "pattern", "href=", 2.0), run("node check-links.js", d("links"), 34.0), edit("pages/about.html", 4.0)], true)?;
        m.session(3, "hours", now - 5.0 * DAY, "hoursAsk", vec![page("Grep", "pattern", "Monday", 2.0), edit("pages/index.html", 4.0), edit("pages/contact.html", 4.0), edit("data/shop.json", 3.0),
            falls(edit("pages/footer.html", 1.0), "String to replace not found in file."), read("pages/footer.html"), edit("pages/footer.html", 4.0), run("node check-links.js", d("links"), 21.0), run("git commit -am \"Close on Mondays\"", "", 2.0)], "hoursEnd")?;
        m.session(2, "news", now - 2.0 * DAY, "newsAsk", vec![read("data/breads.json"), m.send(2, "copy", 90.0), m.send(2, "check", 80.0), write("news/christmas.md", 14.0)], "newsEnd")?;
        m.agent(2, "copy", m.who("writer"), SONNET, now - 2.0 * DAY + 15.0, vec![read("data/breads.json"), read("news/autumn.md"), write("news/descriptions.md", 30.0), edit("news/descriptions.md", 4.0)], true)?;
        m.agent(2, "check", m.who("check"), HAIKU, now - 2.0 * DAY + 110.0, vec![read("news/christmas.md"), falls(page("WebFetch", "url", "https://miga-bakery.example/shop", 3.0), "Request failed with status code 404"), run("node check-links.js", d("links"), 22.0), edit("news/christmas.md", 4.0)], true)?;

        let s0 = now - 27.0 * 60.0;
        m.session(1, "shop", s0, "shopAsk", vec![read("README.md"), m.send(1, "explore", 2.0), m.send(1, "prices", 210.0), m.send(1, "pages", 2.0), m.send(1, "photos", 900.0), m.send(1, "review", 2.0), run("codex exec \"Review the checkout\"", d("codex"), 70.0), Wait(230.0), Ask(m.text("shopAsk2")), m.send(1, "phone", 2.0)], "shopEnd")?;
        m.agent(1, "explore", "Explore", HAIKU, s0 + 12.0, vec![page("Glob", "pattern", "pages/**/*.html", 1.0), read("package.json"), read("data/breads.json"), read("pages/index.html"), read("pages/bread.html"), page("Grep", "pattern", "price", 2.0), read("build.js"), look("photos/home.png", false), run("npm run build", d("build"), 18.0)], true)?;
        m.agent(1, "prices", m.who("finder"), SONNET, s0 + 14.0, vec![page("WebSearch", "query", "bike delivery prices 2 kg city", 5.0), page("WebFetch", "url", "https://citybike.example/prices", 6.0), falls(page("WebFetch", "url", "https://fastvan.example/rates", 4.0), "Request failed with status code 403"),
            page("WebSearch", "query", "FastVan delivery rates small shop", 5.0), page("WebFetch", "url", "https://parcelo.example/city", 7.0), page("WebFetch", "url", "https://help.fastvan.example/faq", 5.0), write("notes/delivery.md", 8.0)], true)?;
        m.agent(1, "pages", m.who("builder"), OPUS, s0 + 236.0, vec![read("data/breads.json"), read("pages/bread.html"), write("shop/basket.js", 22.0), write("shop/checkout.js", 34.0), write("shop/checkout.test.js", 18.0),
            falls(run("npm test", d("tests"), 25.0), "Exit code 1\n2 failing\n  1) adds the delivery price\n  2) refuses an empty basket"), read("shop/basket.js"), edit("shop/basket.js", 9.0),
            falls(run("npm test", d("tests"), 26.0), "Exit code 1\n1 failing\n  1) refuses an empty basket"), edit("shop/checkout.js", 11.0), run("npm test", d("tests"), 24.0), run("npm run build", d("build"), 19.0),
            look("photos/shop.png", false), edit("shop/style.css", 7.0), look("photos/shop-2.png", false), run("git commit -am \"Basket and checkout\"", "", 2.0)], true)?;
        m.agent(1, "photos", m.who("photos"), HAIKU, s0 + 241.0, vec![page("Glob", "pattern", "photos/*.jpg", 1.0), falls(file("Read", "photos/rye.jpg", 1.0), "File does not exist."), run("ls photos", "", 1.0), run("node shrink.js photos", d("shrink"), 40.0), Fail(m.text("api"))], true)?;
        m.agent(1, "review", m.who("check"), HAIKU, s0 + 1140.0, vec![read("shop/basket.js"), read("shop/checkout.js"), run("node check-links.js", d("links"), 19.0), falls(run("npm test", d("tests"), 24.0), "Exit code 1\n1 failing\n  1) shows the allergens before paying"), edit("shop/checkout.js", 8.0)], true)?;
        m.codex(90, "codex", s0 + 1150.0, home)?;
        let mut live = m.agent(1, "phone", m.who("phone"), OPUS, now - 150.0, vec![read("shop/checkout.js"), run("npm run dev", d("serve"), 14.0), look("photos/phone-1.png", true), read("shop/style.css"), edit("shop/style.css", 9.0),
            falls(run("node order.js", d("order"), 21.0), "Exit code 1\nError: the pay button is outside the screen"), edit("shop/checkout.js", 8.0), look("photos/phone-2.png", true), edit("shop/style.css", 6.0)], false)?;

        fs::create_dir(home.join("agents"))?;
        for a in s["team"].as_object().into_iter().flat_map(|t| t.values()) {
            let (name, about) = (a[0].as_str().unwrap_or(""), a[1].as_str().unwrap_or(""));
            let tools = a[2].as_str().map_or_else(String::new, |t| format!("tools: {t}\n"));
            fs::write(home.join("agents").join(format!("{name}.md")), format!("---\nname: {name}\ndescription: {about}\n{tools}---\n\n{}\n", m.text("notes")))?;
        }
        fs::create_dir(home.join("sessions"))?;
        let pid = std::process::id();
        fs::write(home.join("sessions").join(format!("{pid}.json")), json!({ "pid": pid, "sessionId": uuid(1), "status": "busy", "cwd": CWD }).to_string())?;

        let turns = [run("node order.js", d("order"), 0.0), look("photos/phone-3.png", false), read("shop/checkout.js"), edit("shop/style.css", 0.0), run("npm test", d("tests"), 0.0), read("shop/style.css"), edit("shop/checkout.js", 0.0)];
        let stop = self.stop.clone();
        std::thread::spawn(move || {
            for a in turns.iter().cycle().take(300) {
                let Use { tool, input, result, .. } = a else { continue };
                for half in 0..2 {
                    std::thread::sleep(Duration::from_millis(3500));
                    if stop.load(Relaxed) {
                        return;
                    }
                    live.t = crate::util::now();
                    if half == 0 { live.begin(tool, input, None) } else { live.result(result, false) }
                    // the folder is gone: never make it again
                    if !live.file.exists() || live.flush().is_err() {
                        return;
                    }
                }
            }
        });
        Ok(())
    }
}
