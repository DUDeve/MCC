// Performance: one row with everything needed for speeds and distance, a
// Calculate button that enters the QRH table values into the student's data
// sheet (one per lesson, saved automatically), and the lesson scenario.
import { html, useState, useEffect, useRef, cls } from '../lib.js';
import { app } from '../state.js';
import { getSheet, saveSheet } from '../api.js';
import { PageHeader } from './layout.js';
import { TablesDialog, evaluate, cellName, windText, PERF_KEYS } from './perftables.js';
import { IconTable } from '../icons.js';

// Inputs for the tables, in one row: [key, label, placeholder, flex-basis]
const INPUTS = {
  takeoff: [['rwy', 'RWY', '33', 70], ['wind', 'Wind', '310/12', 104], ['oat', 'OAT °C', '12', 72], ['tow', 'TOW lbs', '9700', 96]],
  landing: [['ldg_rwy', 'RWY', '15', 70], ['ldg_wind', 'Wind', '310/12', 104], ['ldg_oat', 'OAT °C', '12', 72], ['ldg_weight', 'Ldg weight lbs', '8900', 122]],
};
// Filled by Calculate (still editable by hand).
const RESULTS = {
  takeoff: [['v1', 'V1'], ['vr', 'VR'], ['v2', 'V2'], ['venr', 'VENR'], ['tofl', 'TOFL']],
  landing: [['vref', 'VREF'], ['vapp', 'VAPP'], ['ldr', 'Landing distance']],
};
// The rest of the Take-off Data Sheet in the Training Manual (6.5).
const REST = {
  takeoff: [
    ['airport', 'Airport', 2], ['date', 'Date', 2], ['atis', 'ATIS', 2], ['qnh', 'QNH', 2],
    ['rwy_condition', 'RWY condition', 4], ['zfw', 'ZFW', 2], ['tof', 'TOF', 2],
    ['mel', 'MEL / CDL / Special', 8],
    ['eosid', 'EOSID', 8, 'area'],
    ['flaps', 'Flaps', 2], ['trim', 'Trim', 2, undefined, 'T/O'], ['thrust', 'Thrust', 4, undefined, 'T/O'],
    ['acc_alt', 'ACC ALT', 4], ['msa', 'MSA', 4],
  ],
  landing: [['ldg_airport', 'Airport', 4], ['ldg_flaps', 'Flaps', 2], ['minimums', 'Minimums', 2]],
};
// Remembers which inputs the entered values belong to.
const SIG = { takeoff: '_calc_to', landing: '_calc_ldg' };

function useSheet(userId, lessonId) {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('');
  const timer = useRef(null);
  const latest = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setData(null); setStatus('');
    getSheet(userId, lessonId)
      .then((d) => { if (!cancelled) { setData(d || {}); latest.current = d || {}; } })
      .catch((e) => { if (!cancelled) { setData({}); setStatus('error:' + e.message); } });
    return () => { cancelled = true; };
  }, [userId, lessonId]);

  const flush = async () => {
    clearTimeout(timer.current);
    try { const where = await saveSheet(userId, lessonId, latest.current); setStatus(where === 'local' ? 'local' : 'saved'); } catch (e) { setStatus('error:' + e.message); }
  };

  // Save pending changes when the lesson changes or the page is left.
  useEffect(() => () => { if (timer.current) flush(); }, [userId, lessonId]);

  const patch = (values) => {
    const next = { ...latest.current, ...values };
    latest.current = next;
    setData(next);
    setStatus('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; flush(); }, 700);
  };
  const set = (key, value) => patch({ [key]: value });
  const clear = () => { latest.current = {}; setData({}); setStatus('saving'); flush(); };
  return { data, status, set, patch, clear };
}

function Field({ k, label, data, set, kind, placeholder, span = 1 }) {
  const id = 'f-' + k;
  return html`
    <div class="ds-cell" style=${{ gridColumn: `span ${span}` }}>
      <label class="ds-label" for=${id}>${label}</label>
      ${kind === 'area'
        ? html`<textarea id=${id} class="ds-input" rows="2" value=${data[k] || ''} onInput=${(e) => set(k, e.target.value)}></textarea>`
        : html`<input id=${id} class="ds-input" value=${data[k] || ''} placeholder=${placeholder || ''} autocomplete="off" autocapitalize="characters" onInput=${(e) => set(k, e.target.value)} />`}
    </div>`;
}

