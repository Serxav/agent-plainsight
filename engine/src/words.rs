//! Turns what an agent does into words that need no programming knowledge.
//! A step keeps a verb and an object, never a finished sentence, so the window can show it in any language.
use crate::util::{cut, len16, re, text};
use serde_json::Value;

pub struct Said {
    pub kind: &'static str,
    pub verb: &'static str,
    pub what: String,
}
fn s(kind: &'static str, verb: &'static str, what: &str) -> Said {
    let l = cut(what, 2000).trim().split('\n').next().unwrap_or("");
    Said { kind, verb, what: if len16(l) > 140 { format!("{}…", cut(l, 139)) } else { l.to_owned() } }
}
fn short(p: &str) -> String {
    let parts: Vec<&str> = p.split(['/', '\\']).filter(|x| !x.is_empty()).collect();
    parts[parts.len().saturating_sub(2)..].join("/")
}

/// One tool call -> { kind, verb, what }. kind decides icon and colour: read, look, write, run, web, agent, talk, you.
pub fn describe(name: &str, i: &Value) -> Said {
    let g = |k: &str| text(i, k).unwrap_or("");
    match name {
        "Read" => {
            let p = g("file_path");
            if re!(r"(?i)\.(png|jpe?g|webp|gif)$").is_match(p) { s("look", "look", &short(p)) } else { s("read", "read", &short(p)) }
        }
        "Write" => s("write", "write", &short(g("file_path"))),
        "Edit" | "MultiEdit" => s("write", "edit", &short(g("file_path"))),
        "NotebookEdit" => s("write", "edit", &short(g("notebook_path"))),
        "Grep" | "Glob" => s("read", "find", g("pattern")),
        "WebFetch" => s("web", "page", g("url")),
        "WebSearch" => s("web", "web", g("query")),
        "Agent" | "Task" => s("agent", "ask", text(i, "description").unwrap_or(g("subagent_type"))),
        "Skill" => s("read", "skill", g("skill")),
        "TodoWrite" | "TaskCreate" | "TaskUpdate" => s("talk", "plan", ""),
        "AskUserQuestion" => s("talk", "question", ""),
        "SubagentHandback" => s("talk", "deliver", ""),
        "ToolSearch" => s("run", "gear", ""),
        "Bash" | "PowerShell" => command(i),
        _ => {
            if let Some(rest) = name.strip_prefix("mcp__") {
                let mut parts = rest.split("__");
                let server = parts.next().unwrap_or("").replace('_', " ");
                return s("run", "tool", &format!("{server}: {}", parts.collect::<Vec<_>>().join(" ").replace('_', " ")));
            }
            s("run", "tool", if name.is_empty() { "?" } else { name })
        }
    }
}

fn command(i: &Value) -> Said {
    let all = text(i, "command").unwrap_or("").trim();
    let c = &*re!(r#"^cd\s+(?:"[^"]*"|'[^']*'|\S+)\s*&&\s*"#).replace(all, "");
    if re!(r"^git push\b").is_match(c) {
        return s("write", "publish", "");
    }
    if re!(r"^git (add\b[\s\S]*&&\s*git )?commit\b").is_match(c) {
        return s("write", "save", "");
    }
    if re!(r"^(npx |bunx )?(npm (run )?test|pnpm (run )?test|yarn test|bun test|node --test|pytest|python3? -m pytest|vitest|jest|cargo test|go test)\b").is_match(c) {
        return s("run", "test", "");
    }
    if re!(r"^(npm (i|ci|install)|pnpm (i|install|add)|yarn (install|add)|bun (install|add)|pip3? install|uv (sync|add)|brew install|cargo add)\b").is_match(c) {
        return s("run", "install", "");
    }
    if let Some(m) = re!(r"^(?:cat|head|tail|less)\s+(?:-\S+\s+)*([^\s|;&<>-][^\s|;&<>]*)\s*$").captures(c) {
        return s("read", "read", &short(&m[1]));
    }
    let about = text(i, "description");
    if about.is_none() && re!(r"^(ls|tree|find)\b").is_match(c) {
        return s("read", "list", "");
    }
    // Claude writes a short description of most commands: it says it better than the command itself
    about.map_or_else(|| s("run", "run", c), |d| s("run", "does", d))
}

/// Groups errors, so the same stumble is recognised when it happens twice.
pub fn cause(e: &str, verb: &str) -> &'static str {
    if re!(r"(?i)user doesn't want to proceed|user rejected|denied by the user").is_match(e) {
        return "declined";
    }
    // a program that ran and failed can print anything, so its own signs come first
    if re!(r"^Exit code [0-9]").is_match(e) {
        if verb == "test" {
            return "tests";
        }
        if re!(r"(?i)^Exit code 143\b|timed out").is_match(e) {
            return "timeout";
        }
        return if re!(r"(?i)No such file|ENOENT").is_match(e) { "missing" } else { "program" };
    }
    if re!(r"(?i)hook (error|blocked|denied)|blocked by .*hook").is_match(e) {
        "hook"
    } else if re!(r"(?i)requires? approval|requested permissions|haven't granted|permission .*denied|was blocked").is_match(e) {
        "permission"
    } else if re!(r"(?i)has not been read yet|modified since read|String to replace not found").is_match(e) {
        "stale"
    } else if re!(r"(?i)does not exist|No such file|ENOENT").is_match(e) {
        "missing"
    } else if re!(r"(?i)timed out|timeout").is_match(e) {
        "timeout"
    } else if re!(r"(?i)ENOTFOUND|ECONNREFUSED|ECONNRESET|status code [45][0-9][0-9]|fetch failed|maxContentLength").is_match(e) {
        "network"
    } else if re!(r"Traceback|Error:").is_match(e) {
        "program"
    } else {
        "other"
    }
}

