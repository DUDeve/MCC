import { html, useState } from '../lib.js';
import { app, signIn, sendPasswordReset, setPassword, signOut, retryProfile } from '../state.js';
import { IconLogo } from '../icons.js';
import { InstallHint } from '../install.js';

function AuthCard({ title, children, install = false }) {
  return html`
    <main class="auth-wrap">
      <div class="auth-card">
        <div class="brand">
          ${IconLogo({ size: 32, stroke: 'var(--accent)' })}
          <div><div class="brand-name">MCC</div><div class="brand-sub">Training Companion</div></div>
        </div>
        <h1 class="auth-title">${title}</h1>
        ${children}
        ${install && html`<${InstallHint} />`}
        <p class="sim-only">For simulator use only</p>
      </div>
    </main>`;
}

export function LoginView() {
  const { authError } = app.get();
  const [email, setEmail] = useState('');
  const [password, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(authError || '');
  const [mode, setMode] = useState('login');
  const [info, setInfo] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError(''); setInfo('');
    try {
      if (mode === 'login') await signIn(email, password);
      else { await sendPasswordReset(email); setInfo('If the address is registered, an email with a reset link is on its way.'); }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return html`
    <${AuthCard} install title=${mode === 'login' ? 'Sign in' : 'Reset password'}>
      <form class="form" onSubmit=${submit}>
        <div class="field">
          <label for="email">Email</label>
          <input id="email" class="input" type="email" autocomplete="username" required value=${email} onInput=${(e) => setEmail(e.target.value)} />
        </div>
        ${mode === 'login' && html`
          <div class="field">
            <label for="pw">Password</label>
            <input id="pw" class="input" type="password" autocomplete="current-password" required value=${password} onInput=${(e) => setPw(e.target.value)} />
          </div>`}
        ${error && html`<p class="msg msg-error" role="alert">${error}</p>`}
        ${info && html`<p class="msg msg-ok" role="status">${info}</p>`}
        <button class="btn btn-primary btn-block" disabled=${busy}>${busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Send reset link'}</button>
      </form>
      <button class="link-btn" onClick=${() => { setMode(mode === 'login' ? 'reset' : 'login'); setError(''); setInfo(''); }}>
        ${mode === 'login' ? 'Forgot password?' : 'Back to sign in'}
      </button>
    <//>`;
}

export function SetPasswordView() {
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (pw.length < 10) { setError('Please use at least 10 characters.'); return; }
    if (pw !== pw2) { setError('The passwords do not match.'); return; }
    setBusy(true); setError('');
    try { await setPassword(pw); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return html`
    <${AuthCard} title="Choose your password">
      <form class="form" onSubmit=${submit}>
        <div class="field">
          <label for="npw">New password</label>
          <input id="npw" class="input" type="password" autocomplete="new-password" required value=${pw} onInput=${(e) => setPw(e.target.value)} />
        </div>
        <div class="field">
          <label for="npw2">Repeat password</label>
          <input id="npw2" class="input" type="password" autocomplete="new-password" required value=${pw2} onInput=${(e) => setPw2(e.target.value)} />
        </div>
        ${error && html`<p class="msg msg-error" role="alert">${error}</p>`}
        <button class="btn btn-primary btn-block" disabled=${busy}>${busy ? 'Saving…' : 'Save password'}</button>
      </form>
    <//>`;
}

export function ProfileErrorView({ message }) {
  const [busy, setBusy] = useState(false);
  const retry = async () => { setBusy(true); await retryProfile(); setBusy(false); };
  return html`
    <${AuthCard} title="Could not load your account">
      <p class="msg msg-error" role="alert">${message}</p>
      <button class="btn btn-primary btn-block" onClick=${retry} disabled=${busy}>${busy ? 'Trying…' : 'Try again'}</button>
      <button class="btn btn-ghost btn-block" onClick=${signOut}>Sign out</button>
    <//>`;
}

export function NoAccessView() {
  return html`
    <${AuthCard} title="No access">
      <p class="muted">Your account is deactivated or not set up yet. Please contact your instructor.</p>
      <button class="btn btn-ghost btn-block" onClick=${signOut}>Sign out</button>
    <//>`;
}
