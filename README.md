# Flowboard

A dependency-free, local-first Trello-style kanban app. Open `index.html` in a modern browser — there is no build step, no server, and no account to create.

## Run it

```bash
open index.html      # macOS
# or just double-click index.html in your file manager
```

To run on localhost, use `npm run dev` and open `http://localhost:3000`. Deploy the same build to Vercel (`vercel.json`) or Netlify (`netlify.toml`): both run `npm run build` and publish `dist/`. See `docs/DEPLOY.md`. Optional Supabase sync (`docs/SUPABASE.md`) can replace the collaboration server for cross-device state sync; a static deploy includes every client feature.

Everything is stored in your browser's `localStorage`, so your boards are there the next time you open the same file in the same browser. The app is fully offline-first: edits queue locally, attachments stay in IndexedDB, and the service worker caches the app shell. When connectivity returns (or you press Sync now), pending changes and blobs flush to the optional server and reconcile via card-level merging. See `docs/OFFLINE.md`.

## Features

- **Home dashboard** — a greeting hero with an overall completion ring, workspace stats, progress-rich board tiles, and due/assigned/activity widgets; search keeps boards with matching cards visible.
- **Today panel** — a daily agenda on the home screen with due/overdue cards, one-click completion, blocked and in-flight counts, plus a focus-session launcher (`F`).
- **Today view** — a full daily plan (`T`) across every board with overdue, today, tomorrow, and next-7-days groups, one-click completion, move-to-today/tomorrow, focus-dock pinning, label/member/priority filters scoped to the day, a daily wrap-up with tomorrow’s preview, keyboard flow (`J`/`K` move, `X` done, `S` reschedule, `P` pin), and per-card focus sessions that log time to the card.
- **Saved views** — keep filters, view mode, sort, grouping, column visibility, and swimlane combinations as board tabs; switch back to All cards in one click, copy a view to another board, or share views from the board menu.
- **Card quick actions** — hover a card for complete, open, duplicate, and archive shortcuts without leaving the board.
- **Board pulse** — a toggleable activity rail with present collaborators, today's updates, overdue and WIP pressure, and quick links to analytics or focus mode.
- **My work** — press `M` for a cross-board view of cards assigned to you, grouped by urgency with quick *mark complete* and *open card* actions; deep-link with `#view="work"`.
- **Supabase sync** — optional cross-device state sync with Realtime presence/cursors, Supabase Auth (password, magic link, TOTP MFA), a private Storage bucket served through signed URLs, browser-generated thumbnails, and local IndexedDB caching. See `docs/SUPABASE.md`.
- **Workflow guardrails** — card **types** (task/bug/feature/epic) and **priority** badges, per-list **WIP limits** that block drops when a list is full, and a **dependency graph** of “blocks / blocked by” links with at-risk highlighting.
- **Flow analytics** — sprint **burndown** and **cumulative flow** charts with PNG/CSV export, plus a 52-week workspace **activity heatmap** on the home screen.
- **Calendar sync** — subscribe boards to external `.ics` feeds and push due dates through the included Supabase Edge Function example.
- **Cloud extras** — publish and install shared **cloud templates**, and keep a shared **audit log** in Supabase.
- **Accessibility & scale** — ARIA live announcements for sync/connectivity changes, keyboard home navigation (`H`, `Shift+P`, arrow keys between board tiles), and virtualized rendering for lists over 60 cards.
- **Card details** — start dates, stickers, and lat/long locations, plus reusable checklist templates applied from the card modal.
- **More board views** — **Map** plots located cards on an offline grid; **Photos** galleries card covers and image attachments.
- **Board look** — gradient presets, custom colours, and uploaded background images (stored as blobs).
- **Portfolio** — workspace rollup of progress, points, goals, active sprints, due work, and upcoming milestones; deep-link with `#view="portfolio"`.
- **Accounts** — email/password, magic links, phone OTP, optional TOTP two-factor authentication with recovery codes, and a subscribeable `.ics` calendar feed.
- **Connectors** — two-way Slack/Teams/Discord webhooks, GitHub and inbound-email endpoints, and Drive/Zoom link connectors.
- **Boards** — create, rename, star, recolor, duplicate, and delete boards. Three demo boards are seeded on first launch.
- **Lists** — add, rename, sort by due date, and archive; drag the list handle to reorder.
- **Cards** — title, description, due date with time and daily/weekly/monthly repeat (with overdue/today/soon states), labels, members, image covers, attachments, checklists with bulk complete, comments, and a per-card activity log.
- **Drag & drop** — reorder cards within a list, move them between lists, and reorder lists. Works with mouse and with touch (long-press on a card); the board auto-scrolls near its edges.
- **Undo & archive** — `Cmd/Ctrl+Z` (and `Shift` to redo) reverses changes; cards and lists are archived rather than deleted and can be restored or purged from the board's Archive dialog.
- **Bulk edit** — shift-click cards to select several, then move, label, or archive them together from the selection bar.
- **Templates** — define reusable card templates in the board menu, then apply one from the add-card composer.
- **Backup & restore** — export one board or all boards as JSON, and import exports back into the app.
- **Search & filters** — `/` focuses search; on the home screen, results from every board are grouped by board, while on a board search filters cards. The Filter menu narrows by label, member, due state, priority, type, custom fields, and **connected card** (links, subcards, and parents).
- **Views** — switch a board between kanban, a month **Calendar** of due dates, an editable **Table** with sorting, grouping, column visibility, and inline property editing, a member/label **Swimlane** layout, and a **Timeline** of card spans.
- **Notifications** — a bell shows an activity feed with an unread count; actions across the app add entries.
- **Labels** — create, rename, recolor, and delete board labels from the Labels dialog.
- **Custom fields** — add text, number, date, dropdown, multi-select, checkbox, URL, formula, and rollup fields per board; edit them on cards or directly in the table, filter by them, and choose which fields show as badges on card fronts.
- **Automation** — create rules such as "when a card is created in Backlog, add the Design label" or "when moved to Done, mark due complete".
- **Comments** — `@mentions` with autocomplete and a "mentions of me" notification filter, plus safe markdown (bold, italic, code, links, lists) with a description preview.
- **Reminders** — opt into browser notifications for a card's due date; checked every minute.
- **Power tools** — `⌘/Ctrl+K` command palette, custom board colours, saved filter presets, and `.ics` calendar export.
- **Planning** — time estimates and a start/stop timer, bidirectional **cross-board** card links with typed relationships, backlinks and rollups (count, checklist %, points, logged time, next due), snooze-until-a-date, presentation mode (`P`), and a daily digest.
- **Starters & mobile** — create boards from built-in templates; on touch screens swipe a card right for actions or left to archive, popovers become bottom sheets, and an offline badge appears when disconnected.
- **Workflow extras** — historical board snapshots with sparkline, time reports, recurring cards, Trello/`.ics` import, a richer notification center, keyboard drag (`D` + arrows), and a first-run tour.
- **Workspaces** — create a workspace first, then boards inside it; switch, rename, or delete workspaces from the home screen.
- **Platform** — settings for accent/radius, language (EN/ES/FR), optional OpenAI-compatible AI and Web Push; public read-only board links; sync conflict review; CRDT co-editing for descriptions and comments; WebRTC huddles.
- **Server extras** — Google/LDAP/SAML/SCIM hooks, webhooks + recipes, GitHub/email inbound, GraphQL SDK, event sourcing, VAPID push, Stripe-style billing, SIEM, GDPR, encryption, feature flags and metrics.
- **Ecosystem** — plugins, custom dashboards, saved queries, BI export, sprints/velocity, SLA, story points, whiteboard, standups, leaderboard, TV/ambient modes, and Jira/Asana/Todoist migration.
- **Platform extras** — template marketplace, plans, referrals, public boards, voice input, AI commands/digests, approval chains, incident mode, polls, QR codes, a focus dock that queues pinned cards into back-to-back focus sessions, backups, DR drills, session control and compliance exports.
- **Card handoff** — send a card to another board (move or copy) with label/member matching, promote checklist items into cards, and archive/restore whole boards.
- **Scheduled automation** — weekly rules that create cards automatically, with last-run tracking and a manual engine that also runs at startup.
- **Members** — add/remove board members and assign them to cards.
- **Theme** — light/dark toggle, persisted across reloads.
- **Multi-tab sync** — changes propagate to other open tabs via `BroadcastChannel` and `storage` events.
- **Keyboard** — `⌘/Ctrl+K` opens the command palette and `?` the shortcut sheet; `Enter`/`Space` opens a focused card, `/` focuses search, `Escape` closes popovers/notifications/dialogs/cards (and first blurs a text field). Undo/redo work with `Cmd/Ctrl+Z` and `Cmd/Ctrl+Shift+Z`. Dialogs trap focus and restore it on close.
- **Responsive** — layouts adapt down to narrow phone widths, with touch-friendly drag handles.

