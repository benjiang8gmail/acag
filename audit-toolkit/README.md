# Financial audit toolkit

Twenty tools for auditing public sector financial reports, in one web page that
works with no connection. There's no AI in it. Every result comes from a rule,
a lookup or arithmetic, and each rule is written out in the app and in the
workpaper.

**This is a prototype.** It has been tested on made-up files only. See
[What to do before relying on it](#what-to-do-before-relying-on-it).

## Use it

1. Save `index.html` to your laptop and open it in Edge or Chrome. Nothing needs
   installing. Other browsers haven't been tested.
2. It opens on a made-up council with every tool already run. Look around, then
   choose **Start a new engagement**.
3. Pick a tool and load the client's files (Excel, CSV, text or JSON, plus Word
   for reports) or paste rows from Excel. Check the matched columns and enter
   the ledger total.
4. Run the checks. Respond to each exception as explained or an error. Errors go
   to one summary for the whole engagement, measured against materiality.
5. Write the conclusion and sign. Export the workpaper to Excel or print it.
6. **Save** writes the engagement to one file. Leave the client's rows out if
   you like. The app then asks for the same files again and says if one changed.

The page can't send your files anywhere. Its own security policy blocks network
requests, so they stay in the browser tab. Only the links to published sources
open a website. Closing the tab without saving loses the work, and the app warns
you first.

## The tools

Ranked from most to least useful. Files marked * are required.

| | Tool | What it does | Files |
|---|---|---|---|
| 1 | Asset register and valuation check | Rolls every asset forward, recalculates depreciation, and compares the register with last year, the valuer, the mapping system and the ledger. | Asset register\*, Last year’s closing register, Valuer’s report, Mapping or field system list, Ledger totals by class, Price movement by class |
| 2 | Unfinished projects check | Finds finished, stalled and cancelled projects still sitting in work in progress, and costs that don’t belong there. | Work in progress listing\*, Project transactions |
| 3 | Draft report check | Adds up every total, ties notes to the statements, compares last year’s column with the signed report, and shows what changed since the last draft. | Draft report\*, Last year’s signed report, Previous draft |
| 4 | Performance statement check | Recalculates every result, ties last year’s results and the forecasts back to their sources, and finds missing or weak explanations. | Performance statement\*, Last year’s signed statement, Approved budget or financial plan, Source figures |
| 5 | Planning analytics and materiality | Compares every line with last year, budget and your own expectation, finds outliers against similar entities, and works out materiality. | Trial balance or report lines\*, Similar entities |
| 6 | Journal testing | Proves the journal listing is complete, then scores every journal against fraud risk criteria so you test the ones that matter. | Journal listing\*, Trial balance movements, People allowed to post |
| 7 | Pay and leave recalculation | Recalculates every pay against the agreement, matches people paid to the staff list, and rebuilds the leave liabilities. | Payroll listing\*, Agreement pay rates, Staff list, Leave balances |
| 8 | Cash flow rebuild | Rebuilds the cash flow statement from two trial balances and compares it, line by line, with the one in the draft report. | Trial balance with last year\*, Cash flow statement in the draft\*, Non-cash adjustments |
| 9 | System migration check | Compares every record and every field from the old system with the new one, and says what went wrong with each difference. | Extract from the old system\*, Extract from the new system\*, Code mapping |
| 10 | Shared confirmations | Matches one file from a bank or grant-making department against many agencies’ ledgers at once, so each team doesn’t confirm separately. | File from the bank or paying department\*, Agencies’ ledgers\* |
| 11 | Estimate model rebuild | Rebuilds discounted cash flows, loss allowances and replacement costs from their inputs, instead of checking a client’s spreadsheet cell by cell. | Discounted cash flows, Debts by age, Replacement costs, Assumptions against published rates |
| 12 | Payment authority check | Checks that every payment was approved in time by someone with the authority, for the right amount and type of spending, on that day. | Payments listing\*, Delegations |
| 13 | State accounts tie-out | Compares what each agency sent for consolidation with its signed report, matches balances between agencies, and adds up uncorrected errors. | Signed agency reports\*, Consolidation submissions\*, Balances between agencies, Uncorrected errors |
| 14 | Lease recalculation | Recalculates each lease’s liability, asset, interest and depreciation from its contract terms, and says which mistake explains a difference. | Lease register\* |
| 15 | Commitments check | Works out what is still to be paid on each contract and says why the commitments note differs. | Contract register\*, Commitments note |
| 16 | Monetary unit sampling | Sizes and picks a sample where larger amounts are more likely to be chosen, then works out the most the balance could be wrong by. | Population\*, Test results |
| 17 | Rates recalculation | Recalculates the rates on every property, finds properties that weren’t billed, and checks the average increase against the rate cap. | Rates billing file\*, Declared rates and charges\*, Valuation roll |
| 18 | Restructure transfers | Matches what one agency gave up with what the other took on, and both with the allocation statement they signed. | Transferring agency’s list\*, Receiving agency’s list\*, Signed allocation statement |
| 19 | Grants tie-out | Agrees the grants register to payments and the ledger, then finds payments with no agreement, above it or before it was signed. | Grants register\*, Grant payments\*, Ledger by program |
| 20 | Hansard watch | Searches parliamentary speeches for your agency between the balance date and sign-off, and sorts them by the topics you choose. | Hansard speeches\* |

