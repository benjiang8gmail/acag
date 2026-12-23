// The frame every tool shares: matching a file's columns to what a tool needs,
// reading rows without silently dropping any, agreeing the total to the
// ledger, running a tool's rules, and sizing exceptions against materiality.

AT.tools = [];

/** Register a tool. See README.md for the fields a definition needs. */
AT.tool = (def) => { AT.tools.push(def); AT.tools.sort((a, b) => a.rank - b.rank); return def; };
AT.getTool = (id) => AT.tools.find((t) => t.id === id);

// ------------------------------------------------------------- engagement

AT.newEngagement = () => ({
  agency: '', aliases: '', balance: AT.shiftYear(AT.monthEnd(`${AT.today().slice(0, 4)}-06-30`), AT.today().slice(5) < '06-30' ? -1 : 0),
  materiality: null, performance: null, trivial: null,
});

/** The made-up council every sample file belongs to. */
AT.sampleEngagement = () => ({
  agency: 'Example Shire Council', aliases: 'Example Shire', balance: '2026-06-30',
  materiality: 1500000, performance: 1125000, trivial: 75000,
});

/** Size an amount against the engagement's materiality. */
AT.sizeOf = (amount, eng) => {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) return 'none';
  const a = Math.abs(amount);
  if (eng.materiality > 0 && a >= eng.materiality) return 'material';
  if (eng.performance > 0 && a >= eng.performance) return 'performance';
  if (eng.trivial > 0 && a < eng.trivial) return 'trivial';
  return eng.trivial > 0 || eng.performance > 0 ? 'above' : 'unsized';
};
AT.SIZES = {
  material: { name: 'Above materiality', rank: 0 },
  performance: { name: 'Above performance materiality', rank: 1 },
  above: { name: 'Above clearly trivial', rank: 2 },
  unsized: { name: 'Materiality not set', rank: 3 },
  none: { name: 'No amount', rank: 4 },
  trivial: { name: 'Clearly trivial', rank: 5 },
};

// ----------------------------------------------------- settings of a tool

const RANGES = { money: [0, 1e15], number: [0, 1e6], pct: [0, 10], seed: [0, 4294967295] };

/** What is wrong with a value for a setting, in words, or '' when the tool can use it. */
AT.settingProblem = (s, v) => {
  if (s.check) return s.check(v);
  if (!RANGES[s.type]) return '';
  const lo = s.min ?? RANGES[s.type][0], hi = s.max ?? RANGES[s.type][1], show = (x) => (s.type === 'pct' ? AT.fmt.rate(x) : s.type === 'money' ? AT.fmt.money(x) : AT.fmt.number(x));
  if (typeof v !== 'number' || !Number.isFinite(v)) return 'Enter a number.';
  if (s.type === 'seed' && !Number.isInteger(v)) return 'Enter a whole number.';
  if (v < lo || v > hi) return v < lo && s.max == null && s.type !== 'seed' ? `Enter ${show(lo)} or more.` : `Enter a number from ${show(lo)} to ${show(hi)}.`;
  return '';
};

/** Can a tool use this change? A cleared box, or a value from a file that is out of range, can't be used. */
AT.settingHolds = (s, v) => v !== undefined && (s.type === 'text' || s.type === 'lines' || (v !== null && v !== '')) && !AT.settingProblem(s, v);

/** A tool's settings: the starting values, which can follow the engagement, with the user's changes on top. */
AT.settingsOf = (tool, eng, changes = {}) => Object.fromEntries((tool.settings ?? []).map((s) => [s.id, AT.settingHolds(s, changes[s.id]) ? changes[s.id] : typeof s.value === 'function' ? s.value(eng) : s.value]));

// --------------------------------------------------------------- columns

