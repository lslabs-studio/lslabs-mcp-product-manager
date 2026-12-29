# MCP Product Manager

[English](README.md) · **繁體中文** · [简体中文](README.zh-CN.md) · [日本語](README.ja.md)

**改一段 MCP 工具說明，可能讓一個問題開始命中，另一個卻漏掉。** 你可以在本機比較兩版工具清單，也可以啟動唯讀伺服器，透過 stdio 核對實際查回的每一筆資料。

在專案根目錄執行以下範例。使用 Node.js 22.x（至少 22.13）或 24 以上，無須安裝執行期依賴、登入、呼叫模型或連網。

## 找出總分看不出的退步

```sh
node cli.mjs tso diff
```

兩版對五個合成問題都命中 **4 題**。「Where is my shipment?」不再命中，換成「Locate my delivery」命中。內建示範回傳 0。要納入 CI，請準備完整工具清單和[已標註的題目](packages/mcp/tso-lint/docs/queries.md)，使用 `node cli.mjs tso diff --before old.json --after new.json --cases queries.json`。有退步時回傳 1，加上 `--strict` 也會攔下仍未通過的舊題。

BM25 依字詞重疊排序。模型是否真的選對工具、帶對參數或答對問題，都需要其他證據。可以匯入各種用戶端的觀測紀錄，證據不足或互相矛盾時列為未知。

## 用預期資料核對本機伺服器

```sh
node cli.mjs make examples/studio.json --out trial
node cli.mjs tso diff trial/queries.json --strict
```

請選尚未存在的輸出目錄。[課表示例](examples/studio.json) 已寫好兩版說明、公開欄位、四組查詢及各自的預期資料。`make` 會啟動產生的伺服器，實際檢查 `tools/list` 與 `tools/call`。在 `trial/proof.json` 的 `calls[].reply` 查看回覆。

`{"class":"Yoga","level":"beginner"}` 查到週六。`{"day":"Friday"}` 回傳 `unknown` 與空清單。查詢只接受正規化後完全相符的欄位值。靜態課表無法解讀自然語言、查即時名額或代訂。字詞測試只比較你提供的兩版說明，不會自動改寫。

## 選擇安裝範圍

```sh
npm pack --offline --ignore-scripts --workspace @lslabs-studio/tso-lint
```

這行只打包 [tso-lint](packages/mcp/tso-lint/README.md)。在另一個專案用 `npm install --offline --ignore-scripts --no-audit /path/to/archive.tgz` 安裝本機壓縮檔，再跑 `npm exec --offline -- tso-lint diff`。不必等 npm 上架。

只裝 Skill 請用 `node cli.mjs install --to ../my-skills`。會複製 `make`、`tso` 與引導流程，不會註冊用戶端。[進階實驗](docs/study.md) 採繁體中文引導，分開練習題與封存驗收題。內建真實模型測試只支援 Claude Code，須有支援的訂閱並事先同意使用額度。

完整原始碼與根目錄 `npm pack` 另含本機 [AX Replay 與 Checkout Lab 範例](EXAMPLES.md)。`research` 僅支援 Frankfurter，必須明確加上 `--allow-live`。啟用網路或模型前先讀[資料邊界](SECURITY.md)。

[建立查詢](guide/make.md) · [繁中操作指南](GUIDE.zh-TW.md) · [開發與測試](CONTRIBUTING.md) · [MIT](LICENSE)
