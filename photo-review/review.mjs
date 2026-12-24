/** Admin Photo Review: look at the photos ChatGPT sent, one at a time, then approve each or have it made again from scratch. */
import { announce, followLanguage, pageTitle, refusal, request } from '../kit-editor/local-tool.mjs';
import { CHECKS, SIZE, languages, reviewChecks, translate } from './review-model.mjs';

const host = document.getElementById('app-admin'), root = host.querySelector('[data-admin-photo]');
const $ = name => root.querySelector('[data-photo="' + name + '"]');
const APPROVED = 'fc-photo-review-approved';
// `photos` is the review queue, `photo` the one on screen with its pixels and planned traits.
let photos = [], photo = null, checks = [], waiting = false, listening = false, note = '', gateKey = 'checking', working = false, opening = 0;
const lang = () => languages.includes(document.documentElement.lang) ? document.documentElement.lang : 'en';
const t = key => translate(lang(), key);
const updatePageTitle = pageTitle(host, root, '/dev/photo-review', t);
const element = (tag, text) => { const el = document.createElement(tag); el.textContent = text; return el; };

// Until photos have their own storage, the decisions live in this browser, tied to the exact files.
const approvedPhotos = () => { try { const saved = JSON.parse(localStorage.getItem(APPROVED)); return Array.isArray(saved) ? saved : []; } catch { return []; } };
const rememberApproval = sha256 => { try { localStorage.setItem(APPROVED, JSON.stringify([...approvedPhotos().filter(saved => saved !== sha256), sha256].slice(-500))); } catch { /* Private browsing: the download still holds the photo. */ } };
const toReview = () => { const approved = approvedPhotos(); return photos.filter(({ sha256 }) => !approved.includes(sha256)); };
const nameOf = ({ name, playerId }) => (name || t('player')) + ' #' + playerId;

// The site's Admin listbox over a native select, which stays the source of truth.
const syncPicker = window.fcAdminDropdowns(window, 'admin-photo')($('picker'), false, 0);
$('picker').trigger = $('picker').nextElementSibling.querySelector('button');

function gate(key) {
  gateKey = key; $('gate').textContent = key ? t(key) : ''; $('gate').hidden = !key; $('content').hidden = !!key;
  $('retry').hidden = !['unavailable', 'notConfigured'].includes(key); root.setAttribute('aria-busy', String(key === 'checking'));
}
const refused = error => gate(error.code === 'portrait_request_not_configured' ? 'notConfigured' : refusal(error));
const message = () => note ? t(note) : photo && approvedPhotos().includes(photo.sha256) ? t('approved') : waiting && !listening ? t('notListening') : '';
function renderPicker() {
  const left = toReview(), select = $('picker');
  // The photo on screen stays listed after its approval; with nothing to show, the list says so.
  const list = photo && !left.some(({ sha256 }) => sha256 === photo.sha256) ? [photo, ...left] : left;
  $('queue-label').textContent = t('queue') + ' (' + left.length + ')';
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
  for (const name of ['approve', 'discard']) $(name).disabled = working || !photo;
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
/** Puts one photo of the queue on screen: `sha256` if it still needs a decision, otherwise the next one to review. */
async function show(ticket, sha256) {
  const left = toReview(), next = left.find(item => item.sha256 === sha256) ?? left[0] ?? photos.at(-1);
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
async function approve() {
  const link = document.createElement('a'), url = URL.createObjectURL(originalFile(photo));
  link.href = url; link.download = photo.playerId + '.png'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  rememberApproval(photo.sha256); note = '';
  if (!toReview().length) return render();
  note = 'approvedNext'; await run(ticket => show(ticket));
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
    const sent = await request('/api/admin/players/photo', csrfToken, { playerId });
    if (ticket !== opening) return;
    photos = photos.filter(item => item.playerId !== playerId); waiting = true; listening = sent.state === 'sent'; photo = null;
    note = !listening ? 'notListening' : toReview().length ? 'discardedNext' : '';
    try { await show(ticket); } catch { if (ticket === opening) note = 'nextFailed'; }
  }, error => {
    if ([401, 403].includes(error.status)) return refused(error);
    note = { portrait_already_exists: 'alreadyHasPhoto', portrait_in_progress: 'inProgress' }[error.code] ?? 'requestFailed';
  });
}

$('refresh').addEventListener('click', start);
$('picker').addEventListener('change', event => pick(event.target.value));
$('retry').addEventListener('click', start);
$('approve').addEventListener('click', approve);
$('discard').addEventListener('click', discard);
addEventListener('pagehide', () => { opening++; });
addEventListener('pageshow', event => { if (event.persisted) start(); });
followLanguage(translatePage, updatePageTitle);
host.hidden = false; translatePage(); start();
