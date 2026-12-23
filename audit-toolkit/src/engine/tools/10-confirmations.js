// Tool 10. Shared confirmations.

AT.tool({
  id: 'confirmations', rank: 10, name: 'Shared confirmations', short: 'Confirmations',
  purpose: 'Matches one file from a bank or grant-making department against many agencies’ ledgers at once, so each team doesn’t confirm separately.',
  evidence: { text: 'Victorian government agencies must keep their bank accounts in one central banking system, so one file could confirm many balances.', source: 'DTF, Central Banking System', url: 'https://www.dtf.vic.gov.au/central-banking-system' },
  area: 'Income',
  standards: ['ASA 505', 'ASA 500', 'AASB 1058'],
  objective: 'Obtain evidence from a third party that balances and grants are complete, accurate and recorded in the right year.',
  inputs: [
    { id: 'confirm', name: 'File from the bank or paying department', required: true, total: 'amount', ledgerName: 'Total in the confirming party’s ledger', help: 'Must come straight from the other party to the auditor.', columns: [
      { id: 'agency', name: 'Agency', type: 'text', required: true, also: ['recipient', 'entity', 'account holder', 'customer'] },
      { id: 'ref', name: 'Reference', type: 'id', also: ['payment reference', 'account number', 'grant number', 'ref', 'transaction id'] },
      { id: 'date', name: 'Date', type: 'date', also: ['payment date', 'date paid', 'balance date'] },
      { id: 'amount', name: 'Amount', type: 'money', required: true, also: ['payment amount', 'balance', 'value'] },
      { id: 'text', name: 'Description', type: 'text', also: ['program', 'details', 'purpose', 'account name'] }] },
    { id: 'ledger', name: 'Agencies’ ledgers', required: true, total: 'amount', ledgerName: 'Total in the agencies’ trial balances', help: 'The matching account from each agency, put in one file.', columns: [
      { id: 'agency', name: 'Agency', type: 'text', required: true, also: ['entity', 'company', 'organisation'] },
      { id: 'ref', name: 'Reference', type: 'id', also: ['payment reference', 'account number', 'grant number', 'ref', 'receipt no'] },
      { id: 'date', name: 'Date', type: 'date', also: ['posting date', 'receipt date', 'date received'] },
      { id: 'amount', name: 'Amount', type: 'money', required: true, also: ['balance', 'value', 'net amount'] },
      { id: 'text', name: 'Description', type: 'text', also: ['details', 'narration', 'program'] }] },
  ],
  settings: [
    { id: 'balance', name: 'Balance date', type: 'date', value: (e) => e.balance },
    { id: 'tolerance', name: 'Tolerance per item', type: 'money', value: 1 },
    { id: 'days', name: 'Days apart that can still match', type: 'number', value: 10, help: 'Used where references don’t match but the amount does.' },
    { id: 'sign', name: 'Ignore plus and minus signs', type: 'yes', value: true, help: 'One side’s payment is the other side’s receipt.' },
  ],
  rules: {
    missing: { name: 'Confirmed but not recorded', how: 'Every confirmed item must be in the agency’s ledger.', next: 'Ask the agency where it was recorded, and in which year.' },
    extra: { name: 'Recorded but not confirmed', how: 'Every ledger item must be in the confirming party’s file.', next: 'See the remittance or agreement. The other party may not have accrued it.' },
    amount: { name: 'Amounts differ', how: 'Matched items are compared.', next: 'Get the reconciliation. Check for GST or a part payment.' },
    year: { name: 'Recorded in a different year', how: 'The dates of matched items fall on either side of the balance date.', next: 'Read the agreement to decide which year the revenue belongs to (AASB 1058 or AASB 15).' },
    twice: { name: 'Recorded twice', how: 'One confirmed item matches two ledger lines.', next: 'Check for a reversal.' },
    other: { name: 'Recorded by a different agency', how: 'Unmatched items are looked for in the other agencies’ ledgers.', next: 'Find out which agency is entitled to the money.' },
  },
  limits: ['Check that your legislation lets you use information from one audit in another before sharing results between teams.', 'It can’t tell which side is right when they differ.', 'It doesn’t test whether the file really came from the other party. ASA 505 needs the auditor to control that.'],
  checklist: ['The file came straight from the confirming party, not through an agency.', 'Permission to use the data across audits is on file.', 'Each audit team has been given its own agency’s results only.'],

  run({ data, set, has }, out) {
    const { confirm, ledger } = data, m = (v) => AT.fmt.money(v, 2), size = (v) => (set.sign ? Math.abs(v ?? 0) : v ?? 0), name = (x) => AT.norm(x.agency), bal = set.balance, late = (d) => d && d > bal;
    const at = (x, input) => ({ at: [input, x._line] }), ref = (x) => `${x.agency} · ${x.ref || AT.fmt.date(x.date)}`, taken = new Set(), pairs = [], open = [];
    const byRef = AT.group(ledger.filter((l) => l.ref), (l) => `${name(l)}|${l.ref}`), byAgency = AT.group(ledger, name);
    for (const c of confirm) {
      const same = c.ref ? (byRef.get(`${name(c)}|${c.ref}`) ?? []).filter((l) => !taken.has(l)) : [];
      if (same.length) { const best = same.find((l) => Math.abs(size(l.amount) - size(c.amount)) <= set.tolerance) ?? same[0]; taken.add(best); pairs.push([c, best]); for (const l of same) if (l !== best) { taken.add(l); out.flag('twice', ref(c), `${m(size(c.amount))} was confirmed once and recorded ${same.length} times.`, size(l.amount), at(l, 'ledger')); } } else open.push(c);
    }
    const still = [];
    for (const c of open) {
      const l = (byAgency.get(name(c)) ?? []).filter((x) => !taken.has(x) && Math.abs(size(x.amount) - size(c.amount)) <= set.tolerance && (!x.date || !c.date || Math.abs(AT.daysBetween(x.date, c.date)) <= set.days)).sort((a, b) => (a.date && b.date && c.date ? Math.abs(AT.daysBetween(a.date, c.date)) - Math.abs(AT.daysBetween(b.date, c.date)) : 0))[0];
      if (l) { taken.add(l); pairs.push([c, l]); } else still.push(c);
    }
    out.ran('missing', confirm.length); out.ran('extra', ledger.length); out.ran('amount', pairs.length); out.ran('twice', confirm.length); out.ran('other', still.length);
    if (has('confirm', 'date') && has('ledger', 'date')) out.ran('year', pairs.length); else out.skip('year', 'Needs dates in both files');
    for (const c of still) {
      const l = ledger.find((x) => !taken.has(x) && name(x) !== name(c) && ((c.ref && x.ref === c.ref) || (Math.abs(size(x.amount) - size(c.amount)) <= set.tolerance && c.date && x.date && Math.abs(AT.daysBetween(x.date, c.date)) <= set.days)) && size(c.amount) > 0);
      if (l) { taken.add(l); out.flag('other', ref(c), `${m(size(c.amount))} was confirmed for ${c.agency}, but ${l.agency} recorded it.`, size(c.amount), at(l, 'ledger')); } else out.flag('missing', ref(c), `${m(size(c.amount))}${c.date ? ` on ${AT.fmt.date(c.date)}` : ''}${c.text ? `, ${AT.quote(c.text)}` : ''}. Nothing in the agency’s ledger matches.`, size(c.amount), at(c, 'confirm'));
    }
    for (const l of ledger) if (!taken.has(l)) out.flag('extra', ref(l), `${m(size(l.amount))}${l.date ? ` on ${AT.fmt.date(l.date)}` : ''}${l.text ? `, ${AT.quote(l.text)}` : ''}. The confirming party’s file doesn’t have it.`, size(l.amount), at(l, 'ledger'));
    for (const [c, l] of pairs) {
      const diff = size(l.amount) - size(c.amount);
      if (Math.abs(diff) > set.tolerance) { const why = AT.explainDifference(size(l.amount), size(c.amount)); out.flag('amount', ref(c), `Confirmed ${m(size(c.amount))}. Recorded ${m(size(l.amount))}.${why ? ` ${why}` : ''}`, diff, at(l, 'ledger')); }
      if (c.date && l.date && late(c.date) !== late(l.date)) out.flag('year', ref(c), `Paid ${AT.fmt.date(c.date)}, recorded ${AT.fmt.date(l.date)}. The balance date is ${AT.fmt.date(bal)}.`, size(l.amount), at(l, 'ledger'));
    }
    const names = new Map([...confirm, ...ledger].map((x) => [name(x), x.agency]));
    out.metric('Items confirmed', confirm.length); out.metric('Matched', pairs.length, 'count', AT.fmt.pct(confirm.length ? pairs.length / confirm.length : 0)); out.metric('Agencies', names.size);
    const rows = [...names].map(([k, agency]) => { const c = confirm.filter((x) => name(x) === k), l = ledger.filter((x) => name(x) === k), a = AT.sum(c, (x) => size(x.amount)), b = AT.sum(l, (x) => size(x.amount)); return { agency, items: c.length, confirmed: a, recorded: b, diff: AT.round(b - a) }; }).sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff));
    out.table('agencies', 'By agency', [{ id: 'agency', name: 'Agency' }, { id: 'items', name: 'Items confirmed', type: 'count' }, { id: 'confirmed', name: 'Confirmed ($)', type: 'money' }, { id: 'recorded', name: 'Recorded ($)', type: 'money' }, { id: 'diff', name: 'Difference ($)', type: 'money' }], rows, { total: { agency: 'Total', items: confirm.length, confirmed: AT.sum(rows, (x) => x.confirmed), recorded: AT.sum(rows, (x) => x.recorded), diff: AT.sum(rows, (x) => x.diff) } });
  },

  sample() {
    const r = new AT.Random(1010), agencies = ['Sample TAFE North', 'Sample TAFE South', 'Sample TAFE East', 'Example Regional Institute', 'Demo Skills Institute', 'Specimen Technical College'], programs = ['Training subsidy', 'Capital works grant', 'Apprentice support', 'Regional skills fund'], confirm = [], ledger = [];
    for (let i = 1; i <= 84; i++) { const c = [agencies[i % 6], `GR${7000 + i}`, AT.addDays('2025-07-08', Math.floor(i * 350 / 84)), r.between(180, 9400) * 100 + r.int(100) / 100, r.pick(programs)]; confirm.push(c); ledger.push([c[0], c[1], AT.addDays(c[2], r.between(0, 3)), c[3], `Receipt, ${c[4].toLowerCase()}`]); }
    const l = (i) => ledger.findIndex((x) => x[1] === `GR${7000 + i}`);
    ledger[l(33)][3] = AT.round(ledger[l(33)][3] * 1.1); ledger[l(84)][2] = '2026-07-06'; ledger[l(50)][1] = ''; ledger[l(66)][0] = agencies[1];
    ledger.push([...ledger[l(21)]]); ledger.splice(l(12), 1); ledger.push([agencies[3], 'GR7190', '2026-06-29', 412000, 'Accrued capital grant']);
    return {
      inputs: { confirm: { name: 'department-grant-payments-2025-26.csv (made up)', ledger: AT.sum(confirm, (c) => c[3]), ledgerSource: 'Department’s grants ledger', rows: [['Agency', 'Reference', 'Date', 'Amount', 'Description'], ...confirm] }, ledger: { name: 'agency-ledgers-grant-income.csv (made up)', ledger: AT.sum(ledger, (c) => c[3]), ledgerSource: 'Six trial balances', rows: [['Agency', 'Reference', 'Date', 'Amount', 'Description'], ...ledger] } },
      planted: { missing: [`${agencies[0]} · GR7012`], extra: [`${agencies[3]} · GR7190`], amount: [`${agencies[3]} · GR7033`], year: [`${agencies[0]} · GR7084`], twice: [`${agencies[3]} · GR7021`], other: [`${agencies[0]} · GR7066`] },
    };
  },
});
