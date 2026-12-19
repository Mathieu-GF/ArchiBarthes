/* BARTHOTHÈQUE V1 : interface autonome. Les données proviennent de films.json,
   export Heurist du 10/12/2026. Aucune modification du CMS ou de la base. */
'use strict';
const DB='GrandFichier_RB';
const HEURIST='https://heurist.huma-num.fr/heurist/';
const $=id=>document.getElementById(id);
let records=[];let current=null;let lastFocus=null;let linkedRecords=null;
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const imageURL=d=>d.imageId?`${HEURIST}?db=${encodeURIComponent(DB)}&file=${encodeURIComponent(d.imageId)}`:null;
const thumbURL=d=>d.imageId?`${HEURIST}?db=${encodeURIComponent(DB)}&offer_download=1&thumb=${encodeURIComponent(d.imageId)}`:null;
const creator=s=>String(s||'').split(' ; ').map(n=>n.includes(',')?n.split(',').map(p=>p.trim()).reverse().join(' '):n).join(' · ');
const category=d=>({book:'Livre',music:'Musique',film:'Film'}[d.type]||'Œuvre');
function makeArt(d,lazy=true){const wrap=document.createElement('div');wrap.className='art art-'+d.type;const id=(d.videoIds||[])[0];const yt=d.type==='music'&&!d.imageId&&/^[A-Za-z0-9_-]{11}$/.test(id||'');if(!d.imageId&&!yt)return fallback(d,wrap);
 const img=document.createElement('img');img.alt='Illustration : '+d.title;img.loading=lazy?'lazy':'eager';img.decoding='async';let tried=false;
 img.onerror=()=>{if(!tried&&!yt){tried=true;img.src=thumbURL(d)}else{wrap.replaceChildren();fallback(d,wrap)}};img.src=yt?`https://i.ytimg.com/vi/${id}/hqdefault.jpg`:imageURL(d);wrap.append(img);return wrap}
