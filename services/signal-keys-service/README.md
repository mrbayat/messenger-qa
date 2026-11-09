# signal-keys-service

دایرکتوری کلید عمومی برای توافق کلید ناهمگام. سند منبع زیر [`source/`](source/) است. سناریوهای HTTP این فاز در [`scenario-index.md`](scenario-index.md) فهرست شده‌اند و اسکریپت k6 همان شناسه را در [`scripts/`](scripts/) دارند. چهار سناریوی device-admin طبق [D-107](../../docs/decisions.md) بازنشسته‌اند.

| | |
| --- | --- |
| Slug | `signal-keys-service` |
| Prefix | `SKS` مطابق [`docs/services.md`](../../docs/services.md) |
| وضعیت تحلیل | سناریوی HTTP این فاز `implemented` است. چهار سناریوی device-admin ‏`retired` هستند |

در این فاز تماس از gateway است و نشانهٔ موفقیت پاسخ HTTP است. `UserDeviceService` فقط بین سرویس‌ها صدا زده می‌شود و اسکریپت آن را مستقیم نمی‌زند. `D-107`. انتشار Kafka در نتیجه نیست. سلامت در [`deferred.md`](deferred.md) مانده است.

## مسئله و مسئولیت

سرویس کلید عمومی دستگاه را نگه می‌دارد تا طرف دیگر بتواند بدون آنلاین بودن گیرنده یک نشست رمزنگاری‌شده شروع کند. ثبت دستگاه، شارژ کلید یک‌بارمصرف، چرخش کلید امضاشده، خواندن کلید همتا، تحویل باندل با مصرف یک کلید یک‌بارمصرف، برچسب دستگاه، و از روی gRPC شمارش و کش و حذف دستگاه مال این سرویس است.

SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §1

## خارج از محدوده

کلید خصوصی را نمی‌بیند و امضای کلید امضاشده را وارسی نمی‌کند. کاربر را احراز هویت نمی‌کند. پیام را رمز یا منتقل نمی‌کند. HTTP یا gRPC خروجی ندارد و مصرف‌کنندهٔ Kafka نیست. شکست انتشار رویداد، پاسخ را ناموفق نمی‌کند.

SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §1 و §16

## Use Caseهای اصلی

- ثبت دستگاه و انتشار کلید هویت، کلید امضاشده، و ۱ تا ۱۵۰ کلید یک‌بارمصرف.
- تحویل باندل یک دستگاه و مصرف حداکثر یک کلید یک‌بارمصرف.
- خواندن کلید هویت و کلید امضاشدهٔ همتا، بدون مصرف کلید یک‌بارمصرف.
- شارژ ۱ تا ۱۰۰ کلید یک‌بارمصرف برای دستگاه ثبت‌شده.
- خواندن تعداد کلید یک‌بارمصرف باقی‌ماندهٔ دستگاه خود کاربر.
- چرخش کلید امضاشده، با حداکثر یک کلید فعال.
- گذاشتن برچسب نمایشی دستگاه موبایل.
- شمارش دستگاه‌های یک کاربر، بازنویسی کش دستگاه، خروج یک دستگاه وب، و حذف همهٔ دستگاه‌های یک کاربر.

## جریان‌ها

### جریان اصلی

کلاینت از gateway به `/api/signal/v1` می‌رسد. gateway بعد از اعتبارسنجی access token چهار هدر `X-User-ID`، `X-User-Role`، `X-Device-ID`، و `X-Platform-Id` را می‌گذارد. موبایل توکن را با `Authorization: Bearer <accessToken>` می‌فرستد. وب کوکی‌های `accessToken` و `refreshToken` را می‌فرستد. شکل این ارائه در `Q.UAS.001` بسته شده است. سرویس توکن را نمی‌بیند.

ثبت دستگاه `POST /keys` است و بدنه خالی با وضعیت ۲۰۰ برمی‌گردد. شروع نشست طرف دیگر `GET /keys/bundle/:userId?deviceId=` است. این GET می‌نویسد: حداکثر یک کلید یک‌بارمصرف را با `FOR UPDATE SKIP LOCKED` برمی‌دارد. اگر مخزن خالی باشد آرایه خالی و وضعیت ۲۰۰ است.

