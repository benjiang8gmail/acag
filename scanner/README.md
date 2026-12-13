# Refreshing the Auditor-General Hansard data

`build.js` writes three pages, each a single file with its data built in:

- `../HansardsV2.html`: the dashboard.
- `../Hansards_with_sentiment_analysis.html`: the dashboard with each contribution marked as attacking, supporting or neutral towards the Auditor-General and their office.
- `../Hansards_with_impact.html`: the dashboard with an Impact tab.

`../index.html` and `../hansards.html` are version 1 as released. The build leaves them alone.

Since version 3.0 (9 December 2026) the pages cover nine parliaments, the Commonwealth first, from 1 November 2025 to 30 November 2026. You need Node 20 or later and `pdftotext` (Poppler). Run the commands from this folder.

## Adding a month (what version 3.0 did)

This keeps every existing record, its id, its summary and its labels, and adds only what is new.

1. Freeze the current version's figures, so its table in the Version history tab stays as released. Do this before any record is added.

   ```bash
   node freeze_stats.js
   ```

2. Copy `../data` aside. Then set the new end date in `common.js` (`WINDOW`), in `build.js` (`WINDOW`) and in `browser_wa_sa.js` (`endDate`).

3. Scan the new month into its own raw folder. `HANSARD_FROM` and `HANSARD_TO` limit the dates, and `HANSARD_RAW` says where the results go. Start a month early: transcripts are often published late, and `add_records.js` only takes records from the date you give it.

   ```bash
   HANSARD_RAW=../data/raw/2026-11 HANSARD_FROM=2026-10-01 HANSARD_TO=2026-11-30 node scan_nsw.js
   ```

   Do the same with `scan_vic.js`, `scan_qld.js`, `scan_tas.js`, `scan_act.js`, `scan_nt.js` and `scan_cth.js`. For WA and SA, start the receiver with the same `HANSARD_RAW`, then paste `browser_wa_sa.js` into the browser console on each site's Hansard search page, after setting `window.HANSARD_START` and `window.HANSARD_END` there (for example `'1/10/2026'` and `'30/11/2026'`).

   ```bash
   HANSARD_RAW=../data/raw/2026-11 node receiver.js 8767
   ```

4. Add the new records. Existing parliaments get only records dated on or after the date given, numbered after their highest id and marked `added: <version>`. A parliament with no records yet is added whole.

   ```bash
   node add_records.js ../data/raw/2026-11 3.0 2026-11-01
   ```

5. Summarise and label the new records, following `SUMMARIES.md`, `STANCE.md` and `IMPACT.md`. `new_batch.js <CODE> [from] [count]` prints a slice of new records, `check_part.js` checks a batch written for that slice, and the batches go in `../data/summaries/parts/<CODE>.v3.*.json`, `../data/stance/parts/<CODE>.v3.*.json` and `../data/impact/parts/`. Then join them. Both commands need the codes. A point release has its own tag, so its files never mix with the major version's: `--version 3.1` reads and writes `<CODE>.v31.*.json` and `../data/review/v31/`, and every tool that takes `--version` needs it.

   ```bash
   node join_new.js NSW QLD WA SA TAS NT CTH
   ```
   ```bash
   node join_impact.js NSW QLD WA SA TAS NT CTH
   ```

6. Bring each parliament's overview, threads and debate summaries up to date. `meta_batch.js <CODE>` prints what a writer needs. The result goes in `../data/summaries/parts/<CODE>.v3.meta.json` and `<CODE>.v3.gists.json`, and `join_new.js` picks it up. A record can sit in more than one thread, so don't drop an old record from a thread it was in.

7. Have a reader that didn't write them review the new records (`new_batch.js <CODE> --labels`) and the new overviews, threads and debate summaries (`meta_batch.js <CODE> --review`). Findings go in `../data/review/v3/A.*.json` (records, checked by `check_review.js`) and `B.*.json` (text). Settle every finding against the extract in `decisions.json` and `decisions.text.json`, then apply them and join again.

   ```bash
   node apply_review.js
   ```

8. Rewrite `../data/summaries/national.json` from the figures, add the version to the top of `../data/versions.json`, check and build.

   ```bash
   node check_summaries.js NSW
   ```
   ```bash
   node build.js
   ```

   `national.json` can use `{{mentions}}`, `{{turns}}`, `{{debates}}`, `{{top3}}` and `{{cth}}`. Keep its sentence that begins "About one in" and continues "concerned the office itself:" as one sentence with no full stop inside: `app.fragment.html` removes it while the "Office, powers or funding" type is hidden on the main page.

