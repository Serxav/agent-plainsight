//! Agent Plainsight: see what your agents do, in plain words. One program, nothing else to install.
mod codex;
mod list;
mod mcp;
mod prices;
mod sample;
mod scan;
mod server;
mod store;
mod trace;
mod util;
mod words;

use std::io::Read;
use std::time::Duration;

const HELP: &str = "Agent Plainsight: see what your Claude Code and Codex agents do, in plain words.

  agent-plainsight            opens the window in your browser
  agent-plainsight --no-open  only prints its address
  agent-plainsight agents     lists your agents here (--all, --es, or the id of one)
  agent-plainsight mcp        the door for Claude and Codex, used by the plugin
";

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let has = |a: &str| args.iter().any(|x| x == a);
    match args.first().map(String::as_str) {
        Some("mcp") => return mcp::main(),
        Some("agents") => {
            let _ = list::main(&args[1..]); // the reader of a pipe may leave early
            return;
        }
        Some("--version" | "-V") => return println!("{}", server::VERSION),
        Some("--help" | "-h") => return print!("{HELP}"),
        Some("--background" | "--pipe" | "--no-open") | None => {}
        Some(_) => {
            eprint!("{HELP}");
            std::process::exit(2);
        }
    }
    let background = has("--background");
    let w = server::Window::open(background.then_some(Duration::from_secs(900))).unwrap_or_else(|e| {
        eprintln!("The window could not start: {e}");
        std::process::exit(1);
    });
    let me = w.clone();
    let _ = ctrlc::set_handler(move || {
        me.close();
        std::process::exit(0);
    });
    if has("--pipe") {
        // the Mac app: the address goes out as JSON, and the engine leaves when its input closes
        println!("{}", serde_json::json!({ "url": w.url() }));
        let _ = std::io::stdin().read_to_end(&mut Vec::new());
        w.close();
        return;
    }
    if !background {
        println!("\n  Agent Plainsight\n\n  {}\n\n  This address works only on this computer. Press Ctrl+C to close.\n", w.url());
        if !has("--no-open") {
            util::open_browser(&w.url());
        }
    }
    loop {
        std::thread::park();
    }
}
