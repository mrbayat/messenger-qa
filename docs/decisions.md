# تصمیم‌ها

عدد بار، آستانهٔ موفقیت، ابزار اجرا، و محیط از این فهرست تبعیت می‌کنند. تصمیم `accepted` را می‌توان در سناریو با شناسه‌اش به‌جای `SOURCE` استناد کرد. تصمیم `open` هنوز مجوز عدد یا انتخاب ابزار نیست.

## پذیرفته‌شده در استاندارد مخزن

| ID | تصمیم | وضعیت | تاریخ |
| --- | --- | --- | --- |
| D-001 | سناریوی هر میکروسرویس زیر `services/<service-slug>/` است. Capability پوشه می‌سازد، نه Endpoint و نه نوع تست | accepted | 2026-11-08 |
| D-002 | شناسه به شکل `PT.<SCOPE>.<CAPABILITY>.<TYPE>.<NNN>` است و پس از حضور روی شاخهٔ اصلی دوباره استفاده نمی‌شود | accepted | 2026-11-08 |
| D-003 | عدد کاربر، نرخ، مدت بار، و آستانهٔ موفقیت بدون `SOURCE` یا تصمیم accepted نوشته نمی‌شود | accepted | 2026-11-08 |
| D-004 | مشخصات زیر `scenarios/` می‌ماند و اسکریپت زیر `scripts/`. مشخصات به API یک ابزار وابسته نیست | accepted | 2026-11-08 |
| D-005 | جریانی که موفقیت Business آن فقط با عبور از بیش از یک سرویس دیده می‌شود زیر `e2e/` است | accepted | 2026-11-08 |
| D-006 | متن مشخصات فارسی است. شناسه، slug، نام فایل، و کلید فیلدهای پروفایل بار انگلیسی و پایدارند | accepted | 2026-11-08 |
| D-007 | فرض تأییدنشده داخل سناریو به‌شکل رفتار محصول نوشته نمی‌شود؛ در `open-questions.md` می‌ماند | accepted | 2026-11-08 |
| D-106 | پیش‌فرض بار فاز ۱ برای سناریوهای نوشته‌شده. سقف ۵۰۰ درخواست در ثانیه. این عدد SLO محصول و ظرفیت سرویس نیست. جزئیات زیر همین شناسه است | accepted | 2026-11-08 |
| D-101 | ابزار اجرای بار k6 است. اسکریپت زیر `scripts/<capability-slug>/` با پسوند `.js` و با شناسهٔ همان سناریو ساخته می‌شود. جزئیات زیر همین شناسه است | accepted | 2026-11-08 |
| D-102 | محیط اجرا `qa` است. این محیط فقط برای تیم QA است و کاربر واقعی ندارد. جزئیات زیر همین شناسه است | accepted | 2026-11-08 |
| D-104 | توکن کاربر مجازی از ورود واقعی می‌آید. کد OTP در env سرویس روی `qa` است و در این مخزن نوشته نمی‌شود. جزئیات زیر همین شناسه است | accepted | 2026-11-08 |
| D-107 | `UserDeviceService` سیگنال‌کی فقط بین سرویس‌هاست. اجراکنندهٔ QA آن را مستقیم نمی‌زند و چهار سناریوی `PT.SKS.DEV.*` بازنشسته‌اند. جزئیات زیر همین شناسه است | accepted | 2026-11-09 |
| D-108 | `BlockedUserService` و `UserReportService` از gateway دیده می‌شوند و اجراکننده آن‌ها را با gRPC می‌زند. جزئیات زیر همین شناسه است | accepted | 2026-11-10 |
| D-109 | `notification.v1.UserDeviceService/SavePushToken` از gateway دیده می‌شود. کلاینت Bearer می‌فرستد و `x-user-id` را gateway می‌سازد. جزئیات زیر همین شناسه است | accepted | 2026-11-10 |
| D-110 | `UserAccountExternalService` از gateway دیده می‌شود. کلاینت Bearer می‌فرستد و `x-user-id` را gateway می‌سازد. سرویس داخلی حساب زده نمی‌شود. جزئیات زیر همین شناسه است | accepted | 2026-11-15 |
| D-111 | `messenger.appconfig.v1.ClientConfigService/GetActiveClientConfig` از gateway با gRPC دیده می‌شود. کلاینت metadataهای `authorization: Bearer <accessToken>` و `x-client-platform` را می‌فرستد و `x-user-id` را gateway می‌سازد. جزئیات زیر همین شناسه است | accepted | 2026-12-01 |
| D-112 | فضای تست سوکت `socket/` با پیشوند شناسهٔ `SOCKET` است. تست سوکت ورود نمی‌زند و کاربر را از استخر محلی برمی‌دارد. استخر با جریان کامل ورود ساخته و با `token/refresh` زنده نگه داشته می‌شود. جزئیات زیر همین شناسه است | accepted | 2026-12-15 |
| D-113 | سناریوهای سوکت با `k6/ws` و قاب‌های دست‌ساز Socket.IO v4 نوشته می‌شوند. هر سناریو یک هدف دارد. محدودکنندهٔ نرخ سوکت در qa بسته است و عدد بار از سقف نرخ سرویس گرفته نمی‌شود. جزئیات زیر همین شناسه است | accepted | 2026-12-21 |

## D-106 — پیش‌فرض بار فاز ۱

سند محصول برای این سرویس‌ها کاربر، نرخ، مدت، و SLO نداده است. این تصمیم همان خانه‌ها را برای فاز ۱ پر می‌کند تا تیم QA شکل اجرا را ببیند و اسکریپت را از روی مشخصات بنویسد. آستانهٔ این تصمیم دروازهٔ سلامت همین فاز است، نه تعهد ظرفیت محصول. جایگزین کردنش با SLO محصول هنوز `D-103` است.

