# رجیستری میکروسرویس‌ها

پیشوند شناسه فقط این‌جا تخصیص داده می‌شود. پس از رفتن شناسه‌ای با آن پیشوند به شاخهٔ اصلی، پیشوند عوض نمی‌شود. قواعد در [قرارداد شناسه](standards/id-convention.md) است.

`EX` برای مثال مستندات رزرو است. `E2E` پیشوند جریان چندسرویسی است و در این جدول ردیف سرویس نمی‌گیرد. `_template` سرویس نیست.

| Prefix | Slug | نام سرویس | وضعیت | مستندات منبع | یادداشت |
| --- | --- | --- | --- | --- | --- |
| UAS | user-auth-service | user-auth-service | active | [`ARCHITECTURE.md`](../services/user-auth-service/source/ARCHITECTURE.md)، [`REST_API.md`](../services/user-auth-service/source/REST_API.md)؛ هر دو `version: unversioned` | پوشه از قالب ساخته شده. تحلیل Business شروع نشده |

وضعیت سرویس: `active` وقتی پوشه‌اش از روی قالب ساخته شده، یا `reserved` وقتی فقط پیشوند نگه داشته شده و تحلیل شروع نشده است.
