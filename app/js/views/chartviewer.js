// Chart viewer: the chart is drawn on a canvas that fills the view, so the
// page itself never scrolls. All gestures move or zoom the chart:
// - one finger / mouse drag: move (in the Move tool), two fingers: move and zoom
// - mouse wheel or trackpad pinch: zoom (no double tap zoom, by request)
// - Apple Pencil always draws with the selected drawing tool; once a Pencil
//   has been used, fingers only move and zoom (no accidental strokes).
// Markings are stored in image pixels per user and chart (only the user sees them).
import { html, useState, useEffect, useRef, cls } from '../lib.js';
import { chartBlob, getMarks, saveMarks } from '../api.js';
import { IconHand, IconPen, IconMarker, IconLine, IconText, IconEraser, IconUndo, IconRedo, IconTrash, IconPlus, IconMinus, IconRotate } from '../icons.js';

const TOOLS = [
  ['move', 'Move and zoom', IconHand], ['pen', 'Pen', IconPen], ['hl', 'Highlighter', IconMarker],
  ['line', 'Straight line', IconLine], ['text', 'Text', IconText], ['erase', 'Eraser (tap a marking)', IconEraser],
];
const COLORS = [['#E5343B', 'Red'], ['#1E6FE0', 'Blue'], ['#14965A', 'Green'], ['#F2B600', 'Yellow'], ['#111111', 'Black']];
const WIDTH = { pen: 3, hl: 22, line: 3 }; // in screen pixels when drawn
const TEXT_PX = 18;
const MAX_SCALE = 16;

let lastTool = 'move';
let lastColor = COLORS[0][0];

const scaleOf = (M) => Math.hypot(M.a, M.b);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

