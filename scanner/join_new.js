// Joins the summaries and stance labels written for one version's new records into the data files, leaving
// every existing record's summary and labels as they are:
//   node join_new.js <CODE> [CODE...] [--version 3.0]
// It reads, for each parliament:
//   data/summaries/parts/<CODE>.v3.*.json        items for new records (SUMMARIES.md)
//   data/summaries/parts/<CODE>.v3.gists.json    optional: [{ ids, gist }] for new debates with three or more records
//   data/summaries/parts/<CODE>.v3.meta.json     optional: { overview, issues } replacing the parliament's overview and threads
//   data/stance/parts/<CODE>.v3.*.json           stance labels for new records (STANCE.md)
// Impact labels are joined by join_impact.js, which reads data/impact/parts/<CODE>.*.json itself.
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const args = process.argv.slice(2);
const vi = args.indexOf('--version');
const version = vi >= 0 ? args[vi + 1] : '3.0';
const codes = args.filter((a, i) => !a.startsWith('--') && (vi < 0 || i !== vi + 1));
if (!codes.length) { console.error('usage: node join_new.js <CODE> [CODE...] [--version 3.0]'); process.exit(1); }
// Parts and reviews are tagged by version: v3 for 3.0, v31 for 3.1.
const [major, minor] = version.split('.');
const tag = `v${major}${minor && minor !== '0' ? minor : ''}`;
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const rows = readJson(path.join(DATA, 'mentions.json'));
let failed = false;

for (const code of codes) {
  const fresh = new Set(rows.filter((r) => r.jur === code && r.added === version).map((r) => r.id));
  const problems = [];
  const partsOf = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.startsWith(`${code}.${tag}.`) && f.endsWith('.json')).sort() : []);

  // Summaries
  const sumDir = path.join(DATA, 'summaries');
  const sumFile = path.join(sumDir, `${code}.json`);
  const sum = fs.existsSync(sumFile) ? readJson(sumFile) : { jur: code, overview: '', issues: [], debates: [], items: {} };
  let added = 0;
  for (const f of partsOf(path.join(sumDir, 'parts'))) {
    const j = readJson(path.join(sumDir, 'parts', f));
    if (f === `${code}.${tag}.meta.json`) {
      if (j.overview) sum.overview = j.overview;
      if (Array.isArray(j.issues)) sum.issues = j.issues;
      continue;
    }
    if (f === `${code}.${tag}.gists.json`) {
      for (const g of Array.isArray(j) ? j : j.debates || []) {
        if (!(g.ids || []).length || !(g.ids || []).every((id) => fresh.has(id))) { problems.push(`${f}: a gist's ids must all be new records`); continue; }
        sum.debates = (sum.debates || []).filter((d) => d.ids[0] !== g.ids[0]);
        sum.debates.push({ ids: g.ids, gist: g.gist });
      }
      continue;
    }
    for (const [id, it] of Object.entries(j.items || j)) {
      if (!fresh.has(id)) { problems.push(`${f}: ${id} is not a new record`); continue; }
      sum.items[id] = { summary: it.summary, kind: it.kind, sector: it.sector, ag: it.ag };
      added++;
    }
  }
  const noSummary = [...fresh].filter((id) => !sum.items[id]);
  if (noSummary.length) problems.push(`${noSummary.length} new records have no summary, such as ${noSummary[0]}`);

  // Stance
  const stDir = path.join(DATA, 'stance');
  const stFile = path.join(stDir, `${code}.json`);
  const st = fs.existsSync(stFile) ? readJson(stFile) : { jur: code, items: {} };
  let labelled = 0;
  for (const f of partsOf(path.join(stDir, 'parts'))) {
    const j = readJson(path.join(stDir, 'parts', f));
    for (const [id, it] of Object.entries(j.items || j)) {
      if (!fresh.has(id)) { problems.push(`${f}: ${id} is not a new record`); continue; }
      st.items[id] = { s: it.s, about: it.s === 'neutral' ? '' : it.about || '', why: it.s === 'neutral' ? '' : it.why || '' };
      labelled++;
    }
  }
  const noStance = [...fresh].filter((id) => !st.items[id]);
  if (noStance.length) problems.push(`${noStance.length} new records have no stance label, such as ${noStance[0]}`);

  if (problems.length) { failed = true; console.log(`${code}: not joined\n  ${problems.slice(0, 20).join('\n  ')}`); continue; }
  fs.writeFileSync(sumFile, JSON.stringify(sum, null, 1));
  fs.writeFileSync(stFile, JSON.stringify(st, null, 1));
  console.log(`${code}: ${added} summaries and ${labelled} stance labels joined for ${fresh.size} new records; ${Object.keys(sum.items).length} summaries in all, ${(sum.debates || []).length} debate gists`);
}
process.exit(failed ? 1 : 0);
