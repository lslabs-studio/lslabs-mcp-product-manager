# MCP Product Manager

**English** · [繁體中文](README.zh-TW.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md)

**Changing an MCP tool description can lose one request while picking up another.** Use the offline catalog diff to see which requests changed, or run a read-only lookup over stdio and check the returned rows.

Run the examples from the repository root with Node.js 22.13+ on the 22.x line or Node.js 24+. No runtime dependencies, accounts, model calls or network access are needed.

## Catch a regression that the total hides

```sh
node cli.mjs tso diff
```

Both example catalogs match **4 of 5** synthetic queries. “Where is my shipment?” disappears while “Locate my delivery” starts matching. The built-in demo exits 0. For CI, pass your own complete catalogs and [labeled cases](packages/mcp/tso-lint/docs/queries.md) with `node cli.mjs tso diff --before old.json --after new.json --cases queries.json`. A loss exits 1. Use `--strict` to block existing failures too.

BM25 ranks overlapping words. Real tool choice, arguments and answer quality need independent evidence. You can import recorded observations from any client. Missing or inconsistent evidence stays uncertain.

## Check a local server against expected rows

```sh
node cli.mjs make examples/studio.json --out trial
node cli.mjs tso diff trial/queries.json --strict
```

Choose a new output folder. The [studio brief](examples/studio.json) supplies both descriptions, public columns, four scripted calls and separate expected rows. `make` starts the generated server and checks `tools/list` and `tools/call`. Inspect `trial/proof.json` under `calls[].reply`.

`{"class":"Yoga","level":"beginner"}` returns Saturday. `{"day":"Friday"}` returns `unknown` with no rows. Filters use exact values after normalization. The snapshot cannot parse questions, check live seats or book a class. The lexical check uses the descriptions you supplied. It makes no edits.

## Choose what to install

```sh
npm pack --offline --ignore-scripts --workspace @lslabs-studio/tso-lint
```

This builds [tso-lint](packages/mcp/tso-lint/README.md) alone. In another project install the local archive with `npm install --offline --ignore-scripts --no-audit /path/to/archive.tgz` and run `npm exec --offline -- tso-lint diff`. No registry release is assumed.

For the Skill only, use `node cli.mjs install --to ../my-skills`. This copies `make`, `tso` and the guided workflow without registering a client. [Guided experiments](docs/study.md) use Traditional Chinese prompts and separate development from sealed verification. The only built-in live model runner is Claude Code with a supported subscription and quota approval.

The full source and root `npm pack` also include the local [AX Replay and Checkout Lab examples](EXAMPLES.md). The `research` command only covers Frankfurter and requires `--allow-live`. Read the [data boundaries](SECURITY.md) before enabling network or model access.

[Build a lookup](guide/make.md) · [Development and testing](CONTRIBUTING.md) · [MIT](LICENSE)
