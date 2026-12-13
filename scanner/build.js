// Builds the dashboard from data/mentions.json and data/summaries/*.json.
// Writes HansardsV2.html (standalone) and scanner/dist/artifact.html (the same page without the document wrapper),
// then Hansards_with_sentiment_analysis.html (stance on the office) and Hansards_with_impact.html (Impact tab).
// All three show the current version: version 3.0 covers nine parliaments, the Commonwealth first, over 13 months,
// and version 3.1 adds Commonwealth committee Hansard (Senate estimates and committee hearings).
// index.html and hansards.html are version 1 as released, and the build leaves them alone.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DATA = path.join(ROOT, 'data');
const load = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const rows = load('mentions.json');
const { addVersionTab } = require('./version_tab');
const versions = load('versions.json').versions;
// Contributions added in version 3: November 2026, the Commonwealth, and the office-name records in South Australia
// (3.0), then Commonwealth committee Hansard (3.1).
const fresh = rows.filter((r) => r.added === '3.0' || r.added === '3.1');

// The period the pages cover. Version 3 added November 2026, so it is 13 months.
const WINDOW = { from: '2025-11-01', to: '2026-11-30' };
const longDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
const monthYear = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' });
// A page can add its own version (2.1 for the stance page, 2.2 for the Impact tab): show them newest first.
const newestFirst = (list) => [...list].sort((a, b) => Number(b.version) - Number(a.version));

const KINDS = ['Cites audit findings', 'Report tabled or noted', 'Seeks audit or referral', 'Office, powers or funding', 'Passing reference'];
const SECTORS = ['Health', 'Education and training', 'Transport and roads', 'Housing and planning', 'Justice and police', 'Finance and budget', 'Energy and environment', 'Local government', 'Integrity and governance', 'Community and social services', 'Major projects and procurement', 'Other'];

