// Tool 16. Monetary unit sampling, with an optional test of lawfulness on the
// same items. The sample size, selection and limits follow the same method as
// VAGO's Audit Sampling Studio. test/check_sampling.py compares them with SciPy.

/**
 * The smallest sample that keeps the upper limit at or below tolerable
 * misstatement when the expected misstatement turns up: the smallest n with
 * gammaP(1 + n × expected share, n × tolerable share) at or above confidence.
 */
AT.musSize = ({ value, tolerable, expected, confidence }) => {
  const share = tolerable / value, likely = expected / value, enough = (n) => AT.gammaP(1 + n * likely, n * share * (1 + 1e-12)) >= confidence;
  let hi = 1;
  while (!enough(hi)) { hi *= 2; if (hi > 1e7) return null; }
  let lo = Math.floor(hi / 2);
  while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (enough(mid)) hi = mid; else lo = mid; }
  return hi;
};

/**
 * Select every interval-th dollar after a random start, in the order of the
 * file. Items at or above the interval are always tested. Credits and nil
 * items can't be selected, so they come back separately.
 */
AT.musSelect = (items, interval, seed) => {
  const step = interval * 100, full = [], rest = [], aside = [];
  let running = 0;
  for (const it of items) { if (!(it.amount > 0)) aside.push(it); else if (it.amount >= interval) full.push(it); else { running += AT.cents(it.amount); rest.push([it, running]); } }
  const start = 1 + new AT.Random(seed).int(Math.max(1, Math.floor(step))), picks = new Map();
  let i = 0, units = 0;
  for (let at = start; at <= running + 1e-9 && rest.length; at += step) { while (i < rest.length && rest[i][1] < at - 1e-9) i++; if (i >= rest.length) break; const p = picks.get(rest[i][0]); if (p) p.hits++; else picks.set(rest[i][0], { item: rest[i][0], hits: 1, unit: at / 100 }); units++; }
  return { full, picks: [...picks.values()], aside, start: start / 100, units, restValue: running / 100, restCount: rest.length };
};

/** The upper limit on misstatement in the sampled part (the Stringer bound), with its three pieces. */
AT.musLimit = (taints, interval, confidence) => {
  const factor = (k) => AT.qgamma(confidence, k + 1), sorted = [...taints].sort((a, b) => b - a), basic = factor(0) * interval;
  let last = factor(0), upper = basic;
  sorted.forEach((t, i) => { const next = factor(i + 1); upper += (next - last) * t * interval; last = next; });
  const projected = sorted.reduce((a, t) => a + t, 0) * interval;
  return { basic, projected, allowance: upper - basic - projected, upper };
};

