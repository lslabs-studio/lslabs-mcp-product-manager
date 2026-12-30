# MCP Product Manager

**English** · [繁體中文](README.zh-TW.md) · [简体中文](README.zh-CN.md) · [日本語](README.ja.md)

**Have a coding agent read your project, choose a useful task, build a local MCP server and show a real call. No OpenAPI file required.**

## Install in your project

Use Node.js 22.x (22.13+) or 24+ and npm. This downloads the current GitHub main branch. To use a specific checkout, run `node /path/to/cli.mjs install --to .agents/skills` from your app instead. For Claude Code use `.claude/skills`.

```sh
npx --yes --ignore-scripts https://codeload.github.com/lslabs-studio/lslabs-mcp-product-manager/tar.gz/main install --to .agents/skills
```

Open the project with a coding agent that can read files, write code and run commands. Select the installed Skill and ask

> Read this project, decide which features would be most useful to AI, turn them into a working MCP server and test it for me.

The agent reads the code and tests, compares tasks and writes the integration. Expect a local folder with the decision, adapter, client settings and repeatable checks. Installation alone does not start an agent or register a server.

[Five projects tested without OpenAPI](docs/field-test.md)

## Try it without a web service

From this checkout, run the included example. The adapter calls the app to find how many cartons an order needs. Thirteen units packed six per carton take three cartons.

```sh
node cli.mjs inspect examples/counter
node cli.mjs adapt examples/counter/spec.json --out cartons
node cli.mjs prove cartons examples/counter/cases.json --out checks.json
```

`inspect` finds clues, including file and line references. The agent supplies the reasoning, bridge and expected answers. `adapt` runs reviewed Node or Python code with your OS permissions when tools are called. Other languages need a working build or helper. `prove` checks complete answers over MCP. See the [adapter guide](guide/adapter.md).

## Already have a public API?

From the directory containing your OpenAPI 3 JSON file, replace `getProduct` with a public GET operation's `operationId`. Use Node.js 22.x (22.13+) or 24+ and npm. This command downloads the GitHub source and generates a local stdio server in a new directory.

```sh
npx --yes --ignore-scripts https://codeload.github.com/lslabs-studio/lslabs-mcp-product-manager/tar.gz/main connect openapi.json --get getProduct --out product-mcp
```

Use a spec with one public HTTPS server or add `--base https://api.example.com/v1` with your actual base URL. The adapter supports a subset of OpenAPI 3.0 and 3.1 with scalar path and query parameters. Review `product-mcp/tools.json` and the service URL. Use `product-mcp/client.local.json` to configure your MCP client. The client starts the server and each call reads the API. Generation alone does not register the server or prove the API works. Only expose public JSON, without credentials or write operations.

## Check that calls reach the running app

From the source checkout, run `node examples/service/app.mjs 43120` in one terminal. In a second terminal at the repository root run the following commands.

```sh
node cli.mjs connect examples/service/openapi.json --get getProduct --base http://127.0.0.1:43120/v1 --allow-local --out live
node live/verify.mjs getProduct '{"sku":"tea"}'
```

Run the last command again. The tea costs 180 and `revision` increases each time. Stop the sample with Ctrl+C. The explicit loopback option is for this local exercise. To inspect your own choices run `node cli.mjs connect openapi.json --list`.

## If all you have is a public table

Give your assistant a public timetable and ask it to build a lookup, test a missing day and leave bookings out. These commands run offline from the source checkout.

```sh
node cli.mjs make examples/studio.json --out trial
node cli.mjs tso diff trial/queries.json --strict
```

Choose a new output folder. The [studio brief](examples/studio.json) supplies both descriptions, public columns, four scripted calls and separate expected rows. `make` starts the generated server and checks `tools/list` and `tools/call`. Inspect `trial/proof.json` under `calls[].reply`.

`{"class":"Yoga","level":"beginner"}` returns Saturday. `{"day":"Friday"}` returns `unknown` with no rows. Filters use exact values after normalization. The snapshot cannot parse questions, check live seats or book a class. The lexical check uses the descriptions you supplied. It makes no edits.

## Catch a regression that the total hides

```sh
node cli.mjs tso diff
```

Both example catalogs match **4 of 5** synthetic queries. “Where is my shipment?” disappears while “Locate my delivery” starts matching. The built-in demo exits 0. For CI, pass your own complete catalogs and [labeled cases](packages/mcp/tso-lint/docs/queries.md) with `node cli.mjs tso diff --before old.json --after new.json --cases queries.json`. A loss exits 1. Use `--strict` to block existing failures too.

BM25 ranks overlapping words. Real tool choice, arguments and answer quality need independent evidence. You can import recorded observations from any client. Missing or inconsistent evidence stays uncertain.

## Choose what to install

```sh
npm pack --offline --ignore-scripts --workspace @lslabs-studio/tso-lint
```

This builds [tso-lint](packages/mcp/tso-lint/README.md) alone. In another project install the local archive with `npm install --offline --ignore-scripts --no-audit /path/to/archive.tgz` and run `npm exec --offline -- tso-lint diff`. No registry release is assumed.

For the Skill only, use `node cli.mjs install --to ../my-skills`. This copies `inspect` / `adapt` / `prove` / `connect`, `make`, `tso` and the guided workflow without registering a client. [Guided experiments](docs/study.md) use Traditional Chinese prompts and separate development from sealed verification. The only built-in live model runner is Claude Code with a supported subscription and quota approval.

The full source and root `npm pack` also include the local [AX Replay and Checkout Lab examples](EXAMPLES.md). The `research` command only covers Frankfurter and requires `--allow-live`. Read the [data boundaries](SECURITY.md) before enabling network or model access.

[Build a lookup](guide/make.md) · [Development and testing](CONTRIBUTING.md) · [MIT](LICENSE)
