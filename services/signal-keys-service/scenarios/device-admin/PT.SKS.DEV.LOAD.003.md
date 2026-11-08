# پایداری خروج یک دستگاه وب

## 1. Scenario ID

`PT.SKS.DEV.LOAD.003`

## 2. Scenario Name

پایداری خروج یک دستگاه وب زیر بار هدف

## 3. Business Objective

آیا حذف یک دستگاه وب از gRPC، زیر بار هدف، همان دستگاه را برمی‌دارد؟ دستگاه بومی از این RPC حذف نمی‌شود. اگر مسیر کند یا ناموفق شود، نشست وب در رجیستری کلید می‌ماند.

## 4. Description

واحد کار یک `LogoutWebDevice` برای یک دستگاه با بستر `Web` است. هر دستگاه یک‌بار خارج می‌شود. پاسخ موفق `OK` با بدنهٔ خالی است. دستگاه موبایل و دستگاه ناشناخته کلاس این سناریو نیستند.

## 5. Preconditions

- محیط اجرا `D-102` است.
- فراخوان مستقیم به پورت gRPC سند می‌رود و `x-api-key` خارج از مخزن را می‌فرستد.
- PostgreSQL Primary و Redis پاسخ می‌دهند. Kafka می‌تواند حاضر باشد؛ تحویل رویداد شرط این سناریو نیست.
- هر هدف از مسیر HTTP با بستر `Web` و نقش `user.web` ثبت شده و هنوز حذف نشده است.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: دستگاه وب ثبت می‌شود.
2. اجرای بار: فراخوان `LogoutWebDevice` را با `user_id` و `device_id` همان دستگاه می‌زند. هر دستگاه یک‌بار.
3. مشاهده: کد `OK` است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | سرویس همسایه | `LogoutWebDevice` | gRPC | دستگاه ثبت‌شده با بستر `Web` | `OK` | SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §15 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| دستگاه وب | یکی برای هر خروج | بستر `Web` | ثبت HTTP در آماده‌سازی | بله | پیش از پنجره |
| `x-api-key` | یک مقدار برای کل اجرا | یک کلید | خارج از مخزن | خیر | خارج از مخزن |

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | DECISION_REQUIRED: مدل closed یا open برای خروج |
| Virtual users / concurrency | DECISION_REQUIRED: تعداد فراخوان مجازی |
| Arrival rate | DECISION_REQUIRED: نرخ ورود اگر مدل open باشد؛ وگرنه not applicable |
| Ramp-up | DECISION_REQUIRED: مدت و شکل رسیدن به بار هدف |
| Steady state | DECISION_REQUIRED: مدت پنجرهٔ اندازه‌گیری |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | not applicable — هر دستگاه یک خروج دارد |
| Data mix | not applicable — فقط بستر `Web` |
| Stop condition | DECISION_REQUIRED: آستانهٔ خطایی که اجرا را زود متوقف می‌کند |

## 10. Expected Behavior

### رفتار مستند محصول

RPC در یک تراکنش دستگاه را می‌خواند، بستر `Web` را لازم دارد، و ردیف دستگاه و هویت را حذف می‌کند. کلیدها با cascade می‌روند. سپس فیلد همان دستگاه از هش Redis حذف می‌شود. پاسخ موفق `OK` و خالی است. بستر غیر وب `InvalidArgument` است. دستگاه ناشناس `NotFound` است. اگر Redis بعد از commit خراب شود کد `Internal` است، هرچند ردیف دیتابیس رفته باشد. رویداد `user.devices.changed` اگر نرسد پاسخ `OK` را عوض نمی‌کند.

SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §15 و §17.3

### شرط قبولی این تست

خروج ناموفق است اگر کد غیر از `OK` باشد، timeout شود، یا اتصال قطع شود. `Internal` بعد از حذف دیتابیس هم ناموفق است، چون نشانهٔ موفقیت خود RPC است نه فقط ردیف.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد خروج‌های موفق در ثانیه | steady state |
| Latency | زمان همان RPC. p50، p95، p99، و max | steady state |
| Error rate | خروج‌های ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | DECISION_REQUIRED: منبع سیگنال اشباع | steady state |

## 12. Success Criteria

- Throughput: DECISION_REQUIRED: آستانهٔ گذردهی خروج وب و واحد آن
- Latency p95: DECISION_REQUIRED: آستانهٔ p95 و واحد آن
- Latency p99: DECISION_REQUIRED: آستانهٔ p99 و واحد آن
- Error rate: DECISION_REQUIRED: آستانهٔ نرخ خطا
- Saturation: DECISION_REQUIRED: سیگنال اشباع و آستانهٔ آن
- صحت زیر بار: not applicable — اثر قابل‌سنجش همین کد `OK` است

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| signal-keys-service | تحت آزمون | داخل اندازه‌گیری |
| PostgreSQL Primary | حذف دستگاه وب و هویت | داخل اندازه‌گیری |
| Redis | حذف فیلد دستگاه بعد از commit | داخل اندازه‌گیری — شکستش کد را `Internal` می‌کند |
| Kafka | انتشار `user.devices.changed` | حاضر و خارج از نتیجه‌گیری |
| gateway | این RPC را عبور نمی‌دهد | حذف شده |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| دستگاه حذف‌شده | خود عملیات حذف است. تکرار همان دستگاه `NotFound` است و در این سناریو اجرا نمی‌شود | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- دستگاه `IOS` و `Android` وارد این بار نمی‌شوند.
- اسکریپت هنوز ساخته نشده است.

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۰۸ | — | ثبت اولیه. وضعیت `blocked` تا ورود عدد بار |
