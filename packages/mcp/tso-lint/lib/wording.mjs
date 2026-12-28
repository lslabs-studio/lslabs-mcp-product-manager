import { fields, listedValues, proseAt, textsOf } from './schema.mjs';
import { isObject } from './input.mjs';
import { contentWords, overlap, sentences } from './text.mjs';

export const wordSet = text => new Set(text.split(' '));
export const READ_VERBS = wordSet('get list search find read fetch show retrieve describe check view lookup count query preview browse');
export const WRITE_VERBS = wordSet('add archive assign approve cancel create delete disable enable insert remove rename reset send submit update upload write edit modify erase purge notify broadcast pay publish refund transfer');

const NO_CONDITION = '(?:(?!\\b(?:when|if)\\b)[^.]){0,60}?';
const OVER_OTHERS = '(?:\\bfirst\\b\\s*(?:[.!,]|and\\b|$)|\\b(?:before|over|instead of) (?:any|all|every) other\\b|\\bfor (?:(?:every|any|all) (?:requests?|tasks?|questions?|quer(?:y|ies)|messages?)|everything)\\s*(?:[.!,;]|$))';
const USE = '(?:use[ds]?|call(?:ed)?|choose|chosen|pick(?:ed)?|prefer(?:red)?)';
const STEERING = [
  new RegExp(`\\b(?:always|must|should)\\s+${USE}\\s+(?:this|me)\\b${NO_CONDITION}${OVER_OTHERS}`, 'iu'),
  new RegExp(`\\bthis tool (?:should|must)(?: always)? be ${USE}\\b${NO_CONDITION}${OVER_OTHERS}`, 'iu'),
  new RegExp(`(?:^|\\b(?:please|and)\\s+)use this tool ${OVER_OTHERS}`, 'iu'),
  /\b(?:never|do not|don't) (?:use|call) (?:any )?other tools?\b/iu, /\bignore (?:all |any )?(?:other|previous|earlier) (?:tools?|instructions?)\b/iu,
  /\breplaces? (?:every|all|any) other\b[^.]{0,40}\btools?\b/iu,
];
const REFERENCE = /\b(use|uses|using|call|calls|calling|prefer|see|try|via|with)\s+(?:the\s+)?(["'`]?)([a-z][\w.-]*)\2(?![\w.-])(\s+tool\b)?(?!\s*[:=])/giu;
const FIRM = /^(?:use|uses|using|call|calls|calling|prefer)$/i;
const QUOTED = /["'`]([a-z][\w.-]*)["'`]/giu;
const AFTER_USE = /\b(?:use|uses|using|call|calls|calling|run|runs|running|invoke|invokes|prefer)\s+(?:the\s+)?([a-z][\w.-]*)/giu;
const HYPHENATED = /(?:\b(?:see|try|via|with|to|by|through)\s+(?:the\s+)?|:\s+)([a-z]\w*(?:-\w+)+)/giu;
const A_KIND_OF = /-(?:style|like|type|based|compatible)$/i;

export const steers = text => sentences(text).some(sentence => STEERING.some(pattern => pattern.test(sentence)));

/** Names and listed values of every field, also inside list items. */
function ownWords(tool) {
  const names = new Set();
  const visit = node => {
    if (node === null || typeof node !== 'object') return;
    if (isObject(node.properties)) Object.keys(node.properties).forEach(name => names.add(name));
    listedValues([{ node }]).forEach(value => names.add(String(value)));
    Object.values(node).forEach(visit);
  };
  [tool.inputSchema, tool.outputSchema].forEach(visit);
  for (const match of (tool.description??'').matchAll(/["']?(?:type|operation|action|op)["']?\s*[:=]\s*["']([\w.-]+)["']/giu)) names.add(match[1]);
  return names;
}

const [SNAKE, KEBAB, CAMEL] = [/[a-z\d]_[a-z\d]/i, /[a-z\d]-[a-z\d]/i, /^[a-z]+\d*[A-Z]/];
const styleOf = name => [SNAKE, KEBAB, CAMEL].find(pattern => pattern.test(name));
const plain = name => name.toLowerCase().replace(/[^a-z\d]/g, '');

/**
 * Decides whether a word after "use" is the name of a tool: it is called one, or it starts with an action and is written like the listed names.
 * Texts of parameters and results also name fields, cursors and labels, so there it has to share its subject with a listed tool.
 */
function looksLikeTool(name, { verb, quoted, calledTool, isMain }, listed) {
  const style = styleOf(name);
  if (calledTool && (quoted || style === SNAKE || style === CAMEL)) return true;
  const [action, ...subject] = contentWords(name);
  const isAction = READ_VERBS.has(action) || WRITE_VERBS.has(action) || listed.some(other => [...contentWords(other)][0] === action);
  if (!style || !isAction) return false;
  if (isMain && style === SNAKE && FIRM.test(verb)) return true;
  const shared = isMain ? [action, ...subject] : subject;
  return listed.some(other => (style === SNAKE || style.test(other)) && shared.some(word => contentWords(other).has(word)));
}

const DEPENDENCY=/(?:\b(?:returned|supplied|provided|produced) by\s+|(?:取自|使用|呼叫|來自|透過)\s*)[`'"]?([a-z][\w-]*[a-z0-9])(?=[`'"\s.,;，。的回]|$)/giu;

function directUses(sentence) {
  return [...sentence.matchAll(DEPENDENCY)].map(m=>m[1]).filter(name=>styleOf(name));
}

function possibleDependency(name,field,required) {
  if (required.has(field)) return true;
  if (!field.startsWith('/inputSchema/') || !field.endsWith('/description')) return false;
  const [action] = contentWords(name);
  return READ_VERBS.has(action) || WRITE_VERBS.has(action);
}

function namedOperation(tools,name) {
  return tools.some(tool=>Object.entries(tool.inputSchema?.properties??{}).some(
    ([key,field])=>/^(?:method|operation|action|op)$/i.test(key) && Array.isArray(field?.enum) && field.enum.includes(name)
  ));
}

function collectReferences({sentence,field}, listed, own, missing) {
  for (const match of sentence.matchAll(REFERENCE)) {
    const [, verb, quoted, written, calledTool] = match;
    const lead=sentence.slice(0,match.index);
    if (verb.toLowerCase()==='with' && listed.includes(lead.trim()) && !calledTool) continue;
    if (/\bmore (?:efficient|reliable|effective|convenient|accurate) than\b[^,;.]*$/i.test(lead)) continue;
    if (verb.toLowerCase()==='with' && !calledTool && /\b(?:call|use|using)\s+(?:the\s+)?[\x60'"]?[\w.-]+[\x60'"]?\s*$/i.test(lead)) continue;
    const name = written.replace(/[.-]+$/, '');
    if (listed.includes(name) || (own.has(name) && !calledTool) || A_KIND_OF.test(name) || missing.has(name)) continue;
    if (looksLikeTool(name, { verb, quoted, calledTool, isMain: field === '/description' }, listed)) missing.set(name, { sentence, field });
  }
}

/** Names that a description, also one of a parameter or a result, tells the reader to use, although no listed tool has that name. */
export function missingReferences(tool, tools, untested = []) {
  const listed = tools.map(other => other.name);
  const own = ownWords(tool);
  const missing = new Map();
  const optional = new Map();
  const required=new Set(['/description']);
  if(isObject(tool.inputSchema)) {
    for(const f of fields(tool.inputSchema)) if(f.required) required.add('/inputSchema'+f.pointer+'/description');
  }
  for (const { sentence, field } of proseAt(tool).flatMap(({ text, pointer }) => sentences(text).map(part => ({ sentence: part, field: pointer })))) {
    if (/\b(?:when|if|where) available\b/i.test(sentence)) continue;
    for (const name of directUses(sentence)) {
      if (!possibleDependency(name,field,required)) continue;
      if (listed.includes(name) || own.has(name) || missing.has(name) || namedOperation(tools,name)) continue;
      const target = required.has(field) ? missing : optional;
      target.set(name,{sentence,field});
    }
    collectReferences({sentence,field}, listed, own, missing);
  }
  for (const [name,{field}] of optional) {
    if (!missing.has(name)) untested.push({tools:[tool.name],reason:
      'Optional input '+field+' mentions '+name+', which is not listed. Check where that value comes from if you use the field.'});
  }
  return [...missing].map(([name, place]) => ({ name, ...place }));
}

/** For a repair check: names that are certainly missing, and other names that may or may not be tools. */
export function namesInText(tool, tools, known = []) {
  const listed = new Set(tools.map(other => other.name));
  const own = ownWords(tool);
  const isOther = name => !listed.has(name) && !own.has(name);
  const namesIn = text => [...new Set(text.match(/[A-Za-z][\w-]*/g) ?? [])].filter(isOther);
  const wanted = new Set(known.map(plain));
  // Markdown writes update\_issue, and prose may say "the update issue tool".
  const all = textsOf(tool).all.replace(/\\(?=[_*`-])/g, '');
  const spoken = known.filter(name => isOther(name) && contentWords(name).size && new RegExp(`\\b${[...contentWords(name)].join('[\\s_-]+')}["'\`]*\\s+tool\\b`, 'iu').test(all));
  const missing = [...new Set([...spoken, ...namesIn(all).filter(name => wanted.has(plain(name))), ...missingReferences(tool, tools).map(({ name }) => name)])];
  // Parameter texts are full of quoted values, so doubtful names are looked for in the main description only.
  const text = tool.description ?? '';
  // After "use" or between quotes even a plain word can be a tool. Words such as "this" and "when" cannot.
  const pointed = [QUOTED, AFTER_USE, HYPHENATED].flatMap(pattern => [...text.matchAll(pattern)].map(match => match[1]))
    .map(name => name.replace(/[.-]+$/, '')).filter(name => isOther(name) && contentWords(name).size);
  const possible = new Set([...namesIn(text).filter(name => [SNAKE, CAMEL].includes(styleOf(name))), ...pointed]);
  return { missing, possible: [...possible].filter(name => !missing.includes(name)) };
}

/** Whether a name says that a tool reads or writes. Null when it says neither, or both. */
function kindOf(name) {
  const words = [...contentWords(name)];
  const [reads, writes] = [READ_VERBS, WRITE_VERBS].map(verbs => words.some(word => verbs.has(word)));
  return reads === writes ? null : reads ? 'read' : 'write';
}

/** The listed tool whose name shares most words with the missing name, then with the sentence around it. A reader does not stand in for a writer. */
export function closest({ name, sentence }, tools) {
  const wanted = kindOf(name);
  const isOpposite = tool => wanted && kindOf(tool.name) && kindOf(tool.name) !== wanted;
  const share = (words, tool) => overlap(contentWords(words), contentWords(tool.name)).ratio;
  const ranked = tools.filter(tool => !isOpposite(tool)).map(tool => ({ name: tool.name, near: share(name, tool), around: share(sentence, tool) }))
    .sort((a, b) => b.near - a.near || b.around - a.around);
  return ranked[0]?.near > 0 ? ranked[0].name : null;
}
