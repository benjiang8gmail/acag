// Reading and writing files without any library: CSV and other delimited text,
// Excel workbooks (.xlsx), Word documents (.docx) and JSON lists. An .xlsx or
// .docx file is a ZIP of XML parts, unpacked with the browser's own
// DecompressionStream. Nothing is sent anywhere.
//
// The Excel and ZIP code is adapted from the Audit Sampling Studio.

// ---------------------------------------------------------- delimited text

/** Parse delimited text into rows of strings. Picks , ; tab or | by itself. */
AT.parseCSV = (text, delimiter = null) => {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const sep = /^sep=(.)\r?\n/.exec(text);
  if (sep) { delimiter = sep[1]; text = text.slice(sep[0].length); }
  const delim = delimiter ?? AT.guessDelimiter(text), rows = [], n = text.length;
  let row = [], i = 0;
  while (i < n) {
    if (text[i] === '"') {
      // A quoted field: "" inside it is one quote mark.
      let value = '', from = i + 1;
      for (;;) {
        const q = text.indexOf('"', from);
        if (q < 0) { value += text.slice(from); i = n; break; }
        value += text.slice(from, q);
        if (text[q + 1] === '"') { value += '"'; from = q + 2; } else { i = q + 1; break; }
      }
      while (i < n && text[i] !== delim && text[i] !== '\n' && text[i] !== '\r') value += text[i++];
      row.push(value);
    } else {
      let j = i;
      while (j < n && text[j] !== delim && text[j] !== '\n' && text[j] !== '\r') j++;
      row.push(text.slice(i, j));
      i = j;
    }
    if (i >= n) break;
    if (text[i] === delim) { i++; if (i >= n) row.push(''); continue; }
    if (text[i] === '\r' && text[i + 1] === '\n') i++;
    i++;
    rows.push(row); row = [];
  }
  if (row.length) rows.push(row);
  return { rows, delimiter: delim };
};

/** The delimiter that splits the first lines most evenly. */
AT.guessDelimiter = (text) => {
  const lines = text.slice(0, 200000).split(/\r?\n/).filter((l) => l.trim()).slice(0, 30);
  let best = ',', bestScore = 0;
  for (const d of [',', ';', '\t', '|']) {
    const counts = lines.map((l) => { let c = 0, q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === d && !q) c++; } return c; });
    const usual = AT.median(counts) || 0;
    if (!usual) continue;
    const score = counts.filter((c) => c === usual).length / counts.length * 10 + Math.min(usual, 30) / 30;
    if (score > bestScore) { bestScore = score; best = d; }
  }
  return best;
};

/**
 * Write rows as CSV. Text that a spreadsheet would run as a formula (starting
 * with = + - @ or a tab) gets a leading apostrophe, so a client's file can't
 * run anything when an auditor opens the export.
 */
AT.toCSV = (rows) => rows.map((r) => r.map((v) => {
  if (v == null) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && !/^[-+]?[\d,]+(?:\.\d+)?%?$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}).join(',')).join('\r\n') + '\r\n';

// --------------------------------------------------------------------- ZIP