سقف سخت: در هیچ ثانیه‌ای از اجرا، جمع درخواست‌های HTTP و gRPC که اجراکننده می‌فرستد به ۵۰۰ نمی‌رسد. اگر برسد اجرا قطع می‌شود و نتیجه ناموفق است. پروفایل‌های زیر طوری چیده شده‌اند که اجرای سالم نزدیک این سقف نرود. بار هدف همین فاز از حدود ۱ تا ۲۰ عملیات Business در ثانیه است.

شرط توقف مشترک، جدا از آستانهٔ قبولی: اگر نرخ خطا با تعریف ناموفق خودِ سناریو در یک بازهٔ پیوستهٔ ۶۰ ثانیه از steady state به ۱۰٪ برسد، اجرا قطع می‌شود. در سناریوی موجی، نرخ خطای ۱۰٪ در یک موج، موج بعدی را شروع نمی‌کند. آستانهٔ قبولی خطا ۱٪ است. توقف ۱۰٪ یعنی محیط خراب است و ادامهٔ پنجره به درد گزارش نمی‌خورد.

کف گذردهی زنده بودن اجراست: اگر سرویس تقریباً جواب ندهد این کف رد می‌شود. سلامت مسیر با Latency و Error rate و Saturation سنجیده می‌شود. واحد گذردهی همان عملیات Business است که بخش Performance Metrics همان سناریو تعریف کرده است.

### پروفایل‌ها

| پروفایل | کجا | شکل |
| --- | --- | --- |
| `P-LOOP` | کاری که همان کاربر، بعد از پاسخ، تکرارش می‌کند | closed. ۲۰ کاربر. Think time برابر ۱ ثانیه. Ramp-up خطی ۶۰ ثانیه از ۰ تا ۲۰. Steady state برابر ۵ دقیقه. Arrival rate برابر not applicable. گذردهی `>= 5` در ثانیه. p95 `< 1000 ms`. p99 `< 2000 ms`. خطا `< 1%` |
| `P-ONCE` | کاری که هر فاعل فقط یک‌بار انجامش می‌دهد و تکرارش مسیر دیگری است | open. نرخ steady برابر ۱ کار در ثانیه. سقف ۲۰ کار ناتمام. Ramp-up خطی ۶۰ ثانیه از ۰ تا ۱ در ثانیه. Steady state برابر ۳ دقیقه. جمعیت شروع‌ها ۲۱۰ است: ۳۰ تا در ramp و ۱۸۰ تا در steady. گذردهی `>= 0.8` در ثانیه. p95 `< 1000 ms`. p99 `< 2000 ms`. خطا `< 1%` |
| `P-WAVE` | رقابت همزمان روی یک منبع | ۱۰ درخواست همزمان در هر موج، با شروع هم‌زمان و بدون Think time داخل موج. ۲۰ موج. موج بعدی ۲ ثانیه پس از تمام شدن موج قبل. Arrival rate برابر not applicable. p95 `< 2000 ms`. p99 `< 4000 ms`. خطا `< 1%`. گذردهی در خود سناریو، چون بعضی سناریوها موج را می‌شمارند و بعضی درخواست را |

استثناها، که در فایل همان سناریو نوشته شده‌اند:

