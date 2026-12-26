// UI-THEME #96 — shared, dark-default preference loaded before CSS.
(() => {
  "use strict";
  // randomUUID exists only in secure contexts. The LAN phone preview is plain
  // HTTP, where getRandomValues still supplies cryptographically secure bytes.
  const crypto = window.crypto;
  if (crypto?.getRandomValues && typeof crypto.randomUUID !== "function")
    Object.defineProperty(crypto, "randomUUID", {configurable: true, writable: true, value: () => {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;
      const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
      return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
    }});
  const KEY = "football-conductor:theme";
  const supported = value => value === "light" || value === "dark";
  function persist(value) {
    try { window.localStorage.setItem(KEY, value); }
    catch { /* The current document still uses the selected theme. */ }
  }
  const valid = value => value === "light" ? "light" : "dark";
  function savedTheme() {
    try {
      const saved = window.localStorage.getItem(KEY);
      if (supported(saved)) return saved;
      return "dark";
    }
    catch { return null; /* Storage can be unavailable in private browsing. */ }
  }
  let theme = savedTheme() ?? "dark";
  function paint(value) {
    theme = valid(value);
    document.documentElement.setAttribute("data-theme", theme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#F4F7F4" : "#101A1D");
    for (const button of document.querySelectorAll("[data-theme-choice]"))
      button.setAttribute("aria-pressed", String(button.dataset.themeChoice === theme));
    for (const img of document.querySelectorAll(".brand-image, .app-brand-symbol")) {
      const src = img.getAttribute("src");
      if (src && /-(?:dark|light)\.svg$/.test(src))
        img.setAttribute("src", src.replace(/-(?:dark|light)\.svg$/, "-" + theme + ".svg"));
    }
    // Club competition images retain their reserved dimensions on theme change.
    for (const img of document.querySelectorAll("img[data-competition-logo-light][data-competition-logo-dark]")) {
      const next = img.getAttribute("data-competition-logo-" + theme);
      if (next && img.getAttribute("src") !== next) img.setAttribute("src", next);
    }
  }
  // Native label activation must reach associated inputs.
  // Enhanced custom-select buttons preserve their independent handlers.
  // Login returns stay in this tab, never in an account URL or persistent storage.
  const returnKey='football-conductor:login-return';
  function safeReturn(raw){
    if(typeof raw!=='string'||!raw.startsWith('/')||raw.startsWith('//')||/[\\\x00-\x20]/.test(raw)||raw.split(/[?#]/)[0].includes('%'))return '/account';
    try{
      const url=new URL(raw,location.origin);
      const path=url.pathname.replace(/\/+$/,'')||'/';
      if(url.origin!==location.origin||(path!=='/account'&&!window.fcRoutesRegistry?.parseRoute(path)))return '/account';
      return path+url.search+url.hash;
    }catch{return '/account';}
  }
  function clearReturn(){try{sessionStorage.removeItem(returnKey)}catch{}}
  function readReturn(){
    try{
      return sessionStorage.getItem(returnKey);
    }catch{return null;}
  }
  window.fcLoginReturn={
    clear:clearReturn,
    remember(){try{sessionStorage.setItem(returnKey,location.pathname+location.search+location.hash)}catch{}},
    peek(){
      let raw=readReturn();
      if(!raw&&document.referrer){try{const ref=new URL(document.referrer);if(ref.origin===location.origin&&!/^\/account(?:\/|$)/.test(ref.pathname))raw=ref.pathname+ref.search+ref.hash}catch{}}
      const target=safeReturn(raw);
      return target==='/account'?'/dashboard':target;
    },
    take(){
      let raw=readReturn();clearReturn();
      if(!raw&&document.referrer){try{const ref=new URL(document.referrer);if(ref.origin===location.origin)raw=ref.pathname+ref.search+ref.hash}catch{}}
      return safeReturn(raw);
    }
  };
  document.addEventListener('click',event=>{
    const link=event.target.closest?.('a[href]');if(!link||link.id==='app-nav-profile')return;
    const target=new URL(link.href,location.href);
    if(target.origin===location.origin&&/^\/account\/(?:login|register|recover)\/?$/.test(target.pathname)&&!/^\/account\/(?:login|register|recover|verify-email)\/?$/.test(location.pathname))window.fcLoginReturn.remember();
  },true);
  // Parser-blocking in <head>: theme is set before stylesheets are parsed.
  paint(theme);
  function ready() {
    paint(theme);
    for (const button of document.querySelectorAll("[data-theme-choice]"))
      button.addEventListener("click", () => {
        paint(button.dataset.themeChoice);
        persist(theme);
      });
  }
  // The competition renderer inserts its shared body after DOMContentLoaded.
  window.fcThemeRebind = ready;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ready, {once:true});
  else ready();
  window.addEventListener("storage", event => {
    // Resolve against current storage, not queued event values: older tabs
    // may still write the retired preference, and clear() has a null key.
    if (event.key !== KEY && event.key !== null) return;
    try {
      if (event.storageArea && event.storageArea !== window.localStorage) return;
      const saved = savedTheme();
      if (saved !== null) paint(saved);
    } catch { /* Keep the current document's theme if storage is unavailable. */ }
  });
})();
