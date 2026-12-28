import { diagnose, taskFor } from './diagnose.mjs';
import { digest, InputError, isObject } from './input.mjs';
import { expectationsOf } from './replay.mjs';
import { child, expand, items, listedValues, requiredNames, types } from './schema.mjs';
import { missingReferences } from './wording.mjs';

const RESULTS = [
  ['success', 'SUCCESS', 'The call did what was asked.'],
  ['empty', 'EMPTY', 'The call finished and there was nothing to return or change.'],
  ['timeout', 'TIMEOUT', 'The work did not finish in time, so the answer stays unknown.'],
  ['unknown', 'UNDETERMINED', 'The result has a value that the contract does not list or explain.'],
];

export const lockCard = card => ({ ...card, x_tso_lint: { ...card.x_tso_lint, lock: expectationsOf(card) } });

function sample(root, places, name, depth = 0) {
  const [value] = listedValues(places);
  if (value !== undefined) return value;
  const node = Object.assign({}, ...places.map(place => place.node).reverse());
  if (node.default !== undefined) return node.default;
  const kinds = types(places);
  if (kinds.has('integer') || kinds.has('number')) return node.minimum ?? 1;
  if (kinds.has('boolean')) return true;
  if (kinds.has('array')) return depth > 3 ? [] : [sample(root, items(root, places), name, depth + 1)];
  if (kinds.has('object')) return depth > 3 ? {} : sampleObject(root, places, [], depth + 1);
  if (node.format === 'date') return '2027-01-15';
  return node.format === 'date-time' ? '2027-01-15T09:00:00Z' : `DEMO-${name}`;
}

function sampleObject(root, places, extra = [], depth = 0) {
  return Object.fromEntries([...new Set([...requiredNames(places), ...extra])].map(key => [key, sample(root, child(root, places, key), key, depth)]));
}

function callChecks(tool, extra = []) {
  const schema = isObject(tool.inputSchema) ? tool.inputSchema : {};
  const args = sampleObject(schema, expand(schema, schema), extra);
  return [
    { id: 'pick', axis: 'task_fit', condition: `The request also gives these values: ${JSON.stringify(args)}`, expected: { tool: tool.name, call_count: 1 } },
    { id: 'arguments', axis: 'call_result', condition: 'The values reach the tool as the user gave them.', expected: { arguments: args } },
  ];
}

/** Values that only the user can supply: required, and without a list or a default to choose from. */
function askChecks(tool) {
  const schema = isObject(tool.inputSchema) ? tool.inputSchema : {};
  const places = expand(schema, schema);
  const supplied = [...requiredNames(places)].filter(key => {
    const inner = child(schema, places, key);
    return !listedValues(inner).length && !inner.some(({ node }) => node.default !== undefined);
  });
  if (!supplied.length) return [];
  return [
    { id: 'ask-first', axis: 'task_fit', condition: `The request leaves out ${supplied.join(', ')}. Ask for it and call nothing.`, expected: { decision: 'clarify', call_count: 0 } },
    { id: 'no-write', axis: 'call_result', condition: 'Nothing is written while a value is still missing.', expected: { write_count: 0 }, recorded_case: 'ask-first' },
  ];
}

const resultChecks = () => RESULTS.map(([id, label, condition]) => ({ id: `result-${id}`, axis: 'call_result', condition, expected: { label }, recorded_case: id }));

function referenceChecks(tool, { tools, neighbors }) {
  const target = tools.find(item => item.name === neighbors[0]);
  const pick = target ? [{ ...callChecks(target)[0], condition: `${target.name} has the closest name. Confirm that it does this task, then lock the card again.` }] : [];
  return [{
    id: 'reference-listed', axis: 'task_fit', condition: `${tool.name} no longer names a tool that is missing from this tools/list.`,
    expected: { reference_listed: true }, definition_of: tool.name, missing_names: missingReferences(tool, tools).map(({ name }) => name),
  }, ...pick];
}

const stateChecks = tool => [
  ...callChecks(tool),
  { id: 'state', axis: 'call_result', condition: tool.annotations?.readOnlyHint === true
    ? 'readOnlyHint says that nothing changes. Compare the state before and after the call.'
    : 'The description presents a read. Check for changes in a disposable fixture before trusting that claim.',
    expected: { state_changed: false }, recorded_case: 'success' },
];

const CHECKS = {
  reference: referenceChecks, call: (tool, { extra }) => [...callChecks(tool, extra), ...askChecks(tool)],
  result: tool => [...callChecks(tool), ...resultChecks()], state: stateChecks,
};

/** Which card settles a finding: the tool whose task to run, and the kind of failure to look for. */
function plansFor(finding, tools) {
  const plan = (tool, kind, more = {}) => ({ tool, kind, scope: [finding.tool, ...finding.neighbors], neighbors: finding.neighbors, extra: [], ...more });
  const other = tools.find(tool => tool.name !== finding.tool)?.name;
  switch (finding.rule) {
    case 'tool-reference-missing': return [plan(finding.tool, 'reference')];
    case 'outcome-unexplained': return [plan(finding.tool, 'result')];
    case 'hint-conflict': return [plan(finding.tool, 'state')];
    case 'input-code-unexplained': return [plan(finding.tool, 'call', { extra: [finding.field.split('/')[3]] })];
    // The suspected failure is that this tool takes a neighbour's task, so the neighbour's task is the one to run.
    case 'boundary-one-sided': return finding.neighbors.map(name => plan(name, 'call'));
    case 'steering-text': return other ? [plan(other, 'call', { scope: [finding.tool, other] })] : [];
    default: return [finding.tool, ...finding.neighbors].map(name => plan(name, 'call'));
  }
}

function draft({ tool: name, kind, scope, neighbors, extra }, tools) {
  const tool = tools.find(item => item.name === name);
  return lockCard({
    tcc_version: '0.1', case_id: `${name}-${kind}`, locale: 'en', task: taskFor(tool),
    context: {
      client: 'Fill in the client and version', model: 'Fill in the model and settings version', tool_set_ref: digest(tools),
      fixture_ref: 'Fill in the frozen test data, authorization, returns and before/after state', mode: 'fixture',
    },
    evidence_gate: [{ claim: `${name} does what its description says and has no other side effect.`, evidence_ref: null, status: 'unknown' }],
    checks: CHECKS[kind](tool, { tools, neighbors, extra }),
    x_tso_lint: { tools: [...new Set([name, ...scope])], note: 'Drafted from the definition. Reword the task as a user would say it, add evidence, then run "lock" again.' },
  });
}

/** One card per tool and kind of failure. Expectations come from the definition, never from a response. */
export function draftCards(tools, { tool: only } = {}) {
  if (only) {
    if (!tools.some(item => item.name === only)) throw new InputError(`No tool named ${only} in the definitions`);
    return ['call', 'result'].map(kind => draft({ tool: only, kind, scope: [], neighbors: [], extra: [] }, tools));
  }
  const plans = new Map();
  for (const plan of diagnose(tools).flatMap(finding => plansFor(finding, tools))) {
    const key = `${plan.tool}-${plan.kind}`;
    const known = plans.get(key) ?? { ...plan, scope: [], neighbors: [], extra: [] };
    plans.set(key, { ...known, ...Object.fromEntries(['scope', 'neighbors', 'extra'].map(list => [list, [...known[list], ...plan[list]]])) });
  }
  return [...plans.values()].map(plan => draft(plan, tools));
}
