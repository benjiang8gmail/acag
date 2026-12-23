// Work already done in the made-up engagement, so the app opens part-way
// through an audit: some exceptions cleared, some errors found, four
// workpapers signed. Each line is [rule, start of the item, response, note, more].

AT.SAMPLE_DATE = '2026-09-11T10:05';
AT.SAMPLE_PREPARER = 'Sample Preparer';
const REVIEWER = 'Sample Reviewer', FIXED = { corrected: true };

const WORK = {
  assets: { ledger: { register: 'The $25,000 is the exception for plant and equipment.' }, list: [
    ['dupasset', 'ROA-020', 'error', 'The council removed ROA-036 on 14 August 2026.', FIXED],
    ['valdiff', 'BLD-003', 'error', 'Management agrees. The gross value was posted and the accumulated depreciation left out.'],
    ['values', 'PLA-016', 'error', 'Bought after year end. Removed from the register.', FIXED],
    ['dep', 'PLA-014', 'error', 'Recalculated from the in-service date.', FIXED],
    ['ledger', 'Plant', 'error', 'A disposal was posted to the ledger but not the register.', FIXED],
    ['gisqty', 'DRA-008', 'explained', 'A survey on 3 July 2026 confirmed 560 metres. The mapping layer is out of date.'],
    ['overdue', 'Bridges', 'explained', 'Bridges are booked for valuation in March 2027. Raised in the management letter.'],
  ] },
  projects: { ledger: { costs: 'The $58,300 is project P1077, which isn’t in the listing.' }, list: [
    ['done', 'P1008', 'error', 'Moved to infrastructure on 20 August 2026, with depreciation from the opening date.', FIXED],
    ['expense', 'P1005', 'error', 'Training and feasibility costs should have been expensed.'],
    ['over', 'P1017', 'explained', 'Contaminated soil was found. The council approved the extra budget on 24 February 2026.'],
  ] },
  draft: { list: [
    ['note', 'Comprehensive Income Statement', 'error', 'The note is right. The statement was changed in draft 3.', FIXED],
    ['note', 'Balance Sheet', 'error', 'The note is right. The statement was changed in draft 3.', FIXED],
    ['relation', 'Net assets', 'error', 'Same cause as the reserves error.', FIXED],
    ['relation', 'Closing equity', 'error', 'Same cause as the reserves error.', FIXED],
    ['leftover', 'Note 9.4', 'error', 'Text and cross-reference completed.', FIXED],
  ] },
  journals: { list: [['gap', 'JNL-000140', 'explained', 'Two parked journals were deleted before posting. The system’s deletion log was sighted.']] },
  pay: { list: [
    ['bank', 'E2018', 'explained', 'Two staff in one household. Payroll holds a signed form from each of them.'],
    ['left', 'E2009', 'explained', 'Final pay, including unused leave.'],
    ['split', 'E2035', 'error', 'Should be shown as current.', { area: 'Liabilities' }],
  ] },
  cashflow: { list: [
    ['line', 'Grants, capital', 'error', 'The accrued grant was treated as cash.', FIXED],
    ['line', 'Payments for property', 'error', 'The accrued grant was treated as cash.', FIXED],
    ['map', '1299', 'explained', 'Timing between two bank accounts. It cleared on 2 July 2026.'],
    ['adjust', 'Stock written off', 'explained', 'Not cash. Too small to change the statement.'],
  ], conclusion: 'After two corrections, the cash flow statement agrees to the movements in the ledger and each cash flow is in the right category.', prepared: '2026-09-14T11:20', reviewed: '2026-09-16T09:45' },
  confirmations: { list: [
    ['other', 'Sample TAFE North', 'error', 'Recorded in the wrong institute’s ledger. Both have corrected it.', FIXED],
    ['year', 'Sample TAFE North', 'error', 'Received before year end. Moved into 2025–26.', FIXED],
    ['extra', 'Example Regional Institute', 'error', 'The department hasn’t approved this grant, so it can’t be recorded yet.'],
    ['twice', 'Example Regional Institute', 'error', 'The second entry was reversed.', FIXED],
    ['missing', 'Sample TAFE North', 'error', 'Banked to a clearing account. Now recorded as revenue.', FIXED],
    ['amount', 'Example Regional Institute', 'error', 'GST was recorded as revenue.', FIXED],
  ], conclusion: 'Grant revenue agrees to the department’s confirmation, except for one uncorrected error of $412,000.', prepared: '2026-09-15T15:10' },
  payments: { list: [
    ['late', 'PAY20090', 'explained', 'The approver was on leave over the Christmas closure. The payment itself was within their limit.'],
    ['twice', 'PAY20299', 'error', 'The supplier refunded it on 12 August 2026.', FIXED],
  ] },
  leases: { list: [
    ['liability', 'L005', 'error', 'Management agrees the extension is reasonably certain. Correction requested.'],
    ['liability', 'L010', 'error', 'GST should have been left out of the payments.'],
    ['ended', 'L009', 'error', 'Lease removed from the register.', FIXED],
  ] },
  sampling: { list: [
    ['error', 'INV40097', 'error', 'Retention was paid early and expensed.', { corrected: true, area: 'Expenses' }],
    ['error', 'INV40242', 'error', 'GST was left in the expense.', { corrected: true, area: 'Expenses' }],
    ['error', 'INV40107', 'error', 'Charged at the old schedule of rates.', { corrected: true, area: 'Expenses' }],
    ['project', 'Untested', 'error', 'The likely error in items that weren’t tested.', { area: 'Expenses' }],
    ['lawful', 'INV40350', 'explained', 'The expense is recorded correctly. The missing tender is in the management letter.'],
  ], conclusion: 'With 95% confidence, materials and services are overstated by no more than $1,096,086. That is below tolerable misstatement of $1,125,000.', prepared: '2026-09-11T16:30', reviewed: '2026-09-14T10:15' },
  grants: { ledger: { payments: 'The $18,000 is the exception for the Environment program.' }, list: [['paid', 'GA625', 'explained', 'The last instalment is on hold until the acquittal arrives.']] },
  hansard: { list: [
    ['cover', 'End of the file', 'explained', 'Speeches from 9 to 30 September 2026 were searched on the day the report was signed. None named the council.'],
    ['after', '28 Jul 2026', 'explained', 'The class action is disclosed as a contingent liability in note 8.4.'],
    ['after', '12 Aug 2026', 'explained', 'The council’s forecast already leaves this grant out, so there’s no going concern issue.'],
    ['during', '18 Nov 2025', 'explained', 'The pool was written down in May 2026.'],
    ['other', '26 Aug 2026', 'explained', 'No effect on the financial report.'],
  ], conclusion: 'Speeches to 30 September 2026 raised no event that isn’t already recorded or disclosed.', prepared: '2026-09-30T14:00', reviewed: '2026-09-30T16:20' },
};

