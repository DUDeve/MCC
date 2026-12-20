// Editor for instructors (role edit/admin): checklists, abnormals, procedures,
// limitations and lesson briefings. Every save is logged in content_history.
import { html, useState } from '../lib.js';
import { app, canEdit, reloadContent } from '../state.js';
import { saveDoc, saveLesson } from '../api.js';
import { PageHeader } from './layout.js';

const WHO = ['', 'CM1', 'CM2', 'BOTH', 'PF', 'PM'];
const BLOCK_TYPES = {
  step: 'Step', condition: 'Condition (IF …)', section: 'Section title', heading: 'Heading', text: 'Text',
  info: 'Info box', list: 'Bullet list', note: 'Note', caution: 'Caution', warning: 'Warning', table: 'Table',
  ref: 'Reference to procedure', end: 'Procedure completed', cols: 'Column labels (PF/PM)',
  row: 'Two-column row', band: 'Full-width row', cllink: 'Link to normal checklist', checklist: 'Embedded checklist',
};
const NEW_BLOCK = {
  step: { type: 'step', n: '', action: '', response: '', who: '' }, condition: { type: 'condition', text: 'IF ', blocks: [] },
  section: { type: 'section', text: '' }, heading: { type: 'heading', text: '' }, text: { type: 'text', text: '' },
  info: { type: 'info', text: '' }, list: { type: 'list', items: [] }, note: { type: 'note', text: '' },
  caution: { type: 'caution', text: '' }, warning: { type: 'warning', text: '' },
  table: { type: 'table', caption: '', head: null, rows: [] }, ref: { type: 'ref', n: '', text: 'Refer to', target: '', label: '', after: 'Procedure' },
  end: { type: 'end' }, cols: { type: 'cols', l: 'PF', r: 'PM' }, row: { type: 'row', l: '', r: '' },
  band: { type: 'band', text: '', strong: false }, cllink: { type: 'cllink', slug: '', label: '' }, checklist: { type: 'checklist', title: '', items: [] },
};

const clone = (v) => JSON.parse(JSON.stringify(v));

// Transient keys so that rows keep their own editor state when moved.
let keySeq = 0;
function tag(v) {
  if (Array.isArray(v)) v.forEach(tag);
  else if (v && typeof v === 'object') {
    if (v.type && v._k === undefined) v._k = ++keySeq;
    if (Array.isArray(v.blocks)) tag(v.blocks);
    if (Array.isArray(v.items)) tag(v.items);
  }
  return v;
}
const strip = (v) => JSON.parse(JSON.stringify(v, (k, val) => (k === '_k' ? undefined : val)));
const getIn = (obj, path) => path.reduce((o, k) => o[k], obj);

// Text formats for compact fields
const tableRowsToText = (rows) => (rows || []).map((r) => r.join(' | ')).join('\n\n');
const textToTableRows = (t) => t.split(/\n\s*\n/).map((r) => r.trim()).filter(Boolean).map((r) => r.split(' | ').map((c) => c.trim()));
const clItemsToText = (items) => (items || []).map((it) => (it.type === 'divider' ? `--- ${it.text}` : [it.item, it.response, it.who].join(' | '))).join('\n');
const textToClItems = (t) => t.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
  if (l.startsWith('---')) return { type: 'divider', text: l.replace(/^-+\s*/, '') };
  const [item = '', response = '', who = ''] = l.split('|').map((s) => s.trim());
  return { type: 'item', item, response, who };
});
const stationsToText = (list) => (list || []).map((s) => (s.station ? `${s.station}: ${s.text}` : s.text)).join('\n');
const textToStations = (t) => t.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
  const m = /^([A-Z]{3,4}):\s*(.*)$/.exec(l);
  return m ? { station: m[1], text: m[2] } : { station: '', text: l };
});

// A textarea whose text is parsed into structured data. The raw text is kept
// locally so that typing empty lines or separators is not undone on each key.
function DerivedArea({ label, value, onChange, rows = 4 }) {
  const [raw, setRaw] = useState(value);
  return html`
    <div class="field grow"><label>${label}</label>
      <textarea class="input textarea" rows=${rows} value=${raw} onInput=${(e) => { setRaw(e.target.value); onChange(e.target.value); }}></textarea>
    </div>`;
}

