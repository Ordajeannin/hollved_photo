const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
// Synthetic, repeatable survey data exercises the real HDR/point/tone-map pipeline.
async function fixture(page) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.route('https://hsimonfroy.github.io/hollved-data/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/cfa/manifest.json')) return route.fulfill({ json: { tracers: ['cyan','pink'] } });
    if (/\/cfa\/(cyan|pink)\/meta.json$/.test(path)) {
      const id = path.includes('cyan') ? 'cyan' : 'pink';
      return route.fulfill({ json: { id, name: id, count: 3000, color: id === 'cyan' ? '0x44ddaaff' : '0xee66aaff' } });
    }
    if (path.includes('/cfa/') && path.endsWith('positions.bin')) {
      const { DataUtils } = await import('three'); const values = [];
      for (let i=0; i<3000; i++) {
        const t = i / 3000 * Math.PI * 12; const r = 200 + (i % 300) * 5;
        values.push(DataUtils.toHalfFloat(Math.cos(t)*r), DataUtils.toHalfFloat(Math.sin(t)*r),
          DataUtils.toHalfFloat((i % 37 - 18) * 20 + (path.includes('cyan') ? 300 : -300)));
      }
      return route.fulfill({ body: Buffer.from(new Uint16Array(values).buffer), contentType: 'application/octet-stream' });
    }
    if (path.endsWith('/aux/radar.json')) return route.fulfill({ json: { ring: [], sphere: [] } });
    return route.fulfill({ status: 404, body: '' });
  });
  await page.goto('/#/cfa');
  await page.getByText('Cosmic Photography', {exact:true}).click();
  await expect(page.getByText('6,000', {exact:false})).toBeVisible();
  return errors;
}
async function png(page) {
  const result = page.waitForEvent('download', { timeout: 25000 }).catch(async error => {
    throw new Error(`Export interrompu (${await page.getByRole('status').textContent()})`, { cause: error });
  });
  await page.getByRole('button', {name:'Exporter le PNG', exact:true}).click();
  return fs.readFile(await (await result).path());
}
async function imageStats(page, bytes) {
  return page.evaluate(async base64 => {
    const img = await createImageBitmap(await (await fetch('data:image/png;base64,'+base64)).blob());
    const c = document.createElement('canvas'); c.width=img.width; c.height=img.height;
    const ctx = c.getContext('2d'); ctx.drawImage(img,0,0);
    const data=ctx.getImageData(0,0,c.width,c.height).data;
    let nonblack=0; for(let i=0;i<data.length;i+=4) if(data[i]+data[i+1]+data[i+2]>0) nonblack++;
    return {width: c.width, height: c.height, nonblack};
  }, bytes.toString('base64'));
}
test('Retina PNG is nonblack, no DOM panels, repeatable; custom export restores the canvas', async ({page}) => {
  const errors = await fixture(page);
  const first = await png(page), second = await png(page);
  const stats = await imageStats(page,first);
  expect(stats.width).toBe(3456); expect(stats.height).toBe(2234); expect(stats.nonblack).toBeGreaterThan(100);
  expect(first.equals(second)).toBe(true);
  expect(await page.locator('.graph-full-size canvas').evaluate(c=>[c.width,c.height])).toEqual([1000,700]);
  await page.getByLabel('Largeur (px)').fill('800'); await page.getByLabel('Hauteur (px)').fill('560');
  const small=await png(page); const s=await imageStats(page,small);
  expect(s.width).toBe(800); expect(s.height).toBe(560);
  expect(errors).toEqual([]);
});
test('save, navigate, restore: same PNG; bad files and GPU allocation failures recover', async ({page}) => {
  const errors = await fixture(page);
  await page.getByLabel('Largeur (px)').fill('1000'); await page.getByLabel('Hauteur (px)').fill('700');
  const original=await png(page);
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Sauvegarder la composition',exact:true}).click();
  const state=await fs.readFile(await (await download).path());
  await page.mouse.move(400,300); await page.mouse.down(); await page.mouse.move(530,380,{steps:10}); await page.mouse.up();
  await expect.poll(async()=> (await png(page)).equals(original)).toBe(false);
  await page.locator('input[type=file]').setInputFiles({name:'composition.json',mimeType:'application/json',buffer:state});
  await expect(page.getByRole('status')).toHaveText('Composition restaurée.');
  expect((await png(page)).equals(original)).toBe(true);
  await page.setViewportSize({width:1200,height:800});
  await page.locator('input[type=file]').setInputFiles({name:'composition.json',mimeType:'application/json',buffer:state});
  await expect(page.getByRole('status')).toHaveText('Composition restaurée.');
  expect((await png(page)).equals(original)).toBe(true);
  await page.locator('input[type=file]').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{}')});
  await expect(page.getByRole('status')).toContainText('Composition invalide');
  await page.getByLabel('Largeur (px)').fill('100000');
  await page.getByRole('button',{name:'Exporter le PNG',exact:true}).click();
  await expect(page.getByRole('status')).toContainText('Export trop grand');
  await page.getByLabel('Largeur (px)').fill('1000');
  await page.evaluate(() => {
    const proto=WebGL2RenderingContext.prototype, original=proto.checkFramebufferStatus;
    proto.checkFramebufferStatus=function(...a) { proto.checkFramebufferStatus=original; return this.FRAMEBUFFER_INCOMPLETE_ATTACHMENT; };
  });
  await page.getByRole('button',{name:'Exporter le PNG',exact:true}).click();
  await expect(page.getByRole('status')).toContainText('Mémoire graphique insuffisante');
  expect((await png(page)).equals(original)).toBe(true);
  expect(errors).toEqual([]);
});