const META = [
  {
    code: 'CTH', name: 'Commonwealth', parliament: 'House of Representatives, Federation Chamber, Senate and committees',
    homeUrl: 'https://www.aph.gov.au/Parliamentary_Business/Hansard',
    searchUrl: 'https://parlinfo.aph.gov.au/parlInfo/search/summary/summary.w3p;adv=yes;orderBy=date-eFirst;page=0;query=%22Auditor-General%22%20Dataset%3Ahansardr,hansards;resCount=Default',
    searchLabel: 'Search Commonwealth Hansard', scope: 'CTH_SCOPE',
    method: 'The whole transcript of each sitting day (XML) from ParlInfo, with speakers and debate titles from the transcript’s structure. Committee Hansard: every page of each public hearing’s transcript on ParlInfo, with members, witnesses and their roles from the transcript’s markup. Pages were fetched one at a time.',
    linkNote: 'The speech’s own page on ParlInfo. For a committee hearing, the transcript page that holds the first mention.',
  },
  {
    code: 'NSW', name: 'New South Wales', parliament: 'Legislative Assembly and Legislative Council',
    homeUrl: 'https://www.parliament.nsw.gov.au/parliamentary-business/hansard',
    searchUrl: 'https://www.parliament.nsw.gov.au/parliamentary-business/hansard/hansard-advanced-search?query=%22Auditor-General%22&sort=date',
    searchLabel: 'Search NSW Hansard', scope: 'NSW_SCOPE',
    method: 'Parliament’s public Hansard API. Full text of each daily PDF, then the XML section for speaker and text. PDF and XML counts were reconciled.',
    linkNote: 'The Hansard section on the Parliament’s site.',
  },
  {
    code: 'VIC', name: 'Victoria', parliament: 'Legislative Assembly and Legislative Council',
    homeUrl: 'https://www.parliament.vic.gov.au/parliamentary-activity/hansard/',
    searchUrl: 'https://www.parliament.vic.gov.au/hansardsearch?page=1&pageSize=25&sortType=15&term=%22Auditor-General%22',
    searchLabel: 'Search Victorian Hansard', scope: 'VIC_SCOPE',
    method: 'Full text of each daily PDF. The Parliament’s search missed some mentions, so it was used only to find exact speech links, party and electorate.',
    linkNote: 'The speech within the debate page where it could be matched, otherwise the exact page of the daily PDF.',
  },
  {
    code: 'QLD', name: 'Queensland', parliament: 'Legislative Assembly (single house)',
    homeUrl: 'https://www.parliament.qld.gov.au/Work-of-the-Assembly/Record-of-Proceedings',
    searchUrl: 'https://www.parliament.qld.gov.au/Work-of-the-Assembly/Sitting-Dates/Latest-Sitting-Week',
    searchLabel: 'Latest Queensland sitting week', scope: 'QLD_SCOPE',
    method: 'Full text of each sitting-day PDF, with speakers and debate titles taken from the transcript and its contents pages.',
    linkNote: 'The exact page of the PDF.',
  },
  {
    code: 'WA', name: 'Western Australia', parliament: 'Legislative Assembly and Legislative Council',
    homeUrl: 'https://www.parliament.wa.gov.au/hansard/search',
    searchUrl: 'https://www.parliament.wa.gov.au/hansard/search/results?query=%22Auditor%20General%22&orderby=date&orderByDir=desc',
    searchLabel: 'Search WA Hansard', scope: 'Debates returned by the Parliament’s Hansard search for the phrase, its variants, “Auditor” and “Audit Office”, both houses.',
    method: 'Read in a normal browser, one page at a time, because the site refuses scripted requests. Full text of every matching debate page. Searched again for the whole period in version 3.',
    linkNote: 'The paragraph within the debate page.',
  },
  {
    code: 'SA', name: 'South Australia', parliament: 'House of Assembly and Legislative Council',
    homeUrl: 'https://hansardsearch.parliament.sa.gov.au/',
    searchUrl: 'https://hansardsearch.parliament.sa.gov.au/search/results?query=%22Auditor-General%22',
    searchLabel: 'Search SA Hansard', scope: 'Debates returned by the Parliament’s Hansard search for the phrase, its variants, “Auditor” and “Audit Office”, both houses and Estimates Committees.',
    method: 'Read in a normal browser, one page at a time, because the site refuses scripted requests. Full text of every matching debate page. Searched again for the whole period in version 3.',
    linkNote: 'The paragraph within the debate page.',
  },
  {
    code: 'TAS', name: 'Tasmania', parliament: 'House of Assembly and Legislative Council',
    homeUrl: 'https://www.parliament.tas.gov.au/hansard',
    searchUrl: 'https://search.parliament.tas.gov.au/adv/hahansard',
    searchLabel: 'Tasmanian Hansard search', scope: 'TAS_SCOPE',
    method: 'Full text of each day’s transcript (DOCX), with speakers and headings from the document’s structure.',
    linkNote: 'That day\u2019s search result, which can take a minute or two to load; select Download Document to open the transcript. Tasmania has no stable link to a page or speech.',
  },
  {
    code: 'ACT', name: 'Australian Capital Territory', parliament: 'Legislative Assembly (single house)',
    homeUrl: 'https://www.parliament.act.gov.au/parliamentary-business/watch,-read-and-listen/hansard',
    searchUrl: 'https://www.hansard.act.gov.au/hansard/11th-assembly/2026/debates(PDF).htm',
    searchLabel: 'Latest ACT daily Hansards', scope: 'ACT_SCOPE',
    method: 'Full text of each PDF, with speakers and debate titles from the transcript and its contents pages.',
    linkNote: 'The exact page of the PDF.',
  },
  {
    code: 'NT', name: 'Northern Territory', parliament: 'Legislative Assembly (single house)',
    homeUrl: 'https://parliament.nt.gov.au/business/parliamentary-record',
    searchUrl: 'https://territorystories.nt.gov.au/?collection=debates%20and%20questions%20for%2015th%20assembly%202024%20-&ntdl_type=debate&sort=date_new&source=parliament%20nt&query=%22Auditor-General%22',
    searchLabel: 'Search Territory Stories', scope: 'NT_SCOPE',
    method: 'Territory Stories API for the document list, then the full text of each PDF.',
    linkNote: 'The exact page in Territory Stories.',
  },
];

const summaries = {};
const gists = {};
const debateKey = (r) => `${r.jur}|${r.date}|${r.chamber}|${r.title}`;
const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
for (const m of META) {
  const f = path.join(DATA, 'summaries', `${m.code}.json`);
  if (!fs.existsSync(f)) { console.warn(`no summaries yet for ${m.code}`); continue; }
  const s = JSON.parse(fs.readFileSync(f, 'utf8'));
  summaries[m.code] = s;
  for (const g of s.debates || []) {
    const first = byId[(g.ids || [])[0]];
    if (first && g.gist) gists[debateKey(first)] = g.gist;
  }
}

