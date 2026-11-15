# User Account Service — Architecture Document

> **Source of truth:** implementation under `src/` as of the current repository state.  
> Where prior documentation disagreed with code (notably MongoDB claims), **code wins**.  
> Items that cannot be determined from this repository are marked **Unknown / Not identifiable from the current implementation**.  
> **API surface:** this document describes the service as a **gRPC-only** system. Client and peer traffic use protobuf RPCs; there is no public REST/HTTP API contract.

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
14. [gRPC Architecture](#14-grpc-architecture)
15. [WebSocket Architecture](#15-websocket-architecture)
16. [Data Architecture](#16-data-architecture)
17. [Database Architecture](#17-database-architecture)
18. [Cache Architecture](#18-cache-architecture)
19. [Event & Messaging Architecture](#19-event--messaging-architecture)
20. [Authentication & Authorization](#20-authentication--authorization)
21. [State Machines](#21-state-machines)
22. [Error Handling](#22-error-handling)
23. [Reliability & Resilience](#23-reliability--resilience)
24. [Observability](#24-observability)
25. [Infrastructure Architecture](#25-infrastructure-architecture)
26. [Configuration](#26-configuration)
27. [CI/CD](#27-cicd)
28. [Security Architecture](#28-security-architecture)
29. [Performance Architecture](#29-performance-architecture)
30. [Dependency Map](#30-dependency-map)
31. [Critical End-to-End Flows](#31-critical-end-to-end-flows)
32. [Architecture Decisions](#32-architecture-decisions)
33. [Technical Debt & Risks](#33-technical-debt--risks)
34. [Glossary](#34-glossary)
35. [Appendix](#35-appendix)

---

## 1. Executive Summary

`user-account-service` is a Go microservice in the messenger platform’s **user-management** group. It is the **system of record** for a user’s account profile and preference settings:

| Owned capability | Write surface | Read surface |
|---|---|---|
| User profile (display name, username, bio, birth date) | gRPC (external) | gRPC (external) |
| Privacy settings | gRPC (external) | gRPC (external + internal) |
| Notification settings | gRPC (external) | gRPC (external + internal) |

**Technical shape (from code):**

- **Hexagonal / clean architecture** with domain entities & value objects, application use cases, and infrastructure adapters
- **gRPC server** exposing two protobuf services on one listen port (`presentation/server/unified_server.go`)
- **PostgreSQL** (primary + replica pools via `pgx`) — migration comment notes a former Mongo mapping
- **Redis** cache-aside for profile/settings (+ shared block-list reads)
- **Kafka** producer (`UserProfileUpdated`) and one consumer (`user-account-populate` → settings cache warm-up)
- **Configuration** via `confkit`: non-secrets from `config/config.{env}.yaml`, secrets from Vault (or process env when `APP_ENV=local`)
- **OpenTelemetry** via shared `otelkit`
- **Wire** DI (`di/wire.go` declares the graph; `di/wire_gen.go` is maintained by hand)

This service does **not** implement end-user authentication itself. External gRPC identity is trusted from gateway-injected `x-user-id`. Internal gRPC peer calls use static `x-api-key`.

---

## 2. System Purpose

### Problem solved

Messenger clients and internal services need a consistent place to store and query:

- How a user presents themselves (name, username, bio)
- Who can see presence / photo / status / calls / groups
- How the client should notify the user

### Product responsibility

Own and serve **account-level profile + preference state** for a user identified by an opaque string `userId`.

### Out of scope (not in this repo)

- Login / OTP / JWT issuance
- Contact graph, chat messages, media binary storage
- Writing the Redis block list (`block:user:*`) — this service only **reads** it
- Writing `birthDate` via API — VO + DB column exist; **no gRPC write**

---

## 3. Business Domain

The domain is **user account preferences** within a messaging product analogous to Telegram-style settings.

### Core question the domain answers

> For user `U`, what is their public-facing profile, and what preference flags control privacy and notifications?

### Bounded context

**User Account** — separate from Auth, Blocking, Chat, Presence. Integration is via:

- Gateway-injected identity (`x-user-id`)
- Shared Redis block set (read-only)
- Kafka events (profile updated out; cache warm-up requests in)
- gRPC reads/writes for clients and other services

---

## 4. Business Capabilities

| Capability | Description |
|---|---|
| **Manage profile** | Update display name, bio; read own or another user’s profile (username is read-only) |
| **Manage privacy** | Full-replace update of visibility enums and privacy toggles |
| **Manage notifications** | Full-replace update of the push notifications flag |
| **Serve privacy/notification to peers** | Internal gRPC reads (single + batch privacy) |
| **Expose profile + settings over gRPC** | External RPCs for gateway/client traffic; internal RPCs for microservice peers |
| **Warm settings cache** | On `user-account-populate`, write missing `account:privacy:*` / `account:notification:*` keys from Postgres (`SET NX`) |
| **Announce profile change** | Publish `UserProfileUpdated` after successful profile mutations |
| **Hide bio when blocked** | When requester views another profile, hide bio if target blocks requester |

---

## 5. Actors & Roles

| Actor | How they interact | Evidence |
|---|---|---|
| **End user (client app)** | gRPC via API gateway (`UserAccountExternalService`) | Proto `user_account.external`; metadata `x-user-id` |
| **API Gateway** | Injects `x-user-id`; TLS termination assumed upstream | Auth interceptor trusts metadata; no JWT validation in-service |
| **Internal services** | gRPC with `x-api-key` (`UserAccountInternalService`) | `presentation/grpc/interceptor/auth_interceptor.go` |
| **new-apigateway-socket (external)** | Publishes `user-account-populate` on IDENTIFY when a settings cache key is missing | Comment in `infrastructure/messaging/kafka/topic.go` |
| **Block service (external)** | Owns Redis `block:user:<id>` SET | Read via `BlockedUsersCacheAdapter`; writer **Unknown** |
| **Ops / CI** | Deploy develop/qa via compose; run migrations | `devops/`, `cmd/migrate`, compose service `user-account-migrate` |

There are **no in-service roles/permissions** (no RBAC model). Authorization is effectively “caller’s `x-user-id` may only mutate own settings.”

---

## 6. Business Entities

```mermaid
erDiagram
    USER ||--|| USER_PROFILE : has
    USER ||--|| PRIVACY_SETTINGS : has
    USER ||--|| NOTIFICATION_SETTINGS : has

    USER_PROFILE {
        string user_id PK
        string display_name
        string username
        string bio
        timestamptz birth_date
    }
    PRIVACY_SETTINGS {
        string user_id PK
        string last_seen_visibility
        string profile_photo_visibility
        string status_visibility
        bool read_receipts_enabled
        string calls_visibility
        string groups_visibility
        bool two_step_verification_pin_enabled
    }
    NOTIFICATION_SETTINGS {
        string user_id PK
        bool push_notifications_enabled
    }
```

Domain entity types live in `src/domain/entity/`:

- `UserProfileDomain`
- `PrivacySettingsDomain`
- `NotificationSettingsDomain`

Each is keyed by `UserID` value object. There are **no foreign keys** between tables; ownership is logical by `user_id`.

---

## 7. Business Rules

### Profile

| Rule | Implementation |
|---|---|
| Display name 2–64 Unicode runes after sanitization | `valueobject.NewDisplayName` + `SanitizeDisplayName` |
| Bio ≤ 300 Unicode runes after sanitization; empty allowed | `valueobject.NewBio` + `SanitizeBio` |
| Profile text is sanitized before validate/store (NFC, strip controls/HTML/`javascript:`/event handlers) | `valueobject/sanitize.go` |
| Username 3–30 chars, letter start, `[A-Za-z0-9_]`, security-pattern deny-list, reserved names blocked | `valueobject.NewUsername` (read/persist only; no update RPC) |
| Username index is **non-unique** (empty usernames can duplicate) | Migration comment + `idx_user_profiles_username` |
| Cannot fetch “other user” profile with own id as `targetUserId` (exact string comparison of caller vs target) | `ErrInvalidTargetUserID` |
| `targetUserId` on profile-by-id / display-name must parse as UUID v7 | `shared/uuid.ParseV7` + `NewUserIDv7` |
| Hide bio if target’s block list contains requester | `shouldHideBio` + Redis SISMEMBER |
| Create profile on write when `FindByUserID` returns **any** error (not only “not found”) | Update use cases construct a new domain object; see §33 for the overwrite risk |

### Privacy

| Rule | Implementation |
|---|---|
| Visibility ∈ {`everyone`,`contacts`,`nobody`} (case-sensitive, surrounding whitespace trimmed) | Proto fields → DTO `Normalize()` → `Validate()` via `NewVisibility`; re-checked in the use case |
| Bool fields required on full replace | `UpdatePrivacySettings` request mapping |
| Defaults on new entity: all visibility `everyone`, read receipts `true`, 2FA pin `false` | `NewPrivacySettingsDomain` |

### Notifications

| Rule | Implementation |
|---|---|
| `pushNotificationsEnabled` required on update | `UpdateNotificationSettings` request mapping |
| Default: push `true` | `NewNotificationSettingsDomain` |

### Identity

| Rule | Implementation |
|---|---|
| UserID trimmed, non-empty, ≤100 bytes, printable ASCII 32–126 | `NewUserID` (auth interceptor, use cases, Kafka consumer) |
| Target id for other-user reads must be UUID v7 | `NewUserIDv7` (`GetUserProfileById`, `GetDisplayName`) |

### Capability flow template (applied to writes)

```text
Client / Internal caller
  ↓
Transport auth (x-user-id or x-api-key)
  ↓
Request validation (proto fields and/or VO constructors)
  ↓
Business rules (block bio hide, defaults)
  ↓
State change on domain entity
  ↓
Persistence (Postgres Save)
  ↓
Cache invalidate or async Set
  ↓
Events / side effects (Kafka UserProfileUpdated on profile writes)
  ↓
gRPC status + response
```

---

## 8. System Context

```mermaid
flowchart LR
    Client[Mobile/Web Client]
    GW[API Gateway]
    UAS[user-account-service]
    PG[(PostgreSQL Primary/Replica)]
    Redis[(Redis)]
    Kafka{{Kafka}}
    Sock[new-apigateway-socket]
    Block[Block Service]
    Peers[Other Internal Services]
    Vault[(Vault)]
    OTEL[OTLP Collector]

    Client --> GW
    GW -->|gRPC external + x-user-id| UAS
    Peers -->|gRPC internal + x-api-key| UAS
    UAS --> PG
    UAS --> Redis
    UAS -->|publish UserProfileUpdated| Kafka
    Sock -->|user-account-populate| Kafka
    Kafka -->|consume| UAS
    Block -->|writes block:user:*| Redis
    UAS -->|reads block:user:*| Redis
    UAS -->|secrets at startup| Vault
    UAS --> OTEL
```

**Unknown / Not identifiable from the current implementation:** exact gateway product, which services call internal gRPC, who writes block keys.

---

## 9. High-Level Architecture

```mermaid
flowchart TB
    subgraph Presentation
        GRPC[gRPC Internal + External services]
        MW[Auth / Logging Interceptors]
        Server[gRPC Server]
    end

    subgraph Application
        UC[Use Cases]
        PortsIn[Inbound Ports]
        PortsOut[Outbound Ports]
        DTO[Request/Response DTOs]
        Mapper[Mappers]
    end

    subgraph Domain
        Ent[Entities]
        VO[Value Objects]
    end

    subgraph Infrastructure
        PGRepo[Postgres Repositories]
        RedisCache[Redis Cache Adapters]
        KProd[Kafka Producer]
        KCons[Kafka Consumer]
    end

    Cfg[internal/config - confkit YAML + Vault]
    DI[di - Wire container]

    Server --> GRPC
    GRPC --> MW --> UC
    UC --> Ent
    UC --> VO
    UC --> PortsOut
    PortsOut --> PGRepo
    PortsOut --> RedisCache
    PortsOut --> KProd
    KCons --> UC
    Cfg --> DI
    DI --> Server
```

---

## 10. Service Architecture

```text
user-account-service
 ├── Responsibility: account profile + preference SoR
 ├── Business Capabilities: profile, privacy, notifications, cache warm-up, profile events
 ├── API
 │   ├── gRPC user_account.external (client / gateway)
 │   └── gRPC user_account.internal (microservice peers)
 ├── Internal Components
 │   ├── domain/{entity,valueobject}
 │   ├── application/{usecase,port,dto,mapper}
 │   ├── presentation/{grpc,server}
 │   ├── infrastructure/{persistence/postgres,cache/redis,messaging/kafka}
 │   ├── internal/config (confkit YAML + Vault)
 │   ├── shared/uuid
 │   └── di (Wire composition root)
 ├── Database: PostgreSQL (3 tables)
 ├── Cache: Redis (4 owned key families + shared block set)
 ├── Events
 │   ├── Publish: user-account-settings-updated / UserProfileUpdated
 │   └── Consume: user-account-populate / populate-account-{privacy,notification}-cache
 ├── External Dependencies: Gateway, new-apigateway-socket (Kafka), Block (Redis), Vault, OTLP
 └── Infrastructure: one Dockerfile + docker compose; GitLab CI develop/qa deploy; no K8s manifests in repo
```

### Entry points

| Entry | Path | Role |
|---|---|---|
| Service process | `src/cmd/main.go` | `confkit` load + Vault token revoke → clear `OTEL_EXPORTER_OTLP_*` env → otelkit → Wire container → start Kafka consumer → gRPC server → graceful shutdown |
| Migrate CLI | `src/cmd/migrate/main.go` | `-cmd up\|down\|goto\|version\|force [-arg N]` via golang-migrate on the primary DSN |
| Config check CLI | `src/cmd/configcheck/main.go` | Loads YAML + secrets, prints resolved non-secret config and masked secrets, then revokes the Vault token |
| Local runner | `src/run.local.sh` | Sources `src/.env` (or `../.env`), sets `APP_ENV=local`, `CONFKIT_SERVICE=user-account-service`, runs `cmd/main.go` |

### Startup failure policy

| Dependency | On failure at startup |
|---|---|
| Config (YAML / Vault / validation) | Process exits (`log.Fatalf`) |
| PostgreSQL (both pools must ping; optional migrate-on-start) | Container init fails → process exits |
| Redis (ping) | Container init fails → process exits |
| Kafka admin/producer (`kafka.enabled: true`) | Warning logged; producer becomes a no-op |
| Kafka consumer group creation | Error logged; service keeps serving gRPC |

---

## 11. Internal Architecture

### Pattern demonstrated by code

| Pattern | Evidence |
|---|---|
| **Hexagonal / Ports & Adapters** | `application/port/in`, `application/port/out`, infra adapters |
| **Clean layering** | domain ← application ← presentation/infrastructure |
| **DDD-lite** | Entities + Value Objects with invariants; no full aggregates/event sourcing |
| **Repository** | Postgres repos implementing out ports |
| **DI (Wire)** | `di/wire.go`, `di/wire_gen.go` |
| **Event-driven (partial)** | Kafka publish/consume for profile update & settings cache warm-up |
| **CQRS** | **Not used** (same models for read/write) |
| **Outbox / Saga / Event sourcing** | **Not present** |

### Dependency direction

```text
presentation   → application (in-ports, DTOs) + domain/valueobject (metadata validation, error mapping)
application    → domain + otelkit/logkit (logging)
infrastructure → application (out-ports, in-ports for consumers, response DTOs stored in Redis) + domain
domain         → stdlib + golang.org/x/text (NFC) + shared/uuid (google/uuid); no infrastructure imports
di             → everything (composition root)
```

The Redis adapters serialize the application **response DTOs** (not domain entities) as JSON, so the cached shape equals the gRPC read shape.

### Layer responsibilities

| Layer | Responsibility |
|---|---|
| `presentation` | gRPC binding, auth/logging interceptors, status mapping |
| `application` | Orchestration, cache strategy, soft-fail defaults, event publish triggers |
| `domain` | Invariants, VO construction, sanitization, entity mutation |
| `infrastructure` | Postgres, Redis, Kafka adapters |
| `internal/config` | YAML + secrets loading and validation |
| `di` | Composition root |

### Request flow (gRPC write, generic)

```text
gRPC server → logging interceptor → auth interceptor
  → service method: map proto → DTO / VO construction
  → Use case: VO construction → repo.FindByUserID (replica) → entity mutation → repo.Save (primary, UPSERT)
  → async goroutine: cache Set/Delete (+ Kafka publish for profile)
  → gRPC OK (empty response) or status error
```

---

## 12. Domain Architecture

### Value objects (`src/domain/valueobject/`)

| VO | Invariants |
|---|---|
| `UserID` | trim; non-empty; ≤100 bytes; printable ASCII (metadata / general) |
| `UserID` (target) | `NewUserIDv7`: `github.com/google/uuid` parse + version 7; stored as canonical lowercase hyphenated string |
| `DisplayName` | sanitize → 2–64 runes; printable text |
| `Username` | trim; 3–30; regex; security deny-list; reserved (read/persist only; no update RPC) |
| `Bio` | sanitize → ≤300 runes; empty OK; newlines allowed |
| `BirthDate` | optional; not future; age ≥13; ≤150 years |
| `Visibility` | everyone / contacts / nobody (trimmed, case-sensitive) |

### Entities

**UserProfileDomain** — mutable fields via `UpdateDisplayName`, `UpdateBio`. No `UpdateUsername` / `UpdateBirthDate` methods.

**Privacy / Notification** — `UpdateAllSettings(...)` full replace; timestamps updated. `NotificationSettingsDomain` holds only `pushNotificationsEnabled` (default `true`).

**Rehydration from Postgres** — `models.go` rebuilds entities through the VO constructors and **ignores their errors**: a stored value that no longer passes current VO rules (e.g. a reserved username, an invalid visibility string) is read back as the VO zero value (`""`, empty list, `nil` birth date). Only an invalid `user_id` fails the read.

### Domain events

No in-process domain event bus. The only outward “domain-ish” event is the Kafka envelope `UserProfileUpdated` published from the application layer after profile persistence.

### Repositories (ports)

- `UserProfileRepository`
- `PrivacySettingsRepository` (+ batch `FindByUserIDs`)
- `NotificationSettingsRepository`

---

## 13. API Architecture

The only synchronous public API is **gRPC**, split into two protobuf services:

1. **External** (`user_account.external`) — client-facing via API gateway (`x-user-id`)
2. **Internal** (`user_account.internal`) — microservice peers only (`x-api-key`)

Both services share one TCP listen port (`server.external_port`).

**WebSocket:** none.

gRPC status codes are the client-visible error contract (`Unauthenticated`, `InvalidArgument`, `Internal`). There is no separate numeric application error-code envelope for RPC clients.

---

## 14. gRPC Architecture

Protos are split into two services/packages (Go dirs are `internalsvc` / `externalsvc` because a Go path segment named `internal` is import-restricted):

| Surface | Proto | Protobuf package | Go import | gRPC service |
|---|---|---|---|---|
| **Internal** | `src/proto/internalsvc/user_account_internal.proto` | `user_account.internal` | `user-account-service/proto/internalsvc` | `UserAccountInternalService` |
| **External** | `src/proto/externalsvc/user_account_external.proto` | `user_account.external` | `user-account-service/proto/externalsvc` | `UserAccountExternalService` |

| Surface | Auth metadata | Visibility | Identity |
|---|---|---|---|
| **Internal** | `x-api-key` (= Vault `GRPC_SERVER_API_KEY`) | Not gateway-exposed; microservice peers only | Target `userId`(s) in request |
| **External** | `x-user-id` (gateway-injected) | Client via API gateway | Caller from metadata; never trusted from request body |

### Internal RPCs (`x-api-key`) — `UserAccountInternalService`

| RPC | Request | Response | Notes |
|---|---|---|---|
| `GetUserPrivacySettings` | `userId` | `userId` + 7 privacy fields | Peer lookup of any user |
| `GetUsersPrivacySettings` | `repeated userIds` | `settings[]` in request order | Batch 1–100; missing → defaults |
| `GetUserNotificationSettings` | `userId` | `userId`, `pushNotificationsEnabled` | Fields 3–9 `reserved` |

### External RPCs (`x-user-id`) — `UserAccountExternalService`

| RPC | Request | Response | Notes |
|---|---|---|---|
| `GetUserProfile` | empty | profile fields | Own profile; caller from `x-user-id` |
| `GetUserProfileById` | `targetUserId` (UUID v7) | profile fields | Other user; rejects self-target |
| `GetDisplayName` | `targetUserId` (UUID v7) | `displayName` | Other user; no block check |
| `UpdateDisplayName` | `displayName` | empty | Domain 2–64 runes after sanitize |
| `UpdateBio` | `bio` (empty clears) | empty | Domain ≤300 runes after sanitize |
| `GetPrivacySettings` | empty | 7 privacy fields | Own privacy |
| `UpdatePrivacySettings` | full privacy fields | empty | Full replace |
| `GetNotificationSettings` | empty | `pushNotificationsEnabled` | Own notifications |
| `UpdateNotificationSettings` | `pushNotificationsEnabled` | empty | Full replace |

**Auth interceptor:** prefix-routed on full method — `/user_account.external.UserAccountExternalService/` → `x-user-id`; everything else (including internal) → `x-api-key`. Streaming (reflection) stays API-key-only.  
**Interceptor order:** logging → auth (unary and stream)  
**Instrumentation:** `grpckit.ServerOption()` + logging interceptors (`x-request-id` metadata or a generated `req_<hex>` id)  
**Errors:** `Unauthenticated` for missing/invalid auth metadata; `InvalidArgument` for payload/domain validation; `Internal` for unexpected use-case failures  
**Generate:** `make proto`

External and internal RPCs reuse the same application use cases, so they share Redis cache keys, soft-fail defaults, and Kafka side effects on profile writes. Gateway is responsible for exposing only `UserAccountExternalService`.

### Side effects on writes

| RPC | DB | Cache | Kafka |
|---|---|---|---|
| `UpdateDisplayName`, `UpdateBio` | Save profile | Delete profile key (async) | `UserProfileUpdated` (async) |
| `UpdatePrivacySettings` | Save privacy | Set privacy cache (async) | — |
| `UpdateNotificationSettings` | Save notification | Set notification cache (async) | — |

### Read soft-fail behavior

Read use cases return **empty/default DTOs with gRPC OK** instead of not-found/internal when the user id is invalid, the record is missing, or the repository read fails. None of them currently return an error, so the presentation `Internal` branches for those reads are unreachable today.

| Read | Missing row | Other repository error | Cached? |
|---|---|---|---|
| Profile (own / other) | Empty profile | Empty profile | Not cached |
| Privacy / Notification | Entity defaults | Response defaults | Defaults cached only for “not found” (`domain.ErrNotFound`) |

---

## 15. WebSocket Architecture

**Not implemented.** No Socket.IO / websocket handlers exist in this repository.

---

## 16. Data Architecture

```mermaid
flowchart LR
    UAS[user-account-service]
    Primary[(Postgres Primary - writes)]
    Replica[(Postgres Replica - reads)]
    Redis[(Redis)]

    UAS -->|Save/Delete| Primary
    UAS -->|Find| Replica
    UAS -->|Get/Set/Delete/SISMEMBER| Redis
```

**Ownership:** this service owns four Postgres tables and four Redis key patterns. It shares Redis namespace for blocks but does not own writes.

**Consistency model:** single-row upserts; no multi-table transactions for settings updates.

**Read/write routing:** every repository read (`QueryRow`/`Query`), including the `FindByUserID` that update use cases perform before `Save`, goes to the **replica** pool; writes (`Exec`) go to the **primary**. Replication lag is therefore visible to read-modify-write paths and to cache refills (see §33).

---

## 17. Database Architecture

**Engine:** PostgreSQL  
**Access:** `jackc/pgx/v5` dual pool (Primary / Replica). The replica pool sets `default_transaction_read_only=on`; both pools must ping at startup.  
**Timeouts:** each statement gets `postgres.default_query_timeout` (5s in YAML) unless the caller's deadline is sooner; transactions use `default_transaction_timeout` (15s).  
**Migrations:** `golang-migrate` embedded FS under `infrastructure/persistence/postgres/migrations/`, always applied on the primary DSN. Applied by `postgres.migrate_on_start: true` (all YAML files) during container init, and by the one-shot compose service `user-account-migrate` (`./migrate -cmd up`).

| Version | Change |
|---|---|
| `000001_init` | Creates the four tables (incl. `data_usage_settings`, dropped in 000005) + `idx_user_profiles_username` |
| `000002_drop_notification_sound_vibration` | Drops `sound_enabled`, `vibration_enabled` |
| `000003_drop_notification_do_not_disturb` | Drops `do_not_disturb_mode` |
| `000004_drop_notification_preview_mute` | Drops `show_preview`, `mute_all_chats`, `mute_group_chats`, `mute_private_chats` |
| `000005_drop_data_usage_settings` | Drops the `data_usage_settings` table (data-usage feature removed) |

### Tables

#### `user_profiles`

| Column | Type | Notes |
|---|---|---|
| `user_id` | TEXT PK | Opaque string |
| `display_name` | TEXT NOT NULL DEFAULT '' | |
| `username` | TEXT NOT NULL DEFAULT '' | Non-unique index |
| `bio` | TEXT NOT NULL DEFAULT '' | |
| `birth_date` | TIMESTAMPTZ NULL | No write RPC |
| `created_at` / `updated_at` | TIMESTAMPTZ | |

Index: `idx_user_profiles_username` (**non-unique** by design).

#### `privacy_settings`

PK `user_id`; visibility TEXT defaults `'everyone'`; `read_receipts_enabled` TRUE; `two_step_verification_pin_enabled` FALSE.

#### `notification_settings`

PK `user_id`; `push_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE`; `created_at` / `updated_at`. (All other notification columns were dropped by migrations 000002–000004.)

### Constraints

- Primary keys only
- No FKs, no CHECK enums (enforced in Go)
- No UNIQUE on username

### Transaction boundaries

Repository Save operations are per-entity `INSERT … ON CONFLICT (user_id) DO UPDATE` statements that keep the original `created_at`. The profile upsert overwrites `display_name`, `username`, `bio` and `birth_date` together. `DB.WithTx` exists but no repository uses it.

### “Not found” signalling

| Repository | `FindByUserID` on missing row |
|---|---|
| Privacy, Notification | `domain.ErrNotFound` |
| Profile | Wrapped `pgx.ErrNoRows` (not `domain.ErrNotFound`) |

---

## 18. Cache Architecture

**Client:** `github.com/redis/go-redis/v9` + `otelkit/rediskit`  
**Strategy:** cache-aside (read-through on miss; delete or set after write)  
**TTL:** per key family from YAML `redis.cache_ttl.{profile,privacy,notification}` (default `720h` = 30 days in every environment); required positive at startup by `config.Validate`

| Key | Pattern | Operations |
|---|---|---|
| Profile | `account:profile:<userId>` | Get/Set/Delete |
| Privacy | `account:privacy:<userId>` | Get/Set/Delete + GetMany/SetMany |
| Notification | `account:notification:<userId>` | Get/Set/Delete |
| Block list | `block:user:<blockerId>` (SET) | SISMEMBER only |

**Connection:** Vault `shared/redis` host/port/password/db; pool and timeouts from YAML `redis.*`. Values are JSON-encoded response DTOs.

**Write policy per family:**

| Family | After gRPC write | On read miss |
|---|---|---|
| Profile | Async `DEL` | Async `SET` only when the row was found |
| Privacy / Notification | Async `SET` of the new value | Async `SET` (row or “not found” defaults) |
| Privacy / Notification (Kafka warm-up) | — | `SET NX` with the same TTL (§19) |

**Failure behavior:** any cache `GET` error (not only a miss) falls through to Postgres; `GetMany` pipeline errors are treated as all-miss. Async set/delete errors are logged by the Redis connection and otherwise ignored (`_ = cache...`).

**Blocked bio flow:**

```text
GetUserProfileById
  → load target profile (cache/DB)
  → BlockedUserPort.IsUserBlocked(requester, target)
      → SISMEMBER block:user:<target> <requester>
  → if blocked, clear Bio in response only (does not mutate DB or the cached copy)
  → Redis error → treated as not blocked (fail-open)
```

---

## 19. Event & Messaging Architecture

**Broker:** Apache Kafka via IBM Sarama `v1.60.0`  
**Toggle:** YAML `kafka.enabled` (`true` in local/develop/qa). When `false`, no admin/producer is created and the consumer does not start.  
**Brokers / SASL:** Vault `shared/kafka` (`KAFKA_BROKERS` comma-separated, `KAFKA_USERNAME`, `KAFKA_PASSWORD`). SASL/PLAIN is enabled when username and password are both non-empty; config validation currently requires both.

```mermaid
flowchart LR
    UAS[user-account-service]
    Down[Downstream consumers]

    UAS -->|UserProfileUpdated| T1[topic: user-account-settings-updated]
    T1 --> Down
    GW[new-apigateway-socket] -->|populate-account-*-cache| T3[topic: user-account-populate]
    T3 -->|group user-account-service.user-account-populate| UAS
```

### Produced

| Topic | Action | Payload (data) | When |
|---|---|---|---|
| `user-account-settings-updated` | `UserProfileUpdated` | `{ "userId": "..." }` | After successful name/bio update |

Envelope: `{ "id": "msg_<unix-nanos>", "action": "UserProfileUpdated", "data": { "userId": "..." }, "timestamp": "<RFC3339 UTC>", "metadata": { "service": "user-account-service", "version": "1.0.0" } }`. Record headers: `action`, `timestamp`, `service`, `version`.

**Message key:** the envelope `id` (`msg_<unix-nanos>`), not the user id — so events for one user are not guaranteed to land on the same partition.

**Topic ensure (on connect):** only `user-account-settings-updated` and `user-account-populate` are created when missing, with `kafka.topic_partitions` partitions (3 in YAML), `kafka.replication_factor` (1 in YAML), retention 7d, cleanup `delete`. Existing topics are not altered.

Producer: one `SyncProducer` (for `user-account-settings-updated`), `WaitForAll`, Snappy, hash partitioner, **Retry.Max=5**. Publishing runs in a detached goroutine (it does not block or affect the gRPC response); failures are only logged.

### Consumed

| Topic | Group | Action expected | Effect |
|---|---|---|---|
| `user-account-populate` | `user-account-service.user-account-populate` | `populate-account-privacy-cache` | `PopulatePrivacySettingsCache` — build `account:privacy:{userId}` from Postgres |
| `user-account-populate` | `user-account-service.user-account-populate` | `populate-account-notification-cache` | `PopulateNotificationSettingsCache` — build `account:notification:{userId}` from Postgres |

#### Cache warm-up (`user-account-populate`)

- **Producer:** `new-apigateway-socket`, on IDENTIFY, when `account:privacy:{userId}` or `account:notification:{userId}` is missing in Redis. The contract is owned by the gateway and must not change.
- **Message key:** `userId` (one user's requests land on one partition).
- **Payload:** `{ "id": "<uuidv7>", "action": "<action>", "data": { "userId": "<uuidv7>" } }` — no `timestamp`/`metadata`; the decoded `Timestamp` stays zero and is not validated.
- **Consumer:** `UserAccountPopulateConsumer` (`infrastructure/messaging/kafka/consumer/user_account_populate_consumer.go`) → `SettingsCachePopulateUseCase`. The topic is ensured on connect together with `user-account-settings-updated` (see “Topic ensure” below).
- **Write policy — SET NX + TTL:** the use case writes via `SetIfAbsent` (Redis `SET NX`, TTL `redis.cache_ttl.privacy` / `.notification`), with the same JSON as the Get path (`SettingsMapper`). An existing key is left untouched, so duplicate requests (several devices connecting) are idempotent and a value written by a concurrent `Update*Settings` is never overwritten with stale data.
- **Missing row:** `domain.ErrNotFound` → the entity defaults (same as `Get*Settings`) are cached.
- **Retry policy:** malformed JSON, missing/blank `userId`, an invalid `userId` (`in.ErrPopulateInvalidUserID`) and unknown actions are logged and committed (discarded). Postgres or Redis errors are returned, the offset is not committed and the message is re-consumed. Unlike the Get path, a Postgres error never caches defaults, since that would hide the user's real settings for the whole TTL.

**Consumer config:** Sarama protocol version `V2_6_0_0`, initial offset **oldest**, round-robin rebalance, same SASL settings as the producer. Each message is wrapped in `kafkakit.Consume` (tracing).

**Delivery / retry:** handler error → `ConsumeClaim` returns, the offset is not marked, the session ends and `Consume` is called again immediately, so the message is re-read from the last committed offset. There is **no backoff and no retry limit**: a persistently failing message blocks its partition for that consumer group. Malformed/unknown messages logged and skipped (committed).

**Ordering / partitioning / DLQ:** hash partitioner on the envelope id for produce; no DLQ implementation in this repo.

---

## 20. Authentication & Authorization

### External gRPC (client / gateway)

```mermaid
sequenceDiagram
    participant C as Client
    participant G as API Gateway
    participant S as user-account-service

    C->>G: gRPC call + user session/token
    Note over G: Token validation happens here<br/>(Unknown from this repo)
    G->>S: UserAccountExternalService + x-user-id
    S->>S: NewUserID(metadata)
    alt invalid/missing
        S-->>G: Unauthenticated
    else ok
        S->>S: RPC/use case scoped to that userId
        S-->>G: OK / InvalidArgument / Internal
    end
```

- **No JWT/OAuth/session validation inside this service**
- Writes are implicitly self-scoped (user id from `x-user-id`)
- `GetUserProfileById` / `GetDisplayName` forbid `target == requester` (exact string comparison)

### Internal gRPC (peers)

- Static shared secret: first value of metadata `x-api-key` vs Vault `self/config:GRPC_SERVER_API_KEY`
- Failure (no metadata, no key, wrong key) → `Unauthenticated`
- Target user identity comes from the request payload (`userId` / `userIds`)

### Kafka

- No message-level authentication; trust is whatever the broker's SASL/ACLs enforce

### Roles / scopes

**Not implemented** in this service.

---

## 21. State Machines

Settings entities are effectively **document replacements**, not multi-state lifecycles. There is no `ACTIVE/SUSPENDED` account state here.

Closest lifecycle:

```mermaid
stateDiagram-v2
    [*] --> Absent
    Absent --> Present: first successful Save (upsert-style create)
    Present --> Present: UpdateAllSettings / Update*
    Absent --> [*]
```

`BirthDate` VO encodes age rules but has no API-driven transitions.

Visibility values are **enums**, not state machines.

---

## 22. Error Handling

### Domain

Typed sentinel errors on VOs (`ErrDisplayNameTooShort`, `ErrInvalidVisibility`, …) plus `domain.ErrNotFound`.

### gRPC mapping

| Condition | gRPC status | Notes |
|---|---|---|
| Missing/invalid `x-user-id` or `x-api-key` | `Unauthenticated` | Auth interceptor |
| Payload / domain validation errors | `InvalidArgument` | `isClientValidationError` / proto field checks |
| Unexpected use case failures (e.g. `Save`) | `Internal` | Logged via `logkit` |
| Reflection / streaming without API key | `Unauthenticated` | Stream interceptor |

### Kafka

- Invalid payload / wrong action → log + skip
- Cache populate: invalid `userId` (`in.ErrPopulateInvalidUserID`) → log + skip; Postgres/Redis failure → return error → retry via uncommitted offset

### Propagation

Errors bubble from domain → use case → presentation. Async cache/event failures are often swallowed (`_ =`).

---

## 23. Reliability & Resilience

| Concern | Implementation |
|---|---|
| Graceful shutdown | SIGINT/SIGTERM → gRPC `GracefulStop` → `Container.Close` (stop consumer, close Kafka, Redis, Postgres; own 10s timeout) → otelkit shutdown. The whole sequence is bounded by YAML `server.shutdown_timeout` (30s); exceeding it exits with code 1 |
| Kafka producer retries | Sarama Retry.Max = 5 |
| Kafka consumer retry | Immediate re-consume on handler error; no backoff/limit |
| Circuit breaker | **Not present** |
| Distributed lock | **Not present** |
| Idempotency | Cache warm-up uses `SET NX` |
| Postgres timeouts | Per statement `postgres.default_query_timeout` (5s); transaction 15s |
| Postgres pools | Lifetime jitter 10% of `max_conn_lifetime`; health-check period and connect timeout from YAML |
| Kafka optional | If Kafka connect fails while enabled, DI warns and continues with nil connection (producer no-ops). The populate consumer does not depend on that connection and still tries to start its own consumer group |
| Health readiness | Process-level only — **does not probe** Redis/Postgres/Kafka |

---

## 24. Observability

### Logging

- `log/slog` + `otelkit/logkit` attributes (`Component`, `UserID`, `RequestID`, …)
- gRPC logging interceptors: request id from `x-request-id` metadata, otherwise `req_<8 hex>` generated for logs
- Sarama's internal logger is redirected to slog
- Optional Postgres query logging (`postgres.enable_query_logging`, debug level) and slow-query warnings (`postgres.log_slow_query_duration`, 500ms)
- **No** local `shared/logging` package (stale docs claimed otherwise)

### Tracing / metrics

- Bootstrap: `otelkit.New` with service name/namespace/environment from YAML, version and OTLP endpoint from Vault (`http(s)://` prefix stripped), `otel.traces_sampler_arg` ratio. `OTEL_EXPORTER_OTLP_{ENDPOINT,INSECURE,HEADERS}` are unset from the process env after config load
- gRPC: `grpckit.ServerOption`
- Redis: `rediskit.Instrument`
- Kafka: `kafkakit.Produce` / `kafkakit.Consume`
- Postgres: `pgkit` query tracer on both pools and `pgkit.RecordStats` (always); periodic pool-stats log lines only when `postgres.enable_pool_stats` is true

### Health

Process health is owned by `HealthUseCase` (`"healthy"` / uptime). It is **not dependency-aware** (does not probe Redis/Postgres/Kafka). Operational probes are defined in compose/deployment, not as part of the gRPC API contract.

### Monitoring backends

OTLP exporter configured; Prometheus/Grafana wiring is **outside this repo** (Unknown beyond OTLP).

---

## 25. Infrastructure Architecture

```mermaid
flowchart TB
    CI[GitLab CI develop / qa]
    Registry[Private container registry]
    Host[Deploy host via SSH]
    Compose[docker-compose.yml + .env bootstrap vars]
    Net[shared_network external]
    App[user-account-service container]
    Mig[user-account-migrate one-shot container]
    SecretID[docker secret: Vault secret_id]
    Vault[(Vault)]

    CI --> Registry
    CI --> Host
    Host --> Compose
    Compose --> App
    Compose --> Mig
    App --> Net
    Mig --> Net
    SecretID --> App
    SecretID --> Mig
    App --> Vault
    Mig --> Vault
```

| Artifact | Path / detail |
|---|---|
| Dockerfile | `devops/dockerfiles/Dockerfile`: builder `golang:1.25.0` builds static `user-account-service` and `migrate` binaries (linux/amd64); runtime `alpine:3.20-tools`; copies `config/config.*.yaml` into `/app/config/` and deletes `config.local.yaml`; `EXPOSE 80`; `CMD ["./user-account-service"]` |
| Compose | `devops/docker-compose.yml`: service `user-account-service` (`restart: always`, healthcheck) and `user-account-migrate` (`./migrate -cmd up`, `restart: "no"`), both on external network `shared_network`, no published ports |
| Bootstrap env (compose) | `APP_ENV`, `CONFKIT_SERVICE`, `VAULT_ADDR`, `CONFKIT_PREFIX`, `CONFKIT_KV_MOUNT`, `VAULT_ROLE_ID` |
| Vault secret_id | Docker secret from host file `/opt/messenger/secrets/user-account-service`, mounted at `/run/secrets/vault_secret_id` (confkit's default path) |
| CI | `devops/.gitlab-ci.yml` + `devops/pipes-develop/*` and `devops/pipes-qa/*` |

No `.env` file and no log volume are mounted into the container; all non-secret configuration is baked into the image as YAML.

**Kubernetes / Helm:** **not present** in this repository.

**Compose listen port:** `server.external_port: 80` in `config.develop.yaml` and `config.qa.yaml` (local uses 8094).

---

## 26. Configuration

Loaded by `internal/config.Load` using `github.com/matfagroup/confkit` (`cmd/main.go` → `loadAndRevoke`). There is no Viper, godotenv or `.env.sample`.

### Bootstrap (process environment, read by `confkit.OptionsFromEnv`)

| Variable | Required | Purpose |
|---|---|---|
| `APP_ENV` | Yes | Selects `config/config.{APP_ENV}.yaml` and the Vault path segment; `local` switches secrets to process env |
| `CONFKIT_SERVICE` | Yes | Vault `self/` path segment; must equal YAML `identity.service_name` |
| `VAULT_ADDR`, `VAULT_ROLE_ID` | Yes unless `APP_ENV=local` | Vault AppRole login |
| `VAULT_SECRET_ID_FILE` | No | Defaults to `/run/secrets/vault_secret_id` |
| `CONFKIT_KV_MOUNT`, `CONFKIT_PREFIX`, `CONFKIT_TIMEOUT` | No | KV v2 mount, optional path prefix, timeout |

The Vault token is revoked right after loading, before the DI graph is built. The YAML file is searched in `./config/` then `../config/` (the Go module lives in `src/`).

### Non-secrets (YAML `config/config.{local,develop,qa}.yaml`)

| Section | Keys (values in develop/qa) |
|---|---|
| `server` | `external_port` (80; local 8094), `run_mode` (`release`; local `debug`), `shutdown_timeout` 30s, `read_timeout` 15s, `write_timeout` 15s, `idle_timeout` 60s |
| `identity` | `service_name` (must equal `CONFKIT_SERVICE`), `environment` (must equal `APP_ENV`) |
| `otel` | `service_name`, `namespace` (`messaging`), `deployment_environment`, `otlp_insecure` (true), `traces_sampler_arg` (1.0, must be 0–1) |
| `redis` | `dial_timeout` 5s, `read_timeout` 3s, `write_timeout` 3s, `idle_timeout` 500ms, `pool_size` 10, `pool_timeout` 4s, `cache_ttl.{profile,privacy,notification}` 720h |
| `kafka` | `enabled` (true), `topic_partitions` 3, `replication_factor` 1 |
| `postgres` | `primary` / `replica` (`database`, `sslmode`, `max_conns` 20/40, `min_conns` 2/4, `max_conn_lifetime` 30m, `max_conn_idle_time` 5m, `health_check_period` 30s, `connect_timeout` 5s), `application_name`, `migrate_on_start` (true), `default_query_timeout` 5s, `default_transaction_timeout` 15s, `log_slow_query_duration` 500ms, `enable_query_logging`, `enable_pool_stats` |

`Config.Validate` reports all problems at once: required strings, positive durations, valid ports, pool invariants, and every secret below must be non-empty (ports and Redis DB must be integers).

### Secrets (Vault KV, or process env with the same key names when `APP_ENV=local`)

| Vault path | Keys |
|---|---|
| `shared/postgres` | `POSTGRES_{PRIMARY,REPLICA}_{HOST,PORT,USER,PASSWORD}` |
| `shared/redis` | `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_DB` |
| `shared/kafka` | `KAFKA_BROKERS`, `KAFKA_USERNAME`, `KAFKA_PASSWORD` |
| `shared/otel` | `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_VERSION` |
| `self/config` | `GRPC_SERVER_API_KEY` |

`OTEL_SERVICE_VERSION` is the single process version (startup log + telemetry resource). For local runs, `src/run.local.sh` sources these 18 keys from `src/.env` (or `../.env`); real values must never be committed or documented.

---

## 27. CI/CD

**Platform:** GitLab CI (`devops/.gitlab-ci.yml`)

Two identical pipelines, selected by branch (`only: develop` / `only: qa`):

| Stage | Job | What it does |
|---|---|---|
| `startup-{develop,qa}-pipeline` | `startup-{develop,qa}` | Decodes base64 CI variables (`PRIVATE_DOCKER_REGISTRY`, `MESSENGER_{DEVELOP,QA}_SERVER`, `APPLICATION_{DEVELOP,QA}_CONFIG`) into `docker.env`, `server.env`, `app.env` artifacts; checks that `app.env` has `APP_ENV CONFKIT_SERVICE VAULT_ADDR CONFKIT_PREFIX CONFKIT_KV_MOUNT VAULT_ROLE_ID APP_DIR` and that `APP_ENV` matches the branch |
| `deploy-{develop,qa}-pipeline` | `build-and-push-*` | Builds `devops/dockerfiles/Dockerfile` and pushes `<registry>/<BASE_IMAGE_DEVELOP or BASE_IMAGE_STAGE>:$CI_PIPELINE_ID` (qa uses the `.../stage` image path) |
| `deploy-{develop,qa}-pipeline` | `publish-to-server-*` | Substitutes the image into `docker-compose.yml`, copies it plus `app.env` (as `.env`) to `$APP_DIR` over SCP, runs `docker compose up -d` over SSH |

There is no test, lint or vet stage in CI.

**Local/dev tooling (`Makefile`):**

- `make proto` / `generate` / `run` / `build` (`run` and `build` depend on `generate` → `proto`)
- `make migrate-up|down|version|force|goto` (wraps `go run ./cmd/migrate`)
- `src/run.local.sh` for a local run with `APP_ENV=local`

**Rollback:** not defined as a first-class pipeline in-repo (Unknown beyond redeploying a previous image tag).

**Production pipeline:** not present in this repository — Unknown.

---

## 28. Security Architecture

| Control | Detail |
|---|---|
| Edge identity | Gateway `x-user-id` trust model |
| Service auth | gRPC API key (plain `!=` comparison, not constant-time) |
| Input validation | Proto field checks + domain VOs |
| Content sanitization | Profile name/bio: NFC + strip HTML/scripts/controls (`sanitize.go`); SQL via parameterized queries |
| TLS | Assumed at gateway; service listens cleartext on the configured port; Postgres `sslmode: disable` in YAML |
| Kafka | SASL/PLAIN when credentials are set (always, given current validation) |
| Secrets | Vault KV via AppRole (`secret_id` as a docker secret file); token revoked after load; `APP_ENV=local` reads them from process env (`src/.env` via `run.local.sh`, never committed) |
| gRPC reflection | Enabled (schema discoverable to authenticated clients) |

### Risks discovered (documentation only)

1. Trusting `x-user-id` without in-service cryptographic verification — compromise of gateway = impersonation
2. Process health is not dependency-aware — ready may be true while DB is down

---

## 29. Performance Architecture

| Area | Detail from code |
|---|---|
| Cache TTL | 30 days by default (`redis.cache_ttl` in YAML) — reduces Postgres read load for hot settings |
| Privacy batch gRPC | Max 100 user IDs; Redis `GetMany`/`SetMany` pipelines |
| Postgres pools | YAML `postgres.primary/replica.max_conns` / `min_conns` (20/2 primary, 40/4 replica) |
| Redis pool | `redis.pool_size` 10, `pool_timeout` 4s |
| Query timeout | Default 5s |
| Async side effects | Cache set/delete and Kafka publish use goroutines + `context.WithoutCancel` |
| No pagination APIs | Settings are single-document per user |

High-throughput hotspot candidates: gRPC batch privacy and profile GET under cache miss — not load-tested in-repo.

---

## 30. Dependency Map

```text
user-account-service
 ├── API Gateway (sync gRPC external; identity injection)
 ├── Other internal services (sync gRPC internal reads)
 ├── PostgreSQL Primary (sync writes)
 ├── PostgreSQL Replica (sync reads)
 ├── Redis (sync cache + block SISMEMBER)
 ├── Kafka
 │   ├── produce: user-account-settings-updated
 │   └── consume: user-account-populate   (from new-apigateway-socket)
 ├── Block service (async/indirect via Redis keys it writes)
 ├── Vault (startup only: configuration secrets)
 └── OTLP collector (telemetry export)
```

---

## 31. Critical End-to-End Flows

### 31.1 Update display name

```mermaid
sequenceDiagram
    participant C as Client
    participant G as Gateway
    participant S as External gRPC Service
    participant UC as Profile UseCase
    participant PG as Postgres
    participant R as Redis
    participant K as Kafka

    C->>G: UpdateDisplayName + auth
    G->>S: + x-user-id
    S->>S: map proto + sanitize/validate
    S->>UC: UpdateDisplayName
    UC->>UC: NewDisplayName (sanitize + validate)
    UC->>PG: FindByUserID / Save sanitized value
    UC-->>S: nil
    S-->>C: OK
    UC--)R: Delete cache (async)
    UC--)K: UserProfileUpdated (async)
```

### 31.2 Get other user’s profile (with block bio hide)

```text
Client → Gateway → GetUserProfileById(targetUserId)
  → auth interceptor validates x-user-id (Unauthenticated if invalid)
  → targetUserId must be UUID v7 (canonicalised to lowercase), else InvalidArgument
  → targetUserId ≠ requester (exact string comparison), else InvalidArgument
  → cache/DB load target profile (cached copy keeps the bio)
  → Redis SISMEMBER block:user:<target> <requester>
  → if blocked, Bio="" in the returned copy
  → OK + profile fields
```

### 31.3 Settings cache warm-up

```text
new-apigateway-socket → Kafka topic user-account-populate
    {action:"populate-account-privacy-cache" | "populate-account-notification-cache", data:{userId}}
  → consumer group user-account-service.user-account-populate
  → Populate{Privacy,Notification}SettingsCache:
      load row from Postgres (NotFound → defaults) → SET NX with TTL (existing key left untouched)
  → invalid userId / bad envelope / unknown action → logged and committed
  → DB or Redis error → not committed, re-read
```

### 31.4 Internal privacy batch read

```text
Peer service → gRPC GetUsersPrivacySettings(userIds≤100)
  → x-api-key auth
  → PrivacySettingsUseCase.GetPrivacySettingsForUsers
  → Redis multi-get → Postgres FindByUserIDs for misses → defaults for invalid/missing
  → response list
```

---

## 32. Architecture Decisions

| Decision | Observable reason / consequence |
|---|---|
| Hexagonal layout with Wire | Clear testability; ports mocked in tests |
| Dual gRPC services (internal/external) | Separate auth models and exposure boundaries |
| Single gRPC listen port | One container port; simpler compose networking |
| Postgres dual pool | Read scaling via replica; writes pinned primary |
| Non-unique username index | Allows many empty usernames (no update RPC in this service) |
| Cache-aside Redis 30d TTL | Fast settings reads; long TTL → stale risk if invalidation fails |
| Kafka profile event only on profile fields | Privacy/notification changes do **not** emit events |
| Trust gateway `x-user-id` | Keeps service thin; security depends on gateway |
| Soft-fail empty responses on many reads | Callers see OK + empty defaults instead of not-found |
| Migration from Mongo to Postgres | Migration SQL comments; profile name/bio now use sanitization instead of SQL-keyword deny-lists |

Where rationale is not in code: marked as implementation-observable only.

---

## 33. Technical Debt & Risks

| Finding | Location | Impact | Severity |
|---|---|---|---|
| Stale prior ARCHITECTURE claimed Mongo / no tests | historical docs | Misleads engineers | High (docs) — **this document corrects it** |
| Health not dependency-aware | `health_usecase.go` | Ready may be true while DB down | Medium |
| Security substring deny-list still used when constructing Username VO | `security.go` | Possible false positives on usernames | Low |
| Async Kafka publish errors ignored by caller | profile use case goroutine | Downstream may miss updates | Medium |
| No birthDate write RPC | entity has field; no service method | Dead capability / incomplete product surface | Low |
| Block key TTL/writer unknown | Redis adapter read-only | Operational coupling | Medium |
| gRPC reflection on | `unified_server.go` | Schema exposure | Low |
| Compose listen port vs configurable `server.external_port` | compose + config | Misconfigured listen port breaks ops probes | Medium |
| Update use cases create a fresh entity on **any** `FindByUserID` error (not only not-found) and then upsert all columns | `*_usecase.go` update methods | A transient replica error during a name or bio update overwrites the other profile columns (bio/name, username, birth date) with empty values. Settings updates replace every field anyway, so only the profile is affected | High |
| Reads (including read-before-write and cache refills) hit the replica | `db.go` routing | Replication lag can re-cache stale data for the 30-day TTL right after a write deleted the key | Medium |
| Producer key is the message id, not the user id | `producer/kafka_producer.go` | No per-user ordering of `UserProfileUpdated` events | Low |
| Consumer retries with no backoff or limit | `consumer/*.go` | A poison message (persistent DB/Redis error) blocks its partition | Medium |
| The profile repository does not map missing rows to `domain.ErrNotFound` | postgres repositories | “Not found” and real DB errors are indistinguishable for those reads | Low |
| `make proto` writes to `src/proto/generated/`, but the committed generated code is in `src/proto/` | `Makefile` | Regenerating via Makefile does not update the code that is compiled | Low |

---

## 34. Glossary

| Term | Meaning |
|---|---|
| **UserID** | Opaque string identity from gateway (trimmed, 1–100 printable ASCII); only `targetUserId` must be a UUID v7 |
| **Visibility** | Privacy audience enum: everyone / contacts / nobody |
| **Cache-aside** | Read cache first; on miss load DB and populate cache |
| **External service** | `UserAccountExternalService` — client/gateway RPCs authenticated with `x-user-id` |
| **Internal service** | `UserAccountInternalService` — peer RPCs authenticated with `x-api-key` |
| **SoR** | System of Record |
| **VO** | Value Object with validation in constructor |

---

## 35. Appendix

### A. Tech stack (from `go.mod` / Dockerfile)

| Concern | Technology | Version |
|---|---|---|
| Language | Go | 1.25.0 |
| gRPC | google.golang.org/grpc | v1.82.1 |
| DB | pgx/v5 | v5.10.0 |
| Migrate | golang-migrate/v4 | v4.19.1 |
| Redis | go-redis/v9 | v9.21.0 |
| Kafka | IBM Sarama | v1.60.0 |
| DI | Google Wire | v0.7.0 |
| Config | matfagroup/confkit + gopkg.in/yaml.v3 | v1.1.0 / v3.0.1 |
| UUID | google/uuid | v1.6.0 |
| Observability | matfagroup/otelkit | v1.0.2 |
| Test | testify | v1.11.1 |

### B. Evidence index (key paths)

| Topic | Path |
|---|---|
| Entry | `src/cmd/main.go` |
| gRPC server | `src/presentation/server/unified_server.go` |
| gRPC services | `src/presentation/grpc/service/` |
| Auth interceptors | `src/presentation/grpc/interceptor/` |
| Proto | `src/proto/internalsvc/`, `src/proto/externalsvc/` |
| Migrations | `src/infrastructure/persistence/postgres/migrations/000001`–`000005` |
| Cache keys | `src/infrastructure/cache/redis/key/cache_keys.go` |
| Kafka topics | `src/infrastructure/messaging/kafka/topic.go`, `.../config/kafka_config.go` |
| Kafka consumers | `src/infrastructure/messaging/kafka/consumer/` |
| Domain VOs | `src/domain/valueobject/` |
| Request validation DTOs | `src/application/dto/request/` |
| DI | `src/di/wire_gen.go` (hand-maintained) |
| Config loading / validation | `src/internal/config/` |
| Non-secret config | `config/config.{local,develop,qa}.yaml` |
| Deployment | `devops/dockerfiles/Dockerfile`, `devops/docker-compose.yml`, `devops/pipes-{develop,qa}/` |

### C. Contradictions vs older documentation

| Old claim | Current code / this document |
|---|---|
| MongoDB persistence | PostgreSQL + migrations |
| `shared/logging` package | `otelkit/logkit` + slog |
| No tests | Extensive `*_test.go` coverage |
| REST as primary client API | gRPC external + internal only |
| Only 2–3 gRPC RPCs | Full external profile/settings surface + internal privacy/notification reads |
| Redis go-redis v7 | v9 |
| Sarama v1.43.3 | v1.60.0 |
| Dockerfile.prod Go 1.24.2 | Single `Dockerfile`, Go 1.25.0 |
| Viper + godotenv, `.env.sample` | confkit: YAML + Vault |
| `KAFKA_ENABLED` / `SERVER_*` env vars | YAML `kafka.enabled`, `server.*` |
| Stage pipelines (`pipes-stage`) | `pipes-develop` and `pipes-qa` |
| Notification settings with sound/vibration/preview/mute/DND | Only `pushNotificationsEnabled` |

### D. Open questions

1. Which services call `GetUsersPrivacySettings` / notification gRPC?
2. Who writes `block:user:*` and with what TTL?
3. How/when is `birth_date` populated?
4. Production deployment path beyond the develop/qa GitLab pipelines

---

*End of document. Regenerated from repository source; do not reintroduce Mongo-era or REST-as-primary assumptions without verifying code.*
