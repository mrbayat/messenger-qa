# تست سوکت

این پوشه فضای تست سرویس سوکت پیام‌رسان است. تست اصلی فاز بعد روی همین سرویس است. قاعدهٔ این فضا در [D-112](../docs/decisions.md) است.

در محصول، کاربر فقط بعد از ورود کامل به سوکت وصل می‌شود: `accessToken` و `refreshToken` دارد، کلید Signal دستگاهش ثبت شده، توکن پوش ذخیره شده و نام نمایشی دارد. تست سوکت هر بار این ورود را تکرار نمی‌کند. تیم QA یک‌بار **استخر کاربر** می‌سازد و تست‌های سوکت از همان کاربرها برمی‌دارند و مستقیم وصل می‌شوند.

سرویس سوکت `socket-gateway-service` است: Socket.IO v4 روی Engine.IO، فقط websocket. هر سناریوی سوکت یک هدف دارد و جدا نوشته می‌شود. روش و عددهای بار در [D-113](../docs/decisions.md) است. سؤال‌های باز در [`open-questions.md`](open-questions.md) هستند.

## چیدمان

```text
socket/
  README.md               همین سند: نقش پوشه و چرخهٔ استخر
  open-questions.md       Q.SOCKET.*
  scenario-index.md       Capability و سناریوهای این فضا
  scenarios/user-pool/    مشخصات ساخت و تازه‌سازی استخر
  scripts/user-pool/      اسکریپت k6 همان دو سناریو
  scenarios/connection/   مشخصات سناریوهای اتصال سوکت
  scripts/connection/     اسکریپت k6 سناریوهای اتصال
k6/lib/socket/            رفتار استخر، قاب‌های Socket.IO و رفتار سناریوهای سوکت
k6/pool.sh                اجرای استخر: grow، refresh، status
k6/pool.py                فایل استخر: برنامه‌ریزی، ادغام، وضعیت
socket-pool/users.json    خود استخر؛ محلی و بیرون از git
```

پیشوند شناسهٔ این فضا `SOCKET` است: `PT.SOCKET.<CAPABILITY>.<TYPE>.<NNN>`. وقتی سند سرویس سوکت برسد، slug و پیشوند خود سرویس در [`docs/services.md`](../docs/services.md) ثبت می‌شود. شناسه‌های `SOCKET` همان می‌مانند.

## جریان ورود یک کاربر استخر

هر کاربر استخر این پنج گام را به همین ترتیب طی می‌کند. کاربری وارد استخر می‌شود که هر پنج گام موفق باشد.

| ترتیب | عملیات | پروتکل | سرویس |
| --- | --- | --- | --- |
| 1 | `POST /api/auth/v1/otp/send` | HTTP | user-auth-service |
| 2 | `POST /api/auth/v1/otp/verify` | HTTP | user-auth-service |
| 3 | `POST /api/signal/v1/keys` | HTTP | signal-keys-service |
| 4 | `notification.v1.UserDeviceService/SavePushToken` | gRPC | messenger-notification-service |
| 5 | `user_account.external.UserAccountExternalService/UpdateDisplayName` | gRPC | user-account-service |

مشخصات کامل در [`PT.SOCKET.POOL.LOAD.001`](scenarios/user-pool/PT.SOCKET.POOL.LOAD.001.md) است.

## چرخهٔ استخر

همهٔ فرمان‌ها از ریشهٔ مخزن و با همان `.env` اجرای k6 هستند. [`k6/README.md`](../k6/README.md)

```bash
k6/pool.sh grow 1000
```

استخر را به ۱۰۰۰ کاربر می‌رساند. فقط کمبود وارد می‌شود. اگر استخر ۱۰۰۰ کاربر دارد، `grow 1500` فقط ۵۰۰ ورود تازه می‌زند و کاربرهای قبلی دست نمی‌خورند. اگر چند ورود شکست بخورد، کاربرهای موفق ذخیره می‌شوند، فرمان کمبود را گزارش می‌کند و با کد غیرصفر تمام می‌شود. اجرای دوبارهٔ همان فرمان فقط کمبود را پر می‌کند.

```bash
k6/pool.sh refresh
```

