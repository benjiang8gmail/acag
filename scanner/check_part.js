// Checks one batch of new summaries, stance labels or impact labels against the records it should cover:
//   node check_part.js <summaries|stance|impact> <CODE> <from> <count> <file> [--version 3.0]
// The batch is the same slice new_batch.js prints. Rules: SUMMARIES.md, STANCE.md, IMPACT.md.
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const args = process.argv.slice(2);
const vi = args.indexOf('--version');
const version = vi >= 0 ? args[vi + 1] : '3.0';
const [kind, code, from, count, file] = args.filter((a, i) => !a.startsWith('--') && (vi < 0 || i !== vi + 1));
if (!['summaries', 'stance', 'impact'].includes(kind) || !code || !file) { console.error('usage: node check_part.js <summaries|stance|impact> <CODE> <from> <count> <file>'); process.exit(1); }

const KINDS = ['Cites audit findings', 'Report tabled or noted', 'Seeks audit or referral', 'Office, powers or funding', 'Passing reference'];
const SECTORS = ['Health', 'Education and training', 'Transport and roads', 'Housing and planning', 'Justice and police', 'Finance and budget', 'Energy and environment', 'Local government', 'Integrity and governance', 'Community and social services', 'Major projects and procurement', 'Other'];
const AGS = ['Home', 'Commonwealth', 'Another jurisdiction', 'Unclear'];
const ABOUT = ['findings', 'independence', 'powers', 'resources', 'conduct', 'general'];
const IMPACTS = ['law', 'money', 'change', 'accepted', 'scrutiny', 'notyet', 'none'];
const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const gendered = (s) => /\b(he|she|his|her|him|hers)\b/i.test(String(s || ''));
// Quotes are compared after evening out typography, so a straight apostrophe matches a curly one.
const norm = (s) => String(s || '').normalize('NFKC')
  .replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"')
  .replace(/[‐-―−]/g, '-').replace(/…/g, '...').replace(/­/g, '')
  .replace(/\s+/g, ' ').trim().toLowerCase();

const rows = JSON.parse(fs.readFileSync(path.join(DATA, 'mentions.json'), 'utf8')).filter((r) => r.jur === code && r.added === version);
const batch = rows.slice(Number(from), Number(from) + Number(count));
let got;
try { got = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.log(`not valid JSON: ${e.message}`); process.exit(1); }
const items = got.items || got;
const problems = [];
const ids = new Set(batch.map((r) => r.id));
for (const id of Object.keys(items)) if (!ids.has(id)) problems.push(`${id}: not in this batch`);
const tally = {};
for (const r of batch) {
  const it = items[r.id];
  if (!it) { problems.push(`${r.id}: missing`); continue; }
  if (kind === 'summaries') {
    if (words(it.summary) < 5) problems.push(`${r.id}: summary missing or too short`);
    if (words(it.summary) > 50) problems.push(`${r.id}: summary is ${words(it.summary)} words; 45 is the limit`);
    if (gendered(it.summary)) problems.push(`${r.id}: gendered pronoun in the summary`);
    if (!KINDS.includes(it.kind)) problems.push(`${r.id}: kind must be one of: ${KINDS.join('; ')}`);
    if (!SECTORS.includes(it.sector)) problems.push(`${r.id}: sector "${it.sector}" is not in the list`);
    if (!AGS.includes(it.ag)) problems.push(`${r.id}: ag must be one of: ${AGS.join('; ')}`);
    tally[it.kind] = (tally[it.kind] || 0) + 1;
  } else if (kind === 'stance') {
    if (!['attack', 'support', 'neutral'].includes(it.s)) { problems.push(`${r.id}: s must be attack, support or neutral`); continue; }
    if (it.s === 'neutral') { if (it.about || it.why) problems.push(`${r.id}: neutral takes an empty about and why`); }
    else {
      if (!ABOUT.includes(it.about)) problems.push(`${r.id}: about must be one of: ${ABOUT.join(', ')}`);
      if (!it.why || words(it.why) > 16) problems.push(`${r.id}: why must be 1 to 16 words`);
      if (gendered(it.why)) problems.push(`${r.id}: gendered pronoun in why`);
    }
    tally[it.s] = (tally[it.s] || 0) + 1;
  } else {
    if (!IMPACTS.includes(it.t)) { problems.push(`${r.id}: t must be one of ${IMPACTS.join(', ')}`); continue; }
    tally[it.t] = (tally[it.t] || 0) + 1;
    if (it.t === 'none') continue;
    if (!it.what || words(it.what) > 25) problems.push(`${r.id}: what must be one sentence of 25 words or fewer`);
    if (gendered(it.what)) problems.push(`${r.id}: gendered pronoun in what`);
    if (typeof it.work !== 'string') problems.push(`${r.id}: work must be a string ("" if not named)`);
    const q = words(it.quote);
    if (q < 8 || q > 40) problems.push(`${r.id}: quote must be 8 to 40 words (it has ${q})`);
    else if (!norm(r.passage).includes(norm(it.quote))) problems.push(`${r.id}: quote is not in the extract; copy it exactly`);
  }
}
if (problems.length) {
  console.log(`${problems.length} problem(s):\n  ${problems.slice(0, 50).join('\n  ')}${problems.length > 50 ? `\n  ...and ${problems.length - 50} more` : ''}`);
  process.exit(1);
}
console.log(`OK: ${batch.length} records. ${Object.entries(tally).map(([k, v]) => `${k} ${v}`).join(', ')}`);
