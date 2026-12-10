const $ = s => document.querySelector(s);
const DEFAULTS = { after: 'preview', format: 'png', hide: 'on' };
const BLOCKED = /^(chrome|edge|about|chrome-extension|devtools|view-source|chrome-search):|^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/;

const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

const settings = await chrome.storage.local.get(DEFAULTS);
for (const seg of document.querySelectorAll('.seg')) {
  const key = seg.dataset.key;
  for (const b of seg.children) {
    b.setAttribute('aria-pressed', String(b.dataset.v === settings[key]));
    b.addEventListener('click', () => {
      chrome.storage.local.set({ [key]: b.dataset.v });
      for (const x of seg.children) x.setAttribute('aria-pressed', String(x === b));
    });
  }
}

for (const c of await chrome.commands.getAll()) {
  const k = document.querySelector(`kbd[data-cmd="${c.name}"]`);
  if (k) k.textContent = c.shortcut || '';
}

const blocked = tab?.url && BLOCKED.test(tab.url);
$('#blocked').hidden = !blocked;

for (const btn of document.querySelectorAll('.mode')) {
  btn.disabled = blocked;
  btn.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'capture', mode: btn.dataset.mode, tab }).catch(() => {});
    window.close();
  });
}

$('#help').addEventListener('click', () => {
  chrome.tabs.create({ url: 'help.html' });
  window.close();
});

$('#shortcuts').addEventListener('click', () => {
  chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  window.close();
});

$('#cancel').addEventListener('click', () => {
  chrome.runtime.sendMessage({ type: 'cancel' }).catch(() => {});
});

let timer = null;
async function poll() {
  const s = await chrome.runtime.sendMessage({ type: 'status' }).catch(() => null);
  const busy = !!s?.job;
  $('#idle').hidden = busy;
  $('#busy').hidden = !busy;
  if (busy) {
    const { done, total, mode } = s.job;
    $('#label').textContent = mode === 'table' ? 'Reading table…' : 'Capturing…';
    $('#count').textContent = total > 1 ? `${done} / ${total}` : '';
    $('#fill').style.width = `${total ? (100 * done) / total : 0}%`;
    timer ??= setInterval(poll, 250);
  } else {
    clearInterval(timer);
    timer = null;
    ({ access } = await chrome.storage.session.get('access'));
    if (access?.tab.id !== tab?.id) access = null;
    $('#access').hidden = !access;
    if (access) $('#host').textContent = new URL(access.origin).host;
    $('#err').hidden = !s?.lastError || !!access;
    $('#err').textContent = s?.lastError || '';
  }
}

// The background starts the capture again once the permission is granted.
let access = null;
$('#allow').addEventListener('click', async () => {
  if (access) await chrome.permissions.request({ origins: [access.origin + '/*'] }).catch(() => {});
  window.close();
});
poll();
