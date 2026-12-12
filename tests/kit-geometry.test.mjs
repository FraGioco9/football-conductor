import test from 'node:test';
import assert from 'node:assert/strict';
import { KIT_GEOMETRY_VERSION, KIT_VIEW_BOX, KIT_GEOMETRY as g, kitGeometryForView } from '../assets/kit-geometry.mjs';

const points = d => {
  const values = d.match(/-?\d+(?:\.\d+)?/g).map(Number);
  assert.equal(values.length % 2, 0);
  return Array.from({length: values.length / 2}, (_, i) => values.slice(i * 2, i * 2 + 2));
};
const mirrored = (left, right) => assert.deepEqual(points(left).map(([x,y])=>[160-x,y]), points(right));
const box = d => {
  const p = points(d);
  return [Math.min(...p.map(v=>v[0])), Math.min(...p.map(v=>v[1])), Math.max(...p.map(v=>v[0])), Math.max(...p.map(v=>v[1]))];
};
test('fixed version and canvas; both views use identical frozen geometry', () => {
  assert.equal(KIT_GEOMETRY_VERSION, 1);
  assert.equal(KIT_VIEW_BOX, '0 0 160 270');
  assert.equal(kitGeometryForView('front'), g);
  assert.equal(kitGeometryForView('back'), g);
  assert.throws(()=>kitGeometryForView('side'), RangeError);
  const frozen = o => { assert.ok(Object.isFrozen(o)); for (const v of Object.values(o)) if (v && typeof v === 'object') frozen(v); };
  frozen(g);
});
test('all paths use finite, bounded original vector coordinates', () => {
  for (const group of Object.values(g)) for (const d of Object.values(group)) if (typeof d === 'string') {
    assert.match(d, /^M [0-9 LQZ]+$/);
    for (const [x,y] of points(d)) {
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
      assert.ok(x > 0 && x < 160 && y > 0 && y < 270);
    }
  }
});
test('symmetric sleeves, cuffs, shorts trim and socks', () => {
  mirrored(g.shirt.leftSleeve,g.shirt.rightSleeve);
  mirrored(g.shirt.leftCuff,g.shirt.rightCuff);
  mirrored(g.shorts.leftSide,g.shorts.rightSide);
  mirrored(g.shorts.leftHem,g.shorts.rightHem);
  mirrored(g.socks.left,g.socks.right);
});
test('fixed garment extents are separated and centered', () => {
  assert.deepEqual(box(g.shirt.outline), [9,8,151,126]);
  assert.deepEqual(box(g.shorts.outline), [30,138,130,196]);
  assert.deepEqual(box(g.socks.left), [50,209,73,253]);
  assert.deepEqual(box(g.socks.right), [87,209,110,253]);
});
test('fixed marking boxes stay in their approved garment regions', () => {
  const contains = (a,b) => assert.ok(b.x>=a.x && b.y>=a.y && b.x+b.width<=a.x+a.width && b.y+b.height<=a.y+a.height);
  for (const b of [g.shirt.chestCrest,g.shirt.nameBounds,g.shirt.numberBounds]) contains({x:42,y:30,width:76,height:89}, b);
  assert.ok(g.shirt.nameBounds.y+g.shirt.nameBounds.height<g.shirt.numberBounds.y);
  for(const b of [g.shorts.crestBounds,g.shorts.numberBounds]) contains({x:39,y:138,width:82,height:50},b);
});
