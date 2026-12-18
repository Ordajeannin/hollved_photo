import { useRef, useState } from 'react';
import { RETINA, downloadBlob } from './render/photography.mjs';

export default function Photography({ rendererRef }) {
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState(RETINA.width);
  const [height, setHeight] = useState(RETINA.height);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const fileRef = useRef(null);

  async function run(action) {
    setBusy(true); setMessage('');
    try { await action(rendererRef.current); }
    catch (err) { setMessage(err.message || 'Opération impossible.'); }
    finally { setBusy(false); }
  }

  return <div className='photography'>
    <button className='photo-toggle' aria-expanded={open} onClick={() => setOpen(!open)}>Cosmic Photography</button>
    {open && <section aria-label='Cosmic Photography' className='photo-panel'>
      <p>PNG sans menus, avec les couleurs et le cadrage de la scène chargée.</p>
      <button disabled={busy} onClick={() => { setWidth(RETINA.width); setHeight(RETINA.height); }}>Mac Retina — 3456 × 2234</button>
      <div className='photo-dimensions'>
        <label>Largeur (px)<input type='number' min='1' step='1' value={width} disabled={busy} onChange={e => setWidth(e.target.value)} /></label>
        <label>Hauteur (px)<input type='number' min='1' step='1' value={height} disabled={busy} onChange={e => setHeight(e.target.value)} /></label>
      </div>
      <p className='photo-note'>Une composition restaurée garde son format d’origine. Un autre format ajoute des marges noires pour conserver toute la composition. Les repères astronomiques activés restent visibles.</p>
      <button disabled={busy} onClick={() => run(async r => {
        const blob = await r.exportPNG({ width: Number(width), height: Number(height) });
        downloadBlob(blob, `Hollved-${width}x${height}.png`);
        setMessage('PNG prêt.');
      })}>{busy ? 'Préparation…' : 'Exporter le PNG'}</button>
      <div className='photo-actions'>
        <button disabled={busy} onClick={() => run(r => r.fitWindow())}>Adapter au format de la fenêtre</button>
        <button disabled={busy} onClick={() => run(r => {
          downloadBlob(new Blob([JSON.stringify(r.saveComposition(), null, 2)], { type: 'application/json' }), 'Hollved-composition.json');
          setMessage('Composition sauvegardée.');
        })}>Sauvegarder la composition</button>
        <button disabled={busy} onClick={() => fileRef.current.click()}>Restaurer une composition</button>
      </div>
      <input ref={fileRef} type='file' accept='.json,application/json' hidden onChange={e => {
        const file = e.target.files[0]; e.target.value = '';
        if (file) run(async r => {
          if (file.size > 1024 * 1024) throw new Error('Ce fichier de composition est trop volumineux.');
          r.restoreComposition(await file.text());
          setMessage('Composition restaurée.');
        });
      }} />
      <p role='status' aria-live='polite'>{message}</p>
    </section>}
  </div>;
}
