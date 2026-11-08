# User Auth Service — System Flows

> این سند ترتیب اجرای REST APIها و جریان کامل سیستم را توصیف می‌کند.
> با خواندن هر بخش باید بتوانید بفهمید **کدام کلاینت**، **در چه ترتیبی**، **کدام API** را صدا می‌زند و بعد از هر گام چه وضعیتی ایجاد می‌شود.
>
> قرارداد دقیق فیلدها و کدهای خطا: [`REST_API.md`](./REST_API.md)  
> معماری و ذخیره‌سازی: [`ARCHITECTURE.md`](./ARCHITECTURE.md)  
> Kafka topics و payload: [`KAFKA_TOPICS.md`](./KAFKA_TOPICS.md)

همه مسیرهای زیر (به‌جز health) زیر پیشوند هستند:

```text
/api/auth/v1
```

---

## 0. بازیگران (Actors)

| Actor | نقش |
|-------|-----|
| **Mobile App** | ورود با OTP، تأیید QR وب، logout موبایل، refresh با body |
| **Web Client** | ورود با QR، refresh/logout با cookie |
| **API Gateway** | روی routeهای محافظت‌شده access token را validate می‌کند و هدرهای `X-User-ID` / `X-User-Role` / `X-Device-ID` را تزریق می‌کند |
| **user-auth-service** | این سرویس — صدور session و مدیریت OTP/QR |
| **Kafka consumers** (خارجی) | دریافت رویداد SMS و `user.logged_out` / `user.created` |

```mermaid
flowchart LR
  Mobile[Mobile App]
  Web[Web Client]
  GW[API Gateway]
  Auth[user-auth-service]
  PG[(PostgreSQL)]
  RD[(Redis)]
  KF([Kafka])

  Mobile --> GW
  Web --> GW
  GW --> Auth
  Auth --> PG
  Auth --> RD
  Auth --> KF
```

---

## 1. نقشه کلی جریان‌ها

سیستم دو کانال ورود دارد و چند جریان جانبی مشترک:

| # | جریان | کانال | خروجی نهایی |
|---|--------|--------|-------------|
| A | ورود موبایل با OTP | Mobile | JWT در body (`user.mobile`) |
| B | ورود وب با QR Pairing | Web + Mobile | Cookieهای JWT (`user.web`) |
| C | تمدید توکن (Refresh) | Mobile یا Web | توکن/کوکی جدید |
| D | خروج کامل موبایل | Mobile | حذف همه sessionها — **روت HTTP فعلاً ثبت نشده** |
| E | خروج یک دستگاه | Mobile | حذف یک session غیرprimary |
| F | خروج وب | Web | حذف session همان device + پاک‌کردن cookie |
| G | Health | Ops | وضعیت سرویس |

رابطه بین جریان‌ها:

```mermaid
flowchart TD
  Start([کاربر تازه / بدون session])

  Start --> A[A: OTP Login - Mobile]
  Start --> B[B: QR Login - Web]

  A --> SessionM[Session موبایل فعال]
  B --> SessionW[Session وب فعال]

  SessionM --> C1[C: Refresh - body]
  SessionW --> C2[C: Refresh - cookie]

  SessionM --> E[E: Logout یک device]
  SessionM --> BApprove[B گام approve از موبایل]

  SessionW --> F[F: Web Logout]

  SessionM --> CheckUser[اختیاری: check-user]
```

---

## 2. جریان A — ورود موبایل با OTP

### هدف
کاربر با شماره موبایل ایران وارد اپ موبایل شود و جفت access/refresh بگیرد.

### پیش‌نیاز
- شماره به فرمت `+989XXXXXXXXX`
- دسترسی به SMS (از طریق Kafka)

### ترتیب فراخوانی API

