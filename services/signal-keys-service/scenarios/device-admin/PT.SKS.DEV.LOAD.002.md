# پایداری گرم کردن کش دستگاه

وضعیت این سناریو `retired` است. `D-107`. `CacheUserDevices` را سرویس داخلی دیگری صدا می‌زند و از gateway مسیری ندارد. اجراکنندهٔ QA آن را مستقیم نمی‌زند.

## 1. Scenario ID

`PT.SKS.DEV.LOAD.002`

## 2. Scenario Name

پایداری بازنویسی کش دستگاه زیر بار هدف

## 3. Business Objective

آیا بازنویسی هش دستگاه یک کاربر، زیر بار هدف، از روی فهرست Replica انجام می‌شود؟ این مسیر خواندن Replica و نوشتن Redis را با هم دارد. اگر ناموفق شود، کش دستگاه با دیتابیس یکی نمی‌ماند.

## 4. Description

واحد کار یک `CacheUserDevices` برای کاربری است که حداقل یک دستگاه دارد. پاسخ موفق `OK` و `cached` برابر true است. کاربر بدون دستگاه، که `cached` را false می‌کند، کلاس این سناریو نیست. هر کاربر ۲ دستگاه دارد. منبع: D-106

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
| کاربر و دستگاه‌ها | یکی برای هر کاربر مجازی | ۲ دستگاه. منبع: D-106 | ثبت HTTP در آماده‌سازی | بله | پیش از پنجره |
| `x-api-key` | یک مقدار برای کل اجرا | یک کلید | خارج از مخزن | خیر | خارج از مخزن |

هر فراخوان فقط کاربر خودش را بازنویسی می‌کند. منبع: D-106

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed — هر کاربر پاسخ را می‌گیرد، Think time را صبر می‌کند، و همان کار را تکرار می‌کند. منبع: D-106 |
| Virtual users / concurrency | ۲۰ |
| Arrival rate | not applicable — مدل closed است و pacing جدا از Think time لازم نیست |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۲۰ کاربر |
| Steady state | ۵ دقیقه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۱ ثانیه، ثابت، بین دو کار پیاپی یک کاربر. خارج از Latency. منبع: D-106 |
| Data mix | هر کاربر ۲ دستگاه دارد. هر فراخوان فقط کاربر خودش را بازنویسی می‌کند. منبع: D-106 |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |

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
| Saturation | نشست client backend روی PostgreSQL Replica و connected_clients روی Redis این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: replica client backends <= 32 و redis connected_clients <= 40 | پنجره: steady state | منبع: D-106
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
- اسکریپت این شناسه برداشته شد. `D-107`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۰۸ | — | ثبت اولیه. وضعیت `blocked` تا ورود عدد بار |
| ۲۰۲۶-۱۱-۰۸ | D-106 | پیش‌فرض بار فاز ۱ نوشته شد و وضعیت ready شد |
| ۲۰۲۶-۱۱-۰۸ | D-101 | اسکریپت k6 همین شناسه اضافه شد و عدد اجرا از env می‌آید |
| ۲۰۲۶-۱۱-۰۹ | D-107 | سناریو بازنشسته شد. RPC فقط بین سرویس‌هاست و اسکریپت مستقیم برداشته شد |
