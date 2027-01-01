import { useEffect, useRef, useState } from 'react';
import * as exifr from 'exifr';
import { difference } from './difference';
import { chooseBattle, startBattle } from './battle';
import { interpretSourceTypes, sourceTypesFromXmp } from './provenance';
import C2paInspection from './C2paInspection';

type Photo = { id: string; file: File; url: string; preview: string; width: number; height: number; shortlisted: boolean };
type Mode = 'select' | 'compare' | 'inspect' | 'battle';
type View = 'slider' | 'side' | 'toggle' | 'difference';

function reconcileSelection(photos: Photo[], previous: {a: string; b: string}) {
  const ids = photos.map(photo => photo.id);
  const a = ids.includes(previous.a) ? previous.a : ids.find(id => id !== previous.b) || ids[0] || '';
  const b = ids.includes(previous.b) && previous.b !== a ? previous.b : ids.find(id => id !== a) || '';
  return {a, b};
}

function Difference({ a, b, threshold, opacity }: { a: Photo; b: Photo; threshold: number; opacity: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let cancelled = false;
    setError('');
    async function draw() {
      try {
        const [ia, ib] = await Promise.all([a, b].map(async p => { const image = new Image(); image.src = p.preview; await image.decode(); return image; }));
        if (cancelled || !ref.current) return;
        const scale = Math.min(1, 1000 / Math.max(a.width, a.height));
        const canvas = ref.current;
        canvas.width = Math.max(1, Math.round(a.width * scale)); canvas.height = Math.max(1, Math.round(a.height * scale));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Canvas unavailable');
        ctx.drawImage(ia, 0, 0, canvas.width, canvas.height);
        const first = ctx.getImageData(0, 0, canvas.width, canvas.height);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(ib, 0, 0, canvas.width, canvas.height);
        const second = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const pixels = difference(first.data, second.data, threshold);
        const overlay = document.createElement('canvas'); overlay.width = canvas.width; overlay.height = canvas.height;
        const overlayContext = overlay.getContext('2d'); if (!overlayContext) throw new Error('Canvas unavailable');
        overlayContext.putImageData(new ImageData(pixels, canvas.width, canvas.height), 0, 0);
        ctx.globalAlpha = opacity / 100; ctx.drawImage(overlay, 0, 0); ctx.globalAlpha = 1;
      } catch { if (!cancelled) setError('Unable to calculate the difference for these images.'); }
    }
    void draw(); return () => { cancelled = true; };
  }, [a, b, threshold, opacity]);
  if (a.width !== b.width || a.height !== b.height) return <p className="notice">Images have different dimensions. Align and export matching dimensions before calculating a difference; cropping or position may differ even when dimensions match.</p>;
  return <>{error && <p role="alert">{error}</p>}<canvas ref={ref} aria-label="Pixel difference visualization" /></>;
}

