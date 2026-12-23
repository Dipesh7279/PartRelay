# Implementation progress

## Completed

- Built the modular Express API, React and Vite client, and InnoDB migrations in the initially empty workspace.
- Created a loopback MySQL 8.0.46 instance for PartRelay on port 33316 so the installed service and its existing databases did not need to change.
- Implemented factory requests, inventory management, CSV and XLSX preview and commit, match explanations, timed declarations, complete-request holds, handoff, receipt, separate production restart and metrics.
- Seeded 8 fictional organizations, 12 demo users, 80 inventory entries and 10 request histories. Added a safe development reset and a mixed-validity inventory sample.
- Added Windows instructions, architecture and ER diagrams, a timed demonstration script, verification report and pilot submission summary.

## Decisions

- Store category-specific specifications as validated JSON and keep requests, disclosures, inventory and reservations relational.
- Use one whole-request reservation and document Group B verification on its request-linked offer.
- Rank usable confirmed pieces by deadline, readiness and straight-line distance. Keep replayable per-request reservation submissions.
- Keep demo business fixtures stable and anchor historical timestamps relative to the seed run for repeatable freshness and expiry behavior.

## Verification

- Migration, seed, development reset and frontend build succeeded.
- 7 unit/parser tests and 8 API integration tests passed. The 5-unit/4-unit race and concurrent release checks ran against real MySQL.
- All 4 Chromium tests passed, covering the full jury workflow, XLSX import, denial fallback and a 390 px viewport. The bundled app also passed a live sign-in smoke check at `http://localhost:3001`. See [the verification report](verification-report.md).
- Runtime dependency advisories returned zero after updating the spreadsheet implementation.

## Remaining pilot work

- Run a consenting cluster pilot, document its baseline and compare actual confirmation and receipt times.
- Test additional browsers and operational deployment characteristics before broader rollout.

## Shortlisting update

- Added canonical pieces, separate package listings, deadline ranking and explicit late acknowledgment. A supplier can correct the unreserved shelf count and confirm its offer within one transaction.
- Added five-second visible polling and live refresh on focus, request-scoped pending reply closure and separate historical outcome measures.
- Verified 9 unit and parser tests, 11 MySQL tests, the standalone concurrency check, 5 Chromium tests and the production build. Applied the new migration to development without resetting its data.
- Produced a one-page PDF, an 84-second captioned walkthrough, verified screenshots, the measured demo request and a two-minute live fallback.

## Unlisted-stock release

- Added targeted in-app shelf checks for exact requests without a full on-time offer, limited to three opted-in suppliers in the factory's cluster. Suppliers can reuse private stock or create a request-only offer from the shelf.
- Added dispute reporting and transactional reconciliation after handoff. Both server entry points use the same pre-dispatch expiry job. The first usable offer has its own immutable event, separate from first reply, handoff, receipt and production restart.
- Applied migration 003 without resetting development data. Verified 9 unit/parser tests, 15 MySQL tests, 7 Chromium tests, the standalone concurrency check and the production build.
- Refreshed the one-page pitch, 84-second video, screenshots and two-minute script around the unlisted-stock scenario. The pilot and financial assumptions remain illustrative.

## Final shortlisting pass

- Added idempotent follow-ups for overdue or reconciled requests, with full linked timings and the existing stock and consent checks.
- Unified outreach outcomes and added pilot sample counts and episode-level medians. The mixed-channel completed response test returned three of four.
- Added the local pilot operator command and five-organization runbook. Disposable tests verified first-account provisioning, organization isolation and deactivation of an existing session.
- Passed 9 unit/parser tests, 18 MySQL tests, 8 Chromium tests, the standalone concurrency test and the production build.
- Built the portable judge package, verified its links and video offline, and restarted the clean demo for the next two-profile rehearsal.

## Sourcing lifecycle and supplier inbox

- The source audit found the listed backend changes were still pending. Direct confirmation now ignores targeted offers. The supplier inbox prioritizes unexpired, revision-current, shared, active piece offers for open requests.
- Unavailable exact listings are excluded from shelf-check preselection. A reply that would duplicate an unavailable listing now explains how to reactivate it. Impact reporting chooses the latest received reservation for handoff timing.
- Pending confirmations, pending shelf checks, and pre-dispatch holds show the local deadline and remaining time in both workspaces. The factory request detail shows five responsive steps, with handoff, receipt, and restart visible as distinct stages. Both factory deadline inputs prevent choosing past times, and only the Matching inventory tab polls for updated matches.
- A supplier can enter a physical count when the ledger shows zero. The confirmation starts at one piece, requires the count in that case, and uses the entered count as the maximum.
- Added `npm.cmd run verify`, three InnoDB regressions, and Chromium coverage for the stepper at 390 px, deadlines, and zero-count recovery. The first integration run exposed an incorrect test assumption about the request detail response, so the test now reads dispatch time from the reservation row. The first full Chromium run exposed an old optional-count locator in the draft-preservation test, which now supports the required count label when earlier receipt leaves zero stock.
- Added the [shortlisting audit and master prompt](shortlisting-master-prompt.md) and updated the [two-minute live fallback](demo-script.md). A consenting field pilot and measured industrial outcomes remain open.

