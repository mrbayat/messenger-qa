# user-account-service

مالک پروفایل و تنظیم حساب کاربر. سند منبع زیر [`source/`](source/) است. سناریوهای سطح خارجی این فاز در [`scenario-index.md`](scenario-index.md) فهرست شده‌اند و اسکریپت k6 همان شناسه را در [`scripts/`](scripts/) دارد.

| | |
| --- | --- |
| Slug | `user-account-service` |
| Prefix | `UAC` مطابق [`docs/services.md`](../../docs/services.md) |
| وضعیت تحلیل | سناریوهای `UserAccountExternalService` در این فاز `implemented` هستند |

تماس از gateway است. کلاینت metadata `authorization: Bearer <accessToken>` می‌فرستد و `x-user-id` را نمی‌فرستد. `D-110`. سرویس داخلی، سلامت، و مصرف‌کنندهٔ Kafka در [`deferred.md`](deferred.md) مانده‌اند.

## مسئله و مسئولیت

سرویس منبع حقیقت پروفایل کاربر و تنظیم حریم و اعلان است. کلاینت از gateway به `user_account.external.UserAccountExternalService` می‌رسد. هویت از `x-user-id` ساختهٔ gateway است. PostgreSQL می‌نویسد و می‌خواند. Redis پروفایل و تنظیم را کش می‌کند و فهرست مسدود را فقط می‌خواند.

SOURCE: User Account Service — Architecture Document | version: unversioned | §1 و §2 و §14

## خارج از محدوده

ورود و صدور توکن مال این سرویس نیست. گراف مخاطب، پیام، و فایل مدیا مال این سرویس نیست. نوشتن `birthDate` از API نیست. نوشتن کلید `block:user:*` مال این سرویس نیست. `UserAccountInternalService` برای همتای داخلی است و از gateway به کلاینت داده نمی‌شود. سلامت فرایند وابستگی را پروب نمی‌کند و روی قرارداد gRPC نیست.

SOURCE: User Account Service — Architecture Document | version: unversioned | §2 و §14 و §20 و §24

## Use Caseهای اصلی

- خواندن پروفایل خود، پروفایل کاربر دیگر، و فقط نام نمایشی.
- عوض کردن نام نمایشی و بیو. بیوی خالی بیو را پاک می‌کند.
- خواندن و جایگزینی کامل حریم خصوصی.
- خواندن و جایگزینی پرچم اعلان پوش.
- پنهان کردن بیو در پاسخ، وقتی هدف خواننده را مسدود کرده باشد.

## جریان‌ها

### جریان اصلی

کلاینت به gateway می‌رود. gateway توکن را وارسی می‌کند و `x-user-id` را روی metadata می‌گذارد. نوشتن از Replica می‌خواند، موجودیت را عوض می‌کند، و روی Primary upsert می‌کند. پاسخ `OK` پیش از کار ناهمگام کش و، برای پروفایل، پیش از Kafka برمی‌گردد.

SOURCE: User Account Service — Architecture Document | version: unversioned | §11 و §14 و §20 و §31.1

### جریان‌های فرعی

`GetUserProfileById` و `GetDisplayName` هدف را فقط به‌صورت UUIDv7 می‌پذیرند و هدفِ برابر با فراخوان را رد می‌کنند. اگر هدف خواننده را مسدود کرده باشد، بیو فقط در پاسخ `GetUserProfileById` خالی می‌شود. خواندنِ بدون ردیف `OK` با مقدار خالی یا پیش‌فرض است. دیدپذیری فقط `everyone`، `contacts` و `nobody` است.

SOURCE: User Account Service — Architecture Document | version: unversioned | §7 و §14 و §18 و §31.2

## عملیات

| عملیات | پروتکل | نقش Business | منبع |
| --- | --- | --- | --- |
| `GetUserProfile` | gRPC از gateway | پروفایل خود فراخوان | SOURCE: user_account_external.proto \| version: unversioned \| GetUserProfile |
| `GetUserProfileById` | gRPC از gateway | پروفایل کاربر دیگر، با پنهان شدن بیو اگر مسدود باشد | SOURCE: user_account_external.proto \| version: unversioned \| GetUserProfileById |
| `GetDisplayName` | gRPC از gateway | فقط نام نمایشی کاربر دیگر | SOURCE: user_account_external.proto \| version: unversioned \| GetDisplayName |
| `UpdateDisplayName` | gRPC از gateway | جایگزینی نام نمایشی خود | SOURCE: user_account_external.proto \| version: unversioned \| UpdateDisplayName |
| `UpdateBio` | gRPC از gateway | جایگزینی یا پاک کردن بیو | SOURCE: user_account_external.proto \| version: unversioned \| UpdateBio |
| `GetPrivacySettings` | gRPC از gateway | حریم خصوصی خود | SOURCE: user_account_external.proto \| version: unversioned \| GetPrivacySettings |
| `UpdatePrivacySettings` | gRPC از gateway | جایگزینی کامل حریم | SOURCE: user_account_external.proto \| version: unversioned \| UpdatePrivacySettings |
| `GetNotificationSettings` | gRPC از gateway | پرچم اعلان پوش خود | SOURCE: user_account_external.proto \| version: unversioned \| GetNotificationSettings |
| `UpdateNotificationSettings` | gRPC از gateway | جایگزینی پرچم اعلان پوش | SOURCE: user_account_external.proto \| version: unversioned \| UpdateNotificationSettings |