AT.SAMPLE_ERRORS = [{ id: 'm1', text: 'Landfill provision uses last year’s inflation rate', amount: -186000, type: 'judgemental', area: 'Liabilities', corrected: false, note: 'From the provision workpaper.' }];

/** Add the work above to a tool that has just been loaded and run. */
AT.addSampleWork = (tool, st) => {
  const w = WORK[tool.id], say = (at, who, what) => st.log.push({ at, who, what });
  say('2026-09-11T09:50', AT.SAMPLE_PREPARER, `Loaded ${AT.plural(Object.keys(st.inputs).length, 'file')}.`);
  say(AT.SAMPLE_DATE, AT.SAMPLE_PREPARER, `Ran the checks: ${AT.plural(st.result.exceptions.length, 'exception')}.`);
  if (!w) return;
  for (const [input, note] of Object.entries(w.ledger ?? {})) st.inputs[input].ledgerNote = note;
  for (const [rule, start, status, note, more = {}] of w.list) {
    const x = st.result.exceptions.find((e) => e.rule === rule && e.ref.startsWith(start) && !st.responses[e.key]);
    if (!x) continue;
    AT.respond(st, x, { status, note, ...more });
  }
  say('2026-09-11T14:40', AT.SAMPLE_PREPARER, `Responded to ${AT.plural(Object.keys(st.responses).length, 'exception')}.`);
  if (w.conclusion) st.conclusion = w.conclusion;
  if (w.prepared) { tool.checklist.forEach((_, i) => { st.checks[i] = true; }); st.prepared = { name: AT.SAMPLE_PREPARER, on: w.prepared }; say(w.prepared, AT.SAMPLE_PREPARER, 'Signed as preparer.'); }
  if (w.reviewed) { st.reviewed = { name: REVIEWER, on: w.reviewed }; say(w.reviewed, REVIEWER, 'Signed as reviewer.'); }
};
