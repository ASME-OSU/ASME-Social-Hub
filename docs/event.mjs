import {eventIdentity} from './event-links.mjs';
import {memberEvent} from './event-model.mjs';
import {renderMemberBody} from './event-page.mjs';
export {memberEvent} from './event-model.mjs';

export function bindMemberArtwork(){
 const image=document.querySelector('#event-flyer'),link=document.querySelector('#event-flyer-link'),poster=document.querySelector('#event-poster');
 if(!image||!image.getAttribute('src'))return;
 const show=()=>{link.hidden=false;poster.hidden=true;},hide=()=>{link.hidden=true;poster.hidden=false;};
 image.addEventListener('load',show);image.addEventListener('error',hide);
 if(image.complete){if(image.naturalWidth)show();else hide();}
}

const DAY=24*60*60*1000;
// Friendly relative timing; the date and time above stay the source of truth.
export function countdownLabel(startsAt,endsAt,now=Date.now(),timeZone='America/New_York'){
 const start=Date.parse(startsAt),end=Date.parse(endsAt);
 if(!Number.isFinite(start))return null;
 if(Number.isFinite(end)&&now>=end)return {text:'This event has passed',state:'past'};
 if(now>=start)return {text:'Happening now',state:'live'};
 const day=t=>new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(t);
 const days=Math.round((Date.parse(day(start))-Date.parse(day(now)))/DAY);
 if(days<=0){const hours=Math.floor((start-now)/3600000);return {text:hours<1?`Starts in ${Math.max(1,Math.ceil((start-now)/60000))} min`:'Today',state:'soon'};}
 if(days===1)return {text:'Tomorrow',state:'soon'};
 return {text:days<14?`In ${days} days`:`In ${Math.round(days/7)} weeks`,state:'upcoming'};
}

function bindMemberExtras(timeZone){
 const chip=document.querySelector('#event-countdown');
 if(chip&&!document.body.classList.contains('is-cancelled')){
  const update=()=>{const label=countdownLabel(chip.dataset.starts,chip.dataset.ends,Date.now(),timeZone);chip.hidden=!label;if(label){chip.textContent=label.text;chip.dataset.state=label.state;document.body.classList.toggle('is-past',label.state==='past');}};
  update();setInterval(update,60000);
 }
 const share=document.querySelector('#event-share');
 if(share){
  share.hidden=false;
  share.addEventListener('click',async()=>{
   const data={title:document.querySelector('#event-title')?.textContent||document.title,url:document.querySelector('link[rel=canonical]')?.href||location.href};
   try{if(navigator.share){await navigator.share(data);return;}await navigator.clipboard.writeText(data.url);share.textContent='Link copied';setTimeout(()=>{share.textContent='Share event';},2200);}
   catch(error){if(error?.name!=='AbortError'){share.textContent='Copy the address bar link';setTimeout(()=>{share.textContent='Share event';},3000);}}
  });
 }
}

async function loadEvent() {
  const $=selector=>document.querySelector(selector),status=$('#event-status');
  try {
    const {year,id}=eventIdentity(location.search);
    const load=async path=>{let response;try{response=await fetch(path);}catch{throw Error('The event could not be loaded. Check your connection and try again.');}if(!response.ok)throw Error(response.status===404?'This event could not be found. Check the link or contact the chapter.':'The event is temporarily unavailable. Please try again.');return response.json();};
    const [config,campaign]=await Promise.all([load('./config/chapter.json'),load(`./data/campaigns/${encodeURIComponent(year)}/${encodeURIComponent(id)}.json`)]);
    if(campaign.year!==year||campaign.id!==id)throw Error('This event could not be found.');
    memberEvent(campaign,config);
    document.title=`${campaign.title} · ${config.chapterName||'Chapter event'}`;
    document.body.innerHTML=renderMemberBody(campaign,config,{site:new URL('./',location.href).href});
    document.body.classList.toggle('is-cancelled',Boolean(campaign.cancelled));
    bindMemberArtwork();bindMemberExtras(config.timezone);
    return;
  } catch(error) {status.textContent=error.message||'The event could not be loaded. Please try again later.';status.classList.add('event-error');$('#event-recovery').hidden=false;$('#event-retry').hidden=/invalid|incomplete|no longer available|could not be found/.test(error.message);}
  finally {$('#event-content').setAttribute('aria-busy','false');}
}
if(typeof document!=='undefined'){if(document.body.dataset.eventRendered){bindMemberArtwork();bindMemberExtras(document.body.dataset.timezone);}else {document.querySelector('#event-retry')?.addEventListener('click',()=>location.reload());loadEvent();}}
