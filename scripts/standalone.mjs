#!/usr/bin/env node
import {pathToFileURL} from 'node:url';
import {writeFileSync} from 'node:fs';
import {standalone as inline} from '../packages/mcp/tso-lint/scripts/standalone.mjs';

export function standalone(payload) {
  return inline(payload,new URL('../packages/ax-replay/viewer/',import.meta.url));
}

function run() {
  const [path,...extra]=process.argv.slice(2);
  if (!path || !path.endsWith('.html') || extra.length) throw new Error('node scripts/standalone.mjs NEW-FILE.html');
  writeFileSync(path,standalone(),{flag:'wx'});
}

if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) try {
  run();
} catch(error) {
  console.error(error.code==='EEXIST'?'Output already exists. Choose a new path.':error.message);
  process.exitCode=1;
}
