# PartRelay workspace notes

- Use a single Express API and React client with one InnoDB database. Use Node 22.12+.
- The MVP reserves one complete requirement per request. Pre-dispatch expiry or cancellation releases stock. A reported handoff issue keeps stock held until full receipt or supplier reconciliation. Receipt and production restart are separate transitions.
- Keep matching, supplier declarations and reservation state separate. Only shared inventory enters general discovery. Targeted shelf-check offers are visible only to the requesting factory and owning supplier.
- Keep database time in UTC and show the browser's local time. Demo locations and historical results are fictional.
- Run database and browser tests using the dedicated test database. Avoid destructive operations on existing databases. Never publish code without authorization.
- Update docs/progress.md with implementation decisions, actual commands and any remaining blockers.
