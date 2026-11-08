# Refresh Token — نحوه اجرا

> سند اجرایی lifecycle توکن refresh در `user-auth-service`.
> قرارداد HTTP: [`REST_API.md`](./REST_API.md) §4.12  
> ترتیب کلاینت: [`FLOWS.md`](./FLOWS.md) جریان C  
> معماری لایه‌ها: [`ARCHITECTURE.md`](./ARCHITECTURE.md)  
> Kafka topics: [`KAFKA_TOPICS.md`](./KAFKA_TOPICS.md)  
> استقرار و سوییچ سیاست: [`REFRESH_TOKEN_RUNBOOK.md`](./REFRESH_TOKEN_RUNBOOK.md)

این سرویس **cron ندارد**. صدور/چرخش از HTTP است؛ پاک‌سازی ردیف‌های بلااستفاده با dispatch از `messenger-job-service` روی Kafka انجام می‌شود.

---

## 1. نقش refresh در سیستم

| مفهوم | معنی |
|--------|------|
| **Access JWT** | کوتاه‌عمر؛ برای APIهای محافظت‌شده (gateway validate می‌کند) |
| **Refresh JWT** | بلندعمر؛ فقط برای `POST /token/refresh` تا جفت جدید بگیرد |
| **Postgres `refresh_tokens`** | منبع حقیقت وضعیت session (فعال / soft-revoked / منقضی) |
| **Redis replay** | fast path برای `jti` قدیمی → JWT refresh جدید؛ منبع حقیقت Postgres است |

هر refresh JWT یک `jti` یکتا دارد. در DB فقط **hash** (SHA-256 hex) ذخیره می‌شود، نه خود JWT.

---

## 2. محل‌های ایجاد refresh

| جریان | Use case | Platform / Role | خروجی |
|--------|----------|-----------------|--------|
| OTP verify | `VerifyOTPUseCase` → `TokenPairIssuer.Issue` | Android / `user.mobile` | body: access + refresh |
| QR complete | `CompleteSecureQRUseCase` → `Issue` | Web / `user.web` | cookies |
| Refresh موفق | `RefreshTokenUseCase` → mint + tx Create | همان کلاینت ارائه‌شده | جفت جدید |

قبل از صدور دوباره در OTP (کاربر موجود): `PrimaryCleanup` → hard-delete همه refreshهای کاربر + devices، سپس issue.

---

## 3. HTTP — چرخش (`POST /api/auth/v1/token/refresh`)

بدون middleware هویت؛ هویت فقط از خود refresh JWT است.

### تشخیص کلاینت

1. JSON با `refreshToken` غیرخالی → **Mobile**
2. وگرنه cookie `refreshToken` معتبر (شکل JWT) → **Web**
3. وگرنه → **401**

اگر هم body و هم cookie باشند، **body برنده** است.

### پاسخ موفق

| کلاینت | Body | Cookie |
|--------|------|--------|
| Mobile | `{ accessToken, refreshToken }` | — |
| Web | `{ }` | `accessToken` + `refreshToken` (HttpOnly, Secure, SameSite=Strict) |

همه خطاهای دامنه refresh → **401**؛ خطای زیرساختی → **500**.

---

## 4. ترتیب اجرای `RefreshTokenUseCase.Execute`

فایل: `internal/application/usecase/auth/refresh_token.go`

```mermaid
flowchart TD
  A[Parse JWT + platform/role] --> B[Hash token]
  B --> C[Mint refresh جدید خارج از lock]
  C --> D[Tx: GetByJTI FOR UPDATE]
  D --> E{ردیف؟}
  E -->|نه| NF[NotFound 401]
  E -->|هش ≠| INV[Invalid 401]
  E -->|منقضی| EXP[Expired 401]
  E -->|superseded داخل grace| R[مسیر grace]
  E -->|superseded خارج grace| ST[Stale 401 terminal:false]
  E -->|revoked بدون superseded| LG[مسیر legacy]
  E -->|فعال| F[Create + Supersede + ResetAbuse]
  F --> G[Commit]
  G --> H[Save replay fail-open]
  H --> I[Issue access + برگرداندن جفت]
  R --> K[GET replay با retry ≤3]
  K -->|hit| L[برگرداندن refresh کش‌شده]
  K -->|miss| M[Decrypt successor_token_enc]
  M -->|ok| L
  M -->|شکست| ST
  LG --> K2[GET replay با retry ≤3]
  K2 -->|hit| L
  K2 -->|miss| NF2[NotFound 401 terminal:true]
```

مسیرهای grace و legacy **هیچ write ای** ندارند. `ResetAbuse` فقط روی `OutcomeRotated` است و وقتی `abuse_count` از قبل صفر باشد ردیف family را هم به‌روز نمی‌کند.

### گام‌به‌گام

