// Applies the independent review to the impact labels in data/impact/parts: first reviewer A's verdicts on every
// impact label (review/A.json), then the settled decisions (review/decisions.json), which win where both touch a
// record. Run join_impact.js afterwards; it re-checks every quote against its extract.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'data', 'impact');
const read = (f) => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
const review = read('review/A.json');
const decisions = read('review/decisions.json').items;
const counts = { a: 0, d: 0 };
for (const f of fs.readdirSync(path.join(DIR, 'parts')).filter((n) => n.endsWith('.json'))) {
  const file = path.join(DIR, 'parts', f);
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const id of Object.keys(data.items)) {
    const v = review[id];
    if (v && v.verdict === 'none') { data.items[id] = { t: 'none' }; counts.a++; }
    else if (v && v.verdict === 'change') {
      const it = { ...data.items[id] };
      for (const k of ['t', 'what', 'work', 'quote']) if (typeof v[k] === 'string') it[k] = v[k];
      data.items[id] = it;
      counts.a++;
    }
    const d = decisions[id];
    if (d) { data.items[id] = d.t === 'none' ? { t: 'none' } : { t: d.t, what: d.what, work: d.work || '', quote: d.quote }; counts.d++; }
  }
  fs.writeFileSync(file, `${JSON.stringify(data, null, 1)}\n`);
}
console.log(`applied ${counts.a} review verdicts and ${counts.d} settled decisions`);
