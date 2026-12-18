import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PIXELS, RETINA, PRINT_90_60, PRINT_LIMITS, planExport, printFrame, seededRandom, validateComposition } from '../src/galaxy/render/photography.mjs';
const limits = { maxWidth: 16384, maxHeight: 16384, maxPixels: MAX_PIXELS };
test('Retina contains the complete 16:9 frame and centers black margins', () => {
  const p = planExport(RETINA.width, RETINA.height, 1920, 1080, limits);
  assert.equal(p.renderWidth, 3456); assert.equal(p.renderHeight, 1944);
  assert.equal(p.y, 145); assert.equal(p.x, 0);
});
test('custom portrait preserves full landscape composition', () => {
  const p = planExport(1000, 2000, 1920, 1080, limits);
  assert.equal(p.renderWidth, 1000); assert.equal(p.renderHeight, 563);
  assert.ok(p.y > 700);
});
test('reject bad sizes and requests beyond actual GPU or memory budget', () => {
  for (const [w, h] of [[0, 100], [-1, 100], [NaN, 10], [1.5, 2], ['3456', 2234], [20000, 1], [10000, 10000]])
    assert.throws(() => planExport(w, h, 100, 100, limits));
  assert.doesNotThrow(() => planExport(7680, 4320, 1920, 1080, limits));
});
test('local galaxy sampling repeats exactly and stays in range', () => {
  const a = seededRandom('M31'), b = seededRandom('M31'), c = seededRandom('M33');
  const aa = Array.from({length: 1000}, a), bb = Array.from({length: 1000}, b);
  assert.deepEqual(aa, bb); assert.notEqual(aa[0], c());
  assert.ok(aa.every(x => x >= 0 && x < 1));
});
const state = () => ({ format: 'hollved-cosmic-photography', version: 1, sampling: 'seeded-v1', graph: 'desi',
  viewport: [1000, 700], camera: { position: [1e-17, 1000, 0], quaternion: [0,0,0,1], fov: 70 },
  config: { mode: 'satellite', pos: {ra: 0, dec: 0, r: 0}, zen: {ra: 90, dec: 0},
    azaltr: {az: 1, alt: 0, r: 1e-17}, rot: {x: 0,y: 0,z: 0}, speed: 1e-20,
    epoch: 1797552000123, visibleTracers: ['lrg','local'] } });
test('JSON preserves tiny distances, exact quaternion, time and switches', () => {
  const s = state(); assert.deepEqual(validateComposition(JSON.stringify(s)), s);
  const copy = validateComposition(s); copy.config.pos.ra = 100;
  assert.equal(s.config.pos.ra, 0);
});
test('reject unsupported, malformed and nonfinite composition data', () => {
  const mutations = [s => s.version = 2, s => s.camera.quaternion = [0,0,0,0],
    s => s.config.azaltr.r = 0, s => s.camera.position[0] = Infinity,
    s => s.config.epoch = NaN, s => s.config.visibleTracers = ['<script>'], s => s.graph = '../desi'];
  for (const mutate of mutations) { const s = state(); mutate(s); assert.throws(() => validateComposition(s)); }
  assert.throws(() => validateComposition('{bad json'));
});

test('photo settings preserve independent catalogue gains and reject invalid saved values', () => {
  const s = state();
  s.rendering = { photoLook: { pointSize: 10, filamentBrightness: 110, catalogueBrightness: { pink: 0, cyan: 135 } } };
  assert.deepEqual(validateComposition(JSON.stringify(s)), s);
  s.rendering.photoLook.catalogueBrightness.pink = -1;
  assert.throws(() => validateComposition(s));
  s.rendering.photoLook.catalogueBrightness = [];
  assert.throws(() => validateComposition(s));
});

test('print framing crops the larger axis and preserves the original mode for other sizes', () => {
  const { width, height } = PRINT_90_60;
  for (const [viewWidth, viewHeight] of [[1200, 600], [600, 900]]) {
    const frame = printFrame(viewWidth, viewHeight);
    const plan = planExport(width, height, viewWidth, viewHeight, PRINT_LIMITS, true);
    assert.equal(plan.renderWidth, width);
    assert.equal(plan.renderHeight, height);
    assert.equal(plan.x, 0);
    assert.equal(plan.y, 0);
    assert.ok(Math.abs(frame.width * plan.scale - width) < 1e-8);
    assert.ok(Math.abs(frame.height * plan.scale - height) < 1e-8);
    assert.ok(Math.abs(plan.cropX - viewWidth / frame.width) < 1e-8);
    assert.ok(Math.abs(plan.cropY - viewHeight / frame.height) < 1e-8);
  }
  assert.deepEqual(planExport(800, 600, 1200, 600, limits, true), planExport(800, 600, 1200, 600, limits));
});
