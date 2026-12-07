// Dashboard "Next up" panel and the month content calendar. Both render from
// plannedPosts(), so they show exactly what the dispatcher will act on.
import {upcomingPosts,crowdedDays,localDay,untilLabel,CHANNEL_LABELS} from './post-plan.mjs';
import {windowFor} from './post-windows.mjs';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const SHORT={feed:'Feed',story:'Story',groupme:'GroupMe',groupmeFollowUp:'Reminder',linkedin:'LinkedIn'};
const STATE_TEXT={posted:'Posted',scheduled:'Scheduled',late:'Running late',failed:'Failed',skipped:'Skipped',missed:'Missed'};
const ICON={posted:'✓',failed:'!',late:'⏱',skipped:'–',missed:'×',scheduled:''};

const fmt=(instant,zone,opts)=>new Intl.DateTimeFormat('en-US',{timeZone:zone,...opts}).format(new Date(instant));
/** "Today", "Tomorrow" or "Wed, Dec 9", in chapter time. */
export function dayLabel(instant,zone,now=Date.now()){
  const diff=Math.round((Date.parse(localDay(instant,zone)+'T00:00:00Z')-Date.parse(localDay(now,zone)+'T00:00:00Z'))/86400000);
  return diff===0?'Today':diff===1?'Tomorrow':fmt(instant,zone,{weekday:'short',month:'short',day:'numeric'});
}
/** "Midday (noon–2 PM)" for windows, "5:30 PM" for exact times. */
export function slotLabel(post,zone){const w=windowFor(post.time);return w?`${w.label} · ${w.range}`:fmt(post.at,zone,{hour:'numeric',minute:'2-digit'});}

/** Next up: the next post to go out, with the two after it. */
export function nextUpMarkup(posts,{zone='UTC',now=Date.now(),image=()=>''}={}){
  const pending=upcomingPosts(posts).filter(p=>!p.demo||posts.every(x=>x.demo));
  if(!pending.length)return `<div class="next-up is-empty"><span class="next-up-kicker">Next up</span><p><strong>Nothing scheduled right now.</strong> Pick an event from your calendar below to plan its posts.</p></div>`;
  const [next,...rest]=pending,img=image(next.campaignId);
  const late=next.state==='late';
  return `<div class="next-up${late?' is-late':''}" data-channel="${esc(next.channel)}"><div class="next-up-art">${img?`<img src="${esc(img)}" alt="" loading="lazy">`:`<span aria-hidden="true">${esc(SHORT[next.channel]?.[0]||'•')}</span>`}</div><div class="next-up-main"><h2 class="next-up-title"><span class="next-up-kicker">Next up${next.demo?' · example':''}</span> <span class="channel-pill" data-channel="${esc(next.channel)}">${esc(next.label)}</span> ${esc(next.title)}</h2><p class="next-up-meta"><span class="next-up-when"><strong>${esc(dayLabel(next.at,zone,now))}</strong> · ${esc(slotLabel(next,zone))}</span><span class="next-up-countdown" data-at="${esc(next.at)}">${late?'Running late: the dispatcher will retry on its next run.':Date.parse(next.at)<=now?'Due now: goes out on the next dispatcher run.':esc('Goes out '+untilLabel(next.at,now,zone))}</span><button type="button" class="next-up-open" data-detail="${esc(next.campaignId)}">View campaign →</button></p></div>${rest.length?`<ol class="next-up-later" aria-label="After that">${rest.slice(0,2).map(p=>`<li><span class="channel-dot" data-channel="${esc(p.channel)}" aria-hidden="true"></span><span><strong>${esc(SHORT[p.channel])}</strong> · ${esc(p.title)}<small>${esc(dayLabel(p.at,zone,now))} · ${esc(slotLabel(p,zone))}</small></span></li>`).join('')}</ol>`:''}</div>`;
}

const pad=n=>String(n).padStart(2,'0');
const dayKey=(y,m,d)=>`${y}-${pad(m+1)}-${pad(d)}`;