const utf8 = new TextEncoder(), fromUtf8 = new TextDecoder();
let CRC = null;
AT.crc32 = (bytes) => {
  if (!CRC) CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

const DAMAGED = 'This file is damaged. Open it in Office, save a new copy and try again.', TOO_BIG = 'This file is too large for the app to unpack. Save the sheet as CSV and choose that instead.';

/** The parts of a ZIP file: Map of name to { method, data }. */
AT.unzip = (input) => { try { return partsOf(input); } catch (e) { throw e instanceof RangeError ? new Error(DAMAGED) : e; } };
const partsOf = (input) => {
  const u8 = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (u8[0] === 0xd0 && u8[1] === 0xcf) throw new Error('This is an older Office file (.xls or .doc) or a password-protected one. Open it in Office, save an unprotected .xlsx or .docx copy, and choose that.');
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let end = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('This isn’t an Excel or Word file the app can read. Try saving it again as .xlsx, .docx or .csv.');
  const count = view.getUint16(end + 10, true), parts = new Map();
  let p = view.getUint32(end + 16, true);
  if (count === 0xffff || p === 0xffffffff) throw new Error(TOO_BIG);
  for (let k = 0; k < count; k++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error(DAMAGED);
    const flags = view.getUint16(p + 8, true), nameLen = view.getUint16(p + 28, true);
    const local = view.getUint32(p + 42, true), name = fromUtf8.decode(u8.subarray(p + 46, p + 46 + nameLen));
    if (view.getUint32(local, true) !== 0x04034b50) throw new Error(DAMAGED);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    parts.set(name.replace(/^\//, ''), { method: view.getUint16(p + 10, true), locked: (flags & 1) === 1, data: u8.subarray(start, start + view.getUint32(p + 20, true)) });
    p += 46 + nameLen + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }
  return parts;
};

const throughStream = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** Unpack one part, stopping if it grows past what the app can hold. A small file can be built to unpack to many gigabytes. */
AT.MAX_PART = 400e6;
const unpack = async (bytes) => {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), chunks = [];
  let size = 0;
  for (;;) {
    let step;
    try { step = await reader.read(); } catch { throw new Error(DAMAGED); }
    if (step.done) break;
    size += step.value.length;
    if (size > AT.MAX_PART) { reader.cancel().catch(() => {}); throw new Error(TOO_BIG); }
    chunks.push(step.value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
};

const partText = async (part) => {
  if (part.locked) throw new Error('This file is password-protected. Save an unprotected copy and try again.');
  if (part.method !== 0 && part.method !== 8) throw new Error('This file is compressed in a way the app can’t read. Save a new copy from Office and try again.');
  return fromUtf8.decode(part.method === 0 ? part.data : await unpack(part.data));
};

/** Build a ZIP file from [{ name, data }]. */
AT.zip = async (files) => {
  const now = new Date(), time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = (Math.max(0, now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = utf8.encode(f.name), raw = typeof f.data === 'string' ? utf8.encode(f.data) : f.data, crc = AT.crc32(raw);
    let body = raw, method = 0;
    if (typeof CompressionStream !== 'undefined' && raw.length > 100) {
      const packed = await throughStream(raw, new CompressionStream('deflate-raw'));
      if (packed.length < raw.length) { body = packed; method = 8; }
    }
    const header = (size, sig) => { const b = new Uint8Array(size + name.length), v = new DataView(b.buffer); v.setUint32(0, sig, true); b.set(name, size); return [b, v]; };
    const [local, lv] = header(30, 0x04034b50);
    [20, 0x0800, method, time, date].forEach((x, i) => lv.setUint16(4 + i * 2, x, true));
    lv.setUint32(14, crc, true); lv.setUint32(18, body.length, true); lv.setUint32(22, raw.length, true); lv.setUint16(26, name.length, true);
    const [cd, cv] = header(46, 0x02014b50);
    [20, 20, 0x0800, method, time, date].forEach((x, i) => cv.setUint16(4 + i * 2, x, true));
    cv.setUint32(16, crc, true); cv.setUint32(20, body.length, true); cv.setUint32(24, raw.length, true); cv.setUint16(28, name.length, true); cv.setUint32(42, offset, true);
    parts.push(local, body); central.push(cd);
    offset += local.length + body.length;
  }
  const size = central.reduce((a, c) => a + c.length, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, size, true); ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + size + 22);
  let at = 0;
  for (const b of [...parts, ...central, end]) { out.set(b, at); at += b.length; }
  return out;
};

// ------------------------------------------------------------- reading XML

const unescapeXml = (s) => (s.includes('&') ? s.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (all, e) => {
  if (e[0] === '#') { const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ''; }
  return { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[e.toLowerCase()];
}) : s);
const attr = (tag, name) => { const m = new RegExp(`(?:^|\\s)(?:\\w+:)?${name}="([^"]*)"`).exec(tag); return m ? unescapeXml(m[1]) : null; };
/** Some systems write <x:row> instead of <row>. Drop the prefix of the main namespace. */
const plainTags = (xml, root) => { const m = new RegExp(`<(\\w+):${root}\\b`).exec(xml.slice(0, 3000)); return m ? xml.replace(new RegExp(`<(/?)${m[1]}:`, 'g'), '<$1') : xml; };

// ------------------------------------------------------------------- Excel

const DATE_FORMATS = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 36, 50, 51, 52, 53, 54, 55, 56, 57, 58]);
const isDateFormat = (code) => {
  if (!code) return false;
  const bare = code.replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/_./g, '').replace(/\[[^\]]*\]/g, '');
  return /[dy]/i.test(bare) || (/m/i.test(bare) && /h/i.test(bare));
};
const isPercentFormat = (code) => Boolean(code) && code.replace(/"[^"]*"/g, '').replace(/\\./g, '').includes('%');
/** The most rows and columns an Excel sheet can have. */
const MAX_ROWS = 1048576, MAX_COLUMNS = 16384;
const runsText = (xml) => { let out = ''; for (const m of xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)) out += m[1] ? unescapeXml(m[1]) : ''; return out; };
const columnIndex = (ref) => { let c = 0; for (let i = 0; i < ref.length; i++) { const k = ref.charCodeAt(i); if (k < 65 || k > 90) break; c = c * 26 + k - 64; } return c - 1; };
AT.columnName = (i) => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };

