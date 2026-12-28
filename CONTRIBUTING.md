# Contributing

Thank you for wanting to make this better. Everybody can propose a change; the maintainer, [@Serxav](https://github.com/Serxav), decides what goes in and publishes the versions.

## Something is wrong, or you have an idea

[Open an issue](https://github.com/Serxav/agent-plainsight/issues/new/choose). You do not need to know how to program.

**Never paste a real history,** and check your screenshots: they can contain private code, names and keys. The **Example** button is a safe way to show a problem.

## You want to change something

1. For anything bigger than a small fix, open an issue first, so nobody works in vain.
2. Fork the repository and make a branch.
3. Make the change, and only that change: one thing per pull request.
4. Run the tests, and look at the result in the window.
5. Open the pull request and say what changes for the person who uses it. If it can be seen, add a picture before and after, taken in **Example**.

The tests run by themselves on macOS, Linux and Windows. It goes in when they pass and the maintainer approves it.

## Build and test

You need [Rust](https://rustup.rs) and, for every test, [Node](https://nodejs.org) 22 or newer.

```
cd engine
cargo test
cargo build --release
cd ..
node --test
```

`engine/` is the program, `web/` the window and `app/` the Mac app. The window has no build step, but it travels inside the program: build the engine again after changing it. To see it, run `engine/target/release/agent-plainsight --browser`.

## What it will always be

- **Local.** It never sends anything about the person or their agents.
- **It only looks.** It never starts, stops or changes an agent.
- **Plain words.** Anybody can read it. Every text is in English and Spanish.
- **Light.** One program. A new dependency needs a good reason. After changing one, run `python3 scripts/licenses.py`.
- **Invented examples.** No real history in the tests, the example or the pictures.
