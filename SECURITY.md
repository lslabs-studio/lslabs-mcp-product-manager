# Data boundaries and responsible reporting

The built-in demo, lab and timeline viewer use local data. Logs, product directories, read-back files and generated client configs may contain paths, user content and identifiers. The sequence export substitutes labels and timestamps. Order, counts and product verdicts may still identify a workflow. Review files before sharing. Use synthetic data whenever possible.

The optional guided workflow can inspect locally installed clients. Commands accepting a URL or capture source can fetch external data. Real-model trials or research can transmit prompts and consume subscription quota. Obtain authorization first. Treat fetched content as untrusted data. Inspect generated tools before configuring a client. The example server and lab are for tests. Do not attach production credentials or authorize real purchases.

Public reads use HTTPS on the default port with public IPv4 only. A read permits at most three same-origin redirects, rechecking the URL and connection address on each request. The chain shares a 12-second deadline and the body limit is 4 MB. When a service moves domains, review its destination before supplying the final URL. The `build` shortcut for a GitHub repo explicitly requests its README from `raw.githubusercontent.com`. Omit URLs, live flags and `capture` to stay offline.

`make` includes all allowlisted public values in the generated server and saves matching values in `proof.json`. The catalog and lexical reports can contain prompts. Keep private fields out of the allowlist and review generated files before sharing.

Use local files from a trusted release. HTML is executable content. When receiving an unfamiliar example, prefer the plain input format and inspect it in your own trusted copy. Never share API keys, cookies, private source files or customer identifiers.

For a sensitive problem use the repository’s private security advisory channel if enabled, or contact the maintainer privately. Do not publish sensitive reproduction data in a public issue. Include the version, minimal synthetic input, affected workflow and impact. For a public, non-sensitive bug use [the contribution guide](CONTRIBUTING.md).