برای کاربری که کمتر از `SOCKET_POOL_REFRESH_MARGIN_SECONDS` از access او مانده، `token/refresh` می‌زند و توکن تازه را جایگزین می‌کند. ورود دوباره نمی‌زند. پیش از هر اجرای سوکت که ممکن است access کاربرها در میانه‌اش منقضی شود، این فرمان اجرا می‌شود. [`PT.SOCKET.POOL.LOAD.002`](scenarios/user-pool/PT.SOCKET.POOL.LOAD.002.md)

```bash
k6/pool.sh status
```

بدون تماس با gateway می‌گوید استخر چند کاربر دارد، چند تا برای سوکت قابل استفاده‌اند، چند تا تازه‌سازی می‌خواهند و چند تا refresh منقضی دارند.

عمر توکن موبایل در `config.develop.yaml` برای access دوازده ساعت و برای refresh ۱۴۴۰ ساعت است. پس استخر تا حدود ۶۰ روز فقط با `refresh` زنده می‌ماند. کاربری که refresh او منقضی شده فقط با ورود دوباره برمی‌گردد. این کار در فاز فعلی خودکار نیست. `Q.SOCKET.004`

SOURCE: config.develop.yaml | version: unversioned | auth.jwt

## فایل استخر

مسیر پیش‌فرض `socket-pool/users.json` است و در `.gitignore` آمده. این فایل **توکن زندهٔ محیط qa** دارد. وارد git نمی‌شود، در چت و تیکت فرستاده نمی‌شود، و فقط روی ماشین اجراکنندهٔ QA می‌ماند. مجوز فایل `600` و پوشه `700` است.

```json
{
 "version": 1,
 "phoneBase": 900000000,
 "nextIndex": 1500,
 "updatedAt": "...",
 "users": [
  {
   "index": 0,
   "phone": "+989900000000",
   "userId": "...",
   "deviceId": "...",
   "accessToken": "...",
   "refreshToken": "...",
   "accessExpiresAt": 1797386511,
   "refreshExpiresAt": 1802527311,
   "displayName": "qa-sock-0",
   "pushToken": "...",
   "pushPlatform": "ANDROID",
   "os": "Android",
   "registrationId": 1,
   "opkCount": 100,
   "createdAt": "...",
   "refreshedAt": null
  }
 ]
}
```

- `index` شاخص پایدار کاربر است. شماره از `SOCKET_POOL_PHONE_BASE + index` ساخته می‌شود.
- `nextIndex` شاخص بعدی برای `grow` است. شاخص ورود شکست‌خورده هم مصرف‌شده حساب می‌شود و دوباره استفاده نمی‌شود.
- `accessExpiresAt` از claim `exp` همان access است. اگر claim نباشد، از `SOCKET_POOL_ACCESS_TTL_SECONDS` حساب می‌شود.
- نسخهٔ قبلی فایل پیش از هر ادغام در `users.json.bak` می‌ماند.

## هشدار: بازهٔ شمارهٔ استخر مال استخر است

`otp/verify` برای کاربر موجود، دستگاه‌های signal-keys او را با `DeleteUser` پاک می‌کند و همهٔ نشست‌ها و refresh tokenهای او را باطل می‌کند. پس اگر سناریوی دیگری روی شمارهٔ کاربر استخر ورود بزند، آن کاربر در استخر مرده است: توکنش رد می‌شود و کلید ثبت‌شده‌اش دیگر نیست.

SOURCE: user-auth-service — REST API | version: unversioned | §4، `POST /api/auth/v1/otp/verify`

برای همین:

- `SOCKET_POOL_PHONE_BASE` جدا از `PHONE_BASE` بقیهٔ سناریوهاست و بازهٔ این دو نباید هم‌پوشانی داشته باشند.
- بعد از ساخت استخر، `SOCKET_POOL_PHONE_BASE` عوض نمی‌شود. `k6/pool.py` اجرای با پایهٔ دیگر را روی همان فایل رد می‌کند.
- تست سوکت هیچ‌وقت ورود و `logout` نمی‌زند. اگر سناریوی سوکت به خروج نیاز داشته باشد، کاربرش را از استخر جدا علامت می‌زند. `Q.SOCKET.005`

