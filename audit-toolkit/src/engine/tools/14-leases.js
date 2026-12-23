// Tool 14. Lease recalculation (AASB 16).

const PER_YEAR = { monthly: 12, month: 12, quarterly: 4, quarter: 4, 'half yearly': 2, 'six monthly': 2, annually: 1, annual: 1, yearly: 1, year: 1 };

/**
 * Work out one lease at a balance date. Payments sit at whole periods from the
 * start: 0, 1, 2 … when paid in advance and 1, 2, 3 … in arrears. Options
 * replace a term, to see what a common mistake would have given.
 */
const leaseAt = (l, balance, o = {}) => {
  const per = PER_YEAR[AT.norm(l.often)] ?? 12, advance = o.advance ?? l.advance, growth = o.growth ?? l.increase ?? 0, pay = l.payment * (o.scale ?? 1), end = o.end ?? l.lastDay;
  const months = Math.round(AT.monthsBetween(l.start, AT.addDays(end, 1))), n = Math.max(1, Math.round(months * per / 12)), i = o.nominal ? l.rate / per : (1 + l.rate) ** (1 / per) - 1;
  const payments = Array.from({ length: n }, (_, k) => ({ t: advance ? k : k + 1, amount: AT.round(pay * (1 + growth) ** Math.floor(k / per)) }));
  const period = (d) => AT.monthsBetween(l.start, d) * per / 12;
  // Days are counted to the morning after the balance date. An arrears payment due by then has been paid; an advance payment due that morning hasn't.
  const unpaid = (p, s) => p.t > s + (advance ? -1e-6 : 1e-3), owing = (s) => payments.reduce((a, p) => (unpaid(p, s) ? a + p.amount / (1 + i) ** (p.t - s) : a), 0);
  const yearFrom = AT.yearStart(balance), next = AT.addDays(balance, 1), started = l.start > yearFrom, s0 = started ? 0 : period(yearFrom), s1 = period(next);
  const first = owing(0), open = owing(s0), close = owing(s1), paid = payments.reduce((a, p) => (unpaid(p, s0) && !unpaid(p, s1) ? a + p.amount : a), 0);
  const asset0 = first + (l.costs ?? 0) - (l.incentive ?? 0), days = AT.daysBetween(l.start, end) + 1, used = AT.clamp(AT.daysBetween(l.start, next), 0, days);
  const inYear = AT.clamp(AT.daysBetween(started ? l.start : yearFrom, AT.addDays(end < balance ? end : balance, 1)), 0, days);
  const due = (from, to) => AT.round(payments.reduce((a, p) => { const y = (p.t - s1 - (advance ? 0 : 1e-3)) / per; return unpaid(p, s1) && y >= from - 1e-6 && y < to - 1e-6 ? a + p.amount : a; }, 0));
  return { liability: AT.round(close), current: AT.round(close - owing(s1 + per)), asset: AT.round(asset0 * (1 - used / days)), dep: AT.round(asset0 * inYear / days), interest: AT.round(close - open + paid), paid: AT.round(paid), first: AT.round(first), asset0: AT.round(asset0), bands: [due(0, 1), due(1, 5), due(5, 1e9)], undiscounted: due(0, 1e9) };
};
AT.leaseAt = leaseAt;