| سناریو | تفاوت نسبت به پروفایل |
| --- | --- |
| `PT.UAS.OTP.LOAD.001` | `P-ONCE`. Think time برابر ۲ ثانیه بین send و verify. Latency روی مجموع دو گام است: p95 `< 1500 ms` و p99 `< 3000 ms` |
| `PT.UAS.OTP.LOAD.002` | closed با ۱۰ کاربر روی یک شماره. Ramp-up برابر ۱۰ ثانیه. Steady state برابر ۶۰ ثانیه. Think time برابر ۱ ثانیه. در شروع ramp حداقل ۹۰ ثانیه از TTL همان OTP مانده است. گذردهی `>= 4` در ثانیه |
| `PT.UAS.OTP.LOAD.003` | `P-ONCE` مثل ورود اول. Think time برابر ۲ ثانیه بین send و verify. هر کاربر از قبل یک دستگاه ثبت‌شده در signal-keys دارد. Latency روی مجموع دو گام، با احتساب `DeleteUser` همگام: p95 `< 2000 ms` و p99 `< 4000 ms` |
| `PT.UAS.QR.LOAD.001` | `P-ONCE`. Think time برابر ۱ ثانیه بین چهار گام. Latency روی کل دنباله، بدون Think time: p95 `< 2000 ms` و p99 `< 4000 ms`. برای هر شروع یک کاربر موبایل جدا آماده می‌شود |
| `PT.UAS.QR.LOAD.002` | `P-LOOP` با Ramp-up برابر ۱۵ ثانیه و Steady state برابر ۹۰ ثانیه. در شروع ramp حداقل ۱۵۰ ثانیه از TTL توکن مانده است |
| `PT.UAS.QR.LOAD.003` | `P-ONCE`. Think time برابر ۱ ثانیه بین request و approve. هر کاربر ۳ دستگاه ثبت‌شده دارد تا شمار ثانویه به سقف ۲ برسد. Latency از آغاز request تا پاسخ approve: p95 `< 2000 ms` و p99 `< 4000 ms`. خواندن status خارج از Latency است |
| `PT.UAS.DLO.LOAD.001` | `P-ONCE`. هر خروج یک دستگاه وب ثبت‌شده است و از موبایل همان کاربر زده می‌شود. Latency همان درخواست، با احتساب `LogoutWebDevice` همگام: p95 `< 2000 ms` و p99 `< 4000 ms` |
| `PT.UAS.WLO.LOAD.001` | `P-ONCE`. هر خروج نشست وب خودش است. Latency همان درخواست، با احتساب `LogoutWebDevice` همگام: p95 `< 2000 ms` و p99 `< 4000 ms` |
| `PT.UAS.MLO.LOAD.001` | `P-ONCE`. هر خروج یک کاربر موبایل با دستگاه ثبت‌شده در signal-keys است. Latency همان درخواست، با احتساب `DeleteUser` همگام: p95 `< 2000 ms` و p99 `< 4000 ms` |
| `PT.UAS.2FA.LOAD.001` | `P-LOOP`. هر تکرار `recoveryEmail` معتبر و `pinCode` شش‌رقمی ارسال می‌کند |
| `PT.UAS.2FA.LOAD.002` | `P-ONCE`. هر کار روی کاربری که پیش از پنجره 2FA فعال شده، `two-step/disable` می‌زند |
| `PT.UAS.2FA.LOAD.003` | `P-ONCE`. هر کاربر دستگاه ثبت‌شده و 2FA فعال دارد. `otp/send` و `otp/verify` خارج از اندازه‌گیری برای دریافت `challengeToken` تازه اجرا می‌شوند و فقط `two-step/verify` (با احتساب `DeleteUser` همگام و بررسی PIN) اندازه‌گیری می‌شود: p95 `< 2000 ms` و p99 `< 4000 ms` |
| `PT.UAS.REF.LOAD.001` | `P-LOOP`. ۱۰ نشست Mobile و ۱۰ نشست Web |
| `PT.UAS.REF.LOAD.002` | `P-LOOP`. پنج دقیقه داخل grace سند، ۶۰۴۸۰۰ ثانیه، جا می‌شود |
| `PT.UAS.REF.SOAK.001` | closed با ۱۰ زنجیره. Think time برابر ۵ ثانیه. Ramp-up برابر ۶۰ ثانیه. Steady state برابر ۳۰ دقیقه. گذردهی `>= 1` در ثانیه |
| `PT.UAS.REF.STRESS.001` | `P-WAVE`. گذردهی `>= 1` ارائه در ثانیه |
| `PT.UAS.EMAIL.LOAD.001` | `P-LOOP`. هر تکرار نشانی تازه دارد. تعداد تکرار برابر تعداد تغییرهای کامل‌شده در پنجره است |
| `PT.SKS.REG.LOAD.001` | `P-ONCE`. نیمی موبایل و نیمی وب. هر ثبت ۱۰ کلید یک‌بارمصرف |
| `PT.SKS.REG.STRESS.001` | `P-WAVE`. هر بدنه ۱۰ کلید یک‌بارمصرف با شناسهٔ متمایز داخل موج. گذردهی `>= 0.2` موج در ثانیه |
| `PT.SKS.BDL.LOAD.001` | closed با ۱۰ فراخوان و ۱۰ دستگاه، هر فراخوان دستگاه خودش. Think time برابر ۲ ثانیه. Ramp-up برابر ۶۰ ثانیه. Steady state برابر ۵ دقیقه. هر دستگاه پیش از پنجره ۲۰۰ کلید استفاده‌نشده دارد. گذردهی `>= 2` در ثانیه |
| `PT.SKS.BDL.STRESS.001` | `P-WAVE` روی یک دستگاه در هر موج. موجودی اول هر موج ۲۰ کلید استفاده‌نشده. گذردهی `>= 1` پاسخ در ثانیه |
| `PT.SKS.BDL.SOAK.001` | closed با ۱۰ فراخوان و ۱۰ دستگاه. Think time برابر ۵ ثانیه. Steady state برابر ۱۵ دقیقه. هر دستگاه پیش از پنجره ۲۵۰ کلید استفاده‌نشده دارد. گذردهی `>= 1` در ثانیه |
| `PT.SKS.OPK.LOAD.001` | `P-LOOP`. هر دسته ۱۰ کلید، داخل ۱ تا ۱۰۰ |
| `PT.SKS.OPK.STRESS.001` | `P-WAVE`. بدنهٔ مشترک ۱۰ کلید. گذردهی `>= 0.2` موج در ثانیه |
| `PT.SKS.SPK.LOAD.001` | `P-ONCE`. هر دستگاه یک چرخش |
| `PT.SKS.SPK.STRESS.001` | `P-WAVE`. گذردهی `>= 0.2` موج در ثانیه |
| `PT.SKS.LBL.LOAD.001` | `P-LOOP`. هر تکرار برچسب تازه |
| `PT.SKS.DEV.LOAD.001` | `P-LOOP`. هر کاربر ۲ دستگاه |
| `PT.SKS.DEV.LOAD.002` | `P-LOOP`. هر کاربر ۲ دستگاه و هر فراخوان فقط کاربر خودش |
| `PT.SKS.DEV.LOAD.003` | `P-ONCE`. هر دستگاه وب یک خروج |
| `PT.SKS.DEV.LOAD.004` | `P-ONCE`. هر کاربر ۲ دستگاه و یک حذف |
| `PT.UBS.BLK.LOAD.001` | `P-LOOP`. هر تکرار `blockedId` تازه دارد |
| `PT.UBS.BLK.STRESS.001` | `P-WAVE`. همهٔ پاسخ‌های موج OK هستند. گذردهی `>= 1` پاسخ در ثانیه |
| `PT.UBS.BLK.SOAK.001` | closed با ۱۰ کاربر. Think time برابر ۵ ثانیه. Ramp-up برابر ۶۰ ثانیه. Steady state برابر ۱۵ دقیقه. هر تکرار شناسهٔ تازه دارد. گذردهی `>= 1` در ثانیه |
| `PT.UBS.LST.LOAD.001` | `P-LOOP`. هر فراخوان ۱۰ شناسهٔ آماده دارد. این اندازه سقف محصول نیست |
| `PT.UBS.UNB.LOAD.001` | `P-ONCE`. هر کار یک جفت از پیش مسدودشده را رفع می‌کند و `alreadyUnblocked` باید false باشد |
| `PT.UBS.UNB.STRESS.001` | `P-WAVE`. در هر موج دقیقاً یک `alreadyUnblocked` برابر false است و بقیه true. گذردهی `>= 1` پاسخ در ثانیه |
| `PT.UBS.RPT.LOAD.001` | `P-ONCE`. هر کار یک `reportedUserId` تازه دارد |
| `PT.UBS.RPT.STRESS.001` | `P-WAVE`. همهٔ پاسخ‌های موج OK هستند. گذردهی `>= 1` پاسخ در ثانیه |
| `PT.MNS.TOK.LOAD.001` | `P-LOOP`. هر تکرار توکن تازهٔ ۶۴نویسه با بستر `ANDROID` |
| `PT.MNS.TOK.STRESS.001` | `P-WAVE`. توکن‌های متمایز یک کاربر. همهٔ پاسخ‌ها `OK`. گذردهی `>= 1` پاسخ در ثانیه |
| `PT.MNS.TOK.SOAK.001` | closed با ۱۰ فراخوان. Think time برابر ۵ ثانیه. Ramp-up برابر ۶۰ ثانیه. Steady state برابر ۱۵ دقیقه. هر تکرار توکن تازه. گذردهی `>= 1` در ثانیه |
| `PT.UAC.PRF.STRESS.001` | `P-WAVE`. نام‌های متمایز یک کاربر. همهٔ پاسخ‌ها `OK`. گذردهی `>= 1` پاسخ در ثانیه |
| `PT.UAC.PRF.SOAK.001` | closed با ۱۰ فراخوان. Think time برابر ۵ ثانیه. Ramp-up برابر ۶۰ ثانیه. Steady state برابر ۱۵ دقیقه. هر تکرار نام تازه. گذردهی `>= 1` در ثانیه |
| `PT.UAC.PRV.STRESS.001` | `P-WAVE`. جایگزینی کامل حریم یک کاربر. همهٔ پاسخ‌ها `OK`. گذردهی `>= 1` پاسخ در ثانیه |
| `PT.UAC.PRV.SOAK.001` | closed با ۱۰ فراخوان. Think time برابر ۵ ثانیه. Ramp-up برابر ۶۰ ثانیه. Steady state برابر ۱۵ دقیقه. هر تکرار مجموعهٔ کامل. گذردهی `>= 1` در ثانیه |
| `PT.UAC.NTF.STRESS.001` | `P-WAVE`. پرچم‌های یک کاربر. همهٔ پاسخ‌ها `OK`. گذردهی `>= 1` پاسخ در ثانیه |

