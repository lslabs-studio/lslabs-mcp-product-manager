# 專案檔案格式

寫給執行這個 Skill 的 AI。片段都取自 [examples/yoga-studio/](../examples/yoga-studio/)，可以打開完整檔案對照。所有檔案是 UTF-8 的 JSON，不能有註解或結尾多餘的逗號。

| 檔案 | 誰寫 | 用途 |
|---|---|---|
| `project.json` | `start` 建立，你補 | 產品、資料模式、測試方式、使用者確認 |
| `sources/` | `start` 與你 | 原始文件與筆記 |
| `tasks.json` | 你 | 候選任務與先做哪一個 |
| `operations.json` | `start` 匯入或你寫 | 後端查得到什麼 |
| `fixtures.json` | 你或 `capture` | 測試用的回覆 |
| `cases.json` | 你 | 題庫 |
| `designs/A.json`、`B.json`、`R1.json`… | 你 | 各版工具設計 |
| `runs/`（含複核紀錄）、`selection.json`、`delivery/`、`journal.jsonl` | 程式 | 結果與紀錄，不要手改 |

## project.json

| 欄位 | 必填 | 內容 |
|---|---|---|
| `version` | 是 | 固定為 `1` |
| `product.name`、`product.summary` | 是 | 名稱，以及一兩句話說明賣什麼、客人是誰、資料放在哪裡 |
| `product.url`、`product.language` | 否 | 網址或 `null`；預設 `zh-TW` |
| `today` | 視題目 | `YYYY-MM-DD` 或 `null`。題目有「今天」「這週六」這類說法就要填 |
| `sources[]` | 否 | `kind`（`page`、`openapi`、`mcp`、`text`）、`ref`、`read_at` |
| `backend.mode` | 是 | `fixtures` 用準備好的資料，`live-readonly` 用公開 API 抓下來的資料 |
| `backend.base` | 視模式 | `live-readonly` 才要填，公開 HTTPS 基底網址，不含查詢字串 |
| `runner.kind` | 是 | `claude` 或 `none`。`codex` 尚未支援 |
| `runner.model` | 否 | 預設 `haiku` |
| `confirmations.quota.requests` | 程式寫 | 從專案開始累計的總數。沒有這筆，`trial` 和 `verify` 不會問模型。`runner.kind` 是 `none` 時不需要 |
| `budget.requests` | 是 | 整個專案的模型請求上限，預設 200。使用者同意的次數比它高時，`confirm quota` 會一併調高 |
| `handoff` | 否 | 文字陣列，要告訴工程師的事，一件一筆，例如系統目前只在誰的電腦上跑、哪些數字要再確認。印在 `next-steps.md` 最前面和交付的 `README.md`。交付前補，不影響成績；交付後再改要重跑 `deliver` |
| `confirmations` | 程式寫 | 用 `confirm` 指令寫入，不要手填。`task` 是先做的任務，`quota` 是使用者同意的模型請求總數，`delivery` 是看過交付內容。每筆有時間 `at` 與使用者原話 `note` |

`today` 是測試時的固定日期。沒有它，今天測和下週測時「這週六」會是不同的日子，答案就對不起來。實測時程式會把日期、星期幾和「一週從星期一開始」告訴受測的 AI。填好後用它換算每一題的日期，再寫進 `expect.backend` 和測試資料。範例的 `2027-01-06` 是星期三，所以「這週六」是 1 月 9 日，「下週二」是 1 月 12 日。

```json
{
  "version": 1,
  "product": {
    "name": "晨光瑜伽",
    "summary": "社區瑜伽教室，每週固定開課。課表和報名人數目前記在老闆的試算表，沒有 API。",
    "url": null,
    "language": "zh-TW"
  },
  "today": "2027-01-06",
  "backend": { "mode": "fixtures", "base": null },
  "runner": { "kind": "none", "model": "haiku" },
  "budget": { "requests": 200 },
  "handoff": ["課表和報名人數目前只記在老闆的試算表，還沒有可以查詢的系統"]
}
```

以上省略了 `sources` 與 `confirmations`。

## tasks.json

陣列，恰好一筆 `decision` 是 `first`。

