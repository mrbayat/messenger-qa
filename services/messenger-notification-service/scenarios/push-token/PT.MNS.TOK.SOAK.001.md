# جایگزینی طولانی توکن پوش

## 1. Scenario ID

`PT.MNS.TOK.SOAK.001`

## 2. Scenario Name

جایگزینی طولانی توکن پوش یک کاربر

## 3. Business Objective

آیا جایگزینی پیوستهٔ توکن، در پنجره‌ای بلندتر از بار هدف، همان `OK` را نگه می‌دارد؟ ردیف کاربر ضرب نمی‌شود. سؤال این سناریو رشد جدول نیست. سؤال ماندن اتصال Primary و Redis زیر نوشتن تکراری است.

## 4. Description

ده کاربر هر کدام روی ردیف خودشان حلقه می‌زنند. هر تکرار توکن تازهٔ ۶۴نویسه‌ای با بستر `ANDROID` می‌فرستد. بین دو ثبت پنج ثانیه فاصله است. اولین فراخوان ردیف را می‌سازد و بقیه همان ردیف را جایگزین می‌کنند.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت `authorization: Bearer <accessToken>` می‌فرستد. `x-user-id` را gateway می‌سازد. `D-104` و `D-109`
- PostgreSQL Primary و Redis پاسخ می‌دهند.
- کاربر مجازی از ورود موبایل ساخته شده است.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: برای هر کاربر مجازی یک نشست موبایل ساخته می‌شود.
2. اجرای بار: همان کاربر `SavePushToken` را با توکن تازه تکرار می‌کند.
3. مشاهده: وضعیت gRPC برابر `OK` است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت از gateway | `notification.v1.UserDeviceService/SavePushToken` | gRPC | توکن مجاز و بستر `ANDROID` | `OK` و پاسخ خالی | SOURCE: user_device.proto \| version: unversioned \| SavePushToken |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر | ۱۰ | یک ردیف که جایگزین می‌شود، نه ردیف تازه در هر تکرار | ورود موبایل | بله | پیش از پنجره |
| `pushToken` | یکی در هر RPC | ۶۴ نویسه از `[A-Za-z0-9]` | مصنوعی | بله | داخل تست |
| `platform` | یکی در هر RPC | `ANDROID` | ثابت | خیر | داخل تست |

SOURCE: Messenger Notification Service — Business & System Architecture | version: unversioned | §7 و §18

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed — هر کاربر پاسخ را می‌گیرد، Think time را صبر می‌کند، و همان کار را تکرار می‌کند. منبع: D-106 |
| Virtual users / concurrency | ۱۰ |
| Arrival rate | not applicable — مدل closed است و pacing جدا از Think time لازم نیست |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۱۰ کاربر |
| Steady state | ۱۵ دقیقه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۵ ثانیه، ثابت، بین دو ثبت یک کاربر. خارج از Latency. منبع: D-106 |
| Data mix | not applicable — فقط بستر `ANDROID` |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |

## 10. Expected Behavior

### رفتار مستند محصول

جایگزینی همان upsert روی کلید اصلی است و `created_at` هم با مقدار تازه نوشته می‌شود. سند job پاکسازی ردیف دستگاه ندارد. کلید Redis در هر ذخیره پاک می‌شود و TTL سند ۸۶۰۰۰ ثانیه است، ولی این RPC مقدار کش را برنمی‌گرداند.

SOURCE: Messenger Notification Service — Business & System Architecture | version: unversioned | §18 و §19

### شرط قبولی این تست

ثبت ناموفق است اگر وضعیت غیر از `OK` باشد، timeout شود، یا اتصال قطع شود. شمار ردیف و کهنه‌ماندن کش شرط قبولی نیستند.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد ثبت‌های موفق در ثانیه | steady state |
| Latency | زمان همان RPC، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | ثبت‌های ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | نشست client backend روی PostgreSQL Primary و connected_clients روی Redis این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 1 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: primary client backends <= 16 و redis connected_clients <= 80 | پنجره: steady state | منبع: D-106
- صحت زیر بار: not applicable — پاسخ خالی است

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| messenger-notification-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و ساخت `x-user-id` | داخل اندازه‌گیری |
| PostgreSQL Primary | جایگزینی تکراری یک ردیف | داخل اندازه‌گیری |
| Redis | `DEL` همزمان با نوشتن | داخل اندازه‌گیری — شکستش پاسخ `OK` را ناموفق نمی‌کند، ولی انتظارش داخل Latency است |
| PostgreSQL Replica | در ذخیره خوانده نمی‌شود | حذف شده |
| job پاکسازی | در سند این سرویس نیست | حذف شده |
| user-auth-service | فقط ساخت نشست در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف `user_devices` | طبق سند می‌ماند. اجرای بعدی کاربر تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- رشد ردیف آستانه ندارد، چون کلید اصلی کاربر است و تکرار ردیف تازه نمی‌سازد.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۰ | D-106 و D-109 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
