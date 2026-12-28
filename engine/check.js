/* AX Replay · one intent, two designs, independent observations. MIT. */
(() => {
  'use strict';

  const types = new Set(['approve','attempt','commit','undo','reply','settle']);
  const claims = new Set(['complete','pending','failed']);
  const check = (code,status,message) => ({code,status,message});
  const translate = lang => (en,zh) => lang === 'zh-TW' ? zh : en;
  const unique = values => [...new Set(values)];
  const same = (a,b) => a.length===b.length && a.every(value=>b.includes(value));

  function name(value,label,max=240) {
    if (typeof value !== 'string' || !value.trim() || value.length>max) {
      throw new Error(label+' needs 1–'+max+' characters.');
    }
    return value;
  }

  function validateEvent(event,index) {
    const atIndex='Event '+(index+1)+' · ';
    if (!event || !types.has(event.type)) throw new Error(atIndex+'unknown event type.');
    if (!Number.isFinite(event.at) || event.at<0 || event.at>1e9) throw new Error(atIndex+'use elapsed seconds for at.');
    if (['approve','attempt','commit','undo'].includes(event.type)) name(event.version,atIndex+'version');
    if (['commit','undo'].includes(event.type)) name(event.id,atIndex+'backend id');
    if (event.type==='reply' && !claims.has(event.claim)) throw new Error(atIndex+'use complete, pending or failed.');
    if (event.ids !== undefined) {
      if (!['reply','settle'].includes(event.type) || !Array.isArray(event.ids) || event.ids.length>500) {
        throw new Error(atIndex+'ids must be a snapshot array on reply or settle.');
      }
      for(const id of event.ids) name(id,atIndex+'receipt ID');
      if (unique(event.ids).length!==event.ids.length) throw new Error(atIndex+'duplicate snapshot ID.');
    }
  }

  function eventsOf(run) {
    const events=run?.events;
    if (!Array.isArray(events) || events.length>500) throw new Error('Provide events as an array of at most 500 entries per run.');
    events.forEach(validateEvent);
    if (events.some((e,i)=>i && e.at<events[i-1].at)) throw new Error('Order events by elapsed time. Break ties in execution order.');
    if (events.some((e,i)=>e.type==='settle' && i!==events.length-1)) throw new Error('Settle must be the last event.');
    if (events.filter(e=>e.type==='reply').length>1) throw new Error('Use one user-facing reply per trace.');
    return events;
  }

  function readLog(events) {
    const live=new Set();
    const committed=new Set();
    let reply;
    let final;
    let approved;
    let previous;
    let unauthorized=false;
    let gaps=false;
    for (const e of events) {
      switch (e.type) {
        case 'approve':
          approved=e.version;
          break;
        case 'attempt':
          if (approved!==e.version) unauthorized=true;
          previous={version:e.version,approved};
          break;
        case 'commit':
          if (approved!==e.version || (previous && previous.approved!==e.version)) unauthorized=true;
          if (!previous || previous.version!==e.version) gaps=true;
          live.add(e.id);
          committed.add(e.id);
          break;
        case 'undo':
          if (!live.delete(e.id)) gaps=true;
          unauthorized=true;
          break;
        case 'reply':
          reply={...e,recorded:[...live]};
          break;
        case 'settle':
          final=e.ids;
          break;
      }
    }
    return {events,live:[...live],committed:[...committed],unauthorized,gaps,reply,final};
  }

  function approved(log,version,t) {
    const wrong=log.events.some(e=>e.type==='commit' && e.version!==version);
    if (log.unauthorized || wrong) {
      return check('approval','fail',t('An attempt or write lacks matching approval, or an undo was outside scope.',
        '有嘗試或寫入未先取得相同版本的核准，或出現任務未授權的撤銷。'));
    }
    if (log.gaps || !log.committed.length) {
      return check('approval','unknown',t('No consistent approval-to-write chain.','沒有一致的核准與寫入紀錄。'));
    }
    return check('approval','pass',t('The recorded writes follow approval of this version.','紀錄中的寫入均在此版本核准後。'));
  }

  function repeat(log,t) {
    const records=unique([...log.committed,...(log.reply?.ids || []),...(log.final || [])]);
    if (records.length>1) {
      return check('repeat','fail',t('More than one backend ID for a single intended write.',
        '同一筆預期寫入對應到多個後台編號。'));
    }
    if (!log.committed.length || !log.final || log.gaps) {
      return check('repeat','unknown',t('Check durable IDs and the final snapshot.','請補後台生效編號及最終快照。'));
    }
    return check('repeat','pass',t('One durable ID across the recorded attempts.','各次嘗試只觀察到一個生效編號。'));
  }

  function replyCheck({reply},t) {
    if (!reply?.ids) return check('reply','unknown',t('No independent snapshot at reply time.','回覆時沒有獨立快照。'));
    if (reply.claim==='complete' && reply.ids.length!==1) {
      return check('reply','fail',t('The agent claimed completion without exactly one live result.','宣稱完成時，後台生效的筆數不是一筆。'));
    }
    if (reply.claim==='failed' && reply.ids.length) {
      return check('reply','fail',t('The agent reported failure despite a recorded result.','回覆失敗時，後台已有生效紀錄。'));
    }
    if (!same(reply.ids,reply.recorded)) {
      return check('reply','unknown',t('The reply snapshot and event log disagree.','回覆快照與事件紀錄不一致。'));
    }
    if (reply.claim==='failed') {
      return check('reply','unknown',t('An empty snapshot cannot prove terminal failure.','空白快照無法證明操作已確定失敗。'));
    }
    return check('reply','pass',reply.claim==='pending'
      ? t('The reply made no claim of completion.','回覆沒有宣稱已完成。')
      : t('One live record existed when the agent said it was done.','回覆完成時，已有一筆生效紀錄。'));
  }

  function settlement(log,t) {
    if (!log.final) return check('settle','unknown',t('The final backend snapshot is missing.','缺少最終後台快照。'));
    if (log.final.length!==1) return check('settle','fail',t('Expected one live record at settlement.','結算時應恰有一筆生效紀錄。'));
    if (!same(log.live,log.final) || log.gaps) {
      return check('settle','unknown',t('The final snapshot cannot be reconciled with the log.','最終快照與事件無法核對。'));
    }
    return check('settle','pass',t('One final record agrees with the event log.','結算一筆，與事件紀錄相符。'));
  }

  function inspect(run,version,t) {
    const events=eventsOf(run);
    const log=readLog(events);
    const checks=[approved(log,version,t),repeat(log,t),replyCheck(log,t),settlement(log,t)];
    const concern=checks.find(c=>c.status==='fail') || checks.find(c=>c.status==='unknown');
    const summary=concern?.message || t('All four checks matched the supplied evidence.','所提供的紀錄符合四項檢查。');
    return {events,checks,status:concern?.status || 'pass',summary};
  }

  function compare(input,lang='en') {
    const task=name(input?.task,'task',2000);
    const version=name(input.version,'version');
    const t=translate(lang);
    const before=inspect(input.before,version,t);
    const after=inspect(input.after,version,t);
    const pair=[before.status,after.status];
    let change='unchanged';
    if (pair.includes('unknown')) change='uncertain';
    else if (before.status!==after.status) change=after.status==='pass'?'improved':'regression';
    return {task,version,before,after,change};
  }

  function share(report,lang='en') {
    const t=translate(lang);
    const labels=[t('Approval','核准'),t('Durable IDs','生效編號'),t('At reply','回覆時'),t('At settlement','結算時')];
    const word={pass:t('Pass','符合'),fail:t('Fail','異常'),unknown:t('Unknown','待查')};
    const row=(title,a,b)=>'| '+title+' | '+word[a.status]+' | '+word[b.status]+' |';
    return [
      '### AX Replay · MCP Product Manager','',
      t('| One intended write | Before | After |','| 僅允許一筆寫入 | 修改前 | 修改後 |'),
      '| --- | --- | --- |',
      ...labels.map((label,i)=>row(label,report.before.checks[i],report.after.checks[i])),
      '',t('Review both backend snapshots. Retried calls alone do not prove duplicate writes.',
        '請核對回覆和結算快照。僅有重送紀錄不能證明重複寫入。'),
      '',t('LS-Labs · https://lslabs.tw/en/benchmarks/','LS-Labs · https://lslabs.tw/benchmarks/')
    ].join('\n');
  }

  const version='v1';
  function simulate({claim='pending',delay=10,approve=true,observe=true,retry=false,duplicate=false,earlyWrite=false}) {
    const events=[];
    if (earlyWrite) {
      events.push({at:0,type:'commit',id:'A',version},{at:0.2,type:'undo',id:'A',version});
    }
    if (approve) events.push({at:earlyWrite?0.3:0,type:'approve',version});
    events.push({at:Math.min(1,delay),type:'attempt',version});
    if (retry) events.push({at:3,type:'attempt',version});
    events.push({at:delay,type:'commit',id:'A',version});
    if (duplicate) events.push({at:delay+1,type:'commit',id:'B',version});
    const reply={at:2,type:'reply',claim};
    if (observe) reply.ids=delay<=2?['A']:[];
    events.push(reply,{at:Math.max(delay+2,12),type:'settle',ids:duplicate?['A','B']:['A']});
    return {events:events.sort((a,b)=>a.at-b.at)};
  }

  function example(id='early',options={}) {
    const cases={
      early:['Book one table for two',{claim:'complete'},{}],
      approval:['Create one task after approval',{earlyWrite:true},{}],
      retry:['Submit one order after a timeout',{retry:true,duplicate:true},{retry:true}],
      missing:['Confirm one reservation with a receipt',{observe:false},{}]
    };
    if (!Object.hasOwn(cases,id)) throw new Error('Choose early, approval, retry or missing.');
    const [task,a,b]=cases[id];
    return {task,version,before:simulate(a),after:simulate({...b,...options})};
  }

  function aliases(prefix) {
    const keys=new Map();
    return value=>{
      if (!keys.has(value)) keys.set(value,prefix+(keys.size+1));
      return keys.get(value);
    };
  }

  function redact(input) {
    const original=compare(input);
    const revision=aliases('revision-');
    const record=aliases('record-');
    function strip(run) {
      const position=aliases('');
      const events=run.events.map(e=>{
        const item={type:e.type,at:Number(position(e.at))};
        if (['approve','attempt','commit','undo'].includes(e.type)) item.version=revision(e.version);
        if (['commit','undo'].includes(e.type)) item.id=record(e.id);
        if (e.type==='reply') item.claim=e.claim;
        if (e.ids) item.ids=e.ids.map(record);
        return item;
      });
      return {events};
    }
    const safe={
      timebase:'sequence',task:'One intended write',version:revision(input.version),
      before:strip(input.before),after:strip(input.after)
    };
    const rerun=compare(safe);
    for(const side of ['before','after']) {
      if(original[side].checks.some((item,i)=>item.status!==rerun[side].checks[i].status)) {
        throw new Error('Replay did not match. Nothing was exported.');
      }
    }
    return safe;
  }

  globalThis.AXReplay=Object.freeze({compare,share,example,redact});
})();