const scoreHeader = (column, header) => {
  const h = AT.norm(header).replace(/\b(?:000|\$|aud)\b/g, ' ').replace(/\$/g, ' ').replace(/\s+/g, ' ').trim();
  if (!h) return 0;
  const names = [column.name, column.id, ...(column.also ?? [])].map(AT.norm).map((n) => n.replace(/\$/g, '').trim());
  let best = 0;
  names.forEach((n, i) => {
    if (!n) return;
    const nudge = i === 1 ? -3 : -i * 0.1;
    if (h === n) best = Math.max(best, 100 + nudge);
    else if (h.replace(/ /g, '') === n.replace(/ /g, '')) best = Math.max(best, 95 + nudge);
    else if (i !== 1 && n.length > 3) {
      const hw = h.split(' '), nw = n.split(' ');
      if (nw.every((w) => hw.includes(w))) best = Math.max(best, 60 + 20 * nw.length / hw.length + nudge);
      else if (hw.length > 1 && hw.every((w) => nw.includes(w))) best = Math.max(best, 45 + 20 * hw.length / nw.length + nudge);
    }
  });
  return best;
};

/** Match a tool's columns to a file's header. Returns { columnId: index or -1 }. */
AT.matchColumns = (columns, header) => {
  const pairs = [];
  columns.forEach((c, ci) => header.forEach((h, hi) => { const score = scoreHeader(c, h); if (score >= 50) pairs.push({ c: c.id, ci, hi, score }); }));
  pairs.sort((a, b) => b.score - a.score || a.ci - b.ci || a.hi - b.hi);
  const map = Object.fromEntries(columns.map((c) => [c.id, -1])), used = new Set();
  for (const p of pairs) if (map[p.c] === -1 && !used.has(p.hi)) { map[p.c] = p.hi; used.add(p.hi); }
  return map;
};

/** Find the header row: exports often start with a title or the date they were run. */
AT.findHeader = (columns, rows) => {
  let best = 0, bestScore = -1;
  rows.slice(0, 25).forEach((row, i) => {
    const cells = row.filter((c) => String(c).trim() !== '');
    if (cells.length < 2) return;
    const matched = Object.values(AT.matchColumns(columns, row)).filter((x) => x >= 0).length;
    const words = cells.filter((c) => typeof c === 'string' && Number.isNaN(AT.parseNumber(c))).length;
    const score = matched * 10 + words / cells.length - i * 0.01;
    if (score > bestScore) { bestScore = score; best = i; }
  });
  return best;
};

const TOTAL_ROW = /^(?:grand |sub ?|report |overall )?totals?\b/i;

/**
 * Turn a file's rows into typed records. Nothing is dropped without a word:
 * blank lines are counted, a total line at the bottom is set aside and
 * compared, and every value that can't be read is listed with its row number.
 */
