# ORISO work state

The Testmails server can host internal ORISO tickets and an optional GitHub pull request view. Startup never schedules network jobs. Without `WORK_STATE_CONFIG_PATH`, authorized requests receive HTTP 503. The store is independent of the accounts database.

## Enable the server

Use Node 20 and the existing Testmails configuration. Create a private, persistent directory writable only by the service account for the SQLite file and its WAL. Set `WORK_STATE_CONFIG_PATH` to a protected JSON file outside the repository. Replace the illustrative values with the approved GitHub repository ID, exact name, integration branch and Testmails user UUID. Use an empty grants array to deny access to everyone.

```json
{
  "databasePath": "/var/lib/work-state/tickets.sqlite",
  "repositories": [
    {"id": "123", "project": "oriso", "fullName": "OpenResilienceInitiative/example", "integrationBranch": "dev"}
  ],
  "grants": [
    {"actorId": "12345678-1234-4123-8123-123456789abc", "repositoryIds": ["123"], "internal": true},
    {"actorId": "machine:oriso-reader", "repositoryIds": ["123"]}
  ]
}
```

Run `npm run build` and start the service with `WORK_STATE_CONFIG_PATH=/etc/work-state/config.json npm start`. Restart after changes. Startup replaces all grants in one transaction. Never reuse an ID for a different repository. A ticket retains access requirements for all repositories previously linked to it. An explicit `internal` grant is also required for tickets that have ever had no links.

With an active, strongly authenticated ORISO user, check `GET /testmails/api/work-state/repositories` and `GET /testmails/api/work-state/items`. Confirm a user without grants sees empty lists and cannot access a known ticket. Browser changes require same-origin JSON requests. Editing a ticket requires its current `expectedVersion`. Stop the importer and remove the configuration variable on restart to disable work state while preserving data.

## Read GitHub pull requests

Run a single local import beside the server after startup, with access to the same initialized database. Use a separate, short-lived, read-only GitHub credential restricted to approved repositories. Grant metadata, pull requests, checks and commit statuses read access only. Put the token in an owner-only regular file (mode 0600 or 0400) owned by the importing user. Keep it out of the web service and CLI arguments.

```sh
export WORK_STATE_DATABASE_PATH=/var/lib/work-state/tickets.sqlite
export WORK_STATE_GITHUB_TOKEN_FILE=/run/private/work-state-github.token
node dist/server/work-state/import-cli.js
```

The source equivalent is `npm run work-state:import`. A scheduler can invoke the same command with the two variables set and overlapping runs disabled. Size the interval to the repository count and API budget. Each repository gets up to six five-minute slices in the same process. A deadline resumes the in-memory checkpoint after the repository identity is rechecked. Restarting the process starts a fresh scan. For a multi-page open inventory, the importer also walks all PRs in creation order and checks that the open numbers match. Budget for one extra request per 100 historical PRs in those repositories. A superseded snapshot counts as zero imports. Each run reads open PRs and confirms the current state of previously open PRs, including merges. It does not backfill older closed PRs. A complete null review decision can mean no required reviews. It does not imply approval. The only GraphQL operation is a fixed read query. No GitHub writes, webhook or new API privileges are needed.

Verify the JSON report and the repository timestamps. An empty registry, incomplete inventory, partial checks or missing review data produce a nonzero exit. Failed inventories preserve the previous confirmed PR data. Rate limiting stops the run. Review the data view before retrying. Checks, reviews and merges are separate from deployment and acceptance. No board, release, deployment or acceptance feed is activated by this import.

## Query as a machine

Provision a dedicated expiring identity in a separate file at `WORK_STATE_IDENTITIES_PATH` (the `work-state-identities.json` key of the coordination Secret), with project `oriso`, action `work-state:read` and a matching `machine:<id>` grant. Only checkpoint writers additionally need `work-state:checkpoint`. Keep the machine token separate from GitHub and from the shared Test Access registry. Use only work-state actions in the dedicated file. Never add those identities to the shared registry. The previous server version cannot parse the new actions. A rollback leaves the shared registry and its revocations intact. Use macOS Keychain service `dreambau-work-state` or `~/.config/dreambau-work-state/identities/oriso-reader.token` owned by the user, mode 0600.

