const MAX_DIM = 32000;
const MAX_AREA = 250e6;

export function steps(max, step) {
  const out = [0];
  while (out[out.length - 1] < max) out.push(Math.min(out[out.length - 1] + step, max));
  return out;
}

const scratch = new OffscreenCanvas(1, 1);
const sctx = scratch.getContext('2d', { willReadFrequently: true });

function pixels(b, x, y, w, h) {
  scratch.width = w;
  scratch.height = h;
  sctx.drawImage(b, x, y, w, h, 0, 0, w, h);
  return new Uint32Array(sctx.getImageData(0, 0, w, h).data.buffer);
}

// Marks in acc the rows (of the w x h strip) that differ between a and b.
function diffRows(a, b, x, y, w, h, acc) {
  if (w <= 0 || h <= 0) return;
  const pa = pixels(a, x, y, w, h), pb = pixels(b, x, y, w, h);
  for (let r = 0; r < h; r++) {
    if (acc[r]) continue;
    for (let o = r * w, e = o + w; o < e; o++) if (pa[o] !== pb[o]) { acc[r] = 1; break; }
  }
}

function diffCols(a, b, x, y, w, h, acc) {
  if (w <= 0 || h <= 0) return;
  const pa = pixels(a, x, y, w, h), pb = pixels(b, x, y, w, h);
  const n = w * h;
  for (let c = 0; c < w; c++) {
    if (acc[c]) continue;
    for (let o = c; o < n; o += w) if (pa[o] !== pb[o]) { acc[c] = 1; break; }
  }
}

// Line with the fewest distinct colors (background, not text) - used to fill the expanded gaps.
function quietLine(b, x, y, w, h, vertical) {
  if (w <= 0 || h <= 0) return vertical ? x : y;
  const p = pixels(b, x, y, w, h);
  const n = vertical ? w : h, len = vertical ? h : w;
  let bestK = n - 1, bestC = Infinity;
  for (let k = n - 1; k >= 0; k--) {
    const seen = new Set();
    for (let t = 0; t < len; t++) seen.add(p[vertical ? t * w + k : k * w + t]);
    if (seen.size < bestC) { bestC = seen.size; bestK = k; }
    if (bestC === 1) break;
  }
  return (vertical ? x : y) + bestK;
}

function runs(acc, val, fn) {
  let s = -1;
  for (let k = 0; k <= acc.length; k++) {
    const on = k < acc.length && acc[k] === val;
    if (on && s < 0) s = k;
    if (!on && s >= 0) { fn(s, k - s); s = -1; }
  }
}

// The scrolled region R is expanded by the scroll extent (eW, eH). Page areas around R are
// placed from the matching edge tile; rows/columns there that change while scrolling
// (grid header, pinned columns) are tiled along with R, static ones are drawn once and stretched.
export class Compositor {
  constructor(first, info, lastI, lastJ) {
    const s = first.width / info.vw;
    const W = first.width, H = first.height;
    const cl = (v, max) => Math.min(max, Math.max(0, Math.round(v * s)));
    Object.assign(this, {
      s, W, H, lastI, lastJ,
      x0: cl(info.R.x0, W), y0: cl(info.R.y0, H), x1: cl(info.R.x1, W), y1: cl(info.R.y1, H),
      eW: Math.round(info.maxX * s), eH: Math.round(info.maxY * s),
    });
    const outW = W + this.eW, outH = H + this.eH;
    const k = Math.min(1, MAX_DIM / outW, MAX_DIM / outH, Math.sqrt(MAX_AREA / (outW * outH)));
    this.k = k;
    this.canvas = new OffscreenCanvas(Math.ceil(outW * k), Math.ceil(outH * k));
    this.ctx = this.canvas.getContext('2d');
    this.ctx.setTransform(k, 0, 0, k, 0, 0);
    this.mTop = new Uint8Array(this.y0);
    this.mBottom = new Uint8Array(H - this.y1);
    this.mLeft = new Uint8Array(this.x0);
    this.mRight = new Uint8Array(W - this.x1);
    this.kept = new Set();
  }

