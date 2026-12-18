export const RETINA = Object.freeze({ width: 3456, height: 2234 });
export const MAX_PIXELS = 32 * 1024 * 1024;

export const PRINT_90_60 = Object.freeze({ width: 10630, height: 7087 });
export const PRINT_LIMITS = Object.freeze({ maxWidth: 20000, maxHeight: 20000, maxPixels: 160_000_000 });

export const DEFAULT_PHOTO_LOOK = Object.freeze({ filamentBrightness: 100, pointSize: 100 });
export const PHOTO_LOOK_LIMITS = Object.freeze({
  filamentBrightness: Object.freeze({ min: 50, max: 200 }),
  pointSize: Object.freeze({ min: 10, max: 175 })
});

export const CATALOGUE_BRIGHTNESS = Object.freeze({ min: 0, max: 200, neutral: 100 });

export function catalogueBrightness(look, id) {
  const values = look?.catalogueBrightness ?? {};
  return Object.hasOwn(values, id) ? values[id] : CATALOGUE_BRIGHTNESS.neutral;
}

function isPhotoLook(look) {
  if (!look || !Object.entries(PHOTO_LOOK_LIMITS).every(([key, { min, max }]) =>
    Number.isInteger(look[key]) && look[key] >= min && look[key] <= max)) return false;
  const gains = look.catalogueBrightness;
  if (gains === undefined) return true;
  return gains !== null && typeof gains === 'object' && !Array.isArray(gains) &&
    Object.entries(gains).every(([id, value]) => /^[a-z0-9_-]+$/i.test(id) &&
      Number.isInteger(value) && value >= CATALOGUE_BRIGHTNESS.min && value <= CATALOGUE_BRIGHTNESS.max);
}

export function fitsDirect(width, height, limits) {
  return width <= limits.maxWidth && height <= limits.maxHeight && width * height <= limits.maxPixels;
}

export function isPrintSize(width, height) {
  return width === PRINT_90_60.width && height === PRINT_90_60.height;
}

// Largest centered rectangle of the exact preset ratio inside the authored view.
export function printFrame(viewWidth, viewHeight) {
  const scale = Math.min(viewWidth / PRINT_90_60.width, viewHeight / PRINT_90_60.height);
  return { width: PRINT_90_60.width * scale, height: PRINT_90_60.height * scale };
}

// The full view fits by default. An explicit print frame crops to the guide.
export function planExport(width, height, viewWidth, viewHeight, limits, printFraming = false) {
  for (const n of [width, height, viewWidth, viewHeight]) {
    if (!Number.isSafeInteger(n) || n <= 0) throw new Error('Dimensions entières positives requises.');
  }
  if (!fitsDirect(width, height, limits)) {
    throw new Error(`Export trop grand : limite ${limits.maxWidth} × ${limits.maxHeight}, ` +
      `${Math.floor(limits.maxPixels / 1e6)} mégapixels.`);
  }
  const crop = printFraming && isPrintSize(width, height) ? printFrame(viewWidth, viewHeight) : null;
  const scale = crop ? height / crop.height : Math.min(width / viewWidth, height / viewHeight);
  const renderWidth = crop ? width : Math.max(1, Math.round(viewWidth * scale));
  const renderHeight = crop ? height : Math.max(1, Math.round(viewHeight * scale));
  return { width, height, renderWidth, renderHeight, scale,
    x: Math.floor((width - renderWidth) / 2), y: Math.floor((height - renderHeight) / 2),
    cropX: crop ? viewWidth / crop.width : 1,
    cropY: crop ? viewHeight / crop.height : 1,
    estimatedWorkingBytes: width * height * 8 + renderWidth * renderHeight * 12 };
}

// Stable sampling of local galaxy pictures, independent of load order.
export function seededRandom(id) {
  let state = 2166136261;
  for (const c of String(id)) state = Math.imul(state ^ c.charCodeAt(0), 16777619);
  return function() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ state >>> 15, 1 | state);
    t ^= t + Math.imul(t ^ t >>> 7, 61 | t);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function validateComposition(input) {
  const s = typeof input === 'string' ? JSON.parse(input) : structuredClone(input);
  const fail = () => { throw new Error('Composition invalide ou version non prise en charge.'); };
  const finite = n => typeof n === 'number' && Number.isFinite(n);
  const vec = (v, keys) => v && keys.every(k => finite(v[k]));
  const array = (v, n) => Array.isArray(v) && v.length === n && v.every(finite);
  if (!s || s.format !== 'hollved-cosmic-photography' || s.version !== 1 ||
      typeof s.graph !== 'string' || !/^[a-z0-9_-]+$/i.test(s.graph) ||
      !s.camera || !array(s.camera.position, 3) || !array(s.camera.quaternion, 4) ||
      !finite(s.camera.fov) || s.camera.fov < 1 || s.camera.fov > 170 ||
      !array(s.viewport, 2) || !s.viewport.every(n => Number.isSafeInteger(n) && n > 0) ||
      s.sampling !== 'seeded-v1') fail();
  if (Math.abs(Math.hypot(...s.camera.quaternion) - 1) > 1e-6) fail();
  if (s.rendering?.printFraming !== undefined && typeof s.rendering.printFraming !== 'boolean') fail();
  if (s.rendering?.photoLook !== undefined && !isPhotoLook(s.rendering.photoLook)) fail();
  const c = s.config;
  if (!c || !['satellite', 'spaceship'].includes(c.mode) ||
      !vec(c.pos, ['ra', 'dec', 'r']) || c.pos.r < 0 ||
      !vec(c.zen, ['ra', 'dec']) || !vec(c.azaltr, ['az', 'alt', 'r']) || c.azaltr.r <= 0 ||
      !vec(c.rot, ['x', 'y', 'z']) || !finite(c.speed) || c.speed < 0 ||
      !finite(c.epoch) || Math.abs(c.epoch) > 8.64e15 ||
      !(c.visibleTracers === null || (Array.isArray(c.visibleTracers) &&
        c.visibleTracers.every(t => typeof t === 'string' && /^[a-z0-9_-]+$/i.test(t))))) fail();
  return s;
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
