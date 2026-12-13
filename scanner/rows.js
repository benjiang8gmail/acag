// Helpers shared by merge.js (a full scan) and add_records.js (a new month or parliament): they turn raw scan
// results into dashboard records the same way, so old and new records are built alike.
const { clean, excerpt } = require('./common');

// Merged excerpts can overlap and repeat a long block of a speech. Genuine repeats in Hansard are far shorter.
function dropRepeats(text, min = 200) {
  let s = text;
  for (;;) {
    let at = null;
    for (let i = 0; i + min <= s.length && !at; i += 20) {
      const j = s.indexOf(s.slice(i, i + min), i + min);
      if (j >= 0) at = [i, j];
    }
    if (!at) return s.replace(/…(\s*…)+/g, '…');
    let [i, j] = at;
    while (i > 0 && s[i - 1] === s[j - 1]) { i--; j--; }
    let len = 0;
    while (j + len < s.length && i + len < j && s[i + len] === s[j + len]) len++;
    // Cut on word boundaries, so a word the two copies happen to share survives whole.
    while (len > 0 && /\S/.test(s[j - 1])) { j++; len--; }
    while (len > 0 && j + len < s.length && /\S/.test(s[j + len]) && /\S/.test(s[j + len - 1])) len--;
    s = (s.slice(0, j) + s.slice(j + len)).replace(/\s+/g, ' ').trim();
  }
}

function displayName(raw) {
  if (!raw) return null;
  const s = clean(String(raw)).replace(/[:\s]+$/, '').replace(/\s*\(.*$/, '').replace(/\s+(replied|interjected|interjecting)$/i, '');
  const cap = (w) => w.toLowerCase().replace(/(^|[-'\u2019])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/^Mc([a-z])/, (_, c) => 'Mc' + c.toUpperCase()).replace(/^Mac([a-z])(?=[a-z]{3})/, (_, c) => 'Mac' + c.toUpperCase());
  return s
    .split(' ')
    .map((w, i, all) => {
      if (/^(Mc|Mac)[A-Z]{2,}$/.test(w)) return cap(w); // "McGIRR" becomes "McGirr".
      if (/[a-z]/.test(w)) return w; // Already mixed case: "Ron", "de".
      if (/^(DI|DE|DEL|VAN|VON|LE|LA)$/.test(w) && i < all.length - 1) return cap(w); // "DI PASQUA" becomes "Di Pasqua".
      // Initials, but never the last word, which is the surname: "Mr Jason LI" becomes "Mr Jason Li".
      if (/^([A-Z]\.)+[A-Z]?\.?$/.test(w) || (/^[A-Z]{1,2}$/.test(w) && i < all.length - 1 && !/^(MR|MS|DR)$/.test(w))) return w;
      return cap(w);
    })
    .join(' ');
}

function fromBrowser(rows, jur, origin) {
  return rows.map((r) => {
    const heading = String(r.heading || '');
    const parsed = heading.match(/^(.*?)\s*\(([^()]+)\)\s*-\s*\d{1,2}\/\d{1,2}\/\d{4}\s*$/);
    const title = clean(r.subject) || (parsed ? parsed[1] : heading);
    const type = r.type || (parsed ? parsed[2] : null);
    const chamber = r.chamber || (r.tags || []).find((t) => /Assembly|Council|Estimates/.test(t)) || (r.house === 'uh' ? 'Legislative Council' : r.house === 'lh' ? (jur === 'SA' ? 'House of Assembly' : 'Legislative Assembly') : '');
    const raw = r.speakerRaw || '';
    const paren = raw.match(/\(([^()]*)\)/);
    const electorate = paren && !/^\d/.test(paren[1]) ? clean(paren[1]) : null;
    return {
      jur,
      date: r.date,
      chamber,
      title,
      proceeding: [type, r.sub].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' – '),
      speaker: raw || null,
      electorate,
      mentions: r.mentions,
      ag: r.ag ?? r.mentions,
      passage: excerpt((r.parts || []).join(' ')),
      url: `${origin}${r.path}${r.anchor ? '#' + r.anchor : ''}`,
      sourceLabel: 'Hansard debate page',
    };
  });
}

// WA question records carry the asker in the text: "372. Mr Basil Zempilas to the Minister for Mental Health".
function askerOf(r) {
  if (r.jur !== 'WA' || r.speaker) return r.speaker;
  const m = String(r.passage).match(/\b\d+\.\s+((?:Hon|Mr|Ms|Mrs|Miss|Dr)\s+[^.:;]{2,50}?)\s+to the\s+(?:Minister|Parliamentary Secretary|Premier|Treasurer|Attorney|Deputy Premier|Leader)/);
  return m ? m[1] : null;
}

module.exports = { dropRepeats, displayName, fromBrowser, askerOf };
