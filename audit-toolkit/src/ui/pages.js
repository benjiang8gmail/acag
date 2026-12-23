// The pages that cover the whole engagement: the list of tools, the
// engagement's details, and the summary of errors.

const { h, ui, app, view } = AT;

const head = (title, meta, actions, crumbs) => h('header', { class: 'vf-pagehead' }, crumbs,
  h('div', { class: 'vf-pagehead__row' }, h('div', { class: 'vf-pagehead__titles' }, h('h1', { class: 'vf-pagehead__title', id: 'page-title', tabindex: -1 }, title), meta && h('div', { class: 'vf-pagehead__meta' }, meta)), actions && h('div', { class: 'vf-pagehead__actions' }, actions)));
AT.pageHead = head;

const who = () => `${app.eng.agency || 'No agency set'}, year ended ${AT.fmt.longDate(app.eng.balance)}`;
const share = (v) => (v == null ? '—' : AT.fmt.pct(v, v < 0.1 ? 1 : 0));

// ------------------------------------------------------------------ home

const STATUS = [['all', 'All tools'], ['open', 'Exceptions to clear'], ['signed', 'Signed'], ['new', 'Not started']];

AT.pages = {};

AT.pages.home = () => {
  const rows = AT.tools.map((tool) => ({ tool, st: app.tools[tool.id], p: AT.progressOf(tool, app.tools[tool.id]) }));
  const found = AT.sum(rows, (r) => r.p.total), open = AT.sum(rows, (r) => r.p.open), signed = rows.filter((r) => r.st?.prepared && !r.st.stale).length, reviewed = rows.filter((r) => r.st?.reviewed && !r.st.stale).length;
  const totals = AT.errorTotals(AT.errorList(app), app.eng), worst = totals.areas[0], f = (view.filters.home ??= { q: '', status: 'all' });
  const list = h('div', { id: 'tools' }), count = h('span', { class: 'vf-filterbar__count', role: 'status' });
  const draw = () => {
    const q = AT.norm(f.q), hit = rows.filter(({ tool, st, p }) => (!q || AT.norm([tool.name, tool.short, tool.purpose, ...tool.standards].join(' ')).includes(q)) && (f.status === 'all' || (f.status === 'open' && p.open) || (f.status === 'signed' && st?.prepared) || (f.status === 'new' && p.id === 'new')));
    count.textContent = `${hit.length} of ${rows.length} tools`;
    list.replaceChildren(ui.grid({
      id: 'home', label: 'Tools, most useful first', size: 100, rows: hit, empty: 'No tool matches. Clear the search or choose another status.', onrow: ({ tool }) => AT.go(tool.id),
      columns: [
        { id: 'rank', name: 'Rank', type: 'count', by: (r) => r.tool.rank, cell: (r) => r.tool.rank },
        { id: 'tool', name: 'Tool', wrap: true, by: (r) => r.tool.name, cell: ({ tool }) => h('div', { class: 'at-two' }, h('a', { href: `#${tool.id}`, class: 'at-two__main' }, tool.name), h('span', { class: 'at-two__sub' }, tool.purpose)) },
        { id: 'status', name: 'Status', by: (r) => ['open', 'stale', 'loaded', 'cleared', 'prepared', 'reviewed', 'new'].indexOf(r.p.id), cell: (r) => (view.ready ? ui.progress(r.p) : h('span', { class: 'vf-skel at-skel' })) },
        { id: 'found', name: 'Exceptions', type: 'count', hide: true, by: (r) => (r.st?.result ? r.p.total : null), cell: (r) => (r.st?.result ? AT.fmt.count(r.p.total) : '—') },
        { id: 'signed', name: 'Signed by', hide: true, by: (r) => r.st?.prepared?.name ?? '', cell: ({ st }) => (st?.prepared ? h('div', { class: 'at-two' }, h('span', null, st.reviewed?.name ?? st.prepared.name), h('span', { class: 'at-two__sub' }, st.reviewed ? 'Reviewer' : 'Preparer')) : h('span', { class: 'vf-missing', 'aria-label': 'Not signed' }, '—')) },
      ],
    }));
  };
  draw();
  const stale = AT.tools.filter((t) => app.tools[t.id]?.stale && !AT.isLocked(t.id) && !AT.notReady(t.id));
  return [
    head('Audit tools', [h('span', null, who()), h('span', null, 'Ranked from most to least useful')], stale.length > 0 && ui.button(`Rerun ${stale.length} out of date`, { icon: 'ArrowClockwise', id: 'rerun-all', onclick: async () => { for (const t of stale) await AT.runTool(t.id); } })),
    h('div', { class: 'at-page' },
      h('div', { class: 'at-tiles' },
        ui.tile('Exceptions to clear', view.ready ? AT.fmt.count(open) : '…', `${AT.fmt.count(found)} found so far`),
        ui.tile('Errors not corrected', view.ready ? AT.fmt.moneyShort(totals.gross) : '…', worst ? `${worst.area} is the largest, at ${worst.share == null ? AT.fmt.moneyShort(worst.gross) : `${share(worst.share)} of materiality`}` : 'None recorded', totals.material ? 'danger' : ''),
        ui.tile('Workpapers signed', view.ready ? `${signed} of ${rows.length}` : '…', reviewed === signed && signed ? 'All reviewed' : `${reviewed} reviewed`)),
      h('div', { class: 'vf-filterbar' }, h('div', { class: 'vf-filterbar__start' }, ui.search({ id: 'home-search', value: f.q, placeholder: 'Find a tool or standard', oninput: (v) => { f.q = v; draw(); } }), ui.pick({ id: 'home-status', label: 'Status', value: f.status, options: STATUS, onsave: (v) => { f.status = v; draw(); } })), h('div', { class: 'vf-filterbar__end' }, count)),
      list),
  ];
};

