// Checklist progress, kept on this device per user (localStorage).
import { createStore } from './lib.js';

const keyFor = (userId) => `mcc.progress.${userId || 'anon'}`;

export const progress = createStore({ userId: null, data: {} });

export function loadProgress(userId) {
  let data = {};
  try { data = JSON.parse(localStorage.getItem(keyFor(userId)) || '{}'); } catch { data = {}; }
  progress.set({ userId, data });
}

function save(data) {
  localStorage.setItem(keyFor(progress.get().userId), JSON.stringify(data));
  progress.set({ data });
}

export const itemKey = (index, item) => `${index}:${item.item || ''}`;

export function isChecked(slug, key) {
  return !!progress.get().data[slug]?.[key];
}

export function setChecked(slug, key, value) {
  const data = { ...progress.get().data };
  const list = { ...(data[slug] || {}) };
  if (value) list[key] = true; else delete list[key];
  data[slug] = list;
  save(data);
}

export function resetChecklist(slug) {
  const data = { ...progress.get().data };
  delete data[slug];
  save(data);
}

export function resetAll() {
  save({});
}

// { total, done, open, status: 'none' | 'open' | 'done' }
export function checklistStatus(checklist) {
  const state = progress.get().data[checklist.slug] || {};
  let total = 0;
  let done = 0;
  (checklist.items || []).forEach((it, i) => {
    if (it.type !== 'item') return;
    total += 1;
    if (state[itemKey(i, it)]) done += 1;
  });
  const open = total - done;
  const status = total > 0 && open === 0 ? 'done' : done > 0 ? 'open' : 'none';
  return { total, done, open, status };
}
