// Scans the Commonwealth Parliament's Hansard: the House of Representatives (with its Federation Chamber) and the Senate.
// Each sitting day's whole transcript is one XML file on ParlInfo, so every word is read, not a search result.
// A record is one person's words in one debate. Its link opens that speech's own page on ParlInfo.
// node scan_cth.js            scans the window in common.js (or HANSARD_FROM and HANSARD_TO)
// node scan_cth.js --cached   reads only the transcripts already downloaded
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { WINDOW, CACHE, UA, save, clean, excerpt, countMentions, countAG, sleep, decodeEntities } = require('./common');
const { parseXml, textOf, child, descendants } = require('./xmltree');

const APH = 'https://www.aph.gov.au/Parliamentary_Business/Hansard';
const PARLINFO = 'https://parlinfo.aph.gov.au';
const HOUSES = [
  { key: 'hansardr', chamber: 'House of Representatives', list: `${APH}/Hansreps_2011` },
  { key: 'hansards', chamber: 'Senate', list: `${APH}/Hanssen261110` },
];
const MONTHS = { January: 1, February: 2, March: 3, April: 4, May: 5, June: 6, July: 7, August: 8, September: 9, October: 10, November: 11, December: 12 };
const DIR = path.join(CACHE, 'cth');
fs.mkdirSync(DIR, { recursive: true });

// ParlInfo ends some responses in a way Node's own HTTP client rejects (it stops the whole process), so pages are
// fetched with curl instead: one request at a time, at least 1.2 seconds apart.
let lastCall = 0;
async function polite(url) {
  let last;
  for (let i = 0; i < 4; i++) {
    const at = Math.max(Date.now(), lastCall + 1200);
    lastCall = at;
    await sleep(at - Date.now());
    try {
      // The XML files start with a byte-order mark, which isn't part of the transcript.
      return execFileSync('curl', ['-sS', '-L', '--fail', '--max-time', '180', '-A', UA, url], { maxBuffer: 1024 * 1024 * 256 }).toString('utf8').replace(/^﻿/, '');
    } catch (e) {
      last = e;
      await sleep(4000 * (i + 1));
    }
  }
  throw new Error(`could not fetch ${url}: ${String(last && last.message).split(/\r?\n/)[0].slice(0, 120)}`);
}