`PT.UAS.CHK.LOAD.001`، `PT.SKS.PEER.LOAD.001`، `PT.SKS.OPK.LOAD.002`، و `PT.UBS.BLK.LOAD.002` همان `P-LOOP` هستند و استثنای عددی ندارند. `PT.UBS.BLK.LOAD.002` جفت را پیش از پنجره می‌سازد و در پنجره همان جفت را تکرار می‌کند. `PT.UAC.PRF.LOAD.001` تا `PT.UAC.PRF.LOAD.006`، `PT.UAC.PRV.LOAD.001`، `PT.UAC.PRV.LOAD.002`، `PT.UAC.NTF.LOAD.001` و `PT.UAC.NTF.LOAD.002` هم همان `P-LOOP` هستند.

Ramp-down در همین سناریوها `not applicable` می‌ماند.

### اشباع

اجراکننده هر ۱۰ ثانیه در steady state یک نمونه می‌گیرد. عبور هر نمونه از آستانه، سناریو را ناموفق می‌کند. `SATURATION_ENABLED=false` نمونه‌گیر را کنار می‌گذارد؛ در آن اجرا آستانهٔ اشباع سنجیده نمی‌شود و نتیجه فقط آستانهٔ k6 است. پیش‌فرض `true` است.

PostgreSQL، روی همان دیتابیسی که سناریو در Dependencies داخل اندازه‌گیری گذاشته:

```sql
SELECT count(*) FROM pg_stat_activity
WHERE datname = current_database()
  AND backend_type = 'client backend';
```

Redis، اگر سیگنال سناریو Redis باشد: فیلد `connected_clients` در خروجی `INFO clients`. این نمونه فرض می‌کند Redis محیط `qa` در اختیار همین سرویس است. `D-102`

آستانه ۸۰٪ سقف pool در سند develop یا YAML تحویلی است و خودش SLO محصول نیست.

| سیگنال | سقف سند | آستانهٔ فاز ۱ |
| --- | --- | --- |
| user-auth Primary | ۲۰ | `<= 16` |
| user-auth Replica | ۳۰ | `<= 24` |
| user-auth Redis | ۲۰۰ | `<= 160` |
| signal-keys Primary | ۲۰ | `<= 16` |
| signal-keys Replica | ۴۰ | `<= 32` |
| signal-keys Redis | ۵۰ | `<= 40` |
| messenger-notification Primary | ۲۰ | `<= 16` |
| messenger-notification Replica | ۴۰ | `<= 32` |
| messenger-notification Redis | ۱۰۰ | `<= 80` |
| user-account Primary | ۲۰ | `<= 16` |
| user-account Replica | ۴۰ | `<= 32` |
| user-account Redis | ۱۰ | `<= 8` |
| messenger-app-version Replica | ۲۵ | `<= 20` |
| messenger-app-version Redis | ۵۰ | `<= 40` |
| messenger-app-config Replica | ۴۰ | `<= 32` |
| messenger-app-config Redis | ۵۰ | `<= 40` |

`user-blocked-service` در سند معماری سقف pool را عدد نداده و فقط گفته poolها قابل تنظیم‌اند. تا رسیدن آن عدد، سناریوهای این سرویس `SATURATION=none` دارند و نمونه‌گیر برایشان آستانه نمی‌سنجد. گذردهی و تأخیر و خطا همان پروفایل‌های این تصمیم است. این استثنا SLO نیست. `Q.UBS.001`

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §30

