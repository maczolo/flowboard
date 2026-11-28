# Performance notes

Measured techniques used in Flowboard:

- **Progressive list rendering** — lists render 150 cards at a time; a "Load more" sentinel adds another page (`ui.listPages`) instead of mounting thousands of nodes at once.
- **Search index** — `rebuildSearchIndex()` builds a lowercase text map once per render; `cardMatches()` checks it before doing per-field work.
- **Debounced persistence** — `save()` records history synchronously but writes localStorage/IndexedDB after 60 ms, batching rapid edits.
- **Deferred blob hydration** — attachment images are attached after render via `hydrateBlobs()`, so rendering never waits on IndexedDB.
- **Global event delegation** — one click/keydown/pointer listener instead of per-card handlers.
- **Classic scripts** — no bundler or framework overhead; 10 small files load in order from the local disk.
- **Load checks** — `tests/load.test.js` exercises a 10,000-card board in under five seconds for normalize + filter.

## Ideas if scale grows further
- Windowed virtualization with fixed-height card rows and a scroll spacer.
- Move the search index to a Web Worker with incremental updates.
- Store board data in IndexedDB instead of JSON-in-localStorage to avoid serializing the whole document on each save.
- Split `src/40-overlays.js` (the largest module) into view-specific files.
