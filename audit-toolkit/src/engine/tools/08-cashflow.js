// Tool 8. Cash flow rebuild.

AT.tool({
  id: 'cashflow', rank: 8, name: 'Cash flow rebuild', short: 'Cash flow',
  purpose: 'Rebuilds the cash flow statement from two trial balances and compares it, line by line, with the one in the draft report.',
  evidence: { text: 'One of the four material errors in Victorian TAFE reports for 2025 was a cash flow statement built from management reports instead of the ledger.', source: 'VAGO, Results of 2025 Audits: TAFEs and Universities', url: 'https://www.audit.vic.gov.au/report/results-2025-audits-tafes-and-universities' },
  area: 'Disclosure',
  standards: ['AASB 107', 'ASA 330'],
  objective: 'Establish whether the cash flow statement agrees to the movements in the ledger and puts each cash flow in the right place.',
  inputs: [
    {
      id: 'tb', name: 'Trial balance with last year', required: true, help: 'Debits positive. Give every account the cash flow line it belongs to, “Cash” for bank accounts, or “Non-cash”.',
      columns: [
        { id: 'account', name: 'Account', type: 'id', required: true, also: ['account code', 'gl account', 'account no'] },
        { id: 'name', name: 'Account name', type: 'text', also: ['description', 'account description'] },
        { id: 'type', name: 'Type', type: 'text', also: ['account type', 'category'] },
        { id: 'now', name: 'This year', type: 'money', required: true, also: ['closing balance', 'current year', 'balance'] },
        { id: 'last', name: 'Last year', type: 'money', required: true, also: ['opening balance', 'prior year', 'previous year'] },
        { id: 'line', name: 'Cash flow line', type: 'text', required: true, blankOk: true, also: ['cash flow', 'cash flow mapping', 'cashflow line', 'mapping'] },
      ],
    },
    {
      id: 'reported', name: 'Cash flow statement in the draft', required: true, help: 'One line per cash flow, inflows positive. Leave out subtotals.',
      columns: [
        { id: 'section', name: 'Section', type: 'text', also: ['activity', 'category', 'type'] },
        { id: 'line', name: 'Cash flow line', type: 'text', required: true, blankOk: true, also: ['line', 'line item', 'description'] },
        { id: 'amount', name: 'This year', type: 'money', required: true, also: ['amount', 'current year', 'reported'] },
      ],
    },
    {
      id: 'adjust', name: 'Non-cash adjustments', help: 'Moves between lines for items such as revaluations, gifted assets and unpaid capital works. Each one must net to nil.',
      columns: [
        { id: 'text', name: 'Adjustment', type: 'text', required: true, also: ['description', 'details'] },
        { id: 'line', name: 'Cash flow line', type: 'text', required: true, blankOk: true, also: ['line', 'cash flow'] },
        { id: 'amount', name: 'Amount', type: 'money', required: true, also: ['value'] },
      ],
    },
  ],
  settings: [
    { id: 'tolerance', name: 'Tolerance per line', type: 'money', value: (e) => e.trivial ?? 1000 },
    { id: 'cash', name: 'Name used for bank accounts', type: 'text', value: 'Cash, Cash and cash equivalents' },
    { id: 'none', name: 'Name used for non-cash items', type: 'text', value: 'Non-cash, None, Not a cash flow' },
  ],
  rules: {
    tb: { name: 'Trial balance doesn’t add to nil', how: 'Debits and credits must be equal in both years.', next: 'Get a complete trial balance. Nothing below can be relied on until it balances.' },
    map: { name: 'Account has no cash flow line', how: 'Every account that moved must belong to a line.', next: 'Decide where it belongs and run the rebuild again.' },
    adjust: { name: 'Adjustment doesn’t net to nil', how: 'Each non-cash adjustment moves an amount from one line to another.', next: 'Find the missing side.' },
    none: { name: 'Non-cash items don’t cancel out', how: 'Everything mapped to non-cash, after adjustments, must add to nil.', next: 'Look for a missing adjustment, such as a revaluation, a gifted asset or a transfer between reserves.' },
    line: { name: 'Reported line differs from the rebuild', how: 'Each reported cash flow is compared with the rebuilt amount.', next: 'Ask how the reported amount was worked out. Two lines out by the same amount point to a misclassification.' },
    total: { name: 'Statement doesn’t agree with the movement in cash', how: 'The reported lines must add to the change in bank accounts.', next: 'Fix this first. It means something is missing.' },
  },
  limits: ['The result is only as good as the mapping of accounts to lines.', 'It can’t see gross receipts and payments that net off inside one account.', 'GST is not grossed up. Statements that show receipts and payments including GST will differ by that amount.'],
  checklist: ['The mapping of accounts to cash flow lines was reviewed by someone else.', 'Non-cash transactions are disclosed (AASB 107 paragraph 43).', 'Restricted cash and term deposits over three months are classified properly.'],

  run({ data, set, has }, out) {
    const m = (v) => AT.fmt.money(v), z = (v) => v ?? 0, names = (v) => AT.list(v).map(AT.norm), cash = names(set.cash), none = names(set.none), tol = Math.max(set.tolerance, 0.01);
    const isResult = (a) => /expen|cost|reven|incom/.test(AT.norm(a.type)), at = (a, input = 'tb') => ({ at: [input, a._line] }), label = (a) => (a.name ? `${a.account} · ${a.name}` : a.account);
    out.ran('tb', 2);
    const sumNow = AT.sum(data.tb, (a) => a.now), sumLast = AT.sum(data.tb, (a) => a.last);
    if (Math.abs(sumNow) > 1) out.flag('tb', 'This year', `Debits less credits is ${m(sumNow)}.`, sumNow);
    if (Math.abs(sumLast) > 1) out.flag('tb', 'Last year', `Debits less credits is ${m(sumLast)}.`, sumLast);
    const closed = AT.sum(data.tb.filter(isResult), (a) => a.last);
    if (Math.abs(closed) > 1) out.note(`Last year’s revenue and expense balances (${m(closed)} net) are still in the file. They were left out of the movements, and the result was treated as closed to equity.`);

    const lines = new Map(), get = (name) => { const k = AT.norm(name); if (!lines.has(k)) lines.set(k, { line: name, section: '', result: 0, moves: 0, adjust: 0, reported: null, accounts: 0 }); return lines.get(k); };
    for (const r of data.reported) { const l = get(r.line); l.reported = z(l.reported) + z(r.amount); l.section = r.section || l.section; l.at = r._line; l.line = r.line; }
    let cashMove = 0, unmapped = 0, noncash = -closed;
    out.ran('map', data.tb.length);
    for (const a of data.tb) {
      const move = -(z(a.now) - (isResult(a) ? 0 : z(a.last))), k = AT.norm(a.line);
      if (cash.includes(k)) { cashMove -= move; continue; }
      if (!k) { if (Math.abs(move) > 0.005) { unmapped += move; out.flag('map', label(a), `Moved by ${m(-move)}, with no cash flow line.`, move, at(a)); } continue; }
      if (none.includes(k)) { noncash += move; continue; }
      const l = get(a.line); l.accounts++; l[isResult(a) ? 'result' : 'moves'] += move;
    }
    if (has('adjust')) {
      const groups = AT.group(data.adjust, (x) => AT.norm(x.text));
      out.ran('adjust', groups.size);
      for (const list of groups.values()) { const net = AT.sum(list, (x) => x.amount); if (Math.abs(net) > 0.5) out.flag('adjust', list[0].text, `Nets to ${m(net)} over ${AT.plural(list.length, 'line')}.`, net, at(list[0], 'adjust')); }
      for (const x of data.adjust) { if (none.includes(AT.norm(x.line))) noncash += z(x.amount); else get(x.line).adjust += z(x.amount); }
    } else out.skip('adjust', 'No adjustments were loaded');
    noncash = AT.round(noncash);
    out.ran('none', 1);
    if (Math.abs(noncash) > tol) out.flag('none', 'Non-cash items', `They add to ${m(noncash)}.`, noncash);

    const order = ['operating', 'investing', 'financing'], rank = (l) => { const i = order.findIndex((o) => AT.norm(l.section).includes(o)); return i < 0 ? 9 : i; };
    const rows = [...lines.values()].map((l) => ({ ...l, rebuilt: AT.round(l.result + l.moves + l.adjust), result: AT.round(l.result), moves: AT.round(l.moves), adjust: AT.round(l.adjust) })).map((l) => ({ ...l, diff: AT.round(z(l.reported) - l.rebuilt) })).sort((a, b) => rank(a) - rank(b));
    out.ran('line', rows.length);
    for (const l of rows) {
      if (Math.abs(l.diff) <= tol) continue;
      const pair = rows.find((x) => x !== l && Math.abs(x.diff + l.diff) <= 1), more = l.reported == null ? ' The line isn’t in the draft statement.' : !l.accounts && !l.adjust ? ' No accounts are mapped to it.' : Math.abs(l.reported - l.result) <= 1 && l.moves + l.adjust !== 0 ? ' The reported amount is the income or expense, not the cash.' : '';
      out.flag('line', l.line, `Reported ${m(l.reported)}. Rebuilt ${m(l.rebuilt)}.${more}${pair ? ` “${pair.line}” is out by the same amount the other way.` : ''}`, l.diff, l.at ? { at: ['reported', l.at] } : {});
    }
    const total = AT.sum(rows, (l) => l.reported);
    out.ran('total', 1);
    if (Math.abs(total - cashMove) > 1) out.flag('total', 'Net change in cash', `The reported lines add to ${m(total)}. Bank accounts moved by ${m(cashMove)}.`, total - cashMove);

    out.metric('Movement in cash', cashMove, 'money');
    out.metric('Rebuilt cash flows', AT.sum(rows, (l) => l.rebuilt), 'money', unmapped || noncash ? 'Differs by unmapped and non-cash items' : 'Agrees with the movement in cash');
    out.metric('Reported cash flows', total, 'money');
    out.table('rebuild', 'Cash flow statement, rebuilt', [{ id: 'section', name: 'Section', under: 'line' }, { id: 'line', name: 'Line' }, { id: 'result', name: 'Income and expenses ($)', type: 'money' }, { id: 'moves', name: 'Balance sheet movements ($)', type: 'money' }, { id: 'adjust', name: 'Adjustments ($)', type: 'money' }, { id: 'rebuilt', name: 'Rebuilt ($)', type: 'money' }, { id: 'reported', name: 'Reported ($)', type: 'money' }, { id: 'diff', name: 'Difference ($)', type: 'money' }], rows,
      { total: { line: 'Total', ...Object.fromEntries(['result', 'moves', 'adjust', 'rebuilt', 'reported', 'diff'].map((k) => [k, AT.sum(rows, (l) => l[k])])) } });
    if (has('tb', 'type') && has('reported', 'section')) {
      const isOp = (name) => AT.norm(lines.get(AT.norm(name))?.section).includes('operating'), steps = [];
      const result = -AT.sum(data.tb.filter(isResult), (a) => a.now);
      steps.push({ label: 'Result for the year', amount: result });
      for (const a of data.tb) { if (cash.includes(AT.norm(a.line)) || !a.line) continue; const move = -(z(a.now) - (isResult(a) ? 0 : z(a.last))); if (!move) continue; if (isResult(a) && !isOp(a.line)) steps.push({ label: `Not an operating cash flow: ${AT.midSentence(a.name || a.account)}`, amount: -move }); else if (!isResult(a) && isOp(a.line)) steps.push({ label: `Movement in ${AT.midSentence(a.name || a.account)}`, amount: move }); }
      for (const x of data.adjust ?? []) if (isOp(x.line)) steps.push({ label: x.text, amount: z(x.amount) });
      out.table('recon', 'From the result to operating cash flow', [{ id: 'label', name: 'Item' }, { id: 'amount', name: 'Amount ($)', type: 'money' }], steps, { sheet: 'Operating cash flow', total: { label: 'Net operating cash flow', amount: AT.sum(steps, (s) => s.amount) } });
    }
  },

  sample() {
    const PPE = 'Payments for property, infrastructure, plant and equipment', MAT = 'Materials and services', RATES = 'Rates and charges', FEES = 'Fees and fines';
    const tb = [['1101', 'Cash at bank and term deposits', 'Asset', 38700, 36900, 'Cash'], ['1201', 'Rates debtors', 'Asset', 8775, 8120, RATES], ['1202', 'Allowance for impairment losses', 'Asset', -520, -430, RATES], ['1210', 'Fees debtors', 'Asset', 2130, 1930, FEES], ['1211', 'Grants receivable, operating', 'Asset', 1460, 1320, 'Grants, operating'], ['1212', 'Grants receivable, capital', 'Asset', 1720, 1470, 'Grants, capital'], ['1213', 'Interest receivable', 'Asset', 310, 430, 'Interest received'], ['1214', 'GST receivable', 'Asset', 1030, 1260, MAT], ['1299', 'Clearing account', 'Asset', 45, 0, ''],
      ['1301', 'Other financial assets', 'Asset', 10550, 10200, 'Payments for other financial assets'], ['1401', 'Assets held for sale', 'Asset', 0, 2860, 'Proceeds from sale of property'], ['1501', 'Property, infrastructure, plant and equipment', 'Asset', 1184000, 1139000, PPE], ['2101', 'Trade and other payables', 'Liability', -12880, -12350, MAT], ['2150', 'Trust funds and deposits', 'Liability', -5340, -5120, 'Trust funds and deposits'], ['2201', 'Employee provisions', 'Liability', -13960, -13400, 'Employee costs'], ['2250', 'Landfill rehabilitation provision', 'Liability', -6400, -6400, 'Non-cash'], ['2301', 'Interest-bearing liabilities', 'Liability', -11800, -12600, 'Repayment of borrowings'],
      ['3001', 'Accumulated surplus', 'Equity', -511390, -512640, 'Non-cash'], ['3010', 'Revaluation reserve', 'Equity', -662370, -622150, 'Non-cash'], ['3020', 'Other reserves', 'Equity', -19650, -18400, 'Non-cash'], ['4001', 'Rates and charges', 'Revenue', -71900, 0, RATES], ['4010', 'Statutory fees and fines', 'Revenue', -4820, 0, FEES], ['4020', 'User fees', 'Revenue', -11360, 0, FEES], ['4030', 'Grants, operating', 'Revenue', -31240, 0, 'Grants, operating'], ['4040', 'Grants, capital', 'Revenue', -12650, 0, 'Grants, capital'], ['4050', 'Contributions, monetary', 'Revenue', -5230, 0, 'Contributions, monetary'], ['4060', 'Contributions, non-monetary', 'Revenue', -14800, 0, 'Non-cash'], ['4070', 'Interest', 'Revenue', -2260, 0, 'Interest received'], ['4080', 'Gain on disposal', 'Revenue', -150, 0, 'Proceeds from sale of property'],
      ['5001', 'Employee costs', 'Expense', 62480, 0, 'Employee costs'], ['5010', 'Contract payments', 'Expense', 48320, 0, MAT], ['5020', 'Consultants', 'Expense', 3480, 0, MAT], ['5030', 'Utilities', 'Expense', 4145, 0, MAT], ['5040', 'Insurance', 'Expense', 2180, 0, MAT], ['5050', 'Other expenses', 'Expense', 3600, 0, MAT], ['5060', 'Depreciation', 'Expense', 24900, 0, 'Non-cash'], ['5070', 'Impairment losses', 'Expense', 285, 0, RATES], ['5080', 'Borrowing costs', 'Expense', 610, 0, 'Finance costs']];
    const reported = [['Operating', RATES, 71050], ['Operating', FEES, 15980], ['Operating', 'Grants, operating', 31100], ['Operating', 'Grants, capital', 12650], ['Operating', 'Contributions, monetary', 5230], ['Operating', 'Interest received', 2380], ['Operating', 'Trust funds and deposits', 220], ['Operating', 'Employee costs', -61920], ['Operating', MAT, -62050], ['Investing', PPE, -14090], ['Investing', 'Proceeds from sale of property', 3010], ['Investing', 'Payments for other financial assets', -350], ['Financing', 'Finance costs', -610], ['Financing', 'Repayment of borrowings', -800]];
    const adjust = [['Depreciation', 'Non-cash', 24900], ['Depreciation', PPE, -24900], ['Revaluation of land, buildings and infrastructure', 'Non-cash', -40220], ['Revaluation of land, buildings and infrastructure', PPE, 40220], ['Contributed assets', 'Non-cash', -14800], ['Contributed assets', PPE, 14800], ['Capital works not yet paid for', PPE, 1040], ['Capital works not yet paid for', MAT, -1040], ['Stock written off', MAT, 20]];
    const k = (rows, ...at) => rows.map((r) => r.map((v, i) => (at.includes(i) ? v * 1000 : v)));
    return {
      inputs: {
        tb: { name: 'trial-balance-two-years.csv (made up)', rows: [['Account', 'Account name', 'Type', 'This year', 'Last year', 'Cash flow line'], ...k(tb, 3, 4)] },
        reported: { name: 'draft-cash-flow-statement.csv (made up)', rows: [['Section', 'Cash flow line', 'This year'], ...k(reported, 2)] },
        adjust: { name: 'non-cash-adjustments.csv (made up)', rows: [['Adjustment', 'Cash flow line', 'Amount'], ...k(adjust, 2)] },
      },
      planted: { map: ['1299'], adjust: ['Stock written off'], line: ['Grants, capital', 'Payments for property'] },
    };
  },
});
