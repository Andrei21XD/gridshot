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

async function convert(blob, type) {
  if (blob.type === type) return blob;
  const bmp = await createImageBitmap(blob);
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  c.getContext('2d').drawImage(bmp, 0, 0);
  return c.convertToBlob({ type, quality: 0.92 });
}

function save(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

const fmtSize = n => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

if (!shot) {
  $('.actions').hidden = true;
  $('#stage').innerHTML = '<p class="empty">This screenshot is no longer available.<br>Captures are kept for a few hours.</p>';
} else {
  const base = shot.name.replace(/\.(png|jpg)$/, '');
  document.title = `${shot.title || base} – Gridshot`;
  $('#title').textContent = shot.title || base;

  const img = new Image();
  img.src = URL.createObjectURL(shot.blob);
  img.alt = 'Screenshot';
  await img.decode();
  $('#stage').append(img);
  $('#info').textContent = `${img.naturalWidth} × ${img.naturalHeight} px · ${fmtSize(shot.blob.size)}`;

  const toggleZoom = () => {
    const actual = $('#stage').classList.toggle('actual');
    $('#zoom').textContent = actual ? 'Fit to window' : 'Actual size';
  };
  img.addEventListener('click', toggleZoom);
  $('#zoom').addEventListener('click', toggleZoom);

  $('#png').addEventListener('click', async () => save(await convert(shot.blob, 'image/png'), `${base}.png`));
  $('#jpg').addEventListener('click', async () => save(await convert(shot.blob, 'image/jpeg'), `${base}.jpg`));
  $('#copy').addEventListener('click', async () => {
    try {
      const png = await convert(shot.blob, 'image/png');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      toast('Copied to clipboard');
    } catch {
      toast('Image is too large to copy. Download it instead.');
    }
  });
}
