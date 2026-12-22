# اجرای k6

این راهنما برای `user-auth-service`، `signal-keys-service`، `user-blocked-service`، `messenger-notification-service`، `user-account-service`، `messenger-app-version-service` و `messenger-app-config-service` است. هر سناریوی شاخص یک فایل `PT.*.js` زیر `services/<service>/scripts/<capability>/` دارد. رفتار همان سناریو زیر `k6/lib/<service-slug>/` است. بقیهٔ `k6/lib/` موتور اجرا، کلاینت، و پیش‌شرط مشترک است.

## پیش‌نیاز

- k6 روی ماشین اجرا. اسکریپت‌ها با k6 0.57 بررسی شده‌اند.
- `psql` برای نمونه‌گیری PostgreSQL، فقط وقتی `SATURATION_ENABLED=true` است.
- دسترسی شبکه از همان ماشین به gateway محیط `qa`.
- کد OTP همان مقداری است که تیم QA در env سرویس روی `qa` گذاشته است. این مقدار داخل git نیست.

## تنظیم

```text
cp .env.example .env
```

`.env` را پر کنید. این‌ها بدون مقدار معتبر اجرا نمی‌شوند:

- `GATEWAY_BASE_URL` آدرس gateway، بدون اسلش آخر.
- `OTP_CODE` کد ثابت qa.
- `GATEWAY_GRPC_ADDR` به شکل `host:port` و بدون scheme، برای gRPC مسدودسازی، `SavePushToken` اعلان، `UserAccountExternalService` و `ClientConfigService/GetActiveClientConfig`. `GATEWAY_GRPC_PLAINTEXT` پیش‌فرض `false` است و فقط برای درگاه بدون TLS `true` می‌شود. کلاینت Bearer می‌فرستد و `x-user-id` را نمی‌فرستد. `D-108`، `D-109`، `D-110` و `D-111`
- با `SATURATION_ENABLED=true`، اتصال هر سیگنال اشباعی که همان سناریو در `SATURATION` نام برده است. نام‌ها `uas_primary`، `uas_replica`، `uas_redis`، `uas_lock`، `sks_primary`، `sks_replica`، `sks_redis`، `mns_primary`، `mns_replica`، `mns_redis`، `uac_primary`، `uac_replica`، `uac_redis`، `mav_replica`، `mav_redis`، `mac_replica` و `mac_redis` هستند. مقدار `none` یعنی آن سناریو در فاز ۱ آستانهٔ اشباع عددی ندارد و نمونه‌گیر فقط تا پایان اجرا صبر می‌کند.

`SATURATION_ENABLED` پیش‌فرض `true` است. `false` نمونه‌گیر Redis و PostgreSQL را اجرا نمی‌کند، آدرس آن اتصال‌ها لازم نیست، و قبول یا رد فقط از آستانهٔ k6 می‌آید. مقدار دیگری غیر از `true` و `false` اجرا را قبل از بار رد می‌کند.

`PHONE_BASE` نه رقم بعد از `+989` است. هر اجرای تازه باید آن را حداقل به اندازهٔ جمعیت مصرف‌شده جلو ببرد، چون کاربر ساخته‌شده از API این فاز پاک نمی‌شود. شناسهٔ هدف `user-blocked-service` هم از همین پایه ساخته می‌شود. اگر پایه عوض نشود، مسدودسازی تازه به مسیر تکرار می‌افتد. سناریوی پروفایل کاربر دیگر در `user-account-service` برای هر کاربر مجازی دو ورود می‌سازد: خواننده و هدف.

عددهای `PT_*` پیش‌فرض D-106 هستند. عوض کردنشان اجرا را از متن سناریو جدا می‌کند. آستانهٔ هر سناریو کلید خودش را دارد و از سناریوی دیگر ارث نمی‌برد.

## اجرا

از ریشهٔ مخزن:

```text
k6/run.sh PT.UAS.OTP.LOAD.001
k6/run.sh PT.SKS.REG.LOAD.001
k6/run.sh PT.UBS.BLK.LOAD.001
k6/run.sh PT.MNS.TOK.LOAD.001
k6/run.sh PT.UAC.PRF.LOAD.001
k6/run.sh PT.MAV.CHK.LOAD.001
k6/run.sh PT.MAC.CFG.LOAD.001
```

`k6/run.sh` فایل `.env` را می‌خواند. با `SATURATION_ENABLED=true` نمونه‌گیر اشباع را کنار تست نگه می‌دارد و k6 را با `--include-system-env-vars` اجرا می‌کند. k6 متغیر محیط سیستم را خودش به اسکریپت نمی‌دهد.

با نمونه‌گیر روشن، خروج صفر یعنی هم آستانهٔ k6 قبول شده و هم هیچ نمونهٔ اشباع از سقف نگذشته است. با نمونه‌گیر خاموش، خروج صفر فقط قبول آستانهٔ k6 است. خروج غیرصفر یعنی همان معیاری که برای این حالت فعال بوده رد شده است.

## استخر کاربر سوکت

`PT.SOCKET.POOL.LOAD.001` و `PT.SOCKET.POOL.LOAD.002` با `k6/run.sh` اجرا نمی‌شوند. اجرای آن‌ها `k6/pool.sh` است، چون تعداد کار را از فایل استخر حساب می‌کند و کاربر ساخته‌شده را در همان فایل ادغام می‌کند. [`socket/README.md`](../socket/README.md) و `D-112`

```text
k6/pool.sh grow 1000
k6/pool.sh refresh
k6/pool.sh status
```

