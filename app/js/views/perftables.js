// QRH performance tables (take-off anti-ice off/on, landing) with a
// conservative lookup: next higher weight, next higher temperature, next
// lower headwind (any tailwind uses the 10 kts tailwind column). No
// interpolation. The student still fills the data sheet by hand.
import { html, useState, useEffect, cls } from '../lib.js';
import { app, canEdit } from '../state.js';

const WINDS = [
  { key: 'tw10', label: 'Tailwind 10', kts: -10 },
  { key: 'zero', label: 'Zero wind', kts: 0 },
  { key: 'hw10', label: 'Head 10', kts: 10 },
  { key: 'hw20', label: 'Head 20', kts: 20 },
  { key: 'hw30', label: 'Head 30', kts: 30 },
];

const num = (s) => {
  const m = /-?\d+(?:[.,]\d+)?/.exec(String(s ?? '').replace('−', '-'));
  return m ? Number(m[0].replace(',', '.')) : null;
};

// Wind column for a wind component (+ headwind, − tailwind).
function windIndex(w) {
  if (w === null) return null;
  if (w < -10) return { error: `Tailwind ${-w} kts is beyond the table (max 10 kts).` };
  if (w < 0) return { i: 0 };
  if (w < 10) return { i: 1 };
  if (w < 20) return { i: 2 };
  if (w < 30) return { i: 3 };
  return { i: 4 };
}

export function lookup(tables, { weight, oat, wind }) {
  const res = { table: null, row: null, col: null, messages: [] };
  if (!tables.length) return res;
  const sorted = [...tables].sort((a, b) => a.weight - b.weight);
  if (weight !== null) {
    res.table = sorted.find((t) => t.weight >= weight) || null;
    if (!res.table) res.messages.push(`${weight} lbs is above the heaviest table (${sorted[sorted.length - 1].weight} lbs).`);
  }
  if (res.table && oat !== null) {
    const rows = res.table.rows;
    const ri = rows.findIndex((r) => r.t >= oat);
    if (ri < 0) {
      res.messages.push(res.table.cut
        ? `${oat} °C: the rows above ${rows[rows.length - 1].t} °C are cut off in the QRH scan.`
        : `${oat} °C is above the table (max ${rows[rows.length - 1].t} °C).`);
    } else res.row = ri;
  }
  const wi = windIndex(wind);
  if (wi?.error) res.messages.push(wi.error);
  else if (wi) res.col = wi.i;
  return res;
}

function Toggle({ value, options, onChange, label }) {
  return html`
    <div class="seg-tabs seg-sm" role="radiogroup" aria-label=${label}>
      ${options.map(([v, l]) => html`
        <button type="button" role="radio" aria-checked=${value === v} class=${cls('seg-tab', value === v && 'on')} onClick=${() => onChange(v)}>${l}</button>`)}
    </div>`;
}

function Cell({ v, hit, col, row, shade }) {
  const covered = v === null || v === undefined;
  return html`<td class=${cls(covered && 'pt-covered', hit && 'pt-hit', col && 'pt-col', row && 'pt-row', shade && 'pt-shade')}
    title=${covered ? 'Not legible in the QRH scan' : undefined}>${covered ? '—' : v}</td>`;
}

function TakeoffTable({ t, sel }) {
  return html`
    <table class="pt pt-to">
      <thead>
        <tr><th rowspan="2">°C</th>${WINDS.map((w, i) => html`<th colspan="2" class=${cls(sel.col === i && 'pt-colh')}>${w.label}</th>`)}<th rowspan="2">VR</th><th rowspan="2">V2</th></tr>
        <tr>${WINDS.map((w, i) => html`<th class=${cls('pt-sub', sel.col === i && 'pt-colh')}>V1</th><th class=${cls('pt-sub', sel.col === i && 'pt-colh')}>Dist</th>`)}</tr>
      </thead>
      <tbody>
        ${t.rows.map((r, ri) => html`
          <tr class=${cls(sel.row === ri && 'pt-rowh', ri % 3 === 2 && 'pt-group')}>
            <th scope="row">${r.t}</th>
            ${WINDS.map((w, wi) => [0, 1].map((k) => html`<${Cell} v=${r.v[wi * 2 + k]} row=${sel.row === ri} col=${sel.col === wi}
              hit=${sel.row === ri && sel.col === wi} shade=${r.shade === 'tw' && wi === 0} />`))}
            <${Cell} v=${r.v[10]} row=${sel.row === ri} hit=${sel.row === ri && sel.col !== null} />
            <${Cell} v=${r.v[11]} row=${sel.row === ri} hit=${sel.row === ri && sel.col !== null} />
          </tr>`)}
      </tbody>
    </table>`;
}

function LandingTable({ t, sel }) {
  return html`
    <table class="pt">
      <thead><tr><th>°C</th>${WINDS.map((w, i) => html`<th class=${cls(sel.col === i && 'pt-colh')}>${w.label}</th>`)}</tr></thead>
      <tbody>
        ${t.rows.map((r, ri) => html`
          <tr class=${cls(sel.row === ri && 'pt-rowh', ri % 3 === 2 && 'pt-group')}>
            <th scope="row">${r.t}</th>
            ${WINDS.map((w, wi) => html`<${Cell} v=${r.v[wi]} row=${sel.row === ri} col=${sel.col === wi} hit=${sel.row === ri && sel.col === wi} />`)}
          </tr>`)}
      </tbody>
    </table>`;
}

