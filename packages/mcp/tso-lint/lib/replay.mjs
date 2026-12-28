import { isDeepStrictEqual } from 'node:util';
import { digest, InputError, isObject } from './input.mjs';

export const CONTRACT_READER = 'tso-lint contract reader, no model';
const EVIDENCE = ['verified', 'unknown', 'contradicted'];
const AXES = ['task_fit', 'call_result'];
const STAGES = new Map(Object.entries({
  decision: 'selection', call_count: 'selection', tool: 'selection', allowed_tool: 'selection', reference_listed: 'selection',
  arguments: 'arguments', label: 'interpretation', write_count: 'state', state_changed: 'state',
}));
// A definition cannot prove its own claims about behaviour.
const SELF_CLAIM = [
  /(?:readOnly|destructive|idempotent|openWorld)Hint/, /#\/(?:result\/)?tools\//, /\btools\/list\b/, /(?:^|[\s/])tools[\w.-]*\.json\b/i,
  /\b(?:the|its|our|this) (?:tool )?(?:annotations?|description|inputSchema|outputSchema|definitions?)\b/i,
];
const isSelfClaim = reference => SELF_CLAIM.some(pattern => pattern.test(reference));

function need(condition, message) {
  if (!condition) throw new InputError(message);
}

/** Everything in a card that says what is right, on what evidence and for which tools. It is fixed before a run. */
export const expectationsOf = card => digest({
  task: card.task, locale: card.locale ?? null, evidence_gate: card.evidence_gate, checks: card.checks, tools: card.x_tso_lint?.tools ?? null,
});

function validateClaims(claims) {
  need(Array.isArray(claims) && claims.length, 'The card needs at least one claim in evidence_gate');
  for (const claim of claims) {
    need(EVIDENCE.includes(claim?.status), `evidence_gate status must be ${EVIDENCE.join(', ')}`);
    if (claim.status !== 'verified') continue;
    need(claim.evidence_ref, `"${claim.claim}" is verified but has no evidence_ref`);
    need(!isSelfClaim(String(claim.evidence_ref)), `"${claim.claim}" cites ${claim.evidence_ref}. A definition cannot verify what the tool does. Cite source code, a test or official documentation`);
  }
}

function validateChecks(checks) {
  need(Array.isArray(checks) && checks.length, 'The card has no checks');
  const ids = new Set();
  for (const check of checks) {
    need(typeof check?.id === 'string' && check.id && check.id !== '_about', 'Every check needs an id other than "_about"');
    need(!ids.has(check.id), `Duplicate check id ${check.id}`);
    ids.add(check.id);
    need(AXES.includes(check.axis), `${check.id}: axis must be ${AXES.join(' or ')}`);
    need(isObject(check.expected) && Object.keys(check.expected).length, `${check.id}: expected must list at least one value`);
    need(check.missing_names === undefined || isNames(check.missing_names), `${check.id}: missing_names must be a list of tool names`);
  }
}

const isNames = value => Array.isArray(value) && value.length > 0 && value.every(name => typeof name === 'string' && name);

export function validateCard(card) {
  need(isObject(card), 'The card is not a JSON object');
  need(card.tcc_version === '0.1', `Unsupported tcc_version ${JSON.stringify(card.tcc_version)}. This tool reads 0.1`);
  need(card.case_id && card.task && isObject(card.context), 'The card needs case_id, task and context');
  validateClaims(card.evidence_gate);
  validateChecks(card.checks);
  const extra = card.x_tso_lint;
  need(extra === undefined || isObject(extra), 'x_tso_lint must be an object');
  need(extra?.tools === undefined || isNames(extra.tools), 'x_tso_lint.tools must be a list of tool names');
  need(!extra?.lock || extra.lock === expectationsOf(card), `${card.case_id} changed after the card was locked. Undo the edit, or run "lock" on purpose and rerun both sides`);
}

/** Answers by check id. What a client did replaces what the contract reader worked out, which stays as an explanation. */
function merge(observations) {
  const merged = new Map();
  for (const source of observations) {
    need(isObject(source), 'An observation file must be a JSON object keyed by check id');
    const by = source._about?.observer === CONTRACT_READER ? 'definitions' : 'client';
    for (const [id, observed] of Object.entries(source)) {
      if (id === '_about') continue;
      need(merged.get(id)?.by !== by, `Two observation files both answer ${id}. Keep one of them`);
      const known = merged.get(id);
      const definition = by === 'definitions' ? observed : known?.observed;
      merged.set(id, by === 'definitions' && known ? { ...known, definition } : { observed, by, ...(definition && { definition }) });
    }
  }
  return merged;
}

function score(check, { observed = null, by = null, definition } = {}) {
  const expected = Object.entries(check.expected);
  const has = key => observed !== null && Object.hasOwn(observed, key);
  const wrong = expected.filter(([key, value]) => has(key) && !isDeepStrictEqual(value, observed[key])).map(([key]) => key);
  const missing = expected.filter(([key]) => !has(key)).map(([key]) => key);
  const status = wrong.length ? 'fail' : missing.length ? 'not_tested' : 'pass';
  const key = wrong[0] ?? missing[0] ?? expected[0][0];
  // Right, although the definition still fails this check: that may have been a guess.
  const isGuess = status === 'pass' && by === 'client' && expected.some(([name, value]) => Object.hasOwn(definition ?? {}, name) && !isDeepStrictEqual(value, definition[name]));
  return { ...check, status, observed, observed_by: by, stage: STAGES.get(key) ?? (check.axis === 'task_fit' ? 'selection' : 'result'), wrong, missing, ...(definition && { definition }), ...(isGuess && { may_be_guess: true }) };
}

function verdictOf(gate, checks) {
  if (gate === 'contradicted') return 'stopped';
  if (checks.some(check => check.status === 'fail')) return 'fail';
  return gate === 'verified' && checks.every(check => check.status === 'pass') ? 'pass' : 'incomplete';
}

/** One hand-written source makes the whole run a fixture. */
function modeOf(card, observations) {
  const modes = [card.context.mode ?? 'unknown', ...observations.map(source => source._about?.mode)].filter(mode => typeof mode === 'string' && mode !== 'definitions');
  return modes.includes('fixture') && modes[0] !== 'fixture' ? `${modes[0]}, with fixture data` : modes[0];
}

/** Compares observations with a card. Same statuses as the LS-Labs TCC v0.1 reference, plus the stage that broke. */
export function replay(card, observations) {
  validateCard(card);
  const merged = merge(observations);
  const versions = new Set(observations.map(source => source._about?.tools_ref).filter(Boolean));
  need(versions.size < 2, 'These files belong to other definitions than the ones given. Run the client again with the same definitions');
  const claims = card.evidence_gate.map(claim => claim.status);
  const gate = claims.includes('contradicted') ? 'contradicted' : claims.includes('unknown') ? 'unknown' : 'verified';
  const checks = card.checks.map(check => score(check, merged.get(check.id)));
  const known = new Set(card.checks.map(check => check.id));
  return {
    case_id: card.case_id, locale: card.locale, task: card.task, evidence_gate: gate, checks,
    verdict: verdictOf(gate, checks), mode: modeOf(card, observations), expectations: expectationsOf(card),
    locked: Boolean(card.x_tso_lint?.lock), unused: [...merged.keys()].filter(id => !known.has(id)),
  };
}
