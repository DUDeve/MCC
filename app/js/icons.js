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

// Chart tools
export const IconHand = (o) => svg(html`<path d="M8 13V5.5a1.5 1.5 0 013 0V11M11 10V4.5a1.5 1.5 0 013 0V11M14 10.5V6a1.5 1.5 0 013 0v7.5c0 4-2.5 7-6.5 7-3 0-4.5-1.5-6-4l-2-3.5a1.5 1.5 0 012.6-1.5L8 15"></path>`, o);
export const IconPen = (o) => svg(html`<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 013 3L8 19z"></path><path d="M14.5 6.5l3 3"></path>`, o);
export const IconMarker = (o) => svg(html`<path d="M9 15l-4 4h6l1-1"></path><path d="M9 15l8.5-8.5a2.1 2.1 0 013 3L12 18z"></path>`, o);
export const IconLine = (o) => svg(html`<path d="M5 19L19 5"></path><circle cx="5" cy="19" r="1.5"></circle><circle cx="19" cy="5" r="1.5"></circle>`, o);
export const IconText = (o) => svg(html`<path d="M5 6V4h14v2M12 4v16M9 20h6"></path>`, o);
export const IconEraser = (o) => svg(html`<path d="M8 20h12M5.5 14.5l8-8a2 2 0 012.8 0l2.2 2.2a2 2 0 010 2.8L12 18H9z"></path>`, o);
export const IconUndo = (o) => svg(html`<path d="M9 14L4 9l5-5"></path><path d="M4 9h10a6 6 0 010 12h-3"></path>`, o);
export const IconTrash = (o) => svg(html`<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"></path>`, o);
export const IconPlus = (o) => svg(html`<path d="M12 5v14M5 12h14"></path>`, o);
export const IconMinus = (o) => svg(html`<path d="M5 12h14"></path>`, o);
export const IconFit = (o) => svg(html`<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"></path>`, o);
export const IconRotate = (o) => svg(html`<path d="M20 12a8 8 0 11-2.3-5.7"></path><path d="M20 4v5h-5"></path>`, o);
export const IconExpand = (o) => svg(html`<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"></path>`, o);
export const IconShrink = (o) => svg(html`<path d="M4 14h6v6M20 10h-6V4M10 14l-7 7M14 10l7-7"></path>`, o);
export const IconPrev = (o) => svg(html`<path d="M15 5l-7 7 7 7"></path>`, o);
export const IconNext = (o) => svg(html`<path d="M9 5l7 7-7 7"></path>`, o);
export const IconRedo = (o) => svg(html`<path d="M15 14l5-5-5-5"></path><path d="M20 9H10a6 6 0 000 12h3"></path>`, o);
export const IconSidebar = (o) => svg(html`<rect x="3" y="4" width="18" height="16" rx="2"></rect><path d="M9 4v16"></path>`, o);
export const IconFolder = (o) => svg(html`<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"></path><path d="M12 11v5M9.5 13.5h5"></path>`, o);
export const IconCloudOk = (o) => svg(html`<path d="M7 18a4 4 0 01-.5-8 6 6 0 0111.5 1.5A3.5 3.5 0 0117.5 18z"></path><path d="M9.5 13.5l2 2 3.5-3.5"></path>`, o);
export const IconShare = (o) => svg(html`<path d="M12 3v12M8 7l4-4 4 4"></path><path d="M8 11H6a1 1 0 00-1 1v8a1 1 0 001 1h12a1 1 0 001-1v-8a1 1 0 00-1-1h-2"></path>`, o);
export const IconAddSquare = (o) => svg(html`<rect x="4" y="4" width="16" height="16" rx="3"></rect><path d="M12 8v8M8 12h8"></path>`, o);
export const IconTable = (o) => svg(html`<rect x="3" y="4" width="18" height="16" rx="2"></rect><path d="M3 10h18M3 15h18M9 4v16M15 4v16"></path>`, o);
