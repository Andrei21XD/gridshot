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
  const viewport = () => ({ x0: 0, y0: 0, x1: innerWidth, y1: innerHeight });

  function clientRect(el) {
    const r = el.getBoundingClientRect();
    const x0 = r.left + el.clientLeft, y0 = r.top + el.clientTop;
    return inter({ x0, y0, x1: x0 + el.clientWidth, y1: y0 + el.clientHeight }, viewport());
  }

  function scan() {
    const out = [];
    for (const el of document.body.querySelectorAll('*')) {
      if (el.clientWidth < 50 || el.clientHeight < 50) continue;
      const cs = getComputedStyle(el);
      const y = isScroll(cs.overflowY) && el.scrollHeight - el.clientHeight > 1;
      const x = isScroll(cs.overflowX) && el.scrollWidth - el.clientWidth > 1;
      if (!x && !y) continue;
      const r = clientRect(el);
      const a = area(r);
      if (a >= 10000) out.push({ el, r, a, x, y });
    }
    return out;
  }

  // Sticky headers / pinned columns inside the scroller stay put while it scrolls:
  // they belong to the edge bands, not to the stitched region.
  function stickyInsets(container, R) {
    const out = { ...R };
    const w = R.x1 - R.x0, h = R.y1 - R.y0;
    for (const el of container.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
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
        const el = document.elementFromPoint(...pt());
        if (!el || container.contains(el) || el.contains(container)) break;
        shrink(el.getBoundingClientRect());
      }
    }
    return out;
  }

  const best = (list, score) => list.reduce((b, c) => (!b || score(c) > score(b) ? c : b), null);

  let st = null;

  globalThis.__fps = {
    // mode: 'full' (both axes) | 'h' (horizontal only) | 'v' (vertical only); the other axis stays where it is.
    async init(mode) {
      const style = document.createElement('style');
      style.textContent =
        '*{scrollbar-width:none!important;scroll-behavior:auto!important;caret-color:transparent!important}' +
        '*::-webkit-scrollbar{display:none!important}';
      document.documentElement.appendChild(style);
      document.activeElement?.blur?.();
      st = { style, hidden: [], winX: scrollX, winY: scrollY, doc: false, v: null, h: null, baseX: 0, baseY: 0 };
      await frame();
      await sleep(SETTLE_MS);

      const onlyH = mode === 'h', onlyV = mode === 'v';
      const se = document.scrollingElement || document.documentElement;
      const docX = se.scrollWidth - innerWidth > 1, docY = se.scrollHeight - innerHeight > 1;
      const all = scan();
      const V = best(all.filter(c => c.y), c => c.a);
      let R = viewport(), maxX = 0, maxY = 0;

      if (V && V.a >= 0.15 * innerWidth * innerHeight) {
        const H = V.x ? V : best(all.filter(c => c.x && area(inter(c.r, V.r)) > 0), c => area(inter(c.r, V.r)));
        R = V.r;
        if (!onlyH) {
          st.v = V.el; st.vTop = V.el.scrollTop;
          maxY = V.el.scrollHeight - V.el.clientHeight;
        }
        if (H) {
          R = inter(V.r, H.r);
          if (!onlyV) {
            st.h = H.el; st.hLeft = H.el.scrollLeft;
            maxX = H.el.scrollWidth - H.el.clientWidth;
          }
        }
        R = stickyInsets(V.el, R);
        if (H && H.el !== V.el) R = stickyInsets(H.el, R);
        R = overlayInsets(V.el, R);
      } else if ((docX && !onlyV) || (docY && !onlyH)) {
        st.doc = true;
        st.baseX = onlyV ? scrollX : 0;
        st.baseY = onlyH ? scrollY : 0;
        maxX = docX && !onlyV ? se.scrollWidth - innerWidth : 0;
        maxY = docY && !onlyH ? se.scrollHeight - innerHeight : 0;
      } else if (!onlyV) {
        const H = best(all.filter(c => c.x), c => c.a);
        if (H) {
          st.h = H.el; st.hLeft = H.el.scrollLeft;
          R = overlayInsets(H.el, stickyInsets(H.el, H.r));
          maxX = H.el.scrollWidth - H.el.clientWidth;
        }
      }

      return {
        vw: innerWidth, vh: innerHeight, R, doc: st.doc,
        maxX: Math.max(0, Math.floor(maxX)), maxY: Math.max(0, Math.floor(maxY)),
        stepX: Math.max(1, Math.floor(R.x1 - R.x0)), stepY: Math.max(1, Math.floor(R.y1 - R.y0)),
      };
    },

    async scrollTo(x, y) {
      if (st.doc) window.scrollTo(st.baseX + x, st.baseY + y);
      else {
        if (st.h) st.h.scrollLeft = x;
        if (st.v) st.v.scrollTop = y;
      }
      await frame();
      await sleep(SETTLE_MS);
      await frame();
      if (st.doc) return { x: scrollX - st.baseX, y: scrollY - st.baseY };
      return { x: st.h ? st.h.scrollLeft : 0, y: st.v ? st.v.scrollTop : 0 };
    },

    hideFixed() {
      for (const el of document.body.querySelectorAll('*')) {
        const p = getComputedStyle(el).position;
        if (p !== 'fixed' && p !== 'sticky') continue;
        st.hidden.push([el, el.style.getPropertyValue('visibility'), el.style.getPropertyPriority('visibility')]);
        el.style.setProperty('visibility', 'hidden', 'important');
      }
    },

    restore() {
      if (!st) return;
      for (const [el, v, p] of st.hidden) el.style.setProperty('visibility', v, p);
      st.style.remove();
      if (st.h) st.h.scrollLeft = st.hLeft;
      if (st.v) st.v.scrollTop = st.vTop;
      window.scrollTo(st.winX, st.winY);
      st = null;
    },
  };
})();
