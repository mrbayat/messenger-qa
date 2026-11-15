# پایداری خواندن نام نمایشی

## 1. Scenario ID

`PT.UAC.PRF.LOAD.004`

## 2. Scenario Name

پایداری خواندن نام نمایشی کاربر دیگر زیر بار هدف

## 3. Business Objective

آیا خواندن فقط نام نمایشی یک کاربر دیگر زیر بار هدف همان نام ذخیره‌شده را برمی‌گرداند؟ این RPC از پروفایل کامل سبک‌تر است و بررسی مسدودیت ندارد. کندی آن فهرست نام‌ها را عقب می‌اندازد.

## 4. Description

هر خواننده یک هدف جدا دارد که پیش از پنجره نام نمایشی دارد. واحد کار یک `GetDisplayName` است. بیو و مسدودیت در نشانهٔ موفقیت این سناریو نیستند. پاسخ فقط `displayName` است.

## 5. Preconditions

- محیط اجرا `D-102` است.
- کلاینت `authorization: Bearer <accessToken>` می‌فرستد. `x-user-id` را gateway می‌سازد. کلاینت `x-user-id` و `x-api-key` نمی‌فرستد. `D-104` و `D-110`
- شناسهٔ کاربر claim ‏`userId` همان ورود است و user-auth آن را UUIDv7 با حروف کوچک می‌سازد.
- PostgreSQL Replica و Redis پاسخ می‌دهند.
- `targetUserId` برابر UUIDv7 هدف است و با خواننده یکی نیست.
- نام هدف پیش از پنجره ذخیره شده و `GetDisplayName` از نشست خواننده دو بار پیاپی همان نام را نشان داده است.

## 6. Test Flow

1. آماده‌سازی، خارج از پنجره: دو نشست ساخته می‌شود، نام هدف نوشته می‌شود، و خواننده تا دیدن همان نام صبر می‌کند.
2. اجرای بار: خواننده `GetDisplayName` را تکرار می‌کند.
3. مشاهده: وضعیت `OK` است و `displayName` برابر نام آماده است.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت از gateway | `user_account.external.UserAccountExternalService/GetDisplayName` | gRPC | `targetUserId` برابر UUIDv7 هدف | `OK` و `displayName` برابر مقدار آماده | SOURCE: user_account_external.proto \| version: unversioned \| GetDisplayName؛ SOURCE: User Account Service — Architecture Document \| version: unversioned \| §14 |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| خواننده | ۲۰ | یک نشست | ورود موبایل | بله | پیش از پنجره |
| هدف | ۲۰ | یک ردیف پروفایل | ورود موبایل | بله | پیش از پنجره |
| `displayName` | یکی برای هر هدف | ۲ تا ۶۴ نویسه، ثابت در پنجره | مصنوعی | بله | پیش از پنجره |

جمع ورود موبایل ۴۰ است. منبع جمعیت مجازی: D-106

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

`GetDisplayName` فقط نام نمایشی هدف را برمی‌گرداند. `targetUserId` باید UUIDv7 باشد و با فراخوان یکی نباشد. بررسی فهرست مسدود روی این RPC نیست. خواندن پروفایل، اگر ردیف باشد، از کش `account:profile:<userId>` یا Replica می‌آید.

SOURCE: User Account Service — Architecture Document \| version: unversioned | §7 و §14 و §18

### شرط قبولی این تست

خواندن ناموفق است اگر وضعیت غیر از `OK` باشد، timeout شود، اتصال قطع شود، یا `displayName` با نام آماده یکی نباشد.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | تعداد خواندن‌های موفق در ثانیه | steady state |
| Latency | زمان همان RPC، شامل کش پروفایل و در نبود کلید Replica، بدون Think time. p50، p95، p99، و max | steady state |
| Error rate | خواندن‌های ناموفق تقسیم بر تلاش‌ها | steady state |
| Saturation | نشست client backend روی PostgreSQL Replica و connected_clients روی Redis این سرویس، هر ۱۰ ثانیه، طبق D-106 | steady state |

## 12. Success Criteria

- Throughput: >= 5 در ثانیه | پنجره: steady state | منبع: D-106
- Latency p95: < 1000 ms | پنجره: steady state | منبع: D-106
- Latency p99: < 2000 ms | پنجره: steady state | منبع: D-106
- Error rate: < 1% | پنجره: steady state | منبع: D-106
- Saturation: replica client backends <= 32 و redis connected_clients <= 8 | پنجره: steady state | منبع: D-106

- صحت زیر بار: `displayName` برابر نام آماده‌سازی است

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| user-account-service | تحت آزمون | داخل اندازه‌گیری |
| gateway | ورود تماس و ساخت `x-user-id` | داخل اندازه‌گیری |
| Redis | کش پروفایل | داخل اندازه‌گیری |
| PostgreSQL Replica | خواندن در نبود کش | داخل اندازه‌گیری |
| فهرست مسدود | روی این RPC خوانده نمی‌شود | حذف شده |
| PostgreSQL Primary | در این خواندن نوشته نمی‌شود | حذف شده |
| Kafka | در این خواندن نیست | حذف شده |
| user-auth-service | فقط ساخت نشست در آماده‌سازی | حاضر و خارج از نتیجه‌گیری |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| ردیف پروفایل هدف | می‌ماند. اجرای بعدی کاربر تازه می‌سازد | گزارش شود؛ نتیجهٔ عملکرد را باطل نمی‌کند |

## 15. Implementation Notes

- این سناریو بیو را شرط نمی‌کند. پنهان شدن بیو مال `PT.UAC.PRF.LOAD.003` است.
- اسکریپت k6 همین شناسه است. عددهای اجرا از env می‌آیند. `D-101`

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| ۲۰۲۶-۱۱-۱۵ | D-106 و D-110 | ثبت اولیه با پیش‌فرض بار فاز ۱ و اسکریپت k6. وضعیت `implemented` |
