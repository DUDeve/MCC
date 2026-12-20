import { html, useState, cls } from '../lib.js';
import { app, canEdit } from '../state.js';
import { Blocks } from '../blocks.js';
import { IconBack } from '../icons.js';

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
        <div class="legend"><span class="badge-m">M</span> red mark = contains memory items</div>
        <ol class="ab-list">
          ${shown.map((a) => html`
            <li>
              <a href=${'#/abnormals/' + a.slug} class=${cls('ab-link', selected?.slug === a.slug && 'active', a.memory && 'is-memory')}>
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
  const { profile } = app.get();
  return html`
    <article class=${cls('panel proc', p.memory && 'is-memory')} key=${p.slug}>
      <a href="#/abnormals" class="back-link">${IconBack({ size: 18 })} All abnormals</a>
      <div class="row-between">
        <div class="row-end"><span class="kicker">QRH · Tab ${p.tab}</span>${p.memory && html`<span class="mem-tag"><span class="badge-m">M</span> Memory items</span>`}</div>
        ${canEdit(profile) && html`<a class="btn btn-ghost btn-sm" href=${'#/edit/abnormal/' + p.slug}>Edit</a>`}
      </div>
      <h2 class="proc-title">${p.title}</h2>
      ${p.subtitle && html`<div class="muted">${p.subtitle}</div>`}
      ${p.blocks
        ? html`<${Blocks} blocks=${p.blocks} docs=${all} linkBase="#/abnormals/" />`
        : html`<p class="pending-note">No text for this procedure yet.</p>`}
      ${p.source && html`<p class="fine">Source: ${p.source}</p>`}
    </article>`;
}
