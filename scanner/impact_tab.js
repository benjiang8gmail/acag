// Adds an Impact tab to a page that already has the version tab (version_tab.js): what members of Parliament said
// changed because of an audit office's work. The labels come from data/impact/*.json (rules in IMPACT.md) and
// travel in the page's own data block as DATA.impact, so the tab needs nothing else.

const CSS = `
/* Impact tab */
.imp { display: grid; grid-template-columns: minmax(0, 1fr); gap: 18px; padding-block: 22px 0; }
.imp > *, .imp-office > *, .imp-filter .chips { min-width: 0; }
.imp-intro h2 { font-size: 19px; font-weight: 700; letter-spacing: -.005em; }
.imp-intro p { max-width: 82ch; color: var(--ink-2); margin-top: 6px; }
.imp-types { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
.imp-type { display: grid; gap: 2px; align-content: start; padding: 12px 14px; text-align: left; font: inherit; color: inherit; cursor: pointer; }
.imp-type:hover { border-color: var(--accent); }
.imp-type[aria-pressed="true"] { border-color: var(--accent); box-shadow: inset 0 0 0 1px var(--accent); }
.imp-type b { font-size: 26px; line-height: 1.1; font-variant-numeric: tabular-nums; }
.imp-type span { font-size: 13.5px; font-weight: 600; }
.imp-type small { font-size: 12px; color: var(--ink-3); line-height: 1.35; }
.imp-type.t-notyet b { color: var(--proof); }
.imp-filter { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.imp-filter .label { font-size: 12px; color: var(--ink-3); }
.imp-status { font-size: 13px; color: var(--ink-2); }
.imp-office { padding: 14px 16px; display: grid; gap: 10px; min-width: 0; }
.imp-office-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 2px 12px; }
.imp-office-head h3 { font-size: 16px; font-weight: 700; line-height: 1.25; }
.imp-office-head .sub { font-size: 12.5px; color: var(--ink-3); }
.imp-tally { display: flex; flex-wrap: wrap; gap: 4px; }
.imp-list { list-style: none; margin: 0; padding: 0; display: grid; }
.imp-item { padding: 10px 0; border-top: 1px solid var(--rule); display: grid; gap: 5px; min-width: 0; overflow-wrap: anywhere; }
.imp-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; font-size: 12.5px; color: var(--ink-3); }
.imp-badge { font-size: 12px; font-weight: 600; border-radius: 4px; padding: 1px 7px; background: var(--accent-soft); color: var(--accent); white-space: nowrap; }
.imp-badge.t-notyet { background: var(--proof-bg); color: var(--proof); }
.imp-what { font-weight: 600; max-width: 86ch; }
.imp-work { font-size: 13px; color: var(--ink-2); }
.imp-item blockquote.verbatim { margin: 0; }
.imp-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 14px; font-size: 13px; color: var(--ink-2); }
.imp-foot a { font-weight: 600; }
.imp-none { color: var(--ink-3); font-size: 13.5px; }
@media (max-width: 860px) {
  .imp-types { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .imp-filter .chips { flex-wrap: nowrap; overflow-x: auto; width: 100%; padding-bottom: 2px; }
  .imp-filter .chip { flex: none; min-height: 40px; }
  .imp-office { padding: 12px 14px; }
}
`;

const PANEL = `
<main class="wrap" id="panel-impact" role="tabpanel" aria-labelledby="tab-impact" tabindex="-1" hidden>
  <div class="imp">
    <section class="imp-intro" aria-labelledby="h-impact">
      <h2 id="h-impact">What changed because of audit offices’ work</h2>
      <p id="imp-lede"></p>
    </section>
    <section aria-label="Kinds of impact"><div class="imp-types" id="imp-types"></div></section>
    <section class="imp-filter" aria-label="Filter impacts">
      <span class="label">Audit office</span>
      <div class="chips" id="imp-offices" role="group" aria-label="Audit office"></div>
    </section>
    <p class="imp-status" id="imp-status" aria-live="polite"></p>
    <div class="imp" id="imp-list" style="padding:0"></div>
  </div>
</main>`;

