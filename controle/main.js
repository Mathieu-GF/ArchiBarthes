/* ArchiBarthes — tableau de bord, CMS 5309
 * Un seul fichier : critères documentaires + intervalles + série + tableau
 * synchronisés avec l'index et la visionneuse Heurist (sr3).
 * Le widget de recherche facettée n'est PAS nécessaire.
 * Historique des versions : commits GitHub.
 */
(() => {
  'use strict';
  // Une seule instance : son observateur pilote le démontage/remontage CMS.
  if (window.abControle5308V1?.observer) return;
  const initialPageId = new URLSearchParams(location.search).get('pageid');
  if (initialPageId && initialPageId !== '5309') return;

  const FILTERS = {
    lieux: { field: '238', type: '12', label: 'lieux' },
    personnes: { field: '16', type: '10', label: 'personnes' },
    references: { field: '1069', type: '105', label: 'références' },
    genre: { field: '1073', mode: 'field', label: 'genre' },
    theme: { field: '1074', mode: 'field', label: 'thème' }
  };
  const NAMES = { lieux: 'Lieux', personnes: 'Personnes', references: 'Références', genre: 'Genre', theme: 'Thème' };
  const selections = { lieux: null, personnes: null, references: null, genre: null, theme: null };
  const state = {
    installed: false, items: [], selections, ids: null,
    serie: 'toutes', active: null, requestVersion: 0,
    nativeIndexOriginal: null, nativeIndexCaptured: false,
    completeRecordset: null, searchTimer: null,
    nativeButtons: new Map(), observer: null, mountEpoch: 0
  };
  window.abControle5308V1 = state;
  const el = (selector, root = document) => root.querySelector(selector);

  function isDashboardPage() {
    const id = new URLSearchParams(location.search).get('pageid');
    // Priorité ABSOLUE à l'URL courante : ne jamais se fier seulement
    // à la présence d'un widget dont l'identifiant est réutilisé ailleurs.
    if (id) return id === '5309';
    return !!el('#cms-content-2813') && !!el('#cms-widget-12');
  }

  function applyPageStyles(active) {
    // Ne pas produire de mutations DOM inutiles (notre propre observer les voit).
    const body = document.body;
    if (body && body.classList.contains('ab-dashboard-5309') !== !!active) {
      body.classList.toggle('ab-dashboard-5309', !!active);
    }
    const css = el('#ab-controle-5309-css');
    if (css) {
      if (css.disabled !== !active) css.disabled = !active;
      if (css.sheet && css.sheet.disabled !== !active) css.sheet.disabled = !active;
    }
    // Ancien CSS « facettes perso » injecté par le CMS local : ses règles
    // génériques perturbent Personnes/Lieux après une navigation.
    if (!active) {
      const legacy = el('#ab-facettes-perso-final');
      if (legacy) {
        if (!legacy.disabled) legacy.disabled = true;
        if (legacy.sheet && !legacy.sheet.disabled) legacy.sheet.disabled = true;
      }
    }
  }

  function teardownPage() {
    if (state.installed) {
      state.mountEpoch++;
      state.requestVersion++;
      clearTimeout(state.searchTimer);
      state.installed = false;
      state.nativeIndexCaptured = false;
      state.nativeIndexOriginal = null;
      state.completeRecordset = null;
      state.items = [];
      state.ids = null;
      state.serie = 'toutes';
      Object.keys(selections).forEach(key => { selections[key] = null; });
    }
    // Éléments créés par ce module seulement, jamais les widgets Heurist.
    ['ab-controle-perso', 'ab-affinage', 'ab-fiches-controle']
      .forEach(id => document.getElementById(id)?.remove());
    applyPageStyles(false);
  }

  function dateFormat(iso) {
    const m = String(iso || '').match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
    if (!m) return null;
    const y = +m[1], mo = +(m[2] || 1), d = +(m[3] || 1);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    const opts = { year: 'numeric', timeZone: 'UTC' };
    if (m[2]) opts.month = 'long';
    if (m[3]) opts.day = 'numeric';
    return { text: new Intl.DateTimeFormat('fr-FR', opts).format(dt), stamp: dt.getTime() };
  }
  function decodeDate(raw) {
    const value = String(raw || '').trim();
    if (!value) return { text: 'Date non précisée', stamp: Infinity };
    const obj = {};
    for (const part of value.split('|')) {
      const p = part.indexOf('=');
      if (p > 0) obj[part.slice(0, p)] = part.slice(p + 1);
    }
    const circa = obj.CIR === '1';
    const first = obj.TPO || obj.TAQ;
    const last = obj.TAQ || obj.TPO;
    let display, sort;
    if (first) {
      const start = dateFormat(first), end = dateFormat(last);
      if (start && end && first === last) display = start.text;
      else if (start && end && first.slice(0, 7) === last.slice(0, 7) &&
        /^\d{4}-\d{2}-\d{2}$/.test(first) && /^\d{4}-\d{2}-\d{2}$/.test(last)) {
        display = dateFormat(first.slice(0, 7))?.text || first;
      } else display = `Du ${start?.text || first} au ${end?.text || last}`;
      sort = start?.stamp ?? Infinity;
    } else {
      const source = obj.DAT || value;
      const date = dateFormat(source);
      display = date?.text || source;
      sort = date?.stamp ?? Infinity;
    }
    return { text: (circa ? 'circa ' : '') + display, stamp: sort };
  }

  // Accepte année, mois/année ou jour/mois/année.
  // La borne supérieure renvoie le PREMIER instant exclu.
  function parseBoundary(text, upper = false) {
    const value = String(text || '').trim();
    if (!value) return null;
    const parts = value.split('/');
    if (parts.length > 3 || parts.some(p => !/^\d+$/.test(p))) return NaN;
    const nums = parts.map(Number);
    let year, month = 1, day = 1;
    if (nums.length === 1) [year] = nums;
    else if (nums.length === 2) [month, year] = nums;
    else [day, month, year] = nums;
    if (!Number.isInteger(year) || year < 1000 || year > 9998 ||
      !Number.isInteger(month) || month < 1 || month > 12 ||
      !Number.isInteger(day) || day < 1 || day > 31) return NaN;
    const date = Date.UTC(year, month - 1, day);
    const check = new Date(date);
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return NaN;
    if (!upper) return date;
    if (parts.length === 1) return Date.UTC(year + 1, 0, 1);
    if (parts.length === 2) return Date.UTC(year, month, 1);
    return Date.UTC(year, month - 1, day + 1);
  }

  function insertStyles() {
    if (el('#ab-controle-5309-css')) return;
    const s = document.createElement('style');
    s.id = 'ab-controle-5309-css';
    s.textContent = `
      body.ab-dashboard-5309 #ab-search-v6{display:none!important}
      #ab-controle-perso,#ab-affinage,#ab-fiches-controle{box-sizing:border-box;max-width:1440px;width:calc(100% - 40px);margin-left:auto;margin-right:auto;font:13px Arial,sans-serif;color:#31485b}
      #ab-controle-perso{margin-top:14px;margin-bottom:7px}
      #ab-controle-perso .ab-control-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
      body.ab-dashboard-5309 .ab-control-title,body.ab-dashboard-5309 .ab-section-label{font-size:11px;letter-spacing:.045em;font-weight:700;color:#27638a}
      #ab-controle-perso .ab-control-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px}
      #ab-controle-perso .ab-control-group{display:flex;align-items:center;gap:6px;min-width:0;justify-content:space-between}
      #ab-controle-perso .ab-control-name{font-weight:600;min-width:0}
      #ab-controle-perso .ab-control-actions{display:flex;gap:6px;flex-wrap:wrap}
      #ab-controle-perso button{padding:7px 9px;border:1px solid #cbd7e3;border-radius:4px;background:white;color:#235d96;cursor:pointer;font:600 12px Arial,sans-serif}
      #ab-controle-perso button:hover{background:#edf5fb}
      #ab-controle-perso button.ab-actif{background:#3978a8;color:#fff;border-color:#3978a8}
      #ab-affinage{margin-top:6px;margin-bottom:0;padding:10px 14px;background:#faf8f4;border:1px solid #e8e5e0;border-radius:4px}
      #ab-affinage .ab-affinage-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;margin-top:8px}
      #ab-affinage .ab-affinage-label{display:block;font-weight:600;margin-bottom:6px;color:#333}
      #ab-affinage .ab-field-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
      #ab-affinage input[type=text]{box-sizing:border-box;width:100%;min-width:0;border:1px solid #cfd7dc;border-radius:4px;background:#fff;padding:7px 10px;font:13px Arial,sans-serif}
      #ab-affinage input[aria-invalid=true]{border-color:#be5454;outline-color:#be5454}
      #ab-affinage .ab-affinage-footer{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:8px;flex-wrap:wrap}
      #ab-affinage .ab-serie{display:flex;align-items:center;gap:16px;flex-wrap:wrap;font-size:12px}
      #ab-affinage .ab-serie strong{color:#315d7b}
      #ab-affinage .ab-serie label{display:flex;align-items:center;gap:4px;cursor:pointer}
      #ab-affinage .ab-serie input{accent-color:#3978a8}
      #ab-affinage .ab-effacer{padding:4px 0;background:transparent;border:0;color:#3978a8;cursor:pointer;font:12px Arial,sans-serif}
      #ab-affinage .ab-validation{color:#ab3636;font-size:12px}
      #ab-fiches-controle{margin-top:0;margin-bottom:2px;padding:8px 0 7px;border-bottom:1px solid #e1e7ec}
      #ab-fiches-controle .ab-fc-entete{display:flex;align-items:center;justify-content:space-between;gap:10px}
      #ab-fiches-controle .ab-fc-summary{flex:1;min-width:0}
      #ab-fiches-controle .ab-fc-result{display:flex;align-items:baseline;gap:7px;color:#273b4b}
      #ab-fiches-controle .ab-fc-result strong{font-size:23px;font-variant-numeric:tabular-nums}
      #ab-fiches-controle .ab-fc-result span{font-size:13px}
      #ab-fiches-controle #ab-fc-mode{font-size:11px;color:#64717a;line-height:1.5;margin-top:2px}
      #ab-fiches-controle .ab-fc-actions{display:flex;align-items:center;gap:10px;flex:0 0 auto}
      #ab-fiches-controle #ab-fc-export{padding:5px 9px;border:1px solid #cbd7e3;border-radius:4px;background:#fff;color:#235d96;cursor:pointer;font:600 12px Arial,sans-serif;white-space:nowrap}
      #ab-fiches-controle #ab-fc-export:hover{background:#edf5fb}
      #ab-fiches-controle #ab-fc-export:disabled{opacity:.5;cursor:default}
      #ab-fiches-controle #ab-fc-toggle{flex:0 0 auto;padding:5px 8px;background:transparent;border:0;color:#3978a8;cursor:pointer;font:600 12px Arial,sans-serif}
      #ab-fiches-controle #ab-fc-toggle:hover{text-decoration:underline}
      #ab-fiches-controle [hidden]{display:none!important}
      #ab-fiches-controle #ab-fc-details{margin-top:10px}
      #ab-fiches-controle .ab-fc-recherche{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:10px}
      #ab-fiches-controle .ab-fc-recherche input{box-sizing:border-box;width:100%;padding:8px 10px;border:1px solid #cbd7e3;border-radius:4px;font:13px Arial,sans-serif}
      #ab-fiches-controle .ab-fc-compteur{color:#718094;font-size:11px;margin-bottom:7px}
      #ab-fiches-controle .ab-fc-liste{max-height:220px;overflow:auto;border:1px solid #e1e7ec;border-radius:4px}
      #ab-fiches-controle .ab-fc-ligne{display:grid;grid-template-columns:120px 1fr;gap:12px;padding:7px 12px;border-bottom:1px solid #edf1f4}
      #ab-fiches-controle .ab-fc-ligne:nth-child(even){background:#f7f9fb}
      @media(max-width:1150px){#ab-controle-perso .ab-control-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
      @media(max-width:700px){#ab-affinage .ab-affinage-grid{grid-template-columns:1fr;gap:12px}#ab-controle-perso .ab-control-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}#ab-fiches-controle .ab-fc-entete{flex-wrap:wrap}#ab-fiches-controle .ab-fc-recherche{grid-template-columns:1fr}}
      @media(max-width:420px){#ab-controle-perso .ab-control-grid{grid-template-columns:1fr}}
      /* Lecture confortable : laisser toute la hauteur aux widgets natifs. */
      body.ab-dashboard-5309 #cms-group-11,body.ab-dashboard-5309 #cms-widget-12,body.ab-dashboard-5309 #cms-widget-2362{height:max(700px,80vh)!important;min-height:max(700px,80vh)!important;max-height:none!important}
      @media(max-width:700px){body.ab-dashboard-5309 #cms-group-11,body.ab-dashboard-5309 #cms-widget-12,body.ab-dashboard-5309 #cms-widget-2362{height:70vh!important;min-height:450px!important;max-height:none!important}}
    `;
    document.head.appendChild(s);
  }

  function makeControls() {
    // Contrairement à l'ancienne version, NE dépend PAS du widget 10.
    const parent = el('#cms-content-2813') || el('#ab-search-v6')?.parentElement || el('#cms-widget-12')?.parentElement;
    if (!parent || !parent.isConnected) return false;
    const root = document.createElement('section');
    root.id = 'ab-controle-perso';
    root.innerHTML = '<div class="ab-control-head"><div class="ab-control-title">TABLEAU DE BORD</div><button type="button" data-action="reset">Tout réinitialiser</button></div><div class="ab-control-grid"></div>';
    const grid = el('.ab-control-grid', root);
    for (const [key, config] of Object.entries(FILTERS)) {
      const group = document.createElement('div');
      group.className = 'ab-control-group';
      const title = document.createElement('span');
      title.className = 'ab-control-name';
      title.textContent = NAMES[key];
      const actions = document.createElement('div');
      actions.className = 'ab-control-actions';
      for (const option of ['sans', 'avec']) {
        const b = document.createElement('button');
        b.type = 'button'; b.dataset.critere = key; b.dataset.valeur = option;
        b.textContent = option === 'sans' ? 'Sans' : 'Avec';
        actions.appendChild(b);
      }
      group.append(title, actions); grid.append(group);
    }
    // Insérer juste après la recherche cachée ou au début de la zone CMS.
    const oldSearch = el('#ab-search-v6');
    if (oldSearch && parent.contains(oldSearch)) oldSearch.insertAdjacentElement('afterend', root);
    else if (el('#cms-widget-12') && parent === el('#cms-widget-12').parentElement) parent.insertBefore(root, el('#cms-widget-12'));
    else parent.insertAdjacentElement('afterbegin', root);
    root.addEventListener('click', event => {
      const b = event.target.closest('button');
      if (!b || !root.contains(b)) return;
      if (b.dataset.action === 'reset') {
        for (const key of Object.keys(selections)) selections[key] = null;
        state.serie = 'toutes';
        for (const field of document.querySelectorAll('#ab-affinage input[type=text]')) field.value = '';
        const radio = el('#ab-serie-toutes'); if (radio) radio.checked = true;
        const num = el('#ab-fc-numero'); if (num) num.value = '';
        const date = el('#ab-fc-date'); if (date) date.value = '';
      } else if (b.dataset.critere && b.dataset.valeur) {
        const key = b.dataset.critere, value = b.dataset.valeur;
        selections[key] = selections[key] === value ? null : value;
      } else return;
      refresh();
    });
    return true;
  }

  function makeAffinage() {
    const root = document.createElement('section');
    root.id = 'ab-affinage';
    root.innerHTML = `
      <div class="ab-section-label">AFFINER LES RÉSULTATS</div>
      <div class="ab-affinage-grid">
        <div><label class="ab-affinage-label">Dates</label><div class="ab-field-pair">
          <input type="text" id="ab-date-de" placeholder="De : 1978" aria-label="Date de début (année, mois ou jour)" autocomplete="off">
          <input type="text" id="ab-date-a" placeholder="À : 03/1979" aria-label="Date de fin (année, mois ou jour)" autocomplete="off">
        </div></div>
        <div><label class="ab-affinage-label">Numéros</label><div class="ab-field-pair">
          <input type="text" id="ab-num-de" placeholder="Du nº" aria-label="Numéro de début" autocomplete="off">
          <input type="text" id="ab-num-a" placeholder="Au nº" aria-label="Numéro de fin" autocomplete="off">
        </div></div>
      </div>
      <div class="ab-affinage-footer">
        <div class="ab-serie" role="group" aria-label="Série de fiches">
          <strong>Série</strong>
          <label><input id="ab-serie-toutes" type="radio" name="ab-serie" value="toutes" checked> Toutes</label>
          <label><input type="radio" name="ab-serie" value="datees"> Datées</label>
          <label><input type="radio" name="ab-serie" value="nondatees"> Non datées</label>
        </div>
        <button type="button" class="ab-effacer" id="ab-affinage-reset">× Effacer les intervalles</button>
      </div>
      <div id="ab-validation" class="ab-validation" role="status" hidden></div>`;
    el('#ab-controle-perso').insertAdjacentElement('afterend', root);
    root.addEventListener('input', event => {
      if (event.target.matches('input[type=text]')) refresh();
    });
    root.addEventListener('change', event => {
      if (event.target.matches('input[name=ab-serie]')) {
        state.serie = event.target.value;
        refresh();
      }
    });
    el('#ab-affinage-reset', root).addEventListener('click', () => {
      root.querySelectorAll('input[type=text]').forEach(x => x.value = '');
      refresh();
    });
  }

  function makeTable() {
    const panel = document.createElement('section');
    panel.id = 'ab-fiches-controle';
    panel.innerHTML = `
      <div class="ab-fc-entete"><div class="ab-fc-summary">
        <div class="ab-fc-result"><strong id="ab-result-total">—</strong><span id="ab-result-word">fiches à examiner</span></div>
        <div id="ab-fc-mode">Toutes les fiches</div>
      </div><div class="ab-fc-actions"><button type="button" id="ab-fc-export" title="Exporter les fiches affichées dans la liste de contrôle">↓ Exporter Excel</button><button type="button" id="ab-fc-toggle" aria-expanded="false" aria-controls="ab-fc-details">▸ Afficher le tableau</button></div></div>
      <div id="ab-fc-details" hidden>
        <div class="ab-fc-recherche"><input id="ab-fc-numero" placeholder="Filtrer la liste par numéro…" aria-label="Filtrer le tableau par numéro"><input id="ab-fc-date" placeholder="Filtrer la liste par date…" aria-label="Filtrer le tableau par date"></div>
        <div class="ab-fc-compteur"></div><div class="ab-fc-liste"></div>
      </div>`;
    el('#ab-affinage').insertAdjacentElement('afterend', panel);
    const details = el('#ab-fc-details', panel);
    el('#ab-fc-toggle', panel).addEventListener('click', () => {
      const open = details.hidden;
      details.hidden = !open;
      const button = el('#ab-fc-toggle', panel);
      button.textContent = open ? '▾ Masquer le tableau' : '▸ Afficher le tableau';
      button.setAttribute('aria-expanded', String(open));
    });
    for (const input of panel.querySelectorAll('input')) input.addEventListener('input', renderTable);
    el('#ab-fc-export', panel).addEventListener('click', exportExcel);
  }

  function nativeIndex() {
    const jq = window.hWin?.$ || window.jQuery;
    const target = el('#cms-widget-12');
    return jq && target ? jq(target).data('heuristResultList') : null;
  }
  function captureNativeIndex() {
    if (state.nativeIndexCaptured) return true;
    const w = nativeIndex();
    const rs = w?._currentRecordset;
    // Le resultset initial (1246 fiches) doit être capturé avant tout filtrage.
    if (!rs?.getIds?.().length) return false;
    state.nativeIndexOriginal = rs;
    state.nativeIndexCaptured = true;
    return true;
  }

  function updateButtons() {
    const control = el('#ab-controle-perso');
    if (!control) return;
    for (const b of control.querySelectorAll('button[data-critere]')) {
      const active = selections[b.dataset.critere] === b.dataset.valeur;
      b.classList.toggle('ab-actif', active);
      b.setAttribute('aria-pressed', String(active));
    }
  }
  function selectedNames() {
    return Object.entries(FILTERS)
      .filter(([name]) => !!selections[name])
      .map(([name, config]) => `${selections[name] === 'sans' ? 'Sans' : 'Avec'} ${config.label}`);
  }
  function summaryText() {
    const parts = selectedNames();
    if (state.serie === 'datees') parts.push('Série datée');
    if (state.serie === 'nondatees') parts.push('Série non datée');
    const a = el('#ab-date-de')?.value.trim(), b = el('#ab-date-a')?.value.trim();
    if (a && b) parts.push(`Du ${a} au ${b}`);
    else if (a) parts.push(`À partir du ${a}`);
    else if (b) parts.push(`Jusqu’au ${b}`);
    const x = el('#ab-num-de')?.value.trim(), y = el('#ab-num-a')?.value.trim();
    if (x && y) parts.push(`Fiches nº ${x} à ${y}`);
    else if (x) parts.push(`À partir du nº ${x}`);
    else if (y) parts.push(`Jusqu’au nº ${y}`);
    return parts.length ? parts.join(' · ') : 'Toutes les fiches';
  }
  // Les lignes exportées sont EXACTEMENT celles du tableau de contrôle,
  // y compris les recherches locales par numéro et par date, même si le panneau est replié.
  function tableSelection() {
    const qn = (el('#ab-fc-numero')?.value || '').trim().toLocaleLowerCase('fr');
    const qd = (el('#ab-fc-date')?.value || '').trim().toLocaleLowerCase('fr');
    const base = state.ids === null ? state.items : state.items.filter(f => state.ids.has(f.id));
    const visible = base.filter(f => f.number.toLocaleLowerCase('fr').includes(qn) && f.date.toLocaleLowerCase('fr').includes(qd));
    return { base, visible };
  }

  function exportExcel() {
    if (!state.completeRecordset || !state.items.length || !readInterval()) {
      console.warn('[ArchiBarthes] Export indisponible : corpus non chargé ou intervalle invalide.');
      return;
    }
    const { visible } = tableSelection();
    if (!visible.length) return;

    // TSV UTF-16 little endian avec BOM : accents et séparateurs reconnus par Excel.
    // Les numéros purement numériques sont convertis en texte Excel afin de préserver
    // leurs zéros initiaux. Toutes les autres valeurs restent du texte neutre.
    const textExcel = value => {
      const s = String(value ?? '').replace(/[\t\r\n]+/g, ' ');
      // Prévenir l'exécution de formules venant des champs de la base.
      return /^[=+@\-]/.test(s) ? "'" + s : s;
    };
    const lignes = [['Numéro', 'Date', 'Série', 'ID Heurist']];
    for (const f of visible) {
      const numero = /^\d+$/.test(f.number)
        ? `="${f.number}"` : textExcel(f.number);
      const date = f.date && /^[=+@\-]/.test(f.date)
        ? textExcel(f.date) : `="${String(f.date ?? '').replace(/"/g, '""')}"`;
      lignes.push([
        numero,
        date,
        textExcel(f.undated ? 'Non datée' : 'Datée'),
        textExcel(f.id)
      ]);
    }
    const contenu = lignes.map(c => c.join('\t')).join('\r\n') + '\r\n';
    const octets = new Uint8Array(2 + contenu.length * 2);
    octets[0] = 0xff; octets[1] = 0xfe;
    for (let i = 0; i < contenu.length; i++) {
      const code = contenu.charCodeAt(i);
      octets[2 + 2 * i] = code & 255;
      octets[3 + 2 * i] = code >>> 8;
    }
    const fichier = new Blob([octets], { type: 'text/tab-separated-values;charset=utf-16le' });
    const url = URL.createObjectURL(fichier);
    const lien = document.createElement('a');
    const stamp = new Date();
    const pad = n => String(n).padStart(2, '0');
    const dateFichier = `${stamp.getFullYear()}-${pad(stamp.getMonth() + 1)}-${pad(stamp.getDate())}`;
    lien.href = url;
    lien.download = `ArchiBarthes_controle_${dateFichier}_${visible.length}_fiches.tsv`;
    document.body.appendChild(lien);
    lien.click();
    lien.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    console.info(`[ArchiBarthes] Export Excel : ${visible.length} fiches, dans l'ordre du tableau.`);
  }

  function renderTable() {
    const panel = el('#ab-fiches-controle');
    if (!panel) return;
    const { base, visible } = tableSelection();
    const count = el('.ab-fc-compteur', panel);
    if (count) count.textContent = `${visible.length} / ${base.length} fiches`;
    const exportButton = el('#ab-fc-export', panel);
    if (exportButton) {
      exportButton.disabled = !visible.length;
      exportButton.title = `Exporter ${visible.length} fiche${visible.length > 1 ? 's' : ''} au format Excel TSV`;
    }
    const fragment = document.createDocumentFragment();
    for (const f of visible) {
      const row = document.createElement('div'); row.className = 'ab-fc-ligne'; row.dataset.heuristId = f.id;
      const number = document.createElement('span'); number.textContent = f.number;
      const date = document.createElement('span'); date.textContent = f.date;
      row.append(number, date); fragment.append(row);
    }
    el('.ab-fc-liste', panel)?.replaceChildren(fragment);
    const total = el('#ab-result-total');
    if (total) total.textContent = String(base.length);
    const word = el('#ab-result-word');
    if (word) word.textContent = base.length === 1 ? 'fiche à examiner' : 'fiches à examiner';
    const caption = el('#ab-fc-mode');
    if (caption) caption.textContent = summaryText();
  }

  function readInterval() {
    const a = el('#ab-date-de')?.value || '', b = el('#ab-date-a')?.value || '';
    const from = parseBoundary(a), toExclusive = parseBoundary(b, true);
    const n1 = (el('#ab-num-de')?.value || '').trim();
    const n2 = (el('#ab-num-a')?.value || '').trim();
    const hasError = Number.isNaN(from) || Number.isNaN(toExclusive) ||
      (from !== null && toExclusive !== null && from >= toExclusive) ||
      [n1, n2].some(x => x && !/^\d+$/.test(x)) ||
      (n1 && n2 && Number(n1) > Number(n2));
    const msg = el('#ab-validation');
    if (msg) {
      msg.hidden = !hasError;
      msg.textContent = hasError ? 'Vérifie les dates ou les numéros : année, MM/AAAA ou JJ/MM/AAAA ; début inférieur à fin.' : '';
    }
    return hasError ? null : { from, toExclusive, n1, n2 };
  }

  function filterItems(idSet, interval) {
    return state.items.filter(f => {
      if (idSet && !idSet.has(f.id)) return false;
      if (state.serie === 'datees' && f.undated) return false;
      if (state.serie === 'nondatees' && !f.undated) return false;
      if (interval.from !== null || interval.toExclusive !== null) {
        if (f.undated || !Number.isFinite(f.stamp)) return false;
        if (interval.from !== null && f.stamp < interval.from) return false;
        if (interval.toExclusive !== null && f.stamp >= interval.toExclusive) return false;
      }
      const number = Number(f.number);
      if (interval.n1 && !(number >= Number(interval.n1))) return false;
      if (interval.n2 && !(number <= Number(interval.n2))) return false;
      return true;
    });
  }

  // Toujours transmettre à l'index un recordset COMPLET et ordonné selon
  // le tableau ArchiBarthes. En particulier, "Tout réinitialiser" ne doit
  // jamais réafficher le recordset natif dans son ordre initial (0922, etc.).
  // Les IDs Heurist, et non les numéros éditoriaux, identifient les fiches :
  // la série « Non datée » peut réutiliser les mêmes numéros.
  function orderedNativeRecordset(ids) {
    if (!state.completeRecordset || !state.items.length) return null;
    const raw = state.completeRecordset.getRecords();
    const wanted = new Set(ids.map(String));
    const orderedIds = [];
    const records = {};
    for (const fiche of state.items) {
      const id = String(fiche.id);
      if (wanted.has(id) && raw[id]) {
        records[id] = raw[id];
        orderedIds.push(id);
      }
    }
    return state.completeRecordset.getSubSet(records, orderedIds);
  }

  function displaySelection(filtered, unrestricted, query) {
    if (!isDashboardPage() || !state.installed) return;
    // Le tableau personnel conserve son corpus complet (1250 fiches lors des tests).
    state.ids = unrestricted ? null : new Set(filtered.map(f => f.id));
    renderTable();
    const index = nativeIndex();
    if (!index || !state.nativeIndexCaptured) {
      console.warn('[ArchiBarthes] Index natif non prêt : tableau actualisé, lecture non synchronisée.');
      return;
    }

    // Respecter le périmètre initial de l'index (1246 ou 1250 fiches),
    // mais jamais son ordre, qui peut provenir d'une sélection antérieure.
    const initialIds = state.nativeIndexOriginal.getIds().map(String);
    const desiredIds = unrestricted
      ? initialIds
      : initialIds.filter(id => state.ids.has(id));
    const ordered = orderedNativeRecordset(desiredIds);
    if (!ordered) return;
    index.updateResultSet(ordered, { q: query });
    console.info('[ArchiBarthes] Résultats :',
      unrestricted ? state.items.length : filtered.length,
      'fiches tableau ;', ordered.getIds().length, 'fiches index natif');
  }

  function refresh() {
    if (!isDashboardPage() || !state.installed) return;
    const version = ++state.requestVersion;
    clearTimeout(state.searchTimer);
    updateButtons();
    if (!state.items.length || !state.completeRecordset) return;
    const interval = readInterval();
    if (!interval) return; // une saisie incomplète ne détruit pas le résultat courant
    const active = selectedNames();
    const nonDefault = state.serie !== 'toutes';
    const hasInterval = ['ab-date-de', 'ab-date-a', 'ab-num-de', 'ab-num-a']
      .some(id => !!el('#' + id)?.value.trim());
    const unrestricted = !active.length && !nonDefault && !hasInterval;
    const q = [{ t: '102' }];
    for (const [key, cfg] of Object.entries(FILTERS)) {
      if (!selections[key]) continue;
      if (cfg.mode === 'field') {
        q.push({ [`f:${cfg.field}`]: selections[key] === 'sans' ? 'NULL' : '' });
      } else {
        q.push({ [`linked_to:${cfg.field}`]: [{ t: cfg.type }, { exists: selections[key] === 'sans' ? 'NULL' : '' }] });
      }
    }
    q.push({ sortby: 't' });

    state.searchTimer = setTimeout(() => {
      if (version !== state.requestVersion || !isDashboardPage() || !state.installed) return;
      if (!active.length) {
        displaySelection(filterItems(null, interval), unrestricted, q);
        return;
      }
      const api = window.hWin?.HAPI4?.RecordSearch;
      if (!api?.doSearchWithCallback) return console.warn('[ArchiBarthes] API Heurist indisponible');
      api.doSearchWithCallback({ q, w: 'all', detail: 'ids', limit: 10000 }, rs => {
        if (version !== state.requestVersion || !isDashboardPage() || !state.installed) return;
        if (!rs) return console.warn('[ArchiBarthes] Recherche indisponible');
        const matching = new Set(rs.getIds().map(String));
        displaySelection(filterItems(matching, interval), false, q);
      });
    }, 150);
  }

  function loadRecords() {
    if (!isDashboardPage() || !state.installed) return false;
    const epoch = state.mountEpoch;
    const api = window.hWin?.HAPI4?.RecordSearch;
    if (!api?.doSearchWithCallback) return false;
    api.doSearchWithCallback({ q: [{ t: '102' }], w: 'all', detail: 'detail', limit: 10000 }, rs => {
      if (!isDashboardPage() || !state.installed || epoch !== state.mountEpoch) return;
      if (!rs) return console.warn('[ArchiBarthes] Corpus indisponible');
      state.completeRecordset = rs;
      // Après suppression du widget à facettes, le resultset initial peut
      // ne plus être alimenté par Heurist. On l'amorce alors nous-mêmes.
      if (!state.nativeIndexCaptured) {
        const native = nativeIndex();
        if (native?.updateResultSet) {
          state.nativeIndexOriginal = rs;
          state.nativeIndexCaptured = true;
          native.updateResultSet(rs, { q: [{ t: '102' }] });
          console.info('[ArchiBarthes] Index initialisé depuis le corpus complet.');
        }
      }
      const records = rs.getIds().map(id => ({ id: String(id), d: rs.getRecord(id)?.d || {} }));
      api.doSearchWithCallback({ q: [{ t: '102' }, { 'f:1087': 'non datée' }, { sortby: 't' }], w: 'all', detail: 'ids', limit: 10000 }, non => {
        if (!isDashboardPage() || !state.installed || epoch !== state.mountEpoch) return;
        if (!non) return console.warn('[ArchiBarthes] Série « Non datée » indisponible');
        const undatedIds = new Set(non.getIds().map(String));
        state.items = records.map(r => {
          const parsed = decodeDate(r.d['9']?.[0]);
          const undated = undatedIds.has(r.id);
          return { id: r.id, number: String(r.d['1056']?.[0] || ''),
            date: undated ? 'Non datée' : parsed.text, stamp: parsed.stamp, undated };
        });
        state.items.sort((a, b) => a.undated !== b.undated ? (a.undated ? 1 : -1) :
          (a.undated ? 0 : a.stamp) - (b.undated ? 0 : b.stamp) ||
          a.number.localeCompare(b.number, 'fr', { numeric: true }));
        console.info(`[ArchiBarthes] Corpus : ${state.items.length} fiches, dont ${undatedIds.size} dans la série « Non datée »`);
        refresh();
      });
    });
    return true;
  }

  function init() {
    if (!isDashboardPage()) { applyPageStyles(false); return false; }
    if (state.installed && el('#ab-controle-perso')?.isConnected) {
      applyPageStyles(true);
      return true;
    }
    // Quand Heurist remplace le DOM : invalider l'ancienne instance et
    // toutes les réponses API asynchrones avant de reconstruire les contrôles.
    if (state.installed) teardownPage();
    if (!isDashboardPage() || !nativeIndex()) return false;
    state.mountEpoch++;
    state.nativeIndexCaptured = false;
    state.nativeIndexOriginal = null;
    state.completeRecordset = null;
    state.items = [];
    state.ids = null;
    state.serie = 'toutes';
    Object.keys(selections).forEach(key => { selections[key] = null; });
    ['ab-controle-perso', 'ab-affinage', 'ab-fiches-controle']
      .forEach(id => document.getElementById(id)?.remove());
    captureNativeIndex();
    insertStyles();
    applyPageStyles(true);
    if (!makeControls()) {
      applyPageStyles(false);
      return false;
    }
    makeAffinage();
    makeTable();
    state.installed = true;
    if (!loadRecords()) {
      let attempts = 0;
      const epoch = state.mountEpoch;
      const timer = setInterval(() => {
        if (!isDashboardPage() || !state.installed || epoch !== state.mountEpoch ||
            loadRecords() || ++attempts > 40) clearInterval(timer);
      }, 500);
    }
    console.info('[ArchiBarthes] Tableau de bord 5309 isolé et chargé.');
    return true;
  }

  // Heurist réutilise le document lors des navigations. Le module reste
  // vivant, mais il n'agit JAMAIS hors de la page 5309.
  let remountTimer = null;
  function syncPage() {
    if (!isDashboardPage()) {
      // À la première mutation hors page, le CSS et le module sont neutralisés.
      if (state.installed || document.body.classList.contains('ab-dashboard-5309')) {
        teardownPage();
      } else {
        applyPageStyles(false);
      }
      return;
    }
    // Ne jamais déclencher une nouvelle instance si les contrôles sont intacts.
    if (state.installed && el('#ab-controle-perso')?.isConnected) {
      applyPageStyles(true);
      return;
    }
    init();
  }

  state.observer = new MutationObserver(() => {
    if (remountTimer !== null) return;
    remountTimer = setTimeout(() => {
      remountTimer = null;
      syncPage();
    }, 100);
  });
  state.observer.observe(document.body, { childList: true, subtree: true });
  // Au démarrage, ne pas s'accrocher à un widget Heurist partagé.
  syncPage();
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
