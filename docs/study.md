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

Start with [the sample catalog](../examples/catalog/). Set aside direct, indirect and negative requests in `routing.json`. Write a single candidate in the `descriptions` map in [project.json](../examples/catalog/project.json) using product facts. With no map, the original is evaluated unchanged. The build rejects identical nonempty BM25 term sets across the two splits. It never appends prompts to descriptions. Its copy check catches literal overlap and cannot detect paraphrases.

Only a candidate that improves development hits with zero losses or uncertain cases advances. The held-out predictions in the output `routing.json` are reported after that choice. `suggestions.json` leaves edits unapplied. A held-out regression or uncertain result marks the comparison `blocked` and makes `build` exit 2. This does not change which variant was selected on development data. Keep `discovery.json` private because it contains both catalogs and the held-out prompts. Replay with `node cli.mjs tso diff catalog-test/discovery.json` using the same lexical ranking. The quick build has no persistent seal across runs. Reserve fresh cases after every review or use the guided freeze and verification flow below.

## Freeze an offline comparison

Use a fresh copy of [the yoga studio fixture](../examples/yoga-studio/) outside the source tree. The example has a preselected task and `runner.kind` set to `none`. From the root of the full package or installed Skill run the following commands.

```sh
node -e "require('node:fs').cpSync('examples/yoga-studio','../yoga-study',{recursive:true,force:false,errorOnExist:true})"
node cli.mjs check ../yoga-study
node cli.mjs trial ../yoga-study --design A
node cli.mjs trial ../yoga-study --design B
node cli.mjs freeze ../yoga-study
node cli.mjs verify ../yoga-study
node cli.mjs deliver ../yoga-study
node ../yoga-study/delivery/verify.mjs
```

The two designs issue every required backend request in eight held-out cases. This includes a simulated outage. A request can be recorded even when the backend returns an error. The count measures request coverage only. The four clarification or refusal cases remain untested without a model. `freeze` selects on development results. `verify` seals the verification run before asking questions and refuses to redraw a complete result. If you revise the design after verification, reserve new questions, identifiers and lookup conditions. A single repeated operation with the same nonempty arguments can contaminate the split, even inside a longer workflow or in an explicit `allow` rule. The files are readable and editable by their owner. The seal guards workflow mistakes and cannot ensure that an author never saw the data.

The final command compares the delivered replies with a recording of the same local server. It checks reproducibility after packaging or moving the server. Independently confirm each expected business value against its source. For a small exact lookup with separate expected rows see [the snapshot recipe](../guide/make.md).

## Only a description?

```sh
node cli.mjs start my-study --name Studio --summary "Check availability for an introductory class"
node cli.mjs status my-study
```

The project wizard uses Traditional Chinese guidance. `start` may check local CLI availability and login status. It does not constitute consent for model use. [The complete example](../examples/yoga-studio/) illustrates the source, tools, cases and data shapes. Use `node cli.mjs check my-study` as you fill in the files. The [guided workflow](../GUIDE.zh-TW.md) covers task confirmation, fixture selection, freezing the test split, review of disputed labels and delivery.

To copy the Skill to a directory you choose, run `node cli.mjs install --to ../my-skills` from the extracted project. Keep the destination outside the source directory. Existing installations are preserved. No client is registered automatically. Check [the data boundaries](../SECURITY.md) before running optional live experiments.