## رویداد و پیام

| نام | جهت | تولید یا مصرف | اثر بر سرویس | منبع |
| --- | --- | --- | --- | --- |
| `UserProfileUpdated` | خروجی | بعد از تغییر نام یا بیو، ناهمگام | شکست انتشار پاسخ را ناموفق نمی‌کند. حریم و اعلان این رویداد را ندارند | SOURCE: User Account Service — Architecture Document \| version: unversioned \| §14 و §19 |
| `user-account-populate` | ورودی | گرم کردن کش حریم و اعلان با `SET NX` | از کلاینت زده نمی‌شود | SOURCE: User Account Service — Architecture Document \| version: unversioned \| §19 |

## داده

| موجودیت | کاری که سرویس با آن می‌کند | ویژگی مؤثر بر بار، اگر مستند شده | منبع |
| --- | --- | --- | --- |
| `user_profiles` | upsert نام، بیو، username و birthDate با هم | کلید `user_id`. username یکتا نیست و از این API نوشته نمی‌شود | SOURCE: User Account Service — Architecture Document \| version: unversioned \| §17 |
| `privacy_settings` | upsert هفت فیلد | کلید `user_id`. دیدپذیری سه مقدار است | SOURCE: User Account Service — Architecture Document \| version: unversioned \| §7 و §17 |
| `notification_settings` | upsert یک پرچم | کلید `user_id`. پیش‌فرض true | SOURCE: User Account Service — Architecture Document \| version: unversioned \| §7 و §17 |
| `account:profile:<userId>` | کش پروفایل | بعد از نوشتن `DEL` ناهمگام. TTL پیش‌فرض ۳۰ روز | SOURCE: User Account Service — Architecture Document \| version: unversioned \| §18 |
| `account:privacy:<userId>` و `account:notification:<userId>` | کش تنظیم | بعد از نوشتن `SET` ناهمگام | SOURCE: User Account Service — Architecture Document \| version: unversioned \| §18 |
| `block:user:<id>` | فقط `SISMEMBER` | نویسنده و TTL در این سند معلوم نیست. `Q.UAC.002` | SOURCE: User Account Service — Architecture Document \| version: unversioned \| §18 |

## وابستگی

| سیستم | دلیل وابستگی | همگام یا غیرهمگام، اگر مستند شده | منبع |
| --- | --- | --- | --- |
| gateway | ورود gRPC خارجی و تزریق `x-user-id` | همگام، روی مسیر تماس | SOURCE: User Account Service — Architecture Document \| version: unversioned \| §20؛ شکل ارائه: D-110 |
| PostgreSQL Primary | upsert | همگام | SOURCE: User Account Service — Architecture Document \| version: unversioned \| §16 و §17 |
| PostgreSQL Replica | هر خواندن، از جمله پیش از نوشتن | همگام | SOURCE: User Account Service — Architecture Document \| version: unversioned \| §16 |
| Redis | کش و بررسی مسدودیت | خواندن کش و `SISMEMBER` همگام‌اند. `DEL` و `SET` بعد از نوشتن ناهمگام‌اند | SOURCE: User Account Service — Architecture Document \| version: unversioned \| §18 |
| Kafka | رویداد پروفایل و گرم کردن کش | تولید ناهمگام بعد از OK. مصرف جدا از RPC کلاینت است | SOURCE: User Account Service — Architecture Document \| version: unversioned \| §19 |
| user-auth-service | این سرویس ورود را انجام نمی‌دهد. اجراکننده برای نشست به آن نیاز دارد | خارج از مسیر RPC | D-104 |
| user-blocked-service | فقط برای ساخت کلید مسدود در آمادهٔ یک سناریو | خارج از پنجرهٔ اندازه‌گیری | D-108 |

سقف pool در سند develop/qa آمده است: Primary ۲۰، Replica ۴۰، Redis ۱۰. آستانهٔ فاز ۱ هشتاد درصد همان سقف است. `D-106`

SOURCE: User Account Service — Architecture Document | version: unversioned | §26 و §29

## قواعد Business مؤثر بر بار

- نام نمایشی بعد از sanitize دو تا ۶۴ نویسه است. بیو حداکثر ۳۰۰ نویسه است و خالی مجاز است.
- هدف پروفایل دیگران باید UUIDv7 باشد و با فراخوان یکی نباشد.
- دیدپذیری دقیقاً `everyone` یا `contacts` یا `nobody` است.
- خواندن ناموفق از نظر دامنه اغلب `OK` با مقدار خالی یا پیش‌فرض است. خطا را باید از روی فیلد دید، نه فقط از روی وضعیت.
- شکست کش ناهمگام و Kafka پاسخ نوشتن را ناموفق نمی‌کند.

SOURCE: User Account Service — Architecture Document | version: unversioned | §7 و §14 و §22

سقف سخت ۵۰۰ درخواست در ثانیه مال فاز ۱ است و SLO محصول نیست. `D-106`

## مستندات منبع

| عنوان | نسخه یا تاریخ | محدودهٔ استفاده‌شده |
| --- | --- | --- |
| User Account Service — Architecture Document | version: unversioned | §1 تا §4، §7، §13، §14، §16 تا §20، §22، §26، §29، §31 تا §33 |
| user_account_external.proto | version: unversioned | `UserAccountExternalService` |