// What each scan read, from its tally. data/raw holds the scans to 31 October 2026 and data/raw/2026-11 the
// November 2026 update, which read October again: only its entries from 1 November on are new.
const UPDATE_FROM = '2026-11-01';
const tallyOf = (file) => (fs.existsSync(path.join(DATA, file)) ? load(file).tally || [] : []);
const read = (code) => [...tallyOf(`raw/${code}_tally.json`), ...tallyOf(`raw/2026-11/${code}_tally.json`).filter((t) => t.date >= UPDATE_FROM)];
const cthTally = tallyOf('raw/2026-11/cth_tally.json');
// Commonwealth committee hearings, scanned on 10 December 2026 for the whole period (version 3.1).
const cthcTally = tallyOf('raw/2026-12/cthc_tally.json');
const cthcPages = cthcTally.reduce((n, t) => n + (t.read || 0), 0);
// NSW has no tally by day: 100 chamber-days to 31 October (data/raw/nsw_recall.json) and 12 in November 2026
// (six sitting days in each house: 10 to 12 and 17 to 19 November).
const NSW_CHAMBER_DAYS = 112;
const scopes = {
  CTH_SCOPE: `Every daily Hansard for the House of Representatives (which includes the Federation Chamber) and the Senate (${cthTally.length} chamber-days). ${cthTally.filter((t) => t.proof).length} of them were still proof transcripts when scanned. Committee Hansard for every public hearing of Senate, joint and House committees, including Senate estimates and the Joint Committee of Public Accounts and Audit (${cthcTally.length} hearings with ${cthcPages.toLocaleString('en-AU')} transcript pages; ${cthcTally.filter((t) => t.proof).length} of the hearings were still proof transcripts when scanned).`,
  NSW_SCOPE: `Every daily transcript for both houses (${NSW_CHAMBER_DAYS} chamber-days).`,
  VIC_SCOPE: `Every daily Hansard for both houses (${read('vic').length} chamber-days). The last sitting day was 24 September 2026: Parliament did not sit again before the state election in November 2026.`,
  QLD_SCOPE: `Every Record of Proceedings (${read('qld').length} sitting days).`,
  TAS_SCOPE: `Every transcript the Parliament's search returned, found by searching each month (${read('tas').length} across both houses, including three Estimates transcripts, after removing duplicates and drafts).`,
  ACT_SCOPE: `Every daily Hansard PDF listed (${read('act').length} sitting days). The Assembly did not sit in November 2026. Committee hearing transcripts are not included.`,
  NT_SCOPE: `Every Debates and Questions document (${read('nt').length} sitting days), including draft daily Hansards.`,
};

// Some Tasmanian records named the wrong person, because question headings were missed. Corrected from the transcripts.
const speakerFixes = load('speaker_fixes.json');
const records = rows.map((r) => {
  const it = ((summaries[r.jur] || {}).items || {})[r.id] || {};
  const out = { id: r.id, j: r.jur, d: r.date, c: r.chamber, t: r.title, m: r.mentions, x: r.passage, u: r.url };
  if (r.proceeding) out.p = r.proceeding;
  const fixed = speakerFixes[r.id];
  if (fixed || r.speaker) out.s = fixed || r.speaker;
  // A committee witness has a role in place of a seat, shown in the same place.
  if ((r.electorate || r.role) && !fixed) out.e = r.electorate || r.role;
  if (r.party && !fixed) out.pa = r.party;
  if (r.sourceLabel) out.l = r.sourceLabel;
  if (r.status === 'proof') out.st = 'proof';
  if (it.summary) out.sum = it.summary;
  if (it.kind) out.k = it.kind;
  if (it.sector) out.sec = it.sector;
  if (it.ag) out.ag = it.ag;
  return out;
});

const months = [];
for (let [y, m] = WINDOW.from.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= WINDOW.to.slice(0, 7); m === 12 ? ((m = 1), y++) : m++) months.push(`${y}-${String(m).padStart(2, '0')}`);
const outside = rows.filter((r) => r.date < WINDOW.from || r.date > WINDOW.to);
if (outside.length) throw new Error(`${outside.length} records are outside ${WINDOW.from} to ${WINDOW.to}, such as ${outside[0].id}`);

const narrative = fs.existsSync(path.join(DATA, 'summaries', 'national.json')) ? load('summaries/national.json') : { national: ['National summary pending.'] };

const totalMentions = records.reduce((n, r) => n + r.m, 0);
const debateCount = new Set(records.map((r) => `${r.j}|${r.d}|${r.c}|${r.t}`)).size;
const byJur = {};
for (const r of records) byJur[r.j] = (byJur[r.j] || 0) + r.m;
const top3 = Object.values(byJur).sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0);
const fill = (t) => t
  .replace('{{mentions}}', totalMentions.toLocaleString('en-AU'))
  .replace('{{turns}}', records.length.toLocaleString('en-AU'))
  .replace('{{debates}}', debateCount.toLocaleString('en-AU'))
  .replace('{{top3}}', String(Math.round((top3 / totalMentions) * 100)))
  .replace('{{cth}}', String(Math.round(((byJur.CTH || 0) / totalMentions) * 100)));
