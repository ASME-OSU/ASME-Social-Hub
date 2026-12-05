// Posting windows: officers pick a part of the day instead of an exact minute.
// A window is stored as its start time in the existing `time` field, so the
// dispatcher, calendar math and older campaigns are unchanged. Any other time
// is an exact time. A post counts as late only after its window ends.
export const POST_WINDOWS=Object.freeze([
  {id:'early-morning',label:'Early morning',start:'07:00',end:'09:00',range:'7–9 AM'},
  {id:'late-morning',label:'Late morning',start:'09:00',end:'12:00',range:'9 AM–noon'},
  {id:'midday',label:'Midday',start:'12:00',end:'14:00',range:'noon–2 PM'},
  {id:'afternoon',label:'Afternoon',start:'14:00',end:'17:00',range:'2–5 PM'},
  {id:'evening',label:'Evening',start:'17:00',end:'20:00',range:'5–8 PM'},
].map(Object.freeze));
const EXACT='exact';
const minutes=time=>{const m=/^(\d{2}):(\d{2})$/.exec(time||'');return m?Number(m[1])*60+Number(m[2]):NaN;};

export function windowFor(time){return POST_WINDOWS.find(w=>w.start===time)||null;}
export function windowText(time){const w=windowFor(time);return w?`${w.label} (${w.range})`:'';}
/** When a post due at `dueAt` for `time` stops being on time: the window's end, or null for exact times. */
export function windowEndsAt(dueAt,time){
  const w=windowFor(time),due=Date.parse(dueAt);
  return w&&Number.isFinite(due)?new Date(due+(minutes(w.end)-minutes(w.start))*60000).toISOString():null;
}

/** Put a window picker in front of each `input[type=time][data-post-window]`; the input stays the saved value. */
export function syncPostWindows(root){
  for(const input of root.querySelectorAll('input[type="time"][data-post-window]')){
    let select=input.previousElementSibling?.matches?.('select.post-window')?input.previousElementSibling:null;
    if(!select){
      select=input.ownerDocument.createElement('select');
      select.className='post-window';
      select.setAttribute('aria-label',`${input.getAttribute('aria-label')||'Posting time'} window`);
      select.innerHTML=POST_WINDOWS.map(w=>`<option value="${w.start}">${w.label}</option>`).join('')+`<option value="${EXACT}">Exact time…</option>`;
      select.addEventListener('change',()=>{
        if(select.value!==EXACT){input.value=select.value;for(const type of ['input','change'])input.dispatchEvent(new Event(type,{bubbles:true}));}
        select.dataset.exact=String(select.value===EXACT);
        input.hidden=select.value!==EXACT;
        if(select.value===EXACT)input.focus();
        syncPostWindows(input.form||input.ownerDocument);
      });
      const hint=input.ownerDocument.createElement('small');
      hint.className='post-window-hint';
      input.before(select);input.after(hint);
    }
    select.value=select.dataset.exact==='true'||!windowFor(input.value)?EXACT:input.value;
    select.disabled=input.disabled;
    input.hidden=select.value!==EXACT;
    const hint=input.nextElementSibling?.matches?.('.post-window-hint')?input.nextElementSibling:null;
    if(hint){const w=windowFor(select.value);hint.hidden=!w;hint.textContent=w?`Goes out ${w.range}`:'';}
  }
}

/** Forget an officer's "Exact time" choice when the editor loads another campaign. */
export function resetPostWindows(root){
  for(const select of root.querySelectorAll('select.post-window'))delete select.dataset.exact;
  syncPostWindows(root);
}
