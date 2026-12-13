// Writes stance.fragment.html, the template for Hansards_with_sentiment_analysis.html, from hansards.fragment.html.
// Same layout and filters; the sentiment becomes the stance towards the Auditor-General and their office
// (attack, support or neutral, as defined in STANCE.md), and the target becomes what about the office is at issue.
// Run it again whenever hansards.fragment.html changes. Every replacement must match exactly once.
const fs = require('fs');
const path = require('path');

let s = fs.readFileSync(path.join(__dirname, 'hansards.fragment.html'), 'utf8');
const rep = (from, to) => {
  const n = typeof from === 'string' ? s.split(from).length - 1 : (s.match(new RegExp(from.source, 'g')) || []).length;
  if (n !== 1) throw new Error(`expected one match, found ${n}: ${String(from).slice(0, 70)}`);
  s = s.replace(from, () => to);
};

rep('<title>Auditor-General in Hansard: sentiment</title>', '<title>Auditor-General in Hansard: sentiment about the office</title>');
rep('marked as attack, praise or neutral', 'marked as attacking, supporting or neutral towards the Auditor-General and audit office');
rep('/* Sentiment: red is used to attack, blue to praise, grey is neither.', '/* Stance on the office: red attacks the Auditor-General or audit office, blue supports it, grey is neither.');
rep('<label for="f-sent">Sentiment</label>', '<label for="f-sent">Stance on the office</label>');
rep('<label for="f-who">Who is attacked or praised</label>', '<label for="f-who">What about the office</label>');
rep(/<h2 id="h-sent">Sentiment<\/h2><p>[^<]*<\/p>/, '<h2 id="h-sent">Sentiment about the Auditor-General and office</h2><p>Whether each contribution attacks, supports or is neutral towards the Auditor-General or audit office itself. Numbers follow your filters, and each contribution counts once.</p>');
rep(/<p class="sent-note">[^\n]*<\/p>/, '<p class="sent-note">Most references cite an audit or table a report without judging the office, so they are neutral. Red and blue mark only comments about the office itself: its findings, independence, powers, funding or conduct. <span class="ai-tag">AI classified</span></p>');
rep('<h3>Who is being attacked or praised <span class="ai-tag">AI classified</span></h3>', '<h3>What about the office is attacked or supported <span class="ai-tag">AI classified</span></h3>');
rep('<h3>What is being attacked and praised <span class="ai-tag">AI summary</span></h3>', '<h3>What is being attacked and supported <span class="ai-tag">AI classified</span></h3>');

rep(/  const SENT = \[\n[\s\S]*?\n  \];\n/, `  const SENT = [
    { key: 'attack', label: 'Attack', colour: 'red', glyph: '\\u2212', cls: 's-atk', define: 'Attacks, dismisses or undermines the Auditor-General or audit office' },
    { key: 'neutral', label: 'Neutral', colour: 'grey', glyph: '\\u00b7', cls: 's-neu', define: 'Neither attacks nor supports the office' },
    { key: 'praise', label: 'Support', colour: 'blue', glyph: '+', cls: 's-prs', define: 'Supports, defends or praises the Auditor-General or audit office' },
  ];
`);
rep(/  const WHO = \[\n[\s\S]*?\n  \];\n/, `  const WHO = [
    { key: 'findings', label: 'Findings and reports' },
    { key: 'independence', label: 'Independence' },
    { key: 'powers', label: 'Powers and role' },
    { key: 'resources', label: 'Funding and resources' },
    { key: 'conduct', label: 'Conduct and competence' },
    { key: 'general', label: 'The office in general' },
  ];
`);
rep(/  const pillText = \(r\) => [^\n]*\n/, "  const pillText = (r) => (r.sn === 'neutral' ? 'Neutral about the office' : `${r.sn === 'attack' ? 'Attacks' : 'Supports'} the office${r.who && r.who !== 'general' ? `: ${WHOMAP[r.who].label.toLowerCase()}` : ''}`);\n");
rep("sentTable('st-who', 'Who is being attacked or praised', 'Target', WHO.map(", "sentTable('st-who', 'What about the office is attacked or supported', 'Aspect', WHO.map(");
rep('% attack, ${pct(sc.praise, sc.n)}% praise, ', '% attack, ${pct(sc.praise, sc.n)}% support, ');
rep("title: 'How the member used the reference (AI classified)'", "title: 'Stance towards the Auditor-General and audit office (AI classified)'");
rep('bits.push(`Sentiment: ${SENTMAP[state.sent].label}`);', 'bits.push(`Stance: ${SENTMAP[state.sent].label}`);');
rep('bits.push(`Target: ${WHOMAP[state.who].label}`);', 'bits.push(`About: ${WHOMAP[state.who].label}`);');
rep("fillSelect('f-sent', 'All sentiment',", "fillSelect('f-sent', 'Any stance',");
rep("fillSelect('f-who', 'Any target', WHO.map((w) => [w.key, `Target: ${w.label}`]));", "fillSelect('f-who', 'Any aspect', WHO.map((w) => [w.key, `About: ${w.label}`]));");
rep("'Sentiment', 'Target', 'What is attacked or praised'", "'Stance on the office', 'About', 'What is attacked or supported'");
rep("'What is being praised');", "'What is being supported');");

fs.writeFileSync(path.join(__dirname, 'stance.fragment.html'), s);
console.log('wrote stance.fragment.html');
