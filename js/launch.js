// Only load campaign content inside the installed window or a local playtest.
const standalone = matchMedia('(display-mode: standalone)');
const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const preview = local && !new URLSearchParams(location.search).has('install');

if (standalone.matches || navigator.standalone || preview) {
  import('./main.js');
} else {
  showInstall();
}

// Desktop browsers can move the same document into or out of the app window.
if (!preview) standalone.addEventListener('change', () => location.reload());

function showInstall() {
  const app = document.getElementById('app');
  app.append(document.getElementById('install-page').content.cloneNode(true));
  const button = app.querySelector('button');
  const steps = app.querySelector('#install-steps');
  const hint = app.querySelector('.install-hint');
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/.test(navigator.userAgent);
  const instructions = apple ? [
    'Open this page in Safari and tap Share.',
    'Choose Add to Home Screen. Turn on Open as Web App if shown, then tap Add.',
    'Tap Puzzle Cottage on your Home Screen.',
  ] : android ? [
    'Open this page in Chrome and tap the ⋮ menu.',
    'Choose Add to Home screen, then Install. If you see Install app, tap it.',
    'Open Puzzle Cottage from your home screen.',
  ] : [
    'Open this page in Chrome or Edge.',
    'Select the install icon in the address bar or the install option in the browser menu.',
    'Confirm Install, then launch Puzzle Cottage from your apps.',
  ];
  for (const text of instructions) {
    const item = document.createElement('li');
    item.textContent = text;
    steps.querySelector('ol').append(item);
  }
  hint.textContent = apple || android
    ? 'Already installed? Open the home screen icon.'
    : 'Already installed? Open Puzzle Cottage from your apps.';

  let prompt;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    prompt = event;
    steps.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    button.textContent = 'Install & Play';
  });
  window.addEventListener('appinstalled', () => {
    prompt = null;
    button.hidden = steps.hidden = true;
    hint.textContent = 'Installed! Open Puzzle Cottage from your apps to play.';
  });
  button.onclick = async () => {
    if (prompt) {
      const request = prompt;
      prompt = null;
      button.disabled = true;
      try {
        await request.prompt();
        if ((await request.userChoice).outcome === 'accepted') {
          if (!button.hidden) hint.textContent = 'Once installed, open Puzzle Cottage from your apps to play.';
          return;
        }
      } catch {
        // Fall through to manual instructions if the browser expired the prompt.
      } finally {
        button.disabled = false;
      }
    }
    steps.hidden = !steps.hidden;
    button.textContent = steps.hidden ? 'Install & Play' : 'Hide steps';
    button.setAttribute('aria-expanded', String(!steps.hidden));
    if (!steps.hidden) steps.scrollIntoView({ block: 'nearest' });
  };

  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    import('./util.js').then(({ Snow }) => new Snow(app.querySelector('.install'), 40));
  }
}
