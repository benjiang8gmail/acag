// Tool 4. Performance statement check.

const decimals = (v) => { const s = String(Math.abs(AT.round(v ?? 0, 6))); return s.includes('.') ? s.split('.')[1].length : 0; };
const UP = ['increase', 'increased', 'increases', 'increasing', 'higher', 'rose', 'risen', 'grew', 'growth', 'more'], DOWN = ['decrease', 'decreased', 'decreases', 'decreasing', 'lower', 'fell', 'fallen', 'reduced', 'reduction', 'declined', 'decline', 'fewer', 'less'];

AT.tool({
  id: 'performance', rank: 4, name: 'Performance statement check', short: 'Performance statement',
  purpose: 'Recalculates every result, ties last year’s results and the forecasts back to their sources, and finds missing or weak explanations.',
  evidence: { text: 'In 2024–25, 44 Victorian councils had errors in their performance statements, up from 20 the year before.', source: 'VAGO, Results of 2024–25 Audits: Local Government', url: 'https://www.audit.vic.gov.au/report/results-2024-25-audits-local-government' },
  area: 'Performance statement',
  standards: ['Local Government Act 2020', 'LGPRF', 'ASA 720'],
  objective: 'Establish whether reported results are calculated correctly, agree to their sources, and carry a proper explanation where they moved.',
  inputs: [
    {
      id: 'measures', name: 'Performance statement', required: true, help: 'One line per measure, with the numerator and denominator behind each result.',
      columns: [
        { id: 'code', name: 'Measure code', type: 'id', required: true, also: ['code', 'indicator code', 'ref', 'measure id'] },
        { id: 'name', name: 'Measure', type: 'text', also: ['indicator', 'measure name', 'service measure'] },
        { id: 'num', name: 'Numerator', type: 'number', also: ['numerator value'] },
        { id: 'den', name: 'Denominator', type: 'number', also: ['denominator value'] },
        { id: 'mult', name: 'Multiplier', type: 'number', also: ['multiply by', 'factor'] },
        { id: 'result', name: 'Result this year', type: 'number', required: true, also: ['result', 'actual', 'current year', 'this year', 'actual result'] },
        { id: 'y1', name: 'Result last year', type: 'number', also: ['last year', 'prior year', 'previous year'] },
        { id: 'y2', name: 'Result 2 years ago', type: 'number', also: ['2 years ago'] },
        { id: 'y3', name: 'Result 3 years ago', type: 'number', also: ['3 years ago'] },
        { id: 'target', name: 'Target', type: 'number', also: ['target this year', 'budget target'] },
        { id: 'f1', name: 'Forecast year 1', type: 'number', also: ['forecast 1', 'forecast next year'] },
        { id: 'f2', name: 'Forecast year 2', type: 'number', also: ['forecast 2'] },
        { id: 'f3', name: 'Forecast year 3', type: 'number', also: ['forecast 3'] },
        { id: 'f4', name: 'Forecast year 4', type: 'number', also: ['forecast 4'] },
        { id: 'comment', name: 'Explanation', type: 'text', also: ['comment', 'comments', 'material variations', 'material variations and comments', 'commentary'] },
      ],
    },
    {
      id: 'signed', name: 'Last year’s signed statement',
      columns: [
        { id: 'code', name: 'Measure code', type: 'id', required: true, also: ['code', 'indicator code', 'ref'] },
        { id: 'y1', name: 'Result last year', type: 'number', required: true, also: ['last year', 'result', 'actual'] },
        { id: 'y2', name: 'Result 2 years ago', type: 'number', also: ['2 years ago', 'prior year'] },
        { id: 'y3', name: 'Result 3 years ago', type: 'number', also: ['3 years ago'] },
      ],
    },
    {
      id: 'budget', name: 'Approved budget or financial plan',
      columns: [
        { id: 'code', name: 'Measure code', type: 'id', required: true, also: ['code', 'indicator code', 'ref'] },
        { id: 'target', name: 'Target', type: 'number', also: ['target this year'] },
        { id: 'f1', name: 'Forecast year 1', type: 'number', also: ['forecast 1'] },
        { id: 'f2', name: 'Forecast year 2', type: 'number', also: ['forecast 2'] },
        { id: 'f3', name: 'Forecast year 3', type: 'number', also: ['forecast 3'] },
        { id: 'f4', name: 'Forecast year 4', type: 'number', also: ['forecast 4'] },
      ],
    },
    {
      id: 'source', name: 'Source figures', help: 'The numerators and denominators from the trial balance or the service systems.',
      columns: [
        { id: 'code', name: 'Measure code', type: 'id', required: true, also: ['code', 'indicator code', 'ref'] },
        { id: 'num', name: 'Numerator', type: 'number', also: ['numerator value'] },
        { id: 'den', name: 'Denominator', type: 'number', also: ['denominator value'] },
      ],
    },
  ],
  settings: [
    { id: 'threshold', name: 'Movement that needs an explanation', type: 'pct', value: 0.1, help: 'Use the threshold the council set. 10% is only a starting point.' },
    { id: 'years', name: 'Compare the result with', type: 'select', value: '3', options: [['3', 'Each of the last three years'], ['1', 'Last year only']] },
    { id: 'words', name: 'Shortest useful explanation (words)', type: 'number', value: 8 },
    { id: 'generic', name: 'Phrases that explain nothing', type: 'text', value: 'no material variation, no material variations, not applicable, n/a, as expected, in line with expectations, timing differences, normal variation, nil' },
  ],
  rules: {
    calc: { name: 'Result doesn’t recalculate', how: 'Numerator ÷ denominator × multiplier is worked out again and rounded to the decimals shown.', next: 'Get the working behind the result and correct the statement.' },
    inputs: { name: 'Numerator or denominator missing', how: 'Every result needs both.', next: 'Ask for the figures. The result can’t be tested without them.' },
    source: { name: 'Figure differs from its source', how: 'Numerators and denominators are compared with the source figures.', next: 'Trace the figure to the system it came from.' },
    signed: { name: 'Earlier result differs from the signed statement', how: 'Results for earlier years are compared with last year’s signed statement.', next: 'Ask why. A changed result needs a note that says so.' },
    budget: { name: 'Target or forecast differs from the approved budget', how: 'Targets and forecasts are compared with the adopted budget or financial plan.', next: 'Agree to the version the council adopted.' },
    unexplained: { name: 'Moved, with no explanation', how: 'Movements at or above the threshold need an explanation.', next: 'Ask management to add one, then test it against what you know.' },
    weak: { name: 'Explanation says too little', how: 'Explanations that are very short, use a stock phrase, or are repeated word for word on another measure.', next: 'Ask for the cause, its size and what was done about it.' },
    direction: { name: 'Explanation points the wrong way', how: 'The words for up and down in the explanation are compared with the movement.', next: 'Read it closely. It may have been carried over from last year.' },
  },
  limits: ['It can’t judge whether an explanation is true, only whether it is there and fits the direction of the movement.', 'It doesn’t test the systems that count visits, applications or response times.', 'It doesn’t check that every prescribed measure is included. Agree that to the regulations.'],
  checklist: ['The statement includes every prescribed measure for this year.', 'Definitions used for each numerator and denominator match the state’s guidance.', 'Explanations have been compared with council minutes and what the audit team knows.'],

  run({ data, set, has }, out) {
    const list = data.measures, label = (x) => (x.name ? `${x.code} · ${x.name}` : x.code), at = (x) => ({ at: ['measures', x._line] }), n = (v) => AT.fmt.number(v);
    const same = (a, b, dp) => Math.abs(a - b) <= 0.5 * 10 ** -dp + 1e-9;
    const rows = [];
    let tested = 0;
    for (const x of list) {
      const dp = Math.max(...[x.result, x.y1, x.y2, x.y3].map(decimals)), mult = x.mult ?? 1;
      if (has('measures', 'num') && has('measures', 'den')) {
        out.ran('inputs', 1);
        if (x.num == null || x.den == null) out.flag('inputs', label(x), `Reported ${n(x.result)}, but the ${x.num == null ? 'numerator' : 'denominator'} is blank.`, null, at(x));
        else if (x.den === 0) out.flag('inputs', label(x), 'The denominator is zero.', null, at(x));
        else if (x.result != null) {
          const expect = x.num / x.den * mult;
          out.ran('calc', 1); tested++;
          x._calc = expect;
          if (!same(x.result, expect, dp)) {
            let why = '';
            if (same(x.result, expect * 100, dp) || same(x.result, expect / 100, dp)) why = ' It is 100 times out, so the percentage step was skipped or done twice.';
            else if (x.num && Math.abs(x.result - x.den / x.num * mult) <= Math.max(0.5 * 10 ** -dp, Math.abs(x.result) * 0.0005)) why = ' It matches denominator ÷ numerator, so the two are swapped.';
            else if (Math.abs(x.result - expect) < 10 ** -dp) why = ' It was rounded the wrong way.';
            out.flag('calc', label(x), `Reported ${n(x.result)}. ${n(x.num)} ÷ ${n(x.den)}${mult === 1 ? '' : ` × ${n(mult)}`} is ${AT.fmt.number(expect, Math.max(dp, 2))}.${why}`, null, at(x));
          }
        }
      }
      const moves = (set.years === '1' ? ['y1'] : ['y1', 'y2', 'y3']).filter((k) => x[k] != null && x[k] !== 0).map((k) => ({ k, change: (x.result - x[k]) / Math.abs(x[k]) }));
      const ago = { y1: 'last year', y2: '2 years ago', y3: '3 years ago', target: 'the target' };
      if (x.target != null && x.target !== 0) moves.push({ k: 'target', change: (x.result - x.target) / Math.abs(x.target) });
      const big = moves.filter((q) => Math.abs(q.change) >= set.threshold - 1e-9 && x.result != null), comment = x.comment ?? '';
      if (has('measures', 'comment') && moves.length) {
        out.ran('unexplained', 1);
        if (big.length) {
          const top = big[0], said = `${top.change > 0 ? 'Up' : 'Down'} ${AT.fmt.pct(Math.abs(top.change))} on ${ago[top.k]}`;
          const generic = AT.findPhrases(comment, AT.list(set.generic)).length > 0, words = comment.split(/\s+/).filter(Boolean).length;
          if (!words) out.flag('unexplained', label(x), `${said}, with no explanation.`, null, at(x));
          else {
            out.ran('weak', 1);
            const twin = list.find((y) => y !== x && y.comment && AT.norm(y.comment) === AT.norm(comment));
            if (words < set.words || (generic && words < set.words * 2)) out.flag('weak', label(x), `${said}. The explanation is only ${AT.quote(comment)}.`, null, at(x));
            else if (twin) out.flag('weak', label(x), `${said}. The same words are used to explain ${twin.code}.`, null, at(x));
            out.ran('direction', 1);
            const up = AT.findPhrases(comment, UP).length, down = AT.findPhrases(comment, DOWN).length, all = big.every((q) => Math.sign(q.change) === Math.sign(top.change));
            if (all && ((top.change > 0 && down && !up) || (top.change < 0 && up && !down))) out.flag('direction', label(x), `${said}, but the explanation only talks about ${up ? 'an increase' : 'a decrease'}: ${AT.quote(comment)}.`, null, at(x));
          }
        }
      }
      rows.push({ code: x.code, name: x.name, result: x.result, calc: x._calc ?? null, y1: x.y1, change: x.y1 ? (x.result - x.y1) / Math.abs(x.y1) : null, target: x.target, against: x.target ? (x.result - x.target) / Math.abs(x.target) : null, comment: x.comment });
    }
    if (!has('measures', 'num') || !has('measures', 'den')) { out.skip('calc', 'Needs numerators and denominators'); out.skip('inputs', 'Needs numerators and denominators'); }
    if (!has('measures', 'comment')) for (const r of ['unexplained', 'weak', 'direction']) out.skip(r, 'Needs the explanations');
    else for (const r of ['unexplained', 'weak', 'direction']) out.skip(r, r === 'unexplained' ? 'Needs earlier results or targets' : 'No explanations were needed');

    const compare = (rule, other, fields, wording) => {
      if (!has(other)) { out.skip(rule, `Needs ${AT.getTool('performance').inputs.find((i) => i.id === other).name.toLowerCase()}`); return; }
      const ref = new Map(data[other].map((x) => [x.code, x])), use = fields.filter(([f]) => has('measures', f) && has(other, f));
      for (const x of list) {
        const y = ref.get(x.code);
        if (!y) { out.note(`${x.code} isn’t in ${wording}.`); continue; }
        for (const [f, what] of use) {
          if (x[f] == null && y[f] == null) continue;
          out.ran(rule, 1);
          if (x[f] == null || y[f] == null || Math.abs(x[f] - y[f]) > 1e-9) out.flag(rule, label(x), `${what} is ${n(x[f])} here and ${n(y[f])} in ${wording}.`, null, at(x));
        }
      }
    };
    compare('signed', 'signed', [['y1', 'Last year’s result'], ['y2', 'The result 2 years ago'], ['y3', 'The result 3 years ago']], 'last year’s signed statement');
    compare('budget', 'budget', [['target', 'The target'], ['f1', 'The year 1 forecast'], ['f2', 'The year 2 forecast'], ['f3', 'The year 3 forecast'], ['f4', 'The year 4 forecast']], 'the approved budget');
    compare('source', 'source', [['num', 'The numerator'], ['den', 'The denominator']], 'the source figures');

    out.metric('Measures', list.length);
    out.metric('Results recalculated', tested);
    out.metric('Moved by the threshold or more', rows.filter((r) => Math.abs(r.change ?? 0) >= set.threshold).length, 'count', 'On last year');
    out.table('results', 'Results recalculated', [{ id: 'code', name: 'Code' }, { id: 'name', name: 'Measure', under: 'code' }, { id: 'result', name: 'Reported', type: 'number', dp: 2 }, { id: 'calc', name: 'Recalculated', type: 'number', dp: 2 }, { id: 'y1', name: 'Last year', type: 'number', dp: 2 }, { id: 'change', name: 'Change', type: 'pct' }, { id: 'target', name: 'Target', type: 'number', dp: 2 }, { id: 'against', name: 'Against target', type: 'pct' }, { id: 'comment', name: 'Explanation' }], rows);
  },

  sample() {
    const r = new AT.Random(4004), rd = AT.round;
    const spec = [['AF2', 'Health inspections of aquatic facilities', 14, 3, 1], ['AF6', 'Visits to aquatic facilities per person', 412600, 61400, 1], ['AF7', 'Net cost of aquatic facilities per visit ($)', 1938000, 412600, 1], ['FS2', 'Food safety inspections completed (%)', 318, 330, 100], ['FS3', 'Cost of food safety service per premises ($)', 402000, 655, 1], ['G2', 'Community satisfaction with engagement', 5420, 100, 1], ['LB2', 'Library loans per item', 296000, 71800, 1], ['LB4', 'Active library borrowers (%)', 9950, 61400, 100],
      ['LB5', 'Cost of library service per person ($)', 2230000, 61400, 1], ['R2', 'Sealed local roads below renewal level (%)', 34, 812, 100], ['R4', 'Cost of sealed local road resealing ($ per m2)', 3180000, 104000, 1], ['SP2', 'Planning applications decided on time (%)', 402, 561, 100], ['SP3', 'Cost of statutory planning per application ($)', 1610000, 561, 1], ['WC2', 'Kerbside bins missed per 10,000 lifts', 1480, 2860000, 10000], ['WC5', 'Kerbside waste diverted from landfill (%)', 14600, 28300, 100],
      ['E2', 'Expenses per property assessment ($)', 150000000, 33400, 1], ['L1', 'Current assets to current liabilities (%)', 64200000, 28700000, 100], ['O2', 'Loans to rate revenue (%)', 11800000, 71900000, 100], ['O5', 'Asset renewal and upgrade to depreciation (%)', 13100000, 24900000, 100], ['OP1', 'Adjusted underlying surplus (%)', 2900000, 152600000, 100], ['S1', 'Rates to adjusted underlying revenue (%)', 71900000, 152600000, 100], ['C1', 'Expenses per head of population ($)', 150000000, 61400, 1]];
    const near = (v) => rd(v * (1 + r.between(-55, 55) / 1000)), notes = {
      AF2: '', FS3: 'Two vacant inspector positions were filled in August, which increased salary costs across the full year.', SP2: 'Four senior planners left between September and December, so fewer applications were decided inside the statutory time.', O2: 'Council repaid the final loan for the civic centre in March, which reduced borrowings.', WC2: 'A new collection contractor started in October and missed more bins while its drivers learned the routes.', O5: 'Timing differences', E2: '',
    };
    const list = spec.map(([code, name, num, den, mult]) => {
      const v = rd(num / den * mult);
      return { code, name, num, den, mult, result: v, y1: near(v), y2: near(v), y3: near(v), target: near(v), f: [near(v), near(v), near(v), near(v)], comment: '' };
    });
    const get = (c) => list.find((x) => x.code === c), set3 = (c, y1, y2, y3, target) => Object.assign(get(c), { y1, y2, y3, target });
    set3('FS3', 541.2, 548.9, 552.75, 598); get('FS3').comment = notes.FS3;                                 // properly explained
    set3('SP2', 84.6, 82.15, 83.9, 72.5); get('SP2').comment = notes.SP2;                                   // properly explained
    set3('O2', 24.8, 27.15, 29.6, 16.9); get('O2').comment = notes.O2;
    set3('WC2', 4.12, 4.05, 3.98, 5.02); get('WC2').comment = notes.WC2;
    set3('AF2', 3.67, 3.67, 3.33, 4.6);                                                                     // moved, not explained
    set3('O5', 43.7, 45.2, 42.85, 51.5); get('O5').comment = notes.O5;                                       // stock phrase
    set3('AF7', 5.41, 5.36, 5.48, 4.8); get('AF7').comment = 'Energy prices increased sharply and lifted the cost of heating the outdoor pool.'; // wrong direction
    const signed = list.map((x) => [x.code, x.y1, x.y2, x.y3]), budget = list.map((x) => [x.code, x.target, ...x.f]), source = list.map((x) => [x.code, x.num, x.den]);
    get('LB5').result = 35.32;                                                                               // calculation error
    Object.assign(get('OP1'), { result: 0.02, y1: 0.02, y2: 0.02, y3: 0.02, target: 0.02 }); for (const s of [signed, budget]) { const q = s.find((x) => x[0] === 'OP1'); if (s === signed) q.splice(1, 3, 0.02, 0.02, 0.02); else q[1] = 0.02; } // percentage step skipped
    get('S1').y2 = rd(get('S1').y2 + 0.9);                                                                   // earlier year changed
    get('L1').f[1] = rd(get('L1').f[1] - 12);                                                                // forecast changed
    source.find((x) => x[0] === 'R2')[1] = 43;                                                               // digits swapped at the source
    get('C1').den = '';                                                                                      // no denominator
    source.find((x) => x[0] === 'C1')[2] = '';
    return {
      inputs: {
        measures: { name: 'performance-statement-2025-26.csv (made up)', rows: [['Measure code', 'Measure', 'Numerator', 'Denominator', 'Multiplier', 'Result this year', 'Result last year', 'Result 2 years ago', 'Result 3 years ago', 'Target', 'Forecast year 1', 'Forecast year 2', 'Forecast year 3', 'Forecast year 4', 'Explanation'], ...list.map((x) => [x.code, x.name, x.num, x.den, x.mult, x.result, x.y1, x.y2, x.y3, x.target, ...x.f, x.comment])] },
        signed: { name: 'signed-performance-statement-2024-25.csv (made up)', rows: [['Measure code', 'Result last year', 'Result 2 years ago', 'Result 3 years ago'], ...signed] },
        budget: { name: 'adopted-budget-measures.csv (made up)', rows: [['Measure code', 'Target', 'Forecast year 1', 'Forecast year 2', 'Forecast year 3', 'Forecast year 4'], ...budget] },
        source: { name: 'source-figures.csv (made up)', rows: [['Measure code', 'Numerator', 'Denominator'], ...source] },
      },
      planted: { calc: ['LB5', 'OP1'], inputs: ['C1'], source: ['R2'], signed: ['S1'], budget: ['L1'], unexplained: ['AF2'], weak: ['O5'], direction: ['AF7'] },
    };
  },
});
