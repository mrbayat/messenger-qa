# Architecture Document — `user-blocked-service`

> **Source of truth:** this document was reverse-engineered from the current implementation under `src/` and `devops/`.  
> Where prior documentation disagreed with code, **code wins**.  
> Items that cannot be determined from this repository are marked **Unknown / Not identifiable from the current implementation**.

**Module:** `user-blocked-service` (`src/go.mod`)  
**Language / runtime:** Go **1.25.0**  
**Primary frameworks:** gRPC, pgx/v5 (PostgreSQL), golang-migrate, go-redis/v9, Sarama Kafka, confkit, otelkit

---

## 1. Executive Summary

`user-blocked-service` is a production-oriented Go microservice in the messenger **user-management** group. It is the authoritative store for:

1. **User block relationships** (who blocked whom)
2. **User reports** (who reported whom)

It exposes a gRPC API (`blocked.v1`) behind a trusted API gateway that injects caller identity via metadata `x-user-id`. `GET /health` is the only remaining HTTP endpoint (ops probe). Persistence is PostgreSQL, accessed through separate Primary (write) and Replica (read) connection pools. A Redis SET cache accelerates listing blocked users. Kafka carries outbound `UserBlocked` / `UserUnblocked` events and inbound cache-warm commands (`action=user-blocked-populate`) on `user-blocking-events`.

The service implements a **hexagonal / ports-and-adapters** layout with a thin domain layer for block invariants, application use cases for orchestration, and infrastructure adapters for Postgres, Redis, and Kafka.

---

## 2. System Purpose

### Problem solved

In a messaging product, users must be able to:

- Prevent another user from interacting with them (**block**)
- Reverse that restriction (**unblock**)
- Inspect their current block list
- Report another user for moderation

### System responsibility

This service owns block and report **data and APIs**. It does **not**:

- Enforce messaging/call delivery rules itself (downstream consumers of Kafka events / other services do that — **Unknown** which services)
- Authenticate tokens (gateway responsibility)
- Moderate reports or notify moderators (no workflow beyond persistence)

### Role within the larger messenger platform

```text
Client → API Gateway (auth + inject x-user-id) → user-blocked-service (gRPC)
                                                      ├── PostgreSQL primary/replica (source of truth)
                                                      ├── Redis (block-list cache)
                                                      └── Kafka topic user-blocking-events
```

---

## 3. Business Domain

### Domain name

**User Blocking & Reporting** within User Management.

### Core concepts

| Concept | Meaning |
|---------|---------|
| Blocker | Authenticated user who creates a block |
| Blocked user | Target of a block |
| Block relationship | Directed edge `blocker → blocked` |
| Reporter | Authenticated user filing a report |
| Reported user | Target of a report |
| Report | Directed edge `reporter → reported` (idempotent) |

### What the business is *not*

- No multi-party blocks, no group blocks
- No report reasons/categories/evidence in this service
- No unblock event for reports (reports are append-only create)

---

## 4. Business Capabilities

| Capability | API | Idempotent? |
|------------|-----|-------------|
| Block a user | `BlockedUserService.BlockUser` | Yes — existing pair is still success |
| Unblock a user | `BlockedUserService.UnblockUser` | Yes — missing pair is success with `alreadyUnblocked` |
| List blocked users | `BlockedUserService.ListBlockedUsers` | Read-only |
| Report a user | `UserReportService.ReportUser` | Yes — duplicate treated as success |
| Health probe | `GET /health` | Ops |
| Warm block cache | Kafka `action=user-blocked-populate` | Skip if Redis key exists |

---

## 5. Actors & Roles

| Actor | How identified | What they can do |
|-------|----------------|------------------|
| End user (authenticated) | `x-user-id` gRPC metadata from gateway | Block / unblock / list / report **as themselves** |
| Ops / orchestrator | Kafka producer of `user-blocked-populate` | Trigger cache population for a user |
| Downstream services | Kafka consumers of `UserBlocked` / `UserUnblocked` | React to block changes (**Unknown** which services) |
| Platform operators | Compose / CI / health | Deploy and monitor |

**No RBAC** inside this service. Authorization is “caller acts only on their own identity from `x-user-id`.”

---

## 6. Business Entities

### 6.1 BlockedUser

**Evidence:** `src/domain/entity/blocked_user.go`

| Field | Type | Notes |
|-------|------|-------|
| `ID` | string | Domain generates UUID; persisted as-is in the `id UUID` column |
| `BlockerID` | string | Caller |
| `BlockedID` | string | Target |
| `BlockedAt` | time (UTC) | Set at creation |

**Lifecycle:** created on first successful block → deleted on unblock. No soft-delete.

### 6.2 UserReport

**Evidence:** `src/domain/entity/user_report.go`

| Field | Type | Notes |
|-------|------|-------|
| `ID` | string | UUID at creation; persisted as-is in the `id UUID` column |
| `ReporterUserID` | string | Caller |
| `ReportedUserID` | string | Target |
| `CreatedAt` | time (UTC) | Set at creation |

**Lifecycle:** create-only. Duplicates rejected at DB unique index and mapped to success at the API.

### Domain model diagram

```mermaid
erDiagram
    USER ||--o{ BLOCKED_USER : "blocks as blocker"
    USER ||--o{ BLOCKED_USER : "is blocked"
    USER ||--o{ USER_REPORT : "reports as reporter"
    USER ||--o{ USER_REPORT : "is reported"

    BLOCKED_USER {
        string id
        string blockerId
        string blockedId
        time blockedAt
    }
    USER_REPORT {
        string id
        string reporterUserId
        string reportedUserId
        time createdAt
    }
```

> `USER` is a logical actor identity (opaque string ID). There is **no User entity** in this repository.

