// Charts per lesson. Everyone can view, zoom and mark charts (markings are
// personal). Instructors (Edit / Full access) upload, crop, sort and delete.
import { html, useState, useEffect, cls } from '../lib.js';
import { app, canEdit } from '../state.js';
import { listCharts, chartBlob, prefetchCharts, uploadChart, updateChart, replaceChartFile, deleteChart } from '../api.js';
import { ChartViewer } from './chartviewer.js';
import { Cropper } from './cropper.js';
import { PageHeader } from './layout.js';
import { IconPrev, IconNext, IconSidebar, IconFolder, IconCloudOk } from '../icons.js';

function useCharts(lessonId) {
  const [state, setState] = useState({ charts: null, error: '' });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    setState({ charts: null, error: '' });
    listCharts(lessonId)
      .then((charts) => alive && setState({ charts, error: '' }))
      .catch((e) => alive && setState({ charts: [], error: e.message }));
    return () => { alive = false; };
  }, [lessonId, version]);
  return { ...state, reload: () => setVersion((v) => v + 1) };
}

export function ChartsView({ lessons }) {
  const { lesson: lessonId, route, profile, user, chartsFull, online } = app.get();
  const lesson = lessons.find((l) => l.id === lessonId) || lessons[0];
  const { charts, error, reload } = useCharts(lesson.id);
  const editor = canEdit(profile);
  const [saved, setSaved] = useState(null); // { done, total } saved on this device
  useEffect(() => {
    setSaved(null);
    if (!charts?.length) return;
    let alive = true;
    prefetchCharts(charts, (p) => alive && setSaved(p));
    return () => { alive = false; };
  }, [charts]);

  if (route.detail === 'manage') {
    if (!editor) return html`<section class="panel empty-panel"><p class="muted">You need edit rights for this page.</p></section>`;
    return html`<${ChartManager} lesson=${lesson} charts=${charts} error=${error} reload=${reload} />`;
  }

  if (!charts) return html`<p class="muted">Loading charts…</p>`;
  const idx = Math.max(0, charts.findIndex((c) => c.id === route.detail));
  const chart = charts[idx];
  const goTo = (c) => { if (c) location.hash = `#/charts/${c.id}`; };
  const toggleFull = () => app.set({ chartsFull: !chartsFull });

  const picker = html`
    <div class="charts-left">
      ${chartsFull && html`<button type="button" class="icon-btn charts-menu-btn" aria-label="Show menu" title="Show menu" onClick=${toggleFull}>${IconSidebar()}</button>`}
      ${chart && html`
        <div class="pick-group">
          <button type="button" class="pick-btn" aria-label="Previous chart" disabled=${idx === 0} onClick=${() => goTo(charts[idx - 1])}>${IconPrev()}</button>
          <label class="sr-only" for="chart-pick">Chart</label>
          <select id="chart-pick" class="pick-select" value=${chart.id} onChange=${(e) => goTo(charts.find((c) => c.id === e.target.value))}>
            ${charts.map((c) => html`<option value=${c.id}>${c.name}</option>`)}
          </select>
          <button type="button" class="pick-btn" aria-label="Next chart" disabled=${idx >= charts.length - 1} onClick=${() => goTo(charts[idx + 1])}>${IconNext()}</button>
        </div>`}
      ${chartsFull && !online && html`<span class="top-offline" role="status"><span class="off-dot"></span>Offline</span>`}
      ${saved && (saved.done === saved.total
        ? html`<span class="off-state ok" role="img" aria-label="All charts of this lesson are saved on this device" title="All charts of this lesson are saved on this device">${IconCloudOk({ size: 22 })}</span>`
        : html`<span class="off-state" title="Saving the charts of this lesson on this device">${saved.done}/${saved.total}</span>`)}
      ${editor && html`<a class="icon-btn" href="#/charts/manage" aria-label="Manage charts" title="Manage charts (upload, crop, sort)">${IconFolder()}</a>`}
    </div>`;

  return html`
    <div class="charts">
      ${error && html`<p class="msg msg-error" role="alert">${error}</p>`}
      ${chart
        ? html`<${ChartViewer} key=${chart.id} chart=${chart} userId=${user.id} left=${picker} />`
        : html`
          <div class="charts-bar">${picker}</div>
          <section class="panel empty-panel"><h1 class="charts-h1">Charts · ${lesson.title || lesson.id}</h1><p class="muted">No charts for this lesson yet.</p>
            ${editor ? html`<a class="btn btn-primary" href="#/charts/manage">Upload charts</a>` : html`<p class="fine">Your instructor uploads the charts.</p>`}</section>`}
    </div>`;
}

