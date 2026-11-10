# Messenger Notification Service — Business & System Architecture

> **Source of truth:** this document is reverse-engineered from the current source tree,
> configuration, migrations, Docker/CI assets, and tests under
> `messenger-notification-service/`.
>
> Where prior documentation disagreed with code, **the implementation wins**.
> Items that cannot be determined from the repository are marked
> **Unknown / Not identifiable from the current implementation**.
>
> **Constraint of this document:** describes what the system *is today*, not a target design.
> No application source was modified while producing this document.

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [System Purpose](#2-system-purpose)
3. [Business Domain](#3-business-domain)
4. [Business Capabilities](#4-business-capabilities)
5. [Actors & Roles](#5-actors--roles)
6. [Business Entities](#6-business-entities)
7. [Business Rules](#7-business-rules)
8. [System Context](#8-system-context)
9. [High-Level Architecture](#9-high-level-architecture)
10. [Service Architecture](#10-service-architecture)
11. [Internal Architecture](#11-internal-architecture)
12. [Domain Architecture](#12-domain-architecture)
13. [API Architecture](#13-api-architecture)
14. [REST API Overview](#14-rest-api-overview)
15. [gRPC Architecture](#15-grpc-architecture)
16. [WebSocket Architecture](#16-websocket-architecture)
17. [Data Architecture](#17-data-architecture)
18. [Database Architecture](#18-database-architecture)
19. [Cache Architecture](#19-cache-architecture)
20. [Event & Messaging Architecture](#20-event--messaging-architecture)
21. [Authentication & Authorization](#21-authentication--authorization)
22. [State Machines](#22-state-machines)
23. [Error Handling](#23-error-handling)
24. [Reliability & Resilience](#24-reliability--resilience)
25. [Observability](#25-observability)
26. [Infrastructure Architecture](#26-infrastructure-architecture)
27. [Configuration](#27-configuration)
28. [CI/CD](#28-cicd)
29. [Security Architecture](#29-security-architecture)
30. [Performance Architecture](#30-performance-architecture)
31. [Dependency Map](#31-dependency-map)
32. [Critical End-to-End Flows](#32-critical-end-to-end-flows)
33. [Architecture Decisions](#33-architecture-decisions)
34. [Technical Debt & Risks](#34-technical-debt--risks)
35. [Glossary](#35-glossary)
36. [Appendix](#36-appendix)

---

## 1. Executive Summary

**messenger-notification-service** is a Go microservice that owns **outbound delivery** for the Messenger platform:

| Capability | Ingress | Egress |
|---|---|---|
| Register / update a user's FCM (or compatible) push token | HTTP REST | PostgreSQL + Redis invalidation |
| Fan-out push notifications to users | Kafka topic `send-notification` | Firebase Cloud Messaging (FCM) |
| Deliver OTP SMS | Kafka topic `send-sms` | External HTTP SMS gateway (Kavenegar-compatible form API) |
| Liveness / dependency health | HTTP REST | Redis + Kafka pings |

It is **not** a general notification composer UI, chat engine, or auth service. Push *sending* is **Kafka-only** (there is no HTTP “notify” endpoint in the live router). Device registration is the only authenticated HTTP write path.

**Tech (from `go.mod` / wiring):** Go `1.25.0`, Gin `v1.10.0`, PostgreSQL (`pgx/v5` + `golang-migrate/v4`), Redis (`go-redis/v9`), Kafka (IBM Sarama `v1.60.0`), Firebase Admin SDK v4, OpenTelemetry via `matfagroup/otelkit v1.0.2`, configuration via `matfagroup/confkit v1.1.0` (YAML for non-secrets + HashiCorp Vault KV v2 for secrets).

**Evidence of composition root:** `cmd/server/main.go`.

---

## 2. System Purpose

### Problem solved

Messenger clients and backend services need a **central place** to:

1. Remember which push token belongs to which user/platform.
2. Deliver push payloads when other services emit “notify these users” events.
3. Deliver time-sensitive OTP SMS without each service integrating the SMS vendor.

### Product responsibility

- Own the **user device push-token registry**.
- Translate Kafka notification events into FCM data messages.
- Translate Kafka SMS events into SMS-gateway HTTP calls, with a short freshness window.
- Expose health for orchestration.

### Out of scope (not present in this repo)

- JWT issuance / session management
- Multi-device-per-user model (schema is one row per `user_id`)
- GraphQL / WebSocket APIs (a gRPC server **is** present — see §15)
- Kafka producers / outbox / DLQ
- Cron or background schedulers
- Kubernetes manifests

---

## 3. Business Domain

### Domain narrative

A Messenger **User** uses one or more clients (Web / Android / iOS). The client obtains a push registration token from FCM (or compatible) and registers it with this service. Later, when chat or call subsystems need to alert the user, they publish a Kafka event with `userIds` and a `notificationType`. This service resolves tokens, builds FCM data messages, and sends them.

Separately, auth or other flows publish SMS OTP events. This service checks that the event is still fresh (≤ 5 minutes of age) and posts to an SMS gateway.

### Core domain concepts

| Concept | Meaning in code |
|---|---|
| User identity | Opaque string `user_id` / `X-User-ID` (not UUID-constrained) |
| User device | Pair of platform + push token for a user |
| Platform | Exactly `Web`, `ANDROID`, or `IOS` |
| Push token | Validated FCM-like registration string |
| Notification type | Fixed allow-list: `chat:direct:new`, `call:incoming`, `call:ended` |
| SMS OTP | SMS type `OTP` only; content passed as gateway `token` form field |

---

## 4. Business Capabilities

| Capability | Trigger | Outcome |
|---|---|---|
| **Register push token** | Client/gateway `POST .../push-token` | Upsert device row; invalidate Redis cache |
| **Deliver push batch** | Kafka `send-notification` | FCM `SendEach` for resolved tokens |
| **Deliver SMS OTP** | Kafka `send-sms` | HTTP form POST to SMS gateway (if fresh) |
| **Report health** | `GET .../health` | Aggregate Redis + Kafka status |

Capability flow (generic):

```text
Actor
  ↓
Business Action
  ↓
Validation
  ↓
Business Rules
  ↓
State Change (if any)
  ↓
Persistence / External call
  ↓
Events / Side Effects
  ↓
Result
```

---

## 5. Actors & Roles

| Actor | How they interact | Trust model |
|---|---|---|
| **Mobile / Web client** (via API Gateway) | HTTP push-token registration with `X-User-ID` | This service **trusts** the gateway to set `X-User-ID`; no JWT verification here |
| **Upstream Messenger services** (chat, call, auth, …) | Produce Kafka messages | Fire-and-forget; this service soft-fails delivery errors |
| **Ops / Orchestrator** | Health HTTP; migrations CLI; CI deploy | No auth on `/health` |
| **Firebase / SMS vendor** | Outbound HTTPS | Credentials / endpoint from Vault (`self/firebase`, `self/sms`) |

**Unknown / Not identifiable from the current implementation:** which exact upstream services publish to `send-notification` / `send-sms`, and gateway path that injects `X-User-ID`.

---

## 6. Business Entities

### UserDevice (only persisted aggregate)

**Evidence:** `internal/domain/entity/user_device.go`, `migrations/000001_init.up.sql`

| Field | Type | Notes |
|---|---|---|
| `userID` | string | Primary key |
| `platform` | `Platform` VO | `Web` / `ANDROID` / `IOS` |
| `pushToken` | string | Validated at HTTP boundary via `PushToken` VO |
| `createdAt` / `updatedAt` | timestamps | Set in entity factory; upsert SQL also writes both |

**Lifecycle:** create-or-replace on every successful `SavePushToken`. There is no soft-delete, suspend, or multi-device history API.

**Relationship:** one `UserDevice` row per user (not 1:N devices).

```mermaid
erDiagram
    USER ||--|| USER_DEVICE : "has at most one row"
    USER_DEVICE {
        text user_id PK
        text platform
        text push_token
        timestamptz created_at
        timestamptz updated_at
    }
```

---

## 7. Business Rules

| Rule | Enforcement |
|---|---|
| Platform must be one of `Web`, `ANDROID`, `IOS` | Gin binding `oneof` + VO `NewPlatform` + DB CHECK |
| Push token length 32–4096; allowed charset; no placeholders | VO `NewPushToken` (+ binding min/max) |
| User ID non-empty, ≤100 chars, printable ASCII | VO `NewUserID` in middleware |
| One device record per user | PK `user_id`; upsert replaces platform/token |
| Only known notification types are delivered | Set `supportedNotificationTypes` in consumer |
| Call notifications use shorter FCM TTL | Use case switches TTL for `call:incoming` / `call:ended` |
| SMS is skipped when whole elapsed minutes since `timestamp` > 5 (i.e. ≥ 6 min old) | `SMSUseCase` `maxSMSTTLMinutes = 5`; age computed as `int(time.Since(ts).Minutes())` |
| SMS with missing/unparseable `timestamp` is treated as age `0` (sent) | `SMSConsumer.calculateTTL` |
| SMS type must be OTP (invalid type coerced to OTP) | Consumer defaults to `SMSTypeOTP` |
| Client validation errors must not leak field details | HTTP returns generic message + `data: null` |

---

## 8. System Context

```mermaid
flowchart LR
    Client[Messenger Client]
    GW[API Gateway]
    NS[messenger-notification-service]
    PG[(PostgreSQL Primary/Replica)]
    RD[(Redis)]
    KF[[Kafka]]
    Up[Upstream services]
    FCM[Firebase FCM]
    SMS[SMS Gateway]

    Client --> GW
    GW -->|HTTP X-User-ID| NS
    Up -->|produce| KF
    KF -->|consume send-notification / send-sms| NS
    NS --> PG
    NS --> RD
    NS --> FCM
    NS --> SMS
```

---

## 9. High-Level Architecture

```mermaid
flowchart TB
    subgraph Presentation
        HTTP[Gin HTTP]
        KC[Kafka Consumers]
    end

    subgraph Application
        UD[UserDeviceUseCase]
        NSU[NotificationSenderUseCase]
        SMSU[SMSUseCase]
        HC[HealthCheckUseCase]
    end

    subgraph Domain
        Ent[UserDevice Entity]
        VO[Platform / PushToken / UserID / SMSType]
        RepoI[UserDeviceRepository]
        UDS[UserDeviceService iface]
    end

    subgraph Infrastructure
        PG[postgres repo + cache-aside service]
        Redis[RedisCacheService]
        FCM[FirebaseNotificationSender]
        SMSG[SMSGateway]
        KCli[Kafka Client]
    end

    HTTP --> UD
    HTTP --> HC
    KC --> NSU
    KC --> SMSU
    UD --> RepoI
    UD --> UDS
    NSU --> UDS
    NSU --> FCM
    SMSU --> SMSG
    HC --> Redis
    HC --> KCli
    RepoI -.-> PG
    UDS -.-> PG
```

**Entry:** `cmd/server/main.go` wires, in order:

1. `confkit.OptionsFromEnv` → `confkit.New` → `config.Load` (YAML + Vault) → `loader.RevokeSelf` (60 s bootstrap timeout)
2. `ClearOTLPProcessEnv` → `otelkit.New`
3. `postgres.ConfigFromApp` → `RunMigrationsOnStart` (if `postgres.migrate_on_start`) → `postgres.New` (Primary + Replica pools, fail-fast ping)
4. Redis client (fail-fast on instrumentation error) → `RedisCacheService` → `UserDeviceRepository` → cache-aside `UserDeviceService`
5. Kafka client (lazy; no broker connection yet)
6. Firebase client only if `FIREBASE_CREDENTIAL_FILE` or `FIREBASE_PROJECT_ID` is non-empty; init failure is logged as a warning and push stays disabled
7. SMS gateway → use cases → handlers → Gin router
8. Notification consumer (starts batching goroutine) + SMS consumer → two `Subscribe` goroutines
9. HTTP server `ListenAndServe` → wait for `SIGINT`/`SIGTERM` → graceful shutdown (§24)

---

## 10. Service Architecture

This repository is a **single deployable service** (not a multi-service monorepo).

```text
messenger-notification-service
 ├── Responsibility
 │     Outbound push + SMS delivery; push-token registry
 ├── Business Capabilities
 │     SavePushToken, SendBatch notifications, Send SMS OTP, Health
 ├── API
 │     REST: health, push-token
 │     Kafka consumers: send-notification, send-sms
 ├── Internal Components
 │     domain / application / infrastructure / presentation
 ├── Database
 │     PostgreSQL table user_devices (primary write, replica read)
 ├── Cache
 │     Redis key notification:devices:<userId>
 ├── Events
 │     Consumes only (no producer in code)
 ├── External Dependencies
 │     Firebase FCM, SMS HTTP gateway, OTLP collector, Vault (bootstrap only)
 └── Infrastructure
       devops/dockerfiles/Dockerfile, devops/docker-compose.yml, GitLab CI (develop / qa)
```

---

## 11. Internal Architecture

### Patterns demonstrated by code

| Pattern | Evidence |
|---|---|
| **Hexagonal / Ports & Adapters** | `application/port/input`, `application/port/output`, domain `repository` iface |
| **Clean / layered layout** | `domain` ← `application` ← `presentation` / `infrastructure`; `cmd` composition root |
| **Repository** | `UserDeviceRepository` + postgres implementation |
| **Cache-aside** | `postgres.UserDeviceService` MGet → DB → MSet |
| **Command objects** | `application/command/*` |
| **Consumer-side batching** | notification consumer channel + ticker |
| **Primary/Replica routing** | writes Primary, reads Replica |

### Patterns **not** demonstrated

Event sourcing, saga, outbox, CQRS with separate read DB models, mediator bus, GraphQL.

### Layer bend (documented honestly)

`domain/service.UserDeviceService` is an interface in the domain package, but the **implementation** lives in `infrastructure/persistence/postgres` and depends on Redis + repository. Dependency direction still points inward via the interface, but the “domain service” is not a pure domain implementation.

### Dependency direction

```text
presentation → application ports → domain
infrastructure → implements ports / repository
internal/config → process config (YAML + Vault); mapped to adapter DTOs by
                  infrastructure/config/from_app.go and postgres.ConfigFromApp
cmd/server     → wires everything
cmd/migrate    → migration CLI (same config loading)
cmd/configcheck→ prints resolved config with masked secrets
```

Note: `presentation/http/server.go` imports `infrastructure/config.ServerConfig` (a plain DTO), and the Kafka consumers live under `infrastructure/messaging/kafka/consumer` while acting as inbound adapters that call application input ports.

---

## 12. Domain Architecture

### Value objects

| VO | File | Invariants |
|---|---|---|
| `Platform` | `valueobject/platform.go` | Exact string match |
| `PushToken` | `valueobject/push_token.go` | Length, charset, placeholder rejection |
| `UserID` | `valueobject/user_id.go` | Trim, length ≤100, ASCII printable |
| `SMSType` | `valueobject/sms_type.go` | Only `OTP` |

### Domain errors

- `ErrNotificationSenderNotConfigured` — used when Firebase sender is nil (`domain/errors`).

### Repository port

```text
UserDeviceRepository
  Save(ctx, *UserDevice) error
  FindByUserIDs(ctx, []string) ([]*UserDevice, error)
```

### Domain services

- `UserDeviceService`: `GetUsersNotificationTokens`, `RemoveUserDeviceCache`
- Health result structs in `domain/service` (DTO-like, not rich domain behavior)

### Aggregates / domain events

- **No domain events** published in-process or to Kafka.
- Aggregate boundary ≈ single `UserDevice` row.

```mermaid
classDiagram
    class UserDevice {
      -userID string
      -platform Platform
      -pushToken string
      -createdAt Time
      -updatedAt Time
    }
    class Platform
    class PushToken
    class UserID
    class SMSType
    UserDevice --> Platform
```

---

## 13. API Architecture

Ingress surfaces:

1. **HTTP REST** (Gin) — device registration + health
2. **Kafka consumers** — notification + SMS (message APIs, not REST)

No OpenAPI/Swagger artifacts in the repo.

Response envelope (all HTTP JSON responses intended for clients):

```json
{ "message": "<string>", "data": <object|null> }
```

On errors, **`data` is always `null`**. Validation failures intentionally return a **generic** client message; details are logged server-side only.

**Evidence:** `internal/presentation/http/response/api_response.go`, `request/bind.go` (`WriteBindError`), `handler/user_device_handler.go`.

---

## 14. REST API Overview

**Base path:** YAML `server.api_base_url` — `/api/notifications` in all shipped YAMLs  
**Listen port:** YAML `server.internal_port` — `80` in `config.develop.yaml` and `config.qa.yaml`, `7452` in `config.local.yaml` (no code default; validation requires 1–65535)

The Gin engine is wrapped by `otelkit/httpkit.Handler` (OTel HTTP server instrumentation) in `presentation/http/server.go`.

Global middleware order (`router.go`), applied to registered routes and to the `NoRoute` handler:

1. `OtelRoute`
2. `Recovery`
3. `Logging`
4. `ErrorHandler`

The `/v1/user-devices` group additionally runs `UserIDValidator`. Gin defaults from `gin.New()` apply: wrong method on a known path → `404` (no `405`), trailing-slash mismatch → redirect (`301` for GET, `307` otherwise).

| Method | Path | Auth | Request | Success | Errors |
|---|---|---|---|---|---|
| `GET` | `/api/notifications/health` | None | — | `200` health object in `data` | `503` if deps unhealthy or check fails |
| `POST` | `/api/notifications/v1/user-devices/push-token` | `X-User-ID` | `{ "pushToken", "platform" }` | `200` `{ "message":"success", "data":null }` | `400` generic validation / header; `500` internal |
| * | unmatched | — | — | — | `404` `{ "message":"Route not found", "data":null }` |

### POST `/v1/user-devices/push-token`

**Headers**

| Header | Rule |
|---|---|
| `X-User-ID` | Required; trim; ≤100; printable ASCII |
| `Content-Type` | If present, must contain `application/json` |

**Body validation**

- Strict JSON: `DisallowUnknownFields`, single object, max **1 MiB**
- `pushToken`: required, min 32, max 4096 (+ domain VO)
- `platform`: required, `oneof=Web ANDROID IOS` (+ domain VO)

**Client error body (validation):**

```json
{ "message": "Invalid or missing input data.", "data": null }
```

**Side effects:** upsert `user_devices` on Primary; best-effort `DEL` Redis cache key; DB failure fails the request; cache failure is warn-only.

**Business flow**

```text
Trigger: HTTP POST push-token
 ↓
Validation: header UserID VO + BindJSON + Platform/PushToken VO
 ↓
Authorization: none beyond trusted X-User-ID
 ↓
Business Logic: NewUserDevice
 ↓
Persistence: parallel Save + cache invalidate
 ↓
Event: none
 ↓
Side Effects: Redis delete
 ↓
Final State: one row for user_id reflecting latest platform/token
```

### GET `/health`

Returns uptime, environment (`identity.environment`), service name (`identity.service_name`), and dependency map for **Redis** (`PING`) and **Kafka** (new Sarama client per call → `Controller()`), pinged in parallel. Postgres, Firebase, and SMS are **not** checked. Health is served by `internal/presentation/health`.

---

## 15. gRPC Architecture

An inbound gRPC server runs **alongside** the HTTP server and is the intended long-term replacement for the REST API (HTTP will be removed in a later phase). It is presentation-only: it calls the same `input.UserDeviceUseCase` as the HTTP handler; no domain, application or infrastructure code is gRPC-aware.

### Contract

`proto/notification/v1/user_device.proto` (package `notification.v1`). Generated code lives in `internal/presentation/grpc/pb/notificationv1` and is regenerated with `make proto` (`make install-protoc` installs the Go plugins; `protoc` itself must be on `PATH`).

| RPC | HTTP equivalent | Request | Response |
|---|---|---|---|
| `notification.v1.UserDeviceService/SavePushToken` | `POST {api_base_url}/push-token` | `pushToken` (string), `platform` (enum `Web` / `ANDROID` / `IOS`; `PLATFORM_UNSPECIFIED` = 0 is rejected) — field names and values are identical to the REST JSON body | empty `SavePushTokenResponse` |

Health has **no** gRPC counterpart (no `grpc.health.v1` service registered); `GET /health` stays on HTTP.

### Status codes

| Code | When | Message |
|---|---|---|
| `UNAUTHENTICATED` | `x-user-id` metadata missing / blank / longer than 100 chars / non-printable-ASCII (`valueobject.NewUserID`) | `x-user-id metadata is required` / `... is too long` / `... contains invalid characters` |
| `INVALID_ARGUMENT` | `platform` unspecified or unknown; `push_token` fails `valueobject.NewPushToken` | `Invalid or missing input data.` (same generic text as REST) |
| `INTERNAL` | use case error, any non-status error, or a recovered panic | `Internal server error` (details only in logs) |
| `CANCELED` / `DEADLINE_EXCEEDED` | handler returned a context error | — |

### Server (`internal/presentation/grpc`)

| File | Role |
|---|---|
| `server.go` | `NewServer(GRPCServerConfig, *handler.UserDeviceHandler)`, `Start` (listen + serve), `Serve(net.Listener)`, `Shutdown(ctx)` (`GracefulStop`, force `Stop` after `grpc.shutdown_timeout`), `Addr` |
| `handler/user_device_handler.go` | Maps proto → `valueobject.Platform` / `PushToken` → `command.SavePushTokenCommand` → use case |
| `interceptor/recovery.go` | Panic → `INTERNAL`, logged with stack |
| `interceptor/logging.go` | One log line per call (`component=grpc`, `grpc.service`, `grpc.method`, `grpc.code`, `latencyMs`); OK → info, client codes → warn, others → error |
| `interceptor/auth.go` | Validates `x-user-id` and stores it in the context (`UserIDFromContext`); `/grpc.reflection.*` is public, everything else is default-deny |
| `interceptor/errors.go` | Converts non-status errors to status codes so internal error text never reaches clients |

Interceptor chain (unary and stream): **Recovery → Logging → Auth → Errors → handler**. Tracing/metrics come from `grpckit.ServerOption()` (otelkit stats handler). Server reflection is registered when `grpc.reflection: true`.

### Configuration (`grpc:` block in `config/config.{env}.yaml`)

| Key | Value in the YAMLs | Notes |
|---|---|---|
| `enabled` | `true` | When `false`, no gRPC server is created and the other keys are not validated |
| `port` | `50051` (local: `7453`) | Must differ from `server.internal_port` (validated) |
| `reflection` | `true` | |
| `max_recv_msg_size` / `max_send_msg_size` | `1048576` | Bytes; must be positive |
| `max_concurrent_streams` | `100` | Must be positive |
| `keepalive_time` / `keepalive_timeout` | `120s` / `20s` | Server keepalive pings |
| `keepalive_min_time` / `keepalive_permit_without_stream` | `5s` / `false` | Client keepalive enforcement |
| `shutdown_timeout` | `10s` | Graceful drain budget |

The Dockerfile exposes `80 50051`. Shutdown order in `cmd/server/main.go`: HTTP → gRPC → Kafka → consumer batch flush → Redis → Postgres → otelkit.

---

## 16. WebSocket Architecture

**Not present.** No Socket.IO / WebSocket handlers, rooms, or realtime push fan-out over sockets in this service. Push delivery is FCM, not websocket.

---

## 17. Data Architecture

| Store | Role | Ownership |
|---|---|---|
| PostgreSQL | System of record for push tokens | This service |
| Redis | Cache of device JSON arrays by user | Derived; invalidated on write |
| Kafka | Ingress event bus | Owned by platform; this service consumes |
| Firebase / SMS vendor | External delivery state | Outside this service |

**Consistency model**

- Device write: DB upsert is authoritative; cache delete is best-effort (stale cache possible until TTL if delete fails).
- Reads for notification send: cache-aside from Redis then Replica.

---

## 18. Database Architecture

### Schema

**Evidence:** `migrations/000001_init.up.sql`

```sql
CREATE TABLE IF NOT EXISTS user_devices (
    user_id    TEXT        NOT NULL,
    platform   TEXT        NOT NULL,
    push_token TEXT        NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,

    CONSTRAINT user_devices_pkey PRIMARY KEY (user_id),
    CONSTRAINT user_devices_platform_check CHECK (platform IN ('Web', 'ANDROID', 'IOS'))
);

CREATE INDEX IF NOT EXISTS idx_user_devices_updated_at
    ON user_devices (updated_at);
```

`000001_init.down.sql` drops the index and the table. Migration comment notes prior MongoDB collection mapping — **current implementation is PostgreSQL only**.

### Migrations

- SQL files are embedded into the binary (`migrations/embed.go`, `//go:embed *.sql`) and applied with `golang-migrate` via the `iofs` source, always against the **Primary** DSN.
- Startup path: `postgres.RunMigrationsOnStart` runs `Up` when `postgres.migrate_on_start` is `true` (it is `true` in all three shipped YAMLs). Failure aborts startup.
- CLI: `cmd/migrate` (`-cmd up|down|version|force`, `-arg N`); Makefile targets `migrate-up`, `migrate-down`, `migrate-version`, `migrate-force`.
- Compose also defines a one-shot `notification-service-migrate` container running `./migrate -cmd up`. With `migrate_on_start: true`, both paths may run `Up`; concurrency between them relies on golang-migrate's own locking (not configured in this repo).

### Access patterns

| Operation | SQL / path | Connection |
|---|---|---|
| Save token | Upsert `ON CONFLICT (user_id) DO UPDATE` including `created_at = EXCLUDED.created_at` | Primary |
| Find tokens | `WHERE user_id = ANY($1::text[])` | Replica |

**Evidence:** `internal/infrastructure/persistence/postgres/sql.go`, `db.go`.

### Routing, pools, and timeouts

`postgres.DB` (`db.go`) routes transparently: `Exec`/`SendBatch`/`CopyFrom`/transactions → **Primary**; `Query`/`QueryRow` → **Replica**.

Values from the shipped YAMLs (`postgres.*`; identical in develop/qa/local):

| Setting | Primary | Replica |
|---|---|---|
| `max_conns` / `min_conns` | 20 / 2 | 40 / 4 |
| `max_conn_lifetime` / `max_conn_idle_time` | 30m / 5m | 30m / 5m |
| `health_check_period` / `connect_timeout` | 30s / 5s | 30s / 5s |
| `database` / `sslmode` | `messenger_notifications` / `disable` | `messenger_notifications` / `disable` |

- `default_query_timeout` `5s`, `default_transaction_timeout` `15s` — applied only when the caller's context has no stricter deadline
- `log_slow_query_duration` `500ms` (slow-query warning logger), `enable_query_logging` `false`, `enable_pool_stats` `false` (30 s pool-stat log loop when enabled)
- Pool max-lifetime jitter = 10 % of `max_conn_lifetime`
- `application_name` runtime param set on both pools; Replica sessions also set `default_transaction_read_only=on`
- Both pools are pinged at startup (fail-fast); `pgkit.RecordStats` is always registered for both pools
- Host/port/user/password come from Vault `shared/postgres`

### Retention / cleanup

**Unknown / Not identifiable from the current implementation** — no TTL job or purge for stale devices beyond Redis key TTL.

---

## 19. Cache Architecture

| Aspect | Implementation |
|---|---|
| Backend | Redis |
| Key | `notification:devices:<userId>` |
| Value | JSON array of `UserDeviceJSON` |
| TTL | YAML `app.user_device_ttl` — **86000s** in all shipped YAMLs (no code default) |
| Pattern | Cache-aside |
| Write to cache | Pipelined `SET key value EX ttl` for users found in DB (`MSet`) |
| Negative caching | **None** — users with no DB row are not cached and hit the Replica on every lookup |
| Invalidation | `DEL` issued **concurrently** with the DB upsert (not after it) |
| Failure | MGet error → fall back to DB for all ids; MSet error → warn; DEL error → warn, HTTP still succeeds if DB OK; unparseable cached JSON → treated as miss |
| Client options | `MaintNotificationsConfig.Mode = disabled` (compatibility with older Redis servers); instrumented with `otelkit/rediskit` |

Because invalidation runs in parallel with the write and reads go to the Replica, a concurrent token lookup can re-populate the cache with the previous row; it then stays stale until TTL expiry.

**Evidence:** `internal/infrastructure/cache/redis_cache_service.go`, `persistence/postgres/user_device_service.go`.

```mermaid
sequenceDiagram
    participant UC as NotificationSenderUseCase
    participant S as UserDeviceService
    participant R as Redis
    participant DB as Postgres Replica

    UC->>S: GetUsersNotificationTokens(ids)
    S->>R: MGet keys
    alt all hit
        R-->>S: cached devices
    else misses
        S->>DB: FindByUserIDs(missing)
        S->>R: MSet with TTL
    end
    S-->>UC: devices
```

---

## 20. Event & Messaging Architecture

### Broker

Apache Kafka via IBM Sarama consumer groups.

### Topics (shipped YAML values)

| YAML key (topic) | Topic | YAML key (group) | Group | Handler |
|---|---|---|---|---|
| `kafka.topic_send_notification` | `send-notification` | `kafka.group_id_send_notification` | `send-notification-service` | `NotificationConsumer` |
| `kafka.topic_send_sms` | `send-sms` | `kafka.group_id_send_sms` | `send-sms-service` | `SMSConsumer` |

### Consumer settings (shipped YAML values)

- `client_id` `notification-service`, Kafka `version` `2.8.0` (invalid value → warn + fallback to `2.8.0`)
- Offset initial: `newest` (`oldest` is the only other recognized value; anything else → newest)
- Rebalance: RoundRobin; `Consumer.Return.Errors = true` (errors logged)
- Dial 10s / Read 30s / Write 30s
- Reconnect backoff: starts at `retry_backoff` (1s), doubles up to `max_retry_backoff` (30s); after a successful reconnect it resets to a hard-coded 1s
- SASL enabled only when both `KAFKA_USERNAME` and `KAFKA_PASSWORD` (Vault `shared/kafka`) are non-empty; mechanism from `kafka.sasl_mechanism` (`PLAIN`)
- Each message is processed through `otelkit/kafkakit.Consume` (trace context extraction)
- `Subscribe` failure (e.g. `sarama.NewConsumerGroup` cannot reach brokers at startup) is **only logged**; there is no retry of the subscription itself, so the process keeps serving HTTP without consuming that topic

### Message schemas

**Notification**

```json
{
  "userIds": ["user-1"],
  "notificationType": "chat:direct:new",
  "payload": { "any": "stringifiable" }
}
```

Supported types (`notification_constants.go`, set `supportedNotificationTypes`): `chat:direct:new`, `call:incoming`, `call:ended`.

Unsupported types are skipped (debug log); unparseable JSON is logged and skipped. Payload values are coerced to `map[string]string` (`nil` values dropped, non-strings via `fmt.Sprintf("%v")`).

**What reaches FCM:** each message carries only `Token`, `Data` = the coerced `payload`, and `Android{Priority, TTL}`. The service holds no title/body text, and the `notificationType` itself is **not** included in the FCM message (no `Notification`, `APNS`, or `Webpush` blocks). TTL is `firebase.call_message_ttl_seconds` (120) for `call:incoming` / `call:ended`, otherwise `firebase.message_ttl_seconds` (86400); priority is `firebase.message_priority` (`high`).

**Batching** (`notification_consumer.*`): batch size `50`, flush interval `300ms`, shutdown flush timeout `5s`. In-memory channel capacity = 2 × batch size; `Handle` blocks when it is full. A batch is flushed when it reaches the size limit or on each ticker tick. Within a batch, user ids are de-duplicated for token lookup, then one FCM message is built per (item, user, token). FCM `SendEach` is chunked by `firebase.send_each_chunk_size` (500).

**SMS**

```json
{
  "data": { "mobile": "...", "smsType": "OTP", "message": "..." },
  "timestamp": "RFC3339 or 2006-01-02T15:04:05.000Z"
}
```

`sendTTL` = whole elapsed minutes since `timestamp` (RFC3339, then `2006-01-02T15:04:05.000Z`; empty/unparseable → `0`); if `> 5`, the SMS use case skips the send. Other top-level fields (e.g. `id`, `action`) are ignored. The gateway receives form fields `receptor` = `data.mobile`, `token` = `data.message`, `template` = YAML `sms.template` (`LoginOtp`).

### Delivery semantics (as implemented)

- `consumerGroupHandler.ConsumeClaim` calls `session.MarkMessage` for **every** message regardless of the handler result; both handlers also return `nil` on their own failures. Delivery is therefore at-most-once from this service's perspective.
- Notification events are marked as soon as they are **enqueued** in the in-memory batch buffer — before token lookup or FCM send. Buffered events are lost on crash; events arriving after shutdown starts are dropped with a warning.
- SMS gateway failures propagate from `SMSUseCase` as an error, which `SMSConsumer` logs and swallows.
- **No dead-letter queue** in this codebase.
- **No Kafka producer** / `SendMessage` implementation.

```mermaid
flowchart LR
    P[Producers] --> T1[send-notification]
    P --> T2[send-sms]
    T1 --> NC[NotificationConsumer batcher]
    NC --> NSU[NotificationSenderUseCase]
    NSU --> FCM[FCM SendEach]
    T2 --> SC[SMSConsumer]
    SC --> SMSU[SMSUseCase]
    SMSU --> GW[SMS Gateway HTTP]
```

---

## 21. Authentication & Authorization

| Concern | Behavior |
|---|---|
| Authentication | **Not performed** inside this service |
| Identity propagation | Header `X-User-ID` on `/v1/user-devices/*` |
| Validation | Format/length only (`UserID` VO) |
| Authorization / roles / scopes | **None** |
| JWT / OAuth / API keys | **Not used** in service code |

Assumed model: API Gateway authenticates the user and forwards `X-User-ID`.

```mermaid
sequenceDiagram
    participant C as Client
    participant G as API Gateway
    participant S as Notification Service

    C->>G: Authenticated request
    Note over G: Auth happens here (outside this repo)
    G->>S: POST push-token + X-User-ID
    S->>S: Validate header format
    S-->>G: 200 / 400
```

---

## 22. State Machines

There is **no explicit multi-state lifecycle** for devices or notifications (no CREATED/ACTIVE/DELETED enum).

Effective device lifecycle:

```mermaid
stateDiagram-v2
    [*] --> Absent
    Absent --> Registered: SavePushToken upsert
    Registered --> Registered: SavePushToken replaces platform/token
```

Notification delivery has no persisted state machine (ephemeral Kafka → FCM).

SMS freshness gate:

```mermaid
stateDiagram-v2
    [*] --> Received
    Received --> Skipped: sendTTL greater than 5 minutes
    Received --> SentAttempt: sendTTL less or equal 5
```

---

## 23. Error Handling

### HTTP

| Class | Client sees | Server does |
|---|---|---|
| Bind / VO validation | `400` + `"Invalid or missing input data."` + `data:null` | Logs detailed error |
| Bad `X-User-ID` | `400` + specific header message + `data:null` | Abort middleware |
| Use-case DB failure | `500` + `"Internal server error"` + `data:null` | Error log |
| Panic | `500` via Recovery | Logged |
| Health dependency fail | `503` with health payload or failure message | — |

`ErrorHandler` renders a generic `500` (`"Internal server error"`) if an error is attached to `c.Errors` (e.g. by Gin itself on a render failure). No handler calls `c.Error`; handlers write JSON directly.

### Kafka / FCM / SMS

- Prefer **log + continue / return nil** over failing the consumer hard.
- Firebase not configured (`notificationSender == nil`) → `ErrNotificationSenderNotConfigured` logged per batch, batch dropped.
- Token lookup failure → warning, batch dropped.
- FCM chunk-level error → every message in that chunk recorded as failed; per-message failures counted; use case still returns `nil`.
- SMS: empty `SMS_ENDPOINT` → warning, nothing sent, treated as success.
- SMS: network/transport errors retried up to `sms.max_retries` (3 → 4 attempts total) with fixed `sms.retry_delay` (1500ms); request-construction errors are not retried.
- SMS HTTP status ≥400 is **logged but treated as success** by `sendOnce` (`return false, nil`); the response body is not inspected.

---

## 24. Reliability & Resilience

| Mechanism | Present? | Notes |
|---|---|---|
| Graceful shutdown | Yes | Cancel root ctx → HTTP Shutdown (bounded by `server.shutdown_timeout`) → Kafka Disconnect → notification batch flush (bounded by `batch_shutdown_timeout`) → Redis close → DB close → otelkit Shutdown (`main.go`) |
| Kafka reconnect backoff | Yes | Exponential from `retry_backoff` to `max_retry_backoff` for `Consume` errors; initial subscribe failure is not retried |
| Startup fail-fast | Yes | Config validation, migrations, Postgres ping, Redis instrumentation abort startup; Kafka and Firebase do not |
| Vault bootstrap retries | Yes | confkit default exponential retry (500ms base, ×2, 5s cap) within a 60s bootstrap timeout |
| SMS network retries | Yes | `MaxRetries` + delay; non-network “success” on 4xx is a risk |
| HTTP server timeouts | Yes | Read/Write/Shutdown |
| Postgres timeouts / pools | Yes | Dual pools |
| Redis pool timeouts | Yes | |
| Circuit breaker | **No** | |
| DLQ | **No** | |
| Idempotency keys | **No** explicit | Upsert is naturally idempotent per user |
| Distributed locks | **No** | |
| Leader election | **No** | |

---

## 25. Observability

### Logging

- Standard library `log/slog` + `otelkit/logkit` helpers (component, user id)
- **Not** Zap (contrary to older docs)

### Tracing

- `otelkit.New` at startup, configured from YAML `otel.*` + Vault `shared/otel` (`OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_VERSION`)
- OTLP endpoint normalized to `host:port` (`http://` / `https://` prefix stripped) by `NormalizeOTLPEndpoint`
- HTTP server instrumentation (`httpkit.Handler`) + `OtelRoute` (span name / `http.route` = route template)
- Outbound SMS HTTP client from `httpkit.NewClient()`
- Kafka `kafkakit.Consume`
- Redis `rediskit.Instrument`
- Postgres `pgkit` tracer + `pgkit.RecordStats` (+ optional slow-query / full-query logger)
- `main` calls `ClearOTLPProcessEnv` **after** config load to unset `OTEL_EXPORTER_OTLP_ENDPOINT`, `_INSECURE`, `_HEADERS` so the SDK does not override otelkit's explicit endpoint

### Metrics (OpenTelemetry counters)

Meter: `messenger-notification-service/notification_consumer`

- `notification_consumer.batch_processed`
- `notification_consumer.messages_processed`
- `notification_consumer.firebase_sent`
- `notification_consumer.firebase_failed`

Optional Postgres pool stats loop when enabled.

### Monitoring backends

Exporter is OTLP (`OTEL_EXPORTER_OTLP_ENDPOINT`). Grafana/Prometheus/Alertmanager wiring is **Unknown / Not identifiable from the current implementation** (collector-side).

---

## 26. Infrastructure Architecture

```mermaid
flowchart TB
    CI[GitLab CI develop / qa pipelines]
    Reg[Container registry]
    Host[Target host APP_DIR]
    Compose[docker-compose]
    Net[shared_network external]
    App[notification-service container :80]
    Mig[notification-service-migrate one-shot]
    Vault[(Vault KV v2)]

    CI -->|build/push| Reg
    CI -->|scp compose + .env, SSH up -d| Host
    Host --> Compose
    Compose --> App
    Compose --> Mig
    App --> Net
    App -->|AppRole bootstrap| Vault
    Mig -->|AppRole bootstrap| Vault
```

| Asset | Path | Notes |
|---|---|---|
| Dockerfile | `devops/dockerfiles/Dockerfile` | Builder `golang:1.25.0` (GOPROXY `mirror.abrha.net`), static `CGO_ENABLED=0` linux/amd64 builds of `main`, `migrate`, `configcheck`; runtime `alpine:3.20-tools`; copies CA certs, zoneinfo, and `config/config.*.yaml` then **removes `config.local.yaml`**; `WORKDIR /app`; `EXPOSE 80 50051` (HTTP, gRPC); `CMD ["./main"]`; no `USER` directive (runs as image default user) |
| Compose | `devops/docker-compose.yml` | Services `notification-service` (`restart: always`) and `notification-service-migrate` (`./migrate -cmd up`, `restart: "no"`); both receive only bootstrap env vars (`APP_ENV`, `CONFKIT_SERVICE`, `VAULT_ADDR`, `CONFKIT_PREFIX`, `CONFKIT_KV_MOUNT`, `VAULT_ROLE_ID`) and the Docker secret `notification_secret_id` (host file `/opt/messenger/secrets/messenger-notification-service`) mounted at `/run/secrets/vault_secret_id`; healthcheck `curl -f http://localhost/api/notifications/health` every 30s; external `shared_network` |
| Makefile | `Makefile` | `build`, `run`, `test`, `test-coverage`, `lint`, `docker-build` (uses `devops/dockerfiles/Dockerfile`), `docker-run`, `migrate-*` |
| K8s / Helm | — | **Not present** |

---

## 27. Configuration

**Evidence:** `internal/config/{config,load,secrets,duration,otel,mask}.go`, `config/config.{develop,qa,local}.yaml`, `cmd/configcheck/main.go`, `confkit v1.1.0`.

### Loading model

```text
process env (bootstrap only)
  → confkit.OptionsFromEnv()
  → confkit.New()                     (Vault AppRole login; skipped when APP_ENV=local)
  → config.Load()
       ├─ read ./config/config.{APP_ENV}.yaml  (non-secrets; relative to working dir)
       ├─ loader.Into(&cfg.Secrets)          (Vault KV v2, one read per path)
       └─ cfg.Validate(CONFKIT_SERVICE, APP_ENV)   (reports all problems at once)
  → loader.RevokeSelf()               (revokes the Vault token after loading)
```

There is no `.env` / `godotenv` loading and no in-code defaults for YAML values: every tuning value must be present in the YAML file and pass validation.

### Bootstrap environment variables (read by confkit)

| Variable | Required | Notes |
|---|---|---|
| `APP_ENV` | Yes | Selects `config.{APP_ENV}.yaml` and the Vault path segment; must equal `identity.environment`. Shipped YAMLs: `develop`, `qa`, `local` |
| `CONFKIT_SERVICE` | Yes | Vault `self/` path segment; must equal `identity.service_name` (`messenger-notification-service`) |
| `VAULT_ADDR`, `VAULT_ROLE_ID` | Yes, unless `APP_ENV=local` | AppRole login |
| `VAULT_SECRET_ID_FILE` | No | Default `/run/secrets/vault_secret_id` |
| `CONFKIT_KV_MOUNT` | No | Default `kv` |
| `CONFKIT_PREFIX` | No | Optional single path segment prepended to secret paths |
| `CONFKIT_TIMEOUT` | No | Go duration; confkit default `60s` |

### Vault secret paths

Logical tag → KV v2 secret path: `shared/<x>` → `[{prefix}/]{APP_ENV}/shared/<x>`; `self/<x>` → `[{prefix}/]{APP_ENV}/{CONFKIT_SERVICE}/<x>`.

| Logical path | Keys | Validation |
|---|---|---|
| `shared/postgres` | `POSTGRES_PRIMARY_{HOST,PORT,USER,PASSWORD}`, `POSTGRES_REPLICA_{HOST,PORT,USER,PASSWORD}` | All non-empty; ports 1–65535 |
| `shared/redis` | `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_DB` | Host non-empty; port 1–65535; DB integer ≥ 0; password may be empty |
| `shared/kafka` | `KAFKA_BROKERS` (comma-separated), `KAFKA_USERNAME`, `KAFKA_PASSWORD` | Brokers non-empty; credentials may be empty (SASL off) |
| `shared/otel` | `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_VERSION` | Both non-empty |
| `self/firebase` | `FIREBASE_PROJECT_ID`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_CREDENTIAL_FILE` | All empty (push disabled), or credential file set, or the full project/key/email trio; partial trio fails |
| `self/sms` | `SMS_ENDPOINT` | May be empty (SMS sending disabled) |

Every tagged key must **exist** at its Vault path (missing key/path → load error), even when its value is allowed to be empty. In `APP_ENV=local`, confkit reads each key from the process environment variable of the same name instead of Vault, and an unset **or empty** variable is an error — so "empty" values must be supplied as whitespace (trimmed later by validation/mappers).

### YAML sections (`config/config.{env}.yaml`)

| Section | Keys |
|---|---|
| `server` | `internal_port`, `api_base_url`, `read_timeout`, `write_timeout`, `shutdown_timeout` |
| `identity` | `service_name`, `environment` |
| `otel` | `service_name` (falls back to `identity.service_name` if blank), `namespace`, `deployment_environment`, `otlp_insecure`, `traces_sampler_arg` (0–1) |
| `redis` | `dial_timeout`, `read_timeout`, `write_timeout`, `pool_size`, `min_idle_conns`, `pool_timeout` |
| `kafka` | `client_id`, `version`, `sasl_mechanism`, `consumer_offset_initial`, `dial_timeout`, `read_timeout`, `write_timeout`, `retry_backoff`, `max_retry_backoff`, `group_id_send_notification`, `group_id_send_otp`, `topic_send_notification`, `topic_send_otp` |
| `postgres` | `primary.*` / `replica.*` (`database`, `sslmode`, `max_conns`, `min_conns`, `max_conn_lifetime`, `max_conn_idle_time`, `health_check_period`, `connect_timeout`), `application_name`, `default_query_timeout`, `default_transaction_timeout`, `log_slow_query_duration`, `enable_query_logging`, `enable_pool_stats`, `migrate_on_start` |
| `firebase` | `message_priority`, `message_ttl_seconds`, `call_message_ttl_seconds`, `send_each_chunk_size` |
| `sms` | `template`, `request_timeout`, `max_retries`, `retry_delay` |
| `app` | `user_device_ttl` |
| `notification_consumer` | `batch_size`, `batch_interval`, `batch_shutdown_timeout` |

Durations use Go syntax (`30s`, `500ms`, `30m`). The three shipped YAMLs differ mainly in `identity.environment` and `otel.deployment_environment`.

### Selected shipped values

| Key | Value |
|---|---|
| `server.internal_port` / `server.api_base_url` | `80` (local: `7452`) / `/api/notifications` |
| `grpc.enabled` / `grpc.port` | `true` / `50051` (local: `7453`) (full block in §15) |
| `server.read_timeout` / `write_timeout` / `shutdown_timeout` | `30s` / `30s` / `10s` |
| `app.user_device_ttl` | `86000s` |
| `redis.pool_size` / `min_idle_conns` | `100` / `10` |
| `firebase.*` | priority `high`; TTL `86400`; call TTL `120`; chunk `500` |
| `sms.*` | template `LoginOtp`; timeout `30s`; retries `3`; delay `1500ms` |
| `notification_consumer.*` | size `50`; interval `300ms`; shutdown `5s` |
| `postgres.migrate_on_start` | `true` |

### Config inspection

`cmd/configcheck` loads config exactly like the server, prints the number of Vault reads, env/service/local flag, YAML path, the full non-secret config as YAML, and each secret masked as `**** (N chars)` (`MaskSecret`), then revokes the token. It is built into the image as `./configcheck`.

---

## 28. CI/CD

**Evidence:** `devops/.gitlab-ci.yml`, `devops/pipes-develop/*.yml`, `devops/pipes-qa/*.yml`

| Item | Value |
|---|---|
| Platform | GitLab CI (runner tag `matfa-software-project`) |
| Image | `registry.hamdocker.ir/matfa/docker-images/docker:27.5.1` |
| Stages | `startup-develop-pipeline`, `deploy-develop-pipeline`, `startup-qa-pipeline`, `deploy-qa-pipeline` |
| Branch triggers | `develop` → develop jobs; `qa` → qa jobs |
| Dockerfile | `devops/dockerfiles/Dockerfile` |
| Deploy path | `APP_DIR` (global default `/opt/messenger/backend/notification-service`; also required in the decoded app config) |
| Registry base (develop) | `docker-images/software-project/messenger/backend/notification-service/develop` |
| Registry base (qa) | `docker-images/software-project/messenger/backend/notification-service/stage` |
| Image tag | `$CI_PIPELINE_ID` |

Pipeline flow per environment:

1. **startup-{env}**: decodes base64 CI variables `PRIVATE_DOCKER_REGISTRY`, `MESSENGER_{DEVELOP|QA}_SERVER`, `APPLICATION_{DEVELOP|QA}_CONFIG` into artifact files; requires keys `APP_ENV`, `CONFKIT_SERVICE`, `VAULT_ADDR`, `CONFKIT_PREFIX`, `CONFKIT_KV_MOUNT`, `VAULT_ROLE_ID`, `APP_DIR`; asserts `APP_ENV` is `develop` / `qa`.
2. **build-and-push-{env}**: `docker build` + `docker push`.
3. **publish-to-server-{env}**: renames the app config to `.env` (used by Compose for variable interpolation), substitutes `APPLICATION_IMAGE` in the compose file, `scp`s compose + `.env` to `APP_DIR`, then `docker compose up -d` over SSH.

The Vault secret-id file on the host (`/opt/messenger/secrets/messenger-notification-service`) is **not** created by the pipeline. No test or lint stage runs in CI.

**Rollback procedure:** Unknown / Not identifiable from the current implementation beyond redeploying a prior image tag manually.

---

## 29. Security Architecture

| Control | Status |
|---|---|
| Gateway-trusted user id | Yes (`X-User-ID`) |
| Input validation | Strong on HTTP body/header; weaker on Kafka payloads |
| Generic client error messages | Yes (limits information disclosure) |
| TLS termination | Unknown (infra outside service); SMS/FCM use HTTPS clients |
| Rate limiting / CORS | **Not implemented** in this service |
| Secret management | Vault KV v2 via confkit AppRole; secret-id delivered as a Docker secret file; Vault token revoked right after config load; secrets never in YAML; `configcheck` masks secrets |
| Secrets in logs | Startup log prints service, version, environment, YAML path only; Postgres log prints hosts/ports, not credentials |
| Encryption at rest | Unknown / delegated to Postgres/Redis operators |

### Obvious risks from source inspection (non-exhaustive)

1. Trusting `X-User-ID` without local auth.
2. SMS gateway HTTP ≥400 treated as success.
3. Kafka invalid payloads / soft-fail still commit offsets.
4. No multi-tenant authorization checks on device write beyond header presence/format.
5. Postgres `sslmode: disable` in all shipped YAMLs.

---

## 30. Performance Architecture

| Lever | Config / code |
|---|---|
| Notification consumer batching | size 50 / 300ms (YAML) |
| FCM `SendEach` chunking | 500 (YAML; adapter falls back to 500 if ≤ 0) |
| Redis MGet/MSet for multi-user token lookup | cache-aside |
| Parallel save + cache delete | `UserDeviceUseCase` WaitGroup |
| Parallel health pings | Redis + Kafka (Kafka ping opens a new Sarama client each call) |
| DB pools | primary 20 / replica 40 (YAML) |
| Redis pool | size 100 (YAML) |
| Slow batch warning | > 2s in notification use case |
| JSON body cap | 1 MiB |

High throughput path: Kafka notification consumer → batch → token resolve → FCM.

---

## 31. Dependency Map

```text
messenger-notification-service
 ├── PostgreSQL (Primary write, Replica read)   [sync]
 ├── Redis                                      [sync]
 ├── Kafka                                      [async consume]
 ├── Firebase Cloud Messaging                   [sync HTTPS, optional]
 ├── SMS HTTP gateway                           [sync HTTPS, optional endpoint]
 ├── HashiCorp Vault (confkit, KV v2)           [startup only]
 └── OTLP collector (otelkit, gRPC)             [telemetry]
```

**No synchronous calls to other Messenger microservices** appear in this repository.

---

## 32. Critical End-to-End Flows

### A. Register push token

```text
Client → API Gateway → POST /api/notifications/v1/user-devices/push-token
  → UserIDValidator
  → BindJSON + VOs
  → UserDeviceUseCase.SavePushToken
  → Postgres Primary upsert || Redis DEL
  → 200 { message: success, data: null }
```

```mermaid
sequenceDiagram
    participant C as Client
    participant G as Gateway
    participant H as UserDeviceHandler
    participant UC as UserDeviceUseCase
    participant DB as Postgres Primary
    participant R as Redis

    C->>G: POST push-token
    G->>H: + X-User-ID
    H->>H: validate
    H->>UC: SavePushToken
    par
        UC->>DB: Upsert user_devices
    and
        UC->>R: DEL notification:devices:userId
    end
    UC-->>H: nil
    H-->>C: 200 success
```

### B. Push notification delivery

```text
Upstream → Kafka send-notification
  → NotificationConsumer.Handle (validate type, enqueue)
  → batch flush
  → NotificationSenderUseCase.SendBatch
  → UserDeviceService tokens (Redis/DB)
  → Firebase SendEach (Data = payload only + Android priority/TTL; no title/body)
  → metrics/logs (errors soft-fail)
```

Kafka offset is marked when the event is enqueued, before the steps after "batch flush".

### C. SMS OTP delivery

```text
Upstream → Kafka send-sms
  → SMSConsumer (parse, TTL minutes, coerce SMS type)
  → SMSUseCase (skip if TTL>5)
  → SMSGateway POST application/x-www-form-urlencoded receptor/token/template
       (skipped if SMS_ENDPOINT empty; network errors retried)
  → Kafka offset marked regardless of outcome
```

### D. Health

```text
Orchestrator → GET /health → parallel Redis Ping + Kafka Ping → 200/503
```

---

## 33. Architecture Decisions

| Decision | Observable reason | Alternatives / trade-offs |
|---|---|---|
| Hexagonal ports in Go internal layout | Clear boundaries for FCM/SMS/DB | Slight complexity vs flat package |
| PostgreSQL replacing Mongo (migration comment) | Relational upsert + CHECK constraint | Migration comment still mentions Mongo mapping |
| One device per user (PK `user_id`) | Simple upsert model | Cannot store phone + web tokens simultaneously |
| Kafka for send path; HTTP only for registration | Decouple producers from FCM latency | Harder sync ACK to callers |
| Cache-aside Redis | Faster multi-user token reads | Stale risk if invalidation fails |
| Soft-fail consumers | Avoid poison-pill blocking | Possible silent drop / loss |
| Generic HTTP validation errors | Security / less info leak | Harder client debugging |
| Optional Firebase | Service can boot without push credentials | Pushes no-op with logged error |
| otelkit over ad-hoc Zap | Shared Matfa observability stack | Older docs still mention Zap |
| YAML (non-secrets) + Vault via confkit (secrets) | Per-environment files in repo; secrets only in Vault; token revoked after load | Startup depends on Vault reachability; every Vault key must exist even when optional |

Where rationale is not in code: *The implementation is observable, but the original rationale cannot be determined from the source code.*

---

## 34. Technical Debt & Risks

| Finding | Location | Impact | Severity |
|---|---|---|---|
| FCM messages are data-only (no `Notification` block; the service holds no title/body text) | `firebase/notification_sender.go` | Clients must render from `Data`; nothing shows in the notification tray unless the app builds it | High |
| `notificationType` not forwarded to FCM `Data` | `notification_consumer.go`, `notification_sender_usecase.go` | Clients cannot distinguish types unless producers duplicate it inside `payload` | Medium |
| SMS HTTP ≥400 treated as success | `sms/sms_gateway.go` `sendOnce` | Silent OTP failure | High |
| Upsert overwrites `created_at` | `postgres/sql.go` | Loses original creation timestamp | Medium |
| One device per user | migration PK | Multi-platform users overwrite each other | High (product) |
| Kafka mark-always + notification offset marked at enqueue | `kafka/client.go`, `notification_consumer.go` | Message loss on transient failures, crashes, or shutdown | High |
| Initial `Subscribe` failure not retried | `cmd/server/main.go`, `kafka/client.go` | If Kafka is down at startup, the topic is never consumed until restart while `/health` may later report `ok` | High |
| Cache `DEL` runs concurrently with DB upsert; reads from Replica | `user_device_usecase.go`, `user_device_service.go` | Stale token can be re-cached for up to `user_device_ttl` (86000s) | Medium |
| Health omits Postgres | `HealthCheckUseCase` | Traffic to broken DB still “healthy” | Medium |
| Kafka health ping creates a new Sarama client per request | `kafka/client.go` `Ping` | Extra broker connections and latency per health probe | Low |
| Invalid SMS type → OTP | `sms_consumer.go` | Unexpected sends | Medium |
| Makefile `docker-run` publishes `4003:4003`, but the container listens on `server.internal_port` (`80`) | `Makefile`, `config/*.yaml` | Local docker target unreachable on the mapped port | Low |
| Runtime image has no `USER` directive | `devops/dockerfiles/Dockerfile` | Process runs as the base image's default user | Low |
| Startup migrations plus compose migrate container | `config/*.yaml` `migrate_on_start: true`, `docker-compose.yml` | Two migration runners per deploy | Low |

---

## 35. Glossary

| Term | Meaning |
|---|---|
| FCM | Firebase Cloud Messaging |
| Push token | Device registration token stored for a user |
| `X-User-ID` | Trusted identity header from gateway |
| Cache-aside | Read cache first; on miss load DB and populate cache |
| Soft-fail | Log error but acknowledge/continue without failing the pipeline hard |
| Primary/Replica | Write vs read Postgres pools |
| otelkit | Matfa OpenTelemetry helper library |
| confkit | Matfa config bootstrap library: Vault AppRole login, KV v2 reads via `vault:"path:KEY"` tags, local env fallback |
| `APP_ENV` | Environment selector for YAML file and Vault paths (`develop`, `qa`, `local`) |

---

## 36. Appendix

### A. Repository layout (actual)

```text
cmd/server/main.go
cmd/migrate/main.go
cmd/configcheck/main.go
config/config.{develop,qa,local}.yaml
internal/config/                       (YAML + Vault config, validation)
internal/domain/{entity,valueobject,repository,service,errors}
internal/application/{command,port/input,port/output,usecase}
internal/infrastructure/{cache,config,messaging/kafka,notification/firebase,persistence/postgres,sms}
internal/presentation/http/{handler,middleware,request,response,router}
internal/presentation/grpc/{handler,interceptor,pb/notificationv1}
internal/mocks/
proto/notification/v1/
migrations/
devops/{dockerfiles/Dockerfile,docker-compose.yml,.gitlab-ci.yml,pipes-develop,pipes-qa}
docs/{ARCHITECTURE.md}
Makefile
go.mod
```

A local `.env` may exist in a developer checkout but is git-ignored and not read by the code (local mode reads process environment variables).

### B. What is explicitly absent

gRPC health service, GraphQL, WebSocket, OpenAPI, Kafka producer, DLQ, outbox, cron, K8s manifests, MongoDB, Zap logger package, HTTP notify endpoint, multi-device schema, JWT auth, rate limiting, README (none in tree).

### C. Documentation vs code — corrected discrepancies

| Former doc claim | Actual code |
|---|---|
| Go 1.24.2 / Zap / MongoDB | Go 1.25.0 / slog+otelkit / PostgreSQL |
| HTTP notify endpoint | **Not registered** |
| Tracing not wired | otelkit fully wired |
| Kafka producer present | **Consumer-only** |
| Only `chat:direct:new` | Also `call:incoming`, `call:ended` |
| No automated tests | 34 `*_test.go` files |
| Redis/Kafka optional | Redis/Kafka/Postgres/OTel secrets required at startup (Vault) |
| `.env` + `godotenv` config, `SERVER_PORT` default `4003` | YAML + Vault via confkit; port from `server.internal_port` (`80`) |
| `Dockerfile.stage`, `pipes-stage`, non-root `appuser` | `devops/dockerfiles/Dockerfile`, `pipes-develop` + `pipes-qa`, no `USER` directive |
| `USER_DEVICE_TTL` 3600s, migrate-on-start `false`, SMS template `OTP` | YAML `86000s`, `true`, `LoginOtp` |

### D. Key evidence index

| Topic | Paths |
|---|---|
| Wiring / shutdown | `cmd/server/main.go` |
| Config | `internal/config/*`, `config/config.*.yaml`, `internal/infrastructure/config/from_app.go`, `internal/infrastructure/persistence/postgres/config.go` |
| Migrations | `migrations/*`, `internal/infrastructure/persistence/postgres/migrate.go`, `cmd/migrate/main.go` |
| Routes | `internal/presentation/http/router/router.go` |
| gRPC | `proto/notification/v1/*.proto`, `internal/presentation/grpc/*` |
| Validation | `internal/presentation/http/request/bind.go` |
| Domain VOs | `internal/domain/valueobject/*` |
| Schema | `migrations/000001_init.up.sql` |
| Kafka consumers | `internal/infrastructure/messaging/kafka/consumer/*` |
| FCM | `internal/infrastructure/notification/firebase/*` |
| SMS | `internal/infrastructure/sms/sms_gateway.go` |
| CI/CD | `devops/.gitlab-ci.yml`, `devops/pipes-develop/*`, `devops/pipes-qa/*` |
| Container / deploy | `devops/dockerfiles/Dockerfile`, `devops/docker-compose.yml` |

### E. Second-pass review checklist

- [x] Single service documented
- [x] Both REST endpoints documented
- [x] Both Kafka topics documented
- [x] Postgres + Redis documented
- [x] FCM + SMS integrations documented
- [x] Auth model (gateway trust) documented
- [x] Critical E2E flows documented
- [x] Infra/CI assets documented
- [x] gRPC server (SavePushToken only, no health) documented
- [x] Absences (gRPC health/WS/cron/K8s) explicit
- [x] Prior doc contradictions called out
- [x] Risks tied to source locations

---

*End of architecture document.*