export function EditorView({ content }) {
  const { route, profile } = app.get();
  const [kind, slug] = [route.detail, decodeURIComponent(location.hash.split('/')[3] || '')];
  if (!canEdit(profile)) return html`<section class="panel empty-panel"><p class="muted">You need edit rights for this page.</p></section>`;

  if (kind === 'lesson') {
    const lesson = content.lessons.find((l) => l.id === slug);
    return lesson ? html`<${LessonEditor} key=${slug} lesson=${lesson} />` : html`<p class="muted">Lesson not found.</p>`;
  }
  if (kind === 'performance') {
    const table = (content.performance || []).find((d) => d.slug === slug);
    return table ? html`<${PerfEditor} key=${slug} doc=${table} />` : html`<p class="muted">Table not found.</p>`;
  }
  const list = { checklist: content.checklists, abnormal: content.abnormals, procedure: content.procedures, limitation: content.limitations }[kind] || [];
  const doc = list.find((d) => d.slug === slug);
  if (!doc) return html`<p class="muted">Not found.</p>`;
  return html`<${DocEditor} key=${kind + slug} doc=${doc} siblings=${list} checklists=${content.checklists} />`;
}

const BACK = { checklist: 'checklists', abnormal: 'abnormals', procedure: 'procedures', limitation: 'limitations' };

function useDraft(initial) {
  const [draft, setDraft] = useState(() => tag(clone(initial)));
  const [dirty, setDirty] = useState(false);
  const update = (fn) => { const next = clone(draft); fn(next); tag(next); setDraft(next); setDirty(true); };
  return [draft, update, dirty];
}

function SaveBar({ busy, error, dirty, onSave, backHref }) {
  return html`
    <div class="edit-bar">
      ${error && html`<p class="msg msg-error" role="alert">${error}</p>`}
      <div class="row-end">
        <a class="btn btn-ghost" href=${backHref} onClick=${(e) => { if (dirty && !confirm('Discard your changes?')) e.preventDefault(); }}>Cancel</a>
        <button class="btn btn-primary" onClick=${onSave} disabled=${busy || !dirty}>${busy ? 'Saving…' : 'Save'}</button>
      </div>
    </div>`;
}

