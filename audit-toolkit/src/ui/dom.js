// Building blocks for the screens. Text from a file always goes in as text,
// never as markup, so nothing a client sends can run in the page.

const PROPS = new Set(['value', 'checked', 'indeterminate', 'selected', 'disabled', 'open']);

/** Build an element: h('p', { class: 'x', onclick: fn }, 'text', otherElement, [more]). */
AT.h = (tag, props, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'width') el.style.width = v;
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  AT.add(el, kids);
  return el;
};

/** Add children: elements, text, numbers and nested lists. Empty values are left out. */
AT.add = (el, kids) => {
  for (const kid of [kids].flat(Infinity)) if (kid != null && kid !== false && kid !== '') el.append(kid instanceof Node ? kid : String(kid));
  return el;
};

const h = AT.h, SVG = 'http://www.w3.org/2000/svg';
const ui = AT.ui = {};

ui.icon = (name, size = 20) => {
  const svg = document.createElementNS(SVG, 'svg'), path = document.createElementNS(SVG, 'path');
  for (const [k, v] of Object.entries({ class: 'vf-icon', viewBox: '0 0 20 20', width: size, height: size, fill: 'currentColor', 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  path.setAttribute('d', AT.ICONS[name] ?? '');
  svg.append(path);
  return svg;
};

/** A button. Without a label, title names it for screen readers. */
ui.button = (label, { icon, kind = '', small, title, ...rest } = {}) => h('button', {
  type: 'button', class: ['vf-btn', kind && `vf-btn--${kind}`, small && 'vf-btn--small', !label && 'vf-btn--icon-only'].filter(Boolean).join(' '), title, 'aria-label': label ? null : title, ...rest,
}, icon && ui.icon(icon, small ? 16 : 20), label && h('span', { class: 'vf-btn__label' }, label));

ui.linkButton = (label, onclick, rest = {}) => h('button', { type: 'button', class: 'vf-linkbtn at-link', onclick, ...rest }, label);

/** A link to another site. Only web addresses become links. */
ui.outside = (url, label) => (/^https?:\/\//i.test(url ?? '') ? h('a', { class: 'at-link', href: url, target: '_blank', rel: 'noopener noreferrer' }, label) : h('span', null, label));

const BADGE_ICONS = { success: 'CheckmarkCircle', warning: 'Warning', danger: 'ErrorCircle', info: 'Info' };
ui.badge = (kind, label, icon = BADGE_ICONS[kind]) => h('span', { class: `vf-badge vf-badge--${kind}` }, icon && ui.icon(icon, 16), label);

/** A message bar. kind: info, success, warning or error. */
ui.message = (kind, title, text, actions, rest = {}) => h('div', { class: `vf-msg vf-msg--multi vf-msg--${kind}`, role: kind === 'error' ? 'alert' : null, ...rest },
  h('span', { class: 'vf-msg__icon' }, ui.icon({ info: 'Info', success: 'CheckmarkCircle', warning: 'Warning', error: 'ErrorCircle' }[kind])),
  h('div', { class: 'vf-msg__body' }, title && h('span', { class: 'vf-msg__title' }, title, text ? ' ' : ''), text),
  actions && h('div', { class: 'vf-msg__actions' }, actions));

/** A titled box. */
ui.card = (title, { sub, actions, id, class: extra = '' } = {}, ...kids) => h('section', { class: `at-card ${extra}`.trim(), id },
  title && h('header', { class: 'at-card__head' }, h('div', { class: 'at-card__titles' }, h('h2', { class: 'at-card__title' }, title), sub && h('p', { class: 'at-card__sub' }, sub)), actions && h('div', { class: 'at-card__actions' }, actions)),
  kids);

ui.empty = (icon, title, text, actions) => h('div', { class: 'vf-empty' }, h('span', { class: 'vf-empty__icon' }, ui.icon(icon, 24)), h('p', { class: 'vf-empty__title' }, title), text && h('p', { class: 'vf-empty__text' }, text), actions && h('div', { class: 'vf-empty__actions' }, actions));

ui.tile = (label, value, note, kind) => h('div', { class: `at-tile${kind ? ` at-tile--${kind}` : ''}` }, h('span', { class: 'at-tile__label' }, label), h('span', { class: 'at-tile__value' }, value), note && h('span', { class: 'at-tile__note' }, note));

// ----------------------------------------------------------------- fields

/** A label, its control and any help. */
ui.field = ({ id, label, help, optional, wide }, control) => h('div', { class: `vf-field${wide ? ' at-wide' : ''}` },
  h('label', { class: 'vf-field__label', for: id }, label, optional && h('span', { class: 'at-quiet' }, ' (optional)')),
  control, help && h('div', { class: 'vf-field__msg', id: `${id}-help` }, help));

const SHOWN = {
  money: (v) => (v == null ? '' : AT.fmt.number(v, v % 1 ? 2 : 0)), pct: (v) => (v == null ? '' : String(AT.round(v * 100, 4))), number: (v) => (v == null ? '' : String(v)), text: (v) => v ?? '', date: (v) => v ?? '',
};
const READ = {
  money: (s) => AT.parseNumber(s), number: (s) => AT.parseNumber(s), text: (s) => s.trim(), date: (s) => (!s || (s >= '1990' && s < '2100') ? s : NaN),
  pct: (s) => { const v = AT.parseNumber(s); return v == null || Number.isNaN(v) ? v : AT.round(/%/.test(s) ? v : v / 100, 8); },
};
const WRONG = { money: 'Enter an amount, such as 1,500,000.', number: 'Enter a number.', pct: 'Enter a percentage, such as 5.', date: 'Enter a date between 1990 and 2099.' };

/**
 * A text box that holds one kind of value. onsave gets the value when the user
 * leaves the box or presses Enter. Something that can't be read stays in the
 * box with a message, and the last good value is kept. check gives the message
 * for a value that can be read but isn't allowed. A date that is being
 * typed waits as well, because browsers report "0002" while 2026 is typed.
 */
ui.input = ({ id, type = 'text', value, onsave, label, help, check, ...rest }) => {
  const error = h('div', { class: 'vf-field__msg vf-field__msg--error', id: `${id}-error`, hidden: true });
  let keys = false;
  const save = () => {
    if (!box.dataset.draft) return;
    delete box.dataset.draft;
    const v = READ[type](box.value), wrong = Number.isNaN(v) || box.validity.badInput ? WRONG[type] : v == null || v === '' ? '' : check?.(v) ?? '', bad = Boolean(wrong);
    box.setAttribute('aria-invalid', bad); error.hidden = !bad; error.textContent = wrong;
    if (!bad) { box.value = SHOWN[type](v); onsave(v); }
  };
  const box = h('input', {
    id, class: 'vf-input__el', type: type === 'date' ? 'date' : 'text', inputmode: ['money', 'number', 'pct'].includes(type) ? 'decimal' : null, value: SHOWN[type](value), autocomplete: 'off', 'aria-label': label, 'aria-describedby': help ? `${id}-help` : null,
    oninput: () => { box.dataset.draft = '1'; }, onchange: () => { if (type !== 'date' || !keys) save(); }, onblur: save,
    onkeydown: (e) => { keys = e.key !== 'Enter'; if (!keys) save(); }, onpointerdown: () => { keys = false; },
    ...rest,
  });
  return h('div', { class: 'at-control' }, h('div', { class: 'vf-input' }, type === 'money' && h('span', { class: 'vf-input__before' }, '$'), box, type === 'pct' && h('span', { class: 'at-after' }, '%')), error);
};

/** A box for longer text. It saves as you type and tells the page when you leave it. */
ui.area = ({ id, value, onsave, onleave, rows = 4, label, ...rest }) => h('textarea', { id, class: 'at-area', rows, 'aria-label': label, value: value ?? '', oninput: (e) => { e.target.dataset.draft = '1'; onsave(e.target.value); }, onblur: (e) => { if (!e.target.dataset.draft) return; delete e.target.dataset.draft; onleave?.(); }, ...rest });

/** A list to choose from. While it may be open the page isn't redrawn, because that would close it. */
const opened = (e) => { e.currentTarget.dataset.draft = '1'; }, closed = (e) => { delete e.currentTarget.dataset.draft; };
ui.pick = ({ id, value, options, onsave, label, ...rest }) => h('div', { class: 'vf-select' },
  h('select', { id, class: 'vf-select__el', 'aria-label': label, onpointerdown: opened, onkeydown: opened, onblur: closed, onchange: (e) => { closed(e); onsave(e.target.value); }, ...rest }, options.map(([v, name]) => h('option', { value: v, selected: String(v) === String(value) }, name))),
  h('span', { class: 'vf-select__chevron' }, ui.icon('ChevronDown', 16)));

ui.tick = ({ id, label, checked, onsave, ...rest }) => h('label', { class: `vf-check${rest.disabled ? ' vf-check--disabled' : ''}` },
  h('input', { id, class: 'vf-check__input', type: 'checkbox', checked, onchange: (e) => onsave(e.target.checked), ...rest }), h('span', { class: 'vf-check__box' }, ui.icon('Checkmark', 16)), h('span', null, label));

/** A row of choices where one is on. */
ui.choices = ({ id, label, value, options, onsave, disabled }) => h('div', { class: 'vf-seg', role: 'radiogroup', 'aria-label': label, id }, options.map(([v, name], i) => h('button', {
  type: 'button', role: 'radio', id: `${id}-${v}`, 'aria-checked': v === value ? 'true' : 'false', tabindex: v === value || (i === 0 && !options.some(([x]) => x === value)) ? 0 : -1, class: `vf-seg__opt${v === value ? ' is-on' : ''}`, disabled, onclick: () => onsave(v),
  onkeydown: (e) => { const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!step) return; e.preventDefault(); const [next] = options[(i + step + options.length) % options.length]; onsave(next); queueMicrotask(() => document.getElementById(`${id}-${next}`)?.focus()); },
}, name)));

ui.search = ({ id, value, placeholder, oninput }) => h('div', { class: 'vf-search' }, h('span', { class: 'vf-search__icon' }, ui.icon('Search', 16)), h('input', { id, class: 'vf-search__input', type: 'search', value: value ?? '', placeholder, 'aria-label': placeholder, autocomplete: 'off', oninput: (e) => oninput(e.target.value) }));

/** A place to drop or choose a file. main makes it the page's main step. */
ui.drop = ({ id, text, accept, onfile, actions, main = true }) => {
  const input = h('input', { type: 'file', id, class: 'vf-sr', accept, onchange: () => { if (input.files[0]) onfile(input.files[0]); input.value = ''; } });
  const zone = h('div', {
    class: 'at-drop',
    ondragover: (e) => { e.preventDefault(); zone.classList.add('is-over'); }, ondragleave: () => zone.classList.remove('is-over'),
    ondrop: (e) => { e.preventDefault(); e.stopPropagation(); zone.classList.remove('is-over'); const f = e.dataTransfer?.files?.[0]; if (f) onfile(f); },
  }, h('p', { class: 'at-drop__text' }, text), h('div', { class: 'at-row' }, h('label', { class: `vf-btn${main ? ' vf-btn--primary' : ''}`, for: id }, ui.icon('ArrowUpload'), h('span', { class: 'vf-btn__label' }, 'Choose file')), actions), input);
  return zone;
};

// ---------------------------------------------------- dialogs and notices

let dialogs = 0;
/**
 * Show a dialog or a side panel. title, sub, body and foot are drawn again by
 * draw(). Closing keeps what was being typed and puts the focus back where it
 * was. Returns { close, draw, top }.
 */
ui.dialog = ({ title, sub, body, foot, side = false, onclose }) => {
  const from = document.activeElement?.id, name = `dialog-${++dialogs}`, box = h('dialog', { class: side ? 'at-side' : 'at-dialog', 'aria-labelledby': name });
  const settle = () => { if (box.contains(document.activeElement)) document.activeElement.blur(); };
  const api = { close: () => { settle(); box.close(); }, draw: null, top: () => document.getElementById(name).focus() };
  api.draw = () => {
    const focus = box.contains(document.activeElement) ? document.activeElement.id : '', top = box.querySelector('.at-dialog__body')?.scrollTop ?? 0;
    const parts = typeof title === 'function' ? title() : title, below = typeof sub === 'function' ? sub() : sub;
    box.replaceChildren(
      h('header', { class: 'at-dialog__head' }, h('div', { class: 'at-card__titles' }, h('h2', { id: name, class: 'vf-drawer__title', tabindex: -1 }, parts), below && h('p', { class: 'at-card__sub' }, below)), ui.button('', { icon: 'Dismiss', kind: 'subtle', title: 'Close', id: `${name}-close`, onclick: api.close })),
      h('div', { class: 'at-dialog__body' }, body(api)), foot ? h('footer', { class: 'at-dialog__foot' }, foot(api)) : '');
    box.querySelector('.at-dialog__body').scrollTop = top;
    if (focus) document.getElementById(focus)?.focus();
  };
  box.addEventListener('close', () => { box.remove(); onclose?.(); if (from) document.getElementById(from)?.focus(); });
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') settle(); });
  box.addEventListener('click', (e) => { if (e.target === box && side) api.close(); });
  api.draw();
  document.body.append(box);
  box.showModal();
  (box.querySelector('[data-first]') ?? document.getElementById(name)).focus();
  return api;
};

/** Ask before doing something that can't be undone. Resolves to true or false. */
ui.confirm = ({ title, text, yes, danger }) => new Promise((done) => {
  let answer = false;
  ui.dialog({
    title, body: () => [text].flat().map((t) => h('p', null, t)), onclose: () => done(answer),
    foot: (d) => [ui.button(yes, { kind: danger ? 'destructive' : 'primary', id: 'confirm-yes', onclick: () => { answer = true; d.close(); } }), ui.button('Cancel', { 'data-first': true, id: 'confirm-no', onclick: d.close })],
  });
});

/** A short notice in the corner, also read out by screen readers. */
ui.toast = (text, kind = 'success') => {
  const box = document.getElementById('toasts'), note = h('div', { class: 'vf-toast' }, h('span', { class: `vf-toast__icon--${kind}` }, ui.icon({ success: 'CheckmarkCircle', error: 'ErrorCircle', info: 'Info' }[kind])), h('div', { class: 'vf-toast__body' }, text), ui.button('', { icon: 'Dismiss', kind: 'subtle', small: true, title: 'Dismiss', onclick: () => note.remove() }));
  box.append(note);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => note.remove(), kind === 'error' ? 12000 : 5000);
};
