import { sponsorLogo } from './sponsor-catalog.mjs';
/** Club home page: the current kits, worn by a real player photo and drawn by the shared kit renderer. */
import { engineLoop } from './kit-worker.mjs';
import { logoPixels, photoPixels } from './kit-images.mjs';

const SLOTS = ['home', 'away', 'goalkeeper', 'third'];
const COPY = {
  en: { home: 'Home', away: 'Away', goalkeeper: 'Goalkeeper', third: 'Third', loading: 'Loading kits…', failed: 'This kit cannot be shown right now.' },
  de: { home: 'Heim', away: 'Auswärts', goalkeeper: 'Torwart', third: 'Drittes', loading: 'Trikots werden geladen…', failed: 'Dieses Trikot kann gerade nicht angezeigt werden.' },
  es: { home: 'Local', away: 'Visitante', goalkeeper: 'Portero', third: 'Tercera', loading: 'Cargando equipaciones…', failed: 'Esta equipación no se puede mostrar ahora.' },
  fr: { home: 'Domicile', away: 'Extérieur', goalkeeper: 'Gardien', third: 'Troisième', loading: 'Chargement des tenues…', failed: 'Cette tenue ne peut pas être affichée pour le moment.' },
  it: { home: 'Casa', away: 'Trasferta', goalkeeper: 'Portiere', third: 'Terza', loading: 'Caricamento divise…', failed: 'Questa divisa non può essere mostrata ora.' }
};

/** The renderer as promises: in a worker when the browser allows it, otherwise inside the page. */
function startEngine(signal) {
  const waiting = new Map();
  let worker, inPage, next = 0;
  const receive = message => { const job = waiting.get(message.ticket ?? message.id); if (job) { waiting.delete(job.key); job.done(message); } };
  const send = message => inPage ? void setTimeout(() => inPage(message)) : worker.postMessage(message);
  const usePage = () => {
    if (inPage) return;
    worker?.terminate(); inPage = engineLoop(receive);
    // The page has not read any photo yet: repeat the loaded ones before the drawings.
    for (const photo of photos.values()) send(photo);
    for (const job of waiting.values()) if (job.message.type === 'draw') send(job.message);
  };
  const photos = new Map();
  try {
    worker = new Worker('/assets/kit-worker.mjs', { type: 'module' });
    worker.onmessage = event => receive(event.data);
    worker.onerror = event => { event.preventDefault(); usePage(); };
  } catch { usePage(); }
  signal.addEventListener('abort', () => { worker?.terminate(); waiting.clear(); photos.clear(); }, { once: true });
  const ask = (key, message) => new Promise(done => { waiting.set(key, { key, message, done }); send(message); });
  return {
    // Only one player is needed, so a rejected photo is forgotten.
    async wears(id, photo) {
      const message = { type: 'load', id, photo };
      photos.clear(); photos.set(id, message);
      return (await ask(id, message)).ok === true;
    },
    draw(id, kit) { const ticket = 'draw-' + ++next; return ask(ticket, { type: 'draw', id, kit, ticket }); }
  };
}

/** A public read that stops when the visitor leaves, and starts again if the browser brings back the same page. */
async function pageRead(url, signal, parse, options) {
  for (;;) {
    const attempt = new AbortController(), stop = () => attempt.abort();
    let returned;
    const leave = () => { returned = new Promise(done => window.addEventListener('pageshow', done, { once: true, signal })); stop(); };
    signal.addEventListener('abort', stop);
    window.addEventListener('pagehide', leave);
    try {
      signal.throwIfAborted();
      return await parse(await fetch(url, { ...options, signal: attempt.signal }));
    } catch (error) {
      if (!returned || signal.aborted) throw error;
    } finally {
      signal.removeEventListener('abort', stop);
      window.removeEventListener('pagehide', leave);
    }
    await returned;
  }
}

const optional = work => work.catch(() => null);
const logo = async source => { const { data, width, height } = await logoPixels(source); return { data, width, height }; };
/** Competition patches sit on the light cloth declared by the logo itself. */
async function patchLogo(league, signal) {
  const src = '/assets/competitions/' + league + '/primary.svg';
  const metadata = (await pageRead(src, signal, response => response.text())).match(/<metadata[^>]*>([\s\S]*?)<\/metadata>/)[1];
  return logo({ src, cloth: JSON.parse(metadata).palette.dark.secondary });
}

/**
 * The drawing as an ordinary, already decoded image. A canvas would get its own layer in the browser
 * and could shift against the page while it scrolls; an image is painted together with the page.
 */
