import {contentWords,firstSentence} from './text.mjs';
import {proseAt,types} from './schema.mjs';

const IDENTIFIER=/^(?:id|code|key|slug|url|identifier)$/;
const LOOKUP=/^(?:list|search|find|browse|discover|lookup)$/;
const PURPOSE=/\b(?:owner|account|user|recipient|customer|sender|contact|billing|notification|your|their|deliver|to (?:check|verify|look up)|sign[- ]?in|log[- ]?in)\b|擁有者|使用者|收件|寄件|聯絡|帳[號戶]/i;
const CONTACT=/^(?:e_?mail|phone(?:_?number)?)$/i;

function outputNames(schema) {
  const names=new Set();
  const visit=node=>{
    if(!node || typeof node!=='object') return;
    if(node.properties) for(const key of Object.keys(node.properties)) for(const word of contentWords(key)) names.add(word);
    for(const next of Object.values(node)) visit(next);
  };
  visit(schema);
  return names;
}

// An identifier mentioned by an unrelated or consuming endpoint is not a source.
function provider(tool) {
  const actions=contentWords(tool.name);
  const words=contentWords(tool.description);
  const names=outputNames(tool.outputSchema);
  const retrieval=[...actions].some(w=>LOOKUP.test(w));
  const stated=/\b(?:returns?|provides?|yields?|finds?|discover|lists?|look up|obtains?|includes?|from)\b/iu.test(tool.description);
  return {actions,words,names,retrieval,stated};
}

export function catalogContext(tools) {
  const sources=tools.map(tool=>({tool,...provider(tool)}));
  const status=sources.filter(({tool})=>/\b(?:poll|check|track|monitor)\b.{0,100}\b(?:status|finish\w*|complet\w*)\b/iu.test(tool.description));
  return {sources,status};
}

function supplies(source,key,subject) {
  const {actions,names,words,retrieval,stated}=source;
  if(!subject.length || !subject.every(w=>actions.has(w)||words.has(w)||names.has(w))) return false;
  const hasKey=set=>set.has(key) || (key==='id' && set.has('identifier'));
  if(hasKey(names)) return true;
  if(stated && hasKey(words)) return true;
  return !names.size && retrieval && subject.every(w=>actions.has(w)) && (key==='id'||key==='slug');
}

function suppliedByCatalog(name,tool,sources) {
  const words=[...contentWords(name)];
  const key=words.find(w=>IDENTIFIER.test(w));
  const subject=words.filter(w=>!IDENTIFIER.test(w) && w!=='or');
  if(!key) return false;
  const own=contentWords(tool.description);
  if(subject.length && subject.every(w=>own.has(w)) && (own.has(key)||own.has('url')||own.has('ask'))) return true;
  return sources.some(s=>s.tool!==tool && supplies(s,key,subject));
}

function selfDescribed(name,tool,places) {
  if(/^(?:name|title)$/i.test(name) && types(places).has('string')) return true;
  if(/^enabled$/i.test(name) && types(places).has('boolean')) return true;
  if(/^query$/i.test(name) && /\b(?:keyword|query syntax|filter syntax|free[ -]text|natural.language|partial names?)s?\b/i.test(tool.description)) return true;
  return places.some(({node})=> (node.minLength>0 && node.minLength===node.maxLength)
    || (node.properties && proseAt(node.properties).some(row=>row.text.trim())));
}

export function needsExplanation(entry,tool,context) {
  const {name,places,text,shown}=entry;
  if(CONTACT.test(name)) return !PURPOSE.test(text);
  if(shown || text || selfDescribed(name,tool,places)) return false;
  return !suppliedByCatalog(name,tool,context.sources);
}

function delayed(tool,{status}) {
  if(tool.annotations?.destructiveHint===true) return true;
  if(/\b(?:queues?|queued|asynchronous\w*|background|later|pending|start[sd]?|initiat\w*|poll|timeout|partial\w*)\b/iu.test(tool.description)) return true;
  const [verb]=contentWords(tool.name);
  return status.some(({words,actions})=>words.has(verb) || actions.has(verb));
}

