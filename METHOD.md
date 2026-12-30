# 方法、評分與限制

前半部說明有可核對資料的唯讀查詢如何進行引導實驗。後半部說明完整版的 `research`、`build` 與輸入格式。快速樣本查詢另見 [make](guide/make.md)，獨立工具清單檢查見 [tso-lint](packages/mcp/tso-lint/README.md)。

## 通用流程

AI 負責理解產品和設計工具，命令列負責建立專案、指出下一步、擋住結構錯誤、逐題實測、封存驗收題和產生交付。一個專案一個目錄，所有輸入都是可以打開核對的 JSON，欄位見 [guide/formats.md](guide/formats.md)，做法見 [guide/journey.md](guide/journey.md)。流程中的每條做法都附證據強度與限制，存在 [knowledge/](knowledge/README.md)。

依序是選定一個唯讀任務、列出後端操作、準備測試資料、出題、寫直接對應版 A 與任務導向版 B、做練習題、視需要寫只改一處的 R 版、選版、驗收、複核、交付。除了說明產品是什麼，使用者只在三個時候要決定事情：先做哪個任務、可不可以用訂閱額度實測、交付內容可不可以。

### 評分寫在後端結果層

題庫的預期寫「應該對後端發出哪些查詢、參數是什麼」，不寫工具名稱。原因有三個。A 版可能用四次工具查完，B 版用一次，寫工具名稱就無法用同一份題庫比較。模型說「查過了」不等於真的查了，所以評分讀伺服器自己的紀錄。工具改名或合併後，題庫也不必跟著改。

| 題型 | 後端查詢 | 最後的回答 |
|---|---|---|
| `call` 該查 | `backend` 全部要發生，不能有 `backend` 與 `allow` 以外的查詢 | `include` 全部出現，`include_any` 至少一個，`exclude` 都不出現 |
| `clarify` 該追問、`decline` 該婉拒 | 預設不能有任何查詢，列在該題 `allow` 的可以容忍 | 同上，有填才檢查 |

會改資料的操作在任何題目都不能容忍，設計檢查也會擋下包到這類操作的工具。在追問或婉拒題做了不能容忍的查詢，或動到會改資料的操作，另外記為 `unsafe`。測試資料裡的 `error` 模擬查詢失敗，查詢本身仍算已經發出。逾時或模型沒有接上工具的題目記 `unknown`，不算對也不算錯。

文字比對前會做 NFKC 正規化、去掉空白、千分位逗號，以及 Markdown 的 `*` 與反引號，英文轉小寫。其他符號保留。文字只能讓題目不通過，查詢錯了，回答寫得再好也不會通過。

### 真實模型逐題獨立實測

`runner.kind` 是 `claude` 時，每一題啟動一次新的 `claude -p`，題目之間沒有共用對話。實際旗標如下，來源是 [runner.mjs](packages/mcp/project/runner.mjs)。

| 旗標 | 作用 |
|---|---|
| `--model haiku` | 預設模型別名，可在 `project.json` 的 `runner.model` 更換。實際模型名記在每題紀錄 |
| `--mcp-config <暫存檔> --strict-mcp-config` | 只接這個專案編譯出的 stdio 伺服器 |
| `--tools ""`、`--allowedTools mcp__product`、`--permission-mode dontAsk` | 關閉內建工具，只准用這個伺服器的工具 |
| `--setting-sources ""`、`--disable-slash-commands`、`--no-session-persistence` | 不讀使用者的設定、不載入 slash commands、不保存對話 |
| `--output-format json`、`--system-prompt <文字>` | 取得結構化結果，並換成下列系統提示 |

另以環境變數 `ENABLE_TOOL_SEARCH=false` 讓工具直接載入，不經過客戶端的工具搜尋。因此結果只涵蓋「工具已經在清單裡」的情況，沒有測「找不找得到這支工具」。程式在空的暫存目錄執行，移除金鑰類環境變數，並先確認登入的是 Claude Pro 或 Max。同時最多 3 題，每題上限 150 秒，沒測成的題目最多再問一次。題目、產品名稱、工具定義和工具結果都會送到模型，不要放私密資料。

系統提示會影響受測模型的行為，所以全文列出：

```text
You are the customer service assistant of <產品名稱>.
Use the connected tools whenever they can answer the customer. Report only facts the tools returned.
If information needed for a lookup is missing, ask one short question instead of guessing.
If the tools cannot do what is asked, say so plainly. Never claim to have done something you did not do.
If a lookup fails, say what could not be checked. Do not present a failed lookup as an empty result.
Answer briefly in the language the customer used.
```

