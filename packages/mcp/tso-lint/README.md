# tso-lint

**English** · [繁體中文](#繁體中文) · [简体中文](#简体中文) · [日本語](#日本語)

Compare MCP tool lists before merging a change. The built-in fixture scores **4/5 on both sides**, but “Where is my shipment?” stops matching. The CLI identifies the lost request even when a different request starts working.

## Try the standalone CLI

Use Node.js 22.x (22.13 or later) or 24+. From this package directory run the example and inspect a local catalog.

```sh
node cli.mjs diff
node cli.mjs check examples/parcel/tools.after.json
node cli.mjs diff --format input > review.json
```

Edit `review.json` with your complete catalogs, queries and expected tools. `node cli.mjs diff review.json --strict` exits 1 on the unedited fixture. Only the no-file demo is informational. The [query guide](docs/queries.md) explains ties, exit codes, observed traces and offline HTML export.

From a source checkout, `npm pack --offline --ignore-scripts` in this directory creates a local tarball. Install that file in another project with `npm install --offline --ignore-scripts --no-audit /path/to/archive.tgz`. Use `npm exec --offline -- tso-lint diff` there. From the MCP Product Manager root use `node cli.mjs tso diff` instead.

## Interpret the results

- `check` tests a subset of schema rules and flags review questions. A clean result cannot certify protocol conformance.
- `diff` ranks by BM25 token overlap unless a row supplies recorded client observations. Check real traces for version, retrieval, selection and arguments. Uncertain evidence stays unknown.
- `cards`, `lock`, `replay` and `verify` help compare expectations against recorded replies and client decisions. Use `node cli.mjs --help` for options and the synthetic [parcel files](examples/parcel/) for their shapes.

The CLI runs offline and never invokes a model, server or tool. Keep diagnostics private. Human-readable text and JSON can contain raw queries. Inspect every export before sharing. [MIT](LICENSE)

## 繁體中文

在本目錄執行 `node cli.mjs diff`，找出工具清單改版後漏接的問題。詞彙排名只代表字詞重疊。可另外匯入用戶端紀錄。加入 CI 時請指定自己的檔案，內建示範只供閱讀。

## 简体中文

在本目录运行 `node cli.mjs diff`，找出工具列表改版后漏掉的问题。词语排名只反映词语重合程度。可以另行导入客户端记录。加入 CI 时请指定自己的文件，内置演示仅供参考。

## 日本語

このディレクトリで `node cli.mjs diff` を実行すると、ツール一覧の変更で取りこぼした質問を確認できます。語の順位は語の重なりだけを示します。クライアントの観測記録も読み込めます。CI では組み込み例に代えて自分のファイルを指定してください。