function countedSubset(fields) {
  const counts=fields.filter(n=>/^(?:total|count)$|[_-]count$/i.test(n));
  return counts.some(n=>fields.some(r=>r.toLowerCase()==='returned' || (r.startsWith('returned_') &&
    contentWords(n).has([...contentWords(r)].at(-1)))));
}

function pageBounds(properties) {
  if(properties.startIndex && properties.endIndex && properties.totalLength) return true;
  if(properties.hasMore && properties.returned && (properties.nextOffset || properties.nextCursor)) return true;
  return Object.entries(properties).filter(([n,p])=>
    !/^(?:notes|warnings)$/i.test(n) && [p?.type].flat().includes('array')).length===1;
}

function unambiguousFlag(name,tool,context) {
  const properties=tool.outputSchema?.properties||{};
  if(name==='success') return !properties.success?.description && !delayed(tool,context);
  if(name==='found') return Object.keys(properties).length>1;
  if(/^(?:is)?partial$/.test(name)) return countedSubset(Object.keys(properties));
  if(name==='truncated') return pageBounds(properties);
  return false;
}

// A status on a saved record isn't necessarily an outcome of the enclosing call.
export function outcomeRole(entry,tool,context) {
  const {name,places,pointer}=entry;
  if(!/^\/(?:properties\/[^/]+|(?:oneOf|anyOf|allOf)\/\d+\/properties\/[^/]+)$/.test(pointer)) return '';
  if(places.some(({node})=>Object.hasOwn(node,'const')) && !places.some(({node})=>node.anyOf||node.oneOf)) return '';
  const key=name.toLowerCase().replace(/[_-]/g,'');
  if(/^(?:(?:result|error|status|response)?code|state|status|result|outcome)$/.test(key)) return 'code';
  if(!/^(?:is)?(?:accepted|complete|completed|done|error|expired|failed|found|incomplete(?:results?)?|ok|partial|pending|sent|stale|succeed|succeeded|success|timeout|timedout|truncated|valid)$/.test(key)) return '';
  if(types(places).has('boolean') && unambiguousFlag(key,tool,context)) return '';
  return 'flag';
}

export function clearlyLimited(tool) {
  const text=tool.description||'';
  return /\b(?:link|preview) only\b.{0,30}\b(?:nothing|without|no)\b/i.test(text)
    || /^open (?:a |the )?file picker\b/i.test(firstSentence(text));
}

export function contraryHint(tool) {
  if(tool.annotations?.destructiveHint!==true) return false;
  const description=tool.description || '';
  return /^(?:search|list|get|read|find|fetch|preview)\b/iu.test(description) &&
    !/\b(?:and|then|also|can|will|to|or)\s+(?:delete|remove|write|update|send|edit|modify|post|reset|replace|mark|change|set)\w*\b/iu.test(description);
}

export function meaningfulAlternative(pointing,silent) {
  const a=contentWords(pointing.name);
  const b=contentWords(silent.name);
  const shared=[...a].filter(w=>b.has(w));
  if(!shared.length) return false;
  if(/\b(?:own|yourself|preferred for|using a specific)\b/i.test(firstSentence(silent.description))) return false;
  if(/\brather than (?:asking|having) (?:a |the )?user\b/iu.test(pointing.description)) return false;
  if(b.size===1 || a.size===1 || shared.filter(w=>!LOOKUP.test(w)&&w!=='get').length>=2) return true;
  const first=firstSentence(silent.description);
  return !/\b(?:detail\w*|comments?|history|statistics?)\b/iu.test(first);
}

export function distinctScope(a,b) {
  const left=firstSentence(a.description);
  const right=firstSentence(b.description);
  const scope=(x,y)=>/\bfrom all\b/i.test(x) && /\b(?:in|for) (?:the |a )?(?:specific|specified)\b/i.test(y);
  const object=text=>text.match(/^create (?:a |an )?(.+?) (?:in|for|under|on) /iu)?.[1].toLowerCase();
  return scope(left,right)||scope(right,left)||Boolean(object(left)&&object(right)&&object(left)!==object(right));
}