---

## 7. Business Rules

### Block rules

**Evidence:** `src/domain/service/blocked_user_domain_service.go`, `src/pkg/validation/user_id.go`

1. Blocker and blocked IDs must be non-empty after trim.
2. IDs must be ≤ 100 bytes and contain no ASCII control characters.
3. A user **cannot block themselves**.
4. Blocking an already-blocked pair is **idempotent** (return existing; no new event).
5. Unblocking a non-existent pair is success with `alreadyUnblocked: true` (gRPC OK).

### Report rules

**Evidence:** `src/application/usecase/user_report_usecase.go`

1. Reporter and reported IDs must pass the same ID validation.
2. A user **cannot report themselves**.
3. Duplicate `(reporter, reported)` is a business-success at the API (idempotent create).

### Capability flow template (block)

```text
Actor (x-user-id)
  ↓
Business Action: BlockUser(blockedId)
  ↓
Validation: Normalize/Valid user IDs
  ↓
Business Rules: not self; empty rejected; existing = idempotent
  ↓
State Change: create BlockedUser if new
  ↓
Persistence: Postgres INSERT … ON CONFLICT DO NOTHING (unique constraint)
  ↓
Events / Side Effects: Kafka UserBlocked only when the pair is new; Redis SAdd always (async)
  ↓
Result: empty gRPC response
```

---

## 8. System Context

```mermaid
flowchart LR
    Client[Messenger Client]
    GW[API Gateway / Proxy]
    UBS[user-blocked-service]
    Postgres[(PostgreSQL<br/>primary + replica)]
    Redis[(Redis)]
    Kafka[[Kafka]]
    Other[Other services<br/>Unknown consumers/producers]
    OTLP[OTLP Collector]

    Client --> GW
    GW -->|"x-user-id + gRPC"| UBS
    UBS --> Postgres
    UBS --> Redis
    UBS --> Kafka
    Other --> Kafka
    Kafka --> Other
    Kafka -->|"user-blocking-events<br/>user-blocked-populate"| UBS
    UBS --> OTLP
```

**Unknown / Not identifiable from the current implementation:**

- Exact gateway product and JWT/session mechanism
- Producers of `user-blocked-populate`
- Consumers of `UserBlocked` / `UserUnblocked`
- How user IDs are minted (auth service elsewhere suggests UUID, but this service accepts any ≤100-byte string without ASCII control characters)

---

## 9. High-Level Architecture

```mermaid
flowchart TB
    subgraph Ingress
        GRPC[gRPC Server]
        MW[Recovery + Logging + Auth + Errors]
        H[gRPC Handlers]
        Health[GET /health]
    end

    subgraph Application
        UC[Use Cases]
        DTO[DTOs + Validation]
        Ports[Input/Output Ports]
    end

    subgraph Domain
        Ent[Entities]
        DS[BlockedUserDomainService]
        DE[Domain Events]
        Err[Domain Errors]
    end

    subgraph Infrastructure
        PgRepo[Postgres Repositories]
        RedisCache[Redis / NoOp Cache]
        KafkaPub[Kafka Event Publisher]
        KafkaPop[Populate consumer]
        Cont[DI Container]
    end

    GRPC --> MW --> H --> UC
    Health --> Cont
    UC --> DS
    UC --> Ports
    Ports --> PgRepo
    Ports --> RedisCache
    Ports --> KafkaPub
    KafkaPop --> UC
    Cont --> H
    Cont --> UC
    Cont --> Ports
```

---

## 10. Service Architecture

This repository contains **one deployable service**: `user-blocked-service`.

```text
user-blocked-service
 ├── Responsibility
 │    Own block relationships + user reports
 ├── Business Capabilities
 │    Block, Unblock, List, Report, Cache populate
 ├── API
 │    gRPC + GET /health + Kafka populate consumer
 ├── Internal Components
 │    domain / application / infrastructure / interfaces
 ├── Database
 │    PostgreSQL tables blocked_user, user_report (golang-migrate)
 ├── Cache
 │    Redis SET block:user:<blockerId> TTL 60 days
 ├── Events
 │    Publish UserBlocked / UserUnblocked
 │    Consume user-blocked-populate on user-blocking-events
 ├── External Dependencies
 │    PostgreSQL, Redis (optional at runtime), Kafka (optional), OTLP
 └── Infrastructure
      Single Dockerfile, GitLab develop/qa CI, docker-compose
```

### Entry points

| Entry | Evidence |
|-------|----------|
| Process boot | `src/cmd/main.go` |
| gRPC | `src/interfaces/grpc/server.go` |
| Health HTTP | `src/interfaces/health/` |
| Kafka consumer | `src/infrastructure/kafka/consumer.go` (`user-blocking-events`) via `container.StartKafkaConsumer` |
| Migrate CLI | `src/cmd/migrate/main.go` (separate binary, same image) |
| Config check CLI | `src/cmd/configcheck/main.go` (local/tooling; not the service process) |

### Boot sequence

1. Load YAML + Vault via confkit (`Load` then `RevokeSelf` — the Vault loader is not kept in the DI graph)
2. Unset conflicting `OTEL_EXPORTER_OTLP_*` process env vars (after Load)
3. Init otelkit (fatal on failure)
4. Build DI container — **Postgres required** (fatal); Redis/Kafka optional → NoOp
5. Start the Kafka populate consumer (warn on failure)
6. Start health HTTP (`GET /health`) and gRPC servers
7. Await SIGINT/SIGTERM → graceful shutdown

---

## 11. Internal Architecture

### Patterns demonstrated in code

