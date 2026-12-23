// The frame around every page, moving between pages, and starting up.

const { h, ui, app, view } = AT;
const $ = (id) => document.getElementById(id);

// --------------------------------------------------------------- drawing

let wanted = false, pressed = false, shown = '';

/**
 * Draw the page again soon. It waits while a button is being pressed or a box
 * holds something half typed, so nothing vanishes under the user's hands.
 */
AT.refresh = () => { wanted = true; requestAnimationFrame(flush); };
const flush = () => { if (wanted && !pressed && !document.activeElement?.dataset?.draft) { wanted = false; draw(); } };
addEventListener('pointerdown', () => { pressed = true; }, true);
for (const e of ['pointerup', 'pointercancel']) addEventListener(e, () => setTimeout(() => { pressed = false; flush(); }), true);
addEventListener('focusout', () => setTimeout(flush), true);

const kept = new Map();
const keepState = (root) => { for (const el of root.querySelectorAll('[data-keep]')) kept.set(el.dataset.keep, el.tagName === 'DETAILS' ? el.open : el.scrollLeft); };
const putBack = (root) => { for (const el of root.querySelectorAll('[data-keep]')) if (kept.has(el.dataset.keep)) { if (el.tagName === 'DETAILS') el.open = kept.get(el.dataset.keep); else el.scrollLeft = kept.get(el.dataset.keep); } };

const draw = () => {
  const main = $('main'), here = [view.page, view.tool, view.tab].join('-'), moved = here !== shown, active = document.activeElement;
  const focus = main.contains(active) ? active.id : '', at = focus && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null, top = main.scrollTop;
  keepState(main);
  const tool = view.page === 'tool' ? AT.getTool(view.tool) : null, waiting = !view.ready && tool && !app.tools[tool.id]?.result && app.sample;
  main.replaceChildren(...[app.sample && banner(), waiting ? loading(tool) : tool ? AT.pages.tool(tool, view.tab) : AT.pages[view.page]()].flat().filter(Boolean));
  putBack(main);
  main.scrollTop = moved ? 0 : top;
  drawNav(); drawBar();
  document.title = `${tool ? tool.short : { home: 'Audit tools', engagement: 'Engagement', errors: 'Summary of errors' }[view.page]} · Financial audit toolkit`;
  if (moved && shown) $('page-title')?.focus({ preventScroll: true });
  else if (focus && !document.querySelector('dialog[open]')) { const el = $(focus); el?.focus({ preventScroll: true }); if (at && el?.setSelectionRange && el.type !== 'date') try { el.setSelectionRange(...at); } catch { /* not a text box */ } }
  shown = here;
};

const loading = (tool) => [AT.pageHead(tool.name, [h('span', null, 'Loading the sample data')]), h('div', { class: 'at-page', 'aria-hidden': 'true' }, h('div', { class: 'at-tiles' }, [0, 1, 2].map(() => h('div', { class: 'at-tile' }, h('span', { class: 'vf-skel vf-skel--text' }), h('span', { class: 'vf-skel at-skel--value' })))), h('div', { class: 'at-card' }, [0, 1, 2, 3, 4, 5].map(() => h('span', { class: 'vf-skel vf-skel--text' }))))];

const banner = () => h('div', { class: 'at-banner' }, ui.icon('Info'), h('p', null, h('strong', null, 'This council is made up, and so is every file here.'), ' Look around, then start your own engagement.'), ui.button('Start a new engagement', { small: true, id: 'banner-new', onclick: () => AT.newDialog() }));

// ------------------------------------------------------- app bar and menu

const drawBar = () => {
  $('save').classList.toggle('is-due', app.changed && !app.sample);
  $('save').title = app.changed && !app.sample ? 'Save. There are changes that aren’t saved.' : 'Save the engagement';
  $('me-name').textContent = app.user || 'Add your name';
  const busy = $('busy');
  busy.hidden = !view.busy; if (view.busy && busy.lastChild.textContent !== view.busy) busy.lastChild.textContent = view.busy;
};

