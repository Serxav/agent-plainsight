# Agent Plainsight

**See what your Claude Code agents do, in plain words.**

A local window that shows what each agent was asked, what it did, where it stumbled, why, and what it cost. Made for people who do not want to read a terminal.

![One job as a journey: what was asked, what the agent used, and what it delivered](docs/job.png)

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

It finds the history Claude Code already keeps on your computer. If you have no agents yet, press **Example**: an invented bakery opens its online shop, with one agent working while you watch.

## What it answers

| | |
|---|---|
| **What is it doing?** | Follow an agent live, or replay a finished job step by step. |
| **Where did it stumble?** | Every failure is marked on the timeline. One click takes you there. |
| **Why?** | The reason in plain words, what it means and what you can do. |
| **What did it cost?** | By day, project, agent and model, with an alert when a day passes your limit. |

![Where the money goes](docs/spending.png)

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

No dependencies and no build step. `npm start` opens the window, `npm test` runs the tests, and `npm run agents` lists the agents in the terminal. All the data in the tests and in the example is invented.

Independent project, not affiliated with Anthropic. [MIT](LICENSE).
