import { html, render, useStore, useState, useEffect } from './lib.js';
import { DEMO } from './config.js';
import { app, initAuth, isAdmin, setLesson, go } from './state.js';
import { listLessons, listChecklists, listAbnormals } from './api.js';
import { loadProgress } from './progress.js';
import { Layout } from './views/layout.js';
import { LoginView, SetPasswordView, NoAccessView, ProfileErrorView } from './views/auth.js';
import { ChecklistsView } from './views/checklists.js';
import { AbnormalsView } from './views/abnormals.js';
import { AdminView } from './views/admin.js';
import { PlannedView, AccountView } from './views/misc.js';

function useContent(userId) {
  const [content, setContent] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!userId) { setContent(null); return; }
    let cancelled = false;
    loadProgress(userId);
    Promise.all([listLessons(), listChecklists(), listAbnormals()])
      .then(([lessons, checklists, abnormals]) => {
        if (cancelled) return;
        if (lessons.length && !lessons.some((l) => l.id === app.get().lesson)) setLesson(lessons[0].id);
        setContent({ lessons, checklists, abnormals });
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => { cancelled = true; };
  }, [userId]);
  return { content, error };
}

function App() {
  const state = useStore(app);
  const { ready, user, profile, needPassword, route } = state;
  const { content, error } = useContent(profile?.active ? user?.id : null);

  if (!ready) return html`<div class="boot">Loading…</div>`;
  if (!DEMO && !user) return html`<${LoginView} />`;
  if (needPassword) return html`<${SetPasswordView} />`;
  if (!profile) {
    return state.profileError
      ? html`<${ProfileErrorView} message=${state.profileError} />`
      : html`<div class="boot">Loading profile…</div>`;
  }
  if (!profile.active) return html`<${NoAccessView} />`;
  if (error && DEMO) {
    return html`<div class="boot">This site is not connected yet. Enter the Supabase URL and anon key in app/js/config.js.</div>`;
  }
  if (error) return html`<div class="boot error">Could not load content: ${error}</div>`;
  if (!content) return html`<div class="boot">Loading content…</div>`;

  if (!route.section) { go('checklists'); return null; }

  let view;
  switch (route.section) {
    case 'checklists': view = html`<${ChecklistsView} checklists=${content.checklists} />`; break;
    case 'abnormals': view = html`<${AbnormalsView} abnormals=${content.abnormals} />`; break;
    case 'admin': view = isAdmin(profile) ? html`<${AdminView} />` : html`<${PlannedView} section="none" />`; break;
    case 'account': view = html`<${AccountView} />`; break;
    default: view = html`<${PlannedView} section=${route.section} />`;
  }
  return html`<${Layout} lessons=${content.lessons}>${view}<//>`;
}

initAuth()
  .catch((e) => app.set({ ready: true, authError: e.message }))
  .finally(() => render(html`<${App} />`, document.getElementById('app')));