```sh
export WORK_STATE_IDENTITY=oriso-reader
export WORK_STATE_URL=http://127.0.0.1:3000/work-state/api/v1
npm run --silent work-state -- attention --project oriso --limit 25
npm run --silent work-state -- resume ITEM_ID --markdown
```

The example targets the local service. The default HTTPS URL requires a separately verified gateway route for `/work-state/api/v1`. The current Testmails ingress does not publish that route. Keep machine access private. Output defaults to JSON. Use `--markdown` for a handoff prompt and review any ticket or PR text before sharing. Run `npm run work-state -- --help` for details.

## Verify without live credentials

```sh
npm test -- tests/work-state tests/machine-http
npm run lint
```

The import tests use local fixtures. They do not prove network access, production grants, deployed versions or successful live synchronization.

## Enable the coordination view

After the approved Testmails image has rolled out, sign in with a project-scoped account and visit [Coordination](https://dreambau.com/testmails/#coordination). Use the same Dreambau UI for Dev and Pre-Dev. No public Pre-Dev ingress is required. The selected project determines which cards are visible. The server independently checks grants on every request.

The deployment supports an optional Secret and ConfigMap named `testmails-coordination` in the Testmails namespace. Create the Secret first through the existing secret manager. Mount the access file as `work-state.json` and the sanitized report as `register.json`. Set the database path in the access file to a separate persistent file under `/data`. Check backups and file ownership. Supply only the keys for provisioned features in the ConfigMap.

```yaml
data:
  work-state-path: /run/coordination/work-state.json
  register-path: /run/coordination/register.json
```

Set `dev-health` and `predev-health` independently to operator-approved HTTPS endpoints ending in `/api/v1/health`. Do not include credentials. Dev defaults to its public URL. Pre-Dev stays unconfigured until a private route is available. Verify DNS, TLS and network policy from the actual workload. The checked-in Testmails policy alone allows DNS egress only. Use narrowly scoped connectivity for the required services. A login redirect or denied request yields an unverified status. Do not expose an internal dashboard to supply a health check.

Restart the service after configuration or grant changes. Validate readiness, an ORISO-only login, a Dreambau-only login, a missing grant, ticket creation, status persistence, prompt copy and the private CLI. Confirm separate Dev and Pre-Dev probe timestamps against service logs. For rollback restore the previous image and configuration together. Retain the separate SQLite database and its WAL for recovery.

### Trivy report

The dashboard reads a bounded JSON snapshot at `ORISO_SECURITY_REGISTER` for ORISO only. Use a sanitized CI export, never a scanner dump. A report contains a rows array with unique IDs and unique image, package and advisory combinations. Each row describes a local image comparison. For example, a test fixture may contain the following data.

```json
{"release":null,"rows":[{"id":"S01","image":"synapse","ticket":752,"package":"example","advisory":"CVE-2026-1234","current":"2","previous":"1","open":false,"scanned":"2026-12-16T10:00:00Z"}]}
```

Replace the report after each verified scan. The server rereads it on page load. Invalid or missing reports never produce a clean result. The release field is specific to the Helm maintenance PR for issue 751. A candidate is displayed only after the GitHub release and ancestry checks confirm that the tag contains the merged change. A release does not establish a running digest. A missing candidate needs no GitHub request. The Dependabot link requires the viewer's own GitHub permissions. Platform metrics stay in Dreambau. Kio and Codex items need an authorized ticket or PR import to appear in retro prompts.

For a changed GitHub repository name, follow the [verified rename procedure](work-state-rename.md) before restarting the service.