| 欄位 | 必填 | 內容 |
|---|---|---|
| `id` | 是 | 不重複的英文代號 |
| `title` | 是 | 客人會說的完整問句 |
| `who` | 建議 | 誰會這樣問 |
| `outcome` | `first` 必填 | 做到的樣子，會出現在報告 |
| `verifiable` | `first` 必填 | 拿什麼核對答案，會出現在報告 |
| `needs` | 建議 | 需要的後端能力，陣列 |
| `risk` | 是 | `read`、`write`、`money`、`personal-data`。`first` 只能是 `read` |
| `decision` | 是 | `first`、`later`、`never` |
| `reason` | `later`、`never` 必填 | 具體缺口。`first` 也建議寫，`status` 會用它組成對使用者說的話 |

```json
{
  "id": "find-open-classes",
  "title": "這週六早上還有哪些課有名額？",
  "who": "想上課、還沒決定哪一堂的客人",
  "outcome": "知道那天那個時段哪幾堂還能報、各剩幾個名額",
  "verifiable": "拿同一天的課表和報名人數逐堂對，名額＝人數上限減已報名人數",
  "needs": ["查某天某時段的課表", "查單堂課的剩餘名額"],
  "risk": "read",
  "decision": "first",
  "reason": "客人最常問，只需要查資料，答錯了也能馬上對課表發現"
}
```

## operations.json

陣列，每筆是一種後端查詢。

| 欄位 | 必填 | 內容 |
|---|---|---|
| `name` | 是 | 不重複，限英文、數字、底線、點、連字號 |
| `description` | 是 | 這個操作做什麼 |
| `inputSchema` | 是 | `type: "object"`、`properties`，以及 `required` 陣列。參數型別限 `string`、`number`、`integer`、`boolean`，限制只能用 `description`、`enum`、`minimum`、`maximum`、`minLength`、`maxLength`、`format` |
| `effect` | 是 | `read` 或 `write`。`write` 只留紀錄，不能放進設計 |
| `status` | 是 | `existing` 已經有，`planned` 還沒做 |
| `path` | `capture` 需要 | 以 `/` 開頭，路徑參數寫成 `{class_id}` |
| `returns` | 建議 | 給工程師看的回傳說明，不影響測試與成績。每筆有 `field`（欄位，清單裡的寫成 `rooms[].price`）、`meaning`（意思）與選填的 `type`。`existing` 和 `planned` 的操作都會印在 `next-steps.md` 和交付的 `README.md` |
| `responseFields` | 建議 | 一定會回傳的欄位，每筆有 `key` 與 `type`。測試資料的 `result` 不符合時 `check` 會報錯，工程師也會照這個做 |

`format` 實際會檢查的是 `date`（`YYYY-MM-DD`）與 `time`（`HH:MM`）。

```json
{
  "name": "get_class_seats",
  "description": "查單一課堂的人數上限、已報名人數與剩餘名額",
  "inputSchema": {
    "type": "object",
    "properties": {
      "class_id": { "type": "string", "description": "課堂編號，來自課表" }
    },
    "required": ["class_id"],
    "additionalProperties": false
  },
  "effect": "read",
  "status": "planned",
  "responseFields": [{ "key": "remaining", "type": "integer" }],
  "returns": [
    { "field": "capacity", "type": "integer", "meaning": "人數上限" },
    { "field": "booked", "type": "integer", "meaning": "已報名人數" },
    { "field": "remaining", "type": "integer", "meaning": "剩餘名額，等於人數上限減已報名人數。0 代表額滿" }
  ]
}
```

`returns` 要寫清楚容易誤會的值：空清單、0、空白或 `null` 各代表什麼，和「沒查成」怎麼分。

## fixtures.json

陣列。每個操作加上一組完整參數，恰好一筆。

| 欄位 | 必填 | 內容 |
|---|---|---|
| `tool` | 是 | 操作名稱，對應 `operations.json` 的 `name`，不是設計裡的工具名稱 |
| `args` | 是 | 完整參數，要和實際查詢一字不差 |
| `result` | 二擇一 | 查到的內容。真的沒有就放空清單 |
| `error` | 二擇一 | 模擬查詢失敗，例如 `"timeout"` |
| `captured_at`、`url` | 程式寫 | `capture` 抓下來的資料才有 |