/// The step as a sentence. The window has its own table, in web/words.js; this one is for Claude and for the terminal.
pub fn phrase(verb: &str, what: &str, es: bool) -> String {
    let (en_, es_) = match verb {
        "look" => ("Looks at the picture {}", "Mira la imagen {}"),
        "read" => ("Reads {}", "Lee {}"),
        "write" => ("Writes {}", "Escribe {}"),
        "edit" => ("Changes {}", "Cambia {}"),
        "find" => ("Searches for “{}”", "Busca «{}»"),
        "list" => ("Looks through the files", "Mira qué archivos hay"),
        "page" => ("Opens the page {}", "Abre la página {}"),
        "web" => ("Searches the web: {}", "Busca en internet: {}"),
        "ask" => ("Asks another agent: {}", "Encarga a otro agente: {}"),
        "skill" => ("Follows the guide {}", "Sigue la guía {}"),
        "plan" => ("Updates its to-do list", "Pone al día su lista de tareas"),
        "question" => ("Asks you something", "Te pregunta algo"),
        "deliver" => ("Hands in its work", "Entrega su trabajo"),
        "gear" => ("Gets a tool it needs", "Prepara una herramienta que necesita"),
        "tool" => ("Uses {}", "Usa {}"),
        "test" => ("Runs the tests", "Pasa las pruebas"),
        "install" => ("Installs what the project needs", "Instala lo que necesita el proyecto"),
        "save" => ("Saves a version of the work", "Guarda una versión del trabajo"),
        "publish" => ("Uploads the work", "Sube el trabajo"),
        "run" => ("Runs {}", "Ejecuta {}"),
        "request" => ("You asked: {}", "Pediste: {}"),
        _ => ("{}", "{}"),
    };
    (if es { es_ } else { en_ }).replacen("{}", what, 1)
}
pub fn cause_text(why: &str, es: bool) -> &'static str {
    let (a, b) = match why {
        "permission" => ("it needed a permission it did not have", "necesitaba un permiso que no tenía"),
        "hook" => ("a rule of yours stopped it", "lo paró una norma tuya"),
        "missing" => ("the file does not exist", "el archivo no existe"),
        "stale" => ("the file had changed or was not read first", "el archivo había cambiado o no lo había leído antes"),
        "tests" => ("the tests found a problem", "las pruebas encontraron un problema"),
        "timeout" => ("it took too long", "tardó demasiado"),
        "network" => ("the internet or a website failed", "falló internet o una página"),
        "declined" => ("you said no", "dijiste que no"),
        "program" => ("a program failed", "falló un programa"),
        _ => ("another reason", "otra causa"),
    };
    if es { b } else { a }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn words_and_causes() {
        let es = |n: &str, i: Value| { let d = describe(n, &i); phrase(d.verb, &d.what, true) };
        assert_eq!(es("Bash", json!({ "command": "cd \"/a b\" && npm test" })), "Pasa las pruebas");
        assert_eq!(es("Bash", json!({ "command": "cat src/menu.js" })), "Lee src/menu.js");
        assert_eq!(es("Bash", json!({ "command": "x", "description": "Count words" })), "Count words");
        assert_eq!(es("mcp__my_shop__list_orders", json!({})), "Usa my shop: list orders");
        assert_eq!(es("Read", Value::Null), "Lee ");
        assert_eq!(cause("The user doesn't want to proceed with this tool use.", ""), "declined");
        assert_eq!(cause("File has not been read yet.", ""), "stale");
    }
}
