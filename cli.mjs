#!/usr/bin/env node
import {existsSync} from 'node:fs';
import {connect} from './packages/mcp/connect.mjs';
import {make} from './packages/mcp/make.mjs';
import {isProjectCommand,projectUsage,runProjectCommand} from './packages/mcp/project/commands.mjs';
import {runTso} from './packages/mcp/tso-lint/lib/command.mjs';

const full=existsSync(new URL('./packages/labs.mjs',import.meta.url));
const labs=[
  'Optional labs in the full package',
  '  demo [--out DIR] · Run local API, discovery and AX examples.',
  '  build SOURCE [--task TASK] [--out DIR] · Analyze a file, folder or public URL.',
  '  lab [order.json] [--out DIR] · Replay a simulated retry.',
  '  timeline [pair.json | --example early|retry|approval|missing] [--format text|json|markdown|html|repro|input]',
  '  replay events.json[l] [--out DIR] · Check approval and read-back.',
  '  checkout order.json [--out DIR] · Check order details.',
  '  research https://frankfurter.dev/ --allow-live [--cases FILE] [--out DIR] · Uses network and Claude quota.'
];
const usage=[
  'MCP Product Manager 0.8.0-rc.1 · node cli.mjs COMMAND',
  '  inspect [DIR] · Find source leads for one useful task. Review the code before choosing.',
  '  adapt spec.json --out DIR · Wrap reviewed local app code with a Node or Python adapter.',
  '  prove DIR cases.json [--out report.json] · Exercise generated tools against independent answers.',
  '  connect openapi.json --get OPERATION_ID --out DIR · Generate a local MCP server for a running API.',
  '  connect openapi.json --list · Discover eligible public GET operations without calling them.',
  '  make brief.json --out DIR · Check a local, read-only snapshot over stdio.',
  '  tso --help · Inspect tool catalogs, compare shortlists or replay evidence.',
  '  install --to DIR · Copy the Skill only. No client settings changed.',
  ...(full?labs:[]),
  'Guided project workflow (Traditional Chinese)',
  ...projectUsage.filter(line=>!line.includes(' install '))
].join('\n');

async function main([cmd=full?'demo':'help',...args]) {
  if(['help','--help','-h'].includes(cmd)) {console.log(usage);return;}
  if(cmd==='connect') return connect(args);
  if(cmd==='inspect') return (await import('./packages/mcp/inspect.mjs')).inspect(args);
  if(cmd==='adapt') return (await import('./packages/mcp/adapt.mjs')).adapt(args);
  if(cmd==='prove') return (await import('./packages/mcp/prove.mjs')).prove(args);
  if(cmd==='make') return make(args);
  if(cmd==='tso') {process.exitCode=runTso(args);return;}
  if(isProjectCommand(cmd)) return runProjectCommand(cmd,args);
  if(!full) throw new Error('This Skill includes inspect, adapt, prove, connect, make, tso and the guided workflow. For labs use the full package.');
  const {runLab}=await import('./packages/labs.mjs');
  return runLab(cmd,args);
}
main(process.argv.slice(2)).catch(e=>{console.error('MCP Product Manager — '+e.message.replace(/(?!\n)[\p{Cc}\p{Cf}]/gu,' '));process.exitCode=1;});
