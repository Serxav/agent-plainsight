<div align="center">

<img src=".claude-plugin/icon.png" alt="" width="96">

# Agent Plainsight

**Your agent says “done”. See if it is.**

A window for your Claude Code and Codex agents:<br>what they did, what needs you and what it cost, in plain words.

<img src="https://img.shields.io/badge/macOS%20·%20Linux%20·%20Windows-15191a" alt="macOS, Linux and Windows"> <img src="https://img.shields.io/badge/runs%20only%20on%20your%20computer-257de0" alt="Runs only on your computer"> <img src="https://img.shields.io/badge/one%20small%20program,%20in%20Rust-6a4ce2" alt="One small program, in Rust"> <img src="https://img.shields.io/badge/license-MIT-168a50" alt="MIT license">

[Start](#start) · [What it tells you](#what-it-tells-you) · [Your data](#your-data-stays-yours) · [Good to know](#good-to-know)

<img src="docs/film.webp" alt="A short film: your agents work and you cannot see it, so you ask once, seven agents take one job, the panel builds itself, you follow every job out and back, one says done but its last tests failed, and you rewind to the exact moment" width="900">

</div>

Agents finish with “all ready” when the last tests failed, when nobody ran anything, or halfway through. Agent Plainsight reads what really happened and puts those jobs at the top. One button takes you to the exact moment. Another copies a message, ready to paste, that asks for the fix.

You do not need to know how to program to read it.

## Start

In Claude Code:

```
/plugin install agent-plainsight --marketplace Serxav/agent-plainsight
```

Then ask *“What did my agents do today?”*, or type `/agent-plainsight:plainsight`.

There is nothing to set up: it finds the history Claude Code and Codex already keep, from every project. No agents yet? Press **Example** and watch an invented bakery open its online shop.

<details>
<summary><b>Without the plugin, or as a Mac app</b></summary>
<br>

With [Rust](https://rustup.rs) installed:

```
git clone https://github.com/Serxav/agent-plainsight
cd agent-plainsight/engine && cargo run --release
```

For a Mac app with its own window and icon, run `app/build.sh` in that folder. It goes to your Applications.

</details>

## What it tells you

### Where it failed, and why

Every stumble is marked on the timeline, with what it means and what you can do.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/moment-dark.png">
  <img src="docs/moment-light.png" alt="A job open at the step where the tests failed, with the reason in plain words">
</picture>

### The journey of every request

What you asked, who Claude sent, who worked at the same time, who came back and who did not. Press **Play the journey** and the camera follows the work.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/journey-dark.png">
  <img src="docs/journey-light.png" alt="A request going from you to Claude, out to seven agents, and back as an answer">
</picture>

### Who does what

Your whole team at a glance: who finds out, who makes, who checks, who is working now and who did not finish.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/team-dark.png">
  <img src="docs/team-light.png" alt="Claude and the agents it sends, in three groups, and the steps every job goes through">
</picture>

### How an agent really works

Follow one live, or replay a finished job and watch it go from tool to tool.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/agent-dark.png">
  <img src="docs/agent-light.png" alt="One agent, what it knows, what it works with and what watches over it">
</picture>

### Where the money goes

By day, project, agent and model, and how much goes on rereading the same conversation. It can warn you when a day passes your limit.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/spend-dark.png">
  <img src="docs/spend-light.png" alt="Spending by day, and what it goes on">
</picture>

### And also

| | |
|:--|:--|
| 🔎 **Is it really done?** | Failing tests at the end, programs changed and never checked, jobs cut short, gone silent or hitting the same wall. |
| ☀️ **What happened today?** | What was done, what needs you and what it cost, next to a usual day. Ready to copy as a short summary. |
| 📉 **Who is getting worse?** | Agents that stumble at least twice as much as in the month before. |
| ⚖️ **Which agents deliver?** | All of them side by side: finished jobs, stumbles, time and cost. |
| 👉 **“Show me”** | Ask Claude *“Why did the last agent fail? Show me.”* It moves the window to the exact step, with a note beside it. |

## Your data stays yours

- **Nothing leaves your computer.** No account, no analytics. The plugin only goes online once, to download the engine from this project's releases, and checks its fingerprint before starting it.
- **It only looks.** It reads files under `~/.claude` and `~/.codex` and never changes them. It cannot start, stop or change an agent, and adds no hooks that slow them down.
- **Only you can open it.** The window answers on your own computer, with a key made at each start.
- What Claude reads through the plugin becomes part of your conversation with Claude, like anything else you show it.

## Good to know

- **It would rather stay silent than accuse wrongly.** A job is marked for failing tests only if no later check went well. It cannot tell whether the work is what you wanted: that is still your call.
- **Costs are estimates** at Anthropic's and OpenAI's public API prices. With a subscription they are not your bill. A model without a known price is never guessed.
- **It is fast with big histories.** On the author's Mac it reads more than 650 jobs from a 9 GB history folder in about 2 seconds.
- The format of these histories is not documented, so a future version may need an update here.
- English and Spanish, light and dark.

## Development

`engine/` is the program, `web/` the window (no build step) and `app/` the Mac app. After changing any of them:

```
cd engine && cargo test && cargo build --release && cd .. && node --test
```

Every change is tested on macOS, Linux and Windows. Every trace in the tests and in the example is invented: never add a real one.

---

<p align="center">Independent project, not affiliated with Anthropic or OpenAI. <a href="LICENSE">MIT</a>.</p>
