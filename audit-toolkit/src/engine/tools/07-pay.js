// Tool 7. Pay and leave recalculation.

AT.tool({
  id: 'pay', rank: 7, name: 'Pay and leave recalculation', short: 'Pay and leave',
  purpose: 'Recalculates every pay against the agreement, matches people paid to the staff list, and rebuilds the leave liabilities.',
  evidence: { text: 'Late evidence about a payroll system migration held up opinions for the Department of Government Services and the entities it pays for.', source: 'VAGO, Report on the Annual Financial Report of the State of Victoria 2025–26', url: 'https://www.audit.vic.gov.au/report/auditor-generals-report-annual-financial-report-state-victoria-2025-26' },
  area: 'Expenses',
  standards: ['AASB 119', 'ASA 520', 'ASA 540'],
  objective: 'Establish whether people were paid the right amounts and whether leave liabilities are complete and measured in line with AASB 119.',
  inputs: [
    {
      id: 'pay', name: 'Payroll listing', required: true, total: 'gross', ledgerName: 'Salaries expense in the ledger', help: 'One line per person per pay.',
      columns: [
        { id: 'person', name: 'Employee ID', type: 'id', required: true, also: ['employee no', 'employee number', 'staff id', 'payroll number', 'employee'] },
        { id: 'date', name: 'Pay period end', type: 'date', required: true, also: ['pay date', 'period ending', 'period end date', 'pay period'] },
        { id: 'grade', name: 'Classification', type: 'text', also: ['grade', 'band', 'level', 'classification step', 'award code'] },
        { id: 'fte', name: 'FTE', type: 'number', also: ['full time equivalent', 'time fraction'] },
        { id: 'base', name: 'Base pay', type: 'money', required: true, also: ['ordinary pay', 'base salary', 'normal pay', 'ordinary time earnings'] },
        { id: 'gross', name: 'Gross pay', type: 'money', also: ['gross', 'total gross', 'gross earnings'] },
        { id: 'super', name: 'Super', type: 'money', also: ['superannuation', 'employer super', 'sgc', 'super guarantee'] },
        { id: 'bank', name: 'Bank account', type: 'id', also: ['account number', 'bsb and account', 'bank account number'] },
      ],
    },
    {
      id: 'rates', name: 'Agreement pay rates', help: 'Full-time annual salary for each classification, with the date it starts.',
      columns: [
        { id: 'grade', name: 'Classification', type: 'text', required: true, also: ['grade', 'band', 'level', 'award code'] },
        { id: 'from', name: 'Effective from', type: 'date', required: true, also: ['start date', 'effective date', 'date from'] },
        { id: 'annual', name: 'Annual salary', type: 'money', required: true, also: ['salary', 'annual rate', 'full time salary'] },
      ],
    },
    {
      id: 'staff', name: 'Staff list', help: 'From the human resources system, not payroll, if they are separate.',
      columns: [
        { id: 'person', name: 'Employee ID', type: 'id', required: true, also: ['employee no', 'employee number', 'staff id', 'employee'] },
        { id: 'name', name: 'Position', type: 'text', also: ['name', 'role', 'title', 'position title'] },
        { id: 'start', name: 'Start date', type: 'date', also: ['commencement date', 'hire date', 'service start date'] },
        { id: 'end', name: 'End date', type: 'date', also: ['termination date', 'cessation date', 'finish date'] },
      ],
    },
    {
      id: 'leave', name: 'Leave balances', total: 'lslBook', ledgerName: 'Long service leave provision in the ledger', help: 'Hours owed at the balance date and the liability recorded for each person.',
      columns: [
        { id: 'person', name: 'Employee ID', type: 'id', required: true, also: ['employee no', 'employee number', 'staff id', 'employee'] },
        { id: 'start', name: 'Service start date', type: 'date', also: ['start date', 'continuous service date', 'recognised service date'] },
        { id: 'rate', name: 'Hourly rate', type: 'money', required: true, also: ['ordinary hourly rate', 'rate per hour'] },
        { id: 'al', name: 'Annual leave hours', type: 'number', also: ['al hours', 'annual leave balance'] },
        { id: 'lsl', name: 'Long service leave hours', type: 'number', also: ['lsl hours', 'lsl balance', 'long service leave balance'] },
        { id: 'alBook', name: 'Annual leave liability', type: 'money', also: ['al provision', 'annual leave provision'] },
        { id: 'lslBook', name: 'Long service leave liability', type: 'money', also: ['lsl provision', 'long service leave provision'] },
        { id: 'current', name: 'LSL shown as', type: 'text', also: ['lsl classification', 'current or non-current', 'current'] },
      ],
    },
  ],
  settings: [
    { id: 'balance', name: 'Balance date', type: 'date', value: (e) => e.balance },
    { id: 'divisor', name: 'Fortnights in a year', type: 'number', value: 26.0893, min: 1, max: 366, help: 'The divisor Victorian public sector payrolls use. Change it if the agreement uses another.' },
    { id: 'tolerance', name: 'Tolerance per pay', type: 'money', value: 1 },
    { id: 'super', name: 'Super rate', type: 'pct', value: 0.12, max: 1, help: '12% from 1 July 2025.' },
    { id: 'superOn', name: 'Super is worked out on', type: 'select', value: 'base', options: [['base', 'Base pay'], ['gross', 'Gross pay']] },
    { id: 'oncost', name: 'On-costs added to leave', type: 'pct', value: 0.15, help: 'Super, WorkCover and payroll tax if it applies.' },
    { id: 'growth', name: 'Wage growth', type: 'pct', value: 0.0415, min: -0.5, max: 1, help: 'Use the rate the state or agency set for this balance date.' },
    { id: 'discount', name: 'Discount rate', type: 'pct', value: 0.04844, min: -0.5, max: 1, help: 'Use the rate the state or agency set for this balance date.' },
    { id: 'vest', name: 'Years until long service leave vests', type: 'number', value: 7, max: 50 },
    { id: 'taken', name: 'Average years until vested leave is taken', type: 'number', value: 4, max: 50 },
    { id: 'chance', name: 'Chance of staying until it vests', type: 'text', value: '20%, 30%, 40%, 55%, 70%, 80%, 90%', check: (v) => (AT.list(v).length && AT.list(v).every((c) => AT.parseNumber(c) >= 0 && AT.parseNumber(c) <= 100) ? '' : 'Enter percentages with commas between them, such as 20%, 30%.'), help: 'For people with 0, 1, 2, 3, 4, 5 and 6 full years of service. Replace with the agency’s own rates.' },
    { id: 'leaveTolerance', name: 'Tolerance for leave, per person', type: 'money', value: 500 },
  ],
  rules: {
    rate: { name: 'Pay differs from the agreement', how: 'Annual salary × FTE ÷ fortnights, using the rate in force on each pay date.', next: 'Check the contract and any higher duties. Then look for the same error in other pays.' },
    grade: { name: 'Classification not in the agreement', how: 'Every classification paid must have a rate.', next: 'Ask for the executive contract or the approval for the rate.' },
    ghost: { name: 'Paid but not on the staff list', how: 'Every person paid must be on the staff list.', next: 'See the employment contract and confirm the person with their manager.' },
    left: { name: 'Paid after leaving', how: 'Pay periods that start after the person’s end date.', next: 'Check whether it is a final payment. If not, ask what was recovered.' },
    early: { name: 'Paid before starting', how: 'Pay periods that end before the person’s start date.', next: 'Check the start date on the contract.' },
    twice: { name: 'Paid twice for one period', how: 'More than one line for the same person and period.', next: 'Check whether the second line is a correction.' },
    super: { name: 'Super differs from the set rate', how: 'Super recorded is compared with the rate × pay for each person over the year.', next: 'Check for salary sacrifice, defined benefit members and the maximum contribution base.' },
    bank: { name: 'Bank account shared by several people', how: 'One bank account receiving pay for more than one person.', next: 'Couples can share an account. Confirm it, and look for people who don’t exist.' },
    annual: { name: 'Annual leave liability differs', how: 'Hours × rate × (1 + on-costs).', next: 'Check the hourly rate and on-costs used.' },
    long: { name: 'Long service leave liability differs', how: 'Vested leave is discounted over the average years until taken. Unvested leave is weighted by the chance of vesting and discounted to that date.', next: 'Compare the assumptions used: discount rate, wage growth and chance of staying.' },
    split: { name: 'Long service leave shown on the wrong side of current and non-current', how: 'Leave that has vested is current, because the entity can’t defer paying it.', next: 'Correct the note and the current liabilities total.' },
  },
  limits: ['It doesn’t test hours worked, overtime or allowances against timesheets.', 'The chance of staying is a judgement. Test it against the agency’s own turnover.', 'It can’t tell a genuine shared bank account from a false one.'],
  checklist: ['The agreement rates were taken from the approved agreement, not from payroll.', 'Starters and leavers near the balance date were tested to their contracts.', 'Higher duties and allowances were tested on a sample.', 'The discount rate and wage growth agree to the rates published for this balance date.'],

  run({ data, set, has }, out) {
    const pay = data.pay, m = (v) => AT.fmt.money(v, 2), z = (v) => v ?? 0, people = AT.group(pay, (p) => p.person);
    const staff = has('staff') ? new Map(data.staff.map((s) => [s.person, s])) : null;
    const label = (id) => (staff?.get(id)?.name ? `${id} · ${staff.get(id).name}` : id), at = (p, input = 'pay') => ({ at: [input, p._line] });

    if (has('rates') && has('pay', 'grade')) {
      const byGrade = AT.group(data.rates.filter((x) => x.from), (x) => AT.norm(x.grade));
      for (const l of byGrade.values()) l.sort((a, b) => a.from.localeCompare(b.from));
      let expected = 0, tested = 0;
      const unknown = new Map();
      for (const [id, list] of people) {
        const groups = new Map();
        for (const p of list) {
          const steps = byGrade.get(AT.norm(p.grade));
          out.ran('grade', 1);
          if (!steps) { const u = unknown.get(p.grade) ?? { count: 0, amount: 0, people: new Set(), line: p }; u.count++; u.amount += z(p.base); u.people.add(id); unknown.set(p.grade, u); continue; }
          if (!p.date) continue;
          const i = steps.findLastIndex((s) => s.from <= p.date), now = steps[i];
          if (!now) continue;
          const each = (annual) => AT.round(annual * (p.fte ?? 1) / set.divisor), right = each(now.annual), before = i > 0 ? each(steps[i - 1].annual) : null;
          // A rise that starts inside the fortnight can be paid at either rate or a mix.
          const mixed = before != null && AT.daysBetween(now.from, p.date) < 14, low = mixed ? Math.min(before, right) : right, high = mixed ? Math.max(before, right) : right;
          expected += right; tested += z(p.base); out.ran('rate', 1);
          const diff = p.base > high ? p.base - high : p.base < low ? p.base - low : 0;
          if (Math.abs(diff) <= set.tolerance + 0.005) continue;
          let why = 'other';
          if (before != null && Math.abs(p.base - before) <= set.tolerance) why = 'old';
          else if (p.fte && p.fte !== 1 && Math.abs(p.base - AT.round(now.annual / set.divisor)) <= set.tolerance) why = 'fte';
          else { const twin = [...byGrade].find(([g, s]) => g !== AT.norm(p.grade) && s.some((x) => x.from <= p.date && Math.abs(each(x.annual) - p.base) <= set.tolerance)); if (twin) why = `grade:${twin[1][0].grade}`; }
          if (!groups.has(why)) groups.set(why, []);
          groups.get(why).push({ p, diff, right });
        }
        for (const [why, hits] of groups) {
          const a = hits[0], b = hits[hits.length - 1], total = AT.sum(hits, (h) => h.diff);
          const reason = why === 'old' ? ' The old rate was still being used.' : why === 'fte' ? ' The full-time amount was paid to a part-time employee.' : why.startsWith('grade:') ? ` The amount matches ${why.slice(6)}.` : '';
          out.flag('rate', label(id), `Paid ${m(a.p.base)} against ${m(a.right)} for ${a.p.grade} at ${AT.fmt.number(a.p.fte ?? 1)} FTE${hits.length > 1 ? `, on ${hits.length} pays from ${AT.fmt.date(a.p.date)} to ${AT.fmt.date(b.p.date)}` : `, on ${AT.fmt.date(a.p.date)}`}.${reason}`, total, at(a.p));
        }
      }
      for (const [grade, u] of unknown) out.flag('grade', grade || 'Blank', `${AT.plural(u.count, 'pay')} to ${AT.plural(u.people.size, 'person', 'people')}, ${[...u.people].slice(0, 3).join(', ')}${u.people.size > 3 ? ' and others' : ''}.`, u.amount, at(u.line));
      out.metric('Base pay recalculated', tested, 'money', `Expected ${AT.fmt.money(expected)}`);
    } else for (const r of ['rate', 'grade']) out.skip(r, 'Needs classifications and agreement pay rates');

    if (staff) {
      const dated = pay.filter((p) => p.date && staff.has(p.person)).length;
      out.ran('ghost', people.size); out.ran('left', dated); out.ran('early', dated);
      for (const [id, list] of people) {
        const s = staff.get(id);
        if (!s) { out.flag('ghost', id, `Paid ${AT.plural(list.length, 'time')}, from ${AT.fmt.date(list[0].date)} to ${AT.fmt.date(list[list.length - 1].date)}.`, AT.sum(list, (p) => p.gross ?? p.base), at(list[0])); continue; }
        const late = s.end ? list.filter((p) => p.date && AT.addDays(p.date, -13) > s.end) : [], soon = s.start ? list.filter((p) => p.date && p.date < s.start) : [];
        if (late.length) out.flag('left', label(id), `Left on ${AT.fmt.date(s.end)}. ${AT.plural(late.length, 'later pay')}, the last for ${AT.fmt.date(late[late.length - 1].date)}.`, AT.sum(late, (p) => p.gross ?? p.base), at(late[0]));
        if (soon.length) out.flag('early', label(id), `Started on ${AT.fmt.date(s.start)}. ${AT.plural(soon.length, 'earlier pay')}, the first for ${AT.fmt.date(soon[0].date)}.`, AT.sum(soon, (p) => p.gross ?? p.base), at(soon[0]));
      }
    } else for (const r of ['ghost', 'left', 'early']) out.skip(r, 'Needs the staff list');

    out.ran('twice', pay.length);
    for (const [, list] of AT.group(pay, (p) => `${p.person}|${p.date}`)) if (list.length > 1 && z(list[1].base) > 0) out.flag('twice', label(list[0].person), `${AT.plural(list.length, 'line')} for the period ending ${AT.fmt.date(list[0].date)}, for ${list.map((p) => m(p.gross ?? p.base)).join(' and ')}.`, AT.sum(list.slice(1), (p) => p.gross ?? p.base), at(list[1]));

    if (has('pay', 'super')) {
      out.ran('super', people.size);
      for (const [id, list] of people) {
        const on = AT.sum(list, (p) => (set.superOn === 'gross' ? p.gross ?? p.base : p.base)), got = AT.sum(list, (p) => p.super), want = AT.round(on * set.super);
        if (Math.abs(got - want) > Math.max(set.tolerance * list.length, 1)) out.flag('super', label(id), `Super of ${m(got)} is ${AT.fmt.pct(on ? got / on : 0, 2)} of ${set.superOn} pay. At ${AT.fmt.rate(set.super)} it is ${m(want)}.`, got - want, at(list[0]));
      }
    } else out.skip('super', 'Needs super amounts');
    if (has('pay', 'bank')) {
      const banks = AT.group(pay.filter((p) => p.bank), (p) => p.bank);
      out.ran('bank', banks.size);
      for (const [bank, list] of banks) { const ids = [...new Set(list.map((p) => p.person))]; if (ids.length > 1) out.flag('bank', ids.join(' and '), `${ids.length} people are paid into the account ending ${bank.slice(-3)}.`, AT.sum(list, (p) => p.gross ?? p.base), at(list[0])); }
    } else out.skip('bank', 'Needs bank accounts');

    if (has('leave')) {
      const chance = AT.list(set.chance).map((c) => AT.parseNumber(c)).map((c) => (c > 1 ? c / 100 : c)), per = (1 + set.growth) / (1 + set.discount), sum = { al: 0, alBook: 0, vested: 0, unvested: 0, lslBook: 0, currentBook: 0 };
      const vestedFactor = per ** set.taken;
      let noService = 0;
      for (const l of data.leave) {
        if (l.al != null && has('leave', 'alBook')) {
          const want = AT.round(l.al * z(l.rate) * (1 + set.oncost));
          sum.al += want; sum.alBook += z(l.alBook); out.ran('annual', 1);
          if (Math.abs(z(l.alBook) - want) > set.leaveTolerance) { const bare = Math.abs(z(l.alBook) - l.al * l.rate) <= 1; out.flag('annual', label(l.person), `Recorded ${m(z(l.alBook))}. ${AT.fmt.number(l.al)} hours × ${m(l.rate)} plus on-costs is ${m(want)}.${bare ? ' On-costs were left out.' : ''}`, z(l.alBook) - want, at(l, 'leave')); }
        }
        if (l.lsl != null && has('leave', 'lslBook')) {
          if (!l.start) { noService++; continue; }
          const years = AT.daysBetween(l.start, set.balance) / 365.25, vested = years >= set.vest, nominal = l.lsl * z(l.rate) * (1 + set.oncost);
          const want = AT.round(vested ? nominal * vestedFactor : nominal * (chance[Math.min(chance.length - 1, Math.max(0, Math.floor(years)))] ?? 0) * per ** (set.vest - years));
          sum[vested ? 'vested' : 'unvested'] += want; sum.lslBook += z(l.lslBook); out.ran('long', 1);
          if (Math.abs(z(l.lslBook) - want) > set.leaveTolerance) {
            const why = !vested && Math.abs(z(l.lslBook) - nominal) <= Math.max(1, nominal * 0.002) ? ' The full value was recorded, with no allowance for the chance of leaving.' : vested && Math.abs(z(l.lslBook) - nominal * per ** set.taken / (1 + set.oncost)) <= Math.max(1, nominal * 0.002) ? ' On-costs were left out.' : '';
            out.flag('long', label(l.person), `Recorded ${m(z(l.lslBook))}. With ${AT.fmt.number(years, 1)} years of service, it comes to ${m(want)}.${why}`, z(l.lslBook) - want, at(l, 'leave'));
          }
          if (has('leave', 'current') && l.current) {
            const shown = /^non/i.test(l.current) ? 'non-current' : 'current', right = vested ? 'current' : 'non-current';
            if (shown === 'current') sum.currentBook += z(l.lslBook);
            out.ran('split', 1);
            if (shown !== right) out.flag('split', label(l.person), `Shown as ${shown}. With ${AT.fmt.number(years, 1)} years of service, it should be ${right}.`, l.lslBook, at(l, 'leave'));
          }
        }
      }
      if (noService) out.note(`${AT.plural(noService, 'person', 'people')} in the leave file ${noService === 1 ? 'has' : 'have'} no service start date, so their long service leave wasn’t tested.`);
      const row = (name, book, calc) => ({ name, book: AT.round(book), calc: AT.round(calc), diff: AT.round(book - calc) });
      out.table('leave', 'Leave liabilities', [{ id: 'name', name: 'Liability' }, { id: 'book', name: 'Recorded ($)', type: 'money' }, { id: 'calc', name: 'Recalculated ($)', type: 'money' }, { id: 'diff', name: 'Difference ($)', type: 'money' }], [row('Annual leave', sum.alBook, sum.al), row('Long service leave', sum.lslBook, sum.vested + sum.unvested), ...(has('leave', 'current') ? [row('Long service leave, current', sum.currentBook, sum.vested), row('Long service leave, non-current', sum.lslBook - sum.currentBook, sum.unvested)] : [])]);
      out.metric('Leave liability recalculated', sum.al + sum.vested + sum.unvested, 'money', `Recorded ${AT.fmt.money(sum.alBook + sum.lslBook)}`);
      if (!has('leave', 'alBook')) out.skip('annual', 'Needs annual leave hours and liabilities');
      if (!has('leave', 'lslBook') || !has('leave', 'start')) out.skip('long', 'Needs service dates, hours and liabilities');
      if (!has('leave', 'current')) out.skip('split', 'Needs the current or non-current column');
    } else for (const r of ['annual', 'long', 'split']) out.skip(r, 'Needs leave balances');

    out.result.metrics.unshift({ label: 'People paid', value: people.size, kind: 'count', note: `${AT.fmt.count(pay.length)} pays` });
    out.chart('months', 'Gross pay by month ($)', [...AT.group(pay.filter((p) => p.date), (p) => p.date.slice(0, 7))].sort().map(([k, l]) => ({ label: AT.fmt.date(`${k}-01`).slice(2), value: AT.sum(l, (p) => p.gross ?? p.base), note: AT.plural(l.length, 'pay') })), { kind: 'money', ordered: true });
  },

  sample() {
    const r = new AT.Random(7007), grades = [['Band 3A', 61400], ['Band 4B', 71250], ['Band 5B', 82900], ['Band 6C', 97600], ['Band 7B', 113800], ['Band 8A', 131500]], rise = '2026-01-01', bal = '2026-06-30';
    const rates = grades.flatMap(([g, a]) => [[g, '2025-01-01', a], [g, rise, AT.round(a * 1.03, 0)]]), jobs = ['Works officer', 'Customer service officer', 'Librarian', 'Planner', 'Team leader', 'Engineer', 'Early childhood teacher', 'Ranger'];
    const salary = (g, d) => rates.filter((x) => x[0] === g && x[1] <= d).at(-1)[2], pay = [], staff = [], leave = [], per = 1.0415 / 1.04844, chance = [0.2, 0.3, 0.4, 0.55, 0.7, 0.8, 0.9];
    for (let i = 1; i <= 44; i++) {
      const id = `E${2000 + i}`, grade = r.pick(grades)[0], fte = i % 6 === 0 ? 0.6 : 1, start = AT.addDays(bal, -r.between(400, 6200));
      const s = { id, grade, fte, start, end: '', bank: `063000${r.between(100000, 999999)}` };
      staff.push(s);
      if (i === 9) s.end = '2026-02-20';
      if (i === 14) s.start = '2025-10-13';
      if (i === 31) s.bank = staff[17].bank;                                                                // shared account
      for (let k = 0; k < 26; k++) {
        const date = AT.addDays('2025-07-10', k * 14);
        if (i === 14 && k < 6) continue;                                                                    // first pay is one period early
        if (i === 9 && k > 18) continue;                                                                    // one pay after leaving
        let base = AT.round(salary(grade, i === 7 && date >= rise && k < 20 ? '2025-12-31' : date) * fte / 26.0893);
        if (i === 12 && k >= 10) base = AT.round(salary(grade, date) / 26.0893);                            // part-timer paid full time
        const extra = r.int(6) === 0 ? r.between(40, 260) : 0;
        pay.push([id, date, i === 40 ? 'Contract' : grade, fte, base, base + extra, AT.round(base * (i === 23 ? 0.115 : 0.12)), s.bank]);
        if (i === 27 && k === 15) pay.push([id, date, grade, fte, base, base, AT.round(base * 0.12), s.bank]); // paid twice
      }
      if (i === 9) continue;
      const years = AT.daysBetween(s.start, bal) / 365.25, rate = AT.round(salary(grade, bal) / 26.0893 / 76), al = r.between(20, 210), lsl = AT.round(years * 1.3 * 38 * fte, 1), full = lsl * rate * 1.15, vested = years >= 7;
      leave.push([id, s.start, rate, al, lsl, AT.round(al * rate * (i === 16 ? 1 : 1.15)), AT.round(vested ? full * per ** 4 : i === 20 ? full : full * chance[Math.floor(years)] * per ** (7 - years)), (i === 35 ? !vested : vested) ? 'Current' : 'Non-current']);
    }
    const fix = (i, years) => { const s = staff[i - 1], l = leave.find((x) => x[0] === s.id); s.start = AT.addDays(bal, -Math.round(years * 365.25)); const y = AT.daysBetween(s.start, bal) / 365.25, v = y >= 7; l[1] = s.start; l[4] = AT.round(y * 1.3 * 38 * s.fte, 1); const full = l[4] * l[2] * 1.15; l[6] = AT.round(v ? full * per ** 4 : i === 20 ? full : full * chance[Math.floor(y)] * per ** (7 - y)); l[7] = (i === 35 ? !v : v) ? 'Current' : 'Non-current'; };
    fix(20, 4.4); fix(35, 9.2); leave.find((x) => x[0] === 'E2016')[3] = 190; { const l = leave.find((x) => x[0] === 'E2016'); l[5] = AT.round(190 * l[2]); }
    for (const [k, date] of ['2026-03-05', '2026-03-19', '2026-04-02', '2026-04-16'].entries()) pay.push(['E2099', date, 'Band 4B', 1, AT.round(salary('Band 4B', date) / 26.0893), AT.round(salary('Band 4B', date) / 26.0893), AT.round(AT.round(salary('Band 4B', date) / 26.0893) * 0.12), '063000777123']); // not on the staff list
    pay.sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0]));
    return {
      inputs: {
        pay: { name: 'payroll-listing-2025-26.csv (made up)', ledger: AT.sum(pay, (p) => p[5]), ledgerSource: 'Trial balance, account 5001', rows: [['Employee ID', 'Pay period end', 'Classification', 'FTE', 'Base pay', 'Gross pay', 'Super', 'Bank account'], ...pay] },
        rates: { name: 'agreement-pay-rates.csv (made up)', rows: [['Classification', 'Effective from', 'Annual salary'], ...rates] },
        staff: { name: 'staff-list.csv (made up)', rows: [['Employee ID', 'Position', 'Start date', 'End date'], ...staff.map((s, i) => [s.id, jobs[i % jobs.length], s.start, s.end])] },
        leave: { name: 'leave-balances-30-June-2026.csv (made up)', ledger: AT.sum(leave, (l) => l[6]), ledgerSource: 'Trial balance, account 2210', rows: [['Employee ID', 'Service start date', 'Hourly rate', 'Annual leave hours', 'Long service leave hours', 'Annual leave liability', 'Long service leave liability', 'LSL shown as'], ...leave] },
      },
      planted: { rate: ['E2007', 'E2012'], grade: ['Contract'], ghost: ['E2099'], left: ['E2009'], early: ['E2014'], twice: ['E2027'], super: ['E2023'], bank: ['E2018 and E2031'], annual: ['E2016'], long: ['E2020'], split: ['E2035'] },
    };
  },
});
