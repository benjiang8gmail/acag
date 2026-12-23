// The page for one tool: its data, settings, results and workpaper.

const { h, ui, app, view } = AT;

const TABS = [['data', 'Data', 'Document'], ['setup', 'Settings', 'Settings'], ['results', 'Results', 'TaskList'], ['paper', 'Workpaper', 'ClipboardTask']];
const NOTE = 'A CSV, Excel or text file.', DOC = 'A Word document, an Excel workbook or a text file. For a PDF, open it in Word and save it as .docx first.';
const ACCEPT = '.csv,.tsv,.txt,.xlsx,.xlsm,.json,.docx';

/** The made-up council has no place for real files, so offer a new engagement first. */
const ownFiles = (id, then) => {
  if (!app.sample) { then(); return; }
  ui.dialog({
    title: 'Start a new engagement first', body: () => h('p', null, 'Example Shire Council is made up, so your own files don’t belong here.'),
    foot: (d) => [ui.button('Start a new engagement', { kind: 'primary', id: 'own-start', 'data-first': true, onclick: () => { d.close(); AT.newDialog(async () => { AT.go(`${id}-data`); await then(); }); } }), ui.button('Cancel', { id: 'own-cancel', onclick: d.close })],
  });
};

const pasteDialog = (id, input) => {
  let text = '';
  ui.dialog({
    title: `Paste the ${AT.midSentence(input.name)}`, sub: input.kind === 'document' ? 'Copy the whole report, then paste it here.' : 'Copy the rows with their headings from Excel, then paste them here.',
    body: () => ui.area({ id: 'paste-text', rows: 12, label: 'Rows', value: '', onsave: (v) => { text = v; }, 'data-first': true, spellcheck: false }),
    foot: (d) => [ui.button('Use these', { kind: 'primary', id: 'paste-use', onclick: () => { if (!text.trim()) { document.getElementById('paste-text').focus(); return; } d.close(); AT.loadFile(id, input.id, { text }); } }), ui.button('Cancel', { id: 'paste-cancel', onclick: d.close })],
  });
};

const downloadSample = (tool, input) => { const s = tool.sample().inputs[input.id], name = s.name.replace(/ \(made up\)/, '').replace(/\.\w+$/, ''); AT.saveFile(`Sample ${name}.${input.kind === 'document' ? 'txt' : 'csv'}`, input.kind === 'document' ? AT.documentToText(s.document) : `\ufeff${AT.toCSV(s.rows)}`); };

// ------------------------------------------------------------------ data

const columnTable = (tool, st, input, i, locked) => {
  const header = i.top[i.headerRow] ?? [], first = i.top[i.headerRow + 1] ?? [], names = header.map((v, k) => [k, `${AT.columnName(k)} · ${String(v ?? '').trim() || 'No heading'}`]);
  const set = (c) => (v) => { i.map = { ...i.map, [c.id]: Number(v) }; AT.log(tool.id, `Matched “${c.name}” to ${Number(v) < 0 ? 'nothing' : `“${header[v]}”`} in ${i.name}.`); AT.changed(tool.id, { rerun: true }); };
  return h('div', { class: 'vf-grid', tabindex: 0, role: 'region', 'aria-label': `Columns matched in the ${AT.midSentence(input.name)}` }, h('table', { class: 'vf-grid__table at-match' },
    h('thead', null, h('tr', null, ['What the tool needs', 'Column in the file', 'First value'].map((t) => h('th', { class: 'vf-grid__head', scope: 'col' }, t)))),
    h('tbody', null, input.columns.map((c) => { const at = i.map[c.id] ?? -1, id = `match-${tool.id}-${input.id}-${c.id}`, gap = c.required && at < 0; return h('tr', { class: 'vf-grid__row' },
      h('td', { class: 'is-wrap' }, h('label', { for: id }, c.name), c.required && h('span', { class: 'at-quiet' }, ' (required)')),
      h('td', { class: gap ? 'at-gap' : '' }, ui.pick({ id, value: at, disabled: locked, options: [[-1, 'Not in this file'], ...names], onsave: set(c) })),
      h('td', { class: 'at-quiet is-wrap' }, at < 0 ? '—' : String(first[at] ?? '').slice(0, 60) || 'Blank')); }))));
};

const ledgerBox = (tool, st, input, i, locked) => {
  const src = st.result?.sources[input.id], a = !st.stale && src?.total != null ? AT.agreeToLedger(input, i, src.total) : null, column = input.columns.find((c) => c.id === input.total), id = `${tool.id}-${input.id}`;
  const set = (k, stale) => (v) => { if (v == null || v === '') delete i[k]; else i[k] = v; AT.changed(tool.id); };
  const state = !a ? null : a.state === 'agrees' ? ui.badge('success', a.flipped ? 'Agrees, with the opposite sign' : 'Agrees to the ledger') : a.state === 'differs' ? ui.badge('danger', `Differs by ${AT.fmt.money(a.diff, 2)}`) : ui.badge('warning', 'Not agreed yet');
  return h('div', { class: 'at-ledger' },
    h('div', { class: 'at-row at-row--spread' }, h('h3', { class: 'at-sub' }, 'Agree the total to the ledger'), state),
    h('div', { class: 'at-form at-form--three' },
      h('div', { class: 'vf-field' }, h('span', { class: 'vf-field__label' }, `Total of “${column.name}”`), h('span', { class: 'at-figure' }, a ? AT.fmt.money(a.total, 2) : 'Run the checks to see it')),
      ui.field({ id: `${id}-ledger`, label: input.ledgerName ?? 'Ledger total' }, ui.input({ id: `${id}-ledger`, type: 'money', value: i.ledger ?? null, disabled: locked, onsave: set('ledger') })),
      ui.field({ id: `${id}-source`, label: 'Where the ledger total is from' }, ui.input({ id: `${id}-source`, value: i.ledgerSource, disabled: locked, onsave: set('ledgerSource') }))),
    a && a.state !== 'agrees' && ui.field({ id: `${id}-note`, label: a.state === 'differs' ? 'Why they differ' : 'If you can’t agree it, say why' }, ui.area({ id: `${id}-note`, rows: 2, value: i.ledgerNote, disabled: locked, onsave: (v) => { i.ledgerNote = v; app.changed = true; }, onleave: () => AT.refresh() })));
};