مسیر نوشتنی Primary را می‌سنجد. مسیر خواندنی Replica را. `PT.UAS.OTP.LOAD.002` و `PT.UAS.QR.LOAD.002` فقط Redis را، چون مسیر داغشان PostgreSQL نیست. `PT.UAS.OTP.LOAD.001` و `PT.UAS.QR.LOAD.001` هم Primary و هم Redis را. `PT.UAS.OTP.LOAD.003` هم Primary و Redis خود user-auth را می‌سنجد و هم Primary و Redis سیگنال‌کی را، چون `DeleteUser` پیش از پاسخ HTTP برمی‌گردد. `PT.UAS.QR.LOAD.003` Redis کاربر و Replica سیگنال‌کی را می‌سنجد، چون رد شدن approve نشست نمی‌نویسد و `CountUserDevices` از Replica خوانده می‌شود. `PT.UAS.DLO.LOAD.001` و `PT.UAS.WLO.LOAD.001` هم Primary کاربر را می‌سنجند و هم Primary و Redis سیگنال‌کی را، چون `LogoutWebDevice` پیش از پاسخ HTTP برمی‌گردد و شکست Redis بعد از commit پاسخ را ناموفق می‌کند. `PT.UAS.MLO.LOAD.001` هم `uas_primary`، `sks_primary` و `sks_redis` را می‌سنجد (`DeleteUser` همگام). `PT.UAS.2FA.LOAD.001` و `PT.UAS.2FA.LOAD.002` فقط `uas_primary` را می‌سنجند. `PT.UAS.2FA.LOAD.003` هر چهار سیگنال `uas_primary`، `uas_redis`، `sks_primary` و `sks_redis` را می‌سنجد. ثبت، برچسب، و بقیهٔ مسیرهای HTTP سیگنال‌کی هم Primary و هم Redis را می‌سنجند، چون شکست Redis بعد از commit پاسخ را ناموفق می‌کند. سه سناریوی `PT.MNS.TOK.*` هم Primary و هم Redis اعلان را می‌سنجند، چون upsert و `DEL` با هم تمام می‌شوند و انتظار هر دو داخل Latency است. Replica اعلان روی مسیر ذخیره نیست. شکست `DEL` پاسخ `OK` را ناموفق نمی‌کند. `PT.UAS.REF.STRESS.001` علاوه بر Primary، در هر موج شمار نشست‌های `wait_event_type = 'Lock'` را می‌خواند و آستانه‌اش `<= 10` است، برابر عرض موج. خواندن پروفایل، نام نمایشی، حریم و اعلان حساب (`PT.UAC.PRF.LOAD.001` تا `PT.UAC.PRF.LOAD.004`، `PT.UAC.PRV.LOAD.001`، `PT.UAC.NTF.LOAD.001`) Replica و Redis را می‌سنجد. `PT.UAC.PRF.LOAD.003` همان Redis را برای `SISMEMBER` هم می‌خواند. نوشتن نام، بیو، حریم و اعلان Replica را پیش از upsert، Primary را برای نوشتن، و Redis را برای `DEL` یا `SET` ناهمگام می‌سنجد. آن کار ناهمگام داخل Latency پاسخ نیست و شکستش `OK` را ناموفق نمی‌کند.

رشد ردیف در دو سناریوی soak شمرده و کنار گزارش نوشته می‌شود. آستانهٔ قبولی ندارد، چون سند سقف نگهداری نداده است. `PT.MNS.TOK.SOAK.001` رشد ردیف را نمی‌شمارد، چون کلید اصلی `user_id` است و تکرار ردیف تازه نمی‌سازد. `PT.UAC.PRF.SOAK.001` و `PT.UAC.PRV.SOAK.001` هم ردیف تازه نمی‌سازند.

SOURCE سقف pool: config.develop.yaml | version: unversioned | postgres و redis؛ SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §20.3؛ SOURCE: Messenger Notification Service — Business & System Architecture | version: unversioned | §18 و §27 و §30؛ SOURCE: User Account Service — Architecture Document | version: unversioned | §26 و §29

## D-101 — ابزار اسکریپت

ابزار اجرای بار k6 است. فایل اسکریپت این شکل را دارد:

```text
services/<service-slug>/scripts/<capability-slug>/PT.<SCOPE>.<CAPABILITY>.<TYPE>.<NNN>.js
```

شناسهٔ فایل همان شناسهٔ سناریو است. متن سناریو به API خود k6 وابسته نمی‌شود. عددهای Load Profile و Success Criteria از فایل سناریو می‌آیند و در اجرا از env خوانده می‌شوند. مقدار پیش‌فرض همان عددها در `.env.example` است.

## D-102 — محیط qa

نام محیط `qa` است. این محیط فقط برای تیم QA است و کاربر واقعی روی آن نیست. دادهٔ تست مصنوعی است و از مسیر واقعی محصول ساخته می‌شود، مثل ورود OTP برای کاربر موبایل. این محیط تولید نیست.

سناریوها در Preconditions به `D-102` ارجاع می‌دهند. نام محیط همین‌جا است.

## D-104 — هویت کاربر مجازی

توکن از ورود واقعی می‌آید تا مسیر همان مسیر محصول باشد. نشست موبایل با `otp/send` و `otp/verify` ساخته می‌شود. نشست وب، جایی که سناریو آن را لازم دارد، با جریان QR ساخته می‌شود. موبایل بعد از آن `Authorization: Bearer <accessToken>` می‌فرستد و وب کوکی‌های `accessToken` و `refreshToken` را. `Q.UAS.001`

مقدار `otpCode` را تیم QA در env سرویس روی محیط `qa` می‌گذارد. این مقدار در مخزن نوشته نمی‌شود. اجرای k6 همان مقدار را از env اجراکننده می‌خواند.

## D-107 — gRPC دستگاه فقط داخلی است

`UserDeviceService` در signal-keys قرارداد داخلی سرویس‌هاست. gateway آن را به کلاینت نمی‌دهد و پورت gRPC آن سرویس از ماشین QA دیده نمی‌شود. proto دستگاه، کلید `x-api-key`، و آدرس پورت gRPC دستگاه در اسکریپت و در `.env` نمی‌آیند. این تصمیم `user-blocked-service` و `notification.v1.UserDeviceService` را شامل نمی‌شود. آن دو از gateway دیده می‌شوند. `D-108` و `D-109`. سقف ۵۰۰ درخواست D-106 روی جمع HTTP و gRPC اجراکننده حساب می‌شود.

