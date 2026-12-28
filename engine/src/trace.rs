//! Follows one trace file that Claude Code writes, and turns it into steps, words and cost. Read only, no network.
use crate::prices::{Cost, cost, tokens};
use crate::util::{cut, re, text};
use crate::words::{cause, describe};
use serde::{Deserialize, Serialize};
use serde_json::{Value, value::RawValue};
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

const CHUNK: u64 = 4 * 1024 * 1024; // some sessions pass 500 MB: never load a whole file

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
pub struct Step {
    pub n: usize,
    pub rev: u64,
    pub t: f64,
    pub end: Option<f64>,
    pub kind: &'static str,
    pub verb: &'static str,
    pub what: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tool: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub target: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub why: Option<&'static str>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub image: bool,
    #[serde(skip)]
    pub place: Option<(u64, usize)>, // pictures stay on disk: only where they are is kept
}

pub struct Answer {
    pub id: String,
    pub t: f64,
    pub model: String,
    pub cost: Cost,
    pub prompt: f64,
    pub out: f64,
}

/// One line of the file. What is not named here is skipped without being built.
#[derive(Deserialize)]
struct Line<'a> {
    #[serde(borrow, default)]
    message: Option<&'a RawValue>,
    #[serde(borrow, default)]
    payload: Option<&'a RawValue>,
    #[serde(default, rename = "type")]
    kind: Value,
    #[serde(default)]
    timestamp: Value,
    #[serde(default)]
    cwd: Value,
    #[serde(default)]
    uuid: Value,
    #[serde(default, rename = "isMeta")]
    meta: Value,
    #[serde(default, rename = "isApiErrorMessage")]
    api_error: Value,
    #[serde(default, rename = "agentSetting")]
    agent: Value,
}

#[derive(Default)]
pub struct Trace {
    pub file: PathBuf,
    chapters: bool, // keep every request as a step (conversations, not agents)
    offset: u64,
    rest: Vec<u8>,
    pub steps: Vec<Step>,
    by_id: HashMap<String, usize>,
    pub answers: Vec<Answer>,
    answer_at: HashMap<String, usize>,
    pub first: Option<f64>,
    pub last: Option<f64>,
    pub task: String,
    pub model: Option<String>,
    pub cwd: Option<String>,
    pub agent: Option<String>,
    pub api_error: Option<String>,
    pub ended: bool,
    pub(crate) unpriced: HashSet<String>,
    pub(crate) counted: u64,
    pub rev: u64,
    pub damaged: usize,
}

fn text_of(c: &Value) -> String {
    match c {
        Value::String(s) => s.clone(),
        Value::Array(a) => a.iter().filter(|b| b["type"] == "text").map(|b| b["text"].as_str().unwrap_or("")).collect::<Vec<_>>().join("\n"),
        _ => String::new(),
    }
}

/// A text cut in the middle of an emoji leaves half a letter, which strict readers refuse: it becomes a «�».
fn mend(s: &str) -> String {
    let b = s.as_bytes();
    let unit = |i: usize| (b.get(i) == Some(&b'\\') && b.get(i + 1) == Some(&b'u')).then(|| b.get(i + 2..i + 6).and_then(|h| std::str::from_utf8(h).ok()).and_then(|h| u32::from_str_radix(h, 16).ok())).flatten();
    let (mut out, mut from, mut i) = (String::with_capacity(s.len()), 0, 0);
    while i < b.len() {
        if b[i] != b'\\' {
            i += 1;
            continue;
        }
        match unit(i) {
            Some(0xD800..=0xDBFF) if matches!(unit(i + 6), Some(0xDC00..=0xDFFF)) => i += 12,
            Some(0xD800..=0xDFFF) => {
                out.push_str(&s[from..i]);
                out.push_str("\\ufffd");
                i += 6;
                from = i;
            }
            Some(_) => i += 6,
            None => i += 2,
        }
    }
    out.push_str(s.get(from..).unwrap_or(""));
    out
}
fn value(s: &str) -> Option<Value> {
    serde_json::from_str(s).or_else(|_| serde_json::from_str(&mend(s))).ok()
}

