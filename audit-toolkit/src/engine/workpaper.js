// The record every tool keeps, whichever tool it is: the files used, whether
// their totals agree to the ledger, the rules and settings, what was found,
// what the auditor decided, the conclusion and the sign-offs (ASA 230). The
// same record is shown on screen, printed and exported to Excel.

AT.VERSION = '1.0';

AT.RESPONSES = { open: 'To clear', explained: 'Explained', error: 'Error' };
AT.ERROR_TYPES = { factual: 'Factual', judgemental: 'Judgemental', projected: 'Projected' };
AT.AREAS = ['Assets', 'Liabilities', 'Income', 'Expenses', 'Equity', 'Disclosure', 'Performance statement'];
AT.RULE_STATES = { found: 'Exceptions', clear: 'No exceptions', skipped: 'Not run' };

AT.newToolState = () => ({ inputs: {}, settings: {}, entries: {}, result: null, ranAt: '', ranBy: '', ranWith: '', stale: false, responses: {}, checks: {}, conclusion: '', prepared: null, reviewed: null, log: [] });

/** What a response was about. If a later run finds something different, the response no longer counts. */
AT.factsOf = (x) => `${x.detail} [${x.amount ?? ''}]`.slice(0, 4000);

/**
 * The auditor's response to one exception, with sensible starting values. When
 * the facts have changed since, the exception is open again and `was` says what
 * the earlier response was.
 */
AT.responseOf = (st, x) => {
  const start = { status: 'open', note: '', amount: x.amount, type: x.kind === 'projected' ? 'projected' : 'factual', area: x.area ?? '', corrected: false }, given = st.responses[x.key];
  if (!given) return start;
  if (given.status === 'open' || given.about === AT.factsOf(x)) return { ...start, ...given };
  return { ...start, note: given.note, area: given.area, was: given.status };
};

/** Store a response along with the facts it answers. */
AT.respond = (st, x, change) => { const { was, ...now } = AT.responseOf(st, x); st.responses[x.key] = { ...now, ...change, about: AT.factsOf(x) }; };

/** Compare a file's total with the ledger. Either sign counts as agreed, because systems differ on credits. */
AT.agreeToLedger = (input, source, total) => {
  if (!input.total || total == null) return null;
  const name = input.columns.find((c) => c.id === input.total).name, base = { name, total, ledger: source.ledger ?? null, source: source.ledgerSource ?? '', note: source.ledgerNote ?? '' };
  if (source.ledger == null) return { ...base, state: 'none', diff: null };
  const diff = AT.round(total - source.ledger);
  if (Math.abs(diff) < 1) return { ...base, state: 'agrees', diff };
  if (Math.abs(total + source.ledger) < 1) return { ...base, state: 'agrees', diff: 0, flipped: true };
  return { ...base, state: 'differs', diff };
};

/** What is still missing before a workpaper can be signed. */
AT.signBlocks = (tool, st) => {
  const out = [], r = st.result;
  if (!r) return ['Run the checks.'];
  if (st.stale) out.push('Run the checks again. Something changed since the last run.');
  for (const input of tool.inputs) {
    const src = st.inputs[input.id], a = src && r.sources[input.id] ? AT.agreeToLedger(input, src, r.sources[input.id].total) : null;
    if (!a || a.note.trim()) continue;
    if (a.state === 'differs') out.push(`Explain why the ${AT.midSentence(input.name)} doesn’t agree to the ledger.`);
    else if (a.state === 'none' && input.required) out.push(`Enter the ledger total for the ${AT.midSentence(input.name)}, or say why you can’t.`);
  }
  const open = r.exceptions.filter((x) => AT.responseOf(st, x).status === 'open').length, bare = r.exceptions.filter((x) => { const a = AT.responseOf(st, x); return a.status === 'explained' && !a.note.trim(); }).length;
  if (open) out.push(`Clear ${AT.plural(open, 'exception')}.`);
  if (bare) out.push(`Add a note to ${AT.plural(bare, 'explained exception')}.`);
  if (!st.conclusion.trim()) out.push('Write the conclusion.');
  return out;
};