function Status({ status }) {
  if (status === 'saving') return html`<span class="muted small">Saving…</span>`;
  if (status === 'saved') return html`<span class="ok small">Saved</span>`;
  if (status === 'local') return html`<span class="warn small">Saved on this device · sent when online</span>`;
  if (status.startsWith('error:')) return html`<span class="warn small" role="alert">Not saved: ${status.slice(6)}</span>`;
  return html`<span class="muted small">Saved automatically</span>`;
}

// The row on top: inputs, Calculate, Tables, and one line saying what happened.
function CalcRow({ mode, data, tables, set, patch }) {
  const [tried, setTried] = useState(false);
  const [open, setOpen] = useState(false);
  const ev = evaluate(mode, data, tables);
  const keys = PERF_KEYS[mode];
  const bad = tried ? ev.problems.map((p) => p.key) : [];

  const calculate = (e) => {
    e.preventDefault();
    setTried(true);
    if (!ev.complete) return;
    patch({ ...ev.values, [SIG[mode]]: ev.sig });
    document.activeElement?.blur(); // close the keyboard on the iPad
  };

  const saved = data[SIG[mode]];
  const current = saved && saved === ev.sig && ev.complete;
  const label = (k) => RESULTS[mode].find(([key]) => key === k)[1];
  const illegible = current ? Object.keys(ev.values).filter((k) => !ev.values[k]) : [];
  const edited = current ? Object.keys(ev.values).filter((k) => ev.values[k] && (data[k] || '') !== ev.values[k]) : [];
  const problems = tried && !ev.complete ? [...ev.problems.map((p) => p.text), ...ev.sel.messages] : [];

  return html`
    <section class="panel calc" aria-label="Speeds and distance">
      <form class="calc-row" onSubmit=${calculate} autocomplete="off">
        ${INPUTS[mode].map(([k, lab, ph, basis]) => html`
          <div class=${cls('ds-cell calc-in', bad.includes(k) && 'bad')} style=${{ flexBasis: basis + 'px' }}>
            <label class="ds-label" for=${'f-' + k}>${lab}</label>
            <input id=${'f-' + k} class="ds-input" value=${data[k] || ''} placeholder=${ph} autocomplete="off" autocapitalize="characters"
              inputmode=${k === keys.weight ? 'numeric' : undefined} aria-invalid=${bad.includes(k) ? 'true' : undefined} onInput=${(e) => set(k, e.target.value)} />
          </div>`)}
        ${mode === 'takeoff' && html`
          <label class="ds-cell ds-check calc-in" style=${{ flexBasis: '96px' }}>
            <span class="ds-label">A/I on</span>
            <input type="checkbox" checked=${!!data.ai_on} onChange=${(e) => set('ai_on', e.target.checked)} />
          </label>`}
        <div class="calc-btns">
          <button class="btn btn-primary" disabled=${!tables.length}>Calculate</button>
          <button type="button" class="btn btn-ghost" disabled=${!tables.length} onClick=${() => setOpen(true)}>${IconTable({ size: 18 })} Tables</button>
        </div>
      </form>
      <div class="calc-note small" role="status">
        ${!tables.length ? html`<span class="muted">No performance tables loaded yet.</span>`
          : problems.length ? html`<span class="warn">${problems.join(' · ')}</span>`
          : current ? html`
              <span class="muted">From table ${cellName(ev.sel)} (${windText(ev.wc)}).</span>
              ${illegible.length > 0 && html`<span class="warn"> Not legible in the QRH scan: ${illegible.map(label).join(', ')}. Read it from the QRH itself.</span>`}
              ${edited.length > 0 && html`<span class="warn"> Changed by hand: ${edited.map((k) => `${label(k)} (table: ${ev.values[k]})`).join(', ')}.</span>`}`
          : saved ? html`<span class="warn">Inputs changed. The speeds and distance below belong to the old values: press Calculate again.</span>`
          : html`<span class="muted">Calculate enters the speeds and distance into the sheet below.</span>`}
      </div>
      ${open && html`<${TablesDialog} ev=${ev} tables=${tables} onClose=${() => setOpen(false)} />`}
    </section>`;
}