1. خالی بودن توکن → `ErrRefreshTokenMissing`
2. `ParseRefreshToken(platform, …)` — قبل از Redis/DB (HS256، claim `key` مخصوص refresh، وجود `jti`)
3. `jti` خالی → Invalid
4. تطبیق `platform` / `role`:
   - Web → `user.web`
   - Android → `user.mobile`
   - عدم تطابق → `ErrRefreshTokenClientMismatch`
5. `tokenHasher.Hash` (SHA-256 hex)
6. **Mint خارج از lock** (`MintRefreshToken`) تا HS256 قفل ردیف را طولانی نکند؛ اگر rotation جلو نرود این JWT دور ریخته می‌شود
7. **Encrypt جانشین** با AAD = hash توکن قدیم — قبل از tx، تا ردیف هرگز بدون جانشین قابل بازیابی نوشته نشود. خطای اینجا `500` است.
8. یک `now` واحد از `Clock` گرفته می‌شود و همه‌جا همان استفاده می‌شود
9. **Tx روی Primary** (`RefreshTokenUnitOfWork.RunInTx`) — ترتیب قفل همیشه `refresh_tokens` سپس `refresh_token_families`:
   - `GetByJTIForUpdate(jti)` قفل ردیف توکن
   - `HeadGeneration` (هر سیاست) و در صورت `family`، `Get` روی family **بدون** `FOR UPDATE` — قفل family بعد از قفل توکن در مسیر revoke بن‌بست می‌سازد
   - `ClassifyPresentedToken` (تابع خالص) تصمیم می‌گیرد
   - مسیر `Grace` همچنان **بدون هیچ write** است
   - مسیر abuse: `IncrementAbuse` سپس در صورت آستانه `Revoke`؛ این writeها **قبل از** برگرداندن خطا commit می‌شوند تا شمارنده از دست نرود
   - `Rotated`: `Create(newRecord)` با `generation = old + 1` و `family_id` کپی‌شده از والد؛ اگر والد `family_id = NULL` باشد یک family جدید برای جانشین ساخته می‌شود، سپس `Supersede`، سپس در سیاست `family` اگر والد family داشته `ResetAbuse` (فقط وقتی شمارنده صفر نیست write می‌خورد)
10. بعد از commit، بر اساس outcome:
    - `Rotated` → `saveReplayMapping` (**دیگر بحرانی نیست**؛ fail-open) سپس `buildTokenPair`
    - `Grace` / `LegacyGrace` → `serveExistingSuccessor` (Redis سپس DB؛ بدون write)
    - `Stale` → `ErrRefreshTokenStale`

### ترتیب قواعد `ClassifyPresentedToken`

| # | شرط | نتیجه |
|---|-----|-------|
| ۱ | `Row.TokenHash != PresentedHash` | `ErrRefreshTokenInvalid` |
| ۲ | هر دو `Row.DeviceId` و claim `deviceId` غیرخالی و نابرابر | وابسته به `AUTH_REFRESH_DEVICE_BINDING`: `off` هیچ؛ `log` فقط علامت؛ `enforce` → `ErrRefreshTokenClientMismatch` و در سیاست `family` revoke با `device_mismatch` |
| ۳ | `Row.ExpiresAt <= Now` | `ErrRefreshTokenExpired` |
| ۴ | `Family.RevokedAt != nil` | `ErrRefreshTokenFamilyRevoked` |
| ۵ | عمر family از `FamilyMaxAge` گذشته | `ErrRefreshTokenExpired` |
| ۶ | `Row.IsActive && Row.RevokedAt == nil` | `OutcomeRotated` |
| ۷ | `Row.SupersededAt == nil` | `OutcomeLegacyGrace` |
| ۸ | `Now - *Row.SupersededAt <= GraceWindow` | `OutcomeGrace` |
| ۹ | `!PolicyFamily` یا `Family == nil` | `OutcomeStale` بدون bump/revoke |
| ۱۰ | `HeadGeneration - Row.Generation >= 2` | revoke با `head_gap` + `ErrRefreshTokenReuseDetected` |
| ۱۱ | در غیر این صورت | `BumpAbuse`؛ عبور از آستانه → revoke با `abuse_threshold` |

مرز قاعدهٔ ۸ **شامل** است: retry دقیقاً روی لبهٔ پنجره هنوز grace است.
قواعد ۴، ۵، ۱۰ و ۱۱ فقط وقتی `AUTH_REFRESH_POLICY=family` و ردیف `family_id` دارد اعمال می‌شوند. `family_id = NULL` هرگز مسیر تشخیص سرقت را فعال نمی‌کند.
قاعدهٔ ۲ اگر هر طرف خالی باشد رد می‌شود — توکن‌های بدون `deviceId` (یا ردیف بدون `device_id`) نباید کسی را بسوزانند.

### چرا mint قبل از tx؟

قفل `FOR UPDATE` فقط روی I/O دیتابیس بماند. امضای JWT و بعداً Redis خارج از قفل هستند.

### چرا replay بعد از commit؟

