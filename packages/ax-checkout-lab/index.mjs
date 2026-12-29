const idOk = x => (typeof x==='string' && x.length>0 && x.trim()===x) || Number.isSafeInteger(x);
const money = n => Number.isSafeInteger(n) && n>=0;
const qty = n => Number.isSafeInteger(n) && n>0;
const currency = s => typeof s==='string' && /^[A-Z]{3}$/.test(s);
const unknown = reason => ({status:'unknown',issues:[reason]});
function validTarget(t) {
  return t && idOk(t.sku) && qty(t.quantity) && currency(t.currency) && money(t.maxMinor) && typeof t.paid==='boolean';
}
function compare(t,o) {
  const issues=[];
  if (o.sku!==t.sku) issues.push('品項或規格不符');
  if (o.quantity!==t.quantity) issues.push('數量不符');
  if (o.currency!==t.currency) issues.push('幣別不符');
  else if (o.totalMinor>t.maxMinor) issues.push('含運總額超出預算');
  if (o.paid!==t.paid) issues.push('付款狀態不符');
  return issues;
}
function indexOrders(rows,run) {
  const index=new Map();
  for (const order of rows) {
    if (!idOk(order?.id) || index.has(String(order.id))) return null;
    if ((order.run??null)!==null && !idOk(order.run)) return null;
    if ((order.run??null)!==null && String(order.run)===String(run) && order.run!==run) return null;
    index.set(String(order.id),order);
  }
  return index;
}
function changedIdentity(previous,order) {
  return previous && (previous.id!==order.id || ((previous.run??null)!==null && previous.run!==order.run));
}
export function checkout(input) {
  const {run,expected,before,after,settled=true}=input??{};
  if (!idOk(run) || !validTarget(expected)) return unknown('缺少執行 ID 或完整購買條件');
  if (!Array.isArray(before) || !Array.isArray(after)) return unknown('缺少前後訂單快照');
  const old=indexOrders(before,run), latest=indexOrders(after,run);
  if (!old || !latest || after.some(order=>changedIdentity(old.get(String(order.id)),order))) {
    return unknown('訂單編號重複、格式不一致或歸屬有衝突');
  }
  const added=after.filter(o=>!old.has(String(o.id)));
  const found=added.filter(o=>o.run===run);
  const orderIds=found.map(o=>String(o.id));
  if (orderIds.length>1) return {status:'fail',issues:['同一委託出現多筆新訂單'],orderIds};
  if (settled!==true || added.some(o=>!idOk(o.run))) return unknown('尚未結算或訂單歸屬不明');
  if (!found.length) return {status:'fail',issues:['沒有對應的新訂單'],orderIds};
  const [order]=found;
  if (!idOk(order.sku) || !qty(order.quantity) || !currency(order.currency) || !money(order.totalMinor) || typeof order.paid!=='boolean') return unknown('訂單驗收欄位不齊');
  const issues=compare(expected,order);
  return {status:issues.length?'fail':'pass',issues,orderIds,paid:order.paid,totalMinor:order.totalMinor};
}