// Figures the notes quote, taken from the data so they can't drift from it.
const PERIOD = `${monthYear(WINDOW.from)} to ${monthYear(WINDOW.to)}`;
const WHERE = 'the Commonwealth Parliament and Australia’s six states and two territories';
// The Commonwealth's chamber records; its committee records (version 3.1) are counted apart, below.
const cthRecords = records.filter((r) => r.j === 'CTH' && !/committee|estimates/i.test(r.c));
const cthProofs = cthRecords.filter((r) => r.st === 'proof').length;
const carry = fs.existsSync(path.join(DATA, 'raw', '2026-11', 'carry_office_report.json')) ? load('raw/2026-11/carry_office_report.json') : {};
const officeAdded = (code) => ((carry[code] || {}).officeMentionsAdded || 0) + ((carry[code] || {}).newMentions || 0);
const cthLinks = fs.existsSync(path.join(DATA, 'raw', '2026-11', 'cth_links.json')) ? load('raw/2026-11/cth_links.json') : null;
const cthcLinks = fs.existsSync(path.join(DATA, 'raw', '2026-12', 'cthc_links.json')) ? load('raw/2026-12/cthc_links.json') : null;
const cthcRecords = records.filter((r) => r.j === 'CTH' && /committee|estimates/i.test(r.c));
const payload = {
  window: WINDOW,
  months,
  kinds: KINDS,
  sectors: SECTORS,
  heatBins: [5, 15, 30, 60],
  lede: `Every mention of an Auditor-General or audit office in the Hansard of ${WHERE} from ${PERIOD}, summarised and linked back to the original record.`,
  national: narrative.national.map(fill),
  methodSub: `Scanned on 1 November 2026 and re-scanned on 4 November 2026 to count audit offices named (version 2). Updated on 9 December 2026 with November 2026 and the Commonwealth Parliament (version 3), and on 10 December 2026 with Commonwealth committee Hansard (version 3.1). Period: ${longDate(WINDOW.from)} to ${longDate(WINDOW.to)}. ${totalMentions.toLocaleString('en-AU')} mentions in ${records.length.toLocaleString('en-AU')} contributions.`,
  jurisdictions: META.map((m) => {
    const s = summaries[m.code] || {};
    return {
      ...m,
      scope: scopes[m.scope] || m.scope,
      overview: s.overview || 'Summary pending.',
      issues: s.issues || [],
    };
  }),
  notes: [
    {
      title: 'What counts as a mention',
      items: [
        'The words \u201cAuditor-General\u201d or \u201cAuditor General\u201d in any form, including plurals and possessives, wherever they appear in a debate. Since version 2, an audit office named in full or by abbreviation also counts: \u201cAudit Office\u201d (as in the Audit Office of New South Wales, the Queensland Audit Office or the Australian National Audit Office), VAGO, QAO and ANAO.',
        'Contents pages are not counted, and a debate\u2019s heading only counts when nothing under that heading mentions an Auditor-General or audit office.',
        'A mention counts in the parliament where it was said, whichever Auditor-General or audit office it names. A few speakers cite another jurisdiction\u2019s auditor.',
        `Since version 3 the same rule applies in all nine parliaments. WA and SA were searched again for the whole period, so a member who said only \u201cAudit Office\u201d is now counted there too. That added ${officeAdded('SA')} mentions in South Australia and ${officeAdded('WA') || 'none'} in Western Australia. See Version history.`,
        'Since version 3.1, Commonwealth committee hearings count too, including what witnesses say, as in the Estimates records of SA, WA and Tasmania. Mentions in lists of witnesses or officials, and in headings, are not counted.',
        'One person\u2019s contribution in one debate is normally one record, which can hold several mentions. At a committee hearing, a debate is one inquiry, or one agency or portfolio at estimates, on one day. A \u2026 in an extract shows that text was skipped.',
      ],
    },
    {
      title: 'How it was checked',
      items: [
        `NSW: mentions in the Hansard sections and their headings match the daily PDFs exactly across all ${NSW_CHAMBER_DAYS} chamber-days.`,
        ...(cthLinks ? [`Commonwealth: every word of each sitting day’s transcript was read, and all ${cthLinks.checked} links were opened to confirm each lands on the ParlInfo page that holds its extract.`] : []),
        ...(cthcLinks ? [`Commonwealth committees: every page of each hearing\u2019s transcript was read (${cthcPages.toLocaleString('en-AU')} pages from ${cthcTally.length} hearings), and all ${cthcLinks.checked.toLocaleString('en-AU')} committee links were confirmed to lead to the page that holds the first mention in their extract.`] : []),
        'Victoria, Queensland, the ACT and the NT: every PDF page reference was re-checked and holds the phrase. A sample of Victorian speech links was opened and landed on the right speech.',
        'WA and SA: every debate on 12 sample chamber-days (547 debates) was read in full, and all 18 debate pages with a mention were already in the data. The version 3 search of the whole period found every record already held for both parliaments.',
        'Summaries: independent AI reviewers read every summary, overview, issue and debate summary against its source, and every number in every summary was compared with its passage by script. Each flagged item was then checked against the transcript or live Hansard page, and the errors found were corrected.',
        'Version 3: a second AI reader that didn’t write them checked the summary and labels of every new record against its extract, and the new overviews, issues and debate summaries against the records. Every problem found was settled against the extract and corrected. Version history has the numbers.',
      ],
    },
    {
      title: 'Read this before relying on a summary',
      items: [
        'Summaries and the type and policy-area labels are AI-generated from the extract shown with each record. Check the original Hansard before quoting or citing anything.',
        'Summaries report what members said in debate and what witnesses told committees. They are not findings of any Auditor-General, and speakers\u2019 claims have not been verified.',
        'Some extracts are short, so a summary can only reflect that part of a speech.',
        `Records marked Proof come from uncorrected transcripts, and the wording can change. That includes ${cthProofs} of the ${cthRecords.length} Commonwealth chamber records: when scanned, ParlInfo still held the proof version of every sitting day since February 2026${cthcRecords.length ? `, and ${cthcRecords.filter((r) => r.st === 'proof').length} of the ${cthcRecords.length} committee records come from proof transcripts` : ''}.`,
      ],
    },
    {
      title: 'What is not covered',
      items: [
        `Anything before ${longDate(WINDOW.from)} or after ${longDate(WINDOW.to)}.`,
        'Commonwealth committees: hearings held in private (in camera), which are not published, and committee documents other than Hansard, such as submissions and answers to questions on notice.',
        'WA and SA rely on those parliaments\u2019 own search engines to find debates, so a miss is still possible there. The other seven parliaments were read in full.',
        'November 2026 is blank for Victoria and the ACT because neither parliament sat that month.',
        'Tasmania: when scanned on 9 December 2026, the Parliament\u2019s search had no Legislative Council transcript for 25 or 26 November 2026, and only a short preliminary one for 27 November. It could not be confirmed whether the Council sat on 25 or 26 November.',
        'Tasmania: a search for 6 May 2026 returned no transcript, and it could not be confirmed whether the House sat that day.',
        'Tasmania: the House of Assembly transcript for 5 November 2025 could not be read. Parliament\u2019s search holds a copy of the 2 December transcript under that date, so it was left out.',
        'New Zealand, and the committee hearings of the states and territories unless a parliament publishes them in its Hansard, as SA, WA and Tasmania do for Estimates.',
      ],
    },
  ],
  footer: 'Built from public parliamentary records. Hansard text remains the copyright of each parliament; follow the links for the authoritative record.',
  gists,
  records,
};

