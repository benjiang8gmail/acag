// Tables that sort and page, and bar charts drawn as rows.

const { h, ui } = AT;
const NUMBERS = new Set(['money', 'money2', 'count', 'number', 'pct']);

const compare = (a, b, type) => {
  const none = (v) => v == null || v === '' || v === '—';
  if (none(a) || none(b)) return none(a) - none(b) || 0;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'en-AU', { numeric: type !== 'date' });
};

/** One value in a cell. A missing value shows a dash that is read out as "Not set". */
const shown = (v, c) => { const t = AT.show(v, c.type, c.dp); return t === '—' || t === '' ? h('span', { class: 'vf-missing', 'aria-label': 'Not set' }, '—') : t; };

/** A table that is too wide scrolls inside its card. Others let their headings stick to the top of the page. */
const fitted = new ResizeObserver((list) => { for (const { target } of list) target.classList.toggle('is-wide', target.querySelector('table').offsetWidth > target.firstChild.clientWidth + 1); });

/**
 * A table. columns: [{ id, name, type, dp, wrap, hide, under, plain, cell(row), by(row) }].
 * cell draws a custom cell and by gives the value to sort on. hide drops the
 * column on narrow screens. under shows a column as a second line below
 * another one, and plain gives it no sort button. Sorting and paging redraw
 * only the table.
 */
ui.grid = ({ id, label, columns: every, rows, sort = null, size = 50, total, empty = 'Nothing to show.', rowClass, onrow, noun = 'row' }) => {
  const memory = (AT.view.grids[id] ??= { sort, page: 0 }), box = h('div', { class: 'at-grid', id: `grid-${id}` });
  const hangs = (c) => c.under && every.some((x) => x.id === c.under), columns = every.filter((c) => !hangs(c)), below = (c) => every.filter((x) => x.under === c.id);
  const plain = (r, c) => { const more = below(c); return more.length ? h('div', { class: `at-two${NUMBERS.has(c.type) ? ' at-two--num' : ''}` }, h('span', null, shown(r[c.id], c)), more.map((x) => h('span', { class: 'at-two__sub' }, AT.show(r[x.id], x.type, x.dp)))) : shown(r[c.id], c); };
  const value = (r, c) => (c.by ? c.by(r) : r[c.id]);
  const draw = (focus) => {
    const by = memory.sort && columns.find((c) => c.id === memory.sort.id), list = by ? rows.map((r, i) => [r, i]).sort(([a, i], [b, j]) => { const x = value(a, by), y = value(b, by), gap = (x == null || x === '') || (y == null || y === '') ? compare(x, y) : compare(x, y, by.type) * (memory.sort.down ? -1 : 1); return gap || i - j; }).map(([r]) => r) : rows;
    const pages = Math.max(1, Math.ceil(list.length / size));
    memory.page = Math.min(memory.page, pages - 1);
    const from = memory.page * size, part = list.slice(from, from + size), classes = (c, kind) => ['vf-grid__' + kind, NUMBERS.has(c.type) && 'is-num', c.wrap && 'is-wrap', c.hide && 'at-hide'].filter(Boolean).join(' ');
    const head = h('thead', null, h('tr', null, columns.map((c) => {
      const on = memory.sort?.id === c.id, button = `${id}-sort-${c.id}`;
      return h('th', { class: classes(c, 'head'), scope: 'col', 'aria-sort': on ? (memory.sort.down ? 'descending' : 'ascending') : c.plain ? null : 'none' }, c.plain ? h('span', { class: 'at-th' }, c.name) : h('button', { type: 'button', id: button, class: `vf-grid__sortbtn${on ? ' is-sorted' : ''}`, onclick: () => { memory.sort = { id: c.id, down: on ? !memory.sort.down : NUMBERS.has(c.type) }; memory.page = 0; draw(button); } }, c.name, h('span', { class: 'vf-grid__sorticon' }, ui.icon(on ? (memory.sort.down ? 'ArrowSortDown' : 'ArrowSortUp') : 'ArrowSort', 16))));
    })));
    const body = h('tbody', null, part.length ? part.map((r) => h('tr', { class: ['vf-grid__row', onrow && 'is-clickable', rowClass?.(r)].filter(Boolean).join(' '), onclick: onrow ? (e) => { if (!e.target.closest('a, button, input, select, textarea, label')) onrow(r, list); } : null }, columns.map((c) => h('td', { class: classes(c, 'cell') }, c.cell ? c.cell(r, list) : plain(r, c)))))
      : h('tr', null, h('td', { class: 'vf-grid__state', colspan: columns.length }, h('p', { class: 'at-none' }, empty))));
    const foot = total && part.length ? h('tfoot', null, h('tr', null, columns.map((c) => h('td', { class: classes(c, 'cell') }, total[c.id] == null ? '' : AT.show(total[c.id], c.type, c.dp))))) : null;
    const pager = pages > 1 ? h('div', { class: 'at-pager' }, h('span', { class: 'vf-filterbar__count' }, `${AT.fmt.count(from + 1)}–${AT.fmt.count(from + part.length)} of ${AT.plural(list.length, noun)}`),
      ui.button('', { icon: 'ChevronLeft', small: true, kind: 'subtle', title: 'Previous page', id: `${id}-back`, disabled: !memory.page, onclick: () => { memory.page--; draw(`${id}-back`); } }), ui.button('', { icon: 'ChevronRight', small: true, kind: 'subtle', title: 'Next page', id: `${id}-next`, disabled: memory.page >= pages - 1, onclick: () => { memory.page++; draw(`${id}-next`); } })) : null;
    const slide = box.querySelector('.vf-grid')?.scrollLeft ?? 0;
    box.replaceChildren(...[h('div', { class: 'vf-grid', tabindex: 0, role: 'region', 'aria-label': label, 'data-keep': `grid-${id}` }, h('table', { class: 'vf-grid__table' }, h('caption', { class: 'vf-sr' }, label), head, body, foot)), pager].filter(Boolean));
    box.firstChild.scrollLeft = slide;
    if (focus) document.getElementById(focus)?.focus();
  };
  draw();
  fitted.observe(box);
  return box;
};

