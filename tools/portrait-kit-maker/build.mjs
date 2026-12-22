// Builds the portrait kit maker as one self-contained HTML file that opens with a double click.
// Usage: node tools/portrait-kit-maker/build.mjs <output.html>   (needs Playwright to draw the crests and patches)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const plain = source => source.replace(/^import .*$/gm, '').replace(/^export (?=const|function|async)/gm, '');
const samples = [2267, 3374, 2575, 2369, 2526];

// The competitions, with the name and the light tone written in their own logo.
const logo = id => `assets/competitions/${id}/primary.svg`;
const competitions = fs.readdirSync(path.join(root, 'assets/competitions')).filter(id => fs.existsSync(path.join(root, logo(id)))).sort().map(id => {
  const { competitionName: name, palette } = JSON.parse(read(logo(id)).match(/<metadata[^>]*>([\s\S]*?)<\/metadata>/)[1]);
  return { id, name, light: palette.dark.secondary };
});
// Each club starts with the league approved for it in season 1 (not the current world state).
const leagues = new Map(JSON.parse(read('backend/catalogues/season-1.participants.json')).bindings.filter(b => !b.competitionId.startsWith('int-')).flatMap(b => b.clubIds.map(id => [id, b.competitionId])));

export function buildPage(crests = {}, patches = {}) {
  const clubs = JSON.parse(read('data/clubs.json')).map(({ clubId, countryId, primaryName, primaryColor, secondaryColor }) => ({ clubId, countryId, primaryName, primaryColor, secondaryColor, league: leagues.get(countryId + '-' + clubId) ?? null }));
  const photos = samples.map(id => ({ id, src: 'data:image/webp;base64,' + fs.readFileSync(path.join(root, `tools/portrait-kit-samples/${id}.webp`)).toString('base64') }));
  const parts = {
    STYLES: ['assets/landing.css', 'assets/app.css', 'tools/portrait-kit-maker/editor.css'].map(read).join('\n'),
    DATA: JSON.stringify({ clubs, crests, competitions: competitions.map(({ id, name }) => ({ id, name, src: patches[id] ?? null })), photos }).replace(/</g, '\\u003c'),
    ENGINE: `function portraitKitEngine() {\n${plain(read('tools/portrait-kit-garment.mjs'))}\nreturn { segment, renderKit };\n}`,
    EDITOR: plain(read('tools/portrait-kit-maker/model.mjs')) + plain(read('tools/portrait-kit-maker/editor.mjs'))
  };
  return read('tools/portrait-kit-maker/page.html').replace(/\/\*(STYLES|DATA|ENGINE|EDITOR)\*\//g, (_, name) => parts[name]);
}

// Crests and patches are drawn small, once, so the page does not carry every full-size SVG.
async function drawLogos() {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch(), page = await browser.newPage(), crests = {}, patches = {};
  const draw = (file, light = null) => page.evaluate(async ({ source, light }) => {
    const img = new Image(); img.src = source; await img.decode();
    const draw = (size, x, y, w, h) => {
      const k = size / Math.max(w, h), canvas = document.createElement('canvas');
      canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
      const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, x, y, w, h, 0, 0, canvas.width, canvas.height);
      return { canvas, ctx, k };
    };
    // The empty margin around the drawing is cut, so every crest has the same size on the shirt.
    const { canvas: { width, height }, ctx, k } = draw(512, 0, 0, img.naturalWidth, img.naturalHeight), { data } = ctx.getImageData(0, 0, width, height);
    let x0 = width, x1 = 0, y0 = height, y1 = 0;
    for (let i = 0; i < width * height; i++) if (data[i * 4 + 3] > 20) { const x = i % width, y = (i - x) / width; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
    const { canvas, ctx: small } = draw(144, x0 / k, y0 / k, (x1 - x0) / k, (y1 - y0) / k);
    // Competition logos are see-through inside their frame: a patch has its own light cloth behind it.
    if (light) { const { width: w, height: h } = canvas; small.globalCompositeOperation = 'destination-over'; small.fillStyle = light; small.beginPath(); small.roundRect(1, 1, w - 2, h - 2, w * 0.09); small.fill(); }
    return canvas.toDataURL('image/webp', 0.88);
  }, { source: 'data:image/svg+xml;base64,' + fs.readFileSync(file).toString('base64'), light });
  try {
    for (const { clubId, countryId } of JSON.parse(read('data/clubs.json'))) {
      const file = path.join(root, 'assets/clubs', countryId, String(clubId), 'crest.svg');
      if (fs.existsSync(file)) crests[countryId + '-' + clubId] = await draw(file);
    }
    for (const { id, light } of competitions) patches[id] = await draw(path.join(root, logo(id)), light);
  } finally { await browser.close(); }
  return { crests, patches };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const output = process.argv[2];
  if (!output) throw Error('Usage: node tools/portrait-kit-maker/build.mjs <output.html>');
  const { crests, patches } = await drawLogos();
  fs.writeFileSync(output, buildPage(crests, patches));
  console.log(`${output}: ${Object.keys(crests).length} crests, ${Object.keys(patches).length} patches, ${(fs.statSync(output).size / 1e6).toFixed(1)} MB`);
}
