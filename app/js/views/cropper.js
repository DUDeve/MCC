// Crop and rotate a chart image before (or after) upload. Drag the corners or
// edges of the frame, or the frame itself. Rotation turns the image by 90°.
import { html, useState, useEffect, useRef, cls } from '../lib.js';
import { IconRotate } from '../icons.js';

const loadImage = async (blob) => {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  img.src = url;
  await img.decode();
  return { img, url };
};

const toBlob = (canvas, type) => new Promise((resolve, reject) =>
  canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image.'))), type, 0.92));

async function rotateBlob(blob, dir) {
  const { img, url } = await loadImage(blob);
  const c = document.createElement('canvas');
  c.width = img.naturalHeight;
  c.height = img.naturalWidth;
  const ctx = c.getContext('2d');
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((dir * Math.PI) / 2);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  URL.revokeObjectURL(url);
  return toBlob(c, blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png');
}

const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const MIN = 40; // image pixels

export function Cropper({ blob, name, onCancel, onApply }) {
  const [cur, setCur] = useState(blob);
  const [img, setImg] = useState(null);
  const [rect, setRect] = useState(null);
  const [box, setBox] = useState(null); // displayed image rectangle in the stage
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const stage = useRef(null);
  const drag = useRef(null);
  const rotated = useRef(false);

  useEffect(() => {
    let alive = true;
    let url = '';
    loadImage(cur).then((r) => {
      url = r.url;
      if (!alive) return;
      setImg(r.img);
      setRect({ x: 0, y: 0, w: r.img.naturalWidth, h: r.img.naturalHeight });
    }).catch((e) => setError(e.message));
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [cur]);

  // Where the image sits inside the stage (object-fit: contain).
  useEffect(() => {
    if (!img || !stage.current) return;
    const measure = () => {
      const W = stage.current.clientWidth, H = stage.current.clientHeight;
      const k = Math.min(W / img.naturalWidth, H / img.naturalHeight);
      const w = img.naturalWidth * k, h = img.naturalHeight * k;
      setBox({ k, x: (W - w) / 2, y: (H - h) / 2, w, h });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stage.current);
    return () => ro.disconnect();
  }, [img]);

  const startDrag = (mode) => (e) => {
    e.preventDefault();
    e.stopPropagation();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    drag.current = { mode, x: e.clientX, y: e.clientY, r: { ...rect }, id: e.pointerId };
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId || !box) return;
    e.preventDefault();
    const dx = (e.clientX - d.x) / box.k, dy = (e.clientY - d.y) / box.k;
    const W = img.naturalWidth, H = img.naturalHeight;
    let { x, y, w, h } = d.r;
    if (d.mode === 'move') {
      x = Math.max(0, Math.min(W - w, x + dx));
      y = Math.max(0, Math.min(H - h, y + dy));
    } else {
      let x2 = x + w, y2 = y + h;
      if (d.mode.includes('w')) x = Math.max(0, Math.min(x2 - MIN, x + dx));
      if (d.mode.includes('e')) x2 = Math.min(W, Math.max(x + MIN, x2 + dx));
      if (d.mode.includes('n')) y = Math.max(0, Math.min(y2 - MIN, y + dy));
      if (d.mode.includes('s')) y2 = Math.min(H, Math.max(y + MIN, y2 + dy));
      w = x2 - x; h = y2 - y;
    }
    setRect({ x, y, w, h });
  };
  const endDrag = () => { drag.current = null; };

  const rotate = async (dir) => {
    setBusy(true);
    try { rotated.current = true; setImg(null); setBox(null); setCur(await rotateBlob(cur, dir)); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const reset = () => img && setRect({ x: 0, y: 0, w: img.naturalWidth, h: img.naturalHeight });

  const apply = async () => {
    if (!img || !rect) return;
    const full = rect.x < 1 && rect.y < 1 && rect.w >= img.naturalWidth - 1 && rect.h >= img.naturalHeight - 1;
    if (full) { onApply(rotated.current ? cur : blob, false); return; }
    setBusy(true);
    try {
      const c = document.createElement('canvas');
      c.width = Math.round(rect.w);
      c.height = Math.round(rect.h);
      c.getContext('2d').drawImage(img, Math.round(rect.x), Math.round(rect.y), c.width, c.height, 0, 0, c.width, c.height);
      onApply(await toBlob(c, cur.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'), true);
    } catch (e) { setError(e.message); setBusy(false); }
  };

  const view = box && rect && {
    left: box.x + rect.x * box.k, top: box.y + rect.y * box.k, width: rect.w * box.k, height: rect.h * box.k,
  };

  return html`
    <div class="crop" role="dialog" aria-modal="true" aria-label=${`Crop ${name}`}>
      <div class="crop-bar">
        <div class="crop-title"><span class="kicker">Crop and rotate</span><b>${name}</b></div>
        <div class="row-end">
          <button type="button" class="btn btn-ghost btn-sm" onClick=${() => rotate(-1)} disabled=${busy} aria-label="Rotate left"><span class="flip">${IconRotate({ size: 18 })}</span> Left</button>
          <button type="button" class="btn btn-ghost btn-sm" onClick=${() => rotate(1)} disabled=${busy} aria-label="Rotate right">${IconRotate({ size: 18 })} Right</button>
          <button type="button" class="btn btn-ghost btn-sm" onClick=${reset} disabled=${busy}>Reset</button>
        </div>
      </div>
      <div class="crop-stage" ref=${stage} onPointerMove=${onMove} onPointerUp=${endDrag} onPointerCancel=${endDrag}>
        ${img && html`<img class="crop-img" src=${img.src} alt="" draggable="false" style=${box ? { left: box.x + 'px', top: box.y + 'px', width: box.w + 'px', height: box.h + 'px' } : { opacity: 0 }} />`}
        ${view && html`
          <div class="crop-box" style=${{ left: view.left + 'px', top: view.top + 'px', width: view.width + 'px', height: view.height + 'px' }}
            onPointerDown=${startDrag('move')}>
            ${HANDLES.map((hd) => html`<span class=${cls('crop-h', 'h-' + hd)} onPointerDown=${startDrag(hd)}></span>`)}
          </div>`}
        ${!img && !error && html`<div class="cv-msg">Loading…</div>`}
      </div>
      <div class="crop-bar">
        <span class="muted small">${rect ? `${Math.round(rect.w)} × ${Math.round(rect.h)} px` : ''}${error ? ' · ' + error : ''}</span>
        <div class="row-end">
          <button type="button" class="btn btn-ghost" onClick=${onCancel} disabled=${busy}>Cancel</button>
          <button type="button" class="btn btn-primary" onClick=${apply} disabled=${busy || !img}>${busy ? 'Working…' : 'Apply'}</button>
        </div>
      </div>
    </div>`;
}
