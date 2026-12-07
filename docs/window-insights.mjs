// Which posting windows have worked best, from the feed reach the hub already
// records. Small samples are labeled as such; nothing is shown from one post.
import {POST_WINDOWS,windowFor} from './post-windows.mjs';
import {latestInsightsSnapshot,recordedMetric} from './campaign-insights.mjs';

export const MIN_POSTS_PER_WINDOW=2;
const hour=time=>Number(/^(\d{2}):\d{2}$/.exec(time||'')?.[1]);
/** Exact times count toward the window they fall in, so every post is compared. */
export function windowContaining(time){
  const w=windowFor(time);if(w)return w;
  const h=hour(time),m=Number(/^\d{2}:(\d{2})$/.exec(time||'')?.[1]);
  if(!Number.isFinite(h))return null;
  const minutes=h*60+m;
  return POST_WINDOWS.find(w=>{const [sh,sm]=w.start.split(':').map(Number),[eh,em]=w.end.split(':').map(Number);return minutes>=sh*60+sm&&minutes<eh*60+em;})||null;
}

/** Average feed reach and likes per window, best first. */
export function windowPerformance(campaigns){
  const rows=new Map();
  for(const c of campaigns||[]){
    if(c.demo||c.deletedAt||!c.results?.feed?.postedAt)continue;
    const snapshot=latestInsightsSnapshot(c,'feed'),reach=recordedMetric(snapshot,'reach');
    if(reach===null)continue;
    const w=windowContaining(c.campaign?.feed?.time);if(!w)continue;
    const row=rows.get(w.id)||{window:w.id,label:w.label,range:w.range,start:w.start,posts:0,reach:0,likes:0,likesPosts:0};
    row.posts++;row.reach+=reach;
    const likes=recordedMetric(snapshot,'likes');if(likes!==null){row.likes+=likes;row.likesPosts++;}
    rows.set(w.id,row);
  }
  return [...rows.values()].map(r=>({window:r.window,label:r.label,range:r.range,start:r.start,posts:r.posts,avgReach:Math.round(r.reach/r.posts),avgLikes:r.likesPosts?Math.round(r.likes/r.likesPosts*10)/10:null})).sort((a,b)=>b.avgReach-a.avgReach||b.posts-a.posts);
}

/** The best window when at least two windows each have enough posts to compare, else null. */
export function bestWindow(rows){
  const comparable=rows.filter(r=>r.posts>=MIN_POSTS_PER_WINDOW);
  if(comparable.length<2)return null;
  return {...comparable[0],compared:comparable.length};
}

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/** Archive panel: a bar per window with its average reach. */
export function windowInsightsMarkup(rows){
  const total=rows.reduce((n,r)=>n+r.posts,0);
  if(!total)return '<p class="field-help">Feed reach by posting window appears after posts collect insights.</p>';
  const max=Math.max(...rows.map(r=>r.avgReach),1),best=bestWindow(rows);
  const ordered=[...rows].sort((a,b)=>a.start.localeCompare(b.start));
  return `<p class="window-insights-lede">${best?`<strong>${esc(best.label)}</strong> feed posts reach the most people so far: about ${best.avgReach.toLocaleString()} each.`:'Not enough posts yet to compare windows. Each window needs at least two feed posts with insights.'}</p><ul class="window-bars">${ordered.map(r=>`<li class="${best?.window===r.window?'is-best':r.posts<MIN_POSTS_PER_WINDOW?'is-thin':''}"><span class="window-bar-label">${esc(r.label)}<small>${esc(r.range)}</small></span><span class="window-bar-track" aria-hidden="true"><span style="width:${Math.max(4,Math.round(r.avgReach/max*100))}%"></span></span><span class="window-bar-value"><strong>${r.avgReach.toLocaleString()}</strong> avg reach<small>${r.posts} post${r.posts===1?'':'s'}${r.avgLikes===null?'':` · ${r.avgLikes} likes`}</small></span></li>`).join('')}</ul><p class="field-help">Based on ${total} feed post${total===1?'':'s'} with recorded insights. Exact times count toward the window they fall in.</p>`;
}

/** One-line editor hint for the feed window picker, or ''. */
export function windowHint(rows,selectedTime){
  const best=bestWindow(rows);if(!best)return '';
  const chosen=windowContaining(selectedTime);
  if(chosen?.id===best.window)return `Good pick: ${best.label} feed posts have the best reach so far (about ${best.avgReach.toLocaleString()} each).`;
  return `Tip: ${best.label} feed posts have reached the most people so far (about ${best.avgReach.toLocaleString()} each, ${best.posts} posts).`;
}
