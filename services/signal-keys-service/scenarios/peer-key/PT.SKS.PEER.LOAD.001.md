# پایداری خواندن کلید همتا

## 1. Scenario ID

`PT.SKS.PEER.LOAD.001`

## 2. Scenario Name

پایداری خواندن کلید همتا زیر بار هدف

## 3. Business Objective

آیا خواندن کلید هویت و کلید امضاشدهٔ یک دستگاه دیگر، زیر بار هدف، بدون مصرف کلید یک‌بارمصرف جواب می‌دهد؟ این مسیر نوشتن کلید یک‌بارمصرف نیست. کندی‌اش برپا کردن نشست را عقب می‌اندازد، ولی مخزن کلید را کم نمی‌کند.

## 4. Description

هر درخواست `GET /keys/:userId/:deviceId` یک دستگاه ثبت‌شده را می‌خواند که کاربر مسیر با کاربر صدازننده یکی نیست. تکرار همان هدف مجاز است. واحد کار یک خواندن است.

## 5. Preconditions

- محیط اجرا `D-102` است و تماس از gateway با چهار هدر هویتی است.
- PostgreSQL Primary پاسخ می‌دهد.
- هدف هویت و کلید امضاشدهٔ فعال دارد.
- `userId` مسیر با `X-User-ID` صدازننده، بعد از trim، یکی نیست.
- این اجرا کلید یک‌بارمصرف هدف را از مسیر باندل مصرف نمی‌کند.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: هدف‌ها ثبت می‌شوند. برای هر فراخوان یک نشست گرفته می‌شود که کاربرش با هدف یکی نباشد.
2. اجرای بار: فراخوان کلید همتا را می‌خواند.
3. مشاهده: پاسخ ۲۰۰ است و `data` فیلدهای `registrationId` و `identityPublicKey` و `signedPreKey` را دارد. بدنه کلید یک‌بارمصرف ندارد.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت از gateway | `GET /api/signal/v1/keys/:userId/:deviceId` | HTTP | همتای ثبت‌شده، نه خود صدازننده | HTTP ۲۰۰ و بودن سه فیلد کلید در `data` | SOURCE: Signal Keys Service — REST API Reference \| 2.0.0 \| §10 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| دستگاه هدف | `DECISION_REQUIRED` | ثبت‌شده و دارای کلید امضاشدهٔ فعال | آماده‌سازی | خیر | پیش از پنجره |
| فراخوان | یکی برای هر کاربر مجازی | کاربر متفاوت از هدف | نشست gateway | بله | پیش از پنجره |

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | DECISION_REQUIRED: مدل closed یا open برای خواندن همتا |
| Virtual users / concurrency | DECISION_REQUIRED: تعداد کاربر مجازی |
| Arrival rate | DECISION_REQUIRED: نرخ ورود اگر مدل open باشد؛ وگرنه not applicable |
| Ramp-up | DECISION_REQUIRED: مدت و شکل رسیدن به بار هدف |
| Steady state | DECISION_REQUIRED: مدت پنجرهٔ اندازه‌گیری |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | DECISION_REQUIRED: فاصلهٔ دو خواندن یک فراخوان، اگر مدل حلقه داشته باشد |
| Data mix | DECISION_REQUIRED: تعداد هدف متمایز در برابر تکرار یک هدف |
| Stop condition | DECISION_REQUIRED: آستانهٔ خطایی که اجرا را زود متوقف می‌کند |

## 10. Expected Behavior

### رفتار مستند محصول

خواندن همتا ۲۰۰ با پوشش `data` برمی‌گرداند و کلید یک‌بارمصرف را در پاسخ نمی‌گذارد و مصرف نمی‌کند. اگر مسیر همان کاربر صدازننده باشد ۴۰۳ است. نبود هویت یا نبود کلید فعال ۴۰۴ است. این خواندن داخل تراکنش روی Primary است.

SOURCE: Signal Keys Service — REST API Reference | 2.0.0 | §10 و §21.1؛ SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §13.6

### شرط قبولی این تست

خواندن ناموفق است اگر وضعیت غیر از ۲۰۰ باشد، یکی از سه فیلد `registrationId` و `identityPublicKey` و `signedPreKey` نباشد، timeout شود، یا اتصال قطع شود.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد خواندن‌های موفق در ثانیه | steady state |
| Latency | زمان همان GET، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | خواندن‌های ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | DECISION_REQUIRED: منبع سیگنال اشباع | steady state |

## 12. Success Criteria

- Throughput: DECISION_REQUIRED: آستانهٔ گذردهی خواندن همتا و واحد آن
- Latency p95: DECISION_REQUIRED: آستانهٔ p95 و واحد آن
- Latency p99: DECISION_REQUIRED: آستانهٔ p99 و واحد آن
- Error rate: DECISION_REQUIRED: آستانهٔ نرخ خطا
- Saturation: DECISION_REQUIRED: سیگنال اشباع و آستانهٔ آن
- صحت زیر بار: not applicable — اثر قابل‌سنجش همین نشانهٔ HTTP است

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| signal-keys-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس | داخل اندازه‌گیری |
| PostgreSQL Primary | خواندن هویت و کلید فعال داخل تراکنش | داخل اندازه‌گیری |
| Redis | در این مسیر نیست | حذف شده |
| Kafka | در این مسیر نیست | حذف شده |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| دستگاه هدف | این عملیات چیزی را مصرف نمی‌کند. اجرای بعدی می‌تواند همان هدف را بخواند یا هدف تازه بسازد | موردی برای باطل کردن نتیجه نیست |

## 15. Implementation Notes

- خواندن خودِ کاربر کلاس این سناریو نیست و ۴۰۳ می‌دهد.
- اسکریپت هنوز ساخته نشده است.

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۰۸ | — | ثبت اولیه. وضعیت `blocked` تا ورود عدد بار |
