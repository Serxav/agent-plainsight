<div align="center">

<img src=".claude-plugin/icon.png" alt="" width="88">

# Agent Plainsight

### Your agent says “done”. See if it is.

A window onto your Claude Code and Codex agents:<br>what they did, where they failed and what it cost, in plain words.

<img src="https://img.shields.io/badge/macOS%20·%20Linux%20·%20Windows-15191a" alt="macOS, Linux and Windows"> <img src="https://img.shields.io/badge/your%20history%20stays%20on%20your%20computer-257de0" alt="Your history stays on your computer"> <img src="https://img.shields.io/badge/made%20in%20Rust-6a4ce2" alt="Made in Rust"> <img src="https://img.shields.io/badge/license-MIT-168a50" alt="MIT license">

**[Install](#install)** · **[Look inside](#look-inside)** · **[Privacy](#privacy)** · **[Questions](#questions)**

<br>

<picture>
  <source type="image/avif" srcset="docs/film.avif">
  <img src="docs/film.webp" alt="A short film: your agents work and you cannot see it, so you ask once, seven agents take one job, the panel builds itself, you follow every job out and back, one says done but its last tests failed, and you rewind to the exact moment" width="800">
</picture>

<a href="https://github.com/user-attachments/assets/b41510c7-47dd-441a-b7f7-fb01487f8a47">▶ Watch it with sound</a>

</div>

<br>

Agents say “all ready” when the last tests failed, when nobody ran any, or when they stopped halfway. Agent Plainsight reads the history they leave on your computer and tells you which jobs need a look, and why.

- **See what needs you first.** Failing tests, changes nobody checked, jobs cut short or gone silent.
- **Go to the exact moment.** One click opens the step that went wrong, explained without jargon.
- **Get it fixed.** Copy a ready-made message and paste it to your agent.

You do not need to be a programmer to read it.

## Install

**1. Paste one line in a terminal.** It needs nothing else installed.

macOS and Linux:

```
curl -fsSL https://raw.githubusercontent.com/Serxav/agent-plainsight/main/install.sh | sh
```

Windows, in PowerShell:

```
irm https://raw.githubusercontent.com/Serxav/agent-plainsight/main/install.ps1 | iex
```

**2. Open it.** Open a new terminal and type:

```
plainsight
```

On a Mac this opens the **Agent Plainsight** app, which is also in the Applications folder of your home. On Linux and Windows it opens in your browser.

**3. That is all.** Your agents are already there: it finds what Claude Code and Codex have saved, from every project. No agents yet? Press **Example** and watch an invented bakery open its online shop.

When there is a new version, the window tells you: press **Update** and it opens again by itself. In a terminal, `plainsight update` does the same.

### How do my agents get there?

**By themselves.** There is nothing to connect and nothing to tell Claude. Every conversation and every agent it sends, past or new, appears in the window in a few seconds. Codex work too.

If you see only conversations, Claude has been working alone. Paste one of these in Claude Code to have agents:

| You want | Paste this in Claude Code |
|:--|:--|
| **Several agents for one task** | *Share this out among several agents working at the same time: [your task]* |
| **An agent of your own, for always** | *Create a subagent called reviewer that checks every change before you tell me it is done. Save it in ~/.claude/agents so it works in all my projects.* |

An agent you have just created appears as *not used yet* until its first job.

### Or from inside Claude Code or Codex

With the plugin you can also ask *“Why did the last agent fail? Show me.”* and the window goes to the exact step.

| | Claude Code | Codex |
|:--|:--|:--|
| **1. Install** | Paste in the conversation:<br>`/plugin install agent-plainsight --marketplace Serxav/agent-plainsight` | Paste in a terminal, one after the other:<br>`codex plugin marketplace add Serxav/agent-plainsight`<br>`codex plugin add agent-plainsight@plainsight` |
| **2. Open the window** | Type `/agent-plainsight:plainsight` | Open Codex again and ask *“Open the Agent Plainsight window”* |
| **3. Ask** | *“What did my agents do today?”* | *“What did my agents do today?”* |

The first time, the plugin downloads the program, about 3 MB. Give it a few seconds. The window opens in your browser, or in the Mac app if you installed it with the line above.

<details>
<summary><b>Update or remove the plugin</b></summary>
<br>

In a terminal, and then open Claude Code or Codex again.

| | Claude Code | Codex |
|:--|:--|:--|
| **Update** | `claude plugin marketplace update plainsight`<br>`claude plugin update agent-plainsight@plainsight` | `codex plugin marketplace upgrade plainsight`<br>`codex plugin add agent-plainsight@plainsight` |
| **Remove** | `claude plugin uninstall agent-plainsight@plainsight` | `codex plugin remove agent-plainsight@plainsight` |

</details>

<details>
<summary><b>Remove everything</b></summary>
<br>

macOS and Linux. It removes the command, the app and your choices, and never touches the history of your agents:

```
curl -fsSL https://raw.githubusercontent.com/Serxav/agent-plainsight/main/install.sh | sh -s -- --uninstall
```

On Windows, delete `plainsight.exe` from the `.local\bin` folder of your user, and the `.agent-plainsight` folder.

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

What you asked, which agents were sent, who worked at the same time and what came back. Press **Play the journey** and follow it.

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

## Privacy

- **Your history never leaves your computer.** No account and no analytics. It goes online only to install or update the program, from this project's releases, and checks its fingerprint before using it. Once a day it asks GitHub which version is the latest, and sends nothing about you or your agents. You can turn that off: press **?**, then **Connection**.
- **It only looks.** It reads files under `~/.claude` and `~/.codex` and never changes them. It cannot start, stop or change an agent.
- **Only you can open it.** The window answers only on your own computer, with a new key at each start.
- **When Claude or Codex read a job for you,** that text becomes part of your conversation with them, like anything else you show them.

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

English. For Spanish, press **ES** at the top right: it remembers your choice. Both in light and dark.

</details>

## Contributing

Ideas, problems and pull requests are welcome, and you do not need to program to open an issue. [How to take part](CONTRIBUTING.md) · [Report a security problem](SECURITY.md)

---

<p align="center">Independent project, not affiliated with Anthropic or OpenAI. <a href="LICENSE">MIT license</a> · <a href="THIRD-PARTY-LICENSES.txt">open source it includes</a></p>
