// Performance: the student's own take-off data sheet per lesson (saved
// automatically, not checked) next to the lesson scenario for reference.
import { html, useState, useEffect, useRef, cls } from '../lib.js';
import { app } from '../state.js';
import { getSheet, saveSheet } from '../api.js';
import { PageHeader } from './layout.js';
import { PerfTables } from './perftables.js';

// Layout follows the Take-off Data Sheet in the Training Manual (6.5).
const TO_ROWS = [
  [['airport', 'Airport', 2], ['date', 'Date', 2], ['rwy', 'RWY', 2], ['atis', 'ATIS', 2]],
  [['wind', 'Wind', 2, undefined, '310/12'], ['oat', 'OAT', 1], ['qnh', 'QNH', 1], ['rwy_condition', 'RWY condition', 4]],
  [['mel', 'MEL / CDL / Special', 8]],
  [['eosid', 'EOSID', 8, 'area']],
  [['venr', 'VENR', 2], ['ai_on', 'A/I ON', 2, 'check'], ['acc_alt', 'ACC ALT', 2], ['msa', 'MSA', 2]],
];
const SPEEDS = [['v1', 'V1'], ['vr', 'VR'], ['v2', 'V2']];
const WEIGHTS = [['zfw', 'ZFW'], ['tof', 'TOF'], ['tow', 'TOW / MATOW'], ['tofl', 'TOFL']];
const CONFIG = [['flaps', 'Flaps'], ['trim', 'Trim', 'T/O'], ['thrust', 'Thrust', 'T/O']];
const LANDING = [['ldg_airport', 'Airport'], ['ldg_rwy', 'RWY'], ['ldg_wind', 'Wind', '310/12'], ['ldg_oat', 'OAT'], ['ldg_weight', 'Landing weight'], ['vref', 'VREF'], ['vapp', 'VAPP'], ['ldr', 'Landing distance'], ['ldg_flaps', 'Flaps'], ['minimums', 'Minimums']];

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

  const set = (key, value) => {
    const next = { ...latest.current, [key]: value };
    latest.current = next;
    setData(next);
    setStatus('saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; flush(); }, 700);
  };
  const clear = () => { latest.current = {}; setData({}); setStatus('saving'); flush(); };
  return { data, status, set, clear };
}

function Field({ k, label, data, set, kind, placeholder, span = 1 }) {
  const id = 'f-' + k;
  if (kind === 'check') {
    return html`
      <label class="ds-cell ds-check" style=${{ gridColumn: `span ${span}` }}>
        <span class="ds-label">${label}</span>
        <input type="checkbox" checked=${!!data[k]} onChange=${(e) => set(k, e.target.checked)} />
      </label>`;
  }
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
  const { data, status, set, clear } = useSheet(user.id, lesson.id);

  const clearSheet = () => { if (confirm(`Clear your data sheet for ${lesson.id}?`)) clear(); };

  return html`
    <${PageHeader} kicker=${`${lesson.id} · Performance`} title=${tab === 'landing' ? 'Landing data' : 'Take-off data'}>
      <div class="seg-tabs" role="tablist">
        <a role="tab" aria-selected=${tab === 'takeoff'} class=${cls('seg-tab', tab === 'takeoff' && 'on')} href="#/performance/takeoff">Take Off</a>
        <a role="tab" aria-selected=${tab === 'landing'} class=${cls('seg-tab', tab === 'landing' && 'on')} href="#/performance/landing">Landing</a>
      </div>
    <//>
    <div class="perf">
      <section class="panel ds">
        <div class="ds-head">
          <h2 class="h2">${tab === 'landing' ? 'Landing data' : 'Take-off data sheet'}</h2>
          <span class="row-end"><${Status} status=${status} /><button class="btn btn-ghost btn-sm" onClick=${clearSheet} disabled=${!data}>Clear</button></span>
        </div>
        ${!data
          ? html`<p class="muted pad">Loading…</p>`
          : tab === 'takeoff'
            ? html`
              <div class="ds-grid">
                ${TO_ROWS.map((row) => row.map(([k, label, span, kind, ph]) => html`<${Field} k=${k} label=${label} span=${span} kind=${kind} placeholder=${ph} data=${data} set=${set} />`))}
              </div>
              <div class="ds-split">
                <div class="ds-grid ds-speeds">
                  ${SPEEDS.map(([k, label]) => html`<${Field} k=${k} label=${label} span=${8} data=${data} set=${set} />`)}
                </div>
                <div class="ds-grid ds-rest">
                  ${WEIGHTS.map(([k, label]) => html`<${Field} k=${k} label=${label} span=${4} data=${data} set=${set} />`)}
                  ${CONFIG.map(([k, label, ph]) => html`<${Field} k=${k} label=${label} span=${4} placeholder=${ph} data=${data} set=${set} />`)}
                </div>
              </div>`
            : html`
              <div class="ds-grid">
                ${LANDING.map(([k, label, ph]) => html`<${Field} k=${k} label=${label} span=${2} placeholder=${ph} data=${data} set=${set} />`)}
              </div>
              `}
        <p class="fine pad">Only you can see this sheet. It is not checked by the app.</p>
      </section>
      <aside class="panel perf-ref">
        <h2 class="h2">Lesson scenario</h2>
        <${Scenario} sc=${lesson.scenario} />
        <a class="link-small" href="#/briefing">Full briefing →</a>
      </aside>
      <${PerfTables} mode=${tab} tables=${tables} sheet=${data} set=${set} />
    </div>`;
}
