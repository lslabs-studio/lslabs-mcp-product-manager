# MCP Product Manager

**把價目表、課表或服務介紹交給 AI，做出能實際查詢的本機 MCP。** 也可以拿既有的工具清單來，找出顧客怎麼問時會選錯工具。

[英文首頁](README.md) · [範例課表](examples/studio.json) · [回報沒接到的問法](CONTRIBUTING.md)

## 開啟資料夾，直接交代需求

在有 Node.js 22 以上、能讀檔與跑指令的 Codex 或 Claude Code 開啟專案。第一次不用設定帳號或另裝檢查器。

> 週六有初階瑜伽，週日有進階皮拉提斯。讓客人用 AI 查課表，幫我測週五怎麼答，不能代訂。

AI 會建立唯讀 MCP，實際啟動並查詢。週六查得到初階瑜伽。週五缺資料，不能答成已額滿。若要求取消會籍，工具也不該接手。已經有 MCP 的人可以交給 AI 一句常失敗的問法，請它修改描述後重跑原題，內建的 tso-lint 會找出退步的題目。

## 重跑範例

```sh
node cli.mjs make examples/studio.json --out trial
node cli.mjs tso diff trial/queries.json --strict
```

檢查 `trial/proof.json` 的實際回覆。三題字詞比對從答對兩題變成三題，無法推論模型選用率。資料更新後用新目錄重建。需要分享時先檢查 `trial/summary.md`。設定範本沒有自動寫入用戶端，接上正式資料源、開放給顧客使用仍需另外設定。

## 選用的進階實驗

### 接下來會發生什麼

AI 會先弄清楚你的產品，列出客人可能想請 AI 幫忙的事，挑一件最適合先做的。接著它自己準備測試資料，出一批客人會問的題目，再設計兩個版本的工具來考，選出表現較好的版本，再用沒看過的題目驗收，並把沒過的回答一則一則讀過。第一版只能查資料，不會改動、送出或收費。

過程中只會請你決定三件事：先做哪一個任務、可不可以用你的 Claude 訂閱額度請真的 AI 試用、最後的報告可不可以。產品資訊不足時，它會再問你一句。不想用訂閱額度也能完成，只是報告會寫明還不知道 AI 會不會用對。

### 最後會拿到什麼

專案目錄裡的 `delivery/` 是交付內容。

| 檔案 | 內容 |
|---|---|
| `index.html` | 給你看的報告：建議、工具說明、各版表現、沒過和改判的題目、哪些測過哪些還沒 |
| `next-steps.md` | 給工程師的待辦：後端還缺什麼、哪些功能之後才開放 |
| `server/`、`tools.json` | 可以在本機啟動的查詢工具與規格 |
| `evidence.json` | 每一題的回答、查詢紀錄與評分 |
| `README.md`、`verify.mjs`、`checks.json`、`wire.mjs`、`mcp-config.example.json` | 試跑、檢查與接入方式 |

用模擬資料做出來的工具只會回傳模擬資料。要給真實客人用，需要工程師接上你的系統並重新測試。

## 安裝位置

```sh
node cli.mjs install --to <skills 目錄>
```

指令會在該目錄建立 `lslabs-mcp-product-manager` 資料夾，只複製檔案，不會猜位置，也不會修改任何 AI 客戶端的設定。已經裝過時要先把舊資料夾改名。

| 常見位置 | 適用 |
|---|---|
| `C:\Users\你的名字\.claude\skills` 或 `/Users/你的名字/.claude/skills` | Claude Code，所有專案共用 |
| `<專案>/.claude/skills` | Claude Code，只在該專案使用 |
| 其他 AI 工具 | 依該工具的說明，填它讀取 Skill 的目錄 |

開頭的 `~` 會換成你的使用者目錄，裝好後會印出完整路徑。也可以不安裝，直接請 AI 讀這個資料夾的 [SKILL.md](SKILL.md)。

## 指令總覽

給工程師，也給迷路時的 AI。不知道下一步就跑 `status`。

| 指令 | 用途 |
|---|---|
| `node cli.mjs doctor [--json]` | 檢查 Node.js 與 Claude Code，建議測試方式 |
| `node cli.mjs start <新目錄> [--name 名稱] [--summary "使用者的原話或摘要"] [--url 網址] [--api OpenAPI檔案或網址] [--mcp 工具清單檔案] [--lang zh-TW]` | 建立專案 |
| `node cli.mjs status <專案目錄> [--json]` | 顯示進度、唯一的下一步、相關經驗 |
| `node cli.mjs check <專案目錄> [--json]` | 結構檢查，附原因與修法 |
| `node cli.mjs confirm <專案目錄> task\|quota\|delivery --note "使用者原話" [--requests N]` | 記錄使用者的決定。`quota` 要用 `--requests` 寫出同意的請求總數 |
| `node cli.mjs capture <專案目錄> --base 公開API網址` | 存下公開 API 的資料供離線重放 |
| `node cli.mjs trial <專案目錄> --design A [--runs 1] [--limit N] [--budget N]` | 讓一個版本做練習題 |
| `node cli.mjs freeze <專案目錄>` | 依練習成績選版 |
| `node cli.mjs verify <專案目錄> [--runs 3] [--budget N]` | 用封存的題目驗收，每題至少 2 輪 |
| `node cli.mjs review <專案目錄> --design A --case 題目id --round 1 --verdict confirmed\|misjudged --note "理由" [--by 複核者]` | 讀過回答後登記原判定對不對，不改原始成績 |
| `node cli.mjs deliver <專案目錄>` | 產生交付資料夾 |
| `node cli.mjs knowledge [list\|show <id>\|check] [--stage 階段]` | 查詢或驗證經驗條目 |
| `node cli.mjs install --to <skills 目錄>` | 安裝成 Skill |

