// Scans the Commonwealth Parliament's committee Hansard: Senate estimates and the public hearings of Senate, joint and
// House of Representatives committees.
// ParlInfo publishes each hearing in sections: one group of witnesses at an inquiry, or one agency at estimates. Each
// section has its own page holding all of its text, so every word is read, not a search result.
// A record is one person's words at one inquiry hearing, or at one agency's appearance at estimates, on one day. Its link
// opens the section page where that person first mentions an Auditor-General or audit office.
//   node scan_cth_committees.js                    scans every hearing listed in <raw>/cthc_hearings.txt
//   node scan_cth_committees.js --cached           reads only the pages already downloaded
//   node scan_cth_committees.js --only commjnt/30097,estimate/30091   scans just those hearings (for testing)
// cthc_hearings.txt comes from ParlInfo's search, which answers only a browser: see "Commonwealth committees" in README.md.
// Spoken words count. Headings, the lists of witnesses at the start of a section and the lists of officials in
// attendance at estimates don't, though they are used to write out each witness's full name and position.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { RAW, CACHE, UA, WINDOW, save, clean, excerpt, countMentions, countAG, sleep, decodeEntities } = require('./common');

const PARLINFO = 'https://parlinfo.aph.gov.au';
const DIR = path.join(CACHE, 'cthc');
fs.mkdirSync(DIR, { recursive: true });
const CHAMBER = { estimate: 'Senate estimates', commsen: 'Senate committee', commjnt: 'Joint committee', commrep: 'House committee' };
const args = process.argv.slice(2);
const cachedOnly = args.includes('--cached');
const only = args.includes('--only') ? new Set(String(args[args.indexOf('--only') + 1] || '').split(',').filter(Boolean)) : null;

// ParlInfo ends some responses in a way Node's own HTTP client rejects, so pages are fetched with curl, as in
// scan_cth.js: one request at a time, at least 1.2 seconds apart.
let lastCall = 0;
async function polite(url) {
  let last;
  for (let i = 0; i < 4; i++) {
    const at = Math.max(Date.now(), lastCall + 1200);
    lastCall = at;
    await sleep(Math.max(0, at - Date.now()));
    try {
      return execFileSync('curl', ['-sS', '-L', '--fail', '--max-time', '180', '-A', UA, url], { maxBuffer: 1024 * 1024 * 64 }).toString('utf8');
    } catch (e) {
      last = e;
      await sleep(4000 * (i + 1));
    }
  }
  throw new Error(`could not fetch ${url}: ${String(last && last.message).split(/\r?\n/)[0].slice(0, 120)}`);
}

const sectionId = (ds, num, frag) => `committees/${ds}/${num}/${frag}`;
const pageUrl = (ds, num, frag) => `${PARLINFO}/parlInfo/search/display/display.w3p;query=Id%3A%22committees%2F${ds}%2F${num}%2F${frag}%22`;

async function section(ds, num, frag) {
  const file = path.join(DIR, `${ds}_${num}_${frag}.html`);
  if (fs.existsSync(file) && fs.statSync(file).size > 0) return fs.readFileSync(file, 'utf8');
  if (cachedOnly) return null;
  const html = await polite(pageUrl(ds, num, frag));
  // A real section page names its own id in its metadata. Anything else (an error page, a search page) isn't kept.
  const at = html.indexOf('System Id</dt>');
  if (at < 0 || !html.slice(at, at + 400).includes(`>${sectionId(ds, num, frag)}<`)) return null;
  fs.writeFileSync(file, html);
  return html;
}

