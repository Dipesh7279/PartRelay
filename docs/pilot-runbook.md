# Five-organization Hingna pilot

## Form the cohort

Start with two factories, two component dealers, and one repair shop or spare stores operator in MIDC Hingna. Obtain consent separately from each organization. Record which inventory each site approves for sharing and name one person responsible for checking shelves. Targeted shelf checks start off. The supplier can opt in under **Confirmations → Local shelf checks**.

Use the same cluster label for all five organizations. Record agreed organization coordinates to support straight-line distance. Select a small starting inventory of parts with verifiable identifiers. Suppliers can enter stock manually or preview and import a CSV or XLSX file. Common headings such as Brand, Part No, Qty, UOM and Stock Location map automatically. Match a sample of rows to the actual shelf before sharing. An unlisted part can be offered directly to one requesting factory. Under **Local shelf checks**, suppliers can declare capability categories and operating hours.

## Set up a separate database

From an authorized MySQL administration session, create the schema and a user scoped to that schema. Substitute a unique local password. Keep the pilot database, login, and signing secret separate from the demo. Use a separate browser profile if both apps run on the same host.

```sql
CREATE DATABASE partrelay_pilot CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'partrelay_pilot_local'@'127.0.0.1' IDENTIFIED BY '<unique local password>';
GRANT ALL PRIVILEGES ON partrelay_pilot.* TO 'partrelay_pilot_local'@'127.0.0.1';
```

Configure the connection for that account, set `DB_NAME=partrelay_pilot` and `PARTRELAY_DEMO=false`, and use a dedicated `JWT_SECRET`. Supply credentials through the local environment. Run migration and provisioning in PowerShell from the project root.

```powershell
npm.cmd run pilot -- migrate --database partrelay_pilot
npm.cmd run pilot -- provision --database partrelay_pilot --participant demo/pilot-participant.example.json
npm.cmd run build
npm.cmd start
```

Prepare one participant JSON per consenting organization using the [fictional example](../demo/pilot-participant.example.json). Use provider type `FACTORY`, `DEALER`, or `WORKSHOP` and an account role of `FACTORY` or `SUPPLIER`. Use a separate work email for each account. The operator command prompts for the initial password and stores a bcrypt hash. Deliver the password directly to the designated participant through the agreed channel. Keep passwords out of participant files and the review package.

Deactivate an account when the participant leaves. The next authenticated request from that account receives HTTP 401. The organization’s prior requests and inventory events remain available to authorized operators.

```powershell
npm.cmd run pilot -- deactivate --database partrelay_pilot --email stores@example.invalid
```

## Record a baseline and run the pilot

Each factory workspace reports its own measures. For a cohort-wide median, collect one consented, de-identified result per original request and take the median of those results.

1. Ask each factory to bring prior incident records for comparable part categories and urgency. Record the date, part category, request start, first firm supplier commitment, and receipt if available. Mark missing timestamps and record the sample count and date range. If a site has no comparable records, start a prospective baseline and label that gap.
2. Establish a two-week observation window and record every eligible incident, including declines and timeouts. The stock verifier records what was checked, how many pieces were unreserved, and when they would be ready for handoff. The factory records full receipt and separately records production restart when relevant.
3. For a failed handoff, record the issue before reconciling inventory. If a new search is needed, start a linked follow-up and retain the time from the original request. Review any unresolved reservation with both organizations.
4. At the end of the window, review **Impact → Pilot measures**. Report original request count, the median time to first usable offer with its sample count, the median time to receipt with its sample count, unanswered checks, and unresolved requests. Compare like-for-like baseline and pilot categories. Record missing outcomes and participant feedback before deciding whether to expand to Butibori or MIHAN.

The current shortlisting evidence is an automated simulation with a fictional 24-hour baseline and ₹18,000 hourly assumption. Pilot outcome fields remain unmeasured until consenting participants record actual incidents.

Use the [interview and consent guide](pilot-interview.md) and a copy of the [observation template](../demo/pilot-observations.example.csv). Keep identifiable records within the consenting organization. The exported pilot report includes original request IDs, links to attempts and separate receipt and restart timestamps.
