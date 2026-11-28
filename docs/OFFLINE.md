# Offline-first sync

Flowboard is fully usable without internet. All board data lives in `localStorage`, attachments in IndexedDB, and the app shell is cached by the service worker.

## What happens offline
- Edits write to `localStorage` immediately and set `flowboard.needsSync = 1`.
- New attachments are stored as blobs in IndexedDB with `syncPending: true`.
- The top bar shows **Sync pending** and a Sync now button.
- `BroadcastChannel` keeps other tabs of the same browser up to date.

## What happens on reconnect
1. The `online` event (or SSE `onopen`) calls `flushSync()`.
2. Pending attachment blobs are `PUT` to `/api/blobs/:id`.
3. The local state is `POST`ed to `/api/state`.
4. The server state is fetched back and merged with local state using card-level last-writer-wins (`mergeStates`).
5. The dirty flag is cleared and a "Offline changes synced" toast appears.

## Fresh device with missing blobs
When a blob is missing locally but its metadata has a `blobKey`, `blobUrl()` fetches it from `/api/blobs/:id` and caches it in IndexedDB.

## Manual sync
Use the Sync now button in the top bar, or the `flushSync()` function from the console while connected.

## Limitations
- Whole-state merge is last-writer-wins per card; simultaneous edits to the *same* card rely on the Yjs CRDT for descriptions/comments.
- WebRTC huddles and live cursors require connectivity.
- If the server is unavailable for a long time, the dirty flag remains until it returns.