// ------------------------------------------------------------ engagement

const engagementFields = (eng, save, prefix) => [
  h('div', { class: 'at-form' },
    ui.field({ id: `${prefix}-agency`, label: 'Agency being audited' }, ui.input({ id: `${prefix}-agency`, value: eng.agency, onsave: (v) => save('agency', v), 'data-first': true })),
    ui.field({ id: `${prefix}-balance`, label: 'Balance date' }, ui.input({ id: `${prefix}-balance`, type: 'date', value: eng.balance, onsave: (v) => v && save('balance', v) })),
    ui.field({ id: `${prefix}-aliases`, label: 'Other names it goes by', optional: true, wide: true, help: 'One per line. The Hansard tool searches for these as well.' }, ui.area({ id: `${prefix}-aliases`, rows: 2, value: eng.aliases, onsave: () => {}, onleave: () => save('aliases', document.getElementById(`${prefix}-aliases`).value.trim()) }))),
  h('h3', { class: 'at-sub' }, 'Materiality'),
  h('p', { class: 'at-help' }, 'Every exception is sized against these amounts. You can leave them blank now and work them out in ', prefix === 'eng' ? h('a', { href: '#analytics' }, 'Planning analytics') : 'Planning analytics', '.'),
  h('div', { class: 'at-form at-form--three' }, [['materiality', 'Materiality'], ['performance', 'Performance materiality'], ['trivial', 'Clearly trivial']].map(([k, name]) => ui.field({ id: `${prefix}-${k}`, label: name }, ui.input({ id: `${prefix}-${k}`, type: 'money', value: eng[k], onsave: (v) => save(k, v) })))),
];

const STAYS = 'Files you load stay in this page. Nothing is sent anywhere, and nothing is kept after you close it.';

