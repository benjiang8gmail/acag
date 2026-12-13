// Opens every Commonwealth record's link and confirms the ParlInfo page holds the words of its extract.
// A link that lands on the wrong page is moved to a neighbouring page that does hold them, and reported.
//   node verify_cth_links.js          checks data/mentions.json and writes data/raw/cth_links.json
//   node verify_cth_links.js --fix    also saves corrected links to data/mentions.json
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { ROOT, RAW, CACHE, UA, MENTION, clean, decodeEntities, sleep } = require('./common');

const DIR = path.join(CACHE, 'cth', 'pages');
fs.mkdirSync(DIR, { recursive: true });
const file = path.join(ROOT, 'data', 'mentions.json');
const rows = JSON.parse(fs.readFileSync(file, 'utf8'));
const norm = (s) => clean(decodeEntities(String(s).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '))).toLowerCase().replace(/[^a-z0-9]+/g, '');

let lastCall = 0;
async function page(url) {
  const cached = path.join(DIR, `${url.replace(/^.*chamber%2F/, '').replace(/[^\w]+/g, '_')}.html`);
  if (fs.existsSync(cached)) return fs.readFileSync(cached, 'utf8');
  const at = Math.max(Date.now(), lastCall + 1200);
  lastCall = at;
  await sleep(at - Date.now());
  for (let i = 0; i < 3; i++) {
    try {
      const html = execFileSync('curl', ['-sS', '-L', '--fail', '--max-time', '120', '-A', UA, url], { maxBuffer: 1024 * 1024 * 64 }).toString('utf8');
      fs.writeFileSync(cached, html);
      return html;
    } catch (e) { await sleep(4000 * (i + 1)); }
  }
  return null;
}
// The transcript text sits after the contents list, so only that part of the page is compared.
const bodyOf = (html) => { const i = html.indexOf('id="documentContent"'); return norm(i >= 0 ? html.slice(i) : html); };
// Three short runs of words from around the extract's mentions; a page must hold at least one.
function probes(passage) {
  const out = [];
  for (const m of passage.matchAll(MENTION)) {
    const a = passage.slice(Math.max(0, m.index - 70), m.index + m[0].length + 50).split('…').sort((x, y) => y.length - x.length)[0];
    const n = norm(a);
    if (n.length >= 40) out.push(n.slice(5, 45));
    if (out.length >= 3) break;
  }
  if (!out.length) out.push(norm(passage.replace(/…/g, ' ')).slice(0, 40));
  return out;
}
const withPage = (url, n) => url.replace(/%2F(\d{4})%22$/, `%2F${String(n).padStart(4, '0')}%22`);

(async () => {
  const fix = process.argv.includes('--fix');
  const cth = rows.filter((r) => r.jur === 'CTH');
  const report = { checked: 0, ok: 0, moved: [], notFound: [], failed: [] };
  for (const r of cth) {
    report.checked++;
    const want = probes(r.passage);
    const html = await page(r.url);
    if (!html) { report.failed.push(r.id); continue; }
    const text = bodyOf(html);
    if (want.some((w) => text.includes(w))) { report.ok++; continue; }
    const at = Number((r.url.match(/%2F(\d{4})%22$/) || [])[1]);
    let found = null;
    for (const d of [1, -1, 2, -2, 3, -3, 4, -4]) {
      if (at + d < 0) continue;
      const other = await page(withPage(r.url, at + d));
      if (other && want.some((w) => bodyOf(other).includes(w))) { found = at + d; break; }
    }
    if (found === null) report.notFound.push({ id: r.id, url: r.url, title: r.title });
    else { report.moved.push({ id: r.id, from: at, to: found }); if (fix) r.url = withPage(r.url, found); }
  }
  if (fix && report.moved.length) fs.writeFileSync(file, JSON.stringify(rows, null, 1));
  fs.writeFileSync(path.join(RAW, 'cth_links.json'), JSON.stringify(report, null, 1));
  console.log(`${report.checked} Commonwealth links checked: ${report.ok} open the right page, ${report.moved.length} ${fix ? 'moved' : 'would move'} to a neighbouring page, ${report.notFound.length} not found, ${report.failed.length} could not be fetched`);
  for (const m of report.moved) console.log(`  ${m.id}: page ${m.from} -> ${m.to}`);
  for (const m of report.notFound) console.log(`  NOT FOUND ${m.id}: ${m.title.slice(0, 60)} ${m.url.slice(-12)}`);
})();
