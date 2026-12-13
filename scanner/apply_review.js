// Applies the settled review of one version's new records to the label parts, so a re-join keeps the fixes:
//   node apply_review.js [--version 3.0]
// It reads data/review/v<N>/A.*.json (the reviewers' findings, checked by check_review.js) and
// data/review/v<N>/decisions.json: { decisions: [ { id, field, verdict, value, note } ] }.
//   verdict  accept (apply the reviewer's fix), adjust (apply `value`; for stance and impact it is merged over the
//            reviewer's fix, so a quote can be kept), or reject (change nothing)
// Every finding needs a decision. Run join_new.js and join_impact.js afterwards.
// decisions.json can also hold "carried": changes to records from earlier versions, written to the joined summaries.
// If data/review/v<N>/decisions.text.json exists, the review of overviews, threads and debate summaries (B.*.json)
// is applied too: see the notes further down.
const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const args = process.argv.slice(2);
const vi = args.indexOf('--version');
const version = vi >= 0 ? args[vi + 1] : '3.0';
// Parts and reviews are tagged by version: v3 for 3.0, v31 for 3.1.
const [major, minor] = version.split('.');
const tag = `v${major}${minor && minor !== '0' ? minor : ''}`;
const dir = path.join(DATA, 'review', tag);
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

const findings = new Map();
for (const f of fs.readdirSync(dir).filter((n) => /^A\..*\.json$/.test(n))) {
  for (const x of readJson(path.join(dir, f)).findings) findings.set(`${x.id}|${x.field}`, x);
}
const decisions = readJson(path.join(dir, 'decisions.json')).decisions;
const decided = new Set(decisions.map((d) => `${d.id}|${d.field}`));
const undecided = [...findings.keys()].filter((k) => !decided.has(k));
if (undecided.length) { console.error(`no decision for: ${undecided.join(', ')}`); process.exit(1); }

// Each new record's labels live in one part file per kind of label.
const partOf = (kind, id) => {
  const code = id.split('-')[0];
  const d = path.join(DATA, kind, 'parts');
  for (const f of fs.readdirSync(d).filter((n) => n.startsWith(`${code}.${tag}.`) && n.endsWith('.json') && !/\.(gists|meta)\.json$/.test(n))) {
    const j = readJson(path.join(d, f));
    const items = j.items || j;
    if (items[id]) return { file: path.join(d, f), json: j, items };
  }
  return null;
};

const tally = { accept: 0, adjust: 0, reject: 0 };
for (const d of decisions) {
  const key = `${d.id}|${d.field}`;
  const found = findings.get(key);
  if (!found) { console.error(`${key}: decision without a finding`); process.exit(1); }
  if (!['accept', 'adjust', 'reject'].includes(d.verdict)) { console.error(`${key}: verdict must be accept, adjust or reject`); process.exit(1); }
  tally[d.verdict]++;
  if (d.verdict === 'reject') continue;
  const kind = d.field === 'stance' ? 'stance' : d.field === 'impact' ? 'impact' : 'summaries';
  const part = partOf(kind, d.id);
  if (!part) { console.error(`${key}: no ${kind} part holds this record`); process.exit(1); }
  const fix = found.fix;
  let value = d.verdict === 'accept' ? fix : d.value;
  if (d.verdict === 'adjust' && value && typeof value === 'object' && typeof fix === 'object') value = { ...fix, ...value };
  if (value === undefined || value === null) { console.error(`${key}: nothing to apply`); process.exit(1); }
  if (kind === 'summaries') part.items[d.id][d.field] = value;
  else if (kind === 'stance') part.items[d.id] = value.s === 'neutral' ? { s: 'neutral', about: '', why: '' } : { s: value.s, about: value.about, why: value.why };
  else part.items[d.id] = value.t === 'none' ? { t: 'none' } : { t: value.t, what: value.what, work: value.work || '', quote: value.quote };
  fs.writeFileSync(part.file, `${JSON.stringify(part.json, null, 1)}\n`);
}
console.log(`${findings.size} findings: ${tally.accept} accepted, ${tally.adjust} adjusted, ${tally.reject} rejected`);

// Changes to records from earlier versions (decisions.json "carried"): their summaries are in the joined files only.
const carried = (readJson(path.join(dir, 'decisions.json')).carried || {}).items || [];
const files = {};
for (const c of carried) {
  if (!['summary', 'kind', 'sector', 'ag'].includes(c.field)) { console.error(`${c.id}: carried changes cover summary, kind, sector and ag only`); process.exit(1); }
  const code = c.id.split('-')[0];
  const file = path.join(DATA, 'summaries', `${code}.json`);
  files[file] ||= readJson(file);
  if (!files[file].items[c.id]) { console.error(`${c.id}: no summary to change`); process.exit(1); }
  files[file].items[c.id][c.field] = c.value;
}
for (const [file, json] of Object.entries(files)) fs.writeFileSync(file, JSON.stringify(json, null, 1));
if (carried.length) console.log(`${carried.length} changes to earlier records applied`);

