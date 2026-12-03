import { getShot } from './idb.js';

const $ = s => document.querySelector(s);
const PREVIEW_ROWS = 500;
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

// ---- numbers ----
// Each column is read as Romanian/European (1.234,56) or English (1,234.56) depending on the
// values that can only be one of them. Codes stay text: leading zeros (0252), long digit runs (IDs).
const RO = /^-?(\d{1,3}(\.\d{3})+|\d+)(,\d+)?$/;
const EN = /^-?(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/;
const isCode = v => /^-?0\d/.test(v) || v.replace(/\D/g, '').length > 15 || /^-?\d{12,}$/.test(v);

function parser(fmt) {
  const re = fmt === 'ro' ? RO : fmt === 'en' ? EN : /^-?(0|[1-9]\d*)(\.\d+)?$/;
  return v => {
    if (!re.test(v) || isCode(v)) return null;
    const plain = fmt === 'ro' ? v.replace(/\./g, '').replace(',', '.') : v.replace(/,/g, '');
    const n = Number(plain);
    if (!Number.isFinite(n)) return null;
    const dec = plain.split('.')[1]?.length || 0;
    const grouped = fmt === 'ro' ? v.split(',')[0].includes('.') : fmt === 'en' && v.split('.')[0].includes(',');
    return { n, dec, grouped };
  };
}

function columnParsers(rows, headerRows) {
  const cols = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const out = [];
  for (let c = 0; c < cols; c++) {
    let ro = 0, en = 0;
    const vals = [];
    for (let i = headerRows; i < rows.length; i++) {
      const v = rows[i][c];
      if (!v) continue;
      vals.push(v);
      const a = RO.test(v), b = EN.test(v);
      if (a && !b) ro++;
      else if (b && !a) en++;
    }
    const p = parser(ro && !en ? 'ro' : en && !ro ? 'en' : 'plain');
    // A column of mostly text (document numbers, codes) keeps its odd all-digit values as text too.
    const hits = vals.filter(v => p(v)).length;
    out.push(vals.length && hits / vals.length >= 0.6 ? p : () => null);
  }
  return out;
}

const tsv = rows => rows.map(r => r.map(v => v.replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\r\n');
const csv = rows => '﻿' + rows.map(r => r.map(v => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(',')).join('\r\n');

// ---- minimal .xlsx writer (one sheet, stored zip) ----
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(b) {
  let c = ~0;
  for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
  return ~c >>> 0;
}

function zip(files) {
  const enc = new TextEncoder(), parts = [], dir = [];
  let off = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), d = enc.encode(text), crc = crc32(d);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true);
    h.setUint16(12, 0x21, true);
    h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true);
    h.setUint16(26, n.length, true);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
    c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true);
    c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    parts.push(h, n, d);
    dir.push(c, n);
    off += 30 + n.length + d.length;
  }
  const size = dir.reduce((s, p) => s + p.byteLength, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...dir, e], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

const esc = v => v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const col = n => { let s = ''; for (n++; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };

// Styles: 1 = bold header, 2 = #,##0.00, 3 = #,##0 (Excel shows them with the user's own separators).
function xlsx(rows, headerRows, parse) {
  const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const widths = [];
  const data = rows.map((r, i) => {
    const cells = r.map((v, c) => {
      widths[c] = Math.max(widths[c] || 0, Math.min(60, v.length));
      if (!v) return '';
      const ref = col(c) + (i + 1);
      if (i < headerRows) return `<c r="${ref}" s="1" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
      const num = parse[c](v);
      if (!num) return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
      const s = num.dec === 2 ? ' s="2"' : num.dec === 0 && num.grouped ? ' s="3"' : '';
      return `<c r="${ref}"${s}><v>${num.n}</v></c>`;
    }).join('');
    return `<row r="${i + 1}">${cells}</row>`;
  }).join('');
  const pane = headerRows
    ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRows}" topLeftCell="A${headerRows + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
    : '';
  const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.max(8, w + 2)}" customWidth="1"/>`).join('')}</cols>` : '';
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook ${NS} xmlns:r="${REL}"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet ${NS}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`],
    ['xl/worksheets/sheet1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet ${NS}>${pane}${cols}<sheetData>${data}</sheetData></worksheet>`],
  ]);
}

if (!shot?.rows) {
  $('.actions').hidden = true;
  $('#stage').innerHTML = '<p class="empty">This table is no longer available.<br>Exports are kept for a few hours.</p>';
} else {
  const { rows, headerRows = 0, name } = shot;
  document.title = `${shot.title || name} – Gridshot`;
  $('#title').textContent = shot.title || name;
  const cols = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const bodyRows = rows.length - headerRows;
  $('#info').textContent = `${bodyRows} row${bodyRows === 1 ? '' : 's'} × ${cols} column${cols === 1 ? '' : 's'}`;

  const parse = columnParsers(rows, headerRows);
  const table = document.createElement('table');
  const head = table.createTHead(), body = table.createTBody();
  rows.slice(0, headerRows + PREVIEW_ROWS).forEach((r, i) => {
    const tr = (i < headerRows ? head : body).insertRow();
    for (const [k, v] of r.entries()) {
      const c = document.createElement(i < headerRows ? 'th' : 'td');
      c.textContent = v;
      if (i >= headerRows && v && parse[k](v)) c.className = 'n';
      tr.append(c);
    }
  });
  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  wrap.append(table);
  $('#stage').append(wrap);
  if (bodyRows > PREVIEW_ROWS) {
    const p = document.createElement('p');
    p.className = 'more';
    p.textContent = `Showing the first ${PREVIEW_ROWS} rows. Downloads and Copy include all ${bodyRows}.`;
    $('#stage').append(p);
  }

  $('#copy').addEventListener('click', async () => {
    await navigator.clipboard.writeText(tsv(rows));
    toast('Copied. Paste it into Excel or Google Sheets.');
  });
  $('#csv').addEventListener('click', () => save(new Blob([csv(rows)], { type: 'text/csv' }), `${name}.csv`));
  $('#xlsx').addEventListener('click', () => save(xlsx(rows, headerRows, parse), `${name}.xlsx`));
}
