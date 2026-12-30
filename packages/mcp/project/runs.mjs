// Finds which stored results still describe the current designs, questions and runner.
import { join } from 'node:path';
import { backendOf,casesHash,designHashes,lookupKeys,lookupsOf,splitOf } from './compile.mjs';
import { normalize } from './grade.mjs';
import { questionKey } from '../prompts.mjs';
import { filesIn,parseFile,readOptional,stable } from './store.mjs';

export const runnerKey=({config:{runner}})=>runner.kind==='none'?'none':runner.kind+':'+runner.model;
export const devDir=project=>join(project.root,'runs','dev');
const testDir=project=>join(project.root,'runs','test');
const numberOf=name=>Number(name.match(/(\d+)(?:\.json)?$/)[1]);

export async function devRecords(project) {
  const names=await filesIn(devDir(project),/^(A|B|R\d+)-\d+\.json$/);
  names.sort((a,b)=>numberOf(a)-numberOf(b));
  return Promise.all(names.map(async name=>({name,...await parseFile(join(devDir(project),name))})));
}

export async function currentDev(project) {
  const hashes=designHashes(project),cases=casesHash(project,'dev'),runner=runnerKey(project);
  const latest={};
  for(const record of await devRecords(project)) {
    const fresh=record.complete&&record.designHash===hashes[record.design]&&record.casesHash===cases&&record.runner===runner;
    if(fresh) latest[record.design]=record;
  }
  return latest;
}

// True once the practice set holds a question that the first full practice run did not have.
export async function practiceExtended(project) {
  const first=(await devRecords(project)).find(r=>r.complete&&r.runner===runnerKey(project));
  if(!first) return false;
  const asked=new Set(first.rounds.flatMap(round=>round.rows.map(row=>row.id)));
  return splitOf(project,'dev').some(c=>!asked.has(c.id));
}

export async function verifications(project) {
  const names=await filesIn(testDir(project),/^v\d+$/);
  names.sort((a,b)=>numberOf(a)-numberOf(b));
  return Promise.all(names.map(async id=>{
    const dir=join(testDir(project),id),records={};
    const seal=await readOptional(join(dir,'seal.json'));
    for(const name of await filesIn(dir,/^(A|B|R\d+)\.json$/)) records[name.slice(0,-5)]=await parseFile(join(dir,name));
    return {id,dir,seal,records,summary:await readOptional(join(dir,'summary.json'))};
  }));
}
export const nextVerificationDir=(project,known)=>join(testDir(project),'v'+(Math.max(0,...known.map(v=>numberOf(v.id)))+1));

// What identifies a used question: its wording and the data it asks for.
const fingerprints=(project,lookups=lookupsOf)=>splitOf(project,'test').map(c=>({id:c.id,prompt:normalize(c.prompt),
  backend:lookups(c).length?stable(lookups(c)):null}));

export function sealFor(project,selected) {
  return {selected,runner:runnerKey(project),designs:designHashes(project),casesHash:casesHash(project,'test'),questions:fingerprints(project)};
}

// Runs where at least one question has a result somebody could have looked at.
const scored=known=>known.filter(({seal,records})=>seal&&Object.values(records).some(r=>r.rounds.some(round=>round.rows.some(row=>row.status!=='unknown'))));

const conditionsOf=question=>lookupKeys(question.backend?JSON.parse(question.backend):[]);

// Compares the current designs and held-out questions with every earlier verification. Content that is
// unchanged since then is fine. Anything else needs questions sharing no id, wording or conditions.
export function brokenSeal(project,known) {
  const designs=stable(designHashes(project)),testHash=casesHash(project,'test');
  const current=fingerprints(project).map(q=>({...q,conditions:conditionsOf(q)}));
  const reused=new Set(),changed=new Set(),runs=[];
  for(const {id,seal} of scored(known)) {
    const redesigned=stable(seal.designs)!==designs,rewritten=seal.casesHash!==testHash;
    if(!redesigned&&!rewritten) continue;
    const used=new Set(seal.questions.flatMap(q=>['id '+q.id,'prompt '+questionKey(q.prompt),...conditionsOf(q)]));
    const hits=current.filter(q=>['id '+q.id,'prompt '+questionKey(q.prompt),...q.conditions].some(key=>used.has(key)));
    if(!hits.length) continue;
    for(const {id:question} of hits) reused.add(question);
    if(redesigned) changed.add('工具設計');
    if(rewritten) changed.add('驗收題或它的測試資料');
    runs.push(id);
  }
  return runs.length?{questions:[...reused],changed:[...changed],runs}:null;
}

export const sealMessage=({questions,changed,runs})=>'這批驗收題已經看過成績，改過之後不能再當驗收題；要重新驗收請換一批新的題目（新的 id、新的參數組合）。'
  +'和驗收 '+runs.join('、')+' 相比，改過的是'+changed.join('、')+'。用過的題目：'+questions.join('、');

// The same designs and questions were verified before, so choosing again would mean choosing with the scores in view.
export function alreadyVerified(project,known) {
  const designs=stable(designHashes(project)),testHash=casesHash(project,'test'),runner=runnerKey(project);
  return scored(known).some(({seal})=>seal.runner===runner&&stable(seal.designs)===designs&&seal.casesHash===testHash);
}

export async function readSelection(project) {
  const selection=await readOptional(join(project.root,'selection.json'));
  if(!selection) return {selection:null,current:false};
  const current=stable(selection.designs)===stable(designHashes(project))
    &&selection.casesHash===casesHash(project,'dev')&&selection.runner===runnerKey(project);
  return {selection,current};
}

export function currentVerification(project,known,selected) {
  // Older seals stored only required calls. An unchanged project still owns its previous result.
  const seal=sealFor(project,selected);
  const expected=new Set([stable(seal),stable({...seal,questions:fingerprints(project,backendOf)})]);
  return known.findLast(v=>v.seal&&expected.has(stable({...v.seal,at:undefined,runs:undefined})))??null;
}