const problemsDialog = (input, src) => ui.dialog({
  title: 'Values the app couldn’t read', sub: `${input.name}. ${AT.plural(src.problemCount, 'value')}${src.problemCount > src.problems.length ? `, with the first ${src.problems.length} listed` : ''}. The rows are still tested, without these values.`,
  body: () => ui.grid({ id: 'problems', label: 'Values not read', rows: src.problems, size: 20, noun: 'value', columns: [{ id: 'line', name: 'Line', type: 'count' }, { id: 'column', name: 'Column' }, { id: 'value', name: 'Value', wrap: true }, { id: 'why', name: 'Why' }] }), foot: (d) => ui.button('Close', { id: 'problems-close', onclick: d.close }),
});

const inputCard = (tool, st, input) => {
  const i = st.inputs[input.id], locked = AT.isLocked(tool.id), src = st.result?.sources[input.id], id = `file-${tool.id}-${input.id}`, load = (file) => ownFiles(tool.id, () => AT.loadFile(tool.id, input.id, { file }));
  const extra = [ui.button('Paste', { icon: 'Copy', id: `${id}-paste`, onclick: () => ownFiles(tool.id, () => pasteDialog(tool.id, input)) }), ui.button('Get a sample file', { icon: 'ArrowDownload', kind: 'subtle', id: `${id}-sample`, onclick: () => downloadSample(tool, input) })];
  const needed = (n) => !st.inputs[n.id]?.handle && (n.required || (tool.anyInput && !Object.keys(st.inputs).length)), drop = ui.drop({ id, text: input.kind === 'document' ? DOC : NOTE, accept: ACCEPT, onfile: load, actions: extra, main: tool.inputs.find(needed) === input });
  const needs = input.columns && h('details', { class: 'at-more', 'data-keep': `needs-${id}` }, h('summary', null, 'Columns it looks for'), h('ul', { class: 'at-list' }, input.columns.map((c) => h('li', null, c.name, c.required && h('span', { class: 'at-quiet' }, ' (required)')))));
  if (!i) return ui.card(input.name, { id: `card-${input.id}`, sub: input.help, actions: ui.badge('neutral', input.required ? 'Required' : 'Optional') }, !locked && drop, needs);
  const facts = [i.count != null && AT.plural(Math.max(0, i.count - 1 - (i.headerRow ?? 0)), 'row'), i.paragraphs != null && `${AT.plural(i.tables, 'table')} and ${AT.plural(i.paragraphs, 'paragraph')}`, i.sha256 && h('span', { title: `SHA-256 ${i.sha256}` }, `Fingerprint ${i.sha256.slice(0, 12)}`)].filter(Boolean);
  const notes = [...new Set([...(src?.notes ?? []), ...(i.notes ?? [])])], gaps = input.columns && i.top ? input.columns.filter((c) => c.required && !(i.map[c.id] >= 0)) : [], dates = input.columns?.some((c) => c.type === 'date' || c.type === 'datetime');
  return ui.card(input.name, { id: `card-${input.id}`, sub: input.help, actions: src?.skipped ? ui.badge('warning', 'Not used') : gaps.length ? ui.badge('danger', 'Columns missing') : ui.badge('success', 'Loaded') },
    h('div', { class: 'at-file' }, ui.icon('Document'), h('div', { class: 'at-two' }, h('span', { class: 'at-file__name' }, i.name), h('span', { class: 'at-two__sub' }, facts.map((f, k) => [k > 0 && ' · ', f]))),
      !locked && h('div', { class: 'at-row' }, i.handle && [h('label', { class: 'vf-btn vf-btn--small', for: `${id}-swap` }, h('span', { class: 'vf-btn__label' }, 'Replace')), h('input', { type: 'file', id: `${id}-swap`, class: 'vf-sr', accept: ACCEPT, onchange: (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) load(f); } })], ui.button('Remove', { small: true, id: `${id}-remove`, onclick: () => AT.dropFile(tool.id, input.id) }))),
    !i.handle && [ui.message('warning', 'The rows weren’t saved.', 'Load the same file to run the checks again. The results below still stand.'), !locked && drop],
    i.top && [
      h('div', { class: 'at-form at-form--three' },
        i.sheets.length > 1 && ui.field({ id: `${id}-sheet`, label: 'Sheet' }, ui.pick({ id: `${id}-sheet`, value: i.sheet, disabled: locked, options: i.sheets.map((s, k) => [k, `${s.name}${s.hidden ? ' (hidden)' : ''}`]), onsave: (v) => AT.pickSheet(tool.id, input.id, Number(v)) })),
        ui.field({ id: `${id}-head`, label: 'Heading row' }, ui.pick({ id: `${id}-head`, value: i.headerRow, disabled: locked, options: i.top.slice(0, 25).map((r, k) => [k, `Row ${k + 1}: ${r.filter((v) => String(v ?? '').trim()).slice(0, 3).join(', ').slice(0, 60) || 'blank'}`]), onsave: (v) => { i.headerRow = Number(v); i.map = AT.matchColumns(input.columns, i.top[i.headerRow] ?? []); AT.log(tool.id, `Set the heading row of ${i.name} to ${i.headerRow + 1}.`); AT.changed(tool.id, { rerun: true }); } })),
        dates && ui.field({ id: `${id}-dates`, label: 'Dates are written' }, ui.pick({ id: `${id}-dates`, value: i.dateOrder ?? '', disabled: locked, options: [['', 'Work it out'], ['dmy', 'Day first, 31/12/2026'], ['mdy', 'Month first, 12/31/2026']], onsave: (v) => { i.dateOrder = v; AT.changed(tool.id, { rerun: true }); } }))),
      gaps.length > 0 && ui.message('error', `Match ${gaps.map((c) => `“${c.name}”`).join(' and ')}.`, 'The tool can’t run without it.'),
      h('details', { class: 'at-more', open: gaps.length > 0, 'data-keep': `match-${id}` }, h('summary', null, `Matched columns: ${input.columns.filter((c) => i.map[c.id] >= 0).length} of ${input.columns.length}`), columnTable(tool, st, input, i, locked)),
      h('details', { class: 'at-more', 'data-keep': `top-${id}` }, h('summary', null, 'First rows'), h('div', { class: 'vf-grid', tabindex: 0, role: 'region', 'aria-label': 'First rows' }, h('table', { class: 'vf-grid__table at-preview' }, h('thead', null, h('tr', null, (i.top[i.headerRow] ?? []).map((v) => h('th', { class: 'vf-grid__head', scope: 'col' }, String(v ?? ''))))), h('tbody', null, i.top.slice(i.headerRow + 1, i.headerRow + 7).map((r) => h('tr', { class: 'vf-grid__row' }, r.map((v) => h('td', null, String(v ?? ''))))))))),
    ],
    input.total && (i.handle || src) && ledgerBox(tool, st, input, i, locked),
    (notes.length > 0 || src?.problemCount > 0 || src?.skipped) && h('ul', { class: 'at-list at-list--notes' }, src?.skipped && h('li', null, `Not used: ${src.skipped}.`), notes.map((n) => h('li', null, n)), src?.problemCount > 0 && h('li', null, `${AT.plural(src.problemCount, 'value')} couldn’t be read. `, ui.linkButton('See them', () => problemsDialog(input, src), { id: `${id}-problems` }))));
};