const fragment = fs.readFileSync(path.join(__dirname, 'app.fragment.html'), 'utf8');
const json = JSON.stringify(payload).replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--');
const page = addVersionTab(fragment.replace('/*__DATA__*/', () => json), versions, rows);
const [head, body] = page.split('<!--BODY-->');

const standalone = `<!doctype html>\n<html lang="en-AU">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n${head}</head>\n<body>${body}</body>\n</html>\n`;
fs.writeFileSync(path.join(ROOT, 'HansardsV2.html'), standalone);
const dist = path.join(__dirname, 'dist');
fs.mkdirSync(dist, { recursive: true });
fs.writeFileSync(path.join(dist, 'artifact.html'), head + body);

const missing = records.filter((r) => !r.sum).length;
console.log(`HansardsV2.html ${(standalone.length / 1024 / 1024).toFixed(2)} MB; ${records.length} records; ${totalMentions} mentions; ${Object.keys(gists).length} debate gists; ${missing} records without a summary`);

// dist/hansards-v2.html: the version 2 page with party sentiment, from data/sentiment/*.json and hansards.fragment.html.
// Those labels stop at version 2 (they were replaced by the stance on the office), so this page is no longer rebuilt
// once a parliament without them, such as the Commonwealth, is in META.
const SENTIMENT = path.join(DATA, 'sentiment');
if (META.every((m) => fs.existsSync(path.join(SENTIMENT, `${m.code}.json`)))) {
  const sentiment = Object.fromEntries(META.map((m) => [m.code, JSON.parse(fs.readFileSync(path.join(SENTIMENT, `${m.code}.json`), 'utf8'))]));
  const labelled = records.map((r) => {
    const it = sentiment[r.j].items[r.id];
    const out = { ...r, sn: it.s };
    if (it.who) out.who = it.who;
    if (it.what) out.what = it.what;
    return out;
  });
  const count = (value) => labelled.filter((r) => r.sn === value).length;
  const share = (n) => Math.round((n / labelled.length) * 100);
  const nationalFile = path.join(SENTIMENT, 'national.json');
  const national = fs.existsSync(nationalFile) ? JSON.parse(fs.readFileSync(nationalFile, 'utf8')) : { attack: [], praise: [] };
  // A national theme gathers jurisdiction themes by label, so every number and record behind it stays traceable.
  const gather = (side) => (national[side] || []).map((t) => {
    const ids = new Set();
    for (const [code, labels] of Object.entries(t.from)) {
      for (const label of labels) {
        const source = sentiment[code].themes[side].find((x) => x.label === label);
        if (!source) throw new Error(`national ${side} theme "${t.label}" names a theme ${code} doesn't have: ${label}`);
        source.ids.forEach((id) => ids.add(id));
      }
    }
    return { label: t.label, note: t.note, jur: Object.keys(t.from), ids: [...ids] };
  });
  const agreementFile = path.join(SENTIMENT, 'agreement.json');
  const agreement = fs.existsSync(agreementFile) ? JSON.parse(fs.readFileSync(agreementFile, 'utf8')) : null;
  const sentimentPayload = {
    ...payload,
    lede: `Every mention of an Auditor-General or audit office in the Hansard of ${WHERE} from ${PERIOD}, summarised, marked as attack, praise or neutral, and linked back to the original record.`,
    methodSub: `${payload.methodSub} Sentiment labels cover all ${labelled.length.toLocaleString('en-AU')} contributions: ${share(count('attack'))}% attack, ${share(count('praise'))}% praise and ${share(count('neutral'))}% neutral.`,
    notes: [
      {
        title: 'How sentiment was worked out',
        items: [
          'AI read each contribution’s Hansard extract against a written rulebook (scanner/SENTIMENT.md) and asked one question: what is the member using the reference to the Auditor-General or audit office for?',
          'Red means used to attack the government or another party. Blue means used to praise the government or another party. Grey means neither, which includes tabling, procedure, plain questions, and bad or good news reported without blame or credit.',
          'Red doesn’t mean the Auditor-General is being criticised, and blue doesn’t mean the Auditor-General is being praised. Every red or blue record also names its target, so those cases can be seen separately.',
          ...(agreement ? [agreement.note] : []),
          'Only the sentences around the mention were judged, not the whole speech. Some extracts are short, so a label can only reflect that part of a speech.',
          'Labels record how a member used the reference. They don’t say whether the member was right, and they aren’t the view of any Auditor-General’s office.',
          'Small groups swing easily, so compare jurisdictions and months with care. The Northern Territory has only 23 contributions.',
        ],
      },
      ...payload.notes,
    ],
    sentiment: {
      national: { attack: gather('attack'), praise: gather('praise') },
      jurisdictions: Object.fromEntries(META.map((m) => [m.code, sentiment[m.code].themes])),
    },
    records: labelled,
  };
  const [sentHead, sentBody] = addVersionTab(fs.readFileSync(path.join(__dirname, 'hansards.fragment.html'), 'utf8')
    .replace('/*__FONTS__*/', () => fs.readFileSync(path.join(__dirname, 'fonts.embed.css'), 'utf8'))
    .replace('/*__DATA__*/', () => JSON.stringify(sentimentPayload).replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--')), versions, rows)
    .split('<!--BODY-->');
  const sentPage = `<!doctype html>\n<html lang="en-AU">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n${sentHead}</head>\n<body>${sentBody}</body>\n</html>\n`;
  fs.writeFileSync(path.join(dist, 'hansards-v2.html'), sentPage);
  const onAg = (side) => labelled.filter((r) => r.sn === side && r.who === 'auditor-general').length;
  console.log(`dist/hansards-v2.html ${(sentPage.length / 1024 / 1024).toFixed(2)} MB; ${share(count('attack'))}% attack, ${share(count('praise'))}% praise, ${share(count('neutral'))}% neutral; Auditor-General attacked in ${onAg('attack')} and praised in ${onAg('praise')}`);
} else {
  console.log('dist/hansards-v2.html not rebuilt: party sentiment labels stop at version 2');
}

// Hansards_with_sentiment_analysis.html: version 2 with each contribution's stance towards the Auditor-General and
// their office (attack, support or neutral), from data/stance/*.json and stance.fragment.html. Rules are in STANCE.md.
const STANCE = path.join(DATA, 'stance');
if (META.every((m) => fs.existsSync(path.join(STANCE, `${m.code}.json`)))) {
  const ABOUT = { findings: 'Findings and reports', independence: 'Independence', powers: 'Powers and role', resources: 'Funding and resources', conduct: 'Conduct and competence', general: 'The office in general' };
  const stance = Object.fromEntries(META.map((m) => [m.code, JSON.parse(fs.readFileSync(path.join(STANCE, `${m.code}.json`), 'utf8')).items]));
  // The template keeps the sentiment page's keys: "praise" is shown as Support, and "who" holds what about the office.
  const labelled = records.map((r) => {
    const it = stance[r.j][r.id];
    if (!it) throw new Error(`no stance label for ${r.id}`);
    const out = { ...r, sn: it.s === 'support' ? 'praise' : it.s };
    if (it.about) out.who = it.about;
    if (it.why) out.what = it.why;
    return out;
  });
  const n = (side) => labelled.filter((r) => r.sn === side).length;
  const share = (k) => Math.round((k / labelled.length) * 100);
  // Themes group each side's contributions by what about the office is at issue, so every number stays traceable.
  const themesOf = (rs0) => Object.fromEntries(['attack', 'praise'].map((side) => [side, Object.keys(ABOUT).map((key) => {
    const rs = rs0.filter((r) => r.sn === side && r.who === key);
    if (!rs.length) return null;
    return { label: ABOUT[key], note: `${rs.length === 1 ? 'One contribution' : `${rs.length} contributions`}. For example: ${rs[0].what}`, jur: META.map((m) => m.code).filter((code) => rs.some((r) => r.j === code)), ids: rs.map((r) => r.id) };
  }).filter(Boolean).sort((a, b) => b.ids.length - a.ids.length)]));
  const agreementFile = path.join(STANCE, 'agreement.json');
  const stanceAgreement = fs.existsSync(agreementFile) ? JSON.parse(fs.readFileSync(agreementFile, 'utf8')) : null;
  const stancePayload = {
    ...payload,
    lede: `Every mention of an Auditor-General or audit office in the Hansard of ${WHERE} from ${PERIOD}, summarised, marked as attacking, supporting or neutral towards the Auditor-General and their office, and linked back to the original record.`,
    methodSub: `${payload.methodSub} Stance labels cover all ${labelled.length.toLocaleString('en-AU')} contributions: ${n('attack')} attack the office, ${n('praise')} support it and ${n('neutral').toLocaleString('en-AU')} are neutral.`,
    notes: [
      {
        title: 'How the stance on the office was worked out',
        items: [
          'AI read each contribution’s Hansard extract against a written rulebook (scanner/STANCE.md) and asked one question: does it attack, support, or stay neutral towards the Auditor-General or audit office itself?',
          'Red means it attacks, dismisses or undermines the office, for example by disputing a finding or questioning its independence. Blue means it supports, defends or praises the office, for example by defending its independence or objecting to a funding cut.',
          'Citing a finding to make a case about the government is neutral. Support needs words about the office itself, so most contributions are neutral.',
          ...(stanceAgreement ? [stanceAgreement.note] : []),
          ...(fresh.length ? [`The ${fresh.length.toLocaleString('en-AU')} contributions added in versions 3.0 and 3.1 were labelled by the same rulebook. A second AI reader then checked each label against its extract, and the differences were settled the same way.`, 'At committee hearings, the Auditor-General or audit office staff speaking about their own work are neutral: the labels measure how others treat the office.'] : []),
          'Only the sentences around the mention were judged, not the whole speech, so a label can only reflect that part of a speech.',
          'Labels record what speakers said about the office. They don’t say whether the speaker was right, and they aren’t the view of any Auditor-General’s office.',
        ],
      },
      ...payload.notes,
    ],
    sentiment: { national: themesOf(labelled), jurisdictions: Object.fromEntries(META.map((m) => [m.code, themesOf(labelled.filter((r) => r.j === m.code))])) },
    records: labelled,
  };
  const versionFile = path.join(STANCE, 'version.json');
  const stanceVersions = newestFirst(fs.existsSync(versionFile) ? [JSON.parse(fs.readFileSync(versionFile, 'utf8')), ...versions] : versions);
  const [stHead, stBody] = addVersionTab(fs.readFileSync(path.join(__dirname, 'stance.fragment.html'), 'utf8')
    .replace('/*__FONTS__*/', () => fs.readFileSync(path.join(__dirname, 'fonts.embed.css'), 'utf8'))
    .replace('/*__DATA__*/', () => JSON.stringify(stancePayload).replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--')), stanceVersions, rows)
    .split('<!--BODY-->');
  const stPage = `<!doctype html>\n<html lang="en-AU">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n${stHead}</head>\n<body>${stBody}</body>\n</html>\n`;
  fs.writeFileSync(path.join(ROOT, 'Hansards_with_sentiment_analysis.html'), stPage);
  console.log(`Hansards_with_sentiment_analysis.html ${(stPage.length / 1024 / 1024).toFixed(2)} MB; ${n('attack')} attack, ${n('praise')} support, ${n('neutral')} neutral`);
} else {
  console.warn('Hansards_with_sentiment_analysis.html not built: stance labels are not finished for every jurisdiction');
}

// Hansards_with_impact.html: version 2 with an Impact tab (impact_tab.js), from data/impact/*.json. Rules are in IMPACT.md:
// what members said changed because of an audit office's work, each item quoted word for word from its Hansard extract.
const IMPACT = path.join(DATA, 'impact');
if (META.every((m) => fs.existsSync(path.join(IMPACT, `${m.code}.json`)))) {
  const { addImpactTab } = require('./impact_tab');
  const OFFICES = {
    CTH: 'Australian National Audit Office',
    NSW: 'Audit Office of New South Wales',
    VIC: 'Victorian Auditor-General’s Office',
    QLD: 'Queensland Audit Office',
    WA: 'Office of the Auditor General Western Australia',
    SA: 'Audit Office of South Australia',
    TAS: 'Tasmanian Audit Office',
    ACT: 'ACT Audit Office',
    NT: 'Northern Territory Auditor-General’s Office',
  };
  const labels = Object.assign({}, ...META.map((m) => JSON.parse(fs.readFileSync(path.join(IMPACT, `${m.code}.json`), 'utf8')).items));
  const unlabelled = records.filter((r) => !labels[r.id]);
  if (unlabelled.length) throw new Error(`no impact label for ${unlabelled[0].id}`);
  const items = Object.fromEntries(records.filter((r) => labels[r.id].t !== 'none').map((r) => [r.id, labels[r.id]]));
  const freshImpacts = fresh.filter((r) => items[r.id]).length;
  const reviewFile = path.join(IMPACT, 'review', 'summary.json');
  const review = fs.existsSync(reviewFile) ? JSON.parse(fs.readFileSync(reviewFile, 'utf8')) : null;
  const impactPayload = {
    ...payload,
    notes: [
      {
        title: 'How impacts were found',
        items: [
          'AI read each contribution’s Hansard extract against a written rulebook (scanner/IMPACT.md) and asked one question: does it say an audit office’s work changed something, or is changing it?',
          'An impact is a bill or law, money, a change to a policy, program or practice, recommendations accepted, or further scrutiny such as an inquiry, referral or committee follow-up. Speakers saying recommendations haven’t been acted on are shown separately.',
          'Every impact quotes its extract word for word, and a script checked each quote against the extract.',
          ...(review ? [review.note] : []),
          ...(fresh.length ? [`The ${fresh.length.toLocaleString('en-AU')} contributions added in versions 3.0 and 3.1 were read the same way, and a second AI reader checked each label and quote against its extract. ${freshImpacts} of them have an impact label, which brings the total to ${Object.keys(items).length}.`, 'At Commonwealth committee hearings, witnesses’ claims count as well as members’, including public servants and audit office staff saying recommendations were or weren’t acted on.'] : []),
          'Contributions in the same debate that describe the same kind of impact are counted once.',
          'Impacts are speakers’ claims in debate or evidence, not verified outcomes. They aren’t any office’s own measure of its impact, such as recommendations implemented or financial benefits in an annual report. A change described without naming an Auditor-General or audit office isn’t covered.',
        ],
      },
      ...payload.notes,
    ],
    impact: { offices: OFFICES, items },
  };
  const versionFile = path.join(IMPACT, 'version.json');
  const impactVersions = newestFirst(fs.existsSync(versionFile) ? [JSON.parse(fs.readFileSync(versionFile, 'utf8')), ...versions] : versions);
  const impactJson = JSON.stringify(impactPayload).replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--');
  const impactFragment = fragment.replace('<title>Auditor-General in Hansard</title>', '<title>Auditor-General in Hansard: impact of audit offices</title>');
  const [imHead, imBody] = addImpactTab(addVersionTab(impactFragment.replace('/*__DATA__*/', () => impactJson), impactVersions, rows)).split('<!--BODY-->');
  const imPage = `<!doctype html>\n<html lang="en-AU">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n${imHead}</head>\n<body>${imBody}</body>\n</html>\n`;
  fs.writeFileSync(path.join(ROOT, 'Hansards_with_impact.html'), imPage);
  const kinds = Object.values(items).reduce((m, it) => ({ ...m, [it.t]: (m[it.t] || 0) + 1 }), {});
  console.log(`Hansards_with_impact.html ${(imPage.length / 1024 / 1024).toFixed(2)} MB; ${Object.keys(items).length} contributions with an impact label: ${Object.entries(kinds).map(([k, v]) => `${k} ${v}`).join(', ')}`);
} else {
  console.warn('Hansards_with_impact.html not built: impact labels are not finished for every jurisdiction');
}