سرویس‌های دیگر برای مجموعهٔ دستگاه‌ها به gRPC روی پورت `8090` می‌روند و `x-api-key` می‌فرستند. مقدار کلید در مخزن نیست و خارج از مخزن به تیم QA داده می‌شود. حذف دستگاه REST ندارد.

SOURCE: Signal Keys Service — REST API Reference | 2.0.0 | §3 و §8 و §12؛ SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §15 و §18.4

### جریان‌های فرعی

خواندن `GET /keys/:userId/:deviceId` کلید یک‌بارمصرف را مصرف نمی‌کند و اگر مسیر همان کاربر صدازننده باشد ۴۰۳ است. شمارش باقی‌مانده از Replica است و می‌تواند از Primary عقب بماند. ثبت دوبارهٔ دستگاهی که کلید امضاشدهٔ فعال دارد ۴۰۹ یا ۵۰۰ است. شارژ برای دستگاه ثبت‌نشده، یا با شناسهٔ کلید تکراری، ۵۰۰ است نه ۴۰۴ یا ۴۰۹. چرخش دوم همزمان روی یک دستگاه یکی را ۲۰۰ و دیگری را ۴۰۹ می‌کند. فقط دستگاه با بستر `Web` را می‌شود تکی خارج کرد. `DeleteUser` رویداد Kafka منتشر نمی‌کند.

SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §5 و §13 و §15

## عملیات

| عملیات | پروتکل | نقش Business | منبع |
| --- | --- | --- | --- |
| `POST /api/signal/v1/keys` | HTTP از gateway | ثبت دستگاه و کلیدهای اول | SOURCE: Signal Keys Service — REST API Reference \| 2.0.0 \| §8 |
| `GET /api/signal/v1/keys/bundle/:userId` | HTTP از gateway | تحویل باندل و مصرف حداکثر یک کلید یک‌بارمصرف | SOURCE: Signal Keys Service — REST API Reference \| 2.0.0 \| §12 |
| `GET /api/signal/v1/keys/:userId/:deviceId` | HTTP از gateway | خواندن کلید همتا بدون مصرف | SOURCE: Signal Keys Service — REST API Reference \| 2.0.0 \| §10 |
| `POST /api/signal/v1/keys/prekeys` | HTTP از gateway | شارژ کلید یک‌بارمصرف | SOURCE: Signal Keys Service — REST API Reference \| 2.0.0 \| §11 |
| `GET /api/signal/v1/keys/count` | HTTP از gateway | شمارش کلید یک‌بارمصرف استفاده‌نشدهٔ دستگاه خودی | SOURCE: Signal Keys Service — REST API Reference \| 2.0.0 \| §9 |
| `PUT /api/signal/v1/keys/signed-prekey` | HTTP از gateway | چرخش کلید امضاشده | SOURCE: Signal Keys Service — REST API Reference \| 2.0.0 \| §13 |
| `PUT /api/signal/v1/devices/display-name` | HTTP از gateway؛ فقط `user.mobile` | برچسب دستگاه | SOURCE: Signal Keys Service — REST API Reference \| 2.0.0 \| §14 |
| `CountUserDevices` | gRPC | شمارش دستگاه کاربر از Replica | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §15 |
| `CacheUserDevices` | gRPC | بازنویسی هش Redis از فهرست Replica | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §15 |
| `LogoutWebDevice` | gRPC | حذف یک دستگاه وب | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §15 |
| `DeleteUser` | gRPC | حذف همهٔ دستگاه‌ها و کلیدهای یک کاربر | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §15 |

`GET /health` در سند است و سناریوی Business این فاز نیست.

## رویداد و پیام

| نام | جهت | تولید یا مصرف | اثر بر سرویس | منبع |
| --- | --- | --- | --- | --- |
| `user.devices.changed` | خروجی | تولید بعد از ثبت موفق و بعد از `LogoutWebDevice` موفق | شکست انتشار پاسخ را ناموفق نمی‌کند. `DeleteUser` آن را منتشر نمی‌کند | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §16.3 |
| `key_bundle.opk.low` | خروجی | تولید بعد از مصرف باندل، وقتی باقی‌مانده از آستانه کمتر است | شکست انتشار پاسخ را ناموفق نمی‌کند | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §16.3 |

مصرف‌کننده ندارد. آستانه در YAML تحویلی برابر ۱۰ است و آستانهٔ قبولی تست نیست.

SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §20.3 | kafka.opk_low_threshold

## داده

| موجودیت | کاری که سرویس با آن می‌کند | ویژگی مؤثر بر بار، اگر مستند شده | منبع |
| --- | --- | --- | --- |
| `signal_identity` و `signed_pre_key` | ثبت، خواندن همتا، چرخش | حداکثر یک کلید امضاشدهٔ فعال؛ نقض ایندکس جزئی ۴۰۹ است | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §5 و §18.4 |
| `one_time_pre_key` | ثبت دسته‌ای، شارژ، مصرف با `SKIP LOCKED` | کلید مصرف‌شده پاک نمی‌شود. ایندکس جزئی روی `is_used = FALSE` مسیر داغ را جدا می‌کند. ثبت حداکثر ۱۵۰ و شارژ حداکثر ۱۰۰ تا در یک درخواست | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §5 و §18.4 |
| `user_device` | ثبت، برچسب، فهرست، حذف | حذف هویت، کلیدها را با `ON DELETE CASCADE` می‌برد | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §5 |
| هش دستگاه در Redis | بازنویسی بعد از ثبت، برچسب، کش، و حذف | TTL در YAML تحویلی برابر ۹۶۰ ساعت است. شکست Redis بعد از commit ثبت یا حذف، پاسخ را ۵۰۰ یا `Internal` می‌کند در حالی که ردیف دیتابیس عوض شده | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §15 و §19 و §20.3 |

## وابستگی

| سیستم | دلیل وابستگی | همگام یا غیرهمگام، اگر مستند شده | منبع |
| --- | --- | --- | --- |
| gateway | ورود کلاینت HTTP و تزریق چهار هدر هویتی | همگام، روی مسیر تماس | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §6؛ شکل ارائه: Q.UAS.001 |
| PostgreSQL | هویت، کلید، دستگاه. نوشتن Primary. شمارش و فهرست دستگاه از Replica | همگام | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §18.1 |
| Redis | هش دستگاه‌های کاربر | همگام بعد از commit مسیرهایی که کش را می‌نویسند | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §19 |
| Kafka | دو رویداد خروجی | غیرهمگام و best-effort | SOURCE: Signal Keys Service — REST API Reference \| 2.0.0 \| §21.3 |
| فایل GeoIP | کشور و شهر در ثبت، اگر `X-Client-IP` آمده باشد | همگام و محلی. شکست lookup درخواست را ناموفق نمی‌کند | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §5 و §20.3 |

مرز هر سناریو در بخش Dependencies همان فایل است. سقف pool در YAML تحویلی برای Primary برابر ۲۰، Replica برابر ۴۰، و Redis برابر ۵۰ است. این عددها آستانهٔ قبولی نیستند.

SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §20.3

## قواعد Business مؤثر بر بار

- ثبت فقط ساخت است. دستگاهی که کلید امضاشدهٔ فعال دارد دوباره ثبت نمی‌شود.
- باندل GET است و می‌نویسد. دو مصرف همزمان یک دستگاه دو کلید متفاوت می‌گیرند. مخزن خالی همچنان ۲۰۰ است.
- شناسهٔ کلید یک‌بارمصرف داخل یک درخواست یکتا است. شناسهٔ تکراریِ از قبل ذخیره‌شده در شارژ ۵۰۰ است.
- `registrationId` در عمل از ۱ تا ۱۶۳۸۳ است. صفر رد می‌شود.
- خواندن کلید خودی از مسیر همتا ۴۰۳ است. باندل این محدودیت را ندارد.
- برچسب فقط با نقش `user.mobile` است.
- خروج تکی فقط برای بستر `Web` است. دستگاه بومی فقط با `DeleteUser` حذف می‌شود.
- شناسهٔ کاربر و دستگاه ۱ تا ۱۲۸ بایت است و نویسهٔ کنترلی ندارد.

SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §5 و §14 و §15

## مستندات منبع

| عنوان | نسخه یا تاریخ | محدودهٔ استفاده‌شده |
| --- | --- | --- |
| Signal Keys Service — Architecture & Design Reference | 2.0.0 | §1، §5، §6، §13، §15، §16، §18، §19، §20.3 |
| Signal Keys Service — REST API Reference | 2.0.0 | §3، §8 تا §14، §21 |
