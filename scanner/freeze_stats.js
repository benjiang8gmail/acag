// Freezes the newest version's figures into data/versions.json, so its table in the Version history tab
// stays as released once a newer version adds or changes records.
// Run it BEFORE adding the next version's records to data/mentions.json:
//   node scanner/freeze_stats.js
const fs = require('fs');
const path = require('path');
const { statsOf } = require('./version_tab');

const DATA = path.join(__dirname, '..', 'data');
const file = path.join(DATA, 'versions.json');
const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
const rows = JSON.parse(fs.readFileSync(path.join(DATA, 'mentions.json'), 'utf8'));
const newest = doc.versions[0];
if (newest.stats) {
  console.log(`version ${newest.version} already has frozen stats: nothing changed`);
} else {
  newest.stats = statsOf(rows, newest.version);
  fs.writeFileSync(file, `${JSON.stringify(doc, null, 1)}\n`);
  const total = Object.values(newest.stats).reduce((n, s) => n + s.mentions, 0);
  console.log(`froze version ${newest.version}: ${Object.keys(newest.stats).length} parliaments, ${total} mentions`);
}