/** Open a workbook: its sheets, and a function that reads one sheet's rows. */
AT.openWorkbook = async (bytes) => {
  const parts = AT.unzip(bytes), book = parts.get('xl/workbook.xml');
  if (!book) throw new Error(parts.has('word/document.xml') ? 'This is a Word document. This step needs a spreadsheet or CSV file.' : 'This file has no Excel workbook in it. Save it as .xlsx or .csv and try again.');
  const wb = plainTags(await partText(book), 'workbook'), rels = {};
  const relPart = parts.get('xl/_rels/workbook.xml.rels');
  if (relPart) for (const m of (await partText(relPart)).matchAll(/<(?:\w+:)?Relationship\b([^>]*?)\/?>/g)) {
    const id = attr(m[1], 'Id'), target = attr(m[1], 'Target');
    if (id && target) rels[id] = target.startsWith('/') ? target.slice(1) : `xl/${target}`.replace(/[^/]+\/\.\.\//g, '');
  }
  const sheets = [];
  for (const m of wb.matchAll(/<sheet\b([^>]*?)\/?>/g)) sheets.push({ name: attr(m[1], 'name') || `Sheet${sheets.length + 1}`, path: rels[(/\w+:id="([^"]*)"/.exec(m[1]) || [])[1]] || `xl/worksheets/sheet${sheets.length + 1}.xml`, hidden: /state="(?:hidden|veryHidden)"/.test(m[1]) });
  const date1904 = /<workbookPr\b[^>]*\bdate1904="(?:1|true)"/.test(wb);
  let strings = [];
  const ss = parts.get('xl/sharedStrings.xml');
  if (ss) strings = Array.from(plainTags(await partText(ss), 'sst').matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g), (m) => (m[1] ? runsText(m[1]) : ''));
  const dateStyles = new Set(), percentStyles = new Set(), st = parts.get('xl/styles.xml');
  if (st) {
    const xml = plainTags(await partText(st), 'styleSheet'), custom = {};
    for (const m of xml.matchAll(/<numFmt\b([^>]*?)\/?>/g)) custom[attr(m[1], 'numFmtId')] = attr(m[1], 'formatCode');
    const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml);
    let i = 0;
    if (xfs) for (const m of xfs[1].matchAll(/<xf\b([^>]*?)(?:\/>|>)/g)) { const id = Number(attr(m[1], 'numFmtId') || 0); if (custom[id] ? isDateFormat(custom[id]) : DATE_FORMATS.has(id)) dateStyles.add(String(i)); else if (custom[id] ? isPercentFormat(custom[id]) : id === 9 || id === 10) percentStyles.add(String(i)); i++; }
  }

  const readSheet = async (index = 0) => {
    const sheet = sheets[index], part = sheet && parts.get(sheet.path);
    if (!part) throw new Error('That sheet is missing from the file. Save a new copy from Excel and try again.');
    const xml = plainTags(await partText(part), 'worksheet'), rows = [], notes = [], none = [];
    let hiddenRows = 0, uncalculated = 0, errors = 0, next = 0;
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    for (const rm of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const r = /(?:^|\s)r="(\d+)"/.exec(rm[1]), at = r ? Number(r[1]) - 1 : next;
      if (!(at < MAX_ROWS)) throw new Error(DAMAGED);
      next = at + 1;
      const row = [];
      if (rm[2]) {
        if (/\bhidden="(?:1|true)"/.test(rm[1])) hiddenRows++;
        let col = 0;
        for (const cm of rm[2].matchAll(cellRe)) {
          const ref = /(?:^|\s)r="([A-Z]+)/.exec(cm[1]), type = (/(?:^|\s)t="(\w+)"/.exec(cm[1]) || [])[1] || 'n', inner = cm[2] || '';
          if (ref) col = columnIndex(ref[1]);
          if (col >= MAX_COLUMNS) throw new Error(DAMAGED);
          const v = (/<v\b[^>]*>([\s\S]*?)<\/v>/.exec(inner) || [])[1];
          let value = '';
          if (type === 'inlineStr') value = runsText(inner);
          else if (v == null || v === '') { if (/<f\b/.test(inner) && type !== 'str') uncalculated++; }
          else if (type === 's') value = strings[Number(v)] ?? '';
          else if (type === 'str') value = unescapeXml(v);
          else if (type === 'e') { value = unescapeXml(v); errors++; }
          else if (type === 'b') value = v === '1' ? 'TRUE' : 'FALSE';
          else if (type === 'd') value = unescapeXml(v);
          else {
            const num = Number(v), s = (/(?:^|\s)s="(\d+)"/.exec(cm[1]) || [])[1];
            // 150% is stored as 1.5. Keep the sign, so it can't be taken for 1.5%.
            value = !Number.isFinite(num) ? unescapeXml(v) : s == null ? num : dateStyles.has(s) ? AT.fromSerial(num, date1904) || num : percentStyles.has(s) ? `${AT.round(num * 100, 8)}%` : num;
          }
          while (row.length < col) row.push('');
          row[col++] = value;
        }
      }
      while (rows.length < at) rows.push(none);
      rows[at] = row;
    }
    // A sheet can hold one stray cell far below its data, so blank rows share one list.
    while (rows.length && rows[rows.length - 1].every((c) => c === '')) rows.pop();
    const width = rows.reduce((a, r) => Math.max(a, r.length), 0);
    for (const r of [none, ...rows]) while (r.length < width) r.push('');
    if (hiddenRows) notes.push(`${AT.plural(hiddenRows, 'hidden row')} in this sheet ${hiddenRows === 1 ? 'is' : 'are'} included.`);
    if (uncalculated) notes.push(`${AT.plural(uncalculated, 'formula cell')} ${uncalculated === 1 ? 'has' : 'have'} no saved result, so the app reads ${uncalculated === 1 ? 'it' : 'them'} as blank. Open the file in Excel, save it and choose it again.`);
    if (errors) notes.push(`${AT.plural(errors, 'cell')} ${errors === 1 ? 'holds' : 'hold'} an Excel error such as #REF! or #N/A.`);
    return { rows, notes };
  };
  return { sheets, readSheet };
};

// ---------------------------------------------------- writing an Excel file

const STYLES = ['text', 'head', 'money', 'money2', 'pct', 'count', 'number', 'wrap', 'date', 'bold', 'title', 'boldmoney', 'headnum'];
const escapeXml = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cellXml = (ref, cell) => {
  const { v, s } = cell != null && typeof cell === 'object' ? cell : { v: cell };
  const style = ` s="${Math.max(0, STYLES.indexOf(s ?? (typeof v === 'number' ? 'count' : 'wrap')))}"`;
  if (v == null || v === '') return s ? `<c r="${ref}"${style}/>` : '';
  if (typeof v === 'number') return Number.isFinite(v) ? `<c r="${ref}"${style}><v>${v}</v></c>` : '';
  if (s === 'date' && /^\d{4}-\d{2}-\d{2}/.test(v)) return `<c r="${ref}"${style}><v>${AT.dayNo(v) + 25569}</v></c>`;
  return `<c r="${ref}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(v).slice(0, 32000))}</t></is></c>`;
};
const xmlHead = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PKG = 'http://schemas.openxmlformats.org/package/2006';
const sheetXml = ({ rows, widths = [], header = 0 }) => {
  const width = rows.reduce((a, r) => Math.max(a, r.length), 0), last = `${AT.columnName(Math.max(0, width - 1))}${rows.length}`;
  return `${xmlHead}<worksheet xmlns="${MAIN}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0" showGridLines="${header ? 1 : 0}">${header ? `<pane ySplit="${header}" topLeftCell="A${header + 1}" activePane="bottomLeft" state="frozen"/>` : ''}</sheetView></sheetViews>`
    + (widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '')
    + `<sheetData>${rows.map((row, r) => `<row r="${r + 1}">${row.map((c, i) => cellXml(`${AT.columnName(i)}${r + 1}`, c)).join('')}</row>`).join('')}</sheetData>`
    + (header && rows.length > header ? `<autoFilter ref="A${header}:${last}"/>` : '')
    + '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
};
const STYLES_XML = `${xmlHead}<styleSheet xmlns="${MAIN}"><numFmts count="5"><numFmt numFmtId="164" formatCode="#,##0;[Red]\\-#,##0"/><numFmt numFmtId="165" formatCode="#,##0.00;[Red]\\-#,##0.00"/><numFmt numFmtId="166" formatCode="0.0%"/><numFmt numFmtId="167" formatCode="#,##0.####"/><numFmt numFmtId="168" formatCode="d\\ mmm\\ yyyy"/></numFmts>
<fonts count="3"><font><sz val="10"/><name val="Segoe UI"/><family val="2"/></font><font><b/><sz val="10"/><name val="Segoe UI"/><family val="2"/></font><font><b/><sz val="14"/><name val="Segoe UI"/><family val="2"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEAF4FF"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FF004C97"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="13">${[
  [0, 0, 0, 0, ''], [0, 1, 2, 1, 'wrap'], [164, 0, 0, 0, 'right'], [165, 0, 0, 0, 'right'], [166, 0, 0, 0, 'right'], [164, 0, 0, 0, 'right'], [167, 0, 0, 0, 'right'], [0, 0, 0, 0, 'wrap'], [168, 0, 0, 0, 'left'], [0, 1, 0, 0, ''], [0, 2, 0, 0, ''], [164, 1, 0, 0, 'right'], [0, 1, 2, 1, 'wrap right'],
].map(([n, f, l, b, a]) => `<xf numFmtId="${n}" fontId="${f}" fillId="${l}" borderId="${b}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"${a.includes('wrap') ? ' wrapText="1"' : ''}${a.includes('right') ? ' horizontal="right" indent="1"' : a === 'left' ? ' horizontal="left"' : ''}/></xf>`).join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/**
 * Build an .xlsx file from [{ name, rows, widths, header }]. A cell is text, a
 * number, or { v, s } with a style: text (one line that runs on), wrap, head,
 * headnum (a heading above numbers), bold, title, date, money, money2, pct,
 * count, number or boldmoney. Cells hold values, never formulas.
 */
AT.writeWorkbook = async (sheets, { title = '', author = '' } = {}) => {
  const used = new Set();
  const names = sheets.map((s) => {
    const base = String(s.name).replace(/[\\/?*[\]:']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Sheet';
    let name = base;
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base.slice(0, 28)} ${k}`;
    used.add(name.toLowerCase());
    return name;
  });
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  return AT.zip([
    { name: '[Content_Types].xml', data: `${xmlHead}<Types xmlns="${PKG}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${type}.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
    { name: '_rels/.rels', data: `${xmlHead}<Relationships xmlns="${PKG}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="${PKG}/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
    { name: 'docProps/core.xml', data: `${xmlHead}<cp:coreProperties xmlns:cp="${PKG}/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${escapeXml(title)}</dc:title><dc:creator>${escapeXml(author)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>` },
    { name: 'xl/workbook.xml', data: `${xmlHead}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><bookViews><workbookView/></bookViews><sheets>${names.map((n, i) => `<sheet name="${escapeXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `${xmlHead}<Relationships xmlns="${PKG}/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: STYLES_XML },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) })),
  ]);
};