### Final PowerShell verification

The complete `npm.cmd run verify` rerun exited `0` and ran these checks sequentially. MySQL and Chromium used `partrelay_test` with the standalone demo stopped.

| Command | Final result |
| --- | --- |
| `npm.cmd test` | 9 passed, 0 failed |
| `npm.cmd run test:db` | 21 passed, 0 failed |
| `npm.cmd run build` | Vite 7.3.8 built 1,689 modules in 10.07 seconds |
| `npm.cmd run test:e2e` | 9 Chromium tests passed, 0 failed |
| `npm.cmd run demo:concurrency` | 1 passed, 0 failed |

This pass required no migration. `npm.cmd start` restarted the application on port 3001 and `/api/health` returned `ready`. `npm.cmd run package:review` rebuilt the portable judge package. Offline Chromium verified eight local asset references, a 390 px layout, and playback of the 84-second recording. `npm.cmd run demo:live` reseeded the disposable schema after verification. `npm.cmd run demo:profiles -- --headless` signed in both roles in separate Chromium profiles.

### Judge review framing and final verification

- Updated [judge-review.html](judge-review.html) to frame the 4.7 s and 12.4 s simulation metrics explicitly as automated digital workflow latency (separate from real-world physical shelf check and transport times).
- Re-ran `npm.cmd run verify && npm.cmd run package:review` against `partrelay_test` after stopping the port-4317 demo listener: 9 unit/parser tests, 21 MySQL integration tests, Vite production build (1,689 modules in 8.12s), 9 Playwright Chromium tests, and 1 standalone concurrency test all passed, and `output/partrelay-judge-review/index.html` was regenerated.

### Finalist differentiators

- Added `ALERT_DISPATCH_SIMULATED` activity events in `askSupplier` and `inviteShelfCheck` so the request timeline surfaces how shop-floor suppliers are notified via SMS/WhatsApp webhook integration in the pilot.
- Added the zero-dependency SVG `ClusterMap` proximity schematic to `RequestDetail` (`matches` and `offers` views) and a client-side `Export pilot report (CSV)` download on the `Impact` page.
- Re-ran `npm.cmd run verify && npm.cmd run package:review` against `partrelay_test`: 9 unit/parser tests, 21 MySQL integration tests, Vite production build (1,689 modules in 8.93s), 9 Playwright Chromium tests, and 1 standalone concurrency test all passed, and `output/partrelay-judge-review/index.html` was rebuilt.

### Hackathon polish and API request protection

- CSV export now prefixes formula-like values beginning with `=`, `+`, `-`, or `@` before CSV quoting. Supplier deduplication in `ClusterMap` retains the ready/on-time status when duplicate supplier entries occur.
- The request timeline emphasizes `ALERT_DISPATCH_SIMULATED` as a simulated alert. The offers view explains why partial offers cannot be combined for a whole-request reservation and links back to Matching inventory. Supplier import clears its file control after a successful commit; inventory edit mode explains that identity and specification fields are locked.
- Added a per-IP `/api` rate limit of 300 requests per minute in normal environments, skipping `/api/health`; the existing stricter login limiter remains on `/api/auth/login`. The first full run exposed that the browser suite's live polling exceeds 300 requests per minute. The isolated `NODE_ENV=test` server therefore uses a 1,000-request limit, while normal operation retains 300. A focused integration test verifies the active limit and health-check exemption.
- Added cautious Nagpur Metro relevance wording to the judge page and submission summary: depot maintenance/local MSME sourcing is framed as a potential use case, not an existing partnership or deployment.
- Confirmed port 4317 had no listener before the final verification run with `Get-NetTCPConnection -State Listen -LocalPort 4317 -ErrorAction SilentlyContinue`.
- First `npm.cmd run verify && npm.cmd run package:review` attempt: 9 unit/parser and 22 MySQL tests passed, build passed, but 2 of 10 Chromium tests were blocked after the 300/minute limit was reached; the chained concurrency and package steps therefore did not run.
- Final `npm.cmd run verify && npm.cmd run package:review` exited `0` against the dedicated test database: 9 unit/parser tests passed, 22 MySQL integration tests passed, production build passed (1,689 modules in 9.65 seconds), 10 Chromium tests passed, and 1 concurrency test passed. `npm.cmd run package:review` rebuilt `output/partrelay-judge-review/index.html`.
- Alert delivery remains simulated; no live SMS/WhatsApp webhook or webhook URL is configured. Real participant outcomes and operational deployment/load validation remain outstanding.

