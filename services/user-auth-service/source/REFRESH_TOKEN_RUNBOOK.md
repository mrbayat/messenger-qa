# Refresh token runbook

Operational counterpart to [`REFRESH_TOKEN.md`](./REFRESH_TOKEN.md). This file is
the place to look before a deploy, a key rotation, or a policy switch.

---

## 1. Deploy order: Vault + YAML before binary

A binary that requires a new YAML field or Vault key, or a grace window longer than the replay
TTL, will refuse to start. Update Vault and YAML on every replica **before** the new process is
scheduled. There is no `.env` file.

1. Write Vault `self/jwt:AUTH_REFRESH_SUCCESSOR_ENC_KEY` (standard-base64 AES-256, 32 bytes) and
   set YAML `auth.refresh_successor_enc_key_id` (start at `v1`).
2. Confirm YAML `auth.refresh_grace_seconds <= auth.refresh_replay_cache_ttl_seconds`
   (defaults are both `604800`).
3. Leave `auth.refresh_policy=simple` on first rollout of the family code.
4. Run migrations (`000006`–`000009`). `000007` and `000009` are each a single
   `CREATE INDEX CONCURRENTLY` and must stay that way.
5. Deploy / restart the binary so it reloads Vault + YAML.

Rolling the binary first is what produces
`AUTH_REFRESH_SUCCESSOR_ENC_KEY must be set` and empty-process pages.

---

## 2. Successor encryption key

Generate:

```bash
openssl rand -base64 32
```

Write the value to Vault at `self/jwt` under key `AUTH_REFRESH_SUCCESSOR_ENC_KEY` for every
environment. Set YAML `auth.refresh_successor_enc_key_id` (write id, e.g. `v1`). Then **restart
every replica** so each process reloads secrets (confkit reads Vault once at startup).

Today the process supports a **single** Vault key under that write id. Multi-key rotation
(`AUTH_REFRESH_SUCCESSOR_ENC_KEYS`) is not wired yet; when enabled it will be one Vault string
field containing JSON, unmarshalled at the point of use. Until then, changing the key without a
grace blackout requires accepting that rows sealed under the previous material will fail decrypt
after the swap — prefer waiting a full grace window of idle successors, or coordinate a
maintenance window. Do **not** put the key in a local `.env`.

### Rotating the single key (current behaviour)

1. Confirm grace / replay windows and that decrypt-failure alerts are watched.
2. Write the new base64 key to Vault `AUTH_REFRESH_SUCCESSOR_ENC_KEY`.
3. Optionally bump YAML `auth.refresh_successor_enc_key_id` if you track write ids operationally
   (the keyring map still contains only the active Vault value).
4. Restart every replica.
5. Watch `refresh_successor_decrypt_failed_total`. Any sustained non-zero rate means in-flight
   sealed successors cannot be opened — treat as an incident.

When multi-key JSON lands in Vault, the safe sequence will again be: add readable old+new →
roll → switch write id → wait a full grace window → drop old. That procedure is **not** available
with the single-key loader today.

### Alert

`refresh_successor_decrypt_failed_total` has no business being non-zero outside
the minutes of a botched rotation. Alert on **any sustained non-zero rate for
more than a few minutes**. A wrong key set this way silently disables the
durable grace path: the user is not logged out, Redis still serves retries, and
the failure can sit unnoticed for a week.

The warn log names `rowKeyId` and `activeKeyId` together so the mismatch is
obvious. **Never log the key material.**

---

## 3. Switching `AUTH_REFRESH_POLICY` to `family`

Ship `simple`. Families are recorded and `refresh_head_gap` is measured, but
nothing is revoked.

Switch only when **both** are true:

- `refresh_tokens_without_family / refresh_tokens_active_total` is near zero.
  Both gauges are published by the cleanup job (also `activeWithoutFamily` on
  the job `result`). Tokens with `family_id IS NULL` are exempt from theft
  detection; switching earlier leaves that population unprotected.
- The tail of `refresh_head_gap` at `>= 2` is understood. That bucket is what
  the family policy will start rejecting.

After the switch, watch `refresh_family_revoked_total` by reason. A jump in
`abuse_threshold` right after enablement usually means the counter was still
cumulative in an old binary — current binaries reset it on successful rotation.

---

## 3a. Switching `AUTH_REFRESH_DEVICE_BINDING` to `enforce`

