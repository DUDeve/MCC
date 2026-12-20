import { html, useState, useEffect } from '../lib.js';
import { DEMO } from '../config.js';
import { app, ROLE_LABELS } from '../state.js';
import { adminListUsers, adminStats, adminActivity, adminSetRole, adminSetActive, adminCreateUser, adminSetName } from '../api.js';
import { PageHeader } from './layout.js';

const fmt = (ts) => (ts ? new Date(ts).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');

const EVENT_LABELS = { login: 'Login', logout: 'Logout', 'edit insert': 'Content added', 'edit update': 'Content edited', 'edit delete': 'Content deleted' };

function toCsv(rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['Time', 'User', 'Event', 'Detail'].map(esc).join(';')];
  rows.forEach((r) => lines.push([new Date(r.occurred_at).toISOString(), r.user_name, EVENT_LABELS[r.event] || r.event, r.detail].map(esc).join(';')));
  return lines.join('\n');
}

export function AdminView() {
  const me = app.get().profile;
  const [users, setUsers] = useState(null);
  const [stats, setStats] = useState(null);
  const [activity, setActivity] = useState([]);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  const load = async () => {
    setError('');
    try {
      const [u, s, a] = await Promise.all([adminListUsers(), adminStats(), adminActivity()]);
      setUsers(u); setStats(s); setActivity(a);
    } catch (e) {
      setError(e.message);
    }
  };
  useEffect(() => { load(); }, []);

  const run = async (fn) => {
    setError('');
    try { await fn(); await load(); } catch (e) { setError(e.message); }
  };

  const exportCsv = () => {
    const blob = new Blob(['\ufeff' + toCsv(activity)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mcc-activity-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return html`
    <${PageHeader} kicker="Admin · Full access" title="Users & activity">
      <button class="btn btn-accent" onClick=${() => setShowAdd(!showAdd)} aria-expanded=${showAdd}>${showAdd ? 'Close' : '+ Add user'}</button>
    <//>
    ${error && html`<p class="msg msg-error" role="alert">${error}</p>`}
    ${showAdd && html`<${AddUser} onDone=${() => { setShowAdd(false); load(); }} />`}

    <div class="tiles">
      <div class="tile"><div class="label">Active · 7 days</div><div class="tile-num mono">${stats?.active_7d ?? '—'}</div></div>
      <div class="tile"><div class="label">Logins · 7 days</div><div class="tile-num mono">${stats?.logins_7d ?? '—'}</div></div>
      <div class="tile"><div class="label">Users</div><div class="tile-num mono">${stats?.users ?? '—'}</div></div>
      <div class="tile"><div class="label">Never signed in</div><div class="tile-num mono">${stats?.never_signed_in ?? '—'}</div></div>
    </div>

    <section class="section">
      <h2 class="h2">Users</h2>
      <div class="table-wrap">
        <table class="table">
          <thead><tr>
            <th scope="col" style="width: 34%">Name</th>
            <th scope="col" style="width: 18%">Role</th>
            <th scope="col" style="width: 14%">Status</th>
            <th scope="col" style="width: 20%">Last login</th>
            <th scope="col" style="width: 14%">Logins 30 d</th>
          </tr></thead>
          <tbody>
            ${users === null && html`<tr><td colspan="5" class="muted">Loading…</td></tr>`}
            ${users?.map((u) => {
              const self = u.id === me.id || (DEMO && u.role === 'admin' && u.id === 'demo-admin');
              return html`
                <tr>
                  <th scope="row">
                    <div class="name-line">
                      <span class="strong">${u.full_name || '—'}</span>${self ? html` <span class="muted small">(you)</span>` : ''}
                      <button class="tool" aria-label=${`Rename ${u.email}`} title="Rename"
                        onClick=${() => { const n = prompt('Name', u.full_name || ''); if (n !== null && n.trim()) run(() => adminSetName(u.id, n)); }}>✎</button>
                    </div>
                    <div class="muted small">${u.email}</div>
                  </th>
                  <td>
                    <label class="sr-only" for=${'role-' + u.id}>Role of ${u.email}</label>
                    <select id=${'role-' + u.id} class="select select-sm" value=${u.role} disabled=${self}
                      onChange=${(e) => run(() => adminSetRole(u.id, e.target.value))}>
                      ${Object.entries(ROLE_LABELS).map(([v, l]) => html`<option value=${v}>${l}</option>`)}
                    </select>
                  </td>
                  <td>
                    ${self
                      ? html`<span class="ok">Active</span>`
                      : html`<button class=${'pill ' + (u.active ? 'pill-ok' : 'pill-off')} onClick=${() => run(() => adminSetActive(u.id, !u.active))}
                          title=${u.active ? 'Click to deactivate' : 'Click to activate'}>${u.active ? (u.never_signed_in ? 'Not signed in yet' : 'Active') : 'Deactivated'}</button>`}
                  </td>
                  <td class="mono small">${fmt(u.last_login)}</td>
                  <td class="mono">${u.logins_30d ?? 0}</td>
                </tr>`;
            })}
          </tbody>
        </table>
      </div>
    </section>

    <section class="section">
      <div class="row-between">
        <h2 class="h2">Login history & changes</h2>
        <button class="btn btn-ghost btn-sm" onClick=${exportCsv} disabled=${!activity.length}>Export CSV</button>
      </div>
      <div class="table-wrap">
        <table class="table">
          <thead><tr>
            <th scope="col" style="width: 24%">Time</th>
            <th scope="col" style="width: 26%">User</th>
            <th scope="col" style="width: 18%">Event</th>
            <th scope="col" style="width: 32%">Detail</th>
          </tr></thead>
          <tbody>
            ${activity.length === 0 && html`<tr><td colspan="4" class="muted">${DEMO ? 'No activity in demo mode.' : 'No activity yet.'}</td></tr>`}
            ${activity.map((r) => html`
              <tr>
                <td class="mono small">${fmt(r.occurred_at)}</td>
                <td>${r.user_name || '—'}</td>
                <td class=${r.event === 'login' ? 'ok' : r.event.startsWith('edit') ? 'warn' : 'muted'}>${EVENT_LABELS[r.event] || r.event}</td>
                <td class="muted">${r.detail}</td>
              </tr>`)}
          </tbody>
        </table>
      </div>
      <p class="fine">Activity entries are kept for 12 months. Users should be told that sign-ins are logged.</p>
    </section>`;
}

function AddUser({ onDone }) {
  const [action, setAction] = useState('create');
  const [form, setForm] = useState({ email: '', full_name: '', role: 'read', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const upd = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await adminCreateUser({ action, ...form });
      onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return html`
    <form class="panel add-user" onSubmit=${submit}>
      <fieldset class="seg-field">
        <legend class="label">How</legend>
        <div class="seg" role="radiogroup">
          <label class=${action === 'create' ? 'on' : ''}><input type="radio" name="action" value="create" checked=${action === 'create'} onChange=${() => setAction('create')} /> Create with initial password</label>
          <label class=${action === 'invite' ? 'on' : ''}><input type="radio" name="action" value="invite" checked=${action === 'invite'} onChange=${() => setAction('invite')} /> Send invitation email</label>
        </div>
      </fieldset>
      <div class="grid-2">
        <div class="field"><label for="nu-name">Name</label><input id="nu-name" class="input" required value=${form.full_name} onInput=${upd('full_name')} /></div>
        <div class="field"><label for="nu-email">Email</label><input id="nu-email" class="input" type="email" required value=${form.email} onInput=${upd('email')} /></div>
        <div class="field">
          <label for="nu-role">Role</label>
          <select id="nu-role" class="select" value=${form.role} onChange=${upd('role')}>
            <option value="read">Read – students</option>
            <option value="edit">Edit – instructors</option>
            <option value="admin">Full access – admins</option>
          </select>
        </div>
        ${action === 'create' && html`
          <div class="field"><label for="nu-pw">Initial password (min. 10 characters)</label>
            <input id="nu-pw" class="input" type="text" autocomplete="off" minlength="10" required value=${form.password} onInput=${upd('password')} /></div>`}
      </div>
      <p class="fine">${action === 'create'
        ? 'Give the person the password in person; they can change it under Account.'
        : 'Invitation emails to external addresses need a custom SMTP server in Supabase (see README).'}</p>
      ${error && html`<p class="msg msg-error" role="alert">${error}</p>`}
      <div class="row-end"><button class="btn btn-primary" disabled=${busy}>${busy ? 'Saving…' : action === 'create' ? 'Create user' : 'Send invitation'}</button></div>
    </form>`;
}