const aboutCard = (tool) => ui.card('About this tool', { id: 'about' },
  h('p', null, tool.evidence.text), h('p', { class: 'at-help' }, 'Source: ', ui.outside(tool.evidence.url, tool.evidence.source)),
  h('details', { class: 'at-more', 'data-keep': `rules-${tool.id}` }, h('summary', null, `What it checks (${Object.keys(tool.rules).length})`), h('dl', { class: 'at-rules' }, Object.values(tool.rules).map((r) => [h('dt', null, r.name), h('dd', null, r.how)]))),
  h('h3', { class: 'at-sub' }, 'What it can’t judge'), h('ul', { class: 'at-list' }, tool.limits.map((t) => h('li', null, t))));

const dataTab = (tool, st) => h('div', { class: 'at-columns' }, h('div', { class: 'at-stack' }, tool.inputs.map((i) => inputCard(tool, st, i))), h('div', { class: 'at-stack' }, aboutCard(tool)));

// -------------------------------------------------------------- settings

const setupTab = (tool, st) => {
  const now = AT.settingsOf(tool, app.eng, st.settings), rows = AT.settingRows(tool, app.eng, st.settings), locked = AT.isLocked(tool.id);
  const control = (s, id, save) => {
    const v = now[s.id];
    if (s.type === 'select') return ui.pick({ id, value: v, options: s.options, disabled: locked, onsave: save });
    if (s.type === 'yes') return ui.choices({ id, label: s.name, value: v ? 'yes' : 'no', options: [['yes', 'Yes'], ['no', 'No']], disabled: locked, onsave: (x) => save(x === 'yes') });
    if (s.type === 'lines') return ui.area({ id, rows: Math.min(8, Math.max(3, AT.lines(v).length + 1)), value: v, disabled: locked, onsave: () => {}, onleave: () => save(document.getElementById(id).value) });
    if (s.type === 'seed') return h('div', { class: 'at-row' }, ui.input({ id, type: 'number', value: v, disabled: locked, check: (x) => AT.settingProblem(s, x), onsave: save }), !locked && ui.button('Pick a new one', { id: `${id}-new`, onclick: async () => { if (!st.result || await ui.confirm({ title: 'Pick a new sample?', text: 'This changes which items are selected. Results you’ve typed for items that drop out are kept but not used.', yes: 'Pick a new sample' })) save(AT.newSeed()); } }));
    return ui.input({ id, type: s.type, value: v, disabled: locked, help: s.help, check: (x) => AT.settingProblem(s, x), onsave: save });
  };
  return h('div', { class: 'at-columns' }, ui.card('Settings', { id: 'settings', sub: 'Changes apply the next time you run the checks. Each one is recorded in the workpaper. Clear a box to put its starting value back.' }, h('div', { class: 'at-form' }, tool.settings.map((s) => {
    const id = `set-${tool.id}-${s.id}`, row = rows.find((r) => r.id === s.id);
    return h('div', { class: `vf-field${s.type === 'lines' || (s.type === 'text' && String(now[s.id] ?? '').length > 40) ? ' at-wide' : ''}` }, h('label', { class: 'vf-field__label', for: id }, s.name), control(s, id, (v) => AT.setSetting(tool.id, s.id, v)), s.help && h('div', { class: 'vf-field__msg', id: `${id}-help` }, s.help),
      row.changed && s.type !== 'seed' && h('div', { class: 'vf-field__msg' }, h('span', { class: 'at-changed' }, `Changed from ${row.start}`), !locked && ui.linkButton('Put it back', () => AT.setSetting(tool.id, s.id, undefined), { id: `${id}-back` })));
  }))), h('div', { class: 'at-stack' }, aboutCard(tool)));
};

// ------------------------------------------------------------ exceptions

const setResponse = (id, x, change) => { AT.respond(AT.toolState(id), x, change); AT.changed(id); };

const marked = (text, marks) => {
  const out = []; let at = 0;
  for (const m of AT.findPhrases(text, [...new Set(marks ?? [])])) { if (m.index < at) continue; out.push(text.slice(at, m.index), h('mark', null, text.slice(m.index, m.index + m.length))); at = m.index + m.length; }
  return [...out, text.slice(at)];
};

