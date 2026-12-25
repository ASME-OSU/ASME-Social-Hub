// Starting captions. Each new campaign gets an opening line, a closing line and a
// layout that fit the event and that the chapter hasn't just used. The officer
// can edit every part; the date, place and food always come from the form.
import {eventTheme,themeTags} from './event-themes.mjs';
import {CAPTION_LAYOUTS,eventName} from './caption.mjs';
import {STORY_BACKGROUNDS,STORY_TONES} from './story-design.mjs';

const ASKS=[
  'You’re invited to {event}.','Join {chapter} for {event}.','Save the date for {event}.','Mark your calendar for {event}.','Next up: {event}.','Who’s coming to {event}?'
];
const SHARED_ASKS=ASKS.slice(2);
// For a title that is already a sentence, the title keeps its own line.
const PLAIN_ASKS=['Here’s what’s next with {chapter}.','Save the date.','Mark your calendar.'];
const CLOSINGS=['See you there!','Bring a friend!','Tag someone who should come with you. 👇','Save this post so you don’t miss it. 🔖','Questions? Send us a message. 💬','Hope to see you there! 👋','Send this to your study group. 📲'];
const HISTORY=8;

/** Any entry not in `avoid`; when every one has been used, any entry but the current one. */
export function pickFresh(list,avoid=()=>false,random=Math.random,current){
  const fresh=list.filter(x=>x!==current&&!avoid(x)),pool=fresh.length?fresh:list.length>1?list.filter(x=>x!==current):list;
  return pool[Math.min(pool.length-1,Math.floor(random()*pool.length))];
}
/** The chapter's latest real campaigns, newest first. */
export function recentCampaigns(campaigns=[],excludeId,limit=HISTORY){
  return campaigns.filter(c=>!c.demo&&!c.deletedAt&&c.id!==(excludeId??null)&&Number.isFinite(Date.parse(c.start))).sort((a,b)=>Date.parse(b.start)-Date.parse(a.start)).slice(0,limit);
}
export function fillOpening({lead,ask},title,config){
  const {name}=eventName(title,config),chapter=config?.brand?.shortName||config?.chapterName||'us';
  // The ask was written for an event name; a title that no longer gives one falls back to its own line.
  const line=ask.includes('{event}')&&!name?PLAIN_ASKS[0]:ask;
  return `${lead} ${line.replaceAll('{chapter}',()=>chapter).replaceAll('{event}',()=>name)}`;
}
/** A caption idea for this event: {theme, parts, opening, about, closing, layout, tags}. */
export function captionIdea({title},{campaigns=[],config,excludeId,current={},random=Math.random}={}){
  const theme=eventTheme(title),recent=recentCampaigns(campaigns,excludeId).map(c=>c.caption||{});
  const opened=text=>recent.some(c=>(c.opening||'').includes(text)),named=!!eventName(title,config).name;
  const lead=pickFresh(theme.leads,opened,random,current.parts?.lead);
  const asks=!named?PLAIN_ASKS:theme.shared?SHARED_ASKS:ASKS,stem=ask=>ask.split('{')[0];
  const ask=pickFresh(asks,a=>recent.slice(0,3).some(c=>(c.opening||'').includes(stem(a))),random,current.parts?.ask);
  const parts={lead,ask},about=pickFresh(theme.about,text=>recent.some(c=>c.about===text),random,current.about);
  // One mention of friends is enough.
  const closings=/friend/.test(lead+about)?CLOSINGS.filter(text=>!/friend/.test(text)):CLOSINGS;
  return {
    theme:theme.id,parts,opening:fillOpening(parts,title,config),about,
    closing:pickFresh(closings,text=>recent.slice(0,4).some(c=>c.closing===text),random,current.closing),
    layout:pickFresh(Object.keys(CAPTION_LAYOUTS),id=>recent[0]?.layout===id,random,current.layout),
    tags:themeTags(title)
  };
}
/** A Story background and look unlike the last two Stories: one that suits the event, or with `any`, one of them all. */
export function storyIdea({title},{campaigns=[],excludeId,current={},any=false,random=Math.random}={}){
  const used=recentCampaigns(campaigns,excludeId,2).map(c=>c.storyDesign?.background);
  return {
    background:pickFresh(any?Object.keys(STORY_BACKGROUNDS).filter(id=>id!=='template'):eventTheme(title).backgrounds,id=>used.includes(id),random,current.background),
    tone:pickFresh(Object.keys(STORY_TONES),()=>false,random,current.tone)
  };
}
