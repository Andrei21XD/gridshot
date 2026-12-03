import { Compositor, steps } from './compose.js';
import { putShot, pruneShots } from './idb.js';

// captureVisibleTab is limited to 2 calls/second.
const CAPTURE_GAP_MS = 550;
const DEFAULTS = { after: 'preview', format: 'png' };
const MODES = { 'capture-full': 'full', 'capture-horizontal': 'h', 'capture-vertical': 'v', 'capture-visible': 'visible' };

const sleep = ms => new Promise(r => setTimeout(r, ms));
let job = null;
let lastError = null;
let lastCapture = 0;

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type === 'capture') start(msg.tab, msg.mode);
  else if (msg?.type === 'cancel' && job) job.cancel = true;
  if (msg?.type === 'status') {
    reply({ job: job && { mode: job.mode, done: job.done, total: job.total }, lastError });
  }
});

chrome.commands.onCommand.addListener((cmd, tab) => start(tab, MODES[cmd] || 'full'));

async function start(tab, mode) {
  if (job || !tab) return;
  job = { tabId: tab.id, mode, done: 0, total: 1, cancel: false };
  lastError = null;
  let ok = false;
  try {
    const settings = await chrome.storage.local.get(DEFAULTS);
    const type = settings.format === 'jpeg' ? 'image/jpeg' : 'image/png';
    const blob = await capture(tab, mode, type);
    await deliver(blob, tab, settings);
    ok = true;
  } catch (e) {
    if (e.message !== 'cancelled') {
      console.error(e);
      lastError = friendly(e);
    }
  } finally {
    job = null;
    await badge(tab.id, ok ? '✓' : lastError ? '!' : '', ok ? '#1a7f37' : '#cf222e');
    setTimeout(() => chrome.action.setBadgeText({ tabId: tab.id, text: '' }).catch(() => {}), 3000);
  }
}

function friendly(e) {
  const m = String(e?.message || e);
  if (/cannot be scripted|Cannot access|chrome:\/\/|extensions gallery|webstore/i.test(m)) {
    return "Chrome doesn't allow extensions to capture this page.";
  }
  if (/permission|activeTab/i.test(m)) return 'Click the Gridshot icon on the page first, then try again.';
  return m;
}

function badge(tabId, text, color = '#24292f') {
  return Promise.all([
    chrome.action.setBadgeBackgroundColor({ tabId, color }),
    chrome.action.setBadgeTextColor?.({ tabId, color: '#ffffff' }),
    chrome.action.setBadgeText({ tabId, text }),
  ]).catch(() => {});
}

async function call(tabId, method, ...args) {
  const [r] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (m, a) => globalThis.__fps[m](...a),
    args: [method, args],
  });
  return r.result;
}

async function grabUrl(windowId, format = 'png') {
  const wait = lastCapture + CAPTURE_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastCapture = Date.now();
  return chrome.tabs.captureVisibleTab(windowId, { format, quality: 92 });
}

const toBlob = async url => (await fetch(url)).blob();

async function capture(tab, mode, type) {
  if (mode === 'visible') {
    return toBlob(await grabUrl(tab.windowId, type === 'image/jpeg' ? 'jpeg' : 'png'));
  }
  const tabId = tab.id;
  await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  const info = await call(tabId, 'init', mode);
  try {
    const xs = steps(info.maxX, info.stepX), ys = steps(info.maxY, info.stepY);
    job.total = xs.length * ys.length;
    let comp = null;
    for (let j = 0; j < ys.length; j++) {
      for (let i = 0; i < xs.length; i++) {
        if (job.cancel) throw new Error('cancelled');
        const pos = await call(tabId, 'scrollTo', xs[i], ys[j]);
        const bmp = await createImageBitmap(await toBlob(await grabUrl(tab.windowId)));
        if (!comp) comp = new Compositor(bmp, info, xs.length - 1, ys.length - 1);
        comp.add(bmp, i, j, pos.x, pos.y);
        if (job.done === 0 && info.doc && job.total > 1) await call(tabId, 'hideFixed');
        job.done++;
        badge(tabId, Math.round((100 * job.done) / job.total) + '%');
      }
    }
    return await comp.finish(type);
  } finally {
    await call(tabId, 'restore').catch(() => {});
  }
}

function fileName(pageUrl, type) {
  let host = 'page';
  try { host = new URL(pageUrl).hostname.replace(/^www\./, '') || 'page'; } catch {}
  const d = new Date(), p = n => String(n).padStart(2, '0');
  const ts = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
  return `gridshot_${host}_${ts}.${type === 'image/jpeg' ? 'jpg' : 'png'}`;
}

async function deliver(blob, tab, settings) {
  const name = fileName(tab.url, blob.type);
  if (settings.after === 'save') {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    await chrome.downloads.download({ url: `data:${blob.type};base64,${btoa(bin)}`, filename: name });
    return;
  }
  const id = crypto.randomUUID();
  await pruneShots(6 * 3600e3);
  await putShot({ id, blob, name, title: tab.title || '', url: tab.url || '', created: Date.now() });
  await chrome.tabs.create({ url: `preview.html#${id}`, index: tab.index + 1, openerTabId: tab.id });
}