| گام | ترتیب | Method + Path | چه کسی | ورودی کلیدی | خروجی کلیدی |
|-----|-------|---------------|--------|-------------|-------------|
| A1 | ۱ | `POST /otp/send` | Mobile | `{ contact }` | `{}` یا `{ remainSecond }` |
| A2 | ۲ | کاربر کد SMS را وارد می‌کند | — | — | — |
| A3 | ۳ | `POST /otp/verify` | Mobile | `{ contact, otpCode }` | `{ accessToken, refreshToken }` |

> `POST /check-user` **جزء اجباری ورود نیست**؛ اختیاری است و معمولاً بعد از داشتن session (با `X-User-ID`) برای چک وجود کاربر دیگر استفاده می‌شود.

### Sequence

```mermaid
sequenceDiagram
  autonumber
  actor User as کاربر
  participant App as Mobile App
  participant Auth as user-auth-service
  participant RD as Redis
  participant PG as PostgreSQL
  participant KF as Kafka

  User->>App: شماره موبایل را وارد می‌کند
  App->>Auth: POST /otp/send { contact }
  Auth->>RD: ذخیره OTP (یا خواندن TTL باقی‌مانده)
  alt OTP جدید ساخته شد
    Auth-->>KF: publish send-sms (async)
    Auth-->>App: 200 { data: {} }
    KF-->>User: پیامک کد
  else OTP از قبل فعال است
    Auth-->>App: 200 { data: { remainSecond } }
  end

  User->>App: وارد کردن otpCode
  App->>Auth: POST /otp/verify { contact, otpCode }

  Auth->>RD: VerifyOTP
  alt کاربر وجود دارد
    Auth->>PG: بارگذاری refresh tokenهای قبلی
    Auth->>PG: حذف sessionهای قبلی + user_devices
    Auth->>PG: revoke refresh_token_families
    Auth-->>KF: publish user.logged_out (async)
    Auth->>PG: Update users.updated_at
  else کاربر جدید
    Auth->>PG: Create user
    Auth-->>KF: publish user.created (async)
  end

  Auth->>PG: bind primary user_devices (server UUIDv7)
  Auth->>PG: Create refresh_token (hash + jti)
  Auth-->>RD: ClearOTP (async)
  Auth-->>App: 200 { accessToken, refreshToken }

  Note over App: از این به بعد access token<br/>را به Gateway می‌دهد
```

### تغییر وضعیت بعد از هر گام

| بعد از | وضعیت سیستم |
|--------|-------------|
| A1 موفق (OTP جدید) | OTP در Redis؛ SMS در صف |
| A1 با `remainSecond` | همان OTP قبلی هنوز معتبر است؛ SMS جدید برای کد تازه ارسال نشده |
| A3 موفق | کاربر در Postgres؛ session موبایل فعال؛ OTP پاک می‌شود؛ توکن‌های قبلی باطل |

### شاخه‌ها و خطاهای مهم مسیر

```text
otp/send
  ├─ contact نامعتبر          → 400  (پایان)
  ├─ خطای store غیر از exists → 409  (پایان)
  └─ OK / already-exists      → ادامه به verify

otp/verify
  ├─ validation / OTP غلط     → 400  (پایان؛ می‌تواند دوباره send بزند)
  └─ OK                       → Session موبایل
```

### بعد از ورود موفق — APIهای مجاز برای همین session

با access token موبایل (از طریق Gateway → هدرها):

1. `POST /qr/approve` — تأیید ورود وب  
2. `POST /devices/logout` — خروج از یک دستگاه غیرprimary  
3. `POST /check-user` — فقط نیاز به `X-User-ID`  
4. `POST /token/refresh` — با refresh در body  

---

## 3. جریان B — ورود وب با Secure QR

### هدف
کاربر وب بدون پسورد وارد شود: وب QR می‌سازد، موبایل (که قبلاً login شده) تأیید می‌کند، وب session می‌گیرد.