AT.tool({
  id: 'leases', rank: 14, name: 'Lease recalculation', short: 'Leases',
  purpose: 'Recalculates each lease’s liability, asset, interest and depreciation from its contract terms, and says which mistake explains a difference.',
  evidence: { text: 'New South Wales auditors found lease calculations that left out fixed rent increases.', source: 'Audit Office of NSW, State agencies 2026', url: 'https://www.audit.nsw.gov.au/sites/default/files/documents/Tabling%20report%20-%20State%20agencies%202026.pdf' },
  area: 'Liabilities',
  standards: ['AASB 16', 'FRD 104', 'ASA 540'],
  objective: 'Establish whether lease liabilities, right-of-use assets and the related expenses are measured in line with AASB 16.',
  inputs: [
    { id: 'leases', name: 'Lease register', required: true, total: 'liability', ledgerName: 'Lease liabilities in the ledger', help: 'One line per lease, with its terms and the balances recorded at the balance date.', columns: [
      { id: 'id', name: 'Lease ID', type: 'id', required: true, also: ['lease no', 'lease number', 'contract id', 'lease'] },
      { id: 'name', name: 'Description', type: 'text', also: ['property', 'asset', 'premises'] },
      { id: 'start', name: 'Start date', type: 'date', required: true, blankOk: true, also: ['commencement date', 'lease start'] },
      { id: 'end', name: 'End date', type: 'date', required: true, blankOk: true, also: ['expiry date', 'lease end', 'end of term'] },
      { id: 'payment', name: 'First payment', type: 'money', required: true, blankOk: true, also: ['payment', 'rent', 'payment amount', 'rent per period', 'initial payment'] },
      { id: 'often', name: 'Frequency', type: 'text', also: ['payment frequency', 'paid'] },
      { id: 'timing', name: 'Paid in advance or arrears', type: 'text', also: ['timing', 'payment timing', 'advance or arrears'] },
      { id: 'increase', name: 'Fixed yearly increase', type: 'pct', also: ['annual increase', 'fixed increase', 'escalation', 'escalator'] },
      { id: 'rate', name: 'Discount rate', type: 'pct', required: true, blankOk: true, also: ['ibr', 'incremental borrowing rate', 'interest rate', 'borrowing rate'] },
      { id: 'extend', name: 'Extension end date', type: 'date', also: ['option end date', 'extended end date', 'renewal end date'] },
      { id: 'certain', name: 'Extension reasonably certain', type: 'yes', also: ['reasonably certain', 'option likely', 'exercise option'] },
      { id: 'costs', name: 'Direct costs and make-good', type: 'money', also: ['initial direct costs', 'make good', 'restoration costs'] },
      { id: 'incentive', name: 'Incentives received', type: 'money', also: ['lease incentive', 'incentives'] },
      { id: 'liability', name: 'Lease liability', type: 'money', also: ['closing liability', 'liability at year end', 'closing lease liability'] },
      { id: 'current', name: 'Current part of the liability', type: 'money', also: ['current liability', 'current portion', 'current lease liability'] },
      { id: 'asset', name: 'Right-of-use asset', type: 'money', also: ['rou asset', 'closing right of use asset', 'carrying amount'] },
      { id: 'interest', name: 'Interest expense', type: 'money', also: ['interest', 'interest on lease'] },
      { id: 'dep', name: 'Depreciation', type: 'money', reduces: true, also: ['depreciation expense', 'rou depreciation'] }] },
  ],
  settings: [
    { id: 'balance', name: 'Balance date', type: 'date', value: (e) => e.balance },
    { id: 'compound', name: 'The discount rate is', type: 'select', value: 'effective', options: [['effective', 'A yearly rate (effective)'], ['nominal', 'Divided evenly by the periods (nominal)']] },
    { id: 'tolerance', name: 'Tolerance per lease', type: 'money', value: 200 },
    { id: 'pct', name: 'Tolerance as a share of the amount', type: 'pct', value: 0.0025, help: 'A difference must pass both. Mixing up advance and arrears moves a liability by less than 0.5%.' },
  ],
  rules: {
    liability: { name: 'Lease liability differs', how: 'The remaining payments, with fixed increases, are discounted to the balance date.', next: 'Agree the terms to the signed lease before raising it.' },
    asset: { name: 'Right-of-use asset differs', how: 'The first liability plus direct costs and make-good, less incentives, spread evenly over the lease term.', next: 'Check the term used and any impairment or changes to the lease.' },
    interest: { name: 'Interest expense differs', how: 'Closing liability − opening liability + payments made in the year.', next: 'Check that it isn’t included in rent expense as well.' },
    dep: { name: 'Depreciation differs', how: 'The first asset value ÷ days in the term × days in the year.', next: 'Check that the lease term was used, not the asset’s useful life.' },
    current: { name: 'Current part differs', how: 'The part of the liability that will be paid off in the next 12 months, after interest.', next: 'Correct the split. It affects the liquidity ratio.' },
    ended: { name: 'Lease has ended but still has a balance', how: 'The end date is before the balance date.', next: 'Ask whether the lease was renewed or is month to month.' },
    terms: { name: 'Terms missing or impossible', how: 'Every lease needs dates, a payment and a discount rate that make sense.', next: 'Get the signed lease.' },
  },
  limits: ['It doesn’t handle leases that changed part-way through their term. Treat each version as its own line.', 'CPI and market reviews are left out until they take effect, as AASB 16 requires.', 'It can’t judge whether an extension is reasonably certain or the discount rate is fair.'],
  checklist: ['Terms were agreed to signed leases for a sample.', 'A search was done for leases missing from the register, such as rent paid each month.', 'Right-of-use assets were tested for impairment.'],

  run({ data, set, has }, out) {
    const m = (v) => AT.fmt.money(v), bal = set.balance, from = AT.yearStart(bal), base = set.compound === 'nominal' ? { nominal: true } : {}, rows = [], bands = [0, 0, 0];
    const off = (a, b) => a != null && Math.abs(a - b) > Math.max(set.tolerance, Math.abs(b) * set.pct);
    out.ran('terms', data.leases.length); out.ran('ended', data.leases.length);
    for (const l of data.leases) {
      const label = l.name ? `${l.id} · ${l.name}` : l.id, at = { at: ['leases', l._line] };
      l.advance = /adv/i.test(l.timing ?? '') || !has('leases', 'timing'); l.lastDay = l.extend && l.certain ? l.extend : l.end;
      const gaps = [[!l.start, 'start date'], [!l.end, 'end date'], [!(l.payment > 0), 'payment'], [l.rate == null, 'discount rate']].filter((x) => x[0]).map((x) => x[1]);
      if (gaps.length || (l.end && l.start && l.end <= l.start)) { out.flag('terms', label, gaps.length ? `Missing ${gaps.join(' and ')}, so it can’t be recalculated.` : `It ends on ${AT.fmt.date(l.end)}, before it starts.`, l.liability, at); continue; }
      if (Math.abs(l.rate) >= 1 || Math.abs(l.increase ?? 0) >= 1) { out.flag('terms', label, `The discount rate is ${AT.fmt.rate(l.rate)} and the yearly increase is ${AT.fmt.rate(l.increase ?? 0)}. One looks wrong, so it can’t be recalculated.`, l.liability, at); continue; }
      if (l.often && !PER_YEAR[AT.norm(l.often)]) { out.flag('terms', label, `The app doesn’t know the payment frequency ${AT.quote(l.often)}. Use monthly, quarterly, half-yearly or annually.`, l.liability, at); continue; }
      if (l.lastDay <= bal) { if (Math.abs(l.liability ?? 0) > set.tolerance || Math.abs(l.asset ?? 0) > set.tolerance) out.flag('ended', label, `It ended on ${AT.fmt.date(l.lastDay)}. The register still has a liability of ${m(l.liability ?? 0)} and an asset of ${m(l.asset ?? 0)}.`, Math.max(Math.abs(l.liability ?? 0), Math.abs(l.asset ?? 0)), at); if (l.lastDay < from) continue; }
      if (l.start > bal) { out.note(`${label} starts after the balance date, so it wasn’t tested. It may need to be disclosed as a commitment.`); continue; }
      const c = AT.leaseAt(l, bal, base), alive = l.lastDay > bal;
      if (!alive) continue;
      c.bands.forEach((b, i) => { bands[i] += b; });
      rows.push({ id: l.id, name: l.name, term: AT.round(AT.daysBetween(l.start, l.lastDay) / 365.25, 1), liability: l.liability, liability2: c.liability, asset: l.asset, asset2: c.asset, interest: l.interest, interest2: c.interest, dep: l.dep, dep2: c.dep });
      // If one mistake explains the liability, the other balances may be wrong for the same reason.
      let used = c, cause = '';
      if (l.liability != null) {
        out.ran('liability', 1);
        if (off(l.liability, c.liability)) {
          const tries = [
            [{ growth: 0 }, l.increase ? `It leaves out the fixed increase of ${AT.fmt.rate(l.increase)} a year.` : ''], [{ advance: !l.advance }, `It treats payments as made in ${l.advance ? 'arrears' : 'advance'}.`], [{ scale: 1.1 }, 'It includes GST in the payments.'], [{ scale: 1 / 1.1 }, 'It takes GST off payments that already exclude it.'],
            [{ nominal: !base.nominal }, base.nominal ? 'It uses the rate as an effective yearly rate.' : 'It divides the yearly rate evenly by the number of periods.'], [{ end: l.end }, l.lastDay !== l.end ? 'It leaves out the extension, although the register says it is reasonably certain.' : ''], [{ end: l.extend }, l.extend && l.lastDay === l.end ? 'It includes an extension that the register says isn’t reasonably certain.' : ''],
          ].filter((t) => t[1]);
          for (const [o, words] of tries) { const alt = AT.leaseAt(l, bal, { ...base, ...o }); if (Math.abs(alt.liability - l.liability) <= Math.max(20, alt.liability * 0.001)) { used = alt; cause = words; break; } }
          if (!cause && Math.abs(l.liability - c.undiscounted) <= Math.max(20, c.undiscounted * 0.001)) cause = 'The payments weren’t discounted.';
          const same = [['asset', 'the asset'], ['interest', 'interest'], ['dep', 'depreciation'], ['current', 'the current part']].filter(([k]) => used !== c && off(l[k], c[k]) && !off(l[k], used[k])).map((x) => x[1]);
          out.flag('liability', label, `Recorded ${m(l.liability)}. Recalculated ${m(c.liability)}.${cause ? ` ${cause}` : ''}${same.length ? ` The same mistake affects ${same.length > 1 ? `${same.slice(0, -1).join(', ')} and ${same.at(-1)}` : same[0]}.` : ''}`, l.liability - c.liability, at);
        }
      }
      for (const [k, words] of [['asset', 'The register shows'], ['interest', 'Interest recorded is'], ['dep', 'Depreciation recorded is'], ['current', 'The current part is shown as']]) {
        if (l[k] == null) continue;
        out.ran(k, 1);
        if (!off(l[k], used[k])) continue;
        const life = k === 'dep' && l.dep > 0 ? used.asset0 / l.dep : 0;
        out.flag(k, label, `${words} ${m(l[k])}. Recalculated ${m(used[k])}.${life > (AT.daysBetween(l.start, l.lastDay) / 365.25) * 1.05 ? ` The charge spreads the asset over about ${AT.fmt.number(AT.round(life, 0))} years, longer than the lease.` : k === 'current' && Math.abs(l.current - used.bands[0]) <= Math.max(20, used.bands[0] * 0.002) ? ' It is the next year’s payments, with no interest taken out.' : ''}`, l[k] - used[k], at);
      }
    }
    for (const [k, name] of [['liability', 'liabilities'], ['asset', 'right-of-use assets'], ['interest', 'interest'], ['dep', 'depreciation'], ['current', 'the current part of each liability']]) if (!has('leases', k)) out.skip(k, `Needs the recorded ${name}`);
    const sum = (k) => AT.sum(rows, (r) => r[k]);
    out.metric('Leases recalculated', rows.length); out.metric('Liability recalculated', sum('liability2'), 'money', `Register shows ${m(sum('liability'))}`); out.metric('Right-of-use asset recalculated', sum('asset2'), 'money', `Register shows ${m(sum('asset'))}`);
    out.table('leases', 'Lease by lease', [{ id: 'id', name: 'Lease' }, { id: 'name', name: 'Description', under: 'id' }, { id: 'term', name: 'Term (years)', type: 'number', dp: 1 }, { id: 'liability', name: 'Liability recorded ($)', type: 'money' }, { id: 'liability2', name: 'Recalculated ($)', type: 'money' }, { id: 'asset', name: 'Asset recorded ($)', type: 'money' }, { id: 'asset2', name: 'Recalculated ($)', type: 'money' }, { id: 'interest', name: 'Interest recorded ($)', type: 'money' }, { id: 'interest2', name: 'Recalculated ($)', type: 'money' }, { id: 'dep', name: 'Depreciation recorded ($)', type: 'money' }, { id: 'dep2', name: 'Recalculated ($)', type: 'money' }], rows,
      { total: { id: 'Total', ...Object.fromEntries(['liability', 'liability2', 'asset', 'asset2', 'interest', 'interest2', 'dep', 'dep2'].map((k) => [k, sum(k)])) } });
    out.table('bands', 'Payments still to come, before discounting', [{ id: 'band', name: 'When due' }, { id: 'amount', name: 'Amount ($)', type: 'money' }], [{ band: 'Within 1 year', amount: AT.round(bands[0]) }, { band: '1 to 5 years', amount: AT.round(bands[1]) }, { band: 'Over 5 years', amount: AT.round(bands[2]) }], { sheet: 'Payments to come', total: { band: 'Total', amount: AT.round(bands[0] + bands[1] + bands[2]) } });
  },

  sample() {
    const bal = '2026-06-30', raw = [
      ['L001', 'Civic office, level 2', '2023-07-01', '2030-06-30', 28400, 'Monthly', 'Advance', 0.03, 0.045, '', '', 18000, 0], ['L002', 'Library branch, Acacia Road', '2024-01-01', '2028-12-31', 9600, 'Monthly', 'Advance', 0.035, 0.0475, '', '', 0, 12000], ['L003', 'Depot land, Hakea Crescent', '2021-07-01', '2031-06-30', 62000, 'Quarterly', 'Arrears', 0, 0.038, '', '', 0, 0], ['L004', 'Maternal health centre', '2025-10-01', '2030-09-30', 7250, 'Monthly', 'Advance', 0.03, 0.0482, '', '', 6500, 0],
      ['L005', 'Aged care hub', '2022-07-01', '2027-06-30', 11800, 'Monthly', 'Advance', 0.03, 0.0405, '2032-06-30', 'Yes', 0, 0], ['L006', 'Photocopiers', '2024-07-01', '2028-06-30', 3150, 'Monthly', 'Arrears', 0, 0.049, '', '', 0, 0], ['L007', 'Customer centre, Boronia Street', '2024-07-01', '2029-06-30', 14600, 'Monthly', 'Arrears', 0.03, 0.0475, '', '', 0, 0], ['L008', 'Works yard', '2023-01-01', '2032-12-31', 38500, 'Quarterly', 'Advance', 0.025, 0.044, '', '', 25000, 0],
      ['L009', 'Youth space', '2022-05-01', '2026-04-30', 4200, 'Monthly', 'Advance', 0, 0.0365, '', '', 0, 0], ['L010', 'Records storage', '2023-07-01', '2033-06-30', 96000, 'Annually', 'Advance', 0.03, 0.0445, '', '', 0, 0], ['L011', 'Kindergarten, Fuchsia Court', '2024-07-01', '2034-06-30', 8900, 'Monthly', 'Advance', 0.03, 0.0475, '', '', 0, 0], ['L012', 'Vehicle workshop', '2025-01-01', '2029-12-31', 12250, 'Monthly', 'Advance', 0.03, '', '', '', 0, 0]];
    const rows = raw.map(([id, name, start, end, payment, often, timing, increase, rate, extend, certain, costs, incentive]) => {
      const l = { id, start, end, payment, often, advance: timing === 'Advance', increase, rate: rate || 0.047, lastDay: extend && certain ? extend : end, costs, incentive }, o = { L002: { growth: 0 }, L005: { end }, L007: { advance: true }, L010: { scale: 1.1 } }[id] ?? {}, c = AT.leaseAt(l, bal, o);
      if (id === 'L009') Object.assign(c, { liability: 8240, current: 8240, asset: 7900 });
      if (id === 'L008') c.dep = AT.round(c.asset0 / 25);
      if (id === 'L011') c.current = c.bands[0];
      return [id, name, start, end, payment, often, timing, increase ? `${AT.round(increase * 100, 2)}%` : '0%', rate === '' ? '' : `${AT.round(rate * 100, 2)}%`, extend, certain, costs, incentive, c.liability, c.current, c.asset, c.interest, c.dep];
    });
    return {
      inputs: { leases: { name: 'lease-register-30-June-2026.csv (made up)', ledger: AT.sum(rows, (x) => x[13]), ledgerSource: 'Trial balance, accounts 2320 and 2720', rows: [['Lease ID', 'Description', 'Start date', 'End date', 'First payment', 'Frequency', 'Paid in advance or arrears', 'Fixed yearly increase', 'Discount rate', 'Extension end date', 'Extension reasonably certain', 'Direct costs and make-good', 'Incentives received', 'Lease liability', 'Current part of the liability', 'Right-of-use asset', 'Interest expense', 'Depreciation'], ...rows] } },
      planted: { liability: ['L002', 'L005', 'L007', 'L010'], dep: ['L008'], current: ['L011'], ended: ['L009'], terms: ['L012'] },
    };
  },
});
