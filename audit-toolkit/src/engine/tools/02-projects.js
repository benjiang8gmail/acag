// Tool 2. Unfinished projects check (work in progress).

const n0 = (x) => x ?? 0;

AT.tool({
  id: 'projects', rank: 2, name: 'Unfinished projects check', short: 'Unfinished projects',
  purpose: 'Finds finished, stalled and cancelled projects still sitting in work in progress, and costs that don’t belong there.',
  evidence: { text: 'The transport department removed about $1 billion of minor rail works from assets under construction in the state’s 2025–26 accounts.', source: 'VAGO, Report on the Annual Financial Report of the State of Victoria 2025–26', url: 'https://www.audit.vic.gov.au/report/auditor-generals-report-annual-financial-report-state-victoria-2025-26' },
  area: 'Assets',
  standards: ['AASB 116', 'AASB 138', 'ASA 500'],
  objective: 'Establish whether work in progress exists, belongs to the entity, is still being built and holds only costs that can be capitalised.',
  inputs: [
    {
      id: 'projects', name: 'Work in progress listing', required: true, total: 'close', ledgerName: 'Work in progress in the ledger', help: 'One line per project at the balance date.',
      columns: [
        { id: 'project', name: 'Project ID', type: 'id', required: true, also: ['project no', 'project number', 'project code', 'wbs', 'project'] },
        { id: 'name', name: 'Project name', type: 'text', also: ['description', 'project description', 'title'] },
        { id: 'status', name: 'Status', type: 'text', also: ['project status', 'stage'] },
        { id: 'start', name: 'Start date', type: 'date', also: ['commenced', 'project start'] },
        { id: 'due', name: 'Planned completion date', type: 'date', also: ['planned finish', 'forecast completion', 'due date', 'end date'] },
        { id: 'done', name: 'In-service date', type: 'date', also: ['actual completion date', 'completion date', 'practical completion', 'date completed'] },
        { id: 'budget', name: 'Approved budget', type: 'money', also: ['budget', 'total budget', 'approved cost'] },
        { id: 'life', name: 'Useful life (years)', type: 'number', also: ['useful life', 'asset life'] },
        { id: 'open', name: 'Opening balance', type: 'money', also: ['opening wip', 'balance brought forward'] },
        { id: 'spend', name: 'Spending this year', type: 'money', also: ['additions', 'expenditure this year', 'costs this year'] },
        { id: 'moved', name: 'Transferred to assets', type: 'money', reduces: true, also: ['capitalised', 'transfers to assets', 'transfers out'] },
        { id: 'expensed', name: 'Written off or expensed', type: 'money', reduces: true, also: ['expensed', 'written off', 'write offs'] },
        { id: 'close', name: 'Closing balance', type: 'money', required: true, also: ['closing wip', 'balance', 'work in progress'] },
      ],
    },
    {
      id: 'costs', name: 'Project transactions', help: 'This year’s transactions coded to work in progress.', total: 'amount', ledgerName: 'Work in progress additions in the ledger',
      columns: [
        { id: 'project', name: 'Project ID', type: 'id', required: true, also: ['project no', 'project number', 'project code', 'wbs', 'project'] },
        { id: 'date', name: 'Date', type: 'date', required: true, also: ['posting date', 'transaction date'] },
        { id: 'text', name: 'Description', type: 'text', also: ['line description', 'details', 'narration'] },
        { id: 'amount', name: 'Amount', type: 'money', required: true, also: ['value', 'cost', 'net amount'] },
      ],
    },
  ],
  settings: [
    { id: 'balance', name: 'Balance date', type: 'date', value: (e) => e.balance },
    { id: 'idle', name: 'Months without spending', type: 'number', value: 12, help: 'A project with no spending for this long is listed.' },
    { id: 'late', name: 'Months past planned completion', type: 'number', value: 3 },
    { id: 'over', name: 'Over budget by more than', type: 'pct', value: 0.1 },
    { id: 'tolerance', name: 'Tolerance per project', type: 'money', value: 10 },
    { id: 'life', name: 'Useful life where none is given (years)', type: 'number', value: 40, min: 1, max: 200, help: 'Used only to estimate depreciation missed on finished projects.' },
    { id: 'finished', name: 'Status words that mean finished', type: 'text', value: 'Complete, Completed, Practical completion, In service, In use, Operational, Closed, Finalised' },
    { id: 'stopped', name: 'Status words that mean stopped', type: 'text', value: 'Cancelled, Abandoned, On hold, Deferred, Suspended, Not proceeding' },
    { id: 'expense', name: 'Words that suggest an operating cost', type: 'text', value: 'training, feasibility, repairs, repair, maintenance, relocation, travel, catering, advertising, subscription, cloud, SaaS, software as a service, licence fee, overhead, penalty, demolition' },
    { id: 'others', name: 'Words that suggest someone else owns the asset', type: 'text', value: 'on behalf of, third party, handover to, handed over, gifted to, owned by, for council, for VicTrack' },
  ],
  rules: {
    roll: { name: 'Roll-forward doesn’t add up', how: 'Opening balance + spending − transferred − written off must equal the closing balance.', next: 'Ask which movement is missing.' },
    spend: { name: 'Spending differs from the transactions', how: 'Spending in the listing is compared with the transactions for each project.', next: 'Get a reconciliation from the project system to the ledger.' },
    orphan: { name: 'Transactions for a project not in the listing', how: 'Every transaction must belong to a listed project.', next: 'Find out where the cost ended up.' },
    done: { name: 'Finished but still in work in progress', how: 'Projects with a finished status or an in-service date up to the balance date shouldn’t have a balance.', next: 'Agree the date to the completion certificate, then work out the transfer and the depreciation missed.' },
    stopped: { name: 'Stopped but still carried as an asset', how: 'Cancelled, deferred or on-hold projects with a balance.', next: 'Ask whether anything can still be used. If not, the cost is an expense.' },
    idle: { name: 'No spending for a long time', how: 'The last transaction is older than the setting, or nothing was spent all year.', next: 'Ask whether the project is finished, stalled or stopped.' },
    late: { name: 'Past its planned completion', how: 'Unfinished projects are compared with their planned completion dates.', next: 'Ask for the latest progress report. The asset may already be in use.' },
    over: { name: 'Over its approved budget', how: 'Opening balance + spending is compared with the approved budget.', next: 'Get the approval for the higher cost and check that all of it can be capitalised.' },
    negative: { name: 'Negative balance', how: 'A project can’t have a balance below zero.', next: 'Look for a grant, a misposting or an over-transfer.' },
    expense: { name: 'May include operating costs', how: 'Transaction descriptions are searched for the listed words.', next: 'Read the invoices. AASB 116 and AASB 138 don’t allow training, relocation, feasibility or most cloud setup costs to be capitalised.' },
    others: { name: 'May be someone else’s asset', how: 'Project names and transactions are searched for the listed words.', next: 'Get the agreement that says who will own the finished asset.' },
    cutoff: { name: 'Transaction outside the year', how: 'Transaction dates must fall in the financial year.', next: 'Check when the work was done and move the cost to the right year.' },
  },
  limits: ['It can’t tell whether a project that looks active is really in use. That takes a completion certificate or a visit.', 'Word searches miss costs with vague descriptions.', 'It doesn’t test whether internal salaries and overheads were charged at a fair rate.'],
  checklist: ['A sample of large open projects was discussed with project managers, not only finance.', 'Completion certificates were read for projects finishing near the balance date.', 'Management’s impairment assessment of work in progress has been reviewed.'],

  run({ data, set, has }, out) {
    const list = data.projects, tol = set.tolerance, bal = set.balance, from = AT.yearStart(bal), m = (x) => AT.fmt.money(x);
    const label = (p) => (p.name ? `${p.project} · ${p.name}` : p.project), at = (p, input = 'projects') => ({ at: [input, p._line] });
    const words = (v) => AT.list(v).map(AT.norm), finished = words(set.finished), stopped = words(set.stopped);
    const byProject = has('costs') ? AT.group(data.costs, (c) => c.project) : new Map();
    const is = (p, group) => group.includes(AT.norm(p.status));
    const doneBy = (p) => (p.done && p.done <= bal) || (is(p, finished) && !(p.done > bal));

    if (has('projects', 'open') && has('projects', 'spend')) {
      out.ran('roll', list.length);
      for (const p of list) {
        const expect = AT.round(n0(p.open) + n0(p.spend) - n0(p.moved) - n0(p.expensed)), diff = n0(p.close) - expect;
        if (Math.abs(diff) > tol) out.flag('roll', label(p), `The movements lead to ${m(expect)}, but the listing shows ${m(n0(p.close))}.`, diff, at(p));
      }
    } else out.skip('roll', 'Needs opening balances and spending');

    if (has('costs')) {
      const ids = new Set(list.map((p) => p.project));
      out.ran('spend', list.length); out.ran('orphan', byProject.size);
      for (const p of list) {
        const total = AT.sum(byProject.get(p.project) ?? [], (c) => c.amount);
        if (!AT.near(n0(p.spend), total, tol)) out.flag('spend', label(p), `The listing shows ${m(n0(p.spend))} spent this year. The transactions add to ${m(total)}.`, n0(p.spend) - total, at(p));
      }
      for (const [id, costs] of byProject) if (!ids.has(id)) out.flag('orphan', id, `${AT.plural(costs.length, 'transaction')} worth ${m(AT.sum(costs, (c) => c.amount))}, but the project isn’t in the listing.`, AT.sum(costs, (c) => c.amount), at(costs[0], 'costs'));
      out.ran('cutoff', data.costs.filter((c) => c.date).length);
      for (const c of data.costs) if (c.date && (c.date < from || c.date > bal)) out.flag('cutoff', c.project, `${c.text ? AT.quote(c.text) : 'A transaction with no description'} is dated ${AT.fmt.date(c.date)}, outside ${AT.fmt.date(from)} to ${AT.fmt.date(bal)}.`, c.amount, at(c, 'costs'));
      out.ran('expense', data.costs.length);
      for (const [id, costs] of byProject) {
        const hits = costs.map((c) => [c, AT.findPhrases(c.text, AT.list(set.expense))]).filter((x) => x[1].length);
        if (!hits.length) continue;
        const found = [...new Set(hits.flatMap((h) => h[1].map((x) => x.phrase.toLowerCase())))], p = list.find((x) => x.project === id);
        out.flag('expense', p ? label(p) : id, `${AT.plural(hits.length, 'transaction')} mentioning ${found.map((f) => `“${f}”`).join(', ')}. The first reads ${AT.quote(hits[0][0].text)}.`, AT.sum(hits, (h) => h[0].amount), at(hits[0][0], 'costs'));
      }
    } else { for (const r of ['spend', 'orphan', 'cutoff', 'expense']) out.skip(r, 'Needs project transactions'); }

    out.ran('done', list.length); out.ran('stopped', list.length); out.ran('negative', list.length);
    let missed = 0;
    const rows = [];
    for (const p of list) {
      const done = doneBy(p), halt = is(p, stopped), close = n0(p.close), costs = byProject.get(p.project) ?? [];
      const last = costs.reduce((a, c) => (c.date && c.date <= bal && c.date > a ? c.date : a), '');
      if (done && close > tol) {
        let extra = '';
        if (p.done) {
          const dep = AT.round(close / (p.life > 0 ? p.life : set.life) * (AT.daysBetween(p.done, bal) + 1) / 365);
          missed += dep;
          extra = ` Over ${AT.fmt.number(p.life > 0 ? p.life : set.life)} years, about ${m(dep)} of depreciation was missed.`;
        }
        out.flag('done', label(p), `${p.done ? `In service since ${AT.fmt.date(p.done)}` : `Status is “${p.status}”`}, with ${m(close)} still in work in progress.${extra}`, close, at(p));
      }
      if (halt && close > tol) out.flag('stopped', label(p), `Status is “${p.status}”, with ${m(close)} carried as an asset.`, close, at(p));
      if (close < -tol) out.flag('negative', label(p), `The balance is ${m(close)}.`, close, at(p));
      const quietFrom = AT.addMonths(bal, -set.idle), idle = has('costs') && last ? last < quietFrom : has('projects', 'spend') && set.idle >= 1 && n0(p.spend) === 0 && n0(p.open) !== 0;
      if (!done && !halt && close > tol) {
        if (idle) out.flag('idle', label(p), last ? `The last transaction was on ${AT.fmt.date(last)}. The balance is ${m(close)}.` : `Nothing was spent this year. The balance is ${m(close)}.`, close, at(p));
        if (p.due && AT.addMonths(p.due, set.late) < bal) out.flag('late', label(p), `Planned for ${AT.fmt.date(p.due)}, ${AT.plural(Math.floor(AT.monthsBetween(p.due, bal)), 'month')} before the balance date. The balance is ${m(close)}.`, close, at(p));
      }
      const cost = n0(p.open) + n0(p.spend);
      if (p.budget > 0 && cost > p.budget * (1 + set.over)) out.flag('over', label(p), `Cost so far is ${m(cost)} against a budget of ${m(p.budget)}, ${AT.fmt.pct(cost / p.budget - 1, 0)} over.`, cost - p.budget, at(p));
      const theirs = AT.findPhrases([p.name, ...costs.map((c) => c.text)].join(' · '), AT.list(set.others));
      if (theirs.length && close > tol) out.flag('others', label(p), `The project name or its transactions mention ${[...new Set(theirs.map((x) => `“${x.phrase}”`))].join(', ')}.`, close, at(p));
      rows.push({ project: p.project, name: p.name, status: p.status, age: p.start ? AT.round(AT.daysBetween(p.start, bal) / 365.25, 1) : null, due: p.due, last: last || null, used: p.budget > 0 ? cost / p.budget : null, close });
    }
    out.ran('others', list.length);
    if (has('projects', 'spend') || has('costs')) out.ran('idle', list.length); else out.skip('idle', 'Needs spending or transactions');
    if (has('projects', 'due')) out.ran('late', list.filter((p) => p.due).length); else out.skip('late', 'Needs planned completion dates');
    if (has('projects', 'budget')) out.ran('over', list.filter((p) => p.budget > 0).length); else out.skip('over', 'Needs approved budgets');

    out.metric('Projects tested', list.length);
    out.metric('Closing work in progress', AT.sum(list, (p) => p.close), 'money');
    out.metric('Finished or stopped, still carried', AT.sum(list.filter((p) => (doneBy(p) || is(p, stopped)) && n0(p.close) > tol), (p) => p.close), 'money');
    out.metric('Depreciation missed (estimate)', missed, 'money');
    if (has('projects', 'start')) {
      const bands = [['Under 1 year', 0, 1], ['1 to 2 years', 1, 2], ['2 to 3 years', 2, 3], ['3 to 5 years', 3, 5], ['Over 5 years', 5, 1e9]];
      out.chart('age', 'Closing balance by age of project ($)', bands.map(([l, a, b]) => { const x = rows.filter((r) => r.age != null && r.age >= a && r.age < b); return { label: l, value: AT.sum(x, (r) => r.close), note: AT.plural(x.length, 'project') }; }), { kind: 'money' });
    }
    out.table('all', 'Every project', [{ id: 'project', name: 'Project' }, { id: 'name', name: 'Name', under: 'project' }, { id: 'status', name: 'Status' }, { id: 'age', name: 'Age (years)', type: 'number', dp: 1 }, { id: 'due', name: 'Planned completion', type: 'date' }, { id: 'last', name: 'Last spending', type: 'date' }, { id: 'used', name: 'Budget used', type: 'pct' }, { id: 'close', name: 'Closing balance ($)', type: 'money' }], rows.sort((a, b) => b.close - a.close));
  },

  sample() {
    const r = new AT.Random(2002), from = '2025-07-01', bal = '2026-06-30';
    const kinds = ['Road reconstruction', 'Drainage upgrade', 'Library refurbishment', 'Bridge renewal', 'Playground renewal', 'Depot expansion', 'Pavilion redevelopment', 'Shared path', 'Car park', 'Leisure centre plant'];
    const places = ['Acacia Road', 'Boronia Street', 'Correa Lane', 'Dianella Drive', 'Eremophila Way', 'Fuchsia Court', 'Grevillea Avenue', 'Hakea Crescent'];
    const lines = ['Progress claim', 'Design services', 'Survey and geotechnical', 'Materials', 'Project management', 'Contractor variation', 'Traffic management'];
    const list = [], costs = [];
    for (let i = 1; i <= 26; i++) {
      const start = AT.addDays(from, r.between(-700, 150)), open = start < from ? r.between(40, 900) * 1000 : 0;
      const p = { id: `P${1000 + i}`, name: `${kinds[i % kinds.length]}, ${places[i % places.length]}`, status: 'In progress', start, due: AT.addDays(bal, r.between(30, 500)), done: '', life: [50, 80, 40, 90, 15, 40, 40, 30, 25, 20][i % 10], open, moved: 0, expensed: 0 };
      p.lines = Array.from({ length: r.between(3, 8) }, () => [AT.addDays(start > from ? start : from, r.between(5, start > from ? AT.daysBetween(start, bal) - 5 : 355)), `${r.pick(lines)} ${r.between(1, 9)}`, r.between(60, 900) * 100]);
      list.push(p);
    }
    const get = (n) => list[n - 1];
    Object.assign(get(3), { status: 'Practical completion', done: '2026-02-16', due: '2026-03-31' });      // finished, still carried
    Object.assign(get(8), { status: 'Complete', done: '', due: '2026-05-31' });                             // finished by status only
    Object.assign(get(12), { status: 'On hold', due: '2026-12-31' });                                       // stopped
    Object.assign(get(15), { start: '2023-09-04', open: 412000, lines: [] });                               // nothing spent
    Object.assign(get(19), { due: '2025-11-30' });                                                          // late
    get(5).lines.push(['2026-01-20', 'Staff training for new system', 18400], ['2026-02-11', 'Feasibility study, option 2', 36500]);
    get(22).name = 'Tram stop works on behalf of the state'; get(22).start = '2025-02-10'; get(22).open = 388000;
    get(10).lines.push(['2026-07-09', 'Progress claim 6', 74200]);                                          // next year's cost
    Object.assign(get(26), { open: 0, start: '2025-08-20', lines: [['2025-10-02', 'Progress claim 1', 42000]], moved: 61500 }); // negative
    get(24).lines.push(['2026-05-12', 'Contractor variation 9', 26100]);
    for (const p of list) {
      p.spend = p.lines.reduce((a, l) => a + l[2], 0);
      p.close = p.open + p.spend - p.moved - p.expensed;
      p.budget = Math.ceil((p.open + p.spend) * 1.35 / 10000) * 10000;
      for (const l of p.lines) costs.push([p.id, ...l]);
    }
    get(17).budget = Math.floor((get(17).open + get(17).spend) / 1.4 / 1000) * 1000;                        // over budget
    get(20).close += 9900;                                                                                  // doesn't roll forward
    get(24).spend -= 26100; get(24).close -= 26100;                                                         // a transaction left out of the listing
    costs.push(['P1077', '2026-03-18', 'Progress claim 2', 58300]);                                         // no such project
    costs.sort((a, b) => a[1].localeCompare(b[1]));
    return {
      inputs: {
        projects: { name: 'work-in-progress-30-June-2026.csv (made up)', ledger: AT.sum(list, (p) => p.close), ledgerSource: 'Trial balance, account 1590', rows: [['Project ID', 'Project name', 'Status', 'Start date', 'Planned completion date', 'In-service date', 'Approved budget', 'Useful life (years)', 'Opening balance', 'Spending this year', 'Transferred to assets', 'Written off or expensed', 'Closing balance'], ...list.map((p) => [p.id, p.name, p.status, p.start, p.due, p.done, p.budget, p.life, p.open, p.spend, p.moved, p.expensed, p.close])] },
        costs: { name: 'project-transactions-2025-26.csv (made up)', ledger: AT.sum(costs, (c) => c[3]) - 58300, ledgerSource: 'Trial balance, additions to account 1590', rows: [['Project ID', 'Date', 'Description', 'Amount'], ...costs] },
      },
      planted: { roll: ['P1020'], spend: ['P1024'], orphan: ['P1077'], done: ['P1003', 'P1008'], stopped: ['P1012'], idle: ['P1015'], late: ['P1019'], over: ['P1017'], negative: ['P1026'], expense: ['P1005'], others: ['P1022'], cutoff: ['P1010'] },
    };
  },
});