## The Commonwealth

`scan_cth.js` reads the whole transcript of each sitting day (XML) from ParlInfo for the House of Representatives, which includes the Federation Chamber, and the Senate. It uses `xmltree.js` to read the XML. `--cached` reads only what is already downloaded.

```bash
node scan_cth.js
```

Check every link afterwards. This opens each record's ParlInfo page, confirms it holds the words of the extract, and with `--fix` moves a link that lands on a neighbouring page.

```bash
node verify_cth_links.js --fix
```

Most recent sitting days are proofs when scanned. Scan them again later to pick up the official version.

### Committee Hansard (version 3.1)

`scan_cth_committees.js` reads Commonwealth committee Hansard: Senate estimates and the public hearings of Senate, joint and House committees, including the Joint Committee of Public Accounts and Audit. ParlInfo publishes no XML for committee transcripts, so it reads each section's display page. Witnesses' words count as well as members'. Mentions in headings, lists of witnesses and estimates attendance lists are tallied but not counted.

1. List the hearings. ParlInfo's search refuses scripted requests, so search it in a normal browser for the datasets `comSen`, `estimate`, `comRep` and `comJoint` within the window, and save one line per hearing in `<raw>/cthc_hearings.txt`: `<dataset>/<number> <date> <sections listed> <last section>`, for example `estimate/30030 2026-10-26 17 0016`. The scanner reads every section from 0000 to the last, plus any the first page lists.
2. Scan. Pages are fetched one at a time, 1.2 seconds apart, and kept in `.cache/cthc`. `--only estimate/30030,commjnt/30097` reads named hearings and `--cached` reads only downloaded pages, so a parser change can be re-run in seconds.

   ```bash
   HANSARD_RAW=../data/raw/2026-12 node scan_cth_committees.js
   ```

   It writes `cthc.json` and `cthc_tally.json` (each hearing's sections, proof status, mentions not counted, and witness names it couldn't match to the hearing's lists).
3. A record is one person's words under one inquiry, or under one agency or portfolio at estimates, on one hearing day. The chair speaks as "The Chair (Senator …)", like the Speaker in the chambers. A witness's role, from the hearing's witness or attendance list, is kept in `role` and shown where a member's seat would be.

   An estimates record's title is the agency in the section's breadcrumb, unless the page has a heading of its own: ParlInfo sometimes leaves the next agency's evidence in the previous agency's section, under a centred bold line ("Australian National Audit Office" partway through the Governor-General's office section on 26 May 2026). What follows that line is filed under it, and the line itself isn't counted as anyone's words. Suspensions, adjournments and "In Attendance" look the same and are left alone. In the 2026-12 scan this moved 9 records and split one: a senator who asked, while the Governor-General's office was at the table, whether the committee had reached the ANAO.

   How names are matched, learned from the 2026-12 scan (443 records, every speaker in a 50-record sample right):
   - Transcripts and lists often disagree on a title ("Mr Chin" for Assistant Commissioner Richard Chin, "Ms Johnson" for Mr Paul Johnson). One listed person of that surname is still matched: the list's rank or academic title is kept over a transcript's Mr or Ms, and any other clash leaves the title out.
   - Two listed people of one surname and title ("Mr Mason" for Mr Neal Mason or Mr Geoff Mason) aren't guessed: the name is shown as written, with the agency their roles share. The tally lists them under `ambiguous`.
   - A member's words are sometimes marked as a witness's ("Dr Ng" for Dr Gabriel Ng MP asking a question, "Senator Green" for a minister at estimates). They go to the member of that surname that the section's metadata names, or for "Senator …" the one senator of that surname, never to an MP the hearing doesn't name.
   - Estimates attendance lists vary: names with no title under an agency heading, officials grouped under a role heading ("Secretary"), honours before the role, and a heading split as "In A ttendance". A name split over two marks ("Mr " then "Petersen") is joined.
   - What stays unmatched is expected: "Witness A", "Unidentified speaker", and names spelt differently from the list or missing from it. They keep the name as written, with no role. Private witnesses listed by first name alone ("Lyrae [by video link]", "Peter, Private capacity") are matched to that line.
4. Add the records with `add_records.js` (it loads `cthc.json`), then confirm the links. Each link is the page of the first mention, and `--live` opens a sample again. A run without `--live` rewrites `cthc_links.json` with an empty `live` list, so copy the earlier sample back if it still applies.

   ```bash
   node verify_cthc_links.js --live 25
   ```

The rulebooks have a section each on committee hearings: what to call a witness, the audit office's own officers speaking about their work (neutral stance), and when a hearing is `scrutiny`.

## WA and SA

Those sites refuse scripted requests, so they are read in a normal browser, one page at a time, with `browser_wa_sa.js` and `receiver.js`. Stop if a site shows a CAPTCHA, and don't try to get around it.

Until version 3.0 they were searched for "Auditor-General" only. `carry_office.js` brought a search of the whole period for "Audit Office" as well into the existing records without renumbering them. It adds only the mentions that weren't counted, and new records for contributions that name the office but never say "Auditor-General". Its report is in `../data/raw/2026-11/carry_office_report.json`. Run it with `--dry` first.

```bash
node carry_office.js ../data/raw/2026-11 3.0 SA WA
```

## A full scan from nothing

1. Set the window in `common.js` (`WINDOW`), in `build.js` (`WINDOW`) and, for WA and SA, in `browser_wa_sa.js`.
2. Run the scans that work from a script: `scan_nsw.js`, `scan_vic.js`, `scan_qld.js`, `scan_tas.js`, `scan_act.js`, `scan_nt.js` and `scan_cth.js`. Set `HANSARD_CACHE` to a folder for downloaded files. If the NSW API answers HTTP 429, stop and wait: it can ask for up to an hour. `rebuild_nsw.js` rebuilds NSW from what's already downloaded, and `scan_tas.js --cached` does the same for Tasmania, whose search can take minutes per page.
3. Run WA and SA in a browser, as above.
4. Combine the results. This writes `../data/mentions.json` and one file per jurisdiction in `../data/to_summarise/`.

   ```bash
   node merge.js
   ```

   `merge.js` rebuilds everything from `../data/raw/` and renumbers records, so it loses hand corrections. If the existing data has them (it does, since the 1 November 2026 review), copy `../data` aside first and run `carry_forward.js` straight after `merge.js`. It keeps every corrected record and its id, adds only the mentions the re-scan found, and gives new contributions the next free ids. Name the jurisdictions that were re-scanned.

   ```bash
   node carry_forward.js <copy of the data folder> NSW VIC QLD TAS ACT NT
   ```

5. Summarise. For each jurisdiction, write `../data/summaries/<CODE>.json` from its `to_summarise` file, in the format `check_summaries.js` validates. `check_faithfulness.js` flags summaries that don't match their passage and `verify_links.js` re-checks PDF page references.
6. Label the stance on the office (`STANCE.md`, `../data/stance/`) and impacts (`IMPACT.md`, `../data/impact/`). `impact_batch.js` prints a jurisdiction's records, and `join_impact.js` checks every quote against its extract.
7. Check `../data/speaker_fixes.json`. It corrects nine Tasmanian records by record id, so remove any entry a re-scan renumbers or makes unnecessary.
8. Build.

## Things to know

- What counts as a mention is defined in `common.js` (`MENTION`), and repeated in `browser_wa_sa.js` and in the page templates, which highlight it. Record any change to it in `../data/versions.json`, which the Version history tab shows (`version_tab.js`).
- `stance.fragment.html` is generated from `hansards.fragment.html`. After changing that template, run `node make_stance_fragment.js`.
- `SENTIMENT.md`, `sentiment_batch.js`, `join_sentiment.js` and `../data/sentiment/` belong to the version 2 page that marked party sentiment. Those labels stop at version 2 and that page is no longer rebuilt.
- Write any script that contains a regular expression with an editor, not through a shell heredoc or `node -e`. Both can drop backslashes without an error. In version 3.0 that turned `\s+` into `s+` in `carry_office.js` and removed the letter "s" from two extracts before a reviewer noticed.
- If `curl` fails with a certificate revocation error, don't turn the check off. Open the page in a browser instead.
- The NT collection name in `scan_nt.js` and the ACT assembly path in `scan_act.js` change when a new Assembly starts.
