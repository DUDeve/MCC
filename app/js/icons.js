// Small inline stroke icons (decorative unless a label is given).
import { html } from './lib.js';

const svg = (paths, { size = 20, stroke = 'currentColor', width = 2, label } = {}) => html`
  <svg width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke=${stroke} stroke-width=${width}
    stroke-linecap="round" stroke-linejoin="round" aria-hidden=${label ? undefined : 'true'}
    role=${label ? 'img' : undefined} aria-label=${label}>${paths}</svg>`;

export const IconCheck = (o) => svg(html`<path d="M5 12l5 5 9-10"></path>`, o);
export const IconLogo = (o) => svg(html`<circle cx="12" cy="12" r="9"></circle><path d="M3 12h6l2-3 2 6 2-3h6"></path>`, { width: 1.6, ...o });
export const IconMenu = (o) => svg(html`<path d="M4 7h16M4 12h16M4 17h16"></path>`, o);
export const IconClose = (o) => svg(html`<path d="M6 6l12 12M18 6L6 18"></path>`, o);
export const IconDiamond = (o) => svg(html`<path d="M12 2l10 10-10 10L2 12z"></path>`, o);
export const IconBack = (o) => svg(html`<path d="M15 5l-7 7 7 7"></path>`, o);
