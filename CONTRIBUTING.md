# Contributing to MCP Product Manager

For an app integration, start with a small piece of working code and a task someone needs. Include an independent example from a native call or upstream test. Check the installed Skill against the same behavior through MCP. Explain any public data or side effects and what must stay private.

## Reporting an agent failure

A small counterexample with a known answer is a valuable contribution. Start with the [retry example](examples/lab/order.json). Start with one intent. Record what the customer approved, what was attempted, what the backend stored and what existed when the agent replied. Add a passing twin that changes one condition. Keep product-specific checks separate from the timeline. For design work include the fixture, a development set and genuinely separate test cases.

## Reproduce locally

Use a source checkout, Node.js 22.x (at least 22.13) or 24+, npm and Python 3.13 for the adapter tests. Only development checks need the pinned npm dependencies. Generated integrations also need their application and runtime.

```sh
npm ci --ignore-scripts --no-audit
npm test
npm run test:package
node cli.mjs demo --out ci-demo
node ci-demo/lslabs-mcp-product-manager/server/verify.mjs
node scripts/standalone.mjs review-build.html
```

If your environment cannot create workspace links, add `--workspaces=false` to the `npm ci` step only. All development dependencies are at the root.

`npm test` runs ESLint, the duplicate and unused-code checks, the suppression budget and the offline tests. `npm run test:package` creates both local archives, installs each in a separate temporary directory and checks the installed commands, help files, Skill, verification and optional labs. No model account or external API is needed. CI runs the checks on Linux with Node 22 and Windows with Node 24.

Use new output paths. Open the generated HTML offline. Check both languages, a narrow screen, an invalid input and the corrected case. A visual fix should include before and after evidence. Use only invented data or material you have permission to redistribute.

## Submit the smallest useful change

Open a case with the current version, exact steps, observed output, desired outcome and a nearby passing control. Keep client materials private. Add a test first, then change the relevant rule. Document any intentional limitation. A pull request should explain which false positives or missed cases it might introduce.

Code contributions use the [MIT license](LICENSE). [Privacy and responsible reporting](SECURITY.md) · [Back to the product](README.md).
