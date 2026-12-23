// Tool 13. State accounts tie-out.

AT.tool({
  id: 'state', rank: 13, name: 'State accounts tie-out', short: 'State accounts',
  purpose: 'Compares what each agency sent for consolidation with its signed report, matches balances between agencies, and adds up uncorrected errors.',
  evidence: { text: 'Victoria’s 2025–26 audit report lists agency errors that stayed uncorrected in the state’s accounts.', source: 'VAGO, Report on the Annual Financial Report 2025–26, Appendix G', url: "https://www.audit.vic.gov.au/sites/default/files/2026-27/AFR/20261030_Auditor-General%27s-Report-on-the-Annual-Financial-Report-of-the-State-of-Victoria_2025-26-Appendix-G.pdf" },
  standards: ['ASA 600', 'ASA 450', 'AASB 1049', 'AASB 10'],
  objective: 'Establish whether consolidation data agrees to audited reports, whether transactions between agencies cancel out, and whether uncorrected errors are material in total.',
  inputs: [
    { id: 'signed', name: 'Signed agency reports', required: true, help: 'One line per agency and report line, from the audited reports.', columns: [
      { id: 'agency', name: 'Agency', type: 'text', required: true, also: ['entity', 'department'] }, { id: 'line', name: 'Report line', type: 'text', required: true, also: ['line', 'line item', 'account', 'caption'] }, { id: 'amount', name: 'Amount', type: 'money', required: true, also: ['audited amount', 'signed amount', 'value'] }] },
    { id: 'sent', name: 'Consolidation submissions', required: true, help: 'The same lines, as submitted to the treasury department.', columns: [
      { id: 'agency', name: 'Agency', type: 'text', required: true, also: ['entity', 'department'] }, { id: 'line', name: 'Report line', type: 'text', required: true, also: ['line', 'line item', 'account', 'caption'] }, { id: 'amount', name: 'Amount', type: 'money', required: true, also: ['submitted amount', 'value'] }] },
    { id: 'between', name: 'Balances between agencies', help: 'What each agency says it is owed by, owes to, received from or paid to another agency.', columns: [
      { id: 'agency', name: 'Agency', type: 'text', required: true, also: ['entity', 'reporting agency'] }, { id: 'other', name: 'Other agency', type: 'text', required: true, also: ['counterparty', 'trading partner', 'partner'] }, { id: 'kind', name: 'Kind', type: 'text', required: true, also: ['type', 'balance type', 'account type'] }, { id: 'amount', name: 'Amount', type: 'money', required: true, also: ['balance', 'value'] }] },
    { id: 'errors', name: 'Uncorrected errors', help: 'From each agency audit. The app adds up those not corrected in the state’s accounts.', columns: [
      { id: 'agency', name: 'Agency', type: 'text', required: true, also: ['entity'] }, { id: 'text', name: 'Error', type: 'text', required: true, also: ['description', 'misstatement', 'details'] }, { id: 'area', name: 'Area', type: 'text', required: true, also: ['affects', 'element', 'line'] }, { id: 'amount', name: 'Amount', type: 'money', required: true, also: ['effect', 'misstatement amount'] }, { id: 'own', name: 'Corrected in the agency’s report', type: 'yes', also: ['corrected in agency', 'agency corrected', 'corrected by agency'] }, { id: 'group', name: 'Corrected in the state’s accounts', type: 'yes', also: ['corrected in state', 'state corrected', 'corrected on consolidation'] }] },
  ],
  settings: [
    { id: 'materiality', name: 'Materiality for the state’s accounts', type: 'money', value: (e) => e.materiality },
    { id: 'tolerance', name: 'Tolerance per line', type: 'money', value: 1000 },
    { id: 'pair', name: 'Tolerance between agencies', type: 'money', value: 10000 },
    { id: 'kinds', name: 'Kinds that should mirror each other', type: 'lines', value: 'Receivable = Payable\nRevenue = Expense\nGrant income = Grant expense\nLoan asset = Loan liability', help: 'One pair per line.' },
  ],
  rules: {
    differs: { name: 'Submission differs from the signed report', how: 'Every line of every agency is compared.', next: 'Ask whether the submission was updated after the report was signed.' },
    absent: { name: 'Line missing from the submission', how: 'Signed lines with an amount must be in the submission.', next: 'Check whether it was reported under another line.' },
    agency: { name: 'Agency missing', how: 'Every agency must be in both files.', next: 'Follow up the submission, or confirm the agency isn’t consolidated.' },
    added: { name: 'Line only in the submission', how: 'Submitted lines must be in the signed report.', next: 'Ask what it is. It may be a late adjustment.' },
    pair: { name: 'Agencies disagree on a balance', how: 'What one agency recorded is compared with the mirror entry in the other.', next: 'Get both agencies’ confirmations. The difference stays in the state’s accounts when balances are eliminated.' },
    single: { name: 'Only one agency recorded it', how: 'Every balance between agencies needs a mirror entry.', next: 'Ask the other agency where it recorded the amount.' },
    fixed: { name: 'Corrected by the agency but not by the state', how: 'Errors corrected in the agency’s report must also be corrected in the state’s accounts.', next: 'Ask the treasury department to post the correction.' },
    total: { name: 'Uncorrected errors are material in total', how: 'Errors not corrected in the state’s accounts are added up by area and compared with materiality.', next: 'Discuss correction with the treasury department. ASA 450 looks at the total as well as each error.' },
  },
  limits: ['It doesn’t rebuild the consolidation itself.', 'It compares names exactly, apart from capitals and punctuation. Use the same agency names in every file.', 'It can’t tell which agency is right when they disagree.'],
  checklist: ['The list of agencies matches the approved list of controlled entities.', 'Accounting policies are the same across agencies or were adjusted.', 'Events after each agency’s sign-off, up to the state’s sign-off, were considered.'],

  run({ data, set, has }, out) {
    const m = (v) => AT.fmt.money(v), n = AT.norm, key = (x) => `${n(x.agency)}|${n(x.line)}`, at = (x, i) => ({ at: [i, x._line] });
    const total = (rows) => { const g = new Map(); for (const x of rows) { const k = key(x), t = g.get(k) ?? { ...x, amount: 0 }; t.amount = AT.round(t.amount + (x.amount ?? 0)); g.set(k, t); } return g; };
    const signed = total(data.signed), sent = total(data.sent), agencies = new Map([...data.signed, ...data.sent].map((x) => [n(x.agency), x.agency])), inSigned = new Set(data.signed.map((x) => n(x.agency))), inSent = new Set(data.sent.map((x) => n(x.agency)));
    out.ran('agency', agencies.size); out.ran('absent', signed.size); out.ran('added', sent.size);
    for (const [k, name] of agencies) if (!inSent.has(k)) out.flag('agency', name, `Signed report on file, with no consolidation submission. Its lines add to ${m(AT.sum(data.signed.filter((x) => n(x.agency) === k), (x) => Math.abs(x.amount ?? 0)))} in size.`, null); else if (!inSigned.has(k)) out.flag('agency', name, 'Submission on file, with no signed report.', null);
    let same = 0;
    for (const [k, s] of signed) {
      if (!inSent.has(n(s.agency))) continue;
      const t = sent.get(k);
      if (!t) { if (Math.abs(s.amount) > set.tolerance) out.flag('absent', `${s.agency} · ${s.line}`, `The signed report shows ${m(s.amount)}. The submission has no such line.`, -s.amount, at(s, 'signed')); continue; }
      out.ran('differs', 1);
      const diff = t.amount - s.amount;
      if (Math.abs(diff) > set.tolerance) { const why = AT.explainDifference(t.amount, s.amount); out.flag('differs', `${s.agency} · ${s.line}`, `Signed ${m(s.amount)}. Submitted ${m(t.amount)}.${why ? ` ${why}` : ''}`, diff, at(t, 'sent')); } else same++;
    }
    for (const [k, t] of sent) if (!signed.has(k) && inSigned.has(n(t.agency)) && Math.abs(t.amount) > set.tolerance) out.flag('added', `${t.agency} · ${t.line}`, `${m(t.amount)} was submitted. The signed report has no such line.`, t.amount, at(t, 'sent'));

    if (has('between')) {
      const mirror = new Map(AT.lines(set.kinds).flatMap((l) => { const [a, b] = l.split('=').map((x) => n(x)); return a && b ? [[a, b], [b, a]] : []; })), book = new Map(), done = new Set(), unknown = new Set();
      for (const x of data.between) { const k = `${n(x.agency)}|${n(x.other)}|${n(x.kind)}`; const t = book.get(k) ?? { ...x, amount: 0 }; t.amount += Math.abs(x.amount ?? 0); book.set(k, t); }
      const rows = [];
      for (const [k, x] of book) {
        const back = mirror.get(n(x.kind));
        if (!back) { unknown.add(x.kind); continue; }
        const j = `${n(x.other)}|${n(x.agency)}|${back}`;
        if (done.has(k)) continue;
        done.add(k); done.add(j); out.ran('pair', 1); out.ran('single', 1);
        const y = book.get(j), diff = AT.round(x.amount - (y?.amount ?? 0));
        rows.push({ a: x.agency, b: x.other, kind: x.kind, first: x.amount, second: y?.amount ?? null, diff });
        if (!y) { if (x.amount > set.pair) out.flag('single', `${x.agency} and ${x.other} · ${x.kind}`, `${x.agency} recorded ${m(x.amount)}. ${x.other} has no matching ${back}.`, x.amount, at(x, 'between')); } else if (Math.abs(diff) > set.pair) { const why = AT.explainDifference(x.amount, y.amount); out.flag('pair', `${x.agency} and ${x.other} · ${x.kind}`, `${x.agency} recorded ${m(x.amount)}. ${x.other} recorded ${m(y.amount)}.${why ? ` ${why}` : ''}`, diff, at(x, 'between')); }
      }
      if (unknown.size) out.note(`These kinds have no mirror in the settings, so they weren’t matched: ${[...unknown].join(', ')}.`);
      out.table('pairs', 'Balances between agencies', [{ id: 'a', name: 'Agency' }, { id: 'b', name: 'Other agency' }, { id: 'kind', name: 'Kind' }, { id: 'first', name: 'Agency recorded ($)', type: 'money' }, { id: 'second', name: 'Other agency recorded ($)', type: 'money' }, { id: 'diff', name: 'Difference ($)', type: 'money' }], rows.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)));
      out.metric('Balances between agencies', rows.length, 'count', `${AT.fmt.count(rows.filter((r) => Math.abs(r.diff) <= set.pair).length)} agree`);
    } else for (const r of ['pair', 'single']) out.skip(r, 'Needs balances between agencies');

    if (has('errors')) {
      const open = data.errors.filter((e) => e.group !== true);
      out.ran('fixed', data.errors.length);
      for (const e of open) if (e.own === true) out.flag('fixed', `${e.agency} · ${e.text}`, `${m(e.amount)} in ${AT.midSentence(e.area)}. The agency corrected its report. The state’s accounts still have the error.`, e.amount, at(e, 'errors'));
      const rows = [...AT.group(open, (e) => n(e.area))].map(([, l]) => { const net = AT.sum(l, (e) => e.amount), gross = AT.sum(l, (e) => Math.abs(e.amount ?? 0)); return { area: l[0].area, count: l.length, net, gross, share: set.materiality > 0 ? Math.abs(net) / set.materiality : null }; }).sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
      if (set.materiality > 0) { out.ran('total', rows.length); for (const r of rows) if (Math.abs(r.net) >= set.materiality) out.flag('total', r.area, `${AT.plural(r.count, 'error')} add to ${m(r.net)}. Materiality is ${m(set.materiality)}.`, r.net); } else out.skip('total', 'Needs materiality for the state’s accounts');
      out.table('errors', 'Uncorrected errors by area', [{ id: 'area', name: 'Area' }, { id: 'count', name: 'Errors', type: 'count' }, { id: 'net', name: 'Net effect ($)', type: 'money' }, { id: 'gross', name: 'Ignoring direction ($)', type: 'money' }, { id: 'share', name: 'Net as a share of materiality', type: 'pct' }], rows);
      out.metric('Errors not corrected in the state’s accounts', open.length, 'count', `${m(AT.sum(open, (e) => Math.abs(e.amount ?? 0)))} ignoring direction`);
    } else for (const r of ['fixed', 'total']) out.skip(r, 'Needs the list of uncorrected errors');
    out.result.metrics.unshift({ label: 'Agencies', value: agencies.size, kind: 'count', note: '' }, { label: 'Lines that agree', value: same, kind: 'count', note: `of ${AT.fmt.count(signed.size)}` });
  },

  sample() {
    const r = new AT.Random(1313), names = ['Department of Examples', 'Department of Samples', 'Sample Rail Corporation', 'Example Water Corporation', 'Demo Health Service', 'Trial Housing Agency', 'Specimen Parks Authority', 'Mock Courts Agency'], lines = [['Cash and deposits', 1], ['Receivables', 1], ['Property, plant and equipment', 1], ['Payables', -1], ['Borrowings', -1], ['Provisions', -1], ['Revenue', -1], ['Expenses', 1]], signed = [], sent = [];
    names.forEach((a) => lines.forEach(([l, sign]) => { const row = [a, l, sign * r.between(400, l.startsWith('Prop') ? 90000 : 9000) * 1000]; signed.push(row); if (a !== 'Mock Courts Agency') sent.push([...row]); }));
    const s = (a, l) => sent.findIndex((x) => x[0] === a && x[1] === l);
    sent[s('Example Water Corporation', 'Property, plant and equipment')][2] -= 1860000; sent[s('Demo Health Service', 'Provisions')][2] *= -1; sent.splice(s('Trial Housing Agency', 'Borrowings'), 1); sent.push(['Specimen Parks Authority', 'Contingent assets', 640000]);
    const between = [], pair = (a, b, k, k2, x, y = x) => { between.push([a, b, k, x]); if (y != null) between.push([b, a, k2, y]); };
    pair(names[0], names[2], 'Grant expense', 'Grant income', 6200000); pair(names[0], names[4], 'Grant expense', 'Grant income', 4150000, 3650000); pair(names[1], names[5], 'Grant expense', 'Grant income', 2875000); pair(names[2], names[3], 'Receivable', 'Payable', 318000); pair(names[4], names[1], 'Receivable', 'Payable', 742000, null); pair(names[5], names[6], 'Revenue', 'Expense', 156000, 152000); pair(names[1], names[3], 'Loan asset', 'Loan liability', 8400000);
    const errors = [[names[3], 'Asset data error in pipe network', 'Assets', 1860000, 'Yes', 'No'], [names[2], 'Minor works kept as assets', 'Assets', 2350000, 'No', 'No'], [names[0], 'Grant recorded a year late', 'Expenses', 480000, 'No', 'No'], [names[4], 'Accrued revenue overstated', 'Revenue', -310000, 'No', 'No'], [names[5], 'Building index not applied', 'Assets', 1240000, 'No', 'No'], [names[6], 'Leave rates out of date', 'Provisions', -95000, 'No', 'Yes'], [names[1], 'Consultant costs in the wrong year', 'Expenses', -120000, 'Yes', 'Yes']];
    return {
      settings: { materiality: 5000000 },
      inputs: { signed: { name: 'signed-agency-reports-2025-26.csv (made up)', rows: [['Agency', 'Report line', 'Amount'], ...signed] }, sent: { name: 'consolidation-submissions-2025-26.csv (made up)', rows: [['Agency', 'Report line', 'Amount'], ...sent] }, between: { name: 'balances-between-agencies.csv (made up)', rows: [['Agency', 'Other agency', 'Kind', 'Amount'], ...between] }, errors: { name: 'uncorrected-errors.csv (made up)', rows: [['Agency', 'Error', 'Area', 'Amount', 'Corrected in the agency’s report', 'Corrected in the state’s accounts'], ...errors] } },
      planted: { differs: ['Example Water Corporation · Property', 'Demo Health Service · Provisions'], absent: ['Trial Housing Agency · Borrowings'], agency: ['Mock Courts Agency'], added: ['Specimen Parks Authority · Contingent assets'], pair: ['Department of Examples and Demo Health Service'], single: ['Demo Health Service and Department of Samples'], fixed: ['Example Water Corporation'], total: ['Assets'] },
    };
  },
});
