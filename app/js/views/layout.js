import { html, useState, useEffect, cls } from '../lib.js';
import { DEMO } from '../config.js';
import { APP_VERSION } from '../changelog.js';
import { app, setLesson, signOut, isAdmin, canEdit, setDemoRole, applyUpdate } from '../state.js';
import { IconLogo, IconMenu, IconClose, IconSidebar } from '../icons.js';
import { InstallHint } from '../install.js';

// Two levels: what belongs to the selected lesson, and what is the same for every lesson.
const LESSON_NAV = [
  ['briefing', 'Briefing'],
  ['performance', 'Performance'],
  ['charts', 'Charts'],
];
const REF_NAV = [
  ['checklists', 'Normal Checklists'],
  ['abnormals', 'Abnormals'],
  ['procedures', 'Procedures'],
  ['limitations', 'Limitations'],
];

const initials = (p) => (p?.full_name || p?.email || '?').split(/[\s.@]+/).filter(Boolean).slice(0, 2).map((s) => s[0].toUpperCase()).join('');

export function Layout({ lessons, children }) {
  const { route, lesson, profile, chartsFull, online, updateReady, updateVersion } = app.get();
  const [open, setOpen] = useState(false);
  const charts = route.section === 'charts' && route.detail !== 'manage';
  useEffect(() => setOpen(false), [route.section, route.detail]);

  const navLink = (id, label) => html`
    <a href=${'#/' + id} class=${cls(route.section === id && 'active')} aria-current=${route.section === id ? 'page' : undefined}>${label}</a>`;

  return html`
    <div class=${cls('shell', charts && chartsFull && 'shell-full')}>
      <header class="topbar">
        <button class="icon-btn" aria-label=${open ? 'Close menu' : 'Open menu'} aria-expanded=${open} onClick=${() => setOpen(!open)}>
          ${open ? IconClose() : IconMenu()}
        </button>
        <span class="topbar-title">MCC · ${lessons.find((l) => l.id === lesson)?.title || lesson}</span>
        ${!online && html`<span class="top-offline" role="status"><span class="off-dot"></span>Offline</span>`}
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

        <div class="lesson-box">
          <label for="lesson" class="sr-only">Lesson</label>
          <select id="lesson" class="lesson-select" value=${lesson} onChange=${(e) => setLesson(e.target.value)}>
            ${lessons.map((l) => html`<option value=${l.id}>${l.title || l.id}</option>`)}
          </select>
          <nav class="nav nav-sub" aria-label="This lesson">
            ${LESSON_NAV.map(([id, label]) => navLink(id, label))}
          </nav>
        </div>

        <div class="nav-group">
          <div class="label">General</div>
          <nav class="nav" aria-label="Checklists and procedures">
            ${REF_NAV.map(([id, label]) => navLink(id, label))}
          </nav>
        </div>

        ${isAdmin(profile) && html`
          <div class="nav-group">
            <div class="label">Admin</div>
            <nav class="nav" aria-label="Admin">
              <a href="#/admin" class=${cls(route.section === 'admin' && 'active')}>Users & activity</a>
            </nav>
          </div>`}

        <div class="sidebar-foot">
          ${!online && html`<div class="side-offline" role="status" title="You see the content saved on this device. Your entries are sent when you are back online.">
            <span class="off-dot"></span><span><b>Offline</b><br /><span class="small">Saved content · entries sent later</span></span></div>`}
          <a href="#/account" class="user-chip">
            <span class="avatar">${initials(profile)}</span>
            <span class="user-meta">
              <span class="user-name">${profile?.full_name || profile?.email}</span>
            </span>
          </a>
          ${DEMO ? html`
            <div class="field demo-role">
              <label for="demoRole">Demo: role</label>
              <select id="demoRole" class="select" value=${profile?.role} onChange=${(e) => setDemoRole(e.target.value)}>
                <option value="read">Read</option><option value="edit">Edit</option><option value="admin">Full access</option>
              </select>
            </div>` : html`<button class="btn btn-ghost btn-sm" onClick=${signOut}>Sign out</button>`}
          <p class="sim-only">For simulator use only</p>
          ${canEdit(profile)
            ? html`<a class="app-ver" href="#/changes">Version ${APP_VERSION} · What's new</a>`
            : html`<p class="app-ver">Version ${APP_VERSION}</p>`}
        </div>
      </aside>
      ${open && html`<div class="scrim" onClick=${() => setOpen(false)}></div>`}

      <main class=${cls('main', charts && 'main-charts')} id="main">
        ${DEMO && html`<div class="demo-banner">Demo mode – no login, content from the bundled files. Changes stay on this device.</div>`}
        ${updateReady && html`<div class="net-banner update" role="status"><span>${updateVersion ? `Version ${updateVersion}` : 'A new version'} of the app is available.${canEdit(profile) ? html` <a href="#/changes">What's new</a>` : ''}</span><button type="button" class="btn btn-primary btn-sm" onClick=${applyUpdate}>Reload now</button></div>`}
        ${!charts && html`<${InstallHint} banner />`}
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
