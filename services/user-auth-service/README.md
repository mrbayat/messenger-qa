# user-auth-service

مرجع هویت کاربر و چرخهٔ نشست در پیام‌رسان. سند منبع زیر [`source/`](source/) است. سناریوهای این فاز در [`scenario-index.md`](scenario-index.md) فهرست شده‌اند و اسکریپت k6 همان شناسه را در [`scripts/`](scripts/) دارند.

| | |
| --- | --- |
| Slug | `user-auth-service` |
| Prefix | `UAS` مطابق [`docs/services.md`](../../docs/services.md) |
| وضعیت تحلیل | سناریوی این فاز `implemented` است |

در این فاز فقط همین سرویس، و فقط از روی پاسخ HTTP، سنجیده می‌شود. ورود مجدد کاربر موجود در `PT.UAS.OTP.LOAD.003` است. رد شدن approve روی سقف دستگاه ثانویه در `PT.UAS.QR.LOAD.003` است. خروج یک دستگاه در `PT.UAS.DLO.LOAD.001` و خروج نشست وب در `PT.UAS.WLO.LOAD.001` است. job پاکسازی در [`deferred.md`](deferred.md) برای بازگشت بعدی فهرست شده است.

## مسئله و مسئولیت

سرویس کاربر را با OTP موبایل یا QR وب وارد می‌کند و برای او جفت access و refresh صادر می‌کند. نشست را با چرخش refresh ادامه می‌دهد، وجود شماره را جواب می‌دهد، و ایمیل کاربر واردشده را عوض می‌کند.

SOURCE: User Auth Service — Architecture Documentation | version: unversioned | §1

## خارج از محدوده

رجیستری دستگاه مال `signal-keys-service` است. تحویل SMS مال مصرف‌کنندهٔ `send-sms` است. اعتبارسنجی access token مسیرهای محافظت‌شده مال gateway است و این سرویس آن توکن را روی مسیرهای خودش بررسی نمی‌کند. زمان‌بندی job پاکسازی مال `messenger-job-service` است؛ این سرویس فقط پیام را مصرف می‌کند.

SOURCE: User Auth Service — Architecture Documentation | version: unversioned | §1 و §8؛ SOURCE: Refresh Token — نحوه اجرا | version: unversioned | مقدمه

## Use Caseهای اصلی

- ورود کاربر تازه با شمارهٔ موبایل و گرفتن نشست موبایل.
- ورود وب بعد از تأیید QR از روی موبایل، و گرفتن نشست وب.
- ادامهٔ نشست با چرخش refresh.
- فهمیدن اینکه یک شماره قبلاً کاربر شده است یا نه.
- گذاشتن یا عوض کردن ایمیل کاربر واردشده.
- بستن نشست یک دستگاه، یا بستن نشست وب جاری.
- پاک کردن ردیف‌های refresh که دیگر لازم نیستند، با پیام job.

## جریان‌ها

### جریان اصلی

ورود موبایل: کلاینت از gateway برای یک شماره `otp/send` می‌زند، سپس با همان شماره و کد `otp/verify` می‌زند. کد همان مقداری است که خارج از مخزن به تیم QA داده می‌شود. برای شمارهٔ بدون کاربر، سرویس کاربر را می‌سازد و توکن موبایل را در بدنه برمی‌گرداند.

ورود وب: کلاینت توکن ناشناس و توکن جفت‌شدن می‌گیرد. موبایلِ واردشده `qr/approve` را با `Authorization: Bearer <accessToken>` می‌زند. وب `qr/complete` می‌زند و کوکی‌های `accessToken` و `refreshToken` را می‌گیرد.

ادامهٔ نشست: کلاینت refresh را به `token/refresh` می‌دهد. موبایل refresh را در بدنه می‌فرستد و جفت تازه را در بدنه می‌گیرد. وب کوکی `refreshToken` را می‌فرستد و هر دو کوکی را تازه می‌گیرد. اگر کلاینت همان refresh قبلی را داخل پنجرهٔ grace دوباره بفرستد، سرویس همان جانشین را بدون نوشتن تازه برمی‌گرداند.

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.2، §4.3، §4.7 تا §4.11، §4.13؛ SOURCE: Refresh Token — نحوه اجرا | version: unversioned | §11. شکل Bearer و کوکی در `Q.UAS.001` بسته شده است. نام کوکی در سند سرویس هم `accessToken` و `refreshToken` است.

