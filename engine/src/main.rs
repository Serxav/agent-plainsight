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

  plainsight            opens the window: the Mac app if you have it, or your browser
  plainsight --browser  opens it in your browser
  plainsight --no-open  only prints its address
  plainsight agents     lists your agents here (--all, --es, or the id of one)
  plainsight update     gets the latest version
  plainsight mcp        the door for Claude and Codex, used by the plugin
";

/// The latest version, with the same line that installs it.
fn update() {
    const FROM: &str = "https://raw.githubusercontent.com/Serxav/agent-plainsight/main/install";
    if cfg!(windows) {
        return println!("Close Agent Plainsight and paste this in PowerShell:\n\n  irm {FROM}.ps1 | iex"); // a program cannot replace itself there
    }
    let done = std::process::Command::new("sh").args(["-c", &format!("s=$(curl -fsSL {FROM}.sh) && printf '%s\\n' \"$s\" | sh")]).status();
    if !done.is_ok_and(|s| s.success()) {
        eprintln!("Agent Plainsight: it could not be updated. You still have version {}.", server::VERSION);
        std::process::exit(1);
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let has = |a: &str| args.iter().any(|x| x == a);
    match args.first().map(String::as_str) {
        Some("mcp") => return mcp::main(),
        Some("agents") => {
            let _ = list::main(&args[1..]); // the reader of a pipe may leave early
            return;
        }
        Some("update") => return update(),
        Some("--version" | "-V") => return println!("{}", server::VERSION),
        Some("--help" | "-h") => return print!("{HELP}"),
        None if util::mac_app().is_some_and(|a| util::open_mac_app(&a)) => return println!("Agent Plainsight is open. For the browser: plainsight --browser"),
        Some("--background" | "--pipe" | "--no-open" | "--browser") | None => {}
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
