// Local hypotheses, not assertions that a route exists. The skill can replace these
// with verified operations when the owner supplies the service contract.
const string=description=>({type:'string',minLength:1,description});
const query=string('要查詢的關鍵字');
const patterns=[
  {match:/空位|訂位|桌位|餐桌|table availability|reservations?/i,name:'find_available_tables',action:'依區域與用餐條件查空位，不代訂',
    fields:{area:string('地區或分店'),date:{...string('門市當地日期'),format:'date'},time:string('當地時間 HH:mm'),party_size:{type:'integer',minimum:1}},
    facts:['分店識別碼','可訂時段','可容納人數'],missing:'部分分店逾時時，保留尚未確認的分店'},
  {match:/實驗|研究|論文|benchmark|publication|research|studies/i,name:'search_studies',action:'依主題找出相關研究與原始出處',
    fields:{query},facts:['研究名稱','研究範圍','資料日期','原文網址'],missing:'找不到相關題目時，回傳空清單，不自行補研究數字'},
  {match:/查訂單|訂單狀態|訂單進度|order status|order history|track (an )?order/i,name:'get_order_status',action:'在已授權帳戶內讀取單筆訂單狀態',
    fields:{order_id:string('訂單識別碼')},facts:['訂單識別碼','處理進度','更新時間'],missing:'無權限時不得顯示帳戶資料'},
  {match:/庫存|現貨|inventory|stock/i,name:'check_inventory',action:'查指定商品與規格的可用庫存',
    fields:{sku:string('完整品項與規格編號')},facts:['品項','庫存狀態','更新時間'],missing:'狀態不明不得視為缺貨'},
  {match:/商品|產品目錄|catalog|products?/i,name:'search_products',action:'找出符合需求的商品與規格',
    fields:{query},facts:['品項編號','商品名稱','規格','商品網址'],missing:'金額缺少幣別時不可比較價格'},
  {match:/文件|使用說明|幫助|教學|documentation|tutorial|how to|guide/i,name:'search_docs',action:'找出與問題相關的說明段落',
    fields:{query},facts:['標題','適用版本','說明網址'],missing:'文件未明示版本時保留未知'}
];
export function proposals({job,evidence,product,task,fallback}) {
  const explicit=patterns.filter(p=>p.match.test(task));
  const context=[product,...evidence].join(' ');
  const candidates=explicit.length?explicit:patterns.filter(p=>p.match.test(context));
  if (!candidates.length) candidates.push({name:fallback,action:'查詢 '+job,fields:{query},
    facts:['識別碼','名稱','資料來源'],missing:'無法核對時保留未知'});
  return candidates.slice(0,3).map(p=>{
    const proof=p.match?evidence.filter(s=>p.match.test(s)):evidence;
    return {
      name:p.name,description:p.action+'。僅供規劃，需核對 API 與存取權限。',
      evidence:(proof.length?proof:[product]).slice(0,2),
      inputSchema:{type:'object',properties:p.fields,required:Object.keys(p.fields),additionalProperties:false},
      outputSchema:{type:'object',properties:{
        items:{type:'array',description:p.facts.join('、'),items:{type:'object'}},
        unknown:{type:'array',items:{type:'string'},description:p.missing}
      },required:['items','unknown']},
      check:p.missing
    };
  });
}
