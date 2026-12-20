// "Add to home screen" hint: shown when the app runs in a browser tab
// instead of as an installed home screen app.
//  - iPad / iPhone: iOS offers no install button for web apps, so the hint
//    shows the three steps (Share → Add to Home Screen → Add).
//  - Android / Chrome / Edge: the browser offers an install prompt
//    (beforeinstallprompt); the hint shows an "Install app" button for it.
import { html, useState } from './lib.js';
import { app } from './state.js';
import { IconShare, IconAddSquare, IconClose } from './icons.js';

const DISMISS_KEY = 'mcc.install.dismissed';

export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches ||
  window.matchMedia?.('(display-mode: fullscreen)').matches ||
  navigator.standalone === true;

const ua = navigator.userAgent;
// iPadOS reports itself as a Mac, but with a touch screen.
export const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
export const isAndroid = /Android/.test(ua);
const iosOtherBrowser = isIOS && /CriOS|FxiOS|EdgiOS/.test(ua);

// Chrome / Edge fire this once the app can be installed. Keep it for the button.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  app.set({ installPrompt: e });
});
window.addEventListener('appinstalled', () => app.set({ installPrompt: null, installDone: true }));

async function install() {
  const p = app.get().installPrompt;
  if (!p) return;
  p.prompt();
  let accepted = false;
  try { accepted = (await p.userChoice)?.outcome === 'accepted'; } catch { /* ignore */ }
  app.set({ installPrompt: null, installDone: accepted }); // a prompt can be used once only
}

/** Should a hint be offered on this device at all? */
export function installHintFor(installPrompt) {
  if (isStandalone() || app.get().installDone) return null;
  if (installPrompt) return 'prompt';
  if (isIOS) return 'ios';
  if (isAndroid) return 'android';
  return null; // laptop without an install prompt: nothing to show
}

/**
 * The hint. `banner` = the small notice inside the app (can be hidden);
 * otherwise the full version for the sign-in page.
 */
export function InstallHint({ banner = false }) {
  const { installPrompt } = app.get();
  const kind = installHintFor(installPrompt);
  const [hidden, setHidden] = useState(() => banner && localStorage.getItem(DISMISS_KEY) === '1');
  if (!kind || hidden) return null;
  const hide = () => { localStorage.setItem(DISMISS_KEY, '1'); setHidden(true); };

  const steps = kind === 'ios' ? html`
      <ol class="inst-steps">
        <li>Tap <span class="inst-ic">${IconShare({ size: 16 })}</span> <b>Share</b>${iosOtherBrowser ? ' (in the address bar)' : ''}</li>
        <li>Choose <span class="inst-ic">${IconAddSquare({ size: 16 })}</span> <b>Add to Home Screen</b></li>
        <li>Tap <b>Add</b>, then open MCC from the home screen</li>
      </ol>`
    : kind === 'android' ? html`
      <ol class="inst-steps">
        <li>Open the browser menu <b>⋮</b></li>
        <li>Choose <b>Install app</b> or <b>Add to Home screen</b></li>
      </ol>` : null;

  return html`
    <section class=${banner ? 'inst inst-banner' : 'inst'} aria-label="Install the app">
      <div class="inst-head">
        <div>
          <p class="inst-title">${kind === 'prompt' ? 'Install MCC as an app' : 'Use MCC as an app'}</p>
          <p class="inst-sub">Full screen, own icon, works offline. ${banner ? 'You sign in once more in the app.' : 'Install it first, then sign in there.'}</p>
        </div>
        ${banner && html`<button type="button" class="icon-btn inst-x" onClick=${hide} aria-label="Hide this hint">${IconClose({ size: 18 })}</button>`}
      </div>
      ${kind === 'prompt'
        ? html`<button type="button" class="btn btn-accent btn-sm" onClick=${install}>Install app</button>`
        : steps}
    </section>`;
}
