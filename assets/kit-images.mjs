/** Browser pictures as the raw pixels the kit renderer reads. */
async function picture(src) { const img = new Image(); img.src = src; await img.decode(); return img; }
function paint(img, width, height, area) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, ...area, 0, 0, width, height);
  return ctx;
}
export async function photoPixels(src) {
  const img = await picture(src), { naturalWidth: w, naturalHeight: h } = img;
  return paint(img, w, h, [0, 0, w, h]).getImageData(0, 0, w, h);
}
// Logos lose their empty margin; competition patches are printed on their own light cloth.
export async function logoPixels({ src, cloth, colour, darkInk = false, ink }) {
  const img = await picture(src), { naturalWidth: w, naturalHeight: h } = img, k = 512 / Math.max(w, h), W = Math.round(w * k), H = Math.round(h * k);
  const { data } = paint(img, W, H, [0, 0, w, h]).getImageData(0, 0, W, H);
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * 4 + 3] > 20) { x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  const size = 144 / Math.max(x1 - x0, y1 - y0), sw = Math.round((x1 - x0) * size), sh = Math.round((y1 - y0) * size);
  const small = paint(img, sw, sh, [x0 / k, y0 / k, (x1 - x0) / k, (y1 - y0) / k]);
  if (ink) { small.globalCompositeOperation = 'source-in'; small.fillStyle = ink; small.fillRect(0, 0, sw, sh); }
  if (cloth) { small.globalCompositeOperation = 'destination-over'; small.fillStyle = cloth; small.beginPath(); small.roundRect(1, 1, sw - 2, sh - 2, sw * 0.09); small.fill(); }
  const pixels = small.getImageData(0, 0, sw, sh);
  if (colour) {
    const rgb = [1, 3, 5].map(at => parseInt(colour.slice(at, at + 2), 16));
    for (let i = 0; i < pixels.data.length; i += 4) {
      // Preserve holes drawn in white in monochrome PNG artwork when changing ink colour.
      if (darkInk) pixels.data[i + 3] *= 1 - (0.2126 * pixels.data[i] + 0.7152 * pixels.data[i + 1] + 0.0722 * pixels.data[i + 2]) / 255;
      pixels.data.set(rgb, i);
    }
  }
  return pixels;
}

// Manufacturer marks use the same selected ink as the commercial sponsor.
export function manufacturerLogo(id, colour) {
  const shapes = {
    arveno: '<path d="M24 2C26 12 30 17 44 20 30 23 26 28 24 38 22 28 18 23 4 20 18 17 22 12 24 2Z"/>',
  };
  const artwork = { veltra: 'veldor.png', caldera: 'cortan.png', norvik: 'neravo.png' };
  if (!Object.hasOwn(artwork, id) && !Object.hasOwn(shapes, id)) return null;
  if (typeof colour !== 'string' || !/^#[0-9a-f]{6}$/i.test(colour)) return null;
  const ink = colour;
  if (Object.hasOwn(artwork, id)) return { src: '/assets/kit-manufacturers/' + artwork[id], ink, scale: id === 'norvik' ? 0.9 : 1 };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 40" width="48" height="40" fill="${ink}">${shapes[id]}</svg>`;
  return { src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) };
}