### جریان‌های فرعی

اگر برای یک شماره OTP هنوز زنده باشد، ارسال دوباره کد تازه نمی‌سازد و `remainSecond` برمی‌گرداند. نظرسنجی `qr/status` حالت را عوض نمی‌کند. تغییر ایمیل به آدرس نرمال‌شدهٔ خودش نوشتن ندارد. بررسی وجود کاربر، خطای دیتابیس را هم با `exists: false` و وضعیت ۲۰۰ جواب می‌دهد.

ورود مجدد شمارهٔ موجود، قبل از صدور توکن، دستگاه‌ها را در signal-keys پاک می‌کند. این شاخه سناریوی `PT.UAS.OTP.LOAD.003` است. خروج یک دستگاه و خروج وب هم سناریو دارند. مصرف job در سناریوی این فاز نیست.

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.2، §4.3، §4.4، §4.6، §4.9

## عملیات

| عملیات | پروتکل | نقش Business | منبع |
| --- | --- | --- | --- |
| `POST /api/auth/v1/otp/send` | HTTP از gateway | صدور یا نگه داشتن OTP یک شماره | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.2 |
| `POST /api/auth/v1/otp/verify` | HTTP از gateway | ساخت کاربر تازه، یا ورود مجدد کاربر موجود و صدور نشست موبایل | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.3 |
| `POST /api/auth/v1/check-user` | HTTP از gateway؛ موبایل با `Authorization: Bearer` | اعلام وجود شماره | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.4؛ شکل هدر: Q.UAS.001 |
| `POST /api/auth/v1/email/change` | HTTP از gateway؛ موبایل با `Authorization: Bearer` | ثبت ایمیل نرمال‌شده | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.6؛ شکل هدر: Q.UAS.001 |
| `POST /api/auth/v1/qr/anon-token` | HTTP از gateway | صدور JWT ناشناس برای شروع QR | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.7 |
| `POST /api/auth/v1/qr/request` | HTTP از gateway | ساخت توکن جفت‌شدن | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.8 |
| `GET /api/auth/v1/qr/status` | HTTP از gateway | خواندن وضعیت جفت‌شدن | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.9 |
| `POST /api/auth/v1/qr/approve` | HTTP از gateway؛ موبایل با `Authorization: Bearer` | تأیید جفت‌شدن | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.10؛ شکل هدر: Q.UAS.001 |
| `POST /api/auth/v1/qr/complete` | HTTP از gateway؛ پاسخ با کوکی `accessToken` و `refreshToken` | صدور نشست وب | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.11 |
| `POST /api/auth/v1/token/refresh` | HTTP از gateway | چرخش refresh | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.13 |
| `POST /api/auth/v1/devices/logout` | HTTP از gateway؛ موبایل با `Authorization: Bearer` | خروج یک دستگاه وب همان کاربر | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.5؛ شکل هدر: Q.UAS.001 |
| `POST /api/auth/v1/web/logout` | HTTP از gateway؛ وب با کوکی `accessToken` و `refreshToken` | خروج نشست فعلی وب و پاک کردن کوکی | SOURCE: User Auth Service — REST API Reference \| version: unversioned \| §4.12؛ شکل کوکی: Q.UAS.001 |
| `POST /api/auth/v1/logout` | HTTP از gateway؛ موبایل با `Authorization: Bearer` | خروج کامل موبایل و پاک کردن دستگاه‌ها در signal-keys (`DeleteUser`) | SOURCE: User Auth Service — REST API Reference \| `POST /api/auth/v1/logout` |
| `POST /api/auth/v1/two-step/enable` | HTTP از gateway؛ موبایل با `Authorization: Bearer` | فعال‌سازی یا به‌روزرسانی PIN شش‌رقمی و ایمیل بازیابی | SOURCE: User Auth Service — REST API Reference \| `POST /api/auth/v1/two-step/enable` |
| `POST /api/auth/v1/two-step/disable` | HTTP از gateway؛ موبایل با `Authorization: Bearer` | غیرفعال‌سازی تأیید دومرحله‌ای پس از بررسی PIN فعلی | SOURCE: User Auth Service — REST API Reference \| `POST /api/auth/v1/two-step/disable` |
| `POST /api/auth/v1/two-step/verify` | HTTP از gateway؛ عمومی (با `challengeToken`) | تکمیل ورود موبایل برای کاربر دارای 2FA، حذف دستگاه‌ها (`DeleteUser`) و صدور توکن | SOURCE: User Auth Service — REST API Reference \| `POST /api/auth/v1/two-step/verify` |

