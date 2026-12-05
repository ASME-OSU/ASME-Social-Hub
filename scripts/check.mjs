import {readdir,readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {validateConfig,validateCampaign,readCampaigns} from './core.mjs';
validateConfig(JSON.parse(await readFile('config/chapter.json','utf8')));
for(const campaign of await readCampaigns(process.cwd())) validateCampaign(campaign);
for(const name of (await readdir('scripts')).filter(n=>n.endsWith('.mjs'))) execFileSync(process.execPath,['--check',resolve('scripts',name)],{stdio:'inherit'});
for(const name of ['linkedin.mjs','linkedin-controls.mjs','theme.mjs','home-campaigns.mjs','academic-years.mjs','display-time.mjs','calendar-links.mjs','event.mjs','event-links.mjs','detail-preview.mjs','app.js','campaign-save.mjs','campaign-delete.mjs','schedule-warning.mjs','instagram-preview.mjs','caption.mjs','groupme-message.mjs','groupme-preview.mjs','schedule-status.mjs','dispatcher-health.mjs','time.mjs','event-timing.mjs','channel-preferences.mjs','flyer-render.mjs','flyer-preview.mjs','social-links.mjs','story-design.mjs','story-controls.mjs','image-policy.mjs','carousel.mjs','flyer-uploads.mjs','campaign-insights.mjs','calendar-changes.mjs','hub-guide.mjs','editor-sections.mjs','event-page.mjs','event-model.mjs','editor-guard.mjs','calendar-suggestions.mjs','revision-conflict.mjs','github-access.mjs']) {try {await readFile(resolve('docs',name));execFileSync(process.execPath,['--check',resolve('docs',name)],{stdio:'inherit'});}catch(e){if(e.code!=='ENOENT')throw e;}}
// A module imported under two specifiers (e.g. './x.mjs' and './x.mjs?v=1') loads
// and runs twice with separate state. Each docs module must have one specifier.
const specifiers=new Map();
for(const name of (await readdir('docs')).filter(n=>/\.(mjs|js)$/.test(n)&&n!=='sw.js')) {
  for(const [,spec] of (await readFile(resolve('docs',name),'utf8')).matchAll(/(?:import|from)\s*\(?\s*['"](\.\/[^'"]+)['"]/g)) {
    const file=spec.replace(/[?#].*$/,'');
    if(!specifiers.has(file))specifiers.set(file,new Set());
    specifiers.get(file).add(spec);
  }
}
for(const [file,set] of specifiers) if(set.size>1) throw new Error(`${file} is imported as ${[...set].join(' and ')}; use one specifier`);
console.log('Configuration, campaign data, and JavaScript syntax passed');