/** The side panel for one exception. list holds the exceptions that Next and Previous move through. */
AT.openException = (id, key, list) => {
  const tool = AT.getTool(id), st = AT.toolState(id), all = list ?? st.result.exceptions;
  let n = Math.max(0, all.findIndex((x) => x.key === key)), before = JSON.stringify(st.responses[all[n].key] ?? null), row = null;
  const record = () => {
    const x = all[n], a = AT.responseOf(st, x);
    if (JSON.stringify(st.responses[x.key] ?? null) === before) return;
    AT.log(id, a.status === 'error' ? `Marked “${x.ref}” (${AT.midSentence(tool.rules[x.rule].name)}) as an error: ${a.amount == null ? 'no amount' : AT.fmt.money(a.amount, 2)}, ${a.area || 'no area'}, ${a.corrected ? 'corrected' : 'not corrected'}.` : a.status === 'explained' ? `Explained “${x.ref}” (${AT.midSentence(tool.rules[x.rule].name)}).` : `Put “${x.ref}” (${AT.midSentence(tool.rules[x.rule].name)}) back to clear.`);
  };
  const fetchRow = async (d) => { const x = all[n], i = x.at && st.inputs[x.at[0]]; row = null; if (i?.handle && i.top) { const got = await AT.call('line', { handle: i.handle, line: x.at[1], headerRow: i.headerRow }).catch(() => null); if (got && all[n] === x) { row = got; d.draw(); } } };
  const move = (d, step) => { record(); n = (n + step + all.length) % all.length; before = JSON.stringify(st.responses[all[n].key] ?? null); d.draw(); fetchRow(d); d.top(); };
  const panel = ui.dialog({
    side: true, title: () => all[n].ref, sub: () => tool.rules[all[n].rule].name, onclose: () => { record(); AT.refresh(); },
    body: (d) => {
      const x = all[n], a = AT.responseOf(st, x), rule = tool.rules[x.rule], input = x.at && tool.inputs.find((i) => i.id === x.at[0]), locked = AT.isLocked(id), save = (change) => { setResponse(id, x, change); d.draw(); };
      const others = st.result.exceptions.filter((o) => o.rule === x.rule && o.key !== x.key && AT.responseOf(st, o).status === 'open');
      return [
        h('p', { class: 'at-found' }, x.detail),
        h('dl', { class: 'vf-dl' }, h('dt', null, 'Amount'), h('dd', null, x.amount == null ? h('span', { class: 'vf-missing' }, 'None') : h('span', { class: 'at-row' }, AT.fmt.money(x.amount, 2), ui.size(x.size))), input && [h('dt', null, 'Where'), h('dd', null, `${input.name}, line ${AT.fmt.count(x.at[1])}`)], h('dt', null, 'What to do'), h('dd', { class: 'at-flow' }, rule.next), x.link && [h('dt', null, 'Source'), h('dd', null, ui.outside(x.link, 'Open the record'))]),
        x.passage && h('blockquote', { class: 'at-passage' }, marked(x.passage, x.marks)),
        row && h('details', { class: 'at-more', 'data-keep': 'source-row', open: Boolean(view.rowOpen), ontoggle: (e) => { view.rowOpen = e.target.open; } }, h('summary', null, 'The row in the file'), h('dl', { class: 'vf-dl at-rowdata' }, row.header.map((name, k) => [h('dt', null, String(name ?? '') || AT.columnName(k)), h('dd', { class: 'at-flow' }, String(row.cells[k] ?? '') || '—')]))),
        h('h3', { class: 'at-sub' }, 'Your response'),
        locked && ui.message('info', 'This workpaper is signed.', 'Reopen it to change a response.'),
        a.was && ui.message('warning', 'This has changed since your last response.', `It was marked as ${a.was === 'error' ? 'an error' : 'explained'} before the latest run. Check that your note still holds.`),
        ui.choices({ id: 'x-status', label: 'Response', value: a.status, options: Object.entries(AT.RESPONSES), disabled: locked, onsave: (status) => save({ status }) }),
        a.status === 'error' && h('div', { class: 'at-form' },
          ui.field({ id: 'x-amount', label: 'Amount of the error', help: 'Use a minus sign if the balance is too low.' }, ui.input({ id: 'x-amount', type: 'money', value: a.amount, disabled: locked, onsave: (amount) => save({ amount }) })),
          ui.field({ id: 'x-area', label: 'Affects' }, ui.pick({ id: 'x-area', value: a.area, disabled: locked, options: [['', 'Choose'], ...AT.AREAS.map((v) => [v, v])], onsave: (area) => save({ area }) })),
          ui.field({ id: 'x-type', label: 'Type' }, ui.pick({ id: 'x-type', value: a.type, disabled: locked, options: Object.entries(AT.ERROR_TYPES), onsave: (type) => save({ type }) })),
          h('div', { class: 'at-tickline' }, ui.tick({ id: 'x-corrected', label: 'Management has corrected it', checked: a.corrected, disabled: locked, onsave: (corrected) => save({ corrected }) }))),
        ui.field({ id: 'x-note', label: a.status === 'explained' ? 'Why it isn’t an error' : 'Note', optional: a.status !== 'explained' }, ui.area({ id: 'x-note', rows: 4, value: a.note, disabled: locked, onsave: (note) => { AT.respond(st, x, { note }); app.changed = true; } })),
        !locked && a.status !== 'open' && others.length > 0 && h('p', { class: 'at-help' }, ui.linkButton(`Give the same response to the other ${others.length === 1 ? 'one' : AT.fmt.count(others.length)} from this check`, async () => {
          if (!await ui.confirm({ title: others.length === 1 ? 'Respond to one more?' : `Respond to ${AT.fmt.count(others.length)} more?`, text: [`Each one still to clear under “${rule.name}” gets this response and note.`, a.status === 'error' ? 'Each keeps its own amount.' : 'Make sure the note is true for every one of them.'], yes: 'Give the same response' })) return;
          const { status, note, type, area, corrected } = AT.responseOf(st, x);
          for (const o of others) AT.respond(st, o, { status, note, type, area, corrected, amount: o.amount });
          AT.log(id, `Gave ${AT.fmt.count(others.length)} more exceptions under “${rule.name}” the same response as “${x.ref}”.`); AT.changed(id); d.draw();
        }, { id: 'x-same' })),
      ];
    },
    foot: (d) => [ui.button('Previous', { icon: 'ChevronLeft', id: 'x-back', disabled: all.length < 2, onclick: () => move(d, -1) }), ui.button('Next', { icon: 'ChevronRight', id: 'x-next', disabled: all.length < 2, onclick: () => move(d, 1) }), h('span', { class: 'vf-filterbar__count' }, `${AT.fmt.count(n + 1)} of ${AT.fmt.count(all.length)}`), ui.button('Done', { kind: 'primary', id: 'x-done', onclick: d.close })],
  });
  fetchRow(panel);
};

