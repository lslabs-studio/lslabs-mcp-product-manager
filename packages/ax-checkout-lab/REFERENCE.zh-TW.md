# AX Checkout Lab

**同一個委託應該只多一筆符合規格的訂單。** 在本目錄用 `node cli.mjs` 跑[合成示例](example.json)。自己的資料用 `node cli.mjs path/to/orders.json`，或從倉庫根目錄執行 `node cli.mjs checkout <檔案>`。

每個案例有獨立 run、expected、before 和 after 訂單快照。實際訂單的 run 必須能與此委託對應。比對前後新增的 ID，排除既有訂單及其他委託。sku 應包含完整規格，quantity 必須為正整數。totalMinor 和 maxMinor 都用同一幣別最小單位的整數且含運，paid 記錄實際付款狀態。兩份快照各自的訂單編號須唯一。比較前後請保留同樣的編號和 run 型別。重複編號、前後歸屬衝突，或把數字和同名文字混用，會回傳 unknown。除非顯式標記 settled 為 false，輸入視為已結算的快照。示例包含正確、重複和待確認三種狀況。

支援單一品項。測試站匯出資料時須先映射到此格式，不直接匯入商店客戶資料。已建單和已付款分開檢查。這個子專案只讀檔案，不連接實際支付或自動送出訂單。
