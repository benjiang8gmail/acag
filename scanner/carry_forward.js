// Carries a corrected dataset forward through a re-scan, without renumbering or undoing review fixes.
// Usage: node carry_forward.js <previous data folder> NSW VIC QLD TAS ACT NT
// Run it straight after merge.js. merge.js has just written the re-scan to data/mentions.json; this script
// matches each re-scanned record to its corrected predecessor and keeps the predecessor, adding only the
// mentions the previous pattern didn't count. Contributions that only the new pattern finds, or that come from
// a transcript the previous scan didn't have, become new records, numbered after the jurisdiction's highest id.
// Jurisdictions not listed are copied unchanged. The previous folder holds mentions.json and raw/*_tally.json.
const fs = require('fs');
const path = require('path');
const { ROOT, RAW, clean, AG } = require('./common');
// The version label new records carry, matching data/versions.json.
const VERSION = '2.0';

const [prevDir, ...jurs] = process.argv.slice(2);
if (!prevDir || !jurs.length) { console.error('Usage: node carry_forward.js <previous data folder> NSW VIC ...'); process.exit(1); }
const previous = JSON.parse(fs.readFileSync(path.join(prevDir, 'mentions.json'), 'utf8'));
// Documents the previous scan read, so records from newly published transcripts can be told apart.
const readBefore = (jur) => {
  const f = path.join(prevDir, 'raw', `${jur.toLowerCase()}_tally.json`);
  if (!fs.existsSync(f)) return null;
  return new Set(JSON.parse(fs.readFileSync(f, 'utf8')).tally.map((t) => t.date));
};
const candidate = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'mentions.json'), 'utf8'));
const OFFICE = /\b(?<!internal[\s ]+)audit[\s ]+office\b|\b(?:VAGO|QAO|ANAO)\b/gi;
const countAG = (s) => (String(s).match(new RegExp(AG.source, 'gi')) || []).length;

const norm = (s) => clean(String(s || '')).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const shingles = (s) => { const w = norm(s).split(' '); const out = new Set(); for (let i = 0; i + 5 <= w.length; i++) out.add(w.slice(i, i + 5).join(' ')); return out; };
const overlap = (a, b) => { if (!a.size || !b.size) return 0; let n = 0; for (const x of a) if (b.has(x)) n++; return n / Math.min(a.size, b.size); };

// The sentences around each office mention that the kept passage doesn't already show.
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

const report = {};
const kept = previous.filter((r) => !jurs.includes(r.jur)).map((r) => ({ ...r, ag: r.ag ?? r.mentions }));
for (const jur of jurs) {
  const prev = previous.filter((r) => r.jur === jur).map((r) => ({ ...r, ag: r.ag ?? r.mentions, _sh: shingles(r.passage) }));
  const before = readBefore(jur);
  const cand = candidate.filter((r) => r.jur === jur).map((r) => ({ ...r, ag: r.ag ?? countAG(r.passage), _sh: shingles(r.passage), _newDoc: !!before && !before.has(r.date) }));
  const rep = (report[jur] = { previous: prev.length, rescanned: cand.length, matched: 0, officeMentionsAdded: 0, newRecords: 0, newMentions: 0, fromNewTranscripts: 0, unmatchedRescanned: [], unmatchedPrevious: 0 });

  // Score every same-day, same-house pair, then match greedily, best first.
  const pairs = [];
  for (const c of cand) {
    if (!c.ag || c._newDoc) continue;
    for (const p of prev) {
      if (p.date !== c.date || p.chamber !== c.chamber) continue;
      const text = overlap(c._sh, p._sh);
      const score = (p.title === c.title ? 3 : 0) + ((p.speaker || '') === (c.speaker || '') ? 3 : 0) + text * 4;
      if (score >= 6 || text >= 0.5) pairs.push({ c, p, score });
    }
  }
  pairs.sort((a, b) => b.score - a.score);
  const usedC = new Set();
  const usedP = new Set();
  for (const { c, p } of pairs) {
    if (usedC.has(c) || usedP.has(p)) continue;
    usedC.add(c); usedP.add(p);
    const add = Math.max(0, c.mentions - c.ag);
    p.ag = p.ag ?? p.mentions;
    if (add) {
      p.mentions += add;
      const extra = officeWindows(c.passage, p.passage);
      if (extra.length) p.passage = `${p.passage} … ${extra.join(' … ')}`;
      rep.officeMentionsAdded += add;
    }
    rep.matched++;
  }
  rep.unmatchedPrevious = prev.filter((p) => !usedP.has(p)).length;
  for (const c of cand) if (c.ag && !c._newDoc && !usedC.has(c)) rep.unmatchedRescanned.push(`${c.date} ${c.chamber} | ${c.title} | ${c.speaker || '(no speaker)'} | ${c.mentions} (${c.ag} AG)`);

  // New contributions: only the new pattern finds them, or their transcript wasn't published at the previous scan.
  let next = Math.max(0, ...prev.map((p) => Number(p.id.split('-')[1]) || 0));
  const fresh = cand.filter((c) => !c.ag || c._newDoc).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.title.localeCompare(b.title)));
  for (const c of fresh) {
    const { _sh, _newDoc, id, ...rest } = c;
    kept.push({ id: `${jur}-${String(++next).padStart(4, '0')}`, ...rest, added: VERSION, ...(_newDoc ? { addedWhy: 'new transcript' } : {}) });
    rep.newRecords++;
    rep.newMentions += c.mentions;
    if (_newDoc) rep.fromNewTranscripts++;
  }
  for (const p of prev) { const { _sh, ...rest } = p; kept.push(rest); }
}

const order = ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT'];
const rows = kept.sort((a, b) => order.indexOf(a.jur) - order.indexOf(b.jur) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
fs.writeFileSync(path.join(ROOT, 'data', 'mentions.json'), JSON.stringify(rows, null, 1));

// Same summarising inputs merge.js writes, from the carried-forward records.
const dir = path.join(ROOT, 'data', 'to_summarise');
for (const j of order) {
  const items = rows.filter((r) => r.jur === j).map((r) => ({ id: r.id, date: r.date, chamber: r.chamber, debate: r.title, proceeding: r.proceeding, speaker: r.speaker, mentions: r.mentions, passage: r.passage.slice(0, 1900) }));
  fs.writeFileSync(path.join(dir, `${j}.json`), JSON.stringify(items, null, 1));
  const groups = new Map();
  for (const it of items) {
    const k = `${it.date}|${it.chamber}|${it.debate}`;
    if (!groups.has(k)) groups.set(k, { date: it.date, chamber: it.chamber, debate: it.debate, ids: [] });
    groups.get(k).ids.push(it.id);
  }
  fs.writeFileSync(path.join(dir, `${j}.debates.json`), JSON.stringify([...groups.values()].filter((g) => g.ids.length >= 3), null, 1));
}
fs.writeFileSync(path.join(RAW, 'carry_forward_report.json'), JSON.stringify(report, null, 1));
for (const [j, r] of Object.entries(report)) console.log(`${j}: ${r.previous} kept, ${r.matched} matched (+${r.officeMentionsAdded} office mentions), ${r.newRecords} new records (${r.newMentions} mentions), ${r.unmatchedRescanned.length} re-scanned records unmatched, ${r.unmatchedPrevious} previous records with no re-scan match`);
console.log('total', rows.length, 'contributions;', rows.reduce((n, r) => n + r.mentions, 0), 'mentions');
