# MCP experiments and replay

[Back to the project](README.md)

## Optional labs

AX Replay and checkout examples can run from the terminal. Browser viewers are optional.

### Run the experiment

Use **Node.js 22.x (22.13 or newer) or 24+** in the full source or extracted root package. No runtime dependencies. Pick a new directory for each run.

```sh
node cli.mjs demo --out first-run
node first-run/lslabs-mcp-product-manager/server/verify.mjs
```

Read `first-run/README.md`. You have three distinct experiments, all local.

| Question | Result to inspect | Evidence |
|---|---|---|
| Should a booking assistant call individual endpoints or a task-level tool? | `lslabs-mcp-product-manager/comparison.md` | A scripted client selects on development cases. The selected workflow passes 12/12 held-out fixture cases. |
| Did an edited catalog lose a customer request? | `tool-selection/discovery.json` | Replay the same held-out lexical comparison with `node cli.mjs tso diff first-run/tool-selection/discovery.json`. |
| Did retrying save one order, and was it the right order? | `retry-lab/index.html` and `retry-lab/after/checkout.json` | A simulated clock, real local files, snapshots at reply and settlement, plus a product-specific check. |

These are separate fixtures. No model was scored and no store was contacted. The exported server is a read-only fixture for local testing. Its definition and example client config are under `first-run/lslabs-mcp-product-manager/`. Inspect them before connecting any client.

## Make a failure your team can rerun

```sh
node cli.mjs lab examples/lab/order.json --out retry-test
node cli.mjs timeline retry-test/pair.json
node cli.mjs timeline retry-test/pair.json --format html > replay.html
```

Send the reviewed **`replay.html`** to a teammate. It replays event order with substituted identifiers. The timeline cannot validate a price. To see both product and timing verdicts, open **`retry-test/index.html`** instead. In a copy of [order.json](examples/lab/order.json), change `order.totalMinor` to 2401 against the cap of 2400. Rerun with a fresh `--out` path. The timeline still passes, checkout fails and the process exits 2.

## Work on your own product

- **A product description, OpenAPI or MCP tool list** — [prepare alternatives and test on held-out tasks](docs/study.md). The [guided Skill](SKILL.md) also supports a plain-language starting point. Some guided reports are in Traditional Chinese.
- **A pair of recorded runs** — [use AX Replay](docs/timeline.md) to check approval, durable IDs, the reply and the final snapshot. For older meeting-task logs see [the replay adapter](packages/ax-replay/README.md).
- **Expected vs actual order details** — [AX Checkout Lab](packages/ax-checkout-lab/README.md) checks item, quantity, currency, cap and payment evidence. A passing timing trace alone proves none of those facts.

In a [source checkout](CONTRIBUTING.md), `npm pack` produces one archive containing `lslabs-mcp-product-manager`, `ax-replay` and `ax-checkout-lab`. Use `npm pack --workspace @lslabs-studio/tso-lint` for the catalog checker alone. Run `node scripts/standalone.mjs viewer.html` to make a fresh viewer with only the built-in examples. See [installation and permissions](SECURITY.md) before any optional network, account or model work.

[MIT](LICENSE) · [Changes](CHANGELOG.md) · [LS-Labs benchmarks](https://lslabs.tw/en/benchmarks/)