結束碼 0 表示正常，1 表示輸入或執行錯誤，2 表示檢查有要修的地方，或驗收結果是先不要採用。

做法見 [guide/journey.md](guide/journey.md)，檔案格式見 [guide/formats.md](guide/formats.md)，評分方法與實測條件見 [METHOD.md](METHOD.md)。經驗條目的格式與新增流程見 [knowledge/README.md](knowledge/README.md)。

## 範例專案

[examples/yoga-studio/](examples/yoga-studio/) 是一間沒有 API 的虛構瑜伽教室，包含任務、兩版設計、6 題練習和 12 題驗收，設定為不呼叫模型。請先複製到別的位置再跑，避免在範例裡留下結果。

```sh
node cli.mjs status <複製後的目錄>
node cli.mjs trial <複製後的目錄> --design A
node cli.mjs trial <複製後的目錄> --design B
node cli.mjs freeze <複製後的目錄>
node cli.mjs verify <複製後的目錄>
node cli.mjs deliver <複製後的目錄>
```

離線檢查的結果是兩版都查得到全部 8 題需要的資料，A 版用工具 19 次，B 版 8 次。另外 4 題要看 AI 會不會追問或婉拒，離線測不到。這是合成資料，沒有量測 AI 的表現。

## 其他獨立工具

這些是 v0.2 就有的功能，和上面的引導流程分開使用。每次輸出到新目錄，省略 `--out` 時放在 `runs/`。

| 工作 | 指令 | 說明 |
|---|---|---|
| 真實模型示範 | `node cli.mjs research https://frankfurter.dev/ [--cases FILE] [--out DIR]` | 只支援這個匯率網站，會用 Claude Pro 或 Max 的訂閱額度，預設 29 次請求。看輸出目錄的 `delivery/index.html` |
| 從現有資料產生草案 | `node cli.mjs build <網址、文件、OpenAPI JSON、tools/list 或目錄> [--task 需求] [--out DIR]` | 規則推論，不呼叫模型。範例 `node cli.mjs build examples/booking` |
| 回覆與實際結果 | `node cli.mjs timeline [pair.json]` | 在命令列比對授權、重試、回覆與結算，亦可打開 `index.html` |
| 本機重送實驗 | `node cli.mjs lab [order.json] [--out DIR]` | 讀回訂單檔案，分開確認時序與商品條件 |
| 離線示範 | `node cli.mjs demo [--out DIR]` | 依序跑訂位、操作回放、訂單核對與既有 MCP 檢索。Windows 可雙擊 `run-demo.cmd` |
| [AX Replay](packages/ax-replay/README.md) | `node cli.mjs replay <事件.json 或 .jsonl> [--out DIR]` | 找出哪一步早於授權 |
| [AX Checkout Lab](packages/ax-checkout-lab/README.md) | `node cli.mjs checkout <訂單.json> [--out DIR]` | 核對後台有無重複或錯單 |

兩個 AX 範例各有刻意安排的錯誤。`build` 接受的檔案與判讀方式見 [METHOD.md](METHOD.md)。輸出可能含有題目、工具定義、原始輸入與本機路徑，分享前請去識別化。

也可以用 `npm pack` 打包後在另一個專案離線安裝，提供 `lslabs-mcp-product-manager`、`ax-replay`、`ax-checkout-lab` 三個指令。沒有執行期套件相依。`node --test` 跑所有測試。

## 目前限制

只做查詢，沒有登入、寫入或付款功能。真實模型測試只支援 Claude Code，預設只用一個模型，結果不能推論其他 AI。評分靠文字比對，會有誤判，所以驗收後要逐題讀過沒過的回答並登記，報告會並列原始與複核後的成績。複核者通常是做設計的 AI，不算獨立驗收。工具順序的影響還沒有排除。`start --url` 與 `capture` 還沒有對真實網站驗證。沒有做過「不裝這個 Skill、讓 AI 自己設計」的對照，所以不能說這樣做比較好，也不保證 AI 會選用你的產品。完整說明見 [METHOD.md](METHOD.md#已知限制)。

程式採 [MIT](LICENSE) 授權。
