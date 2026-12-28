import {FIT, RESULT} from './basis.mjs';
import {isObject} from './input.mjs';
import {describe,fields,proseAt} from './schema.mjs';
import {mentions,sentences} from './text.mjs';

const closed=s=>s?.type==='object' && s.additionalProperties===false && !Object.keys(s.patternProperties??{}).length;
const own=(s,k)=>Object.hasOwn(s?.properties??{},k);
const required=s=>Array.isArray(s?.required)?s.required.filter(k=>typeof k==='string'):[];
const flags=({field,found,change,neighbors=[]})=>({
  field, found, change, neighbors, basis:FIT,
  hypothesis:'The caller may not be able to construct a valid request from the information supplied.',
  settled_by:'Build the first request, then follow up using only the returned fixture and the documented inputs.'
});
const cursorKey=/^(?:cursor|continuation_?token|page_?token|after)$/i;
const continuation=/^(?:next_?(?:page_?)?(?:cursor|token)|continuation_?token)$/i;
const forbidden=/\b(?:cannot|can't|can not|unable to)\s+(?:provide|supply|access|obtain|know|see)|\bno (?:user|visitor|customer)\s+(?:can|has access)|無法(?:取得|提供)|不能提供/iu;
const resource=/\b(?:returned by|obtain(?:ed)? from|(?:read|get|copy|take|fetch)[^.;]{0,30} from|from the .*? (?:card|receipt|response)|look up|retrieve)\b|回傳|來自|取自/iu;

function impossible(schema) {
  if(schema?.type!=='object') return [];
  const keys=required(schema).filter(k=>own(schema,k)?schema.properties[k]===false:closed(schema));
  if(!keys.length) return [];
  const issue=flags({
    field:'/inputSchema/required',
    found:'The input requires and forbids the same key(s): '+keys.join(', ')+'.',
    change:'Correct the spelling or declare the required property. Test a valid object against the resulting schema.'
  });
  return [{...issue,rule:'impossible-input',blocker:true,status:'fail',evidence:'verified',
    basis:{source:'JSON Schema',statement:'A closed object cannot contain an undeclared key',
      url:'https://json-schema.org/understanding-json-schema/reference/object#additionalproperties'}}];
}

function pageStart(tool) {
  const schema=tool.inputSchema;
  const conflicts=required(schema).filter(k=>cursorKey.test(k) &&
    /\b(?:omit|leave (?:it )?out|do not (?:send|include))\b.{0,45}\b(?:first|initial) (?:request|page|call)\b|首[頁次].{0,10}省略/iu.test(schema.properties?.[k]?.description));
  return conflicts.map(k=>({rule:'pagination-first-page',...flags({
    field:'/inputSchema/properties/'+k,
    found:k+' is mandatory, but its instructions say to omit it on the initial request.',
    change:'Allow omission on page one or document a valid starting token.'
  })}));
}

function pageLoop(tool) {
  const input=tool.inputSchema, output=tool.outputSchema;
  const words=proseAt(tool).filter(r=>r.pointer.endsWith('/description')).flatMap(r=>r.text.match(/[A-Za-z][\w]*/g)??[]);
  const from=words.find(w=>continuation.test(w));
  const to=words.find(w=>cursorKey.test(w)&&w!==from&&w.toLowerCase()!=='after');
  if(!from||!to) return [];
  const missing=[];
  if(closed(input)&&!own(input,to)&&!Object.keys(input.properties??{}).some(k=>cursorKey.test(k))) missing.push({rule:'pagination-input',...flags({
    field:'/inputSchema',found:'The instructions route '+from+' into '+to+', but the closed input has no '+to+'.',
    change:'Declare the continuation input or correct the instructions.'
  })});
  if(closed(output)&&!own(output,from)&&!fields(output).some(row=>row.name===from)) missing.push({rule:'pagination-output',...flags({
    field:'/outputSchema',found:'The instructions require '+from+', but the closed output cannot include it.',
    change:'Return a continuation token or explain the actual stopping condition.'
  })});
  return missing;
}

function noSource(tool,entry,tools) {
  const {name,places,pointer}=entry;
  const text=describe(places);
  const field='/inputSchema'+pointer;
  if(forbidden.test(text) && !resource.test(text+' '+tool.description)) return [{rule:'source-inaccessible',...flags({
    field,found:'The declared recipient cannot provide '+name+'. No source is specified next to that requirement.',
    change:'Name the earlier response or lookup that supplies the value, or allow a user-facing identifier.'
  })}];
  if(!mentions(text,name)) return [];
  const match=/\b(?:returned|provided|supplied) by [\x60"']?([a-z][\w-]*)/iu.exec(text);
  const source=match && tools.find(t=>t!==tool&&t.name===match[1]);
  if(!source || !isObject(source.outputSchema?.properties) || own(source.outputSchema,name)) return [];
  if(!closed(source.outputSchema) && !/\b(?:only|never|does not return)\b/i.test(source.description)) return [];
  return [{rule:'source-field-unlisted',...flags({
    neighbors:[source.name],field,found:source.name+' does not declare the field '+name+' required by '+tool.name+'.',
    change:'Check the real response, any nested field path and the documented mapping.'
  })}];
}

function deadEnd(tool) {
  const text=tool.description??'';
  if(!/\b(?:never|do not|must not) ask\b/i.test(text) || !/\b(?:never|do not|must not) (?:choose|pick|select|decide)\b/i.test(text)) return [];
  return [{rule:'clarification-blocked',...flags({
    field:'/description',found:'The instructions forbid both asking and choosing between alternatives.',
    change:'Explain when to ask, stop or use an unambiguous identifier.'
  })}];
}

export function contracts(tool,tools) {
  if(!isObject(tool.inputSchema)) return [];
  return [...impossible(tool.inputSchema),...pageStart(tool),...pageLoop(tool),...deadEnd(tool),
    ...fields(tool.inputSchema).filter(row=>row.required).flatMap(row=>noSource(tool,row,tools))];
}

function legends(text) {
  return [...text.matchAll(/\b([A-Z][A-Z0-9]{0,5}|\d{1,4})\s+(?:for|means?|stands for)\s+[\p{L}]+/gu)].map(m=>m[1]);
}

export function inputLegend(tool,entry,listed) {
  const definition=describe(entry.places);
  const text=definition+'\n'+(tool.description??'');
  const expected=new Set(listed.map(String));
  const names=legends(text);
  const hasLegend=names.some(n=>expected.has(n));
  const absent=names.filter(n=>!expected.has(n));
  const single=Object.values(tool.inputSchema.properties??{}).filter(p=>p?.enum||p?.oneOf).length===1;
  if(!hasLegend||!absent.length||!single) return null;
  return {rule:'input-code-mismatch',...flags({
    field:'/inputSchema'+entry.pointer,
    found:'The text maps '+absent.join(', ')+' to a choice, but '+entry.name+' cannot accept that code.',
    change:'Align the code table with the accepted values and exercise both selections.'
  })};
}

export function codeText(description,values) {
  const codes=values.filter(v=>typeof v==='string' && /^[A-Z0-9]{1,8}$/.test(v));
  if(!codes.length) return '';
  return sentences(description).filter(s=>codes.some(code=>mentions(s,code))).join('\n');
}

function assertion(text) {
  const pattern=/\b(true|false)(?:\s+\w+)?\s+(?:means?|indicates?)\s+(?:\w+\s+){0,4}?(?:(?:is|are)\s+)?(not\s+)?(ready|available|valid|complete|eligible|active|finished|paid|approved)\b/iu;
  const match=pattern.exec(text);
  return match && {value:match[1].toLowerCase(),negative:Boolean(match[2]),term:match[3].toLowerCase()};
}

export function oppositeClaim(entry,tool) {
  const a=assertion(describe(entry.places)), b=assertion(tool.description);
  if(!a||!b||a.value!==b.value || a.term!==b.term || a.negative===b.negative || !mentions(tool.description,entry.name)) return null;
  return {rule:'outcome-conflict',field:'/outputSchema'+entry.pointer,basis:RESULT,neighbors:[],
    found:'The instructions assign opposite meanings to '+entry.name+' = '+a.value+' ('+a.term+').',
    hypothesis:'A client could act on the inverse of the actual state.',
    change:'Align the tool and field descriptions, then replay both boolean values.',
    settled_by:'Independent evidence for each return value.'};
}
