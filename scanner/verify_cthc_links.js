// Confirms every Commonwealth committee record's link leads to the ParlInfo transcript page that holds the first
// mention in its extract, and writes data/raw/2026-12/cthc_links.json.
//   node verify_cthc_links.js            checks each link against the page downloaded for it (.cache/cthc)
//   node verify_cthc_links.js --live 25  also downloads 25 of the links again, spread over the period, to confirm
//                                        they still open the same page
// A committee record's link is the display page of one transcript section, named by its id
// ("committees/estimate/30030/0013"), so the page downloaded from that address is what the link opens.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { ROOT, CACHE, UA, MENTION, clean, decodeEntities, sleep } = require('./common');

const args = process.argv.slice(2);
const live = args.includes('--live') ? Number(args[args.indexOf('--live') + 1]) || 25 : 0;
const rows = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'mentions.json'), 'utf8'))
  .filter((r) => r.jur === 'CTH' && /committee|estimates/i.test(r.chamber));
// Letters and digits only, so markup, spacing and typography can't hide a match.
const norm = (s) => clean(decodeEntities(String(s).replace(/&#10;/g, ' ').replace(/<[^>]+>/g, ''))).toLowerCase().replace(/[^a-z0-9]+/g, '');
const idOf = (url) => {
  const m = decodeURIComponent(url).match(/committees\/([a-z]+)\/(\d+)\/(\d{4})/);
  return m ? { ds: m[1], num: m[2], frag: m[3], id: `committees/${m[1]}/${m[2]}/${m[3]}` } : null;
};
const bodyOf = (html) => {
  const start = html.indexOf('<div class="docDiv">');
  return start < 0 ? '' : html.slice(start);
};
// The words around the first mention in an extract: the part of it the link must lead to.
function firstMention(passage) {
  for (const part of String(passage).split(' … ')) {
    MENTION.lastIndex = 0;
    const m = MENTION.exec(part);
    if (!m) continue;
    const from = Math.max(0, m.index - 60);
    return part.slice(from, m.index + m[0].length + 60);
  }
  return null;
}

(async () => {
  const problems = [];
  let checked = 0;
  for (const r of rows) {
    const id = idOf(r.url);
    if (!id) { problems.push(`${r.id}: the link names no transcript section`); continue; }
    const file = path.join(CACHE, 'cthc', `${id.ds}_${id.num}_${id.frag}.html`);
    if (!fs.existsSync(file)) { problems.push(`${r.id}: ${id.id} was never downloaded`); continue; }
    const html = fs.readFileSync(file, 'utf8');
    const at = html.indexOf('System Id</dt>');
    if (at < 0 || !html.slice(at, at + 400).includes(`>${id.id}<`)) { problems.push(`${r.id}: the page downloaded for ${id.id} is not that section`); continue; }
    const words = firstMention(r.passage);
    if (!words) { problems.push(`${r.id}: no mention in the extract`); continue; }
    if (!norm(bodyOf(html)).includes(norm(words))) { problems.push(`${r.id}: ${id.id} doesn't hold the first mention ("${words.slice(0, 80)}")`); continue; }
    checked++;
  }

  // Download some links again, spread evenly over the records, to confirm they still open the same section.
  const liveResults = [];
  if (live) {
    const step = Math.max(1, Math.floor(rows.length / live));
    const sample = rows.filter((_, i) => i % step === 0).slice(0, live);
    for (const r of sample) {
      const id = idOf(r.url);
      await sleep(1500);
      let html = '';
      try { html = execFileSync('curl', ['-sS', '-L', '--fail', '--max-time', '120', '-A', UA, r.url], { maxBuffer: 1024 * 1024 * 64 }).toString('utf8'); } catch (e) { /* recorded below */ }
      const at = html.indexOf('System Id</dt>');
      const same = at >= 0 && html.slice(at, at + 400).includes(`>${id.id}<`);
      const holds = same && norm(bodyOf(html)).includes(norm(firstMention(r.passage)));
      liveResults.push({ id: r.id, section: id.id, opened: Boolean(html), same, holds });
      if (!holds) problems.push(`${r.id}: opened live, ${!html ? 'the page did not load' : !same ? 'it is not the same section' : 'it no longer holds the first mention'}`);
    }
  }

  const out = { checked, records: rows.length, problems, live: liveResults, when: new Date().toISOString().slice(0, 10) };
  fs.writeFileSync(path.join(ROOT, 'data', 'raw', '2026-12', 'cthc_links.json'), `${JSON.stringify(out, null, 1)}\n`);
  console.log(`${checked} of ${rows.length} committee links lead to the page that holds the first mention in their extract${live ? `; ${liveResults.filter((x) => x.holds).length} of ${liveResults.length} opened live and matched` : ''}`);
  if (problems.length) console.log(`  ${problems.slice(0, 30).join('\n  ')}`);
  process.exit(problems.length ? 1 : 0);
})();
