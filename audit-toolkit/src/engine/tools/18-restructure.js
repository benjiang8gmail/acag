// Tool 18. Restructure transfers.

AT.tool({
  id: 'restructure', rank: 18, name: 'Restructure transfers', short: 'Restructures',
  purpose: 'Matches what one agency gave up with what the other took on, and both with the allocation statement they signed.',
  evidence: { text: 'Victoria’s guide to restructures says both departments must sign a statement that lists what is transferring.', source: 'DTF, Machinery of government changes operating manual', url: 'https://www.dtf.vic.gov.au/sites/default/files/2024-10/Machinery-of-government-changes-VPS-operating-manual-%28updated-February-2020%29.pdf' },
  area: 'Equity',
  standards: ['AASB 1004', 'FRD 119A', 'ASA 500'],
  objective: 'Establish whether assets and liabilities moved in a restructure are complete, agree between agencies and are recorded as contributions by owners.',
  inputs: [
    { id: 'gave', name: 'Transferring agency’s list', required: true, total: 'amount', ledgerName: 'Net amount removed from its ledger', help: 'What it removed from its books. Liabilities can be negative.', columns: [
      { id: 'ref', name: 'Item', type: 'id', required: true, also: ['item id', 'asset id', 'reference', 'account', 'item number'] },
      { id: 'text', name: 'Description', type: 'text', also: ['details', 'name'] },
      { id: 'type', name: 'Type', type: 'text', also: ['class', 'category', 'account type'] },
      { id: 'amount', name: 'Amount', type: 'money', required: true, also: ['carrying amount', 'value', 'net book value', 'balance'] },
      { id: 'date', name: 'Date removed', type: 'date', also: ['transfer date', 'date', 'effective date', 'posting date'] },
      { id: 'against', name: 'Recorded against', type: 'text', also: ['other side', 'offset', 'contra account', 'recorded in'] }] },
    { id: 'took', name: 'Receiving agency’s list', required: true, total: 'amount', ledgerName: 'Net amount added to its ledger', help: 'What it added to its books.', columns: [
      { id: 'ref', name: 'Item', type: 'id', required: true, also: ['item id', 'asset id', 'reference', 'account', 'item number', 'old item'] },
      { id: 'text', name: 'Description', type: 'text', also: ['details', 'name'] },
      { id: 'type', name: 'Type', type: 'text', also: ['class', 'category', 'account type'] },
      { id: 'amount', name: 'Amount', type: 'money', required: true, also: ['carrying amount', 'value', 'net book value', 'balance'] },
      { id: 'date', name: 'Date added', type: 'date', also: ['transfer date', 'date', 'effective date', 'posting date'] },
      { id: 'against', name: 'Recorded against', type: 'text', also: ['other side', 'offset', 'contra account', 'recorded in'] }] },
    { id: 'signed', name: 'Signed allocation statement', total: 'amount', ledgerName: 'Net amount in the signed statement', help: 'The list both agencies signed.', columns: [
      { id: 'ref', name: 'Item', type: 'id', required: true, also: ['item id', 'asset id', 'reference', 'account', 'item number'] },
      { id: 'text', name: 'Description', type: 'text', also: ['details', 'name'] },
      { id: 'amount', name: 'Amount', type: 'money', required: true, also: ['agreed amount', 'carrying amount', 'value', 'net book value'] }] },
  ],
  settings: [
    { id: 'date', name: 'Date of the restructure', type: 'date', value: null, help: 'From the order or declaration. Leave it blank to skip the date check.' },
    { id: 'tolerance', name: 'Tolerance per item', type: 'money', value: 1 },
    { id: 'equity', name: 'Words that mean it went through equity', type: 'text', value: 'contributed capital, equity, contribution by owners, contributions by owners' },
  ],
  rules: {
    lost: { name: 'Given up, but not taken on', how: 'Every item one agency removed must be in the other’s list.', next: 'Find out who controls it now. It may be in nobody’s report.' },
    found: { name: 'Taken on, but not given up', how: 'Every item one agency added must be in the other’s list.', next: 'Check that it isn’t in both reports.' },
    amount: { name: 'Amounts differ', how: 'The two agencies’ amounts for each item are compared.', next: 'The receiving agency should use the carrying amount in the transferring agency’s books.' },
    unsigned: { name: 'Not in the signed statement', how: 'Every transferred item must be in the statement both agencies signed.', next: 'Get an amended statement, or evidence of who agreed to it.' },
    statement: { name: 'Differs from the signed statement', how: 'The receiving agency’s amount is compared with the signed amount.', next: 'Ask whether the statement was updated after signing.' },
    absent: { name: 'In the signed statement, but not transferred', how: 'Every signed item must be in at least one agency’s list.', next: 'Ask both agencies where it went.' },
    date: { name: 'Recorded on the wrong date', how: 'Dates are compared with the date of the restructure.', next: 'Check depreciation and income between the two dates.' },
    equity: { name: 'Not recorded through equity', how: 'Transfers between government agencies are usually contributions by owners, not income or expenses.', next: 'Check for a designation under FRD 119A, then correct the entry.' },
    twice: { name: 'Listed twice', how: 'Items must be unique in each list.', next: 'Remove the repeat.' },
  },
  limits: ['It matches on item numbers. If the receiving agency renumbered items, add the old number to its list first.', 'It can’t tell whether something was left off both lists. Compare the function’s ledger before and after.', 'It doesn’t test staff entitlements. Use the pay and leave check for those.'],
  checklist: ['The date agrees to the order or declaration.', 'The signed statement has both signatures.', 'Contracts, leases and legal claims that moved were considered.', 'Comparative figures and the restructure note were checked in both reports.'],

  run({ data, set, has }, out) {
    const m = (v) => AT.fmt.money(v), z = (v) => v ?? 0, name = (x) => (x.text ? `${x.ref} · ${x.text}` : x.ref), { both, onlyA, onlyB, repeatsA, repeatsB } = AT.matchLists(data.gave, data.took, (x) => x.ref), at = (x, i) => ({ at: [i, x._line] });
    out.ran('lost', data.gave.length); out.ran('found', data.took.length); out.ran('amount', both.length); out.ran('twice', data.gave.length + data.took.length);
    for (const x of onlyA) out.flag('lost', name(x), `${m(z(x.amount))} was removed by the transferring agency. The receiving agency hasn’t recorded it.`, x.amount, at(x, 'gave'));
    for (const x of onlyB) out.flag('found', name(x), `${m(z(x.amount))} was recorded by the receiving agency. The transferring agency hasn’t removed it.`, x.amount, at(x, 'took'));
    for (const [k, list] of repeatsA) out.flag('twice', name(list[1]), `Listed ${list.length} times by the transferring agency.`, list[1].amount, at(list[1], 'gave'));
    for (const [k, list] of repeatsB) out.flag('twice', name(list[1]), `Listed ${list.length} times by the receiving agency.`, list[1].amount, at(list[1], 'took'));
    for (const [a, b] of both) if (Math.abs(z(a.amount) - z(b.amount)) > set.tolerance) { const why = AT.explainDifference(b.amount, a.amount); out.flag('amount', name(a), `Given up at ${m(z(a.amount))}. Taken on at ${m(z(b.amount))}.${why ? ` ${why}` : ''}`, z(b.amount) - z(a.amount), at(b, 'took')); }

    if (has('signed')) {
      const signed = new Map(data.signed.map((x) => [x.ref, x])), moved = new Map([...data.gave, ...data.took].map((x) => [x.ref, x])), took = new Map(data.took.map((x) => [x.ref, x]));
      out.ran('unsigned', moved.size); out.ran('absent', signed.size);
      for (const [k, x] of moved) if (!signed.has(k)) out.flag('unsigned', name(x), `${m(z(x.amount))} was transferred. The signed statement doesn’t list it.`, x.amount, at(x, took.has(k) ? 'took' : 'gave'));
      for (const [k, x] of signed) { if (!moved.has(k)) { out.flag('absent', name(x), `Signed at ${m(z(x.amount))}. Neither agency has recorded the transfer.`, x.amount, at(x, 'signed')); continue; } const b = took.get(k); if (!b) continue; out.ran('statement', 1); if (Math.abs(z(b.amount) - z(x.amount)) > set.tolerance) out.flag('statement', name(x), `Signed at ${m(z(x.amount))}. Recorded by the receiving agency at ${m(z(b.amount))}.`, z(b.amount) - z(x.amount), at(b, 'took')); }
    } else for (const r of ['unsigned', 'statement', 'absent']) out.skip(r, 'Needs the signed allocation statement');

    const words = AT.list(set.equity).map(AT.norm), sides = [['gave', 'transferring'], ['took', 'receiving']];
    for (const [id, who] of sides) {
      if (has(id, 'date') && set.date) {
        const x = data[id].filter((r) => r.date);
        out.ran('date', x.length);
        for (const [d, rows] of AT.group(x.filter((r) => r.date !== set.date), (r) => r.date)) {
          // One date for most of a list is one mistake, not one for every item.
          if (rows.length > 5 && rows.length > x.length / 2) out.flag('date', `${who === 'receiving' ? 'Receiving' : 'Transferring'} agency’s list`, `${AT.fmt.count(rows.length)} of ${AT.plural(x.length, 'item')} are dated ${AT.fmt.date(d)}. The restructure took effect on ${AT.fmt.date(set.date)}.`, null, at(rows[0], id));
          else for (const r of rows) out.flag('date', name(r), `The ${who} agency used ${AT.fmt.date(d)}. The restructure took effect on ${AT.fmt.date(set.date)}.`, r.amount, at(r, id));
        }
      }
      if (has(id, 'against')) { const x = data[id].filter((r) => r.against); out.ran('equity', x.length); for (const r of x) if (!words.some((w) => AT.norm(r.against).includes(w))) out.flag('equity', name(r), `The ${who} agency recorded it against ${AT.quote(r.against)}.`, r.amount, at(r, id)); }
    }
    if (out.result.rules.date.state === 'skipped') out.skip('date', 'Needs dates in either list and the date of the restructure');
    if (out.result.rules.equity.state === 'skipped') out.skip('equity', 'Needs the account each item was recorded against');

    const types = new Map(), add = (x, k) => { const t = AT.norm(x.type) || 'no type', g = types.get(t) ?? { type: x.type || 'No type', gave: 0, took: 0, signed: 0 }; g[k] = AT.round(g[k] + z(x.amount)); types.set(t, g); }, typeOf = new Map([...data.gave, ...data.took].map((x) => [x.ref, x.type]));
    data.gave.forEach((x) => add(x, 'gave')); data.took.forEach((x) => add(x, 'took')); (data.signed ?? []).forEach((x) => add({ ...x, type: typeOf.get(x.ref) }, 'signed'));
    const rows = [...types.values()].map((g) => ({ ...g, diff: AT.round(g.took - g.gave) })), sum = (k) => AT.sum(rows, (r) => r[k]);
    out.metric('Items given up', data.gave.length); out.metric('Items taken on', data.took.length); out.metric('Net assets given up', sum('gave'), 'money'); out.metric('Net assets taken on', sum('took'), 'money');
    out.table('types', 'Contributions by owners, by type', [{ id: 'type', name: 'Type' }, { id: 'gave', name: 'Given up ($)', type: 'money' }, { id: 'took', name: 'Taken on ($)', type: 'money' }, { id: 'diff', name: 'Difference ($)', type: 'money' }, ...(has('signed') ? [{ id: 'signed', name: 'Signed statement ($)', type: 'money' }] : [])], rows, { sheet: 'Contributions by owners', total: { type: 'Net', gave: sum('gave'), took: sum('took'), diff: sum('diff'), signed: sum('signed') } });
  },

  sample() {
    const r = new AT.Random(1818), kinds = [['Buildings', 'BLD', 12, 380, 4200, 1, 'Visitor centre'], ['Plant and equipment', 'PLT', 22, 9, 160, 1, 'Works vehicle'], ['Receivables', 'REC', 9, 4, 95, 1, 'Permit fees owed'], ['Payables', 'PAY', 8, 6, 120, -1, 'Contractor invoices'], ['Employee provisions', 'EMP', 5, 40, 310, -1, 'Leave for transferring staff']], gave = [], took = [], signed = [];
    for (const [type, code, count, lo, hi, sign, text] of kinds) for (let i = 1; i <= count; i++) { const ref = `${code}-${String(i).padStart(3, '0')}`, amount = sign * r.between(lo, hi) * 1000; gave.push([ref, `${text} ${i}`, type, amount, '2026-01-01', 'Contributed capital']); took.push([ref, `${text} ${i}`, type, amount, '2026-01-01', 'Contributed capital']); signed.push([ref, `${text} ${i}`, amount]); }
    const g = (ref) => gave.findIndex((x) => x[0] === ref), t = (ref) => took.findIndex((x) => x[0] === ref), s = (ref) => signed.findIndex((x) => x[0] === ref);
    took.splice(t('PLT-007'), 1); took[t('BLD-004')][3] += 185000; signed.splice(s('REC-003'), 1); signed[s('PAY-002')][2] -= 12000; took[t('BLD-009')][4] = '2026-02-01'; took[t('PLT-015')][5] = 'Other income'; gave.push([...gave[g('REC-006')]]);
    signed.push(['BLD-040', 'Ranger station', 610000]); took.push(['PLT-055', 'Radio equipment', 'Plant and equipment', 74000, '2026-01-01', 'Contributed capital']); signed.push(['PLT-055', 'Radio equipment', 74000]); signed[s('BLD-004')][2] = took[t('BLD-004')][3];
    const head = ['Item', 'Description', 'Type', 'Amount'];
    return {
      settings: { date: '2026-01-01' },
      inputs: { gave: { name: 'given-up-by-Department-of-Examples.csv (made up)', ledger: AT.sum(gave, (x) => x[3]), ledgerSource: 'Journal 88120', rows: [[...head, 'Date removed', 'Recorded against'], ...gave] }, took: { name: 'taken-on-by-Department-of-Samples.csv (made up)', ledger: AT.sum(took, (x) => x[3]), ledgerSource: 'Journal 41077', rows: [[...head, 'Date added', 'Recorded against'], ...took] }, signed: { name: 'signed-allocation-statement.csv (made up)', rows: [['Item', 'Description', 'Amount'], ...signed] } },
      planted: { lost: ['PLT-007'], found: ['PLT-055'], amount: ['BLD-004'], unsigned: ['REC-003'], statement: ['PAY-002'], absent: ['BLD-040'], date: ['BLD-009'], equity: ['PLT-015'], twice: ['REC-006'] },
    };
  },
});
