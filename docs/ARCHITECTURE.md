# Flowboard architecture

## Why plain scripts
The app is opened directly from disk (`file://`). Browsers block ES module imports from `file://`, so the code is split into **classic scripts** loaded in order by `index.html`. They share one global lexical scope: top-level `const`/`let`/`function` declarations in earlier files are visible to later files.

Treat the load order in `index.html` as the dependency graph. A file may use anything declared in an earlier file; it must not depend on a later file at *evaluation* time (function bodies are fine, since they run after all scripts load).

## File map

| File | Responsibility |
| --- | --- |
| `src/00-core.js` | Utilities, icons, seed data, store/state, filters, storage keys, `save()`, `activeBoard()` |
| `src/10-render.js` | Topbar, home, board, list/card templates, `render()`, filter application |
| `src/20-ui.js` | Toasts, popovers, dialogs, inline edit, card/list composers |
| `src/30-drag.js` | Pointer-based card and list drag & drop, drop persistence, auto-scroll |
| `src/40-overlays.js` | Notification panel, board create/edit dialog, filter UI |
| `src/50-card-modal.js` | Card detail modal, title/description/checklist/comments, modal actions |
| `src/60-pickers.js` | Label, member, due date, cover, and move pickers |
| `src/70-attachments.js` | File picking, data-URL storage, attachment menu |
| `src/80-actions.js` | Card/list menus and the central `handleAction()` dispatcher |
| `src/85-features.js` | Card types/priority, WIP limits, dependency graph, flow charts, heatmap, calendar sync, cloud templates/audit, thumbnails |
| `src/90-events.js` | Global event listeners, multi-tab sync, initial `render()` |
| `src/95-supabase.js` | Optional Supabase sync, Realtime presence/cursors, Auth + MFA, private Storage, cloud templates and audit |

`index.html` is the shell; `styles.css` holds all styling. `ROADMAP.md` tracks planned work.

## State and persistence

```js
state = {
  workspaces: [{ id, title, createdAt }],
  boards: [{
    workspaceId,
    id, title, bg, starred, createdAt,
    labels: [{ id, name, color }],
    members: [{ id, name, color }],
    lists: [{
      id, title,
      cards: [{
        id, title, desc, labels: [id], due: epochMs | null, dueDone,
        members: [id], checklist: [{ id, text, done }],
        comments: [{ id, author, text, ts }],
        attachments: [{ id, name, size, type, data: dataURL, ts }],
        cover: null | { type: 'color'|'image', value },
        createdAt, updatedAt
      }]
    }],
    activity: [{ id, ts, icon, text }],
    lastSeen
  }]
}
```

`ui` is ephemeral: current view/board, search query, filters, theme, open modal.

`save()` is debounced (60 ms), writes `flowboard.v2` to `localStorage`, and posts a `BroadcastChannel('flowboard-sync')` message. Other tabs reload state via `loadState()` and re-render; a `storage` event is the fallback. `flowboard.theme` and `flowboard.lastBoard` are separate keys.

## Render flow
`render()` rebuilds `#app` from `state` and `ui` using template strings. Interactive overlays (popovers, notifications, dialogs, the card modal) live outside `#app` so a re-render does not destroy them; the modal is explicitly refreshed with `renderModal()`. Event handlers are delegated from `document` in `src/90-events.js`, with `data-action` attributes dispatched through `handleAction()` in `src/80-actions.js`.

## Drag flow
A `pointerdown` on a card (or a list grip) starts a drag session. After a 5 px threshold (or a 280 ms long-press on touch), a ghost element follows the pointer, the source becomes a placeholder, and drop position is computed from element rectangles near the pointer. `persistCardDrop()` / the list `pointerup` handler mutate `state`, call `save()` and `render()`. A `suppressClick` flag prevents the click after a drag from opening a card.

## Conventions for new features
- Add pure helpers to `00-core.js` unless they clearly belong to a UI file.
- Add new `data-action` cases to `handleAction()` in `80-actions.js`.
- Mutate `state` first, then `save()`, then `render()` (and `renderModal()` when the modal stays open).
- Keep `index.html` load order consistent when adding a new script file.
- After each change: `node --check` every script, smoke-test in the browser, update `ROADMAP.md`, and commit.