impl Trace {
    pub fn new(file: &Path, chapters: bool) -> Self {
        Trace { file: file.to_owned(), chapters, ..Default::default() }
    }

    /// Reads what is new, up to `max` bytes. True when there is nothing left.
    pub fn poll(&mut self, max: u64) -> bool {
        let Ok(mut f) = File::open(&self.file) else { return true };
        let Ok(size) = f.metadata().map(|m| m.len()) else { return true };
        if size < self.offset {
            *self = Trace::new(&self.file, self.chapters); // the file was replaced
        }
        let stop = size.min(self.offset.saturating_add(max));
        if stop > self.offset && f.seek(SeekFrom::Start(self.offset)).is_ok() {
            let mut buf = vec![0; CHUNK.min(stop - self.offset) as usize];
            while self.offset < stop {
                let want = (stop - self.offset).min(buf.len() as u64) as usize;
                match f.read(&mut buf[..want]) {
                    Ok(n) if n > 0 => {
                        self.take(&buf[..n]);
                        self.offset += n as u64;
                    }
                    _ => return true,
                }
            }
        }
        self.offset >= size
    }

    fn take(&mut self, buf: &[u8]) {
        let mut from = 0;
        while let Some(n) = memchr::memchr(b'\n', &buf[from..]) {
            let at = self.offset + from as u64 - self.rest.len() as u64;
            let piece = &buf[from..from + n];
            from += n + 1;
            if self.rest.is_empty() {
                self.line(piece, at);
            } else {
                let mut whole = std::mem::take(&mut self.rest);
                whole.extend_from_slice(piece);
                self.line(&whole, at);
            }
        }
        self.rest.extend_from_slice(&buf[from..]);
    }

    fn line(&mut self, bytes: &[u8], at: u64) {
        if bytes.is_empty() {
            return;
        }
        let s = String::from_utf8_lossy(bytes);
        if let Ok(d) = serde_json::from_str::<Line>(&s) {
            return self.entry(&d, at, bytes.len());
        }
        match value(&s) {
            Some(v) if v.is_object() => {
                let again = v.to_string();
                if let Ok(d) = serde_json::from_str::<Line>(&again) {
                    self.entry(&d, at, bytes.len());
                }
            }
            Some(_) => {}
            None => self.damaged += 1,
        }
    }

