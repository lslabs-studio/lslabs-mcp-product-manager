# Connect application code without an API

Choose a narrow, useful task from the user's application. Keep all paths below relative to the project root unless stated otherwise. Replace `<skill>` with the actual installed directory. Make a new folder such as `mcp-delivery` for your files.

## Use the real code

Try a native call first. Inspect a test and check a second input. Understand empty results, units, locale, permissions and side effects. If you need dependencies, use the project's normal isolated setup. Avoid global installations. Review build scripts and run only trusted code with local fixtures. Never open the owner's private profile. If nothing can run safely, explain exactly what is missing.

Write `mcp-delivery/bridge.mjs` or `bridge.py` beside `mcp-delivery/spec.json`. Call the project by a relative import, a fixed native helper or a known executable with fixed arguments and no shell. Do not accept executable names, raw queries, arbitrary file paths or URLs from tool callers. For a compiled language, keep the source of any helper and build instructions. For Python, activate the project's environment before generating the server and locate the app relative to `__file__`. The interpreter runs with `-B -E -X utf8`. Use paths relative to the adapter, never a presumed client working directory.

Each valid call starts the adapter in its own directory. Read one UTF-8 JSON request from stdin with fields `name` and `arguments`. Write one UTF-8 JSON value to stdout. Return only the fields the task needs. Reserve nonzero exit for failure. Use explicit, verifiable values for normal missing results. No stdout logging. The [example bridge](../examples/counter/bridge.mjs) calls an existing function. There is no need to implement MCP framing yourself.

Copy the shape of [spec.json](../examples/counter/spec.json), replacing the fields with the actual contract. Use a sibling filename for `adapter`. Put `name`, `description` and a closed `inputSchema` on each tool. Parameters are string, boolean, integer or number. Specify `required`, `additionalProperties: false`, and meaningful limits or enum values. No nested inputs. Use an empty properties object for a parameterless tool.

```sh
node "<skill>/cli.mjs" adapt mcp-delivery/spec.json --out mcp-delivery/server
node mcp-delivery/server/verify.mjs
```

Generation records local paths and the reviewed adapter's digest. Keep the app and adapter in place. Regenerate into a new folder if moved or changed. The digest does not cover imported code or data. Adapter code runs as the OS user. Reading an input schema or marking a tool read-only cannot sandbox it. Each call permits 64 KiB of request JSON, 1 MiB per output stream and 12 seconds for the direct process. Check the adapter directly to diagnose a generic failure. Keep secrets and logs out of results.

## Verify through MCP

Write `mcp-delivery/cases.json` from independent app evidence. Use [the case format](../examples/counter/cases.json). Set `mode` to `adapter` for local code or `api` for a connected service. Supply a full expected result for every tool. Compare only the value inside `structuredContent.result`, with exact JSON types. Include an independent normal case, another input or changed fixture, and a meaningful edge case. Do not copy expected answers from the generated MCP. For normal absence prefer an explicit expected result. `"error":true` only checks for a tool error under valid arguments, not its cause. For an exact message use a string instead, for example `"error":"HTTP 404"`.

```sh
node "<skill>/cli.mjs" prove mcp-delivery/server mcp-delivery/cases.json --out mcp-delivery/proof.json
```

Run only against a trusted local output. This starts the server over stdio and checks its declared tools, the supplied cases and rejection of unknown parameters. Use a new proof path each time. A remote API needs explicit permission and `--allow-live`. For loopback HTTP show how to restart it with the same base URL. A passing proof checks the inputs you supplied. It cannot prove the business rule, privacy of untested data, reliability across deployments, or how an AI will select a tool.

Finally use `node mcp-delivery/server/verify.mjs TOOL_NAME '{"key":"value"}'` with a valid new argument (POSIX or PowerShell 7). Review `mcp-delivery/server/client.local.json`. This is a local launch recipe. Do not register or publish it. Keep only necessary source, prerequisites, fixtures, generated server, cases, proof and handoff. Remove transient downloads and stop only processes you started.
