import test from 'node:test';
import assert from 'node:assert/strict';
import {countdownLabel} from '../docs/event.mjs';
import {mapsLink,memberEvent} from '../docs/event-model.mjs';

const start='2026-12-10T22:30:00.000Z',end='2026-12-10T23:30:00.000Z',at=iso=>Date.parse(iso);
test('countdown uses chapter calendar days, then live and past states',()=>{
  assert.deepEqual(countdownLabel(start,end,at('2026-12-05T15:00:00Z')),{text:'In 5 days',state:'upcoming'});
  assert.deepEqual(countdownLabel(start,end,at('2026-12-10T03:00:00Z')),{text:'Tomorrow',state:'soon'},'still Dec 9 in Columbus');
  assert.deepEqual(countdownLabel(start,end,at('2026-12-10T15:00:00Z')),{text:'Today',state:'soon'});
  assert.deepEqual(countdownLabel(start,end,at('2026-12-10T22:05:00Z')),{text:'Starts in 25 min',state:'soon'});
  assert.deepEqual(countdownLabel(start,end,at('2026-12-10T23:00:00Z')),{text:'Happening now',state:'live'});
  assert.deepEqual(countdownLabel(start,end,at('2026-12-11T00:00:00Z')),{text:'This event has passed',state:'past'});
  assert.deepEqual(countdownLabel(start,end,at('2026-11-01T12:00:00Z')),{text:'In 6 weeks',state:'upcoming'});
  assert.equal(countdownLabel('not a date',end,at('2026-12-05T15:00:00Z')),null);
});

test('directions link to a maps search, never for placeholders',()=>{
  const config={school:'The Ohio State University',timezone:'America/New_York'};
  assert.equal(mapsLink({location:{name:'Scott Laboratory E141'}},config),'https://www.google.com/maps/search/?api=1&query=Scott%20Laboratory%20E141%2C%20The%20Ohio%20State%20University');
  assert.equal(mapsLink({location:{name:'Lab',address:'201 W 19th Ave, Columbus, OH'}},config),'https://www.google.com/maps/search/?api=1&query=201%20W%2019th%20Ave%2C%20Columbus%2C%20OH');
  for(const location of ['','TBA','Online via Zoom','Zoom',{name:'  '}])assert.equal(mapsLink({location},config),'');
  const model=memberEvent({title:'T',start,end,location:{name:'Scott Lab'},food:true},config);
  assert.equal(model.food,true);assert.equal(model.startsAt,start);assert.equal(model.endsAt,end);
  assert.equal(memberEvent({title:'T',start,location:'Scott Lab'},config).endsAt,'2026-12-10T23:30:00.000Z','an hour when no end is set');
});
