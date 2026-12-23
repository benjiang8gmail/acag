// Loads the engine into Node exactly as the page does: every file is plain
// script that adds to one object, AT.
const fs = require('fs'), path = require('path');

const root = path.join(__dirname, '..', 'src', 'engine');
const files = () => [...['core.js', 'files.js', 'framework.js'].map((f) => path.join(root, f)), ...fs.readdirSync(path.join(root, 'tools')).filter((f) => f.endsWith('.js')).sort().map((f) => path.join(root, 'tools', f)), ...['workpaper.js', 'engagement.js', 'service.js'].map((f) => path.join(root, f))];

const load = () => {
  const AT = {};
  for (const f of files()) new Function('AT', `'use strict';\n${fs.readFileSync(f, 'utf8')}\n//# sourceURL=${f}`)(AT);
  return AT;
};

module.exports = { load, files };
