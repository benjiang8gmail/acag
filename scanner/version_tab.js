// Adds view tabs to a built page: the dashboard and a "Version history" tab, written from data/versions.json.
// Further tabs (such as a local preview) can join the same tab list: a button with data-tab and aria-controls,
// and a <main role="tabpanel" hidden> it controls. #<tab> in the address opens that tab.
const fmt = (n) => Number(n).toLocaleString('en-AU');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const longDate = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric' });
const NAMES = { CTH: 'Commonwealth', NSW: 'New South Wales', VIC: 'Victoria', QLD: 'Queensland', WA: 'Western Australia', SA: 'South Australia', TAS: 'Tasmania', ACT: 'Australian Capital Territory', NT: 'Northern Territory' };
const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

const CSS = `
/* View tabs: the dashboard and the version history. */
.mast .wrap { padding-bottom: 0; }
.tabs { display: flex; gap: 2px; margin-top: 6px; overflow-x: auto; overflow-y: hidden; }
.tab { background: none; border: 0; border-bottom: 3px solid transparent; padding: 9px 12px 8px; font-size: 14px; font-weight: 600; color: var(--ink-3); cursor: pointer; white-space: nowrap; margin-bottom: -1px; }
.tab:first-child { padding-left: 0; }
.tab:hover { color: var(--ink); }
.tab[aria-selected="true"] { color: var(--ink); border-bottom-color: var(--accent); }
body[data-view]:not([data-view="dash"]) .filters, body[data-view]:not([data-view="dash"]) #panel-dash, body[data-view]:not([data-view="dash"]) .jump { display: none; }
main[role="tabpanel"]:focus { outline: none; }
.ver { padding: 16px 18px; margin-bottom: 14px; }
.ver-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; margin-bottom: 6px; }
.ver-head h3 { font-size: 17px; font-weight: 700; }
.ver-tag { font-size: 12px; font-weight: 700; color: var(--accent-ink); background: var(--accent); border-radius: 4px; padding: 1px 7px; }
.ver-tag.old { color: var(--ink-2); background: var(--surface-2); }
.ver-date { font-size: 13px; color: var(--ink-3); }
.ver ul { margin: 6px 0 0; padding-left: 18px; display: grid; gap: 5px; font-size: 14px; max-width: 92ch; }
.ver-figs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin: 12px 0 4px; max-width: 640px; }
.ver-figs b { display: block; font-size: 22px; line-height: 1.1; font-variant-numeric: tabular-nums; }
.ver-figs span { font-size: 12.5px; color: var(--ink-3); }
.ver .table-scroll { margin-top: 12px; }
table.ver-table { border-collapse: collapse; width: 100%; font-size: 13px; font-variant-numeric: tabular-nums; }
table.ver-table th { text-align: right; font-size: 12px; color: var(--ink-3); font-weight: 600; border-bottom: 1px solid var(--rule); padding: 6px 8px; }
table.ver-table th:first-child, table.ver-table td:first-child { text-align: left; }
table.ver-table td { text-align: right; border-bottom: 1px solid var(--rule); padding: 6px 8px; }
table.ver-table tfoot td { font-weight: 700; border-bottom: 0; }
table.ver-table .up { color: var(--accent); font-weight: 600; }
.ver-note { font-size: 13px; color: var(--ink-3); margin-top: 8px; max-width: 92ch; }
`;

const SCRIPT = `
<script>
// View tabs. The dashboard is always present; other tabs show their own panel instead of it.
(() => {
  const tabs = [...document.querySelectorAll('.tabs [role="tab"]')];
  const panel = (t) => document.getElementById(t.getAttribute('aria-controls'));
  const show = (id, { focusTab = false, fromUser = false } = {}) => {
    if (!tabs.some((t) => t.dataset.tab === id)) id = 'dash';
    document.body.dataset.view = id;
    for (const t of tabs) {
      const on = t.dataset.tab === id;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      if (t.dataset.tab !== 'dash') panel(t).hidden = !on;
      if (on && focusTab) t.focus();
    }
    if (fromUser) {
      try { history.replaceState(null, '', location.pathname + location.search + (id === 'dash' ? '' : '#' + id)); } catch (e) { /* some viewers block URL changes */ }
      window.scrollTo(0, 0);
    }
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => show(t.dataset.tab, { fromUser: true }));
    t.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      show(next.dataset.tab, { focusTab: true, fromUser: true });
    });
  });
  window.addEventListener('hashchange', () => show(location.hash.slice(1)));
  show(location.hash.slice(1));
})();
</script>`;

// Per-jurisdiction contributions and mentions, from mentions.json rows.
function statsOf(rows, latest) {
  const s = {};
  for (const r of rows) {
    const g = (s[r.jur] ||= { contributions: 0, mentions: 0, office: 0, fresh: 0 });
    g.contributions++;
    g.mentions += r.mentions;
    g.office += r.mentions - (r.ag ?? r.mentions);
    if (r.added === latest) g.fresh++;
  }
  return s;
}

