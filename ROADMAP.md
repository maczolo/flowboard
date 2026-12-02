# Flowboard roadmap

Status: `[ ]` todo · `[~]` in progress · `[x]` done

## Ground rules
- The app must stay runnable after every step; verify in the browser before moving on.
- Root keeps only entry files (`index.html`, `styles.css`, `app.js`); supporting material goes in `docs/`, `tests/`, `tools/`.
- Each completed step gets a git commit so changes are easy to review or revert.

## Step 0 — Workspace foundation
- [x] Roadmap with all follow-ups tracked here
- [x] Decide code layout: file://-safe classic scripts in `src/`, batched steps
- [x] Git repository + `.gitignore`
- [x] `docs/ARCHITECTURE.md` (data model, render flow, drag flow, sync flow)
- [x] Split `app.js` into 10 ordered classic scripts; browser smoke test passed

## Step 1 — Data safety
- [x] Undo/redo (toast action, topbar buttons, `Cmd/Ctrl+Z` / `Cmd/Ctrl+Shift+Z`)
- [x] Archive/restore cards and lists instead of hard delete
- [x] Board/all-board JSON export and JSON import
- [x] Move attachments to IndexedDB (25 MB cap, lazy blob URLs, migration, full exports)

## Step 2 — Card & board UX
- [x] Label manager (create/rename/recolor/delete)
- [x] Bulk card selection (shift-click → move/label/archive)
- [x] Card templates (managed from board menu, applied from the add-card composer)
- [x] Keyboard shortcut sheet (`?`) + focus traps in dialogs
- [x] Per-card activity history (due, labels, members, checklist, comments, attachments, moves)
- [x] Due-date extras (time, daily/weekly/monthly repeat, bulk checklist complete)

## Step 3 — Discovery & views
- [x] Cross-board search grouped by board
- [x] Calendar view of due dates (board/calendar toggle, month navigation)
- [x] Compact/table view
- [x] Swimlanes by member or label
- [x] Timeline / Gantt view

## Step 4 — Collaboration prep (still local)
- [x] Custom fields per board, filterable (text, number, date, dropdown)
- [x] Automation rules (card created / moved / label added → label, move, due, archive)
- [x] `@mentions` in comments with targeted notifications (autocomplete + "mentions of me" filter)
- [x] Markdown in descriptions/comments (sanitized, with preview toggle)
- [x] Due-date reminders via the Notification API (per-card toggle, hourly check)

## Step 5 — Engineering quality
- [x] Split `app.js` into modules (done in Step 0)
- [x] TypeScript typings + `npm run build:ts` compiles `ts/cli.ts` to `cli.js`; browser scripts remain zero-build JS
- [x] Unit tests for pure logic (`node --test`, no dependencies)
- [x] Playwright E2E smoke tests (`npm run test:e2e`)
- [x] Lighthouse accessibility pass (100/100; fixed accessible-name mismatches)
- [x] Storage schema versioning and migrations (`normalizeState`)
- [x] Progressive rendering for lists over 150 cards

## Step 15 — Product, AI, ops & delight
- [x] Template marketplace, plans/checkout, onboarding emails, public boards, referrals
- [x] Voice-to-card, AI standup digest, predictive dates, smart plans, AI merge, natural-language commands
- [x] Approval chains, SLA policies, incident mode, recurring list, bulk palette
- [x] Formula fields, live dashboards, report subscriptions, warehouse export, anomaly alerts
- [x] Video replies, polls/decisions, follow/unfollow, co-edited whiteboard state
- [x] OpenAPI spec, API playground, webhook inspector, plugin registry, CLI 2.0
- [x] Automated backups, DR drill, session policy UI, compliance packs, multi-region guide
- [x] Home dashboard, focus dock, voice standups, card QR codes, ambient palettes
- [x] Dedicated Today view (daily plan across boards, reschedule, pin, complete)
- [x] Cross-board card move/copy with label and member matching, board archive/restore, checklist-to-card promotion
- [x] Scheduled automation rules (weekday trigger → create card) with last-run tracking

