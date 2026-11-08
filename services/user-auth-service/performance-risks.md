# ریسک‌های Performance — user-auth-service

هر ردیف یک نقطهٔ حساس است که از مستند همین سرویس درآمده. شناسه: `RSK.<SCOPE>.<NNN>`.

SLO محصول در سندهای تحویلی نیست. پیش‌فرض بار فاز ۱ در [D-106](../../docs/decisions.md) است و سناریوهای نوشته‌شده `ready` هستند. این عدد ظرفیت سرویس نیست و نوع `CAPACITY` ساخته نشده است. ردیف‌هایی که سناریو ندارند در [`deferred.md`](deferred.md) مانده‌اند.

| ID | عملیات Business | نوع حساسیت | شاهد | نوع تست کاندید | سناریو |
| --- | --- | --- | --- | --- | --- |
| RSK.UAS.001 | ورود اول موبایل با OTP | io | هر ورود تازه Redis و سپس یک تراکنش Primary برای خانواده و refresh می‌نویسد و JWT امضا می‌کند. منبع: SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.2 و §4.3 | LOAD | PT.UAS.OTP.LOAD.001 |
| RSK.UAS.002 | ارسال دوبارهٔ OTP برای یک شماره | contention | تا پایان TTL، OTP فعال مانع صدور کد تازه است و پاسخ `remainSecond` می‌دهد. TTL در develop برابر ۱۲۰ ثانیه است. SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.2؛ SOURCE: config.develop.yaml \| version: unversioned \| auth.otp_expire_seconds | LOAD | PT.UAS.OTP.LOAD.002 |
| RSK.UAS.003 | تکمیل ورود وب با QR | io | تکمیل ورود روی Primary خانواده و refresh می‌نویسد. approve داخل همین جریان است و به signal-keys هم می‌رود، ولی ظرفیت signal-keys سؤال این سناریو نیست. SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.11 و §4.10 | LOAD | PT.UAS.QR.LOAD.001 |
| RSK.UAS.004 | نظرسنجی وضعیت QR | io | کلاینت وضعیت را می‌خواند و هر بار Redis خوانده می‌شود، بدون تغییر حالت. SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.9 | LOAD | PT.UAS.QR.LOAD.002 |
| RSK.UAS.005 | چرخش نشست‌های مستقل | io | هر چرخش موفق یک تراکنش Primary با قفل ردیف و یک نوشتن replay در Redis است. SOURCE: Refresh Token — نحوه اجرا \| version: unversioned \| §4 و §11 | LOAD | PT.UAS.REF.LOAD.001 |
| RSK.UAS.013 | تکرار refresh داخل grace | io | ارائهٔ دوبارهٔ توکن چرخیده‌شده داخل پنجره نوشتن ندارد و همان جانشین را برمی‌گرداند. سند این را retry رایج شبکه می‌داند. SOURCE: Refresh Token — نحوه اجرا \| version: unversioned \| §10 و §11 | LOAD | PT.UAS.REF.LOAD.002 |
| RSK.UAS.006 | چرخش طولانی نشست | data-growth | چرخش ردیف قبلی را soft-revoke می‌کند و تا job پاکسازی نگه می‌دارد. کلید replay تا TTL می‌ماند. job در این فاز سناریو ندارد. SOURCE: Refresh Token — نحوه اجرا \| version: unversioned \| §11؛ SOURCE: User Auth Service — Architecture Documentation \| version: unversioned \| §9.4 و §12 بند ۱۰ | SOAK | PT.UAS.REF.SOAK.001 |
| RSK.UAS.007 | ارائهٔ همزمان یک refresh | contention | یک `jti` با `FOR UPDATE` روی Primary سریال می‌شود. یک درخواست می‌چرخد و بقیه همان جانشین را می‌گیرند و در مسیر grace نوشتنی ندارند. SOURCE: Refresh Token — نحوه اجرا \| version: unversioned \| §11 | STRESS | PT.UAS.REF.STRESS.001 |
| RSK.UAS.008 | تغییر ایمیل | io | به‌روزرسانی روی Primary است و یکتایی ایمیل ایندکس جزئی دارد. SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.6؛ SOURCE: User Auth Service — Architecture Documentation \| version: unversioned \| §6.1 | LOAD | PT.UAS.EMAIL.LOAD.001 |
| RSK.UAS.009 | بررسی وجود کاربر | io | خواندن شماره از Replica است. SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.4؛ SOURCE: User Auth Service — Architecture Documentation \| version: unversioned \| §6.1 | LOAD | PT.UAS.CHK.LOAD.001 |
| RSK.UAS.010 | ورود مجدد کاربر موجود | downstream | verify برای کاربر موجود `DeleteUser` را روی signal-keys صدا می‌زند و نشست‌های محلی را پاک می‌کند. SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.3 | LOAD | PT.UAS.OTP.LOAD.003 |
| RSK.UAS.014 | رد شدن approve روی سقف دستگاه ثانویه | downstream | approve پیش از نوشتن Redis ‏`CountUserDevices` را صدا می‌زند. شمار ثانویه `count − 1` است و در develop باید از ۲ کمتر باشد وگرنه ۴۰۰ است و توکن `pending` می‌ماند. SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.10؛ SOURCE: config.develop.yaml \| version: unversioned \| auth.qr_max_secondary_devices | LOAD | PT.UAS.QR.LOAD.003 |
| RSK.UAS.011 | خروج یک دستگاه و خروج وب | downstream | هر دو قبل از پاکسازی محلی `LogoutWebDevice` را روی signal-keys صدا می‌زنند. دستگاه هدف بستر `Web` دارد. خطای غیر از `NOT_FOUND` در خروج دستگاه ۵۰۰ و در خروج وب ۴۰۰ است. SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.5 و §4.12 | LOAD | PT.UAS.DLO.LOAD.001 و PT.UAS.WLO.LOAD.001 |
| RSK.UAS.012 | پاکسازی refresh با پیام job | queue | مصرف‌کنندهٔ `user-auth.refresh-token.cleanup` دسته‌ای حذف می‌کند و تا گزارش job موفق نشود offset را جلو نمی‌برد. SOURCE: Kafka topics — user-auth-service \| version: unversioned \| §5 و §6 | SOAK | هنوز نوشته نشده |

نوع حساسیت یکی از این‌هاست: `cpu`، `io`، `fan-out`، `contention`، `downstream`، `connection`، `data-growth`، `queue`.

انتشار Kafka در ورود، تکثیر کار است ولی شکست آن پاسخ HTTP را خراب نمی‌کند و در این فاز سنجیده نمی‌شود. به‌همین دلیل نوع ردیف ورود `io` مانده، نه `fan-out`. SOURCE: Kafka topics — user-auth-service | version: unversioned | رفتار publish.

سقف pool در develop برای Primary برابر ۲۰ اتصال و برای Redis برابر ۲۰۰ است. این عددها آستانهٔ قبولی سناریو نیستند. SOURCE: config.develop.yaml | version: unversioned | postgres.primary.max_conns و redis.pool_size.
