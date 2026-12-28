<h1 align="center">Agent Plainsight</h1>
<p align="center"><b>Your agent says “done”. See if it is.</b><br>A window for your Claude Code and Codex agents: what they did, what needs you and what it cost, in plain words.</p>

![A job says it is done but its last tests failed: one click shows the moment, the job is replayed step by step, and a message for Claude is copied](docs/demo.gif)

Agents finish with “all ready” when the last tests failed, when nobody ran anything, or halfway through. Agent Plainsight reads what really happened and puts those jobs at the top. One button takes you to the exact moment. Another copies a message, ready to paste, that asks Claude to fix it.

You do not need to know how to program to read it.

## Start

**In Claude Code**, as a plugin:

```
/plugin install agent-plainsight --marketplace Serxav/agent-plainsight
```

Then ask *“What did my agents do today?”*, or type `/agent-plainsight:plainsight`.

**Without the plugin**, with [Rust](https://rustup.rs) installed:

```
git clone https://github.com/Serxav/agent-plainsight
cd agent-plainsight/engine && cargo run --release
```

**As a Mac app**, with its own window and icon: run `app/build.sh` in that folder. It goes to your Applications.

There is nothing to set up. It finds the history Claude Code and Codex already keep, from every project. No agents yet? Press **Example**: an invented bakery opens its online shop, with one agent working while you watch.

## What it tells you

| | |
|---|---|
| **Is it really done?** | It points out jobs that ended with failing tests, changed programs and checked nothing, were cut short, went silent or hit the same wall again and again. |
| **What happened today?** | What was done, what needs you and what it cost. Copy it as a short summary for anyone. |
| **Where did it fail, and why?** | Every stumble is marked on the timeline, with the reason in plain words and what you can do. |
| **What is it doing now?** | Follow an agent live, or replay a finished job step by step. |
| **Where does the money go?** | By day, project, agent and model, and how much goes on rereading the same conversation. It can warn you when a day passes your limit. |
| **Which agents deliver?** | All of them side by side: finished jobs, stumbles, time and cost. |

![One agent and one of its jobs, piece by piece](docs/agent.png)

![The whole team: who finds out, who makes, who checks](docs/team.png)

## Claude can point at things

Ask *“Why did the last agent fail? Show me.”* Claude reads the job and moves the window to the exact step, with a short note beside it. It can open the window, list jobs, read one and show a moment. It cannot start, stop or change an agent.

## Fast with big histories

The engine is one small program written in Rust, with the window inside. On the author's Mac it reads more than 650 jobs from a 9 GB history folder in about 2 seconds. It adds no hooks and never slows your agents down.

## Your data stays yours

- It reads files under `~/.claude` and `~/.codex` and never changes them. No account, no analytics, nothing sent anywhere.
- The window answers only on your own computer, and only with a key made at each start.
- The plugin downloads the engine once, from this project's releases, and checks its fingerprint before starting it.
- What Claude reads through the plugin becomes part of your conversation with Claude, like anything else you show it.

## Good to know

- **It would rather stay silent than accuse wrongly.** A job is marked for failing tests only if no later check went well. It cannot tell whether the work is what you wanted: that is still your call.
- **Costs are estimates** at Anthropic's and OpenAI's public API prices. With a subscription they are not your bill. A model without a known price is never guessed.
- The format of these histories is not documented, so a future version may need an update here.
- The plugin starts on macOS, Linux and Windows: every change is tested on the three.
- English and Spanish, light and dark.

## Development

`engine/` is the program, `web/` the window (no build step) and `app/` the Mac app. After changing any of them:

```
cd engine && cargo test && cargo build --release && cd .. && node --test
```

Every trace in the tests and in the example is invented. Never add a real one.

Independent project, not affiliated with Anthropic. [MIT](LICENSE).
