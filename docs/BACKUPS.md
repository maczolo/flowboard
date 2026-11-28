# Backups & disaster recovery

The optional server creates an encrypted backup every six hours in `backups/`, keeping the last ten snapshots. Backups use the same `DATA_ENCRYPTION_KEY` as `server-data.json`; without that key, encrypted backups cannot be restored.

## Manual operations (owner only)
- `POST /api/backups/create` — create a snapshot now
- `GET /api/backups` — list snapshots
- `POST /api/dr/drill` — restore-validate the newest snapshot and return `{ok, backup}`
- `GET /api/backup` — download the current state as JSON
- `POST /api/restore` — restore from a backup payload

In the app: command palette → Settings → **Backup now**, **DR drill**, **Sessions**, **Compliance pack**.

## Recommendations
- Mount `backups/` on durable storage and copy it off-host.
- Store `DATA_ENCRYPTION_KEY` in a secret manager, not in the repository.
- Run the DR drill monthly and after every server upgrade.
- For multi-region setups, see `docs/MULTIREGION.md`.
