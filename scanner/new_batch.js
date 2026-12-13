// Prints the records added in one version, for summarising and labelling:
//   node new_batch.js <CODE> [from] [count] [--version 3.0] [--labels]
// --labels also prints each record's current summary and labels, for a review.
//   node new_batch.js <CODE> --ids SA-0123,SA-0036 --labels   prints the named records instead, from any version
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const args = process.argv.slice(2);
const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const version = flag('--version') || '3.0';
const withLabels = args.includes('--labels');
const ids = (flag('--ids') || '').split(',').filter(Boolean);
const [code, from = '0', count = '100000'] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--version' && args[i - 1] !== '--ids');
if (!code) { console.error('usage: node new_batch.js <CODE> [from] [count] [--version 3.0] [--labels]'); process.exit(1); }

const read = (f) => (fs.existsSync(path.join(DATA, f)) ? JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')) : null);
const rows = read('mentions.json').filter((r) => r.jur === code && (ids.length ? ids.includes(r.id) : r.added === version));
const fixes = read('speaker_fixes.json') || {};
const summaries = ((read(`summaries/${code}.json`) || {}).items) || {};
const stance = ((read(`stance/${code}.json`) || {}).items) || {};
const impact = ((read(`impact/${code}.json`) || {}).items) || {};
const slice = rows.slice(Number(from), Number(from) + Number(count));
console.log(`${code}, version ${version}: records ${Number(from) + 1} to ${Number(from) + slice.length} of ${rows.length}\n`);
for (const r of slice) {
  // A committee witness has a role instead of a seat: "Group Executive Director, Australian National Audit Office".
  const seat = [r.electorate || r.role, r.party].filter(Boolean).join(', ');
  console.log(`=== ${r.id} | ${r.date} | ${r.chamber} | ${r.title}${r.proceeding ? ` | ${r.proceeding}` : ''}`);
  console.log(`Speaker: ${fixes[r.id] || r.speaker || 'none (a tabled paper or procedural record)'}${seat ? ` (${seat})` : ''} | Mentions: ${r.mentions}`);
  console.log(`Extract: ${r.passage}`);
  if (withLabels) {
    const s = summaries[r.id];
    const st = stance[r.id];
    const im = impact[r.id];
    console.log(s ? `SUMMARY: ${s.summary}\n  kind: ${s.kind} | sector: ${s.sector} | ag: ${s.ag}` : 'SUMMARY: (none yet)');
    console.log(st ? `STANCE: ${st.s}${st.s !== 'neutral' ? ` | about: ${st.about} | why: ${st.why}` : ''}` : 'STANCE: (none yet)');
    console.log(im ? (im.t === 'none' ? 'IMPACT: none' : `IMPACT: ${im.t} | what: ${im.what} | work: ${im.work || '(not named)'} | quote: ${im.quote}`) : 'IMPACT: (none yet)');
  }
  console.log('');
}
