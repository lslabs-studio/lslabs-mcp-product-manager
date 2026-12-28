// Runs every "$ node cli.mjs" command in the documents and compares the output that is printed below it.
// "node test/docs.mjs --write" puts the current output into the documents.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const DOCUMENTS = ['README.md', 'CHECKS.md', 'docs/before-after.md'];
const BLOCK = /```console\n([\s\S]*?)```/g;

function outputOf(command) {
  const [, ...args] = command.slice(2).split(' ');
  const result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' });
  if (![0, 1, 3].includes(result.status)) throw new Error(`${command}\n${result.stderr}`);
  return `${command}\n${result.stdout.trimEnd()}\n`;
}

export const current = text => text.replace(BLOCK, (_, body) => {
  const commands = body.split('\n').filter(line => line.startsWith('$ node cli.mjs '));
  return `\`\`\`console\n${commands.map(outputOf).join('\n')}\`\`\``;
});

export const documents = () => DOCUMENTS.map(name => {
  const file = `${root}${name}`;
  return { name, file, text: fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') };
});

if (process.argv.includes('--write')) for (const { file, text } of documents()) fs.writeFileSync(file, current(text));
