//! Reads what Codex, OpenAI's agent, leaves in its own folder: the same steps, words and cost, from another kind of trace.
use crate::prices::openai;
use crate::scan::Found;
use crate::scan::{entries, stat};
use crate::trace::{Answer, Step, Trace};
use crate::util::{cut, now, re, text, user_home};
use crate::words::{Said, cause, describe};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::path::{Path, PathBuf};

pub fn home() -> PathBuf {
    std::env::var_os("CODEX_HOME").filter(|x| !x.is_empty()).map_or_else(|| user_home().join(".codex"), PathBuf::from)
}

pub fn scan(home: &Path) -> Vec<Found> {
    // the names a person gave to their conversations: the last one counts
    let names: HashMap<String, String> = std::fs::read_to_string(home.join("session_index.jsonl")).unwrap_or_default().lines().filter_map(|l| {
        let d = serde_json::from_str::<Value>(l).ok()?;
        Some((text(&d, "id")?.to_owned(), text(&d, "thread_name")?.to_owned()))
    }).collect();
    let mut found = Vec::new();
    look(&home.join("sessions"), 0, &names, &mut found);
    found
}
fn look(dir: &Path, depth: usize, names: &HashMap<String, String>, found: &mut Vec<Found>) {
    for e in entries(dir) {
        let Ok(kind) = e.file_type() else { continue };
        if kind.is_dir() && depth < 3 {
            look(&e.path(), depth + 1, names, found);
        } else if kind.is_file()
            && let Some(m) = re!(r"^rollout-.*-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.jsonl$").captures(&e.file_name().to_string_lossy())
            && let Some((size, updated)) = stat(&e.path())
        {
            found.push(Found { codex: true, id: m[1].to_owned(), project: "Codex".into(), file: e.path(), size, updated, title: names.get(&m[1]).cloned(), ..Default::default() });
        }
    }
}

/// Codex does not say which conversations are open: a turn that began and did not end is still going, if it moved lately.
pub fn state(f: &Found, failed: bool, ended: bool) -> &'static str {
    if failed {
        "error"
    } else if ended {
        "done"
    } else if now() - f.updated < 20.0 * 60.0 {
        "working"
    } else {
        "cut"
    }
}

fn words(c: &Value) -> String {
    c.as_array().into_iter().flatten().filter_map(|b| b["text"].as_str()).collect::<Vec<_>>().join("\n")
}

impl Trace {
    pub(crate) fn codex(&mut self, kind: &str, p: &Value, t: f64) {
        self.first.get_or_insert(t);
        self.last = Some(t);
        match kind {
            "session_meta" => {
                if self.cwd.is_none() {
                    self.cwd = text(p, "cwd").map(str::to_owned);
                }
                if p["source"] == "exec" {
                    self.agent = Some("codex".into()); // sent by a program or by another agent, not typed by a person
                }
            }
            "turn_context" => self.model = text(p, "model").map(str::to_owned).or(self.model.take()),
            _ => match p["type"].as_str().unwrap_or("") {
                "task_started" => (self.ended, self.api_error) = (false, None),
                "task_complete" => self.ended = true,
                "turn_aborted" => self.ended = self.agent.is_none(), // a person who stops it stays in the conversation
                "error" => self.api_error = Some(cut(text(p, "message").unwrap_or("error"), 500).to_owned()),
                "token_count" => self.count(&p["info"], t),
                "item_completed" => {
                    let ms = |k: &str| p[k].as_f64().filter(|x| *x > 0.0).map(|x| x / 1000.0);
                    let end = ms("completed_at_ms").unwrap_or(t);
                    self.item(&p["item"], ms("started_at_ms").unwrap_or(end).min(end), end);
                }
                _ => {}
            },
        }
    }

    fn count(&mut self, i: &Value, t: f64) {
        let (Some(model), Some(total)) = (self.model.clone(), i["total_token_usage"]["total_tokens"].as_u64()) else { return };
        let u = &i["last_token_usage"];
        if !u.is_object() || std::mem::replace(&mut self.counted, total) == total {
            return; // the same count is sometimes written twice
        }
        let price = openai(&model, u);
        if price.is_none() {
            self.unpriced.insert(model.clone());
        }
        let n = |k: &str| u[k].as_f64().unwrap_or(0.0);
        let id = format!("{}:{}", self.file.file_name().unwrap_or_default().to_string_lossy(), self.answers.len());
        self.answers.push(Answer { id, t, model, cost: price.unwrap_or_default(), prompt: n("input_tokens"), out: n("output_tokens") });
    }

    fn item(&mut self, i: &Value, t: f64, end: f64) {
        let id = text(i, "id").unwrap_or("");
        let mut act = |tool: &str, input: Value, error: Option<String>| {
            let Said { kind, verb, what } = describe(tool, &input);
            let detail = ["command", "file_path", "url", "query"].iter().find_map(|k| text(&input, k)).unwrap_or("");
            let why = error.as_deref().map(|e| cause(e, verb));
            self.add(Step {
                t, end: Some(end), kind, verb, what, tool: Some(tool.to_owned()), id: Some(id.to_owned()), target: text(&input, "file_path").map(str::to_owned),
                detail: Some(cut(detail, 600).to_owned()), error: error.map(|e| cut(&e, 500).to_owned()), why, ..Default::default()
            });
        };
        match i["type"].as_str().unwrap_or("") {
            "UserMessage" => self.request(words(&i["content"]).trim(), t),
            "AgentMessage" => {
                let x = words(&i["content"]);
                if !x.trim().is_empty() {
                    self.add(Step { t, end: Some(end), kind: "talk", verb: "say", what: cut(x.trim(), 4000).to_owned(), ..Default::default() });
                }
            }
            "CommandExecution" => {
                let command = i["command"].as_array().and_then(|c| c.last()).and_then(Value::as_str).unwrap_or("");
                let out = i["aggregated_output"].as_str().unwrap_or("");
                let error = match i["exit_code"].as_i64() {
                    Some(0) => None,
                    Some(1) if out.trim().is_empty() && re!(r"\b(rg|grep|diff)\b").is_match(command) => None, // it looked and found nothing: not a failure
                    Some(n) => Some(format!("Exit code {n}\n{out}")),
                    None if i["status"] == "completed" => None,
                    None => Some(if out.is_empty() { "It did not run." } else { out }.to_owned()),
                };
                act("Bash", json!({ "command": command }), error);
            }
            "FileChange" => {
                let error = (i["status"] == "failed").then(|| text(i, "stderr").unwrap_or("The change could not be made.").to_owned());
                for (path, c) in i["changes"].as_object().into_iter().flatten() {
                    act(if c["type"] == "add" { "Write" } else { "Edit" }, json!({ "file_path": path }), error.clone());
                }
            }
            "ImageView" => act("Read", json!({ "file_path": i["path"] }), None),
            "McpToolCall" => {
                let error = (i["status"] == "failed").then(|| text(&i["error"], "message").unwrap_or("The tool failed.").to_owned());
                act(&format!("mcp__{}__{}", text(i, "server").unwrap_or(""), text(i, "tool").unwrap_or("")), json!({}), error);
            }
            "Extension" => match (text(i, "kind").unwrap_or(""), text(&i["action"], "url")) {
                ("web.search", Some(url)) => act("WebFetch", json!({ "url": url }), None),
                ("web.search", None) => act("WebSearch", json!({ "query": i["query"] }), None),
                (kind, _) => act(&kind.replace(['.', '_'], " "), json!({}), None),
            },
            _ => {}
        }
    }
}
