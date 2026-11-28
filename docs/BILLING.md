# Billing / subscriptions (integration notes)

Flowboard has no payment collection UI, but the server implements the billing integration points: `GET /api/plan`, seat gating on invite, and `POST /api/billing/webhook` with Stripe-style HMAC signature verification. Set `STRIPE_WEBHOOK_SECRET` to enable it.

## Recommended integration
1. Put the collaboration server behind your existing auth/billing gateway.
2. Store `subscriptionTier` and `seats` on each user record in `server-users.json` (or in your identity provider).
3. Gate owner-only endpoints (`/api/invite`, `/api/webhooks`, `/api/backup`, `/api/restore`, `/api/retention`) by tier.
4. Enforce seat limits in `/api/invite`.
5. Add a plan badge in the client by reading a public `/api/plan` endpoint and showing it in the settings dialog.

## Provider hooks
- Stripe: webhook → update user record → broadcast `state` so clients refresh.
- Chargebee/Paddle: same pattern with their webhook payloads.

No payment keys or customer data are stored in this repository.
