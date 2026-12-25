import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CAPTION_LAYOUTS,CAPTION_LIMITS,captionFor,eventName,hasOwnDescription,validateCaption,validateHashtags} from '../docs/caption.mjs';
import {captionIdea,pickFresh,storyIdea} from '../docs/caption-ideas.mjs';
import {eventTheme,themeTags} from '../docs/event-themes.mjs';
import {STORY_BACKGROUNDS,STORY_TONES} from '../docs/story-design.mjs';
import {validateCampaign} from '../scripts/core.mjs';

const config=JSON.parse(await readFile(new URL('../config/chapter.json',import.meta.url),'utf8'));
const event={id:'skate',title:'ASME ice skating event',description:'Skates are included.',type:'social',start:'2027-01-20T17:30:00-05:00',end:'2027-01-20T19:00:00-05:00',location:{name:'Scott Laboratory E141'},food:true};
const seeded=(seed=7)=>()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
const TITLES=['ASME ice skating event','ASME hot chocolate event','Coffee and code','ASME poker night','ASME Pups n’ Study','Career Fair','ASME GB','ASME Racecar Derby','ASME Study Tables','ASME MATLAB Info Session','ASME Bridge Building Competition','ASME Friendsgiving','Bunny Volunteering','ASME Scheduling/BuckeyeLink Tour','ASME Pratt & Whitney Event','ASME Bar Social','Something else entirely','A little less work. A little more together.'];

