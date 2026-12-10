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
const creator=s=>s.includes(',')?s.split(',').map(p=>p.trim()).reverse().join(' '):s;
function makeArt(d,lazy=true){let wrap=document.createElement('div');wrap.className='art';if(!d.imageId)return fallback(d,wrap);
 const img=document.createElement('img');img.alt='Affiche de '+d.title;img.loading=lazy?'lazy':'eager';img.decoding='async';let tried=false;
 img.onerror=()=>{if(!tried){tried=true;img.src=thumbURL(d)}else{wrap.replaceChildren();fallback(d,wrap)}};img.src=imageURL(d);wrap.append(img);return wrap}
function fallback(d,wrap){const p=document.createElement('div');p.className='fallback';const mark=document.createElement('b');mark.textContent='✳';const title=document.createElement('span');title.textContent=d.title;p.append(mark,title);wrap.append(p);return wrap}
function makeCard(d){const b=document.createElement('button');b.type='button';b.className='item';b.append(makeArt(d));const title=document.createElement('div');title.className='title';title.textContent=d.title;const m=document.createElement('div');m.className='metadata';m.textContent=[creator(d.creator),d.year].filter(Boolean).join(' · ');b.append(title,m);b.onclick=()=>openDetail(d,b);return b}
function render(){const q=norm($('search').value.trim());const list=records.filter(d=>norm([d.title,d.creator,d.year].join(' ')).includes(q));$('wall').replaceChildren(...list.map(makeCard));$('count').textContent=`${list.length} / ${records.length}`;$('status').textContent=list.length?'':'Aucune référence ne correspond à la recherche.'}
function sanitizeDescription(html){const doc=new DOMParser().parseFromString(html||'','text/html');doc.querySelectorAll('script,style,iframe,object,form,svg,link').forEach(e=>e.remove());for(const el of doc.body.querySelectorAll('*')){for(const a of [...el.attributes])if(a.name.startsWith('on')||['style','src','href','srcdoc'].includes(a.name))el.removeAttribute(a.name)}return doc.body.innerHTML}
function closePlayer(){$('player').replaceChildren();$('playerWrap').hidden=true}
function video(id){if(!/^[A-Za-z0-9_-]{11}$/.test(id))return;const frame=document.createElement('iframe');frame.src=`https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1`;frame.title='Extrait vidéo';frame.referrerPolicy='strict-origin-when-cross-origin';frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';frame.allowFullscreen=true;$('player').replaceChildren(frame);$('playerWrap').hidden=false}
function openDetail(d,trigger){current=d;lastFocus=trigger;closePlayer();$('hero').replaceChildren(makeArt(d,false));$('detailTitle').textContent=d.title;$('detailMeta').textContent=[creator(d.creator),d.year].filter(Boolean).join(' · ');$('description').innerHTML=sanitizeDescription(d.description);$('description').hidden=!d.description;const btns=$('videoButtons');btns.replaceChildren();for(const [i,id] of (d.videoIds||[]).entries()){const btn=document.createElement('button');btn.type='button';btn.textContent=i?'▶ Autre extrait':'▶ Voir un extrait';btn.onclick=()=>video(id);btns.append(btn)}$('filmSection').hidden=!(d.videoIds||[]).length;$('recordid').textContent=`Enregistrement Heurist n° ${d.id}`;$('overlay').hidden=false;document.body.style.overflow='hidden';$('close').focus();renderLinked(d)}
function closeDetail(){if($('overlay').hidden)return;closePlayer();$('overlay').hidden=true;document.body.style.overflow='';current=null;if(lastFocus?.isConnected)lastFocus.focus()}
function normalizedLinked(raw,id){
 if(!raw)return null; // Pas de fichier de synchronisation.
 const collection=raw.records||raw;
 return Array.isArray(collection[String(id)])?collection[String(id)]:[];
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
  const alignment=node.style?.textAlign;
  if(['left','right','center','justify'].includes(alignment))el.style.textAlign=alignment;
  const size=node.style?.fontSize||'';
  if(/^\d+(?:\.\d+)?pt$/.test(size)&&parseFloat(size)>=8&&parseFloat(size)<=18)el.style.fontSize=size;
  for(const n of node.childNodes)append(n,el,decode);
  parent.append(el);
 }
 for(const n of parse(raw).childNodes)append(n,target,true);
}
function renderLinked(d){
 const el=$('linked');el.replaceChildren();const rows=normalizedLinked(linkedRecords,d.id);
 if(rows===null){const p=document.createElement('p');p.className='annotation';p.textContent='Les fiches liées ne sont pas encore synchronisées. Le mur et les extraits restent disponibles.';el.append(p);return}
 if(!rows.length){const p=document.createElement('p');p.className='annotation';p.textContent='Aucune fiche du Grand Fichier associée à ce film dans le dernier export.';el.append(p);return}
 const count=document.createElement('p');count.className='linkedCount';count.textContent=rows.length+' fiche'+(rows.length>1?'s':'')+' associée'+(rows.length>1?'s':'');el.append(count);
 for(const r of rows){const row=document.createElement('details');row.className='linkedrow';const summary=document.createElement('summary');summary.textContent=r.title||'Fiche';row.append(summary);
 if(r.summary){const body=document.createElement('div');body.className='linkedText';renderLinkedMarkup(body,r.summary);row.append(body)}
 const link=document.createElement('a');link.className='linkedSource';link.href=`https://heurist.huma-num.fr/heurist/?db=${encodeURIComponent(DB)}&recID=${encodeURIComponent(r.id)}`;link.textContent='Consulter la fiche originale dans Heurist ↗';link.target='_blank';link.rel='noopener noreferrer';row.append(link);el.append(row)}
}
function initKeys(){document.addEventListener('keydown',e=>{if(e.key==='Escape')closeDetail();if(e.key==='Tab'&&!$('overlay').hidden){const focusables=[...$('overlay').querySelectorAll('button:not([disabled]),a[href],iframe')].filter(el=>el.offsetParent!==null);if(!focusables.length)return;const first=focusables[0],last=focusables.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}});$('close').onclick=closeDetail;document.querySelector('[data-close]').onclick=closeDetail;$('search').addEventListener('input',render);document.querySelectorAll('.filter:not(:disabled)').forEach(b=>b.onclick=()=>{document.querySelectorAll('.filter').forEach(f=>f.classList.toggle('active',f===b));render()})}
async function init(){initKeys();try{const u=new URL(location.href);const feed=u.searchParams.get('data')||'films.json';if(!(/^[\w./-]+\.json$/.test(feed))||feed.includes('..'))throw Error('Adresse de données non autorisée');let json;const inline=$('films-inline');if(location.protocol==='file:' && inline){json=JSON.parse(inline.textContent)}else{try{const r=await fetch(feed);if(!r.ok)throw Error('HTTP '+r.status);json=await r.json()}catch(error){if(!inline)throw error;json=JSON.parse(inline.textContent)}}records=(json.records||[]).map(d=>({...d,type:d.type||'film'}));
 // Fichier facultatif ajouté ultérieurement, sans toucher au design.
 try{const rr=await fetch('fiches-liees.json');if(rr.ok){const x=await rr.json();linkedRecords=x.records||x}}catch(e){}
 render()}catch(e){$('status').textContent='Impossible de charger les données des films. ('+e.message+')'}}
init();
