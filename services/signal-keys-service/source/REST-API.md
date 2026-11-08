# Signal Keys Service — REST API Reference

> **Service:** `signal-keys-service` · **Version:** `2.0.0` · **API base path:** `/api/signal/v1`
> **Companion document:** [`ARCHITECTURE.md`](./ARCHITECTURE.md) — read that one for *why* the service
> exists and how it is built internally. This document is the **contract**: every endpoint, every
> field, every rule, every failure, and every observable side effect.
>
> Everything here was verified against the source tree (`internal/presentation/http/**`,
> `internal/application/**`, `internal/domain/**`), the SQL migrations, and the composition root.
> Where the implemented behaviour is surprising, it is documented **as implemented** and flagged with
> a ⚠️ marker rather than described as it "should" be.

---

## Table of Contents

**Part I — Ground rules**

1. [How to read this document](#1-how-to-read-this-document)
2. [Transport conventions](#2-transport-conventions)
3. [Authentication & authorization model](#3-authentication--authorization-model)
4. [The request pipeline](#4-the-request-pipeline)
5. [Type system & constraint legend](#5-type-system--constraint-legend)

**Part II — Endpoint reference**

6. [Endpoint index](#6-endpoint-index)
7. [`GET /health`](#7-get-health)
8. [`POST /api/signal/v1/keys` — register device](#8-post-apisignalv1keys--register-device)
9. [`GET /api/signal/v1/keys/count` — remaining one-time pre-keys](#9-get-apisignalv1keyscount--remaining-one-time-pre-keys)
10. [`GET /api/signal/v1/keys/:userId/:deviceId` — peer key material](#10-get-apisignalv1keysuseriddeviceid--peer-key-material)
11. [`POST /api/signal/v1/keys/prekeys` — replenish one-time pre-keys](#11-post-apisignalv1keysprekeys--replenish-one-time-pre-keys)
12. [`GET /api/signal/v1/keys/bundle/:userId` — consume a key bundle](#12-get-apisignalv1keysbundleuserid--consume-a-key-bundle)
13. [`PUT /api/signal/v1/keys/signed-prekey` — rotate signed pre-key](#13-put-apisignalv1keyssigned-prekey--rotate-signed-pre-key)
14. [`PUT /api/signal/v1/devices/display-name` — update device display name](#14-put-apisignalv1devicesdisplay-name--update-device-display-name)

**Part III — Cross-cutting contracts**

15. [Master field constraint reference](#15-master-field-constraint-reference)
16. [Error catalogue & status mapping](#16-error-catalogue--status-mapping)
17. [Idempotency & retry matrix](#17-idempotency--retry-matrix)
18. [Side-effect matrix](#18-side-effect-matrix)
19. [State prerequisites & resource lifecycle](#19-state-prerequisites--resource-lifecycle)

**Part IV — Integration guidance**

20. [End-to-end client flows](#20-end-to-end-client-flows)
21. [Consistency, concurrency & races](#21-consistency-concurrency--races)
22. [Pitfalls & non-obvious behaviour](#22-pitfalls--non-obvious-behaviour)
23. [curl cookbook](#23-curl-cookbook)

---
---

# Part I — Ground rules

## 1. How to read this document

Each endpoint section follows the same fixed layout, so you can jump straight to what you need:

| Sub-section | Answers |
|---|---|
| **Contract card** | Method, path, auth, idempotency, side effects at a glance |
| **What it does** | Business purpose in two sentences |
| **State prerequisites** | What must already exist in the system before the call can succeed |
| **Flow** | Mermaid sequence of what happens inside the service |
| **Request** | Headers, path params, query params, body — one row per field with *every* constraint |
| **Request example** | A copy-pasteable request with valid sample data |
| **Success response** | Status, shape, and a real example |
| **Error responses** | Status, trigger, and the internal error sentinel that produced it |
| **Idempotency** | Exactly what happens when the same request is sent twice |
| **Side effects** | Database, Redis, and Kafka consequences, including the ones that outlive a failed response |
| **Notes** | Anything surprising |

Sample base64 values in this document are real, correctly sized values — 33-byte public keys
(44 base64 characters, `0x05` type prefix) and 64-byte signatures (88 base64 characters). You can use
them verbatim in a test environment.

---

## 2. Transport conventions

### 2.1 Base URL and ports

| Item | Value | Source |
|---|---|---|
| HTTP listen address | `:{server.internal_port}` — `8091` (develop), `80` (qa), `7091` (local) in the shipped YAML | `config/config.{APP_ENV}.yaml` |
| Business API prefix | `/api/signal/v1` | `router.New` |
| Health endpoint | `/health` (**not** under the API prefix) | `router.New` |
| gRPC (separate surface, not covered here — see [§15 of `ARCHITECTURE.md`](./ARCHITECTURE.md#15-grpc-api)) | `:{grpc.port}` — `8090` in every shipped YAML | `config/config.{APP_ENV}.yaml` |

There is **no API versioning negotiation**: the version lives in the path and nowhere else. There is
no `Accept-Version` header, no content negotiation, and no deprecation header.

### 2.2 Content types

| Direction | Value |
|---|---|
| Request body (all `POST`/`PUT`) | `application/json` — the decoder is `encoding/json`, so the header is not strictly enforced, but always send it |
| Success response with a body | `application/json; charset=utf-8` |
| Success response without a body | no `Content-Type`, `Content-Length: 0` |
| Any error response | **no body at all**, no `Content-Type` |

### 2.3 Response body shapes

The service is **not** uniform in how it wraps success payloads. There are three distinct shapes and
you must code against each individually:

**Shape A — enveloped** (used by the two read endpoints that return key material, and by rotation):

```jsonc
{
  "data": { /* endpoint-specific, or null */ },
  "responseCode": 200,
  "message": "Success"
}
```

**Shape B — bare object** (used by `GET /keys/count` and `PUT /devices/display-name`):

```jsonc
{ "count": 42 }
// or
{ "deviceId": "…", "displayName": "…" }
```

**Shape C — empty** (used by `POST /keys`, `POST /keys/prekeys`, `GET /health`, and **every error**):
zero bytes. Not `{}`, not `null` — an empty body. It is produced by `AbortWithStatus`, so the HTTP
status code is the entire contract.

⚠️ **Error responses never carry a reason.** There is no error code, no message, no field-level
detail. A `400` tells you the request was invalid but not *which* field failed. The reason exists
only in the service logs, correlated by `X-Request-Id`. Client-side validation must therefore mirror
[§15](#15-master-field-constraint-reference) rather than rely on server feedback.

### 2.4 Request size limits

| Limit | Value | Violation |
|---|---|---|
| JSON body | `64 KiB` (`65536` bytes, `binding.MaxBodyBytes`) | `413 Request Entity Too Large` |
| Largest legitimate payload | ~12 KiB (`POST /keys` with 150 one-time pre-keys) | — |

The cap is enforced by a wrapping reader *while* decoding, so an oversized body is rejected before it
is fully buffered. A body sitting exactly on 65536 bytes is accepted; 65537 is rejected.

### 2.5 Correlation and tracing

| Header | Direction | Behaviour |
|---|---|---|
| `X-Request-Id` | request (optional) | Used as the correlation id if present |
| `X-Request-Id` | response (always) | Echoed back; auto-generated when the client did not send one |

The correlation id is attached to every log line produced while handling the request and is the only
way to find out *why* a bodiless `400` or `500` happened. Always log it client-side.

OpenTelemetry spans are named after the matched route template (for example
`GET /api/signal/v1/keys/:userId/:deviceId`), never the concrete path, so high-cardinality user ids
do not leak into span names.

### 2.6 Strict JSON decoding

Every request body goes through `binding.StrictDecode`, which rejects far more than a typical JSON
API. In order:

| # | Check | Failure | Status |
|---|---|---|---|
| 1 | Body ≤ 64 KiB | `ErrBodyTooLarge` | `413` |
| 2 | Syntactically valid JSON | `ErrInvalidJSON` | `400` |
| 3 | **No unknown fields** — any property not in the schema is fatal | `ErrUnknownField` | `400` |
| 4 | Correct JSON types per field (`"7"` is not `7`) | `ErrInvalidFieldType` | `400` |
| 5 | **No trailing data** after the JSON value | `ErrTrailingData` | `400` |
| 6 | Struct-tag `required` validation | `ErrInvalidFieldType` | `400` |
| 7 | Endpoint-specific business validation (`dto.Validate*`) | domain sentinel | `400` |

Consequences worth internalising:

- **Forward compatibility is one-directional.** You may not send a field the server does not know
  about; adding a field to the client before the server supports it breaks every request with `400`.
- **Steps 6 and 7 both produce `400`,** so which one fires is not observable from the outside. Step 6
  treats a JSON zero/empty-string/absent value as "missing"; step 7 applies the ranges and formats.
- Step 6 descends into the nested `signedPreKey` object but **not** into array elements, so
  `oneTimePreKeys[].id` and `oneTimePreKeys[].publicKey` are enforced by step 7 instead. The
  observable result is identical.

### 2.7 Unmatched routes and methods

| Situation | Result |
|---|---|
| Path does not match any route | `404`, empty body, **group middleware never runs** (so a missing auth header yields `404`, not `401`) |
| Path matches but method does not (e.g. `DELETE /api/signal/v1/keys`) | `404` — Gin's `HandleMethodNotAllowed` is off, so **`405` is never returned** |
| Handler panics | `500`, empty body; the panic and stack are logged and the process survives |

---

## 3. Authentication & authorization model

### 3.1 There are no tokens

This service performs **no authentication**. It sits behind an API gateway and trusts four headers
that the gateway is responsible for setting after it has authenticated the caller. There is no JWT
verification, no session lookup, and no signature check. `X-User-Role` is required on every business
route, validated as an enum on `POST /keys`, and used as an authorization gate on
`PUT /devices/display-name` (`user.mobile` only). Aside from that one role check and the self-fetch
guard on `GET /keys/:userId/:deviceId`, every authenticated caller has the same privileges. A fifth,
optional header, `X-Client-IP`, is trusted the same way: it is never compared with the connection's
peer address.

⚠️ **Security consequence:** anyone who can reach this service directly can impersonate any user by
setting `X-User-ID` freely. The service must never be exposed outside the trusted network. See
[§23 of `ARCHITECTURE.md`](./ARCHITECTURE.md#23-security-model).

### 3.2 The identity headers

| Header | Required on | Type | Constraints | Missing/blank → | Invalid → |
|---|---|---|---|---|---|
| `X-User-ID` | every `/api/signal/v1/*` route | string | trimmed; `1 … 128` bytes; no Unicode control characters | `401` | `400` |
| `X-User-Role` | every `/api/signal/v1/*` route | enum string | presence only, except on `POST /keys` where it must be `user.mobile` \| `user.web`; on `PUT /devices/display-name` the value must be `user.mobile` or the handler returns `403` | `401` | `400` (only on `POST /keys`) · `403` (wrong role on §14) |
| `X-Device-ID` | every `/api/signal/v1/*` route | string | trimmed; `1 … 128` bytes; no Unicode control characters | `401` | `400` |
| `X-Platform-Id` | every `/api/signal/v1/*` route | enum string | presence only, except on `POST /keys` where it must be one of `IOS` \| `Android` \| `Web` \| `Desktop` | `401` | `400` (only on `POST /keys`) |
| `X-Client-IP` | never (optional); read only by `POST /keys` | string | trimmed; **not validated** — intended to be the end client's IP address | ignored (no location stored) | never rejected; a blank value stores no location; a non-blank value is stored as `location.ipAddress` even when GeoIP fails |
| `X-Request-Id` | never (optional) | string | free-form | generated | — |

The "Invalid → `400`" column for `X-User-ID` / `X-Device-ID` applies only to the **self** endpoints
(`POST /keys`, `GET /keys/count`, `POST /keys/prekeys`, `PUT /keys/signed-prekey`,
`PUT /devices/display-name`), which pass those values into the domain. On §14 the domain validates
body `deviceId` (not the `X-Device-ID` header). The two peer endpoints never validate the header
values beyond presence: `GET /keys/:userId/:deviceId` only compares `X-User-ID` with the path, and
`GET /keys/bundle/:userId` ignores both values.

Header names are matched case-insensitively (Go canonicalises them), so `x-user-id` works.

Values are **trimmed** before use: `"  alice  "` and `"alice"` are the same user, and a header
containing only whitespace counts as missing (`401`).

⚠️ `X-Platform-Id` is required on **all** business endpoints even though only `POST /keys` reads its
value. `X-User-Role` is required everywhere; only `POST /keys` validates the enum into a `400`, and
only §14 uses the role for authorization (`403`). A client that omits either on `GET /keys/count`
receives `401`, which is easy to misread as an auth-token problem.

### 3.3 Authorization rules

| Endpoint | Rule |
|---|---|
| `GET /keys/:userId/:deviceId` | The path `userId` **must differ** from `X-User-ID`, compared after trimming both. Fetching your own key material returns `403`. |
| `PUT /devices/display-name` | `X-User-Role` must be `user.mobile`. `user.web` (and any other value that passed the presence check) returns `403`. |
| Every other endpoint | No authorization check beyond the identity headers |

⚠️ `GET /keys/bundle/:userId` has **no equivalent guard**: any caller may fetch — and consume a
one-time pre-key from — any user's bundle, including their own, with no relationship check. This is
an accepted gap, not an oversight in this document.

Endpoints split cleanly into two groups by whose data they touch:

| Scope | Endpoints | Target identity comes from |
|---|---|---|
| **Self** | `POST /keys`, `POST /keys/prekeys`, `PUT /keys/signed-prekey`, `GET /keys/count` | `X-User-ID` + `X-Device-ID` headers — the body/query cannot address another device |
| **Self (body device)** | `PUT /devices/display-name` | `X-User-ID` header + body `deviceId` (`X-Device-ID` is required but unused as the target) |
| **Peer** | `GET /keys/:userId/:deviceId`, `GET /keys/bundle/:userId` | Path/query parameters |

---

## 4. The request pipeline

Every request traverses the same stages. Knowing the order tells you which error wins when a request
is wrong in several ways at once.

```mermaid
flowchart TD
    REQ["Incoming request"] --> OTEL["OtelRoute<br/>span name = route template"]
    OTEL --> COR["Correlation<br/>read/generate X-Request-Id"]
    COR --> REC["Recovery<br/>panic → 500"]
    REC --> LOG["Logging<br/>runs after the handler"]
    LOG --> MATCH{"Route matched?"}
    MATCH -->|no| N404["404 · empty"]
    MATCH -->|/health| HEALTH["Health handler"]
    MATCH -->|/api/signal/v1/*| AUTH{"X-User-ID, X-User-Role,<br/>X-Device-ID, X-Platform-Id<br/>all present?"}
    AUTH -->|no| E401["401 · empty"]
    AUTH -->|yes| CIP["OptionalClientIP<br/>capture X-Client-IP if non-blank"]
    CIP --> PARAM{"Path/query params<br/>present and non-blank?"}
    PARAM -->|no| E400a["400 · empty"]
    PARAM -->|yes| BODY{"Body endpoint?"}
    BODY -->|yes| DEC["StrictDecode:<br/>size → JSON → unknown fields →<br/>types → trailing → required → business rules"]
    BODY -->|no| APP
    DEC -->|fail| E400b["400 / 413 · empty"]
    DEC -->|ok| APP["Application handler<br/>(command or query)"]
    APP --> DOM["Domain value objects<br/>re-validate every invariant"]
    DOM --> PERS["Postgres (tx or single statement)"]
    PERS --> SIDE["Post-commit effects:<br/>Redis write, async Kafka publish"]
    SIDE --> RESP["Response + status"]
```

**Precedence, from first to last:** transport size → JSON syntax → unknown fields → JSON types →
struct `required` → header presence *(actually evaluated before the body, at the group middleware)* →
path/query blank checks → business field rules → domain invariants → database constraints.

In practice the ordering you can rely on is:

1. `401` beats everything else on a business endpoint — the header middleware aborts before the
   handler runs.
2. On `PUT /devices/display-name`, a non-`user.mobile` role returns `403` **before** the body is
   decoded.
3. `413` beats every other body error.
4. Blank path/query parameters are checked before the body is read on the endpoints that have both
   (there are none today, but the ordering holds).
5. `409` and `500` can only be produced after all validation has passed.

---

## 5. Type system & constraint legend

### 5.1 Scalar types used on the wire

| Logical type | JSON type | Definition | Where used |
|---|---|---|---|
| `Base64PublicKey` | string | Base64 of exactly **33 bytes**: a 1-byte DJB type prefix (`0x05`) followed by a 32-byte X25519 point. 44 characters in standard base64. | `identityPublicKey`, every `publicKey` |
| `Base64Signature` | string | Base64 of exactly **64 bytes** — an XEdDSA/Ed25519 signature. 88 characters in standard base64. | `signedPreKey.signature` |
| `KeyId` | number (integer) | `1 … 2147483647` on the wire. Stored as PostgreSQL `INTEGER`. | `signedPreKey.id`, `oneTimePreKeys[].id`, rotation `id` |
| `RegistrationId` | number (integer) | `1 … 16383` on the wire. | `registrationId` |
| `Identifier` | string | `1 … 128` bytes after trimming, no Unicode control characters. | `X-User-ID`, `X-Device-ID`, `:userId`, `:deviceId`, `?deviceId` |
| `Enum` | string | Exact, **case-sensitive** match against a fixed list. | `os`, `X-Platform-Id` |
| `PatternString` | string | Must match an anchored, length-bounded regular expression. | `osVersion`, `screenResolution`, `appVersion` |

### 5.2 Base64 rules

**Inbound** — `binding.DecodeBase64` trims the value and then tries **four** alphabets in order,
accepting the first that decodes:

1. `StdEncoding` (`+/`, padded)
2. `RawStdEncoding` (`+/`, unpadded)
3. `URLEncoding` (`-_`, padded)
4. `RawURLEncoding` (`-_`, unpadded)

An empty or whitespace-only string yields `ErrEmptyKey`; a value that no alphabet can decode yields
`ErrInvalidBase64`. Both map to `400`.

**Outbound** — every binary value is re-encoded with **standard padded base64**, regardless of what
the client originally sent. Do not assume a byte-identical round trip of the *string*; the decoded
*bytes* are always identical.

**Length is checked after decoding**, so a 44-character string that decodes to 32 bytes is rejected
with `ErrInvalidPublicKeySize` (`400`), not accepted and truncated later.

### 5.3 Enumerations

| Enum | Allowed values (case-sensitive) | Used by |
|---|---|---|
| Platform | `IOS`, `Android`, `Web`, `Desktop` | `X-Platform-Id` on `POST /keys` |
| OS | `IOS`, `Android`, `Windows`, `MacOS`, `Linux`, `Web` | `os` in `POST /keys` |

Note the asymmetry: `Windows`, `MacOS` and `Linux` are valid operating systems but **not** valid
platforms; a desktop client sends `X-Platform-Id: Desktop` with `"os": "Windows"`.

### 5.4 Patterns

| Field | Regex | Matches | Rejects |
|---|---|---|---|
| `osVersion` | `^\d{1,5}(\.\d{1,5}){0,3}$` | `17`, `17.0`, `10.0.19045`, `6.1.0.2` | `17.0-beta`, `v17`, `17.` , 5+ segments |
| `screenResolution` | `^\d{3,5}x\d{3,5}$` | `1170x2532`, `800x600` | `1170X2532` (capital X), `1170*2532`, `80x60` |
| `appVersion` | `^\d{1,5}\.\d{1,5}\.\d{1,5}(-[a-zA-Z0-9]{1,16})?$` | `1.4.2`, `1.4.2-beta3` | `1.4`, `1.4.2-beta.3` (dot in suffix), `1.4.2-` |

Every pattern is anchored **and** length-bounded (`\d{1,5}`, never `\d+`), so a matching value can
never exceed the size of the `TEXT` column it is stored in. There is no separate maximum-length check
on these fields because the pattern already provides one.

### 5.5 Nullability

There are no nullable request fields. Every documented field is required, and JSON `null` is not
accepted anywhere:

- `null` for an object (`signedPreKey`) fails the `required` check → `400`.
- `null` for a string or number fails type validation or the zero-value check → `400`.
- Omitting a field is indistinguishable from sending its zero value (`0`, `""`), which is precisely
  why `0` is rejected for ids: it is the only way to make a forgotten field fail loudly.

On the **response** side, exactly two nullable positions exist:

- `data` is `null` in the rotation response (Shape A with no payload).
- `oneTimePreKeys` in a bundle is an **empty array**, never `null`, when the pool is exhausted.

---
---

# Part II — Endpoint reference

## 6. Endpoint index

| # | Method | Path | Purpose | Auth headers | Body | Success | Idempotent | Side effects |
|---|---|---|---|---|---|---|---|---|
| 7 | `GET` | `/health` | Liveness/readiness | none | — | `200` empty | yes | none |
| 8 | `POST` | `/api/signal/v1/keys` | Register a device and publish all its key material | all 4 | yes | `200` empty | **no** — first registration only, see §8 | DB · Redis · Kafka |
| 9 | `GET` | `/api/signal/v1/keys/count` | How many unused one-time pre-keys the caller's own device has left | all 4 | — | `200` Shape B | yes | none |
| 10 | `GET` | `/api/signal/v1/keys/:userId/:deviceId` | A peer's identity + active signed pre-key | all 4 | — | `200` Shape A | yes | none |
| 11 | `POST` | `/api/signal/v1/keys/prekeys` | Add one-time pre-keys to the caller's pool | all 4 | yes | `200` empty | **no** | DB |
| 12 | `GET` | `/api/signal/v1/keys/bundle/:userId` | Full bundle for session setup — **consumes** a one-time pre-key | all 4 | — | `200` Shape A | **no** | DB · Kafka |
| 13 | `PUT` | `/api/signal/v1/keys/signed-prekey` | Rotate the caller's signed pre-key | all 4 | yes | `200` Shape A | **no** | DB |
| 14 | `PUT` | `/api/signal/v1/devices/display-name` | Set or clear a device display name (`user.mobile` only) | all 4 + role gate | yes | `200` Shape B | yes | DB · Redis |

Status codes used anywhere in the API: `200`, `400`, `401`, `403`, `404`, `409`, `413`, `500`, `503`.
Never used: `201`, `202`, `204`, `405`, `422`, `429`.

⚠️ `POST` endpoints return `200`, never `201`, and never a `Location` header.

---

## 7. `GET /health`

### Contract card

| | |
|---|---|
| **Method / path** | `GET /health` |
| **Auth** | none — no headers required |
| **Request body** | none |
| **Success** | `200`, empty body |
| **Idempotent** | yes, and safe |
| **Side effects** | none |
| **State prerequisites** | none |

### What it does

Reports whether the service can reach its database. It is the target of the `docker-compose.yml`
healthcheck (`curl -f http://localhost/health` every 30s).

### Flow

```mermaid
sequenceDiagram
    participant P as Probe
    participant H as Health handler
    participant DB as Postgres
    P->>H: GET /health
    H->>DB: Ping primary pool (shared 2s budget)
    H->>DB: Ping replica pool (same budget, only if primary succeeded)
    alt both succeed
        H-->>P: 200
    else either fails or times out
        H-->>P: 503
    end
```

Postgres has no enable flag; the pinger is always the database's `Ping`.

### Request

No headers, path parameters, query parameters, or body. Any headers sent are ignored (except
`X-Request-Id`, which is echoed).

```http
GET /health HTTP/1.1
Host: signal-keys-service
```

### Responses

| Status | Body | Meaning |
|---|---|---|
| `200` | empty | Both database pools answered within 2 seconds |
| `503` | empty | The primary **or** the replica pool failed to answer within 2 seconds |

### Notes

- The 2-second budget covers **both** pings combined (they run sequentially); it is derived from the
  request context, so a probe that sets a shorter client timeout wins.
- ⚠️ The compose healthcheck targets port `80`, which matches only `config.qa.yaml`; in develop
  (`8091`) it does not reach this endpoint. See G-20 in
  [`ARCHITECTURE.md`](./ARCHITECTURE.md#25-known-gaps--engineering-backlog).
- ⚠️ **The check is not complete.** Redis and Kafka are never probed. A service that has lost Redis
  still reports `200` while `POST /keys` fails with `500`. Do not treat `200` as "fully functional".
- ⚠️ A replica outage makes the whole instance report unhealthy even though writes still work.

---

## 8. `POST /api/signal/v1/keys` — register device

### Contract card

| | |
|---|---|
| **Method / path** | `POST /api/signal/v1/keys` |
| **Auth** | `X-User-ID`, `X-User-Role`, `X-Device-ID`, `X-Platform-Id` (role and platform values validated against their enums); optional `X-Client-IP` |
| **Request body** | required, JSON, ≤ 64 KiB |
| **Success** | `200`, **empty body** |
| **Idempotent** | **No** — succeeds only for a device that has no active signed pre-key; see the Idempotency sub-section below |
| **Side effects** | GeoIP lookup (read-only, local file) · Postgres transaction · Redis hash rebuild · Kafka publish |
| **State prerequisites** | the device must not already be registered |

### What it does

Registers a `(user, device)` pair and publishes its complete initial key material: the long-term
identity key, one signed pre-key, and a batch of one-time pre-keys. It also records the device's
hardware/software metadata so the rest of the platform can enumerate a user's devices. When
`X-Client-IP` is sent, it is stored as `location.ipAddress`; when GeoIP succeeds, country and city
are stored alongside it. This endpoint does not set `display_name`.

It only **adds** rows. Existing signed pre-keys are not deactivated and existing one-time pre-keys
are not deleted, so the endpoint does not reset a device's key state.

### State prerequisites

The device must not currently have an active signed pre-key — in practice, it must never have been
registered, or it must have been removed first through the gRPC `LogoutWebDevice` (Web devices only)
or `DeleteUser` calls. Calling `POST /keys` again on a registered device fails; see Idempotency.

### Flow

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant M as Middleware
    participant H as StoreKeys handler
    participant A as StoreKeysHandler (app)
    participant G as GeoIP reader
    participant PG as Postgres (single tx, primary)
    participant R as Redis
    participant K as Kafka

    C->>M: POST /keys + 4 identity headers (+ optional X-Client-IP) + body
    M->>M: headers present? else 401; capture X-Client-IP if non-blank
    M->>H: userID, userRole, deviceID, platformID, clientIP
    H->>H: StrictDecode + ValidatePostSignalKeys → else 400/413
    H->>H: role and platform in enum? else 400
    H->>H: base64-decode identity key, SPK key, SPK signature, every OPK
    H->>A: StoreKeysCommand (incl. ClientIP)
    opt clientIP set and GeoIP enabled
        A->>G: Lookup(clientIP)
        G-->>A: country, city — empty on any error, never fails the request
    end
    A->>A: build domain value objects (re-validates every invariant)
    A->>PG: BEGIN
    PG->>PG: 1 · UPSERT signal_identity
    PG->>PG: 2 · UPSERT user_device (incl. location)
    PG->>PG: 3 · INSERT new signed pre-key (is_active=TRUE)
    PG->>PG: 4 · COPY new one-time pre-keys
    PG->>PG: 5 · SELECT every user_device row for the user
    PG->>A: COMMIT
    A->>R: DEL + HSET user:{userId}:devices (all devices) + EXPIRE redis.user_devices_ttl
    R-->>A: ok / error
    A-)K: async publish user.devices.changed (fire-and-forget, 10s budget)
    A-->>H: nil
    H-->>C: 200 (empty)
```

Steps 1–5 are one transaction: either the whole registration lands or none of it does. Step 3 fails
with a unique-index or primary-key violation if the device already has an active signed pre-key,
which rolls the whole transaction back. The Redis write and the Kafka publish happen **after** the
commit and are therefore not covered by it.

### Request

#### Headers

| Header | Required | Type | Constraints | On violation |
|---|---|---|---|---|
| `X-User-ID` | yes | `Identifier` | trimmed, `1 … 128` bytes, no control chars | `401` absent · `400` invalid |
| `X-User-Role` | yes | `Enum` | `user.mobile` \| `user.web` | `401` absent · `400` not in enum |
| `X-Device-ID` | yes | `Identifier` | trimmed, `1 … 128` bytes, no control chars | `401` absent · `400` invalid |
| `X-Platform-Id` | yes | `Enum` | `IOS` \| `Android` \| `Web` \| `Desktop` | `401` absent · `400` not in enum |
| `X-Client-IP` | no | string | trimmed; not validated; the end client's IP address, stored as `location.ipAddress` and resolved for country/city | never rejected — absent/blank means no location; GeoIP failure still keeps `ipAddress` |
| `Content-Type` | recommended | — | `application/json` | not enforced |
| `X-Request-Id` | no | string | free-form | — |

#### Body

| Field | Type | Required | Nullable | Min | Max | Pattern / enum | Notes |
|---|---|---|---|---|---|---|---|
| `registrationId` | integer | yes | no | `1` | `16383` | — | `0` is rejected on the wire even though storage allows it, so a forgotten field cannot pass |
| `identityPublicKey` | `Base64PublicKey` | yes | no | 33 bytes | 33 bytes | base64 (4 alphabets) | Long-term identity key; exact size enforced after decoding |
| `signedPreKey` | object | yes | no | — | — | — | `null` or absent → `400` |
| `signedPreKey.id` | `KeyId` | yes | no | `1` | `2147483647` | — | Must not collide with any signed pre-key row still stored for the device |
| `signedPreKey.publicKey` | `Base64PublicKey` | yes | no | 33 bytes | 33 bytes | base64 | — |
| `signedPreKey.signature` | `Base64Signature` | yes | no | 64 bytes | 64 bytes | base64 | ⚠️ Size is checked; the signature is **never cryptographically verified** |
| `oneTimePreKeys` | array of object | yes | no | `1` item | `150` items | — | Empty array → `400` (`ErrTooFewOPKs`); absent → `400` |
| `oneTimePreKeys[].id` | `KeyId` | yes | no | `1` | `2147483647` | — | Must be unique **within the request**; duplicates → `400` |
| `oneTimePreKeys[].publicKey` | `Base64PublicKey` | yes | no | 33 bytes | 33 bytes | base64 | — |
| `os` | `Enum` | yes | no | — | — | `IOS` \| `Android` \| `Windows` \| `MacOS` \| `Linux` \| `Web` | Case-sensitive |
| `osVersion` | `PatternString` | yes | no | 1 char | 23 chars (by pattern) | `^\d{1,5}(\.\d{1,5}){0,3}$` | 1–4 numeric segments |
| `screenResolution` | `PatternString` | yes | no | 7 chars | 11 chars (by pattern) | `^\d{3,5}x\d{3,5}$` | Lowercase `x` separator |
| `appVersion` | `PatternString` | yes | no | 5 chars | 34 chars (by pattern) | `^\d{1,5}\.\d{1,5}\.\d{1,5}(-[a-zA-Z0-9]{1,16})?$` | Optional alphanumeric pre-release suffix |

No other fields are permitted — an unknown property fails the request with `400`.

### Request example

```http
POST /api/signal/v1/keys HTTP/1.1
Host: signal-keys-service
Content-Type: application/json
X-User-ID: 01H8XK2P9Q3R4S5T6U7V8W9XYZ
X-User-Role: user.mobile
X-Device-ID: iphone-15-pro-a1b2c3
X-Platform-Id: IOS
X-Client-IP: 203.0.113.42
X-Request-Id: 7f3d1c2e-9a44-4f19-9c1a-0b6f2e5d8a11
```

```json
{
  "registrationId": 12345,
  "identityPublicKey": "BWifamJzhMfcstzBSH5UAiPne9+dzQ2L6KMm7aZbDOmk",
  "signedPreKey": {
    "id": 7,
    "publicKey": "BYggaWrFri0wiT7hJbVJkcId2+7XK259mRuhi32wG92H",
    "signature": "vqL+iwEPZkMTEPj723ZUSw5N+D1QQrw8n7fHjYhVjL9EomgAnSzFjqPSqjaFNPdHP3eqDcsYjPyLo23OwP79ug=="
  },
  "oneTimePreKeys": [
    { "id": 1, "publicKey": "BeNqmCJFFPoBmQoP7g0zqEyFX5MulOJe51pZvNNtH6vc" },
    { "id": 2, "publicKey": "BTES641UL4unY7XXKvEXcx8WRtcDgfDmQo43ESscFdcG" },
    { "id": 3, "publicKey": "Bf4coM2OzgD3GIazgzt+x0CNJAgFUVG2oU+aqV8nQpCU" }
  ],
  "os": "IOS",
  "osVersion": "17.0",
  "screenResolution": "1170x2532",
  "appVersion": "1.4.2"
}
```

### Success response

```http
HTTP/1.1 200 OK
X-Request-Id: 7f3d1c2e-9a44-4f19-9c1a-0b6f2e5d8a11
Content-Length: 0
```

There is no body and no created-resource identifier. The device is addressed by the headers you
already hold.

### Error responses

| Status | Trigger | Internal sentinel |
|---|---|---|
| `400` | Malformed JSON | `ErrInvalidJSON` |
| `400` | Unknown property in the body | `ErrUnknownField` |
| `400` | Content after the JSON object | `ErrTrailingData` |
| `400` | Wrong JSON type, or a required field absent/zero | `ErrInvalidFieldType` |
| `400` | `registrationId` outside `1 … 16383` | `ErrInvalidRegistrationID` |
| `400` | Any key/signature string blank | `ErrEmptyKey` / `ErrEmptySignature` |
| `400` | Any key/signature not decodable as base64 | `ErrInvalidBase64` |
| `400` | Public key does not decode to exactly 33 bytes | `ErrInvalidPublicKeySize` |
| `400` | Signature does not decode to exactly 64 bytes | `ErrInvalidSignatureSize` |
| `400` | Any key id `< 1` | `ErrInvalidKeyID` |
| `400` | Any key id `> 2147483647` | `ErrKeyIDOutOfRange` |
| `400` | `oneTimePreKeys` empty | `ErrTooFewOPKs` |
| `400` | `oneTimePreKeys` has more than 150 items | `ErrTooManyOPKs` |
| `400` | Two one-time pre-keys share an `id` | `ErrDuplicateOPKID` |
| `400` | `X-User-Role` not `user.mobile` or `user.web` | `ErrInvalidUserRole` |
| `400` | `X-Platform-Id` not in the platform enum | `ErrInvalidPlatform` |
| `400` | `os` not in the OS enum | `ErrInvalidOS` |
| `400` | `osVersion` fails its pattern | `ErrInvalidOSVersion` |
| `400` | `screenResolution` fails its pattern | `ErrInvalidScreenResolution` |
| `400` | `appVersion` fails its pattern | `ErrInvalidAppVersion` |
| `400` | `X-User-ID`/`X-Device-ID` too long or contains control characters | `ErrUserIDTooLong` / `ErrInvalidUserID` / `ErrDeviceIDTooLong` / `ErrInvalidDeviceID` |
| `401` | Any of the four identity headers absent or whitespace-only | — (middleware) |
| `409` | The device already has an active signed pre-key (re-registration with a **new** `signedPreKey.id`), or a concurrent registration won the race for the "one active signed pre-key per device" unique index | `ErrActiveSignedPreKeyConflict` |
| `413` | Body larger than 64 KiB | `ErrBodyTooLarge` |
| `500` | Database failure, a `signedPreKey.id` that already exists for the device (primary-key violation), or a Redis write failure *after* the transaction committed | unmapped |

### Idempotency

The endpoint is **create-only**. Once a device is registered it keeps an active signed pre-key, so
every later `POST /keys` for the same device fails:

| Repeat scenario | Result |
|---|---|
| Same payload, **same** `signedPreKey.id` as a previous successful call | ⚠️ `500` — collides with `PRIMARY KEY (user_id, device_id, key_id)` on `signal_signed_prekey` |
| Same payload but a **new** `signedPreKey.id` | `409` — collides with the partial unique index `idx_spk_active_unique`; nothing is written |
| Retry after a `5xx` where the transaction actually committed | Same as the two rows above — the device is already registered |
| After the device was removed via gRPC `LogoutWebDevice` or `DeleteUser` | `200` — the identity and every key row were cascade-deleted, so this is a fresh registration |

**There is no idempotency key and no request de-duplication.** To change a registered device's keys,
use `PUT /keys/signed-prekey` for the signed pre-key and `POST /keys/prekeys` for more one-time
pre-keys. A full key reset requires removing the device first.

### Side effects

| Target | Effect | Covered by the transaction? | On failure |
|---|---|---|---|
| `signal_identity` | Upsert of `registration_id` and `identity_public_key`, `updated_at = NOW()` | yes | rollback |
| `user_device` | Upsert of platform, OS, OS version, resolution, app version, and `location` (`{country, city, ipAddress}` JSON, or `NULL`; on conflict a `NULL` location or `NULL` `display_name` keeps the stored value via `COALESCE`). `display_name` is never supplied by this endpoint | yes | rollback |
| `signal_signed_prekey` | The new key inserted active; existing rows are left untouched | yes | rollback |
| `signal_one_time_prekey` | The new batch bulk-inserted via `COPY`; existing rows are left untouched | yes | rollback |
| Redis `user:{userId}:devices` | Hash rebuilt from every `user_device` row of the user, each value including `displayName` and `location` when present (`DEL`, `HSET`, then `EXPIRE` to `redis.user_devices_ttl`, `960h` in the shipped YAML) | **no** | `500`, but the database change stands |
| Kafka `user.devices.changed` | Published for **every** platform, asynchronously, keyed by `userId`, 10-second budget | **no** | logged only; the client still sees `200` |

⚠️ The `500` produced by a Redis failure is misleading: the registration **succeeded** in Postgres. A
client that retries gets `409` or `500` because the device is now registered.

### Notes

- Nothing in the body identifies the caller. `userId`, `deviceId` and `platform` all come from
  headers, so a body cannot register a device on someone else's behalf.
- `location` is never part of the request or the response. When `X-Client-IP` is non-blank it is
  always stored as `location.ipAddress`; country and city come from the GeoIP database when the
  lookup succeeds. A missing header stores no location. `geoip.enabled: false` or any lookup error
  (invalid, reserved or unknown address) still keeps `ipAddress` when the header was sent, leaves
  country/city empty, never changes the status code, and is not logged. An upsert with no location
  keeps the previously stored one (`COALESCE`).
- `display_name` is never accepted on this endpoint. An empty name on upsert keeps any label that
  was set earlier through `PUT /devices/display-name`.
- The signature is stored verbatim and never verified. A client that uploads a signature that does
  not match its identity key will be accepted here and will fail later on the *peer's* device during
  X3DH.

---

## 9. `GET /api/signal/v1/keys/count` — remaining one-time pre-keys

### Contract card

| | |
|---|---|
| **Method / path** | `GET /api/signal/v1/keys/count` |
| **Auth** | all four identity headers |
| **Parameters** | none — the target is always the caller's own device |
| **Success** | `200`, Shape B (`{"count": N}`) |
| **Idempotent** | yes, and safe |
| **Side effects** | none |
| **State prerequisites** | none (an unregistered device returns `0`, not `404`) |

### What it does

Tells the caller how many of its own one-time pre-keys are still unused, so the client can decide
when to replenish. Clients typically poll this on app start and after receiving the
`key_bundle.opk.low` push.

### Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant H as CountUnused handler
    participant Q as Query handler
    participant PG as Postgres (replica pool)
    C->>H: GET /keys/count + identity headers
    H->>Q: {userID, deviceID} from headers
    Q->>Q: validate identifiers → else 400
    Q->>PG: SELECT COUNT(*) WHERE user_id=$1 AND device_id=$2 AND is_used=FALSE
    PG-->>Q: n
    Q-->>H: n
    H-->>C: 200 {"count": n}
```

### Request

| Location | Field | Required | Notes |
|---|---|---|---|
| Header | `X-User-ID` | yes | The counted device's owner |
| Header | `X-User-Role` | yes | Presence only; value unused |
| Header | `X-Device-ID` | yes | The counted device |
| Header | `X-Platform-Id` | yes | Presence only; value unused |

No path parameters, query parameters, or body. A body, if sent, is ignored.

```http
GET /api/signal/v1/keys/count HTTP/1.1
Host: signal-keys-service
X-User-ID: 01H8XK2P9Q3R4S5T6U7V8W9XYZ
X-User-Role: user.mobile
X-Device-ID: iphone-15-pro-a1b2c3
X-Platform-Id: IOS
```

### Success response

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
```

```json
{ "count": 87 }
```

| Field | Type | Nullable | Range | Meaning |
|---|---|---|---|---|
| `count` | integer | no | `0 … n` | Rows in `signal_one_time_prekey` for this device with `is_used = FALSE` |

⚠️ This is the **only** endpoint that does not use the `data`/`responseCode`/`message` envelope.

### Error responses

| Status | Trigger | Sentinel |
|---|---|---|
| `400` | `X-User-ID` or `X-Device-ID` longer than 128 bytes or containing control characters | `ErrUserIDTooLong`, `ErrInvalidUserID`, `ErrDeviceIDTooLong`, `ErrInvalidDeviceID` |
| `401` | Any identity header absent or blank | — |
| `500` | Database failure | unmapped |

`404` is impossible: an unknown device simply has zero matching rows.

### Idempotency and side effects

Fully safe. No writes, no events, no cache mutation. Repeat as often as you like.

### Notes

- ⚠️ **This query runs against the read replica.** Immediately after `POST /keys/prekeys` the count
  may still reflect the pre-insert value for the duration of the replication lag. Do not use the
  count as a read-your-writes confirmation that a replenish succeeded.
- Consumed keys are marked `is_used = TRUE` rather than deleted, so the count decreases while the
  table keeps growing.

---

## 10. `GET /api/signal/v1/keys/:userId/:deviceId` — peer key material

### Contract card

| | |
|---|---|
| **Method / path** | `GET /api/signal/v1/keys/{userId}/{deviceId}` |
| **Auth** | all four identity headers, **plus** the self-fetch prohibition |
| **Parameters** | two path parameters |
| **Success** | `200`, Shape A |
| **Idempotent** | yes, and safe |
| **Side effects** | none |
| **State prerequisites** | the target device must be registered **and** have an active signed pre-key |

### What it does

Returns a peer device's identity key and its currently active signed pre-key — everything needed to
set up or re-key a session **without** burning one of the peer's scarce one-time pre-keys. Use this
when a one-time key is unnecessary (re-keying an existing session, refreshing a stale signed
pre-key), and use [`/keys/bundle/:userId`](#12-get-apisignalv1keysbundleuserid--consume-a-key-bundle)
for a first contact.

### State prerequisites

| Requirement | Missing → |
|---|---|
| A row in `signal_identity` for `(userId, deviceId)` | `404` |
| A row in `signal_signed_prekey` with `is_active = TRUE` for that pair | `404` |
| The path `userId` differs from `X-User-ID` | `403` |

Both `404` causes are indistinguishable from the outside.

### Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant H as GetKeyMaterial handler
    participant Q as Query handler
    participant PG as Postgres (transaction, primary)
    C->>H: GET /keys/{userId}/{deviceId} + identity headers
    H->>H: headers present? else 401
    H->>H: path params non-blank after trim? else 400
    H->>H: pathUserId == X-User-ID? then 403
    H->>Q: {userID, deviceID} from the path
    Q->>Q: validate identifiers → else 400
    Q->>PG: BEGIN
    PG->>PG: SELECT registration_id, identity_public_key FROM signal_identity
    PG->>PG: SELECT key_id, public_key, signature WHERE is_active = TRUE
    PG-->>Q: COMMIT
    Q-->>H: identity + signed pre-key
    H-->>C: 200 enveloped JSON
```

### Request

#### Headers

| Header | Required | Constraints | On violation |
|---|---|---|---|
| `X-User-ID` | yes | **must not equal** the path `userId`; otherwise its value is not validated here | `401` absent · `403` self |
| `X-User-Role` | yes | presence only | `401` absent |
| `X-Device-ID` | yes | presence only; value unused | `401` absent |
| `X-Platform-Id` | yes | presence only | `401` absent |

#### Path parameters

| Parameter | Type | Required | Constraints | On violation |
|---|---|---|---|---|
| `userId` | `Identifier` | yes | trimmed; non-blank; `≤ 128` bytes; no control characters; must differ from `X-User-ID` | `400` blank/oversized/control · `403` equals caller |
| `deviceId` | `Identifier` | yes | trimmed; non-blank; `≤ 128` bytes; no control characters | `400` |

Both parameters must be percent-encoded if they contain URL-reserved characters. The self-check
compares **trimmed** values, so whitespace padding cannot be used to bypass it.

No query parameters and no body.

### Request example

```http
GET /api/signal/v1/keys/01HBOBQZ8V1MN4KPQ7RS2TU3VW/pixel-8-x9y8z7 HTTP/1.1
Host: signal-keys-service
X-User-ID: 01H8XK2P9Q3R4S5T6U7V8W9XYZ
X-User-Role: user.mobile
X-Device-ID: iphone-15-pro-a1b2c3
X-Platform-Id: IOS
```

### Success response

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
```

```json
{
  "data": {
    "registrationId": 12345,
    "identityPublicKey": "Bd45MOSt8CYtg1N03+KiUMzRcd8XSPZXRwCbNVuMpDlv",
    "signedPreKey": {
      "id": 7,
      "publicKey": "BZzBcTu1Jnj8QsTwsnHZvZEidwqP0ncINZQ1epa2Qj82",
      "signature": "FeY14zarH4wue4yMu0ArrHd5+oQIHP+JI40758IfRM+AoTgA1NS3gpsYpDV7m+Lh1EE3t0Ya2ScQIAAmYP0MKg=="
    }
  },
  "responseCode": 200,
  "message": "Success"
}
```

| Field | Type | Nullable | Range / format |
|---|---|---|---|
| `data.registrationId` | integer | no | `0 … 16383` (storage allows `0`, the write path does not produce it) |
| `data.identityPublicKey` | string | no | standard base64 of 33 bytes |
| `data.signedPreKey.id` | integer | no | `0 … 2147483647` |
| `data.signedPreKey.publicKey` | string | no | standard base64 of 33 bytes |
| `data.signedPreKey.signature` | string | no | standard base64 of 64 bytes |
| `responseCode` | integer | no | always `200` on success |
| `message` | string | no | always `"Success"` |

`responseCode` duplicates the HTTP status and carries no extra information.

### Error responses

| Status | Trigger | Sentinel |
|---|---|---|
| `400` | Blank path parameter, or one over 128 bytes / containing control characters | `ErrEmptyUserID`, `ErrUserIDTooLong`, `ErrInvalidUserID`, and device equivalents |
| `401` | Any identity header absent or blank | — |
| `403` | Path `userId` equals `X-User-ID` | — |
| `404` | No identity for `(userId, deviceId)` | `ErrIdentityNotFound` |
| `404` | Identity exists but the device has no active signed pre-key | `ErrSignedPreKeyNotFound` |
| `500` | Database failure | unmapped |

### Idempotency and side effects

Fully safe and repeatable. No writes, no one-time pre-key consumption, no events. This is the
endpoint to poll or retry freely.

### Notes

- Reads run inside a transaction on the **primary** pool, so there is no replication lag: a peer that
  just rotated its signed pre-key is visible immediately.
- Binary values are always re-encoded as standard padded base64, whatever alphabet the owner used
  when uploading.

---

## 11. `POST /api/signal/v1/keys/prekeys` — replenish one-time pre-keys

### Contract card

| | |
|---|---|
| **Method / path** | `POST /api/signal/v1/keys/prekeys` |
| **Auth** | all four identity headers |
| **Request body** | required, JSON, ≤ 64 KiB |
| **Success** | `200`, **empty body** |
| **Idempotent** | ⚠️ **no** — replaying a successful request returns `500` |
| **Side effects** | one `COPY` insert into `signal_one_time_prekey` (primary pool, no transaction wrapper) |
| **State prerequisites** | ⚠️ the device **must already be registered**, but the endpoint does not check |

### What it does

Adds one-time pre-keys to the caller's own pool. Existing keys are **kept** — unlike `POST /keys`,
this is purely additive. Clients call it when [`/keys/count`](#9-get-apisignalv1keyscount--remaining-one-time-pre-keys)
drops low or after receiving the `key_bundle.opk.low` event.

### State prerequisites

| Requirement | Missing → |
|---|---|
| `signal_identity` row for `(X-User-ID, X-Device-ID)` | ⚠️ `500`, not `404` — the foreign key rejects the insert and the violation is unmapped |
| Every submitted `id` unused by an existing row for this device | ⚠️ `500` — primary-key collision, unmapped |

Both of these are client-correctable conditions reported as server errors. Track your issued key ids
client-side; the server will not help you.

### Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant H as AddPreKeys handler
    participant A as AddOneTimePreKeysHandler
    participant PG as Postgres (primary, single COPY)
    C->>H: POST /keys/prekeys + identity headers + body
    H->>H: StrictDecode + ValidatePostPreKeys → else 400/413
    H->>H: base64-decode every publicKey → else 400
    H->>A: {userID, deviceID, opks}
    A->>A: build domain value objects → else 400
    A->>PG: COPY signal_one_time_prekey (all rows, one statement)
    alt FK violation / duplicate key_id / db error
        PG-->>A: error
        A-->>C: 500 (nothing inserted)
    else ok
        PG-->>A: n rows
        A-->>C: 200 (empty)
    end
```

There is **no** surrounding transaction, but `COPY` is a single statement, so the batch is
all-or-nothing: you never end up with a partially inserted batch.

### Request

#### Headers

| Header | Required | Constraints | On violation |
|---|---|---|---|
| `X-User-ID` | yes | `Identifier` | `401` absent · `400` invalid |
| `X-User-Role` | yes | presence only; value unused | `401` absent |
| `X-Device-ID` | yes | `Identifier` | `401` absent · `400` invalid |
| `X-Platform-Id` | yes | presence only; value unused | `401` absent |

#### Body

| Field | Type | Required | Nullable | Min | Max | Notes |
|---|---|---|---|---|---|---|
| `oneTimePreKeys` | array of object | yes | no | `1` item | **`100`** items | Note the lower cap than `POST /keys` (150) |
| `oneTimePreKeys[].id` | `KeyId` | yes | no | `1` | `2147483647` | Unique within the request **and** must not collide with ids already stored for this device |
| `oneTimePreKeys[].publicKey` | `Base64PublicKey` | yes | no | 33 bytes | 33 bytes | base64, four alphabets accepted |

Unknown properties are rejected.

### Request example

```http
POST /api/signal/v1/keys/prekeys HTTP/1.1
Host: signal-keys-service
Content-Type: application/json
X-User-ID: 01H8XK2P9Q3R4S5T6U7V8W9XYZ
X-User-Role: user.mobile
X-Device-ID: iphone-15-pro-a1b2c3
X-Platform-Id: IOS
```

```json
{
  "oneTimePreKeys": [
    { "id": 151, "publicKey": "BeNqmCJFFPoBmQoP7g0zqEyFX5MulOJe51pZvNNtH6vc" },
    { "id": 152, "publicKey": "BTES641UL4unY7XXKvEXcx8WRtcDgfDmQo43ESscFdcG" },
    { "id": 153, "publicKey": "Bf4coM2OzgD3GIazgzt+x0CNJAgFUVG2oU+aqV8nQpCU" }
  ]
}
```

### Success response

```http
HTTP/1.1 200 OK
Content-Length: 0
```

Empty body. The response does not tell you how many keys were stored — it is always the number you
sent.

### Error responses

| Status | Trigger | Sentinel |
|---|---|---|
| `400` | Strict-decode failure (bad JSON, unknown field, wrong type, trailing data) | `ErrInvalidJSON`, `ErrUnknownField`, `ErrInvalidFieldType`, `ErrTrailingData` |
| `400` | `oneTimePreKeys` empty or absent | `ErrTooFewOPKs` / `ErrInvalidFieldType` |
| `400` | More than 100 items | `ErrTooManyOPKs` |
| `400` | Duplicate `id` within the request | `ErrDuplicateOPKID` |
| `400` | `id < 1` or `id > 2147483647` | `ErrInvalidKeyID` / `ErrKeyIDOutOfRange` |
| `400` | A `publicKey` blank, not base64, or not exactly 33 bytes | `ErrEmptyKey`, `ErrInvalidBase64`, `ErrInvalidPublicKeySize` |
| `400` | Identity header too long or containing control characters | identifier sentinels |
| `401` | Any identity header absent or blank | — |
| `413` | Body larger than 64 KiB | `ErrBodyTooLarge` |
| `500` | ⚠️ Device not registered (FK violation) | unmapped |
| `500` | ⚠️ An `id` already exists for this device (PK violation) | unmapped |
| `500` | Database failure | unmapped |

### Idempotency

**Not idempotent, and not retry-safe.**

| Scenario | Result |
|---|---|
| Replay a request that succeeded | `500` — every id collides with the row it created |
| Retry after a `500` you believe was transient | Safe only if the batch truly did not land; since `COPY` is atomic, a `500` means nothing was inserted, so a retry with the *same* ids is correct |
| Retry after a network timeout with an unknown outcome | ⚠️ Ambiguous. Call [`/keys/count`](#9-get-apisignalv1keyscount--remaining-one-time-pre-keys) first — but remember it reads the replica and may lag. Safest recovery is to retry with a **fresh id range**. |

Recommended client strategy: maintain a monotonically increasing key-id counter in local persistent
storage and never reuse a value, even across reinstalls that do not re-register.

### Side effects

| Target | Effect |
|---|---|
| `signal_one_time_prekey` | `COPY` insert of `n` rows with `is_used = FALSE`, `used_at = NULL`, `created_at = NOW()` |
| Redis | none |
| Kafka | none |

Notably this endpoint does **not** clear the `key_bundle.opk.low` condition explicitly — the next
bundle consumption re-evaluates it and simply stops publishing once the pool is above threshold.

### Notes

- Because the endpoint is additive, calling it on a device whose pool is already full is harmless as
  long as the ids are new; there is no upper bound on the total pool size.

---

## 12. `GET /api/signal/v1/keys/bundle/:userId` — consume a key bundle

### Contract card

| | |
|---|---|
| **Method / path** | `GET /api/signal/v1/keys/bundle/{userId}?deviceId={deviceId}` |
| **Auth** | all four identity headers · ⚠️ **no authorization check at all** |
| **Parameters** | one path parameter + one **required** query parameter |
| **Success** | `200`, Shape A |
| **Idempotent** | ⚠️ **no** — every call permanently consumes one one-time pre-key |
| **Side effects** | Postgres write (marks a key used) · possible Kafka publish |
| **State prerequisites** | the target device must be registered and have an active signed pre-key |

### What it does

Returns everything a sender needs to perform X3DH against an offline recipient: identity key,
registration id, active signed pre-key, and — if any remain — **one** one-time pre-key, which is
atomically marked as used so no other sender can receive it.

### ⚠️ This is a `GET` that mutates state

Despite the method, this endpoint is neither safe nor idempotent. Do not let a client library,
proxy, or retry policy replay it automatically, and never cache the response: each call burns a
finite resource belonging to another user.

### State prerequisites

| Requirement | Missing → |
|---|---|
| `signal_identity` row for `(userId, deviceId)` | `404` |
| Active signed pre-key for that pair | `404` |
| Unused one-time pre-key available | **not required** — `200` with an empty `oneTimePreKeys` array |

### Flow

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant H as ConsumeBundle handler
    participant Q as ConsumeKeyBundleHandler
    participant PG as Postgres (transaction, primary)
    participant G as Detached goroutine
    participant K as Kafka

    C->>H: GET /keys/bundle/{userId}?deviceId=...
    H->>H: userId and deviceId non-blank after trim? else 400
    H->>Q: {userID, deviceID}
    Q->>Q: validate identifiers → else 400
    Q->>PG: BEGIN
    PG->>PG: SELECT identity → 404 if absent
    PG->>PG: SELECT active signed pre-key → 404 if absent
    PG->>PG: SELECT one unused OPK FOR UPDATE SKIP LOCKED,<br/>then UPDATE is_used=TRUE, used_at=NOW()
    PG-->>Q: COMMIT (bundle, opk may be nil)
    Q-)G: spawn low-pool check (detached, 10s budget)
    Q-->>H: bundle
    H-->>C: 200 enveloped JSON
    G->>PG: SELECT COUNT(*) unused (replica pool)
    alt remaining < kafka.opk_low_threshold (10 in YAML)
        G-)K: publish key_bundle.opk.low, key = deviceId
    else
        G->>G: no event
    end
```

`FOR UPDATE SKIP LOCKED` is what makes concurrent consumption correct: two simultaneous senders
receive two *different* one-time pre-keys instead of blocking or colliding.

### Request

#### Headers

| Header | Required | Constraints | On violation |
|---|---|---|---|
| `X-User-ID` | yes | presence only; ⚠️ **not compared** against the path `userId` | `401` absent |
| `X-User-Role` | yes | presence only | `401` absent |
| `X-Device-ID` | yes | presence only; not used to select data | `401` absent |
| `X-Platform-Id` | yes | presence only | `401` absent |

The identity headers gate access but do not scope the query: the bundle returned is entirely
determined by the path and query parameters.

#### Path parameters

| Parameter | Type | Required | Constraints | On violation |
|---|---|---|---|---|
| `userId` | `Identifier` | yes | trimmed; non-blank; `≤ 128` bytes; no control characters | `400` |

#### Query parameters

| Parameter | Type | Required | Default | Constraints | On violation |
|---|---|---|---|---|---|
| `deviceId` | `Identifier` | **yes** | none | trimmed; non-blank; `≤ 128` bytes; no control characters | `400` |

⚠️ `deviceId` is a *required query parameter*, not a path segment. Omitting it returns `400` with no
explanation — a common first-integration mistake. Unknown extra query parameters are ignored.

No body.

### Request example

```http
GET /api/signal/v1/keys/bundle/01HBOBQZ8V1MN4KPQ7RS2TU3VW?deviceId=pixel-8-x9y8z7 HTTP/1.1
Host: signal-keys-service
X-User-ID: 01H8XK2P9Q3R4S5T6U7V8W9XYZ
X-User-Role: user.mobile
X-Device-ID: iphone-15-pro-a1b2c3
X-Platform-Id: IOS
```

### Success response — pool has keys

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
```

```json
{
  "data": {
    "registrationId": 12345,
    "identityPublicKey": "Bd45MOSt8CYtg1N03+KiUMzRcd8XSPZXRwCbNVuMpDlv",
    "signedPreKey": {
      "id": 7,
      "publicKey": "BZzBcTu1Jnj8QsTwsnHZvZEidwqP0ncINZQ1epa2Qj82",
      "signature": "FeY14zarH4wue4yMu0ArrHd5+oQIHP+JI40758IfRM+AoTgA1NS3gpsYpDV7m+Lh1EE3t0Ya2ScQIAAmYP0MKg=="
    },
    "oneTimePreKeys": [
      { "id": 42, "publicKey": "BeNqmCJFFPoBmQoP7g0zqEyFX5MulOJe51pZvNNtH6vc" }
    ]
  },
  "responseCode": 200,
  "message": "Success"
}
```

### Success response — pool exhausted

```json
{
  "data": {
    "registrationId": 12345,
    "identityPublicKey": "Bd45MOSt8CYtg1N03+KiUMzRcd8XSPZXRwCbNVuMpDlv",
    "signedPreKey": {
      "id": 7,
      "publicKey": "BZzBcTu1Jnj8QsTwsnHZvZEidwqP0ncINZQ1epa2Qj82",
      "signature": "FeY14zarH4wue4yMu0ArrHd5+oQIHP+JI40758IfRM+AoTgA1NS3gpsYpDV7m+Lh1EE3t0Ya2ScQIAAmYP0MKg=="
    },
    "oneTimePreKeys": []
  },
  "responseCode": 200,
  "message": "Success"
}
```

**Clients must handle the empty array.** X3DH without a one-time pre-key is valid but provides weaker
forward secrecy for the initial message; this is a normal operating condition, not an error.

#### Response fields

| Field | Type | Nullable | Cardinality | Notes |
|---|---|---|---|---|
| `data.registrationId` | integer | no | 1 | `0 … 16383` |
| `data.identityPublicKey` | string | no | 1 | standard base64, 33 bytes |
| `data.signedPreKey` | object | no | 1 | always present on `200` |
| `data.signedPreKey.id` | integer | no | 1 | — |
| `data.signedPreKey.publicKey` | string | no | 1 | standard base64, 33 bytes |
| `data.signedPreKey.signature` | string | no | 1 | standard base64, 64 bytes |
| `data.oneTimePreKeys` | array | **never `null`** | **0 or 1** | Array shape is for wire stability only; it never holds two elements |
| `data.oneTimePreKeys[].id` | integer | no | — | The consumed key's id |
| `data.oneTimePreKeys[].publicKey` | string | no | — | standard base64, 33 bytes |
| `responseCode` | integer | no | 1 | always `200` |
| `message` | string | no | 1 | always `"Success"` |

### Error responses

| Status | Trigger | Sentinel |
|---|---|---|
| `400` | `deviceId` query parameter absent, empty, or whitespace-only | — (handler) |
| `400` | Path `userId` blank after trimming | — (handler) |
| `400` | Either identifier over 128 bytes or containing control characters | identifier sentinels |
| `401` | Any identity header absent or blank | — |
| `404` | No identity for `(userId, deviceId)` | `ErrIdentityNotFound` |
| `404` | No active signed pre-key for that device | `ErrSignedPreKeyNotFound` |
| `500` | Database failure | unmapped |

`403` is **not** possible here — there is no self-fetch guard.

### Idempotency

**Not idempotent.** Each successful call consumes one one-time pre-key permanently:

| Scenario | Result |
|---|---|
| Two identical calls | Two *different* one-time pre-keys consumed; the second response carries a different `oneTimePreKeys[0].id` |
| Automatic retry after a client timeout | ⚠️ **Key loss.** The first attempt may have committed and returned a key the client never received; that key is gone forever and no other sender can use it |
| Call against an exhausted pool | `200` with an empty array; no state change |

⚠️ **There is no compensation path.** A key consumed by a request whose response was lost cannot be
released back into the pool. Set generous client timeouts and disable automatic retries for this
endpoint.

### Side effects

| Target | Effect | Transactional? |
|---|---|---|
| `signal_one_time_prekey` | One row set `is_used = TRUE, used_at = NOW()` — only when the pool is non-empty | yes |
| Kafka `key_bundle.opk.low` | Published after the response, **asynchronously**, when the remaining unused count is strictly below `kafka.opk_low_threshold` (`10` in the shipped YAML); message key is the **`deviceId`**; envelope `data` is `{"userId", "deviceId"}` | no — fire-and-forget, 10-second budget, failures only logged |

The low-pool check reads the **replica** pool, so it can lag and fire slightly late or spuriously.
The event is published on *every* consumption below the threshold, not only on the crossing, so
downstream consumers must be idempotent or rate-limited.

### Notes

- ⚠️ **No relationship or self-check.** Any authenticated caller can drain any device's pool by
  calling this endpoint in a loop. There is no rate limit in the service.
- The one-time pre-key is consumed even when the caller is the device owner.
- Consumed rows are retained (`is_used = TRUE`), so the table grows monotonically until a device is
  deleted.

---

## 13. `PUT /api/signal/v1/keys/signed-prekey` — rotate signed pre-key

### Contract card

| | |
|---|---|
| **Method / path** | `PUT /api/signal/v1/keys/signed-prekey` |
| **Auth** | all four identity headers |
| **Request body** | required, JSON, ≤ 64 KiB |
| **Success** | `200`, Shape A with `data: null` |
| **Idempotent** | ⚠️ **no** — replaying with the same `id` returns `500` |
| **Side effects** | Postgres transaction: deactivate the old key, insert the new one |
| **State prerequisites** | the caller's device must already be registered |

### What it does

Replaces the caller's own signed pre-key. Periodic rotation (typically every 24–48 hours, driven by
the client) limits how much traffic a single compromised signed pre-key can expose. The previous key
is deactivated, not deleted, so sessions established against it can still be reasoned about.

### State prerequisites

| Requirement | Missing → |
|---|---|
| `signal_identity` row for `(X-User-ID, X-Device-ID)` | `404` — unlike `POST /keys/prekeys`, this endpoint **does** check |
| The submitted `id` unused by any historical key for this device | ⚠️ `500` — `PRIMARY KEY (user_id, device_id, key_id)` collision |
| No concurrent rotation in flight | `409` if the partial unique index rejects a second active key |

### Flow

```mermaid
sequenceDiagram
    participant C as Client
    participant H as RotateSignedPreKey handler
    participant A as RotateSignedPreKeyHandler
    participant PG as Postgres (transaction, primary)
    C->>H: PUT /keys/signed-prekey + identity headers + body
    H->>H: StrictDecode + ValidatePutSignedPreKey → else 400/413
    H->>H: base64-decode publicKey and signature → else 400
    H->>A: {userID, deviceID, spk}
    A->>A: build domain value objects → else 400
    A->>PG: BEGIN
    PG->>PG: SELECT identity → 404 ErrIdentityNotFound if absent
    PG->>PG: UPDATE signal_signed_prekey SET is_active=FALSE, deactivated_at=NOW()
    PG->>PG: INSERT new key (is_active = TRUE)
    alt unique index idx_spk_active_unique violated
        PG-->>A: 23505 → ErrActiveSignedPreKeyConflict
        A-->>C: 409
    else primary-key collision or other error
        PG-->>A: error
        A-->>C: 500
    else ok
        PG-->>A: COMMIT
        A-->>C: 200 {"data": null, ...}
    end
```

### Request

#### Headers

| Header | Required | Constraints | On violation |
|---|---|---|---|
| `X-User-ID` | yes | `Identifier` | `401` absent · `400` invalid |
| `X-User-Role` | yes | presence only; value unused | `401` absent |
| `X-Device-ID` | yes | `Identifier` | `401` absent · `400` invalid |
| `X-Platform-Id` | yes | presence only; value unused | `401` absent |

#### Body

| Field | Type | Required | Nullable | Min | Max | Notes |
|---|---|---|---|---|---|---|
| `id` | `KeyId` | yes | no | `1` | `2147483647` | Must be new for this device, including against **deactivated** historical keys |
| `publicKey` | `Base64PublicKey` | yes | no | 33 bytes | 33 bytes | base64, four alphabets accepted |
| `signature` | `Base64Signature` | yes | no | 64 bytes | 64 bytes | ⚠️ size-checked only, never verified |

These are exactly the rules applied to `signedPreKey` in `POST /keys` — both endpoints call the same
validator, so the two write paths cannot drift.

### Request example

```http
PUT /api/signal/v1/keys/signed-prekey HTTP/1.1
Host: signal-keys-service
Content-Type: application/json
X-User-ID: 01H8XK2P9Q3R4S5T6U7V8W9XYZ
X-User-Role: user.mobile
X-Device-ID: iphone-15-pro-a1b2c3
X-Platform-Id: IOS
```

```json
{
  "id": 8,
  "publicKey": "BXty9SvaEQ3+CR1zRx5ZJg537jxxzRaKHyujdDB9plwN",
  "signature": "vKhMvrtgqtpZXMHsLfOOCF7wZlAHjk7iobmZITJOQVbQhqx10wj5gdy1VPd9jc69Og2pqEEDqcCAmHPTw6Ogpw=="
}
```

### Success response

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
```

```json
{
  "data": null,
  "responseCode": 200,
  "message": "Signed prekey rotated"
}
```

| Field | Type | Nullable | Value |
|---|---|---|---|
| `data` | null | **yes — always `null`** | no payload |
| `responseCode` | integer | no | `200` |
| `message` | string | no | `"Signed prekey rotated"` (the only endpoint whose message is not `"Success"`) |

### Error responses

| Status | Trigger | Sentinel |
|---|---|---|
| `400` | Strict-decode failure | `ErrInvalidJSON`, `ErrUnknownField`, `ErrInvalidFieldType`, `ErrTrailingData` |
| `400` | `id < 1` | `ErrInvalidKeyID` |
| `400` | `id > 2147483647` | `ErrKeyIDOutOfRange` |
| `400` | `publicKey` blank / not base64 / not exactly 33 bytes | `ErrEmptyKey`, `ErrInvalidBase64`, `ErrInvalidPublicKeySize` |
| `400` | `signature` blank / not base64 / not exactly 64 bytes | `ErrEmptySignature`, `ErrInvalidBase64`, `ErrInvalidSignatureSize` |
| `400` | Identity header too long or containing control characters | identifier sentinels |
| `401` | Any identity header absent or blank | — |
| `404` | The caller's device is not registered | `ErrIdentityNotFound` |
| `409` | A concurrent rotation already installed an active key | `ErrActiveSignedPreKeyConflict` |
| `413` | Body larger than 64 KiB | `ErrBodyTooLarge` |
| `500` | ⚠️ `id` reuses a historical key id for this device | unmapped |
| `500` | Database failure | unmapped |

### Idempotency

**Not idempotent.**

| Scenario | Result |
|---|---|
| Replay the same body after success | ⚠️ `500` — primary-key collision with the row just written |
| Retry after `409` | Retry once; `409` means another rotation won the race and the device already has a valid active key. Re-fetch state before deciding |
| Retry after `500` with an unknown outcome | Use a **fresh `id`**. The transaction is atomic, so either the old key is still active or the new one is — a fresh id is safe either way |

Recommended client strategy: derive the rotation `id` from a monotonic counter persisted alongside
the key material, and never reuse a value.

### Side effects

| Target | Effect | Transactional? |
|---|---|---|
| `signal_signed_prekey` | All currently active rows for the device set `is_active = FALSE, deactivated_at = NOW()`; the new row inserted with `is_active = TRUE`, `expires_at = NULL` | yes |
| Redis | none — the device metadata cache is untouched |
| Kafka | none — rotation is not announced to any other service |

Because the whole rotation is one transaction, peers reading through
[`/keys/:userId/:deviceId`](#10-get-apisignalv1keysuseriddeviceid--peer-key-material) or
[`/keys/bundle/:userId`](#12-get-apisignalv1keysbundleuserid--consume-a-key-bundle) never observe a
device with zero active signed pre-keys.

### Notes

- `expires_at` exists in the schema but no write path ever sets it, and no read path ever filters on
  it. Expiry is entirely a client-side policy today.
- One-time pre-keys are **not** affected by rotation; the pool survives untouched.

---

## 14. `PUT /api/signal/v1/devices/display-name` — update device display name

### Contract card

| | |
|---|---|
| **Method / path** | `PUT /api/signal/v1/devices/display-name` |
| **Auth** | all four identity headers; **`X-User-Role` must be `user.mobile`** (else `403`) |
| **Body** | `deviceId` (required) + `displayName` (optional; empty clears the label) |
| **Success** | `200` Shape B — bare `{ "deviceId", "displayName" }` only |
| **Idempotent?** | yes for an identical payload on an existing device |
| **Side effects** | Postgres update · Redis hash rebuild (no Kafka) |

Sets or clears the human-readable label on one of the caller's devices. The target device is taken
from the **body** `deviceId`, not from `X-Device-ID` — a mobile session may rename any of the user's
devices. `displayName` is optional: omit it or send `""` to store SQL `NULL` (cleared). The value is
capped at **40 Unicode characters** (`identity.MaxDisplayNameLength` / DB
`chk_user_device_display_name_length`). Registration (`POST /keys`) never accepts or overwrites this
field; an upsert with an empty name keeps the stored label via `COALESCE`.

### Sequence

```mermaid
sequenceDiagram
    participant C as Client
    participant M as Middleware
    participant H as UpdateDisplayName handler
    participant CMD as UpdateDisplayNameHandler
    participant PG as Postgres Primary
    participant R as Redis

    C->>M: PUT /devices/display-name + 4 identity headers + body
    M->>M: headers present? else 401
    M->>H: forward
    H->>H: role == user.mobile? else 403
    H->>H: StrictDecode + ValidatePutDisplayName
    H->>CMD: Handle(userId from header, deviceId/displayName from body)
    CMD->>CMD: NewUserID / NewDeviceID / IsValidDisplayName
    CMD->>PG: UPDATE user_device.display_name (0 rows → ErrUserDeviceNotFound)
    CMD->>PG: ListFullByUserID (same transaction)
    alt Redis rewrite
        CMD->>R: ReplaceUserDevices (full hash)
    end
    CMD-->>H: {deviceId, displayName}
    H-->>C: 200 Shape B
```

### Request

```jsonc
{
  "deviceId": "iphone-15-pro-a1b2c3",
  "displayName": "My Phone"
}
```

| Field | Required | Constraints |
|---|---|---|
| `deviceId` | yes | non-blank after trim; `1 … 128` bytes; no Unicode control characters |
| `displayName` | no | may be absent, `null` (decoded as `""`), or a string of at most **40** Unicode characters (empty clears) |

`X-Device-ID` is still required by middleware but is **not** compared with body `deviceId`.

### Response `200`

```jsonc
{ "deviceId": "iphone-15-pro-a1b2c3", "displayName": "My Phone" }
```

Only these two fields. An empty label is returned as `"displayName": ""`.

### Status codes

| Status | Cause |
|---|---|
| `200` | Label updated (or cleared) |
| `400` | Strict-decode failure, blank `deviceId`, `displayName` longer than 40 characters, invalid id shape |
| `401` | Missing identity header |
| `403` | `X-User-Role` is not `user.mobile` (including `user.web`) |
| `404` | No `user_device` row for `(X-User-ID, body.deviceId)` |
| `413` | Body over 64 KiB |
| `500` | Database or Redis failure after a successful update |

### Side effects

| Target | Effect | Covered by the transaction? | On failure |
|---|---|---|---|
| `user_device` | `display_name` set (empty → SQL `NULL`), `updated_at = NOW()` | yes | rollback |
| Redis `user:{userId}:devices` | Full hash rebuilt from `ListFullByUserID` (includes `displayName` when non-empty) | **no** | `500`, but the database change stands |
| Kafka | none | — | — |

### Notes

- Web callers always receive `403`; there is no path for `user.web` to set a display name through REST.
- Clearing the name (`""`) is a deliberate write of `NULL`, not a no-op that preserves the previous
  value — unlike `POST /keys`, which never supplies a name and therefore leaves an existing one alone.

---
---

# Part III — Cross-cutting contracts

## 15. Master field constraint reference

Every input the API accepts, in one table. "Layer" tells you where the rule is enforced, which is why
some violations produce different sentinels for the same status code.

### 15.1 Identity and routing inputs

| Input | Where | Type | Required | Min | Max | Pattern / enum | Nullable | Violation |
|---|---|---|---|---|---|---|---|---|
| `X-User-ID` | header, all business routes | string | yes | 1 byte (after trim) | 128 bytes | no Unicode control chars (value checked only on §8, §9, §11, §13, §14) | no | `401` absent · `400` invalid |
| `X-User-Role` | header, all business routes | string | yes | 1 byte | — | `user.mobile` \| `user.web` (enum on `POST /keys`; §14 requires `user.mobile`) | no | `401` absent · `400` bad enum · §14 `403` if not mobile |
| `X-Device-ID` | header, all business routes | string | yes | 1 byte | 128 bytes | no control chars (value checked only on §8, §9, §11, §13; §14 requires presence but targets body `deviceId`) | no | `401` absent · `400` invalid |
| `X-Platform-Id` | header, all business routes | string | yes | 1 byte | — | `IOS` \| `Android` \| `Web` \| `Desktop` (value enforced only on `POST /keys`) | no | `401` absent · `400` bad enum |
| `X-Client-IP` | header, all business routes; read only by `POST /keys` | string | no | — | — | none (trimmed, not validated); stored as `location.ipAddress` when non-blank | n/a | never rejected |
| `X-Request-Id` | header, everywhere | string | no | — | — | free-form | n/a | — |
| `:userId` | path, §10 and §12 | string | yes | 1 byte | 128 bytes | no control chars; §10 also requires ≠ `X-User-ID` | no | `400` · §10 `403` if self |
| `:deviceId` | path, §10 | string | yes | 1 byte | 128 bytes | no control chars | no | `400` |
| `?deviceId` | query, §12 | string | yes | 1 byte | 128 bytes | no control chars | no | `400` |

### 15.2 Body fields

| Field | Endpoint(s) | Type | Required | Min | Max | Pattern / enum | Nullable | Violating sentinel |
|---|---|---|---|---|---|---|---|---|
| `registrationId` | §8 | integer | yes | `1` | `16383` | — | no | `ErrInvalidRegistrationID` |
| `identityPublicKey` | §8 | string (base64) | yes | 33 bytes decoded | 33 bytes decoded | base64 ×4 alphabets | no | `ErrEmptyKey` · `ErrInvalidBase64` · `ErrInvalidPublicKeySize` |
| `signedPreKey` | §8 | object | yes | — | — | — | no | `ErrEmptyKey` if `null` |
| `signedPreKey.id` | §8 | integer | yes | `1` | `2147483647` | — | no | `ErrInvalidKeyID` · `ErrKeyIDOutOfRange` |
| `signedPreKey.publicKey` | §8 | string (base64) | yes | 33 bytes | 33 bytes | base64 | no | as `identityPublicKey` |
| `signedPreKey.signature` | §8 | string (base64) | yes | 64 bytes | 64 bytes | base64 | no | `ErrEmptySignature` · `ErrInvalidBase64` · `ErrInvalidSignatureSize` |
| `oneTimePreKeys` | §8 | array | yes | 1 item | **150** items | unique ids | no | `ErrTooFewOPKs` · `ErrTooManyOPKs` · `ErrDuplicateOPKID` |
| `oneTimePreKeys` | §11 | array | yes | 1 item | **100** items | unique ids | no | same |
| `oneTimePreKeys[].id` | §8, §11 | integer | yes | `1` | `2147483647` | — | no | `ErrInvalidKeyID` · `ErrKeyIDOutOfRange` |
| `oneTimePreKeys[].publicKey` | §8, §11 | string (base64) | yes | 33 bytes | 33 bytes | base64 | no | as `identityPublicKey` |
| `os` | §8 | string | yes | — | — | `IOS` \| `Android` \| `Windows` \| `MacOS` \| `Linux` \| `Web` | no | `ErrInvalidOS` |
| `osVersion` | §8 | string | yes | 1 char | 23 chars (implied) | `^\d{1,5}(\.\d{1,5}){0,3}$` | no | `ErrInvalidOSVersion` |
| `screenResolution` | §8 | string | yes | 7 chars | 11 chars (implied) | `^\d{3,5}x\d{3,5}$` | no | `ErrInvalidScreenResolution` |
| `appVersion` | §8 | string | yes | 5 chars | 34 chars (implied) | `^\d{1,5}\.\d{1,5}\.\d{1,5}(-[a-zA-Z0-9]{1,16})?$` | no | `ErrInvalidAppVersion` |
| `id` | §13 | integer | yes | `1` | `2147483647` | — | no | `ErrInvalidKeyID` · `ErrKeyIDOutOfRange` |
| `publicKey` | §13 | string (base64) | yes | 33 bytes | 33 bytes | base64 | no | as `identityPublicKey` |
| `signature` | §13 | string (base64) | yes | 64 bytes | 64 bytes | base64 | no | as `signedPreKey.signature` |
| `deviceId` | §14 | string | yes | 1 byte (after trim) | 128 bytes | no Unicode control chars | no | `ErrEmptyDeviceID` · `ErrDeviceIDTooLong` · `ErrInvalidDeviceID` |
| `displayName` | §14 | string | no | 0 chars | **40** Unicode characters | empty clears the stored label | yes (absent/`""` → cleared) | `ErrDisplayNameTooLong` |

### 15.3 Cross-field and stateful rules

| Rule | Endpoint | Enforced by | Violation |
|---|---|---|---|
| One-time pre-key ids unique **within the request** | §8, §11 | `validateOPKs` | `400` `ErrDuplicateOPKID` |
| One-time pre-key ids unique **against stored rows** | §11 | Postgres primary key | ⚠️ `500` |
| Signed pre-key id unique against **all historical rows** for the device | §8, §13 | Postgres primary key | ⚠️ `500` |
| At most one **active** signed pre-key per device — on §8 this rejects every repeat registration | §8, §13 | partial unique index `idx_spk_active_unique` | `409` |
| Key material may only be added to a **registered** device | §11 | Postgres foreign key | ⚠️ `500` |
| Key material may only be rotated on a **registered** device | §13 | explicit identity lookup | `404` |
| Path `userId` must differ from `X-User-ID` | §10 | handler | `403` |
| Caller role must be `user.mobile` | §14 | handler | `403` |
| Target device must exist for `(X-User-ID, body.deviceId)` | §14 | `UpdateDisplayName` row count | `404` |
| `registrationId` stored range | database | `CHECK (registration_id >= 0 AND < 16384)` | — (the API is stricter: `≥ 1`) |
| `display_name` length | database | `CHECK (display_name IS NULL OR char_length(display_name) <= 40)` | — (API enforces the same limit first) |

---

## 16. Error catalogue & status mapping

### 16.1 Status codes

| Status | Meaning in this API | Retry advice |
|---|---|---|
| `200` | Success. Body shape depends on the endpoint | — |
| `400` | The request is invalid. **No detail is provided** | Do not retry unchanged; fix the request |
| `401` | An identity header is absent or blank. **Not** an expired-token signal — there are no tokens | Fix the gateway/header wiring |
| `403` | Self-fetch of key material via §10, or non-`user.mobile` role on §14 | Use §9 or §12 instead; call §14 only as a mobile client |
| `404` | Target device unknown, it has no active signed pre-key, or §14 found no `user_device` row. Also returned for unmatched routes and wrong methods | Register the device, or treat the peer as unreachable |
| `409` | Concurrent write lost the "one active signed pre-key" race | Re-read state; retry at most once |
| `413` | Body over 64 KiB | Split the batch |
| `500` | Server-side failure **or** one of the flagged client-correctable conditions (duplicate key id, unregistered device on §11) | Retry with fresh ids only; investigate via `X-Request-Id` |
| `503` | `/health` only: a database pool is unreachable | Probe again later |

### 16.2 Sentinel → status mapping

The mapping lives in `errmap.Status` and is evaluated in this exact order, using `errors.Is`, so
wrapped errors still map correctly:

| Order | Error | Status |
|---|---|---|
| 1 | `ErrIdentityNotFound`, `ErrSignedPreKeyNotFound`, `ErrUserDeviceNotFound` | `404` |
| 2 | `ErrActiveSignedPreKeyConflict` | `409` |
| 3 | `ErrBodyTooLarge` | `413` |
| 4 | `ErrInvalidJSON`, `ErrUnknownField`, `ErrTrailingData`, `ErrInvalidFieldType` | `400` |
| 5 | Any sentinel recognised by `domain.IsValidation` (the 26 listed below) | `400` |
| 6 | Anything else, including raw database errors | `500` |

**The 26 validation sentinels** (all `400`): `ErrInvalidRegistrationID`, `ErrEmptyKey`,
`ErrInvalidBase64`, `ErrTooManyOPKs`, `ErrTooFewOPKs`, `ErrDuplicateOPKID`, `ErrNegativeKeyID`,
`ErrInvalidKeyID`, `ErrInvalidPublicKeySize`, `ErrInvalidSignatureSize`, `ErrEmptyUserID`,
`ErrEmptyDeviceID`, `ErrUserIDTooLong`, `ErrDeviceIDTooLong`, `ErrInvalidUserID`,
`ErrInvalidDeviceID`, `ErrKeyIDOutOfRange`, `ErrEmptySignature`, `ErrInvalidPlatform`,
`ErrInvalidUserRole`, `ErrInvalidOS`, `ErrInvalidOSVersion`, `ErrInvalidScreenResolution`,
`ErrInvalidAppVersion`, `ErrDisplayNameTooLong`, `ErrDeviceNotWeb`. (`ErrDeviceNotWeb` is only
produced by the gRPC `LogoutWebDevice` call, never by a REST endpoint. `ErrUserDeviceNotFound` is
mapped to `404` above and is **not** in `IsValidation`.)

Any error **not** on that list falls through to `500`. That is why a foreign-key or primary-key
violation surfaces as a server error rather than a `409`/`404`.

### 16.3 Diagnosing a bodiless error

Because responses carry no reason, debugging is a log exercise:

1. Capture the `X-Request-Id` from the response (it is always present).
2. Search the service logs for that correlation id.
3. `5xx` responses are logged at `ERROR` twice: once by the endpoint handler with the underlying
   error, and once by the logging middleware (method, route template, status). `4xx` responses are
   logged only by the logging middleware, at `WARN`, **without** the underlying reason — no handler
   logs client-caused failures, so the exact validation rule that failed is not recorded.

---

## 17. Idempotency & retry matrix

There is **no idempotency-key support anywhere in this API**. Safety must come from how the client
chooses its identifiers.

| Endpoint | HTTP-safe | Idempotent | Repeat with identical payload | Safe automatic retry? |
|---|---|---|---|---|
| `GET /health` | yes | yes | Same result | Yes |
| `POST /keys` | no | **no** — create-only | ⚠️ `500` if `signedPreKey.id` is reused, `409` with a new one — the device is already registered | **No** — a retry after an unknown outcome fails if the first call committed |
| `GET /keys/count` | yes | yes | Same result (subject to replica lag) | Yes |
| `GET /keys/:userId/:deviceId` | yes | yes | Same result | Yes |
| `POST /keys/prekeys` | no | **no** | ⚠️ `500` — primary-key collision | Only with a fresh id range |
| `GET /keys/bundle/:userId` | ⚠️ **no, despite `GET`** | **no** | Consumes another one-time pre-key | **Never** — a lost response permanently burns a key |
| `PUT /keys/signed-prekey` | no | **no, despite `PUT`** | ⚠️ `500` — primary-key collision | Only with a fresh `id` |
| `PUT /devices/display-name` | no | **yes** for an identical payload on an existing device | Same `200` body | Yes, after a confirmed failure; after an unknown outcome re-read via other inventory if needed |

### Recommended client rules

1. **Never reuse a key id.** Keep a persistent monotonic counter per device for signed pre-keys and
   another for one-time pre-keys. This single rule turns three of the "unsafe" rows above into safe
   ones.
2. **Disable automatic retries on `/keys/bundle`.** Prefer a longer timeout to a retry.
3. **Treat a `500` as "outcome unknown"** on `POST /keys` (the Redis-after-commit case) and re-derive
   state before acting — e.g. `GET /keys/count` returning a non-zero count means the registration
   landed.
4. **`409` means someone else won.** Re-read, do not blindly retry.

---

## 18. Side-effect matrix

| Endpoint | Postgres | Redis | Kafka | Effects that survive an error response |
|---|---|---|---|---|
| `GET /health` | two pings | — | — | none |
| `POST /keys` | one transaction: identity upsert, device upsert (including `location` with `ipAddress` from `X-Client-IP` and GeoIP country/city when resolved, before the transaction; `display_name` left unset so `COALESCE` keeps any existing label), insert one signed pre-key, bulk-insert the one-time batch, list the user's devices | `DEL` + `HSET user:{userId}:devices` (every device of the user, with `displayName` / `location` when present) + `EXPIRE` `redis.user_devices_ttl` | `user.devices.changed` for every platform, async, keyed by `userId` | ⚠️ On a Redis failure the response is `500` but the whole database transaction has already committed |
| `GET /keys/count` | one `SELECT COUNT(*)` on the **replica** | — | — | none |
| `GET /keys/:userId/:deviceId` | two `SELECT`s in a transaction on the **primary** | — | — | none |
| `POST /keys/prekeys` | one `COPY` on the **primary**, no transaction wrapper (atomic anyway) | — | — | none — a failed `COPY` inserts nothing |
| `GET /keys/bundle/:userId` | transaction: two `SELECT`s plus an `UPDATE` marking one key used (`FOR UPDATE SKIP LOCKED`) | — | `key_bundle.opk.low` when remaining `< kafka.opk_low_threshold` (`10` in the shipped YAML), async, keyed by **`deviceId`** | ⚠️ A key can be consumed even if the client never receives the response |
| `PUT /keys/signed-prekey` | transaction: identity check, deactivate all, insert one | — | — | none |
| `PUT /devices/display-name` | transaction: `UPDATE display_name`, then `ListFullByUserID` | `DEL` + `HSET user:{userId}:devices` (every device, with `displayName` / `location` when present) + `EXPIRE` | — | ⚠️ On a Redis failure the response is `500` but the database update has already committed |

### Event payloads produced by REST traffic

Both events use the platform envelope:

```jsonc
{
  "id": "e5b1c0e1-...",        // uuid v4
  "action": "...",
  "data": { /* see below */ },
  "timestamp": "2026-08-08T12:34:56.789Z",  // UTC, RFC 3339
  "metadata": {}
}
```

| Topic | `action` | `data` | Message key | Triggered by |
|---|---|---|---|---|
| `user.devices.changed` | `user-devices-changed` | `{"userId": "..."}` | `userId` | `POST /keys` (any platform); also the gRPC `LogoutWebDevice` call |
| `key_bundle.opk.low` | `key_bundle.opk.low` | `{"userId": "...", "deviceId": "..."}` | `deviceId` | `GET /keys/bundle/:userId` when the pool drops below the threshold |

Both are published from detached goroutines with a 10-second budget. Failures are logged and never
affect the HTTP response. If Kafka is disabled or the producer failed to build at startup, no events
are published at all and the REST endpoints behave identically otherwise.

---

## 19. State prerequisites & resource lifecycle

### 19.1 What must exist before each call

| Endpoint | Requires a registered device? | Requires an active signed pre-key? | Requires a non-empty one-time pool? |
|---|---|---|---|
| `GET /health` | no | no | no |
| `POST /keys` | **must not** be registered (it creates the device) | **must not** have one → else `409`/`500` | no |
| `GET /keys/count` | no (returns `0`) | no | no |
| `GET /keys/:userId/:deviceId` | **yes**, the *target* → else `404` | **yes** → else `404` | no |
| `POST /keys/prekeys` | **yes**, the *caller* → ⚠️ else `500` | no | no |
| `GET /keys/bundle/:userId` | **yes**, the *target* → else `404` | **yes** → else `404` | no — an empty pool still returns `200` |
| `PUT /keys/signed-prekey` | **yes**, the *caller* → else `404` | no | no |
| `PUT /devices/display-name` | **yes**, body `deviceId` under `X-User-ID` → else `404` | no | no |

### 19.2 Device lifecycle

```mermaid
stateDiagram-v2
    [*] --> Unregistered
    Unregistered --> Registered: POST /keys (200)
    Registered --> Registered: PUT /keys/signed-prekey (new SPK id)
    Registered --> Registered: POST /keys/prekeys (new OPK ids)
    Registered --> Registered: GET /keys/bundle (peer consumes one OPK)
    Registered --> PoolExhausted: last unused OPK consumed
    PoolExhausted --> Registered: POST /keys/prekeys
    Registered --> Registered: POST /keys again → 409 / 500, no change
    Registered --> Unregistered: gRPC LogoutWebDevice (Web devices only) or DeleteUser
    PoolExhausted --> Unregistered: gRPC LogoutWebDevice (Web devices only) or DeleteUser
```

Notes on the transitions:

- **`PoolExhausted` is not an error state.** Bundle reads keep returning `200` with an empty
  `oneTimePreKeys` array; only forward secrecy for the first message is weakened.
- **`POST /keys` cannot re-register.** A registered device keeps an active signed pre-key, so a
  second `POST /keys` is rejected (see [§8 Idempotency](#8-post-apisignalv1keys--register-device)).
  A full key reset means removing the device first.
- **Deletion has no REST endpoint.** A device is removed only through the internal gRPC
  `UserDeviceService` (see [§15 of `ARCHITECTURE.md`](./ARCHITECTURE.md#15-grpc-api)):
  - `LogoutWebDevice(userId, deviceId)` — only for a device whose platform is `Web`; deletes that
    device's `user_device` and `signal_identity` rows, removes its field from the Redis hash, and
    publishes `user.devices.changed`.
  - `DeleteUser(userId)` — deletes every device of the user, deletes the whole Redis hash, returns
    the removed device ids, and publishes nothing.

  In both cases the signed pre-key and one-time pre-key rows disappear via `ON DELETE CASCADE` from
  `signal_identity`. After that, every "requires a registered device" endpoint reverts to `404` (or
  ⚠️ `500` for `POST /keys/prekeys`), and `POST /keys` works again. A non-Web device can only be
  removed with `DeleteUser`, which removes all of the user's devices.

### 19.3 Storage lifetime

| Data | Lifetime |
|---|---|
| `signal_identity` | Until `LogoutWebDevice` or `DeleteUser` deletes it |
| `user_device` | Until `LogoutWebDevice` or `DeleteUser` deletes it |
| `signal_signed_prekey` | Rows are never deleted by the API; superseded keys stay with `is_active = FALSE` and a `deactivated_at` timestamp. `expires_at` is nullable and **never written**. Cascade-deleted with the identity |
| `signal_one_time_prekey` | Consumed keys stay with `is_used = TRUE, used_at = <ts>`; cascade-deleted with the identity |
| Redis `user:{userId}:devices` | TTL from `redis.user_devices_ttl` (`960h` = 40 days in the shipped YAML), reset on every successful `POST /keys` for any of the user's devices |

---
---

# Part IV — Integration guidance

## 20. End-to-end client flows

### 20.1 First install — register a device

```mermaid
sequenceDiagram
    participant App as Client app
    participant KS as signal-keys-service
    App->>App: generate identity key pair (long-lived)
    App->>App: generate signed pre-key (id = 1) and sign it with the identity key
    App->>App: generate 100–150 one-time pre-keys (ids 1..n)
    App->>App: persist all private halves and the id counters locally
    App->>KS: POST /api/signal/v1/keys (public halves + device metadata)
    KS-->>App: 200 (empty)
    App->>App: mark the device registered; store nextSpkId = 2, nextOpkId = n+1
```

Failure handling: any `400` is a client bug — the payload never becomes valid by retrying. A `500`
means the outcome is unknown: check with `GET /keys/count` before resending, because a retry after
a committed registration returns `409` or `500`. A `409` means the device is already registered;
to start over, the device has to be removed through the gRPC `LogoutWebDevice` (Web) or
`DeleteUser` call by the owning backend service.

### 20.2 Starting a session with a peer

```mermaid
sequenceDiagram
    participant A as Alice's device
    participant KS as signal-keys-service
    A->>KS: GET /keys/bundle/{bobUserId}?deviceId={bobDeviceId}
    alt 200 with a one-time pre-key
        KS-->>A: identity + SPK + 1 OPK
        A->>A: X3DH with the one-time key (strongest)
    else 200 with an empty array
        KS-->>A: identity + SPK, oneTimePreKeys = []
        A->>A: X3DH without a one-time key (accepted, weaker initial forward secrecy)
    else 404
        KS-->>A: 404
        A->>A: peer device unreachable — do not retry in a loop
    end
```

Repeat once per **recipient device**: there is no endpoint that returns bundles for all of a user's
devices at once. Obtain the device list from the platform's device-inventory channel (the Redis cache
this service populates, exposed by other services), not from this API.

### 20.3 Keeping the one-time pool healthy

```mermaid
sequenceDiagram
    participant App as Client app
    participant KS as signal-keys-service
    participant K as Kafka → push service
    Note over K,App: reactive path
    K-->>App: key_bundle.opk.low (remaining < 10)
    Note over App,KS: proactive path
    App->>KS: GET /keys/count
    KS-->>App: {"count": 7}
    alt count below the client's own threshold
        App->>App: generate the next 100 keys using the persisted id counter
        App->>KS: POST /keys/prekeys (≤ 100 items, brand-new ids)
        KS-->>App: 200
        App->>App: advance the persisted counter only after 200
    end
```

Do not derive the next id from `count` — consumed keys are retained, so the count is not the highest
issued id. Always use a persisted counter.

### 20.4 Rotating the signed pre-key

```mermaid
sequenceDiagram
    participant App as Client app
    participant KS as signal-keys-service
    App->>App: every 24–48h, generate a new signed pre-key with id = nextSpkId
    App->>KS: PUT /keys/signed-prekey
    alt 200
        KS-->>App: rotated
        App->>App: nextSpkId++, keep the previous private key for late messages
    else 409
        KS-->>App: conflict — another rotation won
        App->>App: back off, re-read peer-visible state, retry at most once
    else 404
        KS-->>App: device not registered
        App->>App: fall back to the full registration flow (§20.1)
    end
```

Keep the previous signed pre-key's private half for a grace period: peers may have fetched the old
key moments before rotation.

---

## 21. Consistency, concurrency & races

### 21.1 Read routing

| Path | Pool | Consequence |
|---|---|---|
| Everything inside a unit of work (`POST /keys`, `GET /keys/:userId/:deviceId`, `GET /keys/bundle`, `PUT /keys/signed-prekey`) | **primary**, inside a transaction | Read-your-writes holds |
| `GET /keys/count` | **replica** | ⚠️ May lag behind a just-completed `POST /keys/prekeys` |
| The low-pool check after a bundle read | **replica** | The `key_bundle.opk.low` event can be slightly late or spurious |
| `COPY` in `POST /keys/prekeys` | **primary** | — |

### 21.2 Concurrent scenarios

| Scenario | Behaviour |
|---|---|
| Two senders fetch the same peer's bundle simultaneously | Each receives a **different** one-time pre-key. `FOR UPDATE SKIP LOCKED` prevents both blocking and double-issuance |
| A bundle read races with the peer's first registration (`POST /keys`) | The reader either sees no device (`404`) or the full new state — the writer's transaction is atomic |
| Two first registrations of the same device at once | One commits, the other hits the partial unique index and gets `409` (or `500` if both used the same `signedPreKey.id`) |
| Two rotations of the same device at once | One commits, the other hits the partial unique index and gets `409` |
| A bundle read races with the peer's device removal (gRPC `LogoutWebDevice` / `DeleteUser`) | The reader either gets the old bundle or `404`. A key handed out just before the removal becomes unusable |
| Replenish races with a bundle read | Independent — the new keys simply become available |
| Two identical replenish requests in flight | One succeeds, the other hits the primary key and gets ⚠️ `500` |

### 21.3 Non-transactional tails

Two effects sit outside the database transaction and can therefore diverge from it:

1. **The Redis device cache** in `POST /keys`. If the hash rebuild fails, the client sees `500` while
   the database is fully updated. The cache self-heals on the next successful registration of any of
   that user's devices (which rewrites the whole hash from Postgres), or via the gRPC
   `CacheUserDevices` call.
2. **Kafka publishes** in `POST /keys` and `GET /keys/bundle`. These are fire-and-forget: a failed
   publish is logged and silently dropped, and the HTTP response is unaffected. There is no outbox
   and no delivery guarantee — treat both events as best-effort hints, never as a source of truth.

---

## 22. Pitfalls & non-obvious behaviour

A checklist of everything in this API that has surprised someone. Each item links to the section with
the full story.

| # | Pitfall | Section |
|---|---|---|
| 1 | Error responses have **no body** — you cannot tell which field was wrong | [§2.3](#23-response-body-shapes) |
| 2 | `X-Platform-Id` is required on **every** endpoint even when ignored; `X-User-Role` is required everywhere and only §14 uses it for authorization | [§3.2](#32-the-identity-headers) |
| 3 | Unknown JSON fields are **fatal**; a client cannot send fields ahead of the server | [§2.6](#26-strict-json-decoding) |
| 4 | `GET /keys/bundle` **mutates state** and must never be auto-retried or cached | [§12](#12-get-apisignalv1keysbundleuserid--consume-a-key-bundle) |
| 5 | `deviceId` on the bundle endpoint is a **query** parameter, not a path segment | [§12](#12-get-apisignalv1keysbundleuserid--consume-a-key-bundle) |
| 6 | Reusing any key id produces `500`, not `409` | [§15.3](#153-cross-field-and-stateful-rules) |
| 7 | `POST /keys/prekeys` on an unregistered device produces `500`, not `404` | [§11](#11-post-apisignalv1keysprekeys--replenish-one-time-pre-keys) |
| 8 | `POST /keys` on an already-registered device fails (`409` or `500`); there is no REST way to re-register | [§8](#8-post-apisignalv1keys--register-device) |
| 9 | A Redis failure after a committed registration returns `500` even though the write succeeded | [§8](#8-post-apisignalv1keys--register-device) |
| 10 | Only Web devices can be removed individually (`LogoutWebDevice`); other devices only via `DeleteUser`, which removes all of the user's devices | [§19.2](#192-device-lifecycle) |
| 11 | `GET /keys/count` reads the replica and can lag | [§21.1](#211-read-routing) |
| 12 | `GET /keys/count` is the only endpoint without the response envelope | [§9](#9-get-apisignalv1keyscount--remaining-one-time-pre-keys) |
| 13 | The one-time pre-key cap differs per endpoint: 150 on register, 100 on replenish | [§15.2](#152-body-fields) |
| 14 | `GET /keys/bundle` has **no authorization check** — any caller can drain any device's pool | [§3.3](#33-authorization-rules) |
| 15 | Signatures are size-checked but **never cryptographically verified** | [§8](#8-post-apisignalv1keys--register-device) |
| 16 | A wrong HTTP method returns `404`, never `405` | [§2.7](#27-unmatched-routes-and-methods) |
| 17 | `/health` ignores Redis and Kafka, so `200` does not mean fully functional | [§7](#7-get-health) |
| 18 | `expires_at` on signed pre-keys is never written and never enforced | [§19.3](#193-storage-lifetime) |
| 19 | An empty `oneTimePreKeys` array in a bundle is normal, not an error | [§12](#12-get-apisignalv1keysbundleuserid--consume-a-key-bundle) |
| 20 | `0` is rejected for every id and for `registrationId`, because Go cannot distinguish it from an absent field | [§5.5](#55-nullability) |
| 21 | `X-Client-IP` is optional and never causes an error; a blank value stores no `location`, while a non-blank value still stores `ipAddress` even when GeoIP fails | [§8](#8-post-apisignalv1keys--register-device) |
| 22 | `PUT /devices/display-name` is **`user.mobile` only** — `user.web` gets `403` | [§14](#14-put-apisignalv1devicesdisplay-name--update-device-display-name) |
| 23 | Display-name target is body `deviceId`, not `X-Device-ID`; registration never sets or clears the label | [§14](#14-put-apisignalv1devicesdisplay-name--update-device-display-name) |
| 24 | `GET /keys/count` and `PUT /devices/display-name` both use Shape B (bare JSON), not the envelope | [§2.3](#23-response-body-shapes) |

---

## 23. curl cookbook

Set these once:

```bash
BASE=http://localhost   # append :{server.internal_port} — e.g. :8091 for develop, :7091 for local
UID_=01H8XK2P9Q3R4S5T6U7V8W9XYZ
DEV=iphone-15-pro-a1b2c3
PEER=01HBOBQZ8V1MN4KPQ7RS2TU3VW
PEER_DEV=pixel-8-x9y8z7
AUTH=(-H "X-User-ID: $UID_" -H "X-User-Role: user.mobile" -H "X-Device-ID: $DEV" -H "X-Platform-Id: IOS")
```

**Health**

```bash
curl -i "$BASE/health"
```

**Register a device**

```bash
curl -i -X POST "$BASE/api/signal/v1/keys" \
  "${AUTH[@]}" \
  -H 'X-Client-IP: 203.0.113.42' \
  -H 'Content-Type: application/json' \
  -d '{
    "registrationId": 12345,
    "identityPublicKey": "BWifamJzhMfcstzBSH5UAiPne9+dzQ2L6KMm7aZbDOmk",
    "signedPreKey": {
      "id": 7,
      "publicKey": "BYggaWrFri0wiT7hJbVJkcId2+7XK259mRuhi32wG92H",
      "signature": "vqL+iwEPZkMTEPj723ZUSw5N+D1QQrw8n7fHjYhVjL9EomgAnSzFjqPSqjaFNPdHP3eqDcsYjPyLo23OwP79ug=="
    },
    "oneTimePreKeys": [
      { "id": 1, "publicKey": "BeNqmCJFFPoBmQoP7g0zqEyFX5MulOJe51pZvNNtH6vc" },
      { "id": 2, "publicKey": "BTES641UL4unY7XXKvEXcx8WRtcDgfDmQo43ESscFdcG" }
    ],
    "os": "IOS",
    "osVersion": "17.0",
    "screenResolution": "1170x2532",
    "appVersion": "1.4.2"
  }'
```

**Count remaining one-time pre-keys**

```bash
curl -s "${AUTH[@]}" "$BASE/api/signal/v1/keys/count"
# {"count":2}
```

**Fetch a peer's identity and signed pre-key** (must not be your own user id)

```bash
curl -s "${AUTH[@]}" "$BASE/api/signal/v1/keys/$PEER/$PEER_DEV"
```

**Consume a peer's bundle** — remember `deviceId` is a query parameter

```bash
curl -s "${AUTH[@]}" "$BASE/api/signal/v1/keys/bundle/$PEER?deviceId=$PEER_DEV"
```

**Replenish the pool** (ids must be new)

```bash
curl -i -X POST "$BASE/api/signal/v1/keys/prekeys" \
  "${AUTH[@]}" \
  -H 'Content-Type: application/json' \
  -d '{
    "oneTimePreKeys": [
      { "id": 151, "publicKey": "BeNqmCJFFPoBmQoP7g0zqEyFX5MulOJe51pZvNNtH6vc" },
      { "id": 152, "publicKey": "BTES641UL4unY7XXKvEXcx8WRtcDgfDmQo43ESscFdcG" }
    ]
  }'
```

**Rotate the signed pre-key** (`id` must be new)

```bash
curl -s -X PUT "$BASE/api/signal/v1/keys/signed-prekey" \
  "${AUTH[@]}" \
  -H 'Content-Type: application/json' \
  -d '{
    "id": 8,
    "publicKey": "BXty9SvaEQ3+CR1zRx5ZJg537jxxzRaKHyujdDB9plwN",
    "signature": "vKhMvrtgqtpZXMHsLfOOCF7wZlAHjk7iobmZITJOQVbQhqx10wj5gdy1VPd9jc69Og2pqEEDqcCAmHPTw6Ogpw=="
  }'
# {"data":null,"responseCode":200,"message":"Signed prekey rotated"}
```

**Update a device display name** (`user.mobile` only; target is body `deviceId`)

```bash
curl -s -X PUT "$BASE/api/signal/v1/devices/display-name" \
  "${AUTH[@]}" \
  -H 'Content-Type: application/json' \
  -d '{"deviceId":"'"$DEV"'","displayName":"My Phone"}'
# {"deviceId":"iphone-15-pro-a1b2c3","displayName":"My Phone"}
```

**Reproduce common failures**

```bash
# 401 — missing X-Platform-Id
curl -i -H "X-User-ID: $UID_" -H "X-User-Role: user.mobile" -H "X-Device-ID: $DEV" "$BASE/api/signal/v1/keys/count"

# 403 — self-fetch through the peer endpoint
curl -i "${AUTH[@]}" "$BASE/api/signal/v1/keys/$UID_/$DEV"

# 403 — display-name from a web role
curl -i -X PUT "$BASE/api/signal/v1/devices/display-name" \
  -H "X-User-ID: $UID_" -H "X-User-Role: user.web" -H "X-Device-ID: $DEV" -H "X-Platform-Id: Web" \
  -H 'Content-Type: application/json' \
  -d '{"deviceId":"'"$DEV"'","displayName":"Nope"}'

# 400 — bundle without the deviceId query parameter
curl -i "${AUTH[@]}" "$BASE/api/signal/v1/keys/bundle/$PEER"

# 400 — unknown field in the body
curl -i -X PUT "$BASE/api/signal/v1/keys/signed-prekey" "${AUTH[@]}" \
  -H 'Content-Type: application/json' \
  -d '{"id":9,"publicKey":"BXty9SvaEQ3+CR1zRx5ZJg537jxxzRaKHyujdDB9plwN","signature":"vKhMvrtgqtpZXMHsLfOOCF7wZlAHjk7iobmZITJOQVbQhqx10wj5gdy1VPd9jc69Og2pqEEDqcCAmHPTw6Ogpw==","extra":true}'

# 404 — unknown peer
curl -i "${AUTH[@]}" "$BASE/api/signal/v1/keys/no-such-user/no-such-device"

# 404 — display-name for a device the user does not own
curl -i -X PUT "$BASE/api/signal/v1/devices/display-name" "${AUTH[@]}" \
  -H 'Content-Type: application/json' \
  -d '{"deviceId":"no-such-device","displayName":"Ghost"}'
```