AT.readRecords = (input, source, options = {}) => {
  const { rows, headerRow = 0, map } = source;
  const columns = input.columns, header = rows[headerRow] ?? [], records = [], problems = [], notes = [], missing = [];
  const used = columns.filter((c) => map[c.id] >= 0);
  for (const c of columns) if (c.required && !(map[c.id] >= 0)) missing.push(c.name);
  const order = {}, scale = {}, seenDates = {};
  const body = rows.slice(headerRow + 1);
  for (const c of used) {
    const at = map[c.id];
    if (c.type === 'date' || c.type === 'datetime') {
      const o = AT.dateOrder(body.map((r) => r[at]));
      order[c.id] = source.dateOrder ?? o.order;
      if (!source.dateOrder && o.order === 'mdy') notes.push(`“${header[at]}” is written month first (${o.mdy} dates can only be read that way), so the app reads it as month/day/year.`);
      if (!source.dateOrder && o.mixed) notes.push(`“${header[at]}” mixes day-first and month-first dates. The app reads day first; ${AT.plural(o.mdy, 'date')} can’t be read that way.`);
    }
    if (c.type === 'pct') {
      const plain = body.map((r) => r[at]).filter((v) => !/%/.test(String(v))).map(AT.parseNumber).filter((v) => Number.isFinite(v) && v !== 0);
      if (plain.some((v) => Math.abs(v) > 1)) { scale[c.id] = true; notes.push(`“${header[at]}” is read as percentages: 5.5 means 5.5%.`); } else if (plain.length) notes.push(`“${header[at]}” is read as decimals: 0.055 means 5.5%.`);
    }
  }
  let blank = 0, total = null;
  body.forEach((raw, i) => {
    const line = headerRow + 2 + i;
    if (!raw || raw.every((v) => v == null || String(v).trim() === '')) { blank++; return; }
    const rec = { _line: line };
    const bad = [];
    for (const c of used) {
      const v = raw[map[c.id]];
      let out = null;
      if (c.type === 'money' || c.type === 'number' || c.type === 'pct') {
        out = AT.parseNumber(v);
        if (Number.isNaN(out)) { bad.push({ line, column: c.name, value: String(v), why: 'Not a number' }); out = null; } else if (out != null && scale[c.id] && !/%/.test(String(v))) out = AT.round(out / 100, 12);
      } else if (c.type === 'date' || c.type === 'datetime') {
        const known = (seenDates[c.id] ??= new Map());
        out = known.get(v);
        if (out === undefined) { out = AT.parseDate(v, order[c.id], c.type === 'datetime'); if (known.size < 50000) known.set(v, out); }
        if (out === false) { bad.push({ line, column: c.name, value: String(v), why: 'Not a date' }); out = null; }
      } else if (c.type === 'id') out = AT.key(v);
      else if (c.type === 'yes') out = /^(?:y|yes|true|1|x)$/i.test(String(v ?? '').trim()) ? true : /^(?:n|no|false|0)$/i.test(String(v ?? '').trim()) ? false : null;
      else out = String(v ?? '').trim();
      rec[c.id] = out;
    }
    // A total line: no identifier, or the word total, with an amount.
    const first = used.find((c) => c.type === 'id' || c.type === 'text');
    const amounts = used.filter((c) => c.type === 'money' && rec[c.id] != null);
    const label = String(raw.find((v) => String(v ?? '').trim() !== '') ?? '');
    if (amounts.length && first && (TOTAL_ROW.test(label) || (!rec[first.id] && first.required && i >= body.length - 3 && used.every((c) => c.type === 'money' || c.type === 'number' || !rec[c.id])))) {
      total = { line, values: Object.fromEntries(amounts.map((c) => [c.id, rec[c.id]])) };
      return;
    }
    problems.push(...bad);
    for (const c of used) if (c.required && !c.blankOk && (rec[c.id] == null || rec[c.id] === '') && !bad.some((b) => b.column === c.name)) problems.push({ line, column: c.name, value: '', why: 'Blank' });
    if (options.keepRaw) rec._raw = raw;
    records.push(rec);
  });
  // Some systems export reductions as negatives. Read those columns the same way round.
  for (const c of used.filter((x) => x.reduces)) {
    let neg = 0, pos = 0;
    for (const r of records) { if (r[c.id] < 0) neg++; else if (r[c.id] > 0) pos++; }
    if (neg > pos) { for (const r of records) if (r[c.id]) r[c.id] = -r[c.id]; if (total && total.values[c.id]) total.values[c.id] = -total.values[c.id]; notes.push(`“${header[map[c.id]]}” is recorded as negative amounts in this file. The app reads them as reductions.`); }
  }
  if (total) {
    const off = Object.entries(total.values).filter(([id, v]) => !AT.near(AT.sum(records, (r) => r[id]), v, 1));
    notes.push(`Line ${total.line} is a total, so it was left out of the tests. ${off.length ? `It doesn’t match the rows above it: ${off.map(([id, v]) => `${columns.find((c) => c.id === id).name} says ${AT.fmt.money(v, 2)} and the rows add to ${AT.fmt.money(AT.sum(records, (r) => r[id]), 2)}`).join('; ')}.` : 'It matches the rows above it.'}`);
  }
  if (blank) notes.push(`${AT.plural(blank, 'blank line')} skipped.`);
  return { records, problems, notes, missing, header };
};

/** The total of the column a tool agrees to the ledger. */
AT.controlTotal = (input, records) => (input.total ? AT.sum(records, (r) => r[input.total]) : null);

// ----------------------------------------------------------- running a tool

const MAX_SHOWN = 2000;

