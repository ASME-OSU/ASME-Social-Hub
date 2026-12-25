import test from 'node:test';
import assert from 'node:assert/strict';
import {plannedPosts,upcomingPosts,crowdedDays,untilLabel} from '../docs/post-plan.mjs';
import {nextUpMarkup,calendarMarkup,shiftMonth,dayLabel} from '../docs/content-calendar.mjs';
import {presetSchedule,matchingPreset,fitToEvent} from '../docs/schedule-presets.mjs';
import {previousCampaign,titleWords} from '../docs/campaign-reuse.mjs';
import {missingTags,hashtagSets,captionMeter} from '../docs/caption-kit.mjs';
import {windowContaining,windowPerformance,bestWindow,windowHint} from '../docs/window-insights.mjs';
import {captionFor,parseHashtags,validateHashtags} from '../docs/caption.mjs';
import {validateCampaign} from '../scripts/core.mjs';

const config={timezone:'America/New_York',defaultCadence:{feed:{daysBefore:7,time:'12:00'},story:{daysBefore:3,time:'12:00'}},hashtags:['ASME','Engineering'],eventTypes:[{id:'gbm',name:'GBM'}]};
const campaign=(over={})=>({id:'2026-12-10-study',year:'2026-27',title:'ASME Study Tables',type:'gbm',start:'2026-12-10T22:30:00.000Z',end:'2026-12-11T00:00:00.000Z',food:false,
  campaign:{feed:{enabled:true,daysBefore:7,time:'12:00'},story:{enabled:true,daysBefore:3,time:'09:00'},groupme:{enabled:true,announce:true,daysBefore:7,time:'17:00',followUp:{enabled:true,daysBefore:1,time:'12:00'}}},
  status:{feed:'done',story:'pending'},results:{feed:{postedAt:'2026-12-03T17:00:05Z'}},...over});

test('plannedPosts lists every channel with its state, soonest first',()=>{
  const posts=plannedPosts([campaign()],config,{now:Date.parse('2026-12-07T12:00:00Z')});
  assert.deepEqual(posts.map(p=>[p.channel,p.at,p.state]),[
    ['feed','2026-12-03T17:00:00.000Z','posted'],
    ['groupme','2026-12-03T22:00:00.000Z','missed'],
    ['story','2026-12-07T14:00:00.000Z','scheduled'],
    ['groupmeFollowUp','2026-12-09T17:00:00.000Z','scheduled'],
  ]);
  assert.equal(upcomingPosts(posts)[0].channel,'story');
  const early=plannedPosts([campaign()],config,{now:Date.parse('2026-12-04T10:00:00Z')});
  assert.equal(early.find(p=>p.channel==='groupme').state,'late','Late until the dispatcher stops retrying');
  assert.equal(plannedPosts([campaign()],config,{now:Date.parse('2026-12-10T23:00:00Z')}).find(p=>p.channel==='groupmeFollowUp').state,'missed','Missed once the event starts');
});

test('plannedPosts skips cancelled and deleted campaigns and disabled channels',()=>{
  assert.equal(plannedPosts([campaign({cancelled:true}),campaign({deletedAt:'2026-12-01T00:00:00Z'})],config).length,0);
  const posts=plannedPosts([campaign({campaign:{feed:{enabled:false},story:{enabled:true,daysBefore:0,time:'09:00'}}})],config);
  assert.deepEqual(posts.map(p=>p.channel),['story']);
});

test('crowdedDays flags one channel used by two campaigns on the same local day',()=>{
  const a=campaign(),b=campaign({id:'other',title:'Poker night',start:'2026-12-10T23:00:00.000Z'});
  const days=crowdedDays(plannedPosts([a,b],config,{now:Date.parse('2026-12-01T00:00:00Z')}),config.timezone);
  assert.deepEqual(days.get('2026-12-03').map(d=>d.channel).sort(),['feed','groupme']);
  assert.deepEqual(days.get('2026-12-03').find(d=>d.channel==='feed').titles,['ASME Study Tables','Poker night']);
});

test('untilLabel and dayLabel speak in chapter time',()=>{
  const now=Date.parse('2026-12-07T15:00:00Z');
  assert.equal(untilLabel('2026-12-07T15:30:00Z',now,config.timezone),'in 30 min');
  assert.equal(untilLabel('2026-12-07T20:00:00Z',now,config.timezone),'in 5 h');
  assert.equal(untilLabel('2026-12-08T17:00:00Z',now,config.timezone),'tomorrow');
  assert.equal(untilLabel('2026-12-10T17:00:00Z',now,config.timezone),'in 3 days');
  assert.equal(untilLabel('2026-12-07T14:00:00Z',now,config.timezone),'due now');
  assert.equal(dayLabel('2026-12-08T04:30:00Z',config.timezone,now),'Today');
});

