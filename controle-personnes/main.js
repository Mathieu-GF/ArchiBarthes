/* ArchiBarthes — Tableau de bord PERSONNES — CMS 5310 — V1.0
 * Copie indépendante du principe du moteur 5309 (controle/main.js).
 * Ne modifier NI le module 5309, NI le Smarty « Template Personnes IA v1 ».
 * Les requêtes « Avec/Sans dates » suivent les filtres Heurist fournis :
 * deux dates présentes / deux dates absentes ; une date seule = état intermédiaire.
 */
(() => {
  'use strict';
  if (window.abControlePersonnes5310?.observer) return;
  const PAGE = '5310';
  const globalName = 'abControlePersonnes5310';
  const ROOT = 'ab-personnes-controle';
  const TABLE = 'ab-personnes-tableau';
  const CSS = 'ab-personnes-5310-css';
  const FIELDS = {
    description: { label: 'Description', field: '3' },
    images: { label: 'Images', field: '39' },
    dates: { label: 'Dates', fields: ['10','11'] }
  };
  const selection = { description: null, images: null, dates: null };
  const state = {
    installed: false, observer: null, epoch: 0, version: 0,
    timer: null, source: null, items: [], chosen: null, selection
  };
  window[globalName] = state;
  const $ = (s, root=document) => root.querySelector(s);
  const q = key => new URLSearchParams(location.search).get(key);
  function onPage() {
    // Les widgets 12 et 2362 sont RÉUTILISÉS entre pages : ne jamais les utiliser
    // seuls pour identifier la page. Pour 5310, la valeur pageid est déterminante.
    return q('pageid') === PAGE;
  }
  function setActive(active) {
    if (document.body.classList.contains('ab-personnes-5310') !== active)
      document.body.classList.toggle('ab-personnes-5310', active);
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
  function dateLabel(raw) {
    const val = textValue(raw).trim();
    if (!val) return '';
    // Dates Heurist parfois encodées comme « TPO=...|TAQ=... »,
    // parfois directement ISO. Ne pas supposer que tout est ISO.
    const iso = (val.match(/(?:^|\|)(?:TPO|DAT|TAQ)=([0-9]{4}(?:-[0-9]{2}){0,2})/) || [])[1]
      || (val.match(/^\d{4}(?:-\d\d){0,2}$/) ? val : '');
    if (!iso) return val;
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1)-1, d || 1));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== (m || 1)-1 || dt.getUTCDate() !== (d || 1)) return val;
    const opts = {year:'numeric', timeZone:'UTC'};
    if (m) opts.month = 'long';
    if (d) opts.day = 'numeric';
    return new Intl.DateTimeFormat('fr-FR', opts).format(dt);
  }
  function getItem(id, rs) {
    const d = rs.getRecord(id)?.d || {};
    const nom = textValue(d['1']);
    const prenom = textValue(d['18']);
    const title = [prenom, nom].filter(Boolean).join(' ').trim() || (rs.getRecord(id)?.rec_Title || 'Notice ' + id);
    const naiss = dateLabel(d['10']);
    const deces = dateLabel(d['11']);
    return {
      id: String(id), nom, prenom, title,
      naiss, deces,
      dates: [naiss, deces].filter(Boolean).join(' — '),
      description: Boolean(textValue(d['3'])),
      images: Boolean(d['39']?.length),
      datesBoth: Boolean(naiss && deces),
      datesNone: !naiss && !deces
    };
  }
  function writeCSS() {
    if ($('#' + CSS)) return;
    const style = document.createElement('style'); style.id = CSS;
    style.textContent = `
      body.ab-personnes-5310 #ab-search-v6 {display:none!important}
      body.ab-personnes-5310 #${ROOT},body.ab-personnes-5310 #${TABLE}{width:calc(100% - 40px);max-width:1440px;margin-left:auto;margin-right:auto;box-sizing:border-box;font:13px Arial,sans-serif;color:#31485b}
      body.ab-personnes-5310 #${ROOT}{margin-top:14px;margin-bottom:12px}
      body.ab-personnes-5310 #${ROOT} .ab-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
      body.ab-personnes-5310 #${ROOT} .ab-title{font-size:11px;font-weight:700;letter-spacing:.045em;color:#27638a}
      body.ab-personnes-5310 #${ROOT} .ab-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
      body.ab-personnes-5310 #${ROOT} .ab-group{min-width:0;border:1px solid #e1e7ec;background:#f8fafb;border-radius:5px;padding:12px 13px}
      body.ab-personnes-5310 #${ROOT} .ab-name{display:block;font-weight:700;margin-bottom:10px}
      body.ab-personnes-5310 #${ROOT} .ab-buttons{display:grid;grid-template-columns:1fr 1fr;gap:7px}
      body.ab-personnes-5310 #${ROOT} button{padding:9px 10px;border:1px solid #cbd7e3;border-radius:4px;background:#fff;color:#235d96;cursor:pointer;font:600 12px Arial,sans-serif}
      body.ab-personnes-5310 #${ROOT} button:hover{background:#edf5fb}
      body.ab-personnes-5310 #${ROOT} button[aria-pressed=true]{background:#3978a8;color:#fff;border-color:#3978a8}
      body.ab-personnes-5310 #${TABLE}{border-bottom:1px solid #e1e7ec;padding:7px 0 10px;margin-bottom:8px}
      body.ab-personnes-5310 #${TABLE} .ab-summary{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
      body.ab-personnes-5310 #${TABLE} .ab-count strong{font-size:23px}
      body.ab-personnes-5310 #${TABLE} .ab-subtitle{color:#64717a;font-size:11px;margin-top:3px}
      body.ab-personnes-5310 #${TABLE} .ab-actions{display:flex;align-items:center;gap:10px}
      body.ab-personnes-5310 #${TABLE} button{border:1px solid #cbd7e3;border-radius:4px;background:#fff;color:#235d96;padding:6px 9px;font:600 12px Arial,sans-serif;cursor:pointer}
      body.ab-personnes-5310 #${TABLE} button.ab-toggle{border:0}
      body.ab-personnes-5310 #${TABLE} .ab-details{margin-top:12px}
      body.ab-personnes-5310 #${TABLE} [hidden]{display:none!important}
      body.ab-personnes-5310 #${TABLE} input{box-sizing:border-box;width:100%;padding:8px 10px;border:1px solid #cbd7e3;border-radius:4px;font:13px Arial,sans-serif;margin-bottom:8px}
      body.ab-personnes-5310 #${TABLE} .ab-rows{max-height:250px;overflow:auto;border:1px solid #e1e7ec}
      body.ab-personnes-5310 #${TABLE} .ab-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px;padding:8px 12px;border-bottom:1px solid #edf1f4}
      body.ab-personnes-5310 #${TABLE} .ab-row:nth-child(even){background:#f7f9fb}
      body.ab-personnes-5310 #${TABLE} .ab-row small{color:#64717a}
      @media(max-width:700px){body.ab-personnes-5310 #${ROOT} .ab-grid{grid-template-columns:1fr}body.ab-personnes-5310 #${TABLE} .ab-row{grid-template-columns:1fr}}
      body.ab-personnes-5310 #cms-widget-12,body.ab-personnes-5310 #cms-widget-2362{height:max(700px,80vh)!important;min-height:max(700px,80vh)!important;max-height:none!important}
    `;
    document.head.appendChild(style);
  }
  function buildControls() {
    const index = $('#cms-widget-12');
    const parent = $('#cms-content-2813') || $('#ab-search-v6')?.parentElement || index?.parentElement;
    if (!parent || !parent.isConnected) return false;
    const root = document.createElement('section'); root.id = ROOT;
    root.innerHTML = '<div class="ab-head"><div class="ab-title">TABLEAU DE BORD — PERSONNES</div><button type="button" data-action="reset">Tout réinitialiser</button></div><div class="ab-grid"></div>';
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
    panel.innerHTML = '<div class="ab-summary"><div><div class="ab-count"><strong class="ab-total">—</strong> <span class="ab-word">personnes à examiner</span></div><div class="ab-subtitle">Toutes les personnes</div></div><div class="ab-actions"><button class="ab-export" type="button">↓ Exporter Excel</button><button class="ab-toggle" type="button" aria-expanded="false">▸ Afficher le tableau</button></div></div><div class="ab-details" hidden><input class="ab-find" type="text" placeholder="Filtrer le tableau par nom ou prénom…" aria-label="Filtrer les personnes"><div class="ab-rows"></div></div>';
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
    const visible = basis.filter(i => (i.nom + ' ' + i.prenom + ' ' + i.title).toLocaleLowerCase('fr').includes(term));
    return {basis, visible};
  }
  function renderTable() {
    if (!$('#' + TABLE)) return;
    const {basis,visible} = currentItems();
    $('.ab-total', $('#' + TABLE)).textContent = String(basis.length);
    $('.ab-word', $('#' + TABLE)).textContent = basis.length === 1 ? 'personne à examiner' : 'personnes à examiner';
    const active = Object.entries(selection).filter(([,v])=>v);
    $('.ab-subtitle', $('#' + TABLE)).textContent = active.length ? active.map(([k,v]) => `${v==='sans'?'Sans':'Avec'} ${FIELDS[k].label.toLowerCase()}`).join(' · ') : 'Toutes les personnes';
    const exportBtn = $('.ab-export', $('#' + TABLE)); exportBtn.disabled = visible.length===0;
    exportBtn.title = `Exporter ${visible.length} personne(s) au format Excel TSV`;
    const fragment = document.createDocumentFragment();
    visible.forEach(i => {
      const r = document.createElement('div'); r.className='ab-row';
      const a = document.createElement('span'); a.textContent = i.title;
      const b = document.createElement('small'); b.textContent = i.dates || 'Dates non renseignées';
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
    const rows = [['Nom','Prénom','Naissance','Décès','Description','Image','ID Heurist']];
    for(const i of visible) rows.push([i.nom,i.prenom,i.naiss,i.deces,i.description?'Oui':'Non',i.images?'Oui':'Non',i.id].map(neutral));
    const content = rows.map(r=>r.join('\t')).join('\r\n')+'\r\n';
    const data = new Uint8Array(2 + content.length * 2); data[0]=255;data[1]=254;
    for(let i=0;i<content.length;i++){const n=content.charCodeAt(i);data[2+i*2]=n&255;data[3+i*2]=n>>>8;}
    const blob = new Blob([data],{type:'text/tab-separated-values;charset=utf-16le'});
    const url = URL.createObjectURL(blob);
    const a=document.createElement('a'); const now = new Date();
    a.href=url; a.download=`ArchiBarthes_controle_personnes_${now.toISOString().slice(0,10)}_${visible.length}.tsv`;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function querySelected() {
    const query = [{t:'10'}];
    for (const [key,cfg] of Object.entries(FIELDS)) {
      const v = selection[key]; if (!v) continue;
      for(const field of cfg.fields || [cfg.field]) query.push({[`f:${field}`]:v==='sans'?'NULL':''});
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
        if(!rs){console.warn('[AB personnes] Recherche Heurist indisponible');return;}
        state.chosen=new Set(rs.getIds().map(String));
        renderTable();showIndex([...state.chosen],query);
      });
      if(!ok) console.warn('[AB personnes] API de recherche indisponible');
    },150);
  }
  function load() {
    const epoch=state.epoch;
    return search([{t:'10'},{sortby:'t'}],'detail',rs=>{
      if(!onPage() || !state.installed || epoch!==state.epoch)return;
      if(!rs){console.warn('[AB personnes] Corpus indisponible');return;}
      state.source=rs;
      state.items=rs.getIds().map(id=>getItem(id,rs));
      state.items.sort((a,b)=>a.nom.localeCompare(b.nom,'fr',{sensitivity:'base'}) || a.prenom.localeCompare(b.prenom,'fr',{sensitivity:'base'}) || a.id.localeCompare(b.id,'fr',{numeric:true}));
      console.info(`[AB personnes] ${state.items.length} notices chargées (type 10)`);
      update();
    });
  }
  function init() {
    if (!onPage()) {setActive(false);return false;}
    if(state.installed && $('#'+ROOT)?.isConnected){setActive(true);return true;}
    if(state.installed)teardown();
    if(!resultWidget())return false;
    state.epoch++;state.source=null;state.items=[];state.chosen=null;
    Object.keys(selection).forEach(k=>selection[k]=null);
    writeCSS();setActive(true);
    if(!buildControls()){setActive(false);return false;}
    buildTable();state.installed=true;
    if(!load()){
      const epoch=state.epoch;let tries=0;
      const retry=setInterval(()=>{
        if(!onPage()||!state.installed||epoch!==state.epoch||load()||++tries>40)clearInterval(retry);
      },500);
    }
    console.info('[AB personnes] Tableau de bord 5310 initialisé.');
    return true;
  }
  let debounce=null;
  function sync() {
    if(!onPage()){
      if(state.installed || document.body.classList.contains('ab-personnes-5310'))teardown();
      return;
    }
    if(state.installed && $('#'+ROOT)?.isConnected){setActive(true);return;}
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
