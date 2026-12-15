# رجیستری میکروسرویس‌ها

پیشوند شناسه فقط این‌جا تخصیص داده می‌شود. پس از رفتن شناسه‌ای با آن پیشوند به شاخهٔ اصلی، پیشوند عوض نمی‌شود. قواعد در [قرارداد شناسه](standards/id-convention.md) است.

`EX` برای مثال مستندات رزرو است. `E2E` پیشوند جریان چندسرویسی است و در این جدول ردیف سرویس نمی‌گیرد. `SOCKET` پیشوند فضای تست سوکت در [`socket/`](../socket/README.md) است و تا رسیدن سند سرویس سوکت ردیف نمی‌گیرد. [D-112](decisions.md) `_template` سرویس نیست.

| Prefix | Slug | نام سرویس | وضعیت | مستندات منبع | یادداشت |
| --- | --- | --- | --- | --- | --- |
| UAS | user-auth-service | user-auth-service | active | [`source/`](../services/user-auth-service/source/)؛ سندها `version: unversioned` | سناریوها در [`scenario-index.md`](../services/user-auth-service/scenario-index.md) با پیش‌فرض [D-106](decisions.md) وضعیت `ready` دارند |
| SKS | signal-keys-service | signal-keys-service | active | [`source/`](../services/signal-keys-service/source/)؛ هر دو سند نسخهٔ `2.0.0` | سناریوها در [`scenario-index.md`](../services/signal-keys-service/scenario-index.md) با پیش‌فرض [D-106](decisions.md) وضعیت `ready` دارند |
| UBS | user-blocked-service | user-blocked-service | active | [`source/`](../services/user-blocked-service/source/)؛ هر دو سند `version: unversioned` | سناریوهای gRPC در [`scenario-index.md`](../services/user-blocked-service/scenario-index.md) با پیش‌فرض [D-106](decisions.md) و دسترسی [D-108](decisions.md) وضعیت `implemented` دارند. آستانهٔ اشباع عددی تا [Q.UBS.001](../services/user-blocked-service/open-questions.md) نیست |
| MNS | messenger-notification-service | messenger-notification-service | active | [`source/`](../services/messenger-notification-service/source/)؛ سند `version: unversioned` | سناریوها در [`scenario-index.md`](../services/messenger-notification-service/scenario-index.md) با پیش‌فرض [D-106](decisions.md) وضعیت `implemented` دارند. سطح تماس [D-109](decisions.md) است |
| UAC | user-account-service | user-account-service | active | [`source/`](../services/user-account-service/source/)؛ سند `version: unversioned` | سناریوهای `UserAccountExternalService` در [`scenario-index.md`](../services/user-account-service/scenario-index.md) با پیش‌فرض [D-106](decisions.md) و سطح تماس [D-110](decisions.md) وضعیت `implemented` دارند. سرویس داخلی و سلامت سناریو ندارند |
| MAV | messenger-app-version-service | messenger-app-version-service | active | [`source/`](../services/messenger-app-version-service/source/)؛ سندها `commit 76cace7` | سناریوهای `check-update` در [`scenario-index.md`](../services/messenger-app-version-service/scenario-index.md) با پیش‌فرض [D-106](decisions.md) وضعیت `implemented` دارند. اندپوینت‌های ادمین و `/health` خارج از محدودهٔ این فازند |
| MAC | messenger-app-config-service | messenger-app-config-service | active | [`source/`](../services/messenger-app-config-service/source/)؛ `client_config.proto` | سناریوهای `GetActiveClientConfig` در [`scenario-index.md`](../services/messenger-app-config-service/scenario-index.md) با پیش‌فرض [D-106](decisions.md) و سطح تماس [D-111](decisions.md) وضعیت `implemented` دارند. سرویس سلامت gRPC خارج از محدودهٔ این فاز است |

وضعیت سرویس: `active` وقتی پوشه‌اش از روی قالب ساخته شده، یا `reserved` وقتی فقط پیشوند نگه داشته شده و تحلیل شروع نشده است.
