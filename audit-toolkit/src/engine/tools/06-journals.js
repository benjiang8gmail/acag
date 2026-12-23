// Tool 6. Journal testing.

AT.tool({
  id: 'journals', rank: 6, name: 'Journal testing', short: 'Journals',
  purpose: 'Proves the journal listing is complete, then scores every journal against fraud risk criteria so you test the ones that matter.',
  evidence: { text: 'Auditing standards require journal testing on every audit, because management can override controls at any entity.', source: 'AUASB, ASA 240', url: 'https://standards.auasb.gov.au/asa-240-oct-2025' },
  standards: ['ASA 240', 'ASA 330', 'ASA 500'],
  objective: 'Address the risk of management overriding controls by testing journals and other adjustments.',
  inputs: [
    {
      id: 'journals', name: 'Journal listing', required: true, total: 'debit', ledgerName: 'Total debits reported by the ledger', help: 'Every journal line for the year, including those posted after the balance date.',
      columns: [
        { id: 'journal', name: 'Journal number', type: 'id', required: true, also: ['journal no', 'journal id', 'document number', 'doc no', 'je number', 'batch', 'journal'] },
        { id: 'posted', name: 'Posting date', type: 'date', required: true, also: ['effective date', 'gl date', 'journal date', 'date', 'period date'] },
        { id: 'entered', name: 'Entered at', type: 'datetime', also: ['entry date', 'created date', 'created on', 'entry time', 'date entered', 'created at'] },
        { id: 'account', name: 'Account', type: 'id', required: true, also: ['account code', 'gl account', 'account no', 'natural account'] },
        { id: 'program', name: 'Program', type: 'text', also: ['cost centre', 'department', 'program code', 'division'] },
        { id: 'text', name: 'Description', type: 'text', also: ['line description', 'journal description', 'narration', 'details', 'memo'] },
        { id: 'debit', name: 'Debit', type: 'money', also: ['debit amount', 'dr'] },
        { id: 'credit', name: 'Credit', type: 'money', reduces: true, also: ['credit amount', 'cr'] },
        { id: 'amount', name: 'Amount', type: 'money', also: ['net amount', 'signed amount', 'value'] },
        { id: 'user', name: 'Prepared by', type: 'id', also: ['user', 'user id', 'created by', 'entered by', 'preparer', 'posted by'] },
        { id: 'approver', name: 'Approved by', type: 'id', also: ['approver', 'authorised by', 'reviewed by'] },
        { id: 'source', name: 'Source', type: 'text', also: ['journal source', 'type', 'journal type', 'category'] },
      ],
    },
    {
      id: 'balances', name: 'Trial balance movements', help: 'Opening and closing balance of each account, debits positive. Proves the listing is complete.',
      columns: [
        { id: 'account', name: 'Account', type: 'id', required: true, also: ['account code', 'gl account', 'account no'] },
        { id: 'name', name: 'Account name', type: 'text', also: ['description', 'account description'] },
        { id: 'open', name: 'Opening balance', type: 'money', required: true, also: ['opening', 'balance brought forward'] },
        { id: 'close', name: 'Closing balance', type: 'money', required: true, also: ['closing', 'balance', 'year end balance'] },
      ],
    },
    {
      id: 'users', name: 'People allowed to post', help: 'From the finance system’s access report.',
      columns: [
        { id: 'user', name: 'User', type: 'id', required: true, also: ['user id', 'username', 'login'] },
        { id: 'role', name: 'Role', type: 'text', also: ['position', 'title', 'access role'] },
        { id: 'post', name: 'Can post journals', type: 'yes', also: ['posting rights', 'can post', 'post'] },
      ],
    },
  ],
  settings: [
    { id: 'balance', name: 'Balance date', type: 'date', value: (e) => e.balance },
    { id: 'closed', name: 'Books closed on', type: 'date', value: (e) => (e.balance ? AT.addDays(e.balance, 14) : ''), help: 'Journals entered after this date are post-close.' },
    { id: 'score', name: 'Criteria a journal must meet to be selected', type: 'number', value: 3, min: 1, max: 10 },
    { id: 'minimum', name: 'Smallest journal to select', type: 'money', value: (e) => e.trivial ?? 0 },
    { id: 'from', name: 'Office hours start', type: 'number', value: 7, max: 24 },
    { id: 'to', name: 'Office hours end', type: 'number', value: 19, max: 24 },
    { id: 'holidays', name: 'Other public holidays', type: 'text', value: (e) => (e.balance?.slice(0, 4) === '2026' ? '26 Sep 2025' : ''), help: 'Victorian holidays with fixed rules are built in. Add the Friday before the AFL Grand Final and any local ones.' },
    { id: 'limit', name: 'Approval limit', type: 'money', value: 50000, help: 'Journals just under it are scored.' },
    { id: 'near', name: 'Just under means within', type: 'pct', value: 0.05, max: 1 },
    { id: 'round', name: 'Round amounts are multiples of', type: 'money', value: 10000 },
    { id: 'late', name: 'Backdated by more than (days)', type: 'number', value: 30 },
    { id: 'rare', name: 'Rare means used on this many journals or fewer', type: 'number', value: 2 },
    { id: 'words', name: 'Words to look for', type: 'text', value: 'as directed, as instructed, per management, override, plug, to balance, true up, write off, correction, error, reverse, reversal, reclass, suspense, misc, sundry, one-off, budget' },
    { id: 'auto', name: 'Sources that are automatic', type: 'text', value: 'Auto, System, Interface, Recurring, Payroll, Subledger', help: 'Left out of the tests on hours, approval and round amounts.' },
  ],
  rules: {
    complete: { name: 'Listing doesn’t explain the account’s movement', how: 'Opening balance + journals must equal the closing balance for every account.', next: 'Get the missing journals before relying on any other test here.' },
    balance: { name: 'Journal doesn’t balance', how: 'Debits must equal credits in every journal.', next: 'Ask how the system allowed it, and whether lines are missing from the extract.' },
    gap: { name: 'Journal numbers missing', how: 'Numbers are checked for gaps within each prefix.', next: 'Ask whether they were deleted, parked or cancelled, and see the evidence.' },
    twice: { name: 'Possible duplicate journal', how: 'The same accounts and amounts posted under two numbers within 7 days.', next: 'Check whether one was reversed.' },
    self: { name: 'Prepared and approved by the same person', how: 'The two user IDs are compared on manual journals.', next: 'Test the journal in full and report the control weakness.' },
    unapproved: { name: 'No approver recorded', how: 'Every manual journal needs an approver.', next: 'Ask for the approval. If there is none, test the journal in full.' },
    user: { name: 'Posted by someone who isn’t allowed', how: 'The preparer must be on the list and allowed to post.', next: 'Find out how they had access and what else they posted.' },
    select: { name: 'Selected for testing', how: 'Journals that meet at least the set number of fraud risk criteria and are large enough.', next: 'Agree it to support, check the business reason, and ask someone outside finance if you can.' },
  },
  limits: ['A well-disguised journal can meet none of these criteria. ASA 240 also asks you to add an unpredictable selection.', 'It can’t judge whether the reason for a journal is genuine.', 'It relies on the dates and user IDs the system recorded.'],
  checklist: ['The completeness test has no unexplained differences.', 'People outside finance were asked about unusual journals or pressure to post them.', 'Year-end adjustments made outside the ledger, in the report preparation file, were also tested.', 'An unpredictable selection was added.'],

  run({ data, set, has, eng }, out) {
    const lines = data.journals, m = (v) => AT.fmt.money(v), z = (v) => v ?? 0;
    const split = has('journals', 'debit') || has('journals', 'credit');
    if (!split && !has('journals', 'amount')) { out.note('Match the debit and credit columns, or an amount column, to run these tests.'); for (const r of Object.keys(AT.getTool('journals').rules)) out.skip(r, 'Needs amounts'); return; }
    for (const l of lines) l.net = split ? z(l.debit) - z(l.credit) : z(l.amount);
    const auto = AT.list(set.auto).map(AT.norm), words = AT.list(set.words);
    const journals = [...AT.group(lines, (l) => l.journal)].map(([id, ls]) => {
      const first = (k) => ls.find((l) => l[k])?.[k] ?? '';
      const source = first('source');
      return { id, ls, line: ls[0]._line, posted: first('posted'), entered: first('entered'), user: first('user'), approver: first('approver'), source, manual: !auto.some((a) => AT.norm(source).includes(a)), size: AT.sum(ls.filter((l) => l.net > 0), (l) => l.net), off: AT.sum(ls, (l) => l.net), text: [...new Set(ls.map((l) => l.text).filter(Boolean))].join(' · ') };
    });
    const at = (j) => ({ at: ['journals', j.line] });

    if (has('balances')) {
      const moved = AT.group(lines, (l) => l.account), seen = new Set();
      out.ran('complete', data.balances.length + [...moved.keys()].filter((a) => !data.balances.some((b) => b.account === a)).length);
      for (const b of data.balances) {
        seen.add(b.account);
        const j = AT.sum(moved.get(b.account) ?? [], (l) => l.net), diff = AT.round(z(b.close) - z(b.open) - j);
        if (Math.abs(diff) > 0.011) out.flag('complete', b.name ? `${b.account} · ${b.name}` : b.account, `Opened at ${m(z(b.open))}. Journals add ${m(j)}. It should close at ${m(z(b.open) + j)}, not ${m(z(b.close))}.`, diff, { at: ['balances', b._line] });
      }
      for (const [a, ls] of moved) if (!seen.has(a)) out.flag('complete', a || 'No account code', `${AT.plural(ls.length, 'journal line')} posted, but the account isn’t in the trial balance.`, AT.sum(ls, (l) => l.net), { at: ['journals', ls[0]._line] });
    } else out.skip('complete', 'Needs trial balance movements. Don’t rely on the other tests until the listing is proved complete');

    out.ran('balance', journals.length);
    for (const j of journals) if (Math.abs(j.off) > 0.011) out.flag('balance', j.id, `Debits and credits differ by ${AT.fmt.money(j.off, 2)}.`, j.off, at(j));

    // Gaps in numbering, by prefix
    const prefixes = AT.group(journals.map((j) => /^(.*?)(\d+)$/.exec(j.id)).filter(Boolean).map((x) => ({ prefix: x[1], n: Number(x[2]), width: x[2].length })), (x) => x.prefix);
    let sequences = 0;
    for (const [prefix, list] of prefixes) {
      const nums = [...new Set(list.map((x) => x.n))].sort((a, b) => a - b), span = nums[nums.length - 1] - nums[0] + 1;
      if (nums.length < 10) continue;
      if (span > nums.length * 1.25) { out.note(`Journals starting “${prefix || 'with a number'}” aren’t numbered in sequence, so gaps weren’t tested.`); continue; }
      sequences++; out.ran('gap', span);
      const write = (n) => `${prefix}${String(n).padStart(list[0].width, '0')}`;
      for (let i = 1; i < nums.length; i++) if (nums[i] > nums[i - 1] + 1) { const a = nums[i - 1] + 1, b = nums[i] - 1; out.flag('gap', a === b ? write(a) : `${write(a)} to ${write(b)}`, `${AT.plural(b - a + 1, 'number')} missing from the sequence.`, null); }
    }
    if (!sequences) out.skip('gap', 'Journal numbers aren’t in a testable sequence');

    out.ran('twice', journals.length);
    for (const same of AT.group(journals.filter((j) => j.size > 0), (j) => j.ls.map((l) => `${l.account}|${l.net}`).sort().join('~')).values()) {
      same.sort((a, b) => String(a.posted).localeCompare(String(b.posted)));
      for (let i = 1; i < same.length; i++) if (same[i].posted && same[i - 1].posted && AT.daysBetween(same[i - 1].posted, same[i].posted) <= 7) out.flag('twice', same[i].id, `Same accounts and amounts as ${same[i - 1].id}, posted ${AT.fmt.date(same[i - 1].posted)} and ${AT.fmt.date(same[i].posted)}.`, same[i].size, at(same[i]));
    }

    const manual = journals.filter((j) => j.manual);
    if (has('journals', 'approver')) {
      out.ran('self', manual.length); out.ran('unapproved', manual.length);
      for (const j of manual) { if (!j.approver) out.flag('unapproved', j.id, `Posted by ${j.user || 'an unknown user'} on ${AT.fmt.date(j.posted)} for ${m(j.size)}, with no approver.`, j.size, at(j)); else if (j.approver === j.user) out.flag('self', j.id, `${j.user} prepared and approved this ${m(j.size)} journal.`, j.size, at(j)); }
    } else for (const r of ['self', 'unapproved']) out.skip(r, 'Needs approvers');
    if (has('users') && has('journals', 'user')) {
      const allowed = new Map(data.users.map((u) => [u.user, u]));
      out.ran('user', manual.length);
      for (const j of manual) { const u = allowed.get(j.user); if (!u) out.flag('user', j.id, `${j.user ? `${j.user} isn’t` : 'The preparer is blank, so they aren’t'} on the list of people allowed to post.`, j.size, at(j)); else if (has('users', 'post') && u.post === false) out.flag('user', j.id, `${j.user}${u.role ? ` (${u.role})` : ''} is listed as not allowed to post.`, j.size, at(j)); }
    } else out.skip('user', 'Needs the list of people allowed to post');

    // Fraud risk criteria
    const holidays = new Map();
    for (const y of new Set(journals.flatMap((j) => [j.entered, j.posted]).filter(Boolean).map((d) => +d.slice(0, 4)))) for (const [d, name] of AT.vicHolidays(y)) holidays.set(d, name);
    for (const h of AT.list(set.holidays)) { const d = AT.parseDate(h); if (d) holidays.set(d, 'Other public holiday'); }
    const users = AT.group(manual, (j) => j.user), accounts = new Map();
    for (const l of lines) { const seen = accounts.get(l.account); if (seen) seen.add(l.journal); else accounts.set(l.account, new Set([l.journal])); }
    const hasTime = has('journals', 'entered') && lines.some((l) => l.entered && l.entered.length > 10);
    const criteria = [
      ['late', 'Entered after the books closed', (j) => j.entered && set.closed && j.entered.slice(0, 10) > set.closed],
      ['backdated', `Backdated by more than ${set.late} days`, (j) => j.entered && j.posted && AT.daysBetween(j.posted, j.entered) > set.late],
      ['hours', 'Weekend, public holiday or outside office hours', (j) => { if (!j.manual || !j.entered) return false; const d = j.entered.slice(0, 10), w = AT.weekday(d), h = j.entered.length > 10 ? +j.entered.slice(11, 13) : null; return w === 0 || w === 6 || holidays.has(d) || (hasTime && h != null && (h < set.from || h >= set.to)); }],
      ['round', 'Round amount', (j) => j.manual && set.round > 0 && j.size > 0 && AT.cents(j.size) % AT.cents(set.round) === 0],
      ['limit', 'Just under the approval limit', (j) => set.limit > 0 && j.size < set.limit && j.size >= set.limit * (1 - set.near)],
      ['words', 'Description has a listed word', (j) => AT.findPhrases(j.text, words).length > 0],
      ['blank', 'No description', (j) => !j.text],
      ['account', 'Rarely used account', (j) => j.ls.some((l) => l.account && accounts.get(l.account).size <= set.rare)],
      ['user', 'Someone who rarely posts', (j) => j.manual && j.user && users.get(j.user).length <= set.rare],
      ['shift', 'Moves costs between programs', (j) => { const p = AT.group(j.ls.filter((l) => l.program), (l) => l.program); if (p.size < 2) return false; const a = new Set(j.ls.map((l) => l.account)); return a.size < j.ls.length && [...p.values()].some((x) => AT.sum(x, (l) => l.net) !== 0); }],
    ].filter(([id]) => ({ late: 'entered', backdated: 'entered', hours: 'entered', words: 'text', blank: 'text', user: 'user', shift: 'program' }[id] ? has('journals', { late: 'entered', backdated: 'entered', hours: 'entered', words: 'text', blank: 'text', user: 'user', shift: 'program' }[id]) : true));
    const counts = criteria.map(([id, name]) => ({ id, label: name, value: 0, amount: 0 }));
    let selected = 0;
    out.ran('select', journals.length);
    for (const j of journals) {
      j.hits = criteria.filter(([, , test]) => test(j)).map(([id, name]) => { const c = counts.find((x) => x.id === id); c.value++; c.amount += j.size; return name; });
      if (j.hits.length >= set.score && j.size >= z(set.minimum)) { selected++; out.flag('select', j.id, `${m(j.size)} by ${j.user || 'unknown user'}. Meets ${j.hits.length} criteria: ${j.hits.map(AT.midSentence).join('; ')}.${j.text ? ` Description: ${AT.quote(j.text, 100)}` : ''}`, j.size, at(j)); }
    }

    out.metric('Journals tested', journals.length, 'count', `${AT.fmt.count(lines.length)} lines`);
    out.metric('Manual journals', manual.length);
    out.metric('Selected for testing', selected);
    out.metric('Value of manual journals', AT.sum(manual, (j) => j.size), 'money');
    out.chart('criteria', 'Journals that met each criterion', counts.map((c) => ({ label: c.label, value: c.value, note: m(c.amount) })).sort((a, b) => b.value - a.value), { kind: 'count' });
    out.table('scores', 'How many criteria journals met', [{ id: 'score', name: 'Criteria met', type: 'count' }, { id: 'count', name: 'Journals', type: 'count' }, { id: 'amount', name: 'Value ($)', type: 'money' }], [...AT.group(journals, (j) => j.hits.length)].sort((a, b) => b[0] - a[0]).map(([score, js]) => ({ score, count: js.length, amount: AT.sum(js, (j) => j.size) })));
    if (has('journals', 'user')) out.table('people', 'Manual journals by person', [{ id: 'user', name: 'Prepared by' }, { id: 'count', name: 'Journals', type: 'count' }, { id: 'amount', name: 'Value ($)', type: 'money' }, { id: 'big', name: 'Largest ($)', type: 'money' }, { id: 'chosen', name: 'Selected', type: 'count' }], [...users].map(([user, js]) => ({ user: user || 'Blank', count: js.length, amount: AT.sum(js, (j) => j.size), big: AT.largest(js, (j) => j.size), chosen: js.filter((j) => j.hits.length >= set.score && j.size >= z(set.minimum)).length })).sort((a, b) => b.amount - a.amount));
  },

  sample() {
    const r = new AT.Random(6006), rows = [], from = '2025-07-01', names = { 1101: 'Cash at bank', 1201: 'Rates debtors', 1210: 'Fees debtors', 1505: 'Plant and equipment', 1590: 'Work in progress', 2101: 'Trade payables', 2110: 'Accrued expenses', 2205: 'Leave provisions', 4001: 'Rates and charges', 4010: 'User fees', 4030: 'Operating grants', 5001: 'Salaries', 5010: 'Contract payments', 5020: 'Consultants', 5030: 'Utilities', 5040: 'Depreciation', 5090: 'Other expenses', 1990: 'Suspense', 2990: 'General provision' };
    const pairs = [[5010, 2101], [5030, 2110], [5001, 2205], [1101, 4010], [1210, 4010], [5040, 1505], [1590, 2101], [1101, 1201], [5020, 2110], [5090, 2101]], people = ['FIN01', 'FIN02', 'FIN03', 'FIN04'], boss = ['MGR01', 'MGR02'], programs = ['Roads', 'Libraries', 'Aged care', 'Planning', 'Corporate'];
    const texts = { 5010: 'Contract payment accrual', 5030: 'Electricity accrual', 5001: 'Leave accrual', 1101: 'Receipt allocation', 1210: 'Fees raised', 5040: 'Monthly depreciation', 1590: 'Capital works claim', 5020: 'Consultant invoice accrual', 5090: 'Subscription renewal' };
    const workday = (d) => { while ([0, 6].includes(AT.weekday(d)) || AT.vicHolidays(+d.slice(0, 4)).has(d) || d === '2025-09-26') d = AT.addDays(d, -1); return d; };
    let n = 0;
    const add = (o) => { n++; const id = `JNL-${String(o.n ?? n).padStart(6, '0')}`, text = o.text ?? texts[o.lines[0][0]]; for (const [account, net, program] of o.lines) rows.push([id, o.posted, o.entered, account, program ?? o.program, text, net > 0 ? net : '', net < 0 ? AT.round(-net) : '', o.user, o.approver, o.source ?? 'Manual']); return id; };
    const usual = (posted) => { const [d, c] = r.pick(pairs), amount = AT.round(r.between(120000, 4600000) / 100 + 0.37), recurring = d === 5040, user = r.pick(people); return { posted, entered: `${posted}T${String(r.between(8, 16)).padStart(2, '0')}:${String(r.between(0, 59)).padStart(2, '0')}`, program: r.pick(programs), lines: [[d, amount], [c, -amount]], user: recurring ? 'SYSTEM' : user, approver: recurring ? '' : r.pick(boss), source: recurring ? 'Recurring' : 'Manual' }; };
    for (let i = 0; i < 250; i++) {
      const posted = workday(AT.addDays(from, Math.floor(i * 364 / 250) + 1));
      if (n === 139) n += 2;                                                                                // two numbers never used
      if (n === 59) { const x = usual(posted); x.user = 'FIN02'; x.source = 'Manual'; x.approver = 'FIN02'; x.lines = [[5090, 18450.2], [2101, -18450.2]]; x.text = null; x.text = 'Subscription renewal'; add(x); continue; } // same person
      if (n === 76) { const x = usual(posted); x.lines = [[5010, 27310.4], [2101, -27130.4]]; x.source = 'Manual'; x.user = 'FIN01'; x.approver = 'MGR01'; add(x); continue; }        // doesn't balance
      if (n === 109) { const x = usual(posted); x.lines = [[5030, 9214.55], [2110, -9214.55]]; x.source = 'Manual'; x.user = 'FIN03'; x.approver = ''; add(x); continue; }            // no approver
      if (n === 169) { const x = usual(posted); x.lines = [[5090, 12880.9], [2101, -12880.9]]; x.source = 'Manual'; x.user = 'TMP09'; x.approver = 'MGR02'; add(x); continue; }        // not on the list
      if (n === 197) { const x = usual(posted); x.lines = [[5020, 33417.25], [2110, -33417.25]]; x.source = 'Manual'; x.user = 'FIN04'; x.approver = 'MGR01'; add(x); add({ ...x, entered: x.entered }); continue; } // posted twice
      add(usual(posted));
    }
    // Four journals that meet several criteria
    add({ posted: '2026-06-30', entered: '2026-07-19T21:40', program: 'Corporate', lines: [[4030, -640000], [2990, 640000]], user: 'FIN01', approver: 'MGR01', text: 'As directed by management' });
    add({ posted: '2026-06-30', entered: '2026-07-22T20:15', program: 'Corporate', lines: [[5090, 180000], [1990, -180000]], user: 'FIN03', approver: 'MGR02', text: 'Correction, clear suspense' });
    add({ posted: '2026-06-30', entered: '2026-08-02T10:05', program: 'Roads', lines: [[5010, -210000, 'Roads'], [5010, 210000, 'Libraries']], user: 'FIN02', approver: 'MGR01', text: 'Reclass to match budget' });
    add({ posted: '2026-06-27', entered: '2026-06-28T18:20', program: 'Planning', lines: [[5020, 130000], [2110, -130000]], user: 'MGR03', approver: 'MGR01', text: '' });
    const sums = AT.group(rows, (x) => x[3]), open = { 1101: 36900000, 1201: 8120000, 1210: 1930000, 1505: 21400000, 1590: 4700000, 2101: -8120000, 2110: -4230000, 2205: -13400000 };
    const balances = Object.keys(names).map((a) => { const o = open[a] ?? 0, j = AT.sum(sums.get(Number(a)) ?? [], (x) => (x[6] || 0) - (x[7] || 0)); return [a, names[a], o, AT.round(o + j + (a === '5030' ? 86400 : 0))]; });
    return {
      inputs: {
        journals: { name: 'journal-listing-2025-26.csv (made up)', ledger: AT.sum(rows, (x) => x[6] || 0), ledgerSource: 'Ledger control report, run 4 Aug 2026', rows: [['Journal number', 'Posting date', 'Entered at', 'Account', 'Program', 'Description', 'Debit', 'Credit', 'Prepared by', 'Approved by', 'Source'], ...rows] },
        balances: { name: 'trial-balance-movements.csv (made up)', rows: [['Account', 'Account name', 'Opening balance', 'Closing balance'], ...balances] },
        users: { name: 'journal-access-report.csv (made up)', rows: [['User', 'Role', 'Can post journals'], ...people.map((p) => [p, 'Finance officer', 'Yes']), ...['MGR01', 'MGR02', 'MGR03'].map((p) => [p, 'Finance manager', 'Yes']), ['SYSTEM', 'Automatic', 'Yes'], ['CFO01', 'Chief financial officer', 'No']] },
      },
      planted: { complete: ['5030'], balance: ['JNL-000077'], gap: ['JNL-000140 to JNL-000141'], twice: ['JNL-000199'], self: ['JNL-000060'], unapproved: ['JNL-000110'], user: ['JNL-000170'], select: [251, 252, 253, 254].map((x) => `JNL-${String(x + 3).padStart(6, '0')}`) },
    };
  },
});