const exceptionsCard = (tool, st) => {
  const all = st.result.exceptions, f = (view.filters[tool.id] ??= { q: '', rule: 'all', size: 'all', status: 'all' }), list = h('div', { class: 'at-results' }), count = h('span', { class: 'vf-filterbar__count', role: 'status' });
  if (!all.length) return ui.card('Exceptions', { id: 'exceptions' }, ui.empty('CheckmarkCircle', 'No exceptions', 'Every check that ran came back clean. Read what the tool can’t judge before you conclude.'));
  const rules = Object.entries(tool.rules).filter(([id]) => st.result.rules[id].found), sizes = Object.entries(AT.SIZES).filter(([id]) => all.some((x) => x.size === id));
  if (!rules.some(([id]) => id === f.rule)) f.rule = 'all';
  if (!sizes.some(([id]) => id === f.size)) f.size = 'all';
  const draw = () => {
    const q = AT.norm(f.q), hit = all.filter((x) => { const a = AT.responseOf(st, x); return (f.rule === 'all' || x.rule === f.rule) && (f.size === 'all' || x.size === f.size) && (f.status === 'all' || a.status === f.status) && (!q || AT.norm(`${x.ref} ${x.detail} ${a.note}`).includes(q)); });
    count.textContent = `${AT.fmt.count(hit.length)} of ${AT.plural(all.length, 'exception')}`;
    const show = (x, order) => AT.openException(tool.id, x.key, order);
    list.replaceChildren(ui.grid({
      id: `x-${tool.id}`, label: 'Exceptions, largest first', rows: hit, noun: 'exception', empty: 'Nothing matches these filters.', onrow: show,
      columns: [
        { id: 'ref', name: 'What was found', wrap: true, by: (x) => x.ref, cell: (x, order) => h('div', { class: 'at-two' }, h('button', { type: 'button', class: 'at-rowlink', id: `x-${x.key}`, onclick: () => show(x, order) }, x.ref), h('span', { class: 'at-two__sub' }, x.detail)) },
        { id: 'rule', name: 'Check', hide: true, wrap: true, by: (x) => tool.rules[x.rule].name, cell: (x) => tool.rules[x.rule].name },
        { id: 'amount', name: 'Amount ($)', type: 'money', by: (x) => (x.amount == null ? null : Math.abs(x.amount)), cell: (x) => (x.amount == null ? h('span', { class: 'vf-missing', 'aria-label': 'No amount' }, '—') : AT.show(x.amount, 'money')) },
        { id: 'size', name: 'Size', hide: true, by: (x) => AT.SIZES[x.size].rank, cell: (x) => ui.size(x.size) },
        { id: 'status', name: 'Response', by: (x) => ['open', 'error', 'explained'].indexOf(AT.responseOf(st, x).status), cell: (x) => ui.response(AT.responseOf(st, x)) },
      ],
    }));
  };
  const pick = (k, label, options) => ui.pick({ id: `f-${tool.id}-${k}`, label, value: f[k], options, onsave: (v) => { f[k] = v; draw(); } });
  draw();
  return ui.card('Exceptions', { id: 'exceptions', sub: 'Open each one to see what to do and record your response.' }, h('div', { class: 'vf-filterbar' }, h('div', { class: 'vf-filterbar__start' }, ui.search({ id: `f-${tool.id}-q`, value: f.q, placeholder: 'Find an exception', oninput: (v) => { f.q = v; draw(); } }),
    pick('status', 'Response', [['all', 'Any response'], ...Object.entries(AT.RESPONSES)]), rules.length > 1 && pick('rule', 'Check', [['all', 'All checks'], ...rules.map(([id, r]) => [id, `${r.name} (${AT.fmt.count(st.result.rules[id].found)})`])]), sizes.length > 1 && pick('size', 'Size', [['all', 'Any size'], ...sizes.map(([id, s]) => [id, s.name])])), h('div', { class: 'vf-filterbar__end' }, count)), list);
};

// --------------------------------------------------------------- results

const RULE_BADGES = { found: 'warning', clear: 'success', skipped: 'neutral' };
const rulesCard = (tool, st) => ui.card('Checks', { id: 'checks' }, ui.grid({
  id: `rules-${tool.id}`, label: 'Checks and what each one found', size: 40, noun: 'check', rows: Object.entries(tool.rules).map(([id, r]) => ({ id, ...r, ...st.result.rules[id] })),
  columns: [
    { id: 'name', name: 'Check', wrap: true, cell: (r) => h('div', { class: 'at-two' }, r.state === 'found' ? h('button', { type: 'button', class: 'at-rowlink', id: `rule-${r.id}`, onclick: () => { view.filters[tool.id] = { q: '', size: 'all', status: 'all', rule: r.id }; AT.refresh(); setTimeout(() => document.getElementById('exceptions')?.scrollIntoView({ block: 'start' }), 60); } }, r.name) : h('span', null, r.name), h('span', { class: 'at-two__sub' }, r.how)) },
    { id: 'tested', name: 'Tested', type: 'count', hide: true, cell: (r) => (r.state === 'skipped' ? '—' : AT.fmt.count(r.tested)) }, { id: 'found', name: 'Found', type: 'count', cell: (r) => (r.state === 'skipped' ? '—' : AT.fmt.count(r.found)) }, { id: 'amount', name: 'Amount ($)', type: 'money', hide: true, cell: (r) => (r.amount ? AT.show(r.amount, 'money') : '—') },
    { id: 'state', name: 'Result', wrap: true, by: (r) => ['found', 'skipped', 'clear'].indexOf(r.state), cell: (r) => h('div', { class: 'at-two' }, ui.badge(RULE_BADGES[r.state], AT.RULE_STATES[r.state]), r.state === 'skipped' && h('span', { class: 'at-two__sub' }, `${r.reason || 'Not needed for this data'}.`.replace(/\.\.$/, '.'))) }],
}));

