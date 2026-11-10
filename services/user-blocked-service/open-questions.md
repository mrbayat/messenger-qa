# سؤال‌های باز — user-blocked-service

سؤال این‌جا می‌ماند تا رفتار یا عدد، داخل سناریو به‌شکل واقعیت محصول نوشته نشود. شناسه طبق [قرارداد شناسه](../../docs/standards/id-convention.md) است: `Q.<SCOPE>.<NNN>`. کار موکول‌شدهٔ همین سرویس در [`deferred.md`](deferred.md) یکجا فهرست شده است.

| ID | موضوع | شکاف یا تناقض | اثری که بر طراحی می‌گذارد | وضعیت |
| --- | --- | --- | --- | --- |
| Q.UBS.001 | سقف pool برای PostgreSQL و Redis | سند معماری pool را قابل تنظیم گفته و عدد Primary، Replica، و Redis را نداده است. روش نمونه در D-106 هست، ولی ۸۰٪ سقف بدون خود سقف ساخته نمی‌شود | فاز ۱ برای این سرویس آستانهٔ اشباع عددی ندارد و `SATURATION=none` است. گذردهی و تأخیر و خطا از D-106 آمده‌اند. رسیدن عدد pool آستانه را به سناریوهای موجود اضافه می‌کند و شناسهٔ جدید نمی‌سازد | open |
| Q.UBS.002 | مسیر REST داخل نظر proto | نظر `blocked.proto` مسیر `/api/blocked/v1/*` و `POST /api/reports/v1/user` را نام می‌برد. سند معماری می‌گوید API کسب‌وکار فقط gRPC است و REST از این کد حذف شده | بسته شد. اجراکننده همان gRPC در gateway را می‌زند. `D-108`. آن مسیرهای REST سناریو ندارند | resolved |

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §13 و §30 و §36.C

وضعیت: `open` یا `resolved`. سؤال `resolved` حذف نمی‌شود؛ نتیجه و منبع تصمیم در ستون اثر نوشته می‌شود.
