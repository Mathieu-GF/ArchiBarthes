/* ARCHIBARTHES — ATLAS V2.9.3 / RECONNEXION CMS - ATTENTE INITIALE RETABLIE
   Ne touche PAS à abAtlasSync (V3) ni à abAtlasLecture (V2.4).
   SEARCHTREE = #hl-21 ; facettes = #hl-21_search_faceted
   Trois recherches sauvegardées à facettes construites sur LIEU : 82 / 87 / 89.
   Autocomplétion : noms de lieux du périmètre actif, API native Heurist.
   Arrêt console : window.abAtlasLocalV2?.detruire?.(); recharger rétablit le CMS.
*/
(() => {
  'use strict';
  if (window.abAtlasLocalV2?.actif) return;

  const CONFIG = {
    paris: { id: 82, titre: 'Paris', query: [{t:'12'},{'f:1072':'Paris'},{sortby:'t'}] },
    france: { id: 87, titre: 'La France', query: [{t:'12'},{'f:1072':'@--Paris'},{'f:231':'France'},{sortby:'t'}] },
    monde: { id: 89, titre: 'Le Monde', query: [{t:'12'},{'f:231':'@--France'},{sortby:'t'}] }
  };
  const state = {
    actif: true, territoire: 'paris', input: null, menu: null, nav: null,
    noms: [], cache: new Map(), version: 0, abort: null,
    detachInput: null, observer: null, raf: 0, css: null, handlers: []
  };
  window.abAtlasLocalV2 = state;
  const zone = () => document.querySelector('#hl-21_search_faceted');
  const widget = () => window.hWin?.jQuery?.('#hl-21')?.data('heuristSvs_list');
  const norm = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('fr').trim();

  // Les facettes Heurist génèrent parfois la classe ui-selectmenu-button
  // SUR LE VRAI CHAMP DE RECHERCHE (constaté sur la page 5303).
  // Le nom est la première facette de saisie du constructeur, avant catégories.
  // Ne jamais exclure un champ par cette classe CSS.
  function trouverNom() {
    const fs = zone()?.querySelector('fieldset.fieldset_search');
    if (!fs) return null;
    return fs.querySelector('.input-div input') || null;
  }
  function blocDirect(el, fs) {
    if (!el || !fs) return null;
    let cur = el;
    while (cur.parentElement && cur.parentElement !== fs) cur = cur.parentElement;
    return cur.parentElement === fs ? cur : null;
  }
  function masquerSuggestions() { if (state.menu) state.menu.style.display = 'none'; }

  function baliserFacettes() {
    const fs = zone()?.querySelector('fieldset.fieldset_search');
    const input = trouverNom();
    if (!fs || !input) return;
    const nom = blocDirect(input,fs);
    // Nettoyer uniquement nos propres marqueurs d'ancienne construction.
    for (const el of fs.children) {
      el.classList.remove('ab-atlas-facet-nom','ab-atlas-facet-choix');
      if (el === nom) el.classList.add('ab-atlas-facet-nom');
      else if (el.querySelector('select, .ui-selectmenu-button, .ui-selectmenu-text'))
        el.classList.add('ab-atlas-facet-choix');
    }
    if (input.placeholder !== 'Rechercher un lieu, une rue, un café…')
      input.placeholder = 'Rechercher un lieu, une rue, un café…';
    if (input.getAttribute('aria-label') !== 'Rechercher un lieu')
      input.setAttribute('aria-label','Rechercher un lieu');
    // Ne remplace pas les choix du select : seulement son libellé vide.
    fs.querySelectorAll('.ab-atlas-facet-choix .ui-selectmenu-text').forEach(el => {
      if (/^(?:select|sélectionner)\s*(?:\.{0,3}|…)?$/i.test(el.textContent.trim()) &&
          /cat[ée]gor/i.test(el.closest('.ab-atlas-facet-choix')?.textContent || ''))
        el.textContent = 'Toutes les catégories';
    });
    const compteur = document.querySelector('#hl-21 #archibarthes-compteur > span:last-child');
    if (compteur) {
      const texte = compteur.textContent.trim();
      const m = texte.match(/^(\d[\d\s\u00a0\u202f]*)\s+fiches?\s+trouvées?$/i);
      if (m) compteur.textContent = m[1] + (Number(m[1].replace(/\D/g,'')) === 1 ? ' lieu trouvé' : ' lieux trouvés');
    }
  }

  function installerCSS() {
    const ancien = document.getElementById('ab-atlas-v29-css');
    if (ancien) { state.css = ancien; return; }
    const css = document.createElement('style');
    css.id = 'ab-atlas-v29-css';
    css.textContent = `
      /* Réutilise l'architecture CSS validée, avec classes indépendantes des ID fv_*. */
      #hl-21_search_faceted fieldset.fieldset_search > .ab-atlas-facet-nom,
      #hl-21_search_faceted fieldset.fieldset_search > .ab-atlas-facet-choix {
        grid-column:1!important;grid-row:auto!important;position:relative!important;
        top:auto!important;left:auto!important;width:100%!important;min-width:0!important;
        max-width:none!important;margin:0!important;padding:0!important;
        border:0!important;background:transparent!important;box-shadow:none!important;
        box-sizing:border-box!important;
      }
      #hl-21_search_faceted .ab-atlas-facet-nom .input-cell,
      #hl-21_search_faceted .ab-atlas-facet-choix .input-cell,
      #hl-21_search_faceted .ab-atlas-facet-nom .input-cell > div,
      #hl-21_search_faceted .ab-atlas-facet-choix .input-cell > div {
        width:100%!important;max-width:none!important;min-width:0!important;
        padding:0!important;margin:0!important;box-sizing:border-box!important;
      }
      #hl-21_search_faceted .ab-atlas-facet-nom .input-div {
        display:inline-block!important;vertical-align:middle!important;
        width:calc(100% - 62px)!important;max-width:none!important;min-width:0!important;
        box-sizing:border-box!important;
      }
      #hl-21_search_faceted .ab-atlas-facet-nom .input-div input {
        width:100%!important;max-width:none!important;min-width:0!important;height:46px!important;
        box-sizing:border-box!important;padding:10px 14px!important;
        font:14px Arial,sans-serif!important;color:#34485a!important;
        background:#fff!important;border:1px solid #cbd7e3!important;border-radius:5px!important;
      }
      #hl-21_search_faceted .ab-atlas-facet-nom button,
      #hl-21_search_faceted .ab-atlas-facet-nom .ui-button {
        min-height:42px!important;border-radius:5px!important;
      }
      #hl-21_search_faceted .ab-atlas-facet-choix {
        width:min(100%,610px)!important;
      }
      #hl-21_search_faceted .ab-atlas-facet-choix select,
      #hl-21_search_faceted .ab-atlas-facet-choix .ui-selectmenu-button {
        display:block!important;width:100%!important;max-width:none!important;
        height:46px!important;min-height:46px!important;box-sizing:border-box!important;
        border:1px solid #cbd7e3!important;border-radius:5px!important;
        background:#fff!important;box-shadow:none!important;color:#34485a!important;
        font:14px Arial,sans-serif!important;
      }
      #hl-21_search_faceted .ab-atlas-facet-choix .ui-selectmenu-text {
        color:#34485a!important;font-size:14px!important;line-height:44px!important;
        padding-left:14px!important;text-align:left!important;
      }
      /* Menu dans les facettes, au premier plan : placement VALIDÉ dans le premier prototype. */
     /* Navigation territoriale — onglets sobres et jointifs */
#ab-atlas-territoires-v29 {
  position:relative!important;
  z-index:20!important;
  pointer-events:auto!important;
  display:flex!important;
  flex-wrap:wrap;
  gap:0;
  width:100%;
  box-sizing:border-box;
  padding:10px 12px 0;
  margin:0 0 12px;
  border-bottom:1px solid #d8d3cb;
  background:#fff;
  font-family:Arial,sans-serif;
}

#ab-atlas-territoires-v29 button {
  position:relative!important;
  z-index:21!important;
  pointer-events:auto!important;
  padding:11px 20px;
  margin:0;
  border:0;
  border-bottom:3px solid transparent;
  border-radius:0;
  background:transparent;
  color:#607080;
  cursor:pointer;
  font:600 14px Arial,sans-serif;
  transition:color .15s,background .15s;
}

#ab-atlas-territoires-v29 button:hover {
  color:#3978a8;
  background:#f0f3f5;
}

#ab-atlas-territoires-v29 button[aria-pressed="true"] {
  color:#246493;
  background:transparent;
  border-bottom:3px solid #3978a8;
}

#ab-atlas-territoires-v29 button:focus-visible {
  outline:2px solid #c88a47;
  outline-offset:-2px;
}
      /* Mise en page validée en console : ne jamais revenir à height:auto.
         Hauteur suffisante pour les quatre facettes (recherche + 3 listes). */
      #hl-20:has(#ab-atlas-territoires-v29) {
        display:grid!important;
        grid-template-rows:300px 630px!important;
        height:930px!important;
        overflow:visible!important;
      }
      #hl-21:has(#ab-atlas-territoires-v29) {
        height:300px!important;
        min-height:300px!important;
        overflow:visible!important;
      }
      #hl-20 #hl-22 {height:630px!important;min-height:0!important;}
      /* ===============================================================
         ACQUIS validé le 30/11/2026 : grille à 3 colonnes, après test
         France > Pays étrangers > Paris ; priorité sur ancien CSS Atlas.
         Les quatre enfants DOM sont : recherche libre, facette 1/2/3.
         =============================================================== */
      #hl-21 #hl-21_search_faceted fieldset.fieldset_search {
        display:grid!important;
        grid-template-columns:repeat(3,minmax(0,1fr))!important;
        gap:12px 14px!important;
        width:100%!important;
        height:auto!important;
        overflow:visible!important;
      }
      #hl-21 #hl-21_search_faceted fieldset.fieldset_search > div {
        width:100%!important;max-width:none!important;min-width:0!important;
        margin:0!important;box-sizing:border-box!important;
      }
      #hl-21 #hl-21_search_faceted fieldset.fieldset_search > div:first-child {
        grid-column:1 / -1!important;grid-row:1!important;
      }
      #hl-21 #hl-21_search_faceted fieldset.fieldset_search > div:nth-child(2) {
        grid-column:1!important;grid-row:2!important;
      }
      #hl-21 #hl-21_search_faceted fieldset.fieldset_search > div:nth-child(3) {
        grid-column:2!important;grid-row:2!important;
      }
      #hl-21 #hl-21_search_faceted fieldset.fieldset_search > div:nth-child(4) {
        grid-column:3!important;grid-row:2!important;
      }
      #hl-21 #hl-21_search_faceted fieldset.fieldset_search > div .facets,
      #hl-21 #hl-21_search_faceted fieldset.fieldset_search > div .facets > div,
      #hl-21 #hl-21_search_faceted fieldset.fieldset_search > div .ui-selectmenu-button {
        width:100%!important;max-width:none!important;min-width:0!important;
        box-sizing:border-box!important;
      }
      /* Garder le menu Heurist et non un deuxième select natif visible. */
      #hl-21 #hl-21_search_faceted fieldset.fieldset_search
      > div:has(span.ui-selectmenu-button) select {
        display:none!important;
      }
      @media(max-width:767px) {
        #ab-atlas-territoires-v29 {padding:8px 12px!important;}
        #hl-20:has(#ab-atlas-territoires-v29) {
          grid-template-rows:480px 630px!important;
          height:1110px!important;
        }
        #hl-21:has(#ab-atlas-territoires-v29) {height:480px!important;min-height:480px!important;}
        #hl-21 #hl-21_search_faceted fieldset.fieldset_search {
          grid-template-columns:minmax(0,1fr)!important;
        }
        #hl-21 #hl-21_search_faceted fieldset.fieldset_search > div:nth-child(n) {
          grid-column:1!important;grid-row:auto!important;
        }
      }
    `;
    document.head.appendChild(css);state.css=css;
  }

  function marquerActif() {
    state.nav?.querySelectorAll('button').forEach(btn => {
      btn.setAttribute('aria-pressed',String(btn.dataset.territoire === state.territoire));
    });
  }
  function installerMenu() {
    const fac = zone();
    if (!fac) return;
    if (!state.nav) {
      const nav = document.createElement('nav');
      nav.id='ab-atlas-territoires-v29';
      nav.setAttribute('aria-label','Territoires de l’Atlas');
      for (const [cle,conf] of Object.entries(CONFIG)) {
        const btn=document.createElement('button');
        btn.type='button';btn.dataset.territoire=cle;btn.textContent=conf.titre;
        nav.appendChild(btn);
      }
      // Un seul écouteur sur le nav, conservé lors des déplacements de Heurist.
      nav.addEventListener('click',e => {
        const btn=e.target.closest('button[data-territoire]');
        if (!btn || !nav.contains(btn)) return;
        e.preventDefault();e.stopPropagation();
        changerTerritoire(btn.dataset.territoire);
      });
      state.nav=nav;
    }
    if (state.nav.parentElement !== fac) fac.prepend(state.nav);
    marquerActif();
  }

  function changerTerritoire(cle) {
    const conf=CONFIG[cle];const w=widget();
    if (!conf || !w?.doSearchByID) {
      console.error('Atlas : recherche Heurist indisponible',cle);
      return false;
    }
    state.territoire=cle;
    ++state.version;state.abort?.abort();state.abort=null;
    state.noms=state.cache.get(cle)||[];
    masquerSuggestions();
    // Vider le champ natif sans déclencher de recherche parasite, puis lancer
    // la recherche à facettes qui se chargera de sa propre recherche native.
    if (state.input) state.input.value='';
    try {
      w.doSearchByID(conf.id);
      marquerActif();
      chargerCatalogue(cle);
      console.info('Atlas : recherche à facettes',conf.titre,'— svs:'+conf.id);
      return true;
    } catch(erreur) {console.error('Atlas : échec changement de territoire',erreur);return false;}
  }

  async function chargerCatalogue(cle) {
    if (state.cache.has(cle)) {
      if (state.territoire === cle) state.noms=state.cache.get(cle);
      return;
    }
    // La recherche est fondée sur le même filtre préliminaire que la facette
    // géographique, sans modifier le SEARCHTREE ni le RESULTLIST.
    const version=state.version;
    const controller=new AbortController();state.abort=controller;
    const params=new URLSearchParams({db:'GrandFichier_RB',q:JSON.stringify(CONFIG[cle].query),detail:'header'});
    try {
      const response=await fetch('/heurist/hserv/controller/record_search.php?'+params.toString(),{
        credentials:'same-origin',signal:controller.signal
      });
      if (!response.ok) throw new Error('HTTP '+response.status);
      const json=await response.json();
      if (json.status!=='ok' || !json.data?.records) throw new Error('Réponse Heurist non reconnue');
      const noms=[...new Set(Object.values(json.data.records)
        .map(r=>String(r?.[5]||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'fr'));
      // Un résultat vide est légitime (ne pas proposer les lieux de Paris à la place).
      state.cache.set(cle,noms);
      if (!state.actif || state.territoire!==cle || state.version!==version) return;
      state.noms=noms;
      if (state.input?.value?.trim().length>=2) afficherSuggestions();
      console.info('Atlas :',noms.length,'lieux dans le catalogue',CONFIG[cle].titre);
    } catch(err) {
      if (err.name!=='AbortError') console.warn('Atlas : autocomplétion indisponible pour',cle,err);
    } finally {if (state.abort===controller) state.abort=null;}
  }
  function positionnerSuggestions() {
    if (!state.input || !state.menu || state.menu.style.display==='none') return;
    const r=state.input.getBoundingClientRect();
    Object.assign(state.menu.style,{left:r.left+'px',top:(r.bottom+4)+'px',width:r.width+'px'});
  }
  function afficherSuggestions() {
    const input=state.input,menu=state.menu;
    if (!input || !menu) return;
    menu.replaceChildren();
    const recherche=norm(input.value);
    if (recherche.length<2) return masquerSuggestions();
    const noms=state.noms.filter(n=>norm(n).includes(recherche))
      .sort((a,b)=>Number(norm(b).startsWith(recherche))-Number(norm(a).startsWith(recherche))||a.localeCompare(b,'fr'))
      .slice(0,8);
    if (!noms.length) return masquerSuggestions();
    for (const nom of noms) {
      const ligne=document.createElement('div');
      ligne.textContent=nom;ligne.setAttribute('role','option');
      Object.assign(ligne.style,{padding:'10px 14px',fontSize:'14px',color:'#263443',cursor:'pointer',borderBottom:'1px solid #edf1f5'});
      ligne.addEventListener('mouseenter',()=>ligne.style.background='#edf5fb');
      ligne.addEventListener('mouseleave',()=>ligne.style.background='#fff');
      ligne.addEventListener('mousedown',e=>{
        e.preventDefault();input.value=nom;masquerSuggestions();
        input.dispatchEvent(new Event('input',{bubbles:true}));
        input.dispatchEvent(new Event('change',{bubbles:true}));
        for (const type of ['keydown','keypress','keyup'])
          input.dispatchEvent(new KeyboardEvent(type,{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true}));
        masquerSuggestions();
      });
      menu.appendChild(ligne);
    }
    menu.style.display='block';positionnerSuggestions();
  }
  function connecterInput() {
    const input=trouverNom();
    if (!input || input===state.input) return;
    state.detachInput?.();masquerSuggestions();state.input=input;
    const onInput=()=>afficherSuggestions();
    const onKey=e=>{if(e.key==='Escape'||e.key==='Enter') masquerSuggestions();};
    input.addEventListener('input',onInput);
    input.addEventListener('keydown',onKey);
    state.detachInput=()=>{
      input.removeEventListener('input',onInput);input.removeEventListener('keydown',onKey);
    };
  }

  // Placeholders visuels validés en console : ne jamais changer les valeurs natives.
  function actualiserPlaceholders() {
    const fac = zone();
    if (!fac) return;
    const libelle = titre => {
      const t = String(titre || '').toLocaleLowerCase('fr');
      if (t.includes('arrondissement')) return 'Tous les arrondissements';
      if (t.includes('catégorie') || t.includes('categorie')) return 'Toutes les catégories';
      if (t.includes('pays')) return 'Tous les pays';
      if (t.includes('ville')) return 'Toutes les villes';
      if (t.includes('nom')) return 'Tous les noms';
      return 'Tous les lieux';
    };
    fac.querySelectorAll('.fieldset_search > div:has(> .header[data-index])')
      .forEach(bloc => {
        const titre = bloc.querySelector('.header')?.textContent?.trim() || '';
        const texte = bloc.querySelector('.ui-selectmenu-text');
        if (texte && /^(select|sélectionner)\s*(\.{0,3}|…)?$/i.test(texte.textContent.trim())) {
          texte.textContent = libelle(titre);
        }
      });
  }

  function actualiser() {
    if (state.raf || !state.actif) return;
    state.raf=requestAnimationFrame(()=>{
      state.raf=0;if (!state.actif) return;
      baliserFacettes();installerMenu();connecterInput();actualiserPlaceholders();
    });
  }
  function init() {
    installerCSS();
    // Supprime uniquement les éléments des essais précédents, pas le CSS local de la page.
    ['ab-atlas-territoires','ab-atlas-territoires-test','ab-atlas-v28-css',
     'ab-atlas-test-selecteur','ab-atlas-recherche-test'].forEach(id=>document.getElementById(id)?.remove());
    const suggestions=document.createElement('div');
    suggestions.id='ab-atlas-autocomplete-v2';
    suggestions.setAttribute('role','listbox');suggestions.setAttribute('aria-label','Suggestions de lieux');
    Object.assign(suggestions.style,{position:'fixed',display:'none',zIndex:'30000',background:'#fff',
      border:'1px solid #cbd7e3',borderRadius:'5px',boxShadow:'0 8px 24px rgba(30,55,80,.14)',
      maxHeight:'300px',overflowY:'auto',boxSizing:'border-box',fontFamily:'Arial,sans-serif'});
    document.body.appendChild(suggestions);state.menu=suggestions;
    const onOut=e=>{if(e.target!==state.input&&!state.menu?.contains(e.target))masquerSuggestions();};
    const onMove=()=>positionnerSuggestions();
    document.addEventListener('mousedown',onOut);window.addEventListener('resize',onMove);
    window.addEventListener('scroll',onMove,true);
    state.handlers=[()=>document.removeEventListener('mousedown',onOut),
      ()=>window.removeEventListener('resize',onMove),()=>window.removeEventListener('scroll',onMove,true)];
    // Navigation CMS : Heurist remplace #hl-21 sans recharger ce script.
    // Observer le document persistant, mais ne travailler que si l'Atlas est présent.
    // Le même module reconnecte alors les onglets et le champ NATIF recréé.
    state.observer=new MutationObserver(mutations => {
      if (!state.actif) return;
      const current = document.querySelector('#hl-21');
      if (!current) return; // autre page du CMS : aucun effet
      const renouvellement = !state.nav?.isConnected || !state.input?.isConnected;
      const changementFacettes = mutations.some(m => {
        const cible = m.target.nodeType === 1 ? m.target : m.target.parentElement;
        return cible?.id === 'hl-21' || !!cible?.closest?.('#hl-21');
      });
      if (renouvellement || changementFacettes) actualiser();
    });
    state.observer.observe(document.body, {subtree:true,childList:true});
    actualiser();
    /* Accès direct depuis les sous-menus de l'accueil */
const params = new URLSearchParams(window.location.search);
const destination = params.get('territoire');
const territoireInitial = ['paris', 'france', 'monde'].includes(destination)
  ? destination
  : 'paris';

const tentative = () => {
  if (!state.actif) return;
  if (widget()?.doSearchByID) changerTerritoire(territoireInitial);
  else setTimeout(tentative, 350); // Conserver l'attente native initiale : widget Heurist asynchrone
};
tentative();
    state.detruire=()=>{
      state.actif=false;state.observer?.disconnect();cancelAnimationFrame(state.raf);
      state.abort?.abort();state.detachInput?.();state.handlers.forEach(fn=>fn());
      state.menu?.remove();state.nav?.remove();state.css?.remove();
      document.querySelectorAll('.ab-atlas-facet-nom,.ab-atlas-facet-choix')
        .forEach(el=>el.classList.remove('ab-atlas-facet-nom','ab-atlas-facet-choix'));
      delete window.abAtlasLocalV2;
    };
    console.info('ArchiBarthes Atlas V2.9 : navigation 82/87/89, habillage et autocomplétion prêts.');
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();

/* =====================================================
   ARCHIBARTHES — ATLAS DES LIEUX V3
   Synchronisation bidirectionnelle validée
   Index : ouverture native au premier clic
   Carte : ouverture automatique du Smarty
   ===================================================== */

(function () {
  "use strict";

  window.abAtlasSync?.stop?.();

  let index = document.getElementById("hl-23");
  if (!index) {
    console.warn("Atlas : index introuvable.");
    return;
  }

  // Réattacher la synchronisation au RESULTLIST reconstruit par le CMS.
  const selection = () =>
    index?.querySelector(".recordDiv.selected");

  const identifiant = ligne =>
    ligne?.getAttribute("recid") || null;

  let dernierId = identifiant(selection());
  let candidat = null;
  let depuis = 0;
  let suspensionIndex = 0;
  let verrou = false;
  let delaiVerrou = null;
  let intervalle = null;

  // 1. Clic dans l'index :
  // Heurist ouvre lui-même la notice.
  function clicIndex(event) {
    if (!event.isTrusted) return;
    if (!event.target.closest(".recordDiv")) return;

    suspensionIndex = Date.now() + 1500;
    candidat = null;

    setTimeout(() => {
      dernierId = identifiant(selection());
    }, 100);
  }

  index.addEventListener("click", clicIndex, true);

  // 2. Sélection depuis la carte :
  // ouverture du Smarty après stabilisation.
  intervalle = setInterval(() => {
    const courant = document.getElementById('hl-23');
    if (courant !== index) {
      index?.removeEventListener('click', clicIndex, true);
      index = courant;
      index?.addEventListener('click', clicIndex, true);
      dernierId = identifiant(selection());
      candidat = null;
      suspensionIndex = 0;
      verrou = false;
    }
    if (!index || verrou) return;

    const ligne = selection();
    const id = identifiant(ligne);

    if (!id) return;

    if (Date.now() < suspensionIndex) {
      dernierId = id;
      candidat = null;
      return;
    }

    if (id === dernierId) {
      candidat = null;
      return;
    }

    if (id !== candidat) {
      candidat = id;
      depuis = Date.now();
      return;
    }

    if (Date.now() - depuis < 400) return;

    const titre = ligne.querySelector(".recordTitle");
    if (!titre) return;

    dernierId = id;
    candidat = null;
    verrou = true;

    console.info(
      "Atlas : ouverture depuis la carte —",
      titre.textContent.trim()
    );

    titre.click();

    clearTimeout(delaiVerrou);
    delaiVerrou = setTimeout(() => {
      verrou = false;
    }, 600);

  }, 100);

  // 3. Désinstallation propre.
  function stop() {
    clearInterval(intervalle);
    clearTimeout(delaiVerrou);
    index?.removeEventListener("click", clicIndex, true);
    delete window.abAtlasSync;
    console.info("Atlas : synchronisation désactivée.");
  }

  window.abAtlasSync = { stop };

  console.info(
    "Atlas : synchronisation activée — index natif, carte synchronisée."
  );
})();
/* ========================================================================
   ARCHIBARTHES — ATLAS DES LIEUX / LECTEUR CENTRAL V2.4 COMPATIBLE V4.2–V4.4 — CMS
   À AJOUTER TOUT À LA FIN DU JS LOCAL DE LA PAGE ATLAS (5303).
   Ne remplace pas le code existant (y compris abAtlasSync V3).
   Compatible Smarty V4.2 / V4.3 / V4.4. Un seul bloc lecteur local.
   Arrêt de la seule fonction lecture : window.abAtlasLecture?.stop()
   ======================================================================== */
(function () {
  'use strict';
  // Le CMS peut exécuter le JS avant la création du RESULTLIST #hl-23.
  // Le lancement attend le chargement et l'arrivée du widget, sans intervenir
  // sur la carte, les filtres, les résultats ou la synchronisation V3.
  let attente = null;
  function demarrer() {
    if (window.abAtlasLecture) {
      clearInterval(attente);
      return;
    }
    if (!document.getElementById('hl-23')) return;
    clearInterval(attente);
    initialiserLecteur();
  }
  function initialiserLecteur() {

  'use strict';
  window.abAtlasLecture?.stop?.();

  let index = document.getElementById('hl-23');
  if (!index) return console.warn('Atlas : RESULTLIST #hl-23 introuvable.');

  document.getElementById('ab-atlas-lecture-unifiee-css')?.remove();
  const css = document.createElement('style');
  css.id = 'ab-atlas-lecture-unifiee-css';
  css.textContent = `
    #ab-atlas-lecture-voile {position:fixed;inset:0;z-index:2147483000;
      display:flex;align-items:center;justify-content:center;padding:22px;
      background:rgba(17,30,43,.55);box-sizing:border-box;}
    #ab-atlas-lecture-fenetre {width:min(810px,100%);max-height:min(88vh,900px);
      background:#faf8f4;border:1px solid #dce5ee;border-radius:9px;
      box-shadow:0 20px 65px rgba(0,0,0,.25);color:#263443;outline:none;}
    #ab-atlas-lecture-entete {z-index:2;background:#faf8f4;
      display:flex;align-items:flex-start;justify-content:space-between;gap:12px;
      padding:21px 27px 17px;border-bottom:1px solid #dce5ee;}
    #ab-atlas-lecture-entete .ab-etiquette {font:700 10px/1.4 Arial,sans-serif;
      letter-spacing:.1em;text-transform:uppercase;color:#3978a8;margin-bottom:6px;}
    #ab-atlas-lecture-titre {margin:0;font:600 23px/1.25 Georgia,serif;color:#17365d;overflow-wrap:anywhere;}
    #ab-atlas-lecture-fermer {border:1px solid #cfdae5;border-radius:50%;background:#fff;
      width:38px;height:38px;flex:0 0 38px;display:grid;place-items:center;
      color:#3978a8;font:25px/1 Arial,sans-serif;cursor:pointer;}
    #ab-atlas-lecture-fermer:hover {background:#edf5fb;}
    #ab-atlas-lecture-texte {padding:23px 32px 27px;font:17px/1.8 Georgia,'Times New Roman',serif;
      color:#263443;overflow-wrap:break-word;}
    #ab-atlas-lecture-texte p {margin:0 0 1em;}
    #ab-atlas-lecture-texte p:last-child {margin-bottom:0;}
    #ab-atlas-lecture-texte a {color:#3978a8;}
    #ab-atlas-lecture-nav {border-top:1px solid #dce5ee;padding:17px 24px 22px;
      background:#faf8f4;text-align:center;}
    #ab-atlas-lecture-lieu-label {font:700 10px/1.4 Arial,sans-serif;
      letter-spacing:.09em;text-transform:uppercase;color:#75879a;}
    #ab-atlas-lecture-lieu {font:600 14px/1.5 Arial,sans-serif;color:#17365d;
      margin:3px 0 13px;overflow-wrap:anywhere;}
    #ab-atlas-lecture-commandes {display:flex;align-items:center;justify-content:center;gap:25px;}
    #ab-atlas-lecture-commandes button {width:42px;height:42px;border:1px solid #b7cadb;
      border-radius:50%;background:#fff;color:#3978a8;cursor:pointer;
      display:grid;place-items:center;font:27px/1 Arial,sans-serif;padding:0;}
    #ab-atlas-lecture-commandes button:hover:not(:disabled) {background:#edf5fb;border-color:#3978a8;}
    #ab-atlas-lecture-commandes button:disabled {opacity:.26;cursor:default;}
    #ab-atlas-lecture-compteur {min-width:66px;font:700 15px/1.5 Arial,sans-serif;color:#17365d;}
    #ab-atlas-lecture-nav {border-top:2px solid #d7e5ed;background:linear-gradient(180deg,#f4f8fa 0%,#faf8f4 100%);}
    #ab-atlas-lecture-commandes {gap:19px;}
    #ab-atlas-lecture-commandes button:not(.ab-atlas-step) {border-width:1.5px;}
    #ab-atlas-lecture-etapes {display:flex;gap:7px;justify-content:center;align-items:center;
      margin:11px auto 0;flex-wrap:wrap;}
    #ab-atlas-lecture-etapes button.ab-atlas-step {width:9px;height:9px;min-width:9px;
      border-radius:50%;border:none;padding:0;background:#a9c9de;cursor:pointer;display:block;}
    #ab-atlas-lecture-etapes button.ab-atlas-step[aria-current="step"] {background:#c88a47;
      width:11px;height:11px;min-width:11px;box-shadow:0 0 0 3px #f5e7d7;}
    #ab-atlas-lecture-etapes button.ab-atlas-step:hover {background:#3978a8;}
    #ab-atlas-lecture-etapes button.ab-atlas-step:focus-visible {outline:2px solid #17365d;outline-offset:4px;}
    #ab-atlas-lecture-nav .ab-nav-aide {margin:7px 0 0;font:11px/1.4 Arial,sans-serif;color:#7b8997;}
    #ab-atlas-lecture-texte .ab-note-call {font-size:.8em;vertical-align:super;cursor:pointer;text-decoration:none;
      margin-left:2px;color:#3978a8;border-bottom:1px dotted #3978a8;}
    #ab-atlas-lecture-texte .ab-note-call:focus-visible {outline:2px solid #3978a8;outline-offset:2px;}
    #ab-atlas-note-tooltip {position:fixed;z-index:2147483100;width:min(340px,calc(100vw - 24px));
      max-height:260px;overflow:auto;background:#fff;border:1px solid #cbd7e3;border-radius:6px;
      padding:12px 15px;box-shadow:0 8px 25px rgba(20,35,50,.2);color:#263443;
      font:13px/1.55 Georgia,serif;pointer-events:none;box-sizing:border-box;}
    #ab-atlas-note-voile {position:fixed;inset:0;z-index:2147483200;background:rgba(14,26,40,.45);
      display:flex;align-items:center;justify-content:center;padding:15px;box-sizing:border-box;}
    #ab-atlas-note-fenetre {width:min(650px,100%);max-height:78vh;overflow:auto;border-radius:7px;
      border:1px solid #dce5ee;background:#fff;box-shadow:0 18px 65px rgba(0,0,0,.25);color:#263443;}
    #ab-atlas-note-entete {display:flex;align-items:center;justify-content:space-between;
      padding:14px 20px;border-bottom:1px solid #e4e9ef;color:#17365d;font:600 14px Arial,sans-serif;}
    #ab-atlas-note-fermer {width:34px;height:34px;border:1px solid #cbd7e3;border-radius:50%;
      background:#fff;color:#3978a8;font:23px Arial,sans-serif;cursor:pointer;}
    #ab-atlas-note-contenu {padding:20px 25px;font:16px/1.75 Georgia,serif;overflow-wrap:anywhere;}
    #ab-atlas-note-contenu p:last-child {margin-bottom:0;}
    #ab-atlas-lecture-lieu {font-size:15px;}

    /* V2.4 : en-tête et navigation fixes ; seule la transcription défile. */
    #ab-atlas-lecture-fenetre {display:flex;flex-direction:column;overflow:hidden;}
    #ab-atlas-lecture-entete {position:relative;flex:0 0 auto;}
    #ab-atlas-lecture-texte {flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;}
    #ab-atlas-lecture-nav {flex:0 0 auto;padding:12px 22px 15px;}
    #ab-atlas-lecture-lieu {margin:2px 0 8px;}
    #ab-atlas-lecture-etapes {margin:8px auto 0;}
    @media(max-width:650px) {
      #ab-atlas-lecture-voile {padding:8px;align-items:center;}
      #ab-atlas-lecture-fenetre {max-height:94vh;}
      #ab-atlas-lecture-entete {padding:14px 16px;}
      #ab-atlas-lecture-titre {font-size:19px;}
      #ab-atlas-lecture-texte {padding:18px 18px 21px;font-size:16px;}
    }
  `;
  document.head.appendChild(css);

  let iframeDoc = null;
  let cssIframe = null;
  let overlay = null;
  let previousFocus = null;
  let lastContext = '';
  let noteOverlay = null;
  let noteTooltip = null;
  let latestNoteTrigger = null;

  // V4.4 : data-ab-target ; V4.2/V4.3 : déclencheur Bootstrap.
  // Ne jamais dépendre d'un seul gabarit pour ouvrir les archives.
  function cibleFiche(button) {
    const cible = button.getAttribute('data-ab-target') ||
      button.getAttribute('data-bs-target') || '';
    return cible.startsWith('#') ? cible.slice(1) : cible;
  }
  function sourceFiches() {
    if (!iframeDoc) return [];
    const vus = new Set();
    return [...iframeDoc.querySelectorAll('[data-ab-target], [data-bs-toggle="modal"][data-bs-target]')]
      .map(button => {
        const id = cibleFiche(button);
        const modal = id ? iframeDoc.getElementById(id) : null;
        if (!modal || vus.has(id)) return null;
        vus.add(id);
        return { button, modal, id };
      }).filter(Boolean);
  }

  // Une seule fonction de dates, utilisée par le RESULTLIST et le lecteur.
  // Accepte Jan, Jan., January, March, Mar., etc., et les mois français.
  // Les titres dépourvus de date sont laissés inchangés.
  const mois = {
    jan:'janvier', january:'janvier', janv:'janvier', janvier:'janvier',
    feb:'février', february:'février', fev:'février', fév:'février', fevr:'février', févr:'février', février:'février',
    mar:'mars', march:'mars', mars:'mars',
    apr:'avril', april:'avril', avr:'avril', avril:'avril',
    may:'mai', mai:'mai',
    jun:'juin', june:'juin', juin:'juin',
    jul:'juillet', july:'juillet', juillet:'juillet',
    aug:'août', august:'août', aout:'août', août:'août',
    sep:'septembre', sept:'septembre', september:'septembre', septembre:'septembre',
    oct:'octobre', october:'octobre', octobre:'octobre',
    nov:'novembre', november:'novembre', novembre:'novembre',
    dec:'décembre', december:'décembre', déc:'décembre', décembre:'décembre'
  };
  const moisListe = Object.keys(mois).sort((a,b)=>b.length-a.length)
    .map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
  const regexDate = new RegExp('(^|[^\\p{L}\\p{N}])(\\d{1,2})(?:er)?\\s+(' + moisListe + ')\\.?\\s+(\\d{4})(?=$|[^\\p{L}\\p{N}])', 'giu');
  const regexTitre = new RegExp('^(.*?)\\s*\\((\\d{1,2})(?:er)?\\s+(' + moisListe + ')\\.?\\s+(\\d{4})\\)\\s*$', 'iu');
  function dateFR(jour, moisBrut, annee) {
    const j = Number(jour);
    return (j === 1 ? '1er' : String(j)) + ' ' +
      (mois[moisBrut.toLocaleLowerCase('fr')] || moisBrut) + ' ' + annee;
  }
  function franciserDate(texte) {
    return String(texte || '').replace(regexDate, (_tout, avant, jour, nom, annee) =>
      avant + dateFR(jour,nom,annee));
  }
  function separerTitre(texte) {
    const brut = String(texte || '').trim();
    const m = regexTitre.exec(brut);
    return m ? { titre:m[1].trim(), date:dateFR(m[2],m[3],m[4]) } :
      { titre:franciserDate(brut), date:'' };
  }
  function decorerLiens() {
    if (!iframeDoc) return;
    // V4.4 / V4.3 : composants titre et date distincts.
    iframeDoc.querySelectorAll('.ab-atlas-notice__record').forEach(button => {
      const titre = button.querySelector('.ab-atlas-notice__record-title');
      const date = button.querySelector('.ab-atlas-notice__record-date');
      if (!titre || !date) return;
      const brut = titre.dataset.abTitreSource || titre.textContent.trim();
      titre.dataset.abTitreSource = brut;
      const resultat = separerTitre(brut);
      if (titre.textContent !== resultat.titre) titre.textContent = resultat.titre;
      if (date.textContent !== resultat.date) date.textContent = resultat.date;
    });
    // Aucun changement aux titres de la colonne Heurist native.
  }

  function nomLieu() {
    const titreNotice = iframeDoc?.querySelector('.ab-atlas-notice__title')?.textContent.trim()
      || iframeDoc?.querySelector('.ab-atlas-notice h2')?.textContent.trim();
    const titreIndex = index.querySelector('.recordDiv.selected .recordTitle')?.textContent.trim();
    // Le titre documentaire de la notice prime ; la sélection dans l'index sert de repli.
    return titreNotice || titreIndex || 'Lieu sélectionné';
  }

  function fermer() {
    fermerNote();
    if (!overlay) return;
    overlay.remove();
    overlay = null;
    document.body.style.removeProperty('overflow');
    try { previousFocus?.focus?.(); } catch (_) {}
  }

  function ouvrir(indexFiche) {
    fermerNote(); // La note de la fiche précédente ne doit pas rester ouverte.
    const fiches = sourceFiches();
    if (!fiches[indexFiche]) return;
    const { modal, button } = fiches[indexFiche];
    if (!overlay) {
      previousFocus = button;
      overlay = document.createElement('div');
      overlay.id = 'ab-atlas-lecture-voile';
      overlay.innerHTML = `
        <section id="ab-atlas-lecture-fenetre" role="dialog" aria-modal="true"
                 aria-labelledby="ab-atlas-lecture-titre" tabindex="-1">
          <header id="ab-atlas-lecture-entete">
            <div><div class="ab-etiquette">ArchiBarthes · Grand Fichier</div>
              <h2 id="ab-atlas-lecture-titre"></h2></div>
            <button id="ab-atlas-lecture-fermer" type="button" aria-label="Fermer la fiche">×</button>
          </header>
          <div id="ab-atlas-lecture-texte"></div>
          <nav id="ab-atlas-lecture-nav" aria-label="Fiches associées au lieu">
            <div id="ab-atlas-lecture-lieu-label">Toutes les fiches liées au lieu</div>
            <div id="ab-atlas-lecture-lieu"></div>
            <div id="ab-atlas-lecture-commandes">
              <button type="button" id="ab-atlas-lecture-prev" aria-label="Fiche précédente">‹</button>
              <span id="ab-atlas-lecture-compteur"></span>
              <button type="button" id="ab-atlas-lecture-next" aria-label="Fiche suivante">›</button>
            </div>
            <div id="ab-atlas-lecture-etapes" aria-label="Accès direct aux fiches du lieu"></div>
          </nav>
        </section>`;
      overlay.addEventListener('click', e => { if (e.target === overlay) fermer(); });
      overlay.querySelector('#ab-atlas-lecture-fermer').addEventListener('click', fermer);
      document.body.appendChild(overlay);
      document.body.style.overflow = 'hidden';
    }

    const title = modal.querySelector('.modal-title')?.textContent.trim()
      || button.textContent.trim() || 'Fiche du Grand Fichier';
    overlay.querySelector('#ab-atlas-lecture-titre').textContent = franciserDate(title);
    const body = overlay.querySelector('#ab-atlas-lecture-texte');
    body.replaceChildren();
    const source = modal.querySelector('.modal-body');
    if (source) body.appendChild(source.cloneNode(true));
    preparerNotes(body);
    overlay.querySelector('#ab-atlas-lecture-lieu').textContent = nomLieu();
    overlay.querySelector('#ab-atlas-lecture-compteur').textContent = `${indexFiche + 1} / ${fiches.length}`;
    const previous = overlay.querySelector('#ab-atlas-lecture-prev');
    const next = overlay.querySelector('#ab-atlas-lecture-next');
    previous.disabled = indexFiche === 0;
    next.disabled = indexFiche >= fiches.length - 1;
    previous.onclick = () => ouvrir(indexFiche - 1);
    next.onclick = () => ouvrir(indexFiche + 1);
    const etapes = overlay.querySelector('#ab-atlas-lecture-etapes');
    etapes.replaceChildren();
    // Des points de navigation seulement si la liste reste lisible.
    if (fiches.length > 1 && fiches.length <= 12) {
      fiches.forEach((fiche, numero) => {
        const point = document.createElement('button');
        point.type = 'button'; point.className = 'ab-atlas-step';
        point.setAttribute('aria-label', 'Ouvrir la fiche ' + (numero + 1) + ' sur ' + fiches.length);
        if (numero === indexFiche) point.setAttribute('aria-current', 'step');
        point.title = franciserDate(fiche.modal.querySelector('.modal-title')?.textContent.trim() || 'Fiche ' + (numero + 1));
        point.onclick = () => ouvrir(numero);
        etapes.appendChild(point);
      });
    } else if (fiches.length > 12) {
      // Progression discrète pour les lieux avec de nombreuses fiches.
      // Aucun changement aux commandes précédente/suivante.
      const barre = document.createElement('div');
      barre.className = 'ab-atlas-progression';
      barre.setAttribute('role', 'progressbar');
      barre.setAttribute('aria-label', 'Progression parmi les fiches liées au lieu');
      barre.setAttribute('aria-valuemin', '1');
      barre.setAttribute('aria-valuemax', String(fiches.length));
      barre.setAttribute('aria-valuenow', String(indexFiche + 1));
      barre.style.cssText = 'width:min(190px,80%);height:5px;margin:8px auto 0;border-radius:10px;background:#dce8f0;overflow:hidden;';

      const progression = document.createElement('div');
      progression.style.cssText = 'height:100%;background:#c88a47;border-radius:10px;transition:width .2s ease;';
      progression.style.width = `${((indexFiche + 1) / fiches.length) * 100}%`;
      barre.appendChild(progression);
      etapes.appendChild(barre);
    }
    overlay.querySelector('#ab-atlas-lecture-texte').scrollTop = 0;
    overlay.querySelector('#ab-atlas-lecture-fermer').focus();
  }


  // --- NOTES DE LA TRANSCRIPTION ---
  // Même convention que dans la Visionneuse V8.8 : _ftnrefN appelle _ftnN.
  // Tout se passe dans le document parent, et non dans l'iframe étroite.
  function cacherApercu() {
    noteTooltip?.remove();
    noteTooltip = null;
  }

  function fermerNote() {
    cacherApercu();
    if (!noteOverlay) return;
    noteOverlay.remove();
    noteOverlay = null;
    latestNoteTrigger?.focus?.();
    latestNoteTrigger = null;
  }

  function afficherApercu(call) {
    cacherApercu();
    const info = call.__abAtlasNote;
    if (!info || noteOverlay) return;
    noteTooltip = document.createElement('div');
    noteTooltip.id = 'ab-atlas-note-tooltip';
    noteTooltip.innerHTML = info.html;
    document.body.appendChild(noteTooltip);
    const rect = call.getBoundingClientRect();
    const width = noteTooltip.offsetWidth;
    const height = noteTooltip.offsetHeight;
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
    const below = rect.bottom + 8;
    const top = below + height < window.innerHeight - 12
      ? below : Math.max(12, rect.top - height - 8);
    noteTooltip.style.left = left + 'px';
    noteTooltip.style.top = top + 'px';
  }

  function ouvrirNote(call) {
    const info = call.__abAtlasNote;
    if (!info) return;
    fermerNote();
    latestNoteTrigger = call;
    noteOverlay = document.createElement('div');
    noteOverlay.id = 'ab-atlas-note-voile';
    const note = document.createElement('section');
    note.id = 'ab-atlas-note-fenetre';
    note.setAttribute('role', 'dialog');
    note.setAttribute('aria-modal', 'true');
    note.setAttribute('aria-label', 'Note ' + info.numero);
    const entete = document.createElement('div');
    entete.id = 'ab-atlas-note-entete';
    const label = document.createElement('span');
    label.textContent = 'Note ' + info.numero;
    const fermerBtn = document.createElement('button');
    fermerBtn.id = 'ab-atlas-note-fermer';
    fermerBtn.type = 'button';
    fermerBtn.setAttribute('aria-label', 'Fermer la note');
    fermerBtn.textContent = '×';
    fermerBtn.addEventListener('click', fermerNote);
    entete.append(label, fermerBtn);
    const contenu = document.createElement('div');
    contenu.id = 'ab-atlas-note-contenu';
    contenu.innerHTML = info.html;
    note.append(entete, contenu);
    noteOverlay.appendChild(note);
    noteOverlay.addEventListener('click', e => {
      if (e.target === noteOverlay) fermerNote();
    });
    document.body.appendChild(noteOverlay);
    fermerBtn.focus();
  }

  function preparerNotes(body) {
    const container = body.querySelector('.ab-transcription') || body;
    const calls = [...container.querySelectorAll('a[name^="_ftnref"]')];
    const notes = new Map();
    for (const anchor of container.querySelectorAll('a[name^="_ftn"]')) {
      const name = anchor.getAttribute('name') || '';
      const match = /^_ftn(\d+)$/.exec(name);
      if (!match) continue;
      const para = anchor.closest('p');
      if (!para) continue;
      const copy = para.cloneNode(true);
      copy.querySelector('a[name="' + name + '"]')?.remove();
      notes.set(match[1], copy.innerHTML);
      para.hidden = true;
      para.style.display = 'none';
      if (para.previousElementSibling?.tagName === 'HR') {
        para.previousElementSibling.hidden = true;
      }
    }
    for (const call of calls) {
      const numero = /^_ftnref(\d+)$/.exec(call.getAttribute('name') || '')?.[1];
      if (!numero || !notes.has(numero)) continue;
      call.__abAtlasNote = { numero, html: notes.get(numero) };
      call.classList.add('ab-note-call');
      call.setAttribute('role', 'button');
      call.setAttribute('tabindex', '0');
      call.setAttribute('aria-label', 'Afficher la note ' + numero);
      call.addEventListener('mouseenter', () => afficherApercu(call));
      call.addEventListener('mouseleave', cacherApercu);
      call.addEventListener('focus', () => afficherApercu(call));
      call.addEventListener('blur', cacherApercu);
      call.addEventListener('click', e => { e.preventDefault(); ouvrirNote(call); });
      call.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault(); ouvrirNote(call);
        }
      });
    }
    console.info('Atlas : ' + calls.filter(a => a.__abAtlasNote).length + ' appel(s) de note prêt(s).');
  }

  function clickSource(event) {
    const button = event.target.closest?.('[data-ab-target], [data-bs-toggle="modal"][data-bs-target]');
    if (!button) return;
    const fiches = sourceFiches();
    const pos = fiches.findIndex(f => f.button === button);
    if (pos < 0) return;
    // Supprime la deuxième fenêtre Bootstrap dans l'iframe.
    event.preventDefault();
    event.stopImmediatePropagation();
    event.stopPropagation();
    ouvrir(pos);
  }

  function onKey(event) {
    if (!overlay) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (noteOverlay) fermerNote();
      else fermer();
    }
    // Conserver le focus dans la fenêtre pendant sa lecture.
    if (event.key === 'Tab') {
      const scope = noteOverlay || overlay;
      const buttons = [...scope.querySelectorAll('button:not(:disabled)')];
      if (!buttons.length) return;
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first.focus();
      }
    }
  }
  document.addEventListener('keydown', onKey, true);

  function bindFrame() {
    const courant = document.getElementById('hl-23');
    if (courant !== index) {
      // Même lecteur, nouveau RESULTLIST : libérer l'ancien document iframe.
      fermer();
      iframeDoc?.removeEventListener('click', clickSource, true);
      cssIframe?.remove(); cssIframe = null;
      iframeDoc = null;
      index = courant;
    }
    const iframe = index?.querySelector('iframe');
    let doc;
    try { doc = iframe?.contentDocument; } catch (_) { doc = null; }
    const context = doc?.querySelector('.ab-atlas-notice__title')?.textContent.trim() || '';
    if (doc === iframeDoc) {
      if (overlay && context !== lastContext && context) fermer();
      if (context) lastContext = context;
      if (doc) decorerLiens();
      return;
    }
    fermer();
    iframeDoc?.removeEventListener('click', clickSource, true);
    cssIframe?.remove(); cssIframe = null;
    iframeDoc = doc || null;
    lastContext = context;
    if (!iframeDoc) return;
    // Anciennes fenêtres laissées dans le Smarty historique : masquées.
    // La fenêtre centrale, elle, est créée exclusivement dans le parent.
    cssIframe = iframeDoc.createElement('style');
    cssIframe.id = 'ab-atlas-old-modal-neutralisation';
    cssIframe.textContent = '.modal, .modal-backdrop {display:none !important;visibility:hidden !important;} body.modal-open {overflow:auto !important;padding-right:0 !important;}';
    iframeDoc.head?.appendChild(cssIframe);
    iframeDoc.addEventListener('click', clickSource, true);
    decorerLiens();
  }

  const watcher = setInterval(bindFrame, 400);
  bindFrame();

  window.abAtlasLecture = {
    stop() {
      clearInterval(watcher);
      iframeDoc?.removeEventListener('click', clickSource, true);
      cssIframe?.remove();
      document.removeEventListener('keydown', onKey, true);
      css.remove(); fermer();
      delete window.abAtlasLecture;
      console.info('Atlas : lecture centrale désactivée.');
    }
  };
  console.info('Atlas : lecture centrale, lieu, navigation circulaire et notes interactives prêts.');

  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      demarrer();
      if (!window.abAtlasLecture) attente = setInterval(demarrer, 350);
    }, { once: true });
  } else {
    demarrer();
    if (!window.abAtlasLecture) attente = setInterval(demarrer, 350);
  }
})();

