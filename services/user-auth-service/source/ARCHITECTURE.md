# User Auth Service — Architecture Documentation

> This document describes the architecture of the `user-auth-service` microservice. It is derived
> strictly from the service source code, configuration, container, and CI/CD definitions. Items
> that could not be determined from the code are listed under **Open Questions / TODO**.

---

## 1. Service Overview

**Service name:** `user-auth-service`

The `user-auth-service` is the authentication and session-management microservice of the messenger
platform's user-management group. Its core responsibility is to authenticate end users and to issue
and manage their sessions (as JWT access/refresh token pairs). It supports two authentication
flows: a one-time-password (OTP) flow for mobile clients and a secure QR pairing flow for
web clients. It persists user records, refresh-token sessions and their rotation families, caches
ephemeral authentication state (OTP codes, QR pairing tokens, anonymous tokens, refresh replay
maps, device-bootstrap grants, a job lock), and emits domain events for downstream consumers (SMS
delivery, user creation, and cross-service session logout).

**Role within the overall system:** The service is the authority for user identity and session
lifecycle. It exposes inbound HTTP/REST endpoints for clients (typically fronted by an upstream
gateway). The device registry is **not** owned here: it lives in `signal-keys-service`, which this
service calls synchronously over **gRPC** (`UserDeviceService`) to count, log out, and wipe a
user's devices. All other cross-service communication is asynchronous via Kafka. End-user
authorization context (`X-User-ID`, `X-User-Role`, `X-Device-ID`) is supplied to it by an upstream
gateway on protected routes.

---

## 2. Tech Stack

| Category | Technology | Version |
|----------|------------|---------|
| Language / Runtime | Go | 1.25.0 |
| HTTP Web Framework | `github.com/gin-gonic/gin` | v1.10.1 |
| Database Driver | `github.com/jackc/pgx/v5` (PostgreSQL; pgx native + pgxpool) | v5.10.0 |
| Cache Client | `github.com/redis/go-redis/v9` (Redis) | v9.21.0 |
| Message Broker Client | `github.com/IBM/sarama` (Apache Kafka) | v1.60.0 |
| RPC Client | `google.golang.org/grpc` + `google.golang.org/protobuf` | v1.82.1 / v1.36.11 |
| Authentication Tokens | `github.com/golang-jwt/jwt/v5` | v5.3.0 |
| Configuration | YAML (`config/config.{env}.yaml`, `gopkg.in/yaml.v3`) + Vault via `github.com/matfagroup/confkit` | confkit v1.1.0 |
| Validation | `github.com/go-playground/validator/v10` | v10.27.0 |
| Logging / Observability | `log/slog` + `github.com/matfagroup/otelkit` (`logkit`, `httpkit`, `rediskit`, `kafkakit`) | otelkit v1.1.0 |
| OpenTelemetry | `go.opentelemetry.io/otel` (+ OTLP exporters via otelkit, `otelhttp`) | v1.44.1 pre-release pseudo-version |
| Identifiers | `github.com/google/uuid` | v1.6.0 |
| Migrations | `github.com/golang-migrate/migrate/v4` | v4.19.1 |
| Testing | `github.com/stretchr/testify` + `github.com/alicebob/miniredis/v2` | v1.11.1 / v2.34.0 |

**Data stores / infrastructure:** PostgreSQL (primary persistence; dual Primary/Replica pools),
Redis (cache / ephemeral state / job lock), Apache Kafka (event streaming: five producer topics,
one consumer topic), and `signal-keys-service` (gRPC, device registry).

---

## 3. Folder Structure

The service follows a **Hexagonal (Ports & Adapters) / Clean Architecture** layout. Domain and
ports have no infrastructure dependencies; adapters and infrastructure implement the ports.

> One exception exists in the code: the application use cases in `usecase/auth` and
> `usecase/tokenlogout` import `internal/infrastructure/messaging/kafka` **only for its topic/action
> string constants** (used in log lines). Publishing still goes through the
> `outbound.EventPublisher` port.

```
user-auth-service/
├── cmd/
│   ├── server/
│   │   └── main.go                  # Load + RevokeSelf, then OTEL / DI / HTTP / Kafka consumer
│   ├── migrate/
│   │   └── main.go                  # golang-migrate CLI (Vault DSN, own login, Primary only)
│   └── configcheck/
│       └── main.go                  # One-shot Vault + YAML verification (prints masked secrets)
├── internal/
│   ├── config/                      # Load, Secrets (Vault tags), Validate, gRPC policy config
│   ├── domain/                      # DOMAIN LAYER — entities, value types, sentinel errors (no deps)
│   │   └── auth/                    #   User, RefreshToken, TokenFamily, Platform, Role, IdentifierType,
│   │                                #   refresh classification (classify.go), coded refresh errors
│   ├── application/                 # APPLICATION LAYER — use cases & DTOs
│   │   ├── dto/                     #   Request/response DTOs, job DTOs
│   │   └── usecase/
│   │       ├── auth/                #   OTP send/verify, check-user, device logout, refresh, token-pair issuer
│   │       ├── qr/                  #   Anon token, pairing, approve, status, complete, web logout
│   │       ├── tokenlogout/         #   Shared local session teardown + Kafka fan-out
│   │       └── job/                 #   Refresh-token cleanup job
│   ├── port/                        # PORTS — interface contracts
│   │   ├── inbound/                 #   Driving interfaces (use case contracts)
│   │   └── outbound/                #   Driven interfaces (repos, caches, crypto, system, gRPC, Kafka)
│   ├── adapter/                     # ADAPTERS — protocol-facing code
│   │   └── http/                    #   Gin handlers, middleware (user/role/device, request id, otel route),
│   │                                #   router, response envelope + cookies
│   ├── infrastructure/              # INFRASTRUCTURE — concrete driven implementations
│   │   ├── persistence/postgres/    #   Dual-pool pgx manager, user / refresh_token / token_family repos, UoW, cleanup SQL
│   │   ├── persistence/redis/       #   OTP, QR, anon, replay, device-bootstrap stores, distributed lock
│   │   ├── messaging/kafka/         #   Event publisher, topic manager, cleanup consumer, topic/action consts
│   │   ├── grpc/                    #   Connection manager, retry, circuit breaker, API-key interceptor,
│   │   │                            #   error mapping, generated stubs (gen/), user_device client
│   │   ├── crypto/                  #   JWTIssuer, AnonTokenIssuer, TokenHasher (SHA-256), successor cipher (AES-256-GCM)
│   │   ├── observability/           #   OTel metric instruments for the refresh flow
│   │   └── system/                  #   ID generator, clock, identifier detector
│   ├── mocks/                       # Shared testify mocks for outbound ports (unit tests)
│   └── bootstrap/                   # COMPOSITION ROOT — DI container & HTTP server wiring
├── proto/
│   └── user_device/v1/user_device.proto  # Client-side contract for signal-keys UserDeviceService
├── config/
│   ├── config.develop.yaml          # Non-secret config for APP_ENV=develop (baked into image)
│   ├── config.qa.yaml               # Non-secret config for APP_ENV=qa (baked into image)
│   └── config.local.yaml            # Local-only; removed from the image
├── migrations/                      # SQL migrations (golang-migrate; applied via cmd/migrate)
├── pkg/                             # Reusable, service-agnostic packages
│   ├── validator/                   #   iran_mobile, auth_email, otp_code, device_id, pairing_token, jwt_token
│   └── idgen/                       #   UUIDv7 user IDs, device IDs, and QR pairing tokens
├── devops/
│   ├── dockerfiles/Dockerfile       #   Multi-stage build; YAML → /app/config/ (local removed)
│   ├── docker-compose.yml           #   Service + migrate job; bootstrap env + Vault secret_id mount
│   ├── .gitlab-ci.yml               #   Stages + includes
│   └── pipes-develop/, pipes-qa/    #   GitLab CI startup + deploy jobs
├── go.mod / go.sum
└── docs/
```

