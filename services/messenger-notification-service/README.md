# messenger-notification-service

ثبت توکن پوش کاربر و مصرف اعلان و پیامک. سند منبع زیر [`source/`](source/) است. سناریوهای این فاز در [`scenario-index.md`](scenario-index.md) فهرست شده‌اند و اسکریپت k6 همان شناسه را در [`scripts/`](scripts/) دارند.

| | |
| --- | --- |
| Slug | `messenger-notification-service` |
| Prefix | `MNS` مطابق [`docs/services.md`](../../docs/services.md) |
| وضعیت تحلیل | سناریوی این فاز `implemented` است |

در این فاز فقط `SavePushToken` از روی وضعیت gRPC سنجیده می‌شود. gateway این RPC را به کلاینت می‌دهد. `D-109`. این سرویس با `UserDeviceService` داخلی signal-keys یکی نیست. `D-107`. مصرف Kafka، سلامت، و دوقلوی REST همین ذخیره در [`deferred.md`](deferred.md) مانده‌اند.

## مسئله و مسئولیت

سرویس توکن پوش یک کاربر را نگه می‌دارد، اعلان چت و تماس را از Kafka می‌خواند و به FCM می‌دهد، و OTP را از Kafka می‌خواند و به درگاه پیامک می‌دهد. ذخیرهٔ توکن تنها مسیری است که کلاینت از gateway صدا می‌زند.

SOURCE: Messenger Notification Service — Business & System Architecture | version: unversioned | §2 و §4 و §15

## خارج از محدوده

احراز هویت مال gateway است. این سرویس JWT نمی‌بیند و فقط شکل `x-user-id` را چک می‌کند. چند دستگاه برای یک کاربر در مدل داده نیست. صف مرده و محدودیت نرخ در پیاده‌سازی نیست.

SOURCE: Messenger Notification Service — Business & System Architecture | version: unversioned | §21 و §34

## Use Caseهای اصلی

- ثبت یا جایگزینی توکن پوش کاربر واردشده.
- خواندن توکن و فرستادن دستهٔ اعلان به FCM، از روی پیام Kafka.
- فرستادن OTP به درگاه پیامک، از روی پیام Kafka.
- جواب سلامت HTTP برای Redis و Kafka.

## جریان ذخیره

کلاینت با Bearer به gateway می‌رسد. gateway ‏`x-user-id` را روی metadata می‌گذارد. `SavePushToken` همان use case مسیر REST را صدا می‌زند: upsert روی Primary و `DEL` همزمان روی Redis. پاسخ موفق خالی است. شکست نوشتن `INTERNAL` است. شکست `DEL` پاسخ را ناموفق نمی‌کند.

SOURCE: Messenger Notification Service — Business & System Architecture | version: unversioned | §15 و §18 و §19 و §32

## داده

جدول `user_devices` کلید اصلی‌اش `user_id` است. بستر فقط `Web`، `ANDROID` و `IOS` است. توکن ۳۲ تا ۴۰۹۶ نویسه از `[A-Za-z0-9-_:./]` است و فاصله و مقدار placeholder ندارد. فهرست رشته‌های placeholder در سند نیامده است. `Q.MNS.001`

SOURCE: Messenger Notification Service — Business & System Architecture | version: unversioned | §7 و §18

## ریسک و سؤال

ریسک‌ها در [`performance-risks.md`](performance-risks.md) و سؤال باز در [`open-questions.md`](open-questions.md) است.
