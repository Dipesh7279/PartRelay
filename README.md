# PartRelay

**Find the right part. Restart production faster.**

PartRelay is an emergency spare-part sourcing MVP for factories, dealers and repair shops in Nagpur industrial clusters. It lets maintenance teams turn a bearing, sensor, belt or valve requirement into a specification-aware search, a supplier stock declaration, a reservation and a tracked handoff. It records receipt and production restart as separate events.

Matching shows exact identifiers, items that require documented technical verification and known incompatibilities. Inventory listings show the recorded stock position and freshness. Suppliers declare the physical quantity for a particular request, and the API checks the offer and stock again when the factory reserves the part.

![A verified, request-only offer for an unlisted spare](output/shortlisting/screenshots/04-private-offer.png)

[110-second recorded prototype](output/shortlisting/partrelay-walkthrough.mp4) · [One-page pitch](output/pdf/partrelay-shortlisting.pdf) · [Round 1 project explanation](docs/round-one-submission.md) · [Verification report](docs/verification-report.md) · [Pilot plan](docs/pilot-runbook.md)

## Start on this workstation

This workspace was configured with an isolated MySQL 8 instance on loopback port 33316 and a local, ignored `.env`. From PowerShell in the project:

```powershell
.\scripts\start-workspace-mysql.ps1
npm.cmd run build
npm.cmd start
```

