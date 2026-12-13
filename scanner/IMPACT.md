# Impact labels

Rules for `data/impact/<CODE>.json`, which `build.js` uses for `Hansards_with_impact.html`.

## The question

For each contribution, ask one thing:

> Does this extract say that work by an audit office changed something, or is changing it?

"Work by an audit office" means the Auditor-General, their office, or the office's reports, audits, opinions, advice, recommendations or referrals. The audit offices are the Audit Office of New South Wales, the Victorian Auditor-General's Office (VAGO), the Queensland Audit Office (QAO), the Office of the Auditor General Western Australia, the Audit Office of South Australia (a few extracts call it the Auditor-General's Department), the Tasmanian Audit Office, the ACT Audit Office, the Northern Territory Auditor-General's Office and, for the Commonwealth, the Australian National Audit Office (ANAO). An extract can also credit another jurisdiction's office, which counts too.

The impact must be stated in the extract. Use the AI summary only to understand the extract. Never add facts that aren't in the extract.

## Labels

Give every record exactly one label, `t`.

| `t` | Use it when the extract says |
|---|---|
| `law` | A bill, amendment, regulation or other legislative change responds to the office's work or gives effect to its recommendations. It can be introduced, debated or passed. |
| `money` | Money was saved, recovered, repaid, withheld or redirected, or funding was provided or changed, because of the office's work. The office's own budget doesn't count, because that isn't an effect of its work. |
| `change` | A specific change to a policy, program, practice, system, governance arrangement, contract or decision is credited to the office's work, whether it's done or under way. |
| `accepted` | A government, minister or agency accepted, agreed to, is implementing or has implemented the office's recommendations, or a member says so. A promise to implement them ("we will implement all six recommendations") counts. |
| `scrutiny` | The office's work led to a formal accountability step beyond the debate itself. Examples: an inquiry or committee review, a committee following up recommendations, a referral to a regulator or integrity body (ASIC, IBAC, ICAC and the like), an order for papers, a censure or no-confidence motion built on the findings, a government review, or ministers having to table section 82 notices in WA. A speech or question that only cites a report is not scrutiny, because every record in this data cites an audit office. |
| `notyet` | A member says recommendations or findings have not been acted on, implemented or fixed, so the work has had no effect yet. |
| `none` | Anything else. That includes citing findings to argue a case, calling for action that hasn't happened, tabling or noting a report, the office's own powers, funding, independence or appointment, and procedural mentions. |

If one contribution states more than one impact, choose the first that applies in this order: `law`, `money`, `change`, `accepted`, `scrutiny`, `notyet`.

## Fields for every label except `none`

- `what`: one plain sentence of 25 words or fewer on what changed, or what hasn't. Name the government, minister, agency or committee where the extract does. Report it as the member put it, without judging it, and use no adjectives the extract doesn't use.
- `work`: the office's work that's credited, as the extract names it, such as a report title, report number or "the Auditor-General's report on the Suburban Rail Loop". Use `""` when the extract doesn't name it.
- `quote`: 8 to 40 words copied exactly from the extract that show the impact. Don't fix spelling, change punctuation or join separate parts of the extract. `join_impact.js` rejects a quote that isn't in the extract.

## Hard cases

- A call ("the government should implement the recommendations") is `none`, unless the member also says what has or hasn't happened. If they say it hasn't happened, use `notyet`.
- A minister defending a program by citing a finding, without saying anything changed, is `none`.
- A report tabled in Parliament, or referred to a committee as routine business, is `none`. A committee inquiry or follow-up of the report's recommendations is `scrutiny`.
- An Auditor-General refers a matter to ASIC or another body, or reports to Parliament on ministers withholding information: `scrutiny`.
- A bill that only mentions the Auditor-General's powers, such as a new body falling within audit, isn't an impact of the office's work, so use `none`. A bill introduced because of a report is `law`.
- When one member speaks twice in the same debate, label each record on its own extract.
- A motion for an order for papers, a select committee or a censure that's built on the office's findings is `scrutiny` in the record that moves it or says what it's for. Other speeches in the same debate are `none` unless they say so too.
- A committee presenting or describing its follow-up of an office's report or recommendations is `scrutiny`.
- A committee considering a report because every report goes to a committee as standing business is `none`. In Queensland, each Auditor-General report is referred to a portfolio committee under standing order 194B, so a committee's "consideration" or "examination" of a report there is routine. A committee choosing to follow up whether recommendations were acted on, as Victoria's Public Accounts and Estimates Committee and the Tasmanian and WA Public Accounts Committees do, is `scrutiny`.
- A private member's bill that gives effect to an office's recommendations is `law`, and `what` should say who introduced it. Don't call a bill passed unless the extract says it was.
- A paper the office wrote jointly with other bodies, such as integrity agencies, counts as the office's work.
- The Commonwealth's Joint Committee of Public Accounts and Audit reviews every Auditor-General report but chooses which to inquire into. An inquiry it holds into named Auditor-General reports, or its report on one, is `scrutiny`. The Speaker or the President presenting Auditor-General reports is `none`.
- Recommendations in a committee's own report aren't the audit office's recommendations, so a government accepting them isn't `accepted`. Use `scrutiny` if the committee's report follows up the office's work, and `none` otherwise.

## Commonwealth committee hearings

Version 3.1 adds Commonwealth committee Hansard, where witnesses speak as well as members. Their words are labelled by the same question.

- An official saying the agency has implemented, is implementing or accepted the ANAO's recommendations is `accepted`. An official crediting a change to a program, system or practice to an audit is `change`. An official or ANAO officer saying recommendations haven't been implemented yet is `notyet`.
- ANAO officers saying an entity implemented or accepted their recommendations is `accepted`. Something added to the ANAO's own work, such as a potential audit topic or a request for an audit, is `none`: it isn't an effect of the office's work.
- A hearing isn't an impact in itself, because every record is part of one. Questions about an audit at estimates are routine scrutiny of every agency, so they are `none` unless the extract states an impact.
- A JCPAA inquiry into named Auditor-General reports is `scrutiny` in the record that says what the inquiry is about, usually the chair's opening statement or an ANAO officer's opening statement about those reports. Other records in that hearing are `none` unless they state an impact themselves. The same applies to any other committee inquiry the extract says was set up because of an audit.

## Output

Write `data/impact/parts/<CODE>.json` as:

```json
{ "items": {
  "VIC-0001": { "t": "none" },
  "VIC-0002": { "t": "accepted", "what": "The department accepted all four recommendations and began work on them.", "work": "Delivering School Upgrade Projects", "quote": "the department has accepted all four recommendations and work is underway" }
} }
```

Then run `node scanner/join_impact.js <CODE>`. It checks that every record has exactly one label, that every quote is in its extract, and that the fields are filled in. When everything passes, it writes `data/impact/<CODE>.json`.