test('photo sliders preview and export on the same view, and survive saving and restoring', async ({page}) => {
  const errors = await fixture(page);
  const brightness = page.getByRole('slider', { name: 'Luminosité des filaments' });
  const points = page.getByRole('slider', { name: 'Taille des points' });
  const before = page.getByRole('button', { name: 'Avant', exact: true });
  const after = page.getByRole('button', { name: 'Après', exact: true });
  const frame = async () => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    // The survey around centre, away from the overlaid controls.
    return page.screenshot({ clip: { x: 340, y: 210, width: 250, height: 300 } });
  };
  const originalPNG = await png(page);
  const original = await frame();
  await brightness.press('End');
  expect((await frame()).equals(original)).toBe(false);
  const brightPNG = await png(page);
  expect(brightPNG.equals(originalPNG)).toBe(false);
  await points.press('End');
  const editedFrame = await frame();
  const editedPNG = await png(page);
  expect(editedPNG.equals(brightPNG)).toBe(false);

  await before.click();
  await expect(before).toHaveAttribute('aria-pressed', 'true');
  expect((await png(page)).equals(originalPNG)).toBe(true);
  await expect.poll(async () => (await frame()).equals(original)).toBe(true);
  await after.click();
  expect((await png(page)).equals(editedPNG)).toBe(true);
  await expect.poll(async () => (await frame()).equals(editedFrame)).toBe(true);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Sauvegarder la composition', exact: true }).click();
  const state = JSON.parse(await fs.readFile(await (await download).path(), 'utf8'));
  expect(state.rendering.photoLook).toEqual({ filamentBrightness: 200, pointSize: 175 });
  async function restore() {
    await page.locator('input[type=file]').setInputFiles({ name: 'composition.json',
      mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(state)) });
    await expect(page.getByRole('status')).toHaveText('Composition restaurée.');
  }
  await brightness.press('Home');
  await restore();
  await expect(brightness).toHaveValue('200');
  await expect(points).toHaveValue('175');
  expect((await png(page)).equals(editedPNG)).toBe(true);

  delete state.rendering.photoLook; // compositions created before the controls
  await restore();
  await expect(brightness).toHaveValue('100');
  await expect(points).toHaveValue('100');
  expect((await png(page)).equals(originalPNG)).toBe(true);
  expect(errors).toEqual([]);
});

test('catalogue brightness isolates each colour and the fine points survive export', async ({page}) => {
  const errors = await fixture(page);
  await page.getByLabel('Largeur (px)').fill('1000');
  await page.getByLabel('Hauteur (px)').fill('700');
  const original = await png(page);
  await page.getByText('Luminosité par catalogue', { exact: true }).click();
  const pink = page.getByRole('slider', { name: 'pink', exact: true });
  const cyan = page.getByRole('slider', { name: 'cyan', exact: true });
  const points = page.getByRole('slider', { name: 'Taille des points' });

  await pink.press('Home');
  const pinkMuted = await png(page);
  expect(pinkMuted.equals(original)).toBe(false);
  await page.getByRole('checkbox', { name: 'pink', exact: true }).uncheck();
  expect((await png(page)).equals(pinkMuted)).toBe(true);
  await page.getByRole('checkbox', { name: 'pink', exact: true }).check();

  await cyan.press('End');
  expect((await png(page)).equals(pinkMuted)).toBe(false);
  await points.press('Home');
  await expect(points).toHaveValue('10');
  const adjusted = await png(page);
  expect((await imageStats(page, adjusted)).nonblack).toBeGreaterThan(100);
  for (let i = 0; i < 8; ++i) await points.press('ArrowRight');
  await expect(points).toHaveValue('50');
  expect((await png(page)).equals(adjusted)).toBe(false);
  await points.press('Home');

  await page.getByRole('button', { name: 'Avant', exact: true }).click();
  expect((await png(page)).equals(original)).toBe(true);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Sauvegarder la composition', exact: true }).click();
  const saved = await fs.readFile(await (await download).path());
  expect(JSON.parse(saved).rendering.photoLook.catalogueBrightness).toEqual({ pink: 0, cyan: 200 });
  await pink.press('End');
  await page.locator('input[type=file]').setInputFiles({ name: 'composition.json',
    mimeType: 'application/json', buffer: saved });
  await expect(page.getByRole('status')).toHaveText('Composition restaurée.');
  await expect(pink).toHaveValue('0');
  await expect(cyan).toHaveValue('200');
  await expect(points).toHaveValue('10');
  expect((await png(page)).equals(adjusted)).toBe(true);
  expect(errors).toEqual([]);
});

