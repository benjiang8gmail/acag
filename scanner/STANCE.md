# Stance rulebook: the Auditor-General and their office

Used for `Hansards_with_sentiment_analysis.html`. Each member contribution gets one label answering one question: **does this contribution attack, support, or stay neutral towards the Auditor-General or the audit office itself?** "The office" covers the Auditor-General as a person, the audit office (Audit Office of New South Wales, VAGO, Queensland Audit Office and so on, and the ANAO), and its work, findings, independence, powers and funding.

Judge only the sentences that mention or rely on the Auditor-General or the audit office. Judge what the member says about the office, not what they say about the government. This is a different question from `SENTIMENT.md`, which asks how a member uses the reference against or for a party.

## 1. `s`: the stance

| Value | Meaning |
|---|---|
| `attack` | Criticises, dismisses or undermines the Auditor-General or office. |
| `support` | Backs, defends or praises the Auditor-General or office. |
| `neutral` | Neither. Most references are neutral. |

**Attack** includes: disputing or rejecting findings ("the Auditor-General got it wrong", "a flawed report", "out of date", "doesn't understand the business"); questioning independence, motives, competence, conduct or appointment; mocking the office; arguing to cut its funding or powers, or to ignore its recommendations; accusing it of overreach or bias.

**Support** includes: praising or thanking the office with a reason ("thorough", "important work", "fearless"); defending its independence; calling for more powers, funding or resources; objecting to cuts to its funding or powers; saying its findings must be respected or its recommendations implemented in full; presenting it as independent or authoritative as part of the point ("the independent umpire has spoken", "the respected Auditor-General").

**Neutral** includes: citing a finding to make a case about the government or anyone else; tabling, receipt or noting of reports; procedure, statutory references and bill clauses; questions about reports; asking for an audit or referral without comment on the office; the office named in a list of agencies, witnesses or appropriations; routine thanks in a list.

Rules:

- **Citing a finding is not support.** "The Auditor-General found the program was mismanaged" is neutral, whoever it is aimed at. Support needs words about the office itself: praise, confidence, defence, or a call to strengthen it.
- **Disagreeing with a finding is attack**, including a minister disputing it or waving it away. Accepting recommendations, said plainly, is neutral; it is support only if the member also speaks well of the office or its work.
- **Defending the office against others is support**: criticising a government for cutting the office's funding, ignoring its reports, attacking it, or refusing it information.
- **Sarcasm counts as what the member means.**
- **Both in one contribution:** pick the stronger. When genuinely unsure, choose `neutral`.

### Committee hearings

Commonwealth committee hearings (version 3.1) include witnesses as well as members. Label a witness by the same question.

- **The audit office speaking for itself is `neutral`.** The Auditor-General or ANAO staff describing, explaining or defending their own work, findings, methods, powers or independence don't take a stance on the office: these labels measure how others treat it.
- A public servant or minister at estimates disputing an audit finding is `attack`, as in the chambers. An official saying the agency accepted or is implementing the recommendations is `neutral`.
- A chair calling the ANAO to give evidence, or thanking its officers for appearing, is `neutral`.

## 2. `about`: what about the office (attack and support only)

| Value | Use for |
|---|---|
| `findings` | Its reports, findings, audits, recommendations or methods. |
| `independence` | Its independence or impartiality, freedom from government. |
| `powers` | Its powers, mandate, role or access to information. |
| `resources` | Its funding, budget, staff or resources. |
| `conduct` | The Auditor-General's or office's conduct, competence or appointment. |
| `general` | The office in general, with nothing more specific. |

Leave `about` as an empty string for `neutral`.

## 3. `why`: what is attacked or supported

At most 16 words, saying what the member attacks or supports and over what, for example "Minister says the Auditor-General's TT-Line finding is wrong and ignores the board's advice". Leave it empty for `neutral`. Don't use gendered pronouns.

## Worked examples

| Extract in brief | `s` | `about` | `why` |
|---|---|---|---|
| Minister says the Auditor-General "has got this wrong" about TT-Line's solvency | attack | findings | Minister rejects the Auditor-General's finding on TT-Line's solvency |
| Member condemns a $300,000 cut to the audit office's operational funding | support | resources | Opposes the cut to the audit office's funding and its effect on audits |
| Member cites the independence review and urges protecting the office from executive influence | support | independence | Urges stronger protection of the office's independence from executive influence |
| "I thank the Auditor-General and staff for their thorough and important work" | support | general | Thanks the Auditor-General's staff for thorough, important work |
| Opposition member: "the Auditor-General found the program was mismanaged" | neutral | | |
| The Clerk announces receipt of an audit office report | neutral | | |
| Member asks the minister to refer a project to the Auditor-General | neutral | | |
| Minister says the government has accepted all the recommendations | neutral | | |
| Member says the government should stop hiding behind the Auditor-General | neutral | | |

## Output

One JSON object per jurisdiction, keyed by record id:

```json
{
  "TAS-0001": { "s": "attack", "about": "findings", "why": "Minister rejects the Auditor-General's finding on TT-Line's solvency" },
  "TAS-0002": { "s": "neutral", "about": "", "why": "" }
}
```
