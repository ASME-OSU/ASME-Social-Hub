// One-click schedules. Each preset sets every channel's days-before and posting
// window; a same-day post moves to an earlier window, or the day before, when
// its window would start too close to the event.
export const SCHEDULE_PRESETS=Object.freeze([
  {id:'standard',label:'Standard',help:'Feed a week out, story the day of, GroupMe a week out plus a reminder the day before.',
    feed:{daysBefore:7,time:'09:00'},story:{daysBefore:0,time:'12:00'},groupme:{daysBefore:7,time:'17:00'},followUp:{daysBefore:1,time:'17:00'}},
  {id:'big-event',label:'Big event',help:'Two weeks of lead time for career fairs, trips and anything that needs planning.',
    feed:{daysBefore:14,time:'09:00'},story:{daysBefore:1,time:'12:00'},groupme:{daysBefore:10,time:'17:00'},followUp:{daysBefore:1,time:'17:00'}},
  {id:'last-minute',label:'Last minute',help:'For events a few days away: feed in two days, story and reminder the morning of.',
    feed:{daysBefore:2,time:'12:00'},story:{daysBefore:0,time:'09:00'},groupme:{daysBefore:2,time:'17:00'},followUp:{daysBefore:0,time:'07:00'}},
].map(Object.freeze));

const SAME_DAY_WINDOWS=['07:00','09:00','12:00','14:00','17:00'];
const minutes=t=>{const m=/^(\d{2}):(\d{2})$/.exec(t||'');return m?Number(m[1])*60+Number(m[2]):NaN;};
const LEAD_MINUTES=120;

/** Keep a same-day post at least two hours before the event start (HH:MM, chapter time). */
export function fitToEvent(step,eventTime){
  const start=minutes(eventTime);
  if(step.daysBefore>0||!Number.isFinite(start)||minutes(step.time)+LEAD_MINUTES<=start)return {...step};
  const earlier=[...SAME_DAY_WINDOWS].reverse().find(t=>minutes(t)+LEAD_MINUTES<=start&&minutes(t)<=minutes(step.time));
  return earlier?{daysBefore:0,time:earlier}:{daysBefore:1,time:step.time};
}

/** The schedule values a preset gives for an event starting at `eventTime`. */
export function presetSchedule(id,eventTime){
  const p=SCHEDULE_PRESETS.find(p=>p.id===id);if(!p)return null;
  const out={};
  for(const k of ['feed','story','groupme','followUp'])out[k]=fitToEvent(p[k],eventTime);
  if(out.followUp.daysBefore>out.groupme.daysBefore||(out.followUp.daysBefore===out.groupme.daysBefore&&minutes(out.followUp.time)<=minutes(out.groupme.time)))out.followUp={...out.groupme};
  return out;
}

/** Which preset (if any) the current form values match, for highlighting. */
export function matchingPreset(values,eventTime){
  return SCHEDULE_PRESETS.find(p=>{const s=presetSchedule(p.id,eventTime);return ['feed','story'].every(k=>Number(values[k]?.daysBefore)===s[k].daysBefore&&values[k]?.time===s[k].time);})?.id||null;
}
