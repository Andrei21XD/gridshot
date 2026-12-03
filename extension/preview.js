import { getShot } from './idb.js';

const $ = s => document.querySelector(s);
const shot = await getShot(location.hash.slice(1)).catch(() => null);

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.remove('on'), 2200);
}

function save(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

const fmtSize = n => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// ---- annotations (stored in image pixels) ----
function pixelate(ctx, src, s) {
  const x = Math.max(0, Math.round(s.x)), y = Math.max(0, Math.round(s.y));
  const w = Math.round(s.w), h = Math.round(s.h);
  if (w < 1 || h < 1) return;
  const tw = Math.max(1, Math.ceil(w / s.blk)), th = Math.max(1, Math.ceil(h / s.blk));
  const tmp = new OffscreenCanvas(tw, th);
  const tctx = tmp.getContext('2d');
  tctx.imageSmoothingQuality = 'high';
  tctx.drawImage(src, x, y, w, h, 0, 0, tw, th);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tmp, 0, 0, tw, th, x, y, w, h);
  ctx.restore();
}

function draw(ctx, src, s) {
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = s.c;
  ctx.lineWidth = s.lw;
  ctx.lineCap = ctx.lineJoin = 'round';
  if (s.t === 'blur') pixelate(ctx, src, s);
  else if (s.t === 'rect') ctx.strokeRect(s.x, s.y, s.w, s.h);
  else if (s.t === 'arrow') {
    const a = Math.atan2(s.y2 - s.y1, s.x2 - s.x1), L = s.lw * 4.5;
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2 - Math.cos(a) * L * 0.6, s.y2 - Math.sin(a) * L * 0.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(s.x2, s.y2);
    ctx.lineTo(s.x2 - L * Math.cos(a - 0.45), s.y2 - L * Math.sin(a - 0.45));
    ctx.lineTo(s.x2 - L * Math.cos(a + 0.45), s.y2 - L * Math.sin(a + 0.45));
    ctx.closePath();
    ctx.fill();
  } else if (s.t === 'text') {
    ctx.font = `600 ${s.size}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    ctx.textBaseline = 'top';
    ctx.lineWidth = s.size / 5;
    ctx.strokeStyle = 'rgba(0,0,0,.55)';
    s.text.split('\n').forEach((line, i) => {
      ctx.strokeText(line, s.x, s.y + i * s.size * 1.2);
      ctx.fillText(line, s.x, s.y + i * s.size * 1.2);
    });
  }
  ctx.restore();
}

const norm = s => (s.t === 'rect' || s.t === 'blur') && (s.w < 0 || s.h < 0)
  ? { ...s, x: Math.min(s.x, s.x + s.w), y: Math.min(s.y, s.y + s.h), w: Math.abs(s.w), h: Math.abs(s.h) }
  : s;

if (!shot?.blob) {
  $('.actions').hidden = true;
  $('#tools').hidden = true;
  $('#stage').innerHTML = '<p class="empty">This screenshot is no longer available.<br>Captures are kept for a few hours.</p>';
} else {
  const base = shot.name.replace(/\.(png|jpg)$/, '');
  document.title = `${shot.title || base} – Gridshot`;
  $('#title').textContent = shot.title || base;

  const img = new Image();
  img.src = URL.createObjectURL(shot.blob);
  img.alt = 'Screenshot';
  await img.decode();
  const frame = document.createElement('div');
  frame.className = 'frame';
  const ink = document.createElement('canvas');
  ink.id = 'ink';
  frame.append(img, ink);
  $('#stage').append(frame);
  $('#info').textContent = `${img.naturalWidth} × ${img.naturalHeight} px · ${fmtSize(shot.blob.size)}`;

  const shapes = [];
  let tool = 'none', color = '#ff4f1f', live = null;
  const scale = () => img.clientWidth / img.naturalWidth;
  // Annotation sizes follow the UI size, so they look the same on a laptop and on a 5K screen.
  const ui = () => parseFloat(getComputedStyle(document.body).fontSize);

  function render() {
    const dpr = devicePixelRatio || 1;
    const w = Math.round(img.clientWidth * dpr), h = Math.round(img.clientHeight * dpr);
    if (ink.width !== w || ink.height !== h) { ink.width = w; ink.height = h; }
    const ctx = ink.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.setTransform(dpr * scale(), 0, 0, dpr * scale(), 0, 0);
    for (const s of shapes) draw(ctx, img, s);
    if (live) draw(ctx, img, norm(live));
    $('#undo').disabled = $('#clear').disabled = !shapes.length;
  }
  new ResizeObserver(render).observe(img);

  const HINTS = {
    none: 'Click the image to zoom',
    arrow: 'Drag to draw an arrow',
    rect: 'Drag to draw a box',
    text: 'Click where the text should go',
    blur: 'Drag over anything you want to hide',
  };
  function setTool(t) {
    tool = t;
    for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === t));
    frame.classList.toggle('drawing', t !== 'none');
    $('#hint').textContent = HINTS[t];
    $('#hint').hidden = t === 'none';
  }
  function setColor(c) {
    color = c;
    for (const b of document.querySelectorAll('[data-color]')) b.setAttribute('aria-pressed', String(b.dataset.color === c));
  }
  for (const b of document.querySelectorAll('[data-tool]')) b.addEventListener('click', () => setTool(b.dataset.tool));
  for (const b of document.querySelectorAll('[data-color]')) b.addEventListener('click', () => setColor(b.dataset.color));
  setTool('none');
  setColor(color);

  const undo = () => { shapes.pop(); render(); };
  $('#undo').addEventListener('click', undo);
  $('#clear').addEventListener('click', () => { shapes.length = 0; render(); });

  const at = e => {
    const r = ink.getBoundingClientRect(), k = scale();
    return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k };
  };

  function placeText(p) {
    const k = scale();
    const input = document.createElement('textarea');
    input.className = 'note-input';
    input.rows = 1;
    const size = ui() * 1.2;
    input.style.cssText = `left:${p.x * k}px;top:${p.y * k}px;color:${color};font-size:${size}px`;
    frame.append(input);
    input.focus({ preventScroll: true });
    let done = false;
    const commit = keep => {
      if (done) return;
      done = true;
      const text = input.value.trim();
      input.remove();
      if (keep && text) {
        shapes.push({ t: 'text', x: p.x, y: p.y, text, c: color, size: size / k });
        render();
      }
    };
    input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = input.scrollHeight + 'px'; });
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commit(true); }
      if (e.key === 'Escape') commit(false);
    });
    input.addEventListener('blur', () => commit(true));
  }

  ink.addEventListener('pointerdown', e => {
    if (tool === 'none' || e.button !== 0) return;
    const p = at(e), k = scale();
    if (tool === 'text') { e.preventDefault(); placeText(p); return; }
    ink.setPointerCapture(e.pointerId);
    const lw = Math.max(3, ui() / 5) / k;
    live = tool === 'arrow'
      ? { t: 'arrow', x1: p.x, y1: p.y, x2: p.x, y2: p.y, c: color, lw }
      : { t: tool, x: p.x, y: p.y, w: 0, h: 0, c: color, lw, blk: Math.max(10, Math.round(14 / k)) };
  });
  ink.addEventListener('pointermove', e => {
    if (!live) return;
    const p = at(e);
    if (live.t === 'arrow') { live.x2 = p.x; live.y2 = p.y; }
    else { live.w = p.x - live.x; live.h = p.y - live.y; }
    render();
  });
  ink.addEventListener('pointerup', () => {
    if (!live) return;
    const s = norm(live), k = scale();
    const big = s.t === 'arrow' ? Math.hypot(s.x2 - s.x1, s.y2 - s.y1) * k > 6 : s.w * k > 4 && s.h * k > 4;
    if (big) shapes.push(s);
    live = null;
    render();
  });

  // Zoom: 100% = one image pixel per screen pixel. 'fit' = shrink to the window.
  const STEPS = [0.1, 0.25, 0.33, 0.5, 0.67, 0.8, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
  let zoom = 'fit';
  const current = () => img.clientWidth * devicePixelRatio / img.naturalWidth;

  // Keeps the image point under (cx, cy) in place while the size changes.
  function setZoom(z, cx = innerWidth / 2, cy = innerHeight / 2) {
    const r0 = img.getBoundingClientRect();
    const fx = (cx - r0.left) / r0.width, fy = (cy - r0.top) / r0.height;
    zoom = z;
    const stage = $('#stage');
    if (z === 'fit') {
      stage.classList.remove('actual');
      img.style.width = '';
    } else {
      stage.classList.add('actual');
      img.style.width = `${(img.naturalWidth * z) / devicePixelRatio}px`;
    }
    const r1 = img.getBoundingClientRect();
    stage.scrollBy(r1.left + fx * r1.width - cx, r1.top + fy * r1.height - cy);
    stage.classList.toggle('zoomed', z !== 'fit' && current() > fitScale() + 0.01);
    stage.classList.toggle('pannable', stage.scrollWidth > stage.clientWidth + 1 || stage.scrollHeight > stage.clientHeight + 1);
    $('#zoom').textContent = z === 'fit' ? `Fit · ${Math.round(current() * 100)}%` : `${Math.round(z * 100)}%`;
  }
  const fitScale = () => {
    const stage = $('#stage'), cs = getComputedStyle(stage);
    const avail = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    return Math.min(1, avail / img.naturalWidth) * devicePixelRatio;
  };
  const step = (dir, cx, cy) => {
    const z = current();
    const next = dir > 0 ? STEPS.find(s => s > z + 0.001) : [...STEPS].reverse().find(s => s < z - 0.001);
    if (!next) return;
    setZoom(dir < 0 && next <= fitScale() ? 'fit' : next, cx, cy);
  };
  const toggle = (cx, cy) => {
    if (zoom !== 'fit') setZoom('fit', cx, cy);
    else setZoom(current() >= 0.9 ? 2 : 1, cx, cy);
  };

  // View tool: drag pans the stage, a click without movement toggles the zoom.
  img.draggable = false;
  let pan = null;
  img.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const stage = $('#stage');
    pan = { x: e.clientX, y: e.clientY, sl: stage.scrollLeft, st: stage.scrollTop, moved: false };
    img.setPointerCapture(e.pointerId);
  });
  img.addEventListener('pointermove', e => {
    if (!pan) return;
    const dx = e.clientX - pan.x, dy = e.clientY - pan.y;
    if (!pan.moved && Math.hypot(dx, dy) < 4) return;
    pan.moved = true;
    frame.classList.add('panning');
    const stage = $('#stage');
    stage.scrollLeft = pan.sl - dx;
    stage.scrollTop = pan.st - dy;
  });
  const endPan = e => {
    if (!pan) return;
    const click = !pan.moved && e.type === 'pointerup';
    pan = null;
    frame.classList.remove('panning');
    if (click) toggle(e.clientX, e.clientY);
  };
  img.addEventListener('pointerup', endPan);
  img.addEventListener('pointercancel', endPan);
  $('#zoom').addEventListener('click', () => toggle());
  $('#zoomIn').addEventListener('click', () => step(1));
  $('#zoomOut').addEventListener('click', () => step(-1));
  addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    step(e.deltaY < 0 ? 1 : -1, e.clientX, e.clientY);
  }, { passive: false });
  addEventListener('resize', () => { if (zoom === 'fit') setZoom('fit'); });
  setZoom('fit');

  addEventListener('keydown', e => {
    if (e.target.closest?.('textarea, input')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '+' || e.key === '=') { step(1); return; }
    if (e.key === '-') { step(-1); return; }
    if (e.key === '0') { setZoom('fit'); return; }
    if (e.key === '?') { open('help.html#preview', '_blank'); return; }
    const t = { v: 'none', a: 'arrow', r: 'rect', t: 'text', b: 'blur', Escape: 'none' }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (t) setTool(t);
  });

  // The original blob when nothing was drawn, otherwise a full-resolution flattened copy.
  async function output(type) {
    if (!shapes.length && shot.blob.type === type) return shot.blob;
    const bmp = await createImageBitmap(shot.blob);
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const ctx = c.getContext('2d');
    ctx.drawImage(bmp, 0, 0);
    for (const s of shapes) draw(ctx, bmp, s);
    bmp.close();
    return c.convertToBlob({ type, quality: 0.92 });
  }

  $('#png').addEventListener('click', async () => save(await output('image/png'), `${base}.png`));
  $('#jpg').addEventListener('click', async () => save(await output('image/jpeg'), `${base}.jpg`));
  $('#copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': output('image/png') })]);
      toast('Copied to clipboard');
    } catch {
      toast('Image is too large to copy. Download it instead.');
    }
  });
}
