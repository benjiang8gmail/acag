// Adds the records from a partial scan to data/mentions.json without touching the records already there:
// a new month for parliaments already covered, or a parliament scanned for the first time.
//   node add_records.js <raw folder> <version> <first new date>
//   node add_records.js ../data/raw/2026-11 3.0 2026-11-01
// A parliament with no records yet (the Commonwealth, in version 3.0) is added for the whole window. For the others,
// only records dated on or after <first new date> are added, because earlier dates were already scanned. New
// records are numbered after their parliament's highest id and carry added: <version>, so summaries and labels
// written for existing records still match.
const fs = require('fs');
const path = require('path');
const { ROOT, WINDOW, clean } = require('./common');
const { dropRepeats, displayName, fromBrowser, askerOf } = require('./rows');

const [rawArg, VERSION, FROM] = process.argv.slice(2);
if (!rawArg || !VERSION || !/^\d{4}-\d{2}-\d{2}$/.test(FROM || '')) { console.error('Usage: node add_records.js <raw folder> <version> <first new date>'); process.exit(1); }
const RAWDIR = path.resolve(rawArg);
const has = (name) => fs.existsSync(path.join(RAWDIR, name));
const load = (name) => (has(name) ? JSON.parse(fs.readFileSync(path.join(RAWDIR, name), 'utf8')) : []);
const mentionsFile = path.join(ROOT, 'data', 'mentions.json');
const existing = JSON.parse(fs.readFileSync(mentionsFile, 'utf8'));
if (existing.some((r) => r.added === VERSION)) { console.error(`mentions.json already has records added in version ${VERSION}; nothing done`); process.exit(1); }
const covered = new Set(existing.map((r) => r.jur));

const sources = [
  ...load('nsw.json'),
  ...load('vic.json'),
  ...load('qld.json'),
  ...fromBrowser(load('wa.json'), 'WA', 'https://www.parliament.wa.gov.au'),
  ...fromBrowser(load('sa.json'), 'SA', 'https://hansardsearch.parliament.sa.gov.au'),
  ...load('tas.json'),
  ...load('act.json'),
  ...load('nt.json'),
  ...load('cth.json'),
  // Commonwealth committee Hansard (scan_cth_committees.js), added in version 3.1 for the whole window:
  //   node add_records.js ../data/raw/2026-12 3.1 2025-11-01
  ...load('cthc.json'),
];

