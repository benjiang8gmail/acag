// Saving an engagement to a file, and opening one again. A file could have
// been changed by hand or come from someone else, so opening rebuilds it from
// the parts the app knows and drops the rest.

const KIND = 'financial-audit-toolkit', FORMAT = 1;

const str = (v, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const day = (v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && AT.parseDate(v) ? v : '');
const stamp = (v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d(T\d\d:\d\d)?$/.test(v) ? v : '');
const oneOf = (v, list, other) => (list.includes(v) ? v : other);
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
const arr = (v, max = 100000) => (Array.isArray(v) ? v.slice(0, max) : []);
const cell = (v) => (typeof v === 'string' ? v.slice(0, 32000) : typeof v === 'boolean' ? v : num(v));
const entriesOf = (v) => Object.entries(obj(v)).filter(([k]) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype');
const texts = (v) => arr(v, 1000).filter((x) => typeof x === 'string').map((x) => x.slice(0, 4000));

const cleanEngagement = (e) => ({ agency: str(obj(e).agency, 200), aliases: str(obj(e).aliases, 2000), balance: day(obj(e).balance) || AT.newEngagement().balance, materiality: num(obj(e).materiality), performance: num(obj(e).performance), trivial: num(obj(e).trivial) });

const cleanSetting = (s, v) => {
  if (s.type === 'select') return s.options.some(([id]) => id === v) ? v : undefined;
  if (s.type === 'yes') return typeof v === 'boolean' ? v : undefined;
  if (s.type === 'date') return v === '' || v == null ? '' : day(v) || undefined;
  if (['money', 'number', 'pct', 'seed'].includes(s.type)) return v === null || num(v) != null ? v : undefined;
  return typeof v === 'string' ? v.slice(0, 20000) : undefined;
};

const cleanInput = (input, v) => {
  const i = obj(v), out = { name: str(i.name, 300) || 'File', size: num(i.size), sha256: /^[0-9a-f]{64}$/.test(i.sha256) ? i.sha256 : '', notes: texts(i.notes), sample: i.sample === true, count: num(i.count), handle: null };
  if (num(i.ledger) != null) out.ledger = i.ledger;
  out.ledgerSource = str(i.ledgerSource, 500); out.ledgerNote = str(i.ledgerNote, 4000);
  if (input.kind === 'document') {
    out.paragraphs = num(i.paragraphs); out.tables = num(i.tables);
    const blocks = arr(obj(i.document).blocks).map((b) => { const x = obj(b); return x.type === 'table' ? { type: 'table', rows: arr(x.rows).map((r) => arr(r, 200).map(cell)), ...(x.where ? { where: str(x.where) } : {}) } : { type: 'p', text: str(x.text, 32000), ...(x.where ? { where: str(x.where) } : {}), ...(x.heading ? { heading: x.heading === true ? true : num(x.heading) ?? true } : {}) }; });
    if (blocks.length) out.document = { blocks };
    return out;
  }
  out.headerRow = Math.max(0, Math.floor(num(i.headerRow) ?? 0)); out.dateOrder = oneOf(i.dateOrder, ['dmy', 'mdy'], '');
  out.map = Object.fromEntries(input.columns.map((c) => [c.id, Number.isInteger(obj(i.map)[c.id]) ? obj(i.map)[c.id] : -1]));
  out.sheetName = str(i.sheetName, 200);
  if (Array.isArray(i.rows)) out.rows = i.rows.map((r) => arr(r, 2000).map(cell));
  return out;
};

const cleanColumns = (list) => arr(list, 60).map(obj).filter((c) => typeof c.id === 'string' && c.id !== '__proto__').map((c) => ({ id: c.id, name: str(c.name, 200), type: oneOf(c.type, ['money', 'money2', 'count', 'number', 'pct', 'date', 'datetime', 'text'], 'text'), ...(typeof c.under === 'string' ? { under: c.under } : {}), ...(num(c.dp) != null ? { dp: Math.min(6, Math.max(0, Math.round(c.dp))) } : {}) }));
const cleanRow = (cols, r) => ({ ...Object.fromEntries(cols.map((c) => [c.id, cell(obj(r)[c.id])])), ...(typeof obj(r)._key === 'string' ? { _key: r._key.slice(0, 500) } : {}) });

const cleanResult = (tool, v) => {
  if (!v || typeof v !== 'object') return null;
  const r = obj(v), KINDS = ['money', 'money2', 'count', 'number', 'pct', 'date', 'datetime', 'text'];
  return {
    metrics: arr(r.metrics, 20).map(obj).map((m) => ({ label: str(m.label, 200), value: cell(m.value), kind: oneOf(m.kind, KINDS, 'text'), note: str(m.note, 400) })),
    rules: Object.fromEntries(Object.keys(tool.rules).map((id) => { const x = obj(obj(r.rules)[id]); return [id, { state: oneOf(x.state, ['found', 'clear', 'skipped'], 'skipped'), reason: str(x.reason, 400), tested: num(x.tested), found: num(x.found) ?? 0, amount: num(x.amount) ?? 0, ...(num(x.more) ? { more: x.more } : {}) }]; })),
    exceptions: arr(r.exceptions).map(obj).filter((x) => typeof x.key === 'string' && Object.hasOwn(tool.rules, x.rule)).map((x) => ({
      key: x.key.slice(0, 500), rule: x.rule, ref: str(x.ref, 500), detail: str(x.detail), amount: num(x.amount), size: oneOf(x.size, Object.keys(AT.SIZES), 'none'), area: oneOf(x.area, AT.AREAS, ''),
      ...(Array.isArray(x.at) && tool.inputs.some((i) => i.id === x.at[0]) && num(x.at[1]) != null ? { at: [x.at[0], x.at[1]] } : {}), ...(typeof x.kind === 'string' ? { kind: x.kind.slice(0, 40) } : {}), ...(typeof x.passage === 'string' ? { passage: x.passage.slice(0, 32000), marks: texts(x.marks) } : {}), ...(/^https?:\/\//i.test(x.link) ? { link: x.link.slice(0, 2000) } : {}),
    })),
    tables: arr(r.tables, 20).map(obj).map((t) => { const columns = cleanColumns(t.columns), entry = arr(t.entry, 10).map(obj).filter((e) => typeof e.id === 'string').map((e) => ({ id: e.id, name: str(e.name, 200), type: oneOf(e.type, ['money', 'choice', 'text'], 'text'), ...(e.type === 'choice' ? { options: arr(e.options, 20).filter(Array.isArray).map((o) => [str(o[0], 100), str(o[1], 200)]) } : {}) })), all = [...columns, ...entry]; return { id: str(t.id, 60), title: str(t.title, 200), columns, rows: arr(t.rows).map((x) => cleanRow(all, x)), ...(t.sheet ? { sheet: str(t.sheet, 60) } : {}), ...(t.empty ? { empty: str(t.empty, 400) } : {}), ...(t.total ? { total: cleanRow(columns, t.total) } : {}), ...(entry.length ? { entry } : {}) }; }),
    charts: arr(r.charts, 10).map(obj).map((c) => ({ id: str(c.id, 60), title: str(c.title, 200), kind: oneOf(c.kind, ['money', 'count', 'pct', 'number'], 'count'), ...(c.ordered === true ? { ordered: true } : {}), data: arr(c.data, 200).map(obj).map((d) => ({ label: str(d.label, 200), value: num(d.value) ?? 0, ...(d.note ? { note: str(d.note, 400) } : {}) })) })),
    notes: texts(r.notes),
    actions: arr(r.actions, 5).map(obj).filter((a) => a.id === 'materiality').map((a) => ({ id: 'materiality', label: str(a.label, 200), values: { materiality: num(obj(a.values).materiality), performance: num(obj(a.values).performance), trivial: num(obj(a.values).trivial) } })),
    sources: Object.fromEntries(tool.inputs.filter((i) => obj(r.sources)[i.id]).map((i) => { const s = obj(r.sources[i.id]); return [i.id, { notes: texts(s.notes), problems: arr(s.problems, 500).map(obj).map((p) => ({ line: num(p.line), column: str(p.column, 200), value: str(p.value, 400), why: str(p.why, 200) })), problemCount: num(s.problemCount) ?? 0, records: num(s.records), total: num(s.total), ...(s.skipped ? { skipped: str(s.skipped, 400) } : {}) }]; })),
    settings: Object.fromEntries(entriesOf(r.settings).map(([k, x]) => [k, cell(x)])),
  };
};

const cleanSign = (v) => (str(obj(v).name, 200) && stamp(obj(v).on) ? { name: str(v.name, 200), on: v.on } : null);

const cleanTool = (tool, v, sameVersion) => {
  const s = obj(v), result = cleanResult(tool, s.result);
  return {
    inputs: Object.fromEntries(tool.inputs.filter((i) => obj(s.inputs)[i.id]).map((i) => [i.id, cleanInput(i, s.inputs[i.id])])),
    settings: Object.fromEntries((tool.settings ?? []).map((x) => [x.id, obj(s.settings)[x.id] === undefined ? undefined : cleanSetting(x, s.settings[x.id])]).filter(([, x]) => x !== undefined)),
    entries: Object.fromEntries(entriesOf(s.entries).slice(0, 100000).map(([k, e]) => [k, Object.fromEntries(entriesOf(e).slice(0, 10).map(([f, x]) => [f, cell(x)]))])),
    result, ranAt: stamp(s.ranAt), ranBy: str(s.ranBy, 200), ranWith: str(s.ranWith, 20), stale: Boolean(result) && (s.stale === true || (!sameVersion && !cleanSign(s.prepared))),
    responses: Object.fromEntries(entriesOf(s.responses).map(([k, v2]) => [k, obj(v2)]).map(([k, r]) => [k, { status: oneOf(r.status, Object.keys(AT.RESPONSES), 'open'), note: str(r.note, 10000), amount: num(r.amount), type: oneOf(r.type, Object.keys(AT.ERROR_TYPES), 'factual'), area: oneOf(r.area, AT.AREAS, ''), corrected: r.corrected === true, about: str(r.about) }])),
    checks: Object.fromEntries(tool.checklist.map((_, i) => [i, obj(s.checks)[i] === true])), conclusion: str(s.conclusion, 20000), prepared: cleanSign(s.prepared), reviewed: cleanSign(s.prepared) ? cleanSign(s.reviewed) : null,
    log: arr(s.log, 20000).map(obj).map((l) => ({ at: stamp(l.at), who: str(l.who, 200), what: str(l.what, 2000) })),
  };
};

/**
 * The engagement as text for a file. data holds { "tool.input": { rows } or
 * { document } } for the files to include. Without it the file keeps names,
 * fingerprints, settings, results and responses, but no client rows.
 */
AT.packEngagement = (app, data = {}) => JSON.stringify({
  kind: KIND, format: FORMAT, version: AT.VERSION, savedAt: AT.nowTime(), sample: app.sample, eng: app.eng, errors: app.errors,
  tools: Object.fromEntries(Object.entries(app.tools).map(([id, st]) => [id, { ...st, inputs: Object.fromEntries(Object.entries(st.inputs).map(([k, i]) => { const { handle, top, sheets, sheet, ...rest } = i; return [k, { ...rest, ...(data[`${id}.${k}`] ?? {}) }]; })) }])),
});

/** Read an engagement file. Throws a message that can be shown when it isn't one. */
AT.readEngagement = (text) => {
  let f;
  try { f = JSON.parse(text); } catch { throw new Error('This isn’t an engagement file from this app.'); }
  if (obj(f).kind !== KIND) throw new Error('This isn’t an engagement file from this app.');
  if (!(num(f.format) >= 1)) throw new Error('This engagement file is damaged.');
  if (f.format > FORMAT) throw new Error('This file was saved by a newer version of the app. Open it there.');
  return {
    eng: cleanEngagement(f.eng), sample: f.sample === true, savedAt: stamp(f.savedAt),
    errors: arr(f.errors, 5000).map(obj).map((e, i) => ({ id: str(e.id, 60) || `m${i + 1}`, text: str(e.text, 1000), amount: num(e.amount), type: oneOf(e.type, Object.keys(AT.ERROR_TYPES), 'factual'), area: oneOf(e.area, AT.AREAS, ''), corrected: e.corrected === true, note: str(e.note, 4000) })),
    tools: Object.fromEntries(AT.tools.filter((t) => obj(f.tools)[t.id]).map((t) => [t.id, cleanTool(t, f.tools[t.id], f.version === AT.VERSION)])),
  };
};

/** A document as plain text: tables become tab-separated lines, which the app can read back. */
AT.documentToText = (doc) => doc.blocks.map((b) => (b.type === 'table' ? b.rows.map((r) => r.map((c) => String(c ?? '').replace(/[\t\n]+/g, ' ')).join('\t')).join('\n') : b.text)).join('\n\n');
