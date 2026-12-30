# A repeatable MCP query review

Run `node cli.mjs diff --format input > review.json` from this package directory (or `node cli.mjs tso diff --format input > review.json` from the MCP Product Manager root) to start from the five-query fixture. Replace `before` and `after` with your full tool lists. The CLI reads a bundle or three files, and one input may be `-` for standard input. UTF-8 is portable across shells.

```json
{
  "before": { "tools": [{ "name": "find_item", "description": "Get available stock" }] },
  "after": { "tools": [{ "name": "find_item", "description": "Search inventory" }] },
  "k": 1,
  "cases": [
    { "id": "stock", "group": "indirect", "query": "Still available?", "expected": ["find_item"] },
    { "id": "named", "group": "direct", "query": "Use find_item", "expected": ["find_item"] },
    { "id": "control", "group": "negative", "query": "Who won the election?", "expected": [] }
  ]
}
```

Use a short list of acceptable names for each task. In a rename, list both names only if either accomplishes the same job. If any target is absent on both sides the case is invalid. A tool missing on just one side produces a warning. Pass the actual complete list. A page with a continuation cursor is rejected. A single catalog is also editable from the browser.

## What the local model does

The model tokenizes the name twice, the title, description and input property names. It normalizes Unicode, splits lowercase-to-uppercase boundaries, separates Han characters, lowercases words and removes a short English stop list. BM25 uses k1 = 1.2, b = 0.75 and one contribution per distinct query token. The corpus changes when a tool is added. Scores have no universal threshold. A positive case needs one acceptable name in the first `k` ranks. A tie crossing the cutoff becomes unknown if every acceptable result could fall outside the shortlist. A lexical negative needs no matching tool. Empty token lists are unknown.

Use 1–500 tools per side, 1–200 queries, and `k` between 1 and 20. Keep a bundle within 2 MB. The label groups are for coverage, not weights. Check direct-only coverage and compare product vocabulary against real wording.

## Add observations without mixing evidence

For a trace-backed row add an `observed` object with `before` and `after` as shown in [this synthetic counterexample](../examples/discovery/observed.json). Obtain evidence independently from client logs and your test oracle. Mask sensitive values before saving. The flags are assertions by whoever produced the trace. The checker cannot authenticate them.

| Key | Meaning |
|---|---|
| `versionMatches` | The observed client loaded this exact tool version. False means stale. |
| `searched` and `candidates` | Whether retrieval ran, and its actual ordered candidate names. |
| `chosen` | The selected name, or explicit `null` for abstention. An absent property is missing evidence. |
| `argumentsMatch` | Your test checked the received arguments against the expected ones. |

A trace with no version evidence cannot establish a loss or a gain. Each side uses its own complete catalog. Repeated candidates, names outside the catalog, a selection missing from its reported shortlist, or candidates despite an explicit skipped search are inconsistent. Incomplete or contradictory traces stay unknown (exit 3 when no independent failure takes priority).

A positive pass needs matching version, search, shortlist membership, selection and arguments. A negative pass needs explicit abstention on the matching version. Unrecorded steps cannot create a positive pass. Once a row declares `observed`, an absent side stays unknown. Direct invocation without retrieval needs its own test. Exact traces take precedence over the lexical model for that row.

## CI contract

Use `node cli.mjs diff review.json --format json` from the standalone package directory for private diagnostics. For an issue, `--format markdown` omits labels, queries, scores and tool names. `--format repro` produces a runnable pseudonymous bundle when it can reproduce all per-row signals. `--format html` embeds that same masked bundle in a one-file interactive playground with no dependency on the original repository. Inspect the data with the import dialog. A file output can still carry a nonzero status.

| Exit | Meaning with files |
|---|---|
| 0 | No losses or unresolved rows. In normal mode unchanged failures can remain. |
| 1 | At least one loss, or an after-failure in strict mode. |
| 2 | Invalid input, labels or non-reproducible export. |
| 3 | Uncertain evidence or a cutoff tie with no higher-priority failure. |

No-file examples return 0 when valid. CI should supply real files. Put the command into the existing job after generating complete tool lists. Avoid logging raw queries from customer data. Run `node cli.mjs --help` in this package for the exit rules for other commands.