/* ====================================================================
   ARCHIBARTHES — ATLAS V2.9.3 — CROIX DE RECHERCHE (30/11/2026)
   Ajout autonome validé en console ; ne touche ni au moteur, ni aux facettes,
   ni à la navigation, ni à l'autocomplétion, ni au lecteur central.
   ==================================================================== */
(() => {
  'use strict';
  // En cas de réexécution : conserver un seul module de croix.
  window.abAtlasCroix?.stop?.();
  window.abAtlasCroixTest?.stop?.();

  if (!document.querySelector('#hl-21')) {
    console.warn('Atlas : SEARCHTREE introuvable ; croix non installée.');
    return;
  }
  let champActuel = null;
  let nettoyer = null;
  let programme = false;

  function connecter() {
    const champ = document.querySelector(
      '#hl-21_search_faceted .fieldset_search .input-div input'
    );
    if (champ === champActuel && champ?.parentElement
        ?.querySelector('.ab-atlas-croix')) return;

    nettoyer?.();
    nettoyer = null;
    champActuel = champ;
    if (!champ) return;

    const conteneur = champ.closest('.input-div');
    const loupe = champ.closest('.fieldset_search')
      ?.querySelector('button.smallbutton');
    if (!conteneur || !loupe) return;

    const ancienStyleConteneur = conteneur.getAttribute('style');
    const ancienStyleChamp = champ.getAttribute('style');
    conteneur.style.setProperty('position', 'relative', 'important');
    champ.style.setProperty('padding-right', '42px', 'important');

    const croix = document.createElement('button');
    croix.type = 'button';
    croix.className = 'ab-atlas-croix';
    croix.textContent = '×';
    croix.title = 'Effacer la recherche';
    croix.setAttribute('aria-label', 'Effacer la recherche');
    Object.assign(croix.style, {
      position: 'absolute', right: '9px', top: '50%',
      transform: 'translateY(-50%)', border: 'none',
      background: 'transparent', color: '#8296a8',
      fontSize: '23px', lineHeight: '1', cursor: 'pointer',
      zIndex: '5', padding: '2px 5px'
    });

    function actualiser() {
      croix.style.display = champ.value.trim() ? 'block' : 'none';
    }
    function effacer() {
      champ.value = '';
      champ.dispatchEvent(new Event('input', { bubbles: true }));
      champ.dispatchEvent(new Event('change', { bubbles: true }));
      loupe.click();
      actualiser();
      champ.focus();
    }
    croix.addEventListener('click', effacer);
    champ.addEventListener('input', actualiser);
    conteneur.appendChild(croix);
    actualiser();

    nettoyer = () => {
      champ.removeEventListener('input', actualiser);
      croix.remove();
      if (ancienStyleConteneur === null) conteneur.removeAttribute('style');
      else conteneur.setAttribute('style', ancienStyleConteneur);
      if (ancienStyleChamp === null) champ.removeAttribute('style');
      else champ.setAttribute('style', ancienStyleChamp);
    };
  }

  const observer = new MutationObserver(mutations => {
    if (programme || !document.querySelector('#hl-21')) return;
    const perdu = !champActuel?.isConnected;
    const change = mutations.some(m => {
      const cible = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      return cible?.id === 'hl-21' || !!cible?.closest?.('#hl-21');
    });
    if (!perdu && !change) return;
    programme = true;
    requestAnimationFrame(() => {
      programme = false;
      connecter();
    });
  });
  observer.observe(document.body, { childList: true, subtree: true });
  connecter();

  window.abAtlasCroix = {
    stop() {
      observer.disconnect();
      nettoyer?.();
      delete window.abAtlasCroix;
    }
  };
  console.info('Atlas : croix d’effacement persistante installée.');
})();
