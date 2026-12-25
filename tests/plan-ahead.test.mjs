import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {planBy,unplannedEvents,calendarDates,scheduleNotes} from '../docs/plan-ahead.mjs';
import {suggestedType,mentionsFood} from '../docs/campaign-reuse.mjs';
import {nextUpMarkup,calendarMarkup} from '../docs/content-calendar.mjs';
import {plannedPosts} from '../docs/post-plan.mjs';
import {refreshCandidates} from '../scripts/ical.mjs';

const config={timezone:'America/New_York',activeYear:'2026-27',defaultCadence:{feed:{daysBefore:7,time:'12:00'},story:{daysBefore:3,time:'12:00'}},integrations:{groupme:{enabled:true,mode:'bot'}}};
const now=Date.parse('2027-01-05T15:00:00Z'),zone=config.timezone;
const skating={uid:'skate',source:{uid:'skate'},title:'ASME ice skating',start:'2027-01-20T22:30:00.000Z',end:'2027-01-21T00:30:00.000Z',allDay:false};
const allDay=(title,start,end)=>({uid:title,source:{uid:title},title,start:start+'T00:00:00.000Z',end:end+'T00:00:00.000Z',allDay:true});
const campaign=(id,start,extra={})=>({id,title:id,year:'2026-27',start,campaign:{feed:{enabled:true,daysBefore:7,time:'12:00'},story:{enabled:false}},status:{feed:'pending'},results:{},...extra});

test('plan-by date is when the usual first post would go out',()=>{
  const ahead=planBy(skating,config,now);
  assert.equal(ahead.at,'2027-01-13T17:00:00.000Z');
  assert.equal(ahead.state,'ahead');
  assert.equal(ahead.text,'Plan by Wed, Jan 13 · in 8 days');
  assert.equal(planBy(skating,config,Date.parse('2027-01-12T15:00:00Z')).state,'soon');
  assert.deepEqual([planBy(skating,config,Date.parse('2027-01-14T15:00:00Z'))].map(p=>[p.state,p.text]),[['passed','Usual first post (Wed, Jan 13) has passed · use Last minute']]);
  assert.equal(planBy(allDay('Break','2027-03-15','2027-03-20'),config,now),null);
});

test('unplanned events skip ones with a campaign, including one made by hand',()=>{
  const list=campaigns=>unplannedEvents([skating,allDay('Break','2027-03-15','2027-03-20')],campaigns,{now,timezone:zone}).map(e=>e.uid);
  assert.deepEqual(list([]),['skate']);
  assert.deepEqual(list([{id:'x',title:'Skating',start:skating.start,source:{kind:'ical',uid:'skate'}}]),[]);
  assert.deepEqual(list([{id:'x',title:'Ice skating social',start:'2027-01-20T23:00:00Z',source:{kind:'manual'}}]),[],'Same day and similar title');
  assert.deepEqual(list([{id:'x',title:'Resume workshop',start:'2027-01-20T23:00:00Z',source:{kind:'manual'}}]),['skate'],'A different event that day does not hide it');
  assert.deepEqual(list([{id:'x',title:'Ice skating',start:'2027-02-20T23:00:00Z',source:{kind:'manual'}}]),['skate'],'Same title on another day does not hide it');
});

test('all-day dates cover each day up to their exclusive end',()=>{
  const dates=calendarDates([allDay('Spring Break','2027-03-15','2027-03-20'),allDay('Fee deadline','2027-03-15','2027-03-15'),skating,{title:'Bad',allDay:true,start:'nope'},allDay('Endless','2027-05-01','2099-01-01')]);
  assert.deepEqual(dates.get('2027-03-15'),['Spring Break','Fee deadline']);
  assert.deepEqual(dates.get('2027-03-19'),['Spring Break']);
  assert.equal(dates.has('2027-03-20'),false);
  assert.ok(dates.size<50,'A bad end date cannot fill the calendar');
});

test('schedule notes name breaks and same-day posts, and stay quiet otherwise',()=>{
  const candidates=[allDay('Spring Break','2027-03-15','2027-03-20'),allDay('Initial Fee Due Date','2027-01-13','2027-01-14')];
  const notes=(draft,campaigns=[])=>scheduleNotes(draft,{campaigns,candidates,config,now});
  assert.deepEqual(notes(campaign('a','2027-01-20T22:30:00Z')),[],'A fee deadline is not a break');
  assert.deepEqual(notes(campaign('a','2027-03-23T21:30:00Z')),['Instagram feed goes out on Tue, Mar 16, during “Spring Break”.']);
  assert.deepEqual(notes(campaign('a','2027-03-17T21:30:00Z')),['The calendar lists “Spring Break” on the event day, Wed, Mar 17. Check the date.']);
  const other=campaign('b','2027-01-21T22:30:00Z',{title:'Poker',campaign:{feed:{enabled:true,daysBefore:8,time:'17:00'},story:{enabled:false}}});
  assert.deepEqual(notes(campaign('a','2027-01-20T22:30:00Z'),[other]),['Instagram feed goes out on Wed, Jan 13, the same day as “Poker”.']);
  assert.deepEqual(notes(campaign('b','2027-01-20T22:30:00Z'),[other]),[],'A campaign does not clash with its own saved copy');
  assert.deepEqual(notes(campaign('a','2027-01-20T22:30:00Z'),[{...other,cancelled:true}]),[]);
});

