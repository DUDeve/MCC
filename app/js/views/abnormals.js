import { html, useState, cls } from '../lib.js';
import { app } from '../state.js';
import { IconDiamond, IconBack } from '../icons.js';

export function AbnormalsView({ abnormals }) {
  const { route } = app.get();
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const shown = needle ? abnormals.filter((a) => `${a.tab} ${a.title} ${a.subtitle}`.toLowerCase().includes(needle)) : abnormals;
  const selected = abnormals.find((a) => a.slug === route.detail) || null;

  return html`
    <div class=${cls('split', selected ? 'has-detail' : 'no-detail')}>
      <section class="ab-side">
        <h1 class="h1-plain">Abnormals</h1>
        <label for="abq" class="sr-only">Search procedures</label>
        <input id="abq" type="search" class="input" placeholder="Search procedures" value=${q} onInput=${(e) => setQ(e.target.value)} />
        <div class="legend"><span class="badge-m">M</span> contains memory items</div>
        <ol class="ab-list">
          ${shown.map((a) => html`
            <li>
              <a href=${'#/abnormals/' + a.slug} class=${cls('ab-link', selected?.slug === a.slug && 'active')}>
                <span class="ab-n mono">${a.tab}</span>
                <span class="grow">${a.title}</span>
                ${a.memory && html`<span class="badge-m" title="Memory items">M</span>`}
              </a>
            </li>`)}
          ${shown.length === 0 && html`<li class="muted small pad">No procedure matches “${q}”.</li>`}
        </ol>
      </section>
      ${selected
        ? html`<${Procedure} p=${selected} all=${abnormals} />`
        : html`<section class="panel empty-panel"><p class="muted">Choose a procedure on the left.</p></section>`}
    </div>`;
}

function Procedure({ p, all }) {
  return html`
    <article class="panel proc">
      <a href="#/abnormals" class="back-link">${IconBack({ size: 18 })} All abnormals</a>
      <div class="kicker">QRH · Tab ${p.tab}</div>
      <h2 class="proc-title">${p.title}</h2>
      ${p.subtitle && html`<div class="muted">${p.subtitle}</div>`}
      ${p.blocks
        ? html`<div class="blocks">${p.blocks.map((b) => html`<${Block} b=${b} all=${all} />`)}</div>`
        : html`<p class="pending-note">The text of this procedure is added in the next step (content import from the QRH).</p>`}
    </article>`;
}

function Block({ b, all }) {
  switch (b.type) {
    case 'step':
      return html`
        <div class="step">
          <div>
            <div class="step-action">${b.n ? `${b.n}. ` : ''}${b.action}</div>
            ${b.sub && html`<div class="step-sub">${b.sub}</div>`}
          </div>
          <div class="step-resp">
            ${b.response && html`<div class="mono">${b.response}</div>`}
            ${b.monitored && html`<div class="monitored mono">MONITORED ACTION</div>`}
          </div>
          <div>${b.who && html`<span class="who mono">${b.who}</span>`}</div>
        </div>`;
    case 'condition':
      return html`
        <div class="cond">
          <div class="cond-head">${IconDiamond({ size: 16 })} ${b.text}</div>
          <div class="cond-body">${(b.blocks || []).map((c) => html`<${Block} b=${c} all=${all} />`)}</div>
        </div>`;
    case 'note':
      return html`<p class="note"><b>Note:</b> ${b.text}</p>`;
    case 'caution':
      return html`<div class="caution"><div class="caution-label mono">CAUTION</div>${b.text}</div>`;
    case 'ref': {
      const target = all.find((a) => a.slug === b.target);
      return html`
        <div class="step">
          <div class="step-action">${b.n ? `${b.n}. ` : ''}${b.text} ${target ? html`<a href=${'#/abnormals/' + target.slug}>${b.label}</a>` : b.label} ${b.after || ''}</div>
          <div></div><div></div>
        </div>`;
    }
    case 'text':
      return html`<p class="plain">${b.text}</p>`;
    case 'end':
      return html`<div class="proc-end mono">PROCEDURE COMPLETED</div>`;
    default:
      return null;
  }
}
