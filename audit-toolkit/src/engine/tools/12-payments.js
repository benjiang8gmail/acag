// Tool 12. Payment authority check.

AT.tool({
  id: 'payments', rank: 12, name: 'Payment authority check', short: 'Payment authority',
  purpose: 'Checks that every payment was approved in time by someone with the authority, for the right amount and type of spending, on that day.',
  evidence: { text: 'In 2024–25 the federal Treasury disclosed eight payments, worth about $2.3 billion, approved by officials who hadn’t been authorised in writing.', source: 'Maddocks, Appropriate appropriations', url: 'https://www.maddocks.com.au/insights/appropriate-appropriations-lessons-from-treasurys-unauthorised-payments-under-the-energy-bill-extension-program' },
  area: 'Expenses',
  standards: ['Standing Directions 2018', 'ASA 250', 'ASA 330'],
  objective: 'Establish whether payments were approved in line with the entity’s delegations and the law.',
  inputs: [
    { id: 'payments', name: 'Payments listing', required: true, total: 'amount', ledgerName: 'Payments in the ledger', help: 'One line per invoice paid.', columns: [
      { id: 'id', name: 'Payment number', type: 'id', required: true, also: ['payment no', 'payment id', 'voucher', 'document number', 'transaction id'] },
      { id: 'supplier', name: 'Supplier ID', type: 'id', also: ['vendor id', 'vendor no', 'supplier no', 'creditor'] },
      { id: 'name', name: 'Supplier name', type: 'text', also: ['vendor name', 'supplier', 'payee'] },
      { id: 'invoice', name: 'Invoice number', type: 'id', also: ['invoice no', 'invoice', 'supplier invoice'] },
      { id: 'invoiced', name: 'Invoice date', type: 'date', also: ['date of invoice'] },
      { id: 'order', name: 'Order number', type: 'id', also: ['purchase order', 'po number', 'po', 'order no'] },
      { id: 'ordered', name: 'Order date', type: 'date', also: ['po date', 'purchase order date'] },
      { id: 'paid', name: 'Payment date', type: 'date', required: true, also: ['date paid', 'paid on'] },
      { id: 'amount', name: 'Amount', type: 'money', required: true, also: ['payment amount', 'invoice amount', 'total'] },
      { id: 'type', name: 'Category', type: 'text', also: ['spend category', 'expense type', 'type of spending'] },
      { id: 'requester', name: 'Requested by', type: 'id', also: ['requester', 'raised by', 'entered by'] },
      { id: 'approver', name: 'Approved by', type: 'id', also: ['approver', 'authorised by', 'delegate'] },
      { id: 'approved', name: 'Approval date', type: 'date', also: ['date approved', 'approved on'] }] },
    { id: 'delegations', name: 'Delegations', help: 'Who can approve what, up to how much, and between which dates.', columns: [
      { id: 'person', name: 'Person', type: 'id', required: true, also: ['user', 'user id', 'delegate', 'officer', 'approver'] },
      { id: 'limit', name: 'Limit', type: 'money', required: true, also: ['financial limit', 'delegation limit', 'amount'] },
      { id: 'type', name: 'Category', type: 'text', also: ['spend category', 'type of spending', 'scope'] },
      { id: 'from', name: 'From', type: 'date', also: ['start date', 'effective from', 'valid from'] },
      { id: 'to', name: 'To', type: 'date', also: ['end date', 'effective to', 'valid to', 'expiry'] }] },
  ],
  settings: [
    { id: 'all', name: 'Category words that cover everything', type: 'text', value: 'All, Any' },
    { id: 'orderFrom', name: 'An order is needed from', type: 'money', value: 10000 },
    { id: 'splitDays', name: 'Split payments: invoices within (days)', type: 'number', value: 7 },
    { id: 'splitShare', name: 'Split payments: each at least this share of the limit', type: 'pct', value: 0.4 },
  ],
  rules: {
    blank: { name: 'No approver recorded', how: 'Every payment needs an approver.', next: 'Ask for the approval.' },
    authority: { name: 'Approver had no delegation on the day', how: 'The approver must have a delegation in force on the approval date.', next: 'Get the signed instrument. If there isn’t one, consider whether the payment was lawful (ASA 250).' },
    type: { name: 'Delegation doesn’t cover this type of spending', how: 'The payment’s category must be one the approver can approve.', next: 'Check the category first, then the instrument.' },
    limit: { name: 'Above the approver’s limit', how: 'The amount is compared with the limit in force on the approval date.', next: 'Check whether the limit includes GST, then ask who should have approved it.' },
    self: { name: 'Requested and approved by the same person', how: 'The two user IDs are compared.', next: 'Test the purchase in full and report the control weakness.' },
    late: { name: 'Approved after it was paid', how: 'The approval date is compared with the payment date.', next: 'Ask how the system released it.' },
    order: { name: 'Order raised after the invoice', how: 'The order date is compared with the invoice date.', next: 'Ask who committed the entity, and when.' },
    noorder: { name: 'No purchase order', how: 'Payments at or above the setting with no order number.', next: 'Check whether this type of spending is exempt from orders.' },
    split: { name: 'Possible split purchase', how: 'Several invoices from one supplier, close together, each under the approver’s limit but over it in total.', next: 'Read the invoices. Ask why they weren’t one order.' },
    twice: { name: 'Possible duplicate payment', how: 'Same supplier and invoice number ignoring punctuation, or same supplier, amount and invoice date.', next: 'Check the invoices, then whether the supplier refunded it.' },
  },
  limits: ['It relies on the delegation list being complete. Agree it to the signed instruments.', 'It can’t tell whether goods arrived or whether the price was fair.', 'Acting arrangements recorded on paper need to be added to the list first.'],
  checklist: ['The delegation list was agreed to the signed instruments.', 'Acting and temporary delegations are in the list.', 'Any payment without lawful authority was discussed with the engagement leader.'],

  run({ data, set, has }, out) {
    const list = data.payments, m = (v) => AT.fmt.money(v, 2), at = (p) => ({ at: ['payments', p._line] }), who = (p) => (p.name ? `${p.id} · ${p.name}` : p.id), any = AT.list(set.all).map(AT.norm), limits = new Map();
    if (has('payments', 'approver')) { out.ran('blank', list.length); for (const p of list) if (!p.approver) out.flag('blank', who(p), `${m(p.amount)} paid ${AT.fmt.date(p.paid)} with no approver.`, p.amount, at(p)); } else out.skip('blank', 'Needs approvers');

    if (has('delegations') && has('payments', 'approver')) {
      const by = AT.group(data.delegations, (d) => d.person);
      for (const p of list) {
        if (!p.approver) continue;
        const when = p.approved || p.paid, mine = by.get(p.approver) ?? [], live = mine.filter((d) => (!d.from || d.from <= when) && (!d.to || d.to >= when)), covers = live.filter((d) => !d.type || any.includes(AT.norm(d.type)) || !p.type || AT.list(d.type).some((t) => AT.norm(t) === AT.norm(p.type)));
        out.ran('authority', 1);
        if (!live.length) { const last = mine.filter((d) => d.to && d.to < when).sort((a, b) => b.to.localeCompare(a.to))[0], next = mine.filter((d) => d.from && d.from > when)[0]; out.flag('authority', who(p), `${p.approver} approved ${m(p.amount)} on ${AT.fmt.date(when)}. ${!mine.length ? 'They aren’t on the delegations list.' : last ? `Their delegation ended on ${AT.fmt.date(last.to)}.` : `Their delegation started on ${AT.fmt.date(next?.from)}.`}`, p.amount, at(p)); continue; }
        out.ran('type', 1);
        if (!covers.length) { out.flag('type', who(p), `${p.approver} can approve ${live.map((d) => d.type).join(', ')}. This payment is for ${p.type}.`, p.amount, at(p)); continue; }
        const limit = Math.max(...covers.map((d) => d.limit ?? 0));
        limits.set(p, limit);
        out.ran('limit', 1);
        if (p.amount > limit + 0.005) out.flag('limit', who(p), `${p.approver} approved ${m(p.amount)}. Their limit was ${m(limit)}.`, p.amount, at(p));
      }
    } else for (const r of ['authority', 'type', 'limit', 'split']) out.skip(r, 'Needs the delegations list and approvers');

    if (has('payments', 'requester') && has('payments', 'approver')) { out.ran('self', list.length); for (const p of list) if (p.approver && p.approver === p.requester) out.flag('self', who(p), `${p.approver} requested and approved ${m(p.amount)}.`, p.amount, at(p)); } else out.skip('self', 'Needs requesters and approvers');
    if (has('payments', 'approved')) { const x = list.filter((p) => p.approved && p.paid); out.ran('late', x.length); for (const p of x) if (p.approved > p.paid) out.flag('late', who(p), `Paid ${AT.fmt.date(p.paid)}, approved ${AT.fmt.date(p.approved)}, ${AT.plural(AT.daysBetween(p.paid, p.approved), 'day')} later.`, p.amount, at(p)); } else out.skip('late', 'Needs approval dates');
    if (has('payments', 'ordered') && has('payments', 'invoiced')) { const x = list.filter((p) => p.ordered && p.invoiced); out.ran('order', x.length); for (const p of x) if (p.ordered > p.invoiced) out.flag('order', who(p), `Invoiced ${AT.fmt.date(p.invoiced)}, ordered ${AT.fmt.date(p.ordered)}.`, p.amount, at(p)); } else out.skip('order', 'Needs order and invoice dates');
    if (has('payments', 'order')) { const x = list.filter((p) => p.amount >= set.orderFrom); out.ran('noorder', x.length); for (const p of x) if (!p.order) out.flag('noorder', who(p), `${m(p.amount)} paid ${AT.fmt.date(p.paid)} without an order number.`, p.amount, at(p)); } else out.skip('noorder', 'Needs order numbers');

    const supplier = (p) => p.supplier || AT.norm(p.name), day = (p) => p.invoiced || p.paid;
    if (limits.size) {
      const groups = AT.group(list.filter((p) => limits.has(p) && p.amount < limits.get(p) && p.amount >= limits.get(p) * set.splitShare && supplier(p) && day(p)), (p) => `${supplier(p)}|${p.approver}`);
      out.ran('split', groups.size);
      for (const g of groups.values()) {
        g.sort((a, b) => day(a).localeCompare(day(b)));
        for (let i = 0; i < g.length;) { let j = i; while (j + 1 < g.length && AT.daysBetween(day(g[i]), day(g[j + 1])) <= set.splitDays) j++; const run = g.slice(i, j + 1), total = AT.sum(run, (p) => p.amount); if (run.length > 1 && total > limits.get(run[0])) out.flag('split', run.map((p) => p.id).join(' and '), `${run.length} invoices from ${run[0].name || run[0].supplier} between ${AT.fmt.date(day(run[0]))} and ${AT.fmt.date(day(run[run.length - 1]))}, ${m(total)} in total. ${run[0].approver} can approve ${m(limits.get(run[0]))}.`, total, at(run[0])); i = j + 1; }
      }
    }
    if (has('payments', 'invoice') || has('payments', 'invoiced')) {
      out.ran('twice', list.length);
      const seen = new Map(), flagged = new Set(), check = (key, p, how) => { const a = seen.get(key); if (a && !flagged.has(p)) { flagged.add(p); out.flag('twice', who(p), `${m(p.amount)}, ${how} as ${a.id}, paid ${AT.fmt.date(a.paid)}.`, p.amount, at(p)); } else if (!a) seen.set(key, p); };
      for (const p of list) if (p.amount > 0 && supplier(p)) { if (p.invoice) check(`n|${supplier(p)}|${p.invoice.replace(/[^A-Z0-9]/g, '').replace(/^0+/, '')}`, p, 'same supplier and invoice number'); if (p.invoiced) check(`a|${supplier(p)}|${p.amount}|${p.invoiced}`, p, 'same supplier, amount and invoice date'); }
    } else out.skip('twice', 'Needs invoice numbers or dates');

    out.metric('Payments tested', list.length); out.metric('Value', AT.sum(list, (p) => p.amount), 'money');
    if (has('payments', 'approver')) out.table('people', 'By approver', [{ id: 'person', name: 'Approver' }, { id: 'count', name: 'Payments', type: 'count' }, { id: 'amount', name: 'Value ($)', type: 'money' }, { id: 'largest', name: 'Largest ($)', type: 'money' }, { id: 'issues', name: 'Exceptions', type: 'count' }], [...AT.group(list, (p) => p.approver || 'None')].map(([person, ps]) => { const ids = new Set(ps.map((p) => p._line)); return { person, count: ps.length, amount: AT.sum(ps, (p) => p.amount), largest: AT.largest(ps, (p) => p.amount), issues: out.result.exceptions.filter((x) => ids.has(x.at?.[1])).length }; }).sort((a, b) => b.amount - a.amount));
  },

  sample() {
    const r = new AT.Random(1213), rows = [], suppliers = ['Sample Civil Pty Ltd', 'Example Paving Pty Ltd', 'Demo Office Supplies', 'Trial Consulting Group', 'Specimen Security Services', 'Mock Cleaning Pty Ltd', 'Test Fleet Services', 'Placeholder Electrical'], kind = ['Capital works', 'Capital works', 'Goods and services', 'Consultants', 'Goods and services', 'Goods and services', 'Goods and services', 'Capital works'];
    const deleg = [['CEO01', 5000000, 'All', '2024-07-01', ''], ['DIR01', 500000, 'All', '2024-07-01', ''], ['DIR02', 500000, 'All', '2024-07-01', '2025-12-31'], ['DIR03', 500000, 'All', '2026-01-01', ''], ['MGR01', 50000, 'Goods and services', '2024-07-01', ''], ['MGR02', 50000, 'Capital works', '2024-07-01', '']];
    for (let i = 1; i <= 210; i++) {
      const s = r.int(8), invoiced = AT.addDays('2025-07-03', Math.floor(i * 340 / 210)), big = r.int(6) === 0, amount = r.between(big ? 6000000 : 90000, big ? 39000000 : 1900000) / 100;
      const approver = amount > 50000 || kind[s] === 'Consultants' ? (invoiced < '2025-12-15' ? r.pick(['DIR01', 'DIR02']) : r.pick(['DIR01', 'DIR03'])) : kind[s] === 'Capital works' ? 'MGR02' : 'MGR01', approved = AT.addDays(invoiced, r.between(16, 20));
      rows.push([`PAY${20000 + i}`, `V${300 + s}`, suppliers[s], `${['SC', 'EP', 'DO', 'TC', 'SS', 'MC', 'TF', 'PE'][s]}-${1000 + i}`, invoiced, `PO${5000 + i}`, AT.addDays(invoiced, -r.between(5, 40)), AT.addDays(approved, r.between(1, 6)), amount, kind[s], `OFF${String(r.between(1, 9)).padStart(2, '0')}`, invoiced < '2025-12-15' || approver !== 'DIR02' ? approver : 'DIR01', approved]);
    }
    const p = (i) => rows.find((x) => x[0] === `PAY${20000 + i}`), small = (i, s) => Object.assign(p(i), { 1: `V${300 + s}`, 2: suppliers[s], 9: kind[s] });
    for (const i of [110, 111]) if (p(i)[11] === 'DIR03' && p(i)[12] < '2026-01-01') p(i)[11] = 'DIR01';
    p(15)[11] = ''; small(120, 0); p(120)[8] = 212400; p(120)[11] = 'DIR02'; small(48, 0); p(48)[8] = 23800; p(48)[11] = 'MGR01'; small(66, 2); p(66)[8] = 68250; p(66)[11] = 'MGR01'; p(77)[10] = p(77)[11]; p(90)[12] = AT.addDays(p(90)[7], 9);
    p(102)[6] = AT.addDays(p(102)[4], 6); p(135)[5] = ''; p(135)[6] = ''; p(135)[8] = Math.max(p(135)[8], 14200);
    small(150, 6); small(151, 6); for (const [i, a] of [[150, 41800], [151, 38650]]) { p(i)[8] = a; p(i)[11] = 'MGR01'; p(i)[4] = i === 150 ? '2026-03-02' : '2026-03-04'; p(i)[6] = '2026-02-24'; p(i)[12] = '2026-03-19'; p(i)[7] = '2026-03-24'; }
    rows.push([...p(170)]); Object.assign(rows.at(-1), { 0: 'PAY20299', 3: p(170)[3].replace('-', ' '), 7: AT.addDays(p(170)[7], 21), 5: 'PO5299', 12: AT.addDays(p(170)[7], 18) });
    return {
      inputs: { payments: { name: 'payments-listing-2025-26.csv (made up)', ledger: AT.sum(rows, (x) => x[8]), ledgerSource: 'Payables control account', rows: [['Payment number', 'Supplier ID', 'Supplier name', 'Invoice number', 'Invoice date', 'Order number', 'Order date', 'Payment date', 'Amount', 'Category', 'Requested by', 'Approved by', 'Approval date'], ...rows] }, delegations: { name: 'delegations-register.csv (made up)', rows: [['Person', 'Limit', 'Category', 'From', 'To'], ...deleg] } },
      planted: { blank: ['PAY20015'], authority: ['PAY20120'], type: ['PAY20048'], limit: ['PAY20066'], self: ['PAY20077'], late: ['PAY20090'], order: ['PAY20102'], noorder: ['PAY20135'], split: ['PAY20150 and PAY20151'], twice: ['PAY20299'] },
    };
  },
});