const drawNav = () => {
  const item = (href, label, icon, on, count) => h('a', { href: `#${href}`, class: `vf-nav__item${on ? ' is-selected' : ''}`, 'aria-current': on ? 'page' : null }, typeof icon === 'number' ? h('span', { class: 'at-rank' }, icon) : ui.icon(icon), h('span', { class: 'vf-nav__label' }, label), count > 0 && h('span', { class: 'vf-nav__count', title: `${AT.fmt.count(count)} to clear` }, AT.fmt.count(count)));
  const nav = $('nav'), top = nav.scrollTop, focus = nav.contains(document.activeElement) ? document.activeElement.getAttribute('href') : '';
  nav.replaceChildren(
    item('home', 'Audit tools', 'Home', view.page === 'home'), item('engagement', 'Engagement', 'BuildingGovernment', view.page === 'engagement'), item('errors', 'Summary of errors', 'ErrorCircle', view.page === 'errors'),
    h('div', { class: 'vf-nav__rule' }), h('div', { class: 'vf-nav__header' }, 'Tools, most useful first'),
    ...AT.tools.map((t) => item(t.id, t.short, t.rank, view.page === 'tool' && view.tool === t.id, view.ready ? AT.progressOf(t, app.tools[t.id]).open : 0)));
  nav.scrollTop = top;
  if (focus) nav.querySelector(`a[href="${CSS.escape(focus).replace(/\\#/, '#')}"]`)?.focus({ preventScroll: true });
};

const menu = (open) => { $('nav').classList.toggle('is-open', open); $('shade').hidden = !open; $('menu').setAttribute('aria-expanded', String(open)); if (open) $('nav').querySelector('.is-selected, a')?.focus(); };

// ---------------------------------------------------------------- routes

const PARTS = ['data', 'setup', 'results', 'paper'];

const route = () => {
  let name = '';
  try { name = decodeURIComponent(location.hash.slice(1)); } catch { /* a damaged link opens the first page */ }
  const [id, part] = name.split('-'), tool = AT.getTool(id);
  if (tool) Object.assign(view, { page: 'tool', tool: id, tab: PARTS.includes(part) ? part : app.tools[id]?.result || (app.sample && !view.ready) ? 'results' : 'data' });
  else Object.assign(view, { page: ['engagement', 'errors'].includes(name) ? name : 'home', tool: '', tab: '' });
  menu(false); view.tried = '';
  AT.refresh();
};
addEventListener('hashchange', route);

/** Go to a page: home, engagement, errors, or a tool such as assets or assets-data. */
AT.go = (name) => { if (location.hash.slice(1) === name) route(); else location.hash = name; };

// -------------------------------------------------------------- start-up

for (const e of ['dragover', 'drop']) addEventListener(e, (x) => x.preventDefault());
addEventListener('beforeunload', (e) => { if (app.changed && !app.sample) e.preventDefault(); });
$('skip').addEventListener('click', (e) => { e.preventDefault(); $('page-title')?.focus(); });
$('menu').addEventListener('click', () => menu(!$('nav').classList.contains('is-open')));
$('shade').addEventListener('click', () => menu(false));
$('nav').addEventListener('click', (e) => { if (e.target.closest('a')) menu(false); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('nav').classList.contains('is-open')) { menu(false); $('menu').focus(); } });
$('save').addEventListener('click', AT.saveDialog);
$('open').addEventListener('click', AT.openDialog);
$('me').addEventListener('click', () => AT.nameDialog());

const start = async (data) => {
  AT.findDownloads();
  route();
  await AT.startWorker();
  if (data?.engagement) try { await AT.restore(AT.readEngagement(data.engagement)); app.user = String(data.user ?? ''); app.changed = true; AT.refresh(); return; } catch { /* fall through to the sample */ }
  await AT.loadSampleEngagement(view.tool);
};

// On claude.ai a new version of the page reloads it. Hand the work over to the new one.
const hot = window.claude?.hot;
hot?.snapshot?.(() => (app.changed ? { engagement: AT.packEngagement(app), user: app.user } : {}));
if (hot?.ready) hot.ready(start); else start(hot?.data);
