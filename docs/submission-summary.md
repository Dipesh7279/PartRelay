# PartRelay submission summary

## Problem

One unavailable bearing, valve, belt or sensor can stop production. The correct spare may already be sitting in another factory's stores or with a nearby dealer, but paper records, stale stock ledgers and calls across suppliers slow emergency sourcing.

## Solution and innovation

PartRelay turns the search into a structured emergency request in pieces. When shared inventory has no usable offer, an opted-in local supplier can physically check the shelf and confirm stock directly to the requesting factory. The newly recorded stock stays private. Exact identifiers, documented verification and deadline checks steer the factory toward usable options. InnoDB transactions guard against two requests holding the same pieces. If handoff fails, the stock stays held until full receipt or supplier reconciliation.

This model could also support Nagpur Metro depot maintenance by connecting local MSME suppliers across Hingna, Butibori, and MIHAN; this is a potential use case, not an existing partnership.

## Feasibility

A single Node.js application and MySQL database serve the React interface. Participants can onboard from a CSV, an Excel workbook or manual entry. Sites can keep stock private and choose which listings to share. The demo runs locally with fixture coordinates and needs no mapping or AI service.

## Impact measurement

Measure time to first usable offer, handoff and receipt from application events. A supplier can reply early with an offer that is short or late, so the first reply is tracked separately. For requests with an entered baseline and hourly downtime cost, show a hypothetical cost comparison in the supporting evidence. The demo uses fictional organizations, synthetic history and entered assumptions. Sourcing time alone is distinct from total downtime.

## Pilot deployment

Start with five consenting participants in MIDC Hingna. Ask each participant to approve the inventory it shares, designate a stock verifier and choose whether to receive targeted shelf checks. Onboard by spreadsheet or manual entry. Document a historical sourcing baseline by category where available and compare time to first usable offer and receipt over the pilot. Interview factory and supplier teams about response burden, availability and technical verification quality.

The pilot depends on supplier participation and the accuracy of stock declarations. Human technical verification remains necessary for uncertain substitutions. Transport timing depends on the participants. Real-world impact has yet to be validated.

## Regional expansion

Add consenting participants cluster by cluster in Butibori and MIHAN before widening the region. Standardize common categories and audit rules as usage grows. Later capabilities can include ERP connectors, multilingual workflows, OCR, message notifications and regional logistics integrations.

The [one-page pitch](../output/pdf/partrelay-shortlisting.pdf) and [recorded walkthrough](../output/shortlisting/partrelay-walkthrough.mp4) use timings and images from a single automated simulation documented by the [storyboard](../output/shortlisting/storyboard.md).