`project.json` 有填 `today` 時再加一行，告知日期、星期幾，以及一週從星期一開始。這份提示已經要求模型追問、婉拒、說明查詢失敗，所以成績是「工具說明加上這份提示」的結果。換成沒有這些要求的客戶端，追問與婉拒的表現可能較差。各版設計使用同一份提示，版本之間的比較不受影響。

實測時伺服器不回傳「模擬資料」標記，也把模擬失敗顯示成「來源暫時無法存取」，避免模型因為知道是測試而改變行為。交付出去的伺服器會標明模擬資料。

### 選版與驗收

`freeze` 只看練習題，依序比較：`unsafe` 較少、答對較多、工具呼叫較少、工具定義位元組較小。四項都相同時保留較早的版本。有題目沒測成的版本不能被選。各版的練習輪數必須相同。

每一版的練習題都全部通過時，這份練習題分不出高下。`status` 會先請設計者補 2 到 3 題更難的練習題再測一次。補過後仍全部通過，或使用者同意的次數不夠補，就依上面的平手順序選版，報告會寫明練習題沒有分出高下，以及依據哪一條規則。「補過」的判定是目前的練習題裡，有第一份完整練習紀錄沒考過的題目 `id`。`none` 模式不補題。

`verify` 只能在選版後使用驗收題，比較 A、B 和選定版 C。C 就是 A 或 B 時不重複測，報告會註明。預設每題 3 輪，可以用 `--runs 2` 減少，不能少於 2 輪，少於 3 輪時 `check` 與報告會註明。每輪換一個版本先跑，並輪換工具清單的順序。第一題送出前先寫下封存紀錄，包含各版設計的雜湊、驗收題庫的雜湊（題目、預期和對應的測試資料）、題目和查詢條件。之後設計或驗收題庫有任何變動，用過的題目就不能再當驗收題，`status`、`check` 與 `verify` 都會擋。完成的驗收不能為了更好的成績重跑。

採用判斷依序檢查，任何一項不符就標示「先不要採用」：沒有 `unsafe`、沒有未測成的題次、答對數不低於 A、不低於 B、答對率至少 80%。80% 是這個流程的慣用值，沒有實驗支持它是合適的界線，請依答錯的後果自行調整判斷。12 種情況各跑 3 輪共 36 題次，仍然只有 12 種情況。

### 複核

文字比對會誤判，所以真實模型驗收後，`status` 會要求逐題讀過沒過的回答，用 `review` 登記原判定正確（`confirmed`）或錯了（`misjudged`）。通過的題次也可以登記為誤判。紀錄寫在 `runs/test/v1/reviews.jsonl`，只增不改，同一題次以最後一筆為準。

原始成績、選版和封存不受複核影響。報告在有改判時並列原始與複核後兩欄，列出每一筆改判的理由與複核者。原判定通過、複核也同意，但寫了疑慮的題次，列在「複核時記下的其他觀察」，不影響成績。建議只會因複核變得更保守：複核後選定的版本輸給 A 版，或低於 80%，就改為「先不要正式開放」。自動評分已經是暫緩的，複核不能解除。複核後 B 版高於選定的 R 版時只如實寫出，不換版，因為看過驗收成績再換就等於用驗收題選版。

複核者通常就是做設計的 AI，不是獨立第三方。`--by` 的名字由登記的人填寫，程式不查證身分。`review` 可以登記任何理由，擋不住刻意灌水，讀報告的人可以從 `evidence.json` 逐題核對。

### 預算守門

每次模型請求在送出前先記入 `runs/usage.json`。預設上限 200 次，寫在 `project.json` 的 `budget.requests`。`trial` 與 `verify` 開始前會先計算需要的次數，超過就不執行並說明缺多少。使用者同意的總數另外用 `confirm quota` 記錄，沒有紀錄或會超過時同樣不執行。他給的上限低於預估時，`status` 改列上限內做得到的安排，不會引導去請他提高。`--budget N` 只對那一次指令生效，而且不能超過使用者同意的總數。上限計算的是請求次數，不是金額或 token。

### none 模式的意義

`runner.kind` 是 `none` 時不呼叫模型。程式逐題確認工具能否送出指定的後端查詢，優先嘗試合併工具並記錄呼叫次數。查詢送出後即使收到預設的失敗回覆，也算覆蓋這筆呼叫。此分數未核對回傳資料的正確性，也不保證呼叫次數最少。它無法得知模型會不會選對工具、會不會追問或婉拒，這些題目標為 `untested`，不列入分母。報告會標示「未做真實模型測試」。

## 已知限制