برنده rotation، نگاشت `jti قدیم → refresh جدید` را در Redis می‌گذارد تا بازندهٔ همزمان یا retry فوری به‌جای Reuse، همان توکن جدید را بگیرد.

---

## 5. Replay protection (Redis)

| آیتم | مقدار |
|------|--------|
| کلید | `auth:refresh_token:replay:<jti>` |
| مقدار | JSON `{"refreshToken":"<JWT جدید>"}` |
| TTL | `AUTH_REFRESH_REPLAY_CACHE_TTL_SECONDS` (پیش‌فرض **604800** = ۷ روز) |
| ذخیره | `SET` بعد از commit — **fail-open**، با retry کوتاه (۲ بار، ۱۰ms) |
| مصرف | `GET` — **غیرمخرب و تکرارپذیر** |
| Retry خواندن | حداکثر **۳** بار، فاصله **۱۰ms** (پنجرهٔ کوتاه بین commit و `SET`) |

### چرا `GETDEL` حذف شد

یک‌بارمصرف بودن وقتی لازم بود که Redis تنها جایی بود که جانشین را می‌شناخت.
حالا ردیف superseded در Postgres جانشین را به‌صورت رمزشده نگه می‌دارد و قفل
`FOR UPDATE` یکتایی چرخش را تضمین می‌کند. مصرف‌کردن کلید فقط همان retryهای مکرری
را می‌شکست که این cache برای جذبشان وجود دارد.

عارضهٔ عملیاتی: کلیدها دیگر زودتر از TTL پاک نمی‌شوند و تا ۷ روز در حافظه
می‌مانند. تخمین مصرف در بخش ۱۱ آمده. **کوتاه‌کردن TTL راه‌حل نیست** — پنجرهٔ
تحمل را می‌بندد و دقیقاً همان logout ناخواسته را برمی‌گرداند.

Redis از این پس فقط fast path است: خرابی کاملش نباید حتی یک `401` تولید کند.
`saveReplayMapping` بعد از commit دیگر مسیر حیاتی نیست؛ miss به decrypt ردیف
superseded می‌افتد.

### Policy A در برابر Policy B

سرویس **هر دو** را دارد و `AUTH_REFRESH_POLICY` بینشان سوییچ می‌کند.

| | Policy B (`simple`, پیش‌فرض deploy) | Policy A (`family`) |
|--|-------------------------------------|---------------------|
| ثبت family و generation | بله | بله |
| اندازه‌گیری `refresh_head_gap` | بله | بله |
| bump / revoke روی stale | خیر | بله |
| `ResetAbuse` بعد از rotation | خیر | بله، اگر `family_id` باشد |

**شرط سوییچ به `family`:** نسبت `refresh_tokens_without_family / refresh_tokens_active_total` (از job cleanup، فیلد `activeWithoutFamily`) نزدیک صفر باشد. تا آن زمان بخش بزرگی از کاربران هنوز خارج از پوشش تشخیص سرقت‌اند. جزئیات در [`REFRESH_TOKEN_RUNBOOK.md`](./REFRESH_TOKEN_RUNBOOK.md).

---

## 6. مدل داده و SQL چرخش

جدول `refresh_tokens` (خلاصه):

| ستون | نقش |
|------|-----|
| `token_hash` | PK — SHA-256 hex JWT |
| `jti` | یکتا (partial unique) — قفل چرخش و replay |
| `user_id`, `device_id`, `platform`, `role`, `display_name` | هویت session |
| `is_active`, `revoked_at` | فعال در برابر soft-revoked |
| `expires_at`, `created_at` | عمر و ترتیب keep-N در cleanup |
| `superseded_at` | زمان چرخش عادی — شروع پنجرهٔ grace |
| `replaced_by_jti` | `jti` ردیف جانشین (پیمایش زنجیره) |
| `successor_token_enc` | JWT جانشین، رمزشده با AES-256-GCM |
| `successor_key_id` | شناسهٔ کلید رمزنگاری (برای key rotation) |
| `generation` | شمارندهٔ نسل در زنجیره |
| `family_id` | FK اختیاری به `refresh_token_families` — زنجیرهٔ همین login |

جدول `refresh_token_families`:

| ستون | نقش |
|------|-----|
| `family_id` | PK |
| `user_id`, `device_id` | مالک زنجیره |
| `created_at` | شروع عمر مطلق (`AUTH_REFRESH_FAMILY_MAX_AGE_SECONDS`) |
| `revoked_at`, `revoked_reason` | بازنشستگی کل زنجیره |
| `abuse_count` | staleهای **پشت‌سرهم** با gap یک؛ rotation موفق صفرش می‌کند |

`family_id` روی توکن nullable است تا توکن‌های در جریان بدون backfill بچرخند و در rotation بعدی family بگیرند.

#### `superseded_at` در برابر `revoked_at` — قلب امنیت طرح

