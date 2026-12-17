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

## Epic list and handover

In **Operations & security**, pick ORISO and open an internal ticket by its title. Use the left arrow to fold a group. Searching brings back matching children and their ancestors. Select a parent in the details to move a ticket. Mark an empty ticket as an epic to prepare a group. Direct ticket links require an authorized Dreambau session.

Choose a skill in the row. A selection made in a closed row saves immediately. Edits in an open row are drafts until saved. The picker offers the shipped Understand Kit, the [Matt Pocock handoff](https://github.com/mattpocock/skills/blob/61703f8f71d668e40369940cc95e0d758d02e67b/skills/productivity/handoff/SKILL.md) reference, the viewer's non-archived private inventory names and their own team assignments. Only the chosen name is saved with the ticket. Private instructions stay on the author's machine unless the author explicitly enters shareable instructions. All ticket readers can see saved notes, checks, links and session references.

Add acceptance checks with a phase and outcome. Check a box for a pass or select a failure explicitly. Session labels can name the agent and machine. Use clean HTTPS links without credentials or query parameters, absolute local paths, or machine references such as `m1:/work/report.png`. Local references are text. Dreambau never executes SSH or reads local files. A session must supply its real link in the form or checkpoint. No chat is made public. Links still need their own permissions.

Use **⋯ → Copy handover** on a saved ticket. It fetches the latest authorized Markdown, including links, the ticket snapshot time, skill guidance, notes, checks, checkpoint, evidence and sessions. Pages are checked for a single revision. Review the content before sending it, especially private session references and local paths. Common token patterns are masked, but the exporter cannot detect every sensitive detail.

The dedicated machine reader can request the same document. Each request uses the existing bounded response protocol. The explicit handover command assembles the pages and can produce a longer document than the compact resume command.

```sh
npm run --silent work-state -- handover ITEM_ID --markdown
```

### Seed an issue tree

The import runs beside the initialized store, using the same two file settings as the PR importer. Use an operator token with **Issues read** and metadata read for the approved repository. The arguments are its numeric GitHub repository ID and the root issue number. Run one of these commands, depending on the installation.

```sh
npm run work-state:issues -- REPOSITORY_ID ISSUE_NUMBER
node dist/server/work-state/import-issues.js REPOSITORY_ID ISSUE_NUMBER
```

The importer verifies the repository before and after the read. It imports the root and native sub-issues within that repository in one database transaction. Cross-repository trees, duplicates, ambiguous links and excessive sizes fail the import. The maximum is 500 issues and eight child levels. The importer takes Markdown task boxes outside fenced examples as suggested acceptance checks and recognizes clean image and evidence links. Review the imported boxes before treating them as proof. It never writes to GitHub. Repeat imports add missing tickets and preserve existing local details. GitHub edits, moves and closures are not synchronized automatically.
