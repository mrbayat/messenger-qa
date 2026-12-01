# user-auth-service — REST API

Base path: `/api/auth/v1`  
Health: `GET /health` (outside the auth group)

Gateway trust headers (not verified here): `X-User-ID`, `X-User-Role`, `X-Device-ID`.

---

## 1. Conventions

### Response envelope

Most handlers return:

```json
{ "data": { } }
```

- Success with payload: `{ "data": <object> }`
- Success with empty body: `{ "data": {} }`
- Typical errors: `{ "data": {} }` with HTTP status only (no `error` object)

**Exception — refresh token:** failures include a machine-readable `error` object:

```json
{
  "data": {},
  "error": {
    "code": "REFRESH_…",
    "terminal": true,
    "message": "…"
  }
}
```

`terminal=true` means the client should treat the session as ended and log out; `terminal=false` means transient/retryable.

### Cookies (Web)

| Cookie | Flags |
|--------|-------|
| `accessToken` | HttpOnly, Secure, SameSite=Strict, Path=/ |
| `refreshToken` | HttpOnly, Secure, SameSite=Strict, Path=/ |

Set on QR complete and Web refresh; cleared on Web logout.

### Validation (common)

| Field | Rule |
|-------|------|
| `contact` | Iran mobile: `+989` + 9 digits (`^\+989\d{9}$`) |
| `otpCode` | 6 digits (`^[0-9]{6}$`) |
| `pinCode` | 6 digits (`^[0-9]{6}$`) |
| `email` (OTP optional) | `otp_email` — valid email on `gmail.com` or `*.ir` |
| `email` / `recoveryEmail` | required `auth_email` — valid email (max 254 chars) |
| `challengeToken` | required non-empty string |
| `deviceId` / `pairingToken` | UUIDv7 |
| `X-User-ID` | parseable UUID (middleware → **400** if missing/invalid) |
| `X-Device-ID` | UUIDv7 (middleware → **400** if missing/invalid) |
| `refreshToken` body | optional; if present, JWT shape (`a.b.c`), max 4096 chars |

Roles: `user.mobile`, `user.web`.

---

## 2. Route index

| Method | Path | Auth |
|--------|------|------|
| GET | `/health` | public |
| POST | `/api/auth/v1/otp/send` | public |
| POST | `/api/auth/v1/otp/verify` | public |
| POST | `/api/auth/v1/check-user` | `X-User-ID` |
| POST | `/api/auth/v1/devices/logout` | `X-User-ID` + `user.mobile` |
| POST | `/api/auth/v1/logout` | `X-User-ID` + `user.mobile` |
| POST | `/api/auth/v1/email/change` | `X-User-ID` + `user.mobile` |
| POST | `/api/auth/v1/two-step/enable` | `X-User-ID` + `user.mobile` |
| POST | `/api/auth/v1/two-step/disable` | `X-User-ID` + `user.mobile` |
| POST | `/api/auth/v1/two-step/verify` | public (challenge token) |
| POST | `/api/auth/v1/token/refresh` | refresh token (body or cookie) |
| POST | `/api/auth/v1/qr/anon-token` | public |
| POST | `/api/auth/v1/qr/request` | public |
| GET | `/api/auth/v1/qr/status` | public |
| POST | `/api/auth/v1/qr/complete` | public |
| POST | `/api/auth/v1/qr/approve` | `X-User-ID` + `user.mobile` |
| POST | `/api/auth/v1/web/logout` | `X-User-ID` + `X-Device-ID` |

---

## 3. Health

### `GET /health`

Checks Redis and Postgres (5s overall timeout, 2s Postgres check timeout). Always HTTP **200**; top-level `status` is `ok` or `degraded`.

```json
{
  "status": "ok",
  "uptime": 123,
  "startedAt": "2026-01-01T00:00:00Z",
  "timestamp": "2026-01-01T00:02:03Z",
  "environment": "debug",
  "service": "user-auth-service",
  "dependencies": {
    "redis": { "status": "ok", "latencyMs": 1 },
    "postgres": { "status": "ok", "latencyMs": 2 }
  }
}
```