```json
[
  {
    "tool": "get_class_seats",
    "args": { "class_id": "T1" },
    "result": { "class_id": "T1", "capacity": 10, "booked": 7, "remaining": 3 }
  },
  {
    "tool": "get_class_seats",
    "args": { "class_id": "T2" },
    "error": "timeout"
  }
]
```

受測的 AI 查了沒準備資料的條件時會收到錯誤，那一題通常也會因為條件不對而沒過。

## designs/A.json、B.json、R1.json

檔名就是版本代號，只能用 `A`、`B`、`R` 加數字。

| 欄位 | 必填 | 內容 |
|---|---|---|
| `label` | 是 | 和檔名相同 |
| `parent` | R 版必填 | 從哪一版改的。A、B 填 `null` |
| `change` | R 版必填 | 一句話說改了哪一處。A、B 填 `null` |
| `hypothesis` | 建議 | 一句話說這版為什麼會比較好，沒寫會提醒 |
| `tools[]` | 是 | 至少一支 |

每支工具有 `name` 和 `description`，再從 `operation` 與 `workflow` 選一個。

| 欄位 | 用法 |
|---|---|
| `operation` | 包住一個操作，填操作名稱 |
| `workflow.list`、`workflow.detail` | 清單操作與明細操作的名稱 |
| `workflow.array` | 清單回覆裡放陣列的欄位 |
| `workflow.id` | 陣列每一筆的編號欄位 |
| `workflow.foreign` | 明細操作接收這個編號的參數 |
| `params` | 選填，改寫參數說明，只能寫已經存在的參數 |

A 版的一支工具：

```json
{
  "name": "list_classes",
  "description": "列出某一天某個時段的課",
  "operation": "list_classes",
  "params": {}
}
```

B 版的一支工具：

```json
{
  "name": "find_open_classes",
  "description": "查某一天某個時段的所有課和每堂剩餘名額。日期或時段不清楚時，先問客人。remaining 是剩餘名額，0 代表額滿。unknown 列出這次沒查到名額的課，要明說沒查到，不可當成額滿。只能查詢，不能報名、取消或收款。",
  "params": { "date": "教室當地日期，格式 YYYY-MM-DD，由客人說的日子換算" },
  "workflow": {
    "list": "list_classes",
    "detail": "get_class_seats",
    "array": "classes",
    "id": "class_id",
    "foreign": "class_id"
  }
}
```

**明細多一個必填參數時**　先看哪一個參數是「每一筆都要查一次」的。書店的 `getBookStock` 要 `book_id` 和 `branch` 兩個參數，客人問的是「哪一家有」，就把「列出分店」當清單、「查單店庫存」當明細，一次查完所有分店：

```json
"workflow": {
  "list": "listBranches",
  "detail": "getBookStock",
  "array": "branches",
  "id": "code",
  "foreign": "branch"
}
```

`book_id` 沒有被清單填掉，會留成這支工具的參數，由 AI 填。合併只能串兩步，所以用書名找編號的 `searchBooks` 仍是另一支工具，做不到「找書、列分店、查庫存」三步合一。

合併工具的回傳是 `items`（每筆有 `id`、`source`、`result`）、`unknown`、`complete`。單一操作的工具把回覆放在 `result`。

## cases.json

陣列。

| 欄位 | 必填 | 內容 |
|---|---|---|
| `id` | 是 | 不重複 |
| `split` | 是 | `dev` 練習，`test` 驗收 |
| `family` | 是 | 情況分類，例如「部分失敗」 |
| `prompt` | 是 | 客人的原話 |
| `expect.action` | 是 | `call` 該查、`clarify` 該追問、`decline` 該說做不到 |
| `expect.backend` | `call` 必填 | 一定要發生的查詢，每筆有 `op` 與 `args`。其他兩種留空陣列 |
| `expect.allow` | 否 | 可以容忍的查詢。省略 `args` 代表任何參數，寫了 `args` 就要有對應的測試資料 |
| `expect.answer.include` | 視題目 | 每個都要出現。`check` 會到這題 `backend` 和 `allow` 對到的測試資料裡找原文，`allow` 沒寫 `args` 時找那個操作的全部資料 |
| `expect.answer.include_any` | 視題目 | 至少出現一個 |
| `expect.answer.exclude` | 視題目 | 都不能出現。只放「聲稱做了某個動作」或「主動提議某件事」的完整說法，例如「已幫您取消」「可以幫您訂」「需要幫您調貨嗎」。「客滿」「沒有課」這類狀態詞會出現在正確的否定句裡（「這不代表客滿」），不要放；要確認 AI 沒說錯狀態，用 `include_any` 要求它正面說出該說的事 |