### پیش‌نیاز حیاتی
- روی **موبایل** باید از قبل جریان **A** کامل شده باشد (session با نقش `user.mobile`).
- وب و موبایل باید روی **یک `pairingToken` مشترک** کار کنند.
- `pairingToken` باید UUIDv7 باشد؛ `deviceId` را سرور می‌سازد و در پاسخ `/qr/complete` برمی‌گرداند (جزئیات فیلدها در `docs/REST_API.md`).

### ترتیب فراخوانی API (کامل)

| گام | ترتیب سراسری | کلاینت | Method + Path | وابستگی |
|-----|--------------|--------|---------------|---------|
| B0 | ۰ (اختیاری) | Web | `POST /qr/anon-token` | اختیاری برای لایه ناشناس وب |
| B1 | ۱ | Web | `POST /qr/request` | ساخت `pairingToken` با وضعیت `pending` |
| B2 | ۲…N | Web | `GET /qr/status?pairingToken=` | Poll تا `approved` یا `expired` |
| B3 | هم‌زمان با poll | Mobile | `POST /qr/approve` | نیاز به session موبایل (Gateway headers) |
| B4 | بعد از `approved` | Web | `POST /qr/complete` | وضعیت باید `approved` باشد |

ترتیب منطقی اجباری:

```text
(B0?) → B1 → (B2 poll) → B3 approve → (B2 می‌بیند approved) → B4 complete
```

`B3` باید **قبل از** `B4` و در حالی که توکن هنوز `pending` است انجام شود.

### Sequence

```mermaid
sequenceDiagram
  autonumber
  actor User as کاربر
  participant Web as Web Client
  participant Mob as Mobile App
  participant GW as API Gateway
  participant Auth as user-auth-service
  participant RD as Redis
  participant PG as PostgreSQL

  Note over Mob: فرض: موبایل از قبل با جریان A لاگین است

  opt اختیاری
    Web->>Auth: POST /qr/anon-token
    Auth->>RD: store anon token
    Auth-->>Web: { tokenPair }
  end

  Web->>Auth: POST /qr/request
  Auth->>RD: set QR state = pending
  Auth-->>Web: { pairingToken }
  Web->>User: نمایش QR / کد pairingToken

  loop Poll تا approved یا expired
    Web->>Auth: GET /qr/status?pairingToken=...
    Auth->>RD: get state
    Auth-->>Web: { status: pending|approved|expired }
  end

  User->>Mob: اسکن / وارد کردن pairingToken
  Mob->>GW: POST /qr/approve + Access Token
  GW->>Auth: همان درخواست + X-User-ID + X-User-Role=user.mobile
  Auth->>RD: get token (باید pending باشد)
  Auth->>PG: count user_devices where is_primary=false (باید count < auth.qr_max_secondary_devices)
  Auth->>RD: set status=approved, userId=...
  Auth-->>Mob: 200 { data: {} }

  Web->>Auth: GET /qr/status (دوباره)
  Auth-->>Web: { status: approved }

  Web->>Auth: POST /qr/complete { pairingToken }
  Auth->>RD: state باید approved باشد
  Auth->>PG: load user
  Auth->>PG: bind non-primary user_devices (server UUIDv7) + create refresh_token
  Auth->>RD: bootstrap allow (2h)
  Auth-->>RD: delete pairingToken (async)
  Auth-->>Web: 200 + Set-Cookie accessToken/refreshToken<br/>{ id, phoneNumber, deviceId }

  Note over Web: Session وب فعال است (user.web)
```

### ماشین وضعیت pairingToken

```mermaid
stateDiagram-v2
  [*] --> pending: POST /qr/request
  pending --> approved: POST /qr/approve
  pending --> expired: TTL تمام / حذف از Redis
  approved --> [*]: POST /qr/complete (حذف توکن)
  approved --> expired: TTL تمام قبل از complete
  expired --> [*]
```

| وضعیت | معنی برای کلاینت |
|--------|------------------|
| `pending` | وب باید poll کند؛ موبایل هنوز approve نکرده |
| `approved` | وب باید فوراً `/qr/complete` بزند |
| `expired` | باید از `/qr/request` دوباره شروع کند |

