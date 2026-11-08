# پایداری گرم کردن کش دستگاه

## 1. Scenario ID

`PT.SKS.DEV.LOAD.002`

## 2. Scenario Name

پایداری بازنویسی کش دستگاه زیر بار هدف

## 3. Business Objective

آیا بازنویسی هش دستگاه یک کاربر، زیر بار هدف، از روی فهرست Replica انجام می‌شود؟ این مسیر خواندن Replica و نوشتن Redis را با هم دارد. اگر ناموفق شود، کش دستگاه با دیتابیس یکی نمی‌ماند.

## 4. Description

واحد کار یک `CacheUserDevices` برای کاربری است که حداقل یک دستگاه دارد. پاسخ موفق `OK` و `cached` برابر true است. کاربر بدون دستگاه، که `cached` را false می‌کند، کلاس این سناریو نیست. تعداد دستگاه هر کاربر اندازهٔ بازنویسی را عوض می‌کند و هنوز عدد ندارد.

## 5. Preconditions

- محیط اجرا `D-102` است.
- فراخوان مستقیم به پورت gRPC سند می‌رود و `x-api-key` خارج از مخزن را می‌فرستد.
- PostgreSQL Replica و Redis پاسخ می‌دهند.
- هر کاربر هدف حداقل یک دستگاه ثبت‌شده دارد و در پنجره دستگاهش حذف نمی‌شود.
- پیش از پنجره Replica آن دستگاه‌ها را نشان می‌دهد.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: دستگاه‌های کاربر ثبت می‌شوند و یک شمارش شاهد تعداد را می‌بیند.
2. اجرای بار: فراخوان `CacheUserDevices` را با `user_id` می‌زند.
3. مشاهده: کد `OK` است و `cached` برابر true است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | سرویس همسایه | `CacheUserDevices` | gRPC | کاربر دارای دستگاه | `OK` و `cached` برابر true | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §15 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر و دستگاه‌ها | یکی برای هر کاربر مجازی | تعداد دستگاه `DECISION_REQUIRED` و حداقل یک | ثبت HTTP در آماده‌سازی | بله | پیش از پنجره |
| `x-api-key` | یک مقدار برای کل اجرا | یک کلید | خارج از مخزن | خیر | خارج از مخزن |

چند فراخوان می‌توانند یک کاربر را همزمان بازنویسی کنند یا هر کدام کاربر خودش را. این پخش `DECISION_REQUIRED` است.

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | DECISION_REQUIRED: مدل closed یا open برای بازنویسی کش |
| Virtual users / concurrency | DECISION_REQUIRED: تعداد فراخوان مجازی |
| Arrival rate | DECISION_REQUIRED: نرخ ورود اگر مدل open باشد؛ وگرنه not applicable |
| Ramp-up | DECISION_REQUIRED: مدت و شکل رسیدن به بار هدف |
| Steady state | DECISION_REQUIRED: مدت پنجرهٔ اندازه‌گیری |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | DECISION_REQUIRED: فاصلهٔ دو بازنویسی، اگر مدل حلقه داشته باشد |
| Data mix | DECISION_REQUIRED: تعداد دستگاه هر کاربر، و اشتراک کاربر بین فراخوان‌ها |
| Stop condition | DECISION_REQUIRED: آستانهٔ خطایی که اجرا را زود متوقف می‌کند |

## 10. Expected Behavior

### رفتار مستند محصول

RPC دستگاه‌ها را از Replica می‌خواند و هش Redis را با `DEL` و `HSET` و `EXPIRE` بازنویسی می‌کند. اگر دستگاهی باشد `OK` و `cached=true` است. اگر نباشد `OK` و `cached=false` است و خطا نیست. کلید غلط `Unauthenticated` است. خطای مخزن یا Redis `Internal` است. Kafka ندارد.

SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §15 و §17.5

### شرط قبولی این تست

بازنویسی ناموفق است اگر کد غیر از `OK` باشد، `cached` برابر true نباشد، timeout شود، یا اتصال قطع شود.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد بازنویسی‌های موفق در ثانیه | steady state |
| Latency | زمان همان RPC، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | بازنویسی‌های ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | DECISION_REQUIRED: منبع سیگنال اشباع | steady state |

## 12. Success Criteria

- Throughput: DECISION_REQUIRED: آستانهٔ گذردهی بازنویسی کش و واحد آن
- Latency p95: DECISION_REQUIRED: آستانهٔ p95 و واحد آن
- Latency p99: DECISION_REQUIRED: آستانهٔ p99 و واحد آن
- Error rate: DECISION_REQUIRED: آستانهٔ نرخ خطا
- Saturation: DECISION_REQUIRED: سیگنال اشباع و آستانهٔ آن
- صحت زیر بار: not applicable — `cached` غیر از true خودش پاسخ را ناموفق می‌کند

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| signal-keys-service | تحت آزمون | داخل اندازه‌گیری |
| PostgreSQL Replica | فهرست دستگاه | داخل اندازه‌گیری |
| Redis | بازنویسی هش | داخل اندازه‌گیری |
| gateway | این RPC را عبور نمی‌دهد | حذف شده |
| Kafka | در این RPC نیست | حذف شده |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| هش Redis | TTL سند برابر ۹۶۰ ساعت است. اجرای بعدی کاربر تازه می‌سازد یا همان کاربر را دوباره بازنویسی می‌کند | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §20.3 | redis.user_devices_ttl

## 15. Implementation Notes

- کلاس `cached=false` هدف این بار نیست.
- اسکریپت هنوز ساخته نشده است.

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۰۸ | — | ثبت اولیه. وضعیت `blocked` تا ورود عدد بار |
