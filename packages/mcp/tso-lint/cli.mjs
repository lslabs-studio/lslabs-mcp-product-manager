#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { SPEC_VERSIONS } from './lib/basis.mjs';
import { draftCards, lockCard } from './lib/cards.mjs';
import { checkTools } from './lib/check.mjs';
import { diffFiles } from './lib/diff.mjs';
import { InputError, readJson, toolsFrom } from './lib/input.mjs';
import { observe } from './lib/observe.mjs';
import { replay } from './lib/replay.mjs';
import { checkText, replayText, verifyText } from './lib/report.mjs';
import { printable } from './lib/text.mjs';
import { verify } from './lib/verify.mjs';

const HELP = `tso-lint · Find the requests lost in an MCP tool catalog change.

  diff    [bundle.json] [--k 1..20] [--strict] [--format text|json|markdown|html|repro|input]
          Or supply --before tools.json --after new.json --cases queries.json.
          Without files, try the example. Use --format input to get the editable fixture.
          With files, block on regressions, invalid labels and uncertainty. --strict also blocks existing failures.
          Text and JSON contain original input. Inspect every repro before sharing it.

  check   <tools.json> [--spec ${SPEC_VERSIONS.join('|')}] [--fail-on violation|suspect|never]
          Only broken MUST rules or a provably impossible input block by default. Suspects need verification.
  cards   <tools.json> --out <folder> [--tool <name>]
          Write task cards for the suspicious tools, with the right answers already fixed.
  lock    <card.json>
          Print the card with its expectations locked. Do this before the first run.
  replay  <card.json> [client.json...] [--tools <tools.json>] [--recording <recording.json>]
          Compare what happened with the card. client.json holds what your client did.
          With --tools, recorded results are also read the way those definitions explain them.
  verify  <card.json> --before-tools <file> --after-tools <file> [--recording <file>] [--after-recording <file>]
          [--before-client <file>] [--after-client <file>]
          Show whether a change repaired the failure. Use --after-recording when the server now returns something else.
  observe <card.json> <tools.json> [recording.json]
          Print the observations that replay --tools makes, for use in other tools.

check, replay and verify take --format text|json. Use - as a file name to read standard input.

Exit codes: 0 fine, 1 a failure, a contradicted claim or an unproven repair, 2 bad input, 3 nothing failed but something is not tested.
Runs offline. It never starts a server, calls a tool or follows text inside a definition.
`;

const FORMAT = { format: { type: 'string', default: 'text' } };
const file = { type: 'string' };
const print = text => process.stdout.write(text);
const printJson = value => print(`${JSON.stringify(value, null, 2)}\n`);

function oneOf(name, value, allowed) {
  if (!allowed.includes(value)) throw new InputError(`--${name} must be ${allowed.join(' or ')}`);
}

function show(format, result, asText) {
  oneOf('format', format, ['text', 'json']);
  if (format === 'json') printJson(result);
  else print(asText(result));
}

function check([source], { spec, format, 'fail-on': failOn }) {
  oneOf('fail-on', failOn, ['violation', 'suspect', 'never']);
  const { tools, warnings } = toolsFrom(readJson(source));
  const result = checkTools(tools, { spec, warnings });
  show(format, result, checkText);
  if (failOn === 'never') return 0;
  return result.findings.some(item => failOn === 'suspect' || item.level === 'MUST' || item.blocker) ? 1 : 0;
}

function cards([source], { out, tool }) {
  if (!out) throw new InputError('cards needs --out <folder>');
  const drafted = draftCards(toolsFrom(readJson(source)).tools, { tool }).map((card, index) => {
    const name = card.case_id.replace(/[^\w-]+/g, '_').slice(0, 80);
    return { card, target: path.join(out, `${String(index + 1).padStart(2, '0')}-${name}.card.json`) };
  });
  if (!drafted.length) {
    print('Nothing suspicious, so no cards were written. Use --tool <name> to draft cards for one tool.\n');
    return 0;
  }
  const taken = drafted.find(({ target }) => fs.existsSync(target));
  if (taken) throw new InputError(`${taken.target} already exists. Choose an empty folder`);
  try {
    fs.mkdirSync(out, { recursive: true });
    for (const { card, target } of drafted) fs.writeFileSync(target, `${JSON.stringify(card, null, 2)}\n`, { flag: 'wx' });
  } catch (cause) {
    throw new InputError(`Cannot write to ${out}: ${cause.code ?? cause.message}`, { cause });
  }
  print(drafted.map(({ target }) => `${printable(target)}\n`).join(''));
  return 0;
}