## Step 21 — Realtime, guardrails & analytics
- [x] Supabase Realtime postgres changes, presence and live cursors with polling fallback
- [x] Supabase Auth: email/password, magic link and TOTP MFA enrollment
- [x] Private Storage bucket with signed URLs, browser thumbnails and IndexedDB fallback
- [x] Burndown and cumulative-flow charts with PNG/CSV export
- [x] External `.ics` calendar sync plus a Supabase Edge Function push example
- [x] Per-list WIP limits enforced on drag/drop and card moves
- [x] Card types and priority with badges, filters and board-card metadata
- [x] Dependency graph dialog with blocks/relates edges and at-risk highlighting
- [x] Shared cloud templates published to and installed from Supabase
- [x] Conflict indicator in the top bar and a review entry in the board menu
- [x] Shared Supabase audit log with a batched client queue
- [x] 52-week workspace activity heatmap on the home dashboard
- [x] ARIA live announcements for online/offline and Supabase sync changes
- [x] Virtualized rendering for long lists (`content-visibility`) with sentinel autoload
- [x] CLI Supabase `sync pull|push` via `SUPABASE_URL` / `SUPABASE_KEY`
- [x] Keyboard home navigation (`H`, `Shift+P`, arrow keys between board tiles)

## Step 20 — Sync and accessibility polish
- [x] Supabase Storage sync for attachment/background blobs with local IndexedDB cache and remote hydration
- [x] Keyboard-accessible board tile star/menu buttons, moved outside the tile link with `aria-pressed`
- [x] Home board count updates live while searching
- [x] Stable time-independent home visual baseline

## Step 19 — Vercel, Supabase and localhost
- [x] `vercel.json` with static build, SPA rewrite and headers
- [x] Optional Supabase sync adapter (fetch-based push/poll/merge) and SQL schema
- [x] Settings UI for Supabase credentials and manual sync
- [x] Zero-dependency local static server (`npm run dev` / `npm start`) on localhost

## Step 18 — Web deployment
- [x] Curated static `dist/` build (`npm run build`)
- [x] `netlify.toml` with build command, publish directory, and preview headers
- [x] `_redirects` / `_headers` for hash deep links and static-host compatibility
- [x] `docs/DEPLOY.md` with repo, manual, and CLI deploy steps

## Step 17 — Trello gap closure
- [x] Card start dates, stickers, and geographic locations
- [x] Reusable checklist templates with board-level management
- [x] Board background images stored as blobs
- [x] Map and Photos board views (offline, dependency-free)
- [x] Portfolio view with cross-board rollup and milestones
- [x] TOTP two-factor authentication with recovery codes on the optional server
- [x] Subscribeable `.ics` calendar feed endpoint and Settings UI
- [x] Connector catalog for two-way outbound/inbound integrations
- [x] Unit, server, E2E, and visual coverage for the new features

## Step 16 — My work view
- [x] Full-page cross-board view of cards assigned to you, grouped by urgency
- [x] Quick mark-complete and open-card actions, plus an optional completed group
- [x] Top-bar entry, home widget link, command palette command, and `M` shortcut
- [x] `#view="work"` deep link and `hashchange` navigation
- [x] Unit, E2E, and visual coverage

## Step 15 — Home experience
- [x] Hero greeting with workspace context and an overall completion ring
- [x] At-a-glance stats for boards, cards, due soon, and completed work
- [x] Rich board tiles with progress, due counts, and member avatars
- [x] Due soon, assigned to you, and recent activity widgets
- [x] Search keeps boards with matching cards visible
- [x] Responsive home layout and a cleaner mobile top bar

## Step 14 — Offline-first sync
- [x] Dirty-state outbox flag persisted across reloads
- [x] Sync queue flushes state and pending attachment blobs on reconnect
- [x] Server blob upload/download endpoints; fresh devices fetch missing blobs
- [x] Reconnect logic keeps saved server config and retries on `online`/SSE open
- [x] Sync status badge + manual Sync now button
- [x] Service worker caches Yjs and plugin assets for offline use
- [x] `docs/OFFLINE.md` documents the flow

