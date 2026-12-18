# PartRelay final bug audit

Reviewed against the Missing Spare Part brief and the implemented factory/supplier workflows. The existing standard suite initially passed with 9 unit/parser, 22 InnoDB and 10 Chromium checks. Targeted API experiments on the disposable test schema then exposed three previously untested defects.

| Severity | Reproduced behavior | Correction and regression proof |
| --- | --- | --- |
| Critical | An active private exact listing with missing bore data returned 409 when used for a shelf offer. Creating a second identical record also returned 409. | Physical attestation completes missing compatible fields on the existing record and increments the inventory revision. The regression verifies a held quantity is preserved, conflicting values remain blocked, and a later verified correction invalidates earlier offers. |
| Critical | After a supplier cancelled a hold, a new reservation key with the original offer returned 201. | Supplier cancellation closes the offer in the same transaction that releases the hold. A concurrent cancellation replay releases exactly once. The regression verifies a new key is rejected, a previous key replays cancellation, a fresh listed confirmation works, and a private request can start a linked follow-up. |
| Critical | A private offer showed four pieces but the factory timeline exposed the complete shelf-count correction, 8 to 10. | Factory activity always presents a sanitized reconciliation event. Detailed count changes stay in the supplier inventory audit. The regression inserts an older event to verify historical read-time protection and checks other organizations' access. |

## Additional corrected deficiencies

- The supplier inbox and overview now include both targeted and listed requests ordered by urgency and handoff deadline. The default inbox shows work needing a reply, with consistent history filtering.
- Failed live reads show stale data and the last successful update. A focused Chromium regression checks disabled sourcing controls followed by a successful retry. Polling honors rate-limit retry hints and uses bounded backoff.
- Authenticated accounts sharing one network receive separate rate buckets. Unauthorized/IP and stricter sign-in limits remain. The InnoDB API regression drives two accounts through overlapping requests from the same address.
- Factory tables show timed handoff deadlines, overdue status and next action. Zero matches lead directly to the local shelf-check form. The best full on-time offer is highlighted. Distance rings have a proportional scale and schematic angles.
- Receipt explicitly confirms all pieces, supplier cancellation requests a reason, and optional dispatch references, receipt notes and supplier arrival estimates are recorded. The handoff deadline is distinct from receipt time.
- Verified inventory updates protect held stock. Specification additions and corrections are audited and invalidate obsolete offer revisions. Common ledger header aliases are accepted while ambiguous duplicates remain rejected.
- Supplier profiles expose self-declared capabilities and operating hours for consenting local checks. The impact report exports original request IDs, attempts, separate receipt/restart times, assumptions and simulation provenance.
- Hosted-review configuration supports a private isolated schema and explicit externally exposed web binding. Bootstrap checks the schema, requires unique reviewer credentials, and initializes an empty database only. External deployment requires an authorized hosting account.

## Evidence and remaining work

The latest full Windows sequence passed 10 unit/parser checks, 27 MySQL checks, 11 Chromium checks, the production build and standalone concurrency scenario. Backup and restore verification matched the contents of all ten test tables. The updated review package contains the visual rehearsal, authentic test screenshots, proposal, script and pilot plan.

Actual participant consent, feedback, benchmark records and field results still require participation. The public repository, video and HTTPS links require authorized publication. The report records cross-browser verification status separately. These limits matter for the submitted claims.

[Verification report](verification-report.md) · [Round 1 submission text](round-one-submission.md) · [Pilot protocol](pilot-runbook.md)
