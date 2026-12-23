// What the app remembers while it is open, and everything that changes it:
// loading files, running the checks, signing, saving and opening.

const { ui } = AT;

AT.app = { eng: AT.sampleEngagement(), user: '', sample: true, errors: [], tools: {}, changed: false, savedAt: '' };
/** What is on screen. None of this is saved. */
AT.view = { page: 'home', tool: '', tab: '', busy: '', ready: false, grids: {}, filters: {}, problems: {}, tried: '' };

const app = AT.app, view = AT.view;

AT.toolState = (id) => (app.tools[id] ??= AT.newToolState());
AT.log = (id, what) => AT.toolState(id).log.push({ at: AT.nowTime(), who: app.user, what });

// ---------------------------------------------------------- the worker

let worker = null, local = null, calls = 0;
const waiting = new Map();
const useLocal = () => { local ??= AT.service(); worker?.terminate(); worker = null; for (const [n, w] of waiting) { waiting.delete(n); local[w.name](w.args).then(w.done, w.fail); } };

/** Start the background worker. If the browser won't allow one, the page does the work itself. */
AT.startWorker = () => {
  try {
    worker = new Worker(URL.createObjectURL(new Blob([document.getElementById('engine').textContent, '\nAT.serveWorker(self);'], { type: 'text/javascript' })));
    worker.onmessage = ({ data: { n, value, error } }) => { const w = waiting.get(n); if (!w) return; waiting.delete(n); if (error) w.fail(new Error(error)); else w.done(value); };
    worker.onerror = (e) => { e.preventDefault?.(); useLocal(); };
    const first = AT.call('clear');
    const timer = setTimeout(() => { if (worker && waiting.size) useLocal(); }, 4000);
    return first.finally(() => clearTimeout(timer));
  } catch { useLocal(); return Promise.resolve(); }
};

/** Call the file service: open, sheet, put, take, sample, run, close or clear. */
AT.call = (name, args = {}) => new Promise((done, fail) => {
  if (!worker) { (local ??= AT.service())[name](args).then(done, fail); return; }
  const n = ++calls;
  waiting.set(n, { name, args, done, fail });
  worker.postMessage({ n, name, args });
});

/** Show what the app is doing while a promise runs. Problems become a message. */
AT.work = async (label, promise) => {
  view.busy = label; AT.refresh();
  try { return await promise; } catch (e) { ui.toast(e?.message ?? 'Something went wrong.', 'error'); return null; } finally { if (view.busy === label) view.busy = ''; AT.refresh(); }
};

// --------------------------------------------------------- changing things

const edits = new Map();

/** Note a change. rerun marks a tool's results as out of date. */
AT.changed = (id = '', { rerun = false } = {}) => {
  app.changed = true;
  if (id && rerun) { edits.set(id, (edits.get(id) ?? 0) + 1); if (app.tools[id]?.result) app.tools[id].stale = true; }
  AT.refresh();
};

AT.isLocked = (id) => Boolean(app.tools[id]?.prepared);

const runArgs = (id) => {
  const st = AT.toolState(id), inputs = Object.fromEntries(Object.entries(st.inputs).map(([k, i]) => [k, { handle: i.handle, headerRow: i.headerRow, map: i.map, dateOrder: i.dateOrder }]));
  return { tool: id, inputs, settings: st.settings, entries: st.entries, eng: app.eng };
};

/** Files whose rows aren't in the app, because the engagement was saved without them. */
AT.unloaded = (id) => AT.getTool(id).inputs.filter((i) => AT.toolState(id).inputs[i.id] && !AT.toolState(id).inputs[i.id].handle);

/** Can this tool run now? Returns '' or what is missing. */
AT.notReady = (id) => {
  const tool = AT.getTool(id), st = AT.toolState(id), gone = AT.unloaded(id);
  if (gone.length) return `Load ${gone.map((i) => `the ${AT.midSentence(i.name)}`).join(' and ')} again. The rows weren’t saved.`;
  for (const i of tool.inputs) if (i.required && !st.inputs[i.id]) return `Load the ${AT.midSentence(i.name)} first.`;
  if (tool.anyInput && !Object.keys(st.inputs).length) return tool.anyInput;
  return '';
};

AT.runTool = async (id, { quiet = false } = {}) => {
  const st = AT.toolState(id), missing = AT.notReady(id);
  if (missing) { view.problems[id] = missing; AT.refresh(); return false; }
  for (const s of AT.getTool(id).settings ?? []) if (s.type === 'seed' && st.settings[s.id] == null) st.settings[s.id] = AT.newSeed();
  const at = edits.get(id) ?? 0, answer = await AT.work('Running the checks', AT.call('run', runArgs(id)));
  if (!answer || AT.app.tools[id] !== st) return false;
  view.problems[id] = answer.error ?? '';
  if (answer.result) {
    Object.assign(st, { result: answer.result, ranAt: AT.nowTime(), ranBy: app.user, ranWith: AT.VERSION, stale: (edits.get(id) ?? 0) !== at });
    if (!quiet) { AT.log(id, `Ran the checks: ${AT.plural(answer.result.exceptions.length, 'exception')}.`); app.changed = true; }
  }
  AT.refresh();
  return Boolean(answer.result);
};

