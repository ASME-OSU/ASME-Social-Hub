// The editor's Instagram caption block. A new campaign starts with an idea that
// fits its title; it keeps up with title edits until the officer changes a field,
// and from then on that field is theirs.
import {CAPTION_LAYOUTS,eventName,hasOwnDescription} from './caption.mjs';
import {captionIdea,fillOpening} from './caption-ideas.mjs';
import {eventTheme} from './event-themes.mjs';

const FIELDS=['opening','about','closing','layout','tags'];
const tagText=tags=>tags.map(tag=>'#'+tag).join(' ');
export function createCaptionControls({form,getConfig,getCampaigns,getExcludeId=()=>null,onChange=()=>{},onTheme=()=>{},random=Math.random}){
  const f=form.elements,input={opening:f.captionOpening,about:f.captionAbout,closing:f.captionClosing,layout:f.captionLayout,tags:f.hashtags};
  const button=document.querySelector('#caption-shuffle'),help=document.querySelector('#caption-builder-help'),aboutField=document.querySelector('#caption-about-field'),aboutNote=document.querySelector('#caption-about-note');
  let idea=null,mine=new Set(),active=false,named=null,stock=null;
  const title=()=>f.title.value.trim();
  /** The officer's own description takes the place of the what-to-expect line. */
  const described=()=>hasOwnDescription({title:title(),description:f.description.value},getConfig());
  function showAbout(){const own=described();aboutField.hidden=own;aboutNote.hidden=!own;}
  function describe(){
    help.textContent=active?(idea?'Written from your event title. Edit anything, or try another.':'Add a title and we’ll write a first version.'):'This campaign uses the standard format, with the title first. Try another to add an opening line.';
    button.disabled=!title();showAbout();
  }
  function write(){
    const values={...idea,tags:tagText(idea.tags)};
    for(const key of FIELDS)if(!mine.has(key))input[key].value=values[key];
  }
  function next(){idea=captionIdea({title:title()},{campaigns:getCampaigns(),config:getConfig(),excludeId:getExcludeId(),current:idea||{},random});write();}
  /** Keep an untouched idea in step with the title; a new subject gets a new idea. */
  function follow(){
    if(active&&title()){
      if(!idea||eventTheme(title()).id!==idea.theme){next();onTheme();}
      else {idea.opening=fillOpening(idea.parts,title(),getConfig());write();}
    } else if(active&&idea){
      // The title was cleared: take back what was written for it.
      idea=null;for(const key of FIELDS)if(!mine.has(key))input[key].value=key==='layout'?'classic':'';
      onTheme();
    } else if(!active){
      const {name}=eventName(title(),getConfig()),theme=eventTheme(title()),same=!stock||theme.id===stock.theme;
      if(named&&name&&!mine.has('opening')){const text=named.join(name);input.opening.value=!same&&stock.lead?text.replace(stock.lead,()=>theme.leads[0]):text;}
      if(stock?.about&&!mine.has('about'))input.about.value=same?stock.about:theme.about[0];
    }
    describe();
  }
  for(const key of FIELDS)for(const type of ['input','change'])input[key].addEventListener(type,()=>mine.add(key));
  f.title.addEventListener('input',()=>{const before=input.opening.value;follow();if(input.opening.value!==before)onChange();});
  for(const type of ['input','change'])f.description.addEventListener(type,showAbout);
  button.addEventListener('click',()=>{
    if(!title())return;
    active=true;named=null;
    // Hashtags the officer typed stay; the wording and layout are what "try another" is for.
    mine=new Set(mine.has('tags')?['tags']:[]);next();describe();onChange();
  });
  return {
    /** `fresh` campaigns (new, from the calendar, or a duplicate) get an idea; saved ones show what was saved. */
    reset(campaign,{fresh=false}={}){
      idea=null;active=fresh;mine=new Set();
      const saved=fresh?{}:campaign?.caption||{};
      input.opening.value=saved.opening||'';input.about.value=saved.about||'';input.closing.value=saved.closing||'';input.layout.value=saved.layout||'classic';
      if(f.hashtags.value.trim())mine.add('tags');
      // Saved wording that came from the title follows a corrected title.
      const {name}=eventName(title(),getConfig());named=!fresh&&name&&saved.opening?.includes(name)?saved.opening.split(name):null;
      const theme=eventTheme(title());stock=fresh?null:{theme:theme.id,lead:theme.leads.find(lead=>saved.opening?.startsWith(lead)),about:theme.about.includes(saved.about)?saved.about:null};
      follow();
    },
    /** Values set by "Reuse setup" count as the officer's choice. */
    keep(key){mine.add(key);},
    refresh:showAbout,
    /** The record's `caption`, or undefined for the chapter's standard format. */
    read(){
      const about=described()?'':input.about.value.trim();
      const caption={opening:input.opening.value.trim(),...(about?{about}:{}),closing:input.closing.value.trim(),layout:Object.hasOwn(CAPTION_LAYOUTS,input.layout.value)?input.layout.value:'classic'};
      return caption.opening||about||caption.closing||caption.layout!=='classic'?caption:undefined;
    }
  };
}
