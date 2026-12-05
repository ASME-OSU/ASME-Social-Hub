import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {renderEventPage} from '../docs/event-page.mjs';
import {flyerHtml} from '../docs/flyer-render.mjs';
import {campaignInsightsMarkup} from '../docs/campaign-insights.mjs';
import {archiveAnalyticsMarkup} from '../docs/archive-analytics.mjs';

// Campaign text comes from officers, imported issues and the external calendar feed,
// and member event pages are public. None of it may become markup or a script URL.
const evil='"><img src=x onerror=alert(1)><script>alert(2)</script>';
const evilUrl='javascript:alert(3)';
const config=JSON.parse(await readFile(new URL('../config/chapter.json',import.meta.url),'utf8'));
const campaign={id:'2026-12-10-hostile',year:config.activeYear,title:evil,description:evil,type:evil,start:'2026-12-10T18:00:00-05:00',end:'2026-12-10T19:00:00-05:00',food:true,
  location:{name:evil,address:evil},rsvpUrl:evilUrl,flyerUrl:evilUrl,campaign:{},status:{},
  results:{feed:{mediaId:'1',postedAt:'2026-12-03T17:00:00Z',permalink:evilUrl},insights:[{channel:'feed',day:1,at:'2026-12-04T17:00:00Z',mediaId:'1',metrics:{likes:3,reach:9}}]},log:[{message:evil}]};

function assertInert(html,where) {
  assert.doesNotMatch(html,/<img src=x/i,`${where}: raw <img> from data`);
  assert.doesNotMatch(html,/<script>alert/i,`${where}: raw <script> from data`);
  assert.doesNotMatch(html,/(?:href|src)=["']?\s*javascript:/i,`${where}: javascript: URL`);
}

test('public member event pages render hostile campaign text inertly',()=>{
  assertInert(renderEventPage(campaign,config),'event page');
});

test('flyers render hostile campaign text inertly in feed and story formats',async()=>{
  const names=(await readdir(new URL('../templates/',import.meta.url))).filter(f=>f.endsWith('.html'));
  assert.ok(names.length>=5);
  for(const name of names) {
    const template=await readFile(new URL(`../templates/${name}`,import.meta.url),'utf8');
    for(const format of ['feed','story']) assertInert(flyerHtml(template,campaign,config,format),`${name} ${format}`);
  }
});

test('dashboard insight and archive markup render hostile campaign text inertly',()=>{
  assertInert(campaignInsightsMarkup(campaign,{timezone:config.timezone}),'insights');
  assertInert(archiveAnalyticsMarkup([campaign],{timezone:config.timezone,typeName:x=>x}),'archive analytics');
});