// The review of overviews, threads and debate summaries: data/review/v<N>/B.*.json holds the findings
// ({ code, where, severity, problem, fix }) and decisions.text.json the decisions ({ code, where, verdict, value, note }).
//   where "overview"          value: the overview
//   where "thread: <label>"   value: { note, add: [ids], remove: [ids] }, any of the three
//   where "gist: <first id>"  value: the debate summary
//   where "record: <id> ..."  nothing is written here: put the change in decisions.json ("carried", or a finding)
// They are written into the parts files (<CODE>.v<N>.meta.json and .gists.json), so run join_new.js afterwards.
// "records" in the same file lists corrections to a record's speaker, electorate or party in data/mentions.json.
const textFile = path.join(dir, 'decisions.text.json');
if (fs.existsSync(textFile)) {
  const text = readJson(textFile);
  const fail = (m) => { console.error(m); process.exit(1); };
  const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
  const keyOf = (x) => `${x.code}|${x.where}`;
  const textFindings = new Map();
  for (const f of fs.readdirSync(dir).filter((n) => /^B\..*\.json$/.test(n))) for (const x of readJson(path.join(dir, f)).findings) textFindings.set(keyOf(x), x);
  const decidedText = new Set(text.decisions.map(keyOf));
  const open = [...textFindings.keys()].filter((k) => !decidedText.has(k));
  if (open.length) fail(`no decision in decisions.text.json for: ${open.join('; ')}`);
  const partsDir = path.join(DATA, 'summaries', 'parts');
  const opened = new Map();
  const part = (code, kind) => {
    const file = path.join(partsDir, `${code}.${tag}.${kind}.json`);
    if (!opened.has(file)) { if (!fs.existsSync(file)) fail(`${file} doesn't exist`); opened.set(file, readJson(file)); }
    return opened.get(file);
  };
  const counts = { accept: 0, adjust: 0, reject: 0 };
  for (const d of text.decisions) {
    const key = keyOf(d);
    if (!textFindings.has(key)) fail(`${key}: a decision for a finding no reviewer made`);
    if (!(d.verdict in counts)) fail(`${key}: verdict must be accept, adjust or reject`);
    counts[d.verdict]++;
    if (d.verdict === 'reject' || d.where.startsWith('record:')) continue;
    if (d.value === undefined || d.value === null) fail(`${key}: a decision that changes text needs a value`);
    if (d.where === 'overview') {
      if (typeof d.value !== 'string' || words(d.value) > 95) fail(`${key}: an overview is text of 95 words at most (${words(d.value)})`);
      part(d.code, 'meta').overview = d.value;
    } else if (d.where.startsWith('thread: ')) {
      const label = d.where.slice('thread: '.length);
      const issue = part(d.code, 'meta').issues.find((i) => i.label === label);
      if (!issue) fail(`${key}: no thread with that label`);
      if (d.value.note !== undefined) {
        if (words(d.value.note) > 28) fail(`${key}: a thread's note is 28 words at most (${words(d.value.note)})`);
        issue.note = d.value.note;
      }
      for (const id of d.value.add || []) if (!issue.ids.includes(id)) issue.ids.push(id);
      if (d.value.remove) issue.ids = issue.ids.filter((id) => !d.value.remove.includes(id));
    } else if (d.where.startsWith('gist: ')) {
      const first = d.where.slice('gist: '.length);
      const file = part(d.code, 'gists');
      const g = (Array.isArray(file) ? file : file.debates || []).find((x) => x.ids[0] === first);
      if (!g) fail(`${key}: no debate summary that starts with ${first}`);
      if (typeof d.value !== 'string' || words(d.value) > 50) fail(`${key}: a debate summary is text of 50 words at most (${words(d.value)})`);
      g.gist = d.value;
    } else fail(`${key}: "where" must be overview, thread: <label>, gist: <first id> or record: <id>`);
  }
  for (const [file, json] of opened) fs.writeFileSync(file, `${JSON.stringify(json, null, 1)}\n`);
  console.log(`${textFindings.size} findings on overviews, threads and debate summaries: ${counts.accept} accepted, ${counts.adjust} adjusted, ${counts.reject} rejected`);

  const fixes = text.records || [];
  if (fixes.length) {
    const mentionsFile = path.join(DATA, 'mentions.json');
    const rows = readJson(mentionsFile);
    let changed = 0;
    for (const x of fixes) {
      if (!['speaker', 'electorate', 'party'].includes(x.field)) fail(`${x.id}: record corrections cover speaker, electorate and party only`);
      const r = rows.find((y) => y.id === x.id);
      if (!r) fail(`${x.id}: no such record`);
      if (r[x.field] !== x.value) { r[x.field] = x.value; changed++; }
    }
    if (changed) fs.writeFileSync(mentionsFile, JSON.stringify(rows, null, 1));
    console.log(`${fixes.length} record corrections (${changed} written to mentions.json)`);
  }
}
