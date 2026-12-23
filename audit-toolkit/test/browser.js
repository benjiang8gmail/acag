// Drives the built page in a real browser, the way an auditor would use it.
// Needs Playwright with Chromium. Run "node build.js" first, then:
//
//   node test/browser.js [part of a flow's name]

const assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path');
const { chromium } = require('playwright');
const { load } = require('./load.js');

const AT = load(), PAGE = `file://${path.join(__dirname, '..', 'index.html')}`, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'toolkit-'));
const flows = [], flow = (name, run) => flows.push({ name, run });

/** Write one of a tool's sample files to disk, as a client would send it. */
const sampleFile = (tool, input, { rows = (r) => r } = {}) => { const s = AT.getTool(tool).sample().inputs[input], file = path.join(dir, `${tool}-${input}-${Math.random().toString(36).slice(2, 8)}.csv`); fs.writeFileSync(file, AT.toCSV(rows(s.rows))); return file; };
const expected = (tool, inputs, eng = AT.newEngagement()) => { const s = AT.loadSample(AT.getTool(tool)); return AT.run(AT.getTool(tool), { inputs: Object.fromEntries(inputs.map((i) => [i, s.inputs[i]])), settings: {}, entries: {} }, eng).result; };

const ready = (p) => p.waitForFunction(() => document.querySelector('.vf-nav__count') && !document.querySelector('.at-skel') && document.getElementById('busy').hidden);
const calm = (p) => p.waitForFunction(() => document.getElementById('busy').hidden).then(() => p.waitForTimeout(60));
const text = (p, sel) => p.locator(sel).first().innerText();
const go = async (p, to) => { await p.evaluate((x) => { location.hash = x; }, to); await p.waitForTimeout(60); };
const upload = async (p, tool, input, file) => { await p.setInputFiles(`#file-${tool}-${input}`, file); await p.locator(`#card-${input} .at-file__name`).waitFor(); await calm(p); };
const saved = async (p, click) => { const [d] = await Promise.all([p.waitForEvent('download'), click()]); const file = path.join(dir, `${Math.random().toString(36).slice(2, 8)}-${d.suggestedFilename()}`); await d.saveAs(file); return file; };
const newEngagement = async (p, { agency = 'Test Shire', user = 'Alex Tester', materiality = '1,500,000' } = {}) => {
  await p.click('#banner-new'); await p.fill('#new-agency', agency); await p.fill('#new-materiality', materiality); await p.fill('#new-performance', '1125000'); await p.fill('#new-trivial', '75,000'); await p.fill('#new-user', user); await p.click('#new-start');
  await p.waitForFunction(() => !document.querySelector('.at-banner')); await calm(p);
};
const eng = { ...AT.newEngagement(), agency: 'Test Shire', materiality: 1500000, performance: 1125000, trivial: 75000 };

flow('opens on the made-up council with every tool run', async (p) => {
  assert.equal(await text(p, '#page-title'), 'Audit tools');
  const tiles = await p.locator('.at-tile__value').allInnerTexts(), found = AT.sum(AT.tools, (t) => AT.run(t, AT.loadSample(t), AT.sampleEngagement()).result.exceptions.length);
  assert.match(await text(p, '.at-tiles'), new RegExp(`${found} found so far`));
  assert.equal(tiles[2], '4 of 20');
  assert.equal(await p.locator('#tools tbody tr').count(), 20);
  await p.fill('#home-search', 'parliament'); assert.equal(await p.locator('#tools tbody tr').count(), 1);
  await p.fill('#home-search', 'no such tool'); assert.match(await text(p, '#tools'), /No tool matches/);
});

