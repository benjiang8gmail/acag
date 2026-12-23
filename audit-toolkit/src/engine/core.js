// Shared helpers: text, numbers, dates, formatting, statistics and a seeded
// random number generator. Everything here is rules and arithmetic. There is
// no AI, no network and no DOM, so the same code runs in the page and in Node.

// ------------------------------------------------------------------- text

/** Text ready for comparing: lower case, accents, punctuation and extra spaces removed. */
AT.norm = (v) => String(v ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/&/g, ' and ').replace(/[^a-z0-9%$]+/g, ' ').trim();

/** An identifier ready for matching: trimmed, upper case, and 1001.0 read as 1001. */
AT.key = (v) => {
  let s = String(v ?? '').trim();
  if (/^-?\d+\.0+$/.test(s)) s = s.slice(0, s.indexOf('.'));
  return s.replace(/\s+/g, ' ').toUpperCase();
};

/** Split a setting such as "a, b; c" or one item per line into clean parts. */
AT.list = (v) => String(v ?? '').split(/[\n;,]+/).map((s) => s.trim()).filter(Boolean);

/** Split a setting that holds one item per line (items may contain commas). */
AT.lines = (v) => String(v ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

AT.escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const patterns = new Map();
const phrasePattern = (phrase) => {
  if (!patterns.has(phrase)) {
    const body = AT.escapeRegex(phrase.trim()).replace(/\s+/g, '\\s+').replace(/['’]/g, "['’]");
    patterns.set(phrase, body ? new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'giu') : null);
  }
  return patterns.get(phrase);
};

/** Find whole words or phrases, ignoring case and extra spaces. Returns [{ phrase, index, length }]. */
AT.findPhrases = (text, phrases) => {
  const out = [];
  if (text) for (const phrase of phrases) { const re = phrasePattern(phrase); if (re) for (const m of String(text).matchAll(re)) out.push({ phrase, index: m.index, length: m[0].length }); }
  return out.length > 1 ? out.sort((a, b) => a.index - b.index) : out;
};

AT.plural = (n, one, many) => `${AT.fmt.count(n)} ${n === 1 ? one : many ?? `${one}s`}`;

// ---------------------------------------------------------------- numbers

/**
 * Read a number the way ledgers and spreadsheets write them: thousands
 * separators, $ signs, negatives in brackets or with a trailing minus, CR and
 * DR, and percentages. Returns a number, null for a blank, or NaN when the
 * text is not a number. A lone dash or "nil" is zero.
 */
AT.parseNumber = (raw) => {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  if (typeof raw === 'boolean') return NaN;
  let s = String(raw).replace(/[\u00a0\u2007\u2009\u202f]/g, ' ').trim();
  if (!s) return null;
  if (/^(?:[-–—−]|\$\s*[-–—−]|nil)$/i.test(s)) return 0;
  if (/^(?:n\/?a|not applicable|null)$/i.test(s)) return null;
  let sign = 1, percent = false;
  const side = /(?<=[\d)\s])(cr|dr)\.?$/i.exec(s);
  if (side) { if (side[1].toLowerCase() === 'cr') sign = -sign; s = s.slice(0, side.index).trim(); }
  if (s.endsWith('%')) { percent = true; s = s.slice(0, -1).trim(); }
  const strip = () => { s = s.replace(/^(?:A\$|AU\$|AUD|\$)\s*/i, '').trim(); };
  strip();
  for (let pass = 0; pass < 2; pass++) {
    if (s.startsWith('(') && s.endsWith(')')) { sign = -sign; s = s.slice(1, -1).trim(); strip(); }
    if (/^[-–−]/.test(s)) { sign = -sign; s = s.slice(1).trim(); strip(); } else if (s.startsWith('+')) s = s.slice(1).trim();
  }
  if (/\d\s*[-−]$/.test(s)) { sign = -sign; s = s.replace(/\s*[-−]$/, ''); }
  if (s.endsWith('%')) { percent = true; s = s.slice(0, -1).trim(); }
  if (/^\d{1,3}(?:[, ]\d{3})+(?:\.\d*)?$/.test(s)) s = s.replace(/[, ]/g, '');
  if (!/^(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(s)) return NaN;
  const v = Number(s) * sign;
  return percent ? AT.round(v / 100, 12) : v === 0 ? 0 : v;
};

/** Whole cents. Half cents round away from zero on the decimal value as written. */
AT.cents = (v) => Math.round(v * 100 + (v >= 0 ? 1e-7 : -1e-7));
AT.round = (v, dp = 2) => { const f = 10 ** dp; return Math.round(v * f + (v >= 0 ? 1e-7 : -1e-7)) / f; };

/** Add up money exactly, in whole cents. */
AT.sum = (rows, get = (x) => x) => {
  let c = 0;
  for (const r of rows) { const v = get(r); if (typeof v === 'number' && Number.isFinite(v)) c += AT.cents(v); }
  return c / 100;
};

/** Are two amounts the same, within a tolerance? */
AT.near = (a, b, tolerance = 0) => Math.abs(a - b) <= tolerance + 0.0051;

AT.clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ------------------------------------------------------------------ dates
// Dates are ISO text (2026-06-30) so they sort, save and compare as they are.

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

AT.iso = (y, m, d) => {
  if (!(y >= 1800 && y <= 2300 && m >= 1 && m <= 12 && d >= 1 && d <= AT.daysInMonth(y, m))) return false;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};
AT.daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
AT.dayNo = (iso) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000);
AT.isoDay = (n) => new Date(n * 86400000).toISOString().slice(0, 10);
AT.addDays = (iso, n) => AT.isoDay(AT.dayNo(iso) + n);
AT.daysBetween = (a, b) => AT.dayNo(b) - AT.dayNo(a);
AT.weekday = (iso) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).getUTCDay();   // 0 is Sunday
AT.addMonths = (iso, n) => {
  const t = +iso.slice(0, 4) * 12 + (+iso.slice(5, 7) - 1) + n, y = Math.floor(t / 12), m = (t % 12 + 12) % 12 + 1;
  return AT.iso(y, m, Math.min(+iso.slice(8, 10), AT.daysInMonth(y, m)));
};
/** Months from a to b, with part months as a fraction. */
AT.monthsBetween = (a, b) => {
  const whole = (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
  return whole + (+b.slice(8, 10) - +a.slice(8, 10)) / 31;
};
AT.isMonthEnd = (iso) => +iso.slice(8, 10) === AT.daysInMonth(+iso.slice(0, 4), +iso.slice(5, 7));
/** The first day of the year that ends on the balance date. */
AT.yearStart = (balance) => AT.addDays(AT.isMonthEnd(balance) ? AT.monthEnd(AT.addMonths(balance, -12)) : AT.addMonths(balance, -12), 1);
AT.monthEnd = (iso) => AT.iso(+iso.slice(0, 4), +iso.slice(5, 7), AT.daysInMonth(+iso.slice(0, 4), +iso.slice(5, 7)));
/** The same balance date in another year (30 June 2026 less 1 is 30 June 2025). */
AT.shiftYear = (balance, n) => (AT.isMonthEnd(balance) ? AT.monthEnd(AT.addMonths(AT.monthEnd(balance).slice(0, 8) + '01', 12 * n)) : AT.addMonths(balance, 12 * n));

const fullYear = (y) => (y.length === 2 ? (+y < 70 ? 2000 + +y : 1900 + +y) : +y);

/** An Excel day number as a date, with the time when there is one. */
AT.fromSerial = (serial, date1904 = false) => {
  const days = serial + (date1904 ? 1462 : 0);
  if (!(days >= 1 && days < 200000)) return false;
  const d = new Date(Math.round((days - 25569) * 86400) * 1000).toISOString();
  return Number.isInteger(serial) ? d.slice(0, 10) : d.slice(0, 16);
};

/**
 * Read a date. Returns ISO text (with THH:MM when a time was given and
 * wantTime is true), null for a blank, or false when it is not a date.
 * order is 'dmy' (Australian, the default) or 'mdy'.
 */
AT.parseDate = (raw, order = 'dmy', wantTime = false) => {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'number') {
    if (raw >= 19000101 && raw <= 22001231 && Number.isInteger(raw)) return AT.iso(Math.floor(raw / 10000), Math.floor(raw / 100) % 100, raw % 100);
    if (!(raw >= 10000 && raw <= 80000)) return false;
    const v = AT.fromSerial(raw);
    return v && (wantTime ? v : v.slice(0, 10));
  }
  let s = String(raw).replace(/\u00a0/g, ' ').trim();
  if (!s || /^(?:[-–—]|n\/?a|nil)$/i.test(s)) return null;
  s = s.replace(/^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\s+/i, '');
  let date = false, m, rest = '';
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(s))) date = AT.iso(+m[1], +m[2], +m[3]);
  else if ((m = /^((?:19|20|21)\d{2})(\d{2})(\d{2})(?!\d)/.exec(s))) date = AT.iso(+m[1], +m[2], +m[3]);
  else if ((m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4}|\d{2})(?!\d)/.exec(s))) {
    date = order === 'mdy' ? AT.iso(fullYear(m[3]), +m[1], +m[2]) : AT.iso(fullYear(m[3]), +m[2], +m[1]);
  } else if ((m = /^(\d{1,2})(?:st|nd|rd|th)?[-/ ]?([a-z]{3,9})\.?,?[-/ ]?(\d{4}|\d{2})(?!\d)/i.exec(s))) {
    const mm = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (mm >= 0 && MONTH_NAMES[mm].toLowerCase().startsWith(m[2].toLowerCase().replace(/^sept$/, 'sep'))) date = AT.iso(fullYear(m[3]), mm + 1, +m[1]);
  } else if ((m = /^([a-z]{3,9})\.?[- ](\d{1,2})(?:st|nd|rd|th)?,?[- ](\d{4})(?!\d)/i.exec(s))) {
    const mm = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    if (mm >= 0) date = AT.iso(+m[3], mm + 1, +m[2]);
  } else if (/^\d{5}(?:\.\d+)?$/.test(s)) return AT.parseDate(Number(s), order, wantTime);
  if (!date) return false;
  if (!wantTime) return date;
  rest = s.slice(m[0].length);
  const t = /(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s*(am|pm)?/i.exec(rest);
  if (!t) return date;
  let h = +t[1];
  if (t[3]) h = h % 12 + (t[3].toLowerCase() === 'pm' ? 12 : 0);
  if (h > 23 || +t[2] > 59) return date;
  return `${date}T${String(h).padStart(2, '0')}:${t[2]}`;
};

