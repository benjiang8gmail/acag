// WA and SA Hansard sites only answer a real browser. Paste this into the browser console on the site's search page:
//   WA: https://www.parliament.wa.gov.au/hansard/search        SA: https://hansardsearch.parliament.sa.gov.au/search
// It reads one page at a time, then posts the results to scanner/receiver.js (node scanner/receiver.js 8767), which
// writes wa.json or sa.json to data/raw (or to HANSARD_RAW). Stop if the site shows a CAPTCHA: don't try to get around it.
// Progress is in window.__scan while it runs. When it finishes, the page moves to the receiver's "saved" message.
(async () => {
  const isWA = location.hostname.includes('parliament.wa.gov.au');
  const prefix = isWA ? '/hansard' : '';
  const name = isWA ? 'wa.json' : 'sa.json';
  // The window to scan. Set window.HANSARD_START and window.HANSARD_END first to scan part of it, such as one new month.
  const startDate = window.HANSARD_START || '1/11/2025';
  const endDate = window.HANSARD_END || '30/11/2026';
  const queries = ['"Auditor-General"', '"Auditor General"', 'Auditor', 'Auditors', '"Audit Office"'];

  // AG is the version 1.0 phrase. Version 2 also counts an audit office named in full or by abbreviation.
  const AG = /\bauditors?[\s ]*[-‐‑‒–—]?[\s ]*generals?\b/gi;
  const RE = new RegExp(`${AG.source}|\\b(?<!internal[\\s\\u00a0]+)audit[\\s\\u00a0]+office\\b|\\b(?:VAGO|QAO|ANAO)\\b`, 'i');
  const REG = new RegExp(RE.source, 'gi');
  const clean = (s) => String(s || '').replace(/[ \s]+/g, ' ').trim();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const parser = new DOMParser();
  const rows = new Map();
  const scan = (window.__scan = { state: 'searching', pages: 0, done: 0, failed: 0, records: 0, log: [] });

  for (const q of queries) {
    for (let page = 1; page < 60; page++) {
      const url = `${prefix}/search/results?query=${encodeURIComponent(q)}&startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}&pagesize=100&orderby=date&orderByDir=desc&page=${page}`;
      const res = await fetch(url);
      if (!res.ok) { scan.log.push(`search ${q} page ${page}: HTTP ${res.status}`); break; }
      const doc = parser.parseFromString(await res.text(), 'text/html');
      const links = isWA
        ? [...doc.querySelectorAll('.table-row .search-results-subject a')].filter((a) => /\/daily\//.test(a.getAttribute('href')))
        : [...doc.querySelectorAll('h2 a[href*="/daily/"]')];
      if (!links.length) break;
      for (const a of links) {
        const m = a.getAttribute('href').match(/\/daily\/([a-z]+)\/(\d{4}-\d{2}-\d{2})\/(\d+)/);
        if (!m) continue;
        const key = prefix + m[0];
        if (rows.has(key)) continue;
        const holder = isWA ? a.closest('.table-row') : a.closest('.row') || a.parentElement.parentElement;
        const cell = (c) => clean((holder.querySelector(c) || {}).textContent);
        rows.set(key, isWA
          ? { path: key, house: m[1], date: m[2], heading: clean(a.textContent), type: cell('.search-results-type'), chamber: cell('.search-results-house'), members: cell('.search-results-members'), tags: [...holder.querySelectorAll('.search-results-tags a')].map((t) => clean(t.textContent)) }
          : { path: key, house: m[1], date: m[2], heading: clean(a.textContent), tags: [...holder.querySelectorAll('.search-result-tag')].map((t) => clean(t.textContent)) });
      }
      if (links.length < 90) break;
      await sleep(300);
    }
    scan.log.push(`${q}: ${rows.size} debate pages so far`);
    console.log(`${q}: ${rows.size} debate pages so far`);
  }

  scan.state = 'reading';
  scan.pages = rows.size;
  const records = [];
  for (const row of rows.values()) {
    const res = await fetch(row.path);
    scan.done++;
    if (!res.ok) { scan.failed++; scan.log.push(`${row.path}: HTTP ${res.status}`); continue; }
    const doc = parser.parseFromString(await res.text(), 'text/html');
    const root = doc.querySelector('.HpsHansard') || doc.body;
    const subject = clean((root.querySelector('.HpsSubjectHeading') || {}).textContent);
    const ps = [...root.querySelectorAll('p')];
    let speaker = null;
    let sub = null;
    const groups = new Map();
    ps.forEach((p, i) => {
      const sh = p.querySelector('.HpsSubproceedingHeading');
      if (sh) sub = clean(sh.textContent);
      const by = p.querySelector('.HpsByToc') || p.querySelector('.HpsBy');
      if (by) speaker = clean(by.textContent).replace(/:$/, '');
      const text = clean(p.textContent);
      if (!RE.test(text)) return;
      const key = (speaker || '').replace(/\s*\(.*$/, '') || '(no speaker)';
      if (!groups.has(key)) groups.set(key, { speakerRaw: speaker, anchor: p.id, sub, mentions: 0, ag: 0, idx: new Set() });
      const g = groups.get(key);
      g.mentions += (text.match(REG) || []).length;
      g.ag += (text.match(AG) || []).length;
      g.idx.add(i - 1).add(i).add(i + 1);
      // A witness's name can sit on its own line, with their words in the next paragraph.
      if (ps[i + 1] && /^[^.?!]{2,70}:$/.test(clean(ps[i + 1].textContent))) g.idx.add(i + 2);
    });
    for (const { idx, ...g } of groups.values()) {
      // Mark every jump, so an extract never reads as if paragraphs that aren't adjacent follow each other.
      const parts = [];
      const seen = new Set();
      let last = null;
      for (const k of [...idx].filter((n) => n >= 0 && n < ps.length).sort((a, b) => a - b)) {
        const t = clean(ps[k].textContent);
        if (!t || seen.has(t)) continue;
        seen.add(t);
        if (last !== null && k > last + 1) parts.push('…');
        parts.push(t);
        last = k;
      }
      records.push({ ...row, subject, ...g, parts });
    }
    scan.records = records.length;
    if (scan.done % 25 === 0) console.log(`${scan.done} of ${rows.size} debate pages read`);
    await sleep(150);
  }

  scan.state = 'saving';
  scan.mentions = records.reduce((n, r) => n + r.mentions, 0);
  console.log(`${records.length} contributions from ${rows.size} debate pages (${scan.failed} failed); saving`);
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = `http://127.0.0.1:8767/${name}`;
  form.enctype = 'application/x-www-form-urlencoded';
  const field = document.createElement('textarea');
  field.name = 'payload';
  field.value = JSON.stringify(records);
  form.appendChild(field);
  document.body.appendChild(form);
  form.submit();
})().catch((e) => { (window.__scan ||= { log: [] }).state = `error: ${e.message}`; });
