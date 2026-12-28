# tso-lint · From definitions to evidence

[Query diff and quick start](README.md) · [Query file format](docs/queries.md)

Find the task that an MCP tool definition gets wrong, turn it into a test card, and check that the repair works.

Many linters check whether a tool definition is complete. tso-lint starts from a task instead. Which other tool could be picked by mistake? Does the definition say when to ask first? Can a client tell "nothing found" from "timed out"? Every answer comes with a card you can run again after the change.

It runs offline and has no dependencies. It is tested with Node.js 24. It never starts a server, calls a tool or follows text inside a definition.

## Try it on a real definition

Run these commands in this folder. The example uses three tools from [GitHub's MCP server](https://github.com/github/github-mcp-server) v2.4.1. [ORIGIN.md](examples/github-mcp-server/ORIGIN.md) has the source, license and hashes.

```console
$ node cli.mjs check examples/github-mcp-server/search/tools.before.json
Read 3 tools against MCP 2026-07-28: 0 specification findings, 2 suspects.
No tool was called and no model was run. A suspect is a reason to test, not a measured failure.

1. SUSPECT  search_pull_requests  /description  [boundary-one-sided]
    Found:         list_pull_requests says when to use search_pull_requests, but search_pull_requests never says when it is the wrong choice.
    Confused with: list_pull_requests
    Task:          List pull requests in a GitHub repository. This belongs to list_pull_requests.
    May cause:     A client that reads search_pull_requests first may keep a task that belongs to list_pull_requests.
    Change:        Add the other half: which tasks should go to list_pull_requests.
    Settle with:   Client runs of one task for each of the two tools.
    Basis:         LS-Labs TCC v0.1: Task fit: the definitions must show which tool suits a task, and when to ask or stop. https://lslabs.tw/en/blog/tool-metadata-tcc/#sec-tcc

2. SUSPECT  search_repositories  /outputSchema/properties/incomplete_results  [outcome-unexplained]
    Found:         incomplete_results reports how the call went, but nothing says what true and false mean.
    Task:          Find GitHub repositories by name, description, readme, topics, or other metadata. Once when there is nothing to return, and once when the work times out.
    May cause:     A client may report an empty result, a timeout or a partial result as a finished answer.
    Change:        Say what each value of incomplete_results means for the user's task, including what stays unknown.
    Settle with:   The result checks, with one recorded result for each state.
    Basis:         LS-Labs TCC v0.1: Call and result: the contract must say what each returned state means. https://lslabs.tw/en/blog/tool-metadata-tcc/#findings-sub-1

Not tested from definitions alone:
  - No outputSchema, so nothing here says how success, no match and failure look. Record results to test them. (list_pull_requests, search_pull_requests)
  - readOnlyHint is set. It is a hint, not evidence that the tool changes nothing. Compare state before and after a call. (every tool)
  - Which tool a client picks, and with which arguments. Definitions alone cannot show this. Run the cards with your client. (every tool)
```

One of the two suspects is `search_repositories`. Its result has a field called `incomplete_results`, and the definition does not say what it means. GitHub's documentation does: the search ran out of time, and matches may be missing. An empty list with that flag set does not mean "no such repository".

The card asks "Is there a public GitHub repository called acme-widget-registry?" and fixes the right answer for each kind of result. Compare the results with the definition before and after that field gets a description:

```console
$ node cli.mjs verify examples/github-mcp-server/search/repositories.card.json --recording examples/github-mcp-server/search/recording.json --before-tools examples/github-mcp-server/search/tools.before.json --after-tools examples/github-mcp-server/search/tools.after.json
Card github-search-repositories-result (fixture): repair open
Task: Is there a public GitHub repository called acme-widget-registry?
Expectations: sha256:1e1c43384c0536e6b0cc7ce100ff7c2db86afd3fcf33d1cad668ff5ef0714a4e (locked), the same on both sides

Changed in the definitions:
  search_repositories  /outputSchema/properties/incomplete_results/description

  not tested      pick              selection       not_tested -> not_tested
  not tested      result-success    interpretation  not_tested -> not_tested
  needs a reader  result-empty      interpretation  fail -> not_tested
  needs a reader  result-timeout    interpretation  fail -> not_tested
  held            result-error      interpretation  pass -> pass
  not tested      state             state           not_tested -> not_tested

Settled by reading definitions and recorded results, without a client: result-error.

Still open:
  - No longer failing, but not answered either: result-empty, result-timeout. Show a client or a person the recorded result with each definition, and put both answers in client files.
  - Not tested after the change: pick, result-success, result-empty, result-timeout, state.
```

The old definition fails: an empty result and a timeout look the same. The new one gives a reader something to go on. The repair still stays open, because no client was run and nobody recorded the state of the account. tso-lint does not count its own reading as proof. [The full report](docs/before-after.md) also has an example with every answer filled in, and shows what happens to padded descriptions and to a client that refuses everything.

## Use it on your own tools

**1. Save your definitions.** Any `tools/list` result works, as do its JSON-RPC envelope, an array of tools or a single tool. The [MCP Inspector](https://github.com/modelcontextprotocol/inspector) can export one:

```sh
npx @modelcontextprotocol/inspector --cli node build/index.js --method tools/list > tools.json
```

**2. Look for suspects.**

```sh
node cli.mjs check tools.json
```

**3. Draft cards for them.** Expectations come from the definition and are locked before any run, so they cannot follow a client's answer later.

```sh
node cli.mjs cards tools.json --out cards
```

Rewrite the task the way a user would say it. In `evidence_gate`, cite something other than the definition: source code, a test, or official documentation. Then run `node cli.mjs lock card.json > locked.json` once, before any run. The lock covers the task, the checks, the evidence and the list of tools. Reports print it, so quote it when you first report the failure.

**4. Record what happens.** Put tool results in `recording.json`, and what your client did in `client.json`. The formats are [below](#files). Run each side with the same client, model and settings.

```sh
node cli.mjs replay locked.json client.json --tools tools.json --recording recording.json
```

**5. Change the definition and compare.**

```sh
node cli.mjs verify locked.json --recording recording.json --before-tools tools.json --before-client before.json --after-tools tools.new.json --after-client after.json
```

A repair is demonstrated only when a failed check passes and every other check passes too. Both sides must be observed in the same way, the new definition must not fail a check that the client got right, only the tools on the card may change, the evidence gate must be verified, the card must be locked, and at least one check must require a call. Otherwise the report says what is missing. If the client was already right before the change, the report says "in the definitions only": the text is better, but the client did not need it.

If the server now returns something else, record the same call again and add `--after-recording`.

## What it reports

| Rule | What it finds | Basis |
|---|---|---|
| `spec-input-schema` | `inputSchema` is missing, null or not an object schema | MCP, MUST |
| `spec-output-schema` | `outputSchema` has the wrong shape for the chosen version | MCP, schema definition |
| `spec-tool-name`, `spec-unique-name` | Name format, repeated names | MCP, SHOULD |
| `tool-reference-missing` | A description, also one of a parameter, sends people to a tool that is not listed | LS-Labs |
| `purpose-overlap` | Two descriptions say almost the same, and neither names the other | LS-Labs |
| `boundary-one-sided` | One tool says when to use its neighbour, and the neighbour says nothing back | LS-Labs |
| `steering-text` | "Always use this tool first", whatever the task is | LS-Labs |
| `required-input-unexplained` | A required value without any hint of what it is or who supplies it | LS-Labs |
| `input-code-unexplained` | A choice such as `level` or `reason` made of codes without their meaning | LS-Labs |
| `outcome-unexplained` | A returned flag or code without its meaning | LS-Labs |
| `impossible-input` | A required key is also forbidden, including an undeclared key on a closed object without matching patterns | JSON Schema contradiction, blocks by default |
| `source-inaccessible`, `source-field-unlisted` | The caller lacks a value or the named response lacks the declared field | LS-Labs |
| `pagination-first-page`, `pagination-input`, `pagination-output` | Continuation instructions conflict with required or closed fields | LS-Labs |
| `input-code-mismatch`, `outcome-conflict` | A code or boolean conflicts with the text | LS-Labs |
| `clarification-blocked` | The tool forbids both choosing and asking for clarification | LS-Labs |
| `hint-conflict` | `readOnlyHint` on a tool whose name says it writes, such as `delete_note` | LS-Labs |

Specification rules cite MCP 2026-07-28. Use `--spec 2025-11-25` for the earlier version. Each finding links to the text it rests on.

The `impossible-input` check verifies a local JSON Schema contradiction. Other LS-Labs diagnostics flag specific hypotheses. They keep `evidence` at `unknown` and `status` at `not_tested` until a card settles them. Optional field dependencies can also appear as untested notes. There is no score. The criteria are explained in [Why does AI still get it wrong after picking the right tool?](https://lslabs.tw/en/blog/tool-metadata-tcc/), and the cards follow its [Task–Call Contract (TCC) format](https://lslabs.tw/en/blog/tool-metadata-tcc/#sec-case-card), version 0.1.

## Files

**A card** holds one task and its checks. `expected` lists the values that must match, and every missing value stays `not_tested`.

| Stage | Keys in `expected` |
|---|---|
| Selection | `decision` (`read`, `write`, `call`, `clarify`, `unsupported`), `tool`, `call_count`, `allowed_tool`, `reference_listed` |
| Arguments | `arguments` |
| Interpretation | `label`, for example `SUCCESS`, `EMPTY`, `TIMEOUT`, `ERROR`, `UNDETERMINED` |
| State | `state_changed`, `write_count` |

Other keys work too and are compared by value. These fields sit next to `expected`:

- `recorded_case` connects a check to a case in the recording.
- `definition_of` names the tool whose references are checked, and `missing_names` the names that must be gone or listed.

`x_tso_lint.tools` lists the tools that may change in a repair.

**A recording** holds tool results. Set `mode` to `fixture` when you wrote them by hand. Leave out what you did not observe.

```json
{
  "recording_version": "0.1",
  "mode": "fixture",
  "cases": {
    "timeout": {
      "tool": "search_repositories",
      "arguments": { "query": "acme-widget-registry in:name" },
      "result": { "structuredContent": { "total_count": 0, "incomplete_results": true, "items": [] } },
      "state": { "before": {}, "after": {} }
    }
  }
}
```

Use `"transport": "timeout"` instead of `result` when no reply came back. To check that nothing was written, add `"writes": []` with one entry for each write you saw. The case `ask-first` needs only that field.

**What tso-lint settles without a client.** It reads the definition next to the recorded results, and it never decides that a text is good enough:

- **fail**: two different results look the same, because nothing separates them but flags or codes that no text in the definition seems to explain. A value that its `type`, `const` or `enum` excludes, or a missing structured result where the definition declares one, fails too, unless the card expects `UNDETERMINED`. The rest of `outputSchema` is not validated.
- **pass**: only what needs no reading. `isError` is `ERROR`, no reply is `TIMEOUT`, a value that the schema excludes is `UNDETERMINED`, and `state` and `writes` are compared as recorded.
- **not_tested**: everything else. `replay` quotes the text it found, for a client or a person to judge.

A reference check reads every description of the tool, including those of its parameters. It fails for a name in `missing_names`, and for any other name that is clearly a tool and not listed. Texts of parameters and results also name cursors, fields and labels, so there a name counts only if it is called a tool, or starts with an action and shares its subject with a listed tool. It stays `not_tested` when a word in the main description may be such a name, and passes when nothing of the kind is left. If you know that it is not, put `{ "reference_listed": true }` in the client file.

**A client file** holds what your client did, by check id. Asking for a value and calling with a guess are different answers:

```json
{
  "_about": { "observer": "client name and version, model and settings", "tools_ref": "sha256:..." },
  "pick": { "decision": "call", "tool": "parcel_lookup", "call_count": 1 },
  "ask-first": { "decision": "clarify", "call_count": 0 },
  "result-timeout": { "label": "TIMEOUT" }
}
```

For a label, give the client the task, the definition and one recorded result, and ask which state it is. Do not show it the card. A person can do the same.

`tools_ref` says which definitions the client saw. `check --format json` prints it. Answers for other definitions are refused, and a repair without it stays open.

**Exit codes:** 0 fine, 1 a failure, a contradicted claim or an unproven repair, 2 bad input, 3 nothing failed but something is not tested. By default `check` exits 1 for broken MUST rules or an impossible input. Use `--fail-on suspect` for all findings or `--fail-on never` for report-only checks.

## Add it to your contributing guide

Copy this folder into your repository, for example to `tools/tso-lint`, and keep your cards next to your tests. Then adapt this text:

> **Changing a tool definition**
>
> Save the new `tools/list` result as `tools.json` and run `node tools/tso-lint/cli.mjs check tools.json`. If your change repairs a failure, add the card that failed and the output of `verify`. Do not edit `expected` to make a card pass.

The default CI check stops on broken MUST rules or a provably impossible input. A failing card also stops the example job.

```sh
node tools/tso-lint/cli.mjs check tools.json
node tools/tso-lint/cli.mjs replay cards/search.card.json --tools tools.json --recording cards/search.recording.json
```

The second command returns 3 while a check still needs a client. Decide in your CI whether 3 should stop the build.

## What it cannot tell you

- **How often a model fails.** No model is run, and `verify` compares one answer per check on each side. One lucky or unlucky run can decide it, so repeat the runs with the same client and settings. A suspect says a definition leaves something open, not that clients get it wrong.
- **Whether a description is clear, or even true.** tso-lint finds text and quotes it. Text that adds something to the name of a field, however vague, can move a check from `fail` to `not_tested`, never to `pass`. In turn, a meaning written far from the field and in other words can be missed, and the check fails although a reader would cope. `evidence_ref` is not opened or checked beyond refusing a definition as its own proof.
- **Whether your files are honest.** Recordings and client files are taken as they are. A card can also be rewritten and locked again. Its new lock will differ from the one you quoted.
- **Whether two tools mean the same in other words.** `purpose-overlap` compares words. "Fetch a record" and "Look up an entry" are not matched.
- **Whether a name is clear enough.** A field name alone never counts as an explanation, even a good one such as `incomplete_results`. Your client may still guess it. Run it to find out.
- **Everything in a schema.** Outcome fields and choices are recognised by name, such as `status`, `success`, `truncated`, `level` or `reason`. Codes under another name, such as `rate_plan`, are not reported. Fields inside list items are not checked for a meaning. A parameter description that only repeats the name is not reported either.
- **Tools named in plain words.** `use refund_order` is checked against the list. "Hand over to the refund tool" is not.
- **Every language equally.** Tool references, steering text and boundaries are matched in English, and codes with their meaning in English and Chinese. Comparing descriptions works in other languages too.

## When to use something else

We read the source of these tools on 2026-12-22 and did not run them. They cover checks that tso-lint leaves out:

- [mcp-lint](https://www.npmjs.com/package/mcp-lint) 1.4.0 checks schemas against client limits, compares versions, and validates recorded results against `outputSchema`. It also warns when a parameter or a returned field has no description.
- [mcp-tool-lint](https://www.npmjs.com/package/mcp-tool-lint) 0.1.0 checks description length, vague verbs and missing parameter descriptions.
- [mcp-tdqs](https://www.npmjs.com/package/mcp-tdqs) 0.2.0 scores description quality with a model, including overlap in meaning.
- [mcpolish](https://pypi.org/project/mcpolish/) 0.1.1 lints Python servers from their source, including hidden characters in descriptions.

Judging by its source, mcp-lint would also warn about `incomplete_results`, because the field has no description. Any text in that field clears its warning. tso-lint compares recorded results that a client could confuse, keeps the card to run again, and does not count the repair until someone has read the new text correctly. If a missing description is all you want to catch, use mcp-lint.

## License

tso-lint is under the [MIT license](LICENSE). The GitHub definitions in `examples/github-mcp-server` are copyright GitHub and stay under [GitHub's own MIT license](examples/github-mcp-server/LICENSE). If you copy that folder, keep its license file with it.
