# Nagpur Metro Hackathon: Selection Readiness and Master Prompt

**Current release assessment (18 December 2026).** PartRelay is a strong locally verified shortlisting prototype. The exact-part shelf-check dead end, cancelled-offer reuse and private-count disclosure are fixed. The emergency workflows, mobile interface, supplier inbox, reservation safeguards, measurements and evidence package have been improved. The submission remains incomplete until the three public links are available and independently checked. Genuine participant feedback and field outcomes remain open.

Use the [final bug audit](bug-audit.md), [latest verification report](verification-report.md) and [Round 1 submission checklist](round-one-submission.md) as the current record.

## Master prompt to finish the current release

```text
Act as the release engineer and shortlisting reviewer for PartRelay, Junction 2027 Problem 2 — The Missing Spare Part.

Read AGENTS.md, README.md, docs/bug-audit.md, docs/verification-report.md, docs/progress.md, docs/judge-deployment.md and docs/round-one-submission.md. Inspect the current Git state, build and locally verified judge package. The earlier P0/P1 remediation is implemented. Reproduce any newly suspected defect against the disposable partrelay_test schema before modifying the code.

Complete the Round 1 delivery in priority order:
1. Confirm the user has authorized GitHub publication, public walkthrough upload and external deployment within their hosting budget. Publish the reviewed commit to the approved GitHub repository and check it from a fresh browser. Exclude local credentials, database files, logs and traces.
2. Deploy the React/Express application and a separate private MySQL 8 partrelay_judge schema using docs/judge-deployment.md. Store unique judge credentials and secrets in the hosting provider. Verify HTTPS, health, private database networking, authentication, and both factory and supplier views from fresh sessions. Verify that deployment survives a restart without reseeding. Keep the approved service available through judging.
3. Upload the current 110-second fictional walkthrough to the approved public video location. Verify that a reviewer can watch it without needing access to the owner's account. Check playback and captions. Fill the three actual URLs in the Round 1 submission checklist and verify all three from a signed-out browser.
4. Use the one-page summary, recorded walkthrough, two-minute live fallback, final bug audit and measured test results to complete the project explanation. Preserve the distinction between the fictional workflow measurements, illustrative cost assumptions and actual factory outcomes. Confirm the organizer's required fields and team details before any final submission.
5. With consenting participants, interview one or more Hingna maintenance teams, dealers or repair shops, record the historical sourcing baseline and the actual timing of shelf checks, receipt and restart. Start with five participating organizations. Keep identifying information private and record permission before contact or external messaging. Do not invent responses or pilot results.
6. Report the precise verified results, live link status and remaining risks. Keep the one Express API, React client and InnoDB architecture; preserve whole-quantity holds, private targeted offers, audit and role boundaries, disputed-stock protections and separate receipt/restart events. Run all destructive verification only against partrelay_test.

Acceptance: repository, public video and HTTPS application URLs work for reviewers; the local evidence package opens offline; the submission explanation is complete and truthful; the verified test results are current; the pilot evidence records only actual consenting participants. Do not claim shortlisting is guaranteed.
```

## Historical planning audit

The remaining sections document the earlier audit and original remediation prompt for traceability. They predate the current implementation.

## Honest current assessment

PartRelay is a substantial, demoable MVP for the "missing spare part" problem. Its strongest proof is the tested workflow from zero shared matches to a private supplier shelf check, a complete-quantity reservation, handoff, receipt, and a separate production-restart step. The last recorded full verification in `docs/progress.md` reports 9 unit/parser tests, 22 MySQL integration tests, a successful production build, 10 Chromium tests, and 1 concurrency test.

**Recommendation: submit it, but do not claim that selection is assured or that real-world impact has been proven.** The product and demo are stronger than the field evidence. The seeded organizations, stock, and walkthrough measurements are fictional or simulated. No consenting site pilot, real response/receipt baseline, participant commitment, or realized savings is documented. The Metro relevance is a plausible adjacent use case, not evidence that Metro is a user, partner, or customer.

Before judging, reconcile the stale test counts in `docs/verification-report.md` with the latest counts in `docs/progress.md`. The report contains older 18-API-test/8-browser-test results and a later 21/9 summary; the most recent progress entry records 22/10. Judges should see one clearly dated, consistent source of current verification.