Open [http://localhost:3001](http://localhost:3001). The restart script uses the initialized workspace instance and returns immediately if that instance is already running. Use `npm.cmd run dev` for hot reload at [http://localhost:5173](http://localhost:5173). For a clean checkout, use the setup below.

## Set up a clean checkout on Windows

Install Node.js 22.12 or newer and MySQL Server 8.0.16 or newer. Use the normal MySQL service and a MySQL administrator for the one-time schema and account setup. If the MySQL client is outside `PATH`, pass its installed executable path to PowerShell.

```powershell
& 'C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe' -u root -p
```

Run this SQL inside the MySQL client. Replace the example password with a locally generated secret. If the named account already exists, use its credentials or create a differently named account and update `.env`.

```sql
CREATE DATABASE IF NOT EXISTS partrelay_dev CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE IF NOT EXISTS partrelay_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'partrelay_local'@'127.0.0.1' IDENTIFIED BY '<YOUR_LOCAL_PASSWORD>';
GRANT ALL PRIVILEGES ON partrelay_dev.* TO 'partrelay_local'@'127.0.0.1';
GRANT ALL PRIVILEGES ON partrelay_test.* TO 'partrelay_local'@'127.0.0.1';
```

```powershell
npm.cmd ci
Copy-Item .env.example .env
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
```

Set `DB_PASSWORD` and paste the generated value into `JWT_SECRET` in `.env`. Adjust `DB_HOST`, `DB_PORT` and `DB_USER` for your installation. Keep `DB_NAME=partrelay_dev` for the sample data and `TEST_DB_NAME=partrelay_test` for automated verification. The test suites recreate PartRelay rows in the **test** schema, so run the API tests and browser tests sequentially.

```powershell
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev
```

Use `npm.cmd run db:reset` to delete the PartRelay demo rows and recreate the original scenario. It requires development mode, demo mode and the exact `partrelay_dev` database name. The command affects all PartRelay records in that schema, including requests or inventory you entered.

| Setting | Purpose |
| --- | --- |
| `NODE_ENV`, `PARTRELAY_DEMO` | Development and demo mode. Production configuration requires HTTPS and disables the demo. |
| `PORT`, `WEB_ORIGIN` | API listen port and permitted browser origin. Vite proxies the API at `http://localhost:5173`. |
| `BIND_HOST`, `TRUST_PROXY_HOPS` | Loopback binding by default. Hosted HTTPS deployment explicitly selects its bind address and validated proxy hop count. |
| `PARTRELAY_JUDGE`, `JUDGE_DEMO_PASSWORD` | Guarded hosted fictional review mode and dedicated reviewer credential. See the deployment guide. |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Local MySQL connection. |
| `TEST_DB_NAME` | Disposable MySQL test schema. The name must be `partrelay_test` or begin with `partrelay_test_`. |
| `JWT_SECRET` | Server-side signing secret of at least 32 characters. |
| `CONFIRMATION_HOURS`, `FRESHNESS_HOURS`, `RESERVATION_HOURS` | Pending and offer validity by default, stale-record threshold, and pre-dispatch hold duration. |

## Demo accounts

For the two-profile shortlisting demo, run `npm.cmd run build` and `npm.cmd run demo:live`, then open `http://127.0.0.1:4317`. This command resets only the disposable test schema. Stop it before running the MySQL or Chromium suites. Open the [demo script](docs/demo-script.md), [one-page pitch](output/pdf/partrelay-shortlisting.pdf), or [captioned walkthrough](output/shortlisting/partrelay-walkthrough.mp4).

The main scenario starts with an exact spare that has zero shared listings. The factory invites a consenting local supplier, which verifies stock and sends a request-only offer. To enable targeted checks in a regular workspace, use the opt-in control under **Confirmations → Local shelf checks**. Migration `003_targeted_shelf_checks.sql` defaults existing organizations to opted out. The clean demo seeds its fictional Hingna suppliers opted in.

Every seeded account uses the password **`RelayDemo!2027`**. These credentials and organizations are for the controlled fictional demo.

| Account | Access |
| --- | --- |
| `factory@partrelay.demo` | Deccan Forgeworks factory desk |
| `maintenance@partrelay.demo` | Deccan Forgeworks, alternate factory user |
| `hingna@partrelay.demo` | Hingna Rotary Stores dealer |
| `stale@partrelay.demo` | Vidarbha Toolworks spare stores |
| `supplier@partrelay.demo` | Butibori Motion Supply dealer |
| `butibori@partrelay.demo` | Butibori Motion Supply, alternate supplier user |
| `mihan@partrelay.demo` | MIHAN Gauge & Drive dealer |
| `workshop@partrelay.demo` | Kanha Rebuild Works repair shop |
| `factory2@partrelay.demo` | Orange Ridge Packaging factory desk |
| `flow@partrelay.demo` | Wardha Road Flow Controls repair shop |
| `toolworks@partrelay.demo` | Vidarbha Toolworks factory desk |
| `packaging@partrelay.demo` | Orange Ridge Packaging spare stores |

Open a private browser window for the second role, or use separate browser profiles. The local demo sign-in screen provides shortcuts for the factory, primary supplier and alternate stores account. Follow the [jury demo](docs/demo-script.md). The [hosted reviewer deployment guide](docs/judge-deployment.md) describes the isolated HTTPS judge schema, guarded initialization, and privately shared credentials.

## Build and verify

The [pilot runbook](docs/pilot-runbook.md) describes the separate schema, the `pilot` operator command, and the measurement protocol for five consenting sites. Assemble the portable folder with `npm.cmd run package:review`, then open the generated `output/partrelay-judge-review/index.html`. It includes the pitch, video, screenshot backups, live script and test evidence. See the [final bug audit](docs/bug-audit.md) and [submission text](docs/round-one-submission.md) for current launch readiness.

```powershell
npm.cmd test
npm.cmd run test:db
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
npm.cmd run demo:concurrency
npm.cmd run test:backup
npm.cmd run test:pilot-load
```

The Chromium install is needed once when a matching Playwright browser is missing. With Chromium in place and `demo:live` stopped, `npm.cmd run verify` runs the full sequence. `npm.cmd run test:backup` dumps and restores only the fictional `partrelay_test` schema, verifies each table's content, and removes the temporary SQL dump. It requires MySQL command-line utilities in the standard Windows location, on `PATH`, or under `MYSQL_BIN_DIR`. `npm.cmd run test:pilot-load` measures a bounded burst of authenticated reads from twelve fictional participant accounts using the same test database. For additional browser verification, install Firefox and WebKit with `npx.cmd playwright install firefox webkit`, then run the suite independently with `$env:PARTRELAY_BROWSER='firefox'` or `'webkit'`. For the bundled app, run `npm.cmd run build` followed by `npm.cmd start`, then open [http://localhost:3001](http://localhost:3001). The API serves the browser build locally. Core sourcing runs without mapping services, remote AI or internet integrations after dependency setup.

## Inventory import

Use **Inventory → Spreadsheet import** to download a template and preview a UTF-8 CSV or the first worksheet of an ordinary XLSX workbook. Accepted headers are in the template and import screen. Common ledger headings like Brand, Part No, Qty, UOM, and Stock Location are recognized. The file can contain up to 300 data rows and 1 MB. To see valid, duplicate and invalid rows together, use [the sample CSV](demo/inventory-sample.csv). Preview is read-only, and committing skips invalid and duplicate rows. Use a blank cell when a specification is unknown. The `shared` flag defaults to false for manually entered and imported stock. Formula cells are rejected, and macros are never executed.

## Architecture and pilot scope

React, Vite, React Router, Tailwind and Lucide provide the web client. An Express modular monolith handles REST, Zod validation, bcrypt password hashes and signed HTTP-only session cookies. mysql2 issues parameterized queries against InnoDB. Supplier declarations and stock reservations are separate records. See [architecture](docs/architecture.md), [verification](docs/verification-report.md) and [submission and pilot summary](docs/submission-summary.md).

The MVP uses one complete hold per request, supplier-declared readiness, and straight-line distance from seeded cluster coordinates. A supplier stock declaration depends on the supplier's physical check. Real-world compatibility, transport and impact require pilot validation. Future work includes ERP integration, multilingual support, OCR, message notifications and logistics partnerships.
