// App state, sign-in and routing.
import { createStore } from './lib.js';
import { DEMO } from './config.js';
import { getClient, logEvent, syncPending, clearDeviceData } from './api.js';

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
  online: navigator.onLine !== false,
  offlineSession: false, // signed in from the copy on this device (no network)
  updateReady: false,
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
// Offline: the last signed-in identity is kept on this device, so the app can
// be used without network. Back online, the real session is checked again.
// ---------------------------------------------------------------------------
const IDENTITY = 'mcc.offline.identity';
const savedIdentity = () => { try { return JSON.parse(localStorage.getItem(IDENTITY) || 'null'); } catch { return null; } };
const keepIdentity = (user, profile) => {
  if (user && profile) localStorage.setItem(IDENTITY, JSON.stringify({ user: { id: user.id, email: user.email }, profile }));
};

window.addEventListener('offline', () => app.set({ online: false }));
window.addEventListener('online', async () => {
  app.set({ online: true });
  if (DEMO) return;
  await syncPending();
  if (app.get().offlineSession) await recheckSession();
  reloadContent();
});

// "New version" notice: let the waiting service worker take over, then reload.
let updating = false;
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (updating) location.reload(); });
}
// Version of the app on this device (name of its offline cache) and a manual check.
export async function appVersion() {
  const keys = 'caches' in window ? await caches.keys() : [];
  const own = keys.filter((k) => k.startsWith('mcc-app-')).map((k) => k.slice(8));
  return own.find((k) => !k.startsWith('__')) || (own.length ? 'local copy' : 'not installed');
}
export async function checkForUpdate() {
  const reg = app.get().swReg;
  if (!reg) return 'Offline use is not available in this browser.';
  if (navigator.onLine === false) return 'You are offline.';
  await reg.update();
  await new Promise((r) => setTimeout(r, 1500));
  if (reg.waiting) { app.set({ updateReady: reg }); return 'A new version is ready.'; }
  if (reg.installing) return 'A new version is downloading…';
  return 'The app is up to date.';
}

export function applyUpdate() {
  const reg = app.get().updateReady;
  if (!reg?.waiting) { location.reload(); return; }
  updating = true;
  reg.waiting.postMessage('skip-waiting');
}

async function recheckSession() {
  const db = await getClient();
  const { data } = await db.auth.getSession();
  const user = data.session?.user || null;
  if (!user) { app.set({ user: null, profile: null, offlineSession: false }); return; }
  const result = await tryLoadProfile(user);
  app.set({ user, ...result, offlineSession: false });
}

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

  // Renewing an expired session can take a long time without network: do not wait for it.
  const wait = navigator.onLine === false ? 1500 : 8000;
  const { data, timedOut } = await Promise.race([
    db.auth.getSession(),
    new Promise((resolve) => setTimeout(() => resolve({ data: { session: null }, timedOut: true }), wait)),
  ]);
  let user = data.session?.user || null;
  let offlineSession = false;
  // No network and the session could not be renewed: use the copy on this device.
  if (!user && (navigator.onLine === false || timedOut) && savedIdentity()) {
    user = savedIdentity().user;
    offlineSession = true;
  }
  const authError = linkError ? decodeURIComponent(linkError[1].replace(/\+/g, ' ')) : '';
  const { profile, profileError } = user ? await tryLoadProfile(user) : { profile: null, profileError: '' };
  if (offlineSession) app.set({ offlineSession });
  if (hash.includes('access_token=') || linkError) history.replaceState(null, '', location.pathname + '#/');
  app.set({ ready: true, user, profile, profileError, authError, needPassword: !!user && (fromInvite || fromRecovery), route: parseRoute() });
  if (user && fromInvite) logEvent('login');
}

// Never leaves the app waiting: returns either a profile or an error text.
async function tryLoadProfile(user) {
  try {
    const profile = await loadProfile(user);
    if (!profile) return { profile: null, profileError: 'This account has no profile yet. Please ask an admin to set it up.' };
    keepIdentity(user, profile);
    return { profile, profileError: '' };
  } catch (e) {
    const saved = savedIdentity();
    if (saved?.user.id === user.id) return { profile: saved.profile, profileError: '' }; // offline: last known profile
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
  await syncPending();
  if (app.get().profile?.active) await logEvent('logout');
  const db = await getClient();
  try { await db.auth.signOut(); } catch { /* offline: the local session is removed anyway */ }
  localStorage.removeItem(IDENTITY);
  await clearDeviceData();
  app.set({ user: null, profile: null, profileError: '', offlineSession: false });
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