// ---------------------------------------------------------------------------
// Manage: upload (several at once, PDF pages become images), crop, sort, delete
// ---------------------------------------------------------------------------
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/';

async function pdfToImages(file) {
  const pdfjs = await import(PDFJS + 'pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(4, 3000 / Math.max(base.width, base.height)) });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width);
    c.height = Math.round(vp.height);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    pages.push(await new Promise((r) => c.toBlob(r, 'image/png')));
  }
  return pages;
}

const baseName = (f) => f.name.replace(/\.[^.]+$/, '');
const sizeLabel = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} kB`);
let pendingSeq = 0;

function Thumb({ blob }) {
  const [url, setUrl] = useState('');
  useEffect(() => { const u = URL.createObjectURL(blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [blob]);
  return url ? html`<img class="cm-thumb" src=${url} alt="" />` : html`<span class="cm-thumb"></span>`;
}

function ChartManager({ lesson, charts, error, reload }) {
  const [pending, setPending] = useState([]);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [crop, setCrop] = useState(null); // { name, blob, onApply }

  const addFiles = async (files) => {
    setErr(''); setMsg('');
    const add = [];
    for (const f of files) {
      if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) {
        setBusy(`Reading ${f.name}…`);
        try {
          const pages = await pdfToImages(f);
          pages.forEach((b, i) => add.push({ key: ++pendingSeq, blob: b, name: pages.length > 1 ? `${baseName(f)} p${i + 1}` : baseName(f) }));
        } catch (e) { setErr(`${f.name}: could not read the PDF (${e.message}).`); }
      } else if (f.type === 'image/png' || f.type === 'image/jpeg') {
        add.push({ key: ++pendingSeq, blob: f, name: baseName(f) });
      } else setErr(`${f.name}: only PNG, JPEG or PDF.`);
    }
    setBusy('');
    setPending((p) => [...p, ...add]);
  };

  const setPend = (key, patch) => setPending((p) => p.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const uploadAll = async () => {
    setErr(''); setMsg('');
    let sort = Math.max(0, ...(charts || []).map((c) => c.sort)) + 10;
    const todo = [...pending];
    let done = 0;
    for (const p of todo) {
      setBusy(`Uploading ${done + 1} / ${todo.length}…`);
      try {
        await uploadChart(lesson.id, p.blob, p.name.trim() || 'Chart', sort);
        sort += 10;
        done += 1;
        setPending((list) => list.filter((x) => x.key !== p.key));
      } catch (e) { setErr(`${p.name}: ${e.message}`); break; }
    }
    setBusy('');
    if (done) setMsg(`${done} chart${done > 1 ? 's' : ''} uploaded.`);
    reload();
  };

  const run = async (label, fn) => {
    setErr(''); setMsg(''); setBusy(label);
    try { await fn(); reload(); } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };

  const move = (i, dir) => run('Saving order…', async () => {
    const list = [...charts];
    const [c] = list.splice(i, 1);
    list.splice(i + dir, 0, c);
    for (let k = 0; k < list.length; k++) if (list[k].sort !== (k + 1) * 10) await updateChart(list[k], { sort: (k + 1) * 10 });
  });

  const rename = (c, name) => { if (name.trim() && name.trim() !== c.name) run('Saving…', () => updateChart(c, { name: name.trim() })); };
  const remove = (c) => { if (confirm(`Delete “${c.name}”? This also removes everyone's markings on it.`)) run('Deleting…', () => deleteChart(c)); };
  const recrop = async (c) => {
    try {
      const blob = await chartBlob(c);
      setCrop({ name: c.name, blob, onApply: (b, changed) => {
        setCrop(null);
        if (changed || b !== blob) run('Saving chart…', () => replaceChartFile(c, b));
      } });
    } catch (e) { setErr(e.message); }
  };

  return html`
    <${PageHeader} kicker=${`Charts · ${lesson.title || lesson.id}`} title="Manage charts">
      <a class="btn btn-ghost" href="#/charts">Done</a>
    <//>
    ${(error || err) && html`<p class="msg msg-error" role="alert">${error || err}</p>`}
    ${msg && html`<p class="msg msg-ok" role="status">${msg}</p>`}

    <section class="panel cm-panel">
      <div class="row-between">
        <h2 class="h2">Add charts</h2>
        <label class="btn btn-primary">
          Choose files
          <input type="file" class="sr-only" multiple accept="image/png,image/jpeg,application/pdf"
            onChange=${(e) => { addFiles([...e.target.files]); e.target.value = ''; }} />
        </label>
      </div>
      <p class="fine">PNG, JPEG or PDF (each PDF page becomes one chart). Several files at once are fine. Crop before uploading if you like.</p>
      ${pending.length > 0 && html`
        <ul class="cm-list">
          ${pending.map((p) => html`
            <li class="cm-row" key=${p.key}>
              <${Thumb} blob=${p.blob} />
              <input class="input grow" aria-label="Chart name" value=${p.name} onInput=${(e) => setPend(p.key, { name: e.target.value })} />
              <span class="muted small">${sizeLabel(p.blob.size)}</span>
              <button type="button" class="btn btn-ghost btn-sm" onClick=${() => setCrop({ name: p.name, blob: p.blob, onApply: (b) => { setPend(p.key, { blob: b }); setCrop(null); } })}>Crop / rotate</button>
              <button type="button" class="btn btn-ghost btn-sm" onClick=${() => setPending((l) => l.filter((x) => x.key !== p.key))}>Remove</button>
            </li>`)}
        </ul>
        <div class="row-end"><button type="button" class="btn btn-primary" disabled=${!!busy} onClick=${uploadAll}>Upload ${pending.length} chart${pending.length > 1 ? 's' : ''}</button></div>`}
      ${busy && html`<p class="muted small" role="status">${busy}</p>`}
    </section>

    <section class="panel cm-panel">
      <h2 class="h2">Charts in ${lesson.title || lesson.id}</h2>
      ${!charts ? html`<p class="muted">Loading…</p>` : !charts.length ? html`<p class="muted">None yet.</p>` : html`
        <ul class="cm-list">
          ${charts.map((c, i) => html`
            <li class="cm-row" key=${c.id}>
              <span class="cm-num mono">${i + 1}</span>
              <input class="input grow" aria-label="Chart name" value=${c.name} onChange=${(e) => rename(c, e.target.value)} />
              <span class="muted small">${sizeLabel(c.size_bytes)}</span>
              <button type="button" class="icon-btn" aria-label=${`Move ${c.name} up`} disabled=${i === 0 || !!busy} onClick=${() => move(i, -1)}>${IconPrev({ size: 18 })}</button>
              <button type="button" class="icon-btn" aria-label=${`Move ${c.name} down`} disabled=${i === charts.length - 1 || !!busy} onClick=${() => move(i, 1)}>${IconNext({ size: 18 })}</button>
              <a class="btn btn-ghost btn-sm" href=${`#/charts/${c.id}`}>View</a>
              <button type="button" class="btn btn-ghost btn-sm" disabled=${!!busy} onClick=${() => recrop(c)}>Crop / rotate</button>
              <button type="button" class="btn btn-warn btn-sm" disabled=${!!busy} onClick=${() => remove(c)}>Delete</button>
            </li>`)}
        </ul>
        <p class="fine">Cropping a chart that is already in use can shift the personal markings people made on it.</p>`}
    </section>
    ${crop && html`<${Cropper} blob=${crop.blob} name=${crop.name} onCancel=${() => setCrop(null)} onApply=${crop.onApply} />`}`;
}
