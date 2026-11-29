# API & integrations

The optional server (`node server.js`) exposes a small JSON API. Pass the login token as `?token=` or `Authorization: Bearer …`.

## Endpoints
- `POST /api/login` `{name}` → `{token, user, state}`
- `GET /api/state` → `{state}`
- `POST /api/state` `{state}` → save + broadcast (members/owners only)
- `POST /api/invite` `{name, role}` → invite token (owner only, expires in 7 days)
- `GET /api/events` → SSE stream of `state`, `presence`, `cursor`, `focus`, `connect` events
- `POST /api/cursor` `{boardId, cardId, x, y}`
- `POST /api/focus` / `POST /api/typing` `{boardId, cardId}`
- `POST /api/crdt` `{boardId, cardId, update}` → relay Yjs description updates
- `GET /api/sso/google`, `POST /api/sso/ldap` → SSO hooks (env-configured)
- `GET /api/push/key`, `POST /api/push/subscribe`, `POST /api/push/send` → Web Push/VAPID
- `GET /api/plan` → plan and seat limit
- `POST /api/billing/webhook` → Stripe-style signed subscription event
- `GET /api/public/boards/:id` → read-only board
- `GET /api/backup`, `POST /api/restore` (owner only)
- `GET /api/audit` (owner only)
- `POST /api/permissions` `{boardId, userId, role}` (owner only)
- `POST /api/2fa/setup` → `{secret, uri}` for an authenticator app (login required)
- `POST /api/2fa/enable` `{code}` → enables TOTP and returns eight recovery codes
- `POST /api/2fa/disable` `{code}` → disables TOTP
- `GET /api/calendar.ics?token=…&boardId?=…` → subscribeable iCalendar feed of due dates

## Connectors
The Integrations dialog lists two-way connectors: Slack, Teams and Discord outbound webhooks; GitHub and inbound email endpoints that create or update cards; and link-based Google Drive/Zoom connectors. `GET /api/recipes` returns starter webhook configurations.

## Webhooks
`GET /api/webhooks` lists hooks; `POST /api/webhooks` with `{url, events}` adds one, `{remove:id}` deletes one. Events: `card.created`, `card.moved`, `comment.added`, `card.updated`. Each POST is sent as:

```json
{ "text": "Flowboard: card.moved", "event": "card.moved", "payload": { "text": "…", "board": "…" } }
```

The `text` field makes hooks compatible with Slack/Teams/Discord incoming webhooks without extra configuration.

## GitHub / GitLab
Point a repository webhook at `POST /api/integrations/github` with a body containing `action` and either `cardId`, `pull_request.id`, or `issue.id`, plus `boardId`. Closing or merging moves the card to the first Done-like list and emits `card.moved`.

## Email-to-card
Configure an inbound-email service to POST to `/api/integrations/email`:

```json
{ "boardId": "…", "listId": "…", "subject": "Follow up with Ava", "body": "From the customer call…" }
```

## CLI
```bash
FLOWBOARD_URL=http://localhost:3000 node cli.js login Alice
FLOWBOARD_URL=http://localhost:3000 FLOWBOARD_TOKEN=… node cli.js boards
FLOWBOARD_URL=http://localhost:3000 FLOWBOARD_TOKEN=… node cli.js add-card b_launch 0 "Write release notes"
```
