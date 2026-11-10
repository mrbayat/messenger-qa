# ریسک‌های Performance — messenger-notification-service

هر ردیف یک نقطهٔ حساس است که از مستند همین سرویس درآمده. شناسه: `RSK.<SCOPE>.<NNN>`.

SLO محصول در سند تحویلی نیست. پیش‌فرض بار فاز ۱ در [D-106](../../docs/decisions.md) است و سه سناریوی نوشته‌شده `implemented` هستند. این عدد ظرفیت سرویس نیست. موارد بدون سناریو در [`deferred.md`](deferred.md) مانده‌اند.

| ID | عملیات Business | نوع حساسیت | شاهد | نوع تست کاندید | سناریو |
| --- | --- | --- | --- | --- | --- |
| RSK.MNS.001 | ثبت توکن پوش | io | upsert روی Primary و `DEL` روی Redis با WaitGroup همزمان اجرا می‌شوند. شکست دیتابیس پاسخ را خراب می‌کند و شکست `DEL` فقط هشدار است. SOURCE: Messenger Notification Service — Business & System Architecture \| version: unversioned \| §18 و §19 و §30 | LOAD | PT.MNS.TOK.LOAD.001 |
| RSK.MNS.002 | چند ذخیرهٔ همزمان یک کاربر | contention | کلید اصلی `user_id` است و `ON CONFLICT DO UPDATE` ردیف را جایگزین می‌کند. همزمانی ردیف تازه نمی‌سازد. SOURCE: Messenger Notification Service — Business & System Architecture \| version: unversioned \| §7 و §18 | STRESS | PT.MNS.TOK.STRESS.001 |
| RSK.MNS.003 | جایگزینی طولانی توکن | io | هر ذخیره همان upsert و همان `DEL` است. job پاکسازی ردیف نیست و تکرار ردیف را ضرب نمی‌کند. SOURCE: Messenger Notification Service — Business & System Architecture \| version: unversioned \| §18 و §19 | SOAK | PT.MNS.TOK.SOAK.001 |
| RSK.MNS.004 | دستهٔ اعلان | fan-out | مصرف‌کننده تا ۵۰ پیام یا ۳۰۰ میلی‌ثانیه جمع می‌کند، توکن را از کش یا Replica می‌خواند، و به FCM می‌دهد. offset پیش از ارسال علامت می‌خورد. از gateway مسیری ندارد. SOURCE: Messenger Notification Service — Business & System Architecture \| version: unversioned \| §20 و §30 و §32 | LOAD | هنوز نوشته نشده |
| RSK.MNS.005 | پیامک OTP | io | پیام کهنه‌تر از پنج دقیقه ارسال نمی‌شود. خطای HTTP درگاه همچنان offset را جلو می‌برد. از gateway مسیری ندارد. SOURCE: Messenger Notification Service — Business & System Architecture \| version: unversioned \| §7 و §32 | LOAD | هنوز نوشته نشده |
| RSK.MNS.006 | کهنه‌ماندن کش توکن | consistency | `DEL` با نوشتن مسابقه می‌دهد و خواندن Replica می‌تواند توکن قبلی را تا TTL دوباره کش کند. RPC خواندنی برای دیدن توکن نیست. SOURCE: Messenger Notification Service — Business & System Architecture \| version: unversioned \| §19 و §34 | — | هنوز نوشته نشده |
