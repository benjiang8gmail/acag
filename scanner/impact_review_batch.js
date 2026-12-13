// Prints records with their current impact label, for an independent review (see IMPACT.md):
// node impact_review_batch.js <idlist.txt> [from] [count]
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const load = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const [list, from = '0', count = '100000'] = process.argv.slice(2);
if (!list) { console.error('usage: node impact_review_batch.js <idlist.txt> [from] [count]'); process.exit(1); }

const ids = fs.readFileSync(list, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const rows = new Map(load('mentions.json').map((r) => [r.id, r]));
const fixes = load('speaker_fixes.json');
const labels = {};
const summaries = {};
for (const code of ['NSW', 'VIC', 'QLD', 'WA', 'SA', 'TAS', 'ACT', 'NT']) {
  Object.assign(labels, load(`impact/${code}.json`).items);
  Object.assign(summaries, load(`summaries/${code}.json`).items || {});
}
const slice = ids.slice(Number(from), Number(from) + Number(count));
console.log(`records ${Number(from) + 1} to ${Number(from) + slice.length} of ${ids.length}\n`);
for (const id of slice) {
  const r = rows.get(id);
  const l = labels[id];
  console.log(`=== ${id} | ${r.date} | ${r.chamber} | ${r.title}${r.proceeding ? ` | ${r.proceeding}` : ''}`);
  console.log(`Speaker: ${fixes[id] || r.speaker || 'Tabled paper or procedural record'}`);
  if (summaries[id] && summaries[id].summary) console.log(`AI summary, for context only: ${summaries[id].summary}`);
  console.log(`Extract: ${r.passage}`);
  console.log(l.t === 'none' ? 'CURRENT LABEL: none' : `CURRENT LABEL: ${l.t}\n  what: ${l.what}\n  work: ${l.work || '(not named)'}\n  quote: ${l.quote}`);
  console.log('');
}
