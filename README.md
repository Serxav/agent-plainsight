# Agent Plainsight

**See what your Claude Code agents do, in plain words.**

A local app that shows your team of agents, what each one was asked, what it did, where it stumbled, why, and what it cost. Made for people who do not want to read a terminal.

![Today: what was done, what needs a look and what it cost](docs/today.png)

**It tells you when “done” is not done.** If an agent says it finished but its last tests failed, was cut short, or kept hitting the same wall, it goes to the top of the page. One button takes you to the exact moment. Another copies a message, ready to paste, that asks Claude to fix it.

## Install

In Claude Code:

```
/plugin install agent-plainsight --marketplace Serxav/agent-plainsight
```

Then type `/agent-plainsight:plainsight`, or ask *"What did my agents do today?"*. You need [Node](https://nodejs.org) 20 or later.

To try it without installing anything in Claude Code:

```
git clone https://github.com/Serxav/agent-plainsight && node agent-plainsight/src/cli.mjs
```

On a Mac you can also have it as an app, with its own window and icon. This builds it in a few seconds with Apple's own tools and leaves it in your Applications folder:

```
npm run app
```

It finds the history Claude Code already keeps on your computer. If you have no agents yet, press **Example**: an invented bakery opens its online shop, with one agent working while you watch.

## What it answers

| | |
|---|---|
| **What happened today?** | What was done, what needs you and what it cost. Copy it as a short summary for anyone. |
| **Who is on my team?** | Every agent you have, grouped by what it does, with its last result. |
| **How is it built?** | The request, what it knows, the tools it used and what watches over it. Press any piece to learn what it is and why it matters. |
| **What is it doing?** | Follow an agent live, or replay a finished job step by step. |
| **Where did it stumble?** | Every failure is marked on the timeline. One click takes you there. |
| **Why?** | The reason in plain words, what it means and what you can do. |
| **Which agents deliver?** | All of them side by side: finished jobs, stumbles, time and cost. |
| **What did it cost?** | By day, project, agent and model, with an alert when a day passes your limit. |

![The whole team: who finds out, who makes, who checks](docs/team.png)

![One agent and one of its jobs, piece by piece](docs/agent.png)

## Claude can point at things

With the plugin installed, ask *"Why did the last agent fail? Show me."* Claude reads the job and moves the window to the exact step, with a short note beside it. It has four tools: open the window, list jobs, read a job and show a moment. None of them can start, stop or change an agent.

## Your data

- It reads files under `~/.claude` and never changes them. It sends nothing anywhere: there is no account, no analytics and no internet access.
- The window only answers on your own computer, and only with a key made at each start.
- What Claude reads through the plugin becomes part of your conversation with Claude, like anything else you show it.

## Good to know

- **Costs are estimates** at Anthropic's public API prices. With a subscription they are not your bill. A model without a known price is never guessed: the total says "at least".
- Claude Code does not document the format of its history, so a future version may need an update here.
- It shows the main conversations too, not only the agents they send. Long silences are left out of the work time.
- English and Spanish, light and dark.

## Development

No dependencies and no build step (only the Mac app is compiled). `npm start` opens the window, `npm test` runs the tests, and `npm run agents` lists the agents in the terminal. All the data in the tests and in the example is invented.

Independent project, not affiliated with Anthropic. [MIT](LICENSE).