/** A result table where the auditor types what they found, such as a sampled item's correct amount. */
const entryGrid = (tool, st, t) => {
  const locked = AT.isLocked(tool.id), cell = (r, e) => {
    const id = `entry-${tool.id}-${r._key}-${e.id}`, v = st.entries[r._key]?.[e.id] ?? r[e.id] ?? null, save = (x) => AT.saveEntry(tool.id, r._key, e.id, x), label = `${e.name}, ${r[t.columns[0].id]}`;
    if (e.type === 'choice') return ui.pick({ id, label, value: v ?? '', disabled: locked, options: [['', 'Choose'], ...e.options], onsave: save });
    return ui.input({ id, label, type: e.type, value: v, disabled: locked, onsave: save });
  };
  return ui.grid({ id: `t-${tool.id}-${t.id}`, label: t.title, rows: t.rows, empty: t.empty, noun: 'item', columns: [...t.columns.map((c) => ({ ...c, wrap: !c.type || c.type === 'text' })), ...t.entry.map((e) => ({ id: e.id, name: e.name, plain: true, cell: (r) => h('div', { class: `at-entry at-entry--${e.type ?? 'text'}` }, cell(r, e)) }))] });
};

const applyMateriality = (values) => {
  const names = { materiality: 'Materiality', performance: 'Performance materiality', trivial: 'Clearly trivial' };
  ui.dialog({
    title: 'Use these amounts?', sub: 'Every tool sizes its exceptions against them, so results will need another run.',
    body: () => h('dl', { class: 'vf-dl' }, Object.entries(names).map(([k, name]) => [h('dt', null, name), h('dd', null, `${AT.fmt.money(values[k])}${app.eng[k] != null && app.eng[k] !== values[k] ? `, now ${AT.fmt.money(app.eng[k])}` : ''}`)])),
    foot: (d) => [ui.button('Use these amounts', { kind: 'primary', id: 'use-materiality', 'data-first': true, onclick: () => { d.close(); for (const k of Object.keys(names)) AT.setEngagement(k, values[k]); AT.log('analytics', `Set materiality to ${AT.fmt.money(values.materiality)}.`); ui.toast('Materiality set.'); } }), ui.button('Cancel', { id: 'use-cancel', onclick: d.close })],
  });
};

const resultsTab = (tool, st) => {
  const r = st.result, missing = AT.notReady(tool.id);
  if (!r) return missing ? ui.card('', {}, ui.empty('Document', 'No results yet', missing, ui.button('Go to data', { id: 'go-data', onclick: () => AT.go(`${tool.id}-data`) }))) : ui.card('', {}, ui.empty('TaskList', 'Ready to run', 'The files are loaded. Check the matched columns, then run the checks.', runButton(tool, st, 'run-empty')));
  const typed = r.tables.filter((t) => t.entry), plain = r.tables.filter((t) => !t.entry);
  return h('div', { class: 'at-stack' },
    h('div', { class: 'at-tiles' }, r.metrics.map((m) => ui.tile(m.label, m.kind === 'money' ? AT.fmt.money(m.value) : AT.show(m.value, m.kind), m.note))),
    r.notes.length > 0 && ui.message('info', 'Worth knowing.', r.notes.length === 1 ? r.notes[0] : h('ul', { class: 'at-list' }, r.notes.map((n) => h('li', null, n)))),
    r.actions.map((a) => h('div', { class: 'at-row' }, ui.button(a.label, { icon: 'Checkmark', id: `act-${a.id}`, onclick: () => applyMateriality(a.values) }))),
    typed.map((t) => ui.card(t.title, { id: `table-${t.id}`, sub: 'Type what you found. The projection and the limit update by themselves.' }, entryGrid(tool, st, t))),
    exceptionsCard(tool, st), rulesCard(tool, st),
    r.charts.map((c) => ui.bars({ id: c.id, title: c.title, data: c.data, kind: c.kind })),
    plain.map((t) => ui.card(t.title, { id: `table-${t.id}` }, ui.grid({ id: `t-${tool.id}-${t.id}`, label: t.title, columns: t.columns.map((c) => ({ ...c, wrap: !c.type || c.type === 'text' })), rows: t.rows, total: t.total, empty: t.empty, size: 25 }))));
};

// ------------------------------------------------------------- workpaper

const sign = (tool, st, role) => {
  if (!app.user) { AT.nameDialog(() => sign(tool, st, role)); return; }
  st[role] = { name: app.user, on: AT.nowTime() };
  AT.log(tool.id, role === 'prepared' ? 'Signed as preparer.' : 'Signed as reviewer.');
  AT.changed(tool.id);
};

