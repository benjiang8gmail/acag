// Tool 11. Estimate model rebuild.

AT.tool({
  id: 'estimates', rank: 11, name: 'Estimate model rebuild', short: 'Estimate models',
  purpose: 'Rebuilds discounted cash flows, loss allowances and replacement costs from their inputs, instead of checking a client’s spreadsheet cell by cell.',
  evidence: { text: 'The UK’s National Audit Office says rebuilding models in code cut the time its reviews take by about two thirds.', source: 'National Audit Office, estimate memorandum 2025–26', url: 'https://www.nao.org.uk/wp-content/uploads/2025/04/nao-estimate-memorandum-for-2025-26.pdf' },
  standards: ['ASA 540', 'AASB 13', 'AASB 137', 'AASB 9'],
  objective: 'Establish whether management’s estimate follows from its own inputs and assumptions, and how far it moves when they change.',
  anyInput: 'Load at least one of these: cash flows, debts, replacement costs or assumptions.',
  inputs: [
    { id: 'flows', name: 'Discounted cash flows', total: 'pv', ledgerName: 'Provision or value in the ledger', help: 'For provisions, service concessions and income valuations.', columns: [
      { id: 'item', name: 'Item', type: 'text', required: true, also: ['description', 'site', 'cash flow', 'provision'] },
      { id: 'date', name: 'Date', type: 'date', also: ['payment date', 'cash flow date'] },
      { id: 'years', name: 'Years from valuation date', type: 'number', also: ['year', 'period', 'years'] },
      { id: 'amount', name: 'Cash flow', type: 'money', required: true, also: ['amount', 'nominal amount', 'future value'] },
      { id: 'rate', name: 'Discount rate', type: 'pct', also: ['rate'] },
      { id: 'pv', name: 'Present value in the model', type: 'money', also: ['present value', 'pv', 'discounted amount', 'discounted value'] }] },
    { id: 'debts', name: 'Debts by age', total: 'balance', ledgerName: 'Receivables in the ledger', help: 'For the expected credit loss allowance.', columns: [
      { id: 'group', name: 'Debtor group', type: 'text', required: true, also: ['group', 'debtor type', 'category', 'portfolio'] },
      { id: 'band', name: 'Age band', type: 'text', also: ['ageing', 'days past due', 'age'] },
      { id: 'balance', name: 'Balance', type: 'money', required: true, also: ['amount', 'outstanding', 'gross balance'] },
      { id: 'rate', name: 'Loss rate used', type: 'pct', required: true, also: ['loss rate', 'ecl rate', 'provision rate'] },
      { id: 'past', name: 'Loss rate in past years', type: 'pct', also: ['historical loss rate', 'actual loss rate'] },
      { id: 'allow', name: 'Allowance in the model', type: 'money', also: ['allowance', 'provision', 'expected credit loss', 'ecl'] }] },
    { id: 'costs', name: 'Replacement costs', total: 'value', ledgerName: 'Fair value in the ledger', help: 'For assets valued at current replacement cost.', columns: [
      { id: 'item', name: 'Asset', type: 'text', required: true, also: ['asset id', 'item', 'description'] },
      { id: 'qty', name: 'Quantity', type: 'number', required: true, also: ['area', 'length', 'units'] },
      { id: 'unit', name: 'Unit rate', type: 'money', required: true, also: ['rate', 'cost per unit', 'unit cost'] },
      { id: 'life', name: 'Useful life (years)', type: 'number', required: true, also: ['useful life', 'total life'] },
      { id: 'left', name: 'Remaining life (years)', type: 'number', required: true, also: ['remaining life', 'remaining useful life'] },
      { id: 'value', name: 'Value in the model', type: 'money', required: true, also: ['fair value', 'current replacement cost', 'value'] }] },
    { id: 'inputs', name: 'Assumptions against published rates', help: 'Discount rates, inflation, wage growth, unit rates.', columns: [
      { id: 'name', name: 'Assumption', type: 'text', required: true, also: ['input', 'description', 'name'] },
      { id: 'used', name: 'Used in the model', type: 'number', required: true, also: ['used', 'model', 'value used'] },
      { id: 'published', name: 'Published rate', type: 'number', required: true, also: ['published', 'benchmark', 'source value'] },
      { id: 'source', name: 'Source', type: 'text', also: ['reference', 'published by'] }] },
  ],
  settings: [
    { id: 'date', name: 'Valuation date', type: 'date', value: (e) => e.balance },
    { id: 'discount', name: 'Discount rate', type: 'pct', value: 0.045, min: -0.5, max: 1, help: 'Used where the file has no rate of its own.' },
    { id: 'timing', name: 'When cash flows happen', type: 'select', value: 'end', options: [['end', 'End of each year'], ['mid', 'Middle of each year']], help: 'Only for files with years instead of dates.' },
    { id: 'tolerance', name: 'Tolerance per line', type: 'money', value: 10 },
    { id: 'gap', name: 'Assumption can differ from the published rate by', type: 'pct', value: 0.05 },
  ],
  rules: {
    pv: { name: 'Present value doesn’t recalculate', how: 'Cash flow ÷ (1 + rate) to the power of the years until it happens.', next: 'Get the formula used and check every line built the same way.' },
    past: { name: 'Cash flow before the valuation date', how: 'Only future cash flows belong in a present value.', next: 'Remove it from the estimate, or ask whether it is unpaid.' },
    allow: { name: 'Loss allowance doesn’t recalculate', how: 'Balance × loss rate for every group and age band.', next: 'Check the formula and any manual overlay.' },
    past2: { name: 'Loss rate below past losses', how: 'The rate used is compared with the entity’s own past losses.', next: 'Ask what future conditions support a lower rate.' },
    cost: { name: 'Replacement cost doesn’t recalculate', how: 'Quantity × unit rate × remaining life ÷ useful life.', next: 'Check whether the gross cost or the wrong life was used.' },
    input: { name: 'Assumption differs from the published rate', how: 'Each assumption is compared with the rate you looked up.', next: 'Ask for the support, then use the sensitivity table to see what the difference is worth.' },
  },
  limits: ['It can’t judge whether forecast costs, volumes or timing are reasonable.', 'It doesn’t decide between methods. ASA 540 asks you to assess that.', 'Models with links between lines, such as debt that depends on revenue, need a specialist.'],
  checklist: ['Someone with the right expertise reviewed the method.', 'Management’s past estimates were compared with what actually happened.', 'Signs of bias across all estimates were considered together.'],

  run({ data, set, has }, out) {
    const m = (v) => AT.fmt.money(v, 2), z = (v) => v ?? 0, at = (x, input) => ({ at: [input, x._line] });
    if (has('flows')) {
      const list = data.flows, when = (f) => (f.date ? AT.daysBetween(set.date, f.date) / 365 : f.years != null ? f.years - (set.timing === 'mid' ? 0.5 : 0) : null), value = (f, shift = 0, t = when(f)) => f.amount / (1 + z(f.rate ?? set.discount) + shift) ** t;
      let undated = 0;
      out.ran('past', list.length);
      const good = [];
      for (const f of list) {
        const t = when(f), label = `${f.item} · ${f.date ? AT.fmt.date(f.date) : `year ${AT.fmt.number(f.years)}`}`;
        if (t == null) { undated++; continue; }
        if (t < 0) { out.flag('past', label, `${m(f.amount)} falls before ${AT.fmt.date(set.date)}.`, f.pv ?? f.amount, at(f, 'flows')); continue; }
        good.push(f);
        if (f.pv == null) continue;
        out.ran('pv', 1);
        const want = AT.round(value(f)), diff = f.pv - want;
        if (Math.abs(diff) <= set.tolerance) continue;
        const near = (v) => Math.abs(f.pv - v) <= Math.max(1, Math.abs(v) * 0.0002);
        const why = near(f.amount) ? ' It wasn’t discounted at all.' : near(value(f, 0, t - 0.5)) ? ' It matches a cash flow half a year earlier.' : near(value(f, 0, t + 0.5)) ? ' It matches a cash flow half a year later.' : near(value(f, 0, t - 1)) ? ' It was discounted for one year too few.' : near(value(f, 0, t + 1)) ? ' It was discounted for one year too many.' : '';
        out.flag('pv', label, `The model shows ${m(f.pv)}. ${m(f.amount)} over ${AT.fmt.number(AT.round(t, 2))} years at ${AT.fmt.rate(f.rate ?? set.discount)} is ${m(want)}.${why}`, diff, at(f, 'flows'));
      }
      if (undated) out.note(`${AT.plural(undated, 'cash flow')} had no date or year, so ${undated === 1 ? 'it was' : 'they were'} left out.`);
      if (!has('flows', 'pv')) out.skip('pv', 'Needs the present values from the model');
      const total = AT.sum(good, (f) => AT.round(value(f))), book = AT.sum(list, (f) => f.pv);
      out.metric('Present value, rebuilt', total, 'money', has('flows', 'pv') ? `Model shows ${AT.fmt.money(book)}` : '');
      out.table('sense', 'If the discount rate changes', [{ id: 'shift', name: 'Discount rate' }, { id: 'value', name: 'Present value ($)', type: 'money' }, { id: 'change', name: 'Change ($)', type: 'money' }], [-0.01, -0.005, 0, 0.005, 0.01].map((s) => { const v = AT.sum(good, (f) => AT.round(value(f, s))); return { shift: s === 0 ? 'As set' : `${s > 0 ? 'Up' : 'Down'} ${AT.fmt.pct(Math.abs(s))}`, value: v, change: AT.round(v - total) }; }));
      out.table('items', 'Present value by item', [{ id: 'item', name: 'Item' }, { id: 'nominal', name: 'Cash flows ($)', type: 'money' }, { id: 'value', name: 'Rebuilt ($)', type: 'money' }, { id: 'book', name: 'Model ($)', type: 'money' }, { id: 'diff', name: 'Difference ($)', type: 'money' }], [...AT.group(list, (f) => f.item)].map(([item, fs]) => { const v = AT.sum(fs.filter((f) => good.includes(f)), (f) => AT.round(value(f))), b = AT.sum(fs, (f) => f.pv); return { item, nominal: AT.sum(fs, (f) => f.amount), value: v, book: b, diff: AT.round(b - v) }; }));
    } else for (const r of ['pv', 'past']) out.skip(r, 'Needs cash flows');

    if (has('debts')) {
      if (has('debts', 'allow')) out.ran('allow', data.debts.length); else out.skip('allow', 'Needs the allowance from the model');
      if (has('debts', 'past')) out.ran('past2', data.debts.length); else out.skip('past2', 'Needs loss rates from past years');
      let total = 0;
      for (const d of data.debts) {
        const label = d.band ? `${d.group} · ${d.band}` : d.group, want = AT.round(z(d.balance) * z(d.rate));
        total += want;
        if (d.allow != null && Math.abs(d.allow - want) > set.tolerance) out.flag('allow', label, `The model shows ${m(d.allow)}. ${m(z(d.balance))} × ${AT.fmt.rate(z(d.rate))} is ${m(want)}.`, d.allow - want, at(d, 'debts'));
        if (d.past != null && d.past > z(d.rate) + 0.00005 && z(d.balance) * (d.past - z(d.rate)) > set.tolerance) out.flag('past2', label, `The model uses ${AT.fmt.rate(z(d.rate))}. Past losses were ${AT.fmt.rate(d.past)}, worth ${m(d.balance * (d.past - z(d.rate)))} more.`, -d.balance * (d.past - z(d.rate)), at(d, 'debts'));
      }
      out.metric('Loss allowance, rebuilt', total, 'money', has('debts', 'allow') ? `Model shows ${AT.fmt.money(AT.sum(data.debts, (d) => d.allow))}` : '');
    } else for (const r of ['allow', 'past2']) out.skip(r, 'Needs debts by age');

    if (has('costs')) {
      out.ran('cost', data.costs.length);
      let total = 0;
      for (const c of data.costs) {
        const gross = z(c.qty) * z(c.unit), want = AT.round(c.life > 0 ? gross * AT.clamp(z(c.left), 0, c.life) / c.life : gross), diff = z(c.value) - want;
        total += want;
        if (Math.abs(diff) > Math.max(set.tolerance, want * 0.0005)) out.flag('cost', c.item, `The model shows ${m(z(c.value))}. ${AT.fmt.number(c.qty)} × ${m(c.unit)} × ${AT.fmt.number(c.left)} ÷ ${AT.fmt.number(c.life)} is ${m(want)}.${Math.abs(z(c.value) - gross) <= Math.max(1, gross * 0.0005) ? ' No allowance was made for the life already used.' : ''}`, diff, at(c, 'costs'));
      }
      out.metric('Replacement cost, rebuilt', total, 'money', `Model shows ${AT.fmt.money(AT.sum(data.costs, (c) => c.value))}`);
    } else out.skip('cost', 'Needs replacement costs');

    if (has('inputs')) {
      out.ran('input', data.inputs.length);
      for (const i of data.inputs) { if (i.used == null || i.published == null) continue; const off = i.published ? i.used / i.published - 1 : i.used ? 1 : 0; if (Math.abs(off) > set.gap) out.flag('input', i.name, `The model uses ${AT.fmt.number(i.used)}. The published figure is ${AT.fmt.number(i.published)}${i.source ? ` (${i.source})` : ''}, so it is ${AT.fmt.pct(Math.abs(off))} ${off > 0 ? 'higher' : 'lower'}.`, null, at(i, 'inputs')); }
    } else out.skip('input', 'Needs assumptions and published rates');
  },

  sample() {
    const r = new AT.Random(1111), flows = [], rate = 0.045, pv = (a, t) => AT.round(a / (1 + rate) ** t);
    for (let y = 1; y <= 4; y++) flows.push(['Landfill capping', y, [920000, 1480000, 760000, 310000][y - 1]]);
    for (let y = 1; y <= 20; y++) flows.push(['After-care monitoring', y, AT.round(148000 * 1.025 ** y, 0)]);
    const rows = flows.map(([i, y, a]) => [i, y, a, pv(a, y)]);
    rows[2][3] = rows[2][2]; rows[9][3] = pv(rows[9][2], 5); rows.unshift(['Landfill capping', -1, 240000, pv(240000, -1)]);
    const debts = [], bands = [['Current', 0.004], ['1 to 30 days', 0.012], ['31 to 90 days', 0.045], ['Over 90 days', 0.22]];
    for (const g of ['Rates debtors', 'Parking fines', 'Aged care fees', 'Lease rentals']) for (const [b, q] of bands) { const bal = r.between(40, 1900) * 1000, used = AT.round(q * (g === 'Parking fines' ? 2.4 : 1), 4); debts.push([g, b, bal, used, AT.round(used * 0.95, 4), AT.round(bal * used)]); }
    debts[7][4] = AT.round(debts[7][3] + 0.11, 4); debts[10][5] = AT.round(debts[10][5] + 4500);
    const costs = Array.from({ length: 10 }, (_, i) => { const q = r.between(12, 260) * 10, u = r.between(240, 520) * 10, life = r.pick([40, 50, 60]), left = r.between(8, 36); return [`Building ${String(i + 1).padStart(2, '0')}`, q, u, life, left, AT.round(q * u * left / life)]; });
    costs[6][5] = costs[6][1] * costs[6][2];
    const inputs = [['Discount rate (%)', 4.5, 4.5, 'State guidance, June 2026'], ['Wage growth (%)', 3.2, 4.15, 'State guidance, June 2026'], ['Construction cost growth (%)', 4.1, 4.2, 'Published building index']];
    return {
      inputs: {
        flows: { name: 'landfill-provision-model.csv (made up)', ledger: AT.sum(rows, (x) => x[3]), ledgerSource: 'Trial balance, account 2250', rows: [['Item', 'Years from valuation date', 'Cash flow', 'Present value in the model'], ...rows] },
        debts: { name: 'credit-loss-model.csv (made up)', rows: [['Debtor group', 'Age band', 'Balance', 'Loss rate used', 'Loss rate in past years', 'Allowance in the model'], ...debts] },
        costs: { name: 'building-replacement-costs.csv (made up)', rows: [['Asset', 'Quantity', 'Unit rate', 'Useful life (years)', 'Remaining life (years)', 'Value in the model'], ...costs] },
        inputs: { name: 'assumptions.csv (made up)', rows: [['Assumption', 'Used in the model', 'Published rate', 'Source'], ...inputs] },
      },
      planted: { pv: ['Landfill capping · year 3', 'After-care monitoring · year 6'], past: ['Landfill capping · year −1'], allow: ['Aged care fees · 31 to 90 days'], past2: ['Parking fines · Over 90 days'], cost: ['Building 07'], input: ['Wage growth'] },
    };
  },
});