## قرارداد اسکریپت سوکت

اسکریپت سوکت کاربر را از [`k6/lib/socket/pool.js`](../k6/lib/socket/pool.js) برمی‌دارد:

```js
import exec from 'k6/execution';
import { loadPool, requireUsers, userForVu } from '../../../k6/lib/socket/pool.js';

const users = loadPool(3600);      // access تا بیشینهٔ SOCKET_POOL_MIN_VALID_SECONDS و طول اجرا معتبر باشد
requireUsers(users, 1000);         // اگر کم باشد، اجرا پیش از بار رد می‌شود

export default function () {
  const user = userForVu(users, exec.vu.idInTest);   // هر VU یک کاربر یکتا
  // اتصال سوکت با user.accessToken
}
```

- بارگذار فقط در init context اجرا می‌شود و فایل را یک‌بار بین همهٔ VUها به اشتراک می‌گذارد. SharedArray
- `refreshToken` به اسکریپت سوکت داده نمی‌شود. refresh توکن را می‌چرخاند و توکن قبلی را بی‌اعتبار می‌کند. اگر اسکریپت سوکت خودش refresh بزند، فایل استخر کهنه می‌شود. تازه‌سازی فقط با `k6/pool.sh refresh` است.
- `SOCKET_POOL_MIN_VALID_SECONDS` کمتر از طول اجرای سوکت گذاشته نمی‌شود.

## سناریوهای سوکت

| ID | هدف | اجرا |
| --- | --- | --- |
| [`PT.SOCKET.CONN.LOAD.001`](scenarios/connection/PT.SOCKET.CONN.LOAD.001.md) | اتصال پایدار، `IDENTIFY` در پیش‌زمینه به‌عنوان اولین رویداد، و `HEARTBEAT` با فاصلهٔ ثابت ۲۰ تا ۳۰ ثانیه برای هر اتصال | `k6/run.sh PT.SOCKET.CONN.LOAD.001` |

ترتیب اجرا:

```bash
k6/pool.sh status
```

```bash
k6/pool.sh refresh
```

```bash
k6/run.sh PT.SOCKET.CONN.LOAD.001
```

`SOCKET_URL` نشانی پایهٔ سوکت qa است، مثل `wss://host`. `SOCKET_AUTH_MODE` روش رساندن access به APISIX است: `bearer-header`، `query` یا `direct-headers`. `Q.SOCKET.007`

محدودکنندهٔ نرخ سوکت (`ratelimit`) در qa بسته است. پس یک IP بودن همهٔ VUهای k6 عدد بار را محدود نمی‌کند. اگر در نتیجه `rate_limit_exceeded` دیده شد، محدودکننده دوباره روشن شده است. `D-113`

## ریسک مخصوص این فضا

| ID | موضوع | نوع حساسیت | شاهد | نوع تست کاندید | سناریو |
| --- | --- | --- | --- | --- | --- |
| RSK.SOCKET.001 | ورود دوبارهٔ کاربر استخر از سناریوی دیگر | consistency | verify برای کاربر موجود `DeleteUser` و `CleanupAllSessions` می‌زند. SOURCE: user-auth-service — REST API \| version: unversioned \| §4 | — | بازهٔ شمارهٔ جدا در D-112؛ سناریو ندارد |
| RSK.SOCKET.002 | کهنه شدن توکن استخر در میانهٔ اجرای سوکت | io | access موبایل ۱۲ ساعت است. SOURCE: config.develop.yaml \| version: unversioned \| auth.jwt | LOAD | [`PT.SOCKET.POOL.LOAD.002`](scenarios/user-pool/PT.SOCKET.POOL.LOAD.002.md) |
| RSK.SOCKET.003 | افتادن اتصال پایدار یا منقضی شدن ورودی مسیریابی | io | `conn_ttl` صد ثانیه و heartbeat مورد انتظار سی ثانیه. SOURCE: config.qa.yaml \| commit 7a310f1 \| routing | LOAD | [`PT.SOCKET.CONN.LOAD.001`](scenarios/connection/PT.SOCKET.CONN.LOAD.001.md) |
