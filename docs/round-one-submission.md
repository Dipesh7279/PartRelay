# Junction 2027 Round 1 submission — PartRelay

## Selected problem

Problem 2 — The Missing Spare Part

## Project explanation

PartRelay helps factories find exact industrial spares when a production line is down, including stock missing from digital registers. Factories enter manufacturer, part number, required specifications, quantity and handoff deadline. Shared inventory produces explainable matches, including items that need human technical review. If the stock is unlisted, a consenting supplier in the same cluster receives an in-app shelf check and can send a request-only offer after physical verification.

The factory reserves the complete quantity in one database transaction, preventing competing buyers from over-allocating stock. Supplier handoff, full receipt and production restart are recorded separately. If handoff fails, pieces remain held until receipt or reconciliation. Basic CSV/XLSX imports and manual records support factories using imperfect stock ledgers.

The prototype uses React, Express and MySQL InnoDB. It runs with fictional data and works without paid AI or routing services. Begin with five consenting Hingna MIDC participants, collect historical sourcing baselines and compare time to first usable offer, receipt and restart. Expand into Butibori and MIHAN after measuring participation and outcomes.

## Links for Polyground

| Required submission field | Value |
| --- | --- |
| GitHub repository URL | Pending authorized publication |
| Public walkthrough video URL | Pending authorized upload |
| Live HTTPS demo URL | Pending authorized deployment |
| Additional evidence | One-page summary, two-minute live script and verification report in the review package |

## Additional notes

The automated walkthrough measures fictional digital workflow events. Physical shelf checks, transport, downtime reductions and monetary savings require field validation. The cost illustration assumes a 24-hour sourcing baseline and ₹18,000 hourly cost. External SMS/WhatsApp alerts are simulated. Metro depot maintenance is a potential future application. The prepared hosting configuration uses synthetic records and dedicated reviewer credentials to provide in the submission after deployment.

## Reviewer materials

- [Project one-page pitch](../output/pdf/partrelay-shortlisting.pdf)
- [Captioned prototype walkthrough](../output/shortlisting/partrelay-walkthrough.mp4)
- [Live demo script](demo-script.md)
- [Verification report](verification-report.md)
- [Hingna pilot plan](pilot-runbook.md)

Check the registered team details and the actual Polyground fields before final submission. Verify each public link in a fresh browser session. The organizer's deadline is 19 December 2026, 5 PM IST.

[Official Junction 2027 website](https://junction2027.aidnagpur.in/) · [Organizer's Round 1 guide](https://in.linkedin.com/company/aidnagpur)