function lock([source]) {
  const card = readJson(source);
  const { lock: _old, ...extra } = card?.x_tso_lint ?? {};
  const open = card && { ...card, x_tso_lint: extra };
  replay(open, []);
  printJson(lockCard(open));
  return 0;
}

const readContract = (card, tools, recording) => observe(card, tools, recording ? readJson(recording) : undefined);

function observeFiles([card, tools, recording]) {
  printJson(readContract(readJson(card), toolsFrom(readJson(tools)).tools, recording));
  return 0;
}

function replayFiles([source, ...clients], { format, tools, recording }) {
  if (recording && !tools) throw new InputError('--recording needs --tools, because the definitions say what a result means');
  const card = readJson(source);
  const contract = tools ? [readContract(card, toolsFrom(readJson(tools)).tools, recording)] : [];
  const result = replay(card, [...contract, ...clients.map(readJson)]);
  show(format, result, replayText);
  return { pass: 0, incomplete: 3 }[result.verdict] ?? 1;
}

function verifyFiles([source], values) {
  const card = readJson(source);
  const [before, after] = ['before', 'after'].map(side => {
    const client = values[`${side}-client`];
    if (!values[`${side}-tools`]) throw new InputError(`verify needs --${side}-tools`);
    const { tools } = toolsFrom(readJson(values[`${side}-tools`]));
    const file = (side === 'after' && values['after-recording']) || values.recording;
    const recording = file ? readJson(file) : undefined;
    return { tools, recording, observations: [observe(card, tools, recording), ...(client ? [readJson(client)] : [])] };
  });
  const result = verify(card, before, after);
  show(values.format, result, verifyText);
  return { demonstrated: 0, open: 3 }[result.outcome] ?? 1;
}

const COMMANDS = {
  diff: { run: diffFiles, files: [0, 1], options: { ...FORMAT, k: file, before: file, after: file, cases: file, strict: { type: 'boolean' } } },
  check: { run: check, files: [1, 1], options: { ...FORMAT, spec: { type: 'string', default: SPEC_VERSIONS[0] }, 'fail-on': { type: 'string', default: 'violation' } } },
  cards: { run: cards, files: [1, 1], options: { out: file, tool: file } },
  lock: { run: lock, files: [1, 1], options: {} },
  observe: { run: observeFiles, files: [2, 3], options: {} },
  replay: { run: replayFiles, files: [1, Infinity], options: { ...FORMAT, tools: file, recording: file } },
  verify: { run: verifyFiles, files: [1, 1], options: { ...FORMAT, recording: file, 'after-recording': file, 'before-tools': file, 'before-client': file, 'after-tools': file, 'after-client': file } },
};

function main([name, ...args]) {
  if (!name || ['help', '--help', '-h'].includes(name)) {
    print(HELP);
    return name ? 0 : 2;
  }
  if (!Object.hasOwn(COMMANDS, name)) throw new InputError(`Unknown command ${name}. Run tso-lint --help`);
  const command = COMMANDS[name];
  let parsed;
  try {
    parsed = parseArgs({ args, options: command.options, allowPositionals: true });
  } catch (cause) {
    throw new InputError(cause.message, { cause });
  }
  const [least, most] = command.files;
  if (parsed.positionals.length < least || parsed.positionals.length > most) throw new InputError(`Wrong number of files for ${name}. Run tso-lint --help`);
  return command.run(parsed.positionals, parsed.values);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  // A stack overflow can only come from input that is far larger than any tool list.
  if (!(error instanceof InputError || error instanceof RangeError)) throw error;
  process.stderr.write(`tso-lint: ${printable(error.message).replace(/\s+/g, ' ').trim()}\n`);
  process.exitCode = 2;
}