بلوک `SOCKET_POOL_*` و `PT_SOCKET_POOL_*` در `.env.example` است. `SOCKET_POOL_PHONE_BASE` جدا از `PHONE_BASE` است و بازهٔ این دو هم‌پوشانی ندارد. `K6_BIN` اگر k6 روی PATH نیست مسیر آن را می‌دهد. فایل استخر توکن زنده دارد و در git نمی‌آید.

## سناریوهای سوکت

سناریوهای خود سوکت، مثل `PT.SOCKET.CONN.LOAD.001`، با `k6/run.sh` اجرا می‌شوند. `run.sh` اسکریپت را زیر `services/` و `socket/` پیدا می‌کند و `SOCKET_POOL_FILE` نسبی را نسبت به ریشهٔ مخزن مطلق می‌کند. پیش از اجرا استخر باید کاربر معتبر کافی داشته باشد:

```text
k6/pool.sh refresh
k6/run.sh PT.SOCKET.CONN.LOAD.001
```

k6 کلاینت Socket.IO ندارد. `k6/lib/socket/engineio.js` قاب‌های Engine.IO و Socket.IO v4 را با `k6/ws` می‌سازد. بلوک `SOCKET_URL`، `SOCKET_PATH`، `SOCKET_AUTH_MODE` و `PT_SOCKET_CONN_*` در `.env.example` است. `D-113`

## نتیجه

k6 روی خروجی استاندارد برای هر آستانه `قبول` یا `رد` می‌نویسد. فایل `k6-results/<scenario>.json` خلاصهٔ خام k6 است. سناریوهای اتصال سوکت گزارش خوانا را در `k6-results/<scenario>.report.txt` هم می‌نویسند. با `SATURATION_ENABLED=true` فایل `k6-results/<scenario>.saturation.txt` نمونه‌های ۱۰ثانیه‌ای اشباع است. با `false` این فایل ساخته نمی‌شود.

| شاخص | معنی |
| --- | --- |
| `work_ok{phase:steady}` | تعداد کار موفق در steady. کف آن نرخ سناریو ضرب در طول پنجره است |
| `work_failed{phase:steady}` | نرخ کار ناموفق در steady. باید کمتر از `ERROR_RATE` همان سناریو باشد |
| `work_latency{phase:steady}` | تأخیر کار، بدون Think time. p95 و p99 با سقف همان سناریو سنجیده می‌شوند |
| `work_timeout` | تعداد timeout. timeout هم ناموفق است و جدا شمرده می‌شود |
| `correctness_failed` | نقض یکتایی کلید یا الگوی موج که جدا از نرخ خطا سناریو را رد می‌کند |
| `wire_calls` | جمع درخواست HTTP و gRPC اندازه‌گیری‌شده. نرخ میانگین نباید به ۵۰۰ در ثانیه برسد |

پنجرهٔ steady بعد از `RAMP_SECONDS` شروع می‌شود. در مدل موج همهٔ موج‌ها داخل پنجره‌اند. توقف ۱۰درصد خطا در k6 با آستانهٔ تجمعی `work_failed` بعد از `ERROR_ABORT_DELAY` است. در مدل موج، برقرار نبودن الگوی همان موج، موج بعدی را شروع نمی‌کند.

رشد ردیف soak آستانهٔ قبولی ندارد و این اجراکننده برایش عدد رد و قبول نمی‌سازد.

## چیدمان

```text
k6/lib/runtime/              موتور اجرا: env، متریک، آستانه، فاز، تعریف سناریو
k6/lib/clients/              کلاینت HTTP و کلاینت gRPC گیت‌وی
k6/lib/session/              ورود واقعی و شناسهٔ کاربر مجازی
k6/lib/signal/               ساخت کلید و ثبت دستگاه، فقط برای پیش‌شرط قبل از پنجره
k6/lib/user-auth-service/    رفتار سناریوهای user-auth
k6/lib/signal-keys-service/  رفتار سناریوهای signal-keys
k6/lib/user-blocked-service/ رفتار سناریوهای user-blocked
k6/lib/messenger-notification-service/  رفتار سناریوهای اعلان
k6/lib/user-account-service/    رفتار سناریوهای حساب
k6/lib/messenger-app-version-service/   رفتار سناریوهای بررسی نسخه
k6/lib/messenger-app-config-service/    رفتار سناریوهای کانفیگ کلاینت
k6/lib/socket/               استخر کاربر سوکت، قاب‌های Socket.IO و رفتار سناریوهای سوکت
k6/pool.sh و k6/pool.py      اجرای استخر و فایل استخر
```

- فایل سناریو زیر `services/<service>/scripts/` فقط شناسه را به رفتار همان سرویس وصل می‌کند.
- هر سرویس فقط رفتار پوشهٔ خودش را صدا می‌زند. ورود و ثبت دستگاه، که هر دو برای ساخت داده لازم دارند، در `session/` و `signal/` است.
- ورود موبایل `otp/send` و `otp/verify` واقعی است. نشست وب از جریان QR ساخته می‌شود.
- تماس HTTP فقط Bearer یا کوکی می‌فرستد. هدر `X-User-ID` را gateway می‌سازد.
- تماس gRPC مسدودسازی، `SavePushToken` و حساب خارجی فقط metadata `authorization: Bearer` می‌فرستد. `x-user-id` را gateway می‌سازد. `D-108`، `D-109` و `D-110`
- `UserDeviceService` سیگنال‌کی از این اجراکننده صدا زده نمی‌شود. `D-107`
- افزودن سناریوی سرویس بعد یعنی یک فایل نازک زیر `scripts/<capability>/`، رفتارش زیر `k6/lib/<service-slug>/`، و یک بلوک در `.env.example`. اگر رفتارش تکرار رفتار موجود همان سرویس است، تابع کار جدید لازم نیست.