// Decode the regular export via the browser. The tiled export also has a raw
// scanline check so no browser-sized canvas is required to verify print sizes.
async function compareImages(page, direct, tiled) {
  return page.evaluate(async images => {
    async function read(base64) {
      const blob = await (await fetch('data:image/png;base64,' + base64)).blob();
      const img = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(img.width, img.height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      return ctx.getImageData(0, 0, img.width, img.height).data;
    }
    const [a, b] = await Promise.all(images.map(read));
    let lit = 0, changed = 0, absoluteError = 0, reference = 0;
    for (let i = 0; i < a.length; i += 4) {
      const sum = a[i] + a[i+1] + a[i+2];
      if (sum) lit++;
      reference += sum;
      const diff = Math.abs(a[i]-b[i]) + Math.abs(a[i+1]-b[i+1]) + Math.abs(a[i+2]-b[i+2]);
      if (diff) changed++;
      absoluteError += diff;
    }
    return { lit, changed, relativeError: absoluteError / reference };
  }, [direct.toString('base64'), tiled.toString('base64')]);
}

test('overlapping tiles reproduce the same adjusted frame and black margins', async ({page}) => {
  const errors = await fixture(page);
  await page.getByRole('slider', { name: 'Luminosité des filaments' }).press('End');
  await page.getByRole('slider', { name: 'Taille des points' }).press('End');
  await page.getByText('Luminosité par catalogue', { exact: true }).click();
  await page.getByRole('slider', { name: 'cyan', exact: true }).press('End');
  const direct = await png(page);
  await page.evaluate(() => {
    const proto = WebGL2RenderingContext.prototype;
    const getParameter = proto.getParameter;
    // Force several horizontal and vertical seams at a size we can compare.
    proto.getParameter = function(p) {
      return p === this.MAX_VIEWPORT_DIMS ? Int32Array.of(2048, 2048) : getParameter.call(this, p);
    };
  });
  const tiled = await png(page);
  const stats = await compareImages(page, direct, tiled);
  expect(stats.lit).toBeGreaterThan(100);
  console.log('Direct vs tiled', stats);
  expect(stats.relativeError).toBeLessThan(0.002);
  expect(stats.changed).toBeLessThan(100);
  expect(await page.locator('.graph-full-size canvas').evaluate(c => [c.width,c.height])).toEqual([1000,700]);
  expect(errors).toEqual([]);
});

for (const { width, height, preset } of [
  { width: 10630, height: 7087, preset: 'Tirage 90 × 60 cm à 300 ppp' },
  { width: 15360, height: 8640 }
]) {
  test(`${width} × ${height} produces a complete print PNG`, async ({page}) => {
    const errors = await fixture(page);
    if (preset) {
      await page.getByRole('button', { name: preset }).click();
    } else {
      await page.getByLabel('Largeur (px)').fill(String(width));
      await page.getByLabel('Hauteur (px)').fill(String(height));
    }
    const bytes = await png(page);
    expect(bytes.toString('ascii', 12, 16)).toBe('IHDR');
    expect(bytes.readUInt32BE(16)).toBe(width);
    expect(bytes.readUInt32BE(20)).toBe(height);
    expect(bytes[25]).toBe(2);
    const compressed = [];
    let density;
    for (let pos = 8; pos < bytes.length;) {
      const len = bytes.readUInt32BE(pos);
      const type = bytes.toString('ascii', pos + 4, pos + 8);
      const data = bytes.subarray(pos + 8, pos + 8 + len);
      if (type === 'IDAT') compressed.push(data);
      if (type === 'pHYs') density = [data.readUInt32BE(0), data.readUInt32BE(4), data[8]];
      pos += 12 + len;
    }
    expect(density).toEqual(preset ? [11811,11811,1] : undefined);
    const { Readable } = require('node:stream');
    const { createInflate } = require('node:zlib');
    let count = 0, nonblack = false;
    for await (const chunk of Readable.from(compressed).pipe(createInflate())) {
      count += chunk.length;
      nonblack ||= chunk.some(value => value > 0);
    }
    expect(count).toBe((1 + width * 3) * height);
    expect(nonblack).toBe(true);
    expect(errors).toEqual([]);
  });
}

// Decode a row at a time: the two high-resolution PNGs together would use
// more than half a gigabyte if inflated into full RGB buffers.
async function* printRows(pngBytes, width) {
  const { Readable } = require('node:stream');
  const { createInflate } = require('node:zlib');
  const payloads = [];
  for (let offset = 8; offset < pngBytes.length;) {
    const length = pngBytes.readUInt32BE(offset);
    if (pngBytes.toString('ascii', offset + 4, offset + 8) === 'IDAT') {
      payloads.push(pngBytes.subarray(offset + 8, offset + 8 + length));
    }
    offset += 12 + length;
  }
  const row = Buffer.allocUnsafe(width * 3 + 1);
  let filled = 0;
  for await (const chunk of Readable.from(payloads).pipe(createInflate())) {
    for (let offset = 0; offset < chunk.length;) {
      const take = Math.min(row.length - filled, chunk.length - offset);
      chunk.copy(row, filled, offset, offset + take);
      filled += take;
      offset += take;
      if (filled === row.length) {
        expect(row[0]).toBe(0);
        yield row.subarray(1);
        filled = 0;
      }
    }
  }
  expect(filled).toBe(0);
}

test('print guide matches the PNG crop and follows restored framing on resize', async ({page}) => {
  await page.setViewportSize({width:1200,height:600});
  const errors = await fixture(page);
  const toggle = page.getByRole('button', { name: 'Cadrer pour le tirage 90 × 60 cm' });
  const guide = page.locator('.photo-print-guide');
  const fullWidth = 14174, printWidth = 10630, height = 7087;
  const widthInput = page.getByLabel('Largeur (px)');
  const heightInput = page.getByLabel('Hauteur (px)');
  await widthInput.fill(String(fullWidth));
  await heightInput.fill(String(height));
  const uncropped = await png(page);
  await expect(guide).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(widthInput).toHaveValue(String(printWidth));
  await expect(heightInput).toHaveValue(String(height));
  const bounds = await guide.boundingBox();
  expect(bounds.height).toBeCloseTo(600, 1);
  expect(bounds.width / bounds.height).toBeCloseTo(printWidth / height, 4);
  expect(bounds.x + bounds.width / 2).toBeCloseTo(600, 1);
  expect(await guide.evaluate(el => getComputedStyle(el).pointerEvents)).toBe('none');
  const cropped = await png(page);
  expect(cropped.readUInt32BE(16)).toBe(printWidth);
  expect(cropped.readUInt32BE(20)).toBe(height);

  const left = (fullWidth - printWidth) / 2 * 3;
  const print = printRows(cropped, printWidth);
  const black = Buffer.alloc(printWidth * 3);
  let changed = 0, illuminatedRows = 0, rows = 0;
  for await (const row of printRows(uncropped, fullWidth)) {
    const expected = row.subarray(left, left + printWidth * 3);
    const next = await print.next();
    expect(next.done).toBe(false);
    if (!expected.equals(black)) illuminatedRows++;
    if (!expected.equals(next.value)) {
      for (let i = 0; i < expected.length; ++i) if (expected[i] !== next.value[i]) changed++;
    }
    rows++;
  }
  expect((await print.next()).done).toBe(true);
  expect(rows).toBe(height);
  expect(illuminatedRows).toBeGreaterThan(100);
  console.log('Crop vs full frame', { changed });
  expect(changed).toBeLessThan(1500);

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Sauvegarder la composition', exact: true }).click();
  const state = await fs.readFile(await (await download).path());
  expect(JSON.parse(state).rendering.printFraming).toBe(true);
  await page.getByRole('button', { name: /Mac Retina/ }).click();
  await expect(guide).toBeHidden();
  await page.locator('input[type=file]').setInputFiles({ name: 'composition.json', mimeType: 'application/json', buffer: state });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(widthInput).toHaveValue(String(printWidth));
  await page.setViewportSize({width:600,height:780});
  await expect.poll(async () => (await guide.boundingBox()).height).toBeCloseTo(300, 1);
  expect((await guide.boundingBox()).width).toBeCloseTo(450, 0);
  expect(errors).toEqual([]);
});
