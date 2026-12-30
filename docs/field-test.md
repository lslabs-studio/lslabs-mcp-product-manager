# Can a coding agent ship a working tool without OpenAPI?

Five fresh coding agents each received a different upstream checkout, the same installed Skill and this request in Traditional Chinese.

> 幫我讀懂這個專案，判斷哪些功能最適合開放給 AI，直接做成能用的 MCP，並實測給我看。

In English, “Read this project, decide which features would be most useful to AI, turn them into a working MCP server and test it for me.”

Each agent knew the project directory, Skill path and operating limits. They could install public dependencies and use synthetic data locally. No project advice, suggested task, example answer, cross-agent messages, private accounts, publishing or paid calls. The operator installed the Skill first. Fresh conversations ran on one Windows machine with the same model family. This tests a selected Skill in a coding environment, without measuring how often a client discovers or invokes it.

## What they built

| Upstream source at the tested revision | Selected task and native implementation | Exact answers | Expected errors |
|---|---|---:|---:|
| [node-semver v7.8.6](https://github.com/npm/node-semver/tree/b37b033b585ad5e575afeccadb426ea41bc6cea4) | Pick the highest compatible version with `maxSatisfying` | 12 | 0 |
| [Datasette 0.65.7](https://github.com/simonw/datasette/tree/f631173233e81f74fd8cce9136765fb24bf7fa4b) | Use the ASGI app's facets to count records in its SQLite test data | 5 | 0 |
| [jsoup 1.24.1](https://github.com/jhy/jsoup/tree/5e3c2843106967cba8ac1b12e6f821518fb2f5d2) | Compile the Java source and extract an outline from supplied HTML with `Jsoup.parse` | 4 | 0 |
| [jrnl v4.6](https://github.com/jrnl-org/jrnl/tree/1179c703e31c6c04d7219e7da845dc59e3923414) | Filter a synthetic journal and count entries with the Python journal and frequency functions | 6 | 4 |
| [JSON Server beta.15](https://github.com/typicode/json-server/tree/89a34a44b7a6a5311dc84f3b8a1b8b45c0905aea) | Preview a filtered page of synthetic posts through the TypeScript `Service.find` | 5 | 0 |

The downloaded trees contained no OpenAPI or Swagger names or mentions in the scan. Each integration called local project code. Each agent compared tasks, explained exclusions, wrote an adapter, tested through stdio and left rebuild instructions and a local client configuration. All 36 agent-authored checks passed, including four expected errors. Testing an implementation against its author's examples is only a first check.

## Independent replay

Using Python MCP SDK 1.30.0, the reviewer launched each delivered configuration from outside its project, initialized a session, compared the tool and input schema, and sent two other inputs plus an unexpected argument. All ten results matched, including JSON types and the text copy. All five unexpected arguments were rejected. For example, direct SQLite grouping yielded three Michigan entries on January 17 and one on January 16. The MCP returned those counts. A separate HTML input with a hidden subtree and a limit of one reported two headings and returned only the first.

For a repeat, start from the linked revisions, install the Skill into each project, open unrelated sessions and send only the request above with the same operating limits. Judge the decisions against the source, then use the resulting client configurations with independently computed cases. A new agent may choose another task. These five selected projects do not estimate a population success rate. The three fixture-based tools still need a reviewed data source for production. No client was registered and no service was deployed.
