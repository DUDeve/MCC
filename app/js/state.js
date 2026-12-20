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
  profileError: '',
  contentVersion: 0,
  lesson: localStorage.getItem('mcc.lesson') || 'MCC1a+b',
  route: parseRoute(),
});

export const canEdit = (p) => p?.active && (p.role === 'edit' || p.role === 'admin');
export const isAdmin = (p) => p?.active && p.role === 'admin';

export function reloadContent() {
  app.set((s) => ({ contentVersion: s.contentVersion + 1 }));
}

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
  // Profiles are loaded by initAuth, signIn and retryProfile; the callback only
  // reacts to password recovery and sign-out (e.g. in another tab).
  db.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') app.set({ needPassword: true });
    if (event === 'SIGNED_OUT') app.set({ user: null, profile: null, profileError: '', needPassword: false });
  });

  const { data } = await db.auth.getSession();
  const user = data.session?.user || null;
  const authError = linkError ? decodeURIComponent(linkError[1].replace(/\+/g, ' ')) : '';
  const { profile, profileError } = user ? await tryLoadProfile(user) : { profile: null, profileError: '' };
  if (hash.includes('access_token=') || linkError) history.replaceState(null, '', location.pathname + '#/');
  app.set({ ready: true, user, profile, profileError, authError, needPassword: !!user && (fromInvite || fromRecovery), route: parseRoute() });
  if (user && fromInvite) logEvent('login');
}

// Never leaves the app waiting: returns either a profile or an error text.
async function tryLoadProfile(user) {
  try {
    const profile = await loadProfile(user);
    if (!profile) return { profile: null, profileError: 'This account has no profile yet. Please ask an admin to set it up.' };
    return { profile, profileError: '' };
  } catch (e) {
    return { profile: null, profileError: e.message };
  }
}

export async function retryProfile() {
  const user = app.get().user;
  if (!user) return;
  app.set({ profileError: '' });
  app.set(await tryLoadProfile(user));
}

export async function signIn(email, password) {
  const db = await getClient();
  const { data, error } = await db.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Email or password is wrong.' : error.message);
  const result = await tryLoadProfile(data.user);
  app.set({ user: data.user, ...result, authError: '' });
  if (result.profile) await logEvent('login');
}

export async function signOut() {
  if (DEMO) return;
  if (app.get().profile?.active) await logEvent('logout');
  const db = await getClient();
  await db.auth.signOut();
  app.set({ user: null, profile: null, profileError: '' });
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
