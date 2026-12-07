// Caption toolkit: saved hashtag sets that fill the caption-only "Extra
// hashtags" field, plus a caption-length meter. Chapters can replace the sets
// with `hashtagSets` in config/chapter.json ({"Name": ["Tag", ...]}).
export const DEFAULT_HASHTAG_SETS=Object.freeze({
  Career:['EngineeringCareers','Internships','Networking'],
  Social:['BuckeyeNation','StudentLife','GoBucks'],
  Technical:['MechanicalEngineering','Design','Makers'],
});
export function hashtagSets(config){
  const sets=config?.hashtagSets&&typeof config.hashtagSets==='object'&&!Array.isArray(config.hashtagSets)?config.hashtagSets:DEFAULT_HASHTAG_SETS;
  return Object.entries(sets).map(([name,tags])=>[String(name),(Array.isArray(tags)?tags:[]).map(t=>String(t).replace(/^#/,'').replace(/[^\p{L}\p{N}_]/gu,'')).filter(Boolean)]).filter(([,tags])=>tags.length);
}
/** Tags from a set that are not already in the field or the chapter's own hashtags, as "#A #B". */
export function missingTags(text,tags,existing=[]){
  const have=new Set([...String(text||'').split(/[\s,]+/),...existing].map(t=>String(t).replace(/^#+/,'').toLowerCase()).filter(Boolean));
  return tags.filter(t=>!have.has(t.toLowerCase())).map(t=>'#'+t).join(' ');
}
/** Append to a text field with one space between, then notify listeners. */
export function appendText(field,text){
  if(!text)return;
  field.value=(field.value.trim()?field.value.trimEnd()+' ':'')+text;
  for(const type of ['input','change'])field.dispatchEvent(new Event(type,{bubbles:true}));
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/** Mount hashtag-set buttons after the extra-hashtags input. */
export function mountCaptionKit(field,{getConfig}){
  const kit=field.ownerDocument.createElement('div');
  kit.className='caption-kit';
  kit.setAttribute('role','group');kit.setAttribute('aria-label','Add a hashtag set');
  const render=()=>{kit.innerHTML=hashtagSets(getConfig()).map(([name,tags])=>`<button type="button" class="caption-chip" data-tags="${esc(tags.join(' '))}" title="${esc(tags.map(t=>'#'+t).join(' '))}" aria-label="Add ${esc(name)} hashtags: ${esc(tags.map(t=>'#'+t).join(' '))}">＋ ${esc(name)}</button>`).join('');};
  kit.addEventListener('click',e=>{
    const b=e.target.closest('[data-tags]');if(!b)return;
    appendText(field,missingTags(field.value,b.dataset.tags.split(' '),getConfig()?.hashtags||[]));
  });
  (field.closest('label')||field).after(kit);render();
  return {refresh:render};
}
/** Width and colour level for the caption-length bar. */
export function captionMeter(length,limit=2200){
  const ratio=Math.min(1,Math.max(0,length/limit));
  return {percent:Math.round(ratio*100),level:length>limit?'over':ratio>=0.85?'near':'ok'};
}
