import { html, useState, useEffect, cls } from '../lib.js';
import { DEMO } from '../config.js';
import { app, setLesson, signOut, isAdmin, ROLE_LABELS, setDemoRole } from '../state.js';
import { resetAll } from '../progress.js';
import { IconLogo, IconMenu, IconClose, IconSidebar } from '../icons.js';

const NAV = [
  ['briefing', 'Briefing'],
  ['checklists', 'Normal Checklists'],
  ['abnormals', 'Abnormals'],
  ['performance', 'Performance'],
  ['limitations', 'Limitations'],
  ['procedures', 'Procedures'],
  ['charts', 'Charts'],
];

const initials = (p) => (p?.full_name || p?.email || '?').split(/[\s.@]+/).filter(Boolean).slice(0, 2).map((s) => s[0].toUpperCase()).join('');

export function Layout({ lessons, children }) {
  const { route, lesson, profile, chartsFull } = app.get();
  const [open, setOpen] = useState(false);
  const charts = route.section === 'charts' && route.detail !== 'manage';
  useEffect(() => setOpen(false), [route.section, route.detail]);

  const newFlight = () => {
    if (confirm('Start a new flight? All checklists are reset.')) resetAll();
  };

  return html`
    <div class=${cls('shell', charts && chartsFull && 'shell-full')}>
      <header class="topbar">
        <button class="icon-btn" aria-label=${open ? 'Close menu' : 'Open menu'} aria-expanded=${open} onClick=${() => setOpen(!open)}>
          ${open ? IconClose() : IconMenu()}
        </button>
        <span class="topbar-title">MCC · ${lessons.find((l) => l.id === lesson)?.title || lesson}</span>
      </header>

      <aside class=${cls('sidebar', open && 'open')}>
        <div class="brand">
          ${IconLogo({ size: 28, stroke: 'var(--accent)' })}
          <div class="grow">
            <div class="brand-name">MCC</div>
            <div class="brand-sub">Training Companion</div>
          </div>
          ${charts && html`<button type="button" class="icon-btn side-hide" aria-label="Hide menu" title="Hide menu (more room for the chart)" onClick=${() => app.set({ chartsFull: true })}>${IconSidebar()}</button>`}
        </div>

        <div class="field">
          <label for="lesson">Lesson</label>
          <select id="lesson" class="select mono" value=${lesson} onChange=${(e) => setLesson(e.target.value)}>
            ${lessons.map((l) => html`<option value=${l.id}>${l.title || l.id}</option>`)}
          </select>
        </div>

        <nav class="nav" aria-label="Sections">
          ${NAV.map(([id, label]) => html`
            <a href=${'#/' + id} class=${cls(route.section === id && 'active')} aria-current=${route.section === id ? 'page' : undefined}>${label}</a>`)}
        </nav>

        ${isAdmin(profile) && html`
          <div class="nav-group">
            <div class="label">Admin</div>
            <nav class="nav" aria-label="Admin">
              <a href="#/admin" class=${cls(route.section === 'admin' && 'active')}>Users & activity</a>
            </nav>
          </div>`}

        <div class="sidebar-foot">
          <button class="btn btn-warn" onClick=${newFlight}>New flight</button>
          <a href="#/account" class="user-chip">
            <span class="avatar">${initials(profile)}</span>
            <span class="user-meta">
              <span class="user-name">${profile?.full_name || profile?.email}</span>
              <span class="user-role">${ROLE_LABELS[profile?.role] || ''}</span>
            </span>
          </a>
          ${DEMO ? html`
            <div class="field demo-role">
              <label for="demoRole">Demo: role</label>
              <select id="demoRole" class="select" value=${profile?.role} onChange=${(e) => setDemoRole(e.target.value)}>
                <option value="read">Read</option><option value="edit">Edit</option><option value="admin">Full access</option>
              </select>
            </div>` : html`<button class="btn btn-ghost btn-sm" onClick=${signOut}>Sign out</button>`}
        </div>
      </aside>
      ${open && html`<div class="scrim" onClick=${() => setOpen(false)}></div>`}

      <main class=${cls('main', charts && 'main-charts')} id="main">
        ${DEMO && html`<div class="demo-banner">Demo mode – no login, content from the bundled files. Changes stay on this device.</div>`}
        ${children}
      </main>
    </div>`;
}

export function PageHeader({ kicker, title, children }) {
  return html`
    <header class="page-head">
      <div>
        <div class="kicker">${kicker}</div>
        <h1>${title}</h1>
      </div>
      ${children}
    </header>`;
}
