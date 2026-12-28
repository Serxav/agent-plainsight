<div align="center">

<img src=".claude-plugin/icon.png" alt="" width="88">

# Agent Plainsight

### Your agent says “done”. See if it is.

A window onto your Claude Code and Codex agents:<br>what they did, where they failed and what it cost, in plain words.

<img src="https://img.shields.io/badge/macOS%20·%20Linux%20·%20Windows-15191a" alt="macOS, Linux and Windows"> <img src="https://img.shields.io/badge/nothing%20leaves%20your%20computer-257de0" alt="Nothing leaves your computer"> <img src="https://img.shields.io/badge/made%20in%20Rust-6a4ce2" alt="Made in Rust"> <img src="https://img.shields.io/badge/license-MIT-168a50" alt="MIT license">

**[Install](#install)** · **[Look inside](#look-inside)** · **[Privacy](#privacy)** · **[Questions](#questions)**

<br>

<img src="docs/film.webp" alt="A short film: your agents work and you cannot see it, so you ask once, seven agents take one job, the panel builds itself, you follow every job out and back, one says done but its last tests failed, and you rewind to the exact moment" width="800">

</div>

<br>

Agents say “all ready” when the last tests failed, when nobody ran any, or when they stopped halfway. Agent Plainsight reads the history they leave on your computer and tells you which jobs need a look, and why.

- **See what needs you first.** Failing tests, changes nobody checked, jobs cut short or gone silent.
- **Go to the exact moment.** One click opens the step that went wrong, explained without jargon.
- **Get it fixed.** Copy a ready-made message and paste it to your agent.

You do not need to be a programmer to read it.

## Install

In Claude Code:

```
/plugin install agent-plainsight --marketplace Serxav/agent-plainsight
```

Then ask *“What did my agents do today?”* or type `/agent-plainsight:plainsight`.

There is nothing to set up. It finds what Claude Code and Codex have already saved, from every project. No agents yet? Press **Example** and watch an invented bakery open its online shop.

<details>
<summary><b>Run it without the plugin, or as a Mac app</b></summary>
<br>

You need [Rust](https://rustup.rs):

```
git clone https://github.com/Serxav/agent-plainsight
cd agent-plainsight/engine
cargo run --release
```

For a Mac app with its own window and icon, run `bash app/build.sh` from the `agent-plainsight` folder. It goes to the Applications folder in your home.

</details>

## Look inside

### Your day in five seconds

What needs a look, what is running now, and how today compares with a usual day.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/today-dark.webp">
  <img src="docs/today-light.webp" alt="The Today page: two jobs need a look, one of them because it says it finished but its last tests failed">
</picture>

### The moment it went wrong

Every stumble is marked on the timeline, with what it means and what you can do about it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/moment-dark.webp">
  <img src="docs/moment-light.webp" alt="A job open at the step where the tests failed, with the reason in plain words">
</picture>

### The journey of a request

What you asked, which agents Claude sent, who worked at the same time and what came back. Press **Play the journey** and follow it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/journey-dark.webp">
  <img src="docs/journey-light.webp" alt="A request going from you to Claude, out to seven agents, and back as an answer">
</picture>

### Your whole team

Who finds out, who makes, who checks, and who is working right now.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/team-dark.webp">
  <img src="docs/team-light.webp" alt="Claude and the agents it sends, in three groups, and the steps every job goes through">
</picture>

<details>
<summary><b>More: how one agent works, and where the money goes</b></summary>

### How one agent works

Follow it live, or replay a finished job from tool to tool.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/agent-dark.webp">
  <img src="docs/agent-light.webp" alt="One agent, what it knows, what it works with and what watches over it">
</picture>

### Where the money goes

By day, project, agent and model. It can warn you when a day passes your limit.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/spend-dark.webp">
  <img src="docs/spend-light.webp" alt="Spending by day, and what it goes on">
</picture>

</details>

### Ask Claude to show you

The plugin also lets Claude use the window. Ask *“Why did the last agent fail? Show me.”* and it opens the exact step, with a note beside it.

## Privacy

- **Nothing leaves your computer.** No account and no analytics. The plugin goes online once, to download the program from this project's releases, and checks its fingerprint before starting it.
- **It only looks.** It reads files under `~/.claude` and `~/.codex` and never changes them. It cannot start, stop or change an agent.
- **Only you can open it.** The window answers only on your own computer, with a new key at each start.
- **When Claude reads a job for you,** that text becomes part of your conversation with Claude, like anything else you show it.

## Questions

<details>
<summary><b>Can it be wrong about a failed job?</b></summary>
<br>

It would rather stay silent than accuse wrongly: a job is marked for failing tests only if no later check went well. It cannot tell whether the work is what you wanted. That is still your call.

</details>

<details>
<summary><b>Are the costs what I will pay?</b></summary>
<br>

They are estimates at Anthropic's and OpenAI's public API prices. With a subscription they are not your bill. When a model has no known price, it says so instead of guessing.

</details>

<details>
<summary><b>Does it slow my agents down?</b></summary>
<br>

No. It adds nothing to them: it only reads the files they leave. A 9 GB history with more than 650 jobs opened in about 2 seconds on a Mac.

</details>

<details>
<summary><b>What if Claude Code or Codex change their files?</b></summary>
<br>

Their format is not documented, so a future version may need an update here. If something looks wrong, open an issue, but never paste a real history in it.

</details>

<details>
<summary><b>Which languages does it speak?</b></summary>
<br>

English and Spanish, in light and dark.

</details>

## Contributing

`engine/` is the program, `web/` the window (no build step) and `app/` the Mac app. After any change:

```
cd engine && cargo test && cargo build --release && cd .. && node --test
```

Every change is tested on macOS, Linux and Windows. All the histories in the tests and the example are invented: please never add a real one.

---

<p align="center">Independent project, not affiliated with Anthropic or OpenAI. <a href="LICENSE">MIT license</a>.</p>