| وضعیت ردیف | معنی | نتیجه |
|------------|------|-------|
| `revoked_at != NULL` و `superseded_at != NULL` | با چرخش عادی جایگزین شد | **قابل تحمل** — داخل grace همان جانشین سرو می‌شود |
| `revoked_at != NULL` و `superseded_at = NULL` | logout یا باطل‌سازی صریح | **غیرقابل تحمل** — terminal |

اگر این دو یکی شوند، logout واقعی قابل bypass می‌شود. چرخش فقط `Supersede`
می‌نویسد (`superseded_at` پر). باطل‌سازی صریح خانواده `superseded_at` را خالی
می‌گذارد؛ logout ردیف را حذف می‌کند.

عملیات چرخش (همه داخل یک تراکنش روی Primary):

```text
SELECT … WHERE jti = $1 FOR UPDATE
INSERT … (ردیف جدید، generation = old + 1)
UPDATE … SET is_active = FALSE,
             revoked_at = $2, superseded_at = $2,
             replaced_by_jti = $3,
             successor_token_enc = $4, successor_key_id = $5
       WHERE token_hash = $1
```

`successor_token_enc` با AAD = `token_hash` ردیف قدیم مهر می‌شود، پس ciphertext
یک ردیف روی ردیف دیگر باز نمی‌شود. این ستون هرگز در log، متریک یا پاسخ API
ظاهر نمی‌شود و `RefreshToken.String()` آن را redact می‌کند.

#### مسیر grace (بدون هیچ write)

وقتی ردیف superseded است و داخل پنجرهٔ grace ارائه می‌شود:

1. `GET` روی replay cache (fast path).
2. در صورت miss یا خطا، decrypt کردن `successor_token_enc` (durable path).
3. اگر هیچ‌کدام جواب نداد → `ErrRefreshTokenStale` (قابل retry).

هیچ چرخش جدیدی رخ نمی‌دهد. این تضمین می‌کند در هر زنجیره همیشه **حداکثر یک
refresh زنده** وجود دارد. access token هر بار تازه صادر می‌شود.

#### ردیف‌های legacy

ردیفی که قبل از این migration revoke شده `superseded_at` ندارد و از ردیف
logout قابل تفکیک نیست. برای این‌ها فقط replay cache تصمیم می‌گیرد: hit یعنی
چرخش بوده (سرو می‌شود)، miss یعنی باطل‌سازی صریح (`ErrRefreshTokenNotFound`).
این مسیر بعد از انقضای کلیدهای قدیمی حذف می‌شود
(`TODO(2026-09-02)` در `classify.go`، متریک `refresh_legacy_grace_total`). Backfill انجام نشده.

Claims مهم JWT refresh: `userId`, `deviceId`, `platform`, `role`, `displayName`, `key` (`refresh-mobile` / `refresh-web`)، `jti`, `exp`, …

TTL/secret جدا برای web و mobile: `JWT_*_REFRESH_SECRET` / `JWT_*_REFRESH_TTL` (پیش‌فرض refresh معمولاً ۶۰ روز).

---

## 7. حذف / باطل‌سازی مرتبط

| مسیر | رفتار روی refresh |
|------|-------------------|
| Rotation موفق | `Supersede` (نه logout)؛ `abuse_count` در سیاست family صفر می‌شود |
| OTP re-login (کاربر موجود) | hard-delete توکن‌ها سپس `RevokeAllByUserID` روی familyها |
| Device / Web logout | hard-delete توکن‌های همان device سپس `RevokeByUserIDAndDeviceID` |
| Family reuse / abuse | `Revoke`: توکن‌های زنده `is_active=false` بدون `superseded_at`، سپس stamp روی family |
| Job cleanup | چهار عملیات بخش ۸ |

Familyها hard-delete نمی‌شوند تا rollback به `simple` ردیف زنده را زنده نکند. جارو کردن family یتیم کار job است.

`TokenLogoutCleaner`: حذف refresh و device به‌صورت موازی؛ primary device را logout نمی‌کند (`ErrCannotLogoutPrimary`). Family revoke بعد از حذف توکن‌هاست تا ترتیب قفل حفظ شود.

---

## 8. Job پاک‌سازی (Kafka — بدون cron داخل سرویس)

`messenger-job-service` فقط dispatch می‌کند و execution را `DISPATCHED` نگه می‌دارد تا این سرویس **گزارش** بفرستد.

### موضوعات

| جهت | Topic | Action | Group / Key |
|-----|-------|--------|-------------|
| Consume | `user-auth.refresh-token.cleanup` | `refresh-token-cleanup` | group: `user-auth-service.refresh-token-cleanup` — key: `jobId` |
| Produce | `job.execution.reported` | `job-execution-reported` | key: همان `jobId` |

### Payload ورودی (`data`)