/** Month grid (agenda list on phones via CSS). `month` is "YYYY-MM". */
export function calendarMarkup(posts,campaigns,{month,zone='UTC',now=Date.now()}={}){
  const [y,m]=month.split('-').map(Number),first=new Date(Date.UTC(y,m-1,1)),days=new Date(Date.UTC(y,m,0)).getUTCDate(),lead=first.getUTCDay();
  const today=localDay(now,zone),crowded=crowdedDays(posts,zone);
  const byDay=new Map();
  for(const p of posts){const d=localDay(p.at,zone);if(!byDay.has(d))byDay.set(d,[]);byDay.get(d).push(p);}
  const events=new Map();
  for(const c of campaigns||[]){if(c.cancelled||c.deletedAt||!Number.isFinite(Date.parse(c.start)))continue;const d=localDay(c.start,zone);if(!events.has(d))events.set(d,[]);events.get(d).push(c);}
  const cells=[];
  for(let i=0;i<lead;i++)cells.push('<li class="cal-cell is-blank" aria-hidden="true"></li>');
  let monthPosts=0;
  for(let d=1;d<=days;d++){
    const key=dayKey(y,m-1,d),list=byDay.get(key)||[],evs=events.get(key)||[],busy=crowded.get(key);
    monthPosts+=list.length;
    const label=fmt(key+'T12:00:00Z','UTC',{weekday:'long',month:'long',day:'numeric'});
    cells.push(`<li class="cal-cell${key===today?' is-today':''}${key<today?' is-past':''}${list.length||evs.length?'':' is-quiet'}${busy?' is-crowded':''}" aria-label="${esc(label)}"><span class="cal-day"><span class="cal-weekday">${esc(fmt(key+'T12:00:00Z','UTC',{weekday:'short'}))}</span>${d}</span>${busy?`<span class="cal-crowded" title="${esc(busy.map(b=>`${SHORT[b.channel]||b.channel}: ${b.titles.join(', ')}`).join('; '))}">Busy day</span>`:''}<ul class="cal-items">${evs.map(c=>`<li><button type="button" class="cal-event" data-detail="${esc(c.id)}"><span aria-hidden="true">★</span> ${esc(c.title)}<small>${esc(fmt(c.start,zone,{hour:'numeric',minute:'2-digit'}))} · event</small></button></li>`).join('')}${list.map(p=>`<li><button type="button" class="cal-chip" data-channel="${esc(p.channel)}" data-state="${esc(p.state)}" data-detail="${esc(p.campaignId)}" aria-label="${esc(`${p.label}: ${p.title}, ${slotLabel(p,zone)}, ${STATE_TEXT[p.state]}`)}"><span class="cal-chip-channel">${ICON[p.state]?`<b aria-hidden="true">${ICON[p.state]}</b> `:''}${esc(SHORT[p.channel])}</span><span class="cal-chip-title">${esc(p.title)}</span><small>${esc(slotLabel(p,zone))}</small></button></li>`).join('')}</ul></li>`);
  }
  const title=fmt(`${month}-15T12:00:00Z`,'UTC',{month:'long',year:'numeric'});
  const legend=Object.keys(SHORT).map(k=>`<span><span class="channel-dot" data-channel="${k}" aria-hidden="true"></span>${esc(k==='groupmeFollowUp'?'GroupMe reminder':CHANNEL_LABELS[k])}</span>`).join('');
  return `<div class="cal-toolbar"><h2 id="calendar-month-title">${esc(title)}</h2><p class="field-help">${monthPosts?`${monthPosts} post${monthPosts===1?'':'s'} this month.`:'No posts planned this month.'}</p><div class="cal-nav" role="group" aria-label="Change month"><button type="button" data-cal-month="-1" aria-label="Previous month">←</button><button type="button" data-cal-month="today">Today</button><button type="button" data-cal-month="1" aria-label="Next month">→</button></div></div><div class="cal-legend" aria-label="Channels">${legend}<span><span class="cal-crowded" aria-hidden="true">Busy day</span> two events on one channel</span></div><ol class="cal-weekdays" aria-hidden="true">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(d=>`<li>${d}</li>`).join('')}</ol><ol class="cal-grid" aria-labelledby="calendar-month-title">${cells.join('')}</ol>`;
}

/** "YYYY-MM" shifted by n months. */
export function shiftMonth(month,n){const [y,m]=month.split('-').map(Number),d=new Date(Date.UTC(y,m-1+n,1));return `${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}`;}
export const monthOf=(instant,zone)=>localDay(instant,zone).slice(0,7);