    fn entry(&mut self, d: &Line, at: u64, length: usize) {
        if d.kind == "agent-setting" && let Some(a) = d.agent.as_str() {
            self.agent = Some(cut(a, 80).to_owned()); // started as one agent: claude --agent <name>
        }
        // other kinds of line repeat the same content: counting them would double everything
        let when = || d.timestamp.as_str().and_then(|x| chrono::DateTime::parse_from_rfc3339(x).ok()).map(|x| x.timestamp_millis() as f64 / 1000.0);
        if let (Some(kind @ ("session_meta" | "turn_context" | "event_msg")), Some(raw)) = (d.kind.as_str(), d.payload) {
            if let (Some(t), Some(p)) = (when(), value(raw.get())) {
                self.codex(kind, &p, t);
            }
            return;
        }
        let assistant = d.kind == "assistant";
        if !assistant && d.kind != "user" {
            return;
        }
        let Some(raw) = d.message else { return };
        let Some(t) = when() else { return };
        let Some(m) = value(raw.get()) else {
            self.damaged += 1;
            return;
        };
        self.first.get_or_insert(t);
        self.last = Some(t);
        if self.cwd.is_none() {
            self.cwd = d.cwd.as_str().filter(|c| !c.is_empty()).map(str::to_owned);
        }
        let failed = d.api_error == true;
        if assistant {
            self.answer(&m, d, failed, t);
        } else if d.meta != true {
            self.request(text_of(&m["content"]).trim(), t);
        }
        for b in m["content"].as_array().into_iter().flatten() {
            match b["type"].as_str() {
                Some("tool_use") => {
                    let id = b["id"].as_str().unwrap_or("");
                    if self.by_id.contains_key(id) {
                        continue;
                    }
                    let (name, i) = (b["name"].as_str().unwrap_or(""), &b["input"]);
                    let w = describe(name, i);
                    let detail = ["command", "file_path", "url", "query", "pattern"].iter().find_map(|k| text(i, k)).unwrap_or("");
                    self.by_id.insert(id.to_owned(), self.steps.len());
                    self.add(Step {
                        t, kind: w.kind, verb: w.verb, what: w.what, tool: Some(name.to_owned()), id: Some(id.to_owned()),
                        target: text(i, "file_path").or(text(i, "notebook_path")).map(str::to_owned), detail: Some(cut(detail, 600).to_owned()), ..Default::default()
                    });
                }
                Some("text") if assistant && !failed => {
                    let x = b["text"].as_str().unwrap_or("").trim();
                    if !x.is_empty() {
                        self.add(Step { t, end: Some(t), kind: "talk", verb: "say", what: cut(x, 4000).to_owned(), ..Default::default() });
                    }
                }
                Some("tool_result") => self.result(b, t, at, length),
                _ => {}
            }
        }
    }

    /// What the person asked. In a conversation every request opens a chapter; an agent has one task.
    pub(crate) fn request(&mut self, x: &str, t: f64) {
        if x.is_empty() || re!(r"^(<[a-z-]+>|\[Request interrupted|This session is being continued)").is_match(x) {
            return;
        }
        if self.task.is_empty() {
            self.task = cut(x, 30_000).to_owned();
        }
        if self.chapters {
            self.add(Step { t, end: Some(t), kind: "you", verb: "request", what: cut(x, 600).to_owned(), ..Default::default() });
        }
    }

    fn answer(&mut self, m: &Value, d: &Line, failed: bool, t: f64) {
        self.api_error = failed.then(|| cut(&text_of(&m["content"]), 500).to_owned()); // a later answer means it recovered
        let Some(model) = text(m, "model").filter(|x| !failed && *x != "<synthetic>") else { return };
        if self.model.as_deref() != Some(model) {
            self.model = Some(model.to_owned());
        }
        self.ended = m["stop_reason"] == "end_turn";
        let u = &m["usage"];
        if !u.is_object() {
            return;
        }
        // one answer is written in several lines with the same id: the last one has the final count
        let price = cost(model, u);
        if price.is_none() {
            self.unpriced.insert(model.to_owned());
        }
        let k = tokens(u);
        let id = text(m, "id").or(d.uuid.as_str()).unwrap_or("").to_owned();
        let a = Answer { id: id.clone(), t, model: model.to_owned(), cost: price.unwrap_or_default(), prompt: k.prompt, out: k.out };
        match self.answer_at.get(&id) {
            Some(&i) => self.answers[i] = a,
            None => {
                self.answer_at.insert(id, self.answers.len());
                self.answers.push(a);
            }
        }
    }

    fn result(&mut self, b: &Value, t: f64, at: u64, length: usize) {
        let Some(&i) = b["tool_use_id"].as_str().and_then(|id| self.by_id.get(id)) else { return };
        if self.steps[i].end.is_some() {
            return;
        }
        self.rev += 1;
        let s = &mut self.steps[i];
        s.end = Some(t);
        s.rev = self.rev;
        let c = &b["content"];
        if b["is_error"] == true {
            let e = text_of(c);
            let e = if e.is_empty() { "error" } else { &e };
            s.why = Some(cause(e, s.verb));
            s.error = Some(cut(e, 500).to_owned());
        }
        if c.as_array().is_some_and(|a| a.iter().any(|x| x["type"] == "image" && x["source"]["type"] == "base64")) {
            s.image = true;
            s.place = Some((at, length));
        }
    }

