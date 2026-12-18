# PartRelay recorded walkthrough

**110 seconds.** Captioned Chromium recording and supporting test screenshots. All organizations, physical actions and cost assumptions are fictional. Timings measure the digital simulation.

| Time | Screenshot | What to highlight |
| --- | --- | --- |
| 0:00–0:10 | [An exact spare is missing from shared stock](screenshots/01-no-listing.png) | A fictional Hingna factory requests four pieces for its stopped line. |
| 0:10–0:20 | [Ask an opted-in supplier nearby](screenshots/02-invitation.png) | Deccan selects Vidarbha Toolworks and sends an in-app shelf check. |
| 0:20–0:34 | [The shelf check finds four pieces](screenshots/03-supplier-shelf.png) | The supplier verifies the exact part and prepares a private offer for Deccan. |
| 0:34–0:46 | [A confirmed offer reaches the factory](screenshots/04-private-offer.png) | The offer appears automatically and is visible to the requesting factory. |
| 0:46–0:55 | [Reserve the whole requirement](screenshots/05-reservation.png) | PartRelay holds all four pieces in a single stock transaction. |
| 0:55–1:04 | [Record the supplier handoff](screenshots/06-handoff.png) | Vidarbha marks the reservation ready and records collection. |
| 1:04–1:14 | [Confirm full receipt](screenshots/07-receipt.png) | The factory records receipt. Production restart remains a separate action. |
| 1:14–1:22 | [Record production restart separately](screenshots/07b-restart.png) | Only record restart when production resumes. The simulation records a separate event. |
| 1:22–1:32 | [Measure the digital workflow](screenshots/08-impact.png) | Simulation: usable offer 2.4 s \| handoff 7.6 s \| receipt 12.2 s \| restart 12.9 s. |
| 1:32–1:38 | [Supporting proof: imperfect spreadsheets](screenshots/support-spreadsheet-import.png) | CSV and XLSX preview flags invalid and duplicate rows while preserving valid records. |
| 1:38–1:44 | [Supporting proof: technical verification](screenshots/support-technical-verification.png) | Uncertain identifiers require documented human review; known conflicts block reservation. |
| 1:44–1:50 | [Supporting proof: recover after a failed handoff](screenshots/support-handoff-recovery.png) | Linked recovery preserves the original timeline. A separate InnoDB race allowed one hold and one conflict. |

[Recorded event timings](demo-measurements.json) · [Two-minute live fallback](../../docs/demo-script.md)