// The chamber's Hansard page lists every sitting day by year and month, each linking to that day on ParlInfo.
async function listDays(house) {
  const html = await polite(house.list);
  const days = new Map();
  let year = null;
  let month = null;
  const re = new RegExp(`<a name="(20\\d\\d)"></a>|<strong>\\s*(${Object.keys(MONTHS).join('|')})\\s*</strong>|<a[^>]*href="([^"]*chamber/${house.key}/[^"]*)"[^>]*>\\s*(\\d{1,2})\\s*</a>`, 'g');
  for (const m of html.matchAll(re)) {
    if (m[1]) year = m[1];
    else if (m[2]) month = MONTHS[m[2]];
    else if (year && month) {
      const id = (decodeURIComponent(m[3]).match(new RegExp(`chamber/${house.key}/([^/"]+)/`)) || [])[1];
      const date = `${year}-${String(month).padStart(2, '0')}-${String(m[4]).padStart(2, '0')}`;
      if (id && date >= WINDOW.from && date <= WINDOW.to) days.set(date, { date, id });
    }
  }
  return [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

const displayUrl = (house, id, frag) => `${PARLINFO}/parlInfo/search/display/display.w3p;query=Id%3A%22chamber%2F${house.key}%2F${id}%2F${String(frag).padStart(4, '0')}%22`;

// A day's first page carries the link to its XML file and a contents list: one numbered page per debate, subdebate, speech and division.
async function dayFiles(house, day) {
  const tocFile = path.join(DIR, `${house.key}_${day.date}.toc.html`);
  const xmlFile = path.join(DIR, `${house.key}_${day.date}.xml`);
  if (!fs.existsSync(tocFile) || !fs.existsSync(xmlFile)) {
    const html = await polite(displayUrl(house, day.id, 0));
    const href = (html.match(new RegExp(`href="(/parlInfo/download/chamber/${house.key}/${day.id}/toc_unixml/[^"]+)"`)) || [])[1];
    if (!href) return null;
    const xml = await polite(PARLINFO + href.replace(/&amp;/g, '&'));
    if (!xml || !/<hansard\b/.test(xml)) return null;
    fs.writeFileSync(xmlFile, xml);
    fs.writeFileSync(tocFile, html);
  }
  return { toc: fs.readFileSync(tocFile, 'utf8'), xml: fs.readFileSync(xmlFile, 'utf8') };
}

function contents(html, house, id) {
  const toc = new Map();
  const re = new RegExp(`<a[^>]*href="[^"]*chamber%2F${house.key}%2F${id}%2F(\\d{4});query[^"]*"[^>]*>([\\s\\S]*?)</a>`, 'g');
  for (const m of html.matchAll(re)) {
    const title = clean(m[2].replace(/<[^>]+>/g, ''));
    if (!/^(Next|Previous) Fragment$/.test(title) && !toc.has(m[1])) toc.set(m[1], title);
  }
  return toc;
}

// Debate headings are printed in capitals: "QUESTIONS WITHOUT NOTICE" becomes "Questions without notice".
const sentence = (s) => {
  const t = clean(s);
  if (t !== t.toUpperCase()) return t;
  return (t.charAt(0) + t.slice(1).toLowerCase())
    .replace(/\b(members?|senators?|house|senate|parliament|speaker|president|australian?|commonwealth|government|federation chamber|governor-general)\b/g, (w) => w.charAt(0).toUpperCase() + w.slice(1))
    .replace(/auditor-general/gi, 'Auditor-General');
};
const cap = (w) => w.toLowerCase().replace(/(^|[-'’ ])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\bMc([a-z])/g, (_, c) => 'Mc' + c.toUpperCase());

// "Burke, Tony MP" becomes "Tony Burke"; "Gallagher, Sen Katy" becomes "Senator Katy Gallagher";
// "Dick, Milton MP (The SPEAKER)" becomes "The Speaker (Milton Dick)".
function personName(meta, shown) {
  const m = clean(meta).match(/^([^,]+),\s*(.*?)(?:\s*\(([^()]*)\))?$/);
  const office = /^The\b/i.test(shown || '') ? cap(clean(shown).replace(/[:\s]+$/, '').replace(/\s*\(.*$/, '')) : null;
  if (!m) return office || clean(meta) || null;
  const senator = /\bSen(ator)?\b\.?/i.test(m[2]);
  const given = m[2].replace(/\bSen(ator)?\b\.?/i, '').replace(/\bMP\b/, '').replace(/\b(the\s+)?Hon\.?\b/i, '').replace(/\b(Dr|Mr|Mrs|Ms)\b\.?/g, '').trim().split(/\s+/)[0] || '';
  const full = clean(`${given} ${m[1]}`);
  const role = office || (m[3] && /^The\b/i.test(m[3]) ? cap(m[3]) : null);
  if (role) return `${role} (${senator ? 'Senator ' : ''}${full})`;
  return `${senator ? 'Senator ' : ''}${full}`;
}

const GENERIC = /^(Presentation|Tabling|Withdrawal|Meeting|Membership|Report|Reference|Consideration|Postponement|Rearrangement|Appointment)$/i;
const SPEAKS = /^(Member|Office)(Speech|Continuation|Question|Answer|Interjecting)$/;
const HEADING = /^HPS-(Debate|SubDebate|SubSubDebate|FederationChamberDebate|SODJobDate|MCJobDate)$/;

function extractDay(xml, house, day, toc) {
  const hansard = child(parseXml(xml), 'hansard');
  const header = child(hansard, 'session.header');
  const proof = clean(textOf(child(header, 'proof') || '')) === '1';
  const fileDate = clean(textOf(child(header, 'date') || ''));

  // Everyone who speaks or interjects is described once in a <talker>, keyed by an id the speech text refers to.
  const people = new Map();
  for (const t of descendants(hansard, 'talker')) {
    const id = clean(textOf(child(t, 'name.id') || ''));
    const meta = t.children.find((c) => c.name === 'name' && c.attrs.role === 'metadata');
    if (!id || !meta) continue;
    const name = clean(textOf(meta));
    const prev = people.get(id);
    if (!prev || (/\(/.test(prev.name) && !/\(/.test(name))) people.set(id, { name, electorate: clean(textOf(child(t, 'electorate') || '')) || (prev && prev.electorate) || null, party: clean(textOf(child(t, 'party') || '')) || (prev && prev.party) || null });
  }
  const talkerOf = (node) => {
    const t = child(child(node, 'talk.start') || node, 'talker');
    const meta = t && t.children.find((c) => c.name === 'name' && c.attrs.role === 'metadata');
    return { id: t ? clean(textOf(child(t, 'name.id') || '')) : '', name: meta ? clean(textOf(meta)) : '' };
  };
  const titleOf = (node, info) => { const i = child(node, info); const t = i && child(i, 'title'); return t ? clean(textOf(t)) : ''; };

  let frag = -1;
  let seq = 0;
  const units = [];
  const paras = [];
  const body = (node, ctx, seed) => {
    let cur = seed;
    for (const p of descendants(node, 'p')) {
      seq++;
      if (HEADING.test(p.attrs.class || '')) { cur = seed; continue; }
      const a = descendants(p, 'a').find((x) => SPEAKS.test(x.attrs.type || '') || /^General/.test(x.attrs.type || ''));
      if (a) cur = SPEAKS.test(a.attrs.type) ? { id: a.attrs.href || '', shown: clean(textOf(a)).replace(/[:\s]+$/, '') } : null;
      const text = clean(textOf(p));
      if (text) paras.push({ ...ctx, seq, who: cur, text, n: countMentions(text) });
    }
  };
  const visit = (node, ctx) => {
    for (const c of node.children) {
      if (typeof c === 'string') continue;
      const n = c.name;
      if (n === 'chamber.xscript') visit(c, { ...ctx, chamber: house.chamber });
      else if (n === 'fedchamb.xscript') visit(c, { ...ctx, chamber: 'Federation Chamber' });
      else if (n === 'business.start') { frag++; units.push('Start of Business'); }
      else if (n === 'debate') { frag++; const title = titleOf(c, 'debateinfo'); units.push(title); visit(c, { ...ctx, debate: title, sub1: null, sub2: null, frag }); }
      else if (/^subdebate\.\d$/.test(n)) {
        frag++;
        const title = titleOf(c, 'subdebateinfo');
        units.push(title);
        const level = Number(n.slice(-1));
        visit(c, level === 1 ? { ...ctx, sub1: title, sub2: null, frag } : { ...ctx, sub2: level === 2 ? title : ctx.sub2, frag });
      } else if (n === 'speech') {
        frag++;
        const t = talkerOf(c);
        units.push(t.name);
        const mine = { ...ctx, frag };
        const tt = child(c, 'talk.text');
        if (tt) body(tt, mine, t.id ? { id: t.id, shown: '' } : null);
        visit(c, mine);
      } else if (n === 'talk') {
        // Words outside any speech, such as the chair's ruling after one. ParlInfo gives each its own page, "Procedural Text".
        frag++;
        units.push('Procedural Text');
        const t = talkerOf(c);
        const tt = child(c, 'talk.text');
        if (tt) body(tt, { ...ctx, frag }, t.id ? { id: t.id, shown: '' } : null);
      } else if (n === 'question' || n === 'answer') {
        const t = talkerOf(c);
        const tt = child(c, 'talk.text');
        if (tt) body(tt, ctx, t.id ? { id: t.id, shown: '' } : null);
        visit(c, ctx);
      } else if (n === 'division') { frag++; units.push('Division'); }
      else if (n === 'debate.text' || n === 'subdebate.text') body(c, ctx, null);
      else if (n === 'talk.start' || n === 'talk.text' || n === 'interjection' || n === 'continue' || n === 'debateinfo' || n === 'subdebateinfo') continue;
      else visit(c, ctx);
    }
  };
  visit(hansard, { chamber: house.chamber, debate: '', sub1: null, sub2: null, frag: 0 });

  // Match each debate, subdebate, speech and division to its numbered page in ParlInfo's own contents list. The two
  // run in the same order, but ParlInfo sometimes gives procedural text a page of its own and sometimes doesn't, so
  // the lists are walked together and a page number is only taken from an entry with the same title.
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const same = (label, title) => {
    const a = norm(decodeEntities(title));
    const b = norm(label);
    return a === b || (b.length > 3 && (a.startsWith(b) || b.startsWith(a))) || (a.length > 30 && a.slice(0, 30) === b.slice(0, 30));
  };
  const list = [...toc.entries()].sort((a, b) => Number(a[0]) - Number(b[0]));
  const pageOf = [];
  let j = 0;
  let offList = 0; // units of ours with no page of their own
  let skipped = 0; // contents entries of theirs we don't have
  units.forEach((label, i) => {
    let at = -1;
    for (let k = j; k < Math.min(list.length, j + 4); k++) if (same(label, list[k][1])) { at = k; break; }
    if (at < 0) {
      // No page of its own: it reads on the page before it.
      pageOf[i] = i > 0 ? pageOf[i - 1] : 0;
      if (label !== 'Procedural Text') offList++;
      return;
    }
    for (let k = j; k < at; k++) if (list[k][1] !== 'Procedural Text') skipped++;
    pageOf[i] = Number(list[at][0]);
    j = at + 1;
  });
  for (let k = j; k < list.length; k++) if (list[k][1] !== 'Procedural Text') skipped++;
  const aligned = list.length > 0 && offList === 0 && skipped === 0;

  // One record for each person in each debate, built from every paragraph of theirs there.
  const groups = new Map();
  for (const p of paras) {
    const person = p.who ? people.get(p.who.id) : null;
    const speaker = p.who ? personName(person ? person.name : '', p.who.shown) || cap(p.who.shown) || null : null;
    // "Presentation" or "Tabling" says little alone, so those take their debate's name too: "Notices: Presentation".
    const title = (p.sub1 && GENERIC.test(p.sub1) && p.debate ? `${sentence(p.debate)}: ${p.sub1}` : p.sub1) || sentence(p.debate) || 'Untitled';
    const key = [p.chamber, p.debate, title, speaker || `#${p.frag}`].join('|');
    if (!groups.has(key)) groups.set(key, { chamber: p.chamber, debate: p.debate, title, sub2: p.sub2, speaker, person, paras: [], n: 0 });
    const g = groups.get(key);
    g.paras.push(p);
    g.n += p.n;
  }
  const records = [];
  for (const g of groups.values()) {
    if (!g.n) continue;
    // Paragraphs that don't follow one another are joined with a gap mark, so an extract never reads as continuous when it isn't.
    let text = '';
    let last = null;
    for (const p of g.paras) {
      text += (last === null ? '' : p.seq === last + 1 ? ' ' : ' … ') + p.text;
      last = p.seq;
    }
    const first = g.paras.find((p) => p.n);
    const proceeding = [p2(g.debate, g.title), first.sub2].filter(Boolean).join(' – ');
    records.push({
      jur: 'CTH',
      date: day.date,
      chamber: g.chamber,
      title: g.title,
      proceeding: proceeding || null,
      speaker: g.speaker,
      electorate: (g.person && g.person.electorate) || null,
      party: (g.person && g.person.party) || null,
      mentions: g.n,
      ag: countAG(g.paras.map((p) => p.text).join(' ')),
      passage: excerpt(text),
      url: displayUrl(house, day.id, pageOf[first.frag] ?? first.frag),
      sourceLabel: `ParlInfo ${g.speaker ? 'speech' : 'debate'} page${proof ? ' (proof)' : ''}`,
      ...(proof ? { status: 'proof' } : {}),
    });
  }
  const total = paras.reduce((n, p) => n + p.n, 0);
  return { records, tally: { date: day.date, chamber: house.chamber, id: day.id, fileDate, proof, total, records: records.length, pages: units.length, contents: toc.size, aligned, offList, skipped } };
}
// The debate heading (BILLS, QUESTIONS WITHOUT NOTICE) is the proceeding, unless it is also the title.
function p2(debate, title) { const d = sentence(debate); return d && d !== title && !title.startsWith(`${d}: `) ? d : ''; }

(async () => {
  const cachedOnly = process.argv.includes('--cached');
  const all = [];
  const tally = [];
  const missing = [];
  for (const house of HOUSES) {
    let days;
    const listFile = path.join(DIR, `${house.key}_days.json`);
    if (cachedOnly) days = JSON.parse(fs.readFileSync(listFile, 'utf8')).filter((d) => d.date >= WINDOW.from && d.date <= WINDOW.to && fs.existsSync(path.join(DIR, `${house.key}_${d.date}.xml`)));
    else {
      days = await listDays(house);
      const known = fs.existsSync(listFile) ? JSON.parse(fs.readFileSync(listFile, 'utf8')) : [];
      const merged = new Map([...known, ...days].map((d) => [d.date, d]));
      fs.writeFileSync(listFile, JSON.stringify([...merged.values()].sort((a, b) => (a.date < b.date ? -1 : 1))));
    }
    console.log(`${house.chamber}: ${days.length} sitting days in the window`);
    for (const day of days) {
      let files = null;
      try { files = await dayFiles(house, day); } catch (e) { console.log(`  ${day.date} failed: ${e.message}`); }
      if (!files) { missing.push({ date: day.date, chamber: house.chamber, id: day.id }); continue; }
      const { records, tally: t } = extractDay(files.xml, house, day, contents(files.toc, house, day.id));
      if (t.fileDate && t.fileDate !== day.date) console.log(`  ${day.date}: the file says ${t.fileDate}`);
      all.push(...records);
      tally.push(t);
      console.log(`  ${day.date} ${t.proof ? 'proof' : 'final'}: ${t.total} mentions in ${t.records} records; ${t.pages} pages${t.aligned ? '' : ` NOT ALIGNED with the contents list (${t.contents}): ${t.offList} of ours unmatched, ${t.skipped} of theirs`}`);
    }
  }
  save('cth.json', all);
  save('cth_tally.json', { missing, tally });
  console.log(`${all.length} records, ${all.reduce((n, r) => n + r.mentions, 0)} mentions, ${tally.length} chamber-days, ${missing.length} missing, ${tally.filter((t) => !t.aligned).length} not aligned`);
})();
