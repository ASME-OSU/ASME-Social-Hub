// Every post the hub has planned, as one flat list. The Next up panel, the
// content calendar and the posting-time insights all read from this, so they
// agree with the dispatcher's own date math (fireTime / groupMeDue).
import {fireTime,localInput} from './time.mjs';
import {groupMeDue} from './groupme-schedule.mjs';
import {windowFor,windowEndsAt} from './post-windows.mjs';
import {linkedinEnabled,linkedinPlan} from './linkedin.mjs';

export const CHANNEL_LABELS=Object.freeze({feed:'Instagram feed',story:'Instagram story',groupme:'GroupMe',groupmeFollowUp:'GroupMe follow-up',linkedin:'LinkedIn'});
const LATE_GRACE_MS=2*60*60*1000;
// The dispatcher stops retrying a missed post after 24 hours or once the event starts.
const RETRY_WINDOW_MS=24*60*60*1000;
const valid=value=>Number.isFinite(Date.parse(value));
const live=c=>!c.cancelled&&!c.deletedAt;

// A post the dispatcher will not send as things stand: another academic year, an
// archived campaign, or a channel the chapter has turned off.
function state(done,failed,skipped,at,time,now,eventStart,paused){
  if(done)return 'posted';
  if(failed)return 'failed';
  if(skipped)return 'skipped';
  if(now>=Date.parse(at)+RETRY_WINDOW_MS||now>=Date.parse(eventStart))return 'missed';
  if(paused)return 'paused';
  const late=Math.max(Date.parse(at)+LATE_GRACE_MS,valid(windowEndsAt(at,time))?Date.parse(windowEndsAt(at,time)):0);
  return now>=late?'late':'scheduled';
}

function safe(fn){try{return fn();}catch{return null;}}

/** One entry per planned post: feed, story, GroupMe bot messages and LinkedIn. */
export function plannedPosts(campaigns,config,{now=Date.now()}={}){
  const posts=[],zone=config.timezone||'UTC';
  for(const c of campaigns||[]){
    if(!live(c)||!valid(c.start))continue;
    const base={campaignId:c.id,title:c.title||'Untitled event',year:c.year,demo:!!c.demo,eventStart:c.start};
    const inactive=!!c.archived||(!!config.activeYear&&c.year!==config.activeYear);
    const add=(channel,at,time,{done,failed,skipped,paused,postedAt})=>{
      if(!valid(at))return;
      posts.push({...base,channel,label:CHANNEL_LABELS[channel],at,time,window:windowFor(time)?.id||null,postedAt:valid(postedAt)?postedAt:null,state:state(done,failed,skipped,at,time,now,c.start,inactive||paused)});
    };
    for(const k of ['feed','story']){
      const cadence={...config.defaultCadence?.[k],...c.campaign?.[k]};
      if(!c.campaign?.[k]?.enabled)continue;
      const s=c.status?.[k];
      add(k,safe(()=>fireTime({...c,campaign:{...c.campaign,[k]:cadence}},k,zone)),cadence.time,{done:s==='done'||!!c.results?.[k]?.postedAt,failed:s==='failed',skipped:s==='skipped',postedAt:c.results?.[k]?.postedAt});
    }
    const g=c.campaign?.groupme;
    if(g?.enabled===true&&g.announce===true){
      const r=c.results?.groupme||{},s=r.botSentAt?'done':c.status?.groupme,paused=config.integrations?.groupme?.enabled===false;
      add('groupme',safe(()=>groupMeDue(c,config,'initial')),g.time||c.campaign?.feed?.time||config.defaultCadence?.feed?.time,{done:s==='done',failed:s==='failed',skipped:s==='skipped',paused,postedAt:r.botSentAt});
      if(g.followUp?.enabled)add('groupmeFollowUp',safe(()=>groupMeDue(c,config,'followUp')),g.followUp.time||'12:00',{done:!!r.followUp?.botSentAt,failed:r.followUp?.status==='failed',
        // The reminder waits for the first message, so it never goes out if that one didn't.
        skipped:r.followUp?.status==='skipped'||['failed','skipped'].includes(s),paused,postedAt:r.followUp?.botSentAt});
    }
    const li=linkedinPlan(c,config);
    if(li.enabled){
      const s=c.status?.linkedin;
      add('linkedin',safe(()=>fireTime({...c,campaign:{...c.campaign,linkedin:li}},'linkedin',zone)),li.time,{done:s==='done'||!!c.results?.linkedin?.postedAt,failed:s==='failed',skipped:s==='skipped',paused:!linkedinEnabled(config),postedAt:c.results?.linkedin?.postedAt});
    }
  }
  return posts.sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
}

/** The posts still to go out, soonest first; late ones stay listed until they post or fail. */
export function upcomingPosts(posts){return posts.filter(p=>p.state==='scheduled'||p.state==='late');}

/** The chapter-local calendar day (YYYY-MM-DD) of an instant. */
export const localDay=(instant,zone)=>localInput(instant,zone).slice(0,10);

/**
 * Days where one channel has posts from two or more campaigns. Followers see
 * those back to back, so the calendar marks them. Returns Map day -> [{channel,titles}].
 */
export function crowdedDays(posts,zone){
  const groups=new Map();
  for(const p of posts){
    if(['skipped','missed','paused'].includes(p.state))continue;
    const channel=p.channel==='groupmeFollowUp'?'groupme':p.channel,key=localDay(p.at,zone)+'|'+channel;
    if(!groups.has(key))groups.set(key,new Map());
    groups.get(key).set(p.campaignId,p.title);
  }
  const days=new Map();
  for(const [key,titles] of groups){
    if(titles.size<2)continue;
    const [day,channel]=key.split('|');
    if(!days.has(day))days.set(day,[]);
    days.get(day).push({channel,titles:[...titles.values()]});
  }
  return days;
}

/** "in 45 min", "in 3 h", "tomorrow", "in 4 days"; "now" once due. */
export function untilLabel(at,now=Date.now(),zone='UTC'){
  const ms=Date.parse(at)-now;
  if(ms<=0)return 'due now';
  const min=Math.round(ms/60000);
  if(min<60)return `in ${Math.max(1,min)} min`;
  const days=Math.round((Date.parse(localDay(at,zone)+'T00:00:00Z')-Date.parse(localDay(now,zone)+'T00:00:00Z'))/86400000);
  if(days===0)return `in ${Math.round(min/60)} h`;
  if(days===1)return 'tomorrow';
  return `in ${days} days`;
}
