# 經驗條目變更紀錄

## 2026-12-26

### 新增

首批 22 條，隨 v0.3.0 加入。之後的新增列在本節最後。

| id | 標題 |
|---|---|
| `asking-is-not-permission` | 第一版只讓 AI 查資料，不讓它動資料 |
| `change-one-thing` | 每次只改一個地方，才知道是什麼有用 |
| `check-the-system-not-the-claim` | 對答案要看系統紀錄，不能只聽 AI 說做好了 |
| `count-situations-not-repeats` | 題目要夠多種，同一題重跑不算新題 |
| `do-not-copy-description-into-tests` | 測試題要用客人的話，不能照抄工具說明 |
| `do-not-promise-ai-will-pick-you` | 不要保證 AI 一定會選你的產品 |
| `keep-a-plain-baseline` | 一定留一個最簡單的版本來比 |
| `keep-tool-text-short` | 說明先講用途，沒有換到成績的字就刪掉 |
| `label-how-you-know` | 報告要寫清楚哪些真的測過、哪些還沒 |
| `let-server-do-fixed-steps` | 算術和固定的查詢步驟交給系統做 |
| `missing-test-data-is-a-setup-error` | 測試資料缺一筆，要當成沒準備好 |
| `rotate-tool-order` | 測試時要輪流調換工具的排列順序 |
| `say-not-found-clearly` | 查不到就明說查不到，輸入不合理就說哪裡不對 |
| `say-what-input-is-needed` | 說明裡直接寫這支工具要哪些資料 |
| `seal-the-final-test` | 最後的考題要封起來，選定版本才能打開 |
| `separate-read-from-write` | 查詢和動手的工具要分開，各自寫明不做什麼 |
| `start-with-one-task` | 先挑一件客人真的會問的事，其他的先放著 |
| `talk-about-consequences-first` | 先講會不會動到客人的東西，再講技術 |
| `test-what-it-should-refuse` | 也要考 AI 該忍住不動手的時候 |
| `unknown-is-not-empty` | 沒查成不等於沒有 |
| `use-customer-words` | 用客人會說的字寫說明，不要寫口號 |
| `writes-need-dedupe-first` | 暫緩的功能要寫清楚缺什麼，寫入類先補防重複 |

第 23 條，來自 v0.3.0 完成後的第一次新手實跑。

| id | 標題 | 原因 |
|---|---|---|
| `read-failed-answers-before-concluding` | 沒過的回答要逐題讀過，再下結論 | 文字比對誤判讓三版同分，讀過回答後才看出差別。同時新增檢查 `cases.wording` 與指令 `review` |

### 修訂

同日由沒參與撰寫的一方對原始檔逐條查核，修訂了 11 條，補正數字的條件與限制。

`asking-is-not-permission`、`check-the-system-not-the-claim`、`do-not-copy-description-into-tests`、`keep-a-plain-baseline`、`keep-tool-text-short`、`label-how-you-know`、`let-server-do-fixed-steps`、`say-what-input-is-needed`、`seal-the-final-test`、`use-customer-words`、`writes-need-dedupe-first`。

`unknown-is-not-empty` 的 `rule` 原本建議用 `exclude` 擋「全部客滿」，和第 23 條的發現相反，改成用 `include_any` 要求正面說出沒查成。數字與證據不變。

第二次新手實跑（有 API 文件的書店）後再修訂 2 條，都只改 `rule`，數字與證據不變。

| id | 改了什麼 | 原因 |
|---|---|---|
| `read-failed-answers-before-concluding` | `exclude` 也可以放「主動提議某件事」的完整說法，這類題目要在看到成績前寫好人工判讀標準 | 書店老闆的條件是「沒貨時不要說可以幫你訂」，原本的規則只涵蓋「聲稱已經做了」 |
| `count-situations-not-repeats` | 練習題全過時補 2 到 3 題更難的再測一次，補過仍全過就依平手規則選版並寫明 | 和 `guide/journey.md` 的「什麼時候停」說法不一致 |