This assessment uses the repository's recorded evidence; it is not an exhaustive code audit, a penetration test, or a prediction of judging outcomes. No official scoring rubric or organizer requirements were verified here.

## Work already recorded as complete

- Formula-like CSV export values are prefixed before quoting; duplicate supplier entries in the proximity schematic preserve ready/on-time status.
- Simulated alert events are visually distinct in the request timeline. The offers view explains why partial offers cannot be combined, and provides a route back to matching inventory.
- Successful spreadsheet import clears its file control. Inventory edit mode explains why part identity and specifications cannot be changed.
- A general per-IP API limiter is in place, with health checks exempted and a higher isolated-test limit to accommodate browser polling. The stricter login limiter remains.
- Judge materials describe Nagpur Metro depot maintenance as a potential extension and explicitly avoid claiming an existing partnership.
- The last recorded `npm.cmd run verify && npm.cmd run package:review` completed successfully against the dedicated test database, and the portable review package was rebuilt.

## Main gaps and selection risks

1. **No field proof:** interview factories, dealers, repair shops, and—if Metro is a central claim—an appropriate Metro maintenance/procurement stakeholder. Do not invent consent, commitments, baselines, or outcomes. A small, documented discovery study is more credible than a claimed pilot that has not happened.
2. **Metrics are not operational outcomes:** 4.7 seconds to a usable offer and 12.4 seconds to receipt are controlled digital-workflow simulation measurements. The 24-hour baseline and ₹18,000 hourly cost are entered assumptions. They do not measure a person physically checking stock, transport, actual downtime avoided, or savings.
3. **Metro fit is unvalidated:** PartRelay is currently framed around factory/dealer sourcing in Hingna, Butibori, and MIHAN. Metro depot maintenance could have different approved-vendor, asset-catalog, safety, procurement, and audit requirements. Keep it as a clearly labeled future use case unless those requirements are validated.
4. **Notifications are simulated:** SMS/WhatsApp alert events are timeline records, not delivered messages. There is no live webhook configuration, delivery receipt, retry handling, or provider integration. Do not imply otherwise.
5. **Operations are not production-proven:** the documented app is locally runnable. Production load, backup/restore, monitoring, deployment recovery, and a dedicated security assessment remain unverified.
6. **Compatibility coverage is narrow:** the documented browser suite is Chromium. Firefox/WebKit, keyboard/screen-reader usability, and a run on the declared minimum Node.js 22.12 runtime should be verified or clearly listed as untested.
7. **The service does not solve all logistics:** straight-line distance is not route distance, transport is supplier-estimated, and ERP/catalog, payment, vendor onboarding, and physical stock audit workflows are future work. Keep MVP scope explicit.
8. **Do not present code tests as field validation:** automated correctness is a strength, but it does not prove that suppliers will respond, declarations are accurate, parts are interchangeable, delivery is timely, or factories will adopt the workflow.

## Copy-ready master prompt