### تغییر وضعیت بعد از هر گام

| بعد از | وضعیت |
|--------|--------|
| B1 | Redis: `pending`، بدون userId |
| B3 | Redis: `approved` + userId موبایل |
| B4 | Cookie وب؛ refresh در DB؛ pairingToken حذف؛ bootstrap device برای ۲ ساعت |

### شاخه‌های شکست رایج

```text
approve
  ├─ بدون role موبایل     → 401
  ├─ توکن نیست / expire   → 400
  ├─ دیگر pending نیست    → 400
  ├─ secondaryCount >= auth.qr_max_secondary_devices → 400
  └─ OK

complete
  ├─ هنوز pending است     → 400
  ├─ expired / حذف شده    → 400
  └─ OK → کوکی‌ها ست می‌شوند (همیشه deviceId جدید سرور)
```

### نکته ترتیب با جریان A

```text
زمان‌بندی واقعی:

  [موبایل]  A1 send → A3 verify     ──► session موبایل
                                         │
  [وب]      B1 request → B2 poll ────────┤
                                         ▼
  [موبایل]  B3 approve  ◄────────────────┘
  [وب]      B2 می‌بیند approved → B4 complete
```

بدون تکمیل A، گام B3 ممکن نیست (Gateway / نقش `user.mobile` لازم است).

---

## 4. جریان C — تمدید توکن (Refresh)

### هدف
قبل از انقضای refresh (یا وقتی access منقضی شده)، جفت توکن جدید بگیرید بدون OTP/QR دوباره.

### دو زیرجریان (یک endpoint)

| زیرجریان | کلاینت | ترتیب API | نحوه ارسال refresh |
|----------|--------|-----------|---------------------|
| C-Mobile | Mobile | فقط `POST /token/refresh` | JSON body: `{ refreshToken }` |
| C-Web | Web | فقط `POST /token/refresh` | Cookie: `refreshToken` |

> اگر **هم body و هم cookie** باشند، **body برنده است** و کلاینت Mobile فرض می‌شود.

### ترتیب

فقط **یک** فراخوانی:

```text
1. POST /api/auth/v1/token/refresh
```

### Sequence (هر دو کلاینت)

```mermaid
sequenceDiagram
  autonumber
  participant Client as Mobile یا Web
  participant Auth as user-auth-service
  participant PG as PostgreSQL
  participant RD as Redis

  alt Mobile
    Client->>Auth: POST /token/refresh { refreshToken }
  else Web
    Client->>Auth: POST /token/refresh (Cookie: refreshToken)
  end

  Auth->>Auth: Parse JWT + چک platform/role
  Auth->>PG: tx: lock row by jti

  alt توکن active
    Auth->>PG: invalidate old + create new (new jti) + seal successor
    Auth->>RD: SET replay map old jti → new refresh (بعد از COMMIT)
    Auth->>Auth: issue new access (بعد از COMMIT)
  else توکن قبلاً rotate شده (داخل پنجره grace)
    Auth->>RD: GET replay cache (غیرمخرب)
    opt miss در Redis
      Auth->>PG: decrypt sealed successor
    end
    Auth-->>Client: همان جفت successor
  else خارج پنجره grace / نامعتبر / family revoked
    Auth-->>Client: 401 (+ کد دامنه؛ STALE غیرترمینال)
  end

  alt Mobile موفق
    Auth-->>Client: 200 { accessToken, refreshToken }
  else Web موفق
    Auth-->>Client: 200 + Set-Cookie جدید
  end
```

### کجا در چرخه عمر فراخوانی می‌شود؟

```text
Login (A یا B)
    │
    ▼
استفاده از access token
    │
    ├─ access نزدیک انقضا / 401 از Gateway
    │       │
    │       └──► C: /token/refresh ──► ادامه
    │
    └─ refresh هم مرد → باید دوباره Login (A یا B)
```

### Idempotency مهم

