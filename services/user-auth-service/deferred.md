# کارهای موکول‌شده — user-auth-service

سناریوهای این سرویس نوشته شده‌اند و فهرست‌شان در [`scenario-index.md`](scenario-index.md) است. این فایل کارهایی است که عمداً برای بعد مانده‌اند. بودن‌شان اینجا رفتن به سرویس بعدی را نگه نمی‌دارد.

تاریخ ثبت: ۲۰۲۶-۱۱-۰۸.

## عدد بار و آستانه

هر ده سناریو فقط به‌خاطر `DECISION_REQUIRED` وضعیت `blocked` دارد. عدد کاربر، نرخ، مدت، Think time، شرط توقف، و آستانهٔ Throughput و Latency و Error rate و Saturation در سند محصول نیست.

وقتی عدد رسید، در همان فایل سناریو جایگزین `DECISION_REQUIRED` شود. اگر سؤال باز دیگری به آن فایل وصل نبود، وضعیت در شاخص `ready` شود و ستون «مسدود به» خالی بماند. نوع تست و شناسه عوض نمی‌شود.

| سناریو | فیلدهایی که هنوز عدد ندارند |
| --- | --- |
| `PT.UAS.OTP.LOAD.001` | مدل بار، کاربر مجازی، نرخ ورود، Ramp-up، Steady state، Think time بین send و verify، شرط توقف، هر پنج آستانه |
| `PT.UAS.OTP.LOAD.002` | همان فیلدها برای ارسال تکراری. Steady state باید کوتاه‌تر از TTL باقی‌ماندهٔ OTP بماند |
| `PT.UAS.QR.LOAD.001` | همان فیلدها برای ورود وب کامل. Think time باید کل دنباله را داخل TTL توکن QR نگه دارد |
| `PT.UAS.QR.LOAD.002` | همان فیلدها برای نظرسنجی. Steady state باید کوتاه‌تر از TTL توکن بماند |
| `PT.UAS.REF.LOAD.001` | همان فیلدها، به‌علاوه سهم Mobile در برابر Web |
| `PT.UAS.REF.LOAD.002` | همان فیلدها برای تکرار داخل grace. Steady state باید داخل پنجرهٔ grace بماند |
| `PT.UAS.REF.SOAK.001` | همان فیلدها برای پنجرهٔ طولانی. Ramp-down سؤال این سناریو نیست |
| `PT.UAS.REF.STRESS.001` | عرض همزمانی هر موج، تعداد موج، شکل همزمان شدن، شرط توقف، هر پنج آستانه |
| `PT.UAS.EMAIL.LOAD.001` | همان فیلدهای بار هدف برای تغییر ایمیل |
| `PT.UAS.CHK.LOAD.001` | همان فیلدهای بار هدف برای بررسی وجود کاربر |

Ramp-down در این سناریوها `not applicable` است و عدد نمی‌خواهد. مقدار کد OTP همچنان خارج از مخزن می‌ماند و داخل فایل سناریو نوشته نمی‌شود.

## سناریوهایی که نوشته نشده‌اند

### ورود مجدد کاربر موجود

شناسه‌های مرتبط: `Q.UAS.002`، `RSK.UAS.010`.

`POST /otp/verify` برای شماره‌ای که از قبل کاربر دارد، قبل از صدور توکن، `DeleteUser` را روی signal-keys صدا می‌زند و نشست‌های محلی را پاک می‌کند. `PT.UAS.OTP.LOAD.001` فقط شمارهٔ بدون کاربر را می‌پوشاند.

بازگشت: سناریوی جدا زیر `scenarios/mobile-login/`، نه بازنویسی ورود اول. داده باید کاربر موجود باشد. نشانهٔ موفقیت همچنان HTTP است. signal-keys در مسیر هست و کندی‌اش باید در Dependencies همان فایل مرز بگیرد.

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.3

### خروج یک دستگاه و خروج وب

شناسهٔ مرتبط: `RSK.UAS.011`.

`POST /api/auth/v1/devices/logout` و `POST /api/auth/v1/web/logout` نوشته نشدند، چون هر دو پیش از پاکسازی محلی signal-keys را مستقیم درگیر می‌کنند. خروج دستگاه نقش `user.mobile` و هدر Bearer می‌خواهد. خروج وب `X-User-ID` و `X-Device-ID` را از gateway می‌گیرد و کوکی‌های `accessToken` و `refreshToken` را پاک می‌کند.

بازگشت: بعد از اینکه سناریوی خود signal-keys موجود است، یا وقتی تماس این دو مسیر در محدوده قرار گرفت. دو سؤال جدا هستند و یک سناریو نمی‌شوند.

SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.5 و §4.12

### شاخهٔ ۴۰۰ تأیید QR

شناسهٔ مرتبط: `Q.UAS.003`.

`PT.UAS.QR.LOAD.001` فقط approve با وضعیت ۲۰۰ را می‌سنجد. ۴۰۰ ناشی از `CountUserDevices` با `NOT_FOUND`، یا رسیدن شمار دستگاه ثانویه به سقف، موکول است. سقف در develop برابر ۲ است.

SOURCE: config.develop.yaml | version: unversioned | auth.qr_max_secondary_devices؛ SOURCE: User Auth Service — REST API Reference | version: unversioned | §4.10

بازگشت: همراه سنجش signal-keys، نه با عوض کردن نشانهٔ موفقیت سناریوی ۲۰۰.

### پاکسازی refresh با پیام job

شناسهٔ مرتبط: `RSK.UAS.012`.

مصرف‌کنندهٔ `user-auth.refresh-token.cleanup` و گزارش `job.execution.reported` سناریو ندارند. کرون داخل سرویس نیست. `PT.UAS.REF.SOAK.001` انباشت را از روی HTTP می‌بیند و job را اجرا نمی‌کند.

SOURCE: Kafka topics — user-auth-service | version: unversioned | §5 و §6

بازگشت: سناریوی جدا برای خود مصرف‌کننده، اگر تصمیم شود اثر job هم سنجیده شود. این مسیر با پاسخ HTTP ورود پوشانده نمی‌شود.

## سندهایی که نرسیده‌اند

شناسهٔ مرتبط: `Q.UAS.004`.

`REFRESH_TOKEN.md` به `FLOWS.md` و `REFRESH_TOKEN_RUNBOOK.md` ارجاع می‌دهد و آن دو فایل در `source/` نیستند. سناریوی فعلی به آن‌ها تکیه نمی‌کند. فقط اگر متن‌شان رفتار بار، ترتیب کلاینت، یا چرخش کلید را عوض کند سناریوی تازه یا اصلاح سناریوی موجود لازم می‌شود.

## اسکریپت

هیچ فایلی زیر `scripts/` نیست. ابزار اجرا هنوز `D-101` است و مشخصات را مسدود نمی‌کند. بعد از پذیرفته شدن ابزار، و بعد از جایگزین شدن عددهای بخش اول، اسکریپت هر سناریو با همان شناسه زیر `scripts/<capability-slug>/` ساخته می‌شود.