| فیلد | معنی |
|------|------|
| `jobId` | شناسه تعریف job — در گزارش echo شود |
| `keepExpiredUnrevoked` | چند تا از جدیدترین‌های expired+unrevoked per user نگه داشته شود |
| `replayTTLSeconds` | بعد از این مدت از `revoked_at`، ردیف soft-revoked قابل حذف است |
| `expiredGraceSeconds` | بعد از `expires_at` چند ثانیه grace قبل از واجد شرایط حذف |
| `batchSize` | سقف ردیف در هر DELETE؛ حلقه تا batch خالی |
| `dryRun` | فقط شمارش؛ بدون DELETE |

`metadata.execution_id` **اجباری** است (شناسهٔ همین run). بدون آن → گزارش `FAILED` / `MISSING_EXECUTION_ID` بدون حدس زدن.

### قفل هم‌پوشانی

- Redis: `SET NX` روی `auth:lock:refresh-token-cleanup`، TTL **۹۰s**
- اگر قفل گرفته نشود → `SKIPPED` / `OVERLAPPING_RUN` (باز هم گزارش اجباری است)
- Timeout اجرا: `AUTH_REFRESH_TOKEN_CLEANUP_TIMEOUT_SECONDS` (پیش‌فرض **۵۰**)

Job-service بعد از dispatch قفل خودش را رها می‌کند؛ جلوگیری از sweep همزمان **مسئولیت این سرویس** است.

### قوانین نگه‌داری (ترتیب اجرا اجباری: scrub → حذف توکن → حذف family)

1. **Expired unrevoked beyond keep** — بدون تغییر. (`is_active`، بدون `revoked_at`، `expires_at` قبل از `now - expiredGraceSeconds`، `ROW_NUMBER` per `user_id`، حذف `rn > keep`.)
2. **Superseded past grace** — `superseded_at IS NOT NULL` فقط وقتی
   `now - superseded_at > max(replayTTLSeconds, AUTH_REFRESH_GRACE_SECONDS)`.
   `max` عمدی است: payload از job-service ممکن است کوچک‌تر از grace این سرویس باشد.
3. **Explicitly revoked** — `revoked_at IS NOT NULL` و `superseded_at IS NULL`
   (logout، تعویض رمز، family revocation) بعد از `replayTTLSeconds`. دیگر شامل
   ردیف‌های superseded نمی‌شود.
4. **Scrub ciphertext** — ردیف superseded خارج از grace که هنوز قابل حذف نیست
   (`replayTTL > grace`): `successor_token_enc` و `successor_key_id` پوچ می‌شوند.
5. **Orphan families** — هیچ ردیف `refresh_tokens` ارجاع نمی‌دهد **و** از
   `AUTH_REFRESH_FAMILY_MAX_AGE_SECONDS` قدیمی‌ترند. شرط «بدون ارجاع» در همان
   `DELETE` است، نه فقط ترتیب اجرا.

`dryRun`: همان منطق با `COUNT` به‌جای `DELETE`/`UPDATE`.

اگر `replayTTLSeconds` ورودی کوچک‌تر از `AUTH_REFRESH_GRACE_SECONDS` باشد،
consumer یک `WARN` می‌زند که سرویس از `max` استفاده کرده، ولی job را fail
نمی‌کند.

**هشدار schema:** `deletedRevoked` قبلاً superseded و logout را با هم می‌شمرد.
job-service اگر روی نام فیلدها parse می‌کند باید به‌روز شود.

کد خطای جدید: `FAMILY_SWEEP_FAILED`. بقیه بدون تغییر.

### گزارش خروجی (اجباری)

بعد از use case، روی context جدا از cancel شات‌داون publish می‌شود. اگر publish شکست بخورد، offset commit نمی‌شود تا retry شود — وگرنه ledger در `DISPATCHED` گیر می‌کند.

وضعیت‌ها: `SUCCEEDED` | `FAILED` | `TIMED_OUT` | `SKIPPED`  
کدهای خطا نمونه: `INVALID_PAYLOAD`, `OVERLAPPING_RUN`, `TOKEN_SWEEP_FAILED`, `FAMILY_SWEEP_FAILED`, `TIMEOUT`, `RUNNER_PANIC`, `MISSING_EXECUTION_ID`

`result` نمونه:

```json
{
  "dryRun": false,
  "deletedExpired": 80,
  "deletedSuperseded": 120,
  "deletedRevoked": 15,
  "scrubbedSuccessors": 40,
  "deletedFamilies": 7,
  "keptExpiredUnrevoked": 3,
  "activeWithoutFamily": 12,
  "batches": 2,
  "durationMs": 42
}
```

همیشه هم `jobId` و هم `executionId` در `data` (و echo در `metadata.execution_id`).

### Shutdown

Stop consumer → drain in-flight → publish گزارش در صورت نیاز → close producer → DB/Redis.

---

## 9. متغیرهای محیطی مرتبط