// The same steps as merge.js: one sitting per Tasmanian file name, then one record per speaker per debate.
const tasBest = new Map();
const tasScore = (n) => (/draft/i.test(n) ? 0 : 4) + (/^(HA|LC)\b/i.test(n) ? 2 : 0);
for (const r of sources) {
  if (r.jur !== 'TAS' || !r.docName) continue;
  const key = `${r.date}|${r.chamber}`;
  if (!tasBest.has(key) || tasScore(r.docName) > tasScore(tasBest.get(key))) tasBest.set(key, r.docName);
}
const merged = new Map();
const earlier = {};
for (const r of sources) {
  if (r.date < WINDOW.from || r.date > WINDOW.to) continue;
  if (covered.has(r.jur) && r.date < FROM) { (earlier[r.jur] ||= { records: 0, mentions: 0 }).records++; earlier[r.jur].mentions += r.mentions; continue; }
  if (r.jur === 'TAS' && r.docName && tasBest.get(`${r.date}|${r.chamber}`) !== r.docName) continue;
  r.speaker = askerOf(r);
  // Commonwealth names are already written out in full, including the office a presiding officer speaks from.
  const speaker = r.jur === 'CTH' ? r.speaker : displayName(r.speaker);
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
const debateOf = (r) => [r.jur, r.date, r.chamber, r.title].join('|');
const debateHasSpeaker = new Set();
for (const r of merged.values()) if (r.speaker) debateHasSpeaker.add(debateOf(r));
const dropped = [];
for (const [k, r] of merged) {
  if (!r.speaker && r.parts.join(' ').length < 220 && debateHasSpeaker.has(debateOf(r))) {
    dropped.push({ jur: r.jur, date: r.date, title: r.title, mentions: r.mentions, text: r.parts.join(' ') });
    merged.delete(k);
  }
}
fs.writeFileSync(path.join(RAWDIR, 'dropped_headings.json'), JSON.stringify(dropped, null, 1));

// Never add a record that is already there.
const have = new Set(existing.map((r) => [r.jur, r.date, r.chamber, r.title, r.speaker || r.url].join('|')));
const ORDER = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT', 'CTH'];
const next = {};
for (const r of existing) next[r.jur] = Math.max(next[r.jur] || 0, Number(r.id.split('-')[1]) || 0);
const report = {};
const fresh = [...merged.values()]
  .filter((r) => !have.has([r.jur, r.date, r.chamber, r.title, r.speaker || r.url].join('|')))
  .sort((a, b) => ORDER.indexOf(a.jur) - ORDER.indexOf(b.jur) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || a.title.localeCompare(b.title))
  .map((r) => {
    next[r.jur] = (next[r.jur] || 0) + 1;
    const { parts, passage, docId, anchor, docName, page, printed, ...rest } = r;
    const g = (report[r.jur] ||= { records: 0, mentions: 0, days: new Set(), noSpeaker: 0 });
    g.records++;
    g.mentions += r.mentions;
    g.days.add(r.date);
    if (!r.speaker) g.noSpeaker++;
    return {
      id: `${r.jur}-${String(next[r.jur]).padStart(4, '0')}`,
      ...rest,
      title: clean(r.title).replace(/\bAuditor(s?)General/g, 'Auditor$1-General'),
      proceeding: r.proceeding ? clean(r.proceeding) : null,
      passage: dropRepeats(clean(parts.join(' ')).replace(/\bAuditor(s?)General/g, 'Auditor$1-General')).slice(0, 2600),
      page: page || null,
      printed: printed || null,
      added: VERSION,
    };
  });

const rows = [...existing, ...fresh].sort((a, b) => ORDER.indexOf(a.jur) - ORDER.indexOf(b.jur) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
fs.writeFileSync(mentionsFile, JSON.stringify(rows, null, 1));

// The summarising inputs merge.js writes, for every parliament.
const dir = path.join(ROOT, 'data', 'to_summarise');
for (const j of ORDER) {
  const items = rows.filter((r) => r.jur === j).map((r) => ({ id: r.id, date: r.date, chamber: r.chamber, debate: r.title, proceeding: r.proceeding, speaker: r.speaker, mentions: r.mentions, passage: r.passage.slice(0, 1900) }));
  if (!items.length) continue;
  fs.writeFileSync(path.join(dir, `${j}.json`), JSON.stringify(items, null, 1));
  const groups = new Map();
  for (const it of items) {
    const k = `${it.date}|${it.chamber}|${it.debate}`;
    if (!groups.has(k)) groups.set(k, { date: it.date, chamber: it.chamber, debate: it.debate, ids: [] });
    groups.get(k).ids.push(it.id);
  }
  fs.writeFileSync(path.join(dir, `${j}.debates.json`), JSON.stringify([...groups.values()].filter((g) => g.ids.length >= 3), null, 1));
}

console.table(Object.fromEntries(ORDER.filter((j) => report[j]).map((j) => [j, { newRecords: report[j].records, mentions: report[j].mentions, days: report[j].days.size, noSpeaker: report[j].noSpeaker, from: [...report[j].days].sort()[0], to: [...report[j].days].sort().pop() }])));
if (Object.keys(earlier).length) console.log('left out, dated before', FROM, '(already scanned):', JSON.stringify(earlier));
console.log(`${dropped.length} heading-only records dropped; ${fresh.length} records added as version ${VERSION}; ${rows.length} contributions and ${rows.reduce((n, r) => n + r.mentions, 0)} mentions in all`);