/** Where a tool is up to, for the home page and the menu. */
AT.progressOf = (tool, st) => {
  const r = st?.result, total = r?.exceptions.length ?? 0, open = r ? r.exceptions.filter((x) => AT.responseOf(st, x).status === 'open').length : 0, base = { total, open };
  if (!st || (!r && !Object.keys(st.inputs).length)) return { ...base, id: 'new', label: 'Not started' };
  if (!r) return { ...base, id: 'loaded', label: 'File loaded' };
  if (st.stale) return { ...base, id: 'stale', label: st.prepared ? 'Signed, now out of date' : 'Out of date' };
  if (st.reviewed) return { ...base, id: 'reviewed', label: 'Reviewed' };
  if (st.prepared) return { ...base, id: 'prepared', label: 'Ready for review' };
  if (open) return { ...base, id: 'open', label: `${AT.fmt.count(open)} to clear` };
  return { ...base, id: 'cleared', label: total ? 'Cleared' : 'No exceptions' };
};

// ------------------------------------------------------- summary of errors

/** Every exception marked as an error, across all tools, plus any the auditor added by hand. */
AT.errorList = (app) => [
  ...AT.tools.flatMap((tool) => {
    const st = app.tools[tool.id];
    return (st?.result?.exceptions ?? []).map((x) => ({ x, a: AT.responseOf(st, x) })).filter(({ a }) => a.status === 'error')
      .map(({ x, a }) => ({ id: `${tool.id}|${x.key}`, tool: tool.id, source: tool.short, text: `${tool.rules[x.rule].name}: ${x.ref}`, detail: x.detail, amount: a.amount, type: a.type, area: a.area, corrected: a.corrected, note: a.note }));
  }),
  ...(app.errors ?? []).map((e) => ({ ...e, tool: '', source: 'Added by hand', detail: '' })),
];

/** Uncorrected errors by area, sized against materiality (ASA 450). */
AT.errorTotals = (errors, eng) => {
  const open = errors.filter((e) => !e.corrected), small = open.filter((e) => AT.sizeOf(e.amount, eng) === 'trivial');
  const areas = [...AT.group(open, (e) => e.area || 'No area chosen')].map(([area, list]) => {
    const net = AT.sum(list, (e) => e.amount), gross = AT.sum(list, (e) => Math.abs(e.amount ?? 0));
    return { area, count: list.length, net, gross, share: eng.materiality > 0 ? gross / eng.materiality : null, size: AT.sizeOf(gross, eng) };
  }).sort((a, b) => b.gross - a.gross);
  return { areas, open: open.length, corrected: errors.length - open.length, trivial: small.length, gross: AT.sum(open, (e) => Math.abs(e.amount ?? 0)), net: AT.sum(open, (e) => e.amount), material: areas.some((a) => a.size === 'material') };
};

// ---------------------------------------------------------- the workpaper

const settingText = (s, v) => {
  if (v == null || v === '') return '—';
  if (s.type === 'select') return s.options.find(([id]) => id === v)?.[1] ?? String(v);
  if (s.type === 'yes') return v ? 'Yes' : 'No';
  if (s.type === 'money') return AT.fmt.money(v, v % 1 ? 2 : 0);
  if (s.type === 'pct') return AT.fmt.pct(v, AT.round(v * 100, 4) % 1 ? 2 : 0);
  if (s.type === 'date') return AT.fmt.date(v);
  if (s.type === 'number') return AT.fmt.number(v);
  return AT.lines(v).join('; ');
};

/** The settings a tool ran with: { name, value, start, changed }. */
AT.settingRows = (tool, eng, changes) => {
  const now = AT.settingsOf(tool, eng, changes), start = AT.settingsOf(tool, eng);
  return (tool.settings ?? []).map((s) => ({ id: s.id, name: s.name, value: settingText(s, now[s.id]), start: settingText(s, start[s.id]), changed: changes[s.id] !== undefined && settingText(s, now[s.id]) !== settingText(s, start[s.id]) }));
};

