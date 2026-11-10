# پایداری ثبت توکن پوش

## 1. Scenario ID

`PT.MNS.TOK.LOAD.001`

## 2. Scenario Name

پایداری ثبت توکن پوش زیر بار هدف

## 3. Business Objective

آیا کاربر واردشده زیر بار هدف توکن پوش خودش را ثبت یا جایگزین می‌کند؟ بدون این مسیر، اعلان چت و تماس به دستگاه او نمی‌رسد. سؤال این سناریو تحویل خودِ اعلان نیست.

## 4. Description

بازیگر کلاینت واردشده است و از gateway به `notification.v1.UserDeviceService/SavePushToken` می‌رسد. واحد کار یک RPC برای همان کاربر است. هر کاربر یک ردیف دارد. اولین فراخوان ردیف را می‌سازد و فراخوان بعدی همان ردیف را جایگزین می‌کند. هر دو از دید کلاینت `OK` با پاسخ خالی‌اند. بستر `ANDROID` است. توکن هر تکرار تازه است و ۶۴ نویسه از الفبای مجاز است.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت `authorization: Bearer <accessToken>` می‌فرستد. `x-user-id` را gateway می‌سازد. `D-104` و `D-109`
- PostgreSQL Primary و Redis پاسخ می‌دهند.
- کاربر مجازی از ورود موبایل ساخته شده و شناسه‌اش نویسهٔ ASCII چاپی و حداکثر ۱۰۰ نویسه است.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کاربر مجازی یک نشست موبایل ساخته می‌شود.
2. اجرای بار: همان کاربر `SavePushToken` را با توکن تازه و بستر `ANDROID` تکرار می‌کند.
3. مشاهده: وضعیت gRPC برابر `OK` است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت از gateway | `notification.v1.UserDeviceService/SavePushToken` | gRPC | توکن مجاز و بستر `ANDROID` | `OK` و پاسخ خالی | SOURCE: user_device.proto \| version: unversioned \| SavePushToken؛ SOURCE: Messenger Notification Service — Business & System Architecture \| version: unversioned \| §15 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر | ۲۰ | یک ردیف `user_devices` برای هر کاربر | ورود موبایل | بله | پیش از پنجره |
| `pushToken` | یکی در هر RPC | ۶۴ نویسه از `[A-Za-z0-9]`، داخل بازهٔ ۳۲ تا ۴۰۹۶ و مجموعهٔ مجاز | مصنوعی | بله | داخل تست |
| `platform` | یکی در هر RPC | `ANDROID` | ثابت | خیر | داخل تست |

هر کاربر در طول steady حلقه می‌زند. تعداد تکرار ثابت نیست و برابر تعداد ثبت‌های کامل‌شدهٔ همان کاربر در پنجره است. منبع: D-106

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed — هر کاربر پاسخ را می‌گیرد، Think time را صبر می‌کند، و همان کار را تکرار می‌کند. منبع: D-106 |
| Virtual users / concurrency | ۲۰ |
| Arrival rate | not applicable — مدل closed است و pacing جدا از Think time لازم نیست |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۲۰ کاربر |
| Steady state | ۵ دقیقه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۱ ثانیه، ثابت، بین دو ثبت یک کاربر. هر توکن تازه است. خارج از Latency. منبع: D-106 |
| Data mix | not applicable — فقط بستر `ANDROID` و توکن ۶۴نویسه‌ای |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |

## 10. Expected Behavior

### رفتار مستند محصول

برای هر کاربر یک ردیف است. `SavePushToken` روی Primary با `ON CONFLICT (user_id) DO UPDATE` می‌نویسد و همزمان کلید `notification:devices:<userId>` را از Redis پاک می‌کند. شکست دیتابیس RPC را ناموفق می‌کند. شکست `DEL` فقط هشدار است و اگر نوشتن دیتابیس موفق باشد پاسخ موفق می‌ماند. بستر نامشخص یا توکن نامعتبر `INVALID_ARGUMENT` است. هویت نامعتبر `UNAUTHENTICATED` است.

SOURCE: Messenger Notification Service — Business & System Architecture | version: unversioned | §7 و §15 و §18 و §19 و §32

### شرط قبولی این تست

ثبت ناموفق است اگر وضعیت غیر از `OK` باشد، timeout شود، یا اتصال قطع شود. دیده نشدن مقدار ذخیره‌شده شرط جدا نیست، چون پاسخ خالی است.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد ثبت‌های موفق در ثانیه | steady state |
| Latency | زمان همان RPC، شامل انتظار برای upsert و `DEL`، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | ثبت‌های ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | نشست client backend روی PostgreSQL Primary و connected_clients روی Redis این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: primary client backends <= 16 و redis connected_clients <= 80 | پنجره: steady state | منبع: D-106
- صحت زیر بار: not applicable — پاسخ خالی است و نابرابری فیلد قابل مشاهده نیست

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| messenger-notification-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و ساخت `x-user-id` | داخل اندازه‌گیری |
| PostgreSQL Primary | upsert ردیف کاربر | داخل اندازه‌گیری |
| Redis | `DEL` همزمان با نوشتن | داخل اندازه‌گیری — شکستش پاسخ `OK` را ناموفق نمی‌کند، ولی انتظارش داخل Latency است |
| PostgreSQL Replica | در ذخیره خوانده نمی‌شود | حذف شده |
| Kafka | در ذخیره نیست | حذف شده |
| Firebase و SMS | در ذخیره نیستند | حذف شده |
| user-auth-service | فقط ساخت نشست در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف `user_devices` | REST یا RPC جدا برای پاک کردن در این سناریو صدا زده نمی‌شود. اجرای بعدی کاربر تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- `Web` و `IOS` همان upsert را دارند و کلاس بار جدا نیستند.
- کلاینت مقدار enum را با نام `ANDROID` می‌فرستد. `D-109`
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۰ | D-106 و D-109 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