چهار سناریویی که خودِ RPC را واحد کار گرفته بودند `retired` هستند. شناسه‌شان آزاد نیست. پروفایل بارشان در D-106 می‌ماند تا تاریخچهٔ مشخصات گم نشود، ولی اسکریپتی برایشان اجرا نمی‌شود.

| RPC | کسی که در محصول صدا می‌زند | جایی که همین اثر از gateway سنجیده می‌شود |
| --- | --- | --- |
| `CountUserDevices` | user-auth، داخل approve | `PT.UAS.QR.LOAD.003` و مسیر ۲۰۰ در `PT.UAS.QR.LOAD.001` |
| `LogoutWebDevice` | user-auth، داخل خروج دستگاه و خروج وب | `PT.UAS.DLO.LOAD.001` و `PT.UAS.WLO.LOAD.001` |
| `DeleteUser` | user-auth، داخل verify کاربر موجود | `PT.UAS.OTP.LOAD.003` |
| `CacheUserDevices` | سرویس‌های داخلی دیگر، نه user-auth و نه HTTP سیگنال‌کی | از gateway مسیری ندارد |

SOURCE: User Auth Service — Architecture Documentation | version: unversioned | §5.2؛ SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §15

## D-108 — gRPC مسدودسازی روی gateway

`BlockedUserService` و `UserReportService` از gateway برای کلاینت QA دیده می‌شوند. این برخلاف `UserDeviceService` سیگنال‌کی است. `D-107` به این دو سرویس گسترش نمی‌یابد.

اجراکننده نشست موبایل را با D-104 می‌سازد و RPC را با metadata `authorization: Bearer <accessToken>` می‌زند. metadata `x-user-id` را خودش نمی‌فرستد. gateway بعد از اعتبارسنجی توکن آن را می‌سازد، همان قراردادی که interceptor سرویس می‌خواند.

آدرس `host:port` در `GATEWAY_GRPC_ADDR` است. proto اجرا در `k6/proto/blocked/v1/blocked.proto` است و با سند `source/blocked.proto` یکی است. اگر درگاه TLS نداشته باشد `GATEWAY_GRPC_PLAINTEXT=true` است. پیش‌فرض `false` است.

نظرهای proto که مسیر REST را نام می‌برند با سند معماری یکی نیستند. سند معماری می‌گوید API کسب‌وکار فقط gRPC است. اجراکننده آن مسیرهای REST را نمی‌زند. `Q.UBS.002`

SOURCE: Architecture Document — user-blocked-service | version: unversioned | §13 و §15 و §21 و §36.C

## D-109 — ذخیرهٔ توکن پوش از gateway

`notification.v1.UserDeviceService/SavePushToken` از gateway به کلاینت داده می‌شود. این سرویس با `UserDeviceService` سیگنال‌کی یکی نیست و `D-107` آن را بازنشسته نمی‌کند.

کلاینت همان نشست موبایل `D-104` را می‌فرستد: metadata با نام `authorization` و مقدار `Bearer <accessToken>`. `x-user-id` را کلاینت نمی‌فرستد. gateway بعد از اعتبارسنجی آن را روی metadata می‌گذارد. آدرس و حالت TLS در `GATEWAY_GRPC_ADDR` و `GATEWAY_GRPC_PLAINTEXT` است و با `D-108` یکی است. proto در `k6/proto/notification/v1/user_device.proto` است و نام enum همان رشتهٔ دامنه است، مثل `ANDROID`.

`POST /api/notifications/v1/user-devices/push-token` همان use case است و در این فاز سنجیده نمی‌شود. واحد کار سه سناریوی `PT.MNS.TOK.*` خودِ RPC است و نشانهٔ موفقیت وضعیت `OK` است.

SOURCE: Messenger Notification Service — Business & System Architecture | version: unversioned | §15 و §21؛ SOURCE: user_device.proto | version: unversioned | UserDeviceService

## D-110 — حساب خارجی از gateway

`user_account.external.UserAccountExternalService` از gateway به کلاینت داده می‌شود. نه RPC همین سرویس سطح این فاز هستند: `GetUserProfile`، `GetUserProfileById`، `GetDisplayName`، `UpdateDisplayName`، `UpdateBio`، `GetPrivacySettings`، `UpdatePrivacySettings`، `GetNotificationSettings` و `UpdateNotificationSettings`.

کلاینت نشست موبایل `D-104` را می‌فرستد: metadata با نام `authorization` و مقدار `Bearer <accessToken>`. `x-user-id` و `x-api-key` را کلاینت نمی‌فرستد. gateway بعد از اعتبارسنجی `x-user-id` را می‌سازد. آدرس و حالت TLS در `GATEWAY_GRPC_ADDR` و `GATEWAY_GRPC_PLAINTEXT` است و با `D-108` یکی است. proto در `k6/proto/user_account/external/user_account_external.proto` است.

`UserAccountInternalService` از gateway به کلاینت داده نمی‌شود و اجراکننده آن را نمی‌زند. نظر proto که مسیر HTTP را نام می‌برد با سند معماری یکی نیست. سند می‌گوید قرارداد عمومی فقط gRPC است. اجراکننده آن مسیرها را نمی‌زند. `Q.UAC.001`

SOURCE: User Account Service — Architecture Document | version: unversioned | §13 و §14 و §20

## D-111 — دریافت کانفیگ فعال کلاینت از gateway

`messenger.appconfig.v1.ClientConfigService/GetActiveClientConfig` از gateway با gRPC به کلاینت داده می‌شود. سرویس سلامت gRPC (`grpc.health.v1.Health`) خارج از محدودهٔ این فاز است.

