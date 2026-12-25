import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';

// Hub v2: Next up, content calendar, quick-schedule presets, reuse last time,
// caption hashtag sets and posting-window insights, on desktop and phone.
export async function checkHubV2(browser,base){
  const config=JSON.parse(await readFile('config/chapter.json','utf8'));config.showExamples=false;config.integrations.groupme={...config.integrations.groupme,enabled:true,mode:'bot'};
  const make=(id,title,start,feedTime,reach,extra={})=>({id,year:config.activeYear,type:'gbm',title,start,end:new Date(Date.parse(start)+3600000).toISOString(),description:`${title} description.`,location:{name:'Scott Laboratory E141'},food:true,revision:1,
    campaign:{feed:{enabled:true,daysBefore:7,time:feedTime},story:{enabled:true,daysBefore:0,time:'12:00'},groupme:{enabled:true,announce:true,daysBefore:7,time:'17:00',followUp:{enabled:true,daysBefore:1,time:'17:00'}}},
    status:reach===null?{feed:'pending',story:'pending'}:{feed:'done',story:'done'},
    results:reach===null?{}:{feed:{postedAt:'2026-10-01T17:00:00Z',mediaId:id},insights:[{channel:'feed',mediaId:id,recordedAt:'2026-10-02T17:00:00Z',metrics:{reach,likes:4}}]},...extra});
  const campaigns=[
    make('past-midday-1','Bridge Building','2026-10-08T21:30:00Z','12:00',100),make('past-midday-2','CAD Workshop','2026-10-09T21:30:00Z','12:30',120),
    make('past-evening-1','Bar Social','2026-10-10T21:30:00Z','17:00',260),make('past-evening-2','Friendsgiving Social','2026-10-11T21:30:00Z','18:00',240),
    make('study-2025','ASME Study Tables','2025-12-11T22:30:00Z','12:00',90,{year:'2025-26'}),
    make('next-event','Industry Panel','2026-10-29T21:30:00Z','09:00',null),make('same-week','Poker Night','2026-10-29T23:00:00Z','09:00',null),
  ];
  const output='test-results/hub-v2';await mkdir(output,{recursive:true});
  for(const [width,height,theme] of [[1440,900,'light'],[1440,900,'dark'],[390,844,'light']]){
    const context=await browser.newContext({serviceWorkers:'block',viewport:{width,height},colorScheme:theme,reducedMotion:'reduce'});
    try{
      const page=await context.newPage(),errors=[],requests=[];page.on('pageerror',error=>errors.push(error.message));
      await page.clock.install({time:new Date('2026-10-22T13:00:00Z')});
      await page.route('**/config/chapter.json',route=>route.fulfill({json:config}));await page.route('**/data/archive-index.json',route=>route.fulfill({json:{campaigns}}));await page.route('**/data/candidates.json',route=>route.fulfill({json:{events:[],changes:[]}}));await page.route('**/data/token-warning.json',route=>route.fulfill({json:{status:'unknown'}}));await page.route('**/data/dispatcher-health.json',route=>route.fulfill({json:{lastSuccessfulLiveRunAt:'2026-10-22T09:00:00Z'}}));await page.route('https://api.github.com/**',route=>{requests.push(route.request().method());return route.abort();});
      await page.goto(base);await page.locator('.next-up').waitFor();
      // Next up: the Oct 22 feed posts for both Oct 29 events; the first is due at 9 AM Columbus time.
      const next=page.locator('.next-up');
      assert.match(await next.innerText(),/Instagram feed/i);assert.match(await next.innerText(),/Due now/);assert.match(await next.innerText(),/Today/);assert.match(await next.innerText(),/Late morning/);
      assert.equal(await page.locator('.next-up-later li').count(),2);
      assert.match(await page.locator('#dispatcher-health-title').innerText(),/Running late · a post is waiting/,'A delayed check says a post is waiting');
      assert.ok(await page.evaluate(()=>document.querySelector('#next-up').compareDocumentPosition(document.querySelector('#campaign-list'))&Node.DOCUMENT_POSITION_FOLLOWING),'Next up comes before the campaign cards');
      await page.screenshot({path:`${output}/${width}-${theme}-dashboard.png`});
      // Calendar: the busy day is flagged and a chip opens its campaign.
      await page.locator('nav [data-view="calendar"]').click();
      await page.locator('#calendar-month-title').waitFor();
      assert.equal(await page.locator('#calendar-month-title').innerText(),'October 2026');
      const busy=page.locator('.cal-cell.is-crowded');assert.equal(await busy.count(),3,'Feed, GroupMe and follow-up days are shared by two events');
      assert.equal(await page.locator('.cal-cell.is-today').count(),1);
      await page.screenshot({path:`${output}/${width}-${theme}-calendar.png`,fullPage:width<700});
      await page.locator('[data-cal-month="1"]').click();assert.equal(await page.locator('#calendar-month-title').innerText(),'November 2026');
      await page.locator('[data-cal-month="today"]').click();assert.equal(await page.locator('#calendar-month-title').innerText(),'October 2026');
      await page.locator('.cal-chip[data-channel="feed"]').filter({hasText:'Industry Panel'}).click();
      await page.locator('#detail').waitFor({state:'visible'});assert.match(await page.locator('#detail-title').innerText(),/Industry Panel/);await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'The calendar never widens the page');
      // Archive: evening beats midday once each window has two posts.
      await page.locator('nav [data-view="archive"]').click();
      assert.match(await page.locator('#window-insights').innerText(),/Evening feed posts reach the most people/);
      if(width<700){assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);continue;}
      // Editor: reuse last time, hashtag sets, presets and the window tip.
      await page.locator('nav [data-view="dashboard"]').click();await page.locator('#new-campaign').click();
      await page.fill('[name=start]','2026-12-10T17:30');await page.fill('[name=end]','2026-12-10T19:00');await page.fill('[name=title]','Study Tables');
      await page.locator('#reuse-banner [data-reuse]').click();
      assert.equal(await page.inputValue('[name=description]'),'ASME Study Tables description.');
      assert.equal(await page.inputValue('[name=title]'),'Study Tables','Reuse keeps the title the officer typed');
      await page.locator('.caption-chip',{hasText:'Career'}).click();
      assert.equal(await page.inputValue('[name=hashtags]'),'#StudyGroup #FinalsPrep #EngineeringStudents #EngineeringCareers #Internships #Networking','A set adds to the hashtags suggested from the title');
      assert.match(await page.locator('#caption-budget').innerText(),/Instagram caption: \d+/);
      await page.locator('[data-preset="big-event"]').click();
      assert.deepEqual(await page.evaluate(()=>['feedDays','feedTime','storyDays','storyTime','groupmeDays','groupmeFollowUpDays'].map(n=>document.querySelector(`[name=${n}]`).value)),['14','09:00','1','12:00','10','1']);
      assert.equal(await page.locator('[data-preset="big-event"]').getAttribute('aria-pressed'),'true');
      assert.match(await page.locator('#feed-window-tip').innerText(),/^Tip: Evening/);
      await page.locator('#schedule-presets').screenshot({path:`${output}/${width}-${theme}-presets.png`});
      assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
    }finally{await context.close();}
  }
  console.log('Hub v2 checks passed: Next up, content calendar busy days and navigation, posting-window insights, reuse last time, hashtag sets, quick-schedule presets.');
}
