# رجیستری میکروسرویس‌ها

پیشوند شناسه فقط این‌جا تخصیص داده می‌شود. پس از رفتن شناسه‌ای با آن پیشوند به شاخهٔ اصلی، پیشوند عوض نمی‌شود. قواعد در [قرارداد شناسه](standards/id-convention.md) است.

`EX` برای مثال مستندات رزرو است. `E2E` پیشوند جریان چندسرویسی است و در این جدول ردیف سرویس نمی‌گیرد. `_template` سرویس نیست.

| Prefix | Slug | نام سرویس | وضعیت | مستندات منبع | یادداشت |
| --- | --- | --- | --- | --- | --- |
| UAS | user-auth-service | user-auth-service | active | [`source/`](../services/user-auth-service/source/)؛ سندها `version: unversioned` | سناریوها در [`scenario-index.md`](../services/user-auth-service/scenario-index.md) با پیش‌فرض [D-106](decisions.md) وضعیت `ready` دارند |
| SKS | signal-keys-service | signal-keys-service | active | [`source/`](../services/signal-keys-service/source/)؛ هر دو سند نسخهٔ `2.0.0` | سناریوها در [`scenario-index.md`](../services/signal-keys-service/scenario-index.md) با پیش‌فرض [D-106](decisions.md) وضعیت `ready` دارند |
| MNS | messenger-notification-service | messenger-notification-service | active | [`source/`](../services/messenger-notification-service/source/)؛ سند `version: unversioned` | سناریوها در [`scenario-index.md`](../services/messenger-notification-service/scenario-index.md) با پیش‌فرض [D-106](decisions.md) وضعیت `implemented` دارند. سطح تماس [D-109](decisions.md) است |

وضعیت سرویس: `active` وقتی پوشه‌اش از روی قالب ساخته شده، یا `reserved` وقتی فقط پیشوند نگه داشته شده و تحلیل شروع نشده است.
