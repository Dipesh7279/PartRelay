# PartRelay architecture

```mermaid
flowchart LR
  F["Factory browser"] --> R["React web client"]
  S["Supplier browser"] --> R
  R -->|Same-origin REST| A["Express modular monolith"]
  A --> U["Authentication and role checks"]
  A --> I["Inventory and bounded spreadsheet parsing"]
  A --> M["Matching and sourcing"]
  A --> O["Operational metrics"]
  U --> DB[("MySQL 8 · InnoDB")]
  I --> DB
  M --> DB
  O --> DB
```

The client stays on the same origin as the API. Vite provides the development proxy. Express serves the built client for the bundled local demo. The authentication middleware loads the user's current organization and role on protected requests. The API uses scope checks for both request ownership and supplier inventory ownership.

## Data relationships

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ USERS : employs
  ORGANIZATIONS ||--o{ INVENTORY_ITEMS : owns
  ORGANIZATIONS ||--o{ SPARE_PART_REQUESTS : raises
  USERS ||--o{ SPARE_PART_REQUESTS : opens
  SPARE_PART_REQUESTS ||--o{ SUPPLIER_OFFERS : requests
  SPARE_PART_REQUESTS ||--o{ SHELF_CHECKS : invites
  ORGANIZATIONS ||--o{ SHELF_CHECKS : receives
  SHELF_CHECKS o|--o| SUPPLIER_OFFERS : produces
  INVENTORY_ITEMS ||--o{ SUPPLIER_OFFERS : references
  SPARE_PART_REQUESTS ||--o{ RESERVATIONS : tracks
  SUPPLIER_OFFERS ||--o{ RESERVATIONS : authorizes
  INVENTORY_ITEMS ||--o{ RESERVATIONS : allocates
  SPARE_PART_REQUESTS o|--o{ ACTIVITY_EVENTS : records
  ORGANIZATIONS ||--o{ ACTIVITY_EVENTS : logs
```

Manufacturer and part-number keys are unique per stock owner. The display forms preserve casing and punctuation. Category-specific specifications live in validated JSON, with ordinary relational columns for quantities, ownership, request states and timestamps. UTC is used for database writes and API serialization. A reservation submission key is unique per request. Inventory constraints prevent a recorded count below held stock. Activity rows are append-only through application operations.

## Technical matching and availability

- **Group A** requires the same manufacturer and normalized identifier with no known or missing requested specifications.
- **Group B** includes a different identifier or missing requested information. An authorized factory user must record a verification note before requesting a physical confirmation. The offer stores their user ID and the timestamp.
- **Group C** is a known category or structured specification conflict. A small bearing rule also recognizes the displayed seal and clearance suffixes for the same manufacturer and numeric base in the explicit `<series>-<seal>-<clearance>` format. Both the confirmation and reservation paths check eligibility.

Matching preserves meaningful punctuation and suffixes. Partial text, category and overlapping specifications discover candidates. The emergency workflow uses pieces, with common aliases normalized to `pcs`. Packaged stock stays visible as a separate unit without an inferred conversion. A manufacturer part can have separate piece and package listings. Sufficient confirmations ready by the deadline come first, ordered by handoff readiness, Haversine straight-line distance and inventory ID. Late offers require acknowledgment before reservation. Unverified stock has a separate shelf-check group. Straight-line distances use seeded organization coordinates as the listing location.

Suppliers can send a confirmation and a shelf count together. The request, offer and inventory locks protect the correction. The new ledger total combines the counted unreserved pieces with existing holds, and only the current declaration is bound to the new inventory revision. Detailed quantities are logged in the supplier's inventory audit, and the requesting factory sees a sanitized reconciliation event, including for older events. Inventory revision changes and closed reply windows let the impact view distinguish a supplier decline, an unanswered timeout and a withdrawn or ineligible offer.

Recorded quantity, held quantity and request-specific declared quantity remain separate. A supplier confirmation is a declaration, with who confirmed it, expiry and availability from time. Offer availability is assessed at read time and rechecked under lock at reservation. Denied responses are unavailable and timeouts appear expired. A stock edit changes the inventory revision and invalidates outstanding declarations for new holds.

## Targeted shelf checks

If an exact request has no full confirmation ready by its deadline, the factory can select up to three suppliers that opted in within its cluster. Each supplier gets one invitation. The inbox exposes the part, specifications, quantity, deadline and requester. A supplier verifies the item on the shelf, selects an existing exact piece listing or creates a private one, and makes an offer to that request alone. The existing reservation transaction revalidates quantity, stock revision, compatibility and readiness. Private stock stays out of general discovery. Pending invitations close at the request deadline or when sourcing closes.

The request lock serializes invitations and declarations. Physical attestation can fill missing specifications on an existing exact listing, provided there is no known specification conflict. The change is audited and invalidates prior inventory revisions. Supplier capabilities and operating hours are self-declared and help factories choose an opted-in supplier. A full, technically eligible confirmation ready for handoff by the deadline records the first usable offer once. The deadline concerns handoff readiness. An optional supplier arrival estimate is distinct. The dashboard shows first supplier reply, usable offer, handoff, receipt and restart separately. The delivery duration uses the dispatch time of the completed reservation.

## Reservation transaction

1. Lock the factory-owned request row. Check the idempotency key after taking this lock so same-request retries serialize before they read the reservation history.
2. Lock the selected offer and stock row by primary key. Recheck the request state, full required quantity, offer ownership, expiry, stock revision, eligibility, declared quantity, offered handoff method and unheld quantity.
3. Insert the hold, increase reserved quantity, advance the request to sourcing in progress and append the activity event inside the same transaction.
4. Commit, or roll back on failure. A committed retry with the same key and payload returns the same reservation.

Handoff transitions use the request and inventory locks before the reservation mutation. The supplier can move a hold from reserved to ready to dispatched. Pickup is recorded as handoff at the dispatch step. The factory confirms receipt, which reduces both recorded and held quantities. The separate restart action records when the factory reports production has resumed.

Cancellation releases a pre-dispatch hold once and reopens the request. A supplier cancellation retires the selected offer and records the reason. A fresh listed confirmation or linked targeted follow-up can resume sourcing. Both the regular API and bundled demo use the idempotent expiry cleanup. A party can report a handoff issue after dispatch. Stock stays held until full receipt or supplier reconciliation. Reconciliation releases the hold, deducts unrecovered pieces, retires its offer and reopens the full request in one transaction. There is at most one complete active reservation per request. Optional dispatch references and receipt notes are visible to both reservation participants.

Reservation transitions persist an action-specific payload hash and actor role in the same transaction as the stock and activity changes. Identical retries return the current reservation state without repeating side effects; mismatched payloads or roles are rejected. Closing a request or reservation persists pending supplier replies as expired and pending shelf checks as closed, with `closed_at` distinguishing early closure from unanswered expiry.

## Import and operational trade-offs

A sourcing request can start a linked follow-up after the deadline, supplier cancellation or failed-handoff reconciliation. The transaction locks the original, checks that stock is no longer held for it, closes unanswered replies, and creates one successor with the same part and quantity. The original and follow-up retain their own timestamps. Pilot medians measure the episode from the original request.

The pilot operator command provisions the organization and first user together, with shelf checks disabled initially. Authenticated requests look up the account on each call so an old cookie loses access when an account is deactivated. The completed outreach response rate includes supplier replies and unanswered timeouts.

CSV and XLSX uploads are parsed as bounded data. XLSX parsing uses the first worksheet, bounded ZIP extraction and streaming XML events for supported literal and shared-string cells. Formula cells receive invalid-row feedback. Preview and commit both validate and check duplicates. A uniqueness constraint resolves an import race without updating the existing row. Private inventory is the default and discovery exposes a limited shared projection.

The application uses separate anonymous IP and authenticated account rate limits. Live reads back off after errors and surface stale results and the last successful update. A regional deployment would add infrastructure and operational monitoring when traffic warrants it. The pilot should use consented inventory, managed credentials, designated stock verifiers and a measured historical baseline.
