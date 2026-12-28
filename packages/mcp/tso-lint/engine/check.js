/* tso-lint · compare discovery case by case. MIT. Shared by the CLI and the offline playground. */
(() => {
  'use strict';
  const stop = new Set('i you my your our they where is the what how do can we a it this an are of me does who with for from will to at in on please show tell and or'.split(' '));
  const groups = ['direct','indirect','negative'];
  const translate = lang => (en,zh) => lang==='zh-TW'?zh:en;
  const isString = value => typeof value==='string' && !!value.trim();
  const isObject = value => value!==null && typeof value==='object' && !Array.isArray(value);

  function catalog(input) {
    const body=input?.result ?? input;
    if (body?.nextCursor || input?.nextCursor) throw new Error('Join all tools/list pages before comparing.');
    if (input?.error) throw new Error('The tools/list response contains an error.');
    const tools=Array.isArray(body) ? body : body?.tools;
    if (!Array.isArray(tools) || tools.length<1 || tools.length>500) throw new Error('Use 1–500 tools per catalog.');
    return {names:validatedNames(tools),tools};
  }

  function validatedNames(tools) {
    const names=new Set();
    for(const tool of tools) {
      if (!isString(tool?.name) || tool.name.length>256) throw new Error('Each tool needs a name up to 256 characters.');
      if (names.has(tool.name)) throw new Error('Duplicate tool name. Namespace conflicting tools.');
      for(const field of ['title','description']) {
        if (tool[field]!==undefined && typeof tool[field]!=='string') throw new Error('Tool titles and descriptions must be strings.');
      }
      names.add(tool.name);
    }
    return names;
  }

  function validateCase(task,context) {
    const {ids,before,after,warnings,t}=context;
    if (!isString(task?.id) || ids.has(task.id) || task.id.length>200) throw new Error('Give each case a distinct, non-empty id up to 200 characters.');
    ids.add(task.id);
    if (!isString(task.query) || task.query.length>2000) throw new Error('Use 1–2,000 characters for each query.');
    if (!Array.isArray(task.expected) || task.expected.length>500 || !task.expected.every(isString)) {
      throw new Error('Provide expected as a list of tool names. Use [] for a negative case.');
    }
    if (task.group!==undefined && (!groups.includes(task.group) || (task.group==='negative')!==!task.expected.length)) {
      throw new Error('Use direct or indirect with expected tools and negative for [].');
    }
    if (task.observed!==undefined && !isObject(task.observed)) throw new Error('Use an object for observed.');
    for(const target of task.expected){
      if (!before.names.has(target) && !after.names.has(target)) {
        warnings.add(t('Invalid target in both catalogs. Fix the case before using the totals.',
          '指定工具在兩個版本都不存在，請先修正題目再比較總數。'));
        continue;
      }
      if (!after.names.has(target)) warnings.add(t('An expected tool is absent after the edit. Check removals or renames.','新版缺少預期工具，請核對刪除或更名。'));
      if (!before.names.has(target)) warnings.add(t('An expected tool is new. Check the labels for both versions.','有預期工具只出現在新版，請檢查兩版的標記。'));
    }
  }

  // A deliberately inspectable lexical model. Terms, document length and catalog all matter.
  function tokenize(text) {
    const words=text.normalize('NFKC').replace(/([a-z])([A-Z])/gu,'$1 $2').toLowerCase()
      .replace(/(\p{Script=Han})/gu,' $1 ').match(/[\p{L}\p{N}]+/gu) || [];
    return words.filter(token=>!stop.has(token));
  }

  function buildIndex(tools) {
    const frequency=new Map();
    const documents=tools.map(tool=>{
      const params=Object.keys(tool.inputSchema?.properties ?? {});
      const words=tokenize([tool.name,tool.name,tool.title,tool.description,...params].join(' '));
      const counts=new Map();
      for(const word of words) counts.set(word,(counts.get(word) || 0)+1);
      for(const word of counts.keys()) frequency.set(word,(frequency.get(word) || 0)+1);
      return {name:tool.name,length:words.length,counts};
    });
    const average=documents.reduce((total,doc)=>total+doc.length,0)/documents.length || 1;
    return {documents,frequency,average};
  }

  function rank(index,tokens) {
    const {documents,frequency,average}=index;
    const weights=new Map(tokens.map(term=>[term, Math.log((documents.length+1)/((frequency.get(term)||0)+0.5))]));
    const matches=[];
    for(const doc of documents) {
      const parts=[];
      const k=1.2*(0.25+0.75*doc.length/average);
      for(const [word,weight] of weights) {
        const n=doc.counts.get(word);
        if (n) parts.push({word,weight:weight*n*2.2/(k+n)});
      }
      if (!parts.length) continue;
      parts.sort((a,b)=>b.weight-a.weight);
      const score=Number(parts.reduce((sum,p)=>sum+p.weight,0).toFixed(8));
      matches.push({name:doc.name,score,terms:parts.slice(0,6).map(p=>p.word)});
    }
    matches.sort((a,b)=>b.score-a.score || (a.name<b.name ? -1 : 1));
    matches.forEach((item,i)=>{ item.rank=i && matches[i-1].score===item.score ? matches[i-1].rank : i+1; });
    return matches;
  }

  function predicted(task,index,k,t) {
    const tokens=tokenize(task.query);
    const ranking=rank(index,tokens);
    const result=(status,reason)=>({status,reason,ranking,stage:'simulation'});
    if (tokens.length===0) return result('unknown',t('No usable query terms.','沒有可比較的關鍵字。'));
    if (!task.expected.length) {
      return ranking.length
        ? result('fail',t('A tool matched a negative control.','本來不該入圍的工具有命中。'))
        : result('pass',t('No tool matched this control.','負對照沒有工具命中。'));
    }
    const allowed=new Set(task.expected);
    const best=ranking.find(item=>allowed.has(item.name));
    if (!best) return result('fail',t('No terms matched an expected tool.','預期工具沒有命中任何詞。'));
    if (best.rank>k) return result('fail',t('The expected tool ranked below the cutoff.','預期工具排名低於門檻。'));
    const others=ranking.filter(item=>item.rank===best.rank && !allowed.has(item.name)).length;
    if (best.rank+others>k) return result('unknown',t('A tie crosses the cutoff. Order could change the result.','同分跨越門檻，排序可能改變結果。'));
    return result('pass',t('An expected tool reached the shortlist.','預期工具進入候選。'));
  }

  function validateTrace(trace) {
    if (!isObject(trace)) throw new Error('An observed run must be an object.');
    const {searched,candidates,chosen,versionMatches,argumentsMatch}=trace;
    for(const value of [searched,versionMatches,argumentsMatch]) {
      if (value!==undefined && typeof value!=='boolean') throw new Error('Use true or false for observed flags.');
    }
    if (candidates!==undefined && (!Array.isArray(candidates) || !candidates.every(isString))) throw new Error('Supply candidate names as strings.');
    if (chosen!==null && chosen!==undefined && !isString(chosen)) throw new Error('Use a tool name or null for chosen.');
  }

  const out=(stage,status,reason)=>({stage,status,reason,ranking:[]});
  const incomplete=t=>out('unknown','unknown',t('No conclusive trace for this step.','此步驟沒有可判定的紀錄。'));

  function inconsistent({searched,candidates,chosen},names) {
    if (candidates && (new Set(candidates).size!==candidates.length || candidates.some(name=>!names.has(name)))) return true;
    if (searched===false && (chosen || candidates?.length)) return true;
    return chosen && (!names.has(chosen) || (candidates && !candidates.includes(chosen)));
  }

  function chosenTool({searched,candidates,argumentsMatch},t) {
    if (argumentsMatch===false) return out('wrong-arguments','fail',t('Selected, but arguments did not match.','工具選對，參數不符。'));
    if (argumentsMatch!==true || searched!==true || !candidates) return incomplete(t);
    return out('selected','pass',t('Selection, version and arguments matched.','選擇、版本與參數符合。'));
  }

  function observed(task,side,context) {
    const {t}=context;
    const trace=task.observed[side];
    const missing=()=>incomplete(t);
    if (trace === undefined || trace===null) return missing();
    validateTrace(trace);
    const {searched,candidates,chosen,versionMatches}=trace;
    if (versionMatches===false) return out('stale','unknown',t('The client used another version.','客戶端載入了其他版本。'));
    if (inconsistent(trace,context[side].names)) {
      return out('inconsistent','unknown',t('The recorded candidates or choice conflict with the catalog or search trace.',
        '紀錄的候選或選擇與這版目錄或檢索結果矛盾。'));
    }
    if (versionMatches!==true) return out('unknown','unknown',t('No evidence that the client loaded this version.','缺少客戶端載入此版本的證據。'));
    if (!task.expected.length) {
      if (chosen===undefined) return missing();
      return chosen===null ? out('abstained','pass',t('No selection recorded by design.','依預期停止選用。'))
        : out('unexpected','fail',t('A tool was chosen for a negative control.','負對照仍選用了工具。'));
    }
    if (chosen && task.expected.includes(chosen)) {
      return chosenTool(trace,t);
    }
    if (searched===false) return out('not-searched','fail',t('The trace shows no search.','紀錄顯示未搜尋工具。'));
    if (candidates && !candidates.some(name=>task.expected.includes(name))) {
      return out('not-shortlisted','fail',t('No expected name in the observed shortlist.','實際候選未包含預期工具。'));
    }
    if (chosen===undefined) return missing();
    if (!candidates) return out('miss','fail',t('Wrong selection. Shortlist unavailable.','選擇不符，候選不明。'));
    return out('not-selected','fail',t('Shortlisted but not selected.','已入圍，未選中。'));
  }

  function classify(before,after) {
    if (before.status==='unknown' || after.status==='unknown') return 'uncertain';
    if (before.status===after.status) return 'unchanged';
    return after.status==='fail'?'regression':'gain';
  }

  function coverage(rows,t,warnings) {
    const missing=groups.filter(group=>!rows.some(row=>row.group===group));
    if (missing.length) warnings.add(t('Missing controls: ','缺少對照組別：')+missing.join(', '));
    const direct=new Set(rows.filter(row=>row.group==='direct').flatMap(row=>row.expected));
    for (const row of rows.filter(row=>row.group==='indirect')) for(const name of row.expected) direct.delete(name);
    if (direct.size) warnings.add(t('Add an unnamed query for each directly named tool.','請替點名工具補上未點名問法。'));
    return {missing,directOnly:direct.size};
  }

  function compare(input,lang='en') {
    const {k=1,cases}=input||{};
    if (!Number.isInteger(k) || k<1 || k>20) throw new Error('Use an integer k from 1 to 20.');
    if (!Array.isArray(cases) || !cases.length || cases.length>200) throw new Error('Provide 1–200 cases.');
    if (new TextEncoder().encode(JSON.stringify(input)).length>2_000_000) throw new Error('Split this input into files up to 2 MB.');
    const t=translate(lang);
    const warnings=new Set();
    const context={ids:new Set(),before:catalog(input.before),after:catalog(input.after),warnings,t};
    for(const task of cases) validateCase(task,context);
    const a=buildIndex(context.before.tools);
    const b=buildIndex(context.after.tools);
    const rows=cases.map(task=>{
      const {id,query,expected,group=expected.length?'indirect':'negative'}=task;
      if (expected.some(name=>!context.before.names.has(name) && !context.after.names.has(name))) {
        const invalid=out('invalid-label','fail',t('Expected name missing from both catalogs.','指定工具在兩版皆不存在。'));
        return {id,query,expected,group,before:invalid,after:invalid,change:'unchanged'};
      }
      const before=task.observed?observed(task,'before',context):predicted(task,a,k,t);
      const after=task.observed?observed(task,'after',context):predicted(task,b,k,t);
      return {id,query,expected,group,before,after,change:classify(before,after)};
    });
    const count=change=>rows.filter(row=>row.change===change).length;
    const passed=side=>rows.filter(row=>row[side].status==='pass').length;
    const summary={total:rows.length,before:passed('before'),after:passed('after'),
      regressions:count('regression'),gains:count('gain'),uncertain:count('uncertain')};
    const controls=coverage(rows,t,warnings);
    const recorded=cases.filter(task=>task.observed).length;
    const invalidLabels=rows.filter(row=>row.before.stage==='invalid-label').length;
    return {k,summary,rows,warnings:[...warnings],controls,recorded,invalidLabels};
  }

  function share(report,lang='en') {
    const t=translate(lang);
    const {total,before,after,regressions,gains,uncertain}=report.summary;
    const positions=report.rows.flatMap((r,i)=>r.change==='regression'?['#'+(i+1)]:[]);
    return [
      '### tso-lint · LS-Labs',
      t('Passes','符合')+' '+before+'/'+total+' → '+after+'/'+total,
      t('Lost','退步')+' '+regressions+' · '+t('Gained','改善')+' '+gains+' · '+t('Uncertain','待查')+' '+uncertain,
      positions.length?t('Check input rows ','請查輸入題次 ')+positions.join(', '):'',
      report.invalidLabels?t('Blocked by invalid labels','題庫標記錯誤，暫停採用')+' · '+report.invalidLabels:'',
      t('Offline simulation','離線模擬')+' '+(total-report.recorded)+' (k='+report.k+') · '+t('Trace cases','紀錄題')+' '+report.recorded,
      t('Review every loss. A shortlist does not prove a model made a call.','逐題核對退步。入圍不代表模型已呼叫。'),
      t('https://lslabs.tw/en/benchmarks/recall-vs-selection/','https://lslabs.tw/benchmarks/recall-vs-selection/')
    ].filter(Boolean).join('\n\n');
  }

  function example() {
    const tool=(name,description)=>({name,description,inputSchema:{type:'object',properties:{}}});
    const tools=description=>[tool('track_parcel',description),tool('return_item','Start a return for an order.'),
      tool('contact_store','Send a message to the store.')];
    const task=(id,query,target,group='indirect')=>({id,query,expected:target?[target]:[],group});
    return {
      before:{tools:tools('Find the current location of a shipment.')},
      after:{tools:tools('Locate a delivery in transit.')}, k:1,
      cases:[
        task('q1','Where is my shipment?','track_parcel'),
        task('q2','Locate my delivery','track_parcel'),
        task('q3','Use track_parcel','track_parcel','direct'),
        task('q4','Can I return this order?','return_item'),
        task('q5','Will it rain tomorrow?',null,'negative')
      ]
    };
  }
  function vocabulary(compact) {
    const terms=new Map();
    const names=new Map();
    const used=new Set();
    function encode(word) {
      if (!terms.has(word)) {
        const n=terms.size;
        // The same tokenizer splits Han characters without separators. Keep long cases within their original field limits.
        const symbol=compact && n<0x19c0 ? String.fromCodePoint(0x3400+n) : 'z'+n.toString(36);
        terms.set(word,symbol);
      }
      return terms.get(word);
    }
    function mask(value) {
      const encoded=tokenize(value).map(encode).join(' ');
      return (compact ? encoded.replace(/(?<=\p{Script=Han}) | (?=\p{Script=Han})/gu,'') : encoded) || 'the';
    }
    function alias(original) {
      if (names.has(original)) return names.get(original);
      let result=mask(original).replaceAll(' ','_');
      // Stopwords disambiguate names with identical tokens without adding search weight.
      while (used.has(result)) result+='_a';
      used.add(result);
      names.set(original,result);
      return result;
    }
    function list(input) {
      return {tools:catalog(input).tools.map(tool=>({
        name:alias(tool.name),
        description:mask([tool.title,tool.description,...Object.keys(tool.inputSchema?.properties ?? {})].join(' ')),
        inputSchema:{type:'object'}
      }))};
    }
    return {mask,alias,list};
  }

  function maskTrace(trace,alias) {
    const output={};
    if (!trace) return output;
    for(const key of ['searched','versionMatches','argumentsMatch']) {
      if (typeof trace[key]==='boolean') output[key]=trace[key];
    }
    if (trace.candidates) output.candidates=trace.candidates.map(alias);
    if (trace.chosen!==undefined) output.chosen=trace.chosen===null?null:alias(trace.chosen);
    return output;
  }

  function redact(input) {
    const result=compare(input);
    const dense = input.cases.some(task=>task.query.length>400) ||
      [input.before,input.after].some(side=>catalog(side).tools.some(tool=>tool.name.length>50));
    const {mask,alias,list}=vocabulary(dense);
    const safe={k:result.k,before:list(input.before),after:list(input.after),cases:[]};
    safe.cases=result.rows.map(({query,expected,group},i)=>{
      const item={id:'q'+(i+1),query:mask(query),expected:expected.map(alias),group};
      const trace=input.cases[i].observed;
      if (trace) item.observed={before:maskTrace(trace.before,alias),after:maskTrace(trace.after,alias)};
      return item;
    });
    const replay=compare(safe);
    const signal=side=>[side.status,side.stage,side.ranking.map(r=>r.score)];
    const signature=report=>JSON.stringify(report.rows.map(r=>[signal(r.before),signal(r.after)]));
    if (signature(result)!==signature(replay)) throw new Error('Reproduction failed. Nothing was exported.');
    return safe;
  }
  globalThis.ToolDiff=Object.freeze({example,compare,share,redact});
})();
