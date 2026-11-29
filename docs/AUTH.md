# Accounts & notifications

Flowboard's optional server supports three sign-in methods. All endpoints require the server to be running.

## Email + password
- `POST /api/auth/register` `{name, email, password, whatsapp?}` → creates an unverified account and sends a verification code.
- `POST /api/auth/verify-email` `{email, code}` → verifies and returns a session token.
- `POST /api/auth/login-email` `{email, password, code?}` → returns a token. When 2FA is enabled, `code` must be a current authenticator code or a recovery code.

Passwords are hashed with bcrypt. If `SMTP_HOST` is not configured, the API returns a `devCode` so you can complete verification locally.

## Passwordless magic links
- `POST /api/auth/magic-link` `{email}` → emails a one-time link.
- `GET /api/auth/magic-link/:token` → verifies the link and returns a token.
- Links expire after 15 minutes. With no SMTP configured, the API returns `devLink`.

## Phone / SMS OTP
- `POST /api/auth/phone/request` `{phone}` → sends a six-digit code by SMS.
- `POST /api/auth/phone/verify` `{phone, code, name?}` → verifies and returns a token.
- Codes expire after 10 minutes; without Twilio credentials, `devCode` is returned.

## Two-factor authentication (TOTP)
- `POST /api/2fa/setup` → returns a Base32 secret and an `otpauth://` URI.
- `POST /api/2fa/enable` `{code}` → verifies the first code, enables 2FA and returns recovery codes.
- `POST /api/2fa/disable` `{code}` → turns it off.
- Login endpoints accept `code` (`twoFactorCode` for phone OTP, `?code=` for magic links). Codes use SHA-1 TOTP with a ±1 step window; recovery codes are single-use.

Enable it from **Settings → Security & calendar** while connected to the server.

## WhatsApp notifications
- Save a number with `POST /api/me/contact` `{whatsapp}` from Settings, or supply it at registration.
- Test with `POST /api/notify/whatsapp` `{body}`.
- Due-date reminders, mentions, approvals, and other board activity automatically send a WhatsApp message to the involved user when a number is on file.

Required environment variables:
```
SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM
TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM        # SMS
TWILIO_WHATSAPP_FROM                                      # WhatsApp (e.g. whatsapp:+14155238886)
```
Twilio WhatsApp sandbox numbers work for development; production requires Meta approval.

Without these credentials the endpoints still respond with dev codes/links, so the full flow can be tested locally.
