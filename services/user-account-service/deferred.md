# کارهای موکول‌شده — user-account-service

سناریوهای سطح خارجی نوشته شده‌اند و فهرست‌شان در [`scenario-index.md`](scenario-index.md) است. این فایل کارهایی است که عمداً برای بعد مانده‌اند. بودن‌شان اینجا رفتن به سرویس بعدی را نگه نمی‌دارد.

تاریخ ثبت: ۲۰۲۶-۱۱-۱۵.

## عدد بار و آستانه

عددهای فاز ۱ در [D-106](../../docs/decisions.md) پذیرفته شده‌اند و داخل فایل هر سناریو نشسته‌اند. وضعیت این سناریوها در شاخص `implemented` است. این عددها SLO محصول نیستند. سقف هر اجرا ۵۰۰ درخواست در ثانیه است و بار هدف از آن پایین‌تر است.

ابزار اجرا k6 است و محیط `qa` است. `D-101`، `D-102`، `D-104` و `D-110` پذیرفته شده‌اند. `D-103` جایگزین کردن همین آستانه‌ها با SLO محصول را باز نگه می‌دارد. `D-105` پیش‌فرض سراسری وابستگی نمی‌گذارد.

## سناریوهایی که نوشته نشده‌اند

### سرویس داخلی

`UserAccountInternalService` با `x-api-key` است و gateway آن را به کلاینت نمی‌دهد. `GetUsersPrivacySettings` تا ۱۰۰ شناسه fan-out دارد. `RSK.UAC.018`. اجراکننده این RPCها را نمی‌زند. `D-110`

SOURCE: User Account Service — Architecture Document | version: unversioned | §14 و §20

### سلامت

سلامت فرایند به Redis و PostgreSQL و Kafka پروب نمی‌زند و روی قرارداد gRPC خارجی نیست.

SOURCE: User Account Service — Architecture Document | version: unversioned | §23 و §24

### مصرف `user-account-populate`

گرم کردن کش از Kafka است و کلاینت آن را صدا نمی‌زند. `RSK.UAC.019`

SOURCE: User Account Service — Architecture Document | version: unversioned | §19

### نظر HTTP داخل proto

نظر proto مسیر HTTP را نام می‌برد. سند معماری gRPC-only است. `Q.UAC.001` و `D-110`

SOURCE: User Account Service — Architecture Document | version: unversioned | §13

### خواندن پروفایل وقتی ردیف نیست

نبود ردیف و خطای repository هر دو `OK` با پروفایل خالی می‌دهند و کش نمی‌شوند. نشانهٔ موفقیت از خرابی دیتابیس جدا نیست. مسیر داغ با ردیف موجود در `PT.UAC.PRF.LOAD.001` سنجیده می‌شود.

SOURCE: User Account Service — Architecture Document | version: unversioned | §14

### ورودی نامعتبر

نام کوتاه، بیوی بلندتر از ۳۰۰ نویسه، دیدپذیری ناشناس، و `targetUserId` که UUIDv7 نیست یا با فراخوان یکی است `InvalidArgument` هستند. سند برای این ردها retry ننوشته است. سناریوی صحتِ بدون سؤال Performance ساخته نشده است.

SOURCE: User Account Service — Architecture Document | version: unversioned | §7 و §22

### پاک کردن بیو و soak اعلان

رشتهٔ خالی همان `UpdateBio` است و سؤال عملکردی جدا از `PT.UAC.PRF.LOAD.006` نیست. soak پرچم اعلان همان `SET` کش `PT.UAC.PRV.SOAK.001` است و سناریوی دوم نمی‌سازد.

SOURCE: User Account Service — Architecture Document | version: unversioned | §7 و §18

### خالی شدن ستون‌های دیگر پروفایل

اگر `Find` پیش از نوشتن نام یا بیو خطا بدهد، upsert ستون‌های دیگر را خالی می‌کند. `RSK.UAC.016`. تزریق خطای Replica از gateway نیست. رقابت `PT.UAC.PRF.STRESS.001` فقط `OK` را می‌سنجد، چون پاسخ خالی است و نام برنده از همان RPC دیده نمی‌شود.

SOURCE: User Account Service — Architecture Document | version: unversioned | §33

### کش کهنه بعد از پاک شدن

اجراکننده کلید Redis را از بیرون پاک نمی‌کند. `RSK.UAC.017`

SOURCE: User Account Service — Architecture Document | version: unversioned | §18 و §33

## اسکریپت

اسکریپت هر سناریوی شاخص با همان شناسه زیر `scripts/<capability-slug>/` است. عددها از env می‌آیند. راهنمای اجرا در [`k6/README.md`](../../k6/README.md) است.
