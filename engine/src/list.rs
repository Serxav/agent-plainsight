//! Lists the agents on this computer in the terminal: agent-plainsight agents [--es] [--all] [id of one agent, to see its steps]
use crate::scan::{agent_state, claude_home, scan};
use crate::trace::Trace;
use crate::util::{base, cut};
use crate::words::{cause_text, phrase};
use std::io::Write;

/// A trace can hold anything a web page said: no control characters reach the terminal.
fn clean(s: &str) -> String {
    s.chars().map(|c| if c.is_control() { ' ' } else { c }).collect()
}
fn time(s: f64) -> String {
    if s < 60.0 { format!("{s:.0} s") } else { format!("{:.0} min {:.0} s", (s / 60.0).floor(), s % 60.0) }
}

pub fn main(args: &[String]) -> std::io::Result<()> {
    let has = |a: &str| args.iter().any(|x| x == a);
    let (es, want) = (has("--es"), args.iter().find(|a| !a.starts_with("--")));
    let w = |a: &'static str, b: &'static str| if es { b } else { a };
    let all: Vec<_> = scan(&claude_home()).into_iter().filter(|f| f.agent).collect();
    let chosen: Vec<_> = all.iter().filter(|a| want.is_none_or(|w| a.id.starts_with(w.as_str()))).take(if want.is_some() || has("--all") { usize::MAX } else { 20 }).collect();
    let mut out = std::io::stdout().lock();
    if chosen.is_empty() {
        writeln!(out, "{}", w("No agents found yet.", "Todavía no hay agentes."))?;
    }
    for f in &chosen {
        let mut t = Trace::new(&f.file, false);
        t.poll(u64::MAX);
        let state = match agent_state(f, t.api_error.is_some(), t.ended) {
            "working" => w("working", "trabajando"),
            "quiet" => w("quiet", "sin noticias"),
            "done" => w("done", "terminado"),
            "cut" => w("cut short", "cortado"),
            "error" => "error",
            _ => w("unknown", "no se sabe"),
        };
        let bad = t.steps.iter().filter(|s| s.error.is_some()).count();
        writeln!(out, "{state:<12} {}", clean(f.title.as_deref().or(f.kind.as_deref()).unwrap_or(&f.id)))?;
        let mut facts = vec![cut(&f.id, 8).to_owned(), clean(t.cwd.as_deref().map_or(&f.project, base)), clean(f.kind.as_deref().unwrap_or("")), time(t.last.unwrap_or(0.0) - t.first.unwrap_or(0.0)), format!("{} {}", t.steps.len(), w("steps", "pasos"))];
        if bad > 0 {
            facts.push(format!("{bad} {}", w("failed", "fallidos")));
        }
        facts.push(format!("{}${:.3}", if t.priced() { "" } else { "≥ " }, t.usd()));
        facts.retain(|x| !x.is_empty());
        writeln!(out, "{:<12} {}", "", facts.join(" · "))?;
        if want.is_some() {
            for s in &t.steps {
                let why = s.why.map_or_else(String::new, |y| format!("  ✗ {}", cause_text(y, es)));
                writeln!(out, "  {:>12}  {}{why}", time(s.t - t.first.unwrap_or(0.0)), cut(&clean(&phrase(s.verb, &s.what, es)), 160))?;
            }
        }
    }
    if all.len() > chosen.len() && want.is_none() {
        writeln!(out, "\n+{} {}", all.len() - chosen.len(), w("more, with --all", "más, con --all"))?;
    }
    Ok(())
}