## Step 13 — Ecosystem & delight
- [x] AI rule builder, text-to-cards, triage agent, board copilot
- [x] Story points, velocity, what-if impact, SLA, backlog refinement
- [x] Custom dashboards, saved queries, BI export, cohort analysis
- [x] Huddles, async standups, whiteboard, approval inbox
- [x] Plugin system, GraphQL SDK, event sourcing, webhook recipes
- [x] SAML/SCIM, SIEM, IP allowlists, encryption at rest, GDPR export/deletion
- [x] Feature flags, Prometheus metrics, scale guide
- [x] TV/ambient modes, leaderboard, Jira/Asana/Todoist migration, card embeds

## Step 12 — Remaining gaps closed
- [x] Yjs CRDT co-editing for card descriptions and comments (vendored IIFE, Y.Text diff sync across tabs/server)
- [x] LDAP login scaffold (`/api/sso/ldap`, env-configured)
- [x] Web Push with VAPID keys and service-worker push handler
- [x] Stripe-style billing webhook with signature verification and seat gating
- [x] TypeScript build for the CLI (`ts/cli.ts` → `cli.js`)

## Step 11 — Production quality
- [x] Incremental list rendering (150-card pages loaded on demand)
- [x] Full-text search index rebuilt on render
- [x] 30-day trash with restore/purge
- [x] Server audit log + owner-only audit endpoint
- [x] Deployment guide (`docs/DEPLOY.md`)
- [x] Playwright visual regression baselines (`npm run test:visual`)
- [x] Accessibility keyboard map (`docs/ACCESSIBILITY.md`)

## Step 10 — Platforms & workspaces
- [x] Workspaces created before boards; boards belong to a workspace; switch/create/rename/delete
- [x] Optional AI endpoint settings + offline fallback
- [x] Custom accent/radius themes and minimal i18n (EN/ES/FR)
- [x] Server hardening: persisted users, expiring invites, rate limits, board roles, backup/restore
- [x] Public read-only board links
- [x] System notifications via service worker + Web Push/VAPID (`/api/push/*`, subscribe in Settings); focus/typing presence indicators
- [x] Offline conflict review UI (keep mine / use theirs)
- [x] PWA install guide and responsive mobile layout

## Step 9 — Deeper workflows
- [x] Historical analytics snapshots (daily card/done counts, sparkline)
- [x] Time reports with CSV export
- [x] Recurring cards that spawn the next occurrence on completion
- [x] Notification center 2.0 (unread/mentions filters, mark read, watch a card)
- [x] Trello JSON board import
- [x].ics calendar import (two-way with existing export)
- [x] Keyboard drag (`D`, arrows, `D`/`Enter` drop, `Esc` cancel)
- [x] First-run welcome tour

## Step 8 — Focus & planning
- [x] Time tracking (estimate, start/stop timer, logged total, live display)
- [x] Bidirectional linked cards with chips and picker
- [x] Snooze cards until a date, with snoozed-card manager and auto-wake
- [x] Presentation mode (button or `P`, `Esc` to exit)
- [x] Daily digest dialog (due today, overdue, completed today)
- [x] Board starter templates (project launch, content calendar, personal routine)
- [x] Touch swipe gestures (right: card menu, left: archive)
- [x] Popovers become bottom sheets on narrow screens
- [x] Offline indicator in the top bar

## Step 7 — Power-user tools
- [x] Command palette (`⌘/Ctrl+K`) with fuzzy filtering and keyboard navigation
- [x] Custom board background colour (plus the seven presets)
- [x] Saved filter presets per board, with apply/delete
- [x] iCalendar (`.ics`) export of due dates

## Step 6 — Backend & platform
- [x] Optional Node server with login, invite, and owner/member/viewer roles enforced server-side
- [x] Real-time sync via SSE + presence (live collaborator avatars), client state push
- [x] PWA: manifest, icon, service worker offline cache, install prompt
- [x] Analytics dashboard (throughput, cycle time, WIP, due health)
- [x] Local AI-style helpers (suggest descriptions/checklists, summarize board)
- [x] Live cursors via `/api/cursor` + LWW card-level state merging (`mergeStates`); full CRDT remains out of scope
