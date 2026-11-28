# Multi-region / horizontal scaling

A single Flowboard server process is enough for small teams. To run multiple instances:

1. **Shared state** — move `server-data.json` to PostgreSQL. Use the schema sketch in `docs/SCALE.md`.
2. **Shared blobs** — replace `server-blobs/` with S3/R2/MinIO; update `/api/blobs/:id` accordingly.
3. **Real-time** — replace in-memory SSE listener maps with Redis pub/sub. Each instance subscribes to channels `state`, `crdt`, `cursor`, `focus`, `rtc`, `typing` and forwards events to its local clients.
4. **Sessions** — store users and tokens in Postgres/Redis rather than `server-users.json` so tokens survive restarts and are shared.
5. **Sticky sessions** — not required once state is external; use round-robin behind TLS.
6. **Backups** — schedule Postgres snapshots and blob bucket versioning; keep `DATA_ENCRYPTION_KEY` consistent across regions.
7. **Feature flags** — set `FEATURE_FLAGS` identically on every instance, or move to Unleash/LaunchDarkly.

Client changes are not needed: SSE reconnects automatically, and offline queued changes flush through any instance.
