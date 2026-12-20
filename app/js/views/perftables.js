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

// "9.600", "9 600" or "9600 lbs" → 9600
export const weightNum = (s) => num(String(s ?? '').replace(/(\d)[.,' ](?=\d{3}(\D|$))/g, '$1'));

// Wind as written on the sheet: "310/12", "31012KT", "310/12G22", "VRB03", "CALM"
export function parseWind(s) {
  const t = String(s ?? '').toUpperCase().replace(/\s+/g, '');
  if (!t) return null;
  if (/^(CALM|0{3}\/?0{1,2}(KTS?)?)$/.test(t)) return { dir: 0, spd: 0, calm: true };
  const m = /^(VRB|\d{3})\/?(\d{1,3})(?:G(\d{1,3}))?(KTS?|KT)?$/.exec(t);
  if (!m) return null;
  return { dir: m[1] === 'VRB' ? null : Number(m[1]) % 360, spd: Number(m[2]), gust: m[3] ? Number(m[3]) : null, vrb: m[1] === 'VRB' };
}

// Runway "33", "33L", "RWY 15R" → magnetic heading 330 / 150
export function parseRwy(s) {
  const m = /(\d{1,2})\s*[LRC]?\b/.exec(String(s ?? '').toUpperCase());
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 36 ? n * 10 : null;
}

// Head- (+) / tailwind (−) and crosswind; rounded to the safe side.
export function windComponent(windText, rwyText) {
  const w = parseWind(windText);
  const hdg = parseRwy(rwyText);
  if (!w || hdg === null) return { w, hdg, comp: null };
  if (w.calm) return { w, hdg, comp: { head: 0, cross: 0, side: '' } };
  if (w.vrb) return { w, hdg, comp: { head: -w.spd, cross: 0, side: '', vrb: true } }; // variable: count as tailwind
  const a = ((w.dir - hdg) * Math.PI) / 180;
  const h = w.spd * Math.cos(a);
  const x = w.spd * Math.sin(a);
  const head = Math.abs(h) < 0.5 ? 0 : h > 0 ? Math.floor(h + 1e-9) : -Math.ceil(-h - 1e-9);
  return { w, hdg, comp: { head, cross: Math.round(Math.abs(x)), side: x > 0.5 ? 'right' : x < -0.5 ? 'left' : '' } };
}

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

const COL_NAME = ['Tailwind 10', 'Zero wind', 'Head 10', 'Head 20', 'Head 30'];

function Why({ mode, q, wc, sel, list, sheetKeys }) {
  const items = [];
  const missing = [];
  if (q.weight === null) missing.push(sheetKeys.weight);
  else if (sel.table) items.push([`Weight ${q.weight} lbs`, sel.table.weight === q.weight ? `table ${sel.table.weight} lbs` : `table ${sel.table.weight} lbs (next higher)`]);
  if (q.oat === null) missing.push(sheetKeys.oat);
  else if (sel.table && sel.row !== null) {
    const t = sel.table.rows[sel.row].t;
    items.push([`OAT ${q.oat} °C`, t === q.oat ? `row ${t} °C` : `row ${t} °C (next higher)`]);
  }
  if (!wc.w || wc.hdg === null) {
    if (!wc.w) missing.push(sheetKeys.wind);
    if (wc.hdg === null) missing.push(sheetKeys.rwy);
  } else if (wc.comp) {
    const c = wc.comp;
    const comp = c.vrb ? `variable ${wc.w.spd} kt → counted as tailwind ${wc.w.spd} kt`
      : c.head > 0 ? `headwind ${c.head} kt` : c.head < 0 ? `tailwind ${-c.head} kt` : 'no head- or tailwind';
    const cross = c.cross ? ` · crosswind ${c.cross} kt from the ${c.side}` : '';
    items.push([`Wind ${wc.w.calm ? 'calm' : `${wc.w.vrb ? 'VRB' : String(wc.w.dir).padStart(3, '0')}/${wc.w.spd}`} on RWY ${String(wc.hdg / 10).padStart(2, '0')}`,
      `${comp}${cross}${sel.col !== null ? ` → column ${COL_NAME[sel.col]}${c.head > 0 && c.head % 10 ? ' (next lower)' : ''}` : ''}`]);
    if (wc.w.gust) items.push(['Gusts', `G${wc.w.gust} not used for the column (steady wind only)`]);
  }
  return html`
    <div class="pt-why">
      ${items.length > 0 && html`<ol class="pt-steps">${items.map(([a, b]) => html`<li><span class="muted">${a}</span> <span class="pt-arrow">→</span> ${b}</li>`)}</ol>`}
      ${missing.length > 0 && html`<p class="muted small">Fill in on the data sheet above: ${missing.join(', ')}.</p>`}
    </div>`;
}

export function PerfTables({ mode, tables, sheet, set }) {
  const { profile } = app.get();
  const [pick, setPick] = useState(null);
  const data = sheet || {};
  const ai = data.ai_on ? 'on' : 'off';
  useEffect(() => setPick(null), [mode, ai]);

  const landing = mode === 'landing';
  const section = landing ? 'landing' : ai === 'on' ? 'to-on' : 'to-off';
  const list = tables.filter((t) => t.section === section).sort((a, b) => a.weight - b.weight);
  const wc = windComponent(landing ? data.ldg_wind : data.wind, landing ? data.ldg_rwy : data.rwy);
  const q = { weight: weightNum(landing ? data.ldg_weight : data.tow), oat: num(landing ? data.ldg_oat : data.oat), wind: wc.comp ? wc.comp.head : null };
  const sel = lookup(list, q);
  const shown = (pick && list.find((t) => t.slug === pick)) || sel.table || list[0];
  const isAuto = shown && sel.table && shown.slug === sel.table.slug;
  const hl = isAuto ? sel : { row: null, col: sel.col };
  const sheetKeys = landing ? { weight: 'Landing weight', oat: 'OAT', wind: 'Wind', rwy: 'RWY' } : { weight: 'TOW', oat: 'OAT', wind: 'Wind', rwy: 'RWY' };

  if (!tables.length) return html`<section class="panel pt-panel"><p class="muted pad">No performance tables loaded yet.</p></section>`;

  return html`
    <section class="panel pt-panel">
      <div class="pt-head">
        <h2 class="h2">QRH ${landing ? 'landing' : 'take-off'} performance</h2>
        ${!landing && html`<${Toggle} label="Anti-ice" value=${ai} onChange=${(v) => set('ai_on', v === 'on')} options=${[['off', 'Anti-ice off'], ['on', 'Anti-ice on']]} />`}
      </div>
      <p class="fine pt-from">Uses the values from your data sheet${landing ? '' : ' (A/I ON switches the tables)'}.</p>
      <${Why} mode=${mode} q=${q} wc=${wc} sel=${sel} list=${list} sheetKeys=${sheetKeys} />
      ${sel.messages.map((m) => html`<p class="msg msg-warn small" role="status">${m}</p>`)}
      ${isAuto && html`<${Result} mode=${mode} t=${shown} sel=${sel} />`}
      <div class="pt-weights" role="tablist" aria-label="Table weight">
        ${list.map((t) => html`<button type="button" role="tab" aria-selected=${shown?.slug === t.slug}
          class=${cls('chip', shown?.slug === t.slug && 'on', sel.table?.slug === t.slug && 'auto')} onClick=${() => setPick(t.slug === sel.table?.slug ? null : t.slug)}>${t.weight}</button>`)}
      </div>
      ${shown && html`
        <div class="pt-title">
          <span><b>${shown.weight} lbs</b> · ${landing ? `VREF ${shown.vref} · VAPP ${shown.vapp} KIAS` : `VENR ${shown.venr} KIAS`}${!isAuto && sel.table ? html` · <button type="button" class="link-btn" onClick=${() => setPick(null)}>back to ${sel.table.weight} lbs</button>` : ''}</span>
          ${canEdit(profile) && html`<a class="link-small" href=${`#/edit/performance/${shown.slug}`}>Edit table</a>`}
        </div>
        <div class="pt-scroll">${landing ? html`<${LandingTable} t=${shown} sel=${hl} />` : html`<${TakeoffTable} t=${shown} sel=${hl} />`}</div>
        ${shown.note && html`<p class="fine">${shown.note}</p>`}`}
      <p class="fine">Conservative reading, no interpolation: next higher weight and temperature, next lower headwind; any tailwind uses the 10 kts tailwind column. The wind component uses the runway number as heading (no magnetic variation). ${list[0]?.source || ''}. Always check against the QRH.</p>
    </section>`;
}
