# Hosted reviewer deployment

Use a Railway project with two services: one Node web service and one MySQL 8 service with persistent storage. Use an isolated fictional `partrelay_judge` schema. Confirm available credits and the desired judging availability window before creating services. Keep MySQL on private networking and expose only the HTTPS web service.

## Configuration

Create a dedicated empty MySQL 8 schema named `partrelay_judge` and a database user scoped to it. The MySQL container can initialize these on an empty volume via `MYSQL_DATABASE`, `MYSQL_USER` and `MYSQL_PASSWORD`. Generate unique database and root passwords in the provider's secret store. Keep both credentials out of the repository. Assign the database service's private host and port to the app service.

| Web-service variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `BIND_HOST` | `0.0.0.0` |
| `PORT` | Railway's injected port |
| `WEB_ORIGIN` | Exact generated HTTPS Railway origin |
| `PARTRELAY_DEMO` | `false` |
| `PARTRELAY_JUDGE` | `true` |
| `DB_NAME` | `partrelay_judge` |
| `DB_HOST`, `DB_PORT` | Private MySQL endpoint |
| `DB_USER`, `DB_PASSWORD` | Dedicated judge-schema credentials |
| `JWT_SECRET` | Unique secret of at least 32 characters |
| `JUDGE_DEMO_PASSWORD` | Unique reviewer password, 12–72 bytes, supplied privately in submission notes |
| `TRUST_PROXY_HOPS` | Verified trusted ingress hop count, default `0` until configured |

Use Node 22.12 or later. Build with `npm ci --include=dev && npm run build`. Start a single web instance with `npm run judge:bootstrap && npm start`. Configure `/api/health` as the health endpoint. Bootstrap validates the database name and mode, applies migrations and seeds the fictional fixture only when the organization table is empty. Subsequent starts preserve data. Production uses Secure, HTTP-only, SameSite cookies. Local demo sign-in shortcuts stay disabled; the authenticated judge workspace includes the fictional example forms and simulation label.

Reviewer email addresses are `factory@partrelay.demo` and `stale@partrelay.demo`. Use the separate generated `JUDGE_DEMO_PASSWORD`, provided to the reviewers. Keep two browser profiles for the interactive walkthrough. Check the site in a fresh browser from the public HTTPS address. Verify authentication, the factory and supplier views, and health. Preserve the existing reviewer schema on redeploy.

Monitor credit usage and availability until judging concludes. Run all automated database and browser tests against `partrelay_test` locally. The hosted data is fictional and separate from the local fixture and any future field pilot. Stop or remove the temporary service only after the judging period and separate approval.

[Railway MySQL guide](https://docs.railway.com/databases/mysql) · [Private networking](https://docs.railway.com/networking/private-networking/how-it-works) · [Free plan and usage limits](https://docs.railway.com/pricing/free-plan)
