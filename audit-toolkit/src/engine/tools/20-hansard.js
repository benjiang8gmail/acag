// Tool 20. Hansard watch, for events after the balance date.

AT.tool({
  id: 'hansard', rank: 20, name: 'Hansard watch', short: 'Hansard',
  purpose: 'Searches parliamentary speeches for your agency between the balance date and sign-off, and sorts them by the topics you choose.',
  evidence: { text: 'ASA 560 says public sector auditors may read the official records of parliament when they look for events after year end.', source: 'AUASB, ASA 560 Subsequent Events', url: 'https://standards.auasb.gov.au/asa-560-nov-2021' },
  area: 'Disclosure',
  standards: ['ASA 560', 'ASA 315', 'ASA 570', 'AASB 110', 'AASB 137'],
  objective: 'Identify matters raised in parliament that could change the financial report or its disclosures.',
  inputs: [
    { id: 'speeches', name: 'Hansard speeches', required: true, help: 'A JSON or CSV file with one speech per line. It can read data/mentions.json from the Hansard project, but that file only holds speeches that mention an audit office.', columns: [
      { id: 'date', name: 'Date', type: 'date', required: true, also: ['sitting date', 'day'] },
      { id: 'text', name: 'Text', type: 'text', required: true, also: ['passage', 'speech', 'content', 'summary', 'extract'] },
      { id: 'title', name: 'Debate', type: 'text', also: ['title', 'debate title', 'subject', 'heading'] },
      { id: 'speaker', name: 'Speaker', type: 'text', also: ['member', 'name'] },
      { id: 'house', name: 'House', type: 'text', also: ['chamber'] },
      { id: 'state', name: 'Parliament', type: 'text', also: ['jurisdiction', 'jur'] },
      { id: 'link', name: 'Link', type: 'text', also: ['url', 'hansard link'] },
      { id: 'id', name: 'Reference', type: 'id', also: ['id', 'ref'] }] },
  ],
  settings: [
    { id: 'names', name: 'Names to look for', type: 'lines', value: (e) => [e.agency, ...AT.list(e.aliases)].filter(Boolean).join('\n'), help: 'One per line. Add short names, old names and major projects. Whole words only.' },
    { id: 'balance', name: 'Balance date', type: 'date', value: (e) => e.balance },
    { id: 'signoff', name: 'Date of the audit report', type: 'date', value: (e) => AT.addMonths(e.balance, 3), help: 'It starts at three months after the balance date.' },
    { id: 'topics', name: 'Topics to check', type: 'lines', value: 'Claims and penalties: court, litigation, class action, compensation, fine, penalty, claim, settlement\nFunding and viability: administrator, administrators, insolvent, bailout, funding shortfall, deficit, funding cut\nAssets: closure, closed, demolish, demolished, contamination, contaminated, asbestos, collapse, flood, fire, sale\nIntegrity: fraud, corruption, misconduct, IBAC, Ombudsman, investigation\nRestructure: abolish, abolished, merge, merger, amalgamation, transferred', help: 'One topic per line: a name, a colon, then words separated by commas.' },
  ],
  rules: {
    after: { name: 'Named after year end, with a topic to check', how: 'Speeches that name the agency and use one of your topic words, from the day after the balance date to the audit report date.', next: 'Read the full speech. Decide whether it changes an amount, needs a disclosure or neither.' },
    other: { name: 'Named after year end, no listed topic', how: 'Other speeches in the same period that name the agency.', next: 'Skim them, and add words to your topics if you find something new.' },
    during: { name: 'Named during the year, with a topic to check', how: 'The same search over the financial year.', next: 'Check that the matter is already in the report, for example as a provision.' },
    cover: { name: 'File doesn’t cover the whole period', how: 'The latest speech in the file is compared with the audit report date.', next: 'Get a newer file, or check with parliament that no sittings were missed.' },
  },
  limits: ['It searches for words. It can’t tell what a speaker meant, or whether they were right.', 'It finds nothing if the agency is described without being named, so add short names and project names.', 'The most recent Hansard may be a proof that changes later.'],
  checklist: ['Questions on notice and committee hearings were searched as well.', 'Management was asked about events after year end.', 'The search was repeated just before the audit report was signed.'],

  run({ data, set, has }, out) {
    const names = AT.lines(set.names), list = data.speeches.filter((s) => s.date), topics = AT.lines(set.topics).map((l) => { const i = l.indexOf(':'); return i < 0 ? { name: l, words: [l] } : { name: l.slice(0, i).trim(), words: AT.list(l.slice(i + 1)) }; });
    if (!names.length) return { error: 'Add at least one name to look for in the settings.' };
    const from = AT.yearStart(set.balance), start = AT.addDays(set.balance, 1), end = set.signoff, dates = list.map((s) => s.date).sort(), first = dates[0], last = dates[dates.length - 1], hits = [], tally = topics.map((t) => ({ label: t.name, value: 0 }));
    // A speech with no date could be from after year end, so it is searched as if it was.
    const undated = data.speeches.length - list.length, later = list.filter((s) => s.date >= start && s.date <= end).length + undated;
    if (undated) out.note(`${AT.plural(undated, 'speech', 'speeches')} ${undated === 1 ? 'has' : 'have'} no date the app can read. ${undated === 1 ? 'It was' : 'They were'} searched as if made after the balance date.`);
    out.ran('after', later); out.ran('other', later); out.ran('during', list.filter((s) => s.date >= from && s.date < start).length); out.ran('cover', list.length);
    if (last && end && last < end) out.flag('cover', 'End of the file', `The latest speech is from ${AT.fmt.date(last)}. The audit report date is ${AT.fmt.date(end)}, ${AT.plural(AT.daysBetween(last, end), 'day')} later.`, null);
    if (first && first > start) out.flag('cover', 'Start of the file', `The earliest speech is from ${AT.fmt.date(first)}. The period starts on ${AT.fmt.date(start)}.`, null);
    for (const s of data.speeches) {
      if (s.date && (s.date < from || s.date > end)) continue;
      const whole = `${s.title ?? ''} ${s.text}`, found = AT.findPhrases(whole, names);
      if (!found.length) continue;
      const inText = AT.findPhrases(s.text, names), on = topics.map((t, i) => ({ t, i, found: AT.findPhrases(whole, t.words) })).filter((x) => x.found.length), marks = [...new Set([...names, ...on.flatMap((x) => x.found.map((f) => f.phrase))])], late = !s.date || s.date >= start;
      on.forEach((x) => { if (late) tally[x.i].value++; });
      const near = inText[0]?.index ?? 0, clip = s.text.slice(Math.max(0, near - 90), near + 200), ref = [s.date ? AT.fmt.date(s.date) : 'No date', s.speaker || s.title || s.id].filter(Boolean).join(' · ');
      hits.push({ date: s.date, house: s.house, title: s.title, speaker: s.speaker, topics: on.map((x) => x.t.name).join(', ') || 'None', link: s.link });
      const more = { at: ['speeches', s._line], passage: s.text, marks, link: /^https?:\/\//i.test(s.link ?? '') ? s.link : undefined, kind: 'event' };
      if (late || on.length) out.flag(late ? (on.length ? 'after' : 'other') : 'during', ref, `${s.title ? `${AT.quote(s.title, 90)}. ` : ''}${on.length ? `Topics: ${on.map((x) => AT.midSentence(x.t.name)).join(', ')}. ` : ''}${AT.quote(clip, 260)}`, null, more);
    }
    out.metric('Speeches searched', data.speeches.length, 'count', first ? `${AT.fmt.date(first)} to ${AT.fmt.date(last)}` : ''); out.metric('Name the agency', hits.length); out.metric('After the balance date', hits.filter((h) => !h.date || h.date >= start).length);
    out.chart('topics', 'Speeches after the balance date, by topic', tally, { kind: 'count', ordered: true });
    out.table('hits', 'Every speech that names the agency', [{ id: 'date', name: 'Date', type: 'date' }, ...(has('speeches', 'house') ? [{ id: 'house', name: 'House' }] : []), { id: 'title', name: 'Debate' }, { id: 'speaker', name: 'Speaker' }, { id: 'topics', name: 'Topics' }], hits.sort((a, b) => (b.date ?? '9').localeCompare(a.date ?? '9')), { sheet: 'Speeches', empty: 'No speech in the file names the agency.' });
  },

  sample() {
    const filler = ['The member raised the state of regional roads and asked when resurfacing would begin.', 'The minister thanked volunteers for their work over winter.', 'The house debated the second reading of the bill and its effect on small business.', 'The member spoke about waiting lists for kinder places in growing suburbs.', 'A petition about bus services was tabled.', 'The minister answered a question about apprenticeships in the building trades.'], titles = ['Constituency questions', 'Members’ statements', 'Bills', 'Adjournment', 'Petitions', 'Questions without notice'], rows = [];
    const add = (date, house, title, speaker, text) => rows.push([`H${String(rows.length + 1).padStart(4, '0')}`, date, 'Sample state', house, title, speaker, text, `https://example.org/hansard/${rows.length + 1}`]);
    for (let i = 0; i < 90; i++) add(AT.addDays('2025-08-05', Math.floor(i * 405 / 90)), i % 2 ? 'Upper house' : 'Lower house', titles[i % 6], `Member ${String.fromCharCode(65 + i % 20)}`, filler[(i * 5) % 6]);
    add('2025-11-18', 'Lower house', 'Adjournment', 'Member Q', 'Residents told me that Example Shire Council closed the leisure centre pool after engineers found contamination under the slab. They want to know what the repair will cost.');
    add('2026-02-24', 'Upper house', 'Members’ statements', 'Member R', 'I congratulate Example Shire Council on its new library.');
    add('2026-07-28', 'Lower house', 'Questions without notice', 'Member S', 'The minister confirmed that a class action has been filed against Example Shire Council over flood damage in the 2025 storms. The claim is for about $9 million.');
    add('2026-08-12', 'Upper house', 'Local government', 'Member T', 'The state will not renew the operating grant that Example Shire relies on, which leaves a funding shortfall for next year.');
    add('2026-08-26', 'Lower house', 'Constituency questions', 'Member U', 'I ask the minister to visit Example Shire Council and see the new sports pavilion.');
    rows.sort((a, b) => a[1].localeCompare(b[1]));
    return {
      inputs: { speeches: { name: 'speeches-to-9-Sep-2026.csv (made up)', rows: [['Reference', 'Date', 'Parliament', 'House', 'Debate', 'Speaker', 'Text', 'Link'], ...rows] } },
      planted: { after: ['28 Jul 2026 · Member S', '12 Aug 2026 · Member T'], other: ['26 Aug 2026 · Member U'], during: ['18 Nov 2025 · Member Q'], cover: ['End of the file'] },
    };
  },
});