test('a campaign without a caption keeps the standard format',()=>{
  const standard=captionFor(event,config);
  assert.ok(standard.startsWith('ASME ice skating event\n\nSkates are included.\n\nWednesday, January 20, 2027 at 5:30 PM\nScott Laboratory E141\n'));
  assert.equal(captionFor({...event,caption:{opening:' ',closing:'',layout:'classic'}},config),standard);
});
test('an opening that names the event replaces the title; one that does not keeps it',()=>{
  const named=captionFor({...event,caption:{opening:'Lace up! ⛸️ Join ASME for ice skating.',closing:'See you there!'}},config);
  assert.ok(named.startsWith('Lace up! ⛸️ Join ASME for ice skating.\n\nSkates are included.'));
  assert.ok(!named.includes('ASME ice skating event'));
  assert.match(named,/\n\nSee you there!\n\n#ASME/);
  const unnamed=captionFor({...event,caption:{opening:'Lace up! ⛸️'}},config);
  assert.ok(unnamed.startsWith('Lace up! ⛸️\n\nASME ice skating event\n\nSkates are included.'));
});
test('every layout keeps the date, place, food and hashtags from the event',()=>{
  const outputs=Object.keys(CAPTION_LAYOUTS).map(layout=>captionFor({...event,hashtags:['IceSkating'],caption:{opening:'Lace up!',closing:'Bring a friend!',layout}},config));
  assert.equal(new Set(outputs).size,outputs.length);
  for(const text of outputs){for(const part of ['Wednesday, January 20, 2027 at 5:30 PM','Scott Laboratory E141','Bring a friend!','#IceSkating'])assert.ok(text.includes(part),part);assert.match(text,/food/i);assert.doesNotMatch(text,/\n{3}|undefined|\{/);}
  const noPlace=captionFor({...event,food:false,location:{name:''},caption:{layout:'icons'}},config);
  assert.doesNotMatch(noPlace,/📍|🍽️/);
});
test('dollar signs and template markers in officer text are published literally',()=>{
  const text=captionFor({...event,caption:{opening:"Only $& to skate $1 {title}",closing:"Bring $' {hashtags}"}},config);
  assert.ok(text.includes('Only $& to skate $1 {title}'));assert.ok(text.includes("Bring $' {hashtags}"));
  assert.equal(text.match(/#ASME\b/g).length,1);
});
test('a chapter template without separate detail lines still gets the opening and closing',()=>{
  const text=captionFor({...event,food:false,caption:{opening:'Lace up!',closing:'Bye!',layout:'icons'}},{...config,captionTemplate:'{title} is on {when} at {location}'});
  assert.ok(text.startsWith('Lace up!\n\nASME ice skating event is on Wednesday'));assert.ok(text.endsWith('Bye!'));assert.doesNotMatch(text,/🗓️/);
});
test('event names read naturally inside a sentence',()=>{
  const name=title=>eventName(title,config).name;
  assert.equal(name('ASME ice skating event'),'ice skating');
  assert.equal(name('ASME Racecar Derby'),'the Racecar Derby');
  assert.equal(name('ASME GB'),'our general body meeting');
  assert.equal(name('ASME poker night'),'poker night');
  assert.equal(name('A little less work. A little more together.'),'');
  assert.equal(name(''),'');
});
test('ideas fit the event, are valid, and invent no facts',()=>{
  for(const title of TITLES)for(let seed=1;seed<30;seed++){
    const idea=captionIdea({title},{config,random:seeded(seed)});
    validateCaption({opening:idea.opening,about:idea.about,closing:idea.closing,layout:idea.layout});validateHashtags(idea.tags);
    assert.doesNotMatch(idea.opening,/\{|undefined/);
    assert.ok(idea.about.length>40&&idea.about.length<180,idea.about);assert.ok((`${idea.opening} ${idea.about} ${idea.closing}`.match(/friend(?!sgiving)/gi)||[]).length<=2);
    assert.doesNotMatch(`${idea.opening} ${idea.about} ${idea.closing}`,/\bfree\b|pizza|prizes?\b|no experience|\$|tomorrow|tonight|this week/i,title);
    assert.ok(captionFor({...event,title,caption:{opening:idea.opening,closing:idea.closing,layout:idea.layout}},config).length<2200);
  }
  assert.equal(eventTheme('ASME ice skating event').id,'skating');assert.deepEqual(themeTags('ASME MATLAB Info Session').slice(0,1),['MATLAB']);
  assert.ok(eventTheme('Career Fair').shared);for(let seed=1;seed<40;seed++)assert.doesNotMatch(captionIdea({title:'Career Fair'},{config,random:seeded(seed)}).opening,/Join ASME|You’re invited/);
});
test('a season of the same kind of event does not repeat itself',()=>{
  const campaigns=[];
  for(let i=0;i<4;i++){
    const idea=captionIdea({title:'ASME poker night'},{campaigns,config,random:seeded(i+3)}),story=storyIdea({title:'ASME poker night'},{campaigns,random:seeded(i+3)});
    assert.notEqual(campaigns.at(-1)?.storyDesign.background,story.background);
    assert.notEqual(campaigns.at(-1)?.caption.closing,idea.closing);assert.notEqual(campaigns.at(-1)?.caption.layout,idea.layout);
    campaigns.push({id:'p'+i,start:`2027-0${i+1}-10T17:00:00-05:00`,caption:{opening:idea.opening,closing:idea.closing,layout:idea.layout},storyDesign:story});
  }
  const leads=campaigns.map(c=>eventTheme('poker').leads.find(lead=>c.caption.opening.startsWith(lead)));
  assert.equal(new Set(leads).size,4);
});
test('trying another always changes the wording, layout and design',()=>{
  let idea=captionIdea({title:'Career Fair'},{config,random:seeded(5)}),story=storyIdea({title:'Career Fair'},{random:seeded(5)});
  for(let i=0;i<40;i++){
    const next=captionIdea({title:'Career Fair'},{config,current:idea,random:seeded(i+1)}),design=storyIdea({title:'Career Fair'},{current:story,any:true,random:seeded(i+1)});
    assert.notEqual(next.opening,idea.opening);assert.notEqual(next.about,idea.about);assert.notEqual(next.layout,idea.layout);assert.notEqual(design.background,story.background);assert.notEqual(design.tone,story.tone);
    assert.ok(Object.hasOwn(STORY_BACKGROUNDS,design.background)&&design.background!=='template'&&Object.hasOwn(STORY_TONES,design.tone));
    idea=next;story=design;
  }
  assert.equal(pickFresh(['only'],()=>true,()=>.5,'only'),'only');
});
test('themes only name backgrounds that exist',()=>{for(const title of TITLES)for(const id of eventTheme(title).backgrounds)assert.ok(Object.hasOwn(STORY_BACKGROUNDS,id)&&id!=='template',id);});
test('saved captions are validated',()=>{
  const campaign={...event,campaign:{feed:{enabled:true,daysBefore:3,time:'12:00'}},status:{},caption:{opening:'Hi',closing:'Bye',layout:'icons'}};
  assert.doesNotThrow(()=>validateCaption(campaign.caption));assert.doesNotThrow(()=>validateCaption(undefined));
  for(const bad of [null,[],'text',{layout:'fancy'},{opening:4},{extra:'x'},{opening:'x'.repeat(CAPTION_LIMITS.opening+1)},{closing:'x'.repeat(CAPTION_LIMITS.closing+1)},{about:'x'.repeat(CAPTION_LIMITS.about+1)}]){assert.throws(()=>validateCaption(bad));assert.throws(()=>validateCampaign({...campaign,caption:bad}));}
});
test('what to expect fills in for a missing description and never competes with one',()=>{
  const caption={opening:'Lace up! ⛸️ Join ASME for ice skating.',about:'Take a break from classes.',closing:'See you there!'};
  for(const description of ['',undefined,'  ','Ice Skating','ASME ice skating event']){
    const text=captionFor({...event,description,caption},config);
    assert.ok(text.startsWith('Lace up! ⛸️ Join ASME for ice skating.\n\nTake a break from classes.\n\nWednesday'),text);
    assert.equal(hasOwnDescription({...event,description},config),false);
  }
  const own=captionFor({...event,caption},config);
  assert.ok(own.includes('Skates are included.'));assert.ok(!own.includes('Take a break from classes.'));
  assert.ok(captionFor({...event,description:'',caption:{about:'Take a break from classes.'}},config).startsWith('ASME ice skating event\n\nTake a break from classes.'));
});
test('titles that only look like a theme are not given its wording',()=>{
  assert.equal(eventTheme('ASME Hot Dog Social').id,'food');assert.equal(eventTheme('Dog therapy night').id,'animals');
  assert.equal(eventTheme('Pickleball Tournament').id,'social');assert.equal(eventTheme('Costume contest').id,'general');
  assert.equal(eventTheme('ASME Bridge Building Competition').id,'competition');assert.equal(eventTheme('Design Challenge').id,'competition');
});
