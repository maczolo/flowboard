# Scaling beyond a single Node process

The dependency-free server is designed for small teams. For larger deployments:

## Storage
Move `server-data.json` to PostgreSQL:

```sql
CREATE TABLE workspaces (id text PRIMARY KEY, title text, created_at bigint);
CREATE TABLE boards (id text PRIMARY KEY, workspace_id text REFERENCES workspaces(id), data jsonb);
CREATE TABLE events (id bigserial PRIMARY KEY, ts bigint, type text, payload jsonb);
CREATE INDEX board_workspace_idx ON boards(workspace_id);
CREATE INDEX event_ts_idx ON events(ts);
```

Store attachments in S3-compatible object storage instead of IndexedDB so multiple devices share binaries.

## Real-time
Replace SSE + in-memory listeners with Redis pub/sub:

- publish state/crdt/cursor events to a Redis channel
- each Node instance subscribes and forwards to its local SSE clients
- keep presence in Redis with TTL keys

## Horizontal scaling
Run N stateless Node instances behind a load balancer with sticky sessions disabled. All shared state lives in Postgres/Redis; VAPID keys and webhook secrets come from the environment so every instance behaves identically.

## Feature flags & observability
- `FEATURE_FLAGS=copilot=true,whiteboard=false` → `/api/flags`
- `/metrics` exposes Prometheus counters for requests/errors
- ship `server-audit.log` and `server-events.log` to your SIEM

## Client
For very large boards, enable virtualized list rendering and move the search index into a Web Worker (see `docs/PERFORMANCE.md`).
