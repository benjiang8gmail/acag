# Summary rulebook

Rules for `data/summaries/<CODE>.json`, which `build.js` uses for every page. `check_summaries.js` validates a whole file, and `check_part.js` validates one batch.

A record is one person's words in one debate, shown with the Hansard extract around each mention of an Auditor-General or audit office. Each record gets four fields: `summary`, `kind`, `sector` and `ag`.

The extract is the only source. Don't add anything from memory or from other records.

## `summary`

- One or two sentences, 45 words at most.
- Start with a past-tense verb for what the speaker did, with no subject: "Cited…", "Asked…", "Said…", "Claimed…", "Tabled…", "Argued…". The page shows the speaker's name beside it.
- Say what the speaker used the Auditor-General or audit office for: which report or finding, and to make what point.
- Report a claim as a claim. Use "said", "argued" or "claimed", and never state a member's assertion as fact. Use "claimed" for accusations.
- Keep every number, name and report title exactly as the extract gives it. Don't add a report title, date, party or portfolio the extract doesn't state.
- Summarise only this record's speaker. An extract can include another person's question, answer or interjection, so check who is speaking before attributing words.
- A "…" in an extract marks skipped text. Don't read the words on either side of it as one continuous passage.
- Don't use gendered pronouns (he, she, his, her). Repeat the role instead: "the minister", "the member".
- For a record with no speaker (a tabled paper or procedural entry), describe the entry: "Lists…", "Records the tabling of…", "Notice of a motion to…".
- Use plain Australian English, with no evaluative words of your own ("damning", "scathing") unless you are reporting the speaker's word, in which case say it is theirs.

## `kind`: how the Auditor-General came up

Pick exactly one. When more than one fits, pick the first that applies in this order.

| `kind` | Use it when the speaker |
|---|---|
| `Seeks audit or referral` | Asks for, proposes, announces or discusses a new audit, investigation or referral to the Auditor-General, or says a matter has been sent to them. |
| `Office, powers or funding` | Talks about the office itself: its powers, mandate, access to information, funding, staffing, independence, appointment or legislation. |
| `Cites audit findings` | Uses a finding, report, opinion or recommendation of the Auditor-General or audit office to make a point, ask a question or answer one. |
| `Report tabled or noted` | Tables, presents, receives or notes a report, or the record is a committee or procedural step about a report, without arguing from its findings. |
| `Passing reference` | Mentions the Auditor-General or audit office only in passing: in a list, a statutory reference, a bill clause, or an aside that isn't the point of the remarks. |

## `sector`: the policy area

Pick the one that fits the subject of the audit or debate:

`Health`, `Education and training`, `Transport and roads`, `Housing and planning`, `Justice and police`, `Finance and budget`, `Energy and environment`, `Local government`, `Integrity and governance`, `Community and social services`, `Major projects and procurement`, `Other`

- `Integrity and governance` covers the audit office itself, integrity bodies, public administration, grants administration, freedom of information and parliamentary accountability.
- `Finance and budget` covers budgets, debt, taxes, financial statements and government businesses' finances.
- `Major projects and procurement` covers infrastructure delivery, contracts, consultants, IT systems and defence procurement.
- `Community and social services` covers disability, aged care, child protection, welfare, veterans and Indigenous programs.
- Use `Other` when none fits, such as defence operations, foreign affairs, agriculture, arts or sport.

## `ag`: which Auditor-General

| `ag` | Meaning |
|---|---|
| `Home` | The parliament's own Auditor-General or audit office. For Commonwealth records that is the Auditor-General for Australia and the Australian National Audit Office (ANAO). |
| `Commonwealth` | A state or territory record that means the Commonwealth Auditor-General or the ANAO. |
| `Another jurisdiction` | An Auditor-General or audit office of a different state, territory or country. |
| `Unclear` | The extract doesn't say which. |

## Commonwealth committee hearings

Version 3.1 adds Commonwealth committee Hansard: Senate estimates and the hearings of Senate, joint and House committees, including the Joint Committee of Public Accounts and Audit (JCPAA).

- A record is one person's words under one inquiry, or under one agency or portfolio at estimates, on one hearing day. The debate title is the inquiry or the agency; the proceeding names the committee.
- The speaker can be a senator or member, the chair ("The Chair (Senator …)"), or a witness: a public servant, an officer of the Australian National Audit Office (ANAO), or someone from outside government. A witness's role is given beside the name.
- Hearings are questions and answers, and the extract holds only this speaker's words. Don't guess the question a witness was answering or the answer a senator got. Summarise what this speaker's own words say.
- Call a witness by their role ("the official", "the ANAO officer", "the department"), never a member or a minister unless the extract says so.
- ANAO witnesses describing their own audits: `Cites audit findings` when they give findings or recommendations; `Seeks audit or referral` when they discuss requests for an audit or a possible future audit; `Office, powers or funding` when they talk about the office's mandate, powers, resources, work program or independence.
- A chair opening a hearing, calling witnesses or keeping order is `Report tabled or noted` if it is about a report, otherwise `Passing reference`.

## Debate summaries

A debate with three or more records also gets a `gist`: one or two sentences, 50 words at most, saying what the debate was and how the Auditor-General or audit office featured across the speakers. The same rules apply: claims as claims, exact numbers, no gendered pronouns.

## Output

A batch file is JSON in this shape:

```json
{ "items": {
  "CTH-0001": { "summary": "Cited the ANAO's estimate that 6 to 10 per cent of NDIS outlays may be noncompliant, arguing the bill's integrity measures don't go far enough.", "kind": "Cites audit findings", "sector": "Community and social services", "ag": "Home" }
} }
```
