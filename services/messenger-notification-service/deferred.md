# کارهای موکول‌شده — messenger-notification-service

سه سناریوی `SavePushToken` نوشته شده‌اند و فهرست‌شان در [`scenario-index.md`](scenario-index.md) است. این فایل کارهایی است که عمداً برای بعد مانده‌اند. بودن‌شان اینجا رفتن به سرویس بعدی را نگه نمی‌دارد.

تاریخ ثبت: ۲۰۲۶-۱۱-۱۰.

## عدد بار و آستانه

عددهای فاز ۱ در [D-106](../../docs/decisions.md) پذیرفته شده‌اند و داخل فایل هر سناریو نشسته‌اند. هر سه سناریو `implemented` هستند. این عددها SLO محصول نیستند. سقف هر اجرا ۵۰۰ درخواست در ثانیه است و بار هدف از آن پایین‌تر است.

ابزار اجرا k6 است و محیط `qa` است. `D-101`، `D-102`، `D-104` و `D-109` پذیرفته شده‌اند. `D-103` جایگزین کردن همین آستانه‌ها با SLO محصول را باز نگه می‌دارد.

## سناریوهایی که نوشته نشده‌اند

### دوقلوی REST

`POST /api/notifications/v1/user-devices/push-token` همان use case را صدا می‌زند و ۲۰۰ با `data: null` برمی‌گرداند. سطح اندازه‌گیری این فاز gRPC است. `D-109`. سنجیدن هر دو، یک مسیر را دو بار می‌شمارد.

SOURCE: Messenger Notification Service — Business & System Architecture | version: unversioned | §14 و §15 و §32

### سلامت

`GET /api/notifications/health` پینگ Redis و Kafka است و PostgreSQL را نگاه نمی‌کند. gRPC سلامت ندارد. سؤال عملکردی Business جدا از ذخیرهٔ توکن ندارد.

SOURCE: Messenger Notification Service — Business & System Architecture | version: unversioned | §15 و §32

### مصرف اعلان و پیامک

`send-notification` و `send-sms` را سرویس از Kafka می‌خواند. کلاینت از gateway آن‌ها را صدا نمی‌زند. `RSK.MNS.004` و `RSK.MNS.005`

SOURCE: Messenger Notification Service — Business & System Architecture | version: unversioned | §20 و §32

### درستی کش بعد از ذخیره

رقابت `DEL` با خواندن Replica می‌تواند توکن قبلی را دوباره کش کند. از `SavePushToken` این مقدار دیده نمی‌شود، چون پاسخ خالی است و RPC خواندن توکن نیست. `RSK.MNS.006`

SOURCE: Messenger Notification Service — Business & System Architecture | version: unversioned | §19 و §34
