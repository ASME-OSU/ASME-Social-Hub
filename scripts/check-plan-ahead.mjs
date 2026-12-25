import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {checkContrast} from './check-themes.mjs';

// Planning ahead over winter break: nothing is scheduled, but the calendar has
// events coming up, a moved event and a spring break.
export async function checkPlanAhead(browser,base){
  const config=JSON.parse(await readFile('config/chapter.json','utf8'));config.showExamples=false;
  const event=(uid,title,start,extra={})=>({id:uid,title,start,end:new Date(Date.parse(start)+3600000).toISOString(),allDay:false,location:'Scott Laboratory E141',description:'',source:{kind:'ical',uid,calendarUid:uid},...extra});
  const allDay=(title,start,end)=>event(title,title,start+'T00:00:00.000Z',{end:end+'T00:00:00.000Z',allDay:true,location:''});
  const skating=event('skate','ASME ice skating event','2027-01-20T22:30:00.000Z');
  const events=[skating,event('poker','ASME poker night','2027-01-27T22:30:00.000Z'),event('pizza','ASME GB','2027-03-24T21:30:00.000Z',{description:'Free pizza'}),allDay('Spring Break','2027-03-15','2027-03-20')];
  const derby={id:'derby',year:config.activeYear,type:'social',title:'Racecar Derby',start:'2027-04-14T21:30:00.000Z',end:'2027-04-14T22:30:00.000Z',description:'Race.',location:{name:'Scott Laboratory E141'},food:false,revision:1,source:{kind:'ical',uid:'derby-old',calendarUid:'derby'},campaign:{feed:{enabled:true,daysBefore:7,time:'12:00'},story:{enabled:false},groupme:{enabled:false}},status:{feed:'pending',story:'pending'},results:{}};
  const output='test-results/plan-ahead';await mkdir(output,{recursive:true});
  for(const [width,height,theme] of [[1440,900,'light'],[1440,900,'dark'],[390,844,'light'],[390,844,'dark']]){
    const context=await browser.newContext({serviceWorkers:'block',viewport:{width,height},colorScheme:theme,reducedMotion:'reduce'});
    try{
      const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
      let campaigns=[],changes=[];
      await page.clock.install({time:new Date('2027-01-05T15:00:00Z')});
      await page.route('**/config/chapter.json',route=>route.fulfill({json:config}));
      await page.route('**/data/archive-index.json',route=>route.fulfill({json:{campaigns}}));
      await page.route('**/data/candidates.json',route=>route.fulfill({json:{events,changes}}));
      await page.route('**/data/*token-warning.json',route=>route.fulfill({json:{status:'unknown'}}));
      await page.route('**/data/dispatcher-health.json',route=>route.fulfill({json:{lastSuccessfulLiveRunAt:'2027-01-05T14:00:00Z'}}));
      await page.route('https://api.github.com/**',route=>route.abort());
      const fits=async where=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,`${where} never widens the page`);
      await page.goto(base);await page.locator('.next-up.is-planning').waitFor();
      // Nothing is scheduled, so the panel offers the next event and says when to have it ready.
      assert.match(await page.locator('.next-up').innerText(),/ice skating[\s\S]*Plan by Wed, Jan 13 · in 8 days/);
      assert.equal(await page.locator('.suggestion .plan-by').count(),3);
      await checkContrast(page,['.next-up-kicker','.next-up-title','.next-up-countdown','.next-up-open','.suggestion .plan-by','#campaign-list .empty strong']);
      assert.equal(await page.locator('#campaign-list .empty').evaluate(el=>getComputedStyle(el).borderTopWidth),'1px','No coloured strip on the empty card');
      const widths=await page.evaluate(()=>[document.querySelector('#campaign-list .empty'),document.querySelector('#stats')].map(el=>Math.round(el.getBoundingClientRect().width)));
      assert.equal(widths[0],widths[1],'The empty card fills the row');
      await fits('Dashboard');await page.screenshot({path:`${output}/${width}-${theme}-dashboard.png`});
      // The panel redraws every minute without taking focus from its button.
      await page.locator('.next-up-open').focus();await page.clock.fastForward(61000);
      assert.equal(await page.evaluate(()=>document.activeElement?.dataset.suggest),'skate');
      // Calendar: the unplanned event sits on its day, breaks are named, and it opens the editor.
      await page.locator('nav [data-view="calendar"]').click();
      assert.match(await page.locator('.cal-toolbar').innerText(),/2 events without a campaign/);
      await checkContrast(page,['.cal-open','.cal-open small']);
      await fits('Calendar');await page.screenshot({path:`${output}/${width}-${theme}-calendar.png`});
      for(let i=0;i<2;i++)await page.locator('[data-cal-month="1"]').click();
      assert.equal(await page.locator('.cal-note:visible').count(),width<700?1:5,'A break is one row on phones and marks each day on desktop');
      await checkContrast(page,['.cal-note']);
      await page.locator('[data-cal-month="today"]').click();await page.locator('.cal-open').filter({hasText:'ice skating'}).click();
      await page.locator('#editor').waitFor({state:'visible'});
      assert.equal(await page.inputValue('[name=title]'),'ASME ice skating event');
      assert.equal(await page.inputValue('[name=type]'),'social');assert.equal(await page.locator('[name=food]').isChecked(),false,'The flyer does not promise food the calendar never mentioned');
      assert.equal(await page.locator('.schedule-notes').count(),0);
      await page.locator('[data-close=editor]').first().click();
      // A schedule that runs into the break, on a day another campaign already posts.
      campaigns=[{...derby,start:'2027-03-25T21:30:00.000Z',end:'2027-03-25T22:30:00.000Z',campaign:{...derby.campaign,feed:{enabled:true,daysBefore:8,time:'12:00'}}}];
      await page.locator('nav [data-view="dashboard"]').click();await page.locator('#refresh-campaigns').click();await page.locator('#campaign-list [data-detail="derby"]').first().waitFor();
      await page.locator('.suggestion [data-suggest="pizza"]').click();await page.locator('#editor').waitFor({state:'visible'});
      assert.equal(await page.inputValue('[name=type]'),'gbm');assert.equal(await page.locator('[name=food]').isChecked(),true,'Food the calendar mentions is kept');
      const notes=await page.locator('.schedule-notes').innerText();
      assert.match(notes,/Instagram feed goes out on Wed, Mar 17, during “Spring Break”/);assert.match(notes,/same day as “Racecar Derby”/);
      await page.locator('.schedule-notes').scrollIntoViewIfNeeded();await checkContrast(page,['.schedule-notes li']);await page.screenshot({path:`${output}/${width}-${theme}-notes.png`});
      await page.locator('[data-close=editor]').first().click();
      // A scheduled post takes the panel back; an event whose first post is close still gets a mention.
      campaigns=[derby];changes=[{source:derby.source,title:derby.title,comparison:'calendar-baseline',differences:[{field:'start',previous:derby.start,current:'2027-04-21T21:30:00.000Z',campaign:derby.start}]}];
      await page.clock.setFixedTime(new Date('2027-01-12T15:00:00Z'));await page.locator('#refresh-campaigns').click();await page.locator('.next-up-todo').waitFor();
      assert.match(await page.locator('.next-up').innerText(),/Racecar Derby/);assert.match(await page.locator('.next-up-todo').innerText(),/Not planned · ASME ice skating[\s\S]*Plan by Wed, Jan 13 · tomorrow/);
      assert.match(await page.locator('#calendar-updates').innerText(),/event time changed[\s\S]*Posts still follow the saved date/);
      await checkContrast(page,['.next-up-todo strong','.next-up-todo small']);await fits('Next up');await page.screenshot({path:`${output}/${width}-${theme}-todo.png`});
      changes=[{source:derby.source,title:derby.title,removed:true,differences:[]}];await page.locator('#refresh-campaigns').click();
      await page.waitForFunction(()=>/no longer on the calendar/.test(document.querySelector('#calendar-updates').textContent));
      assert.deepEqual(errors,[]);
    }finally{await context.close();}
  }
  console.log('Plan ahead passed: next event to plan, plan-by dates, calendar events and breaks, schedule notes, moved and removed events, on desktop and phone.');
}
