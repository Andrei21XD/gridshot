import { Compositor, steps } from './compose.js';
import { putShot, pruneShots } from './idb.js';

// captureVisibleTab is limited to 2 calls/second.
const CAPTURE_GAP_MS = 550;
const DEFAULTS = { after: 'preview', format: 'png', hide: 'on' };
const MODES = {
  'capture-full': 'full', 'capture-horizontal': 'h', 'capture-vertical': 'v', 'capture-visible': 'visible',
  'capture-element': 'pick', 'export-table': 'table',
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
let job = null;
let lastError = null;
let lastCapture = 0;

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === 'capture') dispatch(msg.tab, msg.mode);
  else if (msg?.type === 'picked' && sender.tab) start(sender.tab, 'el');
  else if (msg?.type === 'cancel' && job) job.cancel = true;
  if (msg?.type === 'status') {
    reply({ job: job && { mode: job.mode, done: job.done, total: job.total }, lastError });
  }
});

chrome.permissions.onAdded.addListener(async ({ origins = [] }) => {
  const { access } = await chrome.storage.session.get('access');
  if (access && origins.includes(access.origin + '/*')) start(access.tab, access.mode);
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.tabs.create({ url: 'help.html' });
});

chrome.commands.onCommand.addListener((cmd, tab) => dispatch(tab, MODES[cmd] || 'full'));

function dispatch(tab, mode) {
  if (mode === 'pick') pick(tab);
  else start(tab, mode);
}

async function pick(tab) {
  if (job || !tab) return;
  lastError = null;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    await call(tab.id, 'pick');
  } catch (e) {
    lastError = friendly(e);
    await flash(tab.id, false);
  }
}

async function start(tab, mode) {
  if (job || !tab) return;
  job = { tabId: tab.id, mode, done: 0, total: 1, cancel: false };
  lastError = null;
  await chrome.storage.session.remove('access');
  let ok = false;
  try {
    const settings = await chrome.storage.local.get(DEFAULTS);
    if (mode === 'table') {
      await openTable(tab, await extractTable(tab));
    } else {
      const type = settings.format === 'jpeg' ? 'image/jpeg' : 'image/png';
      const blob = await capture(tab, mode, type, { hide: settings.hide === 'on' });
      await deliver(blob, tab, settings);
    }
    ok = true;
  } catch (e) {
    if (e.message !== 'cancelled') {
      console.error(e);
      lastError = friendly(e);
    }
  } finally {
    job = null;
    await flash(tab.id, ok);
  }
  // Show the access request right away instead of waiting for the user to open the popup.
  const { access } = await chrome.storage.session.get('access');
  if (access) chrome.action.openPopup?.({ windowId: tab.windowId }).catch(() => {});
}

async function flash(tabId, ok) {
  await badge(tabId, ok ? '✓' : lastError ? '!' : '', ok ? '#1a7f37' : '#cf222e');
  setTimeout(() => chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {}), 3000);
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

