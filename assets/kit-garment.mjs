// IMG-01D/E: isolated proof of concept, not production code.
// Finds shirt and shorts on the approved baseline (neutral white shirt, dark shorts,
// transparent background) and wraps a kit around the body. No AI and no per-player data.
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const luminance = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const percentile = (values, q) => Float32Array.from(values).sort()[Math.floor((values.length - 1) * q)];

function blurRows(src, out, w, h, r) {
  for (let y = 0; y < h; y++) {
    const from = y * w, to = from + w - 1;
    let sum = src[from] * r;
    for (let i = 0; i <= r; i++) sum += src[Math.min(from + i, to)];
    for (let i = from; i <= to; i++) {
      out[i] = sum / (2 * r + 1);
      sum += src[i + r + 1 > to ? to : i + r + 1] - src[i - r < from ? from : i - r];
    }
  }
}
// Whole rows at a time: much faster than walking down each column.
function blurColumns(src, out, w, h, r) {
  const sum = new Float64Array(w), last = (h - 1) * w;
  for (let k = -r; k <= r; k++) { const row = Math.min(Math.max(k, 0), h - 1) * w; for (let x = 0; x < w; x++) sum[x] += src[row + x]; }
  for (let y = 0; y < h; y++) {
    const row = y * w, add = Math.min(row + (r + 1) * w, last), drop = Math.max(row - r * w, 0);
    for (let x = 0; x < w; x++) { out[row + x] = sum[x] / (2 * r + 1); sum[x] += src[add + x] - src[drop + x]; }
  }
}
function blur(src, w, h, r, passes = 2) {
  const a = Float64Array.from(src), b = new Float64Array(src.length);
  for (let n = 0; n < passes; n++) { blurRows(a, b, w, h, r); blurColumns(b, a, w, h, r); }
  return a;
}
const maskOf = (n, test) => { const m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = test(i) ? 1 : 0; return m; };
const erode = (m, w, h, r) => { const b = blur(m, w, h, r, 1); return maskOf(m.length, i => b[i] > 0.9999); };
const dilate = (m, w, h, r) => { const b = blur(m, w, h, r, 1); return maskOf(m.length, i => b[i] > 1e-4); };
function flood(m, w, h, seeds) {
  const out = new Uint8Array(m.length), queue = new Int32Array(m.length);
  let start = 0, end = 0;
  const push = i => { if (m[i] && !out[i]) { out[i] = 1; queue[end++] = i; } };
  seeds.forEach(push);
  while (start < end) {
    const i = queue[start++], x = i % w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (i >= w) push(i - w);
    if (i < m.length - w) push(i + w);
  }
  return out;
}
function fillHoles(m, w, h) {
  const border = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) border.push(y * w, y * w + w - 1);
  const outside = flood(maskOf(m.length, i => !m[i]), w, h, border);
  return maskOf(m.length, i => !outside[i]);
}
// Mean colour of the masked pixels around each pixel, looking further away where none is close.
function localColour(planes, mask, w, h, r) {
  const n = mask.length, out = planes.map(() => new Float32Array(n)), done = new Uint8Array(n);
  let near;
  for (const q of [r, r * 3, r * 9]) {
    const weight = blur(mask, w, h, q, 1), sums = planes.map(p => blur(p.map((v, i) => v * mask[i]), w, h, q, 1));
    near ??= weight;
    for (let i = 0; i < n; i++) if (!done[i] && weight[i] > 1e-3) { done[i] = 1; sums.forEach((s, c) => { out[c][i] = s[i] / weight[i]; }); }
  }
  return { colour: out, near };
}

export function segment({ data, width: w, height: h }) {
  const n = w * h, rgb = [0, 1, 2].map(c => Float32Array.from({ length: n }, (_, i) => data[i * 4 + c]));
  const L = Float32Array.from({ length: n }, (_, i) => luminance(rgb[0][i], rgb[1][i], rgb[2][i]));
  const warm = Float32Array.from({ length: n }, (_, i) => rgb[0][i] - rgb[2][i]);
  const opaque = maskOf(n, i => data[i * 4 + 3] > 128);
  const problems = [], quality = {};
  // References come from the photo itself: cloth from the chest, skin from clearly warmer pixels.
  const chest = [];
  for (let y = Math.floor(h * 0.38); y < h * 0.6; y++) for (let x = Math.floor(w * 0.4); x < w * 0.6; x++) chest.push(y * w + x);
  const clothWarm = percentile(chest.map(i => warm[i]), 0.5), clothLight = percentile(chest.map(i => L[i]), 0.5);
  const skin = [];
  for (let i = 0; i < n; i++) if (opaque[i] && warm[i] > Math.max(18, clothWarm + 22)) skin.push(warm[i]);
  if (!skin.length) return { ok: false, problems: ['no skin found'], quality };
  const skinWarm = percentile(skin, 0.25), cut = clothWarm + 0.5 * (skinWarm - clothWarm);
  const cloth = maskOf(n, i => opaque[i] && warm[i] < cut && L[i] > 0.42 * clothLight);
  let shirt = dilate(flood(erode(cloth, w, h, 1), w, h, [Math.floor(h / 2) * w + (w >> 1)]), w, h, 1).map((v, i) => v & cloth[i]);
  const filled = fillHoles(shirt, w, h);
  let holes = 0, shirtArea = 0;
  shirt = shirt.map((v, i) => { const f = filled[i] & opaque[i]; shirtArea += f; holes += f && !v; return f; });
  const dark = maskOf(n, i => opaque[i] && L[i] < 0.42 * clothLight && warm[i] < cut && i > n * 0.6);
  const seeds = [0.9, 0.95].flatMap(y => [0.4, 0.6].map(x => Math.floor(h * y) * w + Math.floor(w * x)));
  let shorts = dilate(flood(erode(dark, w, h, 1), w, h, seeds), w, h, 1).map((v, i) => v & dark[i]);
  shorts = fillHoles(shorts, w, h).map((v, i) => v & opaque[i] & (1 - shirt[i]));

  // Automatic acceptance checks: a photo off the baseline must be refused, never recoloured badly.
  let body = 0, shortsArea = 0, same = 0, either = 0;
  for (let i = 0; i < n; i++) {
    const m = shirt[i - (i % w) + w - 1 - (i % w)];
    body += opaque[i]; shortsArea += shorts[i]; same += shirt[i] & m; either += shirt[i] | m;
  }
  const hem = new Float32Array(w);
  for (let x = 0; x < w; x++) for (let y = h - 1; y > 0; y--) if (shirt[y * w + x]) { hem[x] = y; break; }
  let under = 0, columns = 0, jump = 0;
  for (let x = Math.floor(w * 0.36); x < w * 0.64; x++) {
    columns++; under += shorts[Math.min(hem[x] + 8, h - 1) * w + x];
    jump = Math.max(jump, Math.abs(hem[x + 1] - hem[x]));
  }
  Object.assign(quality, { shirtShare: shirtArea / body, shortsShare: shortsArea / body, symmetry: same / either, shortsUnderHem: under / columns, hemJump: jump, holes: holes / shirtArea, clothVsSkin: skinWarm - clothWarm });
  if (!(quality.shirtShare > 0.3 && quality.shirtShare < 0.62)) problems.push('shirt size');
  if (!(quality.shortsShare > 0.06 && quality.shortsShare < 0.25)) problems.push('shorts size');
  if (!(quality.symmetry >= 0.8)) problems.push('symmetry');
  if (!(quality.shortsUnderHem >= 0.98)) problems.push('hem not on dark shorts');
  if (!(jump <= 4)) problems.push('hem broken');
  if (!(quality.holes <= 0.01)) problems.push('holes');
  if (!(quality.clothVsSkin >= 25)) problems.push('cloth too close to skin');
  if (problems.length) return { ok: false, problems, quality };

  // Soft borders: how much cloth each border pixel holds, from the clean colours on its two sides.
  const R = 2, core = m => { const e = erode(maskOf(n, i => m[i] || !opaque[i]), w, h, R); return maskOf(n, i => e[i] && m[i]); };
  const other = maskOf(n, i => opaque[i] && !shirt[i] && !shorts[i]);
  const core1 = core(shirt), core2 = core(shorts), inner = core(other);
  // Specks of shaded cloth left between arm and body are not skin.
  const solid = dilate(erode(inner, w, h, 3), w, h, 5), core0 = inner.map((v, i) => v & solid[i]);
  const matte = (own, mask, rest) => {
    const F = localColour(rgb, own, w, h, 5), B = localColour(rgb, rest, w, h, 5), near = dilate(mask, w, h, R + 1);
    const m = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      if (own[i]) { m[i] = 1; continue; }
      if (!near[i] || !opaque[i]) continue;
      // Nothing else close by: a pixel the mask missed still belongs to the cloth when it has its colour.
      if (B.near[i] <= 1e-3) { m[i] = mask[i] || (F.near[i] > 1e-3 && rgb.every((plane, c) => Math.abs(plane[i] - F.colour[c][i]) < 40)) ? 1 : 0; continue; }
      let dot = 0, len = 0;
      for (let c = 0; c < 3; c++) { const d = F.colour[c][i] - B.colour[c][i]; dot += (rgb[c][i] - B.colour[c][i]) * d; len += d * d; }
      m[i] = clamp((dot / Math.max(len, 1) - 0.06) / 0.88);
    }
    return { m, F: F.colour };
  };
  const a = matte(core1, shirt, maskOf(n, i => core2[i] | core0[i])), b = matte(core2, shorts, maskOf(n, i => core1[i] | core0[i]));
  const behind = localColour(rgb, core0, w, h, 5), skinNear = blur(core0, w, h, 3, 1);
  const nearShirt = dilate(shirt, w, h, 6), nearShorts = dilate(core2, w, h, 6);
  const nearCollar = dilate(shirt, w, h, Math.max(6, Math.round(w * 0.02)));
  const rimShirt = blur(shirt, w, h, 2, 1), rimShorts = blur(shorts, w, h, 2, 1), rimAll = blur(opaque, w, h, 2, 1);
  let neckBottom = 0;
  while (neckBottom < h && !shirt[neckBottom * w + (w >> 1)]) neckBottom++;
  for (let i = 0; i < n; i++) {
    if (opaque[i]) {
      // Narrow dark strands beside the neck may be too small to survive the clean-skin
      // erosion. They are still hair, not the shaded shirt behind them.
      const x = i % w, y = (i - x) / w;
      const neckEdge = Math.abs(x - (w >> 1)) < w * 0.25 && y <= neckBottom && y >= neckBottom - w * 0.1;
      const darkNeckEdge = neckEdge && L[i] < clothLight * 0.5;
      // Tiny pale fragments of the collar can be isolated by hair and lost by erosion.
      // Only recover pixels much closer in colour to the shirt than to the skin.
      const paleNeckEdge = neckEdge && !shirt[i] && nearCollar[i] && L[i] > clothLight * 0.6 &&
        Math.abs(warm[i] - clothWarm) < (skinWarm - clothWarm) * 0.5;
      // Slivers with no clean skin nearby (armpit) are shaded cloth.
      if (darkNeckEdge) a.m[i] = 0;
      else if (paleNeckEdge) a.m[i] = Math.max(a.m[i], 0.5, smooth(0.6, 0.85, L[i] / clothLight));
      else if (!core1[i] && !core2[i] && skinNear[i] <= 1e-3 && nearShirt[i] && !nearShorts[i]) { a.m[i] = 1; b.m[i] = 0; }
    } else if (data[i * 4 + 3]) {
      a.m[i] = clamp(rimShirt[i] / Math.max(rimAll[i], 1e-3)); b.m[i] = clamp(rimShorts[i] / Math.max(rimAll[i], 1e-3));
    }
    // Rounding leftovers are no cloth.
    if (a.m[i] < 1e-3) a.m[i] = 0;
    if (b.m[i] < 1e-3) b.m[i] = 0;
    const t = a.m[i] + b.m[i];
    if (t > 1) { a.m[i] /= t; b.m[i] /= t; }
  }
  const lightOf = (own, F) => Float32Array.from({ length: n }, (_, i) => own[i] ? L[i] : luminance(F[0][i], F[1][i], F[2][i]));
  const result = { ok: true, problems, quality, w, h, data, rgb, shirt: a.m, shorts: b.m, shirtMask: shirt, core1, core2, hem,
    shirtLight: lightOf(core1, a.F), shortsLight: lightOf(core2, b.F), shortsColour: b.F, behind: behind.colour, skinNear };
  result.surface = surface(result);
  return result;
}

// Cloth bends but never tears: weaken the slide wherever it changes too fast between neighbours.
function calm(field, w, h) {
  const steep = new Float32Array(field.length), r = Math.max(2, Math.round(w * 0.012));
  for (let i = w; i < field.length - w; i++) steep[i] = Math.max(Math.abs(field[i + 1] - field[i - 1]), Math.abs(field[i + w] - field[i - w])) / 2;
  const near = blur(steep.map(v => v ** 4), w, h, r).map(v => (Math.max(v, 0) * 3) ** 0.25);
  const keep = blur(near.map(v => Math.min(1, 0.42 / Math.max(v, 1e-6))), w, h, r);
  return field.map((v, i) => v * keep[i]);
}

// How far folds bend the pattern (1 = strongest) and how wide the bends are, as a share of the width.
const BEND = 0.3, BEND_WIDTH = 0.022;

// Body geometry: a torso cylinder, two sleeve cylinders and the folds read from the photo's own light.
function surface({ w, h, data, shirtMask, shirt, shirtLight: light, core1, hem }) {
  const n = w * h, row = new Float32Array(h).fill(NaN), left = new Float32Array(h), right = new Float32Array(h);
  const middle = w >> 1;
  for (let y = 0; y < h; y++) {
    if (!shirtMask[y * w + middle]) continue;
    let l = middle, r = middle;
    while (l > 0 && shirtMask[y * w + l - 1]) l--;
    while (r < w - 1 && shirtMask[y * w + r + 1]) r++;
    left[y] = l; right[y] = r; row[y] = 1;
  }
  hem = hemCurve(hem, w, h);
  const hemY = Math.round(hem[middle]), reach = w * 0.02;
  // Going up from the hem, the torso edge jumps outwards where the sleeve joins it.
  const joint = edge => { let y = Math.round(hemY - h * 0.08); while (y > h * 0.3 && Math.abs(edge[y - 1] - edge[y]) < reach) y--; return y; };
  const yl = joint(left), yr = joint(right), pit = Math.round((yl + yr) / 2);
  const side = (edge, y) => { let s = 0; for (let k = 2; k < 12; k++) s += edge[y + k] / 10; return s; };
  const pl = side(left, yl), pr = side(right, yr), half = (pr - pl) / 2, centre = (pl + pr) / 2;
  let top = 0; while (top < h && !shirtMask.subarray(top * w, top * w + w).some(Boolean)) top++;
  // Shoulder seams: choose the curve that best follows the visible dark/light stitching line.
  const detail = blur(light, w, h, 2, 1), wide = blur(light, w, h, 7, 1);
  // Both shoulders share one shape: people stand frontally, so uneven seams are reading errors.
  const bothSeams = sides => {
    let best = null;
    for (let spread = 1.08; spread <= 1.4; spread += 0.02) for (let bow = 0; bow <= 0.16; bow += 0.02) {
      const lines = sides.map(([px, py, dir]) => y => { const t = clamp((py - y) / (py - top - h * 0.05), 0, 1.3); return px + dir * half * ((spread - 1) * t ** 1.5 - bow * 4 * t * (1 - Math.min(t, 1))); });
      let score = 0, count = 0;
      lines.forEach((at, k) => { for (let y = Math.round(top + h * 0.07); y < sides[k][1] - h * 0.04; y += 2) { const i = y * w + Math.round(at(y)); if (core1[i]) { score += Math.abs(detail[i] - wide[i]); count++; } } });
      score = score / Math.max(count, 1) - Math.abs(spread - 1.24) * 4 - bow * 6;
      if (!best || score > best.score) best = { score, lines };
    }
    return best.lines;
  };
  const [seamL, seamR] = bothSeams([[pl, yl, -1], [pr, yr, 1]]);
  const edges = [left, right].map((edge, k) => {
    const limit = k ? yr : yl, own = Float32Array.from({ length: h }, (_, y) => y < limit + 4 ? edge[limit + 4] : edge[Math.min(y, Math.round(hem[Math.round(k ? pr - 14 : pl + 14)]) - 4)]);
    return blur(own, 1, h, Math.round(h * 0.02), 2);
  });
  // The pattern hangs from a straight middle line, collar to hem, and both sides mirror each other:
  // printed cloth does not lean with an uneven shoulder. The width follows the body's own outline
  // (chest, waist, hips), read on both sides together and smoothed, so lines curve with it but never wobble.
  const collar = [];
  for (let y = top; y < h && !shirtMask[y * w + middle]; y++) {
    let l = middle, r = middle;
    while (l > 0 && !shirtMask[y * w + l]) l--;
    while (r < w - 1 && !shirtMask[y * w + r]) r++;
    if (l > 0 && r < w - 1) collar.push((l + r) / 2);
  }
  const low = Math.round(hemY - h * 0.05), hemMid = (edges[0][low] + edges[1][low]) / 2, hemHalf = (edges[1][low] - edges[0][low]) / 2;
  const collarMid = collar.length ? percentile(collar, 0.5) : hemMid;
  const axis = y => hemMid + (collarMid - hemMid) * clamp((low - y) / (low - top), 0, 1);
  const first = pit + Math.round(h * 0.03), widths = Float32Array.from({ length: h }, (_, y) => { const k = clamp(y, first, low); return (edges[1][k] - edges[0][k]) / 2; });
  const outline = blur(widths, 1, h, Math.round(h * 0.022), 3), spanAt = y => outline[Math.round(clamp(y, 0, h - 1))];
  // Seen from the front, a level line around the body is an arc: deepest at the hem, softer at the chest.
  const sag = t => (1 - Math.sqrt(1 - (clamp(t, -1, 1) * 0.92) ** 2)) / (1 - Math.sqrt(1 - 0.92 ** 2));
  const near = t => (hem[Math.round(hemMid - t * hemHalf)] + hem[Math.round(hemMid + t * hemHalf)]) / 2;
  const depth = clamp((hem[middle] - near(0.75)) / sag(0.75), w * 0.03, w * 0.055);
  const bend = (t, y) => depth * sag(t) * (0.6 + 0.4 * smooth(top, hemY, y));
  // Row where a level line of the chest (v up from the hem) reaches the shoulder seam on each side.
  const seamRow = (side, v) => { const seamAt = [seamL, seamR][side]; let y = v + hem[middle]; for (let k = 0; k < 4; k++) y = v + hem[middle] - bend((seamAt(y) - axis(y)) / spanAt(y), y); return y; };
  // Sleeve axis: from the middle of the shoulder seam to the middle of the cuff.
  const sleeve = (px, py, dir, seamAt) => {
    let ox = middle, oy = 0;
    for (let y = top; y < py + h * 0.05; y++) for (let x = 0; x < w; x++) if (shirtMask[y * w + x] && (x - ox) * dir >= 0 && (x - px) * dir > 0) { ox = x; oy = y; }
    const cx = (ox + px) / 2, cy = (oy + py) / 2, sy = top + (py - top) * 0.42, sx = seamAt(sy);
    const len = Math.hypot(cx - sx, cy - sy), ax = (cx - sx) / len, ay = (cy - sy) / len;
    return { cx, cy, ax, ay, half: Math.abs((ox - px) * ay - (oy - py) * ax) / 2 };
  };
  const sl = sleeve(pl, yl, -1, seamL), sr = sleeve(pr, yr, 1, seamR);
  // Folds: brightness relative to the surrounding cloth, plus the direction across each fold.
  const weight = Float32Array.from(core1, v => Math.max(v, 1e-3));
  const around = r => { const a = blur(light.map((v, i) => v * weight[i]), w, h, r), b = blur(weight, w, h, r); return a.map((v, i) => v / b[i]); };
  const base = around(Math.round(w * 0.036)), fine = around(Math.max(1, Math.round(w * 0.004))), mid = around(Math.round(w * 0.009));
  const xx = new Float32Array(n), yy = new Float32Array(n), xy = new Float32Array(n), dx = new Float32Array(n);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; if (!core1[i]) continue;
    const gx = mid[i + 1] - mid[i - 1], gy = mid[i + w] - mid[i - w];
    xx[i] = gx * gx; yy[i] = gy * gy; xy[i] = gx * gy; dx[i] = gx;
  }
  const q = Math.round(w * 0.012), jxx = blur(xx, w, h, q), jyy = blur(yy, w, h, q), jxy = blur(xy, w, h, q), slope = blur(dx, w, h, Math.round(w * 0.006));
  const inside = blur(shirt, w, h, Math.round(w * 0.008)), unit = w / 768;
  const U = new Float32Array(n), V = new Float32Array(n), part = new Int8Array(n), round = new Float32Array(n), fold = new Float32Array(n);
  // Flat picture coordinates around the middle of the hem, for lines that must stay straight.
  const FX = new Float32Array(n), FY = new Float32Array(n);
  const white = percentile(Array.from(light).filter((_, i) => core1[i]), 0.9);
  // Cloth slides across each fold: light comes from above, so bright folds face up and dark ones down.
  let slideX = new Float32Array(n), slideY = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    if (!shirt[i]) continue;
    const relief = clamp((mid[i] - base[i]) / (0.09 * base[i]), -1.6, 1.6), energy = jxx[i] + jyy[i] + 0.6;
    const safe = clamp(inside[i] * 2 - 1);
    slideX[i] = safe * unit * (24 * relief * 2 * jxy[i] / energy + clamp(slope[i] * 6, -14, 14));
    slideY[i] = safe * unit * 17 * relief * (0.25 + 0.75 * jyy[i] / energy);
  }
  [slideX, slideY] = [slideX, slideY].map(field => calm(blur(field.map(v => v * BEND), w, h, Math.max(1, Math.round(w * BEND_WIDTH))), w, h));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!shirt[i]) continue;
    const sx = slideX[i], sy = slideY[i];
    const X = x + sx, Y = y + sy;
    FX[i] = X - axis(Y); FY[i] = Y - hem[middle];
    const arm = y < pit + h * 0.04 && x < seamL(y) ? -1 : y < pit + h * 0.04 && x > seamR(y) ? 1 : 0;
    part[i] = arm;
    if (arm) {
      const s = arm < 0 ? sl : sr, t = ((X - s.cx) * s.ay - (Y - s.cy) * s.ax) / (s.half * 1.06), c = clamp(t, -1, 1) * 0.94;
      U[i] = Math.asin(c) * s.half * 1.06 * 0.9; V[i] = (X - s.cx) * s.ax + (Y - s.cy) * s.ay;
      const c0 = clamp(((x - s.cx) * s.ay - (y - s.cy) * s.ax) / (s.half * 1.06), -1, 1) * 0.94; round[i] = Math.sqrt(1 - c0 * c0);
    } else {
      const up = clamp((pit - y) / (pit - top)), l = y < pit ? edges[0][y] + (seamL(y) - edges[0][y]) * smooth(0, 0.35, up) : edges[0][y], r = y < pit ? edges[1][y] + (seamR(y) - edges[1][y]) * smooth(0, 0.35, up) : edges[1][y];
      const mid0 = (l + r) / 2, hw = (r - l) / 2, k = 0.95 - 0.25 * smooth(0, 0.5, up);
      const c0 = clamp((x - mid0) / hw, -1, 1) * k;
      // Past the cylinder's side (shoulders) the last band simply carries on up to the seam.
      const t = (X - axis(Y)) / spanAt(Y), d = Math.abs(t), K = 0.88, edge = 0.92;
      const arc = d < edge ? Math.asin(d * K) : Math.asin(edge * K) + (d - edge) * K / Math.sqrt(1 - (edge * K) ** 2);
      U[i] = Math.sign(t) * arc / Math.asin(K) * half * 1.12;
      V[i] = Y + bend(t, y) - hem[middle];
      // Close to the hem the pattern follows the real edge, so no sliver of another colour shows along it.
      const hold = smooth(h * 0.12, 0, hem[x] - y);
      if (hold) V[i] = Math.min(V[i] + (y - hem[x] - V[i]) * hold, -1.5 * unit);
      round[i] = Math.sqrt(1 - c0 * c0);
    }
    fold[i] = (fine[i] - base[i]) / base[i];
  }
  const grain = Float32Array.from(light, (v, i) => core1[i] ? (v - fine[i]) / base[i] : 0);
  const trims = borders({ w, h, data, light, shirt, shirtMask, hem, part, U, V, top, middle, sleeves: [sl, sr] });
  return { w, U, V, FX, FY, part, round, fold, grain, base, white, half, length: hemY - top, seam: [seamL, seamR], seamRow, pit, unit, sleeves: [sl, sr], top, hemY, ...trims };
}

// Distance in pixels from the neck opening, the cuff and the hem, for ribbed collars and coloured edges.
function borders({ w, h, data, light, shirt, shirtMask, hem, part, U, V, top, middle, sleeves }) {
  const n = w * h, far = 1e3, collar = new Float32Array(n).fill(far), cuff = new Float32Array(n).fill(far), lower = new Float32Array(n).fill(far);
  const rim = [];
  let y = top;
  for (; y < h && !shirtMask[y * w + middle]; y++) {
    let l = middle, r = middle;
    while (l > 0 && !shirtMask[y * w + l]) l--;
    while (r < w - 1 && !shirtMask[y * w + r]) r++;
    if (l > 0 && r < w - 1) {
      // Hair at the neck can make the opening appear wider. If dark hair touches the
      // cloth, find the neck just inside it instead of treating the hair as the rim.
      const centre = (y * w + middle) * 4, centreLight = luminance(data[centre], data[centre + 1], data[centre + 2]);
      const warmth = Math.max(10, (data[centre] - data[centre + 2]) * 0.3);
      const neck = x => { const i = (y * w + x) * 4; return data[i + 3] > 128 && data[i] - data[i + 2] >= warmth && luminance(data[i], data[i + 1], data[i + 2]) >= centreLight * 0.6; };
      const edge = (at, dir) => {
        const i = (y * w + at + dir * 2) * 4;
        if (luminance(data[i], data[i + 1], data[i + 2]) >= centreLight * 0.8) return at;
        const limit = Math.min(Math.round(w * 0.05), Math.abs(middle - at) - 3);
        for (let d = 2; d < limit; d++) if (neck(at + dir * d) && neck(at + dir * (d + 1))) return at + dir * (d - 0.5);
        return at;
      };
      rim.push([edge(l, 1) + 0.5, y], [edge(r, -1) - 0.5, y]);
    }
  }
  for (let x = middle - Math.round(w * 0.06); x < middle + w * 0.06; x++) {
    let k = y;
    // The opening can extend below its centre on one side. Include that part of the rim instead
    // of leaving a gap that cuts a notch into the middle of the coloured collar.
    while (k < Math.min(h, y + w * 0.025) && !shirtMask[k * w + x]) k++;
    if (k >= h || !shirtMask[k * w + x]) continue;
    while (k > top && shirtMask[(k - 1) * w + x]) k--;
    if (k >= 2 && data[((k - 2) * w + x) * 4 + 3] > 250) rim.push([x, k - 0.5]);
  }
  // Read the seam below the middle of the neck. A fixed-width band can stop short of the real
  // stitching, leaving an indentation in the middle. If no clear groove is visible, retain the default.
  const centreRim = rim.filter(([x, py]) => Math.abs(x - middle) < w * 0.04 && py >= y - w * 0.025);
  const row = d => centreRim.reduce((sum, [x, py]) => sum + light[Math.round(py + d) * w + Math.round(x)], 0) / centreRim.length;
  const step = Math.max(1, Math.round(w * 0.005));
  let collarBand = w * 0.021, contrast = 0;
  if (centreRim.length >= w * 0.02) for (let d = Math.max(step + 1, Math.round(w * 0.015)); d <= Math.round(w * 0.04); d++) {
    const groove = (row(d - step) + row(d + step)) / 2 - row(d);
    if (groove > Math.max(contrast, row(d) * 0.006)) { contrast = groove; collarBand = d + 0.5; }
  }
  const size = Math.round(w * 0.05), xs = rim.map(v => v[0]), x0 = Math.min(...xs) - size, x1 = Math.max(...xs) + size;
  // Soft cloth pixels can extend above the first fully detected shirt row, especially
  // where hair separates a narrow visible piece of collar from the rest of the shirt.
  if (rim.length) for (let j = Math.max(0, top - size); j < Math.min(h, y + size); j++) for (let x = Math.max(0, Math.floor(x0)); x < Math.min(w, x1); x++) {
    const i = j * w + x; if (!shirt[i]) continue;
    let best = far * far;
    for (const [px, py] of rim) { const d = (px - x) ** 2 + (py - j) ** 2; if (d < best) best = d; }
    collar[i] = Math.sqrt(best);
  }
  // Each cuff is a smooth curve through the outermost cloth of its sleeve.
  sleeves.forEach((s, k) => {
    const arm = k ? 1 : -1, bins = new Map();
    for (let i = 0; i < n; i++) if (part[i] === arm && shirtMask[i]) { const b = Math.round(U[i] / 3); if (!bins.has(b) || bins.get(b) < V[i]) bins.set(b, V[i]); }
    const points = [...bins].map(([b, v]) => [b * 3 / s.half, v]).filter(([u]) => Math.abs(u) < 0.9);
    const curve = polynomial(points, 2);
    // Sleeve height is counted from that curve, so hoops run parallel to the cuff.
    s.height = (u, v) => v - curve(clamp(u / s.half, -1.1, 1.1));
    s.length = 1;
    for (let i = 0; i < n; i++) if (part[i] === arm) s.length = Math.max(s.length, -s.height(U[i], V[i]));
    for (let i = 0; i < n; i++) if (part[i] === arm) { V[i] = s.height(U[i], V[i]); cuff[i] = Math.max(0, -V[i]); }
  });
  for (let i = 0; i < n; i++) if (shirt[i] && !part[i]) lower[i] = Math.max(0, hem[i % w] - Math.floor(i / w));
  return { collar, collarBand, cuff, lower, hemBand: stitching(light, hem, w, h) * HEM_BAND };
}

// The hem as one smooth curve from side to side. The rounded corners do not count: there the lowest
// cloth of a column is already the side of the shirt, so the curve is carried on from the rest.
function hemCurve(hem, w, h) {
  const middle = w >> 1, corner = Math.round(w * 0.01);
  let l = middle, r = middle;
  while (l > 0 && hem[l - 1] > hem[middle] - h * 0.06) l--;
  while (r < w - 1 && hem[r + 1] > hem[middle] - h * 0.06) r++;
  const centre = (l + r) / 2, half = (r - l) / 2, points = [];
  for (let x = l + corner; x <= r - corner; x++) points.push([(x - centre) / half, hem[x]]);
  const curve = polynomial(points, 4), at = x => curve(clamp((x - centre) / half, -1, 1));
  const rest = blur(Float32Array.from({ length: w }, (_, x) => { const k = clamp(x, l + corner, r - corner); return hem[k] - at(k); }), w, 1, Math.round(w * 0.012));
  return Float32Array.from({ length: w }, (_, x) => at(x) + rest[x]);
}

// The coloured hem band is a third taller than the sewn hem, by the owner's choice.
const HEM_BAND = 1.33;

// Height of the hem's own stitching: a dark groove with a bright ridge right above it, all along the shirt.
function stitching(light, hem, w, h) {
  const row = d => { let sum = 0, count = 0; for (let x = Math.round(w * 0.32); x < w * 0.68; x++) { sum += light[Math.round(hem[x] - d) * w + x]; count++; } return sum / count; };
  let best = 0, band = w * 0.019;
  for (let d = Math.round(w * 0.014); d <= w * 0.03; d++) { const rise = row(d + w * 0.0026) / row(d) - 1; if (rise > Math.max(best, 0.02)) { best = rise; band = d + 0.5; } }
  return band;
}

// Least-squares polynomial v(u).
function polynomial(points, degree) {
  const n = degree + 1, m = Array.from({ length: n }, (_, r) => [...Array.from({ length: n }, (_, c) => points.reduce((s, [u]) => s + u ** (r + c), r === c ? 1e-6 : 0)), points.reduce((s, [u, v]) => s + v * u ** r, 0)]);
  for (let p = 0; p < n; p++) for (let r = 0; r < n; r++) if (r !== p) { const f = m[r][p] / m[p][p]; for (let c = p; c <= n; c++) m[r][c] -= f * m[p][c]; }
  const factors = m.map((r, i) => r[n] / r[i]);
  return u => factors.reduceRight((sum, k) => sum * u + k, 0);
}

const parse = hex => { if (!/^#[0-9a-f]{6}$/i.test(hex)) throw Error('Invalid colour'); return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); };
// Same names and rules as the 2D kit maker. Each entry prepares a function that says how much of the
// second colour a point of cloth has (0..1); u runs across the chest, v up from the hem (negative).
// Height on a sleeve (up from the cuff, negative) of the cloth that touches the chest at row y of the shoulder seam.
const across = (s, side, y) => {
  const k = s.sleeves[side], x = s.seam[side](y), c = clamp(((x - k.cx) * k.ay - (y - k.cy) * k.ax) / (k.half * 1.06), -1, 1) * 0.94;
  return k.height(Math.asin(c) * k.half * 0.954, (x - k.cx) * k.ax + (y - k.cy) * k.ay);
};
// Carries a chest measure on past a shoulder seam: the slope it has on the cloth just inside the seam.
const beyond = (s, side, measure, near) => {
  const points = [], dir = side ? -1 : 1, deep = Math.round(s.half * 0.3);
  for (let y = s.top; y < s.pit; y++) for (let k = 3; k < deep; k++) {
    const x = Math.round(s.seam[side](y)) + dir * k, i = y * s.w + x; if (s.part[i] || !(s.round[i] > 0)) continue;
    const m = measure(s.U[i], s.V[i]); if (Math.abs(m) < near) points.push([x, y, m]);
  }
  if (points.length < 20) return () => Infinity;
  const mean = [0, 1, 2].map(c => points.reduce((t, p) => t + p[c], 0) / points.length), sum = (a, b) => points.reduce((t, p) => t + (p[a] - mean[a]) * (p[b] - mean[b]), 0);
  const xx = sum(0, 0), xy = sum(0, 1), yy = sum(1, 1), xm = sum(0, 2), ym = sum(1, 2), det = xx * yy - xy * xy || 1;
  const a = (xm * yy - ym * xy) / det, b = (ym * xx - xm * xy) / det;
  const plane = (x, y) => mean[2] + a * (x - mean[0]) + b * (y - mean[1]);
  // Row by row, start from the value the chest really has at the seam, so the two sides always meet.
  const gap = []; let first = -1, last = -1;
  for (let y = s.top; y < s.pit; y++) {
    let total = 0, count = 0;
    for (let k = 3; k < 9; k++) { const x = Math.round(s.seam[side](y)) + dir * k, i = y * s.w + x; if (!s.part[i] && s.round[i] > 0) { total += measure(s.U[i], s.V[i]) - plane(x, y); count++; } }
    if (count > 3) { gap[y] = total / count; if (first < 0) first = y; last = y; }
  }
  const at = y => { y = clamp(y, first, last); while (gap[y] === undefined) y--; return gap[y]; };
  return (x, y) => first < 0 ? plane(x, y) : plane(x, y) + (at(y - 3) + at(y) + at(y + 3)) / 3;
};
// Chest height of the cloth on a sleeve: going round the arm, the rows of the chest carry on in a straight line over the
// seam, so one pattern can be read on both sides and every edge meets, whatever its width.
const chestRow = (s, side) => {
  const from = s.top + s.length * 0.12, rows = Array.from({ length: 20 }, (_, k) => s.length * (-0.88 + k * 0.02)).map(v => [s.seamRow(side, v), v]).filter(([y]) => y >= from && y <= s.pit);
  const line = polynomial(rows.map(([y, v]) => [across(s, side, y) / s.length, v / s.length]), 1);
  return v => line(v / s.length) * s.length;
};
// The same height for every point of the shirt. Shorts have no sleeves to line up.
const rows = s => { if (!s.sleeves.length) return Object.assign(v => v, { cuff: () => 0 }); const arm = [0, 1].map(side => chestRow(s, side)); return Object.assign((v, part) => part ? arm[part < 0 ? 0 : 1](v) : v, { cuff: part => arm[part < 0 ? 0 : 1](0) }); };
const alternate = (x, share) => share - Math.abs(((x % 2) + 2) % 2 - 1);
// The least cloth worth a colour of its own at a collar, a cuff or a hem; bands thinner than that count by their own size.
const sliver = (s, unit = Infinity) => Math.min(s.length * 0.05, unit * 0.6);
// Where a pile of stripes stops before `end`, so no sliver of a further band shows at a collar, a cuff or a hem:
// that little cloth takes the colour of the band before it, unless that band is thinner still.
const lastBand = (end, share, unit, least) => {
  const before = shift => 2 * Math.floor((end + shift - 1) / 2) + 1 - shift, leaves = before(-share), enters = before(share);
  const edge = Math.max(leaves, enters), band = 2 * (leaves > enters ? share : 1 - share), left = end - edge;
  return left * unit < least && left <= band ? edge - band / 2 : end;
};
// Distance from the straight line that falls from one shoulder to the opposite hip; `lean` widens it.
const slant = (s, lean, mirror = false) => {
  const dx = s.half * lean, dy = s.length, size = Math.hypot(dx, dy), sign = mirror ? -1 : 1;
  return i => (sign * s.FX[i] * dy - (s.FY[i] + s.length * 0.5) * dx) / size;
};
// A coloured band divided lengthwise into adjacent equal-colour strips.
const splitStripes = parts => (s, { stripes, width, component = 1 }, soft) => {
  const share = width / 100, coords = verticalCoordinates(s, { stripes, width }, share);
  return (u, v, part) => {
    const { x: position, size: a } = coords(u, v, part);
    const x = ((position % 2 + 3) % 2) - 1, step = 2 * share / parts;
    const lo = -share + (component - 1) * step, hi = lo + step;
    return soft(Math.min(x - lo, hi - x) * a);
  };
};
// Shared positioning keeps decorative outlines aligned with every torso and sleeve stripe.
const verticalCoordinates = (s, { stripes, width }, evenPhase = 1 - width / 100) => {
    const span = s.half * 2.24, unit = span / stripes;
    // Sleeves carry the nearest whole number of similar bands (odd or even, at least 2) and start with the colour the chest does not end with.
    const arm = s.sleeves.map(k => { const full = k.half * 2.33, count = Math.max(2, Math.round(full / unit)); return { size: full / count, count }; });
    const phase = stripes % 2 ? 0 : evenPhase;
    const shift = ((stripes - 1) / 2) % 2 ? 0 : 1;
    // Even counts meet at the centre, so opposite sides of the chest have opposite colours.
    const armShift = part => stripes % 2 ? shift : (stripes / 2 + (part < 0 ? 1 : 0)) % 2 ? 0 : 1;
    const sleevePhase = (part, count) => {
      const base = armShift(part);
      return count % 2 ? base : ((base + count / 2 + (part > 0 ? 1 : 0)) % 2 ? -evenPhase : evenPhase);
    };
    return (u, v, part) => {
      if (!part) return { x: u / unit + phase, size: unit, torsoU: u, phase };
      const { size, count } = arm[part < 0 ? 0 : 1];
      return { x: u / size + sleevePhase(part, count), size, torsoU: u, phase };
    };
};
// Signed distance to a closed 2D polygon (> 0 inside, < 0 outside).
function sdPoly(x, y, pts) {
  let d = Infinity, inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    const ex = xj - xi, ey = yj - yi, wx = x - xi, wy = y - yi;
    const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1));
    const bx = wx - ex * t, by = wy - ey * t;
    d = Math.min(d, bx * bx + by * by);
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return (inside ? 1 : -1) * Math.sqrt(d);
}
// Decode a 1-bit RLE-encoded motif stencil lazily and sample with bilinear smoothing.
const STENCIL_CACHE = new Map();
function decodeStencil(key, b64, w, h = w) {
  let mask = STENCIL_CACHE.get(key);
  if (mask) return mask;
  const bin = atob(b64), total = w * h;
  mask = new Uint8Array(total);
  let pos = 0, val = 0, idx = 0;
  while (idx < bin.length && pos < total) {
    let run = 0, shift = 0, byte;
    do { byte = bin.charCodeAt(idx++); run |= (byte & 127) << shift; shift += 7; } while (byte & 128);
    if (val) mask.fill(1, pos, Math.min(total, pos + run));
    pos += run; val ^= 1;
  }
  STENCIL_CACHE.set(key, mask);
  return mask;
}
function sampleStencil(mask, w, h, lx, ly) {
  // lx, ly in [-1, 1] (+y up) -> pixel coordinates in [0, w - 1] x [0, h - 1]
  const gx = (lx * 0.5 + 0.5) * (w - 1), gy = (0.5 - ly * 0.5) * (h - 1);
  if (gx < 0 || gy < 0 || gx >= w - 1 || gy >= h - 1) return 0;
  const x0 = gx | 0, y0 = gy | 0, fx = gx - x0, fy = gy - y0, row = y0 * w + x0;
  const a = mask[row], b = mask[row + 1], c = mask[row + w], d = mask[row + w + 1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
// Monochrome masks derived from original generated artwork; rows are encoded as alternating runs.
const STAIRCASE_ART_RLE = "oz8C5gIC5gIC5gIC5gIC5gIC5gIC5gIC5gIC5gIC5gIClgICTgJOAccBAk4CTQLIAQJNAk0CyAECTQJNAsgBAk0CTQHKAQFNAkwCygECTAJMAsoBAkwCTALKAQJMAksCzAECSwJLAswBAksCSwLMAQJLAksBzgEBSwJKAs4BAkoCSgLOAQJKAkoCzgECSgJJAtABAkkCSQLQAQJJAkkC0AECSQJJAdIBAUkCSALSAQJIAkgC0gECSAJIAtMBAUgCRwLUAQJHAkcC1AECRwJHAtQBAkcCRwHWAQFHAkYC1gECRgJGAo0BAkcCRgJGAkcCRQJHAUYCRQJHAkcBRwJFAkUCRwFIAkYCRQJFAkYCSQJFAkUCRQFGAkoCRgFFAkQCRgJLAkUCRAJEAkUCTAJFAkQCRAJFAk0CRQFEAkMCRQJPAkQCQwJDAkQCUAJEAkMCQwJEAlECQwJDAkMBRAJSAkQBQwJCAkQCUwJDAkICQgJDAlQCQwJCAkICQwJVAkMBQgJBAkMCVwJCAkECQQJCAlgCQgJBAkECQgJZAkECQQJBAUICWgJCAUECQAJCAlsCQQJAAkACQQJdAUECQAJAAkEBXgJBAUACPwJBAl8CQAI/Aj8CQAJgAkACPwI/AkACYQI/Aj8CPwFAAmICQAE/Aj4CQAJjAj8CPgI+Aj8CZQE/Aj4CPgFAAWYCPwE+Aj0CPwJnAj4CPQI9Aj4CaAI+Aj0CPQI+AmkCPQI9Aj0BPgJqAj4CPAI8Aj4CawI9AjwCPAI9Am0CPAI8AjwBPQJuAj0BPAI7Aj0CbwI8AjsCOwI8AnACPAI7AjsCPAJxAjsCOwI7ATwCcgI8AjoCOgI8AnMCOwI6AjoCOwJ1AjoCOgI6ATsCdgI7AToCOQI7AncCOgI5AjkCOgJ4AjoCOQI5AjoCeQI5AjkCOQE6AnsBOgI4AjgCOgF8AjkCOAI4AjkCfQI4AjgCOAE5An4COQE4AjcCOQJ/AjgCNwI3AjgCgAECOAI3AjcCOAKBAQI3AjcCNwE4AoMBATgCNgI2AjgBhAECNwI2AjYCNwKFAQI2AjYCNgE3AoYBAjcBNgI1AjcChwECNgI1AjUCNgKIAQI2AjUCNQI2AokBAjUCNQI1ATYCiwECNQI0AjQCNQKMAQI1AjQCNAI1Ao0BAjQCNAI0ATUCRwFGAjUBNAIzAjUCRgNGAjQCMwIzAjQCRgIBAkUCNAIzAjMCNAJFAgMCRQIzAjMCMgI0AkUCBQJFAjMCMgIyAjMCRQIHAkQCMwIyAjICMwJEAgkCRAIyAjICMgEzAkQCCwJDAjMBMgIxAjMCQwINAkMCMgIxAjECMgJDAg8CQwEyAjECMQIyAUMCEQJCAjECMQIwAjICQgITAkICMQIwAjACMQJDARUCQQIxAjACMAIxAkIBFwJBAjACMAIwATECQgEZAkACMQEwAi8CMQJBARsCQAIwAi8CLwIwAkEBHQJAATACLwIvAjABQQEfAUACLwIvAi4CMAJAASEBQAIvAi4CLgIvAkABIwE/Ai8CLgIuAi8CPwIkAT8CLgIuAi4BLwI/AiYBPgIvAS4CLQIvAj4CKAE+Ai4CLQItAi4CPgIqAT4CLQItAi0CLQI+AisCPQItAi0CLAIuAj0CLQI9Ai0CLAIsAi0CPQIvAjwCLQIsAiwCLQI8AjECPAIsAiwCLAEtAjwCMwI8AS0BLAIrAi0BPAI1AjsCLAIrAisCLAI7AjcCOwIrAisCKwIrAjsCOQI6AisCKwIqAiwCOgI7AjoCKwIqAioCKwI6Aj0COQIrAioCKgIrAjkCPwI5AioCKgIqASsCOQJBAjkBKwEqAikCKwE5AkMCOAIqAikCKQIqAjgCRQI4AikCKQIpAikCOAJHAjcCKQIpAigCKgI3AkkCNwIpAigCKAIpAjcCSwI2AikCKAIoAikCNgJNAjYCKAIoAigBKQI3AU8CNgEpASgCJwIpATcBUQI1AigCJwInAigCNgFTAjUCJwInAicCJwI2AVUBNQInAicCJgIoAjUBVwE1AicCJgImAicCNQFZATQCJwImAiYCJwI0AVsBNAImAiYCJgEnAjQCXAE0AiYBJgIlAiYCNAJeATMCJgIlAiUCJgIzAmABMwIlAiUCJQIlAjMCYQIyAiUCJQIkAiYCMgJjAjICJQIkAiQCJQIyAmUCMgElAiQCJAIlATICZwIxAiQCJAIkASUCMQJpAjECJAEkAiMCJAIxAmsCMAIkAiMCIwIkAjACbQIwAiMCIwIjAiMCMAJvAi8CIwIjAiICJAIvAnECLwIjAiICIgIjAi8CcwIvASMCIgIiAiMBLwJ1Ai4CIgIiAiIBIwIuAncCLgIiASICIQIiAi4CeQItAiICIQIhAiICLQJ7Ai0CIQIhAiECIQItAn0CLAIhAiECIAIiAiwCfwIsAiECIAIgAiECLAKBAQIsASECIAIgAiEBLAKDAQIrAiACIAIgASECKwKFAQIrAiABIAIfAiACLAGHAQIqAiACHwIfAiACKwGJAQIqAh8CHwIfAh8CKwGLAQEqAh8CHwIeAiACKgFGAkUBKgIfAh4CHgIfAioBRgRFASoCHgIeAh4CHgIqAUUDAgNEASkCHgIeAh4BHwIpAUQDBQRDASkCHgEeAh0CHgIpAkMDCANDASgCHgIdAh0CHgIoAkIDDANCASgCHQIdAh0CHQIoAkIDDgNBAigBHgEdAhwCHgEoAkEDEgNAAicCHQIcAhwCHQInAkADFQQ/AicCHAIcAhwCHAInAkADGAM/AiYCHAIcAhwBHQImAj8DHAM+AiYCHAEcAhsCHAImAj8DHgM+AiUCHAIbAhsCHAIlAj4DIgM9AiUCGwIbAhsCGwIlAj0DJQQ8AiUBHAEbAhoCHAElAj0DKAM8AiQCGwIaAhoCGwIkAjwDLAM7AiQCGgIaAhoCGgIkAjwDLgM7AiMCGgIaAhoBGwIjAjsDMgM6AiMCGgEaAhkCGgIjAjoDNQQ5AiICGgIZAhkCGgIiAjoDOAM5AiICGQIZAhkCGQIiAjkDPAM4AiIBGgEZAhgCGgEiAjkDPgM4AiECGQIYAhgCGQIhAjgDQgM3AiECGAIYAhgCGAIhAjcDRQQ2AiACGAIYAhgBGQIgAjcDSAM2AiACGAEYAhcCGAIgAjYDTAM1Ah8CGAIXAhcCGAIgATYDTgM1Ah8CFwIXAhcCFwIgATUDUgM0ASACFwEXAhYCFwIgATQDVQQzAR8CFwIWAhYCFwIfATQDWAMzAR8CFgIWAhYCFgIfATMDXAMyAR4CFgIWAhYBFwIeATMDXgMyAR4CFgEWAhUCFgIeATIDYgMxAR4BFgIVAhUCFgEeATEDZQQwAR0CFQIVAhUCFQIdAjADaAMvAh0CFQEVAhQCFQIdAi8DbAMuAhwCFQIUAhQCFQIcAi8DbgMuAhwCFAIUAhQCFAIcAi4DcgMtAhsCFAIUAhQBFQIbAi0DdQQsAhsCFAEUAhMCFAIbAi0DeAMsAhsBFAITAhMCFAEbAiwDfAMrAhoCEwITAhMBFAIaAiwDfgMrAhoCEwETAhICEwIaAisDggEDKgIZAhMCEgISAhMCGQIqA4UBBCkCGQISAhICEgISAhkCKgOIAQMpAhgCEgISAhIBEwIYAikDjAEDKAIYAhICEQIRAhICGAIpA44BAygCGAESAhECEQISARgCKAOSAQMnAhcCEQIRAhEBEgIXAicDlQEEJgIXAhEBEQIQAhECFwInA5gBAyYCFgIRAhACEAIRAhYCJgOcAQMlAhYCEAIQAhACEAIWAiYDngEDJQIVAhACEAIQARECFQIlA6IBAyQCFQIQAg8CDwIQAhUCJAOlAQQjAhUCDwIPAg8CDwIVAiQDUwNSAyMCFAIPAg8CDwEQAhUBIwNTAgEFUQMiARUCDwEPAg4CDwIVASIEUQUEBU8DIgEUAg8CDgIOAg8CFAEiA1AFCgVOAyEBFAIOAh4CDgIUASEDTwUQBUwEIAEUAQ4CHgEPARQBIQNNBRYFSwMgARMCPAITASADSwYcBkkDHwETAjoCEwEfBEkFIwZHAx8BEgI6AhIBHwNIBSoFRgMdAhICOAISAh0DRwUwBUQDHQIRAjgCEQIdA0UFNgVDAxwCEQEWDBYBEQIcA0QFPAVCAxsCJwwnAhsEQgVCBUADGwImAgEGAQEnAhsDQQVIBT8DGgIlDCUCGgNABU4FPQMaAh8FAQEBBgEBAQUfAhoDPgVUBTwDGQIbBwIBAQYBAQIHGwIZAz0FKwItBTsDGAIXBgYBAQgGBhcCGAQ7BSwGLgU5AxgCFAUDBQEKAQUDBRQCGAM5Bi4JLwU4AxcBEgUCCAEKAQgCBRECFwM4Bi8FAgUxBjUDJwQCCwEKAQsBBScDNgUxBQYFMgY0AyQEAQwCCgIMAQQkAzUFMgUKBTQFMwMgBAIJAgQBCAEDAwkCAyEEMwUzBQYBBwU1BTEDHgMCCAIHAQgBBwIIAgMeAzIFNQUGBAYFNwUwAxsDAgcCBhAGAgcCAxsDMQU2BQcCAgMGBTgFLgMZAwEHAQYWBQIHAQMZAy8FNwUHAwQEBgU5BS0DFgMBBgIECgEGAQoEAgYBAxYDLgU4BQcDCAMHBToFLAMTAwEGAQQMAQYBDAQBBgEDEwQsBTkFBwMMAwcFOwUqAxEDAQUCAw4BBgEOAwIFAQMRAysFOwUHAw8EBQU9BSkDDgMBBQEEDwEGAQ8DAgUBAw4DKgU8BQYEEwMGBT4FJwINAwEFAQMRAQYBEQMBBQEDDQIoBT0FBwMVBQYFPwUyAwEFAQMNBAEIAQQNAwEFAQIzBj4FBwQWAgEDBwVABS8CAQUBAwsDEQQLAwEFAQIvBkAFBgYWAgMDBgVCBSsCAgQBAwoDFgMKAwEEAQMrBUIFBwMCAhYCBQMGBUMGJwIBBAEDCQIcAgkIAQIoBUMFBwMEAhYCBgQGBUUFJAEBBQECCAMeAwgCAQUBAiQFRAUHAwYCFgIIAwcFRgUhAQEEAQIIAiICBwMBBAECIQVFBQcDCAIWAgoDBwVHBR0BAQQBAwcCJAIHAwEEAQIdBUcFBgQJAhYCCwQGBUkFGgYBAgcBKAEHAgEEAQIaBUgFBwMLAhYCCwYGBUoFGAQBAgcBKgEHAgEEAQEXBUkFBwULAhYCCwICBAYFSwUTAQEEAQIGASwBBgIBBAECEwVKBQcDAgILAhYCCwIEAwcFTAURBAECBgEuAQYCAQQBARAFTAUGBAMCCwIWAgsCBgMGBU4DEAQBAgUCLgIFAgEEAQEOBE0FBwMFAgsCCwEKAgsCCAMGBV4EAQIFAjACBQIBBV0FBwMHAgsCCgQIAgsCCQQGBVwEAQIFATIBBQIBBAEBWgUGBAkCCwIIAwEEBgILAgsDBwVaBwQCMgIEBwEBWAUHBAoCCwIGBAQEBAILAgsFBwVXBAECBQE0AQUCAQMBAVcFBgULAgsCBQMIAwMCCwILAgIDBgVWBAECBAE2AQQCAQQBAVQFBwMBAgsCCwIDAwwDAQILAgsCBAMGBVQEAQIEATYBBAIBBAEBUgUHAwMCCwILAgEEBgIGBQsCCwIFBAYFUgYEAjYCAwcBAVAFBwMFAgsCCwUGBgYECgILAgcDBwVQBgQBOAEEBgEBTwUGBAYCCwILAwcJBQUIAgsCCQQFBU0BAQMBAgQBOAEEAgEDAQJMBQUFCAILAgkEBgUCBQcDBwILAgsDBgVLBQECAwI4AgMCAQZKBQcDCgILAgcEBgUGBQYEBQILAgsFBgVLAwECAwE6AQMCAQMCAUgFBwQLAgsCBQQGBQoFBgQDAgsCCwIBAwcFUgE6AVIFBwMBAgsCCwIDBAYFDgUGBAECCwILAgMDBwVECwEBOgEBDEQFBgQCAgsCCwICAwcFEAUHBQsCCwIFAwYFTgE8AU4FBwMEAgsCCwUHBRQFBwMLAgsCBwMGBUALAQE8AQEMPwUHAwYCCwILBAYFGAUGBAkCCwIIBQUFPgoCAjoCAgo+BQYECAILAgkEBgUcBQYEBwILAgoEBgU9CAIBAQE6AQEBAgg+BQYECQILAgcEBgUgBQYEBQILAgsEBwY5CgECAQE4AQECAQo5BwcDCwILAgYDBwUiBQcDBAILAgsGBgIBBDgJAgEBATgBAQECCTgEAQIHBQsCCwIEBAYFJgUGBAICCwILAgIEBgECBDUKAgI6AgIKNQQCAQcDAgILAgsCAgQGBSoFBgYLAgsCBAMFAwIDNAsCAToBAwo0AwIDBQMEAgsCCwYGBS4FBgQLAgsCBgMDBQEEMwgCAT4BAggzAwIFAwQFAgsCCwQHBTAFBwMKAgsCCAMDBQEEMAoBAT4BAQowBAEFBAMHAgsCCgQGBTQFBwMIAgsCCgIEBAIELgoCATwBAgkvBAEFBAMJAgsCCAQGBTgFBgQGAgsCCwEFBQIDLQoCAT8JLgMCBAYBCwILAgYEBgU8BQYEBAILAg8CAgUCAxoHCgpCCQwGGgMCBQICDwILAgQEBgVABQYEAgILAg8EAgUBBBEDFQoCATwBAgkWAhIEAQUCBA8CCwIDAwcFQgUHAwECCwIPBQMFAQQnCgIBPAECCSgEAQUDBQ8CCwcGBUYFBwQLAhADBgQCAyYKAgE8AQIJJwMCBAYDEAILBQYFSgUGBAoCEAMEAQIFAgMkCgIBPAECCSUDAgUCAQQDEAIKBAYFTgUGBAgCEAIFAwIFAQQiCgIBPAECCSMEAQUCAwUBEQIJBAYFUAUHAwcCEAMEBQIFAQQgCgIBPAECCSEEAQUCBQQDEAIHAwcFVAUHAwUCEAMEBgMEAgQeCgIBPAECCR8EAgQDBgQDEAIFBAYFWAUGBAMCEAMFBAUFAgMdCgIBPAECCR4DAgUFBAUDEAIDBAYFXAUGBAECEAMFBAQBAgUBBBMDBQoCATwBAgkGAxMDAgUCAQQEBQMQAgEEBgVgBQYFEAMGAgUDAgUBBA4DCAoCATwBAgkJAw4EAQUCAwUCBgMQBQcFYgUHBA8DBgIFBAMEAgQKAgsKAgE8AQIJDAIKBAIEAgUFAgUEEAQGBWYFBgQNBQUCBQUDBQIDFgoCATwBAgkXAwIEBAUFAgUFDQQGBWoFBgQLBQUCBgMGBQIDFAoCATwBAgkVAwIFBQQGAgUFCwQGBW4FBgQJBQUCBgMEAgIFAQQSCgIBPAECCRMEAQUCAgQDBgIEBgoDBwVwBQcDCAUEBAUDBAQCBQEEEAoCATwBAgkRBAEFAgQEAwUEBAUIAwcFdAUHAwYFBAQFAwQFAgUCAw8KAgE8AQIJEAMCBAMFBAMFBAQFBgQGBXgFBgQGAgQGBAMFBAQFAgMNCgIBPAECCQ4DAgUDBQUDBAYEAgYEBgV8BQYDBAMEBgQDBQQGBQEECwoCATwBAgkMAwIFBgQFAwQGBAMEAwYFgAEFBgEDBQMGBAMGAgUCAgUBBAkKAgE8AQIJCgQBBQICBQIGAwQGAwQEAQcFggEFCQUDBgQDBgIFAwMEAgQHCgIBPAECCQgEAgQDAwUCBgMEBgMFCQWGAQUEAQIFBAQEBQUCBQUCBQIDBgoCATwBAgkHAwIFAgUFAgUFBAQDBgIBBAWKAQUCAwIEBAIFBQUCBgMFBQIDBAoCATwBAgoEAwIFBAQGAgUFBQIEBAIDAgWOAQUBBAEDBAIFBQUCBgMHBQEEAgoCATwBAgkDBAEFBwMGAgQGBQIEAwEDAwWRAQUBBAUEBAUFAwYBBQIDBAIEVgQBBQMCBQEGAwUFBAQFBAEGlAEFAgMDBgMFBAQGAgQEAgUCAwIMOAwCAwIEAwQEAgYEBAUDBgMDAgWYAQUCAwIFBAMFBAUDBAYCBQIBAQ42EAIFAgYEAwUEBQMEBQIDAgWaAQcCAwEEBAMEBgQDBQQFBQMONA4DBQUEBQMEBgQCBQMCAwIHmgEJAQQBAgQDBAYEAwUEBAECBA8BNAEOBQIBBAQFAwQGBAMEAgEEAQmaAQoCAwUFAwYEAwYCBQIDBAEJAgMyAwIJAQQDAgUCBgMEBgMFBQMBC5sBCwIDAwUEBAUEBQIEBQIDAQoBAQEBMgEBAQEKAQMCBAUCBQQEBQQFAwMCCp8BCwIDAQYEAgUFBQIFBAYLAQE0AQELBgQFAgUFBQIEBQIDAguiAQsBBAEDBQIFBQUCBQQCAgoENgQKAgIEBQIFBQUCBAQBAwILpgELAQQBAQQEBAUFAgYCAwMCBgIDNgMCBgIDAwIFAwQGBAQDAgEEAQuqAQoCAwUEBAUEBAUCAwMBBwIENAQCBwEDAwIFBAQFBAQFAwIKrQELAgMCBgQEBAQFAgMCAQkBBDQEAQkBAgMCBQQEBAQGAgMCC7ABCwIDAQUFAgUFBAMCAgEHAQEBBDQEAQEBBwECAgMEBQUCBQUBAwILtAELAQQBAwUCBAYEAwIBAQcBAgEENAQBAgEHAQECAwQGBAMEAwEEAQu4AQsBAwIBBAQDBgQDBAcBAQMDNAQCAQEHBAMEBgMEBAEBBAELvAEKAgMEAgECAwYDBAMHAQIDAzQEAgIBBwMEAwUEAgECBAMCCr8BCwIDAgYDBAQFAQgBAQQDNAQDAQEIAQUEBAMGAgMCC8IBCwIDAQUEAgUFAQcBAgQDNAQDAgEHAQUFAgQFAQMCC8YBCwEEAQMEAgQFAQgBAQUDNAQEAQEIAQUEAgQDAQQBC8oBCgIDBgQEAwIHAQIFAzQEBAIBBwEEBAQGAwIKzQELAgMDAgECBAMBCAEBBgM0BAUBAQgBAwMGAwMCC9ABCwIDAgUEAQEIAQIBAQQDNAQDAQECAQgBAQQFAgMCC9QBCwEEAQQGCAEBAQIEAzQEAwIBAQEIBgQBAwIL2AELAQQBAgMBAQgBAgECBAM0BAMCAQIBCAEBAwIBBAEL3AEKAgMHCAEBAgIEAzQEAwICAQEIBwMCCt8BCwIDAgEBCAECAgMDAzQCBAMCAgEIAQECAwIL4gELAgMBCQEBAQUBAgECNAIBAgEFAQEBCQEDAgvmAQsBAgEIAQIBBUAFAQIBCAECAQvqAQoCCQEBAgIBAQUBNgEFAQECAgEBCQEL7QEKAQgBAgICBwI0AgcCAgsBCvABBwEJAQEBAQEDBgMyAwYDAQEBAQEJAQf0AQQBCQECAQEBBQEBAgMyAwIBAQUBAQEMAQT4AQIBCQECAQEBCAECNAIBCgECAQkBAvwBCQECAgQBAwEBATgBAQEDAQEBAgICAQn+AQkBAgICBAQBOAEEBAICAgEJ/QEJAQIBAQECBAEBAjoCAQEEAgEBAQz9AQgBAgEBAQQBAgECOgIBAQIEAQEBAgEI6wERAQECBQECAgEBCTwJAQECCAIBARHYAREBAgIEAQIBAgECAQMBQAEDAQIBAQICAQQCAgER2AERAQQCAQECAgMDBjwCAQMBAQEDAgQCBAER6gEGAgICAwQFPAMBAQQDAgICBv4BBAECAQEBAwEBAQIBAj4CAQIBAQEFAQIBBO4BDQICAwIBAgEFAQEBBAE+AQQBAQEFAQIBAgMCAg3sAQMEAQICAQIBAQEBAQIBPgECAQEBAQECAQICAQQD7AEKBQECAwIBAgIBAgEDAQJAAgEDAQIBAgIBAgMCAQUK2wELBQMEAQEBAQIFBUAFBQIBAQEBBAMFC9oBCgECAwUBAgEBAQMDAgECQgIBAgMDAQEBAgEFAwIBCtkBCwEBBAUBAQIBAQMBAQEEAUIBBAEBAQMBAQIBAQUEAQEL1wELAQIEBQQBAQUBAQECRAIBAQEBAQMBAQQFBAIBC9YBCgICBAUEAQEHAQJEAgEHAQEEBQQCAQvVAQsBAgUFAwIBAgEBAQVEBQEBAQIBAgMFBQIBC9MBCwEDBQUDAwQCAQJGAgECBAMDBQUDAQvRAQwBAgYFAQEBAwEBAgQBRgEEAgEBAwEBAQUGAgEM0AELAQIHBQEBAQMEAQECSAIBAQQDAQEBBQYDAQvPAQsBAwEBBQUBAQEDAQQBAkgCAQQBAwEBAQUHAwELzQEMAQIBAgUFAQEBAwEBAQVIBQEBAQUBBQUCAQIBDMwBCwEDAQIFBQECAQIBAwEDSAMBAwECAQIBBQUCAQMBC8sBCwICAgEGBQECBQQCSAIBAQIFAgEFBgECAgEMyQEMAQICAQcFAQIBAQMBAQIBSgECAQECAgECAQUHAQICAQzHAQwBAwIBBwUBAwEBAQIBAkwCAQIBAQEDAQUHAQIDAQzGAQwBAgICBwUBAwEBAQVMBQEBAQMBBQcCAgIBDMUBDAEDAgIHBQECAQQBA0wDAQQBAgEFBwICAwEMwwEMAQMBAQECBwUBAgEBAQZMAwECAQEBAgEFBwIBAQEDAQzCAQwBAgIBAQIHBQQBAQEBAgFOAQIBAQEBBAUHAgEBAgIBDMEBDAEDBAIHBQEBAwIBAgFOAQIBAgUFBgMEAwEMvwENAQIBAgIDBgUBAgIFUAUCAQIFBgMCAQICAQ29AQ0BAwIBAgMGBQIBAQIBA1ADAQIBAQIFBgMFAwEMvQEMAQMCAgEEBgUBAgECAQNQAwECAQIBBQYEAQICAwEMuwENAQIDAgEFBQUBAgEBAQRQBAEBAQIBBQUFAQIDAgENuQENAQMBAQECAQUFBQEEAQIBUgECAQQBBQUFAQIBAQEDAQ24AQwBAwECAQIBBQUFAQEBBQFSAQUBAQEFBQUBAgECAQMBDLcBDQEDAQECAgEFBQUCAgEDVAMBAgEGBQUBAgECAQMBDbUBDQEDAQICAgEEBgUCAgEDVAMBAgIFBgMCAgICAQMBDbMBDgECAgIBBAECCwIBAQEEVAYBAgsCAQQBAgICAQ2zAQ0BAwIBAgQBAgILAwRUBAMLAgECBAIBAgMBDbEBDQEDAgMBBAIBDQEBAlkDAQENAQIEAQMCAwENrwEOAQMDAgEFAQIHBgECAVgBAgEGBwIBBQECAwMBDq4BDQEDAQECAgEFAQIHBgECAlYCAgEGBwIBBQECAgEBAwENrQENAQMCAQEDAQUBAwYGAQJaAgEGBgMBBQECAgECAgINqwEOAQMBAgEDAQUCAgYGAQJaAgEGBgICBQEDAQECAwEOqQEOAQMCAQIDAQQDAgECAwYBAloCAQYDAgECAwQBAwIBAgMBDakBDgEDAQICBAcBAQMDBmAGAwMBAQcEAgIBAwEOpwEOAQMCAQMEAQIGAgEBAgMEXgQDAgEBAgYCAQQDAQIDAQ6lAQ4BAwMCAQUIBQVmBQEBAwgFAQICBAEOpAEOAQMDAgEFAQMBAgECAQIDagMCAQIBAgECAgUBAgMDAQ6jAQ4BAwEBAgIBBgECAwMBAnACAQMDAgEGAQIBAgEDAQ6hAQ4CAwEBAgIBBgEDAgIBA3ADAQICAwEGAQICAQEDAg6fAQ8BAwECAgIBBQMCAQMBA3ADAQICAgMFAQICAgEDAQ6fAQ4BAwIBAgMCBAMCAQIBBW4FAQIBAgMEAgMCAQIDAQ6dAQ8BAwECAgQBAgUCAQIBBHAEAQIBAgQDAQQCAgEDAQ+gAQoBAwICAgQCAgQBAQIBBAJuAgcBAQQCAgQCAgIDAQmgAQoCAgsEAgIFAwECAnICAgECBwECBAsCAwmaAQ4CAQMDAQYBAgICAQMBAQJuAwMBAgEDAQICAgEGAQMDAQIOmgEKAwQDAwEGAQMBAgECAQIBdQICAQIBAgEDAQYBAwMEAwqjAQgBAQEDAQYCAQQDAQN2AwEDBAECBgEDAQEBCKsBCQEBAQMBBgIDAgIBBHYEAQICAwIGAQMBAQEJqgEJAQEBAwEGAwIBAwEEdgQBAwECAwYBAwEBAQmqAQcFAwIEBAIBAgEFdgUBAgECBAQCAwUHqgEEBQECBAICBQEBAwEFdgUBAwEBBQICBAIBBQSqAQEEAgIBAgQCAwQBAQIBBXgFAQIBAQQDAgQCAQICAwKsAQQFBQICBgMBBAF4AQQBAwYCAgUFBKwBAwQDAQYBAgIDAQIBAwJ6AgYBAwICAQYBAgUDogEGAQIDAgIBAgYBAwIBAQMBAoABAgEFAgMBBgIBAgEEAgEGpAEEAgECBgICBAMBAgF+AQIBAwQCAgYCAQIEqwEHAgIBBgEFAQMBAwJ8AgMBAwEEAgYBAgIHpwEIAgIBBgQCAQMBA4ABAwEDAQIEBgECAgimAQgCAgEGBAIBAgEEfwUBAgECBAYBAgIIpgEIAgIBBQUBAQMBBH8FAQMBAQUFAQICCKYBCAIDAgEGAgECAQZ+BgECAQIGAQIDAgimAQgCAwEEBgMBBn4GAQMGAwIDAgimAQgCAwEDBwIBBoABCQcCAgMCCKYBCAIEAQICAwEDAQQCgAECBAEDAQMCAgEEAgimAQgCBAEDAgIBAwEDAoIBAgMBAwECAgMBBAIIpgEIAgQBAwQDAQIChQECAwEDBAMBBAIIpgEIAgQBAwEBAgMBAgGDAQMCAQIBAwIBAQMBBAIIpgEIAgQEAgEDAQMBiAEBAwEDAQIEBAIIpgEIAgMFAgEDAQMCAwYGAgELAQEJAQoKBgUFBgEBBAEKARgGAwIDAQMBAgQEAgimAQgBBAUBAQMBBIoBBAEFBQMCCKYBCAIBBwEBAwEEigEEAQMBAQYCAgimAQgDAQUFAQWKAQUBAgECBQEDCKYBCAICBwMBBYoBBQEDBwICCKYBCAUEAgIBBooBBQEDAgQFCKYBCAIDAQMBAwEGigEGAQMBAwEDAgimAQgCAwICAQMBBQKIAQIFAQMBAgIDAgimAQgJAwEFAYwBAQUBAwkIpgEIAgUCAwEDAo4BAgMBAwIFAgimAQgFAgEDAQMCkAECAwEDAQIFCKYBCAQDAQMBApYBAgEDAQMECKYBCAQCAQMBAwGUAQEDAQMBAgQIpgEIBAIBAwEDAZMBAgMBAwECBAimAQgEAQEDAQSWAQMBBAEBBAimAQgGAwEFlAEFAQMGCKYBCAICAQQBBZQBBQEEAQICCKYBCAICAQMBBpQBBgEDAQICCKYBCAIBAgMBBpQBBgEDAQICCKYBCAECAQMBB5QBBwEDAQECCKYBCAECAQMBBpYBBgEDAQIBCKYBCAMDAQYClAECBgEDAwimAQgDAwEFApYBAgUBAwMIpgEIAgMBBQGZAQIJAgimAQgCAwEEAZwBAQQBAwIIpgEIAQMBBAKcAQIDAQMCCKYBCAEDAQMCAQMCBwgBBgQTAwcBXQIBAgMBAgIIpgEIAgIBAwGgAQEDAQICCKYBCAIBAQQBoAEBBAEBAgimAQcBAgIEogEEAgIBB6YBBQIEAQWgAQUBBAIFpgEEAgUBBaABBQEFAgSmAQMBBQMFoAEFAgYBA6YBAgEFAgEBBaABBAIBAgUBAqgBBQICAQWgAQUBAgIFogEGAQUBBAEFoAEEAgMCBQEGoQEEAQUBBKIBBAEFAQSpAQIBBgEDAaIBAQICBgECogEHAwcBAgGkAQECAQcDB5oBBwIIA6YBAwgCB6MBCAKoAQIIrAEHAqoBAgesAQYCrAECBqwBBrABBqwBBgGuAQEGrAEGAa4BAQasAQawAQasAQawAQasAQawAQasAQawAQasAQawAQasAQawAQasAQawAQasAQawAQasAQawAQasAQUBsAEBBawBBAGyAQEErAEDAbQBAQOsAQIBtQECAqwBAQK2AQIBVg==";
const REDEEMER_ART_RLE = "nw4BvwEBvwEBvwEBvwEBvwEBvwEBmgEBJAEkAZoBAZsBASMBIwF3ASMBIwF4ASIBIgF5ASIBIgF5ASIBIgF6ASEBIQF7ASEBIQF7AhABDwEPARACfAEQAQ8BDwEQAX0BEAEPAQ8BEAF9Ag8BDwEPAQ8CfgEPAg4BDgIPAX8BDwIOAQ4CDgJ/Ag8BDgEOAQ8CgAEBDwEOAQ4BDwGBAQIOAQ4BDgEOAoEBAg4CDQENAg4CcQEQAQ4CDQENAg4BEAFMARQBEAINAg0BDQINAhABFAE4ARQBDwIOAQ0BDQEOAg8BFAE6ARMBEAINAQ0BDQENAg8CEwE8ARMBDwINAQ0BDAINAg8BEwE9AhICDgINAgwBDAINAg4CEgI+AhIBDwIMAgwBDAIMAg8BEgJAAhIBDgIMAgsDCwIMAg4BEgJCARICDgENAQsDCwEMAg4CEgFEARIBDgIMAQsDCwEMAg4BEgFFAhECDQIMAgoDCgIMAg0CEQJGAhEBDgILAgoDCgILAg4BEQJIAhACDQILAgoDCgILAg0CEAJKAhACDAILAgoDCgILAgwCEAJMAg8CDQILAQoDCgELAg0CDwJNAhACDAILAgkDCQILAgwCEAJOAhABDAMKAgkDCQIKAwwBEAJQAg8CDAIKAgkDCQIKAgwCDwJSAg8CCwIKAgkDCQIKAgsCDwJUAg4CCwMJAgkDCQIJAwsCDgJWAg4CCwIJAwgDCAMJAgsCDgJXAw0CCwMJAggDCAIJAwsCDQNEARMDDQIKAwkCCAMIAgkDCgINAxMBMgETAg0DCgIJAggDCAIJAgoDDQITATQBEwINAgoDCAIIAwgCCAMKAg0CEwE2AhICDQIJAwgDBwMHAwgDCQINAhICOAIRAwwCCgIIAwcDBwMIAgoCDAMRAjoCEQMMAgkDCAIHAwcCCAMJAgwDEQI9AREDCwMIAwgCBwMHAggCCQMLAxACQAIQAwsCCQMHAgcDBwIHAwkCCwMQAkICEAMKAwgDBwMGAwYDBwMIAwoDEAJEAg8DCwIJAgcDBgMGAwcCCAMLAw8CLAEZAg8DCgMIAwYDBgMGAwYDCAMKAw8CGQEVARgDDgMKAwcDBwIGAwYCBwMHAwoDDgMYARgCFwMOAwkDCAMGAgYDBgIGAwgCCgMOAxcCGwIXAg4DCQMHAwYDBQMFAwYDBwMJAw4CFwIeAxYCDQQJAwYDBgMFAwUDBgMGAwkEDQIWAyECFgMMBAgDBwMFAwUDBQMFAwcDCAQMAxUDJQIVAwwDCQMGAwUDBQMFAwUDBgMJAwwDFQIoAxQDDAMIAwYDBQMFAwUDBQMGAwgDDAMUAysDEwMMAwgDBgMFAwQDBAMFAwYDCAMMAxMDLgQSBAsDBwQFAwUDBAMEAwUDBQQHAwsEEgQxAxMDCgQHAwUEBAMEAwQDBAQFAwcECgMTAzUDEgMKBAYEBQMEAwQDBAMEAwUDBwQKAxIDOAQRAwoEBgMFAwQDBAMEAwQDBQMGBAoDEQQ7BBAECQMHAwQEAwQDAwMEAwQEAwYECQQQBD8DEAQJAwYEBAMEAwMDAwMEAwQEBgMJBA8EQgQPBAgEBgMEAwQDAwMDAwMEBAMGBAgEDwRFBA4ECAQFBAQDAwMDAwMDAwMEBAUECAQOBEgFDQQIBAUDBAMVAwQDBQQHBQ0ETAUNBAcEBAQDAxUDAwQEBAcEDQVPBA0EBwQEBB8EBAQHBAwFNgIaBQwEBgQFAx8DBAQHBAwEGwIdAxkFCwQGBAQCIQIEBAYECwUZAyEEGAUKBQUEEwYSBAUFCgUYBCYEFgYJBQUEEAoPBAUFCQYWBCsEFgUJBQUCEAIIAg4DBQUJBRUFMAQVBQkEFQIBBwICFAQJBRUENQUTBggFEgYEBRIFCAYTBToFEgYHBREECAQQBQcGEgU/BhEGBgQQBAoDEAQGBhEGRAYPBgYCEQQKAxECBgYPBkkHDgYXCAIDAQMXBg4HTgcNBhUIAQgVBg0HUwgLBhQIAQkTBgsHWQcLBBQDBAIFBBMECgheBwoCFAQDAQYEEwIJCDoEJQgcBgIDBAQcCCUEFwYiCBkGAgMDBRkIIQcfCR0JFgYBBQMCAQEWCR0JKAoaBxUNAgIBARUHGgoyCxYFFQcCAgQEFQUWCzwMEwEWAQEECAUWARMMRg4jBwcFIw5QDxwIAgEDBh0PWhAWDAEIFhBkDBYNAQYVDG0HFg4BBhUHeAEWDQIGFgGPAREEB5wBDQEHAQMFDmAIKQYIAQMBDgIEAQMIKwgpCiAJDAICAQ4CAQECAQgFJwQCBCMLBAMbBwECDwECAg0BAgECAQsGIQMDDBwFAwUFCwIUBAIJAQUBAgENAQIBAgEMChQJBQYCBRoKAwIFGwUBBAIGAgEBBAECAQwCAQICAQoCBx8FAgMHAQIaBwYDBQIXAgkDBQECAQQBAQILAgECAgEKAQwDFAIFAwYHGwgOAQ0BCgIKAgQCAgEDAQIBBAMEAQICAgEKAQ0BBgEOAQ4IHAMDAg0CDQIIAwoDAwIBAQQBAQEEAQECAwEBAwIBBwEBAQ0CBQEOAg0CAgQfBQoDAQIOAggDCwICAwEBBAEBAQMBAQEDBAEBAgEHAQEBBwEEAgQCDwIBAwoFIhUEAQkCCAQLAgEDBgMIAwIBCgMGAQQCBAIPFCkQBQIIAwcEDAQJCgMBCgIGAQQCBAIKAQUQOQUFAggDBgUNAwQDCQIDAQoCBQIDAgMDCQIFBUYFBQMHBAUGDQMCBAYCBQEKAgQCBAEDAwkCBgRHBQYDBwQFBg4DCQIGAgUBAwICAwQBAwMIAwYFSAUGBAYFBAcNBAUCBQECAgUBAwIBAwgDCAMHBUgGBgQHBAQIDQcFAgMCBQEDBQcEBwMIBUoGBwQGBQMJCwUGAgQCBQEDBAcEBwMIBkoGCAUGBAMKEgMFAgUBAwIIBAYECQVMBggGBQUCCw4DBwIFAQMCBwQGBAkGTAcIBwUEAg0LAggCBQICAgUEBgUKBU4GCQcGHAcFBQICAgQEBgQLAwECTxgFBwEeBQICAgIFBRMBAlACARcFBQICARQEAgUCAgIBBAQVAQJSHAMDAwICDQMCBAMFAgIGAxlVIAMCAgMCAgYBAwMDAgUCAgQCG1kDCw8DAgIDBAIEAwMGBQICGXIMAwEDBAQDAwMFAwUCAg2BAQgEAQMCAQIFAwMDAgQFAgIKhwEFBAEDAgICBgMCAwIDBQICB40BAgQBAwICAwcDAgYFAgIDkQEEAgEDAgMDCQMBBAUCAgKSAQMCAgMCBAMKBgUCAgKSAQMCAgMCBQMLBAYBAgKSAQMCAgMCBgMLAwYBAgKSAQMCAgMCCAIKAwYBAgKSAQMCAgMCAQEHAgkDBgECApIBAwICAwIBAQgCCAMGAQICkgEDAgIDAgECEQMGAQICkgEDAgEEAgIBEQMGAQMBkgEDAgEEAgICEAMGAQMBkgEDAQIEAwECEAMGAQMBkgEDAQIEAwIBEAMGAQMBkgECAgIEAwICDwMGAQMBkgECAgIEAwICDwMGAQMBkgECAgIEBAICDgMGAgIBkgECAgIEBAIDDQMGAgIBkQEDAgIEBAIDDQMGAgIBkQEDAgIEBQIDDAMGAgICkAEDAgIEAgECAgMMAwYCAgKQAQMCAQUCAQIDAwsDBgICApABAwECBQIBAwIECgMGAgICkAECAgIFAgEDAgQKAwYCAgKQAQYFAgICAwQJAwYCAgKQAQYFAgIDAgUIAwYCAgKQAQYFAgIDAgUIAwYCAgKQAQgDAgMCAwEBAwcDBgICApIBCAECAwMCAQIDBgMGAgICkgEFAQUDAwICAgMFAwYCAgKSAQUDAwQDAgEDAwQDBgICApIBBAUCBAMCAgMCBAQFAgICkwEDAwMGAwIBBAIDAQECBQICApQBAgEEBwMCAgQCAgEBAgUCAgKUAQYIAwMBBgEBAQECBQICApQBBAsDAgIHAQECBQICApQBBAsDAwEHAQECBQIDAZMBBA0DAgIGAQECBQIDAZMBBA0DAwEGAQECBQIDAZMBBA4DCQEBAgUCAwGTAQQOBAIBBQEBAgUCAwGTAQQPAwgBAQIFAgMBkwEEDwQHAQECBQIDAZMBBBADBwEBAgUCAwGTAQQQBAYBAQIFAgMBlAEDEQMGAQECBQIDAZQBAxIDBQEBAgUCAwKTAQQRBAQEBQIDApQBBRADBAgCAQMClAEHDwMDCwEElAEJDgIEBQIIlAEMDAIDAgYGlQEFAQgLAgMBCQKWAQUBCgoBAwEJApYBBQECAQIBBgwBCAOWAQUBAgECAQgKAQYFlgEFAQIBAgECAQcIAQUGlgEFAQIBAgECAggGAQMDAQSWAQUBAgECAQICAgIHAwEBBAIElgEFAQIBAgECAgICDQUElgEFAQIBAgECAgICAgIIBgIBAZYBBQECAQIBAgICAgICAgEGBQIBAZYBBQECAQIBAgICAgICAgECAQUDAgEBlgEFAQIBAgECAgICAgICAQIBBgICAQGWAQUBAgECAQICAgICAgIBAgECAQcBAZYBBQECAQIBAgICAgICAgECAQICBgEBlgEFAQIBAgECAgICAgICAQIBAgIBAQQBAVENOAUBAgECAQICAgICAgIBAgECAgIBBTUNDhI0BQECAQIBAgICAgICAgECAQICAgIEMRINFTEFAQIBAgECAgICAgICAQIBAgICAgQuFQ0XLwIBAgECAQIBAgICAgICAgECAQICAgICLhcNGS0CAQIBAgECAQICAgICAgIBAgECAgICAS0ZDQcFDysCAQIBAgECAQICAgICAgIBAgECAgICASsPBQcNARELKQIBAgECAQIBAgICAgICAgECAQICAgIBKQsRASIKJwIBAgECAQIBAgICAgICAgECAQICAgICJgo6CCUDAQIBAgECAQICAgICAgIBAgECAgICAiUIKgsKCCMDAQIBAgECAQICAgICAgIBAgECAgICAiMICgsTEwgIIQMBAgECAQIBAgICAgMBAgECAQICAgICIQgIEw4XBwgfAwECAQIBAgECAgICAwECAQIBAgICAgIfCAcXDRoHBx0DAQIBAgECAQICAgIDAQIBAgECAgICAh0HBxoNHAcHGwMBAgECAQIBAgICAgMBAgECAQICAgICGwcHHA0ICwsHBxkDAQIBAgECAQICAgIDAQIBAgECAgICAhkHBwsLCA0EEwkHBxcDAQIBAgECAQICAgIDAQIBAgEDAQICAhcHBwgUBA0CGQcIBxQDAQIBAgECAQICAgIDAQIBAgICAQICAhQHCAcZAisHCAgQAwECAQIBAgECAgICAwECAQICAgECAgIQCAgHTAYKDAgDAQIBAgECAQICAgIDAQIBAgICAQICAggMCgZSBw0ECQMBAgECAQIBAgICAgMBAgECAgIBAgICCQQNB1kHFgMBAgECAQIBAgICAgMBAgECAgIBAgICFgd6AwECAQIBAgECAgICAwECAQICAgECAgKXAQMBAgECAQIBAgICAgMBAgECAgIBAgIClwEDAQIBAgECAQICAgIDAQIBAgICAQICApcBAwECAQIBAgECAgICAwECAQICAgECAgKXAQMBAgEBAgIBAgICAgMBAgECAgIBAgIClwEDAQIBAQICAQICAgIDAQIBAgICAQICApcBAwECAQECAgECAgICAwECAQICAgECAgKXAQMBAgEBAgIBAgICAgMBAgECAgIBAgIClwEDAQIBAQICAQICAgIDAQIBAgICAQICApcBAwECAQECAgECAgICAwECAQICAgECAgKXAQMBAgEBAgIBAgICAgMBAgECAgIBAgIClwEDAQIBAQICAQICAgIDAQIBAgICAQICApcBAwECAQECAgECAgICAwECAQICAgECAgKXAQMBAgEBAgIBAgICAgMBAgECAgIBAgIClwEDAQIBAQICAQICAgIDAQIBAgICAQICApcBAwECAQECAgECAgICAwECAQICAgECAgKXAQMBAgEBAgIBAgICAgMBAgECAgIBAgIClwEDAQIBAQICAQICAgIDAQIBAgICAQICApcBAwECAQECAgECAgICAwECAQICAgECAgKXAQMBAgEBAgIBAgICAgMBAgECAgIBAgIClwEDAQIBAQICAQICAgIDAQIBAgICAQICApcBAwECAQECAgECAgICAwECAQICAgECAgKXAQMBAgEBAgIBAgICAgMBAgECAgIBAgIClwEDAQIBAQICAQICAgIDAQIBAgICAQICAkw=";
const WAVES_RLE = "tn4BwAEDwAEBwAEBmAEBKgIKAYgBAQgBCwITBQkBAwGNAQUHAQYDCwIBAg0BkAECDAIBBgcCAQINAY0BAQIDCQIIAgEGAgIEAQIBUQEXASMBBQECAQEBBwILAwcDAQaMAQIQAxcDAgECAWsBJQEIBCEBaQMkAgEBAwMNARcCVgMOAh0BAwECAgYCAwILAQwBBAMDAlUBCQEsAQMIGQECAQYBAwFUAggCLgIgAQEEBQEEAQQCRAIHASoCDAISAQQECQQDAgMBSgEBAQ4CIwEGAQIBAgECBBUCCwEEAgECSgMMAgECKQEEAQIDDgEEBwIBAQEGAQEEAQIEAQUBPwIMAgECLgIBAxMIAQMBAgQDAQECAwMCBAE/AQoEAQIZAQECDwEBAgECBwEHAgMBAQoDAQQCBQQBA0MBCgIBAwkCEAEDAgMBCAEBAgEBDAEGAgUIAwICAQgBAQMBBEQCBAECASACAgECAQgDEQEKAQEIAgIDARABRAIDAQIBBgICARgBAgIEAQMDDgQLCgEEAgEPAxoDHwEFAgMCAQEGAgIBFgMFBAEEDAEGAgEDAgIDAgEGAQUCAQMBCgEGAQ8CBgIPAhMBAgIDAQUCEgMOAQMDCAEDAQUJAQMCEAEBBAIBAQIBBAElAQkBEAECAQECBQEDAggFBwUBAgMFAQICAQYDBQECCwEEAw4DAQMBAQEDBSQBAQEZAQEBAQIFAgICFAkBBQIFBgQIEgEPAgIDAgQCAQElAQEBGAMEAQMBAgIKAgkVAgEEAwUBAhYBDAEEAgEEAwEBJgMXAgQBAwUKAQUFARQJAQMCAxUBDQEFCAIBAgICFgICBQMEEgEHAQUBAQEBBw8SDgEBAwEpAwIHAgICFAIBAQUCAgEDAREBAwECAggCAQUPERIBAhQBFAMCCAICARgEAwEFAQwCAgEDAQMCBQEBBBQPBgIJAQEBAQECBAQKAQ0HAgEEAQEFAh8BCAEEAQYBBAECAQQCBQIBAgsXAwEDAhcZCQoDAh8CBwEBAQIBBgICAgECBAIHAgYIBg0DBxgLAQsLAQEBAgMGARYCCQIGAQEBDAECAQoBAgIFAwIBAwIIBgUIFwEBFwoEAgQDAgEBFAIDAQcBCAELAgEBBAIEAQIDAgQGAgIHCgkIBAQCAgIDAQYEAQsJAQICAwMDBR0BAQEBAgMBBAEKAQIBAgUCAQMGBgITCgYBAQIEAgYBAgECAQMKAQYSBAIBAgIOAhIBCQMEAQECBAYFBwIDDxAWAwECBQkBBxMCAQMDASEBCAIDBAECBAYGDgQHAg8GAQQKAgcCAgECAwMBAgEDCwIEAQQDBAEeAgUCAwUBBQQBAQQICgMHBQECBQ0CAwwCBgEEAQEDAgECAgMLAQoDIwEFAwILBAEBBQgSCAETAgIbBAIBAgIDFQIZAQsBBQIECQQBAgQIAQEJAgQMBQ0BAxgBAgEBAgECAQMDDwIEAwgBDgILAQQCBgcFAQEDCgIBDAkBDQIBAQUBAxgBAwMBAgEDAy0BAgEBAQkBAwcNAQIEAQEJCg0CCgICAQkYAgECAQEBAgEDAxQBBwEVAwUDAwgLAQIGFQQSAgMCCRgFAQQBAwMFAhUBGAgCCQoBAgYHAgwBGwUGGQQBBAEDAwUBJAIPAQMJCQoEBQIEBQEDChMEBBgEAQQBBAMJBRoBAwEEBQMCAQEBCQUBAgkFDAQBAwEJAwgBCQECAgcUAwEEAQQDBQIBAh0CAgIBAQkCAQEBCgQBAgkEDwYBBgIFCAQGBQIEFQQBAwIDAQEBBQECARwCAwIBBQEGAQEBCgUBAQIBBgEVBAIGBQEHBAIRFQMBAwIEBQEBAQECARkDAhABAQIJAwEBAQECARwQCgMCAgEIAQgTAwIDAQIBAQEBAgEBBQICARMDAhEBAQILAwQBDgECAQoFCQUIAgICAgMEAgEFAQIJAQkCAgMBAgICAgcBFAQCEgQLAwMCDQQJBQ0HAwEBAgEBAwMGAQUBAgEJAQoCAwIBAgICAgUBAgENCAEFAwYBBAQFAQUDAwIKBwYJDwMHAQcBCAEEAQMBCQEJAgQBAQIDAgIBAQIBBAESBAQGAgQEBQECAQIDAgMHDAIDCQsGAQUDBwEJAQYBCgEKAQQCAQIDAgECAQIBFgEGBQIFAwYBAgECAwIEBQ0PAQIMAwECBQYBEQEBAQkBDwECAgMCAQECAQEcAwMFAwcBAQICAwEEBggCAgsJCgwWAQIBCQEBAQ8CAQMDAgIDAREBDQUDBwMEAgIEAgECCQIBCgUVAwEEFgECBAIBBgEPAQIBBQICAw4GAQcFBQMBAwIFAgIEAgIBBAEEAQIJBBkIGQMCAgMBAQIPAQIBBQICAwMOBAEHBgEEAgIDAQICAgQCBgIDDgMaCAoBAQEJAQIEAQMDAQECBAEKAQgDAgMBAQELAgMEEQMCAgIBEg4DBwETAwMCCwEKAQMIAgEBAw8BCQMCAgMCCBgDAwICAQsCBA8CCQETAwMDCgEOAQEHAgEBAwMBFggCEwUFAwYBAQIKBAIPAwcBFgQEAQYCAgELAQMBAQcDBAMBEwEEBgcBDgYDAgIDAQECCgQCDwMGARYCAgIBAQMBAwEBAgECCAEGAQEIAwQDARQBBgcMBwQDAwMEAwIFAQIBAQ8EAwMZAQMEAgECAwEEDAECAgEJAQUCAhUCCQ8FBAQEAwQCBQECCAICBQYGHAICDQkBAwEBAgIPAQMWAhcFBQUCDAMCBgwBCAQCGAEDDA4EAQIBBAECAQkXAxAECQQCBQEGBQQDECQBBAMBCAkBAwUBAgICAgwYBhUFAwgCAgUCAQIBDgMEDAEVAQMCAwECBAoBAwQCAQcFAgIBAxcFEwYCCAMBCREBDx8BBwQPAQMCCAQCAgICCQEOAw8DAwIDCAIBAwEGIx4CBwQMAQMCAQIIBAMBAwIJAg0IAgEOBAEEAgQHAgEiBwMUAQkCCwIDAwECCAQDAQQBCgMIBRQLAQMIAwIEAhwKAR0DBwEBAQUCAgEKAQUCDwUGBw0FAQMBAwEEBwQCAwEFAwQBCAYFCQEcBwIFBgUJAQYBEAYVBwECAgIBBAMBAgoBBAYCAQ4EBSMOBwUQAg0KEQcCAQMCAQMDAgEFAQQBAwcCAhsfDQkFEQIVBgEGAwsCAgICAwIBBQEEBAEDAgECAgIBFxoBBwIGBAoBAgISAhcGBQMDBQYDAgICBAIEBAcDAgIhGQEHBAoBAgMSAwsQAgMDBQMBBAEBAQEDAQIBAgIEBAEEAQIDAQQCBAEBAQUCDQIBEwECAgEBBwQKAQIEAQIQAg8JAgIEBgECBAMBBwECAgMBAgEBBwIBAwUDAQECBAQEBwITAQIFCQQOBwgCHwIDBwICBA4BBgECBgYJAQEBAQcBBgcCDAIDCQkDEgILBBkDAgcCAQIEAQoBAgIGAQEHBQsBAQQCCgcBDAMDCQkCIwQUDAIBAwMBCgECAgYIBAUCCAMCDhMDAwUDAgoCGwQFBQ0MAwEEAQEMAQICBAoBCgEHAgECAQ8DAQIBCwsDAgoCHAUGAwkHAgMDAQMCAQEBCwEEAQQfAQIKAgkCAQsIAQIEAQQBAgECAxwIBAIEBwQCBAEDAwEBAQgBAgICAgQJAQwDBwYBCAMGAgEMBgEDBAIEBAIDExMEBwUBBAEDAQIBAQcBAgICAgECAgwBCwEBGgIGEAYCAgQCAwUCBBEBAQ0ECAoCAwIEBgIIAwIbGwEGEAUEAwMCAwUCBQ0BBgYEBAIDCwEDBAEIAQEBBgUCCwEOCQEIBQYBCgsCAQMEBQEDBAQDBgsFBwMFAgsBAwYCBgEFAQIHAQwBDAgBAwMCCgwCAQoDAQQDCwMZBQMHAgsCAggCCwICBgEOAQoGBAEGBgQBAgUBBAMBCwICAwEBAgECCAMMGAIKAwMJAwIBBwECFwEIBAECAwEHCAICAgUBBA8CBgIBAgIECAkVAgsDAwcBAgQCAQQBBQIBAgMZAQMBChABBQEFBwEFCgECBgMgAgsEAwgBAQYCAQMBAgEDAQEHAgkBAwEHAgMBCAQHCAEFAQEBBAoOAQMhAwwEAwoIAgECAQICAwsBCQEDAQYBDAEMCAEHAQEBBwIPAggWBBAEAQkBAgkCAQIBAQECAQIMARIBGwMBAwIEAQEBAwEPAgYBBAIWFA4CAgoCAQIBAwIBDgEBAQYBAwEEARsEAQMCBAIFAgUEBAIFAhYWDwMBCwQBAQECBAEQAQ8BGwQBAgIHAwUCBAIGAgMDEgUGCg4BAg4GAwEFAg8BBgEMARQIAQIFAgQFBQgEAwEFAhANEAIBDwQBAQEEHQEDAQgBGAQJAgUCBQEEAwICAgICAQICEQ8DCBQBAwMBAxgBBgELAQUBDAEGBAkBBgEFAQUBBAIBAgIBAx0FCBoDAQEBARgBBgIKAQUBDAEHAxABCwIFAQECAQEBAQEYBgkdAwcBFQIEAggBAQIZAw8CCwIFBAICBwsJCCEBAQMBARoCBAIIAQECGQMcAgYEAgIWCiUCAQISAgYCBAIIBAEBBgEQAxcBDAgCAQoWIgICAREEBQIEAwQBAgQBAQUCEAMHAg4BDQgJExkBDgITAgICBAIEAwQBAgQBAQQDEAMQAQYBDQgLBxEDDAERARQBCQIEAwQBAQUBAQMCEgMXAgwDAgQOERABKQQFAgQCBQEBBwMCAwINAQEBBAEIAQoBDQEEBA4FAQIUAg4BBwEUBgQCBAIECgMCAwIIAQQBAQEUAQMBDQIEBQoGAQIIDRgCDwMBBAEBAwMEAgQKAwIDAggBBgEFARICFAUMAwECARQnBwEBAQEBAQECBQIDCwICAwMGAQEBBQIFAg4BAwEVAgEDDQMBESgHAQMDAQECAgEBAwIMAgIDAgcBAQEFAgYBDgEDAgcBDgEBBAoFAgsqBAQFAgECAgIBAQQBBQEGAgIDAgMBAwEBAQIBAgIHAQMBCgEDAQgCDQEBDwEDAgYqAgEDAggDAQEDAQECAgEKAQIDAgICBAEEAgIBAQMMAQkBAwIBAQUDDQECBQgFAwIsAwEGAgQCAgECAgEBCgECAgICAgMCCQECAQIDDAEKAQMBBgEBAwQBCAECBAsEAwEiAQgCAQQBAgICBAEBAwEBAgkCAwEBAwICAgQBAwEBAQIBAgMNAQkCAgIBAQYDAgQHAQIEDAQjAwYCAgEBAQMEBAIBBQEDAQUCBgICAwIJAgEBAgIBAQ4CCAEDBAcBAwQIAQIDDQQhCgECBQMDAQIBAQYBCAMGAgEEAQoBAgEBAwEBDwIGAwMDDAQIAQIEDQQeBgUBBgIDAgICAQUBAwEFAgYCAgMBCwEBAgECAQIQAgYDAwMMBAwGAwQEBRoCAQICAg4CAgIBBQEDAQUDAQIDAgEFAQwBAgIBAhECAQICBQIDDAUMBQQFAwYrBAICAQkCAgUGFQICAQEDEgUCBgEDDgEBAQ0FBAUDCSQFAgICCAICAgMBBgMBAwEIAQQBAwEBAxMNAQMgBQMEBBEYBgMBAggDAgEGBgECAgEBDAEFBBQEAQgBAyIKBxERAwICBAECCAMDBQIBAwIBBAQJAQYCAQEIAQYDAQUDAwEIFAEOCwYLEAEBAwIDAwICBQECAwMHAgICBwUNAgECCQEHCAQCAgcUAw4LBxMEAwkCAgUBAgMDBQcBAgYDDgMBAgoCBwUBAgQBAwYFARACBQIBAwQKCAsFBAsCAgQCAgMEBQMCAQEBAQIFAw0DAQMLAggDCQEEBQUBEAIGFQ8GDQICAwMCAwQFAwIBAQICAgQDDAQBAw0CCAMIAQUFBAIQAwcJAhcPAgIEAwICBQUCBAEBAQMKCgQBBA4DEwEFBgIDCwERAwsJFAICAwQCAQYFAgYBBAgBAgcDAQECAQECEAMTAQYFAgQLAiYDDQIDAwQJBQIGAgEIAQMCCQECAQECAhIDEwEHBQEEDAYCBQMJBgUPAgMDBAoFAgYCBQUDAwYCAQIBAgEDFAQRAgkOCxUWAgIEAwoHAQwBAgQBAQECBAMBBgEEFwQHBgIECREuAgIEAwUBCBEBBAMBAgEBAgEDBgMEGQMBAgMEAQoKGx4DAQYBBQIDBAERAQUGAwoFAh4BAQIDAggGDQ4iEQMDAgISAQUOAQQFAh4BAgQCAiETBwMKDAMCAwcCBA0BBgsCBAYCAgECAg8CDQclGQUEAwUFAQQIAgURCwIFBgIDAgIECgIUBCoLCgMFBAsEAgECCA8FAQQDBQQBAgIDBA0CAwMUASYBEgQFBAwEBwkNBQECAQEEBAMCAgIDAgMDBwUBAgIBCQIBAQICKAUNBAYDDQUCEAcJAgEBAgEEAQcBAwMBCwkEAgICAgQgBAkKEAUMBgEBAwMECgIKAgEBBwMLAwEVBQEIHgcGDwoLBAoFAwkQAgoBAQILAwETCwEEHEQCAwQCAg8DAgEFAgICAgMGAQECARUIAQEBAxoXBSEBCAECBAMCAQUFBQoBAgMCBQQECwkMAgQWFAcDARMDCwEIAQEBAgIDBgECFwIBBwICAQIZBQsRDAYEAgECBAIBAQYBHAEDBgEBBQcIAw0JAQYCAxUFDgkLDQ0CAgMKAwUGAwICBAEFBgQBAgYCCgMCEAIJEwMMARAGBgYMBAYFAQUDEQIFBQUBAgUCAQEKAQEBAQIBDQEQBAkIAxEGAQQFAQEEFA0CEQIFBgEBAgECBQQEAggLAQQCHQ4CCQ8DAQIECwQEDgEGAgkCBQYBAQMBAQUDBQIBBQIKAwQBAgEeEhwJCAIOAgQDCAMEBwEBAwECBAIHAQEGAgoCBQECAxQXBAMYBxkCBAYFDgUBAQ0CAgMBAwEJAwQBAgIBBA8UBgQYBSIIAw0FAgEMBQEHAQgDBQECAioFGgIlBgQNBggEBAQBCQEHAgUBAgIBASIFKgETAQQHBg0GBwgCDwQEAggBGA4rAhkEBgkEAQcHCgEYAQIBVQQgCgUDBAkCARQBCwECATMFGwYTAQsKAwYDCQIBJAEyBwkBDQkTAREEAgcBAwQEAgERAQsBEwEjFgkJFAESAwIECwQBAhIBCgETBBwSAQQOBBYDEQMEAQwEAQISAQoCEgEBDAkKCgYTAxgCEQQQBSACEgEEFBEFEwQNAQoCBQMKBA8FIQMEAQwBAgEkAxUGDAIJBAQBCwQNBwQBHQMEAQwBAgIhAxYGCAIBAwoDDgECAwoKBAEeAwUBCwECAx4EFQgFCAsBDwECAwkKBQEGAhcEBAELAgEECgcNAxMJBwUbAgIDBgwOARgEBAELAgIEHQQPCgkDHAICAgUMEAIXBQQBAwIGAgIFGgQPCgoBHgEDEhEDFwUEAQMCBgICBhgEDQspAQQRBAIMAw8BCAUIAgUDAgc=";
const ANCHOR_RLE = "iwQKVA5QEk0USxZJCQYJSAcKB0cHDAdGBg4GRgYOBkUGEAZEBhAGRAYQBkQGEAZFBg4GRgYGAgYGRgcDBgMHRwcBCAEHSBhJFksUTRJQDlQKVwhYCFgIWAhDARQIFAEsBg4ODgYpOCc6JjomOiY6JzgoBwwSDAYsAhMIEwJDCFgIVwpWClYKVgpWClYKVgpWClYKVgpWClYKVgpWClYKVgpWClYKVgpWClYKVgpWClYKVgpWClYKVgpWClYKVgpWCjECIgwiAgwCIgwiAgsEIQwhBAoFIAwgBQkGIAwgBggHHwwfBwgIHgweCAgJHQwdCQgKHAwcCgcMGwwbDAYNGgwaDQYOGQwZDgYPGAwYDwYRFgwWEQYRFgwWEQYLHAwcCwcLGwwbCwgEAQcaDBoMCAQCBxkMGQcCBAgDAwgYDBgIAwMJAQUIFwwXCAUBEAkVDhUJFwoTDhMKGQoREBEKGwsOEg4LHA4KFAoOHRICGwESH0AhPSU6JzgpNiwyMC40KjgmPCJBHEcWTBJQDlQKVwhZBlsEXQKPBA==";
const TUDOR_ROSE_RLE = "jx4FAQUBAuEBERsBxAETFgPFARMTBcYBBQENEAfGAQYCAQEKDgjGAQgCDAoLxQEIAwMBBwkMxgEJAwEBBwkGAQXHAQoBAQEEAQMHDcYBDAEBAQMBBAUGAgEBBcUBCwMBAQIBBAUGAgfGAQ0BAQEBAQQFBgEIEQWxAQ0BAgEEBQMBAgEIEAexARABAwQFAgMBBBECAQMBBK0BDAMCAQIEBQUGDwYDBa0BBwMEAQEGBgIICQEEAwECAwIBBK0BDgEBBQYBCAoBBAMDAQEEAQOuAQ0CAQQDAQsKAQUCAgIEAQMCsAEJBAEEAwEEAQQKAgQBAQUBAQECAQIBAbIBBAcCAwMBAQIFCwIDAgECAQUCAQECvwECAwQBBgcBAwICAgEDAQMCAQEBAQIBAr0BAgMJCAIBAgIDAQMBBAEBAwIBA7EBBQEBBQIDBgsBAQIBCAEFAQIEA60BDAUCAwEPAQEBAQYBAgEFAQQBBKsBEAQCAQIPAgEBAgQBAgEDBQECAQECqgEMAQUEAQIBDwIBAQEGAQEEBgEFqgENAgMEBA8CAgcBAQMNqAEKAgQBBAQDDwIBAQEGAQEBBQICAwGpAQsDDw8CAQEBBgEBAQcCAawBBgUBAgMCAwQEDwEBAQETrAEFAwQBBAEEBgIPAQEBAQcBCqwBBAEDAQQBBAEDCAIQBwIKrAEIAQQBBAEECQIPAgEEAgqrAQ0BBAEECgIQAQEDAgoCBaUBFgwCDgEDAQIGAgMBA60BEA0DDQMDBAECAQMBAq8BDw8CDAUCBgEDAQK0AQgSAwsGAgMCAtQBAgsGCQPRAQMBAQkDAgEDC88BAgEBCAYGA9UBBAgC4wEDBwMjAgEEAQWjAQEPAwcCIhCiAQEMAgICBgMfEpkBAggCDQUFAh8SmwECCAINBAQDHg0BBJ0BBwIDDQMEAh4KAQEBBpkBAQoBAgMMBAMCAQEEAhUGAQMDCJgBDAMDDAMDAwUEEgcBAgQHlQEDAg0CAwwCAgMGCA4HAQECCZYBAgEBAQ4BAwwDAQIICQsDAQMCAQEKlwEEAwMKAQ4CAQIICgoDAQMBAQELlwEBBwoCAg0FBg0IBAECAQEECZgBBwELAQENBQcFAQcHBAEQmAEJAQsOBQcGAQcGBAEPmwEIAQoBAwsEBwYCBgcCAQ+eAQcBDgoDBwgBBgcBAQIECp8BBwENCgMHCAEGCA+iAQcBDQkDCAgCBQYPpAECAQQDAgIGCQMIBQECAgUFAgEMowECCgECCQgDBwcCBgQCBAalAQ8DBAIDBwMHCQECAQIEAbUBCQsDBgMICAEBAQMDAbgBBwwDBQMICAEBAQMCAswBAwQDCQUDBAICzgEDAwMKCgICBwQBAcMBAwMCCwgDAQULwgEDAgMMBgICAw/BAQICAxEBAQIEBAELwAEDAQMRAQECAwMBBQEIwAEGEQMEAgIEAQu6AQMCBRECAwgECi0CjQEIEQkBBAECBAYsA44BBxEDAw0BAgIEKgR5ARUGEAIFBAEEAQQBCCkEdgYFAwwFBQEKAgYEAQQBDRQCEAZwDQMFDAUCAgoCBxcUAwcFAwMBAm8HBAQBBwsFAQILAgkRGAQECQMBAQNtBQUCAgIBCAsHCgILDxkGAQ0DAm0EAgMBAwECAQkKAwECCwIMCxwFAQMGCG8DAgUBAgEDAQkJAgEDCgMQAiADAQIBAgIFAQ1xAgECAQMBCQkCAQILAjACAwcBAQECAQICDGMEAgUBAQICAwIBCQkCAQIIAQICLQcCAQIKAQEDDGAEAgMEAgECAQECCwoBAQIIAQEDLAoDCwECCgNfBQECAgIBAwECAQMCAwEECwQIBCwEBQMCGAEDXgQBAgICAgIBAwEEAgECAwwDCgMrBAEFAQICFgECAQJeBAECAQICAgICAgUDBAwDCgMhAwcDAQIBBwIWAQEBAgYCVQUBAQECAgEDAgIHAgQMAwoDAgEeCAEDAQIBCAIbAQdVAgECCAIBAQIGAQEBBQQEBAMKAgICHwcBAwEBAQkDCwEOAQZVAgEDAQICBwEIAgUCBQUDCgIBAiECAQIBBAEBAQoCCgILAQIBAgEDVAMBAwEIAQEBCQEFAgUGBAgFIgQCBAEMAwEBAQMBAQEBDwEBAQNVBAECAQgDCAEGAgEBAgcECAQkAwEEAQ0GAgIBAg4DBFUFBAELBgEFAQECAggECAQSAhACAQUBDAQGAgMBAQEJXQgCCwIDAQUBAgICCAQIAxABAQEBAhIEAgoDBQMCAQEGBwQFVhAHAgEDAgMBAgoDCAMQAQIBAQERBAIBAQgBBwEFAwQCAQECBAlVDAMFBAMCBAECCgMIAgsBBAIBAwECDgQCCgICBQcBAgICAgIEBQIEWQUCCwEDAQUBAQsDCAIMAQMDAQEBAg4EAQcBAwICAQsBBQECAQEECAEDUwQBAQUNAQIBBg0DBwMLAgIEAgMNBAECAQYCAgEBAQwBBgECBAoBA1EGARIBAQEHAQYGBAYDCwICBAEEDQMBAgEIAQECDgEGAQICDQECUAcBEgEBAQcBCAQEBgMLAgEEAgQDAQkCAQIBCgEQAQYBAwIKAQEBA08IAREBAQEHAwcDBAYDCwEBBAIFAgEKAgEBAQoFBwEEAQgCAgIJAQEBA04HAxEBAQEGAgoDAwYDCgIBBAEGAQIKAgEBAQoBBAEHAQMBCQICAggBAQEDTggDAgENAQEBBQIFCQMGAwoBAQQBAgEEAQIKAgELAQYCBAcDAQYBAgEJAgNPCQEDAQUFAgMFAQQLBAUDCQIBAwEDAQQBAQsDAQkBAgEGAgEDAQECAgEBCgIIAQMCAU4FAgECAgYFBQQBBAwEBQMJAgECAQQBBAEBCwQBCAEKAwEGAQEIAQIBCQEDAQNOBgYKBQMTAwUDCQIBAgEEAQMBAgwMAQIBCAIBAgECAgIJAgkBAwEFTBIDAwYCEQQEAwkCAQEBBgECAQILAQELAQIBBwECAQIBAgQIAwgBBAEHShECBwIFEAQEAwgDAwYBAgECCgMCCQECAgYBAgEBAwQFAQMDBAQBBAMFSw8BCQEGEAQEAwgDAgcBBQgGCwMBBAUCAQIBAQMBAgQCCwEDAQZNAgMIAQgCBxEEAwMJAwEHAQEBAwcFDQMBBgECAQICAQIBAQkCCQEDAQNXBAIHAwEBBgwDAgQEAgkDAQcCBAcIAgQBAgECAQcEBQIBAQcBAgEHAQEBBAEBXAIHAgECAQUOBwQCCwEBBwIECgMCCQECAQgCAQIBAgICCgEKAQNZAgEFAQICAwIHEAYDAwsIAQQMAQELAQIBBwMBAQEBBAMHAQEBCAEBAQNYBwMCAQQFAQEDEAUDAw0FAQIBAQ8DAQcBAgEGAgEDAQECAgMBBQECAQoBA1gFBQIBAwkDEAUCAw4DFAMBCQECAQQCBAYIAgIBDAECVwQGAgEDCwMQBAIDDAYTAgEKAgUBBgEEAQgBAwEMAQJXAggFDQMPBQICCwgRAwEMBQcBBAEHAQMBCgEBAQNXAQkFDQQPBAIDCgYBAREDAQwCAQINAQYBAgIMAQJjAw8EBAEJBQEDCwQBARMCAQEBDQEOAQYBAgQIAgNjAxAEAwEKBAEDCwYTAgIBAQkEAQEMAQUBAgEBBAYBBGQDEgQBAQoFAQMLAxUDAgIBBgICAQIBDAECAgICAgUIZgISBwoICwIXAwICAQQBBQECAwECBgIEAgEBAwUEaQEQCQoICwIXBQILAgcBAgEEBQiFAQYKCAoCGAYBCwMGAgICAQIMAwR/BgkHCgMYBgEMAQEDBQMBAQ4BAQEDgQEFCAgJAxcBAQUCDQkCAg4BBoEBBgcHCgIXAgEFAQwDCgEPAQaCAQYGBwkCBQERAwEEAgsDCgEMAQIBBoMBBwUGCQIEAREDAQEBBAELAxcBAowBCAIHBQIBAgMCEAMBAgIDAQEBCQIYAQJ9BA0IAQcFBQICEAcBAwIBAQgCEAUCAQMuBEUMDQ4GBAIBEAgCAwEGAQICFwICKAEDBkQQCREGAwECEAIIBAIDAQMCCwECCQQnAgEIRAcCBwMYBgUbBQIEAwoBAgILJg1CDAICAgcHDgUFGQIBCQEBAgkBAQIMIwIBDUEPAgUPDQQEGAQCBQICAQEBAgEGAgolEUAOAQQCAgwRAwUXAwgGAQMBBAIHKAwBBT8IBgMDBAsEBwgDBBcDCQYBAwQGAwIlDAEFQQoCAgEDAQQKAgwIAQQWBAkGAQsCAQEEIQEBCAEDAQg+CgECAQUBBAkCDwwSAQIDCgQFBwIHIgoBAgIIPQkDAgEEAgQbCxIBAQQKAw8EAQIhCwEBAgk8BwQEAQQBBRwLEQUMARIFIAwBAQEJPQcDCgEEHwoRBCAEIAwCAwIFPAcCAQEEAQoYBgcFEAQhAx8HAQQGBj4FAQMBBAEJGQ0CBQ4DIwEgBwEEAgw7BQEDAQ8YDwIGCwREBwEDAg07GBcTAQcJBkAJAQICDTsXGAYLDQcFQQkDAQENOxYYBBEMBQRCBAEEAgEBBwEFPBUYAxYLAgUnBQMBEgQBBAEBAQQDBjwEAwsBARoCGgkBBCgLEAQBBgUJQwMDAh4BGwoBBCkLAQILBQEDAQEBD4IBDAEDKg8KBQECAQEBD4IBAwYEAQMBAicQCQUBAQECAQ6CAQENBAEEEwESBQELBwUDAQEOkQEEAQYQAhEGAgIBCAcFAQEBDpIBBAEIDgIRBwIBAQgHBAECAQMFBpIBBAEJDQIRCAMJBgQBAQYKkgEEAwgLAxEFAQMCCQcCAQIBDVQBPwQFCAgFEQcECQYCAQEBDVUCPgQGCAYGEQoBAwEGBwIBC1cDCAcEBA4BFwQIBwMBAQURCwICAQYGAgELWAUFEwgEFwQJBgIIEQwBAQEHBgIBCVoGAxUFBRgECgQCBQEDEg0BBwUCZQcBAwYGBQMDBhICBAQMAQEGAQQTBwUBAQcEAmUDAQMBAgEFBwUBAgIHEwMCBAIBCgsBARIMAQEBAQEEAwJnAwEBAQIBEAEEAgYVAwEEAQIKBQIGEwsBAQEBAQQDAmcDAQEBGQECAQMWCQoGAQcTDAEBAgMDAgkKVwICGQEBAQQXCAoFAQgGAQwPAQMDAgYBAQ1RBAUYAgQYAwEDCwQBCAcBDQYHAQEDAwIFE00HAxcgAgEDCgUBCAYCDgsBBAMCBQUBDkwDAgQCCwELAwYXAgEDCQUBCAEBBQIQCgEBAQEDAgQFAQcBCUkDAQcCCgECAgYCCRcFCAUBAgEFAQMDAhIJAQIDAgQFAQYCDEYDAQkCCAICAgUCBgIDFgUIBQMFAwMCAhMJAQEDAgQEAQUCD0UDAQoIAQICAQEBBAEJAQMWBAgEAgkBAwICFgQDAQIDAwQCAwMPRgMBCgEGBQEBAgECAgkBAxYECAQBCQEFAQIdAgECBAEDCAcKRAMBBwMIAgICAwMLAQIBAhMFBwQBCAIIHQIBAgQGBgUGB0IEAQUCDAEEAQQBCwECAQgOBAcDAQgDCR0EAQQFBQEGAQxBBAEFAQgCBAEDAQUBCgECAQcPBAcCAgYGCB0HAgQBBgEGAQxAAwEFAQkDBAEDAQUBCAEEAgQQBAgBAgYHBx0FAwUCBgEGAQw+BAEFAQgCAgEEAQMCAwIHAQQBBBIEBwECBggGHQMGBQIGAQ5CAwIFAQICAQMFAQMBBAIDAQcBBAEDEwQHAQEFCgccAgcGAgYBCkQEAQUEAwEGAwMBBQECAQcBBAECFAQHAQEEDAYcAggZQwMBAQEFAgMBAwMDAgIBBgEBAQgBAw0BCQUIAw4FHAIJFkQDAQcBBAUHAgIBBQECAwUBBAECCgEJBAgCDwYaAwsQSAMBBwEEAQMCCAIBAgQDCAEDAQgEAggFBwERBRMCBQIND0gCAQcBBQEEAgkJCQEDAgoBAgkEBwEMCxEEBAIPAQEFTgIBBwEFBAIBCQQDAggBAQEDAQ4IBQYBDgkRBAQCZAMBBgEEAQEBAQEDAQYCAQEFAQEBCQICBgsHBAYBEAgPBQMDZQMBBQEDAQIBAQMBAQUBAgEGAQEBCgECCgkFBQUBEgYPBgIDZgkBAgECAQEDAgEDAgEBBgECAQoBAg0IBAQFARMGDQcCAmgIAQIBAgIBAgIBAwEBAQYCAgEJAQMPCAIFBAEUBQwEAQQCAWQEAgQEAQEFAQIDAQECAQYBAwEIAgIPEAQBFAYLBAEFAQFjBgYCAwIBAgIDAgkBBAEHAQQNBAINAwIUBQ4BagQGBQEBAgICBQICAQUBBQIKFwoDAhQEAwoHC1oIAgYBAgIEAgIBAwEEAQUBAQMGGwkCAhUBAiFXCQEHAQQEBAEDAQMCBAIDBwMZCQECFyRZBAEIAQcBAwEEAQMBBQEGBAUZCAIBCgIKJgoCUQgCBwMEAQMBBQEIBAUaBwECCQQHBQgOCAQIBFACAQcCBwEDAwEDBAEKAQMBBBoJCQUGBAIGBAgEBQMEBQZQAgEJAwgEAQEDAgwBCBoICQkBBAIDAgQMBAIDAgMCCFEDAQEBBgIBAQYBBQECAg0BCRoICQgBBAECBwQGBAcCAQQBCFICAgsBBAIFAQEDDQIGEwQGBwkDAQQBAwECAQcCCgIHAQECAwEEAQNSBAIKBAEBBQMBAQ4WCwQHCAMBAwIDAQwEAgMKAQIBAwEDAQNUBQINAQYBCwEBAQIVDwMGCAQBAgIDASIBAwEDAQRUBgEMAQYBDAICFhACBgYGAQIBAwEiAQMBAgEFVQYBCwESAgMUFAEGBwQCAQEDASIBAwEBAQRZBQEJAg0FBBQJBwwKAgMDARABFQMBXQQBAQEHAgsCCBUFDggCCQYTAg8BAwYJVAQBCAIIAQEBCRUEEwQCDAQTAhMEDFQDAgMBAgMHAQECBxYDFgICDgQDAQ4CDgEDBA5UBAMDAwgCBRkCGgUGBQMRAw0BAwQFBgVUCAEBAwIBAwIEGwEaBQIFAQUDEAECAQ8EBAIFAgVUBQICAQEBAwMFNgUBCAIDBAMBBAUCAQIBAgUEAQIFAwEIAgVZBgEJNwQBAwELBAUCBAQCBAMDAQEDBAMBBgICAgRYAwEDAgY4BAICAQwFAgIIAQMCBwMCBQwBAgEEWQZABAECAQoBAwQCAQQDAwECAQMDBAEBBQ4BAQIEWAVBBAECAQsBAgYEAQMBAgQCAQICBAUDAQsBAgEEWAVABQECAQwBAgQEAQUBAgICAQUBBAMDAQwBAgEEWAQTAS0FAQ8BAgMEAQEBBwIJAQQCEAECAQRZAhQCKAICBQECAQ0DBQIJAgkBBgMNAQIBBQEDVAIUBAMBHgcBBQECAQwCBgIKAgoBBwIMAQIBBQEGUgEUBgEDGQkCBQECAQsCBgIBAQkBDAIGAgsBAgEFAQpjDAIBFQgCBQECAQoCAwQCAQoBCwECBAMBCwEBAgUBCWQQFQQCAQEGAQIBCgEDAhACEAIDAQoBAgEFBQRlERUFAgYBAgEJAgIBAgEPAg8BAgECAQoBAgEGAgVnERUEAgYBDAIBAhICEAEBAQIBCgECAQYBBWgUEwMBBgIMAgEBCwEHAgcBCgECAQ0BBgIDaAUBEBICAgYBAgELAQIBCgECAQIBAQIBAQQCCgECAQsBAQIGAQNoBgEPFQYCAgEDCQIBCwECAQEBAQIBAQEBAgEOCQMBAgEGbAcBDxQGAQIBBQMCBA0CAQoBAQ4EAgMFAQECBmwGAw0TBgICAQcCBAILAQEGAgYBAQsCBAIHAQICBWwEAQICBQEIEgUCAgEJAgQCCgQCAgICAgMLAgQCCQECAgVrBwMEAQkQBQICAQwIBgIBAwIFAwMBAQYJDAECAgRqCgIDAQQBBBAEAgIBDQIGBAQMAQUEBAYCDQECAQVqCgICAQQBBQ8EAQIBDQEKBQEBAwICAQMCAwEBBAoCDAIBAgRrCQEBAgUBBQ8DAgIBDAEDAQoEAgMGAgMECQICAgwBAgEEbAkBAQIEAQUPAwIBAQ0BAgEOBAIFAwQNAgIBDQEBAgNtBQUCAQMBBQ4EAQIBDAICAQoFAQICAgIBAwIBBQoBAgENAQECA2wLAQIBAgEFDgQBAgEMAQICDQEDAgEBAwIBAgMBDQECAgwBAQIDbQsBAgMFDwMCAQEMAQMBDAICAgICAgICAQMCDAECAgwBAQIDbgsBAgIEEAMCDgICAQEBCwUCBgIFCwEBAQIBDAECAQRvCwICAQMQBAECAQwBAwEBAQkEAQMCAgIDAQQJAQEBAwEOAgRxBQcDEgUBDQIDAgcEAQEDAgYCAwEBAwYBAQEEAQ0CBHIMAgISBQIIAQMCAwEGAQQCAgQBAgEDAwEFAQUCAwEEAQgCBXMNAQQQBQMDAQcBBAEJAQIDAgYCAwECCQEEAQcBAgMGeAgEBAoDAg8FAwELBAMBAgEDAwwBAwQQhwEQAgwHAwEKAQMBAgEDAgECAgIJAQQHDGsEFxIECAkDAQwCAQQCBwsBBAkIagoQCwsDEgMBDAIBAQEFAgEBAgsCAhMDYhAKCAMCDQcKAwICAQsCAgEBAQEBAgEBAQICCgICAQQKB2AUBQYIAgwHBggCAgEBAQgCBQEBAQIBBQEKAgIBCQYHXhUCBgoCDAUDAgIIAQIBAgIJAQgBCQEHAQEBAwEBAQkCAgMFXQoEBQIFDQEMBAIEAQcBBQICAQgBCQEJAggBAgIEAgYCBAIEWhAFBAwFCwoBBgEIAQMCBQIUAgUCAwEIAgQCClgRAgQCAgkEAQUHCgIEAQoCCAIWAggBCwEEAgpVEgEDAwQHBgEBAQQKBgEEAQwCBgMWAwYCDAEEAQZYEQEDAwYGBgEIDAICAwEPBgEBGAEBBg4CAwIBWwkJAgICAQYGBQIBAgYOBAESAgIBGAECAhIBBF4NAgICBAEGBQQCAQEBAwUOAwIBARABAwECARIBAgEDARABAQEEXgwBAgIGAQYEBAICAQMCBQ0DAQIBEAECAgIBBgUHAQICAgEQAQECA10LAgEEBgEFBQMBBQEDAQYMAwECAQ8BAgEBAgIBAwMEAwICAgQCAQ8BAQIDXAsEAwEFAQYECAEBAQQBBQwDAgEBDwEBAQMBAwQIBAMBAgIBAQ8BAQIDWwYIBAEGAQYFBwEHAQMNAwICAQ0DBAIUAQUCDgECAQRbCQQFAQYBBQYGAgEBCQ0EAgICCwIGAxACBwILAgICBFoJAgEBBgEMBQYDAQIJDAUCAwMIAQkSCQEIAwMCBFsIAgIBBQIFAQUGBQECAgEBCQ0FAgUDEwECBAIBEwMFAgVcBgEEAQUBDAYIAgIBCA4FBAYBFAQUAQYEBVwFAgQBBgELBgUBAwEEAQcOBwYDAhIEAgEPAQQGBl0EAQYBBQEMBgkBDA8KBAMBEQQCAQ4BAwQJXRwKCAEFAQQTCwIDARAEAgENAQIDC14bCwcDChMLAgICDwQPAQIDC14bDAYEChUKAgIBDwMQAQIBC2AaDQgBAQEIGAkCAgEPAgMBCwECAgliFgECDgUBAgECAQcaCAIBAQ8CAwEKAQICCGQDBQYCBBMIAQoWAwIIAQIBDQMOAQIBCAIDaAEHARgGAQgBARYEAwYCAgEIAQMEAwEIAQIBBwIFiQEGAQgYBAEBAgYCAgUCAQQEAwICBQICBgIBAQOKAQYBBxkDAQMCBgIHAgQEBAIHAgYCAwEDigEFAQcZCAIGAwMDBAEBAQIBBAIEAwYCBAEDigEMGggDBwUFAgEBAgEGBQcDCIwBChoFAQEFEAECAQMBEAQCAQWNAQYcBQoMAgMBBAENCgSNAQUdAw0KAgoCCQ4DjQEEMAQFCgUEoAEEOwasAQI8Bq0BATwF7AEE7AED7gECjhU=";
const LION_HEAD_RLE = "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BAkHBxcTEAgGBwQOTgINAgcDBgQECQgHGBIQCQUHBA5PAQ0CBwMFBQMJCQcYEREJBQcFDV4CBwIEBgIJCgcZEBAKBAkEDV4CDAcCCQgBAgUaEBALAwkFDF4CDAYCCQkBAgUPAQsPDwwDCQUMXwILBgEKCQgQAQoOEAwDCQYLXwIKBwEKCQgCBAoCCQ4QDAMJBgtfAgoRCg0MAgkNEAwDCQYLXwIKEQkMDgMIDAYBCQ4CCQcJYAIJEgkLDwQICwYCCA4CCQcJYAIJEgkKEQMICwYCCA4BCgcJYAIIEwkJEgQHCgYDCA4BCggIYAIHBQENCQkTBAgJBgMIDgEKCAdhAgYGAgwEAQQIFAUHCAYECA4BCggHYQIFBgQKBAEFCBUEBwcHBQYaCAdgAgUHBAoEAQQIFgUGBwYGBhoIB1kBBgIFBgICAggEAgQHFwUGBgcGBhoIBloCDAYCAgMGBQEFBxcGBQYGBwUbCQVaAwsGAgMDAwYCBAcYBgUFBwcFGwkEWwQLBQIECgMEBxgGBQQHCAUGARQJBFsGCwIDBAkDBQYZBgUDBwkEBwITCQNcBw8FBwQEBxkHBAIICQQHAhIKA10GDwYFBAUHGgYEAQgKAwgCEgoCXgYCAQIBBQEDBwQDBgYQAQoGDAsDCAMRCgJfBQEMAggDAgYHEAEJBwsMAgkDEQoBYAUBDQEIAwEHBxACCAcKDQIJAxALAWEDAwMCBwIHCgcRAggHCgwCCQQQggEFCwcRAggHCQ0CCQQQgwEBDQgRAwcHCA4BCgQPkQEJEAQHBwcaBA9sAgQKFQkQBAcHBRsGDmwTEQsPBAYIBBwGDW0VDQ0PBAYIAx0FDm4GBwoJDg8FBQgCHQYNcQENHw0GBQcCHgYNgQEYEgYEFQERBwx2CwIYEAcEFAESBwt0KQ8HBBQBEQgLcywNBwMUAhEICnMtDAcEEwMQCQl0Kg8HAxQCEQgKdCQUCAMTAxAJCXUlEwgCEwQPCgh3JBIJAhMDEAkIeCURCAITBA8KB3kFASAPCQETBA8LBnsEAhUCCA8JARIFDgsGfAQCCwEJGBwFDgwFfgMCCwIJFxsGDQ0EgAECAwoDCBcaBg0NA4MBAQQJBQcVGgcMDgKKAQgIBRQZBwwOAY0BBxgBCBgHDJ4BBhgBCBcIC6EBBBcCBxcIC6QBAxYDBhYJCb8BAwYOAQYKCb8BAwYNAgYJCbEBAQ0EBg0BBgoIsgEBDQUFDAIFCwezAQIMBQUMAgULBrQBAwsFBQwCBAsGtgEDCgYECwMDDAa2AQQKBQQLAwMMBbcBBQkGAwsDAg0EuQEFCAcCCgQCDQS5AQUIBwIKBAINA7sBBQgHAgkEAQ4DuwEFCBIEAQ8CvAEECREUAb4BBAgQFQG/AQMJD9YBAwgP1wECCQ7ZAQEJDeQBDOUBDOUBC+YBCucBCegBCOkBB+sBBusBBe0BA+8BAu4R";
const BEAR_ART_RLE = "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";
const OAK_ART_RLE = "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AwEIAQQDBAIDAQECCAEIAQoDEywVAQgBBgIOBQQBAQEDAwUCBQIEAQgBAgECAQEBAgEEAgoBGCcYAQgBBwQDAQECAgEEAQQDAwMCBQUCAwIJAgQBAgEDAgYCAgIaJhkCEgEBAQMDBgEEAgMLCQEQAQIEAwEZAQkpCQEOARMCBAEHAQQBAwgCAgkBEAECAQUCFQEBAQoqCwIgAQQBCAEHBQYCCAEQAQYCAQEUAQ0qEwEaAQMCBwEHBQgBBwEFAQkCBAIPAhUuDAULAQ0BBAEHAQYBAgIKAQYCAQILAQQCDQEBAQIFDTAJARQCCwEEAQUDBgEOAQIBBAINAQQBDQEBAQgBDC0CAQcBEgIEBAEHBQMCAwUBCQEGAQYCDQEDAQwCCgEHAQQqAgIEBAEBFQITCAUBBwMGAQIBAwIMAQQBGAEHBwImCQUXARABAgcFAQYGBAEHAQsCAwIHAQ8BBwICAQUkDQERAgEBBAIQAQMEBgEHAwYCBgEKAgQBCAULAREBAx8OAQ4EBQEGCAYBBAICAQMBBQUHAQYCAQMEAgUBAQIDBQoCAgMSIBYBBAENBAYDBQEHAQMBBQMJAQEBBQUCAggJBAUKARMfDAEFAwUBBQEFAg0BEAIBAQEECQEHBycBEiADAQgFBgENAQ8CDwEBBQkCBwMYBQ8CDyMVAQ0BEAIEAggHCQIBAQUBBQETCA0BDyQVAQoBAQESAgUCBwgHAQIBCAMGDAoBDAENJhwBAgEBAQ8CBAIFAQcHBgICAQYCBwIMBAYBBwUOJhQBAwEDAwwBBwEFAgQCBgcDBAIBBQEHAwYBAQEPAQECAwETJwEEAwEKAwEDHgIEAQcHAQQPAwYCAgIPAQIBAQIEAgUCBTIhAQ0CBAEHCwIBCgMHAQUBFwMCAQIyAwEeARYBBQEGCQQBCQIPARYBDiwDAQEBAwEhAQ4BBAEHBwQBAgEGAQsBGwEJAQUpAgEIAQEBIQENAQIBAgEGBgQCAQEGAQwBDwEUAQYBAiQIAQcBIAEMAwIBAQEHBAQCAQIFAQUBLAEMIQgBCAEHAQMCCgEHAQIBCQMDAwcDAwUGASoCBgELIgkBEAIDAQsBCAMHBAMDCwEBAgcCDwEGARgBDiIJARIBAwQIAgcEBQQEAwkBAgEIAg8BAQECAgMBBgEOAQ4lCAEQAwMDBgUFBQIHBAMIAQEBCAYMAQECKCQNAQMBAwgHAgUHBQ0GAgkBCAULAhICHB8UAREOBQ0GAREGBAEFAwkDCAQaGxYDEQwFDQcBBwEDAQMHBAEFAgcCBAUiGw4BAwMFCQgKAwECDAcBAgEMBwMDAgMGAgsFAQENAQwcEQEFDhQBAgsHAQMBCxEGAhACGxwQAQUBAwMCAQEFFwoEAQMBAQILEAIBBAIGAQICBwEXAQEgDAEKAwUFCAgDAQUHBAEDAQEDCg8CAQQGAgEBAwEBCAEVIQ0BBgECAQsEDwIBAgYEBAEBAwEBAQEKDQMBBAkDAQwBFh0OAQcFCgcOBgUCBgMBAQIBCQcIAQUJEgEVHQwBBwMCAQoHEAMCAgoFAgEJBAYEBwslHg0BBgMDAQkFCAMJAgMBCQUCAQkCBAMPByccCAEFAQQDAQEEARIJCQUHBBECFAILAQwCCAEHHAcBCwIIAgMEBwwEAQUEBgEBAhACGgIGAQoHBQEDAQIhAgIFAgEECwcKCwkEBQEBAhABDQUHBgMBCwcFLAUEAgIUAwcJCQEBAQUBAgEPAQoLCAYLAQQDBSwCBhMDAgQHCgkBAQMCAQIBDgEIERwFATQWAQUCBwsHAQICAgIBAgYBBQEHEwgCEjkZAQMCBw0GAQECAwECAQUBBQEHEAUBAgEDARQ4CQEOAQUCBQ8FAQIBAwECAQUBBAEHEQYBEAIIOxsDBQ4FAQICAgECAQQBDBAIAgEBFD0OAgwXBwEDAQIBBAELEgYCAwEFAQ85DQECAQ4XBgEDAQIBBAEKEgcBCgECAQ04DQQOFwYBAgEDAQ4TBwEJBQ05DAQIAQQYCQEDAQUBCBMFAwkFDDoGAQMIBwICGAkBAwEFAQgTAgIBBAYJAwEHOAcBAggIHAgCAwINHQYJAgIGPQEMCB0HAQUBDR0GXgcdBwEFAgwdBWADIAMBAwECAQMBCyADYAIhBwECAQQBBgEDpgEEAQIBAgIEAQUBA6YBBAECAQICBAEFAQOmAQcCAQMNpgEFAQIBAQEBAgkBA6QBAwECAQIBAQECAQ2kAQMBAgECBAIBDKQBBgECBBCiAQMBAgEBAQEFCQEFogEDAQIBAQEBBggBBaIBAwEBAgEBAQYIAQWiAQIBAgECAQEHBwEFogECAQIBAQECAQIBAgEHAQWiAQMCAgUBAgEBBwEFogEDAQMFAQIBAgYBBaIBAwECAgEDAgECAQYBBaIBAgICAQECAQECAQIBBwEEogECAQMBAQECAQIBCwEDogECAQIBAgEBAgIBD6EBAwECAQQBAwEQoAECAQMBBAECAhCfAQMBBwICAgUBC50BAwEHAgMCEpwBBQEFAQMCBwELmwEFAgQBAwMMAQeZAQUBAQEDAgIDDgEHmAEEAQYBAgMPAgaXAQQBBwEBAQECCAEIAQaVAQQBBwMCAQoBCQEFjwEIAgcDAQIKAgkBBosBCAMIAgIBDAIThgEEBgkCEgITgwEDAQ4DFQETgAEEAQ0DLXkWAjRxDwYDAjg3";
const PINE_ART_RLE = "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AggBBBAIDwoMDwQPEQIEEwUCEQ8EDwwKDQwHEgICARIHCAQWBAgGEgICARIIDBAEDBACAwIQBgkECwEMBAkFEAIDAhANBBMGDQkBAwMEAw0GCAQNAg0ECAYJAQMDBAMNDQYQCg4FAgIDBgMCAgQHCgMOBA4DCgYFAgIDBgMCAgQPCgwGAgYLBAgIBwQECgMQBBADCgQDCAgHBAwGAgYJBgECAQYVCgoLAxIGEgIMCgoVBgECAQYKAwEEAQMPBAI1CDQDBA8DAQQBAw8GEAUCNQQCBDUCBRAGDwwLBQIJAiQBBgQEBCsCCAIGCwwKBwIHBgcBCgMkAQUEBQUFASMDCwEGBwcCBwUKAh8EIgEFBQYFBQEiBB8CCgIJAQIBHQICAiACBAUIBQQCIAICAh0BAgEJBQMBAQEEAQEBAwIUAgQCAwETAQYCAwYKBgMCBgEXAgQCAwEPAwMBAQEEAQEBAw0GCQ0BAwIFAwMBEQIFAwEHDAYCAwUCEQEDAgUDAwEMCgYOAQIIAgEIBQEDAQIEBgMCAgMBCgMFCw4LBQMKAQMBAgQGAwICAwEFCAECCAIBCAgCCAQFAgMHCAcDAQcEBAwQDAQEBwEDBwgHAwEFBQgCCAMLAgsIAQgKCAEbEhsBCAoIAQgLAhUBAgEMCQEDDQQBFQIGFAYCFQEDDQQBCQwBAgETAQQBCgUFAxACBgcKBRgFCgcFAxACBgUKAQQBCQIDAQICBAICAQQFBgMIAQkDBgQKBRoFCgQGAwgBCQMGBQQBAgIEAgIBAwMCBgYGAQQGAwoCCgISBB4EEQMKAgoCBwQBBgYGAQUCAgoCAgIHAgwECwIOBSAFDQIMBAsCCAICAgoCAgQEASUCAQMaAyQCGwIBAyUBBAEDAQcCHQMCAl0DAgIeAgcBDQQbA2gCBAEXBBMCAgIVAQMDaQQDARUCAgIRAgQCDgEEAQMDawQCAhMCBAINAQECBgIBAQoBBAdtCAMCCgEBAgYCAQEFAgEFCAUGAwIIKwEYASoIAwMGBQgFAQUCAgoCAhIsAQYBCgEGASsTAgIKAgIDBAIMAgQHBAMQAgYBEwEGAgoCBgEaAhADBAIBBAQCDAIGAgcCBwIMAxIDDwEHAgUDCgMFAgcBDgQSAwwCBwIHAgwEEwIWAwsCBwIFBAoEBQIHAgsDFgITBBQBAgI4AQcDBAUKBQQDBwE4AgIBEwFFAgMHCgcDAkUBDQECA0UMCgxFAwIBBAECBkUNCg1FBgIIRg4KDkUIBAIeAQQBBwEZEAoQEwEEAQcBJAIHAg4CDwEEAQcCBAEFAQcVDBQOAQQBBwIEAQUBCQIOAgQCIAEEAgcDAwIFAQgTDBMIAQUBBAIHAwMCIAIkAQIECAQCAgQDCBEMEQgCBQICBAgEAgFGBwgKAwUCFAwUAgQECggHRAkIDAEbDBoBDQgJJgECAQUCAgEKDQgoDCgIDQoBAgEFAgIBBQEDAQICBgEDAQMBBgwIKAwoCAwGAQMBAgIGAQMBAwEDAgEDBgMBAgMCBQsIKAwoCAsFAgMCAQMGAwECBAgGCAESCCgMKAgSAQgGCAEJBhsIKAwoCBsGEgYbCCgMKAgbBhIGGwgnDicIGwYSBhoJJw4mCRsGEgYaCScOJgkbBhIGGgomDiYKGgYSBhoKJRAlChoGEQgZCiUQJQoZCBAIGAslECQLGQgI";
const MOUNTAINS_ART_RLE = "DQMMAwkCCQILAxcEFwcUDC4DMQMMAgoCCQILAhkGDwceDCUENQIMAgkDCQILAhsVKA0aBjgDCwIJAgoCCwIeDjElOwMLAgkCCQIMAmQZQAMLAgkCCQIMAr0BAwoDCQIJAgwCvQEDCgIJAgoCDAK9AQMKAgkCCgIMAr0BAgsCCQIKAgwDvAECCwIJAgkDDAOjAQUUAgoCCQMJAg0DowEHEgIKAgkCCgINA6cBBBECCgIJAgoCDgKoAQMQAgsCCQIKAg4CqQECEAIKAgoCCgIOAqkBAhACCgIJAwoCDgOoAQIQAgoCCQILAg4DqAECDwILAgkCCwIOA6gBAg8CCgIKAgsCDwKoAQIPAgoCCgILAg8DpwECDgILAgoCCwIPA6cBAg4CCwIKAgsCEAKmAQIPAgoCCgMLAhADpQECDgILAgoCDAIQA6UBAg4CCwIKAgwCEQOjAQIPAgsCCgIMAhEDowECDwILAgoCDAIRA6MBAg4CCwILAgwCEgM+DlUCDwILAgsCDAISAzgYUQIPAgsCCwIMAhMDMwgOCE4CDwIMAgsCDAMSBC4GGAZMAg8CDAILAgwDEwMqBSAESgIQAgwCCwIMAxQDJgUkBEkCEAIMAgsCDAMUBCIEKQRIARACDAMLAg0CFQQeBC0DRwIQAgwDCwINAhYEGQUxAkcBEQIMAgwCDQIXBRQENQNFAhECDAIMAg0CGQYMBjgDRQESAgwCDAINAxkTPQJEAhEDDAIMAg0DHAxBAkQBEgINAgwCDgJpAkMCEgINAgwCDgJpAkMCEgINAgwCDgJpAkICEwINAgwCDgNoAkICEwINAgwDDQNoAkECFAINAgwDDQNnAkICFAINAgwDDgJnAkECFQINAgwDDgJnAkECFQINAgwDDgNmAkACFgINAgwDDgNmAkACFgINAg0CDwJlAkECFgINAg0CDwNkAkACFwINAwwCDwNkAkACFwINAwwCEANjAkACFwINAwwCEANiAkACGAINAwwCEQNhAkACGAINAwwCEQRgAkACGAINAwwDEQMyBycCQAIYAg0DDAMSAywPJAJAAhgCDQMMAxIEJggHByEDQAIYAg4CDQITBSAGEAUgA0ACGAIOAg0CFQQbBhYDIANAAhgCDgINAhYGEwYcAx8DQAMXAg4CDQMXCgUKIAMfAxMJJAMXAw0CDQMaESYCHwMSDiECFwMNAg4CIAMuAiACGggfAxYDDQIOAlECIAMdBh0DFgMNAg4DUAIgAyAEHQIWAw0CDgNQAyADIAQcAxUDDQMOA08DIAUfAxwDFgINAw4DTwIjBR4DHAMVAg0DDwNOAiQJGQMcAxUCDgIPA04CJwUaAxwDFQIOAhADTQJGAx0DFAIOAhADTQJGAx0DFAIOAxADTAJGAx4CFAIOAxAESwJGAh8DEwMNAxEESgJGAh8DEwMOAhIESQNFAh8DEwMOAxIESANEAiECFAIOAxMERwNEAiEDEwIPAhQERwJEAiEDEwIPAxQERgNCAiMCEwIPAxUFRANCAiMDEgMPAxYERANBAiMDEgMPAxcFQgQ/AiQDEwIPAxkEQgQ+AiUCEwIQAxkFQQQ8AiYDEgMPBBoEQQU6AiYDEgMQAxsFQQY2AigCEwIQBBwEQggyAigDEgMQAx0EQxAnAikDEgMRAx0ERw4kAikDEwIRAx4ETwciAioDEgMRAx4EUQYfAisDEgMRBB4DVAQeAiwCEwMRAx8DVAMdAi0DEgMSAx4EVAMcAi0DEwMRAx8DVAMbAi8DEgMSAx8DVAIbAi8DEwMRAx8DVAIaAjEDEgMSAx8CVAIaAjEDEwMRAx8DUwIZAjMDEgMSAx4DUwIZAjMEEQMSAx8DUgIYAjUDEgMSAh8DUgIYAjYDEQMSAx8DUQIYAjYDEgMRAx8EUAIXAjgDEQMRAyAELgkYAhcCOAMSAhICIQUbGRgCFwI6AxEDEQIjBwsZJAIXAjoDEQMRAiQbMwIWAjwDEQIRAygKPwIWAjwDEQIRA3ECFQI+AxADEANwAhYCPgMQAxADcAIWAj8DDwMQA3ACFQJAAxACEANvAxUCQQIQAhADbwIVAkIDDwIQA28CFQJCAw8CEANvAhQCIQccAg8CEANuAhUCHg0ZAg8CEANuAhQCHAMJBhcDDgIQA24CFAIaAw4EFgMOAhADbgITAhoCEQUUAw4CEANHAiQCFAIYAhUEFAIOAhECPQslAhMCGAIXBBMCDgIRAjgLKgITAhYCGgMTAg4CEQI0BzECEwIWAhwDEgIOAhECMAU3AhMCFQIdAxICDgIRAysFOwISAhUCHwMRAg0DEQMnBT4CEwIUAiADEQINAxIDIwVBAhICFAIiAxACDQITAyAERQISAhMCIwMQAg0CFAMbBUcCEgITAiUCEAINAhQEFgVLAhICEgImAhACDQIVBRAGTgIRAhICJwIPAw0CFggFCSUBKwISAhECKAMOAw0CGBAoBSgCEQIRAikDDgIOAh0DMQYmAhECEAIqAw4CDgJUAyUCEQIQAisDDgIOAlUDJAIQAhECKwMOAg4CVQMjAhECEAIsAw4CDgJWAiMCEAIQAi0DDgIOAlYCIwIQAg8CLgMOAg4DQwUNAyECEAIPAi8CDgMOAz0KDgMhAhACDwIvAg4DDwI5BxUDIAIQAg8CMAIOAhADNAUbAyACDwIPAjECDgIQAzAFHwMfAhACDgIyAg4CEQMsBCMDHwIPAg8BMwIOAhEDKAUmAiABEAIOAjMCDgISAyQFKQIfAg8CDgI0Ag4CEwQeBS0CHwEPAg4CNAMOAhQEGQUxAh4CDwIOAjQDDgMUBhEHNAIeAQ8CDgI1Ag8DFhc4Ah4CDwEOAjYCDwMZEDwCHQIPAg4BNwIQAmUCHQIOAg4CNwIQAmUCHAIPAg0COAIQA2MCHQIOAg4BOQIQA2MCHAIPAQ4COQIRA2ICHAIOAg0COgIRA2ECHAIOAg4BOwISA2ACHAEPAg0CHAMcAhIEXgIcAg4CDQIaBxsCEwRdAhsCDwEOAhkCAwMbAxMEWwIcAg4CDQIZAQYDGgMUBVkCGwIOAg4BGAIHAxsCFQVXAhwBDwINAhgBCQIbAxYGVAEcAg4CDQIYAgkDGgMYByoGIAIbAg4CDgIXAgoDGgMaChsPIAIcAQ8CDQIXAgwCGwMcKiYCHAIOAg4CFwENAxoEIBoxAhsCDwINAhcCDQMbA2oCHAEPAg4CFgIOAxwDaAIcAg4CDgIXAg8DHANmAhwCDwIOAhYCEAMcBGQCHQEPAg4CFgISAx0EYQIdAg8CDgIWAhIEHQRfAh0CDwIOAhYCFAMeBVwCHgEQAg4CFgIVAx4FWgIeAg8CDgIWAhcDHwVXAh4CEAEPAhYCGAQfBVQBIAEQAg4CFgIaBB8GUAIgAg8CDwIWAhsEIAVOAiACEAIPAhUCHQUgBUoCIQIQAg8CFgEgBSAFRwIiAhACDwIVAiEFIQVDAiMCEAIPAhUCJAUhBT8CJAIRAg8CFQImBSEEPAImARECEAIUAikFIAU3AycCEQIPAhUCKwUgBDQDKAIRAhACFAItBSAFLwQpAhICEAIUATAFHwUrBCwCEgIPAhQCMgUfBCYFLgISAhACEwI0BR8EHwcxAhMCEAITATcEHwQWCzUBEwIQAhMCOAUeBQ0NOQITAhACEgI7BB4FCwVBAhMCEQISAjwEHwVOAhQCEAISAj4EHwdLARUCEAIRAkADIQhHAhQCEAISAkEDJANHAhUCEAIRAkIEbAIWAhACEAJEA2wCFQIQAhEBRgNqAhYCEAIQAhwNHQNpAhcCEAIPAhkUGwNnAhcCEAIPAhgDDwYZA2cCFwIQAg8CFQMVBRgCZgIYAg8CDwIUAxgFFwNkAhgCEAIOAhQCHAQWA2MCGQIPAg8BEwIfBBYCYwIYAhACDgIRAiIDFgNhAhkCDwIOAhECJAMVA2ACGgIPAg0CEQIlBBUCXwIaAg8CDgEQAigDFQNeARsCDwINAg8CKQMVA10CGwIOAg0CDwIrAxUDWwIbAg8CDAIPAiwDFQNaAhwCDgIMAg4CLwIVBFgCHAIPAgwCDQIwAhYEVgIdAg4CDAINAjEDFgRUAh4CDgEMAg0CMgMXBVIBHgIOAgsCDQIzAxgJTAIeAg0CDAIMAjUCGgZMAh4CDgILAgwCNgJqAiACDQILAgwCNwJpAiACDQILAgwCOAJoAiECDQILAQwCOQNlAiICDQILAgsCGQUcA2MDIwENAgsCCwIWCxoDXgYkAg0CCgILAhUDBwQaAkoXJgINAgoCCwIUAgsEGQJCGSwCDAILAgsCEgIOBBgDOww+Ag0CCgILAhICEAMYAzYJRQINAgoCCwIRAhMCGQMwCEsCDAIKAgsCEQIUAxgEKQhQAg0BCwELAhECFQMZAyQIVAINAgoCCgIQAhgCGgQcCVkCDAIKAgoCEAIZAhsEFAtdAgwCCgILAg8CGgMbBwUQYgINAQoCCwIPAhsDHRNpAQ0CCgIKAg8CHQIgBXMCDAIKAgoCDwIeApcBAgwCCgIKAg8CHwOVAQIMAgoCCwIPASADlAECDQIKAgoCDwIhApQBAQ0CCgIKAg8CIgOSAQIMAgoCCgIPAiMDkQECDAIKAgsCDgIlA48BAg0BCwIKAg8BJgSNAQINAgoCCgIPAicEiwECDQIKAgsBDwIpBIkBAg0CCgILAg8BKwWGAQINAgsCCgIPAi0GggECDgELAgsBDwIwCH0CDgIKAgsCDwIyDnQCDgILAQsCDwI3CXQCDgILAgsBDwK0AQIOAgsCCwIPArMBAg4CCwILAg8CswECDwILAgsCDwKyAQIPAgsCCwIPArIBAg8CCwIMAg8CQCVMAg8CDAEMAg8CPS1HARACDAIMARACZAlCAhACDAIMAg8CagY/AhEBDQEMAhACbQU8ARICDAIMAhABcAU4AhICDAIMAhACcgQ2AhICDQIMAhACcwQzAhMCDQINARACLwo8BTACEwINAg0CEAIlEz8ELQIUAg4CDQIPAiEMTAQqAhUCDgINAhACHgZWBSYCFwIOAg0CDwIcBF0EIgMYAg4CDQIQAhoDYQUeAxkCDwEOAg8CGQJmBhcEGwIPAg4CDwIXAmoIDgccAg8CDgIPAhYCbxYfAhACDgIPAhUCdA0jAhACDgIPAhQCpQECEQIOAg8CEwIeB4ABAhECDwIOAhICHxN0AhICDgIPARICJxFuAhICDwIOAhECMgpqAhMCDgIOAhACOQhmAhQCDgIOAg8CPgZjAhQCDwINAg8CQgVgAhUCDgIOAQ8CGwUlBV0CFQIPAg0CDgIYCCgFWgIWAg4CDQIOAhYFMAVXAhYCDwINAQ4CFAQ1BVUCFwIPAQ0CDQITAzoFUgIYAg4CDAINAhICPwVOAhkCDwIMAQ0CEQJDBUsCGgIOAgwCDAIQAkYGRwIbAg8CCwIMAhACSgZDAhwCDgILAgwCDwJOCD0CHgIOAQwCCwIOAlMLNAMfAg4CCwILAg4CEAo9EyQGIQINAgsCCwIOAhAQPjMkAg4CCgILAg0CHAlHIygCDQILAgoCDQIhB48BAg4CCgIKAg0CJgWNAQINAgoCCgIMAioFigECDQIKAgoCDAItBYgBAg0CCgIJAgwCMASGAQINAgoCCQIMAjIFhAECDQEKAgkCDAI1BIIBAg0CCQIKAQwCNwWAAQIMAgoBCgILAjoEfgIMAgoCCQILAjwFfAENAgkCCQILAj8FeQIMAgkCCQILAkEGdgIMAgkCCQILAkQHcwENAQoBCQILAkgIbgIMAgkCCAILAhIGMwtoAgwCCQIJAgoCEgwyFVoBDAIJAgkCCgIYCjUdSwILAgkCCQILAh0HQhNFAgwCCQEJAgsCIgVMCkECDAIJAggCCwIlBU8HPgIMAgkCCQELAigFUQU8AQwCCQIJAgsBKwRSBDoCCwIJAgkCCwIsBVEEOAIMAggCCQILAi8EUQQ2AgwCCQIIAgwBMQVQBDQCDAIJAgkCCwIzBU8DMwIMAgkCCQILAjYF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";
const COMPASS_ART_RLE = "PALQAQPjAQPPAQPkAQLPAQPkAQLPAQPlAQLOAQPlAQLOAQPlAQPNAQPmAQLNAQPmAQPMAQPnAQLMAQPnAQLMAQPnAQPLAQPMAQMZAssBA8oBBRkDygEDyAEFHALKAQPGAQUeAsoBA8QBBSECyQEDwgEFIwLJAQPAAQUlA8gBA74BBSgCyAEDvAEFKgPHAQO6AQUtAscBA7gBBS8CxwEDtgEFMQPGAQO0AQU0AsYBA7IBBTYDxQEDsQEEOQLFAQOvAQQ7AsUBA60BBD4CxAEDqwEEQALEAQOpAQVBA60BMZABBEQCngFPgAEDRgKTAR8RAxIfdgFJAokBFyIDIxe3AQKBARQtAy8TrwEDeRI2AzgRqQECdA8+A0APowEDbQ5FA0cNnwECZw1MA00NmQECYg1RA1MMlAEDXQtXA1gMkAECWAtcA10LjAEDUwphA2ILiAECTgtlA2cKhAECSgpqA2sKgQECRQpuA28KfQJCCXIDcwp5Az0JdgN3CXcCOQl6A3sJcwM1CX0DfwhxAjIIgQEDggEJbQIuCYQBA4YBCGoDKgiIAQOJAQhoAicIiwEDjAEIZQMjCI4BA5ABB2MCIAiRAQOTAQdgAh0IlAEDlgEHXgIaB5cBA5kBB1sCFweaAQOcAQdYAxMHnQEDngEHVwIQB6EBAqEBBlUCDgakAQKkAQNWAgoHpgEC/QECCAapAQL9AQMEBqwBAv4BAgIGrgEC/gEHsQEC/QEGswEC+gEHtQEC+AEGAQO0AQL2AQYEArQBAvMBBgcDswEC8QEGCgKzAQLvAQYMArMBAu0BBRACsgEC6wEFEgKyAQLpAQUUA7EBAucBBRcCsQEC5AEGGQOwAQLiAQYcArABAuABBh4CsAEC3gEGIAOvAQLcAQYjAq8BAtsBBSUDrgEC2QEFKAKuAQLXAQUqAq4BAtUBBS0CrQEC0wEFLwKtAQLRAQUxA6wBAs8BBTQCrAECzQEFNgKsAQLMAQQ5AqsBAsoBBToCqwECyAEFPAOqAQLGAQU/AqoBAsUBBEEDqQECwwEFQwKpAQLBAQVFAqkBAsABBEgCqAECvgEESgKoAQK8AQVLA6cBGKUBBE4CgwEBIyWWAQVPAnoLIgIWDZUBBFICcRIjAqYBAQ8EVAJqDy0CpgEBDQVVA2IONQKlAQIMBFgCXwo8AkYDXAIKBVkDXgRCAkYIVwIJBFwCpAECSAtRAwcEXgKkAQJOCkwCBwRfA6MBAlIKRwMFBGICowECVwlDAgUEYwOiAQJcCD8CAwRmAqIBAmAIOgMCBGcCNgNpAmQFOQIDAmoCMgdoAmgBOAMDAWsCLghrAqEBAnADKgdvAqEBAnECJwdyAqABAnIDIwd1AqABAnMCIAZ5Ap8BA3MCHQZ8Ap8BAnQDGQZ/Ap4BA3UCFgaCAQKeAQJ2AxIGhQECngECdwISA4gBAosBAw8DdwKdAQKLAQYMAnkCnAECjQEGCQN5ApwBApABBgYCegObAQKTAQUEAnsCmwEClQEIfAKbAQKYAQV9ApoBApoBBnoCmgECmgEIeAOZAQKaAQIDBXcCmQECmQECBgV1A5gBApkBAgkDdQKYAQKYAQMLAWIBEgKYAQKYAQJtBBEDlwEClwEDawUTApcBApcBAmoFFQOWAQKXAQJoBRgClgEClgEDZgUaApYBApYBAmUFHQKVAQKVAQNjBR8ClQEClQECYgUhA5QBApUBAmAFJAKUAQKUAQJfBSYDkwEClAECXQUpApMBApMBA1wEKwKTAQKTAQJbBC0DkgECkgEDWQQwApIBApIBAlgEMgORAQKSAQJXBDQCkQECkQEDVgM2ApEBApEBApEBApABApABA5EBApABApABApIBA48BApABApMBAo8BAo8BApQBAo8BAo8BApUBAo4BAo4BA5UBAo4BAo4BApYBA40BAo4BApcBAo0BAo0BApgBA4wBAo0BApkBAowBAowBA5kBAowBAowBApoBA4sBAosBA5sBAosBAosBApwBA3YqdwKdAQJqQmoDnQECYRoPAg8aYQKfAQJYFB0CHRRYAz8BXwJSECcCJxBSAj8DXgNLDy4CLg9MAj0EYAJGDTUCNQ1GAj0DYgNADDsCOwxBAjwDZAI8C0ACQAs8AzoEZQI4CkUCRQs3AjoDZwMyCkoCSgoyAzkDaQIvCU4CTgouAjgEagMqCVICUgkrAjcDbQInCFYCVgkmAzYDbgIjCVkCWggjAjUEcAIfCF0CXQgfAzQDcgIcCGACYAgcAjQDcwMYB2QCZAcZAjIEdQIVB2cCZwcVAjIDdwISB2oCagcSAjEDeQIOB20CbQcOAzADegIMBnACcAcLAi8EewMIB3ICcwYJAi4DfgIFB3UCdQcFAi4DfwMCBngCeAYDAi0DgQEIegJ7CC0CgQEGfQJ9Bq4BBn8CfwapAQYBAn8CfwIBBqQBBgMDfgJ/AgMGoAEGBgJ+An4DBgWcAQUJAn4CfgIJBZgBBQwCfQJ9AwsGkwEFDgJ9An0CDgaPAQUQA3wCfQIQBooBBhMCfAJ8AhQFhgEGFQN7AnwCFgWDAQUYAnsCewMYBX8FGgJ7AnsCGwV7BRwDegJ6Ax0FdwUfAnoCegIfBXQFIQN5AnoCIQVwBSQCeQJ5AyMFbAUmAnkCeQImBWkEKQJ4AngDKARmBSoCeAJ4AisCZAUsA3cCeAIsAWIFLwJ3AncCjwEEMQN2AncCjQEFMwJ2AnYDjAEENQJ2AnYCiwEENwN1AnUDiQEFOQJ1AnUCiQEEOwN0AnUChwEEPgJ0AnQDhgEEPwJ0AnQChQEEQgJzAnMDhAEEQwJzAnMCgwEERQNyAnMCggEERwJyAnICgQEESQJyAnICgAEESwJxAnEDfgRNAnECcQJ+BE4DcAJxAn0EUAJwAnACfARSA28CcAJ7BFQCbxRdAzUBRANWAlIGFxlYAjYCQQRXA0kPFgINClcDNgM/BFkCQxEaAm4COAM9A1sDPgwjAi4DPQI5AzoEXQI+BikCLgg3AzoDOAReAm0CMAsyAjwDNgNhAmwCNQotAz0DMwRiAmwCOgooAj8DMQRjAyQBRgI+CCYCQAMvBGUCIAZFAkIEJQJCAy0DZwMcCEYCawJDAysDaQIZCEkCagNEAygEagIWB00CagJGAyYEawMSB1ACaQNHAyQEbQIPB1MCaQJJAyIDbwMLB1YCaQJKAyADcQILBFkCXAQIA0sDHgNyAmgCXAcFAk0DGwR0AmcCXwYCA04DGQR1AmcCYQhQAxcEdgNmAmQGUAMVA3kCZgJmBk8DEwN6AmYCZgIBBk0DEQN8AmUCZQMDBkwDDwN9AmUCZQIGBksDDQNwAwsDZAJlAgkDTAMLA28FDAJkAmQCWgMJA24FDgNjAmQCWwMHA20FEQJjAmMDXAMFA2wFEwJjAmMCXgMDA2sFFQNiAmIDXwMBA2oFGAJiAmICYQVpBRoDYQJiAmIDaQQdAmECYQNhBWYFHgJhAmECYQMBA2MFIQJgAmADYAMDA2IDIwJgAmACJQM4AwUDhwEDXwJgAiUFNQMHA4cBAl8CXwIoBDMDCQOGAQNeAl8CKQUwAwsDhgECXgJeAysELgMNA4UBAl4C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AxkHCAQIAg0GBAINAQkEBwcYAxYDLANcAhUFSAMYAxcFAgIEBAwBDQYEAgwCCwQFAQIGFQMYAywCWwMYBUUCGgMVBQQCAgMOAgwGBAIMAg0EAgIEBRMDGgMrAxsCPQMaBUIDGwMSBQYFEAIMBgQCDAEQBQYFEQMcAiwCGwI8Ax4FPgMdAxAFBwMTAQsHBAILAhIDCAUOAx0DKwMRAgcCPAMgBQ4CLAIfAw4EBwUTAQsHBAILAhIFBwUMAx8DKwEPBQYDPAIjBgoDKwMgAwEBCQUHAwICHgcFAh4BAwMHBAoDIQI5BQgCPAMmBQgCKwMiAgECBwUHAgUBHgcFAh0CBAMHBAgDIgM1BQsCPAMoBQYCKwInAgUFBgMGAh0HBQIdAQcCBwQGAiUDMgUNAjwDKwUCAyoDKAIDBAcCCQIcBwUCHAIIAwYEBAInAi8GDgM8Ai4HKgMqAgEEBwIKAhsIBQIbAgoDBgQCAigDLAURAjwDMAYpAiwFBgMMAhoIBQIbAgwCBgYqAioFEwI8AzIGJgMsBAYDDgEaCAYCGgEOAgYEKwMmBRYCPAIyAwEFJAIsBQUCIgEICAYCBwEiAgYEKwMjBRcDOwMyAwQFIAMrBAECAwIjAgcIBgIHASMDAwYrAiAGGQM7AzICBwUeAisEAwIBAiQCBwgGAgcBJAMBAgIEKgMdBRwCPAIyAwkGGgMrAwUDJgEGCQYCBgIlBAQEKgIbBR4COwMyAg0FFwMrAwYEJQIFCQYCBgIlBAUEKQMXBSECOwMyAg8GFAMqBAUGJAIECgcDBAElBgUEKQIVBRACEAM7A0YFEQMqBAUCAgQUAQ4QBwgOAhMFAQIGBCgDEQYSAhADOwJJBQ8DKQQFAgQFEgILCAEJBwsLAhIFAwIGAykCDwUVAhACOwNMBQwCKgMFAgUGEgEICAQJBwIEBwgCEgUFAgYDKAMLBhcDDwI7A04FCQMpAwUDBgYRAgUGAgIECQcCBAEDBgUBEQcGAgUEKAIJBRsCDwI7A1AGBgIpBAUCCAcQAQMFBgEDCgcCAwIGBQICEAcIAgUEJwMGBR0CDgM7AlQFAwMoBAUCCgMBAw8HCA4IBggGEAQBAgoCBQMoAgMFIAMNAzoDVggfAQkDBQILBAEDDgUIEAgICAQOBQECCwIFBCcIIwINAjsDWQUfAwYEBAINBAEECwQHBQQKCAIEBQYFCwUBAwwCBQQFAh8GJQJKA1sFHwMEAwUCDgQCAwgEAQIEBAcKCAIHBAQCAQMJBQICDgIFAwQDHQYnA0kCXAgdAwIDBQIPBQIDBgMDAgIDCgoIAgkEAQIDBAUGAgIQAgQEAQMdCCgCSANbAwMFHQYEAhEFAwMDAwUECwsIAgsFBQMDBgIDEAIFBRwFBAIoAkgDWwIGBR0DBQISBQMHBQMNCwkCDAMGCgMCEgIEBBsFBgIoA0cDWgMJBRkGAgIUBQMEBgMOCwkCDgMFCAMCFAEDBRgGCAMnA0cDMAMnAgwFFwMBBRUGBAMDAxALCQIQAgQHAwIVBQIDFQUMAnECMQIoAg4GEwMEAxYGBAMBAxELCQIRAwEHAwMVBAMDEwUOA3ACMQInAxEFEQMEBRUGBAQTCwkCEgkEAhUEBQMPBREDbwMwAycCFAYNAwUCAQMUBwUDEQwJAhIIBAIUAwICBAMNBRQCbwMwAycCFwULAwQCBAMTBwUDEAwJAxAIBAMTAwMCBQMJBhYDbgMwAicDGQQJAwUCBgMRCAUDDwwKAg4JBQISAwYCBAMIBBkDbgIxAicCHQEJAwQCCAIRCQYDDQwKAg0JBQQRAQgCBQMHAhwCbgIwAycCJgMFAhoCAQgGAwwMCgIMCQUCAQMaAgQDJQJtAzADJgMmAwQCGgMCBwgDCgwKAgoKBQMCAxkCBQMkA2wDMAMmAyYDBAIZAwQHCAMIDQoCCQsFAgQCGgIEAyUCbAMwAicCJgMFARICBgIECQgDBw0KAwcLBQMFAgYBEgIEAyUCbAMwAicCJgMEAhMDAwIEAgEICQMFDQsCBQwFAgECBAMDAxMBBQMkA2sDMAImAyUEBAIUAwEDBAICCAkDBA0LAgQMBgICAgQCAQMVAgQDJANrAjADJgMlAwQCFwQEAgQICQMDDQsCAwwGAgQCAwUWAgUDJAJrAlkCJgMEAhgEAgIFCQoDAQ0LAgENBgIFAgMDGQIEAyQCJwJBA1kCJQQEARkIBgkKEAsPBgMGCBgCBAMkAyYCQQNYAxwEBQMEAhgDAgMICQsODA0HAggCAwIZAQUCBgIcAyYCQQNYAx4GAQMEAhgCBAEKCQoODAwHAgkCBAIYAgQDAQYdAiYDBQE6A1gDIQcEAhcDAwIKCgkODAsHAgsBBAIYAgQGIQImAwUBOgNYAiUJGAIEAQwKCA4MCggCCwIEAhgIJAImAwUBOgNYAiUDAgYVAwMCDQoHDgwJCAINAQQCFgYCAiQDJgIFAToCWQIlAwQHEgIEAg0LBRALCAgCDgIDAxEIBAMjAyYCBQE6AlgDJQMEAQQFDwIDAg8LBBMJBggDDwEEAg4FBAIEAyMDJgIFAToCWAMkAwQCCAEOAwMCEAsDFQcFCQIQAgMCDwEHAgQDJAImAgUBOgJYAiUDBAIRAQUCBAESCwILAwICBgQECQIRAgMDBQERAQQDJAImAgUBOQNYAiUDBAIRBAICAwISFgUCBQUCAwkCEwEEAgEFEQIEAyMCJgMEATkDWAIlAwQCEwYDAhMTBwIHCQcDEwIDBhMCBAMjAiYDBAE5A1gCJQMEARcHFRAJAgkQFAgWAgQDIwMlAz4DLwMmAiUCBQEXAgIDEQ0CAwsCChISAgMCFgIEAyMDZgMvAyYCJAMEAhcCAwIMDAcFCgIJGQwBBAIXAQQDIwNmAy8DJQMkAwQCFgMDAgUNDQICAgkCCAMBHQUCAwIXAQQDJAJmAy8CJgMkAwQCFgIEDhMCAwIIAgcDAyMDAhcCBAIkAmYDLwImAyQDBAIWDhgCBQIHAgYDBCkWAgQDIwJmAy8CJgIlAwQCEQ0eAgYCBgIFAwYsEgIEAyMCZgMvAiYCJQMEAQwNIwMHAgUCBAMHMgwCBAMjAmYCMAImAiUDBAEGDSkCCQIEAgMDCDgGAgQDIwJmAjACJgIlAwQOLwIKAgMCAgMKPwQDIwJmAjACJgIlDzQCDAICAgEDC0YjAmYCMAImAiENOgINAgEFDUggAmYCMAImAhwMPwIPBg5MHAJmAy8CJgIcBUZxHAIs0gINBwXMAg8FDwNDUDoDVwIdTQ4GDgI+VjoCWAIjRw0CAQIBAgwDOA0hAiYCPgJYAiUDAUILAgICAgILAjMNAQMjAiYCPgJYAiUDBAIBPAoCAwIDAgoCLQwCAgQDIwImAj4CWAIlAwQBCDYIAwQCBAIIAycMCAIEAyMCJgI+AlgCJQMEAg0xBwIFAgUCBwIiDA4CBAMjAiYCPgNXAiUDBAITKwYCBgIGAgUDHAwUAgQDIwImAj4DVwIlAwQCFikEAgcCBwIEAhYNAQIXAgQDIwImAj4DVwIlAwQCFgMDAQIgAwIIAggCAwIQDQICAwIXAQUCJAImAj4DVwMkAwQCFwIDAgcaAgIJAgkCAQILDQgCAwIXAQQDJAImAj4DVwMkAwUBFwIDAg0XCgIKBAUNDgEEAhYCBAMkAiYCPgNXAyUDBAEXBxQPCwIKEBQHFgIEAyMDJgI+A1gCJQMEAhUGAQEUAwMLCQIIERQCAQYVAgQDIwMmAj4DMAImAiUDBAIRCAMCEwIJCQYCBhQTAgMIEQIEAyMDJgI+AzACJgIlAwQCEAQDAgMCEgIJBAMFBAIDCwEMEgEEAgMDEQEFAyMCZwMwAiYCJQMEAhcCBAERAgkFBQYBAgENAgsRAgMCGAEEAyQCaAIwAiYCJgIFAQYDDwIDAhACCAYHFAQLEAIDAg4DBgIEAyQCaAIwAiYDJQMEAgEGEAIDAg8CCQYKEQULDgIEAg8GAgIEAyQCaAIwAiYDJQMEBhMCBAINAgkICw8GCw0CAwIUBgQDJAJoAjACJgMlChcCAwIMAwgJDA4HCg0BBAIXCSQDaAIwAyYCJAcCARgCBAILAggKDA4ICgsCAwMXAgIGIwNoAy8DJgIhCAQCFwMDAgoCCAsMDgkKCgEEAhgCBAgfAmkDLwMmAh0GAwMEAhgCBAIIAggMDA4KCQkCAwMYAQUDAgUdAi4BOgMwAiYDHAIHAwUBGAMCAwcDBw0MDwoJBwQCAhgCBAMHAR0CLgE6AzACJgMmAwQCGAUBAgYCBw8LEAoJBgIBBRgCBAMkAy4BOgMwAicCJgMEAhgDBAIEAgcMAgILDQIDCQkEAgMEGAEFAyQDLgI6AjADJgImAwUBFwQEAgMCBwwDAgsNAwMJCAQBBAUWAgQDJQIvAjoCMQEnAicDBAIUAwICBAICAgYLBQILDQQDCQgCAgQCAgMUAgQDJQInAgYCOgJZAyYDBAISAwQDBAQGCwYCCw0GAwgKBAIFAhICBQMlAiYDBgI6A1kCJgMFAhkCBAMGCwcCCwwIAwgIBAMGARICBAMlAyYDBgI6A1kCJwMEAhoCAwMFCgkDCgwJAwgHBAIaAQUDJQInAgcCOgNZAyYDBQIZAwICBQoLAgoMCwMHBwICGgIEAyYCJwIHAjoDWQMnAwQCGgUFCgwCCgwMAwcKGgIEAyUDJwIHAjsCWgInAwUBCAIRBAQJDgIKDA0DBwgRAgcCBAQlAyYDBwI7AloCHQEJBAQCBQMSAwQJDwIKDA8DBgYTAwUCBAMIAR0CJwMHAzoDWQMaBAkDBQEDAxQCBAkQAgoLEQMGBhMDAwIEBAgEGgInAggDOgNaAhcFCwQEBhQCBAgSAwkLEgMGBhQFBQMKBRcDJwIJAjoDWgIVBQ4DBAQVAwMKEgIJCxIFBQUWAwQEDAUVAicDCQI6A1oDEQYQBAIEFgIDCAICEQIJCxADAgMFBRYEAgMQBRICJwMJAjsCWwIPBRQGAgIUAgMHBQMPAgkLDwMEAwUFFAIBBxIFDwMnAgoCOwNaAg0FFwQDAhMDAgkFAw4CCQsNAwYFBAQTAgQEFQYMAigCCgM6AzECJwMJBRkEBQISAgIHAQMGAwwCCQoMBAUEAQMDBRICBAUXBQkDKAIKAzoDMQIoAgcFGQcFAhACAgYEBAQFCgIJCgoGBAQDAwMFEAIFBhgFBwM0AzoDMQIoAwMGGQQCBAQCDwICBgYEAgIDAwkCCAoIBAMBAwMHAwIFDgIFAwMDGQUEAjYCOwIxAycDAQUbAwUDBQINAwEGCQYFBAYCCAoFBQUGCQMCBA4CBAQFAxkFAQM2AjsDMQIoBhsDBwQFAgwCAQUMBQcFAwIICgIGBwQNAwEEDAIFAwcCGwY3AjsDMQImBSkEBQIKAgEFDwQJBwgPCAUPAwEECgIFBCcFcgMxAyMHKgMFAgkCAQUPAgEECAIBAwgLAQIHBQECDwMBAwkCBQQoCHACMQMgBgIDKQQFAgcHEQEEBQQCAwIICQMCBQUDAhECAQMIAgUDKQIDBW4DMQIeBQYCKgQFAgYGEQIGBgECBAIHCQQBAgYGAhEGBgIFAykDBQVsAzEDGgYIAyoEBQIEBhECCQgDAgcJAwcKARIGBAIFBCkCCQVpAzEDGAULAysDBgICBRMCDAoHEA0CEwQDAgUEKQMLBWgCMgIWBQ4CKwQGAgEEJAEBBgcPJAQBAgUEKgIOBmUDMQMSBREDKwQFBSUCBQIHCQUBJQUGAyoDEQVjAzEDEAUUAiwEBQMmAgUCBwgGAiYDBQQqAhQFYQNBBhYDLAQDBSUBBwIGCAYCJQQEBCoDFwUNAlACPwUaAi0EAQMBAyMCBwIGCAcBJAICAgIEKwIaBQsCUAM8BRwDLQYEAiICBwIGCAcCIgIEBisDHAYHA1ADOQUgAy0EBgIqAgYIKgIGBCwCIAUFAlICNwUiAy0FBgINAhoCBgcbAQ0DBgQsAyIGAQNSAjQGJQMsBgYCDAIaAgYHGwILAwYGKwImBlMDMQUpAisCAgQGAwkCHAIFBxwCCQIHBAICKQMoBVIDLgYrAykCBAQHAggBHQIFBxwCBwMHBAQCJwMqB1ACLAUvAycCBgQHAwUCHQIFBx0CBQMGBQYCJgIrAgIFTgMpBTEDJgIIBQYDAwIeAgUHHgEEAgcFCAIkAyoDBAZLAyYFNQMiBAoFBwMBAh4CBQYfAgEDBwUKAiIDKwIIBUoCJAU4AiEDDQUHBBMBCwIFBgsCEwMIBAwDIQMqAwoFSAMgBjoDHwMQBQcDEgEMAgQGCwIRBAcFDgMfAysCDgVFAx4FEAMrAx0DEgUFAgEDDwIMAgQGDAEPBAEBBgUQAx0DLQEQAwgBPQIcBRMCLAMbAxQFBAEEAw0CDAIEBgwCDAQDAgMFEwMcA0ABBwM8AxgFFgMrAxoDFwUBAgYDCwENAgQGDAIKBAYCAQUVAxoDSgI8AxYFGQIsAxgDGQYJBAgBDQIEBgwCCAQIBhgDGANLAj0DEgYbAywDFgMcBgkFBAINAgQFDgEFBQkGGgMXAkwDPAMQBR8CLQIVAx4GCgYBAg4CAwUOAgEFCgccAxUDTAM9Ag4FIQMsAxMDHwkKBg4CAwUNBgsGAQIdAxMDTgI9AwoFJQItAxEDHwIDBwsICQIDBQkHDAcDAR4DEQNPAj0DCAUnAy0DDwMgAQYHCQICDAECAwUBCwMBCgcFAh4DDwNQAz0CBQUrAi4DDQMgAggIBgIICQMMCAIGCAgCHgMOA1ECPQMCBS0DLgMLAyACCwgEARACAwQQAgMICwIfAwwDUgI+BzADLQMKAyECDgoRAgIEEQoOAh8DCgNTAzwFMwMuAwgDIQIRCw4CAgQOCjMDCAMuAiUCOgZmAwYDOA0JAgIECA03AwYDLwIlAjcFAgNmAwQDPBUCFzoDBAMvAyUDNAUEA2cDAgM8AgQQAhIEATsDAgMvAyYDMQYHAmgGPQIJCwIMCgI7BjACKAIvBQoDaAQ+ARMDAQMTAjwEMAMoAywFDANoBDACDAEUAgEDEwIKAjAEMAIpAykFEANmBi4DCwIUAgEDFAELAi4GLgMqAicFEgNlAwIDLQIMAhQCAQMUAgoCLQMCAywDKwMjBhUDYwMEAywCDAEVBhQCCgMrAwQDKwItAiEFGANiAwYDKgIjBSICKgMGAykDLQIeBhsDYAMIAykCJAQiAygDCAMnAy4CHAUeAzgCJQMKBCYDJAQjAicDCgMmAksFIQM3AiQDDAQlAiUDJAIlBAwDbwUkAzcDIgMOBCMDJQMkAyMEDgNsBScDNwMgAxEDIgImAyUCIgQQA2gGKQM4Ax4DEwQgAiYDJQMgAxMDZQUtAzgCHQMVBB4DJgMmAh4EFQNiBS8DOAMbAxgDHQInAyYCHQQXA14FMwM4AxkDGgQaAycDJwIaBBoDWwU1AzkDFwMcBBkCKAMnAhkEHANXBjgDOQMVAx8EFwIoAycDFgUeA1QFOwM5AxQDIQQVAikDKAIVBCEDUAY+AzkDEgMkBBMCKQMoAxIFIwMSAToFQgI6ARIDJgUQAykDKQIRBCYDEAM3BUQDSwMpBA8CKgMpAg8EKQMOAzUFSANJAywEDQIqAykDDAUrAwwDNAVKA0gDLgUKAisDKgIKBS4DCwMxBk0DRgMxBQgCKwMqAwcFMQMJAy0=";
const HELM_ART_RLE = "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UAJRBYgCBVMCUwX2AQIMBVUCVQUMApsBAUoDCQVXAlcFCQOaAQNJAwcFWQJZBQcDmQEDSwMEBVsCWwUEA5kBA00CAwRdAl0FAgKZAQNOCF4CXweYAQNQBWACYQSYAQROBWICYgWVAQROB2ECYQiTAQNNBAIDYQJhAwIEkQEDTAUEA2ACYAMEBY4BA0wEBwFhAmEBBwSMAQNLBWoCawSJAQNLBGwCbASHAQNKBW0CbgSEAQNKBG8CbwQ7AkUDSgRwAnEEOANEBEgEcgJyBDcCRgJIBHMCcwQ1A48BA3UCdQQyA44BBHYCdgQxAo4BBHcCeAMvA40BAx4CWQJZAh4EKgECAowBBB8CTB1LAh8EKQWLAQQgA0IuQgMgBCgFigEEIgI8FwUCBRc8AiMDKAaHAQMkAzYQEQIREDYDJAQlAwEEhQEDJgMxDRgCGA0xAyYEJAIEBIEBBCcDLQseAh4LLQMnBCMCBQV+BCkDKQoiAiILKAMqAyIBCAV7BCsCJQomAiYKJQIsAyEBCgR5Ay0DIggqAioJIQMtAywFdgMvAh8ILQIuCB4CLwMtBXMDMAMbCDACMQcbAzADLgRxA00HMwI0B0wDLwQqAUMDSwc2AjYHSwQuBScDQQNKBjkCOQZKBC8FJANBA0kGOwI7B0gEMAQjAkEDRwc9Aj4GRwQxBCADQANGBkACQAZGBDEFHQNAA0UGQgJCBkUEMgUbAkADRQVEAkQGRAM0BBkDPwNEBUYCRgZDAzUEFgM/A0MFSAJIBUMDNQUUAj8DQgVKAkoFQgM2BREDPgNCBUsCTAVBAzcEDwM+A0EGTAJMBkEDNwUNAz0DQAUBA0sCSwMBBUADOAUKAz0DQAUDA0oCSgMEBT8DOQQJAj4DPgUGAkoCSgIGBT8DOgQGAz0DPgQIA0kCSQMIBT4DOgUDAz0DPQUKAkkCSQIKBT0DPAUBAj0DPQQMA0gCSAMMBD0DPQY8Az0EDgNHAkcDDgU8Az4EOwM8BBADRwJHAxAEPAM+BTkDOwQSA0YCRgMSBDwDPwU2AzsEFAFHAkcBFAU7AkEENAM6BF4CXgQ6A0EFMQM6BF8CXwQ6A0IFLwI6BGACYAQ6A0MELQM5BGECYgQ5AkUEKgM4BFgCCQtaBDgDRQUnAzgEUQoJDFoEOANGBSUCOARRCwkCCAEKBU0EOANHBCMDNwRSBBACEwpJBDgCSQQgAzcERwIeAhcHSQQ3A0kFHQM3BEUGHQIbA0sDNwNKBRsDNgQoAhkIHgI/AikDNwJMBBkDNgQpAhcGIgIoARYCKgM2A00EFgM2BCoDFgNOBRIDKwM2Ak4FFAM1BCwCaAYQAi0DNgFQBREDNQQtA2oGDAMuAzUBUgQPAzUELwMJAmAFCgMwA4gBBQ0DNAQwAwcEYgMKAzEDXQIqBQoDNAQyAwQGbgMzA1wCLAQJAjQENAIDBXACNQNaAy4EBgMzBDUIcQM1BFkCMAUDAzMENwUzCjUDNwRXAzIFAQI0AzgDNQs0BTYEVgM0BjMDcQs2BDYDVgI3BDIDcgs4BDUDVAM3Bi8Dcws5BTQDUwI4AgEFLARzCzsENANRAzcDAwQrAzMCPws8AzQEKgElAjcDBgQoAzMDPwt0AygDJQI3AwcFJQMyBEALdQMlBSQDNgMKBSIDMgRBCncDIwQmAjcCDQQhAzEDQwp4AyAEJwM2Aw4FHgMwBEQKeAMeBCkCNwIRBRsDMQNGCUgBMAMbBSoCNgMTBBkDMwFHCUcDMAMZBCsDNgIWBBcDewlIAy8EFgQtAjYDFwUUA3wJSQMvAxQELgM2AhoFEQN9CEsELgMRBTACNQMcBBADfQhMBC4DDwRpAh8EDQN/B00ELQMNBGoDIAUKAy4BUQdOAy4DCgRsAiMFCAMtA1AHTwEvBAcFbAMlBAYDLQNRB4ABAwYEbgMmBQQDLANRCIEBAwMEcAIpBQEDLANTAQUBgQEDAQVwAysGLANVBYMBBnICLgQrA1MLgAEEcwMuBigDUwx+BnMCLwgmAhMCPwxAARQCJQUBA3ICLgMDBDkEPgw+BBMDIwQDA3EDLgIGBDYGhgEGEwIhBAYDcAIuAwcFMwg3FzYIEgMeBAgDbwMtAwoFMAoxITEJEgMbBQoDbgIuAwwELgwsKSwLEgMZBAwDbgItAw8EKw4oLygNEgIXBA8DbAMtAxAFKQ8kDxcPJA4SAxQEEQNsAi0DEwURAhUOIgwKDQoMIQ8TAhIFEwNqAy0DFQQQAhYOHgsHGwYMHg4nBBUDagMtAhcFDQMXDhsKBiMFCxsOJgQYAzMBNQItAxkFCgMZDRkKBCoFChgOJQUZAzIDMwMtAhwECQIbDRYJBDAFCBcNJQQcAzECNAMsAx4EBgMcDRQIBDUECBQNJAQeAzECNAItAx8FAwMeDREIBDkECBEMJAQhAjADMwMsAyIFAQMgDA8HBD0EBw8MIwUiAy8DMwMsAyQGIgwMBwRBAwcNDCMEJQIvAjQCLQInBCMMCgcDRQMHCgsjBCcDLgI0AiwDKAUjCQIDBQYDIgUiAwYFAwIJIgYnAy0DMwMsAisFIgcBBgIHAxoWGwMGAwUCByEFAQMnAywDMwIsAy0EIgUBBwEGAxgHEQcYAgcBBgIEIgQEAicDLAI0AiwDLwEkAwEHAQYDFgUbBRYDBgEGAgIkAQYDJwIsAjMDLAJWAQEGAgYDFAQjBBQDBgEGAgEsAicDKwIzAiwDWAUCBgIUAygEFAIGAQYuAyYDKgMzAiwDVwUCBQMSBA0SDgMTAgYBBi4CJwIqAjQCLAJXBQIFAxIDCwgLCAsDEgIGAQUuAyYDKQIzAysDJgExBAEFAxEDCQwLCwoDEQIGAQQvAiYDKQIzAiwDJgIxAgEFAxADCQ4LDgkDEAIGAQJZAigDMwIsAiYDMwUDEAIIEgkRCQIQAgZbAycDMwIrAyYCMwUDDwMHMAgDDwIFWwMnAzIDKwMlAzIFAw8CBxcHFggCDwIFWwInAjMCLAImAjMFAg4DBxgHGAcCDwIFWgMmAjMCKwMlAzIFAg4DBhoHGgYCDwIFWQNbAisDJQMxBQIOAgcbBxsGAw4CBVkCWgMrAiYCMQUCDgIGHQccBwINAwRZA1kDKgMlAzEEAw0CBh0IHgYCDQIFWANZAisDJgExBQINAgYeCB8GAg0CBTACJQNZAisDVwUCDQIGAQMbCRsDAQYCDQIEMAMlAlkCKwJYBAINAgUCBBsJGgUBBgIMAgUwAiUDVwMqA1cFAgwCBQIFGwkaBgEGAQ0CBS8CJQNXAyoDVwQCDAIFAgUcCRsGAQUCDQIELwMkA1cCKwNWBAINAgUBBhwJHAYBBQIMAgUvAiUCVwIrAlYFAgwCBQEGAQIZChkDAQYBBQIMAgQvAiUDVgIqA1YEAgwCBQEGAQQYChgFAQYBBQENAQUuAyQDVQMqA1UFAgwBBQIFAQcWChcHAQUCBAIMAgQuAyQDVQMqA1UEAgwCBAQCAgkVChYJAQMDBQIMAQUuAiUCVQMqAiUCLgUCCwIFCAsTChQLCAUBDAIELgEmAlUCKwIlAi4EAgwBBQoLEwkTCwoEAgwBBVQDVAIqAyQDLgQCCwIEDAsSCRILCwUCCwIEVANUAioDJAIuBAIMAQUMDBEJEAwNBQELAgVTA1QCKgMkAi4EAgsCBA4MEAkPDQ4EAgsCBFQCUwMqAyQCLQUBDAEEEAwPCA8NDwUBCwIEVAJTAyoCJAMtBAILAgQRDA8HDg0RBAILAgRTA1IDKgIkAy0EAgsBBBINIwwSBQELAgRTA1ICKgMkAi0EAgsCBBMNCwoMDRMEAgoCBFMDHgIyAioDJAItBAILAQQVDAsLCg0UBAILAgRSAx4CMgIqAyQCLQQCCgIEFgwKCwoMFgQBCwIELQIjAx4CMgIqA1IFAQsBBRcLCgsJDBcEAgoCBCwDJAIeAjICKgNSBAILAQQZCQIDFwMBChgFAQsBBSwCJAIdAzICKgJTBAIKAgQaBwIFBwcHBQIHGgQBCwIELAIkAh0DMgIqAlMEAQsBBRsFAgYDDgMHAgUbBAIKAgQsAiQDHAMxAyoCUgQCCwEEHgICBgISAwYBAx0FAQsBBCwCJAMcAzEDKgJSBAIKAgQhBgIVAgYBAR8EAQsBBCwCJAMcAzEDKQNSBAIKAgQgBgIXAgYgBAIKAgQrAyMDHAIyAykDUgQCCgEEIQUBGgIFIAQCCgIEKwMjAxwCMgIqA1IEAQsBBCEEAhsCBCEEAQoCBCwCIwMcAjICKgNSBAELAQQiAgIdAgIiBAELAQQsAiMDHAIyAioDIwMrBAIKAgQlHwEBIwQBCwEEUgIcAjICKgMjAiwEAgoCBCQMCQslBAELAQRSAhwCMgIqAyMCLAQCCgEEJQoMCyQEAgoCA1ICHAIyAioDIwIsBAIKAQQlCQ4KJAQCCgIEUQIcAjICKgIkAiwEAgoBBCQJEAokAwIKAgQBAk4CHAIyAioCJAIOCw4EAQQCCgEEAQMOBAgEAgkRCQEECAQOBAEEAQoCBAEETAIcAjICKgIkAg4SBwQBBAELAQQBBAcQAgQCCBIJAQUBEQcEAQQBCgIEAQQHBUACHAIyAioCJAIOGAEEAQQBCwEEAQQBFwEEAQkTCAIEARcBBAEEAQoCBAEEAQtAAhwCMgIqAiQCDhgBBAEEAQsBBAEEARcBBAEJEwgCBAEXAQQBBAEKAgQBBAELQAIVDQ0NDQ0NDQwODQ0OGAEEAQQBCwEEAQQBFwEEAQkTCQEEARcBBAEEAQoCBAEEAQsaDQ0OFQ0NDQ0NDQ0MDg0NDhgBBAEEAQsBBAEEARcBBAEIFAkBBAEXAQQBBAEKAgQBBAELGg0NDlACKgI0GAEEAQQBCwEEAQQBFwEEAQkTCQEEARcBBAEEAQoCBAEEAQsaAiQCUAIqAjQYAQQBBAELAQQBBAEXAQQBCRMIAgQBFwEEAQQBCgIEAQQBCxoCJAJQAioCNBgBBAEEAQsBBAEEARcBBAEJEwgCBAEXAQQBBAEKAgQBBAELGgIkAlACKgI0EAkEAQQCCgEEAQQIDgMEAggSCQEFAg8IBAEEAQoCBAEECQMaAiQCUAIqAjQKDwQBBAIKAQQBAxsDAgkRCQEEGgQBBAEKAgQBAycCJAJQAioDUQQCCgEEJAoPCiMEAgoCBCsCJAJQAioDUQQCCgEEJQoNCiQEAgoCBCsCJAJQAioDUQQCCgIDJQsLCyQEAgoBBCwCJAJQAioDUQQCCgIEJQwHDCUEAQsBBCwCJAJQAioDJAEsBQEKAgQjAQEeAgEjBAELAQQsAiQCUAIqAyMDLAQBCwEEIgICHQEDIgQBCgIEUQNQAykDJAIsBAELAQQhBAIbAgQgBAIKAgRRA1ADKQMkAiwEAgoBBCEFAhkCBSAEAgoCBFEDUAMpAyQCLAQCCgIEIAYCFwIFIQQBCwIEUQNQAyoCJAIsBAILAQQfAQEGAhUCBgEBHwQBCwEEUgNRAioCJAItBAELAQQdBAEGAxECBwEEHAQCCgIEUgNRAioCJAItBAIKAgQbBQIGBA0DBwEGGwQCCgIEUgJSAioDIwMsBAIKAgQaBwIFCAUIBQEIGgQBCwIEUgJSAioDIwMsBAILAQQYCwICBgEIAQcCAgoYBAILAQRTAlICKgMkAi0EAQsCBBYNCQsJDBcEAgoCBFIDUgIqA1MEAgoCBBUNCgsKDBUFAQsCBCwCJAMeAjICKgNTBAILAQUUDAsLCg0UBAILAQUsAiQDHgIyAyoCUwUBCwIEEw0MCQwNEwQBCwIELQIkAx4CMgMqAlQEAgsBBRENIw0RBAILAgQtAiQDHgIyAyoDUwQCCwIEEA0OCA8MEQQCCwEFLAMkAh8DMgIqA1QEAgsBBQ8MDwgQDA8EAgsCBC0DJAIfAzICKgNUBAILAgQODBAJDw0NBQILAgQtAiQDHwMyAioDVAUBDAEFDAwRCREMDAQCCwIELgIkAyACMgIrAlUEAgsCBAsMEgkSCwsFAQwCBC0DJAMgAjIDKgJVBQEMAgQKCxMJEwsKBAILAgUtAiUDIAIyAyoDJAIvBAIMAQUIChQKFAsIBQEMAgRVAiECMgMqAyQDLgUBDAIFAwMBCRUKFgkBAwMFAgsCBVQDIQIzAioDJQIvBAIMAgQCBQEGFwoXBwEFAQUCDAIEVQMhAjMCKwIlAi8FAgsCBQEGAQQYChgFAQUCBAIMAgVVAyEDMgIrAyQDLwQCDAIFAQYBAhkKGgIBBQIFAQ0CBFYCIgMyAyoDJAMvBQIMAgUBBhwJHAUCBQIMAgRWAyMCMgMqAyUCMAQCDQIFAQYbCRsFAgUCDAIFVgMjAjIDKwIlAy8FAg0BBgEFGwkaBQIFAg0CBFcDIwIzAisDJAMwBQINAQYBBBsJGwMCBQINAgVXAiQCMwIrAyUCMQQCDQIGAQIcCRsCAgUCDQIFMAEmAyQDMgMqA1gFAg0CBh4IHwUCDgIEMQIlAyQDMgMrAlkFAg0CBh0IHQYCDgIFMAMlAyUCMwIrA1kEAw4CBhwHHAYCDgIFMQImAlsCKwNZBQIPAgYbBxoHAg4CBTEDJQNbAisDWgUCDwIHGQcZBwIOAwUxAyUDWwMrAlsFAg8CBxgHFwcDDwIFMgImAlwDKwNbBQIPAwcWBxYHAhACBTIDJQNdAisDXAUCEAIILwgCEAIFMwImA10CLAJcBgIQAwgQChAJAxACBTMDJgNdAysDJwExAgEGAhECCg0LDQkDEQIFAgIxASYDXgMrAyYDLwQBBgIRAwsKCwoKAxICBQIEVwNfAiwCJwIvBQEGAhIDDAcLBwsEEQMFAgVXAmACLAMmAy4GAQYCEwQPDQ8EEgMGAQZWA2ADKwMnAi8GAQYDEwQnAxQDBQIGVwNhAiwDJgMGASUBAgYBBgMVBCEEFQMFAgYBAiQBMAJiAiwDJwIEBCMDAgYBBwIXBRkFFgMGAgYBBCMDLQNiAywCJwMBBSMFAgYCBgMYCA0HGQMGAgYCBSIFKwNiAywDJwYkBwIFAwYDHBMbAwcDBQIHIwQpA2QCLAMnBSMKAgMFBwNHAwcFAwEKJAQnA2QCLQMkBSQMCgcEQwMHCwwjBSUCZQMsAyMEJQsOBwNABAcNDCEHIwNmAi0CIQQlDBAIAzwEBxAMHwMDBCEDZgItAx4FJQ0SCAQ3BAgSDR0CBgQeA2cDLQIcBSYNFAkEMwQIFQ0bAwcFHAMyAjQCLQMaBCcNFwkFLQUJFw0ZAwoEGgMzAjQCLQMYBCcOGgoFJwUKGQ4YAg0EGAMzAjQDLQMVBScPHAoGIQULHA4WAw8EFgI0AzQCLQMTBRICFQ4fDAcXBwwfDhUCEQUTAzQDNAMtAxEEFAMTDiIOHQ0jDikEEgI2AjQDLQMPBBcCEg4mERERJQ4rBA8DNgI1Ai4DDAUYAxINKS0pDC4EDQI3AzQDLQMLBBsDEgstJi4KMAUKAzgCNQIuAwgEHgMSCTIeMwgzBAgDOQI1Ai4DBgUgAxIHOhE6BjYEBgM5AzQDLgMDBSIDEwWHAQQ4BQMDOwI1Ai4DAgQlAhQDPgw/AhMCJgQCAzsCNQMuBn4MUwMoBjwDNQIuBX8MUgMrBD0CNQMrBoEBC1EDLAY7AjUDKgQBA9sBBCwHOgM1AigEAwOCAQdSAywDAwQ5AjUDJQUFA4EBB1EDLAMGBDcCNgIjBQgDgAEHUAMtAwcFNQM1AyEECgMuA08HUAItAwoENQI2Ah8FDAMtBE4HfgMNBDMCNgMcBQ4ELQRNB34DDwRqAhsEEQMuBEsIfQMRBWgDGAQUAy8DSgh8AxQEaAIWBRUELwNJCXsDFgRmAxMFGAMwA0gJegMYBWUCEgQbAzACSAlGAjEDGwRkAw8EHgN5CUUDMAQdBGMCDQUfBHcKQwQxAyAEYQMKBSIDdwpCBDEDIgVgAgkEJQN2C0ADMgMlBF8DBgQoA3ULPgQyBCcDXwIEBSkENAM9Cz4DMwMqAV8DAQUsAzQEPAtzA4wBBi8DNAW3AQONAQUxAzUEtQEDjAEGMwM1BbIBBIsBBAECMwQ2BXQDOASKAQQDAzMENwNzBDgDiQEFBQMzBDUDcgc2A4gBBQcDNAM1A3AFAgI1A4gBBAoDNAMzA28FBAMzA10CKAQNAjUDMgILAWMEBwMxA14DJQUOAzUDMAMKBWACCQMwA2ACJAQRAzUDLwIMBmoDLgQ1";
const RAILWAY_ART_RLE = "EAMJAwcCWAIGAi4CBwI9BAcFBgJYAgYCLAQGAj4BAgIFAgICBgNXAgYDKwUFAkICAwIDC1cMKwcBAkQFAwtXDCwCAwVFAwQDBgJYAwYCKwIGBEQDBQIGAlkCBgIrAgcDRAEBAgUCBgJYAgYCKwIGAkkCBAIGAlgCBgIqAgcCSgICAwYCWAIGAigEBwJKBwUFVgIGAikGAwJMAwELVgwpCksLAwFWDSgCBAZNBQUDVwIGAikCBgRNBQYCVwIGAigCBwJQBAYCVwIGAigCBwJRAwYCVwIGAigCBgJSAwYEVQIGAiYEBgJRBQMGVAMGAicHAgJTC1QMJwICB1MGAwJVDCYCBQVSAwYEUwIGAycCBgJVAgcDUwIGAigCBgJWAgYCVAIGAicCBwJVAwYCVAIGAicCBgJWAwYEUgIGAiUEBgJXAgQGUAQGAiUMVw5OCAECJwMBCFUGBAVPAgEJJQIGBFYDBgRQAgYDJgIGAlkDBgRPAgYCJwIGAloCBgIBAk4CBgInAgYCWgIGAgEDAQJJAgcCJwIGAloCBgQBA0kDBgImBAYBXAIBBwIDSAUFAiYMWgcCAgEFSAcCAicCAghYBQUEAwJHAgIHJwIGAlwCBgMFBUMCBgQmAgYCXAIHAgYEQgIHAigCBgJdAgYCBwNCAgYCKQIGAl0CBgQEBkACBgIpAgYCXQIFBQMCAwMCAToDBwIpAgYCXgoDAwUEOgYEAicNXAYDAwICBwM7BwECKQxbBAYGCAQ5AgQFKgIGAl4CBgYHAgIDNwIGBCkCBgJfAgYGBQIEBjICBwIrAgYCXwIGAwIDAwIGBDICBwIrAgYCXwIGAwMDAQIHBDAEBgIsAgYCXwIEBgMECAIBAy4FBQIsAgYDXgsFBAYCAwYrBgICLAxdBgQCBQUEAwUEKgIDBiwGAwJfAwYCCQMCAgcEKQIFBSwCBgJgAgYCCgYHBScCBwQsAgYCYAIHAgsDBwIDAyUCBwIuAgYCYQIGAgsFBAMEBSADBwIvAgcCYAIGAwoCAQMDAgcDIAQGAjACBgJgAgIIDgYHBB8GAwIxAgUEXgwQBAcCAgIeAgIEAQIxC14FBQIRBAUCBAMbAgUFMAYDAmECBgIRBQQCBQUYAgcDMQIGAmECBgIVAwECBwQYAgcDMQIHAmACBgIWBAgFFAQHAjQCBgJgAgYCFwMHAwEDEwQGAjUCBgJgAgcDFQUFAgMDEwUEAjUCBgRfAgEIGAMDAgYEEAIBBAICNQIEBl4LGwUIAw8CBAU3Cl4EBgIcBAgDDwIGBDQHAwJgAgYCHAQHAgECDQIHBDUDBgJgAgYCHAIBAgUCAwIKAwgBOQIHAl8CBgIgAwICBQIJAwcCOgIGAl8CBgIhBQcCAQEGBQQCOwIGBF0CBwIhAwkDBgIBBAICOwIGBF0MIAQHBAYCAwY8AgIGXQ0gAQEDBQUFAgYEPAcBBF0CBgIkAwMDAgIEAgYEOwUFA10CBgIlAwECBAIDAgcCPQQGAl4CBgImBAYGBwI9BAYCXgIGAiYDBwcFAj8DBwJdAgYCJgQHCAIDQAMGBFsCBgIoAgcDAwZCAgQFWg0oAgQFBQRCAgIHWwwpAgEGBwRBBgMCXAIGAioFAgIHAkMEBARbAgYCKQQCAwcCQwUGAlsCBgIpBAIEBgJDBQUEWgIGAisCAwUDAkYDBwRYAgYCKwICAgIHRgQFBVcDBgIrAgICBAVGBAIHVw0qAgECBwREAgIGAgJYDCkGBQRFCAYCVwIHAioGBgJGBwcCVwIGAiwEBQRHBwcBVwIGAiwGBAJHAgQCBwRUAgYCLAkBAkcCBQIGBFQCBgIsAwMGRgIGAgQFUwUFAiwDBgRDBAcHAQJTDCsDBwJGAwYGBAJTAgMHKwIGA0UFBQQGAlMCBgMsAgYDRQICAwIFBgJTAgYCKwQGAkUCBAYBAgcCUgIGAisGBAJBAgECBwMDAgYEUAIGAiwKQwMIBAICBQRPAwYDLAIDBkIDCAIBAQICAgdPBQQCKwMHA0ECAQIGAgYFBAFQCisDBgJBAwMCBAIGBAYCTwIDBisCBgM9BQUCAgIHBAYCTgIHAysCBgQ8AwgECgIHAk0CBgIrBAYCPgMIBAoCBwNMAgYCKwcDAjwDAQIHBAsCBgRKAgcCLAw3AQIDAwIFAgIBCwIDBkoEBgIsAgUFNwQFAgQCEAcBAkoGAwItAgYCOQMHAgICEAUFAkoCAQctAgYCNwUIBBEDBwJJAgUFLAIGAjYDAgIHAxQCBgJJAgYELAIGAjIFBAIFBRQCBwJHAwYCLgEHAjIEBgIDAwIBFAMGBEUCBwIsCAEDMQQIAgECGgIFBUMEBgItDSsBAgMBAwcEGwICB0QFBQIuAgYDKwYDAwYDHAcCAkUHAgIuAgYCLAQGAgQDAQIaBQUCRQIDBS8CBgIrBAcDAQQfAwcCQwIGBC4CBgIpBwcFIwIGAkMCBwMuAgYCJQYDAwYEJAIGAkMCBgIwAgYCJQQGAgQGJAIGBD8DBwIvDCMEBwMCAwIBJgIDBj4FBQIwDSAHBwYqCkAGAwIxAgYCHgIBAwMCBwQrBgMCQAICBzECBgIeBQUCBQQsAwcCPwIEBTECBgIeAwcDAgMCAS4CBgI+AgcEMAIGAhwGBwYyAgYCPgIGAjMCBgIYAQEEAgIHBDQCBgI9AgcCNAIGAhYFBQIFBDUCBgQ5BAcCNAIDBhUEBgMCBjYCAQg6BQQCNAwUBQcGOQgBAjsIAQIzBQUCFAMBAgcFOQUFAjsCAwY1AgYCDwIBAwMDBQU8AgYCOwIGBDQCBgIPBQUDAwY8AgcBOgIHAzUCBgIPAwgCAQRBAgYCOQIGAjcCBwEOBQcFQwIGAjcDBwI4AgYDCwMBAwYERAIGAjcEBQM4AgIHCgIEAgUFRAIBCTYGAgI4DAYFBgICBAEBRAs3AgIHOAQFBAYDCAVIBAUCNwIFBDgDBgMHAwgESgIGAjYCBwQ3BAYCBgIBAgcDSwIHAjUCBwI6AwYCBQIDAgQDAQJLAgYCNQIGAjsDBgIEAgUCAgNPAgYCMwMHAjsDBgQBAgcFUAIGAjMGAwI8AwIKCANRDDMHAQI7CgEFCARPDTICBAU7BgUGBgIBAlECBgIzAgYEOwQGAwIDAwJVAgYCMwIGAj0EBgMDAwECVgIGAjICBwI8AgICBgIFBFYCBgIxAwYCPQICAgYCBgNWAgYCMAUFAjsEAgIGBAMEVgIGAjEHAgI7BAICAgcEAlcMMAICBzwMAgIDAlgNLwIFBDsCAQcFAgMCWQIGAjACBwM6AgQEBwVaAgYCMAIGAjkBAQIHAwYGWQIGAjACBgI5AwgDBgIBA1kCBgIuBAYCOQMIAwYEWwIGAi4FBAI5BQYEBAZbAgYCLwo4AwICBAICC1kNLgICBzMCAQIFAgMCAQYDA1oMLgIGAzMEBwUCAwcEWQIGAi4CBwI0AwkDBAMGA1oCBgIuAgYCNAUIAwQDBgJbAgYCLgIGAjABAQMDAgUDAQEFAgYDWgIGAi0DBgIvBQUCAwMIAgcDWQIGAiwGBAIvBAYDAQMKAgMGWAIHAS4LLgUHBAwKWAsuAgQGKAECBAECCAIMBQQEVg0sAgYCKQYDAwUFCwMHA1cCBgIuAgYCKQQGAwMDDwMGAlgCBgIuAgYCKAUHAgEDEAQGAlgCBgIuAgYCJgQBAgcFEwIHAlcCBgItAgYCIwYDAwYEFQIFBFYCBgIsBgMCJAQFAwQFFQICB1YCBgIsDCIEBwICAwIBFQgBAlUMLQIFBR8DAQIHBhkEBQJWDCwCBgIdBgMCBwMcAgcCVQIGAy0CBgIdBAUCBQUdAgYCVQIGAi4CBgIcBAcCAgQBAh0CBgJVAgYCLgIGAhoGBwYiAgYCVQIGAi4CBgIWBgIDBwQjAgYEUwIGAiwHAgMWBAUCBQUlAgEIUwIGAiwNFAQHAgIEAQIkCAECUgwuAgUDEwYHBikEBQJTDC0CBgIPAQIDAwIHBCsCBgRSAgYCLgIGAg4FBQMFBC0CBgNSAgYCLgIGAg8DBwIDBi0CBgJSAgYCLwIGAg0FBwcxAgYCUgIGAi8CBgIMAwEDBwQyAwYEUAIGAi4MBwECAgQCBgQ0DFACBgItDQcEBgIDAwECMw1PCy8CBgIIAwcDAQM3BAYFTgsuAgYCBwUHBDsCBgRPAgYCLwIGAgUDAgIHAzwCBgRPAgYCLwIGAgQDBAIEBjsDBQIBAk4CBgIvAgYCAQUGAgIDAgE8AwYBAgJNAgYCLwIGAgEEBwVCAgUJSgEHAi8PCANCDAEDSgIHAS8NAgIGBEEIAgICA0kMLwIGAwQCBAICAUMCBgIBAgECSQwuAgYDBAMBA0cCBgQDAkgCBgIwAgYCBgVIAgYDBQVEAgYCMAIGAgcDSQIGAgcERAIGAjACBgMGBEgCBgIIA0QCBgIxAgYCBQIBAUoCBgMFBkICBgIxAgEIAwJMDAQCAwNBAgYCLxFMCAIDAwIFBTwNLwMGB04CBgQBAwcDPQwwAgYCAgRNAgYCAQQIBD0CBgIxAgYCAQROAgYCAgMHAgIDOwIGAjECBgIBAlACBgIBBQUCBAY3AgYCMgIGBFACBgIFAgQCBgQ3AgYCMgIGA1ECBgMFAwECBwU2AgYCMgxQDAUECAIBAzUCBgIxDU8MBwQGAwMFLw0wAwYDUgIGAgcFBAMFBDAMMQIGA1ICBgILAwICBwQvAgYCMwIHAlICBgIMBgcGLQIGAjQCBgJSAgYCDgMHAwIGKQIGAjQCBgJSAgYCDgUEAwUEKQIGAjQCBgRQAgYCDgIBAwMCBwQoAgYCMwxQDRAHBwYmAgYCMwgBAlELFAQHAgMGIQ0xAwcCUQIGAhUFBAMFBCENMwIGAlECBgIVAgEDAwIHBCECBgI1AgYCUQIGAhkHBgMBAx8CBgI1AgYCUQIGAhsEBwIDBhsCBgI1AgYCUQIGAhwEBQIGBBsCBgI1AgYEUAEHAhsCAQMDAgcEGgIGAjUMTwweBgcDAQMYAgYCNAcDAk8MIQQHAgMGEw0zAwYCUQIGAiIFBAMFBBMNNAIGAlECBgIiAgEDAwIHBBMCBgI2AgYCUQIGAicFBwcRAgYCNgIGAlECBgIoBAcCAwMBAg0CBgI2AgYCUQIGAikEBQMFBA0CBgI3AQYETwIGAikCAQMCAwcDDAMGAzUMTg0rBggFCgMGBDMHAwJPDC4EBwICAwkNNQIGAlACBgIwBAUCBQIBAgUMNgIGAlACBwIvAQIDAwIGBAYCBgI3AgYCUQIGAjMDAQIIAwYCBgI3AgYCUQIGAjUDCAUFAgYCNwIHAVECBgI1BAYCAwIEAgYCOAEFBU8CBgM0AgECBAMEAgMCBgQ0DU8LOAMBAwYCAQMGAzUFBQJPCAECOgUIDjcCBgJQAgYCPAMIDjcCBgJQAgYCOwUGAgEDBgM3AgYCUAIGAj4DBAIDAgYDNwIGAlECBgI/AgICBAIGAzcCBgJRAgYCQAQFAgYFNQIFBU8CBgM/AwYCBgQ1DU8LPwQEAwYENQUFAk8IAQJAAQEDAg43AgYCTwMGAkMCAw42AgYCUAIGAkQCAQMGAgICNgIGAlECBgJDBgYCAwQzAgYCUQIGAkMDAQIGAgMEMwIGAlECBgJDBgYCAQU0AgMHTwIFBUMEBgUBAjMMUAxDBAYDBAIyAwYCUAcDAkULBQIzAgYCUAQGAkQNBQIBATACBgJSAgYCQwUGAgcELwIGAlICBgJFAgcCBgQwAgYCUgIGAkUCBgQEBTEBBwJRAgcCRAIGBAMCAwIwAgEIUQIEBUMCBgIBBQUCLQ1RCkIFBQIBBAcEKwMGAlEHAgJCEAgELAIGAlEDBgJDBAEIAQIHAy0CBgJTAQcCQgIGBAMCBQYrAgYCUwIGAkICBgMFAgMCAwIrAgYCUwIGAkICBgIGAgICBQMBAScCBgJTAgYDQQIGAgcEBwQnAgMGUgIEBj8DBgIHBAgDJQ1TCj8FBQIHBAcFJgIGAlIHAwJACgsCBQMBAyUCBgJTAwYCQAIDBwoCAwMDAyQCBgJUAgYDPwIGAwwCAQMFBSECBgJUAwYCPgIHAg4EBwQhAgYCVQIGAj4CBgIPAwgEIQIGAlUCBgQ8AgYCDwQHAgECHw1TAgMHOgQGAhICBQIDAx0NUws7BgQCEwIDAgUFGwIGAlQGBAI8ChUFBwQbAgYCVQMGAjwCBAYUAwkEGgIGAlYCBgI7AgcDFQQHAgEEGAIHAlYCBgE7AgcCFgIBAgUCBAUWAgYCVgIGAjoCBgIbAgMCBwMWAgYCVgIGAzcEBgIcBgcDFQMBCFUCAwc2BAYCHQQHBhINVQs4BgICHwMGAwIDEwIGAlUFBQI4AgIGHgUFAgUCAQIPAgYCVwIGAjcCBgQhAwICBwMQAgYCVwIGAjcCBgQiAwEBCAQPAgYCVwIGAzYCBgIlBAgFDgIGAlgCBgI1AgcCJgQGAgIDDQIGAlgCBgMyBAcCJgIBAwMCBQIBAgkMVgICBzMFBAIrAwECBwQIDFYLNAgBAi0ECAMJAgYCVwQFAjQCAwYtAwgFCAIGAlgCBwIzAgYELAUFAgMCBwIHAlgCBgIyAgcCLgECAwMDBAICAQQCBgJYAgYCMgIGAjQCAQMGBAQCBgJYAgYCMAQGAjUECAMEAgYCWAIGBC4EBgI2AwcFAwtXDC8FAwI2BQUDAQMBC1cMMAIBBzkDBAIDAwECBgJXBAYCLwIFBTkDAgIFBQYCWQIGAi8BBwQ7BAcEBwFZAgYCLgIHAi0=";
const RIVER_ART_RLE = "DQEDAgMBAgMCAQIFAgEBAgkDAgEFAQMCBAICBAMLAgMDAQIBAwMCAgECAgIEAgoCCQEFAwMCBgICAgQCFQMDAgYBAgIJAgMCDQICAgMBAgMBAgIFAQIBAQoCAwEFAgMCAwICBQILAgMDAQICAgMCAgECAgIEAgoCCQEFAwMCBgECAwQDEwMDAgYCAgEIAwMCDgIDAgIBAgMBAgIFAQIBAQkDAwEFAgMDAwIBBQILAgQCAgECAwMCAgECAgIEAgoCCAEGAgMCBgECAwUDEgICAwcCAQIHAwMCDwEEAgIBAgMBAgIFAQECAQkDAwEFAgQCAwICBAILAwMCAgECAwMCAgEDAQIEAwkCCAEGAgMCBgECAwYEDQUCAgcGBgMDAwMEBwIEAgECAgICAQMBAQMBAQIBCQMDAQUCBQIDAgEFAQsDAwICAQIEAwICAQICAgQDCQIHAQYDAgIGAQIDCAQLBAICBw8DAwMHBAMDAgICAQMBAgICAQUCAQkDAwIFAgUCAgIBBQIKAwMCAgIBBAMDAgECAgIEAwkCBgEGAwMBBgECAwoDCgQBAgIIAQUBBAQDBAEECAQCAgIBAwECAgIBBQIBCQMDAgUCBQIDBwIKAwQCAQIBBQMDBQEDBAMJBAoDAwIFAgEECgMIBwIIAgMKAwwFBAICAgICAgECAgIFAgEJAwMCBQIGAgICAQQCCwMDAgIBAQYDAgoEBAgFCAMDAgUCAgMMAgcHAQIUAwcGCgICAgEDAQICAgIEAwIIAwQBBgIFAwEIAQsDBAECAQIFBAMJBQQMAQYDAwIFAgIECwMGBgICEwMIBwkCAgECAgICAQIDBAMCCAMEAgUDBQICBwELBAMCBAYEAwkGBAoCBQMEAgUCAgUKAgUCAQQBAgkGAwQOAwgCAgECAgICAQIDBAMCCAMEAgYCBgIBBwEMAwQBAgECBgQDCgYFBwIFAwQDBAMCBwgCBAIBBAECBw0RAwcCAgIBAgIBAgIDBAMCCAMFAQcCBQICBwELBAQBBQYEBAkIBAYBBQMFAgUCBAcGAgQBAgMCAgUEHQIDBgICAQICAQIBBAUDAQkDBAIHAgUCAQcBDAMMBQUECQgEBAIEAwYCBQMEBwQCBAEBBAMCAgQEAwsFAQYCCQQFAQECAQQFAwIIAwUCBgMEAgEUBA8DBAUKBwMDAwMDBwMEAwYFBAEDAgEEAwYECAUJBAMCBAgFAQIBAQQFAwIIAwUCBwMEAgEHAQwECAQEAgUGCgUDAgMDAwgDBAQFBQMBAwIBBAsDBQkMAw4EAQIBAQQDAQIDAgcEBQIIAwMXBAkKBQcKAwMCAwIDCQQEBAUDAwICAgEFCQgDBQ8DAwYEBwECBAIBAgMCCAMGAwcDAhcFCgoGCAgCAwEDAwMKBAQDBAQCAgICAQUICw8DBAgBAwMFAQEBAgQDAQIDAgcEBgMHAwIXBQwJBwcHAgICAwIDDAQEAwMDAgICAgICAQIGBwEGBgwDBAUGAgIBAgEBBAMBAgMCCAMHBAYDAQQBFAQPBwkGBQICAgIDBAwDBAIDAwICAgICAgECBQYGBQEKAQUNAwMFAQIDAwICAwIHBAgFBQcBFAQiBAQCAgICAgYLBAMCAwMBAgICAgICCwgKCAUCCQYDAQECAQQDAQMDAgcFCQUDBgEVBSMCBAICAwEDBwoDAwICAwECAwECAwIJDAQIAQMQBgIBAgECAwMCAwMCBwULBAIGARYFKAICAgMCCgcDAgICAwIBAwEDAwUEGQMDBgUFBAIBAgICAgQCAwMDBgcKAwEGAhcGJgIDAQMECgUDAgICAgIBAwICBAMEBgkMAwgEAwQCAwIBAgIDAwMDAwQGCQcDAQYBGwYjAggGCAQDAQICAwECAgIDCQQGAwUMAwMKAQcDAQMCAwMDBAMEBgoFAwEFAh4KKAYGBAICAgEDAQIDAgMGBAQKBQoHBgMBBgMBBAICBAQEAwYFCQQJAiQKJAYFAwIBAgEDAgICAgwDDwQXAgkBBQICBQQFAwYGBgQIAysGHQEFBAUDAgEBAgICAgMCCQMDCQcDDgsHAgUDAgUGBwEGBQUECAMvBBwCBQMEAgUBAwEDAwMFBAIFAwUGBQkEBAcEAwYDAgYHDQQFBAgDMwEcAwMDAwMEAQMCAwMJAgQJBAcCBwQICwkDAgcICwQDBAIBBgNRAgQCAwIEAQMDAwUCBAQNBAwEAgcCAgIEDAQBCggIAwQEAgEGBFECAwEEAgQBAwMDCAQECQQEBQcCCgICCwYCBAEKCQYDAwQCAQcEUgEDAQQBBAEEAwwEDQQGAQQDDQIDBgsCDwgGAgQEAgEHBTkBFwEDAQMCBAEDBgYGBgMGBgQFBwUEAgoHAwQOCAQDAwUCAQcGBggrARMBAgEHAQQBBA8FCAYLBwgEAwYKAwcEAgUIBAIDBQMBBwcICCgCEgECAQYCBAEEDAYLBgYICwUKBQMDCAQCBQYEAwMFAwEIBwoJJQIRAQIBBgEEAgUJBQ8QDgUFCwIDCQMCBAcEAgMGAwEJCQsKIAMQAQgBBQIREgoTFgECCgMCBAcDAgQGAwEKCwsIIAIDAgsBBwIEBA0ECQkGFg0EBQECCgIDAwcDAwMHDw4JBgQDGQIEARMBBQUIBQUEBBYQAQMDAgYEAgIJAgQCCAMCBAcRDwcGAwMaAgMBCgEHAgEBAxADCQQSBRMCCAQCAwcCBAIIBAIECBMOBgYDAwQDEgIDAQoBBwECAQMNBAwEDgQVAgoEAgMGAgMDCAQCBQkEAREMBQUEAgUDEQIDAREBAgIDCwMQAwsEFQMMBAIJBAMJBQEFCgQCCAMHCgUFCgQPAwICEAICAgQHBBIFBQUHCAYEDgUEAwUECgQCBgoDAwcGCAYFBwgFDgMCAREBAgQLCwYFCAoEAwwQBgcGCwMECAgEBAYJCAIJBAcFDgMCARACAgUGCw0FBAkDIxANAwUKBgQDBgwRAwcFDgICAhABAhQECAYOAyYMEAQEDAUDBAUGCAYEAgMDBwUNAwIBEAICEgMNBgkECwoVDA8EBAwEAwQFAwUBBwQEAgMDAgEDBg0CAgIQAQMPBAUDCQ4KBQIJFA0OBQMMAwMFBAICCQoDAwMBAQMGDQMCARACAg4DAwwICAoEAw0PEBEFAgQCBQQCBAcKCwMCAwIBAwYNAgIBAgENAwIMAwMQFQQCBQUICwQCBQQFEgQCAwIFBAIEBgYIBQMDAgMBAQMGDQMBAgEBDgMCCQQCBgYNDAMDBQERBQUCBAoDCgcDAwEDAwQDAwQGBQIDBQMDBAICAgEDBQ0DAgEBAQ4EAwUEAwUGAgEMCQQDBAEGAhMDDwIEBgQDBAIDAQMDBAMCBQcDAgEIAwMDAgICAQQFDQICAQIBDgQJBAUDEwcEAwQBBAkICgMBDgIDBQIHBAEDAQMDBAMCBAMCAwIJAQIDAwMCAgECBAQNAgIBAgEPBgMGBAMECQQECQMEAgMNCAYDAgMBDAIDBAIJAwECAgIEAwMCBAQCAwIEAgMBAgIDAwICAgEFAw0DAQECAQ8OBAIEDQQCAwYFAgQIBAQOAQMCDwEDAwELAwECAgIDBAMCBAMDAwIEAgMBAgICBAIBAgMEAg0DAQECAgYBAQEGDAQCAwMFCg8CBAcKAgQCBAMDAQYECAEDAgILAgIBAgIEAwMCBAMEAwEFAgIBAgIDAwICAgMDAg0DAQIBAgYBBAEECQUCAgIICwIBBwUDBw4CAwYDAgUIBwEDAQIMAgECAQIEAwQBBAMFAwEFAgIBAgEDAwICAgMEAQ4CAQIBAgkBAgEFBQYBAwEQEgQHBgQHAgkCBQsGAQMBAgsCAQICAQQDBAEEAwYCAgQDBAICBAICAgMDAQ4CAQIBAgcBAQECAg0CAwELAQkLBQcGCQYDAwMGDQ0KAgECAgEFAgQCAwMHAgEFAgIBAQICBAICAgMDAQ4CAgEBAwYBAQICAwoCAwEHDRAIBQwHBgUQDQkCAQICAQUCBAIDAwcCAgQDAQECAQMEAQICBBECAgEBAwMBAgECAQIFBQQDAQYSAgIFCwUPDxINCAIBAgIBBAMEAgMDBwICBAMBAQIBAwQBAwEEEgECAQEDAwEDAQECAgwDAQYmBRILFQ4EAwIBAgIEAwQCAwMIAQMBAQICAQECAQMEAgICAxIBAgEBAwcBAgICCQMCBgMJGQUWBwoIBhMCAgICBAMEAQMECAEDAQECAgECAQICBAICAgMSAQIBAQMEAQIBAgMDBQQCBgMDBQ4LBiYEBAQFCwIDAwMBAwMEAwIDAwkCAgEBAgIBAgEBAwQCAgIDFQEBAwQBAwEBBAkEAgECAwMKDgQIDgQTBAgEBAwFAwICBAMEAgIECQEDAQECAgEBAgEDBAICAgMVAQICBAEDAQIOAwEDAwIJGgwNDAQDDAURAQMEBAMCAwQJAQIEAgIBAgEDBAICAgMVAQICAgEBAgIBAgMBCQMBAwMCBw0CCwwFCAcGBAMEBAgEDgEEBAQEAgIECQICBAICAQIBAgUCAgIDDQIGAQIDAQEBAgMBAQMCBgQBAwQCBgcfAw8LAwQJBgQRAwUEAgIFCQICBAICAQECAgUCAgIDDQIGAQIDAQEBAgMBAgMCAwkEAgUGIAQHCA4DBA8DCgcGBAMBBQkCAgUBAgECAQMFAQMCAg4DBQECAwEBAQMCAQIDAwEIBQIECB8DBgYCBwgEBAQCCwQUBAMBBQoCAgQCAgECAQMEAgMBAw4DBQECAwEBAgICAgEECQYDAwscAwUECA8FAwcKBBAFCQoCAgQCAgECAQMFAgICAg4CAgEEAgEDAQECAgMBAgYEBQQDDhoDBAQDEwcCCgsGCQYKCgICBQEFAgMEAgMCAg4BAwEFAQEDAQECAwIBAgYDAw4EBxcDBQMDBAcGCgMMCxELCQMCBQEGAQMFAgICAg8BBAEEAQEDAQECAwIBAgUCBAMCCAgGFQMEBAIEDAUHAwQIAw0JDgkDAgUBBgEEBAIDAgIOAgEBAgEEAQICAQECAwICAQQCAwMCCAwEFAMEAwIEEQsCBgMDAyEJBAMCAQgBBAQCAwICDwECAQIBBwIBAQIDAgICAgIEAgIGEAQSAwQDAgMHCAgFAwMHAwYcBwYFAgIGAQQEAwIDARABAgECAQcBAgECAwICAgICAwICBBQEDwMFAwEEBQ4LAwMICRgECAgCAgQCBAQDAgMCDwICAQICBgECAQIDAwECAQIEAgIDFgQMBAUDAQMEBQoDCQMCBQYcBwQOBQMEBAMCAwIQAgIBAgIGAQIBAQQDAQIBAgMCAgMKCAUSBgICAwQDDgMIAgIDBSQbBQMEAgMCEQIBAgICBgECAQEEAwIBAQIDAgIDCAwEBQIHBwMCAwMEEQIGAgIDBAcJGhUFAwQDAwIRAwECAgIGAQECAQQCAwMEAgICCAQGBAQDEAMCAwMDAgsHAgUBAgIFBRMIBQoOBwMEAwMCEgICAgECBwEBAgEEAgMDBAICAgcDCgMEAw0EAQMDAwIEBgUFAgQCAQIEBQUPEhkCBQMEAhIDAgECAgkBAgQCAwMEAgICBgMEBAQDBQEMAwIDAwMCAwsDBQIDBAQEAzsCBQQEAxIDAgICAgkBAgMDAwMFAQICBgICCQMDDwQCAwMDAQ8CAwQCBAIEBAItARQEBAQTAgICAgIKAQIDAwMDBQIBAwQDAQMFBAICDAUDAwMDARECAwMCBQEDAwIMESMGBAQUAgMBAwIJAgEEAgQEBAIBAwQCAgIIAgIDBAkEAwQCAgYGBwICBAEEAgIDAggUHgkGBRQCBgMKAQIDAwMCAQIEAgEDBAIBAgoCAgIEBQcDAwMCBQoCAgICAgMBBAIBAwEMDgcJCgwIBhUDBQQKAQIDAwIDAQIFAQIDAwIBAgsCAQMNBAMDAgUCBgQCAgIBAgMBAwIBAwEQCAoOFQkVBAIGCgICAgMCBAIBBQIBAwMCAQEMAgICCwQEAwIFAQoDAgECAgEDAQMPBxshFwsMAQIDAwICAQECAQUCAQMDAgEBDQIBAwcFBQMCEgICAgIBAgIBAh4BFxsYCwwCAgIDAgIBAgICBQECAgMEBQQEAgIDAQcGBAMJBgQCAgECAQICAQIZBQcFEBMbCg4BAgIDAgICAgICBQECAwIEAwcDAgMHCAMECAkEAQICAQECAQIBFgYIAxoHIAoIAQUCAgIDAgICAgICBQECAwIEAgMEAgMBBAILAwQICwMBAgIBAQIBAgETAVIKCQEGAQICAwICAwEDAgUBAgMDAwICBgICAg4DBgcDBQUDAQECAQECARIEUggLAQMBAgICAQQBAgMCAwIFAQIDAwMCAgcCAQIMBAYHAwcEAwEBAgEBAgELAQYFUAYQAgICAgIDAQMDAgMCBQECAwMDAgEIAgICCQQIBwEDBAMDAwEBAQIBAQELAQkFXwEDAgICAgIDAgIDAgQBBQICAwMDAQIIAgICBAcJBwICBgIDBQECAQEBCgEKA2ABAwICAgMBAwICBAIDAgUCAgMDBgkCAgIDBAsHAgIIAgIFAQEBGAFgAQQCAgIDAQQBAgQCAwMFAgEDBAYJAgMDEAcBAgkCAgcBFgJTBAgBBAIDAgMBBAECBAMDAgUCAgMEBgkCBAMOBwICCQICHQFMCwgBBAMDAgMBBAECBAMDAgUDAQQEBgMEAwEVBwECCgECBwEVAUoNBwEEAwMDAwEHBAMCAwYCAgMFAwECAgYCAhMHAgIJAgIGAV4IBAMGAgQCBAIEAQcEAwIDBgICAwUEAgEBAwMCAQISCAECCgICBgFbCgUCBQIEAgQDAwIHAwQBBAUDAgQFBAECAQIFBBICAQQCAgkCAgYBWA0DAQgCAwIEAwQBCAIFAQMGAwIEBQUBAgECBQIBAhACAQUCAgkCAgUCDwEoEAgUAwENAQQDBAEIAgoGAwEFBQUCAgEBBwQPAgIEAgIJAgIGAQ8EIiEJBAMCDQEDAw4GBAcDAgUEBwIBAgEHAgECDQMBBQICCAMCBQEQAyAMEAQHBAgCEAMOBgQHBAIFAwgCAgIBBwICAgsDAgUCAQgDAgUBEAMVAwcJHQEGCBECDwQFBwQCBQMJAwIBAggCAQMIBAIFAgIHAwIXAhMGBQcLCisCAwEKBAQIBAIFAwkEAgICCAIDAwQEAwYCAgcCAhgBEQcGBgUCBwUYAQwBCAEDAgUBAwQEBwUBBwIJBQICAgQDAwEECAQEAQICAQcCAhgBEAgFBQUEBAEDAwcKFAIIAQMCBAIDAwQHBAIHAgkFAwMCAgYCAgUDBgQBAgICBgICKQgFBAQFAwMDAgUSDgIJAQMBBQICAwQGBQEIAggFBQMCAwIDAgECDQQCAgICBQICKQgEBAQHAgMDAQUICAgHBAwDAwIDAwMFBQIIAwcEBgMDAwIFAgECCgUDAQICBQICFQETCAQEAwkMBwcBCAsEAQQBBQIDAgMCAwQFAwkDBgQNBAIFAgICBwYDAgICAwMCFQETCAQDBAQFAgMBBQcECxACBAEFAgMCAwIDAwUDCgMGAwwGAgcCAgICCAQDAQIDAwIIAQsCAgEQCAQDAwMJBAQHBBIIAwUBBQMDAgICAwIEBAsDBgMHCwMHAgMJBgICAgMCAggBCwICAhAHBAMDAgQBBgEGBwMIDQcGAwIBAgIDAgICAgIEBAgBBAMFAwYGAQQEAgQDAgMCCwICAgMCAggBCwICAhAHBAMDAQQBBQIFCQMDHgQCAQIDAwECAgICAwIIAQMBAwMFAwIBAwUDAwMDBgICDwMBAwICAggBCwICAw8HBAMDAQMCAwMFCQMCCQ0IBgMBAgIDAQICAwECAgQBBAICAgMDAgECAwIBAgYCBAIEAQQCAgINAwICAgICCAELAgIEDwcDAwMBAwEDBAQKAwEGBQwOAwIBAwMBAgEDAQICAwIEAgICAwQCAQICAgIBBgIFAQQCBQIBAgwDAgICAgIIAQwBAgQQBgQCAwEDAQMDBAQEAwkBGQYDAgICAwECAgIBAgEDBAMDAgIDBAECAgICAgEGAgUCAwIFAwECCgMCAgIDAQgCCwEDBA8HAwMCAgIBAwMEBAUCFgsLAwICBQICAQIBAwQDBAEDAwQBAgICAgICBQIFAgQBBgICAgYFAQMCAwEIAgYBBAICAhIGAwMCAgICAgMDBQMBAgMbEgICBQICAgIBAgUDAwIDAwQCAQICAgICBgIFAgMCBgICCgIDAwIBCAIGAQIBAgECAhIHAwMCAQICAgMDBQMBAwIOCwYOAgIFAgMBAgECBgIEAgMDBAIBAwICAgIFAwUCAgMGAgICBwMEAgEJAQcBAgEBAgIBEwYDAwICAgICAwIGAgEDAg0EBgcGCAMCBAMDAgIBAgYCBAIDAwQCAgICAwIDBAQEAwEDBgIHBQQCAQkCBgECAQICAQICARAGAwMCAgECAgMDBQICAgIHARUFEwMDAwEBAgcCBQEDAwUCAQMCAwIGAQUDAwEDBgICBgcCAQgCBgICAQIBAgECAREGAwICAgICAgMCBgIBAgMGAQgMBgUGAgYDAwMCAQIHAgUCAwMEAgIJAgsEBwUECwIBCAMGAQICAQICAQIBEQYCAwICAgECAwMFAgICAgMBAgEGBxEJBwIDBAIBAgcCBQIDAwUCAxcCBwUCCwsDBwECAQICAQECAhAHAgMCAgECAgMCBgIBAgMCAQIBBQYjAgMFAgECBwMFAgIEBAMDIRAKBAYCAQICAgEBAgERBgMDAQMBAgIDAgYBAgICAwEBAgQGIgIEBwECAQcDBQMCBAQDAyEOCgQHAQICAgECAQECEQYDAwECAgIBAwIGAgIBAwIBAgEEBiICBAgBAgIHAwUDAgQEAwQFBQ4CBg0KBAYCAgIBAgIBAQIRBgMDAQICAgEDAgYCAQICAwECAQQGBgcTAgQKAgEDBgQFCQQDBQgECAECAgICAwEGAwoFBgICAgECAgEBAhEGAwMBAgICAQMCBgIBAgIDAQECAwYGBxgMAwEDBgQGCQ4IAgcBAgICAgYCAgIKBAcCAQICAgIBAQETBQMDAQICAgEDAgYCAQICAgIBAgMGBQYEAxAQAwEDBgYFDQ0FAgICAgECAgICAgYBAQoFBwIBAgICAgEBARMFAwMBAgICAQMCBgIBAgICAgECAwYEBwIVCgcDAQQGCAUTBgQBAgIFAQMIAgEHAQIFBgMBAgICAgEBARMGAgMBAwECAQMCBgIBAgICAgECAwYEBwEQCgMGBQMCBwEiBgMBAgIEAgIICgEBBgYCAgICAgIBAQETBgIDAgIBAgEDAgYCAQICAgIBAgMGBAcCChEFBAUlAQkFAwECAQUBAggJAQIGAwECAgICAgMBAQEBEwYDAgICAgECAgMGAQIBAgMBAgEDBgQHAwUZAwUECA4OBAcEBQIEAgEHCgECBgMBAgICAgIDAQEBARQFAwICAgIBAgMCBgIBAgEDAQIBAwYFByIDBgMODQoEBQQFAQQCAgYGAQMBAQcDAQICAgICAwEBAQEUBQMDAgIBAQIDAgYCAQICAgIBAgMGBQoRCQUFGQoKBAQEBAIEAQIGBgECAgEHAwECAgICAgMBAQEBBgEOBAMDAgICAQICAwUCAgIBAwECAQQFCAMIAQkOBQcZBwQBBQQEBAQBBAECBQcBAgIBBwMBAgICAgIDAQEBAQYCDQUDAwIBBQMCBgIBAgEDAQMBAwYOAwgSBQgSAgUHAwIEBAQDBAEEAQIFAgEBAQIBAgECBwMBAgICAwEDAQEBAQcBDgQDAwICBQIDBQICAgEDAQIBBAYGBwgXBQYVAgQGAwIEBAMEAwECAQEBAQYEAQEBAwECBwMBAgMBAwEDAQECAQYCDQQDBAICBAMDBQIBAgIDAQgFEhohAgQFAwIEAwQDAwIDAQEGAQECAQEBAwECBwMBAgMBAwICAQECAQcBDgQDAwMBBQMDBQIBAgEDAggGDBADDSECBAQDAgMEAwMDAgUFAgECAQEBAwECBwMBAgMBAwICAQECAQQBAgINBAMEAgIFAwMEBgEDAQoYEwcXAggCAwQDAgMDAwMDAgUFAgECAQEBAwIBBwMBAgMCAgICAQECAQQCAQIOAwQEAgIEBAQEBAIDAgsQCQwJAQkEDAIHAgMEAwEDBAMCAwEGBQIBAQIBAQMCAQcDAQMCAgMBAgECAQEFBA8CBQMDBAMDBgIEAgQBHRULDQoBAwEDAgMEAgIDAwMDAgEGBQIBAQIBAgICAQcHAgIDAgECAQEBBwMPAQUEAwQFAQcBAgQEARcHHw8IAgICAgIDBAIBAwMDAgMBBgUCAQIBAQICAgIGBAECAwEDAgECAQEBBQEBAxYEAwUHAQMIEgcUCAMCDQUBBQgBAgICAgMDAgICAwMCBwECBQIBAgEBAgICAgcDAQIDAgICAQIBAgEHAxYEAwkDAgIIPQcFAwEFCAECAgICAgQCAQIDAwICAQQCAQUCAQIBAgEDAgEHBwICAwECAQECAQUBAgIXBAQJAgECCikIAgMKBQQCAgQEAQMBAgEDAgIEBAMDAgcCAgQCAQIBAgEDAgIGBwMBAwIBAgEBAQUBAgMXBQUGBQw3BQYDBwQEAQIBAwECAwIDBAMDAgcCAgUBAgEBAgICAgIHBwICAgIBAgEHAgIDGAYFBAUOOAUFAgYEBAECAQICAgICAwQDAwEIAwIEAgECAQECAwICBgcCAgMEAQgBAgMZCAMEBQYDCBcXCgQDAwUEAwICAQIBAgMCAwMDAwEIAwMDAgECAQIBAwICBgcDAgIFAQcCAQQaBwMEExkSCgcEAwIFBAMBAgECAgEDAgMDAwIBCQQCBAIBAQECAgMCAgYHAgIDBAQFAQIEGwcDAwgHCAsgCQYCAwIDBgICAgEBAgIDAQMDAgMBBwEBCgIBAgECAQQBAgYIAgICBQMFAgIEHQUEAwsHMQgFAwMBAgYDAQIBAgECAwICAwILAQIKAQEFAgMCAgYHAgIDBAQFAQQDHwQHBCYKCAMFBwUCAgICBQMCAQECAgEDAgIDAgUBAgIBAQIKAgEFAQQCAgUIAgICBQQFAgQCIQUIBxkBBQEFCQUDBAcEAgICAgUCAgIBAQIBBAECAwIEAgICAQEDCQICBQEEAQMECAIDAgQEBgIDAyQGDgMlBQQDAwcEAgICAgQDAQIBAQIBBAECAgMEAgICAgEDCQIBBQIEAQMECAICAgUECwMoCRcUBgQEAwMGBAICAQIEAwIBAQIBAQQBAgIDBAIDAQICAwgCAgUCBAEDBAQBAwICAgUEBwEEAysdDwcFBAMCAwYEAQMBAgEBAQMCAQECAQEEAgECAwMDAwICAgQGAgMFAgQBAwMJAgICBQQHAgUBMwoeBQQDBAIDBQQBAgEDAwICBAEBBAIBAgMDAwMCAg0BAwYCBAEDAwkBAwEGBQcIXAQEAwMCAwUDAgIBAgMCAgIBAQEBBAIBAgMDAwQCAgwBBAIBAgIEAgMCCgEDAQYFBwldAwMDBAEDBQMBAgECAwMBAgEDBAIBAgMDBAMDAgoCBQIBAgIEAgMCCgEDAQYGDARCBBcCBAMDAgIFAgICAQICAwIBAQQDAgEDAgMEBAIDCAMFAgICAgQDAgIKAQMBBwUOA0IIBwIJAwMDAwICBAMBAgECAwICBgMCAQMCBAQEAgIHAwcBAgMCBAMCAgIBBwIMBAcDBARECAQCCQIDAwMBAwQDAQIBAgIDAQcDAQEDAwMEBQICBAQIAQMCAwQDAgEDAQgBDgMHAwQFRgYDAggDAwIDAQMDAwECAQIDAgEHAwECAwIFAwUCAgEECgEEAQQDBAIBAwEDARUBBwQEB0YEBAEHAwMCAwEDAwICAQICAgMBBwICAQQCBQMFAgINAgQCBAMDAgIDASIEBAhHAgsDAwICAgIDAwECAQIDCwECAgMDBgIFAgENAgQCBAMEAgIDAgMBHgQDCkcFBgMDAgICAgMCAQICAgILAgICAwMGAgUNAwUCBQMDAgMEAQQBHQQDCkgEBgMDAgICAgICAgIBAgMIAQIBAwEEBAYBBQsDBgIFAwMCBAQCBAEdBAQFTQIFBAICAwECAgMBAgICAgsCAgEFBQUBBAoDBgIGAwMCBgQCBQF8BAICAgICAgICAgECAwgBAgIIBQUBBAgCBwMGAwICCAUDgAEEAgICAQICAgICAgIDCAECAggGCAgCBgMHAwEDAwUBBwQvB0YEAwECAgIBAwICAQIDCAECAgkGBwcCBQQIBgEVBBMBEQNQBAICAgECAgICAgICAwgBAgIFAQMFBQEBBwIEAwkGAQMIDgURDgoCHQshBQIBAgIBAgIDAgIBBAcBAgMEAQQFBAkBBAMKAwMDAwQGDAUUAwgaAwESBx0EAgICAQIBAgMCAgIDCAEBBAQBAwUECAIDAgoFAgICDAQKBRoFDwwNBAgFGgUCAQIBAgECBAIBAgQHAQIDBAIDBAQIAgICBwgCBwcSBAMBBwIHAw4DIgYGBBkEAgIBAgEBAwMCAgIDBwECBAQCAgQECAICAgQKAgYOBgEDAQMCBAIIAw4RHgcEBBgEAgECAQUEAgECAwcCAQQEAgMDBAcCAwEDCQUFEwMBAwEDAQUCBAEECyMCCwEEBwQDGAMCAQIBAgECBAICAgMEAQIBAQQCAQIBAwMEBgMDAQIFCQUJCQQCAQICAwEFAgUBBR0PCQQCBAcEAxcDAQIBAgEBAgUCAQIDAgEEAQEEAgECAgICBgQDAwICBAgGBw4DAgECAQQBBQIGAggPEQEKBgMCBwUDAxYDAgEBAgEBAgUCAQIDAgEEAQIEAQIBAgICAwEIBAICAwENBgcEBgICAQICCwIHAxcWBQQDBgUEAwIWAgIBAgEEBgECAQMFAQEBAgQBAgEBAwIDAgUGAgEDAgMDBgYFCgQCAgEBAwcBBAIKFBUFBAMDBwQEAwIVAwEBAgEEBgIBAgIFAQEBAgQBAgUCAw0CAQMBAgQFBgUNAwICAQIDBwM5BAMDBgUDBAMBFgIBAQIBBAYCAQICAwEBAQECAQQBAgUBAw4CAQMBAgIECAUPAwIEBAgEOQIEBQQEAwQDAQMBEQICAQEBBQUCAQICAwEBAQIBAQQBAwMCAw0CAgMBAQIDCQUQAwICAQEFCQYmBQYCBAIDBgQDAgUDAQICEQECAQECBAYBAgECAwEBAQIBAQQBAwMCAwwDAgMBAQEDCQQTAwECAQIFDAoTFAMDAwIDAggDAgIBAgIBAwIQAQIBAQIEBgECAQMCAQEBAgEBBAEDAgMDCwMDAgIECQQGBwcDAgEBAgcGAggMGQcEAgMCAwEJAgICAgICAQMCEgEBAgQGAgEBAwIBBAEBBAECAwMDBQgEAgIDCQQFBQIEBgICAgECCAYELAYDAgMCAgIDAQUCAgEDAQIBAwISAQIBBAYCAQEDAgEEAQEEAQIDAwMHAgcDAgMJAwQEBwMFAwECAQIKBxcQBAQFAgMDAgICAwEEAgIBBAECAQMCEQECAQQGAgEBAgMBBAEBBAECAwMDEAMBBAgEAwMKAwQDAgECAgsLCRsDAwQDAwMCAgIDAQQBAgIDAgUDEAECAQQHAQEBAgMBAgEBAQIDAQEDBAMPAwIDCAQDAwwCBAMCAgEDDRwLBgQCBAIEAgICAwICAwICAQQBAgEDAhACAQEEBwEBAQIDAQIBAQECAwEBAwQEDAUCAwcEAwMOAgQDAQICBBESEgUDAgMCBQICAgMCAQMCAgEEAgEBAwMOAwEBBQYBAQIBAwECAQEBAgMBAQQEBAkGAgMHBAMCEAIEBAECAwURFA8EAwIDAgQCAgIDAgEDAgICAwICAQMCDgMBAgQGAQECAQMBAgEBAQIDAQEEBQUBCwIEBgQDAggFBQIEBwQfBwQOAwMCAwIFAgECBAYCAgMBAgIBAwMNAwIBBAYEAQMBAgEBAQIDBwUOAwUFBAMCBQsDAgUGFw8GAw4DAwEDAgUCAgEEBgICAwICAQICAw4CAgEEBgQBAwECAQECAQMHBgQBAwcFBQQCAwQFBgMDAgUHEBYGAg0DAwEDAgUCAgEEBgIDAgICAgECAw4CAgEEBgQBAwECAQECAQMFAQISBgUEAgMEAwsCAgMFCQcPCQUGAg0CAwEDAgYBAgEFBQMCAgICAgEDAw0DAQEEBgQBAwIBAQECAQQFAQMNBQEDBAQCAwMEDQICAwYXEQQFAg0CAwEDAgYBAgEFBQMCAgICAgEDAw0DAQIEBQQBAwIBAQIBAgMFAgQFCQIDBAQCAwMDBgUEAwIDCA8EBg0DBgEMAwMBAwIGAQIBBQUDAgICAwEBAwMNAwIBBAUEAQMCAQECAQIEBQMHCgMDBQIDAgQECgMDAgMVDQwCBQIMAwICAwIFAgIBBAYEAQICAwEBAwMNAwIBBAUCAQEBAwIBAQIBAgQHEQMDBQIDAgMEBQYDAgMCBQ0HCQMLAgUCDAIDAgICBgIBAgQDAQIDAgIBBAECAgMOAgIBBAUCAQECAgIBAQICAQUIDQQCBQMDAgMEAwoCAwMDEw4DCQMEAgwDAgIDAgYCAQIEAwIBAwIBAgQBAgIDDgMBAQUEAgEBAgICAQIBAgIFCwgDAwUDAwIDAwQMAQQDBgkVAggEAwMLAwICAwMGAQICBAMCAQMFBAEBAwMOAwIBBAUBAQECAgICAQECAgYMAwUCBgMDAgMDAw4CBAIkAgcEAwMLBAEDAwIGAgECBQMCAQIFBQEBAwMOAwIBBAUBAQIBAgICAQECAgcDAwoDBgMDAgMDBA8CBQEkAgUFAgQKBQEDAwMFAgICBQMBAgIEBgEBAwMOAwIBBQQBAQIBAgICAQICAggEBQEFBgQDAgMDAxACBQIjAgQGAQUJBgEDAwMGAgECBQQBAgIEBgEBAgMPBAEBAgECBAEBAgEDAgEBAgICCgYEBwQEAgMDAxADBAMhAwIMCgoEAwYCAQMFBAECAQQGAgECAw8EAQECAQIEAQECAQMCAQIBAwIMDAUDAwMDAxADBAMhDwcPAwQGAgICBQQBAgIEBgIBAgMPBAIBAQEDAwECAQICAgIBAgIDDwUGBAIEAwMPBAMEHxABFQQEBgMBAgYEAQICAwcCAQIDDwQCAQECAgMCAQECAwECAQIDAxgDAwMEAg8EAwQeDAEZBAYGAwECBgQBAgMDBwEBAwIQBAIBAgECAwIBAQIDAgECAgMDFQQDAwMDAgICBQMEAgUDJgMYAwcGAwICBgUBAgMDBgIBAwIQBAIBAgECAwIBAgICAgIBAgQDEgQDBAMDAgMBAwEDAQMDAwMGDBUDAwEdCAMBAwYIAwQGAgEDAREFAQECAQIDAgECAgMBAgICBAMOBQQDBAMCAwECBAUCAwMECBsEAwEbCQQBAwYJAwQGAgECAhEFAQECAQIEAQECAgMCAgECBQQJBQYDBAMCAwECBQMCBAIEBB0HAwESEAUBBAUKBAQFAgICARIFAQECAgIDAQIBAwMBAgICBgcDBAYDBAQCAwECBQMCAwIEAxcOAwENFAYBBAYKBQQFAgIPAQQGAQECAgIDAQICAgMCAgEDCAgHBAQDAwMBAwQDAgMCAwIMCAcLBAEMEQgCBAgJBQIBAgQCAhABBAUCAQICAgMCAQIDAwEDAQMUBAQEAgMDAgQEAQICBAIKBQcDCAMFAgsDFAMFCgcGAwECBAICDwIEBQIBAgECBAIBAgMDAgICAxEEBQMDAwMCBAQBAgIDAgoCEwIIAwsCBRAHDQUGAwECBAICEAIFBAIBAgECBAICAgMDAgICBA0EBQQDAwIDBAQBAgIDAgkBBgoJCAwBBAQBBwoNBwYEAgIDAwIQAgUEAgECAQIFAQICBAMCAgMECgMFBAMDAgQEAgMCAgMBCQEECDgLDAcFAgIDAwIQAwUEAgECAQIFAgECBAQCAgQGBQEGBAQDAgMFAgMDAQMBBAEIBi8BCh4FAwIDAwIRAwUEAQICAQIFAgICBAQCAwUJBAQEAwIDBgMBBAEDAQQBBwYIBTcRBwQDAwMCEQQFBAECAQICBgIBAgUEAgMOBQQEAQQHAgEEAQMBBAEHBVsFBAMDAhEEBgMCAgEBAwYCAgIFBAIECwQEBAIDCAICBAECAgMBBgU2ChcJBQIEAhIEBgMCAQIBAggCAgIFBQIFDgQEAggDAQQBAgIDAQYENxAKDQYDBAMSBQYDAQICAQICBQECAgMFBQMLBAQFAggDAgMBAgIDAQYEDQgvChQEBAQTBQUDAgIFAQMBAwECAgIHBQcBBgQHAgcDAgcCAwEFBAsEJgwJDgQJBAQUBQYDAgIEAgIDAwECAgIHBwkECQIGAwIEAQICAwEFBDUTCREGBRQGBgMBAgUBAgUCAgICAwgODAEFBAIHAgkEPhAYBhUHBgICAgQCAgYCAQMCAwkLDAIEAwMIAgMBBAREEgsJFwcHAgIBBQECCAIBAwIEHQMCBAMFAQICCARJHxkIBgICAgUBAggCAgQCBBoDAQQEBQECAwcEEhgmFRwIBwICAgQBAwkCAwQCBRUEAQMEBwECAggDEAYHC1kIBwICAgUBAgsCBAQCEAcDAQQDBAEDAQICCAMQA24ICAEDAgQBAwsDBRIIAwEDBAMCAwECAwcDDwJvCQgCAgIFAQIEBAUEBgwKAgIDAwQCAgIDAggCDwJvCQgCAgIFAQMBCgQDCgwEAgIDAwMCAwIDAggDDgFvCQkCAwIIAQMGBAMEFwIDAgMDAgMCAwIJAg4BBgJmBwwDAgIFAQIBAwkDBAkPAwICAgMCAwIDAwYBAgIDAQoBBgJkCA0DAgIMCwMGDwYCAgICAwIDAgMDBgECAQQBCgEFAmELDgMDAgsNBBEGAQIDAgEDAgICAwQGAgYCDwJdDw4DAwILAwcGAxMFAwIBAwICAgMECAEFAg8CFwQODiMRBQEJAwMCCwIMBAMVAQMDAQICAgICBQYBBgMPAxIpGhUEAgkDAwIMAQ8DBBECBAUCAgICBAYDBAUPAhEECAYQDQ4bBQIJAwMCDAEHBgUDAw0FAwUCAgICBAYCBAYPAhADBgMCAwcCEQgNDw4DCQMDAgwBBgoFAgUFBwUFAgMBAgMGAgQHDwMOBAQGAgEEBAEMDAYPBBIDCQQDAhMFBQMFAwsHBQMCAQIDBQIECBACDgQDBgcCBQQYBBkCBAUKAwQCCgECAQUDCwIFEgYCAgICAgUBBAgEAQwCDgUCBgMBAgIEAwkGEAQYBgsEAwMKAQIBBQMDBwQCBQ8GAwIBAgIJCQQBDQINBgIEBAICAgIDFAEPAyUEBAILAQICBAMDCgMDBgkEAQMDAgECAggIBgIMAg0HCAUCBAsHFwMfBQQDAwEHAQMBBQIDDAMEFAQCAQIBCAcGAw0CDAMDBAQKChEVBBYHBAMMAgICBAMCBgcCAwULAwIFAQEKBgcEDQMLAwMBAgMUAw8GFBwEAwQBBwMCAwQCAgULAQMRAQYCAQkFBgUPAgsDAgIYAgkDCgUNAggSBgMEAQgDAgMFAgIEDQEDDgMGCwMHBRADCwICAQcKBgMGDgcFDQQYBAQBCQMDAwQDAQQFBQUBBAoEBgIBCAMdAwoCCQUKAwYUBwYMBw0GBQEJBAMEBAICAwQJBAIEBgQIAgEHAgoHDQMLAggEBQcHGQcGDhESBAMFBAICAgQLBAMKCgEBBwIEAQMJDgILAggEAwcHDAcMCAYrBQMFBQIBAwMMBBYCAQcBBAEDCQkBBAIMAgcEAwUHChQHCAclBgMGAgECAgECBAQGAwQVCQEEAgIJCQEFAQwCBwQDBQULBQ0JBgkHHQgDBwIBAQICAgMDBAIEAgQTAgEHAQMCAgkJAQUBDQIGBQIFBAsEBgYKBwYKDw4JAwQCAgIBAQICAQQCAwYEAQQNAgMCAQYBAwMBCQoBBAINAQcEAgUDCwQFDQoHBh8LBAUCAgIBAQICAQMDAgkCAgUJBAICAQcBAgMCCAoBBAINAgQBAQUCBQILBAQFBAgMBwcWDgMHAgICAQECAQIDAwEPBwIIAQICCgMCBwoBBQEOAgQBAQUCBAMKAwUEBAIFBQ4GJgQHAwECAgECAQEDAwIQDwEDAQoEAQcLAQQCDgIDAgEFAgQCCwIEBAMGBgQRBh8FCQMBAgECAgEBAwMCBggECgQCAgoDAgcCAQIBBAEEAg8BBAICBAIEAgoDAwQCDAQEEgcYBgsDAQIBAgECAQMDAQQODgIDCgMCBgUCBAEEAQUBCgECAQECAgQCBAIKAgMDAwMIBAMEFQkOBw4DAQIBAQIFBAEDEgkDAwsDAgYCAQIBBAEEAgQBCgICAQIBAgQCBAIJAgQCAwMEAwQEAwQYFREHAQECBQMCAgUJCQIGAwsDAgUCAQICBAEEAgQBCgICAQICAgMBBQIJAgMDAwIDCAMDAwUcChICAgYCAQIFAwIBBA0PAgIBCQMCBQUBBAEEAgIBDQICAQICAgMBBQIJAgMCAwIDAgUDAwIFDREMEAMCBgECAQUEAQIDEQkEAgIJAwIFBAIEAQQCBAELAgICAgECAgIFAgkCAwIDAgICCAMCAQgNDgIIBA0DBAUBAgEFAwIBAwYIEAMCAQEHAwIEAgECAgMCBAECAQ4DAQICAQICAgUCCQIDAgMCAgIJBRIFDAICCgMBBgUFBAIBAQYDAgEDBQMDBQ4CAgIBBwMCBAQCBAIDAgIBAQECAQkDAgECAgECAgUDCAIDAgQBAgIDBwIBFgQKBgMEAwsGBQECAQUEAgEDBAMHBQoBBAIBAgIEAgIEBAIEAQQCAQIBAQECCgICAQICAQIBBgMIAwICBAICAQIDAwMJBwkFBAIECwMCDgUCAQEGBAIBAwQCCgUFBAQCAQICBAMBBAQCBAEEAgEBAgEBAQsCAgECAgECAQcDCAICAwMDAQECAgUCBg4HCQMNAwILBwEIBQIBAwQBBAYECgQCAgICBAMCAwMDAwIDAgIBBAELAwQCAgECBwMHAwIDAwUBAgwECAYGBQIGBgYCAwgHAQkGBQQBBAcRAgICAgUCAgMDAgQCAwICAQQBDAIEAgIBAgcEBwMCAwMEAQILAwUOCAUMFgIIBwYDAQMCBQMOAgMCAgUCAgIEAgQCAwICAQQBDAMEAQICAgcEBwMCBAEDAwELAgQbEAYBBgIEAgkIBgIBAwIGBAsDAwICAgEDAgIBBAIEAgMCAgEEAQ0DAwICAQMHBAcEAggMAgQDCAQCCQUHCAcEBQIFAQMKBQICAgIIAwkDAwMDAQEDAgIBBAIEAgMCAgEEAQ0DBAICAQMHBAcFAggKAgMDCwQLDgcLAgYBBAEFBAYBAgICCQUCBgQDAwIBAwECAgMCBAIDAgIBBAEBAQwDBAICAQMIBAQUBgICAwgKBwQCBAIGCAUEBgEEAQcEBQICAgIKCAcCBAIBAwICAQMCBAIDAgIBBAEBAgwDBAICAQQHBQMDARIDAgICBxUDAwYHDAYCCAMDBAUBAgICAwURAgMDAgMBBgIEAgMCAgEEAQIBDQMEAgMBBAcEAwQCCgMDAgECAwUTBQMJCQUJAgcGAwMFAgEDAgICAQMPAwMBAQIBAwIFAgQCAwMBAgYCDgIFAQkGBQMEAgoCAwEBAgIFBQcKAQMNAwINBAgHAgMGAQICAgICAgMOAwICAgECAgIGAQQCAwMCAQYDDgIKAQUGBQMEAgkCAgECAQIFBAoKEAMGAgkFAQIIAwMBAQMBAgMCAQIDBAQBBgMDAgIBAgMBBgEEAgMDAgEEAQICDwMLAQQGBAQDAwgCAQECAQIEBAQHBAYSAw0FAgIKAgMFAgEDAgICBAcGAwICAwECAwIFAgMCBAMJAxACCwIFBQQEAwMHAQQBAQUDBAQCBQQDEwQJBgIDCgIDAgECAgIDAgEDBgUEAwMCAgIDAgIDAQIBBAEEAwcBAgMRAgwBBQQFAwMDDQUDAwMEAQIEAwMFCQYQAwILAgMCAQICAgMCAgIJAwIEAgICAgQDAQMBAgEEAgMEBwECAxECDQIEBAQEAgQLBQIEAgIFAwgDHwQCBAMGAQMCAQMCAQQCAgIKAQEEAwICAgQDAQMCAQEEAgQDBwEDBBECDQIEAwQEAgQLBAIEAQoCAgYBHQYDAgYFAQMCAQMCAQQCAgIDBQMEBAICAgUCAQQBAgEDAgQEBwEDBBIBBAEJAgMEAwQCBAoEAgQBCgMECAkLCQQDAgMCBAEDAQICAwIEAQMCBQQBAwUCAgIFAgEEAQcCBAQHAQMEEwEEAggBBAMDBAIDCgQDAwILAwMFHQQEAgQCBAEDAQICAwIEAgICCAQGAgIDBAIBBAIGAgUEBwEDBRMBAwMHAgMDAwMDAwkEBAIDCwQCAxULBQMFAgMBAgIBAwMCBAIDARICAwIEAgECAQECBwIEBAgCAwQTAgMCCAEDAwMDAgMKBAQCBAsDChcGBAYCAgICAgEDAwIEAgMBEgIDAgQCAQIBAgIGAwQECAIDBRMBAwMHAQMDAwMCAwkEBQMFCgIHBwQKCAQIAgICAgECAwMCBAIDARICAwIEAgECAQICAgEEAgYFBgIEBBQBAwIHAQMDAwICAwoEEwMCBgQHBQIPAgUCAgICAQIBAwQCBAIDAQIDDQIDAgQCAQIBAgMBAQQDBgUGAwMEFAEDAwYBAwMDAgICCwUVBwMHAwwFAwQBAwECAgECAgEDBAIEAgICAQUMAgICBAMBAQICAwIBBAMGBQYDBAMDAg8BAwMCAQMBAgMDAgICBgEFBg8KBQYCBQcIAwQCAQIBAgECAQMFAgQBAwQCAwoCAwIEAwEBAwEDAgEFAwYFBwMDAwMDDgEDAwIBAwECAwMCAQIEAQIBBQkNCAICAgQCBQQBDQYBAQECAgECAQMFAQQCAgIBAgMDCAMDAgQFAwEEAQIEBQYEAwEDAwQCAwMOAQMDAgECAgIDAgICAQQBAgIGDggGAgICBAIEAwcHBwQBAgECAQMFAgQCAgIBAgQEBQMFAgMFAwEEAgEFBQYEAwIDAwMCBAMNAQMCAwECAQIDAwECAQUBAgIHDwYFAgMCAwIEAhECAwQBAgECAQMFAgQBAgICAgcBBAMGAgMEBAEEAgIBAQIGBgUCAgQCAwIEAw0BAwICAQICAgMCAgECBAICAgoNBQQDAwEDAgQCBwIGBAIEAQUBAwYCAwICAQMCCgQHAgIFBAEEAgICAQIHBQUCAwMDAwIDAw0BAgMCAQIBAgMDAQIBAgECAgMCCwwEBAIDAgICBAIEDQMFAQIBAgEDBQIEAgIBAwIIBAkCAgUEAQUBAgICAgcFBQIDBAIDAgMDDAICAgIBAgICAgMBAgEDAQMBBAIMCgQDAwMCAgIDAgMDDQUBAgECAQMGAgMCAwIDAQgCCwIBBQUBBQEDAQICCAQGAgQDAgMCAwMMAQMCAQICAQIDAgIBAgICAwIEAwwIBAMCAwICAgMCAwIMBgEDAQIBAwUCAwMDAgMBFAICBQUBBQEDAgICCAQGAgQDAgMCAwIMAgICAgECAQIDAwEBAgMCBAIEBAQCBQcEAgMDAgICAwICAQwGAgIBAgEDBQMDAgQCAwESAwMEBgEFAQMCAgIIBAYDBQMBAwICAwwCAgECAgECAQMDAQICAwMDAwMFAwMEBwMDAwICAwICAgIBCwYCAgICAQMFAgQCBQEDARAEAwUFAgUBAwICAgkEBgIGAwECAwIDCwICAQICAgECAwIBAgMDAwMDAwUDBAQFBAMCAwEDAwICAQIJAwECAgMBAgIDBAIEAgYBAwEBAgwEAwUGAgQCAwIDAgkDBwIGAgICAgMCDAECAgECAgECAwICAQQDAwMDAgYCBQQFAwMDAgIDAgICAQMHAwEDAgICAgICBAMEAgUCAwQLAwUFBgIEAgMCAwIJBAYCBwICAgICAwsCAQIBAgIBAgMCAgEFAwMCBAIGAgUDBQQDAgICBAICAgEDBgICAgICAwIBAwQCBQEGAgICAQELAgYFBgIFAgMCAwIJBAcCBwIBAgMCAgsCAgEBAwECAQMCAgIFAwMBBAIGAgYDBQMDAgMBBAICAgICBQICAgMCAwECAwMCBgEGAgICDAIGBgYCBQEEAgMCCgMHAgcCAgICAgMLAQIBAQMBAgEDAgICBgIDAgMCBwEHAgUDBAICAQUBAgIDAgQCAgICAgMCAgMDAgYBBgEDAgwCBgMBAQYCBQIEAgQBCgMHAggCAQIDAQMLAgMDAQIBAwMBAgYCAwIDAgcCBwIFAgQCAgIEAQMBAwIEAgICAgIDAgIDAwEHAQUCAwEJ";
const STEELWORK_ART_RLE = "BAVmBQgFZgUIBGgECARoBAcFAwFgAQMFBgUDAWABAwUFBgMCXgIDBgQGAwJeAgMGAgcEAl4CBA4EAl4CBA4EA1wDBQwFA1wDBQwGA1oDBwoHA1oDBwkECFgDCQgECFgDCQUGAgEGWAMFAQYCBgIBBlgDBQEGAQYCBQRWAwYCDAIFBFYDBgIMAwQFVAMHBAoDBAVUAwcEBAQCAwQCAQNSAwgFAgUCAwQCAQNSAwgFAgYBAwQCAQNSAwgEAgQBAgEDBAIBA1IDCAQCCwQCAgNQAwkLAQUEAgIDUAMJCAEIBAIDA04DCgcCCAQCAwNOAwoHAwcEAgQDTAMLBwIIBAIEA0wDCwcDBwQCBANMAwkIBAcEAgQDTAMJCAUGBAIFA0oDBwoGBgQCBQNKAwcKBQcEAgYDSAMEBgMEBgcEAgYDSAMEBgMEBgIBBAQCBwNGBAEGBgQFAgIEBAIHA0YEAQYGBAUCAgQEAgcDRgcKAwYCAgQEAgcDRgcKAwUCBAMEAggDRAUMBAUCBAMEAggDRAUMBAUBBQQDAgkDQgUMBQQCBQQDAgkDQgUMBQQCBQUCAgoDQAMBAgwFAwIGBAMCCgNAAwECDAUDAgYFAgIKA0ADAQILBgMCBgUCAgoDQAMBAgsGAwIGBgECCwM+AwICCgMBAwICBwYBAgsDPgMCAgoDAQMCAgcCAgQNAzwDAwIJAwIDAQIIAgIEDQM8AwMCCQMCAwECCAMCBA0DOgMEAgkDAgIBAgkDAQUNAzoDBAIJAwICAQIJAwIHCgM6AwQCCAMDBQkDAgcKAzoDBAIIAwMFCQMDCgcDOAMFAgcDBAQKAwMKBwM4AwUCBwMEBAoDBAMDBgUDNgMGAgYDBQMLAwQDAwYFAzYDBgIGAwUDCwMFAwYGAgM0AwcCBgMFBAoDBAMHBgIDNAMHAgYDBQQKAwUDCQg0AwcCBQMGBQkDBQMJCDQDBwIFAwYFCQMGAwwFMgMIAgQDBwICAggDBgMMBTIDCAIEAwcCAgIIAwcDDAUwAwkCAwMIAwECCAMHAwwFMAMJAgMDCAMBAggDCAMLBi4DCgIDAwgDAgIHAwcDDAYuAwoCAwMIAwICBwMIAwsCAgIuAwoCAgMJAwMCBgMIAwsCAgIuAwoCAgMJAwMDBQMJAwoCAgMsAwsCAQMKAwQCBQMJAwoCAgMsAwsCAQMKAwQDBAMKAwkCAwMqAwwFCwMEAgUDCgMJAgMDKgMMBQsDBAMEAwsDCAIEAygDDQULAwUCBAMKAwkCBAMoAw0FCwMGAgMDCwMIAgQDKAMLBgwDBgIDAwsDCAIEAygDCwYMAwcCAgMMAwcCBQMmAwgJDQMHAgIDDAMHAgUDJgMICQ0DBwICAw0DBgIGAyQDBQcCAw4DBwICAw0DBgIGAyQDBQcCAw4DCAIBAw4DBQIHAyIDAwYGAw4DCAIBAw0DBgIHAyIDAwYGAw4DCQUOAwUCBwMiCQgDDwMJBQ4DBQIHAyIJCAMPAwoEDwMEAggDIAYLAxADCgQPAwQCCAMgBgsDEAMJBRADAwIJAx4EDQMRAwkFEAMDAgkDHgQNAxEDCAYRAwICCgMcBQ0DEQMIBhADAwIKAxwFDQMRAwgCAQMRAwICCgMcAwEBDAMSAwgCAQMRAwICCgMcAwEBDAMSAwcCAgMSAwECCwMaAwECCwMTAwcCAgMSAwECCwMaAwECCwMTAwYCAwMTBQwDGAMCAgoDFAMGAgMDEwUMAxgDAgIKAxQDBQIEAxQEDQMWAwMCCgMUAwUCBAMTBQ0DFgMDAgoDFAMFAgQDFAUNAxUDAwIJAxUDBQIEAxQFDQMVAwMCCQMVAwUBBQMVCAkDFAMEAggDFgMEAgUDFQgJAxQDBAIIAxYDBAEGAxYDAQYHAxIDBQIHAxcDAwIGAxYDAQYHAxIDBQIHAxcDAwIGAxcDBAYEAxADBwEHAxcDAgIHAxYDBQYEAxADBwEHAxcDAgIHAxcDBwsPAwcCBQMYAwEDBwMXAwcLDwMHAgUDGAMBAwcDGAMKBw4DCAIEAxkCAgIIAxgDCgcOAwgCBAMZAgICCAMZAw0EDAMJAgMDGgUJAxkDDQQMAwkCAwMaBQkDGgMMBQoDCgIDAxoECgMZAw0FCgMKAgMDGgQKAxoDDAIBAwkDCgICAxsDCwMaAwwCAQMJAwoCAgMbAwsDGwMLAgEDCAMLAgEDHAQKAxsDCwIBAwgDCwIBAxwECgMcAwoCAgMGAwwBAQMdBAoDHAMKAgIDBgMMAQEDHQQKAx0DCQIDAwQDDQUdBQkDHAMKAgMDBAMNBR0FCQMdAwkCBAMDAwwFHgICAggDHQMJAgQDAwMMBR4CAgIIAx4DCAIEAwIDCgcfAwICBwMeAwgCBAMCAwoHHwMCAgcDHwMHAgUGCAkgAwICBwMfAwcCBQYICSADAgIHAyADBgIGBAUGBAMgAwMCBgMfAwcCBgQFBgQDIAMDAwUDIAMGAgcDAQcGAyEDBAIFAyADBgIHAgIHBgMhAwQBBgMhAwUCDAIJAyIDCwMhAwUCDAIJAyIDCwMiAwQCFgMjAgwDIgMEAhYDIwIGAQYCIwMDAgcCDQMjAQYCBgIiAwQCBwINAyMBBgUELAQIBCwECAQsBAgELAQJBCoECgQqBAoEKgQKBCoECwQIAR8EDAQIAR0BAQQMBAgBHwQMBAgBHQEBBA0FAwECGAMBBAMOBAQBAhgDAQIFDgUDAQIYAwEDBA4EBAECGAMBAgUHAgYDAgQCFgIEAgMGBAYDAgQCFgIEAgMGBAYDAgQCFgIEAgMGBAYDAgQCFgIEAgMGBQUDAQYDEwIGAQMFBgUDAQYDEwIGAQMFBgUDAQYDEwIGAQMFBgUDAQYDEwIGAQMFBwQLAxADCwQIBAsDEAMLBAgECwMQAwsECAQLAxADCwQIBQwCDgMLBQgFDAIOAwsFCAUMAg4DCwUIBQwCDgMLBQgFDQMLAg0FCAUNAwsCDQUIBQ0DCwINBQgFDQMLAg0FCAQPAwgDDwQIBA8DCAMPBAgEDwMIAw8ECAQPAwgDDwQHBRECBgMMAQMFBgUDAQ0CBgMQBQYFEQIGAwwBAwUGBQMBDQIGAxAFBQYSAgQCDQIDBgQGAwINAgQCEgYEBhICBAINAgMGBAYDAg0CBAISBgIHFAMBAg4DAw4EAw0DAQIUDhQDAQIOAgQOBAMNAwECFA0WBA4DBQwFAw4EFgwWBA4DBQwFAw4EFgsEKgQKBCoECgQqBAoEKgQJBCwECAQsBAgELAQIBCwEBQYtBwIHLQYCBi0HAgctBgEGAiMDFwEEAyMCDAIjAxcBBAMjAgwDIQMJAgwCBQMiBAoDIQMJAgwCBQMiBAoDIAMGBwIDBgIGAyEDCwMgAwYHAgMGAgYDIQMLAyADAwYFBAYCBwMgBAoDIAIEBgUEBgIHAyAECgMfCQgGBQIHAyAFCQMfCQgGBQIHAyAFCQMeBwoDAgMEAggDHwICAggDHgcKAwIDBAIIAx8CAgIIAx0FDQMDAwMCCQMeAwECCAMdBQ0DAgMEAgkDHgMBAggDHQQNAwQDAwIKAx0DAgIHAx0EDQMEAwMCCgMdAwICBwMcBQwDBgMCAgoDHQMDAgYDHAMBAQwDBgMCAgoDHQMDAwUDGwMCAQsDCAMBAgsDHAMEAgUDGwMCAQsDCAMBAgsDHAMEAwQDGgMCAgsDCQIBAgwDGwMEAgUDGgMCAgsDCAMBAgwDGwMEAwQDGgMCAgoDCgUNAxoDBQIEAxoDAgIKAwoFDQMaAwYCAwMZAwMCCQMMBA0DGgMGAgMDGQMDAgkDDAQNAxoDBwICAxgDBAIIAw4HCgMZAwcCAgMYAwQCCAMOBwoDGQMHAgIDFwMFAggDDwoHAxgDBwICAxcDBQIIAw4LBwMYAwgCAQMXAwYBBwMQAwQGBQMXAwgCAQMWAwcBBwMQAwQGBQMXAwkFFgMHAgUDEgMHBgEDFwMJBRYDBwIFAxIDBwYBAxcDCgQVAwgCBAMUAwkIFgMKBBUDCAIEAxQDCQgWAwkFFAMJAgQDFQMMBRUDCQUUAwkCBAMUAw0FFQMIBhQDCQIDAxYDDQUUAwgGEwMKAgMDFgMNBRQDCAIBAxMDCgICAxgDDAUUAwgCAQMTAwoCAgMYAwwFFAMHAgIDEgMLAgEDGgMLAgEDEwMHAgIDEgMLAgEDGgMLAgEDEwMGAgMDEQMMAQIDGwMKAgIDEgMGAgMDEQMMAQIDGgMLAgIDEgMFAgQDEQMMBRwDCgIDAxEDBQIEAxADDQUcAwoCAwMRAwUCBAMQAw0EHgMJAgMDEQMFAgQDEAMNBB4DCQIDAxEDBQEFAw8DCwYgAwgCBAMQAwQCBQMPAwsGIAMIAgQDEAMEAQYDDgMICiEDBwIFAw8DAwIGAw4DCAogAwgCBQMPAwMCBgMOAwUGAwMiAwcCBgMOAwICBwMNAwYGAwMiAwcCBgMOAwICBwMNAwIHBQMkAwYCBgMOAwEDBwMNAwIHBQMkAwYCBgMOAwEDBwMMCQgDJgMFAgcDDQICAggDDAkIAyYDBQIHAw0CAgIIAwsGDAMnAwQCCAMMBQkDCwYMAyYDBQIIAwwFCQMLBA0DKAMEAgkDCwQKAwoFDQMoAwQCCQMLBAoDCgUMAyoDAwIJAwsDCwMKBQwDKgMDAgkDCwMLAwkDAQILAywDAgIKAwoECgMJAwECCwMsAwICCgMKBAoDCAMCAgsDLQICAgsDCQQKAwgDAgILAywDAgILAwkECgMIAwICCgMuBgwDCAUJAwcDAwIKAy4DAQIMAwgFCQMHAwMCCQMwBQwDCAICAggDBwMDAgkDMAUMAwgCAgIIAwYDBAIIAzIFDAMHAwICBwMGAwQCCAMyBQwDBwMCAgcDBQMFAggDMgkJAwYDAgIHAwUDBQIIAzIJCQMGAwICBwMFAwUCBwM0AwIGBwMFAwMCBgMEAwYCBwM0AwIGBwMFAwMDBQMEAwYCBgM2AwUGAwMFAwQCBQMEAwYCBgM2AwUGAwMFAwQDBAMDAwcCBQM4AwcKBAMFAgQDAwMHAgUDOAMHCgQDBgIDAwIDCAIFAzgDCwcDAwYCAwMCAwgCBQM4AwsHAwMGAgMDAgMIAgQDOgMNBQIDBgIDAwEDCQIEAzoDDQUCAwcCAgICAwkCAwM8Aw0EAgMHAgICAgMJAgMDPAMNBAIDCAIBBgoCAgM+AwsCAQMBAwgCAQYKAgIDPgMLAgEDAQMJBwsCAgM+AwsCAgYJBwsCAgM+AwsCAgYJBwsCAQNAAwoCAwUJBgwCAQNAAwoCAwUKBQwFQgMJAgMFCgUMBUIDCQIDBQkFDAVEAwgCBAQJBQwFRAMIAgQECAYJCEQDCAIFAwgGCQhEAwgCBQMHBwUGAgNGAwcCBQQGBwUGAgNGAwcCBQQGBwIGBANIAwYCBQQFCAIGBANIAwYCBQQFDAcDSgMFAgUFBAwHA0oDBQIFBQMKCgNKAwUCBQYCCgoDSgMFAgUGAgkKA0wDBAIFAgINCgNMAwQCBQICCQEDCQNOAwMCBQMBCQEDCQNOAwMCBQMBCQEDCANQAwICBQMCCAEDCANQAwICBQMCBQIBAQMIA1ADAgIFAwIFAgEBAwgDUAMCAgUDAgUBAgEDBwNSAwECBQICBgECAQMHA1IDAQIFAgIEBAEBAwYDVAUFAwkBAQMGA1QFBQMLAwUDVgQFAgwDBQNWBAUCBgEGAgUDVggBAQYCBgIFA1YIAQEGBQkDWAgECAkDWAgECQcDWgMHCgcDWgMHCwUDXAMFDAUDXAMFDQQDXAMEDgQDXAMEBwIGAwJeAgMGBAYDAl4CAwYFBQMBYAEDBQYFAwFgAQMFBwRoBAgEaAQIBWYFCAVmBQgFZgUIBWYFCARoBAgEaAQHBQMBYAEDBQYFAwFgAQMFBQYDAl4CAwYEBgMCXgIDBgIHBANcAwQOBANcAwQNBQNcAwUMBQNcAwULBwNaAwcKBwNaAwcJBAhYAwkIBAhYAwkFBgIBB1YDBgEGAgYCAQdWAwYBBgEGAgUEVgMGAgwCBQRWAwYCDAMEBVQDBwQKAwQFVAMHBAQEAgMEAgEDUgMIBQIFAgMEAgEDUgMIBQIEAwMEAgIDUAMJBAIFAwMEAgIDUAMJBAIFAwMEAgIDUAMJCwMDBAICA1ADCQwCAwQCAwNOAwoMAgMEAgMDTgMKCQEDAQMEAgQDTAMLDAIDBAIEA0wDCwgCAwEDBAIFA0oDCgoCAwEDBAIFA0oDCgoDBgQCBQNKAwcMBAYEAgUDSgMHDAUFBAIGA0gDBAYDBwUFBAIGA0gDBAYDBwYEBAIHA0YDAgYGBgYFBAIHA0YDAgYGBgcEBAIIA0QICgUIBAQCCANECAoFCQMEAggDRAUMBQoDBAIIA0QFDAUKBAMCCQNCBQwFCwQDAgkDQgUMBQsFAgIKA0ADAQIMBgoEAwIKA0ADAQIMBgoFAgILAz4DAgILBwoFAgILAz4DAgILBwoGAQILAz4DAgIKAwEFCQYBAgsDPgMCAgoDAQUJAgIEDQM8AwMCCQMCAgICCAICBA0DPAMDAgkDAgICAggDAgQNAzoDBAIJAwIDAgIHAwEFDQM6AwQCCQMCAwICBwMCBwsDOAMFAggDAwMCAgcDAgcLAzgDBQIIAwMDAgIHAwMKBwM4AwUCBwMEAwMCBgMDCgcDOAMFAgcDBAMDAwUDBAMDBgUDNgMGAgYDBQMEAgUDBAMDBgUDNgMGAgYDBQMEAwQDBQMGBgIDNAMHAgYDBQMFAgQDBAMHBgIDNAMHAgYDBQMGAgMDBQMJCTIDCAIFAwYDBgIDAwUDCQkyAwgCBQMGAwYCAwMGAwwFMgMIAgQDBwMGAgMDBgMMBTIDCAIEAwcDBwICAwcDDAUwAwkCAwMIAwcCAgMHAwwFMAMJAgMDCAMIAgEDCAMLAgEDLgMKAgMDCAMIAgEDBwMMAgEDLgMKAgMDCAMJBQgDCwICAy0DCgICAwkDCQUIAwsCAgMsAwsCAgMJAwkFCQMKAgIDLAMLAgEDCgMJBQkDCgICAywDCwIBAwoDCgQKAwkCAwMqAwwFCwMKBAoDCQIDAyoDDAULAwkFCwMIAgQDKAMNBQsDCQUKAwkCBAMoAw0FCwMIAgEDCwMIAgUDJwMLBgwDCAIBAwsDCAIFAyYDDAYMAwcCAgMMAwcCBQMmAwgJDQMHAgIDDAMHAgUDJgMICQ0DBwICAw0DBgIGAyQDBQcCAw4DBgMCAw0DBgIGAyQDBQcCAw4DBgIDAw4DBQIHAyIDAwYGAw4DBgIDAw0DBgIHAyIDAwYGAw4DBQIEAw4DBQIIAyEJCAMPAwUCBAMOAwUCCAMgCggDDwMFAQUDDwMEAggDIAYLAxADBAIFAw8DBAIIAyAGCwMQAwQCBQMQAwMCCQMeBA0DEQMDAgYDEAMDAgkDHgQNAxEDAwIGAxEDAgIKAxwFDQMRAwMCBgMQAwMCCgMcBQ0DEQMDAgYDEQMCAgsDGwICAQwDEgMCAgcDEQMCAgsDGgMCAQwDEgMCAgcDEgMBAgsDGgMBAgsDEwMBAggDEgMBAgsDGgMBAgsDEwMBAggDEwUMAxgDAgIKAxQCAQIJAxMFDAMYAwICCgMUAgECCQMUBA0DFgMDAgoDFAUJAxMFDQMWAwMCCgMUBQkDFAUNAxUDAwIJAxUECgMUBQ0DFAMEAgkDFQQKAxUICQMUAwQCCAMWAwsDFQgJAxQDBAIIAxYDCwMWAwEGBwMSAwUCBwMXBAoDFgMBBgcDEgMFAgcDFwQKAxcDBAYEAxADBwEHAxcFCQMWAwUGBAMQAwcBBwMXBQkDFwMHCw8DBwIFAxgCAgIIAxcDBwsOAwgCBQMYAgICCAMYAwoHDgMIAgQDGQMBAggDGAMKBw4DCAIEAxkDAQIIAxkDDQQMAwkCAwMaAwICBwMZAw0EDAMJAgMDGgMCAgcDGgMMBQoDCgIDAxoDAwIGAxkDDQUKAwoCAwMaAwMDBQMaAwwCAQMJAwoCAgMbAwQCBQMaAwwCAQMIAwsCAgMbAwQDBAMbAwsCAQMIAwsCAQMcAwQCBQMbAwsCAQMIAwsCAQMcAwQDBAMcAwoCAgMGAwwBAQMdAwUCBAMcAwoCAgMGAwwBAQMdAwYCAwMdAwkCAwMEAw0FHQMGAgMDHAMKAgMDBAMNBR0DBwICAx0DCQIEAwMDDAUeAwcCAgMdAwkCBAMCAw0FHgMHAgIDHgMIAgQDAgMKBx8DBwICAx4DCAIEAwIDCgcfAwgCAQMfAwcCBQYICSADCAIBAx8DBwIFBggJIAMJBSADBgIGBAUGBAMgAwkFHwMHAgYEBQYEAyADCgQgAwYCBwMBBwYDIQMKBCADBgIHAwEHBgMhAwoEIQMFAgwCCQMiAwkFIQMFAgwCCQMiAwsDIgMEAhYDIwIMAyIDBAIWAyMCBgEGAiMDAwIHAg0DIwEGAgYCIgMEAgcCDQMjAQYFBCwECAQsBAgELAQIBCwECQQqBAoEKgQKBCoECgQqBAsECAEfBAwECAEdAQEEDAQIAR8EDAQIAR0BAQQNBQMBAhgDAQQDDgQEAQIYAwECBQ4FAwECGAMBAwQOBAQBAhgDAQIFBwIGAwIEAhYCBAIDBgQGAwIEAhYCBAIDBgQGAwIEAhYCBAIDBgQGAwIEAhYCBAIDBgUFAwEGAxMCBgEDBQYFAwEGAxMCBgEDBQYFAwEGAxMCBgEDBQYFAwEGAxMCBgEDBQcECwMQAwsECAQLAxADCwQIBAsDEAMLBAgECwMQAwsECAUMAg4DCwUIBQwCDgMLBQgFDAIOAwsFCAUMAg4DCwUIBQ0DCwINBQgFDQMLAg0FCAUNAwsCDQUIBQ0DCwINBQgEDwMIAw8ECAQPAwgDDwQIBA8DCAMPBAgEDwMIAw8EBwURAgYDDAEDBQYFAwENAgYDEAUGBRECBgMMAQMFBgUDAQ0CBgMQBQUGEgIEAg0CAwYEBgMCDQIEAhIGBAYSAgQCDQIDBgQGAwINAgQCEgYCBxQDAQIOAwMOBAMNAwECFA4UAwECDQMEDgQDDQMBAhQNFgQOAwUMBQMOBBYMFgQOAwUMBQMOBBYLBCoECgQqBAoEKgQKBCoECQQsBAgELAQIBCwECAQsBAUGLQcCBy0GAgYtBwIHLQYBBgIjAxcBBAMjAgwCIwMXAQQDIwIMAyEDCQIMAgUDIgMLAyEDCQIMAgUDIgMFAQUDIAMGBwIDBgIGAyEDBAIFAyADBgcCAwYCBgMhAwQDBAMgAwMGBQQGAgcDIAMFAgQDHwMEBgUEBgIHAyADBgIDAx8JCAYFAgcDIAMGAgMDHwkIBgUCBwMgAwYCAwMeBwoDAgMEAggDHwMGAgMDHgcKAwIDBAIIAx8DBwICAx0FDQMDAwMCCQMeAwcCAgMdBQ0DAgMEAgkDHgMIAgEDHQQNAwQDAwIKAx0DCAIBAxwFDQMEAwMCCgMdAwkFHAUMAwYDAgIKAx0DCQUcAwEBDAMGAwICCgMdAwkFGwMCAQsDCAMBAgsDHAMJBRsDAQILAwgDAQILAxwDCgQaAwICCwMJAgECDAMbAwoEGgMCAgsDCAMBAgwDGwMJBRoDAgIKAwoFDQMaAwkFGQMDAgoDCgUNAxoDCAIBAxkDAwIJAwwEDQMaAwgCAQMZAwMCCQMMBA0DGgMHAgIDGAMEAggDDgcKAxkDBwICAxgDBAIIAw4HCgMZAwcCAgMXAwUCCAMPCgcDGAMGAwIDFwMFAggDDgsHAxgDBgIDAxcDBgEHAxADBAYFAxcDBgIDAxYDBwEHAxADBAYFAxcDBQIEAxYDBwIFAxIDBwYBAxcDBQIEAxYDBwIFAxIDBwYBAxcDBQEFAxUDCAIEAxQDCQgWAwQCBQMVAwgCBAMUAwkIFgMEAgUDFAMJAgQDFQMMBRUDAwIGAxQDCQIEAxQDDQUVAwMCBgMUAwkCAwMWAw0FFAMDAgYDEwMKAgMDFgMNBRQDAwIGAxMDCgICAxgDDAUUAwICBwMTAwoCAgMYAwwFFAMCAgcDEgMLAgEDGgMLAgEDEwMBAggDEgMLAgEDGgMLAgEDEwMBAggDEQMMAQIDGwMKAgIDEgIBAgkDEQMMAQIDGgMLAgIDEgIBAgkDEQMMBRwDCgIDAxEFCQMQAw0FHAMKAgMDEQUJAxADDQQeAwkCAwMRBAoDEAMNBB4DCQIDAxEECgMPAwsGIAMIAgQDEAMLAw8DCwYgAwgCBAMQAwsDDgMICiEDBwIFAw8ECgMOAwgKIAMIAgUDDwQKAw4DBQYDAyIDBwIGAw4FCQMNAwYGAwMiAwcCBgMOBQkDDQMCBwUDJAMGAgYDDgICAggDDQMCBwUDJAMGAgYDDgICAggDDAkIAyYDBQIHAw0DAQIIAwwJCAMmAwUCBwMNAwECCAMLBgwDJwMEAggDDAMCAgcDCwYMAyYDBQIIAwwDAgIHAwsEDQMoAwQCCQMLAwMCBgMKBQ0DKAMEAgkDCwMDAwUDCgUMAyoDAwIJAwsDBAIFAwoFDAMqAwMCCQMLAwQDBAMJAwECCwMsAwICCgMKAwQCBQMJAwECCwMsAwICCgMKAwQDBAMIAwICCwMtAgICCwMJAwUCBAMIAwICCwMsAwICCwMJAwYCAwMIAwICCgMuBgwDCAMGAgMDBwMDAgoDLgMBAgwDCAMHAgIDBwMDAgkDMAUMAwgDBwICAwcDAwIJAzAFDAMIAwcCAgMGAwQCCAMyBQwDBwMHAgIDBgMEAggDMgUMAwcDCAIBAwUDBQIIAzIJCQMGAwgCAQMFAwUCCAMyCQkDBgMJBQUDBQIHAzQDAgYHAwUDCQUEAwYCBwM0AwIGBwMFAwoEBAMGAgYDNgMFBgMDBQMKBAQDBgIGAzYDBQYDAwUDCQUDAwcCBQM4AwcKBAMJBQMDBwIFAzgDBwoEAwgGAgMIAgUDOAMLBwMDCAYCAwgCBQM4AwsHAwMIAgEDAgMIAgQDOgMNBQIDCAIBAwEDCQIEAzoDDQUCAwcCAgICAwkCAwM8Aw0EAgMHAgICAgMJAgMDPAMNBAIDBgIDBgoCAgM+AwsCAQMBAwYCAwYKAgIDPgMLAgEDAQMFAgQFCwICAz4DCwICBgUCBAULAgIDPgMLAgIGBQIEBQsCAQNAAwoCAwUFAgQEDAIBA0ADCgIDBQUBBQQMBUIDCQIDBQQCBQQMBUIDCQIDBQQBBgMMBUQDCAIEBAMCBgMMBUQDCAIEBAMCBQQJCEQDCAIFAwICBgQJCEQDCAIFAwICBgQFBgIDRgMHAgUEAQIFBQUGAgNGAwcCBQQBAgUFAgYEA0gDBgIFBgYFAgYEA0gDBgIFBgUKBwNKAwUCBQUGCgcDSgMFAgUFBQgKA0oDBQIFBgQICgNKAwUCBQYEBwoDTAMEAgUHAggKA0wDBAIFBwIEAQMJA04DAwIFBwIEAQMJA04DAwIFBwEFAQMIA1ADAgIFBAEIAQMIA1ADAgIFBAEFAgEBAwgDUAMCAgUFAQQCAQEDCANQAwICBQUBBAECAQMHA1IDAQIFAgICAQMBAgEDBwNSAwECBQICAgEBBAEBAwYDVAUFAwkBAQMGA1QFBQMLAwUDVgQFAgwDBQNWBAUCBgEGAgUDVggBAQYCBgIFA1YIAQEGBQkDWAgECAkDWAgECQcDWgMHCgcDWgMHCwUDXAMFDAUDXAMFDQQDXAMEDgQDXAMEBwIGAwJeAgMGBAYDAl4CAwYFBQMBYAEDBQYFAwFgAQMFBwRoBAgEaAQIBWYFCAVmBQQ=";
const MILLWHEEL_ART_RLE = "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BwYGDgsBAQIGBAcQAQoEBgEMAhAICxcGAgoNAwYRBAoGBAgFBQoGFggSDAwGBwUMCQYGBAcPAgoEEwIQCAsXBQMKDQMGEQQLBQUHBQYLBhMIDhcIBwYFCwUKBgQGDwIKBBICEQgLCAENBgMKDQMGEQUEAgQGBAgFBgwGEAcNHwYGBgUYBgQGDwMJBBICEQgLBwINBgMKDQQGEQQEAgUGBAgEBg4HDAcLJQUGBgUXBgQFDwMJBBICEQgLBwINBgMLDQMGEQQFAgQHBAcFBhEECgcKEAsQAwYGBRMJAwUGAQgDCQQRAxEICwYDDgUECg0EBhAFBAMEBgUHBQccBwoMFg0DBQYEEQoEBAYBCAQJBBAEEAgLBgMOBQQKDQQHEAUDBAQGBQcFBxkICQsdCwMEBwUMDQQDBgEJAwkEEQMRBwsGAw4FBAsNBAYRBAQEBAcEBwUHFwcKCiILAQUGBwcQAwMGAQkECAQRAxEHCwYEDQUFCg0EBxAFAwUEBwQIBAgUBwoJJwoBBQYcBAIGAggECQQQAxEICgYEDgQFCw0EBxAFAwUFBgQIBQgQCAoILAkBBAcbBAEGAgkECAQQBBEHCwYDDgUFCg4EBxAFAwUFBgUIBAoLCQkJLw4GGwQBBQMIBAkEEAMRCAoGBA4EBgoNBQYRBQMGBQYECAULBQoKCDMNBxoKAggFCAQQBBEHCwUEDgUFCw0FBhEFAwYFBgUJBRYKCDYMBxoJAwgECQQQBBEHCgYEDgQGCw0FBhEFAwcFBgUKBBILCDkMBxICBQgDCAUIBBAEEQcLBQQPBAYKDgUHEAUEBgcEBhwMBxgRFAsHDwUECQMIBQgEEAQRBwoGBA4FBgoOBQMBAxAFBAcHBAYYDQcVGhALBw0HBAgDCQQJBBAEEQcKBQUOBQYKDgUCAgMRBQQHCAMIEQ4IFB8PCwcKCQQIAwgFCQQQBBEHCgUEDwUFCw4FAgIDEQUECBUIEQkSGwEIDgsHCAsEBwQIBQgEEAQSBwoFBA8FBQsOBQICAxEGBAkqCBMeAwcNCggFDQQHBAgFCAQQBBIHCgUEDwUFCw4FAgIEEQYECSYJEiMDBgwKGgQHAwgGCAQQBBIHCgQFDwUGCg4FAgMDEgYFCh8KEhYICQQFCwoZBQYECAUJBBAEEgcKBAUPBQYKDgYBAwQSBgUMFw0SFA8IAwULCRUJBgQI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AwsGAwgHCAtPBwgPCwMMEQcDBQcEAwQPBwMGDgUHBQgDCwQNBA0DCwUDCQcIClAHCA8LAwwRBgQFBwQDBA8HAwYOBAMBBAUIAgwDDgQNAwoFBAgHCAtQCAcPCwMMEQYEBQcEBAMPBwMGDgQDAQQECQIMAw4DDgILBAQJBwgKUQgHDwsDDBEGAwYHBQMDDwcDBg4EAwEEBAkBDAQNBA4CCgUECAcIC1EEAQQGDwsDDBEGAwYHBQMDDwcDBg4EAwEEBAkBDAQNBA4CCgQECQcIClIEAgMGDwsDDBEFBAYHBQQCDwcDBg4DAwIEBAkBDAQNBA4CCgQECQcIClIFAQMGDwsDDBEFBAYHBQQCDwcDBg4DAwIEAwoBDAQNAw8CCQQFCAgHC1IFAQQFDwsDDBEFAwUKBQMCDwcDBg4DAwIEAxcDDQQPAQoEBAkIBwpTBQEYCwMMEQQcAQ8HAwYOAgMDBAMWBA0EDwEKBAQJBwgKUyUEAwxBBwMGDgIDAwQDFgUMBA8BCgMFCQcIClMKAiAMQgYDBg4CAwMEAxYFDAQPAQoDBQkHCApRBg4aCRwHBwUfBg4CAwMEAxYFDAQPAQoDBQkHCApPBRQEAQQDKQIECAcHBAEsAQMEBAMXBAwFGQMFCQcICk4ECgIMBAEDDBYFAwMDCQcHBAEEBiIBAwQEAxEBBQQMBRkDBQkIBwpMBAwCDgMCDwEOCgMCBAkHCAkFBAUfAgYBEAIFBA0EGQMFCQgHCksEDQIPAwIOAgQFBAoDAgQJBwgKAwUHAwUdARACBQUMBBkDBQkICApJAyICAg4CBAQECgMCAwoHCAYCAgIGBwMGBAQUARACBQUHAgMFGAMFCQgICkgDJAMBDwIDAwQKAwEECgcJBQIHAQIHAwYFBQMBBAEJARACBgUGAgMFGAMFCQgIC0YDDwcQAwEPAgMCBAoDAQQKBwkFAwUCAgcDBgUEBAEDBQYBEAIGBQYCBAUYAgUKCAgKRQMMDw0DAQ8CAwEECgcLBwkFBAMDAgcDBgMBAgIJBQYBEAMFBgQDBAUYAwUJCAgLQwMLCAIJCAEDAwEQAQcKBwsHCQUDBAMCBwMGAwEGAQUGBgEQAwYGAwMFBRcDBQkJCApCAwICBgoCCwUCBAICAgwJCgYMBwoEAgYCAgcDBgMCBAIFBgYBEAMHBQMDBQYXAgUKCAkKQAMDAgQMAg0DAgUCAgQLAQEFCgYMBwoEAgICAgICBwMGAwIEAgUGBgERAgcGAgMGBRcDBQkJCQo+AwUBAw0CDgoCAg8CBAoGDAcKCAIDAQIHAwYDAgQCBQYGAhADBwsFBxYCBQoICQs9AwgOAgcDBQkDAg8CAwoFDQcLBgQFBwMGAwEGAQQHBgIQAwgKBgcVAgYJCQkMOgMIDwIHAwcIAgIPAgMKBQkPBwUGBQYDBgYBAwEEBwYCEQMICQcHFQIFCgkKDDcDCBACBwMICAICDwIDCSwDBQYDBgUDBwcGAhEDCQkHCBQBBgoJCg01AggRAgMBAwMEAgIJAgIPAkgGBAUGBwYDEQMJCQcIFAEFCwkKES8DBwMCDQIDAQMDBAIDCAICDwNRBQUIBgMRBAkICQgTAQULCQsXJwIHAwMNAgMBAwMDAwQIAgIPAlwHBgMSAwsHCQgTAQULCQwZIgMGBQMMAgMBAwMDAgYHAwEQAmgEEgMLBwkJGAwIDhgfAwYGAwwCDAMHBwICDwJpAxMDDAYKCBgMCREVHQMGBwIMAgwDBwcDAREBGgEDAUoDEwMMBQsIGA0JHwcbAgYIAwsCDAIJBwICAg0BAREKAggGBTkDFAMMBQwHGA4JIQQZAwUJAwsCCwMKBgMBBAsCAQYIAQsCCAYIBgcqAhYCDQMNBxgQCSECGAIGCgMKAgsCCwcCAhABBggBCwIIBggFCAYGHwIKAQsCDQMNBwkBDhQGIAIWAwULAwoCCgMEAwUGAgIQAgYHAgoCCAUJBQgGBwUGBgMLAgoBGgMNBwgCD1ACBgwCBAMDAgQEAgMDAwYHAgIPAgYHAgoCGAEKBQgFBwUECwEKARsCDgcIAhBNAwUNAwMEAgIEBAICBAMHAwECAgIPAwYGAgoCMAQIBAUWAhoCDwcIAhEgCCMCBg0DAwQCAgUCAgMDBAcCAwEDARACBgYCBwk6AQYXAhoCDwYJAxIcDx0CBQ8DAwMCAgUCAgIEBAQBAwECAwICDwIgHgMeFwMaARAGCQQUHgwZAwECAg8DAwMCAgUCAQMEAwUCAgYCAhACBgoCBQINBwwLGhgDGQEQBgoEIhILFwICAgIQAgQCAgIIAwMEBQEDBwIBEAIGCgIFAgsEBAMIAwQCAwMYGQMqBgoGJwwLFQIFEQMDAgICCAIEBAoGAgIPAgcJAgUCCgICAQQBAQIGAgEBBAIEBBYZBCoFCwcqCQsTAgURAwQBAgIHAwQEBgICBgICEAIGCQIFAgoBBAECAQMBBAIDAQQCBAECAhUaBCkGDAgrBwsQAgYCAg4DAwECAgcCBQQFAwIGAgIQAgYJAgUCCgICBQMBBAEFAQIDAwEEAggCChsFKAUNDCkGCg8CBQIEBQEHAwMBAgIGAwYCBQQDBgIBEAIHCAIFAwoJAQIEAgQKBAIGBggFARYFJwUPEiMFCg4CBQMEBAIHAgYCBgMGAgQEBAYCAhACBggOBwYBAwYBAg4CAQYIBwUDFQYmBRIQIwUKDAIFBQQLAwUCAwEBAwcCAgUFBgICAg0CAQYFBwMDAQQGBgICBhQGBQECBwUFFAckBUcECgoCBQcECAEBAwUCBQMHAQIFBgYCAgINAgEHAwIJAgUCBQYCAgcSBwUCAQcFBxQICAgSBUcECwgCBQgEBwECAwQCBQIKBQQBAwYCAREBBwMCCQIFAgUHAQIHDgEDBwUCAQcFChIbDgZIAwwGAgUJBAUCAgMEAgQDAwEFBAUDAgYCAg8CBwMCCQIFAgUHAQIHDgICBwUCAQcFDhAbDQUIAUECDgMCBQUCAwQEAwICBAIEAwMBBAQFBAIGAgIPAwcCAgkCBQIFBwECBw4CAgcFAgEHBToNBQgDGxETAg4CAgQGBAIFAwICAwMCAwMHBQUFAgYCAhACBwMBCQIFAgUHAQIHDgICBwUCAQcFOwwGCQcNHB8CAwQGBQIFAwICAgMCAwMGBQUEBQUCAhACBwMBCQIFAQYHAQIHDgICBwUCAQcHOgwGCy8dAgIFBgYDBAYCCAIGBQUEBgUCAhACBwMSBgcBAgcOAgIHBQIBBwk5DAYPExEIGwICBRAEDwIFBAcDBwYCAQIHBwIHBw0HBwECBw4CAgcFAgEHDTYMBjQHGgICBREEBgUDAgMFBwIJBgICAQcHAggHAQQCDAcBAgcOAgIHBQIBBxIhBgoOBjQHGAICBRIFAwcGBQgBBwECBgICAQcHAggGAgQCDAcBAgcOAgIHBQIBBxkbCQcOBzMHFwICBQUHBwMECAQFEAICBgICAgYIAgcGAgQCDAcBAgcOAgIHBQIBBx4YCgQQCDEHFgICBAYHBQECAQkEAwQRAwIGAgICBggCBwYCBAIMBwECBw4CAgcFAgEHIQMHDQkEEgoeBgkGFgICBAYHBQIDBAUEAwIQBQIGAgICBggCBwYCBAILDAYOAgIGCgYkBAcLCAMIAh4JCwYHBxUCAgQGBwUCAgYFAwMBEAYDBQICAgYIAgcGAgQCCgoBAgYOAgIFAggCBScEBwkIAwkCIAkIBgYHFQICBAYHBQICBgYDEwYDBQICAgYIAgcGAgQCCgIKAQYOAgIFAggCBSoDBwcJAwkDIgcHBgUeAgQVAgMDBQMcBQICEQEIAw8FAgkCBg4CAgULBiwDBgcJAwkDIwYGBwMfAgQVAgEBAgIFAxwFAgICDQIBCAIEAgsFDAYOAgIHAgwtBAYGCQQJBCIFBgcCIAIBAgECEQIBAQMCAQUDAxcCBQICAg0CAQgCAQgCBQEXDgICETIEBQYJBAsFIAUFKQIBAgECEQIBAQMCAQUDAxcCAQICAgIRAQgCAQgCBQEXDgICEQEELQQFBgkFDAccBAYpAgQDEAIBAQMCAQUDAxcCAQICAgIQAggCAQgCBQEXDgICEQEEBQMkBQYFCQUuBQQDJQMCBBUBAgECAgUDHAUCAhACCAIBCAIFARcOAgIRAQQoCQUFCgQfBQkcFwMCBAYEAQEJAgQCBQMcBQICEAIIAgEIAgUBFw4CAhEBBBwUBgMLBRwFCjQBAwIEBgcFAQIDAgMFAh0FAgIQAggCAQgCBQEXDgICDx4XCAEMBB0FCzgCBAYHBwkFAgMCFwYCAhACCAIXEQ4CAg4CBRYTGgQdBRA0AgQGBAoJBQIDAw8FAgYCAhACCAUMAgMUDgICFhMLIgMgBiMgAgUTCQoEDwQCBgICEAIIBQEFAgcBCwEJDgICFhIJBQJACDUNAgUTCgkFDwMCBgICEAIIBQEFAgcBCwEJDgICBgULEQkEBDwMPwMCBQUHBgsKBQ8CAgYCAg8CCQUBBQIHAQkFBw4CAg4BBxEIBQUzE0IBAgUFBwMBAgQDBAYCBAQSBgIBEAIJBQEFAgcBFRQMAQcRCQQKISg6AQMEDgICBAMEBQMFBRAFAwEHAgcCCgQCBAIHAhQVCwEECAQJCQNfLgEDBA0DAgQDBAYCBgUFAggFAgICCQUCJA4EEQEJDwYICwFkDgEZAgIEBgMDBAEEBQQFAwYFBAMGBgICAgoEAhoIAg4FDypzCgQJAgoCAgUFAgMEAgQFBAUDAwEDBQQDBQYCAgIGCAIKCgIMAgwBAUETAQUvKwkFCAMHAgIFCAUDBAUEBgIDAQUEBAMEBgICAg0BAQsKAg0BCxILKhA+JAkFBwMHAQIFBwUEBAUEBgMJBAQDAwYCAQINAgEMCQINAQoMEi0RQCAIBQgCBgEDBAYEBgQFBAYDCgUDAgIGAwERAQwJAg0BBw8ONRI/CAEVCAUHAgUCAgUEBAYEBgQHAwoFAwECBgICEAIMCQIMGQFEEj8GAxQHBQcCBAICBQMEBwQEAQIEBgMLBQUGAgIQAg0IAgs/DhUSGgoaBgURBwUHAQQCAgUCBAgEBAECBAcCBgEFBQQGAgIPAhQCAwRFExQRHQwUBgUQBwQNAQMFAQIKBAQBAgQHAwUBBwQCBgMBEAJiFxQPIwgRBgYIAQYHBAwCAgUJAgEFAwICBAcDBQIHAwIGAgIQAgoFBAIEBgUPLxsXBgoBHwYJAQUGBgcCBgYEDAICBQgCAgQEAQMECAMEAggBAwYCAhABEwQCBwQRAwckHiUDHwQJAgQGBwYDBQYDDQEDAQICCwQEAQMFBwMDAwsHAgEQAhMEAgcEEAIMBgUmESMEHwMIAwQFCAYDBAcCDQICBQsEBAEEBAgCAwMGAgMGAgIQAhMEAgcFDwIMAxMgDyEDIAMIAgQFCAYEAwcCDQICBQsECQQFAQIDAwIHAQMCAQMCAgQFBgIUBAIHBQ8CDAIUBAcZDh0FDAISAggCBAUJBgMEBgIOAQMFCQUJBAUCAQMDAgcBAgICAgMBAgkFAhUDAgcGDgIMAhQCCR0OGQUNAxACCAIDBgkGBAMWAgIFCQQKBAkDAwIJAwECAgICCgMDFgICBgwJAgwCEwMJIA8TBg8DEAEHAwMGCQYEAw4EBAICBggECgQJAwQBCAcCAgEMAgIcAhoMAhMCCiQRCQkQAxcEAgcJBgQDDwQEAQMFCAQKBQkCDQYCAgINAQInCBgSAgonHxEEFQQBCAoGBQEUAQMCAgYGBQsECQMLBwICAg0BARMBFAkCBhIPAwkrGRMEFA0LBgUBGQEDBgUECQECBAkDCgcDAREBCQEICAIHBQoBBwMHDwcDCTARFgQSDQwGEgIJAQICAgYFBAkBAgQKAwkHAgIQAgcDCAgCBwUKAQcCEREIBAtIBBAODQYRBAgFAwYEBAgCAgQKAwgHAwEQAhMIAgcFCgEHAhQTGEEFDQ8OBhIFAgMDBQIHAwQJAQIECwIHCAICBwEDAQQBFAgCBwUJAgcCFQMJCRg9BQwPDwYaBAQDAwYCBQwFCgMGBwMBCQECAQMCBwEMCAIHBwcCBwIVAhADGzkGCg8QBxoHAgMCBgIEDgQKAwUIAgIEAQQBAgICAQcCDQcCBhIGBhECEQIBFgc1BgkPEQcLAg8HAQMDBQIEDgQLAwMIAwEGAggCGQQCBgcBHQoCER8EMAcJDhMHCQcLDQMEAgQOBAsCAwkCAgIBAwMGAiwJHAMDEVEICA4MAQgHDQYEEgIDAgUOBAwBAgkCAgMDAgIGAQsCIQsEBhURTwkIBwEGDAIICA0cAgICBA8FDQkDAQUDAQMEAgwCFAUHAgEIAwwRD04JCQcBBgsDCggOEgIHAgECBA8FDAoCAgIBAgMCAwgGAwMDAQoCAgYHAgEIAg4WCUsLCQcCBQwCCwoNDAsFAwQQBAsKAgICAwIICAYCAwIDCQICBgcCAQcDCQwIVw4KBgIGCwMNDAsIDwoQBAoKAwECBQIHCQYBAg8CAgYIAQEHBAYPDRUKLhALBgMFDAMOHBIJAwIMAwgFAgQDAQMBBggDAgMJDwICBg0DAgEEAxENAwgDDyoUDAUEBQwEEBcIBQkHAwQUBgIDAwELCAQCAggQAgIGEQQXDQEULA8BCAwGBAUMBBQQBwwHFwoKAwENCAMDAQgRAQIDCwUEBhYMARAsDwQHDgUFBQ0EKBAHGQYJEggDAwEDAQUhBgIHFwoCDSwOBggPBQUGDQUjFQkXBQcTBAEEAgcBBSEGAgcYCQIKLA0ICQgBBwUFBw0GHTsEBQwCBgQBBAIHAQYhBAIIGAkCCioNCAsHAQgGBAcPBhwJBhsICgMEAQcEBAQEAgQBCAELIgYcBgMJKAwKCwgBCQUFBxEHKhMQGAMEAwUBBAEXIQQmCBcBDgwLCwgCCQUFCRMJJwwWFwIEAyU9Aw4CFQIOCwwMCAIJBgUJZg0EBQEFARkKBgQGLwwcAg0LDQYBBggCCgYFClcDCwcLJgoKMhAWAw0KDgYCBQkCCwUGDEsEBgQLBwooCQM4EAIBEQMNCg4GAgYJAwoGBwxCEAIECwgJFAsLCAE4EAIBEAMOCQ8GAgYJAwsGBw82DAUJAQULCgYPEwhAEAIBDwMOCQ8GAwYKAwsGCBJGDAsNBBIQBx0JHgoDAQ4EDQkQBgMGCgQMBgg1JAoMDgMVDQYhDB0CBAEOAw4JEAYDBwoEDAYJOCEJDSYMBSgJLQQOCBEGAwcLBA0GCTchCQ4XDAILBg8EFwcsBA0JEQYEBwwEDAcKJTIIEQ0fHxMFLAQNCREGBAcNBQwHCx05CDshEQQsBA4JEQYFBw8EDQYNHzUIOg8JBRQELAQOCRIGBQcTAQ4GDi0nCBwILQMTBSsEDgkSBgYIJAURMD0QLQETCCcFDggTBgYIQS4yFzMCDBIbBQ4JEwUHCUonPgkyAw4WEwUOChQECAlPDwESPwkRCxQDEhQQBQ8KFAQIC1AMCAxAJxAENQUPChUECA1QCgkLPyUUBDIFEAoXAgoOTwoJCQ4CLSRNBRAKJRMXESEKCQkNBCIYCgpNBhALJkMYCQkJDwgcEBIKTQYQDClDFAoICREPNAtNBhANLB0WDhMJCQlTDUoHEQ8mFyMMEQkJCVQNSQcSERsYLAsQCAoKVBASCykGExgIHTQKDwgKC1QuJwcUNTsKDggKDFUtJgcWLUIJDQgMDlYSDgomBxkiSgkMCA4RKRE7ByYHHRMsCh4JDAgQJREWOgYmB14MGQkMCBMcHhE6BiUIYAoXCA0JGAwtDTwHIwhhCRUIDQpTDWUIYAkUCA0LVA4TA1AHXggUBw4NVClPBFwIEwcPDlUTEgOtAQgSBxES8gENJgkRBhMY2QEjIgkQBhYmywEjIAgQBhorxwEPMAgQBh4rggIIDwYiK/4BCA8GJSv7AQkOBSkq+gEIDgUrKvgBCA4FLSpg";
const BRIDGE_ART_RLE = "HwMmAwQCHgIcAkoCHAIeAgQDJgM+AycCBAMdAhwCSgIcAh0DBAInAz8DJgMEAh0CHAJKAhsDHQIEAicDQQMmAgQDHQIbAkkCHAIdAwQCJgNCAyYDBAIdAhwCSAIcAh0CBAInA0MDJgIEAh0CHAJIAhwCHAMEAiYDRQMmAgQCHAMbAkgCGwIdAgQCJgNGAyYCBAIdAhsCSAIbAh0CBAImA0cDJgIDAxwCGwJIAhsCHAIEAiYDSQMlAgQCHAMbAUgBGwIdAgQCJQNKAyYCAwMcAhsCRgIbAhwDAwImA0sDJQIEAhwCGwJGAhsCHAIEAiUDTQMlAgMDGwMaAkYCGgMbAwMCJQNOAyUCBAIcAhoCRgIaAhwCBAIlA08DJQIDAhwCGwFGARsCHAIDAiUDUQMkAgQCGwIbAUYBGwIbAgQCJANSAyUCAwIcAhoCRAIaAhwCAwIlA1MDJAIEAhsCGgJEAhoCGwIEAiQDKgEqAyQCAwIbAhoCRAIaAhsCAwIkAyoDKgIkAgMDGwIaAUQBGgIbAwMCJAIqBSkDJAIDAhsCGgFEARoCGwIDAiQDKQcpAyMCAwIbAhoBRAEaAhoDAwIjAykEAQMqAiQCAwIbAhkCQgIZAhsCAwIkAikEAwMpAyMCAwIbAhkCQgIZAhsCAgIkAykDBQMpAyMCAwIaAhkCQgEaAhoCAwIjAykDBwMpAiQBAwIbARoBQgEaARsCAgIkAikDCQMoAyMCAwIaAhkBQgEZAhoCAwIjAygDCwMoAyMCAgIaAhkBIAIgARkCGgICAiMDKAMMBCgCIwICAxoBGQIfAh8CGQEaAwICIwIoBA0DKAMjAgICGgIYAh8CHwIYAhoCAgIjAygDDwMoAyICAgIaAhkBHwIfARkCGgICAiIDKAMRAygCIwICAhoBGQEfAh8BGQEaAgICIwIoAxMDJwMiAgICGgIYAR8CHwEYAhoCAgIiAycDFQMnAyICAgIZAhgBHwIfARgCGQICAiIDJwMXAycCIgICAhoBGAIdBB0CGAEaAgICIgInAxgEJgMiAgICGQEZAR0EHQEZARkCAgIiAyYDGgMnAyECAgIZAhgBHQQdARgCGQICAiEDJwMbAycCIgIBAxkBGAEdBB0BGAEaAgECIgInAx0DJwIhAgICGQEYAR0EHQEYARkCAgIhAicDHwMmAyECAQIZAhcBHQQdARcCGQIBAiEDJgMhAyYCIQICAhgCNQQcARgBGQICASEDJgMjAyYCIQIBAhkBGAEcBBwBGAEZAgECIQImAyUCJgMhAQICGAIXARwEHAEXAhgCAgEhAyYCJgMmAiECAQIYAjQENAEZAgECIAMmAycDJgIhAQICGAE0BDQBGAICASECJgMpAyUDIAIBAhgBNAQzAhgCAQIgAyUDKwMlAiEBAQIYAjMEMwEZAgEBIQIlAy0DJQIgAgECGAEzBDMBGAIBAiACJQMvAyQDIAEBAhgBMwQzARgCAQEgAyQDMQIlAiACAQIXAjIEMgEYAgECHwMlAjIDJQIgAQECGAEyBDIBGAIBASACJQMzAyQDHwIBAhcBMgQyARcCAQIfAiUDNQMkAx8BAQIYATAGMAIXAgEBHwMkAzcDJAIfAgECFwEwBjABFwIBAh8CJAM5AyQCHwEBAhcBMAYwARcEHwIkAzsCJAMeBEgHLgIXBB4DIwM9AiQCHwQXAS4ILgEXBB8CJAI+AyQCHgQXAS4ILgEXBB4CJAJAAyMDHgRFAwEERQQeAyMDQQMjAh4ERQMBBEUDHwIjA0MDIwIeBEMEAQREBB4CIwNFAiMDHgNDBAEERAMeAyIDRwIjAh4EJQYXBAEEGAYlBB4CIwJJAiMCHgMlBxYEAQUWCCQDHgIjAksCIgMdAyUCAQQVBQEGFQgkAx0DIgJMAyICHgMkAgEEFAYBBxQIIwMeAiIDTQMiAh0DJAIBBBQGAQcUCCMDHQIiA08DIQMdAyMCAQQUBgEHFAgiAx0DIQNRAiICHQMjAgEEFAYBBxQIIgMdAiICUwIiAh0DIgcUBgEHFAghAx0CIgIqASoCIgIcAyEJEwYBBxMJIQMcAiICKgMqAiECHQIgAwIFEwYBBxMDAQYgAh0CIQIqBSkDIQIcAx4DAwYRBwEDAQQRAwIHHgMcAiEDKQMBAykDIQIcAh4NDgUBBwIFDg0eAhwCIQMpAwMDKQMgAhwDGxAMBAMIAwQLEBwCHQIgAykDBQMpAiECHAIZEwsCAwsDAwoTGgIcAiECKAQHBCgCIQIcAhgDBwoBAgQFAwwCBQgDBwkZAhwCIQIoBAkEKAIgAhwCGBgCBgIOAQcBGBkCHAIgAigECwQoAiACHAIXHQECAg4BAwEDARkXAhwCIAIoBA0EJwMgAhsCGFAYAhsCIAMnBA8EJwMfAhwCGAIBPQEOGAEcAh8DJwQRBCcCIAIbAhdAAQ8XAhsCIAInAxUDJwIgAhsBFwgBBTACAQ8XARsCIAInAxcDJwIfAhsCFggBNwEPFgIbAh8CJwMZAycCHwIbARYIATYBBQEKFgEbAh8CJwMbAycCHwIaAhYHATYBBQEKFQIaAh8CJwMdAycCHwEbARYGAjYBBQEKFQEbAR8CJwMfAyYDHgIaAhUGAgkBAwEDAgICAgIDAQMBAwICAgICBQEFAgoUAhoCHgMmAyEDJgIfAhoBFQYCCQEDAQMBAwICAgMBAwEDAQMCAwEFAQUCChQBGgIfAiYDIwMmAh8BGgIUBgIJAQMBAwEDAgICAwEDAQMBAwICAgQCBQIKEwIaAR8CJgMlAyYCHgIaARQFAwkBAwEDAQMCAgIDAQMBAwEDAgICBAEGAgoTARoCHgImAycDJgIeAhkBFAUDCQEDAQMBAwICAgMBAwEDAQMCAgIEAQUDChMBGQIeAiYDKQMmAh4BGgESBgMJAQMBAwEDAgICAwEDAQMBAwICAgMCBQMKEgEaAR4CJgMrAyYCHQIZARIFBAkBAwEDAQMCAgIDAQMBAwEDAgICAwEFBAoSARkCHQImAy0DJQIeAhkBEQUECQEDAQMBAwICAgMBAwEDAQMCAwEDAQUEChEBGQIeAiUDLwMlAh4BGQEQBgQJAQMBAwICAgICAwEDAQMCAgICAgICBQQLEAEZAR4CJQMxAyUCHQIZAQ8FBQkBAwEDAQwBAwEPAQUFCw8BGQIdAiUCNQIlAh0CGAEPBQUyAQUFCw8BGAIdAiUCNwMkAh0BJwYFMQEGBQwnAR0CJAM5AyQCHQEmBgUFLQYFDCYBHQIkAzsDJAIcAiUFBjACBgUMJQIcAiQDPQMkAR0BJAYGMAEHBQ0kAR0BJAM/AyMCHQEjBgYwAQcFDSMBHQIjA0EDIwIcAiIGBgUGJAIHBQ0iAhwCIwNDAyMCHAEhBwYFBAgbAwEIBQ0iARwCIwMiASIDIwIcASAHBgUDCRwBAggFDiABHAIjAyMCIgMjAhsCHwcGBQIIIAkFDh8CGwIjAyIFIgMjAhsBHggGBQIIIAkFDh8BGwIjAyIDAQMiAyMBHAEdCAYFAgkfCQUPHQEcASMDIgMDAyIDIgIcARwIBgUCCR4KBQkBBRwBHAIiAyIDBQQiAiICGwEbBgECBgUBCh4KBQkBBRwBGwIiAyEECAMiAiICGwEaBQEDBhEcCwUJAQYaARsCIgIiBAoDIgIiAhsBGQUBAwYFAQUBBRwFAQUFCQIFGQEbAiICIgMNAyICIgIaARgGAQMGCwEFHAUBBQUJAgYYARoCIgIiAw8EIQIiARsBFwUCAwYLAQYaBgEFBQkCBhcBGwEiAiEEEgMhAiIBGwEWBQIDBgsCBRoFAgUFCQMFFgEbASICIQMVAyECIgEaARUGAgMGBQEFAgYYBgIFBQkDBhUBGgEiAiEDFwMhAiECGgEUBQMDBgsDBRgFBAQFCQQFFAEaAiECIQMZBCACIQIuBQMDBgoEBRgFBAQFCQQFEwEaAiECIAQcAyACIQIsBgMDBgoEBhYFBgMFCQQGLAIgAyADHwMgAiECKwUEAwYJBgUWBQYDBQkFBREBGQIgAyADIQMgAyABKgYEAwYJBgYUBgYDBQkFBSsBIAMgAyQDHwMgASkGBAMGCQcFFAUHAwUJBQYpASADHwMnAx8DIAEoBQUDBgkHBhIGBwMFCQYFKAEgAx8DKQMgAiABJgYFAwYJBwYSBQgDBQkGBScCHwIgAysEHwIfAiUGBQMGCQgFEgUIAwUJBgYlAh8CHwMvAx8CHwIkBQYDBgkIBhAGCAMFCQcFJAIfAh8DMQMfAh8BIwYGAwYJCQUQBQkDBQkHBiICHwIfAzMDHwIfASIFBwQFCQkGDgYJAwUJCAUiAR8CHwM2Ah8CHwEgBgcEBQkKBQ4FCgMFCQgFIQEfAh8COQMeAh8BHwYHAwYJCgYMBgoDBQkIBh8BHwIeAzsDHgIfAR4FCAMGCQoGDAULAwUJCQUeAR8CHgM9Ax4CHgIcBggDBgkLBQsGCwMFCQkGHAIeAh4CQQIeAh4CGwUJAwYJCwYKBgsDBQkKBRsCHgIeAkMDHQIeARoGCQMGCQwFCgUMAwUJCgUbAR4CHQNFAx0CHgEZBgkDBgkMBggGDAMFCQoGGQEeAh0DSAIdAh4BGAUKAwYJDQUIBQ0DBQkLBRgBHgIdAksCHQIeARYGCgMGCQ0GBgYNAwUJCwYWAR4CHAMmAiUDHQEeARUFCwMGCQ4FBgUOAwUJDAUVAR4BHQMlBSYCHQEyBgsDBgkOBgQGDgMFCQwFFAEeAR0CJgMBBCUCHQIwBgsDBgkPBQQFDwMFCQwGMAIdAiUEBAMlAh0CLgYMAwYJDwYCBg8DBQkNBi4CHAMlAwcEJAMcAiwHDAMGCQ8GAgUQAwUJDQcsAhwDJAQEAQUDJQIcAisHDAMGCg8FAQYPAwYKDAcrAhwCJQMFBAQEJAIcAioHCwQFCw8FAQUQAwYKDAcqAhwCJAQEAwEEBAQjAhwCKQcLFQ8DAQYPFQsHKQIcAiMEBAQEAwQEJAIbAigGDBgNAgEFCxoMBigCGwIkAwUDCAMEBCMCGwImBwwDBR4CHQEMDAcmAhsCIwQEAwsEAwQjAhsCJQcMAwYHAhQBEwMDBgwMByUCGwIjAwQEDgQDBCICGwIjCAwDBgcHDgISBAMGDAwIIwIaAyIEAwQSAwQDIwIaAiIIDAMGBxYFEgMGDAwIIgIaAiMDAwQWAwMEIgIbASAJDAMGGwIaBgwMCSABGwIiBAMDGgMDAyICGwEfBQEDDAMGGwEbBgwMCR8BGwIiAwMDHQQCBCIBGwEdBgEDDAMGGgIbBgwMAwEFHgEaAiIEAgMhBAIDIgIaARwFAgMMAwYaARwGDAwDAQYcARoCIgMCBCQDAgQhAhoBGgYCAwwDBg0BAwIDAQICCAICAgMCAgIFBgwMAwIFGwEaAiEEAgMoAwIDIgEaARkGAgMMAwYNAQMCAwECAQUBAwEDAgMBAwIFBgwMAwIGGQEaASIDAgMsAwEEIQIZARgFAwMMAwYNAQMCAwEBAgUBAwEDAgMBAwIFBgwMAwMFGAEZAiEEAQMvBAEDIQIZARYGAwMMAwYNAQMCAwMGAQMBAwIDAQMCBQYMDAMDBhYBGQIhAwEEMgMBBCACGQEVBQQDDAMGDQEDAgMCBgIDAQMCAwEDAgUGDAwDBAUVARkCIAMCAzYDAQMhARkBEwYEAwwDBg0BAwIDAgYCAwEDAgMBAwIFBgwMAwQGEwEZASEDAQM6ByABLAUFAwwDBg0BAwIDAQcCAwEDAgMBAwIFBgwMAwUFKwIgBz4GIAIpBgUDDAMGDQEDAgICBwIDAQMCAwEDAgUGDAwDBQYpAiAGQQcgASgFBgMMAwYNAQMCAgEIAgMBAwIDAQMCBQYMDAMGBSgBIAdEBiABJgYGAwwDBg0BAwIBAgUBAgIDAQMCAwEDAgUGDAwDBgYmASAGSAZFBQcDDAMGDQEDAQIBBgEDAQMBAwIDAQMCBQYMDAMHBUUGTAVDBgcDDAMGEwIiBgwMAwcGQgZPBkEFCAMMAwYTASMGDAwDCAVBBVMGPgYIAwwDBhICIwYMDAMIBj4GVgU9BQkDDAMGBwwHGgMGDAwDCAY9BVoFOgYJAwwDBhEBJQYMDAMJBjoFXgQ5BQoDDAMGEAIlBgwMAwkGOQRhBTYGCgMMAwYNAQIBHgMFBgwMAwoGNgQyATIENQULAwwDBgcFAwIgAwMGDAwDCgY1BDIEMgQyBgsDDAMGBwMFAQYBBAoDAQoBAwYMDAMLBjIEMggyAzEFDAMMAwYHAwQCBQMDCgMCCQEDBgwMAwwFMQMyBQIFMQQuBgwDDAMGBwIEAgYDAwoDAwwGDAwDDAYuAzIFBgUxAy0FDQMMAwYHAgQBBgQDCgMDBgEFBgwMAw0FLQMwBQwFMAMqBg0DDAMGBwIDAgUFAwoDBAsGDAwDDQYqAzAFEAUwAikFDgMMAwYHAQQBBgUDCgMECwYMDAMOBSgDMAUUBS8DJgYOAwwDBgcBAwIFBgMKAwUKBgUBBgwDDgYmAy8FGAUvAyMGDwMMAwYHAQICBgYDCgMGCQYEAgYMAw8GIwMvBR0ELwIhBw8DDAMGBwECAQYHAwoDBgkGBAIGDAMPByECLwQiBC4DHwYQAwwDBgcBAQIGBwMKAwcIBgQCBgwDDwcfAy4EJgQuAh4GEAMMAwYHAQEBBggDCgMHCAYEAgYMAw8HHgIuBCoELgIbBxADDAMGBwMFCQMKAwgHBgQCBgwDDwccAi0FLwQsAhoHEAMMAwYHAgYJAwoDCQYGBAIGDAMQBxoCLAQ0BCwCFwcRAwwDBgcBBgoDCgMJBgYEAgYMAxEHFwIsBDgELAEWBxEDDAMGBgIGCgMKAwoFBgQCBgwDEQcWASwEPAQsARMIEQMMAwYGAQYLAwoDCwQGBAIGDAMRCBMBLARBAz0JEQMMAwYFAQYMAwoDCwQGBAIGDAMRCD4DRgM7CREDDAMGBAIGDAMKAwwDBgQCBgwDEQk7A0oENwYBAxEDDAMGBAEHDAMKAwwDBgQCBgwDEQMBBTgETgQ1BQIDEQMMAwYDAgcMAwoDDAMGBAIGDAMRAwEGNQRTAzIGAgMRAwwDBgICCAwDCgMMAwYEAgYMAxEDAgYyA1gDMAUDAxEDDAMGAgEJDAMKAwwDBgQCBgwDEQMCBjADXAMtBgMDEQMMAwYBAgkMAwoDDAMGBAIGDAMRAwMGLQNgAyoGBAMRAwwDCAoMAwoDDAMGBAIGDAMRAwQFKwNlAigFBQMRAwwDBwsMAwoDDAMGBAIGDAMRAwQGJwNqAyQGBQMRAwwDBwsMAwoDDAMGBAIGDAMRAwUGJANuAyEGBgMRAwwDBgYBBQwDCgMMAwYEAgYMAxEDBQYiA3IDHwYGAxEDDAMFBgEGDAMKAwwDBgQCBgwDEQMGBh8DdwIcBgcDEQMMAwUGAQYMAwoDDAMGBAIGDAMRAwcFHQJ8AhoFCAMRAwwDBAcCBQwDCgMMAwYEAgYMAxEDBwYaAoABAhcGCAMRAwsFAhALAwoDCxgKAxEDCAYXAZsBBgkDEQMKBgIQCwMKAwsYCgMRAwgGswEGCQMRAwsEAhAMAwoDDAMGBQEHCwMRAwkGWQJWBgoDEQMKBQESCwMKAwsYCgMRAwoFVwhRBgsDEQMKBAETCwMKAwsYCgMRAwoGUgYCB04GCwMRAwsCAgsBBgwDCgMMAwYEAgYMAxEDCwZOBwgHSQYMAxEDDAEBBgEFAQYMAwoDDAMGBAIGDAMRAwsGSgcQBkYFDQMRAw0GAgUBBgwDCgMMAwYEAgYMAxEDDAZGBhcGQgYNAxEDDQYCBQEGDAMKAwwDBgQCBgwDEQMNBkEGHwY9Bg4DEQMMBgMFAQYMAwoDDAMGBAIGDAMRAw0GPgYmBTkHDgMRAwsGBAUBBgwDCgMMAwYEAgcLAxEDDgY6BS0GNAcPAxEDCwUFBQEGDAMKAwwDBgUBBwsDEQMPBjUGNAUwBxADEQMKBgQGAQYMAwoDDAMGBQEICgMRAw8HMQU8BC0HEAMRAwkGBQYBBgwDCgMLAwYHAQgJAxEDEAcsBUMFKQcQAxEDCAYFBwIGCgQKAwsDBgcBCAkDEQMQBykFSgQlCBADEQMIEwIICAMKAwUWAQkIAxEDEAcmBFIDIgcRAxEDBxUBOwEKBwMRAxAIIgNaAh4HEgMRAwYHBgkCLAcHAQsGAxEDEQgeAn0IEgMRAwUIBgkIHwQDBwcBCwYDEQMSB50BCBIDEQMECQYJEQMXAwcHAQwFAxEDEQmbAQkSAxEDBAkGNwcHAQ0EAxEDEQqZAQYBAxIDEQMDCgY3BwcBDgMDEQMRCpgBBgIDEgMRAwIGAgMGNwcHAQcBBgMDEQMRBAEGlwEGAgMSAxEDAQcBBAY3BwcBBwIGAgMRAxEEAgaVAQYDAxIDEQICBgMDBjcHBwEHAwYBAxEDEQQDBpMBBgQDEgMRAQIGBAMGDAIDAgICBwIDAQMCAwEDAgUHBwEHAwoRAxEEAwaSAQcEAxIDEwYFAwYNAQMCAwEHAgMBAwIDAQMCBQcHAQcECREDEQQEBpEBBgUDEgMSBwUDBgwCAwIDAQcCAwEDAgMBAwIFBwcBBwUIEQMRBAUGjwEGBgMSAxEHBgMGDAIDAgMBBwIDAQMCAwEDAgUHBwEHBgcRAxEEBQeNAQYHAxIDEQYHAwYMAgMCAwEHAgMBAwIDAQMCBQcHAQcGBxEDEQQGBowBBwcDEgMQBggDBgwCAwIDAQcCAwEDAgMBAwIFBwcBBwcHEAMRBAcGiwEGCAMSAw8GCQMGDAIDAgMBBwIDAQMCAwEDAgUHBwEHCAYQAxEECAaJAQYJAxIDDgcJAwYMAgMCAgIHAgMBAwIDAQMCBQcHAQcJBg8DEQQIB4cBBgoDEgMNBwoDBgwCAwICAgcCAwEDAgMBAwIFBwcBBwoGDgMRBAkGhgEHCgMSAwwICgMGDAIDAgICBwIDAQMCAwEDAgUHBwEHCgcNAxEECgaFAQYLAxIDDAgKAwYMAgMCAwEHAgMBAwIDAQMCBQcHAQcKCAwDEQQLBoMBBgwDEgMLCQoDBgwCAwICAgcCAwEDAgMBAwIFBwcBBwoIDAMRBAwGgQEGDQMSAwoKCgMGNwcHAQcKCQsDEQQMB38GDgMSAwkHAQMKAwY3BwcBBwoDAQYKAxEEDQZ+Bw4DEgMIBwIDCgMGNwcHAQcKAwEHCQMRBA4HeggPAxIDBwcDAwoDBjcHBwEHCgMCBwgDEQQPB3kHEAMSAwcGBAMKAwYJEQMXAwcHAQcKAwMHBwMRBA8IeAcQAxIDBgYFAwoDBjcHBwEHCgMEBgcDEQQQB3cIEAMSAwUGBgMKAwY3BwcBBwoDBQYGAxEEEAd2CBEDEgMEBwYDCgMGCQkcAQQBAwcHAQcKAwYGBQMRBBAIdAkRAxIDAwcHAwoDBgkIHQYDBwcBBwoDBgcEAxEEEQhzCBIDEgMCBwgDCgMGCQUjAwMHBwEHCgMHBwMDEQQRCXEJEgMSAgIHCQMKAwYJBAoDAwoDAgYCAwcHAQcKAwgHAgMRBBEKbwYBAxIDEgIBBwoDCgMGCQQHBQQKAwQFAQMHBwEHCgMJBwEDEQQRC20GAgMSAxQHCwMKAwYJBAYGBAoDBgMBAwcHAQcKAwoKEQQRBAEGbAcCAxIDFAYMAwoDBgkDBgcECgMHAgEDBwcBBwoDCwkRBBEEAgZqBwMDEgMTBg0DCgMGCQMGBwQKAwcGBwcBBwoDDAgRBBEEAwZoBwQDEgMSBg4DCgMGCQMGBwQKAwcGBwcBBwoDDQcRBBEEBAZmBwUDEgMRBg8DCgMGCQIHBwQKAwcGBwcBBwoDDQcRBBEEBAdkBwYDEgMQBw8DCgMGCQIGCAQKAwgFBwcBBwoDDgcQBBEEBQdjBgcDEgMPBxADCgMGCQIGCQMKAwgFBwcBBwoDDwcPBBEEBgdhBggDEgMOBxEDCgMGCQIGCQMKAwgFBwcBBwoDEAcOBBEEBwdfBgkDEgMNCBEDCgMGCQIGCQMKAwgFBwcBBwoDEQcNBBEECAddBwkDEgMMCREDCgMGCQIGCQMKAwgFBwcBBwoDEQgMBBEECQdbBwoDEgMLChEDCgMGCQEHCQMKAwgFBwcBBwoDEQkLBBEECgZaBwsDEgMKBwEDEQMKAwYRCQMKAwgFBwcBBwoDEQoKBBEECwZYBwwDEgMJBwIDEQMKAwYQCgMKAwkEBwcBBwoDEQMBBwkEEQQMBlUIDQMSAwgHAwMRAwoDBg8LAwoDCgMHBwEHCgMRAwIHCAQRBAwIUggOAxIDBwcEAxEDCgMGBwEHCwMKAwoDBwcBBwoDEQMDBwcEEQQNCFAIDwMSAwYHBQMRAwoDBgcBBwsDCgMKAwcHAQcKAxEDBAcGBBEEDghPBxADEgMFBwYDEQMKAwYHAQcLAwoDCgMHBwEHCgMRAwUHBQQRBA8HTggQAxIDBAcHAxEDCgMGBwEHCwMKAwoDBwcBBwoDEQMGBwQEEQQQB0wIEQMSAwMHCAMRAwoDBgcBBwsDCgMKAwcHAQcKAxEDBwcDBBEEEAhKCREDEgMCBwkDEQMKAwYHAQcKBAoDCgMHBwEHCgMRAwgHAgQRBBAJSAkSAxICAgcKAxEDCgMGBwEHCgQKAwoDBwcBBwoDEQMJBwEEEQQRCUYKEgMSAQIHCwMRAwoDBgcBBwsDCgMKAwcHAQcKAxEDCgcBAxEEEQpEBwEDEgMUBwwDEQMKAwYHAQcLAwoDCgMHBwEHCgMRAwsKEQQRAwEHQgcCAxIDEwcNAxEDCgMGBwEHCwMKAwoDBwcBBwoDEQMMCREEEQQBB0AHAwMSAxIHDgMRAwoDBgcBBwsDCgMKAwcHAQcKAxEDDQgRBBEEAgc+BwQDEgMRBw8DEQMKAwYHAQcLAwoDCgMHBwEHCgMRAw4HEQQRAwQHPAcFAxIDDwgQAxEDCgMGBwEHCwMKAwoDBwcBBwoDEQMPBxAEEQQEBzoHBgMSAw4IEQMRAwoDBgcBBwsDCgMKAwcHAQcKAxEDEAcPBBEEBQg3BwcDEgMNCBIDEQMKAwYHAQcLAwoDCgMHBwEHCgMRAxEHDgQRAwcINAgIAxIDDAkSAxEDCgMGBwEHCwMKAwoDBwcBBwoDEQMSBw0EEQMICDIICQMSAwsKEgMRAwoDBgcBBwoECgMKAwcHAQcKAxEDEQkMBBEDCgcwCAoDEgMKBwEDEgMRAwoDBgcBBwoECgMKAwcHAQcKAxEDEgoKBBEDCwcuBwwDEgMJBwIDEgMRAwoDBgcBBwoECgMKAwcHAQcKAxEDEgsJBBEDDAcrCA0DEgMIBwMDEgMRAwoDBgcBBwoECgMKAwcHAQcKAxEDEQQBCAgEEQMNCCgIDgMSAwYIBAMSAxEDCgMGBwEHCgQKAwoDBwcBBwoDEQMRBAIIBwQRAw4IJggPAxIDBQgFAxIDEQMKAwYHAQcKBAoDCgMHBwEHCgMRAxEEAwgGBBEDDwgkCBADEgMECAYDEgMRAwoDBgcBBwsDCgMKAwcHAQcKAxEDEQQFBwUEEQMQCCIJEAMSAwMIBwMSAxEDCgMGBwEHCwMKAwoDBwcBBwoDEQMRBAYHBAQRAxEIIAkRAxICAwcJAxIDEQMKAwYHAQcLAwoDCgMHBwEHCgMRAxEEBwgCBBEDEQkeChEDEgECCAoDEgMRAwoDBgcBBwsDCgMKAwcHAQcKAxEDEQQICAEEEQMRChwKEgMUCAsDEgMRAwoDBgcBBwsDCgMKAwcHAQcKAxEDEQQJDBEDEgsYCAEDEgMTCAwDEgMRAwoDBgcBBwsDCgMKAwcHAQcKAxEDEQQKCxEDEgMBCBYIAgMSAxIIDQMSAxEDCBwJAwoDCRwIAxEDEQQMCREDEgQBCBQIAwMSAxEIDgMSAxEDCBwJAwoDCRwIAxEDEQQNCBEDEgQDBxEJBAMSAw8IEAMSAxEDCQQGBwEHCgQKAwoEBgcBCAkDEQMRBA4IEAMSBAQIDggGAxIDDggRAxIDEQMIHAgECgMJHAgDEQMRBA8IDwMSBAUIDAgHAxIDDQgSAxIDEQMJGgkECgMJHAgDEQMRBBAIDgMSAwcICggIAxIDCwoSAxIDEQMKAwYHAQcKBAoDCgMHBwEHCgMRAxEEEQkMAxIEBwgHCQkDEgMKCxIDEgMRAwoDBgcBBwoECgMKAwcHAQcKAxEDEQQRCgsDEgQJCAQICwMSAwkIAQMSAxIDEQMKAwYHAQcKBAoDCgMHBwEHCgMRAxEEEQsKAxIECggCCAwDEgMHCQIDEgMSAxEDCgMGBwEHCgQKAwoDBwcBBwoDEQMRBBENCAMSBAsQDQMSAwYIBAMSAxIDEQMKEAEHCgQKAwoRAQcKAxEDEQQRBAIIBwMSBA0MDwMSAwUIBQMSAxIDEQMKEAEHCgQKAwoRAgcJAxEDEQQRBAMIBgMSBA4KEAMSAwMJBgMSAxIDEQMJEAIICQQKAwoQAwcJAxEDEQQRBAQJBAMSBA8IEQMSAgMICAMSAxIDEQMJAwYHAggJBAoDCQQGBwECAQcIAxEDEQQRBAYIAwMSBBAHEQMSAQMICQMSAxIDEQMIAwYHAgwHAwoDBAgGBwICAgYIAxEDEQQRBAcIAgMSBBAGEgMUCQoDEgMSAxEDCBABPQEEAQYIAxEDEQQRBAgMEgQRBRIDEwgMAxIDEgMRAwgPAgQCNgIEAQcHAxEDEQQRBAoKEgQRBRIDEQkNAxIDEgMRAwgDBgYCBAcfAwMGBgEFAQcHAxEDEQQRBAsJEgQRBRIDEAkOAxIDEgMRAwgDBgYCBBADFgMGBgEFAQcHAxEDEQQRBAwJEQQRBRIDDgkQAxIDEgMRAwgDBgYCMAYGAQUBBwcDEQMRBBEEDgkPBBEFEgMNCREDEgMSAxEDCAMGBgIwBgYBBQEHBwMRAxEEEQQPCQ4EEQUSAwsKEgMSAxIDEQMIAwYGAjAGBgEFAQcHAxEDEQQRBBAKDAQRBRIDCgsSAxIDEgMRAwgDBgYCMAYGAQUBBwcDEQMRBBEEEQoLBBEFEgMICQEDEgMSAxIDEQMIAwYGAjAGBgEFAQcHAxEDEQQRBBEMCQQRBRIDBwkCAxIDEgMSAxEDCAMGBgEJAgMBAwIDAgMBAwIDAgMCBQYGAQUBBwcDEQMRBBEEEQMBCQgEEQUSAwUJBAMSAxIDEgMRAwgDBgYCCAEEAQMCAwIDAQMCAwIDAQYGBgEFAQcHAxEDEQQRBBEDAwkGBBEFEgMECQUDEgMSAxIDEQMIAwYGAQkCAwEDAgMCAwEDAgMCAwEGBgYBBQEHBwMRAxEEEQQRAwQJBQMSBRICAwkHAxIDEgMSAxEDCAMGBgIIAgMBAwIDAgMBAwIDAgMBBgYGAQUBBwcDEQMRBBEEEQMGCQMDEgUSAQIKCAMSAxIDEgMRAwgDBgYCCAIDAQMCAwIDAQMCAwIDAQYGBgEFAQcHAxEDEQQRBBEDBwoBAxIFFAkKAxIDEgMSAxEDCAMGBgIIAgMBAwIDAgMBAwIDAgMBBgYGAQUBBwcDEQMRBBEEEQMJDREFEgoLAxIDEgMSAxEDCAMGBgIIAgMBAwIDAgMBAwIDAgMBBgYGAQUBBwcDEQMRBBEEEQMKCxIFEAoNAxIDEgMSAxEDCAMGBgIIAgMBAwIDAgMBAwIDAgMBBgYGAQUBBwcDEQMRBBEEEQMMChEFDwkPAxIDEgMSAxEDCAMGBgIIAgMBAwIDAgMBAwIDAgMBBgYGAQUBBwcDEQMRBBEEEQMOCRAFDQoQAxIDEgMSAxEDCAMGBgIIAgMBAwIDAgMBAwIDAgMBBgYGAQUBBwcDEQMRBBEEEQMPCg4FCwoSAxIDEgMSAxEDCAMGBgIIAgMBAwIDAgMBAwIDAgMBBgYGAQUBBwcDEQMRBBEEEQMRCgwFCQwSAxIDEgMSAxEDCAMGBgIIAQQBAwIDAQQBAwIDAgMBBgYGAQUBBwcDEQMRBBEEEQMSCwoFBw4SAxIDEgMSAxEDCAMGBgIIAgICAwIDAgMBAwIDAgMBBgYGAQUBBwcDEQMRBBEEEQMSDAkFBgoCAxIDEgMSAxIDEQMIAwYGAjAGBgEFAQcHAxEDEQQRBBEDEg4HBQQKBAMSAxIDEgMSAxEDCAMGBgIwBgYBBQEHBwMRAxEEEQQRAxIDAwoFBAMLBQMSAxIDEgMSAxEDCAMGBgIwBgYBBQEHBwMRAxEEEQQRAxIEAwsDAwILBwMSAxIDEgMSAxEDCAMGBgIwBgYBBQEHBwMRAxEEEQQRAxIEBQsBDgkDEgMSAxIDEgMRAwgDBgYCBBADFgMGBgEFAQcHAxEDEQQRBBEDEgQHFgsDEgMSAxIDEgMRAwgDBgYCMAYGAQUBBwcDEQMRBBEEEQMSBAkSDQMSAxIDEgMSAxEDCAMGBgIwBgYBBQEHBwMRAxEEEQQRAxIECw4PAxIDEgMSAxIDEQMIAwYGAjAGBgEFAQcHAxEDEQQRBBEDEgQNChEDEgMSAxIDEgMRAwgDBgYCBAoXCAMGBgEFAQcHAxEDEQQRBBEDEgQPBxIDEgMSAxIDEgMRAwgDBgYCBAkZBwMGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYCBAUgBAMGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYCBAUKAQMKCQMDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgQFCQIDCgMBBQMDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgQEBwQECgMEAgMDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgQEBwQECgMEAwIDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgQEBwUDCgMEAwIDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgQEBgYDCgMEAwIDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgQDBwYDCgMFAwEDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgQCCAUECgMFBwYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgIEAgcGBAoDBgYGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYCBAIHBgQKAwYGBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgQCBwYECgMGBgYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgIEAgcGBAoDBgYGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYCBAIHBwMKAwYGBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgQCBwcDCgMGBgYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgIEAQgHAwoDBgYGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYCBAEIBwMKAwYGBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgQBBwgDCgMHBQYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgIEAQYJAwoDBwUGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYCBAEGCQMKAwcFBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgQBBgkDCgMHBQYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgIEAQYJAwoDBwUGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYCBAEGCAQKAwcFBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgQBBggECgMHBQYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgIEAQYIBAoDBwUGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYCBAEGCAQKAwcFBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgQBBggECgMHBQYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgIEAQYIBAoDBwUGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYCBAEGCAQKAwcFBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgsIBAoDCAQGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYCCgkECgMJAwYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgELCQQKAwkDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAQsJBAoDCQMGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYBCwkECgMJAwYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgELCQQKAwkDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAQsJBAoDCQMGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYBCwkECgMJAwYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgELCQQKAwkDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAQsJBAoDCQMGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYBCwkECgMJAwYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgELCQQKAwkDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAQsJBAoDCQMGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYBCwkECgMJAwYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgELCQQKAwkDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAQsJBAoDCQMGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYBCwkECgMJAwYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgELCQQKAwkDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAQsJBAoDCQMGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYBCwkECgMJAwYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgELCQQKAwkDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgoJBAoDCQMGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYCCgkECgMJAwYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgIKCQQKAwkDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAgoJBAoDCQMGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYBCwkECgMJAwYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgELCQQKAwkDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAQsJBAoDCQMGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYBCwkECgMJAwYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgELCQQKAwkDBgYBBQEHBwMRAxEEEQQRAxIEEQUSAxIDEgMSAxIDEQMIAwYGAQsJBAoDCQMGBgEFAQcHAxEDEQQRBBEDEgQRBRIDEgMSAxIDEgMRAwgDBgYBCwkECgMJAwYGAQUBBwcDEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgIKCQQKAwYCAQMGBgEFAQcBAgIFEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgIKCQQKAwYCAQMGBgEFAQcBAgIFEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgIKCQQKAwYCAQMGBgEFAQcBAgIFEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgIKCQQKAwYCAQMGBgEFAQcBAgIFEQMRBBEEEQMSBBEFEgMSAxIDEgMSAxEDCAMGBgIKCgMKAwYCAQMGBgEFAQcBAgIFEQMSAxEEEQMSAxKcBwYBAhABygIixgIi6QPCASh+uAjGAQUBGoIBDQIGAQYDGAIGAQYCGAMGAQMCDAEMBwoCCgMLAgcCKQMDBAsCDAIGAhcDAgIYAgUCBgIZAgcBBwIXAgcBBwIXAgcBBAILAQsCAgECAgkCCQQLAggBDAEcAgQCAQELAgsCCAIWAgQCFgIGAQgCFwIIAQgCFQIIAQgCFAMIAQUCCgEKAgMBAwIIAggCAgELAggDBwECARsCBQECAgoCCgIKAhQCBgIUAgcBCQIVAgkBCQITAgkBCQITAgkBBgIJAQkCBAEEAgcCCAICAQsCCQIUAQUBCgIGAQMCCQIJAgwCEgIIAhICCAEKAhMCCgEKAhECCgEKAhECCgEHAggBCAIFAQUCBgIHAgMBCwIKAgcCCgEFAQkCBwEEAggCCAIOAhACCgIQAgkBCwIRAgsBCwIPAgsBCwIPAgsBCAIHAQcCBgEGAQYCBgIEAQsCCwIGAgoBBQEIAggBBQIHAgcCEAIOAgwCDgIKAQwCDwIMAQwCDQIMAQwCDQIMAQkCBgEHAQcBBgIFAgUCBQELAgwCBQIKAQUBCAEJAQYCBgIGAhICDAIOAgwCCwENAg0CDQENAgsCDQENAgsCDQEKAgUBBgEIAQcCBAIEAgYBCwINAgQCCgEFARIBBwIFAgUCFAIKAhACCgIMAQ4CCwIOAQ4CCQIOAQ4CCQIOAQsCBAEFAggBCAIDAgMCBwELAg4CAwIKAQUBEgEIAgQCBAIWAggCEgIIAg0BDwIJAg8BDwIHAg8BDwIHAg8BDAIDAQQCCQEJAgICAgIIAQsCDwICAgoBBQESAQkCAwIDAhgCBgIUAgYCDgEQAgcCEAEQAgUCEAEQAgUBEQENAgIBAwIKAQoCAQECAgkBCwITAgoBBQESAQoCAwECAhoCBAIWAgQCDwERAgUCEQERAgMDEAEQAwMCEQIMAwEBAgILAQsGCgELAhMCCgEFARICCgIBAgICGwICAhgCAgMPAhADAsYBAgIKAQUBCMsCAgIKAQUBCIUByAECCgEFAeECAQUB4QIBBQHUAgECAQkBBQHhAgEFAeECAQUBjQGFAR0BCg0aAQUBCIsCHAIKCwoCDwEFAQiLAhwDCgkKAw8BBQEIiwICBBYECgcKBAIDCgEFAQiLAgIDFwUKBQsEAgMKAQUBCIsCAgMXBRkFAgMKAQUBCIsCAgMXBhcGAgMKAQUBCIsCAgMXBxUHAgMKAQUBCIsCAgMXCBMIAgMKAQUBCIsCAgMXCREJAgMKAQUBCIsCAgMXCg8KAgMKAQUBCIsCAgMXCg8KAgMKAQUBCIsCAgMXCg8KAgMKAQUBCIsCAgMXCg8KAgMKAQUBCIsCAgMXCg8KAgMKAQUBCIoCHQkRCBABBQEJiQIdCRIHEAEFAQmKAgIEFggUBgMECQEFAQiLAhwHFQcPAQUBCIsCHAYXBg8BBQEHjQIbBQsECgUPAQUBB40CAgQVBAsGCgQDBAgBBQEHjQIbAwsHCwMPAQUBB40CGwILCQsCDwEFAQeNAhsBCwsLAQ8BBQEHjQImDRoBBQEHjQIlDw4FBgEFAQeNAiQRDAYGAQUBB40CIxMLBgYBBQEHjQIiFQoGBgEFAQeNAiEXCQYGAQUBB40CAwEcGQgGBgEFAQeNAgMBHBkIBgYBBQEHjQIDAjwGBgEFAQeNAgMDOwYGAQUBB40CAwQ6BgYBBQEHjQIDBDoGBgEFAQeNAgMFOQYGAQUBB40CAwY4BgYBBQEHjQIDBjgGBgEFAQeNAgMGOAYGAQUBB40CAwYXGQgGBgEFAQeNAgMGFxkIBgYBBQEHjQIDBhgXCQYGAQUBB40CAwYZFQoGBgEFAQeNAgMGGhMLBgYBBQEHjQIDBhsRDAYGAQUBB40CAwYcEAwGBgEFAQeNAgMGHA8NBgYBBQEHjQIDBhIBCg0KAQMGBgEFAQeNAgMGEgIKCwoCAwYGAQUBB40CAwYSAwoJCgMDBgYBBQEHjQIDBhIECgcKBAMGBgEFAQeNAgMGEgUKBQoFAwYGAQUBB40CAwYSBRgGAwYGAQUBB40CAwYSBhcGAwYGAQUBB40CAwYSBxUHAwYGAQUBB40CAwYSCBMIAwYGAQUBB40CAwYSCREJAwYGAQUBB40CAwYSCg8KAwYGAQUBB40CAwYSCg8KAwYGAQUBB40CAwYSCg8KAwYGAQUBB40CAwYSCg8KAwYGAQUBB40CAwYSCg8KAwYGAQUBB40CAwYSCREJAwYGAQUBB40CAwYSCBMIAwYGAQUBB40CAwYSBxUHAwYGAQUBB40CAwYSBxYGAwYGAQUBB40CAwYSBhgFAwYGAQUBB40CAwYSBQoFCgUDBgYBBQEHjQIDBhIECgcKBAMGBgEFAQeNAgMGEgMLCAoDAwYGAQUBB40CAwYSAgsJCwIDBgYBBQEHjQIDBhIBCwsLAQMGBgEFAQeNAgMGHQ0OBgYBBQEHjQIDBhwPDQYGAQUBB40CAwYbEQwGBgEFAQeNAgMGGhMLBgYBBQEHjQIDBhkVCgYGAQUBB40CAwYYFwkGBgEFAQeNAgMGFxkIBgYBBQEHjQIDBhcZCAYGAQUBB4YB";
const ROPES_ART_RLE = "BQIQAk8BCQwJAk8CEAkUA0YFDgoLAkQEGQoTBEMHAwIICgsIPAgGAQsBBAkUCzwIAwEJCA0GPAoFAgkCBQcWCjsJAwIJBgkCBQI9DAQDCAMFBAcCCQEGCDwJAwMKAgoECgE4DAUCCAMHAQgCCAMHBD4JAwQXBAgBNw0FAxkEBgVIBgIBAwMBARIDBwEEAjcOBAQGAhADBgcPATcEAwIDAgICEAgDAQMDNw4EBQYEDAMGAQEHDQI3AwIEAwICBAwNBAM3DQUGBgYIAgcCBgQLAjcBAwUEAQEGCwwEBDcKAgEFBAoFBwEHBQgEBgM6BwUGAQEKCgQFNwkDAQUEAgIHAhAKBwEFBDgICQMBAgsHQQcDAwUEAgMXDwkEOAcCAgoFCgQEBjgGAwQFAwMEFRIGBTgHAQUIBgEBCAIGBTgEAwcEAwIHERMGBjkGAQUBAwQGAQMDAgEBBAIEATkCBAgFAgIIDgECEgUGOgUCBQEEBAUBBAMCBAY/CgUCAgoRDwUHOwQBBgIEAwUBBAgIPQwICAIBEQxKAwEHAQQDBQIEBggEAjYOCgYCAxEKSwECBwEEAwUCBAUIBAQ1DAIBDQICBQECDgcGCEAIAgMDBgEDBAIBBgQGNQoDAwwBAgoOAwgIQAkBAwMGAQMDAwIEBAc1CgIFDggDAwYBBAEMBUMGAQIHAwECAwUJCTMKAgkKCQIEBgIJAgcBRgQTBAoINQkCBwIEBgkCBQUDBwdrAQIIAgEzCAIIAgUGCAIGBAEHC0MCJwgCAjMHAggDBQUIAgYLDEMFIwkBBDMGAgkCBgQIAwUKDG0HAgUzBAMJAgYFCAIFCQxECCMGAgYyBAIKAwUFCAIFCQtEDCAFAggzAgILAgUFCAIFBgEDCUQNIQQCCDcLAgUFCAIEBQQDB0UMIwMBCTUNAwQECQMDBQUDBEYNJAECCAIBKwIIDAIDBgkCAgUHAgJIDCYKAgIpBAkKAgMJAQMCCQdLDScIAgMoBwkIAwEYBk8KKQcCBCcIDQRtAQoBKgYCBigIOAJBCi4FAQgjAgYFNQU/DS0DAggiBwUCMQcBAT4NLwIBCiALMwkCAT0NMgghDjEIAgM7DTEKAgEdDjMGAwM6DjIIAgMbDjQGAgU8CjQHAgMbDjUEAgc3AQgENQYCBR0KNgQCBzYHBQE3BQIGFwMGBTgCAgk0DTkDAgcWCAUBPQoyDjkCAgkUDT4IAgExDjsBAgkTDj0JAgIvDj4JEw4/BwIDLw49CgEBEQ1ABwIEMQo/CAICDw5BBQIGKwMGBUAHAgQRCkIEAwYqCAUBQgYBBQwDBwREAwIIKAxFBQIGCggFAUYBAgomDkUDAgcKDEsJJg5HAQIJCA1KCQIBIw9HAQEKBw5KCQEDIQECC0oKBw5LCAIDIAIECUoKBw1NBgIFHgYEBUwICwlPBQIGHAoEAU0HBwMHA1AEAgcbDVEFBwgFAVEDAggZD1AEBw5TAQIKFw9SAwYOVwgCARgMUwIGDlYKAQIUAgQJXA1YCAIDEQYFBVwOWQYCBQ8KBAJgClsFAgUODl8BCARcBAIHCxFdCGMDAggKEF0NYAECCQgBAw1dDmABAggIBAQJXg1jCQcHBAVfDWQIBwsDAl8NZQgGDmQLZgYGEGABBwVoBAcPYAYGAQUBYwMFAgMLYQ0FA2oEBAhgDgQEaAgEBGINBQVmCwQBYg0FBmUPYw0FCGMQYw0ECWQOagYFCl8CBAtjBgYBBQpfBgQHZAwGCV8JBANlDQYIAgJbDAMBZQ0HBwIDWg8HAQIBXAwJBQIFWBAGAgICWg0KAwIGWA8GAgIEWA0LAwIHVQEECgcDAgRbCQwCAghUBQQGBgQCBlUDCAMPClIIBQMGBAIHVAkTClIMCwMCCVINEAkCAU8PCgICCFIOEAgCAk4PDggCAVANEgcBBEwPDgkCAk4NEwYCBEsBAwsPCQEETA0VBAIGSgIFBxEHAgVMDBUEAQhHBwUDEwYBB1IEFwICCEcLGAQCB0kGHgECCkUOFwMCCEcMGwtEDhgCAglGDRoKAgFCDh0IAgFDDRwIAgJCDRwJAgNCDR0GAgQ/AQQJHggCBEANHgYCBD4EBgUfBwEFQAwgBAIGPQgFASAGAgZBCiADAgg7DSMFAQhIASICAgg6DiQDAgk7CSYBAgo4DiYCAgg7DSUJAgE3DSoIAgI3DSUKAgE2DSoJAgM2DSYIAgM3CyoJAQU0DSgHAQQ0AQgELAcCBTQMKQYCBTIHNAYBBzINKgQCBzANMAQCCDUILAMCCC8NMQMCCToBLQICCS4NMwECCAIBNgMvAQIILg03CAICNgIwCgECKww3CWwJAgMpDTgHDQECAxsEPAgBBC8GOQcKBAICCQIOAQMIOAYCBScDCQE6BAkHAgIFAgIGCQMCCjYGAQclDTwCCAoHAwMIBgMCDDUEAggkDEUMBwQCCQQEAw00AwEKIg1EDQYFAggFBQILNwECCAIBIQxEDQcFAggFBQILAgI1CQICHwxHCQkFAggFBQMKAgQyCQIDHwxDAQUGCgUDBwUGAgkDBDMIAgQjBkMEBQMLBgIIBAYCCQIGMwcBBiYCQgcRBgIIBQUDCAIHMwUCB2kJCAMFBQIIBgUCCAIIMwQCCB0ERgoHBAYEAgkGBAIHAgk0AgIHCAEBAhACAQZDCgcGBgMDCAoJAgozAgIGBgQCAQMCAQYDAwEJQAkHCAkKDgUCCjYGBAgEAwEGAwMCCEAIBgsKCAIBDAMDCjUGBAkEAwEGAwQBBwIBPQgGDQwFAgINAQIMNQQECQQEAgUDBAEHAQM8BwcODQMCBgoONgIEAQIFBgQCBQMEAgYBBDsHBhIMAQIICAw9AwMCCAQBBQQEAQUCBToGBQIDEAwKAgIFCj0GBgIDBAEGBAMBBQEGOQUHAgYLEAgCAgUIBAI5BwQDBAMBBggFAQc4AQoGBgcSBwIDBAcDBDgHBAUFAQEGCgICB0IKBgIWBAMDBQQDBjgGBAcHAQICAQMJCDgEBQ4DAQ0DCAMCBAUDAwc4BQQJCgEBBgUHOgMGEQcCBQUHAgIEBQEDCTcFBQwJBgEBBAUDATcCCwwHAgUHCgQFAQIKNwQEAQQICwQCAgMEAgM3Ag0JBgQECgYGBQ03AQYEBQQOAgICAwIDBDcBDwcGBQQLBgUEDj0IBAEQAQEDAwECBkgFBgUFDAYEBA43AgQLEwQDCT4EBwMGBQUMCAMFDTcBCQYKAQoDAwk8CAYBBwQJCQkCBQw4AQoECgQJAgMJOwoOAxABCgMEDD0CBQIJBwkBAwg8Cw0CBQwMAgUKPAYNCQgCAwdDBA4BBA0NAQYIPAgGAQQKDgVGAxIMFwREAgsFDwFPAhENDwJPAh4CTwIQDBECTwEJAQUFCwJEBBcMEgNGBQwMCwg8CAYBDQ0TBEMHAwIGCw0GPAoFAhAIBQINCzwIAwEGCwgCBQI9DAQDCgELAQQDDgo7CQMCBAwHBAoBOAwFAgkNBQQHAQYIPAkDAwQKCgQIATcNBQMIDQQEBwMHBD4JAwQFCAYDBwEEAjcOBAQGDQQFBgVIBgIBAwMBAQUGBggDAQMDNw4EBQYLBQQGBw8BNwQDAgMCAgIFAwYNBAM3DQUGBgoEBAYBAQcNAjcDAgQDAgIEDAwEBDcKAgEFBAoHBQIHAgYECwI3AQMFBAEBBgwKBAU3CQMBBQQCAgcFBQIHBQgEBgM6BwUGAQEMB0EHAwMFBAIDCAMNCgcBBQQ4CAkDAQICAQoEBAY4BgMEBQMDBBYPCQQ4BwICCgYBAQgCBgU4BAMHBAMCBxMSBgU4BwEFCAYBAwMCAQEEAgQBOQIECAUCAggQEwYGOQYBBQEDBAYBBAMCBAY/CgUCAgoMAQISBQY6BQIFAQQEBQEECAg9DAgIAgEQDwUHOwQBBgIEAwUCBAYIBAI2DgoGAgMPDEoDAQcBBAMFAgQFCAQENQwCAQ0CAgUPCksBAgcBBAMGAQMEAgEGBAY1CgMDDAECCA4HBghACAIDAwYBAwMDAgQEBzUKAgUOCg4DCAhACQEDAwYBAgMFCQkzCgIJCggDAwYBBAEMBUMGAQIQBAoINQkCBwIEBgkCBAYCCQIHAUYEHQECCAIBMwgCCAIFBggCBQUDBwduCAICMwcCCAMFBQgCBgQBBwtDAiYJAQQzBgIJAgYECAIGCwxDBSQHAgUzBAMJAgYFBwMFCgxuBgIGMgQCCgMFBQgCBQkMRAgjBQIIMwICCwIFBQgCBQkLRAwhBAIINwsCBQUIAgUGAQMJRA0iAwEJNQ0DBAQJAgQFBAMHRQwkAQIIAgE1DAIDBggDAwUFAwQIAjwNJQoCAjYKAgMJBgICBQcCAgkEOwwnCAIDOAgDAQ4CCQcLBzkNKAcCBDwEGwYMCToKKQYCBmwJNwEKASsFAQgvAjYCAgg3Ci8DAghqCAICMw0uAgEKLQE6CQIDMQ0yCC4MMQgBBTANMAoCASsMMgYCBi4NMggCAykNMwUCBywOMwcCAygNNAQCCS4KNAYCBScMNgMCCCsBCAQ2BQIGJQ03AQIIAgEoBwUBOAMCByUMOwgCAiYNOQICCSoFOwkBBCQOOgECCSIFRAcCBSIOPQkiDT4GAQcgDj0KAQEgDEAEAgcgDj4IAgIeDUEDAggiCj8HAgQcDUICAgkdAwYFQQYBBRwNQwECCAIBGggFAUIFAgYaDUYIAgMYDEYDAgccCkcIAgMXDkYBAgkYAQkDSAcBBRUORwEBChcITgYCBhMPSAoXDUsFAQgRAQILSgoBARUNTAMCCQ8CBAlLCAICEw1OAgIJDgYEBUwHAgMSDVIJAQEMCgQBTgUCBREMUgkCAgoNUQQCBhANUgkBBAgPUQMCBxUGVAcCBAcPUgICCA4EXgYBBQkMVgoMDFgEAgMHAgQJVgsLDVgEAQMGBgUFVwkMDVoCAgIGCgQCWAkBAgkNXQIGDlwHAgMHDV0CBRFbBgIEBg1lEF0EAgUKCWMBAw1eAwIGBQIJAmMEBAlfAgIGBQlnBwQFZQYFDGMLAwJlBgUNYg5nBgUNYhBmBQUNYw9oBAUNYAIDC2oDBwthBAQIBQNjAQUBBwVgCAQEBgRoBwYBXwsEAQYGZwxgDwcIZQ1fEAcJYw1hDgcJYw5dAgQLBwkCAWAOXQYEBwgJAQNfDV0JBAMKCAIDXgEGBl0MAwEMBgIFXAUHAlwPDwUCBloLXxAPBAIHWQ4FAVcPEQMCCFgNBQJVAQQKFAECCVcOBARTBQQGGAhXDgUDUwgFAxYKAgFVDAUDAgFQDBwIAgNRAgUHBQMCAk8PGwYDA1EFBwEFBAEETQ8cBgIFTwoJAwIETA8eBAIHTQ4FAwIGSgEDCyADAghLDgUEAQhJAgUHIQICCUoOBwICCEcHBQMmCEsNCAECCkYLKAoCAUkLCwtFDiYJAgJGAQYHCgoCAUMOKAcDA0QGBgIMCAICQg4qBgIFQgsRBgIEQQ0rBQIGQg0PBgIEPwEECS0EAgdADREEAgY9BAYFLgICCD8OEQMCCDwIBQEvAQMJPQ4TAgIIOw00CUALFAECCjkOMwkCAToCBgYXCQIBNw40CAMCOAcGARcKAgE3DTYHAgQ2CxwIAgM1DTgFAgU1DhsHAQQ3CzgFAgY0DhsGAgUzAQgEOgMCCDIOHQQCBzEHQgEDCDEOHwMCCC8NPQECCi8BAwogAgIJLw0+CTEDBgUiAQIILw0/BTUHBQEkCgECKw1BAjgKJgkCAyoMbQQNCSYIAQQpDUwBAgMYAQMICQcoBgIFLgZKBAICCQIDAQkDAgoJBCkGAQcmAwkBRwcCAgUCAgkGAwIMCAIrBAIIJA1GCgcDAwkEBAMNNAMBCiMMRQwHBAIIBQUCCzcBAggCASENRA0GBQIIBQUCCwICNQkCAiAMRA0HBQIIBQUDCgIEMgkCAx8MRwkJBQIIBQYCCQMEMwgCBB4MQwEFBgoFAwgEBgIJAgYzBwEGIgZDBAUDCwYCCAUFAwgCBzMFAgclAkIHEQYCCAYFAggCCDMEAghoCQgDBQUCCQYEAgcCCTQCAgcIAQECEwRGCgcEBgQCCQoJAgozAgIGBgQCAQMCAQMHAgEGQwoHBgYDAwgOBQIKNgYECAQDAQYDAwEJQAkHCAkKAgEMAwMKNQYECQQDAQYDAwIIQAgGCwoCAQUCAg0BAgw1BAQJBAQCBQMEAQcCAT0IBg0OAwIGCg42AgQBAgUGBAIFAwQBBwEDPAcHDg8BAggIDD0DAwIIBAEFAwQCBgEEOwcGEg0KAgIFCj0GBgIDBAEFBAQBBQIFOgYFAgMQDggCAgUIBAI5BwQDBAMBBgQDAQUBBjkFBwIGCxEHAgMEBwMEOAcEBQUBAQYIBQEHOAEKBgYHFAQDAwUEAwY4BgQHBwUKAgIHQgoGAhcDAgQFAwMHOAUECQkCAQMJCDgEBQ4DAQoBBQIHAgIEBQEDCTcFBQwHAQEGBQc6AwYRBwECAQUECgQFAQIKNwQEAQQICgYBAQQFAwE3AgsMBwIBAQcFBgYFDTcBBgQFBAUCBQQCAgMEAgM3Ag0JBgMHAQUDBgUEDj0IBAEFBQUCAgIDAgMENwEPBwYDBwYLBAQONwIECwcGBQEBAwMBAgZIBQYEBwkJAwUNNwEJBhQEAwk+BAcDCAIHDQcCBQw4AQoEBwsEAwMJPAgGAQkBBw4HAwQMPQIFAggMBAIDCTsKFg4JAgUKPAYNDAUBAwg8CxQOCwEGCDwIBgEEDAYCAwdDBBQNFQREAgsMDAVGAxYBAgYOAk8CCQwJAU8CEQMD";
// Slender symmetric heraldic fleur-de-lis contour (+y up), mirrored across x = 0 via |x| with negative-x seam clearance.
const FLEUR_HALF = Object.freeze([
  [-0.174, 0.517], [0, 0.996], [0.174, 0.517], [0.21, 0.361], [0.202, 0.209], [0.09, -0.119], [0.048, -0.384], [0.065, -0.376],
  [0.101, -0.162], [0.166, -0.014], [0.253, 0.096], [0.368, 0.166], [0.488, 0.177], [0.587, 0.131], [0.662, 0.025], [0.688, -0.049],
  [0.699, -0.135], [0.688, -0.232], [0.651, -0.318], [0.593, -0.384], [0.494, -0.439], [0.508, -0.384], [0.505, -0.29], [0.483, -0.224],
  [0.444, -0.173], [0.396, -0.15], [0.337, -0.154], [0.216, -0.24], [0.168, -0.314], [0.143, -0.384], [0.213, -0.4], [0.233, -0.431],
  [0.233, -0.458], [0.202, -0.493], [0.138, -0.501], [0.16, -0.575], [0.219, -0.614], [0.269, -0.595], [0.297, -0.536], [0.294, -0.474],
  [0.272, -0.411], [0.331, -0.411], [0.39, -0.454], [0.418, -0.513], [0.427, -0.559], [0.418, -0.657], [0.384, -0.723], [0.331, -0.766],
  [0.287, -0.782], [0.199, -0.774], [0.157, -0.75], [0.109, -0.696], [0.078, -0.622], [0.062, -0.501], [0.048, -0.497], [0.05, -0.63],
  [0.081, -0.68], [0.115, -0.801], [0.14, -0.836], [0.084, -0.828], [0.065, -0.809], [0, -0.988], [-0.065, -0.809], [-0.252, -0.45]
]);
function fleurDeLisSdf(x, y) {
  const ax = Math.abs(x);
  if (ax > 0.76 || Math.abs(y) > 1.04) return -1;
  return sdPoly(ax, y, FLEUR_HALF);
}
function hemMotif(key, rle, { mirrorable = false, hemOffset = 0, w = 192, h = 256 } = {}) {
  return (s, { width, mirror }) => {
    const mask = decodeStencil(key, rle, w, h);
    const sign = mirrorable && mirror ? -1 : 1, rx = s.half * (0.78 + 0.72 * width / 100), ry = rx * (h / w), base = (s.hemBand ?? 0) * hemOffset;
    return (u, v, part) => {
      if (part) return 0;
      const x = sign * u / rx, y = -1 - (v + base) / ry;
      if (y < -1 || y > 1) return 0;
      return sampleStencil(mask, w, h, x, y);
    };
  };
}
const reflectCoord = t => Math.abs((((t + 1) % 4) + 4) % 4 - 2) - 1;
function fullShirtMotif(key, rle, { mirrorable = false, hemOffset = 0.5, w = 240, h = 320, reflectX = false, coverSleeves = false, fitMin = true, scaleBase = 0.70, scaleSlope = 0.50 } = {}) {
  return (s, { width, mirror }) => {
    const mask = decodeStencil(key, rle, w, h);
    const sign = mirrorable && mirror ? -1 : 1;
    const rx = (fitMin ? Math.max(s.half * 1.06, s.length * 0.405) : s.half) * (scaleBase + scaleSlope * width / 100);
    const ry = rx * (h / w), base = (s.hemBand ?? 0) * hemOffset;
    return (u, v, part, i) => {
      if (part && !coverSleeves) return 0;
      const fu = s.FX && i != null ? s.FX[i] : u, fv = s.FY && i != null ? s.FY[i] : v;
      const rawX = sign * fu / rx, y = -1 - (fv + base) / ry;
      if (y < -1 || y > 1) return 0;
      const x = reflectX ? reflectCoord(rawX) : rawX;
      return sampleStencil(mask, w, h, x, y);
    };
  };
}
function canopyMotif(key, rle, { mirrorable = false } = {}) {
  return (s, { width, mirror }) => {
    const mask = decodeStencil(key, rle, 192, 256);
    const sign = mirrorable && mirror ? -1 : 1, rx = s.half * (0.78 + 0.72 * width / 100), ry = rx * (256 / 192), base = (s.hemBand ?? 0) * 0.5;
    return (u, v, part) => {
      if (part) {
        const sx = sign * ((((u / rx + part * 0.45) % 2) + 3) % 2 - 1);
        const sy = 0.46 + (((-v) / ry) % 0.54 + 0.54) % 0.54;
        return sampleStencil(mask, 192, 256, sx, sy);
      }
      const x = sign * u / rx, y = -1 - (v + base) / ry;
      if (y < -1) return 0;
      if (y > 1) {
        const sx = (((x % 2) + 3) % 2) - 1;
        const sy = 0.46 + (((y - 1) % 0.54) + 0.54) % 0.54;
        return sampleStencil(mask, 192, 256, sx, sy);
      }
      return sampleStencil(mask, 192, 256, x, y);
    };
  };
}
export const patterns = Object.freeze({
  solid: () => () => 0,
  // Odd counts centre a band; even counts centre the meeting of two bands.
  vertical: (s, kit, soft) => {
    const coords = verticalCoordinates(s, kit), share = kit.width / 100;
    return (u, v, part) => { const { x, size } = coords(u, v, part); return soft(alternate(x, share) * size); };
  },
  split2: splitStripes(2),
  split3: splitStripes(3),
  outlined: (s, kit, soft) => {
    const coords = verticalCoordinates(s, kit), share = kit.width / 100, boundary = 1 - share, span = Math.min(share, 1 - share) * 0.96;
    // Avoid packing more lines into the transition than the image can resolve.
    const count = Math.max(1, Math.min(3, Math.floor(span * s.half * 2.24 / kit.stripes / (2 * s.unit))));
    const widths = [0.2, 0.13, 0.06].slice(0, count), gap = (1 - widths.reduce((a, b) => a + b, 0)) / (count + 1);
    return (u, v, part) => {
      const { x: position, size: unit } = coords(u, v, part), x = ((position % 2 + 3) % 2) - 1, edge = Math.abs(x);
      const distance = (boundary + span / 2 - edge) / span;
      let colour = soft((edge - boundary - span / 2) * unit), at = gap;
      for (let k = 0; k < count; k++) {
        colour = Math.max(colour, soft(Math.min(distance - at, at + widths[k] - distance) * span * unit));
        at += widths[k] + gap;
      }
      return colour;
    };
  },
  // Evenly spaced diagonal lines progressively exchange the two stripe colours, then restore them.
  etched: (s, kit, soft) => {
    const base = patterns.vertical(s, kit, soft), coords = verticalCoordinates(s, kit), transition = 0.18, lineWidth = transition / 16;
    return (u, v, part, i) => {
      const colour = base(u, v, part, i);
      if (part) return colour;
      const diagonal = v / s.length + 0.68 + 0.28 * (kit.mirror ? -1 : 1) * coords(u, v, part).torsoU / s.half;
      const amount = clamp((diagonal + 0.09) / transition) * clamp((0.49 - diagonal) / transition);
      const line = ((((diagonal + 0.09) / lineWidth) % 1) + 1) % 1;
      const flip = amount <= 0 ? 0 : amount >= 1 ? 1 : soft((amount - line) * lineWidth * s.length);
      return colour + (1 - 2 * colour) * flip;
    };
  },
  // The sleeves carry on the bands of the chest, down to the cuff.
  horizontal: (s, { stripes, width }, soft) => {
    const unit = s.length / stripes, share = width / 100, row = rows(s), phase = v => (v + s.length / 2) / unit, stop = end => lastBand(end, share, unit, sliver(s, unit));
    const offset = stripes % 2 ? 0 : 1 - share;
    const lower = -stop(stripes / 2 - offset), upper = stop(stripes / 2 + offset), cuffs = [-1, 1].map(part => stop(phase(row.cuff(part)) + offset));
    return (u, v, part) => soft(alternate(clamp(phase(row(v, part)) + offset, lower, part ? cuffs[part < 0 ? 0 : 1] : upper), share) * unit);
  },
  gradient: (s, { mirror = false } = {}) => { const row = rows(s); return (u, v, part) => { const value = clamp(-row(v, part) / s.length); return mirror ? 1 - value : value; }; },
  stepped: (s, { stripes, mirror = false }) => { const row = rows(s); return (u, v, part) => { const value = 1 - Math.min(stripes - 1, Math.floor(clamp((row(v, part) + s.length) / s.length) * stripes)) / (stripes - 1); return mirror ? 1 - value : value; }; },
  halftone: (s, { stripes, hem, isShorts }, soft) => {
    const span = isShorts && s.shortsSpan ? s.shortsSpan : s.length;
    // Keep the same multi-row fade and full-size bottom row on shorts as on the shirt.
    const unit = isShorts ? Math.min(s.half * 2.24 / stripes * 0.65, span * 0.22) : Math.min(s.half * 2.24 / stripes, span * 0.4);
    return (u, v, part, i) => {
      if (part) return 0;
      const sv = isShorts && s.seam && s.seam[i] > -500 ? s.seam[i] - (s.hemBand ?? 0) : v;
      const x = ((u / unit + 0.5) % 1 + 1) % 1 - 0.5;
      // Anchor the final complete row just above the hem.
      const last = -((hem ? s.hemBand ?? 0 : 0) + 0.58 * unit + 0.63 * unit * unit / span) / Math.max(0.2, 1 - 0.63 * unit / span);
      const center = last + Math.round((sv - last) / unit) * unit, y = (sv - center) / unit;
      if (center < -span * 2 / 3 || center > last + s.unit * 0.5) return 0;
      const radius = 0.42 * clamp(1 + center / (span * 2 / 3));
      return soft((radius - Math.hypot(x, y)) * unit);
    };
  },
  // Shallow V restricted to the chest.
  chestChevron: (s, { width }, soft) => (u, v, part) => {
    if (part) return 0;
    const reach = s.length * width * 0.0012, line = v + s.length * 0.62 + Math.abs(u) * 0.16;
    return soft(reach - Math.abs(line));
  },
  // Equal-size adjoining hexagon outlines fade towards the top of the shirt.
  hive: (s, { stripes, isShorts }, soft) => {
    const unit = s.half * 2.24 / stripes * (isShorts ? 0.8 : 1), rowHeight = unit * Math.sqrt(3) / 2;
    return (u, v, part) => {
      if (part) return 0;
      let distance = Infinity;
      const row = Math.round(v / rowHeight);
      for (let r = row - 1; r <= row + 1; r++) {
        const shift = ((r % 2 + 2) % 2) * unit / 2;
        const x = u - (Math.round((u - shift) / unit) * unit + shift), y = v - r * rowHeight;
        const edge = Math.max(Math.abs(x), Math.abs(x) * 0.5 + Math.abs(y) * Math.sqrt(3) / 2);
        distance = Math.min(distance, Math.abs(edge - unit / 2));
      }
      return soft(Math.max(s.unit * 1.1, unit * 0.04) - distance) * clamp(1 + v / (s.length * 2 / 3));
    };
  },
  // Equal-size adjoining diamond mesh outlines fade towards the top of the shirt.
  fishnet: (s, { stripes, isShorts }, soft) => {
    const unit = s.half * 2.24 / stripes * (isShorts ? 0.8 : 1), tall = unit * 1.4, norm = Math.hypot(1 / unit, 1 / tall);
    return (u, v, part) => {
      if (part) return 0;
      const a = u / unit + v / tall + 0.5, b = u / unit - v / tall + 0.5;
      const distance = Math.min(Math.abs(a - Math.round(a)), Math.abs(b - Math.round(b))) / norm;
      return soft(Math.max(s.unit * 1.1, unit * 0.04) - distance) * clamp(1 + v / (s.length * 2 / 3));
    };
  },
  // Irregular crashing ocean waves artwork across the lower two-thirds of the torso; sleeves stay plain.
  waves: (s, { width, mirror }) => {
    const mask = decodeStencil("waves", WAVES_RLE, 192, 256);
    const sign = mirror ? -1 : 1, spanY = s.length * (0.76 + 0.48 * width / 100);
    return (u, v, part) => {
      if (part) return 0;
      // Anchor waves at the hem (v = 0 -> ly = -1) rising upward; width stays full torso to avoid side smearing.
      const lx = sign * u / (s.half * 1.18), ly = -1 + 2 * (-v / spanY);
      if (ly < -1 || ly > 1) return 0;
      return sampleStencil(mask, 192, 256, clamp(lx, -1, 1), ly);
    };
  },
  // Organic heraldic Tudor rose bouquet and vine climbing diagonally across torso and sleeves, mirrorable.
  floral: fullShirtMotif('rose', TUDOR_ROSE_RLE, { mirrorable: true, hemOffset: 0.35, coverSleeves: true, fitMin: false, scaleBase: 0.92, scaleSlope: 0.60 }),
  // Bold unclipped roaring lion head anchored on the lower flank with dynamic heraldic rays continuing seamlessly onto both sleeves.
  lion: (s, { width, mirror }, soft) => {
    const mask = decodeStencil('lion', LION_HEAD_RLE, 240, 240);
    const sign = mirror ? -1 : 1, rx = s.half * (0.45 + 0.60 * width / 100), anchorU = s.half * 1.40, anchorV = s.length * 0.025;
    const haloOffsets = [[0.09, 0], [-0.09, 0], [0, 0.09], [0, -0.09], [0.065, 0.065], [-0.065, 0.065], [0.065, -0.065], [-0.065, -0.065]];
    const rays = [
      [46, 1.3], [57, 1.5], [68, 1.7], [79, 1.9], [90, 2.1], [102, 2.4], [114, 2.7], [126, 2.9],
      [138, 2.9], [150, 2.6], [162, 2.2], [174, 1.8], [186, 1.5], [198, 1.2]
    ];
    return (u, v, part, i) => {
      const fu = s.FX && i != null ? s.FX[i] : u;
      const fv = s.FY && i != null ? s.FY[i] : v;
      const x = 1 + (sign * fu - anchorU) / rx, y = -1 - (fv - anchorV) / rx;
      if (Math.abs(x) <= 1 && Math.abs(y) <= 1) {
        const head = sampleStencil(mask, 240, 240, x, y);
        if (head > 0.5) return head;
      }
      const r = Math.hypot(x, y);
      if (r < 0.72) return 0;
      // Keep a clean silhouette-hugging halo around the unclipped mane before rays begin.
      if (r < 1.18 && Math.abs(x) <= 1.12 && Math.abs(y) <= 1.12) {
        for (const [ox, oy] of haloOffsets) {
          const hx = x + ox, hy = y + oy;
          if (Math.abs(hx) <= 1 && Math.abs(hy) <= 1 && sampleStencil(mask, 240, 240, hx, hy) > 0.5) return 0;
        }
      }
      const deg = Math.atan2(y, x) * (180 / Math.PI);
      const normDeg = deg < 0 ? deg + 360 : deg;
      for (const [ang, hw] of rays) {
        const dAng = Math.abs(normDeg - ang);
        const lim = hw * (0.65 + 0.35 * Math.min(1.6, r));
        if (dAng <= lim + 0.8) {
          const distPx = (lim - dAng) * (Math.PI / 180) * r * rx;
          const val = soft ? soft(distPx) : (distPx >= 0 ? 1 : 0);
          if (val > 0) return val;
        }
      }
      return 0;
    };
  },
  // Heraldic Berlin-style rampant bear on the lower flank with diagonal claw slashes reaching the opposite shoulder, mirrorable.
  bear: hemMotif('bear', BEAR_ART_RLE, { mirrorable: true }),
  // Grand monumental front-perspective architectural staircase on the torso (plain sleeves) with 2x scale responsiveness, mirrorable.
  staircase: fullShirtMotif('staircase', STAIRCASE_ART_RLE, { mirrorable: true, hemOffset: 0.5, w: 360, h: 520, scaleBase: 0.90, scaleSlope: 0.72 }),
  // Christ the Redeemer rising from the hem with radiating light rays and subtle lower hill ribbons.
  redeemer: hemMotif('redeemer', REDEEMER_ART_RLE),
  // Stylized ancient oak tree rising from the hem with wind-blown oak leaves continuing 1:1 proportionally onto sleeves.
  oak: canopyMotif('oak', OAK_ART_RLE),
  // Stylized graduated pine forest rising from the hem with wind-swept pine sprigs continuing 1:1 proportionally onto sleeves.
  pine: canopyMotif('pine', PINE_ART_RLE),
  // Stylized faceted mountain range with sweeping topographic contour lines on shirts; pure topographic contours on shorts.
  mountains: (s, opts) => {
    if (!opts.isShorts) return fullShirtMotif('mountains', MOUNTAINS_ART_RLE, { mirrorable: true, hemOffset: 0.5, w: 240, h: 500, reflectX: true, coverSleeves: true, scaleBase: 0.584, scaleSlope: 0.36 })(s, opts);
    const mask = decodeStencil('mountains', MOUNTAINS_ART_RLE, 240, 500);
    const sign = opts.mirror ? -1 : 1, rx = s.half * (0.65 + 0.50 * opts.width / 100), ry = rx * (280 / 240);
    return (u, v, part, i) => {
      const fu = s.FX && i != null ? s.FX[i] : u, fv = s.FY && i != null ? s.FY[i] : v;
      const sx = reflectCoord(sign * fu / rx);
      const sy = 0.40 + 0.56 * reflectCoord(-1 - fv / ry);
      return sampleStencil(mask, 240, 500, sx, sy);
    };
  },
  // Nautical compass rose and ship's helm anchored permanently in the lower-right corner (tilted 15° clockwise, position stays fixed as size scales), mirrorable.
  ...(() => {
    const angle = 15 * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
    const nauticalMotif = (name, rle) => (s, { width, mirror }) => {
      const mask = decodeStencil(name, rle, 440, 620);
      const sign = mirror ? -1 : 1, rx = s.half * (1.644 + 1.60 * width / 100), ry = rx * (620 / 440);
      const ax = s.half * 0.82, ay = -s.length * 0.14;
      return (u, v, part, i) => {
        const fu = s.FX && i != null ? s.FX[i] : u, fv = s.FY && i != null ? s.FY[i] : v;
        const dx = sign * fu - ax, dy = fv - ay;
        const rdx = dx * cos + dy * sin, rdy = -dx * sin + dy * cos;
        return sampleStencil(mask, 440, 620, rdx / rx + 0.2392, -rdy / ry - 0.6478);
      };
    };
    return { compass: nauticalMotif('compass', COMPASS_ART_RLE), helm: nauticalMotif('helm', HELM_ART_RLE) };
  })(),
  // Seamless irregular railway switch network tiling continuously across torso, sleeves, and shorts via unified FX/FY, mirrorable.
  railway: (s, { width, mirror, isShorts }) => {
    const mask = decodeStencil('railway', RAILWAY_ART_RLE, 240, 320);
    const sign = mirror ? -1 : 1, rx = s.half * (0.50 + 0.44 * width / 100) * (isShorts ? 0.85 : 1), ry = rx * (320 / 240);
    const wrap = t => (((t % 2) + 3) % 2) - 1;
    return (u, v, part, i) => {
      const fu = s.FX && i != null ? s.FX[i] : u, fv = s.FY && i != null ? s.FY[i] : v;
      const sx = wrap(sign * fu / rx);
      const sy = wrap(-1 - fv / ry);
      return sampleStencil(mask, 240, 320, sx, sy);
    };
  },
  // Seamless organic meandering river map flowing continuously across torso and both sleeves via unified FX/FY, mirrorable.
  river: (s, { width, mirror, isShorts }) => {
    const mask = decodeStencil('river', RIVER_ART_RLE, 240, 320);
    const sign = mirror ? -1 : 1, rx = s.half * (1.05 + 0.70 * width / 100) * (isShorts ? 0.85 : 1), ry = rx * (320 / 240);
    return (u, v, part, i) => {
      const fu = s.FX && i != null ? s.FX[i] : u, fv = s.FY && i != null ? s.FY[i] : v;
      const sx = reflectCoord(sign * fu / rx);
      const sy = reflectCoord(-1 - fv / ry);
      return sampleStencil(mask, 240, 320, sx, sy);
    };
  },
  // Seamless bold industrial Warren steel truss & riveted gusset jacquard tiling continuously across torso, sleeves, and shorts.
  steelwork: (s, { width, isShorts }) => {
    const mask = decodeStencil('steelwork', STEELWORK_ART_RLE, 240, 320);
    const rx = s.half * (0.55 + 0.50 * width / 100) * (isShorts ? 0.85 : 1), ry = rx * (320 / 240);
    const wrap = t => (((t % 2) + 3) % 2) - 1;
    return (u, v, part, i) => {
      const fu = s.FX && i != null ? s.FX[i] : u, fv = s.FY && i != null ? s.FY[i] : v;
      return sampleStencil(mask, 240, 320, wrap(fu / rx), wrap(-1 - fv / ry));
    };
  },
  // Clean football-kit-native riverside watermill building and 10-paddle wheel on the lower-right flank with flowing river ribbons across torso and sleeves, mirrorable.
  millwheel: fullShirtMotif('millwheel', MILLWHEEL_ART_RLE, { mirrorable: true, hemOffset: 0.5, w: 360, h: 520, coverSleeves: true, scaleBase: 1.08, scaleSlope: 0.36 }),
  // Symmetrical suspension bridge towers, double catenary cables, vertical suspenders, deck truss, and upper fan stays across torso and sleeves.
  bridge: fullShirtMotif('bridge', BRIDGE_ART_RLE, { hemOffset: 0.5, w: 360, h: 520, coverSleeves: true, scaleBase: 1.08, scaleSlope: 0.36 }),
  // Seamless woven twisted nautical rope and reef-knot jacquard tiling continuously across torso, sleeves, and shorts.
  ropes: (s, { width, isShorts }) => {
    const mask = decodeStencil('ropes', ROPES_ART_RLE, 240, 320);
    const rx = s.half * (0.55 + 0.50 * width / 100) * (isShorts ? 0.85 : 1), ry = rx * (320 / 240);
    const wrap = t => (((t % 2) + 3) % 2) - 1;
    return (u, v, part, i) => {
      const fu = s.FX && i != null ? s.FX[i] : u, fv = s.FY && i != null ? s.FY[i] : v;
      return sampleStencil(mask, 240, 320, wrap(fu / rx), wrap(-1 - fv / ry));
    };
  },
  // All-over staggered diamond-grid fleur-de-lis jacquard across torso and sleeves.
  fleur: (s, { stripes, isShorts }, soft) => {
    const unit = s.half * 2.24 / stripes * (isShorts ? 0.8 : 1), rowHeight = unit * 0.92;
    return (u, v, part) => {
      const w = part ? unit * 0.9 : unit, rh = part ? rowHeight * 0.9 : rowHeight, scale = w * 0.42;
      const row = Math.round(v / rh);
      const shift = ((row % 2 + 2) % 2) * w / 2;
      const x = u - (Math.round((u - shift) / w) * w + shift), y = v - row * rh;
      if (Math.abs(x) > scale * 1.05 || Math.abs(y) > scale * 1.08) return 0;
      return soft(fleurDeLisSdf(x / scale, -y / scale) * scale);
    };
  },
  // All-over staggered diamond-grid nautical anchor jacquard across torso and sleeves.
  anchor: (s, { stripes, isShorts }) => {
    const mask = decodeStencil("anchor", ANCHOR_RLE, 96, 128);
    const unit = s.half * 2.24 / stripes * (isShorts ? 0.8 : 1), rowHeight = unit * 0.92;
    return (u, v, part) => {
      const w = part ? unit * 0.9 : unit, rh = part ? rowHeight * 0.9 : rowHeight;
      const rx = w * 0.30, ry = rh * 0.44;
      const row = Math.round(v / rh);
      const shift = ((row % 2 + 2) % 2) * w / 2;
      const x = u - (Math.round((u - shift) / w) * w + shift), y = v - row * rh;
      if (Math.abs(x) > rx || Math.abs(y) > ry) return 0;
      return sampleStencil(mask, 96, 128, x / rx, -y / ry);
    };
  },
  // Retro '88 shaded geometric tiles mirrored down the centre spine across torso and sleeves.
  tiles: (s, { stripes }) => {
    const unit = s.half * 2.24 / stripes;
    return (u, v, part) => {
      const cw = part ? unit * 0.9 : unit, ch = cw * 0.86;
      const ax = part ? Math.abs(u) + cw * 0.5 : Math.abs(u);
      const col = Math.floor(ax / cw), lx = (ax / cw) - col;
      // Slanted parallelogram rows rise outward from the centre spine, alternating slope per row-band.
      const slope = col % 2 === 0 ? 0.55 : -0.55;
      const sy = v / ch - slope * lx + (col % 2 === 0 ? 0 : 0.55);
      const ly = ((sy % 1) + 1) % 1;
      // Smooth 3D facet gradient inside each parallelogram tile, alternating light direction across columns.
      const grad = col % 2 === 0 ? 0.12 + 0.88 * (0.62 * ly + 0.38 * (1 - lx)) : 0.12 + 0.88 * (0.62 * (1 - ly) + 0.38 * lx);
      return clamp(grad * grad * 1.15);
    };
  },
  // Retro '88 Germany-style shaded chevron prisms: unbroken 45-degree diagonals with stepped horizontal triangle facets and fine woven stipple.
  prism: (s, { stripes }) => {
    const unit = s.half * 2.24 / stripes;
    return (u, v, part) => {
      const cw = part ? unit * 0.9 : unit, ch = cw * 1.04;
      const ax = part ? Math.abs(u) + cw * 0.5 : Math.abs(u);
      const col = Math.floor(ax / cw), lx = (ax / cw) - col;
      // Each column shifts down by 1 unit over a 2-unit period so diagonals continue unbroken across columns while horizontal seams step down.
      const sy = (v / ch - col) * 0.5;
      const ly = (((sy % 1) + 1) % 1) * 2;
      let t;
      if (ly < lx) t = ly / Math.max(lx, 1e-4);
      else if (ly < lx + 1) t = ly - lx;
      else t = (ly - lx - 1) / Math.max(1 - lx, 1e-4);
      const base = Math.pow(clamp(t), 1.55) * 0.86;
      const h = Math.sin(Math.floor(u * 0.9) * 12.9898 + Math.floor(v * 0.9) * 78.233) * 43758.5453;
      const grain = (h - Math.floor(h) - 0.5) * 0.2 * t;
      return clamp(base + grain);
    };
  },
  // Three-colour diamond-interlaced chest chevron (Germany '26 style): 3 stacked V-bands crossing onto the shoulders with two centre primary diamonds.
  chevron3: (s, { width, component = 1 }, soft) => {
    const B = s.length * (0.042 + 0.08 * width / 100), slope = 0.24 * s.length / s.half, y0 = -s.length * 0.72, k = component - 1;
    const dR = (u, v) => (v - y0) - slope * u, dL = (u, v) => (v - y0) + slope * u;
    const armL = beyond(s, 0, dR, 4 * B), armR = beyond(s, 1, dL, 4 * B);
    return (u, v, part, i) => {
      if (part) {
        const val = (part < 0 ? armL : armR)(i % s.w, Math.floor(i / s.w));
        return soft(Math.min(val - k * B, (k + 1) * B - val) * 0.85);
      }
      const r = dR(u, v), l = dL(u, v);
      const left = Math.min(r - k * B, (k + 1) * B - r, k * B - l);
      const right = Math.min(l - k * B, (k + 1) * B - l, k * B - r);
      return soft(Math.max(left, right) * 0.85);
    };
  },
  // Three-colour stepped geometric chevron mosaic across torso and sleeves.
  mosaic: (s, { stripes, component = 1 }, soft) => {
    const unit = s.half * 2.24 / stripes, target = component; // 1 = secondary, 2 = tertiary
    return (u, v, part) => {
      const cw = part ? unit * 0.9 : unit, bh = cw * 1.32;
      const ax = part ? Math.abs(u) + cw * 0.5 : Math.abs(u);
      const col = Math.floor(ax / cw + 0.5);
      const lx = col === 0 ? ax / cw : (ax / cw - (col - 0.5));
      const yCol = v / bh - lx * 0.52 + col * 0.55;
      const band = Math.floor(yCol), ly = yCol - band;
      const idx = ((band % 3) + 3) % 3;
      const nextIdx = (((band + 1) % 3) + 3) % 3;
      const prevIdx = (((band - 1) % 3) + 3) % 3;
      const edgeY = Math.min(ly, 1 - ly) * bh;
      if (idx === target) return soft(edgeY);
      if (ly > 0.5 && nextIdx === target) return soft(-(1 - ly) * bh);
      if (ly < 0.5 && prevIdx === target) return soft(-ly * bh);
      return 0;
    };
  },
  // Classic British argyle: alternating diamonds (secondary) crossed by thin diagonal stitch lines (tertiary).
  argyle: (s, { stripes, component = 1 }, soft) => {
    const unit = s.half * 2.24 / stripes, tall = unit * 1.55;
    return (u, v, part) => {
      const w = part ? unit * 0.9 : unit, x = u / w, y = (v + (part ? 0 : s.length / 2)) / tall;
      const a = x + y + 0.5, b = x - y + 0.5;
      const p = alternate(a, 0.5), q = alternate(b, 0.5), k = w * 0.86 / (1.5 * s.unit);
      const diamond = 0.5 - 2 * clamp(p * k, -0.5, 0.5) * clamp(q * k, -0.5, 0.5);
      // Thin diagonal over-check lines passing cleanly through diamond centres.
      const norm = Math.hypot(1 / w, 1 / tall);
      const dist = Math.min(Math.abs(a - Math.round(a)), Math.abs(b - Math.round(b))) / norm;
      const stitch = soft(Math.max(s.unit * 1.15, w * 0.036) - dist);
      return component === 1 ? diamond * (1 - stitch) : stitch;
    };
  },
  // Running-bond brickwork mortar pattern across torso and sleeves.
  bricks: (s, { stripes }, soft) => {
    const unit = s.half * 2.24 / stripes, rowHeight = unit * 0.48;
    return (u, v, part) => {
      const w = part ? unit * 0.9 : unit, rh = part ? rowHeight * 0.9 : rowHeight;
      const mortar = Math.max(s.unit * 1.15, w * 0.042);
      const row = Math.floor(v / rh);
      const shift = ((row % 2 + 2) % 2) * w * 0.5;
      const fy = v - row * rh;
      const fx = (((u - shift) % w) + w) % w;
      const distY = Math.min(fy, rh - fy);
      const distX = Math.min(fx, w - fx);
      return soft(mortar - Math.min(distX, distY));
    };
  },
  // Geometric sunburst rays radiating from the club crest across the torso; sleeves stay plain.
  sunburst: (s, { stripes, width, mirror }, soft) => {
    const sign = mirror ? -1 : 1, cx = sign * s.half * 0.52, cy = -s.length * 0.74;
    const rays = Math.max(5, stripes * 2), share = width / 100;
    return (u, v, part) => {
      if (part) return 0;
      const dx = u - cx, dy = v - cy, r = Math.hypot(dx, dy);
      if (r < s.unit * 2) return 0;
      const angle = Math.atan2(dy, dx) / Math.PI * rays;
      return soft(alternate(angle, share) * Math.min(r * Math.PI / rays, s.half * 0.25));
    };
  },
  // Two-colour split rays radiating symmetrically from the collar across the torso (Argentina-style); sleeves stay plain.
  collarRays: (s, { stripes, width, component = 1 }, soft) => {
    const cy = -s.length * 1.12, rays = Math.max(5, stripes * 2), share = width / 100;
    return (u, v, part) => {
      if (part) return 0;
      const dy = v - cy, r = Math.hypot(u, dy);
      if (r < s.unit * 2) return 0;
      // Angle centred on straight down (+y -> 0), symmetric left/right of centre.
      const pos = Math.atan2(u, dy) / Math.PI * rays + 0.5;
      const x = ((pos % 2 + 3) % 2) - 1;
      const lo = component === 1 ? -share : 0, hi = component === 1 ? 0 : share;
      return soft(Math.min(x - lo, hi - x) * Math.min(r * Math.PI / rays, s.half * 0.28));
    };
  },
  // The vertical stripe is centred on the club crest.
  crestBand: (s, { width }, soft) => (u, v, part) => part ? 0 : soft(s.half * width / 100 - Math.abs(u - s.half * 0.52)),
  crestChecks: (s, { width, hem }, soft) => {
    const desired = s.half * width / 100, center = s.half * 0.52;
    // Fit a whole number of squares between the visible hem and shoulder above the crest.
    let top = -s.length;
    if (s.U && s.V && s.round && s.part) {
      let found = Infinity;
      for (let i = 0; i < s.U.length; i++) {
        if (!s.part[i] && s.round[i] > 0 && Math.abs(s.U[i] - center) < desired * 0.15) found = Math.min(found, s.V[i]);
      }
      if (Number.isFinite(found)) top = found;
    }
    const bottom = -(hem ? s.hemBand ?? 0 : 0), height = Math.max(s.unit, bottom - top);
    const count = Math.max(1, Math.round(height / desired)), size = height / count;
    return (u, v, part) => {
      if (part) return 0;
      const x = u - center, row = Math.min(count - 1, Math.max(0, Math.floor((bottom - v) / size))), side = x >= 0 ? 1 : 0;
      return soft(size - Math.abs(x)) * ((row + side) % 2 === 0 ? 1 : 0);
    };
  },
  halves: (s, { reverseSleeves }, soft) => (u, v, part) => part ? (part > 0 ? +!reverseSleeves : +!!reverseSleeves) : soft(u),
  quarters: (s, { reverseSleeves }, soft) => (u, v, part) => {
    if (part) return part < 0 ? +!reverseSleeves : +!!reverseSleeves;
    const right = soft(u), low = soft(v + s.length * 0.47);
    return right * low + (1 - right) * (1 - low);
  },
  sash: (s, { width, mirror }, soft) => {
    // Straight from the shoulder to the opposite hip, through the middle of the chest.
    const line = slant(s, 2.35, mirror), reach = s.half * width / 200;
    return (u, v, part, i) => soft(reach - Math.abs(line(i)));
  },
  // Two adjacent colours split the same shoulder-to-hip sash lengthwise.
  sash2: (s, { width, mirror, component = 1 }, soft) => {
    const line = slant(s, 2.35, mirror), reach = s.half * width / 200;
    return (u, v, part, i) => {
      const d = line(i), edge = soft(reach - Math.abs(d));
      return edge * soft(component === 1 ? -d : d);
    };
  },
  // Five fine parallel lines make up the sash, with the shirt visible between them.
  sashLines: (s, { width, mirror }, soft) => {
    const line = slant(s, 2.35, mirror), reach = s.half * width / 200, step = reach / 2;
    const thickness = Math.min(step * 0.18, Math.max(s.unit * 1.15, reach * 0.06));
    return (u, v, part, i) => {
      const d = line(i), k = Math.round(d / step);
      return Math.abs(k) > 2 ? 0 : soft(thickness - Math.abs(d - k * step));
    };
  },
  fanSash: (s, { width, mirror, component = 1 }, soft) => {
    return (u, v, part, i) => {
      const t = clamp((s.FY[i] + s.length) / s.length);
      const center = s.half * (1.20 - 2.40 * t + 0.10 * Math.sin(Math.PI * t));
      const reach = s.half * width / 100 * (1.0 - 0.35 * t), x = (mirror ? -s.FX[i] : s.FX[i]) - center;
      const lo = component === 1 ? -reach : 0, hi = component === 1 ? 0 : reach;
      const step = Math.max(s.unit * 3, reach / 4), phase = x / step + 0.11 * Math.sin(t * Math.PI * 3 + x / step * 0.7), stripe = ((phase % 1) + 1) % 1;
      return soft(Math.min(x - lo, hi - x)) * soft((0.82 - stripe) * s.unit);
    };
  },
  cross2: (s, { width, component = 1 }, soft) => {
    const reach = s.half * width / 100 * 0.62;
    return (u, v, part) => {
      if (part) return 0;
      const y = v + s.length * 0.56;
      const shape = soft(Math.max(reach - Math.abs(u), reach - Math.abs(y)));
      const a = soft(u) - 0.5, b = soft(y) - 0.5, opposite = 0.5 - 2 * a * b;
      return shape * (component === 1 ? opposite : 1 - opposite);
    };
  },
  central: (s, { width }, soft) => (u, v, part) => part ? 0 : soft(s.half * 1.12 * width / 100 - Math.abs(u)),
  band: (s, { width }, soft) => {
    const middle = -s.length * 0.62, reach = s.length * width / 400, row = rows(s);
    // When little cloth would be left above the cuff, the band runs down to it.
    const full = [-1, 1].map(part => row.cuff(part) - middle - reach < sliver(s));
    return (u, v, part) => { const d = row(v, part) - middle; return soft(reach - (part && full[part < 0 ? 0 : 1] ? -d : Math.abs(d))); };
  },
  doubleBand: (s, { width }, soft) => {
    const row = rows(s), half = s.length * width * 0.0014, middle = -s.length * 0.56;
    return (u, v, part) => soft(half - Math.abs(row(v, part) - middle));
  },
  diagonal: (s, { stripes, width, mirror }, soft) => {
    const line = slant(s, 1.72, mirror), unit = s.half * 2 / stripes * 0.92, share = width / 100;
    const offset = stripes % 2 ? 0 : 1 - share;
    return (u, v, part, i) => soft(alternate(line(i) / unit + offset, share) * unit);
  },
  checks: (s, { stripes, hem }, soft) => {
    const unit = s.half * 2.24 / stripes, row = rows(s), edge = 1.5 * s.unit;
    // Align whole rows with the visible hem and shoulder above the crest.
    let top = -s.length;
    if (s.U && s.V && s.round && s.part && s.U.length) {
      let found = Infinity;
      for (let i = 0; i < s.U.length; i++) if (!s.part[i] && s.round[i] > 0 && Math.abs(Math.abs(s.U[i]) - s.half * 0.52) < unit * 0.15) found = Math.min(found, s.V[i]);
      if (Number.isFinite(found)) top = found;
    }
    const bottom = -(hem ? s.hemBand ?? 0 : 0), height = Math.max(s.unit, bottom - top), count = Math.max(3, Math.round(height / unit)), tall = height / count;
    const level = v => (v - bottom) / tall + 0.5;
    const cuffs = [-1, 1].map(part => lastBand(level(row.cuff(part)), 0.5, tall, sliver(s, tall)));
    // Continue the torso's columns over each seam rather than restarting them on the arms.
    const arm = s.sleeves.length ? [0, 1].map(side => beyond(s, side, u => u, Infinity)) : [];
    return (u, v, part, i) => {
      const column = part ? arm[part < 0 ? 0 : 1](i % s.w, Math.floor(i / s.w)) : u;
      const p = clamp(alternate(column / unit + (stripes % 2 ? 1 : 0.5), 0.5) * unit / edge, -0.5, 0.5);
      const q = clamp(alternate(part ? Math.min(level(row(v, part)), cuffs[part < 0 ? 0 : 1]) : clamp(level(v), 0.5 - count + 1e-6, 0.5 - 1e-6), 0.5) * tall / edge, -0.5, 0.5);
      return 0.5 - 2 * p * q;
    };
  },
  diamonds: (s, { stripes }, soft) => {
    const unit = s.half * 2.24 / stripes, tall = unit * 1.7;
    return (u, v, part) => {
      const w = part ? unit * 0.9 : unit, x = u / w, y = (v + (part ? 0 : s.length / 2)) / tall, p = alternate(x + y + 0.5, 0.5), q = alternate(x - y + 0.5, 0.5), k = w * 0.86 / (1.5 * s.unit);
      return 0.5 - 2 * clamp(p * k, -0.5, 0.5) * clamp(q * k, -0.5, 0.5);
    };
  },
  diagonalDiamonds: (s, { stripes, mirror }) => {
    const unit = s.half * 2.24 / stripes, tall = unit * 1.7, sign = mirror ? 1 : -1, c = Math.SQRT1_2;
    return (u, v, part) => {
      const w = part ? unit * 0.9 : unit, su = sign * u;
      const ru = (su + v) * c, rv = (-su + v) * c;
      const x = ru / w, y = (rv + (part ? 0 : s.length / 2)) / tall, p = alternate(x + y + 0.5, 0.5), q = alternate(x - y + 0.5, 0.5), k = w * 0.86 / (1.5 * s.unit);
      return 0.5 - 2 * clamp(p * k, -0.5, 0.5) * clamp(q * k, -0.5, 0.5);
    };
  },
  cross: (s, { width }, soft) => { const reach = s.half * width / 100 * 0.62; return (u, v, part) => part ? 0 : soft(Math.max(reach - Math.abs(u), reach - Math.abs(v + s.length * 0.56))); },
  yoke: (s, { width }, soft) => { const line = -s.length * (0.93 - width * 0.004); return (u, v, part) => part ? 1 : soft(line - v); },
  sides: (s, { width }, soft) => {
    const cut = s.half * (1.007 - width / 100 * 0.533);
    // Narrow at the waist, like a tailored panel, and gone at the armpit.
    const high = s.pit - s.hemY;
    return (u, v, part) => part ? 0 : soft(Math.min(Math.abs(u) - cut - (s.half * 1.2 - cut) * clamp(v / high) ** 3, v - high));
  },
  twin: (s, { width }, soft) => { const reach = s.half * width / 100 * 0.24, at = s.half * 0.3; return (u, v, part) => part ? 0 : soft(reach - Math.abs(Math.abs(u) - Math.max(at, reach * 1.45))); },
  graded: (s, { stripes }, soft) => {
    const n = stripes, unit = s.length * 0.8 / n;
    return (u, v, part) => { if (part) return 0; const x = -v / unit, k = Math.floor(x), share = 0.92 - 0.78 * (k + 0.5) / n; return k >= n ? 0 : k < 0 ? 1 : soft((share / 2 - Math.abs(x - k - 0.5)) * unit); };
  },
  chevron: (s, { width }, soft) => {
    const reach = s.length * width * 0.0016, off = (u, v) => v + s.length * (0.8 - 0.26 * (1 - Math.abs(u) / s.half));
    // Sleeves stay plain, but the arms of the V run on in a straight line over the seam until they leave the shoulder.
    const arm = [0, 1].map(side => beyond(s, side, off, reach * 1.5));
    return (u, v, part, i) => soft((reach - Math.abs(part ? arm[part < 0 ? 0 : 1](i % s.w, Math.floor(i / s.w)) : off(u, v))) * 0.8);
  }
});

// The shorts as a small garment of their own, so they take the patterns of the shirt: u runs around the hips between the two
// lines of the outline, v from the waist (-length) to the lowest cloth in sight (0).
function shortsSurface({ w, h, hem, surface: s }, pants, edges, seam) {
  const [l, r] = edges.map((edge, k) => edge ?? (() => w / 2 + (k ? 1 : -1) * s.half * 1.2)), length = s.half * 1.2, low = s.hemY + length / 2;
  // The waist hangs in one smooth curve, a little flatter further down.
  const at = x => (x - w / 2) / (w / 4), points = []; for (let x = Math.ceil(l(s.hemY)) + 8; x < r(s.hemY) - 8; x++) points.push([at(x), hem[x]]);
  const waist = polynomial(points, 2), middle = waist(0);
  const half = (r(low) - l(low)) / 2 / 1.12, U = new Float32Array(w * h), V = new Float32Array(w * h);
  const hemBand = HEM_DEPTH * s.unit;
  let maxDepth = 0;
  for (const i of pants) {
    const x = i % w, y = (i - x) / w, a = l(y), b = r(y);
    U[i] = Math.asin(clamp((2 * x - a - b) / (b - a), -1, 1) * 0.8) / Math.asin(0.8) * half * 1.12;
    V[i] = y - middle - (waist(at(x)) - middle) * (1 - 0.6 * clamp((y - middle) / length)) - length;
    if (seam && seam[i] > -500) maxDepth = Math.max(maxDepth, -(seam[i] - hemBand));
  }
  const shortsSpan = maxDepth > length * 0.5 ? maxDepth : length;
  return { w, half, length, shortsSpan, lean: l(1) - l(0), oppositeLean: r(1) - r(0), unit: s.unit, hemBand, seam, U, V, FX: U, FY: V, sleeves: [], part: new Int8Array(w * h), round: [], pit: 0, hemY: 0 };
}

// Mean over a small window, with the border repeated outwards.
function windowMean(a, w, h, rx, ry) {
  const pass = (from, lines, step, size, next, r) => {
    const out = new Float32Array(from.length);
    for (let l = 0; l < lines; l++) {
      const at = k => from[l * next + clamp(k, 0, size - 1) * step]; let sum = 0;
      for (let k = -r; k <= r; k++) sum += at(k);
      for (let k = 0; k < size; k++) { out[l * next + k * step] = sum / (2 * r + 1); sum += at(k + r + 1) - at(k - r); }
    }
    return out;
  };
  if (rx) a = pass(a, h, 1, w, w, rx);
  return ry ? pass(a, w, w, h, 1, ry) : a;
}

// How much each point of the shorts looks like the stitching of a hem: a dark groove with a bright ridge right above it,
// measured against the usual contrast of the cloth around. NaN where there is not enough cloth to tell.
function stitchLikeness(light, mask, w, h, z) {
  const n = w * h, step = Math.max(1, Math.round(3 * z)), r = Math.max(1, Math.round(2 * z)), wide = Math.round(14 * z);
  const cover = windowMean(mask, w, h, r, 0), tall = windowMean(cover, w, h, 0, step);
  const q = windowMean(light.map((v, i) => mask[i] ? Math.log(v + 18) : 0), w, h, r, 0).map((v, i) => v / Math.max(cover[i], 0.2));
  const seen = new Float32Array(n), raw = new Float32Array(n), all = [];
  for (let y = 2 * step; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, last = y >= h - step; if ((last ? cover : tall)[i] <= 0.9) continue;
    const ridge = q[i - step * w] - (q[i] + q[i - 2 * step * w]) / 2;
    raw[i] = ridge + (last ? ridge * 0.7 : (q[i - step * w] + q[i + step * w]) / 2 - q[i]); seen[i] = 1; all.push(Math.abs(raw[i]));
  }
  if (!all.length) return raw.fill(NaN);
  const usual = percentile(all, 0.5), near = windowMean(raw.map(v => Math.min(Math.abs(v), 0.12)), w, h, wide, wide), share = windowMean(seen, w, h, wide, wide);
  return raw.map((v, i) => seen[i] ? clamp(v / (near[i] / Math.max(share[i], 0.05) * 0.7 + usual * 0.5 + 0.003), -1.5, 2) : NaN);
}

// Distance in pixels below the seam of the shorts' hem (negative above it), leg by leg. The hem has the same depth on every
// photo and hangs in the same soft curve, so that curve is laid where the end of the cloth and the stitching above it agree
// best. Most photos end around the hem: then its outer corners count most, and where even those are faint only their height
// is looked for, close to the edge of the picture.
function shortsHem({ w, h, shorts, shortsLight }, pants) {
  const below = new Float32Array(w * h).fill(-1e3), low = new Int32Array(w).fill(-1), z = w / 768, reach = Math.round(w * 0.12);
  for (const i of pants) if (shorts[i] > 0.5) low[i % w] = Math.max(low[i % w], Math.floor(i / w));
  const end = Math.max(...low) + 1, tall = Math.min(end, Math.round(204 * z)), top = end - tall;
  if (end < 1) return below;
  // The legs part at the column where the cloth ends highest.
  let gap = (w >> 1) - reach; for (let x = gap; x <= (w >> 1) + reach; x++) if (low[x] < low[gap]) gap = x;
  const like = stitchLikeness(shortsLight.slice(top * w, end * w), Float32Array.from(shorts.subarray(top * w, end * w), v => v > 0.5 ? 1 : 0), w, tall, z);
  const root = Math.sqrt(z), legs = [-1, 1].map(out => {
    const xs = []; for (let x = out < 0 ? gap - 1 : gap; x >= 0 && x < w; x += out) if (low[x] >= 0) xs.push(x);
    const lowest = Math.max(...xs.map(x => low[x])), ends = xs.filter(x => low[x] > lowest - 45 * z), inner = ends[0], width = Math.abs(ends.at(-1) - inner);
    return { out, inner, width, xs, cut: xs.filter(x => low[x] === h - 1).length / xs.length };
  });
  if (legs.some(l => !(l.width > w * 0.1))) return below;
  // Height of the end of the cloth below its outer corner; t runs from the inner side of the leg (0) to the outer one (1).
  const shape = (leg, bend, rise) => t => leg.width * (bend * t * t + (rise - bend) * t - rise);
  // The seam runs above it at the depth of the hem, measured across the band and not straight down.
  const depth = (bend, rise) => t => HEM_DEPTH * z * Math.hypot(1, 2 * bend * t + rise - bend);
  // Score of one shape at every height in `ends` (row of the outer corner, counted in the lower part of the picture).
  const scores = (leg, bend, rise, ends, from, to, rate) => {
    const drop = shape(leg, bend, rise), deep = depth(bend, rise), points = [];
    for (const x of leg.xs) { const t = Math.abs(x - leg.inner) / leg.width; if (t > from && t < to) points.push([x, t, drop(t), deep(t), low[x] - top, low[x] === h - 1]); }
    return ends.map(e => {
      let sum = 0, n = 0, outer = 0, m = 0, off = 0, seen = 0;
      for (const [x, t, d, deep, last, cut] of points) {
        // How far the cloth ends from the curve; cloth cut by the picture may go on below it.
        const miss = cut ? Math.max(0, last - e - d) : t < 0.93 ? last - e - d : 0;
        off += Math.min((miss / (2 * z)) ** 2, 9); seen++;
        const y = Math.round(e + d - deep); if (y < 0 || y >= tall) continue; const v = like[y * w + x]; if (v !== v) continue; sum += v; n++; if (t > 0.7) { outer += v; m++; }
      }
      return rate({ sum, n, outer, m, e }) - 0.5 * off / Math.sqrt(seen + 15 * z) / root;
    });
  };
  const span = (from, to, step) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, k) => from + k * step);
  // Both legs together: their hems hang at about the same height.
  const pair = (rows, ends, slack, cost) => { let best = [-Infinity]; ends.forEach((a, i) => ends.forEach((b, j) => { const v = rows[0][i] + rows[1][j] - Math.max(0, Math.abs(a - b) - slack) * cost / z; if (v > best[0]) best = [v, a, b]; })); return best; };
  const whole = (leg, bend, rise, ends) => scores(leg, bend, rise, ends, 0.02, 0.985, s => (s.m < 12 * z ? -9 : (s.sum / Math.sqrt(s.n + 15 * z) * 0.5 + 1.5 * s.outer / Math.sqrt(s.m + 8 * z)) / root)
    - Math.abs(bend + 0.4) * 5 - Math.abs(rise + 0.02) * 6);
  const heights = span(Math.max(0, tall - 59 * z), tall + 11 * z, 1); let best = [-Infinity];
  for (const bend of span(-0.52, -0.28, 0.04)) for (const rise of span(-0.12, 0.03, 0.03)) {
    const found = pair(legs.map(l => whole(l, bend, rise, heights)), heights, 3 * z, 0.4); if (found[0] > best[0]) best = [...found, bend, rise];
  }
  // Then each leg on its own; the less of its end is in the picture, the closer it stays to the shape they share.
  let seams = legs.map((leg, k) => {
    let own = [-Infinity];
    for (const bend of span(best[3] - 0.09, best[3] + 0.09, 0.03)) for (const rise of span(best[4] - 0.06, best[4] + 0.06, 0.02)) {
      const near = span(best[k + 1] - 5 * z, best[k + 1] + 5 * z, 1); const apart = 30 * leg.cut * (Math.abs(bend - best[3]) + Math.abs(rise - best[4]));
      whole(leg, bend, rise, near).forEach((v, i) => { if (v - apart > own[0]) own = [v - apart, near[i], bend, rise]; });
    }
    return own;
  });
  if (seams[0][0] + seams[1][0] < FAINT && legs.every(l => l.cut > 0.7) && legs.some(l => l.cut > 0.85)) {
    const near = span(tall - 9 * z, tall + 12 * z, 1), corner = leg => scores(leg, -0.4, -0.02, near, 0.6, 0.965, s => s.sum / Math.sqrt(s.n + 10 * z) / root - ((tall - s.e + 2 * z) / (9 * z)) ** 2);
    seams = pair(legs.map(corner), near, 0, 0.3).slice(1).map(e => [0, e, -0.4, -0.02]);
  }
  // Where the end of the cloth is in sight the seam keeps its depth from it; one smooth line joins that with the rest of the
  // curve, so nothing shows where the picture begins to cut the cloth.
  const lines = legs.map((leg, k) => {
    const [, e, bend, rise] = seams[k], drop = shape(leg, bend, rise), deep = depth(bend, rise), points = [];
    leg.xs.forEach((x, j) => {
      const t = Math.abs(x - leg.inner) / leg.width, end = e + drop(t), miss = low[x] - top - end;
      if (t > 1) return;
      if (t > 0.06 && t < 0.92 && low[x] < h - 1 && Math.abs(miss) < 5 * z) points.push([t, end + miss - deep(t)]);
      else if (j % 4 === 0) points.push([t, end - deep(t)]);
    });
    return polynomial(points, 4);
  });
  // Gently guide the stitching toward the visible lower edge, ignoring large outliers.
  const residual = new Float32Array(w), valid = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const k = x < gap ? 0 : 1, leg = legs[k], t = (x - leg.inner) * leg.out / leg.width;
    if (t <= 0.06 || t >= 0.94 || low[x] < 0 || low[x] >= h - 2) continue;
    const [, , bend, rise] = seams[k], delta = low[x] - top - depth(bend, rise)(t) - lines[k](t);
    if (Math.abs(delta) <= 8 * z) { residual[x] = delta; valid[x] = 1; }
  }
  const radius = Math.max(2, Math.round(w * 0.018)), mean = blur(residual, w, 1, radius, 2), weight = blur(valid, w, 1, radius, 2);
  for (const i of pants) {
    const x = i % w, k = x < gap ? 0 : 1, leg = legs[k], t = clamp((x - leg.inner) * leg.out / leg.width, 0, 1);
    const correction = weight[x] > 0.2 ? clamp(mean[x] / weight[x], -2 * z, 2 * z) * 0.5 : 0;
    below[i] = (i - x) / w - top - lines[k](t) - correction;
  }
  return below;
}
// Below this score the stitching is too faint, or too little of it is in the picture, to tell the shape of the hem.
const FAINT = 26;
// Depth of the hem in a portrait 768 pixels wide: the usual distance between the stitching and the end of the cloth.
const HEM_DEPTH = 14;

// The stripes down the sides of the shorts: d is the distance in pixels from the outer edge, fall goes from 0 at the waist
// to 1 at the bottom, size is the width the user picked in per cent. Returns how far inside a stripe the pixel is.
const rail = (count, w, size) => { const line = w * (0.0035 + 0.018 * size / 100), pitch = line * 1.8; return d => { d = Math.max(d, line / 2); return line / 2 - Math.abs(d - line / 2 - pitch * clamp(Math.floor(d / pitch + 0.22), 0, count - 1)); }; };
export const sideStyles = Object.freeze({
  single: (w, size) => { const line = w * 0.022 * (size / 25); return d => line - d; },
  double: (w, size) => rail(2, w, size),
  triple: (w, size) => rail(3, w, size),
  wedge: (w, size) => { const line = w * (0.012 + 0.09 * size / 100); return (d, fall) => line * (0.15 + 0.85 * clamp(fall)) - d; }
});

// Everything that depends only on the photo is worked out once, so a colour change is immediate.
const ready = new WeakMap();
function prepare(photo) {
  if (ready.has(photo)) return ready.get(photo);
  const { w, h, surface: s } = photo, n = w * h, cloth = [], pants = [];
  for (let i = 0; i < n; i++) { if (photo.shirt[i]) cloth.push(i); if (photo.shorts[i]) pants.push(i); }
  const middle = percentile(Array.from(photo.shortsLight).filter((_, i) => photo.core2[i]), 0.5);
  const body = new Float32Array(n), relief = new Float32Array(n), legs = new Float32Array(n), side = new Float32Array(n).fill(1e3), sideBend = new Float32Array(n);
  for (const i of cloth) {
    body[i] = (s.base[i] / s.white) ** 1.2 * (0.74 + 0.26 * s.round[i]);
    relief[i] = s.fold[i] + s.grain[i] * 0.75;
  }
  for (const i of pants) legs[i] = Math.log(clamp((photo.shortsLight[i] + 18) / (middle + 18), 0.35, 1.7));
  // Fit the clear outline only; hands do not determine the path of the side bands.
  const clear = i => photo.data[i * 4 + 3] < 128, outline = [[], []];
  for (let y = 0; y < h; y++) {
    let l = 0, r = w - 1; const row = y * w;
    while (l < w && !(photo.shorts[row + l] > 0.5)) l++;
    while (r > l && !(photo.shorts[row + r] > 0.5)) r--;
    if (l >= r) continue;
    if (l < 4 || clear(row + l - 4)) outline[0].push([y, l]);
    if (r > w - 5 || clear(row + r + 4)) outline[1].push([y, r]);
  }
  const edges = outline.map((points, k) => {
    if (points.length < 4) return null;
    const out = k ? 1 : -1, start = points[0], widest = points.reduce((a, b) => (b[1] - a[1]) * out > 0 ? b : a);
    const slope = widest[0] - start[0] > h * 0.03 ? (widest[1] - start[1]) / (widest[0] - start[0]) : 0;
    const edge = y => widest[1] + slope * (y - widest[0]);
    // The outline can jump to the inner leg where the hem curves upward.
    const reliable = points.filter(([y, x]) => Math.abs(x - edge(y)) < w * 0.03);
    const upper = reliable.filter(([y]) => y <= widest[0]);
    const fitPoints = upper.length >= 4 && upper.at(-1)[0] - upper[0][0] > h * 0.06 ? upper : reliable.length >= 4 ? reliable : points;
    const y0 = fitPoints[0][0], y1 = fitPoints[fitPoints.length - 1][0], span = Math.max(y1 - y0, 1);
    const curve = polynomial(fitPoints.map(([y, x]) => [(y - y0) / span, x]), 2);
    const guided = y => {
      const at = clamp(y, y0, y1), t = (at - y0) / span;
      // Continue along the fitted tangent when the hand hides the remaining outline.
      const tangent = clamp((curve(t + 0.001) - curve(t - 0.001)) / (0.002 * span), slope - 0.5, slope + 0.5);
      return curve(t) + tangent * (y - at);
    };
    const limit = w * 0.015, bendByRow = Float32Array.from({ length: h }, (_, y) => limit * Math.tanh(Math.min((guided(y) - edge(y)) * out, 0) / limit));
    for (const i of pants) { const x = i % w, y = (i - x) / w, d = (edge(y) - x) * out; if (d < side[i]) { side[i] = d; sideBend[i] = bendByRow[y]; } }
    return edge;
  });
  const seam = shortsHem(photo, pants);
  const result = { cloth: Int32Array.from(cloth), pants: Int32Array.from(pants), body, relief, legs, side, sideBend, seam, hips: shortsSurface(photo, pants, edges, seam), paint: new Float32Array(n * 3) };
  ready.set(photo, result);
  return result;
}

// Garment coordinates around a badge, without the average slant of the cloth under it. The badge stays square
// to the cloth it sits on: to the body on the chest, to the arm on a sleeve.
function upright(s, cloth, part, u0, v0, size, tall) {
  const { ax, ay } = part ? s.sleeves[part < 0 ? 0 : 1] : { ax: 0, ay: 1 };
  const across = i => { const x = i % s.w; return ay * x - ax * (i - x) / s.w; }, along = i => { const x = i % s.w; return ax * x + ay * (i - x) / s.w; };
  const under = cloth.filter(i => s.part[i] === part && s.U[i] >= u0 && s.U[i] <= u0 + size && s.V[i] >= v0 && s.V[i] <= v0 + tall), n = under.length || 1;
  let mx = 0, my = 0; for (const i of under) { mx += across(i) / n; my += along(i) / n; }
  let xx = 0, xy = 0, yy = 0, ux = 0, uy = 0, vx = 0, vy = 0;
  for (const i of under) {
    const x = across(i) - mx, y = along(i) - my;
    xx += x * x; xy += x * y; yy += y * y; ux += s.U[i] * x; uy += s.U[i] * y; vx += s.V[i] * x; vy += s.V[i] * y;
  }
  const det = xx * yy - xy * xy || 1, lean = (uy * xx - ux * xy) / det, slope = (vx * yy - vy * xy) / det;
  return i => ({ u: s.U[i] - lean * (along(i) - my), v: s.V[i] - slope * (across(i) - mx) });
}
// The outer side of a sleeve, for a patch sewn where the arm turns away from the camera: u is the length of cloth from
// the visible edge inwards (below 0 it is already behind the arm), v runs along that edge, so the patch lines up with it.
function outerSide(s, cloth, part, u0, v0, size, tall) {
  const k = s.sleeves[part < 0 ? 0 : 1], { ax, ay } = k, out = i => part * (ay * (i % s.w - k.cx) - ax * ((i - i % s.w) / s.w - k.cy));
  const rim = new Map();
  for (const i of cloth) if (s.part[i] === part && s.V[i] >= v0 && s.V[i] <= v0 + tall) { const row = Math.round(s.V[i]), d = out(i); if (!(rim.get(row) >= d)) rim.set(row, d); }
  const n = rim.size || 1, middle = v0 + tall / 2;
  let mean = 0, up = 0, square = 0; for (const [v, d] of rim) { mean += d / n; up += (v - middle) * d; square += (v - middle) ** 2; }
  const lean = up / (square || 1), unit = Math.hypot(1, lean), r = k.half * 0.55; // the cloth rounds the arm tighter than the sleeve is wide
  return i => {
    const v = s.V[i] - middle, d = Math.max(0, (mean + lean * v - out(i)) / unit);
    return { u: (d < r ? r * Math.acos(1 - d / r) : r * Math.PI / 2 + d - r) * -part, v: middle + (v + lean * (out(i) - mean)) / unit };
  };
}
// Square to the right leg of the shorts, which opens outwards: turned by as much as its outer side leans.
function alongLeg(s, cloth, part, u0, v0, size, tall, lean = s.lean) {
  const flat = upright(s, cloth, part, u0, v0, size, tall), u = u0 + size / 2, v = v0 + tall / 2, unit = Math.hypot(1, lean);
  return i => { const at = flat(i), x = at.u - u, y = at.v - v; return { u: u + (x - lean * y) / unit, v: v + (y + lean * x) / unit }; };
}
const alongOppositeLeg = (s, cloth, part, u0, v0, size, tall) => alongLeg(s, cloth, part, u0, v0, size, tall, s.oppositeLean);
// Prints an image (RGBA) on one part of the shirt, centred on (u, v), keeping only the curve and the folds.
function badge(s, cloth, lay, part, art, u, v, size, wrap = upright) {
  const tall = size * art.height / art.width, u0 = u - size / 2, v0 = v - tall / 2, level = wrap(s, cloth, part, u0, v0, size, tall);
  for (const i of cloth) {
    if (s.part[i] !== part) continue;
    const at = level(i), x = (at.u - u0) / size * art.width - 0.5, y = (at.v - v0) / tall * art.height - 0.5;
    if (x < -1 || y < -1 || x > art.width || y > art.height) continue;
    const fx = Math.floor(x), fy = Math.floor(y), sum = [0, 0, 0, 0];
    for (let q = 0; q < 4; q++) {
      const px = fx + (q & 1), py = fy + (q >> 1); if (px < 0 || py < 0 || px >= art.width || py >= art.height) continue;
      const k = (py * art.width + px) * 4, share = (q & 1 ? x - fx : 1 - x + fx) * (q >> 1 ? y - fy : 1 - y + fy) * art.data[k + 3] / 255;
      sum[3] += share; for (let c = 0; c < 3; c++) sum[c] += art.data[k + c] * share;
    }
    if (sum[3] > 0) lay(i, sum.slice(0, 3).map(value => value / sum[3]), sum[3]);
  }
}
// How opaque each colour is, in per cent: the shirt, solid sleeves and shorts lie on white cloth, the rest on what is below.
// The collar, the cuffs and the two hems are always solid.
export const opaque = Object.freeze({ primary: 100, secondary: 100, tertiary: 100, quaternary: 100, sleeves: 100, shorts: 100, shortsSecondary: 100, shortsSide: 100 });
export const defaults = Object.freeze({ pattern: 'solid', mirror: false, stripes: 5, width: 50, sleeves: 'pattern', collar: null, cuffs: null, hem: null, shorts: null, shortsPattern: 'solid', shortsMirror: false, shortsSecondary: null, shortsStripes: 5, shortsWidth: 50, shortsSide: null, shortsSideStyle: 'single', shortsSideWidth: 25, shortsHem: null, crest: null, patch: null, sponsor: null, sponsorPatch: null });
// kit.crest is an image { data, width, height } (RGBA) printed on the wearer's left chest and, smaller, on the right leg of the shorts;
// kit.patch is the competition badge, the same kind of image, on the wearer's right sleeve.
export function renderKit(photo, kit) {
  if (!photo.ok) throw Error('Unsupported portrait: ' + photo.problems.join(', '));
  kit = { ...defaults, secondary: kit.primary, ...kit };
  const below = { stripes: kit.shortsStripes, width: kit.shortsWidth, mirror: Boolean(kit.shortsMirror), hem: Boolean(kit.shortsHem), isShorts: true };
  if (![kit.pattern, kit.shortsPattern].every(name => Object.hasOwn(patterns, name))) throw Error('Unknown pattern');
  if (!Object.hasOwn(sideStyles, kit.shortsSideStyle)) throw Error('Unknown side stripes');
  if (!(kit.shortsSideWidth >= 5 && kit.shortsSideWidth <= 95)) throw Error('Invalid side stripes size');
  if (![kit, below].every(({ stripes, width }) => Number.isInteger(stripes) && stripes >= 3 && stripes <= 21 && width >= 5 && width <= 95)) throw Error('Invalid pattern size');
  const strength = { ...opaque, ...kit.opacity };
  if (!Object.values(strength).every(v => v >= 0 && v <= 100)) throw Error('Invalid opacity');
  const optional = value => value && parse(value), white = [255, 255, 255];
  const tint = (value, role, below) => value && parse(value).map((v, c) => below[c] + (v - below[c]) * strength[role] / 100);
  const one = tint(kit.primary, 'primary', white), two = tint(kit.secondary, 'secondary', one), three = tint(kit.tertiary ?? kit.secondary, 'tertiary', one), four = tint(kit.quaternary ?? kit.secondary, 'quaternary', one);
  const arms = kit.sleeves === 'pattern' ? null : tint(kit.sleeves, 'sleeves', white), collar = optional(kit.collar), cuffs = optional(kit.cuffs), hem = optional(kit.hem), pantsHem = optional(kit.shortsHem);
  const pants = tint(kit.shorts, 'shorts', white), pants2 = pants && kit.shortsPattern !== 'solid' && tint(kit.shortsSecondary ?? kit.shorts, 'shortsSecondary', pants), { crest, patch, sponsor, manufacturer, number } = kit;
  const { w, h, data, rgb, surface: s } = photo, { cloth, pants: legsAt, body, relief, legs, side, sideBend, seam, hips, paint } = prepare(photo);
  const out = new Uint8ClampedArray(data), soft = d => clamp(d / (1.5 * s.unit) + 0.5), draw = patterns[kit.pattern](s, kit, soft), bandRow = kit.pattern === 'doubleBand' ? rows(s) : null, multi = ['split2', 'split3', 'cross2', 'fanSash', 'sash2', 'chevron3', 'mosaic', 'argyle', 'collarRays'].includes(kit.pattern), draw3 = multi ? patterns[kit.pattern](s, { ...kit, component: 2 }, soft) : null, quad = ['split3', 'chevron3'].includes(kit.pattern), draw4 = quad ? patterns[kit.pattern](s, { ...kit, component: 3 }, soft) : null;
  const lay = (i, colour, share) => {
    if (!(share > 0)) return;
    i *= 3; paint[i] += (colour[0] - paint[i]) * share; paint[i + 1] += (colour[1] - paint[i + 1]) * share; paint[i + 2] += (colour[2] - paint[i + 2]) * share;
  };
  const over = ['chevron', 'chevron3', 'sash', 'sash2', 'sashLines', 'fanSash', 'floral', 'lion', 'railway'].includes(kit.pattern); // drawn on top of the plain sleeves, so they cross the seam unbroken
  for (const i of cloth) {
    const part = s.part[i];
    if (part && arms && !over) { lay(i, arms, 1); continue; }
    const mix = draw(s.U[i], s.V[i], part, i); let from = one;
    if (over && arms) {
      const x = i % w, y = Math.floor(i / w), t = y > s.pit + h * 0.04 ? +!!part : Math.max(smooth(-1.5, 1.5, s.seam[0](y) - x), smooth(-1.5, 1.5, x - s.seam[1](y)));
      from = t <= 0 ? one : t >= 1 ? arms : one.map((v, c) => v + (arms[c] - v) * t);
    }
    const lower = bandRow ? mix * soft(bandRow(s.V[i], part) + s.length * 0.56) : draw3 ? draw3(s.U[i], s.V[i], part, i) : 0;
    const fourth = draw4 ? draw4(s.U[i], s.V[i], part, i) : 0;
    for (let c = 0; c < 3; c++) paint[i * 3 + c] = from[c] + (two[c] - from[c]) * (bandRow ? mix - lower : mix) + (three[c] - from[c]) * lower + (four[c] - from[c]) * fourth;
  }
  // The pattern breaks at the shoulder seam: blend the two sides by how much of the pixel each one covers.
  const seamless = over || (!arms && ['oak', 'pine', 'mountains', 'compass', 'helm', 'river', 'steelwork', 'millwheel', 'bridge', 'ropes'].includes(kit.pattern));
  if (!seamless) for (let y = 0; y < s.pit + h * 0.04; y++) for (const seamAt of s.seam) {
    const line = seamAt(y), x0 = Math.floor(line), row = y * w, a = row + x0 - 2, b = row + x0 + 3;
    if (!photo.shirt[a] || !photo.shirt[b] || s.part[a] === s.part[b]) continue;
    for (let c = 0; c < 3; c++) { const from = paint[a * 3 + c], to = paint[b * 3 + c]; for (let x = x0 - 1; x <= x0 + 2; x++) { const t = smooth(-1.5, 1.5, x - line); paint[(row + x) * 3 + c] = from * (1 - t) + to * t; } }
  }
  // Wide and tall crests cover the same area, as on real shirts.
  const crestSize = crest && s.half * 0.5 * Math.sqrt(crest.width / crest.height), legCrest = new Map();
  // Every manufacturer canvas prints at the same width, so a mark is as large as it is drawn in its SVG.
  const crestV = -s.length * 0.75, manufacturerSize = manufacturer && s.half * 0.71 * manufacturer.share;
  if (crest) badge(s, cloth, lay, 0, crest, s.half * 0.52, crestV, crestSize);
  if (manufacturer) badge(s, cloth, lay, 0, manufacturer, -s.half * 0.52, crestV, manufacturerSize);
  // Keep the sponsor high on the chest and leave room below even unusually tall crests.
  if (sponsor) {
    const v = -s.length * 0.56, crestBottom = Math.max(crest ? crestV + crestSize * crest.height / crest.width / 2 : -s.length, manufacturer ? crestV + manufacturerSize * manufacturer.height / manufacturer.width / 2 : -s.length);
    const height = Math.min(s.length * 0.18, Math.max(s.length * 0.04, 2 * (v - crestBottom - s.length * 0.02)));
    const size = Math.min(s.half * 1.5, Math.max(s.unit, height) * sponsor.width / sponsor.height);
    if (kit.sponsorPatch) {
      const margin = s.length * 0.025;
      const colour = parse(kit.sponsorPatch), tall = size * sponsor.height / sponsor.width;
      const u0 = -size / 2, v0 = v - tall / 2, level = upright(s, cloth, 0, u0, v0, size, tall);
      let left = sponsor.width, right = -1, top = sponsor.height, bottom = -1;
      for (let y = 0; y < sponsor.height; y++) for (let x = 0; x < sponsor.width; x++) if (sponsor.data[(y * sponsor.width + x) * 4 + 3] > 0) {
        left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
      }
      if (right > left && bottom > top) {
        const t = v0 + tall * top / sponsor.height - margin, b = v0 + tall * bottom / sponsor.height + margin;
        for (const i of cloth) {
          if (s.part[i]) continue;
          const at = level(i), distance = Math.min(at.v - t, b - at.v);
          lay(i, colour, soft(distance));
        }
      }
    }
    badge(s, cloth, lay, 0, sponsor, 0, v, size);
  }
  if ((crest || number) && pants) {
    const u = hips.half * 0.72, crestWidth = crest ? crestSize * 0.6 : hips.half * 0.55;
    let from = 0, to = -hips.length;
    for (const i of legsAt) if (Math.abs(hips.U[i] + u) < crestWidth / 2 && !photo.shirt[i] && !(seam[i] > 0)) { from = Math.min(from, hips.V[i]); to = Math.max(to, hips.V[i]); }
    const v = from + (to - from) * 0.7;
    const printLeg = (art, at, size, wrap) => badge(hips, legsAt, (i, colour, share) => legCrest.set(i, [colour, share]), 0, art, at, v, size * Math.min(1, (to - from) * 0.5 / (size * art.height / art.width)), wrap);
    if (crest) printLeg(crest, -u, crestWidth, alongLeg);
    if (number) printLeg(number, u, hips.half * 0.55, alongOppositeLeg);
  }
  // Sewn on the outer side of the arm: its far edge lies right where the arm turns out of sight.
  const across = s.half * 0.35;
  if (patch) badge(s, cloth, lay, -1, patch, across * 0.47, -s.sleeves[0].length * 0.44, across, outerSide);
  if (collar || cuffs || hem) for (const i of cloth) {
    if (hem) lay(i, hem, soft(s.hemBand - s.lower[i]));
    if (cuffs) {
      // Do not carry the cuff beyond the inner edge of the sleeve onto the torso.
      const arm = s.part[i], inside = arm ? smooth(0.94, 1.15, -arm * s.U[i] / s.sleeves[arm < 0 ? 0 : 1].half) : 0;
      lay(i, cuffs, soft(w * 0.022 - s.cuff[i]) * (1 - inside));
    }
    if (collar) lay(i, collar, soft(s.collarBand - s.collar[i]));
  }
  const stripes = kit.shortsSide && sideStyles[kit.shortsSideStyle](w, kit.shortsSideWidth);
  const print = pants2 && patterns[kit.shortsPattern](hips, below, soft);
  const blend = (i, c, top, bottom, a, b, rest) => out[i * 4 + c] = Math.round(a * top + b * bottom + rest * (photo.skinNear[i] > 1e-3 && rest < 0.98 ? photo.behind[c][i] : rgb[c][i]));
  // Fade recolouring below the estimated end of the cloth.
  const pantsShare = i => {
    // Near the lower seam, warm pixels next to known skin may be its shadow, not dark fabric.
    const warm = rgb[0][i] - rgb[2][i], nearHem = smooth(3 * s.unit, 8 * s.unit, seam[i]);
    const skin = smooth(3, 12, warm) * smooth(0.02, 0.25, photo.skinNear[i]) * nearHem;
    return photo.shorts[i] * (1 - skin) * (1 - smooth(HEM_DEPTH * s.unit, (HEM_DEPTH + 3) * s.unit, seam[i]));
  };
  const pantsAt = i => {
    if (!pants) return rgb.map((v, c) => photo.core2[i] ? v[i] : photo.shortsColour[c][i]);
    let colour = pants;
    if (print) { const mix = print(hips.U[i], hips.V[i], 0, i); colour = pants.map((v, c) => v + (pants2[c] - v) * mix); }
    const distance = side[i] + sideBend[i];
    const t = stripes ? soft(stripes(distance, 1 + hips.V[i] / hips.length)) * soft(distance) : 0; // The side stripes lie on top of the pattern.
    if (t > 0) { const stripe = tint(kit.shortsSide, 'shortsSide', colour); colour = colour.map((v, c) => v + (stripe[c] - v) * t); }
    if (legCrest.has(i)) { const [ink, share] = legCrest.get(i); colour = colour.map((v, c) => v + (ink[c] - v) * share); }
    const e = pantsHem ? soft(seam[i]) : 0; // The hem closes everything, from its seam down.
    if (e > 0) colour = colour.map((v, c) => v + (pantsHem[c] - v) * e);
    const shade = Math.exp(legs[i] * (1 - 0.68 * luminance(...colour) / 255)) * 0.88;
    return colour.map(v => clamp(v * shade, 0, 255));
  };
  for (const i of cloth) {
    const a = photo.shirt[i], b = pantsShare(i), r = paint[i * 3], g = paint[i * 3 + 1], u = paint[i * 3 + 2];
    // Dark cloth shows folds mostly as shine, light cloth mostly as soft shadow.
    const light = luminance(r, g, u) / 255, shade = clamp(body[i] * (1 + (2.3 - 0.9 * light) * relief[i]), 0.08, 1.12) * (1 - 0.05 * light);
    const gloss = clamp(relief[i] * 2.2 + 0.1, 0, 0.5) * s.round[i] * 0.3 * (1 - 0.7 * light);
    if (a === 1) { for (let c = 0; c < 3; c++) { const colour = paint[i * 3 + c]; out[i * 4 + c] = colour * shade + gloss * (255 - colour); } continue; }
    const under = b ? pantsAt(i) : [0, 0, 0];
    for (let c = 0; c < 3; c++) { const colour = paint[i * 3 + c]; blend(i, c, clamp(colour * shade + gloss * (255 - colour), 0, 255), under[c], a, b, clamp(1 - a - b)); }
  }
  if (pants) for (const i of legsAt) if (!photo.shirt[i]) { const colour = pantsAt(i), a = pantsShare(i); for (let c = 0; c < 3; c++) blend(i, c, 0, colour[c], 0, a, clamp(1 - a)); }
  return out;
}
