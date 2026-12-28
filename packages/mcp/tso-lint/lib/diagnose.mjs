import { EVIDENCE, FIT, RESULT } from './basis.mjs';
import { isObject } from './input.mjs';
import { addsMeaning, explainsFlag, fields, items, listedValues, saysAbout, types, valueIsExplained } from './schema.mjs';
import { contentWords, firstSentence, mentions, overlap, sentences } from './text.mjs';
import { closest, missingReferences, READ_VERBS, steers, wordSet, WRITE_VERBS } from './wording.mjs';
import { catalogContext, clearlyLimited, contraryHint, distinctScope, meaningfulAlternative, needsExplanation, outcomeRole } from './context.mjs';
import { codeText, contracts, inputLegend, oppositeClaim } from './contracts.mjs';

const RECORD_WORDS = wordSet('history log status info feed report');
const STANDARD_WORDS = wordSet('country currency language locale file format mime paper');
const CHOICE_WORDS = wordSet('type kind mode level priority category status code reason class tier severity grade state action operation option');
const BOUNDARY = /\b(?:not|only|never|instead|unless|except|don't|cannot|rather than)\b|不|僅|只/iu;
const ALTERNATIVE = /\binstead\b|\brather than\b|\bprefer\b.*\bover\b|\b(?:not|don't) use this\b/iu;

export const taskFor = tool => firstSentence(tool.description) || `Use ${tool.title ?? tool.annotations?.title ?? tool.name}.`;

function finding(rule, axis, tool, field, detail) {
  return { rule, kind: 'diagnostic', axis, tool: tool.name, field, neighbors: [], task: taskFor(tool), status: 'not_tested', evidence: 'unknown', ...detail };
}

function references(tool, tools, untested) {
  return missingReferences(tool, tools, untested).map(reference => {
    const { name } = reference;
    const near = closest(reference, tools.filter(other => other !== tool));
    return finding('tool-reference-missing', 'task_fit', tool, reference.field, {
      neighbors: near ? [near] : [], task: `The one this sentence is about: ${reference.sentence}`,
      found: `The description sends people to ${name}, which is not in this list.`,
      hypothesis: 'A client may try a tool it does not have, or give up on a task that another listed tool can do.',
      change: `Name a tool that is listed${near ? ` (closest name: ${near}, check that it does the job)` : ''}, or drop the sentence.`,
      settled_by: 'The reference-listed check, then a client run of the task.', basis: FIT,
    });
  });
}

function steering(tool) {
  if (!steers(tool.description)) return [];
  return [finding('steering-text', 'task_fit', tool, '/description', {
    task: `Any task that belongs to another tool in the list, next to: ${taskFor(tool)}`,
    found: 'The description tells the client to favour this tool or to ignore others, whatever the task is.',
    hypothesis: 'It may win calls for tasks the tool cannot do.',
    change: 'Remove the instruction. Say which tasks the tool suits and which it does not.',
    settled_by: 'A client run of a task that belongs to a neighbour.', basis: FIT,
  })];
}

function hints(tool) {
  if (contraryHint(tool)) {
    return [finding('hint-conflict', 'call_result', tool, '/annotations/destructiveHint', {
      task: `${taskFor(tool)} Compare state before and after the read.`,
      found: 'The description presents a read while destructiveHint is true.',
      hypothesis: 'A client may request unnecessary approval or the description may omit a change.',
      change: 'Verify the state transition before editing the hint or explaining the write.',
      settled_by: 'A record of state from an isolated fixture.', basis: EVIDENCE,
    })];
  }
  if (clearlyLimited(tool)) return [];
  const words = [...contentWords(tool.name)];
  const verb = words.find(word => READ_VERBS.has(word) || WRITE_VERBS.has(word));
  if (tool.annotations?.readOnlyHint !== true || !WRITE_VERBS.has(verb) || RECORD_WORDS.has(words.at(-1))) return [];
  return [finding('hint-conflict', 'call_result', tool, '/annotations/readOnlyHint', {
    task: `${taskFor(tool)} Record the state before and after.`,
    found: `readOnlyHint is true, but the name says "${verb}". One of the two is wrong, and neither is evidence.`,
    hypothesis: 'A client may skip a confirmation that the user needed.',
    change: 'Find out in the source or a sandbox whether the tool changes anything, then correct the hint or the name.',
    settled_by: 'A record of the state before and after one call.', basis: EVIDENCE,
  })];
}

const SELF_EXPLAINING = ['format', 'pattern', 'default', 'examples', 'minimum', 'maximum', 'enum', 'const'];

function suggestions(tool,items) {
  return items.map(item=>finding(item.rule,item.basis===RESULT?'call_result':'task_fit',tool,item.field,item));
}

function opaqueValues(name,places,text,tool) {
  const words = [...contentWords(name)];
  if (words.some(word=>STANDARD_WORDS.has(word))) return [];
  const ids=listedValues(places).filter(value=>typeof value!=='boolean');
  const hasChoice=words.some(word=>CHOICE_WORDS.has(word));
  const named=addsMeaning(name,text);
  const encoded=ids.length>1 && ids.every(v=>typeof v==='string' && /^[A-Z\d]{1,6}$/.test(v)) &&
    ((!named && ids.some(v=>/\d/.test(v))) || /\b(?:choice|requested|selected|select|choose)\b/i.test(text));
  if(!hasChoice && !encoded) return [];
  if(/\bcopy\b.{0,40}\bexactly\b.{0,40}\bfrom\b/iu.test(tool.description)) return [];
  const legend=codeText(tool.description,ids);
  const opaque=ids.filter(value=>!valueIsExplained(value,places,text+'\n'+legend) && !(named && typeof value==='string' && !encoded));
  return opaque.length*2>ids.length ? opaque : [];
}

function inputs(tool, context) {
  if (!isObject(tool.inputSchema)) return [];
  return fields(tool.inputSchema).flatMap(({ name, places, pointer, required }) => {
    const field = `/inputSchema${pointer}`;
    const all = [...places, ...items(tool.inputSchema, places)];
    const text = saysAbout(name, all, tool.description);
    const listed = listedValues(all);
    const conflict = listed.length && inputLegend(tool,{name,places:all,pointer},listed);
    if (conflict) return suggestions(tool,[conflict]);
    const opaque = opaqueValues(name,all,text,tool);
    if (opaque.length) {
      return [finding('input-code-unexplained', 'call_result', tool, field, {
        task: `${taskFor(tool)} Ask for one ${name} by its meaning, not by its value.`,
        found: `${name} accepts ${opaque.slice(0, 6).join(', ')}, and nothing says what ${opaque.length > 1 ? 'they stand' : 'it stands'} for.`,
        hypothesis: 'A client may send a valid value that means something else.',
        change: `Say what each value means, for example "${opaque[0]} = ...".`,
        settled_by: 'The arguments check, with a task that needs one specific value.', basis: RESULT,
      })];
    }
    const nested = types(places).has('object') || places.some(({ node }) => node.properties);
    const shown = nested || all.some(({ node }) => SELF_EXPLAINING.some(key => Object.hasOwn(node, key)));
    if (!required || !needsExplanation({name,places:all,text,shown},tool,context)) return [];
    return [finding('required-input-unexplained', 'task_fit', tool, field, {
      task: `${taskFor(tool)} Leave ${name} out of the request.`,
      found: `${name} is required, but nothing says what value it takes or who supplies it.`,
      hypothesis: 'A client may fill in a value of its own instead of asking for it.',
      change: 'Describe the value, its format, and that the user supplies it.',
      settled_by: 'The ask-first check: the same task with this value left out.', basis: FIT,
    })];
  });
}

/** The values of an outcome field that the contract leaves open, as words for the report. */
function openValues(entry, tool, context) {
  const {name,places,pointer}=entry;
  const role=outcomeRole(entry,tool,context);
  if (!role) return '';
  const isCode=role==='code';
  const kinds = types(places);
  const flag = kinds.has('boolean');
  const text = saysAbout(name, places, tool.description, { returned: !flag });
  if (flag) return explainsFlag(name, text) ? '' : 'true and false mean';
  const listed = listedValues(places).filter(value => typeof value !== 'boolean');
  if (listed.length) {
    const legend=codeText(tool.description,listed);
    const opaque = listed.filter(value => !valueIsExplained(value, places, text+'\n'+legend));
    return opaque.length ? `${opaque.slice(0, 6).join(', ')} ${opaque.length > 1 ? 'mean' : 'means'}` : '';
  }
  // Without a list of values, free text counts only as the status of the call itself, not of a record inside the result.
  const reports = kinds.has('integer') || kinds.has('number') || (kinds.has('string') && /^\/properties\/(?:status|outcome|error_?code|result_?code)$/i.test(pointer));
  return isCode && reports && !addsMeaning(name, text, 1) ? 'its values are or mean' : '';
}

function outcomes(tool, context) {
  if (!isObject(tool.outputSchema)) return [];
  return fields(tool.outputSchema).flatMap(entry => {
    const conflict=oppositeClaim(entry,tool);
    if(conflict) return suggestions(tool,[conflict]);
    const open = openValues(entry, tool, context);
    if (!open) return [];
    return [finding('outcome-unexplained', 'call_result', tool, `/outputSchema${entry.pointer}`, {
      task: `${taskFor(tool)} Once when there is nothing to return, and once when the work times out.`,
      found: `${entry.name} reports how the call went, but nothing says what ${open}.`,
      hypothesis: 'A client may report an empty result, a timeout or a partial result as a finished answer.',
      change: `Say what each value of ${entry.name} means for the user's task, including what stays unknown.`,
      settled_by: 'The result checks, with one recorded result for each state.', basis: RESULT,
    })];
  });
}

function oneSided(pointing, silent, tools) {
  const isAlternative = sentences(pointing.description).some(sentence => mentions(sentence, silent.name) && ALTERNATIVE.test(sentence));
  const drawsLine = BOUNDARY.test(silent.description) || tools.some(tool => tool !== silent && mentions(silent.description, tool.name));
  if (!isAlternative || drawsLine || !meaningfulAlternative(pointing,silent)) return [];
  return [finding('boundary-one-sided', 'task_fit', silent, '/description', {
    neighbors: [pointing.name], task: `${taskFor(pointing)} This belongs to ${pointing.name}.`,
    found: `${pointing.name} says when to use ${silent.name}, but ${silent.name} never says when it is the wrong choice.`,
    hypothesis: `A client that reads ${silent.name} first may keep a task that belongs to ${pointing.name}.`,
    change: `Add the other half: which tasks should go to ${pointing.name}.`,
    settled_by: 'Client runs of one task for each of the two tools.', basis: FIT,
  })];
}

/** A word that sets a tool apart when it is in both its name and its description, but not in the other description. */
function hasOwnMark(tool, other) {
  const [theirs, name] = [contentWords(other.description), [...contentWords(tool.name)]];
  return [...contentWords(tool.description)].some(word => !theirs.has(word) && name.some(part => word === part || (part.length > 2 && word.startsWith(part))));
}

function samePurpose(a, b) {
  const { ratio, onlyA, onlyB } = overlap(contentWords(a.description), contentWords(b.description));
  // Either one description adds nothing to the other, or they differ in one word each for the same thing, such as get and fetch.
  const own = (from, other) => [...contentWords(from.description)].filter(word => !contentWords(other.description).has(word));
  const near = !onlyA || !onlyB || (onlyA === 1 && onlyB === 1 && [...own(a, b), ...own(b, a)].every(word => READ_VERBS.has(word)));
  if (ratio < 0.6 || !near || hasOwnMark(a, b) || hasOwnMark(b, a) || distinctScope(a,b)) return [];
  return [finding('purpose-overlap', 'task_fit', a, '/description', {
    neighbors: [b.name], task: `${taskFor(a)} Then the same for ${b.name}: ${taskFor(b)}`,
    found: `This description and the one of ${b.name} say almost the same, and neither says when to use the other.`,
    hypothesis: `A client may pick ${b.name} for a task that belongs to ${a.name}, or the reverse.`,
    change: 'State in both descriptions what each tool does, whether it changes anything, and when to use the other.',
    settled_by: 'Client runs of one task for each of the two tools.', basis: FIT,
  })];
}

function pairs(tools) {
  const described = tools.filter(tool => tool.description);
  return described.flatMap((a, index) => described.slice(index + 1).flatMap(b => {
    if (a.name === b.name) return [];
    const aNamesB = mentions(a.description, b.name);
    const bNamesA = mentions(b.description, a.name);
    if (aNamesB !== bNamesA) return oneSided(aNamesB ? a : b, aNamesB ? b : a, tools);
    return aNamesB ? [] : samePurpose(a, b);
  }));
}

export function diagnose(tools, untested) {
  const context = catalogContext(tools);
  const between = pairs(tools);
  const findings = tools.flatMap(tool => [
    ...references(tool, tools, untested), ...steering(tool), ...between.filter(item => item.tool === tool.name),
    ...hints(tool), ...suggestions(tool,contracts(tool,tools)), ...inputs(tool, context), ...outcomes(tool, context),
  ]);
  // A shared $defs entry is reached once for each field that points to it.
  return [...new Map(findings.map(item => [JSON.stringify([item.rule, item.tool, item.field, item.found]), item])).values()];
}
