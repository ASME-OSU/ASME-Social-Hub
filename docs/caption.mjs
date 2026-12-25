// Shared by the publisher and browser preview so captions cannot drift.
const assert = (ok, message) => { if (!ok) throw new Error(message); };
const advertisingLimits = {foodDetails:160,rsvpUrl:2048,rsvpDeadline:Infinity,audience:200,cost:100,preparation:250,speaker:200,benefit:250,accessibilityContact:200};
export function validateAdvertising(advertising) {
  if (advertising === undefined) return;
  assert(advertising && typeof advertising === 'object' && !Array.isArray(advertising), 'Advertising must be an object');
  for (const [key,value] of Object.entries(advertising)) {
    assert(Object.hasOwn(advertisingLimits,key), `Unknown advertising field: ${key}`);
    assert(typeof value === 'string', `Advertising ${key} must be a string`);
    assert(value.length <= advertisingLimits[key], `Advertising ${key} exceeds ${advertisingLimits[key]} characters`);
    if (!value.trim()) continue;
    if (key === 'rsvpUrl') {
      let url; try { url = new URL(value); } catch { throw new Error('Advertising RSVP URL must be HTTPS without credentials'); }
      assert(url.protocol === 'https:' && !url.username && !url.password, 'Advertising RSVP URL must be HTTPS without credentials');
    }
    if (key === 'rsvpDeadline') {
      const match = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
      assert(match && Number.isFinite(Date.parse(value)), 'Advertising RSVP deadline must be an ISO datetime with timezone offset');
      const date = new Date(Date.UTC(Number(match[1]),Number(match[2])-1,Number(match[3])));
      assert(date.getUTCMonth() === Number(match[2])-1 && date.getUTCDate() === Number(match[3]), 'Advertising RSVP deadline has an invalid calendar date');
    }
  }
}
export function advertisingLines(c, config) {
  validateAdvertising(c.advertising);
  const a = c.advertising || {};
  const filled = key => a[key]?.trim() || '';
  return [
    c.food === true ? `Food provided!${filled('foodDetails') ? ` ${filled('foodDetails')}` : ''}` : '',
    filled('rsvpUrl') ? `RSVP: ${filled('rsvpUrl')}` : '',
    filled('rsvpDeadline') ? `RSVP by: ${new Intl.DateTimeFormat('en-US',{timeZone:config.timezone,dateStyle:'full',timeStyle:'short'}).format(new Date(a.rsvpDeadline))}` : '',
    ...[['audience','Audience'],['cost','Cost'],['preparation','Bring / dress'],['speaker','Speaker'],['benefit','Why attend'],['accessibilityContact','Accessibility contact']].map(([key,label]) => filled(key) ? `${label}: ${filled(key)}` : '')
  ].filter(Boolean);
}
// Campaign-level hashtags are added to the chapter's own; they appear only in captions, never on flyers.
export const MAX_CAMPAIGN_HASHTAGS = 10;
export function parseHashtags(text) {
  return [...new Set(String(text||'').split(/[\s,]+/).map(tag => tag.replace(/^#+/, '')).filter(Boolean))];
}
export function validateHashtags(tags) {
  if (tags === undefined) return;
  assert(Array.isArray(tags), 'Hashtags must be a list');
  assert(tags.length <= MAX_CAMPAIGN_HASHTAGS, `Use at most ${MAX_CAMPAIGN_HASHTAGS} extra hashtags`);
  for (const tag of tags) assert(typeof tag === 'string' && /^[\p{L}\p{N}_]{1,40}$/u.test(tag), `Hashtag "${tag}" can use only letters, numbers and underscores`);
}
// Chapter tags first; a campaign tag that repeats one (any letter case) is dropped.
export function captionHashtags(chapter = [], campaign = []) {
  const seen = new Set(), out = [];
  for (const raw of [...(chapter||[]), ...(Array.isArray(campaign) ? campaign : [])]) {
    const tag = String(raw).replace(/^#/, '');
    if (tag && !seen.has(tag.toLowerCase())) { seen.add(tag.toLowerCase()); out.push(`#${tag}`); }
  }
  return out.join(' ');
}
// The opening and closing lines and how the details are set out. A campaign
// without `caption` keeps the chapter's standard format.
export const CAPTION_LAYOUTS = Object.freeze({classic:'Plain lines',icons:'With icons',labels:'Labeled',compact:'One line'});
export const CAPTION_LIMITS = Object.freeze({opening:220,about:400,closing:160});
export function validateCaption(caption) {
  if (caption === undefined) return;
  assert(caption && typeof caption === 'object' && !Array.isArray(caption) && Object.keys(caption).every(key => ['opening','about','closing','layout'].includes(key)), 'Caption must contain only opening, about, closing and layout');
  for (const [key,limit] of Object.entries(CAPTION_LIMITS)) assert(caption[key] === undefined || (typeof caption[key] === 'string' && caption[key].length <= limit), `Caption ${key} must be text of at most ${limit} characters`);
  assert(caption.layout === undefined || Object.hasOwn(CAPTION_LAYOUTS,caption.layout), 'Choose a valid caption layout');
}
const COUNTED = /\b(session|competition|event|workshop|tour|social|meeting|mixer|party|fair|contest|challenge|panel|talk|tournament|picnic|dinner|derby|showcase|kickoff|visit|seminar|hackathon|fundraiser)$/i;
/**
 * The event as it reads inside a sentence: "ASME ice skating event" -> "ice skating",
 * "ASME Bar Social" -> "the Bar Social". `name` is empty for a title that is itself a sentence.
 */
export function eventName(title, config) {
  const chapter = String(config?.brand?.shortName || '').replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  let core = String(title || '').trim().replace(/\s+/g,' ');
  if (chapter) core = core.replace(new RegExp(`^${chapter}(?:['’]s)?\\s+`,'i'),'');
  core = core.replace(/([a-z]) event$/,'$1');
  if (/^(gbm?|general body( meeting)?|general meeting)$/i.test(core)) return {name:'our general body meeting',core:'general body meeting'};
  if (!core || core.length > 60 || /[.!?:]/.test(core)) return {name:'',core:''};
  return {name:COUNTED.test(core) && !/^(the|a|an|our)\b/i.test(core) ? `the ${core}` : core,core};
}
const plain = text => String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
/** Whether the description says something the title doesn't. Without that, the caption's `about` line stands in for it. */
export const hasOwnDescription = ({title,description}, config) => !['',plain(title),plain(eventName(title,config).core)].includes(plain(description));
const mentions = (text, title, config) => [title,eventName(title,config).core].some(name => plain(name) && ` ${plain(text)} `.includes(` ${plain(name)} `));
const DETAILS = {
  icons:v => ({when:`🗓️ ${v.when}`,location:v.location && `📍 ${v.location}`,food:v.food && `🍽️ ${v.food}`}),
  labels:v => ({when:`When: ${v.when}`,location:v.location && `Where: ${v.location}`}),
  compact:v => ({when:[v.when,v.location].filter(Boolean).join(' · '),location:''})
};
export function captionFor(c, config, {validateLength=true}={}) {
  validateCaption(c.caption);
  const type = config.eventTypes?.find(t=>t.id===c.type);
  const lines = advertisingLines(c,config);
  const food = c.food === true ? lines.shift() : '';
  let template = type?.captionTemplate || config.captionTemplate || '{title}\n{description}\n{when}\n{location}\n{food}\n{hashtags}';
  const values = { title:c.title, description:c.description || '', when:new Intl.DateTimeFormat('en-US',{timeZone:config.timezone,dateStyle:'full',timeStyle:'short'}).format(new Date(c.start)), location:typeof c.location==='string'?c.location:c.location?.name || '', food, advertising:lines.join('\n'), hashtags:captionHashtags(config.hashtags,c.hashtags), chapterName:config.chapterName };
  const opening = c.caption?.opening?.trim() || '', closing = c.caption?.closing?.trim() || '', about = c.caption?.about?.trim() || '';
  if (about && !hasOwnDescription(c,config)) values.description = about;
  // Layouts need the date and place on lines of their own; a chapter template that puts them in a sentence keeps it.
  if (/^\{when\}$/m.test(template) && /^\{location\}$/m.test(template)) Object.assign(values,DETAILS[c.caption?.layout]?.(values));
  if (opening) {
    values.opening = opening;
    // An opening that names the event replaces the title line instead of repeating it.
    const head = mentions(opening,c.title,config) ? '{opening}' : '{opening}\n\n{title}';
    template = /^\{title\}$/m.test(template) ? template.replace(/^\{title\}$/m,head) : `{opening}\n\n${template}`;
    if (!about && !hasOwnDescription(c,config)) values.description = '';
  }
  const extras = [...(!template.includes('{food}') && c.advertising?.foodDetails?.trim() && food ? [food] : []), ...(!template.includes('{advertising}') ? lines : [])].join('\n');
  let extended = template;
  values.extraAdvertising = extras;
  if (extras) extended = template.includes('{hashtags}') ? template.replace('{hashtags}', '{extraAdvertising}\n{hashtags}') : `${template}\n{extraAdvertising}`;
  if (closing) {
    values.closing = closing;
    extended = extended.includes('{hashtags}') ? extended.replace('{hashtags}','\n{closing}\n\n{hashtags}') : `${extended}\n\n{closing}`;
  }
  const caption = extended.split(/\r?\n/).flatMap(line => {
    const rendered = line.replace(/\{(\w+)\}/g,(_,k)=>values[k]??'').trim();
    return line.trim() && !rendered ? [] : [rendered];
  }).join('\n').replace(/\n{3,}/g,'\n\n').trim();
  assert(!validateLength || caption.length <= 2200, 'Instagram caption exceeds 2200 characters; shorten the description or advertising details');
  return caption;
}