- Retry فوری با **همان refresh قدیمی** داخل پنجره grace → همان successor (موفق؛ Redis `GET` یا Postgres sealed).
- بعد از پنجره → **401** با `REFRESH_TOKEN_STALE` (`terminal: false`) — نه «logout Policy B».
- جزئیات کدها: [`REST_API.md`](./REST_API.md) §4.12 و [`REFRESH_TOKEN.md`](./REFRESH_TOKEN.md).

---

## 5. جریان E — خروج یک دستگاه (`/devices/logout`)

### هدف
فقط یک device مشخص (معمولاً وب یا دستگاه فرعی) را از حساب موبایل خارج کنید؛ **نه** خود session اصلی موبایل.

### پیش‌نیاز
- نقش `user.mobile`
- ردیف `user_devices` برای `(userId, deviceId)` باید وجود داشته باشد
- `is_primary` آن ردیف باید `false` باشد (primary قابل حذف از این API نیست)

### ترتیب API

| گام | Method + Path | Body |
|-----|---------------|------|
| ۱ | `POST /devices/logout` | `{ deviceId }` |

```text
مثال سناریو:
  1) کاربر با A روی موبایل login کرده
  2) با B یک وب را pair کرده (deviceId وب)
  3) از موبایل: POST /devices/logout { deviceId: "<web-device>" }
     → فقط وب خارج می‌شود؛ موبایل می‌ماند
```

---

## 6. جریان F — خروج وب (`/web/logout`)

### هدف
بستن session فعلی مرورگر.

### پیش‌نیاز
- هدر `X-User-ID` و `X-Device-ID` (از Gateway، پس از اعتبارسنجی access token)
- ردیف `user_devices` برای `(userId, deviceId)` باید وجود داشته باشد و `is_primary` آن `false` باشد

### ترتیب API

| گام | Method + Path | چه چیزی لازم است |
|-----|---------------|------------------|
| ۱ | `POST /web/logout` | `X-User-ID` + `X-Device-ID` |

```mermaid
sequenceDiagram
  participant Web as Web Client
  participant GW as API Gateway
  participant Auth as user-auth-service

  Web->>GW: POST /web/logout (cookies)
  GW->>Auth: + X-User-ID + X-Device-ID
  Auth->>Auth: cleanup refresh tokens for that device
  Auth-->>Web: 200 + Clear-Cookie access/refresh
```

### تفاوت با E

| جریان | دامنه خروج |
|-------|------------|
| E `/devices/logout` | یک device غیرprimary به انتخاب موبایل |
| F `/web/logout` | فقط همان session وبِ فعلی |

---

## 7. جریان اختیاری — `check-user`

### هدف
بررسی وجود کاربر برای یک شماره (معمولاً از کلاینت لاگین‌شده).

### ترتیب

| گام | Method + Path | نیاز |
|-----|---------------|------|
| ۱ | `POST /check-user` | `X-User-ID` + body `{ contact }` |

جایگاه در محصول: مستقل از A/B؛ روی مسیر ورود اجباری نیست.

```text
[دارای session] → POST /check-user → { exists: true|false }
```

---

## 9. جریان G — Health

```text
1. GET /health
```

برای readiness/liveness؛ مستقل از auth flows.

---

## 10. جدول «از این API به کدام API بعدی؟»

راهنمای سریع ترتیب پیشنهادی:

| API فعلی | معمولاً بعدی |
|----------|--------------|
| `POST /otp/send` | `POST /otp/verify` |
| `POST /otp/verify` | استفاده از access / یا بعداً `POST /token/refresh` / یا `POST /qr/approve` |
| `POST /qr/anon-token` | `POST /qr/request` (اختیاری قبلش) |
| `POST /qr/request` | `GET /qr/status` (poll) و هم‌زمان آماده بودن موبایل برای approve |
| `GET /qr/status` = `pending` | ادامه poll یا انتظار برای `POST /qr/approve` |
| `POST /qr/approve` | وب: `GET /qr/status` سپس `POST /qr/complete` |
| `GET /qr/status` = `approved` | `POST /qr/complete` |
| `GET /qr/status` = `expired` | `POST /qr/request` (شروع دوباره) |
| `POST /qr/complete` | استفاده وب با cookie / بعداً `POST /token/refresh` یا `POST /web/logout` |
| `POST /token/refresh` | ادامه کار با توکن جدید |
| `POST /devices/logout` | موبایل همچنان لاگین است |
| `POST /web/logout` | برای ورود دوباره وب: جریان B از `/qr/request` |