function drawMark(ctx, m) {
  ctx.save();
  if (m.type === 'text') {
    const lines = String(m.text).split('\n');
    ctx.font = `600 ${m.size}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.lineJoin = 'round';
    ctx.lineWidth = m.size * 0.28;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)';
    ctx.fillStyle = m.color;
    lines.forEach((l, i) => {
      ctx.strokeText(l, m.pts[0][0], m.pts[0][1] + i * m.size * 1.2);
      ctx.fillText(l, m.pts[0][0], m.pts[0][1] + i * m.size * 1.2);
    });
  } else {
    const pts = m.pts;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = m.w;
    ctx.strokeStyle = m.color;
    if (m.type === 'hl') { ctx.globalAlpha = 0.38; ctx.globalCompositeOperation = 'multiply'; }
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    if (pts.length === 1) ctx.lineTo(pts[0][0] + 0.01, pts[0][1]);
    else if (pts.length === 2) ctx.lineTo(pts[1][0], pts[1][1]);
    else {
      for (let i = 1; i < pts.length - 1; i++) {
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(last[0], last[1]);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function hitMark(m, ip, tol) {
  if (m.type === 'text') {
    const lines = String(m.text).split('\n');
    const w = Math.max(...lines.map((l) => l.length)) * m.size * 0.62;
    const h = lines.length * m.size * 1.2;
    const [x, y] = m.pts[0];
    return ip[0] >= x - tol && ip[0] <= x + w + tol && ip[1] >= y - tol && ip[1] <= y + h + tol;
  }
  const r = m.w / 2 + tol;
  if (m.pts.length === 1) return Math.hypot(ip[0] - m.pts[0][0], ip[1] - m.pts[0][1]) <= r;
  for (let i = 1; i < m.pts.length; i++) if (segDist(ip, m.pts[i - 1], m.pts[i]) <= r) return true;
  return false;
}

export function ChartViewer({ chart, userId, left }) {
  const wrap = useRef(null);
  const canvas = useRef(null);
  const s = useRef(null);
  if (!s.current) {
    s.current = { M: new DOMMatrix(), rot: 0, fitK: 1, img: null, marks: [], undo: [], cur: null, ptrs: new Map(),
      redo: [], drawId: null, g: null, penSeen: false, fitted: false, W: 0, H: 0, dpr: 1, lastTap: null, raf: 0, saveTimer: 0, dirty: false };
  }
  const [tool, setToolState] = useState(lastTool);
  const [color, setColorState] = useState(lastColor);
  const [ui, setUi] = useState({ loading: true, error: '', status: '', canUndo: false, canRedo: false, count: 0, zoom: 100 });
  const [palette, setPalette] = useState(false);
  const toolRef = useRef(tool);
  const colorRef = useRef(color);
  toolRef.current = tool;
  colorRef.current = color;
  const setTool = (t) => { lastTool = t; setToolState(t); };
  const setColor = (c) => { lastColor = c; setColorState(c); setPalette(false); if (toolRef.current === 'move' || toolRef.current === 'erase') setTool('pen'); };

  const st = s.current;

  // ---- drawing --------------------------------------------------------
  function paint() {
    st.raf = 0;
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0B0F14';
    ctx.fillRect(0, 0, c.width, c.height);
    if (!st.img) return;
    const D = new DOMMatrix().scale(st.dpr).multiply(st.M);
    ctx.setTransform(D.a, D.b, D.c, D.d, D.e, D.f);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(st.img, 0, 0);
    for (const m of st.marks) drawMark(ctx, m);
    if (st.cur) drawMark(ctx, st.cur);
  }
  const draw = () => { if (!st.raf) st.raf = requestAnimationFrame(paint); };
  let zoomRaf = 0;
  const showZoom = () => {
    if (zoomRaf) return;
    zoomRaf = requestAnimationFrame(() => { zoomRaf = 0; setUi((u) => ({ ...u, zoom: Math.round((scaleOf(st.M) / st.fitK) * 100) })); });
  };

  function fit() {
    const { img, W, H, rot } = st;
    if (!img || !W || !H) return;
    const turned = rot % 180 !== 0;
    const iw = turned ? img.height : img.width;
    const ih = turned ? img.width : img.height;
    const k = Math.min(W / iw, H / ih) * 0.97;
    st.M = new DOMMatrix().translate(W / 2, H / 2).rotate(rot).scale(k).translate(-img.width / 2, -img.height / 2);
    st.fitK = k;
    st.fitted = true;
    draw();
    showZoom();
  }

  // Keep the chart on screen (like a photo or PDF viewer): an edge can move up
  // to the edge of the view but not further; a side that is smaller than the
  // view stays centred.
  function clamp() {
    const { img, W, H } = st;
    if (!img || !W || !H) return;
    const pts = [[0, 0], [img.width, 0], [0, img.height], [img.width, img.height]]
      .map(([x, y]) => st.M.transformPoint(new DOMPoint(x, y)));
    const minX = Math.min(...pts.map((q) => q.x)), maxX = Math.max(...pts.map((q) => q.x));
    const minY = Math.min(...pts.map((q) => q.y)), maxY = Math.max(...pts.map((q) => q.y));
    const fix = (min, max, size) => (max - min <= size ? size / 2 - (min + max) / 2 : min > 0 ? -min : max < size ? size - max : 0);
    const dx = fix(minX, maxX, W), dy = fix(minY, maxY, H);
    if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) st.M = new DOMMatrix().translate(dx, dy).multiply(st.M);
  }
  function apply(A) { st.M = A.multiply(st.M); clamp(); draw(); }
  function zoomAt(p, f) {
    const k = scaleOf(st.M);
    const nk = Math.max(st.fitK, Math.min(MAX_SCALE, k * f));
    if (nk <= st.fitK * 1.001) { fit(); return; } // 100 % = whole chart, centred
    const ff = nk / k;
    apply(new DOMMatrix().translate(p.x, p.y).scale(ff).translate(-p.x, -p.y));
    showZoom();
  }
  const center = () => ({ x: st.W / 2, y: st.H / 2 });
  function rotate() {
    st.rot = (st.rot + 90) % 360;
    const c = center();
    apply(new DOMMatrix().translate(c.x, c.y).rotate(90).translate(-c.x, -c.y));
  }

  // ---- markings and saving -----------------------------------------
  function flushSave() {
    clearTimeout(st.saveTimer);
    if (!st.dirty) return;
    st.dirty = false;
    const marks = st.marks;
    saveMarks(userId, chart.id, marks)
      .then((where) => setUi((u) => ({ ...u, status: where === 'local' ? 'local' : 'saved' })))
      .catch((e) => setUi((u) => ({ ...u, status: 'error:' + e.message })));
  }
  function changed() {
    st.dirty = true;
    clearTimeout(st.saveTimer);
    st.saveTimer = setTimeout(flushSave, 800);
    setUi((u) => ({ ...u, status: 'saving', canUndo: st.undo.length > 0, canRedo: st.redo.length > 0, count: st.marks.length }));
    draw();
  }
  function commit(next) {
    st.undo.push(st.marks);
    if (st.undo.length > 100) st.undo.shift();
    st.redo = [];
    st.marks = next;
    changed();
  }
  function undo() {
    if (!st.undo.length) return;
    st.redo.push(st.marks);
    st.marks = st.undo.pop();
    changed();
  }
  function redo() {
    if (!st.redo.length) return;
    st.undo.push(st.marks);
    st.marks = st.redo.pop();
    changed();
  }
  function clearAll() {
    if (!st.marks.length || !confirm('Remove all your markings on this chart?')) return;
    commit([]);
  }

  const toImg = (p) => { const q = st.M.inverse().transformPoint(new DOMPoint(p.x, p.y)); return [q.x, q.y]; };

  function eraseAt(p) {
    const ip = toImg(p);
    const tol = 10 / scaleOf(st.M);
    for (let i = st.marks.length - 1; i >= 0; i--) {
      if (hitMark(st.marks[i], ip, tol)) { commit(st.marks.filter((_, j) => j !== i)); return; }
    }
  }

  function startDraw(p) {
    const t = toolRef.current;
    const k = scaleOf(st.M);
    const ip = toImg(p);
    const col = colorRef.current;
    if (t === 'pen' || t === 'hl') st.cur = { type: t, color: col, w: WIDTH[t] / k, pts: [ip] };
    else if (t === 'line') st.cur = { type: 'line', color: col, w: WIDTH.line / k, pts: [ip, ip] };
    else if (t === 'erase') eraseAt(p);
    else if (t === 'text') st.cur = null;
    draw();
  }
  function moveDraw(p) {
    const t = toolRef.current;
    if (t === 'erase') { eraseAt(p); return; }
    if (!st.cur) return;
    const ip = toImg(p);
    if (st.cur.type === 'line') st.cur.pts[1] = ip;
    else {
      const last = st.cur.pts[st.cur.pts.length - 1];
      if (Math.hypot(ip[0] - last[0], ip[1] - last[1]) * scaleOf(st.M) >= 1.5) st.cur.pts.push(ip);
    }
    draw();
  }
  function endDraw(p, cancelled) {
    const t = toolRef.current;
    const cur = st.cur;
    st.cur = null;
    if (cancelled) { draw(); return; }
    if (t === 'text') {
      const ip = toImg(p);
      const text = prompt('Text on the chart:');
      if (text && text.trim()) commit([...st.marks, { type: 'text', color: colorRef.current, size: TEXT_PX / scaleOf(st.M), pts: [ip], text: text.trim() }]);
      return;
    }
    if (cur) {
      const r = cur.pts.map((q) => q.map((v) => Math.round(v * 10) / 10));
      commit([...st.marks, { ...cur, pts: r }]);
    }
    draw();
  }

  // ---- pointer gestures --------------------------------------------
  const gesturePtrs = () => [...st.ptrs.entries()].filter(([id]) => id !== st.drawId).map(([, p]) => p);
  function resetGesture() {
    const g = gesturePtrs();
    st.g = g.length >= 2 ? { mid: mid(g[0], g[1]), dist: dist(g[0], g[1]) } : g.length === 1 ? { mid: { x: g[0].x, y: g[0].y }, dist: 0 } : null;
  }

  useEffect(() => {
    const c = canvas.current;
    const el = wrap.current;
    const pos = (e) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

    const down = (e) => {
      if (!st.img) return;
      e.preventDefault();
      try { c.setPointerCapture(e.pointerId); } catch { /* synthetic or finished pointer */ }
      const p = pos(e);
      st.ptrs.set(e.pointerId, { x: p.x, y: p.y, sx: p.x, sy: p.y, t: Date.now(), type: e.pointerType });
      if (e.pointerType === 'pen') st.penSeen = true;
      const drawing = toolRef.current !== 'move';
      const others = gesturePtrs().length - 1;
      const fingerMayDraw = e.pointerType === 'touch' && !st.penSeen && others === 0;
      const mouseMayDraw = e.pointerType === 'mouse' && e.button === 0;
      if (drawing && st.drawId === null && (e.pointerType === 'pen' || fingerMayDraw || mouseMayDraw)) {
        st.drawId = e.pointerId;
        startDraw(p);
        resetGesture();
        return;
      }
      if (st.drawId !== null && e.pointerType === 'touch') {
        const d = st.ptrs.get(st.drawId);
        if (d && d.type === 'touch') { endDraw(p, true); st.drawId = null; } // second finger: it is a pinch, not a stroke
        else if (d && d.type === 'pen') { st.ptrs.delete(e.pointerId); return; } // palm while writing
      }
      resetGesture();
    };

    const move = (e) => {
      const ptr = st.ptrs.get(e.pointerId);
      if (!ptr) return;
      e.preventDefault();
      const p = pos(e);
      ptr.x = p.x; ptr.y = p.y;
      if (e.pointerId === st.drawId) { moveDraw(p); return; }
      const g = gesturePtrs();
      if (!st.g || !g.length) return;
      if (g.length >= 2) {
        const m = mid(g[0], g[1]);
        const d = dist(g[0], g[1]);
        const k = scaleOf(st.M);
        let f = st.g.dist ? d / st.g.dist : 1;
        f = Math.max(st.fitK, Math.min(MAX_SCALE, k * f)) / k;
        apply(new DOMMatrix().translate(m.x, m.y).scale(f).translate(-st.g.mid.x, -st.g.mid.y));
        st.g = { mid: m, dist: d };
        showZoom();
      } else {
        apply(new DOMMatrix().translate(g[0].x - st.g.mid.x, g[0].y - st.g.mid.y));
        st.g = { mid: { x: g[0].x, y: g[0].y }, dist: 0 };
      }
    };

    const up = (e, cancelled = false) => {
      const ptr = st.ptrs.get(e.pointerId);
      if (!ptr) return;
      const p = pos(e);
      if (e.pointerId === st.drawId) {
        st.drawId = null;
        st.ptrs.delete(e.pointerId);
        endDraw(p, cancelled);
        resetGesture();
        return;
      }
      st.ptrs.delete(e.pointerId);
      resetGesture();
    };
    const upN = (e) => up(e);
    const cancel = (e) => up(e, true);

    // Mouse wheel and trackpad pinch in Chrome/Firefox/Edge (pinch arrives as
    // wheel with ctrlKey). Lines/pages are turned into pixels first.
    const wheel = (e) => {
      if (!st.img) return;
      e.preventDefault();
      const p = pos(e);
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      const f = Math.exp(-Math.max(-100, Math.min(100, dy)) * (e.ctrlKey ? 0.012 : 0.0018));
      zoomAt(p, f);
    };
    // Trackpad pinch in Safari on the Mac comes as gesture events with a scale.
    // On iPad the same events come with two-finger touches, which the pointer
    // handlers already use: then only block the page zoom.
    let gScale = 1;
    const touching = () => [...st.ptrs.values()].some((q) => q.type === 'touch');
    const gStart = (e) => { e.preventDefault(); gScale = 1; };
    const gChange = (e) => {
      e.preventDefault();
      if (!st.img || touching() || !e.scale) return;
      const r = c.getBoundingClientRect();
      const p = e.clientX ? { x: e.clientX - r.left, y: e.clientY - r.top } : center();
      zoomAt(p, e.scale / gScale);
      gScale = e.scale;
    };
    const noGesture = (e) => e.preventDefault(); // Safari page pinch

    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', upN);
    c.addEventListener('pointercancel', cancel);
    c.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('gesturestart', gStart);
    el.addEventListener('gesturechange', gChange);
    el.addEventListener('gestureend', noGesture);
    el.addEventListener('touchmove', noGesture, { passive: false });

    const ro = new ResizeObserver(() => {
      const W = el.clientWidth, H = el.clientHeight;
      if (!W || !H) return;
      const old = { W: st.W, H: st.H };
      st.W = W; st.H = H;
      st.dpr = Math.min(window.devicePixelRatio || 1, 3);
      c.width = Math.round(W * st.dpr);
      c.height = Math.round(H * st.dpr);
      c.style.width = W + 'px';
      c.style.height = H + 'px';
      if (!st.fitted || Math.abs(scaleOf(st.M) / st.fitK - 1) < 0.01) fit();
      else { apply(new DOMMatrix().translate((W - old.W) / 2, (H - old.H) / 2)); }
      paint();
    });
    ro.observe(el);
    const hide = () => flushSave();
    window.addEventListener('pagehide', hide);
    return () => {
      ro.disconnect();
      window.removeEventListener('pagehide', hide);
      c.removeEventListener('pointerdown', down);
      c.removeEventListener('pointermove', move);
      c.removeEventListener('pointerup', upN);
      c.removeEventListener('pointercancel', cancel);
      c.removeEventListener('wheel', wheel);
      el.removeEventListener('gesturestart', gStart);
      el.removeEventListener('gesturechange', gChange);
      el.removeEventListener('gestureend', noGesture);
      el.removeEventListener('touchmove', noGesture);
    };
  }, []);

  // ---- load chart and markings --------------------------------------
  useEffect(() => {
    let alive = true;
    let url = '';
    (async () => {
      try {
        const [blob, marks] = await Promise.all([chartBlob(chart), getMarks(userId, chart.id).catch(() => [])]);
        url = URL.createObjectURL(blob);
        const img = new Image();
        img.src = url;
        await img.decode();
        if (!alive) return;
        st.img = img;
        st.marks = Array.isArray(marks) ? marks : [];
        st.undo = [];
        st.redo = [];
        st.fitted = false;
        fit();
        setUi((u) => ({ ...u, loading: false, error: '', count: st.marks.length, canUndo: false, canRedo: false }));
      } catch (e) {
        if (alive) setUi((u) => ({ ...u, loading: false, error: e.message || 'Could not load the chart.' }));
      }
    })();
    return () => { alive = false; flushSave(); if (url) URL.revokeObjectURL(url); };
  }, [chart.id, chart.storage_path]);

  const status = ui.status === 'saving' ? 'Saving…' : ui.status === 'saved' ? 'Saved' : ui.status === 'local' ? 'Saved on this device (offline)' : ui.status.startsWith('error:') ? 'Not saved' : '';
  const colorName = COLORS.find(([c]) => c === color)?.[1] || '';

  return html`
    <div class="cv-page">
      <div class="charts-bar">
        ${left}
        <div class="cv-tools" role="toolbar" aria-label="Chart tools">
          <div class="cv-group">
            ${TOOLS.map(([id, label, Icon]) => html`
              <button type="button" class=${cls('cv-btn', tool === id && 'on')} aria-pressed=${tool === id} aria-label=${label} title=${label} onClick=${() => setTool(id)}>${Icon()}</button>`)}
            <div class="cv-color">
              <button type="button" class="cv-btn" aria-haspopup="true" aria-expanded=${palette} aria-label=${`Colour: ${colorName}`} title="Colour" onClick=${() => setPalette(!palette)}>
                <span class="cv-dot" style=${{ background: color }}></span>
              </button>
              ${palette && html`
                <div class="cv-pop" role="menu">
                  ${COLORS.map(([c, name]) => html`
                    <button type="button" role="menuitemradio" aria-checked=${color === c} class=${cls('cv-swatch', color === c && 'on')} style=${{ '--sw': c }} aria-label=${name} title=${name} onClick=${() => setColor(c)}></button>`)}
                </div>
                <div class="cv-pop-scrim" onClick=${() => setPalette(false)}></div>`}
            </div>
          </div>
          <div class="cv-group">
            <button type="button" class="cv-btn" aria-label="Undo" title="Undo" disabled=${!ui.canUndo} onClick=${undo}>${IconUndo()}</button>
            <button type="button" class="cv-btn" aria-label="Redo" title="Redo" disabled=${!ui.canRedo} onClick=${redo}>${IconRedo()}</button>
            <button type="button" class="cv-btn" aria-label="Remove all my markings" title="Remove all my markings" disabled=${!ui.count} onClick=${clearAll}>${IconTrash()}</button>
          </div>
          <div class="cv-group">
            <button type="button" class="cv-btn" aria-label="Zoom out" disabled=${ui.zoom <= 100} onClick=${() => zoomAt(center(), 1 / 1.5)}>${IconMinus()}</button>
            <button type="button" class="cv-btn cv-pct" aria-label=${`Zoom ${ui.zoom} %, tap to fit the whole chart`} title="Fit whole chart" onClick=${fit}>${ui.zoom}%</button>
            <button type="button" class="cv-btn" aria-label="Zoom in" onClick=${() => zoomAt(center(), 1.5)}>${IconPlus()}</button>
            <button type="button" class="cv-btn" aria-label="Rotate 90 degrees" title="Rotate" onClick=${rotate}>${IconRotate()}</button>
          </div>
        </div>
      </div>
      <div class="cv" ref=${wrap}>
        <canvas ref=${canvas} class=${cls('cv-canvas', tool === 'move' ? 'is-move' : 'is-draw')} aria-label=${`Chart ${chart.name}`} role="img"></canvas>
        ${ui.loading && html`<div class="cv-msg">Loading chart…</div>`}
        ${ui.error && html`<div class="cv-msg error" role="alert">${ui.error}</div>`}
        ${status && html`<div class=${cls('cv-status', ui.status.startsWith('error:') && 'error')} role="status" title=${ui.status.slice(6)}>${status}</div>`}
      </div>
    </div>`;
}