| Env | نقش | پیش‌فرض معمول |
|-----|------|----------------|
| `JWT_MOBILE_REFRESH_SECRET` / `TTL` | امضا و عمر refresh موبایل | TTL ≈ ۶۰d |
| `JWT_WEB_REFRESH_SECRET` / `TTL` | امضا و عمر refresh وب | TTL ≈ ۶۰d |
| `JWT_*_ACCESS_*` | access (بعد از refresh هم صادر می‌شود) | TTL ≈ ۳۰m |
| `AUTH_REFRESH_REPLAY_CACHE_TTL_SECONDS` | TTL کلید replay | `604800` |
| `AUTH_REFRESH_GRACE_SECONDS` | پنجرهٔ تحمل retry برای توکن superseded | `604800` |
| `AUTH_REFRESH_TOKEN_CLEANUP_TIMEOUT_SECONDS` | سقف یک run cleanup | `50` |
| `AUTH_REFRESH_SUCCESSOR_ENC_KEY` | کلید AES-256-GCM تک‌کلیدی (base64، ۳۲ بایت)؛ اگر `KEYS` خالی باشد الزامی است | — |
| `AUTH_REFRESH_SUCCESSOR_ENC_KEYS` | نقشهٔ `id:base64,...` برای چند کلید خواندنی | خالی (سپس `KEY` مرجع است) |
| `AUTH_REFRESH_SUCCESSOR_ENC_KEY_ID` | کلید فعالِ نوشتن؛ باید در نقشه باشد | `v1` |
| `AUTH_REFRESH_POLICY` | `simple` (فقط ثبت) یا `family` (تشخیص reuse) | `simple` |
| `AUTH_REFRESH_FAMILY_MAX_AGE_SECONDS` | سقف مطلق عمر یک login | `15552000` (۱۸۰ روز) |
| `AUTH_REFRESH_FAMILY_ABUSE_THRESHOLD` | تعداد stale با gap یک قبل از revoke | `3` |
| `AUTH_REFRESH_DEVICE_BINDING` | `off` / `log` / `enforce` برای تطبیق `deviceId` | `log` |
| `AUTH_REFRESH_RETRY_AFTER_SECONDS` | پایهٔ `Retry-After` روی `500` این endpoint (با jitter) | `5` |
| `KAFKA_*` | فعال‌بودن consumer/publisher | — |

سرویس بدون `AUTH_REFRESH_SUCCESSOR_ENC_KEYS` یا `AUTH_REFRESH_SUCCESSOR_ENC_KEY` معتبر بالا نمی‌آید. ترتیب امن
deploy در بخش ۱۲ آمده.

پارامترهای purge (`keep`, grace, batch, dryRun, …) از **payload Kafka** می‌آیند، نه از env این سرویس.

### ترتیب اجباری عمرها (TTL ordering invariant)

سه عمر مختلف باید هم‌راستا باشند، وگرنه یک retry مشروع به `401` تبدیل می‌شود:

```text
AUTH_REFRESH_GRACE_SECONDS  ≤  AUTH_REFRESH_REPLAY_CACHE_TTL_SECONDS
AUTH_REFRESH_GRACE_SECONDS  ≤  job payload replayTTLSeconds  ≤  عمر ردیف soft-revoked
```

- **شرط اول در startup اجبار می‌شود.** اگر نقض شود سرویس بالا نمی‌آید و پیام خطا نام و مقدار هر دو متغیر را می‌گوید. دلیل: پنجرهٔ تحمل نباید از عمر نگاشتی که آن را سرو می‌کند بلندتر باشد.
- **شرط دوم در startup قابل اجبار نیست**، چون `replayTTLSeconds` از payload همان dispatch می‌آید. consumer اگر `replayTTLSeconds < AUTH_REFRESH_GRACE_SECONDS` باشد `WARN` می‌زند (`usingMaxSeconds`) و job را fail نمی‌کند. حذف superseded از `max(replayTTL, grace)` پیروی می‌کند تا حفرهٔ E باز نشود.

> ردیف soft-revoked باید دست‌کم به‌اندازهٔ پنجرهٔ tolerance زنده بماند. اگر job زودتر hard-delete کند، retry مشروع به `NotFound` و بعد `401` تنزل می‌کند — دقیقاً همان حفره‌ای که این پنجره قرار بود ببندد.

---

## 10. خطاهای دامنه → HTTP

| خطا | معنی | HTTP |
|-----|------|------|
| `ErrRefreshTokenMissing` | توکن خالی / استخراج نشد | 401 |
| `ErrRefreshTokenInvalid` | parse/jti/hash mismatch | 401 |
| `ErrRefreshTokenClientMismatch` | platform/role/device ≠ کلاینت | 401 |
| `ErrRefreshTokenNotFound` | ردیف برای jti نیست، یا باطل‌سازی صریح (`revoked_at` بدون `superseded_at`) | 401 |
| `ErrRefreshTokenExpired` | `expires_at` در DB گذشته | 401 |
| `ErrRefreshTokenStale` | superseded خارج از grace، یا جانشین غیرقابل بازگشایی (کلید rotate شده) | 401 |
| `ErrRefreshTokenFamilyRevoked` | زنجیره بازنشسته است (logout یا تشخیص reuse) | 401 |
| `ErrRefreshTokenReuseDetected` | ارائهٔ توکنی که کلاینت واقعی مدت‌هاست از آن عبور کرده | 401 |
| `ErrRefreshTemporarilyUnavailable` | wrap زیرساخت (tx / mint / encrypt) | 500 |

