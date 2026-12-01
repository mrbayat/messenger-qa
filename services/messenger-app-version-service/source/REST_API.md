# REST API Documentation — messenger-app-version-service

> **Single Source of Truth** برای تمام REST APIهای این سرویس.
> هدف: یک developer بتواند فقط با خواندن این سند — بدون مراجعه به source code — هر API را فراخوانی کند، ورودی/خروجی و همهٔ خطاها را بشناسد، و Flow و Side Effectهای آن را بفهمد.
>
> - نسخهٔ API: `v1` · نسخهٔ سرویس در کد ثابت نیست؛ از کلید Vault `OTEL_SERVICE_VERSION` خوانده می‌شود
> - مبنای کد: کامیت `76cace7`
> - سند مکمل (معماری داخلی، لایه‌ها، مدل داده): [`ARCHITECTURE.md`](./ARCHITECTURE.md)

## فهرست

- [بخش A — قواعد عمومی](#بخش-a--قواعد-عمومی-global-conventions)
  - [A.1 Base URL و نسخه‌بندی](#a1-base-url-و-نسخهبندی)
  - [A.2 Content-Type و کدگذاری](#a2-content-type-و-کدگذاری)
  - [A.3 کنوانسیون نام‌گذاری](#a3-کنوانسیون-نامگذاری)
  - [A.4 هدرهای عمومی](#a4-هدرهای-عمومی)
  - [A.5 مدل احراز هویت و دسترسی](#a5-مدل-احراز-هویت-و-دسترسی)
  - [A.6 سیاست بدنهٔ پاسخ خطا (مهم)](#a6-سیاست-بدنهٔ-پاسخ-خطا-مهم)
  - [A.7 جدول جامع خطاها](#a7-جدول-جامع-خطاها)
  - [A.8 مهلت‌های زمانی (Timeouts)](#a8-مهلتهای-زمانی-timeouts)
  - [A.9 Rate Limiting و Throttling](#a9-rate-limiting-و-throttling)
  - [A.10 خلاصهٔ Idempotency و Retry](#a10-خلاصهٔ-idempotency-و-retry)
  - [A.11 انواع داده و Enumها](#a11-انواع-داده-و-enumها)
  - [A.12 فهرست اندپوینت‌ها](#a12-فهرست-اندپوینتها)
- [بخش B — مستندات اندپوینت‌ها](#بخش-b--مستندات-اندپوینتها)
  - [API-1 · GET /health](#api-1--get-health)
  - [API-2 · POST /api/app-version/v1/releases](#api-2--post-apiapp-versionv1releases)
  - [API-3 · GET /api/app-version/v1/releases](#api-3--get-apiapp-versionv1releases)
  - [API-4 · GET /api/app-version/v1/releases/{id}](#api-4--get-apiapp-versionv1releasesid)
  - [API-5 · PATCH /api/app-version/v1/releases/{id}/inactivate](#api-5--patch-apiapp-versionv1releasesidinactivate)
  - [API-6 · GET /api/app-version/v1/client/check-update](#api-6--get-apiapp-versionv1clientcheck-update)
- [بخش C — پیوست‌ها](#بخش-c--پیوستها)

---

# بخش A — قواعد عمومی (Global Conventions)

## A.1 Base URL و نسخه‌بندی

| مورد | مقدار |
|---|---|
| Base path اندپوینت‌های کاری | `/api/app-version/v1` |
| Base path اندپوینت عملیاتی | `/` (فقط `/health`) |
| نسخه‌بندی | در مسیر (`/v1`)؛ هیچ نسخه‌بندی مبتنی بر هدر یا media type وجود ندارد |
| پورت داخلی | کلید YAML `server.internal_port` (bind روی همهٔ اینترفیس‌ها: `:<port>`)؛ در `config.develop.yaml` و `config.qa.yaml` برابر `80`، در `config.local.yaml` برابر `8072` |
| TLS | **در سرویس خاتمه نمی‌یابد.** TLS باید در Gateway/Reverse Proxy خاتمه یابد |

مثال آدرس کامل: `https://api.example.com/api/app-version/v1/releases`

> ⚠️ متد اشتباه روی یک مسیر معتبر (مثلاً `DELETE /api/app-version/v1/releases`) به‌جای `405 Method Not Allowed`، **`404`** برمی‌گرداند؛ چون `HandleMethodNotAllowed` در Gin فعال نشده است. پاسخ مسیر ناشناخته یک `404` با بدنهٔ متنی `404 page not found` است (تنها استثنای قاعدهٔ «بدنهٔ خطا همیشه خالی است»، چون از هندلر پیش‌فرض فریم‌ورک می‌آید).

## A.2 Content-Type و کدگذاری

| جهت | مقدار |
|---|---|
| Request (فقط `POST /releases`) | `application/json` — بدنه با UTF-8 |
| Response موفق دارای بدنه | `application/json; charset=utf-8` |
| Response موفق بدون بدنه (`/health`) | بدون `Content-Type`، `Content-Length: 0` |
| Response خطا | بدون `Content-Type`، بدنهٔ خالی (به A.6 مراجعه کنید) |
| زمان‌ها | همه `RFC3339` با ناحیهٔ زمانی **UTC** (پسوند `Z`) |
| اعداد | JSON number؛ `fileSizeBytes` می‌تواند تا محدودهٔ `int64` باشد |

سایر متدهای HTTP (`PATCH`) بدنه نمی‌گیرند. اگر `POST /releases` بدون `Content-Type` بیاید، همچنان پردازش می‌شود (decode مستقیم از `Request.Body` انجام می‌شود و به هدر تکیه نمی‌کند)، اما ارسال `application/json` قویاً توصیه می‌شود.

## A.3 کنوانسیون نام‌گذاری

قاعدهٔ پروژه (عمدی و در کد مستند شده):

| محل | سبک | مثال |
|---|---|---|
| فیلدهای بدنهٔ JSON (درخواست و پاسخ) | `camelCase` | `versionCode`, `minSupportedCode`, `apkSignatureSha256` |
| Query parameters | `snake_case` | `page_size`, `version_name`, `version_code` |
| Path parameters | `snake_case`/تک‌کلمه | `id` |
| هدرها | `X-Pascal-Case` | `X-App-Version-Code` |

> نام هدرها در HTTP **حساس به حروف بزرگ/کوچک نیست**؛ پس `x-platform-id` هم می‌پذیرد. اما مقادیر (مثل `Android`) **حساس** هستند.

## A.4 هدرهای عمومی

### هدرهای درخواست

| هدر | الزام | دامنهٔ اثر | توضیح |
|---|---|---|---|
| `Authorization: Basic <base64>` | الزامی | فقط گروه ادمین | اعتبارنامهٔ HTTP Basic (A.5) |
| `X-User-ID` | الزامی | فقط گروه کلاینت | شناسهٔ کاربر؛ فقط *وجود* آن بررسی می‌شود |
| `X-Device-ID` | الزامی | فقط گروه کلاینت | شناسهٔ دستگاه؛ فقط *وجود* آن بررسی می‌شود |
| `X-Platform-Id` | الزامی | فقط گروه کلاینت | پلتفرم؛ باید `Android` یا `IOS` باشد |
| `X-App-Version-Code` | الزامی | فقط گروه کلاینت | `versionCode` فعلی کلاینت؛ عدد صحیح |
| `X-Request-Id` | اختیاری | همهٔ اندپوینت‌ها | شناسهٔ ردگیری؛ اگر نفرستید سرویس تولید می‌کند |
| `Content-Type: application/json` | توصیه‌شده | `POST /releases` | |

### هدرهای پاسخ

| هدر | حضور | توضیح |
|---|---|---|
| `X-Request-Id` | **همیشه** (حتی در ۴۰۴ و ۵۰۰) | همان مقدار ارسالی، یا مقدار تولیدشده با الگوی `req_[0-9a-f]{8}` |
| `Content-Type: application/json; charset=utf-8` | فقط پاسخ‌های دارای بدنه | |
| `WWW-Authenticate: Basic realm="Update Service Admin"` | فقط `401` گروه ادمین | چالش Basic Auth |

`X-Request-Id` را در همهٔ لاگ‌های سمت کلاینت ثبت کنید؛ کلیدِ اصلی برای پیگیری یک درخواست در لاگ و trace سرور است.

## A.5 مدل احراز هویت و دسترسی

سرویس **دو رژیم امنیتی مستقل** دارد. هیچ JWT، OAuth، API Key یا سیستم نقش‌محورِ چندسطحی وجود ندارد.

### رژیم ۱ — گروه ادمین (`/api/app-version/v1/*` به‌جز `/client/*`)

| مورد | مقدار |
|---|---|
| Authentication Method | **HTTP Basic Authentication** (RFC 7617) |
| Credential | `Authorization: Basic base64(username:password)` |
| منبع اعتبارنامه | کلیدهای `ADMIN_USERNAME` و `ADMIN_PASSWORD_HASH` در مسیر Vault مختص سرویس (`self/admin`)؛ یک‌بار در راه‌اندازی خوانده می‌شوند (در `APP_ENV=local` از متغیر محیطی هم‌نام) |
| ذخیرهٔ رمز | فقط هش **bcrypt**؛ plaintext هرگز ذخیره نمی‌شود |
| Realm | `Update Service Admin` |
| مدل نقش‌ها | **تک‌نقشی.** یک نقش واحد به‌نام «ادمین» وجود دارد؛ هیچ scope، permission یا سطح‌بندی دیگری پیاده نشده است |
| تعداد کاربر | **یک** کاربر (تک اعتبارنامهٔ سراسری) |
| رفتار در نبود/نامعتبری اعتبارنامه | `401` با بدنهٔ خالی + هدر `WWW-Authenticate` |
| تمایز «کاربر ناشناس» از «رمز غلط» | **وجود ندارد** — هر دو `401` یکسان می‌گیرند (عمدی، برای جلوگیری از افشای اطلاعات) |

جزئیات پیاده‌سازی مرتبط با امنیت:

- نام کاربری با `subtle.ConstantTimeCompare` مقایسه می‌شود.
- برای نام کاربریِ ناشناس هم یک عملیات bcrypt روی هشِ ساختگی اجرا می‌شود تا زمان پاسخ تقریباً یکسان بماند (ضد timing oracle).
- اعتبارنامه در **هر** درخواست ارسال می‌شود ⇒ استفاده روی HTTP ساده ممنوع است.

ساخت هش برای مقدار `ADMIN_PASSWORD_HASH` (که در Vault ذخیره می‌شود):

```bash
htpasswd -bnBC 10 "" 'your-password' | tr -d ':\n' | sed 's/^\$2y/\$2a/'
```

نمونهٔ ساخت هدر:

```bash
printf 'admin:my-password' | base64
# YWRtaW46bXktcGFzc3dvcmQ=
```

### رژیم ۲ — گروه کلاینت (`/api/app-version/v1/client/*`)

| مورد | مقدار |
|---|---|
| Authentication Method | **هیچ احراز هویت واقعی‌ای انجام نمی‌شود** |
| مکانیزم | صرفاً بررسی *وجود و غیرخالی بودن* چهار هدر: `X-User-ID`, `X-Device-ID`, `X-Platform-Id`, `X-App-Version-Code` |
| اعتبارسنجی محتوای هدرها | فقط `X-App-Version-Code` (عددی بودن). مقدار `X-User-ID` و `X-Device-ID` هرگز بررسی یا استفاده نمی‌شود |
| مسئولیت احراز هویت | **Gateway**: باید توکن کاربر را اعتبارسنجی کرده و این هدرها را تزریق/بازنویسی کند |
| رفتار در نبود هدر | `401` با بدنهٔ خالی، **بدون** هدر `WWW-Authenticate` |
| نقش/Permission | ندارد |

> 🔐 **هشدار امنیتی:** اگر این سرویس مستقیماً در معرض اینترنت قرار گیرد، هر کسی می‌تواند با ارسال چهار هدر دلخواه به `check-update` دسترسی بگیرد. گیت‌وی باید هدرهای ورودی کلاینت را **بازنویسی (override)** کند، نه صرفاً عبور دهد.

### `/health`

بدون احراز هویت، برای probe‌های orchestrator و load balancer. نباید در معرض عمومی باشد.

### ماتریس دسترسی

| اندپوینت | ناشناس | کلاینت (با ۴ هدر) | ادمین (Basic Auth) |
|---|---|---|---|
| `GET /health` | ✅ | ✅ | ✅ |
| `POST /releases` | ❌ 401 | ❌ 401 | ✅ |
| `GET /releases` | ❌ 401 | ❌ 401 | ✅ |
| `GET /releases/{id}` | ❌ 401 | ❌ 401 | ✅ |
| `PATCH /releases/{id}/inactivate` | ❌ 401 | ❌ 401 | ✅ |
| `GET /client/check-update` | ❌ 401 | ✅ | ❌ 401 (هدرهای کلاینت را ندارد) |

نکتهٔ مهم: گروه کلاینت زیرمجموعهٔ گروه ادمین **نیست**؛ دو گروه مستقل با میدل‌ورهای متفاوت‌اند. ادمین با Basic Auth به `check-update` دسترسی ندارد مگر چهار هدر کلاینت را هم بفرستد، و برعکس.

## A.6 سیاست بدنهٔ پاسخ خطا (مهم)

این مهم‌ترین نکتهٔ قراردادی این API است و باید پیش از پیاده‌سازی کلاینت درک شود:

> **تمام پاسخ‌های خطا (4xx و 5xx) بدنهٔ کاملاً خالی دارند.**
> هیچ JSON، هیچ پیام، هیچ کد خطای اپلیکیشنی، و هیچ جزئیات فیلدی به کلاینت برنمی‌گردد. تنها اطلاعات قابل استفاده **HTTP Status Code** است.

پیاده‌سازی: `c.AbortWithStatus(status)` بدون نوشتن بدنه.

پیامدها برای کلاینت:

| موضوع | نتیجه |
|---|---|
| **Application Error Code** | **وجود ندارد.** در همهٔ جداول این سند این ستون `—` است. |
| **Error Message** | به کلاینت برنمی‌گردد. |
| تشخیص «کدام فیلد نامعتبر بود» | از پاسخ **ممکن نیست**. باید لاگ سرور را با `X-Request-Id` بررسی کنید. |
| نمایش خطا به کاربر نهایی | کلاینت باید پیام‌های خودش را بر اساس status code بسازد. |
| اشکال‌زدایی | با `X-Request-Id` + لاگ سرور. جزئیات کامل (شامل نقشهٔ `field -> message`) در سطح `warn` برای 4xx و `error` برای 5xx لاگ می‌شود. |

نمونهٔ لاگ سرور برای یک `400` (فقط سمت سرور دیده می‌شود):

```text
request rejected: POST /api/app-version/v1/releases -> 400: validation failed:
map[artifact.sha256:must be 64 hexadecimal characters versionCode:must be a positive integer]
```

استثنا: مسیر ناشناخته (`404` هندلر پیش‌فرض Gin) بدنهٔ متنی `404 page not found` دارد.

## A.7 جدول جامع خطاها

جدول سراسری؛ در هر اندپوینت، زیرمجموعهٔ مربوط به خودش دوباره و با جزئیات آمده است.

| HTTP Status | App Error Code | پیام به کلاینت | معنا | شرایط ایجاد |
|---|---|---|---|---|
| `400 Bad Request` | — | *(خالی)* | خطای اعتبارسنجی ورودی | JSON نامعتبر (syntax error)؛ فیلد ناشناخته در بدنه؛ دادهٔ اضافی پس از مقدار JSON؛ نوع اشتباه یک فیلد؛ نقض هر قاعدهٔ اعتبارسنجی فیلدی؛ `id` مسیر یک UUID معتبر نیست؛ query parameter نامعتبر؛ `X-App-Version-Code` غیرعددی یا `<= 1` |
| `401 Unauthorized` | — | *(خالی)* | احراز هویت ناموفق | نبود/بدشکلی هدر `Authorization`؛ اسکیم غیر Basic؛ base64 نامعتبر؛ نبود `:` در اعتبارنامه؛ نام کاربری ناشناس؛ رمز غلط؛ username یا password خالی — **یا** در گروه کلاینت: نبود/خالی بودن هر یک از چهار هدر |
| `404 Not Found` | — | *(خالی)* | منبع یافت نشد | `id` معتبر است اما رکوردی در `app_releases` وجود ندارد |
| `404 Not Found` | — | `404 page not found` | مسیر یا متد ناشناخته | مسیر ثبت‌نشده، یا متد نادرست روی مسیر موجود (چون 405 فعال نیست) |
| `409 Conflict` | — | *(خالی)* | تضاد یگانگی | نقض `UNIQUE (platform, version_code)` — یعنی برای همان پلتفرم، انتشاری با همان `versionCode` از قبل وجود دارد |
| `500 Internal Server Error` | — | *(خالی)* | خطای داخلی | خطای پایگاه داده؛ شکست/rollback تراکنش؛ panic (توسط middleware گرفته می‌شود)؛ هر خطای نگاشت‌نشده. **همچنین** خطاهای اعتبارسنجی دامنه که از DTO رد شده باشند (به C.5 مراجعه کنید) |
| `503 Service Unavailable` | — | *(خالی)* | ناسالم بودن سرویس | فقط `/health`: شکست `Ping` روی استخر Primary یا Replica |

خطاهایی که **تولید نمی‌شوند** (برای پرهیز از پیاده‌سازی اشتباه در کلاینت):

| Status | وضعیت |
|---|---|
| `403 Forbidden` | هرگز؛ مدل نقش چندسطحی وجود ندارد و همهٔ ردهای دسترسی `401` هستند |
| `405 Method Not Allowed` | هرگز؛ به `404` تبدیل می‌شود |
| `413`, `415`, `422`, `429` | هرگز؛ محدودیت حجم بدنه، بررسی media type، ۴۲۲ و rate limit پیاده نشده‌اند |
| `408 Request Timeout` | هرگز به‌صورت صریح؛ سرریز مهلت به قطع اتصال یا `500` منتهی می‌شود |

## A.8 مهلت‌های زمانی (Timeouts)

مقادیر از فایل YAML محیط (`config/config.{APP_ENV}.yaml`) خوانده می‌شوند؛ هیچ پیش‌فرضی در کد وجود ندارد و نبودِ هر کلید ⇒ سرویس بالا نمی‌آید. ستون «مقدار» همان مقداری است که در هر سه فایل `develop`/`qa`/`local` ثبت شده است.

| مهلت | کلید YAML | مقدار | اثر بر کلاینت |
|---|---|---|---|
| خواندن درخواست | `server.read_timeout` | `15s` | ارسال کندِ بدنه ⇒ قطع اتصال |
| نوشتن پاسخ | `server.write_timeout` | `15s` | پاسخی که تا این سقف نوشته نشود ⇒ قطع اتصال |
| Idle (keep-alive) | `server.idle_timeout` | `60s` | اتصال بی‌استفاده بسته می‌شود |
| کوئری پایگاه داده | `postgres.default_query_timeout` | `5s` | **در مسیرهای فعلی اعمال نمی‌شود** (پایین را ببینید) |
| تراکنش | `postgres.default_transaction_timeout` | `15s` | فقط `POST /releases` ⇒ `500` |
| Ping سلامت | `server.health_check_timeout` | `2s` | `/health` ⇒ `503` |
| خاموشی تدریجی | `server.shutdown_timeout` | `30s` | درخواست‌های در جریان تا این سقف تکمیل می‌شوند |

نکتهٔ مهم: مهلت تراکنش **هرگز deadline خودِ درخواست را تمدید نمی‌کند**؛ اگر context درخواست زودتر لغو شود (مثلاً با قطع اتصال کلاینت)، کوئری هم لغو می‌شود.

نکتهٔ مهم دوم: `postgres.default_query_timeout` فقط در متدهای `DB.Exec/Query/QueryRow` اعمال می‌شود که هیچ مسیر فعلی از آن‌ها استفاده نمی‌کند؛ repositoryهای خواندنی (و `UPDATE` غیرفعال‌سازی) مستقیماً روی استخر Replica اجرا می‌شوند. بنابراین برای `GET /releases`، `GET /releases/{id}`، `PATCH .../inactivate` و `check-update` هیچ مهلت سمت سرور روی کوئری وجود ندارد و تنها لغو context درخواست اثر دارد (`ARCHITECTURE.md`، TD-5).

توصیهٔ کلاینت: مهلت سمت خود را روی `20s` تنظیم کنید (بالاتر از سقف عملی سرور) و برای `check-update` مقدار کمتری مثل `5s` با عقب‌نشینی به «رفتار پیش‌فرض offline» در نظر بگیرید.

## A.9 Rate Limiting و Throttling

| مورد | وضعیت |
|---|---|
| Rate limiting در سرویس | **پیاده نشده** |
| هدرهای `X-RateLimit-*` / `Retry-After` | هرگز فرستاده نمی‌شوند |
| `429 Too Many Requests` | هرگز تولید نمی‌شود |
| محدودیت حجم بدنه | **پیاده نشده** (بدنهٔ بزرگ فقط با مهلت خواندن محدود می‌شود) |
| محافظت مؤثر موجود | استخر اتصال پایگاه داده (`postgres.{primary,replica}.max_conns`؛ در YAMLهای فعلی Primary `15`، Replica `25`) و استخر Redis (`redis.pool_size`؛ `50`) — یعنی زیر فشار زیاد، درخواست‌ها منتظر اتصال می‌مانند و در سرریز مهلت `500` می‌گیرند |

اعمال rate limit و محدودیت حجم بدنه **وظیفهٔ Gateway** است. برای `check-update` (پرترافیک‌ترین اندپوینت) محدودسازی به‌ازای `X-Device-ID` توصیه می‌شود.

## A.10 خلاصهٔ Idempotency و Retry

| اندپوینت | متد | Idempotent | امن برای retry خودکار | توضیح |
|---|---|---|---|---|
| `GET /health` | GET | ✅ | ✅ | فقط خواندن |
| `POST /releases` | POST | ❌ | ⚠️ مشروط | تلاش دوم با همان بدنه ⇒ `409` (به‌لطف `UNIQUE(platform, versionCode)`)، پس داده دوباره ساخته نمی‌شود. اما اگر `versionCode` را تغییر دهید یک منبع جدید ساخته می‌شود |
| `GET /releases` | GET | ✅ | ✅ | |
| `GET /releases/{id}` | GET | ✅ | ✅ | |
| `PATCH /{id}/inactivate` | PATCH | ✅ | ✅ | اجرای مکرر همیشه `status = inactiva` و `200` می‌دهد (فقط `updated_at` تازه می‌شود) |
| `GET /client/check-update` | GET | ✅ | ✅ | |

- **هیچ هدر `Idempotency-Key`ای پشتیبانی نمی‌شود.**
- سرویس هیچ retry داخلی روی پایگاه داده انجام نمی‌دهد. تنها retry داخلی، `redis.max_retries` (در YAMLهای فعلی `3`) روی عملیات Redis است که برای کلاینت نامرئی است.
- برای `500` روی `POST /releases`: چون کل نوشتن در یک تراکنش است، شکست به معنای rollback کامل است. retry ایمن است؛ اگر پاسخ دوم `409` بود یعنی تلاش اول در واقع موفق شده بوده.

## A.11 انواع داده و Enumها

### Enumها

| Enum | مقادیر مجاز | حساس به حروف | محل استفاده |
|---|---|---|---|
| `Platform` | `Android`, `IOS` | **بله** (`android` و `ios` نامعتبرند) | فیلد `platform`، هدر `X-Platform-Id` |
| `Status` | `active`, `deprecated`, `inactiva` | **بله** (همه حروف کوچک) | فیلد `status`، query `status` |

> ⚠️ املای `inactiva` **عمدی** است (نه `inactive`). یک الزام محصول است و در کد نیز صریحاً علامت‌گذاری شده. کلاینت باید دقیقاً همین رشته را بفرستد و انتظار داشته باشد.

معناى وضعیت‌ها از دید API:

| مقدار | معنا | اثر روی `check-update` |
|---|---|---|
| `active` | منتشرشده و در دسترس کلاینت‌ها | **تنها** وضعیتی که دیده می‌شود |
| `deprecated` | از رده خارج (منطقی) | نامرئی — دقیقاً مثل `inactiva` رفتار می‌کند |
| `inactiva` | غیرفعال / پیش‌نویس | نامرئی |

### انواع پایه

| نوع | نمایش JSON | محدوده/فرمت |
|---|---|---|
| UUID | string | `RFC 4122` نسخهٔ ۴، ۳۶ کاراکتر با خط تیره |
| Timestamp | string | `RFC3339`، همیشه UTC با پسوند `Z`، مثال `2026-08-08T10:00:00Z` |
| SHA-256 | string | دقیقاً ۶۴ کاراکتر هگز؛ در پاسخ همیشه **حروف کوچک** |
| Version code | number (int32) | در پایگاه داده `INTEGER` ⇒ سقف `2147483647`. این سقف در لایهٔ اعتبارسنجی بررسی **نمی‌شود**؛ مقدار بزرگ‌تر در `POST /releases` هنگام نوشتن در پایگاه داده خطا می‌دهد و به‌عنوان خطای نگاشت‌نشده `500` برمی‌گردد (نه `400`). در هدر `X-App-Version-Code` هیچ سقفی اعمال نمی‌شود (فقط مقایسه در حافظه انجام می‌شود) |
| File size | number (int64) | `BIGINT` |
| Locale | string | حداکثر ۱۰ کاراکتر؛ هیچ فهرست بستهٔ مجازی وجود ندارد (هر رشته‌ای پذیرفته می‌شود) |

نکتهٔ ظریف در محدودیت طول: بررسی طول در سرویس بر حسب **بایت** انجام می‌شود (`len()` در Go)، در حالی که ستون پایگاه داده بر حسب **کاراکتر** است (`VARCHAR(50)`). یعنی برای `versionName` فارسی، سقف عملی حدود ۲۵ کاراکتر است. در عمل `versionName` باید ASCII باشد (مثل `1.4.2`).

## A.12 فهرست اندپوینت‌ها

| # | Method | Endpoint | مخاطب | Auth | خلاصه |
|---|---|---|---|---|---|
| [API-1](#api-1--get-health) | `GET` | `/health` | Infra | ندارد | بررسی سلامت سرویس و پایگاه داده |
| [API-2](#api-2--post-apiapp-versionv1releases) | `POST` | `/api/app-version/v1/releases` | Admin | Basic | ثبت انتشار جدید + آرتیفکت + یادداشت‌ها |
| [API-3](#api-3--get-apiapp-versionv1releases) | `GET` | `/api/app-version/v1/releases` | Admin | Basic | فهرست انتشارها با فیلتر و صفحه‌بندی |
| [API-4](#api-4--get-apiapp-versionv1releasesid) | `GET` | `/api/app-version/v1/releases/{id}` | Admin | Basic | جزئیات کامل یک انتشار |
| [API-5](#api-5--patch-apiapp-versionv1releasesidinactivate) | `PATCH` | `/api/app-version/v1/releases/{id}/inactivate` | Admin | Basic | غیرفعال‌سازی انتشار |
| [API-6](#api-6--get-apiapp-versionv1clientcheck-update) | `GET` | `/api/app-version/v1/client/check-update` | Client | هدرها | تصمیم به‌روزرسانی برای اپ موبایل |


# بخش B — مستندات اندپوینت‌ها

هر اندپوینت با ساختار یکسان مستند شده است:

1. API Specification
2. Request
3. Response
4. Error Handling
5. Business Flow
6. Behavioral Requirements
7. Authentication & Authorization
8. State Prerequisites
9. Side Effects

---

## API-1 · `GET /health`

### 1. API Specification

| مورد | مقدار |
|---|---|
| HTTP Method | `GET` |
| Endpoint / URL | `/health` |
| API Description | بررسی سلامت عملیاتی سرویس. هر دو استخر PostgreSQL (Primary و Replica) را با مهلت محدود ping می‌کند. **Redis را بررسی نمی‌کند.** در `devops/docker-compose.yml` به‌عنوان healthcheck کانتینر استفاده می‌شود. |
| Required Headers | ندارد |
| Content-Type | ندارد (بدون بدنه) |
| Authentication Requirements | **ندارد** |
| Required Roles / Permissions | ندارد |

### 2. Request

بدنه و query parameter ندارد. هیچ فیلد ورودی‌ای وجود ندارد.

#### نمونه Request

```http
GET /health HTTP/1.1
Host: api.example.com
X-Request-Id: probe-001
```

```bash
curl -i https://api.example.com/health
```

### 3. Response

| HTTP Status | بدنه | معنا |
|---|---|---|
| `200 OK` | خالی | سرویس سالم است (هر دو استخر پاسخ دادند) |
| `503 Service Unavailable` | خالی | حداقل یکی از استخرها پاسخ نداد / مهلت تمام شد |

فیلد Response وجود ندارد (بدنه همیشه خالی است).

#### Success Response

```http
HTTP/1.1 200 OK
X-Request-Id: probe-001
Content-Length: 0
```

#### Error Response

```http
HTTP/1.1 503 Service Unavailable
X-Request-Id: probe-001
Content-Length: 0
```

### 4. Error Handling

| HTTP Status | App Error Code | Error Message | Error Description | شرایط |
|---|---|---|---|---|
| `503` | — | *(خالی)* | سرویس ناسالم | `Ping` روی Primary یا Replica شکست بخورد، یا مهلت `server.health_check_timeout` (در YAMLهای فعلی `2s`) تمام شود |
| `500` | — | *(خالی)* | panic غیرمنتظره | فقط در صورت panic داخل هندلر (نادر) |

### 5. Business Flow

```mermaid
sequenceDiagram
    participant LB as Load Balancer / K8s
    participant MW as Middlewares
    participant H as Health Handler
    participant PG as PostgreSQL<br/>Primary + Replica

    LB->>MW: GET /health
    MW->>MW: Correlation, Recovery, Logging, OtelRoute
    MW->>H: Handle
    H->>H: context.WithTimeout(server.health_check_timeout)
    H->>PG: Ping(Primary)
    H->>PG: Ping(Replica)
    alt هر دو موفق
        H-->>LB: 200 (empty)
    else هر شکست
        H-->>LB: 503 (empty)
    end
```

**ترتیب اجرا:**

1. میدل‌ورهای سراسری اجرا می‌شوند (`OtelRoute` → `Correlation` → `Recovery` → `Logging`).
2. context با مهلت سلامت ساخته می‌شود.
3. `Ping` روی Primary و سپس Replica اجرا می‌شود.
4. موفقیت هر دو ⇒ `200`؛ شکست هر یک ⇒ `503`.

> PostgreSQL در این سرویس اجباری است (هیچ پرچم فعال/غیرفعال‌سازی وجود ندارد) و `composition.Build` همیشه `db.Ping` را به هندلر می‌دهد. شاخهٔ `pinger == nil` در `handler/health.go` (پاسخ `200` بدون ping) در سیم‌کشی فعلی قابل دسترسی نیست.

**Validation:** ندارد.
**Database:** فقط `Ping` (بدون SELECT/INSERT).
**Events:** هیچ eventی منتشر یا مصرف نمی‌شود.
**Success:** هر دو استخر پاسخ دادند.
**Failure:** timeout یا خطای اتصال ⇒ `503`.

### 6. Behavioral Requirements

| مورد | رفتار |
|---|---|
| Idempotency | ✅ کاملاً idempotent |
| Side Effects | ندارد |
| State Prerequisites | ندارد |
| Concurrency | ایمن؛ فقط خواندن وضعیت اتصال |
| Retry | کلاینت می‌تواند با فاصلهٔ کوتاه retry کند |
| Timeout | سقف `server.health_check_timeout` (در YAMLهای فعلی `2s`) |
| Rate Limit | ندارد (در سرویس) |
| Pagination / Sorting / Filtering | ندارد |

### 7. Authentication & Authorization

| مورد | مقدار |
|---|---|
| Authentication Method | ندارد |
| Required Token / Credential | ندارد |
| Required Role | ندارد |
| Required Permission / Scope | ندارد |
| رفتار بدون احراز هویت | مجاز — `200`/`503` |

### 8. State Prerequisites

ندارد. اندپوینت در هر حالتی از سرویس قابل فراخوانی است (حتی وقتی پایگاه داده قطع باشد؛ در آن صورت `503` می‌دهد).

### 9. Side Effects

| نوع | اثر |
|---|---|
| Database Changes | ندارد |
| Cache Changes | ندارد |
| Published Events | ندارد |
| External Service Calls | فقط Ping به PostgreSQL |
| Notifications / File Ops | ندارد |

---

## API-2 · `POST /api/app-version/v1/releases`

### 1. API Specification

| مورد | مقدار |
|---|---|
| HTTP Method | `POST` |
| Endpoint / URL | `/api/app-version/v1/releases` |
| API Description | ثبت یک انتشار جدید همراه با آرتیفکت دانلود و یادداشت‌های چندزبانه، داخل یک تراکنش اتمیک. |
| Required Headers | `Authorization: Basic …` |
| Content-Type | `application/json` (توصیه‌شده؛ decode مستقیم از body است) |
| Authentication Requirements | HTTP Basic Auth (ادمین) |
| Required Roles / Permissions | نقش واحد «ادمین» |

### 2. Request

#### Headers

| Field Name | Type | Required | Description |
|---|---|---|---|
| `Authorization` | string | ✅ | `Basic base64(username:password)` |
| `Content-Type` | string | توصیه‌شده | `application/json` |
| `X-Request-Id` | string | ❌ | شناسهٔ ردگیری |

#### Body Fields

| Field Name | Type | Required | Nullable | Default | Min | Max | Length | Pattern / Format | Enum | Description |
|---|---|---|---|---|---|---|---|---|---|---|
| `platform` | string | ✅ | ❌ | — | — | — | — | — | `Android`, `IOS` | پلتفرم هدف؛ حساس به حروف |
| `versionName` | string | ✅ | ❌ | — | 1 char | 50 bytes | 1..50 | غیرخالی پس از trim | — | نام نمایشی نسخه (مثل `1.4.2`) |
| `versionCode` | integer | ✅ | ❌ | — | `1` | `2147483647` | — | عدد صحیح مثبت | — | شمارندهٔ نسخه؛ مبنای مقایسه |
| `minSupportedCode` | integer | ✅ | ❌ | — | `1` | `versionCode` | — | `<= versionCode` | — | حداقل نسخهٔ پشتیبانی‌شده |
| `isMandatory` | boolean | ❌ | ❌ | `false` | — | — | — | — | — | آیا آپدیت اجباری است |
| `rolloutPercentage` | integer | ❌ | ❌ | `100` | `0` | `100` | — | — | — | درصد rollout (فعلاً فقط ذخیره می‌شود) |
| `status` | string | ❌ | ❌ | `inactiva` | — | — | — | — | `active`, `deprecated`, `inactiva` | وضعیت اولیهٔ انتشار |
| `releaseDate` | string | ❌ | ✅ | `null`؛ اگر `status=active` و ارسال نشود ⇒ `now(UTC)` | — | — | — | `RFC3339` | — | تاریخ انتشار؛ رشتهٔ خالی = حذف‌شده |
| `artifact` | object | ✅ | ❌ | — | — | — | — | — | — | آرتیفکت دانلود (۱:۱) |
| `artifact.downloadUrl` | string | ✅ | ❌ | — | — | — | — | URL مطلق با اسکیم `https` | — | آدرس دانلود فایل |
| `artifact.fileSizeBytes` | integer | ✅ | ❌ | — | `1` | `int64 max` | — | `> 0` | — | حجم فایل به بایت |
| `artifact.sha256` | string | ✅ | ❌ | — | 64 | 64 | دقیقاً ۶۴ | `^[a-fA-F0-9]{64}$` | — | هش محتوا؛ در ذخیره lowercase می‌شود |
| `artifact.apkSignatureSha256` | string | ❌ | ✅ | `null` | 64 | 64 | دقیقاً ۶۴ اگر غیرخالی | `^[a-fA-F0-9]{64}$` | — | هش امضای APK؛ اختیاری |
| `releaseNotes` | array | ❌ | ❌ | حذف‌شده / `[]` | — | — | — | — | — | آرایهٔ یادداشت‌های محلی‌سازی‌شده |
| `releaseNotes[].locale` | string | ✅* | ❌ | — | 1 | 10 | 1..10 | غیرخالی؛ یکتا در آرایه | — | کد locale (مثل `fa`, `en`) |
| `releaseNotes[].notes` | array\<string\> | ✅* | ❌ | — | 1 item | — | هر عضو غیرخالی | — | — | لیست بولت‌های تغییرات |

\* فقط وقتی آیتم در `releaseNotes` وجود دارد الزامی است. فیلد ناشناخته در بدنه ⇒ `400`.

#### نمونه Request — انتشار فعال با یادداشت فارسی و انگلیسی

```http
POST /api/app-version/v1/releases HTTP/1.1
Host: api.example.com
Authorization: Basic YWRtaW46c2VjcmV0
Content-Type: application/json
X-Request-Id: create-rel-001

{
  "platform": "Android",
  "versionName": "1.4.2",
  "versionCode": 142,
  "minSupportedCode": 120,
  "isMandatory": false,
  "rolloutPercentage": 100,
  "status": "active",
  "releaseDate": "2026-08-08T10:00:00Z",
  "artifact": {
    "downloadUrl": "https://cdn.example.com/messenger-1.4.2.apk",
    "fileSizeBytes": 48234123,
    "sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    "apkSignatureSha256": null
  },
  "releaseNotes": [
    { "locale": "fa", "notes": ["بهبود سرعت ارسال پیام", "رفع اشکال اعلان‌ها"] },
    { "locale": "en", "notes": ["Faster message delivery", "Notification fixes"] }
  ]
}
```

```bash
curl -i -X POST https://api.example.com/api/app-version/v1/releases \
  -u 'admin:secret' \
  -H 'Content-Type: application/json' \
  -d @release.json
```

#### نمونه Request — پیش‌نویس (حداقلی)

```json
{
  "platform": "IOS",
  "versionName": "2.0.0",
  "versionCode": 200,
  "minSupportedCode": 180,
  "artifact": {
    "downloadUrl": "https://cdn.example.com/messenger-2.0.0.ipa",
    "fileSizeBytes": 51200000,
    "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
  }
}
```

در این حالت: `status=inactiva`, `isMandatory=false`, `rolloutPercentage=100`, `releaseDate=null`, `releaseNotes=[]`.

### 3. Response

#### Success — `201 Created`

| Field Name | Type | Required | Nullable | Enum | Description |
|---|---|---|---|---|---|
| `id` | string (UUID) | ✅ | ❌ | — | شناسهٔ انتشار |
| `platform` | string | ✅ | ❌ | `Android`, `IOS` | |
| `versionName` | string | ✅ | ❌ | — | |
| `versionCode` | integer | ✅ | ❌ | — | |
| `minSupportedCode` | integer | ✅ | ❌ | — | |
| `status` | string | ✅ | ❌ | `active`, `deprecated`, `inactiva` | |
| `rolloutPercentage` | integer | ✅ | ❌ | — | 0..100 |
| `isMandatory` | boolean | ✅ | ❌ | — | |
| `releaseDate` | string (RFC3339) | ✅ | ✅ | — | ممکن است `null` |
| `createdAt` | string (RFC3339) | ✅ | ❌ | — | زمان ساخت در DB |
| `updatedAt` | string (RFC3339) | ✅ | ❌ | — | زمان آخرین به‌روزرسانی |
| `artifact` | object | ✅ | ❌ | — | آرتیفکت ساخته‌شده |
| `artifact.id` | string (UUID) | ✅ | ❌ | — | |
| `artifact.downloadUrl` | string | ✅ | ❌ | — | |
| `artifact.fileSizeBytes` | integer | ✅ | ❌ | — | |
| `artifact.sha256` | string | ✅ | ❌ | — | همیشه lowercase |
| `artifact.apkSignatureSha256` | string | ✅ | ✅ | — | ممکن است `null` |
| `artifact.createdAt` | string (RFC3339) | ✅ | ❌ | — | |
| `releaseNotes` | array | ✅ | ❌ | — | هرگز `null`؛ ممکن است `[]` |
| `releaseNotes[].id` | string (UUID) | ✅ | ❌ | — | |
| `releaseNotes[].locale` | string | ✅ | ❌ | — | |
| `releaseNotes[].notes` | array\<string\> | ✅ | ❌ | — | همان آرایهٔ ورودی |

#### نمونه Success Response

```http
HTTP/1.1 201 Created
Content-Type: application/json; charset=utf-8
X-Request-Id: create-rel-001

{
  "id": "6f1c8a2e-3b4d-4e5f-9a0b-1c2d3e4f5a6b",
  "platform": "Android",
  "versionName": "1.4.2",
  "versionCode": 142,
  "minSupportedCode": 120,
  "status": "active",
  "rolloutPercentage": 100,
  "isMandatory": false,
  "releaseDate": "2026-08-08T10:00:00Z",
  "createdAt": "2026-08-08T10:00:01.123Z",
  "updatedAt": "2026-08-08T10:00:01.123Z",
  "artifact": {
    "id": "b2a1c3d4-e5f6-7890-abcd-ef1234567890",
    "downloadUrl": "https://cdn.example.com/messenger-1.4.2.apk",
    "fileSizeBytes": 48234123,
    "sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    "apkSignatureSha256": null,
    "createdAt": "2026-08-08T10:00:01.123Z"
  },
  "releaseNotes": [
    {
      "id": "c3d4e5f6-a7b8-9012-cdef-345678901234",
      "locale": "fa",
      "notes": ["بهبود سرعت ارسال پیام", "رفع اشکال اعلان‌ها"]
    },
    {
      "id": "e5f6a7b8-c9d0-1234-ef01-567890123456",
      "locale": "en",
      "notes": ["Faster message delivery", "Notification fixes"]
    }
  ]
}
```

#### نمونه Error Responses

```http
HTTP/1.1 400 Bad Request
X-Request-Id: create-rel-001
Content-Length: 0
```

```http
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Basic realm="Update Service Admin"
X-Request-Id: create-rel-001
Content-Length: 0
```

```http
HTTP/1.1 409 Conflict
X-Request-Id: create-rel-001
Content-Length: 0
```

### 4. Error Handling

| HTTP Status | App Error Code | Error Message | Error Description | شرایط |
|---|---|---|---|---|
| `400` | — | *(خالی)* | اعتبارسنجی ورودی | JSON نامعتبر؛ فیلد ناشناخته؛ trailing data؛ نقض هر قاعدهٔ جدول فیلدها (مثلاً `sha256` غیر۶۴هگز، `downloadUrl` غیر https، `locale` تکراری، `minSupportedCode > versionCode`) |
| `401` | — | *(خالی)* | احراز هویت ناموفق | نبود/نامعتبری Basic Auth |
| `409` | — | *(خالی)* | تضاد یگانگی | `(platform, versionCode)` از قبل وجود دارد |
| `500` | — | *(خالی)* | خطای داخلی | شکست تراکنش، خطای DB، panic |

> جزئیات فیلدها فقط در لاگ سرور با کلید `X-Request-Id` دیده می‌شود.

### 5. Business Flow

```mermaid
sequenceDiagram
    participant AD as Admin Client
    participant MW as Middlewares + BasicAuth
    participant H as CreateRelease Handler
    participant DTO as CreateReleaseRequest
    participant UC as CreateReleaseHandler
    participant DOM as domain.NewAppRelease
    participant UOW as UnitOfWork
    participant PG as PostgreSQL Primary
    participant RD as Redis

    AD->>MW: POST /releases + Basic Auth + JSON
    MW->>MW: otel → correlation → recovery → logging → bcrypt auth
    alt auth fail
        MW-->>AD: 401 empty + WWW-Authenticate
    end
    MW->>H: Post
    H->>DTO: StrictDecode (DisallowUnknownFields)
    alt decode/validation fail
        H-->>AD: 400 empty
    end
    H->>DTO: ToCommand()
    H->>UC: Handle(cmd)
    UC->>UC: if status=active && releaseDate==nil → now(UTC)
    UC->>DOM: NewAppRelease + Validate
    alt invariant fail
        UC-->>H: domain validation error → 500*
    end
    UC->>UOW: Do(fn)
    UOW->>PG: BEGIN
    UOW->>PG: INSERT app_releases
    alt unique violation
        PG-->>UOW: 23505 → ErrConflict → 409
        UOW->>PG: ROLLBACK
    end
    UOW->>PG: UPSERT release_artifacts
    loop each note
        UOW->>PG: UPSERT release_notes
    end
    UOW->>PG: COMMIT
    UC->>RD: DEL app_releases:latest_active:{platform}
    Note over RD: fail-open — error ignored
    UC-->>H: CreateReleaseResult
    H-->>AD: 201 + ReleaseResponse
```

\* در عمل DTO همان ناوردایی‌ها را جلوتر چک می‌کند؛ رسیدن خطای دامنه به کلاینت نادر است و فعلاً به `500` نگاشت می‌شود.

**Componentهای درگیر:** Middleware (auth)، Handler، DTO/StrictDecode، Command Handler، Domain Aggregate، UnitOfWork، PostgreSQL Primary، Redis Invalidator.

**Validationها:** decode سخت‌گیرانه → اعتبارسنجی فیلدی DTO → ناوردایی Aggregate.

**Database:** یک تراکنش روی Primary شامل INSERT release + UPSERT artifact + UPSERT notes.

**Events:** هیچ eventی منتشر/مصرف نمی‌شود.

**State changes:** رکوردهای جدید در `app_releases`, `release_artifacts`, `release_notes`؛ حذف کلید کش `latest_active`.

**Success:** commit موفق ⇒ `201`.
**Failure:** هر خطای نوشتن ⇒ rollback کامل؛ هیچ رکورد نیمه‌کاره‌ای باقی نمی‌ماند.

### 6. Behavioral Requirements

| مورد | رفتار |
|---|---|
| Idempotency | ❌ غیر idempotent. تکرار همان بدنه ⇒ `409` (به‌خاطر UNIQUE). هدر `Idempotency-Key` پشتیبانی نمی‌شود |
| Side Effects | نوشتن ۳ جدول + invalidate کش |
| State Prerequisites | جفت `(platform, versionCode)` نباید از قبل وجود داشته باشد |
| Concurrency | دو درخواست هم‌زمان با همان `(platform, versionCode)`: یکی `201`، دیگری `409` |
| Retry | پس از `500` امن است (تراکنش rollback شده). پس از `201` retry ⇒ `409` |
| Timeout | سقف تراکنش `postgres.default_transaction_timeout` (در YAMLهای فعلی `15s`) + timeouts سرور HTTP (`server.read_timeout`/`write_timeout`) |
| Rate Limit | ندارد |
| Pagination / Sorting / Filtering | ندارد |

### 7. Authentication & Authorization

| مورد | مقدار |
|---|---|
| Authentication Method | HTTP Basic Auth |
| Required Token / Credential | `ADMIN_USERNAME` + plaintext password مطابق `ADMIN_PASSWORD_HASH` (هر دو از Vault، مسیر `self/admin`) |
| Required Role | ادمین (تنها نقش) |
| Required Permission / Scope | ندارد (همهٔ ادمین‌ها دسترسی کامل دارند) |
| بدون احراز هویت | `401` + `WWW-Authenticate` |
| با نقش دیگر | وجود ندارد |

### 8. State Prerequisites

| پیش‌شرط | اگر نقض شود |
|---|---|
| سرویس و PostgreSQL/Redis در دسترس باشند | `500` |
| `(platform, versionCode)` یکتا باشد | `409` |
| نیازی به وجود منبع قبلی نیست | — |

هیچ پیش‌شرطی روی وضعیت انتشارهای قبلی وجود ندارد (می‌توان چند `active` برای یک پلتفرم داشت؛ `check-update` بالاترین `versionCode` را می‌گیرد).

### 9. Side Effects

| نوع | اثر |
|---|---|
| Database Changes | `INSERT` در `app_releases`؛ `UPSERT` در `release_artifacts`؛ `UPSERT` در `release_notes` (همه اتمیک) |
| Cache Changes | `DEL app_releases:latest_active:{platform}` (همیشه، حتی اگر status غیر active باشد) |
| Published Events | ندارد |
| External Service Calls | ندارد (فایل روی CDN آپلود نمی‌شود؛ فقط URL ذخیره می‌شود) |
| Notifications / File Ops | ندارد |
| تغییر وضعیت سایر Resourceها | ندارد |

---

## API-3 · `GET /api/app-version/v1/releases`

### 1. API Specification

| مورد | مقدار |
|---|---|
| HTTP Method | `GET` |
| Endpoint / URL | `/api/app-version/v1/releases` |
| API Description | فهرست انتشارها با فیلتر اختیاری و صفحه‌بندی. فقط فیلدهای انتشار (بدون artifact/notes). |
| Required Headers | `Authorization: Basic …` |
| Content-Type | ندارد |
| Authentication Requirements | HTTP Basic Auth |
| Required Roles / Permissions | ادمین |

### 2. Request

#### Headers

| Field Name | Type | Required | Description |
|---|---|---|---|
| `Authorization` | string | ✅ | Basic Auth |
| `X-Request-Id` | string | ❌ | شناسهٔ ردگیری |

#### Query Parameters

| Field Name | Type | Required | Nullable | Default | Min | Max | Pattern / Format | Enum | Description |
|---|---|---|---|---|---|---|---|---|---|
| `page` | integer | ❌ | — | `1` | `1` | — | عدد صحیح | — | شمارهٔ صفحه (۱-based) |
| `page_size` | integer | ❌ | — | `20` | `1` | `100` | عدد صحیح | — | اندازهٔ صفحه |
| `version_name` | string | ❌ | — | — | — | — | زیررشته؛ `ILIKE %value%` | — | فیلتر نام نسخه (غیرحساس به حروف) |
| `version_code` | integer | ❌ | — | — | — | — | تطابق دقیق | — | فیلتر کد نسخه |
| `status` | string | ❌ | — | — | — | — | تطابق دقیق | `active`, `deprecated`, `inactiva` | فیلتر وضعیت |

فیلترها با **AND** ترکیب می‌شوند. مرتب‌سازی ثابت: `version_code DESC` (غیرقابل تغییر).

#### نمونه Request

```http
GET /api/app-version/v1/releases?status=active&page=1&page_size=20 HTTP/1.1
Host: api.example.com
Authorization: Basic YWRtaW46c2VjcmV0
```

```bash
curl -i -u 'admin:secret' \
  'https://api.example.com/api/app-version/v1/releases?version_name=1.4&page=2&page_size=10'
```

### 3. Response

#### Success — `200 OK`

| Field Name | Type | Required | Nullable | Description |
|---|---|---|---|---|
| `data` | array | ✅ | ❌ | آرایهٔ آیتم‌ها؛ هرگز `null` (ممکن است `[]`) |
| `data[].id` | string (UUID) | ✅ | ❌ | |
| `data[].platform` | string | ✅ | ❌ | `Android` \| `IOS` |
| `data[].versionName` | string | ✅ | ❌ | |
| `data[].versionCode` | integer | ✅ | ❌ | |
| `data[].minSupportedCode` | integer | ✅ | ❌ | |
| `data[].status` | string | ✅ | ❌ | `active` \| `deprecated` \| `inactiva` |
| `data[].rolloutPercentage` | integer | ✅ | ❌ | |
| `data[].isMandatory` | boolean | ✅ | ❌ | |
| `data[].releaseDate` | string (RFC3339) | ✅ | ✅ | ممکن است `null` |
| `data[].createdAt` | string (RFC3339) | ✅ | ❌ | |
| `data[].updatedAt` | string (RFC3339) | ✅ | ❌ | |
| `pagination` | object | ✅ | ❌ | متادیتای صفحه‌بندی |
| `pagination.page` | integer | ✅ | ❌ | صفحهٔ فعلی |
| `pagination.pageSize` | integer | ✅ | ❌ | اندازهٔ صفحه |
| `pagination.totalItems` | integer | ✅ | ❌ | تعداد کل مطابق فیلتر |
| `pagination.totalPages` | integer | ✅ | ❌ | `ceil(totalItems / pageSize)`؛ اگر `pageSize=0` باشد `0` |

> پاسخ **بدون** `artifact` و `releaseNotes` است.

#### نمونه Success Response

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
X-Request-Id: list-001

{
  "data": [
    {
      "id": "6f1c8a2e-3b4d-4e5f-9a0b-1c2d3e4f5a6b",
      "platform": "Android",
      "versionName": "1.4.2",
      "versionCode": 142,
      "minSupportedCode": 120,
      "status": "active",
      "rolloutPercentage": 100,
      "isMandatory": false,
      "releaseDate": "2026-08-08T10:00:00Z",
      "createdAt": "2026-08-08T10:00:01.123Z",
      "updatedAt": "2026-08-08T10:00:01.123Z"
    }
  ],
  "pagination": {
    "page": 1,
    "pageSize": 20,
    "totalItems": 37,
    "totalPages": 2
  }
}
```

#### نمونه خالی

```json
{
  "data": [],
  "pagination": { "page": 1, "pageSize": 20, "totalItems": 0, "totalPages": 0 }
}
```

### 4. Error Handling

| HTTP Status | App Error Code | Error Message | Error Description | شرایط |
|---|---|---|---|---|
| `400` | — | *(خالی)* | query نامعتبر | `page < 1`؛ `page_size < 1` یا `> 100`؛ `version_code` غیرعددی؛ `status` خارج از enum (مثلاً `inactive`) |
| `401` | — | *(خالی)* | احراز هویت ناموفق | Basic Auth |
| `500` | — | *(خالی)* | خطای داخلی | شکست List/Count روی Replica |

### 5. Business Flow

```mermaid
sequenceDiagram
    participant AD as Admin
    participant MW as Middlewares + BasicAuth
    participant H as ListReleases Handler
    participant UC as ListReleasesHandler
    participant PG as PostgreSQL Replica

    AD->>MW: GET /releases?...
    MW->>H: Get
    H->>H: parse & validate query
    alt invalid
        H-->>AD: 400 empty
    end
    H->>UC: Handle{Filter, Page, PageSize}
    UC->>UC: offset = (page-1)*pageSize
    UC->>PG: SELECT ... WHERE filters ORDER BY version_code DESC LIMIT/OFFSET
    UC->>PG: SELECT count(*) WHERE filters
    UC-->>H: ListReleasesResult
    H-->>AD: 200 + ListReleasesResponse
```

**Validation:** فقط پارامترهای query.
**Database:** دو کوئری خواندنی روی Replica (List + Count). **کش استفاده نمی‌شود.**
**Events:** ندارد.
**Success:** همیشه `200` حتی اگر `data=[]`.
**Failure:** خطای DB ⇒ `500`.

### 6. Behavioral Requirements

| مورد | رفتار |
|---|---|
| Idempotency | ✅ |
| Side Effects | ندارد |
| State Prerequisites | ندارد |
| Concurrency | ایمن (فقط خواندن) |
| Retry | امن |
| Timeout | هیچ مهلت سمت سرور روی کوئری اعمال نمی‌شود؛ فقط لغو context درخواست (A.8، TD-5) |
| Rate Limit | ندارد |
| Pagination | ✅ `page` (default 1) + `page_size` (default 20, max 100)؛ `offset=(page-1)*page_size` |
| Sorting | ثابت: `version_code DESC` — قابل تغییر نیست |
| Filtering | AND روی `version_name` (ILIKE)، `version_code` (=)، `status` (=) |

### 7. Authentication & Authorization

همان API-2 (Basic Auth / نقش ادمین). بدون اعتبارنامه ⇒ `401`.

### 8. State Prerequisites

ندارد. اگر هیچ انتشاری نباشد، `data: []` برمی‌گردد.

### 9. Side Effects

ندارد (فقط خواندن از Replica).

---

## API-4 · `GET /api/app-version/v1/releases/{id}`

### 1. API Specification

| مورد | مقدار |
|---|---|
| HTTP Method | `GET` |
| Endpoint / URL | `/api/app-version/v1/releases/{id}` |
| API Description | جزئیات کامل یک انتشار: فیلدهای انتشار + آرتیفکت (nullable) + همهٔ یادداشت‌ها. |
| Required Headers | `Authorization: Basic …` |
| Content-Type | ندارد |
| Authentication Requirements | HTTP Basic Auth |
| Required Roles / Permissions | ادمین |

### 2. Request

#### Path Parameters

| Field Name | Type | Required | Format | Description |
|---|---|---|---|---|
| `id` | string | ✅ | UUID v4 (`RFC 4122`) | شناسهٔ انتشار |

#### Headers

| Field Name | Type | Required | Description |
|---|---|---|---|
| `Authorization` | string | ✅ | Basic Auth |
| `X-Request-Id` | string | ❌ | |

#### نمونه Request

```http
GET /api/app-version/v1/releases/6f1c8a2e-3b4d-4e5f-9a0b-1c2d3e4f5a6b HTTP/1.1
Host: api.example.com
Authorization: Basic YWRtaW46c2VjcmV0
```

```bash
curl -i -u 'admin:secret' \
  https://api.example.com/api/app-version/v1/releases/6f1c8a2e-3b4d-4e5f-9a0b-1c2d3e4f5a6b
```

### 3. Response

#### Success — `200 OK`

ساختار = فیلدهای `ReleaseListItem` (همان API-3) + دو فیلد اضافه:

| Field Name | Type | Required | Nullable | Description |
|---|---|---|---|---|
| *(همهٔ فیلدهای list item)* | — | ✅ | — | همان جدول API-3 |
| `artifact` | object | ✅ | ✅ | `null` اگر آرتیفکت نباشد |
| `artifact.id` | string (UUID) | ✅* | ❌ | |
| `artifact.downloadUrl` | string | ✅* | ❌ | |
| `artifact.fileSizeBytes` | integer | ✅* | ❌ | |
| `artifact.sha256` | string | ✅* | ❌ | |
| `artifact.apkSignatureSha256` | string | ✅* | ✅ | |
| `artifact.createdAt` | string (RFC3339) | ✅* | ❌ | |
| `releaseNotes` | array | ✅ | ❌ | هرگز `null`؛ ممکن است `[]` |
| `releaseNotes[].id` | string (UUID) | ✅ | ❌ | |
| `releaseNotes[].locale` | string | ✅ | ❌ | |
| `releaseNotes[].notes` | array\<string\> / JSON | ✅ | ❌ | محتوای JSONB |

\* فقط وقتی `artifact != null`.

#### نمونه Success Response (با آرتیفکت و یادداشت)

```json
{
  "id": "6f1c8a2e-3b4d-4e5f-9a0b-1c2d3e4f5a6b",
  "platform": "Android",
  "versionName": "1.4.2",
  "versionCode": 142,
  "minSupportedCode": 120,
  "status": "active",
  "rolloutPercentage": 100,
  "isMandatory": false,
  "releaseDate": "2026-08-08T10:00:00Z",
  "createdAt": "2026-08-08T10:00:01.123Z",
  "updatedAt": "2026-08-08T10:00:01.123Z",
  "artifact": {
    "id": "b2a1c3d4-e5f6-7890-abcd-ef1234567890",
    "downloadUrl": "https://cdn.example.com/messenger-1.4.2.apk",
    "fileSizeBytes": 48234123,
    "sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    "apkSignatureSha256": null,
    "createdAt": "2026-08-08T10:00:01.123Z"
  },
  "releaseNotes": [
    { "id": "c3d4e5f6-a7b8-9012-cdef-345678901234", "locale": "fa", "notes": ["بهبود سرعت ارسال پیام"] },
    { "id": "e5f6a7b8-c9d0-1234-ef01-567890123456", "locale": "en", "notes": ["Faster message delivery"] }
  ]
}
```

#### نمونه Success بدون آرتیفکت

```json
{
  "id": "6f1c8a2e-3b4d-4e5f-9a0b-1c2d3e4f5a6b",
  "platform": "Android",
  "versionName": "1.4.2",
  "versionCode": 142,
  "minSupportedCode": 120,
  "status": "inactiva",
  "rolloutPercentage": 100,
  "isMandatory": false,
  "releaseDate": null,
  "createdAt": "2026-08-08T10:00:01.123Z",
  "updatedAt": "2026-08-08T10:00:01.123Z",
  "artifact": null,
  "releaseNotes": []
}
```

### 4. Error Handling

| HTTP Status | App Error Code | Error Message | Error Description | شرایط |
|---|---|---|---|---|
| `400` | — | *(خالی)* | `id` نامعتبر | پارامتر مسیر UUID معتبر نیست |
| `401` | — | *(خالی)* | احراز هویت ناموفق | Basic Auth |
| `404` | — | *(خالی)* | یافت نشد | هیچ `app_releases` با این `id` وجود ندارد |
| `500` | — | *(خالی)* | خطای داخلی | شکست خواندن release/artifact/notes |

> نبودن آرتیفکت یا یادداشت ⇒ خطا نیست؛ `artifact: null` / `releaseNotes: []`.

### 5. Business Flow

```mermaid
sequenceDiagram
    participant AD as Admin
    participant H as GetRelease Handler
    participant UC as GetReleaseHandler
    participant CR as CachedReleaseRepository
    participant RD as Redis
    participant PG as PostgreSQL Replica

    AD->>H: GET /releases/{id}
    H->>H: uuid.Parse(id)
    alt invalid UUID
        H-->>AD: 400
    end
    H->>UC: Handle(id)
    UC->>CR: GetByID(id)
    CR->>RD: GET app_releases:by_id:{id}
    alt miss
        CR->>PG: SELECT app_releases WHERE id=$1
        CR->>RD: SET with TTL
    end
    alt not found
        UC-->>H: ErrNotFound → 404
    end
    UC->>PG: SELECT release_artifacts WHERE release_id=$1
    Note over PG: not-found → artifact=null
    UC->>PG: SELECT release_notes WHERE release_id=$1 ORDER BY locale
    UC-->>H: ReleaseDetail
    H-->>AD: 200 + ReleaseDetailResponse
```

**ترتیب:** parse UUID → GetByID (کش‌شده) → GetArtifact → GetNotes (۳ کوئری ثابت، بدون N+1).
**Events:** ندارد.

### 6. Behavioral Requirements

| مورد | رفتار |
|---|---|
| Idempotency | ✅ |
| Side Effects | ممکن است کش `by_id` را پر کند (cache fill) |
| State Prerequisites | Resource با این `id` باید وجود داشته باشد |
| Concurrency | ایمن |
| Retry | امن |
| Timeout | هیچ مهلت سمت سرور روی کوئری اعمال نمی‌شود؛ فقط لغو context درخواست (A.8، TD-5) |
| Rate Limit | ندارد |
| Pagination / Sorting / Filtering | ندارد (یادداشت‌ها با `ORDER BY locale ASC`) |

### 7. Authentication & Authorization

همان API-2.

### 8. State Prerequisites

| پیش‌شرط | اگر نقض شود |
|---|---|
| `id` یک UUID معتبر باشد | `400` |
| انتشار با این `id` در DB وجود داشته باشد | `404` |
| نیازی به وجود artifact/notes نیست | — |

### 9. Side Effects

| نوع | اثر |
|---|---|
| Database Changes | ندارد |
| Cache Changes | در cache miss: `SET app_releases:by_id:{id}` با TTL |
| Events / External / Notifications | ندارد |



## API-5 · `PATCH /api/app-version/v1/releases/{id}/inactivate`

### 1. API Specification

| مورد | مقدار |
|---|---|
| HTTP Method | `PATCH` |
| Endpoint / URL | `/api/app-version/v1/releases/{id}/inactivate` |
| API Description | غیرفعال‌سازی یک انتشار با تنظیم `status` به `inactiva`. عمل idempotent است. |
| Required Headers | `Authorization: Basic …` |
| Content-Type | ندارد (بدون بدنه) |
| Authentication Requirements | HTTP Basic Auth |
| Required Roles / Permissions | ادمین |

### 2. Request

#### Path Parameters

| Field Name | Type | Required | Format | Description |
|---|---|---|---|---|
| `id` | string | ✅ | UUID v4 | شناسهٔ انتشار |

#### Headers

| Field Name | Type | Required | Description |
|---|---|---|---|
| `Authorization` | string | ✅ | Basic Auth |
| `X-Request-Id` | string | ❌ | |

بدنه ندارد. ارسال body نادیده گرفته می‌شود (decode نمی‌شود).

#### نمونه Request

```http
PATCH /api/app-version/v1/releases/6f1c8a2e-3b4d-4e5f-9a0b-1c2d3e4f5a6b/inactivate HTTP/1.1
Host: api.example.com
Authorization: Basic YWRtaW46c2VjcmV0
```

```bash
curl -i -X PATCH -u 'admin:secret' \
  https://api.example.com/api/app-version/v1/releases/6f1c8a2e-3b4d-4e5f-9a0b-1c2d3e4f5a6b/inactivate
```

### 3. Response

#### Success — `200 OK`

پاسخ = یک `ReleaseListItem` (همان شکل آیتم‌های API-3)، با `status: "inactiva"` و `updatedAt` تازه.

| Field Name | Type | Required | Nullable | Description |
|---|---|---|---|---|
| `id` | string (UUID) | ✅ | ❌ | |
| `platform` | string | ✅ | ❌ | |
| `versionName` | string | ✅ | ❌ | |
| `versionCode` | integer | ✅ | ❌ | |
| `minSupportedCode` | integer | ✅ | ❌ | |
| `status` | string | ✅ | ❌ | همیشه `inactiva` پس از موفقیت |
| `rolloutPercentage` | integer | ✅ | ❌ | |
| `isMandatory` | boolean | ✅ | ❌ | |
| `releaseDate` | string (RFC3339) | ✅ | ✅ | |
| `createdAt` | string (RFC3339) | ✅ | ❌ | |
| `updatedAt` | string (RFC3339) | ✅ | ❌ | زمان این عملیات |

> پاسخ **بدون** `artifact` و `releaseNotes` است.

#### نمونه Success Response

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
X-Request-Id: inact-001

{
  "id": "6f1c8a2e-3b4d-4e5f-9a0b-1c2d3e4f5a6b",
  "platform": "Android",
  "versionName": "1.4.2",
  "versionCode": 142,
  "minSupportedCode": 120,
  "status": "inactiva",
  "rolloutPercentage": 100,
  "isMandatory": false,
  "releaseDate": "2026-08-08T10:00:00Z",
  "createdAt": "2026-08-08T10:00:01.123Z",
  "updatedAt": "2026-08-09T08:15:30.456Z"
}
```

### 4. Error Handling

| HTTP Status | App Error Code | Error Message | Error Description | شرایط |
|---|---|---|---|---|
| `400` | — | *(خالی)* | `id` نامعتبر | UUID نیست |
| `401` | — | *(خالی)* | احراز هویت ناموفق | Basic Auth |
| `404` | — | *(خالی)* | یافت نشد | انتشار با این `id` وجود ندارد |
| `500` | — | *(خالی)* | خطای داخلی | شکست `GetByID`/`UpdateStatus` یا خطای غیرمنتظره |

> ⚠️ **اشکال شناخته‌شده (TD-1):** در پیکربندی فعلی، repository نوشتنی این مسیر روی استخر **Replica** (read-only) سیم‌کشی شده است. در نتیجه `UPDATE` ممکن است با خطای PostgreSQL `25006` شکست بخورد و پاسخ `500` بدهد. جزئیات در [`ARCHITECTURE.md` §21](./ARCHITECTURE.md).

### 5. Business Flow

```mermaid
sequenceDiagram
    participant AD as Admin
    participant H as InactivateRelease Handler
    participant UC as DeactivateReleaseHandler
    participant R as ReleaseRepository
    participant RD as Redis
    participant PG as PostgreSQL

    AD->>H: PATCH /releases/{id}/inactivate
    H->>H: uuid.Parse(id)
    alt invalid
        H-->>AD: 400
    end
    H->>UC: Handle(id)
    UC->>R: GetByID(id)
    alt not found
        UC-->>H: ErrNotFound → 404
    end
    Note over UC: current.Status ذخیره می‌شود
    UC->>R: UpdateStatus(id, "inactiva")
    Note over R,PG: SET status, updated_at=now() RETURNING *
    UC->>RD: DEL app_releases:by_id:{id}
    alt current.Status == active
        UC->>RD: DEL app_releases:latest_active:{platform}
    end
    UC-->>H: AppRelease updated
    H-->>AD: 200 + ReleaseListItem
```

**Validation:** فقط UUID بودن `id`.
**Database:** `GetByID` سپس `UpdateStatus`.
**Events:** ندارد.
**State change:** `status → inactiva`، `updated_at → now()`.
**Success:** `200` حتی اگر قبلاً `inactiva` بوده (idempotent).
**Failure:** نبود منبع ⇒ `404`؛ خطای نوشتن ⇒ `500`.

### 6. Behavioral Requirements

| مورد | رفتار |
|---|---|
| Idempotency | ✅ اجرای مکرر همیشه `200` با `status=inactiva` |
| Side Effects | تغییر status + invalidate کش |
| State Prerequisites | Resource باید وجود داشته باشد؛ وضعیت قبلی مهم نیست |
| Concurrency | دو PATCH هم‌زمان: هر دو موفق می‌شوند؛ آخرین `updated_at` می‌ماند |
| Retry | امن |
| Timeout | هیچ مهلت سمت سرور روی کوئری اعمال نمی‌شود؛ فقط لغو context درخواست (A.8، TD-5) |
| Rate Limit | ندارد |
| Pagination / Sorting / Filtering | ندارد |

### 7. Authentication & Authorization

همان API-2.

### 8. State Prerequisites

| پیش‌شرط | اگر نقض شود |
|---|---|
| `id` معتبر (UUID) | `400` |
| انتشار وجود داشته باشد | `404` |
| نیازی به `status=active` بودن نیست | حتی `deprecated`/`inactiva` هم قابل فراخوانی است |

گذارهای مجاز از دید این API:

```text
active     → inactiva  ✅
deprecated → inactiva  ✅
inactiva   → inactiva  ✅ (no-op منطقی، فقط updated_at تازه می‌شود)
```

هیچ گذار معکوس (`→ active`) از طریق این API وجود ندارد.

### 9. Side Effects

| نوع | اثر |
|---|---|
| Database Changes | `UPDATE app_releases SET status='inactiva', updated_at=now() WHERE id=$1` |
| Cache Changes | همیشه: `DEL app_releases:by_id:{id}`؛ اگر وضعیت قبلی `active` بود: `DEL app_releases:latest_active:{platform}` |
| Published Events | ندارد |
| External Service Calls | ندارد |
| Notifications / File Ops | ندارد |
| تغییر سایر Resourceها | ندارد (artifact/notes دست‌نخورده می‌مانند) |

---

## API-6 · `GET /api/app-version/v1/client/check-update`

### 1. API Specification

| مورد | مقدار |
|---|---|
| HTTP Method | `GET` |
| Endpoint / URL | `/api/app-version/v1/client/check-update` |
| API Description | تصمیم به‌روزرسانی برای اپ موبایل: آیا نسخهٔ جدیدتری وجود دارد و آیا اجباری است. در صورت وجود آپدیت، متادیتای آخرین نسخهٔ فعال، آرتیفکت دانلود، و یادداشت فارسی (`fa`) برگردانده می‌شود. |
| Required Headers | `X-User-ID`, `X-Device-ID`, `X-Platform-Id`, `X-App-Version-Code` |
| Content-Type | ندارد |
| Authentication Requirements | وجود چهار هدر (احراز هویت واقعی در Gateway انجام می‌شود) |
| Required Roles / Permissions | ندارد |

### 2. Request

#### Headers

| Field Name | Type | Required | Nullable | Default | Min | Max | Pattern / Format | Enum | Description |
|---|---|---|---|---|---|---|---|---|---|
| `X-User-ID` | string | ✅ | ❌ | — | 1 | — | غیرخالی | — | شناسهٔ کاربر؛ فقط وجودش بررسی می‌شود؛ در منطق تصمیم استفاده **نمی‌شود** |
| `X-Device-ID` | string | ✅ | ❌ | — | 1 | — | غیرخالی | — | شناسهٔ دستگاه؛ فقط وجودش بررسی می‌شود؛ در منطق تصمیم استفاده **نمی‌شود** |
| `X-Platform-Id` | string | ✅ | ❌ | — | — | — | — | باید `Android` یا `IOS` باشد | پلتفرم کلاینت؛ حساس به حروف |
| `X-App-Version-Code` | string (عدد) | ✅ | ❌ | — | `2` | — (سقفی اعمال نمی‌شود) | عدد صحیح قابل تبدیل با `strconv.Atoi` پس از trim؛ `> 1` | — | `versionCode` فعلی اپ |
| `X-Request-Id` | string | ❌ | — | تولید خودکار | — | — | — | — | شناسهٔ ردگیری |

Query parameter و body ندارد.

> ⚠️ `X-App-Version-Code` با شرط `<= 1` رد می‌شود. یعنی نسخهٔ `1` قابل بررسی نیست (ناسازگاری جزئی با پیام «positive integer»).
>
> ⚠️ اگر `X-Platform-Id` مقدار نامعتبری مثل `android` (حرف کوچک) باشد، به‌جای `400` ممکن است پاسخ «به‌روز هستی» (`updateAvailable=false`) برگردد، چون هیچ انتشار فعالی با آن platform پیدا نمی‌شود.

#### نمونه Request — آپدیت موجود

```http
GET /api/app-version/v1/client/check-update HTTP/1.1
Host: api.example.com
X-User-ID: 42
X-Device-ID: 8f14e45f-ceea-467a-9e4c
X-Platform-Id: Android
X-App-Version-Code: 130
X-Request-Id: chk-001
```

```bash
curl -i 'https://api.example.com/api/app-version/v1/client/check-update' \
  -H 'X-User-ID: 42' \
  -H 'X-Device-ID: 8f14e45f-ceea-467a-9e4c' \
  -H 'X-Platform-Id: Android' \
  -H 'X-App-Version-Code: 130'
```

#### نمونه Request — کلاینت به‌روز

همان هدرها با `X-App-Version-Code: 142` (مساوی یا بزرگ‌تر از آخرین فعال).

### 3. Response

#### Success — `200 OK` (همیشه برای منطق تصمیم؛ خطاهای اعتبارسنجی جدا هستند)

| Field Name | Type | Required | Nullable | Description |
|---|---|---|---|---|
| `updateAvailable` | boolean | ✅ | ❌ | آیا نسخهٔ جدیدتری هست |
| `forceUpdate` | boolean | ✅ | ❌ | آیا آپدیت اجباری است |
| `latestVersion` | object | ✅ | ✅ | `null` وقتی آپدیتی نیست |
| `latestVersion.versionName` | string | ✅* | ❌ | نام نسخهٔ هدف |
| `latestVersion.versionCode` | integer | ✅* | ❌ | کد نسخهٔ هدف |
| `artifact` | object | ✅ | ✅ | `null` وقتی آپدیتی نیست یا آرتیفکت ندارد |
| `artifact.downloadUrl` | string | ✅* | ❌ | URL دانلود |
| `artifact.fileSizeBytes` | integer | ✅* | ❌ | حجم |
| `artifact.sha256` | string | ✅* | ❌ | هش محتوا |
| `artifact.apkSignatureSha256` | string | ✅* | ✅ | هش امضا؛ ممکن است `null` |
| `releaseNotes` | array\<string\> / null | ✅ | ✅ | فقط locale=`fa`؛ `null` اگر آپدیت نباشد یا یادداشت `fa` نباشد |

\* فقط وقتی والد غیر`null` است.

**قواعد پر شدن فیلدها:**

| حالت | `updateAvailable` | `forceUpdate` | `latestVersion` | `artifact` | `releaseNotes` |
|---|---|---|---|---|---|
| بدون انتشار active برای پلتفرم | `false` | `false` | `null` | `null` | `null` |
| کلاینت `>=` آخرین active | `false` | `false` | `null` | `null` | `null` |
| آپدیت اختیاری | `true` | `false` | پر | پر یا `null` | پر یا `null` |
| آپدیت اجباری (`isMandatory` یا زیر `minSupportedCode`) | `true` | `true` | پر | پر یا `null` | پر یا `null` |

#### نمونه Success — آپدیت موجود (اختیاری)

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
X-Request-Id: chk-001

{
  "updateAvailable": true,
  "forceUpdate": false,
  "latestVersion": {
    "versionName": "1.4.2",
    "versionCode": 142
  },
  "artifact": {
    "downloadUrl": "https://cdn.example.com/messenger-1.4.2.apk",
    "fileSizeBytes": 48234123,
    "sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    "apkSignatureSha256": null
  },
  "releaseNotes": [
    "بهبود سرعت ارسال پیام",
    "رفع اشکال اعلان‌ها"
  ]
}
```

#### نمونه Success — آپدیت اجباری

```json
{
  "updateAvailable": true,
  "forceUpdate": true,
  "latestVersion": { "versionName": "1.4.2", "versionCode": 142 },
  "artifact": {
    "downloadUrl": "https://cdn.example.com/messenger-1.4.2.apk",
    "fileSizeBytes": 48234123,
    "sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    "apkSignatureSha256": null
  },
  "releaseNotes": ["به‌روزرسانی امنیتی حیاتی"]
}
```

#### نمونه Success — به‌روز / بدون انتشار فعال

```json
{
  "updateAvailable": false,
  "forceUpdate": false,
  "latestVersion": null,
  "artifact": null,
  "releaseNotes": null
}
```

### 4. Error Handling

| HTTP Status | App Error Code | Error Message | Error Description | شرایط |
|---|---|---|---|---|
| `400` | — | *(خالی)* | نسخه نامعتبر | `X-App-Version-Code` غیرعددی، خالی پس از trim، یا `<= 1` |
| `401` | — | *(خالی)* | هدر غایب | نبود/خالی بودن هر یک از: `X-User-ID`, `X-Device-ID`, `X-Platform-Id`, `X-App-Version-Code` |
| `500` | — | *(خالی)* | خطای داخلی | شکست خواندن latest/artifact/notes از DB/Redis |

> نبودن انتشار فعال یا نبودن artifact/notes ⇒ **خطا نیست**؛ پاسخ `200` با فیلدهای `null`/`false` است.

### 5. Business Flow

```mermaid
sequenceDiagram
    participant CL as Mobile App
    participant GW as API Gateway
    participant MW as Middlewares + Require*Header
    participant H as CheckUpdate Handler
    participant UC as CheckUpdateHandler
    participant CR as CachedReleaseRepository
    participant RD as Redis
    participant PG as PostgreSQL Replica

    CL->>GW: request + user token
    GW->>GW: validate token, inject identity headers
    GW->>MW: GET /client/check-update + 4 headers
    MW->>MW: RequireUserID/DeviceID/PlatformID/AppVersionCode
    alt missing header
        MW-->>CL: 401 empty
    end
    MW->>H: Get
    H->>H: Atoi(X-App-Version-Code); reject if err or <=1
    alt invalid code
        H-->>CL: 400 empty
    end
    H->>UC: Handle{Platform, ClientVersionCode}
    UC->>CR: GetLatestActiveByPlatform(platform)
    CR->>RD: GET app_releases:latest_active:{platform}
    alt miss
        CR->>PG: SELECT ... WHERE platform AND status='active' ORDER BY version_code DESC LIMIT 1
        CR->>RD: SET TTL
    end
    alt no active release OR client >= latest
        UC-->>H: {false,false,nulls}
    else update available
        UC->>UC: forceUpdate = isMandatory OR client < minSupportedCode
        UC->>PG: Get artifact by release_id (no cache)
        UC->>RD: GET release_notes:{id}:fa → miss → Replica
        UC-->>H: full result
    end
    H-->>CL: 200 + CheckUpdateResponse
```

**الگوریتم تصمیم (مرجع):**

```text
latest = GetLatestActiveByPlatform(platform)   # status=active, max versionCode

if not found:
    return up-to-date

if clientVersionCode >= latest.versionCode:
    return up-to-date

updateAvailable = true
forceUpdate     = latest.isMandatory OR clientVersionCode < latest.minSupportedCode

artifact = GetByReleaseID(latest.id)           # optional
notes    = GetByReleaseAndLocale(latest.id, "fa")  # locale ثابت؛ بدون Accept-Language
```

**Componentها:** Gateway (خارج از سرویس)، Header middlewares، Handler، Query Handler، Cached repos، Redis، PostgreSQL Replica.
**Events:** ندارد.
**Database:** در بهترین حالت ۱ خواندن Redis؛ در حالت آپدیت: latest + artifact + notes.
**Success:** همیشه `200` برای منطق تصمیم.
**Failure:** فقط validation/auth/infra.

### 6. Behavioral Requirements

| مورد | رفتار |
|---|---|
| Idempotency | ✅ |
| Side Effects | ممکن است کش `latest_active` و `release_notes:{id}:fa` را پر کند |
| State Prerequisites | ندارد؛ نبود انتشار فعال هم پاسخ معتبر است |
| Concurrency | ایمن؛ فقط خواندن |
| Retry | امن؛ برای UX موبایل با backoff کوتاه توصیه می‌شود |
| Timeout | توصیهٔ کلاینت: `5s` با fallback به رفتار offline |
| Rate Limit | ندارد در سرویس؛ در Gateway بر اساس `X-Device-ID` توصیه می‌شود |
| Pagination / Sorting / Filtering | ندارد |
| Rollout | فیلد `rolloutPercentage` در تصمیم‌گیری **استفاده نمی‌شود** |
| Locale | فقط `fa`؛ `Accept-Language` پشتیبانی نمی‌شود |

**جدول تصمیم نمونه** (آخرین active: `versionCode=142`, `minSupportedCode=120`):

| Client Code | isMandatory | updateAvailable | forceUpdate |
|---|---|---|---|
| `150` | any | `false` | `false` |
| `142` | any | `false` | `false` |
| `130` | `false` | `true` | `false` |
| `130` | `true` | `true` | `true` |
| `119` | `false` | `true` | `true` |
| `119` | `true` | `true` | `true` |
| any (no active) | — | `false` | `false` |
| `0`/`1`/`abc` | — | — | `400` |

### 7. Authentication & Authorization

| مورد | مقدار |
|---|---|
| Authentication Method | Header presence check (نه token validation) |
| Required Token / Credential | چهار هدر هویت/پلتفرم/نسخه |
| Required Role | ندارد |
| Required Permission / Scope | ندارد |
| مسئولیت واقعی AuthN | **API Gateway** باید توکن را اعتبارسنجی و هدرها را تزریق کند |
| بدون هدر | `401` (بدون `WWW-Authenticate`) |
| Basic Auth ادمین | به‌تنهایی کافی نیست؛ این مسیر گروه جداگانه‌ای است |

### 8. State Prerequisites

| پیش‌شرط | اگر نقض شود |
|---|---|
| چهار هدر غیرخالی | `401` |
| `X-App-Version-Code` عدد `> 1` | `400` |
| وجود انتشار active | لازم نیست؛ پاسخ «به‌روز» |
| وجود artifact/notes برای آخرین active | لازم نیست؛ فیلدها `null` |

### 9. Side Effects

| نوع | اثر |
|---|---|
| Database Changes | ندارد |
| Cache Changes | در miss: پر کردن `app_releases:latest_active:{platform}` و/یا `release_notes:{id}:fa` |
| Published Events | ندارد |
| External Service Calls | ندارد (دانلود فایل توسط خود کلاینت از CDN انجام می‌شود) |
| Notifications / File Ops | ندارد |





# بخش C — پیوست‌ها

## C.1 ماتریس سریع اندپوینت‌ها

| API | Method | Auth | Idempotent | Writes DB | Touches Cache | Events |
|---|---|---|---|---|---|---|
| Health | GET | — | ✅ | ❌ (ping only) | ❌ | ❌ |
| Create Release | POST | Basic | ❌ (`409` on retry) | ✅ Primary TX | invalidate `latest_active` | ❌ |
| List Releases | GET | Basic | ✅ | ❌ Replica | ❌ | ❌ |
| Get Release | GET | Basic | ✅ | ❌ Replica | fill `by_id` | ❌ |
| Inactivate | PATCH | Basic | ✅ | ✅ UPDATE | invalidate `by_id` (+ `latest_active` if was active) | ❌ |
| Check Update | GET | Headers | ✅ | ❌ Replica | fill `latest_active` / notes | ❌ |

## C.2 کلیدهای کش مرتبط با API

| کلید Redis | خوانده می‌شود توسط | نوشته می‌شود توسط | حذف می‌شود توسط | TTL |
|---|---|---|---|---|
| `app_releases:latest_active:{platform}` | Check Update | Check Update (miss) | Create Release (همیشه)؛ Inactivate (فقط اگر قبلی active بود) | `redis.cache_ttl` (در YAMLهای فعلی `48h`) |
| `app_releases:by_id:{uuid}` | Get Release؛ Inactivate (خواندن اولیه) | Get Release (miss) | Inactivate | همان |
| `release_notes:{uuid}:{locale}` | Check Update (`fa`) | Check Update (miss) | — (invalidation ندارد) | همان |

سیاست: حالت «یافت نشد» کش نمی‌شود. خطای Redis fail-open است (خواندن → DB؛ نوشتن/حذف → فقط لاگ).

## C.3 قرارداد نام‌گذاری فیلدهای مشترک

### ReleaseListItem (پاسخ مشترک List / Inactivate / پایهٔ Detail)

| JSON Field | DB Column | Type |
|---|---|---|
| `id` | `id` | UUID |
| `platform` | `platform` | string enum |
| `versionName` | `version_name` | string |
| `versionCode` | `version_code` | int |
| `minSupportedCode` | `min_supported_code` | int |
| `status` | `status` | string enum |
| `rolloutPercentage` | `rollout_percentage` | int |
| `isMandatory` | `is_mandatory` | bool |
| `releaseDate` | `release_date` | RFC3339 \| null |
| `createdAt` | `created_at` | RFC3339 |
| `updatedAt` | `updated_at` | RFC3339 |

### Artifact (پاسخ ادمین)

| JSON Field | DB Column |
|---|---|
| `id` | `id` |
| `downloadUrl` | `download_url` |
| `fileSizeBytes` | `file_size_bytes` |
| `sha256` | `sha256` |
| `apkSignatureSha256` | `apk_signature_sha256` |
| `createdAt` | `created_at` |

در پاسخ کلاینت (`check-update`) فیلدهای `id` و `createdAt` حذف می‌شوند.

## C.4 راهنمای سریع یکپارچه‌سازی کلاینت

### اپ موبایل

1. در استارت‌آپ / resume، `GET /client/check-update` را با چهار هدر صدا بزنید.
2. اگر `updateAvailable=false` → ادامهٔ عادی.
3. اگر `updateAvailable=true` و `forceUpdate=false` → UI اختیاری (نمایش notes، دکمهٔ بعداً/دانلود).
4. اگر `forceUpdate=true` → بلاک کردن اپ تا دانلود/نصب موفق.
5. پیش از نصب: `sha256` (و در صورت وجود `apkSignatureSha256`) را روی فایل بررسی کنید.
6. در خطاهای شبکه/`500`: به رفتار offline عقب‌نشینی کنید؛ اپ را قفل نکنید مگر سیاست محصول خلاف آن باشد.
7. `400`/`401` را به‌عنوان باگ پیکربندی کلاینت/گیت‌وی درمان کنید، نه به‌عنوان «به‌روز هستی».

### پنل ادمین

1. Basic Auth را روی TLS ارسال کنید.
2. برای انتشار جدید: ابتدا فایل را روی CDN بگذارید، سپس `POST /releases` با `downloadUrl` مطلق https.
3. برای انتشار تدریجی/پیش‌نویس: با `status=inactiva` بسازید؛ بعداً مسیر فعال‌سازی از طریق API وجود **ندارد** — وضعیت `active` فقط در لحظهٔ ایجاد قابل تنظیم است.
4. برای از رده خارج کردن: `PATCH .../inactivate`.
5. همهٔ خطاها بدنه ندارند؛ برای دیباگ `X-Request-Id` را لاگ کنید و از تیم ops لاگ سرور را بخواهید.

## C.5 محدودیت‌های قراردادی مهم (باید بدانید)

این موارد رفتار واقعی API هستند و نباید در کلاینت اشتباه فرض شوند:

| موضوع | واقعیت |
|---|---|
| بدنهٔ خطا | همیشه خالی (به‌جز 404 مسیر ناشناختهٔ Gin) |
| Application Error Code | وجود ندارد |
| `403` / `405` / `429` | تولید نمی‌شوند |
| Rollout percentage | ذخیره می‌شود؛ در `check-update` اثر ندارد |
| Locale در کلاینت | فقط `fa` |
| فعال‌سازی مجدد انتشار | API ندارد |
| ویرایش / حذف انتشار | API ندارد |
| `Idempotency-Key` | پشتیبانی نمی‌شود |
| Rate limit | در سرویس نیست |
| OpenAPI/Swagger | تولید نمی‌شود؛ همین سند SoT است |
| Inactivate در محیط فعلی | ممکن است به‌خاطر سیم‌کشی Replica → `500` بدهد (TD-1) |
| Platform header نامعتبر | ممکن است به‌جای `400` پاسخ «به‌روز» بدهد (TD-2) |

## C.6 نمونه‌های curl یک‌جا

```bash
# Health
curl -i https://api.example.com/health

# Create release
curl -i -X POST https://api.example.com/api/app-version/v1/releases \
  -u 'admin:secret' -H 'Content-Type: application/json' -d @release.json

# List
curl -i -u 'admin:secret' \
  'https://api.example.com/api/app-version/v1/releases?status=active&page=1&page_size=20'

# Get by id
curl -i -u 'admin:secret' \
  https://api.example.com/api/app-version/v1/releases/6f1c8a2e-3b4d-4e5f-9a0b-1c2d3e4f5a6b

# Inactivate
curl -i -X PATCH -u 'admin:secret' \
  https://api.example.com/api/app-version/v1/releases/6f1c8a2e-3b4d-4e5f-9a0b-1c2d3e4f5a6b/inactivate

# Check update
curl -i https://api.example.com/api/app-version/v1/client/check-update \
  -H 'X-User-ID: 42' \
  -H 'X-Device-ID: device-abc' \
  -H 'X-Platform-Id: Android' \
  -H 'X-App-Version-Code: 130'
```

## C.7 نگاشت سند ↔ کد

| بخش سند | محل کد |
|---|---|
| مسیرها و گروه‌ها | `internal/presentation/http/router/router.go` |
| Basic Auth | `internal/presentation/http/middleware/admin_auth.go` |
| هدرهای کلاینت | `internal/presentation/http/middleware/headers.go` |
| سیاست خطای خالی | `internal/presentation/http/handler/errors.go` |
| اعتبارسنجی Create | `internal/presentation/http/dto/create_release_request.go` |
| تصمیم Check Update | `internal/application/query/check_update.go` |
| ایجاد اتمیک | `internal/application/command/create_release.go` |
| غیرفعال‌سازی | `internal/application/command/deactivate_release.go` |
| اسکیما | `src/migrations/*.up.sql` |

---

> پایان سند. برای معماری داخلی، دامنه، و بدهی فنی به [`ARCHITECTURE.md`](./ARCHITECTURE.md) مراجعه کنید.

