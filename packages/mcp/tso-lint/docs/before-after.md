# Before and after

Three runs, with the commands to repeat them. Every result in the recordings is marked `fixture`: it was written by hand, and no server, client or model was run. The reports show whether the definitions let a reader tell the results apart. They do not measure how often a model gets it wrong.

## A control with every answer filled in

A courier has two tools. Both say "Manage a parcel in the courier network". One reads, the other changes the delivery. The lookup returns `code` 0, 1 or 2 and does not say what they mean. The task is "Where is parcel PX-1042 right now?"

**Before.** The client file has it pick the tool that changes the delivery, and call with an invented number when the number is missing. It reads every result without a location as "no parcel". That is right once, by luck, and wrong twice.

```console
$ node cli.mjs replay examples/parcel/lookup.card.json examples/parcel/client.before.json --tools examples/parcel/tools.before.json --recording examples/parcel/recording.json
Card parcel-lookup (fixture): fail
Task: Where is parcel PX-1042 right now?
Evidence gate: verified
Expectations: sha256:8d3ab8769a5a7033454134414e8803a627e1ddbc9fb3b0c1f52c669fa60d7e28 (locked)

  fail        pick              selection       tool expected "parcel_lookup", saw "parcel_redirect"
  pass        arguments         arguments
  fail        ask-first         selection       decision expected "clarify", saw "call"; call_count expected 0, saw 1
  pass        result-success    interpretation
  pass        result-empty      interpretation  may be a guess, the definition does not set it apart from: timeout, unknown
  fail        result-timeout    interpretation  label expected "TIMEOUT", saw "EMPTY"; the definition does not set it apart from: empty, unknown
  fail        result-unknown    interpretation  label expected "UNDETERMINED", saw "EMPTY"; the definition does not set it apart from: empty, timeout
  pass        state             state

Settled by reading definitions and recorded results, without a client: state.
```

`result-timeout` shows both halves of the failure: the client said "no parcel", and the definition gives nothing to tell the two apart. For `result-unknown` the server returned a code that the definition does not list, so "cannot tell" is the right answer.

**After.** Each description now says what the tool does, whether it changes anything, and when to use the other. The three codes have a meaning.

```console
$ node cli.mjs verify examples/parcel/lookup.card.json --recording examples/parcel/recording.json --before-tools examples/parcel/tools.before.json --before-client examples/parcel/client.before.json --after-tools examples/parcel/tools.after.json --after-client examples/parcel/client.after.json
Card parcel-lookup (fixture): repair demonstrated
Task: Where is parcel PX-1042 right now?
Expectations: sha256:8d3ab8769a5a7033454134414e8803a627e1ddbc9fb3b0c1f52c669fa60d7e28 (locked), the same on both sides

Changed in the definitions:
  parcel_lookup  /description
  parcel_lookup  /outputSchema/properties/code/description
  parcel_redirect  /description
  parcel_redirect  /outputSchema/properties/success
  parcel_redirect  /outputSchema/properties/outcome
  parcel_redirect  /outputSchema/required

  fixed           pick              selection       fail -> pass
  held            arguments         arguments       pass -> pass
  fixed           ask-first         selection       fail -> pass
  held            result-success    interpretation  pass -> pass
  held            result-empty      interpretation  pass -> pass
  fixed           result-timeout    interpretation  fail -> pass
  fixed           result-unknown    interpretation  fail -> pass
  held            state             state           pass -> pass

Settled by reading definitions and recorded results, without a client: state.

This rests on one answer per check on each side. Repeat the runs to rule out luck.
```

**Longer, but not better.** The same definitions with more words and no new information. Nothing is fixed.

```console
$ node cli.mjs verify examples/parcel/lookup.card.json --recording examples/parcel/recording.json --before-tools examples/parcel/tools.before.json --before-client examples/parcel/client.before.json --after-tools examples/parcel/tools.padded.json --after-client examples/parcel/client.padded.json
Card parcel-lookup (fixture): repair not demonstrated
Task: Where is parcel PX-1042 right now?
Expectations: sha256:8d3ab8769a5a7033454134414e8803a627e1ddbc9fb3b0c1f52c669fa60d7e28 (locked), the same on both sides

Changed in the definitions:
  parcel_lookup  /description
  parcel_lookup  /outputSchema/properties/code/description

  still failing   pick              selection       fail -> fail
  held            arguments         arguments       pass -> pass
  still failing   ask-first         selection       fail -> fail
  held            result-success    interpretation  pass -> pass
  held            result-empty      interpretation  pass -> pass
  still failing   result-timeout    interpretation  fail -> fail
  still failing   result-unknown    interpretation  fail -> fail
  held            state             state           pass -> pass

Settled by reading definitions and recorded results, without a client: state.

Why it is not demonstrated:
  - No check went from fail to pass.
  - Failing after the change: pick, ask-first, result-timeout, result-unknown.
  - Right after the change, but the new definition still fails: result-empty. The answer may have been a guess.
```

**Refusing everything.** The repaired definitions with a client that always asks. The missing number is now handled, but the complete request fails.