Ship `log`. A mismatch is counted and logged; the request still rotates.

Switch only when **`refresh_device_mismatch_total` has sat near zero for several
days**. A sustained rate is more likely a bug in how `device_id` is minted
(reinstall, migration, empty-string vs UUID) than mass token theft. Find that
cause before flipping the switch.

`off` disables the rule entirely, including the metric. An unrecognised value
refuses to boot.

`enforce` returns `REFRESH_TOKEN_CLIENT_MISMATCH` (`terminal: true`). If
`AUTH_REFRESH_POLICY=family` the whole chain is also revoked with reason
`device_mismatch`. Device binding itself does not require the family policy.

Either side empty (row `device_id` or JWT `deviceId`) skips the rule, so a
token issued before this claim existed is not burned.

---

## 4. Retiring temporary paths

**Do not delete these in this release.**

### `OutcomeLegacyGrace`

Rows with `superseded_at IS NULL` and a Redis hit. Remove when:

1. `AUTH_REFRESH_REPLAY_CACHE_TTL_SECONDS` (7 days) has elapsed since the
   phase-4 deploy, **and**
2. `refresh_legacy_grace_total` is at zero.

TODOs in `classify.go` and `refresh_token.go` are dated `2026-09-02` and name
that metric.

### Replay cache

Postgres is the source of truth; Redis is a fast path. Remove in a later PR
when:

1. `refresh_grace_source_total{source="redis"}` is negligible next to
   `{source="db"}`, **and**
2. several grace windows have passed since deploy.

Until then, if Redis memory grows, **do not shorten the TTL**. That reopens
hole A (grace longer than the mapping that serves it). The right lever is
removing the cache, not shrinking it.

Memory estimate (phase 4): about **710 bytes per rotation** held for 7 days.

| Daily rotations | Steady-state Redis |
|-----------------|--------------------|
| 100k            | ≈ 0.5 GB           |
| 1M              | ≈ 5 GB             |
| 10M             | ≈ 50 GB            |

---

## 5. Metrics and alerts

| Metric | What to watch | Alert |
|--------|----------------|-------|
| `refresh_tokens_without_family` / `refresh_tokens_active_total` | Unprotected live sessions | Do not switch to `family` until the ratio is near 0 |
| `refresh_head_gap` | Weight at `>= 2` | Investigate before enabling `family` |
| `refresh_family_revoked_total` | `head_gap` vs `abuse_threshold` vs logout | Sudden `abuse_threshold` after a healthy period |
| `refresh_legacy_grace_total` | Pre-migration path still in use | Must be 0 before deleting `OutcomeLegacyGrace` |
| `refresh_grace_source_total` | `redis` vs `db` vs `none` | Rising `db` is Redis trouble, not logouts; `none` plus stale is decrypt/key |
| `refresh_grace_age_seconds` p99 | Real offline window | If p99 approaches `AUTH_REFRESH_GRACE_SECONDS`, do not shrink grace |
| `refresh_successor_decrypt_failed_total` | Key rotation stranding rows | **Any sustained non-zero rate for more than a few minutes** |
| `refresh_device_mismatch_total` | JWT `deviceId` ≠ row `device_id` | Stay on `log` until this is near 0 for several days; then `enforce` |
| `refresh_error_total{code="REFRESH_TOKEN_STALE"}` | Late retries | Should fall vs pre-phase-4 |
| `refresh_replay_cache_errors_total` | Fast-path health | Must not correlate with 401s |

Cleanup job `result.activeWithoutFamily` is the same coverage count, on a
cadence you already page on.

---

## 5a. `Retry-After` and a down primary

This endpoint's `500` responses carry `Retry-After` (base
`AUTH_REFRESH_RETRY_AFTER_SECONDS`, default 5s, jittered 50%–150%). Status
codes are unchanged. Clients must treat the header as a backoff floor and add
their own jitter.

There is **no circuit breaker** in front of Postgres. Rotation always takes
`SELECT … FOR UPDATE` on the primary inside `WithTx`, which applies
`POSTGRES_DEFAULT_TRANSACTION_TIMEOUT` (default **10s**). Query-only paths use
`POSTGRES_DEFAULT_QUERY_TIMEOUT` (default **3s**). New connections use
`POSTGRES_PRIMARY_CONNECT_TIMEOUT` (default **5s**) via the DSN
`connect_timeout`. The primary pool is **20** connections; health checks run
every **30s**. pgxpool has no acquire timeout of its own: a waiter blocks until
the request context deadline, which for refresh is that 10s transaction cap.