/** A fresh seed from the browser's random source, recorded so the sample can be repeated. */
AT.newSeed = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]; };

let typing = null;
/** Sampling results rerun by themselves shortly after the last one is typed. */
AT.saveEntry = (id, key, field, value) => {
  const st = AT.toolState(id), row = { ...(st.entries[key] ?? {}), [field]: value };
  if (value == null || value === '') delete row[field];
  if (Object.keys(row).length) st.entries[key] = row; else delete st.entries[key];
  AT.changed(id, { rerun: true });
  clearTimeout(typing);
  typing = setTimeout(() => AT.runTool(id, { quiet: true }), 500);
};

AT.setSetting = (id, name, value) => {
  const st = AT.toolState(id), s = AT.getTool(id).settings.find((x) => x.id === name);
  if (value === undefined) delete st.settings[name]; else st.settings[name] = value;
  AT.log(id, `Changed “${s.name}” to ${AT.settingRows(AT.getTool(id), app.eng, st.settings).find((x) => x.id === name).value}.`);
  AT.changed(id, { rerun: true });
};

// ------------------------------------------------------------------ files

/** Read a file, or pasted text, into one of a tool's inputs. */
AT.loadFile = async (id, inputId, { file, text }) => {
  const st = AT.toolState(id), input = AT.getTool(id).inputs.find((i) => i.id === inputId), before = st.inputs[inputId], name = file?.name ?? 'Pasted rows';
  let d = await AT.work(`Reading ${name}`, AT.call('open', { tool: id, input: inputId, name, bytes: file, text }));
  if (!d || app.tools[id] !== st) return false;
  const same = before?.sha256 && before.sha256 === d.sha256, sheet = same && before.sheetName !== d.sheetName ? d.sheets?.findIndex((s) => s.name === before.sheetName) ?? -1 : -1;
  if (sheet >= 0) d = await AT.call('sheet', { tool: id, input: inputId, handle: d.handle, sheet });
  const keep = same && before.map ? { headerRow: before.headerRow, map: before.map, dateOrder: before.dateOrder } : {};
  if (before?.handle) AT.call('close', { handle: before.handle });
  st.inputs[inputId] = { ...d, ...keep, ledger: before?.ledger, ledgerSource: before?.ledgerSource ?? '', ledgerNote: before?.ledgerNote ?? '' };
  if (st.inputs[inputId].ledger == null) delete st.inputs[inputId].ledger;
  AT.log(id, `Loaded “${name}” as the ${AT.midSentence(input.name)}${d.count != null ? `: ${AT.plural(Math.max(0, d.count - 1 - (d.headerRow ?? 0)), 'row')}` : ''}.${before && !before.handle ? (same ? ' It’s the same file as before.' : ' It’s a different file from the one used before.') : ''}`);
  if (before && !before.handle) ui.toast(same ? 'This is the same file as before.' : 'This isn’t the file used before. Check the columns and run the checks again.', same ? 'success' : 'info');
  view.problems[id] = '';
  AT.changed(id, { rerun: !same });
  return true;
};

AT.pickSheet = async (id, inputId, sheet) => {
  const st = AT.toolState(id), i = st.inputs[inputId], d = await AT.work('Reading the sheet', AT.call('sheet', { tool: id, input: inputId, handle: i.handle, sheet }));
  if (d) { Object.assign(i, d, { dateOrder: '' }); AT.log(id, `Chose the sheet “${d.sheets[sheet].name}”.`); AT.changed(id, { rerun: true }); }
};

AT.dropFile = (id, inputId) => {
  const st = AT.toolState(id), i = st.inputs[inputId];
  if (i.handle) AT.call('close', { handle: i.handle });
  delete st.inputs[inputId];
  AT.log(id, `Removed “${i.name}”.`);
  AT.changed(id, { rerun: true });
};

let downloads = null;
/** On claude.ai files go through its save prompt. The offline page saves them itself. */
AT.findDownloads = () => { downloads = window.claude?.use ? window.claude.use('downloads').catch(() => null) : null; };

AT.saveFile = async (filename, data) => {
  if (downloads) {
    const d = await downloads;
    if (!d) { ui.toast('This view can’t save files. Use the offline copy of the app instead.', 'error'); return false; }
    try { await d.save({ filename, data }); return true; } catch (e) { if (e?.code !== 'declined') ui.toast('The file wasn’t saved. Try again, or use the offline copy of the app.', 'error'); return false; }
  }
  const url = URL.createObjectURL(new Blob([data])), a = AT.h('a', { href: url, download: filename });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
};

const fileName = (...parts) => parts.filter(Boolean).join(' ').normalize('NFKD').replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '-');

