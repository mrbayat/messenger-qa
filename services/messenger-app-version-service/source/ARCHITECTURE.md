# ARCHITECTURE — messenger-app-version-service

> این سند مرجعِ کاملِ **معماری** و **منطق کسب‌وکار** این میکروسرویس است. هدف این است که خواننده بدون خواندن کد، بتواند بفهمد سرویس چه مسئله‌ای را حل می‌کند، چه قواعدی دارد، هر لایه چه مسئولیتی دارد، داده کجا و چگونه ذخیره/کش می‌شود، و هر درخواست HTTP دقیقاً چه مسیری را طی می‌کند.
>
> مبنای این سند: Go 1.25 — کامیت `76cace7`. نسخهٔ سرویس در کد ثابت نیست و در زمان اجرا از کلید Vault `OTEL_SERVICE_VERSION` خوانده می‌شود.

## فهرست

1. [نمای کلی و مسئلهٔ کسب‌وکار](#1-نمای-کلی-و-مسئلهٔ-کسبوکار)
2. [واژه‌نامهٔ دامنه](#2-واژهنامهٔ-دامنه)
3. [قواعد کسب‌وکار (Business Rules)](#3-قواعد-کسبوکار-business-rules)
4. [معماری کلی: Hexagonal + CQRS](#4-معماری-کلی-hexagonal--cqrs)
5. [ساختار پوشه‌ها](#5-ساختار-پوشهها)
6. [لایهٔ Domain](#6-لایهٔ-domain)
7. [پورت‌ها (Ports)](#7-پورتها-ports)
8. [لایهٔ Application (Use Cases)](#8-لایهٔ-application-use-cases)
9. [لایهٔ Presentation (HTTP)](#9-لایهٔ-presentation-http)
10. [قرارداد API (به‌تفصیل)](#10-قرارداد-api-بهتفصیل)
11. [لایهٔ Infrastructure](#11-لایهٔ-infrastructure)
12. [مدل داده و مهاجرت‌ها](#12-مدل-داده-و-مهاجرتها)
13. [استراتژی کش و Invalidation](#13-استراتژی-کش-و-invalidation)
14. [جریان‌های End-to-End](#14-جریانهای-end-to-end)
15. [Composition Root و چرخهٔ حیات](#15-composition-root-و-چرخهٔ-حیات)
16. [دغدغه‌های عرضی (Cross-cutting)](#16-دغدغههای-عرضی-cross-cutting)
17. [امنیت](#17-امنیت)
18. [پیکربندی (Configuration)](#18-پیکربندی-configuration)
19. [تست](#19-تست)
20. [Build، اجرا و CI/CD](#20-build-اجرا-و-cicd)
21. [محدودیت‌ها، ناسازگاری‌ها و بدهی فنی](#21-محدودیتها-ناسازگاریها-و-بدهی-فنی)
22. [راهنمای توسعهٔ قابلیت جدید](#22-راهنمای-توسعهٔ-قابلیت-جدید)

---

## 1. نمای کلی و مسئلهٔ کسب‌وکار

### 1.1 این سرویس چه کاری انجام می‌دهد؟

`app-version-service` مرجعِ واحدِ **نسخه‌های منتشرشدهٔ اپلیکیشن موبایل مسنجر** است. دو گروه مخاطب دارد:

| مخاطب | نیاز | نحوهٔ پاسخ |
|---|---|---|
| **اپلیکیشن موبایل (Client)** | «آیا نسخهٔ جدیدی وجود دارد؟ آیا به‌روزرسانی اجباری است؟ فایل را از کجا بگیرم و چطور صحتش را بررسی کنم؟ تغییرات چه بوده؟» | یک اندپوینت خواندنی و سبک: `GET /api/app-version/v1/client/check-update` |
| **ادمین / پنل انتشار** | «ثبت یک نسخهٔ جدید همراه با فایل نصب و متن تغییرات، مشاهدهٔ فهرست نسخه‌ها، و از رده خارج کردن یک نسخه» | چهار اندپوینت مدیریتی زیر `/api/app-version/v1` که با HTTP Basic Auth محافظت می‌شوند |

به‌بیان دیگر این سرویس یک **Release Registry + Update Decision Engine** است:

- **Registry**: نگه‌داری متادیتای هر انتشار (پلتفرم، نام و کد نسخه، حداقل نسخهٔ پشتیبانی‌شده، وضعیت، درصد rollout، اجباری بودن، تاریخ انتشار) + آرتیفکت قابل دانلود + یادداشت‌های انتشار چندزبانه.
- **Decision Engine**: با گرفتن «پلتفرم» و «کد نسخهٔ فعلی کلاینت»، تصمیم می‌گیرد که آیا آپدیت وجود دارد (`updateAvailable`) و آیا اجباری است (`forceUpdate`).

### 1.2 مرزهای سرویس (چه کاری انجام نمی‌دهد)

- **فایل اپلیکیشن را میزبانی نمی‌کند.** فقط یک `downloadUrl` مطلق با اسکیم `https` ذخیره می‌شود؛ فایل روی CDN/Storage بیرونی است.
- **احراز هویت کاربر نهایی را انجام نمی‌دهد.** برای اندپوینت کلاینت فقط *وجودِ* هدرهای هویتی (`X-User-ID`، `X-Device-ID`) الزامی است و اعتبارسنجی آن‌ها وظیفهٔ گیت‌وی است.
- **پیام/رویداد منتشر نمی‌کند.** هیچ Kafka/Queue در سرویس وجود ندارد؛ وابستگی‌های زیرساختیِ زمان اجرا فقط **PostgreSQL** و **Redis** هستند. **HashiCorp Vault** فقط در زمان راه‌اندازی (یک‌بار) برای خواندن secretها استفاده می‌شود و پس از آن توکن باطل می‌شود (بخش ۱۸).
- **مدیریت مرحله‌ای rollout را اجرا نمی‌کند.** فیلد `rolloutPercentage` ذخیره و برگردانده می‌شود ولی در تصمیم‌گیریِ `check-update` هیچ نقشی ندارد (بخش ۲۱ را ببینید).
- **ویرایش (Update) و حذف (Delete) انتشار را از طریق API ارائه نمی‌دهد.** متدهای متناظر در repository وجود دارند اما به هیچ use case/route وصل نشده‌اند.

### 1.3 جایگاه سرویس در اکوسیستم

```mermaid
flowchart LR
    subgraph Clients
      APP[Mobile App<br/>Android / iOS]
      PANEL[Admin Panel]
    end

    GW[API Gateway / Reverse Proxy<br/>TLS termination + identity headers]

    subgraph SVC[app-version-service]
      HTTP[HTTP API<br/>Gin]
    end

    PG[(PostgreSQL<br/>Primary + Replica via HAProxy)]
    RD[(Redis<br/>cache)]
    OTEL[[OTel Collector<br/>OTLP gRPC]]
    VAULT[(Vault KV v2<br/>secrets)]
    CDN[/CDN / Object Storage<br/>APK / IPA files/]

    APP --> GW
    PANEL --> GW
    GW --> HTTP
    HTTP --> PG
    HTTP --> RD
    HTTP -.traces / metrics / logs.-> OTEL
    HTTP -.فقط در راه‌اندازی.-> VAULT
    APP -.download artifact.-> CDN
```

---

## 2. واژه‌نامهٔ دامنه

| اصطلاح | نوع | توضیح |
|---|---|---|
| **AppRelease** | Aggregate Root | یک انتشار مشخص از اپلیکیشن برای یک پلتفرم. کلید طبیعی: `(platform, versionCode)` که در پایگاه داده `UNIQUE` است. |
| **ReleaseArtifact** | Entity (۱:۱ با AppRelease) | فایل قابل دانلودِ آن انتشار: آدرس، حجم، هش `sha256` و به‌صورت اختیاری `apkSignatureSha256`. هر انتشار حداکثر **یک** آرتیفکت دارد (`UNIQUE(release_id)`). |
| **ReleaseNote** | Entity (۱:N با AppRelease) | یادداشت‌های انتشار برای یک `locale` خاص. کلید یگانه: `(release_id, locale)`. محتوا در ستون `JSONB` نگه‌داری می‌شود و دامنه شکلی به آن تحمیل نمی‌کند (عملاً آرایه‌ای از رشته‌ها). |
| **Platform** | Value Object | فقط دو مقدار مجاز: `Android` و `IOS` (حساس به حروف بزرگ/کوچک). |
| **Status** | Value Object | چرخهٔ حیات انتشار: `active`، `deprecated`، `inactiva`. مقدار پیش‌فرض `inactiva`. |
| **VersionCode** | int | شمارندهٔ صحیح و صعودیِ نسخه؛ مبنای همهٔ مقایسه‌ها و مرتب‌سازی‌ها (نه `versionName`). |
| **VersionName** | string(≤۵۰) | نامِ نمایشیِ نسخه (مثل `1.4.2`) — صرفاً برای نمایش، بدون معنای مقایسه‌ای. |
| **MinSupportedCode** | int | حداقل `versionCode` که هنوز پشتیبانی می‌شود. کلاینت پایین‌تر از این مقدار مجبور به آپدیت است. |
| **Latest Active Release** | مفهوم مشتق | برای هر پلتفرم، انتشاری با `status = active` که بیشترین `versionCode` را دارد. مبنای تصمیم `check-update`. |
| **Rollout Percentage** | int 0..100 | درصد کاربرانِ هدفِ انتشار تدریجی. **فعلاً فقط ذخیره می‌شود.** |
| **Correlation ID / Request ID** | string | شناسهٔ ردگیری هر درخواست (هدر `X-Request-Id`)؛ اگر کلاینت نفرستد، خودِ سرویس می‌سازد (`req_xxxxxxxx`). |

### چرخهٔ حیات وضعیت انتشار

```mermaid
stateDiagram-v2
    [*] --> inactiva : ایجاد بدون status (پیش‌فرض)
    [*] --> active : ایجاد با status=active
    [*] --> deprecated : ایجاد با status=deprecated
    active --> inactiva : PATCH /releases/:id/inactivate
    deprecated --> inactiva : PATCH /releases/:id/inactivate
    inactiva --> inactiva : PATCH (idempotent)
    note right of active
      تنها وضعیتی که در تصمیم check-update
      دیده می‌شود.
    end note
    note right of deprecated
      امروز هیچ رفتار متفاوتی ندارد؛
      مثل inactiva از دید کلاینت نامرئی است.
    end note
```

نکتهٔ مهم: هیچ گذارِ «فعال‌سازی» (`-> active`) در API وجود ندارد. یک انتشار فقط در لحظهٔ ایجاد می‌تواند `active` شود و بعد از آن تنها گذارِ ممکن، غیرفعال‌سازی است.

---

## 3. قواعد کسب‌وکار (Business Rules)

قواعد در سه سطح اعمال می‌شوند. این تفکیک عمدی است:

| سطح | مکان | نقش |
|---|---|---|
| **اعتبارسنجی ورودی (شکلی/فیلدی)** | `presentation/http/dto` | پیام خطای فیلد‌به‌فیلد تولید می‌کند (برای لاگ سرور)، مقادیر را نرمال می‌کند (trim، lowercase کردن هش‌ها، تبدیل به UTC) و Value Object می‌سازد. |
| **ناوردایی‌های Aggregate** | `domain/release` | قواعدی که هرگز نباید نقض شوند، مستقل از HTTP و SQL. |
| **قواعد فرایندی/هم‌ارکستراسیون** | `application/command`, `application/query` | قواعدی که به چند موجودیت یا به زمان/کش مربوط‌اند. |

### 3.1 ناوردایی‌های AppRelease (`domain/release/app_release.go`)

`Validate()` به‌ترتیب بررسی می‌کند و در اولین خطا متوقف می‌شود:

| # | قاعده | خطای دامنه |
|---|---|---|
| BR-1 | `platform` باید یکی از `Android` یا `IOS` باشد | `ErrInvalidPlatform` |
| BR-2 | `status` باید یکی از `active`/`deprecated`/`inactiva` باشد | `ErrInvalidStatus` |
| BR-3 | `versionName` نباید خالی باشد | `ErrEmptyVersionName` |
| BR-4 | `versionCode >= 0` | `ErrInvalidVersionCode` |
| BR-5 | `minSupportedCode >= 0` | `ErrInvalidMinSupportedCode` |
| BR-6 | `minSupportedCode <= versionCode` | `ErrMinSupportedExceedsVersion` |
| BR-7 | `0 <= rolloutPercentage <= 100` | `ErrInvalidRolloutPercentage` |

`NewAppRelease` یک `uuid.New()` تولید می‌کند و `createdAt/updatedAt` را دست نمی‌زند؛ این دو ستون مالکیتشان در پایگاه داده است (`DEFAULT now()`) و توسط `RETURNING` به موجودیت برگردانده می‌شوند.

### 3.2 قواعد ایجاد انتشار (`application/command/create_release.go`)

| # | قاعده |
|---|---|
| BR-8 | اگر `status = active` باشد و `releaseDate` ارسال نشده باشد، تاریخ انتشار روی **زمان حال (UTC)** تنظیم می‌شود. برای وضعیت‌های دیگر، `releaseDate` می‌تواند `NULL` بماند. |
| BR-9 | انتشار + آرتیفکت + همهٔ یادداشت‌ها در **یک تراکنش واحد** نوشته می‌شوند. شکست هر یک ⇒ rollback کامل. |
| BR-10 | آرتیفکت و یادداشت‌ها با `Upsert` نوشته می‌شوند (`ON CONFLICT` روی `release_id` و `(release_id, locale)`)، پس ایجادِ مجدد آن‌ها بی‌خطر (idempotent) است. |
| BR-11 | پس از commit، کلید کش «آخرین انتشار فعالِ پلتفرم» **بی‌قید‌وشرط** حذف می‌شود (حتی اگر انتشار جدید `active` نباشد) — انتخابی محافظه‌کارانه به‌نفع درستی. |
| BR-12 | خطای Redis در مرحلهٔ invalidation نادیده گرفته می‌شود؛ نوشتنِ موفق در پایگاه داده نباید به‌خاطر کش شکست بخورد (fail-open). |
| BR-13 | تخطی از `UNIQUE (platform, version_code)` به `domain.ErrConflict` نگاشت می‌شود ⇒ پاسخ `409`. |

### 3.3 قواعد غیرفعال‌سازی (`application/command/deactivate_release.go`)

| # | قاعده |
|---|---|
| BR-14 | ابتدا انتشار خوانده می‌شود؛ اگر وجود نداشته باشد `ErrNotFound` ⇒ `404`. |
| BR-15 | وضعیت به `inactiva` تغییر می‌کند و `updated_at = now()` می‌شود. عمل idempotent است. |
| BR-16 | کش `by_id` آن انتشار **همیشه** حذف می‌شود (وضعیتش تغییر کرده). |
| BR-17 | کش `latest_active` پلتفرم **فقط** وقتی حذف می‌شود که وضعیت *قبلی* `active` بوده باشد — بهینه‌سازی برای پرهیز از invalidation بی‌مورد. |

### 3.4 قواعد تصمیم به‌روزرسانی (`application/query/check_update.go`)

الگوریتم دقیقاً به این ترتیب:

```text
latest = GetLatestActiveByPlatform(platform)      # active با بزرگ‌ترین versionCode

اگر latest یافت نشد:
    return { updateAvailable: false, forceUpdate: false }      # BR-18

اگر clientVersionCode >= latest.versionCode:
    return { updateAvailable: false, forceUpdate: false }      # BR-19

updateAvailable = true
forceUpdate     = latest.isMandatory  OR  clientVersionCode < latest.minSupportedCode   # BR-20

artifact = GetByReleaseID(latest.id)              # نبودش خطا نیست → null      # BR-21
note     = GetByReleaseAndLocale(latest.id, "fa") # نبودش خطا نیست → null      # BR-22
```

| # | قاعده |
|---|---|
| BR-18 | اگر پلتفرم هیچ انتشار فعالی نداشته باشد، پاسخ «به‌روز هستی» است، نه خطا. |
| BR-19 | کلاینتی که `versionCode` او مساوی یا بزرگ‌تر از آخرین فعال است، آپدیت ندارد (نسخه‌های بتا/جلوتر هم آپدیت نمی‌گیرند). |
| BR-20 | `forceUpdate` با **یا** (OR) محاسبه می‌شود: یا انتشار `isMandatory` است، یا نسخهٔ کلاینت از `minSupportedCode` پایین‌تر است. |
| BR-21 | نبودن آرتیفکت خطا نیست؛ `artifact: null` برگردانده می‌شود (کلاینت باید این حالت را مدیریت کند). |
| BR-22 | یادداشت انتشار **فقط برای locale ثابتِ `fa`** خوانده می‌شود. هیچ پردازش `Accept-Language` وجود ندارد. اگر یادداشت `fa` نباشد، `releaseNotes: null`. |
| BR-23 | `status = deprecated` از دید کلاینت مانند `inactiva` است؛ هیچ رفتار خاصی ندارد. |

#### جدول تصمیم `check-update`

فرض: پلتفرم `Android`، آخرین فعال `versionCode=142`، `minSupportedCode=120`.

| `X-App-Version-Code` | `isMandatory` | نتیجه |
|---|---|---|
| `150` | هر مقدار | `updateAvailable=false`, `forceUpdate=false` |
| `142` | هر مقدار | `updateAvailable=false`, `forceUpdate=false` |
| `130` | `false` | `updateAvailable=true`, `forceUpdate=false` |
| `130` | `true` | `updateAvailable=true`, `forceUpdate=true` |
| `119` | `false` | `updateAvailable=true`, `forceUpdate=true` (زیر `minSupportedCode`) |
| `119` | `true` | `updateAvailable=true`, `forceUpdate=true` |
| هر مقدار، ولی هیچ انتشار `active`ی موجود نیست | — | `updateAvailable=false`, `forceUpdate=false` |
| `0` یا `1` یا غیرعددی | — | `400` (اعتبارسنجی هندلر: باید عددِ بزرگ‌تر از ۱ باشد) |

### 3.5 قواعد صفحه‌بندی و فیلترِ فهرست (`application/query/list_releases.go` + هندلر)

| # | قاعده |
|---|---|
| BR-24 | `page` پیش‌فرض `1`، حداقل `1`. `page_size` پیش‌فرض `20`، حداقل `1`، حداکثر `100`. |
| BR-25 | `offset = (page - 1) * page_size` و `limit = page_size`. |
| BR-26 | فیلترها با **AND** ترکیب می‌شوند: `version_name` (زیررشته‌ای، غیرحساس به حروف — `ILIKE %v%`)، `version_code` (تطابق دقیق)، `status` (تطابق دقیق). |
| BR-27 | مرتب‌سازی ثابت و غیرقابل تغییر: `ORDER BY version_code DESC`. |
| BR-28 | `totalItems` با یک کوئری `count(*)` روی همان فیلتر گرفته می‌شود؛ `totalPages = ceil(totalItems / pageSize)`. |
| BR-29 | نام پارامترهای query به‌صورت `snake_case` است، در حالی که بدنه/پاسخ JSON کاملاً `camelCase` است (کنوانسیون پروژه). |

### 3.6 قواعد اعتبارسنجی ورودیِ ایجاد انتشار (`dto/create_release_request.go`)

بدنهٔ درخواست با `StrictDecode` خوانده می‌شود: فیلد ناشناخته، JSON نامعتبر، یا داده‌های اضافی بعد از مقدارِ JSON ⇒ `400`. همهٔ فیلدها اشاره‌گر (pointer) هستند تا «ارسال‌نشده» از «صفر» قابل تفکیک باشد.

| فیلد | الزام | قاعده |
|---|---|---|
| `platform` | الزامی | پس از trim، باید `Android` یا `IOS` باشد |
| `versionName` | الزامی | غیرخالی، حداکثر ۵۰ کاراکتر |
| `versionCode` | الزامی | عدد صحیح **اکیداً مثبت** (`> 0`) |
| `minSupportedCode` | الزامی | عدد صحیح **اکیداً مثبت** و `<= versionCode` |
| `isMandatory` | اختیاری | پیش‌فرض `false` |
| `rolloutPercentage` | اختیاری | پیش‌فرض `100`، بازهٔ `0..100` |
| `status` | اختیاری | پیش‌فرض `inactiva`، یکی از سه مقدار مجاز |
| `releaseDate` | اختیاری | `RFC3339`؛ رشتهٔ خالی = ارسال‌نشده؛ به UTC تبدیل می‌شود |
| `artifact` | **الزامی** | شیء غیر‌`null` |
| `artifact.downloadUrl` | الزامی | URL مطلق با اسکیم **`https`** و host غیرخالی |
| `artifact.fileSizeBytes` | الزامی | `> 0` |
| `artifact.sha256` | الزامی | دقیقاً ۶۴ کاراکتر هگز؛ به حروف کوچک نرمال می‌شود |
| `artifact.apkSignatureSha256` | اختیاری | اگر آمد و غیرخالی بود: ۶۴ هگز، lowercase؛ خالی = نادیده |
| `releaseNotes` | اختیاری | آرایه؛ می‌تواند نباشد |
| `releaseNotes[i].locale` | الزامی (اگر آیتم هست) | غیرخالی، حداکثر ۱۰ کاراکتر، **بدون تکرار** در آرایه |
| `releaseNotes[i].notes` | الزامی (اگر آیتم هست) | آرایهٔ غیرخالی از رشته‌ها؛ هیچ عضوی نباید خالی/فقط‌فاصله باشد |

نکتهٔ ذخیره‌سازی: `notes` به‌صورت `json.Marshal([]string)` سریالایز و در ستون `JSONB` نوشته می‌شود؛ یعنی در پایگاه داده یک آرایهٔ JSON از رشته‌ها است و در پاسخ‌ها هم بدون تغییر (`json.RawMessage`) عبور می‌کند.

---

## 4. معماری کلی: Hexagonal + CQRS

سرویس روی **Hexagonal Architecture (Ports & Adapters)** بنا شده و در لایهٔ Application از تفکیک **CQRS** (فرمان/پرسش) استفاده می‌کند.

### 4.1 قانون وابستگی

جهت وابستگی همیشه **به‌سمت درون** است:

```text
presentation ──┐
               ├──> application ──> domain
infrastructure ┘
```

- `domain` به هیچ چیز بیرونی وابسته نیست (تنها `uuid` و کتابخانهٔ استاندارد). هیچ ارجاعی به Gin، pgx یا Redis در آن نیست.
- `application` فقط به `domain` و پورت‌های آن وابسته است. هیچ SQL و هیچ مفهوم HTTP در آن نیست.
- `infrastructure` و `presentation` **پیاده‌سازی‌کنندهٔ** پورت‌ها یا **مصرف‌کنندهٔ** use case‌ها هستند.
- تنها جایی که پیاده‌سازی‌های واقعی (concrete) را می‌شناسد `internal/composition` است.

```mermaid
flowchart TB
    subgraph PRES["presentation/http — Adapter ورودی"]
      R[router]
      MW[middleware]
      H[handlers]
      D[dto]
      B[binding]
    end

    subgraph APP["application — Use Cases (CQRS)"]
      CMD["command<br/>CreateRelease · DeactivateRelease"]
      QRY["query<br/>CheckUpdate · GetRelease · ListReleases"]
    end

    subgraph DOM["domain — قلب سیستم"]
      ENT["release<br/>AppRelease · Artifact · Note · Platform · Status"]
      ERR[errors]
      PORT["port<br/>ReleaseRepository · ArtifactRepository<br/>NoteRepository · ReleaseCache · UnitOfWork"]
    end

    subgraph INFRA["infrastructure — Adapter خروجی"]
      PGR["persistence/postgres<br/>repositories · UnitOfWork · pools"]
      RDS["cache/redis<br/>cache-aside decorators · invalidator"]
      LOG[logging]
    end

    CFG["internal/config<br/>YAML + Vault (confkit)"]
    COMP["composition/root.go<br/>Manual DI"]

    R --> H --> APP
    H --> D
    H --> B
    APP --> PORT
    APP --> ENT
    PGR -.implements.-> PORT
    RDS -.implements.-> PORT
    RDS -->|decorates| PGR
    COMP --> PRES
    COMP --> APP
    COMP --> INFRA
    COMP --> CFG
    PGR -->|ConfigFromApp| CFG
```

`internal/config` بیرون از لایه‌های هگزاگونال قرار دارد: فقط `cmd/*`، `composition` و `persistence/postgres` (برای نگاشت `postgres.ConfigFromApp`) آن را import می‌کنند؛ `domain` و `application` هیچ وابستگی‌ای به آن ندارند.

### 4.2 چرا CQRS؟

- **فرمان‌ها (Command)** حالت را تغییر می‌دهند و به `UnitOfWork` (تراکنش روی Primary) یا به repository نوشتنی نیاز دارند، و مسئول invalidate کردن کش هستند.
- **پرسش‌ها (Query)** فقط می‌خوانند، از repository‌های کش‌شده روی Replica استفاده می‌کنند و هیچ عارضه‌ای (side-effect) ندارند.

این تفکیک باعث می‌شود مسیر خواندنِ پرترافیک (`check-update`) بتواند مستقل از مسیر نوشتنِ کم‌ترافیک (پنل ادمین) بهینه شود: کش Redis + Replica برای خواندن، تراکنش روی Primary برای نوشتن.

### 4.3 الگوهای طراحی استفاده‌شده

| الگو | محل | هدف |
|---|---|---|
| Ports & Adapters | `domain/port` + `infrastructure` | معکوس‌سازی وابستگی؛ قابلیت تست بدون زیرساخت |
| Repository | `postgres/*_repository.go` | پنهان‌سازی SQL از use case |
| Unit of Work | `domain/port/unit_of_work.go` + `postgres/unit_of_work.go` | اتمیک‌بودن نوشتنِ چند موجودیت |
| **Decorator** | `redis/CachedReleaseRepository`, `CachedReleaseNoteRepository` | افزودن cache-aside بدون تغییر repository اصلی (با embedding اینترفیس، متدهای غیرکش‌شده خودکار delegate می‌شوند) |
| Command/Query Handler | `application/command`, `application/query` | یک use case = یک تایپ با متد `Handle` |
| Options (Functional) | `redis.New(WithAddress(...), ...)` | ساخت کلاینت با پیکربندی خوانا و اعتبارسنجی‌شده |
| Value Object | `Platform`, `Status` | جلوگیری از عبور رشتهٔ نامعتبر در سیستم |
| Composition Root | `internal/composition/root.go` | DI دستی، بدون فریم‌ورک و بدون reflection |
| Mapper/DTO | `presentation/http/dto` | جداسازی قرارداد بیرونی از مدل دامنه |

---

## 5. ساختار پوشه‌ها

```text
.
├── README.md                    راهنمای اجرا (متن آن از دوران اسکلت پروژه باقی مانده و به‌روز نیست)
├── Makefile                     build / run / migrate
├── docs/
│   ├── ARCHITECTURE.md          همین سند
│   └── REST_API.md              قرارداد کامل REST API
├── config/                      پیکربندی غیرمحرمانه (YAML) به‌ازای هر APP_ENV
│   ├── config.develop.yaml
│   ├── config.qa.yaml
│   └── config.local.yaml        فقط توسعهٔ محلی (در ایمیج Docker حذف می‌شود)
├── devops/
│   ├── .gitlab-ci.yml           دو جریان: develop و qa (هر کدام startup + deploy)
│   ├── docker-compose.yml       سرویس اپ + جاب یک‌بارهٔ migrate + Docker secret برای secret_id
│   ├── dockerfiles/Dockerfile   بیلد دومرحله‌ای، باینری استاتیک
│   ├── pipes-develop/           پایپ‌لاین برانچ develop
│   └── pipes-qa/                پایپ‌لاین برانچ qa
└── src/
    ├── go.mod                   Go 1.25 — Gin, pgx/v5, go-redis/v9, otelkit, confkit, yaml.v3, migrate
    ├── cmd/
    │   ├── server/main.go       نقطهٔ ورود سرویس: config (YAML+Vault) → OTel → composition → serve → graceful shutdown
    │   ├── migrate/main.go      اجراکنندهٔ مهاجرت (up/down/goto/version/force) روی Primary
    │   └── configcheck/main.go  ابزار تشخیصی: بارگذاری کامل config و چاپ آن با secretهای ماسک‌شده
    ├── migrations/              سه مهاجرت up/down (golang-migrate)
    ├── internal/
    │   ├── domain/
    │   │   ├── errors.go              خطاهای سنتینل + IsValidation
    │   │   ├── release/               AppRelease, ReleaseArtifact, ReleaseNote, Platform, Status
    │   │   └── port/                  ۵ پورت خروجی
    │   ├── application/
    │   │   ├── command/               CreateRelease, DeactivateRelease
    │   │   ├── query/                 CheckUpdate, GetRelease, ListReleases
    │   │   └── port/logger.go         حمل Correlation ID در context
    │   ├── config/                    بارگذاری YAML + secretهای Vault (confkit) و اعتبارسنجی fail-fast
    │   ├── infrastructure/
    │   │   ├── logging/               تولید Correlation ID
    │   │   ├── persistence/postgres/  pool دوگانه، نگاشت config (ConfigFromApp)، repositories، UoW، SQL، tracer
    │   │   └── cache/redis/           client، cache-aside، invalidator
    │   ├── presentation/http/
    │   │   ├── router/                تعریف مسیرها و گروه‌ها
    │   │   ├── middleware/            otel, correlation, recovery, logging, adminAuth, headers
    │   │   ├── handler/               ۶ هندلر + نگاشت خطا
    │   │   ├── dto/                   درخواست/پاسخ + اعتبارسنجی فیلدی
    │   │   ├── binding/               StrictDecode
    │   │   ├── errmap/                نگاشت خطا→استاتوس (فعلاً بدون مصرف‌کننده)
    │   │   └── response/              Responder کوچک (Empty/JSON)
    │   ├── composition/root.go        DI دستی + مدیریت closers
    │   └── mocks/mocks.go             mock‌های testify برای همهٔ پورت‌ها
    └── pkg/pool/                worker pool عمومی (فعلاً بدون مصرف‌کننده)
```

---

## 6. لایهٔ Domain

### 6.1 AppRelease (Aggregate Root)

```go
type AppRelease struct {
    ID                uuid.UUID
    Platform          Platform
    VersionName       string
    VersionCode       int
    MinSupportedCode  int
    Status            Status
    RolloutPercentage int
    IsMandatory       bool
    ReleaseDate       *time.Time   // nullable
    CreatedAt         time.Time    // مالکیت: پایگاه داده
    UpdatedAt         time.Time    // مالکیت: پایگاه داده
}
```

- سازندهٔ `NewAppRelease(...)` شناسه می‌سازد، سپس `Validate()` را صدا می‌زند و در صورت خطا **مقدار صفر** برمی‌گرداند (نه شیء نیمه‌ساخته).
- `Validate()` روی گیرندهٔ مقداری (value receiver) است، پس روی هر نمونه (از جمله نمونه‌های خوانده‌شده از DB) قابل فراخوانی است.

### 6.2 Value Object‌ها

```go
type Platform string
const ( PlatformAndroid Platform = "Android"; PlatformIOS Platform = "IOS" )

type Status string
const (
    StatusActive     Status = "active"
    StatusDeprecated Status = "deprecated"
    StatusInactiva   Status = "inactiva"   // املا عمداً "inactiva" است، نه "inactive"
)
const DefaultStatus = StatusInactiva
```

هر دو `Parse*` دارند که در مرز ورودی (DTO/هندلر) استفاده می‌شود و `Valid()` که در `Validate()` دامنه به‌کار می‌رود. تبدیل هنگام خواندن از DB بدون اعتبارسنجی انجام می‌شود (`scanRelease` مستقیماً cast می‌کند) — چون فرض بر این است که داده‌های ذخیره‌شده قبلاً معتبر بوده‌اند.

> املای `inactiva` یک **الزام محصول** است و در کد با کامنت صریح علامت‌گذاری شده تا کسی آن را «اصلاح» نکند.

### 6.3 ReleaseArtifact و ReleaseNote

```go
type ReleaseArtifact struct {
    ID, ReleaseID uuid.UUID
    DownloadURL   string
    FileSizeBytes int64
    SHA256        string
    APKSignatureSHA256 *string   // اختیاری
    CreatedAt     time.Time      // مالکیت: پایگاه داده
}

type ReleaseNote struct {
    ID, ReleaseID uuid.UUID
    Locale        string
    Notes         json.RawMessage   // شکل محتوا توسط دامنه تحمیل نمی‌شود
}
```

- `NewReleaseArtifact` هیچ اعتبارسنجی‌ای انجام نمی‌دهد؛ همهٔ قواعد آرتیفکت (https بودن، ۶۴ هگز بودن هش، مثبت بودن حجم) در DTO اعمال می‌شوند.
- `NewReleaseNote` اگر `locale` خالی باشد آن را با `DefaultLocale` پر می‌کند.

### 6.4 خطاهای دامنه (`domain/errors.go`)

```go
// عمومی
ErrNotFound, ErrConflict, ErrInvalidInput, ErrEmptyValue
// اعتبارسنجی انتشار
ErrInvalidPlatform, ErrInvalidStatus, ErrInvalidRolloutPercentage,
ErrInvalidVersionCode, ErrInvalidMinSupportedCode,
ErrMinSupportedExceedsVersion, ErrEmptyVersionName
```

`IsValidation(err)` به لایهٔ presentation اجازه می‌دهد بدون وابستگی به مقادیر مشخص، خطاهای «تقصیر کلاینت» را تشخیص دهد. همهٔ مقایسه‌ها با `errors.Is` انجام می‌شود، پس wrap کردن با `%w` در لایه‌های پایین بی‌خطر است.

---

## 7. پورت‌ها (Ports)

پنج پورت خروجی، همه در `internal/domain/port`:

### 7.1 `ReleaseRepository`

| متد | مصرف‌کننده | ملاحظات |
|---|---|---|
| `Create(ctx, *AppRelease) error` | CreateRelease (داخل تراکنش) | `RETURNING created_at, updated_at`؛ unique violation → `ErrConflict` |
| `GetByID(ctx, id)` | GetRelease، DeactivateRelease | کش‌شده (cache-aside)؛ نبود رکورد → `ErrNotFound` |
| `UpdateStatus(ctx, id, status)` | DeactivateRelease | `updated_at = now()` و بازگرداندن رکورد کامل |
| `GetLatestActiveByPlatform(ctx, platform)` | CheckUpdate | کش‌شده؛ `ORDER BY version_code DESC LIMIT 1` |
| `List(ctx, filter, limit, offset)` | ListReleases | کوئری پویا با پارامترهای bind‌شده |
| `Count(ctx, filter)` | ListReleases | همان فیلتر، بدون صفحه‌بندی |
| `Update`, `Delete`, `ListByPlatformAndStatus` | — | پیاده‌سازی شده‌اند اما **هیچ مصرف‌کننده‌ای ندارند** |

`ReleaseFilter` با فیلدهای اشاره‌گر مدل شده تا «فیلتر نشده» از «فیلتر با مقدار صفر» قابل تفکیک باشد:

```go
type ReleaseFilter struct {
    VersionName *string  // ILIKE %v%
    VersionCode *int     // =
    Status      *release.Status // =
}
```

### 7.2 `ReleaseArtifactRepository` و `ReleaseNoteRepository`

```go
Upsert(ctx, *ReleaseArtifact) error                       // ON CONFLICT (release_id)
GetByReleaseID(ctx, releaseID) (*ReleaseArtifact, error)  // ErrNotFound

Upsert(ctx, *ReleaseNote) error                                   // ON CONFLICT (release_id, locale)
GetByReleaseID(ctx, releaseID) ([]ReleaseNote, error)             // ORDER BY locale ASC
GetByReleaseAndLocale(ctx, releaseID, locale) (*ReleaseNote, error)  // کش‌شده
```

### 7.3 `ReleaseCache`

```go
InvalidateLatestActive(ctx, platform) error
InvalidateReleaseByID(ctx, id) error
```

قرارداد صریح در کامنت پورت: پیاده‌سازی باید **fail-open** باشد؛ قطعی Redis نباید نوشتنِ موفق را شکست دهد.

### 7.4 `UnitOfWork` و `RepoSet`

```go
type RepoSet interface {
    Release() ReleaseRepository
    ReleaseArtifact() ReleaseArtifactRepository
    ReleaseNote() ReleaseNoteRepository
}

type UnitOfWork interface {
    Do(ctx context.Context, fn func(ctx context.Context, repos RepoSet) error) error
}
```

الگوی callback باعث می‌شود use case هرگز `Begin/Commit/Rollback` نبیند: اگر `fn` خطا بدهد، rollback؛ اگر panic کند، rollback و ادامهٔ panic؛ در غیر این صورت commit.

---

## 8. لایهٔ Application (Use Cases)

هر use case یک struct با وابستگی‌های تزریق‌شده و یک متد `Handle` است. هیچ use case‌ای SQL، هدر HTTP یا کلید Redis نمی‌شناسد.

| Use Case | نوع | وابستگی‌ها | خروجی |
|---|---|---|---|
| `CreateReleaseHandler` | Command | `UnitOfWork`, `ReleaseCache`, `now func() time.Time` | `CreateReleaseResult{Release, Artifact, Notes}` |
| `DeactivateReleaseHandler` | Command | `ReleaseRepository`, `ReleaseCache` | `AppRelease` |
| `CheckUpdateHandler` | Query | `ReleaseRepository`, `ReleaseArtifactRepository`, `ReleaseNoteRepository` | `CheckUpdateResult` |
| `GetReleaseHandler` | Query | همان سه repository | `ReleaseDetail{Release, *Artifact, []Notes}` |
| `ListReleasesHandler` | Query | `ReleaseRepository` | `ListReleasesResult{Releases, TotalItems, Page, PageSize}` |

### 8.1 CreateRelease — جزئیات

```go
// 1) قاعدهٔ زمان: active بدون تاریخ ⇒ الان (UTC)
// 2) ساخت aggregate (اینجا ناوردایی‌ها اعمال می‌شوند)
// 3) ساخت artifact و notes با ReleaseID یکسان
// 4) uow.Do: Create(release) → Upsert(artifact) → Upsert(note) برای هر یادداشت
// 5) پس از commit: InvalidateLatestActive(platform)  ← خطا نادیده گرفته می‌شود
```

تزریق `now` به‌عنوان فیلد، تست BR-8 را قطعی (deterministic) می‌کند.

### 8.2 GetRelease — سه کوئری ثابت، بدون N+1

`GetByID` → `GetByReleaseID(artifact)` → `GetByReleaseID(notes)`.
تفاوت معنایی مهم: نبودن آرتیفکت **حالت معتبر** است (`nil`)، اما نبودن انتشار خطای `404` است. خطای یادداشت‌ها propagate می‌شود (چون `GetByReleaseID` برای لیست، `ErrNotFound` تولید نمی‌کند و آرایهٔ خالی برمی‌گرداند).

### 8.3 CheckUpdate — کم‌هزینه‌ترین مسیر

در حالت خوش‌بینانه (کلاینت به‌روز است) فقط **یک** خواندن انجام می‌شود که آن هم معمولاً از Redis می‌آید. تنها وقتی آپدیت وجود دارد، دو خواندن اضافه (آرتیفکت و یادداشت `fa`) انجام می‌شود.

### 8.4 پورت لاگ/همبستگی (`application/port/logger.go`)

فقط دو تابع برای حمل Correlation ID داخل `context` با کلید خصوصی:

```go
WithCorrelationID(ctx, id) context.Context
CorrelationID(ctx) string
```

---

## 9. لایهٔ Presentation (HTTP)

### 9.1 نقشهٔ مسیرها (`router/router.go`)

```text
حالت Gin از server.run_mode در YAML (debug | test | release؛ هر مقدار دیگر ⇒ release)
  develop/qa: release — local: debug

میدل‌ورهای سراسری (به‌ترتیب):
  1. OtelRoute()    → افزودن http.route و نام‌گذاری span
  2. Correlation()  → خواندن/تولید X-Request-Id و گذاشتن در context و پاسخ
  3. Recovery()     → گرفتن panic، لاگ خطا، پاسخ 500
  4. Logging()      → لاگ پس از پاسخ (info/warn/error بر اساس status)

GET  /health                                        عمومی، بدون احراز هویت

گروه ادمین  /api/app-version/v1   [AdminAuth: HTTP Basic]
  POST   /releases
  GET    /releases
  GET    /releases/:id
  PATCH  /releases/:id/inactivate

گروه کلاینت /api/app-version/v1/client
            [RequireUserID, RequireDeviceID, RequirePlatformID, RequireAppVersionCode]
  GET    /check-update
```

> نکتهٔ مهم: گروه کلاینت **زیر** گروه ادمین نیست؛ یک گروه مستقل با پیشوند طولانی‌تر است، بنابراین Basic Auth ادمین روی آن اعمال نمی‌شود و صرفاً میدل‌ورهای هدری آن را محافظت می‌کنند.

### 9.2 میدل‌ورها

| میدل‌ور | رفتار |
|---|---|
| `OtelRoute` | اگر مسیر با الگو مطابقت داشت، `http.route` (الگو، نه مسیر واقعی) را به span فعال و به labeler متریک اضافه می‌کند و نام span را به `METHOD /pattern` تغییر می‌دهد. استفاده از الگو، cardinality را محدود و از افشای شناسه‌ها جلوگیری می‌کند. |
| `Correlation` | هدر `X-Request-Id` را می‌خواند؛ اگر نبود `req_` + ۴ بایت تصادفی هگز می‌سازد. مقدار را در context و در هدر پاسخ می‌گذارد. |
| `Recovery` | panic را می‌گیرد، با `logkit.Error` لاگ می‌کند و `500` با بدنهٔ خالی برمی‌گرداند. |
| `Logging` | بعد از اجرای هندلر، یک خط لاگ با متد، الگوی مسیر، status، مدت و client IP تولید می‌کند؛ سطح لاگ بر اساس status انتخاب می‌شود (`>=500` error، `>=400` warn، بقیه info). |
| `AdminAuthenticator.Middleware` | HTTP Basic Auth با bcrypt (بخش ۱۷). |
| `RequireUserID/DeviceID/PlatformID/AppVersionCode` | اگر هدرِ متناظر خالی/غایب باشد ⇒ `401` با بدنهٔ خالی؛ در غیر این صورت مقدار در کلید context ذخیره می‌شود. |

هدرهای کلاینت:

| هدر | کلید context | نقش |
|---|---|---|
| `X-User-ID` | `userID` | فقط وجودش الزامی است (برای ردگیری/آینده) |
| `X-Device-ID` | `deviceID` | فقط وجودش الزامی است |
| `X-Platform-Id` | `platformID` | مستقیماً به‌عنوان `Platform` استفاده می‌شود |
| `X-App-Version-Code` | `appVersionCode` | در هندلر به عدد تبدیل و اعتبارسنجی می‌شود |

### 9.3 سیاست پاسخ خطا (بسیار مهم)

`handler/errors.go` سیاست یکنواخت و عمدیِ **«بدنهٔ خالی برای همهٔ خطاها»** را پیاده می‌کند:

```go
writeError(c, err):
    status := statusForError(err)
    logError(c, status, err)   // جزئیات کامل فقط در لاگ سرور
    c.AbortWithStatus(status)  // بدون بدنه
```

| کلاس خطا | status |
|---|---|
| `*dto.ValidationError` | `400` |
| `binding.ErrInvalidJSON` / `ErrUnknownField` / `ErrTrailingData` / `ErrInvalidFieldType` | `400` |
| `domain.ErrNotFound` | `404` |
| `domain.ErrConflict` | `409` |
| هر چیز دیگر | `500` |

کلاینت **هیچ‌گاه** پیام خطا، نام فیلد یا متن خطای زیرین را نمی‌بیند؛ جزئیات فیلدها فقط در لاگ سرور (سطح warn برای 4xx و error برای 5xx) ثبت می‌شوند. این انتخاب سطح افشای اطلاعات را کمینه می‌کند اما اشکال‌زدایی سمت کلاینت را سخت‌تر می‌کند (بخش ۲۱).

### 9.4 `StrictDecode` (`binding/decode.go`)

```go
StrictDecode[T](r io.Reader, out *T, custom Validator[T]) error
```

۱) `DisallowUnknownFields` ⇒ فیلد ناشناخته خطاست.
۲) پس از خواندن مقدار اول، تلاش برای خواندن مقدار دوم؛ هر چیزی جز `io.EOF` ⇒ `ErrTrailingData`.
۳) اجرای validator ساختاری Gin (تگ‌های `binding`).
۴) اجرای validator سفارشی (در این سرویس `nil` پاس می‌شود و اعتبارسنجی در `ToCommand` انجام می‌شود).

خطاهای decode به سنتینل‌های معنادار دسته‌بندی می‌شوند: `SyntaxError → ErrInvalidJSON`، `UnmarshalTypeError → ErrInvalidFieldType` (با نام فیلد)، رشتهٔ «unknown field» → `ErrUnknownField`.

### 9.5 DTO و Mapper‌ها

| فایل | نقش |
|---|---|
| `create_release_request.go` | تنها ورودیِ بدنه‌دارِ سرویس + کل اعتبارسنجی فیلدی + `ToCommand()` |
| `release_response.go` | پاسخ `201` ایجاد: انتشار + آرتیفکت + یادداشت‌ها |
| `list_releases_response.go` | `ReleaseListItem` (مدل مشترک) + `PaginationMeta` |
| `release_detail_response.go` | `ReleaseListItem` تعبیه‌شده + آرتیفکت (nullable) + یادداشت‌ها |
| `check_update_response.go` | پاسخ کلاینت با فیلدهای nullable |
| `errors.go` | `ValidationError` + انباره‌کنندهٔ `fieldErrors` (اولین پیام برای هر فیلد نگه داشته می‌شود) |
| `response.go` | پوشش عمومی `Response` — **بدون استفاده** |

نکتهٔ سازگاری: `ReleaseListItem` بین سه اندپوینت (فهرست، جزئیات، غیرفعال‌سازی) مشترک است تا شکل فیلدها در کل API یکسان بماند.

---

## 10. قرارداد API (به‌تفصیل)

پیشوند مشترک: `/api/app-version/v1`. همهٔ بدنه‌ها `application/json` با کلیدهای `camelCase`؛ پارامترهای query با `snake_case`.

### 10.1 `GET /health`

بدون احراز هویت، بدون بدنه در پاسخ.

| شرط | پاسخ |
|---|---|
| Ping موفق روی **هر دو** استخر Primary و Replica (با timeout `server.health_check_timeout`؛ در YAMLهای فعلی `2s`) | `200` |
| شکست ping یا اتمام مهلت | `503` |

Redis در `/health` بررسی نمی‌شود. PostgreSQL در این سرویس اجباری است و پرچم غیرفعال‌سازی ندارد؛ شاخهٔ «بدون pinger ⇒ `200`» در `handler/health.go` با سیم‌کشی فعلی قابل دسترسی نیست (بخش ۲۱.۳).

### 10.2 `POST /releases` — ثبت انتشار جدید (ادمین)

نمونهٔ درخواست:

```json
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

پاسخ `201 Created`:

```json
{
  "id": "6f1c...uuid",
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
    "id": "b2a1...uuid",
    "downloadUrl": "https://cdn.example.com/messenger-1.4.2.apk",
    "fileSizeBytes": 48234123,
    "sha256": "9f86d081...",
    "apkSignatureSha256": null,
    "createdAt": "2026-08-08T10:00:01.123Z"
  },
  "releaseNotes": [
    { "id": "c3d4...uuid", "locale": "fa", "notes": ["بهبود سرعت ارسال پیام", "رفع اشکال اعلان‌ها"] },
    { "id": "e5f6...uuid", "locale": "en", "notes": ["Faster message delivery", "Notification fixes"] }
  ]
}
```

| کد | شرط |
|---|---|
| `201` | ثبت موفق |
| `400` | JSON نامعتبر / فیلد ناشناخته / دادهٔ اضافی / نقض هر یک از قواعد بخش ۳.۶ |
| `401` | Basic Auth غایب یا نامعتبر |
| `409` | تکراری بودن `(platform, versionCode)` |
| `500` | خطای غیرمنتظره (از جمله شکست تراکنش) |

### 10.3 `GET /releases` — فهرست انتشارها (ادمین)

پارامترها: `page`، `page_size`، `version_name`، `version_code`، `status`.

نمونه: `GET /releases?status=active&page=1&page_size=20`

```json
{
  "data": [
    {
      "id": "6f1c...uuid",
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
  "pagination": { "page": 1, "pageSize": 20, "totalItems": 37, "totalPages": 2 }
}
```

نکته: پاسخ **بدون** آرتیفکت و یادداشت است (به‌طور عمدی، برای سبک‌ماندن فهرست). `data` هرگز `null` نیست؛ در نبود نتیجه آرایهٔ خالی برمی‌گردد.

| کد | شرط |
|---|---|
| `200` | موفق |
| `400` | `page < 1`، `page_size < 1`، `page_size > 100`، `version_code` غیرعددی، `status` نامعتبر |
| `401` | Basic Auth |

### 10.4 `GET /releases/:id` — جزئیات کامل (ادمین)

پاسخ = فیلدهای `ReleaseListItem` + `artifact` (ممکن است `null`) + `releaseNotes` (ممکن است `[]`).

| کد | شرط |
|---|---|
| `200` | موفق |
| `400` | `id` یک UUID معتبر نیست |
| `401` | Basic Auth |
| `404` | انتشاری با این شناسه وجود ندارد |

### 10.5 `PATCH /releases/:id/inactivate` — غیرفعال‌سازی (ادمین)

بدون بدنهٔ درخواست. پاسخ = `ReleaseListItem` به‌روزشده (با `status: "inactiva"`).

| کد | شرط |
|---|---|
| `200` | موفق (idempotent) |
| `400` | `id` نامعتبر |
| `401` | Basic Auth |
| `404` | انتشار موجود نیست |

> ⚠️ در پیکربندی فعلیِ `composition`، این اندپوینت عملیات `UPDATE` را روی استخر **Replica** اجرا می‌کند که به‌صورت `default_transaction_read_only=on` تنظیم شده است؛ بخش ۲۱، مورد TD-1 را ببینید.

### 10.6 `GET /client/check-update` — تصمیم به‌روزرسانی (کلاینت)

هدرهای الزامی:

```http
X-User-ID: 42
X-Device-ID: 8f14e45f
X-Platform-Id: Android
X-App-Version-Code: 130
```

پاسخ در حالت وجود آپدیت:

```json
{
  "updateAvailable": true,
  "forceUpdate": false,
  "latestVersion": { "versionName": "1.4.2", "versionCode": 142 },
  "artifact": {
    "downloadUrl": "https://cdn.example.com/messenger-1.4.2.apk",
    "fileSizeBytes": 48234123,
    "sha256": "9f86d081...",
    "apkSignatureSha256": null
  },
  "releaseNotes": ["بهبود سرعت ارسال پیام", "رفع اشکال اعلان‌ها"]
}
```

پاسخ در حالت به‌روز بودن:

```json
{
  "updateAvailable": false,
  "forceUpdate": false,
  "latestVersion": null,
  "artifact": null,
  "releaseNotes": null
}
```

| کد | شرط |
|---|---|
| `200` | همیشه، در هر دو حالت «آپدیت دارد» و «به‌روز است» |
| `400` | `X-App-Version-Code` غیرعددی یا `<= 1` |
| `401` | هر یک از چهار هدر غایب/خالی |
| `500` | خطای زیرساخت |

توجه: `X-Platform-Id` در هندلر اعتبارسنجی نمی‌شود و مستقیماً به‌عنوان `Platform` استفاده می‌شود. مقدار نامعتبر (مثلاً `android` با حرف کوچک) باعث خطا نمی‌شود؛ چون هیچ رکورد فعالی پیدا نمی‌شود، پاسخ «به‌روز هستی» برمی‌گردد. این یک حالتِ سکوتِ خطرناک است (بخش ۲۱، TD-2).

### 10.7 خلاصهٔ کدهای وضعیت

| کد | معنا در این سرویس | بدنه |
|---|---|---|
| `200` | موفق | JSON یا خالی (`/health`) |
| `201` | انتشار ایجاد شد | JSON |
| `400` | خطای اعتبارسنجی ورودی | **خالی** |
| `401` | نبود/نامعتبری Basic Auth یا هدرهای کلاینت | **خالی** (+ `WWW-Authenticate` برای ادمین) |
| `404` | منبع یافت نشد | **خالی** |
| `409` | تضاد یگانگی `(platform, versionCode)` | **خالی** |
| `500` | خطای داخلی/panic | **خالی** |
| `503` | سلامت پایگاه داده ناموفق | **خالی** |

---

## 11. لایهٔ Infrastructure

### 11.1 PostgreSQL: استخر دوگانهٔ Primary/Replica

`postgres.DB` دو `pgxpool.Pool` مستقل دارد:

| نقش | استفاده | نکات |
|---|---|---|
| **Primary** | همهٔ نوشتن‌ها و همهٔ تراکنش‌ها | معمولاً به پورت نوشتنِ HAProxy وصل است |
| **Replica** | خواندن‌ها | با پارامتر نشستِ `default_transaction_read_only=on` ساخته می‌شود تا نوشتن تصادفی روی آن غیرممکن شود |

قابلیت‌های `DB`:

- `Exec` (Primary)، `Query`/`QueryRow` (Replica)، `Begin`/`WithTx`/`WithTxOptions` (Primary).
- **مهلت‌های زمانی لایه‌ای**: `queryContext` و `txContext` با تابع `withShorterDeadline` مهلت پیش‌فرض را اعمال می‌کنند اما **اگر فراخوان مهلت کوتاه‌تری داشته باشد، آن حفظ می‌شود** — یعنی deadline درخواست HTTP هرگز توسط پایگاه داده تمدید نمی‌شود.
- `Ping` هر دو استخر را بررسی می‌کند (مبنای `/health`).
- `Stats()` آمار هر دو استخر را برمی‌گرداند (فعلاً بدون مصرف‌کننده؛ متریک‌های استخر توسط `pgkit.RecordStats` منتشر می‌شوند).
- `Close()` هر دو استخر را می‌بندد.

تنظیمات استخر که از config می‌آید: `MaxConns`، `MinConns`، `MaxConnLifetime` (+ jitter برابر یک‌دهم عمر، برای پرهیز از بازنشانی هم‌زمان اتصال‌ها)، `MaxConnIdleTime`، `HealthCheckPeriod`.

#### tracer ترکیبی

هر اتصال یک `pgx.QueryTracer` دارد:

```text
compositeTracer
 ├── pgkit.NewTracer()      → span و متریک OTel برای هر کوئری
 └── slowQueryTracer        → لاگ کوئری کند / لاگ همهٔ کوئری‌ها (اختیاری)
```

`slowQueryTracer` اگر مدت اجرا برابر یا بیشتر از `postgres.log_slow_query_duration` (در YAMLهای فعلی `200ms`) باشد، با سطح warn لاگ می‌کند؛ و اگر `postgres.enable_query_logging: true` باشد، همهٔ کوئری‌ها را در سطح debug و خطاها را در سطح error لاگ می‌کند. متریک استخر (`pgkit.RecordStats`) فقط وقتی ثبت می‌شود که `postgres.enable_pool_stats: true` باشد.

#### نگاشت پیکربندی (`postgres/config.go`)

`postgres.ConfigFromApp(*config.Config)` تنظیمات YAML (`postgres.*`) و secretهای Vault (`shared/postgres`) را به `ClusterConfig{Primary, Replica PoolConfig; Query QueryConfig}` تبدیل می‌کند. پورت‌ها که از Vault به‌صورت رشته می‌آیند همین‌جا با `strconv.Atoi` بررسی می‌شوند. `ClusterConfig.PrimaryDSN()` توسط `cmd/migrate` استفاده می‌شود (مهاجرت همیشه روی Primary).

#### الگوی `executor`

```go
type executor interface { Exec; Query; QueryRow; SendBatch; CopyFrom }
```

هم `*pgxpool.Pool` و هم `pgx.Tx` این اینترفیس را برآورده می‌کنند. به همین دلیل **یک** پیاده‌سازی repository هم داخل تراکنش و هم بیرون آن کار می‌کند؛ کافی است executor متفاوتی تزریق شود. این کلید سادگیِ Unit of Work است.

#### مدیریت SQL

همهٔ عبارت‌های ثابت در `sql.go` به‌صورت const متمرکز شده‌اند و پروجکشن مشترک `releaseColumns` بین کوئری تک‌ردیفی و لیست به اشتراک گذاشته شده تا ترتیب ستون‌ها با `scanRelease` هم‌گام بماند. تنها کوئریِ ساخته‌شده در زمان اجرا، کوئری فهرست/شمارش است که همهٔ مقادیرش با `$n` بایند می‌شوند (بدون امکان SQL injection).

#### نگاشت خطای پایگاه داده

| خطای pgx | خطای دامنه |
|---|---|
| `pgx.ErrNoRows` | `domain.ErrNotFound` |
| `PgError.Code == "23505"` (unique_violation) | `domain.ErrConflict` |
| سایر | wrap با `fmt.Errorf("...: %w", err)` ⇒ `500` |

### 11.2 Unit of Work

```go
func (u *UnitOfWork) Do(ctx, fn) error {
    return u.db.WithTx(ctx, func(tx pgx.Tx) error {
        return fn(ctx, newTxRepoSet(tx))   // هر سه repository روی همان tx
    })
}
```

`txRepoSet` سه repository را با executor یکسان (`tx`) می‌سازد. تراکنش با گزینه‌های پیش‌فرض PostgreSQL (`READ COMMITTED`) اجرا می‌شود؛ `WithTxOptions` برای سطوح دیگر در دسترس است اما استفاده نمی‌شود.

### 11.3 Redis: کش cache-aside + invalidator

`redis.Client` یک پوشش نازک روی `go-redis` است با:

- سازندهٔ options-based و **اعتبارسنجی fail-fast** (آدرس، اندازهٔ استخر، مهلت‌ها).
- ابزاردقیق‌سازی OTel با `rediskit.Instrument`.
- Ping اجباری در زمان راه‌اندازی؛ عدم اتصال ⇒ سرویس بالا نمی‌آید.
- غیرفعال‌سازی صریح `CLIENT MAINT_NOTIFICATIONS` (چون Redis‌های قدیمی یا سرویس‌های سازگار آن را رد می‌کنند).

`cacheOps` سه عمل fail-open ارائه می‌دهد:

| عمل | رفتار در خطا |
|---|---|
| `getJSON` | miss، خطای Redis و خطای decode همه `false` برمی‌گردانند ⇒ عقب‌نشینی به پایگاه داده |
| `setJSON` | خطا فقط warn لاگ می‌شود |
| `del` | خطا فقط warn لاگ می‌شود |

نکتهٔ امنیتیِ لاگ: هرگز کلید خام لاگ نمی‌شود؛ `keyFamily(key)` آن را به یک پیشوند کم‌کاردینالیتی (مثل `app_releases:by_id:*`) تبدیل می‌کند تا شناسه‌ها افشا نشوند و کاردینالیتی لاگ کنترل شود.

#### دکوریتورها

```go
type CachedReleaseRepository struct {
    port.ReleaseRepository   // embedding: بقیهٔ متدها خودکار delegate می‌شوند
    ops *cacheOps
}
```

فقط این متدها override شده‌اند:

| دکوریتور | متد کش‌شده |
|---|---|
| `CachedReleaseRepository` | `GetByID`, `GetLatestActiveByPlatform` |
| `CachedReleaseNoteRepository` | `GetByReleaseAndLocale` |

`ReleaseArtifactRepository` **کش نمی‌شود** (مستقیم روی Replica).

### 11.4 OpenTelemetry (`otelkit`)

`cmd/server/main.go` بلافاصله پس از بارگذاری config، `otelkit.New(...)` را می‌سازد که trace، metric و log را روی OTLP/gRPC می‌فرستد. ورودی‌ها:

| فیلد otelkit | منبع |
|---|---|
| `ServiceName`, `Namespace`, `Environment`, `OTLPInsecure`, `SampleRatio` | YAML: `otel.service_name` (اگر خالی باشد = `identity.service_name`)، `otel.namespace`، `otel.deployment_environment`، `otel.otlp_insecure`، `otel.traces_sampler_arg` |
| `ServiceVersion` | Vault: `shared/otel:OTEL_SERVICE_VERSION` |
| `OTLPEndpoint` | Vault: `shared/otel:OTEL_EXPORTER_OTLP_ENDPOINT` پس از `config.NormalizeOTLPEndpoint` (حذف پیشوند `http://`/`https://`، چون `otelkit` فقط `host:port` می‌خواهد) |

نکتهٔ ظریف: پیش از `otelkit.New`، تابع `config.ClearOTLPProcessEnv()` سه متغیر `OTEL_EXPORTER_OTLP_ENDPOINT/INSECURE/HEADERS` را از محیط پروسه **پاک** می‌کند تا SDK استاندارد با پیکربندی صریح otelkit تداخل نکند. این کار عمداً **بعد از** `config.Load` انجام می‌شود، چون در `APP_ENV=local` مقدار `OTEL_EXPORTER_OTLP_ENDPOINT` از همین متغیر محیطی خوانده می‌شود.

ابزاردقیق‌سازی در سه نقطه:

| نقطه | ابزار |
|---|---|
| HTTP سرور | `httpkit.Handler(engine)` که کل موتور Gin را می‌پوشاند + `OtelRoute()` برای برچسب مسیر |
| PostgreSQL | `pgkit.NewTracer()` روی هر اتصال + `pgkit.RecordStats(pool)` برای متریک استخر |
| Redis | `rediskit.Instrument(client)` |

لاگ‌ها با `log/slog` و `logkit` نوشته می‌شوند: `slog.InfoContext/WarnContext` برای رخدادهای عادی و `logkit.Error(ctx, msg, err, ...)` برای خطاها، همراه با `logkit.Component("http"|"cache"|"system")` و `logkit.RequestID(...)`.

---

## 12. مدل داده و مهاجرت‌ها

### 12.1 نمودار موجودیت‌ها

```mermaid
erDiagram
    APP_RELEASES ||--o| RELEASE_ARTIFACTS : "۱:۱ (UNIQUE release_id)"
    APP_RELEASES ||--o{ RELEASE_NOTES : "۱:N (UNIQUE release_id+locale)"

    APP_RELEASES {
        UUID id PK "DEFAULT gen_random_uuid()"
        VARCHAR(20) platform "Android | IOS"
        VARCHAR(50) version_name
        INTEGER version_code "UNIQUE با platform"
        INTEGER min_supported_code
        VARCHAR(20) status "active | deprecated | inactiva"
        SMALLINT rollout_percentage "DEFAULT 100"
        BOOLEAN is_mandatory "DEFAULT false"
        TIMESTAMPTZ release_date "nullable"
        TIMESTAMPTZ created_at "DEFAULT now()"
        TIMESTAMPTZ updated_at "DEFAULT now()"
    }
    RELEASE_ARTIFACTS {
        UUID id PK
        UUID release_id FK "ON DELETE CASCADE"
        TEXT download_url
        BIGINT file_size_bytes
        CHAR(64) sha256
        CHAR(64) apk_signature_sha256 "nullable"
        TIMESTAMPTZ created_at "DEFAULT now()"
    }
    RELEASE_NOTES {
        UUID id PK
        UUID release_id FK "ON DELETE CASCADE"
        VARCHAR(10) locale "DEFAULT 'fa'"
        JSONB notes
    }
```

### 12.2 مهاجرت‌ها

| نسخه | فایل | محتوا |
|---|---|---|
| `000001` | `app_releases` | ساخت جدول + `UNIQUE (platform, version_code)` + ایندکس `idx_releases_lookup (platform, status, version_code DESC)` |
| `000002` | `release_artifacts` | ساخت جدول + `UNIQUE (release_id)` + `FK ... ON DELETE CASCADE` |
| `000003` | `release_notes` | ساخت جدول + `UNIQUE (release_id, locale)` + `FK ... ON DELETE CASCADE` |

اجرا با `golang-migrate` از طریق `cmd/migrate` (دستورهای `up`, `down [steps]`, `goto V`, `version`, `force V`). این باینری هم مانند سرویس، config را از YAML + Vault می‌خواند و DSN را از Primary می‌سازد. در استقرار (develop و qa)، به‌عنوان سرویس یک‌بارهٔ `app-version-migrate` در compose با دستور `up` اجرا می‌شود.

### 12.3 ملاحظات طراحی اسکیما

- **ایندکس `idx_releases_lookup`** دقیقاً برای دو کوئری داغ ساخته شده: `GetLatestActiveByPlatform` (پیمایش نزولی و `LIMIT 1` بدون sort) و `ListByPlatformAndStatus`.
- **`ON DELETE CASCADE`** روی هر دو فرزند: حذف انتشار، آرتیفکت و یادداشت‌ها را هم پاک می‌کند (هرچند حذف از طریق API در دسترس نیست).
- **بدون `CHECK` constraint** برای `platform` و `status`: اعتبارسنجی فقط در دامنه انجام می‌شود. مزیت: افزودن مقدار جدید نیازی به مهاجرت ندارد. عیب: نوشتن دستی در پایگاه داده می‌تواند مقدار نامعتبر ایجاد کند.
- **`updated_at`** با تریگر مدیریت نمی‌شود؛ در `UPDATE`های سرویس صریحاً `now()` نوشته می‌شود.
- **`JSONB` برای یادداشت‌ها**: انعطاف در شکل محتوا بدون تغییر اسکیما؛ دامنه آن را به‌صورت `json.RawMessage` عبور می‌دهد.

---

## 13. استراتژی کش و Invalidation

### 13.1 کلیدها

| کلید | مقدار | نوشته می‌شود توسط | TTL |
|---|---|---|---|
| `app_releases:latest_active:{platform}` | JSON یک `AppRelease` | `CachedReleaseRepository.GetLatestActiveByPlatform` | `redis.cache_ttl` (در YAMLهای فعلی `48h`) |
| `app_releases:by_id:{uuid}` | JSON یک `AppRelease` | `CachedReleaseRepository.GetByID` | همان |
| `release_notes:{uuid}:{locale}` | JSON یک `ReleaseNote` | `CachedReleaseNoteRepository.GetByReleaseAndLocale` | همان |

قاعدهٔ مهم: **حالت «یافت نشد» هرگز کش نمی‌شود.** این یعنی در برابر cache-penetration محافظت نشده‌ایم اما در عوض هیچ‌گاه یک انتشار جدید به‌خاطر کشِ منفی نامرئی نمی‌ماند.

### 13.2 ماتریس Invalidation

| رخداد | `latest_active:{platform}` | `by_id:{id}` | `release_notes:{id}:{locale}` |
|---|---|---|---|
| `POST /releases` (ایجاد) | **حذف** (همیشه، مستقل از status) | — | — |
| `PATCH /releases/:id/inactivate` | حذف **فقط اگر** وضعیت قبلی `active` بود | **حذف** | — |
| خواندن‌ها | پر می‌شود (در miss) | پر می‌شود (در miss) | پر می‌شود (در miss) |

نتیجهٔ عملی: به‌محض ثبت یک انتشار `active` جدید، همهٔ کلاینت‌ها آن را می‌بینند (کش پلتفرم پاک شده است). اما اگر یادداشت‌های انتشار بعداً تغییر کنند (که امروز از طریق API ممکن نیست ولی از طریق `Upsert` در سطح repository ممکن است)، کش یادداشت تا سقف TTL کهنه می‌ماند — هیچ متد invalidation برای یادداشت‌ها در پورت `ReleaseCache` وجود ندارد (بخش ۲۱، TD-3).

### 13.3 سیاست fail-open

هر سه لایه (get، set، del) در برابر خطای Redis fail-open هستند:

- در خواندن: خطا ⇒ رفتن به پایگاه داده. بنابراین قطعی کامل Redis سرویس را از کار نمی‌اندازد، فقط بار پایگاه داده را بالا می‌برد.
- در نوشتن/حذف: خطا ⇒ فقط لاگ warn. تراکنش موفق هرگز به‌خاطر کش برنمی‌گردد.
- تنها استثنا: در **زمان راه‌اندازی**، عدم اتصال به Redis باعث می‌شود سرویس بالا نیاید (`initRedis` خطا برمی‌گرداند).

---

## 14. جریان‌های End-to-End

### 14.1 ثبت انتشار جدید (مسیر نوشتن)

```mermaid
sequenceDiagram
    autonumber
    participant AD as Admin
    participant MW as Middlewares<br/>(otel→correlation→recovery→logging→basicAuth)
    participant H as handler.CreateRelease
    participant DTO as dto.CreateReleaseRequest
    participant UC as command.CreateReleaseHandler
    participant DOM as release.NewAppRelease
    participant UOW as postgres.UnitOfWork
    participant PG as PostgreSQL (Primary)
    participant RD as Redis

    AD->>MW: POST /api/app-version/v1/releases + Basic Auth
    MW->>MW: تولید/انتشار X-Request-Id، اعتبارسنجی bcrypt
    MW->>H: عبور
    H->>DTO: StrictDecode (رد فیلد ناشناخته/دادهٔ اضافی)
    H->>DTO: ToCommand() — اعتبارسنجی فیلدی + نرمال‌سازی
    DTO-->>H: ValidationError ⇒ 400 با بدنهٔ خالی
    H->>UC: Handle(cmd)
    UC->>UC: BR-8: active بدون تاریخ ⇒ now(UTC)
    UC->>DOM: NewAppRelease(...)
    DOM-->>UC: خطای ناوردایی ⇒ propagate
    UC->>UOW: Do(fn)
    UOW->>PG: BEGIN
    UOW->>PG: INSERT app_releases RETURNING created_at, updated_at
    PG-->>UOW: 23505 ⇒ ErrConflict (409)
    UOW->>PG: INSERT ... ON CONFLICT (release_id) release_artifacts
    loop برای هر یادداشت
        UOW->>PG: INSERT ... ON CONFLICT (release_id, locale) release_notes
    end
    UOW->>PG: COMMIT
    UC->>RD: DEL app_releases:latest_active:{platform}
    RD-->>UC: خطا؟ نادیده گرفته می‌شود
    UC-->>H: CreateReleaseResult
    H-->>AD: 201 + ReleaseResponse
```

### 14.2 بررسی به‌روزرسانی (مسیر خواندن، پرترافیک)

```mermaid
sequenceDiagram
    autonumber
    participant CL as Mobile Client
    participant MW as Middlewares + Require*Header
    participant H as handler.CheckUpdate
    participant UC as query.CheckUpdateHandler
    participant CR as CachedReleaseRepository
    participant RD as Redis
    participant PG as PostgreSQL (Replica)

    CL->>MW: GET /client/check-update + ۴ هدر
    MW-->>CL: هدر غایب ⇒ 401 خالی
    MW->>H: platformID، appVersionCode در context
    H->>H: Atoi(appVersionCode); اگر خطا یا <=1 ⇒ 400
    H->>UC: Handle{Platform, ClientVersionCode}
    UC->>CR: GetLatestActiveByPlatform(platform)
    CR->>RD: GET app_releases:latest_active:{platform}
    alt cache hit
        RD-->>CR: JSON
    else cache miss یا خطای Redis
        CR->>PG: SELECT ... WHERE platform=$1 AND status='active'<br/>ORDER BY version_code DESC LIMIT 1
        PG-->>CR: ردیف یا ErrNoRows
        CR->>RD: SET با TTL (در صورت یافتن)
    end
    alt انتشار فعالی نیست (BR-18)
        UC-->>H: {false,false}
    else کلاینت به‌روز است (BR-19)
        UC-->>H: {false,false}
    else آپدیت موجود است
        UC->>UC: forceUpdate = isMandatory OR client < minSupportedCode
        UC->>PG: SELECT release_artifacts WHERE release_id=$1  (بدون کش)
        UC->>RD: GET release_notes:{id}:fa  → در miss از Replica
        UC-->>H: نتیجهٔ کامل
    end
    H-->>CL: 200 + CheckUpdateResponse
```

### 14.3 غیرفعال‌سازی انتشار

```mermaid
sequenceDiagram
    autonumber
    participant AD as Admin
    participant H as handler.InactivateRelease
    participant UC as command.DeactivateReleaseHandler
    participant R as ReleaseRepository (کش‌شده)
    participant RD as Redis

    AD->>H: PATCH /releases/{id}/inactivate
    H->>H: uuid.Parse(id) — خطا ⇒ 400
    H->>UC: Handle(id)
    UC->>R: GetByID(id)
    R-->>UC: ErrNotFound ⇒ 404
    UC->>R: UpdateStatus(id, "inactiva")
    UC->>RD: DEL app_releases:by_id:{id}          (BR-16، همیشه)
    opt وضعیت قبلی active بود (BR-17)
        UC->>RD: DEL app_releases:latest_active:{platform}
    end
    UC-->>H: AppRelease به‌روزشده
    H-->>AD: 200 + ReleaseListItem
```

---

## 15. Composition Root و چرخهٔ حیات

### 15.1 ترتیب راه‌اندازی (`cmd/server/main.go`)

```text
1. loadAndRevoke()               (سقف کل: 60s)
   a. confkit.OptionsFromEnv()   خواندن متغیرهای bootstrap (بخش ۱۸.۱)
   b. confkit.New(...)           ورود AppRole به Vault (در APP_ENV=local بدون Vault)
   c. config.Load(...)           YAML محیط + secretهای Vault + Validate (fail-fast)
   d. loader.RevokeSelf(...)     ابطال توکن Vault — حتی اگر Load شکست خورده باشد
   e. loader.Close()             loader وارد گراف وابستگی نمی‌شود
2. config.ClearOTLPProcessEnv()  پاک‌کردن OTEL_EXPORTER_OTLP_* از محیط پروسه (بعد از Load)
3. otelkit.New(...)              provider برای trace/metric/log
4. نصب recover سراسری            برای panic خارج از چرخهٔ HTTP
5. composition.Build(cfg)        اتصال همهٔ اجزا
6. لاگ شروع                      service / version / environment / مسیر YAML / port — بدون هیچ secret
7. go ListenAndServe()           سرو در گوروتین جدا
8. انتظار روی select             خطای سرور یا SIGINT/SIGTERM
9. shutdown(root, timeout)       ابتدا سرور HTTP، سپس منابع
10. provider.Shutdown()          تخلیهٔ صف‌های OTel
```

خطای مرحلهٔ ۱ با `slog.Error("bootstrap failed", ...)` لاگ می‌شود و پروسه با کد `1` خارج می‌شود.

### 15.2 `composition.Build` (`internal/composition/root.go`)

```text
initRedis()          → تبدیل REDIS_DB و REDIS_PORT (رشته از Vault) به عدد، ساخت کلاینت
                       با تنظیمات redis.* از YAML، Ping، ثبت closer  (خطا ⇒ سرویس بالا نمی‌آید)
initPostgres()       → postgres.ConfigFromApp(cfg) → postgres.New → استخرهای Primary/Replica
                       (هر دو Ping می‌شوند) + ثبت closer  (اجباری؛ خطا ⇒ سرویس بالا نمی‌آید)
initRepositories()   → UnitOfWork(Primary) + repository‌های خواندنی روی Replica
                       + دکوریتورهای Redis + invalidator
buildHandlers()      → ساخت use case‌ها و هندلرها
NewAdminAuthenticator(SingleAdminLookup(cfg.Secrets.Admin.Username, cfg.Secrets.Admin.PasswordHash),
                      "Update Service Admin")
router.New(handlers, Deps{AdminAuth, RunMode: server.run_mode})
http.Server{ Addr: ":<server.internal_port>", Handler: httpkit.Handler(engine),
             Read/Write/IdleTimeout از server.* }
```

PostgreSQL اجباری است. شرط‌های `if r.db == nil` در `initRepositories` و `buildHandlers` (مسیر «فقط `/health`») هنوز در کد هستند، اما چون `initPostgres` در صورت شکست خطا برمی‌گرداند و `Build` متوقف می‌شود، با سیم‌کشی فعلی هرگز اجرا نمی‌شوند.

سیم‌کشی repository‌ها:

```go
uow             = postgres.NewUnitOfWork(db)                                  // Primary
releaseRepo     = redis.NewCachedReleaseRepository(
                     postgres.NewReleaseRepository(db.Replica()), redis, ttl)
artifactRepo    = postgres.NewReleaseArtifactRepository(db.Replica())          // بدون کش
releaseNoteRepo = redis.NewCachedReleaseNoteRepository(
                     postgres.NewReleaseNoteRepository(db.Replica()), redis, ttl)
releaseCache    = redis.NewReleaseCacheInvalidator(redis)
```

### 15.3 خاموشی تدریجی (Graceful Shutdown)

- `Root.closers` یک اسلایس از `func(ctx) error` است که هنگام ساخت هر منبع append می‌شود.
- `Root.Shutdown(ctx)` ترتیب را **معکوس (LIFO)** می‌کند، سپس همهٔ closer‌ها را **به‌صورت هم‌زمان** اجرا و با `WaitGroup` منتظر می‌ماند.
- اگر `ctx` (با `server.shutdown_timeout`؛ در YAMLهای فعلی `30s`) پیش از اتمام تمام شود، یک warn لاگ می‌شود و تابع برمی‌گردد.
- ترتیب کلی در `main.shutdown`: **۱)** `Server.Shutdown` (توقف پذیرش درخواست جدید و اتمام درخواست‌های در جریان) **۲)** `Root.Shutdown` (بستن Redis و PostgreSQL). این ترتیب تضمین می‌کند درخواست‌های در حال اجرا هنوز به پایگاه داده دسترسی دارند.
- افزودن closer با mutex محافظت شده، پس ثبت هم‌زمان بی‌خطر است.

---

## 16. دغدغه‌های عرضی (Cross-cutting)

| دغدغه | پیاده‌سازی |
|---|---|
| **Configuration** | YAML غیرمحرمانه (`config/config.{APP_ENV}.yaml`) + secretهای Vault از طریق `confkit`؛ همهٔ اعتبارسنجی‌ها در `Config.Validate()` و شکست در زمان راه‌اندازی (بخش ۱۸) |
| **Correlation ID** | میدل‌ور `Correlation` + کلید خصوصیِ context در `application/port`؛ در هدر پاسخ بازتاب می‌یابد |
| **Structured Logging** | `log/slog` + `logkit`؛ برچسب `component` روی هر خط؛ سطح بر اساس status |
| **Tracing / Metrics** | `otelkit` روی HTTP، pgx و Redis؛ نام span بر اساس **الگوی** مسیر |
| **Panic Safety** | میدل‌ور `Recovery` برای درخواست‌ها + `defer recover` در `main` + rollback خودکار تراکنش در panic |
| **Timeouts** | HTTP (`Read/Write/Idle`)، تراکنش پایگاه داده، Ping سلامت، Ping و I/O ردیس — همه از YAML. مهلت پیش‌فرض کوئری هم پیکربندی می‌شود اما در مسیرهای فعلی اعمال نمی‌شود (TD-5) |
| **Health Check** | `GET /health` که هر دو استخر را ping می‌کند؛ در compose هم به‌عنوان healthcheck کانتینر استفاده می‌شود |
| **Error Taxonomy** | خطاهای سنتینل دامنه + `errors.Is/As` + نگاشت مرکزی به status |

---

## 17. امنیت

### 17.1 احراز هویت ادمین (HTTP Basic + bcrypt)

`middleware/admin_auth.go` با دقت زیادی نوشته شده:

| ویژگی | جزئیات |
|---|---|
| **ذخیرهٔ رمز** | فقط **هش bcrypt** در کلید Vault `self/admin:ADMIN_PASSWORD_HASH` (نام کاربری: `self/admin:ADMIN_USERNAME`)؛ هیچ‌گاه plaintext |
| **مقایسهٔ نام کاربری** | `subtle.ConstantTimeCompare` تا نام کاربری از طریق زمان‌بندی لو نرود |
| **مقاوم‌سازی در برابر timing oracle** | برای نام کاربری ناشناس هم یک `bcrypt.CompareHashAndPassword` روی `dummyHash` اجرا می‌شود تا زمان پاسخ تقریباً یکسان بماند |
| **پاسخ خطا** | همیشه `401` با بدنهٔ خالی + هدر `WWW-Authenticate: Basic realm="Update Service Admin"`؛ هرگز مشخص نمی‌کند نام کاربری یا رمز اشتباه بوده |
| **قابلیت جایگزینی مخزن اعتبارنامه** | تایپ `AdminLookup func(username) (AdminCredential, bool)` یک seam است؛ امروز `SingleAdminLookup` (تک‌ادمین از secretهای Vault) و فردا می‌تواند DB-backed شود بدون تغییر میدل‌ور |
| **تزریق‌پذیری تابع verify** | فیلد `verify` برای تست قابل جایگزینی است |
| **نام کاربری احراز‌شده** | در `c.Set("adminUsername", ...)` برای لاگ/حسابرسی در دسترس هندلرها |

هش را می‌توان این‌گونه ساخت:

```bash
htpasswd -bnBC 10 "" 'your-password' | tr -d ':\n' | sed 's/^\$2y/\$2a/'
```

> ⚠️ Basic Auth اعتبارنامه را در **هر** درخواست می‌فرستد، پس فقط روی TLS امن است. کامنت صریح کد می‌گوید TLS در گیت‌وی/پروکسی خاتمه می‌یابد و **این سرویس هرگز نباید روی HTTP ساده در معرض عمومی قرار گیرد.**

### 17.2 اندپوینت کلاینت

اندپوینت کلاینت **احراز هویت واقعی ندارد**؛ صرفاً وجود چهار هدر را الزامی می‌کند. اعتبارسنجی هویت و ترجمهٔ توکن به این هدرها وظیفهٔ گیت‌وی است. نبود هر هدر ⇒ `401`.

### 17.3 سایر تدابیر

| تدبیر | توضیح |
|---|---|
| **جلوگیری از SQL Injection** | همهٔ مقادیر با پارامتر `$n` بایند می‌شوند؛ حتی کوئری پویای فهرست فقط ساختار `WHERE` را می‌سازد نه مقادیر را |
| **کمینه‌سازی افشای اطلاعات** | همهٔ پاسخ‌های خطا بدنهٔ خالی دارند |
| **پرهیز از افشای شناسه در لاگ/تله‌متری** | `keyFamily` برای کلیدهای Redis؛ الگوی مسیر (نه مسیر واقعی) برای span و متریک |
| **اجبار HTTPS برای آرتیفکت** | `downloadUrl` باید مطلق و با اسکیم `https` باشد |
| **امکان بررسی صحت فایل** | `sha256` اجباری (۶۴ هگز) و `apkSignatureSha256` اختیاری تا کلاینت پیش از نصب، فایل و امضا را بررسی کند |
| **حداقل دسترسی در سطح پایگاه داده** | استخر Replica با `default_transaction_read_only=on` ساخته می‌شود |
| **مدیریت secretها** | همهٔ secretها (اعتبارنامهٔ ادمین، Postgres، Redis، endpoint و نسخهٔ OTel) فقط از Vault خوانده می‌شوند؛ هیچ secretی در YAML یا ایمیج نیست. توکن Vault بلافاصله پس از بارگذاری باطل می‌شود. `secret_id` از طریق Docker secret در `/run/secrets/vault_secret_id` به کانتینر می‌رسد |
| **عدم چاپ secret** | لاگ شروع فقط service/version/environment/مسیر YAML/port را چاپ می‌کند. `cmd/configcheck` secretها را با `config.MaskSecret` به شکل `**** (N chars)` نمایش می‌دهد. `cmd/migrate` و لاگ `postgres pool ready` فقط host/port (و برای migrate نام پایگاه داده) را چاپ می‌کنند، نه user/password |
| **باینری استاتیک و بدون CGO** | تصویر نهایی روی Alpine با `CGO_ENABLED=0` و `-w -s` |

---

## 18. پیکربندی (Configuration)

پیکربندی از دو منبع ساخته می‌شود و در `internal/config` ترکیب می‌شود:

| منبع | محتوا | محل |
|---|---|---|
| **YAML** (در مخزن) | همهٔ تنظیمات غیرمحرمانه: پورت، timeoutها، اندازهٔ استخرها، نام پایگاه داده، TTL کش، OTel | `config/config.{APP_ENV}.yaml` |
| **Vault KV v2** (از طریق `github.com/matfagroup/confkit` v1.1.0) | همهٔ secretها: اعتبارنامهٔ ادمین، host/port/user/password پایگاه داده و Redis، endpoint و نسخهٔ OTel | مسیرهای `self/*` و `shared/*` |

هیچ فایل `.env`ای توسط کد خوانده نمی‌شود و هیچ مقدار پیش‌فرضی در کد وجود ندارد؛ هر کلیدِ ناموجود یا نامعتبر ⇒ سرویس بالا نمی‌آید.

### 18.1 متغیرهای bootstrap (تنها متغیرهای محیطی که سرویس می‌خواند)

این متغیرها توسط `confkit.OptionsFromEnv()` خوانده می‌شوند:

| متغیر | الزام | پیش‌فرض (در confkit) | نقش |
|---|---|---|---|
| `APP_ENV` | الزامی | — | نام محیط؛ نام فایل YAML و بخش `{env}` مسیر Vault را تعیین می‌کند. مقدار `local` (غیرحساس به حروف) حالت محلی را فعال می‌کند |
| `CONFKIT_SERVICE` | الزامی | — | نام سرویس؛ بخش `{service}` مسیرهای `self/*` |
| `VAULT_ADDR` | الزامی (به‌جز `local`) | — | آدرس Vault |
| `VAULT_ROLE_ID` | الزامی (به‌جز `local`) | — | AppRole role_id |
| `VAULT_SECRET_ID_FILE` | اختیاری | `/run/secrets/vault_secret_id` | مسیر فایل حاوی secret_id |
| `CONFKIT_KV_MOUNT` | اختیاری | `kv` | نام mount موتور KV v2 |
| `CONFKIT_PREFIX` | اختیاری | خالی | یک بخش مسیر اختیاری پیش از `{env}` |
| `CONFKIT_TIMEOUT` | اختیاری | `60s` | سقف تلاش‌های اتصال به Vault |

### 18.2 بارگذاری (`config.Load`)

1. **یافتن YAML**: فایل `config.{APP_ENV}.yaml` به‌ترتیب در `./config/` و `../config/` (نسبت به cwd پروسه) جستجو می‌شود. حالت اول برای ریشهٔ مخزن و کانتینر (`WORKDIR /app`) و حالت دوم برای اجرا از `src/` (مثلاً `make migrate-*`) است. نبود فایل ⇒ خطای `config file config.{env}.yaml not found (searched: ...)`. مسیر مطلق فایل در `Config.YAMLPath` نگه داشته و لاگ می‌شود.
2. **Unmarshal** با `gopkg.in/yaml.v3`. مقادیر زمانی با تایپ `config.Duration` (قالب `time.ParseDuration`، مثل `30s`، `200ms`) خوانده می‌شوند.
3. **secretها** با `loader.Into(ctx, &cfg.Secrets)`؛ برای هر مسیر Vault دقیقاً یک خواندن.
4. **`Validate(CONFKIT_SERVICE, APP_ENV)`**: همهٔ مشکلات یک‌جا جمع و با خط جدید جدا گزارش می‌شوند.

پس از بارگذاری، `loader.RevokeSelf` توکن Vault را باطل می‌کند و loader بسته می‌شود؛ loader هرگز وارد composition نمی‌شود. همین الگو در `cmd/server` و `cmd/migrate` تکرار شده است.

**حالت `APP_ENV=local`**: confkit به Vault وصل نمی‌شود و هر secret را از متغیر محیطیِ هم‌نامِ کلید (حروف بزرگ، بدون بخش مسیر؛ مثلاً `shared/redis:REDIS_PASSWORD` ⇒ `REDIS_PASSWORD`) می‌خواند. ابطال توکن در این حالت عملیاتی انجام نمی‌دهد.

### 18.3 secretهای Vault (`config/secrets.go`)

مسیر واقعی Vault: `{mount}/data/[{prefix}/]{env}/shared/<name>` برای `shared/*` و `{mount}/data/[{prefix}/]{env}/{service}/<name>` برای `self/*`. همهٔ فیلدها رشته‌اند و همگی الزامی هستند.

| مسیر منطقی | کلیدها | مصرف |
|---|---|---|
| `self/admin` | `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH` | Basic Auth ادمین (هش bcrypt) |
| `shared/postgres` | `POSTGRES_PRIMARY_HOST/PORT/USER/PASSWORD`, `POSTGRES_REPLICA_HOST/PORT/USER/PASSWORD` | دو استخر pgx و DSN مهاجرت |
| `shared/redis` | `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`, `REDIS_DB` | کلاینت Redis |
| `shared/otel` | `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_SERVICE_VERSION` | exporter OTLP و نسخهٔ سرویس (لاگ شروع + resource تله‌متری) |

### 18.4 کلیدهای YAML

ستون «مقدار فعلی» از فایل‌های موجود در مخزن است. سه فایل فقط در `server.internal_port`، `server.run_mode`، `identity.environment` و `otel.deployment_environment` تفاوت دارند.

| کلید | develop / qa | local | قاعدهٔ `Validate` |
|---|---|---|---|
| `server.internal_port` | `80` | `8072` | بازهٔ `1..65535`؛ bind روی `:<port>` (همهٔ اینترفیس‌ها) |
| `server.run_mode` | `release` | `debug` | غیرخالی؛ حالت Gin (`debug`/`test`/`release`؛ سایر مقادیر ⇒ `release`) |
| `server.shutdown_timeout` | `30s` | `30s` | مثبت |
| `server.read_timeout` / `write_timeout` / `idle_timeout` | `15s` / `15s` / `60s` | همان | مثبت |
| `server.health_check_timeout` | `2s` | `2s` | مثبت |
| `identity.service_name` | `app-version-service` | همان | غیرخالی و **برابر `CONFKIT_SERVICE`** |
| `identity.environment` | `develop` / `qa` | `local` | غیرخالی و **برابر `APP_ENV`** |
| `otel.service_name` | `app-version-service` | همان | اگر خالی باشد = `identity.service_name` |
| `otel.namespace` | `messaging` | همان | غیرخالی |
| `otel.deployment_environment` | `develop` / `qa` | `local` | غیرخالی |
| `otel.otlp_insecure` | `true` | `true` | — |
| `otel.traces_sampler_arg` | `1.0` | `1.0` | بازهٔ `0..1` |
| `redis.dial_timeout` / `read_timeout` / `write_timeout` / `ping_timeout` | `5s` / `3s` / `3s` / `5s` | همان | مثبت |
| `redis.pool_size` | `50` | `50` | `> 0` |
| `redis.max_retries` | `3` | `3` | `>= 0` |
| `redis.cache_ttl` | `48h` | `48h` | مثبت؛ TTL همهٔ کلیدهای کش |
| `postgres.{primary,replica}.database` | `messenger_app_version` | همان | غیرخالی |
| `postgres.{primary,replica}.sslmode` | `disable` | همان | غیرخالی |
| `postgres.primary.max_conns` / `min_conns` | `15` / `2` | همان | `max >= 1` و `0 <= min <= max` |
| `postgres.replica.max_conns` / `min_conns` | `25` / `2` | همان | همان |
| `postgres.{...}.max_conn_lifetime` | `30m` | همان | مثبت؛ jitter یک‌دهم در pgx |
| `postgres.{...}.max_conn_idle_time` / `health_check_period` / `connect_timeout` | `5m` / `30s` / `5s` | همان | مثبت |
| `postgres.application_name` | `app-version-service` | همان | غیرخالی؛ در `application_name` هر دو استخر |
| `postgres.default_query_timeout` | `5s` | همان | مثبت (در مسیرهای فعلی اعمال نمی‌شود؛ TD-5) |
| `postgres.default_transaction_timeout` | `15s` | همان | مثبت |
| `postgres.log_slow_query_duration` | `200ms` | همان | مثبت |
| `postgres.enable_query_logging` | `false` | همان | — |
| `postgres.enable_pool_stats` | `true` | همان | — |

قواعد `Validate` روی secretها: همه غیرخالی (از جمله `REDIS_PASSWORD`)؛ `POSTGRES_*_PORT` و `REDIS_PORT` باید عدد صحیح در بازهٔ پورت باشند؛ `REDIS_DB` باید عدد صحیح `>= 0` باشد.

تطابق `identity.*` با `CONFKIT_SERVICE`/`APP_ENV` عمدی است: عدم تطابق یعنی پروسه secretهای سرویس یا محیط دیگری را می‌خواند، پس راه‌اندازی متوقف می‌شود.

### 18.5 ابزار `cmd/configcheck`

برای تشخیص مشکلات پیکربندی بدون بالا آوردن سرویس: config را کامل بارگذاری می‌کند، تعداد خواندن‌های Vault، env/service/حالت local/مسیر YAML، کل YAML (بدون secret) و فهرست secretها را **فقط به شکل ماسک‌شده** (`**** (N chars)`) چاپ می‌کند، سپس توکن را باطل می‌کند. در صورت خطا `configcheck failed` چاپ و با کد `1` خارج می‌شود. این باینری در Dockerfile ساخته نمی‌شود.

---

## 19. تست

پروژه پوشش تست واحد گسترده‌ای دارد (۱۲۴ تابع `Test*` در ۲۶ فایل) و از `testify` استفاده می‌کند.

| لایه | فایل‌ها | رویکرد |
|---|---|---|
| دامنه | `app_release_test.go`, `platform_test.go`, `status_test.go`, `release_artifact_test.go`, `release_note_test.go`, `errors_test.go` | تست خالص جدولی روی ناوردایی‌ها، مقادیر مرزی و یگانگی شناسه‌ها |
| اپلیکیشن | `create_release_test.go`, `deactivate_release_test.go`, `check_update_test.go`, `get_release_test.go`, `list_releases_test.go` | mock‌های `internal/mocks` برای همهٔ پورت‌ها؛ تست قواعد BR-8 تا BR-28 شامل «خطای کش نادیده گرفته می‌شود» و «offset از page محاسبه می‌شود» |
| Presentation | `handlers_test.go`, `create_release_request_test.go`, `response_mappers_test.go`, `middleware_test.go`, `admin_auth_test.go`, `router_test.go`, `decode_test.go`, `errmap/mapper_test.go`, `responder_test.go` | تست هندلرها با `httptest` روی موتور Gin؛ تست کامل جدول اعتبارسنجی؛ تست محافظ‌های احراز هویت |
| Infrastructure | `cache_test.go` (با **miniredis**), `filter_test.go`, `correlation_test.go` | کش با Redis درون‌حافظه‌ای تست می‌شود (miss→hit، not-found کش نمی‌شود، کشِ خراب ⇒ عقب‌نشینی به DB)؛ ساخت `WHERE` و تشخیص unique violation تست شده |
| Configuration | `internal/config/config_test.go` | `Validate` روی YAMLهای واقعی مخزن، عدم تطابق identity، بازهٔ sampler، پورت/`REDIS_DB` نامعتبر، قواعد استخر، گزارش هم‌زمان چند خطا؛ `Load` با loader محلی confkit (بدون Vault واقعی) شامل جستجوی `./config` و `../config`؛ ماسک secret؛ ترتیب `ClearOTLPProcessEnv` نسبت به `Load` |
| ابزار عمومی | `worker_pool_test.go` | ارسال، پر شدن بافر، shutdown بدون قفل‌شدگی، ارسال هم‌زمان |

`internal/mocks/mocks.go` نکتهٔ ظریفی دارد: `UnitOfWork` mock در صورت تنظیم بودن فیلد `Repos`، تابع `fn` را واقعاً اجرا می‌کند تا عوارض نوشتن (روی repository‌های mock تعبیه‌شده) قابل assert باشد. همچنین در انتهای فایل، تطابق mock‌ها با پورت‌ها در زمان کامپایل تضمین شده است.

اجرای تست‌ها:

```bash
cd src && go test ./...
```

هیچ تست ادغامی (integration) با PostgreSQL یا Vault واقعی وجود ندارد؛ repository‌های Postgres فقط از طریق توابع کمکی خالص (`buildReleaseFilter`, `isUniqueViolation`) پوشش داده شده‌اند.

---

## 20. Build، اجرا و CI/CD

### 20.1 Make

| هدف | کار |
|---|---|
| `make build` | `go build -o bin/app-version-service ./cmd/server` |
| `make run` | build + اجرا |
| `make deps` | `go mod tidy` |
| `make migrate-up` | اعمال همهٔ مهاجرت‌ها |
| `make migrate-down [STEPS=N]` | بازگردانی همه یا N مرحله |
| `make migrate-version` | نمایش نسخهٔ فعلی و پرچم dirty |
| `make migrate-force VERSION=N` | تنظیم اجباری نسخه (رفع حالت dirty) |
| `make migrate-goto VERSION=N` | رفتن به نسخهٔ مشخص |

هدف‌های `migrate-*` از داخل `src/` اجرا می‌شوند، پس فایل YAML از `../config/` پیدا می‌شود؛ متغیرهای bootstrap بخش ۱۸.۱ (دست‌کم `APP_ENV` و `CONFKIT_SERVICE`، و برای محیط غیر local متغیرهای Vault) باید در shell تنظیم شده باشند. `make run` باینری را از ریشهٔ مخزن اجرا می‌کند و YAML را از `./config/` می‌خواند. Makefile هدفی برای `cmd/configcheck` ندارد؛ اجرای آن: `cd src && go run ./cmd/configcheck`.

### 20.2 Docker

`devops/dockerfiles/Dockerfile` بیلد دومرحله‌ای است:

1. **builder** روی تصویر Go خصوصیِ سازمان (`golang:1.25.0`)، با `GOPROXY` آینه‌ای؛ `go mod download` پیش از کپی سورس (بهره‌گیری از کش لایه)؛ سپس **دو** باینری استاتیک (`CGO_ENABLED=0`، `-w -s`): `app-version-service` و `migrate`.
2. **runtime** روی `alpine:3.20-tools` خصوصی؛ دو باینری + پوشهٔ `migrations` + گواهی‌های CA + `zoneinfo` + فایل‌های `config/config.*.yaml` (با حذف صریح `config.local.yaml`)؛ `WORKDIR /app`، `EXPOSE 80`، `CMD ["./app-version-service"]`.

هیچ secret یا فایل `.env`ای در ایمیج نیست (`.dockerignore` فایل‌های `.env`/`.env.*`/`secrets/` را حذف می‌کند).

`devops/docker-compose.yml` دو سرویس دارد که هر دو از همان ایمیج استفاده می‌کنند:

| سرویس | رفتار |
|---|---|
| `app-version-service` | `restart: always`؛ healthcheck با `curl -f http://localhost/health` (هر `30s`، timeout `5s`، `3` تلاش) |
| `app-version-migrate` | `restart: "no"`؛ دستور `./migrate -cmd up -path file://migrations` |

هر دو سرویس فقط متغیرهای bootstrap را می‌گیرند (`APP_ENV`, `CONFKIT_SERVICE`, `VAULT_ADDR`, `CONFKIT_PREFIX`, `CONFKIT_KV_MOUNT`, `VAULT_ROLE_ID` — که compose از فایل `.env` کنار خودش interpolate می‌کند) و secret_id را به‌صورت Docker secret از فایل میزبان `/opt/messenger/secrets/app-version-service` در مسیر `/run/secrets/vault_secret_id` (پیش‌فرض confkit) دریافت می‌کنند. شبکهٔ `shared_network` بیرونی است.

### 20.3 GitLab CI (برانچ‌های `develop` و `qa`)

`devops/.gitlab-ci.yml` دو جریان مستقل و هم‌شکل را از `devops/pipes-develop/` و `devops/pipes-qa/` include می‌کند:

```text
startup-<env>
  رمزگشایی base64 سه متغیر CI به docker.env / app.env / server.env:
    PRIVATE_DOCKER_REGISTRY، APPLICATION_<ENV>_CONFIG، MESSENGER_<ENV>_SERVER
  بررسی وجود کلیدهای APP_ENV, CONFKIT_SERVICE, VAULT_ADDR, CONFKIT_PREFIX,
    CONFKIT_KV_MOUNT, VAULT_ROLE_ID, APP_DIR در app.env
  بررسی اینکه APP_ENV دقیقاً برابر develop / qa باشد
  انتشار سه فایل به‌عنوان artifact با انقضای ۱ ساعت

build-and-push-<env>
  docker build -f devops/dockerfiles/Dockerfile -t $REGISTRY/<image>:$CI_PIPELINE_ID
    develop ⇒ BASE_IMAGE_DEVELOP ، qa ⇒ BASE_IMAGE_STAGE
  docker push

publish-to-server-<env>
  app.env → .env  (برای interpolate متغیرهای bootstrap در compose)
  جایگزینی APPLICATION_IMAGE در docker-compose.yml با تگ همین پایپ‌لاین
  scp کردن compose و .env به APP_DIR روی سرور
  ssh: cd $APP_DIR && docker compose -f docker-compose.yml up -d
```

تگ تصویر همان `CI_PIPELINE_ID` است، پس هر استقرار قابل ردگیری و بازگردانی به یک پایپ‌لاین مشخص است. فایل secret_id روی میزبان (`/opt/messenger/secrets/app-version-service`) توسط پایپ‌لاین ساخته نمی‌شود و باید از پیش روی سرور موجود باشد.

---

## 21. محدودیت‌ها، ناسازگاری‌ها و بدهی فنی

این بخش عمداً صریح است تا خوانندهٔ سند دچار فرض غلط نشود. موارد بر اساس شدت مرتب شده‌اند.

### 21.1 اشکالات رفتاری

**TD-1 — `PATCH /releases/:id/inactivate` روی استخر Replica نوشتن می‌کند (شدت: بالا).**
در `composition/root.go` مقدار `releaseRepo` روی `db.Replica()` ساخته می‌شود و همین نمونه به `DeactivateReleaseHandler` تزریق می‌شود. اما استخر Replica با پارامتر نشستِ `default_transaction_read_only=on` ساخته شده است، بنابراین `UPDATE app_releases SET status = ...` در زمان اجرا با خطای PostgreSQL `25006 read_only_sql_transaction` شکست می‌خورد و پاسخ `500` می‌شود. راه‌حل: مسیر نوشتن این use case را از `UnitOfWork` (یا یک repository ساخته‌شده روی `db.Primary()`) بگیرید و repository کش‌شدهٔ Replica را فقط برای خواندن نگه دارید. تست‌های واحد این مورد را نمی‌گیرند چون در آن‌ها repository mock است.

**TD-2 — `X-Platform-Id` اعتبارسنجی نمی‌شود (شدت: متوسط).**
هندلر `check_update.go` مقدار هدر را با یک cast مستقیم به `release.Platform` تبدیل می‌کند. مقدار نامعتبر (مثلاً `android`، `ios`، `web`) خطا نمی‌دهد؛ کوئری چیزی پیدا نمی‌کند و پاسخ `updateAvailable: false` است. یعنی یک کلاینت با هدر غلط، برای همیشه «به‌روز» گزارش می‌شود. راه‌حل: استفاده از `release.ParsePlatform` و بازگرداندن `400` در خطا.

**TD-3 — کش یادداشت‌های انتشار هیچ مسیر invalidation ندارد (شدت: متوسط).**
کلید `release_notes:{id}:{locale}` با TTL پیش‌فرض `48h` نوشته می‌شود اما پورت `ReleaseCache` متدی برای حذف آن ندارد. اگر یادداشت‌ها تغییر کنند، کلاینت‌ها تا دو روز محتوای قدیم می‌بینند. امروز ریسک عملی کم است چون API ویرایش یادداشت وجود ندارد.

**TD-4 — خطاهای اعتبارسنجی دامنه در هندلر به `500` نگاشت می‌شوند (شدت: کم).**
`handler.statusForError` فقط `*dto.ValidationError`، خطاهای `binding`، `ErrNotFound` و `ErrConflict` را می‌شناسد و `domain.IsValidation(err)` را صدا نمی‌زند. اگر خطایی مثل `ErrMinSupportedExceedsVersion` از دامنه بالا بیاید، کلاینت `500` می‌گیرد در حالی که تقصیر ورودی است. در عمل چون DTO همان قواعد را جلوتر بررسی می‌کند این حالت بروز نمی‌کند. جالب اینکه پکیج `errmap` دقیقاً همین نگاشت درست را دارد ولی **هیچ مصرف‌کننده‌ای ندارد** — احتمالاً باقی‌ماندهٔ یک ری‌فکتور.

**TD-5 — مهلت پیش‌فرض کوئری روی مسیرهای خواندن اعمال نمی‌شود (شدت: کم).**
repository‌های خواندنی (و `UpdateStatus` در غیرفعال‌سازی) مستقیماً `*pgxpool.Pool` استخر Replica را به‌عنوان `executor` می‌گیرند، پس متدهای `DB.Query/QueryRow` (که `postgres.default_query_timeout` را اعمال می‌کنند) دور زده می‌شوند. سرور HTTP هم deadlineی روی context درخواست نمی‌گذارد؛ بنابراین تنها چیزی که کوئری خواندنی را متوقف می‌کند، لغو context درخواست (مثلاً قطع اتصال کلاینت) است.

**TD-6 — `versionCode = 1` توسط اندپوینت کلاینت رد می‌شود (شدت: کم).**
شرط هندلر `code <= 1` است، اما پیام خطای فیلد می‌گوید «must be a positive integer». یعنی نسخهٔ ۱ (اولین انتشار ممکن) قابل بررسی نیست. ناسازگاری بین شرط و پیام.

### 21.2 ناسازگاری‌های کد/داده

| مورد | جزئیات |
|---|---|
| **پیش‌فرض locale** | `release.DefaultLocale = "en"` است و کامنتش می‌گوید با پیش‌فرض ستون هم‌خوان است، اما مهاجرت `000003` مقدار `DEFAULT 'fa'` دارد. عملاً بی‌اثر است چون DTO همیشه `locale` را الزامی می‌کند و کد هیچ‌گاه به پیش‌فرض ستون تکیه نمی‌کند. |
| **پیش‌فرض status** | کامنت `DefaultStatus` می‌گوید با DEFAULT ستون هم‌خوان است، اما ستون `status` در مهاجرت هیچ `DEFAULT`ی ندارد (فقط `NOT NULL`). پیش‌فرض واقعاً در لایهٔ DTO اعمال می‌شود. |
| **بازهٔ مجاز `versionCode`** | دامنه `>= 0` می‌پذیرد ولی DTO `> 0` الزام می‌کند؛ همین برای `minSupportedCode`. لایهٔ بیرونی سخت‌گیرانه‌تر از دامنه است. |
| **کامنت‌های مسیر در DTO** | کامنت `CreateReleaseRequest` مسیر را `POST /api/v1/admin/releases` ذکر می‌کند، در حالی که مسیر واقعی `POST /api/app-version/v1/releases` است. |
| **`README.md`** | متن آن از دوران «اسکلت پروژه» باقی مانده و می‌گوید «هیچ منطق کسب‌وکاری وجود ندارد» و «تنها یک اندپوینت `/health`»؛ همچنین پیکربندی را `os.Getenv` + `godotenv` در `internal/infrastructure/config` و فایل `devops/.env.sample` معرفی می‌کند که هیچ‌کدام دیگر وجود ندارند. همین سند مرجع به‌روز است. |
| **کامنت `dto.Response`** | می‌گوید «تنها مسیر اسکلت (`GET /health`)»؛ امروز شش مسیر وجود دارد. |

### 21.3 کد بدون مصرف‌کننده

| مورد | وضعیت |
|---|---|
| `presentation/http/errmap` | فقط تست دارد؛ هندلرها نگاشت خودشان را دارند |
| `presentation/http/dto.Response` | پوشش عمومی، استفاده‌نشده |
| `pkg/pool.WorkerPool` | ابزار عمومی، استفاده‌نشده |
| `port.ReleaseRepository.Update/Delete/ListByPlatformAndStatus` | پیاده‌سازی شده، بدون use case |
| `postgres.DB.Exec/Query/QueryRow/Begin/Stats/WithTxOptions` | برای استفادهٔ آینده؛ مسیرهای فعلی از `WithTx` و استخر Replica استفاده می‌کنند |
| `domain.ErrInvalidInput`, `ErrEmptyValue` | تعریف‌شده، بدون تولیدکننده |
| `response.Responder.JSON` | فقط `Empty` در `/health` استفاده می‌شود؛ بقیهٔ هندلرها مستقیم `c.JSON` می‌زنند |
| شاخهٔ `pinger == nil` در `handler/health.go` و شرط‌های `r.db == nil` در `composition/root.go` | باقی‌ماندهٔ حالت «Postgres اختیاری»؛ چون PostgreSQL اکنون اجباری است، با سیم‌کشی فعلی هرگز اجرا نمی‌شوند |
| `postgres.PoolConfig.DSN()` و `buildDSN` | دو پیاده‌سازی موازی برای ساخت DSN: اولی برای `cmd/migrate` (از طریق `PrimaryDSN`) و دومی برای ساخت استخرها |

### 21.4 قابلیت‌های اعلام‌شده اما پیاده‌نشده

| قابلیت | وضعیت واقعی |
|---|---|
| **Rollout تدریجی** | `rolloutPercentage` ذخیره و در پاسخ‌های ادمین برگردانده می‌شود اما در `check-update` نقشی ندارد. برای پیاده‌سازی، به یک تابع قطعی (deterministic) روی `X-Device-ID` یا `X-User-ID` نیاز است تا یک دستگاه همیشه همان تصمیم را بگیرد. |
| **وضعیت `deprecated`** | ذخیره و فیلتر می‌شود اما رفتاری ندارد؛ از دید کلاینت با `inactiva` یکسان است. |
| **چندزبانگی یادداشت‌ها در سمت کلاینت** | داده چندزبانه ذخیره می‌شود ولی `check-update` فقط `fa` را می‌خواند (بدون `Accept-Language`). |
| **فعال‌سازی/ویرایش انتشار** | هیچ اندپوینتی وجود ندارد؛ فقط ایجاد و غیرفعال‌سازی. |
| **حذف انتشار** | متد repository موجود است، اندپوینت نیست. |
| **Rate limiting / CORS** | هیچ‌کدام در سرویس نیست؛ فرض بر عهدهٔ گیت‌وی است. |
| **مستندات OpenAPI/Swagger** | تولید نمی‌شود؛ همین سند نقش قرارداد را دارد. |

### 21.5 ملاحظات مقیاس‌پذیری

- مسیر داغ (`check-update`) در حالت «به‌روز» تنها یک `GET` از Redis است؛ با TTL 48 ساعته و invalidation فعال، نرخ اصابت کش باید بسیار بالا باشد.
- استخر Replica بزرگ‌تر از Primary تنظیم شده (`25` مقابل `15`) که با ماهیت خواندن‌محورِ سرویس هم‌خوان است.
- سرویس **بی‌حالت (stateless)** است؛ مقیاس افقی بدون هیچ ملاحظه‌ای ممکن است (کش مشترک در Redis و بدون چسبندگی نشست).
- کش منفی وجود ندارد؛ اگر پلتفرمی هیچ انتشار فعالی نداشته باشد، هر درخواست به Replica می‌رسد. برای پلتفرم‌های بدون انتشار فعال، این یک نقطهٔ فشار احتمالی است.

---

## 22. راهنمای توسعهٔ قابلیت جدید

ترتیب پیشنهادی، از درون به بیرون (هم‌راستا با قانون وابستگی):

1. **دامنه** — موجودیت/Value Object و ناوردایی‌هایش را در `internal/domain/release` (یا یک پکیج دامنهٔ جدید) اضافه کنید. اگر خطای جدیدی لازم است، آن را به `domain/errors.go` اضافه کنید و در صورت «تقصیر کلاینت» بودن، در `IsValidation` ثبتش کنید.
2. **پورت** — عملیات مورد نیاز را به‌عنوان اینترفیس در `internal/domain/port` تعریف کنید. اینترفیس را کوچک و متناسب با نیاز use case نگه دارید.
3. **Use Case** — یک `command` (تغییر حالت) یا `query` (خواندن) در `internal/application` بسازید: struct با وابستگی‌های پورتی + متد `Handle`. هیچ SQL، هدر یا کلید Redis اینجا نیاید. اگر زمان دخیل است، `now func() time.Time` را تزریق کنید.
4. **Infrastructure** — پورت را در `persistence/postgres` پیاده کنید (SQL را به `sql.go` اضافه کنید و از `executor` بگیرید تا هم داخل تراکنش و هم بیرون آن کار کند). اگر خواندن پرترافیک است، یک دکوریتور cache-aside در `cache/redis` اضافه کنید و کلیدش را در `cache.go` و `keyFamily` ثبت کنید. اگر نوشتن جدیدی کشی را بی‌اعتبار می‌کند، متد invalidation را به پورت `ReleaseCache` و `invalidator.go` اضافه کنید.
5. **مهاجرت** — جفت فایل `NNNNNN_name.up.sql` / `.down.sql` را در `src/migrations` بسازید. ایندکس‌ها را بر اساس کوئری‌های واقعی طراحی کنید.
6. **Presentation** — DTO درخواست/پاسخ و mapper را در `dto` بنویسید (اعتبارسنجی فیلدی با `fieldErrors` و بازگرداندن `*ValidationError`)، هندلر را در `handler` بسازید و خطاها را با `writeError` بدهید، سپس مسیر را در `router.New` ثبت کنید و در گروه درست (ادمین یا کلاینت) قرار دهید.
7. **Composition** — وابستگی‌ها را در `composition/root.go` سیم‌کشی کنید: repository، دکوریتور کش، use case، هندلر و افزودن به `router.Handlers`. اگر منبع جدیدی ساخته‌اید، `addCloser` را فراموش نکنید.
8. **تست** — دامنه را جدولی، use case را با `internal/mocks`، هندلر را با `httptest`، و کش را با `miniredis` تست کنید. اگر پورتی اضافه کردید، mock آن را در `internal/mocks/mocks.go` و ادعای انطباق زمان کامپایل را اضافه کنید.
9. **پیکربندی** — تنظیم غیرمحرمانه را به struct متناظر در `internal/config/config.go` (با تگ `yaml`)، هر سه فایل `config/config.{develop,qa,local}.yaml` و قاعدهٔ متناظر در `Validate()` اضافه کنید. secret را فقط به‌صورت فیلد رشته‌ای با تگ `vault:"self/<name>:KEY"` یا `vault:"shared/<name>:KEY"` در `internal/config/secrets.go` تعریف کنید، در `Validate()` الزامی کنید، به فهرست ماسک‌شدهٔ `cmd/configcheck` اضافه کنید، و هرگز آن را لاگ نکنید.
10. **مستندسازی** — بخش‌های مربوطهٔ همین سند (قواعد کسب‌وکار، قرارداد API، ماتریس کش) را به‌روز کنید.

### چیزهایی که نباید انجام دهید

- قرار دادن SQL یا کلید Redis در `application`.
- import کردن `gin` یا `pgx` در `domain`.
- برگرداندن جزئیات خطا در بدنهٔ پاسخ (سیاست فعلی: بدنهٔ خالی برای همهٔ خطاها).
- نوشتن روی `db.Replica()` — همیشه نوشتن‌ها از `UnitOfWork` یا `db.Primary()`.
- اضافه‌کردن `camelCase` به پارامترهای query یا `snake_case` به بدنهٔ JSON (کنوانسیون معکوس است).
- کش کردن حالت «یافت نشد».
