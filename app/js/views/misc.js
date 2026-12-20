import { html, useState, useEffect } from '../lib.js';
import { DEMO } from '../config.js';
import { app, ROLE_LABELS, setMyName, setPassword, signOut, appVersion, checkForUpdate, applyUpdate } from '../state.js';
import { PageHeader } from './layout.js';

const PLANNED = {
};

export function PlannedView({ section }) {
  const [title, text] = PLANNED[section] || ['Not found', 'This page does not exist.'];
  const { lesson } = app.get();
  return html`
    <${PageHeader} kicker=${lesson} title=${title} />
    <section class="panel empty-panel"><p class="muted">${text}</p><p class="fine">Coming in one of the next build steps.</p></section>`;
}

export function AccountView() {
  const { profile } = app.get();
  const [name, setName] = useState(profile.full_name || '');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const saveName = async (e) => {
    e.preventDefault(); setMsg(''); setError('');
    try { await setMyName(name); setMsg('Name saved.'); } catch (err) { setError(err.message); }
  };
  const savePw = async (e) => {
    e.preventDefault(); setMsg(''); setError('');
    if (pw.length < 10) { setError('Please use at least 10 characters.'); return; }
    try { await setPassword(pw); setPw(''); setMsg('Password changed.'); } catch (err) { setError(err.message); }
  };

  return html`
    <${PageHeader} kicker=${`${profile.full_name || profile.email} · ${ROLE_LABELS[profile.role] || ''}`} title="Account" />
    ${msg && html`<p class="msg msg-ok" role="status">${msg}</p>`}
    ${error && html`<p class="msg msg-error" role="alert">${error}</p>`}
    <div class="account-grid">
      <form class="panel form" onSubmit=${saveName}>
        <h2 class="h2">Profile</h2>
        <div class="grid-2">
          <div class="field"><label>Email</label><div class="mono">${profile.email}</div></div>
          <div class="field"><label>Role</label><div><span class=${'role-tag role-' + profile.role}>${ROLE_LABELS[profile.role] || profile.role}</span></div></div>
        </div>
        <div class="field"><label for="acc-name">Name</label><input id="acc-name" class="input" value=${name} onInput=${(e) => setName(e.target.value)} /></div>
        <div class="row-end"><button class="btn btn-primary">Save name</button></div>
      </form>
      ${!DEMO && html`
        <form class="panel form" onSubmit=${savePw}>
          <h2 class="h2">Change password</h2>
          <input type="text" autocomplete="username" value=${profile.email} class="sr-only" tabindex="-1" aria-hidden="true" readonly />
          <div class="field"><label for="acc-pw">New password</label><input id="acc-pw" class="input" type="password" autocomplete="new-password" value=${pw} onInput=${(e) => setPw(e.target.value)} /></div>
          <div class="row-end"><button class="btn btn-primary">Change password</button></div>
        </form>`}
    </div>
    <${AppInfo} />
    ${!DEMO && html`<button class="btn btn-ghost" onClick=${signOut}>Sign out</button>`}`;
}

function AppInfo() {
  const { updateReady } = app.get();
  const [version, setVersion] = useState('…');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { appVersion().then(setVersion); }, []);
  const check = async () => { setBusy(true); setMsg(''); try { setMsg(await checkForUpdate()); } catch (e) { setMsg(e.message); } finally { setBusy(false); } };
  return html`
    <section class="panel form">
      <h2 class="h2">App</h2>
      <div class="field"><label>Version on this device</label><div class="mono">${version}</div></div>
      ${msg && html`<p class="muted small" role="status">${msg}</p>`}
      <div class="row-end">
        ${updateReady
          ? html`<button class="btn btn-primary" onClick=${applyUpdate}>Reload to update</button>`
          : html`<button class="btn btn-ghost" disabled=${busy} onClick=${check}>${busy ? 'Checking…' : 'Check for updates'}</button>`}
      </div>
    </section>`;
}
