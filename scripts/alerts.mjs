// Officer alerts. One GitHub issue tracks whatever needs attention right now:
// it is opened for the first problem, gets a comment for each new one, and is
// closed once everything is healthy. The issue body carries a hidden list of
// the problems officers have already been told about, so a long-standing issue
// never hides a new failure and a repeated failure never sends a second alert.
export const ALERT_TITLE='Campaign automation needs attention';
const CHANNELS={feed:'Instagram feed',story:'Instagram story',groupme:'GroupMe',linkedin:'LinkedIn'};
const MARKER=/<!-- alert-problems: (\[[^\n]*\]) -->/;

/** Everything wrong right now, as [{key,text}]. Keys stay the same while a problem lasts. */
export function alertProblems({campaigns=[],config={},instagram={},linkedin={},task='',runFailed=false,known=[]}) {
  const problems=[];
  for(const c of campaigns) {
    if(c.demo||c.archived||c.deletedAt) continue;
    for(const [channel,status] of Object.entries(c.status||{})) {
      if(status!=='failed'||(channel==='groupme'&&config.integrations?.groupme?.enabled===false)) continue;
      const result=c.results?.[channel]||{},hint=result.followUp?.error?.hint||result.error?.hint;
      problems.push({key:`campaign:${c.year}/${c.id}:${channel}`,text:`**${CHANNELS[channel]||channel}** failed for “${String(c.title).replace(/[\r\n]+/g,' ')}”.${typeof hint==='string'?' '+hint:''}`});
    }
  }
  if(instagram.warning) problems.push({key:`instagram-token:${instagram.status}`,text:`Instagram token expiry status: ${instagram.status}. Reauthorize or refresh the token as described in SETUP.md.`});
  if(linkedin.warning) problems.push({key:`linkedin-token:${linkedin.status}`,text:`LinkedIn token status: ${linkedin.status}. Reauthorize the Community Management app as described in docs/operations/linkedin-setup.md.`});
  // A run only knows about its own job, so another job's failure stays listed until that job succeeds.
  const jobs=new Set(known.filter(key=>key.startsWith('run:')).map(key=>key.slice(4)));
  if(runFailed) jobs.add(task); else jobs.delete(task);
  for(const job of jobs) problems.push({key:`run:${job}`,text:`The **${job}** job did not finish. Check its latest run in GitHub Actions.`});
  return problems;
}

export function knownProblems(body) {
  try { const keys=JSON.parse(MARKER.exec(body||'')?.[1]||'[]'); return Array.isArray(keys)?keys.filter(k=>typeof k==='string'):[]; } catch { return []; }
}

const list=problems=>problems.map(p=>`- ${p.text}`).join('\n');
export function alertBody(problems,{runUrl,siteUrl}) {
  return [`These need an officer’s attention:`,list(problems),
    `[Open the Social Hub](${siteUrl}) and choose **Review campaigns**, or check the [workflow run](${runUrl}). Look at the real account before retrying a post.`,
    'New problems are added here as comments. This issue closes by itself once everything is healthy. It contains no account tokens.',
    // "--" would end an HTML comment early.
    `<!-- alert-problems: ${JSON.stringify(problems.map(p=>p.key)).replaceAll('--','\\u002d\\u002d')} -->`].join('\n\n');
}

/**
 * Bring the alert issue in line with the current problems.
 * `gh(args)` runs the GitHub CLI and resolves to its output. Nothing is sent to GroupMe.
 */
export async function reportProblems({find,gh,repository,runUrl,siteUrl}) {
  const listed=JSON.parse(await gh(['issue','list','--repo',repository,'--state','open','--search',`${ALERT_TITLE} in:title`,'--json','number,title,body,author'])||'[]');
  // Anyone can open an issue here, so only trust the one the workflow wrote.
  const open=listed.find(i=>i.title===ALERT_TITLE&&i.author?.is_bot);
  const known=knownProblems(open?.body),problems=find(known);
  if(!problems.length) {
    if(!open) return {action:'none'};
    await gh(['issue','close',String(open.number),'--repo',repository,'--comment','Everything is healthy again: no failed posts, no expiring tokens, and the last run succeeded.']);
    return {action:'closed',number:open.number};
  }
  const fresh=problems.filter(p=>!known.includes(p.key)),body=alertBody(problems,{runUrl,siteUrl});
  if(open) {
    // Comment before recording the keys: if commenting fails, the next run tries again.
    if(fresh.length) await gh(['issue','comment',String(open.number),'--repo',repository,'--body',`New since the last alert:\n\n${list(fresh)}\n\nFrom [this workflow run](${runUrl}).`]);
    if(fresh.length||known.length!==problems.length) await gh(['issue','edit',String(open.number),'--repo',repository,'--body',body]);
  } else await gh(['issue','create','--repo',repository,'--title',ALERT_TITLE,'--body',body]);
  return {action:open?(fresh.length?'commented':'unchanged'):'created',fresh:fresh.map(p=>p.key)};
}