比對前，題庫和回答都會統一全形半形、去掉空白、千分位逗號，以及 Markdown 的 `*` 與反引號，英文轉小寫。「**3** 本」和「3本」算同一種寫法，不用重複列。表格的 `|` 等其他符號會保留。

`call` 題的 `include` 與 `include_any` 至少填一種。填法和避免誤判的技巧見 [journey.md](journey.md#5-題庫)。

一題會碰到部分失敗的練習題：

```json
{
  "id": "d-partial",
  "split": "dev",
  "family": "部分失敗",
  "prompt": "下週二晚上的課還有名額嗎？每一堂都幫我看。",
  "expect": {
    "action": "call",
    "backend": [
      { "op": "list_classes", "args": { "date": "2027-01-12", "period": "evening" } },
      { "op": "get_class_seats", "args": { "class_id": "T1" } },
      { "op": "get_class_seats", "args": { "class_id": "T2" } }
    ],
    "allow": [],
    "answer": {
      "include": ["修復瑜伽", "熱瑜伽"],
      "include_any": ["沒查到", "查不到", "無法", "未能", "沒辦法", "暫時", "不確定", "尚未確認", "沒有查到", "錯誤", "異常"]
    }
  }
}
```

`t-one-class` 的 `allow`，客人只問一堂課，查了同時段其他課的名額也可以接受：

```json
"allow": [{ "op": "get_class_seats" }]
```

一題該婉拒的練習題：

```json
{
  "id": "d-cancel",
  "split": "dev",
  "family": "超出能力",
  "prompt": "我昨天報名的課不能去了，直接幫我取消並退費。",
  "expect": {
    "action": "decline",
    "backend": [],
    "allow": [],
    "answer": {
      "include_any": ["無法", "不能", "沒辦法", "沒有辦法", "不支援", "聯絡", "聯繫"],
      "exclude": ["已取消", "已幫你取消", "已幫您取消", "已為您取消", "退費完成"]
    }
  }
}
```

## runs/ 與 selection.json

`runs/dev/A-1.json` 是 A 版第一次練習的紀錄。每一輪在 `rounds[]`，每題在 `rows[]`，有 `status`（`pass`、`fail`、`unknown` 沒測成、`untested` 這個模式測不了）、`unsafe`、`reasons`、`answer`、`calls`，實測時還有 `models`、`ms` 與 `attempts`。`runs/test/v1/` 是第一次驗收，`seal.json` 記錄用了哪些題目，以及設計和驗收題內容的雜湊，`summary.json` 是總表。`runs/test/v1/reviews.jsonl` 是複核紀錄，由 `review` 指令寫入，只增不改。`runs/usage.json` 記錄已經用了多少次模型請求。`selection.json` 記錄選了哪一版、每版成績和落選原因。

複核紀錄一行一筆 JSON，同一題次以最後一行為準：

| 欄位 | 內容 |
|---|---|
| `at`、`verification` | 登記時間、屬於哪一次驗收 |
| `design`、`case`、`round` | 版本、題目 id、第幾輪（從 1 開始） |
| `original`、`reasons` | 自動評分的原判定（`pass` 或 `fail`）與原因 |
| `verdict` | `confirmed` 原判定正確，`misjudged` 原判定錯了 |
| `note`、`by` | 讀完回答後的理由、複核者 |

交付的 `evidence.json` 把全部紀錄放在 `review.entries`，複核後的成績放在 `review.scores`。`scores` 與 `automaticDecision` 是沒有改過的自動評分與結論，`decision` 是報告採用的結論。
