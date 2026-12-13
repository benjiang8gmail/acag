// Prints what is needed to write or refresh one parliament's overview, threads and debate summaries:
//   node meta_batch.js <CODE> [--version 3.0] [--extracts]
//   node meta_batch.js <CODE> --review     for a reviewer: each thread with its records' summaries, and each debate
//                                          summary written in this version with the extracts it was written from
// It shows the current overview and threads, every record in one line (NEW marks records added in this version),
// and the debates with three or more records that have no summary yet. --extracts adds the Hansard extract of
// each record in those debates.
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const args = process.argv.slice(2);
const vi = args.indexOf('--version');
const version = vi >= 0 ? args[vi + 1] : '3.0';
const extracts = args.includes('--extracts');
const review = args.includes('--review');
const code = args.find((a, i) => !a.startsWith('--') && (vi < 0 || i !== vi + 1));
if (!code) { console.error('usage: node meta_batch.js <CODE> [--version 3.0] [--extracts]'); process.exit(1); }
const rows = JSON.parse(fs.readFileSync(path.join(DATA, 'mentions.json'), 'utf8')).filter((r) => r.jur === code);
const sum = JSON.parse(fs.readFileSync(path.join(DATA, 'summaries', `${code}.json`), 'utf8'));
// Parts and reviews are tagged by version: v3 for 3.0, v31 for 3.1.
const [major, minor] = version.split('.');
const tag = `v${major}${minor && minor !== '0' ? minor : ''}`;

console.log(`${code}: ${rows.length} records, ${rows.reduce((n, r) => n + r.mentions, 0)} mentions, ${rows.filter((r) => r.added === version).length} added in version ${version}`);
const byMonth = {};
for (const r of rows) { const k = r.date.slice(0, 7); (byMonth[k] ||= { n: 0, m: 0 }).n++; byMonth[k].m += r.mentions; }
console.log(`By month (records/mentions): ${Object.entries(byMonth).sort().map(([k, v]) => `${k} ${v.n}/${v.m}`).join(', ')}`);
const kinds = {};
for (const r of rows) { const k = (sum.items[r.id] || {}).kind || '?'; kinds[k] = (kinds[k] || 0) + 1; }
console.log(`By kind: ${Object.entries(kinds).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ')}`);

if (review) {
  const fresh = new Set(rows.filter((r) => r.added === version).map((r) => r.id));
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  const line = (id) => `   ${id} ${fresh.has(id) ? 'NEW' : '   '} ${byId[id].date} | ${byId[id].title} | ${byId[id].speaker || '(no speaker)'} | ${(sum.items[id] || {}).summary}`;
  console.log(`\nOVERVIEW\n${sum.overview}`);
  console.log('\nTHREADS (label, note, then each record in it; NEW marks records added in this version)');
  for (const iss of sum.issues || []) {
    console.log(`\n## ${iss.label} (${iss.ids.length} records)\n   NOTE: ${iss.note}`);
    for (const id of iss.ids) console.log(line(id));
  }
  const inThread = new Set((sum.issues || []).flatMap((i) => i.ids));
  console.log('\nNEW RECORDS IN NO THREAD');
  for (const r of rows.filter((x) => fresh.has(x.id) && !inThread.has(x.id))) console.log(line(r.id));
  console.log('\nDEBATE SUMMARIES WRITTEN IN THIS VERSION, each with the extracts it was written from');
  for (const g of (sum.debates || []).filter((d) => d.ids.every((id) => fresh.has(id)))) {
    const first = byId[g.ids[0]];
    console.log(`\n## ${first.date} | ${first.chamber} | ${first.title}\n   GIST: ${g.gist}`);
    for (const id of g.ids) console.log(`   --- ${id} | ${byId[id].speaker || '(no speaker)'} | ${byId[id].proceeding || ''}\n   ${byId[id].passage}`);
  }
  process.exit(0);
}

console.log(`\nCURRENT OVERVIEW\n${sum.overview || '(none yet)'}`);
console.log('\nCURRENT THREADS');
if (!(sum.issues || []).length) console.log('(none yet)');
for (const iss of sum.issues || []) console.log(`- ${iss.label}\n  ${iss.note}\n  ids: ${iss.ids.join(', ')}`);

console.log('\nRECORDS (id | NEW | date | house | debate | speaker | kind | mentions | summary)');
for (const r of rows) {
  const it = sum.items[r.id] || {};
  console.log(`${r.id} | ${r.added === version ? 'NEW' : '   '} | ${r.date} | ${r.chamber} | ${r.title} | ${r.speaker || '(no speaker)'} | ${it.kind || '?'} | ${r.mentions} | ${it.summary || '(no summary)'}`);
}

const have = new Set((sum.debates || []).map((d) => d.ids[0]));
const groups = new Map();
for (const r of rows) {
  const k = `${r.date}|${r.chamber}|${r.title}`;
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push(r);
}
const need = [...groups.entries()].filter(([, rs]) => rs.length >= 3 && !rs.some((r) => have.has(r.id)));
console.log(`\nDEBATES THAT NEED A SUMMARY (${need.length}), for data/summaries/parts/${code}.${tag}.gists.json`);
for (const [k, rs] of need) {
  console.log(`\n* ${k.replace(/\|/g, ' | ')}\n  ids: ${JSON.stringify(rs.map((r) => r.id))}`);
  if (!extracts) continue;
  for (const r of rs) console.log(`  --- ${r.id} | ${r.speaker || '(no speaker)'} | ${r.proceeding || ''}\n  ${r.passage}`);
}