/**
 * Work out whether a column of dates is day first or month first. Only dates
 * that can be read one way are evidence: 25/06/2026 must be day first.
 */
AT.dateOrder = (values) => {
  let dmy = 0, mdy = 0;
  for (const v of values) {
    const m = /^\s*(\d{1,2})[-/. ](\d{1,2})[-/. ](?:\d{4}|\d{2})(?!\d)/.exec(String(v ?? ''));
    if (!m) continue;
    if (+m[1] > 12 && +m[2] <= 12) dmy++;
    else if (+m[2] > 12 && +m[1] <= 12) mdy++;
  }
  return { order: mdy > 0 && dmy === 0 ? 'mdy' : 'dmy', mixed: mdy > 0 && dmy > 0, dmy, mdy };
};

/** Easter Sunday (Gregorian calendar, Butcher's method). */
AT.easter = (y) => {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return AT.iso(y, Math.floor((h + l - 7 * m + 114) / 31), (h + l - 7 * m + 114) % 31 + 1);
};

/**
 * Statewide Victorian public holidays that can be worked out by rule, as they
 * have been since 2017. The Friday before the AFL Grand Final has no rule, so
 * it is a setting instead.
 */
AT.vicHolidays = (y) => {
  const nth = (month, weekday, n) => { let d = AT.iso(y, month, 1); while (AT.weekday(d) !== weekday) d = AT.addDays(d, 1); return AT.addDays(d, 7 * (n - 1)); };
  const easter = AT.easter(y), out = new Map();
  const add = (d, name) => { if (!out.has(d)) out.set(d, name); };
  const observed = (d, name) => { add(d, name); const w = AT.weekday(d); if (w === 6) add(AT.addDays(d, 2), `${name} (observed)`); if (w === 0) add(AT.addDays(d, 1), `${name} (observed)`); };
  observed(AT.iso(y, 1, 1), 'New Year’s Day');
  const australia = AT.iso(y, 1, 26), aw = AT.weekday(australia);
  add(aw === 6 ? AT.addDays(australia, 2) : aw === 0 ? AT.addDays(australia, 1) : australia, 'Australia Day');
  add(nth(3, 1, 2), 'Labour Day');
  add(AT.addDays(easter, -2), 'Good Friday');
  add(AT.addDays(easter, -1), 'Saturday before Easter Sunday');
  add(easter, 'Easter Sunday');
  add(AT.addDays(easter, 1), 'Easter Monday');
  add(AT.iso(y, 4, 25), 'Anzac Day');
  add(nth(6, 1, 2), 'King’s Birthday');
  add(nth(11, 2, 1), 'Melbourne Cup Day');
  const christmas = AT.iso(y, 12, 25), cw = AT.weekday(christmas);
  add(christmas, 'Christmas Day');
  add(AT.addDays(christmas, 1), 'Boxing Day');
  if (cw === 6) { add(AT.addDays(christmas, 2), 'Christmas Day (observed)'); add(AT.addDays(christmas, 3), 'Boxing Day (observed)'); }
  if (cw === 0) add(AT.addDays(christmas, 2), 'Christmas Day (observed)');
  if (cw === 5) add(AT.addDays(christmas, 3), 'Boxing Day (observed)');
  return out;
};

