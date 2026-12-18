# PartRelay verification report

## Latest verified release — 18 December 2026

Windows PowerShell, Node 24.14.0, npm 11.9.0, MySQL Community Server 8.0.46 and Playwright Chromium, Firefox and WebKit. All destructive fixtures, database tests and browser scenarios used `partrelay_test` only. The port-4317 standalone demo was stopped during verification.

| Executed command | Actual result |
| --- | --- |
| `npm.cmd test` | **10 passed, 0 failed** (matching and spreadsheet parsing including header aliases). |
| `npm.cmd run test:db` | **27 passed, 0 failed** using real InnoDB transactions. |
| `npm.cmd run build` | **Passed**, Vite 7.3.8 built 1,689 modules in 11.15 seconds. |
| `npm.cmd run test:e2e` | **11 Chromium tests passed, 0 failed**, including stale-data recovery and the 390 px layout. |
| `PARTRELAY_BROWSER=firefox`, then targeted replay | Full run 10/11 passed. The remaining unlisted-spare scenario passed in a targeted replay after the sign-in wait and feedback correction. |
| `PARTRELAY_BROWSER=webkit`, then targeted replay | Full run 9/11 passed. Both stale-refresh recovery and supplier draft preservation passed in the targeted replay after explicit retry sequencing. |
| `npm.cmd run demo:concurrency` | **1 passed, 0 failed**. |
| `npm.cmd run test:backup` | Real MySQL dump and restore matched the contents of ten tables and 194 fictional records. |
| `npm.cmd run test:pilot-load` | 12 authenticated fictional accounts, 384 HTTP reads in 12 bursts of 32 concurrent requests, zero errors. Median 89.8 ms, 95th percentile 182.4 ms, 1.45 seconds total. |
| `npm.cmd run package:review` | Passed. Offline Chromium opened the package, checked 12 local HTML asset references and 33 Markdown references, verified the 390 px layout, and played the 110-second recording. |
| `npm.cmd start` and `npm.cmd run demo:live` | Both local health endpoints returned `ready`; `npm.cmd run demo:profiles -- --headless` authenticated both isolated demo roles. |
| Clean source-archive rehearsal | Extracted reviewed commit `4dca9da` to a fresh directory. `npm.cmd ci --offline --include=dev --no-audit --no-fund` installed 238 packages, the production build passed in 6.52 seconds, and all 10 unit/parser tests passed with fixture-only environment settings. |
| Hosted configuration guard rehearsal | Ten subprocess checks passed in the clean checkout: accepted the valid hosted configuration and rejected HTTP origin, development/test/other judge databases, demo shortcuts, non-production judge mode, an empty DB password, and weak/default reviewer passwords. These checks did not connect to MySQL. |
| Local production-mode judge deployment rehearsal | Started a new temporary MySQL 8.0.46 instance bound to loopback with a distinct `partrelay_judge` schema and scoped credentials. Initial bootstrap migrated and seeded 10 tables and 177 fictional records. A second bootstrap preserved a SHA-256 digest of all tables. The local production-mode API returned `ready`, rejected the default demo password, and authenticated the factory and supplier with Secure, HttpOnly, SameSite=Strict session cookies and judge mode enabled. Shut down the temporary services and removed their isolated data. |

The complete `npm.cmd run verify` sequence exited zero, followed by the backup and pilot-load tests. Set `PARTRELAY_CAPTURE_DEMO=1` for the same run to capture the main scripted browser rehearsal and supporting screenshots. Migration 006 and 007 applied to the test schema and then to the development database, with all eight business-table row counts preserved. Development data was never reset during this pass.

## Verified acceptance

