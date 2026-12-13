// Brings a whole-window browser re-scan of WA or SA into data/mentions.json without renumbering anything.
//   node carry_office.js <raw folder> <version> SA [WA]
//   node carry_office.js ../data/raw/2026-11 3.0 SA WA
// WA and SA were first scanned for the phrase "Auditor-General" only. browser_wa_sa.js now also counts an audit
// office named in full ("Audit Office of South Australia") and records both counts. This script matches each
// re-scanned record to the record already here and:
//   - keeps the existing record, adding only the office mentions it didn't count and the sentences around them;
//   - sets `ag` (the count of the phrase "Auditor-General") on every matched record;
//   - adds contributions that name the office but never say "Auditor-General" as new records, numbered after the
//     parliament's highest id, with added: <version> and addedWhy: 'office name'.
// A re-scanned record that says "Auditor-General" but matches nothing is listed and left out, to be looked at by hand.
// Run it with --dry to see the report without writing.
const fs = require('fs');
const path = require('path');
const { ROOT, WINDOW, clean } = require('./common');
const { dropRepeats, displayName, fromBrowser, askerOf } = require('./rows');

const args = process.argv.slice(2);
const dry = args.includes('--dry');
const [rawArg, VERSION, ...jurs] = args.filter((a) => a !== '--dry');
if (!rawArg || !VERSION || !jurs.length || jurs.some((j) => !['WA', 'SA'].includes(j))) { console.error('Usage: node carry_office.js <raw folder> <version> SA [WA] [--dry]'); process.exit(1); }
const RAWDIR = path.resolve(rawArg);
const ORIGIN = { WA: 'https://www.parliament.wa.gov.au', SA: 'https://hansardsearch.parliament.sa.gov.au' };
const mentionsFile = path.join(ROOT, 'data', 'mentions.json');
const rows = JSON.parse(fs.readFileSync(mentionsFile, 'utf8'));
const OFFICE = /\b(?<!internal[\s ]+)audit[\s ]+office\b|\b(?:VAGO|QAO|ANAO)\b/gi;
const fixTitle = (t) => clean(t).replace(/\bAuditor(s?)General/g, 'Auditor$1-General');
const norm = (s) => clean(String(s || '')).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

