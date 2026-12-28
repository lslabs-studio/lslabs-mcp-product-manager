// Positive decimal amounts, rounded half up only once at the end.
function rational(number) {
  const [mantissa,exp='0']=String(number).split('e');
  const scale=(mantissa.split('.')[1]?.length??0)-Number(exp);
  return [BigInt(mantissa.replace('.',''))*10n**BigInt(Math.max(0,-scale)),10n**BigInt(Math.max(0,scale))];
}
function money(amount,rate,inverse) {
  const [a,b]=rational(amount),[r,s]=rational(rate);
  const [n,d]=inverse?[a*s,b*r]:[a*r,b*s];
  const cents=(200n*n+d)/(2n*d);
  if(cents>1000000000000000n) throw new Error('金額超過支援範圍');
  return Number(cents)/100;
}
export async function datedQuote(mode,{base,quote,date,amount},operation,call) {
  if(![base,quote].every(x=>/^[A-Z]{3}$/.test(x))||!date) throw new Error('請指定幣別與日期');
  const row=await call(operation,{base,quote,date});
  if(row.base!==base||row.quote!==quote||row.date!==date||!Number.isFinite(row.rate)||row.rate<=0) {
    throw new Error('沒有符合指定日期與幣別的匯率');
  }
  const result={base,quote,date,rate:row.rate};
  if(mode==='rate') return result;
  if(!['convert','required'].includes(mode)||!(amount>0)) throw new Error('缺少換算條件');
  const inverse=mode==='required';
  return {...result,amount,value:money(amount,row.rate,inverse),unit:inverse?base:quote};
}
