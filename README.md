# MCP Product Manager

**English** · [繁體中文](README.zh-TW.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md)

**Which part of your product should an AI assistant handle first?**

Give your agent a customer request and a few product facts. It picks a first feature, builds a local MCP server and tests it with real tool calls.

## Try it with a class schedule

Open this project in Claude Code or Codex with **Node.js 22+**. Ask in plain English.

> We run a studio. Beginner yoga is on Saturday and advanced Pilates is on Sunday. Customers ask about classes and bookings. What should we build first? Build it and show me how it handles Friday.

**Ship class lookup first.** The published timetable covers it. Bookings can follow when the studio can check seats and confirm reservations.

| Customer request | Result |
|---|---|
| “Any beginner yoga?” | Saturday · Beginner yoga |
| “What's on Friday?” | No Friday entry in the schedule |
| “Cancel my membership.” | Outside the lookup tool’s scope |

## Already have an MCP server?

Drop in your tool list and a question your assistant missed. Ask it to revise the descriptions and replay the same questions. Built-in [tso-lint](packages/mcp/tso-lint/README.md) flags any question that got worse, even when the total improves.

## Run the example

```sh
node cli.mjs make examples/studio.json --out trial
node cli.mjs tso diff trial/queries.json --strict
```

The [studio example](examples/studio.json) goes from **2/3 to 3/3** in the word-matching test. See the server replies in `trial/proof.json` and send `trial/summary.md` to your team.

[Build your own](guide/make.md) · [More examples](EXAMPLES.md) · [Contribute](CONTRIBUTING.md) · [MIT](LICENSE) · [LS-Labs](https://lslabs.tw/en/)
