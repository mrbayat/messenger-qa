# user-blocked-service

مالک رابطهٔ مسدودسازی و گزارش کاربر. سند منبع زیر [`source/`](source/) است. سناریوهای این فاز در [`scenario-index.md`](scenario-index.md) فهرست شده‌اند و اسکریپت k6 همان شناسه را در [`scripts/`](scripts/) دارد.

| | |
| --- | --- |
| Slug | `user-blocked-service` |
| Prefix | `UBS` مطابق [`docs/services.md`](../../docs/services.md) |
| وضعیت تحلیل | سناریوهای gRPC این فاز `implemented` هستند |

تماس از gateway است. کلاینت metadata `authorization: Bearer <accessToken>` می‌فرستد و `x-user-id` را نمی‌فرستد. `D-108`. این سرویس برخلاف `UserDeviceService` از بیرون دیده می‌شود و `D-107` به آن گسترش نمی‌یابد. انتشار Kafka در نتیجه نیست. سلامت و مصرف‌کنندهٔ populate در [`deferred.md`](deferred.md) مانده‌اند.

## مسئله و مسئولیت

سرویس ذخیرهٔ معتبر دو چیز است: چه کسی چه کسی را مسدود کرده، و چه کسی چه کسی را گزارش کرده. کلاینت از gateway به gRPC `blocked.v1` می‌رسد. gateway هویت را در metadata `x-user-id` می‌گذارد. PostgreSQL منبع حقیقت است. Redis مجموعهٔ شناسه‌های مسدودشده را برای خواندن فهرست نگه می‌دارد. Kafka رویداد مسدود و رفع مسدود را بیرون می‌دهد و فرمان گرم‌کردن کش را می‌گیرد.

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §1 و §2

## خارج از محدوده

اعمال قاعدهٔ نرسیدن پیام یا تماس مال این سرویس نیست. توکن را خودش وارسی نمی‌کند. گزارش را رسیدگی نمی‌کند و به ناظر خبر نمی‌دهد. دلیل و شاهد گزارش را نگه نمی‌دارد. مسدودسازی گروهی ندارد. برای گزارش رویداد رفع یا حذف ندارد. API کسب‌وکار REST در این کد نیست. نظر proto که مسیر REST را نام می‌برد با همین سند یکی نیست و اجراکننده آن مسیر را نمی‌زند. `Q.UBS.002`

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §2 و §3 و §36.C

## Use Caseهای اصلی

- مسدود کردن کاربر دیگر، با موفقیت تکراری اگر جفت از قبل باشد.
- رفع همان مسدودیت، با `alreadyUnblocked` اگر جفت نباشد.
- دیدن شناسه‌های مسدودشدهٔ خود کاربر.
- گزارش کاربر دیگر، با موفقیت تکراری اگر جفت از قبل باشد.
- گرم‌کردن کش فهرست از روی فرمان Kafka، اگر کلید Redis نباشد.

## جریان‌ها

### جریان اصلی

کلاینت به gateway می‌رود. gateway توکن را وارسی می‌کند، `x-user-id` ساختگی کلاینت را برمی‌دارد، و شناسهٔ واقعی را در metadata می‌گذارد. سرویس فقط همان شناسه را blocker یا reporter می‌داند. هدف از بدنهٔ protobuf می‌آید.

`BlockUser` جفت تازه را در Primary درج می‌کند، OK خالی برمی‌گرداند، و بعد `UserBlocked` و `SAdd` را ناهمگام انجام می‌دهد. `ListBlockedUsers` اگر کلید Redis باشد از SET می‌خواند و اگر نباشد از Replica می‌خواند و مجموعه را ناهمگام پر می‌کند.

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §21 و §32.1 و §32.2

### جریان‌های فرعی

جفت تکراری در مسدودسازی OK است و رویداد تازه ندارد، ولی `SAdd` ناهمگام همچنان زمان‌بندی می‌شود. رفع جفت غایب OK است و `alreadyUnblocked` برابر true است. گزارش تکراری با نقض یکتای `23505` به OK خالی ترجمه می‌شود. گزارش خود و مسدود کردن خود `INVALID_ARGUMENT` است. فهرست صفحه‌بندی ندارد. کلید Redis می‌تواند با اولین `SAdd` ناقص ساخته شود. عقب‌ماندگی Replica فقط روی فهرست و populate دیده می‌شود، نه روی وجودسنجی داخل تراکنش Primary.

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §7 و §18 و §19 و §34

## عملیات

