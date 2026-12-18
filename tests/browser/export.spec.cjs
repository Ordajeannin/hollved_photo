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
  const wait = page.waitForEvent('download');
  await page.getByRole('button', {name:'Exporter le PNG', exact:true}).click();
  const file = await wait; return fs.readFile(await file.path());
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