const SCRIPT = `
<script>
// Impact tab: what members said changed because of an audit office's work. Every item quotes its Hansard extract.
(() => {
  'use strict';
  const DATA = JSON.parse(document.getElementById('hansard-data').textContent);
  const IMP = DATA.impact;
  if (!IMP) return;
  const $ = (id) => document.getElementById(id);
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const nice = (d) => { const [y, m, day] = d.split('-'); return \`\${Number(day)} \${MON[Number(m) - 1]} \${y}\`; };
  const fmt = (n) => n.toLocaleString('en-AU');
  const safeUrl = (u) => (/^https:\\/\\//.test(u || '') ? u : null);
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c != null && c !== false) e.append(c);
    return e;
  }
  const TYPES = [
    { t: 'law', label: 'Bill or law', one: 'bill or law', define: 'A bill, amendment or law responded to the office’s work' },
    { t: 'money', label: 'Money', one: 'money', define: 'Money saved, recovered or redirected, or funding provided' },
    { t: 'change', label: 'Practice changed', one: 'practice changed', define: 'A policy, program, practice or decision changed' },
    { t: 'accepted', label: 'Recommendations accepted', one: 'recommendations accepted', define: 'Accepted, agreed to or being implemented' },
    { t: 'scrutiny', label: 'Further scrutiny', one: 'further scrutiny', define: 'An inquiry, referral, order for papers or committee follow-up' },
    { t: 'notyet', label: 'Not acted on yet', one: 'not acted on yet', define: 'Speakers said recommendations haven’t been acted on' },
  ];
  const TMAP = Object.fromEntries(TYPES.map((x, i) => [x.t, { ...x, i }]));
  const byId = new Map(DATA.records.map((r) => [r.id, r]));
  const JUR = DATA.jurisdictions;
  const items = Object.entries(IMP.items).map(([id, it]) => ({ ...it, id, r: byId.get(id) })).filter((x) => x.r && TMAP[x.t]);
  const contributions = (code) => DATA.records.filter((r) => r.j === code).length;
  // Contributions in one debate that describe the same kind of impact count once, led by the first speaker.
  const groups = [...items.reduce((m, x) => {
    const k = \`\${x.r.j}|\${x.r.d}|\${x.r.c}|\${x.r.t}|\${x.t}\`;
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
    return m;
  }, new Map()).values()].map((xs) => ({ ...xs[0], others: xs.slice(1) }));
  const impacts = groups.filter((x) => x.t !== 'notyet').length;
  const notyet = groups.length - impacts;
  const state = { office: null, type: null, open: new Set() };
  const LIMIT = 5;

  $('imp-lede').textContent = \`Members of Parliament and committee witnesses described \${fmt(impacts)} changes that followed an audit office’s work, and said \${fmt(notyet)} times that recommendations hadn’t been acted on yet, across \${fmt(items.length)} of \${fmt(DATA.records.length)} contributions that mention an Auditor-General or audit office. Each one is a speaker’s claim, found by AI in the Hansard extract and quoted word for word, from \${nice(DATA.window.from)} to \${nice(DATA.window.to)}. They aren’t verified outcomes or any office’s own impact reporting, so open the original before relying on one.\`;

  const order = (a, b) => TMAP[a.t].i - TMAP[b.t].i || (a.r.d < b.r.d ? 1 : a.r.d > b.r.d ? -1 : a.id.localeCompare(b.id));
  const shown = () => groups.filter((x) => (!state.office || x.r.j === state.office) && (!state.type || x.t === state.type));
  const tally = (list) => TYPES.map((x) => [x, list.filter((i) => i.t === x.t).length]).filter(([, n]) => n);

  function itemView(x) {
    const r = x.r;
    return h('li', { class: 'imp-item' },
      h('div', { class: 'imp-meta' }, h('span', { class: \`imp-badge t-\${x.t}\`, text: TMAP[x.t].label }), h('span', { class: 'date', text: nice(r.d) }), h('span', { text: r.c })),
      h('p', { class: 'imp-what', text: x.what }),
      x.work ? h('p', { class: 'imp-work' }, 'Work credited: ', x.work) : null,
      x.others.length ? h('p', { class: 'imp-work' }, 'Also raised in this debate by ', x.others.flatMap((o, i) => [i ? (i === x.others.length - 1 ? ' and ' : ', ') : '', h('a', { href: safeUrl(o.r.u), target: '_blank', rel: 'noopener', text: o.r.s || 'another contribution' })])) : null,
      h('blockquote', { class: 'verbatim', lang: 'en-AU' }, \`“\${x.quote}”\`),
      h('div', { class: 'imp-foot' },
        h('span', null, 'Hansard: ', r.s ? h('strong', { text: r.s }) : 'record', ', ', h('em', { text: r.t })),
        h('a', { href: safeUrl(r.u), target: '_blank', rel: 'noopener', text: 'Open original Hansard ↗' })));
  }

  function render() {
    $('imp-types').replaceChildren(...TYPES.map((x) => {
      const n = groups.filter((i) => i.t === x.t && (!state.office || i.r.j === state.office)).length;
      return h('button', { class: \`panel imp-type t-\${x.t}\`, type: 'button', 'aria-pressed': String(state.type === x.t), title: x.define,
        onclick: () => { state.type = state.type === x.t ? null : x.t; render(); } },
        h('b', { text: fmt(n) }), h('span', { text: x.label }), h('small', { text: x.define }));
    }));
    $('imp-offices').replaceChildren(
      h('button', { class: 'chip', type: 'button', 'aria-pressed': String(!state.office), text: 'All', onclick: () => { state.office = null; render(); } }),
      ...JUR.map((j) => h('button', { class: 'chip', type: 'button', title: IMP.offices[j.code], 'aria-pressed': String(state.office === j.code), text: j.code,
        onclick: () => { state.office = state.office === j.code ? null : j.code; render(); } })));
    const list = shown();
    const bits = [state.office ? IMP.offices[state.office] : 'All audit offices', state.type ? TMAP[state.type].label : null].filter(Boolean);
    $('imp-status').textContent = \`\${fmt(list.length)} \${list.length === 1 ? 'impact' : 'impacts'}: \${bits.join(' · ')}\`;
    $('imp-list').replaceChildren(...JUR.filter((j) => !state.office || j.code === state.office).map((j) => {
      const mine = list.filter((x) => x.r.j === j.code).sort(order);
      const all = groups.filter((x) => x.r.j === j.code);
      const said = items.filter((x) => x.r.j === j.code).length;
      const open = state.open.has(j.code) || !!state.office;
      const shownItems = open ? mine : mine.slice(0, LIMIT);
      return h('section', { class: 'panel imp-office', id: \`imp-\${j.code}\`, 'aria-labelledby': \`imp-h-\${j.code}\` },
        h('div', { class: 'imp-office-head' },
          h('h3', { id: \`imp-h-\${j.code}\`, text: IMP.offices[j.code] }),
          h('span', { class: 'sub', text: \`\${j.name} · from \${fmt(said)} of \${fmt(contributions(j.code))} contributions\` })),
        h('div', { class: 'imp-tally' }, tally(all).map(([x, n]) => h('span', { class: \`pill\${x.t === 'notyet' ? ' proof' : ''}\`, text: \`\${n} \${x.one}\` }))),
        mine.length ? h('ol', { class: 'imp-list' }, shownItems.map(itemView)) : h('p', { class: 'imp-none', text: state.type ? \`None of this kind for \${j.name}.\` : \`No impacts found for \${j.name}.\` }),
        mine.length > LIMIT && !state.office ? h('button', { class: 'more-turns', type: 'button', text: open ? 'Show fewer' : \`Show all \${mine.length}\`,
          onclick: () => { if (open) state.open.delete(j.code); else state.open.add(j.code); render(); } }) : null);
    }));
  }
  render();
})();
</script>`;

