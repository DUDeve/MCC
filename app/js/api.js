// Data access. In demo mode everything comes from app/data and localStorage,
// otherwise from Supabase (row level security decides what a user may do).
import { DEMO, SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

let supabase = null;

export async function getClient() {
  if (DEMO) return null;
  if (!supabase) {
    const { createClient } = await import('@supabase/supabase-js');
    supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
  }
  return supabase;
}

async function loadJson(name) {
  const res = await fetch(`data/${name}.json`, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Could not load ${name}.json`);
  return res.json();
}

function check({ data, error }) {
  if (error) throw new Error(error.message);
  return data;
}

// Changes need the network (instructors, admin, uploads).
export function requireOnline() {
  if (!DEMO && navigator.onLine === false) throw new Error('You are offline. This needs a network connection.');
}

// Read from Supabase and keep a copy on the device; without network use the copy.
async function cachedQuery(key, fn) {
  try {
    const value = await fn();
    cachePut(`q:${key}`, value);
    return value;
  } catch (e) {
    const value = await cacheGet(`q:${key}`);
    if (value !== undefined) return value;
    throw e;
  }
}

// ---------------------------------------------------------------------------
// Content
// ---------------------------------------------------------------------------
// One shape for all documents in the app:
// { id, kind, slug, title, subtitle, sort, source, tab, memory, items (checklists) | blocks (others) }
const FILES = { checklist: 'checklists', abnormal: 'abnormals', procedure: 'procedures', limitation: 'limitations', performance: 'performance' };
// Performance tables (one per weight): section to-off | to-on | landing, rows [{ t, v: [...], shade }]
const PERF_META = ['weight', 'venr', 'vref', 'vapp', 'cut', 'note'];
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));
const DEMO_KEY = 'mcc.demo.edits';
const demoEdits = () => { try { return JSON.parse(localStorage.getItem(DEMO_KEY) || '{}'); } catch { return {}; } };

function fromJson(kind, r) {
  if (kind === 'performance') {
    return { id: `${kind}:${r.slug}`, kind, slug: r.slug, title: r.title, subtitle: '', sort: r.sort, source: r.source || '', section: r.section, ...pick(r, PERF_META), rows: r.rows || [] };
  }
  const body = kind === 'checklist' ? r.items : r.blocks;
  return {
    id: `${kind}:${r.slug}`, kind, slug: r.slug, title: r.title, subtitle: r.subtitle || '',
    sort: r.sort ?? r.tab ?? 0, source: r.source || '', tab: r.tab, memory: !!r.memory,
    ...(kind === 'checklist' ? { items: body || [] } : { blocks: body || null }),
  };
}

function fromRow(r) {
  if (r.kind === 'performance') {
    return { id: r.id, kind: r.kind, slug: r.slug, title: r.title, subtitle: '', sort: r.sort, source: r.meta?.source || '', section: r.section, ...pick(r.meta, PERF_META), rows: r.body || [] };
  }
  return {
    id: r.id, kind: r.kind, slug: r.slug, title: r.title, subtitle: r.subtitle || '', sort: r.sort,
    source: r.meta?.source || '', tab: r.meta?.tab ?? r.sort, memory: !!r.meta?.memory,
    ...(r.kind === 'checklist' ? { items: r.body || [] } : { blocks: r.body }),
  };
}

export async function listDocs(kind) {
  if (DEMO) {
    const edits = demoEdits();
    const rows = (await loadJson(FILES[kind])).map((r) => edits[`${kind}:${r.slug}`] || fromJson(kind, r));
    return rows.sort((a, b) => a.sort - b.sort);
  }
  const rows = await cachedQuery(`documents:${kind}`, async () => {
    const db = await getClient();
    return check(await db.from('documents').select('id, kind, slug, title, subtitle, section, sort, meta, body').eq('kind', kind).order('sort'));
  });
  return rows.map(fromRow);
}

export const listChecklists = () => listDocs('checklist');
export const listAbnormals = () => listDocs('abnormal');

export async function saveDoc(doc) {
  const body = doc.kind === 'checklist' ? doc.items : doc.kind === 'performance' ? doc.rows : doc.blocks;
  if (DEMO) {
    const edits = demoEdits();
    edits[`${doc.kind}:${doc.slug}`] = { ...doc };
    localStorage.setItem(DEMO_KEY, JSON.stringify(edits));
    return;
  }
  requireOnline();
  const db = await getClient();
  const meta = { source: doc.source || '' };
  if (doc.kind === 'abnormal') { meta.tab = doc.tab; meta.memory = !!doc.memory; }
  if (doc.kind === 'performance') Object.assign(meta, pick(doc, PERF_META));
  const rows = check(await db.from('documents')
    .update({ title: doc.title, subtitle: doc.subtitle || '', meta, body })
    .eq('id', doc.id)
    .select('id'));
  if (!rows.length) throw new Error('Not saved: you may not have edit rights.');
}

export async function listLessons() {
  if (DEMO) {
    const edits = demoEdits();
    return (await loadJson('lessons')).map((l) => edits[`lesson:${l.id}`] || l);
  }
  return cachedQuery('lessons', async () => {
    const db = await getClient();
    return check(await db.from('lessons').select('id, title, sort, scenario').order('sort'));
  });
}

export async function saveLesson(lesson) {
  if (DEMO) {
    const edits = demoEdits();
    edits[`lesson:${lesson.id}`] = { ...lesson };
    localStorage.setItem(DEMO_KEY, JSON.stringify(edits));
    return;
  }
  requireOnline();
  const db = await getClient();
  const rows = check(await db.from('lessons').update({ title: lesson.title, scenario: lesson.scenario }).eq('id', lesson.id).select('id'));
  if (!rows.length) throw new Error('Not saved: you may not have edit rights.');
}

// ---------------------------------------------------------------------------
// Take-off data sheets: one per user and lesson, only visible to the user
// ---------------------------------------------------------------------------
const sheetKey = (userId, lessonId) => `mcc.sheet.${userId}.${lessonId}`;

const SHEETS_PENDING = 'mcc.sheet.pending';
const sheetsPending = () => { try { return JSON.parse(localStorage.getItem(SHEETS_PENDING) || '[]'); } catch { return []; } };
const setSheetsPending = (list) => localStorage.setItem(SHEETS_PENDING, JSON.stringify([...new Set(list)]));
const localSheet = (userId, lessonId) => { try { return JSON.parse(localStorage.getItem(sheetKey(userId, lessonId)) || 'null'); } catch { return null; } };

async function pushSheet(userId, lessonId, clean) {
  const db = await getClient();
  check(await db.from('to_entries').upsert(
    { user_id: userId, lesson_id: lessonId, data: clean, updated_at: new Date().toISOString() },
    { onConflict: 'user_id,lesson_id' },
  ));
}

export async function getSheet(userId, lessonId) {
  if (DEMO) return localSheet(userId, lessonId);
  const key = `${userId}|${lessonId}`;
  if (sheetsPending().includes(key)) return localSheet(userId, lessonId); // newer than the server
  try {
    const db = await getClient();
    const row = check(await db.from('to_entries').select('data, updated_at').eq('lesson_id', lessonId).maybeSingle());
    const data = row ? { ...row.data, _updated: row.updated_at } : null;
    localStorage.setItem(sheetKey(userId, lessonId), JSON.stringify(data));
    return data;
  } catch (e) {
    const local = localSheet(userId, lessonId);
    if (local) return local;
    throw e;
  }
}

// Resolves with 'server' or 'local' (kept on the device, sent later).
export async function saveSheet(userId, lessonId, data) {
  const { _updated, ...clean } = data;
  localStorage.setItem(sheetKey(userId, lessonId), JSON.stringify(clean));
  if (DEMO) return 'server';
  const key = `${userId}|${lessonId}`;
  try {
    await pushSheet(userId, lessonId, clean);
    setSheetsPending(sheetsPending().filter((k) => k !== key));
    return 'server';
  } catch {
    setSheetsPending([...sheetsPending(), key]);
    return 'local';
  }
}

async function syncPendingSheets() {
  for (const key of sheetsPending()) {
    const [userId, lessonId] = key.split('|');
    const local = localSheet(userId, lessonId);
    if (!local) { setSheetsPending(sheetsPending().filter((k) => k !== key)); continue; }
    const { _updated, ...clean } = local;
    try { await pushSheet(userId, lessonId, clean); setSheetsPending(sheetsPending().filter((k) => k !== key)); } catch { return; }
  }
}

export async function adminSetName(id, name) {
  if (DEMO) return;
  requireOnline();
  const db = await getClient();
  check(await db.rpc('admin_set_name', { target: id, new_name: name }));
}

// ---------------------------------------------------------------------------
// Activity
// ---------------------------------------------------------------------------
export function deviceLabel() {
  const ua = navigator.userAgent;
  const touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  const os = /iPad/.test(ua) || touchMac ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android'
    : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome'
    : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  return `${os} · ${browser}`;
}

export async function logEvent(event) {
  if (DEMO) return;
  try {
    const db = await getClient();
    await db.from('activity_log').insert({ event, detail: { device: deviceLabel() } });
  } catch (e) {
    console.warn('Could not write activity log', e);
  }
}

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------
const demoUsers = [
  { id: 'demo-admin', email: 'admin@example.com', full_name: 'Admin', role: 'admin', active: true, last_login: null, logins_30d: 0, never_signed_in: false },
  { id: 'demo-edit', email: 'instructor.a@example.com', full_name: 'Instructor A', role: 'edit', active: true, last_login: null, logins_30d: 0, never_signed_in: false },
  { id: 'demo-read', email: 'student.b@example.com', full_name: 'Student B', role: 'read', active: true, last_login: null, logins_30d: 0, never_signed_in: true },
];

export async function adminListUsers() {
  if (DEMO) return demoUsers.map((u) => ({ ...u }));
  const db = await getClient();
  return check(await db.rpc('admin_list_users'));
}

export async function adminStats() {
  if (DEMO) return { active_7d: 0, logins_7d: 0, users: demoUsers.length, never_signed_in: 1 };
  const db = await getClient();
  const rows = check(await db.rpc('admin_stats'));
  return rows?.[0] || null;
}

export async function adminActivity(maxRows = 300) {
  if (DEMO) return [];
  const db = await getClient();
  return check(await db.rpc('admin_activity', { max_rows: maxRows }));
}

export async function adminSetRole(id, role) {
  if (DEMO) { const u = demoUsers.find((x) => x.id === id); if (u) u.role = role; return; }
  requireOnline();
  const db = await getClient();
  check(await db.rpc('admin_set_role', { target: id, new_role: role }));
}

export async function adminSetActive(id, active) {
  if (DEMO) { const u = demoUsers.find((x) => x.id === id); if (u) u.active = active; return; }
  requireOnline();
  const db = await getClient();
  check(await db.rpc('admin_set_active', { target: id, is_active: active }));
}

export async function adminCreateUser({ action, email, full_name, role, password }) {
  requireOnline();
  if (DEMO) {
    demoUsers.push({ id: `demo-${Date.now()}`, email, full_name, role, active: true, last_login: null, logins_30d: 0, never_signed_in: true });
    return;
  }
  const db = await getClient();
  const redirect_to = location.origin + location.pathname;
  const { data, error } = await db.functions.invoke('admin-users', { body: { action, email, full_name, role, password, redirect_to } });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).error || msg; } catch { /* keep message */ }
    throw new Error(msg);
  }
  if (data?.error) throw new Error(data.error);
}

// ---------------------------------------------------------------------------
// Charts: image files per lesson in the private bucket 'charts'.
// Demo mode keeps the list in localStorage and the files in IndexedDB.
// ---------------------------------------------------------------------------
const DEMO_CHARTS = 'mcc.demo.charts';
const demoCharts = () => { try { return JSON.parse(localStorage.getItem(DEMO_CHARTS) || '[]'); } catch { return []; } };
const saveDemoCharts = (list) => localStorage.setItem(DEMO_CHARTS, JSON.stringify(list));

function idbIn(dbName, mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(dbName, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('files', mode);
      const req = fn(tx.objectStore('files'));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
    };
  });
}
const idbStore = (mode, fn) => idbIn('mcc-demo', mode, fn);
// Device cache for chart files, so charts open again without network.
const cacheGet = (key) => idbIn('mcc-cache', 'readonly', (s) => s.get(key)).catch(() => undefined);
const cachePut = (key, blob) => idbIn('mcc-cache', 'readwrite', (s) => s.put(blob, key)).catch(() => undefined);
const cacheDel = (key) => idbIn('mcc-cache', 'readwrite', (s) => s.delete(key)).catch(() => undefined);
const listKey = (lessonId) => `mcc.cache.charts.${lessonId}`;

const safePart = (s) => String(s).replace(/\+/g, 'plus').replace(/[^A-Za-z0-9_-]/g, '_');
const extOf = (type) => (type === 'image/jpeg' ? 'jpg' : 'png');
const blobCache = new Map();

export async function listCharts(lessonId) {
  if (DEMO) return demoCharts().filter((c) => c.lesson_id === lessonId).sort((a, b) => a.sort - b.sort);
  try {
    const db = await getClient();
    const rows = check(await db.from('charts').select('id, lesson_id, name, storage_path, mime, size_bytes, sort, created_at')
      .eq('lesson_id', lessonId).order('sort').order('created_at'));
    try { localStorage.setItem(listKey(lessonId), JSON.stringify(rows)); } catch { /* storage full */ }
    return rows;
  } catch (e) {
    const cached = localStorage.getItem(listKey(lessonId));
    if (cached) return Object.assign(JSON.parse(cached), { offline: true });
    throw e;
  }
}

// Load the files of a lesson into the device cache in the background.
// onProgress({ done, total }) reports how many are saved on this device.
export async function prefetchCharts(charts, onProgress = () => {}) {
  if (DEMO) { onProgress({ done: charts.length, total: charts.length }); return; }
  navigator.storage?.persist?.().catch(() => {});
  let done = 0;
  for (const c of charts) {
    try { await chartBlob(c); done += 1; } catch { /* try again next time */ }
    onProgress({ done, total: charts.length });
  }
}

// Remove everything this app keeps on the device (on sign-out).
export async function clearDeviceData() {
  blobCache.clear();
  await new Promise((resolve) => { const r = indexedDB.deleteDatabase('mcc-cache'); r.onsuccess = r.onerror = r.onblocked = resolve; });
  Object.keys(localStorage).filter((k) => /^mcc\.(sheet|marks|cache|offline)\./.test(k) || k === PENDING || k === SHEETS_PENDING)
    .forEach((k) => localStorage.removeItem(k));
}

export async function chartBlob(chart) {
  if (blobCache.has(chart.storage_path)) return blobCache.get(chart.storage_path);
  let blob;
  if (DEMO) blob = await idbStore('readonly', (s) => s.get(chart.storage_path));
  else {
    blob = await cacheGet(chart.storage_path);
    if (!blob) {
      const db = await getClient();
      const { data, error } = await db.storage.from('charts').download(chart.storage_path);
      if (error) throw new Error(navigator.onLine === false ? 'No network, and this chart is not saved on this device yet.' : error.message);
      blob = data;
      await cachePut(chart.storage_path, blob);
    }
  }
  if (!blob) throw new Error('Chart file not found.');
  blobCache.set(chart.storage_path, blob);
  return blob;
}

async function putFile(lessonId, blob) {
  const path = `${safePart(lessonId)}/${crypto.randomUUID()}.${extOf(blob.type)}`;
  if (DEMO) await idbStore('readwrite', (s) => s.put(blob, path));
  else {
    const db = await getClient();
    const { error } = await db.storage.from('charts').upload(path, blob, { contentType: blob.type, upsert: false });
    if (error) throw new Error(error.message);
  }
  return path;
}

async function removeFile(path) {
  blobCache.delete(path);
  cacheDel(path);
  if (DEMO) return idbStore('readwrite', (s) => s.delete(path));
  const db = await getClient();
  await db.storage.from('charts').remove([path]);
}

export async function uploadChart(lessonId, blob, name, sort) {
  requireOnline();
  const storage_path = await putFile(lessonId, blob);
  const row = { lesson_id: lessonId, name, storage_path, mime: blob.type, size_bytes: blob.size, sort };
  if (DEMO) { saveDemoCharts([...demoCharts(), { ...row, id: crypto.randomUUID(), created_at: new Date().toISOString() }]); return; }
  const db = await getClient();
  const { error } = await db.from('charts').insert(row);
  if (error) { await removeFile(storage_path); throw new Error(error.message); }
}

export async function updateChart(chart, patch) {
  requireOnline();
  if (DEMO) { saveDemoCharts(demoCharts().map((c) => (c.id === chart.id ? { ...c, ...patch } : c))); return; }
  const db = await getClient();
  const rows = check(await db.from('charts').update(patch).eq('id', chart.id).select('id'));
  if (!rows.length) throw new Error('Not saved: you may not have edit rights.');
}

export async function replaceChartFile(chart, blob) {
  const storage_path = await putFile(chart.lesson_id, blob);
  await updateChart(chart, { storage_path, mime: blob.type, size_bytes: blob.size });
  await removeFile(chart.storage_path);
}

export async function deleteChart(chart) {
  requireOnline();
  if (DEMO) saveDemoCharts(demoCharts().filter((c) => c.id !== chart.id));
  else {
    const db = await getClient();
    const rows = check(await db.from('charts').delete().eq('id', chart.id).select('id'));
    if (!rows.length) throw new Error('Not deleted: you may not have edit rights.');
  }
  await removeFile(chart.storage_path);
}

// Personal markings: only visible to the user who made them. A copy stays on
// the device; changes made without network are sent later.
const marksKey = (userId, chartId) => `mcc.marks.${userId}.${chartId}`;
const PENDING = 'mcc.marks.pending';
const pendingList = () => { try { return JSON.parse(localStorage.getItem(PENDING) || '[]'); } catch { return []; } };
const setPending = (list) => localStorage.setItem(PENDING, JSON.stringify([...new Set(list)]));
const localMarks = (userId, chartId) => { try { return JSON.parse(localStorage.getItem(marksKey(userId, chartId)) || 'null'); } catch { return null; } };
const keepLocal = (userId, chartId, marks) => { try { localStorage.setItem(marksKey(userId, chartId), JSON.stringify(marks)); } catch { /* storage full */ } };

async function pushMarks(userId, chartId, marks) {
  const db = await getClient();
  check(await db.from('chart_marks').upsert(
    { user_id: userId, chart_id: chartId, marks, updated_at: new Date().toISOString() },
    { onConflict: 'user_id,chart_id' },
  ));
}

export async function getMarks(userId, chartId) {
  if (DEMO) return localMarks(userId, chartId) || [];
  const key = `${userId}:${chartId}`;
  if (pendingList().includes(key)) {
    const local = localMarks(userId, chartId) || [];
    try { await pushMarks(userId, chartId, local); setPending(pendingList().filter((k) => k !== key)); } catch { /* still offline */ }
    return local;
  }
  try {
    const db = await getClient();
    const row = check(await db.from('chart_marks').select('marks').eq('chart_id', chartId).maybeSingle());
    const marks = row?.marks || [];
    keepLocal(userId, chartId, marks);
    return marks;
  } catch (e) {
    const local = localMarks(userId, chartId);
    if (local) return local;
    throw e;
  }
}

// Resolves with 'server' or 'local' (kept on the device, sent later).
export async function saveMarks(userId, chartId, marks) {
  keepLocal(userId, chartId, marks);
  if (DEMO) return 'server';
  const key = `${userId}:${chartId}`;
  try {
    await pushMarks(userId, chartId, marks);
    setPending(pendingList().filter((k) => k !== key));
    return 'server';
  } catch {
    setPending([...pendingList(), key]);
    return 'local';
  }
}

export async function syncPending() {
  if (DEMO || navigator.onLine === false) return;
  await syncPendingSheets();
  await syncPendingMarks();
}

async function syncPendingMarks() {
  for (const key of pendingList()) {
    const [userId, chartId] = key.split(':');
    const local = localMarks(userId, chartId);
    if (!local) continue;
    try { await pushMarks(userId, chartId, local); setPending(pendingList().filter((k) => k !== key)); } catch { return; }
  }
}
