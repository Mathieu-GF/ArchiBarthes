/* ArchiBarthes — dates éditoriales et nature documentaire. V1.
   Le champ date brut est conservé. Les bornes d'un circa sont nominales,
   pas une estimation inventée de son amplitude. */
(function(root){
  'use strict';
  const months=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  const cap=s=>s.charAt(0).toUpperCase()+s.slice(1);
  const two=n=>String(n).padStart(2,'0');
  const endDay=(y,m)=>new Date(Date.UTC(y,m,0)).getUTCDate();
  const dayLabel=n=>n===1?'1er':String(n);
  function point(value){
    const m=String(value??'').trim().match(/^(\d{4})(?:[-/](\d{2})(?:[-/](\d{2}))?)?$/);
    if(!m)return null;
    const y=+m[1],mo=m[2]?+m[2]:null,d=m[3]?+m[3]:null;
    if(y<100||mo!==null&&(mo<1||mo>12)||d!==null&&(d<1||d>endDay(y,mo)))return null;
    const start=m[1]+'-'+two(mo||1)+'-'+two(d||1);
    const end=m[1]+'-'+two(mo||12)+'-'+two(d||endDay(y,mo||12));
    return {year:y,month:mo,precision:d?'day':mo?'month':'year',start,end,short:d?dayLabel(d)+' '+months[mo-1]+' '+y:mo?months[mo-1]+' '+y:String(y)};
  }
  function parse(raw){
    const absent={precision:'none',start:null,end:null,year:null,month:null,label:'Non datée',determination:null,approximation:null};
    if(raw==null||raw==='')return absent;
    let obj=raw, p=point(raw);
    if(!p&&typeof raw==='string'){try{obj=JSON.parse(raw)}catch{return {...absent,precision:'unknown',label:'Date non standard'}}}
    const determination=({'1':'Attestée','2':'Conjecturale'})[String(obj?.determination)]||null;
    const t=obj?.timestamp;
    let approximation=t?.circa?'circa':t?.before?'before':t?.after?'after':null;
    if(!p&&t?.in)p=point(t.in);
    if(!p&&typeof obj==='object'&&obj){
      const a=point(obj.start?.earliest||obj.start?.latest||obj.earliest);
      const b=point(obj.end?.latest||obj.end?.earliest||obj.latest);
      if(a&&b&&a.start<=b.end){
        const fullYear=a.start.slice(0,4)===b.end.slice(0,4)&&a.start.endsWith('-01-01')&&b.end.endsWith('-12-31');
        const fullMonth=a.start.slice(0,7)===b.end.slice(0,7)&&a.start.endsWith('-01')&&+b.end.slice(-2)===endDay(b.year,b.month||12);
        // Heurist stocke un mois/une année de datation sous forme de bornes.
        if(fullYear)p=point(a.start.slice(0,4));
        else if(fullMonth)p=point(a.start.slice(0,7));
        else {
          const label='Du '+a.short+' au '+b.short+(determination==='Conjecturale'?' (datation conjecturale)':'');
          return {precision:'range',start:a.start,end:b.end,year:a.year===b.year?a.year:null,month:a.year===b.year&&a.month===b.month?a.month:null,label,determination,approximation:null};
        }
      }
    }
    if(!p)return {...absent,precision:'unknown',label:'Date non standard',determination};
    let label=cap(p.short);
    if(approximation==='circa')label='Vers '+(p.precision==='day'?'le ':'')+p.short;
    else if(approximation==='before')label='Avant '+(p.precision==='day'?'le ':'')+p.short;
    else if(approximation==='after')label='Après '+(p.precision==='day'?'le ':'')+p.short;
    else if(determination==='Conjecturale')label+=' (datation conjecturale)';
    return {...p,label,determination,approximation};
  }
  function editorial(raw,origin){
    const d=parse(raw),o=String(origin||'').trim();
    if(!d.start)return {...d,origin:o};
    let label=d.label;
    if(o==='Datation établie'||o==='Datation conjecturale'){
      label='['+label.replace(/ \(datation conjecturale\)$/,'')+']';
      if(o==='Datation conjecturale'&&!d.approximation)label+=' (datation conjecturale)';
      else if(o==='Datation établie'&&d.determination==='Conjecturale')label+=' (détermination conjecturale)';
    }
    return {...d,label,origin:o};
  }
  const get=f=>f?.dating||editorial(f?.date,f?.dateOrigin);
  const envelope=f=>{const m=String(f?.archiveTitle||'').match(/^\s*ENVELOPPE\s+([1-7])\b/i);return m?+m[1]:null};
  const archiveCompare=(a,b)=>(envelope(a)??8)-(envelope(b)??8)||String(a?.number||'').localeCompare(String(b?.number||''),'fr',{numeric:true})||String(a?.id||'').localeCompare(String(b?.id||''),'fr',{numeric:true});
  const compare=(a,b)=>(get(a).start||'9999').localeCompare(get(b).start||'9999')||(get(a).end||'9999').localeCompare(get(b).end||'9999');
  const overlaps=(f,start,end)=>{const d=get(f);return !!d.start&&d.start<=end&&d.end>=start};
  const nature=f=>String(f?.nature||'').trim();
  const material=f=>['intercalaire','signet','fiche vierge'].includes(nature(f).toLocaleLowerCase('fr'));
  const otherNature=f=>nature(f)&&nature(f).toLocaleLowerCase('fr')!=='fiche de travail';
  const api={parse,editorial,get,envelope,archiveCompare,compare,overlaps,nature,material,otherNature};
  root.ArchiDates=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:window);
