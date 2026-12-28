// Every structural check, with the plain-language reason shown when no lesson covers it yet.
export const CHECKS={
  'tasks.first-single':{stage:'task',why:'一次只先做好一件客人真的會問的事，才量得出工具有沒有用。',fix:'在 tasks.json 留下恰好一筆 decision 為 first 的任務，並寫清楚 title、outcome 與 verifiable。'},
  'tasks.first-readonly':{stage:'task',why:'第一個開放的功能先只查資料。AI 做錯時不會多收錢、改到訂單或洩漏個資。',fix:'把會改資料、動到錢或個資的任務改成 later，另選一個 risk 為 read 的任務當 first。'},
  'tasks.deferred-reasons':{stage:'task',why:'現在不做的事要寫下原因，老闆和工程師之後才知道缺什麼。',fix:'替每一筆 later 或 never 的任務補上 reason。'},
  'design.baseline-present':{stage:'design',why:'要有一版最直接的做法當對照，才知道重新設計有沒有比較好。',fix:'在 designs/A.json 把每個查詢操作各包成一個工具，不合併、不加巧思。'},
  'design.tool-fields':{stage:'design',why:'AI 只看得到工具的名稱、說明和參數。寫錯或漏寫，工具就接不起來或會被用錯。',fix:'照訊息修正 operations.json 或 designs 裡的那個欄位。'},
  'design.readonly':{stage:'design',why:'現階段交付的工具只能查詢，不能讓 AI 碰到會改資料的功能。',fix:'從設計中拿掉包到 effect 為 write 的工具，改放到 tasks.json 的 later。'},
  'design.one-change':{stage:'design',why:'一次改好幾個地方，成績變了也不知道是哪一個造成的。',fix:'修訂版只動一個地方，填好 parent 與 change。要試別的想法就再開一版。'},
  'design.size':{stage:'design',why:'工具太多或說明太長，AI 每次都要先讀完，容易選錯也比較慢。',fix:'拿掉這個任務用不到的工具，把說明縮到判斷何時該用所需的內容。'},
  'cases.split':{stage:'cases',why:'練習題和驗收題要分開，不然成績好可能只是背過答案。',fix:'每題填好唯一的 id、split、family、prompt 與 expect.action，兩組不要共用題目或查詢條件。'},
  'cases.coverage':{stage:'cases',why:'只考會答的題目，看不出 AI 缺資料時會不會亂猜、做不到時會不會硬做。',fix:'dev 與 test 各放至少一題 call、clarify、decline，test 至少 6 題，建議 12 題以上。'},
  'cases.negative':{stage:'cases',why:'該追問或該拒絕的題目，正確表現就是不要亂查資料，也不要假裝做完了。',fix:'clarify 與 decline 題不要填 backend，先查一下也沒關係的查詢才寫進 allow，並在 answer 補上 exclude 或 include_any。'},
  'cases.partial':{stage:'cases',why:'真實系統一定會有查不到的時候。沒考過這種題，就不知道 AI 會不會把「沒查到」說成「沒有」。',fix:'在 fixtures.json 替其中一個查詢放 error，並在 test 出一題會碰到它的題目，用 include_any 寫出回答要怎麼交代沒查成。'},
  'cases.fixtures':{stage:'cases',why:'每一題要查的資料都要先準備好，才能重複測、每次條件都一樣。',fix:'替題目 backend 的每一筆，以及 allow 裡有寫 args 的每一筆，準備恰好一筆 fixtures。'},
  'cases.truth':{stage:'cases',why:'正確答案要從資料裡核對得到，不能憑感覺，也不能是題目裡已經寫出來的字。',fix:'在 answer 的 include 或 include_any 填上只有查過資料才會知道的事實。'},
  'cases.wording':{stage:'cases',why:'工具說明教 AI 用的字，如果剛好是題目禁止的字，AI 照著說明講對了也會被算錯。',fix:'把這個字從 exclude 拿掉，改用 include_any 要求回答正面說出該說的事。exclude 只放「聲稱做了某個動作」或「主動提議某件事」的完整說法，例如「已幫您取消」「需要幫您調貨嗎」。若說明本來就不該這樣寫，就改說明。'},
  'trial.rotation':{stage:'verify',why:'AI 有時只是習慣選排在前面的工具。換順序再測，才知道是不是真的看懂說明。',fix:'用 verify 的預設輪數重跑，讓每輪的工具順序不同。'},
  'trial.sealed':{stage:'verify',why:'驗收題只能用一次。看過成績再改設計或改答案，同一批題目就不再是沒看過的題目。',fix:'把 cases.json 的 test 題全部換成新的題目，id、問句和查詢條件都不能和用過的重複，再重新驗收。或者把內容改回驗收當時的樣子。'},
  'deliver.labels':{stage:'deliver',why:'哪些是實測、哪些是模擬資料、哪些還沒驗證，要讓看報告的人一眼分得出來。',fix:'把舊的 delivery 資料夾改名，再跑一次 deliver 重新產生。不要手改產出的證據檔。'}
};