When the primary is unreachable, a refresh therefore waits up to ~10s (or ~5s
if a new connection is being dialed) before returning `500` + `Retry-After`.
That is long enough for the pool to fill with stuck acquires under a herd.
Suggested values if this shows up in p99, **without adding a breaker**: drop
`POSTGRES_PRIMARY_CONNECT_TIMEOUT` toward **2s** so a dead primary fails the
dial faster than the full tx budget, and keep `Retry-After` at least as large
as that connect timeout so clients do not immediately re-pile on. Do not raise
`POSTGRES_PRIMARY_MAX_CONNS` to absorb an outage.

---

## 6. Job-service `result` schema

`deletedRevoked` no longer includes superseded rows. New fields:
`deletedSuperseded`, `scrubbedSuccessors`, `deletedFamilies`,
`activeWithoutFamily`. Update any parser in job-service in the same release
window as this binary.

---

## 7. Refresh capacity (phase 7D)

Measured on 2026-08-26 against local Docker `postgres:16` with
`POSTGRES_PRIMARY_MAX_CONNS=20`, hitting the use case directly (not HTTP), 2s
windows except the unpaced burst of 100 concurrent rotations. Re-run:

```bash
LOAD_TEST=1 TEST_POSTGRES_DSN='postgres://…' \
  go test -tags=load -count=1 -timeout 10m \
  ./internal/application/usecase/auth/ -run TestLoad_RefreshCapacity
```

Never enable `LOAD_TEST` in CI.

| scenario | target req/s | n | error % | p50 | p95 | p99 | achieved req/s | max acquired / max conns | empty acquires |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| independent burst | unpaced | 100 | 0.00 | 96ms | 125ms | 126ms | 785 | 20 / 20 | 97 |
| independent 50/s | 50 | 100 | 0.00 | 3ms | 5ms | 6ms | 50 | 1 / 20 | 0 |
| independent 100/s | 100 | 200 | 0.00 | 4ms | 28ms | 40ms | 98 | 4 / 20 | 0 |
| independent 500/s | 500 | 1000 | 0.00 | 2ms | 14ms | 31ms | 499 | 19 / 20 | 0 |
| independent 1000/s | 1000 | 2000 | 0.00 | 2ms | 6ms | 47ms | 999 | 20 / 20 | 65 |
| 10% in-grace retry | 100 | 200 | 0.00 | 2ms | 5ms | 7ms | 100 | 1 / 20 | 0 |
| single jti contention | 100 | 200 | 0.00 | 3ms | 5ms | 8ms | 100 | 1 / 20 | 0 |
| redis down 100/s | 100 | 200 | 0.00 | 13ms | 16ms | 31ms | 99 | 2 / 20 | 1 |

**p99 did not exceed 1s at any measured rate.** The first saturation signal is
the connection pool: the unpaced burst and 1000 req/s both pin `MaxConns=20`
and start waiting (`empty acquires`). Latency is still tens of milliseconds.

A 10% grace mix is not more expensive than rotation at 100 req/s. Redis down
raises p50 at 100 req/s from ~4ms to ~13ms (decrypt + skip the cache); it is
not the limiter. One `jti` under 100 req/s stays correct (`error %=0`) because
losers take grace.

These numbers are a laptop Docker primary. Production p99 will move with disk
and CPU; the shape (pool saturates before 1s latency) is the transferable
result.

### Steady-state rotation vs this curve

Every live session refreshes once per access TTL. With `JWT_*_ACCESS_TTL=30m`:

```text
steady req/s ≈ active sessions / 1800
```

| active sessions | steady req/s |
|----------------:|-------------:|
| 10k | 6 |
| 100k | 56 |
| 1M | 556 |
| 2M | 1111 |

1M sessions sit near the 500 req/s row (p99 31ms, pool not yet full). 2M
sessions sit on the 1000 req/s row, where this pool is already waiting. If
production approaches that, **double the access TTL before changing rotation
code**: 60m halves the rate with no logic change. Raising `MAX_CONNS` is the
next lever; it is still cheaper than rewriting `SELECT … FOR UPDATE`.