function DocEditor({ doc, siblings, checklists }) {
  const [draft, update, dirty] = useDraft(doc);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const backHref = `#/${BACK[doc.kind]}/${doc.slug}`;

  const save = async () => {
    setBusy(true); setError('');
    try { await saveDoc(strip(draft)); reloadContent(); location.hash = backHref; } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return html`
    <${PageHeader} kicker=${`Edit · ${doc.kind}`} title=${draft.title || 'Untitled'} />
    <div class="editor">
      <div class="panel ed-meta">
        <div class="grid-2">
          <div class="field"><label for="ed-title">Title</label><input id="ed-title" class="input" value=${draft.title} onInput=${(e) => update((d) => { d.title = e.target.value; })} /></div>
          ${doc.kind === 'abnormal' && html`
            <div class="field"><label for="ed-sub">Subtitle</label><input id="ed-sub" class="input" value=${draft.subtitle} onInput=${(e) => update((d) => { d.subtitle = e.target.value; })} /></div>`}
          <div class="field"><label for="ed-src">Source</label><input id="ed-src" class="input" value=${draft.source} onInput=${(e) => update((d) => { d.source = e.target.value; })} /></div>
          ${doc.kind === 'abnormal' && html`
            <label class="check"><input type="checkbox" checked=${draft.memory} onChange=${(e) => update((d) => { d.memory = e.target.checked; })} /> Contains memory items (M)</label>`}
        </div>
      </div>
      ${doc.kind === 'checklist'
        ? html`<${ChecklistItemsEditor} items=${draft.items} update=${update} />`
        : html`<${BlockListEditor} path=${['blocks']} draft=${draft} update=${update} siblings=${siblings} checklists=${checklists} />`}
    </div>
    <${SaveBar} busy=${busy} error=${error} dirty=${dirty} onSave=${save} backHref=${backHref} />`;
}

function RowTools({ onUp, onDown, onRemove, label }) {
  return html`
    <div class="row-tools">
      <button class="tool" onClick=${onUp} aria-label=${`Move ${label} up`} title="Move up">↑</button>
      <button class="tool" onClick=${onDown} aria-label=${`Move ${label} down`} title="Move down">↓</button>
      <button class="tool danger" onClick=${onRemove} aria-label=${`Delete ${label}`} title="Delete">✕</button>
    </div>`;
}

function move(arr, i, dir) {
  const j = i + dir;
  if (j < 0 || j >= arr.length) return;
  [arr[i], arr[j]] = [arr[j], arr[i]];
}

function ChecklistItemsEditor({ items, update }) {
  const at = (i, fn) => update((d) => fn(d.items[i], d.items));
  return html`
    <section class="panel ed-list">
      <h2 class="h2">Checklist lines</h2>
      ${items.map((it, i) => html`
        <div class="ed-item" key=${it._k}>
          ${it.type === 'divider'
            ? html`<div class="field grow"><label>Divider</label><input class="input" value=${it.text} onInput=${(e) => at(i, (x) => { x.text = e.target.value; })} /></div>`
            : html`
              <div class="field grow"><label>Item</label><input class="input" value=${it.item} onInput=${(e) => at(i, (x) => { x.item = e.target.value; })} /></div>
              <div class="field grow"><label>Response</label><input class="input" value=${it.response} onInput=${(e) => at(i, (x) => { x.response = e.target.value; })} /></div>
              <div class="field"><label>Who</label>
                <select class="select" value=${it.who} onChange=${(e) => at(i, (x) => { x.who = e.target.value; })}>${WHO.map((w) => html`<option value=${w}>${w || '—'}</option>`)}</select></div>`}
          <${RowTools} label=${it.item || it.text || 'line'}
            onUp=${() => update((d) => move(d.items, i, -1))} onDown=${() => update((d) => move(d.items, i, 1))}
            onRemove=${() => update((d) => d.items.splice(i, 1))} />
        </div>`)}
      <div class="row-end">
        <button class="btn btn-ghost btn-sm" onClick=${() => update((d) => d.items.push({ type: 'divider', text: '' }))}>+ Divider</button>
        <button class="btn btn-ghost btn-sm" onClick=${() => update((d) => d.items.push({ type: 'item', item: '', response: '', who: '' }))}>+ Item</button>
      </div>
    </section>`;
}

function BlockListEditor({ path, draft, update, siblings, checklists }) {
  const list = getIn(draft, path) || [];
  const [newType, setNewType] = useState('step');
  const ensure = (d) => { const parent = getIn(d, path.slice(0, -1)); const key = path[path.length - 1]; if (!Array.isArray(parent[key])) parent[key] = []; return parent[key]; };
  return html`
    <div class="ed-blocks">
      ${list.map((b, i) => html`
        <div class="ed-block" key=${b._k}>
          <div class="ed-block-head">
            <span class="label">${BLOCK_TYPES[b.type] || b.type}</span>
            <${RowTools} label=${BLOCK_TYPES[b.type] || 'block'}
              onUp=${() => update((d) => move(getIn(d, path), i, -1))} onDown=${() => update((d) => move(getIn(d, path), i, 1))}
              onRemove=${() => { if (b.type !== 'condition' || confirm('Delete this condition and everything inside it?')) update((d) => getIn(d, path).splice(i, 1)); }} />
          </div>
          <${BlockFields} b=${b} path=${[...path, i]} draft=${draft} update=${update} siblings=${siblings} checklists=${checklists} />
        </div>`)}
      <div class="ed-add">
        <label class="sr-only" for=${'add-' + path.join('-')}>Block type</label>
        <select id=${'add-' + path.join('-')} class="select select-sm" value=${newType} onChange=${(e) => setNewType(e.target.value)}>
          ${Object.entries(BLOCK_TYPES).map(([v, l]) => html`<option value=${v}>${l}</option>`)}
        </select>
        <button class="btn btn-ghost btn-sm" onClick=${() => update((d) => ensure(d).push(clone(NEW_BLOCK[newType])))}>+ Add</button>
      </div>
    </div>`;
}

function BlockFields({ b, path, draft, update, siblings, checklists = [] }) {
  const set = (key, value) => update((d) => { getIn(d, path)[key] = value; });
  const input = (key, label, opts = {}) => html`
    <div class=${'field' + (opts.grow ? ' grow' : '')} style=${opts.width ? { width: opts.width } : undefined}>
      <label>${label}</label>
      <input class="input" value=${b[key] ?? ''} onInput=${(e) => set(key, e.target.value)} />
    </div>`;
  const area = (key, label, value, onChange, rows = 3) => (onChange
    ? html`<${DerivedArea} label=${label} value=${value} onChange=${onChange} rows=${rows} />`
    : html`
    <div class="field grow"><label>${label}</label>
      <textarea class="input textarea" rows=${rows} value=${b[key] ?? ''} onInput=${(e) => set(key, e.target.value)}></textarea>
    </div>`);

  switch (b.type) {
    case 'step':
      return html`
        <div class="ed-fields">
          ${input('n', 'No.', { width: '72px' })}${input('action', 'Action', { grow: true })}${input('response', 'Response', { grow: true })}
          <div class="field"><label>Who</label><select class="select" value=${b.who || ''} onChange=${(e) => set('who', e.target.value)}>${WHO.map((w) => html`<option value=${w}>${w || '—'}</option>`)}</select></div>
        </div>
        <div class="ed-fields">
          ${input('sub', 'Line below (optional)', { grow: true })}
          <label class="check"><input type="checkbox" checked=${!!b.monitored} onChange=${(e) => set('monitored', e.target.checked)} /> Monitored action</label>
          <label class="check"><input type="checkbox" checked=${!!b.memory} onChange=${(e) => set('memory', e.target.checked)} /> Memory item</label>
        </div>`;
    case 'condition':
      return html`
        <div class="ed-fields">
          ${input('text', 'Condition', { grow: true })}
          <label class="check"><input type="checkbox" checked=${!!b.memory} onChange=${(e) => set('memory', e.target.checked)} /> Memory item</label>
        </div>
        <div class="ed-nested"><${BlockListEditor} path=${[...path, 'blocks']} draft=${draft} update=${update} siblings=${siblings} checklists=${checklists} /></div>`;
    case 'section': case 'heading':
      return input('text', 'Text', { grow: true });
    case 'text': case 'info': case 'note': case 'caution': case 'warning':
      return area('text', 'Text');
    case 'list':
      return area('items', 'One point per line', (b.items || []).join('\n'), (v) => set('items', v.split('\n').filter((x) => x.trim())), 4);
    case 'table':
      return html`
        ${input('caption', 'Caption', { grow: true })}
        <div class="field grow"><label>Column headers (separated by " | ", leave empty for none)</label>
          <input class="input" value=${(b.head || []).join(' | ')} onInput=${(e) => set('head', e.target.value.trim() ? e.target.value.split(' | ').map((c) => c.trim()) : null)} /></div>
        ${area('rows', 'Rows: cells separated by " | ", an empty line between rows', tableRowsToText(b.rows), (v) => set('rows', textToTableRows(v)), 6)}`;
    case 'ref':
      return html`
        <div class="ed-fields">
          ${input('n', 'No.', { width: '72px' })}${input('text', 'Text before', { grow: true })}
          <div class="field grow"><label>Links to</label>
            <select class="select" value=${b.target || ''} onChange=${(e) => { const t = siblings.find((s) => s.slug === e.target.value); update((d) => { const x = getIn(d, path); x.target = e.target.value; if (t && !x.label) x.label = t.title; }); }}>
              <option value="">— none —</option>
              ${siblings.map((s) => html`<option value=${s.slug}>${s.title}</option>`)}
            </select></div>
        </div>
        <div class="ed-fields">${input('label', 'Link text', { grow: true })}${input('after', 'Text after', { grow: true })}</div>`;
    case 'end':
      return html`<p class="fine">Shows “PROCEDURE COMPLETED”.</p>`;
    case 'cols':
      return html`<div class="ed-fields">${input('l', 'Left column', { grow: true })}${input('r', 'Right column', { grow: true })}</div>`;
    case 'row':
      return html`
        <div class="ed-fields">${area('l', 'Left')}${area('r', 'Right')}</div>
        <p class="fine">Write “Item … action” (space, …, space) for a dotted leader. A new line starts a new line.</p>`;
    case 'band':
      return html`
        ${area('text', 'Text', undefined, undefined, 2)}
        <label class="check"><input type="checkbox" checked=${!!b.strong} onChange=${(e) => set('strong', e.target.checked)} /> Bold</label>`;
    case 'cllink':
      return html`
        <div class="ed-fields">
          <div class="field grow"><label>Checklist</label>
            <select class="select" value=${b.slug || ''} onChange=${(e) => { const c = checklists.find((x) => x.slug === e.target.value); update((d) => { const x = getIn(d, path); x.slug = e.target.value; x.label = c ? `${c.title} Checklist` : ''; }); }}>
              <option value="">— choose —</option>
              ${checklists.map((c) => html`<option value=${c.slug}>${c.title}</option>`)}
            </select></div>
          ${input('label', 'Link text', { grow: true })}
        </div>`;
    case 'checklist':
      return html`
        ${input('title', 'Title', { grow: true })}
        ${area('items', 'One line per item: ITEM | RESPONSE | WHO · divider: --- TEXT', clItemsToText(b.items), (v) => set('items', textToClItems(v)), 6)}`;
    default:
      return html`<p class="fine">Unknown block type “${b.type}”.</p>`;
  }
}

function LessonEditor({ lesson }) {
  const [draft, update, dirty] = useDraft({ ...lesson, scenario: lesson.scenario || {} });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sc = draft.scenario;
  const setSc = (k, v) => update((d) => { d.scenario[k] = v; });
  const field = (k, label) => html`<div class="field"><label>${label}</label><input class="input" value=${sc[k] || ''} onInput=${(e) => setSc(k, e.target.value)} /></div>`;
  const lines = (label, value, onChange, rows = 4) => html`<${DerivedArea} label=${label} value=${value} onChange=${onChange} rows=${rows} />`;

  const save = async () => {
    setBusy(true); setError('');
    try { await saveLesson(strip(draft)); reloadContent(); location.hash = '#/briefing'; } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return html`
    <${PageHeader} kicker="Edit · lesson briefing" title=${draft.title} />
    <div class="editor">
      <section class="panel ed-meta">
        <div class="grid-2">
          <div class="field"><label>Lesson title</label><input class="input" value=${draft.title} onInput=${(e) => update((d) => { d.title = e.target.value; })} /></div>
          ${field('callsign', 'ATC callsign')}
          ${field('airfield', 'Airfield and runway')}
          ${field('sim_position', 'Simulator position')}
          ${field('routing', 'Routing')}
          ${field('cruise', 'Cruise')}
          ${field('alternate', 'Alternate')}
          ${field('efp', 'EFP')}
          ${field('performance', 'Performance')}
          ${field('sigmet', 'SIGMET')}
          ${field('mel', 'MEL items')}
          <div class="field"><label>Runway condition</label><input class="input" value=${sc.runway?.condition || ''} onInput=${(e) => update((d) => { d.scenario.runway = { ...(d.scenario.runway || {}), condition: e.target.value }; })} /></div>
          <div class="field"><label>Braking action</label><input class="input" value=${sc.runway?.braking || ''} onInput=${(e) => update((d) => { d.scenario.runway = { ...(d.scenario.runway || {}), braking: e.target.value }; })} /></div>
        </div>
      </section>
      <section class="panel ed-meta">
        <div class="grid-2">
          ${lines('Aircraft data (one line each)', (sc.aircraft || []).join('\n'), (v) => setSc('aircraft', v.split('\n').filter((x) => x.trim())), 3)}
          ${lines('Weather (one station per line, e.g. EDDM: 240/11kts …)', stationsToText(sc.weather), (v) => setSc('weather', textToStations(v)))}
          ${lines('NOTAMs (one per line, optional "EDDM:" in front)', stationsToText(sc.notams), (v) => setSc('notams', textToStations(v)))}
          ${lines('Briefing items (one per line)', (sc.briefing_items || []).join('\n'), (v) => setSc('briefing_items', v.split('\n').filter((x) => x.trim())), 8)}
        </div>
      </section>
    </div>
    <${SaveBar} busy=${busy} error=${error} dirty=${dirty} onSave=${save} backHref="#/briefing" />`;
}

// Performance table: one weight, grid of numbers. Empty cell = not legible.
const PERF_COLS = {
  to: ['TW V1', 'TW dist', '0 V1', '0 dist', 'H10 V1', 'H10 dist', 'H20 V1', 'H20 dist', 'H30 V1', 'H30 dist', 'VR', 'V2'],
  landing: ['Tailwind 10', 'Zero wind', 'Head 10', 'Head 20', 'Head 30'],
};
const toNum = (s) => { const t = String(s).trim(); if (t === '') return null; const n = Number(t.replace('−', '-')); return Number.isFinite(n) ? n : NaN; };

function PerfEditor({ doc }) {
  const [draft, setDraft] = useState(() => clone(doc));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const landing = doc.section === 'landing';
  const cols = landing ? PERF_COLS.landing : PERF_COLS.to;
  const backHref = `#/performance/${landing ? 'landing' : 'takeoff'}`;
  const update = (fn) => { const next = clone(draft); fn(next); setDraft(next); setDirty(true); };
  const setMeta = (k) => (e) => update((d) => { d[k] = toNum(e.target.value); });

  const save = async () => {
    const bad = draft.rows.some((r) => !Number.isFinite(r.t) || r.v.some((x) => Number.isNaN(x)));
    if (bad) { setError('Only numbers please. Leave a cell empty if the value is not known.'); return; }
    setBusy(true); setError('');
    const rows = [...draft.rows].sort((a, b) => a.t - b.t);
    try { await saveDoc({ ...draft, rows }); reloadContent(); location.hash = backHref; } catch (e) { setError(e.message); } finally { setBusy(false); }
  };

  return html`
    <${PageHeader} kicker=${`Edit · ${landing ? 'landing' : doc.section === 'to-on' ? 'take-off, anti-ice on' : 'take-off, anti-ice off'}`} title=${`${draft.weight} lbs`} />
    <div class="editor">
      <div class="panel ed-meta">
        <div class="grid-2">
          ${landing
            ? html`
              <div class="field"><label for="pe-vref">VREF (KIAS)</label><input id="pe-vref" class="input" inputmode="numeric" value=${draft.vref ?? ''} onInput=${setMeta('vref')} /></div>
              <div class="field"><label for="pe-vapp">VAPP (KIAS)</label><input id="pe-vapp" class="input" inputmode="numeric" value=${draft.vapp ?? ''} onInput=${setMeta('vapp')} /></div>`
            : html`<div class="field"><label for="pe-venr">VENR (KIAS)</label><input id="pe-venr" class="input" inputmode="numeric" value=${draft.venr ?? ''} onInput=${setMeta('venr')} /></div>`}
          <div class="field"><label for="pe-src">Source</label><input id="pe-src" class="input" value=${draft.source} onInput=${(e) => update((d) => { d.source = e.target.value; })} /></div>
          <div class="field grow"><label for="pe-note">Note</label><input id="pe-note" class="input" value=${draft.note || ''} onInput=${(e) => update((d) => { d.note = e.target.value; })} /></div>
        </div>
      </div>
      <div class="panel pad">
        <p class="fine">Empty cell = not legible in the QRH (shown as “—”). Rows are sorted by temperature when saved.</p>
        <div class="pt-scroll">
          <table class="pt pt-edit">
            <thead><tr><th>°C</th>${cols.map((c) => html`<th>${c}</th>`)}<th></th></tr></thead>
            <tbody>
              ${draft.rows.map((r, ri) => html`
                <tr>
                  <td><input class="pt-input" inputmode="numeric" aria-label="Temperature" value=${r.t ?? ''} onInput=${(e) => update((d) => { d.rows[ri].t = toNum(e.target.value); })} /></td>
                  ${cols.map((c, ci) => html`<td><input class="pt-input" inputmode="numeric" aria-label=${`${r.t} °C ${c}`} value=${r.v[ci] ?? ''}
                    onInput=${(e) => update((d) => { d.rows[ri].v[ci] = toNum(e.target.value); })} /></td>`)}
                  <td><button type="button" class="icon-btn" aria-label=${`Remove row ${r.t} °C`} onClick=${() => update((d) => { d.rows.splice(ri, 1); })}>×</button></td>
                </tr>`)}
            </tbody>
          </table>
        </div>
        <button type="button" class="btn btn-ghost" onClick=${() => update((d) => { d.rows.push({ t: null, v: cols.map(() => null) }); })}>Add row</button>
      </div>
      <${SaveBar} busy=${busy} error=${error} dirty=${dirty} onSave=${save} backHref=${backHref} />
    </div>`;
}