Dependency status values: `ok`, `error`, `unavailable`.

---

## 4. OTP & user

### `POST /api/auth/v1/otp/send`

**Request**

```json
{
  "contact": "+989121234567",
  "email": "user@gmail.com"
}
```

`email` is optional (`otp_email`: `gmail.com` or `*.ir`).

**Success 200**

- New OTP: `{ "data": {} }`
- OTP already outstanding: `{ "data": { "remainSecond": 87 } }`

**Errors:** **400** validation; **409** other use-case failures.

**Side effects**

- Store OTP in Redis.
- Kafka `send-otp` / action `OTP` only if random OTP is enabled and contact does **not** start with `+9894011`. Publish failures are logged; HTTP still succeeds.

---

### `POST /api/auth/v1/otp/verify`

**Request**

```json
{
  "contact": "+989121234567",
  "otpCode": "123456"
}
```

**Success 200 — Authenticated (no 2FA or new user)**

```json
{
  "data": {
    "status": "authenticated",
    "accessToken": "…",
    "refreshToken": "…",
    "email": "…"
  }
}
```

`email` omitted when empty. Tokens are **Android** / **`user.mobile`**.

**Success 200 — Two-step required (existing user with 2FA enabled)**

```json
{
  "data": {
    "status": "two_step_required",
    "challengeToken": "…"
  }
}
```

No tokens are issued and existing sessions are **not** wiped yet; complete login via `POST /api/auth/v1/two-step/verify`.

**Errors:** **400** validation or verify/use-case failure.

**Side effects**

| Path | Behavior |
|------|----------|
| Existing user (2FA enabled) | Store single-use challenge in Redis (`two_step_challenge_ttl_seconds`); clear OTP async |
| Existing user (no 2FA) | signal-keys `DeleteUser` → wipe all local sessions → touch login → issue device + token pair; clear OTP async |
| New user | Insert user + outbox `user.created` (relay → `user-auth.events`) in one TX → issue device + token pair; clear OTP async |

---

### `POST /api/auth/v1/check-user`

**Auth:** `X-User-ID`

**Request:** `{ "contact": "+989121234567" }`

**Success 200:** `{ "data": { "exists": true } }`

**Errors:** **400** bad header/body or use-case failure.

---

### `POST /api/auth/v1/email/change`

**Auth:** `X-User-ID` + `X-User-Role=user.mobile`

**Request:** `{ "email": "user@example.com" }`

**Success 200:** `{ "data": { "email": "user@example.com" } }`

| Status | Meaning |
|--------|---------|
| 400 | Invalid header/body or invalid email format |
| 401 | Missing user / wrong role |
| 404 | User not found |
| 409 | Email already in use |
| 500 | Other failures |

---

### `POST /api/auth/v1/devices/logout`

Mobile forces logout of one **web** device.

**Auth:** `X-User-ID` + `X-User-Role=user.mobile`

**Request:** `{ "deviceId": "<UUIDv7>" }`

**Success 200:** `{ "data": {} }`

| Status | Meaning |
|--------|---------|
| 400 | Invalid header/body |
| 401 | Missing user / wrong role |
| 404 | Device not accessible (`LogoutWebDevice` not found) |
| 500 | Other failures |

**Side effects:** signal-keys `LogoutWebDevice` → local delete refresh + revoke family for that device → fail-open `user_logout_logs` (`logout_by=mobile`, `device_type=web`).

**No Kafka / outbox.**

---

### `POST /api/auth/v1/logout`

Mobile full logout (revokes all sessions and devices for the user).

**Auth:** `X-User-ID` + `X-User-Role=user.mobile`

**Request:** empty body

**Success 200:** `{ "data": {} }`

| Status | Meaning |
|--------|---------|
| 400 | Invalid `X-User-ID` header (middleware) |
| 401 | Missing user / wrong role |
| 404 | User not found |
| 500 | Other failures |