// The sentences around each office mention that the kept extract doesn't already show (as carry_forward.js does).
function officeWindows(passage, kept) {
  const t = clean(passage);
  const have = norm(kept);
  const out = [];
  for (const m of t.matchAll(OFFICE)) {
    let a = Math.max(0, m.index - 220);
    let b = Math.min(t.length, m.index + m[0].length + 280);
    const ls = t.slice(a, m.index).search(/[.?!:]\s+[A-Z(‘"]/);
    if (ls >= 0 && a > 0) a += ls + 2;
    const rs = [...t.slice(m.index + m[0].length, b).matchAll(/[.?!]["’)]?(\s|$)/g)].pop();
    if (rs && b < t.length) b = m.index + m[0].length + rs.index + rs[0].trimEnd().length;
    const core = norm(t.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40));
    if (have.includes(core) || out.some((w) => norm(w).includes(core))) continue;
    out.push(t.slice(a, b).replace(/^…\s*|\s*…$/g, ''));
  }
  return out;
}

// Adds one window to an extract. If the extract ends where the window starts, the window continues it.
function appendWindow(passage, w) {
  const tail = passage.replace(/(\s*…)+\s*$/, '');
  for (let n = Math.min(w.length - 1, 500); n >= 40; n--) if (tail.endsWith(w.slice(0, n))) return `${tail}${w.slice(n)} …`;
  return `${tail} … ${w} …`;
}

const report = {};
const added = [];
for (const jur of jurs) {
  const raw = JSON.parse(fs.readFileSync(path.join(RAWDIR, `${jur.toLowerCase()}.json`), 'utf8'));
  if (!raw.length || raw[0].ag == null) { console.error(`${jur}: this scan has no "ag" counts; re-run browser_wa_sa.js`); process.exit(1); }
  // The same steps as add_records.js: one record per speaker per debate, then drop heading-only records.
  const merged = new Map();
  // fromBrowser trims each record to an extract; keep the full text too, for sentences the extract left out.
  const built = fromBrowser(raw, jur, ORIGIN[jur]).map((x, i) => ({ ...x, full: clean((raw[i].parts || []).join(' ')) }));
  for (const r of built) {
    if (r.date < WINDOW.from || r.date > WINDOW.to) continue;
    r.speaker = askerOf(r);
    const speaker = displayName(r.speaker);
    const key = [r.jur, r.date, r.chamber, r.title, speaker || r.url].join('|');
    if (!merged.has(key)) merged.set(key, { ...r, speaker, parts: [r.passage], fulls: [r.full] });
    else {
      const m = merged.get(key);
      m.mentions += r.mentions;
      m.ag += r.ag;
      if (!m.parts.includes(r.passage)) m.parts.push(r.passage);
      if (!m.fulls.includes(r.full)) m.fulls.push(r.full);
      if (!m.electorate && r.electorate) m.electorate = r.electorate;
    }
  }
  const debateOf = (r) => [r.jur, r.date, r.chamber, r.title].join('|');
  const spoken = new Set();
  for (const r of merged.values()) if (r.speaker) spoken.add(debateOf(r));
  for (const [k, r] of merged) if (!r.speaker && r.parts.join(' ').length < 220 && spoken.has(debateOf(r))) merged.delete(k);

  const mine = rows.filter((r) => r.jur === jur);
  const keyOf = (r) => [r.jur, r.date, r.chamber, r.title, r.speaker || r.url].join('|');
  const byKey = new Map(mine.map((r) => [keyOf(r), r]));
  const rep = (report[jur] = { existing: mine.length, rescanned: merged.size, matched: 0, officeMentionsAdded: 0, recordsExtended: [], newRecords: 0, newMentions: 0, unmatchedRescanned: [], unmatchedExisting: [] });
  const used = new Set();
  const pairs = [];
  const left = [];
  for (const c of merged.values()) {
    const p = byKey.get([c.jur, c.date, c.chamber, fixTitle(c.title), c.speaker || c.url].join('|'));
    if (p && !used.has(p.id)) { used.add(p.id); pairs.push([c, p]); } else left.push(c);
  }
  // A record whose speaker or title was corrected by hand no longer has the scan's key: pair it on day, house and count.
  const still = [];
  for (const c of left) {
    const p = c.ag ? mine.find((x) => !used.has(x.id) && x.date === c.date && x.chamber === c.chamber && (x.ag ?? x.mentions) === c.ag && (x.title === fixTitle(c.title) || (x.speaker || '') === (c.speaker || ''))) : null;
    if (p) { used.add(p.id); pairs.push([c, p]); } else still.push(c);
  }
  for (const [c, p] of pairs) {
    rep.matched++;
    const before = p.ag ?? p.mentions;
    const office = c.mentions - c.ag;
    // Only ever add office mentions: the count of the phrase itself stays as reviewed.
    if (p.added !== VERSION && office > 0 && p.mentions < before + office) {
      const add = before + office - p.mentions;
      const shown = (p.passage.match(OFFICE) || []).length;
      const extra = shown >= office ? [] : officeWindows(c.fulls.join(' '), p.passage).slice(0, office - shown);
      p.ag = before;
      p.mentions += add;
      for (const w of extra) p.passage = appendWindow(p.passage, w).replace(/\s+/g, ' ').trim();
      rep.officeMentionsAdded += add;
      rep.recordsExtended.push(`${p.id} +${add}`);
    } else if (p.added === VERSION) p.ag = c.ag;
    else p.ag = before;
  }
  let next = Math.max(0, ...mine.map((r) => Number(r.id.split('-')[1]) || 0));
  for (const c of still.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.title.localeCompare(b.title)))) {
    if (c.ag) { rep.unmatchedRescanned.push(`${c.date} ${c.chamber} | ${c.title} | ${c.speaker || '(no speaker)'} | ${c.mentions} (${c.ag} AG)`); continue; }
    const { parts, passage, fulls, full, ...rest } = c;
    const rec = {
      id: `${jur}-${String(++next).padStart(4, '0')}`,
      ...rest,
      title: fixTitle(c.title),
      proceeding: c.proceeding ? clean(c.proceeding) : null,
      passage: dropRepeats(clean(parts.join(' ')).replace(/\bAuditor(s?)General/g, 'Auditor$1-General')).slice(0, 2600),
      page: null,
      printed: null,
      added: VERSION,
      addedWhy: 'office name',
    };
    added.push(rec);
    rep.newRecords++;
    rep.newMentions += c.mentions;
  }
  rep.unmatchedExisting = mine.filter((r) => !used.has(r.id)).map((r) => `${r.id} ${r.date} ${r.chamber} | ${r.title} | ${r.speaker || '(no speaker)'} | ${r.mentions}`);
}

const ORDER = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT', 'CTH'];
const out = [...rows, ...added].sort((a, b) => ORDER.indexOf(a.jur) - ORDER.indexOf(b.jur) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
for (const [j, r] of Object.entries(report)) {
  console.log(`${j}: ${r.existing} existing, ${r.rescanned} re-scanned, ${r.matched} matched; +${r.officeMentionsAdded} office mentions on ${r.recordsExtended.length} records (${r.recordsExtended.join(', ') || 'none'}); ${r.newRecords} new records (${r.newMentions} mentions)`);
  if (r.unmatchedRescanned.length) console.log(`  re-scanned, not matched, left out:\n    ${r.unmatchedRescanned.join('\n    ')}`);
  if (r.unmatchedExisting.length) console.log(`  existing, not found in the re-scan (kept):\n    ${r.unmatchedExisting.join('\n    ')}`);
}
for (const r of added) console.log(`  new ${r.id} ${r.date} ${r.chamber} | ${r.title} | ${r.speaker || '(no speaker)'} | ${r.mentions}`);
console.log(`${out.length} contributions and ${out.reduce((n, r) => n + r.mentions, 0)} mentions in all${dry ? ' (dry run, nothing written)' : ''}`);
if (dry) process.exit(0);
fs.writeFileSync(mentionsFile, JSON.stringify(out, null, 1));
fs.writeFileSync(path.join(RAWDIR, 'carry_office_report.json'), JSON.stringify(report, null, 1));
// The summarising inputs, as add_records.js writes them.
const dir = path.join(ROOT, 'data', 'to_summarise');
for (const j of jurs) {
  const items = out.filter((r) => r.jur === j).map((r) => ({ id: r.id, date: r.date, chamber: r.chamber, debate: r.title, proceeding: r.proceeding, speaker: r.speaker, mentions: r.mentions, passage: r.passage.slice(0, 1900) }));
  fs.writeFileSync(path.join(dir, `${j}.json`), JSON.stringify(items, null, 1));
  const groups = new Map();
  for (const it of items) {
    const k = `${it.date}|${it.chamber}|${it.debate}`;
    if (!groups.has(k)) groups.set(k, { date: it.date, chamber: it.chamber, debate: it.debate, ids: [] });
    groups.get(k).ids.push(it.id);
  }
  fs.writeFileSync(path.join(dir, `${j}.debates.json`), JSON.stringify([...groups.values()].filter((g) => g.ids.length >= 3), null, 1));
}