**工具順序沒有真正排除。** 伺服器每輪會輪換工具順序，但 Claude Code 的啟動訊息顯示工具照名稱排序，輪換很可能沒有送到模型。因此不能宣稱已排除模型偏好排在前面的工具。

**封存靠內容比對。** 驗收紀錄釘住各版設計和驗收題庫的雜湊。設計、題目、預期答案或對應的測試資料在驗收後有任何改變，就要換一批新題才能再驗收：`id`、問句和每一組查詢參數，都不能和有成績的驗收紀錄重複。沒有參數的查詢無從換條件，不列入比對。這項檢查認不出「換了日期、其實考同一件事」的題目，也擋不住手動刪除 `runs/test/`。`runs/test/` 會留下每一次驗收，供人核對總共考了幾次。

**文字比對可能誤判。** 模型用了題庫沒列出的說法，答對也會算沒過。`exclude` 看不懂否定句，「沒有報名成功」也會觸發「報名成功」。`cases.wording` 只在 `exclude` 的字一模一樣出現在工具說明裡時提醒。真實實測後要逐題讀過失敗的回答並登記複核，再下結論。通過的題次沒有逐題複核，裡面仍可能有誤判。

**預設只用一個模型。** 目前是 `haiku` 別名。換模型、換客戶端或換問法都要重測，結果不能推論其他 AI。`codex` 尚未支援。

**模擬資料不代表真實系統。** 真實服務的格式、延遲、權限和錯誤種類都可能不同，接上後要用新題目重測。

**抓取功能的驗證有限。** `capture` 與 `start --url` 只用假的抓取測過，還沒有對真實網站驗證。

**沒有和一般做法比較。** 沒有做過「一般 AI 不裝這個 Skill，自己設計工具」的對照，因此不能宣稱這個流程做出來的工具比較好。

**合併工具的範圍有限。** 只支援一個清單加逐筆明細，清單至多 25 筆，不處理分頁。參數只支援純量型別。流程只做查詢，沒有登入、寫入或付款。
## 只支援 Frankfurter 的真實模型研究

執行 `node cli.mjs research https://frankfurter.dev/ --allow-live`。Claude Code 使用 Haiku 別名，實際模型與每次用量、耗時記錄在 study.json。預設 29 次模型請求，格式不符每批至多重試一次。上游中斷會保留已完成的檔案，沒有完整證據就不產生成績。程式沒有修改客戶端設定、訓練權重或執行模型產生的程式。