کلاینت نشست موبایل `D-104` را می‌فرستد: metadataهای `authorization: Bearer <accessToken>` و `x-client-platform` (مانند `android`، `ios`، `web` یا `desktop`). metadata `x-user-id` را کلاینت نمی‌فرستد؛ gateway بعد از اعتبارسنجی توکن آن را تزریق می‌کند. آدرس و حالت TLS در `GATEWAY_GRPC_ADDR` و `GATEWAY_GRPC_PLAINTEXT` است و با `D-108` یکی است. proto اجرا در `k6/proto/clientconfig/v1/client_config.proto` است.

SOURCE: client_config.proto | version: unversioned | ClientConfigService؛ SOURCE: messenger-app-config-service | interceptor/auth.go و clientconfig/handler.go

## D-112 — فضای تست سوکت و استخر کاربر

سرویس سوکت تست اصلی فاز بعد است. تست‌هایش در [`socket/`](../socket/README.md) در ریشهٔ مخزن هستند و پیشوند شناسه‌شان `SOCKET` است: `PT.SOCKET.<CAPABILITY>.<TYPE>.<NNN>`. `SOCKET` مثل `E2E` ردیف رجیستری سرویس نمی‌گیرد. وقتی سند سرویس سوکت برسد، slug و پیشوند خود سرویس در `docs/services.md` ثبت می‌شود و شناسه‌های `SOCKET` عوض نمی‌شوند. سناریوی این فضا می‌تواند از چند سرویس بگذرد، چون کاربر سوکت فقط پس از ورود کامل وجود دارد.

**استخر کاربر.** کاربر سوکت کاربر واقعی qa است و یک‌بار با این پنج گام ساخته می‌شود: `otp/send`، `otp/verify`، `POST /api/signal/v1/keys`، `SavePushToken`، `UpdateDisplayName`. کاربری در استخر می‌آید که هر پنج گام موفق باشد. `PT.SOCKET.POOL.LOAD.001`

- استخر فایل محلی ماشین QA است (`SOCKET_POOL_FILE`، پیش‌فرض `socket-pool/users.json`). توکن زندهٔ qa دارد و وارد git نمی‌شود.
- اسکریپت سوکت ورود نمی‌زند. کاربر را با `k6/lib/socket/pool.js` از استخر برمی‌دارد و مستقیم وصل می‌شود.
- ورود تازه فقط برای بزرگ کردن استخر است: `k6/pool.sh grow <هدف>` فقط کمبود را می‌سازد.
- access موبایل ۱۲ ساعت و refresh ۱۴۴۰ ساعت است. توکن فقط با `k6/pool.sh refresh` تازه می‌شود. اسکریپت سوکت refresh نمی‌زند، چون refresh توکن را می‌چرخاند و فایل استخر را کهنه می‌کند. `PT.SOCKET.POOL.LOAD.002`
- شمارهٔ استخر از `SOCKET_POOL_PHONE_BASE` است، جدا از `PHONE_BASE`. verify برای کاربر موجود دستگاه‌های signal-keys او را پاک می‌کند و همهٔ نشست‌هایش را باطل می‌کند. پس هیچ سناریوی دیگری روی بازهٔ استخر ورود نمی‌زند و پایه پس از ساخت استخر عوض نمی‌شود.

**عددهای استخر.** این عددها SLO نیستند. ساخت استخر آماده‌سازی تست سوکت است و باید کوتاه بماند، ولی از بازهٔ بار هدف D-106 (۱ تا ۲۰ عملیات Business در ثانیه) و از سقف ۵۰۰ درخواست در ثانیه بیرون نرود.

| مورد | `PT.SOCKET.POOL.LOAD.001` | `PT.SOCKET.POOL.LOAD.002` |
| --- | --- | --- |
| مدل | open، تعداد کار ثابت | open، تعداد کار ثابت |
| نرخ | ۵ کاربر در ثانیه، حدود ۲۵ درخواست در ثانیه | ۱۰ کار در ثانیه |
| سقف همزمانی | ۵۰ | ۲۰ |
| Ramp-up | ۳۰ ثانیه؛ برای کمتر از ۱۵۰ کار حذف می‌شود | ۱۰ ثانیه؛ برای کمتر از ۱۰۰ کار حذف می‌شود |
| Think time | ۲ ثانیه بین send و verify، مثل `PT.UAS.OTP.LOAD.001` | ندارد |
| کلید یک‌بارمصرف | ۱۰۰ برای هر دستگاه، زیر سقف ۱۵۰ سند | — |
| آستانهٔ گام | `otp` مثل `PT.UAS.OTP.LOAD.001`، `keys` مثل `PT.SKS.REG.LOAD.001`، `push` مثل `PT.MNS.TOK.LOAD.001`، `name` مثل `PT.UAC.PRF.LOAD.005` | مثل `PT.UAS.REF.LOAD.001` |
| خطا و توقف | D-106 | D-106 |
| گذردهی | همهٔ کارهای برنامه موفق؛ کمبود با کد خروج ۳ گزارش می‌شود | همان |
| refresh وقتی | — | کمتر از ۴ ساعت از access مانده |
| کاربر قابل استفادهٔ سوکت | — | access حداقل ۲ ساعت دیگر معتبر |

SOURCE: config.develop.yaml | version: unversioned | auth.jwt و auth.otp_expire_seconds؛ SOURCE: user-auth-service — REST API | version: unversioned | §4 و §6؛ SOURCE: Signal Keys Service — REST API Reference | 2.0.0 | §8

## D-113 — سناریوهای سوکت و عدد بار اتصال

سرویس سوکت `socket-gateway-service` است: Socket.IO v4 روی Engine.IO v4، فقط transport برابر `websocket`، مسیر `/socket.io/`. سرور همهٔ پاسخ‌ها را روی رویداد `message` با پاکت `{event, status, data}` می‌فرستد. k6 کلاینت Socket.IO ندارد. پس اسکریپت با `k6/ws` قاب‌ها را خودش می‌سازد و می‌خواند: [`k6/lib/socket/engineio.js`](../k6/lib/socket/engineio.js). کتابخانهٔ بیرونی Socket.IO برای k6 استفاده نمی‌شود تا اجرا به ساخت k6 سفارشی وابسته نشود.