## Shared workspace (optional)

The app works alone by opening `index.html`. To collaborate across browsers:

```bash
node server.js            # http://localhost:3000 (no npm install needed)
```

Open that URL, click the **Shared workspace** button in the top bar, and sign in with a name. The first user becomes **owner** and can invite **members** (edit) or **viewers** (read-only) with shareable invite tokens. Boards sync live via server-sent events, online collaborators appear in the top bar, and their cursors/cards show on the board. Concurrent edits merge per card (last writer wins). The server keeps its copy in `server-data.json` (gitignored).

When served over HTTP the app is also installable as a PWA and caches itself for offline use.

## Tests

```bash
npm test          # pure logic (Node's built-in test runner, no install needed)
npm install       # only if you want browser tests
npm run test:e2e  # Playwright smoke tests (installs browsers on first use)
npm run test:visual -- --update-snapshots  # create visual baselines
npm run test:visual  # compare against baselines
```

Lighthouse audits of both the home screen and an open board score 100 for accessibility and best practices.

## Notes

- Attachments are stored as blobs in IndexedDB (metadata only in `localStorage`), up to **25 MB per file**. JSON exports embed attachments so backups stay complete; older data-URL attachments are migrated automatically.
- Without the optional server, the app is single-user and offline: "real-time" then means synchronization between tabs of the same browser. With `server.js`, collaboration, roles, and presence are available.
- Real-time sync is whole-state over server-sent events; CRDT/live-cursor editing is intentionally out of scope for this build.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | App shell; loads the stylesheet and ordered scripts. |
| `styles.css` | Themes, layout, components, drag states, responsive rules. |
| `src/*.js` | Ordered classic scripts: state, rendering, UI, drag & drop, dialogs, sync. |
| `server.js` | Optional dependency-free collaboration server. |
| `sw.js`, `manifest.webmanifest`, `icon.svg` | PWA support. |
| `tests/` | Unit and Playwright smoke tests. |
| `types.d.ts`, `jsconfig.json` | Editor-only typings — no build step. |