مصرف `user-auth.refresh-token.cleanup` در سند است و در این فاز سناریو ندارد.

## رویداد و پیام

| نام | جهت | تولید یا مصرف | اثر بر سرویس | منبع |
| --- | --- | --- | --- | --- |
| `send-sms` | خروجی | تولید هنگام OTP تازه، اگر حالت تصادفی روشن باشد | شکست انتشار، پاسخ HTTP را ناموفق نمی‌کند | SOURCE: Kafka topics — user-auth-service \| version: unversioned \| §1 و رفتار publish |
| `user.created` | خروجی | تولید هنگام ساخت کاربر در verify | شکست انتشار، پاسخ HTTP را ناموفق نمی‌کند | SOURCE: Kafka topics — user-auth-service \| version: unversioned \| §4 |
| `user.logged_out` | خروجی | تولید هنگام ورود مجدد کاربر موجود | در `PT.UAS.OTP.LOAD.003` تولید می‌شود و شرط قبولی HTTP نیست | SOURCE: Kafka topics — user-auth-service \| version: unversioned \| §3 |
| `user.sessions.logout_requested` | خروجی | تولید هنگام بستن نشست، و در ورود مجدد فقط اگر `DeleteUser` دستگاهی برگرداند | در `PT.UAS.OTP.LOAD.003`، `PT.UAS.DLO.LOAD.001` و `PT.UAS.WLO.LOAD.001` تولید می‌شود و شرط قبولی HTTP نیست | SOURCE: Kafka topics — user-auth-service \| version: unversioned \| §2 |
| `user-auth.refresh-token.cleanup` | ورودی | مصرف برای job پاکسازی | سناریو ندارد | SOURCE: Kafka topics — user-auth-service \| version: unversioned \| §5 |
| `job.execution.reported` | خروجی | تولید نتیجهٔ همان job | سناریو ندارد | SOURCE: Kafka topics — user-auth-service \| version: unversioned \| §6 |

## داده

| موجودیت | کاری که سرویس با آن می‌کند | ویژگی مؤثر بر بار، اگر مستند شده | منبع |
| --- | --- | --- | --- |
| `users` | ساخت در ورود اول، خواندن وجود کاربر از Replica، به‌روزرسانی ایمیل روی Primary | یکتایی جزئی شماره و ایمیل | SOURCE: User Auth Service — Architecture Documentation \| version: unversioned \| §6.1 |
| `refresh_tokens` و `refresh_token_families` | ساخت هنگام صدور نشست و چرخش با قفل ردیف روی Primary | ردیف چرخیده‌شده تا job می‌ماند؛ یک `jti` در هر لحظه سریال می‌شود | SOURCE: Refresh Token — نحوه اجرا \| version: unversioned \| §6 و §11 |
| OTP در Redis | یک کد فعال برای هر شماره تا TTL | در develop مقدار TTL برابر ۱۲۰ ثانیه است | SOURCE: config.develop.yaml \| version: unversioned \| auth.otp_expire_seconds |
| حالت QR در Redis | توکن جفت‌شدن تا TTL | در develop مقدار TTL برابر ۲۰۰ ثانیه است | SOURCE: config.develop.yaml \| version: unversioned \| auth.qr_expire_seconds |
| replay در Redis | نگاشت `jti` قدیمی به refresh تازه | TTL در develop برابر ۶۰۴۸۰۰ ثانیه است و کلید زود پاک نمی‌شود | SOURCE: config.develop.yaml \| version: unversioned \| auth.refresh_replay_cache_ttl_seconds |