/** The workpaper as plain sections of text, lists and tables. */
AT.paperSections = (tool, st, eng) => {
  const r = st.result, out = [];
  out.push({ id: 'objective', title: 'Objective', text: tool.objective });
  if (!r) return out;
  out.push({ id: 'files', title: 'Files used', columns: [{ name: 'File' }, { name: 'Name and fingerprint' }, { name: 'Rows', type: 'count' }, { name: 'Total ($)', type: 'money', dp: 2 }, { name: 'Ledger ($)', type: 'money', dp: 2 }, { name: 'Difference ($)', type: 'money', dp: 2 }, { name: 'Ledger source and notes' }],
    rows: tool.inputs.filter((i) => st.inputs[i.id]).map((i) => {
      const s = st.inputs[i.id], src = r.sources[i.id] ?? {}, a = AT.agreeToLedger(i, s, src.total);
      const words = [a?.source, a?.flipped ? 'The ledger has the opposite sign.' : '', a?.state === 'none' ? 'Not agreed to the ledger.' : '', a?.note, src.skipped ? `Not used: ${src.skipped}.` : '', ...(src.notes ?? []), ...(s.notes ?? []), src.problemCount ? `${AT.plural(src.problemCount, 'value')} couldn’t be read.` : ''].filter(Boolean);
      return [i.name, `${s.name}${s.sheetName ? `, sheet “${s.sheetName}”` : ''}${s.sha256 ? `\nSHA-256 ${s.sha256}` : ''}`, src.records ?? null, a?.total ?? null, a?.ledger ?? null, a?.diff ?? null, [...new Set(words)].join('\n') || '—'];
    }) });
  out.push({ id: 'settings', title: 'Settings used', columns: [{ name: 'Setting' }, { name: 'Value' }, { name: 'Starting value' }], rows: AT.settingRows(tool, eng, st.settings).map((s) => [s.name, s.value, s.changed ? s.start : 'Not changed']) });
  out.push({ id: 'tests', title: 'Tests', columns: [{ name: 'Test' }, { name: 'How it works', under: true }, { name: 'Tested', type: 'count' }, { name: 'Found', type: 'count' }, { name: 'Amount ($)', type: 'money' }, { name: 'Result' }],
    rows: Object.entries(tool.rules).map(([id, rule]) => { const x = r.rules[id]; return [rule.name, rule.how, x.state === 'skipped' ? null : x.tested, x.state === 'skipped' ? null : x.found, x.amount || null, x.state === 'skipped' ? `Not run. ${x.reason || 'Not needed for this data'}.`.replace(/\.\.$/, '.') : AT.RULE_STATES[x.state]]; }) });
  out.push({ id: 'figures', title: 'Key figures', columns: [{ name: 'Figure' }, { name: 'Value' }, { name: 'Note' }], rows: r.metrics.map((m) => [m.label, AT.show(m.value, m.kind), m.note || '—']) });
  if (r.notes.length) out.push({ id: 'notes', title: 'Notes from the checks', items: r.notes });
  const by = (status) => r.exceptions.filter((x) => AT.responseOf(st, x).status === status), errors = by('error').map((x) => AT.responseOf(st, x));
  out.push({ id: 'exceptions', title: 'Exceptions', columns: [{ name: 'Response' }, { name: 'Number', type: 'count' }, { name: 'Amount ($)', type: 'money' }], rows: [
    ['To clear', by('open').length, AT.sum(by('open'), (x) => Math.abs(x.amount ?? 0)) || null], ['Explained', by('explained').length, AT.sum(by('explained'), (x) => Math.abs(x.amount ?? 0)) || null], ['Errors, corrected', errors.filter((a) => a.corrected).length, AT.sum(errors.filter((a) => a.corrected), (a) => Math.abs(a.amount ?? 0)) || null], ['Errors, not corrected', errors.filter((a) => !a.corrected).length, AT.sum(errors.filter((a) => !a.corrected), (a) => Math.abs(a.amount ?? 0)) || null]] });
  out.push({ id: 'limits', title: 'What the app can’t judge', items: tool.limits });
  return out;
};

const cellStyle = (type, dp) => ({ money: dp === 2 ? 'money2' : 'money', money2: 'money2', count: 'count', number: 'number', pct: 'pct', date: 'date' })[type];
const cellOf = (v, c) => (v == null || v === '' ? '' : typeof v === 'number' && cellStyle(c.type, c.dp) ? { v, s: cellStyle(c.type, c.dp) } : c.type === 'date' ? { v, s: 'date' } : c.type === 'datetime' ? AT.fmt.dateTime(v) : { v: String(v), s: 'wrap' });
const headOf = (c, name = c.name) => ({ v: name, s: cellStyle(c.type, c.dp) ? 'headnum' : 'head' });
const widthFor = (c) => (c.type && c.type !== 'text' ? 16 : /note|detail|found|description|how|debate|cause|step/i.test(c.name) ? 48 : 24);