export default function App() {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const photosRef = useRef<Photo[]>([]);
  const importQueue = useRef<File[][]>([]);
  const processingImports = useRef(false);
  const [importing, setImporting] = useState(false);
  const [selection, setSelection] = useState({a:'', b:''}); const {a, b} = selection; const [winner, setWinner] = useState('');
  const [mode, setMode] = useState<Mode>('select'); const [view, setView] = useState<View>('slider');
  const [battle, setBattle] = useState(() => startBattle([]));
  const [fraction, setFraction] = useState(50); const [toggle, setToggle] = useState(false);
  const [zoom, setZoom] = useState(1); const [pan, setPan] = useState({ x: 0, y: 0 });
  const drag = useRef<{x: number; y: number; px: number; py: number} | null>(null);
  useEffect(() => { drag.current = null; }, [mode, view]);
  const [threshold, setThreshold] = useState(0); const [opacity, setOpacity] = useState(100);
  const [message, setMessage] = useState(''); const [metadataState, setMetadata] = useState<{state: string; photoId: string; fields?: Record<string, unknown>}>({state: 'idle', photoId: ''});
  const detector = useRef<Worker | null>(null);
  const [detection, setDetection] = useState<{state: string; message?: string; result?: {label: string; score: number}[]}>({state:'idle'});
  const A = photos.find(p => p.id === a); const B = photos.find(p => p.id === b); const selected = photos.find(p => p.id === winner);
  const metadata = metadataState.photoId === A?.id ? metadataState : {state: 'loading', fields: undefined};
  const champion = photos.find(p => p.id === battle.champion); const challenger = photos[battle.challenger];
  const sourceTypes = typeof metadata.fields?.xmp === 'string' ? sourceTypesFromXmp(metadata.fields.xmp) : [];
  const findings = sourceTypes ? interpretSourceTypes(sourceTypes) : [];
  useEffect(() => { photosRef.current = photos; }, [photos]);
  useEffect(() => () => { photosRef.current.forEach(p => { URL.revokeObjectURL(p.url); if (p.preview !== p.url) URL.revokeObjectURL(p.preview); }); }, []);
  useEffect(() => { detector.current?.terminate(); detector.current = null; setDetection({state:'idle'}); return () => { detector.current?.terminate(); detector.current = null; }; }, [A?.id]);
  useEffect(() => {
    if (!A || mode !== 'inspect') return;
    if (A.file.type === 'image/webp') { setMetadata({state:'unsupported', photoId:A.id}); return; }
    let cancelled = false; setMetadata({state: 'loading', photoId: A.id});
    exifr.parse(A.file, { tiff: true, exif: true, gps: false, xmp: {parse: false}, iptc: true, translateValues: false, reviveValues: false, mergeOutput: false }).then(fields => {
      if (!cancelled) setMetadata(fields && Object.keys(fields).length ? {state: 'found', fields, photoId: A.id} : {state: 'missing', photoId: A.id});
    }).catch(() => { if (!cancelled) setMetadata({state: 'error', photoId: A.id}); });
    return () => { cancelled = true; };
  }, [A?.id, mode]);
  async function addFiles(files: File[]) {
    const added: Photo[] = []; const errors: string[] = [];
    for (const file of files) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { errors.push(`${file.name}: unsupported format`); continue; }
      let url = ''; let preview = '';
      try {
        url = URL.createObjectURL(file);
        const image = new Image(); image.src = url; await image.decode();
        preview = url;
        const scale = Math.min(1, 2048 / Math.max(image.naturalWidth, image.naturalHeight));
        if (scale < 1) {
          const canvas = document.createElement('canvas'); canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
          const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas unavailable');
          ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
          const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/png'));
          if (!blob) throw new Error('Preview unavailable'); preview = URL.createObjectURL(blob);
        }
        added.push({id: crypto.randomUUID(), file, url, preview, width: image.naturalWidth, height: image.naturalHeight, shortlisted: false});
      }
      catch { if (url) URL.revokeObjectURL(url); if (preview && preview !== url) URL.revokeObjectURL(preview); errors.push(`${file.name}: could not decode`); }
    }
    const next = [...photosRef.current, ...added]; photosRef.current = next; setPhotos(next);
    if (added.length) setBattle(startBattle(next.map(p => p.id)));
    setSelection(previous => reconcileSelection(next, previous));
    return errors;
  }
  function enqueueFiles(files: FileList | null) {
    const batch = Array.from(files ?? []);
    if (!batch.length) return;
    importQueue.current.push(batch);
    if (processingImports.current) return;
    processingImports.current = true; setImporting(true); setMessage('');
    void (async () => {
      const errors: string[] = [];
      try {
        while (importQueue.current.length) {
          const next = importQueue.current.shift()!;
          try { errors.push(...await addFiles(next)); }
          catch { errors.push('A photo batch could not be imported.'); }
          if (errors.length) setMessage(errors.join(' · '));
        }
      } finally { processingImports.current = false; setImporting(false); }
    })();
  }
  function remove(id: string) {
    const photo = photosRef.current.find(p => p.id === id); if (photo) { URL.revokeObjectURL(photo.url); if (photo.preview !== photo.url) URL.revokeObjectURL(photo.preview); }
    const next = photosRef.current.filter(p => p.id !== id); photosRef.current = next; setPhotos(next);
    setBattle(startBattle(next.map(p => p.id)));
    setSelection(previous => reconcileSelection(next, previous));
    if (winner === id) setWinner('');
  }
  function assign(id: string, side: 'a' | 'b') {
    setSelection(previous => side === 'a' ? {a:id, b:previous.b === id ? previous.a : previous.b} : {a:previous.a === id ? previous.b : previous.a, b:id});
  }
  function choosePhoto(id: string) {
    const next = chooseBattle(battle, photos.map(p => p.id), id);
    setBattle(next);
    if (next !== battle && next.done && next.champion) setWinner(next.champion);
  }
  function analyze() {
    if (!A) return;
    detector.current?.terminate();
    const worker = new Worker(new URL('./detector.worker.ts', import.meta.url), {type:'module'}); detector.current = worker;
    setDetection({state:'running', message:'Preparing model…'});
    worker.onmessage = event => {
      const data = event.data;
      if (data.type === 'progress') {
        const p = data.progress;
        setDetection({state:'running', message: p.status === 'progress' ? `Downloading ${p.file || 'model'}: ${Math.round(p.progress || 0)}%` : `Preparing model: ${p.status}`});
      } else if (data.type === 'status') setDetection({state:'running', message:data.message});
      else if (data.type === 'result') { setDetection({state:'done', result:data.result}); worker.terminate(); detector.current = null; }
      else if (data.type === 'error') { setDetection({state:'error', message:data.message}); worker.terminate(); detector.current = null; }
    };
    worker.onerror = () => { setDetection({state:'error', message:'The browser could not start the detector worker.'}); worker.terminate(); detector.current = null; };
    worker.postMessage(A.file);
  }
  const transform = `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`;
  const image = (p: Photo, extra = '') => <img className={extra} src={p.preview} alt={p.file.name} draggable={false} style={mode === 'compare' ? {transform} : undefined} />;
  function slideAt(e: React.PointerEvent<HTMLDivElement>) { const rect = e.currentTarget.getBoundingClientRect(); setFraction(Math.max(0, Math.min(100, (e.clientX - rect.left) / rect.width * 100))); }
  function stagePointerDown(e: React.PointerEvent<HTMLDivElement>) { if (mode !== 'compare' || view === 'difference') return; if (view === 'slider' && zoom === 1) { e.currentTarget.setPointerCapture(e.pointerId); slideAt(e); } else if (zoom > 1) { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }; } }
  function stagePointerMove(e: React.PointerEvent<HTMLDivElement>) { if (mode !== 'compare' || view === 'difference') return; if (drag.current) setPan({ x: drag.current.px + e.clientX - drag.current.x, y: drag.current.py + e.clientY - drag.current.y }); else if (e.currentTarget.hasPointerCapture(e.pointerId) && view === 'slider' && zoom === 1) slideAt(e); }
  return <>
    <header><div><h1>FrameCheck<span>.</span></h1><p>Choose the best shot. See what changed.</p></div><label className="import">+ Import photos<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e => { enqueueFiles(e.target.files); e.target.value = ''; }} /></label></header>
    <main><nav aria-label="Workspace">{(['select','compare','inspect','battle'] as Mode[]).map(m => <button key={m} className={mode === m ? 'active' : ''} aria-pressed={mode === m} onClick={() => setMode(m)}>{m[0].toUpperCase()+m.slice(1)}</button>)}</nav>
      {message && <p role="alert" className="notice">{message}</p>}
      {importing && <p role="status" className="notice">Importing selected photos…</p>}
      <div className="layout"><section className="workspace">
        <div className="section-heading"><div><p className="eyebrow">YOUR WORKSPACE</p><h2>{mode === 'select' ? 'Find your favorite' : mode === 'compare' ? 'Compare photos' : mode === 'battle' ? 'Photo Battle' : 'Inspect the evidence'}</h2></div><span className="local">● Photos stay on this device</span></div>
        {mode === 'compare' && <div className="toolbar" aria-label="Comparison mode">{([['slider','Slider'],['side','Side by side'],['toggle','Toggle'],['difference','Difference']] as [View,string][]).map(([v,label]) => <button key={v} className={view === v ? 'active' : ''} aria-pressed={view === v} onClick={() => setView(v)}>{label}</button>)}<button disabled={!A || !B} onClick={() => setSelection(previous => ({a:previous.b, b:previous.a}))}>Swap A/B</button></div>}
        {!A ? <div className="empty"><div className="empty-icon">▧</div><h3>Your photos, your call.</h3><p>Import JPEG, PNG or WebP photos to start choosing. HEIC is not supported.</p></div> : mode === 'battle' && photos.length < 2 ? <div className="empty"><h3>Import another photo to start a battle</h3><p>Choose your favorite in each round.</p></div> : mode === 'compare' && !B ? <div className="empty"><h3>Choose another photo</h3><p>Import at least two images and assign them A and B below.</p></div> : <div className={'stage ' + ((mode === 'compare' && view === 'side') || (mode === 'battle' && !battle.done) ? 'side ' : '') + (mode === 'compare' && view !== 'difference' && (zoom > 1 || view === 'slider') ? 'gesture' : '')} onPointerDown={stagePointerDown} onPointerMove={stagePointerMove} onPointerUp={() => {drag.current = null;}} onPointerCancel={() => {drag.current = null;}}>
          {mode === 'battle' ? champion && (battle.done ? <img src={champion.preview} alt={champion.file.name} /> : challenger && <><div className="pane"><img src={champion.preview} alt={champion.file.name} /><span>Current pick</span></div><div className="pane"><img src={challenger.preview} alt={challenger.file.name} /><span>Challenger</span></div></>) : mode !== 'compare' ? image(A) : B && (view === 'side' ? <><div className="pane">{image(A)}<span>A</span></div><div className="pane">{image(B)}<span>B</span></div></> : view === 'slider' ? <><div className="layer">{image(B)}</div><div className="layer" style={{clipPath:`inset(0 ${100-fraction}% 0 0)`}}>{image(A)}</div><div className="divider" style={{left:`${fraction}%`}} /></> : view === 'toggle' ? image(toggle ? B : A) : <Difference a={A} b={B} threshold={threshold} opacity={opacity} />)}
        </div>}
        {mode === 'battle' && photos.length > 1 && champion && <div className="controls battle-controls" aria-live="polite">{battle.done ? <><p>Battle complete. Winner: {champion.file.name}</p><button onClick={() => setBattle(startBattle(photos.map(p => p.id)))}>Restart battle</button></> : challenger && <><p>Round {battle.challenger} of {photos.length - 1} · Choose the photo you prefer.</p><button onClick={() => choosePhoto(champion.id)}>Choose current pick: {champion.file.name}</button><button onClick={() => choosePhoto(challenger.id)}>Choose challenger: {challenger.file.name}</button></>}</div>}
        {A && mode === 'compare' && B && <div className="controls">
          {view === 'slider' && <label>Reveal A / B <input aria-label="A/B comparison slider" type="range" min="0" max="100" value={fraction} onChange={e => setFraction(+e.target.value)} /></label>}
          {view === 'toggle' && <button onClick={() => setToggle(!toggle)}>Showing {toggle ? 'B' : 'A'} · switch to {toggle ? 'A' : 'B'}</button>}
          {view === 'difference' ? <><label>Threshold <input type="range" min="0" max="100" value={threshold} onChange={e => setThreshold(+e.target.value)} /> {threshold}</label><label>Difference opacity <input type="range" min="0" max="100" value={opacity} onChange={e => setOpacity(+e.target.value)} /> {opacity}%</label><p>Alpha-weighted color and transparency differences at up to 1000 pixels on the longest side. Dark means similar. Cropping, lighting, compression, retouching or AI can cause differences; this is not an AI mask. Alignment is not verified.</p></> : <><label>Zoom <input type="range" min="1" max="4" step="0.1" value={zoom} onChange={e => {setZoom(+e.target.value); if (+e.target.value === 1) setPan({x:0,y:0});}} /> {zoom.toFixed(1)}×</label><button onClick={() => {setZoom(1);setPan({x:0,y:0});}}>Reset view</button>{zoom > 1 && <div className="actions" aria-label="Pan image">{([['←',20,0],['→',-20,0],['↑',0,20],['↓',0,-20]] as [string,number,number][]).map(([label,x,y]) => <button key={label} aria-label={`Pan ${label}`} onClick={() => setPan(p => ({x:p.x+x,y:p.y+y}))}>{label}</button>)}</div>}<p>Drag to pan when zoomed. A and B share the same view. Images are fitted without stretching; alignment is not verified.</p></>}
        </div>}
        {mode === 'inspect' && A && <div className="inspection"><h3>Declared provenance</h3>{metadata.state === 'found' && <>{sourceTypes === null ? <p role="alert">XMP could not be parsed; its declarations are unknown.</p> : findings.length ? <ul>{findings.map(f => <li key={f.value}><strong>{f.kind}</strong><br />Source: {f.source}<br />Value: {f.value}</li>)}</ul> : <p>No recognized generative AI declaration found. Missing or unrecognized declarations do not establish origin.</p>}<p>These are claims in the file, not verified evidence of how it was made.</p></>}<h3>Metadata from original file</h3>{metadata.state === 'loading' && <p>Reading metadata…</p>}{(metadata.state === 'missing' || (metadata.fields && !Object.keys(metadata.fields).some(key => /^(ifd0|exif|xmp|iptc)$/i.test(key)))) && <p>No readable EXIF, XMP or IPTC fields found. Missing metadata is not evidence of AI.</p>}{metadata.state === 'unsupported' && <p>Metadata inspection is not supported for WebP files.</p>}{metadata.state === 'error' && <p role="alert">Metadata could not be parsed.</p>}{metadata.fields && <dl>{Object.entries(metadata.fields).map(([key,value]) => <div key={key}><dt>{key}</dt><dd>{typeof value === 'object' ? JSON.stringify(value) : String(value)}</dd></div>)}</dl>}<C2paInspection key={A.id} file={A.file} /><h3>AI image detector</h3><p>Optional local analysis downloads approximately 15 MB of model weights from Hugging Face on first use. Your photo is processed on this device. Scores are model outputs, not calibrated probabilities or proof of origin; edits and unfamiliar images can mislead it.</p><p>Model: ai-image-detect-distilled-ONNX · revision 7f067e2 · WASM</p>{detection.state === 'running' ? <><p role="status">{detection.message}</p><button onClick={() => {detector.current?.terminate(); detector.current = null; setDetection({state:'idle'});}}>Cancel analysis</button></> : <button onClick={analyze}>{detection.state === 'error' ? 'Retry analysis' : 'Analyze locally'}</button>}{detection.state === 'error' && <p role="alert">Analysis unavailable: {detection.message}</p>}{detection.result && <ul>{detection.result.map(item => <li key={item.label}>{item.label}: {item.score.toFixed(4)}</li>)}</ul>}</div>}
        <div className="session-heading"><div><p className="eyebrow">YOUR SESSION</p><h2>Photos <small>{photos.length}</small></h2></div><p>Choose A and B to compare</p></div>
        <div className="grid">{photos.map(p => <article className="card" key={p.id}><button className="thumb" onClick={() => assign(p.id,'a')} aria-label={`Select ${p.file.name} as A`}><img src={p.preview} alt="" /></button><div className="card-body"><strong title={p.file.name}>{p.file.name}</strong><small>{p.width} × {p.height}</small><div className="actions"><button className={a === p.id ? 'active' : ''} aria-pressed={a === p.id} onClick={() => assign(p.id,'a')} aria-label={`Assign ${p.file.name} as A`}>A</button><button className={b === p.id ? 'active' : ''} aria-pressed={b === p.id} disabled={photos.length < 2} onClick={() => assign(p.id,'b')} aria-label={`Assign ${p.file.name} as B`}>B</button><button aria-pressed={p.shortlisted} onClick={() => setPhotos(old => old.map(item => item.id === p.id ? {...item, shortlisted: !item.shortlisted} : item))}>{p.shortlisted ? '★ Saved' : '☆ Save'}</button><button onClick={() => remove(p.id)} aria-label={`Remove ${p.file.name}`}>×</button></div><button className={winner === p.id ? 'active full' : 'full'} aria-pressed={winner === p.id} onClick={() => setWinner(p.id)}>{winner === p.id ? 'Winner ✓' : 'Choose winner'}</button></div></article>)}</div>
      </section><aside><p className="eyebrow">DECISION PANEL</p><h2>Your picks</h2><div className="pick"><span>PHOTO A</span><strong>{A?.file.name || 'Not selected'}</strong></div><div className="pick"><span>PHOTO B</span><strong>{B?.file.name || 'Not selected'}</strong></div><div className="pick"><span>WINNER</span><strong>{selected?.file.name || 'Not selected'}</strong></div>{selected && <a className="download" href={selected.url} download={selected.file.name}>Download original ↓</a>}<p className="aside-note">Your original file is exported unchanged. Images stay in this browser session and are cleared when you leave.</p></aside></div>
    </main><footer>Private by design · No uploads · No account</footer>
  </>;
}
