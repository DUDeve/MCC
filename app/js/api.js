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
  const db = await getClient();
  const rows = check(await db.from('documents').select('id, kind, slug, title, subtitle, section, sort, meta, body').eq('kind', kind).order('sort'));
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
  const db = await getClient();
  return check(await db.from('lessons').select('id, title, sort, scenario').order('sort'));
}

export async function saveLesson(lesson) {
  if (DEMO) {
    const edits = demoEdits();
    edits[`lesson:${lesson.id}`] = { ...lesson };
    localStorage.setItem(DEMO_KEY, JSON.stringify(edits));
    return;
  }
  const db = await getClient();
  const rows = check(await db.from('lessons').update({ title: lesson.title, scenario: lesson.scenario }).eq('id', lesson.id).select('id'));
  if (!rows.length) throw new Error('Not saved: you may not have edit rights.');
}

// ---------------------------------------------------------------------------
// Take-off data sheets: one per user and lesson, only visible to the user
// ---------------------------------------------------------------------------
const sheetKey = (userId, lessonId) => `mcc.sheet.${userId}.${lessonId}`;

export async function getSheet(userId, lessonId) {
  if (DEMO) {
    try { return JSON.parse(localStorage.getItem(sheetKey(userId, lessonId)) || 'null'); } catch { return null; }
  }
  const db = await getClient();
  const row = check(await db.from('to_entries').select('data, updated_at').eq('lesson_id', lessonId).maybeSingle());
  return row ? { ...row.data, _updated: row.updated_at } : null;
}

export async function saveSheet(userId, lessonId, data) {
  const { _updated, ...clean } = data;
  if (DEMO) {
    localStorage.setItem(sheetKey(userId, lessonId), JSON.stringify(clean));
    return;
  }
  const db = await getClient();
  check(await db.from('to_entries').upsert(
    { user_id: userId, lesson_id: lessonId, data: clean, updated_at: new Date().toISOString() },
    { onConflict: 'user_id,lesson_id' },
  ));
}

export async function adminSetName(id, name) {
  if (DEMO) return;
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
  const db = await getClient();
  check(await db.rpc('admin_set_role', { target: id, new_role: role }));
}

export async function adminSetActive(id, active) {
  if (DEMO) { const u = demoUsers.find((x) => x.id === id); if (u) u.active = active; return; }
  const db = await getClient();
  check(await db.rpc('admin_set_active', { target: id, is_active: active }));
}

export async function adminCreateUser({ action, email, full_name, role, password }) {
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