flow('takes own files from loading to a reviewed workpaper', async (p) => {
  await newEngagement(p);
  assert.equal(await p.locator('#tools .vf-badge:has-text("Not started")').count(), 20);
  await go(p, 'assets-data');
  for (const i of AT.getTool('assets').inputs) await upload(p, 'assets', i.id, sampleFile('assets', i.id));
  await p.click('#run'); await p.locator('#exceptions').waitFor();
  const want = expected('assets', AT.getTool('assets').inputs.map((i) => i.id), eng);
  assert.match(await text(p, '#exceptions .vf-filterbar__count'), new RegExp(`${want.exceptions.length} of ${want.exceptions.length} exceptions`));

  // Respond to one as an error. Escape must not lose what was typed.
  const first = want.exceptions[0];
  await p.locator('#exceptions .at-rowlink').first().click();
  assert.equal(await text(p, 'dialog .vf-drawer__title'), first.ref);
  await p.click('#x-status-error'); await p.fill('#x-amount', '-12,345.67'); await p.keyboard.press('Escape');
  await p.waitForFunction(() => !document.querySelector('dialog')); await go(p, 'errors');
  assert.match(await text(p, '#every-error'), /−\$12,346/);
  await go(p, 'assets-results');

  // Signing explains what is missing, then works once it is done.
  await go(p, 'assets-paper'); await p.click('#sign-prepared');
  assert.match(await text(p, '#signoff [role="alert"]'), /Not signed yet\..*Clear \d+ exceptions/s);
  await go(p, 'assets-results');
  for (let n = 0; n < 3; n++) {
    await p.locator('#exceptions tr:has(.vf-badge:has-text("To clear")) .at-rowlink').first().click();
    await p.click('#x-status-explained'); await p.fill('#x-note', 'Checked to the source document.');
    if (await p.locator('#x-same').count()) { await p.click('#x-same'); await p.click('#confirm-yes'); }
    await p.click('#x-done'); await p.waitForFunction(() => !document.querySelector('dialog')); await p.waitForTimeout(40);
  }
  // Clear the rest the way the panel does, to save time.
  await p.evaluate(() => { const st = AT.toolState('assets'); for (const x of st.result.exceptions) if (AT.responseOf(st, x).status === 'open') AT.respond(st, x, { status: 'explained', note: 'Checked.' }); AT.changed('assets'); });
  await go(p, 'assets-data');
  await p.fill('#assets-register-ledger', '62827586.63'); await p.keyboard.press('Tab'); await p.waitForTimeout(60);
  assert.match(await text(p, '#card-register .at-ledger'), /Agrees to the ledger/);
  await go(p, 'assets-paper');
  await p.fill('#conclusion-assets', 'The register is accurate apart from the errors listed.'); await p.click('#sign-prepared'); await p.waitForTimeout(80);
  assert.match(await text(p, '#signoff'), /Prepared by\s*Alex Tester/);
  assert.equal(await p.locator('#sign-reviewed').isDisabled(), true, 'the preparer can’t also review');
  assert.equal(await p.locator('#conclusion-assets').isDisabled(), true); assert.equal(await p.locator('#run').isDisabled(), true);
  await p.click('#me'); await p.fill('#my-name', 'Sam Reviewer'); await p.click('#name-save'); await p.waitForTimeout(80);
  await p.click('#sign-reviewed'); await p.waitForTimeout(80);
  assert.match(await text(p, '#signoff'), /Reviewed by\s*Sam Reviewer/);

  // The exported workbook holds the same record.
  const book = await AT.openWorkbook(fs.readFileSync(await saved(p, () => p.click('#export')))), rows = (await book.readSheet(1)).rows, front = (await book.readSheet(0)).rows.map((r) => r.join(' | ')).join('\n');
  assert.equal(rows.length - 1, want.exceptions.length); assert.match(front, /Prepared by \| Alex Tester/); assert.match(front, /Reviewed by \| Sam Reviewer/); assert.match(front, /Test Shire/);
  assert.equal(rows.slice(1).some((r) => r.includes('To clear')), false);

  // Reopening needs a reason and removes both sign-offs.
  await p.click('#sign-reopen'); await p.click('#reopen-yes'); assert.equal(await p.locator('dialog').count(), 1, 'a reason is needed');
  await p.fill('#reopen-why', 'A late adjustment arrived.'); await p.click('#reopen-yes'); await p.waitForTimeout(80);
  assert.match(await text(p, '#signoff'), /Prepared by\s*Not signed/); assert.match(await text(p, '#activity'), /Reopened after Alex Tester and Sam Reviewer had signed\. Reason: A late adjustment arrived\./);
});

