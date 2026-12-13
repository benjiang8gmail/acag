// A small XML reader for Hansard transcript files: elements, attributes and text, in document order.
// It ignores comments, processing instructions and namespaces, which these files don't rely on.
const { decodeEntities } = require('./common');

function parseXml(xml) {
  const root = { name: '#root', attrs: {}, children: [], parent: null };
  let cur = root;
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([^\s>]+)\s*>|<([^\s>\/!?]+)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>|([^<]+)/g;
  for (const m of xml.matchAll(re)) {
    if (m[1] != null) cur.children.push(m[1]);
    else if (m[2]) { if (cur.parent) cur = cur.parent; }
    else if (m[3]) {
      const attrs = {};
      for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decodeEntities(a[2] ?? a[3]);
      const node = { name: m[3], attrs, children: [], parent: cur };
      cur.children.push(node);
      if (!m[5]) cur = node;
    } else if (m[6]) cur.children.push(decodeEntities(m[6]));
  }
  return root;
}

// All text under a node, in order.
function textOf(node) {
  if (typeof node === 'string') return node;
  let out = '';
  for (const c of node.children) out += textOf(c);
  return out;
}
const child = (node, name) => node.children.find((c) => c.name === name) || null;
const children = (node, name) => node.children.filter((c) => c.name === name);
// Every descendant element with that name, in document order.
function descendants(node, name, out = []) {
  for (const c of node.children) {
    if (typeof c === 'string') continue;
    if (c.name === name) out.push(c);
    descendants(c, name, out);
  }
  return out;
}

module.exports = { parseXml, textOf, child, children, descendants };