## وابستگی

| سیستم | دلیل وابستگی | همگام یا غیرهمگام، اگر مستند شده | منبع |
| --- | --- | --- | --- |
| gateway | ورود کلاینت؛ اعتبارسنجی access token در مسیر محافظت‌شده. موبایل Bearer می‌فرستد و وب کوکی | همگام، روی مسیر تماس | SOURCE: Refresh Token — نحوه اجرا \| version: unversioned \| §1؛ شکل ارائه: Q.UAS.001 |
| PostgreSQL | کاربر، refresh، خانواده | همگام؛ نوشتن Primary، خواندن بیرون از تراکنش Replica | SOURCE: User Auth Service — Architecture Documentation \| version: unversioned \| §6.1 |
| Redis | OTP، QR، replay، توکن ناشناس | همگام | SOURCE: User Auth Service — Architecture Documentation \| version: unversioned \| §6.2 |
| Kafka | رویداد ورود و مصرف job | غیرهمگام برای رویداد دامنه | SOURCE: Kafka topics — user-auth-service \| version: unversioned \| رفتار publish |
| signal-keys-service | شمارش دستگاه در approve، و حذف دستگاه در ورود مجدد و خروج | همگام gRPC | SOURCE: User Auth Service — Architecture Documentation \| version: unversioned \| §5.2 |

کندی Kafka به نتیجهٔ عملکرد نسبت داده نمی‌شود. کندی signal-keys در `PT.UAS.OTP.LOAD.003`، `PT.UAS.QR.LOAD.003`، `PT.UAS.DLO.LOAD.001` و `PT.UAS.WLO.LOAD.001` داخل Latency است، چون `DeleteUser`، `CountUserDevices` و `LogoutWebDevice` پیش از پاسخ HTTP برمی‌گردند. اجراکننده این RPCها را مستقیم نمی‌زند. `D-107` مرز هر سناریو در Dependencies همان فایل است.

## قواعد Business مؤثر بر بار

- هر شماره در هر لحظه یک OTP فعال دارد. TTL در `config.develop.yaml` برابر ۱۲۰ ثانیه است.
- ورود این فاز همیشه `otp/send` و بعد `otp/verify` است. مقدار کد در مخزن نوشته نمی‌شود.
- شماره و ایمیل غیرخالی یکتا هستند.
- سقف دستگاه ثانویه در develop برابر ۲ است. شمار ثانویه `CountUserDevices − 1` است. شاخهٔ ۴۰۰ این سقف سناریوی `PT.UAS.QR.LOAD.003` است.
- سیاست refresh در develop برابر `family` است. ارائهٔ همزمان یک توکن پشت قفل ردیف صف می‌شود. آستانهٔ سوءاستفاده برابر ۳ و پنجرهٔ grace برابر ۶۰۴۸۰۰ ثانیه است.
- سقف اتصال Primary در develop برابر ۲۰ و Redis برابر ۲۰۰ است. این‌ها آستانهٔ قبولی تست نیستند.

SOURCE: config.develop.yaml | version: unversioned | auth و postgres.primary.max_conns و redis.pool_size؛ SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.2 و §4.6؛ SOURCE: Refresh Token — نحوه اجرا | version: unversioned | §11

## مستندات منبع

| عنوان | نسخه یا تاریخ | محدودهٔ استفاده‌شده |
| --- | --- | --- |
| User Auth Service — Architecture Documentation | version: unversioned | §1، §5، §6، §8، §9 |
| User Auth Service — REST API Reference | version: unversioned | §4.2 تا §4.13 |
| Kafka topics — user-auth-service | version: unversioned | §1 تا §6 و رفتار publish |
| Refresh Token — نحوه اجرا | version: unversioned | §1، §3، §4، §11 |
| config.develop.yaml | version: unversioned | کلیدهای `auth`، `postgres.primary.max_conns`، `redis.pool_size` |
