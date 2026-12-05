import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {dispatchFailureDetail} from '../scripts/dispatch.mjs';

const runner=await readFile(new URL('../.github/workflows/run.yml',import.meta.url),'utf8');
const step=id=>runner.match(new RegExp(`      - uses: actions/deploy-pages@[^\\n]+\\n(?:        [^\\n]+\\n)*?        id: ${id}\\n(?:        [^\\n]+\\n)*`))?.[0]||'';

test('a failed Pages deploy cannot fail the posting run, and is retried once',()=>{
  assert.match(step('deployment'),/continue-on-error: true/);
  assert.match(step('deployment-retry'),/if: steps\.deployment\.outcome == 'failure'/);
  assert.match(step('deployment-retry'),/continue-on-error: true/);
  assert.ok(runner.indexOf('id: deployment\n')<runner.indexOf('id: deployment-retry'));
  assert.match(runner,/::warning title=Dashboard not updated::/);
  assert.match(runner,/url: \$\{\{ steps\.deployment\.outputs\.page_url \|\| steps\.deployment-retry\.outputs\.page_url \}\}/);
});

test('dispatch failures name their cause without leaking raw API text',()=>{
  const push=Object.assign(new Error('Command failed: git push origin HEAD'),{stderr:' ! [rejected]        HEAD -> main (fetch first)'});
  const checkpoint=new Error('Durable campaign checkpoint failed',{cause:push});
  assert.match(dispatchFailureDetail(checkpoint),/Durable campaign checkpoint failed <- git push was rejected because main changed/);
  const api=new TypeError('Graph API said {"access_token":"secret-ish","user":"someone"}');
  const detail=dispatchFailureDetail(api);
  assert.match(detail,/TypeError \(details withheld from public logs\)/);
  assert.doesNotMatch(detail,/secret-ish|someone/);
  assert.match(dispatchFailureDetail(new Error('Invalid campaign id')),/Invalid campaign id/);
  assert.match(dispatchFailureDetail(new Error('Dispatcher lock exists; check for an active run')),/Dispatcher lock exists/);
});
