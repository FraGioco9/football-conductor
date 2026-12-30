/* SEARCH-02: public identities, app navigation, media previews and per-account recent searches. */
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
  const footer = document.getElementById("app-search-footer");
  if (![trigger,dialog,input,list,status,empty,closeButton,heading,scope].every(Boolean)) return;

  const translations = {
    en: {trigger:"Search the app",placeholder:"Search pages, clubs, players and competitions…",close:"Close search",empty:"No results.",page:"Page",section:"Section",results:"results",suggestions:"suggestions",resultSingular:"result",suggestionSingular:"suggestion",division:"Division",
      groups:["Pages and sections", "Clubs", "Players", "Competitions"],club:"Club",player:"Player",cup:"Cup",loading:"Loading…",partial:"Some results are unavailable.",labels:["Dashboard", "Calendar", "Settings", "Competitions", "Match centre", "World overview", "Language", "Appearance"],
      recent:"Recent searches",quickAccess:"Quick access",clear:"Clear",removeRecent:"Remove from recent",hintMove:"Navigate",hintOpen:"Open",hintClose:"Close"},
    de: {trigger:"App durchsuchen",placeholder:"Seiten, Vereine, Spieler und Wettbewerbe suchen…",close:"Suche schließen",empty:"Keine Ergebnisse.",page:"Seite",section:"Bereich",results:"Ergebnisse",suggestions:"Vorschläge",resultSingular:"Ergebnis",suggestionSingular:"Vorschlag",division:"Liga",
      groups:["Seiten und Bereiche", "Vereine", "Spieler", "Wettbewerbe"],club:"Verein",player:"Spieler",cup:"Pokal",loading:"Wird geladen…",partial:"Einige Ergebnisse sind nicht verfügbar.",labels:["Dashboard", "Kalender", "Einstellungen", "Wettbewerbe", "Spielzentrum", "Weltübersicht", "Sprache", "Darstellung"],
      recent:"Letzte Suchen",quickAccess:"Schnellzugriff",clear:"Leeren",removeRecent:"Aus Verlauf entfernen",hintMove:"Navigieren",hintOpen:"Öffnen",hintClose:"Schließen"},
    es: {trigger:"Buscar en la app",placeholder:"Buscar páginas, clubes, jugadores y competiciones…",close:"Cerrar búsqueda",empty:"Sin resultados.",page:"Página",section:"Sección",results:"resultados",suggestions:"sugerencias",resultSingular:"resultado",suggestionSingular:"sugerencia",division:"División",
      groups:["Páginas y secciones", "Clubes", "Jugadores", "Competiciones"],club:"Club",player:"Jugador",cup:"Copa",loading:"Cargando…",partial:"Algunos resultados no están disponibles.",labels:["Panel", "Calendario", "Ajustes", "Competiciones", "Centro de partidos", "Vista general del mundo", "Idioma", "Apariencia"],
      recent:"Búsquedas recientes",quickAccess:"Acceso rápido",clear:"Borrar",removeRecent:"Quitar de recientes",hintMove:"Navegar",hintOpen:"Abrir",hintClose:"Cerrar"},
    fr: {trigger:"Rechercher dans l’app",placeholder:"Chercher des pages, clubs, joueurs et compétitions…",close:"Fermer la recherche",empty:"Aucun résultat.",page:"Page",section:"Section",results:"résultats",suggestions:"suggestions",resultSingular:"résultat",suggestionSingular:"suggestion",division:"Division",
      groups:["Pages et sections", "Clubs", "Joueurs", "Compétitions"],club:"Club",player:"Joueur",cup:"Coupe",loading:"Chargement…",partial:"Certains résultats sont indisponibles.",labels:["Tableau de bord", "Calendrier", "Paramètres", "Compétitions", "Centre des matchs", "Aperçu du monde", "Langue", "Apparence"],
      recent:"Recherches récentes",quickAccess:"Accès rapide",clear:"Effacer",removeRecent:"Retirer des récents",hintMove:"Naviguer",hintOpen:"Ouvrir",hintClose:"Fermer"},
    it: {trigger:"Cerca nell’app",placeholder:"Cerca pagine, club, giocatori e competizioni…",close:"Chiudi ricerca",empty:"Nessun risultato.",page:"Pagina",section:"Sezione",results:"risultati",suggestions:"suggerimenti",resultSingular:"risultato",suggestionSingular:"suggerimento",division:"Divisione",
      groups:["Pagine e sezioni", "Club", "Giocatori", "Competizioni"],club:"Club",player:"Giocatore",cup:"Coppa",loading:"Caricamento…",partial:"Alcuni risultati non sono disponibili.",labels:["Dashboard", "Calendario", "Impostazioni", "Competizioni", "Centro partite", "Panoramica mondiale", "Lingua", "Aspetto"],
      recent:"Ricerche recenti",quickAccess:"Accesso rapido",clear:"Svuota",removeRecent:"Rimuovi dai recenti",hintMove:"Sposta",hintOpen:"Apri",hintClose:"Chiudi"}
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
  const isLightTheme = () => document.documentElement.dataset?.theme === "light" || document.documentElement.getAttribute?.("data-theme") === "light";
  const isMac = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || "");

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
  let recentLoaded = false;
  let recentAuth = false;
  let recentCsrf = "";
  let recentItems = [];

  function entry(kind,label,href,aliases=[],detail="",meta="",mediaKey="",fallback="") {
    return {kind,label,href,names:[label,...aliases].map(fold),detail:fold(detail),meta,mediaKey,fallback};
  }
  const cups = [
    entry("cup","Sovereign Cup","/competitions/int-1/standings",["int-1"],"","","int-1","SC"),
    entry("cup","Federation Cup","/competitions/int-2/standings",["int-2"],"","","int-2","FC")
  ];

  function createSvg(pathMarkup,viewBox="0 0 24 24",size=15) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = typeof document.createElementNS === "function" ? document.createElementNS(ns,"svg") : document.createElement("svg");
    svg.setAttribute("width",String(size));
    svg.setAttribute("height",String(size));
    svg.setAttribute("viewBox",viewBox);
    svg.setAttribute("fill","none");
    svg.setAttribute("stroke","currentColor");
    svg.setAttribute("stroke-width","1.8");
    svg.setAttribute("stroke-linecap","round");
    svg.setAttribute("stroke-linejoin","round");
    svg.setAttribute("aria-hidden","true");
    if ("innerHTML" in svg) svg.innerHTML = pathMarkup;
    return svg;
  }

  function cloneShellIcon(href) {
    if (!href || typeof document.querySelector !== "function") return null;
    const clean = href.split("#")[0];
    const selector = clean === "/calendar"
      ? '#app-nav-calendar svg, a.fc-shell-link[href="/calendar"] svg'
      : 'a.fc-shell-link[href="' + clean + '"] svg';
    const source = document.querySelector(selector);
    if (!source || typeof source.cloneNode !== "function") return null;
    const clone = source.cloneNode(true);
    clone.setAttribute("width","16");
    clone.setAttribute("height","16");
    clone.setAttribute("aria-hidden","true");
    return clone;
  }

  function iconPathFor(item) {
    if (item.kind === "section") return '<path d="M9 6l6 6-6 6"/>';
    if (item.href === "/dashboard") return '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>';
    if (item.href === "/calendar") return '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>';
    if (item.href === "/competitions") return '<path d="M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4v2a4 4 0 0 0 4 4M17 6h3v2a4 4 0 0 1-4 4M12 14v4M8 21h8M9 18h6v3H9Z"/>';
    if (item.href === "/history") return '<rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v12h14V8M10 13h4"/>';
    if (item.href === "/players") return '<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>';
    if (item.href === "/clubs" || item.href.endsWith("/roster")) return '<path d="m12 2 8 4v6c0 5-3 8-8 10-5-2-8-5-8-10V6z"/>';
    if (item.href === "/transfers") return '<path d="M3 7h17l-4-4M21 17H4l4 4"/>';
    if (item.href === "/guide") return '<path d="M12 6Q7 3 3 5v14q5-2 9 1 4-3 9-1V5q-5-2-9 1Zm0 0v14"/>';
    if (item.href === "/settings") return '<path d="M9.96 4.37 L10.44 2.12 L13.56 2.12 L14.04 4.37 L15.95 5.16 L17.88 3.91 L20.09 6.12 L18.84 8.05 L19.63 9.96 L21.88 10.44 L21.88 13.56 L19.63 14.04 L18.84 15.95 L20.09 17.88 L17.88 20.09 L15.95 18.84 L14.04 19.63 L13.56 21.88 L10.44 21.88 L9.96 19.63 L8.05 18.84 L6.12 20.09 L3.91 17.88 L5.16 15.95 L4.37 14.04 L2.12 13.56 L2.12 10.44 L4.37 9.96 L5.16 8.05 L3.91 6.12 L6.12 3.91 L8.05 5.16 Z"/><circle cx="12" cy="12" r="3.2"/>';
    if (item.href === "/account" || item.href === "/account/login") return '<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="9" r="3"/><path d="M5.7 18.8a6.5 6.5 0 0 1 12.6 0"/>';
    if (item.href === "/inbox") return '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>';
    return '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M8 12h8"/>';
  }

  function initials(label) {
    const parts = String(label || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    if (parts.length === 1) return parts[0].slice(0,2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function buildMedia(item) {
    const slot = document.createElement("span");
    slot.className = "app-search-media app-search-media--" + item.kind;
    slot.setAttribute("aria-hidden","true");
    const fallbackText = item.fallback || initials(item.label);
    const makeFallback = () => {
      const span = document.createElement("span");
      span.className = "app-search-media-fallback";
      if (item.kind === "player") {
        span.append(createSvg('<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5a7 7 0 0 1 14 0"/>',"0 0 24 24",16));
      } else {
        span.textContent = fallbackText;
      }
      return span;
    };
    const mountImage = src => {
      const img = document.createElement("img");
      img.className = "app-search-media-img";
      img.alt = "";
      img.loading = "lazy";
      img.decoding = "async";
      img.src = src;
      img.addEventListener("error",() => {
        if (slot.replaceChildren) slot.replaceChildren(makeFallback());
      });
      slot.append(img);
    };
    if (item.kind === "club" && item.mediaKey) {
      const match = /^([A-Z]{2,3})-([1-9]\d*)$/.exec(item.mediaKey);
      if (match) mountImage("/assets/clubs/" + match[1] + "/" + match[2] + "/crest.svg");
      else slot.append(makeFallback());
      return slot;
    }
    if (item.kind === "player") {
      if (item.mediaKey && /^[1-9]\d*$/.test(item.mediaKey)) mountImage("/assets/players/portraits/" + item.mediaKey + ".webp");
      else slot.append(makeFallback());
      return slot;
    }
    if ((item.kind === "division" || item.kind === "cup") && item.mediaKey) {
      const suffix = isLightTheme() ? "/compact.svg" : "/compact-dark.svg";
      mountImage("/assets/competitions/" + item.mediaKey + suffix);
      return slot;
    }
    const liveIcon = item.kind === "page" ? cloneShellIcon(item.href) : null;
    slot.append(liveIcon || createSvg(iconPathFor(item)));
    return slot;
  }

  function shellLinks() {
    const out = [];
    const seen = new Set();
    for (const link of document.querySelectorAll('a.fc-shell-link[href]')) {
      const page = /^\/(players|clubs|matches|history|transfers|guide|account(?:\/login)?|inbox)$/.test(link.pathname);
      const roster = link.dataset?.shellItem === "roster" && /^\/clubs\/(it|eng|es|de|fr|pt|nl|br)\/([1-9]|[1-3]\d|40)\/roster$/.test(link.pathname);
      if ((!page && !roster) || link.closest('[hidden],[aria-disabled="true"],[aria-busy="true"]')) continue;
      if (seen.has(link.pathname)) continue;
      seen.add(link.pathname);
      const label = link.getAttribute("aria-label") || link.textContent.trim();
      if (label) out.push(entry("page",label,link.pathname));
    }
    return out;
  }

  function navigation(strings,query) {
    const pages = entries.map(([kind,id,key,href],i) => {
      // Competition detail pages reuse the directory heading ID for a single tournament.
      const node = id === "divisions-title" ? document.getElementById("app-nav-divisions") : document.getElementById(id);
      const label = node?.textContent?.trim() || strings.labels[i];
      const detail = (document.querySelector('[data-app-i18n="' + key + '"]') ||
        document.querySelector('[data-dash-text="' + key + '"]'))?.textContent || "";
      return entry(kind,label,href,[],detail);
    });
    const extra = shellLinks();
    if (!query) {
      const base = pages.filter(item => item.kind === "page");
      const preferredOrder = ["/dashboard","/competitions","/players","/clubs","/calendar","/settings"];
      const byHref = new Map([...base,...extra].map(item => [item.href,item]));
      const quick = [];
      for (const href of preferredOrder) {
        if (byHref.has(href)) quick.push(byHref.get(href));
      }
      const roster = extra.find(item => item.href.endsWith("/roster"));
      if (roster) quick.push(roster);
      return quick;
    }
    return [...pages,...extra];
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

  function trailText(item,strings,isRecent=false) {
    if (item.kind === "club") return item.meta || (isRecent ? strings.club : "");
    if (item.kind === "division") return item.meta || strings.division;
    if (item.kind === "cup") return strings.cup;
    if (item.kind === "player") return isRecent ? strings.player : "";
    return strings[item.kind] || "";
  }

  function recordSelection(item) {
    if (!recentAuth || !recentCsrf || typeof fetch !== "function") return;
    const payload = {
      href: item.href,
      kind: item.kind,
      label: item.label,
      meta: item.meta || "",
      mediaKey: item.mediaKey || ""
    };
    recentItems = [
      {...payload,usedAt:Date.now()},
      ...recentItems.filter(existing => existing.href !== item.href)
    ].slice(0,5);
    fetch("/api/account/recent-searches/record",{
      method:"POST",
      credentials:"same-origin",
      cache:"no-store",
      keepalive:true,
      headers:{"Content-Type":"application/json","X-CSRF-Token":recentCsrf},
      body:JSON.stringify(payload)
    }).catch(() => {});
  }

  async function removeRecent(payload) {
    if (!recentAuth || !recentCsrf || typeof fetch !== "function") return;
    if (payload.clearAll) recentItems = [];
    else recentItems = recentItems.filter(item => item.href !== payload.href);
    render();
    try {
      const res = await fetch("/api/account/recent-searches/remove",{
        method:"POST",
        credentials:"same-origin",
        cache:"no-store",
        headers:{"Content-Type":"application/json","X-CSRF-Token":recentCsrf},
        body:JSON.stringify(payload)
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.items)) {
          recentItems = data.items;
          if (dialog.open && !fold(input.value)) render();
        }
      }
    } catch {}
  }

  function makeResultLink(item,strings,opts={}) {
    const link = document.createElement("a");
    link.className = opts.quick ? "app-search-result app-search-quick-item" : "app-search-result";
    link.href = typeof window.fcAppHref === "function" ? window.fcAppHref(item.href) : item.href;
    link._searchItem = item;
    const media = buildMedia(item);
    const label = document.createElement("strong");
    label.className = "app-search-name";
    label.textContent = item.label;
    const trailing = opts.quick ? "" : trailText(item,strings,opts.recent);
    if (trailing) {
      const kind = document.createElement("span");
      kind.className = "app-search-kind";
      kind.textContent = trailing;
      link.append(media,label,kind);
    } else {
      link.append(media,label);
    }
    return link;
  }

  function render() {
    const query = fold(input.value);
    const strings = words();
    const focused = links().find(link=>link===document.activeElement)?.href;
    const nodes = [];
    let count = 0;

    if (!query) {
      list.classList.add("is-suggestions");
      const hasRecent = recentAuth && recentItems.length > 0;
      if (hasRecent) {
        const headerRow = document.createElement("li");
        headerRow.className = "app-search-group-row";
        const title = document.createElement("h3");
        title.className = "app-search-group app-search-kind";
        title.textContent = strings.recent;
        const clearBtn = document.createElement("button");
        clearBtn.type = "button";
        clearBtn.className = "app-search-clear-all";
        clearBtn.textContent = strings.clear;
        clearBtn.addEventListener("click",() => removeRecent({clearAll:true}));
        headerRow.append(title,clearBtn);
        nodes.push(headerRow);

        for (const item of recentItems) {
          const li = document.createElement("li");
          li.className = "app-search-recent-row";
          const link = makeResultLink(item,strings,{recent:true});
          const removeBtn = document.createElement("button");
          removeBtn.type = "button";
          removeBtn.className = "app-search-remove";
          removeBtn.setAttribute("aria-label",strings.removeRecent + ": " + item.label);
          removeBtn.append(createSvg('<path d="M6 6l12 12M18 6L6 18"/>',"0 0 24 24",14));
          removeBtn.addEventListener("click",event => {
            event.preventDefault();
            event.stopPropagation();
            removeRecent({href:item.href});
          });
          li.append(link,removeBtn);
          nodes.push(li);
          count++;
        }
      }

      const quickItems = navigation(strings,"");
      if (quickItems.length) {
        const quickHeader = document.createElement("li");
        quickHeader.className = hasRecent ? "app-search-group-sep" : "";
        const title = document.createElement("h3");
        title.className = "app-search-group app-search-kind";
        title.textContent = strings.quickAccess;
        quickHeader.append(title);
        nodes.push(quickHeader);

        const gridRow = document.createElement("li");
        gridRow.className = "app-search-quick-grid";
        for (const item of quickItems) {
          gridRow.append(makeResultLink(item,strings,{quick:true}));
          count++;
        }
        nodes.push(gridRow);
      }

      list.replaceChildren(...nodes);
      if (focused) (links().find(link=>link.href===focused) || input).focus();
      list.hidden = !count;
      empty.hidden = true;
      const noun = count === 1 ? strings.suggestionSingular : strings.suggestions;
      status.textContent = count + " " + noun;
      return;
    }

    list.classList.remove("is-suggestions");
    const rows = key => catalogues.get(key)?.items || [];
    const groups = [navigation(strings,query),rows("clubs"),rows("players"),[...rows("divisions"),...cups]];
    const ranked = groups.map((items,index)=>rank(items,query,index)).sort((a,b)=>b.score-a.score);
    let renderedGroups = 0;
    for (const group of ranked) {
      if (!group.items.length) continue;
      const groupRow = document.createElement("li");
      if (renderedGroups > 0) groupRow.className = "app-search-group-sep";
      const title = document.createElement("h3");
      title.className = "app-search-group app-search-kind";
      title.textContent = strings.groups[group.index];
      groupRow.append(title);
      nodes.push(groupRow);
      renderedGroups++;

      for (const item of group.items) {
        const li = document.createElement("li");
        li.append(makeResultLink(item,strings));
        nodes.push(li);
        count++;
      }
    }
    list.replaceChildren(...nodes);
    if (focused) (links().find(link=>link.href===focused) || input).focus();
    list.hidden = !count;
    const sources = [...catalogues.values()];
    const loading = sources.some(source=>source.loading);
    const partial = sources.some(source=>source.failed);
    empty.hidden = !!(count || loading || partial);
    const noun = count === 1 ? strings.resultSingular : strings.results;
    status.textContent = [count + " " + noun,loading ? strings.loading : partial ? strings.partial : ""].filter(Boolean).join(" · ");
  }

  function translate() {
    const strings = words();
    trigger.setAttribute("aria-label",strings.trigger);
    const triggerText = trigger.querySelector("span");
    if (triggerText) triggerText.textContent = strings.trigger;
    const kbd = trigger.querySelector(".app-search-kbd");
    if (kbd) kbd.textContent = isMac() ? "⌘K" : "Ctrl K";
    heading.textContent = strings.trigger;
    input.setAttribute("aria-label",strings.trigger);
    input.placeholder = strings.placeholder;
    closeButton.setAttribute("aria-label",strings.close);
    scope.textContent = strings.groups.join(", ");
    empty.textContent = strings.empty;
    list.setAttribute("aria-label",strings.trigger);
    if (footer) {
      footer.textContent = "↑↓ " + strings.hintMove + " · ↵ " + strings.hintOpen + " · Esc " + strings.hintClose;
    }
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
    loadRecentSearches();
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
  // Global keyboard shortcuts: Ctrl+K / Cmd+K anywhere, or "/" outside editable fields.
  if (typeof document.addEventListener === "function") {
    document.addEventListener("keydown",event => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && String(event.key).toLowerCase() === "k") {
        event.preventDefault();
        if (dialog.open) close(true);
        else open();
        return;
      }
      if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !dialog.open) {
        const target = event.target;
        const tag = target?.tagName ? String(target.tagName).toUpperCase() : "";
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target?.isContentEditable) return;
        event.preventDefault();
        open();
      }
    });
  }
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
      if (found[0]._searchItem) recordSelection(found[0]._searchItem);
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
    const link = event.target.closest("a.app-search-result");
    if (!link) return;
    if (link._searchItem) recordSelection(link._searchItem);
    finishClose();
  });
  new MutationObserver(translate).observe(document.documentElement,{attributes:true,attributeFilter:["lang","data-theme"]});
  translate();

  async function loadRecentSearches() {
    if (recentLoaded || typeof fetch !== "function") return;
    recentLoaded = true;
    try {
      const response = await fetch("/api/account/recent-searches",{credentials:"same-origin",cache:"no-store"});
      if (!response.ok) {
        recentAuth = false;
        recentCsrf = "";
        recentItems = [];
        return;
      }
      const data = await response.json();
      recentCsrf = response.headers?.get?.("X-CSRF-Token") || "";
      recentAuth = true;
      recentItems = Array.isArray(data?.items) ? data.items.slice(0,5) : [];
      if (dialog.open && !fold(input.value)) render();
    } catch {
      recentAuth = false;
    }
  }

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
        [item.id],item.countryId+" "+item.countryName,item.countryName,item.id,item.countryId));
    });
    load("clubs","/clubs/_shared/identity.json",({clubs}) => {
      if (clubs.length !== 320) throw Error("Invalid clubs");
      return clubs.map(({countryId,clubId,primaryName,compactName,fullName,abbr,city}) => {
        if (!/^(BR|DE|ENG|ES|FR|IT|NL|PT)$/.test(countryId) ||
            !Number.isInteger(clubId) || clubId<1 || clubId>40) throw Error("Invalid club");
        const meta = city ? city + " · " + countryId : countryId;
        return entry("club",primaryName,"/clubs/"+countryId.toLowerCase()+"/"+clubId+"/overview",
          [compactName,fullName,abbr],city,meta,countryId + "-" + clubId,abbr || countryId);
      });
    });
    load("players","/api/player-names",({players}) => players.map(({id,display_name,portrait_approved}) => {
      if (!Number.isSafeInteger(id) || id<1 || typeof display_name!=="string") throw Error("Invalid player");
      return entry("player",display_name,"/players/"+id,[],"","",portrait_approved ? String(id) : "");
    }));
  }
})();
