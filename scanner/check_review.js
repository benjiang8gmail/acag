// Checks a reviewer's findings file for the records added in one version, so every proposed fix is usable:
//   node check_review.js <file> [--version 3.0]
// The file is { "reviewed": <number of records read>, "findings": [ { id, field, severity, problem, fix } ] }.
//   field     summary | kind | sector | ag | stance | impact
//   severity  meaning (unsupported, reversed or wrongly attributed) | overstated | label (wrong by the rulebook) | minor
//   fix       the corrected value: text for summary; a label for kind, sector and ag;
//             { s, about, why } for stance; { t } or { t, what, work, quote } for impact
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const args = process.argv.slice(2);
const vi = args.indexOf('--version');
const version = vi >= 0 ? args[vi + 1] : '3.0';
const file = args.find((a, i) => !a.startsWith('--') && (vi < 0 || i !== vi + 1));
if (!file) { console.error('usage: node check_review.js <file> [--version 3.0]'); process.exit(1); }

const KINDS = ['Cites audit findings', 'Report tabled or noted', 'Seeks audit or referral', 'Office, powers or funding', 'Passing reference'];
const SECTORS = ['Health', 'Education and training', 'Transport and roads', 'Housing and planning', 'Justice and police', 'Finance and budget', 'Energy and environment', 'Local government', 'Integrity and governance', 'Community and social services', 'Major projects and procurement', 'Other'];
const AGS = ['Home', 'Commonwealth', 'Another jurisdiction', 'Unclear'];
const ABOUT = ['findings', 'independence', 'powers', 'resources', 'conduct', 'general'];
const IMPACTS = ['law', 'money', 'change', 'accepted', 'scrutiny', 'notyet', 'none'];
const SEVERITY = ['meaning', 'overstated', 'label', 'minor'];
const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const gendered = (s) => /\b(he|she|his|her|him|hers)\b/i.test(String(s || ''));
const norm = (s) => String(s || '').normalize('NFKC')
  .replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"')
  .replace(/[‐-―−]/g, '-').replace(/…/g, '...').replace(/­/g, '')
  .replace(/\s+/g, ' ').trim().toLowerCase();

const byId = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(DATA, 'mentions.json'), 'utf8')).filter((r) => r.added === version).map((r) => [r.id, r]));
let got;
try { got = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.log(`not valid JSON: ${e.message}`); process.exit(1); }
const problems = [];
if (!Number.isInteger(got.reviewed) || got.reviewed < 1) problems.push('"reviewed" must be the number of records you read');
if (!Array.isArray(got.findings)) problems.push('"findings" must be an array (empty if you found nothing)');
(got.findings || []).forEach((f, i) => {
  const at = `finding ${i + 1} (${f.id || 'no id'}, ${f.field || 'no field'})`;
  const r = byId[f.id];
  if (!r) { problems.push(`${at}: id is not a record added in version ${version}`); return; }
  if (!SEVERITY.includes(f.severity)) problems.push(`${at}: severity must be one of ${SEVERITY.join(', ')}`);
  if (words(f.problem) < 4) problems.push(`${at}: say what is wrong in "problem"`);
  const x = f.fix;
  if (f.field === 'summary') {
    if (typeof x !== 'string' || words(x) < 5) problems.push(`${at}: fix must be the corrected summary`);
    else if (words(x) > 45) problems.push(`${at}: corrected summary is ${words(x)} words; 45 is the limit`);
    if (gendered(x)) problems.push(`${at}: gendered pronoun in the corrected summary`);
  } else if (f.field === 'kind') { if (!KINDS.includes(x)) problems.push(`${at}: fix must be one of: ${KINDS.join('; ')}`); }
  else if (f.field === 'sector') { if (!SECTORS.includes(x)) problems.push(`${at}: fix "${x}" is not a sector in SUMMARIES.md`); }
  else if (f.field === 'ag') { if (!AGS.includes(x)) problems.push(`${at}: fix must be one of: ${AGS.join('; ')}`); }
  else if (f.field === 'stance') {
    if (!x || !['attack', 'support', 'neutral'].includes(x.s)) problems.push(`${at}: fix must be { s, about, why }`);
    else if (x.s === 'neutral') { if (x.about || x.why) problems.push(`${at}: neutral takes an empty about and why`); }
    else {
      if (!ABOUT.includes(x.about)) problems.push(`${at}: about must be one of: ${ABOUT.join(', ')}`);
      if (!x.why || words(x.why) > 16 || gendered(x.why)) problems.push(`${at}: why must be 1 to 16 words with no gendered pronoun`);
    }
  } else if (f.field === 'impact') {
    if (!x || !IMPACTS.includes(x.t)) problems.push(`${at}: fix must be { t } with t one of ${IMPACTS.join(', ')}`);
    else if (x.t !== 'none') {
      if (!x.what || words(x.what) > 25 || gendered(x.what)) problems.push(`${at}: what must be one sentence of 25 words or fewer`);
      if (typeof x.work !== 'string') problems.push(`${at}: work must be a string ("" if not named)`);
      const q = words(x.quote);
      if (q < 8 || q > 40) problems.push(`${at}: quote must be 8 to 40 words (it has ${q})`);
      else if (!norm(r.passage).includes(norm(x.quote))) problems.push(`${at}: quote is not in the extract; copy it exactly`);
    }
  } else problems.push(`${at}: field must be summary, kind, sector, ag, stance or impact`);
});
if (problems.length) { console.log(`${problems.length} problem(s):\n  ${problems.join('\n  ')}`); process.exit(1); }
const tally = {};
for (const f of got.findings) tally[`${f.field}/${f.severity}`] = (tally[`${f.field}/${f.severity}`] || 0) + 1;
console.log(`OK: ${got.reviewed} records reviewed, ${got.findings.length} findings. ${Object.entries(tally).map(([k, v]) => `${k} ${v}`).join(', ')}`);
