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
        const { canvas } = draw(144, x0 / k, y0 / k, (x1 - x0) / k, (y1 - y0) / k);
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