const reopen = (tool, st) => {
  let why = '';
  ui.dialog({
    title: 'Reopen this workpaper?', sub: 'Both sign-offs are removed. The log keeps who signed and why it was reopened.',
    body: () => ui.field({ id: 'reopen-why', label: 'Why are you reopening it?' }, ui.area({ id: 'reopen-why', rows: 3, value: '', 'data-first': true, onsave: (v) => { why = v; } })),
    foot: (d) => [ui.button('Reopen', { kind: 'primary', id: 'reopen-yes', onclick: () => { if (!why.trim()) { document.getElementById('reopen-why').focus(); return; } const signed = [st.prepared, st.reviewed].filter(Boolean).map((s) => s.name).join(' and '); st.prepared = null; st.reviewed = null; AT.log(tool.id, `Reopened after ${signed} had signed. Reason: ${why.trim()}`); d.close(); AT.changed(tool.id); } }), ui.button('Cancel', { id: 'reopen-no', onclick: d.close })],
  });
};

/** Files in the workpaper: the figures on one line, with the fingerprint and notes below. */
const fileParts = (s) => s.rows.map(([name, file, rows, total, ledger, diff, notes]) => {
  const [title, sha] = file.split('\n'), money = (v) => (v == null ? '—' : AT.fmt.money(v, 2));
  return h('div', { class: 'at-paper__file' }, h('p', null, h('strong', null, name), `: ${title}${rows == null ? '' : `, ${AT.plural(rows, 'row')}`}`), total != null && h('dl', { class: 'at-figures' }, [['Total', total], ...(ledger == null ? [] : [['Ledger', ledger], ['Difference', diff]])].map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, money(v))))), notes !== '—' && h('p', { class: 'at-flow' }, notes), sha && h('p', { class: 'at-two__sub' }, sha));
});

const section = (s) => (s.id === 'files' ? h('section', { class: 'at-paper__part' }, h('h3', { class: 'at-sub' }, s.title), fileParts(s)) : table(s));
const table = (s, extra = '') => {
  const text = (v, c) => (v == null || v === '' ? '—' : typeof v === 'number' ? AT.show(v, c.type, c.dp) : String(v).split('\n').map((line, k) => [k > 0 && h('br'), line]));
  const main = (s.columns ?? []).map((c, i) => [c, i]).filter(([c]) => !c.under), below = (r) => s.columns.map((c, i) => c.under && r[i] && h('span', { class: 'at-two__sub' }, text(r[i], c)));
  return h('section', { class: `at-paper__part ${extra}`.trim() }, h('h3', { class: 'at-sub' }, s.title), s.text && h('p', { class: 'at-flow' }, s.text), s.items && h('ul', { class: 'at-list' }, s.items.map((t) => h('li', null, t))),
    s.columns && h('div', { class: 'vf-grid', tabindex: 0, role: 'region', 'aria-label': s.title }, h('table', { class: 'vf-grid__table at-paper__table' }, h('thead', null, h('tr', null, main.map(([c]) => h('th', { class: `vf-grid__head${NUM(c) ? ' is-num' : ''}`, scope: 'col' }, c.name)))),
      h('tbody', null, s.rows.map((r) => h('tr', { class: 'vf-grid__row' }, main.map(([c, i], k) => h('td', { class: NUM(c) ? 'is-num' : 'is-wrap' }, k ? text(r[i], c) : h('div', { class: 'at-two' }, h('span', null, text(r[i], c)), below(r))))))))));
};
const NUM = (c) => ['money', 'count', 'number', 'pct'].includes(c.type);

/** What only the printed workpaper needs: every response, the checklist and the sign-offs. */
const printed = (tool, st, line) => [
  st.result.exceptions.length > 0 && table({ title: 'Responses', columns: [{ name: 'Item' }, { name: 'Found', under: true }, { name: 'Check' }, { name: 'Amount ($)', type: 'money', dp: 2 }, { name: 'Response' }, { name: 'Note' }], rows: st.result.exceptions.slice(0, 1000).map((x) => { const a = AT.responseOf(st, x); return [x.ref, x.detail, tool.rules[x.rule].name, x.amount, a.status === 'error' ? (a.corrected ? 'Error, corrected' : 'Error') : AT.RESPONSES[a.status], a.note]; }) }, 'at-print'),
  table({ title: 'Checklist', columns: [{ name: 'Step' }, { name: 'Done' }], rows: tool.checklist.map((c, i) => [c, st.checks[i] ? 'Yes' : 'No']) }, 'at-print'),
  h('section', { class: 'at-paper__part at-print' }, h('h3', { class: 'at-sub' }, 'Conclusion and sign-off'), h('p', { class: 'at-flow' }, st.conclusion || 'Not written yet.'), line('Prepared by', st.prepared), line('Reviewed by', st.reviewed)),
];

