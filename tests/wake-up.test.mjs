import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pendingDeadlines,nextWakeUp,wakeUpDecision,waitDuration,waitAndDispatch,WAKE_UP_HORIZON_MS} from '../scripts/wake-up.mjs';

const now=Date.parse('2026-12-10T12:00:00Z');
const hours=h=>new Date(now+h*3600000).toISOString();
const campaign=(id,channels,extra={})=>({id,channels,...extra});
const health=campaigns=>({campaigns});

test('only enabled, unsent, open deadlines count, including GroupMe follow-ups',()=>{
  const due=pendingDeadlines(health([
    campaign('a',{feed:{enabled:true,dueAt:hours(3),status:'pending'},story:{enabled:true,dueAt:hours(1),status:'done',postedAt:hours(-1)},groupme:{enabled:true,dueAt:hours(2),status:'pending',followUp:{enabled:true,dueAt:hours(4),status:null}}}),
    campaign('b',{feed:{enabled:false,dueAt:hours(1)},story:{enabled:true,dueAt:null,scheduleInvalid:true},linkedin:{enabled:true,dueAt:hours(0.5),status:'failed'}}),
    campaign('c',{feed:{enabled:true,dueAt:hours(0.2),status:'pending'}},{cancelled:true}),
    campaign('d',{feed:{enabled:true,dueAt:hours(0.2),status:'pending'}},{demo:true}),
    campaign('e',{groupme:{enabled:true,immediate:true,dueAt:null}}),
  ]));
  assert.deepEqual(due.map(d=>`${d.campaign}:${d.channel}`),['a:groupme','a:feed','a:groupme-follow-up']);
});

test('the next wake-up is the earliest deadline between 2 minutes and 5.5 hours away',()=>{
  const h=health([campaign('a',{feed:{enabled:true,dueAt:hours(-1),status:'pending'},story:{enabled:true,dueAt:'2026-12-10T13:30:00.250Z',status:'pending'},linkedin:{enabled:true,dueAt:hours(5),status:'pending'}})]);
  assert.deepEqual(nextWakeUp(h,now),{campaign:'a',channel:'story',dueAt:'2026-12-10T13:30:00.250Z',at:'2026-12-10T13:30:01Z'});
  assert.equal(nextWakeUp(health([campaign('a',{feed:{enabled:true,dueAt:hours(6),status:'pending'}})]),now),null,'beyond one GitHub job');
  assert.equal(nextWakeUp(health([campaign('a',{feed:{enabled:true,dueAt:new Date(now+60000).toISOString(),status:'pending'}})]),now),null,'too soon to matter');
});

test('a pending waiter for the same or an earlier time suppresses a new request',()=>{
  const next={at:'2026-12-10T15:00:00Z'};
  const run=(at,status='in_progress')=>({display_title:`Wake-up for ${at}`,status});
  assert.equal(wakeUpDecision({next:null}).request,false);
  assert.equal(wakeUpDecision({next,runs:[]}).request,true);
  assert.equal(wakeUpDecision({next,runs:[run('2026-12-10T15:00:00Z')]}).request,false);
  assert.equal(wakeUpDecision({next,runs:[run('2026-12-10T14:00:00Z','queued')]}).request,false);
  assert.equal(wakeUpDecision({next,runs:[run('2026-12-10T16:00:00Z')]}).request,true,'a later waiter does not cover an earlier post');
  assert.equal(wakeUpDecision({next,runs:[run('2026-12-10T14:00:00Z','completed')]}).request,true);
});

test('waiting accepts only whole-second UTC times within one job',()=>{
  assert.equal(waitDuration('2026-12-10T13:00:00Z',now),3600000);
  assert.equal(waitDuration('2026-12-10T11:00:00Z',now),0);
  for(const bad of ['tomorrow','2026-12-10T13:00:00+01:00','2026-12-10T13:00Z',undefined]) assert.throws(()=>waitDuration(bad,now),/WAKE_AT/);
  assert.throws(()=>waitDuration(new Date(now+WAKE_UP_HORIZON_MS+3600000).toISOString().replace('.000Z','Z'),now),/too far ahead/);
});

function fakeGitHub(lastSuccess) {
  const calls=[];
  const fetchImpl=async(url,options)=>{
    calls.push({url,method:options.method,body:options.body&&JSON.parse(options.body)});
    if(url.includes('dispatcher-health.json'))return {ok:true,status:200,json:async()=>({encoding:'base64',content:Buffer.from(JSON.stringify({lastSuccessfulLiveRunAt:lastSuccess})).toString('base64')})};
    return {ok:true,status:204,json:async()=>null};
  };
  return {calls,fetchImpl};
}
const env={GITHUB_REPOSITORY:'ASME-OSU/ASME-Social-Hub',GH_TOKEN:'test',WAKE_AT:'2026-12-10T13:00:00Z'};

test('the waiter starts a live dispatcher at the due time unless one already ran since',async()=>{
  const slept=[];
  let gh=fakeGitHub('2026-12-10T12:40:00Z');
  assert.equal((await waitAndDispatch({env,fetchImpl:gh.fetchImpl,now:()=>now,sleep:async ms=>slept.push(ms)})).request,true);
  assert.deepEqual(slept,[3600000]);
  const dispatchCall=gh.calls.find(c=>c.method==='POST');
  assert.match(dispatchCall.url,/actions\/workflows\/dispatch\.yml\/dispatches$/);
  assert.deepEqual(dispatchCall.body,{ref:'main',inputs:{dry_run:false}});
  gh=fakeGitHub('2026-12-10T13:00:30Z');
  assert.equal((await waitAndDispatch({env,fetchImpl:gh.fetchImpl,now:()=>now,sleep:async()=>{}})).reason,'dispatcher-already-ran');
  assert.equal(gh.calls.some(c=>c.method==='POST'),false);
});

test('workflows wire the waiter safely',async()=>{
  const read=name=>readFile(new URL(`../.github/workflows/${name}`,import.meta.url),'utf8');
  const waiter=await read('post-wake-up.yml'),runner=await read('run.yml');
  assert.doesNotMatch(waiter,/secrets\./,'the waiter never sees publishing secrets');
  assert.match(waiter,/run-name: Wake-up for \$\{\{ inputs\.at \}\}/,'the title is how pending waiters are recognized');
  assert.match(waiter,/sparse-checkout: scripts\/wake-up\.mjs/);
  assert.ok(Number(waiter.match(/timeout-minutes: (\d+)/)[1])<360,'must end before GitHub\'s 6-hour job limit');
  const step=runner.slice(runner.indexOf('- name: Schedule a wake-up for the next post'),runner.indexOf('- name: Report actionable failures'));
  assert.match(step,/continue-on-error: true/,'scheduling must never fail a posting run');
  assert.match(step,/!inputs\.dry_run && !inputs\.analytics_only/);
  assert.doesNotMatch(step,/secrets\./);
  for(const name of ['dispatch.yml','insights.yml','calendar.yml','keepalive.yml','refresh-token.yml','render.yml','issue-campaign.yml']) assert.match(await read(name),/actions: write/,`${name} must grant what run.yml requests`);
});
