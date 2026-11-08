# پایداری شمارش دستگاه

## 1. Scenario ID

`PT.SKS.DEV.LOAD.001`

## 2. Scenario Name

پایداری شمارش دستگاه کاربر زیر بار هدف

## 3. Business Objective

آیا سرویس همسایه زیر بار هدف تعداد دستگاه‌های یک کاربر را از Replica می‌گیرد؟ تأیید ورود وب در user-auth همین RPC را صدا می‌زند. کندی یا خطای آن، شمار دستگاه را برای تصمیم همان سرویس عقب می‌اندازد. ظرفیت user-auth سؤال این سناریو نیست.

## 4. Description

بازیگر یک فراخوان داخلی است، نه کلاینت gateway. واحد کار یک `CountUserDevices` برای کاربری است که تعداد دستگاهش پیش از پنجره ثابت و معلوم است. پاسخ موفق کد `OK` و `count` برابر همان تعداد است. کاربر ناشناس و مقدار صفر کلاس این سناریو نیست.

## 5. Preconditions

- محیط اجرا `D-102` است.
- فراخوان مستقیم به `UserDeviceService` روی پورت `grpc.port` می‌رود. در YAML تحویلی این پورت ۸۰۹۰ است. مسیر gateway کاربر این RPC را نمی‌برد.
- فرادادهٔ `x-api-key` برابر کلیدی است که خارج از مخزن به تیم QA داده شده. مقدار کلید در این فایل نوشته نمی‌شود.
- PostgreSQL Replica پاسخ می‌دهد.
- هر کاربر هدف حداقل یک دستگاه ثبت‌شده دارد و تعدادش در پنجره عوض نمی‌شود.
- پیش از پنجره یک فراخوان شاهد همان تعداد را دیده است.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: دستگاه‌های کاربر ثبت می‌شوند. شاهد تا دیدن همان تعداد تکرار می‌شود.
2. اجرای بار: فراخوان `CountUserDevices` را با `user_id` همان کاربر می‌زند.
3. مشاهده: کد `OK` است و `count` برابر تعداد آماده‌شده است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | سرویس همسایه | `CountUserDevices` | gRPC | کاربر با تعداد دستگاه ثابت | `OK` و `count` برابر تعداد آماده‌شده | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §15 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر و دستگاه‌ها | یکی برای هر کاربر مجازی | تعداد دستگاه `DECISION_REQUIRED` و حداقل یک | ثبت HTTP در آماده‌سازی | بله | پیش از پنجره |
| `x-api-key` | یک مقدار برای کل اجرا | یک کلید | خارج از مخزن | خیر | خارج از مخزن |

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | DECISION_REQUIRED: مدل closed یا open برای شمارش |
| Virtual users / concurrency | DECISION_REQUIRED: تعداد فراخوان مجازی |
| Arrival rate | DECISION_REQUIRED: نرخ ورود اگر مدل open باشد؛ وگرنه not applicable |
| Ramp-up | DECISION_REQUIRED: مدت و شکل رسیدن به بار هدف |
| Steady state | DECISION_REQUIRED: مدت پنجرهٔ اندازه‌گیری |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | DECISION_REQUIRED: فاصلهٔ دو شمارش یک کاربر، اگر مدل حلقه داشته باشد |
| Data mix | DECISION_REQUIRED: تعداد دستگاه هر کاربر |
| Stop condition | DECISION_REQUIRED: آستانهٔ خطایی که اجرا را زود متوقف می‌کند |

## 10. Expected Behavior

### رفتار مستند محصول

`CountUserDevices` از Replica می‌شمارد و `OK` با `count` برمی‌گرداند. کاربر ناشناس صفر است، نه `NotFound`. کلید گم یا غلط `Unauthenticated` است. خطای مخزن `Internal` است. این RPC رویداد Kafka ندارد.

SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §15

### شرط قبولی این تست

شمارش ناموفق است اگر کد غیر از `OK` باشد، `count` با تعداد آماده‌شده یکی نباشد، timeout شود، یا اتصال قطع شود. `Unauthenticated` ناموفق است.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد شمارش‌های موفق در ثانیه | steady state |
| Latency | زمان همان RPC، بدون Think time و بدون انتظار شاهد. p50، p95، p99، و max | steady state |
| Error rate | شمارش‌های ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | DECISION_REQUIRED: منبع سیگنال اشباع | steady state |

## 12. Success Criteria

- Throughput: DECISION_REQUIRED: آستانهٔ گذردهی شمارش دستگاه و واحد آن
- Latency p95: DECISION_REQUIRED: آستانهٔ p95 و واحد آن
- Latency p99: DECISION_REQUIRED: آستانهٔ p99 و واحد آن
- Error rate: DECISION_REQUIRED: آستانهٔ نرخ خطا
- Saturation: DECISION_REQUIRED: سیگنال اشباع و آستانهٔ آن
- صحت زیر بار: not applicable — نابرابری `count` خودش پاسخ را ناموفق می‌کند

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| signal-keys-service | تحت آزمون | داخل اندازه‌گیری |
| PostgreSQL Replica | شمارش `user_device` | داخل اندازه‌گیری |
| gateway | این RPC را عبور نمی‌دهد | حذف شده |
| user-auth-service | مصرف‌کنندهٔ محصولی این RPC است | حذف شده — این سناریو خود RPC را می‌زند، نه approve را |
| Kafka | در این RPC نیست | حذف شده |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| دستگاه‌ها | این RPC نوشتن ندارد | موردی برای باطل کردن نتیجه نیست |

## 15. Implementation Notes

- مقدار `GRPC_API_KEY` وارد مخزن نمی‌شود.
- صفر بودن شمارش کاربر ناشناس رفتار سند است و هدف این بار نیست.
- اسکریپت هنوز ساخته نشده است.

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۰۸ | — | ثبت اولیه. وضعیت `blocked` تا ورود عدد بار |
