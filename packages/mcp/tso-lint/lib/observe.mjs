import { isDeepStrictEqual } from 'node:util';
import { canonical, digest, InputError, isObject } from './input.mjs';
import { CONTRACT_READER, validateCard } from './replay.mjs';
import { allows, child, declared, describe, expand, explain, textsOf } from './schema.mjs';
import { namesInText } from './wording.mjs';

const MAX_DEPTH = 8;
const UNKNOWN = 'UNDETERMINED';

/** "told" is everything a reader could use to tell results apart. "silent" is a flag or code that no text speaks of. */
function note(reader, path, value, { silent = false, quote = '' } = {}) {
  reader[silent ? 'silent' : 'told'][path] = value;
  if (quote) reader.quotes.push(quote);
}

function readValue(reader, value, places, path, { nodes = [], above = '' } = {}) {
  if (Array.isArray(value)) return void note(reader, path, value);
  if (isObject(value)) {
    if (path.split('/').length > MAX_DEPTH) return void note(reader, path, value);
    for (const [key, inner] of Object.entries(value)) {
      const schemas = places.map(({ node }) => declared(node, key).schema).filter(schema => schema !== undefined);
      // What an inner object says about itself counts for its fields. The top level speaks of the whole result.
      readValue(reader, inner, child(reader.schema, places, key), `${path}/${key}`, { nodes: schemas, above: path ? describe(places) : '' });
    }
    return;
  }
  const { silent, quote } = explain(value, path.slice(path.lastIndexOf('/') + 1), places, { ...reader, above });
  if (nodes.length && !nodes.some(node => allows(reader.schema, node, value))) reader.outside.push(`${path} = ${JSON.stringify(value)}`);
  note(reader, path, value, { silent, quote });
}

function sameAsText(text, structured) {
  try {
    return isDeepStrictEqual(JSON.parse(text), structured);
  } catch {
    return false;
  }
}

/** Text next to structured content is usually a copy of it. Only content that adds something is kept. */
function readContent(reader, { content, structuredContent }) {
  const parts = Array.isArray(content) ? content : [];
  const text = parts.map(part => String(part?.text ?? '')).join('\n').trim();
  const isCopy = structuredContent !== undefined && parts.every(part => part?.type === 'text') && (!text || sameAsText(text, structuredContent));
  if (!isCopy) note(reader, 'content', parts, { quote: text });
}

function readCase(id, recorded, tools) {
  const tool = tools.find(item => item.name === recorded.tool);
  if (!tool) throw new InputError(`Recorded case ${id} names tool ${JSON.stringify(recorded.tool)}, which is not in the definitions`);
  const reader = { schema: tool.outputSchema, texts: textsOf(tool), tool: tool.name, told: {}, silent: {}, quotes: [], outside: [], fact: null };
  if (recorded.transport === 'timeout') {
    note(reader, 'no reply before the client gave up', true);
    return { ...reader, fact: 'TIMEOUT' };
  }
  const { result } = recorded;
  if (!isObject(result)) throw new InputError(`Recorded case ${id} has no result object. Use "transport": "timeout" when no reply came back`);
  const failed = result.isError === true;
  note(reader, 'isError', failed);
  const declared = isObject(tool.outputSchema);
  if (result.structuredContent !== undefined) readValue(reader, result.structuredContent, declared ? expand(tool.outputSchema, tool.outputSchema) : [], '');
  else if (declared && !failed) reader.outside.push('structuredContent is missing although outputSchema is declared');
  readContent(reader, result);
  return { ...reader, fact: failed ? 'ERROR' : null };
}

/**
 * Settles one label only where no reading is needed: the contract gives nothing to tell this result from another state,
 * the result breaks the contract, or the protocol itself names the state (isError, no reply).
 * Everything else is quoted and left to a client or a person. Text that looks like a meaning is never taken as one.
 */
function settle(item, cases) {
  const others = cases.filter(other => other.label !== item.label && other.tool === item.tool);
  const confused = others.filter(other => canonical(other.told) === canonical(item.told));
  const detail = {
    confused_with: confused.map(other => other.check.recorded_case), outside_contract: item.outside,
    not_explained: Object.keys(item.silent), definition_says: [...new Set(item.quotes)].join(' | '),
  };
  if (confused.length || item.outside.length) return { label: UNKNOWN, ...detail };
  return item.fact === item.label && !others.some(other => other.fact === item.fact) ? { label: item.label, ...detail } : detail;
}

function readLabels(checks, recording, tools) {
  const cases = checks.filter(check => check.recorded_case && Object.hasOwn(check.expected, 'label') && isObject(recording.cases[check.recorded_case]))
    .map(check => ({ check, label: check.expected.label, ...readCase(check.recorded_case, recording.cases[check.recorded_case], tools) }));
  // One kind of result gives nothing to tell it apart from.
  if (new Set(cases.map(item => item.label)).size < 2) return [];
  return cases.map(item => [item.check.id, settle(item, cases)]);
}

function readState(recorded) {
  const seen = {};
  if (isObject(recorded?.state) && Object.hasOwn(recorded.state, 'before') && Object.hasOwn(recorded.state, 'after')) {
    seen.state_changed = !isDeepStrictEqual(recorded.state.before, recorded.state.after);
  }
  if (Array.isArray(recorded?.writes)) seen.write_count = recorded.writes.length;
  return seen;
}

function readReferences(check, tools) {
  const tool = tools.find(item => item.name === check.definition_of);
  if (!tool) throw new InputError(`${check.id} is about ${check.definition_of}, which is not in the definitions`);
  const { missing, possible } = namesInText(tool, tools, check.missing_names);
  if (missing.length) return { reference_listed: false, missing };
  return possible.length ? { possible_names: possible } : { reference_listed: true };
}

/** Turns definitions and recorded results into observations for a card, without a model. */
export function observe(card, tools, recording = { cases: {} }) {
  validateCard(card);
  if (!isObject(recording?.cases)) throw new InputError('A recording needs a "cases" object keyed by case id');
  const observations = Object.fromEntries(readLabels(card.checks, recording, tools));
  for (const check of card.checks) {
    if (check.definition_of) {
      observations[check.id] = readReferences(check, tools);
      continue;
    }
    const state = readState(Object.hasOwn(recording.cases, check.recorded_case) ? recording.cases[check.recorded_case] : null);
    if (Object.keys(state).some(key => Object.hasOwn(check.expected, key))) observations[check.id] = { ...observations[check.id], ...state };
  }
  return { _about: { observer: CONTRACT_READER, mode: recording.mode ?? 'definitions', tools_ref: digest(tools), recording_ref: digest(recording) }, ...observations };
}
