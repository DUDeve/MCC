import { html, render, useStore, useState, useEffect } from './lib.js';
import { DEMO } from './config.js';
import { BUILD, IS_DEV_BUILD } from './build.js';
import { app, initAuth, isAdmin, setLesson, go } from './state.js';
import './install.js'; // catches the Android/Chrome install prompt early
import { listLessons, listDocs, syncPending, listCharts, prefetchCharts } from './api.js';
import { loadProgress } from './progress.js';
import { Layout } from './views/layout.js';
import { LoginView, SetPasswordView, NoAccessView, ProfileErrorView } from './views/auth.js';
import { ChecklistsView } from './views/checklists.js';
import { AbnormalsView } from './views/abnormals.js';
import { BriefingView } from './views/briefing.js';
import { AdminView } from './views/admin.js';
import { PlannedView, AccountView, ChangesView } from './views/misc.js';
import { TabbedDocsView } from './views/tabbed.js';
import { EditorView } from './views/editor.js';
import { PerformanceView } from './views/performance.js';
import { ChartsView } from './views/charts.js';

function useContent(userId, version) {
  const [content, setContent] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!userId) { setContent(null); return; }
    let cancelled = false;
    loadProgress(userId);
    syncPending();
    Promise.all([listLessons(), listDocs('checklist'), listDocs('abnormal'), listDocs('procedure'), listDocs('limitation'), listDocs('performance').catch(() => [])])
      .then(([lessons, checklists, abnormals, procedures, limitations, performance]) => {
        if (cancelled) return;
        if (lessons.length && !lessons.some((l) => l.id === app.get().lesson)) setLesson(lessons[0].id);
        setContent({ lessons, checklists, abnormals, procedures, limitations, performance });
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => { cancelled = true; };
  }, [userId, version]);
  return { content, error };
}

// Loading screen; offers a reload if it takes unusually long.
function Boot({ text = 'Loading…' }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 8000); return () => clearTimeout(t); }, []);
  return html`
    <div class="boot">
      <div class="boot-inner">
        <div>${text}</div>
        ${slow && html`<button class="btn btn-ghost" onClick=${() => location.reload()}>Taking long? Reload</button>`}
      </div>
    </div>`;
}

// Keep the charts of the current lesson on the device (for use without network).
function usePrefetchLessonCharts(active, lessonId, online) {
  useEffect(() => {
    if (!active || !online) return;
    let alive = true;
    const t = setTimeout(() => listCharts(lessonId).then((c) => alive && prefetchCharts(c)).catch(() => {}), 3000);
    return () => { alive = false; clearTimeout(t); };
  }, [active, lessonId, online]);
}

function App() {
  const state = useStore(app);
  const { ready, user, profile, needPassword, route } = state;
  const { content, error } = useContent(profile?.active ? user?.id : null, state.contentVersion);
  usePrefetchLessonCharts(!!content, state.lesson, state.online);

  if (!ready) return html`<${Boot} />`;
  if (!DEMO && !user) return html`<${LoginView} />`;
  if (needPassword) return html`<${SetPasswordView} />`;
  if (!profile) {
    return state.profileError
      ? html`<${ProfileErrorView} message=${state.profileError} />`
      : html`<${Boot} text="Loading profile…" />`;
  }
  if (!profile.active) return html`<${NoAccessView} />`;
  if (error && DEMO) {
    return html`<div class="boot">This site is not connected yet. Enter the Supabase URL and anon key in app/js/config.js.</div>`;
  }
  if (error) return html`<div class="boot error">Could not load content: ${error}</div>`;
  if (!content) return html`<${Boot} text="Loading content…" />`;

  if (!route.section) { go('briefing'); return null; }

  let view;
  switch (route.section) {
    case 'briefing': view = html`<${BriefingView} lessons=${content.lessons} />`; break;
    case 'checklists': view = html`<${ChecklistsView} checklists=${content.checklists} />`; break;
    case 'abnormals': view = html`<${AbnormalsView} abnormals=${content.abnormals} />`; break;
    case 'procedures': view = html`<${TabbedDocsView} docs=${content.procedures} section="procedures" title="Procedures" kind="procedure" />`; break;
    case 'limitations': view = html`<${TabbedDocsView} docs=${content.limitations} section="limitations" title="Limitations" kind="limitation" />`; break;
    case 'performance': view = html`<${PerformanceView} lessons=${content.lessons} tables=${content.performance} />`; break;
    case 'charts': view = html`<${ChartsView} lessons=${content.lessons} />`; break;
    case 'edit': view = html`<${EditorView} content=${content} />`; break;
    case 'admin': view = isAdmin(profile) ? html`<${AdminView} />` : html`<${PlannedView} section="none" />`; break;
    case 'account': view = html`<${AccountView} />`; break;
    case 'changes': view = html`<${ChangesView} />`; break;
    default: view = html`<${PlannedView} section=${route.section} />`;
  }
  return html`<${Layout} lessons=${content.lessons}>${view}<//>`;
}