| Pattern | Present? | Evidence |
|---------|----------|----------|
| Hexagonal / Ports & Adapters | Yes | `application/port/input`, `application/port/output` |
| Layered Clean-ish layout | Yes | `domain` ← `application` ← `interfaces` / `infrastructure` |
| DDD (light) | Partial | Entities, domain service, domain events/errors; no aggregates/VOs beyond strings |
| Repository | Yes | Postgres adapters behind interfaces; `UnitOfWork` wraps block/unblock only (`RepoSet` is `BlockedUser()`). Reports are a single Primary `Create` |
| Dependency Injection | Manual | `infrastructure/container/container.go` |
| Event-Driven (outbound) | Yes | Kafka domain events |
| CQRS | No | Same use case serves reads/writes |
| Outbox / Event Sourcing | No | Fire-and-forget publish after write |
| Saga | No | |

### Dependency direction

```text
interfaces (gRPC / health / Kafka adapters)
    → application (use cases)
        → domain (rules/entities/events)
    → application ports ← infrastructure (Postgres/Redis/Kafka)
```

Domain does **not** import infrastructure.

---

## 12. Domain Architecture

### Domain service

`BlockedUserDomainService` (`src/domain/service/blocked_user_domain_service.go`):

- `BlockUser(existing, blockerID, blockedID) → (*BlockUserResult, error)`
- `UnblockUser(existing) → (*UnblockUserResult, error)` — nil existing is `{AlreadyUnblocked: true}` with no event; otherwise `{Event}` only

Reports have **no** domain service; rules live in the use case.

### Domain events

| Event | `EventName()` | Aggregate ID | Payload |
|-------|---------------|--------------|---------|
| `UserBlockedEvent` | `UserBlocked` | `blockerId:blockedId` | blockerId, blockedId, blockedAt |
| `UserUnblockedEvent` | `UserUnblocked` | `blockerId:blockedId` | blockerId, blockedId, unblockedAt |

**Evidence:** `src/domain/event/events.go`

### Domain errors

**Evidence:** `src/domain/errors/errors.go`

- Block: `ErrUserNotBlocked`, `ErrCannotBlockSelf`, `ErrInvalidBlockerID`, `ErrInvalidBlockedID`
- Report: `ErrInvalidReporterUserID`, `ErrInvalidReportedUserID`, `ErrReporterEqualsReported`, `ErrDuplicateUserReport`

`MapToGRPC` (`src/pkg/errors/app_error.go`) maps remaining domain errors to gRPC `INVALID_ARGUMENT` or `INTERNAL` from `HTTPStatus` + `Message`. Duplicate reports are success (`nil`). On Unblock, a missing row or a 0-row delete is converted to `alreadyUnblocked` in the use case before mapping, so `ErrUserNotBlocked` is not returned to the client. `UNAUTHENTICATED` is produced by the auth interceptor, not `MapToGRPC`.

---

## 13. API Architecture

Business APIs are **gRPC only** (`proto/blocked/v1/blocked.proto`). HTTP is limited to the health probe.

### gRPC interceptor stack

1. Recovery
2. Logging
3. `x-user-id` auth
4. Error sanitization

**Evidence:** `src/interfaces/grpc/server.go`, `src/interfaces/grpc/interceptor/*`

### Health HTTP

`GET /health` on `server.internal_port` (stdlib `net/http`, no Gin). Compose curls this path.

### Server timeouts (health HTTP)

| Timeout | Value |
|---------|-------|
| ReadTimeout | 15s |
| WriteTimeout | 15s |
| IdleTimeout | 60s |

---

## 14. gRPC API Overview

| Service | RPC | Auth | Request | Success |
|---------|-----|------|---------|---------|
| `BlockedUserService` | `BlockUser` | `x-user-id` | `{ blockedId }` | empty |
| `BlockedUserService` | `UnblockUser` | `x-user-id` | `{ blockedId }` | `{ alreadyUnblocked }` |
| `BlockedUserService` | `ListBlockedUsers` | `x-user-id` | empty | `{ blockedUserIds }` |
| `UserReportService` | `ReportUser` | `x-user-id` | `{ reportedUserId }` | empty |
| HTTP | `GET /health` | None | — | Health JSON; **200** or **503** |

### Validation (current implementation)

**Evidence:** DTO `Normalize()` / `Valid()`, `pkg/validation`

| Input | Rules |
|-------|-------|
| `x-user-id` | Trim; non-empty; ≤100 bytes; reject runes `< 32` and `DEL` (127). Unicode is allowed |
| `blockedId` / `reportedUserId` | Same after normalize |

### Error mapping

Clients receive a gRPC status and message, not a separate string error code. Identity failures come from the interceptor/handler; domain failures go through `MapToGRPC`.

| Situation | gRPC | When |
|-----------|------|------|
| missing identity | `UNAUTHENTICATED` | Missing/invalid `x-user-id` |
| invalid body id | `INVALID_ARGUMENT` | Whitespace-only / control / overlong body IDs |
| self-block | `INVALID_ARGUMENT` | Blocker equals blocked |
| unblock with no relationship | OK + `alreadyUnblocked` | Repeat unblock |
| self-report | `INVALID_ARGUMENT` | Reporter equals reported |
| duplicate report | OK empty | Treated as success |
| unmapped error | `INTERNAL` | Unexpected failures |

---

## 15. gRPC Architecture

**Evidence:** `proto/blocked/v1/blocked.proto`, `src/interfaces/grpc/`

Native gRPC on `grpc.port` (local **8100**, develop/qa **50051**). `grpc.enabled` must be `true` at boot. Keepalive, max message sizes, concurrent streams, and reflection come from YAML. Interceptor order is Recovery → Logging → Auth → Errors. Identity is metadata `x-user-id`. Field names are protojson camelCase (`blockedId`, `blockedUserIds`, `alreadyUnblocked`, `reportedUserId`). There are no outbound gRPC clients in this service.

