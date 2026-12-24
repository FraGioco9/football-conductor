/** Admin Photo Review: look at the photos ChatGPT sent, one at a time, then approve, discard or regenerate each. */
import { announce, followLanguage, pageTitle, refusal, request } from '../kit-editor/local-tool.mjs';
import { CHECKS, SIZE, languages, reviewChecks, translate } from './review-model.mjs';

const host = document.getElementById('app-admin'), root = host.querySelector('[data-admin-photo]');
const $ = name => root.querySelector('[data-photo="' + name + '"]');
// `photos` is the review queue, `photo` the one on screen with its pixels and planned traits.
let photos = [], photo = null, checks = [], waiting = false, listening = false, note = '', gateKey = 'checking', working = false, opening = 0;
const lang = () => languages.includes(document.documentElement.lang) ? document.documentElement.lang : 'en';
const t = key => translate(lang(), key);
const updatePageTitle = pageTitle(host, root, '/dev/photo-review', t);
const element = (tag, text) => { const el = document.createElement(tag); el.textContent = text; return el; };

const nameOf = ({ name, playerId }) => (name || t('player')) + ' #' + playerId;

// The site's Admin listbox over a native select, which stays the source of truth.
const syncPicker = window.fcAdminDropdowns(window, 'admin-photo')($('picker'), false, 0);
$('picker').trigger = $('picker').nextElementSibling.querySelector('button');

function gate(key) {
  gateKey = key; $('gate').textContent = key ? t(key) : ''; $('gate').hidden = !key; $('content').hidden = !!key;
  $('retry').hidden = !['unavailable', 'notConfigured'].includes(key); root.setAttribute('aria-busy', String(key === 'checking'));
}
const refused = error => gate(error.code === 'portrait_request_not_configured' ? 'notConfigured' : refusal(error));
const message = () => note ? t(note) : waiting && !listening ? t('notListening') : '';
function renderPicker() {
  const select = $('picker');
  // The photo on screen stays listed even if it was replaced meanwhile; with nothing to show, the list says so.
  const list = photo && !photos.some(({ sha256 }) => sha256 === photo.sha256) ? [photo, ...photos] : photos;
  $('queue-label').textContent = t('queue') + ' (' + photos.length + ')';
  const options = list.map(item => { const option = element('option', nameOf(item)); option.value = item.sha256; return option; });
  if (!photo) { const empty = element('option', t('none')); empty.value = ''; options.unshift(empty); }
  select.replaceChildren(...options);
  select.value = photo?.sha256 ?? ''; select.disabled = working || !list.length; syncPicker();
}
function render() {
  $('message').textContent = message();
  // ChatGPT makes one photo at a time, so at most one is still to arrive.
  $('pending').textContent = t('pending') + ' (' + Number(waiting) + ')';
  $('refresh').disabled = working;
  $('discard').disabled = working || !photo;
  $('discardOnly').disabled = working || !photo;
  $('approve').disabled = working || !photo || checks.some(({ level }) => level === 'fail');
  renderPicker();
  $('name').textContent = photo ? nameOf(photo) : '—';
  $('canvas').setAttribute('aria-label', photo ? t('photo') + ': ' + nameOf(photo) : t('none'));
  if (!photo) $('canvas').getContext('2d', { willReadFrequently: true }).clearRect(0, 0, SIZE.width, SIZE.height);
  $('checks').replaceChildren(...(photo ? checks : CHECKS.map(key => ({ key }))).map(({ key, level }) => { const row = element('li', ''); if (level) row.dataset.level = level; row.append(element('span', t(key)), element('strong', level ? t(level) : '—')); return row; }));
  $('traits').replaceChildren(...(!photo ? [] : photo.traits.length ? photo.traits : [t('noTraits')]).map(text => element('li', text)));
}
function translatePage() {
  updatePageTitle();
  for (const node of root.querySelectorAll('[data-photo-copy]')) node.textContent = t(node.dataset.photoCopy);
  for (const node of root.querySelectorAll('[data-photo-aria]')) node.setAttribute('aria-label', t(node.dataset.photoAria));
  $('gate').textContent = gateKey ? t(gateKey) : '';
  render();
}
const originalFile = ({ png }) => new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))], { type: 'image/png' });