flow('saves and opens an engagement, with and without the client’s rows', async (p) => {
  await newEngagement(p); await go(p, 'grants-data');
  const files = {};
  for (const i of AT.getTool('grants').inputs) { files[i.id] = sampleFile('grants', i.id); await upload(p, 'grants', i.id, files[i.id]); }
  await p.click('#run'); await p.locator('#exceptions').waitFor();
  const count = await text(p, '#exceptions .vf-filterbar__count');
  await p.locator('#exceptions .at-rowlink').first().click(); await p.click('#x-status-explained'); await p.fill('#x-note', 'Agreed to the deed.'); await p.click('#x-done');
  await p.click('#save'); await p.check('#save-data'); const full = await saved(p, () => p.click('#save-now'));
  await p.click('#save'); await p.uncheck('#save-data'); const slim = await saved(p, () => p.click('#save-now'));
  assert.ok(fs.statSync(full).size > fs.statSync(slim).size); assert.equal(fs.readFileSync(slim, 'utf8').includes('"rows":[["'), false, 'client rows are left out unless asked for');

  for (const [file, whole] of [[full, true], [slim, false]]) {
    await p.reload(); await ready(p); await p.click('#open'); await p.setInputFiles('#open-file', file); await p.waitForFunction(() => /opened/i.test(document.getElementById('toasts').innerText)); await calm(p);
    assert.equal(await p.locator('.at-banner').count(), 0); assert.match(await text(p, '.vf-pagehead__meta'), /Test Shire/);
    await go(p, 'grants-results'); assert.equal(await text(p, '#exceptions .vf-filterbar__count'), count); assert.equal(await p.locator('#exceptions .vf-badge:has-text("Explained")').count(), 1);
    if (whole) { await p.click('#run'); await calm(p); assert.equal(await text(p, '#exceptions .vf-filterbar__count'), count); } else {
      await p.click('#run'); await calm(p); assert.match(await text(p, '#main'), /The rows weren’t saved/);
      await go(p, 'grants-data');
      for (const [i, f] of Object.entries(files)) { await p.setInputFiles(`#file-grants-${i}`, f); await calm(p); }
      assert.match(await text(p, '#toasts'), /same file as before/); await p.click('#run'); await calm(p); await go(p, 'grants-results');
      assert.equal(await text(p, '#exceptions .vf-filterbar__count'), count); assert.equal(await p.locator('#exceptions .vf-badge:has-text("Explained")').count(), 1, 'the response still stands');
    }
  }
});

flow('reads the right sheet of an Excel workbook and lets you choose another', async (p) => {
  await newEngagement(p); await go(p, 'grants-data');
  const rows = AT.getTool('grants').sample().inputs.payments.rows, file = path.join(dir, 'payments.xlsx');
  fs.writeFileSync(file, await AT.writeWorkbook([{ name: 'Read me', rows: [['Prepared by the client'], ['See the next sheet']] }, { name: 'Payments 2026', rows: [['Grant payments'], [], ...rows] }]));
  await upload(p, 'grants', 'payments', file);
  assert.equal(await p.locator('#file-grants-payments-sheet').inputValue(), '1'); assert.equal(await p.locator('#file-grants-payments-head').inputValue(), '2');
  assert.match(await text(p, '#card-payments'), /Loaded/);
  await p.selectOption('#file-grants-payments-sheet', '0'); await calm(p); assert.match(await text(p, '#card-payments'), /Columns missing/);
  await p.selectOption('#file-grants-payments-sheet', '1'); await calm(p); assert.match(await text(p, '#card-payments'), /Loaded/);
});

flow('takes pasted rows', async (p) => {
  await newEngagement(p); await go(p, 'commitments-data');
  const rows = AT.getTool('commitments').sample().inputs.contracts.rows;
  await p.click('#file-commitments-contracts-paste'); await p.fill('#paste-text', rows.map((r) => r.join('\t')).join('\n')); await p.click('#paste-use'); await p.locator('#card-contracts .at-file__name').waitFor(); await calm(p);
  await p.click('#run'); await p.locator('#exceptions').waitFor();
  assert.match(await text(p, '#exceptions .vf-filterbar__count'), new RegExp(`of ${expected('commitments', ['contracts'], eng).exceptions.length} exception`));
});

flow('samples, takes typed results and works out the limit', async (p) => {
  await newEngagement(p); await go(p, 'sampling-data'); await upload(p, 'sampling', 'items', sampleFile('sampling', 'items', { rows: (r) => r.slice(0, 25) }));
  await p.click('#run'); await p.locator('#table-sample').waitFor();
  const tile = (n) => p.locator('.at-tile__value').nth(n).innerText(), rows = p.locator('#table-sample tbody tr'), items = await rows.count();
  assert.equal(Number(await tile(2)), items); assert.equal(await tile(3), '—', 'no limit until every item is tested');
  for (let i = 0; i < items; i++) {
    const booked = AT.parseNumber(await rows.nth(i).locator('td').nth(2).locator('span').first().innerText());
    await rows.nth(i).locator('.at-entry--money input').fill(String(i ? booked : AT.round(booked * 0.9))); await p.keyboard.press('Tab'); await rows.nth(i).locator('select').selectOption('yes');
  }
  await p.waitForFunction(() => document.querySelectorAll('.at-tile__value')[2].textContent === '0'); await calm(p);
  assert.match(await tile(3), /^\$[\d,]+$/); assert.match(await text(p, '#exceptions'), /Amount is wrong/);
  await go(p, 'sampling-setup'); assert.match(await p.locator('#set-sampling-seed').inputValue(), /^\d+$/, 'the seed is recorded');
});

