import { canonical, digest, InputError, isObject } from './input.mjs';
import { CONTRACT_READER, replay } from './replay.mjs';

const CHANGE = {
  'fail>pass': 'fixed', 'pass>pass': 'held', 'fail>fail': 'still failing', 'pass>fail': 'regressed',
  'not_tested>fail': 'failing', 'not_tested>pass': 'newly tested', 'fail>not_tested': 'needs a reader',
};

function differences(a, b, path = '') {
  if (canonical(a) === canonical(b)) return [];
  if (!isObject(a) || !isObject(b)) return [path];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(key => differences(a[key], b[key], `${path}/${key}`));
}

function contractChanges(before, after) {
  const names = [...new Set([...before, ...after].map(tool => tool.name))];
  const pick = (list, name) => list.find(tool => tool.name === name) ?? null;
  return names.flatMap(name => differences(pick(before, name), pick(after, name)).map(field => ({ tool: name, field: field || '/' })));
}

/** Which recorded results differ between the sides, and which cases are no longer the same call. */
function recordingChanges(before, after) {
  const [first, second] = [before.recording?.cases ?? {}, after.recording?.cases ?? {}];
  const differ = [...new Set([...Object.keys(first), ...Object.keys(second)])].filter(id => canonical(first[id]) !== canonical(second[id]));
  const call = recorded => canonical([recorded?.tool, recorded?.arguments]);
  return { recorded: differ, moved: differ.filter(id => call(first[id]) !== call(second[id])) };
}

function assertSameSide(side, run) {
  const ref = digest(run.tools);
  for (const about of run.observations.map(source => source?._about)) {
    if (about?.tools_ref && about.tools_ref !== ref) throw new InputError(`The client file on the ${side} side was recorded with other definitions. Run the client again`);
  }
  return ref;
}

/** Client files that do not say which definitions the client saw. They could come from any version. */
const unsigned = run => run.observations.some(({ _about: about }) => about?.observer !== CONTRACT_READER && !about?.tools_ref);

const mustCall = check => check.expected.call_count > 0;

function reasonsAgainst({ card, checks, contract, recorded, moved, after, unsignedSides }) {
  const against = [];
  const open = [];
  const ids = status => checks.filter(check => check.after === status).map(check => check.id).join(', ');
  const unread = checks.filter(check => check.change === 'needs a reader').map(check => check.id).join(', ');
  if (unread) open.push(`No longer failing, but not answered either: ${unread}. Show a client or a person the recorded result with each definition, and put both answers in client files.`);
  else if (!checks.some(check => check.change === 'fixed')) against.push('No check went from fail to pass.');
  if (ids('fail')) against.push(`Failing after the change: ${ids('fail')}.`);
  // The definition or the server has to cause the difference. Another run of the client on the same input is only another run.
  const unmoved = checks.filter(check => check.change === 'fixed' && !recorded.includes(check.recorded_case)).map(check => check.id).join(', ');
  if (!contract.length && unmoved) against.push(`The definitions are identical on both sides, and so is what was recorded for: ${unmoved}.`);
  if (moved.length) against.push(`Recorded as a different call on each side: ${moved.join(', ')}. Record the same tool and arguments.`);
  const { tools: scope, lock } = card.x_tso_lint ?? {};
  const outside = scope ? [...new Set(contract.filter(change => !scope.includes(change.tool)).map(change => change.tool))] : [];
  if (outside.length) against.push(`Tools outside this card changed too: ${outside.join(', ')}. Change one thing at a time.`);
  const mixed = checks.filter(check => check.change === 'not comparable').map(check => check.id).join(', ');
  if (mixed) open.push(`Not observed in the same way on both sides: ${mixed}. Run the client on both sides, or on neither.`);
  const guessed = checks.filter(check => check.may_be_guess).map(check => check.id).join(', ');
  if (guessed) open.push(`Right after the change, but the new definition still fails: ${guessed}. The answer may have been a guess.`);
  if (ids('not_tested')) open.push(`Not tested after the change: ${ids('not_tested')}.`);
  if (!card.checks.some(mustCall)) open.push('No check in this card must make a call, so refusing every request would pass. Add one.');
  if (unsignedSides) open.push(`The client file on the ${unsignedSides} side does not say which definitions the client saw. Add "_about": { "tools_ref": ... } with the tools_ref that "check --format json" prints for them.`);
  if (!lock) open.push('The card is not locked, so nothing shows that its answers were fixed before the runs. Run "lock".');
  if (!scope) open.push('The card does not say which tools it covers. List them in x_tso_lint.tools.');
  if (after.evidence_gate === 'contradicted') against.push('The evidence contradicts a claim on this card. Correct the claim first.');
  if (after.evidence_gate === 'unknown') open.push('The evidence gate is unknown. Checks alone cannot settle authorization, preconditions or side effects.');
  return { against, open };
}

/** A definition read on one side and a client run on the other are two different tests, not a before and an after. */
function compareCheck(check, next) {
  const mixed = check.observed_by && next.observed_by && check.observed_by !== next.observed_by;
  const change = mixed ? 'not comparable' : CHANGE[`${check.status}>${next.status}`] ?? 'not tested';
  return { id: check.id, stage: next.status === 'pass' ? check.stage : next.stage, before: check.status, after: next.status, observed_by: next.observed_by, change, recorded_case: check.recorded_case, ...(next.may_be_guess && { may_be_guess: true }) };
}

/** Checks a client passed on both sides, when only the reading of the definitions improved. The client did not need the repair. */
function alreadyRight(checks) {
  const fixed = checks.filter(check => check.change === 'fixed');
  if (!fixed.length || fixed.some(check => check.observed_by === 'client')) return [];
  return checks.filter(check => check.change === 'held' && check.observed_by === 'client').map(check => check.id);
}

/** Same card, two sides. A repair counts only when failures turn into passes and nothing else gives way. */
export function verify(card, before, after) {
  const refs = { before: assertSameSide('before', before), after: assertSameSide('after', after) };
  const first = replay(card, before.observations);
  const second = replay(card, after.observations);
  if (/^sha256:/.test(card.context.tool_set_ref) && card.context.tool_set_ref !== refs.before) {
    throw new InputError('The card was written for other definitions than the ones on the before side');
  }
  const checks = first.checks.map((check, index) => compareCheck(check, second.checks[index]));
  const contract = contractChanges(before.tools, after.tools);
  const { recorded, moved } = recordingChanges(before, after);
  const { against, open } = reasonsAgainst({
    card, checks, contract, recorded, moved, after: second, unsignedSides: [['before', before], ['after', after]].filter(([, run]) => unsigned(run)).map(([side]) => side).join(' and the '),
  });
  const outcome = against.length ? 'not demonstrated' : open.length ? 'open' : 'demonstrated';
  return { case_id: card.case_id, task: card.task, mode: first.mode, expectations: first.expectations, locked: first.locked, refs, contract, recorded, checks, outcome, demonstrated: outcome === 'demonstrated', client_already_right: alreadyRight(checks), reasons: [...against, ...open] };
}
