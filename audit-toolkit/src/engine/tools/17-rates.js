// Tool 17. Rates and charges recalculation.

const RATE_CAPS = { 2025: 0.0275, 2026: 0.03, 2027: 0.0275 };   // Victorian councils, by year ending 30 June

AT.tool({
  id: 'rates', rank: 17, name: 'Rates recalculation', short: 'Rates',
  purpose: 'Recalculates the rates on every property, finds properties that weren’t billed, and checks the average increase against the rate cap.',
  evidence: { text: 'Queensland’s Audit Office built a tool that recalculates council rates revenue for its local government audits.', source: 'Queensland Audit Office, Annual report 2022–23', url: 'https://www.qao.qld.gov.au/reports-resources/reports-parliament/annual-report-2022-23' },
  area: 'Income',
  standards: ['ASA 520', 'ASA 330', 'AASB 1058', 'Local Government Act 2020'],
  objective: 'Establish whether rates revenue is complete and correctly calculated from property values and the rates the council declared.',
  inputs: [
    { id: 'bills', name: 'Rates billing file', required: true, total: 'billed', ledgerName: 'Rates and charges in the ledger', help: 'One line per property, from the annual rates run.', columns: [
      { id: 'number', name: 'Assessment number', type: 'id', required: true, also: ['assessment', 'assessment no', 'property number', 'rate account', 'property id'] },
      { id: 'property', name: 'Property', type: 'text', also: ['address', 'property address', 'location'] },
      { id: 'category', name: 'Rating category', type: 'text', required: true, also: ['category', 'differential', 'rate type', 'land use'] },
      { id: 'value', name: 'Property value', type: 'money', required: true, also: ['civ', 'capital improved value', 'valuation', 'site value', 'nav'] },
      { id: 'service', name: 'Service charges', type: 'money', also: ['waste charge', 'garbage charge', 'service rate', 'waste service charge'] },
      { id: 'rebate', name: 'Rebates', type: 'money', reduces: true, also: ['rebate', 'concession', 'waiver', 'discount'] },
      { id: 'billed', name: 'Amount billed', type: 'money', required: true, also: ['billed', 'rates billed', 'total rates', 'levied', 'total billed'] }] },
    { id: 'tariff', name: 'Declared rates and charges', required: true, help: 'From the budget the council adopted. Give exempt categories a rate of 0.', columns: [
      { id: 'category', name: 'Rating category', type: 'text', required: true, also: ['category', 'differential', 'rate type'] },
      { id: 'rate', name: 'Rate in the dollar', type: 'number', required: true, also: ['rate', 'cents in the dollar', 'rate in dollar'] },
      { id: 'fixed', name: 'Fixed charge', type: 'money', also: ['municipal charge', 'fixed or municipal charge'] }] },
    { id: 'roll', name: 'Valuation roll', help: 'From the Valuer-General, or whoever values the properties.', total: 'value', ledgerName: 'Total value certified by the valuer', columns: [
      { id: 'number', name: 'Assessment number', type: 'id', required: true, also: ['assessment', 'assessment no', 'property number', 'property id'] },
      { id: 'property', name: 'Property', type: 'text', also: ['address', 'property address'] },
      { id: 'value', name: 'Property value', type: 'money', required: true, also: ['civ', 'capital improved value', 'valuation'] }] },
  ],
  settings: [
    { id: 'tolerance', name: 'Tolerance per property', type: 'money', value: 1 },
    { id: 'cap', name: 'Rate cap', type: 'pct', value: (e) => RATE_CAPS[+e.balance.slice(0, 4)] ?? 0.03, max: 1, help: 'Victorian caps: 2.75% for 2024–25, 3.00% for 2025–26 and 2.75% for 2026–27. Change it if the council has a higher cap approved.' },
    { id: 'base', name: 'Last year’s average rate', type: 'money', value: null, help: 'The base average rate reported to the Essential Services Commission. Leave it blank to skip the rate cap check.' },
  ],
  rules: {
    calc: { name: 'Rates don’t recalculate', how: 'Property value × rate in the dollar + fixed charge + service charges − rebates.', next: 'Check the category, value and date of any change during the year.' },
    unbilled: { name: 'Property not billed', how: 'Properties with a rate but no amount billed.', next: 'Ask whether it is exempt, and who approved that.' },
    exempt: { name: 'Exempt category, but billed', how: 'Categories with a zero rate that have an amount billed beyond service charges.', next: 'Ask whether the property was reclassified.' },
    norate: { name: 'Category has no declared rate', how: 'Every category in the billing file must be in the declared rates.', next: 'Get the council’s decision. A rate needs one to be lawful.' },
    twice: { name: 'Property billed twice', how: 'Assessment numbers must be unique.', next: 'Check for a refund or credit.' },
    value: { name: 'Value differs from the valuation roll', how: 'Property values are compared with the valuer’s file.', next: 'Look for a supplementary valuation that hasn’t been loaded.' },
    missing: { name: 'On the valuation roll, not in the billing file', how: 'Every valued property must be in the billing file.', next: 'Ask why it wasn’t billed. New subdivisions are often missed.' },
    extra: { name: 'Billed, but not on the valuation roll', how: 'Every billed property must be valued.', next: 'Ask what value was used and where it came from.' },
    cap: { name: 'Average increase is above the rate cap', how: 'This year’s average rate is compared with last year’s. Service charges are left out.', next: 'Check whether the council has a higher cap approved, and report any breach.' },
  },
  limits: ['It bills every property for a full year. Properties added or changed during the year will differ.', 'The rate cap check is a guide. The Essential Services Commission’s workings decide compliance.', 'It doesn’t test whether a property is in the right category.'],
  checklist: ['The declared rates were agreed to the adopted budget.', 'The valuation roll came from the valuer.', 'Supplementary rates during the year were tested.', 'Overdue rates and hardship waivers were considered for the loss allowance.'],

  run({ data, set, has }, out) {
    const m = (v) => AT.fmt.money(v, 2), z = (v) => v ?? 0, n = AT.norm, list = data.bills, tariff = new Map(data.tariff.map((t) => [n(t.category), t])), roll = has('roll') ? new Map(data.roll.map((r) => [r.number, r])) : null, seen = new Map(), unknown = new Map(), by = new Map();
    const label = (b) => (b.property ? `${b.number} · ${b.property}` : b.number), at = (b) => ({ at: ['bills', b._line] }), levy = (value, t) => AT.round(value * z(t.rate)) + z(t.fixed);
    for (const r of ['calc', 'unbilled', 'exempt', 'norate', 'twice']) out.ran(r, list.length);
    let gross = 0, rated = 0;
    for (const b of list) {
      if (seen.has(b.number)) { out.flag('twice', label(b), `${m(z(b.billed))} billed again. It was first billed on line ${seen.get(b.number)}.`, b.billed, at(b)); continue; }
      seen.set(b.number, b._line);
      const t = tariff.get(n(b.category)), got = z(b.billed), extras = z(b.service) - z(b.rebate);
      if (roll && roll.has(b.number)) { const v = roll.get(b.number).value; out.ran('value', 1); if (Math.abs(z(v) - z(b.value)) > 0.5) { const effect = t ? levy(z(b.value), t) - levy(z(v), t) : null; out.flag('value', label(b), `Billed on ${AT.fmt.money(b.value)}. The valuation roll has ${AT.fmt.money(v)}.${effect ? ` That is worth ${m(Math.abs(effect))} in rates.` : ''}`, effect, at(b)); } }
      if (!t) { const u = unknown.get(b.category) ?? { count: 0, amount: 0, first: b }; u.count++; u.amount += got; unknown.set(b.category, u); continue; }
      const want = AT.round(t.rate || t.fixed ? Math.max(0, levy(z(b.value), t) + extras) : z(b.service)), g = by.get(t.category) ?? { category: t.category, count: 0, value: 0, billed: 0, want: 0 };
      g.count++; g.value += z(b.value); g.billed = AT.round(g.billed + got); g.want = AT.round(g.want + want); by.set(t.category, g);
      if (t.rate || t.fixed) { gross += levy(z(b.value), t); rated++; }
      if (Math.abs(got - want) <= set.tolerance) continue;
      if (!t.rate && !t.fixed) { out.flag('exempt', label(b), `${AT.quote(b.category)} has no rate, but ${m(got)} was billed.`, got - want, at(b)); continue; }
      if (got <= set.tolerance) { out.flag('unbilled', label(b), `Nothing was billed. ${b.category} property worth ${AT.fmt.money(b.value)} should be billed ${m(want)}.`, -want, at(b)); continue; }
      const near = (v) => Math.abs(got - v) <= Math.max(set.tolerance, 0.02), other = data.tariff.find((o) => o !== t && z(o.rate) && near(AT.round(levy(z(b.value), o) + extras)));
      const why = t.fixed && near(want - t.fixed) ? 'The fixed charge was left out.' : b.rebate && near(want + b.rebate) ? 'The rebate wasn’t taken off.' : b.rebate && near(want - b.rebate) ? 'The rebate was taken off twice.' : b.service && near(want - b.service) ? 'The service charge was left out.' : other ? `It matches the rate for ${AT.quote(other.category)}.` : AT.explainDifference(got, want);
      out.flag('calc', label(b), `Billed ${m(got)}. Recalculated ${m(want)}.${why ? ` ${why}` : ''}`, got - want, at(b));
    }
    for (const [c, u] of unknown) out.flag('norate', c || 'No category', `${AT.plural(u.count, 'property', 'properties')} billed ${m(u.amount)}. The declared rates don’t include this category.`, u.amount, at(u.first));
    if (roll) {
      out.ran('missing', roll.size); out.ran('extra', list.length);
      for (const r of roll.values()) if (!seen.has(r.number)) out.flag('missing', r.property ? `${r.number} · ${r.property}` : r.number, `Valued at ${AT.fmt.money(r.value)}, with no line in the billing file.`, null, { at: ['roll', r._line] });
      for (const b of list) if (!roll.has(b.number) && seen.get(b.number) === b._line) out.flag('extra', label(b), `Billed ${m(z(b.billed))} on a value of ${AT.fmt.money(b.value)}. The valuation roll doesn’t have it.`, b.billed, at(b));
    } else for (const r of ['value', 'missing', 'extra']) out.skip(r, 'Needs the valuation roll');
    const average = rated ? gross / rated : 0;
    if (set.base > 0 && rated) { out.ran('cap', rated); const rise = average / set.base - 1; if (AT.round(rise, 4) > set.cap + 1e-9) out.flag('cap', 'Average rate', `The average rate rose ${AT.fmt.pct(rise, 2)}, from ${m(set.base)} to ${m(average)}. At the cap of ${AT.fmt.rate(set.cap)}, rates would be ${AT.fmt.money(AT.round((average - set.base * (1 + set.cap)) * rated))} lower.`, (average - set.base * (1 + set.cap)) * rated); } else out.skip('cap', 'Needs last year’s average rate in the settings');

    const rows = [...by.values()].map((g) => ({ ...g, diff: AT.round(g.billed - g.want) })).sort((a, b) => b.billed - a.billed), sum = (k) => AT.sum(rows, (r) => r[k]);
    out.metric('Properties tested', seen.size); out.metric('Billed', AT.sum(list, (b) => b.billed), 'money'); out.metric('Recalculated', sum('want'), 'money');
    out.metric('Average rate', average, 'money', set.base > 0 ? `${AT.fmt.pct(average / set.base - 1, 2)} above last year` : 'Without service charges');
    out.table('categories', 'By rating category', [{ id: 'category', name: 'Category' }, { id: 'count', name: 'Properties', type: 'count' }, { id: 'value', name: 'Property value ($)', type: 'money' }, { id: 'billed', name: 'Billed ($)', type: 'money' }, { id: 'want', name: 'Recalculated ($)', type: 'money' }, { id: 'diff', name: 'Difference ($)', type: 'money' }], rows, { total: { category: 'Total', count: AT.sum(rows, (r) => r.count), value: sum('value'), billed: sum('billed'), want: sum('want'), diff: sum('diff') } });
    out.chart('mix', 'Rates billed by category', rows.map((r) => ({ label: r.category, value: r.billed })), { kind: 'money' });
  },

  sample() {
    const r = new AT.Random(1717), streets = ['Acacia Road', 'Banksia Street', 'Boronia Court', 'Correa Lane', 'Grevillea Avenue', 'Hakea Crescent', 'Lilly Pilly Drive', 'Wattle Grove'], tariff = [['Residential', 0.00284512, 160], ['Commercial', 0.00398317, 160], ['Industrial', 0.00426768, 160], ['Farm', 0.0019916, 160], ['Vacant land', 0.00512122, 160], ['Community, exempt', 0, 0]], bills = [], roll = [];
    const rate = Object.fromEntries(tariff.map((t) => [t[0], t]));
    for (let i = 1; i <= 640; i++) {
      const k = r.int(100), c = k < 74 ? 'Residential' : k < 84 ? 'Commercial' : k < 89 ? 'Industrial' : k < 95 ? 'Farm' : k < 98 ? 'Vacant land' : 'Community, exempt', value = r.between(c === 'Farm' ? 90 : 38, c === 'Farm' ? 480 : c === 'Residential' ? 145 : 420) * 10000, service = c === 'Farm' || c === 'Vacant land' ? 0 : 412.5, rebate = c === 'Residential' && r.int(9) === 0 ? 100 : 0;
      bills.push([`A${100000 + i * 7}`, `${r.between(1, 180)} ${r.pick(streets)}`, c, value, service, rebate, AT.round(AT.round(value * rate[c][1]) + rate[c][2] + service - rebate)]);
    }
    const b = (i) => bills[i - 1], calc = (x, c = x[2], v = x[3]) => AT.round(AT.round(v * rate[c][1]) + rate[c][2] + x[4] - x[5]), set = (i, c, v = 640000) => { b(i)[2] = c; b(i)[3] = v; b(i)[4] = c === 'Farm' || c === 'Vacant land' ? 0 : 412.5; b(i)[5] = 0; b(i)[6] = calc(b(i)); };
    set(41, 'Commercial', 2150000); set(97, 'Residential', 780000); set(150, 'Residential', 910000); set(203, 'Commercial', 1840000); set(260, 'Community, exempt', 1350000); set(311, 'Residential', 720000); set(404, 'Farm', 2900000); set(505, 'Residential', 660000);
    b(150)[5] = 100; b(150)[6] = calc(b(150));
    for (const x of bills) roll.push([x[0], x[1], x[3]]);
    b(41)[6] = calc(b(41), 'Residential'); b(97)[6] = AT.round(b(97)[6] - 160); b(150)[6] = AT.round(b(150)[6] + 100); b(203)[6] = 0; b(260)[6] = 3842.1; roll[310][2] = 795000; b(404)[2] = 'Rural lifestyle';
    bills.push([...b(505)]); roll.push(['A104900', '12 Example Estate Way', 540000], ['A104907', '14 Example Estate Way', 565000]); roll.splice(roll.findIndex((x) => x[0] === b(588)[0]), 1);
    const rated = bills.slice(0, 640).filter((x) => rate[x[2]]?.[1]), average = AT.sum(rated, (x) => AT.round(x[3] * rate[x[2]][1]) + 160) / rated.length;
    return {
      settings: { base: AT.round(average / 1.0342) },
      inputs: { bills: { name: 'annual-rates-run-2025-26.csv (made up)', ledger: AT.sum(bills, (x) => x[6]), ledgerSource: 'Trial balance, accounts 4110 to 4130', rows: [['Assessment number', 'Property', 'Rating category', 'Property value', 'Service charges', 'Rebates', 'Amount billed'], ...bills] }, tariff: { name: 'declared-rates-2025-26.csv (made up)', rows: [['Rating category', 'Rate in the dollar', 'Fixed charge'], ...tariff] }, roll: { name: 'valuation-roll-1-Jan-2025.csv (made up)', ledger: AT.sum(roll, (x) => x[2]), ledgerSource: 'Valuer’s certificate', rows: [['Assessment number', 'Property', 'Property value'], ...roll] } },
      planted: { calc: [b(41)[0], b(97)[0], b(150)[0]], unbilled: [b(203)[0]], exempt: [b(260)[0]], norate: ['Rural lifestyle'], twice: [b(505)[0]], value: [b(311)[0]], missing: ['A104900', 'A104907'], extra: [b(588)[0]], cap: ['Average rate'] },
    };
  },
});
