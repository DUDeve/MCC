// Renders structured content blocks (abnormals, procedures, limitations).
import { html } from './lib.js';
import { IconDiamond } from './icons.js';

const lines = (t) => String(t || '').split('\n');

// "Item … action" → item with a dotted leader to the action.
function Line({ text }) {
  const i = text.indexOf(' … ');
  if (i < 0) return html`<div class="pl">${text}</div>`;
  return html`<div class="pl lead"><span>${text.slice(0, i)}</span><span class="dots"></span><span class="act">${text.slice(i + 3)}</span></div>`;
}

const Cell = ({ text }) => html`<div class="pcell">${text ? lines(text).map((t) => html`<${Line} text=${t} />`) : ''}</div>`;

export function Blocks({ blocks, docs = [], linkBase = '#/abnormals/' }) {
  return html`<div class="blocks">${(blocks || []).map((b) => html`<${Block} b=${b} docs=${docs} linkBase=${linkBase} />`)}</div>`;
}

function Block({ b, docs, linkBase }) {
  switch (b.type) {
    case 'step':
      return html`
        <div class=${b.memory ? 'step mem' : 'step'}>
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
          <div class=${b.memory ? 'cond-head mem' : 'cond-head'}>${IconDiamond({ size: 16 })} ${b.text}</div>
          <div class="cond-body">${(b.blocks || []).map((c) => html`<${Block} b=${c} docs=${docs} linkBase=${linkBase} />`)}</div>
        </div>`;
    case 'section':
      return html`<h3 class="b-section">${b.text}</h3>`;
    case 'heading':
      return html`<h4 class="b-heading">${b.text}</h4>`;
    case 'text':
      return html`<p class="plain pre">${b.text}</p>`;
    case 'info':
      return html`<div class="info pre">${b.text}</div>`;
    case 'list':
      return html`<ul class="b-list">${(b.items || []).map((it) => html`<li>${it}</li>`)}</ul>`;
    case 'note':
      return html`<p class="note pre"><b>Note:</b> ${b.text}</p>`;
    case 'caution':
      return html`<div class="caution pre"><div class="caution-label mono">CAUTION</div>${b.text}</div>`;
    case 'warning':
      return html`<div class="caution warning pre"><div class="caution-label mono">WARNING</div>${b.text}</div>`;
    case 'table':
      return html`
        <div class="b-table-wrap">
          ${b.caption && html`<div class="b-caption">${b.caption}</div>`}
          <table class="b-table">
            ${b.head && html`<thead><tr>${b.head.map((h) => html`<th scope="col">${h}</th>`)}</tr></thead>`}
            <tbody>${(b.rows || []).map((r) => html`<tr>${r.map((c, i) => (i === 0 && !b.head ? html`<th scope="row" class="pre">${c}</th>` : html`<td class="pre">${c}</td>`))}</tr>`)}</tbody>
          </table>
        </div>`;
    case 'ref': {
      const target = docs.find((d) => d.slug === b.target);
      return html`
        <div class=${b.memory ? 'step mem' : 'step'}>
          <div class="step-action">${b.n ? `${b.n}. ` : ''}${b.text} ${target ? html`<a href=${linkBase + target.slug}>${b.label}</a>` : b.label} ${b.after || ''}</div>
          <div></div><div></div>
        </div>`;
    }
    case 'end':
      return html`<div class="proc-end mono">PROCEDURE COMPLETED</div>`;
    case 'cols':
      return html`<div class="prow phead"><div>${b.l}</div><div>${b.r}</div></div>`;
    case 'row':
      return html`<div class="prow"><${Cell} text=${b.l} /><${Cell} text=${b.r} /></div>`;
    case 'band':
      return html`<div class=${'pband pre' + (b.strong ? ' strong' : '')}>${b.text}</div>`;
    case 'cllink':
      return html`
        <a class="cl-jump" href=${'#/checklists/' + b.slug}>
          <span class="cl-jump-label">${b.label || 'Checklist'}</span>
          <span class="cl-jump-go">Open checklist →</span>
        </a>`;
    case 'checklist':
      return html`
        <div class="mini-cl">
          <div class="mini-cl-title">${b.title}</div>
          ${(b.items || []).map((it) => (it.type === 'divider'
            ? html`<div class="cl-divider">${it.text}</div>`
            : html`<div class="mini-cl-row"><span class="strong">${it.item}</span><span class="mono">${it.response}</span><span class="who mono">${it.who}</span></div>`))}
        </div>`;
    default:
      return null;
  }
}
