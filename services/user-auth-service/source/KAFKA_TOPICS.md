# Kafka topics — user-auth-service

> نام topic / action از `internal/infrastructure/messaging/kafka/topic.go` است.
> این رشته‌ها contract با سرویس‌های دیگرند؛ بدون هماهنگی عوض نشوند.

وقتی `KAFKA_ENABLED=false` باشد publisher no-op است و consumer cleanup هم شروع نمی‌شود.

---

## Envelope مشترک (خروجی این سرویس)

هر پیام publishشده JSON است با این شکل:

```json
{
  "id": "msg_<unix-nanos>",
  "action": "<action>",
  "data": { },
  "timestamp": "<RFC3339 UTC>",
  "metadata": {
    "service": "user-auth",
    "version": "1.0"
  }
}
```

Kafka headers: `action`, `timestamp`، به‌علاوه همهٔ کلیدهای `metadata`.

`PartitionKey` روی JSON نیست؛ فقط Kafka message key است.

---

## فهرست

| Topic | جهت | Action | Kafka key |
|-------|------|--------|-----------|
| `send-sms` | produce | `OTP` | `id` پیام (`msg_…`) |
| `user.sessions.logout_requested` | produce | `session-logout-requested` | `userId` |
| `user.logged_out` | produce | `user-logged_out` | `userId` |
| `user.created` | produce | `user-created` | `userId` |
| `user-auth.refresh-token.cleanup` | consume | `refresh-token-cleanup` | از job-service (معمولاً `jobId`) |
| `job.execution.reported` | produce | `job-execution-reported` | `jobId` |

Auto-create در startup (`EnsureTopics`) شامل همه به‌جز `send-sms` است. `send-sms` باید در محیط provision شود.

Consumer group فقط برای cleanup: `user-auth-service.refresh-token-cleanup` (از `OffsetNewest`).

---

## 1. `send-sms`

**کار:** رساندن OTP موبایل به سرویس SMS.

**کی:** `POST /otp/send` وقتی تماس موبایل است و OTP تصادفی فعال است (`otpRandomEnabled`). ایمیل و حالت OTP ثابت publish نمی‌شوند. Fire-and-forget؛ شکست Kafka پاسخ HTTP را عوض نمی‌کند.

**`data`:**

| فیلد | نوع | معنی |
|------|-----|------|
| `mobile` | string | شماره تماس |
| `smsType` | string | همیشه `"OTP"` |
| `message` | string | کد ۶ رقمی |

```json
{
  "id": "msg_1730000000000000000",
  "action": "OTP",
  "data": {
    "mobile": "09121234567",
    "smsType": "OTP",
    "message": "123456"
  },
  "timestamp": "2026-09-09T11:27:00Z",
  "metadata": { "service": "user-auth", "version": "1.0" }
}
```

---

## 2. `user.sessions.logout_requested`

**کار:** به downstream بگوید session کدام دستگاه‌ها باید invalidate شود (مثلاً disconnect realtime).

**کی:** بعد از موفقیت `TokenLogoutCleaner` (حذف refresh token + device در Postgres). مسیرها:

| مسیر HTTP | `devices` |
|-----------|-----------|
| `POST /otp/verify` برای کاربر موجود | همهٔ `device_id`های قبلی کاربر |
| `POST /logout` (دستگاه موبایل) | همان `deviceId` |
| `POST /web/logout` | همان `deviceId` |

اگر لیست دستگاه خالی باشد publish نمی‌شود.

**`data`:**

| فیلد | نوع | معنی |
|------|-----|------|
| `userId` | string | صاحب session |
| `devices` | string[] | دستگاه‌هایی که logout شده‌اند |

```json
{
  "id": "msg_1730000000000000001",
  "action": "session-logout-requested",
  "data": {
    "userId": "018f…",
    "devices": ["018e…", "018d…"]
  },
  "timestamp": "2026-09-09T11:27:01Z",
  "metadata": { "service": "user-auth", "version": "1.0" }
}
```

---

## 3. `user.logged_out`

**کار:** اعلام logout سراسری هویت کاربر (نه فقط یک دستگاه).

**کی:** فقط `POST /otp/verify` وقتی کاربر از قبل وجود دارد — قبل از `PrimaryCleanup` که همهٔ sessionهای قبلی را پاک می‌کند. کاربر جدید و logout تک‌دستگاه این topic را نمی‌زنند.

قرارداد مصرف برای `user-blocked-service` (فاز ۱ فقط دریافت): [`USER_LOGGED_OUT_CONSUMER.md`](./USER_LOGGED_OUT_CONSUMER.md).

**`data`:**

| فیلد | نوع | معنی |
|------|-----|------|
| `userId` | string | کاربری که همهٔ sessionهای قبلی‌اش باطل می‌شود |

```json
{
  "id": "msg_1730000000000000002",
  "action": "user-logged_out",
  "data": { "userId": "018f…" },
  "timestamp": "2026-09-09T11:27:01Z",
  "metadata": { "service": "user-auth", "version": "1.0" }
}
```

---

## 4. `user.created`

**کار:** اعلام ساخت کاربر جدید تا سرویس‌های پروفایل/دایرکتوری record بسازند.

**کی:** `POST /otp/verify` فقط وقتی کاربر در Postgres نبود و insert شد.

**`data`:**

| فیلد | نوع | معنی |
|------|-----|------|
| `userId` | string | شناسهٔ جدید (UUIDv7) |
| `email` | string | ایمیل؛ ممکن است خالی باشد |
| `phoneNumber` | string | موبایل؛ ممکن است خالی باشد |

