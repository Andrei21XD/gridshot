(() => {
  if (globalThis.__fps) return;

  const SETTLE_MS = 300;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  const isScroll = v => /(auto|scroll|overlay)/.test(v);
  const area = r => Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0);
  const inter = (a, b) => ({
    x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0),
    x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1),
  });
  // Window whose viewport the geometry helpers work in: the page, or a same-origin frame.
  let W = window;
  const css = el => el.ownerDocument.defaultView.getComputedStyle(el);
  const viewport = () => ({ x0: 0, y0: 0, x1: W.innerWidth, y1: W.innerHeight });
  const shift = (r, f) => ({ x0: r.x0 + f.ox, y0: r.y0 + f.oy, x1: r.x1 + f.ox, y1: r.y1 + f.oy });
  const box = el => {
    const r = el.getBoundingClientRect();
    return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom };
  };

  function clientRect(el) {
    const r = el.getBoundingClientRect();
    const x0 = r.left + el.clientLeft, y0 = r.top + el.clientTop;
    return inter({ x0, y0, x1: x0 + el.clientWidth, y1: y0 + el.clientHeight }, viewport());
  }

  function scan(root = document.body, minArea = 10000) {
    const out = [];
    for (const el of [root, ...root.querySelectorAll('*')]) {
      if (el.clientWidth < 50 || el.clientHeight < 50) continue;
      const cs = css(el);
      const y = isScroll(cs.overflowY) && el.scrollHeight - el.clientHeight > 1;
      const x = isScroll(cs.overflowX) && el.scrollWidth - el.clientWidth > 1;
      if (!x && !y) continue;
      const r = clientRect(el);
      const a = area(r);
      if (a >= minArea) out.push({ el, r, a, x, y });
    }
    return out;
  }

  // Same-origin frames (reports, legacy framesets), with their content box offset in page coordinates.
  function frames(doc = document, ox = 0, oy = 0, out = []) {
    for (const f of doc.querySelectorAll('iframe,frame')) {
      let d = null;
      try { d = f.contentDocument; } catch {}
      if (!d?.documentElement || !f.contentWindow) continue;
      const r = f.getBoundingClientRect(), cs = css(f);
      const x = ox + r.left + f.clientLeft + parseFloat(cs.paddingLeft);
      const y = oy + r.top + f.clientTop + parseFloat(cs.paddingTop);
      out.push({ win: f.contentWindow, doc: d, ox: x, oy: y });
      frames(d, x, y, out);
    }
    return out;
  }

  // Largest frame from another origin (this script cannot reach into it): its content box in page coordinates.
  function crossFrame() {
    let out = null;
    for (const f of document.querySelectorAll('iframe,frame')) {
      let d = null;
      try { d = f.contentDocument; } catch {}
      if (d?.documentElement) continue;
      let origin;
      try { origin = new URL(f.src, location.href).origin; } catch { continue; }
      if (!/^https?:/.test(origin)) continue;
      const r = f.getBoundingClientRect(), cs = css(f);
      const pl = parseFloat(cs.paddingLeft), pt = parseFloat(cs.paddingTop);
      const x0 = r.left + f.clientLeft + pl, y0 = r.top + f.clientTop + pt;
      const rect = {
        x0, y0,
        x1: x0 + f.clientWidth - pl - parseFloat(cs.paddingRight),
        y1: y0 + f.clientHeight - pt - parseFloat(cs.paddingBottom),
      };
      const a = area(inter(rect, viewport()));
      if (!out || a > out.a) out = { origin, rect, a };
    }
    return out;
  }

  // Scrollers inside a frame, including the frame's own document. r is in frame coordinates,
  // top (and the area a) in page coordinates.
  function frameScan(f) {
    W = f.win;
    const out = f.doc.body ? scan(f.doc.body) : [];
    const se = f.doc.scrollingElement;
    if (se && css(f.doc.documentElement).overflow !== 'hidden') {
      const y = se.scrollHeight - se.clientHeight > 1, x = se.scrollWidth - se.clientWidth > 1;
      if (x || y) out.push({ el: se, r: { x0: 0, y0: 0, x1: se.clientWidth, y1: se.clientHeight }, x, y });
    }
    W = window;
    for (const c of out) {
      c.f = f;
      c.top = inter(shift(c.r, f), viewport());
      c.a = area(c.top);
    }
    return out.filter(c => c.a >= 10000);
  }

  // Sticky headers / pinned columns inside the scroller stay put while it scrolls:
  // they belong to the edge bands, not to the stitched region.
  function stickyInsets(container, R) {
    const out = { ...R };
    const w = R.x1 - R.x0, h = R.y1 - R.y0;
    for (const el of container.querySelectorAll('*')) {
      const cs = css(el);
      if (cs.position !== 'sticky') continue;
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (cs.top !== 'auto' && r.top <= R.y0 + 2 && r.bottom > out.y0 && r.height < h / 2) out.y0 = r.bottom;
      if (cs.bottom !== 'auto' && r.bottom >= R.y1 - 2 && r.top < out.y1 && r.height < h / 2) out.y1 = r.top;
      if (cs.left !== 'auto' && r.left <= R.x0 + 2 && r.right > out.x0 && r.width < w / 2) out.x0 = r.right;
      if (cs.right !== 'auto' && r.right >= R.x1 - 2 && r.left < out.x1 && r.width < w / 2) out.x1 = r.left;
    }
    return out;
  }

  // Anything inside the scroller that does not move when it scrolls is pinned, however it is
  // done (stacked sticky rows, JS transforms): measure instead of guessing from CSS.
  async function pinnedInsets(container, R, axis) {
    const y = axis === 'y';
    const max = y ? container.scrollHeight - container.clientHeight : container.scrollWidth - container.clientWidth;
    if (max < 2) return R;
    const prop = y ? 'scrollTop' : 'scrollLeft';
    const orig = container[prop];
    const snap = () => {
      const m = new Map();
      for (const el of container.querySelectorAll('*')) m.set(el, el.getBoundingClientRect());
      return m;
    };
    const t1 = Math.floor(max / 2), t2 = t1 + 37 <= max ? t1 + 37 : Math.max(0, t1 - 37);
    container[prop] = t1; await frame();
    const a = snap();
    container[prop] = t2; await frame();
    const b = snap();
    container[prop] = orig; await frame();

    const out = { ...R };
    const len = y ? R.y1 - R.y0 : R.x1 - R.x0;
    const lo = y ? 'top' : 'left', hi = y ? 'bottom' : 'right';
    const s0 = y ? 'y0' : 'x0', s1 = y ? 'y1' : 'x1';
    const pinned = [];
    for (const [el, r] of b) {
      const p = a.get(el);
      if (!p || Math.abs(p[lo] - r[lo]) > 0.5 || r.width < 1 || r.height < 1) continue;
      if (r.right <= R.x0 || r.left >= R.x1 || r.bottom <= R.y0 || r.top >= R.y1) continue;
      if (r[hi] - r[lo] < len / 2) pinned.push(r);
    }
    // Grow only from the edges inwards, through touching pinned strips.
    for (let grew = true; grew;) {
      grew = false;
      for (const r of pinned) {
        if (out[s1] - out[s0] < len / 4) break;
        if (r[lo] <= out[s0] + 2 && r[hi] > out[s0]) { out[s0] = r[hi]; grew = true; }
        if (r[hi] >= out[s1] - 2 && r[lo] < out[s1]) { out[s1] = r[lo]; grew = true; }
      }
    }
    return out;
  }

  // Elements outside the scroller drawn over its edges (e.g. AG Grid's fake scrollbars).
  function overlayInsets(container, R) {
    const out = { ...R };
    const cx = () => (out.x0 + out.x1) / 2, cy = () => (out.y0 + out.y1) / 2;
    const edges = [
      [() => [cx(), out.y1 - 1], r => { out.y1 = Math.min(out.y1 - 1, r.top); }],
      [() => [cx(), out.y0], r => { out.y0 = Math.max(out.y0 + 1, r.bottom); }],
      [() => [out.x1 - 1, cy()], r => { out.x1 = Math.min(out.x1 - 1, r.left); }],
      [() => [out.x0, cy()], r => { out.x0 = Math.max(out.x0 + 1, r.right); }],
    ];
    for (const [pt, shrink] of edges) {
      for (let k = 0; k < 50 && out.x1 - out.x0 > 50 && out.y1 - out.y0 > 50; k++) {
        const el = W.document.elementFromPoint(...pt());
        if (!el || container.contains(el) || el.contains(container)) break;
        shrink(el.getBoundingClientRect());
      }
    }
    return out;
  }

  // Scroll target inside a container: V scrolls vertically, H horizontally, R is the stitched region.
  async function containerTarget(V, H, onlyH, onlyV) {
    let R = V ? V.r : H.r, maxX = 0, maxY = 0;
    if (V && !onlyH) { st.v = V.el; st.vTop = V.el.scrollTop; maxY = V.el.scrollHeight - V.el.clientHeight; }
    if (H) {
      R = V ? inter(V.r, H.r) : H.r;
      if (!onlyV) { st.h = H.el; st.hLeft = H.el.scrollLeft; maxX = H.el.scrollWidth - H.el.clientWidth; }
    }
    const main = V || H;
    R = stickyInsets(main.el, R);
    if (H && H.el !== main.el) R = stickyInsets(H.el, R);
    if (V) R = await pinnedInsets(V.el, R, 'y');
    if (H) R = await pinnedInsets(H.el, R, 'x');
    R = overlayInsets(main.el, R);
    return { R, maxX, maxY };
  }

  // Cookie banners and chat launchers that float over the page.
  const CLUTTER = [
    '#onetrust-consent-sdk', '#onetrust-banner-sdk', '#CybotCookiebotDialog', '#CybotCookiebotDialogBodyUnderlay',
    '#usercentrics-root', '#usercentrics-cmp-ui', '#didomi-host', '.qc-cmp2-container', '#cmpbox', '#cmpbox2',
    '.fc-consent-root', '#cookie-law-info-bar', '.cky-consent-container', '.cky-overlay', '#moove_gdpr_cookie_info_bar',
    '.cc-window', '.cc-banner', '#cookiescript_injected', '#truste-consent-track', '.osano-cm-window',
    '#hs-eu-cookie-confirmation', '#termly-code-snippet-support', '.cmplz-cookiebanner', '#iubenda-cs-banner',
    '#BorlabsCookieBox', '#klaro', '.klaro', '#cookie-notice', '#cookie-banner', '.cookie-banner', '#cookieConsent',
    '#intercom-container', '.intercom-lightweight-app', '.intercom-launcher', '#hubspot-messages-iframe-container',
    '#drift-widget-container', '#drift-frame-controller', '#drift-frame-chat', '.crisp-client', '#tidio-chat',
    '#fc_frame', 'iframe#launcher', '#chat-widget-container', '.tawk-min-container', '#tawkchat-container',
    '#livechat-compact-container', '#smartsupp-widget-container', '#gorgias-chat-container', '#zsiq_float',
    '.zsiq_floatmain', '#beacon-container', '.BeaconFabButtonFrame', '#launcher-frame', '.woot-widget-holder',
    '.woot--bubble-holder', '#front-chat-container', '#olark-wrapper',
  ];
  const CONSENT = /\b(cookies?|consent|gdpr)\b/i;

  function hide(el) {
    st.hidden.push([el, el.style.getPropertyValue('visibility'), el.style.getPropertyPriority('visibility')]);
    el.style.setProperty('visibility', 'hidden', 'important');
  }

  function hideClutter() {
    for (const el of document.querySelectorAll(CLUTTER.join(','))) hide(el);
    const vp = innerWidth * innerHeight;
    for (const el of document.body.querySelectorAll('*')) {
      const p = getComputedStyle(el).position;
      if (p !== 'fixed' && p !== 'sticky') continue;
      const r = el.getBoundingClientRect();
      if (r.width * r.height > 0.7 * vp || r.width < 1) continue;
      if (CONSENT.test((el.innerText || '').slice(0, 2000))) hide(el);
    }
  }

  function begin(opts, hideBars = true) {
    st = { styles: [], hidden: [], winX: scrollX, winY: scrollY, doc: false, v: null, h: null, baseX: 0, baseY: 0 };
    if (hideBars) {
      for (const d of [document, ...frames().map(f => f.doc)]) {
        const s = d.createElement('style');
        s.textContent =
          '*{scrollbar-width:none!important;scroll-behavior:auto!important;caret-color:transparent!important}' +
          '*::-webkit-scrollbar{display:none!important}';
        d.documentElement.appendChild(s);
        st.styles.push(s);
      }
      document.activeElement?.blur?.();
    }
    if (opts?.hide) hideClutter();
  }

  // Nearest ancestor that scrolls vertically, or null for the document.
  function scrollParent(el) {
    for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
      if (isScroll(getComputedStyle(p).overflowY) && p.scrollHeight - p.clientHeight > 1) return p;
    }
    return null;
  }

  async function elementTarget(el) {
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    await frame();
    const E = () => box(el);

    // The element (or something inside it) scrolls: stitch its content, keep its frame.
    const inner = scan(el, 2500);
    const V = best(inner.filter(c => c.y), c => c.a);
    const H = V?.x ? V : best(inner.filter(c => c.x), c => c.a);
    if (V || H) {
      const t = await containerTarget(V, H, false, false);
      if (st.h) st.h.scrollLeft = 0;
      if (st.v) st.v.scrollTop = 0;
      await frame();
      const e = inter(E(), viewport());
      return { ...t, crop: { x0: e.x0, y0: e.y0, x1: e.x1 + t.maxX, y1: e.y1 + t.maxY } };
    }

    const e0 = E();
    if (e0.y1 - e0.y0 <= innerHeight && e0.y0 >= 0 && e0.y1 <= innerHeight) {
      return { R: viewport(), maxX: 0, maxY: 0, crop: inter(e0, viewport()) };
    }

    // Taller than the view: scroll its scroll parent from the element's top to its bottom.
    const P = scrollParent(el);
    const h = e0.y1 - e0.y0;
    if (P) {
      const R = clientRect(P);
      const max = P.scrollHeight - P.clientHeight;
      const orig = P.scrollTop;
      const t = await containerTarget({ el: P, r: R, a: area(R), y: true }, null, false, true);
      st.baseY = Math.max(0, Math.min(max, Math.floor(orig + e0.y0 - t.R.y0)));
      P.scrollTop = st.baseY;
      await frame();
      const e = E();
      const maxY = Math.max(0, Math.min(max - st.baseY, Math.ceil(e.y0 + h - t.R.y1)));
      return { ...t, maxY, crop: { x0: e.x0, y0: e.y0, x1: e.x1, y1: e.y0 + h } };
    }
    // Page headers and other fixed bars would cover the element: they are not part of it.
    for (const x of document.body.querySelectorAll('*')) {
      const p = getComputedStyle(x).position;
      if ((p === 'fixed' || p === 'sticky') && !x.contains(el) && !el.contains(x)) hide(x);
    }
    const se = document.scrollingElement || document.documentElement;
    const max = se.scrollHeight - innerHeight;
    st.doc = true;
    st.baseX = scrollX;
    st.baseY = Math.max(0, Math.min(max, Math.floor(scrollY + e0.y0)));
    window.scrollTo(st.baseX, st.baseY);
    await frame();
    const e = E();
    const maxY = Math.max(0, Math.min(max - st.baseY, Math.ceil(e.y1 - innerHeight)));
    return { R: viewport(), maxX: 0, maxY, crop: { x0: e.x0, y0: e.y0, x1: e.x1, y1: e.y0 + h } };
  }

  const best = (list, score) => list.reduce((b, c) => (!b || score(c) > score(b) ? c : b), null);
  const stepsOf = (max, step) => {
    const out = [0];
    while (out[out.length - 1] < max) out.push(Math.min(out[out.length - 1] + step, max));
    return out;
  };

  // ---- element picker ----
  function pick() {
    const accent = '#ff6b2c';
    const ov = document.createElement('div');
    ov.style.cssText = `position:fixed;z-index:2147483647;pointer-events:none;border:2px solid ${accent};` +
      'background:rgba(255,107,44,.12);border-radius:3px;transition:all .06s;left:0;top:0;width:0;height:0';
    const tip = document.createElement('div');
    tip.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;left:50%;top:12px;transform:translateX(-50%);' +
      'background:#16171a;color:#fff;font:12px/1.4 system-ui,sans-serif;padding:7px 12px;border-radius:6px;' +
      'box-shadow:0 4px 16px rgba(0,0,0,.3);white-space:nowrap';
    tip.textContent = 'Click an element to capture it  ·  ↑ parent  ·  Esc cancel';
    document.documentElement.append(ov, tip);

    let cur = null;
    const stack = [];
    const show = el => {
      cur = el;
      const r = el.getBoundingClientRect();
      Object.assign(ov.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    };
    const stop = e => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); };
    const onMove = e => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || el === cur || el === ov || el === tip) return;
      if (stack.length && cur.contains(el)) return; // keep the parent chosen with the arrow keys
      stack.length = 0;
      show(el);
    };
    const end = () => {
      removeEventListener('mousemove', onMove, true);
      for (const t of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'click', 'dblclick', 'contextmenu']) {
        removeEventListener(t, block, true);
      }
      removeEventListener('click', onClick, true);
      removeEventListener('keydown', onKey, true);
      ov.remove(); tip.remove();
    };
    const block = e => stop(e);
    const onClick = e => {
      stop(e);
      if (!cur) return;
      globalThis.__fpsPick = cur;
      end();
      chrome.runtime.sendMessage({ type: 'picked' });
    };
    const onKey = e => {
      if (e.key === 'Escape') { stop(e); end(); }
      else if (e.key === 'ArrowUp' && cur?.parentElement && cur.parentElement !== document.documentElement) {
        stop(e); stack.push(cur); show(cur.parentElement);
      } else if (e.key === 'ArrowDown' && stack.length) { stop(e); show(stack.pop()); }
      else if (e.key === 'Enter' && cur) onClick(e);
    };
    addEventListener('mousemove', onMove, true);
    for (const t of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'contextmenu']) {
      addEventListener(t, block, true);
    }
    addEventListener('click', onClick, true);
    addEventListener('keydown', onKey, true);
  }

  // ---- table extraction ----
  const cellText = el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const visible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };

  function readTable(table) {
    const rows = [];
    let headerRows = 0, body = false;
    for (const tr of table.rows) {
      const row = [];
      let th = true;
      for (const c of tr.cells) {
        row.push(cellText(c));
        for (let k = 1; k < c.colSpan; k++) row.push('');
        if (c.tagName !== 'TH') th = false;
      }
      if (!body && (th || tr.parentElement?.tagName === 'THEAD')) headerRows++;
      else body = true;
      rows.push(row);
    }
    return { rows, headerRows };
  }

  function collect() {
    const t = st.table;
    let ordinal = 0;
    for (const row of t.grid.querySelectorAll('[role="row"]')) {
      ordinal++;
      let key = Number(row.getAttribute('aria-rowindex') ?? row.getAttribute('data-rowindex') ?? row.getAttribute('row-index') ?? NaN);
      if (!Number.isFinite(key)) {
        if (t.scrolls) continue;
        key = 1e6 + ordinal;
      }
      const cells = row.querySelectorAll('[role="gridcell"],[role="columnheader"],[role="rowheader"]');
      if (!cells.length) continue;
      let line = t.data.get(key);
      if (!line) t.data.set(key, line = new Map());
      let pos = 0;
      for (const c of cells) {
        if (c.parentElement?.closest('[role="row"]') !== row) continue;
        pos++;
        const ci = Number(c.getAttribute('aria-colindex')) || pos;
        const txt = cellText(c);
        if (txt || !line.has(ci)) line.set(ci, txt);
        if (c.getAttribute('role') === 'columnheader') t.header.add(key);
      }
    }
  }

  function matrix(data, header) {
    const keys = [...data.keys()].sort((a, b) => a - b);
    let maxC = 0;
    for (const m of data.values()) for (const c of m.keys()) maxC = Math.max(maxC, c);
    let rows = keys.map(k => {
      const m = data.get(k), r = [];
      for (let c = 1; c <= maxC; c++) r.push(m.get(c) ?? '');
      return { r, h: header.has(k) };
    }).filter(x => x.r.some(v => v));
    const keep = [];
    for (let c = 0; c < maxC; c++) if (rows.some(x => x.r[c])) keep.push(c);
    rows = rows.map(x => ({ r: keep.map(c => x.r[c]), h: x.h }));
    let headerRows = 0;
    while (headerRows < rows.length && rows[headerRows].h) headerRows++;
    return { rows: rows.map(x => x.r), headerRows };
  }

  let st = null;

  globalThis.__fps = {
    // mode: 'full' (both axes) | 'h' (horizontal only) | 'v' (vertical only) | 'visible' | 'el' (picked element).
    async init(mode, opts = {}) {
      begin(opts, mode !== 'visible');
      await frame();
      await sleep(SETTLE_MS);

      let R = viewport(), maxX = 0, maxY = 0, crop = null, xframe = null;

      if (mode === 'el' && globalThis.__fpsPick?.isConnected) {
        ({ R, maxX, maxY, crop } = await elementTarget(globalThis.__fpsPick));
      } else if (mode !== 'visible') {
        const onlyH = mode === 'h', onlyV = mode === 'v';
        const se = document.scrollingElement || document.documentElement;
        const docX = se.scrollWidth - innerWidth > 1, docY = se.scrollHeight - innerHeight > 1;
        const all = scan();
        for (const f of frames()) all.push(...frameScan(f));
        const V = best(all.filter(c => c.y), c => c.a);
        // A viewer from another origin covering most of the page (e.g. a Drive preview) is
        // captured from inside that frame by the background script.
        const X = opts.frames !== false && crossFrame();

        if (X && X.a >= 0.5 * innerWidth * innerHeight && X.a > (V?.a || 0)) {
          xframe = { origin: X.origin, rect: X.rect };
        } else if (V && V.a >= 0.15 * innerWidth * innerHeight) {
          const T = c => c.top || c.r;
          const H = V.x ? V : best(all.filter(c => c.x && c.f === V.f && area(inter(T(c), T(V))) > 0), c => area(inter(T(c), T(V))));
          W = V.f?.win || window;
          try {
            ({ R, maxX, maxY } = await containerTarget(V, H, onlyH, onlyV));
          } finally {
            W = window;
          }
          if (V.f) R = inter(shift(R, V.f), viewport());
        } else if ((docX && !onlyV) || (docY && !onlyH)) {
          st.doc = true;
          st.baseX = onlyV ? scrollX : 0;
          st.baseY = onlyH ? scrollY : 0;
          maxX = docX && !onlyV ? se.scrollWidth - innerWidth : 0;
          maxY = docY && !onlyH ? se.scrollHeight - innerHeight : 0;
        } else if (!onlyV) {
          const H = best(all.filter(c => c.x && !c.f), c => c.a);
          if (H) ({ R, maxX, maxY } = await containerTarget(null, H, true, false));
        }
      }

      await frame();
      return {
        vw: innerWidth, vh: innerHeight, R, doc: st.doc, crop, xframe,
        maxX: Math.max(0, Math.floor(maxX)), maxY: Math.max(0, Math.floor(maxY)),
        stepX: Math.max(1, Math.floor(R.x1 - R.x0)), stepY: Math.max(1, Math.floor(R.y1 - R.y0)),
      };
    },

    async scrollTo(x, y) {
      if (st.doc) window.scrollTo(st.baseX + x, st.baseY + y);
      else {
        if (st.h) st.h.scrollLeft = st.baseX + x;
        if (st.v) st.v.scrollTop = st.baseY + y;
      }
      await frame();
      await sleep(SETTLE_MS);
      await frame();
      if (st.doc) return { x: scrollX - st.baseX, y: scrollY - st.baseY };
      return { x: st.h ? st.h.scrollLeft - st.baseX : 0, y: st.v ? st.v.scrollTop - st.baseY : 0 };
    },

    hideFixed() {
      for (const el of document.body.querySelectorAll('*')) {
        const p = getComputedStyle(el).position;
        if (p === 'fixed' || p === 'sticky') hide(el);
      }
    },

    pick,

    // Grids (ARIA role=grid, virtualized or not) are scrolled through and read cell by cell;
    // plain <table> elements are read straight from the DOM.
    tableInit() {
      begin(null, false);
      const vis = [...document.querySelectorAll('[role="grid"],[role="treegrid"]')].filter(visible);
      const grid = best(vis, g => area(inter(box(g), viewport())));
      if (grid?.tagName === 'TABLE') {
        st.table = { result: readTable(grid) };
        return { xs: [0], ys: [0], static: true };
      }
      if (!grid) {
        const tables = [...document.querySelectorAll('table')].filter(t => visible(t) && t.rows.length > 1);
        const t = best(tables, t => t.rows.length * (t.rows[0]?.cells.length || 1));
        if (!t) return { error: 'No table or data grid found on this page.' };
        st.table = { result: readTable(t) };
        return { xs: [0], ys: [0], static: true };
      }
      const all = scan(grid, 2500);
      const V = best(all.filter(c => c.y), c => c.a);
      const H = V?.x ? V : best(all.filter(c => c.x), c => c.a);
      if (V) { st.v = V.el; st.vTop = V.el.scrollTop; }
      if (H) { st.h = H.el; st.hLeft = H.el.scrollLeft; }
      st.table = { grid, data: new Map(), header: new Set(), scrolls: !!(V || H) };
      const ys = V ? stepsOf(V.el.scrollHeight - V.el.clientHeight, Math.max(20, Math.floor(V.el.clientHeight * 0.8))) : [0];
      const xs = H ? stepsOf(H.el.scrollWidth - H.el.clientWidth, Math.max(20, Math.floor(H.el.clientWidth * 0.8))) : [0];
      return { xs, ys };
    },

    async tableStep(x, y) {
      if (!st.table.grid) return;
      if (st.h) st.h.scrollLeft = x;
      if (st.v) st.v.scrollTop = y;
      await frame();
      await sleep(80);
      await frame();
      collect();
    },

    tableDone() {
      const t = st.table;
      return t.result || matrix(t.data, t.header);
    },

    restore() {
      if (!st) return;
      for (const [el, v, p] of st.hidden) el.style.setProperty('visibility', v, p);
      for (const s of st.styles) s.remove();
      if (st.h) st.h.scrollLeft = st.hLeft;
      if (st.v) st.v.scrollTop = st.vTop;
      window.scrollTo(st.winX, st.winY);
      st = null;
    },
  };
})();
