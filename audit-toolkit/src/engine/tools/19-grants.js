// Tool 19. Grants tie-out.

AT.tool({
  id: 'grants', rank: 19, name: 'Grants tie-out', short: 'Grants',
  purpose: 'Agrees the grants register to payments and the ledger, then finds payments with no agreement, above it or before it was signed.',
  evidence: { text: 'New South Wales auditors found limited evidence that nine large agencies reconciled grant records to spending.', source: 'Audit Office of NSW, Internal controls and governance 2026', url: 'https://www.audit.nsw.gov.au/our-work/reports/internal-controls-and-governance-2026-grants-consultants-purchasing-cards-and-technology' },
  area: 'Expenses',
  standards: ['ASA 330', 'ASA 250', 'AASB 137', 'Standing Directions 2018'],
  objective: 'Establish whether grant expenses are complete, supported by signed agreements and recorded in the right program and year.',
  inputs: [
    { id: 'register', name: 'Grants register', required: true, help: 'One line per agreement.', columns: [
      { id: 'id', name: 'Agreement number', type: 'id', required: true, also: ['agreement', 'agreement no', 'grant number', 'grant id', 'agreement id'] },
      { id: 'name', name: 'Recipient', type: 'text', also: ['grantee', 'organisation', 'recipient name'] },
      { id: 'program', name: 'Program', type: 'text', also: ['grant program', 'scheme', 'program name'] },
      { id: 'value', name: 'Approved amount', type: 'money', required: true, also: ['agreement value', 'grant amount', 'approved value', 'total grant'] },
      { id: 'signed', name: 'Date signed', type: 'date', also: ['agreement date', 'signed date', 'executed date'] },
      { id: 'paid', name: 'Paid this year', type: 'money', also: ['paid', 'payments', 'amount paid', 'paid to date'] },
      { id: 'due', name: 'Acquittal due', type: 'date', also: ['acquittal due date', 'final report due', 'report due'] },
      { id: 'received', name: 'Acquittal received', type: 'date', also: ['acquittal date', 'acquittal received date', 'final report received'] }] },
    { id: 'payments', name: 'Grant payments', required: true, total: 'amount', ledgerName: 'Grant expense in the ledger', help: 'Every grant payment in the year, from payables.', columns: [
      { id: 'ref', name: 'Payment number', type: 'id', also: ['payment no', 'payment id', 'transaction id', 'document number'] },
      { id: 'id', name: 'Agreement number', type: 'id', required: true, blankOk: true, also: ['agreement', 'agreement no', 'grant number', 'grant id'] },
      { id: 'name', name: 'Recipient', type: 'text', also: ['payee', 'supplier', 'supplier name', 'organisation'] },
      { id: 'date', name: 'Payment date', type: 'date', required: true, also: ['date paid', 'date', 'posting date'] },
      { id: 'amount', name: 'Amount', type: 'money', required: true, also: ['payment amount', 'value', 'paid'] },
      { id: 'program', name: 'Program', type: 'text', also: ['grant program', 'cost centre', 'scheme'] }] },
    { id: 'ledger', name: 'Ledger by program', total: 'amount', ledgerName: 'Grant expense in the financial report', help: 'Grant expense for each program.', columns: [
      { id: 'program', name: 'Program', type: 'text', required: true, also: ['cost centre', 'scheme', 'account'] },
      { id: 'amount', name: 'Amount', type: 'money', required: true, also: ['balance', 'expense', 'value'] }] },
  ],
  settings: [
    { id: 'balance', name: 'Balance date', type: 'date', value: (e) => e.balance },
    { id: 'tolerance', name: 'Tolerance', type: 'money', value: 1 },
    { id: 'late', name: 'Acquittals overdue by more than (days)', type: 'number', value: 30 },
  ],
  rules: {
    noagreement: { name: 'Payment with no agreement', how: 'Every payment must have an agreement number that is in the register.', next: 'Ask for the signed agreement and who approved the payment.' },
    above: { name: 'Paid more than was approved', how: 'Payments for each agreement are added up and compared with the approved amount.', next: 'Look for an approved variation.' },
    early: { name: 'Paid before the agreement was signed', how: 'Payment dates are compared with the date signed.', next: 'Ask what bound the recipient at the time.' },
    overdue: { name: 'Paid while an acquittal was overdue', how: 'Payments to a recipient whose earlier acquittal was due and not received.', next: 'Ask who decided to keep paying, and why.' },
    acquit: { name: 'Acquittal overdue', how: 'Acquittals due before the balance date and not received.', next: 'Consider whether money may need to be returned (AASB 137).' },
    paid: { name: 'Register and payments differ', how: 'The amount paid in the register is compared with actual payments.', next: 'Find out which is right. The register often drives the note.' },
    twice: { name: 'Possible duplicate payment', how: 'Same agreement, amount and date.', next: 'Check the instalments in the agreement.' },
    year: { name: 'Payment outside the year', how: 'Payment dates must fall in the financial year.', next: 'Read the agreement to see which year the expense belongs to.' },
    ledger: { name: 'Ledger and payments differ', how: 'Payments are added by program and compared with the ledger.', next: 'Get the reconciliation. Accruals may explain it.' },
  },
  limits: ['It can’t tell whether the grant was a good decision or whether the recipient met its conditions.', 'Grants promised but not paid need a separate look at liabilities.', 'Recipients are matched on name, so different spellings are treated as different organisations.'],
  checklist: ['The register was tested for completeness against the ledger.', 'A sample of agreements was read for conditions and instalments.', 'Grants approved outside the program’s guidelines were considered.'],

  run({ data, set, has }, out) {
    const m = (v) => AT.fmt.money(v, 2), z = (v) => v ?? 0, reg = data.register, pay = data.payments, by = new Map(reg.map((g) => [g.id, g])), of = AT.group(pay, (p) => p.id), bal = set.balance, from = AT.yearStart(bal), label = (g) => (g.name ? `${g.id} · ${g.name}` : g.id), tag = (p) => [p.ref || p.id || AT.fmt.date(p.date), p.name].filter(Boolean).join(' · '), at = (x, i) => ({ at: [i, x._line] });
    out.ran('noagreement', pay.length); out.ran('above', reg.length); out.ran('twice', pay.length); out.ran('year', pay.filter((p) => p.date).length);
    for (const p of pay) if (!p.id || !by.has(p.id)) out.flag('noagreement', tag(p), `${m(z(p.amount))} paid ${AT.fmt.date(p.date)}. ${p.id ? `Agreement ${p.id} isn’t in the register.` : 'It has no agreement number.'}`, p.amount, at(p, 'payments'));
    const total = (g) => AT.sum(of.get(g.id) ?? [], (p) => p.amount);
    for (const g of reg) if (total(g) - z(g.value) > set.tolerance) out.flag('above', label(g), `Paid ${m(total(g))}. The approved amount is ${m(z(g.value))}.`, total(g) - z(g.value), at(g, 'register'));
    if (has('register', 'signed')) { const x = pay.filter((p) => p.date && by.get(p.id)?.signed); out.ran('early', x.length); for (const p of x) { const g = by.get(p.id); if (p.date < g.signed) out.flag('early', tag(p), `${m(z(p.amount))} paid ${AT.fmt.date(p.date)}. Agreement ${g.id} was signed ${AT.fmt.date(g.signed)}, ${AT.plural(AT.daysBetween(p.date, g.signed), 'day')} later.`, p.amount, at(p, 'payments')); } } else out.skip('early', 'Needs the date each agreement was signed');
    if (has('register', 'due')) {
      const open = reg.filter((g) => g.due && AT.daysBetween(g.due, bal) > set.late && !(g.received && g.received <= bal));
      out.ran('acquit', reg.filter((g) => g.due && g.due <= bal).length);
      for (const g of open) out.flag('acquit', label(g), `Due ${AT.fmt.date(g.due)}, ${AT.plural(AT.daysBetween(g.due, bal), 'day')} before the balance date. ${g.received ? `Received ${AT.fmt.date(g.received)}.` : 'Not received.'}`, g.value, at(g, 'register'));
      if (has('register', 'name')) { const late = AT.group(reg.filter((g) => g.due), (g) => AT.norm(g.name)); out.ran('overdue', pay.filter((p) => p.date).length); for (const p of pay) { const mine = by.get(p.id), who = AT.norm(mine?.name || p.name), g = (late.get(who) ?? []).find((x) => x.id !== p.id && p.date && AT.daysBetween(x.due, p.date) > set.late && !(x.received && x.received <= p.date)); if (g) out.flag('overdue', tag(p), `${m(z(p.amount))} paid ${AT.fmt.date(p.date)}. The acquittal for ${g.id} was due ${AT.fmt.date(g.due)}.`, p.amount, at(p, 'payments')); } } else out.skip('overdue', 'Needs recipients in the register');
    } else for (const r of ['acquit', 'overdue']) out.skip(r, 'Needs acquittal due dates');
    if (has('register', 'paid')) { out.ran('paid', reg.length); for (const g of reg) if (Math.abs(z(g.paid) - total(g)) > set.tolerance) out.flag('paid', label(g), `The register shows ${m(z(g.paid))}. Payments add to ${m(total(g))}.`, z(g.paid) - total(g), at(g, 'register')); } else out.skip('paid', 'Needs the amount paid in the register');
    const seen = new Map();
    for (const p of pay) { if (!p.id) continue; const k = `${p.id}|${p.amount}|${p.date}`; if (seen.has(k)) out.flag('twice', tag(p), `${m(z(p.amount))} on ${AT.fmt.date(p.date)}, the same agreement, amount and date as ${seen.get(k).ref || `line ${seen.get(k)._line}`}.`, p.amount, at(p, 'payments')); else seen.set(k, p); }
    for (const p of pay) if (p.date && (p.date < from || p.date > bal)) out.flag('year', tag(p), `${m(z(p.amount))} paid ${AT.fmt.date(p.date)}. The year runs from ${AT.fmt.date(from)} to ${AT.fmt.date(bal)}.`, p.amount, at(p, 'payments'));

    const programs = new Map(), bucket = (name) => { const k = AT.norm(name) || 'none', g = programs.get(k) ?? { program: name || 'No program', approved: 0, paid: 0, ledger: null }; programs.set(k, g); return g; };
    for (const g of reg) bucket(g.program).approved += z(g.value);
    for (const p of pay) { const g = bucket(by.get(p.id)?.program || p.program); g.paid = AT.round(g.paid + z(p.amount)); }
    if (has('ledger')) { for (const l of data.ledger) { const g = bucket(l.program); g.ledger = AT.round(z(g.ledger) + z(l.amount)); } out.ran('ledger', programs.size); for (const g of programs.values()) if (Math.abs(z(g.ledger) - g.paid) > Math.max(set.tolerance, 1)) out.flag('ledger', g.program, `The ledger has ${m(z(g.ledger))}. Payments add to ${m(g.paid)}.`, z(g.ledger) - g.paid); } else out.skip('ledger', 'Needs the ledger by program');
    const rows = [...programs.values()].map((g) => ({ ...g, diff: g.ledger == null ? null : AT.round(g.ledger - g.paid) })).sort((a, b) => b.paid - a.paid), sum = (k) => AT.sum(rows, (r) => r[k]);
    out.metric('Agreements', reg.length); out.metric('Payments', pay.length); out.metric('Paid', AT.sum(pay, (p) => p.amount), 'money', has('ledger') ? `Ledger shows ${AT.fmt.money(sum('ledger'))}` : '');
    out.table('programs', 'By program', [{ id: 'program', name: 'Program' }, { id: 'approved', name: 'Approved ($)', type: 'money' }, { id: 'paid', name: 'Paid ($)', type: 'money' }, ...(has('ledger') ? [{ id: 'ledger', name: 'Ledger ($)', type: 'money' }, { id: 'diff', name: 'Difference ($)', type: 'money' }] : [])], rows, { total: { program: 'Total', approved: sum('approved'), paid: sum('paid'), ledger: sum('ledger'), diff: sum('diff') } });
  },

  sample() {
    const r = new AT.Random(1919), orgs = ['Sample Arts Collective', 'Example Junior Football Club', 'Demo Community House', 'Trial Surf Lifesaving Club', 'Specimen Historical Society', 'Mock Farmers Market', 'Test Landcare Group', 'Placeholder Music Festival', 'Sample Seniors Network', 'Example Youth Theatre'], programs = ['Community events', 'Sport and recreation', 'Environment', 'Arts and culture'], reg = [], pay = [];
    let k = 0;
    for (let i = 1; i <= 48; i++) {
      const id = `GA${600 + i}`, org = `${orgs[i % 10]}${i > 10 ? ` ${['North', 'South', 'East', 'West'][Math.floor((i - 11) / 10)]}` : ''}`, program = r.pick(programs), signed = AT.addDays('2025-07-07', r.between(0, 150)), parts = r.between(1, 3), part = r.between(6, 90) * 500; let paid = 0;
      for (let p = 0; p < parts; p++) { const d = AT.addDays(signed, 14 + p * 70 + r.between(0, 9)); if (d <= '2026-06-26') { pay.push([`GP${3000 + ++k}`, id, org, d, part, program]); paid += part; } }
      const due = AT.addDays(signed, 420); reg.push([id, org, program, parts * part, signed, paid, due, '']);
    }
    const g = (n) => reg.find((x) => x[0] === `GA${600 + n}`), first = (n) => pay.find((x) => x[1] === `GA${600 + n}`);
    first(5)[1] = 'GA999';
    const p5 = pay.find((x) => x[1] === 'GA999'); g(5)[5] = AT.sum(pay.filter((x) => x[1] === 'GA605'), (x) => x[4]);
    first(12)[4] += 40000; g(12)[5] = AT.sum(pay.filter((x) => x[1] === 'GA612'), (x) => x[4]); g(18)[4] = AT.addDays(first(18)[3], 11); g(25)[5] += 7500;
    const f = first(31); pay.push([`GP${3000 + ++k}`, f[1], f[2], f[3], f[4], f[5]]); g(31)[3] += f[4]; g(31)[5] += f[4]; g(37)[6] = '2026-03-31'; g(37)[7] = '';
    reg.push(['GA540', g(44)[1], g(44)[2], 26000, '2024-06-03', 0, '2025-06-30', '2026-06-01']);
    const totals = programs.map((p) => [p, AT.sum(pay.filter((x) => (reg.find((y) => y[0] === x[1])?.[2] ?? x[5]) === p), (x) => x[4])]); totals[2][1] += 18000;
    const ref = (x) => x[0];
    return {
      inputs: { register: { name: 'grants-register-2025-26.csv (made up)', rows: [['Agreement number', 'Recipient', 'Program', 'Approved amount', 'Date signed', 'Paid this year', 'Acquittal due', 'Acquittal received'], ...reg] }, payments: { name: 'grant-payments-2025-26.csv (made up)', ledger: AT.sum(totals, (x) => x[1]), ledgerSource: 'Trial balance, account 6500', rows: [['Payment number', 'Agreement number', 'Recipient', 'Payment date', 'Amount', 'Program'], ...pay] }, ledger: { name: 'grants-by-program.csv (made up)', rows: [['Program', 'Amount'], ...totals] } },
      planted: { noagreement: [ref(p5)], above: ['GA612'], early: [ref(first(18))], overdue: pay.filter((x) => x[1] === 'GA644' && x[3] < '2026-06-01').map(ref), acquit: ['GA637'], paid: ['GA625'], twice: [`GP${3000 + k}`], ledger: ['Environment'] },
    };
  },
});
