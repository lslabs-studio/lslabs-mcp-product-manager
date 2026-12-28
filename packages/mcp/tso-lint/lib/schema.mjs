import { isObject } from './input.mjs';
import { clauseFor, contentWords, mentions, sentences } from './text.mjs';

const MAX_DEPTH = 8;
// Words that say nothing about what a value means.
const BARE_WORDS = contentWords('boolean bool flag integer number string value field property code status outcome state always present '
  + 'indicate indicates indicating indicated show shows whether means true false yes zero one two three four five first second third last other');
const EMPTY_WORDS = new Set([...BARE_WORDS, ...contentWords('no ok result tool output return returned response operation')]);

const token = key => String(key).replace(/~/g, '~0').replace(/\//g, '~1');

function resolve(root, reference) {
  if (typeof reference !== 'string' || !/^#(?:\/|$)/.test(reference)) return null;
  let node = root;
  for (const part of reference.slice(1).split('/').slice(1)) {
    const key = part.replace(/~1/g, '/').replace(/~0/g, '~');
    if (node === null || typeof node !== 'object' || !Object.hasOwn(node, key)) return null;
    node = node[key];
  }
  return { node, pointer: reference.slice(1) };
}

/** The schema at one place, together with its local $ref target and its allOf, anyOf and oneOf branches. */
export function expand(root, node, pointer = '', depth = 0, seen = new Set()) {
  if (!isObject(node) || depth > MAX_DEPTH || seen.has(node)) return [];
  seen.add(node);
  const found = [{ node, pointer }];
  const target = resolve(root, node.$ref);
  if (target) found.push(...expand(root, target.node, target.pointer, depth + 1, seen));
  for (const key of ['allOf', 'anyOf', 'oneOf']) {
    if (Array.isArray(node[key])) node[key].forEach((branch, index) => found.push(...expand(root, branch, `${pointer}/${key}/${index}`, depth + 1, seen)));
  }
  return found;
}

export function child(root, places, key) {
  const seen = new Set();
  return places.flatMap(({ node, pointer }) => {
    const { schema, at } = declared(node, key);
    return schema === undefined ? [] : expand(root, schema, `${pointer}/${at}`, 0, seen);
  });
}

/** The schema a node gives for one key, by name or for every other key. Patterns are not run, so a node that has them says nothing here. */
export function declared(node, key) {
  if (isObject(node.properties) && Object.hasOwn(node.properties, key)) return { schema: node.properties[key], at: `properties/${token(key)}` };
  return isObject(node.additionalProperties) && !node.patternProperties ? { schema: node.additionalProperties, at: 'additionalProperties' } : {};
}

export const items = (root, places) => places.flatMap(({ node, pointer }) => expand(root, node.items, `${pointer}/items`));

/** Names that are always required. A branch of anyOf or oneOf requires its names only when it applies. */
export const requiredNames = places => new Set(places.filter(({ pointer }) => !/\/(?:anyOf|oneOf)\//.test(pointer))
  .flatMap(({ node }) => Array.isArray(node.required) ? node.required : []).filter(name => typeof name === 'string'));

/** Named fields of an object schema, through nested objects but not into list items. */
export function fields(root) {
  const seen = new Set();
  const found = [];
  const visit = (places, depth, parentRequired) => {
    if (depth > MAX_DEPTH) return;
    const needed = parentRequired ? requiredNames(places) : new Set();
    const names = new Set(places.flatMap(({ node }) => isObject(node.properties) ? Object.keys(node.properties) : []));
    for (const name of names) {
      const inner = child(root, places, name);
      if (!inner.length) continue;
      found.push({ name, places: inner, pointer: inner[0].pointer, required: needed.has(name) });
      // A shared definition is entered once, however many fields point to it.
      const fresh = inner.filter(({ node }) => !seen.has(node));
      fresh.forEach(({ node }) => seen.add(node));
      visit(fresh, depth + 1, needed.has(name));
    }
  };
  visit(expand(root, root), 0, true);
  return found;
}

export const types = places => new Set(places.flatMap(({ node }) => node.type ?? []));

export function listedValues(places) {
  return [...new Set(places.flatMap(({ node }) => [...(Array.isArray(node.enum) ? node.enum : []), ...(Object.hasOwn(node, 'const') ? [node.const] : [])]))]
    .filter(value => value !== null);
}

export const describe = places => places.map(({ node }) => typeof node.description === 'string' ? node.description : '').join('\n').trim();

/**
 * What the contract says about a field: its own description, and any sentence of the tool description that names it.
 * A sentence about returned values counts too, but only for outcome fields that ask for it.
 */
export function saysAbout(name, places, toolText, { returned = false } = {}) {
  const near = sentences(toolText).filter(sentence => mentions(sentence, name) || (returned && /\b(?:returns?|results?|outputs?)\b|回傳|返回/iu.test(sentence)));
  return [describe(places), ...near].join('\n').trim();
}

/** Text about a field has to add something its name and generic schema words do not already say. */
export function addsMeaning(name, text, least = 2, empty = EMPTY_WORDS) {
  const known = contentWords(name);
  return [...contentWords(text)].filter(word => !known.has(word) && !empty.has(word) && !/^\d+$/.test(word)).length >= least;
}

const CONDITION = /\b(?:true|false|whether|if|when|unless|means?|indicat\w+|shows?)\b|是否|表示|代表|如果|若|當|时|時/iu;
const FLAG_NOUN = /\b(?:flag|boolean|bool|value|indicator)\b|旗標|布林/iu;

/** For a suspect: does the text say when the flag is set, as a condition or as a statement of its own? */
export const explainsFlag = (name, text) => addsMeaning(name, text, 1) && (CONDITION.test(text) || (!FLAG_NOUN.test(text) && addsMeaning(name, text, 3)));

// "queued", "FOUND" and "go" can be read as words. "E4", "PND" and 2 cannot. An empty string stands for "not given".
const isWord = value => typeof value === 'string' && (value === '' || /\p{Ll}{2}|\p{Lu}{4}|\p{Lo}|^(?:OK|YES|NO|ON|OFF|NEW)$/u.test(value));

/** The words the contract gives for one value, from a const branch or from text about the field. */
function wordsFor(value, places, text) {
  const branch = places.find(({ node }) => node.const === value && [node.description, node.title].some(words => typeof words === 'string'));
  const words = branch ? [branch.node.title, branch.node.description].filter(part => typeof part === 'string').join('. ') : clauseFor(text, value);
  return addsMeaning(String(value).slice(0, 200), words, 1) ? words : '';
}

export const valueIsExplained = (value, places, text) => isWord(value) || Boolean(wordsFor(value, places, text));

const isCount = name => /(?:^|[_\s-])(?:count|total|number)s?(?:$|[_\s-])|(?:Count|Total)$/.test(name) && !/code|status/i.test(name);
const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five'];
// Schema keywords whose text is data, not an explanation.
const DATA_KEYS = new Set(['type', 'format', 'pattern', 'const', 'enum', 'required', 'default', 'examples', 'name', '$ref', '$schema', '$id']);

/** Every string in a definition that could explain something, with its place: descriptions, titles, enumDescriptions and the like. */
export function proseAt(node, pointer = '') {
  if (typeof node === 'string') return [{ text: node, pointer }];
  if (node === null || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap((inner, index) => proseAt(inner, `${pointer}/${index}`));
  return Object.entries(node).flatMap(([key, inner]) => DATA_KEYS.has(key) && !isObject(inner) ? [] : proseAt(inner, `${pointer}/${token(key)}`));
}
const proseIn = node => proseAt(node).map(({ text }) => text);

/** The texts of one tool: everything it says, and what it says about the result as a whole. */
export const textsOf = tool => ({
  all: proseIn(tool).join('\n'),
  whole: [tool.title, tool.description, tool.outputSchema?.title, tool.outputSchema?.description].filter(text => typeof text === 'string').join('\n'),
});

const isKind = {
  null: value => value === null, boolean: value => typeof value === 'boolean', string: value => typeof value === 'string', number: value => typeof value === 'number',
  integer: value => Number.isInteger(value), array: Array.isArray, object: isObject,
};

/** Can this schema hold the value, judging by type, const, enum and its branches? */
export function allows(root, node, value, known = new Map()) {
  if (!isObject(node)) return node !== false;
  if (known.has(node)) return known.get(node);
  // A schema that refers to itself adds no condition of its own.
  known.set(node, true);
  const inner = branch => allows(root, branch, value, known);
  const target = resolve(root, node.$ref);
  const isAllowed = (!target || inner(target.node))
    && (node.type === undefined || [node.type].flat().some(kind => isKind[kind]?.(value) ?? true))
    && (!Object.hasOwn(node, 'const') || node.const === value) && (!Array.isArray(node.enum) || node.enum.includes(value))
    && (!Array.isArray(node.allOf) || node.allOf.every(inner))
    && ['anyOf', 'oneOf'].every(key => !Array.isArray(node[key]) || node[key].some(inner));
  known.set(node, isAllowed);
  return isAllowed;
}

/** Text of a branch that exists for this value only: { description, properties: { code: { const: 2 } } }. */
function branchText(node, name, value) {
  if (Array.isArray(node)) return node.map(inner => branchText(inner, name, value)).join(' ').trim();
  if (!isObject(node)) return '';
  const property = isObject(node.properties) && Object.hasOwn(node.properties, name) ? node.properties[name] : null;
  const only = property?.const ?? (property?.enum?.length === 1 ? property.enum[0] : undefined);
  const own = only === value ? [node.title, node.description].filter(text => typeof text === 'string') : [];
  return [...own, ...Object.values(node).map(inner => branchText(inner, name, value))].filter(Boolean).join(' ');
}

/** Text anywhere in the contract that could tell a reader what this value means. Doubtful text counts as text. */
function textAbout(value, name, places, { schema, texts, above }) {
  const least = typeof value === 'boolean' ? 1 : 2;
  const adds = (text, more = least) => addsMeaning(name, text, more, BARE_WORDS);
  const elsewhere = places.map(({ node }) => node.$ref).find(reference => typeof reference === 'string' && !resolve(schema, reference));
  if (elsewhere) return `see ${elsewhere}`;
  const own = [...places.flatMap(({ node }) => proseIn(node)), above].join(' ');
  if (adds(own)) return own;
  const branch = branchText(schema, name, value);
  if (adds(branch, 1)) return branch;
  const telling = [...contentWords(name)].filter(word => !EMPTY_WORDS.has(word));
  const written = String(value).slice(0, 200);
  const near = sentences(texts.all).filter(sentence => (mentions(sentence, name) || telling.some(word => contentWords(sentence).has(word))) && adds(sentence));
  const naming = sentences(typeof value === 'string' ? texts.all : texts.whole).filter(sentence => mentions(typeof value === 'boolean' ? sentence.toLowerCase() : sentence, written) && adds(sentence, 2));
  if (near.length || naming.length || typeof value === 'boolean') return [...new Set([...near, ...naming])].join(' ');
  return wordsFor(value, places, texts.all) || wordsFor(NUMBER_WORDS[value] ?? '', [], texts.all);
}

/**
 * Does the contract say anything about one returned value? "silent" means that no text could be connected to it.
 * Text is only quoted: whether it is right, clear or enough is for a client or a person to judge.
 */
export function explain(value, name, places, contract) {
  const listed = listedValues(places);
  const isBare = value !== null && (typeof value !== 'string' || (listed.length > 0 && listed.includes(value) && !isWord(value))) && !isCount(name);
  if (!isBare) return { silent: false, quote: listed.includes(value) ? String(value) : '' };
  const quote = textAbout(value, name, places, contract);
  return { silent: !quote, quote };
}
