// IMG-01D/E: isolated proof of concept, not production code.
// Finds shirt and shorts on the approved baseline (neutral white shirt, dark shorts,
// transparent background) and wraps a kit around the body. No AI and no per-player data.
const clamp = (x, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const luminance = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const percentile = (values, q) => Float32Array.from(values).sort()[Math.floor((values.length - 1) * q)];

function boxPass(src, out, count, length, step, stride, r) {
  for (let line = 0; line < count; line++) {
    const base = line * stride, at = i => src[base + clamp(i, 0, length - 1) * step];
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += at(i);
    for (let i = 0; i < length; i++) {
      out[base + i * step] = sum / (2 * r + 1);
      sum += at(i + r + 1) - at(i - r);
    }
  }
}
function blur(src, w, h, r, passes = 2) {
  let a = Float64Array.from(src);
  const b = new Float64Array(src.length);
  for (let n = 0; n < passes; n++) { boxPass(a, b, h, w, 1, w, r); boxPass(b, a, w, h, w, 1, r); }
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
      if (B.near[i] <= 1e-3) { m[i] = mask[i]; continue; }
      let dot = 0, len = 0;
      for (let c = 0; c < 3; c++) { const d = F.colour[c][i] - B.colour[c][i]; dot += (rgb[c][i] - B.colour[c][i]) * d; len += d * d; }
      m[i] = clamp((dot / Math.max(len, 1) - 0.06) / 0.88);
    }
    return { m, F: F.colour };
  };
  const a = matte(core1, shirt, maskOf(n, i => core2[i] | core0[i])), b = matte(core2, shorts, maskOf(n, i => core1[i] | core0[i]));
  const behind = localColour(rgb, core0, w, h, 5), skinNear = blur(core0, w, h, 3, 1);
  const nearShirt = dilate(shirt, w, h, 6), nearShorts = dilate(core2, w, h, 6);
  const rimShirt = blur(shirt, w, h, 2, 1), rimShorts = blur(shorts, w, h, 2, 1), rimAll = blur(opaque, w, h, 2, 1);
  for (let i = 0; i < n; i++) {
    if (opaque[i]) {
      // Slivers with no clean skin nearby (armpit) are shaded cloth.
      if (!core1[i] && !core2[i] && skinNear[i] <= 1e-3 && nearShirt[i] && !nearShorts[i]) { a.m[i] = 1; b.m[i] = 0; }
    } else if (data[i * 4 + 3]) {
      a.m[i] = clamp(rimShirt[i] / Math.max(rimAll[i], 1e-3)); b.m[i] = clamp(rimShorts[i] / Math.max(rimAll[i], 1e-3));
    }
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
const BEND = 0.2, BEND_WIDTH = 0.017;

// Body geometry: a torso cylinder, two sleeve cylinders and the folds read from the photo's own light.
function surface({ w, h, shirtMask, shirt, shirtLight: light, core1, hem }) {
  const n = w * h, row = new Float32Array(h).fill(NaN), left = new Float32Array(h), right = new Float32Array(h);
  const middle = w >> 1;
  for (let y = 0; y < h; y++) {
    if (!shirtMask[y * w + middle]) continue;
    let l = middle, r = middle;
    while (l > 0 && shirtMask[y * w + l - 1]) l--;
    while (r < w - 1 && shirtMask[y * w + r + 1]) r++;
    left[y] = l; right[y] = r; row[y] = 1;
  }
  hem = blur(hem, w, 1, Math.round(w * 0.012));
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
  // The pattern hangs from a straight middle line, collar to hem, and its width changes evenly:
  // printed cloth does not pinch at the chest or lean with an uneven shoulder.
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
  const spanAt = y => hemHalf + (half - hemHalf) * clamp((low - y) / (low - pit), 0, 1);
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
      U[i] = Math.sign(t) * Math.min(arc / Math.asin(K), 1) * half * 1.12;
      const bend = (hem[middle] - hem[Math.round(clamp(x, pl + 14, pr - 14))]) * (0.35 + 0.65 * smooth(top, hemY, y));
      V[i] = Y + bend - hem[middle]; round[i] = Math.sqrt(1 - c0 * c0);
    }
    fold[i] = (fine[i] - base[i]) / base[i];
  }
  return { U, V, part, round, fold, base, white, half, length: hemY - top, seam: [seamL, seamR], pit, unit, sleeves: [sl, sr] };
}