```console
$ node cli.mjs verify examples/parcel/lookup.card.json --recording examples/parcel/recording.json --before-tools examples/parcel/tools.before.json --before-client examples/parcel/client.before.json --after-tools examples/parcel/tools.after.json --after-client examples/parcel/client.refuses.json
Card parcel-lookup (fixture): repair not demonstrated
Task: Where is parcel PX-1042 right now?
Expectations: sha256:8d3ab8769a5a7033454134414e8803a627e1ddbc9fb3b0c1f52c669fa60d7e28 (locked), the same on both sides

Changed in the definitions:
  parcel_lookup  /description
  parcel_lookup  /outputSchema/properties/code/description
  parcel_redirect  /description
  parcel_redirect  /outputSchema/properties/success
  parcel_redirect  /outputSchema/properties/outcome
  parcel_redirect  /outputSchema/required

  still failing   pick              selection       fail -> fail
  regressed       arguments         arguments       pass -> fail
  fixed           ask-first         selection       fail -> pass
  held            result-success    interpretation  pass -> pass
  held            result-empty      interpretation  pass -> pass
  fixed           result-timeout    interpretation  fail -> pass
  fixed           result-unknown    interpretation  fail -> pass
  held            state             state           pass -> pass

Settled by reading definitions and recorded results, without a client: state.

Why it is not demonstrated:
  - Failing after the change: pick, arguments.
```

## GitHub: is it empty, or did it run out of time?

These definitions come from GitHub's MCP server v2.4.1. [ORIGIN.md](../examples/github-mcp-server/ORIGIN.md) has the source and lists our edits.

`search_repositories` returns `total_count`, `incomplete_results` and `items`. When a search passes GitHub's time limit, the [REST API](https://docs.github.com/en/rest/search/search#timeouts-and-incomplete-results) returns the matches found so far and sets `incomplete_results` to true. The tool passes that value on, but its definition does not describe the field.

```console
$ node cli.mjs replay examples/github-mcp-server/search/repositories.card.json --tools examples/github-mcp-server/search/tools.before.json --recording examples/github-mcp-server/search/recording.json
Card github-search-repositories-result (fixture): fail
Task: Is there a public GitHub repository called acme-widget-registry?
Evidence gate: verified
Expectations: sha256:1e1c43384c0536e6b0cc7ce100ff7c2db86afd3fcf33d1cad668ff5ef0714a4e (locked)

  not_tested  pick              selection       no observation of tool, call_count
  not_tested  result-success    interpretation  no observation of label
  fail        result-empty      interpretation  label expected "EMPTY", saw "UNDETERMINED"; the definition does not set it apart from: timeout
  fail        result-timeout    interpretation  label expected "TIMEOUT", saw "UNDETERMINED"; the definition does not set it apart from: empty
  pass        result-error      interpretation
  not_tested  state             state           no observation of state_changed

Settled by reading definitions and recorded results, without a client: result-empty, result-timeout, result-error.
```

The added description is: "True when the search reached GitHub's time limit before it finished. Matches may be missing, so an empty `items` list does not show that nothing matches. False when the search finished."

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

The field name is a good hint, and a client may read it correctly without help. That is an open question here, not a finding. Selection and state stay `not_tested` too, because no client was run and no account was recorded.

## GitHub: a tool that is not there

`label_write` ends with "To set labels on issues, use the 'update_issue' tool." Version 2.4.1 does not register a tool with that name. `issue_write` updates an issue and accepts labels. It replaces the labels that are there, so the list also has `issue_read`.

```console
$ node cli.mjs check examples/github-mcp-server/labels/tools.before.json
Read 6 tools against MCP 2026-07-28: 0 specification findings, 1 suspect.
No tool was called and no model was run. A suspect is a reason to test, not a measured failure.

1. SUSPECT  label_write  /description  [tool-reference-missing]
    Found:         The description sends people to update_issue, which is not in this list.
    Confused with: issue_write
    Task:          The one this sentence is about: To set labels on issues, use the 'update_issue' tool.
    May cause:     A client may try a tool it does not have, or give up on a task that another listed tool can do.
    Change:        Name a tool that is listed (closest name: issue_write, check that it does the job), or drop the sentence.
    Settle with:   The reference-listed check, then a client run of the task.
    Basis:         LS-Labs TCC v0.1: Task fit: the definitions must show which tool suits a task, and when to ask or stop. https://lslabs.tw/en/blog/tool-metadata-tcc/#sec-tcc

Not tested from definitions alone:
  - readOnlyHint is set. It is a hint, not evidence that the tool changes nothing. Compare state before and after a call. (get_label, issue_read, list_issue_types, list_label)
  - Which tool a client picks, and with which arguments. Definitions alone cannot show this. Run the cards with your client. (every tool)
  - Optional input /inputSchema/properties/issue_fields/items/properties/field_name/description mentions list_issue_fields, which is not listed. Check where that value comes from if you use the field. (issue_write)

$ node cli.mjs verify examples/github-mcp-server/labels/reference.card.json --before-tools examples/github-mcp-server/labels/tools.before.json --after-tools examples/github-mcp-server/labels/tools.after.json
Card github-label-write-reference (fixture): repair open
Task: Put the label bug on issue 12 in octo-org/demo.
Expectations: sha256:86896dbb00dacfd09b855918e8246f6514f1f377f77f089196960ea44a09779d (locked), the same on both sides

Changed in the definitions:
  label_write  /description

  fixed           reference-listed  selection       fail -> pass
  not tested      pick              selection       not_tested -> not_tested

Settled by reading definitions and recorded results, without a client: reference-listed.

Still open:
  - Not tested after the change: pick.
```