const resultBuilder = (tool, eng) => {
  const r = { metrics: [], rules: {}, exceptions: [], tables: [], charts: [], notes: [], actions: [] };
  const seen = new Map();
  for (const id of Object.keys(tool.rules)) r.rules[id] = { state: 'skipped', reason: '', tested: null, found: 0, amount: 0 };
  return {
    result: r,
    /** A headline figure. kind: money, count, pct, number or text. */
    metric: (label, value, kind = 'count', note = '') => r.metrics.push({ label, value, kind, note }),
    /** Say that a rule ran, and over how many items. */
    ran: (rule, tested) => { const x = r.rules[rule]; if (!x) throw new Error(`Unknown rule ${rule}`); if (x.state !== 'found') x.state = 'clear'; x.tested = (x.tested ?? 0) + tested; },
    /** Say why a rule couldn't run. */
    skip: (rule, reason) => { const x = r.rules[rule]; if (!x) throw new Error(`Unknown rule ${rule}`); if (x.tested == null) x.reason = reason; },
    /** Record an exception. amount is the difference or the value at stake, or null. */
    flag: (rule, ref, detail, amount = null, more = {}) => {
      const x = r.rules[rule];
      if (!x) throw new Error(`Unknown rule ${rule}`);
      x.state = 'found'; x.found++;
      if (x.tested == null) x.tested = 0;
      const value = typeof amount === 'number' && Number.isFinite(amount) ? AT.round(amount) : null;
      if (value != null) x.amount = AT.round(x.amount + Math.abs(value));
      if (x.found > MAX_SHOWN) { x.more = (x.more ?? 0) + 1; return; }
      const base = `${rule}|${ref}`, n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      r.exceptions.push({ key: n > 1 ? `${base}|${n}` : base, rule, ref: String(ref), detail, amount: value, size: AT.sizeOf(value, eng), area: tool.rules[rule].area ?? tool.area ?? '', ...more });
    },
    /** A table: columns are { id, name, type, dp }, rows are plain objects. */
    table: (id, title, columns, rows, more = {}) => r.tables.push({ id, title, columns: columns.map((c) => ({ type: 'text', ...c })), rows, ...more }),
    /** A bar chart: data is [{ label, value, note }]. */
    chart: (id, title, data, more = {}) => r.charts.push({ id, title, data, ...more }),
    note: (text) => r.notes.push(text),
    /** Something the user can apply elsewhere, such as materiality from planning analytics. */
    action: (a) => r.actions.push(a),
  };
};

/**
 * Run a tool. state holds { inputs, settings, entries }. Returns { result } or
 * { error } when a required file or column is missing.
 */
AT.run = (tool, state, eng) => {
  const data = {}, sources = {};
  for (const input of tool.inputs) {
    const s = state.inputs?.[input.id];
    if (!s) { if (input.required) return { error: `Choose the ${input.name.toLowerCase()} first.` }; continue; }
    if (input.kind === 'document') { data[input.id] = s.document; sources[input.id] = { notes: s.notes ?? [] }; continue; }
    const read = AT.readRecords(input, s, { keepRaw: input.keepRaw });
    if (read.missing.length) { if (input.required) return { error: `Match ${read.missing.map((m) => `“${m}”`).join(' and ')} to a column in the ${input.name.toLowerCase()}.` }; sources[input.id] = { ...read, records: null, skipped: `${read.missing.map((m) => `“${m}”`).join(' and ')} not matched` }; continue; }
    if (!read.records.length && input.required) return { error: `The ${input.name.toLowerCase()} has no rows the app can read. Check the header row.` };
    data[input.id] = read.records;
    sources[input.id] = { notes: read.notes, problems: read.problems, records: read.records.length, header: read.header, total: AT.controlTotal(input, read.records) };
  }
  if (tool.anyInput && !Object.keys(data).length) return { error: tool.anyInput };
  const set = AT.settingsOf(tool, eng, state.settings);
  const out = resultBuilder(tool, eng);
  const ctx = {
    eng, set, data, entries: state.entries ?? {},
    has: (input, column) => Boolean(data[input]) && (!column || state.inputs[input].map?.[column] >= 0),
    header: (input) => sources[input]?.header ?? [],
    map: (input) => state.inputs[input]?.map ?? {},
  };
  const stop = tool.run(ctx, out);
  if (stop?.error) return { error: stop.error };
  const r = out.result;
  for (const x of Object.values(r.rules)) if (x.state === 'skipped' && !x.reason) x.reason = 'The files have nothing for this test. If you expected some, check the matched columns';
  r.exceptions.sort((a, b) => AT.SIZES[a.size].rank - AT.SIZES[b.size].rank || Math.abs(b.amount ?? 0) - Math.abs(a.amount ?? 0));
  for (const [id, x] of Object.entries(r.rules)) if (x.more) r.notes.push(`“${tool.rules[id].name}” found ${AT.fmt.count(x.found)} items. The first ${AT.fmt.count(MAX_SHOWN)} are listed; the count and amount cover them all.`);
  r.sources = Object.fromEntries(Object.entries(sources).map(([id, s]) => [id, { notes: s.notes ?? [], problems: (s.problems ?? []).slice(0, 500), problemCount: s.problems?.length ?? 0, records: typeof s.records === 'number' ? s.records : null, total: s.total ?? null, ...(s.skipped ? { skipped: s.skipped } : {}) }]));
  r.settings = set;
  return { result: r };
};