### Selection-readiness review

- Added [nagpur-metro-selection-master-prompt.md](nagpur-metro-selection-master-prompt.md) with an evidence-bounded selection assessment, known product/validation gaps, and a reusable audit/remediation prompt.
- The review identified stale test counts in `docs/verification-report.md`: earlier sections report 18/8 and 21/9, while the latest full run above records 22 MySQL tests and 10 Chromium tests. Reconcile this before presenting the verification report to judges.
- No application code changed for this documentation-only task. No tests were rerun; the most recent full command and observed results remain the final verification entry above.

### Final Round 1 remediation — 18 December 2026

- Reproduced three additional API defects on the disposable test schema and corrected them. Migration 006 supports verified missing specifications, supplier-cancellation offer invalidation, cancellation reasons and separate arrival estimates. Factory activity sanitizes private stock reconciliation events including historical messages, while supplier inventory audit retains exact quantities. All targeted regression tests passed.
- Unified the supplier inbox and dashboard preview, prioritized deadlines and the next action, surfaced stale polling data with retry/backoff, added account-scoped throttling with separate anonymous limits, corrected the proximity scale, enabled audited stock specification edits, and required explicit full-receipt and cancellation confirmation. Impact export includes original request, attempt, separate receipt/restart and assumptions.
- Added guarded fictional judge initialization, configurable server binding, private credentials and the HTTPS deployment runbook. `PARTRELAY_JUDGE=true` requires production mode and the dedicated `partrelay_judge` schema; local demo shortcuts stay disabled. The source and media require permission before external publication.
- Migration 007 adds supplier capability categories, declared operating hours, dispatch references and separate receipt evidence. Common spreadsheet header aliases map to the accepted fields. Added the participant intake guide and blank observation template. Genuine recruitment and baseline records depend on consenting contacts.
- First P0/P1 InnoDB run: 26 passed. The full captured P0/P1 sequence exited 0 (9 unit, 26 MySQL, 11 Chromium, production build, 1 concurrency). The full P2 capture with `PARTRELAY_CAPTURE_DEMO=1` exited 0 (10 unit, 27 MySQL, 11 Chromium, Vite build of 1,689 modules in 10.70s, 1 concurrency). `npm.cmd run test:backup` verified all ten table hashes and 194 fictional records after MySQL restore. No development reset occurred. Applied migrations 006 and 007 to development with all eight business-table row counts preserved, restarted the API and checked `/api/health`.
- Regenerated the one-page summary and 110-second walkthrough with current Chromium screens, independent receipt and restart events, supporting XLSX, technical verification, recovery and mobile screenshots. Decoded all 2,640 video frames. Rendered the PDF visually and checked typography and layout. Measured timestamps in the local evidence record are synthetic digital workflow timings.
- Initialized a local Git repository and staged only the allowlisted source/configuration examples, documentation and fictional review assets. The staged-path audit excluded local environment/database files, dependency trees, traces and key files. No external publication has been authorized yet.
- Installed Playwright Firefox and WebKit after the initial sandbox download stalled. The first Firefox run crashed its page processes before navigation under the restricted sandbox. The WebKit run completed five of eleven tests, with two date-input validity failures and four 60-second UI timeouts. Added explicit local-date validation across browsers, increased non-Chromium time allowance, and made profile switches explicit in the tests. Firefox launched successfully outside the browser sandbox. The subsequent cross-browser replay is required before claiming support.
- The unrestricted Firefox full run passed 10/11, with a cold sign-in assertion timing out. The full WebKit rerun passed 9/11, with intermittent retry-button removal and draft test timeouts. Added pending sign-in feedback, longer non-Chromium expectation timeouts, and exercised manual retry before restoring the failed network route. The targeted Firefox replay passed 1/1 in 36.5s and the targeted WebKit replay passed 2/2 in 1.1 minutes. Across full runs and replays, all eleven scenarios passed in each engine. These are separate runs, not a single uninterrupted all-green run for Firefox or WebKit.
- Final `PARTRELAY_CAPTURE_DEMO=1`, `PARTRELAY_BROWSER=chromium` verification exited zero: 10 unit/parser tests, 27 MySQL tests, a 1,689-module production build in 11.15s, 11 Chromium tests (1.8 minutes), and 1 concurrent-reservation test. The real MySQL backup/restore matched 10 tables and 194 fictional records. The sequential pilot-load test passed with 12 accounts, 384 HTTP reads in bursts of 32, zero failures, a median of 89.8 ms and 95th percentile of 182.4 ms; the local burst took 1.45 seconds. Palette spot checks yielded 5.90:1 or better for sampled text/background pairs and 3.33:1 for focus on white.
- The latest digital simulation recorded 2.4 seconds to first usable offer, 7.6 seconds to handoff, 12.2 seconds to receipt and 12.9 seconds to the independent restart event. The current release master prompt focuses on authorized public link preparation and actual pilot evidence. External publication and participant authorization remain outstanding.
- Rebuilt the one-page summary and recorded walkthrough from the final Chromium capture. Rendered the PDF and visually inspected the layout and updated values. FFmpeg decoded all 2,640 H.264 frames of the 110-second, 1600 × 1040 recording. `npm.cmd run package:review` passed; offline Chromium verified 12 local HTML references, 33 Markdown links, 390 px width and video playback. Restarted the development API with the final build on port 3001 and started the isolated demonstration on port 4317 after all tests completed. Both returned health `ready`, and the headless profile command authenticated both roles.
- Reviewed 92 staged paths and 77 text files for private-key/token patterns and exact local environment secret values; none matched. Created local commit `4dca9da` and verified a 92-file Git source archive. Extracted that archive in a fresh ignored directory and installed 238 packages using `npm.cmd ci --offline --include=dev --no-audit --no-fund`. The clean production build passed in 6.52 seconds. The first unit command, run without an environment, failed configuration validation; following the documented setup step with fixture-only environment values and an unreachable DB port gave 10/10 passing unit/parser tests. Ten additional hosted configuration guard subprocess checks passed, without opening any DB connection. The application source was unchanged for these extra checks. Both local health endpoints remained ready. No repository, video or application was published.
- Rehearsed the actual production-mode judge initializer on a new loopback-only MySQL 8.0.46 instance in an ignored temporary directory, independent of the existing development and disposable regression schemas. The first local staging setup could not authenticate the initial root account through the sandbox's network routing. Verified and stopped its exact temporary PID, then provisioned scoped staging and shutdown accounts through the new instance's startup SQL, with generated one-time secrets. The first successful bootstrap created 10 tables and 177 fictional records, and a repeat preserved their digest. An initial cookie assertion expected Lax, while the application correctly uses Strict. The fresh final staging rehearsal exited 0: the bootstrap digest matched, the local production API returned ready, the fictional default password was rejected and both reviewer roles authenticated with judge mode enabled and Secure, HttpOnly, SameSite=Strict cookies. Shut down the stage instances and removed their temporary data. The two original local health endpoints remained ready. External HTTPS and actual publication remain outstanding.