---

## 16. WebSocket Architecture

**Not applicable** — no Socket.IO / WebSocket code in this service.

---

## 17. Data Architecture

### Ownership

| Data | Owner | Store |
|------|-------|-------|
| Block relationships | this service | PostgreSQL `blocked_user` |
| User reports | this service | PostgreSQL `user_report` |
| Blocked-ID set cache | this service (derived) | Redis `block:user:<id>` |

PostgreSQL is the **source of truth**. Redis is a **performance cache** and may be incomplete (see risks).

---

## 18. Database Architecture

**Evidence:** `src/infrastructure/persistence/postgres/` (`config.go`, `pool.go`, `db.go`, `executor.go`, `sql.go`, `tracer.go`, `stats.go`, `unit_of_work.go`, repositories)

### Dual-pool routing

`postgres.DB` is a Primary/Replica manager that also acts as the query router. Repositories receive it through the narrow `executor` interface and are unaware of which pool they are hitting.

| Operation | Pool |
|-----------|------|
| `Exec` | **Primary** |
| `Query`, `QueryRow` | **Replica** |
| `WithTx`, `WithTxOptions` | **Primary** |
| Everything inside `UnitOfWork.Do` | **Primary transaction** (reads included) |

**Which reads actually reach the Replica?**

| Path | Repository call | Pool |
|------|-----------------|------|
| `ListBlockedUsers` and Kafka populate | `FindByBlockerID` on a `*DB`-backed repo | Replica |
| Block / Unblock | `FindByBlockerAndBlocked` + `Create`/`Delete` via `UnitOfWork` | Primary transaction |
| Report | `Create` (`Exec`) | Primary |

Replica lag is therefore observable only on the list/populate path: a user blocked a moment ago may briefly be missing from `ListBlockedUsers` until the replica catches up. Write-path existence checks cannot observe that lag, because they run inside a Primary transaction.

**Timeouts.** YAML `postgres.default_query_timeout` (5s in committed YAML) applies to statements and `postgres.default_transaction_timeout` (15s in committed YAML) to transactions, but only when the caller’s context does not already carry a stricter deadline. `Query` / `QueryRow` return cancel-aware wrappers so the timeout context lives until rows are closed or the row is scanned.

**Rollback safety.** `WithTxOptions` rolls back using `context.Background()`, so a rollback still runs after the request context has expired.

**Pool hardening.**

| Safeguard | Detail |
|-----------|--------|
| Read-only Replica | `default_transaction_read_only=on` — a misrouted write fails loudly |
| Lifetime jitter | `MaxConnLifetimeJitter` is 10% of the lifetime to avoid reconnect storms |
| Fail-fast ping | Each pool is created *and pinged* within `CONNECT_TIMEOUT`; a failed ping aborts startup |

**Query tracing.** Each pool gets a `multiTracer` (`pgkit.NewTracer()` + optional slow/full query logger). `postgres.enable_query_logging: true` logs raw SQL and should not be a production steady state.

DSN is built by `postgres.ConfigFromApp`: hosts/users/passwords/ports from Vault `shared/postgres`, database name and sslmode from YAML. Both endpoints are required; Postgres has no enabled flag.

### Migrations

**Evidence:** `src/migrations/`, `src/cmd/migrate/main.go`

