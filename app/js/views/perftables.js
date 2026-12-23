// QRH performance tables (take-off anti-ice off/on, landing) with a
// conservative lookup: next higher weight, next higher temperature, next
// lower headwind (any tailwind uses the 10 kts tailwind column). No
// interpolation. evaluate() reads the student's inputs and returns the values
// for the data sheet; TablesDialog shows all tables for looking things up.
import { html, useState, useEffect, useRef, cls } from '../lib.js';
import { app, canEdit } from '../state.js';
import { IconClose } from '../icons.js';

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

// "12", "-5", "M05" (METAR) → 12, -5, -5
export const tempNum = (s) => num(String(s ?? '').trim().replace(/^M\s*(?=\d)/i, '-'));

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

const MIN_WEIGHT = 6000; // lbs, well below the empty weight of the aircraft

export function lookup(tables, { weight, oat, wind }) {
  const res = { table: null, row: null, col: null, messages: [] };
  if (!tables.length) return res;
  const sorted = [...tables].sort((a, b) => a.weight - b.weight);
  // Kilograms or a mistyped weight would silently end up in the lightest table.
  if (weight !== null && weight < MIN_WEIGHT) {
    res.messages.push(`${weight} is too low for a weight in lbs.`);
  } else if (weight !== null) {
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

/** Which sheet fields the lookup uses, per mode. */
export const PERF_KEYS = {
  takeoff: { rwy: 'rwy', wind: 'wind', oat: 'oat', weight: 'tow' },
  landing: { rwy: 'ldg_rwy', wind: 'ldg_wind', oat: 'ldg_oat', weight: 'ldg_weight' },
};
const NAMES = { rwy: 'RWY', wind: 'Wind', oat: 'OAT', weight: { takeoff: 'TOW', landing: 'Landing weight' } };

/**
 * Reads the sheet and finds the table cell.
 *  problems: [{ key, text }] = inputs that are missing or not readable
 *  complete: the cell was found
 *  values:   what goes into the sheet ('' = not legible in the QRH scan)
 *  sig:      identifies the inputs, to notice later changes
 */
export function evaluate(mode, data, tables) {
  const landing = mode === 'landing';
  const keys = PERF_KEYS[mode];
  const raw = (k) => String(data[keys[k]] ?? '').trim();
  const section = landing ? 'landing' : data.ai_on ? 'to-on' : 'to-off';
  const list = tables.filter((t) => t.section === section).sort((a, b) => a.weight - b.weight);
  const wc = windComponent(raw('wind'), raw('rwy'));
  const q = { weight: weightNum(raw('weight')), oat: tempNum(raw('oat')), wind: wc.comp ? wc.comp.head : null };
  const sel = lookup(list, q);

  const problems = [];
  const need = (k, ok, hint) => {
    if (ok) return;
    const name = k === 'weight' ? NAMES.weight[mode] : NAMES[k];
    problems.push({ key: keys[k], text: raw(k) ? `${name} “${raw(k)}” is not readable (${hint})` : `${name} is missing` });
  };
  need('rwy', wc.hdg !== null, 'e.g. 33');
  need('wind', wc.w !== null, 'e.g. 310/12, VRB03 or CALM');
  need('oat', q.oat !== null, 'e.g. 12');
  need('weight', q.weight !== null, 'in lbs');

  const complete = !!sel.table && sel.row !== null && sel.col !== null;
  let values = null;
  if (complete) {
    const t = sel.table;
    const v = t.rows[sel.row].v;
    const s = (x, unit = '') => (x === null || x === undefined ? '' : `${x}${unit}`);
    values = landing
      ? { vref: s(t.vref), vapp: s(t.vapp), ldr: s(v[sel.col], ' ft') }
      : { v1: s(v[sel.col * 2]), vr: s(v[10]), v2: s(v[11]), venr: s(t.venr), tofl: s(v[sel.col * 2 + 1], ' ft') };
  }
  return { section, list, wc, q, sel, problems, complete, values, sig: [section, q.weight, q.oat, q.wind].join('|') };
}

/** "9700 lbs · 15 °C · Head 10" */
export const cellName = (sel) => `${sel.table.weight} lbs · ${sel.table.rows[sel.row].t} °C · ${WINDS[sel.col].label}`;

export function windText({ comp }) {
  if (!comp) return '';
  const main = comp.vrb ? `variable, counted as tailwind ${-comp.head} kt`
    : comp.head > 0 ? `headwind ${comp.head} kt` : comp.head < 0 ? `tailwind ${-comp.head} kt` : 'no head- or tailwind';
  return `${main}${comp.cross ? `, crosswind ${comp.cross} kt from the ${comp.side}` : ''}`;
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

function Result({ ev, landing }) {
  const v = ev.values;
  const x = (val) => val || '— (not legible in the QRH scan)';
  return html`<p class="pt-result">${cellName(ev.sel)}: <b>${landing
    ? `VREF ${x(v.vref)} · VAPP ${x(v.vapp)} · distance ${x(v.ldr)}`
    : `V1 ${x(v.v1)} · VR ${x(v.vr)} · V2 ${x(v.v2)} · VENR ${x(v.venr)} · distance ${x(v.tofl)}`}</b></p>`;
}

// How the cell was found, step by step.
function Why({ ev }) {
  const { q, wc, sel } = ev;
  const next = (same, dir) => (same ? '' : ` (next ${dir})`);
  const row = sel.table.rows[sel.row].t;
  const items = [
    [`Weight ${q.weight} lbs`, `table ${sel.table.weight} lbs${next(sel.table.weight === q.weight, 'higher')}`],
    [`OAT ${q.oat} °C`, `row ${row} °C${next(row === q.oat, 'higher')}`],
    [`Wind ${wc.w.calm ? 'calm' : `${wc.w.vrb ? 'VRB' : String(wc.w.dir).padStart(3, '0')}/${wc.w.spd}`} on RWY ${String(wc.hdg / 10).padStart(2, '0')}`,
      `${windText(wc)} → column ${WINDS[sel.col].label}${next(!(wc.comp.head > 0 && wc.comp.head !== WINDS[sel.col].kts), 'lower')}`],
  ];
  if (wc.w.gust) items.push(['Gusts', `G${wc.w.gust} not used for the column (steady wind only)`]);
  return html`<ol class="pt-steps">${items.map(([a, b]) => html`<li><span class="muted">${a}</span> <span class="pt-arrow">→</span> ${b}</li>`)}</ol>`;
}

const SECTIONS = [['to-off', 'Take-off · A/I off'], ['to-on', 'Take-off · A/I on'], ['landing', 'Landing']];

/**
 * All QRH tables in a dialog. Opens at the table for the values on the sheet
 * and marks the cell once everything is filled in; every other table can be
 * looked up freely. Nothing here changes the sheet.
 */
export function TablesDialog({ ev, tables, onClose }) {
  const { profile } = app.get();
  const ref = useRef(null);
  const [section, setSection] = useState(ev.section);
  const [pick, setPick] = useState(null);

  useEffect(() => { ref.current.showModal(); }, []);

  const landing = section === 'landing';
  const own = section === ev.section;
  const list = own ? ev.list : tables.filter((t) => t.section === section).sort((a, b) => a.weight - b.weight);
  const auto = own ? ev.sel.table : null;
  const shown = (pick && list.find((t) => t.slug === pick)) || auto
    // Other anti-ice group: start at the table for the same weight.
    || (!landing && ev.section !== 'landing' && ev.q.weight !== null && list.find((t) => t.weight >= ev.q.weight)) || list[0];
  const isAuto = !!auto && shown?.slug === auto.slug;
  const marked = isAuto && ev.complete;
  const hl = marked ? ev.sel : { row: null, col: null };
  const back = () => { setSection(ev.section); setPick(null); };

  useEffect(() => { if (marked) ref.current.querySelector('.pt-hit')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [marked]);

  return html`
    <dialog ref=${ref} class="pt-dialog" aria-label="QRH performance tables" onCancel=${(e) => { e.preventDefault(); onClose(); }}
      onClick=${(e) => { if (e.target === ref.current) onClose(); }}>
      <div class="pt-dlg">
        <div class="pt-dlg-head">
          <${Toggle} label="Table group" value=${section} onChange=${(v) => { setSection(v); setPick(null); }} options=${SECTIONS} />
          <button type="button" class="icon-btn" onClick=${onClose} aria-label="Close tables">${IconClose()}</button>
        </div>
        <div class="pt-dlg-body">
          <div class="pt-weights" role="group" aria-label="Table weight in lbs">
            ${list.map((t) => html`<button type="button" aria-pressed=${shown?.slug === t.slug}
              class=${cls('chip', shown?.slug === t.slug && 'on', auto?.slug === t.slug && 'auto')} onClick=${() => setPick(t.slug)}>${t.weight}</button>`)}
          </div>
          ${!shown && html`<p class="muted">No tables in this group.</p>`}
          ${shown && html`
            <div class="pt-title">
              <span><b>${shown.weight} lbs</b> · ${shown.section === 'landing' ? `VREF ${shown.vref} · VAPP ${shown.vapp} KIAS` : `VENR ${shown.venr} KIAS`}
                ${ev.complete && !marked ? html` · <button type="button" class="link-btn" onClick=${back}>Back to my values</button>` : ''}</span>
              ${canEdit(profile) && html`<a class="link-small" href=${`#/edit/performance/${shown.slug}`}>Edit table</a>`}
            </div>
            <div class="pt-scroll">${landing ? html`<${LandingTable} t=${shown} sel=${hl} />` : html`<${TakeoffTable} t=${shown} sel=${hl} />`}</div>
            ${shown.note && html`<p class="fine">${shown.note}</p>`}`}
          ${marked && html`<${Result} ev=${ev} landing=${landing} /><${Why} ev=${ev} />`}
          ${!ev.complete && html`<p class="muted small">${ev.sel.messages.length
            ? `No cell marked for your values: ${ev.sel.messages.join(' ')}`
            : 'The cell for your values is marked here once RWY, wind, OAT and weight are filled in.'}</p>`}
          <p class="fine">Conservative reading, no interpolation: next higher weight and temperature, next lower headwind; any tailwind uses the 10 kts tailwind column. The wind component uses the runway number as heading (no magnetic variation). ${list[0]?.source || ''}. Always check against the QRH.</p>
        </div>
      </div>
    </dialog>`;
}
