// Tool 3. Draft report check: adds up every total, ties notes to statements,
// compares last year's column with the signed report, and finds leftover text.

const STATEMENTS = [
  ['operating', /comprehensive operating statement|comprehensive income statement|(?:^|\W)income statement|statement of (?:profit|comprehensive income|financial performance)|operating statement/i],
  ['balance', /balance sheet|statement of financial position/i],
  ['equity', /statement of changes in equity/i],
  ['cash', /cash ?flow statement|statement of cash ?flows/i],
];
const clean = (c) => String(c ?? '').replace(/\s+/g, ' ').trim();
const isUnit = (t) => /^(?:\(?\$?\s*['’]?000s?\)?|\$\s?(?:m|million|thousand|b|billion)?|%|\(?\$ ?(?:thousand|million)\)?)$/i.test(t);
const yearIn = (t) => { const span = /\b(20\d\d)\s*[–/-]\s*(\d\d)\b/.exec(t); if (span) return 2000 + Number(span[2]); const one = /\b((?:19|20)\d\d)\b/.exec(t); return one ? Number(one[1]) : null; };
const isYear = (t) => /^(?:(?:30 june|31 december|june|december)\s+)?(?:19|20)\d\d$/i.test(t) || /^20\d\d\s*[–/-]\s*\d\d$/.test(t);
/** A report amount: 1,234, (1,234), – for nil. Footnote marks such as (a) are ignored. */
const amountIn = (c) => {
  const t = clean(c).replace(/\s*(?:\([a-z]{1,3}\)|[*^†‡#])+$/i, '');
  if (!t || isUnit(t) || !(/\d/.test(t) || /^(?:[-–—]|nil)$/i.test(t))) return null;
  const n = AT.parseNumber(t);
  return Number.isFinite(n) ? n : null;
};
/** Lines that carry a total. In a statement of changes in equity only the closing balances do. */
const isTotalLabel = (l, face) => (face === 'equity' ? /^(?:total|closing|(?:balance |equity )?(?:as )?at (?:the )?(?:end|30 june|31 december))/i.test(l)
  : !l || /^(?:sub-?)?totals?\b/i.test(l) || /\btotal$/i.test(l)
  || /^net (?:result|assets?\s*(?:$|[/(])|liabilities|surplus|deficit|cash|carrying|increase|decrease|worth|book)/i.test(l)
  || /^(?:comprehensive result|\(?(?:surplus|deficit|profit|loss)\b.*\b(?:year|period|operations)|closing|carrying amount at (?:the )?end|(?:balance )?(?:as )?at (?:the )?(?:end|30 june|31 december)|cash and cash equivalents at (?:the )?end)/i.test(l));

/** Turn one table of a report into labelled rows and dated amount columns. */
const readReportTable = (block, context) => {
  const rows = block.rows.map((r) => r.map(clean)), width = rows.reduce((a, r) => Math.max(a, r.length), 0);
  const first = rows.findIndex((r) => r.some((c, i) => i > 0 && !isYear(c) && amountIn(c) != null));
  if (first < 0 || width < 2) return null;
  let header = -1;
  for (let i = 0; i < first; i++) if (rows[i].some((c, k) => k > 0 && c)) header = i;
  const body = rows.slice(header + 1), columns = [];
  for (let c = 1; c < width; c++) {
    const head = rows.slice(0, header + 1).map((r) => r[c] ?? ''), name = head.filter((h) => h && !isUnit(h)).join(' ');
    if (/^notes?\b/i.test(name)) { columns.push({ at: c, kind: 'note' }); continue; }
    let amounts = 0, texts = 0, pct = 0;
    for (const r of body) { const t = r[c] ?? ''; if (!t) continue; if (/%$/.test(t)) pct++; if (amountIn(t) != null) amounts++; else texts++; }
    if (!amounts || texts > amounts) continue;
    let year = head.map(yearIn).find(Boolean) ?? null;
    if (!year) for (let i = 0; i <= header && !year; i++) for (let k = c - 1; k > 0; k--) if (rows[i][k]) { year = yearIn(rows[i][k]); break; }
    columns.push({ at: c, kind: pct > amounts / 2 || head.some((h) => /%/.test(h)) ? 'pct' : 'amount', name: name || `Column ${c + 1}`, year, total: /\btotal\b/i.test(name) });
  }
  const amounts = columns.filter((c) => c.kind === 'amount');
  if (!amounts.length) return null;
  const firstCol = Math.min(...columns.map((c) => c.at)), note = columns.find((c) => c.kind === 'note');
  const seen = new Map();
  const out = body.map((r, i) => {
    const label = r.slice(0, firstCol).filter(Boolean).join(' '), values = amounts.map((c) => amountIn(r[c.at]));
    const kind = values.some((v) => v != null) ? (isTotalLabel(label, context.face) ? 'total' : 'item') : label ? 'heading' : 'blank';
    const key = AT.norm(label), nth = seen.get(key) ?? 0;
    if (kind !== 'blank') seen.set(key, nth + 1);
    return { label, key: `${key}#${nth}`, kind, values, notes: note ? (r[note.at] ?? '').match(/\d+(?:\.\d+)*/g) ?? [] : [], line: header + 2 + i };
  }).filter((r) => r.kind !== 'blank');
  return { ...context, columns: amounts, rows: out, labels: new Set(out.filter((r) => r.label).map((r) => AT.norm(r.label))) };
};

/** Read a report: its tables with the statement or note each belongs to, and its text. */
AT.readReport = (doc) => {
  const tables = [], text = [];
  let note = '', noteName = '', recent = [], title = '';
  for (const b of doc.blocks) {
    if (b.type === 'p') {
      const t = clean(b.text);
      if (!b.where) {
        const num = t.length < 140 ? /^(?:note\s+)?(\d+(?:\.\d+){0,3})[.:)]?\s+(?=[A-Z])(.*)$/i.exec(t) : null;
        if (num && !/^\d+\s+(?:january|february|march|april|may|june|july|august|september|october|november|december)\b/i.test(t)) { note = num[1]; noteName = num[2]; }
        if (t.length < 140 && STATEMENTS.some(([, re]) => re.test(t)) && !num) { note = ''; noteName = ''; }
        recent.push(t); recent = recent.slice(-5);
        if (t.length < 140 && !isUnit(t) && !/^(?:for the|as at|at 30)/i.test(t)) title = t;
      }
      text.push({ text: t, where: b.where ?? (note ? `Note ${note}` : title || 'Front section'), heading: Boolean(b.heading) || (t.length < 90 && /^(?:for the (?:financial )?year|as at)/i.test(t)), margin: Boolean(b.where) });
      continue;
    }
    const lead = [...recent, clean(b.rows[0]?.[0])], face = note ? null : (STATEMENTS.find(([, re]) => lead.some((x) => x.length < 140 && re.test(x))) ?? [null])[0];
    const name = face ? lead.find((x) => STATEMENTS.some(([k, re]) => k === face && re.test(x))) : note ? `Note ${note}${noteName ? ` ${noteName}` : ''}` : title || 'Untitled table';
    const table = readReportTable(b, { face, note, title: name });
    if (table) { table.index = tables.length; tables.push(table); }
    for (const r of b.rows) for (const c of r) if (clean(c)) text.push({ text: clean(c), where: name, heading: false, cell: true });
    recent = [];
  }
  // Two tables under one heading get a number so each can be told apart.
  const names = AT.group(tables, (t) => t.title);
  for (const list of names.values()) if (list.length > 1) list.forEach((t, i) => { t.title = `${t.title}, table ${i + 1}`; });
  return { tables, text };
};

/**
 * Check a table's totals. A total can be the sum of the lines above it, of the
 * subtotals above it, or one total less another. The pattern that works in the
 * most columns is taken as how the total was built, and columns that break it
 * are errors. Totals that fit no pattern are reported as not confirmed.
 */
const castTable = (table, tolerance) => {
  const wrong = [], unsure = [], n = table.columns.length;
  let stack = [], checked = 0;
  for (const row of table.rows) {
    if (row.kind === 'heading') { if (stack.length) stack[stack.length - 1].ends = true; continue; }
    const sign = /^less\b/i.test(row.label) && row.values.every((v) => v == null || v >= 0) ? -1 : 1;
    const entry = { values: row.values.map((v) => (v == null ? null : v * sign)), total: row.kind === 'total', label: row.label };
    if (row.kind === 'item' || !stack.length) { stack.push(entry); continue; }
    const used = row.values.map((v, c) => (v != null ? c : -1)).filter((c) => c >= 0);
    let natural = 0;
    while (natural < stack.length && !stack[stack.length - 1 - natural].total) natural++;
    let section = 0;
    while (section < natural && !(section > 0 && stack[stack.length - 1 - section].ends)) section++;
    const options = [];
    const add = (kind, k) => { if (k >= 1 && k + (kind === 'less' ? 1 : 0) <= stack.length && !options.some((o) => o.kind === kind && o.k === k)) options.push({ kind, k }); };
    add('sum', natural); add('sum', section);
    for (let k = 2; k <= stack.length; k++) add('sum', k);
    for (let k = 1; k < stack.length; k++) if (stack[stack.length - 1 - k].total || k === 1) add('less', k);
    add('sum', 1);
    const expected = (o, c) => { let s = 0; for (let i = 1; i <= o.k; i++) s += stack[stack.length - i].values[c] ?? 0; return o.kind === 'sum' ? s : (stack[stack.length - 1 - o.k].values[c] ?? 0) - s; };
    let best = null;
    for (const o of options) {
      const good = used.filter((c) => Math.abs(expected(o, c) - row.values[c]) <= tolerance + 1e-6), real = good.filter((c) => row.values[c] !== 0).length;
      if (!best || real > best.real) best = { ...o, good, real };
    }
    let take = best && best.real ? best : null;
    const failing = take ? used.filter((c) => !take.good.includes(c)) : [];
    if (take && failing.length && (take.real < failing.length || (take.kind === 'sum' && take.k === 1 && natural !== 1))) take = null;
    if (take) checked += used.length;
    if (take) for (const c of failing) wrong.push({ row, column: table.columns[c], shown: row.values[c], expected: AT.round(expected(take, c)), sure: true });
    else {
      // Nothing fits any column. If the lines above come close, call it an error; otherwise say it couldn't be confirmed.
      const guess = natural >= 2 ? { kind: 'sum', k: natural } : stack.length >= 2 && stack.slice(-2).every((x) => x.total) ? { kind: 'sum', k: 2 } : null;
      const close = guess && /\btotal/i.test(row.label) && used.every((c) => { const e = expected(guess, c); return e !== 0 && Math.abs(e - row.values[c]) <= Math.abs(e) * 0.25; });
      if (close) checked += used.length;
      if (close) for (const c of used) wrong.push({ row, column: table.columns[c], shown: row.values[c], expected: AT.round(expected(guess, c)), sure: false });
      else unsure.push({ table: table.title, label: row.label || 'Total with no label', value: row.values[used[0]] });
      take = guess ?? { kind: 'sum', k: Math.min(1, stack.length) };
    }
    const drop = take.k + (take.kind === 'less' ? 1 : 0);
    // Keep earlier totals that this one didn't use, so a later total can still find them.
    stack = stack.slice(0, stack.length - drop);
    stack.push({ ...entry, total: true });
  }
  return { wrong, unsure, checked, width: n };
};

/** Check that columns add across to their Total column, where the table is built that way. */
const crossCast = (table, tolerance) => {
  const out = { wrong: [], checked: 0 }, cols = table.columns;
  cols.forEach((col, t) => {
    if (!col.total) return;
    const left = [], right = [];
    for (let i = t - 1; i >= 0 && !cols[i].total; i--) if (cols[i].year === col.year) left.push(i);
    for (let i = t + 1; i < cols.length && !cols[i].total; i++) if (cols[i].year === col.year) right.push(i);
    let best = null;
    for (const side of [left, right]) {
      if (side.length < 2) continue;
      const rows = table.rows.filter((r) => r.values[t] != null && side.some((i) => r.values[i] != null));
      const bad = rows.filter((r) => Math.abs(side.reduce((a, i) => a + (r.values[i] ?? 0), 0) - r.values[t]) > tolerance + 1e-6);
      if (!best || bad.length < best.bad.length) best = { side, rows, bad };
    }
    if (!best || best.rows.length < 2 || best.bad.length > best.rows.length * 0.4) return;
    out.checked += best.rows.length;
    for (const row of best.bad) out.wrong.push({ row, column: col, shown: row.values[t], expected: AT.round(best.side.reduce((a, i) => a + (row.values[i] ?? 0), 0)) });
  });
  return out;
};

/** Pair the tables of two versions of a report by the labels they share. */
const pairTables = (a, b) => {
  const scores = [];
  for (const x of a) for (const y of b) {
    let both = 0;
    for (const l of x.labels) if (y.labels.has(l)) both++;
    const score = both / (x.labels.size + y.labels.size - both || 1) + (x.face && x.face === y.face ? 0.5 : 0) + (x.note && x.note === y.note ? 0.2 : 0);
    if (both && score >= 0.4) scores.push({ x, y, score });
  }
  scores.sort((p, q) => q.score - p.score || Math.abs(p.x.index - p.y.index) - Math.abs(q.x.index - q.y.index));
  const pairs = new Map(), taken = new Set();
  for (const s of scores) if (!pairs.has(s.x) && !taken.has(s.y)) { pairs.set(s.x, s.y); taken.add(s.y); }
  return pairs;
};
const sameColumn = (table, col, year = col.year) => {
  const bare = (c) => AT.norm(c.name.replace(/\b(?:19|20)\d\d(?:\s*[–/-]\s*\d\d)?\b/g, ''));
  return table.columns.findIndex((c) => c.year === year && bare(c) === bare(col));
};

const LEFTOVER = [
  [/Error!\s*(?:Reference source|Bookmark|No text)[^.]*\.?/gi, 'a broken cross-reference'], [/#(?:REF!|N\/A|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!)/g, 'an Excel error'], [/(?<![A-Za-z0-9])X{2,}(?![A-Za-z0-9])/g, 'placeholder letters'],
  [/\$\s?X+(?![A-Za-z])/g, 'a placeholder amount'], [/\b20X[X\d]\b/gi, 'a placeholder year'], [/\[[^\]]{0,80}(?:insert|tbc|tba|confirm|update|xx|amount|date|name)[^\]]{0,80}\]/gi, 'text in square brackets'], [/<<[^>]{0,80}>>/g, 'a merge field'], [/\?{2,}/g, 'question marks'],
];

AT.tool({
  id: 'draft', rank: 3, name: 'Draft report check', short: 'Draft report',
  purpose: 'Adds up every total, ties notes to the statements, compares last year’s column with the signed report, and shows what changed since the last draft.',
  evidence: { text: '88 of 191 New South Wales agencies sent auditors three or more versions of their financial statements.', source: 'Audit Office of NSW, State agencies 2026', url: 'https://www.audit.nsw.gov.au/sites/default/files/documents/Tabling%20report%20-%20State%20agencies%202026.pdf' },
  area: 'Disclosure',
  standards: ['ASA 330', 'ASA 510', 'ASA 710', 'AASB 101'],
  objective: 'Establish whether the draft financial report adds up, agrees with itself and with last year’s signed report, and is free of leftover text.',
  inputs: [
    { id: 'draft', name: 'Draft report', kind: 'document', required: true, help: 'A Word file, an Excel workbook, or pasted text. The app can’t read PDF files.' },
    { id: 'signed', name: 'Last year’s signed report', kind: 'document' },
    { id: 'previous', name: 'Previous draft', kind: 'document' },
  ],
  settings: [
    { id: 'balance', name: 'Balance date', type: 'date', value: (e) => e.balance },
    { id: 'tolerance', name: 'Rounding tolerance', type: 'number', value: 1, help: 'In the units the report uses.' },
    { id: 'leftover', name: 'Leftover words to look for', type: 'text', value: 'TBC, TBA, TBD, to be confirmed, to be advised, to be updated, lorem ipsum, placeholder' },
  ],
  rules: {
    cast: { name: 'Total doesn’t add up', how: 'Each total is compared with the lines, subtotals or earlier totals it is built from, in every column.', next: 'Add it by hand, then ask which line or total is wrong.' },
    cross: { name: 'Row doesn’t add across', how: 'Where a table has a Total column, each row is added across.', next: 'Find which column is wrong and check the same column’s total.' },
    note: { name: 'Note doesn’t agree with the statement', how: 'Each amount on a statement with a note number is looked for in that note.', next: 'Agree both to the trial balance.' },
    signed: { name: 'Last year’s column differs from the signed report', how: 'Last year’s amounts are compared line by line with last year’s signed report.', next: 'Check whether the change is disclosed. A corrected error needs an AASB 108 note.' },
    relation: { name: 'Statements don’t agree with each other', how: 'Assets less liabilities = net assets = equity; closing cash and the year’s result agree wherever they appear.', next: 'Trace both amounts to the trial balance.' },
    leftover: { name: 'Leftover text', how: 'The text, tables, headers and footers are searched for placeholders, broken references and Excel errors.', next: 'Send the list to the agency with the page references.' },
    year: { name: 'Wrong year', how: 'Headings, headers, footers and column headings are checked against the balance date.', next: 'Check whether the figures under it are also last year’s.' },
  },
  limits: ['It doesn’t check whether required disclosures are present or worded properly.', 'It lists totals it couldn’t work out instead of guessing. Check those by hand.', 'It can’t read PDF files or tables that are pictures.'],
  checklist: ['The report has been read in full by someone who knows the entity.', 'A disclosure checklist for the right reporting tier is complete.', 'Totals the app couldn’t confirm have been added by hand.'],

  run({ data, set }, out) {
    const report = AT.readReport(data.draft), { tables, text } = report, tol = set.tolerance, year = Number(set.balance.slice(0, 4)), n = (v) => AT.fmt.number(v);
    const unsure = [], unmatched = [];
    let casts = 0, ties = 0;
    if (!tables.length) out.note('The app found no tables with amounts in this file. If the report was converted from a PDF, its tables may have come through as text.');
    for (const t of tables) {
      const c = castTable(t, tol), x = crossCast(t, tol);
      casts += c.checked; unsure.push(...c.unsure);
      out.ran('cast', c.checked); out.ran('cross', x.checked);
      for (const w of c.wrong) { const why = AT.explainDifference(w.shown, w.expected); out.flag('cast', `${t.title} · ${w.row.label || 'Total with no label'} · ${w.column.name}`, `Shows ${n(w.shown)}. ${w.sure ? 'It should be' : 'The lines above it come to'} ${n(w.expected)}, a difference of ${n(w.shown - w.expected)}.${why ? ` ${why}` : ''}`, null); }
      for (const w of x.wrong) out.flag('cross', `${t.title} · ${w.row.label || 'Row with no label'} · ${w.column.name}`, `Shows ${n(w.shown)}. The columns add to ${n(w.expected)}, a difference of ${n(w.shown - w.expected)}.`, null);
    }

    // Notes to statements
    const inNote = (ref) => tables.filter((t) => t.note && (t.note === ref || t.note.startsWith(`${ref}.`)));
    for (const t of tables.filter((x) => x.face)) for (const row of t.rows) {
      if (!row.notes.length) continue;
      const found = row.notes.flatMap(inNote);
      if (!found.length) { unmatched.push({ line: row.label, table: t.title, note: row.notes.join(', '), why: 'No table with amounts in that note' }); continue; }
      t.columns.forEach((col, c) => {
        const v = row.values[c];
        if (v == null || v === 0) return;
        const options = found.flatMap((f) => f.rows.flatMap((r) => f.columns.map((k, i) => ({ f, r, k, v: r.values[i] })))).filter((o) => o.v != null && (o.k.year == null || col.year == null || o.k.year === col.year));
        if (!options.length) { unmatched.push({ line: `${row.label}, ${col.name}`, table: t.title, note: row.notes.join(', '), why: 'The note has no column for that year' }); return; }
        const agrees = options.some((o) => Math.abs(Math.abs(o.v) - Math.abs(v)) <= 1e-6);
        // A movement table with no year in its headings is taken as this year's, so it can't disprove last year's amount.
        if (!agrees && col.year < year && options.every((o) => o.k.year == null)) { unmatched.push({ line: `${row.label}, ${col.name}`, table: t.title, note: row.notes.join(', '), why: 'The note’s table doesn’t say which year it covers' }); return; }
        out.ran('note', 1); ties++;
        if (agrees) return;
        // Not there. The likeliest partner is the note's line that agrees in the other year, or else its closest total.
        const other = t.columns.map((k, i) => (i !== c ? row.values[i] : null)).filter((x) => x);
        const partner = options.filter((o) => o.r.values.some((x) => x != null && other.some((y) => Math.abs(Math.abs(x) - Math.abs(y)) <= 1e-6)))[0] ?? options.filter((o) => o.r.kind === 'total').sort((a, b) => Math.abs(Math.abs(a.v) - Math.abs(v)) - Math.abs(Math.abs(b.v) - Math.abs(v)))[0] ?? options.sort((a, b) => Math.abs(Math.abs(a.v) - Math.abs(v)) - Math.abs(Math.abs(b.v) - Math.abs(v)))[0];
        const why = AT.explainDifference(Math.abs(v), Math.abs(partner.v));
        out.flag('note', `${t.title} · ${row.label} · ${col.name}`, `The statement shows ${n(v)}. ${partner.f.title} shows ${n(partner.v)}${partner.r.label ? ` for ${AT.quote(partner.r.label)}` : ''}, a difference of ${n(Math.abs(v) - Math.abs(partner.v))}.${why ? ` ${why}` : ''}`, null);
      });
    }
    if (!ties) out.skip('note', 'No statement in this file has a note column that leads to a table');

    // Last year's column
    if (data.signed) {
      const signed = AT.readReport(data.signed).tables, pairs = pairTables(tables, signed);
      let missing = 0;
      for (const [t, s] of pairs) {
        const other = new Map(s.rows.map((r) => [r.key, r]));
        t.columns.forEach((col, c) => {
          const at = col.year === year - 1 ? sameColumn(s, col) : col.year == null ? sameColumn(s, col, null) : -1;
          if (at < 0) return;
          for (const row of t.rows) {
            const v = row.values[c];
            if (v == null) continue;
            // In a table without year columns, only a line that names its own year can be compared.
            if (col.year == null && !(yearIn(row.label) && yearIn(row.label) < year)) continue;
            const r = other.get(row.key);
            if (!r || r.values[at] == null) { missing++; continue; }
            out.ran('signed', 1);
            if (Math.abs(r.values[at] - v) > 1e-6) out.flag('signed', `${t.title} · ${row.label || 'Total with no label'} · ${col.name}`, `Shows ${n(v)}. The signed report shows ${n(r.values[at])}, a difference of ${n(v - r.values[at])}.`, null);
          }
        });
      }
      if (missing) out.note(`${AT.plural(missing, 'amount')} in last year’s column ${missing === 1 ? 'has' : 'have'} no matching line in the signed report. New or renamed lines cause this.`);
      const lost = tables.filter((t) => !pairs.has(t) && t.columns.some((c) => c.year === year - 1));
      if (lost.length) out.note(`These tables have no match in the signed report: ${lost.map((t) => t.title).join('; ')}.`);
    }
    out.skip('signed', data.signed ? 'No table in this file could be matched to the signed report' : 'Needs last year’s signed report');

    // Relationships between statements
    const face = (k) => tables.filter((t) => t.face === k);
    const find = (k, re, y, last = false) => { for (const t of face(k)) { const c = t.columns.findIndex((x) => x.year === y); if (c < 0) continue; const rows = t.rows.filter((r) => re.test(r.label) && r.values[c] != null); if (rows.length) return (last ? rows[rows.length - 1] : rows[0]).values[c]; } return null; };
    const relate = (name, a, b, words) => { if (a == null || b == null) return; out.ran('relation', 1); if (Math.abs(a - b) > tol) { const why = AT.explainDifference(a, b); out.flag('relation', name, `${words(n(a), n(b))} The difference is ${n(a - b)}.${why ? ` ${why}` : ''}`, null); } };
    const NET = /^net (?:assets|liabilities|worth)/i, EQUITY = /^total (?:equity|net worth)/i, RESULT = /^(?:net result|(?:total )?comprehensive result|\(?(?:surplus|deficit)\b.*(?:for the year|\/))/i, CASH = /^cash and (?:cash equivalents|deposits)(?! at )/i;
    for (const y of [year, year - 1]) {
      const ta = find('balance', /^total assets/i, y), tl = find('balance', /^total liabilities/i, y), na = find('balance', NET, y), te = find('balance', EQUITY, y);
      if (ta != null && tl != null) relate(`Net assets, ${y}`, na, AT.round(ta - tl), (a, b) => `Net assets are ${a}, but total assets less total liabilities is ${b}.`);
      relate(`Net assets and equity, ${y}`, na, te, (a, b) => `Net assets are ${a} and total equity is ${b}.`);
      relate(`Closing cash, ${y}`, find('cash', /^cash and cash equivalents at (?:the )?end/i, y), find('balance', CASH, y), (a, b) => `The cash flow statement ends at ${a}. The balance sheet shows ${b}.`);
      if (y === year) relate(`Opening cash, ${y}`, find('cash', /^cash and cash equivalents at (?:the )?(?:beginning|start)/i, y), find('cash', /^cash and cash equivalents at (?:the )?end/i, y - 1), (a, b) => `Cash opens at ${a}, but last year closed at ${b}.`);
    }
    for (const t of face('equity')) {
      const c = t.columns.findIndex((x) => x.total);
      if (c < 0) continue;
      const ends = t.rows.filter((r) => /^(?:balance|closing balance|equity)?\s*(?:as )?at (?:the )?(?:end|30 june|31 december)/i.test(r.label) && r.values[c] != null && !(yearIn(r.label) && yearIn(r.label) !== year));
      const first = t.rows.findIndex((r) => yearIn(r.label) === year || r.kind === 'heading' && yearIn(r.label) === year);
      const end = first >= 0 && t.rows[first].kind === 'heading' ? t.rows.slice(first).find((r) => ends.includes(r)) : ends[ends.length - 1];
      if (end) relate(`Closing equity, ${year}`, end.values[c], find('balance', EQUITY, year), (a, b) => `The statement of changes in equity ends at ${a}. The balance sheet shows ${b}.`);
      const block = first >= 0 && t.rows[first].kind === 'heading' ? t.rows.slice(first) : t.rows.slice(-Math.ceil(t.rows.length / 2));
      const res = block.find((r) => RESULT.test(r.label) && r.values[c] != null);
      if (res) { const label = AT.norm(res.label), op = face('operating').flatMap((o) => { const k = o.columns.findIndex((x) => x.year === year); return k < 0 ? [] : o.rows.filter((r) => RESULT.test(r.label) && r.values[k] != null).map((r) => [AT.norm(r.label), r.values[k]]); }); const match = op.find(([l]) => l === label) ?? op[0]; if (match) relate(`Result for the year, ${year}`, res.values[c], match[1], (a, b) => `The statement of changes in equity shows ${a}. The operating statement shows ${b}.`); }
    }
    out.skip('relation', 'The app didn’t find a balance sheet with the usual line names');

    // Leftover text and wrong years
    out.ran('leftover', text.length);
    const phrases = AT.list(set.leftover);
    for (const p of text) {
      const hits = [];
      for (const [re, what] of LEFTOVER) for (const m of p.text.matchAll(re)) hits.push([m[0], what]);
      for (const h of AT.findPhrases(p.text, phrases)) if (!hits.some(([x]) => x.toLowerCase().includes(h.phrase.toLowerCase()))) hits.push([h.phrase, 'a placeholder']);
      if (hits.length) out.flag('leftover', p.where, `${p.cell ? 'A table cell' : 'The text'} has ${hits.map(([x, what]) => `${what}, “${x}”`).join(' and ')}${p.cell && p.text === hits[0][0] ? '' : `, in ${AT.quote(p.text)}`}.`, null);
    }
    out.ran('year', text.filter((p) => !p.cell).length + tables.length);
    for (const p of text) {
      if (p.cell) continue;
      const years = [...p.text.matchAll(/(?:year (?:ended|ending)|as at|annual report)[^.;]{0,24}?\b(20\d\d)(?:\s*[–/-]\s*(\d\d))?\b/gi)].map((m) => (m[2] ? 2000 + Number(m[2]) : Number(m[1])));
      if (!years.length || years.includes(year)) continue;
      if (p.heading || p.margin || (/year (?:ended|ending)/i.test(p.text) && years.every((y) => y < year - 1))) out.flag('year', p.where, `${AT.quote(p.text)} doesn’t mention ${year}.`, null);
    }
    for (const t of tables) { const ys = [...new Set(t.columns.map((c) => c.year).filter(Boolean))]; if (ys.length && !ys.includes(year) && Math.max(...ys) === year - 1) out.flag('year', t.title, `The columns are headed ${ys.sort((a, b) => b - a).join(' and ')}. This report is for ${year}.`, null); }

    // What changed since the last draft
    if (data.previous) {
      const old = AT.readReport(data.previous).tables, pairs = pairTables(tables, old), changes = [];
      for (const [t, s] of pairs) {
        const other = new Map(s.rows.map((r) => [r.key, r])), here = new Set(t.rows.map((r) => r.key));
        t.columns.forEach((col, c) => {
          const at = sameColumn(s, col);
          if (at < 0) return;
          for (const row of t.rows) { const r = other.get(row.key), a = r ? r.values[at] : null, b = row.values[c]; if (a === b || (a == null && b == null)) continue; changes.push({ table: t.title, line: row.label || 'Total with no label', column: col.name, before: a, after: b, change: a != null && b != null ? AT.round(b - a) : null, what: r ? 'Changed' : 'New line' }); }
          for (const r of s.rows) if (!here.has(r.key) && r.values[at] != null) changes.push({ table: t.title, line: r.label || 'Total with no label', column: col.name, before: r.values[at], after: null, change: null, what: 'Removed line' });
        });
      }
      out.metric('Amounts changed since the previous draft', changes.length);
      out.table('changes', 'What changed since the previous draft', [{ id: 'table', name: 'Statement or note', under: 'line' }, { id: 'line', name: 'Line' }, { id: 'column', name: 'Column' }, { id: 'before', name: 'Before', type: 'number' }, { id: 'after', name: 'After', type: 'number' }, { id: 'change', name: 'Change', type: 'number' }, { id: 'what', name: 'What happened' }], changes, { sheet: 'Changes since last draft', empty: 'No amounts changed.' });
    }
    out.result.metrics.unshift({ label: 'Tables read', value: tables.length, kind: 'count', note: '' }, { label: 'Totals checked', value: casts, kind: 'count', note: '' }, { label: 'Amounts tied to notes', value: ties, kind: 'count', note: '' });
    out.table('unsure', 'Totals the app couldn’t confirm', [{ id: 'table', name: 'Statement or note' }, { id: 'label', name: 'Line' }, { id: 'value', name: 'Amount shown', type: 'number' }], unsure, { empty: 'Every total was confirmed or listed as an exception.' });
    out.table('unmatched', 'Note references that couldn’t be tested', [{ id: 'table', name: 'Statement' }, { id: 'line', name: 'Line' }, { id: 'note', name: 'Note' }, { id: 'why', name: 'Reason' }], unmatched, { sheet: 'Notes not tested', empty: 'Every note reference led to a table.' });
  },

  sample() {
    const f = (v) => (v === '' || v == null ? '' : v === 0 ? '–' : v < 0 ? `(${AT.fmt.count(-v)})` : AT.fmt.count(v)), unit = '$’000';
    const p = (text, heading = false, where) => ({ type: 'p', text, ...(heading ? { heading } : {}), ...(where ? { where } : {}) });
    const build = (y, k) => {
      // k picks the two columns: 0 is this year, 1 last year, 2 the year before.
      const pick = (v) => [v[k], v[k + 1] ?? AT.round((v[k] ?? 0) * 0.96, 0)];
      const two = (rows, withNote) => ({ type: 'table', rows: [withNote ? ['', 'Note', String(y), String(y - 1)] : ['', String(y), String(y - 1)], withNote ? ['', '', unit, unit] : ['', unit, unit], ...rows.map((r) => (r.length === 1 ? [r[0]] : withNote ? [r[0], r[1], ...pick(r[2]).map(f)] : [r[0], ...pick(r[1]).map(f)]))] });
      const head = (name, line) => [p(name, true), p(line)];
      const ended = `For the year ended 30 June ${y}`;
      const equity = [[1146794, 528444, 600850, 17500], [-14904, -14904, 0, 0], [21300, 0, 21300, 0], [0, -900, 0, 900], [1153190, 512640, 622150, 18400]], equityNow = [[1153190, 512640, 622150, 18400], [4410, 4410, 0, 0], [40220, 0, 40220, 0], [0, -1250, 0, 1250], [1197820, 515800, 662370, 19650]];
      const eq = (q, yy) => [[String(yy)], ...['Balance at beginning of the financial year', 'Surplus/(deficit) for the year', 'Net asset revaluation increment', 'Transfers to other reserves', 'Balance at end of the financial year'].map((l, i) => [l, ...q[i].map(f)])];
      return [
        p('Example Shire Council', true), p(`Annual Financial Report ${ended.toLowerCase()}`, true),
        ...head('Comprehensive Income Statement', ended),
        two([['Income'], ['Rates and charges', '3.1', [71900, 69400]], ['Statutory fees and fines', '3.2', [4820, 4610]], ['User fees', '3.3', [11360, 10980]], ['Grants, operating', '3.4', [31240, 22870]], ['Grants, capital', '3.4', [12650, 13180]], ['Contributions, monetary', '3.5', [5230, 5040]], ['Contributions, non-monetary', '3.5', [14800, 0]], ['Interest and other income', '', [2410, 2290]], ['Total income', '', [154410, 128370]], ['Expenses'], ['Employee costs', '4.1', [62480, 59900]], ['Materials and services', '4.2', [61725, 58270]], ['Depreciation', '4.3', [24900, 24100]], ['Allowance for impairment losses', '', [285, 262]], ['Borrowing costs', '', [610, 742]], ['Total expenses', '', [150000, 143274]], ['Surplus/(deficit) for the year', '', [4410, -14904]], ['Other comprehensive income'], ['Net asset revaluation increment', '6.1', [40220, 21300]], ['Total other comprehensive income', '', [40220, 21300]], ['Total comprehensive result', '', [44630, 6396]]], true),
        ...head('Balance Sheet', `As at 30 June ${y}`),
        two([['Assets'], ['Current assets'], ['Cash and cash equivalents', '5.1', [38700, 36900]], ['Trade and other receivables', '5.2', [14950, 14100]], ['Other financial assets', '5.1', [10550, 10200]], ['Assets held for sale', '', [0, 2860]], ['Total current assets', '', [64200, 64060]], ['Non-current assets'], ['Property, infrastructure, plant and equipment', '6.1', [1184000, 1139000]], ['Total non-current assets', '', [1184000, 1139000]], ['Total assets', '', [1248200, 1203060]], ['Liabilities'], ['Current liabilities'], ['Trade and other payables', '5.3', [12880, 12350]], ['Trust funds and deposits', '', [5340, 5120]], ['Provisions', '5.5', [9680, 9300]], ['Interest-bearing liabilities', '5.4', [800, 800]], ['Total current liabilities', '', [28700, 27570]], ['Non-current liabilities'], ['Provisions', '5.5', [10680, 10500]], ['Interest-bearing liabilities', '5.4', [11000, 11800]], ['Total non-current liabilities', '', [21680, 22300]], ['Total liabilities', '', [50380, 49870]], ['Net assets', '', [1197820, 1153190]], ['Equity'], ['Accumulated surplus', '', [515800, 512640]], ['Reserves', '9.1', [682020, 640550]], ['Total equity', '', [1197820, 1153190]]], true),
        ...head('Statement of Changes in Equity', ended),
        { type: 'table', rows: [['', 'Total', 'Accumulated surplus', 'Revaluation reserve', 'Other reserves'], ['', unit, unit, unit, unit], ...(k === 0 ? [...eq(equityNow, y), ...eq(equity, y - 1)] : eq(equity, y))] },
        ...head('Statement of Cash Flows', ended),
        two([['Cash flows from operating activities'], ['Rates and charges', '', [71050, 68900]], ['Fees and fines', '', [15980, 15400]], ['Grants, operating', '', [31100, 22700]], ['Grants, capital', '', [12400, 13100]], ['Contributions, monetary', '', [5230, 5040]], ['Interest received', '', [2380, 2250]], ['Trust funds and deposits', '', [220, 180]], ['Employee costs', '', [-61920, -59300]], ['Materials and services', '', [-62050, -58000]], ['Net cash provided by operating activities', '8.2', [14390, 10270]], ['Cash flows from investing activities'], ['Payments for property, infrastructure, plant and equipment', '', [-13840, -8758]], ['Proceeds from sale of property', '', [3010, 1680]], ['Payments for other financial assets', '', [-350, -150]], ['Net cash used in investing activities', '', [-11180, -7228]], ['Cash flows from financing activities'], ['Finance costs', '', [-610, -742]], ['Repayment of borrowings', '', [-800, -800]], ['Net cash used in financing activities', '', [-1410, -1542]], ['Net increase in cash and cash equivalents', '', [1800, 1500]], ['Cash and cash equivalents at the beginning of the financial year', '', [36900, 35400]], ['Cash and cash equivalents at the end of the financial year', '5.1', [38700, 36900]]], true),
        p('Notes to the Financial Report', true),
        p('1 Overview', true), p('The financial report is a general purpose financial report that has been prepared in accordance with Australian Accounting Standards and the Local Government Act 2020.'),
        p('3.1 Rates and charges', true), two([['General rates', [52380, 50640]], ['Municipal charge', [5120, 4980]], ['Waste management charge', [13640, 13080]], ['Supplementary rates', [410, 372]], ['Interest on rates and charges', [350, 328]], ['Total rates and charges', [71900, 69400]]]),
        p('3.2 Statutory fees and fines', true), two([['Town planning fees', [1610, 1540]], ['Building permits', [980, 935]], ['Infringements and costs', [1420, 1370]], ['Land information certificates', [810, 765]], ['Total statutory fees and fines', [4820, 4610]]]),
        p('3.3 User fees', true), two([['Aged and health services', [2140, 2090]], ['Leisure centres', [5320, 5110]], ['Child care', [2380, 2310]], ['Other fees', [1520, 1470]], ['Total user fees', [11360, 10980]]]),
        p('3.4 Funding from other levels of government', true), two([['Operating grants'], ['Financial assistance grants', [21900, 14100]], ['Libraries', [1240, 1205]], ['Aged care', [3420, 3310]], ['Kindergartens', [2980, 2795]], ['Other', [1700, 1460]], ['Total operating grants', [31240, 22870]], ['Capital grants'], ['Roads to recovery', [3900, 3650]], ['Buildings', [5250, 6180]], ['Other', [3500, 3350]], ['Total capital grants', [12650, 13180]]]),
        p('3.5 Contributions', true), two([['Monetary', [5230, 5040]], ['Non-monetary', [14800, 0]], ['Total contributions', [20030, 5040]]]),
        p('4.1 Employee costs', true), two([['Wages and salaries', [50310, 48420]], ['Superannuation', [6037, 5568]], ['Annual leave and long service leave', [5120, 4950]], ['WorkCover', [1013, 962]], ['Total employee costs', [62480, 59900]]]),
        p('4.2 Materials and services', true), two([['Contract payments', [48320, 46750]], ['Consultants', [3480, 1890]], ['Utilities', [4145, 3980]], ['Insurance', [2180, 2180]], ['Other', [3600, 3470]], ['Total materials and services', [61725, 58270]]]),
        p('4.3 Depreciation', true), two([['Property', [4610, 4480]], ['Plant and equipment', [2870, 2790]], ['Infrastructure', [17420, 16830]], ['Total depreciation', [24900, 24100]]]),
        p('5.1 Financial assets', true), two([['Cash on hand', [12, 12]], ['Cash at bank', [18688, 16888]], ['Term deposits', [20000, 20000]], ['Total cash and cash equivalents', [38700, 36900]], ['Term deposits over 3 months', [10550, 10200]], ['Total other financial assets', [10550, 10200]]]),
        p('5.2 Trade and other receivables', true), two([['Rates debtors', [8775, 8120]], ['Other debtors', [6695, 6410]], ['Allowance for impairment losses', [-520, -430]], ['Total trade and other receivables', [14950, 14100]]]),
        p('5.3 Payables', true), two([['Trade payables', [8410, 8120]], ['Accrued expenses', [4470, 4230]], ['Total trade and other payables', [12880, 12350]]]),
        p('5.4 Interest-bearing liabilities', true), two([['Current', [800, 800]], ['Non-current', [11000, 11800]], ['Total interest-bearing liabilities', [11800, 12600]]]),
        p('5.5 Provisions', true), two([['Current'], ['Annual leave', [5180, 4990]], ['Long service leave', [4500, 4310]], ['Total current provisions', [9680, 9300]], ['Non-current'], ['Long service leave', [4280, 4100]], ['Landfill rehabilitation', [6400, 6400]], ['Total non-current provisions', [10680, 10500]]]),
        p('6.1 Property, infrastructure, plant and equipment', true), ...(k === 0 ? [{ type: 'table', rows: [['', 'Land', 'Buildings', 'Plant and equipment', 'Infrastructure', 'Work in progress', 'Total'], ['', unit, unit, unit, unit, unit, unit], ...[['Carrying amount at 1 July 2025', 512000, 148300, 21400, 452600, 4700, 1139000], ['Additions', 0, 1980, 3400, 8120, 1380, 14880], ['Contributed assets', 5200, 0, 0, 9600, 0, 14800], ['Revaluation', 18400, 6120, 0, 15700, 0, 40220], ['Depreciation', 0, -4610, -2870, -17420, 0, -24900], ['Carrying amount at end of the year', 535600, 151790, 21930, 468600, 6080, 1184000]].map((r) => [r[0], ...r.slice(1).map(f)])] }] : [two([['Property, infrastructure, plant and equipment', [1184000, 1139000]], ['Revaluation increment', [40220, 21300]]])]),
        p('Land and buildings were valued as at 30 June 2024 by a qualified independent valuer.'),
        p('8.2 Reconciliation of cash flows from operating activities to surplus/(deficit)', true), two([['Surplus/(deficit) for the year', [4410, -14904]], ['Depreciation', [24900, 24100]], ['Contributions, non-monetary', [-14800, 0]], ['(Profit)/loss on disposal', [-150, 96]], ['Borrowing costs', [610, 742]], ['Movement in receivables', [-850, -620]], ['Movement in payables', [530, 410]], ['Accrued capital works in payables', [-1040, 0]], ['Movement in trust funds', [220, 180]], ['Movement in provisions', [560, 266]], ['Net cash provided by operating activities', [14390, 10270]]]),
        p('9.1 Reserves', true), two([['Revaluation reserve', [662370, 622150]], ['Other reserves', [19650, 18400]], ['Total reserves', [682020, 640550]]]),
        p('9.4 Events occurring after balance date', true), p('No matters have occurred after balance date that require disclosure in the financial report.'),
        p(`Example Shire Council · Financial Report ${y - 1}–${String(y).slice(2)}`, false, 'footer'),
      ];
    };
    const signed = build(2025, 1), previous = build(2026, 0), draft = build(2026, 0);
    const change = (doc, title, label, column, value) => {
      let i = doc.findIndex((b) => b.type === 'p' && b.text === title);
      while (doc[i].type !== 'table') i++;
      const row = doc[i].rows.find((r) => r[0] === label);
      row[row.length - 2 + column] = typeof value === 'number' ? f(value) : value;
    };
    const say = (doc, from, to) => { doc[doc.findIndex((b) => b.type === 'p' && b.text === from)].text = to; };
    // Planted in the draft
    change(draft, '3.4 Funding from other levels of government', 'Other', 0, 1600);                          // total doesn't add up
    change(draft, '4.3 Depreciation', 'Infrastructure', 0, 16610); change(draft, '4.3 Depreciation', 'Total depreciation', 0, 24090); // note differs from the statement
    change(draft, '5.3 Payables', 'Trade payables', 1, 8210); change(draft, '5.3 Payables', 'Accrued expenses', 1, 4140);             // last year changed
    change(draft, '6.1 Property, infrastructure, plant and equipment', 'Contributed assets', 1, 14080);      // doesn't add across, or down
    change(draft, 'Balance Sheet', 'Reserves', 0, 682002); change(draft, 'Balance Sheet', 'Total equity', 0, 1197802); // equity isn't net assets
    say(draft, 'No matters have occurred after balance date that require disclosure in the financial report.', 'On [insert date] the Council resolved to sell the former depot. Refer to Error! Reference source not found.');
    change(draft, '3.3 User fees', 'Child care', 1, 'TBC');
    const cash = draft.findIndex((b) => b.text === 'Statement of Cash Flows'); draft[cash + 1].text = 'For the year ended 30 June 2025';
    // The earlier draft had different contract payments
    change(previous, '4.2 Materials and services', 'Contract payments', 0, 47910); change(previous, '4.2 Materials and services', 'Total materials and services', 0, 61315);
    change(previous, 'Comprehensive Income Statement', 'Materials and services', 0, 61315);
    return {
      inputs: { draft: { name: 'draft-financial-report-v3.docx (made up)', document: { blocks: draft } }, signed: { name: 'signed-financial-report-2024-25.docx (made up)', document: { blocks: signed } }, previous: { name: 'draft-financial-report-v2.docx (made up)', document: { blocks: previous } } },
      planted: {
        cast: ['Note 3.4 Funding from other levels of government · Total operating grants · 2026', 'Note 3.3 User fees · Total user fees · 2025', 'Note 6.1 Property, infrastructure, plant and equipment · Carrying amount at end of the year · Total'],
        cross: ['Note 6.1 Property, infrastructure, plant and equipment · Contributed assets'], note: ['Comprehensive Income Statement · Depreciation · 2026', 'Balance Sheet · Reserves · 2026'],
        signed: ['Note 5.3 Payables · Trade payables', 'Note 5.3 Payables · Accrued expenses'], relation: ['Net assets and equity, 2026', 'Closing equity, 2026'], leftover: ['Note 9.4', 'Note 3.3'], year: ['Statement of Cash Flows'],
      },
    };
  },
});
