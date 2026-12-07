/* ArchiBarthes — Tableau de bord LIEUX — CMS 5313 — V1.0
 * Copie indépendante du principe du moteur 5309 (controle/main.js).
 * Ne modifier NI le module 5309, NI le Smarty « Atlas des lieux V4.4 ».
 * Les requêtes de géolocalisation passent par Heurist (geo=vide / NULL).
 */
(() => {
  'use strict';
  if (window.abControleLieux5313?.observer) return;
  const PAGE = '5313';
  const globalName = 'abControleLieux5313';
  const ROOT = 'ab-lieux-controle';
  const TABLE = 'ab-lieux-tableau';
  const CSS = 'ab-lieux-5313-css';
  const FIELDS = {
    images: { label: 'Images', field: '1058' },
    description: { label: 'Description', field: '3' },
    geo: { label: 'Géolocalisation', geo: true }
  };
  const selection = { images: null, description: null, geo: null };
  const state = {
    installed: false, observer: null, epoch: 0, version: 0,
    timer: null, source: null, items: [], chosen: null, selection
  };
  window[globalName] = state;
  const $ = (s, root=document) => root.querySelector(s);
  const q = key => new URLSearchParams(location.search).get(key);
  function onPage() {
    // Les widgets 12 et 2362 sont RÉUTILISÉS entre pages : ne jamais les utiliser
    // seuls pour identifier la page. Pour 5313, la valeur pageid est déterminante.
    return q('pageid') === PAGE;
  }
  function setActive(active) {
    if (document.body.classList.contains('ab-lieux-5313') !== active)
      document.body.classList.toggle('ab-lieux-5313', active);
    const style = $('#' + CSS);
    if (style && style.disabled === active) style.disabled = !active;
  }
  function teardown() {
    if (state.installed) {
      state.epoch++; state.version++; state.installed = false;
      clearTimeout(state.timer); state.source = null; state.items = []; state.chosen = null;
      Object.keys(selection).forEach(k => selection[k] = null);
    }
    [ROOT, TABLE].forEach(id => document.getElementById(id)?.remove());
    setActive(false);
  }
  function resultWidget() {
    const j = window.hWin?.$ || window.jQuery;
    const target = $('#cms-widget-12');
    return j && target ? j(target).data('heuristResultList') : null;
  }
  function searchApi() { return window.hWin?.HAPI4?.RecordSearch; }
  function search(query, detail, callback) {
    const api = searchApi();
    if (!api?.doSearchWithCallback) return false;
    api.doSearchWithCallback({ q: query, w: 'all', detail, limit: 10000 }, callback);
    return true;
  }
  function textValue(v) {
    if (v == null) return '';
    if (Array.isArray(v)) return textValue(v[0]);
    if (typeof v === 'object') return String(v.value ?? v.val ?? v.text ?? '');
    return String(v);
  }
  function getItem(id, rs) {
    const record = rs.getRecord(id);
    const d = record?.d || {};
    const nom = textValue(d['1']);
    const title = nom || record?.rec_Title || 'Lieu ' + id;
    const adresse = [textValue(d['1081']), textValue(d['1072'])].filter(Boolean).join(' · ');
    return {
      id: String(id), nom, title, adresse,
      description: Boolean(textValue(d['3'])),
      images: Boolean(d['1058']?.length)
    };
  }
  function writeCSS() {
    if ($('#' + CSS)) return;
    const style = document.createElement('style'); style.id = CSS;
    style.textContent = `
      body.ab-lieux-5313 #ab-search-v6 {display:none!important}
      body.ab-lieux-5313 #${ROOT},body.ab-lieux-5313 #${TABLE}{width:calc(100% - 40px);max-width:1440px;margin-left:auto;margin-right:auto;box-sizing:border-box;font:13px Arial,sans-serif;color:#31485b}
      body.ab-lieux-5313 #${ROOT}{margin-top:14px;margin-bottom:12px}
      body.ab-lieux-5313 #${ROOT} .ab-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
      body.ab-lieux-5313 #${ROOT} .ab-title{font-size:11px;font-weight:700;letter-spacing:.045em;color:#27638a}
      body.ab-lieux-5313 #${ROOT} .ab-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
      body.ab-lieux-5313 #${ROOT} .ab-group{min-width:0;border:1px solid #e1e7ec;background:#f8fafb;border-radius:5px;padding:12px 13px}
      body.ab-lieux-5313 #${ROOT} .ab-name{display:block;font-weight:700;margin-bottom:10px}
      body.ab-lieux-5313 #${ROOT} .ab-buttons{display:grid;grid-template-columns:1fr 1fr;gap:7px}
      body.ab-lieux-5313 #${ROOT} button{padding:9px 10px;border:1px solid #cbd7e3;border-radius:4px;background:#fff;color:#235d96;cursor:pointer;font:600 12px Arial,sans-serif}
      body.ab-lieux-5313 #${ROOT} button:hover{background:#edf5fb}
      body.ab-lieux-5313 #${ROOT} button[aria-pressed=true]{background:#3978a8;color:#fff;border-color:#3978a8}
      body.ab-lieux-5313 #${TABLE}{border-bottom:1px solid #e1e7ec;padding:7px 0 10px;margin-bottom:8px}
      body.ab-lieux-5313 #${TABLE} .ab-summary{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
      body.ab-lieux-5313 #${TABLE} .ab-count strong{font-size:23px}
      body.ab-lieux-5313 #${TABLE} .ab-subtitle{color:#64717a;font-size:11px;margin-top:3px}
      body.ab-lieux-5313 #${TABLE} .ab-actions{display:flex;align-items:center;gap:10px}
      body.ab-lieux-5313 #${TABLE} button{border:1px solid #cbd7e3;border-radius:4px;background:#fff;color:#235d96;padding:6px 9px;font:600 12px Arial,sans-serif;cursor:pointer}
      body.ab-lieux-5313 #${TABLE} button.ab-toggle{border:0}
      body.ab-lieux-5313 #${TABLE} .ab-details{margin-top:12px}
      body.ab-lieux-5313 #${TABLE} [hidden]{display:none!important}
      body.ab-lieux-5313 #${TABLE} input{box-sizing:border-box;width:100%;padding:8px 10px;border:1px solid #cbd7e3;border-radius:4px;font:13px Arial,sans-serif;margin-bottom:8px}
      body.ab-lieux-5313 #${TABLE} .ab-rows{max-height:250px;overflow:auto;border:1px solid #e1e7ec}
      body.ab-lieux-5313 #${TABLE} .ab-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px;padding:8px 12px;border-bottom:1px solid #edf1f4}
      body.ab-lieux-5313 #${TABLE} .ab-row:nth-child(even){background:#f7f9fb}
      body.ab-lieux-5313 #${TABLE} .ab-row small{color:#64717a}
      @media(max-width:700px){body.ab-lieux-5313 #${ROOT} .ab-grid{grid-template-columns:1fr}body.ab-lieux-5313 #${TABLE} .ab-row{grid-template-columns:1fr}}
      body.ab-lieux-5313 #cms-widget-12,body.ab-lieux-5313 #cms-widget-2362{height:max(700px,80vh)!important;min-height:max(700px,80vh)!important;max-height:none!important}
    `;
    document.head.appendChild(style);
  }
  function buildControls() {
    const index = $('#cms-widget-12');
    const parent = $('#cms-content-2813') || $('#ab-search-v6')?.parentElement || index?.parentElement;
    if (!parent || !parent.isConnected) return false;
    const root = document.createElement('section'); root.id = ROOT;
    root.innerHTML = '<div class="ab-head"><div class="ab-title">TABLEAU DE BORD — LIEUX</div><button type="button" data-action="reset">Tout réinitialiser</button></div><div class="ab-grid"></div>';
    for (const [key, cfg] of Object.entries(FIELDS)) {
      const group = document.createElement('div'); group.className = 'ab-group';
      const name = document.createElement('span'); name.className = 'ab-name'; name.textContent = cfg.label;
      const buttons = document.createElement('div'); buttons.className = 'ab-buttons';
      for (const val of ['sans','avec']) {
        const b = document.createElement('button'); b.type = 'button'; b.dataset.key = key;
        b.dataset.choice = val; b.textContent = val === 'sans' ? 'Sans' : 'Avec'; b.setAttribute('aria-pressed','false');
        buttons.append(b);
      }
      group.append(name, buttons); root.querySelector('.ab-grid').append(group);
    }
    const searchForm = $('#ab-search-v6');
    if (searchForm && parent.contains(searchForm)) searchForm.insertAdjacentElement('afterend', root);
    else parent.insertAdjacentElement('afterbegin', root);
    root.addEventListener('click', event => {
      const b = event.target.closest('button'); if (!b || !root.contains(b)) return;
      if (b.dataset.action === 'reset') {
        Object.keys(selection).forEach(k => selection[k] = null);
        const input = $('#' + TABLE + ' input'); if (input) input.value = '';
      } else if (b.dataset.key && b.dataset.choice) {
        const key = b.dataset.key;
        selection[key] = selection[key] === b.dataset.choice ? null : b.dataset.choice;
      } else return;
      update();
    });
    return true;
  }
  function buildTable() {
    const panel = document.createElement('section'); panel.id = TABLE;
    panel.innerHTML = '<div class="ab-summary"><div><div class="ab-count"><strong class="ab-total">—</strong> <span class="ab-word">lieux à examiner</span></div><div class="ab-subtitle">Tous les lieux</div></div><div class="ab-actions"><button class="ab-export" type="button">↓ Exporter Excel</button><button class="ab-toggle" type="button" aria-expanded="false">▸ Afficher le tableau</button></div></div><div class="ab-details" hidden><input class="ab-find" type="text" placeholder="Filtrer le tableau par nom de lieu…" aria-label="Filtrer les lieux"><div class="ab-rows"></div></div>';
    $('#' + ROOT).insertAdjacentElement('afterend', panel);
    const details = $('.ab-details',panel);
    $('.ab-toggle',panel).addEventListener('click', e => {
      const open = details.hidden; details.hidden = !open;
      e.currentTarget.textContent = open ? '▾ Masquer le tableau' : '▸ Afficher le tableau';
      e.currentTarget.setAttribute('aria-expanded',String(open));
    });
    $('.ab-find',panel).addEventListener('input',renderTable);
    $('.ab-export',panel).addEventListener('click',exportExcel);
  }
  function currentItems() {
    const basis = state.chosen === null ? state.items : state.items.filter(i => state.chosen.has(i.id));
    const term = ($('.ab-find', $('#' + TABLE))?.value || '').trim().toLocaleLowerCase('fr');
    const visible = basis.filter(i => (i.nom + ' ' + i.adresse + ' ' + i.title).toLocaleLowerCase('fr').includes(term));
    return {basis, visible};
  }
  function renderTable() {
    if (!$('#' + TABLE)) return;
    const {basis,visible} = currentItems();
    $('.ab-total', $('#' + TABLE)).textContent = String(basis.length);
    $('.ab-word', $('#' + TABLE)).textContent = basis.length === 1 ? 'lieu à examiner' : 'lieux à examiner';
    const active = Object.entries(selection).filter(([,v])=>v);
    $('.ab-subtitle', $('#' + TABLE)).textContent = active.length ? active.map(([k,v]) => `${v==='sans'?'Sans':'Avec'} ${FIELDS[k].label.toLowerCase()}`).join(' · ') : 'Tous les lieux';
    const exportBtn = $('.ab-export', $('#' + TABLE)); exportBtn.disabled = visible.length===0;
    exportBtn.title = `Exporter ${visible.length} lieu(x) au format Excel TSV`;
    const fragment = document.createDocumentFragment();
    visible.forEach(i => {
      const r = document.createElement('div'); r.className='ab-row';
      const a = document.createElement('span'); a.textContent = i.title;
      const b = document.createElement('small'); b.textContent = i.adresse || 'Adresse non renseignée';
      r.append(a,b); fragment.append(r);
    });
    $('.ab-rows', $('#' + TABLE)).replaceChildren(fragment);
  }
  function exportExcel() {
    const {visible} = currentItems(); if (!state.source || !visible.length) return;
    const neutral = v => {
      const s = String(v ?? '').replace(/[\t\r\n]+/g,' ');
      return /^[=+@\-]/.test(s) ? "'"+s : s;
    };
    const rows = [['Lieu','Adresse','Description','Image','ID Heurist']];
    for(const i of visible) rows.push([i.title,i.adresse,i.description?'Oui':'Non',i.images?'Oui':'Non',i.id].map(neutral));
    const content = rows.map(r=>r.join('\t')).join('\r\n')+'\r\n';
    const data = new Uint8Array(2 + content.length * 2); data[0]=255;data[1]=254;
    for(let i=0;i<content.length;i++){const n=content.charCodeAt(i);data[2+i*2]=n&255;data[3+i*2]=n>>>8;}
    const blob = new Blob([data],{type:'text/tab-separated-values;charset=utf-16le'});
    const url = URL.createObjectURL(blob);
    const a=document.createElement('a'); const now = new Date();
    a.href=url; a.download=`ArchiBarthes_controle_lieux_${now.toISOString().slice(0,10)}_${visible.length}.tsv`;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function querySelected() {
    const query = [{t:'12'}];
    for (const [key,cfg] of Object.entries(FIELDS)) {
      const v = selection[key]; if (!v) continue;
      if (cfg.geo) query.push({geo: v === 'sans' ? 'NULL' : ''});
      else for(const field of cfg.fields || [cfg.field]) query.push({[`f:${field}`]:v==='sans'?'NULL':''});
    }
    query.push({sortby:'t'});
    return query;
  }
  function nativeSubset(ids) {
    if (!state.source) return null;
    const raw = state.source.getRecords();
    const wanted = new Set(ids.map(String));
    const orderedIds = [], records = {};
    for(const i of state.items) if(wanted.has(i.id) && raw[i.id]) {
      records[i.id] = raw[i.id]; orderedIds.push(i.id);
    }
    return state.source.getSubSet(records,orderedIds);
  }
  function showIndex(ids, query) {
    if (!onPage() || !state.installed) return;
    const index=resultWidget(); if (!index?.updateResultSet) return;
    const ordered = nativeSubset(ids); if (ordered) index.updateResultSet(ordered,{q:query});
  }
  function updateButtons() {
    const root=$('#'+ROOT); if(!root)return;
    root.querySelectorAll('button[data-key]').forEach(b=>{
      const pressed=selection[b.dataset.key]===b.dataset.choice;
      b.setAttribute('aria-pressed',String(pressed));
    });
  }
  function update() {
    if (!state.installed || !onPage() || !state.source) return;
    clearTimeout(state.timer);
    const version=++state.version, epoch=state.epoch;
    updateButtons();
    const query=querySelected();
    const restricted=Object.values(selection).some(Boolean);
    if (!restricted) {
      state.chosen=null;renderTable();showIndex(state.items.map(x=>x.id),query);return;
    }
    state.timer=setTimeout(()=>{
      if (!onPage() || !state.installed || version!==state.version || epoch!==state.epoch) return;
      const ok=search(query,'ids',rs=>{
        if (!onPage() || !state.installed || version!==state.version || epoch!==state.epoch)return;
        if(!rs){console.warn('[AB lieux] Recherche Heurist indisponible');return;}
        state.chosen=new Set(rs.getIds().map(String));
        renderTable();showIndex([...state.chosen],query);
      });
      if(!ok) console.warn('[AB lieux] API de recherche indisponible');
    },150);
  }
  function load() {
    const epoch=state.epoch;
    return search([{t:'12'},{sortby:'t'}],'detail',rs=>{
      if(!onPage() || !state.installed || epoch!==state.epoch)return;
      if(!rs){console.warn('[AB lieux] Corpus indisponible');return;}
      state.source=rs;
      state.items=rs.getIds().map(id=>getItem(id,rs));
      state.items.sort((a,b)=>a.title.localeCompare(b.title,'fr',{sensitivity:'base'}) || a.id.localeCompare(b.id,'fr',{numeric:true}));
      console.info(`[AB lieux] ${state.items.length} notices chargées (type 12)`);
      update();
    });
  }
  // Lecture des fiches associées du Smarty Atlas V4.4, sans charger le JS Atlas.
  // Le rapport est normalement placé dans un iframe du widget Smarty.
  function installAtlasReader(doc) {
    if (!doc?.querySelectorAll) return;
    const articles = doc.querySelectorAll('.ab-atlas-notice');
    if (!articles.length || doc.querySelector('.ab-lieux-modal5313')) return;
    const style = doc.createElement('style');
    style.textContent = `
      .ab-lieux-modal5313{position:fixed;inset:0;z-index:2147483640;background:rgba(15,35,52,.65);display:flex;align-items:center;justify-content:center;padding:16px}
      .ab-lieux-modal5313[hidden]{display:none!important}
      .ab-lieux-modal5313__box{width:min(900px,100%);height:min(720px,94vh);background:#fff;border-radius:6px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 12px 50px #0004}
      .ab-lieux-modal5313__head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 18px;border-bottom:1px solid #dce5ee}
      .ab-lieux-modal5313__head h2{margin:0;color:#17365d;font:600 19px/1.3 Arial,sans-serif}
      .ab-lieux-modal5313__close{cursor:pointer;background:#fff;border:1px solid #cbd7e3;border-radius:5px;padding:6px 12px;font:600 14px Arial,sans-serif}
      .ab-lieux-modal5313__content{overflow:auto;min-height:0;flex:1;padding:20px 24px;font:19px/1.75 Georgia,serif;color:#263443;background:#faf8f4}
      .ab-lieux-modal5313__content p:first-child{margin-top:0}`;
    (doc.head || doc.documentElement).append(style);
    const overlay = doc.createElement('div'); overlay.className = 'ab-lieux-modal5313'; overlay.hidden = true;
    overlay.innerHTML = '<div class="ab-lieux-modal5313__box" role="dialog" aria-modal="true" aria-label="Transcription associée"><div class="ab-lieux-modal5313__head"><h2></h2><button class="ab-lieux-modal5313__close" type="button">Fermer ×</button></div><div class="ab-lieux-modal5313__content"></div></div>';
    doc.body.append(overlay);
    let lastButton = null;
    function close() {
      overlay.hidden = true;
      if(lastButton?.isConnected) lastButton.focus();
    }
    overlay.querySelector('button').addEventListener('click',close);
    overlay.addEventListener('click',e=>{if(e.target===overlay)close();});
    doc.addEventListener('keydown',e=>{if(!overlay.hidden && e.key==='Escape')close();});
    doc.addEventListener('click', e=>{
      const button = e.target.closest?.('.ab-atlas-notice__record[data-ab-target]');
      if(!button) return;
      const target = doc.getElementById(button.dataset.abTarget);
      if(!target) return;
      lastButton=button;
      overlay.querySelector('h2').textContent = target.querySelector('.modal-title')?.textContent || 'Fiche associée';
      const content = overlay.querySelector('.ab-lieux-modal5313__content');
      content.replaceChildren();
      const original=target.querySelector('.modal-body');
      if(original) content.append(original.cloneNode(true));
      content.scrollTop=0; overlay.hidden=false;
      overlay.querySelector('button').focus();
    });
    console.info('[AB lieux] Lecteur associé au rapport Smarty V4.4.');
  }
  function bindSmarty() {
    if(!onPage() || !state.installed) return;
    const widget=$('#cms-widget-2362');
    if(!widget)return;
    // Les iframes CMS peuvent être reconstruits après une sélection.
    for (const frame of widget.querySelectorAll('iframe')) {
      try { if(frame.contentDocument) installAtlasReader(frame.contentDocument); } catch (_) {}
      if(!frame.dataset.abLieuxOnload5313){
        frame.dataset.abLieuxOnload5313='1';
        frame.addEventListener('load',()=>{
          if(onPage() && state.installed){try{installAtlasReader(frame.contentDocument);}catch(_){}}
        });
      }
    }
    // Dans certaines versions Heurist, le rapport est directement dans le widget.
    if(widget.querySelector('.ab-atlas-notice'))installAtlasReader(document);
  }
  function init() {
    if (!onPage()) {setActive(false);return false;}
    if(state.installed && $('#'+ROOT)?.isConnected){setActive(true);bindSmarty();return true;}
    if(state.installed)teardown();
    if(!resultWidget())return false;
    state.epoch++;state.source=null;state.items=[];state.chosen=null;
    Object.keys(selection).forEach(k=>selection[k]=null);
    writeCSS();setActive(true);
    if(!buildControls()){setActive(false);return false;}
    buildTable();state.installed=true;
    bindSmarty();
    if(!load()){
      const epoch=state.epoch;let tries=0;
      const retry=setInterval(()=>{
        if(!onPage()||!state.installed||epoch!==state.epoch||load()||++tries>40)clearInterval(retry);
      },500);
    }
    console.info('[AB lieux] Tableau de bord 5313 initialisé.');
    return true;
  }
  let debounce=null;
  function sync() {
    if(!onPage()){
      if(state.installed || document.body.classList.contains('ab-lieux-5313'))teardown();
      return;
    }
    if(state.installed && $('#'+ROOT)?.isConnected){setActive(true);bindSmarty();return;}
    init();
  }
  state.observer=new MutationObserver(()=>{
    if(debounce!==null)return;
    debounce=setTimeout(()=>{debounce=null;sync();},100);
  });
  state.observer.observe(document.body,{childList:true,subtree:true});
  sync();
})();

/* AB — Correction navigation édition / filtres non facettés */
(() => {
  const ui = (window.hWin || window).HEURIST4?.ui;

  if (!ui || typeof ui.openRecordEdit !== "function") return;
  if (ui.abNavigationFixInstalled) return;

  const original = ui.openRecordEdit;

  ui.openRecordEdit = function (id, rs, ...rest) {
    if (rs && typeof rs.getOrder === "function") {
      const order = rs.getOrder();

      if (Array.isArray(order)) {
        for (let i = 0; i < order.length; i++) {
          if (typeof order[i] === "string" &&
              /^\d+$/.test(order[i])) {
            order[i] = Number(order[i]);
          }
        }
      }
    }

    return original.call(this, id, rs, ...rest);
  };

  ui.abNavigationFixInstalled = true;
})();
