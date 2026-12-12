// K02-I01: fixed, flat garment geometry. All coordinates use the same local viewBox.
// These are original geometric paths, not derived from the abandoned 3D assets.
export const KIT_GEOMETRY_VERSION = 1;
export const KIT_VIEW_BOX = '0 0 160 270';

const shirt = 'M 45 14 L 63 8 Q 80 25 97 8 L 115 14 L 151 35 L 137 66 L 118 57 L 118 126 L 42 126 L 42 57 L 23 66 L 9 35 Z';
const shorts = 'M 39 138 L 121 138 L 130 194 L 88 196 L 80 169 L 72 196 L 30 194 Z';
const leftSock = 'M 50 209 L 71 209 L 70 245 L 73 253 L 50 253 Z';
const rightSock = 'M 110 209 L 89 209 L 90 245 L 87 253 L 110 253 Z';

export const KIT_GEOMETRY = Object.freeze({
  shirt: Object.freeze({
    outline: shirt,
    torso: 'M 45 14 L 63 8 Q 80 25 97 8 L 115 14 L 118 57 L 118 126 L 42 126 L 42 57 Z',
    leftSleeve: 'M 45 14 L 9 35 L 23 66 L 42 57 Z',
    rightSleeve: 'M 115 14 L 151 35 L 137 66 L 118 57 Z',
    leftCuff: 'M 19 57 L 23 66 L 42 57 L 39 50 Z',
    rightCuff: 'M 141 57 L 137 66 L 118 57 L 121 50 Z',
    hem: 'M 42 119 L 118 119 L 118 126 L 42 126 Z',
    patternBounds: Object.freeze({ x: 42, y: 8, width: 76, height: 118 }),
    chestCrest: Object.freeze({ x: 94, y: 34, width: 15, height: 19 }),
    nameBounds: Object.freeze({ x: 47, y: 33, width: 66, height: 15 }),
    numberBounds: Object.freeze({ x: 53, y: 52, width: 54, height: 55 }),
  }),
  shorts: Object.freeze({
    outline: shorts,
    leftSide: 'M 39 138 L 46 138 L 37 194 L 30 194 Z',
    rightSide: 'M 121 138 L 114 138 L 123 194 L 130 194 Z',
    leftHem: 'M 31 186 L 74 188 L 72 196 L 30 194 Z',
    rightHem: 'M 129 186 L 86 188 L 88 196 L 130 194 Z',
    crestBounds: Object.freeze({ x: 106, y: 170, width: 13, height: 16 }),
    numberBounds: Object.freeze({ x: 41, y: 170, width: 13, height: 16 }),
  }),
  socks: Object.freeze({
    left: leftSock,
    right: rightSock,
    bandBounds: Object.freeze({ x: 50, y: 209, width: 60, height: 44 }),
  }),
  collar: Object.freeze({
    round: 'M 63 8 Q 80 25 97 8',
    v: 'M 63 8 L 80 29 L 97 8',
    polo: 'M 63 8 L 60 22 L 80 16 L 100 22 L 97 8',
    back: 'M 63 8 Q 80 16 97 8',
  }),
});

// Both views share the same exterior silhouette and garment layout; collars
// and markings are overlays chosen by the future renderer.
export function kitGeometryForView(view) {
  if (view !== 'front' && view !== 'back') throw new RangeError('Unknown kit view');
  return KIT_GEOMETRY;
}
