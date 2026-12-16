# Verify an ORISO repository rename

Pause imports and stop the service before updating the registry. Use the private database and token file variables from [work state](work-state.md). Back up the database including its WAL. Run the following after building, replacing the example with the existing numeric repository ID and the exact new GitHub name.

```sh
node dist/server/work-state/rename-cli.js 123 OpenResilienceInitiative/new-name
```

The command reads repository metadata from GitHub and checks both ID and full name. A mismatch leaves the local mapping unchanged. On success it updates the local registry and generated links together. It preserves grants, ticket associations, history, signed evidence and user-authored text. It never renames a remote repository.

After success, update only the matching repository name in the server configuration before restarting. Verify the repository, ticket links and PR history under an authorized account, then resume imports. An unverified name change in the startup configuration still fails closed.