AT.tool({
  id: 'sampling', rank: 16, name: 'Monetary unit sampling', short: 'Sampling',
  purpose: 'Sizes and picks a sample where larger amounts are more likely to be chosen, then works out the most the balance could be wrong by.',
  evidence: { text: 'The method follows VAGO’s Audit Sampling Studio, so both give the same sample size, items and upper limit.', source: 'Audit Sampling Studio', url: 'https://claude.ai/artifact/JMq8rfTR9Uor2jzEEApVwf' },
  standards: ['ASA 530', 'ASA 450', 'ASA 250'],
  objective: 'Obtain evidence about a whole balance by testing a sample, and conclude on the misstatement it could hold.',
  inputs: [
    { id: 'items', name: 'Population', required: true, total: 'amount', ledgerName: 'Balance in the ledger', help: 'Every item in the balance, one line each. The order of the file affects which items are picked.', columns: [
      { id: 'item', name: 'Item', type: 'id', required: true, also: ['item id', 'transaction number', 'transaction id', 'document number', 'payment number', 'invoice number', 'reference', 'id'] },
      { id: 'text', name: 'Description', type: 'text', also: ['details', 'supplier name', 'supplier', 'narration', 'payee'] },
      { id: 'date', name: 'Date', type: 'date', also: ['posting date', 'invoice date', 'payment date', 'transaction date'] },
      { id: 'amount', name: 'Amount', type: 'money', required: true, also: ['balance', 'value', 'net amount', 'book value'] }] },
    { id: 'results', name: 'Test results', help: 'Optional. Download the sample from the results page, fill it in, then load it here. You can also type results straight into the page.', columns: [
      { id: 'item', name: 'Item', type: 'id', required: true, also: ['item id', 'reference'] },
      { id: 'correct', name: 'Correct amount', type: 'money', required: true, blankOk: true, also: ['audited amount', 'audited value', 'correct amount ($)'] },
      { id: 'lawful', name: 'Lawful', type: 'yes', also: ['compliant', 'lawful?'] },
      { id: 'note', name: 'Note', type: 'text', also: ['comment', 'comments', 'evidence seen'] }] },
  ],
  settings: [
    { id: 'confidence', name: 'Confidence', type: 'pct', value: 0.95, help: 'Lower it when other tests also support the balance.' },
    { id: 'tolerable', name: 'Tolerable misstatement', type: 'money', value: (e) => e.performance },
    { id: 'expected', name: 'Expected misstatement', type: 'money', value: (e) => e.trivial, help: 'Use last year’s results. It starts at your clearly trivial amount. Zero gives the smallest sample, but one error may then fail it.' },
    { id: 'seed', name: 'Seed for the random start', type: 'seed', value: null, help: 'The same seed and file always give the same sample, so a reviewer can repeat it.' },
    { id: 'lawful', name: 'Also record whether each item was lawful', type: 'yes', value: true, help: 'Tests compliance on the same items.' },
  ],
  rules: {
    error: { name: 'Amount is wrong', how: 'The correct amount you enter is compared with the recorded amount.', next: 'Find out why it happened and whether other items share the cause.' },
    project: { name: 'Misstatement projected to untested items', how: 'Each error in a sampled item is spread over the part of the balance that item stands for.', next: 'Add it to the summary of errors as a projected misstatement (ASA 450).' },
    limit: { name: 'Upper limit is above tolerable misstatement', how: 'The projected misstatement plus an allowance for sampling risk is compared with tolerable misstatement.', next: 'Ask management to investigate and correct the balance, extend the sample or use other tests.' },
    lawful: { name: 'Not lawful', how: 'Items you marked as not lawful.', next: 'Consider ASA 250, and whether the matter should be reported to parliament.' },
  },
  limits: ['It gives good evidence about overstatement. It gives little about items that are too low or missing.', 'Credits and nil items can’t be picked. Test them another way.', 'It assumes the file is the whole balance, so agree the total to the ledger first.'],
  checklist: ['The population is complete and agrees to the ledger.', 'The unit tested, and what counts as an error, were decided before testing.', 'No selected item was replaced with another one.', 'Credits and nil items were tested another way, or are too small to matter.'],

  run({ data, set, entries, has }, out) {
    const m = (v) => AT.fmt.money(v), m2 = (v) => AT.fmt.money(v, 2), pct = AT.fmt.pct(set.confidence, set.confidence * 100 % 1 ? 1 : 0);
    if (!(set.tolerable > 0)) return { error: 'Set tolerable misstatement first. It starts at the engagement’s performance materiality.' };
    if (!(set.confidence >= 0.5 && set.confidence < 1)) return { error: 'Set confidence between 50% and 99.9%.' };
    if (!(set.expected >= 0 && set.expected < set.tolerable)) return { error: 'Expected misstatement must be zero or more, and less than tolerable misstatement.' };
    if (set.seed == null) return { error: 'Choose a seed for the random start.' };
    const seen = new Map(), items = data.items.map((r) => { const n = (seen.get(r.item) ?? 0) + 1; seen.set(r.item, n); return { ...r, key: n > 1 ? `${r.item}|${n}` : r.item }; });
    const value = AT.sum(items, (r) => (r.amount > 0 ? r.amount : 0));
    if (!(value > 0)) return { error: 'The population has no positive amounts to sample.' };
    const n = AT.musSize({ value, tolerable: set.tolerable, expected: set.expected, confidence: set.confidence });
    if (!n) return { error: 'These settings need more than ten million items. Raise tolerable misstatement or lower expected misstatement.' };
    const interval = value / n, s = AT.musSelect(items, interval, set.seed);

    const file = new Map((data.results ?? []).map((r) => [r.item, r])), answer = (key) => { const typed = entries[key] ?? {}, loaded = file.get(key) ?? {}; return { correct: typed.correct ?? loaded.correct ?? null, lawful: typed.lawful ?? (loaded.lawful === true ? 'yes' : loaded.lawful === false ? 'no' : null), note: typed.note ?? loaded.note ?? '' }; };
    const rows = [...s.full.map((item) => ({ item, hits: 1, full: true })), ...s.picks].map((p) => { const a = answer(p.item.key), diff = a.correct == null ? null : AT.round(p.item.amount - a.correct); return { ...p, ...a, diff, share: diff == null ? null : diff / p.item.amount }; });
    const done = rows.filter((r) => r.diff != null), left = rows.length - done.length, over = [], under = [];
    let overFull = 0, underFull = 0, found = 0;
    for (const r of done) {
      if (r.diff === 0) continue;
      out.flag('error', r.item.key.replace('|', ' #'), `Recorded ${m2(r.item.amount)}. Correct amount ${m2(r.correct)}, so it is ${pctOf(r.share)} too ${r.diff > 0 ? 'high' : 'low'}.${r.note ? ` ${AT.quote(r.note)}` : ''}`, r.diff, { at: ['items', r.item._line] });
      if (r.full) { if (r.diff > 0) overFull += r.diff; else underFull -= r.diff; } else { found += r.diff; for (let h = 0; h < r.hits; h++) (r.diff > 0 ? over : under).push(Math.abs(r.share)); }
    }
    if (done.length) out.ran('error', done.length); else out.skip('error', 'Enter the correct amount for each item in the sample');
    const none = { basic: 0, projected: 0, allowance: 0, upper: 0 }, up = s.restCount ? AT.musLimit(over, interval, set.confidence) : none, down = s.restCount ? AT.musLimit(under, interval, set.confidence) : none, upper = up.upper + overFull, lower = down.upper + underFull, projected = up.projected - down.projected;
    if (left) for (const r of ['project', 'limit']) out.skip(r, done.length ? `${AT.plural(left, 'item')} still to test` : 'Enter the correct amount for each item in the sample');
    else {
      out.ran('project', s.picks.length); out.ran('limit', rows.length);
      if (over.length || under.length) out.flag('project', 'Untested items', `The errors in sampled items project to ${m(projected)} across the ${m(s.restValue)} they stand for. ${m(found)} of that was found in the items themselves.`, projected - found, { kind: 'projected' });
      for (const [name, limit] of [['Overstatement', upper], ['Understatement', lower]]) if (AT.round(limit) > AT.round(set.tolerable)) out.flag('limit', name, `At ${pct} confidence, ${name.toLowerCase()} could be as much as ${m(limit)}. Tolerable misstatement is ${m(set.tolerable)}.`, null);
    }
    const judged = rows.filter((r) => r.lawful === 'yes' || r.lawful === 'no'), bad = rows.filter((r) => r.lawful === 'no');
    if (set.lawful) { if (judged.length) out.ran('lawful', judged.length); else out.skip('lawful', 'Answer the question for each item in the sample'); for (const r of bad) out.flag('lawful', r.item.key.replace('|', ' #'), `${m2(r.item.amount)}${r.item.text ? `, ${AT.quote(r.item.text)}` : ''}.${r.note ? ` ${AT.quote(r.note)}` : ''}`, r.item.amount, { at: ['items', r.item._line], kind: 'compliance' }); } else out.skip('lawful', 'Turned off in the settings');

    out.metric('Population', value, 'money', `${AT.plural(s.full.length + s.restCount, 'item')} above zero`);
    out.metric('Items to test', rows.length, 'count', s.full.length ? `${AT.fmt.count(s.full.length)} tested because of their size` : `${AT.fmt.count(n)} dollars selected`);
    out.metric('Still to test', left);
    out.metric('Upper limit on overstatement', left ? null : upper, 'money', left ? 'Finish testing first' : `Tolerable is ${m(set.tolerable)}`);
    if (s.aside.length) out.note(`${AT.plural(s.aside.length, 'item')} worth ${m(AT.sum(s.aside, (r) => r.amount))} in total ${s.aside.length === 1 ? 'is a credit or nil, so it' : 'are credits or nil, so they'} can’t be picked. Test ${s.aside.length === 1 ? 'it' : 'them'} another way.`);
    const lost = [...file.keys()].filter((k) => !rows.some((r) => r.item.key === k));
    if (lost.length) out.note(`${AT.plural(lost.length, 'line')} in the test results ${lost.length === 1 ? 'isn’t' : 'aren’t'} in this sample: ${lost.slice(0, 5).join(', ')}${lost.length > 5 ? ' and others' : ''}.`);
    out.table('sample', 'Items to test', [{ id: 'item', name: 'Item' }, { id: 'text', name: 'Description', under: 'item' }, ...(has('items', 'date') ? [{ id: 'date', name: 'Date', type: 'date' }] : []), { id: 'amount', name: 'Recorded ($)', type: 'money', dp: 2 }, { id: 'why', name: 'Why it was picked', under: 'amount' }, { id: 'diff', name: 'Difference ($)', type: 'money', dp: 2 }],
      rows.map((r) => ({ _key: r.item.key, item: r.item.item, text: r.item.text, date: r.item.date, amount: r.item.amount, why: r.full ? 'Larger than the interval' : `Holds dollar ${AT.fmt.count(r.unit)}${r.hits > 1 ? ` and ${r.hits - 1} more` : ''}`, diff: r.diff, correct: r.correct, lawful: r.lawful, note: r.note })),
      { entry: [{ id: 'correct', name: 'Correct amount', type: 'money' }, ...(set.lawful ? [{ id: 'lawful', name: 'Lawful', type: 'choice', options: [['yes', 'Yes'], ['no', 'No']] }] : []), { id: 'note', name: 'Note', type: 'text' }] });
    out.table('limits', 'How the upper limit is worked out', [{ id: 'step', name: 'Step' }, { id: 'over', name: 'Too high ($)', type: 'money' }, { id: 'under', name: 'Too low ($)', type: 'money' }], left ? [] : [
      ['Allowance if no errors were found', up.basic, down.basic], ['Projected from errors in sampled items', up.projected, down.projected], ['Extra allowance for those errors', up.allowance, down.allowance],
      ['Errors in items tested because of their size', overFull, underFull], ['Upper limit', upper, lower], ['Tolerable misstatement', set.tolerable, set.tolerable]].map(([step, a, b]) => ({ step, over: AT.round(a), under: AT.round(b) })), { sheet: 'Upper limit', empty: 'Finish testing to see the upper limit.' });
    const wrong = bad.filter((r) => !r.full).flatMap((r) => Array(r.hits).fill(1));
    out.table('plan', 'How the sample was chosen', [{ id: 'step', name: 'Step' }, { id: 'value', name: 'Value' }], [
      { step: 'Dollars to select', value: AT.fmt.count(n) }, { step: 'Interval between selected dollars', value: m2(interval) }, { step: 'Random start', value: m2(s.start) }, { step: 'Seed', value: String(set.seed) }, { step: 'Confidence', value: pct },
      ...(set.lawful && !left && judged.length === rows.length ? [{ step: `Most that could be unlawful, at ${pct} confidence`, value: m((s.restCount ? AT.musLimit(wrong, interval, set.confidence).upper : 0) + AT.sum(bad.filter((r) => r.full), (r) => r.item.amount)) }] : [])]);
    function pctOf(v) { return AT.fmt.pct(Math.abs(v)); }
  },

  sample() {
    const r = new AT.Random(1616), e = AT.sampleEngagement(), names = ['Sample Civil Pty Ltd', 'Example Paving Pty Ltd', 'Demo Office Supplies', 'Trial Consulting Group', 'Specimen Security Services', 'Mock Cleaning Pty Ltd', 'Test Fleet Services', 'Placeholder Electrical'], kinds = ['road materials', 'line marking', 'stationery', 'planning advice', 'patrols', 'depot cleaning', 'vehicle repairs', 'lighting repairs'], rows = [];
    for (let i = 1; i <= 460; i++) { const s = r.int(8), size = r.int(100); rows.push([`INV${40000 + i}`, `${names[s]}, ${kinds[s]}`, AT.addDays('2025-07-01', Math.floor(i * 364 / 460)), r.between(size < 2 ? 34000000 : size < 25 ? 3200000 : 41000, size < 2 ? 88000000 : size < 25 ? 9900000 : 2800000) / 100]); }
    for (const i of [71, 212, 388]) rows[i][3] = -AT.round(rows[i][3] / 8);
    const seed = 20260630, items = rows.map((x) => ({ item: x[0], amount: x[3] })), value = AT.sum(items, (x) => Math.max(0, x.amount)), interval = value / AT.musSize({ value, tolerable: e.performance, expected: e.trivial, confidence: 0.95 }), s = AT.musSelect(items, interval, seed), entries = {};
    for (const it of [...s.full, ...s.picks.map((p) => p.item)]) entries[it.item] = { correct: it.amount, lawful: 'yes' };
    const small = s.picks.map((p) => p.item).filter((it) => it.amount > 9000 && it.amount < 60000), a = small[3], b = small[9], c = s.full[1], d = small[14];
    entries[a.item] = { correct: AT.round(a.amount * 0.92), lawful: 'yes', note: 'Charged at the old schedule of rates' }; entries[b.item] = { correct: AT.round(b.amount / 1.1), lawful: 'yes', note: 'GST left in the expense' };
    entries[c.item] = { correct: AT.round(c.amount - 38400), lawful: 'yes', note: 'Retention paid early and expensed' }; entries[d.item] = { correct: d.amount, lawful: 'no', note: 'No tender, although the contract needed one' };
    return {
      settings: { seed }, entries,
      inputs: { items: { name: 'materials-and-services-2025-26.csv (made up)', ledger: AT.sum(rows, (x) => x[3]), ledgerSource: 'Trial balance, accounts 6100 to 6190', rows: [['Item', 'Description', 'Date', 'Amount'], ...rows] } },
      planted: { error: [a.item, b.item, c.item], project: ['Untested items'], lawful: [d.item] },
    };
  },
});
