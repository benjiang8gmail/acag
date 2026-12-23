// Puts the engine, the screens and the styles into one HTML file that works
// from a laptop with no connection. Needs Node 18 or later and nothing else.
//
//   node build.js                 writes index.html
//   node build.js --hosted FILE   also writes a copy without the page's own
//                                 security policy, for hosts that set one

const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { files: engineFiles } = require('./test/load.js');

const src = (...p) => path.join(__dirname, 'src', ...p), read = (f) => fs.readFileSync(f, 'utf8');
const screens = ['dom.js', 'sample.js', 'state.js', 'table.js', 'pages.js', 'tool.js', 'start.js'].map((f) => src('ui', f));

/** Each source file keeps its own names, as it does in the tests. */
const wrap = (file) => `// ---- ${path.relative(__dirname, file)}\n(function (AT) {\n${read(file).trim()}\n})(AT);`;

const icons = JSON.parse(read(src('brand', 'icons.json'))), page = read(src('ui', 'page.html'));
const screenText = screens.map(read).join('\n'), used = Object.fromEntries(Object.entries(icons).filter(([name]) => screenText.includes(`'${name}'`)));
const icon = (name) => { if (!icons[name]) throw new Error(`No icon called ${name}`); return `<svg class="vf-icon" viewBox="0 0 20 20" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="${icons[name]}"/></svg>`; };

/** Leave out component styles that no screen uses. */
const usedStyles = (css) => {
  const known = new Set([...`${screenText}${page}${read(src('ui', 'app.css'))}`.matchAll(/vf-[\w-]+/g)].map((m) => m[0])), prefixes = ['vf-btn--', 'vf-badge--', 'vf-msg--', 'vf-toast__icon--', 'vf-grid__'];
  const wanted = (selector) => [...selector.matchAll(/\.(vf-[\w-]+)/g)].every(([, c]) => known.has(c) || prefixes.some((p) => c.startsWith(p) && known.has(p)));
  let out = '', at = 0;
  while (at < css.length) {
    const open = css.indexOf('{', at);
    if (open < 0) { out += css.slice(at); break; }
    let depth = 1, end = open + 1;
    while (depth && end < css.length) { if (css[end] === '{') depth++; else if (css[end] === '}') depth--; end++; }
    const before = css.slice(at, open), selector = before.replace(/\/\*[\s\S]*?\*\//g, '').trim(), comments = (before.match(/\/\*[\s\S]*?\*\//g) ?? []).filter((c) => !c.includes('----------'));
    if (selector.startsWith('@media')) { const inner = usedStyles(css.slice(open + 1, end - 1)); if (inner.trim()) out += `${before.trim()} {${inner.trimEnd()}\n}\n`; } else if (selector.startsWith('@')) { if (css.includes(selector.split(/\s+/)[1])) out += `${selector} ${css.slice(open, end)}\n`; } else { const keep = selector.split(',').map((s) => s.trim()).filter(wanted); if (keep.length) out += `${comments.length ? `${comments.join('\n')}\n` : ''}${keep.join(', ')} ${css.slice(open, end)}\n`; }
    at = end;
  }
  return out;
};

/** Follow the device's dark setting when the page hasn't been told which theme to use. */
const tokens = read(src('brand', 'tokens.css')), dark = /\[data-theme="dark"\] \{([^}]*)\}/.exec(tokens)[1];
const styles = [tokens.trim(), `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) { color-scheme: dark; ${dark.trim()} } }`, usedStyles(read(src('brand', 'components.css'))).trim(), read(src('ui', 'app.css')).trim()].join('\n\n');
const engine = [`const AT = {};`, ...engineFiles().map(wrap)].join('\n\n'), screen = [`/*\n${read(src('brand', 'icons-licence.txt')).trim()}\n*/\n(function (AT) {\nAT.ICONS = ${JSON.stringify(used, null, 1)};\n})(AT);`, ...screens.map(wrap)].join('\n\n');
for (const [name, text] of Object.entries({ engine, screen })) if (/<\/script|<!--/i.test(text)) throw new Error(`The ${name} code holds text that would end the script early`);

const parts = { styles: `\n${styles}\n`, engine: `\n${engine}\n`, screens: `\n${screen}\n` }, hash = (t) => `'sha256-${crypto.createHash('sha256').update(t).digest('base64')}'`;
const policy = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${hash(parts.engine)} ${hash(parts.screens)}; style-src ${hash(parts.styles)}; worker-src blob:; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'">`;

const fill = (csp) => page.replace('<!--csp-->\n', csp ? `${csp}\n` : '').replace(/<!--icon:(\w+)-->/g, (_, n) => icon(n)).replace('<!--logo-->', () => read(src('brand', 'logo.svg')).trim())
  .replace('\n/*styles*/\n', () => parts.styles).replace('\n/*engine*/\n', () => parts.engine).replace('\n/*screens*/\n', () => parts.screens);

const write = (file, text) => { fs.writeFileSync(file, text); console.log(`${path.relative(process.cwd(), file) || file}  ${(text.length / 1024).toFixed(0)} KB`); };
write(path.join(__dirname, 'index.html'), fill(policy));
const at = process.argv.indexOf('--hosted');
if (at > 0) write(path.resolve(process.argv[at + 1]), fill(''));
