// Checks data/impact/parts/<CODE>.json against IMPACT.md and the extracts, then writes data/impact/<CODE>.json.
// node join_impact.js VIC   (or several codes). A batch can be split across parts/<CODE>.<x>.json files;
// node join_impact.js VIC --part a checks just parts/VIC.a.json and writes nothing.
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const TYPES = ['law', 'money', 'change', 'accepted', 'scrutiny', 'notyet', 'none'];
// Quotes are compared after evening out typography, so a straight apostrophe matches a curly one.
const norm = (s) => String(s || '').normalize('NFKC')
  .replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"')
  .replace(/[‐-―−]/g, '-').replace(/…/g, '...').replace(/­/g, '')
  .replace(/\s+/g, ' ').trim().toLowerCase();
const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;

const args = process.argv.slice(2);
const partAt = args.indexOf('--part');
const part = partAt >= 0 ? args[partAt + 1] : null;
const codes = args.filter((a, i) => !a.startsWith('--') && (partAt < 0 || i !== partAt + 1));
if (!codes.length) { console.error('usage: node join_impact.js <CODE> [CODE...]'); process.exit(1); }
const rows = JSON.parse(fs.readFileSync(path.join(DATA, 'mentions.json'), 'utf8'));
let failed = false;
for (const code of codes) {
  const mine = rows.filter((r) => r.jur === code);
  const dir = path.join(DATA, 'impact', 'parts');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => (part ? f === `${code}.${part}.json` : f === `${code}.json` || (f.startsWith(`${code}.`) && f.endsWith('.json')))) : [];
  if (!files.length) { console.log(`${code}: no labels in data/impact/parts yet`); failed = true; continue; }
  const items = {};
  const errors = [];
  for (const f of files) {
    let got;
    try { got = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).items || {}; } catch (e) { errors.push(`${f}: not valid JSON: ${e.message}`); continue; }
    for (const [id, it] of Object.entries(got)) { if (items[id]) errors.push(`${id}: labelled twice`); items[id] = it; }
  }
  const ids = new Set(mine.map((r) => r.id));
  for (const id of Object.keys(items)) if (!ids.has(id)) errors.push(`${id}: not a ${code} record`);
  const counts = Object.fromEntries(TYPES.map((t) => [t, 0]));
  for (const r of mine) {
    const it = items[r.id];
    if (!it) { if (!part) errors.push(`${r.id}: no label`); continue; }
    if (!TYPES.includes(it.t)) { errors.push(`${r.id}: t must be one of ${TYPES.join(', ')}`); continue; }
    counts[it.t]++;
    if (it.t === 'none') continue;
    if (!it.what || words(it.what) > 25) errors.push(`${r.id}: what must be one sentence of 25 words or fewer`);
    if (typeof it.work !== 'string') errors.push(`${r.id}: work must be a string ("" if not named)`);
    const q = words(it.quote);
    if (q < 8 || q > 40) errors.push(`${r.id}: quote must be 8 to 40 words (it has ${q})`);
    else if (!norm(r.passage).includes(norm(it.quote))) errors.push(`${r.id}: quote is not in the extract, copy it exactly`);
  }
  if (errors.length) {
    failed = true;
    console.log(`${code}: ${errors.length} problem(s)\n  ${errors.slice(0, 40).join('\n  ')}${errors.length > 40 ? `\n  ...and ${errors.length - 40} more` : ''}`);
    continue;
  }
  if (part) { console.log(`${code} part ${part}: OK, ${Object.keys(items).length} labels. ${TYPES.filter((t) => counts[t]).map((t) => `${t} ${counts[t]}`).join(', ')}`); continue; }
  const out = Object.fromEntries(mine.map((r) => {
    const it = items[r.id];
    return [r.id, it.t === 'none' ? { t: 'none' } : { t: it.t, what: it.what.trim(), work: it.work.trim(), quote: it.quote.trim() }];
  }));
  fs.mkdirSync(path.join(DATA, 'impact'), { recursive: true });
  fs.writeFileSync(path.join(DATA, 'impact', `${code}.json`), `${JSON.stringify({ items: out }, null, 1)}\n`);
  console.log(`${code}: OK, ${mine.length} records. ${TYPES.filter((t) => counts[t]).map((t) => `${t} ${counts[t]}`).join(', ')}`);
}
process.exit(failed ? 1 : 0);