/** Ask for the details of a new engagement. then runs once it exists. */
AT.newDialog = async (then) => {
  if (app.changed && !app.sample && !(await ui.confirm({ title: 'Close this engagement?', text: 'It has changes that aren’t saved. They’ll be lost.', yes: 'Close without saving', danger: true }))) return;
  const eng = AT.newEngagement();
  let user = app.sample ? '' : app.user;
  ui.dialog({
    title: 'Start a new engagement', sub: STAYS,
    body: () => [engagementFields(eng, (k, v) => { eng[k] = v; }, 'new'), h('h3', { class: 'at-sub' }, 'You'), h('div', { class: 'at-form' }, ui.field({ id: 'new-user', label: 'Your name', help: 'Shown in the activity log and on sign-offs.' }, ui.input({ id: 'new-user', value: user, onsave: (v) => { user = v; } })))],
    foot: (d) => [ui.button('Start', { kind: 'primary', id: 'new-start', onclick: async () => {
      const box = document.getElementById('new-agency');
      if (!eng.agency) { box.setAttribute('aria-invalid', 'true'); const e = document.getElementById('new-agency-error'); e.textContent = 'Enter the agency’s name.'; e.hidden = false; box.focus(); return; }
      d.close(); await AT.startNew(eng, user); then?.();
    } }), ui.button('Cancel', { id: 'new-cancel', onclick: d.close })],
  });
};

AT.saveDialog = () => {
  const files = Object.values(app.tools).flatMap((st) => Object.values(st.inputs)).filter((i) => i.handle && !i.sample).length;
  let data = false;
  const save = (d) => { d.close(); AT.saveEngagement(data); };
  ui.dialog({
    title: 'Save the engagement', sub: 'Saves one file with your settings, results, responses and sign-offs.',
    body: (d) => [
      files > 0 && ui.tick({ id: 'save-data', label: `Include the client’s rows from ${AT.plural(files, 'file')}`, checked: data, onsave: (v) => { data = v; d.draw(); } }),
      files > 0 && h('p', { class: 'at-help' }, data ? 'The checks can rerun as soon as you open the file.' : 'You’ll need to load the client’s files again to rerun the checks. The app tells you if a file has changed.'),
      ui.message('warning', 'Store it like any other audit file.', 'Results and exceptions are always saved, and they can include names and amounts.')],
    foot: (d) => [ui.button('Save', { kind: 'primary', icon: 'ArrowDownload', id: 'save-now', 'data-first': true, onclick: () => save(d) }), ui.button('Cancel', { id: 'save-cancel', onclick: d.close })],
  });
};

/** Open a saved engagement, after checking that nothing unsaved would be lost. */
AT.openDialog = async () => {
  if (app.changed && !app.sample && !(await ui.confirm({ title: 'Open another engagement?', text: 'This one has changes that aren’t saved. They’ll be lost.', yes: 'Open without saving', danger: true }))) return;
  ui.dialog({ title: 'Open an engagement', sub: 'Choose a file you saved from this app.', body: (d) => ui.drop({ id: 'open-file', text: 'Drop the .json file here, or choose it.', accept: '.json,application/json', onfile: async (f) => { d.close(); await AT.openEngagement(f); } }) });
};