یکی از `email` / `phoneNumber` مطابق کانال OTP پر است.

```json
{
  "id": "msg_1730000000000000003",
  "action": "user-created",
  "data": {
    "userId": "018f…",
    "email": "",
    "phoneNumber": "09121234567"
  },
  "timestamp": "2026-09-09T11:27:02Z",
  "metadata": { "service": "user-auth", "version": "1.0" }
}
```

---

## 5. `user-auth.refresh-token.cleanup` (ورودی)

**کار:** `messenger-job-service` یک run جارو را dispatch می‌کند. این سرویس cron ندارد.

**کی:** زمان‌بندی job-service. این سرویس فقط consume می‌کند.

**Group:** `user-auth-service.refresh-token-cleanup`

اگر `action` خالی نباشد و برابر `refresh-token-cleanup` نباشد، پیام ignore می‌شود (offset commit).

**`data`:**

| فیلد | نوع | معنی |
|------|-----|------|
| `jobId` | string | شناسهٔ تعریف job — اجباری؛ در گزارش echo می‌شود |
| `keepExpiredUnrevoked` | int | چند ردیف expired+unrevoked تازه per user نگه داشته شود (`>= 0`) |
| `replayTTLSeconds` | int | بعد از `revoked_at` چند ثانیه تا حذف soft-revoked (`>= 0`) |
| `expiredGraceSeconds` | int | grace بعد از `expires_at` قبل از واجد حذف (`>= 0`) |
| `batchSize` | int | سقف ردیف در هر batch؛ باید `> 0` |
| `dryRun` | bool | فقط شمارش؛ بدون DELETE/UPDATE |

**`metadata.execution_id` اجباری است.** بدون آن گزارش `FAILED` / `MISSING_EXECUTION_ID` می‌رود و sweep اجرا نمی‌شود.

```json
{
  "id": "msg_from_job_service",
  "action": "refresh-token-cleanup",
  "data": {
    "jobId": "user-auth-refresh-token-cleanup",
    "keepExpiredUnrevoked": 3,
    "replayTTLSeconds": 604800,
    "expiredGraceSeconds": 86400,
    "batchSize": 500,
    "dryRun": false
  },
  "timestamp": "2026-09-09T02:00:00Z",
  "metadata": {
    "execution_id": "exec-018f…"
  }
}
```

جزئیات sweep: [`REFRESH_TOKEN.md`](./REFRESH_TOKEN.md) §8.

---

## 6. `job.execution.reported`

**کار:** نتیجهٔ همان dispatch را به job-service برگرداند تا ledger از `DISPATCHED` خارج شود. گزارش بعد از هر پیام معتبر اجباری است (موفق، fail، timeout، skip).

**کی:** پایان handler cleanup. اگر publish شکست بخورد offset commit نمی‌شود تا retry شود.

**`data`:**

| فیلد | نوع | معنی |
|------|-----|------|
| `jobId` | string | همان `data.jobId` ورودی |
| `executionId` | string | همان `metadata.execution_id` |
| `status` | string | `SUCCEEDED` \| `FAILED` \| `TIMED_OUT` \| `SKIPPED` |
| `errorCode` | string | اختیاری؛ فقط روی مسیر غیرموفق |
| `errorMessage` | string | اختیاری |
| `result` | object | شمارنده‌های sweep (حتی در dry-run / fail) |

`metadata` علاوه بر `service` / `version` شامل `execution_id` است.

**`errorCode`های پایدار:**

`INVALID_PAYLOAD` · `OVERLAPPING_RUN` · `TOKEN_SWEEP_FAILED` · `FAMILY_SWEEP_FAILED` · `TIMEOUT` · `RUNNER_PANIC` · `MISSING_EXECUTION_ID`

**`result`:**

| فیلد | معنی |
|------|------|
| `dryRun` | آیا فقط شمارش بود |
| `deletedExpired` | حذف/شمارش expired+unrevoked beyond keep |
| `deletedSuperseded` | حذف/شمارش ردیف superseded بعد از retention |
| `deletedRevoked` | حذف/شمارش soft-revoked (بدون superseded) |
| `scrubbedSuccessors` | پاک‌کردن ciphertext successor |
| `deletedFamilies` | حذف family یتیم |
| `keptExpiredUnrevoked` | echo پارامتر keep |
| `activeWithoutFamily` | توکن فعال بدون family (coverage) |
| `batches` | تعداد حلقه |
| `durationMs` | مدت اجرا |

```json
{
  "id": "msg_1730000000000000004",
  "action": "job-execution-reported",
  "data": {
    "jobId": "user-auth-refresh-token-cleanup",
    "executionId": "exec-018f…",
    "status": "SUCCEEDED",
    "result": {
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
  },
  "timestamp": "2026-09-09T02:00:05Z",
  "metadata": {
    "service": "user-auth",
    "version": "1.0",
    "execution_id": "exec-018f…"
  }
}
```

روی `FAILED` فیلدهای `errorCode` و `errorMessage` هم در `data` می‌آیند.

---

## رفتار publish

رویدادهای دامنه (SMS، logout، user created، session logout) async هستند: `context.WithoutCancel` + timeout حدود ۱۰s. شکست آن‌ها HTTP را fail نمی‌کند.

گزارش job sync داخل consumer است؛ بدون گزارش موفق، offset جلو نمی‌رود.