- هر سناریوی سوکت یک هدف دارد و جدا نوشته می‌شود. capability اتصال `CONN` با slug `connection` است.
- سناریوی سوکت از استخر D-112 کاربر برمی‌دارد، ورود و refresh نمی‌زند و `auth:access-token:resume` نمی‌فرستد. بارگذار فقط کاربری را برمی‌دارد که access او تا طول اجرا به‌علاوهٔ ۶۰ ثانیه معتبر است.
- مدل بار اتصال closed است: هر VU یک اتصال پایدار. اتصال افتاده ثبت می‌شود و همان VU پس از مکث دوباره وصل می‌شود.
- آستانه‌های تأخیر و خطا همان D-106 (P-LOOP) هستند.

**محدودکنندهٔ نرخ در qa بسته است.** تیم QA در 2026-12-22 اعلام کرد `ratelimit` سرویس سوکت در محیط qa خاموش است. پس سقف لایهٔ کاربر و لایهٔ IP روی سناریوهای سوکت اثر ندارد و اینکه همهٔ VUهای یک ماشین k6 یک IP دارند عدد بار را محدود نمی‌کند. پیکربندی مخزن سوکت در commit `7a310f1` هنوز `ratelimit.enabled: true` دارد؛ وضعیت واقعی qa همان اعلام تیم QA است.

SOURCE: تیم QA | 2026-12-22 | ratelimit در qa بسته است؛ SOURCE: config.qa.yaml | commit 7a310f1 | ratelimit.enabled

- عدد بار سناریوهای سوکت از سقف نرخ سرویس گرفته نمی‌شود. محدودیت‌های باقی‌مانده سقف ۵۰۰ قاب در ثانیهٔ D-106، اندازهٔ استخر و توان ماشین k6 است.
- اگر محدودکننده در qa دوباره روشن شود، سرور برای رویداد ردشده `rate_limit_exceeded` می‌فرستد. اسکریپت آن را در `socket_server_events` می‌شمارد و رویداد را ناموفق ثبت می‌کند؛ پس روشن شدن آن در نتیجه دیده می‌شود. در آن حالت، با قاعده‌های فعلی، سقف IP برای `IDENTIFY` حدود ۳ در ثانیه و برای `HEARTBEAT` حدود ۶۰ در ثانیه است و این تصمیم باید بازبینی شود.

**عددهای `PT.SOCKET.CONN.LOAD.001`.** این عددها SLO نیستند. هدف تیم QA فعلاً ۱۰۰۰ کاربر استخر است.

| مورد | مقدار | دلیل |
| --- | --- | --- |
| اتصال هم‌زمان | ۱۰۰۰ | اندازهٔ استخر هدف تیم QA |
| نرخ اتصال | ۵ در ثانیه | درون بازهٔ ۱ تا ۲۰ عملیات Business در ثانیهٔ D-106. هر اتصال یک `IDENTIFY` است که چند فراخوانی داخلی دارد |
| Ramp-up | `VUS / 5` ثانیه، ۲۰۰ ثانیه برای ۱۰۰۰ | از نرخ اتصال |
| Steady | ۶۰۰ ثانیه | دست‌کم ۲۰ heartbeat برای هر اتصال و چند دورهٔ `conn_ttl` صدثانیه‌ای |
| اولین رویداد | `IDENTIFY` با `appState: foreground`؛ `GET_MY_FULL_DEVICES` فرستاده نمی‌شود | درخواست تیم QA |
| پیام‌های خودکار پس از `IDENTIFY` | `group:list:ack` برای هر `IDENTIFY` موفق، با همان آستانهٔ خطا و تأخیر D-106؛ `DEVICE_EVENT_BATCH` فقط گزارش می‌شود، چون سرور آن را فقط برای دستگاه دارای رویداد ذخیره‌شده می‌فرستد | درخواست تیم QA |
| فاصلهٔ heartbeat | عدد صحیح یکنواخت در `[20, 30]` ثانیه، یک‌بار برای هر اتصال، شروع پس از `IDENTIFY_ACK` | درخواست تیم QA؛ زیر `expected_client_heartbeat` سی ثانیه |
| مهلت پاسخ | ۱۰ ثانیه برای ACK و برای CONNECT | کمتر از کمینهٔ فاصلهٔ heartbeat، تا پاسخ‌ها قاطی نشوند |
| مکث اتصال دوباره | ۵ ثانیه | تا اتصال ناموفق حلقهٔ تند نسازد |
| اتصال برقرارشده | ≥ ۹۹٪ VUS | همان سهم خطای D-106 |

بار heartbeat در steady برای ۱۰۰۰ اتصال میانگین حدود ۴۰ و بیشینهٔ ۵۰ در ثانیه است.

## باز

`D-103` و `D-105` هنوز `open` هستند. `D-103` جایگزین کردن آستانهٔ فاز ۱ با SLO محصول است و نوشتن اسکریپت یا اجرای همین فاز را نگه نمی‌دارد. `D-105` پیش‌فرض سراسری برای وابستگی داخلی نمی‌گذارد. هر سناریو مرز وابستگی را خودش نوشته است.

| ID | موضوع | چه چیزی را مسدود می‌کند | وضعیت |
| --- | --- | --- | --- |
| D-103 | مرجع تأیید ظرفیت و SLO وقتی سند محصول عدد نداده است | جایگزین کردن آستانهٔ فاز ۱ با SLO محصول. پیش‌فرض اجرایی در D-106 پذیرفته شده و به‌تنهایی سناریو را `blocked` نمی‌کند | open |
| D-105 | سیاست پیش‌فرض وابستگی داخلی: واقعی بماند یا برای یک اجرا حذف شود | هیچ پیش‌فرضی اعمال نمی‌شود. تا پذیرش این تصمیم، هر سناریو در Dependencies مرز هر وابستگی را خودش صریح می‌نویسد | open |