AT.nameDialog = (then) => {
  let name = app.user;
  const done = (d) => { app.user = name.trim(); d.close(); AT.refresh(); if (app.user) then?.(); };
  ui.dialog({
    title: 'Your name', sub: 'Shown in the activity log and on sign-offs. It isn’t kept when you close the page.',
    body: (d) => ui.field({ id: 'my-name', label: 'Name' }, h('div', { class: 'vf-input' }, h('input', { id: 'my-name', class: 'vf-input__el', 'data-first': true, value: name, autocomplete: 'off', oninput: (e) => { name = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') done(d); } }))),
    foot: (d) => [ui.button('Save', { kind: 'primary', id: 'name-save', onclick: () => done(d) }), ui.button('Cancel', { id: 'name-cancel', onclick: d.close })],
  });
};

AT.pages.engagement = () => [
  head('Engagement', [h('span', null, 'These details apply to every tool')]),
  h('div', { class: 'at-page' }, h('div', { class: 'at-columns' },
    ui.card('Details', { id: 'details' }, engagementFields(app.eng, AT.setEngagement, 'eng')),
    h('div', { class: 'at-stack' },
      ui.card('You', { id: 'you' }, ui.field({ id: 'eng-user', label: 'Your name', help: 'Shown in the activity log and on sign-offs.' }, ui.input({ id: 'eng-user', value: app.user, onsave: (v) => { app.user = v; AT.refresh(); } }))),
      ui.card('Files', { id: 'files', sub: STAYS }, h('p', { class: 'at-help' }, app.sample ? 'This is the made-up engagement.' : app.savedAt ? `Last saved ${AT.fmt.dateTime(app.savedAt)}${app.changed ? ', with changes since' : ''}.` : 'Not saved yet.'),
        h('div', { class: 'at-row' }, ui.button('Save', { icon: 'ArrowDownload', id: 'eng-save', onclick: AT.saveDialog }), ui.button('Open', { icon: 'Folder', id: 'eng-open', onclick: AT.openDialog }), ui.button('Start a new engagement', { icon: 'Add', id: 'eng-new', onclick: () => AT.newDialog() })),
        !app.sample && h('p', { class: 'at-help' }, ui.linkButton('Go back to the made-up council', async () => { if (!app.changed || await ui.confirm({ title: 'Close this engagement?', text: 'It has changes that aren’t saved. They’ll be lost.', yes: 'Close without saving', danger: true })) { view.ready = false; AT.go('home'); AT.loadSampleEngagement(); } }, { id: 'eng-sample' }), ' to see every tool at work.'))))),
];

// ------------------------------------------------------ summary of errors

const editError = (e) => {
  const isNew = !e, d0 = e ? { ...e } : { id: `m${Date.now()}`, text: '', amount: null, type: 'factual', area: '', corrected: false, note: '' };
  const set = (k) => (v) => { d0[k] = v; };
  ui.dialog({
    title: isNew ? 'Add an error' : 'Change this error', sub: 'For errors found outside these tools.',
    body: () => h('div', { class: 'at-form' },
      ui.field({ id: 'err-text', label: 'What is wrong', wide: true }, ui.area({ id: 'err-text', rows: 2, value: d0.text, onsave: set('text'), 'data-first': true })),
      ui.field({ id: 'err-amount', label: 'Amount', help: 'Use a minus sign if the balance is too low.' }, ui.input({ id: 'err-amount', type: 'money', value: d0.amount, onsave: set('amount') })),
      ui.field({ id: 'err-area', label: 'Affects' }, ui.pick({ id: 'err-area', value: d0.area, options: [['', 'Choose'], ...AT.AREAS.map((a) => [a, a])], onsave: set('area') })),
      ui.field({ id: 'err-type', label: 'Type' }, ui.pick({ id: 'err-type', value: d0.type, options: Object.entries(AT.ERROR_TYPES), onsave: set('type') })),
      h('div', { class: 'at-tickline' }, ui.tick({ id: 'err-corrected', label: 'Management has corrected it', checked: d0.corrected, onsave: set('corrected') })),
      ui.field({ id: 'err-note', label: 'Note', optional: true, wide: true }, ui.area({ id: 'err-note', rows: 2, value: d0.note, onsave: set('note') }))),
    foot: (d) => [ui.button(isNew ? 'Add' : 'Save', { kind: 'primary', id: 'err-save', onclick: () => { if (!d0.text.trim()) { document.getElementById('err-text').focus(); return; } app.errors = isNew ? [...app.errors, d0] : app.errors.map((x) => (x.id === d0.id ? d0 : x)); d.close(); AT.changed(); } }), !isNew && ui.button('Delete', { icon: 'Delete', id: 'err-delete', onclick: () => { app.errors = app.errors.filter((x) => x.id !== d0.id); d.close(); AT.changed(); } }), ui.button('Cancel', { id: 'err-cancel', onclick: d.close })],
  });
};

AT.pages.errors = () => {
  const list = AT.errorList(app).sort((a, b) => a.corrected - b.corrected || Math.abs(b.amount ?? 0) - Math.abs(a.amount ?? 0)), t = AT.errorTotals(list, app.eng), over = t.areas.filter((a) => a.size === 'material').map((a) => a.area), close = t.areas.filter((a) => a.size === 'performance').map((a) => a.area), blank = list.filter((e) => !e.area).length;
  return [
    head('Summary of errors', [h('span', null, who())], [ui.button('Add an error', { icon: 'Add', id: 'add-error', onclick: () => editError() }), ui.button('Export to Excel', { icon: 'ArrowDownload', id: 'export-errors', onclick: AT.exportSummary })]),
    h('div', { class: 'at-page' },
      over.length ? ui.message('error', `Errors in ${over.join(' and ').toLowerCase()} are above materiality.`, 'Ask for corrections, or consider a modified opinion.') : close.length ? ui.message('warning', `Errors in ${close.join(' and ').toLowerCase()} are above performance materiality.`, 'Consider more testing or ask for corrections.') : null,
      blank > 0 && ui.message('info', `${AT.plural(blank, 'error')} ${blank === 1 ? 'has' : 'have'} no area.`, 'Choose what each one affects so it counts in the right place.'),
      h('div', { class: 'at-tiles' },
        ui.tile('Not corrected, ignoring direction', AT.fmt.moneyShort(t.gross), AT.plural(t.open, 'error')), ui.tile('Not corrected, net', AT.fmt.moneyShort(t.net), 'Overstatements less understatements'),
        ui.tile('Materiality', app.eng.materiality ? AT.fmt.moneyShort(app.eng.materiality) : '—', app.eng.performance ? `Performance materiality ${AT.fmt.moneyShort(app.eng.performance)}` : 'Set it on the engagement page')),
      ui.card('Errors not corrected, by area', { id: 'by-area' }, ui.grid({
        id: 'areas', label: 'Errors not corrected, by area', rows: t.areas, empty: 'No uncorrected errors.', noun: 'area',
        columns: [{ id: 'area', name: 'Area' }, { id: 'count', name: 'Errors', type: 'count' }, { id: 'net', name: 'Net ($)', type: 'money' }, { id: 'gross', name: 'Ignoring direction ($)', type: 'money' }, { id: 'share', name: 'Share of materiality', type: 'pct', cell: (r) => share(r.share) }, { id: 'size', name: 'Size', by: (r) => -AT.SIZES[r.size].rank, cell: (r) => ui.size(r.size) }],
      })),
      ui.card('Every error', { id: 'every-error', sub: `${t.open} not corrected, ${t.corrected} corrected` }, ui.grid({
        id: 'errors', label: 'Every error', rows: list, noun: 'error', empty: 'No errors yet. Mark an exception as an error in any tool, or add one by hand.', onrow: (e) => (e.tool ? AT.openException(e.tool, e.id.slice(e.tool.length + 1)) : editError(e)),
        columns: [
          { id: 'text', name: 'Error', wrap: true, cell: (e) => h('div', { class: 'at-two' }, h('button', { type: 'button', class: 'at-rowlink', id: `error-${e.id}`, onclick: () => (e.tool ? AT.openException(e.tool, e.id.slice(e.tool.length + 1)) : editError(e)) }, e.text), h('span', { class: 'at-two__sub' }, e.note || e.detail)) },
          { id: 'source', name: 'Source', hide: true }, { id: 'area', name: 'Affects', hide: true, by: (e) => e.area, cell: (e) => e.area || h('span', { class: 'vf-missing' }, 'Not chosen') }, { id: 'type', name: 'Type', hide: true, by: (e) => e.type, cell: (e) => AT.ERROR_TYPES[e.type] },
          { id: 'amount', name: 'Amount ($)', type: 'money', by: (e) => (e.amount == null ? null : Math.abs(e.amount)), cell: (e) => (e.amount == null ? '—' : AT.show(e.amount, 'money')) },
          { id: 'corrected', name: 'Status', by: (e) => (e.corrected ? 1 : 0), cell: (e) => (e.corrected ? ui.badge('success', 'Corrected') : ui.badge('danger', 'Not corrected')) }],
      }))),
  ];
};