The order comes mostly from what Australian audit offices keep finding, and each
tool names its source. Places 16 to 20 were close calls.

## What every tool does the same way

- **Loads without dropping rows.** Titles above the headings, blank lines and
  total lines are recognised and reported. Values that can't be read are listed
  with their line number.
- **Agrees the total to the ledger** and asks why if it differs.
- **Records the file** by name, row count and SHA-256 fingerprint, so a reviewer
  can tell whether it's the same one.
- **Sizes each exception** against materiality, performance materiality and the
  clearly trivial amount.
- **Says what it didn't test and why**, and what no rule can judge.
- **Keeps one workpaper**: objective, files, settings, tests, results,
  exceptions and responses, checklist, conclusion, sign-offs and activity log
  (ASA 230). It can't be signed until every exception is cleared. Signing locks
  it, and changing materiality or dates afterwards marks it out of date.

## What to do before relying on it

- Have the methodology team approve the starting settings, such as the 5%
  clearly trivial amount, the super rate and the leave assumptions. They were
  right for 30 June 2026 as far as public sources show, and they change.
- Run each tool beside the current method on a finished audit and compare.
- Decide where saved engagements are kept. Results can hold names and pay.
- Sign-offs are typed names. They don't prove who signed.

A million journal lines took about 13 seconds and 2 GB of memory in testing.
Split anything larger.

## Change it

| Folder | What's in it |
|---|---|
| `src/engine/` | Reading files, numbers and dates, workpapers and saved engagements |
| `src/engine/tools/` | One file for each tool, with its rules and made-up sample |
| `src/ui/` | The screens |
| `src/brand/` | VAGO Fluent colours, components and icons |
| `test/` | Tests |

```
node build.js                      # writes index.html
node test/engine.js                # rules, file reading, workpapers
node test/browser.js               # the page in a real browser (needs Playwright)
python test/check_python.py        # the same sums worked out separately in Python
```

Each command after the first takes under a minute. `node build.js --hosted FILE`
also writes a copy for a site that sets its own security policy.

### Add a tool

Add a file to `src/engine/tools/` that calls `AT.tool({ … })`, and it appears in
the app after the next build.

| Field | What it holds |
|---|---|
| `id`, `rank`, `name`, `short` | Its address, place in the list, name and menu name |
| `purpose`, `objective`, `standards` | What it does, the audit objective and the standards behind it |
| `evidence` | Why it matters: `{ text, source, url }` |
| `area` | What its errors usually affect, such as `Liabilities` |
| `inputs` | Files it reads: `{ id, name, help, required, total, ledgerName, columns }`. `kind: 'document'` reads a report, and `keepRaw` keeps each row as it was in the file. |
| `columns` | `{ id, name, type, required, also }`, where `also` lists other headings to look for. `blankOk` allows blanks in a required column. `reduces` marks a reduction that some systems export as a negative. |
| `anyInput` | For a tool that can run on any one of its files: what to say when none is loaded |
| `settings` | `{ id, name, type, value, help, options, min, max, check }`. `value` can be a function of the engagement. |
| `rules` | One entry for each test: `{ name, how, next }` |
| `limits`, `checklist` | What it can't judge, and what the auditor still has to do |
| `run({ data, set, has, eng }, out)` | The test itself |
| `sample()` | Made-up files, and in `planted` the errors hidden in them |

Column types are `id`, `text`, `money`, `number`, `pct`, `date`, `datetime` and
`yes`. In `run`, `data` has the rows, `set` the settings, and `has(input, column)`
says whether a file or column was supplied. Report with:

- `out.ran(rule, count)` for how many items a rule tested
- `out.skip(rule, reason)` when it couldn't run
- `out.flag(rule, ref, detail, amount, { at: [input, line] })` for an exception
- `out.metric`, `out.table`, `out.chart` and `out.note` for the results page

`node test/engine.js` then checks that the tool finds its planted errors and
nothing else, points to the right lines and survives damaged files.

## Credits

- The sampling method follows VAGO's
  [Audit Sampling Studio](https://claude.ai/artifact/JMq8rfTR9Uor2jzEEApVwf).
- The design is VAGO Fluent. Its icons are Microsoft's
  [Fluent System Icons](https://github.com/microsoft/fluentui-system-icons),
  under the MIT licence in `src/brand/icons-licence.txt`.
- Hansard watch can read `data/mentions.json` from this repository's Hansard
  project. That file only holds speeches about auditors-general, so load a wider
  extract to search for an agency.
