# کارهای موکول‌شده — user-blocked-service

سناریوهای این سرویس نوشته شده‌اند و فهرست‌شان در [`scenario-index.md`](scenario-index.md) است. این فایل کارهایی است که عمداً برای بعد مانده‌اند. بودن‌شان اینجا رفتن به سرویس بعدی را نگه نمی‌دارد.

تاریخ ثبت: ۲۰۲۶-۱۱-۱۰.

## عدد بار و آستانه

عددهای فاز ۱ در [D-106](../../docs/decisions.md) پذیرفته شده‌اند و داخل فایل هر سناریو نشسته‌اند. وضعیت این سناریوها در شاخص `implemented` است. این عددها SLO محصول نیستند. سقف هر اجرا ۵۰۰ درخواست در ثانیه است و بار هدف از آن پایین‌تر است.

ابزار اجرا k6 است و محیط `qa` است. `D-101`، `D-102`، `D-104` و `D-108` پذیرفته شده‌اند. `D-103` جایگزین کردن همین آستانه‌ها با SLO محصول را باز نگه می‌دارد. `D-105` پیش‌فرض سراسری وابستگی نمی‌گذارد. `Q.UBS.001` سقف pool را باز نگه می‌دارد و آستانهٔ اشباع این سرویس را در فاز ۱ عدد نمی‌کند.

## سناریوهایی که نوشته نشده‌اند

### سلامت

`GET /health` پینگ Redis و PostgreSQL و Kafka است و اگر وابسته‌ای که `disabled` نیست خراب باشد ۵۰۳ می‌دهد. سؤال عملکردی Business جدا از RPCهای بالا ندارد.

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §13 و §25

### فرمان `user-blocked-populate`

شناسهٔ مرتبط: `RSK.UBS.011`.

این فرمان از gateway زده نمی‌شود. مصرف‌کننده offset را حتی بعد از خطا mark می‌کند. اجراکنندهٔ این مخزن به Kafka تولید نمی‌کند. اثر گرم‌کردن کش سناریوی جدا ندارد.

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §20

### فهرست وقتی کلید Redis نیست

شناسهٔ مرتبط: `RSK.UBS.012`.

`PT.UBS.LST.LOAD.001` فقط مجموعه‌ای را می‌خواند که پیش از پنجره دو بار پیاپی کامل دیده شده است. خواندن Replica و عقب‌ماندگی آن، تا وقتی بشود کلید را از بیرون تست غایب کرد، سناریوی جدا ندارد.

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §18 و §19

### مجموعهٔ ناقص Redis

شناسهٔ مرتبط: `RSK.UBS.010`.

سند می‌گوید `SAdd` می‌تواند کلیدی بسازد که همهٔ ردیف‌های Primary را ندارد و فهرست بعدی همان مجموعهٔ ناقص را برگرداند. ساختن این وضعیت از gateway، جدا از مسابقه با `SAdd` ناهمگام، قطعی نیست. تا وقتی کلید را بشود غایب کرد، این نقص سناریوی بار جدا ندارد. فهرست فاز ۱ فقط بعد از شاهدِ کامل سنجیده می‌شود.

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §19 و §34

### رد شدن به‌خاطر ورودی نامعتبر

مسدود کردن خود، گزارش خود، و شناسهٔ خالی یا نامعتبر `INVALID_ARGUMENT` هستند. سند برای این ردها retry یا تقویت بار ننوشته است. سناریوی صحتِ بدون سؤال Performance ساخته نشده است.

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §7 و §14

### رفع تکراری به‌تنهایی

`UnblockUser` روی جفت غایب OK است و `alreadyUnblocked` برابر true است. این شاخه داخل رقابت `PT.UBS.UNB.STRESS.001` برای بازنده دیده می‌شود. بار جدا برای فقط همین پرچم ساخته نشده، چون نوشتن Primary ندارد.

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §7 و §14

## اسکریپت

اسکریپت هر سناریوی شاخص با همان شناسه زیر `scripts/<capability-slug>/` است. عددها از env می‌آیند. راهنمای اجرا در [`k6/README.md`](../../k6/README.md) است.