function panelHtml(versions, rows) {
  const all = Object.keys(NAMES);
  const sum = (o, k) => all.reduce((n, j) => n + ((o[j] || {})[k] || 0), 0);
  const items = versions.map((v, i) => {
    const latest = i === 0;
    // The newest version is counted from the data, including its own new contributions. An earlier version shows
    // the figures frozen in versions.json when it was replaced, so later additions don't change its table.
    if (!latest && v.compareWith && !v.stats) throw new Error(`version tab: version ${v.version} has no frozen stats. Run "node scanner/freeze_stats.js" before adding a newer version.`);
    const now = !latest && v.stats ? v.stats : statsOf(rows, v.version);
    let figures = '';
    if (v.compareWith) {
      const before = versions.find((x) => x.version === v.compareWith).stats;
      // Only the parliaments either version covers: the Commonwealth joined in version 3.
      const order = all.filter((j) => before[j] || now[j]);
      const added = sum(now, 'mentions') - sum(before, 'mentions');
      figures = `
      <div class="ver-figs">
        <div><b>${fmt(sum(before, 'mentions'))} → ${fmt(sum(now, 'mentions'))}</b><span>mentions (+${fmt(added)})</span></div>
        <div><b>${fmt(sum(before, 'contributions'))} → ${fmt(sum(now, 'contributions'))}</b><span>contributions (+${fmt(sum(now, 'fresh'))} new)</span></div>
        <div><b>${fmt(sum(now, 'office'))}</b><span>mentions that name an audit office</span></div>
      </div>
      <div class="table-scroll"><table class="ver-table">
        <thead><tr><th>Jurisdiction</th><th>Mentions in ${esc(v.compareWith)}</th><th>Mentions in ${esc(v.version)}</th><th>Change</th><th>New contributions</th></tr></thead>
        <tbody>${order.map((j) => {
          const b = (before[j] || {}).mentions || 0;
          const a = (now[j] || {}).mentions || 0;
          return `<tr><td>${NAMES[j]}</td><td>${before[j] ? fmt(b) : '<span title="Not covered in this version">–</span>'}</td><td>${fmt(a)}</td><td class="${a > b ? 'up' : ''}">${a > b ? '+' : ''}${fmt(a - b)}</td><td>${fmt((now[j] || {}).fresh || 0)}</td></tr>`;
        }).join('')}</tbody>
        <tfoot><tr><td>All ${COUNT_WORDS[order.length] || order.length}</td><td>${fmt(sum(before, 'mentions'))}</td><td>${fmt(sum(now, 'mentions'))}</td><td class="up">+${fmt(added)}</td><td>${fmt(sum(now, 'fresh'))}</td></tr></tfoot>
      </table></div>`;
    }
    return `
    <article class="panel ver">
      <div class="ver-head"><span class="ver-tag${latest ? '' : ' old'}">Version ${esc(v.version)}</span><h3>${esc(v.title)}</h3><span class="ver-date">${longDate(v.date)}</span></div>
      <ul>${v.changes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>${figures}
      ${v.note ? `<p class="ver-note">${esc(v.note)}</p>` : ''}
    </article>`;
  }).join('');
  return `
<main class="wrap" id="versions" role="tabpanel" aria-labelledby="tab-versions" tabindex="-1" hidden>
  <section aria-labelledby="h-versions">
    <div class="section-head"><h2 id="h-versions">Version history</h2><p>Changes to how the dashboard counts and checks mentions, newest first.</p></div>
    ${items}
  </section>
</main>`;
}

// html is a page assembled from app.fragment.html or hansards.fragment.html, before or after its <body> wrapper.
function addVersionTab(html, versions, rows) {
  const once = (s, from, to) => {
    const i = s.indexOf(from);
    if (i < 0 || s.indexOf(from, i + 1) >= 0) throw new Error(`version tab: expected exactly one ${from}`);
    return s.slice(0, i) + to + s.slice(i + from.length);
  };
  const tabs = `
    <div class="tabs" role="tablist" aria-label="Views">
      <button class="tab" type="button" role="tab" id="tab-dash" data-tab="dash" aria-controls="panel-dash" aria-selected="true">Dashboard</button>
      <button class="tab" type="button" role="tab" id="tab-versions" data-tab="versions" aria-controls="versions" aria-selected="false" tabindex="-1">Version history</button>
    </div>`;
  // The page's own styles are in its last <style> block (hansards.html embeds fonts in an earlier one).
  const styleEnd = html.lastIndexOf('</style>');
  if (styleEnd < 0) throw new Error('version tab: no <style> block');
  let out = html.slice(0, styleEnd) + CSS + html.slice(styleEnd);
  const nav = out.indexOf('<nav class="jump" aria-label="Sections">');
  const navEnd = out.indexOf('</nav>', nav) + '</nav>'.length;
  if (nav < 0) throw new Error('version tab: no section nav');
  out = out.slice(0, navEnd) + tabs + out.slice(navEnd);
  out = once(out, '<main class="wrap">', '<main class="wrap" id="panel-dash" role="tabpanel" aria-labelledby="tab-dash">');
  out = once(out, '</main>', `</main>${panelHtml(versions, rows)}`);
  return `${out}${SCRIPT}`;
}

module.exports = { addVersionTab, statsOf };
