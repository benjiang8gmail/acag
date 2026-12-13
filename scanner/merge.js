// Combines the eight jurisdiction scans into one schema: one record per speaker per debate.
const fs = require('fs');
const path = require('path');
const { ROOT, RAW, WINDOW, clean, excerpt, countMentions } = require('./common');

const load = (name) => JSON.parse(fs.readFileSync(path.join(RAW, name), 'utf8'));

const { dropRepeats, displayName, fromBrowser, askerOf } = require('./rows');

const sources = [
  ...load('nsw.json'),
  ...load('vic.json'),
  ...load('qld.json'),
  ...fromBrowser(load('wa.json'), 'WA', 'https://www.parliament.wa.gov.au'),
  ...fromBrowser(load('sa.json'), 'SA', 'https://hansardsearch.parliament.sa.gov.au'),
  ...load('tas.json'),
  ...load('act.json'),
  ...load('nt.json'),
];

// Tasmania holds some sittings under several file names; count each sitting once.
const tasBest = new Map();
const tasScore = (n) => (/draft/i.test(n) ? 0 : 4) + (/^(HA|LC)\b/i.test(n) ? 2 : 0);
for (const r of sources) {
  if (r.jur !== 'TAS' || !r.docName) continue;
  const key = `${r.date}|${r.chamber}`;
  if (!tasBest.has(key) || tasScore(r.docName) > tasScore(tasBest.get(key))) tasBest.set(key, r.docName);
}

const merged = new Map();
for (const r of sources) {
  if (r.date < WINDOW.from || r.date > WINDOW.to) continue;
  if (r.jur === 'TAS' && r.docName && tasBest.get(`${r.date}|${r.chamber}`) !== r.docName) continue;
  r.speaker = askerOf(r);
  const speaker = displayName(r.speaker);
  const key = [r.jur, r.date, r.chamber, r.title, speaker || r.url].join('|');
  if (!merged.has(key)) merged.set(key, { ...r, speaker, parts: [r.passage] });
  else {
    const m = merged.get(key);
    m.mentions += r.mentions;
    if (r.ag != null) m.ag = (m.ag || 0) + r.ag;
    if (!m.parts.includes(r.passage)) m.parts.push(r.passage);
    if (!m.electorate && r.electorate) m.electorate = r.electorate;
    if (!m.party && r.party) m.party = r.party;
  }
}

// A mention in a heading only counts when nothing under that heading mentions the Auditor-General.
// So a short speakerless record is dropped when the same debate has a speaker's record.
const debateHasSpeaker = new Set();
const debateOf = (r) => [r.jur, r.date, r.chamber, r.title].join('|');
for (const r of merged.values()) if (r.speaker) debateHasSpeaker.add(debateOf(r));
const dropped = [];
for (const [k, r] of merged) {
  if (!r.speaker && r.parts.join(' ').length < 220 && debateHasSpeaker.has(debateOf(r))) {
    dropped.push({ jur: r.jur, date: r.date, title: r.title, mentions: r.mentions, text: r.parts.join(' ') });
    merged.delete(k);
  }
}
fs.writeFileSync(path.join(RAW, 'dropped_headings.json'), JSON.stringify(dropped, null, 1));

const order = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'];
const counters = {};
const rows = [...merged.values()]
  .sort((a, b) => order.indexOf(a.jur) - order.indexOf(b.jur) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || a.title.localeCompare(b.title))
  .map((r) => {
    counters[r.jur] = (counters[r.jur] || 0) + 1;
    const { parts, passage, docId, anchor, docName, page, printed, ...rest } = r;
    return {
      id: `${r.jur}-${String(counters[r.jur]).padStart(4, '0')}`,
      ...rest,
      title: clean(r.title).replace(/\bAuditor(s?)General/g, 'Auditor$1-General'),
      proceeding: r.proceeding ? clean(r.proceeding) : null,
      // PDF text extraction drops non-breaking hyphens: "AuditorGeneral" is "Auditor-General" in the printed Hansard.
      passage: dropRepeats(clean(parts.join(' ')).replace(/\bAuditor(s?)General/g, 'Auditor$1-General')).slice(0, 2600),
      page: page || null,
      printed: printed || null,
    };
  });

fs.writeFileSync(path.join(ROOT, 'data', 'mentions.json'), JSON.stringify(rows, null, 1));

const dir = path.join(ROOT, 'data', 'to_summarise');
fs.mkdirSync(dir, { recursive: true });
fs.mkdirSync(path.join(ROOT, 'data', 'summaries'), { recursive: true });
for (const j of order) {
  const items = rows
    .filter((r) => r.jur === j)
    .map((r) => ({ id: r.id, date: r.date, chamber: r.chamber, debate: r.title, proceeding: r.proceeding, speaker: r.speaker, mentions: r.mentions, passage: r.passage.slice(0, 1900) }));
  fs.writeFileSync(path.join(dir, `${j}.json`), JSON.stringify(items, null, 1));
  // Debates with three or more speakers also get a one-line gist.
  const groups = new Map();
  for (const it of items) {
    const k = `${it.date}|${it.chamber}|${it.debate}`;
    if (!groups.has(k)) groups.set(k, { date: it.date, chamber: it.chamber, debate: it.debate, ids: [] });
    groups.get(k).ids.push(it.id);
  }
  fs.writeFileSync(path.join(dir, `${j}.debates.json`), JSON.stringify([...groups.values()].filter((g) => g.ids.length >= 3), null, 1));
}

const stat = order.map((j) => {
  const rs = rows.filter((r) => r.jur === j);
  return {
    jur: j,
    contributions: rs.length,
    mentions: rs.reduce((n, r) => n + r.mentions, 0),
    debates: new Set(rs.map((r) => `${r.date}|${r.chamber}|${r.title}`)).size,
    days: new Set(rs.map((r) => r.date)).size,
    noSpeaker: rs.filter((r) => !r.speaker).length,
    passageChars: rs.reduce((n, r) => n + r.passage.length, 0),
  };
});
console.table(stat);
console.log('total', rows.length, 'contributions;', rows.reduce((n, r) => n + r.mentions, 0), 'mentions');