**Side effects:** signal-keys `DeleteUser` (NotFound tolerated) → `CleanupAllSessions` (delete all refresh tokens + revoke all families) → update `users.last_logout`.

**No Kafka / outbox.**

---

## 5. Two-step verification (2FA)

### `POST /api/auth/v1/two-step/enable`

Enables two-step verification (or updates the PIN and recovery email if already enabled).

**Auth:** `X-User-ID` + `X-User-Role=user.mobile`

**Request**

```json
{
  "recoveryEmail": "user@example.com",
  "pinCode": "482913"
}
```

**Success 200**

```json
{
  "data": {
    "twoStepEnabled": true,
    "recoveryEmail": "user@example.com"
  }
}
```

`recoveryEmail` is normalized (trimmed, lowercased). PIN is never returned.

| Status | Meaning |
|--------|---------|
| 400 | Invalid header/body, invalid PIN format, or invalid email format |
| 401 | Missing user / wrong role |
| 404 | User not found |
| 500 | Other failures |

---

### `POST /api/auth/v1/two-step/disable`

Disables two-step verification after verifying the current PIN.

**Auth:** `X-User-ID` + `X-User-Role=user.mobile`

**Request**

```json
{
  "pinCode": "482913"
}
```

**Success 200**

```json
{
  "data": {
    "twoStepEnabled": false
  }
}
```

| Status | Meaning |
|--------|---------|
| 400 | Invalid header/body, invalid PIN format, or two-step is not enabled |
| 401 | Missing user / wrong role |
| 404 | Invalid PIN (`ErrInvalidPin`) |
| 500 | Other failures |

**Side effects:** sets `two_step_enabled = FALSE`, clears `pin_hash` and `pin_updated_at`.

---

### `POST /api/auth/v1/two-step/verify`

Completes a mobile login after `POST /api/auth/v1/otp/verify` returned `status: "two_step_required"`.

**Auth:** public (authenticated via `challengeToken`)

**Request**

```json
{
  "challengeToken": "…",
  "pinCode": "482913"
}
```

**Success 200**

```json
{
  "data": {
    "accessToken": "…",
    "refreshToken": "…",
    "email": "…"
  }
}
```

`email` omitted when empty. Tokens are **Android** / **`user.mobile`**.

| Status | Meaning |
|--------|---------|
| 400 | Validation error, invalid PIN format, or two-step is not enabled |
| 401 | Invalid, expired, or already-consumed `challengeToken` |
| 404 | Invalid PIN (`ErrInvalidPin`) or user not found |
| 500 | Other failures |

**Side effects:** wrong PIN preserves the challenge; valid PIN atomically consumes the challenge (single-use) → signal-keys `DeleteUser` → `CleanupAllSessions` → touch login → issue new token pair.

---

## 6. Refresh

### `POST /api/auth/v1/token/refresh`

Identity comes from the refresh token (not gateway headers).

| Client | Token source | Success body |
|--------|--------------|--------------|
| Mobile | JSON `{ "refreshToken": "…" }` | `{ "data": { "accessToken", "refreshToken" } }` |
| Web | Cookie `refreshToken` (body empty / non-JWT) | `{ "data": {} }` + set both cookies |

**Errors**

| Status | Code | Terminal | Meaning |
|--------|------|----------|---------|
| 401 | `REFRESH_TOKEN_MISSING` | `true` | No valid refresh token in body or cookie |
| 401 | `REFRESH_TOKEN_INVALID` | `true` | Invalid JWT / signature / claims |
| 401 | `REFRESH_TOKEN_CLIENT_MISMATCH` | `true` | Token platform disagrees with channel or enforced device binding |
| 401 | `REFRESH_TOKEN_NOT_FOUND` | `true` | Unknown refresh token hash |
| 401 | `REFRESH_TOKEN_EXPIRED` | `true` | Token or family max age expired |
| 401 | `REFRESH_TOKEN_STALE` | `false` | Superseded token outside grace window (retryable) |
| 401 | `REFRESH_TOKEN_FAMILY_REVOKED` | `true` | Token family was revoked |
| 401 | `REFRESH_TOKEN_REUSE_DETECTED` | `true` | Reuse detected behind chain head; family retired |
| 500 | `REFRESH_TEMPORARILY_UNAVAILABLE` | `false` | Infrastructure/transient fault; sets jittered `Retry-After` header |

