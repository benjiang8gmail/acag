// Tests of everything behind the screens: the 20 tools, the file readers, the
// workpaper and saved engagements. No libraries needed.
//
//   node test/engine.js [part of a name]
//
// The made-up sample files hold planted errors. The first test checks that
// each tool finds all of them and nothing else.
const assert = require('assert/strict'), { load } = require('./load.js');

const AT = load(), eng = AT.sampleEngagement(), tests = [], test = (name, run) => tests.push({ name, run });
const clone = (v) => JSON.parse(JSON.stringify(v));
const sample = (id) => { const s = AT.loadSample(AT.getTool(id)); return { ...s, inputs: clone(s.inputs) }; };
const run = (id, s) => { const { result, error } = AT.run(AT.getTool(id), s, eng); assert.equal(error, undefined, error); return result; };
const found = (r, rule) => r.exceptions.filter((x) => x.rule === rule);
/** Change a cell of a sample file: the row is found by its first column. */
const put = (s, input, key, column, value) => { const i = s.inputs[input], row = i.rows.find((r) => r[0] === key); assert.ok(row, `${key} is in ${input}`); assert.ok(i.map[column] >= 0, `${column} is matched`); row[i.map[column]] = value; };
/** Make an input from typed rows, the way loading a file does. */
const file = (id, input, rows) => AT.loadRows(AT.getTool(id).inputs.find((i) => i.id === input), rows, { name: 'typed' });
const near = (a, b, within, what = '') => assert.ok(Math.abs(a - b) <= within, `${what} ${a} should be ${b}`);

// ------------------------------------------------------------- the 20 tools

test('each tool finds the planted errors and nothing else', () => {
  assert.equal(AT.tools.length, 20);
  AT.tools.forEach((t, i) => assert.equal(t.rank, i + 1));
  let total = 0;
  for (const tool of AT.tools) {
    const s = AT.loadSample(tool), r = run(tool.id, s);
    for (const rule of Object.keys(tool.rules)) {
      const planted = [...(s.planted[rule] ?? [])], extra = [];
      for (const { ref } of found(r, rule)) { const i = planted.findIndex((p) => ref.startsWith(p)); if (i >= 0) planted.splice(i, 1); else extra.push(ref); }
      assert.deepEqual({ missed: planted, extra }, { missed: [], extra: [] }, `${tool.id}, ${tool.rules[rule].name}`);
    }
    total += r.exceptions.length;
  }
  assert.equal(total, 203);
});

