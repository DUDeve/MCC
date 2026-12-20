import { html } from '../lib.js';
import { app, canEdit } from '../state.js';
import { PageHeader } from './layout.js';

const Row = ({ k, v, mono }) => (v ? html`<div class="kv"><div class="kv-k">${k}</div><div class=${mono ? 'kv-v mono' : 'kv-v'}>${v}</div></div>` : null);

export function BriefingView({ lessons }) {
  const { lesson: lessonId, profile } = app.get();
  const lesson = lessons.find((l) => l.id === lessonId) || lessons[0];
  const sc = lesson?.scenario;

  return html`
    <${PageHeader} kicker=${`${lesson?.id || ''} · Mission data`} title=${`Briefing ${lesson?.title || ''}`}>
      ${canEdit(profile) && sc && html`<a class="btn btn-ghost" href=${'#/edit/lesson/' + encodeURIComponent(lesson.id)}>Edit</a>`}
    <//>
    ${!sc
      ? html`<section class="panel empty-panel"><p class="muted">No briefing data for this lesson yet.</p></section>`
      : html`
        <div class="brief-hero panel">
          <div><div class="label">ATC callsign</div><div class="brief-callsign mono">${sc.callsign}</div></div>
          <div><div class="label">Airfield and runway</div><div class="brief-big mono">${sc.airfield}</div></div>
          <div><div class="label">Simulator position</div><div class="brief-big mono">${sc.sim_position}</div></div>
        </div>

        <div class="brief-grid">
          <section class="panel brief-card">
            <h2 class="h2">Flight</h2>
            <${Row} k="Routing" v=${sc.routing} mono />
            <${Row} k="Cruise" v=${sc.cruise} mono />
            <${Row} k="Alternate" v=${sc.alternate} mono />
            <${Row} k="EFP" v=${sc.efp} />
            <${Row} k="Performance" v=${sc.performance} />
          </section>

          <section class="panel brief-card">
            <h2 class="h2">Aircraft data</h2>
            ${(sc.aircraft || []).map((line) => html`<div class="kv-v mono brief-line">${line}</div>`)}
            <div class="brief-sub">
              <${Row} k="Runway condition" v=${sc.runway?.condition} mono />
              <${Row} k="Braking action" v=${sc.runway?.braking} mono />
            </div>
          </section>

          <section class="panel brief-card brief-wide">
            <h2 class="h2">Weather</h2>
            ${(sc.weather || []).map((w) => html`
              <div class="wx"><span class="wx-st mono">${w.station}</span><span class="mono">${w.text}</span></div>`)}
          </section>

          <section class="panel brief-card">
            <h2 class="h2">NOTAMs</h2>
            ${(sc.notams || []).map((n) => html`
              <div class="wx"><span class="wx-st mono">${n.station}</span><span>${n.text || '—'}</span></div>`)}
            <div class="brief-sub">
              <${Row} k="SIGMET" v=${sc.sigmet} />
              <${Row} k="MEL items" v=${sc.mel} />
            </div>
          </section>

          <section class="panel brief-card">
            <h2 class="h2">Briefing items</h2>
            <ul class="brief-items">
              ${(sc.briefing_items || []).map((it) => html`<li>${it}</li>`)}
            </ul>
          </section>
        </div>
        <p class="fine">Charts for this lesson: see Charts. Source: ${sc.source || 'lesson mission data'}.</p>`}`;
}