---

## 7. Secure QR (Web login)

### `POST /api/auth/v1/qr/anon-token`

**Success 200:** `{ "data": { "tokenPair": "<anon JWT>" } }`  
**Errors:** **500**

---

### `POST /api/auth/v1/qr/request`

**Success 200:** `{ "data": { "pairingToken": "<UUIDv7>" } }`  
**Errors:** **500**

Creates Redis pairing state `pending`.

---

### `GET /api/auth/v1/qr/status?pairingToken=<UUIDv7>`

**Success 200:** `{ "data": { "status": "pending|approved|expired" } }`  
**Errors:** **400** validation; **500** other.

---

### `POST /api/auth/v1/qr/approve`

**Auth:** `X-User-ID` + `X-User-Role=user.mobile`

**Request:** `{ "pairingToken": "<UUIDv7>" }`

**Success 200:** `{ "data": {} }`

Marks pairing `approved` for the mobile user; enforces `qr_max_secondary_devices` via signal-keys `CountUserDevices`.

**Errors:** **400** validation / business; **401** wrong/missing role.

---

### `POST /api/auth/v1/qr/complete`

**Request:** `{ "pairingToken": "<UUIDv7>" }`

Requires status `approved`. Issues **Web** / **`user.web`** session; sets cookies; grants device bootstrap TTL; deletes pairing async.

**Success 200**

```json
{
  "data": {
    "id": "<userId>",
    "phoneNumber": "+989…",
    "deviceId": "<UUIDv7>"
  }
}
```

Tokens are **not** in JSON; they are in cookies.

**Errors:** **400** validation / not approved / other complete failures.

---

### `POST /api/auth/v1/web/logout`

**Auth:** `X-User-ID` + `X-Device-ID` (no role check)

**Success 200:** `{ "data": {} }` + cleared cookies

| Status | Meaning |
|--------|---------|
| 400 | Bad headers (middleware) or other logout errors |
| 401 | Empty user/device in handler |
| 404 | Device not accessible |

**Side effects:** signal-keys `LogoutWebDevice` → local clear for that device → fail-open logout log (`logout_by=self`, `device_type=web`).

**No Kafka / outbox.**

---

## 8. Kafka side effects (API-facing)

| Endpoint / path | Kafka |
|-----------------|-------|
| `POST /otp/send` | `send-otp` (`OTP`) when publish rules allow |
| `POST /otp/verify` (existing user) | None (local session wipe or 2FA challenge only) |
| `POST /otp/verify` (new user) | Outbox → `user-auth.events` action `user.created` |
| `POST /two-step/*` | None |
| `POST /logout`, `/devices/logout`, `/web/logout` | None |
| `POST /qr/*` | None |

Details: [`ARCHITECTURE.md`](./ARCHITECTURE.md) § Kafka & outbox.

---

## 9. Status cheat sheet

Handlers often map domain failures coarsely (many OTP/QR failures → **400**). Prefer the per-endpoint tables above for authoritative mapping.

| Code | Typical meaning |
|------|-----------------|
| 200 | Success (health always 200) |
| 400 | Validation or mapped business failure (e.g. OTP/QR failure, two-step not enabled) |
| 401 | Missing/wrong auth headers, invalid/expired 2FA challenge, or refresh rejected |
| 404 | User/device not found, device not accessible, or invalid 2FA PIN |
| 409 | Conflict (OTP send / email in use) |
| 500 | Unexpected / temporary (refresh sets jittered `Retry-After`) |
