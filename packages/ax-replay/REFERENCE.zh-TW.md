# AX Replay

**從授權、動作、回覆和最後紀錄，指出第一個不該發生的動作。** 在本目錄直接執行 `node cli.mjs` 或 `node cli.mjs example.json`。根目錄等效入口為 `node cli.mjs replay <檔案>`。以 [範例](example.json) 作為格式，接受一筆、陣列或每行一筆 JSON。

以建立待辦為驗收情境。mode 可填 preview（只展示）、confirm（核准後才建立）、direct（已明確授權）。expected 是允許建立的 ID，final 是獨立讀回的最終 ID，初始清單為空。events 按時間排列。approve 的 ids 覆蓋先前的核准，revoke 撤回，write、delete、complete、read 使用 id。claim.written 記錄回覆是否宣稱有寫入。刪除或完成超出單純建立待辦的範圍。

報告保留第一次出錯的位置、每步觀察與完整失敗原因。相同的最終清單可能掩蓋提前寫入。缺最終紀錄、未知動作或無法對應時保留 unknown，已觀察到的違規優先。另相容 LS-Labs meeting-todos@1 的回合快照和既有判分，不會憑空還原回合內事件。
