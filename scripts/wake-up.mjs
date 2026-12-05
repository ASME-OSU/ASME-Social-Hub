// Wake-up runs: GitHub delays and skips scheduled (cron) runs, often by hours, but a
// workflow_dispatch request starts within about a minute. After each live dispatcher
// run, schedule one `post-wake-up.yml` run that waits until the next post is due and
// then starts the normal dispatcher. The dispatcher still does all posting.
//
//   node scripts/wake-up.mjs schedule   # in run.yml: request a waiter if a post is due soon
//   node scripts/wake-up.mjs wait       # in post-wake-up.yml: sleep until WAKE_AT, then dispatch
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

// GitHub-hosted jobs stop after 6 hours; leave room for queueing and start-up.
export const WAKE_UP_HORIZON_MS=5.5*60*60*1000;
// Too soon to be worth a waiter: the run that just finished will be followed by
// a dispatcher, watchdog or insights run, or the waiter would start late anyway.
export const WAKE_UP_MIN_LEAD_MS=2*60*1000;
export const WORKFLOW='post-wake-up.yml';
export const runTitle=at=>`Wake-up for ${at}`;

const time=value=>typeof value==='string'?Date.parse(value):NaN;
const open=status=>!['done','skipped','failed'].includes(status);

// The posting deadlines the dispatcher still has to act on, from posting-health records.
export function pendingDeadlines(health) {
  const due=[];
  for(const c of health?.campaigns||[]) {
    if(c.demo||c.cancelled||c.archived) continue;
    for(const [channel,r] of Object.entries(c.channels||{})) {
      if(!r?.enabled||r.immediate||r.scheduleInvalid) continue;
      const sent=channel==='groupme'?r.botSentAt:r.postedAt;
      if(!sent&&open(r.status)&&Number.isFinite(time(r.dueAt))) due.push({campaign:c.id,channel,dueAt:r.dueAt});
      const f=r.followUp;
      if(f?.enabled&&!f.scheduleInvalid&&!f.botSentAt&&open(f.status)&&Number.isFinite(time(f.dueAt))) due.push({campaign:c.id,channel:'groupme-follow-up',dueAt:f.dueAt});
    }
  }
  return due.sort((a,b)=>time(a.dueAt)-time(b.dueAt));
}

// The earliest deadline worth a waiter, as a whole-second ISO time, or null.
export function nextWakeUp(health,now=Date.now()) {
  const next=pendingDeadlines(health).find(d=>time(d.dueAt)-now>=WAKE_UP_MIN_LEAD_MS&&time(d.dueAt)-now<=WAKE_UP_HORIZON_MS);
  return next?{...next,at:new Date(Math.ceil(time(next.dueAt)/1000)*1000).toISOString().replace('.000Z','Z')}:null;
}

const active=run=>['queued','requested','waiting','pending','in_progress'].includes(run.status);
const targetOf=run=>{const m=/^Wake-up for (\S+)$/.exec(run.display_title||run.name||'');return m?time(m[1]):NaN;};

// Skip when a waiter for the same or an earlier time is already pending: that one
// starts a dispatcher, which schedules the next waiter itself.
export function wakeUpDecision({next,runs=[]}) {
  if(!next) return {request:false,reason:'no-post-due-soon'};
  const target=time(next.at);
  if(runs.filter(active).some(run=>targetOf(run)<=target)) return {request:false,reason:'waiter-already-pending'};
  return {request:true,reason:'post-due-soon'};
}

function github({env=process.env,fetchImpl=fetch}={}) {
  const repo=env.GITHUB_REPOSITORY,token=env.GH_TOKEN;
  if(!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo||'')||!token) throw Error('GitHub workflow context required');
  return async(resource,{method='GET',body,missing=false}={})=>{
    let response;
    try { response=await fetchImpl(`https://api.github.com/repos/${repo}/${resource}`,{method,headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)}); }
    catch { throw Error('GitHub request unavailable'); }
    if(missing&&response.status===404) return null;
    if(!response.ok) throw Error(`GitHub request rejected (HTTP ${response.status})`);
    return response.status===204?null:response.json();
  };
}

export async function scheduleWakeUp({root=process.cwd(),env=process.env,fetchImpl=fetch,now=Date.now()}={}) {
  const {postingHealth}=await import('./posting-health.mjs');
  const {readCampaigns}=await import('./core.mjs');
  const config=JSON.parse(await readFile(path.join(root,'config/chapter.json'),'utf8'));
  // Deleted campaigns are hidden from the hub and never dispatched.
  const campaigns=(await readCampaigns(root)).filter(c=>!c.deletedAt);
  const health=postingHealth({config,campaigns,now:new Date(now)});
  const next=nextWakeUp(health,now);
  if(!next) return {request:false,reason:'no-post-due-soon'};
  const request=github({env,fetchImpl});
  const listed=await request(`actions/workflows/${WORKFLOW}/runs?per_page=50`);
  if(!Array.isArray(listed?.workflow_runs)) throw Error('Invalid GitHub workflow run response');
  const decision=wakeUpDecision({next,runs:listed.workflow_runs});
  if(decision.request) await request(`actions/workflows/${WORKFLOW}/dispatches`,{method:'POST',body:{ref:'main',inputs:{at:next.at}}});
  return {...decision,next};
}

export function waitDuration(at,now=Date.now()) {
  const target=time(at);
  if(typeof at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(at)||!Number.isFinite(target)) throw Error('WAKE_AT must be a UTC time like 2026-12-10T17:00:00Z');
  const ms=target-now;
  if(ms>WAKE_UP_HORIZON_MS+15*60*1000) throw Error('WAKE_AT is too far ahead for one GitHub job');
  return Math.max(0,ms);
}

export async function waitAndDispatch({env=process.env,fetchImpl=fetch,now=()=>Date.now(),sleep=ms=>new Promise(r=>setTimeout(r,ms))}={}) {
  const at=env.WAKE_AT;
  const request=github({env,fetchImpl});
  await sleep(waitDuration(at,now()));
  // A dispatcher pass that already succeeded at or after the target time covered it.
  const file=await request('contents/data/dispatcher-health.json?ref=main',{missing:true});
  let health=null;
  if(file?.encoding==='base64'&&typeof file.content==='string') { try { health=JSON.parse(Buffer.from(file.content,'base64').toString('utf8')); } catch {} }
  if(time(health?.lastSuccessfulLiveRunAt)>=time(at)) return {request:false,reason:'dispatcher-already-ran'};
  await request('actions/workflows/dispatch.yml/dispatches',{method:'POST',body:{ref:'main',inputs:{dry_run:false}}});
  return {request:true,reason:'woke-for-due-post'};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const mode=process.argv[2];
  const job=mode==='schedule'?scheduleWakeUp():mode==='wait'?waitAndDispatch():Promise.reject(Error('Use: wake-up.mjs schedule|wait'));
  job.then(result=>{
    const at=result.next?.at||process.env.WAKE_AT;
    console.log(result.request?(mode==='schedule'?`Wake-up requested for ${at} (${result.next.channel}).`:`Dispatcher requested for ${at}.`):`No request: ${result.reason}${at?` (${at})`:''}.`);
  }).catch(error=>{console.error(error.message);process.exitCode=1;});
}
