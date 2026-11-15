# پایداری خواندن حریم خصوصی

## 1. Scenario ID

`PT.UAC.PRV.LOAD.001`

## 2. Scenario Name

پایداری خواندن حریم خصوصی خود زیر بار هدف

## 3. Business Objective

آیا کاربر زیر بار هدف هفت فیلد حریم خصوصی خودش را، بعد از یک جایگزینی شناخته‌شده، همان‌طور می‌خواند؟ این خواندن هنگام باز شدن کلاینت پرتکرار است. پاسخ پیش‌فرض، وقتی ردیف واقعی چیز دیگری است، تنظیم کاربر را غلط نشان می‌دهد.

## 4. Description

واحد کار یک `GetPrivacySettings` برای همان کاربر است. پیش از پنجره یک جایگزینی کامل با مقدار ثابت و غیرِ پیش‌فرض نوشته می‌شود. در پنجره فقط خواندن تکرار می‌شود و هر هفت فیلد باید همان مقدار بمانند.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت `authorization: Bearer <accessToken>` می‌فرستد. `x-user-id` را gateway می‌سازد. کلاینت `x-user-id` و `x-api-key` نمی‌فرستد. `D-104` و `D-110`
- شناسهٔ کاربر claim ‏`userId` همان ورود است و user-auth آن را UUIDv7 با حروف کوچک می‌سازد.
- PostgreSQL Replica و Redis پاسخ می‌دهند.
- مقدار ثابت پیش از پنجره با `UpdatePrivacySettings` نوشته شده و `GetPrivacySettings` دو بار پیاپی همان هفت فیلد را نشان داده است.
- این مقدار با پیش‌فرض سند یکی نیست: پیش‌فرض همهٔ دید‌پذیری‌ها `everyone`، رسید خواندن true، و پین دو مرحله‌ای false است.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: نشست موبایل ساخته می‌شود، حریم با مقدار ثابت جایگزین می‌شود، و تا دیده شدن همان مقدار صبر می‌شود.
2. اجرای بار: همان کاربر `GetPrivacySettings` را تکرار می‌کند.
3. مشاهده: وضعیت `OK` است و هر هفت فیلد برابر مقدار ثابت است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت از gateway | `user_account.external.UserAccountExternalService/GetPrivacySettings` | gRPC | بدنه خالی | `OK` و هفت فیلد برابر مقدار آماده | SOURCE: user_account_external.proto \| version: unversioned \| GetPrivacySettings؛ SOURCE: User Account Service — Architecture Document \| version: unversioned \| §14 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر | ۲۰ | یک ردیف `privacy_settings` | ورود موبایل | بله | پیش از پنجره |
| هفت فیلد حریم | یک مجموعهٔ ثابت | `lastSeen=contacts`، عکس `everyone`، وضعیت `nobody`، رسید true، تماس `everyone`، گروه `contacts`، پین false | مصنوعی | خیر — همه همین مقدار را دارند | پیش از پنجره |

دیدپذیری فقط `everyone` و `contacts` و `nobody` است. منبع: D-106 برای شکل حلقه

SOURCE: User Account Service — Architecture Document \| version: unversioned | §7

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed — هر کاربر پاسخ را می‌گیرد، Think time را صبر می‌کند، و همان کار را تکرار می‌کند. منبع: D-106 |
| Virtual users / concurrency | ۲۰ |
| Arrival rate | not applicable — مدل closed است و pacing جدا از Think time لازم نیست |
| Ramp-up | ۶۰ ثانیه، خطی، از ۰ تا ۲۰ کاربر |
| Steady state | ۵ دقیقه |
| Ramp-down | not applicable — برگشت از بار سؤال این سناریو نیست |
| Think time | ۱ ثانیه، ثابت، بین دو کار یک کاربر. خارج از Latency. منبع: D-106 |
| Data mix | در بخش Test Data همین فایل |
| Stop condition | اگر در هر بازهٔ پیوستهٔ ۶۰ ثانیه از steady state نرخ خطا، با تعریف ناموفق همین سناریو، به ۱۰٪ برسد اجرا قطع می‌شود. رسیدن شمار درخواست HTTP و gRPC به ۵۰۰ در هر یک ثانیه هم اجرا را قطع می‌کند و نتیجه را ناموفق می‌کند. منبع: D-106 |


## 10. Expected Behavior

### رفتار مستند محصول

خواندن حریم خودِ فراخوان است. نبود ردیف پیش‌فرض را برمی‌گرداند و همان پیش‌فرض را کش می‌کند. ردیف موجود در `account:privacy:<userId>` کش می‌شود. خطای repository هم پاسخ پیش‌فرض با `OK` می‌دهد. دیدپذیری حرف‌بزرگ و کوچک را فرق می‌گذارد.

SOURCE: User Account Service — Architecture Document \| version: unversioned | §7 و §14 و §18

### شرط قبولی این تست

خواندن ناموفق است اگر وضعیت غیر از `OK` باشد، timeout شود، اتصال قطع شود، یا هر فیلد با مقدار آماده یکی نباشد. برگشتن پیش‌فرض سند در این سناریو ناموفق است.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد خواندن‌های موفق در ثانیه | steady state |
| Latency | زمان همان RPC، شامل کش و در نبود کلید Replica، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | خواندن‌های ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | نشست client backend روی PostgreSQL Replica و connected_clients روی Redis این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: replica client backends <= 32 و redis connected_clients <= 8 | پنجره: steady state | منبع: D-106

- صحت زیر بار: هر هفت فیلد برابر مقدار آماده‌سازی است

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-account-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و ساخت `x-user-id` | داخل اندازه‌گیری |
| Redis | خواندن `account:privacy:<userId>` | داخل اندازه‌گیری |
| PostgreSQL Replica | خواندن در نبود کش | داخل اندازه‌گیری |
| PostgreSQL Primary | در این خواندن نوشته نمی‌شود | حذف شده |
| Kafka | تغییر حریم رویداد ندارد | حذف شده |
| user-auth-service | فقط ساخت نشست در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف `privacy_settings` | می‌ماند. اجرای بعدی کاربر تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- نوشتن آماده‌سازی خارج از پنجره است.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۵ | D-106 و D-110 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
