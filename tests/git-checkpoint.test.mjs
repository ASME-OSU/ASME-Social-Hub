import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {gitCheckpoint} from '../scripts/git-checkpoint.mjs';
const exec=promisify(execFile);
const git=(cwd,...args)=>exec('git',args,{cwd}).then(r=>r.stdout.trim());

async function fixture() {
  const dir=await mkdtemp(path.join(tmpdir(),'checkpoint-'));
  const origin=path.join(dir,'origin.git'),runner=path.join(dir,'runner'),officer=path.join(dir,'officer');
  await exec('git',['init','-q','--bare','-b','main',origin]);
  await exec('git',['clone','-q',origin,runner]);
  for(const repo of [runner]) { await git(repo,'config','user.email','bot@example.invalid'); await git(repo,'config','user.name','bot'); }
  await mkdir(path.join(runner,'data/campaigns'),{recursive:true});
  await writeFile(path.join(runner,'data/campaigns/a.json'),'{"id":"a","status":"pending"}\n');
  await writeFile(path.join(runner,'data/campaigns/b.json'),'{"id":"b","title":"Old"}\n');
  await git(runner,'add','.');await git(runner,'commit','-qm','seed');await git(runner,'push','-q','origin','HEAD:main');
  await exec('git',['clone','-q',origin,officer]);
  await git(officer,'config','user.email','officer@example.invalid');await git(officer,'config','user.name','officer');
  const officerEdit=async(name,content)=>{await writeFile(path.join(officer,'data/campaigns',name),content);await git(officer,'commit','-qam','officer edit');await git(officer,'push','-q','origin','HEAD:main');};
  return {dir,origin,runner,officerEdit};
}

test('a checkpoint push survives an unrelated officer save that landed mid-run',async()=>{
  const f=await fixture();
  try {
    await f.officerEdit('b.json','{"id":"b","title":"New"}\n');
    const file=path.join(f.runner,'data/campaigns/a.json');
    await writeFile(file,'{"id":"a","status":"done"}\n');
    const result=await gitCheckpoint({root:f.runner,file,campaign:{id:'a'}});
    assert.equal(result.attempts,2);
    assert.match(await git(f.origin,'show','main:data/campaigns/b.json'),/New/);
    assert.match(await git(f.origin,'show','main:data/campaigns/a.json'),/done/);
  } finally { await rm(f.dir,{recursive:true,force:true}); }
});

test('a concurrent change to the same campaign stops for reconciliation and keeps the officer edit',async()=>{
  const f=await fixture();
  try {
    await f.officerEdit('a.json','{"id":"a","status":"pending","title":"Officer"}\n');
    const file=path.join(f.runner,'data/campaigns/a.json');
    await writeFile(file,'{"id":"a","status":"done"}\n');
    await assert.rejects(gitCheckpoint({root:f.runner,file,campaign:{id:'a'}}),/Campaign a changed on main during dispatch/);
    assert.match(await git(f.origin,'show','main:data/campaigns/a.json'),/Officer/);
    assert.equal(await git(f.runner,'status','--porcelain','--untracked-files=no'),'','no rebase left in progress');
  } finally { await rm(f.dir,{recursive:true,force:true}); }
});

test('the end-of-run persist step replays onto a moved main and never force-pushes',async()=>{
  const runner=await readFile(new URL('../.github/workflows/run.yml',import.meta.url),'utf8');
  const step=runner.slice(runner.indexOf('- name: Persist campaign state and site data'),runner.indexOf('- name: Report actionable failures'));
  assert.match(step,/git rebase FETCH_HEAD \|\| \{ git rebase --abort; exit 1; \}/);
  assert.doesNotMatch(step,/--force|-f /);
});
