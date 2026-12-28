// Says in plain words what the automatic score was, what changed after reading the answers, and who read them.
const scoreOf=({pass,total})=>pass+'/'+total;
const quoted=list=>list.map(text=>'「'+text+'」').join('');
const ended=text=>text.replace(/[。.]+$/,'')+'。';

export function listScores(scores) {
  const labels=Object.keys(scores),shown=new Set(labels.map(label=>scoreOf(scores[label])));
  if(shown.size===1&&labels.length>1) return labels.map(label=>label+' 版').join('、')+'同分，都是 '+[...shown][0];
  return labels.map(label=>label+' 版 '+scoreOf(scores[label])).join('、');
}

// Which kinds of question the two versions differ on, once every answer has been read.
function differences(rows,label,other) {
  const passed=(design,family)=>rows.filter(r=>r.design===design&&r.family===family&&r.reviewed==='pass').length;
  const families=[...new Set(rows.map(r=>r.family))];
  const more=families.filter(f=>passed(label,f)>passed(other,f)),fewer=families.filter(f=>passed(label,f)<passed(other,f));
  if(!more.length&&!fewer.length) return '';
  return label+' 版和 '+other+' 版相比，'+[more.length?'多答對的題型是'+quoted(more):'',fewer.length?'少答對的題型是'+quoted(fewer):''].filter(Boolean).join('，')+'。';
}

function leader(scores,selected) {
  const ahead=Object.keys(scores).filter(label=>scores[label].pass>scores[selected].pass);
  if(!ahead.length) return '';
  return ahead.map(label=>label+' 版複核後比選定的 '+selected+' 版多 '+(scores[label].pass-scores[selected].pass)+' 題次').join('，')+'。';
}

const unread=pending=>pending.length?'還有 '+pending.length+' 題次沒過的回答沒有人讀過，成績裡可能有評分誤判。':'';

function changedLines({summary,decision,assessment}) {
  const {selected,scores}=summary,{rows,scores:after,pending}=assessment,automatic=summary.decision;
  return [
    '依自動評分，'+listScores(scores)+'。'+(automatic.hold?ended(automatic.reason):''),
    '逐題讀過回答後，'+listScores(after)+'。'+differences(rows,selected,selected==='A'?'B':'A'),
    decision.hold&&!automatic.hold?ended(decision.reason):'',
    leader(after,selected)+'選出 '+selected+' 版只看練習題，複核不會改變選版。'+(automatic.hold?'複核也不會解除「先不要採用」，要換一批新題目重考。':''),
    unread(pending)].filter(Boolean);
}

export function conclusionLines({summary,decision,assessment}) {
  const {changed,pending}=assessment;
  if(changed.length) return changedLines({summary,decision,assessment});
  const failed=assessment.rows.some(r=>r.status==='fail');
  const read=summary.kind==='model'&&failed&&!pending.length?'沒過的回答都逐題讀過了，沒有改判。':'';
  return [ended(decision.reason),unread(pending)||read].filter(Boolean);
}

// The program cannot check who somebody is, so it only repeats the name and says what that name is worth.
export function reviewerText({reviewers,changed}) {
  if(!reviewers.length) return '沒有人複核過評分。';
  const role=reviewers.some(by=>by.includes('設計者'))?'設計工具的一方自己參與了複核，不是獨立第三方，所以不算獨立驗收。'
    :'複核者的名字由登記的人填寫，程式沒有查證身分，不能當成獨立第三方的驗收。';
  return '讀回答並登記複核的是：'+reviewers.join('、')+'。改判 '+changed.length+' 題次。'+role;
}

export const verdictText=row=>row.review.verdict==='confirmed'?'原判定正確':'原判定錯了，改算'+(row.reviewed==='pass'?'通過':'沒過');
