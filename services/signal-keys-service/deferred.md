# کارهای موکول‌شده — signal-keys-service

سناریوهای این سرویس نوشته شده‌اند و فهرست‌شان در [`scenario-index.md`](scenario-index.md) است. این فایل کارهایی است که عمداً برای بعد مانده‌اند. بودن‌شان اینجا رفتن به سرویس بعدی را نگه نمی‌دارد.

تاریخ ثبت: ۲۰۲۶-۱۱-۰۸.

## عدد بار و آستانه

عددهای فاز ۱ در [D-106](../../docs/decisions.md) پذیرفته شده‌اند و داخل فایل هر سناریو نشسته‌اند. سناریوهای HTTP در شاخص `implemented` هستند. چهار سناریوی device-admin طبق [D-107](../../docs/decisions.md) `retired` هستند. این عددها SLO محصول نیستند. سقف هر اجرا ۵۰۰ درخواست در ثانیه است و بار هدف از آن پایین‌تر است.

ابزار اجرا k6 است و محیط `qa` است. `D-101`، `D-102` و `D-104` پذیرفته شده‌اند. `D-103` جایگزین کردن همین آستانه‌ها با SLO محصول را باز نگه می‌دارد. `D-105` پیش‌فرض سراسری وابستگی نمی‌گذارد.

## سناریوهایی که نوشته نشده‌اند

### مسیر ۵۰۰ بدون رقابت جدا

ثبت همزمان با `signedPreKey.id` یکسان بازنده را ۵۰۰ می‌کند. `PT.SKS.REG.STRESS.001` شناسه‌ها را متمایز می‌کند تا ۴۰۹ ایندکس کلید فعال سنجیده شود. شارژ برای دستگاه ثبت‌نشده هم ۵۰۰ است، ولی نتیجهٔ هر درخواست قطعی است و رقابت ندارد. `PT.SKS.OPK.STRESS.001` فقط برخورد همزمان یک بدنه روی دستگاه ثبت‌شده را می‌سنجد. این دو شاخه سناریوی جدا ندارند.

SOURCE: Signal Keys Service — REST API Reference | 2.0.0 | §8 و §11 و §21.2

### سلامت

`GET /health` پینگ Primary و Replica است و Redis و Kafka را نگاه نمی‌کند. پاسخ ۲۰۰ یا ۵۰۳ با بدنهٔ خالی است. سؤال عملکردی Business جدا از مسیرهای بالا ندارد.

SOURCE: Signal Keys Service — REST API Reference | 2.0.0 | §7

### تحویل Kafka و GeoIP به‌عنوان نتیجه

انتشار `user.devices.changed` و `key_bundle.opk.low` پاسخ را ناموفق نمی‌کند. lookup مکان در ثبت best-effort است و شکستش درخواست را خراب نمی‌کند. هیچ سناریو تحویل رویداد یا پر شدن کشور و شهر را نشانهٔ موفقیت نمی‌گیرد.

SOURCE: Signal Keys Service — REST API Reference | 2.0.0 | §21.3؛ SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §5

### یادداشت برای user-auth

`CountUserDevices` برای کاربر ناشناس `OK` و `count` برابر ۰ است. `Q.UAS.003` در user-auth بسته شده و شاخهٔ ۴۰۰ سقف دستگاه سناریوی `PT.UAS.QR.LOAD.003` است. این سرویس آن سناریو را بازنویسی نمی‌کند.

SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §15

## gRPC داخلی دستگاه

`CountUserDevices`، `CacheUserDevices`، `LogoutWebDevice` و `DeleteUser` از gateway در دسترس نیستند. اسکریپت این چهار سناریو برداشته شده است. `D-107`

## اسکریپت

اسکریپت هر سناریوی HTTP با همان شناسه زیر `scripts/<capability-slug>/` است. عددها از env می‌آیند. راهنمای اجرا در [`k6/README.md`](../../k6/README.md) است.