AT.exportTool = async (id) => {
  const tool = AT.getTool(id), st = AT.toolState(id);
  const bytes = await AT.work('Writing the workbook', AT.writeWorkbook(AT.workpaperSheets(tool, st, app.eng), { title: tool.name, author: app.user }));
  if (bytes && await AT.saveFile(`${fileName(app.eng.agency || 'Engagement', app.eng.balance.slice(0, 4), tool.short)}.xlsx`, bytes)) { AT.log(id, 'Exported the workpaper to Excel.'); AT.refresh(); }
};

AT.exportSummary = async () => {
  const bytes = await AT.work('Writing the workbook', AT.writeWorkbook(AT.summarySheets(app), { title: 'Summary of errors', author: app.user }));
  if (bytes) AT.saveFile(`${fileName(app.eng.agency || 'Engagement', app.eng.balance.slice(0, 4), 'Summary of errors')}.xlsx`, bytes);
};

// ------------------------------------------------------------- engagement

const replaceWith = (next, ready = true) => { Object.assign(app, { user: '', errors: [], tools: {}, changed: false, savedAt: '', ...next }); Object.assign(view, { grids: {}, filters: {}, problems: {}, ready }); edits.clear(); };

AT.startNew = async (eng, user) => { await AT.call('clear'); replaceWith({ eng, user, sample: false, changed: true }); AT.go('home'); };

/** Changing materiality or dates means every result needs another look, signed or not. */
AT.setEngagement = (field, value) => {
  if (app.eng[field] === value) return;
  app.eng = { ...app.eng, [field]: value };
  for (const t of AT.tools) if (app.tools[t.id]) AT.changed(t.id, { rerun: true });
  AT.changed();
};

AT.saveEngagement = async (withData) => {
  const data = {};
  if (withData) for (const [id, st] of Object.entries(app.tools)) for (const [k, i] of Object.entries(st.inputs)) if (i.handle && !i.sample) { const d = await AT.work('Collecting the data', AT.call('take', { handle: i.handle })); if (!d) return; data[`${id}.${k}`] = d; }
  let text;
  try { text = AT.packEngagement(app, data); } catch { ui.toast('The data is too large for one file. Save without it and keep the client’s files.', 'error'); return; }
  if (await AT.saveFile(`${fileName(app.eng.agency || 'Engagement', app.eng.balance.slice(0, 4), 'audit toolkit')}.json`, text)) { app.changed = false; app.savedAt = AT.nowTime(); ui.toast('Engagement saved.'); AT.refresh(); }
};

/** Put a saved engagement on screen. Files saved with their rows can run again at once. */
AT.restore = async (saved) => {
  await AT.call('clear');
  replaceWith({ eng: saved.eng, sample: saved.sample, errors: saved.errors, tools: Object.fromEntries(Object.entries(saved.tools).map(([id, t]) => [id, { ...AT.newToolState(), ...t }])), savedAt: saved.savedAt });
  for (const [id, st] of Object.entries(app.tools)) {
    const sample = Object.values(st.inputs).some((i) => i.sample) ? await AT.call('sample', { tool: id }) : null;
    for (const [k, i] of Object.entries(st.inputs)) {
      if (i.sample && sample?.inputs[k]) { const { ledger, ledgerSource, ...fresh } = sample.inputs[k]; Object.assign(i, fresh, { headerRow: i.headerRow ?? fresh.headerRow, map: i.map ?? fresh.map }); } else if (i.rows || i.document) Object.assign(i, await AT.call('put', i));
      delete i.rows; delete i.document;
    }
  }
};

AT.openEngagement = async (file) => {
  const saved = await AT.work(`Opening ${file.name}`, file.text().then(AT.readEngagement));
  if (!saved) return false;
  await AT.work(`Opening ${file.name}`, AT.restore(saved));
  AT.go('home');
  const gone = AT.tools.filter((t) => app.tools[t.id] && AT.unloaded(t.id).length).length;
  ui.toast(gone ? `Opened. ${AT.plural(gone, 'tool')} need${gone === 1 ? 's' : ''} client files loaded again before the checks can rerun.` : 'Engagement opened.');
  return true;
};

/** Load the made-up council into every tool and run them all. */
AT.loadSampleEngagement = async (first) => {
  await AT.call('clear');
  replaceWith({ eng: AT.sampleEngagement(), sample: true }, false);
  const mine = app.tools, order = [...AT.tools].sort((a, b) => (b.id === first) - (a.id === first));
  for (const t of order) {
    const s = await AT.call('sample', { tool: t.id });
    if (app.tools !== mine) return;
    const st = AT.toolState(t.id);
    Object.assign(st, { inputs: s.inputs, settings: s.settings, entries: s.entries });
    const r = await AT.call('run', runArgs(t.id));
    if (app.tools !== mine) return;
    Object.assign(st, { result: r.result, ranAt: AT.SAMPLE_DATE, ranBy: AT.SAMPLE_PREPARER, ranWith: AT.VERSION });
    AT.addSampleWork(t, st);
    if (t.id === first) AT.refresh();
  }
  app.errors = AT.SAMPLE_ERRORS.map((e) => ({ ...e }));
  view.ready = true;
  AT.refresh();
};