test('Next up offers the next event to plan, and reminds when its first post is close',()=>{
  const at=when=>({...skating,plan:planBy(skating,config,when)});
  const idle=nextUpMarkup([],{zone,now,toPlan:at(now)});
  assert.match(idle,/Next to plan/);assert.match(idle,/data-suggest="skate"/);assert.match(idle,/Plan by Wed, Jan 13/);
  const posts=plannedPosts([campaign('Busy','2027-01-25T22:30:00Z')],config,{now});
  assert.doesNotMatch(nextUpMarkup(posts,{zone,now,toPlan:at(now)}),/next-up-todo/,'No reminder while there is time');
  const soon=Date.parse('2027-01-12T15:00:00Z');
  assert.match(nextUpMarkup(posts,{zone,now:soon,toPlan:at(soon)}),/next-up-todo" data-suggest="skate".*Not planned<\/strong> · ASME ice skating/s);
  assert.doesNotMatch(nextUpMarkup([],{zone,now,toPlan:{...at(now),title:'<img src=x>',uid:'"><b>'}}),/<img|"><b>/);
});

test('the month calendar shows unplanned events and collapses a break to one phone row',()=>{
  const html=calendarMarkup([],[],{month:'2027-03',zone,now,unplanned:[{...skating,start:'2027-03-03T22:30:00Z'}],dates:calendarDates([allDay('Spring <Break>','2027-03-15','2027-03-20')])});
  assert.match(html,/1 event without a campaign/);
  assert.match(html,/class="cal-open" data-suggest="skate"/);
  assert.equal((html.match(/Spring &lt;Break&gt;/g)||[]).length,5);
  const quiet=day=>/is-quiet/.test(html.match(new RegExp(`<li class="([^"]*)" aria-label="[A-Za-z]+, March ${day}"`))[1]);
  assert.deepEqual([14,15,16,19,20].map(quiet),[true,false,true,true,true]);
});

test('a calendar event gets a sensible type and never promises food by itself',()=>{
  const types=[{id:'gbm'},{id:'industry-night'},{id:'social'},{id:'workshop'}],type=(title,campaigns)=>suggestedType({title,start:'2027-02-01T22:30:00Z'},{types,campaigns});
  assert.deepEqual(['ASME GB','Career Fair','ASME ice skating event','ASME Study Tables','ASME poker night','Something else'].map(t=>type(t)),['gbm','industry-night','social','workshop','social','']);
  assert.equal(type('ASME Study Tables',[{id:'last',title:'ASME Study Tables',type:'gbm',start:'2026-12-10T22:30:00Z'}]),'gbm','Last time wins');
  assert.equal(suggestedType({title:'ASME GB'},{types:[{id:'lecture'}]}),'','Only the chapter’s own types');
  assert.equal(mentionsFood({title:'ASME ice skating event',description:'Ice Skating'}),false);
  assert.equal(mentionsFood({title:'ASME GB',description:'Free pizza!'}),true);
  assert.equal(mentionsFood({title:'Study tables',description:'No food in the lab'}),false);
});

test('a moved or removed calendar event is reported against its campaign',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'hub-moved-'));
  try{
    await mkdir(path.join(root,'config'));await mkdir(path.join(root,'data/campaigns/2026-27'),{recursive:true});
    await writeFile(path.join(root,'config/chapter.json'),JSON.stringify({icalUrl:'https://calendar.test/a.ics'}));
    const vevent=(uid,day,rule='')=>['BEGIN:VEVENT','UID:'+uid,'DTSTAMP:20261201T000000Z',`DTSTART:202701${day}T223000Z`,`DTEND:202701${day}T233000Z`,...(rule?[rule]:[]),'SUMMARY:Event '+uid,'END:VEVENT'];
    const sync=(...events)=>refreshCandidates({root,now:new Date(now),fetchImpl:async()=>({ok:true,text:async()=>['BEGIN:VCALENDAR','VERSION:2.0','PRODID:test',...events.flat(),'END:VCALENDAR'].join('\r\n')})});
    const save=(event,extra={})=>writeFile(path.join(root,'data/campaigns/2026-27/c.json'),JSON.stringify({id:'c',title:event.title,start:event.start,end:event.end,source:{...event.source,snapshot:{title:event.title,start:event.start,end:event.end,location:'',description:''}},...extra}));
    const [original]=(await sync(vevent('one','20'))).events;await save(original);

    const moved=await sync(vevent('one','27'));
    assert.deepEqual(moved.events,[],'A moved event is not offered as a new one');
    assert.equal(moved.changes[0].source.uid,original.source.uid);
    assert.deepEqual(moved.changes[0].differences.map(d=>d.field),['start','end']);
    await save(original,{start:'2027-01-27T22:30:00.000Z',end:'2027-01-27T23:30:00.000Z'});
    assert.deepEqual((await sync(vevent('one','27'))).changes,[],'Nothing to report once the campaign has the new time');

    await save(original);
    assert.deepEqual((await sync(vevent('other','27'))).changes.map(c=>[c.source.uid,c.removed]),[[original.source.uid,true]]);
    assert.deepEqual((await sync()).changes,[],'An empty feed is a feed problem, not a cancelled event');
    await save(original,{cancelled:true});
    assert.deepEqual((await sync(vevent('other','27'))).changes,[]);

    const weekly=(await sync(vevent('weekly','20','RRULE:FREQ=WEEKLY;COUNT=2'))).events;await save(weekly[0]);
    const one=await sync(vevent('weekly','27','RRULE:FREQ=WEEKLY;COUNT=1'));
    assert.equal(one.changes[0].removed,true,'The next date of a repeating event is a different event');
    assert.equal(one.events.length,1);
  }finally{await rm(root,{recursive:true,force:true});}
});