const paperTab = (tool, st) => {
  const locked = AT.isLocked(tool.id), blocks = AT.signBlocks(tool, st), unticked = tool.checklist.filter((_, i) => !st.checks[i]).length, same = app.user && st.prepared && AT.norm(app.user) === AT.norm(st.prepared.name), missing = h('ul', { class: 'at-list' }, blocks.map((b) => h('li', null, b)));
  const line = (role, s) => h('div', { class: 'at-sign' }, h('span', { class: 'at-quiet' }, role), s ? h('span', null, `${s.name}, ${AT.fmt.dateTime(s.on)}`) : h('span', { class: 'vf-missing' }, 'Not signed'));
  return h('div', { class: 'at-columns' },
    h('div', { class: 'at-stack' },
      ui.card(tool.name, { id: 'paper', class: 'at-paper', sub: `${app.eng.agency || 'No agency set'}, year ended ${AT.fmt.longDate(app.eng.balance)}. Standards: ${tool.standards.join(', ')}.` },
        h('p', { class: 'at-help' }, AT.runLine(st)), AT.usesSample(st) && h('p', { class: 'at-print' }, h('strong', null, AT.SAMPLE_WARNING)),
        AT.paperSections(tool, st, app.eng).map((s) => section(s)),
        st.result && printed(tool, st, line)),
      ui.card('Activity', { id: 'activity' }, ui.grid({ id: `log-${tool.id}`, label: 'Activity', rows: [...st.log].reverse(), size: 15, noun: 'entry', empty: 'Nothing yet.', columns: [{ id: 'at', name: 'When', plain: true, cell: (l) => AT.fmt.dateTime(l.at) }, { id: 'who', name: 'Who', plain: true, cell: (l) => l.who || h('span', { class: 'vf-missing' }, 'Name not set') }, { id: 'what', name: 'What', plain: true, wrap: true }] }))),
    h('div', { class: 'at-stack at-finish' },
      ui.card('Checklist', { id: 'checklist' }, h('div', { class: 'at-ticks' }, tool.checklist.map((c, i) => ui.tick({ id: `check-${tool.id}-${i}`, label: c, checked: Boolean(st.checks[i]), disabled: locked, onsave: (v) => { st.checks[i] = v; AT.changed(tool.id); } })))),
      ui.card('Conclusion', { id: 'conclusion' }, ui.area({ id: `conclusion-${tool.id}`, label: 'Conclusion', rows: 6, value: st.conclusion, disabled: locked, placeholder: 'What did the work show, and does it meet the objective?', onsave: (v) => { st.conclusion = v; app.changed = true; }, onleave: () => AT.changed(tool.id) })),
      ui.card('Sign-off', { id: 'signoff' }, line('Prepared by', st.prepared), line('Reviewed by', st.reviewed),
        !st.prepared && blocks.length > 0 && (view.tried === tool.id ? ui.message('error', 'Not signed yet.', missing) : [h('p', { class: 'at-help' }, 'Before you can sign:'), missing]),
        !st.prepared && !blocks.length && unticked > 0 && ui.message('info', '', `${AT.plural(unticked, 'checklist item')} ${unticked === 1 ? 'isn’t' : 'aren’t'} ticked. Tick ${unticked === 1 ? 'it' : 'them'}, or say in the conclusion why not.`),
        st.prepared && !st.reviewed && same && h('p', { class: 'at-help' }, `Someone other than ${st.prepared.name} has to review it. `, ui.linkButton('Change your name', () => AT.nameDialog(), { id: 'sign-name' })),
        h('div', { class: 'at-row' }, !st.prepared && ui.button('Sign as preparer', { kind: blocks.length ? '' : 'primary', id: 'sign-prepared', onclick: () => { if (AT.signBlocks(tool, st).length) { view.tried = tool.id; AT.refresh(); } else { view.tried = ''; sign(tool, st, 'prepared'); } } }), st.prepared && !st.reviewed && ui.button('Sign as reviewer', { kind: 'primary', id: 'sign-reviewed', disabled: Boolean(same), onclick: () => sign(tool, st, 'reviewed') }), st.prepared && ui.button('Reopen', { id: 'sign-reopen', onclick: () => reopen(tool, st) })))));
};

// ------------------------------------------------------------------ page

const runButton = (tool, st, id = 'run') => ui.button(st.result ? 'Run again' : 'Run checks', { kind: (!st.result || st.stale) && !AT.notReady(tool.id) ? 'primary' : '', icon: 'ArrowClockwise', id, disabled: Boolean(view.busy) || AT.isLocked(tool.id), onclick: async () => { if (await AT.runTool(tool.id)) AT.go(`${tool.id}-results`); } });

AT.pages.tool = (tool, tab) => {
  const st = AT.toolState(tool.id), p = AT.progressOf(tool, st), problem = view.problems[tool.id], locked = AT.isLocked(tool.id);
  return [
    AT.pageHead(tool.name, [ui.progress(p), h('span', null, tool.standards.join(', ')), st.ranAt && h('span', { class: st.stale ? 'vf-fresh vf-fresh--stale' : 'vf-fresh' }, st.stale && ui.icon('Warning', 16), `Last run ${AT.fmt.dateTime(st.ranAt)}`)],
      [runButton(tool, st), st.result && ui.button('Export to Excel', { icon: 'ArrowDownload', id: 'export', onclick: () => AT.exportTool(tool.id) }), tab === 'paper' && !window.claude && ui.button('', { icon: 'Document', title: 'Print the workpaper', id: 'print', onclick: () => window.print() })],
      h('nav', { class: 'vf-crumbs', 'aria-label': 'Breadcrumb' }, h('ol', null, h('li', null, h('a', { href: '#home' }, 'Audit tools'), h('span', { class: 'vf-crumbs__sep', 'aria-hidden': 'true' }, '/')), h('li', { 'aria-current': 'page' }, `${tool.rank}. ${tool.short}`)))),
    h('p', { class: 'at-purpose' }, tool.purpose),
    h('nav', { class: 'vf-tabs at-tabs', 'aria-label': 'Parts of this tool' }, TABS.map(([id, name, icon]) => h('a', { class: `vf-tab${tab === id ? ' is-selected' : ''}`, href: `#${tool.id}-${id}`, id: `tab-${id}`, 'aria-current': tab === id ? 'page' : null }, ui.icon(icon), h('span', { class: 'vf-tab__label', 'data-text': name }, name), id === 'results' && st.result && h('span', { class: 'vf-tab__count' }, AT.fmt.count(p.total))))),
    h('div', { class: 'at-page' },
      problem && ui.message('error', 'The checks can’t run yet.', problem),
      locked && ui.message(st.stale ? 'warning' : 'info', `Signed by ${st.prepared.name}${st.reviewed ? ` and reviewed by ${st.reviewed.name}` : ''}.`, st.stale ? 'The engagement’s materiality or dates have changed since. Reopen it and run the checks again.' : 'It can’t be changed unless you reopen it.', tab !== 'paper' && ui.button('Reopen', { small: true, id: 'reopen-bar', onclick: () => reopen(tool, st) })),
      !problem && !locked && st.stale && st.result && ui.message('warning', 'These results are out of date.', AT.notReady(tool.id) || 'Something changed since the last run.', !AT.notReady(tool.id) && ui.button('Run again', { small: true, id: 'run-stale', disabled: Boolean(view.busy), onclick: () => AT.runTool(tool.id) })),
      { data: dataTab, setup: setupTab, results: resultsTab, paper: paperTab }[tab](tool, st)),
  ];
};
