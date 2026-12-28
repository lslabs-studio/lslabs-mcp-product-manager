// Runs every structural check and attaches the lesson behind each finding.
import { CHECKS } from './catalog.mjs';
import { taskChecks } from './checks-tasks.mjs';
import { designChecks } from './checks-designs.mjs';
import { caseChecks } from './checks-cases.mjs';
import { runChecks } from './checks-runs.mjs';
import { forCheck,loadLessons } from './lessons.mjs';

const OWNER={'tasks.json':'tasks.first-single','operations.json':'design.tool-fields','fixtures.json':'cases.fixtures','cases.json':'cases.split'};

export async function check(project,{lessons}={}) {
  const known=lessons??(await loadLessons()).lessons;
  const raw=[
    ...project.problems.map(p=>({id:OWNER[p.file]??'design.tool-fields',severity:'error',where:p.file,message:p.message,fix:p.fix})),
    ...taskChecks(project),...designChecks(project),...caseChecks(project),...await runChecks(project)];
  const findings=raw.map(f=>{
    const {stage,why,fix}=CHECKS[f.id],ids=forCheck(known,f.id);
    return {id:f.id,severity:f.severity,where:f.where,message:f.message,why:f.why??why,fix:f.fix??fix,...(f.awaits?{awaits:f.awaits}:{}),stage,lesson:ids[0]??null,lessons:ids};
  });
  const pending=[['tasks','候選任務 tasks.json'],['operations','後端能力 operations.json'],['fixtures','測試資料 fixtures.json'],['cases','題庫 cases.json'],['designs','工具設計 designs/']]
    .filter(([key])=>!project[key].length).map(([,label])=>label);
  return {findings,pending,errors:findings.filter(f=>f.severity==='error').length,warnings:findings.filter(f=>f.severity==='warn').length};
}