/** A bar chart as labelled rows, with bars from zero. Negative bars run left in the second colour. */
ui.bars = ({ title, data, kind = 'count', id }) => {
  const low = Math.min(0, AT.largest(data, (d) => -d.value) * -1), high = Math.max(0, AT.largest(data, (d) => d.value) ?? 0), span = high - low || 1, show = (v) => (kind === 'money' ? AT.fmt.money(v) : AT.show(v, kind));
  return ui.card(title, { id: `chart-${id}`, class: 'at-card--chart' }, h('ul', { class: 'at-bars' }, data.map((d) => {
    const bar = h('span', { class: `at-bars__bar${d.value < 0 ? ' is-negative' : ''}`, width: `${Math.max(d.value ? 0.4 : 0, Math.abs(d.value) / span * 100)}%` });
    bar.style.marginLeft = `${(Math.min(0, d.value) - low) / span * 100}%`;
    return h('li', { class: 'at-bars__row', title: d.note ? `${d.label}: ${show(d.value)}, ${d.note}` : null }, h('span', { class: 'at-bars__label' }, d.label), h('span', { class: 'at-bars__track', 'aria-hidden': 'true' }, bar), h('span', { class: 'at-bars__value' }, show(d.value)));
  })));
};

/** The size of an exception, as a badge with a word and an icon. */
ui.size = (size) => { const [kind, icon] = { material: ['danger', 'ErrorCircle'], performance: ['warning', 'Warning'], above: ['neutral', null], unsized: ['neutral', null], none: ['neutral', null], trivial: ['neutral', null] }[size]; return ui.badge(kind, AT.SIZES[size].name, icon); };

ui.response = (a) => (a.status === 'open' ? ui.badge('warning', 'To clear', 'Clock') : a.status === 'explained' ? ui.badge('success', 'Explained') : a.corrected ? ui.badge('success', 'Error, corrected') : ui.badge('danger', 'Error'));

ui.progress = (p) => ({ new: () => ui.badge('neutral', p.label), loaded: () => ui.badge('info', p.label, 'Document'), stale: () => ui.badge('warning', p.label, 'ArrowClockwise'), open: () => ui.badge('warning', p.label, 'Clock'), cleared: () => ui.badge('success', p.label), prepared: () => ui.badge('info', p.label, 'Person'), reviewed: () => ui.badge('success', p.label, 'LockClosed') }[p.id]());