// html is a page that already has the version tab. The Impact tab goes between Dashboard and Version history.
function addImpactTab(html) {
  const once = (s, from, to) => {
    const i = s.indexOf(from);
    if (i < 0 || s.indexOf(from, i + 1) >= 0) throw new Error(`impact tab: expected exactly one ${from}`);
    return s.slice(0, i) + to + s.slice(i + from.length);
  };
  const styleEnd = html.lastIndexOf('</style>');
  if (styleEnd < 0) throw new Error('impact tab: no <style> block');
  let out = html.slice(0, styleEnd) + CSS + html.slice(styleEnd);
  out = once(out, 'aria-selected="true">Dashboard</button>', 'aria-selected="true">Dashboard</button>\n      <button class="tab" type="button" role="tab" id="tab-impact" data-tab="impact" aria-controls="panel-impact" aria-selected="false" tabindex="-1">Impact</button>');
  const dash = out.indexOf('<main class="wrap" id="panel-dash"');
  const dashEnd = out.indexOf('</main>', dash);
  if (dash < 0 || dashEnd < 0) throw new Error('impact tab: no dashboard panel');
  out = out.slice(0, dashEnd + '</main>'.length) + PANEL + out.slice(dashEnd + '</main>'.length);
  return `${out}${SCRIPT}`;
}

module.exports = { addImpactTab };
