// Procedures and Limitations: tabs across the top, the content scrolls below.
import { html, cls } from '../lib.js';
import { app, canEdit } from '../state.js';
import { Blocks } from '../blocks.js';
import { PageHeader } from './layout.js';

export function TabbedDocsView({ docs, section, title, kind }) {
  const { route, lesson, profile } = app.get();
  const selected = docs.find((d) => d.slug === route.detail) || docs[0];

  return html`
    <${PageHeader} kicker=${`${lesson} · ${title}`} title=${title}>
      ${canEdit(profile) && selected && html`<a class="btn btn-ghost" href=${`#/edit/${kind}/${selected.slug}`}>Edit</a>`}
    <//>
    <nav class="tabs" aria-label=${title}>
      ${docs.map((d) => html`
        <a href=${`#/${section}/${d.slug}`} class=${cls('tab', d.slug === selected?.slug && 'active')}
           aria-current=${d.slug === selected?.slug ? 'page' : undefined}>${d.title}</a>`)}
    </nav>
    <div class="split single">
      ${selected
        ? html`<article class="panel proc doc" key=${selected.slug}>
            <${Blocks} blocks=${selected.blocks} docs=${docs} linkBase=${`#/${section}/`} />
            ${selected.source && html`<p class="fine">Source: ${selected.source}</p>`}
          </article>`
        : html`<section class="panel empty-panel"><p class="muted">No content yet.</p></section>`}
    </div>`;
}