// iPad/iPhone: when the keyboard closes, iOS can leave the whole page shifted
// up. The window itself never needs to scroll in this app, so put it back.
function resetWindowScroll() {
  if (window.scrollY !== 0 || window.scrollX !== 0) window.scrollTo(0, 0);
}
document.addEventListener('focusout', () => setTimeout(resetWindowScroll, 100));
// A double tap can also shift the page on iOS: put it back unless a field is
// being edited (then iOS may need to scroll the field into view).
window.addEventListener('scroll', () => {
  const a = document.activeElement;
  if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
  resetWindowScroll();
}, { passive: true });
window.visualViewport?.addEventListener('resize', () => {
  if (window.visualViewport.height >= window.innerHeight - 1) resetWindowScroll();
});

// ---------------------------------------------------------------------------
// Service worker: offline start and "new version" notice
// ---------------------------------------------------------------------------
// The script URL carries the build id, so a new version is never hidden by
// the HTTP cache of sw.js. version.json (never cached) says which build is current.
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register(`sw.js?v=${BUILD}`).then((reg) => {
    const offer = () => { if (reg.waiting && navigator.serviceWorker.controller) app.set({ updateReady: reg }); };
    // A new version may already be downloading when the app starts (iOS checks on launch).
    const watch = (w) => w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(); });
    offer();
    watch(reg.installing);
    reg.addEventListener('updatefound', () => watch(reg.installing));
    let latestSeen = BUILD;
    const check = async () => {
      if (IS_DEV_BUILD || navigator.onLine === false) return;
      try {
        const res = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
        const { build, version } = await res.json();
        if (version && build !== BUILD) app.set({ updateVersion: version });
        if (!build || build === BUILD || build === latestSeen) { offer(); return; }
        latestSeen = build;
        await navigator.serviceWorker.register(`sw.js?v=${build}`); // downloads the new version
      } catch { /* no network: try again later */ }
    };
    // Check on start, when coming back to the app (iOS home screen apps do not
    // always report this the same way), when the network returns, and every 2 min.
    let last = 0;
    const soon = () => { if (Date.now() - last > 20000) { last = Date.now(); check(); } };
    soon();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(); });
    window.addEventListener('focus', soon);
    window.addEventListener('pageshow', soon);
    window.addEventListener('online', soon);
    document.addEventListener('touchstart', soon, { passive: true });
    // While the app is open and visible, look every 2 minutes (a tiny request).
    setInterval(() => { if (document.visibilityState === 'visible') check(); }, 2 * 60 * 1000);
  }).catch((e) => console.warn('Service worker not registered', e));
}

initAuth()
  .catch((e) => app.set({ ready: true, authError: e.message }))
  .finally(() => {
    const root = document.getElementById('app');
    root.textContent = ''; // remove the static "Loading…" placeholder from index.html
    render(html`<${App} />`, root);
  });