// -------------------------------------------------- documents (draft reports)
// A document is a list of blocks in reading order: { type: 'p', text } and
// { type: 'table', rows: [[cell, ...], ...] }.

/** Read a Word document's paragraphs and tables. Deleted tracked changes are left out. */
AT.readDocx = async (bytes) => {
  const parts = AT.unzip(bytes), main = parts.get('word/document.xml');
  if (!main) throw new Error('This file has no Word document in it. Save it as .docx and try again.');
  const notes = [], blocks = [];
  let tracked = 0;
  const walk = (xml, where) => {
    const stack = [];          // open tables: { rows, row, cell }
    const outside = [];        // paragraphs that hold the text box being read
    let text = '', inText = false, skip = 0, para = false, field = 0, style = '';
    for (const m of xml.matchAll(/<(\/?)([\w:]+)([^>]*?)(\/?)>|([^<]+)/g)) {
      if (m[5] != null) { if (inText && !skip) text += unescapeXml(m[5]); continue; }
      const close = m[1] === '/', tag = m[2].replace(/^\w+:/, ''), empty = m[4] === '/';
      const top = stack[stack.length - 1];
      switch (tag) {
        case 'del': case 'moveFrom': case 'Fallback':
          if (!empty) { if (close) skip--; else { skip++; if (tag !== 'Fallback') tracked++; } }
          break;
        case 'ins': if (!close && !empty) tracked++; break;
        case 't': inText = !close && !empty; break;
        case 'instrText': case 'delText': field += close ? -1 : empty ? 0 : 1; break;
        case 'tab': if (!skip && para) text += '\t'; break;
        case 'br': case 'cr': if (!skip && para) text += '\n'; break;
        case 'noBreakHyphen': if (!skip) text += '-'; break;
        case 'pStyle': style = attr(m[3], 'val') || ''; break;
        case 'p':
          if (!close && !empty) { if (para) outside.push({ text, style }); para = true; text = ''; style = ''; break; }
          if (top && top.cell) top.cell.text += (top.cell.text ? '\n' : '') + (empty ? '' : text);
          else if (!empty && text.trim()) blocks.push({ type: 'p', text: text.trim(), ...(where ? { where } : {}), ...(/heading|title/i.test(style) ? { heading: true } : {}) });
          if (empty) break;
          para = outside.length > 0; ({ text, style } = outside.pop() ?? { text: '', style: '' });
          break;
        case 'tbl':
          if (!close) stack.push({ rows: [], row: null, cell: null });
          else {
            const t = stack.pop(), outer = stack[stack.length - 1];
            if (outer && outer.cell) outer.cell.text += `${outer.cell.text ? '\n' : ''}${t.rows.map((r) => r.join('\t')).join('\n')}`;
            else if (t && t.rows.length) blocks.push({ type: 'table', rows: t.rows, ...(where ? { where } : {}) });
          }
          break;
        case 'tr': if (top) { if (!close) top.row = []; else { if (top.row) top.rows.push(top.row); top.row = null; } } break;
        case 'tc': if (top) { if (!close) top.cell = { text: '', span: 1 }; else if (top.cell && top.row) { top.row.push(top.cell.text.trim()); for (let k = 1; k < top.cell.span; k++) top.row.push(''); top.cell = null; } } break;
        case 'gridSpan': if (top && top.cell) top.cell.span = Math.min(60, Number(attr(m[3], 'val')) || 1); break;
        default:
      }
    }
  };
  walk(await partText(main), '');
  for (const [name, part] of parts) if (/^word\/(?:header|footer|footnotes)\d*\.xml$/.test(name)) walk(await partText(part), name.includes('header') ? 'header' : name.includes('footer') ? 'footer' : 'footnote');
  if (tracked) notes.push('This document has tracked changes. Insertions are read as if accepted and deletions are left out.');
  return { blocks, notes };
};

