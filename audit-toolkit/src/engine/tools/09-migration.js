// Tool 9. System migration check.

AT.tool({
  id: 'migration', rank: 9, name: 'System migration check', short: 'System migration',
  purpose: 'Compares every record and every field from the old system with the new one, and says what went wrong with each difference.',
  evidence: { text: 'Transport Scotland’s auditors reported a £23.4 million difference between asset values in the old and new systems.', source: 'Audit Scotland, 2024/25 annual audit report', url: 'https://audit.scot/uploads/2025-11/aar_2425_transport_scotland.pdf' },
  standards: ['ASA 315', 'ASA 330', 'ASA 500'],
  objective: 'Establish whether data moved to the new system completely and accurately.',
  inputs: [
    { id: 'old', name: 'Extract from the old system', required: true, keepRaw: true, total: 'amount', ledgerName: 'Old system’s control total', help: 'One line per record at the cut-over date.', columns: [
      { id: 'key', name: 'Record number', type: 'id', required: true, also: ['id', 'record id', 'invoice no', 'invoice number', 'asset id', 'employee id', 'account', 'supplier id', 'customer id', 'key'] },
      { id: 'amount', name: 'Amount', type: 'money', also: ['balance', 'value', 'closing balance', 'net book value'] }] },
    { id: 'new', name: 'Extract from the new system', required: true, keepRaw: true, total: 'amount', ledgerName: 'New system’s control total', help: 'The same records, straight after they were loaded.', columns: [
      { id: 'key', name: 'Record number', type: 'id', required: true, also: ['id', 'record id', 'invoice no', 'invoice number', 'asset id', 'employee id', 'account', 'supplier id', 'customer id', 'key'] },
      { id: 'amount', name: 'Amount', type: 'money', also: ['balance', 'value', 'closing balance', 'net book value'] }] },
    { id: 'codes', name: 'Code mapping', help: 'Old and new codes, if a field such as the account changed on purpose.', columns: [
      { id: 'old', name: 'Old code', type: 'id', required: true, also: ['from', 'old account', 'legacy code', 'old'] },
      { id: 'new', name: 'New code', type: 'id', required: true, also: ['to', 'new account', 'target code', 'new'] }] },
  ],
  settings: [
    { id: 'tolerance', name: 'Tolerance per amount', type: 'money', value: 0.01 },
    { id: 'mapped', name: 'Column the code mapping applies to', type: 'text', value: 'Account' },
    { id: 'renamed', name: 'Columns that were renamed', type: 'lines', value: '', help: 'One per line, old name = new name. For example: Cust Name = Customer name' },
    { id: 'ignore', name: 'Columns to ignore', type: 'text', value: 'Loaded at, Batch, Last modified', help: 'Separate with commas.' },
  ],
  rules: {
    missing: { name: 'Missing from the new system', how: 'Every old record must be in the new system.', next: 'Ask whether it was left out on purpose and who approved that.' },
    extra: { name: 'Only in the new system', how: 'Every new record must come from the old system.', next: 'Ask where it came from. Transactions after cut-over should be in a separate file.' },
    repeat: { name: 'Loaded more than once', how: 'Record numbers that repeat in the new system but not in the old one.', next: 'Get the extra copies reversed and check that nothing was paid twice.' },
    amount: { name: 'Amount changed', how: 'Every column of numbers is compared.', next: 'Look for a rounding, currency or GST setting in the load file.' },
    sign: { name: 'Sign reversed', how: 'Amounts that are the same size with the opposite sign.', next: 'Check whether the old system stores credits as positives.' },
    dates: { name: 'Date changed', how: 'Dates are compared after working out each file’s day and month order.', next: 'Check ageing, depreciation and leave, which all depend on dates.' },
    zeros: { name: 'Leading zeros lost', how: 'Codes such as 00412 that became 412.', next: 'Spreadsheets drop leading zeros. Check that the codes still link to the right record.' },
    cut: { name: 'Text cut short', how: 'New text that matches only the start of the old text.', next: 'Ask for the field lengths, and whether anything important was lost.' },
    code: { name: 'Code doesn’t follow the mapping', how: 'Each old code is converted with the mapping and compared.', next: 'Check the effect on report lines.' },
    other: { name: 'Other field changed', how: 'Any other difference, ignoring capitals and spacing.', next: 'Ask whether data was cleaned before loading and who approved it.' },
  },
  limits: ['It compares the two extracts. It can’t tell whether the old data was right.', 'It doesn’t test how the new system calculates, for example depreciation or leave.', 'Extracts taken at different times will differ for good reasons.'],
  checklist: ['The entity reconciled record counts and totals at cut-over, and someone senior signed it.', 'The code mapping was approved before the load.', 'Data that wasn’t migrated is still available for the retention period.', 'Access rights in the new system were reviewed.', 'The first month in the new system was compared with the old one or tested in parallel.'],

  run({ data, set, has, header }, out) {
    const bare = (h) => AT.norm(h), hOld = header('old').map(String), hNew = header('new').map(String), ignore = new Set(AT.list(set.ignore).map(bare)), rename = new Map(AT.lines(set.renamed).map((l) => l.split('=').map((x) => bare(x))).filter((x) => x.length === 2));
    const keyOld = this_map(data.old, 'old'), codes = has('codes') ? new Map(data.codes.map((c) => [c.old, c.new])) : null;
    const cols = [], unpaired = [];
    hOld.forEach((h, i) => {
      if (!h.trim() || i === keyOld || ignore.has(bare(h))) return;
      const want = rename.get(bare(h)) ?? bare(h), j = hNew.findIndex((x) => bare(x) === want);
      if (j < 0) { unpaired.push(h); return; }
      const a = data.old.map((r) => r._raw[i]), b = data.new.map((r) => r._raw[j]), filled = a.filter((v) => String(v ?? '').trim() !== '');
      const dateLike = filled.length && filled.filter((v) => { const s = String(v).trim(); return /[-/ ]/.test(s) && AT.parseDate(s, AT.dateOrder(a).order); }).length >= filled.length * 0.8;
      const moneyLike = !dateLike && filled.length && filled.every((v) => Number.isFinite(AT.parseNumber(v))) && (filled.some((v) => /[.,$()-]/.test(String(v))) || filled.some((v) => typeof v === 'number' && !Number.isInteger(v)) || /amount|balance|value|cost|price|qty|quantity|total|hours|rate/i.test(h));
      cols.push({ i, j, name: h, kind: codes && bare(h) === bare(set.mapped) ? 'code' : dateLike ? 'date' : moneyLike ? 'number' : 'text', orderA: AT.dateOrder(a).order, orderB: AT.dateOrder(b).order });
    });
    function this_map(rows, id) { const k = rows[0]?.key; return header(id).findIndex((h, c) => rows.slice(0, 50).every((r) => AT.key(r._raw[c]) === r.key) && k !== undefined); }

    const at = (r, input) => ({ at: [input, r._line] }), text = (v) => String(v ?? '').trim(), loose = (k) => k.replace(/^0+(?=\w)/, '');
    const oldBy = AT.group(data.old, (r) => r.key), newBy = AT.group(data.new, (r) => r.key), looseNew = new Map([...newBy.keys()].map((k) => [loose(k), k])), used = new Set(), tally = new Map();
    const note = (column, rule, amount) => { const k = `${column}|${rule}`, t = tally.get(k) ?? { column, rule, count: 0, amount: 0 }; t.count++; t.amount += Math.abs(amount ?? 0); tally.set(k, t); };
    const compared = { number: 0, date: 0, text: 0, code: 0 };
    let soft = 0, fields = 0;
    out.ran('missing', oldBy.size); out.ran('repeat', newBy.size); out.ran('extra', newBy.size);
    const kinds = new Set(cols.map((c) => c.kind));
    for (const [key, olds] of oldBy) {
      let k = key, news = newBy.get(key);
      if (!news && looseNew.has(loose(key)) && !oldBy.has(looseNew.get(loose(key)))) { k = looseNew.get(loose(key)); news = newBy.get(k); out.flag('zeros', key, `The record number became ${k}.`, null, at(news[0], 'new')); note('Record number', 'zeros'); }
      if (!news) { out.flag('missing', key, `In the old system${olds[0].amount != null ? ` with ${AT.fmt.money(olds[0].amount, 2)}` : ''}, not in the new one.`, olds[0].amount, at(olds[0], 'old')); note('Whole record', 'missing', olds[0].amount); continue; }
      used.add(k);
      if (news.length > olds.length) { out.flag('repeat', key, `Loaded ${news.length} times. The old system has ${olds.length === 1 ? 'one' : olds.length}.`, AT.sum(news.slice(olds.length), (r) => r.amount), at(news[1], 'new')); note('Whole record', 'repeat', news[1].amount); }
      const a = olds[0], b = news[0];
      for (const c of cols) {
        const x = a._raw[c.i], y = b._raw[c.j], tx = text(x), ty = text(y);
        fields++; compared[c.kind]++;
        if (tx === ty) continue;
        const flag = (rule, detail, amount = null) => { out.flag(rule, `${key} · ${c.name}`, detail, amount, at(b, 'new')); note(c.name, rule, amount); };
        const nx = AT.parseNumber(x), ny = AT.parseNumber(y);
        if (c.kind === 'code') { const want = codes.get(AT.key(x)); if (want === undefined) flag('code', `Old code ${tx} isn’t in the mapping. The new system has ${ty || 'nothing'}.`); else if (want !== AT.key(y)) flag('code', `Old code ${tx} should be ${want}. The new system has ${ty || 'nothing'}.`, a.amount); continue; }
        if (c.kind === 'date') {
          const dx = AT.parseDate(x, c.orderA), dy = AT.parseDate(y, c.orderB);
          if (dx && dy && dx === dy) continue;
          const swapped = dx && dy && dx.slice(0, 4) === dy.slice(0, 4) && dx.slice(5, 7) === dy.slice(8, 10) && dx.slice(8, 10) === dy.slice(5, 7);
          flag('dates', dy ? `Was ${AT.fmt.date(dx || null)}, now ${AT.fmt.date(dy)}.${swapped ? ' The day and month were swapped.' : ''}` : `Was ${AT.fmt.date(dx || null)}, now ${ty ? AT.quote(ty) : 'blank'}.`);
          continue;
        }
        if (c.kind === 'text' && /^0\d+$/.test(tx) && ty === tx.replace(/^0+/, '')) { flag('zeros', `Was ${tx}, now ${ty}.`); continue; }
        if (Number.isFinite(nx) && Number.isFinite(ny)) {
          if (AT.near(nx, ny, set.tolerance - 0.005)) continue;
          if (c.kind === 'number' && nx !== 0 && AT.near(nx, -ny, 0)) { flag('sign', `Was ${AT.fmt.number(nx)}, now ${AT.fmt.number(ny)}.`, ny - nx); continue; }
          if (c.kind === 'number') { const why = AT.explainDifference(ny, nx); flag('amount', `Was ${AT.fmt.number(nx)}, now ${AT.fmt.number(ny)}.${why ? ` ${why}` : ''}`, ny - nx); continue; }
        }
        if (AT.norm(tx) === AT.norm(ty)) { soft++; continue; }
        if (ty.length >= 5 && tx.length > ty.length && tx.toLowerCase().startsWith(ty.toLowerCase())) { flag('cut', `${AT.quote(tx)} became ${AT.quote(ty)}, ${AT.plural(ty.length, 'character')} long.`); continue; }
        flag('other', `Was ${tx ? AT.quote(tx) : 'blank'}, now ${ty ? AT.quote(ty) : 'blank'}.`);
      }
    }
    for (const [k, news] of newBy) if (!used.has(k)) { out.flag('extra', k, `In the new system${news[0].amount != null ? ` with ${AT.fmt.money(news[0].amount, 2)}` : ''}, not in the old one.`, news[0].amount, at(news[0], 'new')); note('Whole record', 'extra', news[0].amount); }
    if (kinds.has('number')) { out.ran('amount', compared.number); out.ran('sign', compared.number); } else for (const r of ['amount', 'sign']) out.skip(r, 'No column of amounts is in both files');
    if (kinds.has('date')) out.ran('dates', compared.date); else out.skip('dates', 'No date column is in both files');
    if (kinds.has('text')) out.ran('cut', compared.text); else out.skip('cut', 'No text column is in both files');
    if (kinds.has('text') || kinds.has('number')) out.ran('other', compared.text + compared.number); else out.skip('other', 'No other column is in both files');
    out.ran('zeros', used.size + compared.text);
    if (kinds.has('code')) out.ran('code', compared.code); else out.skip('code', has('codes') ? `No column called “${set.mapped}” is in both files` : 'Needs a code mapping');
    if (unpaired.length) out.note(`These columns are only in the old extract, so they weren’t compared: ${unpaired.join(', ')}.`);
    if (soft) out.note(`${AT.plural(soft, 'field')} differed only in capitals, spacing or punctuation. They aren’t listed.`);

    out.metric('Records in the old system', oldBy.size); out.metric('Records in the new system', newBy.size); out.metric('Fields compared', fields);
    const names = AT.getTool('migration').rules;
    out.table('totals', 'Control totals', [{ id: 'name', name: 'Total' }, { id: 'old', name: 'Old system', type: 'number' }, { id: 'new', name: 'New system', type: 'number' }, { id: 'diff', name: 'Difference', type: 'number' }], [
      { name: 'Lines in the file', old: data.old.length, new: data.new.length, diff: data.new.length - data.old.length },
      ...cols.filter((c) => c.kind === 'number').map((c) => { const a = AT.sum(data.old, (r) => AT.parseNumber(r._raw[c.i])), b = AT.sum(data.new, (r) => AT.parseNumber(r._raw[c.j])); return { name: `${c.name}, total`, old: a, new: b, diff: AT.round(b - a) }; })]);
    out.table('causes', 'Differences by column and cause', [{ id: 'column', name: 'Column' }, { id: 'rule', name: 'What went wrong' }, { id: 'count', name: 'Records', type: 'count' }, { id: 'amount', name: 'Amount affected ($)', type: 'money' }], [...tally.values()].map((t) => ({ ...t, rule: names[t.rule].name, amount: t.amount || null })).sort((a, b) => b.count - a.count), { empty: 'No differences.' });
  },

  sample() {
    const r = new AT.Random(9009), old = [], neu = [], customers = ['Sample Community Sports Association Incorporated', 'Example Cafe Pty Ltd', 'Demo Building Group Pty Ltd', 'Trial Market Traders Cooperative Limited', 'Specimen Property Holdings Pty Ltd', 'Test Early Learning Centre', 'Mock Events and Staging Services Pty Ltd', 'Placeholder Transport Pty Ltd'];
    const codes = [['4110', '61100'], ['4120', '61200'], ['4130', '61300'], ['4210', '62100']], map = new Map(codes), au = (d) => `${+d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
    for (let i = 1; i <= 160; i++) {
      const c = r.int(8), date = AT.addDays('2025-09-01', r.between(0, 115)), row = [`AR${10000 + i}`, String(410 + c).padStart(5, '0'), customers[c], date, AT.addDays(date, 30), AT.round(r.between(9000, 980000) / 100), codes[r.int(4)][0], r.int(5) ? 'Open' : 'Part paid'];
      if (i % 40 === 0) row[5] = -row[5];
      old.push([row[0], row[1], row[2], au(row[3]), au(row[4]), row[5], row[6], row[7]]);
      if (i === 27 || i === 118) continue;                                                                  // never loaded
      neu.push([row[0], row[1], row[2], row[3], row[4], row[5], Number(map.get(row[6])), row[7]]);
    }
    const n = (i) => neu.find((x) => x[0] === `AR${10000 + i}`), o = (i) => old.find((x) => x[0] === `AR${10000 + i}`);
    for (const [i, d] of [[45, '2025-11-04'], [46, '2025-10-07']]) { o(i)[3] = au(d); n(i)[3] = `${d.slice(0, 5)}${d.slice(8, 10)}-${d.slice(5, 7)}`; }
    n(12)[5] = AT.round(n(12)[5] + 1240); n(80)[5] = -n(80)[5];
    for (const i of [61, 62, 63]) n(i)[1] = String(Number(n(i)[1]));
    for (const i of [90, 91]) { o(i)[2] = customers[0]; n(i)[2] = customers[0].slice(0, 30); }
    n(133)[6] = n(133)[6] === 61100 ? 61200 : 61100; o(150)[7] = 'Open'; n(150)[7] = 'Written off';
    neu.push([...n(72)], ['AR10999', '00412', customers[2], '2025-12-20', '2026-01-19', 2310.5, 61300, 'Open']);
    neu.sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    return {
      inputs: {
        old: { name: 'old-system-debtors-31-Dec-2025.csv (made up)', ledger: AT.sum(old, (x) => x[5]), ledgerSource: 'Old system debtors control account', rows: [['Record number', 'Customer code', 'Customer name', 'Invoice date', 'Due date', 'Amount', 'Account', 'Status'], ...old] },
        new: { name: 'new-system-debtors-1-Jan-2026.csv (made up)', ledger: AT.sum(old, (x) => x[5]), ledgerSource: 'New system debtors control account', rows: [['Record number', 'Customer code', 'Customer name', 'Invoice date', 'Due date', 'Amount', 'Account', 'Status'], ...neu] },
        codes: { name: 'account-mapping.csv (made up)', rows: [['Old code', 'New code'], ...codes] },
      },
      planted: { missing: ['AR10027', 'AR10118'], extra: ['AR10999'], repeat: ['AR10072'], amount: ['AR10012'], sign: ['AR10080'], dates: ['AR10045', 'AR10046'], zeros: ['AR10061', 'AR10062', 'AR10063'], cut: ['AR10090', 'AR10091'], code: ['AR10133'], other: ['AR10150'] },
    };
  },
});
