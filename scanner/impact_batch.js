// Prints one jurisdiction's records for impact labelling (see IMPACT.md): node impact_batch.js VIC [from] [count]
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const load = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const [code, from = '0', count = '100000'] = process.argv.slice(2);
if (!code) { console.error('usage: node impact_batch.js <CODE> [from] [count]'); process.exit(1); }

const fixes = load('speaker_fixes.json');
const summaries = (load(`summaries/${code}.json`).items) || {};
const rows = load('mentions.json').filter((r) => r.jur === code);
const slice = rows.slice(Number(from), Number(from) + Number(count));
console.log(`${code}: records ${Number(from) + 1} to ${Number(from) + slice.length} of ${rows.length}\n`);
for (const r of slice) {
  const s = summaries[r.id] || {};
  const speaker = fixes[r.id] || r.speaker || 'Tabled paper or procedural record';
  console.log(`=== ${r.id} | ${r.date} | ${r.chamber} | ${r.title}${r.proceeding ? ` | ${r.proceeding}` : ''}`);
  console.log(`Speaker: ${speaker}${r.electorate && !fixes[r.id] ? ` (${r.electorate})` : ''}`);
  if (s.summary) console.log(`AI summary, for context only: ${s.summary}`);
  console.log(`Extract: ${r.passage}\n`);
}