async function readQueue(ticket) {
  const result = await request('/api/dev/player-photo');
  if (ticket !== opening) return;
  ({ photos, waiting, listening } = result);
}
/** Puts one photo of the queue on screen: `sha256` if it is still waiting, otherwise the next one. */
async function show(ticket, sha256) {
  const next = photos.find(item => item.sha256 === sha256) ?? photos[0];
  if (next?.sha256 === photo?.sha256) return;
  if (!next) { photo = null; return; }
  const { photo: found } = await request('/api/dev/player-photo?sha256=' + next.sha256);
  if (ticket !== opening) return;
  const image = await createImageBitmap(originalFile(found));
  if (ticket !== opening) return;
  const context = $('canvas').getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high'; context.clearRect(0, 0, SIZE.width, SIZE.height);
  context.drawImage(image, 0, 0, SIZE.width, SIZE.height); image.close();
  checks = reviewChecks(found, new Uint8Array(context.getImageData(0, 0, SIZE.width, SIZE.height).data.buffer));
  photo = found;
}
/** Runs one page action at a time; a newer one makes the older one stop without touching the page. */
async function run(action, failed = error => { photos = []; photo = null; refused(error); }) {
  const ticket = ++opening; working = true; render();
  try { await action(ticket); } catch (error) { if (ticket === opening) failed(error); }
  finally { if (ticket === opening) { working = false; render(); } }
}
function start() {
  note = '';
  if ($('content').hidden) gate('checking');
  return run(async ticket => {
    await readQueue(ticket);
    if (ticket === opening) await show(ticket, photo?.sha256);
    if (ticket === opening) { announce(true); gate(null); }
  });
}
async function pick(sha256) {
  note = '';
  // A photo that left the queue in the meantime is not a failure: read the queue again.
  await run(ticket => show(ticket, sha256), error => error.status === 404 ? start() : refused(error));
  $('picker').trigger.focus({ preventScroll: true });
}
/** The photo on screen in the game format: the same pixels the automatic checks looked at. */
async function gameFormat() {
  // Quality 1 is lossless WebP, the project format, in Chromium browsers. Others stay lossy and are refused.
  const blob = await new Promise(resolve => $('canvas').toBlob(resolve, 'image/webp', 1));
  if (blob?.type !== 'image/webp') throw Error('This browser cannot write WebP');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = ''; for (let at = 0; at < bytes.length; at += 32768) binary += String.fromCharCode(...bytes.subarray(at, at + 32768));
  if (!binary.includes('VP8L')) throw Error('This browser cannot write lossless WebP');
  return btoa(binary);
}
async function approve() {
  const { playerId, sha256 } = photo;
  note = 'saving';
  await run(async ticket => {
    const webp = await gameFormat(), { csrfToken } = await request('/api/admin/session');
    if (ticket !== opening) return;
    await request('/api/dev/player-photo', csrfToken, { playerId, sha256, webp });
    if (ticket !== opening) return;
    photos = photos.filter(item => item.playerId !== playerId); photo = null;
    note = photos.length ? 'approvedNext' : 'approved';
    try { await show(ticket); } catch { if (ticket === opening) note = 'approvedNextFailed'; }
  }, error => {
    if ([401, 403].includes(error.status)) return refused(error);
    note = { portrait_already_exists: 'alreadyHasPhoto', portrait_in_progress: 'inProgress', portrait_not_found: 'changed',
      portrait_archive_not_configured: 'archiveMissing', portrait_archive_full: 'archiveFull' }[error.code] ?? 'approveFailed';
  });
}
async function discardOnly() {
  if (!confirm(t('confirmOnly'))) return;
  const { playerId, sha256 } = photo;
  note = '';
  await run(async ticket => {
    const { csrfToken } = await request('/api/admin/session');
    if (ticket !== opening) return;
    await request('/api/dev/player-photo', csrfToken, { action: 'discard', playerId, sha256 });
    if (ticket !== opening) return;
    photos = photos.filter(item => item.sha256 !== sha256);
    photo = null;
    note = photos.length ? 'discardedNext' : 'removed';
    try { await show(ticket); } catch { if (ticket === opening) note = 'nextFailed'; }
  }, error => {
    if ([401, 403].includes(error.status)) return refused(error);
    note = error.status === 404 ? 'changed' : 'removeFailed';
  });
}
async function discard() {
  if (!confirm(t('confirmDiscard'))) return;
  const { playerId, sha256 } = photo;
  note = 'requesting';
  await run(async ticket => {
    // Never discard a photo that was replaced after it was put on screen.
    await readQueue(ticket);
    if (ticket !== opening) return;
    if (!photos.some(item => item.sha256 === sha256)) { await show(ticket); if (ticket === opening) note = 'changed'; return; }
    const { csrfToken } = await request('/api/admin/session');
    if (ticket !== opening) return;
    const sent = await request('/api/admin/players/photo', csrfToken, { playerId, replaces: sha256 });
    if (ticket !== opening) return;
    photos = photos.filter(item => item.playerId !== playerId); waiting = true; listening = sent.state === 'sent'; photo = null;
    note = !listening ? 'notListening' : photos.length ? 'discardedNext' : '';
    try { await show(ticket); } catch { if (ticket === opening) note = 'nextFailed'; }
  }, error => {
    if ([401, 403].includes(error.status)) return refused(error);
    note = { portrait_already_exists: 'alreadyHasPhoto', portrait_in_progress: 'inProgress', portrait_not_found: 'changed' }[error.code] ?? 'requestFailed';
  });
}

$('refresh').addEventListener('click', start);
$('picker').addEventListener('change', event => pick(event.target.value));
$('retry').addEventListener('click', start);
$('approve').addEventListener('click', approve);
$('discardOnly').addEventListener('click', discardOnly);
$('discard').addEventListener('click', discard);
addEventListener('pagehide', () => { opening++; });
addEventListener('pageshow', event => { if (event.persisted) start(); });
followLanguage(translatePage, updatePageTitle);
host.hidden = false; translatePage(); start();