خطای `Decrypt` عمداً به `500` تبدیل **نمی‌شود**: جانشین در دسترس نیست، ولی
سرویس سالم است — کلاینت باید retry کند نه logout. در مقابل خطای `Encrypt` قبل
از تراکنش رخ می‌دهد و `500` است، چون بدون آن ردیف بدون جانشین قابل بازیابی
نوشته می‌شد.

توجه: انقضای crypto در JWT قبل از DB به‌صورت Invalid دیده می‌شود؛ انقضای DB جداگانه چک می‌شود.

### قرارداد کد خطا (کلاینت)

هر خطای refresh یک `code` ماشین‌خوان و یک پرچم `terminal` دارد. `terminal` تنها
چیزی است که کلاینت باید بر اساس آن تصمیم logout بگیرد — نه status code:

| خطای دامنه | `code` | `terminal` | HTTP |
|------------|--------|-----------|------|
| `ErrRefreshTokenMissing` | `REFRESH_TOKEN_MISSING` | `true` | 401 |
| `ErrRefreshTokenInvalid` | `REFRESH_TOKEN_INVALID` | `true` | 401 |
| `ErrRefreshTokenClientMismatch` | `REFRESH_TOKEN_CLIENT_MISMATCH` | `true` | 401 |
| `ErrRefreshTokenNotFound` | `REFRESH_TOKEN_NOT_FOUND` | `true` | 401 |
| `ErrRefreshTokenExpired` | `REFRESH_TOKEN_EXPIRED` | `true` | 401 |
| `ErrRefreshTokenStale` | `REFRESH_TOKEN_STALE` | **`false`** | 401 |
| `ErrRefreshTokenFamilyRevoked` | `REFRESH_TOKEN_FAMILY_REVOKED` | `true` | 401 |
| `ErrRefreshTokenReuseDetected` | `REFRESH_TOKEN_REUSE_DETECTED` | `true` | 401 |
| `ErrRefreshTemporarilyUnavailable` | `REFRESH_TEMPORARILY_UNAVAILABLE` | **`false`** | 500 |

شکل پاسخ خطا (کاملاً additive — `data` مثل قبل سر جایش است):

```json
{
  "data": {},
  "error": {
    "code": "REFRESH_TOKEN_STALE",
    "terminal": false,
    "message": "Could not refresh the session. Please retry."
  }
}
```

- کلید `error` **فقط وقتی** اضافه می‌شود که خطا `CodedError` را implement کند.
  امروز فقط خطاهای refresh این‌طورند، پس بقیهٔ endpointها بیت‌به‌بیت بدون تغییر
  مانده‌اند.
- `message` فقط **دو** مقدار ثابت دارد (بر اساس `terminal`) و هرگز وضعیت توکن را
  فاش نمی‌کند. تفکیک دقیق فقط در لاگ سرور و متریک
  `refresh_error_total{code,terminal}` است.
- `ErrRefreshTokenReuse` قبلی به `ErrRefreshTokenStale` تغییر نام داده: این حالت
  در عمل تقریباً همیشه retry دیرهنگام شبکه است نه سرقت. تشخیص واقعی سرقت با
  token family می‌آید.

---

## 11. نکات هم‌زمانی و عملکرد

- یک `jti` در هر لحظه با `FOR UPDATE` روی **Primary** serialize می‌شود. mint بیرون tx است.
- ترتیب قفل در **هر** مسیر نوشتن: `refresh_tokens` سپس `refresh_token_families`. `Revoke` همین ترتیب را داخل خودش رعایت می‌کند (توکن‌ها، بعد family).
- خواندن family با `Get` است نه `GetForUpdate`: نگه داشتن قفل family بعد از قفل توکن، در برابر revoke که توکن‌ها را بعد از family می‌خواست، بن‌بست می‌ساخت. `AbuseCount` از `IncrementAbuse … RETURNING` دوباره خوانده می‌شود.
- مسیر grace **هیچ write ای** ندارد — نه روی توکن، نه روی family.
- فقط **یک** درخواست هم‌زمان چرخش می‌کند؛ بقیه پشت قفل صف می‌شوند، ردیف superseded را می‌بینند و **همان** جانشین را می‌گیرند.
- mint دورریخته‌شده روی مسیر grace عمدی است (بدون ردیف DB).

### مصرف حافظهٔ Redis بعد از حذف `GETDEL`

کلیدها دیگر زودهنگام مصرف نمی‌شوند و تا انقضای TTL می‌مانند. تخمین:

```text
حافظه ≈ rotation روزانه × (اندازهٔ کلید + JWT + سربار) × TTL به روز
```

با کلید `auth:refresh_token:replay:<uuid>` ≈ ۶۰ بایت، JWT refresh ≈ ۵۰۰ بایت،
سربار JSON و ساختار Redis ≈ ۱۵۰ بایت → حدود **۷۱۰ بایت** به ازای هر rotation.
با TTL هفت روزه:

| rotation روزانه | حافظهٔ steady-state |
|-----------------|---------------------|
| ۱۰۰ هزار | ≈ ۰٫۵ GB |
| ۱ میلیون | ≈ ۵ GB |
| ۱۰ میلیون | ≈ ۵۰ GB |

قبل از این تغییر مصرف تقریباً صفر بود، چون هر کلید با اولین retry مصرف می‌شد و
باقی کلیدها هم تا TTL می‌ماندند — یعنی رشد اصلی از کلیدهای بدون retry می‌آمد و
همین حالا هم وجود داشت. افزایش واقعی محدود به کلیدهایی است که retry شده‌اند
(کسر کوچکی از کل).

**کوتاه‌کردن TTL راه‌حل نیست** — پنجرهٔ تحمل را می‌بندد و همان logout ناخواسته
را برمی‌گرداند. اگر عدد نگران‌کننده شد، گزینهٔ درست حذف کامل replay cache و
تکیه بر مسیر durable است، چون دیگر منبع حقیقت نیست.

- Job با `SET NX` در سطح cluster حداکثر یک sweep؛ tickهای هم‌پوشان → `SKIPPED`.
- گزارش دوبار برای یک execution بسته قابل قبول است (job-service نادیده می‌گیرد).

---

## 12. استقرار و کلید

ترتیب deploy، تولید/چرخش کلید، شرط سوییچ به `family`، و بازنشستگی مسیرهای موقت در [`REFRESH_TOKEN_RUNBOOK.md`](./REFRESH_TOKEN_RUNBOOK.md) آمده‌اند.

خلاصهٔ غیرقابل‌جابه‌جایی: **env قبل از باینری.** بدون `AUTH_REFRESH_SUCCESSOR_ENC_KEYS` یا `AUTH_REFRESH_SUCCESSOR_ENC_KEY` سرویس بالا نمی‌آید. `000007` و `000009` هر کدام فقط `CREATE INDEX CONCURRENTLY` هستند.

---

## 13. نقشه فایل‌ها

| حوزه | مسیر |
|------|------|
| Use case چرخش | `internal/application/usecase/auth/refresh_token.go` |
| Mint / Issue | `internal/application/usecase/auth/token_pair.go` |
| Handler | `internal/adapter/http/handler/token_handler.go` |
| Domain / errors / replay prefix | `internal/domain/auth/` |
| تابع تصمیم‌گیری خالص | `internal/domain/auth/classify.go` |
| رمزنگاری جانشین | `internal/infrastructure/crypto/successor_token_cipher.go` |
| متریک‌های refresh | `internal/infrastructure/observability/refresh_metrics.go` |
| Postgres + cleanup SQL | `internal/infrastructure/persistence/postgres/` |
| Redis replay / lock | `…/redis/refresh_replay_cache.go`, `distributed_lock.go` |
| JWT / hash | `internal/infrastructure/crypto/` |
| Job use case + consumer | `…/usecase/job/`, `…/kafka/refresh_token_cleanup_consumer.go` |
| Runbook عملیاتی | `docs/REFRESH_TOKEN_RUNBOOK.md` |
| Wire / shutdown | `internal/bootstrap/`, `cmd/server/main.go` |

---

## 14. چک‌لیست پذیرش عملیاتی

1. با job-service، حدوداً هر دقیقه پیام روی `user-auth.refresh-token.cleanup`
2. cleanup یا dry-run با فیلدهای payload اجرا می‌شود؛ `result` شامل `deletedSuperseded` / `deletedRevoked` / `scrubbedSuccessors` / `deletedFamilies` / `activeWithoutFamily` است
3. گزارش `job-execution-reported` روی `job.execution.reported` با `jobId` + `executionId`
4. ردیف execution از `DISPATCHED` به یکی از چهار وضعیت نهایی می‌رود
5. گزارش مجدد execution بسته‌شده آن را باز نمی‌کند
6. dispatch دوم هنگام sweep در جریان → `SKIPPED` نه sweep موازی
7. ردیف superseded داخل grace بعد از cleanup همچنان retry `200` می‌دهد
8. سوییچ به `AUTH_REFRESH_POLICY=family` فقط وقتی `activeWithoutFamily / active total` نزدیک صفر است
9. `refresh_legacy_grace_total` و `refresh_grace_source_total` قبل از حذف مسیرهای موقت پایش می‌شوند
10. job-service schema فیلدهای `result` را با این سرویس هم‌تراز کرده است
