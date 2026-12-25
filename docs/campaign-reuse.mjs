import {eventTheme} from './event-themes.mjs';
// "You ran this before": find an earlier campaign for the same recurring event,
// so officers can start from its description, schedule and flyer style.
const STOP=new Set(['asme','the','a','an','and','of','at','with','osu','ohio','state','event','night','2024','2025','2026','2027','2028','fall','spring','annual']);
export function titleWords(title){
  return [...new Set(String(title||'').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 ]+/g,' ').split(/\s+/).filter(w=>w&&!STOP.has(w)&&!/^\d+(st|nd|rd|th)?$/.test(w)))];
}
export function titleSimilarity(a,b){
  const x=titleWords(a),y=new Set(titleWords(b));
  if(!x.length||!y.size)return String(a||'').trim().toLowerCase()===String(b||'').trim().toLowerCase()&&!!String(a||'').trim()?1:0;
  const shared=x.filter(w=>y.has(w)).length;
  return shared/new Set([...x,...y]).size;
}
/** The most recent earlier, non-example campaign with a matching title, or null. */
export function previousCampaign(campaigns,{title,start,excludeId}={},threshold=0.5){
  const before=Date.parse(start);
  const matches=(campaigns||[]).filter(c=>!c.demo&&!c.deletedAt&&c.id!==excludeId&&Number.isFinite(Date.parse(c.start))&&(!Number.isFinite(before)||Date.parse(c.start)<before-86400000)).map(c=>({c,score:titleSimilarity(title,c.title)})).filter(m=>m.score>=threshold);
  matches.sort((a,b)=>b.score-a.score||Date.parse(b.c.start)-Date.parse(a.c.start));
  return matches[0]?.c||null;
}

/** The event type to start a calendar event with: last time's type, else the title's theme, else ''. */
export function suggestedType(event,{types=[],campaigns=[]}={}){
  const known=id=>types.some(t=>t.id===id)?id:'';
  return known(previousCampaign(campaigns,{title:event.title,start:event.start})?.type)||known(eventTheme(event.title).type);
}
/** Whether the calendar entry itself mentions food. Flyers must not promise food nobody planned. */
export function mentionsFood(event){
  const text=`${event.title||''} ${event.description||''}`;
  return /\b(food|pizza|snacks?|refreshments|dinner|lunch|breakfast|do(ugh)?nuts|bagels|tacos|cookies|cookout|bbq|barbecue|potluck|catered)\b/i.test(text)&&!/\bno (food|snacks|refreshments)\b/i.test(text);
}