/**
 * Text copied from a PDF separates columns with runs of spaces, so blank cells
 * vanish. Put them back: headings line up with the right-hand columns, and
 * other rows get the blanks after their label, where a note number would be.
 */
const lineUp = (rows) => {
  const width = Math.max(...rows.map((r) => r.length)), figure = (c) => !/^(?:19|20)\d\d$/.test(c) && !Number.isNaN(AT.parseNumber(c)), heading = /^(?:notes?|\$.{0,2}0{3}|\$m?|%|(?:19|20)\d\d|actual|budget|total)$/i;
  return rows.map((r, i) => {
    const blanks = Array(width - r.length).fill('');
    if (r.length < 2 || !blanks.length) return r;
    return r.every((c) => heading.test(c)) || (i < 3 && !r.some(figure)) ? [...blanks, ...r] : [r[0], ...blanks, ...r.slice(1)];
  });
};

/**
 * Read plain or pasted text. Lines with several cells (tabs or 2+ spaces)
 * become table rows. Headings inside a table, such as "Expenses", stay in the
 * table as long as no blank line comes between.
 */
AT.readTextDocument = (text) => {
  const lines = text.replace(/^\ufeff/, '').split(/\r?\n/), blocks = [];
  const cellsOf = (line) => (line.includes('\t') ? line.split('\t') : line.trim().split(/\s{2,}|\s+\|\s+/)).map((c) => c.trim());
  const wide = lines.map((line) => (line.trim() ? cellsOf(line).length : 0));
  /** Does a row with several cells follow within three lines, before any blank line? */
  const rowSoon = (i) => { for (let k = i + 1; k <= i + 3 && wide[k]; k++) if (wide[k] > 1) return true; return false; };
  let table = null;
  lines.forEach((line, i) => {
    if (!wide[i]) { table = null; return; }
    const cells = cellsOf(line), numbers = cells.slice(1).filter((c) => c && !Number.isNaN(AT.parseNumber(c))).length;
    const starts = wide[i] > 1 && (numbers || (wide[i] > 2 && wide[i + 1] > 2)), carries = table && (wide[i] > 1 || (line.trim().length < 80 && rowSoon(i)));
    if (!starts && !carries) { table = null; blocks.push({ type: 'p', text: line.trim() }); return; }
    if (!table) { table = { type: 'table', rows: [], tabs: false }; blocks.push(table); }
    if (line.includes('\t')) table.tabs = true;
    table.rows.push(cells);
  });
  return { blocks: blocks.map(({ tabs, ...b }) => (b.type === 'table' && !tabs ? { ...b, rows: lineUp(b.rows) } : b)), notes: [] };
};