async function toImage({ pixels, width, height }, signal) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
  const url = URL.createObjectURL(await new Promise((done, fail) => canvas.toBlob(blob => blob ? done(blob) : fail(Error('No image')))));
  if (signal.aborted) URL.revokeObjectURL(url);
  else signal.addEventListener('abort', () => URL.revokeObjectURL(url), { once: true });
  const image = new Image(width, height);
  image.className = 'club-kits-figure'; image.src = url;
  await image.decode();
  return image;
}

/**
 * One controller for each club page visit. The page repaints its sections freely:
 * `mount` puts the same kits, selection and drawings back into the new section.
 */
export function createClubKits({ clubKey, clubName, crest, signal }) {
  let section, pending, unavailable, copy = COPY.en, slot = 'home', state, view;
  const drawings = new Map();

  async function load() {
    const { kits, league, wearers } = await pageRead('/api/clubs/' + clubKey + '/kits', signal, response => {
      if (!response.ok) throw Error('Kits unavailable');
      return response.json();
    }, { headers: { Accept: 'application/json' } });
    const engine = startEngine(signal);
    for (const id of wearers) {
      const photo = await optional(photoPixels('/assets/players/portraits/' + id + '.webp'));
      if (signal.aborted) return null;
      if (!photo || !await engine.wears(id, { data: photo.data, width: photo.width, height: photo.height })) continue;
      const [crestPixels, patchPixels] = await Promise.all([crest ? optional(logo({ src: crest })) : null, league ? optional(patchLogo(league, signal)) : null]);
      const sponsors = new Map();
      return { slots: SLOTS.filter(name => kits[name]), draw: async name => {
        const kit = kits[name];
        const artwork = sponsorLogo(kit.sponsorId, kit.sponsorColor), key = kit.sponsorId + ':' + kit.sponsorColor;
        if (artwork && !sponsors.has(key)) sponsors.set(key, optional(logo(artwork)));
        const sponsor = artwork ? await sponsors.get(key) : null;
        return toImage(await engine.draw(id, { ...kit, crest: crestPixels, patch: patchPixels, sponsor }), signal);
      } };
    }
    throw Error('No photo can wear a kit');
  }

  function build() {
    const element = (tag, className) => { const node = document.createElement(tag); node.className = className; return node; };
    view = { tabs: element('div', 'app-competition-tabs club-kits-tabs'), stage: element('div', 'club-kits-stage'), message: element('p', 'club-kits-message') };
    view.tabs.setAttribute('role', 'group'); view.message.setAttribute('role', 'status');
    view.stage.append(view.message);
    view.tabs.addEventListener('click', event => { const button = event.target.closest('[data-club-kit]'); if (button && button.dataset.clubKit !== slot) { slot = button.dataset.clubKit; show(); } });
  }
  function buttons() {
    const slots = state?.slots ?? SLOTS.slice(0, 3);
    if (view.tabs.children.length !== slots.length) view.tabs.replaceChildren(...slots.map(name => { const button = document.createElement('button'); button.type = 'button'; button.className = 'app-competition-tab'; button.dataset.clubKit = name; return button; }));
    for (const button of view.tabs.children) {
      const name = button.dataset.clubKit;
      button.textContent = copy[name]; button.disabled = !state; button.setAttribute('aria-pressed', String(name === slot));
    }
  }
  function show() {
    buttons();
    const drawing = drawings.get(slot);
    if (state && !drawing) {
      const wanted = slot;
      drawings.set(wanted, 'busy');
      void state.draw(wanted).catch(() => 'failed').then(result => {
        drawings.set(wanted, result);
        if (!signal.aborted && slot === wanted) show();
      });
    }
    const image = drawing instanceof Image ? drawing : null, failed = drawing === 'failed';
    if (view.figure !== image) { view.figure?.remove(); if (image) view.stage.prepend(image); view.figure = image; }
    if (image) image.alt = [copy[slot], clubName].filter(Boolean).join(' — ');
    view.stage.setAttribute('aria-busy', String(!image && !failed));
    view.stage.classList.toggle('is-empty', !image);
    view.message.textContent = image ? '' : failed ? copy.failed : copy.loading;
  }
  return {
    mount(target, language) {
      // One read for each visit: without kits the section keeps the text the page gave it.
      if (unavailable) return;
      section = target; copy = COPY[language] ?? COPY.en;
      if (!view) build();
      const title = section.querySelector('h2'), fallback = [...section.children].filter(node => node !== title);
      view.tabs.setAttribute('aria-label', title.textContent);
      title.after(view.tabs, view.stage);
      for (const node of fallback) node.hidden = true;
      show();
      if (state) return;
      pending ??= load().then(result => { state = result; }, () => { unavailable = true; });
      void pending.then(() => {
        if (signal.aborted || section !== target) return;
        if (state) { show(); return; }
        for (const node of [view.tabs, view.stage]) node.remove();
        for (const node of fallback) node.hidden = false;
      });
    }
  };
}