flow('reopens a response when a later run finds something different', async (p) => {
  await newEngagement(p); await go(p, 'commitments-data'); await upload(p, 'commitments', 'contracts', sampleFile('commitments', 'contracts'));
  await p.click('#run'); await p.locator('#exceptions').waitFor();
  const want = expected('commitments', ['contracts'], eng), x = want.exceptions.find((e) => e.amount && e.rule === 'calc') ?? want.exceptions.find((e) => e.amount), open = (key) => p.locator(`[id="x-${key}"]`);
  await open(x.key).click(); await p.click('#x-status-explained'); await p.fill('#x-note', 'Fine.'); await p.click('#x-done'); await p.waitForTimeout(60);
  // Running again on the same data keeps the response.
  await p.click('#run'); await calm(p); assert.equal(await p.locator('#exceptions .vf-badge:has-text("Explained")').count(), 1);
  // The same contract now has a different amount.
  const c = AT.getTool('commitments'), s = c.sample().inputs.contracts.rows, map = AT.matchColumns(c.inputs[0].columns, s[0]), at = map.reported >= 0 ? map.reported : map[c.inputs[0].total];
  await go(p, 'commitments-data');
  await p.setInputFiles('#file-commitments-contracts-swap', sampleFile('commitments', 'contracts', { rows: (r) => r.map((row, i) => (i === x.at[1] - 1 ? row.map((v, k) => (k === at ? AT.round(AT.parseNumber(v) + 50000) : v)) : row)) })); await calm(p);
  await p.click('#run'); await p.waitForTimeout(150); await calm(p);
  assert.equal(await p.locator('#exceptions .vf-badge:has-text("Explained")').count(), 0); await open(x.key).click(); assert.match(await text(p, 'dialog'), /This has changed since your last response/);
});

flow('shows text from files as text, whatever it holds', async (p) => {
  const nasty = '<img src=x onerror="window.hacked=1"><script>window.hacked=2</script>', calls = [];
  p.on('request', (r) => { if (!/^(file|blob|data):/.test(r.url())) calls.push(r.url()); });
  await newEngagement(p, { agency: nasty }); await go(p, 'commitments-data');
  await upload(p, 'commitments', 'contracts', sampleFile('commitments', 'contracts', { rows: (r) => r.map((row, i) => (i ? row.map((v, k) => (k < 2 ? `${nasty}${v}` : v)) : row)) }));
  await p.click('#run'); await p.locator('#exceptions').waitFor(); await p.locator('#exceptions .at-rowlink').first().click(); await p.waitForTimeout(100);
  assert.match(await text(p, 'dialog'), /<img src=x/); await p.keyboard.press('Escape');
  for (const r of ['commitments-paper', 'home', 'errors', 'engagement']) await go(p, r);
  assert.equal(await p.evaluate(() => window.hacked), undefined); assert.equal(await p.locator('main img').count(), 0); assert.deepEqual(calls, []);
});

flow('works from the keyboard', async (p) => {
  await go(p, 'grants-results');
  const row = p.locator('#exceptions .at-rowlink').first(), id = await row.getAttribute('id');
  await row.focus(); await p.keyboard.press('Enter'); await p.locator('dialog').waitFor();
  assert.equal(await p.evaluate(() => document.activeElement.tagName), 'H2');
  await p.keyboard.press('Escape'); await p.waitForTimeout(80); assert.equal(await p.evaluate(() => document.activeElement.id), id, 'focus goes back to the row');
  // Arrow keys move between responses.
  await p.keyboard.press('Enter'); await p.locator('#x-status-open').focus(); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(60);
  assert.equal(await p.evaluate(() => document.activeElement.id), 'x-status-explained'); assert.equal(await p.locator('#x-status-explained').getAttribute('aria-checked'), 'true'); await p.keyboard.press('Escape');
  await p.waitForTimeout(80); await p.keyboard.press('Control+Home');
  await go(p, 'home'); await p.locator('#skip').focus(); await p.keyboard.press('Enter'); assert.equal(await p.evaluate(() => document.activeElement.id), 'page-title');
});