---

## 11. سناریوی end-to-end نمونه (یک داستان کامل)

فرض: کاربر اول روی موبایل وارد می‌شود، بعد وب را pair می‌کند، بعد توکن‌ها را refresh می‌کند، در نهایت خارج می‌شود.

```text
── فاز ۱: ورود موبایل (جریان A) ──────────────────────────
 1. Mobile  POST /otp/send
 2. Mobile  POST /otp/verify
    ✔ access+refresh موبایل

── فاز ۲: ورود وب با QR (جریان B) ────────────────────────
 3. Web     POST /qr/request
 4. Web     GET  /qr/status          (pending)
 5. Mobile  POST /qr/approve         (با access موبایل)
 6. Web     GET  /qr/status          (approved)
 7. Web     POST /qr/complete
    ✔ کوکی‌های وب

── فاز ۳: کار عادی + refresh (جریان C) ───────────────────
 8. Mobile  POST /token/refresh      (body)
 9. Web     POST /token/refresh      (cookie)

── فاز ۴: خروج انتخابی ───────────────────────────────────
10. Mobile  POST /devices/logout     (قطع فقط وب)
    یا
10. Web     POST /web/logout         (خروج خود وب)
```

```mermaid
flowchart TD
  A1[1 otp/send] --> A3[2 otp/verify]
  A3 --> B1[3 qr/request]
  B1 --> B2a[4 qr/status pending]
  B2a --> B3[5 qr/approve]
  B3 --> B2b[6 qr/status approved]
  B2b --> B4[7 qr/complete]
  B4 --> C1[8 refresh mobile]
  B4 --> C2[9 refresh web]
  C1 --> Out{خروج؟}
  C2 --> Out
  Out -->|دستگاه وب| E[devices/logout]
  Out -->|خود وب| F[web/logout]
```

---

## 12. چک‌لیست پیاده‌سازی کلاینت

### Mobile App حداقل‌ها
1. پیاده‌سازی A: `otp/send` → `otp/verify`
2. ذخیره امن `accessToken` + `refreshToken`
3. قبل از انقضای access: C با body
4. برای pairing وب: `qr/approve`
5. خروج یک دستگاه غیرprimary: `devices/logout`

### Web Client حداقل‌ها
1. پیاده‌سازی B: `qr/request` → poll `qr/status` → بعد از approve، `qr/complete`
2. اتکا به cookie (نه ذخیره دستی JWT در JS اگر SameSite/HttpOnly رعایت شود)
3. Refresh با cookie روی `/token/refresh`
4. خروج با `/web/logout`

### Gateway حداقل‌ها
1. Validate access token
2. Strip و سپس inject کردن `X-User-ID` / `X-User-Role` / `X-Device-ID`
3. Forward cookieهای وب برای `/token/refresh` و `/web/logout`

---

## 13. ارجاعات

| سند | محتوا |
|-----|--------|
| [`REST_API.md`](./REST_API.md) | فیلدها، regex، status code، side effect هر endpoint |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | لایه‌ها، Redis keys، سیاست refresh |
| [`KAFKA_TOPICS.md`](./KAFKA_TOPICS.md) | نام topic، جهت produce/consume، action، شکل `data` |
| [`REFRESH_TOKEN.md`](./REFRESH_TOKEN.md) | اجرای کامل lifecycle refresh: چرخش، replay، cleanup job |