| Layer | Location | Responsibility |
|-------|----------|----------------|
| Domain | `internal/domain` | Pure entities, value types, refresh classification rules, and sentinel errors; no external dependencies. |
| Application | `internal/application` | Use cases orchestrating the domain through ports; DTOs for I/O. |
| Ports | `internal/port` | Inbound (driving) and outbound (driven) interface contracts. |
| Adapters | `internal/adapter` | HTTP (Gin) entry points; translate transport ↔ use case and map errors to status codes. |
| Infrastructure | `internal/infrastructure` | Concrete implementations: PostgreSQL, Redis, Kafka, gRPC, crypto, metrics, system. |
| Bootstrap | `internal/bootstrap` | Dependency-injection container and HTTP server assembly. |

---

## 4. Inbound APIs & Interfaces

The service runs a plain **HTTP/1.1 server** (Go `http.Server`, wrapped by otelkit `httpkit`) on a
**single port** (`:<server.internal_port>`, all interfaces) serving the Gin HTTP stack
(`internal/bootstrap/server.go`). It also runs one Kafka consumer (§4.3). It exposes no gRPC server.

Gin middleware order: `gin.Recovery` → `OtelRoute` (span name / `http.route` from the route
template) → `RequestContext` (echoes or generates `X-Request-ID`, logs every request) →
`ValidationErrorHandler`. Route-level middleware (`ExtractUserID`, `ExtractUserRole`,
`ExtractDeviceID`) is applied per route (§4.1).

### 4.1 HTTP / REST Endpoints

All application routes are prefixed with `/api/auth/v1` (defined in
`internal/adapter/http/router/router.go`). Successful business responses use the envelope
`{ "data": <payload> }` (empty success → `{ "data": {} }`). Errors use `{ "data": {} }`; only
`/token/refresh` adds an `error` object. **`GET /health` is an exception** and returns a flat
health object without the `data` wrapper. Full contract: [`REST_API.md`](./REST_API.md).