const parse = hex => { if (!/^#[0-9a-f]{6}$/i.test(hex)) throw Error('Invalid colour'); return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)); };
// Each pattern returns how much of the second colour a point of cloth has (0..1).
export const patterns = Object.freeze({
  solid: () => 0,
  stripes: (u, v, s, soft) => { const p = s.half * 1.12 * 2 / 3.3, d = Math.abs(((u / p) % 1 + 1.5) % 1 - 0.5) * p; return soft(p / 4 - d); },
  // One band per sleeve and none behind the neck, so no thin leftovers show at cuffs, shoulders or collar.
  hoops: (u, v, s, soft, part) => {
    const p = s.length / 4.5, t = v / p;
    return soft(p / 4 - (part ? Math.abs(t + 0.55) : t < -3.75 ? 1 : Math.abs((t % 1 + 1.72) % 1 - 0.5)) * p);
  },
  halves: (u, v, s, soft, part) => part ? (part > 0 ? 1 : 0) : soft(u),
  sash: (u, v, s, soft, part) => part ? 0 : soft(s.half * 0.3 - Math.abs(v + s.length * 0.5 - u * 1.15) * 0.66)
});
export function renderKit(photo, { pattern = 'solid', primary, secondary = primary, shorts = null }) {
  if (!photo.ok) throw Error('Unsupported portrait: ' + photo.problems.join(', '));
  if (!Object.hasOwn(patterns, pattern)) throw Error('Unknown pattern');
  const { w, h, data, rgb, surface: s } = photo, one = parse(primary), two = parse(secondary), pants = shorts && parse(shorts);
  const out = new Uint8ClampedArray(data), draw = patterns[pattern], soft = d => clamp(d / (1.5 * s.unit) + 0.5);
  const shortsMid = percentile(Array.from(photo.shortsLight).filter((_, i) => photo.core2[i]), 0.5);
  const pantsLight = pants && luminance(...pants) / 255;
  const mixes = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) if (photo.shirt[i]) mixes[i] = draw(s.U[i], s.V[i], s, soft, s.part[i]);
  // The pattern breaks at the shoulder seam: blend the two sides by how much of the pixel each one covers.
  for (let y = 0; y < s.pit + h * 0.04; y++) for (const seamAt of s.seam) {
    const line = seamAt(y), x0 = Math.floor(line), row = y * w, a = row + x0 - 2, b = row + x0 + 3;
    if (!photo.shirt[a] || !photo.shirt[b] || s.part[a] === s.part[b]) continue;
    const from = mixes[a], to = mixes[b];
    for (let x = x0 - 1; x <= x0 + 2; x++) { const t = smooth(-1.5, 1.5, x - line); mixes[row + x] = from * (1 - t) + to * t; }
  }
  for (let i = 0; i < w * h; i++) {
    const a = photo.shirt[i], b = photo.shorts[i];
    if (!a && !(b && pants)) continue;
    const mix = mixes[i], rest = clamp(1 - a - b), keep = photo.skinNear[i] > 1e-3 && rest < 0.98;
    // Shading: soft body light, rounder sides, and stronger folds than the washed-out white cloth shows.
    const shade = a ? clamp((s.base[i] / s.white) ** 1.25 * (0.72 + 0.28 * s.round[i]) * (1 + 2.1 * s.fold[i]), 0.1, 1.15) : 1;
    const gloss = a ? clamp(s.fold[i] * 2.2 + 0.1, 0, 0.5) * s.round[i] : 0;
    const p2 = b && pants ? clamp((photo.shortsLight[i] + 18) / (shortsMid + 18), 0.35, 1.7) ** (1 - 0.68 * pantsLight) * 0.88 : 0;
    for (let c = 0; c < 3; c++) {
      const colour = one[c] * (1 - mix) + two[c] * mix;
      const top = clamp(colour * shade + gloss * (255 - colour) * 0.3, 0, 255);
      const bottom = pants ? clamp(pants[c] * p2, 0, 255) : photo.core2[i] ? rgb[c][i] : photo.shortsColour[c][i];
      out[i * 4 + c] = Math.round(a * top + b * bottom + rest * (keep ? photo.behind[c][i] : rgb[c][i]));
    }
  }
  return out;
}