    pub(crate) fn add(&mut self, mut s: Step) {
        self.rev += 1;
        s.n = self.steps.len();
        s.rev = self.rev;
        self.steps.push(s);
    }

    /// The picture an agent saw in step n.
    pub fn image(&self, n: usize) -> Option<(String, Vec<u8>)> {
        use base64::Engine;
        let s = self.steps.get(n)?;
        let (at, length) = s.place?;
        let mut buf = vec![0; length];
        let mut f = File::open(&self.file).ok()?;
        f.seek(SeekFrom::Start(at)).ok()?;
        f.read_exact(&mut buf).ok()?;
        let d = value(&String::from_utf8_lossy(&buf))?;
        let done = d["message"]["content"].as_array()?.iter().find(|x| x["tool_use_id"].as_str() == s.id.as_deref())?;
        let src = &done["content"].as_array()?.iter().find(|x| x["type"] == "image")?["source"];
        let kind = src["media_type"].as_str().filter(|k| matches!(*k, "image/png" | "image/jpeg" | "image/webp" | "image/gif"))?;
        Some((kind.to_owned(), base64::engine::general_purpose::STANDARD.decode(src["data"].as_str()?).ok()?))
    }

    pub fn priced(&self) -> bool {
        self.unpriced.is_empty()
    }
    pub fn usd(&self) -> f64 {
        self.answers.iter().map(|a| a.cost.total()).sum()
    }

