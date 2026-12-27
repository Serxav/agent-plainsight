# Agent Plainsight

**See what your Claude Code agents do, in plain words.**

A local window that shows what each agent was asked, what it did, where it failed, why, and what it cost. Made for people who do not want to read a terminal.

> In preparation: there is no window yet. With Node 20 or later, `npm run agents` lists your agents in the terminal, and `npm run agents -- <id>` shows the steps of one. Costs are estimates at public API prices.

## Planned for the first version

- [x] Read the agents of any Claude Code project, with no special setup
- [ ] Introduction pages: what it is, what it can do for you, a live example, connect Claude
- [ ] Invented sample data, to try it without agents of your own
- [ ] Two-command install as a Claude Code plugin
- [ ] Claude can take the window to the exact moment something failed
- [ ] Alerts when an agent fails, gets stuck or spends too much
- [ ] English and Spanish

## Principles

- **Local.** It reads files on your computer and sends nothing anywhere.
- **Plain words.** Every screen explains what it shows and why it matters.
- **Light.** Node only, no dependencies.

Independent project, not affiliated with Anthropic.

## License

[MIT](LICENSE)
