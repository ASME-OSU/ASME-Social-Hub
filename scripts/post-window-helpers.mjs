import {windowFor} from '../docs/post-windows.mjs';
// Browser checks: set a posting time the way an officer would, through its window picker.
export async function setPostTime(page,name,value){
  const select=page.locator(`[name=${name}]`).locator('xpath=preceding-sibling::select[1]');
  if(windowFor(value)){await select.selectOption(value);return;}
  await select.selectOption('exact');await page.locator(`[name=${name}]`).fill(value);
}
