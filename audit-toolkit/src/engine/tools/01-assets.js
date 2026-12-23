// Tool 1. Asset register and valuation check.

const v0 = (x) => x ?? 0;

AT.tool({
  id: 'assets', rank: 1, name: 'Asset register and valuation check', short: 'Asset register',
  purpose: 'Rolls every asset forward, recalculates depreciation, and compares the register with last year, the valuer, the mapping system and the ledger.',
  evidence: { text: 'Victorian council audits in 2024–25 found 59 dollar errors worth $531 million. The jump came mainly from new fair value guidance.', source: 'VAGO, Results of 2024–25 Audits: Local Government', url: 'https://www.audit.vic.gov.au/report/results-2024-25-audits-local-government' },
  area: 'Assets',
  standards: ['AASB 116', 'AASB 13', 'FRD 103', 'ASA 540'],
  objective: 'Establish whether the asset register is accurate, complete and valued in line with the valuer’s report, and agrees to the ledger.',
  inputs: [
    {
      id: 'register', name: 'Asset register', required: true, total: 'close', ledgerName: 'Written-down value in the ledger',
      help: 'This year’s register, one line per asset or component.',
      columns: [
        { id: 'asset', name: 'Asset ID', type: 'id', required: true, also: ['asset no', 'asset number', 'asset code', 'asset'] },
        { id: 'sub', name: 'Component', type: 'id', also: ['sub number', 'subnumber', 'component id', 'sub asset'] },
        { id: 'desc', name: 'Description', type: 'text', also: ['asset description', 'asset name', 'location'] },
        { id: 'cls', name: 'Asset class', type: 'text', required: true, also: ['class', 'asset category', 'category', 'asset group'] },
        { id: 'start', name: 'In-service date', type: 'date', also: ['acquisition date', 'commission date', 'capitalisation date', 'start date', 'date acquired'] },
        { id: 'gross', name: 'Gross value', type: 'money', also: ['cost', 'gross carrying amount', 'replacement cost', 'closing gross value', 'valuation'] },
        { id: 'residual', name: 'Residual value', type: 'money', also: ['salvage value'] },
        { id: 'life', name: 'Useful life (years)', type: 'number', also: ['useful life', 'life years', 'total life'] },
        { id: 'remaining', name: 'Remaining life at start of year (years)', type: 'number', also: ['remaining life', 'remaining useful life', 'rul'] },
        { id: 'open', name: 'Opening written-down value', type: 'money', required: true, also: ['opening wdv', 'opening nbv', 'opening balance', 'opening carrying amount', 'opening value'] },
        { id: 'add', name: 'Additions', type: 'money', also: ['additions at cost', 'acquisitions'] },
        { id: 'disp', name: 'Disposals', type: 'money', reduces: true, also: ['disposals wdv', 'disposals at wdv', 'retirements'] },
        { id: 'transfer', name: 'Transfers', type: 'money', also: ['transfers in out', 'reclassifications'] },
        { id: 'reval', name: 'Revaluation', type: 'money', also: ['revaluation movement', 'revaluation gain loss', 'revaluation increment', 'reval'] },
        { id: 'dep', name: 'Depreciation', type: 'money', reduces: true, also: ['depreciation expense', 'annual depreciation', 'depreciation for the year', 'deprn'] },
        { id: 'close', name: 'Closing written-down value', type: 'money', required: true, also: ['closing wdv', 'closing nbv', 'closing balance', 'closing carrying amount', 'written down value', 'wdv', 'net book value', 'closing value'] },
        { id: 'qty', name: 'Quantity', type: 'number', also: ['length', 'area', 'length m', 'quantity m'] },
      ],
    },
    {
      id: 'prior', name: 'Last year’s closing register', help: 'The register behind last year’s signed report.', total: 'close', ledgerName: 'Last year’s signed written-down value',
      columns: [
        { id: 'asset', name: 'Asset ID', type: 'id', required: true, also: ['asset no', 'asset number', 'asset code', 'asset'] },
        { id: 'sub', name: 'Component', type: 'id', also: ['sub number', 'component id'] },
        { id: 'close', name: 'Closing written-down value', type: 'money', required: true, also: ['closing wdv', 'closing nbv', 'closing balance', 'written down value', 'wdv', 'net book value', 'closing value'] },
      ],
    },
    {
      id: 'valuer', name: 'Valuer’s report', help: 'The valuer’s schedule, one line per asset.', total: 'fair', ledgerName: 'Total in the valuer’s signed report',
      columns: [
        { id: 'asset', name: 'Asset ID', type: 'id', required: true, also: ['asset no', 'asset number', 'asset code', 'asset'] },
        { id: 'sub', name: 'Component', type: 'id', also: ['sub number', 'component id'] },
        { id: 'desc', name: 'Description', type: 'text', also: ['asset description', 'asset name'] },
        { id: 'qty', name: 'Quantity', type: 'number', also: ['area', 'length', 'area m2'] },
        { id: 'rate', name: 'Unit rate', type: 'money', also: ['rate', 'rate per unit', 'unit cost'] },
        { id: 'gross', name: 'Gross replacement cost', type: 'money', also: ['gross value', 'replacement cost', 'grc', 'gross current replacement cost'] },
        { id: 'acc', name: 'Accumulated depreciation', type: 'money', reduces: true, also: ['accumulated depn', 'acc dep', 'obsolescence'] },
        { id: 'fair', name: 'Fair value', type: 'money', required: true, also: ['current replacement cost', 'written down value', 'depreciated replacement cost', 'net value'] },
      ],
    },
    {
      id: 'gis', name: 'Mapping or field system list', help: 'What the mapping (GIS) or works system says exists.',
      columns: [
        { id: 'asset', name: 'Asset ID', type: 'id', required: true, also: ['asset no', 'asset number', 'feature id', 'asset'] },
        { id: 'sub', name: 'Component', type: 'id', also: ['sub number', 'component id'] },
        { id: 'desc', name: 'Description', type: 'text', also: ['asset name', 'location'] },
        { id: 'qty', name: 'Quantity', type: 'number', also: ['length', 'length m', 'area', 'measured length'] },
      ],
    },
    {
      id: 'ledger', name: 'Ledger totals by class', help: 'Closing written-down value of each class in the trial balance.',
      columns: [
        { id: 'cls', name: 'Asset class', type: 'text', required: true, also: ['class', 'category'] },
        { id: 'amount', name: 'Ledger balance', type: 'money', required: true, also: ['balance', 'amount', 'closing balance'] },
      ],
    },
    {
      id: 'indices', name: 'Price movement by class', help: 'Cumulative movement since the last revaluation, from the Valuer-General’s or another index.',
      columns: [
        { id: 'cls', name: 'Asset class', type: 'text', required: true, also: ['class', 'category'] },
        { id: 'move', name: 'Movement since last valuation', type: 'pct', required: true, also: ['movement', 'cumulative movement', 'index movement'] },
        { id: 'years', name: 'Years since last formal valuation', type: 'number', also: ['years since valuation', 'years'] },
      ],
    },
  ],
  settings: [
    { id: 'balance', name: 'Balance date', type: 'date', value: (e) => e.balance },
    { id: 'tolerance', name: 'Tolerance per asset', type: 'money', value: 10, help: 'Smaller differences are ignored.' },
    { id: 'depTolerance', name: 'Depreciation tolerance per asset', type: 'money', value: 500, help: 'A difference must be larger than this and the percentage below.' },
    { id: 'depPct', name: 'Depreciation tolerance', type: 'pct', value: 0.05 },
    { id: 'depBasis', name: 'How depreciation is worked out', type: 'select', value: 'remaining', options: [['remaining', 'Opening value ÷ remaining life where given, otherwise gross value ÷ useful life'], ['gross', 'Gross value ÷ useful life']] },
    { id: 'noDep', name: 'Classes that aren’t depreciated', type: 'text', value: 'Land', help: 'Separate with commas.' },
    { id: 'valuedAt', name: 'When the valuation was posted', type: 'select', value: 'end', options: [['end', 'End of the year'], ['start', 'Start of the year']] },
    { id: 'gisPct', name: 'Quantity tolerance against the mapping system', type: 'pct', value: 0.05 },
    { id: 'lower', name: 'Movement that calls for a managerial revaluation', type: 'pct', value: 0.1, help: 'FRD 103 uses more than 10%.' },
    { id: 'upper', name: 'Movement that calls for an approved valuer', type: 'pct', value: 0.4, help: 'FRD 103 uses 40% or more.' },
    { id: 'cycle', name: 'Years between formal valuations', type: 'number', value: 5 },
  ],
  rules: {
    roll: { name: 'Roll-forward doesn’t add up', how: 'Opening value + additions − disposals + transfers + revaluation − depreciation must equal the closing value.', next: 'Ask which movement is missing or wrong, then trace it to the ledger.' },
    opening: { name: 'Opening value differs from last year', how: 'Each opening value is compared with last year’s closing value.', next: 'Agree to last year’s signed report. A real change needs to be treated under AASB 108.' },
    dropped: { name: 'In last year’s register but not this year’s', how: 'Every asset with a closing value last year must still be listed.', next: 'Ask for the disposal approval and proceeds, or why the asset was removed.' },
    appeared: { name: 'Opening value but not in last year’s register', how: 'An asset with an opening value must have been in last year’s register.', next: 'Ask whether it is a found asset. Found assets belong in this year’s movements, not the opening balance.' },
    dep: { name: 'Depreciation differs from the recalculation', how: 'Straight-line depreciation is recalculated for each asset, by day for assets that started this year. Additions and disposals part-way through the year give a range.', next: 'Check the useful life, start date and rate used, and whether other assets have the same fault.' },
    nodep: { name: 'Depreciation on a class that isn’t depreciated', how: 'Classes listed as not depreciated must have no depreciation.', next: 'Check the asset’s class and reverse the depreciation if the class is right.' },
    nolife: { name: 'No useful life, so depreciation can’t be tested', how: 'Every asset in a depreciated class needs a useful or remaining life.', next: 'Ask for the life and how it was set.' },
    dupid: { name: 'Same asset ID used more than once', how: 'Asset ID and component together must be unique.', next: 'Find out whether these are components or one asset recorded twice.' },
    dupasset: { name: 'Possible duplicate assets', how: 'Different IDs with the same class, description, gross value and start date.', next: 'Check the location or serial numbers of both.' },
    values: { name: 'Impossible value or date', how: 'Closing values can’t be negative or above gross value, and start dates can’t be after the balance date.', next: 'Correct the register and check the effect on depreciation.' },
    life: { name: 'Useful life out of line with its class', how: 'Lives more than twice or less than half of the middle life for the class (classes with 5 or more assets).', next: 'Ask for the evidence for this life.' },
    ledger: { name: 'Class total differs from the ledger', how: 'Closing values are added by class and compared with the ledger.', next: 'Get the reconciliation and test the reconciling items.' },
    valmissing: { name: 'Valued but not in the register', how: 'Every asset in the valuer’s report must be in the register.', next: 'Find out whether the asset is missing from the accounts or was sold.' },
    valomitted: { name: 'In a valued class but not in the valuer’s report', how: 'In classes where most assets were valued, every asset should be in the report.', next: 'Ask whether the valuer was told about it, and how its value was set.' },
    valcalc: { name: 'Valuer’s arithmetic doesn’t work', how: 'Quantity × rate must equal gross cost, and gross cost − accumulated depreciation must equal fair value.', next: 'Raise it with the valuer through management.' },
    valdiff: { name: 'Register differs from the valuer’s value', how: 'The closing value is compared with the valuer’s fair value, allowing for this year’s movements if the valuation was at the start of the year.', next: 'Work out the corrected revaluation entry, including the reserve.' },
    gisonly: { name: 'In the mapping system but not the register', how: 'Every asset in the mapping system should be in the register.', next: 'Ask whether it was built, gifted or found, and when.' },
    regonly: { name: 'In the register but not the mapping system', how: 'In classes that are mapped, every register asset should be in the mapping system.', next: 'Check that the asset exists and hasn’t been replaced or sold.' },
    gisqty: { name: 'Quantity differs from the mapping system', how: 'Lengths, areas and counts are compared.', next: 'Work out the effect on value: quantity difference × unit rate.' },
    index: { name: 'Price movement calls for a revaluation', how: 'Classes with a movement above the trigger and no revaluation recorded this year.', next: 'Ask for management’s fair value assessment and the revaluation entry.' },
    overdue: { name: 'Formal valuation overdue', how: 'Years since the last formal valuation are compared with the valuation cycle.', next: 'Ask why, and what supports the carrying amount in the meantime.' },
  },
  limits: [
    'It can’t judge whether a valuer’s unit rates, useful lives or condition ratings are reasonable.',
    'It doesn’t check that an asset physically exists.',
    'It assumes straight-line depreciation.',
  ],
  checklist: ['The valuer’s competence, independence and instructions have been assessed (ASA 500).', 'Management’s fair value assessment has been read and challenged.', 'Useful lives and residual values were reviewed by management this year.'],

  run({ data, set, has }, out) {
    const reg = data.register, tol = set.tolerance, balance = set.balance, from = AT.yearStart(balance), yearDays = AT.daysBetween(from, balance) + 1;
    const key = (a) => (a.sub ? `${a.asset}/${a.sub}` : a.asset);
    const label = (a) => (a.desc ? `${key(a)} · ${a.desc}` : key(a));
    const at = (a, input = 'register') => ({ at: [input, a._line] });
    const m = (x) => AT.fmt.money(x, 2);
    const spelt = new Map();   // “BUILDINGS” and “Buildings” are one class
    for (const a of reg) { const k = AT.norm(a.cls); if (!spelt.has(k)) spelt.set(k, a.cls); a.cls = spelt.get(k); }
    const classes = AT.group(reg, (a) => a.cls || 'No class');
    const fixedClasses = new Set(AT.list(set.noDep).map(AT.norm));
    const depreciates = (a) => !fixedClasses.has(AT.norm(a.cls));

    // Roll-forward
    const rolled = (a) => v0(a.open) + v0(a.add) - v0(a.disp) + v0(a.transfer) + v0(a.reval) - v0(a.dep);
    out.ran('roll', reg.length);
    for (const a of reg) {
      const expect = AT.round(rolled(a)), diff = v0(a.close) - expect;
      if (Math.abs(diff) > tol) out.flag('roll', label(a), `The movements lead to ${m(expect)}, but the register shows ${m(v0(a.close))}.`, diff, at(a));
    }

    // Last year
    if (has('prior')) {
      const { both, onlyA, onlyB } = AT.matchLists(reg, data.prior, key);
      out.ran('opening', both.length);
      for (const [a, p] of both) if (!AT.near(v0(a.open), v0(p.close), tol)) out.flag('opening', label(a), `Opened at ${m(v0(a.open))}. Last year closed at ${m(v0(p.close))}.`, v0(a.open) - v0(p.close), at(a));
      out.ran('appeared', onlyA.length + both.length);
      for (const a of onlyA) if (Math.abs(v0(a.open)) > tol) out.flag('appeared', label(a), `Opening value ${m(a.open)}, but it isn’t in last year’s register.`, a.open, at(a));
      out.ran('dropped', data.prior.length);
      for (const p of onlyB) if (Math.abs(v0(p.close)) > tol) out.flag('dropped', key(p), `Closed at ${m(p.close)} last year and isn’t in this year’s register.`, p.close, at(p, 'prior'));
    } else for (const r of ['opening', 'appeared', 'dropped']) out.skip(r, 'Needs last year’s closing register');

    // Depreciation
    const depByClass = new Map([...classes.keys()].map((c) => [c, { recorded: 0, low: 0, high: 0, tested: 0, untested: 0 }]));
    let revalued = 0;
    for (const a of reg) {
      const c = depByClass.get(a.cls || 'No class'), dep = v0(a.dep), residual = v0(a.residual);
      c.recorded += dep;
      if (!depreciates(a)) { out.ran('nodep', 1); if (Math.abs(dep) > tol) out.flag('nodep', label(a), `${a.cls} was depreciated by ${m(dep)}.`, dep, at(a)); continue; }
      const open = v0(a.open), add = v0(a.add);
      const useRemaining = set.depBasis === 'remaining' && a.remaining > 0 && open > 0;
      if (!(a.life > 0) && !useRemaining) {
        if (open > residual || add > 0) { out.ran('nolife', 1); out.flag('nolife', label(a), `No useful life is recorded. ${m(dep)} of depreciation can’t be tested.`, dep, at(a)); }
        c.untested++;
        continue;
      }
      out.ran('nolife', 1);
      if (!useRemaining && open > 0 && v0(a.reval) !== 0) { revalued++; c.untested++; continue; }
      const days = a.start && a.start > from ? Math.max(0, AT.daysBetween(a.start, balance) + 1) : yearDays;
      const share = days / yearDays;
      let full = 0;
      if (open > 0) full = useRemaining ? (open - residual) / Math.max(1, a.remaining) : Math.min(open - residual, (v0(a.gross) - (a.gross != null ? add : 0) - residual) / a.life);
      full = Math.max(0, full);
      const onAdditions = add > 0 && a.life > 0 ? Math.max(0, add - (open > 0 ? 0 : residual)) / a.life : 0;
      // Additions to an asset that already existed have no date of their own, so allow anything from none to a full year.
      let low = open > 0 ? full : onAdditions * share, high = open > 0 ? full + onAdditions : onAdditions * share;
      if (v0(a.disp) > 0) low = 0;
      c.tested++; c.low += low; c.high += high;
      out.ran('dep', 1);
      const over = dep > high ? dep - high : dep < low ? dep - low : 0, base = dep > high ? high : low;
      if (Math.abs(over) > set.depTolerance && Math.abs(over) > set.depPct * Math.max(base, 1)) {
        const expect = AT.near(low, high, 1) ? m(high) : `between ${m(low)} and ${m(high)}`;
        let why = '';
        if (dep === 0) why = ' No depreciation was charged.';
        else if (open === 0 && share < 1 && Math.abs(dep - onAdditions) <= Math.max(1, onAdditions * 0.005)) why = ` A full year was charged, but the asset was in service for ${AT.plural(days, 'day')}.`;
        else if (useRemaining && a.life > 0 && a.gross > 0 && Math.abs(dep - (a.gross - residual) / a.life) <= Math.max(1, dep * 0.005)) why = ' The charge matches gross value ÷ useful life, so the remaining life wasn’t used.';
        out.flag('dep', label(a), `Recorded ${m(dep)}. Expected ${expect}.${why}`, over, at(a));
      }
    }
    if (revalued) out.note(`${AT.plural(revalued, 'asset')} revalued this year ${revalued === 1 ? 'has' : 'have'} no remaining life in the file, so ${revalued === 1 ? 'its' : 'their'} depreciation wasn’t tested. Match the remaining life column to test ${revalued === 1 ? 'it' : 'them'}.`);
    const spent = reg.filter((a) => depreciates(a) && v0(a.close) <= v0(a.residual) + tol && v0(a.gross) > 0 && v0(a.disp) === 0 && v0(a.close) >= -tol);
    if (spent.length) out.note(`${AT.plural(spent.length, 'asset')} still in the register ${spent.length === 1 ? 'is' : 'are'} fully depreciated, with a gross value of ${AT.fmt.money(AT.sum(spent, (a) => a.gross))}. Ask whether useful lives are too short.`);

    // Duplicates and impossible values
    out.ran('dupid', reg.length);
    for (const [k, list] of AT.group(reg, key)) if (list.length > 1) out.flag('dupid', k, `Used ${list.length} times, on lines ${list.map((a) => a._line).join(', ')}.`, AT.sum(list.slice(1), (a) => a.close), at(list[1]));
    if (has('register', 'desc')) {
      out.ran('dupasset', reg.length);
      const same = AT.group(reg.filter((a) => a.desc && v0(a.gross ?? a.close) > tol), (a) => [AT.norm(a.cls), AT.norm(a.desc), a.gross ?? a.close, a.start].join('|'));
      for (const list of same.values()) if (new Set(list.map(key)).size > 1) out.flag('dupasset', list.map(key).join(' and '), `“${list[0].desc}” appears ${list.length} times with the same gross value and start date.`, AT.sum(list.slice(1), (a) => a.close), at(list[1]));
    } else out.skip('dupasset', 'Needs asset descriptions');
    out.ran('values', reg.length);
    for (const a of reg) {
      if (v0(a.close) < -tol) out.flag('values', label(a), `Closing value is ${m(a.close)}, below zero.`, a.close, at(a));
      else if (a.gross > 0 && v0(a.close) - a.gross > tol) out.flag('values', label(a), `Closing value ${m(a.close)} is above gross value ${m(a.gross)}.`, a.close - a.gross, at(a));
      if (a.start && a.start > balance) out.flag('values', label(a), `In-service date ${AT.fmt.date(a.start)} is after the balance date.`, a.close, at(a));
    }
    if (has('register', 'life')) {
      for (const [cls, list] of classes) {
        const lives = list.filter((a) => a.life > 0);
        if (lives.length < 5) continue;
        const mid = AT.median(lives.map((a) => a.life));
        out.ran('life', lives.length);
        for (const a of lives) if (a.life > mid * 2 || a.life < mid / 2) out.flag('life', label(a), `${AT.fmt.number(a.life)} years. The middle life for ${cls} is ${AT.fmt.number(mid)} years.`, a.close, at(a));
      }
    } else out.skip('life', 'Needs useful lives');

    // Ledger by class
    const summary = [...classes].map(([cls, list]) => ({ cls, count: list.length, open: AT.sum(list, (a) => a.open), add: AT.sum(list, (a) => a.add), disp: -AT.sum(list, (a) => a.disp), transfer: AT.sum(list, (a) => a.transfer), reval: AT.sum(list, (a) => a.reval), dep: -AT.sum(list, (a) => a.dep), close: AT.sum(list, (a) => a.close), ledger: null, diff: null }));
    if (has('ledger')) {
      const ledger = AT.group(data.ledger, (l) => AT.norm(l.cls));
      out.ran('ledger', new Set([...summary.map((s) => AT.norm(s.cls)), ...ledger.keys()]).size);
      for (const s of summary) {
        const l = ledger.get(AT.norm(s.cls));
        s.ledger = l ? AT.sum(l, (x) => x.amount) : 0;
        s.diff = AT.round(s.close - s.ledger);
        if (Math.abs(s.diff) > tol) out.flag('ledger', s.cls, l ? `Register ${m(s.close)}. Ledger ${m(s.ledger)}.` : `Register ${m(s.close)}. This class isn’t in the ledger list.`, s.diff);
      }
      for (const [k, l] of ledger) if (!summary.some((s) => AT.norm(s.cls) === k) && Math.abs(AT.sum(l, (x) => x.amount)) > tol) out.flag('ledger', l[0].cls, `Ledger ${m(AT.sum(l, (x) => x.amount))}. The register has no assets in this class.`, -AT.sum(l, (x) => x.amount));
    } else out.skip('ledger', 'Needs ledger totals by class');

    // Valuer's report
    if (has('valuer')) {
      const val = data.valuer, { both, onlyA, onlyB } = AT.matchLists(reg, val, key);
      out.ran('valmissing', val.length);
      for (const x of onlyB) out.flag('valmissing', label(x), `The valuer put ${m(x.fair)} on it. It isn’t in the register.`, x.fair, at(x, 'valuer'));
      const valued = new Set();
      for (const [cls, list] of classes) if (list.filter((a) => both.some((b) => b[0] === a)).length >= list.length / 2) valued.add(cls);
      const omitted = onlyA.filter((a) => valued.has(a.cls || 'No class'));
      out.ran('valomitted', [...valued].reduce((n, c) => n + classes.get(c).length, 0));
      for (const a of omitted) if (Math.abs(v0(a.close)) > tol) out.flag('valomitted', label(a), `Carried at ${m(a.close)}. Most ${a.cls} assets were valued, but not this one.`, a.close, at(a));
      const calc = has('valuer', 'gross');
      if (calc) {
        out.ran('valcalc', val.length);
        for (const x of val) {
          const byRate = x.qty != null && x.rate != null ? x.qty * x.rate : null;
          if (byRate != null && x.gross != null && Math.abs(byRate - x.gross) > Math.max(tol, x.gross * 0.001)) out.flag('valcalc', label(x), `${AT.fmt.number(x.qty)} × ${m(x.rate)} is ${m(byRate)}, but the report shows gross cost of ${m(x.gross)}.`, x.gross - byRate, at(x, 'valuer'));
          else if (x.gross != null && x.acc != null && !AT.near(x.gross - x.acc, x.fair, tol)) out.flag('valcalc', label(x), `${m(x.gross)} less ${m(x.acc)} is ${m(x.gross - x.acc)}, but the report shows fair value of ${m(x.fair)}.`, x.fair - (x.gross - x.acc), at(x, 'valuer'));
        }
      } else out.skip('valcalc', 'Needs gross cost in the valuer’s report');
      out.ran('valdiff', both.length);
      for (const [a, x] of both) {
        const after = set.valuedAt === 'start' ? v0(a.add) - v0(a.disp) + v0(a.transfer) - v0(a.dep) : 0;
        const expect = AT.round(v0(x.fair) + after), diff = v0(a.close) - expect;
        if (Math.abs(diff) <= Math.max(tol, 1)) continue;
        const near = (y) => Math.abs(v0(a.close) - (y + after)) <= Math.max(1, Math.abs(y) * 0.0005);
        let why = '';
        if (x.gross != null && x.acc > 0 && near(x.gross)) why = ` The register holds the valuer’s gross value: ${m(x.acc)} of accumulated depreciation was left out, so the revaluation is overstated by the same amount.`;
        else if (v0(a.reval) === 0 && AT.near(v0(a.close), rolled(a), tol)) why = ' The valuation hasn’t been posted to this asset.';
        else why = AT.explainDifference(v0(a.close), expect) && ` ${AT.explainDifference(v0(a.close), expect)}`;
        out.flag('valdiff', label(a), `Register ${m(a.close)}. Valuer ${m(expect)}.${why}`, diff, at(a));
      }
    } else for (const r of ['valmissing', 'valomitted', 'valcalc', 'valdiff']) out.skip(r, 'Needs the valuer’s report');

    // Mapping system
    if (has('gis')) {
      const { both, onlyA, onlyB } = AT.matchLists(reg, data.gis, key);
      const mapped = new Set(), inBoth = new Set(both.map((b) => b[0]));
      for (const [cls, list] of classes) if (list.filter((a) => inBoth.has(a)).length >= list.length / 2) mapped.add(cls);
      out.ran('gisonly', data.gis.length);
      for (const g of onlyB) out.flag('gisonly', label(g), `Mapped${g.qty != null ? ` with a quantity of ${AT.fmt.number(g.qty)}` : ''}, but not in the register.`, null, at(g, 'gis'));
      out.ran('regonly', [...mapped].reduce((n, c) => n + classes.get(c).length, 0));
      for (const a of onlyA) if (mapped.has(a.cls || 'No class') && Math.abs(v0(a.close)) > tol) out.flag('regonly', label(a), `Carried at ${m(a.close)}, but not in the mapping system.`, a.close, at(a));
      if (has('register', 'qty') && has('gis', 'qty')) {
        out.ran('gisqty', both.length);
        for (const [a, g] of both) if (a.qty > 0 && g.qty != null && Math.abs(a.qty - g.qty) > set.gisPct * a.qty) out.flag('gisqty', label(a), `Register quantity ${AT.fmt.number(a.qty)}. Mapping system ${AT.fmt.number(g.qty)}. At the register’s value per unit, the difference is worth ${AT.fmt.money(v0(a.close) * (a.qty - g.qty) / a.qty)}.`, v0(a.close) * (a.qty - g.qty) / a.qty, at(a));
      } else out.skip('gisqty', 'Needs quantities in both lists');
    } else for (const r of ['gisonly', 'regonly', 'gisqty']) out.skip(r, 'Needs the mapping system list');

    // Price movements
    if (has('indices')) {
      const rows = [];
      for (const x of data.indices) {
        const s = summary.find((c) => AT.norm(c.cls) === AT.norm(x.cls));
        if (!s) { out.note(`“${x.cls}” is in the price movements but not in the register.`); continue; }
        const move = v0(x.move), before = s.close - s.reval, effect = AT.round(before * move);
        const action = Math.abs(move) >= set.upper ? 'Ask an approved valuer' : Math.abs(move) > set.lower ? 'Managerial revaluation' : 'None';
        rows.push({ cls: s.cls, before, move, effect, reval: s.reval, years: x.years, action });
        out.ran('index', 1);
        if (action !== 'None' && Math.abs(s.reval) <= tol) out.flag('index', s.cls, `Prices moved ${AT.fmt.pct(move)}${action === 'Managerial revaluation' ? ', which is above the trigger for a managerial revaluation' : ', which is enough to need an approved valuer’s advice'}. No revaluation is recorded.`, effect);
        if (x.years != null) { out.ran('overdue', 1); if (x.years > set.cycle) out.flag('overdue', s.cls, `The last formal valuation was ${AT.fmt.number(x.years)} years ago. The cycle is ${AT.fmt.number(set.cycle)} years.`, null); }
      }
      if (!has('indices', 'years')) out.skip('overdue', 'Needs years since the last formal valuation');
      out.table('triggers', 'Price movements against the revaluation triggers', [{ id: 'cls', name: 'Asset class' }, { id: 'before', name: 'Value before revaluation ($)', type: 'money' }, { id: 'move', name: 'Movement', type: 'pct' }, { id: 'effect', name: 'Indicated change ($)', type: 'money' }, { id: 'reval', name: 'Revaluation recorded ($)', type: 'money' }, { id: 'years', name: 'Years since valuation', type: 'number' }, { id: 'action', name: 'What the movement calls for' }], rows, { sheet: 'Price movements' });
    } else { out.skip('index', 'Needs price movements by class'); out.skip('overdue', 'Needs price movements by class'); }

    out.metric('Assets tested', reg.length);
    out.metric('Closing written-down value', AT.sum(reg, (a) => a.close), 'money');
    out.metric('Depreciation recorded', AT.sum(reg, (a) => a.dep), 'money');
    out.metric('Revaluation recorded', AT.sum(reg, (a) => a.reval), 'money');
    const total = (id) => AT.sum(summary, (s) => s[id]);
    out.table('movement', 'Movement by class', [{ id: 'cls', name: 'Asset class' }, { id: 'count', name: 'Assets', type: 'count' }, { id: 'open', name: 'Opening ($)', type: 'money' }, { id: 'add', name: 'Additions ($)', type: 'money' }, { id: 'disp', name: 'Disposals ($)', type: 'money' }, { id: 'transfer', name: 'Transfers ($)', type: 'money' }, { id: 'reval', name: 'Revaluation ($)', type: 'money' }, { id: 'dep', name: 'Depreciation ($)', type: 'money' }, { id: 'close', name: 'Closing ($)', type: 'money' }, ...(has('ledger') ? [{ id: 'ledger', name: 'Ledger ($)', type: 'money' }, { id: 'diff', name: 'Difference ($)', type: 'money' }] : [])], summary,
      { total: Object.fromEntries([['cls', 'Total'], ...['count', 'open', 'add', 'disp', 'transfer', 'reval', 'dep', 'close', ...(has('ledger') ? ['ledger', 'diff'] : [])].map((id) => [id, total(id)])]) });
    out.table('dep', 'Depreciation by class', [{ id: 'cls', name: 'Asset class' }, { id: 'tested', name: 'Assets tested', type: 'count' }, { id: 'untested', name: 'Couldn’t test', type: 'count' }, { id: 'recorded', name: 'Recorded, all assets ($)', type: 'money' }, { id: 'low', name: 'Expected, lowest ($)', type: 'money' }, { id: 'high', name: 'Expected, highest ($)', type: 'money' }],
      [...depByClass].filter(([c]) => !fixedClasses.has(AT.norm(c))).map(([cls, d]) => ({ cls, tested: d.tested, untested: d.untested, recorded: AT.round(d.recorded), low: AT.round(d.low), high: AT.round(d.high) })));
    out.chart('classes', 'Closing written-down value by class ($)', summary.map((s) => ({ label: s.cls, value: s.close })).sort((a, b) => b.value - a.value), { kind: 'money' });
  },

  sample() {
    const r = new AT.Random(1001), from = '2025-07-01', bal = '2026-06-30', cents = (x) => AT.round(x);
    const spec = [['LND', 'Land', 8, 400000, 2600000, 0], ['BLD', 'Buildings', 18, 600000, 4200000, 60], ['ROA', 'Roads', 36, 180000, 1500000, 50], ['BRI', 'Bridges', 10, 500000, 2400000, 90], ['DRA', 'Drainage', 24, 60000, 420000, 80], ['FOO', 'Footpaths', 14, 30000, 210000, 40], ['PLA', 'Plant and equipment', 16, 18000, 240000, 10]];
    const places = ['Acacia Road', 'Boronia Street', 'Correa Lane', 'Dianella Drive', 'Eremophila Way', 'Fuchsia Court', 'Grevillea Avenue', 'Hakea Crescent', 'Isopogon Place', 'Kunzea Street', 'Lomandra Rise', 'Melaleuca Parade'];
    const kinds = { LND: 'Reserve', BLD: ['Community hall', 'Library', 'Depot', 'Leisure centre', 'Kindergarten', 'Pavilion'], ROA: 'Sealed road', BRI: 'Bridge', DRA: 'Stormwater pipe', FOO: 'Concrete path', PLA: ['Truck', 'Loader', 'Mower', 'Trailer', 'Roller', 'Ute'] };
    const reg = [], prior = [], val = [], gis = [];
    for (const [code, cls, n, lo, hi, life] of spec) for (let i = 1; i <= n; i++) {
      const id = `${code}-${String(i).padStart(3, '0')}`, gross = r.between(lo / 100, hi / 100) * 100, kind = kinds[code];
      const desc = `${Array.isArray(kind) ? kind[(i - 1) % kind.length] : kind}, ${places[r.int(places.length)]} ${i}`;
      const isNew = code === 'PLA' && i > 12;
      const remaining = life ? r.between(Math.ceil(life * 0.3), Math.floor(life * 0.9)) : null;
      const start = isNew ? AT.addDays(from, r.between(60, 200)) : AT.addDays(from, -Math.round(((life || 30) - (remaining || 5)) * 365.25) + r.between(-20, -1));
      const a = { id, desc, cls, start, gross, life: life || '', remaining: isNew ? '' : remaining ?? '', open: isNew ? 0 : life ? cents(gross * remaining / life) : gross, add: isNew ? gross : 0, disp: 0, transfer: 0, reval: 0, dep: 0, qty: code === 'DRA' ? r.between(12, 60) * 10 : code === 'BLD' ? r.between(20, 90) * 10 : '' };
      if (life) a.dep = isNew ? cents(gross / life * (AT.daysBetween(start, bal) + 1) / 365) : cents(a.open / remaining);
      reg.push(a);
    }
    const get = (id) => reg.find((a) => a.id === id);
    // Planted: this year's register
    get('FOO-005').open += 12500; get('FOO-005').dep = cents(get('FOO-005').open / get('FOO-005').remaining);
    get('PLA-014').dep = cents(get('PLA-014').gross / 10);                                   // a full year on a part-year asset
    get('BRI-007').dep = 0;                                                                  // no depreciation
    get('LND-004').dep = 5200;                                                               // land depreciated
    Object.assign(get('FOO-011'), { life: '', remaining: '' });                              // no life
    Object.assign(get('PLA-016'), { start: '2026-08-14', dep: 0 });                          // starts after the balance date
    Object.assign(get('DRA-010'), { life: 20 }); get('DRA-010').remaining = 15; get('DRA-010').open = cents(get('DRA-010').gross * 15 / 20); get('DRA-010').dep = cents(get('DRA-010').open / 15);
    Object.assign(get('ROA-036'), { desc: get('ROA-020').desc, gross: get('ROA-020').gross, start: get('ROA-020').start, remaining: get('ROA-020').remaining, open: get('ROA-020').open, dep: get('ROA-020').dep });
    for (const a of reg) a.close = cents(a.open + a.add - a.dep);
    // Buildings were valued at 30 June 2026
    for (const a of reg.filter((x) => x.cls === 'Buildings')) {
      const rate = r.between(280, 460) * 10, gross = a.qty * rate, left = a.remaining - 1, fair = cents(gross * left / a.life), acc = cents(gross - fair);
      if (a.id !== 'BLD-018') val.push({ id: a.id, desc: a.desc, qty: a.qty, rate, gross, acc, fair });
      if (a.id === 'BLD-011' || a.id === 'BLD-018') continue;                                // not posted, not valued
      a.reval = cents((a.id === 'BLD-003' ? gross : fair) - a.close); a.gross = gross; a.close = cents(a.open + a.add + a.reval - a.dep);
    }
    val.find((x) => x.id === 'BLD-006').rate += 400;                                         // rate doesn't give the gross cost
    val.push({ id: 'BLD-019', desc: 'Public toilet block, Hakea Crescent', qty: 40, rate: 5200, gross: 208000, acc: 62400, fair: 145600 });
    get('ROA-012').close = cents(get('ROA-012').close + 18000);                              // doesn't roll forward
    for (const a of reg) if (a.open && a.id !== 'DRA-024') prior.push([a.id, a.id === 'FOO-005' ? cents(a.open - 12500) : a.open]);
    prior.push(['PLA-090', 36400]);
    for (const a of reg.filter((x) => x.cls === 'Drainage')) if (a.id !== 'DRA-017') gis.push([a.id, a.desc, a.id === 'DRA-008' ? a.qty + 180 : a.qty]);
    gis.push(['DRA-101', 'Stormwater pipe, Kunzea Street 40', 310], ['DRA-102', 'Stormwater pipe, Lomandra Rise 41', 145]);
    const bridge = { ...get('BRI-004'), desc: 'Footbridge, Correa Lane', gross: 310000, remaining: 60, open: 206000 };
    bridge.dep = cents(bridge.open / 60); bridge.close = cents(bridge.open - bridge.dep);
    reg.push(bridge);                                                                        // an ID used twice
    const ledger = [...AT.group(reg, (a) => a.cls)].map(([cls, list]) => [cls, cents(AT.sum(list, (a) => a.close) - (cls === 'Plant and equipment' ? 25000 : 0))]);
    const head = ['Asset ID', 'Description', 'Asset class', 'In-service date', 'Gross value', 'Useful life (years)', 'Remaining life at start of year (years)', 'Opening WDV', 'Additions', 'Disposals', 'Transfers', 'Revaluation', 'Depreciation', 'Closing WDV', 'Quantity'];
    return {
      inputs: {
        register: { name: 'asset-register-2025-26.csv (made up)', rows: [head, ...reg.map((a) => [a.id, a.desc, a.cls, a.start, a.gross, a.life, a.remaining, a.open, a.add, a.disp, a.transfer, a.reval, a.dep, a.close, a.qty])], ledger: AT.sum(ledger, (l) => l[1]), ledgerSource: 'Trial balance, accounts 1500 to 1599' },
        prior: { name: 'asset-register-2024-25.csv (made up)', rows: [['Asset ID', 'Closing WDV'], ...prior] },
        valuer: { name: 'building-valuation-30-June-2026.csv (made up)', rows: [['Asset ID', 'Description', 'Area (m2)', 'Unit rate', 'Gross replacement cost', 'Accumulated depreciation', 'Fair value'], ...val.map((x) => [x.id, x.desc, x.qty, x.rate, x.gross, x.acc, x.fair])] },
        gis: { name: 'drainage-map-extract.csv (made up)', rows: [['Asset ID', 'Location', 'Length (m)'], ...gis] },
        ledger: { name: 'trial-balance-asset-classes.csv (made up)', rows: [['Asset class', 'Ledger balance'], ...ledger] },
        indices: { name: 'price-movements.csv (made up)', rows: [['Asset class', 'Movement since last valuation', 'Years since last formal valuation'], ['Land', '7.5%', 2], ['Buildings', '11.0%', 5], ['Roads', '12.4%', 3], ['Bridges', '9.1%', 6], ['Drainage', '41.0%', 4], ['Footpaths', '6.2%', 3]] },
      },
      planted: {
        roll: ['ROA-012'], opening: ['FOO-005'], dropped: ['PLA-090'], appeared: ['DRA-024'], dep: ['PLA-014', 'BRI-007'], nodep: ['LND-004'], nolife: ['FOO-011'], dupid: ['BRI-004'], dupasset: ['ROA-020'],
        values: ['PLA-016'], life: ['DRA-010'], ledger: ['Plant and equipment'], valmissing: ['BLD-019'], valomitted: ['BLD-018'], valcalc: ['BLD-006'], valdiff: ['BLD-003', 'BLD-011'],
        gisonly: ['DRA-101', 'DRA-102'], regonly: ['DRA-017'], gisqty: ['DRA-008'], index: ['Roads', 'Drainage'], overdue: ['Bridges'],
      },
    };
  },
});
