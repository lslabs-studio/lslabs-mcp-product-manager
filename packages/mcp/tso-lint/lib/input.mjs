import { createHash } from 'node:crypto';
import fs from 'node:fs';

/** A problem with what the user passed in. The CLI prints the message and exits with 2. */
export class InputError extends Error {}

export const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);

const MAX_LEVELS = 100;

function assertShallow(file, value) {
  let level = [value];
  for (let depth = 0; level.length; depth += 1) {
    if (depth > MAX_LEVELS) throw new InputError(`${file} is nested more than ${MAX_LEVELS} levels deep`);
    level = level.flatMap(item => item !== null && typeof item === 'object' ? Object.values(item) : []);
  }
}

/** Windows PowerShell 5.1 writes UTF-16 when a command is redirected to a file. */
function decode(bytes) {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(encoding).decode(bytes);
}

export function readJson(file) {
  let text;
  try {
    text = decode(fs.readFileSync(file === '-' ? 0 : file));
  } catch (cause) {
    throw new InputError(`Cannot read ${file}: ${cause.code ?? cause.message}`, { cause });
  }
  if (!text.trim()) throw new InputError(`${file} is empty`);
  let value;
  try {
    value = JSON.parse(text);
  } catch (cause) {
    throw new InputError(`${file} is not valid JSON: ${cause.message}`, { cause });
  }
  assertShallow(file, value);
  return value;
}

function listFrom(value) {
  if (Array.isArray(value)) return value;
  if (!isObject(value)) return null;
  if (isObject(value.error)) throw new InputError(`This is a JSON-RPC error, not a tools/list result: ${value.error.message ?? value.error.code}`);
  if (Array.isArray(value.tools)) return value.tools;
  if (isObject(value.result)) return listFrom(value.result);
  return typeof value.name === 'string' ? [value] : null;
}

/** Accepts a tools/list result, its JSON-RPC envelope, an array of tools, or one tool. */
export function toolsFrom(value) {
  const tools = listFrom(value);
  if (!tools) throw new InputError('Expected a tools/list result: { "tools": [ ... ] }, an array of tools, or one tool');
  if (!tools.length) throw new InputError('The tools/list result has no tools');
  tools.forEach((tool, index) => {
    if (!isObject(tool)) throw new InputError(`tools[${index}] is not an object`);
    if (typeof tool.name !== 'string' || !tool.name) throw new InputError(`tools[${index}] has no name`);
    if (tool.description !== undefined && typeof tool.description !== 'string') throw new InputError(`tools[${index}] (${tool.name}): description must be a string`);
  });
  const cursor = value.nextCursor ?? value.result?.nextCursor;
  const warnings = cursor ? ['This is one page of a longer list (nextCursor is set). Join every page first, or neighbours will be missed.'] : [];
  return { tools, warnings };
}

export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (!isObject(value)) return JSON.stringify(value) ?? 'null';
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
}

export const digest = value => `sha256:${createHash('sha256').update(canonical(value)).digest('hex')}`;
