import {readdir,readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import {validateConfig,validateCampaign,readCampaigns} from './core.mjs';
validateConfig(JSON.parse(await readFile('config/chapter.json','utf8')));
for(const campaign of await readCampaigns(process.cwd())) validateCampaign(campaign);
for(const name of (await readdir('scripts')).filter(n=>n.endsWith('.mjs'))) execFileSync(process.execPath,['--check',resolve('scripts',name)],{stdio:'inherit'});
for(const name of (await readdir('docs')).filter(n=>/\.m?js$/.test(n))) execFileSync(process.execPath,['--check',resolve('docs',name)],{stdio:'inherit'});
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
