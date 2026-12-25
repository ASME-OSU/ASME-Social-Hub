const fields=['title','start','end','location','description'];
const value=(record,key)=>{const v=key==='location'&&typeof record?.location==='object'?record.location?.name:record?.[key];if(['start','end'].includes(key)&&Number.isFinite(Date.parse(v)))return new Date(v).toISOString();return String(v??'').replace(/\r\n/g,'\n').trim();};
export function calendarSnapshot(event){return Object.fromEntries(fields.map(key=>[key,value(event,key)]));}
/**
 * A campaign's calendar entry is identified by its ID and start time, so moving
 * or deleting the event makes the entry disappear. Returns the moved event when
 * the feed still has that single event at another time; otherwise null.
 */
export function movedEvent(campaign,events){
 const same=events.filter(e=>campaign.source?.calendarUid&&e.source?.calendarUid===campaign.source.calendarUid);
 return same.length===1&&!same[0].source.recurring?same[0]:null;
}
/** A notice for an upcoming campaign whose event is no longer in the feed. */
export function calendarRemoval(campaign){return {source:campaign.source,title:campaign.title,removed:true,differences:[]};}
export function calendarChange(event,campaign){
 const baseline=campaign.source?.snapshot,hasBaseline=baseline&&typeof baseline==='object';
 // Legacy campaigns have no original calendar copy. Their social descriptions
 // are intentionally edited, so do not mistake those edits for calendar updates.
 const compared=hasBaseline?fields:fields.filter(key=>key!=='description');
 const differences=compared.filter(field=>value(baseline||campaign,field)!==value(event,field)&&value(campaign,field)!==value(event,field)).map(field=>({field,previous:value(baseline||campaign,field),current:value(event,field),campaign:value(campaign,field)}));
 return differences.length?{source:event.source,title:event.title,updated:event.updated,comparison:hasBaseline?'calendar-baseline':'campaign-details',differences}:null;
}