function Scenario({ sc }) {
  if (!sc) return html`<p class="muted small">No scenario for this lesson.</p>`;
  const dep = sc.weather?.[0];
  return html`
    <div class="ref">
      <div class="kv"><div class="kv-k">Airfield / RWY</div><div class="kv-v mono">${sc.airfield}</div></div>
      <div class="kv"><div class="kv-k">Sim position</div><div class="kv-v mono">${sc.sim_position}</div></div>
      ${(sc.weather || []).map((w) => html`<div class="kv"><div class="kv-k">Wx ${w.station}</div><div class="kv-v mono">${w.text}</div></div>`)}
      ${(sc.aircraft || []).map((l) => html`<div class="kv-v mono small">${l}</div>`)}
      <div class="kv"><div class="kv-k">RWY condition</div><div class="kv-v mono">${sc.runway?.condition}</div></div>
      <div class="kv"><div class="kv-k">Braking</div><div class="kv-v mono">${sc.runway?.braking}</div></div>
      <div class="kv"><div class="kv-k">EFP</div><div class="kv-v">${sc.efp}</div></div>
      <div class="kv"><div class="kv-k">MEL</div><div class="kv-v">${sc.mel}</div></div>
      ${!dep && html`<p class="muted small">No weather in the scenario.</p>`}
    </div>`;
}

export function PerformanceView({ lessons, tables = [] }) {
  const { route, lesson: lessonId, user } = app.get();
  const lesson = lessons.find((l) => l.id === lessonId) || lessons[0];
  const tab = route.detail === 'landing' ? 'landing' : 'takeoff';
  const { data, status, set, patch, clear } = useSheet(user.id, lesson.id);

  const stale = !!data?.[SIG[tab]] && data[SIG[tab]] !== evaluate(tab, data, tables).sig;

  const clearSheet = () => { if (confirm(`Clear your data sheet for ${lesson.id}?`)) clear(); };

  return html`
    <${PageHeader} kicker=${`${lesson.id} · Performance`} title=${tab === 'landing' ? 'Landing data' : 'Take-off data'}>
      <div class="seg-tabs" role="tablist">
        <a role="tab" aria-selected=${tab === 'takeoff'} class=${cls('seg-tab', tab === 'takeoff' && 'on')} href="#/performance/takeoff">Take Off</a>
        <a role="tab" aria-selected=${tab === 'landing'} class=${cls('seg-tab', tab === 'landing' && 'on')} href="#/performance/landing">Landing</a>
      </div>
    <//>
    <div class="perf">
      ${data && html`<${CalcRow} key=${lesson.id + tab} mode=${tab} data=${data} tables=${tables} set=${set} patch=${patch} />`}
      <section class="panel ds">
        <div class="ds-head">
          <h2 class="h2">${tab === 'landing' ? 'Landing data sheet' : 'Take-off data sheet'}</h2>
          <span class="row-end"><${Status} status=${status} /><button class="btn btn-ghost btn-sm" onClick=${clearSheet} disabled=${!data}>Clear</button></span>
        </div>
        ${!data ? html`<p class="muted pad">Loading…</p>` : html`
          <div class=${cls('ds-results', tab, stale && 'stale')}>
            ${RESULTS[tab].map(([k, label]) => html`<${Field} k=${k} label=${label} data=${data} set=${set} />`)}
          </div>
          <div class="ds-grid">
            ${REST[tab].map(([k, label, span, kind, ph]) => html`<${Field} k=${k} label=${label} span=${span} kind=${kind} placeholder=${ph} data=${data} set=${set} />`)}
          </div>`}
        <p class="fine pad">Only you can see this sheet. Speeds and distance come from the QRH tables; nothing else is checked by the app.</p>
      </section>
      <aside class="panel perf-ref">
        <h2 class="h2">Lesson scenario</h2>
        <${Scenario} sc=${lesson.scenario} />
        <a class="link-small" href="#/briefing">Full briefing →</a>
      </aside>
    </div>`;
}
