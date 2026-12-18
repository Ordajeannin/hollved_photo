import { useEffect, useId, useRef, useState } from 'react';
import appEvents from './service/appEvents.js';
import colorToCSS from './utils/tracerColor.js';
import { RETINA, PRINT_90_60, DEFAULT_PHOTO_LOOK, PHOTO_LOOK_LIMITS,
  CATALOGUE_BRIGHTNESS, catalogueBrightness, downloadBlob, isPrintSize } from './render/photography.mjs';

export default function Photography({ rendererRef }) {
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState(RETINA.width);
  const [height, setHeight] = useState(RETINA.height);
  const [printFraming, setPrintFraming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [look, setLook] = useState(DEFAULT_PHOTO_LOOK);
  const [catalogues, setCatalogues] = useState([]);
  const [showOriginal, setShowOriginal] = useState(false);
  const sliderId = useId();
  const fileRef = useRef(null);
  const exportRef = useRef(null);

  useEffect(() => {
    appEvents.tracerRangesReady.on(setCatalogues);
    return () => appEvents.tracerRangesReady.off(setCatalogues);
  }, []);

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

  function setCatalogueBrightness(id, value) {
    const brightness = { ...look.catalogueBrightness, [id]: value };
    if (value === CATALOGUE_BRIGHTNESS.neutral) delete brightness[id];
    const nextLook = { ...look, catalogueBrightness: brightness };
    if (!Object.keys(brightness).length) delete nextLook.catalogueBrightness;
    preview(nextLook, false);
  }

  function setPrintPreview(enabled) {
    setPrintFraming(enabled);
    rendererRef.current?.setPrintFraming(enabled);
    if (enabled) {
      setWidth(PRINT_90_60.width);
      setHeight(PRINT_90_60.height);
    }
  }

  function selectExportSize(nextWidth, nextHeight) {
    setWidth(nextWidth);
    setHeight(nextHeight);
    if (printFraming && !isPrintSize(Number(nextWidth), Number(nextHeight))) setPrintPreview(false);
  }

  function renderSlider(name, label, value, { min, max }, onChange) {
    const id = `${sliderId}-${name}`;
    return <label key={name} className='photo-slider' htmlFor={id}>
      <span>{label}</span>
      <span className='photo-slider-value' aria-hidden='true'>{value} %</span>
      <input id={id} type='range' min={min} max={max} step='5' value={value}
        aria-valuetext={`${value} %`} onChange={event => onChange(Number(event.target.value))} />
    </label>;
  }

  return <div className='photography'>
    <button className='photo-toggle' aria-expanded={open} onClick={() => setOpen(!open)}>Cosmic Photography</button>
    {open && <section aria-label='Cosmic Photography' className='photo-panel'>
      <fieldset className='photo-look' disabled={busy}>
        <legend>Rendu</legend>
        {renderSlider('filamentBrightness', 'Luminosité des filaments', look.filamentBrightness,
          PHOTO_LOOK_LIMITS.filamentBrightness, value => preview({ ...look, filamentBrightness: value }, false))}
        {renderSlider('pointSize', 'Taille des points', look.pointSize,
          PHOTO_LOOK_LIMITS.pointSize, value => preview({ ...look, pointSize: value }, false))}
        {catalogues.length > 0 && <details className='photo-catalogues'>
          <summary>Luminosité par catalogue</summary>
          {catalogues.map(({ id, name, color }, index) => renderSlider(`catalogue-${index}`, <>
            <span className='photo-swatch' aria-hidden='true' style={{ backgroundColor: colorToCSS(color) }} />
            {name}
          </>, catalogueBrightness(look, id), CATALOGUE_BRIGHTNESS, value => setCatalogueBrightness(id, value)))}
        </details>}
        <div className='photo-compare' role='group' aria-label='Comparaison du rendu'>
          <button type='button' aria-pressed={showOriginal} onClick={() => preview(look, true)}>Avant</button>
          <button type='button' aria-pressed={!showOriginal} onClick={() => preview(look, false)}>Après</button>
        </div>
        <p className='photo-note'>100 % correspond au rendu d’origine. Le PNG reprend la version affichée.</p>
      </fieldset>
      <button disabled={busy} onClick={() => selectExportSize(RETINA.width, RETINA.height)}>Mac Retina — 3456 × 2234</button>
      <button disabled={busy} onClick={() => selectExportSize(PRINT_90_60.width, PRINT_90_60.height)}>Tirage 90 × 60 cm à 300 ppp</button>
      <button type='button' className='photo-frame-toggle' disabled={busy} aria-pressed={printFraming}
        onClick={() => setPrintPreview(!printFraming)}>Cadrer pour le tirage 90 × 60 cm</button>
      <div className='photo-dimensions'>
        <label>Largeur (px)<input type='number' min='1' step='1' value={width} disabled={busy} onChange={e => selectExportSize(e.target.value, height)} /></label>
        <label>Hauteur (px)<input type='number' min='1' step='1' value={height} disabled={busy} onChange={e => selectExportSize(width, e.target.value)} /></label>
      </div>
      <p className='photo-note'>{printFraming
        ? 'Le PNG reprend la zone à l’intérieur du cadre. Déplace la vue pour ajuster le tirage.'
        : 'Si le format diffère de la vue, des marges noires conservent toute la composition.'}</p>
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
          const restored = r.restoreComposition(await file.text());
          setLook(restored.look);
          setPrintFraming(restored.printFraming);
          if (restored.printFraming) {
            setWidth(PRINT_90_60.width);
            setHeight(PRINT_90_60.height);
          }
          setShowOriginal(false);
          setMessage('Composition restaurée.');
        });
      }} />
      <p role='status' aria-live='polite'>{message}</p>
    </section>}
  </div>;
}
