import { html, render, useStore, useState, useEffect } from './lib.js';
import { DEMO } from './config.js';
import { app, initAuth, isAdmin, setLesson, go } from './state.js';
import { listLessons, listDocs } from './api.js';
import { loadProgress } from './progress.js';
import { Layout } from './views/layout.js';
import { LoginView, SetPasswordView, NoAccessView, ProfileErrorView } from './views/auth.js';
import { ChecklistsView } from './views/checklists.js';
import { AbnormalsView } from './views/abnormals.js';
import { BriefingView } from './views/briefing.js';
import { AdminView } from './views/admin.js';
import { PlannedView, AccountView } from './views/misc.js';
import { TabbedDocsView } from './views/tabbed.js';
import { EditorView } from './views/editor.js';
import { PerformanceView } from './views/performance.js';

function useContent(userId, version) {
  const [content, setContent] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!userId) { setContent(null); return; }
    let cancelled = false;
    loadProgress(userId);
    Promise.all([listLessons(), listDocs('checklist'), listDocs('abnormal'), listDocs('procedure'), listDocs('limitation')])
      .then(([lessons, checklists, abnormals, procedures, limitations]) => {
        if (cancelled) return;
        if (lessons.length && !lessons.some((l) => l.id === app.get().lesson)) setLesson(lessons[0].id);
        setContent({ lessons, checklists, abnormals, procedures, limitations });
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => { cancelled = true; };
  }, [userId, version]);
  return { content, error };
}

function App() {
  const state = useStore(app);
  const { ready, user, profile, needPassword, route } = state;
  const { content, error } = useContent(profile?.active ? user?.id : null, state.contentVersion);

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

  if (!route.section) { go('briefing'); return null; }

  let view;
  switch (route.section) {
    case 'briefing': view = html`<${BriefingView} lessons=${content.lessons} />`; break;
    case 'checklists': view = html`<${ChecklistsView} checklists=${content.checklists} />`; break;
    case 'abnormals': view = html`<${AbnormalsView} abnormals=${content.abnormals} />`; break;
    case 'procedures': view = html`<${TabbedDocsView} docs=${content.procedures} section="procedures" title="Procedures" kind="procedure" />`; break;
    case 'limitations': view = html`<${TabbedDocsView} docs=${content.limitations} section="limitations" title="Limitations" kind="limitation" />`; break;
    case 'performance': view = html`<${PerformanceView} lessons=${content.lessons} />`; break;
    case 'edit': view = html`<${EditorView} content=${content} />`; break;
    case 'admin': view = isAdmin(profile) ? html`<${AdminView} />` : html`<${PlannedView} section="none" />`; break;
    case 'account': view = html`<${AccountView} />`; break;
    default: view = html`<${PlannedView} section=${route.section} />`;
  }
  return html`<${Layout} lessons=${content.lessons}>${view}<//>`;
}

initAuth()
  .catch((e) => app.set({ ready: true, authError: e.message }))
  .finally(() => render(html`<${App} />`, document.getElementById('app')));