| Area | Evidence |
| --- | --- |
| Matching | Exact manufacturer and part keys, meaningful suffixes, incompatible specifications, missing specifications requiring verification, piece aliases, stable ranking and late handoff acknowledgment. |
| Inventory | CSV and XLSX validation, common ledger header aliases and duplicate-column rejection, bounded file parsing, physical count correction preserving held quantity, safe specification edits, revision invalidation. |
| Targeted shelf checks | Zero shared results, opted-in same-cluster suppliers, invitation cap and expiry, exact private listing reuse, supplier capability categories and hours, completion of verified missing specifications and conflict rejection. |
| Reservations | One whole-quantity hold; two four-piece reservations against five available produce one 201 and one 409; same-key retries; exactly-once cancellation and expiry; supplier cancellation retires its offer and enables a fresh confirmation or linked attempt. |
| Handoff and recovery | Ready, dispatched, disputed, reconciled and received transitions; disputed stock stays held; full receipt confirmation; optional reference and receipt note; linked sourcing recovery and separately recorded restart. |
| Privacy and security | Backend ownership and role checks, foreign origins, parameterized queries, bounded uploads, account deactivation, direct/targeted offer isolation and sanitized factory timeline counts even for historical records. Anonymous/IP and authenticated account limit checks pass. |
| Browser | Listed and unlisted sourcing, pending targeted checks on supplier overview, inbox replies, denial fallback, zero ledger correction, keyboard focus on a recovered action, stale-data indicator and disabled sourcing when refresh fails, mobile no-horizontal-overflow check, XLSX import, formula-safe CSV and linked recovery. |
| Impact | First reply vs first usable offer, readiness vs estimated arrival, first and successful handoff, attempt/original receipt times, separate restart, outreach counts and episode-level samples. Cost remains illustrative. |
| Pilot operations | Provision both roles, opt-in per supplier, separate organization access, deactivation of existing sessions, and verified backup restoration in the disposable database. |

## Reproduced defects and regression proof

The earlier audit reproduced HTTP 409 for both reuse and new-record responses to an exact incomplete listing, HTTP 201 for re-reserving a supplier-cancelled offer, and disclosure of detailed private counts through request activity. Three new InnoDB tests show compatible shelf-verified specifications can complete an existing record while held stock is preserved, cancellation closes the offer and releases stock exactly once, and historical as well as new private audit messages remain visible only in the supplier inventory audit. The [bug audit](bug-audit.md) records the specific fixes.

## Recorded digital simulation

The latest Chromium rehearsal produced four independent measurements from the request event record.

- First usable offer: **2.4 seconds**
- Handoff: **7.6 seconds**
- Full receipt: **12.2 seconds**
- Separate production restart: **12.9 seconds**

All organizations, actions, parts, timing assumptions, and monetary assumptions in the judge demonstration are fictional. These elapsed times measure automated state transitions and coordination, including scripted interactions. Actual shelf checking and transport require field measurement. A 24-hour baseline and ₹18,000 per hour are illustrative inputs. The cost comparison calculates max(0, assumed sourcing baseline hours minus request-to-receipt hours) × assumed hourly cost. It provides a hypothetical sourcing-delay figure rather than measured downtime savings.

The source event record is [demo-measurements.json](../output/shortlisting/demo-measurements.json). Latest screenshots show the complete lifecycle, new offer recommendations, full receipt and restart, spreadsheet validation, technical verification, linked handoff recovery and 390 px mobile layout. The video is 110 seconds. The one-page summary and generated judge page use the same recorded event data.

## Operational status and limits

- All eleven browser scenarios have passed on each of Chromium, Firefox and WebKit across the recorded full runs and targeted replays. Firefox needed an unrestricted browser launch because the restricted environment crashed page processes. WebKit's datetime validity exposed a genuine UI gap corrected with explicit local-date checks. The individual Firefox and WebKit reruns verify previously failing scenarios; the report does not claim a single uninterrupted green run for either engine.
- Palette spot checks found at least 5.90:1 contrast for the sampled text/background pairs and 3.33:1 for the focus indicator on white. Browser coverage includes keyboard focus recovery, labels and the 390 px layout. A comprehensive assistive-technology audit and verification on Node 22.12 remain outstanding.
- The guarded judge-mode initializer and hosting configuration are locally rehearsed on an independent MySQL instance. All destructive regression suites still target `partrelay_test`. External HTTPS, private cloud networking and live links require publication authorization and hosting credentials.
- Provider notification delivery is simulated. No live SMS or WhatsApp delivery is claimed.
- The local burst test exercises the normal authenticated API rate limits and ordinary reads from 12 accounts sharing one IP. The reservation integration test separately exercises competing writes. Sustained load, WAN latency, deployment uptime and service capacity need field infrastructure validation.
- The five-organization Hingna pilot design and observation template are complete. Actual participants, feedback, baselines, field outcomes, a dedicated penetration assessment and production-scale load validation remain outstanding.
- Historical verification runs and test counts are retained chronologically in the repository's `docs/progress.md`. This report states the latest release's results.
