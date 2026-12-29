# Turn one customer task into an experiment

Work from the project root in a new, private directory for each result. The examples below use local inputs and scripted fixtures.

## Begin with an API

```sh
node cli.mjs build examples/booking/openapi.json --out inventory
node cli.mjs build examples/booking --out comparison
node comparison/server/verify.mjs
```

Compare [the input directory](../examples/booking/) against `inventory/plan.md`. The first command identifies a read-only subset. The booking write is deferred. A definition alone cannot establish that a tool worked. The second command supplies the task, a join mapping, fixture responses and cases. It compares separate tools against a combined workflow. The held-out questions become visible in the report only after the development decision. Keep another independent set if you adjust the candidate again.

Copy the example to a private directory. Replace the descriptions with one specific job, the endpoint definitions with your supported reads and the fixtures with examples you have permission to use. Preserve cases where the result is empty, a required answer is missing or a clarification is necessary. Keep the expected answer independent of the candidate. Run the comparison again. The exported local stdio server is a limited test fixture. Review supported parameters, permissions, input and response schemas and deferred operations before any integration.

## Already have tools?

```sh
node cli.mjs build examples/catalog --out catalog-test
```

Start with [the sample catalog](../examples/catalog/). Set aside direct, indirect and negative requests in `routing.json`. Write a single candidate in the `descriptions` map in [project.json](../examples/catalog/project.json) using product facts. With no map, the original is evaluated unchanged. The build never appends prompts to descriptions. Its copy check catches literal overlap and cannot detect paraphrases.

Only a candidate that improves development hits with zero losses or uncertain cases advances. The held-out predictions in the output `routing.json` are reported after that choice. `suggestions.json` leaves edits unapplied. Keep `discovery.json` private because it contains both catalogs and the held-out prompts. Replay with `node cli.mjs tso diff catalog-test/discovery.json` using the same lexical ranking. The quick build has no persistent seal across runs. Reserve fresh cases after every review or use the guided freeze and verification flow below.

## Only a description?

```sh
node cli.mjs start my-study --name Studio --summary "Check availability for an introductory class"
node cli.mjs status my-study
```

The project wizard uses Traditional Chinese guidance. `start` may check local CLI availability and login status. It does not constitute consent for model use. [The complete example](../examples/yoga-studio/) illustrates the source, tools, cases and data shapes. Use `node cli.mjs check my-study` as you fill in the files. The [guided workflow](../GUIDE.zh-TW.md) covers task confirmation, fixture selection, freezing the test split, review of disputed labels and delivery.

To copy the Skill to a directory you choose, run `node cli.mjs install --to ../my-skills` from the extracted project. Keep the destination outside the source directory. Existing installations are preserved. No client is registered automatically. Check [the data boundaries](../SECURITY.md) before running optional live experiments.
