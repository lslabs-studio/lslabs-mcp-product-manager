(() => {
  'use strict';

  const words = {
    title: ['tso-lint · MCP query playground', 'tso-lint · MCP 提問測試台'],
    app: ['MCP playground', 'MCP 測試台'],
    local: ['Local only', '只在本機執行'],
    skip: ['Skip to queries', '跳到提問清單'],
    locale: ['切換至繁體中文', 'Switch to English'],
    import: ['Import JSON', '匯入 JSON'],
    example: ['Example', '範例'],
    custom: ['Your data', '自訂資料'],
    shared: ['Shared replay · terms replaced', '分享重播 · 詞彙已代換'],
    modified: ['Edited example', '已修改範例'],
    model: ['Tool search simulation', '模擬工具搜尋'],
    share: ['Export results', '匯出結果'],
    shortExport: ['Export', '匯出'],
    tool: ['Tool diff', '工具差異'],
    pick: ['Choose a tool', '選擇工具'],
    removed: ['Removed', '已移除'],
    added: ['Added', '已新增'],
    changed: ['Changed', '已修改'],
    absent: ['Tool absent in this version', '此版本沒有這項工具'],
    empty: ['No description', '尚無說明'],
    description: ['Proposed description', '新版工具說明'],
    before: ['Before', '原版'],
    after: ['After', '新版'],
    reset: ['Reset example', '還原範例'],
    edit: ['Edit description', '編輯說明'],
    shortEdit: ['Edit', '編輯'],
    shortReset: ['Reset', '還原'],
    compare: ['Compare', '比較'],
    cancel: ['Cancel', '取消'],
    pending: ['Results show the last comparison.', '下方顯示上次比較的結果。'],
    try: ['Try both descriptions together', '試著合併兩版說明'],
    results: ['Query comparison', '提問比較'],
    queries: ['Queries', '提問'],
    add: ['Add query', '新增提問'],
    first: [
      'Both versions start with this list. Edit a tool description after your first comparison.',
      '兩版先使用同一份清單。完成第一次比較後，編輯工具說明，看看結果怎麼變。'
    ],
    another: [
      'Test the same request against both versions. Choose “No tool” for a negative control.',
      '用同一個問句測試兩版。若預期沒有工具入圍，請選「無」。'
    ],
    ask: ['What would a user ask?', '使用者會怎麼問？'],
    wanted: ['Which tool should appear?', '哪個工具應該入圍？'],
    namesTool: ['The query names the tool directly.', '提問中明確寫出工具名稱。'],
    enterQuery: ['Enter a query first.', '請先輸入提問。'],
    noTarget: ['No tool', '無'],
    provideList: [
      'Supply a tools/list result or an array of 1–500 named tools.',
      '請提供 tools/list 的結果，或含 1–500 個具名工具的陣列。'
    ],
    query: ['Query', '提問內容'],
    group: ['Query type', '提問類型'],
    direct: ['Direct', '直接提問'],
    indirect: ['Indirect', '間接提問'],
    negative: ['Negative', '排除題'],
    filter: ['Filter queries', '篩選提問'],
    size: ['Shortlist size', '候選名額'],
    change: ['Change', '變化'],
    all: ['All queries', '所有提問'],
    losses: ['Regressions', '退步'],
    gains: ['Gains', '改善'],
    regression: ['Regression', '退步'],
    gain: ['Gain', '改善'],
    uncertain: ['Uncertain', '未定'],
    unchanged: ['Unchanged', '不變'],
    same: ['Unchanged', '不變'],
    noRows: ['No queries match this filter.', '沒有符合篩選條件的提問。'],
    showAll: ['Show all queries', '顯示所有提問'],
    pass: ['Pass', '通過'],
    fail: ['Fail', '失敗'],
    unknown: ['Unknown', '未知'],
    details: ['Match details', '比對依據'],
    expected: ['Expected', '預期入圍'],
    none: ['No tool', '不應有工具入圍'],
    toolRank: ['Tool rank', '工具排名'],
    lexemes: ['Matched terms', '符合的字詞'],
    score: ['Score', '分數'],
    noMatch: ['No matching terms', '沒有符合的字詞'],
    noRank: ['No ranked tools', '沒有工具上榜'],
    back: ['Back to queries', '回到提問清單'],
    scope: [
      'Ranks use word overlap. No model runs or tool calls.',
      '按字詞重疊程度模擬排名。未執行模型或呼叫工具。'
    ],
    research: ['How LS-Labs tests tool discovery', 'LS-Labs 如何測試工具能否入圍'],
    close: ['Close', '關閉'],
    loadTitle: ['Compare your tools', '比較你的工具'],
    loadHelp: ['Paste JSON or open files. Everything stays in this tab.', '貼上 JSON 或開啟檔案。所有比較都在目前分頁完成。'],
    full: ['One JSON file', '一份 JSON'],
    split: ['Tools and queries', '工具清單與提問'],
    project: ['tools/list or replay JSON', 'tools/list 或重播檔'],
    quick: [
      'With one tools/list, add a query first. Then edit the description to compare versions.',
      '只有一份 tools/list 也可以。先新增一題，再編輯說明來比較兩版。'
    ],
    file: ['Open file', '開啟檔案'],
    loadProject: ['Open a replay file', '開啟重播檔'],
    loadBefore: ['Open the original tool list', '開啟原版工具清單'],
    loadAfter: ['Open the proposed tool list', '開啟新版工具清單'],
    loadCases: ['Open query cases', '開啟提問清單'],
    beforeList: ['Before · tools/list', '原版 tools/list'],
    afterList: ['After · tools/list', '新版 tools/list'],
    cases: ['Query cases', '提問清單'],
    inputHint: [
      'Keep the same expected tool names for both versions. Set expected to [] for queries that should return no tools. Up to 2 MB in total.',
      '兩版要用同一組預期工具名稱。不該有工具入圍的提問，請將 expected 設為 []。總容量上限 2 MB。'
    ],
    invalid: ['Check the JSON syntax.', '請確認 JSON 語法。'],
    limit: ['Use 2 MB or less in total.', '請將資料總量縮小到 2 MB 以內。'],
    readError: ['Cannot read that file. Paste UTF-8 JSON instead.', '無法讀取檔案，請改貼 UTF-8 編碼的 JSON。'],
    required: ['Include before, after and a cases array in the replay file.', '重播檔須提供 before、after 和 cases 陣列。'],
    observed: ['Recorded trace', '觀測紀錄'],
    traceMode: ['Recorded traces · read-only', '觀測紀錄 · 唯讀'],
    mixedMode: ['Traces and text matches · read-only', '觀測紀錄與詞彙模擬 · 唯讀'],
    traceScope: [
      'Traces reflect the evidence you supplied. Only queries without traces use word overlap. No model ran.',
      '觀測紀錄依匯入的證據判讀，只有未附紀錄的提問用字詞重疊模擬。未執行模型。'
    ],
    versionMatches: ['Same version', '相同版本'],
    searched: ['Search ran', '已搜尋'],
    candidates: ['Candidates', '候選清單'],
    chosen: ['Selected', '選用工具'],
    argumentsMatch: ['Arguments match', '參數符合'],
    yes: ['Yes', '是'],
    no: ['No', '否'],
    noChoice: ['None', '無'],
    unrecorded: ['Not recorded', '未記錄'],
    useExample: ['Load example', '載入範例'],
    pr: ['PR summary', 'PR 摘要'],
    preview: [
      'Review the text before copying. It excludes your tool names and queries.',
      '複製前請先檢查內容。摘要已排除工具名稱和提問原文。'
    ],
    copy: ['Copy summary', '複製摘要'],
    copied: ['Summary copied.', '已複製摘要。'],
    manual: ['Text selected. Use Copy on your device.', '已選取摘要，請使用裝置的複製功能。'],
    private: ['Private replay', '私人重播檔'],
    redactTitle: ['Redacted replay', '去識別重播檔'],
    redactHint: [
      'Codes replace names and words. Frequencies and word relationships remain visible. Review the file before sharing.',
      '工具名稱與字詞已換成代碼。出現次數與詞彙關係仍可辨識，分享前請檢查檔案。'
    ],
    redact: ['Save redacted JSON', '下載去識別 JSON'],
    redactFailed: [
      'Could not reproduce this comparison with redacted data. No file was downloaded.',
      '去識別後無法重現相同比較結果，未下載任何檔案。'
    ],
    privateHint: [
      'This file includes the full tool definitions and queries. Keep it private.',
      '這份檔案包含完整的工具定義和提問，請妥善保管。'
    ],
    download: ['Save private JSON', '下載私人 JSON'],
  };

  const get = id => document.getElementById(id);
  const english = () => document.documentElement.lang === 'en';
  const pair = (en, zh) => english() ? en : zh;
  const tr = key => words[key][english() ? 0 : 1];
  const plural = new Intl.PluralRules('en');
  const count = (n, one, many) => n + ' ' + (plural.select(n) === 'one' ? one : many);

  function make(tag, className = '', text = '') {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== '') el.textContent = text;
    return el;
  }

  function redrawLabels() {
    document.title = tr('title');
    document.querySelectorAll('[data-text]').forEach(el => { el.textContent = tr(el.dataset.text); });
    document.querySelectorAll('[data-label]').forEach(el => el.setAttribute('aria-label', tr(el.dataset.label)));
    get('lang').lang = pair('zh-TW', 'en');
    get('lang').textContent = pair('繁中', 'EN');
    get('lang').setAttribute('aria-label', tr('locale'));
    get('method').href = 'https://lslabs.tw/' + pair('en/', '') + 'benchmarks/recall-vs-selection/';
  }

  globalThis.tsoUI = {get, make, pair, tr, count, redrawLabels};
})();
