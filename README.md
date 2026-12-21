# سناریوهای Performance Testing پیام‌رسان

مرجع مشخصات تست عملکرد میکروسرویس‌های پیام‌رسان. تیم QA از روی همین مشخصات اسکریپت می‌نویسد، تست را اجرا می‌کند و نتیجه را تحلیل می‌کند. مشخصات باید بدون تحلیل مجدد Business و بدون حدس زدن رفتار سیستم قابل پیاده‌سازی باشد.

ساختار مخزن ثابت است. برای `user-auth-service`، `signal-keys-service`، `user-blocked-service`، `messenger-notification-service`، `user-account-service`، `messenger-app-version-service` و `messenger-app-config-service` سند منبع و سناریوی Performance نوشته شده است. پیش‌فرض بار فاز ۱ در [D-106](docs/decisions.md) نشسته و اسکریپت k6 این سناریوها `implemented` است. چهار سناریوی gRPC دستگاه signal-keys طبق [D-107](docs/decisions.md) بازنشسته‌اند، چون آن RPC فقط بین سرویس‌هاست. gRPC مسدودسازی و گزارش از gateway دیده می‌شود. [D-108](docs/decisions.md). `SavePushToken` اعلان هم از gateway دیده می‌شود. [D-109](docs/decisions.md). `UserAccountExternalService` هم از gateway دیده می‌شود. [D-110](docs/decisions.md). `ClientConfigService/GetActiveClientConfig` هم از gateway با gRPC دیده می‌شود. [D-111](docs/decisions.md). این عددها SLO محصول نیستند و از ۵۰۰ درخواست در ثانیه نمی‌گذرند. اجرا با [راهنمای k6](k6/README.md) و فایل `.env` است. محیط `qa` و ورود واقعی برای توکن در [D-102](docs/decisions.md) و [D-104](docs/decisions.md) هستند. [D-103](docs/decisions.md) و [D-105](docs/decisions.md) هنوز بازند. سقف pool برای `user-blocked-service` در سند نیامده و آستانهٔ اشباع آن در فاز ۱ عدد ندارد. سقف pool حساب در سند هست و آستانهٔ فاز ۱ هشتاد درصد همان سقف است.

## نقشه مخزن

| مسیر | نقش |
| --- | --- |
| [`docs/standards/`](docs/standards/repository-structure.md) | قواعد پوشه، شناسه، فیلدهای سناریو، پروفایل بار و معیار موفقیت |
| [`docs/templates/scenario.md`](docs/templates/scenario.md) | قالب واحد هر سناریو |
| [`docs/services.md`](docs/services.md) | رجیستری سرویس‌ها و پیشوند شناسه |
| [`docs/decisions.md`](docs/decisions.md) | تصمیم‌های پذیرفته‌شده استاندارد و تصمیم‌های باز |
| [`services/<service-slug>/`](services/README.md) | درک Business، ریسک، سناریو و اسکریپت یک میکروسرویس |
| [`e2e/`](e2e/README.md) | جریان‌های Business که بیش از یک سرویس را طی می‌کنند |
| [`socket/`](socket/README.md) | تست سرویس سوکت و استخر کاربر واقعی آمادهٔ اتصال. [D-112](docs/decisions.md) |

## تست سوکت

فاز بعد روی سرویس سوکت است. کاربر سوکت پیش از اتصال ورود کامل دارد: OTP، ثبت کلید Signal، توکن پوش و نام نمایشی. تیم QA این کاربرها را یک‌بار در یک استخر محلی می‌سازد و تست‌های سوکت بدون ورود دوباره از آن برمی‌دارند:

```bash
k6/pool.sh grow 1000
```

سناریوهای خود سوکت با همان `k6/run.sh` اجرا می‌شوند. اولی اتصال پایدار با heartbeat است:

```bash
k6/run.sh PT.SOCKET.CONN.LOAD.001
```

جزئیات، تازه‌سازی توکن و هشدار بازهٔ شماره در [`socket/README.md`](socket/README.md) است. روش سناریوهای سوکت در [D-113](docs/decisions.md) است.

## مرز تست تک‌سرویس و جریان چندسرویسی

سناریوی داخل `services/<service-slug>/` فقط همان سرویس را می‌سنجد. اگر نتیجهٔ Business فقط با عبور از چند سرویس دیده می‌شود، سناریو در `e2e/` نوشته می‌شود و شناسهٔ مستقل می‌گیرد. این دو یکدیگر را تکرار نمی‌کنند.

## افزودن میکروسرویس

1. مستندات همان سرویس تحویل شود: Business، API، معماری، مدل داده، رویداد، یکپارچگی، و هر SLO یا ظرفیت ثبت‌شده. فهرست Endpoint به‌تنهایی کافی نیست.
2. نام، slug و پیشوند شناسه در [`docs/services.md`](docs/services.md) ثبت شود. پیشوند بعد از ثبت ثابت می‌ماند.
3. `services/_template/` به `services/<service-slug>/` کپی شود.
4. درک Business، سؤال‌های باز و ریسک‌های Performance پر شود. سناریویی که به ابهام مسدودکننده وابسته است نوشته نمی‌شود.
5. برای هر Business Capability که سؤال عملکردی مستقل دارد، یک پوشه زیر `scenarios/` ساخته شود و سناریوها از روی قالب نوشته شوند.
6. هر سناریو یک ردیف در `scenario-index.md` بگیرد.
7. اسکریپت فقط زیر `scripts/` اضافه شود و با شناسهٔ سناریو نام‌گذاری شود.

جزئیات پوشه‌ها در [ساختار مخزن](docs/standards/repository-structure.md) است.

## چیزی که در این فاز عمداً ساخته نشده

- پوشه برای سرویس‌هایی که مستندشان هنوز نرسیده است.
- سناریوی نمونهٔ محصولی، و SLO محصول. پیش‌فرض اجرایی فاز ۱ در [D-106](docs/decisions.md) است.
- اجرای زنده روی qa تا وقتی `.env` با آدرس gateway و کد OTP پر شود. اتصال اشباع فقط با `SATURATION_ENABLED=true` لازم است. خود اسکریپت‌ها در مخزن هستند.
