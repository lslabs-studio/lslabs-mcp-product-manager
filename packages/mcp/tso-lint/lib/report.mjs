import { printable } from './text.mjs';

const MAX_TASK = 160;
const MAX_ROW = 600;
const line = text => printable(text).replace(/\s+/g, ' ').trim();
const short = (text, most = MAX_TASK) => {
  const clean = line(String(text).slice(0, most * 10));
  return clean.length > most ? `${clean.slice(0, most)}...` : clean;
};
const rows = pairs => pairs.filter(([, value]) => value).map(([label, value]) => `    ${`${label}:`.padEnd(14)} ${short(value, MAX_ROW)}`);
const count = (number, noun) => `${number} ${noun}${number === 1 ? '' : 's'}`;

function findingText(item, index) {
  const label = item.kind === 'spec' ? `SPEC ${item.level}` : item.blocker ? 'CONTRADICTION' : 'SUSPECT';
  return [
    `${index + 1}. ${label}  ${short(item.tool)}  ${short(item.field, MAX_ROW)}  [${item.rule}]`,
    ...rows([
      ['Found', item.found], ['Confused with', item.neighbors.join(', ')], ['Task', item.task && short(item.task)], ['May cause', item.hypothesis],
      ['Change', item.change], ['Settle with', item.settled_by], ['Basis', `${item.basis.source}: ${item.basis.statement}. ${item.basis.url}`],
    ]),
  ].join('\n');
}

export function checkText({ spec, tools, warnings, findings, untested }) {
  const broken = findings.filter(item => item.kind === 'spec').length;
  const contradictions = findings.filter(item => item.blocker).length;
  const details = contradictions ? count(contradictions, 'contradiction') + ', ' : '';
  return [
    `Read ${count(tools, 'tool')} against MCP ${spec}: ${count(broken, 'specification finding')}, ${details}${count(findings.length - broken - contradictions, 'suspect')}.`,
    ...warnings.map(warning => `Warning: ${line(warning)}`),
    'No tool was called and no model was run. A suspect is a reason to test, not a measured failure.', '',
    ...findings.flatMap((item, index) => [findingText(item, index), '']),
    'Not tested from definitions alone:',
    ...untested.map(item => `  - ${line(item.reason)} (${item.tools.length === tools ? 'every tool' : line(item.tools.join(', '))})`), '',
  ].join('\n');
}

// A check that a client settled is worth more than one read from the definitions, so every report says which it was.
const settledBy = checks => {
  const read = checks.filter(check => check.observed_by === 'definitions' && (check.after ?? check.status) !== 'not_tested').map(check => check.id);
  return read.length ? [`Settled by reading definitions and recorded results, without a client: ${line(read.join(', '))}.`, ''] : [];
};

function checkRow({ id, status, stage, observed, definition, expected, wrong, missing, may_be_guess: isGuess }) {
  const seen = wrong.map(key => `${key} expected ${JSON.stringify(expected[key])}, saw ${JSON.stringify(observed[key])}`);
  const absent = status === 'not_tested' ? [`no observation of ${missing.join(', ')}`] : [];
  const { confused_with: confused = [], definition_says: says, possible_names: names = [] } = definition ?? {};
  const same = (status === 'fail' || isGuess) && confused.length ? [`${isGuess ? 'may be a guess, ' : ''}the definition does not set it apart from: ${confused.join(', ')}`] : [];
  const toRead = says || names.join(', ');
  const unread = status === 'not_tested' && toRead ? [`to read: "${short(toRead)}"`] : [];
  const detail = [...seen, ...same, ...absent, ...unread].join('; ');
  return `  ${status.padEnd(10)}  ${line(id).padEnd(16)}  ${stage.padEnd(14)}  ${line(detail)}`.trimEnd();
}

export function replayText(result) {
  return [
    `Card ${line(result.case_id)} (${line(result.mode)}): ${result.verdict}`, `Task: ${short(result.task)}`,
    `Evidence gate: ${result.evidence_gate}`, `Expectations: ${result.expectations}${result.locked ? ' (locked)' : ' (not locked)'}`, '',
    ...result.checks.map(checkRow),
    ...(result.unused.length ? ['', `Ignored observations with no matching check: ${line(result.unused.join(', '))}`] : []), '',
    ...settledBy(result.checks),
  ].join('\n');
}

export function verifyText(result) {
  const right = result.client_already_right;
  return [
    `Card ${line(result.case_id)} (${line(result.mode)}): repair ${result.outcome}${result.demonstrated && right.length ? ' in the definitions only' : ''}`, `Task: ${short(result.task)}`,
    `Expectations: ${result.expectations}${result.locked ? ' (locked)' : ' (not locked)'}, the same on both sides`, '', 'Changed in the definitions:',
    ...(result.contract.length ? result.contract.map(change => `  ${line(change.tool)}  ${line(change.field)}`) : ['  nothing']), '',
    ...(result.recorded.length ? [`Recorded results that differ: ${line(result.recorded.join(', '))}`, ''] : []),
    ...result.checks.map(check => `  ${check.change.padEnd(14)}  ${line(check.id).padEnd(16)}  ${check.stage.padEnd(14)}  ${check.before} -> ${check.after}`), '',
    ...settledBy(result.checks),
    ...(right.length ? [`The client was already right before the change: ${line(right.join(', '))}. The definitions improved, but this run shows no change in what the client does.`, ''] : []),
    ...(result.demonstrated ? ['This rests on one answer per check on each side. Repeat the runs to rule out luck.', ''] : []),
    ...(result.reasons.length ? [result.outcome === 'open' ? 'Still open:' : 'Why it is not demonstrated:', ...result.reasons.map(reason => `  - ${line(reason)}`), ''] : []),
  ].join('\n');
}
