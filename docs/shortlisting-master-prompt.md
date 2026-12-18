# PartRelay shortlisting audit and master prompt

**Historical remediation brief.** For the final selection-readiness fixes, current tests, deployment plan and submission fields, see the [final bug audit](bug-audit.md), [verification report](verification-report.md) and [Round 1 submission](round-one-submission.md).

PartRelay addresses **Problem 2, The Missing Spare Part**, by turning an urgent factory requirement into a verified local offer, a complete stock hold, and a tracked handoff. The strongest demonstration starts with no shared search results and ends with the correct part received from a nearby supplier whose stock was previously invisible.

## Audit findings

| Finding | Why it matters | Resolution |
| --- | --- | --- |
| A targeted offer could block a direct confirmation for the same listing. | Once a supplier shares the listing, discovery and the confirmation endpoint need to agree about what can still be requested. | Direct outreach checks direct offers only. The InnoDB regression covers both older targeted offers and still-valid targeted offers. |
| The supplier inbox treated expired and invalidated pending records as active for sorting. | A supplier could spend the first moments of an emergency looking at requests they cannot answer. | Current, shared, active piece offers for open requests sort first. Expired and revision-invalidated entries remain visible as history. |
| An unavailable exact listing could be selected automatically in a shelf check. | The supplier could hit a dead end whether they reused the listing or tried to enter stock from paper records. | The inbox omits unavailable listings. The reply explains how to reactivate the existing record and retry. |
| A zero ledger count inserted `0` into a positive quantity field. | The exact paper-versus-spreadsheet discrepancy in the brief could prevent a legitimate reply. | The reply starts at one piece and guides the supplier to enter their counted unreserved stock. The backend still validates the declaration and preserves existing holds. |
| Absolute deadlines and a single request status obscured the next action. | The factory needs to see how long a reply or hold has left and whether it is waiting for handoff, receipt, or restart. | Local deadlines show remaining time. The lifecycle marks the current step, and past deadlines are rejected by both request forms. |
| The handoff-time selector lacked an explicit order, and matches refreshed in the offers tab. | Impact reporting benefits from a deterministic selector, and a narrow connection should fetch live data for the view in use. | Impact selects the latest received reservation by ID. Live match polling is scoped to Matching inventory. |

## Improvements that matter for selection

1. **Show what happens with imperfect data.** Start the recorded walkthrough with a precise request returning zero shared matches. Use a named shelf check to surface private stock. Keep spreadsheet preview and zero-count correction available as short live follow-ups.
2. **Demonstrate trust and speed together.** Show the exact part identity, physical declaration, full-quantity hold, handoff, and receipt. Bring the concurrency test result if judges ask what happens when two factories compete for the same stock.
3. **Measure a real baseline in one cluster.** Start with five consenting participants in Hingna MIDC. Suggested mix is two factories, two dealers, and a repair shop. Assign stock verifiers and record comparable historical cases, cohort size, response rate, first usable offer time, receipt time, and separately recorded restart. Expand to Butibori and MIHAN after reviewing participation and measured outcomes.
4. **Make the evidence easy to open.** Lead with the captioned recording and one-page PDF. Keep a two-profile local workflow and an offline judge review page ready. Label fictional data and illustrative cost calculations in all formats.

## Copy-ready master prompt

```text
Act as the senior full-stack engineer, product reviewer, and QA lead for PartRelay, a working Junction 2027 Nagpur Metro hackathon MVP for Problem 2, The Missing Spare Part.

Objective
Prepare a credible shortlisting package and fix any concrete defect that jeopardizes the demonstration. Show how a factory can find the correct local spare quickly even when warehouse records are on paper, stale, or missing. Treat the current repository and supplied organizer rules as the source of truth. Read AGENTS.md, README.md, docs/progress.md, docs/submission-summary.md, docs/pilot-runbook.md, and docs/demo-script.md. Audit the implementation before editing and reuse the existing app and artifacts.

Scope and constraints
- Keep the existing React/Vite client, single Express API, and MySQL 8 InnoDB database. Support Windows PowerShell and local operation after dependency setup.
- Use seeded fictional accounts and inventory. Only opted-in suppliers in the same cluster can receive a targeted shelf check. Only shared inventory enters general discovery. Request-only offers are visible only to their factory and supplier.
- Preserve manufacturer identifiers and meaningful suffixes. Keep unknown specifications distinct from known conflicts. Show human technical verification when required.
- Treat the ledger, physical declaration, and reservation as separate records. Require one complete quantity per reservation. Check availability atomically, preserve existing holds during shelf corrections, and keep duplicate or concurrent submissions safe.
- Release an expired or cancelled pre-dispatch hold once. Keep a disputed handoff held until full receipt or supplier reconciliation. Record receipt and production restart independently.
- Use UTC in storage and browser-local dates with remaining time in the UI. Keep the main flow readable on a 390 px viewport.
- Use only partrelay_test for database and browser tests. Run them sequentially. Leave development data intact and keep submissions local unless explicitly authorized to publish.

Audit and implementation priorities
1. Reproduce the main story from a clean demo. An exact request returns zero shared matches. The factory chooses a nearby opted-in supplier. The supplier physically checks the shelf and sends a private offer. The factory reserves the whole quantity. The supplier marks the hold ready and records handoff. The factory confirms receipt. Show how a separate production restart is recorded.
2. Verify the secondary paths. Import imperfect CSV/XLSX with row-level feedback, correct a zero ledger count, deny availability, handle expiring and invalidated offers, and reopen sourcing after a failed handoff. Confirm that a targeted offer does not block direct outreach once its listing is shared and that unavailable exact listings are never preselected.
3. Check the factory and supplier views for an obvious next action, accurate deadline and reservation status, and a lifecycle that distinguishes handoff, receipt, and restart. Add focused regression coverage for any defect fixed.
4. Run npm.cmd run verify with the isolated live demo stopped. Report actual unit, InnoDB, build, Chromium, and concurrency results. Record failed or blocked checks with their specific cause. Update docs/progress.md and the judge evidence when results change.

Shortlisting deliverables
- An approximately 85-second captioned video that shows zero matches, targeted shelf check, private offer, full hold, and receipt. Show the separate restart step and identify the scenario as a controlled simulation.
- A one-page PDF covering the factory problem, how PartRelay finds unlisted stock, why the resulting hold is trustworthy, demo evidence, and the five-participant Hingna pilot. Distinguish measured demo timings, historical comparisons, and hypothetical costs.
- A two-minute local demo fallback with exact PowerShell start commands, the two browser roles, click-by-click actions, expected outcomes, and an offline review page with the recording and screenshots. Rehearse from a clean demo state.
- A concise defect and improvement report that names what was verified, what was fixed, supporting test results, and the remaining operational limits. Do not invent a judging rubric, official deadlines, participant commitments, measured field outcomes, or guaranteed savings.

Pilot and measurement
Begin with five consenting Hingna MIDC participants and named stock verifiers. Onboard with manual entry and a spreadsheet template, with sharing controlled by each organization. Track the median time to first usable offer and full receipt, response rate with a clear denominator, and sample sizes. Capture production restart separately and compare results with documented historical cases. Base expansion to Butibori and MIHAN on participant feedback and measured outcomes.

Completion criteria
Finish changes in the repository, run the full verification sequence, open local submission artifacts to verify their links, and hand over the working demo, PDF, recording, and known limitations. Keep optional integrations out of the critical path.
```

Current materials are available in the [offline judge package](../output/partrelay-judge-review/index.html), [pilot runbook](pilot-runbook.md), and [verification log](progress.md).
