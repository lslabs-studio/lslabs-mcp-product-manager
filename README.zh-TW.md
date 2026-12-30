# MCP Product Manager

[English](README.md) · **繁體中文** · [简体中文](README.zh-CN.md) · [日本語](README.ja.md)

**讓 AI 讀懂你的專案，挑出值得開放的功能，做成本機 MCP 伺服器，再實際呼叫給你看。無須準備 OpenAPI。**

## 在你的專案安裝 Skill

需要 Node.js 22.x（至少 22.13）或 24 以上與 npm。下方會下載 GitHub 的 main 分支。若要用指定版本，在你的專案執行 `node /path/to/cli.mjs install --to .agents/skills`，路徑指向該版本。Claude Code 請改用 `.claude/skills`。

```sh
npx --yes --ignore-scripts https://codeload.github.com/lslabs-studio/lslabs-mcp-product-manager/tar.gz/main install --to .agents/skills
```

用能讀寫檔案與執行指令的 AI 程式助手開啟專案，選取剛裝好的 Skill，說一句話就能開始。

> 幫我讀懂這個專案，判斷哪些功能最適合開放給 AI，直接做成能用的 MCP，並實測給我看。

AI 會從原始碼和測試比較候選功能，寫好串接程式，在專案裡留下取捨理由、用戶端設定檔與可重跑的測試。安裝動作本身不會啟動 AI 或替你註冊伺服器。

[五個無 OpenAPI 專案的盲測紀錄](docs/field-test.md)

## 沒有網路服務也可以試

在本倉儲根目錄執行內附範例。轉接程式會呼叫原有裝箱函式，13 件商品每箱裝 6 件，需要 3 箱。

```sh
node cli.mjs inspect examples/counter
node cli.mjs adapt examples/counter/spec.json --out cartons
node cli.mjs prove cartons examples/counter/cases.json --out checks.json
```

`inspect` 提供檔案與行號等線索。AI 負責判斷、撰寫轉接程式和準備預期答案。`adapt` 產生的工具會以你的系統權限執行經檢視的 Node 或 Python 程式。其他語言要有可用的建置環境或輔助程式。`prove` 透過 MCP 比對完整答案。詳見[轉接指南](guide/adapter.md)。

## 已有公開 API 時

在放有 OpenAPI 3 JSON 檔案的資料夾執行，把 `getProduct` 換成你想開放的公開 GET 操作的 `operationId`。需要 Node.js 22.x（至少 22.13）或 24 以上及 npm。這行指令會從 GitHub 下載工具，在新目錄產生本機 stdio 伺服器。

```sh
npx --yes --ignore-scripts https://codeload.github.com/lslabs-studio/lslabs-mcp-product-manager/tar.gz/main connect openapi.json --get getProduct --out product-mcp
```

文件需有一個公開 HTTPS 服務網址，也可以加上 `--base https://api.example.com/v1` 並換成你的 API 位址。目前支援 OpenAPI 3.0 和 3.1 的部分格式，路徑與查詢參數限單一值。先看 `product-mcp/tools.json` 和服務網址，再依 `product-mcp/client.local.json` 設定 MCP 用戶端。用戶端會啟動伺服器，每次呼叫都向 API 查詢。產生檔案不會自動註冊，也還沒驗證服務是否可用。只開放可公開的 JSON，限免登入、無寫入操作。

## 試試每次查詢都會更新的商品資料

拿到原始碼後，在專案根目錄執行 `node examples/service/app.mjs 43120`，保留這個終端機，再開一個終端機到相同目錄執行以下指令。

```sh
node cli.mjs connect examples/service/openapi.json --get getProduct --base http://127.0.0.1:43120/v1 --allow-local --out live
node live/verify.mjs getProduct '{"sku":"tea"}'
```

重跑最後一行，茶的價格維持 180，`revision` 每次增加。按 Ctrl+C 關閉範例服務。允許本機連線的選項僅供這次練習。要查看自己的 API 有哪些查詢可用，執行 `node cli.mjs connect openapi.json --list`。

## 手上只有公開資料表時

把公開課表交給 AI 助手，請它做一個只能查課、不能訂位的工具，再試查沒有課的日期。以下指令可在原始碼根目錄離線執行。

```sh
node cli.mjs make examples/studio.json --out trial
node cli.mjs tso diff trial/queries.json --strict
```

請選尚未存在的輸出目錄。[課表示例](examples/studio.json) 已寫好兩版說明、公開欄位、四組查詢及各自的預期資料。`make` 會啟動產生的伺服器，實際檢查 `tools/list` 與 `tools/call`。在 `trial/proof.json` 的 `calls[].reply` 查看回覆。

`{"class":"Yoga","level":"beginner"}` 查到週六。`{"day":"Friday"}` 回傳 `unknown` 與空清單。查詢只接受正規化後完全相符的欄位值。靜態課表無法解讀自然語言、查即時名額或代訂。字詞測試只比較你提供的兩版說明，不會自動改寫。

## 找出總分看不出的退步

```sh
node cli.mjs tso diff
```

兩版對五個合成問題都命中 **4 題**。「Where is my shipment?」不再命中，換成「Locate my delivery」命中。內建示範回傳 0。要納入 CI，請準備完整工具清單和[已標註的題目](packages/mcp/tso-lint/docs/queries.md)，使用 `node cli.mjs tso diff --before old.json --after new.json --cases queries.json`。有退步時回傳 1，加上 `--strict` 也會攔下仍未通過的舊題。

BM25 依字詞重疊排序。模型是否真的選對工具、帶對參數或答對問題，都需要其他證據。可以匯入各種用戶端的觀測紀錄，證據不足或互相矛盾時列為未知。

## 選擇安裝範圍

```sh
npm pack --offline --ignore-scripts --workspace @lslabs-studio/tso-lint
```

這行只打包 [tso-lint](packages/mcp/tso-lint/README.md)。在另一個專案用 `npm install --offline --ignore-scripts --no-audit /path/to/archive.tgz` 安裝本機壓縮檔，再跑 `npm exec --offline -- tso-lint diff`。不必等 npm 上架。

只裝 Skill 請用 `node cli.mjs install --to ../my-skills`。會複製 `inspect` / `adapt` / `prove` / `connect`、`make`、`tso` 與引導流程，不會註冊用戶端。[進階實驗](docs/study.md) 採繁體中文引導，分開練習題與封存驗收題。內建真實模型測試只支援 Claude Code，須有支援的訂閱並事先同意使用額度。

完整原始碼與根目錄 `npm pack` 另含本機 [AX Replay 與 Checkout Lab 範例](EXAMPLES.md)。`research` 僅支援 Frankfurter，必須明確加上 `--allow-live`。啟用網路或模型前先讀[資料邊界](SECURITY.md)。

[建立查詢](guide/make.md) · [繁中操作指南](GUIDE.zh-TW.md) · [開發與測試](CONTRIBUTING.md) · [MIT](LICENSE)
