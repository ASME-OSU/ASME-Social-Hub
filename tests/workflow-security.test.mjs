import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';

const dir=new URL('../.github/workflows/',import.meta.url);
const workflows=await Promise.all((await readdir(dir)).filter(f=>f.endsWith('.yml')).map(async name=>({name,text:await readFile(new URL(name,dir),'utf8')})));
// Split a workflow into steps: each starts at "      - " inside a job's steps list.
const steps=text=>text.replace(/^ *#.*\n/gm,'').split(/\n(?=      - )/).slice(1);
// Workflow- and job-level env blocks are indented 0-4 spaces; step env is deeper.
const shallowEnv=text=>[...text.matchAll(/^( {0,4})env:\n((?:\1  .+\n)+)/gm)].map(m=>m[2]).join('');

test('secrets are never set in workflow- or job-level env',()=>{
  for(const {name,text} of workflows) assert.doesNotMatch(shallowEnv(text),/secrets\./,`${name} exposes a secret to every step`);
});

test('SECRETS_ADMIN_PAT reaches only the token refresh steps',()=>{
  for(const {name,text} of workflows) for(const step of steps(text)) {
    if(!step.includes('SECRETS_ADMIN_PAT')) continue;
    assert.equal(name,'run.yml');
    assert.match(step,/name: (Check token refresh credentials|Refresh Instagram token)\n/,`unexpected step:\n${step}`);
  }
});

test('dependency installs never run package install scripts',()=>{
  for(const {name,text} of workflows) for(const line of text.match(/npm ci.*/g)||[]) assert.match(line,/--ignore-scripts/,name);
});

test('third-party actions are pinned to full commit SHAs',()=>{
  for(const {name,text} of workflows) for(const [,ref] of text.matchAll(/uses: ([^\s#]+)/g)) {
    if(ref.startsWith('./')) continue;
    assert.match(ref,/^[\w.-]+\/[\w.-]+(?:\/[\w./-]+)?@[0-9a-f]{40}$/,`${name}: ${ref}`);
  }
});

test('the campaign issue importer cannot deploy Pages itself',()=>{
  const {text}=workflows.find(w=>w.name==='issue-campaign.yml');
  const importJob=text.slice(text.indexOf('  import:'),text.indexOf('  publish:'));
  assert.doesNotMatch(importJob,/pages: write|id-token: write/);
  assert.doesNotMatch(text.slice(0,text.indexOf('jobs:')),/write/);
  assert.match(importJob,/git pull --rebase --no-edit origin main/);
});