/** Things that must hold for any result, whatever was in the files. */
const holds = (tool, r, how) => {
  const say = (x) => `${tool.id} ${how}: ${x}`;
  for (const [id, x] of Object.entries(r.rules)) {
    assert.equal(x.state === 'found', x.found > 0, say(`${id} is “${x.state}” with ${x.found} found`));
    if (x.state === 'skipped') assert.ok(x.reason, say(`${id} doesn’t say why it wasn’t run`)); else assert.ok(x.tested >= x.found, say(`${id} found ${x.found} of ${x.tested}`));
  }
  assert.equal(new Set(r.exceptions.map((x) => x.key)).size, r.exceptions.length, say('two exceptions have the same key'));
  const walk = (v, path) => { if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`); } else if (typeof v === 'number') assert.ok(Number.isFinite(v), say(`${path} is ${v}`)); else if (typeof v === 'string') assert.ok(!/undefined|NaN|\[object/.test(v), say(`${path} says ${v}`)); };
  walk({ metrics: r.metrics, exceptions: r.exceptions, tables: r.tables, charts: r.charts, notes: r.notes, rules: r.rules }, 'result');
};

test('each exception points at the right line of the right file', () => {
  let checked = 0;
  for (const tool of AT.tools) {
    const s = AT.loadSample(tool), r = run(tool.id, s);
    holds(tool, r, 'sample');
    for (const x of r.exceptions.filter((e) => e.at)) {
      const cells = s.inputs[x.at[0]].rows[x.at[1] - 1].map(AT.norm).filter((c) => c.length > 1), text = AT.norm(`${x.ref} ${x.detail}`);
      assert.ok(cells.some((c) => text.includes(c)), `${tool.id} ${x.key}, line ${x.at[1]}`);
      checked++;
    }
  }
  assert.equal(checked, 178);
});

test('damaged files never crash a tool or give odd figures', () => {
  const R = new AT.Random(20261223), junk = ['', ' ', 'abc', '-', 'n/a', '#REF!', '0', '-1', '1e20', '99999999999999', '(5,000)', '31/02/2026', '1/7/2099', '=1+1', '<b>x</b>', '\u0000', 0, -5, 1e15, null, true, 45000.5, '100%', '5.5', 'Total', '$', '__proto__', 'constructor'];
  let runs = 0;
  for (const tool of AT.tools) {
    const base = AT.loadSample(tool), copy = () => ({ ...base, inputs: clone(base.inputs) }), go = (s, how) => { runs++; let a; try { a = AT.run(tool, s, eng); } catch (e) { assert.fail(`${tool.id} ${how}: ${e.stack.split('\n').slice(0, 2).join(' ')}`); } if (a.error) assert.ok(!/undefined|NaN/.test(a.error), a.error); else holds(tool, a.result, how); };
    for (const i of tool.inputs) {
      { const s = copy(); delete s.inputs[i.id]; go(s, `without ${i.id}`); }
      if (!base.inputs[i.id] || i.kind === 'document') continue;
      for (const c of i.columns) { const s = copy(), f = s.inputs[i.id], at = f.map[c.id]; f.map[c.id] = -1; go(s, `without ${i.id}.${c.id}`); if (at >= 0) { const b = copy(); b.inputs[i.id].rows.forEach((row, n) => { if (n) row[at] = ''; }); go(b, `${i.id}.${c.id} blank`); } }
      for (const [how, f] of [['headings only', (r) => r.slice(0, 1)], ['one row', (r) => r.slice(0, 2)], ['each row twice', (r) => [...r, ...r.slice(1)]], ['nothing', () => []], ['short rows', (r) => r.map((x, n) => (n ? x.slice(0, 2) : x))]]) { const s = copy(); s.inputs[i.id].rows = f(s.inputs[i.id].rows); go(s, `${i.id}, ${how}`); }
    }
    for (const x of tool.settings ?? []) for (const v of x.type === 'select' ? x.options.map(([id]) => id) : x.type === 'yes' ? [true, false] : x.type === 'date' ? ['', '2020-01-01', '2099-12-31'] : ['text', 'lines'].includes(x.type) ? ['', 'x', ',,;\n'] : [null, 0, -1, 0.5, 1e9]) go({ ...copy(), settings: { ...base.settings, [x.id]: v } }, `setting ${x.id} at ${v}`);
    for (let n = 0; n < 12; n++) {
      const s = copy();
      for (const i of Object.values(s.inputs)) {
        if (i.document) for (let j = 0; j < 6; j++) { const b = R.pick(i.document.blocks), v = String(R.pick(junk) ?? ''); if (b.type === 'table') { const row = R.pick(b.rows); if (row.length) row[R.int(row.length)] = v; } else b.text = v; } else for (let j = 0; j < Math.max(3, i.rows.length * i.rows[0].length * 0.01 * (n % 8)); j++) i.rows[1 + R.int(i.rows.length - 1)][R.int(i.rows[0].length)] = R.pick(junk);
      }
      go(s, 'with junk in it');
    }
  }
  assert.ok(runs > 1500, `${runs} runs`);
});

// The samples can't set off every rule. These are the rest.

test('planning analytics compares with your expectations', () => {
  const s = sample('analytics'); put(s, 'lines', '1001', 'expect', 70000000);
  const [x] = found(run('analytics', s), 'expect');
  assert.match(x.ref, /^1001/); assert.equal(x.amount, 1900000);   // 2.7%, but above performance materiality
});

test('the cash flow rebuild tests the trial balance, non-cash items and the total', () => {
  const s = sample('cashflow'); put(s, 'tb', '1101', 'now', 38700000 + 90000);
  const a = run('cashflow', s);
  assert.equal(found(a, 'tb').length, 1); assert.equal(Math.abs(found(a, 'tb')[0].amount), 90000);
  const t = sample('cashflow'); put(t, 'adjust', 'Depreciation', 'amount', 24900000 - 500000);
  const [x] = found(run('cashflow', t), 'none'); assert.equal(Math.abs(x.amount), 500000);
  const u = sample('cashflow'); put(u, 'reported', 'Operating', 'amount', 71050000 + 300000);
  const [y] = found(run('cashflow', u), 'total'); assert.equal(Math.abs(y.amount), 300000);
});

test('grants paid outside the year are found', () => {
  const s = sample('grants'); put(s, 'payments', 'GP3001', 'date', '2026-07-02');
  const x = found(run('grants', s), 'year');
  assert.equal(x.length, 1); assert.match(x[0].ref, /GP3001/);
});

test('a speech with no date is still searched', () => {
  const s = sample('hansard'), i = s.inputs.speeches; i.rows.find((r) => /class action/.test(r[i.map.text]))[i.map.date] = ''; i.rows[5][i.map.date] = '31/02/2026';
  const r = run('hansard', s);
  assert.deepEqual(found(r, 'after').map((x) => x.ref).sort(), ['12 Aug 2026 · Member T', 'No date · Member S']); assert.match(r.notes.join(' '), /2 speeches have no date/); assert.equal(r.metrics[0].value, i.rows.length - 1);
});

test('a lease is worked out from first principles', () => {
  // Three yearly payments of $1,000 in arrears at 10%: 909.09 + 826.45 + 751.31 = 2,486.85 at the start.
  const l = { start: '2025-07-01', end: '2028-06-30', lastDay: '2028-06-30', payment: 1000, often: 'Annually', advance: false, increase: 0, rate: 0.1, costs: 0, incentive: 0 }, a = AT.leaseAt(l, '2026-06-30');
  near(a.liability, 2486.85 * 1.1 - 1000, 0.01, 'liability'); near(a.interest, 248.69, 0.01, 'interest'); near(a.current, 1735.54 - 909.09, 0.01, 'current part'); near(a.dep, 2486.85 * 365 / 1096, 0.01, 'depreciation'); near(a.asset, 2486.85 * 731 / 1096, 0.01, 'asset');
  // Paid in advance: 1,000 + 909.09 + 826.45 at the start. The payment due the morning after the balance date is still owing.
  const b = AT.leaseAt({ ...l, advance: true }, '2026-06-30'); near(b.liability, 1000 + 909.09, 0.01, 'liability in advance');
  // A fixed 5% increase, and direct costs less an incentive in the asset.
  const c = AT.leaseAt({ ...l, increase: 0.05, costs: 300, incentive: 100 }, '2026-06-30'); near(c.liability, 1050 / 1.1 + 1102.5 / 1.21, 0.01, 'with increases'); near(c.asset, (1000 / 1.1 + 1050 / 1.21 + 1102.5 / 1.331 + 200) * 731 / 1096, 0.01, 'asset with costs');
  const s = sample('leases'); put(s, 'leases', 'L001', 'asset', 1390062.76); put(s, 'leases', 'L003', 'interest', 1);
  const r = run('leases', s); assert.equal(found(r, 'asset').length, 1); near(found(r, 'asset')[0].amount, 100000, 5); assert.equal(found(r, 'interest').length, 1);
});

test('sampling concludes against tolerable misstatement', () => {
  const s = sample('sampling'); for (const e of Object.values(s.entries).slice(0, 30)) e.correct = 0;
  const [x] = found(run('sampling', s), 'limit'); assert.equal(x.ref, 'Overstatement');
  const t = sample('sampling'); delete t.entries[Object.keys(t.entries)[0]];
  assert.match(run('sampling', t).rules.limit.reason, /1 item still to test/);
});

test('sampling matches published factors, the random number standard and its own worked example', () => {
  // Factors in the AICPA audit sampling guide, which rounds up to two places.
  const up = (p, e) => Math.ceil(AT.qgamma(p, e + 1) * 100) / 100;
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((e) => up(0.95, e)), [3, 4.75, 6.3, 7.76, 9.16, 10.52]);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((e) => up(0.9, e)), [2.31, 3.89, 5.33, 6.69, 8, 9.28]);
  // The first numbers of the Mersenne Twister for seed 5489, and the 10,000th from the C++ standard.
  const mt = new AT.Random(5489); assert.equal(mt.uint32(), 3499211612); assert.equal(mt.uint32(), 581869302);
  const again = new AT.Random(5489); let last = 0; for (let i = 0; i < 10000; i++) last = again.uint32(); assert.equal(last, 4123659995);
  // No expected misstatement: factor ÷ (tolerable ÷ value). 2.9957 ÷ 5% = 59.9.
  assert.equal(AT.musSize({ value: 1e6, tolerable: 5e4, expected: 0, confidence: 0.95 }), 60);
  // One item 40% too high, interval $10,000, 95%: 29,957 + 4,000 + (4.7439 − 2.9957 − 1) × 4,000.
  const l = AT.musLimit([0.4], 10000, 0.95); near(l.basic, 29957.32, 0.01); near(l.projected, 4000, 0.001); near(l.upper, 29957.32 + (4.743865 - 2.995732) * 4000, 0.05);
  const r = run('sampling', sample('sampling')), plan = Object.fromEntries(r.tables.find((t) => t.id === 'plan').rows.map((x) => [x.step, x.value]));
  assert.equal(r.metrics.find((m) => m.label === 'Items to test').value, 44); assert.equal(plan['Dollars to select'], '53'); assert.equal(plan['Interval between selected dollars'], '$322,582.61'); assert.equal(plan['Random start'], '$265,554.25');
});

test('every dollar has the same chance of being picked', () => {
  const items = [10, 200, 30, 700, 60].map((amount, i) => ({ amount, i })), hits = [0, 0, 0, 0, 0], N = 4000;
  for (let seed = 0; seed < N; seed++) for (const p of AT.musSelect(items, 1000, seed).picks) hits[p.item.i] += p.hits;
  items.forEach(({ amount }, i) => near(hits[i] / N, amount / 1000, 0.03, `item of $${amount}`));
  const all = AT.musSelect([{ amount: 5000 }, { amount: -20 }, { amount: 0 }, { amount: 999.99 }], 1000, 1);
  assert.equal(all.full.length, 1); assert.equal(all.aside.length, 2);
});

test('discounting, leave and depreciation follow the formulas', () => {
  const e = { inputs: { flows: file('estimates', 'flows', [['Item', 'Years from valuation date', 'Cash flow', 'Present value in the model'], ['Capping', 2, 1000, 907.03], ['Capping', 3, 1000, 950]]) }, settings: { discount: 0.05, tolerance: 0 }, entries: {} };
  const [pv] = found(run('estimates', e), 'pv'); near(pv.amount, 950 - 1000 / 1.05 ** 3, 0.01, 'present value');
  const dep = { inputs: { register: file('assets', 'register', [['Asset ID', 'Asset class', 'Gross value', 'Remaining life at start of year (years)', 'Opening WDV', 'Depreciation', 'Closing WDV'], ['A1', 'Plant', 200000, 10, 100000, 10000, 90000], ['A2', 'Plant', 200000, 10, 100000, 12000, 88000]]) }, settings: {}, entries: {} };
  const x = found(run('assets', dep), 'dep'); assert.equal(x.length, 1); assert.match(x[0].ref, /^A2/); assert.equal(Math.abs(x[0].amount), 2000);
  const service = [['P1', '2011-07-01', 100, 40, 200, 100 * 40 * 1.15, 200 * 40 * 1.15 * (1.0415 / 1.04844) ** 4], ['P2', '2023-07-01', 0, 40, 50, 0, 50 * 40 * 1.15 * 0.4 * (1.0415 / 1.04844) ** (7 - AT.daysBetween('2023-07-01', '2026-06-30') / 365.25)]];
  const base = sample('pay'), leave = { ...base, inputs: { pay: base.inputs.pay, leave: file('pay', 'leave', [['Employee ID', 'Service start date', 'Annual leave hours', 'Hourly rate', 'Long service leave hours', 'Annual leave liability', 'Long service leave liability'], ...service]) } }, r = run('pay', leave);
  assert.equal(r.rules.annual.tested + r.rules.long.tested, 4); assert.equal(found(r, 'annual').length + found(r, 'long').length, 0);
  leave.inputs.leave.rows[2][6] += 900; assert.equal(found(run('pay', leave), 'long').length, 1);
});

test('settings refuse values a tool can’t use', () => {
  const pay = AT.getTool('pay'), rate = pay.settings.find((s) => s.id === 'discount'), chance = pay.settings.find((s) => s.id === 'chance'), seed = AT.getTool('sampling').settings.find((s) => s.id === 'seed');
  assert.equal(AT.settingProblem(rate, 0.05), ''); assert.match(AT.settingProblem(rate, -1), /^Enter a number from −50% to 100%/); assert.equal(AT.settingProblem(chance, '20%, 30%'), ''); assert.match(AT.settingProblem(chance, 'x'), /percentages/); assert.match(AT.settingProblem(seed, 1.5), /whole/); assert.match(AT.settingProblem(seed, 5e9), /4,294,967,295/);
  for (const v of [null, '', -1, 'x', undefined]) assert.equal(AT.settingsOf(pay, eng, { discount: v }).discount, 0.04844);
  assert.equal(AT.settingsOf(pay, eng, { balance: '' }).balance, '2026-06-30');
  assert.deepEqual(AT.settingRows(pay, eng, { super: 0.11 }).find((r) => r.id === 'super'), { id: 'super', name: 'Super rate', value: '11%', start: '12%', changed: true });
});

// ------------------------------------------------------- numbers and dates

test('numbers are read the way ledgers write them', () => {
  for (const [text, want] of [['1,234.50', 1234.5], ['(1,234.50)', -1234.5], ['1,234.50-', -1234.5], ['$ 1 234', 1234], ['-$5', -5], ['$(5)', -5], ['1,000 CR', -1000], ['1,000 DR', 1000], ['(5) CR', 5], ['−7', -7], ['12.5%', 0.125], ['(3%)', -0.03], ['-', 0], ['nil', 0], ['', null], ['  ', null], ['n/a', null], ['.5', 0.5], ['1.2e3', 1200], [0, 0], [-0.1, -0.1]]) assert.equal(AT.parseNumber(text), want, `“${text}”`);
  for (const text of ['abc', '1.2.3', '12a', '1,23', '30/06/2026', '#REF!', true]) assert.ok(Number.isNaN(AT.parseNumber(text)), `“${text}” isn’t a number`);
  assert.deepEqual([0.04844, 0.05, 0.0025, 1, -0.5, null].map(AT.fmt.rate), ['4.844%', '5%', '0.25%', '100%', '−50%', '—'], 'rates are written in full');
  assert.equal(AT.sum([0.1, 0.2, 0.3, -0.6]), 0); assert.equal(AT.cents(1.005), 101); assert.equal(AT.cents(-1.005), -101); assert.equal(AT.round(2.675), 2.68);
});

test('dates are read day first unless the file shows otherwise', () => {
  for (const [text, want] of [['30/06/2026', '2026-06-30'], ['1/7/26', '2026-07-01'], ['2026-06-30', '2026-06-30'], ['20260630', '2026-06-30'], ['30 June 2026', '2026-06-30'], ['30-Jun-26', '2026-06-30'], ['June 30, 2026', '2026-06-30'], ['Tue 30 Jun 2026', '2026-06-30'], [46203, '2026-06-30'], ['', null], ['-', null]]) assert.equal(AT.parseDate(text), want, `“${text}”`);
  for (const text of ['31/02/2026', '30/13/2026', 'soon', '29/2/2026']) assert.equal(AT.parseDate(text), false, `“${text}” isn’t a date`);
  assert.equal(AT.parseDate('06/30/2026', 'mdy'), '2026-06-30'); assert.equal(AT.parseDate('30/06/2026 5:07 pm', 'dmy', true), '2026-06-30T17:07');
  assert.equal(AT.dateOrder(['06/25/2026', '07/01/2026']).order, 'mdy'); assert.equal(AT.dateOrder(['25/06/2026', '07/01/2026']).order, 'dmy');
  assert.equal(AT.yearStart('2026-06-30'), '2025-07-01'); assert.equal(AT.yearStart('2024-02-29'), '2023-03-01'); assert.equal(AT.shiftYear('2025-02-28', -1), '2024-02-29'); assert.equal(AT.addMonths('2026-01-31', 1), '2026-02-28');
  assert.deepEqual([2024, 2025, 2026, 2027].map(AT.easter), ['2024-03-31', '2025-04-20', '2026-04-05', '2027-03-28']);
  const days = AT.vicHolidays(2026); for (const d of ['2026-01-01', '2026-01-26', '2026-03-09', '2026-04-03', '2026-04-06', '2026-04-25', '2026-06-08', '2026-11-03', '2026-12-25', '2026-12-28']) assert.ok(days.has(d), d);
});

test('a file’s rows are read without dropping any quietly', () => {
  const columns = [{ id: 'id', name: 'Asset ID', type: 'id', required: true }, { id: 'on', name: 'Date', type: 'date' }, { id: 'amount', name: 'Amount', type: 'money', required: true }], input = { id: 'x', name: 'List', total: 'amount', columns };
  const source = AT.loadRows(input, [['Asset report'], ['Run 1 July 2026'], [], ['Asset No.', 'Amount ($)', 'Date'], ['a1', '1,000.00', '30/06/2026'], [], ['A2', 'oops', '31/02/2026'], ['A3', '(250.00)', '1/7/2025'], ['Total', '750.00', '']]);
  assert.equal(source.headerRow, 3);
  const { records, problems, notes } = AT.readRecords({ ...input, columns: [{ ...columns[0], also: ['asset no'] }, ...columns.slice(1)] }, { ...source, map: { id: 0, amount: 1, on: 2 } });
  assert.deepEqual(records.map((r) => [r._line, r.id, r.amount, r.on]), [[5, 'A1', 1000, '2026-06-30'], [7, 'A2', null, null], [8, 'A3', -250, '2025-07-01']]);
  assert.deepEqual(problems.map((p) => [p.line, p.column, p.value]), [[7, 'Date', '31/02/2026'], [7, 'Amount', 'oops']].sort((a, b) => columns.findIndex((c) => c.name === a[1]) - columns.findIndex((c) => c.name === b[1])));
  assert.ok(notes.some((n) => /Line 9 is a total.*It matches/.test(n)), notes.join(' ')); assert.ok(notes.some((n) => /1 blank line skipped/.test(n)));
});

test('rates in a file can be percentages or decimals, and the app says how it read them', () => {
  const input = { id: 'x', name: 'List', columns: [{ id: 'id', name: 'Item', type: 'id', required: true }, { id: 'rate', name: 'Rate', type: 'pct' }] };
  const read = (values) => { const r = AT.readRecords(input, AT.loadRows(input, [['Item', 'Rate'], ...values.map((v, i) => [`A${i}`, v])])); return [r.records.map((x) => x.rate), r.notes.join(' ')]; };
  assert.deepEqual(read([5.5, 0.5, '7%'])[0], [0.055, 0.005, 0.07]); assert.match(read([5.5, 0.5])[1], /5\.5 means 5\.5%/);
  assert.deepEqual(read([0.055, 0.1, '7%'])[0], [0.055, 0.1, 0.07]); assert.match(read([0.055])[1], /0\.055 means 5\.5%/); assert.equal(read(['5.5%', '7%'])[1], '');
});

// ------------------------------------------------------------ file readers

const bytes = (text) => new TextEncoder().encode(text);

test('delimited text is read whatever the separator, quoting or encoding', async () => {
  assert.deepEqual(AT.parseCSV('\ufeffa,b,c\r\n1,"x ""y"", z",3\r\n"two\nlines",,\r\n4,5,').rows, [['a', 'b', 'c'], ['1', 'x "y", z', '3'], ['two\nlines', '', ''], ['4', '5', '']]);
  for (const d of [',', ';', '\t', '|']) assert.deepEqual(AT.parseCSV(`a${d}b\n1${d}2\n3${d}4\n`).rows, [['a', 'b'], ['1', '2'], ['3', '4']], `separator ${JSON.stringify(d)}`);
  assert.deepEqual(AT.parseCSV('sep=;\na;b\n1,5;2\n').rows, [['a', 'b'], ['1,5', '2']]);
  const read = async (b, name = 'x.csv') => (await (await AT.openTable(name, b)).read(0)).rows;
  const utf16 = (text, big) => { const out = new Uint8Array(2 + text.length * 2), v = new DataView(out.buffer); v.setUint16(0, 0xfeff, !big); [...text].forEach((c, i) => v.setUint16(2 + i * 2, c.charCodeAt(0), !big)); return out; };
  const want = [['Name', 'Amount'], ['Café “Zoë”', '5']], text = 'Name\tAmount\nCafé “Zoë”\t5\n';
  assert.deepEqual(await read(bytes(text)), want); assert.deepEqual(await read(utf16(text, false)), want); assert.deepEqual(await read(utf16(text, true)), want);
  assert.deepEqual(await read(Uint8Array.from([...'Name\tAmount\nCaf\xe9 \x93Zo\xeb\x94\t5\n'].map((c) => c.charCodeAt(0)))), want);
  assert.deepEqual(await read(bytes('{"items":[{"a":1,"b":"x"},{"b":"y","c":true}]}'), 'x.json'), [['a', 'b', 'c'], [1, 'x', ''], ['', 'y', 'Yes']]);
  await assert.rejects(read(bytes('[{"a":1},{'), 'x.json'), /damaged or cut short/); await assert.rejects(read(bytes('%PDF-1.7'), 'x.pdf'), /can’t read PDF/);
  assert.equal(AT.toCSV([['=1+1', '-5', '+61 3', '@x', 'a"b', -5]]), "'=1+1,-5,'+61 3,'@x,\"a\"\"b\",-5\r\n");
});

const XL = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const workbook = (sheet, { styles = '', book = '', strings = '' } = {}) => AT.zip([
  { name: 'xl/workbook.xml', data: `<workbook xmlns="${XL}" xmlns:r="r">${book}<sheets><sheet name="A &amp; B" sheetId="1" r:id="rId1"/><sheet name="Old" sheetId="2" state="hidden" r:id="rId2"/></sheets></workbook>` },
  { name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="/xl/worksheets/sheet2.xml"/></Relationships>' },
  { name: 'xl/worksheets/sheet1.xml', data: sheet }, { name: 'xl/worksheets/sheet2.xml', data: `<worksheet xmlns="${XL}"><sheetData/></worksheet>` }, ...(styles ? [{ name: 'xl/styles.xml', data: styles }] : []), ...(strings ? [{ name: 'xl/sharedStrings.xml', data: strings }] : []),
]);

test('Excel cells keep their type: dates, percentages, text and errors', async () => {
  const styles = `<styleSheet xmlns="${XL}"><numFmts><numFmt numFmtId="170" formatCode="[$-C09]dd\\-mmm\\-yy;@"/><numFmt numFmtId="171" formatCode="0.0%;[Red]\\-0.0%"/><numFmt numFmtId="172" formatCode="&quot;Paid &quot;0"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="170"/><xf numFmtId="9"/><xf numFmtId="171"/><xf numFmtId="172"/></cellXfs></styleSheet>`;
  const row = (n, cells, more = '') => `<row r="${n}"${more}>${cells}</row>`, sheet = `<worksheet xmlns="${XL}"><sheetData>${row(1, '<c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>In</t><t>line</t></is></c>')}${row(3, '<c r="A3" s="1"><v>46203</v></c><c r="B3" s="2"><v>46203</v></c><c r="C3" s="3"><v>1.5</v></c><c r="D3" s="4"><v>0.055</v></c><c r="E3" s="5"><v>7</v></c><c r="F3"><v>1234.5</v></c>', ' hidden="1"')}${row(4, '<c r="A4" t="e"><v>#REF!</v></c><c r="B4" t="b"><v>1</v></c><c r="C4"><f>1+1</f></c><c r="E4" t="str"><f>x</f><v>a &lt; b</v></c>')}${row(1048576, '<c r="A1048576" s="1"/>')}</sheetData></worksheet>`;
  const book = await AT.openWorkbook(await workbook(sheet, { styles, strings: `<sst xmlns="${XL}"><si><r><t>Rich </t></r><r><t>text</t></r></si></sst>` })), { rows, notes } = await book.readSheet(0);
  assert.deepEqual(book.sheets.map((s) => [s.name, s.hidden]), [['A & B', false], ['Old', true]]);
  assert.deepEqual(rows, [['Rich text', 'Inline', '', '', '', ''], ['', '', '', '', '', ''], ['2026-06-30', '2026-06-30', '150%', '5.5%', 7, 1234.5], ['#REF!', 'TRUE', '', '', 'a < b', '']]);
  assert.equal(AT.parseNumber(rows[2][2]), 1.5); assert.equal(notes.length, 3);
  const old = await AT.openWorkbook(await workbook(`<worksheet xmlns="${XL}"><sheetData><row><c s="1"><v>44741</v></c></row></sheetData></worksheet>`, { styles, book: '<workbookPr date1904="1"/>' })); assert.equal((await old.readSheet(0)).rows[0][0], '2026-06-30');
  const other = `<x:worksheet xmlns:x="${XL}"><x:sheetData><x:row r="1"><x:c r="A1"><x:v>5</x:v></x:c></x:row></x:sheetData></x:worksheet>`; assert.deepEqual((await (await AT.openWorkbook(await workbook(other))).readSheet(0)).rows, [[5]]);
});

test('a damaged or hostile file gives a message, not a freeze', async () => {
  const bad = async (cell) => (await AT.openWorkbook(await workbook(`<worksheet xmlns="${XL}"><sheetData>${cell}</sheetData></worksheet>`))).readSheet(0);
  await assert.rejects(bad('<row r="999999999999"><c r="A1"><v>1</v></c></row>'), /damaged/); await assert.rejects(bad('<row r="1"><c r="ZZZZZZZ1"><v>1</v></c></row>'), /damaged/);
  const good = await workbook(`<worksheet xmlns="${XL}"><sheetData>${'<row><c><v>1</v></c></row>'.repeat(5000)}</sheetData></worksheet>`), was = AT.MAX_PART;
  AT.MAX_PART = 20000; try { await assert.rejects((await AT.openWorkbook(good)).readSheet(0), /too large/); } finally { AT.MAX_PART = was; }
  const R = new AT.Random(7);
  for (let n = 0; n < 150; n++) {
    const b = good.slice(0, n % 3 ? good.length : 30 + R.int(good.length)); for (let k = 0; k < 5; k++) b[R.int(b.length)] = R.int(256);
    try { await (await AT.openWorkbook(b)).readSheet(0); } catch (e) { assert.equal(e.constructor, Error, `${e.name}: ${e.message}`); }
  }
  await assert.rejects(AT.openTable('x.xls', Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0])), /older Office file/); await assert.rejects(AT.openTable('x.xlsx', bytes('PK nothing')), /isn’t an Excel or Word file/);
});

const wordFile = (body) => AT.zip([{ name: 'word/document.xml', data: `<w:document xmlns:w="w"><w:body>${body}</w:body></w:document>` }]);
const wp = (text, style = '') => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`, tc = (text, span = 0) => `<w:tc>${span ? `<w:tcPr><w:gridSpan w:val="${span}"/></w:tcPr>` : ''}${wp(text)}</w:tc>`;

test('Word documents keep headings, tables and accepted changes', async () => {
  const doc = await AT.openDocument('draft.docx', await wordFile(wp('Note 3.1 Rates &amp; charges', 'Heading2') + `<w:tbl><w:tr>${tc('')}${tc('2026', 2)}</w:tr><w:tr>${tc('Rates')}${tc('1,000')}${tc('900')}</w:tr></w:tbl>`
    + '<w:p><w:r><w:t>Was </w:t></w:r><w:del><w:r><w:delText>old</w:delText></w:r></w:del><w:ins><w:r><w:t>new</w:t></w:r></w:ins><w:r><w:instrText>PAGE</w:instrText></w:r><w:r><w:tab/><w:t>end</w:t></w:r></w:p>'
    + `<w:p><w:r><w:t>Before </w:t></w:r><w:txbxContent>${wp('In the box')}</w:txbxContent><w:r><w:t>and after</w:t></w:r></w:p><w:p/>`));
  assert.deepEqual(doc.blocks, [{ type: 'p', text: 'Note 3.1 Rates & charges', heading: true }, { type: 'table', rows: [['', '2026', ''], ['Rates', '1,000', '900']] }, { type: 'p', text: 'Was new\tend' }, { type: 'p', text: 'In the box' }, { type: 'p', text: 'Before and after' }]);
  assert.match(doc.notes[0], /tracked changes/);
  await assert.rejects(AT.openTable('draft.docx', await wordFile(wp('x'))), /This is a Word document/);
});

test('a draft report gives the same findings from Word, Excel and pasted text', async () => {
  const tool = AT.getTool('draft'), s = AT.loadSample(tool), doc = s.inputs.draft.document, esc = (t) => String(t ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const refs = (document) => run('draft', { ...s, inputs: { ...s.inputs, draft: { ...s.inputs.draft, document } } }).exceptions.map((x) => x.key).sort(), want = refs(doc);
  assert.equal(want.length, 13);
  const word = await AT.openDocument('draft.docx', await wordFile(doc.blocks.map((b) => (b.type === 'table' ? `<w:tbl>${b.rows.map((r) => `<w:tr>${r.map((c) => tc(esc(c))).join('')}</w:tr>`).join('')}</w:tbl>` : wp(esc(b.text), b.heading ? 'Heading1' : ''))).join('')));
  assert.deepEqual(refs(word), want);
  assert.deepEqual(refs(AT.readTextDocument(AT.documentToText(doc))), want);
  const sheets = [{ name: 'Report', rows: doc.blocks.flatMap((b) => [...(b.type === 'table' ? b.rows : [[b.text]]), []]) }], excel = await AT.openDocument('draft.xlsx', await AT.writeWorkbook(sheets));
  assert.deepEqual(refs(excel), want, 'one sheet that holds the whole report');
});

// ------------------------------------------- the workpaper and engagements

/** A tool state with a result, as the page keeps it. */
const worked = (id) => { const s = sample(id); return { ...AT.newToolState(), inputs: s.inputs, settings: s.settings, entries: s.entries, result: run(id, s), ranAt: '2026-09-11T10:05', ranBy: 'Sam', ranWith: AT.VERSION }; };

test('a workpaper can’t be signed until it is finished', () => {
  const tool = AT.getTool('leases'), st = worked('leases'), left = () => AT.signBlocks(tool, st);
  assert.match(left().join(' '), /Clear 8 exceptions\..*Write the conclusion\./);
  for (const x of st.result.exceptions) AT.respond(st, x, { status: 'explained', note: '' });
  assert.match(left().join(' '), /Add a note to 8 explained exceptions/);
  for (const x of st.result.exceptions) AT.respond(st, x, { status: 'error' });
  st.conclusion = 'Done.'; const ledger = left(); assert.ok(ledger.length <= 1, ledger.join(' '));
  st.inputs.leases.ledgerNote = 'No ledger total: one account per lease.'; assert.deepEqual(left(), []);
  st.stale = true; assert.match(left()[0], /Run the checks again/);
});

test('a response stops counting when a later run finds something different', () => {
  const st = worked('leases'), x = st.result.exceptions[0];
  AT.respond(st, x, { status: 'explained', note: 'Agreed to the lease.' }); assert.equal(AT.responseOf(st, x).status, 'explained');
  const changed = { ...x, amount: x.amount + 100, detail: `${x.detail} More.` }, now = AT.responseOf(st, changed);
  assert.deepEqual([now.status, now.was, now.note], ['open', 'explained', 'Agreed to the lease.']);
});

test('the ledger agreement and summary of errors add up', () => {
  const input = AT.getTool('assets').inputs[0], agree = (total, ledger) => { const a = AT.agreeToLedger(input, { ledger }, total); return [a.state, a.diff]; };
  assert.deepEqual([agree(100, 100.4), agree(100, 150), agree(100, -100), agree(100, undefined)], [['agrees', -0.4], ['differs', -50], ['agrees', 0], ['none', null]]);
  const errors = [{ amount: 500000, area: 'Assets' }, { amount: -300000, area: 'Assets' }, { amount: 80000, area: 'Income' }, { amount: 10000, area: '' }, { amount: 9e6, area: 'Assets', corrected: true }], t = AT.errorTotals(errors, eng);
  assert.deepEqual([t.gross, t.net, t.open, t.corrected, t.trivial], [890000, 290000, 4, 1, 1]); assert.deepEqual([t.areas[0].area, t.areas[0].gross, t.areas[0].net], ['Assets', 800000, 200000]); near(t.areas[0].share, 800000 / 1500000, 1e-9);
  assert.deepEqual([1500000, 1125000, 75000, 74999.99, null].map((a) => AT.sizeOf(a, eng)), ['material', 'performance', 'above', 'trivial', 'none']);
});

test('every tool’s workpaper exports in full and opens again', async () => {
  for (const tool of AT.tools) {
    const st = worked(tool.id), sheets = AT.workpaperSheets(tool, st, eng), book = await AT.openWorkbook(await AT.writeWorkbook(sheets, { title: tool.name })), all = {};
    for (const [i, s] of book.sheets.entries()) all[s.name] = (await book.readSheet(i)).rows;
    const paper = all.Workpaper.map((r) => r.map(String).join(' | ')).join('\n');
    for (const part of ['Objective', 'Files used', 'Settings used', 'Tests', 'Key figures', 'What the app can’t judge', 'Checklist', 'Conclusion', 'Prepared by', 'Reviewed by', AT.SAMPLE_WARNING, ...Object.values(tool.rules).map((r) => r.name)]) assert.ok(paper.includes(part), `${tool.id} workpaper has “${part}”`);
    assert.equal(all.Exceptions.length - 1, st.result.exceptions.length, `${tool.id} exceptions`);
    assert.equal(AT.sum(all.Exceptions.slice(1), (r) => r[4]), AT.sum(st.result.exceptions, (x) => x.amount), `${tool.id} exception amounts`);
    for (const t of st.result.tables.filter((x) => x.rows.length)) assert.equal(all[(t.sheet ?? t.title).slice(0, 31)]?.length, t.rows.length + 1 + (t.total ? 1 : 0), `${tool.id} table ${t.title}`);
  }
});

const engagement = () => ({ sample: true, eng, errors: [{ id: 'm1', text: 'Late invoice', amount: 1200, type: 'factual', area: 'Expenses', corrected: false, note: '' }], tools: Object.fromEntries(AT.tools.map((t) => [t.id, worked(t.id)])) });

test('an engagement comes back from its file unchanged', () => {
  const app = engagement(), st = app.tools.leases; AT.respond(st, st.result.exceptions[0], { status: 'error', note: 'Agreed.', corrected: true }); st.conclusion = 'Fair.'; st.prepared = { name: 'Sam', on: '2026-09-12T09:00' };
  const back = AT.readEngagement(AT.packEngagement(app));
  assert.deepEqual(back.eng, eng); assert.deepEqual(back.errors, app.errors);
  // Table rows can hold working values that no column shows. Those aren't kept.
  const shown = (r) => { const c = clone(r); for (const t of c.tables) { const ids = new Set([...t.columns, ...(t.entry ?? [])].map((x) => x.id)), keep = (row) => Object.fromEntries([...ids].map((id) => [id, row[id] ?? null]).concat(row._key ? [['_key', row._key]] : [])); t.rows = t.rows.map(keep); if (t.total) t.total = keep(t.total); } return c; };
  for (const tool of AT.tools) {
    const a = app.tools[tool.id], b = back.tools[tool.id];
    assert.deepEqual(shown(b.result), shown(a.result), `${tool.id} result`); assert.deepEqual(b.settings, a.settings, `${tool.id} settings`); assert.deepEqual(AT.progressOf(tool, b), AT.progressOf(tool, a), `${tool.id} progress`);
    // With the rows in the file, a rerun gives the same answer.
    const again = AT.run(tool, { inputs: b.inputs, settings: b.settings, entries: b.entries }, back.eng); assert.deepEqual(shown(again.result), shown(a.result), `${tool.id} rerun`);
  }
  assert.deepEqual(AT.responseOf(back.tools.leases, st.result.exceptions[0]).status, 'error'); assert.deepEqual(back.tools.leases.prepared, st.prepared);
});

test('an engagement file from elsewhere is rebuilt from known parts only', () => {
  assert.throws(() => AT.readEngagement('hello'), /isn’t an engagement file/); assert.throws(() => AT.readEngagement('{"kind":"other"}'), /isn’t an engagement file/);
  assert.throws(() => AT.readEngagement(JSON.stringify({ kind: 'financial-audit-toolkit', format: 99 })), /newer version/);
  const f = JSON.parse(AT.packEngagement(engagement())), x = f.tools.hansard.result.exceptions[0];
  f.tools.nothing = {}; f.tools.leases.evil = '<img>'; f.tools.leases.settings.rate = 'x'; f.tools.leases.settings.nonsense = 1; x.link = 'javascript:alert(1)'; x.size = 'huge'; x.amount = 'lots'; f.eng.balance = '2026-99-99'; f.eng.agency = { a: 1 };
  f.tools.leases.reviewed = { name: 'X', on: '2026-09-12' }; f.tools.leases.prepared = null; f.tools.leases.responses = { __proto__: { status: 'error' }, k: { status: 'fine', amount: '5' } };
  const back = AT.readEngagement(JSON.stringify(f)), y = back.tools.hansard.result.exceptions[0];
  assert.equal(back.tools.nothing, undefined); assert.equal(back.tools.leases.evil, undefined); assert.equal(back.tools.leases.settings.nonsense, undefined); assert.equal(y.link, undefined); assert.equal(y.size, 'none'); assert.equal(y.amount, null); assert.equal(back.eng.agency, ''); assert.match(back.eng.balance, /^\d{4}-06-30$/);
  assert.equal(back.tools.leases.reviewed, null, 'a review needs a preparer'); assert.deepEqual([back.tools.leases.responses.k.status, back.tools.leases.responses.k.amount], ['open', null]);
  // Damage anywhere is dropped or refused, and never crashes the app.
  const R = new AT.Random(11), text = AT.packEngagement({ ...engagement(), tools: { leases: worked('leases'), sampling: worked('sampling') } }), odd = [null, [], {}, 'x', -1, true, [[1]], { a: { b: 1 } }];
  for (let n = 0; n < 200; n++) {
    const g = JSON.parse(text);
    for (let k = 0; k < 4; k++) { let at = g; for (let d = 0; d < 1 + R.int(7); d++) { const keys = Object.keys(at); if (!keys.length) break; const key = R.pick(keys); if (at[key] && typeof at[key] === 'object' && R.int(4)) at = at[key]; else { at[key] = R.pick(odd); break; } } }
    let b; try { b = AT.readEngagement(JSON.stringify(g)); } catch (e) { assert.equal(e.constructor, Error, e.stack); continue; }
    for (const [id, st] of Object.entries(b.tools)) { AT.progressOf(AT.getTool(id), st); AT.signBlocks(AT.getTool(id), st); AT.workpaperSheets(AT.getTool(id), st, b.eng); } AT.summarySheets(b);
  }
});

test('the file service gives the page counts and first rows, and runs the tools', async () => {
  const s = AT.service(), base = AT.loadSample(AT.getTool('payments')), inputs = {};
  for (const [id, i] of Object.entries(base.inputs)) inputs[id] = await s.open({ tool: 'payments', input: id, name: `${id}.csv`, bytes: bytes(AT.toCSV(i.rows)) });
  assert.equal(inputs.payments.count, base.inputs.payments.rows.length); assert.equal(inputs.payments.top.length, 30); assert.match(inputs.payments.sha256, /^[0-9a-f]{64}$/); assert.equal(inputs.payments.rows, undefined);
  const { result } = await s.run({ tool: 'payments', inputs, settings: base.settings, entries: base.entries, eng }); assert.equal(result.exceptions.length, 10);
  const at = result.exceptions.find((x) => x.at)?.at, line = await s.line({ handle: inputs[at[0]].handle, line: at[1], headerRow: inputs[at[0]].headerRow }); assert.equal(line.header.length, line.cells.length);
  await s.close({ handle: inputs.payments.handle }); await assert.rejects(s.take({ handle: inputs.payments.handle }), /isn’t loaded any more/); await assert.rejects(s.open({ tool: 'payments', input: 'payments', name: 'x.csv', bytes: new Uint8Array(0) }), /empty/);
});

test('fingerprints are standard SHA-256, with or without the browser’s help', async () => {
  const { createHash } = require('crypto');
  for (const n of [0, 1, 55, 56, 64, 119, 1000]) { const b = Uint8Array.from({ length: n }, (_, i) => i * 7 & 255), want = createHash('sha256').update(b).digest('hex'); assert.equal(AT.sha256Plain(b), want); assert.equal(await AT.sha256(b), want); }
});

// ------------------------------------------------------------------ runner

(async () => {
  const want = process.argv[2]?.toLowerCase(), list = tests.filter((t) => !want || t.name.toLowerCase().includes(want));
  let failed = 0;
  for (const t of list) {
    const from = performance.now();
    try { await t.run(); console.log(`ok    ${t.name} (${Math.round(performance.now() - from)} ms)`); } catch (e) { failed++; console.log(`FAIL  ${t.name}\n      ${(e.stack ?? String(e)).split('\n').slice(0, 14).join('\n      ')}`); }
  }
  console.log(failed ? `${failed} of ${list.length} tests failed` : `all ${list.length} tests passed`);
  process.exitCode = failed ? 1 : 0;
})();
