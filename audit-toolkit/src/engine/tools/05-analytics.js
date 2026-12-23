// Tool 5. Planning analytics and materiality.

AT.tool({
  id: 'analytics', rank: 5, name: 'Planning analytics and materiality', short: 'Planning analytics',
  purpose: 'Compares every line with last year, budget and your own expectation, finds outliers against similar entities, and works out materiality.',
  evidence: { text: 'Queensland’s audit office says its risk assessment, finance and payroll analysis tools save up to 10 hours for each client.', source: 'Queensland Audit Office, Annual report 2024–25', url: 'https://www.qao.qld.gov.au/reports-resources/reports-parliament/annual-report-2024-25' },
  standards: ['ASA 315', 'ASA 320', 'ASA 520'],
  objective: 'Identify unusual balances and movements for risk assessment, and set materiality for the engagement.',
  inputs: [
    {
      id: 'lines', name: 'Trial balance or report lines', required: true, help: 'One line per account or report line. Use the same sign convention for every year.',
      columns: [
        { id: 'code', name: 'Account', type: 'id', required: true, also: ['account code', 'account no', 'line', 'gl account', 'code'] },
        { id: 'name', name: 'Account name', type: 'text', also: ['description', 'account description', 'line item'] },
        { id: 'type', name: 'Type', type: 'text', also: ['account type', 'category', 'section', 'class'] },
        { id: 'now', name: 'This year', type: 'money', required: true, also: ['current year', 'actual', 'closing balance', 'balance'] },
        { id: 'last', name: 'Last year', type: 'money', also: ['prior year', 'previous year', 'comparative'] },
        { id: 'budget', name: 'Budget', type: 'money', also: ['revised budget', 'published budget', 'original budget'] },
        { id: 'expect', name: 'Your expectation', type: 'money', also: ['expectation', 'expected', 'auditor expectation'] },
      ],
    },
    {
      id: 'peers', name: 'Similar entities', help: 'Any measure for a group of similar entities, one value per line.',
      columns: [
        { id: 'entity', name: 'Entity', type: 'text', required: true, also: ['council', 'agency', 'name'] },
        { id: 'measure', name: 'Measure', type: 'text', required: true, also: ['ratio', 'indicator'] },
        { id: 'value', name: 'Value', type: 'number', required: true, also: ['result', 'amount'] },
      ],
    },
  ],
  settings: [
    { id: 'base', name: 'Materiality is based on', type: 'select', value: 'expense', options: [['expense', 'Total expenses'], ['revenue', 'Total revenue'], ['asset', 'Total assets']], help: 'ASA 320 suggests total cost or, for entities that hold public assets, assets.' },
    { id: 'pct', name: 'Percentage of the base', type: 'pct', value: 0.01, max: 1, help: 'A judgement. Record why you chose it.' },
    { id: 'perf', name: 'Performance materiality', type: 'pct', value: 0.75, max: 1, help: 'As a share of materiality.' },
    { id: 'triv', name: 'Clearly trivial', type: 'pct', value: 0.05, max: 1, help: 'As a share of materiality.' },
    { id: 'amount', name: 'Movement to investigate ($)', type: 'money', value: (e) => e.performance ?? 100000, help: 'A movement is listed when it passes both this and the percentage. For your own expectations, only this one counts.' },
    { id: 'move', name: 'Movement to investigate (%)', type: 'pct', value: 0.1 },
    { id: 'outlier', name: 'Outlier score', type: 'number', value: 3.5, help: 'Distance from the middle of the group. 3.5 is the usual cut-off for this test.' },
  ],
  rules: {
    move: { name: 'Large movement on last year', how: 'Lines that moved by both the dollar and percentage settings.', next: 'Form your own expectation first, then ask management and test the answer.' },
    budget: { name: 'Large difference from budget', how: 'Lines that differ from budget by both settings.', next: 'Agree the explanation to the budget papers or council minutes.' },
    expect: { name: 'Differs from your expectation', how: 'This year is compared with the expectation you entered, using the dollar setting only.', next: 'If this is a substantive test, ASA 520 needs the difference explained and supported.' },
    appeared: { name: 'New line', how: 'Nil last year and above the dollar setting this year.', next: 'Ask what is new, and whether it belongs in this account.' },
    gone: { name: 'Line dropped to nil', how: 'Above the dollar setting last year and nil this year.', next: 'Ask whether it stopped, moved or was missed.' },
    same: { name: 'Exactly the same as last year', how: 'Amounts above clearly trivial that didn’t change by a cent.', next: 'Check that this year’s entry was made.' },
    sign: { name: 'Changed sign', how: 'A debit balance that became a credit balance, or the reverse.', next: 'Ask why. It is often a misposting or an overpaid balance.' },
    peers: { name: 'Out of line with similar entities', how: 'Each value is compared with the middle of its group, scaled by how spread out the group is.', next: 'Find out what is different about the entity before treating it as a risk.' },
  },
  limits: ['A line that didn’t move can still be wrong.', 'It can’t judge whether management’s explanation is right.', 'The percentages for materiality are judgements, not rules.'],
  checklist: ['The reason for the materiality base and percentage is recorded.', 'Expectations were formed before seeing management’s explanations.', 'Specific materiality has been considered for executive pay and related parties.'],

  run({ data, set, has, eng }, out) {
    const list = data.lines, label = (x) => (x.name ? `${x.code} · ${x.name}` : x.code), at = (x) => ({ at: ['lines', x._line] }), m = (v) => AT.fmt.money(v), z = (v) => v ?? 0;
    const kind = (x) => { const t = AT.norm(x.type); return /expen|cost/.test(t) ? 'expense' : /reven|incom/.test(t) ? 'revenue' : /liab/.test(t) ? 'liability' : /equit|reserve/.test(t) ? 'equity' : /asset/.test(t) ? 'asset' : ''; };
    const small = eng.trivial > 0 ? eng.trivial : set.amount / 10;
    const compare = (rule, field, words) => {
      if (!has('lines', field)) return;
      const own = rule === 'expect';
      for (const x of list) {
        const a = z(x.now), b = z(x[field]), diff = a - b;
        if (own ? x.expect == null : rule === 'move' && (b === 0 || a === 0 || Math.sign(a) !== Math.sign(b))) continue;
        out.ran(rule, 1);
        // ASA 520 has one acceptable difference from an expectation. A percentage would let a large one through on a large line.
        if (Math.abs(diff) >= set.amount && (own || b === 0 || Math.abs(diff / b) >= set.move)) out.flag(rule, label(x), `${m(a)}, against ${m(b)} ${words}${b ? `, ${diff > 0 === a > 0 ? 'up' : 'down'} ${AT.fmt.pct(Math.abs(diff / b))}` : ''}.`, diff, at(x));
      }
    };
    compare('move', 'last', 'last year'); compare('budget', 'budget', 'in the budget'); compare('expect', 'expect', 'expected');
    if (has('lines', 'last')) {
      for (const r of ['appeared', 'gone', 'same', 'sign']) out.ran(r, list.length);
      for (const x of list) {
        const a = z(x.now), b = z(x.last);
        if (b === 0 && Math.abs(a) >= set.amount) out.flag('appeared', label(x), `${m(a)} this year and nothing last year.`, a, at(x));
        else if (a === 0 && Math.abs(b) >= set.amount) out.flag('gone', label(x), `Nothing this year. Last year it was ${m(b)}.`, -b, at(x));
        else if (a === b && Math.abs(a) >= small) out.flag('same', label(x), `${m(a)} in both years.`, a, at(x));
        else if (a * b < 0 && Math.max(Math.abs(a), Math.abs(b)) >= small) out.flag('sign', label(x), `${m(a)} this year and ${m(b)} last year.`, a - b, at(x));
      }
    } else for (const r of ['move', 'appeared', 'gone', 'same', 'sign']) out.skip(r, 'Needs last year’s figures');
    if (!has('lines', 'budget')) out.skip('budget', 'Needs budget figures');
    if (!has('lines', 'expect')) out.skip('expect', 'Needs your expectations');

    if (has('peers')) {
      const rows = [];
      for (const [measure, group] of AT.group(data.peers, (p) => p.measure)) {
        const values = group.map((p) => p.value).filter((v) => v != null), mid = AT.median(values), spread = AT.mad(values);
        if (values.length < 5) { out.note(`“${measure}” has fewer than 5 values, so outliers weren’t tested.`); continue; }
        out.ran('peers', values.length);
        for (const p of group) {
          if (p.value == null) continue;
          const score = spread ? 0.6745 * (p.value - mid) / spread : p.value === mid ? 0 : Infinity;
          rows.push({ entity: p.entity, measure, value: p.value, mid, score: Number.isFinite(score) ? AT.round(score, 1) : null });
          if (Math.abs(score) > set.outlier) out.flag('peers', `${p.entity} · ${measure}`, `${AT.fmt.number(p.value)}. The middle of the group is ${AT.fmt.number(AT.round(mid, 2))}.`, null, { at: ['peers', p._line] });
        }
      }
      out.table('peers', 'Similar entities', [{ id: 'entity', name: 'Entity' }, { id: 'measure', name: 'Measure' }, { id: 'value', name: 'Value', type: 'number', dp: 2 }, { id: 'mid', name: 'Middle of the group', type: 'number', dp: 2 }, { id: 'score', name: 'Outlier score', type: 'number', dp: 1 }], rows.sort((a, b) => Math.abs(b.score ?? 1e9) - Math.abs(a.score ?? 1e9)));
    } else out.skip('peers', 'Needs values for similar entities');

    const total = (k, f = 'now') => Math.abs(AT.sum(list.filter((x) => kind(x) === k), (x) => x[f]));
    if (has('lines', 'type')) {
      const base = total(set.base), mat = AT.round(base * set.pct, 0), perf = AT.round(mat * set.perf, 0), triv = AT.round(mat * set.triv, 0), names = { expense: 'Total expenses', revenue: 'Total revenue', asset: 'Total assets' };
      if (base) {
        out.metric('Materiality', mat, 'money', `${AT.fmt.rate(set.pct)} of ${names[set.base].toLowerCase()}`); out.metric('Performance materiality', perf, 'money', `${AT.fmt.rate(set.perf)} of materiality`); out.metric('Clearly trivial', triv, 'money', `${AT.fmt.rate(set.triv)} of materiality`);
        out.table('bases', 'What materiality would be on each base', [{ id: 'base', name: 'Base' }, { id: 'amount', name: 'Amount ($)', type: 'money' }, { id: 'half', name: 'At 0.5% ($)', type: 'money' }, { id: 'one', name: 'At 1% ($)', type: 'money' }, { id: 'two', name: 'At 2% ($)', type: 'money' }], Object.entries(names).map(([k, name]) => ({ base: name, amount: total(k), half: total(k) * 0.005, one: total(k) * 0.01, two: total(k) * 0.02 })), { sheet: 'Materiality bases' });
        out.action({ id: 'materiality', label: 'Use these amounts in the engagement', values: { materiality: mat, performance: perf, trivial: triv } });
      } else out.note(`No lines have a type that counts towards ${names[set.base].toLowerCase()}, so materiality wasn’t worked out.`);
      const types = [['revenue', 'Revenue'], ['expense', 'Expenses'], ['asset', 'Assets'], ['liability', 'Liabilities'], ['equity', 'Equity']].filter(([k]) => total(k) || total(k, 'last'));
      out.table('types', 'Totals by type', [{ id: 'type', name: 'Type' }, { id: 'now', name: 'This year ($)', type: 'money' }, { id: 'last', name: 'Last year ($)', type: 'money' }, { id: 'change', name: 'Change ($)', type: 'money' }, { id: 'pct', name: 'Change (%)', type: 'pct' }], types.map(([k, type]) => ({ type, now: total(k), last: total(k, 'last'), change: total(k) - total(k, 'last'), pct: total(k, 'last') ? total(k) / total(k, 'last') - 1 : null })));
    } else out.note('Match a type column (revenue, expense, asset, liability) to work out materiality.');
    out.metric('Lines compared', list.length);
    if (has('lines', 'last')) out.chart('moves', 'Largest movements on last year ($)', list.map((x) => ({ label: x.name || x.code, value: z(x.now) - z(x.last) })).filter((x) => x.value).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 10), { kind: 'money' });
  },

  sample() {
    const lines = [
      ['1001', 'Rates and charges', 'Revenue', 71900000, 69400000, 71750000, 71950000], ['1010', 'Statutory fees and fines', 'Revenue', 4820000, 4610000, 4700000, ''], ['1020', 'User fees', 'Revenue', 11360000, 10980000, 11200000, ''], ['1030', 'Operating grants', 'Revenue', 31240000, 22870000, 30900000, 31000000], ['1040', 'Capital grants', 'Revenue', 12650000, 13180000, 16900000, ''], ['1050', 'Contributions, cash', 'Revenue', 5230000, 5040000, 5100000, ''], ['1060', 'Interest and other income', 'Revenue', 2410000, 2290000, 2350000, ''], ['1070', 'Contributed assets', 'Revenue', 14800000, 0, 14500000, ''],
      ['2001', 'Employee costs', 'Expense', 62480000, 59900000, 62100000, 62300000], ['2010', 'Materials and services', 'Expense', 48320000, 46750000, 47800000, ''], ['2020', 'Depreciation', 'Expense', 24900000, 24100000, 24600000, 24750000], ['2030', 'Consultants', 'Expense', 3480000, 1890000, 2200000, ''], ['2040', 'Borrowing costs', 'Expense', 610000, 742000, 640000, ''], ['2050', 'Bad and doubtful debts', 'Expense', 285000, 262000, 270000, ''], ['2060', 'Utilities', 'Expense', 4145000, 3980000, 4100000, ''], ['2070', 'Insurance', 'Expense', 2180000, 2180000, 2290000, ''], ['2080', 'Other expenses', 'Expense', 3600000, 3470000, 3550000, ''],
      ['3001', 'Cash and cash equivalents', 'Asset', 38700000, 36900000, 37500000, ''], ['3010', 'Trade and other receivables', 'Asset', 14950000, 14100000, 14400000, ''], ['3020', 'Other financial assets', 'Asset', 10550000, 10200000, 10300000, ''], ['3030', 'Property, infrastructure, plant and equipment', 'Asset', 1184000000, 1139000000, 1172000000, ''], ['3040', 'Assets held for sale', 'Asset', 0, 2860000, 0, ''], ['3050', 'Suspense account', 'Asset', -418000, 96000, 0, ''],
      ['4001', 'Trade and other payables', 'Liability', 12880000, 12350000, 12500000, ''], ['4010', 'Trust funds and deposits', 'Liability', 5340000, 5120000, 5200000, ''], ['4020', 'Provisions, employee', 'Liability', 13960000, 13400000, 13700000, ''], ['4030', 'Interest-bearing loans', 'Liability', 11800000, 12600000, 11800000, ''], ['4040', 'Provision, landfill rehabilitation', 'Liability', 6400000, 6400000, 6700000, ''],
    ];
    const r = new AT.Random(5005), peers = [], councils = ['Example Shire Council', 'Sample City Council', 'Specimen Shire Council', 'Template Rural City Council', 'Demo City Council', 'Placeholder Shire Council', 'Mock Borough Council', 'Trial Shire Council', 'Test City Council', 'Pretend Rural City Council', 'Dummy Shire Council'];
    for (const [measure, mid, wide] of [['Employee costs to total expenses (%)', 42, 3], ['Consultants to total expenses (%)', 1.1, 0.3], ['Depreciation to gross assets (%)', 1.6, 0.2]]) for (const c of councils) peers.push([c, measure, AT.round(mid + (r.real() - 0.5) * 2 * wide)]);
    peers.find((p) => p[0] === councils[0] && p[1].startsWith('Consultants'))[2] = 2.32;
    peers.find((p) => p[0] === 'Mock Borough Council' && p[1].startsWith('Depreciation'))[2] = 0.41;
    return {
      inputs: {
        lines: { name: 'trial-balance-summary-2025-26.csv (made up)', rows: [['Account', 'Account name', 'Type', 'This year', 'Last year', 'Budget', 'Your expectation'], ...lines] },
        peers: { name: 'council-ratios-2024-25.csv (made up)', rows: [['Entity', 'Measure', 'Value'], ...peers] },
      },
      planted: { move: ['1030', '2030'], budget: ['1040', '2030'], expect: [], appeared: ['1070'], gone: ['3040'], same: ['2070', '4040'], sign: ['3050'], peers: ['Example Shire Council · Consultants', 'Mock Borough Council · Depreciation'] },
    };
  },
});