function fallback(d,wrap){const p=document.createElement('div');p.className='fallback fallback-'+d.type;const mark=document.createElement('b');mark.textContent=d.type==='music'?'♪':d.type==='book'?'LIVRE':'✳';const title=document.createElement('span');title.textContent=d.title;const who=document.createElement('small');who.textContent=creator(d.creator);p.append(mark,title,who);wrap.append(p);return wrap}
// V1.4 : bandeau documentaire alimenté exclusivement par les données synchronisées.
function archiveDates(rows){
 const dates=rows.filter(r=>r.date!==undefined&&ArchiDates.get(r).start).sort(ArchiDates.compare);
 if(!dates.length)return '';
 const a=ArchiDates.get(dates[0]),z=ArchiDates.get(dates.at(-1));
 return a.label===z.label?a.label:a.label+' – '+z.label;
}
function makeCard(d){
 const b=document.createElement('button');b.type='button';b.className='item';
 const shell=document.createElement('div');shell.className='archiveArt';shell.append(makeArt(d));
 const rows=normalizedLinked(linkedRecords,d.id);const band=document.createElement('div');band.className='archiveBand';
 const kicker=document.createElement('div');kicker.className='archiveKicker';kicker.textContent='Dans le Grand Fichier';band.append(kicker);
 const count=document.createElement('div');count.className='archiveCount';const label=document.createElement('span');label.textContent=rows===null?'Fiches non synchronisées':rows.length+' fiche'+(rows.length!==1?'s':'')+' associée'+(rows.length!==1?'s':'');count.append(label);
 if((d.videoIds||[]).length){const icon=document.createElement('span');icon.className='archiveVideo';icon.textContent='▶';icon.title=d.type==='music'?'Écoute disponible':'Vidéo disponible';icon.setAttribute('aria-label',icon.title);count.append(icon)}band.append(count);
 const range=rows?archiveDates(rows):'';if(range){const date=document.createElement('div');date.className='archiveDate';date.textContent=range;band.append(date)}
 shell.append(band);b.append(shell);const title=document.createElement('div');title.className='title';title.textContent=d.title;const m=document.createElement('div');m.className='metadata';m.textContent=[creator(d.creator),d.year||d.century].filter(Boolean).join(' · ');b.append(title,m);b.onclick=()=>openDetail(d,b);return b;
}
function render(){const q=norm($('search').value.trim());const type=document.querySelector('.filter.active')?.dataset.type||'all';const list=records.filter(d=>(type==='all'||d.type===type)&&norm([d.title,d.creator,d.year,d.alternateTitle,d.century,d.editor].join(' ')).includes(q));$('wall').replaceChildren(...list.map(makeCard));$('count').textContent=`${list.length} / ${records.length}`;$('status').textContent=list.length?'':'Aucune référence ne correspond à la recherche.'}
function sanitizeDescription(html){const doc=new DOMParser().parseFromString(html||'','text/html');doc.querySelectorAll('script,style,iframe,object,form,svg,link').forEach(e=>e.remove());for(const el of doc.body.querySelectorAll('*')){for(const a of [...el.attributes])if(a.name.startsWith('on')||['style','src','href','srcdoc'].includes(a.name))el.removeAttribute(a.name)}return doc.body.innerHTML}
function closePlayer(){$('player').replaceChildren();$('playerWrap').hidden=true}
function video(id){if(!/^[A-Za-z0-9_-]{11}$/.test(id))return;const frame=document.createElement('iframe');frame.src=`https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1`;frame.title='Vidéo';frame.referrerPolicy='strict-origin-when-cross-origin';frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';frame.allowFullscreen=true;$('player').replaceChildren(frame);$('playerWrap').hidden=false}
function openDetail(d,trigger){current=d;lastFocus=trigger;$('detailCategory').textContent='BARTHOTHÈQUE / '+category(d).toUpperCase();closePlayer();$('hero').replaceChildren(makeArt(d,false));$('detailTitle').textContent=d.title;$('detailMeta').textContent=[creator(d.creator),d.year||d.century].filter(Boolean).join(' · ');$('description').innerHTML=sanitizeDescription(d.description);for(const [label,value] of [['Titre alternatif',d.alternateTitle],['Éditeur scientifique',creator(d.editor)]]){if(value){const p=document.createElement('p');p.textContent=label+' : '+value;$('description').append(p)}}$('description').hidden=!$('description').textContent.trim();const btns=$('videoButtons');btns.replaceChildren();for(const [i,id] of (d.videoIds||[]).entries()){const btn=document.createElement('button');btn.type='button';btn.textContent=d.type==='music'?((d.videoIds||[]).length>1?'▶ Écouter '+(i+1):'▶ Écouter'):((d.videoIds||[]).length>1?'▶ Vidéo '+(i+1):'▶ Voir la vidéo');btn.onclick=()=>video(id);btns.append(btn)}$('filmSection').hidden=!(d.videoIds||[]).length;$('recordid').hidden=true;$('recordid').textContent='';$('filmSection').querySelector('h3').textContent=d.type==='music'?'Écouter':((d.videoIds||[]).length>1?'Vidéos':'Vidéo');$('overlay').hidden=false;document.body.style.overflow='hidden';$('close').focus();renderLinked(d)}
function closeDetail(){dismissNote();if($('overlay').hidden)return;closePlayer();$('overlay').hidden=true;document.body.style.overflow='';current=null;if(lastFocus?.isConnected)lastFocus.focus()}
let linkedCorpus={};
async function loadLinkedCorpus(){
 try{const response=await fetch('../fiches/fiches.json');if(response.ok){const rows=await response.json();linkedCorpus=Object.fromEntries(rows.map(f=>[String(f.id),f]));}}catch(e){}
}
function normalizedLinked(raw,id){
 if(!raw)return null; // Pas de fichier de synchronisation.
 const collection=raw.records||raw;
 return Array.isArray(collection[String(id)])?collection[String(id)].map(r=>{const f=linkedCorpus[String(r.id)];return f?{...r,date:f.date,number:f.number,nature:f.nature,dateOrigin:f.dateOrigin}:r}).sort(ArchiDates.compare):null;
}
// V1.2.1 : le XML Heurist peut contenir du HTML éditorial échappé.
// Ne reconstruire que les éléments typographiques autorisés, sans code actif.
function renderLinkedMarkup(target, raw){
 const allowed=new Set(['p','div','span','em','strong','b','i','u','s','strike','br','hr','ul','ol','li','blockquote','sup','sub','a']);
 const blocked=new Set(['script','style','iframe','object','embed','form','svg','math','link','meta','template','noscript']);
 function parse(value){const t=document.createElement('template');t.innerHTML=String(value??'');return t.content}
 function append(node,parent,decode){
  if(node.nodeType===3){
   if(decode && /<\/?(?:p|div|span|em|strong|b|i|u|br|hr|ul|ol|li|blockquote|sup|sub|a)\b[^>]*>/i.test(node.data)){
    for(const n of parse(node.data).childNodes)append(n,parent,false);
   }else parent.append(document.createTextNode(node.data));
   return;
  }
  if(node.nodeType!==1)return;
  const name=node.localName.toLowerCase();if(blocked.has(name))return;
  if(!allowed.has(name)){for(const n of node.childNodes)append(n,parent,decode);return}
  const el=document.createElement(name==='a'?'span':name);
  if(name==='a'){
   const href=node.getAttribute('href')||'', anchor=node.getAttribute('name')||node.getAttribute('id')||'';
   if(/^#_?ftn(?:ref)?\d+$/i.test(href))el.dataset.noteHref=href.slice(1).toLowerCase().replace(/^_/,'');
   if(/^_?ftn(?:ref)?\d+$/i.test(anchor))el.dataset.noteAnchor=anchor.toLowerCase().replace(/^_/,'');
  }
  const alignment=node.style?.textAlign;
  if(['left','right','center','justify'].includes(alignment))el.style.textAlign=alignment;
  // La typographie est définie par la feuille de style éditoriale.
  for(const n of node.childNodes)append(n,el,decode);
  parent.append(el);
 }
 for(const n of parse(raw).childNodes)append(n,target,true);
}
// V1.3 — lecture éditoriale, notes Word/Heurist reconnues par leurs ancres.
let notePopup=null, noteOwner=null, notePinned=false;
function dismissNote(){if(noteOwner)noteOwner.setAttribute('aria-expanded','false');notePopup?.remove();notePopup=null;noteOwner=null;notePinned=false;}
function showNote(button, content, number, pin=false){
 if(noteOwner===button&&notePopup){if(pin)notePinned=true;return;}
 dismissNote();noteOwner=button;notePinned=pin;
 const popup=document.createElement('div');popup.className='abNotePopup';popup.id='ab-note-popup';popup.setAttribute('role','region');popup.setAttribute('aria-label','Note éditoriale '+number);
 const label=document.createElement('div');label.className='abNoteLabel';label.textContent='Note '+number;
 const close=document.createElement('button');close.type='button';close.className='abNoteClose';close.textContent='×';close.setAttribute('aria-label','Fermer la note');close.onclick=()=>{dismissNote();button.focus();};
 const text=document.createElement('div');text.append(...Array.from(content.childNodes,n=>n.cloneNode(true)));popup.append(label,close,text);$('overlay').append(popup);notePopup=popup;button.setAttribute('aria-expanded','true');
 const r=button.getBoundingClientRect(), bounds=$('linked').getBoundingClientRect();const left=Math.max(12,bounds.left),right=Math.min(innerWidth-12,bounds.right);popup.style.width=Math.max(120,Math.min(340,right-left))+'px';const w=popup.offsetWidth,h=popup.offsetHeight;popup.style.left=Math.max(12,Math.min(Math.max(left,r.left-20),innerWidth-w-12,Math.max(left,right-w)))+'px';popup.style.top=Math.max(12,r.top-h-6>12?r.top-h-6:Math.min(r.bottom+6,innerHeight-h-12))+'px';
 popup.addEventListener('pointerleave',()=>{if(!notePinned)setTimeout(()=>{if(notePopup===popup&&!notePinned&&!button.matches(':hover')&&!popup.matches(':hover'))dismissNote()},220)});
}
function enhanceNotes(body){
 const anchors=[...body.querySelectorAll('[data-note-href],[data-note-anchor]')];
 const notes=[];const used=new Set();
 for(const a of anchors){
  const match=(a.dataset.noteHref||'').match(/^ftn(\d+)$/);if(!match)continue;
  const n=match[1];const target=anchors.find(x=>x!==a&&(x.dataset.noteAnchor==='ftn'+n||x.dataset.noteHref==='ftnref'+n));
  if(!target)continue;
  const block=target.closest('p,li,div');if(!block||block===body||block.contains(a)||used.has(block))continue;
  // Ne jamais masquer un bloc contenant plusieurs notes ou un autre appel.
  if(anchors.some(x=>x!==target&&block.contains(x)))continue;
  const clone=block.cloneNode(true);const marker=clone.querySelector('[data-note-anchor],[data-note-href]');if(marker)marker.remove();
  if(!clone.textContent.trim())continue;
  used.add(block);notes.push({n,block,clone});
  const b=document.createElement('button');b.type='button';b.className='abNoteRef';b.textContent=n;b.setAttribute('aria-label','Note éditoriale '+n);b.setAttribute('aria-expanded','false');b.setAttribute('aria-controls','ab-note-popup');
  b.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'&&!notePinned)showNote(b,clone,n)});
  b.addEventListener('pointerleave',()=>{if(!notePinned)setTimeout(()=>{if(noteOwner===b&&!notePinned&&!notePopup?.matches(':hover'))dismissNote()},260)});
  b.onclick=()=>{if(noteOwner===b&&notePinned)dismissNote();else showNote(b,clone,n,true)};
  a.replaceWith(b);
 }
 if(!notes.length)return;
 const panel=document.createElement('details');panel.className='abAllNotes';const summary=document.createElement('summary');summary.textContent=notes.length===1?'Afficher la note':'Afficher les notes ('+notes.length+')';panel.append(summary);
 for(const {n,block,clone} of notes){const item=document.createElement('div');item.className='abNoteItem';const label=document.createElement('span');label.className='abNoteNumber';label.textContent=n+'. ';item.append(label,...Array.from(clone.childNodes,node=>node.cloneNode(true)));panel.append(item);block.remove();}
 // Retirer le séparateur seulement s'il est désormais le dernier élément.
 const last=body.lastElementChild;if(last?.tagName==='HR')last.remove();body.append(panel);
}
function frenchTitle(value){const months={jan:'janvier',feb:'février',mar:'mars',apr:'avril',may:'mai',jun:'juin',jul:'juillet',aug:'août',sep:'septembre',sept:'septembre',oct:'octobre',nov:'novembre',dec:'décembre'};return String(value||'Fiche').replace(/\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\.?\s+(\d{4})\b/gi,(_,day,month,year)=>Number(day)+' '+months[month.toLowerCase()]+' '+year);}
function renderLinked(d){
 dismissNote();const el=$('linked');el.replaceChildren();const rows=normalizedLinked(linkedRecords,d.id);
 if(rows===null){const p=document.createElement('p');p.className='annotation';p.textContent='Les fiches liées ne sont pas encore synchronisées. La notice et les ressources restent disponibles.';el.append(p);return}
 if(!rows.length){const p=document.createElement('p');p.className='annotation';p.textContent='Aucune fiche du Grand Fichier associée à cette œuvre dans le dernier export.';el.append(p);return}
 const count=document.createElement('p');count.className='linkedCount';count.textContent=rows.length+' fiche'+(rows.length>1?'s':'')+' associée'+(rows.length>1?'s':'');el.append(count);
 for(const r of rows){const row=document.createElement('details');row.className='linkedrow';const summary=document.createElement('summary');summary.textContent=r.date!==undefined?'Fiche '+(r.number||r.id)+' · '+ArchiDates.get(r).label:frenchTitle(r.title);row.append(summary);row.open=rows.length===1;
 if(r.summary){const body=document.createElement('div');body.className='linkedText';renderLinkedMarkup(body,r.summary);enhanceNotes(body);row.append(body)}
 el.append(row)}
}
function initKeys(){document.addEventListener('pointerdown',e=>{if(notePopup&&!notePopup.contains(e.target)&&!noteOwner?.contains(e.target))dismissNote()});window.addEventListener('resize',dismissNote);document.querySelector('.dialog')?.addEventListener('scroll',dismissNote,{passive:true});document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(notePopup){const owner=noteOwner;dismissNote();owner?.focus();return}closeDetail();}if(e.key==='Tab'&&!$('overlay').hidden){const focusables=[...$('overlay').querySelectorAll('button:not([disabled]),a[href],iframe,summary')].filter(el=>el.offsetParent!==null);if(!focusables.length)return;const first=focusables[0],last=focusables.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}});$('close').onclick=closeDetail;document.querySelector('[data-close]').onclick=closeDetail;$('search').addEventListener('input',render);document.querySelectorAll('.filter:not(:disabled)').forEach(b=>b.onclick=()=>{document.querySelectorAll('.filter').forEach(f=>f.classList.toggle('active',f===b));render()})}
async function loadJSON(path){const r=await fetch(path,{cache:'no-cache'});if(!r.ok)throw Error(path+' : HTTP '+r.status);return r.json()}
async function init(){initKeys();try{
 const [films,extra]=await Promise.all([loadJSON('films.json'),loadJSON('collections-v2.json')]);
 records=[...films.records.map(d=>({...d,type:'film'})),...extra.records].sort((a,b)=>a.title.localeCompare(b.title,'fr',{sensitivity:'base'}));
 linkedRecords={};for(const path of ['fiches-liees.json','fiches-liees-v2.json']){try{const x=await loadJSON(path);Object.assign(linkedRecords,x.records||x)}catch(e){console.info(path,e.message)}}
 await loadLinkedCorpus();render();}catch(e){$('status').textContent='Impossible de charger la collection. ('+e.message+')'}}
init();
