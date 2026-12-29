# MCP Product Manager 核心

從專案根目錄執行。不知道下一步時跑 `node cli.mjs status <專案目錄>`。整體流程見[根目錄說明](../../README.md)，方法與限制見 [METHOD.md](../../METHOD.md)。

| 目錄或檔案 | 工作 |
|---|---|
| `project/` | v0.3 的引導流程。`commands.mjs` 對應命令列，`status.mjs` 判斷下一步，`checks*.mjs` 做結構檢查，`compile.mjs` 把設計編成可執行的工具，`runner.mjs` 逐題實測，`grade.mjs` 評分，`freeze.mjs` 與 `verify.mjs` 選版和驗收，`deliver.mjs` 產生交付 |
| `research/` | 只支援 Frankfurter 的真實模型示範，入口 `node cli.mjs research https://frankfurter.dev/ --allow-live` |
| `index.mjs`、`source.mjs`、`design.mjs`、`discovery.mjs`、`selection.mjs`、`report.mjs` | v0.2 的 `build`，讀網頁、API 文件或 MCP 清單並產生草案，例如 `node cli.mjs build examples/booking` |
| `runtime/` | 交付出去的唯讀 stdio 伺服器與執行引擎 |

產出的 `server/` 可以獨立移動，移動後要更新連線設定裡的路徑。伺服器只用 stdio，直接啟動會等待輸入。`build` 的產物用 `node server/verify.mjs` 離線驗收，引導流程的產物用 `node delivery/verify.mjs`。