/** A result table as a sheet, with its typed answers when it has any. */
AT.tableSheet = (t) => {
  const cols = [...t.columns, ...(t.entry ?? [])], choice = (c, v) => (c.type === 'choice' ? c.options.find(([id]) => id === v)?.[1] ?? '' : v);
  return { name: t.sheet ?? t.title, header: 1, widths: cols.map(widthFor), rows: [cols.map((c) => headOf(c)), ...t.rows.map((r) => cols.map((c) => cellOf(choice(c, r[c.id]), c))), ...(t.total ? [cols.map((c) => { const v = t.total[c.id]; return v == null ? { v: '', s: 'bold' } : typeof v === 'number' ? { v, s: 'boldmoney' } : { v: String(v), s: 'bold' }; })] : [])] };
};

/** The exceptions with the auditor's responses, as a sheet. */
AT.exceptionSheet = (tool, st) => {
  const list = st.result?.exceptions ?? [], speech = list.some((x) => x.passage), head = ['No.', 'Test', 'Item', 'What was found', 'Amount ($)', 'Size', 'Response', 'Note', 'Error amount ($)', 'Error type', 'Affects', 'Corrected', 'File', 'Line', ...(speech ? ['Passage', 'Link'] : [])];
  return { name: 'Exceptions', header: 1, widths: [6, 28, 28, 60, 16, 22, 14, 44, 16, 14, 18, 12, 26, 8, ...(speech ? [80, 40] : [])], rows: [head.map((v) => ({ v, s: /\$|No\.|Line/.test(v) ? 'headnum' : 'head' })), ...list.map((x, i) => {
    const a = AT.responseOf(st, x), wrong = a.status === 'error', input = x.at && tool.inputs.find((n) => n.id === x.at[0]);
    return [i + 1, { v: tool.rules[x.rule].name, s: 'wrap' }, { v: x.ref, s: 'wrap' }, { v: x.detail, s: 'wrap' }, x.amount == null ? '' : { v: x.amount, s: 'money2' }, AT.SIZES[x.size].name, AT.RESPONSES[a.status], { v: a.note, s: 'wrap' }, wrong && a.amount != null ? { v: a.amount, s: 'money2' } : '', wrong ? AT.ERROR_TYPES[a.type] : '', wrong ? a.area || 'Not chosen' : '', wrong ? (a.corrected ? 'Yes' : 'No') : '', input?.name ?? '', x.at?.[1] ?? '', ...(speech ? [{ v: x.passage ?? '', s: 'wrap' }, x.link ?? ''] : [])];
  })] };
};

AT.SAMPLE_WARNING = 'This workpaper uses made-up sample data. Don’t rely on it.';
AT.usesSample = (st) => Object.values(st.inputs).some((s) => s.sample);
/** Which version of the app ran the checks, and when. */
AT.runLine = (st) => `Financial audit toolkit version ${st.ranWith || AT.VERSION}. Checks run ${st.ranAt ? `${AT.fmt.dateTime(st.ranAt)}${st.ranBy ? ` by ${st.ranBy}` : ''}` : 'not yet'}${st.stale ? ', and out of date since' : ''}.`;

/** Every sheet of a tool's workpaper. */
AT.workpaperSheets = (tool, st, eng) => {
  const W = 'wrap', first = [[{ v: tool.name, s: 'title' }], [{ v: `${eng.agency || 'No agency set'}, year ended ${AT.fmt.longDate(eng.balance)}`, s: 'text' }]], line = (...cells) => first.push(cells);
  if (AT.usesSample(st)) line({ v: AT.SAMPLE_WARNING, s: 'bold' });
  line({ v: `Standards: ${tool.standards.join(', ')}`, s: 'text' }); line({ v: AT.runLine(st), s: 'text' });
  for (const s of AT.paperSections(tool, st, eng)) {
    line();
    if (s.columns) { line(...s.columns.map((c, i) => headOf(c, i ? c.name : s.title))); for (const r of s.rows) line(...r.map((v, i) => cellOf(v, s.columns[i]))); } else { line({ v: s.title, s: 'head' }, { v: '', s: 'head' }); if (s.text) line('', { v: s.text, s: W }); for (const t of s.items ?? []) line('', { v: t, s: W }); }
  }
  line(); line({ v: 'Checklist', s: 'head' }, { v: '', s: 'head' }, { v: 'Done', s: 'head' });
  tool.checklist.forEach((c, i) => line('', { v: c, s: W }, st.checks[i] ? 'Yes' : 'No'));
  line(); line({ v: 'Conclusion', s: 'head' }, { v: '', s: 'head' }); line('', { v: st.conclusion || 'Not written yet.', s: W });
  line(); line({ v: 'Sign-off', s: 'head' }, { v: 'Name', s: 'head' }, { v: 'Date', s: 'head' });
  line('Prepared by', st.prepared?.name ?? 'Not signed', st.prepared ? { v: st.prepared.on.slice(0, 10), s: 'date' } : ''); line('Reviewed by', st.reviewed?.name ?? 'Not signed', st.reviewed ? { v: st.reviewed.on.slice(0, 10), s: 'date' } : '');
  const sheets = [{ name: 'Workpaper', widths: [34, 62, 16, 18, 18, 20, 56], rows: first }];
  if (!st.result) return sheets;
  sheets.push(AT.exceptionSheet(tool, st), ...st.result.tables.filter((t) => t.rows.length).map(AT.tableSheet));
  const bad = Object.entries(st.result.sources).flatMap(([id, s]) => (s.problems ?? []).map((p) => [tool.inputs.find((i) => i.id === id).name, p.line, p.column, { v: p.value, s: W }, p.why]));
  if (bad.length) sheets.push({ name: 'Values not read', header: 1, widths: [28, 8, 24, 40, 24], rows: [['File', 'Line', 'Column', 'Value', 'Why'].map((v) => ({ v, s: 'head' })), ...bad] });
  sheets.push({ name: 'Activity', header: 1, widths: [20, 26, 100], rows: [['When', 'Who', 'What'].map((v) => ({ v, s: 'head' })), ...st.log.map((l) => [AT.fmt.dateTime(l.at), l.who || 'Name not set', { v: l.what, s: W }])] });
  return sheets;
};