    /// Seconds of real work: long silences between one step and the next are left out.
    pub fn active(&self) -> f64 {
        let (mut total, mut prev) = (0.0, None::<f64>);
        for s in &self.steps {
            if let Some(p) = prev && s.t > p {
                total += (s.t - p).min(300.0);
            }
            let end = s.end.unwrap_or(s.t);
            prev = Some(prev.unwrap_or(0.0).max(s.t).max(end.min(s.t + 3600.0)));
            if end > s.t {
                total += (end - s.t).min(3600.0);
            }
        }
        total
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::words::phrase;
    use serde_json::json;
    use std::io::Write;

    fn at(s: i64) -> String {
        chrono::DateTime::from_timestamp(1_800_000_000 + s, 0).unwrap().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
    }
    fn says(s: i64, id: &str, content: Value) -> Value {
        json!({ "type": "assistant", "timestamp": at(s), "cwd": "/work/bakery", "message": { "id": id, "model": "claude-opus-5-6", "content": content, "stop_reason": "tool_use", "usage": { "input_tokens": 1000, "output_tokens": 100 } } })
    }
    fn uses(id: &str, name: &str, input: Value) -> Value {
        json!({ "type": "tool_use", "id": id, "name": name, "input": input })
    }
    fn gets(s: i64, id: &str, content: Value, bad: bool) -> Value {
        json!({ "type": "user", "timestamp": at(s), "message": { "content": [{ "type": "tool_result", "tool_use_id": id, "content": content, "is_error": bad }] } })
    }
    fn task() -> Value {
        json!({ "type": "user", "timestamp": at(0), "cwd": "/work/bakery", "message": { "content": "Añade el pan de espelta 🍞" } })
    }
    struct Tmp(PathBuf);
    impl Drop for Tmp {
        fn drop(&mut self) {
            let _ = std::fs::remove_file(&self.0);
        }
    }
    fn write(name: &str, lines: &[Value]) -> Tmp {
        let f = std::env::temp_dir().join(format!("plainsight-{}-{name}.jsonl", std::process::id()));
        std::fs::write(&f, lines.iter().map(|l| format!("{l}\n")).collect::<String>()).unwrap();
        Tmp(f)
    }
    fn more(f: &Tmp, b: &[u8]) {
        std::fs::OpenOptions::new().append(true).open(&f.0).unwrap().write_all(b).unwrap();
    }
    fn read(f: &Tmp) -> Trace {
        let mut t = Trace::new(&f.0, false);
        assert!(t.poll(u64::MAX));
        t
    }

    #[test]
    fn task_steps_failures_and_cost() {
        let f = write("a", &[task(), says(1, "m1", json!([{ "type": "text", "text": "I will look." }])), says(1, "m1", json!([uses("t1", "Read", json!({ "file_path": "/work/bakery/src/menu.js" }))])),
            json!({ "type": "blob", "timestamp": at(1), "message": { "content": [uses("t9", "Read", json!({}))] } }), gets(3, "t1", json!("File does not exist."), true), says(4, "m2", json!([{ "type": "text", "text": "Done." }]))]);
        let t = read(&f);
        assert_eq!(t.task, "Añade el pan de espelta 🍞");
        assert_eq!(t.steps.iter().map(|s| phrase(s.verb, &s.what, false)).collect::<Vec<_>>(), ["I will look.", "Reads src/menu.js", "Done."]);
        assert_eq!(t.steps[1].why, Some("missing"));
        assert!((t.usd() - 2.0 * (1000.0 * 4.0 + 100.0 * 20.0) / 1e6).abs() < 1e-12, "one answer in two lines is paid once");
    }

    #[test]
    fn tiny_pieces_give_the_same_result() {
        let f = write("b", &[task(), says(1, "m1", json!([uses("t1", "Bash", json!({ "command": "npm test" }))])), gets(9, "t1", json!("Exit code 1\n2 failing"), true)]);
        let (whole, mut bits) = (read(&f), Trace::new(&f.0, false));
        let mut turns = 0;
        while !bits.poll(7) {
            turns += 1;
        }
        assert!(turns > 10);
        assert_eq!(bits.steps, whole.steps);
        assert_eq!(whole.steps[0].why, Some("tests"));
        let next = format!("{}\n", says(10, "m2", json!([{ "type": "text", "text": "Listo, ñandú" }])));
        let half = next.find('ñ').unwrap() + 1; // in the middle of a letter
        more(&f, &next.as_bytes()[..half]);
        bits.poll(u64::MAX);
        assert_eq!(bits.steps.len(), 1);
        more(&f, &next.as_bytes()[half..]);
        bits.poll(u64::MAX);
        assert_eq!(bits.steps[1].what, "Listo, ñandú");
    }

    #[test]
    fn pictures_are_read_back_from_disk() {
        let f = write("c", &[task(), says(1, "m1", json!([uses("t1", "Read", json!({ "file_path": "x/cake.png" }))])), gets(2, "t1", json!([{ "type": "image", "source": { "type": "base64", "media_type": "image/png", "data": "iVBORw0KGgo=" } }]), false)]);
        let mut t = Trace::new(&f.0, false);
        while !t.poll(11) {}
        assert_eq!(t.steps[0].kind, "look");
        assert_eq!(t.image(0).unwrap(), ("image/png".into(), vec![137, 80, 78, 71, 13, 10, 26, 10]));
        assert!(t.image(5).is_none());
    }

    #[test]
    fn damaged_lines_are_skipped_and_half_letters_mended() {
        let f = write("d", &[task()]);
        more(&f, b"{broken\nnull\n");
        more(&f, format!("{}\n", says(1, "m", json!([null, { "type": "text", "text": "ok" }]))).as_bytes());
        more(&f, says(2, "n", json!([{ "type": "text", "text": "HALF" }])).to_string().replace("HALF", "a \\\\ud83d \\ud83d\\ude00 \\ud83d").as_bytes());
        more(&f, b"\n");
        let t = read(&f);
        assert_eq!(t.damaged, 1);
        assert_eq!(t.steps.iter().map(|s| s.what.as_str()).collect::<Vec<_>>(), ["ok", "a \\ud83d 😀 \u{fffd}"]);
    }
}