```text
Act as a senior product engineer, QA lead, and hackathon submission reviewer for PartRelay, a Node.js/Express, React/Vite, MySQL 8 InnoDB MVP for the Nagpur Metro Hackathon's "missing spare part" problem.

Mission
Perform an evidence-based current-state audit, fix reproducible defects and important usability gaps, and leave the project ready for a truthful, reliable judging demo. Do not promise selection, claim field impact, or describe simulated behavior as live.

Start by reading AGENTS.md, README.md, docs/progress.md, docs/verification-report.md, docs/submission-summary.md, docs/pilot-runbook.md, docs/demo-script.md, docs/shortlisting-master-prompt.md, and the current judge package. Inspect the implementation and tests before editing. Treat current source and observed command output as authoritative; older documentation may be stale.

Non-negotiable architecture and safety
- Keep one Express API, one React client, and one InnoDB database.
- Keep matching, supplier declarations (`supplier_offers`), and reservations separate.
- A reservation holds one complete request quantity. Pre-dispatch expiry/cancellation releases stock once. `DISPUTED` stock remains held until full receipt or reconciliation. Receipt and production restart are distinct events.
- Only shared inventory is generally discoverable. Shelf-check offers remain visible only to the requesting factory and owning supplier.
- Store database times in UTC and render local browser time.
- Run all database and browser tests only against `partrelay_test`; never reset, migrate, seed, or otherwise alter `partrelay_dev`.
- Do not publish, deploy, contact participants, send external alerts, or transmit workspace data without explicit authorization.
- Do not invent a webhook contract. Keep notifications explicitly simulated unless a user-approved integration contract exists.
- Preserve existing user work and avoid unrelated refactors.

Audit and fix, in priority order
1. Reproduce the main factory/supplier journey and all existing regression scenarios. Audit authorization, privacy boundaries, stock arithmetic, idempotency, concurrent holds/releases, deadline handling, failed-handoff reconciliation, and request follow-ups. For every suspected defect, capture an actual reproduction before changing code.
2. Audit matching and inventory correctness: exact manufacturer identity and suffixes, known conflicts versus unknown specifications, human verification, shared/private listing visibility, zero-ledger correction, stale/unavailable stock, CSV/XLSX formula handling, duplicate imports, and safe CSV export for `=`, `+`, `-`, and `@` values.
3. Audit the factory and supplier interfaces for the next obvious action, loading/error/empty states, actionable validation, deadline clarity, whole-request offer messaging, locked identity/specification explanations, successful import file reset, and simulated-alert labeling.
4. Check responsive layouts at 390 px and desktop, keyboard operation, focus visibility, semantic labels, screen-reader announcements, contrast, and table/form overflow. Add focused browser regressions for every user-visible defect fixed.
5. Check browser/runtime support. The minimum declared runtime is Node.js 22.12; run supported-runtime checks when available and record any runtime or browser not tested. Do not claim Firefox/WebKit support without running them.
6. Review selection fit without stretching claims. The core demonstrated user is a factory sourcing from nearby suppliers. Treat Nagpur Metro depot maintenance as a potential adjacent use case until a relevant stakeholder validates approved-vendor, procurement, safety, catalog, and audit constraints. Do not imply a Metro partnership or deployment.
7. Review all judge assets together: live script, recording, screenshots, PDF, offline package, and evidence labels. Clearly distinguish simulated digital workflow timings from physical shelf-check/transport time, fictional baseline assumptions, hypothetical cost, and actual field results. Show receipt and the separate restart action without implying that sourcing latency equals downtime avoided.
8. Reconcile documentation. In particular, update docs/verification-report.md so its test counts, commands, environment, Node/MySQL versions, and known limitations agree with the latest observed run. Mark old results as historical or remove stale summaries. Keep docs/progress.md as the log of implementation decisions, exact commands, counts, failures, and blockers.

Triage and reporting rules
- Produce a findings table with severity (blocker/high/medium/low), evidence, exact reproduction, affected file/symbol, user impact, proposed fix, and regression test.
- Separate confirmed bugs from unverified risks, product gaps, and recommendations. Do not claim to have found "every bug" merely because tests pass.
- Fix blocker/high findings that can be resolved safely in scope. For ambiguous product behavior, ask before choosing. Do not silently add an external integration or a new business workflow.
- Do not suppress failing tests, loosen assertions, skip suites, or raise limits simply to make a run green. If test traffic requires a separate test-only rate limit, document the reason and verify that normal environments retain the intended production limit and that login throttling still works.
- Keep the implementation minimal and follow existing patterns. Add targeted tests that would fail before the fix.

Final verification gate
- Check port 4317. If occupied, identify the owning PID and confirm it is the PartRelay demo before stopping that exact process; never terminate processes by name.
- Run `npm.cmd run verify` and then `npm.cmd run package:review` sequentially. Confirm the test database is `partrelay_test` before running database/browser checks.
- Report the exact pass/fail counts for unit, MySQL, build, Chromium, and concurrency checks. If any stage fails, fix the cause and rerun the complete gate.
- Verify the regenerated offline package opens and its local links/video resolve. Do not claim this is a production deployment.
- Update docs/progress.md and docs/verification-report.md with the actual results, unresolved blockers, and explicit limits. Leave development data intact.

Final response
Give a blunt selection-readiness verdict without inventing odds or a rubric. State what is demonstrated, what is only simulated, what is not verified, what changed, test results, and the highest-priority next steps for genuine stakeholder validation.
```