test('Next up shows the next real post and an empty state',()=>{
  const posts=plannedPosts([campaign()],config,{now:Date.parse('2026-12-04T10:00:00Z')});
  const html=nextUpMarkup(posts,{zone:config.timezone,now:Date.parse('2026-12-04T10:00:00Z')});
  assert.match(html,/GroupMe/);assert.match(html,/Running late/);assert.match(html,/data-detail="2026-12-10-study"/);
  assert.match(nextUpMarkup([],{zone:config.timezone}),/Nothing scheduled right now/);
  const xss=nextUpMarkup(plannedPosts([campaign({title:'<img src=x onerror=alert(1)>'})],config),{zone:config.timezone,now:0});
  assert.doesNotMatch(xss,/<img src=x/);
});

test('calendarMarkup lays out the month with posts, events and busy days',()=>{
  const posts=plannedPosts([campaign(),campaign({id:'b',title:'Poker'})],config);
  const html=calendarMarkup(posts,[campaign()],{month:'2026-12',zone:config.timezone,now:Date.parse('2026-12-07T15:00:00Z')});
  assert.match(html,/December 2026/);
  assert.equal((html.match(/class="cal-cell(?! is-blank)/g)||[]).length,31);
  assert.equal((html.match(/is-blank/g)||[]).length,2);// Dec 1 2026 is a Tuesday
  assert.match(html,/is-today/);assert.match(html,/Busy day/);assert.match(html,/cal-event/);
  assert.equal(shiftMonth('2026-12',1),'2027-01');assert.equal(shiftMonth('2027-01',-1),'2026-12');
});

test('presets fit same-day posts before the event',()=>{
  assert.deepEqual(presetSchedule('standard','17:30').story,{daysBefore:0,time:'12:00'});
  assert.deepEqual(presetSchedule('standard','10:00').story,{daysBefore:0,time:'07:00'});
  assert.deepEqual(presetSchedule('standard','08:00').story,{daysBefore:1,time:'12:00'});
  assert.deepEqual(fitToEvent({daysBefore:3,time:'17:00'},'08:00'),{daysBefore:3,time:'17:00'});
  const last=presetSchedule('last-minute','08:30');
  assert.ok(last.followUp.daysBefore<last.groupme.daysBefore||last.followUp.time>last.groupme.time);
  assert.equal(matchingPreset({feed:{daysBefore:'7',time:'09:00'},story:{daysBefore:'0',time:'12:00'}},'17:30'),'standard');
  assert.equal(matchingPreset({feed:{daysBefore:'5',time:'09:00'},story:{daysBefore:'0',time:'12:00'}},'17:30'),null);
});

test('previousCampaign finds the last real run of a recurring event',()=>{
  const old=campaign({id:'old',title:'ASME Study Tables',start:'2025-12-10T22:30:00Z'}),older=campaign({id:'older',title:'Study tables (fall)',start:'2024-12-10T22:30:00Z'});
  const demo=campaign({id:'demo',demo:true,title:'Study Tables',start:'2026-01-10T22:30:00Z'});
  assert.deepEqual(titleWords('ASME Industry Night 2026'),['industry']);
  assert.equal(previousCampaign([older,old,demo],{title:'Study Tables',start:'2026-12-10T22:30:00Z'}).id,'old');
  assert.equal(previousCampaign([old],{title:'Poker night',start:'2026-12-10T22:30:00Z'}),null);
  assert.equal(previousCampaign([old],{title:'Study Tables',start:'2025-12-10T22:30:00Z'}),null);
});

test('campaign hashtags join the caption only, deduplicated and validated',()=>{
  assert.deepEqual(parseHashtags('#Internships, #networking #Internships  asme'),['Internships','networking','asme']);
  const caption=captionFor(campaign({description:'Come study',hashtags:['Internships','asme']}),config);
  assert.match(caption,/#ASME #Engineering #Internships$/);
  assert.throws(()=>validateHashtags(['C++']),/letters, numbers and underscores/);
  assert.throws(()=>validateHashtags(Array.from({length:11},(_,i)=>'t'+i)),/at most 10/);
  validateCampaign(campaign({hashtags:['Internships']}));
  assert.throws(()=>validateCampaign(campaign({hashtags:'Internships'})),/Hashtags must be a list/);
});

test('caption kit offers missing tags and a length meter',()=>{
  assert.equal(missingTags('#internships',['Internships','Networking'],['ASME']),'#Networking');
  assert.equal(missingTags('',['ASME'],['ASME']),'');
  assert.deepEqual(hashtagSets({hashtagSets:{Fun:['#Go Bucks!']}}),[['Fun',['GoBucks']]]);
  assert.equal(hashtagSets({}).length,3);
  assert.deepEqual(captionMeter(1100),{percent:50,level:'ok'});
  assert.equal(captionMeter(2000).level,'near');assert.equal(captionMeter(2300).level,'over');
});

test('window insights compare windows only with enough posts',()=>{
  assert.equal(windowContaining('17:30').id,'evening');assert.equal(windowContaining('22:00'),null);
  const posted=(id,time,reach)=>campaign({id,campaign:{feed:{enabled:true,daysBefore:7,time}},results:{feed:{postedAt:'2026-01-01T00:00:00Z'},insights:[{channel:'feed',recordedAt:'2026-01-02T00:00:00Z',metrics:{reach,likes:2}}]}});
  const rows=windowPerformance([posted('a','12:00',100),posted('b','12:30',120),posted('c','17:00',300)]);
  assert.equal(rows.find(r=>r.window==='midday').posts,2);
  assert.equal(bestWindow(rows),null);
  const more=windowPerformance([posted('a','12:00',100),posted('b','12:30',120),posted('c','17:00',300),posted('d','18:00',260)]);
  assert.equal(bestWindow(more).window,'evening');
  assert.match(windowHint(more,'12:00'),/^Tip: Evening/);
  assert.match(windowHint(more,'17:00'),/^Good pick/);
});

test('the plan only promises posts the dispatcher will send',()=>{
  const config={timezone:'America/New_York',activeYear:'2026-27',defaultCadence:{feed:{daysBefore:7,time:'12:00'},story:{daysBefore:3,time:'12:00'}},integrations:{groupme:{enabled:true,mode:'bot'},linkedin:{enabled:false}}};
  const now=Date.parse('2026-10-20T16:00:00Z'),bot={enabled:true,announce:true,daysBefore:7,time:'17:00',followUp:{enabled:true,daysBefore:1,time:'17:00'}};
  const make=(extra={})=>({id:'x',year:'2026-27',title:'Panel',start:'2026-10-29T21:30:00Z',campaign:{feed:{enabled:true,daysBefore:7,time:'12:00'},groupme:bot,linkedin:{enabled:true,daysBefore:7,time:'12:00'}},...extra});
  const states=(c,cfg=config,at=now)=>Object.fromEntries(plannedPosts([c],cfg,{now:at}).map(p=>[p.channel,p.state]));
  assert.deepEqual(states(make()),{feed:'scheduled',groupme:'scheduled',groupmeFollowUp:'scheduled',linkedin:'paused'},'LinkedIn is paused for the chapter');
  for(const extra of [{year:'2027-28'},{archived:true}]){assert.deepEqual([...new Set(Object.values(states(make(extra))))],['paused']);assert.deepEqual(upcomingPosts(plannedPosts([make(extra)],config,{now})),[]);}
  assert.equal(states(make({year:'2025-26',status:{feed:'done'},results:{feed:{postedAt:'2026-10-19T16:00:00Z'}}})).feed,'posted','past years keep their history');
  assert.equal(states(make(),{...config,integrations:{groupme:{enabled:false}}}).groupme,'paused');
  // A failed GroupMe message needs an officer; it is not "running late", and its reminder will not go out.
  const failed=make({status:{groupme:'failed'},results:{groupme:{botAttemptedAt:'2026-10-22T21:00:00Z',error:{code:'BOT_OUTCOME_UNKNOWN'}}}}),later=Date.parse('2026-10-23T00:30:00Z');
  assert.equal(states(failed,config,later).groupme,'failed');assert.equal(states(failed,config,later).groupmeFollowUp,'skipped');
  // After the first message, a failed reminder does not mark the first one as failed.
  const reminder=states(make({status:{groupme:'failed'},results:{groupme:{botSentAt:'2026-10-22T21:00:00Z',followUp:{status:'failed'}}}}),config,Date.parse('2026-10-28T22:00:00Z'));
  assert.equal(reminder.groupme,'posted');assert.equal(reminder.groupmeFollowUp,'failed');
});
