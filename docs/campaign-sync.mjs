// Reads campaign records straight from the repository. One listing per academic
// year names every record and its version, so a refresh finds campaigns that
// teammates just saved and downloads only the records that changed.
const FOLDER='data/campaigns';
export function createCampaignSync({read}) {
  const records=new Map();
  const listing=async path=>{
    const entries=await read(path);
    if(!Array.isArray(entries)) throw Error('Campaign records could not be listed');
    return entries;
  };
  return {
    /** Every current record. Throws, keeping what it had, if anything cannot be read. */
    async load() {
      const years=(await listing(FOLDER)).filter(e=>e.type==='dir'&&/^\d{4}-\d{2}$/.test(e.name));
      const files=(await Promise.all(years.map(y=>listing(`${FOLDER}/${y.name}`)))).flat().filter(e=>e.type==='file'&&e.name.endsWith('.json'));
      const next=await Promise.all(files.map(async file=>{
        const path=`${FOLDER}/${file.path.split('/').slice(-2).join('/')}`,held=records.get(path);
        if(held?.sha===file.sha) return [path,held];
        const result=await read(path);
        return [path,{sha:result.sha,data:result.data}];
      }));
      records.clear();
      for(const [path,record] of next) records.set(path,record);
      return next.map(([,record])=>record.data);
    },
    clear(){records.clear();}
  };
}