Web authentication sets secure cookies named **`accessToken`** and **`refreshToken`**
(`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, `Max-Age` = YAML web access / refresh TTL) via
`internal/adapter/http/response/response.go`.

| Method | Path | Description | Authentication | Input | Output |
|--------|------|-------------|----------------|-------|--------|
| GET | `/health` | Service & dependency health (Redis, PostgreSQL) | None | — | Flat `{ status, uptime, startedAt, timestamp, environment, service, dependencies{redis, postgres} }` (always HTTP 200; `status` is `ok` or `degraded`) |
| POST | `/api/auth/v1/otp/send` | Generate an OTP for an Iranian mobile and publish SMS | None | `{ contact }` (`iran_mobile`) | `{ remainSecond }` when an OTP is still pending; otherwise `{}`. Use-case errors → **409** |
| POST | `/api/auth/v1/otp/verify` | Verify OTP, create/lookup user, wipe old sessions, issue mobile token pair | None | `{ contact, otpCode }` | `{ accessToken, refreshToken }` (`deviceId` is a server-generated UUIDv7 claim in the JWTs). Errors → **400** |
| POST | `/api/auth/v1/check-user` | Check whether a user already exists | Gateway `X-User-ID` | `{ contact }` | `{ exists }` |
| POST | `/api/auth/v1/devices/logout` | Log the user out of one device (via signal-keys) | `X-User-ID` + `X-User-Role` (`user.mobile`) | `{ deviceId }` (UUIDv7) | `{ "data": {} }` |
| POST | `/api/auth/v1/email/change` | Change / set the user's email (unique, normalized) | Gateway `X-User-ID` | `{ email }` (`auth_email`) | `{ email }` (normalized). Duplicate → **409**; missing user → **404** |
| POST | `/api/auth/v1/qr/anon-token` | Issue an anonymous JWT for the QR flow | None | — | `{ tokenPair }` (a single anon JWT) |
| POST | `/api/auth/v1/qr/request` | Request a QR pairing token | None | — | `{ pairingToken }` (UUIDv7) |
| GET | `/api/auth/v1/qr/status` | Poll the status of a pairing token | None | `pairingToken` query (UUIDv7) | `{ status }` (`pending` / `approved` / `expired`) |
| POST | `/api/auth/v1/qr/approve` | Mobile app approves a pending QR pairing | `X-User-ID` + `X-User-Role` (`user.mobile`) | `{ pairingToken }` (UUIDv7) | `{ "data": {} }` |
| POST | `/api/auth/v1/qr/complete` | Complete web login after approval; issue web token pair | None | `{ pairingToken }` (UUIDv7) | Sets `accessToken`/`refreshToken` cookies; `{ id, phoneNumber, deviceId }` (`deviceId` is server-generated UUIDv7) |
| POST | `/api/auth/v1/web/logout` | Log out the current web session (via signal-keys) | `X-User-ID` + `X-Device-ID` (UUIDv7) | — | Clears both cookies; `{ "data": {} }` |
| POST | `/api/auth/v1/token/refresh` | Rotate the refresh token (Web=cookie, Mobile=body; auto-detected) | Refresh token (cookie or body) | — (cookie) / `{ refreshToken }` | Web: sets cookies. Mobile: `{ accessToken, refreshToken }`. Domain failures → **401**, infra → **500** + `Retry-After` |

> **Note on authentication semantics:** Protected HTTP routes rely on the `ExtractUserID` /
> `ExtractUserRole` / `ExtractDeviceID` middleware (`internal/adapter/http/middleware/`).
> `ExtractUserID` rejects a missing or non-UUID `X-User-ID` with **400**; `ExtractDeviceID` rejects
> a missing or non-UUIDv7 `X-Device-ID` with **400**; `ExtractUserRole` only stores the header and
> the handler compares it to `user.mobile` (mismatch → **401**). These headers are expected to be
> injected by a trusted upstream gateway; the service does not itself verify an end-user access
> JWT (`TokenIssuer.ParseAccessToken` exists but no production code path calls it). Exception:
> `/token/refresh` validates the refresh JWT. See **Section 8**.

### 4.2 GraphQL

Not present. The service exposes no GraphQL interface.

### 4.3 Inbound Events / Message Consumers

One Kafka consumer, started only when YAML `kafka.enabled` is true: topic
`user-auth.refresh-token.cleanup`, consumer group `user-auth-service.refresh-token-cleanup`
(`internal/infrastructure/messaging/kafka/refresh_token_cleanup_consumer.go`). Initial offset is
**newest**. Each dispatch runs `RefreshTokenCleanupUseCase` and always publishes an outcome to
`job.execution.reported`. If publishing that report fails, the offset is **not** committed so the
dispatch is retried. Unparseable payloads and messages whose `action` is neither empty nor
`refresh-token-cleanup` are skipped. Full topic/payload catalog: [`KAFKA_TOPICS.md`](./KAFKA_TOPICS.md).

---

## 5. Outbound Communication

| Destination | Purpose | Type | Protocol | Event / Topic / RPC / Store |
|-------------|---------|------|----------|------------------------------|
| Kafka | Dispatch OTP for SMS delivery | Asynchronous | Kafka producer | Topic `send-sms` |
| Kafka | Ask downstream services to log out specific devices | Asynchronous | Kafka producer | Topic `user.sessions.logout_requested` |
| Kafka | Notify downstream that a user's sessions were force-logged-out | Asynchronous | Kafka producer | Topic `user.logged_out` |
| Kafka | Notify downstream that a new user was created | Asynchronous | Kafka producer | Topic `user.created` |
| Kafka | Report refresh-token cleanup job outcome | Asynchronous | Kafka producer | Topic `job.execution.reported` |
| `signal-keys-service` | Count / log out / wipe a user's devices | **Synchronous** | gRPC (HTTP/2, plaintext) | `signalkeys.userdevice.v1.UserDeviceService`: `CountUserDevices`, `LogoutWebDevice`, `DeleteUser` |
| PostgreSQL | Persist users, refresh tokens, and token families | Synchronous | PostgreSQL wire protocol (pgx) | Tables: `users`, `refresh_tokens`, `refresh_token_families` |
| Redis | OTP, QR, anon, replay, device bootstrap, cleanup lock | Synchronous | Redis (RESP) | See §6.2 key prefixes |

The service makes **no synchronous REST calls** to other microservices. Its only synchronous
service-to-service dependency is the gRPC client to `signal-keys-service` (§5.2).

When `kafka.enabled` is false in YAML, the event publisher is a no-op (`IsEnabled() == false`),
topics are not ensured, and the cleanup consumer is not started; use cases still run but skip
Kafka fan-out.

### 5.1 Published Event Schemas

Canonical topic names, actions, and `data` fields: [`KAFKA_TOPICS.md`](./KAFKA_TOPICS.md).

All events are produced via `internal/infrastructure/messaging/kafka/event_publisher.go` using one
Sarama **SyncProducer per topic** (`RequiredAcks=WaitForAll`, Sarama retry max 3, Snappy
compression, hash partitioner, SASL/PLAIN when Kafka username and password are set). Each publish
is additionally retried by the application up to 3 times with a linear 1s/2s/3s sleep. Every
message carries the JSON fields `id` (`msg_<unix-nanos>`), `action`, `data`, `timestamp`, and
`metadata`, plus Kafka headers `action`, `timestamp`, and one header per metadata entry.

User-facing use cases publish in a background goroutine with a detached context
(`context.WithoutCancel` + 10s timeout) and panic recovery, so request cancellation does not drop
events and a publish failure is only logged — it never fails the HTTP request.

At startup (`kafka.InitKafka`, when Kafka is enabled) a cluster admin ensures five topics exist:
`user.sessions.logout_requested`, `user.logged_out`, `user.created`,
`user-auth.refresh-token.cleanup`, and `job.execution.reported` (partitions = YAML
`kafka.topic_partitions` or 3, replication = YAML `kafka.replication_factor` or 1, retention 7
days, `cleanup.policy=delete`). **`send-sms` is not ensured.** A failure here aborts startup.

Wire constants live in `internal/infrastructure/messaging/kafka/topic.go`.

**Topic `send-sms`** — emitted by `SendOTPUseCase` for a newly generated OTP **only when YAML
`auth.otp_random_enabled` is true** (fixed-code mode skips SMS). Partition key is the message `id`
(`action` = `OTP` = `domauth.SMSTypeOTP`):

```json
{
  "id": "msg_<nanos>",
  "action": "OTP",
  "data": { "mobile": "<string>", "smsType": "OTP", "message": "<6-digit code>" },
  "timestamp": "<RFC3339>",
  "metadata": { "service": "user-auth", "version": "1.0" }
}
```

**Topic `user.sessions.logout_requested`** — emitted by `tokenlogout.TokenLogoutCleaner` after the
local refresh tokens were deleted (keyed by `userId`). `CleanupWebDevice` sends the single logged-out
device; `CleanupAllSessions` sends the device ids returned by signal-keys `DeleteUser` and skips the
event when that list is empty:

```json
{
  "id": "msg_<nanos>",
  "action": "session-logout-requested",
  "data": { "userId": "<string>", "devices": ["<deviceId>", "..."] },
  "timestamp": "<RFC3339>",
  "metadata": { "service": "user-auth", "version": "1.0" }
}
```

**Topic `user.logged_out`** — emitted by `TokenLogoutCleaner.CleanupAllSessions`, i.e. when an
existing user re-authenticates through OTP verify and all prior sessions are force-logged-out
(keyed by `userId`). It is published after the local cleanup succeeds, even if the user had no
sessions. No other path emits it:

```json
{
  "id": "msg_<nanos>",
  "action": "user-logged_out",
  "data": { "userId": "<string>" },
  "timestamp": "<RFC3339>",
  "metadata": { "service": "user-auth", "version": "1.0" }
}
```

**Topic `user.created`** — emitted when a new user is created during OTP verification (keyed by
`userId`; `email` is empty for mobile sign-ups):

```json
{
  "id": "msg_<nanos>",
  "action": "user-created",
  "data": { "userId": "<string>", "email": "<string>", "phoneNumber": "<string>" },
  "timestamp": "<RFC3339>",
  "metadata": { "service": "user-auth", "version": "1.0" }
}
```

**Topic `job.execution.reported`** — emitted by the cleanup consumer (§4.3), keyed by `jobId`, with
`metadata.execution_id`. Payload: [`KAFKA_TOPICS.md`](./KAFKA_TOPICS.md).

### 5.2 gRPC client — `signal-keys-service` (`UserDeviceService`)

Contract: `proto/user_device/v1/user_device.proto` (package `signalkeys.userdevice.v1`; generated
code in `internal/infrastructure/grpc/gen/user_device/v1`). The proto declares only the three RPCs
this service uses.

| RPC | Request → Response | Called by | Purpose in this service |
|-----|--------------------|-----------|--------------------------|
| `CountUserDevices` | `{ user_id }` → `{ count }` | `ApproveSecureQRUseCase` | Secondary-device limit: `count − 1` (clamped at 0) is compared with `auth.qr_max_secondary_devices` |
| `LogoutWebDevice` | `{ user_id, device_id }` → `{}` | `WebLogoutUseCase`, `DeviceSessionLogoutUseCase` | Remove one device remotely before local token cleanup; `NOT_FOUND` → HTTP 404 |
| `DeleteUser` | `{ user_id }` → `{ device_ids[] }` | `VerifyOTPUseCase` (existing user only) | Wipe all of the user's devices; the returned ids feed `user.sessions.logout_requested`. `NOT_FOUND` is treated as "no devices" |

Layers (all in `internal/infrastructure/grpc/`):

- **Port** `outbound.UserDevice` (`internal/port/outbound/user_device.go`) exposes plain Go types.
  Errors wrap the sentinels in `outbound/grpc_errors.go` (`ErrGRPCNotFound`, `ErrGRPCUnavailable`,
  `ErrGRPCTimeout`, `ErrGRPCInternal`, …) via `grpcinfra.MapError`, so use cases branch with
  `errors.Is` without importing gRPC.
- **Client** `client/user_device`: validates non-empty ids, applies YAML
  `grpc.user_device.timeout` (5s in all environments) when the caller has no deadline, calls the
  stub, maps errors.
- **Connection manager** `manager`: one lazily created `*grpc.ClientConn` per downstream
  (`grpc.NewClient`, keepalive from YAML, user agent `user-auth-service/user_device`). Only
  `insecure: true` is supported; TLS returns an error ("not implemented yet"). Closed during
  shutdown.
- **Interceptor chain (outer → inner):** circuit breaker → retry → API key.
  - *Breaker* (`breaker/`): YAML `grpc.resilience.breaker` (failure/success thresholds, open
    timeout, half-open max requests, trip codes).
  - *Retry* (`retry/`): YAML `grpc.resilience.retry` (max attempts, exponential backoff with
    `full` / `decorrelated` / `none` jitter, retryable codes, per-attempt timeout). A call is
    retried only when its code is retryable **and** the method is idempotent (all three RPCs are
    listed in `method/idempotency.go`) or the code is `UNAVAILABLE`. With `per_attempt_timeout: 0s`
    the client timeout bounds all attempts together.
  - *API key* (`interceptor/`): adds `x-api-key` from Vault `self/grpc:USER_DEVICE_GRPC_API_KEY`;
    an empty key disables the header.

Peer address: YAML `grpc.user_device.host:port` (`signal-keys-service:8090` in develop/qa,
`localhost:8090` in local).

---

## 6. Data Model

### 6.1 Persistent Entities (PostgreSQL)

Domain models (`auth.User`, `auth.RefreshToken`, `auth.TokenFamily`) are plain Go structs with no
ORM tags; the repositories map columns explicitly through SQL
(`internal/infrastructure/persistence/postgres/sql.go`). User IDs, device IDs and QR pairing tokens
are application-generated UUIDv7 strings (`pkg/idgen`); token family ids and refresh `jti`s are
random UUIDs. All identifiers are stored as `TEXT`.

Device ids are generated by this service at login (OTP verify, QR complete) and only stored inside
refresh-token rows and token families; the device registry itself lives in `signal-keys-service`.
Device-logout endpoints receive a `deviceId` from the client / gateway.

Postgres is configured as a **dual Primary/Replica** topology
(`internal/infrastructure/persistence/postgres/manager.go`):

- `Exec` and every transaction (`WithTx`, used by `RefreshTokenUnitOfWork`) → **Primary**.
- `QueryRow` outside a transaction → **Replica**. This covers the user lookups (`GetByID`,
  `GetByPhone`, `GetByEmail`) and the cleanup-job count queries.
- Per-query and per-transaction default timeouts come from YAML
  (`postgres.default_query_timeout`, `postgres.default_transaction_timeout`).

**Table `users`** (`internal/domain/auth/user.go`, migration `000001_users`)

| Column | Type | Notes |
|--------|------|-------|
| `user_id` | `TEXT` | **Primary key** |
| `email` | `TEXT` | Nullable; partial `UNIQUE` index (`WHERE email IS NOT NULL`) |
| `phone_number` | `TEXT` | Nullable; partial `UNIQUE` index (`WHERE phone_number IS NOT NULL`) |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` | Set on creation |
| `updated_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` | Maintained by `update_updated_at_column()` trigger; also touched on every OTP re-login |
| `is_active` | `BOOLEAN NOT NULL DEFAULT TRUE` | Account active flag |

**Table `refresh_tokens`** (`internal/domain/auth/refresh_token.go`, migration `000003_refresh_tokens`)

| Column | Type | Notes |
|--------|------|-------|
| `token_hash` | `TEXT` | **Primary key** — SHA-256 hex of the raw refresh JWT (never the token itself) |
| `jti` | `TEXT` | JWT `jti` (session id). Partial unique index `WHERE jti IS NOT NULL` (migration `000005_refresh_token_jti`) |
| `user_id` | `TEXT NOT NULL` | **Foreign key** → `users.user_id` (`ON DELETE CASCADE`); indexed |
| `expires_at` | `TIMESTAMPTZ NOT NULL` | Absolute expiry |
| `device_id` | `TEXT NOT NULL` | Server-generated UUIDv7 from login, inherited on rotation; part of partial `(user_id, device_id)` index where `is_active` |
| `display_name` | `TEXT` | Nullable display label (the phone number) |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` | Set on creation |
| `revoked_at` | `TIMESTAMPTZ` | Set on rotation and on family revocation |
| `platform` | `TEXT` | `Android` or `Web` |
| `role` | `TEXT` | `user.mobile` or `user.web` |
| `is_active` | `BOOLEAN NOT NULL DEFAULT TRUE` | Soft-revoke flag |
| `replaced_by_jti` | `TEXT` | JTI of the token that replaced this row (migration `000006`) |
| `successor_token_enc` | `BYTEA` | AES-256-GCM sealed successor refresh JWT for durable grace (migration `000006`) |
| `successor_key_id` | `TEXT` | Key id used to seal the successor (migration `000006`) |
| `superseded_at` | `TIMESTAMPTZ` | Set on rotation only (distinguishes rotation from other revocation); indexed by `000007` |
| `generation` | `INTEGER NOT NULL DEFAULT 0` | Rotation generation within a family |
| `family_id` | `TEXT` | Nullable FK → `refresh_token_families.family_id` (migration `000008`); indexed by `000009` |

**Table `refresh_token_families`** (migration `000008_refresh_token_families`)

| Column | Type | Notes |
|--------|------|-------|
| `family_id` | `TEXT` | **Primary key** |
| `user_id` | `TEXT NOT NULL` | Owner; indexed. **No** foreign key to `users` |
| `device_id` | `TEXT NOT NULL` | Device of the login chain; composite index with `user_id` |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` | Absolute family age starts here |
| `revoked_at` | `TIMESTAMPTZ` | Set on logout or reuse/theft detection |
| `revoked_reason` | `TEXT` | `logout_all`, `logout_device`, `head_gap`, `abuse_threshold`, `device_mismatch` |
| `abuse_count` | `INTEGER NOT NULL DEFAULT 0` | Stale-with-gap-1 counter under family policy |

**Repository query semantics (important):**

| Method | Behaviour |
|--------|-----------|
| `RefreshTokenRepository.GetByJTIForUpdate` | `SELECT … FOR UPDATE` by `jti`; **no** `is_active` / expiry filter (rotation lookup) |
| `RefreshTokenRepository.Supersede` | Soft retire on rotation: `revoked_at` + `superseded_at` + `replaced_by_jti` + sealed successor |
| `RefreshTokenRepository.DeleteAllByUserID` | Hard delete all refresh rows for a user (OTP re-login) |
| `RefreshTokenRepository.DeleteByUserIDAndDeviceID` | Hard delete all refresh rows for one device (device / web logout) |
| `TokenFamilyRepository.RevokeAllByUserID` / `RevokeByUserIDAndDeviceID` | Mark not-yet-revoked families revoked with a reason (logout paths) |
| `TokenFamilyRepository.Revoke` | Reuse detection: deactivate the family's live token rows, then revoke the family row |

Logout paths run the token delete and the family revoke as **two separate statements on Primary**,
not in one transaction.

**Schema & indexes** (`migrations/`, golang-migrate): applied externally via `cmd/migrate` (and the
`migrate` binary in the Docker image) against the **Primary** DSN — not at service startup.
Migration files present: `000001`, `000003`, `000005`–`000009`. There is no `000002_*` and no
`000004_*` file. `000003_refresh_tokens` also runs `DROP TABLE IF EXISTS sessions` (legacy table).
`000007` and `000009` each contain a single `CREATE INDEX CONCURRENTLY` statement. No migration in
the repository creates or drops a `user_devices` table.

### 6.2 Ephemeral State (Redis)

These structures are cache/TTL-scoped and are not part of the persistent ERD.

| Key | Value | Purpose | TTL source |
|-----|-------|---------|-----------|
| `auth:otp:<identifierType>:<contact>` | OTP code | Pending OTP; existence blocks re-issue | YAML `auth.otp_expire_seconds` (120) |
| `auth:secure_qr_token:<pairingToken>` | JSON `{ status, userId }` | QR pairing state; TTL is reset on approve | YAML `auth.qr_expire_seconds` (200) |
| `auth:anon_token:<token>` | `"valid"` | Anonymous-token marker (written only; never read by this service) | YAML `auth.anon_token_expire_minutes` (3) |
| `auth:refresh_token:replay:<jti>` | Successor refresh JWT | Maps a superseded refresh `jti` → newly issued raw refresh JWT (idempotent retry; non-destructive `GET`) | YAML `auth.refresh_replay_cache_ttl_seconds` (604800 = 7d) |
| `sync:device:bootstrap:allow:<deviceId>` | `"1"` | Marks a freshly paired web device as allowed to bootstrap (written only; never read by this service) | YAML `auth.device_bootstrap_ttl_seconds` (600) |
| `auth:lock:refresh-token-cleanup` | `"1"` | `SETNX` lock preventing overlapping cleanup runs; deleted when the run ends | YAML `auth.refresh_token_cleanup_lock_ttl_seconds` (90) |

Values in parentheses are the current develop / qa / local YAML values.

### 6.3 Entity-Relationship Diagram

```mermaid
erDiagram
    USER ||--o{ REFRESH_TOKEN : "has (FK, cascade)"
    USER ||--o{ REFRESH_TOKEN_FAMILY : "owns (logical, no FK)"
    REFRESH_TOKEN_FAMILY ||--o{ REFRESH_TOKEN : "chains (FK)"

    USER {
        string  userId PK
        string  email UK
        string  phoneNumber UK
        time    createdAt
        time    updatedAt
        bool    isActive
    }

    REFRESH_TOKEN {
        string  tokenHash PK
        string  jti UK
        string  userId FK
        string  deviceId
        string  familyId FK
        time    expiresAt
        time    createdAt
        time    revokedAt
        time    supersededAt
        bool    isActive
        string  platform
        string  role
        string  displayName
        string  replacedByJti
        string  successorKeyId
        int     generation
    }

    REFRESH_TOKEN_FAMILY {
        string  familyId PK
        string  userId
        string  deviceId
        time    createdAt
        time    revokedAt
        string  revokedReason
        int     abuseCount
    }
```

---

## 7. Configuration

The service never reads a `.env` file. Configuration has two sources:

1. **YAML** (non-secrets) — one file per environment under `config/config.{env}.yaml` in the repository. The container image copies every `config.*.yaml` into `/app/config/` and then deletes `config.local.yaml`. `Load` searches only `./config/` and logs the absolute path that resolved.
2. **Vault via confkit** — **25** string secret fields from **seven** paths (`shared/postgres|redis|kafka|otel`, `self/jwt`, `self/auth`, `self/grpc`), resolved once at startup (`internal/config/secrets.go`). The AppRole token is revoked (`RevokeSelf`) and the client closed **before** the DI container is built. Only `*config.Config` enters the graph.

After secrets load, `GRPCConfig.ApplyResilience` copies the shared `grpc.resilience` retry/breaker
policies onto `grpc.user_device` and injects the gRPC API key, then `Config.Validate` runs.

Outside `APP_ENV=local` the process **cannot start without Vault**. There is no env fallback for Vault keys in non-local modes.

### 7.1 Bootstrap (process environment)

| Variable | Required | Notes |
|----------|----------|-------|
| `APP_ENV` | yes | Selects `config.{env}.yaml`; must equal `identity.environment` |
| `CONFKIT_SERVICE` | yes | Must equal `identity.service_name` |
| `VAULT_ADDR` | yes (non-local) | e.g. `http://vault:8200` on `shared_network` |
| `VAULT_ROLE_ID` | yes (non-local) | AppRole role id |
| `VAULT_SECRET_ID_FILE` | no | Default `/run/secrets/vault_secret_id` |
| `CONFKIT_PREFIX` | no | Use `messenger` |
| `CONFKIT_KV_MOUNT` | no | Use `kv` |

`secret_id` comes from a file at confkit’s default path `/run/secrets/vault_secret_id` (or `VAULT_SECRET_ID_FILE`). Keep the file **chmod 600** (confkit warns if group/world-readable) and never bake it into an image layer.

`APP_ENV=local` fills the same 25 fields from process env vars named after the Vault key only, uppercased (`REDIS_PASSWORD`, not path-prefixed).

### 7.2 What lives where

| Kind | Location | Examples |
|------|----------|----------|
| Non-secret | YAML | `server.*`, `redis.*` pool settings, `kafka.enabled` / partitions / replication, `auth.*` TTLs and policies (`auth.jwt.*.*_ttl`, `otp_expire_seconds`, `qr_expire_seconds`, `device_bootstrap_ttl_seconds`, `refresh_*`), `auth.otp_random_enabled`, `auth.qr_max_secondary_devices`, `postgres.*` pools/timeouts, `grpc.resilience.*`, `grpc.user_device.*` |
| Secret | Vault | Postgres/Redis/Kafka credentials and endpoints, JWT signing secrets, `AUTH_ANON_TOKEN_SECRET`, `AUTH_REFRESH_SUCCESSOR_ENC_KEY`, `OTP_FIXED_CODE`, `OTEL_SERVICE_VERSION`, OTLP endpoint, `USER_DEVICE_GRPC_API_KEY` |
| Not used | — | `.env`, viper, godotenv, YAML `SERVICE_VERSION` |

Service version is **only** Vault `OTEL_SERVICE_VERSION`. Validation (`Config.Validate`) collects
every problem and fails the process if, among others: required strings are empty; JWT / anon
secrets are shorter than 32 bytes; the successor keyring is invalid; `OTP_FIXED_CODE` is empty (or
not 6 digits when `otp_random_enabled` is false); `refresh_grace_seconds` exceeds
`refresh_replay_cache_ttl_seconds`; `refresh_token_cleanup_lock_ttl_seconds` is not greater than
`refresh_token_cleanup_timeout_seconds`; `refresh_policy` / `refresh_device_binding` have unknown
values; or the gRPC retry / breaker / peer settings are invalid. `USER_DEVICE_GRPC_API_KEY` is not
checked for emptiness. `server.host` is required by validation but not used when binding the
listener.

### 7.3 Bootstrap errors and telemetry

Failures during confkit login, YAML load, or validation are logged with plain `slog` **before** otelkit starts. Those lines do **not** go to Elasticsearch / OTLP.

After a successful `Load` (and `RevokeSelf`), `cmd/server` calls `config.ClearOTLPProcessEnv()` **before** `otelkit.New`. That clears process `OTEL_*` so the SDK cannot re-read Vault secrets from the environment; confkit local mode still needs those vars during `Load`, which is why Unsetenv must not run earlier.

### 7.4 Compose

`devops/docker-compose.yml` defines `user-auth-service` and the one-shot `user-auth-migrate`
(`./migrate -cmd up -path file://migrations`). Both take `APP_ENV`, `CONFKIT_SERVICE`, `VAULT_ADDR`,
`CONFKIT_PREFIX`, `CONFKIT_KV_MOUNT`, and `VAULT_ROLE_ID` from Compose variable interpolation
(`${…}`; the CI deploy job writes them to `.env` next to the compose file). Both mount the Compose
secret `auth_secret_id` (host file `/opt/messenger/secrets/user-auth-service`) at
`/run/secrets/vault_secret_id`.

`user-auth-migrate` performs its **own** Vault login on every run and calls the same `config.Load`; because confkit reads all 25 fields and `Validate` runs in full, a broken Kafka, JWT, or gRPC secret fails migration too.

---

## 8. Authentication & Security

**End-user authentication mechanisms**

- **OTP flow (Iranian mobile):** `POST /otp/send` stores a 6-digit code in Redis with a TTL. With
  `auth.otp_random_enabled: true` the code comes from `crypto/rand` (`[100000,999999]`) and a
  `send-sms` event is published; with `false` the code is Vault `OTP_FIXED_CODE` and no SMS is sent.
  A pending OTP blocks re-issue (`ErrOtpAlreadyExists` → HTTP 200 with `remainSecond`).
  `POST /otp/verify` accepts the stored code — **and, when `otp_random_enabled` is true, also
  accepts `OTP_FIXED_CODE` even if no OTP is pending** (covered by unit tests). It then generates a
  UUIDv7 `deviceId` and:
  - **existing user:** calls signal-keys `DeleteUser` (gRPC; `NOT_FOUND` tolerated), runs
    `CleanupAllSessions` (delete all refresh tokens, revoke all families, publish
    `user.logged_out` and, for returned device ids, `user.sessions.logout_requested`), then touches
    `users.updated_at`;
  - **new user:** creates the `users` row and publishes `user.created`;

  and finally issues a **JWT access + refresh token pair** for `PlatformAndroid` / `user.mobile`
  (returned in the response body; a new token family is created in the same transaction as the
  refresh row). The OTP is deleted asynchronously.
- **Secure QR flow (web):** An anonymous JWT (HS256, signed with Vault `AUTH_ANON_TOKEN_SECRET`,
  claims `userId:"anonymous"`, `type:"anon"`, `key:"anon"`) and a UUIDv7 pairing token coordinate
  login. The web client requests a pairing token and polls its status; an authenticated mobile
  client (`user.mobile`) approves it; the web client then completes login and receives a JWT access
  + refresh token pair for `PlatformWeb` / `user.web`, delivered as secure cookies. Approve fails
  with **400** (`ErrTooManySecondaryDevices`) when signal-keys `CountUserDevices − 1` is already
  `>= auth.qr_max_secondary_devices` (YAML, 2), and also fails with 400 if that gRPC call errors.
  Completing QR login writes a device-bootstrap Redis key (TTL `auth.device_bootstrap_ttl_seconds`)
  and returns the server-generated `deviceId` in the JSON body (web cannot read the HttpOnly access
  cookie). QR complete does **not** register the new web device with signal-keys.

**Token representation**

Login issues two JWTs (HS256), with **separate secrets per platform and token type**:

- **Access token** — YAML `auth.jwt.{web,mobile}.access_ttl` (currently web 6h / mobile 12h), signed
  with Vault `JWT_{WEB,MOBILE}_ACCESS_SECRET`. Carries `userId`, `deviceId`, `platform`, `role`,
  `displayName`, a token-type `key` claim (`access-mobile` / `access-web`), and registered claims
  (`sub`, `exp`, `iat`, `nbf` = now − 5s, `jti`). At login (OTP verify, QR complete) `displayName`
  is the user's phone number (`contact` / `PhoneNumber`). Refresh copies `displayName` from the
  presented refresh-token claim. Issued in `internal/infrastructure/crypto/jwt_issuer.go`. This
  service does not validate access tokens on any route.
- **Refresh token** — YAML `auth.jwt.{web,mobile}.refresh_ttl` (currently 1440h = 60d), signed with
  `JWT_{WEB,MOBILE}_REFRESH_SECRET`. Each token carries a unique `jti` persisted on `refresh_tokens`
  and used for rotation, replay, and cleanup. The SHA-256 hash of the raw JWT remains the row
  primary key and a bind-check against the presented token. Token-type keys: `refresh-mobile` /
  `refresh-web`. Parsing enforces HS256 (rejecting `alg=none` / algorithm confusion), applies **30s**
  clock-skew leeway, checks the token-type key for the platform, and requires a `jti`.

For web, tokens are set as `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/` cookies named
`accessToken` and `refreshToken`, with `Max-Age` equal to the web access / refresh TTL.

**Refresh / rotation** (`POST /api/auth/v1/token/refresh`, one endpoint for both clients):

1. The handler infers the client from the token's **source**: JSON body with a non-empty, valid
   `refreshToken` ⇒ `PlatformAndroid` / `user.mobile`; otherwise a structurally valid cookie ⇒
   `PlatformWeb` / `user.web`. **Body wins if both are present.**
2. The use case (`internal/application/usecase/auth/refresh_token.go`) validates the JWT
   (signature, claims, token-type, `jti`) **before** any store access and rejects a platform/role
   mismatch → `ErrRefreshTokenClientMismatch`.
3. Mint a candidate refresh JWT and seal it (AES-256-GCM bound to the old token hash) **before**
   opening the row lock; both are discarded if rotation does not proceed.
4. Inside a Primary transaction (`RefreshTokenUnitOfWork` + `GetByJTIForUpdate`), the pure function
   `domauth.ClassifyPresentedToken` decides the outcome in a fixed rule order: missing row → not
   found; hash mismatch → invalid; device mismatch (only when `refresh_device_binding: enforce`) →
   client mismatch; expired → expired; revoked family (family policy) → family revoked; family older
   than `refresh_family_max_age_seconds` (family policy) → expired; live row → **rotate**; revoked
   without `superseded_at` → legacy grace; superseded within `refresh_grace_seconds` → **grace**;
   otherwise stale (family policy may escalate to reuse detection). Rotation = `Create` new row
   (inheriting family and `generation + 1`, or adopting a new family for pre-family chains) +
   `Supersede` the old row. Lock order is always `refresh_tokens`, then `refresh_token_families`.
5. After commit on success: write replay map `oldJti → newRefresh` via Redis **SET** (2 attempts,
   fail-open), then issue a fresh access token.
6. **Grace / reuse:** if the presented token was already rotated, Redis replay is a non-destructive
   **`GET`** (up to 3 attempts, 10 ms apart). Hit → return the same successor again with a new
   access token. Miss → open the Postgres sealed successor while still within
   `auth.refresh_grace_seconds`; an unopenable successor or a later presentation →
   `REFRESH_TOKEN_STALE` (`terminal: false`). Under YAML `auth.refresh_policy: family` (current
   setting in all environments), a presentation two or more generations behind the head, or
   repeated one-behind presentations reaching `refresh_family_abuse_threshold`, revokes the whole
   family (`REFRESH_TOKEN_REUSE_DETECTED`; later tokens get `REFRESH_TOKEN_FAMILY_REVOKED`). Details:
   [`REFRESH_TOKEN.md`](./REFRESH_TOKEN.md) and [`REST_API.md`](./REST_API.md) §4.12.

All signing secrets (`AUTH_ANON_TOKEN_SECRET` and the four `JWT_*_SECRET`s) are **required and
validated at startup** (`config.Validate`, minimum 32 bytes); the service refuses to boot with a
missing or weak secret. `AUTH_REFRESH_SUCCESSOR_ENC_KEY` must decode to a valid 32-byte keyring
(`auth.refresh_successor_enc_key_id` selects the write key).

**Authorization (roles)**

Roles are `user.mobile` and `user.web` (`internal/domain/auth/role.go`), assigned at token
issuance per platform. `/devices/logout` and `/qr/approve` require the `user.mobile` role
(checked via `HasRole` against `X-User-Role`). `/web/logout` requires `X-User-ID` + `X-Device-ID`
and does not check role. `/check-user` requires only `X-User-ID`. Role and user identity on
gateway-protected routes come from headers — see the trust-boundary note below.

**Trust boundary (critical)**

Protected routes trust `X-User-ID` / `X-User-Role` / `X-Device-ID` as the authenticated identity
and perform **no in-service JWT verification** (except `/token/refresh`, which validates the
refresh JWT). The upstream gateway is the access-token validator for gateway-protected routes.
This is safe **only** under two hard invariants:

1. The gateway MUST strip any client-supplied `X-User-ID` / `X-User-Role` / `X-Device-ID` headers
   on ingress before injecting its own; otherwise any caller can impersonate any user, elevate
   their role, or target another device.
2. This service MUST NOT be reachable directly from untrusted networks.

Issuer/audience (`iss`/`aud`) claims are neither issued nor validated by this service. See the
`SECURITY / TRUST BOUNDARY` comment in `internal/adapter/http/middleware/user_id.go`.

**Additional security observations**

- Input validation via Gin binding plus custom validators `iran_mobile`, `auth_email`, `otp_code`,
  `device_id` (UUIDv7), `pairing_token` (UUIDv7), and `jwt_token` (structural, ≤ 4096 chars)
  (`internal/bootstrap/server.go`, `pkg/validator`).
- Trusted proxies are restricted to `127.0.0.1`.
- Server timeouts are enforced (read/write 15s, idle 60s, read-header 5s).
- Refresh tokens are never stored in plaintext in Postgres — only SHA-256 hashes (row PK) plus
  `jti`, and the successor sealed with AES-256-GCM (ciphertext scrubbed by the cleanup job once
  outside the grace window). The replay cache deliberately stores the **new raw refresh JWT** for
  idempotent client retries after rotation. There is no live Redis refresh-token cache.
- Refresh failures return one of two fixed client messages; the precise reason is only logged and
  counted (`refresh_*` OTel metrics in `internal/infrastructure/observability`).
- Outbound gRPC to signal-keys is plaintext (`insecure: true`); TLS dialing is not implemented.

---

## 9. Application Use Cases

### 9.1 Auth (`internal/application/usecase/auth`)

| Use case | Responsibility |
|----------|----------------|
| `SendOTPUseCase` | Detect contact type; generate OTP (or return remaining TTL); publish SMS for mobile when `otp_random_enabled` |
| `VerifyOTPUseCase` | Verify OTP (or fixed-code bypass); generate UUIDv7 `deviceId`; existing user → signal-keys `DeleteUser` + `CleanupAllSessions` + touch user; new user → create + `user.created`; issue Android token pair; clear OTP async |
| `CheckUserExistenceUseCase` | Resolve contact → `{ exists }` (repository errors are reported as `exists: false`) |
| `DeviceSessionLogoutUseCase` | signal-keys `LogoutWebDevice` (`NOT_FOUND` → `ErrDeviceNotAccessible`), then `CleanupWebDevice` |
| `RefreshTokenUseCase` | Rotate refresh token under row lock; Redis `GET` + durable successor grace; optional family reuse policy; device-binding mode |
| `TokenPairIssuer` | Shared helper: create token family + refresh row in one Primary transaction; issue access JWT |

### 9.2 QR (`internal/application/usecase/qr`)

| Use case | Responsibility |
|----------|----------------|
| `GenerateAnonTokenUseCase` | Mint anon JWT + Redis marker |
| `RequestPairingTokenUseCase` | Create pending QR pairing token in Redis |
| `ApproveSecureQRUseCase` | Reject non-UUIDv7 / missing / non-`pending` token; signal-keys `CountUserDevices − 1` must be `< auth.qr_max_secondary_devices`; set `approved` + approving userId (TTL reset) |
| `CheckSecureQRStatusUseCase` | Return status; any cache miss or error → `expired` (never returns an error) |
| `CompleteSecureQRUseCase` | Require `approved`; load user; generate UUIDv7 `deviceId`; issue web token pair; grant bootstrap key; delete pairing token async; return `deviceId` |
| `WebLogoutUseCase` | signal-keys `LogoutWebDevice` (`NOT_FOUND` → `ErrDeviceNotAccessible`), then `CleanupWebDevice` |

### 9.3 Token logout (`internal/application/usecase/tokenlogout`)

`TokenLogoutCleaner` owns **local** session teardown only; remote device removal is done by the
callers through `outbound.UserDevice`.

| Method | Responsibility |
|--------|----------------|
| `CleanupWebDevice(userID, deviceID)` | `DeleteByUserIDAndDeviceID`, then revoke that device's families (`logout_device`); publish `user.sessions.logout_requested` for `[deviceID]` |
| `CleanupAllSessions(userID, devices)` | `DeleteAllByUserID`, then revoke all families (`logout_all`); publish `user.logged_out`, plus `user.sessions.logout_requested` for `devices` when non-empty |

Replay keys are not deleted on logout; they expire via Redis TTL. Events are published only after
the local cleanup succeeded.

### 9.4 Jobs (`internal/application/usecase/job`)

| Component | Responsibility |
|-----------|----------------|
| `RefreshTokenCleanupUseCase` | Purge refresh-token rows under the Redis lock; dispatched by `messenger-job-service` over Kafka (no in-process cron). Run timeout `auth.refresh_token_cleanup_timeout_seconds`, lock TTL `auth.refresh_token_cleanup_lock_ttl_seconds`. |
| Kafka consumer `user-auth.refresh-token.cleanup` | Group `user-auth-service.refresh-token-cleanup`; requires `data.jobId` and `metadata.execution_id`; always reports on `job.execution.reported`. |

Each batch loop (until a batch changes nothing): scrub successor ciphertext past the grace window;
delete expired-but-unrevoked rows beyond the per-user keep limit (after `expiredGraceSeconds`);
delete superseded rows past `max(replayTTLSeconds, refresh_grace_seconds)`; delete explicitly
revoked rows past `replayTTLSeconds`; delete orphan families older than
`refresh_family_max_age_seconds`. `dryRun` only counts. Overlap → `SKIPPED` / `OVERLAPPING_RUN`;
timeout → `TIMED_OUT`. Details: [`REFRESH_TOKEN.md`](./REFRESH_TOKEN.md).

### 9.5 Ports summary

**Inbound:** `SendOTPUseCase`, `VerifyOTPUseCase`, `CheckUserExistenceUseCase`,
`DeviceSessionLogoutUseCase`, `RefreshTokenUseCase`, `RefreshTokenCleanupUseCase`,
`GenerateAnonTokenUseCase`, `RequestPairingTokenUseCase`, `ApproveSecureQRUseCase`,
`CompleteSecureQRUseCase`, `CheckSecureQRStatusUseCase`, `WebLogoutUseCase`.

**Outbound:** `UserRepository`, `RefreshTokenRepository`, `RefreshTokenCleanupRepository`,
`RefreshTokenUnitOfWork` (+ `AuthTx`), `TokenFamilyRepository`, `RefreshReplayCache`, `OTPService`,
`QRTokenCache`, `AnonTokenStore`, `AnonTokenIssuer`, `TokenIssuer`, `TokenHasher`,
`SuccessorTokenCipher`, `DeviceBootstrapStore`, `DistributedLock`, `EventPublisher`, `UserDevice`
(gRPC), `RefreshMetrics`, `IdentifierService`, `IDGenerator`, `Clock`.

---

## 10. Internal Service Architecture Diagram

```mermaid
flowchart TD
    Client["Client / Upstream Gateway"]
    JobSvc["messenger-job-service"]

    subgraph Service["user-auth-service (single HTTP port)"]
        direction TB
        Gin["Gin HTTP stack<br/>middleware + handlers"]
        Consumer["Kafka consumer<br/>refresh-token cleanup"]
        UC["Application Use Cases<br/>(auth / qr / tokenlogout / job)"]
        Crypto["Crypto<br/>(JWTIssuer / Anon / Hasher / Successor cipher)"]
        GRPC["gRPC client<br/>breaker → retry → api-key"]
    end

    Postgres[("PostgreSQL Primary/Replica<br/>users, refresh_tokens, refresh_token_families")]
    Redis[("Redis<br/>otp, qr, anon, replay, bootstrap, lock")]
    Kafka{{"Kafka<br/>see KAFKA_TOPICS.md"}}
    SignalKeys["signal-keys-service<br/>UserDeviceService"]

    Client -->|HTTP/1.1 REST| Gin
    JobSvc -.->|cleanup dispatch| Kafka
    Kafka -.->|user-auth.refresh-token.cleanup| Consumer
    Gin --> UC
    Consumer --> UC
    UC --> Crypto
    UC -->|users, refresh tokens, families| Postgres
    UC -->|ephemeral auth state| Redis
    UC --> GRPC
    GRPC -->|gRPC| SignalKeys
    UC -.->|publish events| Kafka
```

**Composition root:** `cmd/server` loads YAML+Vault → `RevokeSelf`/`Close` → `ClearOTLPProcessEnv` →
otelkit → Redis client (ping) → Postgres pools (ping) → `kafka.InitKafka` (ensure topics) →
`bootstrap.NewContainer` (`wireInfra`, which also builds the gRPC connection manager and
`UserDevice` client → `wireUseCases` → `wireHandlers`; cleanup consumer when Kafka is enabled) →
`NewUnifiedServer` (Gin + validators + routes) → start cleanup consumer → `ListenAndServe`.
Only `*config.Config` enters the container; the confkit loader does not.

---

## 11. Build & Deployment

**Build (multi-stage Docker — `devops/dockerfiles/Dockerfile`)**

- Builder image: `registry.hamdocker.ir/matfa/docker-images/golang:1.25.0` (`GOPROXY` set to an internal mirror)
- Runtime image: `registry.hamdocker.ir/matfa/docker-images/alpine:3.20-tools`
- Builds **two** binaries:
  ```bash
  CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build \
      -ldflags="-w -s -extldflags '-static'" \
      -a -installsuffix cgo \
      -o user-auth-service ./cmd/server/main.go

  CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build \
      -ldflags="-w -s -extldflags '-static'" \
      -a -installsuffix cgo \
      -o migrate ./cmd/migrate/main.go
  ```
- Copies `migrations/` and bakes non-local YAML into `/app/config/` (`config.*.yaml`, then removes `config.local.yaml`)
- Container entry point: `CMD ["./user-auth-service"]`
- Exposed container port: `80`

Generated gRPC code is committed under `internal/infrastructure/grpc/gen/`; the Docker build does
not run `protoc`.

**Local run**

```bash
# Against Vault (APP_ENV=develop) — secret_id file + chmod 600; see §7
go run ./cmd/server

# Migrations (own Vault login; reads all 25 secret fields)
go run ./cmd/migrate -cmd up -path file://migrations

# Verify Vault + YAML resolution (prints masked secrets, then revokes the token)
go run ./cmd/configcheck
```

`cmd/migrate` supports `-cmd up | down | goto | version | force` with `-arg`. YAML resolves from
`config/` when run from the repository root. For `APP_ENV=local`, export Vault-key-uppercased env
vars (confkit v1.1.0); `config.local.yaml` listens on port `8089` and dials signal-keys at
`localhost:8090`.

**Runtime / ports**

The application listens on `server.internal_port` from YAML (`80` in develop / qa, `8089` in local)
on all interfaces. The container image documents port `80`, and the Compose healthcheck targets
`http://localhost/health`; no host port mapping is declared in the repository (see Open
Questions).

**Health check (`devops/docker-compose.yml`)**

| Setting | Value |
|---------|-------|
| Test | `curl -f http://localhost/health` |
| Interval | `30s` |
| Timeout | `5s` |
| Retries | `3` |

The `GET /health` endpoint reports overall status plus per-dependency status and latency for Redis
and PostgreSQL (always HTTP 200; a dependency that is not `ok` flips `status` to `degraded`). Kafka
and signal-keys are not checked. Health `environment` is `server.run_mode` from YAML (`release` in
develop / qa, `debug` in local), not `APP_ENV`.

**Deployment (`docker-compose.yml`)**

- `user-auth-service`: `restart: always`; attached to the external `shared_network`.
- `user-auth-migrate`: `restart: "no"`; runs `./migrate -cmd up -path file://migrations`.
- Bootstrap env interpolated from `.env` (written by CI): `APP_ENV`, `CONFKIT_SERVICE`, `VAULT_ADDR`, `CONFKIT_PREFIX`, `CONFKIT_KV_MOUNT`, `VAULT_ROLE_ID`.
- Secret `auth_secret_id` (`/opt/messenger/secrets/user-auth-service` on the host) mounted at `/run/secrets/vault_secret_id` in both services.

**Graceful shutdown (`cmd/server/main.go`)**

On `SIGINT` / `SIGTERM`, within a 30s timeout: stop the cleanup consumer (waits for in-flight
handlers) → shut down the HTTP server → close Kafka producers → close gRPC connections → close the
Kafka topic admin → log Postgres pool stats and close both pools → close Redis → shut down otelkit.
Errors are collected; any error exits with status 1.

**CI/CD — GitLab CI (`devops/.gitlab-ci.yml`, `devops/pipes-develop/`, `devops/pipes-qa/`)**

1. **Startup stage** (`startup.pipeline.yml`): decodes base64-encoded CI variables
   (`PRIVATE_DOCKER_REGISTRY`, `MESSENGER_DEVELOP_SERVER` / `MESSENGER_QA_SERVER`,
   `APPLICATION_DEVELOP_CONFIG` / `APPLICATION_QA_CONFIG`) into `docker.env`, `server.env`, and
   `app.env` artifacts. It fails if `app.env` lacks any of `APP_ENV`, `CONFKIT_SERVICE`,
   `VAULT_ADDR`, `CONFKIT_PREFIX`, `CONFKIT_KV_MOUNT`, `VAULT_ROLE_ID`, `APP_DIR`, or if `APP_ENV`
   does not match the pipeline (`develop` / `qa`).
2. **Deploy stage** (`deploy.pipeline.yml`):
   - *build-and-push:* builds the image from `devops/dockerfiles/Dockerfile`, tags it with the
     pipeline ID under `BASE_IMAGE_DEVELOP` or `BASE_IMAGE_STAGE`, and pushes it to the private
     registry.
   - *publish-to-server:* renames `app.env` to `.env`, substitutes the image into
     `docker-compose.yml`, copies both to `APP_DIR` over SSH, and runs
     `docker compose -f docker-compose.yml up -d`.
- Develop pipeline runs on the `develop` branch; QA on `qa`.

**Tests**

A unit-test suite is present across the codebase (59 `*_test.go` files, domain → application →
adapters → infrastructure). Shared mocks live in `internal/mocks`. Redis store tests use miniredis
(no real Redis). Some tests are behind build tags (`integration`, `load`) and need real
infrastructure. Recommended local checks:

```bash
go test ./...
go test -race -count=1 ./...
go vet -tags=integration,load ./...
```

---

## 12. Open Questions / TODO

The following warrant clarification or follow-up work:

1. **Port mapping.** YAML `server.internal_port` is `80` in develop / qa and the container exposes
   `80`, but no host/container port mapping is declared in `docker-compose.yml`; access is only via
   `shared_network`.
2. **Trusted-header authentication (confirmed model).** Protected HTTP routes trust `X-User-ID` /
   `X-User-Role` / `X-Device-ID` headers without verifying an end-user access token in this
   service; the upstream gateway is the JWT validator. This is intentional (see §8). The
   deployment MUST guarantee the gateway strips client-supplied `X-User-*` / `X-Device-ID`
   headers and that this service is not directly reachable.
3. **Primary-device protection moved out of this service.** `/devices/logout` and `/web/logout` no
   longer check locally whether the target is the primary device; whatever rule exists is enforced
   by signal-keys `LogoutWebDevice` and cannot be verified from this repository. The web-logout
   handler still maps `ErrCannotLogoutPrimary` to HTTP 500, but no code path returns that error.
4. **Approve when signal-keys has no devices.** A `NOT_FOUND` from `CountUserDevices` is returned
   as an error, so `/qr/approve` answers 400 instead of treating it as zero devices. Confirm the
   signal-keys contract for users without devices.
5. **QR-complete device registration.** `/qr/complete` generates a web `deviceId` but does not
   register it with signal-keys; confirm which component creates that device (for example via the
   `sync:device:bootstrap:allow:*` key, which this service only writes).
6. **Fixed OTP accepted in random mode.** With `auth.otp_random_enabled: true` (develop), OTP verify
   also accepts Vault `OTP_FIXED_CODE` without a pending OTP. Confirm this bypass is intended for
   every environment where random mode is on.
7. **Legacy `user_devices` table.** The `000004_user_devices` migration file was removed, and no
   migration drops the table. Databases that applied it earlier still contain it, unused.
8. **Kafka topic ensure coverage.** `EnsureTopics` does not include `send-sms`; confirm it is
   provisioned in every environment.
9. **gRPC transport security.** Only plaintext gRPC is implemented (`insecure: true`); TLS dialing
   returns an error.
10. **Rotated-token rows accumulate until job purge.** Rotation soft-invalidates the old token
    (`is_active=false`, `revoked_at` / `superseded_at` set) rather than deleting it, so reuse can be
    detected. The Kafka-dispatched cleanup job hard-deletes them later (§9.4). Logout paths
    hard-delete via `DeleteAllByUserID` / `DeleteByUserIDAndDeviceID` and revoke families. See
    [`REFRESH_TOKEN.md`](./REFRESH_TOKEN.md).
