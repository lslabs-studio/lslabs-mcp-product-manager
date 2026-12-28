# Contribute a repeatable agent failure

A small counterexample with a known answer is a valuable contribution. Start with the [retry example](examples/lab/order.json). Start with one intent. Record what the customer approved, what was attempted, what the backend stored and what existed when the agent replied. Add a passing twin that changes one condition. Keep product-specific checks separate from the timeline. For design work include the fixture, a development set and genuinely separate test cases.

## Reproduce locally

Use Node.js 22+ from the extracted project root. No dependency installation is needed for these commands.

```sh
npm test
node cli.mjs demo --out ci-demo
node ci-demo/lslabs-mcp-product-manager/server/verify.mjs
node scripts/standalone.mjs review-build.html
```

Use new output paths. Open the generated HTML offline. Check both languages, a narrow screen, an invalid input and the corrected case. A visual fix should include before and after evidence. Use only invented data or material you have permission to redistribute.

## Submit the smallest useful change

Open a case with the current version, exact steps, observed output, desired outcome and a nearby passing control. Keep client materials private. Add a test first, then change the relevant rule. Document any intentional limitation. A pull request should explain which false positives or missed cases it might introduce.

Code contributions use the [MIT license](LICENSE). [Privacy and responsible reporting](SECURITY.md) · [Back to the product](README.md).
