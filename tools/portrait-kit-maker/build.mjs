// Builds the portrait kit maker as one self-contained HTML file that opens with a double click.
// Usage: node tools/portrait-kit-maker/build.mjs <output.html>   (needs Playwright to draw the crests)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const plain = source => source.replace(/^import .*$/gm, '').replace(/^export (?=const|function|async)/gm, '');
const samples = [2267, 3374, 2575, 2369, 2526];

export function buildPage(crests = {}) {
  const clubs = JSON.parse(read('data/clubs.json')).map(({ clubId, countryId, primaryName, primaryColor, secondaryColor }) => ({ clubId, countryId, primaryName, primaryColor, secondaryColor }));
  const photos = samples.map(id => ({ id, src: 'data:image/webp;base64,' + fs.readFileSync(path.join(root, `tools/portrait-kit-samples/${id}.webp`)).toString('base64') }));
  const parts = {
    STYLES: ['assets/landing.css', 'assets/app.css', 'tools/portrait-kit-maker/editor.css'].map(read).join('\n'),
    DATA: JSON.stringify({ clubs, crests, photos }).replace(/</g, '\\u003c'),
    ENGINE: `function portraitKitEngine() {\n${plain(read('tools/portrait-kit-garment.mjs'))}\nreturn { segment, renderKit };\n}`,
    EDITOR: plain(read('tools/portrait-kit-maker/model.mjs')) + plain(read('tools/portrait-kit-maker/editor.mjs'))
  };
  return read('tools/portrait-kit-maker/page.html').replace(/\/\*(STYLES|DATA|ENGINE|EDITOR)\*\//g, (_, name) => parts[name]);
}

// Crests are drawn small, once, so the page does not carry every full-size SVG.
async function drawCrests() {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const browser = await chromium.launch(), page = await browser.newPage(), crests = {};
  try {
    for (const { clubId, countryId } of JSON.parse(read('data/clubs.json'))) {
      const file = path.join(root, 'assets/clubs', countryId, String(clubId), 'crest.svg');
      if (!fs.existsSync(file)) continue;
      crests[countryId + '-' + clubId] = await page.evaluate(async source => {
        const img = new Image(); img.src = source; await img.decode();
        const k = 112 / Math.max(img.naturalWidth, img.naturalHeight), canvas = document.createElement('canvas');
        canvas.width = Math.round(img.naturalWidth * k); canvas.height = Math.round(img.naturalHeight * k);
        const ctx = canvas.getContext('2d'); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/webp', 0.88);
      }, 'data:image/svg+xml;base64,' + fs.readFileSync(file).toString('base64'));
    }
  } finally { await browser.close(); }
  return crests;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const output = process.argv[2];
  if (!output) throw Error('Usage: node tools/portrait-kit-maker/build.mjs <output.html>');
  const crests = await drawCrests();
  fs.writeFileSync(output, buildPage(crests));
  console.log(`${output}: ${Object.keys(crests).length} crests, ${(fs.statSync(output).size / 1e6).toFixed(1)} MB`);
}
