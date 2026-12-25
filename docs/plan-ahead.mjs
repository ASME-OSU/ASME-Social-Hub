// Planning ahead: which chapter events still need a campaign and by when, which
// calendar dates (breaks, closures) sit on a day, and what a schedule runs into.
import {fireTime} from './time.mjs';
import {calendarSourceDay,calendarSuggestionState} from './calendar-suggestions.mjs';
import {CHANNEL_LABELS,localDay,plannedPosts,untilLabel} from './post-plan.mjs';

const DAY=86400000,SOON_DAYS=3;
const dayTime=day=>Date.parse(day+'T00:00:00Z');
const shortDay=day=>new Intl.DateTimeFormat('en-US',{timeZone:'UTC',weekday:'short',month:'short',day:'numeric'}).format(new Date(dayTime(day)));

/** When an event's first Instagram post would go out with the chapter's usual schedule. */
export function planBy(event,config,now=Date.now()) {
  if(event.allDay) return null;
  const zone=config.timezone||'UTC',due=[];
  for(const k of ['feed','story']) { try { due.push(fireTime({start:event.start,campaign:{[k]:{...config.defaultCadence?.[k],enabled:true}}},k,zone)); } catch { /* a time skipped by daylight saving */ } }
  const at=due.filter(Boolean).sort()[0];
  if(!at) return null;
  const days=(dayTime(localDay(at,zone))-dayTime(localDay(now,zone)))/DAY,state=Date.parse(at)<=now?'passed':days<=SOON_DAYS?'soon':'ahead';
  const day=shortDay(localDay(at,zone));
  return {at,state,text:state==='passed'?`Usual first post (${day}) has passed · use Last minute`:`Plan by ${day} · ${untilLabel(at,now,zone)}`};
}

/** Timed chapter events without a campaign, soonest first. */
export function unplannedEvents(candidates,campaigns,{now=Date.now(),timezone='UTC'}={}) {
  return calendarSuggestionState(candidates,campaigns,{now:new Date(now),timezone,filter:'timed',expanded:true}).visible;
}

/** Map of local day -> titles of all-day calendar dates covering it. */
export function calendarDates(candidates=[]) {
  const days=new Map();
  for(const event of candidates) {
    const first=event.allDay&&calendarSourceDay(event.start);
    if(!first) continue;
    // iCal end dates are exclusive. Cap the length so a bad feed can't fill the calendar.
    const last=Math.min(Math.max(dayTime(calendarSourceDay(event.end)||first)-DAY,dayTime(first)),dayTime(first)+31*DAY);
    for(let t=dayTime(first);t<=last;t+=DAY) {
      const day=new Date(t).toISOString().slice(0,10),titles=days.get(day)||[];
      const title=String(event.title||'').trim();
      if(title&&!titles.includes(title)) days.set(day,[...titles,title]);
    }
  }
  return days;
}

// Dates when members are away or busy. Other all-day entries (fee deadlines, census dates) don't matter to a post.
const AWAY=/\b(break|recess|no classes|offices? closed|holiday|final exams?|new year[’']s day|christmas|thanksgiving)\b/i;

/** Plain notes about what a campaign's dates run into: breaks, and other events posting on the same channel that day. */
export function scheduleNotes(draft,{campaigns=[],candidates=[],config,now=Date.now()}) {
  const zone=config.timezone||'UTC',dates=calendarDates(candidates),notes=[];
  const away=day=>(dates.get(day)||[]).find(title=>AWAY.test(title));
  // "Martin Luther King Jr. Day - no classes, offices closed" reads better as its name alone.
  const name=title=>title.split(/\s+-\s+/)[0];
  const eventDay=localDay(draft.start,zone),onBreak=away(eventDay);
  if(onBreak) notes.push(`The calendar lists “${name(onBreak)}” on the event day, ${shortDay(eventDay)}. Check the date.`);
  const waiting=posts=>posts.filter(p=>p.state==='scheduled'||p.state==='late');
  const mine=waiting(plannedPosts([draft],config,{now})),others=waiting(plannedPosts(campaigns.filter(c=>c.id!==draft.id&&!c.demo),config,{now}));
  const channel=p=>p.channel==='groupmeFollowUp'?'groupme':p.channel;
  for(const post of mine) {
    const day=localDay(post.at,zone),closed=away(day);
    if(closed&&day!==eventDay) notes.push(`${CHANNEL_LABELS[post.channel]} goes out on ${shortDay(day)}, during “${name(closed)}”.`);
    const clash=others.find(p=>channel(p)===channel(post)&&localDay(p.at,zone)===day);
    if(clash) notes.push(`${CHANNEL_LABELS[post.channel]} goes out on ${shortDay(day)}, the same day as “${clash.title}”.`);
  }
  return notes;
}