### Reservation lifecycle hardening — 23 December 2026

- Persisted per-reservation transition action hashes and actor roles in migration 008. Identical retries return the current reservation state without repeating stock changes or activity events; mismatched payloads and cancellation roles are rejected. A locking replay lookup fixes a reproduced MySQL snapshot race where concurrent retries could both miss the committed transition row.
- Lifecycle closures now persist all pending supplier replies as expired and shelf checks as closed, recording `closed_at` only for early closure so timeouts remain distinct in impact metrics. Expired pending replies are persisted by the existing cleanup cycle. Receipt, cancellation and reconciliation paths also close any stale pending replies before reopening or completing sourcing.
- Added InnoDB regressions for concurrent ready/dispatch/receipt/expiry/reconciliation/cancellation retries, mismatched replay payloads and roles, stale inventory revisions, stale reply closure, alternative confirmed offers, and unchanged private-offer audit behavior. Updated backup verification to include the transition replay table.
- Fixed the 390 px top bar overflow discovered by the full browser suite while retaining the fictional-demo label.
- `npm run verify`: 10 unit/parser tests, 29 InnoDB integration tests, Vite build of 1,689 modules, 11 Chromium tests, and the standalone concurrency test all passed. An initial browser run was blocked because the Playwright Chromium binary was absent; after installing the matching browser, the complete suite passed.
- `npm run test:backup`: dump/restore hashes matched across 11 tables and 196 fictional records.
- `npm run test:pilot-load`: 12 accounts, 384 reads in bursts of 32, zero failures; 49.9 ms median and 86.8 ms p95. All database operations used the disposable `partrelay_test` schema.
