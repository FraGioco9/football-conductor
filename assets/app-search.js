/* SEARCH-02: public identities and app navigation. No fabricated careers, fixtures, or data. */
(() => {
  "use strict";
  const trigger = document.getElementById("app-search-trigger");
  const dialog = document.getElementById("app-search-dialog");
  const input = document.getElementById("app-search-input");
  const list = document.getElementById("app-search-results");
  const status = document.getElementById("app-search-status");
  const empty = document.getElementById("app-search-empty");
  const closeButton = document.getElementById("app-search-close");
  const heading = document.getElementById("app-search-heading");
  const scope = document.getElementById("app-search-scope");
  if (![trigger,dialog,input,list,status,empty,closeButton,heading,scope].every(Boolean)) return;

  const translations = {
    en: {trigger:"Search the app",placeholder:"Search pages, clubs, players and competitions…",close:"Close search",empty:"No results.",page:"Page",section:"Section",results:"results",suggestions:"suggestions",resultSingular:"result",suggestionSingular:"suggestion",division:"Division",
      groups:["Pages and sections", "Clubs", "Players", "Competitions"],club:"Club",player:"Player",cup:"Cup",loading:"Loading…",partial:"Some results are unavailable.",labels:["Dashboard", "Calendar", "Settings", "Competitions", "Match centre", "World overview", "Language", "Appearance"]},
    de: {trigger:"App durchsuchen",placeholder:"Seiten, Vereine, Spieler und Wettbewerbe suchen…",close:"Suche schließen",empty:"Keine Ergebnisse.",page:"Seite",section:"Bereich",results:"Ergebnisse",suggestions:"Vorschläge",resultSingular:"Ergebnis",suggestionSingular:"Vorschlag",division:"Liga",
      groups:["Seiten und Bereiche", "Vereine", "Spieler", "Wettbewerbe"],club:"Verein",player:"Spieler",cup:"Pokal",loading:"Wird geladen…",partial:"Einige Ergebnisse sind nicht verfügbar.",labels:["Dashboard", "Kalender", "Einstellungen", "Wettbewerbe", "Spielzentrum", "Weltübersicht", "Sprache", "Darstellung"]},
    es: {trigger:"Buscar en la app",placeholder:"Buscar páginas, clubes, jugadores y competiciones…",close:"Cerrar búsqueda",empty:"Sin resultados.",page:"Página",section:"Sección",results:"resultados",suggestions:"sugerencias",resultSingular:"resultado",suggestionSingular:"sugerencia",division:"División",
      groups:["Páginas y secciones", "Clubes", "Jugadores", "Competiciones"],club:"Club",player:"Jugador",cup:"Copa",loading:"Cargando…",partial:"Algunos resultados no están disponibles.",labels:["Panel", "Calendario", "Ajustes", "Competiciones", "Centro de partidos", "Vista general del mundo", "Idioma", "Apariencia"]},
    fr: {trigger:"Rechercher dans l’app",placeholder:"Chercher des pages, clubs, joueurs et compétitions…",close:"Fermer la recherche",empty:"Aucun résultat.",page:"Page",section:"Section",results:"résultats",suggestions:"suggestions",resultSingular:"résultat",suggestionSingular:"suggestion",division:"Division",
      groups:["Pages et sections", "Clubs", "Joueurs", "Compétitions"],club:"Club",player:"Joueur",cup:"Coupe",loading:"Chargement…",partial:"Certains résultats sont indisponibles.",labels:["Tableau de bord", "Calendrier", "Paramètres", "Compétitions", "Centre des matchs", "Aperçu du monde", "Langue", "Apparence"]},
    it: {trigger:"Cerca nell’app",placeholder:"Cerca pagine, club, giocatori e competizioni…",close:"Chiudi ricerca",empty:"Nessun risultato.",page:"Pagina",section:"Sezione",results:"risultati",suggestions:"suggerimenti",resultSingular:"risultato",suggestionSingular:"suggerimento",division:"Divisione",
      groups:["Pagine e sezioni", "Club", "Giocatori", "Competizioni"],club:"Club",player:"Giocatore",cup:"Coppa",loading:"Caricamento…",partial:"Alcuni risultati non sono disponibili.",labels:["Dashboard", "Calendario", "Impostazioni", "Competizioni", "Centro partite", "Panoramica mondiale", "Lingua", "Aspetto"]}
  };
  // Exact, real in-app destinations. Expand only when the underlying pages exist.
  const entries = [
    ["page","dashboard-title","world","/dashboard"],
    ["page","calendar-title","calendarStatusText","/calendar"],
    ["page","settings-title","languageHelp","/settings"],
    ["page","divisions-title","navCompetitions","/competitions"],
    ["section","dashboard-match-centre-heading","next","/dashboard#dashboard-match-centre-heading"],
    ["section","world-heading","phase","/dashboard#world-heading"],
    ["section","app-language-heading","languageHelp","/settings#app-language-heading"],
    ["section","app-theme-heading","themeHelp","/settings#app-theme-heading"]
  ];
  const fold = value => String(value).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
  const words = () => translations[document.documentElement.lang] || translations.en;
  const links = () => [...list.querySelectorAll("a.app-search-result")];
  let closingTimer = null;
  let suppressReturnFocusHighlight = false;
  // Closing on a backdrop click requires a matching pointer gesture, not only
  // a click retargeted to the dialog after an inside/outside drag.
  const backdropDragThreshold = 8;
  let backdropStart = null;
  let validBackdropClick = false;
  function resetBackdropPointer() {
    backdropStart = null;
    validBackdropClick = false;
  }

  const sourceUrl = document.currentScript?.src;
  const catalogues = new Map();
  function entry(kind,label,href,aliases=[],detail="") {
    return {kind,label,href,names:[label,...aliases].map(fold),detail:fold(detail)};
  }
  const cups = [
    entry("cup","Sovereign Cup","/competitions/int-1/standings",["int-1"]),
    entry("cup","Federation Cup","/competitions/int-2/standings",["int-2"])
  ];

  function navigation(strings,query) {
    const pages = entries.map(([kind,id,key,href],i) => {
      // Competition detail pages reuse the directory heading ID for a single tournament.
      const node = id === "divisions-title" ? document.getElementById("app-nav-divisions") : document.getElementById(id);
      const label = node?.textContent?.trim() || strings.labels[i];
      const detail = (document.querySelector('[data-app-i18n="' + key + '"]') ||
        document.querySelector('[data-dash-text="' + key + '"]'))?.textContent || "";
      return entry(kind,label,href,[],detail);
    });
    if (!query) return pages.filter(item => item.kind === "page");
    // Use the live translated shell, never index hidden or privileged menus.
    for (const link of document.querySelectorAll('a.fc-shell-link[href]')) {
      const page = /^\/(players|clubs|matches|history|transfers|guide|account(?:\/login)?|inbox)$/.test(link.pathname);
      const roster = link.dataset.shellItem === "roster" && /^\/clubs\/(it|eng|es|de|fr|pt|nl|br)\/([1-9]|[1-3]\d|40)\/roster$/.test(link.pathname);
      if ((!page && !roster) || link.closest('[hidden],[aria-disabled="true"],[aria-busy="true"]')) continue;
      const label = link.getAttribute("aria-label") || link.textContent.trim();
      if (label) pages.push(entry("page",label,link.pathname));
    }
    return pages;
  }

  // Keep the best six per group even when a short query matches thousands of players.
  function rank(items,query,index) {
    const buckets = [[],[],[],[]];
    for (const item of items) {
      let score = 0;
      for (const name of item.names) {
        score = Math.max(score,name === query ? 3 : name.startsWith(query) ? 2 : name.includes(query) ? 1 : 0);
      }
      if (!score && query && item.detail.includes(query)) score = 1;
      if (score && buckets[score].length < 6) buckets[score].push(item);
    }
    return {index,score:buckets.findLastIndex(bucket=>bucket.length),items:buckets.reverse().flat().slice(0,6)};
  }

  function render() {
    const query = fold(input.value);
    const strings = words();
    const rows = key => catalogues.get(key)?.items || [];
    const groups = [navigation(strings,query)];
    if (query) groups.push(rows("clubs"),rows("players"),[...rows("divisions"),...cups]);
    const ranked = groups.map((items,index)=>rank(items,query,index)).sort((a,b)=>b.score-a.score);
    const focused = links().find(link=>link===document.activeElement)?.href;
    const nodes = [];
    let count = 0;
    for (const group of ranked) {
      if (!group.items.length) continue;
      if (query) {
        const groupRow = document.createElement("li");
        const title = document.createElement("h3");
        title.className = "app-search-group app-search-kind";
        title.textContent = strings.groups[group.index];
        groupRow.append(title);
        nodes.push(groupRow);
      }
      for (const item of group.items) {
        const li = document.createElement("li");
        const link = document.createElement("a");
        link.className = "app-search-result";
        link.href = typeof window.fcAppHref === "function" ? window.fcAppHref(item.href) : item.href;
        const kind = document.createElement("span");
        kind.className = "app-search-kind";
        kind.textContent = strings[item.kind];
        const label = document.createElement("strong");
        label.className = "app-search-name";
        label.textContent = item.label;
        link.append(label,kind);
        li.append(link);
        nodes.push(li);
        count++;
      }
    }
    list.replaceChildren(...nodes);
    if (focused) (links().find(link=>link.href===focused) || input).focus();
    list.hidden = !count;
    const sources = [...catalogues.values()];
    const loading = query && sources.some(source=>source.loading);
    const partial = query && sources.some(source=>source.failed);
    empty.hidden = !!(count || loading || partial);
    const noun = query
      ? (count === 1 ? strings.resultSingular : strings.results)
      : (count === 1 ? strings.suggestionSingular : strings.suggestions);
    status.textContent = [count + " " + noun,loading ? strings.loading : partial ? strings.partial : ""].filter(Boolean).join(" · ");
  }

  function translate() {
    const strings = words();
    trigger.setAttribute("aria-label",strings.trigger);
    const triggerText = trigger.querySelector("span");
    if (triggerText) triggerText.textContent = strings.trigger;
    heading.textContent = strings.trigger;
    input.setAttribute("aria-label",strings.trigger);
    input.placeholder = strings.placeholder;
    closeButton.setAttribute("aria-label",strings.close);
    scope.textContent = strings.groups.join(", ");
    empty.textContent = strings.empty;
    list.setAttribute("aria-label",strings.trigger);
    if (dialog.open) render();
  }
  function open() {
    if (dialog.open || closingTimer !== null) return;
    suppressReturnFocusHighlight = false;
    trigger.classList.remove("app-search-escape-return");
    input.value = "";
    translate();
    render();
    dialog.showModal();
    loadCatalogues();
    input.focus({preventScroll:true});
  }
  function finishClose() {
    if (closingTimer !== null) clearTimeout(closingTimer);
    closingTimer = null;
    resetBackdropPointer();
    dialog.classList.remove("is-closing");
    if (dialog.open) dialog.close();
  }
  function close(fromEscape = false) {
    if (!dialog.open || closingTimer !== null) return;
    suppressReturnFocusHighlight = fromEscape;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finishClose();
      return;
    }
    dialog.classList.add("is-closing");
    closingTimer = setTimeout(finishClose,150);
  }
  trigger.addEventListener("click",open);
  trigger.addEventListener("blur",() => trigger.classList.remove("app-search-escape-return"));
  closeButton.addEventListener("click",() => close());
  // Capture Escape before the native search input can consume it to clear text.
  dialog.addEventListener("keydown",event => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    close(true);
  },true);
  dialog.addEventListener("cancel",event => { event.preventDefault(); close(true); });
  dialog.addEventListener("pointerdown",event => {
    validBackdropClick = false;
    backdropStart = event.target === dialog
      ? {pointerId:event.pointerId,x:event.clientX,y:event.clientY} : null;
  });
  dialog.addEventListener("pointermove",event => {
    if (!backdropStart || backdropStart.pointerId !== event.pointerId) return;
    if (event.target !== dialog ||
        Math.hypot(event.clientX - backdropStart.x,event.clientY - backdropStart.y) > backdropDragThreshold) {
      backdropStart = null;
    }
  });
  dialog.addEventListener("pointerup",event => {
    validBackdropClick = !!backdropStart && event.target === dialog &&
      event.pointerId === backdropStart.pointerId &&
      Math.hypot(event.clientX - backdropStart.x,event.clientY - backdropStart.y) <= backdropDragThreshold;
    backdropStart = null;
  });
  dialog.addEventListener("pointercancel",resetBackdropPointer);
  dialog.addEventListener("click",event => {
    const shouldClose = event.target === dialog && validBackdropClick;
    validBackdropClick = false;
    if (shouldClose) close();
  });
  dialog.addEventListener("close",() => {
    resetBackdropPointer();
    if (closingTimer !== null) clearTimeout(closingTimer);
    closingTimer = null;
    dialog.classList.remove("is-closing");
    if (suppressReturnFocusHighlight) trigger.classList.add("app-search-escape-return");
    else trigger.classList.remove("app-search-escape-return");
    trigger.focus({preventScroll:true});
    suppressReturnFocusHighlight = false;
  });
  input.addEventListener("input",render);
  input.addEventListener("keydown",event => {
    const found = links();
    if (!found.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      found[event.key === "ArrowDown" ? 0 : found.length - 1].focus();
    } else if (event.key === "Enter") {
      event.preventDefault();
      found[0].click();
    }
  });
  list.addEventListener("keydown",event => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const found = links();
    const current = found.indexOf(document.activeElement);
    if (current < 0) return;
    event.preventDefault();
    if (event.key === "ArrowUp" && current === 0) input.focus();
    else found[(current + (event.key === "ArrowDown" ? 1 : -1) + found.length) % found.length].focus();
  });
  list.addEventListener("click",event => {
    if (event.target.closest("a.app-search-result")) finishClose();
  });
  new MutationObserver(translate).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
  translate();
  async function load(key,url,project) {
    if (catalogues.has(key) && !catalogues.get(key).failed) return;
    catalogues.set(key,{loading:true});
    try {
      const response = await fetch(url,{credentials:"omit"});
      if (!response.ok) throw Error("Catalogue unavailable");
      catalogues.set(key,{items:project(await response.json())});
    } catch {
      catalogues.set(key,{failed:true});
    }
    if (dialog.open && fold(input.value)) render();
  }

  function loadCatalogues() {
    if (!sourceUrl || typeof fetch !== "function") return;
    load("divisions",new URL("../data/divisions.json", sourceUrl),catalogue => {
      if (!Array.isArray(catalogue) || catalogue.length !== 16) throw Error("Invalid divisions");
      const ids = new Set(), countries = new Set();
      const valid = catalogue.every(item => {
        if (!/^(IT|ENG|ES|DE|FR|PT|NL|BR)-[12]$/.test(item.id) ||
            item.id !== item.countryId + "-" + item.tier ||
            ![1,2].includes(item.tier) || item.capacity !== 16 ||
            ids.has(item.id) || typeof item.countryName !== "string" || !item.countryName ||
            Object.hasOwn(item,"clubIds")) return false;
        ids.add(item.id);
        countries.add(item.countryId);
        return true;
      });
      if (!valid || ids.size !== 16 || countries.size !== 8) throw Error("Invalid divisions");
      return catalogue.map(item=>entry("division",item.name,"/competitions/"+item.id.toLowerCase()+"/standings",
        [item.id],item.countryId+" "+item.countryName));
    });
    load("clubs","/clubs/_shared/identity.json",({clubs}) => {
      if (clubs.length !== 320) throw Error("Invalid clubs");
      return clubs.map(({countryId,clubId,primaryName,compactName,fullName,abbr,city}) => {
        if (!/^(BR|DE|ENG|ES|FR|IT|NL|PT)$/.test(countryId) ||
            !Number.isInteger(clubId) || clubId<1 || clubId>40) throw Error("Invalid club");
        return entry("club",primaryName,"/clubs/"+countryId.toLowerCase()+"/"+clubId+"/overview",
          [compactName,fullName,abbr],city);
      });
    });
    load("players","/api/player-names",({players}) => players.map(({id,display_name}) => {
      if (!Number.isSafeInteger(id) || id<1 || typeof display_name!=="string") throw Error("Invalid player");
      return entry("player",display_name,"/players/"+id);
    }));
  }
})();