/** Today on this computer's clock. */
AT.today = () => { const d = new Date(); return AT.iso(d.getFullYear(), d.getMonth() + 1, d.getDate()); };
AT.nowTime = () => { const d = new Date(); return `${AT.today()}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** The financial year a balance date closes: 2025–26 for 30 June 2026, 2025 for 31 December 2025. */
AT.yearLabel = (balance) => {
  const y = +balance.slice(0, 4);
  return balance.slice(5, 7) === '12' ? String(y) : `${y - 1}–${String(y).slice(2)}`;
};

// ------------------------------------------------------------- formatting

const group = (s) => s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const fixed = (v, dp) => { const [i, d] = Math.abs(AT.round(v, dp)).toFixed(dp).split('.'); return group(i) + (d ? `.${d}` : ''); };
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const signed = (v, dp, text) => (AT.round(v, dp) < 0 ? `−${text}` : text);

AT.fmt = {
  count: (v) => (isNum(v) ? signed(v, 0, fixed(v, 0)) : '—'),
  number: (v, dp) => (isNum(v) ? signed(v, dp ?? 4, dp == null ? group(String(Math.abs(AT.round(v, 4))).split('.')[0]) + (String(Math.abs(AT.round(v, 4))).split('.')[1] ? `.${String(Math.abs(AT.round(v, 4))).split('.')[1]}` : '') : fixed(v, dp)) : '—'),
  money: (v, dp = 0) => (isNum(v) ? signed(v, dp, `$${fixed(v, dp)}`) : '—'),
  moneyShort: (v) => {
    if (!isNum(v)) return '—';
    const a = Math.abs(v), s = a >= 999.5e6 ? `$${fixed(a / 1e9, 2)}b` : a >= 999.5e3 ? `$${fixed(a / 1e6, a >= 99.95e6 ? 0 : 1)}m` : a >= 9999.5 ? `$${fixed(a / 1e3, 0)}k` : `$${fixed(a, 0)}`;
    return v < 0 ? `−${s}` : s;
  },
  pct: (v, dp = 1) => (isNum(v) ? signed(v * 100, dp, `${fixed(v * 100, dp)}%`) : '—'),
  /** A rate someone set or a file gives, in full, so a reviewer can repeat the calculation: 4.844%. */
  rate: (v) => (isNum(v) ? `${AT.fmt.number(v * 100)}%` : '—'),
  date: (iso) => (iso ? `${+iso.slice(8, 10)} ${MONTH_NAMES[+iso.slice(5, 7) - 1].slice(0, 3)} ${iso.slice(0, 4)}` : '—'),
  longDate: (iso) => (iso ? `${+iso.slice(8, 10)} ${MONTH_NAMES[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}` : '—'),
  dateTime: (iso) => (iso ? `${AT.fmt.date(iso)}${iso.length > 10 ? ` ${iso.slice(11, 16)}` : ''}` : '—'),
};

/** Show a value by its column type, for tables, exports and messages. */
AT.show = (v, type, dp) => {
  if (v == null || v === '') return '—';
  switch (type) {
    case 'money': return AT.fmt.money(v, dp ?? 0);
    case 'money2': return AT.fmt.money(v, 2);
    case 'count': return AT.fmt.count(v);
    case 'number': return AT.fmt.number(v, dp);
    case 'pct': return AT.fmt.pct(v, dp ?? 1);
    case 'date': return AT.fmt.date(v);
    case 'datetime': return AT.fmt.dateTime(v);
    default: return String(v);
  }
};

// ------------------------------------------------------- grouping, statistics

/** The largest value in a list of any length, or null when it has none. */
AT.largest = (rows, get = (x) => x) => { let best = null; for (const r of rows) { const v = get(r); if (v != null && (best == null || v > best)) best = v; } return best; };

/** Group rows by a key: Map of key to rows, in the order the keys appear. */
AT.group = (rows, get) => {
  const map = new Map();
  for (const r of rows) { const k = get(r); const g = map.get(k); if (g) g.push(r); else map.set(k, [r]); }
  return map;
};

AT.median = (values) => {
  const v = values.filter(isNum).sort((a, b) => a - b), n = v.length;
  return n ? (n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2) : null;
};

/** Median absolute deviation: a spread that one extreme value can't move. */
AT.mad = (values) => { const m = AT.median(values); return m == null ? null : AT.median(values.filter(isNum).map((v) => Math.abs(v - m))); };

// Gamma distribution, for monetary unit sampling. Lanczos and Stirling for the
// log-gamma function, a series and a continued fraction for the incomplete
// gamma function, and bisection for its inverse. test/check_python.py
// compares these with SciPy.
const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
AT.lgamma = (x) => {
  if (!(x > 0)) return NaN;
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - AT.lgamma(1 - x);
  if (x >= 10) {
    const r = 1 / x, r2 = r * r;
    return (x - 0.5) * Math.log(x) - x + 0.5 * Math.log(2 * Math.PI) + r * (1 / 12 - r2 * (1 / 360 - r2 * (1 / 1260 - r2 * (1 / 1680 - r2 / 1188))));
  }
  const z = x - 1, t = z + 7.5;
  let a = LANCZOS[0];
  for (let i = 1; i < 9; i++) a += LANCZOS[i] / (z + i);
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(a);
};

/** P(a, x): the chance a gamma variable with shape a is x or less. */
AT.gammaP = (a, x) => {
  if (!(a > 0)) return NaN;
  if (x <= 0) return 0;
  const front = Math.exp(-x + a * Math.log(x) - AT.lgamma(a));
  if (x < a + 1) {
    let ap = a, del = 1 / a, total = del;
    for (let n = 0; n < 200000; n++) { ap += 1; del *= x / ap; total += del; if (Math.abs(del) < Math.abs(total) * 1e-17) break; }
    return total * front;
  }
  const tiny = 1e-300;
  let b = x + 1 - a, c = 1 / tiny, d = 1 / b, h = d;
  for (let i = 1; i < 200000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < tiny) d = tiny;
    c = b + an / c; if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-16) break;
  }
  return 1 - front * h;
};

AT.bisect = (f, lo, hi) => {
  const rising = f(lo) < 0;
  for (let i = 0; i < 400; i++) {
    const mid = (lo + hi) / 2;
    if (mid === lo || mid === hi) return mid;
    if ((f(mid) < 0) === rising) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
};

/** x such that P(shape, x) = p. */
AT.qgamma = (p, shape) => {
  let hi = Math.max(1, shape);
  while (AT.gammaP(shape, hi) < p) hi *= 2;
  return AT.bisect((x) => AT.gammaP(shape, x) - p, 0, hi);
};

// ------------------------------------------------- seeded random numbers

/**
 * MT19937, the Mersenne Twister of Matsumoto and Nishimura (1998). The same
 * seed always gives the same sample, so a reviewer can repeat the selection.
 * Seed 5489 gives 3499211612, 581869302, ...
 */
AT.Random = class {
  constructor(seed) {
    const s = Number(seed);
    if (!Number.isInteger(s) || s < 0 || s > 0xffffffff) throw new RangeError('The seed must be a whole number from 0 to 4,294,967,295.');
    const mt = this.mt = new Uint32Array(624);
    mt[0] = s >>> 0;
    for (let i = 1; i < 624; i++) mt[i] = Math.imul(1812433253, mt[i - 1] ^ (mt[i - 1] >>> 30)) + i;
    this.at = 624;
  }

  uint32() {
    const mt = this.mt;
    if (this.at >= 624) {
      for (let k = 0; k < 624; k++) {
        const y = (mt[k] & 0x80000000) | (mt[(k + 1) % 624] & 0x7fffffff);
        mt[k] = mt[(k + 397) % 624] ^ (y >>> 1) ^ (y & 1 ? 0x9908b0df : 0);
      }
      this.at = 0;
    }
    let y = mt[this.at++];
    y ^= y >>> 11; y ^= (y << 7) & 0x9d2c5680; y ^= (y << 15) & 0xefc60000; y ^= y >>> 18;
    return y >>> 0;
  }

  /** A real number from 0 up to but not including 1, with 53 random bits. */
  real() { const a = this.uint32() >>> 5, b = this.uint32() >>> 6; return (a * 67108864 + b) / 9007199254740992; }

  /** A whole number from 0 to n - 1, every value equally likely. */
  int(n) {
    if (n <= 0x100000000) { const limit = Math.floor(0x100000000 / n) * n; for (;;) { const r = this.uint32(); if (r < limit) return r % n; } }
    const limit = Math.floor(9007199254740992 / n) * n;
    for (;;) { const r = (this.uint32() >>> 5) * 67108864 + (this.uint32() >>> 6); if (r < limit) return r % n; }
  }

  /** Helpers for building made-up sample data. */
  between(lo, hi) { return lo + this.int(hi - lo + 1); }
  pick(list) { return list[this.int(list.length)]; }
};