Schema is owned by [golang-migrate](https://github.com/golang-migrate/migrate) and always applied against Primary. The `migrate` binary ships in the same image as the service and runs as a one-shot `user-blocked-migrate` compose service. Locally: `make migrate-up` / `make migrate-down STEPS=1` / `make migrate-version` / `make migrate-goto VERSION=N` / `make migrate-force VERSION=N`.

### Table `blocked_user` — migration 000001

| Column | Type | Notes |
|--------|------|-------|
| `id` | `UUID` | Primary key; the UUID generated by the domain entity |
| `blocker_id` | `TEXT` | |
| `blocked_id` | `TEXT` | |
| `blocked_at` | `TIMESTAMPTZ` | Domain timestamp |
| `created_at` | `TIMESTAMPTZ` | Row audit, defaults to `NOW()` |

**Constraints / indexes:**

1. `uq_blocked_user_blocker_blocked` — unique on `(blocker_id, blocked_id)`; also serves lookups by blocker
2. `ck_blocked_user_not_self` — rejects `blocker_id = blocked_id` at the database level
3. `idx_blocked_user_blocked` on `(blocked_id)` for the reverse direction

Rows are insert/delete only: a present row means an active block. There is no `updated_at`.

**Writes:** `INSERT … ON CONFLICT DO NOTHING` (block is idempotent); `DELETE`, where 0 affected rows is treated as `alreadyUnblocked` (gRPC OK).

### Table `user_report` — migration 000002

| Column | Type | Notes |
|--------|------|-------|
| `id` | `UUID` | Primary key |
| `reporter_user_id` | `TEXT` | |
| `reported_user_id` | `TEXT` | |
| `created_at` | `TIMESTAMPTZ` | Domain timestamp |

**Constraints / indexes:** `uq_user_report_reporter_reported` unique on `(reporter_user_id, reported_user_id)`, `ck_user_report_not_self`, and `idx_user_report_reported`.

A `23505` unique violation on `uq_user_report_reporter_reported` is translated into `ErrDuplicateUserReport`, which the API surfaces as a success (idempotent report).

### Entity-relationship

```mermaid
erDiagram
    blocked_user {
        UUID id PK
        TEXT blocker_id UK "unique with blocked_id"
        TEXT blocked_id UK
        TIMESTAMPTZ blocked_at
        TIMESTAMPTZ created_at
    }
    user_report {
        UUID id PK
        TEXT reporter_user_id UK "unique with reported_user_id"
        TEXT reported_user_id UK
        TIMESTAMPTZ created_at
    }
```

The two tables are independent; there is no foreign key between them.

### Notable SQL techniques

All statements are centralised as constants in `persistence/postgres/sql.go` — there is no query builder and no ORM.

| Technique | Where | Why |
|-----------|-------|-----|
| `INSERT … ON CONFLICT DO NOTHING` | block create | Makes block idempotent at the database |
| `id::text` on reads | both tables | Domain entities carry string UUIDs |
| Unique-violation translation (`23505`) | report create | Duplicate report is a business success, not a 500 |
| `ORDER BY blocked_at DESC, id ASC` | list by blocker | Deterministic list order |

### Pool observability

`pgkit.RecordStats` is attached to both pools. When `postgres.enable_pool_stats: true`, a goroutine logs total/idle/acquired counts every 30 seconds, and a final snapshot is logged during shutdown.

### Retention / cleanup

**Unknown / Not identifiable** — no partitioning, TTL, or purge jobs for either table.

```mermaid
flowchart LR
    subgraph PostgreSQL
        BU[(blocked_user)]
        UR[(user_report)]
    end
    UBS[user-blocked-service] --> BU
    UBS --> UR
```

---

## 19. Cache Architecture

**Evidence:** `src/pkg/rediskeys/blocked_user_keys.go`, `src/application/usecase/blocked_user_usecase.go`, `src/infrastructure/cache/redis_adapter.go`

| Item | Value |
|------|-------|
| Key | `block:user:<blockerId>` |
| Type | Redis SET of blocked user IDs |
| TTL | **60 days** (`2 * 30 * 24 * 60 * 60 * time.Second` in `pkg/rediskeys`) |
| Pattern | Cache-aside on list; incremental SAdd/SRem on write |

### Flows

**List (read):**

```text
Exists(key)?
  yes → SMembers → return
  no  → Postgres FindByBlockerID → return IDs → async full SAdd + Expire
```

**Block (write side effect):**

```text
always scheduled after the RPC (new and idempotent): async SAdd(blockedId) + Expire
```

> The comment on `addToBlockSet` says an absent key is left absent so the next list rebuilds from Postgres. **The body always calls `SAdd` with no `Exists` check**, so a first block can create a **partial SET**. Evidence: `addToBlockSet` in `blocked_user_usecase.go`.

**Unblock:**

```text
Exists? → SRem → if cardinality 0 → Delete key
```

**PopulateCache (Kafka):**

```text
Exists? skip : Postgres → cacheBlockSet
```

### Failure behavior

- Redis unavailable at boot → `NoOpCache` (Exists always false; reads empty; writes no-op). Service continues.
- Health endpoint still reports Redis as a dependency and can return **503** if Redis is down.

---

## 20. Event & Messaging Architecture

### Broker

Apache Kafka via IBM Sarama + `otelkit/kafkakit`.

### Topic

| Topic | Producers (in this repo) | Consumers (in this repo) |
|-------|--------------------------|--------------------------|
| `user-blocking-events` | Event publisher (block/unblock) | Populate consumer filtered by `action` |

### Outbound messages

Envelope:

```json
{
  "action": "UserBlocked" | "UserUnblocked",
  "data": { "...": "..." },
  "timestamp": "<occurredAt>",
  "metadata": { "service": "<OTEL name>", "version": "<OTEL version>" }
}
```

| Action | Data fields | Kafka key |
|--------|-------------|-----------|
| `UserBlocked` | blockerId, blockedId, blockedAt | `blockerId:blockedId` |
| `UserUnblocked` | blockerId, blockedId, unblockedAt | `blockerId:blockedId` |

Producer config: sync producer, `RequiredAcks = WaitForLocal`, `Retry.Max` from YAML `kafka.producer_retry_max` (committed value 3).

Publish is **async after gRPC OK** (`go publishEvent`). Failure is logged; the client still got OK.

### Inbound messages

| Topic | Group | Action | Effect |
|-------|-------|--------|--------|
| `user-blocking-events` | YAML `kafka.consumer_group_id` (committed value `user-blocked-service-consumer`) | `user-blocked-populate` | `PopulateCache(data.userId)` — `userId` accepted as JSON string or float64 |

Inbound populate JSON is unmarshaled as `{ action, data }` (`populateEventMessage`). Extra fields such as `timestamp` / `metadata` are ignored. Only `action` and `data.userId` are read.

**Populate consumer** (`consumer.go`): constructed only when Kafka is enabled and a manager exists; the consumer group is opened in `NewKafkaConsumer`. `OffsetNewest`; RoundRobin. After `kafkakit.Consume`, the handler **always** `MarkMessage` — even when `handleMessage` fails → **no retry / no DLQ**. Non-matching actions return nil (still marked).

This service does not set a Sarama compression codec; compressed records are handled by Sarama defaults if present.

```mermaid
sequenceDiagram
    participant API as gRPC API
    participant UC as UseCase
    participant PG as PostgreSQL
    participant K as Kafka
    participant C as Consumer

    API->>UC: BlockUser
    UC->>PG: Create if new
    UC-->>API: OK
    UC-->>K: async UserBlocked (new pair only)
    Note over K: Other services Unknown
    K->>C: user-blocked-populate
    C->>UC: PopulateCache
    UC->>PG: FindByBlockerID if cache miss
```

---

## 21. Authentication & Authorization

### Authentication

**Not implemented in this service.**

Trusted metadata contract:

```text
x-user-id: <caller-user-id>
```

Interceptor: `UnaryUserID` — normalize + validate; reject missing/invalid with `UNAUTHENTICATED`.

**Evidence:** `src/interfaces/grpc/interceptor/auth.go`

### Authorization

- Implicit: operations are scoped to metadata identity as blocker/reporter.
- Target user comes from the protobuf body.
- No roles, scopes, or permission checks.

### Security assumption (trust boundary)

Safe **only if** the API gateway:

1. Authenticates the client
2. Strips client-supplied `x-user-id`
3. Injects the verified user ID

If the service is reachable without the gateway, any caller can impersonate any user.

```mermaid
sequenceDiagram
    participant Client
    participant GW as API Gateway
    participant S as user-blocked-service

    Client->>GW: Authorization: Bearer ...
    Note over GW: Validate token (Unknown mechanism)
    GW->>S: x-user-id: <verified>
    S->>S: UnaryUserID + business logic
```

---

## 22. State Machines

Block relationship is a simple presence machine (no soft states):

```mermaid
stateDiagram-v2
    [*] --> NotBlocked
    NotBlocked --> Blocked: BlockUser (new)
    Blocked --> Blocked: BlockUser (idempotent)
    Blocked --> NotBlocked: UnblockUser
    NotBlocked --> NotBlocked: UnblockUser (alreadyUnblocked)
```

Report:

```mermaid
stateDiagram-v2
    [*] --> NoReport
    NoReport --> Reported: CreateUserReport
    Reported --> Reported: CreateUserReport / treated as success
```

---

## 23. Error Handling

```text
Missing / invalid x-user-id
  → interceptor or handler → UNAUTHENTICATED / INVALID_ARGUMENT

Domain / validation error
  → use case returns typed error
  → MapToGRPC (pkg/errors): INVALID_ARGUMENT or INTERNAL
  → duplicate report and already-unblocked are OK, not errors

Infrastructure error (Postgres/Redis/Kafka)
  → often wrapped/logged
  → unmapped → INTERNAL

Kafka publish / cache side effects
  → logged; do not fail the RPC
```

Handlers log via `logkit.Error` when `MapDomainError` maps to a 5xx-equivalent; otherwise `slog.Warn`. The interceptor then sanitizes any non-status error to `INTERNAL`.

---

## 24. Reliability & Resilience

| Concern | Implementation |
|---------|----------------|
| Graceful shutdown | SIGINT/SIGTERM; 30s overall, 20s health + gRPC, 5s container close; then otelkit shutdown |
| Postgres required | Boot fails if either pool is unreachable |
| Redis optional | NoOpCache at runtime. Vault `REDIS_*` secrets are still required at `Validate` |
| Kafka optional | NoOp publisher when `kafka.enabled` is false or manager init fails; consumer start failure = warn. Vault `KAFKA_*` secrets are still required at `Validate` |
| Block idempotency | Domain check + unique constraint with `ON CONFLICT DO NOTHING` |
| Report idempotency | Unique constraint → `ErrDuplicateUserReport` → success response |
| Kafka produce retry | Sarama `Producer.Retry.Max` from YAML `kafka.producer_retry_max` (committed value 3) |
| Kafka consume retry | Populate path: **none** (offset always marked) |
| Circuit breaker | **Not present** |
| Rate limiting | **Not present** |
| Distributed locks | **Not present** |
| Outbox | **Not present** — async publish after commit |

---

## 25. Observability

### Logging

- `log/slog` + `otelkit/logkit` attributes (`Component`, `UserID`)
- gRPC interceptor logs method, status code, and latency; there is no `X-Request-Id` header path

### Tracing / metrics

- `otelkit.New` at boot with service name/version/namespace/environment/endpoint/insecure/sample ratio
- Auto instrumentation: `grpckit`, `httpkit` (health), `pgkit`, `rediskit`, `kafkakit`
- Custom business metrics API: **not present** beyond otelkit defaults (**Unknown** exact default metric set inside otelkit)

### Health

`GET /health` checks Redis ping, Postgres primary+replica ping, Kafka `ListTopics` (or `disabled`). Any failing dependency that is not `disabled` → overall error + HTTP **503**. Field `environment` is YAML `server.run_mode` (not the identity environment). Field `service` is `otel.service_name`.

---

## 26. Infrastructure Architecture

```mermaid
flowchart TB
    CI[GitLab CI develop/qa]
    Reg[Container registry<br/>hamdocker]
    Host[Deploy host /opt/messenger/backend/...]
    Comp[docker-compose]
    Net[shared_network external]
    App[user-blocked-service container]
    Ext[(Postgres / Redis / Kafka / OTLP)<br/>external to this compose]

    CI -->|build + push| Reg
    CI -->|SSH deploy| Host
    Host --> Comp --> App
    App --- Net
    Net --- Ext
```

| Asset | Path |
|-------|------|
| Dockerfile | `devops/dockerfiles/Dockerfile` (single file; used by CI and `make docker-build`) |
| Compose | `devops/docker-compose.yml` (`user-blocked-service` + one-shot `user-blocked-migrate`) |
| CI | `devops/.gitlab-ci.yml` + `pipes-develop/*` + `pipes-qa/*` (develop + qa) |
| Kubernetes / Helm | **Not present** |

Docker image: Go 1.25.0 builder, Alpine runtime, static `user-blocked-service` + `migrate` binaries, copies `src/migrations/` and `config/config.*.yaml` then **deletes** `config.local.yaml`, `EXPOSE 80 50051`. Compose healthcheck curls `http://localhost/health` (matches committed `server.internal_port: 80` in local/develop/qa). Compose does not publish a host port; the service joins `shared_network`.

---

## 27. Configuration

There is no application `.env`. Outside `APP_ENV=local` the process cannot start without Vault.

- Non-secrets: committed YAML at `config/config.{develop,qa,local}.yaml` (`config.local.yaml` is not baked into the image).
- Secrets: HashiCorp Vault via `confkit` (`shared/postgres`, `shared/redis`, `shared/kafka`, `shared/otel`). No `self/` paths.
- Compose bootstrap env (verified in `devops/docker-compose.yml`): `APP_ENV`, `CONFKIT_SERVICE`, `VAULT_ADDR`, `CONFKIT_PREFIX`, `CONFKIT_KV_MOUNT`, `VAULT_ROLE_ID`. AppRole `secret_id` is a Docker secret mounted at `/run/secrets/vault_secret_id` from host file `/opt/messenger/secrets/user-blocked-service`.
- `Load` uses `confkit.OptionsFromEnv()`. In `APP_ENV=local`, confkit can fill `Secrets` from the process environment (see `ClearOTLPProcessEnv` comment).
- Loaded once per process (`main` and `migrate` each call `Load` then `RevokeSelf`). The Vault loader is revoked before `container.NewContainer` is built; it is not retained in the DI graph.
- `Validate` always requires Vault `POSTGRES_*`, `REDIS_*`, `KAFKA_*`, and `OTEL_*`. Redis/Kafka may still be NoOp at runtime if the client cannot connect or `kafka.enabled` is false.

**Evidence:** `src/internal/config/`, `config/*.yaml`

---

## 28. CI/CD

**Evidence:** `devops/.gitlab-ci.yml`, `devops/pipes-develop/*`, `devops/pipes-qa/*`

Develop (`develop`) and QA (`qa`) pipelines supply only Vault bootstrap variables. `APPLICATION_DEVELOP_CONFIG` / `APPLICATION_QA_CONFIG` must include `APP_ENV`, `CONFKIT_SERVICE`, `VAULT_ADDR`, `CONFKIT_PREFIX`, `CONFKIT_KV_MOUNT`, `VAULT_ROLE_ID`, `APP_DIR`. The AppRole `secret_id` is a file on the host (`/opt/messenger/secrets/user-blocked-service`), never a full application `.env`.

Local Makefile targets: `build`, `run`, `test`, `test-integration`, `lint`, `fmt`, `mocks`, `migrate-*`, `proto`, `docker-build`.  
`make docker-build` uses `devops/dockerfiles/Dockerfile`, which builds both the service and the `migrate` binary, copies `src/migrations/` and `config/config.*.yaml`, then removes `config.local.yaml`.

---

## 29. Security Architecture

| Control | Status |
|---------|--------|
| Gateway-trusted identity | Assumed |
| Input validation | User ID normalize + length + control-char filter |
| Secrets | Vault KV v2 via confkit; bootstrap env + `secret_id` file only |
| TLS termination | **Unknown** (likely at gateway/ingress) |
| Rate limiting | Not in this service |
| Encryption at rest | **Unknown** (Postgres/Redis ops concern) |

### Risks discovered from source inspection (documentation only — code not changed)

1. Impersonation if service is exposed without gateway header stripping
2. A leftover local `.env` is gitignored and is not read outside `APP_ENV=local`
3. Partial Redis SET can leak incomplete block lists to callers
4. Populate Kafka consume always commits — failed cache warm is silently dropped
5. Async Kafka publish after gRPC OK — crash window loses events without outbox

---

## 30. Performance Architecture

| Area | Detail |
|------|--------|
| List path | Redis SET first; Postgres replica fallback |
| Write path | Postgres primary sync; Kafka/Redis async goroutines |
| Connection pools | Postgres primary + replica + Redis configurable |
| Health HTTP timeouts | 15s read/write, 60s idle |
| Pagination on list | **Not implemented** — full set returned |
| Batch APIs | **Not present** |
| High-throughput concern | List + Redis SAdd under frequent block churn; partial SET risk increases load on Postgres rebuilds |

---

## 31. Dependency Map

```text
user-blocked-service
 ├── PostgreSQL (required; primary + replica pools)
 ├── Redis (optional runtime; hard for /health success)
 ├── Kafka (optional)
 │    ├── produce: UserBlocked / UserUnblocked
 │    └── consume: user-blocked-populate
 ├── OTLP collector (required at boot via otelkit)
 └── API Gateway (external trust boundary; not in repo)

Synchronous: Client → Gateway → gRPC → Postgres/Redis
Asynchronous: UseCase → Kafka → (Unknown consumers)
              Unknown producers → Kafka → Consumer → PopulateCache
```

**No synchronous service-to-service HTTP/gRPC calls** from this codebase.

---

## 32. Critical End-to-End Flows

### 32.1 Block user

```mermaid
sequenceDiagram
    participant C as Client
    participant GW as Gateway
    participant H as Handler
    participant UC as BlockedUserUseCase
    participant DS as DomainService
    participant M as PostgreSQL
    participant R as Redis
    participant K as Kafka

    C->>GW: BlockUser {blockedId}
    GW->>H: x-user-id + {blockedId}
    H->>UC: BlockUser(blocker, req)
    UC->>M: UnitOfWork on Primary (Find + optional Create)
    UC->>DS: BlockUser(existing,...)
    alt IsNew
        UC->>M: Create (same tx)
        UC-->>K: async UserBlocked
    end
    UC-->>R: async SAdd (unconditional)
    H-->>C: OK empty
```

### 32.2 List blocked users

```text
Client → Gateway → ListBlockedUsers
  → cache Exists?
      yes: SMembers
      no: Postgres FindByBlockerID → async cacheBlockSet
  → { blockedUserIds }
```

### 32.3 Report user

```text
Client → ReportUser {reportedUserId}
  → validate + reject self
  → INSERT INTO user_report
  → unique violation (23505) → ErrDuplicateUserReport → OK empty
  → else OK / mapped gRPC error
```

### 32.4 Cache populate

```text
External producer → Kafka user-blocking-events {action:user-blocked-populate, data.userId}
  → Consumer → PopulateCache
  → skip if Redis key exists else rebuild from Postgres
```

---

## 33. Architecture Decisions

| Decision | Observable reason | Trade-off |
|----------|-------------------|-----------|
| Hexagonal ports | Clear testability via mocks | Manual DI boilerplate |
| Postgres as SoT + Redis SET cache | Fast list reads | Consistency risk / partial SET bug |
| Fire-and-forget Kafka after write | Low latency RPC | Possible lost events |
| Metadata identity (`x-user-id`) | Fits gateway mesh | Spoofing if mis-deployed |
| Idempotent block, unblock, and report | Safer client retries | Unblock success is distinguished only by `alreadyUnblocked` |
| Same Kafka topic for events + populate commands | Simple ops surface | Action filtering required; mixed semantics |
| Optional Redis/Kafka at boot | Degraded mode | Health may still fail on Redis |

Where rationale is not in code: *The implementation is observable, but the original rationale cannot be determined from the source code.*

---

## 34. Technical Debt & Risks

| # | Finding | Location | Impact | Severity |
|---|---------|----------|--------|----------|
| 1 | `addToBlockSet` always SAdds despite a comment that absent keys are left empty — partial cache | `application/usecase/blocked_user_usecase.go` | Incomplete block lists served from Redis | **High** |
| 2 | Populate Kafka consumer marks offset after failure | `infrastructure/kafka/consumer.go` | Lost cache warm | Medium |
| 3 | No transactional outbox | use case publish goroutine | Lost domain events | Medium |
| 4 | `make docker-run` maps `8080:8080` while health listens on 80 and gRPC on 50051 | `Makefile` vs `EXPOSE 80 50051` / YAML | Local docker-run cannot reach health or gRPC | Low |
| 5 | `/health` hard-depends on Redis while runtime NoOps it | `interfaces/health/handler.go` + container | False unhealthy | Medium |
| 6 | Trust `x-user-id` without crypto | grpc interceptor | Impersonation | **High** if exposed |
| 7 | Migrations must be run out of band before boot | `cmd/migrate` + compose | Startup fails on a fresh database | Low |

Resolved by the PostgreSQL migration: the entity UUID is now persisted as the primary key instead of being shadowed by a Mongo ObjectID; uniqueness comes from schema constraints created by migrations rather than a best-effort index-ensure at startup; and a lost unblock race is treated as `alreadyUnblocked` (gRPC OK) instead of a generic 500.

---

## 35. Glossary

| Term | Meaning |
|------|---------|
| Blocker | User who blocks |
| Blocked | User who is blocked |
| Block set | Redis SET of IDs blocked by one user |
| Populate | Rebuild Redis set from Postgres for one user |
| Domain event | In-process event later published to Kafka |
| NoOp adapter | Stub cache/publisher when dependency disabled |
| otelkit | Internal observability SDK used for logs/traces/instrumentation |

---

## 36. Appendix

### A. Repository map

```text
user-blocked-service/
├── docs/ARCHITECTURE.md     ← this document
├── Makefile
├── proto/                   blocked.v1 gRPC contracts
├── tests/integration/       Node gRPC suite (does not start the binary)
├── config/                  config.{develop,qa,local}.yaml (repo root)
├── devops/                  Docker, compose, GitLab CI
└── src/                     Go module root
    ├── cmd/main.go
    ├── cmd/migrate/main.go   golang-migrate CLI wrapper
    ├── cmd/configcheck/main.go
    ├── migrations/           versioned .up.sql / .down.sql
    ├── internal/config/      confkit + YAML loader
    ├── domain/              entity, errors, event, service
    ├── application/         dto, mapper, port (incl. UnitOfWork), usecase
    ├── infrastructure/      cache, container, kafka, messaging, persistence
    ├── interfaces/          grpc + health probe
    ├── pkg/                 errors, rediskeys, validation
    └── mocks/
```

### B. Key constants

| Constant | Value |
|----------|-------|
| Kafka topic (outbound / populate) | `user-blocking-events` |
| Populate action | `user-blocked-populate` |
| Event actions | `UserBlocked`, `UserUnblocked` |
| Redis key | `block:user:%s` |
| Redis TTL | 60 days |
| Max user ID length | 100 bytes |
| Shutdown / server / component | 30s / 20s / 5s |
| Default populate consumer group | `user-blocked-service-consumer` |

### C. Not in this repository

- REST business APIs
- WebSocket
- Kubernetes / Helm
- README
- Rate limiting
- Report moderation workflow
- Gateway implementation
- Known downstream event consumers

### D. Documentation vs code (historical drift fixed by this rewrite)

Previous claims that no longer match code included: Go 1.24, MongoDB as the persistence layer, redis v7, sarama 1.43, `pkg/logging`, “no tests”, leftover `.env` process config, `SERVER_HOST`, split `Dockerfile.stage` / `Dockerfile.prod`, a `user.logged_out` consumer, Gin REST business APIs, REST string error codes (`CANNOT_BLOCK_SELF` and similar), `docs/REST_API.md`, and env-var names such as `SERVER_RUNMODE` / `KAFKA_CONSUMER_GROUP_ID`. This document reflects **Go 1.25**, **gRPC-only business APIs**, **pgx/v5 with golang-migrate**, **redis v9**, **sarama v1.60**, **confkit + YAML + Vault**, **otelkit/logkit**, one Kafka populate consumer, and the actual cache behavior.

---

*End of architecture document.*