/** The summary of errors and an index of every workpaper, as sheets. */
AT.summarySheets = (app) => {
  const eng = app.eng, list = AT.errorList(app), t = AT.errorTotals(list, eng), head = (...names) => names.map((v) => ({ v, s: /\$|^(?:Number|Rank|Exceptions|To clear|Share of materiality)$/.test(v) ? 'headnum' : 'head' })), money = (v) => (v == null ? '' : { v, s: 'money' });
  const summary = [[{ v: 'Summary of errors', s: 'title' }], [{ v: `${eng.agency || 'No agency set'}, year ended ${AT.fmt.longDate(eng.balance)}`, s: 'text' }], ...(app.sample ? [[{ v: 'This file uses made-up sample data. Don’t rely on it.', s: 'bold' }]] : []), [],
    head('Threshold', 'Amount ($)'), ['Materiality', money(eng.materiality)], ['Performance materiality', money(eng.performance)], ['Clearly trivial', money(eng.trivial)], [],
    head('Errors not corrected', 'Net ($)', 'Ignoring direction ($)', 'Number', 'Share of materiality'), ...t.areas.map((a) => [a.area, money(a.net), money(a.gross), { v: a.count, s: 'count' }, a.share == null ? '' : { v: a.share, s: 'pct' }]), [{ v: 'Total', s: 'bold' }, { v: t.net, s: 'boldmoney' }, { v: t.gross, s: 'boldmoney' }, { v: t.open, s: 'boldmoney' }]];
  return [
    { name: 'Summary', widths: [36, 20, 22, 12, 20], rows: summary },
    { name: 'Errors', header: 1, widths: [22, 48, 60, 16, 14, 20, 12, 48], rows: [head('Source', 'Error', 'Detail', 'Amount ($)', 'Type', 'Affects', 'Corrected', 'Note'), ...list.map((e) => [e.source, { v: e.text, s: 'wrap' }, { v: e.detail, s: 'wrap' }, e.amount == null ? '' : { v: e.amount, s: 'money2' }, AT.ERROR_TYPES[e.type], e.area || 'Not chosen', e.corrected ? 'Yes' : 'No', { v: e.note, s: 'wrap' }])] },
    { name: 'Workpapers', header: 1, widths: [6, 36, 20, 12, 12, 60, 26, 14, 26, 14], rows: [head('Rank', 'Tool', 'Status', 'Exceptions', 'To clear', 'Conclusion', 'Prepared by', 'On', 'Reviewed by', 'On'), ...AT.tools.map((tool) => { const st = app.tools[tool.id] ?? AT.newToolState(), p = AT.progressOf(tool, st), sign = (x) => [x?.name ?? '', x ? { v: x.on.slice(0, 10), s: 'date' } : '']; return [tool.rank, tool.name, p.label, st.result ? p.total : '', st.result ? p.open : '', { v: st.conclusion, s: 'wrap' }, ...sign(st.prepared), ...sign(st.reviewed)]; })] },
  ];
};
