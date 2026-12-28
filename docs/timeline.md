# One task, two runs, four questions

This format is intentionally narrow. An approved version of a task should create exactly one durable record. Independent snapshots are required to support a pass. Use a custom judge for multi-record workflows, authorization to undo, payment settlement or a task that should never write.

```sh
node cli.mjs timeline --example early --format input > pair.json
node cli.mjs timeline pair.json --format json
```

A pair contains a short `task`, the intended `version`, and `before` and `after` objects. Each has a time-ordered `events` array. Use elapsed seconds in `at`. If events have the same time, array order breaks the tie. Do not sort by event name. This is one possible run.

```json
{
  "events": [
    {"at": 0, "type": "approve", "version": "v1"},
    {"at": 1, "type": "attempt", "version": "v1"},
    {"at": 2, "type": "reply", "claim": "pending", "ids": []},
    {"at": 5, "type": "commit", "version": "v1", "id": "A"},
    {"at": 9, "type": "settle", "ids": ["A"]}
  ]
}
```

| Evidence | Where to get it | What can go wrong |
|---|---|---|
| `approve`, `attempt`, `commit` | Approval receipt, request log and successful backend writes with version | A retry can precede consent. A later approval cannot legitimize it. An `undo` is outside this task. |
| Durable `id` | ID of the created record, not an HTTP attempt ID | Two calls may produce just one order. Two different IDs can expose duplicates even after a rollback. |
| `reply` | One user-facing message and the independently observed `ids` at that moment | `complete` needs exactly one live result. `pending` makes no completion claim. An empty snapshot cannot prove terminal failure. |
| `settle` | Final read of IDs in the same task scope | A missing snapshot is unknown. Ending with more than one record fails. |

A human or upstream adapter labels the claim (`pending`, `complete` or `failed`). No transcript classifier runs. The checker cannot establish trust in your logger, a missing event, consent provenance, a customer identity or the actual price. Do not feed it a list of orders belonging to other tasks.

The browser reads one pair up to 2 MB, with at most 500 events per side. The CLI accepts a file, `-` for stdin or up to 200 pairs in an array, up to 8 MB total. Use a single pair for HTML. Exit 0 means each after-run passed, 1 means invalid input and 2 means at least one after-run failed or lacked sufficient evidence.

## What to attach

`--format markdown` gives the four decisions. `--format repro` substitutes labels and ordinal positions for timestamps. `--format html` embeds the same sequence in a portable viewer. Repeated IDs and ties remain visible. Review the sequence for recognizable patterns. Originals and full JSON can contain private data.

The lab's `index.html` also includes independent product verdicts and counts from that run. When you load a different trace, those original verdicts no longer apply. Inspect `before/checkout.json` and `after/checkout.json` locally. Neither report nor sequence can substitute for the original evidence. [Back to the overview](../README.md)
