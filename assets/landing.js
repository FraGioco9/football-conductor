// LAND-01–06: five languages; shared preference for future Guide and Home.
(() => {
  "use strict";
  const STORAGE_KEY = "football-conductor:language";
  const SUPPORTED = ["en","de","es","fr","it"];
  const messages = {
    en: {
      language:"Language",skipMain:"Skip to main content",brandHome:"Football Conductor home",guideNavigation:"Page navigation",guideSections:"Guide sections",summary:"Explore an alternative football world.",
      enter:"Explore the app",guide:"Guide",universe:"Football world",
      countries:"Countries",divisions:"Divisions",clubs:"Documented clubs",
      footer:"Work in progress",
      guideTitle:"Guide",
      home:"Home",
      guideDivisionsHeading:"Divisions",
      guideClubsHeading:"Clubs",
      guideDivisionsText1:"Divisions are the competitions in which clubs are organized within each country. Every country has two levels: a first division and a second division.",
      guideDivisionsText2:"Each division is designed for 16 clubs. A division describes the level of competition; it does not define a club's identity.",
      guideClubsText1:"Clubs are the football teams in Football Conductor. Each club has its own name, country and unique three-letter abbreviation.",
      guideClubsText2:"Active clubs take part in divisions. A club’s identity remains separate from the division in which it competes."
    },
    de: {
      language:"Sprache",skipMain:"Zum Hauptinhalt springen",brandHome:"Football Conductor – Startseite",guideNavigation:"Seitennavigation",guideSections:"Leitfadenabschnitte",summary:"Entdecke eine alternative Fußballwelt.",
      enter:"App entdecken",guide:"Leitfaden",universe:"Fußballwelt",
      countries:"Länder",divisions:"Ligen",clubs:"Dokumentierte Vereine",
      footer:"In Entwicklung",
      guideTitle:"Leitfaden",
      home:"Startseite",
      guideDivisionsHeading:"Ligen",
      guideClubsHeading:"Vereine",
      guideDivisionsText1:"Ligen sind die Wettbewerbe, in denen Vereine innerhalb eines Landes organisiert werden. Jedes Land hat zwei Ebenen: eine erste und eine zweite Liga.",
      guideDivisionsText2:"Jede Liga ist für 16 Vereine vorgesehen. Die Liga beschreibt die Wettbewerbsebene, nicht die Identität eines Vereins.",
      guideClubsText1:"Vereine sind die Fußballmannschaften in Football Conductor. Jeder Verein hat einen eigenen Namen, ein Land und ein eindeutiges Kürzel aus drei Buchstaben.",
      guideClubsText2:"Aktive Vereine nehmen an Ligawettbewerben teil. Die Identität eines Vereins bleibt unabhängig von der Liga, in der er spielt."
    },
    es: {
      language:"Idioma",skipMain:"Saltar al contenido principal",brandHome:"Inicio de Football Conductor",guideNavigation:"Navegación de la página",guideSections:"Secciones de la guía",summary:"Explora un universo futbolístico alternativo.",
      enter:"Explorar la aplicación",guide:"Guía",universe:"Mundo del fútbol",
      countries:"Países",divisions:"Divisiones",clubs:"Clubes documentados",
      footer:"En desarrollo",
      guideTitle:"Guía",
      home:"Inicio",
      guideDivisionsHeading:"Divisiones",
      guideClubsHeading:"Clubes",
      guideDivisionsText1:"Las divisiones son las competiciones que organizan a los clubes de cada país. Cada país tiene dos niveles: primera y segunda división.",
      guideDivisionsText2:"Cada división está pensada para 16 clubes. La división indica el nivel de competición, no la identidad del club.",
      guideClubsText1:"Los clubes son los equipos de fútbol de Football Conductor. Cada club tiene su propio nombre, país y una sigla única de tres letras.",
      guideClubsText2:"Los clubes activos participan en las divisiones. La identidad de un club es independiente de la división en la que compite."
    },
    fr: {
      language:"Langue",skipMain:"Aller au contenu principal",brandHome:"Accueil de Football Conductor",guideNavigation:"Navigation de la page",guideSections:"Sections du guide",summary:"Explorez un univers footballistique alternatif.",
      enter:"Explorer l’application",guide:"Guide",universe:"Univers du football",
      countries:"Pays",divisions:"Divisions",clubs:"Clubs répertoriés",
      footer:"En développement",
      guideTitle:"Guide",
      home:"Accueil",
      guideDivisionsHeading:"Divisions",
      guideClubsHeading:"Clubs",
      guideDivisionsText1:"Les divisions sont les compétitions qui regroupent les clubs dans chaque pays. Chaque pays comprend deux niveaux : une première et une deuxième division.",
      guideDivisionsText2:"Chaque division est prévue pour 16 clubs. Elle indique le niveau de compétition, pas l’identité d’un club.",
      guideClubsText1:"Les clubs sont les équipes de football de Football Conductor. Chaque club possède un nom, un pays et un sigle unique de trois lettres.",
      guideClubsText2:"Les clubs actifs participent aux divisions. L’identité d’un club reste indépendante de la division dans laquelle il évolue."
    },
    it: {
      language:"Lingua",skipMain:"Vai al contenuto principale",brandHome:"Home di Football Conductor",guideNavigation:"Navigazione della pagina",guideSections:"Sezioni della guida",summary:"Esplora un universo calcistico alternativo.",
      enter:"Esplora l’app",guide:"Guida",universe:"Mondo calcistico",
      countries:"Paesi",divisions:"Divisioni",clubs:"Club documentati",
      footer:"In sviluppo",
      guideTitle:"Guida",
      home:"Home",
      guideDivisionsHeading:"Divisioni",
      guideClubsHeading:"Club",
      guideDivisionsText1:"Le divisioni sono le competizioni che organizzano i club all’interno di ciascun Paese. Ogni Paese ha due livelli: una prima e una seconda divisione.",
      guideDivisionsText2:"Ogni divisione è progettata per 16 club. La divisione indica il livello della competizione, non l’identità del club.",
      guideClubsText1:"I club sono le squadre di calcio di Football Conductor. Ogni club ha un proprio nome, un Paese e una sigla univoca di tre lettere.",
      guideClubsText2:"I club attivi partecipano alle divisioni. L’identità di un club resta indipendente dalla divisione in cui compete."
    }
  };
  // Insert a keyboard-only bypass before the site/app shell without rewriting generated HTML.
  const mainContent = document.getElementById("main-content");
  if (mainContent?.focus && document.body?.insertBefore && !document.getElementById("fc-skip-link")) {
    const skip = document.createElement("a");
    skip.id = "fc-skip-link";
    skip.className = "fc-skip-link";
    skip.href = "#main-content";
    skip.dataset.i18n = "skipMain";
    skip.textContent = (messages[document.documentElement.lang] || messages.en).skipMain;
    // Keep the resting geometry identical under both old and new CSS. FE-01
    // visual parity compares HEAD scripts under two stylesheet baselines.
    if (skip.style) {
      skip.style.cssText = "position:fixed;inset-inline-start:12px;top:8px;z-index:2147482000;transform:translateY(-160%);background:var(--surface);color:var(--text);border:1px solid var(--border);border-radius:var(--fc-radius-control,10px);padding:10px 14px;text-decoration:none;font-size:14px;font-weight:700";
      skip.addEventListener("focus", () => { skip.style.transform = "none"; });
      skip.addEventListener("blur", () => { skip.style.transform = "translateY(-160%)"; });
    }
    skip.addEventListener("click", event => { event.preventDefault(); mainContent.focus(); });
    document.body.insertBefore(skip, document.body.firstChild);
  }
  const languageControl = document.getElementById("language-control");
  const trigger = document.getElementById("site-language");
  const languageValue = document.getElementById("language-value");
  const menu = document.getElementById("language-options");
  if (!languageControl || !trigger || !languageValue || !menu) return;
  const options = [...document.querySelectorAll("[data-language]")];
  const labels = [...document.querySelectorAll("[data-i18n]")];
  const accessible = [...document.querySelectorAll("[data-i18n-aria]")];
  const actions = [...document.querySelectorAll("[data-destination]")];
  const valid = (value) => SUPPORTED.includes(value) ? value : "en";
  function saveLanguage(value) {
    try { window.localStorage.setItem(STORAGE_KEY, value); }
    catch { /* The current language remains active. */ }
  }
  function savedLanguage() {
    const saved=window.localStorage.getItem(STORAGE_KEY);
    if(SUPPORTED.includes(saved))return saved;
    return "en";
  }
  let language = "en";
  let activeIndex = 0;
  function translate(value, persist = false) {
    language = valid(value);
    const copy = messages[language];
    document.documentElement.lang = language;
    languageValue.textContent = options.find(option => option.dataset.language === language).textContent;
    for (const option of options) {
      option.setAttribute("aria-selected", String(option.dataset.language === language));
    }
    for (const node of labels) {
      const key = node.dataset.i18n;
      if (Object.hasOwn(copy, key)) node.textContent = copy[key];
    }
    for (const node of accessible) {
      const key = node.dataset.i18nAria;
      if (Object.hasOwn(copy, key)) node.setAttribute("aria-label", copy[key]);
    }
    if (labels.some(node => node.dataset.i18n === "guideTitle")) document.title = copy.guideTitle + " — Football Conductor";
    if (persist) {
      saveLanguage(language);
    }
    // localStorage is origin-scoped: carry the supported language to trusted app links.
    for(const link of typeof URL==='function'&&window.location?.href?document.querySelectorAll('a[href]'):[]){
      const target=new URL(link.getAttribute('href'),window.location.href);
      const host=(window.location.hostname||'').replace(/^www\./,'');
      if(target.hostname==='app.'+host&&target.protocol===window.location.protocol){
        if(language==='en')target.searchParams.delete('lang');else target.searchParams.set('lang',language);link.href=target.href;
      }
    }
  }

  function updateActive() {
    for (const [index, option] of options.entries()) {
      option.dataset.active = String(index === activeIndex);
    }
    trigger.setAttribute("aria-activedescendant", options[activeIndex].id);
  }

  function openMenu() {
    activeIndex = SUPPORTED.indexOf(language);
    menu.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    updateActive();
  }

  function closeMenu(restoreFocus = false) {
    menu.hidden = true;
    trigger.setAttribute("aria-expanded", "false");
    trigger.removeAttribute("aria-activedescendant");
    for (const option of options) delete option.dataset.active;
    if (restoreFocus) trigger.focus();
  }

  function choose(value) {
    translate(value, true);
    closeMenu(true);
  }

  trigger.addEventListener("click", () => {
    if (menu.hidden) openMenu();
    else closeMenu();
  });
  trigger.addEventListener("keydown", (event) => {
    const key = event.key;
    if (key === "ArrowDown" || key === "ArrowUp" || key === "Home" || key === "End") {
      event.preventDefault();
      if (menu.hidden) openMenu();
      if (key === "Home") activeIndex = 0;
      else if (key === "End") activeIndex = options.length - 1;
      else activeIndex = (activeIndex + (key === "ArrowDown" ? 1 : -1) + options.length) % options.length;
      updateActive();
    } else if (key === "Enter" || key === " ") {
      event.preventDefault();
      if (menu.hidden) openMenu();
      else choose(options[activeIndex].dataset.language);
    } else if (key === "Escape" && !menu.hidden) {
      event.preventDefault();
      closeMenu(true);
    } else if (key === "Tab") {
      closeMenu();
    }
  });

  for (const option of options) {
    option.addEventListener("click", () => choose(option.dataset.language));
    // Pointer hover is visual only; selecting always requires a click or Enter.
    option.addEventListener("pointermove", () => {
      if (menu.hidden) return;
      activeIndex = SUPPORTED.indexOf(option.dataset.language);
      updateActive();
    });
  }
  document.addEventListener("pointerdown", (event) => {
    if (!menu.hidden && !languageControl.contains(event.target)) closeMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) closeMenu(true);
  });

  // Public CTA uses app.<domain>; local and unconfigured previews use canonical paths.
  const previewHost = (window.location?.hostname || "").toLowerCase();
  const preview = [...document.querySelectorAll('a.cta-primary')][0];
  if (preview && document.documentElement.dataset.fcDevAppOrigin) {
    preview.href = document.documentElement.dataset.fcDevAppOrigin + "/dashboard";
  } else if (preview && previewHost.startsWith("app.")) {
    preview.href = "/dashboard";
  } else if (preview && previewHost && !/^(?:localhost|::1)$/.test(previewHost) &&
      !/^(?:\d{1,3}\.){3}\d{1,3}$/.test(previewHost) &&
      !/\.(?:local|localhost|github\.io|workers\.dev)$/.test(previewHost)) {
    const host = previewHost.startsWith("www.") ? previewHost.slice(4) : previewHost;
    preview.href = (window.location.protocol || "https:") + "//app." + host + "/dashboard";
  }
  // The preview is a native link; only the Guide button needs scripted navigation.
  for (const button of actions) {
    if (button.dataset.destination !== "guide") continue;
    button.addEventListener("click", () => window.location.assign("/guide"));
  }
  // Highlight the Guide section selected by click or URL hash.
  const guideLinks = [...document.querySelectorAll("[data-guide-section]")];
  if (guideLinks.length) {
    const knownSections = new Set(guideLinks.map(link => link.dataset.guideSection));
    function setCurrentGuideSection(id) {
      const active = knownSections.has(id) ? id : "divisions";
      for (const link of guideLinks) {
        if (link.dataset.guideSection === active) link.setAttribute("aria-current", "location");
        else link.removeAttribute("aria-current");
      }
    }
    for (const link of guideLinks) {
      link.addEventListener("click", () => setCurrentGuideSection(link.dataset.guideSection));
    }
    window.addEventListener("hashchange", () => setCurrentGuideSection(window.location.hash.slice(1)));
    setCurrentGuideSection(window.location.hash.slice(1));
  }

  let initial = "en";
  try { initial = savedLanguage(); }
  catch { /* Private browsing may deny storage. */ }
  const carried=typeof URL==='function'&&window.location?.href?new URL(window.location.href).searchParams.get('lang'):null;
  if(SUPPORTED.includes(carried)){initial=carried;saveLanguage(initial);}
  translate(initial);
})(); 
