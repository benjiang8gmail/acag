// Tool 15. Commitments check.

AT.tool({
  id: 'commitments', rank: 15, name: 'Commitments check', short: 'Commitments',
  purpose: 'Works out what is still to be paid on each contract and says why the commitments note differs.',
  evidence: { text: 'Victoria’s 2025–26 audit report lists a $161.5 million contingency counted as a commitment by mistake.', source: 'VAGO, Report on the Annual Financial Report 2025–26, Appendix G', url: "https://www.audit.vic.gov.au/sites/default/files/2026-27/AFR/20261030_Auditor-General%27s-Report-on-the-Annual-Financial-Report-of-the-State-of-Victoria_2025-26-Appendix-G.pdf" },
  area: 'Disclosure',
  standards: ['AASB 116', 'AASB 16', 'AASB 101', 'Model Financial Report'],
  objective: 'Establish whether the commitments note is complete and shows only amounts contracted but not yet recorded as liabilities.',
  inputs: [
    { id: 'contracts', name: 'Contract register', required: true, total: 'reported', ledgerName: 'Total in the commitments note', help: 'Every contract open at the balance date, with the commitment reported for it.', columns: [
      { id: 'id', name: 'Contract number', type: 'id', required: true, also: ['contract no', 'contract id', 'agreement number', 'contract'] },
      { id: 'name', name: 'Supplier', type: 'text', also: ['contractor', 'supplier name', 'vendor'] },
      { id: 'type', name: 'Type', type: 'text', also: ['commitment type', 'category', 'class'] },
      { id: 'end', name: 'End date', type: 'date', also: ['expiry date', 'completion date', 'contract end'] },
      { id: 'value', name: 'Contract value', type: 'money', required: true, also: ['original value', 'contract sum', 'awarded value', 'total contract value'] },
      { id: 'vary', name: 'Approved variations', type: 'money', also: ['variations', 'variation amount'] },
      { id: 'spare', name: 'Contingency', type: 'money', also: ['project contingency', 'contingency amount'] },
      { id: 'paid', name: 'Paid to date', type: 'money', required: true, also: ['spent to date', 'payments to date', 'invoiced to date'] },
      { id: 'owed', name: 'Accrued at balance date', type: 'money', also: ['accrued', 'accrual', 'payable at year end'] },
      { id: 'reported', name: 'Commitment reported', type: 'money', required: true, also: ['commitment', 'reported commitment', 'outstanding commitment', 'commitment in the note'] },
      { id: 'y1', name: 'Due within 1 year', type: 'money', also: ['less than 1 year', 'within one year', 'up to 1 year'] },
      { id: 'y5', name: 'Due in 1 to 5 years', type: 'money', also: ['1 to 5 years', 'between 1 and 5 years', 'one to five years'] },
      { id: 'later', name: 'Due after 5 years', type: 'money', also: ['over 5 years', 'more than 5 years', 'five years or more'] }] },
    { id: 'note', name: 'Commitments note', help: 'The note’s total for each type.', columns: [
      { id: 'type', name: 'Type', type: 'text', required: true, also: ['commitment type', 'category', 'line'] }, { id: 'amount', name: 'Amount in the note', type: 'money', required: true, also: ['amount', 'total', 'note amount'] }] },
  ],
  settings: [
    { id: 'balance', name: 'Balance date', type: 'date', value: (e) => e.balance },
    { id: 'gst', name: 'Amounts reported for each contract', type: 'select', value: 'add', options: [['same', 'Use the same GST basis as the register'], ['add', 'Include GST, while the register excludes it'], ['less', 'Exclude GST, while the register includes it']], help: 'Victorian agencies show commitments including GST, then take off the GST they can claim back.' },
    { id: 'tolerance', name: 'Tolerance per contract', type: 'money', value: 500 },
    { id: 'pct', name: 'Tolerance as a share of the amount', type: 'pct', value: 0.005, help: 'A difference must pass both.' },
  ],
  rules: {
    calc: { name: 'Commitment doesn’t recalculate', how: 'Contract value + variations − paid − accrued, on the GST basis in the settings.', next: 'Agree the contract value and payments, then look for the same mistake on other contracts.' },
    missing: { name: 'Still to be paid, but not reported', how: 'Contracts with an amount left and no commitment.', next: 'Ask whether the note leaves out a whole group of contracts.' },
    ended: { name: 'Contract ended, but still reported', how: 'The end date is on or before the balance date.', next: 'Ask whether anything can still be claimed.' },
    over: { name: 'Paid more than the contract', how: 'Paid + accrued is more than the value + variations.', next: 'Look for a missing variation, and who approved it.' },
    twice: { name: 'Contract listed twice', how: 'Contract numbers must be unique.', next: 'Remove the repeat and correct the total.' },
    bands: { name: 'Time bands don’t add up', how: 'The amounts due within 1 year, 1 to 5 years and later must equal the commitment. Contracts ending within a year have nothing due later.', next: 'Correct the split in the note.' },
    note: { name: 'Note differs from the register', how: 'Reported commitments are added by type and compared with the note.', next: 'Get the working that links the register to the note.' },
  },
  limits: ['It can’t find contracts that aren’t in the register. Compare it with the tender board’s list and large payments after year end.', 'It can’t tell whether a contract can be cancelled without penalty.', 'It doesn’t test service concession arrangements, which need their own disclosure.'],
  checklist: ['The register was compared with contracts awarded late in the year.', 'Lease and service concession commitments are reported in their own notes.', 'The largest contracts were read.'],

  run({ data, set, has }, out) {
    const list = data.contracts, m = (v) => AT.fmt.money(v), z = (v) => v ?? 0, k = { same: 1, add: 1.1, less: 1 / 1.1 }[set.gst], bal = set.balance, soon = AT.addMonths(bal, 12), rows = [];
    const off = (a, b) => Math.abs(a - b) > Math.max(set.tolerance, Math.abs(b) * set.pct), label = (c) => (c.name ? `${c.id} · ${c.name}` : c.id), at = (c) => ({ at: ['contracts', c._line] });
    for (const r of ['calc', 'missing', 'over', 'twice']) out.ran(r, list.length);
    if (has('contracts', 'end')) out.ran('ended', list.filter((c) => c.end).length); else out.skip('ended', 'Needs end dates');
    const banded = has('contracts', 'y1');
    if (banded) out.ran('bands', list.length); else out.skip('bands', 'Needs the time bands');
    const seen = new Set();
    for (const c of list) {
      if (seen.has(c.id)) { out.flag('twice', c.id, `Listed again with ${m(z(c.reported))} reported.`, c.reported, at(c)); continue; }
      seen.add(c.id);
      const left = z(c.value) + z(c.vary) - z(c.paid) - z(c.owed), want = AT.round(Math.max(0, left) * k), got = z(c.reported);
      rows.push({ id: c.id, name: c.name, type: c.type, end: c.end, left: want, reported: got, diff: AT.round(got - want) });
      if (left < -set.tolerance) out.flag('over', label(c), `Paid and accrued ${m(z(c.paid) + z(c.owed))} against a contract worth ${m(z(c.value) + z(c.vary))}.`, left, at(c));
      if (c.end && c.end <= bal && got > set.tolerance) out.flag('ended', label(c), `Ended on ${AT.fmt.date(c.end)}, with ${m(got)} still reported.`, got, at(c));
      else if (got <= set.tolerance && want > set.tolerance && off(got, want) && !(c.end && c.end <= bal)) out.flag('missing', label(c), `${m(want)} is still to be paid. Nothing was reported.`, -want, at(c));
      else if (off(got, want) && !(c.end && c.end <= bal)) {
        const near = (v) => v > 0 && !off(got, AT.round(v)), why = c.spare && near((left + c.spare) * k) ? `It includes the contingency of ${m(c.spare)}, which nobody is contracted to be paid.` : c.owed && near((left + c.owed) * k) ? 'The amount accrued at the balance date wasn’t taken off, so it is counted twice.' : c.vary && near((left - c.vary) * k) ? 'Approved variations were left out.' : near((z(c.value) + z(c.vary)) * k) ? 'It is the full contract value, with nothing taken off for payments.' : near(left) && k !== 1 ? `It is on the wrong GST basis.` : near(left * k * 1.1) ? 'GST was added twice.' : AT.explainDifference(got, want);
        out.flag('calc', label(c), `Reported ${m(got)}. Recalculated ${m(want)}.${why ? ` ${why}` : ''}`, got - want, at(c));
      }
      if (banded && got > set.tolerance) {
        const parts = z(c.y1) + z(c.y5) + z(c.later);
        if (off(parts, got)) out.flag('bands', label(c), `The bands add to ${m(parts)}. The commitment is ${m(got)}.`, parts - got, at(c));
        else if (c.end && c.end <= soon && c.end > bal && z(c.y5) + z(c.later) > set.tolerance) out.flag('bands', label(c), `It ends on ${AT.fmt.date(c.end)}, but ${m(z(c.y5) + z(c.later))} is shown as due after 1 year.`, z(c.y5) + z(c.later), at(c));
      }
    }
    const sum = (f) => AT.sum(rows, (r) => r[f]);
    out.metric('Contracts tested', rows.length); out.metric('Commitments recalculated', sum('left'), 'money'); out.metric('Commitments reported', AT.sum(list, (c) => c.reported), 'money');
    if (has('note')) {
      const by = AT.group(list, (c) => AT.norm(c.type)), note = AT.group(data.note, (x) => AT.norm(x.type));
      out.ran('note', new Set([...by.keys(), ...note.keys()]).size);
      for (const t of new Set([...by.keys(), ...note.keys()])) { const a = AT.sum(note.get(t) ?? [], (x) => x.amount), b = AT.sum(by.get(t) ?? [], (c) => c.reported); if (Math.abs(a - b) > Math.max(set.tolerance, 1000)) out.flag('note', (note.get(t) ?? by.get(t))[0].type || 'No type', `The note shows ${m(a)}. The register adds to ${m(b)}.`, a - b); }
    } else out.skip('note', 'Needs the note’s totals');
    if (has('contracts', 'type')) out.table('types', 'By type', [{ id: 'type', name: 'Type' }, { id: 'count', name: 'Contracts', type: 'count' }, { id: 'reported', name: 'Reported ($)', type: 'money' }, { id: 'left', name: 'Recalculated ($)', type: 'money' }, { id: 'diff', name: 'Difference ($)', type: 'money' }], [...AT.group(rows, (r) => r.type || 'No type')].map(([type, l]) => ({ type, count: l.length, reported: AT.sum(l, (r) => r.reported), left: AT.sum(l, (r) => r.left), diff: AT.sum(l, (r) => r.diff) })), { total: { type: 'Total', count: rows.length, reported: sum('reported'), left: sum('left'), diff: sum('diff') } });
    out.table('contracts', 'Every contract', [{ id: 'id', name: 'Contract' }, { id: 'name', name: 'Supplier', under: 'id' }, { id: 'type', name: 'Type' }, { id: 'end', name: 'Ends', type: 'date' }, { id: 'left', name: 'Recalculated ($)', type: 'money' }, { id: 'reported', name: 'Reported ($)', type: 'money' }, { id: 'diff', name: 'Difference ($)', type: 'money' }], rows.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)));
  },

  sample() {
    const r = new AT.Random(1515), sup = ['Sample Civil Pty Ltd', 'Example Paving Pty Ltd', 'Demo Building Group', 'Trial Software Services', 'Specimen Security Services', 'Mock Cleaning Pty Ltd', 'Test Fleet Services', 'Placeholder Electrical'], types = ['Capital works', 'Capital works', 'Capital works', 'Other operating', 'Other operating', 'Other operating', 'Other operating', 'Capital works'], list = [];
    for (let i = 1; i <= 40; i++) { const s = r.int(8), value = r.between(80, 5200) * 1000, vary = r.int(3) ? 0 : r.between(5, 120) * 1000, paid = AT.round((value + vary) * r.between(15, 75) / 100, 0), owed = r.int(2) ? r.between(4, 60) * 1000 : 0, spare = types[s] === 'Capital works' ? AT.round(value * 0.1, 0) : 0; const left = Math.max(0, value + vary - paid - owed); list.push({ id: `C${2400 + i}`, name: sup[s], type: types[s], end: AT.addDays('2026-06-30', r.between(60, 1500)), value, vary, spare, paid, owed: Math.min(owed, value + vary - paid), rep: AT.round(left * 1.1) }); }
    const c = (i) => list[i - 1], left = (x) => x.value + x.vary - x.paid - x.owed;
    Object.assign(c(4), { type: 'Capital works', spare: 380000 }); c(4).rep = AT.round((left(c(4)) + 380000) * 1.1); c(9).owed = 46000; c(9).rep = AT.round((left(c(9)) + 46000) * 1.1); c(16).rep = left(c(16)); c(21).rep = 0; c(27).end = '2026-05-31'; c(33).paid = c(33).value + c(33).vary + 61000; c(33).owed = 0; c(33).rep = 0; c(12).end = '2026-12-18';
    for (const x of list) { const gone = AT.daysBetween('2026-06-30', x.end), one = gone <= 365 ? 1 : 365 / gone; x.y1 = AT.round(x.rep * one); x.y5 = AT.round(x.rep - x.y1); x.later = 0; }
    c(12).y1 = AT.round(c(12).rep * 0.6); c(12).y5 = AT.round(c(12).rep - c(12).y1);
    const rows = list.map((x) => [x.id, x.name, x.type, x.end, x.value, x.vary, x.spare, x.paid, x.owed, x.rep, x.y1, x.y5, x.later]); rows.push([...rows[29]]);
    const total = (t) => AT.sum(rows.filter((x) => x[2] === t), (x) => x[9]);
    return {
      inputs: { contracts: { name: 'contract-register-30-June-2026.csv (made up)', ledger: AT.sum(rows, (x) => x[9]) + 250000, ledgerSource: 'Draft report, note 7.2', rows: [['Contract number', 'Supplier', 'Type', 'End date', 'Contract value', 'Approved variations', 'Contingency', 'Paid to date', 'Accrued at balance date', 'Commitment reported', 'Due within 1 year', 'Due in 1 to 5 years', 'Due after 5 years'], ...rows] }, note: { name: 'commitments-note.csv (made up)', rows: [['Type', 'Amount in the note'], ['Capital works', total('Capital works')], ['Other operating', total('Other operating') + 250000]] } },
      planted: { calc: ['C2404', 'C2409', 'C2416'], missing: ['C2421'], ended: ['C2427'], over: ['C2433'], twice: ['C2430'], bands: ['C2412'], note: ['Other operating'] },
    };
  },
});