/** Load rows into the shape a tool's input keeps, matching columns by name. */
AT.loadRows = (input, rows, info = {}) => {
  const headerRow = info.headerRow ?? AT.findHeader(input.columns, rows);
  return { name: info.name ?? 'Pasted rows', rows, headerRow, map: AT.matchColumns(input.columns, rows[headerRow] ?? []), notes: info.notes ?? [], ...info.extra };
};

/** Load a tool's made-up sample data into a state object. */
AT.loadSample = (tool) => {
  const s = tool.sample(), inputs = {};
  for (const input of tool.inputs) {
    const v = s.inputs[input.id];
    if (!v) continue;
    inputs[input.id] = input.kind === 'document' ? { name: v.name, document: v.document, notes: [], sample: true } : { ...AT.loadRows(input, v.rows, { name: v.name }), sample: true };
    if (v.ledger != null) { inputs[input.id].ledger = v.ledger; inputs[input.id].ledgerSource = v.ledgerSource ?? ''; }
  }
  return { inputs, settings: { ...(s.settings ?? {}) }, entries: { ...(s.entries ?? {}) }, planted: s.planted };
};

// ------------------------------------------------- pieces several tools use

/** Match two lists by key. Returns { both: [[a, b]], onlyA, onlyB, repeatsA, repeatsB }. */
AT.matchLists = (a, b, keyA, keyB = keyA) => {
  const mb = AT.group(b, keyB), ma = AT.group(a, keyA), both = [], onlyA = [], onlyB = [], repeatsA = [], repeatsB = [];
  for (const [k, list] of ma) { if (list.length > 1) repeatsA.push([k, list]); const other = mb.get(k); if (other) both.push([list[0], other[0], k]); else onlyA.push(list[0]); }
  for (const [k, list] of mb) { if (list.length > 1) repeatsB.push([k, list]); if (!ma.has(k)) onlyB.push(list[0]); }
  return { both, onlyA, onlyB, repeatsA, repeatsB };
};

/** Lower the first letter for use inside a sentence, but leave GST and similar alone. */
AT.midSentence = (t) => (/^[A-Z][a-z]/.test(t) || /^[A-Z]\s/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);

/** Quote a client's own words, cut to a readable length. */
AT.quote = (text, max = 160) => {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  return `“${t.length > max ? `${t.slice(0, max).replace(/\s+\S*$/, '')}…` : t.replace(/[.,;:]$/, '')}”`;
};

/** A likely cause for a difference between two amounts, in plain words, or ''. */
AT.explainDifference = (recorded, expected) => {
  if (!recorded || !expected) return '';
  const near = (x) => Math.abs(recorded - x) <= Math.max(0.02, Math.abs(x) * 0.0005);
  if (near(-expected)) return 'The sign looks reversed.';
  if (near(expected * 1.1)) return 'The recorded amount looks like it includes GST.';
  if (near(expected / 1.1)) return 'The recorded amount looks like it leaves out GST.';
  if (near(expected * 1000) || near(expected / 1000)) return 'One amount looks like it is in thousands.';
  if (near(expected * 100) || near(expected / 100)) return 'One amount looks 100 times the other.';
  const cents = Math.abs(AT.cents(recorded) - AT.cents(expected));
  const digits = (v) => String(Math.abs(AT.cents(v))).split('').sort().join('');
  if (cents > 0 && cents % 9 === 0 && digits(recorded) === digits(expected)) return 'Two digits look swapped.';
  return '';
};
