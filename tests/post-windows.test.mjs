import test from 'node:test';
import assert from 'node:assert/strict';
import {POST_WINDOWS,windowFor,windowText,windowEndsAt} from '../docs/post-windows.mjs';
import {postingHealth} from '../scripts/posting-health.mjs';

test('windows are stored as their start time and do not overlap',()=>{
  assert.deepEqual(POST_WINDOWS.map(w=>w.start),['07:00','09:00','12:00','14:00','17:00']);
  for(const [i,w] of POST_WINDOWS.entries())if(i)assert.equal(POST_WINDOWS[i-1].end,w.start);
  assert.equal(windowFor('12:00').id,'midday');assert.equal(windowFor('12:30'),null);assert.equal(windowFor(undefined),null);
  assert.equal(windowText('09:00'),'Late morning (9 AM–noon)');assert.equal(windowText('10:15'),'');
});

test('a window post is on time until its window ends; exact times have no window',()=>{
  assert.equal(windowEndsAt('2026-11-01T17:00:00.000Z','12:00'),'2026-11-01T19:00:00.000Z');
  assert.equal(windowEndsAt('2026-11-01T14:00:00.000Z','09:00'),'2026-11-01T17:00:00.000Z');
  assert.equal(windowEndsAt('2026-11-01T17:30:00.000Z','12:30'),null);
  assert.equal(windowEndsAt(null,'12:00'),null);
});

test('posting health publishes window ends for feed, story, GroupMe and follow-ups',()=>{
  const config={chapterName:'Chapter',activeYear:'2026-27',timezone:'America/New_York',defaultCadence:{feed:{daysBefore:7,time:'12:00'},story:{daysBefore:3,time:'12:00'}},integrations:{groupme:{enabled:true,mode:'bot'}}};
  const campaign={id:'w',year:'2026-27',title:'W',start:'2026-11-08T18:00:00-05:00',end:'2026-11-08T19:00:00-05:00',revision:1,
    campaign:{story:{daysBefore:3,time:'17:00'},feed:{daysBefore:7,time:'12:30'},groupme:{enabled:true,announce:true,daysBefore:7,time:'09:00',followUp:{enabled:true,daysBefore:1,time:'17:00'}}}};
  const c=postingHealth({config,campaigns:[campaign],now:new Date('2026-10-19T12:00:00Z')}).campaigns[0].channels;
  assert.equal(c.feed.windowEndsAt,null,'exact time');
  assert.equal(c.story.dueAt,'2026-11-05T22:00:00.000Z');assert.equal(c.story.windowEndsAt,'2026-11-06T01:00:00.000Z');
  assert.equal(c.groupme.dueAt,'2026-11-01T14:00:00.000Z');assert.equal(c.groupme.windowEndsAt,'2026-11-01T17:00:00.000Z');
  assert.equal(c.groupme.followUp.dueAt,'2026-11-07T22:00:00.000Z');assert.equal(c.groupme.followUp.windowEndsAt,'2026-11-08T01:00:00.000Z');
});