// target: a tab id, or a { tabId, frameIds } target for a subframe.
async function call(target, method, ...args) {
  const [r] = await chrome.scripting.executeScript({
    target: typeof target === 'object' ? target : { tabId: target },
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

async function capture(tab, mode, type, opts) {
  const tabId = tab.id;
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  } catch (e) {
    // Pages that can be captured but not scripted (e.g. built-in viewers) still get a plain screenshot.
    if (mode !== 'visible') throw e;
    return toBlob(await grabUrl(tab.windowId, type === 'image/jpeg' ? 'jpeg' : 'png'));
  }
  let info = await call(tabId, 'init', mode, opts);
  let at = tabId;
  try {
    if (info.xframe) {
      const f = await enterFrame(tab, info.xframe);
      const sub = f && await call(f, 'init', mode, opts);
      if (sub && (sub.maxX || sub.maxY)) {
        at = f;
        const o = info.xframe.rect;
        const R = {
          x0: Math.max(0, sub.R.x0 + o.x0), y0: Math.max(0, sub.R.y0 + o.y0),
          x1: Math.min(info.vw, sub.R.x1 + o.x0), y1: Math.min(info.vh, sub.R.y1 + o.y0),
        };
        info = {
          ...info, R, doc: sub.doc, maxX: sub.maxX, maxY: sub.maxY,
          stepX: Math.max(1, Math.floor(R.x1 - R.x0)), stepY: Math.max(1, Math.floor(R.y1 - R.y0)),
        };
      } else {
        // Nothing scrolls in the frame: capture the page itself.
        if (sub) await call(f, 'restore');
        await call(tabId, 'restore');
        info = await call(tabId, 'init', mode, { ...opts, frames: false });
      }
    }
    const xs = steps(info.maxX, info.stepX), ys = steps(info.maxY, info.stepY);
    job.total = xs.length * ys.length;
    let comp = null;
    for (let j = 0; j < ys.length; j++) {
      for (let i = 0; i < xs.length; i++) {
        if (job.cancel) throw new Error('cancelled');
        const pos = await call(at, 'scrollTo', xs[i], ys[j]);
        const bmp = await createImageBitmap(await toBlob(await grabUrl(tab.windowId)));
        if (!comp) comp = new Compositor(bmp, info, xs.length - 1, ys.length - 1);
        comp.add(bmp, i, j, pos.x, pos.y);
        if (job.done === 0 && info.doc && job.total > 1) await call(at, 'hideFixed');
        job.done++;
        if (job.total > 1) badge(tabId, Math.round((100 * job.done) / job.total) + '%');
      }
    }
    return await comp.finish(type, info.crop);
  } finally {
    if (at !== tabId) await call(at, 'restore').catch(() => {});
    await call(tabId, 'restore').catch(() => {});
  }
}

// activeTab only reaches the page's own origin. A frame from another origin needs a host
// permission, which the popup asks for; the capture is then started again (permissions.onAdded).
async function enterFrame(tab, x) {
  const origins = [x.origin + '/*'];
  if (!(await chrome.permissions.contains({ origins }))) {
    await chrome.storage.session.set({ access: { tab, mode: job.mode, origin: x.origin } });
    throw new Error(`This page shows content from ${new URL(x.origin).host}. Allow access to capture its scroll area.`);
  }
  const w = x.rect.x1 - x.rect.x0, h = x.rect.y1 - x.rect.y0;
  const res = await chrome.scripting.executeScript({
    target: { tabId: tab.id, allFrames: true },
    func: () => ({ origin: location.origin, w: innerWidth, h: innerHeight }),
  });
  const hit = res.find(r => r.frameId !== 0 && r.result?.origin === x.origin &&
    Math.abs(r.result.w - w) < 3 && Math.abs(r.result.h - h) < 3);
  if (!hit) return null;
  const target = { tabId: tab.id, frameIds: [hit.frameId] };
  await chrome.scripting.executeScript({ target, files: ['content.js'] });
  return target;
}

async function extractTable(tab) {
  const tabId = tab.id;
  await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  try {
    const plan = await call(tabId, 'tableInit');
    if (plan.error) throw new Error(plan.error);
    job.total = plan.xs.length * plan.ys.length;
    if (!plan.static) {
      for (const y of plan.ys) {
        for (const x of plan.xs) {
          if (job.cancel) throw new Error('cancelled');
          await call(tabId, 'tableStep', x, y);
          job.done++;
          if (job.total > 1) badge(tabId, Math.round((100 * job.done) / job.total) + '%');
        }
      }
    }
    const data = await call(tabId, 'tableDone');
    if (!data.rows.length) throw new Error('The table on this page is empty.');
    return data;
  } finally {
    await call(tabId, 'restore').catch(() => {});
  }
}

function baseName(pageUrl) {
  let host = 'page';
  try { host = new URL(pageUrl).hostname.replace(/^www\./, '') || 'page'; } catch {}
  const d = new Date(), p = n => String(n).padStart(2, '0');
  const ts = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`;
  return `gridshot_${host}_${ts}`;
}

async function store(record, tab) {
  const id = crypto.randomUUID();
  await pruneShots(6 * 3600e3);
  await putShot({ id, title: tab.title || '', url: tab.url || '', created: Date.now(), ...record });
  return id;
}

async function deliver(blob, tab, settings) {
  const name = `${baseName(tab.url)}.${blob.type === 'image/jpeg' ? 'jpg' : 'png'}`;
  if (settings.after === 'save') {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    await chrome.downloads.download({ url: `data:${blob.type};base64,${btoa(bin)}`, filename: name });
    return;
  }
  const id = await store({ blob, name }, tab);
  await chrome.tabs.create({ url: `preview.html#${id}`, index: tab.index + 1, openerTabId: tab.id });
}

async function openTable(tab, data) {
  const id = await store({ kind: 'table', rows: data.rows, headerRows: data.headerRows, name: baseName(tab.url) }, tab);
  await chrome.tabs.create({ url: `table.html#${id}`, index: tab.index + 1, openerTabId: tab.id });
}
