//! Small helpers shared by the whole engine.
use serde_json::Value;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// Compiles a pattern once and keeps it.
macro_rules! re {
    ($p:expr) => {{
        static R: std::sync::LazyLock<regex::Regex> =
            std::sync::LazyLock::new(|| regex::Regex::new($p).expect("pattern"));
        &*R
    }};
}
pub(crate) use re;

/// The start of a text, measured as browsers do (UTF-16), and never in the middle of a letter.
pub fn cut(s: &str, max: usize) -> &str {
    if s.len() <= max {
        return s;
    }
    let mut n = 0;
    for (i, c) in s.char_indices() {
        n += c.len_utf16();
        if n > max {
            return &s[..i];
        }
    }
    s
}
pub fn len16(s: &str) -> usize {
    s.chars().map(char::len_utf16).sum()
}
pub fn now() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64())
}
pub fn text<'a>(v: &'a Value, key: &str) -> Option<&'a str> {
    v.get(key).and_then(Value::as_str).filter(|s| !s.is_empty())
}
pub fn owned(v: &Value, key: &str) -> Option<String> {
    text(v, key).map(str::to_owned)
}
pub fn read_json(f: &Path) -> Option<Value> {
    serde_json::from_slice(&fs::read(f).ok()?).ok()
}
pub fn user_home() -> PathBuf {
    std::env::home_dir().unwrap_or_default()
}
/// The last part of a path, of this system or of another one.
pub fn base(p: &str) -> &str {
    p.trim_end_matches(['/', '\\']).rsplit(['/', '\\']).next().unwrap_or("")
}

/// Writes a file that only its owner can read, all at once.
pub fn write_private(f: &Path, body: &str) -> std::io::Result<()> {
    if let Some(dir) = f.parent() {
        let mut b = fs::DirBuilder::new();
        b.recursive(true);
        #[cfg(unix)]
        std::os::unix::fs::DirBuilderExt::mode(&mut b, 0o700);
        b.create(dir)?;
    }
    let tmp = f.with_extension(format!("{}.tmp", std::process::id()));
    let mut o = fs::OpenOptions::new();
    o.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut o, 0o600);
    o.open(&tmp)?.write_all(body.as_bytes())?;
    fs::rename(&tmp, f)
}

/// The Mac app, when the person has it. It keeps its own choices, so with another home it does not count.
pub fn mac_app() -> Option<PathBuf> {
    if !cfg!(target_os = "macos") || std::env::var_os("PLAINSIGHT_HOME").is_some_and(|x| !x.is_empty()) {
        return None;
    }
    let ours = |a: &PathBuf| fs::read_to_string(a.join("Contents/Info.plist")).is_ok_and(|t| t.contains("io.github.agent-plainsight"));
    [user_home().join("Applications"), "/Applications".into()].into_iter().map(|d| d.join("Agent Plainsight.app")).find(ours)
}
/// Opens the app, or brings it to the front.
pub fn open_mac_app(app: &Path) -> bool {
    std::process::Command::new("/usr/bin/open").arg(app).status().is_ok_and(|s| s.success())
}

/// Opens an address in the person's browser, on any system.
pub fn open_browser(url: &str) {
    let (cmd, args): (&str, Vec<&str>) = if cfg!(target_os = "macos") {
        ("open", vec![url])
    } else if cfg!(windows) {
        ("rundll32", vec!["url.dll,FileProtocolHandler", url])
    } else {
        ("xdg-open", vec![url])
    };
    launch(std::process::Command::new(cmd).args(args)); // no browser here: the address is still printed
}

/// Starts a program that lives by itself, and never leaves a dead one behind.
pub fn launch(c: &mut std::process::Command) -> bool {
    use std::process::Stdio;
    c.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(c, 0);
    #[cfg(windows)]
    std::os::windows::process::CommandExt::creation_flags(c, 0x0000_0008); // DETACHED_PROCESS
    match c.spawn() {
        Ok(mut p) => {
            std::thread::spawn(move || p.wait());
            true
        }
        Err(_) => false,
    }
}
