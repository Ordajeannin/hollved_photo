import { useId, useRef, useState } from 'react';
import { RETINA, PRINT_90_60, DEFAULT_PHOTO_LOOK, PHOTO_LOOK_LIMITS, downloadBlob } from './render/photography.mjs';

export default function Photography({ rendererRef }) {
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState(RETINA.width);
  const [height, setHeight] = useState(RETINA.height);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [look, setLook] = useState(DEFAULT_PHOTO_LOOK);
  const [showOriginal, setShowOriginal] = useState(false);
  const sliderId = useId();
  const fileRef = useRef(null);
  const exportRef = useRef(null);

  async function run(action) {
    setBusy(true); setMessage('');
    try { await action(rendererRef.current); }
    catch (err) { setMessage(err.name === 'AbortError' ? 'Export annulé.' : (err.message || 'Opération impossible.')); }
    finally { setBusy(false); }
  }

  function preview(nextLook, original) {
    setLook(nextLook);
    setShowOriginal(original);
    rendererRef.current?.setPhotoLook(nextLook, original);
  }

  function renderSlider(name, label) {
    const id = `${sliderId}-${name}`;
    return <label className='photo-slider' htmlFor={id}>
      <span>{label}</span>
      <span className='photo-slider-value' aria-hidden='true'>{look[name]} %</span>
      <input id={id} type='range' min={PHOTO_LOOK_LIMITS[name].min} max={PHOTO_LOOK_LIMITS[name].max}
        step='5' value={look[name]} aria-valuetext={`${look[name]} %`} disabled={busy}
        onChange={event => preview({ ...look, [name]: Number(event.target.value) }, false)} />
    </label>;
  }

  return <div className='photography'>
    <button className='photo-toggle' aria-expanded={open} onClick={() => setOpen(!open)}>Cosmic Photography</button>
    {open && <section aria-label='Cosmic Photography' className='photo-panel'>
      <fieldset className='photo-look' disabled={busy}>
        <legend>Rendu</legend>
        {renderSlider('filamentBrightness', 'Luminosité des filaments')}
        {renderSlider('pointSize', 'Taille des points')}
        <div className='photo-compare' role='group' aria-label='Comparaison du rendu'>
          <button type='button' aria-pressed={showOriginal} onClick={() => preview(look, true)}>Avant</button>
          <button type='button' aria-pressed={!showOriginal} onClick={() => preview(look, false)}>Après</button>
        </div>
        <p className='photo-note'>100 % correspond au rendu d’origine. Le PNG reprend la version affichée.</p>
      </fieldset>
      <button disabled={busy} onClick={() => { setWidth(RETINA.width); setHeight(RETINA.height); }}>Mac Retina — 3456 × 2234</button>
      <button disabled={busy} onClick={() => { setWidth(PRINT_90_60.width); setHeight(PRINT_90_60.height); }}>Tirage 90 × 60 cm à 300 ppp</button>
      <div className='photo-dimensions'>
        <label>Largeur (px)<input type='number' min='1' step='1' value={width} disabled={busy} onChange={e => setWidth(e.target.value)} /></label>
        <label>Hauteur (px)<input type='number' min='1' step='1' value={height} disabled={busy} onChange={e => setHeight(e.target.value)} /></label>
      </div>
      <p className='photo-note'>Une composition restaurée garde son format d’origine. Un autre format ajoute des marges noires pour conserver toute la composition. Les repères astronomiques activés restent visibles.</p>
      <button disabled={busy} onClick={() => run(async r => {
        const controller = new AbortController();
        exportRef.current = controller;
        try {
          const blob = await r.exportPNG({ width: Number(width), height: Number(height),
            signal: controller.signal,
            onProgress: progress => setMessage(`Export par tuiles · ${Math.round(progress * 100)} %`) });
          controller.signal.throwIfAborted();
          downloadBlob(blob, `Hollved-${width}x${height}.png`);
          setMessage('PNG prêt.');
        } finally {
          exportRef.current = null;
        }
      })}>{busy ? 'Préparation…' : 'Exporter le PNG'}</button>
      {busy && exportRef.current && <button onClick={() => exportRef.current?.abort()}>Annuler l’export</button>}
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
          const restoredLook = r.restoreComposition(await file.text());
          setLook(restoredLook);
          setShowOriginal(false);
          setMessage('Composition restaurée.');
        });
      }} />
      <p role='status' aria-live='polite'>{message}</p>
    </section>}
  </div>;
}