// Text of a piece of HTML. Tags vanish without a space, so a word split across two spans stays one word; the
// newlines ParlInfo writes between tags become spaces.
const text = (html) => clean(decodeEntities(String(html).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')));

function parsePage(raw) {
  // ParlInfo writes a newline between tags as "&#10;". As a real newline, the patterns below can treat it as space.
  const html = raw.replace(/&#10;/g, '\n');
  const content = html.indexOf('id="documentContent"');
  const crumbs = content < 0 ? [] : ((html.slice(content).match(/<span class="sumLink">([\s\S]*?)<\/span>/) || [])[1] || '').split(/<br\s*\/?>/i).map(text).filter(Boolean);
  const meta = {};
  for (const m of html.matchAll(/<dt class="mdLabel">([^<]*)<\/dt>\s*<dd class="mdValue">([\s\S]*?)<\/dd>/g)) {
    meta[clean(m[1])] = [...m[2].matchAll(/<p class="mdItem">([\s\S]*?)<\/p>/g)].map((x) => text(x[1])).filter(Boolean);
  }
  const start = html.indexOf('<div class="docDiv">');
  const paras = start < 0 ? [] : [...html.slice(start).matchAll(/<p class="(HPS-[^"]*)"([^>]*)>([\s\S]*?)<\/p>/g)].map((m) => ({ cls: m[1], attrs: m[2], html: m[3] }));
  const contents = [...new Set([...html.matchAll(/committees%2F[a-z]+%2F\d+%2F(\d{4});query/g)].map((m) => m[1]))];
  return { crumbs, meta, paras, contents, proof: /<br\s*\/?>\s*Proof\s*<\/div>/i.test(html) };
}

// The same rules as scan_cth.js: "Cash, Sen Michaelia" becomes "Senator Michaelia Cash" and "Burke, Tony MP" becomes
// "Tony Burke".
const cap = (w) => w.toLowerCase().replace(/(^|[-'’ ])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\bMc([a-z])/g, (_, c) => 'Mc' + c.toUpperCase());
function personName(meta) {
  const m = clean(meta).replace(/\s*\([^()]*\)\s*$/, '').match(/^([^,]+),\s*(.*)$/);
  if (!m) return clean(meta) || null;
  const senator = /\bSen(ator)?\b\.?/i.test(m[2]);
  const given = m[2].replace(/\bSen(ator)?\b\.?/i, '').replace(/\bMP\b/, '').replace(/\b(the\s+)?Hon\.?\b/i, '').replace(/\b(Dr|Mr|Mrs|Ms)\b\.?/g, '').trim().split(/\s+/)[0] || '';
  return `${senator ? 'Senator ' : ''}${clean(`${given} ${m[1]}`)}`;
}
const surnameOfMeta = (meta) => clean(String(meta).split(',')[0]).toLowerCase();

// Members of Parliament, by the id ParlInfo's member links carry, from the chamber transcripts scan_cth.js downloaded.
function chamberMembers() {
  const dir = path.join(CACHE, 'cth');
  const out = new Map();
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.xml'))) {
    const xml = fs.readFileSync(path.join(dir, f), 'utf8');
    for (const m of xml.matchAll(/<talker>([\s\S]*?)<\/talker>/g)) {
      const t = m[1];
      const id = clean((t.match(/<name\.id>([^<]*)<\/name\.id>/) || [])[1] || '');
      const meta = clean(decodeEntities((t.match(/<name role="metadata">([^<]*)<\/name>/) || [])[1] || ''));
      if (!id || !meta || /^1000+$/.test(id)) continue;
      const party = clean((t.match(/<party>([^<]*)<\/party>/) || [])[1] || '') || null;
      const electorate = clean(decodeEntities((t.match(/<electorate>([^<]*)<\/electorate>/) || [])[1] || '')) || null;
      const prev = out.get(id);
      // Prefer the plain name to one with an office in brackets, such as "(The ACTING DEPUTY PRESIDENT)".
      if (!prev || (/\(/.test(prev.meta) && !/\(/.test(meta))) out.set(id, { meta: meta.replace(/\s*\([^()]*\)\s*$/, ''), party: party || (prev && prev.party), electorate: electorate || (prev && prev.electorate) });
    }
  }
  return out;
}

const TITLES = ['Associate Professor', 'Adjunct Associate Professor', 'Adjunct Professor', 'Emeritus Professor', 'Distinguished Professor', 'Professor', 'Prof.', 'Prof', 'Dr', 'Mr', 'Mrs', 'Ms', 'Miss', 'Mx', 'Sir', 'Dame', 'Senator', 'The Hon.', 'The Hon', 'Hon.', 'Hon', 'Commissioner', 'Councillor', 'Cr', 'Justice', 'Judge', 'Magistrate', 'Reverend', 'Rev.', 'Rev', 'Father', 'Pastor', 'Bishop', 'Archbishop', 'Rabbi', 'Imam', 'Aunty', 'Uncle', 'Elder', 'General', 'Lieutenant General', 'Major General', 'Brigadier', 'Colonel', 'Lieutenant Colonel', 'Major', 'Captain', 'Admiral', 'Vice Admiral', 'Rear Admiral', 'Commodore', 'Commander', 'Air Chief Marshal', 'Air Marshal', 'Air Vice-Marshal', 'Air Vice Marshal', 'Air Commodore', 'Group Captain', 'Wing Commander', 'Squadron Leader', 'Warrant Officer', 'Chief Petty Officer', 'Sergeant', 'Superintendent', 'Detective Superintendent', 'Chief Superintendent', 'Inspector', 'Assistant Commissioner', 'Deputy Commissioner',
  // Ranks as the transcripts shorten them: "Rear Adm. Phillips", "Lt Gen. Jobson", "Air Cdre Smith".
  'Rear Adm.', 'Rear Adm', 'Vice Adm.', 'Vice Adm', 'Adm.', 'Lt Gen.', 'Lt Gen', 'Lt-Gen', 'Maj. Gen.', 'Maj Gen.', 'Maj Gen', 'Maj-Gen', 'Gen.', 'Brig.', 'Brig', 'Col.', 'Lt Col.', 'Lt Col', 'Cdre', 'Air Cdre', 'AVM', 'Gp Capt', 'Wg Cdr', 'Capt.', 'Cdr', 'Cmdr', 'Lt', 'Lieutenant', 'Det. Supt', 'Det Supt', 'A/Commissioner', 'Acting Commissioner'];
const TITLE_RE = new RegExp(`^(?:(?:${TITLES.map((t) => t.replace(/[.]/g, '\\.')).sort((a, b) => b.length - a.length).join('|')})\\s+)+`, 'i');
// Letters after a name: "Mr Andrew Kefford PSM", "Mr Wade Stothart AO DSC CSC".
const POSTNOMINAL = /^(?:AC|AO|AM|OAM|PSM|APM|AFSM|ESM|CSC|CSM|DSC|DSM|DSD|CV|CVO|LVO|MVO|RFD|ED|KC|SC|QC|CBE|OBE|MBE|KBE|DBE|PhD|FAA|FTSE|FASSA|FAHA|FRSN|GAICD|FAICD|FCA|FCPA|RAN|RAAF|ADC|CF|MP|MD|MBBS|FRACP|FRACS|FRACGP|FAHMS|FRANZCP|FACEM|FRCP|FCHSM|FACD|FAPS|FAusIMM|FIEAust|FAIM|FIPAA|FGIA|MAICD|FRSA|CPA|JP|AFC|DFC|DSO|MC|NSC|AIM)$/;
// Words that belong to the surname after them: "Kirsti van der Steen".
const PARTICLE = /^(?:van|von|der|den|de|del|della|da|dos|du|la|le|ter|ten)$/i;

// "Ms Alison Frame" becomes { title: 'Ms', given: 'Alison', surname: 'Frame' }, and "Ms Kirsti van der Steen"
// { title: 'Ms', given: 'Kirsti', surname: 'van der Steen' }. A particle that is the only word before the surname is
// left as the given name ("Ms De Silva" as the transcript writes it): matching tries surnames of more than one word.
function splitName(s) {
  const t = clean(String(s).replace(/\[[^\]]*\]?/g, '').replace(/\([^()]*\)/g, ''));
  const title = ((t.match(TITLE_RE) || [])[0] || '').trim();
  const words = t.slice(title.length).trim().split(/\s+/).filter(Boolean);
  // Honours after a name, including ones not in the list: in these lists only honours are written in capitals ("AIM").
  const honour = (w) => POSTNOMINAL.test(w.replace(/[.,]/g, '')) || /^[A-Z]{2,6}$/.test(w.replace(/[.,]/g, ''));
  while (words.length > 1 && honour(words[words.length - 1])) words.pop();
  const surname = [words.pop() || ''];
  while (words.length > 1 && PARTICLE.test(words[words.length - 1])) surname.unshift(words.pop());
  return { title, given: words.join(' '), surname: surname.join(' ') };
}

// Titles as one family each, so that "Lt Gen." matches "Lieutenant General", "Prof." matches "Professor", and "Mr"
// never matches "Mrs".
const RANK_WORDS = [[/\bair cdre\b/g, 'air commodore'], [/\bcdre\b/g, 'commodore'], [/\bavm\b/g, 'air vice marshal'], [/\blt\b/g, 'lieutenant'], [/\bmaj\b/g, 'major'], [/\bgen\b/g, 'general'], [/\badm\b/g, 'admiral'], [/\bbrig\b/g, 'brigadier'], [/\bcol\b/g, 'colonel'], [/\bcapt\b/g, 'captain'], [/\bgp\b/g, 'group'], [/\bwg\b/g, 'wing'], [/\bcm?dr\b/g, 'commander'], [/\bdet\b/g, 'detective'], [/\bsupt\b/g, 'superintendent'], [/\bprof\b/g, 'professor'], [/\brev\b/g, 'reverend'], [/\ba\/commissioner\b/g, 'acting commissioner']];
const titleFamily = (t) => {
  let s = String(t || '').toLowerCase().replace(/[.-]/g, ' ').replace(/\b(?:the\s+)?hon\b/g, ' ').replace(/\s+/g, ' ').trim();
  for (const [re, full] of RANK_WORDS) s = s.replace(re, full);
  return s;
};
const ACADEMIC = /^(?:dr|(?:(?:adjunct |adjunct associate |associate |emeritus |distinguished )?professor))$/;
const FEMALE = /^(?:ms|mrs|miss)$/;
// Whether two titles can be the same person's: either missing, the same family, both academic, both Ms, Mrs or Miss,
// or a rank and its last word ("General Campbell" for a Lieutenant General).
function titlesAgree(a, b) {
  const x = titleFamily(a);
  const y = titleFamily(b);
  if (!x || !y || x === y) return true;
  if ((ACADEMIC.test(x) && ACADEMIC.test(y)) || (FEMALE.test(x) && FEMALE.test(y))) return true;
  return x.endsWith(` ${y}`) || y.endsWith(` ${x}`);
}
const key = (s) => String(s).toLowerCase().replace(/[^a-z]/g, '');
const fullName = (p) => clean([p.title, p.given, p.surname].filter(Boolean).join(' '));
// A role, without bracketed notes and without honours a list puts after the name's comma ("AM, CSC, First Assistant
// Secretary" becomes "First Assistant Secretary").
const shortRole = (s) => {
  const parts = clean(String(s).replace(/\[[^\]]*\]/g, '').replace(/\((?:via|by) [^()]*\)/gi, '')).split(',').map(clean);
  while (parts.length > 1 && parts[0].split(/\s+/).every((w) => POSTNOMINAL.test(w.replace(/[.]/g, '')))) parts.shift();
  return parts.join(', ').replace(/[;,.\s]+$/, '').slice(0, 160) || null;
};

// One line of an estimates attendance list: an agency ("Department of Health, Disability and Ageing"), an official
// ("Mr Blair Comley PSM, Secretary", or only "Nicole Brady" under the agency's name), or a heading such as "Outcome 1".
// It returns { org } for an agency, { person } for an official, and {} for anything else.
const AGENCY = /\b(?:Department|Agency|Authority|Commission|Office|Council|Bureau|Corporation|Board|Institute|Tribunal|Ombudsman|Regulator|Registry|Treasury|Comcare|Airservices|Australia)\b/;
const ORG_WORD = new RegExp(`${AGENCY.source}|\\b(?:Australian|National|Commonwealth|Federal|Services?|Limited|Ltd|Pty|Centre|Center|Fund|Foundation|Company|Bank|Reserve|Force|Police|Trust|Network|Taskforce|Secretariat|Portfolio|Division|Group|Branch|Unit|Program|Scheme|Parliament|Parliamentary|House|Hydro|Games|Post|Museum|Library|Gallery|Court|Safety|Security|Standards|Quality|Health|Research|Infrastructure|Intelligence|Inspector|Statistician|Electoral|Productivity)\\b`);
const NAMELIKE = /^[A-Z][A-Za-z'’-]+(?:\s+(?:[A-Z][A-Za-z'’.-]*|de|da|van|von|der|den|la|le|di|du|bin|al|el)){1,4}$/;
// Words of a group heading in a list ("Deputy Secretary", "First Nations Partnerships"), never of a name.
const HEADING_WORD = /\b(?:Secretary|Officer|Director|Manager|Executive|Counsel|Chief|Assistant|Deputy|Acting|Head|Chair|Partnerships|Matters|Operations|Strategy|Policy|Corporate|Finance|Legal|People|Digital|Technology|Delivery|Programs?|Projects?|Regional|Infrastructure|Investment|Communications|Sport|Arts|Transport|Aviation|Maritime|Roads?|Rail|Water|Environment|Energy|Climate|Indigenous|First|Nations|Outcomes?)\b/;
function attendanceLine(words, org, group) {
  const line = clean(words);
  if (!TITLE_RE.test(line) && /^(?:Outcome|Programs?|Programmes?|Cross[- ]portfolio|Whole of|General|Corporate)\b/i.test(line)) return {};
  const [head, ...rest] = line.split(',');
  const person = splitName(head);
  if (person.title || (NAMELIKE.test(clean(head)) && !ORG_WORD.test(head) && !HEADING_WORD.test(head))) {
    // A list can put officials under a role heading ("Secretary", then "Ms Meghan Quinn PSM") instead of giving one.
    const role = clean(rest.join(',')) || group || '';
    // The agency the list is under, unless the role already names one.
    const where = org && !AGENCY.test(role) && !role.toLowerCase().includes(org.toLowerCase()) ? org : null;
    return { person: { ...person, role: shortRole([role, where].filter(Boolean).join(', ')) } };
  }
  // An agency's name heads its officials, and a role or division heading ("Deputy Secretary") groups them within it.
  // Any other heading ends the agency's part of the list, so no official is given an agency the list doesn't put
  // them under.
  if (AGENCY.test(line)) return { org: line, group: null };
  if (HEADING_WORD.test(line)) return { group: line };
  return { org: null, group: null };
}

// "COLOGON, Associate Professor Kathy, Associate Director, Children's Voices Centre" starts a witness's evidence.
function startWitness(line) {
  const m = clean(line).match(/^([^,]+),\s*([^,]+)(?:,\s*(.*))?$/);
  if (!m) {
    // A private witness by first name or letter alone: "Lyrae [by video link]", "Witness B".
    const only = clean(String(line).replace(/\[[^\]]*\]?/g, ''));
    return /^(?:[A-Z][a-z'’-]+|Witness [A-Z0-9]{1,3})$/.test(only) ? { title: '', given: '', surname: only, role: null } : null;
  }
  // A private witness by first name, then a role: "Peter, Private capacity", "Claire-Louise, Chief Executive Officer, …".
  const roleLike = !TITLE_RE.test(m[2]) && (/\b(?!(?:van|von|der|den|de|del|della|da|dos|du|la|le|ter|ten)\b)[a-z]/.test(m[2]) || HEADING_WORD.test(m[2]) || ORG_WORD.test(m[2]));
  if (roleLike) return { title: '', given: '', surname: m[1] === m[1].toUpperCase() ? cap(clean(m[1])) : clean(m[1]), role: shortRole([m[2], m[3]].filter(Boolean).join(', ')) };
  const head = splitName(m[2]);
  return { title: head.title, given: clean(`${head.given} ${head.surname}`), surname: cap(clean(m[1])), role: m[3] ? shortRole(m[3]) : null };
}

const SPEAKER = new RegExp([
  // A member's link, sometimes with the chair's name after it: CHAIR (Senator Ciccone):
  '<a\\b([^>]*\\btype="(?:Member|Office)[A-Za-z]*"[^>]*)>([\\s\\S]*?)<\\/a>(?:\\s*<span class="HPS-GeneralBold">\\s*\\(\\s*<\\/span>\\s*<span class="HPS-[A-Za-z]+">([^<]*)<\\/span>\\s*<span class="HPS-GeneralBold">\\s*\\)\\s*:?\\s*<\\/span>)?(?:\\s*<span class="HPS-GeneralBold">\\s*:\\s*<\\/span>)?',
  // A witness: <span class="HPS-WitnessName">Ms Frame</span>:
  '<span class="HPS-WitnessName">([^<]*)<\\/span>(?:\\s*<span class="HPS-GeneralBold">\\s*:\\s*<\\/span>)?',
  // The chair, by office alone: <span class="HPS-OfficeCommittee">CHAIR:</span>
  '<span class="HPS-OfficeCommittee">([^<]*)<\\/span>(?:\\s*<span class="HPS-GeneralBold">\\s*:\\s*<\\/span>)?',
].join('|'), 'g');
const OFFICE = /^(?:THE\s+)?((?:ACTING\s+|DEPUTY\s+)*CHAIR(?:MAN|PERSON)?)\b/i;
const officeLabel = (s) => `The ${cap(s.replace(/^THE\s+/i, ''))}`;

// Portfolio headings are printed in capitals: "PRIME MINISTER AND CABINET PORTFOLIO" becomes "Prime Minister and Cabinet portfolio".
const SMALL = new Set(['and', 'of', 'the', 'for', 'in', 'on', 'to', 'a', 'an', 'at', 'by', 'with']);
const titled = (s) => {
  const t = clean(s);
  if (t !== t.toUpperCase()) return t;
  return t.toLowerCase().split(' ').map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ').replace(/\bPortfolio\b/g, 'portfolio').replace(/(^|[-'’(])([a-z])/g, (_, a, b) => a + b.toUpperCase());
};

const MEMBERS = chamberMembers();
// A member named in a section's metadata, "Cash, Sen Michaelia", with party and state or electorate where known.
const memberOfMeta = (meta) => {
  const plain = String(meta).replace(/\s*\([^()]*\)\s*$/, '');
  const hit = [...MEMBERS.values()].find((v) => key(v.meta) === key(plain));
  return { name: personName(meta), party: hit ? hit.party : null, electorate: hit ? hit.electorate : null };
};

function scanHearing(h, pages) {
  const chamber = CHAMBER[h.ds] || 'Committee';
  const witnesses = new Map(); // surname key -> people listed in this hearing
  const addWitness = (p) => {
    if (!p || !p.surname) return;
    const k = key(p.surname);
    const list = witnesses.get(k) || [];
    if (!list.some((q) => key(fullName(q)) === key(fullName(p)))) list.push(p);
    witnesses.set(k, list);
  };
  const chairs = {}; // "The Chair" -> { name, party, electorate } of whoever was last named in that office
  const seen = new Map(); // member id -> the person a named mark with that id gave, for marks that carry no name
  // Whoever holds an office speaks under it, as "The Chair (Senator Raff Ciccone)", like the Speaker in the chambers.
  const asChair = (label) => {
    const c = chairs[label];
    return c ? { key: `${label} (${c.name})`, speaker: `${label} (${c.name})`, party: c.party, electorate: c.electorate } : { key: label, speaker: label };
  };
  const tally = { hearing: `${h.ds}/${h.num}`, date: h.date, chamber, committee: null, sections: pages.length, proof: false, mentions: 0, preamble: 0, headings: 0, lists: 0, records: 0, unresolved: [], ambiguous: [], otherMarks: {} };
  const paras = [];
  let seq = 0;

  for (const pg of pages) {
    if (!pg.page) continue;
    const { crumbs, meta, paras: ps } = pg.page;
    if (pg.frag === '0000' && pg.page.proof) tally.proof = true;
    const committee = clean(crumbs[0] || (meta['Committee Name'] || [])[0] || '');
    tally.committee ||= committee;
    // Members named in the section's metadata, "Cash, Sen Michaelia", for names the chamber transcripts don't give.
    const named = [...(meta.Questioner || []), ...(meta.Responder || []), ...(meta.Speaker || [])].filter((x) => x.includes(','));
    for (const x of meta.Responder || []) {
      const office = (x.match(/\(The ([A-Z ]+)\)\s*$/) || [])[1];
      if (office && OFFICE.test(office) && !chairs[officeLabel(office)]) chairs[officeLabel(office)] = memberOfMeta(x);
    }
    let title;
    let proceeding = null;
    if (h.ds === 'estimate') {
      const portfolio = crumbs[3] ? titled(crumbs[3]) : null;
      title = crumbs[4] ? clean(crumbs[4]) : portfolio || 'Estimates';
      proceeding = [committee, crumbs[4] ? portfolio : null].filter(Boolean).join(' – ');
    } else {
      const inquiry = clean(crumbs.slice(2).join(' – '));
      title = inquiry || committee;
      proceeding = inquiry ? committee : null;
    }
    const memberName = (id, shown) => {
      const s = clean(shown).replace(/[:\s]+$/, '');
      // A continuation mark can carry a member's id and no name: whoever that id named earlier in the hearing.
      if (!s && id && seen.has(id)) return seen.get(id);
      const known = id && MEMBERS.get(id);
      const words = s.replace(/^(Senator|Mr|Mrs|Ms|Dr|Miss)\s+/i, '').split(/\s+/);
      const surname = key(words[words.length - 1] || '');
      let person;
      if (known && (!surname || key(surnameOfMeta(known.meta)).endsWith(surname) || surname.endsWith(key(surnameOfMeta(known.meta))))) {
        person = { name: personName(known.meta), party: known.party, electorate: known.electorate, id };
      } else {
        const hits = surname ? named.filter((x) => key(surnameOfMeta(x)) === surname) : [];
        const given = words.length > 1 ? key(words[0]) : null;
        const pick = hits.length === 1 ? hits[0] : given ? hits.find((x) => key(personName(x)).includes(given)) : null;
        // A chair's mark can carry a generic id ("CHAIR (Senator Grogan)" links to 602): then the one member of that
        // surname, in the right house, from the chamber transcripts.
        const senator = /^Senator\b/i.test(s);
        const all = pick || !surname ? [] : [...MEMBERS.entries()].filter(([, v]) => key(surnameOfMeta(v.meta)) === surname && senator === /\bSen\b/.test(v.meta));
        const byGiven = given ? all.filter(([, v]) => key(personName(v.meta)).includes(given)) : all;
        const one = byGiven.length === 1 ? byGiven[0] : all.length === 1 ? all[0] : null;
        if (pick) {
          const viaName = [...MEMBERS.entries()].find(([, v]) => key(v.meta) === key(pick.replace(/\s*\([^()]*\)\s*$/, '')));
          person = { name: personName(pick), party: viaName ? viaName[1].party : null, electorate: viaName ? viaName[1].electorate : null, id: viaName ? viaName[0] : null };
        } else if (one) {
          person = { name: personName(one[1].meta), party: one[1].party, electorate: one[1].electorate, id: one[0] };
        } else {
          const fallback = /^Senator\b/i.test(s) ? `Senator ${s.replace(/^Senator\s+/i, '').split(' ').map(cap).join(' ')}` : s.split(' ').map((w) => (w === w.toUpperCase() && w.length > 1 ? cap(w) : w)).join(' ');
          person = { name: fallback, party: null, electorate: null, id: null };
        }
      }
      if (s && id && person.name) seen.set(id, person);
      return person;
    };
    // A member's words can be marked as a witness's: "Dr Ng" for Dr Gabriel Ng MP asking a question, "Senator Green"
    // for a minister at estimates. Then it is the member of that surname the section's metadata names, or, for a
    // senator, the one senator of that surname. Never a member the hearing doesn't name: witnesses share MPs' surnames.
    const memberMarkedAsWitness = (s) => {
      const words = s.replace(TITLE_RE, '').split(/\s+/).filter(Boolean);
      const surname = key(words[words.length - 1] || '');
      if (!surname) return null;
      const given = words.length > 1 ? key(words[0]) : null;
      const inMeta = named.filter((x) => key(surnameOfMeta(x)) === surname);
      const pick = inMeta.length === 1 ? inMeta[0] : given ? inMeta.find((x) => key(personName(x)).includes(given)) : null;
      if (pick) {
        const plain = pick.replace(/\s*\([^()]*\)\s*$/, '');
        const hit = [...MEMBERS.entries()].find(([, v]) => key(v.meta) === key(plain));
        if (hit || /\b(?:MP|Sen)\b/.test(plain)) return { name: personName(pick), party: hit ? hit[1].party : null, electorate: hit ? hit[1].electorate : null, id: hit ? hit[0] : null };
      }
      if (!/^Senator\b/i.test(s)) return null;
      const all = [...MEMBERS.entries()].filter(([, v]) => key(surnameOfMeta(v.meta)) === surname && /\bSen\b/.test(v.meta));
      const byGiven = given ? all.filter(([, v]) => key(personName(v.meta)).includes(given)) : [];
      const entry = all.length === 1 ? all[0] : byGiven.length === 1 ? byGiven[0] : null;
      return entry ? { name: personName(entry[1].meta), party: entry[1].party, electorate: entry[1].electorate, id: entry[0] } : null;
    };
    const witnessName = (shown) => {
      const s = clean(shown).replace(/[:\s]+$/, '');
      if (/^Senator\b/i.test(s)) {
        const member = memberMarkedAsWitness(s);
        if (member) return { name: member.name, member };
      }
      const p = splitName(s);
      // A surname can be more than one word: "Dr Vas Dev" is listed as "VAS DEV, Dr Rohan", and "Ms van der Steen"
      // as "VAN DER STEEN, Ms Ingrid". The longest surname the hearing lists is the one meant.
      const words = [...(p.given ? p.given.split(' ') : []), ...p.surname.split(' ')].filter(Boolean);
      let list = [];
      let used = 1;
      for (let j = 1; j <= Math.min(3, words.length); j++) {
        const got = witnesses.get(key(words.slice(-j).join(' '))) || [];
        if (got.length) { list = got; used = j; }
      }
      const shownSurname = words.slice(-used).join(' ');
      p.given = words.slice(0, -used).join(' ');
      let hits = list;
      if (hits.length > 1 && p.given) hits = hits.filter((q) => key(q.given).startsWith(key(p.given)));
      if (hits.length > 1 && p.title) {
        const same = hits.filter((q) => q.title && titleFamily(q.title) === titleFamily(p.title));
        hits = same.length ? same : hits.filter((q) => titlesAgree(q.title, p.title));
      }
      // One person of that surname, with a title that can't be theirs ("Dr Ng" when only "Ms Samantha Ng" is listed):
      // a member the section's metadata names, if there is one, since members' words are sometimes marked as a
      // witness's. Otherwise still the listed person, because transcripts and lists often disagree on titles ("Mr Chin"
      // for Assistant Commissioner Richard Chin, "Ms Johnson" for Mr Paul Johnson, whom the senator calls Mr Johnson).
      const clash = hits.length === 1 && !titlesAgree(hits[0].title, p.title);
      if (clash) {
        const member = memberMarkedAsWitness(s);
        if (member) return { name: member.name, member };
      }
      if (hits.length === 1) {
        const q = hits[0];
        // Keep the transcript's own spelling of the surname: "MacDonald", not "Macdonald".
        const surname = key(q.surname) === key(shownSurname) && shownSurname !== shownSurname.toUpperCase() ? shownSurname : q.surname;
        // Some attendance lists give no title ("Nicole Brady"): take it from the transcript ("Ms Brady"). Where the two
        // disagree, the list's rank or academic title wins over the transcript's Mr or Ms; any other clash, such as
        // Mr against Ms, leaves the title out rather than guess.
        const courtesy = (t) => /^(?:mr|ms|mrs|miss|mx)$/.test(titleFamily(t));
        const title = !clash ? q.title || p.title : courtesy(p.title) && !courtesy(q.title) ? q.title : '';
        return { name: fullName({ ...q, title, surname }), role: q.role };
      }
      const member = memberMarkedAsWitness(s);
      if (member) return { name: member.name, member };
      if (hits.length > 1) {
        // Two people of one surname and title the transcript doesn't tell apart ("Mr Mason" for Mr Neal Mason or
        // Mr Geoff Mason): the name as shown, with whatever their roles share, usually the agency.
        const parts = hits.map((q) => String(q.role || '').split(', ').filter(Boolean));
        const common = [];
        for (let i = 1; parts.every((x) => x.length >= i) && new Set(parts.map((x) => x[x.length - i])).size === 1; i++) common.unshift(parts[0][parts[0].length - i]);
        tally.ambiguous.push(s);
        return { name: s, role: common.join(', ') || null };
      }
      tally.unresolved.push(s);
      return { name: s, role: null };
    };

    let cur = null; // who is speaking now
    let inAttendance = false;
    let org = null;
    let group = null;
    for (const p of ps) {
      seq++;
      const body = text(p.html);
      if (!body || /^\[\d{1,2}:\d{2}\]$/.test(body)) continue;
      if (/^HPS-(Debate|SubDebate|SubSubDebate)$/.test(p.cls)) { tally.headings += countMentions(body); cur = null; continue; }
      if (p.cls === 'HPS-StartWitness') { tally.lists += countMentions(body); addWitness(startWitness(body)); cur = null; continue; }
      // A heading inside the page: at estimates, an agency whose evidence ParlInfo left in the previous agency's page,
      // marked by a centred line in bold ("Australian National Audit Office" partway through the Governor-General's
      // page on 26 May 2026). What follows is filed under that agency. Suspensions, adjournments and "In Attendance"
      // look the same but aren't headings. The heading's words can be split across spans ("National Reconst", "ru",
      // "ction Fund Corporation"), so they are joined as written, without the newlines between the spans.
      const inPageHeading = h.ds === 'estimate' && p.cls === 'HPS-Normal' && /text-align:\s*center/i.test(p.attrs || '') && !text(p.html.replace(/<span style="font-weight:bold;">[^<]*<\/span>/g, ''))
        ? clean(decodeEntities([...p.html.matchAll(/<span style="font-weight:bold;">([^<]*)<\/span>/g)].map((m) => m[1].replace(/\s*\n\s*/g, '')).join('')))
        : '';
      if (inPageHeading && !/^(?:Proceedingssuspended|Committee(?:adjourned|suspended|met)|Subcommittee|Hearingadjourned|InAttendance|Evidencewas)/i.test(inPageHeading.replace(/\s+/g, ''))) {
        tally.headings += countMentions(body);
        title = inPageHeading;
        cur = null;
        continue;
      }
      // Split the paragraph at each speaker's name. Words before the first name belong to whoever was speaking.
      const pieces = [];
      let at = 0;
      // A witness's name split over two marks ("Mr " then "Petersen") is one name.
      let html = p.html;
      for (let before = null; before !== html;) { before = html; html = html.replace(/(<span class="HPS-WitnessName">[^<]*)<\/span>(?:\s|&#10;)*<span class="HPS-WitnessName">/g, '$1 '); }
      for (const m of html.matchAll(SPEAKER)) {
        // An empty witness or office mark ("<span class="HPS-WitnessName"> </span>", or the blank span that often
        // follows "CHAIR:") names no one: the speaker carries on.
        const blank = (x) => x !== undefined && !text(x).replace(/[:\s]+/g, '');
        if (blank(m[4]) || blank(m[5])) continue;
        pieces.push({ who: cur, html: html.slice(at, m.index) });
        if (m[1] !== undefined) {
          const id = (m[1].match(/handbook%2Fallmps%2F([^%"&;]+)/) || [])[1] || null;
          const type = (m[1].match(/\btype="([A-Za-z]+)"/) || [])[1];
          const shown = text(m[2]).replace(/[:\s]+$/, '');
          if (!/^Member(Continuation|Witness|Speech|Question|Answer)$/.test(type)) tally.otherMarks[type] = (tally.otherMarks[type] || 0) + 1;
          if (m[3] !== undefined && OFFICE.test(shown)) {
            const label = officeLabel(shown.match(OFFICE)[1]);
            chairs[label] = memberName(id, m[3]);
            cur = asChair(label);
          } else if (OFFICE.test(shown) && !/^Senator\b/i.test(shown)) {
            cur = asChair(officeLabel(shown.match(OFFICE)[1]));
          } else {
            const person = memberName(id, shown);
            // A mark that names no one the hearing has named: the speaker carries on.
            if (person.name) cur = { key: person.id ? `id:${person.id}` : person.name, speaker: person.name, party: person.party, electorate: person.electorate };
          }
        } else if (m[4] !== undefined) {
          const w = witnessName(m[4]);
          cur = w.member
            ? { key: w.member.id ? `id:${w.member.id}` : w.member.name, speaker: w.member.name, party: w.member.party, electorate: w.member.electorate }
            : { key: `w:${w.name}`, speaker: w.name, role: w.role };
        } else {
          const shown = text(m[5]).replace(/[:\s]+$/, '');
          cur = asChair(OFFICE.test(shown) ? officeLabel(shown.match(OFFICE)[1]) : cap(shown));
        }
        at = m.index + m[0].length;
      }
      pieces.push({ who: cur, html: html.slice(at) });
      for (const piece of pieces) {
        const words = text(piece.html);
        if (!words) continue;
        const n = countMentions(words);
        if (!piece.who) {
          // Before anyone speaks: the list of officials in attendance at estimates, and the time the committee met.
          // Sometimes split by a stray space: "In A ttendance".
          if (/^InAttendance$/i.test(words.replace(/\s+/g, ''))) { inAttendance = true; continue; }
          if (/^Committee met at\b/i.test(words)) { inAttendance = false; continue; }
          if (inAttendance) {
            tally.lists += n;
            const line = attendanceLine(words, org, group);
            if ('org' in line) org = line.org;
            if ('group' in line) group = line.group;
            // Senators at the table are ministers: their words are marked as members' words.
            if (line.person && !/^Senator$/i.test(line.person.title)) addWitness(line.person);
          } else tally.preamble += n;
          continue;
        }
        paras.push({ seq, frag: pg.frag, title, proceeding, committee, who: piece.who, text: words, n });
      }
    }
  }

  // One record for each person under each heading, from every paragraph of theirs there.
  const groups = new Map();
  for (const p of paras) {
    const k = [p.title, p.who.key].join('|');
    if (!groups.has(k)) groups.set(k, { ...p, paras: [], n: 0 });
    const g = groups.get(k);
    g.paras.push(p);
    g.n += p.n;
  }
  const records = [];
  for (const g of groups.values()) {
    if (!g.n) continue;
    // Paragraphs that don't follow one another are joined with a gap mark, so an extract never reads as continuous when it isn't.
    let joined = '';
    let last = null;
    for (const p of g.paras) {
      joined += (last === null ? '' : p.seq === last + 1 ? ' ' : ' … ') + p.text;
      last = p.seq;
    }
    const first = g.paras.find((p) => p.n);
    tally.mentions += g.n;
    records.push({
      jur: 'CTH',
      date: h.date,
      chamber,
      title: g.title,
      proceeding: g.proceeding || null,
      committee: g.committee || null,
      hearing: `${h.ds}/${h.num}`,
      speaker: g.who.speaker || null,
      electorate: g.who.electorate || null,
      party: g.who.party || null,
      role: g.who.role || null,
      mentions: g.n,
      ag: countAG(g.paras.map((p) => p.text).join(' ')),
      passage: excerpt(joined),
      url: pageUrl(h.ds, h.num, first.frag),
      sourceLabel: `ParlInfo committee transcript page${tally.proof ? ' (proof)' : ''}`,
      ...(tally.proof ? { status: 'proof' } : {}),
    });
  }
  tally.records = records.length;
  tally.unresolved = [...new Set(tally.unresolved)];
  tally.ambiguous = [...new Set(tally.ambiguous)];
  return { records, tally };
}

(async () => {
  const listFile = path.join(RAW, 'cthc_hearings.txt');
  const hearings = fs.readFileSync(listFile, 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#')).map((l) => {
    const [id, date, listed, lastFrag] = l.trim().split(/\s+/);
    const [ds, num] = id.split('/');
    return { ds, num, date, listed: Number(listed), last: Number(lastFrag) };
  }).filter((h) => h.date >= WINDOW.from && h.date <= WINDOW.to && (!only || only.has(`${h.ds}/${h.num}`)));
  console.log(`${hearings.length} hearings to read${cachedOnly ? ' (cached pages only)' : ''}`);
  const all = [];
  const tally = [];
  const missing = [];
  for (const [i, h] of hearings.entries()) {
    const frags = new Set(Array.from({ length: h.last + 1 }, (_, k) => String(k).padStart(4, '0')));
    const pages = [];
    // The first page lists the hearing's sections, so a section the search didn't list is still read.
    const queue = [...frags].sort();
    for (let q = 0; q < queue.length; q++) {
      const frag = queue[q];
      let html = null;
      try { html = await section(h.ds, h.num, frag); } catch (e) { console.log(`  ${h.ds}/${h.num} ${frag} failed: ${e.message}`); }
      if (!html) { missing.push(sectionId(h.ds, h.num, frag)); pages.push({ frag, page: null }); continue; }
      const page = parsePage(html);
      if (frag === '0000') for (const c of page.contents) if (!frags.has(c)) { frags.add(c); queue.push(c); queue.sort(); }
      pages.push({ frag, page });
    }
    let result;
    try { result = scanHearing(h, pages.sort((a, b) => (a.frag < b.frag ? -1 : 1))); } catch (e) {
      // Keep downloading the rest; --cached reads this hearing again once the fault is fixed.
      console.log(`  ${h.ds}/${h.num} could not be read: ${e.stack}`);
      missing.push(`${h.ds}/${h.num} (not read: ${e.message})`);
      continue;
    }
    const { records, tally: t } = result;
    all.push(...records);
    tally.push({ ...t, listed: h.listed, read: pages.filter((p) => p.page).length });
    console.log(`${String(i + 1).padStart(3)}/${hearings.length} ${h.date} ${t.chamber.padEnd(16)} ${String(t.committee).slice(0, 60).padEnd(60)} ${t.mentions} mentions in ${t.records} records${t.preamble || t.lists || t.headings ? ` (not counted: ${t.lists} in lists, ${t.headings} in headings, ${t.preamble} before anyone spoke)` : ''}${t.unresolved.length ? `; ${t.unresolved.length} witness names not matched` : ''}`);
  }

  // Two hearings on the same day under the same heading would read as one debate: name the committee in each.
  const byKey = new Map();
  for (const r of all) {
    const k = [r.date, r.chamber, r.title].join('|');
    if (!byKey.has(k)) byKey.set(k, new Set());
    byKey.get(k).add(r.hearing);
  }
  let renamed = 0;
  for (const r of all) if (byKey.get([r.date, r.chamber, r.title].join('|')).size > 1 && r.committee && !r.title.includes(r.committee)) { r.title = `${r.title} (${r.committee})`; renamed++; }

  save('cthc.json', all);
  save('cthc_tally.json', { hearings: hearings.length, missing, renamed, tally });
  const sum = (f) => tally.reduce((n, t) => n + t[f], 0);
  console.log(`${all.length} records, ${sum('mentions')} mentions from ${tally.length} hearings (${sum('read')} sections read, ${missing.length} missing). Not counted: ${sum('lists')} in lists of witnesses or officials, ${sum('headings')} in headings, ${sum('preamble')} before anyone spoke. ${tally.reduce((n, t) => n + t.unresolved.length, 0)} witness names not matched and ${tally.reduce((n, t) => n + t.ambiguous.length, 0)} shared by two people; ${renamed} titles given their committee's name.`);
})();
