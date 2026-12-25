import test from 'node:test';
import assert from 'node:assert/strict';
import {ALERT_TITLE,alertBody,alertProblems,knownProblems,reportProblems} from '../scripts/alerts.mjs';

const config={integrations:{groupme:{enabled:true}}};
const failed=(id,channel='feed',extra={})=>({id,year:'2026-27',title:`Event ${id}`,status:{[channel]:'failed'},results:{[channel]:{error:{hint:'Check the flyer.'}}},...extra});
// A stand-in for the GitHub CLI that keeps one repository's issues.
function github(issues=[]) {
  const calls=[],value=(args,flag)=>args[args.indexOf(flag)+1];
  return {issues,calls,gh:async args=>{
    calls.push(args[1]);
    const issue=issues.find(i=>String(i.number)===args[2]);
    if(args[1]==='list') return JSON.stringify(issues.filter(i=>!i.closed));
    if(args[1]==='create') issues.push({number:issues.length+1,title:value(args,'--title'),body:value(args,'--body'),author:{is_bot:true},comments:[]});
    if(args[1]==='comment') issue.comments.push(value(args,'--body'));
    if(args[1]==='edit') issue.body=value(args,'--body');
    if(args[1]==='close') {issue.closed=true;issue.comments.push(value(args,'--comment'));}
    return '';
  }};
}
const run=(hub,state={})=>reportProblems({find:known=>alertProblems({config,task:'dispatch',known,...state}),gh:hub.gh,repository:'ASME-OSU/ASME-Social-Hub',runUrl:'https://github.com/run/1',siteUrl:'https://example.org/'});

test('an old open alert no longer hides a new failure',async()=>{
  // The live repository has had this issue open, without a marker, since October 16.
  const hub=github([{number:1,title:ALERT_TITLE,body:'Review the workflow run.',author:{is_bot:true},comments:[]}]);
  const result=await run(hub,{campaigns:[failed('study-tables')]});
  assert.equal(result.action,'commented');
  assert.match(hub.issues[0].comments[0],/Instagram feed\*\* failed for “Event study-tables”\. Check the flyer\./);
});

test('each problem alerts once, a second one alerts again, and the issue closes when all is healthy',async()=>{
  const hub=github();
  assert.equal((await run(hub,{campaigns:[failed('one')]})).action,'created');
  for(let i=0;i<3;i++)assert.equal((await run(hub,{campaigns:[failed('one')]})).action,'unchanged');
  assert.equal((await run(hub,{campaigns:[failed('one'),failed('two','groupme')]})).action,'commented');
  assert.equal(hub.issues[0].comments.length,1);assert.doesNotMatch(hub.issues[0].comments[0],/Event one/,'only the new problem is repeated');
  // One is fixed: the list shrinks without another alert, and a repeat of it alerts again.
  await run(hub,{campaigns:[failed('two','groupme')]});assert.deepEqual(knownProblems(hub.issues[0].body),['campaign:2026-27/two:groupme']);
  await run(hub,{campaigns:[failed('one'),failed('two','groupme')]});
  assert.equal((await run(hub,{campaigns:[]})).action,'closed');assert.equal(hub.issues[0].closed,true);
  assert.equal((await run(hub,{campaigns:[]})).action,'none');
});

test('a job failure stays listed until that same job succeeds',async()=>{
  const hub=github();
  await run(hub,{task:'render',runFailed:true});
  assert.equal((await run(hub,{task:'dispatch'})).action,'unchanged');
  assert.equal((await run(hub,{task:'render'})).action,'closed');
});

test('examples, archived and deleted campaigns, paused GroupMe and healthy tokens raise nothing',()=>{
  assert.deepEqual(alertProblems({config,campaigns:[failed('a','feed',{demo:true}),failed('b','feed',{archived:true}),failed('c','feed',{deletedAt:'2026-12-01T00:00:00Z'})],instagram:{status:'healthy',warning:false}}),[]);
  assert.deepEqual(alertProblems({config:{integrations:{groupme:{enabled:false}}},campaigns:[failed('d','groupme')]}),[]);
  assert.deepEqual(alertProblems({config,instagram:{status:'expiring',warning:true}}).map(p=>p.key),['instagram-token:expiring']);
});

test('only the workflow’s own issue is trusted, and titles cannot break the hidden list',async()=>{
  const stranger={number:7,title:ALERT_TITLE,body:alertBody([{key:'campaign:2026-27/one:feed',text:'x'}],{runUrl:'r',siteUrl:'s'}),author:{is_bot:false},comments:[]};
  const hub=github([stranger]);
  assert.equal((await run(hub,{campaigns:[failed('one')]})).action,'created');assert.deepEqual(stranger.comments,[]);
  const body=alertBody([{key:'campaign:2026-27/a--b:feed',text:'x'}],{runUrl:'r',siteUrl:'s'});
  assert.deepEqual(knownProblems(body),['campaign:2026-27/a--b:feed']);assert.equal(body.match(/--/g).length,2,'the comment has only its own delimiters');
  assert.deepEqual(knownProblems('<!-- alert-problems: [broken -->'),[]);
});
