// App state, sign-in and routing.
import { createStore } from './lib.js';
import { DEMO } from './config.js';
import { getClient, logEvent } from './api.js';

export const ROLE_LABELS = { read: 'Read', edit: 'Edit', admin: 'Full access' };

export const app = createStore({
  ready: false,
  user: null,
  profile: null,
  needPassword: false,
  authError: '',
  lesson: localStorage.getItem('mcc.lesson') || 'MCC1a+b',
  route: parseRoute(),
});

export const canEdit = (p) => p?.active && (p.role === 'edit' || p.role === 'admin');
export const isAdmin = (p) => p?.active && p.role === 'admin';

export function setLesson(id) {
  localStorage.setItem('mcc.lesson', id);
  app.set({ lesson: id });
}

// ---------------------------------------------------------------------------
// Routing: #/section/detail
// ---------------------------------------------------------------------------
function parseRoute() {
  const raw = location.hash.replace(/^#\/?/, '');
  if (raw.includes('access_token=') || raw.includes('error=')) return { section: '', detail: '' };
  const [section = '', detail = ''] = raw.split('/').map(decodeURIComponent);
  return { section, detail };
}

export function go(path) {
  location.hash = '#/' + path;
}

window.addEventListener('hashchange', () => app.set({ route: parseRoute() }));

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------
async function loadProfile(user) {
  const db = await getClient();
  const { data, error } = await db.from('profiles').select('id, email, full_name, role, active').eq('id', user.id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function initAuth() {
  if (DEMO) {
    const role = localStorage.getItem('mcc.demoRole') || 'admin';
    app.set({
      ready: true,
      user: { id: 'demo', email: 'demo@example.com' },
      profile: { id: 'demo', email: 'demo@example.com', full_name: 'Demo user', role, active: true },
    });
    return;
  }

  // Links from invitation or password-reset emails carry the session in the URL hash.
  const hash = location.hash;
  const fromInvite = /type=invite/.test(hash);
  const fromRecovery = /type=recovery/.test(hash);
  const linkError = /error_description=([^&]+)/.exec(hash);

  const db = await getClient();
  db.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY') app.set({ needPassword: true });
    if (event === 'SIGNED_OUT') app.set({ user: null, profile: null, needPassword: false });
    if (session?.user && session.user.id !== app.get().user?.id) {
      // Defer the profile query so it does not run inside the auth callback.
      setTimeout(() => refreshProfile(session.user), 0);
    }
  });

  const { data } = await db.auth.getSession();
  const user = data.session?.user || null;
  let profile = null;
  let authError = linkError ? decodeURIComponent(linkError[1].replace(/\+/g, ' ')) : '';
  if (user) {
    try { profile = await loadProfile(user); } catch (e) { authError = e.message; }
  }
  if (hash.includes('access_token=') || linkError) history.replaceState(null, '', location.pathname + '#/');
  app.set({ ready: true, user, profile, authError, needPassword: !!user && (fromInvite || fromRecovery), route: parseRoute() });
  if (user && fromInvite) logEvent('login');
}

async function refreshProfile(user) {
  try {
    const profile = await loadProfile(user);
    app.set({ user, profile });
  } catch (e) {
    app.set({ user, authError: e.message });
  }
}

export async function signIn(email, password) {
  const db = await getClient();
  const { data, error } = await db.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Email or password is wrong.' : error.message);
  const profile = await loadProfile(data.user);
  app.set({ user: data.user, profile, authError: '' });
  await logEvent('login');
}

export async function signOut() {
  if (DEMO) return;
  await logEvent('logout');
  const db = await getClient();
  await db.auth.signOut();
  app.set({ user: null, profile: null });
}

export async function sendPasswordReset(email) {
  const db = await getClient();
  const { error } = await db.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + location.pathname });
  if (error) throw new Error(error.message);
}

export async function setPassword(password) {
  if (DEMO) return;
  const db = await getClient();
  const { error } = await db.auth.updateUser({ password });
  if (error) throw new Error(error.message);
  app.set({ needPassword: false });
}

export async function setMyName(name) {
  if (DEMO) { app.set((s) => ({ profile: { ...s.profile, full_name: name } })); return; }
  const db = await getClient();
  const { error } = await db.rpc('set_my_name', { new_name: name });
  if (error) throw new Error(error.message);
  app.set((s) => ({ profile: { ...s.profile, full_name: name.trim() } }));
}

export function setDemoRole(role) {
  localStorage.setItem('mcc.demoRole', role);
  app.set((s) => ({ profile: { ...s.profile, role } }));
}
