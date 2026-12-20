import { html, useStore, cls } from '../lib.js';
import { app, go, canEdit } from '../state.js';
import { progress, itemKey, isChecked, setChecked, resetChecklist, resetAll, checklistStatus } from '../progress.js';
import { PageHeader } from './layout.js';
import { IconCheck, IconBack } from '../icons.js';

function StatusMark({ st }) {
  if (st.status === 'done') return IconCheck({ size: 20, stroke: 'var(--green)', width: 2.4, label: 'complete' });
  if (st.status === 'open') return html`<span class="badge-open">${st.open} open</span>`;
  return null;
}

export function ChecklistsView({ checklists }) {
  useStore(progress);
  const { route } = app.get();

  const statuses = Object.fromEntries(checklists.map((c) => [c.slug, checklistStatus(c)]));
  const firstIncomplete = checklists.find((c) => statuses[c.slug].status !== 'done') || checklists[0];
  const selected = checklists.find((c) => c.slug === route.detail) || firstIncomplete;
  const doneCount = checklists.filter((c) => statuses[c.slug].status === 'done').length;

  return html`
    <${PageHeader} kicker="QRH · Normal checklists" title="Normal Checklists">
      <div class="row-end cl-head-actions">
      <button type="button" class="btn btn-warn btn-sm" onClick=${() => { if (confirm('Reset all checklists? Every ticked item is cleared.')) resetAll(); }}>Reset all</button>
      <div class="progress-total" aria-label=${`${doneCount} of ${checklists.length} checklists complete`}>
        <span class="mono big">${doneCount}<span class="muted">/${checklists.length}</span></span>
        <span class="bar"><span style=${{ width: `${(doneCount / Math.max(1, checklists.length)) * 100}%` }}></span></span>
      </div>
      </div>
    <//>
    <div class=${cls('split', route.detail ? 'has-detail' : 'no-detail')}>
      <ol class="cl-list">
        ${checklists.map((c) => html`
          <li>
            <a href=${'#/checklists/' + c.slug} class=${cls('cl-link', selected?.slug === c.slug && 'active')}
               aria-current=${selected?.slug === c.slug ? 'true' : undefined}>
              <span class="grow">${c.title}</span>
              <${StatusMark} st=${statuses[c.slug]} />
            </a>
          </li>`)}
      </ol>
      ${selected && html`<${ChecklistPanel} checklist=${selected} checklists=${checklists} />`}
    </div>`;
}

function ChecklistPanel({ checklist, checklists }) {
  const items = checklist.items || [];
  const st = checklistStatus(checklist);
  const currentIndex = items.findIndex((it, i) => it.type === 'item' && !isChecked(checklist.slug, itemKey(i, it)));
  const idx = checklists.findIndex((c) => c.slug === checklist.slug);
  const next = checklists[idx + 1];

  const toggle = (i, it) => setChecked(checklist.slug, itemKey(i, it), !isChecked(checklist.slug, itemKey(i, it)));
  const checkCurrent = () => {
    if (currentIndex >= 0) setChecked(checklist.slug, itemKey(currentIndex, items[currentIndex]), true);
  };

  return html`
    <section class="panel cl-panel" aria-labelledby="cl-title">
      <div class="panel-head">
        <a href="#/checklists" class="back-link">${IconBack({ size: 18 })} All checklists</a>
        <h2 id="cl-title">${checklist.title} Checklist</h2>
        <span class="row-end">
          <span class="mono muted small">${st.done}/${st.total} checked</span>
          ${canEdit(app.get().profile) && html`<a class="btn btn-ghost btn-sm" href=${'#/edit/checklist/' + checklist.slug}>Edit</a>`}
        </span>
      </div>
      <div class="cl-items">
        ${items.map((it, i) => {
          if (it.type === 'divider') return html`<div class="cl-divider">${it.text}</div>`;
          const done = isChecked(checklist.slug, itemKey(i, it));
          const current = i === currentIndex;
          return html`
            <button class=${cls('cl-row', done && 'done', current && 'current')} aria-pressed=${done} onClick=${() => toggle(i, it)}>
              <span class="cl-box">${done ? IconCheck({ size: 20, stroke: 'var(--green)', width: 2.6 }) : null}</span>
              <span class="cl-item">${it.item}</span>
              <span class="cl-resp mono">${it.response}</span>
              <span class="who mono">${it.who}</span>
            </button>`;
        })}
      </div>
      <div class="panel-foot">
        <button class="btn btn-ghost" onClick=${() => resetChecklist(checklist.slug)}>Reset checklist</button>
        ${st.open > 0
          ? html`<button class="btn btn-primary btn-big" onClick=${checkCurrent}>Check · ${items[currentIndex]?.item}</button>`
          : next
            ? html`<button class="btn btn-success btn-big" onClick=${() => go('checklists/' + next.slug)}>Complete · Next: ${next.title} →</button>`
            : html`<span class="done-note">${IconCheck({ size: 20, stroke: 'var(--green)' })} All checklists complete</span>`}
      </div>
    </section>`;
}
