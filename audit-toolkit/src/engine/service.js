// Holds the rows of every open file and runs the tools over them. In the page
// this runs in a background worker, so a large ledger never freezes the
// screen: the page itself only ever sees the first rows, the counts and the
// results. Where a worker isn't available, the same code runs in the page.

const TOP = 30;

AT.service = () => {
  const store = new Map();
  let last = 0;
  const get = (handle) => { const f = store.get(handle); if (!f) throw new Error('That file isn’t loaded any more. Load it again.'); return f; };
  const cell = (v) => (typeof v === 'string' && v.length > 400 ? `${v.slice(0, 400)}…` : v);

  /** What the page needs to know about a file: names, counts and the first rows. */
  const describe = (handle) => {
    const f = store.get(handle), out = { handle, name: f.name, size: f.size ?? null, sha256: f.sha256 ?? '', notes: f.notes ?? [] };
    if (f.document) { const b = f.document.blocks; return { ...out, paragraphs: b.filter((x) => x.type === 'p').length, tables: b.filter((x) => x.type === 'table').length }; }
    return { ...out, sheets: f.sheets ?? [], sheet: f.sheet ?? 0, sheetName: f.sheetName ?? '', count: f.rows.length, top: f.rows.slice(0, TOP).map((r) => r.map(cell)) };
  };
  const keep = (file) => { const handle = `f${++last}`; store.set(handle, file); return handle; };
  const inputOf = (tool, input) => AT.getTool(tool).inputs.find((i) => i.id === input);
  const matched = (input, d) => { if (input.kind === 'document') return d; const headerRow = AT.findHeader(input.columns, d.top); return { ...d, headerRow, map: AT.matchColumns(input.columns, d.top[headerRow] ?? []) }; };

  /** The sheet whose headings fit the tool best, reading at most eight. */
  const bestSheet = async (input, book) => {
    let best = null;
    for (const [i, s] of book.sheets.entries()) {
      if (i > 7 && best) break;
      if (s.hidden && best) continue;
      const { rows, notes } = await book.read(i), h = AT.findHeader(input.columns, rows), found = Object.values(AT.matchColumns(input.columns, rows[h] ?? [])).filter((x) => x >= 0).length;
      if (!best || found > best.found) best = { sheet: i, rows, notes, found };
    }
    return best;
  };

  return {
    /** Open a file, or text the user pasted. */
    async open({ tool, input: id, name, bytes, text }) {
      const input = inputOf(tool, id), data = bytes ? new Uint8Array(bytes instanceof Blob ? await bytes.arrayBuffer() : bytes) : new TextEncoder().encode(text);
      if (!data.length) throw new Error('This file is empty.');
      const sha256 = await AT.sha256(data), info = { name, size: data.length, sha256 };
      if (input.kind === 'document') {
        const document = bytes ? await AT.openDocument(name, data) : { ...AT.readTextDocument(text) };
        if (!document.blocks.length) throw new Error('There’s no text in this file.');
        return matched(input, describe(keep({ ...info, document, notes: document.notes ?? [] })));
      }
      const book = bytes ? await AT.openTable(name, data) : { sheets: [{ name: '' }], read: async () => ({ rows: AT.parseCSV(text).rows, notes: [] }) };
      const best = await bestSheet(input, book);
      if (!best || !best.rows.length) throw new Error('This file has no rows.');
      const sheets = book.sheets.map(({ name: n, hidden }) => ({ name: n, hidden: Boolean(hidden) }));
      return matched(input, describe(keep({ ...info, rows: best.rows, notes: best.notes, sheet: best.sheet, sheetName: sheets.length > 1 ? sheets[best.sheet].name : '', sheets, bytes: sheets.length > 1 ? data : null })));
    },
    /** Read another sheet of a workbook that is already open. */
    async sheet({ tool, input: id, handle, sheet }) {
      const f = get(handle), book = await AT.openTable(f.name, f.bytes), { rows, notes } = await book.read(sheet);
      Object.assign(f, { rows, notes, sheet, sheetName: f.sheets[sheet].name });
      return matched(inputOf(tool, id), describe(handle));
    },
    /** Put rows or a document from a saved engagement file back in the store. Only the sheet that was used is saved. */
    async put({ name, size, sha256, rows, document, sheetName, notes }) { return describe(keep({ name, size, sha256, rows, document, sheetName, notes })); },
    /** One row of a file with its headings, to show where an exception came from. */
    async line({ handle, line, headerRow }) { const { rows } = get(handle); return { header: (rows?.[headerRow] ?? []).map(cell), cells: (rows?.[line - 1] ?? []).map(cell) }; },
    /** Everything held for a file, for saving with the engagement. */
    async take({ handle }) { const { rows, document } = get(handle); return document ? { document } : { rows }; },
    /** Load a tool's made-up sample. Each file also gets a fingerprint, as a real one would. */
    async sample({ tool }) {
      const t = AT.getTool(tool), s = AT.loadSample(t), inputs = {};
      for (const input of t.inputs) {
        const v = s.inputs[input.id];
        if (!v) continue;
        const bytes = new TextEncoder().encode(v.document ? JSON.stringify(v.document) : AT.toCSV(v.rows));
        const d = describe(keep({ name: v.name, size: bytes.length, sha256: await AT.sha256(bytes), rows: v.rows, document: v.document, notes: v.notes }));
        inputs[input.id] = { ...d, ...(v.document ? {} : { headerRow: v.headerRow, map: v.map }), sample: true, ...(v.ledger != null ? { ledger: v.ledger, ledgerSource: v.ledgerSource } : {}) };
      }
      return { inputs, settings: s.settings, entries: s.entries };
    },
    /** Run a tool. inputs hold a handle, a header row and a column map for each file. */
    async run({ tool, inputs, settings, entries, eng }) {
      const full = {};
      for (const [id, i] of Object.entries(inputs)) { const f = get(i.handle); full[id] = f.document ? { name: f.name, document: f.document, notes: f.notes } : { name: f.name, rows: f.rows, headerRow: i.headerRow, map: i.map, dateOrder: i.dateOrder || undefined }; }
      return AT.run(AT.getTool(tool), { inputs: full, settings, entries }, eng);
    },
    async close({ handle }) { store.delete(handle); return true; },
    async clear() { store.clear(); return true; },
  };
};

/** What to tell the user about an error. The app's own messages are plain errors; anything else is a fault in the app. */
AT.sayError = (e) => (e?.constructor === Error ? e.message : `The app couldn’t finish that. Check the file and settings, then try again. (${e?.message || 'No details'})`);

/** The worker's side: answer each call with a value or a message to show. */
AT.serveWorker = (scope) => {
  const service = AT.service();
  scope.onmessage = async ({ data: { n, name, args } }) => {
    try { scope.postMessage({ n, value: await service[name](args) }); } catch (e) { scope.postMessage({ n, error: AT.sayError(e) }); }
  };
};
