# Signal Keys Service — Architecture & Design Reference

> **Service:** `signal-keys-service` · **Version:** `2.0.0` · **Language:** Go 1.25
> **Scope:** this microservice only — no assumptions about sibling services.
>
> This document is the single canonical reference for the service. It is written so that an
> engineer who has never seen the codebase can finish reading it and understand **both** the
> business it serves and the architecture that implements it — well enough to onboard, review a
> change, operate it in production, or debug an incident without reading the source first.
>
> Every statement below was verified against the source tree, the SQL migrations, and the
> deployment manifests. Where behaviour is surprising or inconsistent, it is documented as-is and
> flagged, rather than described as it "should" be. See
> [§25 Known Gaps](#25-known-gaps--engineering-backlog).

---

## Table of Contents

**Part I — Business Context**

1. [What This Service Does](#1-what-this-service-does)
2. [Cryptographic Background — Why These Keys Exist](#2-cryptographic-background--why-these-keys-exist)
3. [Key Material Catalogue](#3-key-material-catalogue)
4. [End-to-End Client Lifecycle](#4-end-to-end-client-lifecycle)
5. [Business Rules & Policies](#5-business-rules--policies)

**Part II — Architecture**

6. [System Context](#6-system-context)
7. [Technology Stack](#7-technology-stack)
8. [Architectural Style & Dependency Rules](#8-architectural-style--dependency-rules)
9. [Repository & Package Layout](#9-repository--package-layout)
10. [Layer Responsibilities](#10-layer-responsibilities)
11. [Domain Model](#11-domain-model)
12. [Application Layer (CQRS)](#12-application-layer-cqrs)

**Part III — Interfaces & Contracts**

13. [HTTP API Reference](#13-http-api-reference)
14. [Validation Matrix](#14-validation-matrix)
15. [gRPC API](#15-grpc-api)
16. [Kafka Contracts](#16-kafka-contracts)

**Part IV — Runtime Behaviour**

17. [Request & Event Flows](#17-request--event-flows)
18. [Data Model & Persistence](#18-data-model--persistence)
19. [Cache Design](#19-cache-design)
20. [Configuration Reference](#20-configuration-reference)
21. [Bootstrap & Shutdown Lifecycle](#21-bootstrap--shutdown-lifecycle)
22. [Observability, Errors & Logging](#22-observability-errors--logging)
23. [Security Model](#23-security-model)
24. [Reliability & Failure Modes](#24-reliability--failure-modes)

**Part V — Engineering**

25. [Known Gaps & Engineering Backlog](#25-known-gaps--engineering-backlog)
26. [Build, Migrations & Deployment](#26-build-migrations--deployment)
27. [Testing](#27-testing)
28. [Design Decisions & Rationale](#28-design-decisions--rationale)
29. [Glossary](#29-glossary)

---
---

# Part I — Business Context

## 1. What This Service Does

`signal-keys-service` is the **public-key directory** for an end-to-end encrypted (E2EE)
messenger built on Signal-protocol primitives.

In an E2EE messenger the server is deliberately unable to read messages. That creates a
bootstrapping problem: before Alice can send her first encrypted message to Bob, she needs Bob's
public keys — and Bob may be offline. Something must hold Bob's public keys and hand them out on
demand. **That is this service, and that is its entire reason to exist.**

### The one-sentence summary

> It stores **public** key material for every *(user, device)* pair in the platform, hands that
> material to peers who want to start an encrypted session, and keeps the rest of the platform
> informed about the set of devices each user owns.

### What it is responsible for

| Business capability | Why the business needs it | Interface |
|---|---|---|
| Register a device and publish its keys | A new install must become reachable for encrypted messages | `POST /api/signal/v1/keys` |
| Hand out a peer's full key bundle | Lets a sender start a session with an offline recipient | `GET /api/signal/v1/keys/bundle/:userId` |
| Hand out a peer's identity + signed pre-key | Session setup / re-key when a one-time key is not wanted | `GET /api/signal/v1/keys/:userId/:deviceId` |
| Replenish the one-time pre-key pool | The pool is consumable; if it empties, session setup degrades | `POST /api/signal/v1/keys/prekeys` |
| Tell a client how many one-time keys remain | Lets the client decide when to replenish | `GET /api/signal/v1/keys/count` |
| Rotate the signed pre-key | Periodic rotation limits the blast radius of a key compromise | `PUT /api/signal/v1/keys/signed-prekey` |
| Set a human-readable device label | Lets a mobile client name its own devices for session UI | `PUT /api/signal/v1/devices/display-name` (`user.mobile` only) |
| Warn when a device is running out of one-time keys | Lets the platform push the client to replenish | Kafka `key_bundle.opk.low` |
| Publish the device inventory of a user | Other services (delivery, fan-out, session UI) need the device list | Redis cache + Kafka `user.devices.changed` + gRPC `CacheUserDevices` / `CountUserDevices` |
| Record the approximate location of a registering device | Stored with the device metadata (`country`, `city`, `ipAddress`) and included in the cached device inventory | Optional `X-Client-IP` header on `POST /api/signal/v1/keys`; IP stored as-is, country/city from a local GeoIP database |
| Forget a Web device when its session is revoked | Logout of a browser session must remove its key material | gRPC `LogoutWebDevice` |
| Forget every device of a user | Account deletion must remove all key material | gRPC `DeleteUser` |

### What it is explicitly *not* responsible for

- **It never sees private keys.** Private keys never leave the client device. This service stores
  only public halves and signatures.
- **It does not encrypt, decrypt, or verify anything.** It does not perform X3DH, does not derive
  session state, and — importantly — does *not* cryptographically verify the signed pre-key
  signature it stores (see [§23](#23-security-model)).
- **It does not authenticate users.** Identity arrives as trusted HTTP headers from the gateway.
- **It does not deliver messages** and holds no message content.
- **No WebSocket, no GraphQL, no Cassandra, and no outbound HTTP/gRPC calls to other services.**
  These are absent by design; do not assume otherwise.

---

## 2. Cryptographic Background — Why These Keys Exist

You do not need to be a cryptographer to work on this service, but you do need the intuition
behind the four kinds of key material, because every business rule follows from it.

### The problem: asynchronous key agreement

Two parties can agree on a shared secret over an untrusted network using Diffie–Hellman — but
classic DH requires both parties to be online simultaneously. Messaging is asynchronous: Bob may be
offline for days. Signal solves this with **X3DH** (Extended Triple Diffie–Hellman), which lets
Alice derive a shared secret using only material Bob published *in advance*.

### What Bob must publish in advance

X3DH combines several DH operations, so Bob pre-publishes a bundle:

```mermaid
flowchart LR
    subgraph BOB["Bob's device — published ahead of time"]
        IK["Identity key<br/>long-lived<br/>= who Bob is"]
        SPK["Signed pre-key<br/>medium-lived, rotating<br/>= proves the bundle is authentic"]
        OPK["One-time pre-keys<br/>single-use pool<br/>= forward secrecy for the first message"]
    end

    subgraph ALICE["Alice's device"]
        EK["Ephemeral key<br/>generated per session"]
    end

    IK --> X3DH["X3DH key agreement<br/>→ shared secret → session"]
    SPK --> X3DH
    OPK -.->|optional but preferred| X3DH
    EK --> X3DH
```

### Why each one is shaped the way it is

| Key | Lifetime | Why it exists | Business consequence |
|---|---|---|---|
| **Identity key** | Permanent for the install | Binds the session to a durable identity, so Alice can detect "Bob's key changed" | Changing it is a security-relevant event; a new identity key requires removing and re-registering the device |
| **Signed pre-key (SPK)** | Rotating | Signed by the identity key, so Alice knows the bundle really came from Bob and not the server. Rotation limits how long a compromised pre-key stays useful | Exactly **one active SPK per device** — enforced by a DB constraint, not just code |
| **One-time pre-key (OPK)** | Single use | Consumed on first use so the same DH share is never reused; this is what gives the very first message forward secrecy | The pool **depletes**. This drives the count endpoint, the low-inventory event, and the replenish endpoint |
| **Device metadata** | Mutable | Not cryptographic at all — platform/OS/app version for fan-out and UX | Cached in Redis for cheap reads by other services |

### Two consequences that shape the whole service

1. **OPKs are consumable inventory.** Every bundle fetch can burn one. If they run out, session
   setup still succeeds (X3DH has a no-OPK variant) but with weaker forward-secrecy properties for
   the first message. So the service must count them, warn about them, and accept refills. This is
   why an otherwise read-only "get bundle" operation is a **write** under the hood — and why it runs
   inside a database transaction.

2. **Keys are per-device, not per-user.** A user with a phone, a laptop, and a web tab has three
   independent key sets. Every table is keyed on the composite `(user_id, device_id)`, and "delete
   a user's keys" is really "delete keys for this set of devices".

---

## 3. Key Material Catalogue

| Material | Stored fields | Cardinality | Table |
|---|---|---|---|
| **Identity key** | `registration_id`, `identity_public_key` | Exactly 1 per `(user, device)` | `signal_identity` |
| **Signed pre-key** | `key_id`, `public_key`, `signature`, `is_active`, `expires_at`, `deactivated_at` | Many per device, **at most 1 active** | `signal_signed_prekey` |
| **One-time pre-key** | `key_id`, `public_key`, `is_used`, `used_at` | 0…150 per device | `signal_one_time_prekey` |
| **Device metadata** | `platform`, `os`, `os_version`, `screen_resolution`, `app_version`, optional `display_name` (≤ 40 chars), optional `location` (`{country, city, ipAddress}`) | Exactly 1 per `(user, device)` | `user_device` + Redis |

**Registration ID** is a Signal-protocol concept: a random 14-bit integer (`0 … 16383`) the client
picks at install time to distinguish device installs. It is stored alongside the identity key and
returned with every bundle.

**Key sizes.** Signal serializes a DJB/X25519 public key as **33 bytes** (a `0x05` type prefix plus
a 32-byte curve point) and an XEdDSA/Ed25519 signature as **64 bytes**. The codebase declares these
as `identity.PublicKeySize` (re-exported as `prekey.PublicKeySize`) and `prekey.SignatureSize`, and
enforces them in the value-object constructors, so every write path rejects malformed key material —
see [§14 Validation Matrix](#14-validation-matrix).

---

## 4. End-to-End Client Lifecycle

This is the business narrative of the service, from a fresh install to logout.

```mermaid
flowchart TD
    A["1 · Install<br/>Client generates ALL keys locally.<br/>Private halves never leave the device."]
    B["2 · Register<br/>POST /keys — publishes identity, SPK,<br/>1..150 OPKs and device metadata"]
    C["3 · Discoverable<br/>Keys in Postgres, device in Redis,<br/>peers can now start sessions"]
    D["4 · Peer starts a session<br/>GET /keys/bundle/:userId<br/>consumes one OPK"]
    E["5 · Inventory drops<br/>Service counts remaining OPKs"]
    F["6 · Low inventory<br/>Kafka key_bundle.opk.low published"]
    G["7 · Replenish<br/>Client posts a fresh batch<br/>POST /keys/prekeys"]
    H["8 · Periodic rotation<br/>PUT /keys/signed-prekey<br/>old SPK deactivated, new one active"]
    I["9 · Logout / account deletion<br/>gRPC LogoutWebDevice (Web) or DeleteUser<br/>identity deleted, keys cascade away"]
    J["10 · Undiscoverable<br/>Redis entry removed;<br/>LogoutWebDevice publishes user.devices.changed"]

    A --> B --> C --> D --> E
    E -->|below threshold| F --> G --> C
    E -->|healthy| C
    C --> H --> C
    C --> I --> J
```

### Walking through the interesting steps

**Step 2 — Registration is create-only.** In one transaction `POST /keys` upserts the identity,
upserts the device metadata, inserts the new signed pre-key, bulk-inserts the one-time batch, and
lists all of the user's devices. It deactivates nothing and deletes nothing. Because a registered
device already has an active signed pre-key, a second `POST /keys` for the same device is rejected
by the database: `409` from the partial unique index `idx_spk_active_unique` when the new
`signedPreKey.id` differs, or `500` from the primary key when it is the same. To re-initialise a
device, remove it first (step 9) and register again. Before the transaction, the optional
`X-Client-IP` header is stored as `location.ipAddress` when present, and country/city are filled from
the GeoIP database when the lookup succeeds. A missing header leaves location empty; a failed or
disabled GeoIP lookup still keeps `ipAddress` when the header was sent. Registration never writes
`display_name` — an empty value on upsert keeps any label set earlier (`COALESCE`).

**Step 4 — Reading a bundle is a write.** Handing out a bundle consumes an OPK, so the read path
mutates state inside a Primary-database transaction. Consumption is `UPDATE … RETURNING` guarded by
`FOR UPDATE SKIP LOCKED`, so two concurrent senders can never receive the same one-time key.

**Steps 5–6 — Low inventory is detected opportunistically.** There is no background scanner. After
every successful bundle fetch, the service spawns a detached goroutine that counts remaining unused
OPKs and, if the count is below `kafka.opk_low_threshold`, publishes `key_bundle.opk.low`. The event is
best-effort: the HTTP response has already been sent, and a publish failure is logged and dropped.

**Step 8 — Rotation requires an existing identity.** Unlike registration, rotation reads the
identity first and returns `404` if the device was never registered. It then deactivates all SPKs
and inserts the new active one, in a single transaction.

**Step 9 — Deletion is driven over gRPC and relies on the database.** There is no REST delete. Two
internal RPCs remove devices:

- `LogoutWebDevice(userId, deviceId)` removes one device, and only if its stored platform is `Web`
  (otherwise `ErrDeviceNotWeb` → `InvalidArgument`). It removes the field from the Redis hash and
  publishes `user.devices.changed`.
- `DeleteUser(userId)` removes every device of the user, deletes the whole Redis hash, returns the
  removed device ids, and publishes nothing.

Both delete only the `user_device` and `signal_identity` rows. Both pre-key tables are removed
automatically by `ON DELETE CASCADE` — the *only* mechanism that removes pre-keys, worth
remembering when reading migrations.

**Why "Web" is special.** Only Web devices can be removed one at a time. A native device can only be
removed together with all of the user's other devices, via `DeleteUser`. Registration publishes
`user.devices.changed` for every platform.

---

## 5. Business Rules & Policies

| # | Rule | Enforced where |
|---|---|---|
| BR-1 | Key material is scoped to `(user_id, device_id)`; nothing is user-global | Composite primary keys in every table |
| BR-2 | A device has **at most one active signed pre-key** | Partial unique index `idx_spk_active_unique`; violation → `409 Conflict` |
| BR-3 | A one-time pre-key may be handed out **at most once** | `UPDATE … RETURNING` with `FOR UPDATE SKIP LOCKED` inside a transaction |
| BR-4 | Registration publishes **1 to 150** one-time pre-keys | DTO validation (`maxOPKsStoreKeys`) |
| BR-5 | Replenishment publishes **1 to 100** one-time pre-keys | DTO validation (`maxOPKsAddPreKeys`) |
| BR-6 | One-time pre-key IDs must be unique within a single request | DTO duplicate check → `ErrDuplicateOPKID` |
| BR-7 | Registration ID must be in `[0, 16384)` | DTO + `identity.NewRegistrationID` + DB `CHECK`. *In practice `0` is rejected — see [§14](#14-validation-matrix)* |
| BR-8 | A caller may **not** fetch its own key material via `GET /keys/:userId/:deviceId` | Handler compares path `userId` to `X-User-ID` → `403` |
| BR-9 | A bundle may legitimately contain **zero** one-time pre-keys | `oneTimePreKeys` is an empty array; clients must support no-OPK X3DH |
| BR-10 | Registration is create-only: a device with an active signed pre-key cannot register again | `StoreKeysHandler` only inserts; `idx_spk_active_unique` → `409`, SPK primary key → `500` |
| BR-11 | Rotation requires an already-registered device | `RotateSignedPreKeyHandler` reads identity first → `404` |
| BR-12 | Deleting an identity deletes all its key material and device metadata | `ON DELETE CASCADE` on all three child tables |
| BR-13 | Device metadata must match platform/OS/version formats | `domain/identity` validators (regex + enums) |
| BR-14 | Low-inventory notification fires when `remaining < kafka.opk_low_threshold` | `OPKMonitorHandler` |
| BR-15 | Device cache entries expire after `redis.user_devices_ttl` (`960h` = 40 days in the shipped YAML) | `UserDeviceCache` TTL, set from YAML |
| BR-16 | Only a device whose platform is `Web` can be logged out individually | `UserSessionLogoutHandler` → `ErrDeviceNotWeb` |
| BR-17 | `X-User-Role` on `POST /keys` must be `user.mobile` or `user.web` | `StoreKeys` HTTP handler → `ErrInvalidUserRole` (`400`); the role is not stored. `PUT /devices/display-name` additionally requires `user.mobile` (`403` otherwise) |
| BR-18 | Device location is optional and best-effort: on `POST /keys`, a non-blank `X-Client-IP` is stored as `ipAddress`; country/city come from GeoIP when available. A lookup failure never fails the request | `StoreKeysHandler.lookupClientLocation` + `NewLocation`; `user_device.location` is nullable, and an upsert with no location keeps the stored one (`COALESCE`) |
| BR-19 | Device display name is optional (≤ 40 Unicode characters), set only via `PUT /devices/display-name` for `user.mobile`; registration does not accept or clear it | `IsValidDisplayName` / `ErrDisplayNameTooLong`; upsert `display_name = COALESCE(EXCLUDED.display_name, user_device.display_name)`; missing device → `ErrUserDeviceNotFound` (`404`) |

---
---

# Part II — Architecture

## 6. System Context

```mermaid
flowchart TB
    CLIENT["Messenger Clients<br/>iOS · Android · Web · Desktop"]
    GW["API Gateway / Edge<br/>authenticates, injects identity headers,<br/>terminates TLS"]
    PEER["Other Platform Services<br/>session, delivery, fan-out"]

    subgraph SVC["signal-keys-service"]
        HTTP["HTTP :server.internal_port<br/>Gin"]
        GRPC["gRPC :8090<br/>UserDeviceService<br/>API-key auth"]
        CORE["Application core<br/>commands · queries · domain"]
        HTTP --> CORE
        GRPC --> CORE
    end

    PG[("PostgreSQL<br/>Primary + Replica<br/>source of truth")]
    RD[("Redis<br/>user:ID:devices hash<br/>TTL redis.user_devices_ttl")]
    KAFKA[("Apache Kafka")]
    VAULT[["HashiCorp Vault<br/>secrets at boot"]]
    OTEL[["OTLP Collector<br/>traces · metrics · logs"]]
    GEO[("GeoIP database file<br/>DB-IP City Lite .mmdb<br/>read-only host mount")]

    CLIENT --> GW --> HTTP
    PEER -->|cache · count · logout · delete| GRPC
    SVC -.->|confkit, once at startup| VAULT
    CORE --> PG
    CORE --> RD
    CORE -->|user.devices.changed<br/>key_bundle.opk.low| KAFKA
    CORE -.->|X-Client-IP lookup, if geoip.enabled| GEO
    SVC -.-> OTEL
```

### Dependency criticality

| Dependency | Required to start? | Behaviour if unavailable |
|---|---|---|
| **Vault** | **Yes**, except with `APP_ENV=local` | `confkit` reads every secret once at boot, then revokes its token. A missing secret or unreachable Vault fails startup. With `APP_ENV=local`, secrets come from process environment variables instead |
| **Redis** | **Yes, unconditionally** | `composition.Build` fails and the process exits. There is no enable flag |
| **PostgreSQL** | **Yes, unconditionally** | Startup fails. There is no enable flag |
| **Kafka** | No | Warning logged; the producer is simply absent, and all event publishing is silently skipped. HTTP and gRPC keep working. Kafka credentials are still required in the secrets |
| **OTLP collector** | No | SDK buffers and drops; no functional impact |
| **GeoIP database file** | **Yes when `geoip.enabled: true`** | A missing or unreadable file aborts `composition.Build`. At runtime it is a local memory-mapped file, not a network service; a failed lookup leaves country/city empty but still stores `ipAddress` when `X-Client-IP` was sent |

---

## 7. Technology Stack

Direct dependencies from `src/go.mod`.

| Concern | Technology | Version |
|---|---|---|
| Language | Go | 1.25.0 |
| HTTP framework | `gin-gonic/gin` | v1.10.1 |
| gRPC / Protobuf | `google.golang.org/grpc` · `protobuf` | v1.82.1 · v1.36.11 |
| PostgreSQL driver | `jackc/pgx/v5` (dual pool via `pgxpool`) | v5.10.0 |
| Migrations | `golang-migrate/migrate/v4` | v4.19.1 |
| Kafka client | `IBM/sarama` (protocol v2.8.0) | v1.60.0 |
| Redis client | `redis/go-redis/v9` | v9.21.0 |
| Observability | `matfagroup/otelkit` + OpenTelemetry SDK | v1.0.2 |
| UUID | `google/uuid` | v1.6.0 |
| Configuration / secrets | `matfagroup/confkit` (Vault) + `gopkg.in/yaml.v3` | v1.1.0 · v3.0.1 |
| IP geolocation | `matfagroup/geoip` (DB-IP City Lite `.mmdb`) | v1.0.0 |
| Testing | `stretchr/testify` · `maxmind/mmdbwriter` (MMDB fixtures in tests only) | v1.12.1 · v1.2.0 |

`otelkit` is the organisation's telemetry wrapper and supplies the per-technology instrumentation
used here: `httpkit` (HTTP server), `grpckit` (gRPC server options), `kafkakit` (produce spans), `pgkit` (pool metrics + tracing), and `logkit` (structured logging attributes).

---

## 8. Architectural Style & Dependency Rules

The service is a single Go module organised as **Clean Architecture** with **DDD** modelling and a
**CQRS** split, wired by an explicit **composition root**.

| Principle | How it is applied here |
|---|---|
| Dependency rule | Domain depends on nothing. Application depends on Domain. Presentation and Infrastructure depend inward. Nothing depends on the composition root |
| Ports & adapters | Every outbound capability (repositories, cache, event publisher, unit of work) is an interface in `domain/port`, implemented in `infrastructure`. **One exception:** IP geolocation has no port — `StoreKeysHandler` holds the concrete `*geoip.Reader` from the external `matfagroup/geoip` library (gap [G-31](#25-known-gaps--engineering-backlog)) |
| DDD | Value objects with validating constructors, entities, and invariants in `domain/identity` and `domain/prekey` |
| CQRS | Writes in `application/command`, reads in `application/query`; they share no types beyond the domain |
| Composition root | `internal/composition/root.go` is the only place that knows concrete types, and the only place that constructs the object graph |
| Fail-soft messaging | Missing Kafka degrades to no-op publishers (`nil` interfaces, nil-checked at call sites) rather than failing requests |
| Thin edges | Handlers decode, delegate, and map errors to status codes. No business logic lives in `presentation` |

### Layer dependency graph

```mermaid
flowchart LR
    P["Presentation<br/>http · grpc"]
    A["Application<br/>command · query · event · port"]
    D["Domain<br/>identity · prekey · port · errors"]
    I["Infrastructure<br/>postgres · redis · kafka · logging"]
    CFG["config<br/>YAML + Vault via confkit"]
    C["Composition root"]

    P --> A
    P --> D
    A --> D
    I --> D
    I --> CFG
    C --> CFG
    C --> P
    C --> A
    C --> I
```

### Allowed vs forbidden

| Allowed | Forbidden |
|---|---|
| Application → Domain, `application/event`, `application/port` | Application → Infrastructure concrete types |
| Query → `application/port` (e.g. `OPKMonitor`) | Query → `application/command` concrete types |
| Infrastructure → Domain ports | Domain → anything outside `internal/domain` |
| Presentation → Application + domain sentinel errors | Presentation → `infrastructure/persistence` directly |
| Composition → every layer | Any circular package import |

The event envelope lives only in `application/event`; the Kafka adapter has no envelope type of its
own. `internal/config` sits outside the layers: only the composition root, the Postgres config
mapper, and the `cmd/*` entrypoints import it. The GeoIP reader is opened by the composition root
and injected into `StoreKeysHandler` through `WithGeoIP`; `application/command` therefore imports
`github.com/matfagroup/geoip` directly, the only third-party adapter type the application layer
depends on.

---

## 9. Repository & Package Layout

```
signal-keys-service/
├── Makefile                          # build · run · deps · proto · migrate-*
├── docs/
│   ├── ARCHITECTURE.md               # this document
│   └── REST-API.md                   # client-facing HTTP contract
├── config/
│   └── config.{develop,qa,local}.yaml # non-secret settings per APP_ENV (see §20)
├── devops/
│   ├── .gitlab-ci.yml                # develop + qa stages, includes the pipes below
│   ├── docker-compose.yml            # app + one-shot migrate job, Vault bootstrap env
│   ├── dockerfiles/Dockerfile        # multi-stage static build, ships config/*.yaml
│   ├── pipes-develop/                # startup + deploy pipelines (develop branch)
│   └── pipes-qa/                     # startup + deploy pipelines (qa)
└── src/                              # Go module root (module signal-keys-service)
    ├── go.mod · go.sum
    ├── .env                          # local-only secrets for APP_ENV=local (gitignored)
    ├── run.local.sh                  # local helper (gitignored): sources .env, APP_ENV=local, go run
    ├── proto/user_device.proto       # gRPC contract source
    ├── migrations/                   # 000002 … 000009 (see §18)
    ├── cmd/
    │   ├── server/main.go            # confkit load + revoke, telemetry, composition, signals
    │   ├── migrate/main.go           # migration CLI (up/down/goto/version/force)
    │   └── configcheck/main.go       # loads config via confkit and prints it without secrets
    └── internal/
        ├── config/                   # YAML + Vault secrets → typed Config + Validate
        ├── domain/                   # pure model, zero external imports
        │   ├── identity/             # UserID, DeviceID, RegistrationID, PublicKey,
        │   │                         #   Identity, UserDevice, Location, metadata validators
        │   ├── prekey/               # SignedPreKey, OneTimePreKey, KeyBundle, KeyID, sizes
        │   ├── port/                 # driven ports (repos, cache, publisher, unit of work)
        │   └── errors.go             # sentinel errors + IsValidation
        ├── application/
        │   ├── command/              # write use cases
        │   ├── query/                # read use cases
        │   ├── event/                # envelope.go · topics.go · actions.go
        │   └── port/                 # OPKMonitor, correlation-ID context helpers
        ├── infrastructure/
        │   ├── persistence/postgres/ # dual pool, routing, UoW, repos, SQL, stats, tracer
        │   ├── cache/redis/          # client + UserDeviceCache adapter
        │   ├── messaging/kafka/      # producer, topic manager
        │   └── logging/              # correlation-ID generator
        ├── presentation/
        │   ├── http/                 # router, handlers, dto, binding, errmap, middleware, response
        │   └── grpc/                 # UserDeviceService impl, auth interceptors, gen/userdevicev1
        ├── composition/root.go       # DI graph + lifecycle (closers, LIFO shutdown), GeoIP open/reload
        └── mocks/                    # hand-written test doubles (no codegen)
```

---

## 10. Layer Responsibilities

### 10.1 Domain — `internal/domain`

The only layer with no external dependencies. It may not import Gin, gRPC, pgx, Redis, or Sarama.

| Package | Contents |
|---|---|
| `identity` | Value types `UserID`, `DeviceID`, `RegistrationID`, `PublicKey`, `Location` (`{Country, City, IpAddress}`; `NewLocation` returns `nil` when all three are empty); entities `Identity`, `UserDevice` (optional `DisplayName`, optional `*Location`); the `PublicKeySize = 33`, `MaxIDLength = 128`, and `MaxDisplayNameLength = 40` constants; platform/OS enums and version/resolution/display-name validators |
| `prekey` | `SignedPreKey`, `OneTimePreKey`, `KeyBundle`, `KeyID`; the `SignatureSize = 64` and `MaxKeyID` constants, plus `PublicKeySize` re-exported from `identity` |
| `port` | Driven ports: `IdentityRepository`, `SignedPreKeyRepository`, `OneTimePreKeyRepository`, `UserDeviceRepository`, `UserDeviceCache`, `KafkaPublisher`, `UnitOfWork` + `RepoSet` |
| `errors.go` | 30 sentinel errors plus `IsValidation(err) bool` (26 of them), which drives `400` / `InvalidArgument` mapping; `ErrUserDeviceNotFound` maps to HTTP `404` / gRPC `NotFound` outside `IsValidation` |

Invariants live in the constructors (`NewUserID`, `NewRegistrationID`, `NewPublicKey`,
`NewSignedPreKey`, `NewOneTimePreKey`, …), and every write path goes through them, so no transport
can persist an object that violates them — see [§14](#14-validation-matrix).

### 10.2 Application — `internal/application`

| Package | Contents |
|---|---|
| `command` | `StoreKeys`, `AddOneTimePreKeys`, `RotateSignedPreKey`, `UpdateDisplayName`, `UserSessionLogout` (gRPC `LogoutWebDevice`), `DeleteUser`, `CacheUserDevices`, `OPKMonitor`, `UserDevicesChangedPublisher` |
| `query` | `GetKeyMaterial`, `ConsumeKeyBundle`, `CountUnusedOneTimePreKeys`, `CountUserDevices` |
| `event` | `Envelope[T]` and `Metadata` (`envelope.go`), topic constants and `OutboundTopics()` (`topics.go`), action constants (`actions.go`) |
| `port` | `OPKMonitor` interface; `WithCorrelationID` / `CorrelationID` context helpers |

Handlers accept plain command/query structs, build domain objects, orchestrate ports, and return
domain values or errors. They know nothing about HTTP status codes, Gin, or Kafka topics beyond the
constants in `application/event`. The one adapter type that reaches this layer is
`*geoip.Reader`, attached to `StoreKeysHandler` with `WithGeoIP` (a `nil` reader disables lookups).

### 10.3 Infrastructure — `internal/infrastructure`

| Package | Contents |
|---|---|
| `persistence/postgres` | `DB` (Primary/Replica manager + query router), `UnitOfWork`, four repositories, centralised SQL, `executor` abstraction, pool stats, tracing. `ConfigFromApp` maps `config.Config` to pool settings |
| `cache/redis` | `Client` (option-based constructor) and the `UserDeviceCache` hash adapter (TTL injected from YAML) |
| `messaging/kafka` | `Producer` (Sarama `SyncProducer`, `PublishRaw` only) and `TopicManager` (cluster admin). There is no consumer |
| `logging` | Correlation-ID generator (`req_*` identifiers) |

Configuration is not an infrastructure package: `internal/config` loads `config/config.{APP_ENV}.yaml`,
fills `Secrets` from Vault through `confkit`, and `Validate()`s the result — see
[§20](#20-configuration-reference).

### 10.4 Presentation — `internal/presentation`

| Package | Contents |
|---|---|
| `http/router` | Route table and middleware chain — the single source of truth for the URL surface |
| `http/handler` | Eight thin adapters: read headers → decode → call use case → map response |
| `http/dto` | Request/response JSON shapes plus the `Validate*` functions |
| `http/binding` | `StrictDecode` (caps the body at `MaxBodyBytes`, rejects unknown fields and trailing data) and multi-alphabet base64 decoding |
| `http/errmap` | `Status(err) int` — the only place that maps errors to HTTP status codes |
| `http/middleware` | `OtelRoute`, `Correlation`, `Recovery`, `Logging`, the four `Require*Header` guards, and `OptionalClientIP` |
| `http/response` | `Responder` with `Empty(status)` and `JSON(status, body)` |
| `grpc/server` | `UserDeviceServer` — implementation of `UserDeviceService` |
| `grpc/auth` | Correlation and API-key unary interceptors |
| `grpc/gen` | Generated protobuf/gRPC stubs (do not edit; regenerate with `make proto`) |

### 10.5 Composition — `internal/composition`

`Build(cfg)` constructs the entire graph in dependency order, registers a closer for every resource
that owns one, and returns a `Root` holding the Gin engine, the `http.Server`, and the optional gRPC
server plus listener. `Shutdown(ctx)` runs the registered closers in **LIFO** order, sequentially,
aborting early if the context expires. `Root` also owns the optional GeoIP reader: `initGeoIP` opens
it when `geoip.enabled`, `ReloadGeoIP()` reopens the file (used by the `SIGHUP` handler in
`cmd/server`), and `GeoIP()` returns it (or `nil`).

### 10.6 Shared utilities

| Path | Status |
|---|---|
| `internal/mocks` | Hand-written, field-configurable doubles with call recording — deliberately not generated, to avoid codegen drift and import cycles |

---

## 11. Domain Model

### 11.1 Entities and relationships

```mermaid
classDiagram
    class Identity {
        +UserID userID
        +DeviceID deviceID
        +RegistrationID registrationID
        +PublicKey publicKey
    }
    class UserDevice {
        +UserID userID
        +DeviceID deviceID
        +string platform
        +string os
        +string osVersion
        +string screenResolution
        +string appVersion
        +string displayName
        +Location location
    }
    class Location {
        +string country
        +string city
        +string ipAddress
    }
    class SignedPreKey {
        +KeyID keyID
        +PublicKey publicKey
        +bytes signature
        +bool isActive
        +time expiresAt
    }
    class OneTimePreKey {
        +KeyID keyID
        +PublicKey publicKey
        +bool isUsed
        +time usedAt
    }
    class KeyBundle {
        +Identity identity
        +SignedPreKey signedPreKey
        +OneTimePreKey oneTimePreKey
    }

    Identity "1" --> "0..*" SignedPreKey : owns, max 1 active
    Identity "1" --> "0..*" OneTimePreKey : owns, consumable
    Identity "1" --> "1" UserDevice : described by
    UserDevice "1" --> "0..1" Location : resolved from X-Client-IP
    KeyBundle ..> Identity : assembles
    KeyBundle ..> SignedPreKey : assembles
    KeyBundle ..> OneTimePreKey : optional
```

**Aggregate root (logical):** the `(userId, deviceId)` identity. Pre-keys and device metadata are
subordinate and have no independent lifecycle — deleting the identity cascades to all three child
tables. `KeyBundle` is a read-model assembled per request, never persisted.

### 11.2 Value objects and their invariants

| Type | Constructor | Invariant |
|---|---|---|
| `UserID` | `NewUserID` | Trimmed, non-blank, `≤ 128` bytes, no control characters |
| `DeviceID` | `NewDeviceID` | Trimmed, non-blank, `≤ 128` bytes, no control characters |
| `RegistrationID` (`uint16`) | `NewRegistrationID` | `0 ≤ v < 16384` (the HTTP layer additionally requires `v ≥ 1`) |
| `PublicKey` (`[]byte`) | `NewPublicKey` | Exactly **33** bytes |
| `KeyID` (`int32`) | `NewKeyID` | `0 ≤ v ≤ MaxInt32` (the HTTP layer additionally requires `v ≥ 1`) |
| `SignedPreKey` | `NewSignedPreKey` | Public key exactly **33** bytes, signature exactly **64** bytes, `IsActive = true` |
| `OneTimePreKey` | `NewOneTimePreKey` | Public key exactly **33** bytes, unused |

Registration and rotation both build their signed pre-key through `NewSignedPreKey` and their
one-time pre-keys through `NewOneTimePreKey`, so the two write paths enforce the same sizes. The
`KeyID` upper bound matters because `KeyID` is an `int32` and `key_id` is a PostgreSQL `INTEGER`: a
larger value would wrap silently rather than be rejected. See [§14](#14-validation-matrix) for how
these invariants combine with the edge rules.

### 11.3 Device metadata vocabulary

| Field | Accepted values |
|---|---|
| `platform` | `IOS` · `Android` · `Web` · `Desktop` |
| `os` | `IOS` · `Android` · `Windows` · `MacOS` · `Linux` · `Web` |
| `osVersion` | `^\d{1,5}(\.\d{1,5}){0,3}$` — e.g. `17`, `17.0`, `14.1.2.1` |
| `screenResolution` | `^\d{3,5}x\d{3,5}$` — e.g. `1170x2532` |
| `appVersion` | `^\d{1,5}\.\d{1,5}\.\d{1,5}(-[a-zA-Z0-9]{1,16})?$` — e.g. `1.4.2`, `1.4.2-beta3` |
| `displayName` | Optional; empty when unset; at most `MaxDisplayNameLength` (40) Unicode characters |
| `location` | Not client-supplied on the body. `{country, city, ipAddress}` — `ipAddress` is the raw `X-Client-IP` when present; country/city come from GeoIP. Any field may be empty; the whole value is absent when all three are |

`platform` is **not** part of the request body. It is taken from the `X-Platform-Id` header and
validated in the store-keys handler. `location` is likewise not part of the registration body —
`ipAddress` is whatever the gateway sent, and country/city are whatever the GeoIP database returns.
`displayName` is accepted only on `PUT /devices/display-name`, never on `POST /keys`.

### 11.4 Driven ports

| Port | Methods |
|---|---|
| `IdentityRepository` | `Get`, `Upsert`, `DeleteByUserAndDevice`, `DeleteAllByUserID` |
| `SignedPreKeyRepository` | `GetActive`, `DeactivateAll` (rotation only), `Insert` |
| `OneTimePreKeyRepository` | `BulkInsert`, `CountUnused`, `ConsumeOne` |
| `UserDeviceRepository` | `Upsert`, `UpdateDisplayName`, `GetByUserAndDevice`, `ListFullByUserID`, `CountByUserID`, `DeleteByUserAndDevice`, `DeleteAllByUserID` |
| `UserDeviceCache` | `ReplaceUserDevices`, `DeleteDevice`, `DeleteAllDevices` |
| `KafkaPublisher` | `PublishRaw(ctx, topic, key, payload)` |
| `UnitOfWork` | `Do(ctx, func(ctx, RepoSet) error)` |
| `RepoSet` | `Identity()`, `UserDevice()`, `SignedPreKey()`, `OneTimePreKey()` — all bound to one transaction |

---

## 12. Application Layer (CQRS)

### 12.1 Commands — write use cases

| Handler | Trigger | Effect | Transactional? |
|---|---|---|---|
| `StoreKeysHandler` | `POST /keys` | Resolve `ClientIP` (from `X-Client-IP`) to country/city via GeoIP — never fails; country/city empty on any error, but a non-blank IP is still kept as `location.ipAddress`. Then one transaction: upsert identity → upsert device (with `location`; `display_name` empty so `COALESCE` preserves any existing label) → insert SPK → bulk-insert OPKs → list all of the user's devices (including `display_name` / `location`). An empty list is an error. Then Redis `ReplaceUserDevices` with that list. Then async publish `user.devices.changed` (every platform). Fails with `409`/`500` if the device already has an active SPK | Yes (DB part) |
| `AddOneTimePreKeysHandler` | `POST /keys/prekeys` | Bulk-insert OPKs via `CopyFrom`. Does **not** verify the identity exists | No |
| `RotateSignedPreKeyHandler` | `PUT /keys/signed-prekey` | One transaction: read identity (404 if absent) → deactivate all SPKs → insert new active SPK | Yes |
| `UpdateDisplayNameHandler` | `PUT /devices/display-name` | One transaction: `UpdateDisplayName` (`ErrUserDeviceNotFound` if no row) → `ListFullByUserID`. Then Redis `ReplaceUserDevices` when the list is non-empty. Publishes nothing. HTTP layer restricts the caller to `user.mobile` | Yes (DB part) |
| `UserSessionLogoutHandler` | gRPC `LogoutWebDevice` | One transaction: `GetByUserAndDevice` (`ErrUserDeviceNotFound`) → require platform `Web` (`ErrDeviceNotWeb`) → delete the `user_device` row → delete the `signal_identity` row (cascade removes pre-keys). Then Redis `DeleteDevice`, then async publish `user.devices.changed` | Yes (DB part) |
| `DeleteUserHandler` | gRPC `DeleteUser` | One transaction: list the user's device ids → delete all `user_device` rows → delete all `signal_identity` rows (cascade). Then Redis `DeleteAllDevices`. Returns the removed device ids. Publishes nothing | Yes (DB part) |
| `CacheUserDevicesHandler` | gRPC `CacheUserDevices` | Read device list, including `location` (Replica) → Redis `ReplaceUserDevices`. Returns `cached=false` when the user has no devices | No |
| `OPKMonitorHandler` | Spawned after each bundle consume | `CountUnused`; if `remaining < threshold`, publish `key_bundle.opk.low`. Never returns an error — logs only | No |
| `UserDevicesChangedPublisherHandler` | `StoreKeys` and `UserSessionLogout` | Detached goroutine publishing `user.devices.changed`, keyed by `userId` | No |

### 12.2 Queries — read use cases

| Handler | Trigger | Effect | Reads from |
|---|---|---|---|
| `GetKeyMaterialHandler` | `GET /keys/:userId/:deviceId` | Identity + active SPK. No OPK is consumed | Primary (inside a transaction) |
| `ConsumeKeyBundleHandler` | `GET /keys/bundle/:userId` | Identity + active SPK + `ConsumeOne` OPK in one transaction, then spawns the low-OPK check | Primary (write transaction) |
| `CountUnusedOneTimePreKeysHandler` | `GET /keys/count` | `CountUnused` for the caller's own device | **Replica** |
| `CountUserDevicesHandler` | gRPC `CountUserDevices` | `CountByUserID` on `user_device` | **Replica** |

Note the asymmetry: `GetKeyMaterial` is a pure read but still runs inside a Primary transaction
because it goes through `UnitOfWork`. Only `CountUnused` and the two gRPC device reads
(`CacheUserDevices`, `CountUserDevices`) actually reach the Replica — see
[§18.1](#181-dual-pool-routing).

### 12.3 Asynchronous work

Both async paths follow the same pattern, and neither is a queue:

```go
detachedCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
go func() {
    defer cancel()
    defer recoverAndLog()
    doWork(detachedCtx)
}()
```

`context.WithoutCancel` keeps the trace and correlation values but detaches the cancellation signal,
so the work survives the HTTP response. Each goroutine has a **10-second** budget and recovers from
panics. There is no bound on the number of concurrent goroutines, no retry, and no persistence — an
overload or a broker outage silently drops events.

### 12.4 Event package

`application/event` owns the wire contract so use cases never import Kafka:

- `envelope.go` — `Envelope[T]` → `{ id, action, data, timestamp, metadata }`; `Metadata` →
  `map[string]string`
- `topics.go` — `TopicUserDevicesChanged`, `TopicKeyBundleOPKLow`, and `OutboundTopics()` (the
  list the bootstrap ensures exists)
- `actions.go` — `ActionUserDevicesChanged`, `ActionKeyBundleOPKLow`

The service consumes no topics, so there are only outbound constants.

---
---

# Part III — Interfaces & Contracts

## 13. HTTP API Reference

> This section is the architectural summary of the HTTP surface. For the full client-facing
> contract — per-field types, ranges, patterns, enums, nullability, sample payloads, idempotency
> behaviour, side effects, and state prerequisites — see [`REST-API.md`](./REST-API.md).

### 13.1 Middleware chain

```mermaid
flowchart LR
    REQ["Request"] --> O["OtelRoute<br/>sets http.route + span name"]
    O --> C["Correlation<br/>X-Request-Id in/out"]
    C --> R["Recovery<br/>panic → 500"]
    R --> L["Logging<br/>logs after handler"]
    L --> S{"Route group?"}
    S -->|/health| H["Health handler"]
    S -->|/api/signal/v1| G["RequireUserID<br/>RequireUserRole<br/>RequireDeviceID<br/>RequirePlatformID<br/>OptionalClientIP"]
    G --> HND["Endpoint handler"]
```

**Global middleware, in order:** `OtelRoute` → `Correlation` → `Recovery` → `Logging`.
Gin's mode comes from `server.run_mode` in the YAML (`release` for develop/qa, `debug` for local;
empty falls back to `ReleaseMode`), with no default logger or recovery.

**Group middleware** on `/api/signal/v1`: every endpoint requires all four identity headers, and
`OptionalClientIP` captures `X-Client-IP` when it is present.

| Header | Required on | Missing or blank → |
|---|---|---|
| `X-User-ID` | all `/api/signal/v1/*` | `401` (empty body) |
| `X-User-Role` | all `/api/signal/v1/*` | `401` (empty body) |
| `X-Device-ID` | all `/api/signal/v1/*` | `401` (empty body) |
| `X-Platform-Id` | all `/api/signal/v1/*` | `401` (empty body) |
| `X-Client-IP` | optional on `/api/signal/v1/*`; only `POST /keys` reads it | never rejected — absent or blank means no location; non-blank keeps `ipAddress` even when GeoIP fails |
| `X-Request-Id` | optional everywhere | generated, and always echoed back |

Header values are trimmed before use, so leading and trailing whitespace never reaches the database
or Redis, and a whitespace-only header is treated as missing. Beyond presence, the middleware does
not inspect the value: `X-User-ID` and `X-Device-ID` are validated by the domain (length and control
characters) and produce `400`, while `X-Platform-Id` and `X-User-Role` are checked against their
enums only in `POST /keys`. The platform is stored; the role (`user.mobile` | `user.web`) is
validated on registration and used as an authorization gate on `PUT /devices/display-name`
(`user.mobile` only → otherwise `403`). `X-Client-IP` is trimmed but not validated anywhere: a
non-blank value is stored as `location.ipAddress`, and a value that is not a usable IP address just
produces a failed GeoIP lookup (empty country/city).

### 13.2 Endpoint summary

| Method | Path | Purpose | Success |
|---|---|---|---|
| `GET` | `/health` | Liveness/readiness | `200` empty, or `503` |
| `POST` | `/api/signal/v1/keys` | Register device, publish all key material | `200` empty |
| `GET` | `/api/signal/v1/keys/count` | Unused OPKs for the caller's own device | `200` JSON |
| `GET` | `/api/signal/v1/keys/:userId/:deviceId` | Peer identity + active SPK (no OPK) | `200` JSON |
| `POST` | `/api/signal/v1/keys/prekeys` | Replenish OPK pool | `200` empty |
| `GET` | `/api/signal/v1/keys/bundle/:userId` | Full bundle, consumes one OPK | `200` JSON |
| `PUT` | `/api/signal/v1/keys/signed-prekey` | Rotate the signed pre-key | `200` JSON |
| `PUT` | `/api/signal/v1/devices/display-name` | Set/clear device label (`user.mobile` only) | `200` bare JSON |

"Empty" responses use `AbortWithStatus`, so they carry a status code and **no body at all** — not
even `{}`. Error responses are likewise bodiless; the status code is the entire contract.

### 13.3 `GET /health`

No headers, no auth. It pings **both** the Primary and Replica pools with a 2-second timeout and
returns `503` if either fails. It does **not** check Redis or Kafka, so a service that cannot reach
Redis at runtime still reports healthy.

### 13.4 `POST /api/signal/v1/keys` — register device

Platform comes from `X-Platform-Id`; user and device come from `X-User-ID` / `X-Device-ID`;
`X-User-Role` must be `user.mobile` or `user.web`. Nothing in the body identifies the caller. The
optional `X-Client-IP` header becomes the device's `location` (see BR-18) — `ipAddress` plus
GeoIP country/city when available; it never affects the status code. `display_name` is not part of
this body and is preserved on upsert when already set.

This is a **first-registration** endpoint: it only inserts key material. If the device already has
an active signed pre-key the transaction is rolled back with `409` (new `signedPreKey.id`) or `500`
(same id). Re-registering requires removing the device first through gRPC `LogoutWebDevice` (Web
only) or `DeleteUser`.

```jsonc
{
  "registrationId": 1234,              // 1..16383
  "identityPublicKey": "BQ…",          // base64 (4 alphabets), exactly 33 bytes
  "signedPreKey": {
    "id": 7,                           // 1..2147483647
    "publicKey": "BQ…",                // exactly 33 bytes
    "signature": "3x…"                 // exactly 64 bytes
  },
  "oneTimePreKeys": [                  // 1..150 items, unique ids
    { "id": 1, "publicKey": "BQ…" }    // id 1..2147483647, key exactly 33 bytes
  ],
  "os": "IOS",
  "osVersion": "17.0",
  "screenResolution": "1170x2532",
  "appVersion": "1.4.2"
}
```

Decoding is strict: unknown fields, trailing data after the JSON value, and type mismatches are all
rejected with `400`.

| Status | Cause |
|---|---|
| `200` | Stored (empty body) |
| `400` | Strict-decode failure, invalid base64, wrong key or signature size, bad registration ID, bad key id, OPK count/duplicate violation, invalid OS metadata, malformed identity header, `X-Platform-Id` not in the platform enum, or `X-User-Role` not `user.mobile` / `user.web` |
| `401` | A required identity header is missing or blank |
| `409` | Active signed-pre-key uniqueness violation — the device is already registered, or a concurrent registration won |
| `413` | Request body exceeds 64 KiB |
| `500` | Database failure (including a reused `signedPreKey.id` or OPK id on an already-registered device), or **Redis cache write failure after the transaction has already committed** |

### 13.5 `GET /api/signal/v1/keys/count`

Uses the caller's own `X-User-ID` / `X-Device-ID`; takes no parameters.

```jsonc
{ "count": 42 }
```

### 13.6 `GET /api/signal/v1/keys/:userId/:deviceId` — peer key material

```jsonc
{
  "data": {
    "registrationId": 1234,
    "identityPublicKey": "BQ…",
    "signedPreKey": { "id": 7, "publicKey": "BQ…", "signature": "3x…" }
  },
  "responseCode": 200,
  "message": "Success"
}
```

| Status | Cause |
|---|---|
| `200` | Found |
| `400` | Blank path parameter, or one that is over 128 bytes or contains control characters |
| `401` | Missing identity header |
| `403` | Path `userId` equals the caller's `X-User-ID` (BR-8) — compared after trimming, so padding cannot bypass it |
| `404` | Identity not found, or the device has no active signed pre-key |

Binary values are always re-encoded with **standard** base64 (`base64.StdEncoding`) on the way out,
regardless of which alphabet the client used on the way in.

### 13.7 `POST /api/signal/v1/keys/prekeys` — replenish

```jsonc
{ "oneTimePreKeys": [ { "id": 151, "publicKey": "BQ…" } ] }   // 1..100 items
```

Each element is validated exactly as in `POST /keys`: `id` in `1 … 2147483647`, unique within the
request, and a public key that decodes to exactly 33 bytes.

Returns `200` with an empty body. Because this handler does not check that the identity exists,
posting keys for an unregistered device produces a foreign-key violation that surfaces as `500`, not
`404`. It also does not detect key IDs that already exist — a duplicate primary key is likewise a
`500`.

### 13.8 `GET /api/signal/v1/keys/bundle/:userId` — consume bundle

`deviceId` is a **required query parameter**: `?deviceId=<device>`.

```jsonc
{
  "data": {
    "registrationId": 1234,
    "identityPublicKey": "BQ…",
    "signedPreKey": { "id": 7, "publicKey": "BQ…", "signature": "3x…" },
    "oneTimePreKeys": [ { "id": 12, "publicKey": "BQ…" } ]   // 0 or 1 element
  },
  "responseCode": 200,
  "message": "Success"
}
```

`oneTimePreKeys` is an array for wire-format stability but never holds more than one element, and is
**empty when the pool is exhausted** (BR-9). Clients must handle that case.

| Status | Cause |
|---|---|
| `200` | Bundle returned (with or without an OPK) |
| `400` | `deviceId` query parameter missing or blank, blank `userId`, or either value over 128 bytes / containing control characters |
| `401` | Missing identity header |
| `404` | Identity not found, or no active signed pre-key |

Unlike §13.6, **this endpoint performs no authorization check** — no self-fetch guard and no
relationship check. See [§23](#23-security-model).

### 13.9 `PUT /api/signal/v1/keys/signed-prekey` — rotate

```jsonc
{ "id": 8, "publicKey": "BQ…", "signature": "3x…" }
```

`id` must be in `1 … 2147483647`, the public key must decode to exactly **33** bytes, and the
signature to exactly **64** bytes. `POST /keys` applies the identical rules — both endpoints call
`validateSignedPreKeyFields`.

```jsonc
{ "data": null, "responseCode": 200, "message": "Signed prekey rotated" }
```

| Status | Cause |
|---|---|
| `200` | Rotated |
| `400` | `id` out of range, wrong key or signature length, invalid base64, strict-decode failure |
| `401` | Missing identity header |
| `404` | Device not registered |
| `409` | Active signed-pre-key uniqueness violation |
| `413` | Request body exceeds 64 KiB |

### 13.10 `PUT /api/signal/v1/devices/display-name` — update display name

```jsonc
{ "deviceId": "iphone-15-pro-a1b2c3", "displayName": "My Phone" }
```

`deviceId` is the target device under `X-User-ID` (not necessarily equal to `X-Device-ID`).
`displayName` may be omitted or empty to clear the label; otherwise at most **40** Unicode
characters. The handler rejects any role other than `user.mobile` with `403` before decoding the
body. Success returns a bare object (no envelope):

```jsonc
{ "deviceId": "iphone-15-pro-a1b2c3", "displayName": "My Phone" }
```

| Status | Cause |
|---|---|
| `200` | Updated |
| `400` | Blank `deviceId`, name too long, invalid id shape, strict-decode failure |
| `401` | Missing identity header |
| `403` | `X-User-Role` ≠ `user.mobile` |
| `404` | No `user_device` row for `(X-User-ID, body.deviceId)` |
| `413` | Request body exceeds 64 KiB |

Side effects: Postgres `UPDATE` + list devices in one transaction, then Redis `ReplaceUserDevices`.
No Kafka event.

### 13.11 Error-to-status mapping

All mapping lives in `presentation/http/errmap.Status`, evaluated in this order:

| Error | Status |
|---|---|
| `ErrIdentityNotFound`, `ErrSignedPreKeyNotFound`, `ErrUserDeviceNotFound` | `404` |
| `ErrActiveSignedPreKeyConflict` | `409` |
| `binding.ErrBodyTooLarge` | `413` |
| `binding.ErrInvalidJSON`, `ErrUnknownField`, `ErrTrailingData`, `ErrInvalidFieldType` | `400` |
| Anything matched by `domain.IsValidation` (26 sentinels) | `400` |
| Everything else | `500` |

Matching is `errors.Is`-based throughout, so wrapped errors map correctly. Handlers log at `ERROR`
only when the mapped status is `5xx`; client mistakes are not treated as service faults.

Response bodies are never populated for errors. All seven business endpoint handlers (plus health)
call `logkit.Error` with the underlying error only when the mapped status is `5xx`; `4xx` reasons
(decode failures, validation sentinels, `403`, `404`, `409`) are not logged by the handlers.
Independently, the `Logging` middleware logs every request's method, route template, and status —
at `warn` for `4xx` and `error` for `5xx` — so a `5xx` produces two `error` records (handler with
the cause, middleware without), and a `4xx` produces one `warn` record without the cause.

---

## 14. Validation Matrix

Validation runs in **four layers**, and every layer is authoritative on its own — each one is
written so that it still holds if a caller skips the layers above it.

| Layer | Location | Responsibility |
|---|---|---|
| Transport | `binding.StrictDecode` | Body size cap, strict JSON (unknown fields, trailing data, type mismatches) |
| Presentation | `middleware`, handlers | Trims identity headers and path/query params; rejects blanks |
| Edge contract | `dto.Validate*` | Field-by-field rules with precise error sentinels → `400` |
| Domain | value-object constructors | The same invariants, enforced for every transport |

### Rules by input

| Input | Rule | Enforced by |
|---|---|---|
| Request body | `≤ 64 KiB`, else `413` | `binding.MaxBodyBytes` |
| `X-User-ID`, `X-Device-ID` | present and non-blank → else `401`; trimmed; `≤ 128` bytes; no control characters | `requireHeader`, then `NewUserID` / `NewDeviceID` |
| `X-Platform-Id` | present → else `401`; one of `IOS`/`Android`/`Web`/`Desktop` on `POST /keys` | `requireHeader`, `IsValidPlatform` |
| `X-User-Role` | present → else `401`; one of `user.mobile`/`user.web` on `POST /keys`; `user.mobile` required on `PUT /devices/display-name` else `403` | `requireHeader`, `IsValidUserRole`, display-name handler |
| `X-Client-IP` | optional; trimmed; **no validation** — a non-blank value is kept as `ipAddress`; unusable values just skip country/city | `optionalHeader`, `lookupClientLocation`, `NewLocation` |
| `displayName` | empty or ≤ 40 Unicode characters | `IsValidDisplayName`, `ValidatePutDisplayName` |
| body `deviceId` (display-name) | same rules as `DeviceID` | `ValidatePutDisplayName`, `NewDeviceID` |
| `:userId`, `:deviceId`, `?deviceId` | trimmed, non-blank, `≤ 128` bytes, no control characters | handler + `NewUserID` / `NewDeviceID` |
| `registrationId` | `1 … 16383` | `ValidatePostSignalKeys` |
| `identityPublicKey` | non-blank, decodable base64, **exactly 33 bytes** | `validatePublicKey`, `NewPublicKey` |
| `signedPreKey.id` | `1 … 2147483647` | `validateKeyID`, `NewKeyID` |
| `signedPreKey.publicKey` | non-blank, decodable base64, **exactly 33 bytes** | `validatePublicKey`, `NewPublicKey` |
| `signedPreKey.signature` | non-blank, decodable base64, **exactly 64 bytes** | `validateSignature`, `NewSignedPreKey` |
| `oneTimePreKeys` | `1 … 150` on `POST /keys`, `1 … 100` on `POST /keys/prekeys`, unique ids | `validateOPKs` |
| `oneTimePreKeys[].id` | `1 … 2147483647` | `validateKeyID`, `NewKeyID` |
| `oneTimePreKeys[].publicKey` | non-blank, decodable base64, **exactly 33 bytes** | `validatePublicKey`, `NewOneTimePreKey` |
| `os` | one of `IOS`/`Android`/`Windows`/`MacOS`/`Linux`/`Web` | `IsValidOS` |
| `osVersion` | `^\d{1,5}(\.\d{1,5}){0,3}$` | `IsValidVersion` |
| `screenResolution` | `^\d{3,5}x\d{3,5}$` | `IsValidScreenResolution` |
| `appVersion` | `^\d{1,5}\.\d{1,5}\.\d{1,5}(-[a-zA-Z0-9]{1,16})?$` | `IsValidAppVersion` |

`POST /keys` and `PUT /keys/signed-prekey` share one function, `validateSignedPreKeyFields`, so the
two write paths cannot drift apart on the key material they accept.

### Design notes

**Key sizes are a domain invariant, not an edge rule.** `identity.NewPublicKey` enforces the 33-byte
DJB encoding, so registration, rotation, and any future transport all reject truncated key material.
Before this was centralised, `POST /keys` accepted a key of any length and the failure only surfaced
later on a peer's device when X3DH failed.

**Zero is treated as "field absent" on the wire.** `registrationId` and all pre-key ids must be
`>= 1`, even though the domain and the DB `CHECK` permit `0`. Go decodes a missing JSON number as `0`,
so accepting `0` would let a client omit the field entirely; the HTTP layer is deliberately stricter
than storage. Every id is also capped at `MaxInt32`, because `KeyID` is an `int32` and `key_id` is a
PostgreSQL `INTEGER` — a larger value would silently wrap rather than be rejected.

**Free-text metadata is length-bounded by construction.** Each metadata pattern is anchored *and*
bounded (`\d{1,5}` rather than `\d+`), so a matching value can never be larger than the `TEXT`
column it lands in.

**The body cap protects the array limits.** The `≤ 150` one-time pre-key rule can only run after the
JSON array has been decoded, so without a size cap a client could force a multi-megabyte allocation
before validation rejected it. `MaxBodyBytes` is `64 KiB` against a largest legitimate payload of
roughly `12 KiB`.

### Base64 handling

`binding.DecodeBase64` accepts **four** alphabets and tries each in turn: `StdEncoding`,
`RawStdEncoding` (no padding), `URLEncoding`, and `RawURLEncoding`. Input is trimmed first; empty
input yields `ErrEmptyKey` and an undecodable value yields `ErrInvalidBase64`. Output is always
re-encoded as standard base64. This leniency is intentional, to accommodate heterogeneous client
platforms.

---

## 15. gRPC API

**Contract:** `src/proto/user_device.proto`, package `signalkeys.userdevice.v1`.
**Generated code:** `internal/presentation/grpc/gen/userdevicev1` — regenerate with
`make proto`, never edit by hand.

```protobuf
service UserDeviceService {
  rpc CacheUserDevices(CacheUserDevicesRequest) returns (CacheUserDevicesResponse);
  rpc CountUserDevices(CountUserDevicesRequest) returns (CountUserDevicesResponse);
  rpc LogoutWebDevice(LogoutWebDeviceRequest)   returns (LogoutWebDeviceResponse);
  rpc DeleteUser(DeleteUserRequest)             returns (DeleteUserResponse);
}
message CacheUserDevicesRequest  { string user_id = 1; }
message CacheUserDevicesResponse { bool   cached  = 1; }
message CountUserDevicesRequest  { string user_id = 1; }
message CountUserDevicesResponse { int32  count   = 1; }
message LogoutWebDeviceRequest   { string user_id = 1; string device_id = 2; }
message LogoutWebDeviceResponse  {}
message DeleteUserRequest        { string user_id = 1; }
message DeleteUserResponse       { repeated string device_ids = 1; }
```

This is the internal, service-to-service surface for everything about a user's *set* of devices:
warming the Redis device cache, counting devices, and removing devices. Device removal exists
**only** here — there is no REST delete and no Kafka consumer.

| RPC | Handler | What it does | Kafka |
|---|---|---|---|
| `CacheUserDevices` | `CacheUserDevicesHandler` | Lists the user's devices (with `location`) from the Replica and rewrites the Redis hash (`DEL` + `HSET` + `EXPIRE`) | — |
| `CountUserDevices` | `CountUserDevicesHandler` | `SELECT COUNT(*)` on `user_device` (Replica) | — |
| `LogoutWebDevice` | `UserSessionLogoutHandler` | In one transaction: loads the device, requires platform `Web`, deletes its `user_device` and `signal_identity` rows (pre-keys cascade). Then `HDEL` of the device field | `user.devices.changed` |
| `DeleteUser` | `DeleteUserHandler` | In one transaction: lists the user's device ids, deletes all `user_device` and `signal_identity` rows (pre-keys cascade). Then `DEL` of the whole hash. Returns the removed ids in `device_ids` (empty list if the user had none) | — |

| Aspect | Detail |
|---|---|
| Listen address | `:{grpc.port}` — `8090` in every shipped YAML |
| Enabled when | `grpc.enabled: true` (all shipped YAML files) |
| Interceptors | `grpckit.ServerOption()` for tracing, then correlation (`x-request-id`), then API key (`x-api-key`) |
| Auth | Plain string comparison against `GRPC_API_KEY`, read from Vault at `self/config` (or from the environment with `APP_ENV=local`). `config.Validate` requires the key to be non-empty, so the "empty key disables auth" branch in the interceptor (which logs a startup warning) is unreachable through normal startup |
| Shutdown | `GracefulStop()`, escalating to `Stop()` if the shutdown context expires |

| Outcome | Code |
|---|---|
| `CacheUserDevices`: devices found and cached | `OK`, `cached=true` |
| `CacheUserDevices`: user has no devices | `OK`, `cached=false` — deliberately not an error |
| `CountUserDevices` | `OK`, `count` (`0` for an unknown user) |
| `LogoutWebDevice` succeeded | `OK`, empty response |
| `DeleteUser` succeeded | `OK`, `device_ids` |
| `user_id` (or `device_id` on `LogoutWebDevice`) empty | `InvalidArgument` |
| An id that fails domain validation (too long, control characters, whitespace-only) on `LogoutWebDevice` / `DeleteUser` | `InvalidArgument` (the message carries the domain error text) |
| The same invalid id on `CacheUserDevices` / `CountUserDevices` | `Internal` — these two RPCs do not distinguish validation errors |
| `LogoutWebDevice` on a device whose platform is not `Web` (`ErrDeviceNotWeb`) | `InvalidArgument` |
| `LogoutWebDevice` on an unknown `(user_id, device_id)` (`ErrUserDeviceNotFound`) | `NotFound` |
| Missing metadata / missing or wrong API key | `Unauthenticated` |
| Repository or Redis failure | `Internal` (details logged, never returned) |

If the Redis step fails after `LogoutWebDevice` or `DeleteUser` committed, the RPC returns
`Internal` even though the Postgres rows are already gone; retrying `LogoutWebDevice` then returns
`NotFound`, and retrying `DeleteUser` returns an empty `device_ids`.

---

## 16. Kafka Contracts

### 16.1 Envelope

The service only **publishes**; it has no Kafka consumer. Every message uses the platform envelope
defined in `application/event/envelope.go`:

```jsonc
{
  "id":        "<uuid v4>",
  "action":    "<action name>",
  "data":      { /* payload, shape depends on the topic */ },
  "timestamp": "<RFC3339 UTC>",
  "metadata":  {}
}
```

### 16.2 Consumed topics

None. The former consumer of `user.sessions.logout_requested` was removed; device logout is now the
gRPC `LogoutWebDevice` call ([§15](#15-grpc-api)).

### 16.3 Published topics

```jsonc
// Topic: user.devices.changed   ·   message key = userId
{
  "id": "8f14e45f-…", "action": "user-devices-changed",
  "data": { "userId": "u-123" },
  "timestamp": "2026-08-08T11:04:05Z", "metadata": {}
}

// Topic: key_bundle.opk.low     ·   message key = deviceId
{
  "id": "b1946ac9-…", "action": "key_bundle.opk.low",
  "data": { "userId": "u-123", "deviceId": "d-456" },
  "timestamp": "2026-08-08T11:04:05Z", "metadata": {}
}
```

| Topic | Published when | Key | Consumer expectation |
|---|---|---|---|
| `user.devices.changed` | Every successful registration (any platform), and every successful gRPC `LogoutWebDevice`. **Not** published by `DeleteUser` | `userId` | Refresh any cached view of the user's device set |
| `key_bundle.opk.low` | After a bundle consume, when `remaining < kafka.opk_low_threshold` | `deviceId` | Nudge the specific device to replenish |

Keying by `userId` (respectively `deviceId`) guarantees per-user (per-device) partition ordering.

> **Contract note:** the two events use different conventions for `action`.
> `user.devices.changed` uses a distinct dashed action name (`ActionUserDevicesChanged` =
> `user-devices-changed`), whereas `key_bundle.opk.low` reuses the topic string as the action
> (`ActionKeyBundleOPKLow`). Consumers must not assume either convention. Recorded as
> [gap G-8](#25-known-gaps--engineering-backlog).

### 16.4 Producer and topic management

| Aspect | Setting |
|---|---|
| Producer type | Sarama `SyncProducer` wrapped by `kafkakit.Produce` for tracing |
| Acknowledgement | `WaitForAll` (all in-sync replicas) |
| Retries | `kafka.producer_retry_max` (`3` in the shipped YAML) |
| Protocol version | `sarama.V2_8_0_0` |
| SASL | `PLAIN` mechanism, enabled only when **both** `KAFKA_USERNAME` and `KAFKA_PASSWORD` are set (Vault `shared/kafka`; `config.Validate` requires both) |
| Topic creation | At boot, when `kafka.auto_create_topics: true`, `TopicManager.EnsureTopic` lists topics and creates any missing entry from `OutboundTopics()` using `kafka.topic_partitions` / `kafka.replication_factor`. The admin client is closed immediately afterwards. Failures are warnings |

Business events go through `PublishRaw(ctx, topic, key, payload)`, with the topic named explicitly
from `application/event` — the producer's only publishing method.

---
---

# Part IV — Runtime Behaviour

## 17. Request & Event Flows

### 17.1 Device registration

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant M as Middleware
    participant H as StoreKeys handler
    participant S as StoreKeysHandler
    participant GEO as GeoIP reader
    participant TX as UnitOfWork — Primary tx
    participant R as Redis
    participant K as Kafka

    C->>M: POST /keys + identity headers (+ optional X-Client-IP) + body
    M->>M: OtelRoute, Correlation, Recovery, Logging, Require*Header, OptionalClientIP
    M->>H: forward
    H->>H: StrictDecode + ValidatePostSignalKeys
    H->>H: validate X-User-Role and X-Platform-Id, decode base64 fields
    H->>S: Handle(StoreKeysCommand incl. ClientIP)
    opt ClientIP set and geoip enabled
        S->>GEO: Lookup(ClientIP)
        GEO-->>S: country, city (empty on any error)
    end
    S->>S: build Identity / SignedPreKey / OneTimePreKeys
    S->>TX: begin
    TX->>TX: upsert identity
    TX->>TX: upsert user_device (location/display_name kept via COALESCE when unset)
    TX->>TX: insert new active SPK
    alt device already has an active SPK
        TX-->>S: rollback (idx_spk_active_unique → 409, PK → 500)
        S-->>H: error
        H-->>C: 409 / 500
    end
    TX->>TX: CopyFrom bulk-insert OPKs
    TX->>TX: ListFullByUserID (all of the user's devices)
    TX-->>S: commit
    S->>R: ReplaceUserDevices (MULTI: DEL + HSET all devices + EXPIRE ttl)
    alt Redis write fails
        S-->>H: error (DB already committed)
        H-->>C: 500
    else Redis write succeeds
        S--)K: async publish user.devices.changed
        S-->>H: nil
        H-->>C: 200 (empty body)
    end
```

The ordering inside the transaction matters: identity must be upserted before `user_device` because
of the foreign key. Nothing is deactivated or deleted, so the SPK insert is where a repeat
registration fails. Listing the devices inside the transaction lets the Redis hash be rebuilt from a
consistent snapshot of every device of the user, not just the one that registered. The Redis write
is deliberately **outside** the transaction, which is what makes the `500`-after-commit path in the
diagram possible.

The GeoIP lookup runs before any validation in `StoreKeysHandler` and outside the transaction. It
is skipped when `ClientIP` is empty or no reader was injected (`geoip.enabled: false`), and every
lookup error — invalid, reserved or unknown address, closed reader — is swallowed without a log
record (country/city stay empty). `NewLocation` still keeps a non-blank `ClientIP` as
`location.ipAddress`, so a failed lookup does not drop the IP the gateway sent.

### 17.2 Consuming a key bundle

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant H as ConsumeBundle handler
    participant Q as ConsumeKeyBundleHandler
    participant TX as UnitOfWork — Primary tx
    participant G as Detached goroutine
    participant K as Kafka

    C->>H: GET /keys/bundle/:userId?deviceId=…
    H->>H: require deviceId query param
    H->>Q: Handle(ConsumeKeyBundleQuery)
    Q->>TX: begin
    TX->>TX: Identity.Get → 404 if missing
    TX->>TX: SignedPreKey.GetActive → 404 if missing
    TX->>TX: OPK ConsumeOne (FOR UPDATE SKIP LOCKED)
    TX-->>Q: commit → KeyBundle (OPK may be nil)
    Q--)G: spawn low-OPK check (10s budget, detached ctx)
    Q-->>H: KeyBundle
    H-->>C: 200 BundleResponse
    G->>G: CountUnused on Replica
    alt remaining < kafka.opk_low_threshold
        G->>K: publish key_bundle.opk.low
    else healthy
        G->>G: log and stop
    end
```

`FOR UPDATE SKIP LOCKED` is what makes concurrent bundle fetches safe: two senders racing for the
same device each lock a *different* unused row, so no key is handed out twice and neither request
blocks. If no unused row exists, the `UPDATE` matches nothing, `pgx.ErrNoRows` is translated to
`(nil, nil)`, and the bundle is returned with an empty `oneTimePreKeys` array.

### 17.3 Web device logout — gRPC `LogoutWebDevice`

```mermaid
sequenceDiagram
    autonumber
    participant S as Internal service
    participant G as gRPC server + interceptors
    participant L as UserSessionLogoutHandler
    participant TX as UnitOfWork — Primary tx
    participant R as Redis
    participant K as Kafka

    S->>G: LogoutWebDevice(user_id, device_id) + x-api-key
    G->>G: correlation → API key; empty id → InvalidArgument
    G->>L: Handle(userId, deviceId)
    L->>TX: begin
    TX->>TX: UserDevice.GetByUserAndDevice
    alt no row
        TX-->>G: ErrUserDeviceNotFound → NotFound
    else platform != Web
        TX-->>G: ErrDeviceNotWeb → InvalidArgument
    else Web device
        TX->>TX: DELETE FROM user_device WHERE user_id = $1 AND device_id = $2
        TX->>TX: DELETE FROM signal_identity WHERE user_id = $1 AND device_id = $2
        Note over TX: CASCADE removes SPK and OPK rows
        TX-->>L: commit
        L->>R: HDEL user:{userId}:devices {deviceId}
        L--)K: async publish user.devices.changed
        L-->>G: nil
        G-->>S: OK
    end
```

### 17.4 Account deletion — gRPC `DeleteUser`

```mermaid
sequenceDiagram
    autonumber
    participant S as Internal service
    participant G as gRPC server + interceptors
    participant D as DeleteUserHandler
    participant TX as UnitOfWork — Primary tx
    participant R as Redis

    S->>G: DeleteUser(user_id) + x-api-key
    G->>D: Handle(userId)
    D->>TX: begin
    TX->>TX: listUserDeviceIDs (ListFullByUserID)
    TX->>TX: DELETE FROM user_device WHERE user_id = $1
    TX->>TX: DELETE FROM signal_identity WHERE user_id = $1
    Note over TX: CASCADE removes SPK and OPK rows
    TX-->>D: commit
    D->>R: DEL user:{userId}:devices
    D-->>G: deviceIDs
    G-->>S: DeleteUserResponse{device_ids}
```

`DeleteUser` works for every platform and publishes no event; the caller receives the removed
device ids in the response and is responsible for any downstream notification.

### 17.5 gRPC cache warm

```mermaid
sequenceDiagram
    autonumber
    participant S as Internal service
    participant G as gRPC server
    participant I as Interceptors
    participant H as CacheUserDevicesHandler
    participant DB as UserDeviceRepository — Replica
    participant R as Redis

    S->>G: CacheUserDevices(user_id) + x-api-key
    G->>I: correlation → API key
    I->>H: Handle
    H->>DB: ListFullByUserID incl. location (ordered by created_at, device_id)
    alt no devices
        H-->>G: cached=false
    else devices found
        H->>R: ReplaceUserDevices (MULTI: DEL + HSET + EXPIRE)
        H-->>G: cached=true
    end
    G-->>S: CacheUserDevicesResponse
```

---

## 18. Data Model & Persistence

### 18.1 Dual-pool routing

`postgres.DB` is a Primary/Replica manager that also acts as the query router. Repositories receive
it through the narrow `executor` interface and are unaware of which pool they are hitting.

| Operation | Pool |
|---|---|
| `Exec`, `SendBatch`, `CopyFrom` | **Primary** |
| `Query`, `QueryRow` | **Replica** |
| `Begin`, `BeginTx`, `WithTx`, `WithTxOptions` | **Primary** |
| Everything inside `UnitOfWork.Do` | **Primary transaction** (reads included) |

**Which reads actually reach the Replica?** Only the two repositories that the composition root
constructs directly with `*DB` and calls outside a unit of work:

| Path | Repository call | Pool |
|---|---|---|
| `GET /keys/count` and the low-OPK monitor | `OneTimePreKeyRepository.CountUnused` | Replica |
| gRPC `CacheUserDevices` | `UserDeviceRepository.ListFullByUserID` | Replica |
| gRPC `CountUserDevices` | `UserDeviceRepository.CountByUserID` | Replica |
| `POST /keys/prekeys` | `OneTimePreKeyRepository.BulkInsert` (`CopyFrom`) | Primary, no transaction |
| Everything else — including the device reads inside `POST /keys`, `LogoutWebDevice`, and `DeleteUser` | via `UnitOfWork` | Primary transaction |

Those three Replica reads are the only places where replication lag is observable — a freshly
registered device may briefly report a stale OPK count, be missing from a cache warm, or not yet be
counted.

> **Latent trap.** `OneTimePreKeyRepository.ConsumeOne` executes an `UPDATE … RETURNING` through
> `QueryRow`, which the router sends to the **Replica**. It works today only because its sole caller
> goes through `UnitOfWork`, where the executor is a Primary transaction instead of `*DB`. The
> composition root also builds a `*DB`-backed instance of this repository (for `CountUnused` and
> `BulkInsert`), and calling `ConsumeOne` on *that* instance would be routed to a read-only Replica
> connection and fail. Recorded as [gap G-27](#25-known-gaps--engineering-backlog).

**Timeouts.** `postgres.default_query_timeout` (5s) applies to statements and
`postgres.default_transaction_timeout` (15s) to transactions, but only when the caller's context does
not already carry a stricter deadline. `Query`, `QueryRow`, and `SendBatch` return cancel-aware
wrappers so the timeout context lives until rows are closed or the row is scanned — this prevents
both early cancellation mid-iteration and context leaks.

**Rollback safety.** `WithTxOptions` rolls back using `context.Background()`, so a rollback still
runs after the request context has expired, and it re-panics after rolling back so `Recovery` can
still turn the panic into a `500`.

**Pool hardening.** Both pools are built by `buildPool`, which applies three production-oriented
safeguards worth knowing about:

| Safeguard | Detail |
|---|---|
| **Read-only enforcement on the Replica** | The Replica connection sets `default_transaction_read_only = on` as a runtime parameter. If a write is ever accidentally routed to the read pool — a mis-wired repository, or a failover anomaly — PostgreSQL itself rejects it rather than silently accepting a write on a replica. This is defence in depth behind the routing logic |
| **Connection-lifetime jitter** | `MaxConnLifetimeJitter` is set to 10% of `MaxConnLifetime`, so long-lived connections do not all expire simultaneously and cause a synchronized reconnect storm |
| **Fail-fast ping** | Each pool is created *and pinged* within the `connect_timeout` budget; a failed ping closes the pool and aborts startup, so the process never begins serving with a dead database |

**Query tracing.** Each pool gets a `multiTracer` that fans out to `pgkit.NewTracer()` (OpenTelemetry
spans) and an optional `observabilityTracer`. The latter logs **every** query at `debug` level when
`postgres.enable_query_logging: true`, and otherwise logs a `warn` for any query slower than
`postgres.log_slow_query_duration`. Both include the SQL text and the pool role, so slow-query
warnings identify whether the Primary or the Replica was involved.

> **Operational caution:** `postgres.enable_query_logging: true` logs raw SQL for every statement and
> serialises log writes behind a mutex. Use it for debugging only, never as a steady state in
> production.

### 18.2 Tables

Migrations `000002` … `000009` live in `src/migrations/`. **There is no `000001`** — the sequence
starts at `000002`, an intentional historical gap.

#### `signal_identity` — migration 000002

| Column | Type | Constraints |
|---|---|---|
| `user_id` | `TEXT NOT NULL` | part of PK |
| `device_id` | `TEXT NOT NULL` | part of PK |
| `registration_id` | `INTEGER NOT NULL` | `CHECK (>= 0 AND < 16384)` |
| `identity_public_key` | `BYTEA NOT NULL` | no length constraint |
| `created_at` | `TIMESTAMPTZ NOT NULL` | `DEFAULT NOW()` |
| `updated_at` | `TIMESTAMPTZ NOT NULL` | maintained by trigger `trigger_signal_identity_updated_at` |

Primary key `(user_id, device_id)`; secondary indexes `idx_signal_identity_user(user_id)` and
`idx_signal_identity_device(device_id)`. This migration also defines the shared
`update_updated_at_column()` trigger function reused by `user_device`.

#### `signal_signed_prekey` — migrations 000003, 000005

| Column | Type | Constraints |
|---|---|---|
| `user_id`, `device_id`, `key_id` | `TEXT`, `TEXT`, `INTEGER` | PK `(user_id, device_id, key_id)` |
| `public_key`, `signature` | `BYTEA NOT NULL` | no length constraint |
| `is_active` | `BOOLEAN NOT NULL DEFAULT TRUE` | |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` | |
| `expires_at` | `TIMESTAMPTZ NULL` | **never populated by any code path** |
| `deactivated_at` | `TIMESTAMPTZ NULL` | added in 000005; set by `DeactivateAll` (rotation only) |

- Foreign key `(user_id, device_id)` → `signal_identity` **`ON DELETE CASCADE`**
- `idx_spk_active_unique` — **partial unique** on `(user_id, device_id) WHERE is_active = TRUE`; this
  is the enforcement point for BR-2, and also what rejects a repeat `POST /keys` (BR-10)
- `idx_spk_lookup(user_id, device_id, is_active)`, `idx_spk_created_at(created_at)`

Rows are never deleted on rotation — they are deactivated and retained, so the table grows
monotonically per device. There is no archival or pruning job.

#### `signal_one_time_prekey` — migration 000004

| Column | Type | Constraints |
|---|---|---|
| `user_id`, `device_id`, `key_id` | `TEXT`, `TEXT`, `INTEGER` | PK `(user_id, device_id, key_id)` |
| `public_key` | `BYTEA NOT NULL` | |
| `is_used` | `BOOLEAN NOT NULL DEFAULT FALSE` | |
| `used_at` | `TIMESTAMPTZ NULL` | set on consume |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` | |

- Foreign key → `signal_identity` **`ON DELETE CASCADE`**
- `idx_opk_lookup(user_id, device_id)`
- `idx_opk_unused(user_id, device_id) WHERE is_used = FALSE` — the partial index that keeps
  `CountUnused` and `ConsumeOne` cheap

Consumed keys are retained with `is_used = TRUE` rather than deleted, giving an audit trail at the
cost of unbounded growth.

#### `user_device` — migrations 000006, 000007, 000008, 000009

| Column | Type |
|---|---|
| `user_id`, `device_id` | `TEXT NOT NULL`, PK `(user_id, device_id)` |
| `platform`, `os`, `os_version`, `screen_resolution`, `app_version` | `TEXT NOT NULL` |
| `display_name` | `TEXT NULL`, `CHECK (display_name IS NULL OR char_length(display_name) <= 40)` (`chk_user_device_display_name_length`) — added in 000009 |
| `location` | `JSONB NULL`, `CHECK (location IS NULL OR jsonb_typeof(location) = 'object')` (`chk_user_device_location_object`) — added in 000008 |
| `created_at`, `updated_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()`, trigger-maintained |

Indexes `idx_user_device_user`, `idx_user_device_device`. Migration `000007` drops and recreates the
foreign key to add **`ON DELETE CASCADE`**, aligning it with the two pre-key tables so identity
deletion can never leave orphaned metadata.

`location` is written by the repository as `{"country": "…", "city": "…", "ipAddress": "…"}`,
omitting empty keys, or SQL `NULL` when no location was resolved. The upsert sets
`location = COALESCE(EXCLUDED.location, user_device.location)` and
`display_name = COALESCE(EXCLUDED.display_name, user_device.display_name)`, so a write without those
values keeps the stored ones rather than clearing them. `UpdateDisplayName` is the dedicated path
that sets or clears `display_name` (empty string → SQL `NULL`). `ListFullByUserID` reads both
columns (cache rebuilds); `GetByUserAndDevice` (logout) selects `display_name` but not `location`.

### 18.3 Entity-relationship diagram

```mermaid
erDiagram
    signal_identity ||--o{ signal_signed_prekey : "has, max 1 active"
    signal_identity ||--o{ signal_one_time_prekey : "has, consumable"
    signal_identity ||--|| user_device : "described by"

    signal_identity {
        TEXT user_id PK
        TEXT device_id PK
        INTEGER registration_id "CHECK 0..16383"
        BYTEA identity_public_key
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }
    signal_signed_prekey {
        TEXT user_id PK "FK CASCADE"
        TEXT device_id PK "FK CASCADE"
        INTEGER key_id PK
        BYTEA public_key
        BYTEA signature
        BOOLEAN is_active "partial unique when TRUE"
        TIMESTAMPTZ expires_at "always NULL"
        TIMESTAMPTZ deactivated_at
    }
    signal_one_time_prekey {
        TEXT user_id PK "FK CASCADE"
        TEXT device_id PK "FK CASCADE"
        INTEGER key_id PK
        BYTEA public_key
        BOOLEAN is_used "partial index when FALSE"
        TIMESTAMPTZ used_at
    }
    user_device {
        TEXT user_id PK "FK CASCADE"
        TEXT device_id PK "FK CASCADE"
        TEXT platform
        TEXT os
        TEXT os_version
        TEXT screen_resolution
        TEXT app_version
        TEXT display_name "nullable, <=40 chars"
        JSONB location "nullable, object only"
    }
```

### 18.4 Notable SQL techniques

All statements are centralised as constants in `persistence/postgres/sql.go` — there is no query
builder and no ORM.

| Technique | Where | Why |
|---|---|---|
| `INSERT … ON CONFLICT DO UPDATE` | identity and device upserts | Keeps those two rows convergent (the SPK insert that follows is not); the device upsert preserves `location` and `display_name` with `COALESCE` |
| `UPDATE … WHERE` + row-count check | `UpdateDisplayName` | Zero rows become `ErrUserDeviceNotFound` (`404`) without a prior `SELECT` |
| `FOR UPDATE SKIP LOCKED` inside a CTE, then `UPDATE … RETURNING` | `ConsumeOne` | Atomic single-key hand-out with no contention between concurrent senders |
| `pgx.CopyFrom` | `BulkInsert` | Streams up to 150 rows in one round trip instead of 150 inserts |
| `DELETE … WHERE user_id = $1 [AND device_id = $2]` | logout (one device) and `DeleteUser` (all devices) | Only the parent rows are deleted; `ON DELETE CASCADE` removes the pre-keys |
| Partial unique index | active signed pre-key | Pushes BR-2 into the database, where it cannot be raced |
| Partial index on `is_used = FALSE` | OPK count/consume | Keeps the hot path fast as consumed keys accumulate |
| `ORDER BY created_at ASC, device_id ASC` | `ListFullByUserID` | Deterministic ordering for cache writes |

**Constraint-violation translation** happens in `SignedPreKeyRepository.Insert`: a `pgconn.PgError`
with code `23505` (`unique_violation`) **and** constraint name `idx_spk_active_unique` becomes
`domain.ErrActiveSignedPreKeyConflict` → `409`. Any other unique violation — notably reusing an
existing `key_id`, which trips the primary key — falls through to a wrapped error and a `500`.

### 18.5 Pool observability

`pgkit.RecordStats` is attached to both pools, exporting connection metrics via OpenTelemetry. When
`postgres.enable_pool_stats: true`, a goroutine additionally logs total/idle/acquired counts for both
pools every 30 seconds, and a final snapshot is logged during shutdown.

---

## 19. Cache Design

Redis holds exactly one structure: the device inventory per user, so other services can read a
user's devices without touching Postgres.

```
Key:    user:{userId}:devices          (Redis hash)
Field:  {deviceId}
Value:  {"platform":"IOS","os":"IOS","osVersion":"17.0",
         "screenResolution":"1170x2532","appVersion":"1.4.2",
         "displayName":"My Phone",
         "location":{"country":"Iran","city":"Tehran","ipAddress":"203.0.113.42"}}
TTL:    redis.user_devices_ttl (960h = 40 days in the shipped YAML), reset on every full rewrite
```

`displayName` is omitted when empty. `location` is omitted entirely when the device has none, and
`country` / `city` / `ipAddress` are each omitted when empty. The value comes from `user_device`
via `ListFullByUserID`, so registration, display-name updates, and the gRPC cache warm all carry
the same shape.

| Operation | Called by | Redis commands | Atomicity |
|---|---|---|---|
| `ReplaceUserDevices` | `StoreKeys`, `UpdateDisplayName`, gRPC `CacheUserDevices` | `DEL` + `HSET` (every device of the user) + `EXPIRE` in **`TxPipelined`** (`MULTI`/`EXEC`) | Atomic |
| `DeleteDevice` | gRPC `LogoutWebDevice` | `HDEL` of one device field | Single command |
| `DeleteAllDevices` | gRPC `DeleteUser` | `DEL` of the whole key | Single command |

**Design notes and edge cases:**

- The TTL comes from `redis.user_devices_ttl` in `config/config.{APP_ENV}.yaml` and is injected into
  `NewUserDeviceCache`. `config.Validate` requires a positive duration.
- Registration rewrites the **whole** hash from the device list read inside its transaction, so it
  also repairs any drift for the user's other devices.
- `ReplaceUserDevices` deliberately **returns an error when the device list is empty**, so it can
  never blank out a user's cache by accident. The gRPC handler therefore short-circuits on an empty
  list and returns `cached=false` instead of calling it. (Registration always has at least the device
  it just inserted.)
- `DeleteDevice` does not touch the TTL. When the last field is removed, Redis drops the key
  automatically.
- This is a **write-through cache with no read path in this service.** Nothing here ever reads the
  hash back; it exists purely for other services to consume. That means a stale entry cannot be
  detected locally — only overwritten by the next registration or an explicit gRPC warm.
- The cache is not part of `/health`, so Redis degradation is invisible to orchestrators even though
  Redis is a hard startup dependency.

---

## 20. Configuration Reference

Configuration has two sources, loaded once at startup by `internal/config.Load` through
[`confkit`](#7-technology-stack):

| Source | Holds | Where |
|---|---|---|
| **YAML** | Every non-secret setting: ports, timeouts, pool sizes, feature flags, the Redis TTL, the OPK threshold | `config/config.{APP_ENV}.yaml` — `develop`, `qa`, `local`. Searched in `./config/` then `../config/`, so it works both from the image (`WORKDIR /app`) and from `src/` |
| **Vault (KV v2)** | Every secret and host: Postgres, Redis, Kafka, OTLP endpoint, service version, gRPC API key | `shared/{postgres,redis,kafka,otel}` and `self/config`, read through the `vault:"path:KEY"` tags in `internal/config/secrets.go` |

There are no code defaults and no environment-variable overrides for YAML keys: a missing or
invalid value fails `Config.Validate`, which reports **every** problem at once and aborts startup.
Validation also requires `identity.service_name` to equal `CONFKIT_SERVICE` and
`identity.environment` to equal `APP_ENV`, so a process can never read another service's or
environment's Vault paths.

### 20.1 Bootstrap environment

Only these variables are read from the process environment (by `confkit.OptionsFromEnv`):

| Variable | Required | Notes |
|---|---|---|
| `APP_ENV` | yes | `develop` \| `qa` \| `local`; selects the YAML file and the Vault environment |
| `CONFKIT_SERVICE` | yes | `signal-keys-service` |
| `VAULT_ADDR` | yes, except `local` | |
| `VAULT_ROLE_ID` | yes, except `local` | AppRole role id |
| `VAULT_SECRET_ID_FILE` | no | Default `/run/secrets/vault_secret_id` — mounted as a Docker secret by the compose file |
| `CONFKIT_KV_MOUNT` | no | Default `kv` |
| `CONFKIT_PREFIX` | no | Optional path segment under the mount |
| `CONFKIT_TIMEOUT` | no | Default `60s` |

After `Load`, `cmd/server` calls `RevokeSelf` to revoke the Vault token and closes the loader, so the
running process holds no Vault credentials.

**Local mode.** With `APP_ENV=local`, `confkit` skips Vault entirely and reads each secret from a
process environment variable named after its Vault key (`POSTGRES_PRIMARY_HOST`, `REDIS_PASSWORD`,
`GRPC_API_KEY`, …). The local helper `src/run.local.sh` sources `src/.env` (or `../.env`) with
`set -a`, exports `APP_ENV=local` and `CONFKIT_SERVICE=signal-keys-service`, and runs
`go run ./cmd/server`. Both files are gitignored, and `config.local.yaml` is removed from the
container image.

`go run ./cmd/configcheck` loads the configuration the same way and prints it without secrets —
useful for verifying a YAML/Vault combination before deploying.

### 20.2 Secrets (Vault)

| Vault path | Keys |
|---|---|
| `shared/postgres` | `POSTGRES_PRIMARY_HOST`, `POSTGRES_PRIMARY_PORT`, `POSTGRES_PRIMARY_USER`, `POSTGRES_PRIMARY_PASSWORD`, `POSTGRES_REPLICA_HOST`, `POSTGRES_REPLICA_PORT`, `POSTGRES_REPLICA_USER`, `POSTGRES_REPLICA_PASSWORD` |
| `shared/redis` | `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_DB` |
| `shared/kafka` | `KAFKA_BROKERS` (comma-separated), `KAFKA_USERNAME`, `KAFKA_PASSWORD` |
| `shared/otel` | `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_VERSION` (the single process version) |
| `self/config` | `GRPC_API_KEY` |

All of them are required by `Validate` — including the Kafka credentials even when
`kafka.enabled: false`, and `GRPC_API_KEY` even though the interceptor has an "empty key" branch.

### 20.3 YAML keys

Values below are from the shipped files; `develop`, `qa`, and `local` differ only in
`server.internal_port`, `identity.environment`, `otel.deployment_environment`, `server.run_mode`
(`debug` for local), and `geoip.db_path` (a developer-machine path for local).

| Key | Value | Notes |
|---|---|---|
| `server.internal_port` | `8091` (develop) / `80` (qa) / `7091` (local) | HTTP listens on `:{internal_port}` (all interfaces). The compose healthcheck and the image's `EXPOSE` both assume `80` — see [G-20](#25-known-gaps--engineering-backlog) |
| `server.run_mode` | `release` / `debug` (local) | Gin mode |
| `server.shutdown_timeout` | `30s` | Total budget for graceful shutdown |
| `grpc.enabled` / `grpc.port` | `true` / `8090` | Port validated only when enabled |
| `identity.service_name` / `identity.environment` | `signal-keys-service` / `{APP_ENV}` | Must match `CONFKIT_SERVICE` / `APP_ENV` |
| `otel.service_name` | `signal-keys-service` | Defaults to `identity.service_name` when blank |
| `otel.namespace` | `messaging` | |
| `otel.deployment_environment` | `{APP_ENV}` | |
| `otel.otlp_insecure` | `true` | |
| `otel.traces_sampler_arg` | `1.0` | Must be within `[0, 1]` |
| `redis.dial_timeout` / `read_timeout` / `write_timeout` | `5s` / `3s` / `3s` | |
| `redis.pool_size` / `max_retries` | `50` / `3` | |
| `redis.user_devices_ttl` | `960h` (40 days) | TTL of `user:{userId}:devices`; must be positive |
| `kafka.enabled` | `true` | When `false`, no producer and no topic management; events are skipped |
| `kafka.auto_create_topics` | `true` | Run `EnsureTopic` for `OutboundTopics()` at boot |
| `kafka.topic_partitions` / `replication_factor` | `3` / `1` | Used by `EnsureTopic` |
| `kafka.producer_retry_max` | `3` | Producer retries |
| `kafka.opk_low_threshold` | `10` | Publish `key_bundle.opk.low` when unused OPKs fall below this |
| `postgres.{primary,replica}.database` | `messenger_signal_keys` | |
| `postgres.{primary,replica}.sslmode` | `disable` | |
| `postgres.primary.max_conns` / `min_conns` | `20` / `2` | |
| `postgres.replica.max_conns` / `min_conns` | `40` / `4` | Higher — read traffic is expected to dominate |
| `postgres.{primary,replica}.max_conn_lifetime` | `30m` | |
| `postgres.{primary,replica}.max_conn_idle_time` | `5m` | |
| `postgres.{primary,replica}.health_check_period` | `30s` | |
| `postgres.{primary,replica}.connect_timeout` | `5s` | |
| `postgres.application_name` | `signal-keys-service` | Shows up in `pg_stat_activity` |
| `postgres.default_query_timeout` / `default_transaction_timeout` | `5s` / `15s` | |
| `postgres.log_slow_query_duration` | `500ms` | |
| `postgres.enable_query_logging` | `false` | |
| `postgres.enable_pool_stats` | `false` | Enables the 30-second pool-stats log loop |
| `geoip.enabled` | `true` (all three files) | Opens the DB-IP City Lite database at startup; `POST /keys` uses it to resolve `X-Client-IP`. When `false`, no reader exists and locations stay empty |
| `geoip.db_path` | `/usr/share/geoip/dbip-city-lite.mmdb` (develop, qa) / an absolute path on a developer machine (local) | Required when `geoip.enabled`; the file itself is not checked by `Validate` |

Validation also rejects `max_conns < 1` and `min_conns` outside `[0, max_conns]` for either pool.
There is no enable flag for Postgres or Redis — both are mandatory.

**GeoIP.** When `geoip.enabled: true`, `composition.Build` opens one
[`github.com/matfagroup/geoip`](#266-geoip-database) reader (memory-mapped, default
language `en`) after Redis and Postgres. The options are built from YAML only — there are no
`GEOIP_*` environment variables. Startup is **fail-fast**: a missing, unreadable or non-City
database aborts `Build` with an error such as

```
build composition: open geoip database: geoip: cannot open geoip database: /usr/share/geoip/dbip-city-lite.mmdb: open /usr/share/geoip/dbip-city-lite.mmdb: no such file or directory
```

`SIGHUP` reloads the file in place (`Root.ReloadGeoIP`); a failed reload is logged and the previous
database keeps serving, and `SIGHUP` never triggers shutdown. The compose file mounts the host
**directory** `/usr/share/geoip` read-only rather than the single file: the update script replaces
the file with an atomic `mv`, which creates a new inode that a file bind mount would not see. The
reader is closed as part of `Root.Shutdown`. The only consumer is `StoreKeysHandler`, which receives
the reader through `WithGeoIP` and calls `Lookup` on it for `POST /keys`; no other handler,
middleware or gRPC method uses it — see [§26.6](#266-geoip-database). (The doc comment on
`Root.GeoIP()` in `root.go` still says no request path uses the reader; it is out of date —
`buildHandlers` passes `r.geo` to `StoreKeysHandler` directly, and `GeoIP()` is called only by the
`SIGHUP` handler to log the reloaded database's build time.)

`cmd/server` **unsets** `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_EXPORTER_OTLP_INSECURE`, and
`OTEL_EXPORTER_OTLP_HEADERS` from the process environment right after `Load` (not before, because in
local mode `confkit` reads the endpoint from the environment). Without this, the OTLP SDK would
autoconfigure itself from those variables and conflict with the explicit `host:port` value passed to
`otelkit`. The endpoint accepts `host:port` or `http(s)://host:port`; the scheme is stripped.

---

## 21. Bootstrap & Shutdown Lifecycle

### 21.1 Startup

```mermaid
sequenceDiagram
    autonumber
    participant M as cmd/server
    participant CK as confkit
    participant CFG as config.Load
    participant OT as otelkit
    participant B as composition.Build
    participant H as http.Server
    participant G as grpc.Server

    M->>CK: OptionsFromEnv + New (AppRole login, skipped for APP_ENV=local)
    M->>CFG: Load(loader) — read config.{APP_ENV}.yaml, fill Secrets, Validate (fails fast)
    M->>CK: RevokeSelf + Close (60s boot budget for the whole block)
    M->>M: unset OTEL_EXPORTER_OTLP_* from env
    M->>OT: New(provider)
    M->>B: Build(cfg)
    B->>B: 1 · Redis (mandatory — error aborts startup)
    B->>B: 2 · Postgres dual pools + ping (mandatory)
    B->>B: 2b · GeoIP reader (if geoip.enabled — open error aborts startup)
    B->>B: 3 · Kafka (if kafka.enabled): EnsureTopic(outbound) if auto_create_topics, then producer (warn-only)
    B->>B: 4 · repositories, cache adapter (TTL from YAML), publishers
    B->>B: 5 · command + query handlers
    B->>B: 6 · Gin engine + http.Server on :{server.internal_port}
    B->>B: 7 · gRPC UserDeviceService + listener on :{grpc.port} (if grpc.enabled)
    B-->>M: Root
    M->>H: ListenAndServe (goroutine)
    M->>G: Serve (goroutine, if enabled)
    M->>M: SIGHUP goroutine → Root.ReloadGeoIP (never shuts down)
    M->>M: block on SIGINT / SIGTERM / server error
```

Two behaviours worth internalising:

- **Configuration errors are fatal and complete.** `Validate` lists every missing or invalid YAML key
  and secret in one error, and the Vault token is revoked even when loading fails.
- **Kafka failures never abort startup.** If the producer cannot be created, `opkMonitor` and
  `devicesChanged` stay `nil`. Call sites nil-check them, so events are silently skipped while HTTP
  and gRPC continue to serve.

### 21.2 Shutdown

Every resource that needs cleanup registers a closer at construction time. `Root.Shutdown` reverses
the slice and runs the closers **sequentially in LIFO order**, stopping early with a warning if the
context expires.

```
SIGTERM
  │
  ├─ 1 · http.Server.Shutdown(ctx)      stop accepting new HTTP traffic first
  │
  ├─ 2 · Root.Shutdown(ctx)  — LIFO:
  │        gRPC GracefulStop (→ Stop on timeout)
  │        Kafka producer Close
  │        GeoIP reader Close (if enabled)
  │        Postgres: log final pool stats, close both pools
  │        Redis Close
  │
  └─ 3 · otelkit provider.Shutdown()    flush telemetry LAST, with context.Background()
```

Telemetry is flushed last, and always with a fresh `context.Background()`, so shutdown diagnostics
are still exported even when the shutdown deadline has already expired. `cmd/server` also installs a
top-level `recover()` that logs the panic with a stack trace, flushes telemetry, and exits `1`.

---

## 22. Observability, Errors & Logging

| Concern | Mechanism |
|---|---|
| Domain errors | 30 sentinel values in `domain/errors.go`; `IsValidation` selects the 26 that map to `400` (HTTP) / `InvalidArgument` (gRPC) |
| HTTP status mapping | `presentation/http/errmap.Status` — the single mapping point |
| gRPC status mapping | `presentation/grpc/server` — validation → `InvalidArgument`, `ErrUserDeviceNotFound` → `NotFound`, everything else → `Internal` |
| Panic recovery | `Recovery` middleware per request; `WithTxOptions` rolls back then re-panics; process-level `recover` in `main`; every detached goroutine recovers independently |
| Logging | `log/slog` with `otelkit/logkit` attributes — `Component`, `UserID`, `RequestID` |
| Log components | `http`, `grpc`, `message_queue`, `business`, `system` — use these as your primary log filter |
| Correlation | HTTP `X-Request-Id` (generated if absent, always echoed); gRPC `x-request-id` metadata (generated if absent). Carried in `context` via `application/port` |
| Tracing | `httpkit.Handler` (HTTP), `grpckit.ServerOption` (gRPC), `kafkakit.Produce`, `pgkit` (pgx), `redisotel` |
| Route cardinality | `OtelRoute` sets `http.route` and the span name to the **route template**, never the concrete path, so `/keys/u-1/d-2` does not explode metric cardinality |
| Metrics | OTEL runtime metrics, HTTP server metrics, and pgx pool metrics from both pools |
| Request logging | `Logging` middleware logs after the handler at `error` for `5xx`, `warn` for `4xx`, `info` otherwise; unmatched routes are logged as `unmatched` |

There is **no** file logger and no `LOGGER_LEVEL`-style configuration — everything goes through
`slog` and the OTLP exporter. The service writes no log files.

---

## 23. Security Model

### 23.1 Trust boundaries

| Surface | Model |
|---|---|
| HTTP | **Zero in-service authentication.** Identity is taken on trust from `X-User-ID`, `X-User-Role`, `X-Device-ID`, and `X-Platform-Id`. No JWT is parsed or verified |
| gRPC | Shared static API key in `x-api-key` metadata; compared with a plain string equality check. This surface can delete devices and whole users, so the key is effectively an admin credential |
| Kafka | Producer only; broker-level SASL `PLAIN` with credentials from Vault |
| Transport | **No TLS terminated in-process.** Expected at the ingress/proxy/service mesh |
| Secrets | Read once from Vault via `confkit` (AppRole, `secret_id` from a Docker secret file); the Vault token is revoked right after loading. Rotating a secret requires a restart. With `APP_ENV=local`, secrets come from environment variables |

**The critical operational requirement:** the gateway **must strip client-supplied `X-User-ID`,
`X-User-Role`, `X-Device-ID`, and `X-Platform-Id` headers** and re-inject authenticated values. If a client can set
those headers, it can impersonate any user of this service. Nothing inside the service can detect
that. `X-Client-IP` is trusted in the same way: the service never compares it with the TCP peer
address, so whatever value reaches it determines the stored device `location`.

### 23.2 What the service does enforce

- Only **public** key material is accepted or stored; there is no field in any DTO that could carry a
  private key.
- `GET /keys/:userId/:deviceId` refuses to serve the caller's own user ID (`403`), a guard against
  using the peer-lookup endpoint for self-inspection.
- `PUT /devices/display-name` accepts only `X-User-Role: user.mobile` (`403` otherwise); the target
  device is taken from the body under the caller's `X-User-ID`.
- Strict JSON decoding (`DisallowUnknownFields` plus a trailing-data check) shrinks the parser attack
  surface and prevents silently ignored fields.
- Request bodies are capped at 64 KiB, so an oversized or unbounded JSON array cannot force a large
  allocation before the per-field limits reject it.
- Key material must be exactly the Signal-serialized size on every write path, so unusable key
  material cannot be persisted and handed to peers.
- Identifiers are bounded and rejected if they contain control characters, which keeps forged
  newlines out of the structured logs and out of Redis key names.
- Error responses carry **no body**, so internal error text, SQL, and constraint names never reach a
  client.
- The panic recovery chain ensures a malformed request cannot take down the process or leak a stack
  trace to the caller.

### 23.3 Security gaps you must know about

| Gap | Impact |
|---|---|
| **`GET /keys/bundle/:userId` has no authorization check at all** | Any caller who passes the header middleware can consume one-time pre-keys for **any** `(user, device)`, including its own. Repeated calls are an OPK-exhaustion / denial-of-quality vector: once the pool is drained, peers fall back to no-OPK X3DH. The endpoint also enables device enumeration via the `404`/`200` distinction |
| **The signed pre-key signature is never verified** | The service stores `signature` as opaque bytes and never checks it against the identity key. A compromised or buggy client can publish a bundle whose signature does not validate; the failure surfaces only on a peer's device |
| **The gRPC API key guards destructive operations** | Anyone holding `GRPC_API_KEY` can call `DeleteUser` for any user. `config.Validate` requires the key, but the interceptor still contains a branch that disables auth when it is empty |
| **API key comparison is not constant-time** | `apiKeys[0] != expectedAPIKey` is timing-observable. Low practical risk over a network, but trivially fixable |
| **No rate limiting anywhere** | Neither registration, bundle consumption, nor replenishment is throttled in-service |
| **`registrationId` is not authenticated** | A client can claim any registration ID; it is metadata, not a credential |

---

## 24. Reliability & Failure Modes

Consolidated so that an on-call engineer can find the expected behaviour quickly.

### 24.1 Dependency failures

| Scenario | Behaviour |
|---|---|
| Vault unreachable or a secret missing at startup | `config.Load` fails and the process exits (not applicable with `APP_ENV=local`). Vault is not contacted again after startup |
| Redis unreachable **at startup** | `composition.Build` fails, process exits non-zero. No enable flag |
| Redis unreachable **at runtime** | Registration returns `500` *after committing to Postgres*; `LogoutWebDevice` / `DeleteUser` return `Internal` *after committing*; gRPC cache warm returns `Internal`. `/health` still reports `200` |
| Postgres unreachable at startup | Pool construction pings and fails → process exits |
| Postgres unreachable at runtime | Requests fail with `500` / `Internal`; `/health` returns `503` (both pools are pinged) |
| Replica lagging | `GET /keys/count`, gRPC cache warm, and gRPC `CountUserDevices` may return stale data; all other paths read the Primary and are unaffected |
| Kafka unreachable at startup | Warning; producer absent; event publishing silently skipped; HTTP and gRPC fully functional |
| Kafka unreachable at runtime | Publish error logged inside the detached goroutine and dropped. No retry, no outbox, no metric |
| OTLP collector unreachable | Telemetry buffered then dropped; no functional impact |
| GeoIP file missing at startup (with `geoip.enabled: true`) | `composition.Build` fails, process exits non-zero |
| GeoIP lookup fails at runtime | Registration succeeds with an empty `location`; nothing is logged |
| GeoIP reload (`SIGHUP`) fails | Error logged; the previous database keeps serving |

### 24.2 Partial-failure and consistency semantics

| Scenario | Consequence |
|---|---|
| Registration commits, then the Redis write fails | Client receives `500` and will likely retry — but the keys **are** already stored, so the retry fails with `409` or `500`. The DB and cache diverge until another registration for the same user or a gRPC cache warm |
| `LogoutWebDevice` commits, then `HDEL` fails | Caller gets `Internal`; key material is gone from Postgres but the device lingers in the Redis hash until the next full rewrite or the `redis.user_devices_ttl` expiry. No `user.devices.changed` is published. A retry returns `NotFound` |
| `DeleteUser` commits, then `DEL` fails | Caller gets `Internal` and loses the list of deleted device ids; the hash lingers until TTL expiry or a cache warm (which, with no devices left, does not clear it). A retry returns an empty `device_ids` |
| Async event publish fails | Event is lost. Downstream consumers never learn about the change; there is no reconciliation path |
| Process crashes between commit and publish | Same as above — event loss, because there is no transactional outbox |
| A registered device calls `POST /keys` again | `409` (new SPK id) or `500` (same SPK id or overlapping OPK ids); nothing changes. The device must be removed via gRPC first |
| OPK pool exhausted | Bundle still returns `200` with an empty `oneTimePreKeys` array; `key_bundle.opk.low` is published; clients must implement no-OPK X3DH |
| Two senders race for the last OPK | `FOR UPDATE SKIP LOCKED` ensures one gets it and the other gets an empty array — never the same key twice |
| Duplicate signed-pre-key `key_id` | Primary-key violation → `500` (only the *active-uniqueness* violation maps to `409`) |
| `POST /keys/prekeys` for an unregistered device | Foreign-key violation → `500` (not `404`) |
| Detached goroutine exceeds 10s | Its context expires, the work is abandoned, and the timeout is logged |
| Unbounded goroutine growth under load | Each bundle fetch and each device change spawns a goroutine with no concurrency limit |

### 24.3 Idempotency summary

| Operation | Idempotent? | Notes |
|---|---|---|
| `POST /keys` | **No** | Create-only. A repeat on a registered device fails with `409` / `500` and changes nothing |
| `POST /keys/prekeys` | **No** | Re-posting the same key IDs is a primary-key violation → `500` |
| `PUT /keys/signed-prekey` | Effectively | Deactivate-then-insert; reusing an existing `key_id` fails |
| `GET /keys/bundle/…` | **No** | Consumes an OPK on every call |
| `GET /keys/…`, `GET /keys/count` | Yes | Pure reads |
| gRPC `LogoutWebDevice` | Outcome yes, response no | A repeat finds no row and returns `NotFound`; state is unchanged |
| gRPC `DeleteUser` | Outcome yes, response no | A repeat returns an empty `device_ids` |
| gRPC `CacheUserDevices`, `CountUserDevices` | Yes | Atomic full replace of the hash / pure read |

---
---

# Part V — Engineering

## 25. Known Gaps & Engineering Backlog

Every item below was verified against the current source. Referenced from earlier sections by ID.
IDs are stable; the gaps closed by the confkit/Vault migration and the removal of the Kafka consumer
(G-13 at-most-once consumption, G-18 enable-flag parity, G-21 `.env.sample` drift, G-22 hard-coded
Redis TTL, G-23 vestigial log mount) have been dropped from the tables.

### Correctness and security

| ID | Gap | Suggested fix |
|---|---|---|
| **G-2** | `GET /keys/bundle/:userId` performs no authorization check — any caller can drain any device's OPK pool | Add an authorization rule (and consider rate limiting per caller/target) |
| **G-3** | Signed-pre-key signatures are stored without cryptographic verification | Verify the signature against the identity key at registration and rotation, and reject on failure |
| **G-4** | `POST /keys/prekeys` neither checks that the identity exists nor handles duplicate key IDs — both become `500` | Verify identity first (→ `404`) and translate primary-key violations to `409` |
| **G-5** | Only `idx_spk_active_unique` violations map to `409`; a duplicate `key_id` becomes `500` | Extend the constraint-violation translation in `SignedPreKeyRepository.Insert` |
| **G-6** | Signal identifiers (`X-User-ID`, `X-Device-ID`, path params) are accepted as opaque strings — bounded in length and free of control characters, but never checked against a canonical format such as UUID | Adopt an explicit identifier format and validate it in `NewUserID` / `NewDeviceID` once the platform-wide convention is settled |
| **G-7** | gRPC API-key comparison is not constant-time, and the interceptor still disables auth for an empty key (unreachable today because `config.Validate` requires `GRPC_API_KEY`) | Use `crypto/subtle.ConstantTimeCompare`; drop the empty-key branch |
| **G-28** | `POST /keys` can no longer re-register a device: with no SPK deactivation and no OPK deletion, any repeat fails with `409` (`idx_spk_active_unique`) or `500` (primary key). A client that reinstalls or resets keys is stuck until the device is removed over gRPC | Decide the intended contract: either restore deactivate-SPK / delete-OPK inside the transaction, or add a supported removal path for every platform and map the conflict to a clear `409` |
| **G-29** | Only Web devices can be removed individually (`LogoutWebDevice`); a native device can only be removed with `DeleteUser`, which removes every device of the user | Add a per-device removal RPC for all platforms, or document the policy as intentional |
| **G-27** | `ConsumeOne` issues an `UPDATE … RETURNING` via `QueryRow`, which routes to the read-only Replica. Safe only because every caller goes through `UnitOfWork`; the `*DB`-backed instance built in the composition root would fail if anyone called it | Add an explicit write-routing method (e.g. `QueryRowOnPrimary`), or split the repository so the non-transactional instance cannot expose `ConsumeOne` |

### Contracts and data

| ID | Gap | Suggested fix |
|---|---|---|
| **G-8** | The two published events disagree on the `action` convention (`user-devices-changed` vs the topic string `key_bundle.opk.low`); both now have constants in `application/event/actions.go` | Pick one convention |
| **G-30** | `DeleteUser` publishes no `user.devices.changed`, unlike `LogoutWebDevice` and registration; consumers relying on the event miss account deletions | Publish the event (or a dedicated `user.deleted` event), or document that the gRPC caller owns the notification |
| **G-9** | `signal_signed_prekey.expires_at` is never populated — no DTO exposes it, so the column is always `NULL` | Either accept `expiresAt` on the wire and enforce expiry on read, or drop the column |
| **G-10** | Neither pre-key table is ever pruned: deactivated SPKs and consumed OPKs accumulate forever | Add a retention/archival job |
| **G-11** | No OpenAPI/AsyncAPI specification for the HTTP or Kafka contracts | Generate specs and publish them alongside this document |
| **G-12** | Migration `000001` is absent (historical gap) | Documented, not fixed — renumbering would break deployed schemas |

### Reliability

| ID | Gap | Suggested fix |
|---|---|---|
| **G-14** | Event publishing has no outbox, so a broker outage or a crash loses events permanently | Add a transactional outbox with a relay, or accept and document the loss explicitly |
| **G-15** | Async work uses unbounded detached goroutines | Add a bounded worker pool in front of the publishers |
| **G-16** | Registration, `LogoutWebDevice`, and `DeleteUser` return an error after a successful commit when the Redis write fails, leaving the DB and cache divergent — and for registration the client's retry then fails (G-28) | Treat the cache write as best-effort (log and return success), or move it behind a reconciliation path |
| **G-17** | `/health` ignores Redis, even though Redis is a hard startup dependency | Add a Redis probe, and split liveness from readiness |
| **G-19** | No in-service rate limiting on any endpoint | Add limits at the gateway or in middleware, prioritising the bundle endpoint |

### Operations and hygiene

| ID | Gap | Suggested fix |
|---|---|---|
| **G-20** | The compose healthcheck curls `http://localhost/health` (port 80) and the image declares `EXPOSE 80`, but only `config.qa.yaml` sets `server.internal_port: 80`; `config.develop.yaml` sets `8091`, so in develop the healthcheck targets a port the service does not listen on | Keep the two in sync, or parameterise the healthcheck port |
| **G-24** | Three files are not `gofmt`-clean: `cache/redis/client.go`, `persistence/postgres/config.go`, `presentation/http/handler/handlers_test.go` | Run `gofmt -w .` and enforce it in CI (`go vet` is already clean) |
| **G-31** | IP geolocation bypasses the ports-and-adapters rule: `StoreKeysHandler` depends on the concrete `*geoip.Reader`, and lookup failures are swallowed with no log or metric, so a broken or stale database is invisible at runtime | Introduce a `domain/port` interface for location lookup with an adapter in `infrastructure`, and record lookup failures |
| **G-32** | `go test ./...` is not green: `internal/config` `TestLoad_FillsYAMLAndSecrets` loads the real `config/config.local.yaml` and asserts `server.internal_port == 80`, but that file now sets `7091` | Align the assertion with the shipped file, or make the test use a fixture |
| **G-33** | `config/config.local.yaml` is committed with `geoip.db_path` pointing at an absolute path on one developer's machine; on any other machine local startup fails unless the file exists there | Use a repo-relative or documented placeholder path, or keep geoip disabled in the shared local file |
| **G-25** | CI builds and deploys but never runs `go test`, `go vet`, or `gofmt -l`; the `Makefile` has no `test` target | Add a test/lint stage to `.gitlab-ci.yml` and a `make test` target |
| **G-26** | No in-process TLS | Keep terminating at the edge, and document the requirement for operators |

---

## 26. Build, Migrations & Deployment

### 26.1 Makefile targets

| Target | Action |
|---|---|
| `make build` | `go build -o ../bin/signal-keys-service ./cmd/server` |
| `make run` | Build, then run the binary |
| `make clean` | Remove `bin/` |
| `make deps` | `go mod tidy` |
| `make proto` | Regenerate gRPC stubs (needs `protoc`, `protoc-gen-go`, `protoc-gen-go-grpc`) |
| `make migrate-up` | Apply all pending migrations |
| `make migrate-down [STEPS=N]` | Roll back everything, or `N` steps when `STEPS` is set |
| `make migrate-version` | Print the current version and dirty flag |
| `make migrate-force VERSION=N` | Clear a dirty state at version `N` |
| `make migrate-goto VERSION=N` | Migrate to a specific version |

There is deliberately **no `make test`** target today — see [G-25](#25-known-gaps--engineering-backlog).

### 26.2 Migration CLI

`cmd/migrate` loads configuration exactly like the server (`confkit` → `config.Load` →
`RevokeSelf`, so it needs the same bootstrap environment) and uses the **Primary** DSN. It treats
`migrate.ErrNoChange` as success and defaults the source to `file://migrations`.

```bash
go run ./cmd/migrate -cmd up
go run ./cmd/migrate -cmd version
go run ./cmd/migrate -cmd goto -arg 5
```

### 26.3 Container image

`devops/dockerfiles/Dockerfile` is a two-stage build:

1. **Builder** — organisation Go 1.25.0 image with a configured module proxy. Builds two fully static
   binaries (`CGO_ENABLED=0`, `-ldflags="-w -s -extldflags '-static'"`): `signal-keys-service` and
   `migrate`.
2. **Runtime** — organisation Alpine 3.20 image carrying only the two binaries, the `migrations/`
   directory, `config/config.*.yaml` (with `config.local.yaml` removed), CA certificates, and
   zoneinfo. `EXPOSE 80`; the actual listen port is `server.internal_port` from the YAML.

### 26.4 Compose topology

`devops/docker-compose.yml` defines two services on the external `shared_network`:

| Service | Role |
|---|---|
| `signal-keys-service` | The app, `restart: always`, healthcheck `curl -f http://localhost/health` every 30s |
| `signal-keys-migrate` | One-shot job, `restart: "no"`, runs `./migrate -cmd up -path file://migrations` |

Both receive only the `confkit` bootstrap variables (`APP_ENV`, `CONFKIT_SERVICE`, `VAULT_ADDR`,
`CONFKIT_PREFIX`, `CONFKIT_KV_MOUNT`, `VAULT_ROLE_ID`) interpolated from the host's `.env`, plus the
AppRole `secret_id` as the Docker secret `signal_keys_secret_id` mounted at
`/run/secrets/vault_secret_id`. No application secret is passed through the environment.
`signal-keys-service` (not the migrate job) also mounts the host directory `/usr/share/geoip`
read-only at the same path — see [§26.6](#266-geoip-database). Migrations
run as a separate container rather than at server startup, so schema changes are an explicit,
observable deployment step.

### 26.5 CI/CD

GitLab CI (`devops/.gitlab-ci.yml`) has four stages — `startup-develop-pipeline`,
`deploy-develop-pipeline`, `startup-qa-pipeline`, `deploy-qa-pipeline` — including the pipelines
under `devops/pipes-develop/` and `devops/pipes-qa/`. The startup job decodes the environment's
bootstrap config (`APPLICATION_DEVELOP_CONFIG` for develop) and fails if any bootstrap key is
missing. The deploy jobs build and push an image tagged with `$CI_PIPELINE_ID`, render
`APPLICATION_IMAGE` into the compose file, copy it and the bootstrap `.env` over SSH, and run
`docker compose up -d`.

The pipeline currently contains **no test, vet, or lint stage** — see
[G-25](#25-known-gaps--engineering-backlog).

### 26.6 GeoIP database

The service loads the free **DB-IP City Lite** database through `github.com/matfagroup/geoip`. Its
only use is in `POST /api/signal/v1/keys`: the optional `X-Client-IP` header is stored as
`location.ipAddress`, looked up for country/city, and written to `user_device.location` and the
Redis device cache (see [BR-18](#5-business-rules--policies) and [§20.3](#203-yaml-keys)). No other
handler, middleware, gRPC method or Kafka event performs a lookup.

**Provisioning (once per host).** The image does not ship the database; it is read from the host
through the read-only directory mount `/usr/share/geoip:/usr/share/geoip:ro`. Before the first
deploy with `geoip.enabled: true`, download it on every host:

```sh
sudo /opt/messenger/geoip/update-db.sh
```

This writes `/usr/share/geoip/dbip-city-lite.mmdb`. If the file is missing while
`geoip.enabled: true`, the service **refuses to start** with:

```
geoip: cannot open geoip database: /usr/share/geoip/dbip-city-lite.mmdb: ...
```

**Monthly update.** DB-IP publishes a new Lite build each month. Schedule the script in the host's
root crontab and signal the running container to reload; no restart is needed:

```sh
0 4 2 * * /opt/messenger/geoip/update-db.sh && docker kill -s HUP <signal-keys-service container>
```

The script replaces the file with an atomic `mv`, which is why the compose file mounts the directory
rather than the file. On `SIGHUP` the service swaps in the new database; if the new file cannot be
opened it logs the error and keeps serving the previous one.

**Attribution.** DB-IP Lite is licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Any UI that displays data derived from it
must show **"IP Geolocation by DB-IP"** linking to [https://db-ip.com](https://db-ip.com).

---

## 27. Testing

```bash
cd src && go test ./...     # entire suite; currently one failure in internal/config (see G-32)
cd src && go vet ./...      # currently clean
cd src && gofmt -l .        # currently reports 3 files (see G-24)
```

### Coverage by package

| Area | Tested |
|---|---|
| Domain | `domain` (errors), `domain/identity`, `domain/prekey` |
| Application | `application/command` (all handlers, including `UpdateDisplayName`, `DeleteUser` and `UserSessionLogout`; `StoreKeys` location resolution against a generated MMDB fixture), `application/query` (all handlers), `application/event` (envelope), `application/port` |
| Configuration | `internal/config` (YAML validation, Vault/`CONFKIT_*` consistency checks, the `geoip` block) |
| Infrastructure | `logging`, `cache/redis` (including `displayName` / `location` payloads), `persistence/postgres` (only `encodeLocation` / `decodeLocation`) |
| Composition | GeoIP init (disabled, missing file, valid file), reload, and close |
| Presentation (HTTP) | `binding`, `dto`, `errmap`, `handler`, `middleware` (including `OptionalClientIP`), `response`, `router` |
| Presentation (gRPC) | `auth` (interceptors), `server` (all four RPCs and their error mapping) |

### Packages with no tests

| Package | Why it matters |
|---|---|
| `infrastructure/persistence/postgres` (beyond the location codec) | **The largest untested surface.** SQL correctness, dual-pool routing, `SKIP LOCKED` consumption semantics, constraint-violation translation, the `location` / `display_name` upsert/`COALESCE` behaviour, `UpdateDisplayName`, and timeout/cancellation wrappers are all unverified by automated tests |
| `infrastructure/messaging/kafka` | Producer and topic manager — exercised only against a live broker |
| `internal/composition` | Only the GeoIP init/reload/close path is tested (against a generated MMDB fixture); the rest of the wiring and LIFO shutdown order are unverified |
| `cmd/server`, `cmd/migrate`, `cmd/configcheck` | Entrypoints |
| `domain/port`, `grpc/gen`, `internal/mocks` | Declarations, generated code, and test doubles |

### Approach

Test doubles are **hand-written** in `internal/mocks` — field-configurable with call recording, and
no code generation. This keeps mocks readable, avoids codegen drift, and sidesteps import cycles with
external test packages. There are currently no integration or end-to-end tests: no testcontainers, no
live Postgres/Redis/Kafka in CI. The `SKIP LOCKED` concurrency guarantee in particular is asserted
only by the SQL itself, not by a test.

---

## 28. Design Decisions & Rationale

The reasoning behind the choices you will encounter, so that future changes either respect them or
overturn them deliberately.

| # | Decision | Rationale | Trade-off accepted |
|---|---|---|---|
| D-1 | Clean Architecture with ports and adapters | Key-distribution rules are stable while infrastructure (Kafka, Redis, Postgres topology) churns; isolating the domain keeps churn out of business code | More files and indirection than a flat layout |
| D-2 | CQRS split into `command` / `query` | Reads and writes have genuinely different shapes here — reads assemble bundles, writes orchestrate transactions | Two packages to navigate; some duplicated ID parsing |
| D-3 | `UnitOfWork` with a transaction-bound `RepoSet` | Registration, logout, and user deletion are multi-step and must be atomic; passing a repo set makes "everything here shares one transaction" impossible to get wrong | Pure reads (`GetKeyMaterial`) also pay for a transaction |
| D-4 | Dual Primary/Replica pools with transparent routing | Lets read traffic scale without touching call sites; adding replicas behind HAProxy needs no code change | Replica lag is observable on three paths ([§18.1](#181-dual-pool-routing)) |
| D-5 | `Envelope[T]` owned by `application/event`, not `infrastructure` | Use cases must build events without importing Kafka, or the dependency rule inverts | None left — the Kafka adapter no longer carries an alias |
| D-6 | `OPKMonitor` declared in `application/port` | Lets a *query* trigger a *command*-side effect without the query package importing the command package | One extra interface |
| D-7 | Fail-soft Kafka | Key distribution is more critical than event notification; a broker outage must not stop device registration | Silent event loss ([G-14](#25-known-gaps--engineering-backlog)) |
| D-8 | Detached goroutines for async publishing | Keeps low-OPK checks and device-changed events off the request's critical path | Unbounded concurrency, no retry, no durability ([G-15](#25-known-gaps--engineering-backlog)) |
| D-9 | `FOR UPDATE SKIP LOCKED` for OPK consumption | The only lock-free way to guarantee single-use hand-out under concurrency without serialising senders | Requires the operation to run on the Primary inside a transaction |
| D-10 | `pgx.CopyFrom` for bulk OPK insert | Up to 150 rows per registration; `CopyFrom` is one round trip instead of 150 | Bypasses `ON CONFLICT`, so duplicate IDs raise raw errors |
| D-11 | `ON DELETE CASCADE` as the cleanup mechanism | Logout must not leave orphaned key material; the database is the only place that can guarantee this | Deletion behaviour lives in migrations, invisible from Go code |
| D-12 | Registration only inserts; it never deactivates or deletes existing keys | An existing device's key material can never be wiped by an accidental `POST /keys`; the active-SPK index enforces "register once" | Re-registration is impossible without first removing the device over gRPC ([G-28](#25-known-gaps--engineering-backlog)) |
| D-13 | Retain rather than delete used/deactivated keys | Audit trail and debuggability for a security-sensitive subsystem | Unbounded table growth ([G-10](#25-known-gaps--engineering-backlog)) |
| D-14 | Redis hash per user, TTL from YAML, write-through | Other services need cheap device lists; registration rebuilds the whole hash from Postgres, removal edits one field or drops the key | Cache and DB can diverge after a post-commit Redis failure |
| D-21 | Device removal only over authenticated gRPC, not REST or Kafka | Deletion is a platform decision (session service, account service), not a client one; a synchronous RPC returns a result (`device_ids`, `NotFound`) instead of fire-and-forget | Callers must hold the gRPC API key; no replay or retry queue |
| D-22 | Non-secrets in YAML, secrets in Vault via `confkit`, read once at boot | One reviewable file per environment, no secrets in env vars or images, Vault token revoked right after use | Secret rotation needs a restart; local runs need a hand-made `.env` |
| D-15 | Identity via trusted gateway headers | Avoids duplicating JWT verification in every microservice | Full compromise if the gateway leaks client headers ([§23](#23-security-model)) |
| D-16 | Empty-bodied responses for writes and all errors | Nothing internal can leak; clients rely on status codes alone | Clients cannot distinguish *why* a `400` happened |
| D-17 | Lenient multi-alphabet base64 decoding | Heterogeneous clients (iOS, Android, browsers) encode differently; rejecting on alphabet would be a needless interop failure | Slightly wider input surface |
| D-18 | Hand-written mocks, no codegen | Readable and drift-free for a codebase this size | Manual maintenance when a port changes |
| D-19 | Migrations as a separate container, not on startup | Schema changes become an explicit, observable deployment step; app replicas never race on migration | Deployment must order the two containers correctly |
| D-20 | Centralised SQL constants, no ORM | Every query is reviewable in one file; execution plans are predictable | Manual scan/mapping code in each repository |

---

## 29. Glossary

| Term | Meaning |
|---|---|
| **E2EE** | End-to-end encryption — only the communicating devices can read message content; the server cannot |
| **X3DH** | Extended Triple Diffie–Hellman — Signal's asynchronous key-agreement protocol, which lets a sender establish a session with an offline recipient using pre-published keys |
| **Identity key** | A device's long-lived public key; the durable cryptographic answer to "who is this device?" |
| **Signed pre-key (SPK)** | A rotating pre-key signed by the identity key, proving to a peer that the bundle is authentic. At most one is active per device |
| **One-time pre-key (OPK)** | A single-use pre-key that provides forward secrecy for the first message. Consumed on hand-out |
| **Key bundle** | The set handed to a peer starting a session: identity key + registration ID + active SPK + optionally one OPK |
| **Registration ID** | A 14-bit (`0…16383`) value the client picks at install time to distinguish device installs |
| **DJB key / 33 bytes** | Signal's serialization of an X25519 public key: a `0x05` type prefix plus a 32-byte curve point |
| **XEdDSA / 64 bytes** | Signal's signature scheme over Curve25519 keys; signatures are 64 bytes |
| **Aggregate** | DDD term for a consistency boundary. Here, the `(userId, deviceId)` identity together with its pre-keys and metadata |
| **Value object** | An immutable, validated domain type without identity (e.g. `UserID`, `RegistrationID`) |
| **Port / adapter** | A port is an interface owned by the inner layers; an adapter is its infrastructure implementation |
| **Driven port** | A port the application *calls* outward (repository, cache, publisher) — as opposed to a driving port that calls *in* |
| **CQRS** | Command Query Responsibility Segregation — separating write use cases from read use cases |
| **Unit of Work** | A pattern that groups repository operations into one transaction with all-or-nothing semantics |
| **Composition root** | The single place where the concrete object graph is constructed and wired |
| **Envelope** | The platform-standard Kafka message wrapper: `{ id, action, data, timestamp, metadata }` |
| **confkit** | The organisation's configuration library: reads Vault KV v2 via AppRole (or environment variables with `APP_ENV=local`) into tagged structs, then revokes its own token |
| **Best-effort publish** | This service's event semantics: an event may be lost (no outbox, no retry) and is never guaranteed to be delivered |
| **Outbox** | A pattern that writes events to a table inside the business transaction so a relay can publish them reliably. **Not implemented here** |
| **`SKIP LOCKED`** | A PostgreSQL row-locking modifier that skips rows locked by other transactions instead of waiting — the basis of safe concurrent OPK consumption |
| **Detached context** | A context created with `context.WithoutCancel` that keeps trace/correlation values but survives the parent's cancellation |
| **LIFO shutdown** | Closing resources in reverse construction order, so dependents always stop before their dependencies |

---

*End of architecture reference. Verified against the source tree, migrations, and deployment
manifests; `go build ./...` and `go vet ./...` pass at the time of writing, and `go test ./...` has
the single failure recorded as G-32.*