/** A heading above a column of figures: Note, 2026, 30 June 2026, 2025–26, $'000 or Total. */
const COLUMN_HEAD = /^(?:notes?|actual|budget|total|variance|%|\(?\$?(?:.?000s?|m|million)?\)?|(?:(?:30 june|31 december|june|december)\s+)?(?:19|20)\d\d(?:\s*[–/-]\s*\d\d)?(?:\s+\$?.?(?:000|m))?)$/i;
/** The start of a note, such as Note 9.4 Contingent assets. */
const NOTE_HEAD = /^(?:note\s+\d|\d+(?:\.\d+)+\s+[A-Z])/;

/**
 * Read a workbook as a document. Each sheet starts with its name as a heading.
 * One sheet can hold several tables, so after a blank row a new one starts
 * where the next row is column headings such as Note, 2026 and 2025, or words
 * with nothing in the first column.
 */
AT.workbookToDocument = async (bytes) => {
  const book = await AT.openWorkbook(bytes), blocks = [], notes = [];
  for (let i = 0; i < book.sheets.length; i++) {
    if (book.sheets[i].hidden) { notes.push(`The hidden sheet “${book.sheets[i].name}” was left out.`); continue; }
    const { rows, notes: n } = await book.readSheet(i);
    notes.push(...n.map((x) => `${book.sheets[i].name}: ${x}`));
    const words = (c) => Number.isNaN(AT.parseNumber(c)), lines = rows.map((r) => {
      const cells = r.map((c) => String(c).trim()).filter(Boolean), known = (c) => COLUMN_HEAD.test(c);
      return { r, cells, blank: !cells.length, text: cells.length === 1 && words(cells[0]) && !known(cells[0]), heads: cells.length > 0 && (cells.every(known) || (cells.length > 1 && !String(r[0]).trim() && cells.every((c) => known(c) || words(c)))) };
    });
    if (lines.every((l) => l.blank)) continue;
    blocks.push({ type: 'p', text: book.sheets[i].name, heading: true });
    /** Are the next cells, after any titles, column headings? */
    const headsNext = (at) => { for (let k = at; k < Math.min(lines.length, at + 8); k++) if (!lines[k].blank && !lines[k].text) return lines[k].heads; return false; };
    let table = null, gap = true;
    for (const [k, l] of lines.entries()) {
      if (l.blank) { gap = true; continue; }
      if (table && gap && (l.heads || (l.text && (l.cells[0].length > 100 || NOTE_HEAD.test(l.cells[0]) || headsNext(k))))) table = null;
      gap = false;
      // A line of text on its own before any figures is a heading, not a table row.
      if (l.text && !table) { blocks.push({ type: 'p', text: l.cells[0] }); gap = true; continue; }
      if (!table) { table = { type: 'table', rows: [] }; blocks.push(table); }
      const { r } = l;
      table.rows.push(r.map((c) => (typeof c === 'number' ? String(AT.round(c, 6)) : String(c).trim())));
    }
  }
  return { blocks, notes };
};