  add(b, i, j, sxCss, syCss) {
    const { x0, y0, x1, y1, W, H, eW, eH } = this;
    const ox = Math.round(sxCss * this.s), oy = Math.round(syCss * this.s);
    const mw = x1 - x0, mh = y1 - y0;
    const L = i === this.lastI, B = j === this.lastJ;
    const d = (sx, sy, sw, sh, dx, dy) => {
      if (sw > 0 && sh > 0) this.ctx.drawImage(b, sx, sy, sw, sh, dx, dy, sw, sh);
    };

    d(x0, y0, mw, mh, x0 + ox, y0 + oy);

    if (j === 0) {
      if (i === 0) {
        this.t00 = b; this.kept.add(b);
        d(0, 0, x0, y0, 0, 0);
        d(x0, 0, mw, y0, x0, 0);
        d(0, y0, x0, mh, 0, y0);
      } else {
        diffRows(this.t00, b, x0, 0, mw, y0, this.mTop);
        runs(this.mTop, 1, (r, n) => d(x0, r, mw, n, x0 + ox, r));
      }
      if (L) {
        this.tL0 = b; this.kept.add(b);
        d(x1, 0, W - x1, y0, x1 + eW, 0);
        d(x1, y0, W - x1, mh, x1 + eW, y0);
      }
    } else {
      if (i === 0) {
        diffCols(this.t00, b, 0, y0, x0, mh, this.mLeft);
        runs(this.mLeft, 1, (c, n) => d(c, y0, n, mh, c, y0 + oy));
      }
      if (L) {
        diffCols(this.tL0, b, x1, y0, W - x1, mh, this.mRight);
        runs(this.mRight, 1, (c, n) => d(x1 + c, y0, n, mh, x1 + c + eW, y0 + oy));
      }
    }

    if (B) {
      if (i === 0) {
        this.t0L = b; this.kept.add(b);
        d(0, y1, x0, H - y1, 0, y1 + eH);
        d(x0, y1, mw, H - y1, x0, y1 + eH);
      } else {
        diffRows(this.t0L, b, x0, y1, mw, H - y1, this.mBottom);
        runs(this.mBottom, 1, (r, n) => d(x0, y1 + r, mw, n, x0 + ox, y1 + r + eH));
      }
      if (L) d(x1, y1, W - x1, H - y1, x1 + eW, y1 + eH);
    }

    if (!this.kept.has(b)) b.close();
  }

  // crop: optional rectangle in CSS pixels of the stitched output.
  finish(type = 'image/png', crop = null) {
    const { ctx, x0, y0, x1, y1, W, H, eW, eH } = this;
    const mw = x1 - x0, mh = y1 - y0;
    const st = (b, sx, sy, sw, sh, dx, dy, dw, dh) => {
      if (b && sw > 0 && sh > 0 && dw > 0 && dh > 0) ctx.drawImage(b, sx, sy, sw, sh, dx, dy, dw, dh);
    };
    if (eW > 0 && mw > 0) {
      const ct = quietLine(this.t00, x0, 0, mw, y0, true);
      const cb = quietLine(this.t0L, x0, y1, mw, H - y1, true);
      runs(this.mTop, 0, (r, n) => st(this.t00, ct, r, 1, n, x1, r, eW, n));
      runs(this.mBottom, 0, (r, n) => st(this.t0L, cb, y1 + r, 1, n, x1, y1 + r + eH, eW, n));
    }
    if (eH > 0 && mh > 0) {
      const rl = quietLine(this.t00, 0, y0, x0, mh, false);
      const rr = quietLine(this.tL0, x1, y0, W - x1, mh, false);
      runs(this.mLeft, 0, (c, n) => st(this.t00, c, rl, n, 1, c, y1, n, eH));
      runs(this.mRight, 0, (c, n) => st(this.tL0, x1 + c, rr, n, 1, x1 + c + eW, y1, n, eH));
    }
    for (const b of this.kept) b.close();
    let out = this.canvas;
    if (crop) {
      const f = this.s * this.k;
      const x = Math.max(0, Math.round(crop.x0 * f)), y = Math.max(0, Math.round(crop.y0 * f));
      const w = Math.min(out.width, Math.round(crop.x1 * f)) - x, h = Math.min(out.height, Math.round(crop.y1 * f)) - y;
      if (w > 0 && h > 0 && (w < out.width || h < out.height)) {
        const c = new OffscreenCanvas(w, h);
        c.getContext('2d').drawImage(out, x, y, w, h, 0, 0, w, h);
        out = c;
      }
    }
    return out.convertToBlob({ type, quality: 0.92 });
  }
}