| عملیات | پروتکل | نقش Business | منبع |
| --- | --- | --- | --- |
| `BlockedUserService.BlockUser` | gRPC از gateway | ساخت یا تکرار رابطهٔ مسدود | SOURCE: blocked.proto \| version: unversioned \| BlockUser |
| `BlockedUserService.UnblockUser` | gRPC از gateway | حذف رابطه یا اعلام نبودن آن | SOURCE: blocked.proto \| version: unversioned \| UnblockUser |
| `BlockedUserService.ListBlockedUsers` | gRPC از gateway | شناسه‌های مسدودشدهٔ فراخوان | SOURCE: blocked.proto \| version: unversioned \| ListBlockedUsers |
| `UserReportService.ReportUser` | gRPC از gateway | ثبت یا تکرار گزارش | SOURCE: blocked.proto \| version: unversioned \| ReportUser |
| مصرف `user-blocked-populate` | Kafka | پر کردن کش اگر کلید نباشد | SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §20 |
| `GET /health` | HTTP | پروب عملیاتی | SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §13 |

## رویداد و پیام

| نام | جهت | تولید یا مصرف | اثر بر سرویس | منبع |
| --- | --- | --- | --- | --- |
| `UserBlocked` | خروجی | بعد از درج تازه، ناهمگام و بعد از OK | شکست انتشار پاسخ را ناموفق نمی‌کند. جفت تکراری این رویداد را ندارد | SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §20 |
| `UserUnblocked` | خروجی | بعد از حذف واقعی، ناهمگام | شکست انتشار پاسخ را ناموفق نمی‌کند | SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §20 |
| `user-blocked-populate` | ورودی | روی همان topic `user-blocking-events` | اگر کلید Redis باشد هیچ. وگرنه مجموعه از Postgres پر می‌شود. offset حتی بعد از خطا mark می‌شود | SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §20 |

مصرف‌کنندهٔ رویداد خروجی در سند مشخص نیست. گزارش Kafka ندارد.

## داده

| موجودیت | کاری که سرویس با آن می‌کند | ویژگی مؤثر بر بار، اگر مستند شده | منبع |
| --- | --- | --- | --- |
| `blocked_user` | درج و حذف سخت | یکتا روی `(blocker_id, blocked_id)` و منع خودمسدودی. `ON CONFLICT DO NOTHING`. پاکسازی و partitioning نیست | SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §18 |
| `user_report` | فقط درج | یکتا روی جفت گزارش. `23505` موفقیت API است. حذف ندارد | SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §18 |
| SET در Redis با کلید `block:user:<blockerId>` | خواندن فهرست و به‌روزرسانی بعد از نوشتن | TTL برابر ۶۰ روز. `SAdd` مسدودسازی همیشه صدا زده می‌شود و می‌تواند مجموعهٔ ناقص بسازد | SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §19 |

شناسهٔ کاربر موجودیت این سرویس نیست. هر رشتهٔ حداکثر ۱۰۰ بایت بدون نویسهٔ کنترلی پذیرفته می‌شود.

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §8 و §14

## وابستگی

| سیستم | دلیل وابستگی | همگام یا غیرهمگام، اگر مستند شده | منبع |
| --- | --- | --- | --- |
| gateway | ورود gRPC و تزریق `x-user-id` | همگام، روی مسیر تماس | SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §21؛ شکل ارائه: D-108 |
| PostgreSQL | رابطه و گزارش. نوشتن Primary. فهرست در نبود کش از Replica | همگام | SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §18 |
| Redis | SET فهرست مسدودها | خواندن فهرست همگام است. `SAdd` مسدودسازی ناهمگام و بعد از OK است. نبود Redis در بوت سرویس را با NoOp بالا نگه می‌دارد | SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §19 |
| Kafka | رویداد مسدود و فرمان populate | تولید ناهمگام بعد از OK. مصرف populate جدا از RPC است | SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §20 |
| user-auth-service | این سرویس را صدا نمی‌زند. اجراکننده برای ساخت نشست به آن نیاز دارد | خارج از مسیر RPC | D-104 |

مرز هر سناریو در بخش Dependencies همان فایل است. سقف عددی pool در سند نیامده و آستانهٔ اشباع فاز ۱ برای این سرویس بسته نشده است. `Q.UBS.001`

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §30

## قواعد Business مؤثر بر بار

- مسدود کردن خود و گزارش خود رد می‌شود. شناسهٔ خالی، بلندتر از ۱۰۰ بایت، یا دارای نویسهٔ کنترلی رد می‌شود.
- مسدودسازی، رفع مسدودیت، و گزارش تکراری از دید API موفق‌اند.
- فهرست کل مجموعه را برمی‌گرداند و صفحه‌بندی ندارد.
- عقب‌ماندگی Replica روی فهرستِ بدون کش دیده می‌شود. بررسی وجود روی مسیر نوشتن داخل تراکنش Primary است.
- شکست Redis و Kafka پاسخ RPC را ناموفق نمی‌کند.
- نرخ‌محدودیت و circuit breaker در سرویس نیست.

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §7 و §14 و §18 و §23 و §24 و §30

## مستندات منبع

| عنوان | نسخه یا تاریخ | محدودهٔ استفاده‌شده |
| --- | --- | --- |
| Architecture Document — user-blocked-service | version: unversioned | §1 تا §4، §7، §8، §12 تا §15، §18 تا §24، §30، §32، §34، §36 |
| blocked.proto | version: unversioned | `BlockedUserService` و `UserReportService` |