// ---------------------------------------------------------- choosing a reader

/** Read a JSON list of records (or an object holding one) as a table. */
AT.jsonToTable = (text) => {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This JSON file is damaged or cut short.'); }
  if (!Array.isArray(data) && data && typeof data === 'object') data = Object.values(data).find((v) => Array.isArray(v) && v.length && typeof v[0] === 'object');
  if (!Array.isArray(data) || !data.length || typeof data[0] !== 'object') throw new Error('This JSON file has no list of records in it.');
  const header = [...new Set(data.slice(0, 200).flatMap((r) => Object.keys(r ?? {})))];
  const cell = (v) => (v == null ? '' : typeof v === 'number' || typeof v === 'string' ? v : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : JSON.stringify(v));
  return [header, ...data.map((r) => header.map((h) => cell(r?.[h])))];
};

const decodeText = (bytes) => {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
};

/** Read any supported file as sheets of rows: { sheets: [{ name, hidden }], read(index) }. */
AT.openTable = async (name, bytes) => {
  const ext = (/\.([a-z0-9]+)$/i.exec(name) || [])[1]?.toLowerCase();
  if (ext === 'pdf' || (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44)) throw new Error('The app can’t read PDF files. Ask for the spreadsheet behind it, or open the PDF in Word and save it as .docx or .csv.');
  if ((bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) { const book = await AT.openWorkbook(bytes); return { sheets: book.sheets, read: book.readSheet }; }
  const text = decodeText(bytes);
  if (ext === 'json' || /^\s*[[{]/.test(text.slice(0, 50)) && ext !== 'csv' && ext !== 'txt') { const rows = AT.jsonToTable(text); return { sheets: [{ name }], read: async () => ({ rows, notes: [] }) }; }
  const { rows } = AT.parseCSV(text);
  return { sheets: [{ name }], read: async () => ({ rows, notes: [] }) };
};

/** Read any supported file as a document of paragraphs and tables. */
AT.openDocument = async (name, bytes) => {
  const ext = (/\.([a-z0-9]+)$/i.exec(name) || [])[1]?.toLowerCase();
  if (ext === 'pdf' || (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44)) throw new Error('The app can’t read PDF files. Open the PDF in Word, save it as .docx and choose that, or paste the text.');
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return AT.unzip(bytes).has('word/document.xml') ? AT.readDocx(bytes) : AT.workbookToDocument(bytes);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) AT.unzip(bytes);
  const text = decodeText(bytes);
  if (ext === 'csv') return AT.readTextDocument(AT.parseCSV(text).rows.map((r) => r.join('\t')).join('\n'));
  return AT.readTextDocument(text);
};

// ------------------------------------------------------------ fingerprints

const K256 = [];
for (let n = 2; K256.length < 64; n++) { let prime = true; for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break; } if (prime) K256.push(((Math.cbrt(n) % 1) * 4294967296) | 0); }

/** SHA-256 in plain JavaScript, for pages where Web Crypto isn't available. */
AT.sha256Plain = (bytes) => {
  const len = bytes.length, buf = new Uint8Array(((len + 9 + 63) >> 6) << 6), view = new DataView(buf.buffer);
  buf.set(bytes); buf[len] = 0x80;
  view.setUint32(buf.length - 8, Math.floor(len / 0x20000000)); view.setUint32(buf.length - 4, (len * 8) >>> 0);
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19].map((x) => x | 0), w = new Int32Array(64);
  const rot = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < buf.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getInt32(off + i * 4);
    for (let i = 16; i < 64; i++) w[i] = (w[i - 16] + (rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10))) | 0;
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) | 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, h].forEach((x, i) => { H[i] = (H[i] + x) | 0; });
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
};

/** A file's SHA-256 fingerprint. The same file always gives the same one. */
AT.sha256 = async (data) => {
  const bytes = typeof data === 'string' ? utf8.encode(data) : data instanceof Uint8Array ? data : new Uint8Array(data);
  try {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join('');
  } catch { return AT.sha256Plain(bytes); }
};