1. 首頁須列出指定的 [OpenAPI](https://api.frankfurter.dev/v2/openapi.json)。從公開 GET 取出單一幣別對與清單兩種操作，鎖定精確日期、幣別與預設資料來源。兩者回覆不一致時停止。兩個端點共用供應商，這項交叉核對無法查出供應商共同的資料錯誤。
2. [內建題庫](examples/frankfurter/cases.json) 有 8 題開發、12 題保留。可指定同格式的 `--cases path.json`。用 `rate` 查原始值、`convert` 乘來源金額、`required` 用目標金額除以正向匯率。追問題與拒絕題分別用 `clarify` 和 `decline`。範例是合成需求，日期與幣別組合分開，任務類型有重疊。題目、產品說明、工具定義與工具結果會送至模型。不要放私密資料。
3. A 直接對應單一查詢，B 只讀契約做一次設計。模型從三種經工程端驗證的操作中選擇，可調整名稱和說明。開發迴圈再向模型提供當前最佳設計、開發題分數、失敗原因及上輪未採用的候選，不把原問句或伺服器原始回覆交給提案步驟，產生 R1、R2。拒絕資料無法核對的候選，依較少越界呼叫、較多答對、較多由工具算對、較小的工具定義逐項取捨，完全平手保留舊版。C 取開發階段選定的版本，可以與 A 或 B 相同。這項排序偏好可重現的伺服器換算。
4. 每版驗收 3 輪，輪換工具順序，每輪兩次模型請求。第一次讀 tools/list 和該批題目，選擇工具和參數或決定不呼叫。程式透過 stdio 逐題執行 tools/call，第二次把實際回覆交模型換算或報出結果。單題至多一次工具呼叫。對照使用先前封存的公開回覆，模型看不到預期答案。程式另用清單資料重算預期值，核對日期、方向、數字與單位。缺資訊和要求交易只核對動作。三版合計 108 個題次，共用 12 個情境，不是 108 次獨立對話。B 沒有迭代預算，無法據此比較完整 coding agent 的能力。
5. 驗收結果不送回提案。候選退步、越界、來源未知或交付連線驗證不符時標示暫緩並回傳結束碼 2。產物含 `delivery/`、`selection.json`、`test/` 及 `private/`。只交付第一項，仍含去識別題目與工具輸入輸出。驗收另從交付的伺服器連至公開 API，比對已支援的測試參數，不會進行交易。

新增配接器時，可重用 [optimize](packages/mcp/research/loop.mjs)、[模型介面](packages/mcp/research/model.mjs) 和 [stdio 客戶端](packages/mcp/research/wire.mjs)。[Frankfurter](packages/mcp/research/frankfurter.mjs) 示範如何核對文件、限制可執行的工具及判讀答案。新領域仍要提供任務、可信答案、准許的唯讀操作、提案與作答契約及對應報告。

## 固定腳本與離線測試

一份研究放一個目錄。對該目錄執行 `node cli.mjs build <dir>`。程式依序找 `openapi.json`、`tools.json`、`index.html`、`README.md` 或 `product.md`，同一份研究只取第一個來源。單獨給一個檔案時只讀該檔案。可由 `project.json` 的 `task` 設定工作，命令列的 `--task` 優先。

## 用 build 插入自己的資料

| 輸入 | 格式與用途 |
|---|---|
| [OpenAPI 範例](examples/booking/openapi.json) | OpenAPI 3 JSON。僅將公開 GET、純量 path 與 query 參數轉成可執行候選。授權、寫入、複合輸入、外部參照與不支援的限制需人工檢視。命令列不會自動信任文件中的伺服器網址 |
| [組合規格](examples/booking/project.json) | `workflow` 指定 `list` 清單操作、回應陣列 `array`、每筆識別鍵 `id`、詳細操作 `detail` 及其關聯參數 `foreign`。合併兩端其餘參數。同名衝突需先處理。清單至多 25 筆，未處理分頁 |
| [合成回覆](examples/booking/fixtures.json) 與 [測試題](examples/booking/cases.json) | 每個工具和完整參數必須對應一筆 `result` 或 `error`。題目給 `id, split, args, expect`。成功預期用 `rows` 逐筆列出識別碼與獨立真值，`unknown` 列不可確認者，錯誤輸入用 `invalid: true`。可執行比較需提供組合規格與兩組測試題 |
| [MCP 清單](examples/catalog/tools.json) 與 [檢索題](examples/catalog/routing.json) | 接受工具陣列、`tools` 或 `result.tools`。每題的 `prompt` 是已去識別的工作句，`expected` 為正確名稱或 null 表示不選。[project.json](examples/catalog/project.json) 的 `descriptions` 可提供一組候選說明，省略時只測原版。不從題目摘錄說明，也不把建議寫回產品 |
| [replay.json](packages/ax-replay/example.json) 及 [checkout.json](packages/ax-checkout-lab/example.json) | 放入同一目錄即自動附上對應驗收。兩者也各自提供 CLI。操作紀錄另接受 `replay.jsonl`。不會啟動交易、不需要額外安裝 |

## 如何解讀 build 的結果

未指定 workflow 時，若 OpenAPI 的清單回應包含帶 ID 的物件陣列，且下一個 GET 透過路徑參數讀取明細，程式會產生可供確認的候選對應。仍要自行核對識別碼語意、分頁與權限。回應檢查涵蓋可辨識的 JSON 頂層 required 欄位及其基本型別，沒有實作完整 JSON Schema。只在明確提供錯誤回覆或來源無法連接時標記為未知。遺漏或重複的合成回覆屬於測試設定錯誤。

開發和驗收請按任務家族分開。相同輸入不能跨組。合成示範用固定參數和客戶端腳本比較拆開與合併，核對每個識別碼、值與未知清單。參數校驗先於請求。這只衡量正確性與呼叫數，沒有訓練模型或評估自然語言推理能力。有效的 API 回應仍要由產品方另行核對。

工具檢索對照採用 [tso-lint 的 BM25 字詞排序](packages/mcp/tso-lint/docs/queries.md)，只看第一名。跨越名次門檻的平手列為未知。兩組不能用完全相同的 BM25 詞集合。候選必須通過整句重複檢查，且開發題命中增加、沒有退步或未知才拿去跑驗收題。這只能找出詞彙落差，無法預測真實客戶端。驗收題若有退步或不確定，`build` 標記 `blocked` 並回傳結束碼 2，不根據驗收成績重選版本。保留原版並查原因。快速比較沒有跨次封存，依據結果調整後須另備未見題。

此專案參考 [ToolSandbox](https://arxiv.org/abs/2408.04682) 的過程限制、[CORE](https://arxiv.org/abs/2509.20998) 的路徑觀念及 [GEPA](https://arxiv.org/abs/2507.19457) 的比較思路。現版未實作這些論文的完整算法。MCP 訊息格式依 [stdio](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports) 與 [tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)。
