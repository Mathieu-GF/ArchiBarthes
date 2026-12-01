/* ArchiBarthes — contrôle personnel, page CMS 5308 — V1
 * Module isolé. Ne remplace pas Discover, ses facettes ni son lecteur.
 * Les sept Saved Filters doivent être configurés dans le CMS.
 * V1 : commandes simples + liste exhaustive indépendante ; croisements futurs.
 */
(() => {
  'use strict';
  if (window.abControle5308V1?.installed) return;
  const params = new URLSearchParams(location.search);
  if (params.get('pageid') && params.get('pageid') !== '5309') return;
  const CONFIG = {
    rootFilter: 'Affichage fiche_fouille perso',
    groups: [
      { title: 'Lieux', without: 'Sans lieux', with: 'Avec lieux' },
      { title: 'Personnes', without: 'Sans personnes', with: 'Avec personnes' },
      { title: 'Références', without: 'Sans références', with: 'Avec références' }
    ]
  };
  const state = { installed: false, items: [], nativeButtons: new Map(), active: CONFIG.rootFilter };
  window.abControle5308V1 = state;
  const $ = (s, root=document) => root.querySelector(s);
  const escapeSelector = s => CSS.escape(s);
  const dateFormat = (iso) => {
    const m = String(iso || '').match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
    if (!m) return null;
    const year=+m[1], month=+(m[2]||1), day=+(m[3]||1);
    const dt=new Date(Date.UTC(year,month-1,day));
    if(dt.getUTCFullYear()!==year || dt.getUTCMonth()!==month-1 || dt.getUTCDate()!==day) return null;
    const opts={year:'numeric', timeZone:'UTC'};
    if(m[2])opts.month='long';
    if(m[3])opts.day='numeric';
    return {text:new Intl.DateTimeFormat('fr-FR',opts).format(dt),stamp:dt.getTime()};
  };
  function decodeDate(raw) {
    const value=String(raw||'').trim();
    if(!value) return {text:'Date non précisée',stamp:Infinity};
    const obj={};
    for (const part of value.split('|')) {
      const p=part.indexOf('='); if(p>0)obj[part.slice(0,p)]=part.slice(p+1);
    }
    const circ=obj.CIR==='1';
    const first=obj.TPO||obj.TAQ;
    const last=obj.TAQ||obj.TPO;
    let display, sort;
    if(first) {
      const start=dateFormat(first),end=dateFormat(last);
      if(start && end && first===last) display=start.text;
      else if(start && end && first.slice(0,7)===last.slice(0,7) && /^\d{4}-\d{2}-\d{2}$/.test(first) && /^\d{4}-\d{2}-\d{2}$/.test(last)) {
        display=dateFormat(first.slice(0,7))?.text || first;
      } else display=`Du ${start?.text||first} au ${end?.text||last}`;
      sort=start?.stamp ?? Infinity;
    } else {
      const source=obj.DAT||value;
      const normalized=dateFormat(source);
      display=normalized?.text||source;
      sort=normalized?.stamp ?? Infinity;
    }
    return {text:(circ?'circa ':'')+display,stamp:sort};
  }
  function insertStyles(){
    if($('#ab-controle-5308-style'))return;
    const s=document.createElement('style');s.id='ab-controle-5308-style';
    s.textContent=`
      /* Seuls les contrôles de cette page sont personnalisés */
      #ab-search-v6 {display:none!important}
      #ab-controle-perso {max-width:1440px;width:calc(100% - 40px);margin:18px auto 14px;padding:12px 0 16px;border-bottom:1px solid #e1e7ec;font:13px Arial,sans-serif;box-sizing:border-box}
      #ab-controle-perso .ab-control-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px}
      #ab-controle-perso .ab-control-title {font-size:12px;font-weight:700;letter-spacing:.06em;color:#1765a3}
      #ab-controle-perso .ab-control-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}
      #ab-controle-perso .ab-control-group{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
      #ab-controle-perso .ab-control-name{font-weight:600;min-width:76px;color:#34485a}
      #ab-controle-perso .ab-control-actions{display:flex;gap:6px}
      #ab-controle-perso button{padding:7px 12px;border:1px solid #cbd7e3;border-radius:4px;background:white;color:#235d96;cursor:pointer;font:600 12px Arial,sans-serif}
      #ab-controle-perso button:hover{background:#edf5fb}
      #ab-controle-perso button.ab-actif{background:#3978a8;color:white;border-color:#3978a8}
      #ab-fiches-controle{max-width:1440px;width:calc(100% - 40px);margin:12px auto;padding:10px 0 14px;border-bottom:1px solid #e1e7ec;font:13px Arial,sans-serif;box-sizing:border-box}
      #ab-fiches-controle .ab-fc-entete{display:flex;justify-content:space-between;gap:10px;color:#1765a3;font-size:12px;margin-bottom:12px}
      #ab-fiches-controle .ab-fc-recherche{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:10px}
      #ab-fiches-controle input{padding:9px 12px;border:1px solid #cbd7e3;border-radius:4px;box-sizing:border-box;width:100%;font-size:13px}
      #ab-fiches-controle .ab-fc-liste{max-height:220px;overflow:auto;border:1px solid #e1e7ec;border-radius:4px}
      #ab-fiches-controle .ab-fc-ligne{display:grid;grid-template-columns:120px 1fr;gap:12px;padding:7px 12px;border-bottom:1px solid #edf1f4}
      #ab-fiches-controle .ab-fc-ligne:nth-child(even){background:#f7f9fb}
      @media(max-width:950px){#ab-controle-perso .ab-control-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
      @media(max-width:600px){#ab-controle-perso .ab-control-grid{grid-template-columns:1fr}#ab-fiches-controle .ab-fc-recherche{grid-template-columns:1fr}}
      /* Neutralisation du traitement exceptionnel de la première facette */
      #cms-widget-10_search_faceted fieldset.fieldset_search{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:12px!important;align-items:start!important}
      #cms-widget-10_search_faceted fieldset.fieldset_search>div{grid-column:auto!important;grid-row:auto!important;width:100%!important;min-width:0!important;max-width:100%!important;margin:0!important;padding:0!important;box-sizing:border-box!important}
      #cms-widget-10_search_faceted fieldset.fieldset_search>div:first-child{background:transparent!important;border:0!important;box-shadow:none!important}
      #cms-widget-10_search_faceted fieldset.fieldset_search>div:first-child .input-cell{padding:0!important;margin:0!important}
      #cms-widget-10_search_faceted .ui-selectmenu-button{width:100%!important;box-sizing:border-box!important}
      .ui-selectmenu-menu{max-width:290px!important;box-sizing:border-box!important}
      .ui-selectmenu-menu .ui-menu{width:100%!important;max-width:100%!important;overflow-x:hidden!important;box-sizing:border-box!important}
      .ui-selectmenu-menu .ui-menu-item-wrapper{white-space:normal!important;overflow-wrap:anywhere!important}
      @media(max-width:900px){#cms-widget-10_search_faceted fieldset.fieldset_search{grid-template-columns:repeat(2,minmax(0,1fr))!important}}
      @media(max-width:550px){#cms-widget-10_search_faceted fieldset.fieldset_search{grid-template-columns:1fr!important}}
    `;
    document.head.appendChild(s);
  }
  function nativeButton(name) {
    const w=$('#cms-widget-10');
    return w ? [...w.querySelectorAll('button')].find(b=>b.textContent.trim()===name):null;
  }
  function hideNative() {
    const w=$('#cms-widget-10');const b=nativeButton('Sans lieux');
    if(!w||!b)return;
    let el=b;
    while(el.parentElement && el.parentElement!==w)el=el.parentElement;
    if(el!==w && el.style.getPropertyValue('display')!=='none')el.style.setProperty('display','none','important');
  }
  function makeControls() {
    const parent=$('#cms-content-2813') || $('#cms-widget-10');
    if(!parent) return false;
    const control=document.createElement('section');control.id='ab-controle-perso';
    const head=document.createElement('div');head.className='ab-control-head';
    const title=document.createElement('div');title.className='ab-control-title';title.textContent='CONTRÔLE DES DONNÉES';
    const all=document.createElement('button');all.type='button';all.textContent='Toutes les fiches';all.dataset.filtre=CONFIG.rootFilter;
    head.append(title,all);control.append(head);
    const grid=document.createElement('div');grid.className='ab-control-grid';
    CONFIG.groups.forEach(g=>{
      const area=document.createElement('div');area.className='ab-control-group';
      const label=document.createElement('div');label.className='ab-control-name';label.textContent=g.title;
      const actions=document.createElement('div');actions.className='ab-control-actions';
      for(const [text,filter] of [['Sans',g.without],['Avec',g.with]]){
        const b=document.createElement('button');b.type='button';b.dataset.filtre=filter;b.textContent=text;actions.append(b);
      }
      area.append(label,actions);grid.append(area);
    });
    control.append(grid);
    control.addEventListener('click',e=>{
      const b=e.target.closest('button[data-filtre]');if(!b)return;
      const native=nativeButton(b.dataset.filtre);
      if(!native){console.warn('Saved Filter introuvable :',b.dataset.filtre);return;}
      native.click();state.active=b.dataset.filtre;
      control.querySelectorAll('button[data-filtre]').forEach(x=>x.classList.toggle('ab-actif',x===b));
      // V1 : ne pas prétendre que le tableau exhaustif est limité à ce filtre.
      const caption=$('#ab-fc-mode');if(caption)caption.textContent='Corpus complet · synchronisation des critères à venir';
      hideNative();
    });
    all.classList.add('ab-actif');
    // Insérer dans la même zone que la recherche masquée, sans masquer le parent.
    const search=$('#ab-search-v6');
    if(search)search.insertAdjacentElement('afterend',control);
    else parent.insertAdjacentElement('afterbegin',control);
    return true;
  }
  function makeTable() {
    const control=$('#ab-controle-perso');if(!control)return;
    const panel=document.createElement('section');panel.id='ab-fiches-controle';
    panel.innerHTML=`<div class="ab-fc-entete"><strong>FICHES CONCERNÉES</strong><span class="ab-fc-compteur">Chargement…</span></div><div id="ab-fc-mode" style="font-size:11px;color:#718094;margin-bottom:8px">Corpus complet · synchronisation des critères à venir</div><div class="ab-fc-recherche"><input id="ab-fc-numero" placeholder="Filtrer par numéro…" aria-label="Filtrer par numéro"><input id="ab-fc-date" placeholder="Filtrer par date…" aria-label="Filtrer par date"></div><div class="ab-fc-liste"></div>`;
    control.insertAdjacentElement('afterend',panel);
    panel.querySelectorAll('input').forEach(input=>input.addEventListener('input',renderTable));
  }
  function renderTable() {
    const panel=$('#ab-fiches-controle');if(!panel)return;
    const qnum=$('#ab-fc-numero').value.trim().toLocaleLowerCase('fr');
    const qdate=$('#ab-fc-date').value.trim().toLocaleLowerCase('fr');
    const selected=state.items.filter(f=>f.number.toLocaleLowerCase('fr').includes(qnum)&&f.date.toLocaleLowerCase('fr').includes(qdate));
    $('.ab-fc-compteur',panel).textContent=`${selected.length} / ${state.items.length} fiches`;
    const fragment=document.createDocumentFragment();
    for(const f of selected){
      const row=document.createElement('div');row.className='ab-fc-ligne';
      const num=document.createElement('span');num.textContent=f.number;
      const date=document.createElement('span');date.textContent=f.date;
      row.append(num,date);fragment.append(row);
    }
    $('.ab-fc-liste',panel).replaceChildren(fragment);
  }
  function loadRecords() {
    const api=window.hWin?.HAPI4?.RecordSearch;
    if(!api?.doSearchWithCallback)return false;
    api.doSearchWithCallback({q:[{t:'102'}],w:'all',detail:'detail',limit:10000},rs=>{
      if(!rs){console.warn('Contrôle 5308 : données indisponibles');return;}
      const records=rs.getIds().map(id=>({id:String(id),d:rs.getRecord(id)?.d||{}}));
      // Requête validée dans Filter Builder : identifie la série éditoriale non datée.
      api.doSearchWithCallback({q:[{t:'102'},{'f:1087':'non datée'},{sortby:'t'}],w:'all',detail:'ids',limit:10000},non=>{
        if(!non){console.warn('Contrôle 5308 : série non datée indisponible');return;}
        const nonIds=new Set(non.getIds().map(String));
        state.items=records.map(r=>{
          const parsed=decodeDate(r.d['9']?.[0]);const undated=nonIds.has(r.id);
          return {id:r.id,number:String(r.d['1056']?.[0]||''),date:undated?'Non datée':parsed.text,stamp:parsed.stamp,undated};
        });
        state.items.sort((a,b)=>a.undated!==b.undated?(a.undated?1:-1):(a.undated?0:a.stamp)-(b.undated?0:b.stamp)||a.number.localeCompare(b.number,'fr',{numeric:true}));
        renderTable();
        console.info(`ArchiBarthes contrôle 5308 : ${state.items.length} fiches ; ${nonIds.size} dans la série non datée.`);
      });
    });
    return true;
  }
  function init() {
    if(state.installed)return;
    if(!$('#cms-widget-10')||!nativeButton('Sans lieux'))return;
    insertStyles();
    if(!makeControls())return;
    makeTable();
    const widget=$('#cms-widget-10');
    const observer=new MutationObserver(()=>hideNative());
    observer.observe(widget,{childList:true,subtree:true});
    state.installed=true;
    state.observer=observer;
    hideNative();
    if(!loadRecords()){
      let tries=0;
      const timer=setInterval(()=>{if(loadRecords()||++tries>=30)clearInterval(timer);},500);
    }
    console.info('ArchiBarthes contrôle 5308 V1 installé.');
  }
  if(!init()){
    let tries=0;
    const timer=setInterval(()=>{init();if(state.installed||++tries>=60)clearInterval(timer);},500);
  }
})();

