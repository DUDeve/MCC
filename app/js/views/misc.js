import { html, useState } from '../lib.js';
import { DEMO } from '../config.js';
import { app, ROLE_LABELS, setMyName, setPassword, signOut } from '../state.js';
import { PageHeader } from './layout.js';

const PLANNED = {
  performance: ['Performance', 'Take-off and landing tables (digital, with check view against the QRH scan), lesson scenario and your own take-off data sheet.'],
  limitations: ['Limitations', 'Standard speeds and limitations from the QRH and Training Manual, as editable text.'],
  procedures: ['Procedures', 'Normal procedures (PF/PM) from Training Manual chapter 4, as editable text.'],
  charts: ['Charts', 'Charts per lesson, uploaded by instructors.'],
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
    <${PageHeader} kicker=${ROLE_LABELS[profile.role]} title="Account" />
    ${msg && html`<p class="msg msg-ok" role="status">${msg}</p>`}
    ${error && html`<p class="msg msg-error" role="alert">${error}</p>`}
    <div class="account-grid">
      <form class="panel form" onSubmit=${saveName}>
        <h2 class="h2">Profile</h2>
        <div class="field"><label>Email</label><div class="mono">${profile.email}</div></div>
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
    ${!DEMO && html`<button class="btn btn-ghost" onClick=${signOut}>Sign out</button>`}`;
}