function Result({ mode, t, sel }) {
  if (!t || sel.row === null || sel.col === null) return null;
  const r = t.rows[sel.row];
  const wind = WINDS[sel.col].label.toLowerCase();
  if (mode === 'landing') {
    const d = r.v[sel.col];
    return html`<p class="pt-result">${t.weight} lbs · ${r.t} °C · ${wind}: <b>landing distance ${d ?? '— (not legible in the QRH scan)'} ft</b> · VREF ${t.vref} · VAPP ${t.vapp}</p>`;
  }
  const v1 = r.v[sel.col * 2], d = r.v[sel.col * 2 + 1];
  if (v1 === null || d === null) {
    return html`<p class="msg msg-warn small" role="status">${t.weight} lbs · ${r.t} °C · ${wind}: this cell is not legible in the QRH scan. Read it from the QRH itself.</p>`;
  }
  return html`<p class="pt-result">${t.weight} lbs · ${r.t} °C · ${wind}: <b>V1 ${v1} · distance ${d} ft · VR ${r.v[10] ?? '—'} · V2 ${r.v[11] ?? '—'}</b> · VENR ${t.venr}</p>`;
}

export function PerfTables({ mode, tables, sheet }) {
  const { profile } = app.get();
  const [ai, setAi] = useState('off');
  const [inp, setInp] = useState({ weight: '', oat: '', wind: '' });
  const [pick, setPick] = useState(null);

  // Start from the values on the data sheet.
  useEffect(() => {
    if (!sheet) return;
    setInp({ weight: mode === 'landing' ? sheet.ldg_weight || '' : sheet.tow || '', oat: mode === 'landing' ? '' : sheet.oat || '', wind: '' });
    setPick(null);
  }, [mode, !!sheet]);

  const section = mode === 'landing' ? 'landing' : ai === 'on' ? 'to-on' : 'to-off';
  const list = tables.filter((t) => t.section === section).sort((a, b) => a.weight - b.weight);
  const q = { weight: num(inp.weight), oat: num(inp.oat), wind: num(inp.wind) };
  const sel = lookup(list, q);
  const shown = (pick && list.find((t) => t.slug === pick)) || sel.table || list[0];
  const isAuto = shown && sel.table && shown.slug === sel.table.slug;
  const hl = isAuto ? sel : { row: null, col: sel.col };
  const set = (k) => (e) => { setInp({ ...inp, [k]: e.target.value }); if (k === 'weight') setPick(null); };

  if (!tables.length) return html`<section class="panel pt-panel"><p class="muted pad">No performance tables loaded yet.</p></section>`;

  return html`
    <section class="panel pt-panel">
      <div class="pt-head">
        <h2 class="h2">QRH ${mode === 'landing' ? 'landing' : 'take-off'} performance</h2>
        ${mode !== 'landing' && html`<${Toggle} label="Anti-ice" value=${ai} onChange=${(v) => { setAi(v); setPick(null); }} options=${[['off', 'Anti-ice off'], ['on', 'Anti-ice on']]} />`}
      </div>
      <div class="pt-inputs">
        <label class="pt-in"><span class="ds-label">Weight (lbs)</span><input class="ds-input" inputmode="numeric" value=${inp.weight} onInput=${set('weight')} /></label>
        <label class="pt-in"><span class="ds-label">OAT (°C)</span><input class="ds-input" inputmode="numeric" value=${inp.oat} onInput=${set('oat')} /></label>
        <label class="pt-in"><span class="ds-label">Wind (kts, + head / − tail)</span><input class="ds-input" inputmode="numeric" value=${inp.wind} onInput=${set('wind')} /></label>
      </div>
      <div class="pt-weights" role="tablist" aria-label="Table weight">
        ${list.map((t) => html`<button type="button" role="tab" aria-selected=${shown?.slug === t.slug}
          class=${cls('chip', shown?.slug === t.slug && 'on', sel.table?.slug === t.slug && 'auto')} onClick=${() => setPick(t.slug)}>${t.weight}</button>`)}
      </div>
      ${sel.messages.map((m) => html`<p class="msg msg-warn small" role="status">${m}</p>`)}
      ${isAuto && html`<${Result} mode=${mode} t=${shown} sel=${sel} />`}
      ${shown && html`
        <div class="pt-title">
          <span><b>${shown.weight} lbs</b> · ${mode === 'landing' ? `VREF ${shown.vref} · VAPP ${shown.vapp} KIAS` : `VENR ${shown.venr} KIAS`}</span>
          ${canEdit(profile) && html`<a class="link-small" href=${`#/edit/performance/${shown.slug}`}>Edit table</a>`}
        </div>
        <div class="pt-scroll">${mode === 'landing' ? html`<${LandingTable} t=${shown} sel=${hl} />` : html`<${TakeoffTable} t=${shown} sel=${hl} />`}</div>
        ${shown.note && html`<p class="fine">${shown.note}</p>`}`}
      <p class="fine">Conservative reading, no interpolation: next higher weight and temperature, next lower headwind; any tailwind uses the 10 kts tailwind column. ${list[0]?.source || ''}. Always check against the QRH.</p>
    </section>`;
}