flow('waits for a whole date before using it', async (p) => {
  await go(p, 'engagement'); await p.locator('#eng-balance').focus(); await p.keyboard.type('06302025'); await p.waitForTimeout(80);
  assert.equal(await p.locator('#eng-balance').inputValue(), '2025-06-30'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.waitForTimeout(80);
  await go(p, 'home'); assert.match(await text(p, '.vf-pagehead__meta'), /30 June 2025/);
  assert.match(await text(p, '#tools'), /Signed, now out of date/, 'signed work is marked when the dates change');
});

flow('checks each setting, records a change and puts it back', async (p) => {
  await go(p, 'pay-setup'); const box = p.locator('#set-pay-discount'), type = async (v) => { await box.fill(v); await box.press('Tab'); };
  const shows = (value, { error = '', changed = false } = {}) => p.waitForFunction(([v, e, c]) => {
    const el = document.getElementById('set-pay-discount'), said = document.getElementById('set-pay-discount-error');
    return el?.value === v && (e ? el.getAttribute('aria-invalid') === 'true' && said.textContent.includes(e) : el.getAttribute('aria-invalid') !== 'true') && document.getElementById('settings').innerText.includes('Changed from 4.844%') === c;
  }, [value, error, changed]);
  await shows('4.844');
  // A value the tool can't use stays in the box with a message, and isn't used.
  await type('250'); await shows('250', { error: 'from −50% to 100%' });
  await type('five'); await shows('five', { error: 'Enter a percentage' });
  await type('3.5%'); await shows('3.5', { changed: true });
  // The results no longer match the settings, and after a new run the workpaper gives the rate used.
  await p.click('#tab-results'); await p.locator('#main :text("These results are out of date.")').waitFor();
  await p.locator('#main button:has-text("Run")').first().click(); await calm(p); await go(p, 'pay-paper'); await p.locator('#main :text("3.5%")').first().waitFor();
  // Clearing a box, or choosing "Put it back", returns to the starting value.
  await go(p, 'pay-setup'); await shows('3.5', { changed: true }); await type(''); await shows('4.844');
  await type('3'); await shows('3', { changed: true }); await p.click('#set-pay-discount-back'); await shows('4.844');
});

flow('warns before unsaved work is lost', async (p) => {
  await newEngagement(p); await p.click('#open'); assert.match(await text(p, 'dialog'), /changes that aren’t saved/); await p.click('#confirm-no'); await p.waitForFunction(() => !document.querySelector('dialog'));
  await go(p, 'engagement'); await p.click('#eng-sample'); await p.click('#confirm-yes'); await ready(p); assert.equal(await p.locator('.at-banner').count(), 1);
});

flow('has no way out to the network', async (p) => {
  const policy = await p.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content'); assert.match(policy, /default-src 'none'/); assert.match(policy, /connect-src 'none'/);
  assert.equal(await p.evaluate(() => fetch('https://example.com/').then(() => 'sent', () => 'stopped')), 'stopped');
  assert.equal(await p.evaluate(() => { const s = document.createElement('script'); s.textContent = 'window.ran = 1'; document.body.append(s); return window.ran; }), undefined);
});

(async () => {
  const only = process.argv[2]?.toLowerCase(), list = flows.filter((f) => !only || f.name.toLowerCase().includes(only)), browser = await chromium.launch(), queue = [...list];
  let failed = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true, locale: 'en-US' }), p = await context.newPage(), faults = [], start = Date.now();
      p.setDefaultTimeout(8000); p.on('pageerror', (e) => faults.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Content Security Policy|net::ERR/.test(m.text())) faults.push(m.text()); });
      p.on('dialog', (d) => d.accept());
      try { await p.goto(PAGE); await ready(p); await f.run(p); assert.deepEqual(faults, []); console.log(`ok    ${f.name} (${((Date.now() - start) / 1000).toFixed(1)} s)`); } catch (e) { failed++; console.log(`FAIL  ${f.name}\n      ${String(e.stack ?? e).split('\n').slice(0, 14).join('\n      ')}`); await p.screenshot({ path: path.join(dir, `fail-${flows.indexOf(f)}.png`) }).catch(() => {}); console.log(`      ${path.join(dir, `fail-${flows.indexOf(f)}.png`)}`); }
      await context.close();
    }
  }));
  await browser.close();
  if (!failed) fs.rmSync(dir, { recursive: true, force: true });
  console.log(failed ? `${failed} of ${list.length} flows failed` : `all ${list.length} flows passed`); process.exit(failed ? 1 : 0);
})();
