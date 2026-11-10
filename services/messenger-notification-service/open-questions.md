# سؤال‌های باز — messenger-notification-service

شناسه طبق [قرارداد شناسه](../../docs/standards/id-convention.md) است: `Q.<SCOPE>.<NNN>`. کار موکول‌شدهٔ همین سرویس در [`deferred.md`](deferred.md) یکجا فهرست شده است.

شکل تماس gRPC در [D-109](../../docs/decisions.md) بسته شده است. کلاینت Bearer می‌فرستد و gateway ‏`x-user-id` را می‌سازد. `D-104`

عدد بار و آستانه سؤال باز نیستند. پیش‌فرض فاز ۱ در [D-106](../../docs/decisions.md) است و SLO محصول نیست. سقف pool در YAML سند هست و اشباع از همان حساب شده است.

| ID | موضوع | شکاف یا تناقض | اثری که بر طراحی می‌گذارد | وضعیت |
| --- | --- | --- | --- | --- |
| Q.MNS.001 | رشته‌های placeholder توکن | سند توکن placeholder را رد می‌کند، ولی فهرست آن رشته‌ها را ننوشته است. قاعدهٔ نوشته‌شده طول ۳۲ تا ۴۰۹۶ و مجموعهٔ `[A-Za-z0-9-_:./]` بدون فاصله است | توکن فاز ۱ ۶۴ نویسه از `[A-Za-z0-9]` است و داخل همان قاعده می‌ماند. اگر فهرست بعدی این شکل را رد کند، سازندهٔ توکن عوض می‌شود. طراحی سه سناریو عوض نمی‌شود | open |

SOURCE: Messenger Notification Service — Business & System Architecture | version: unversioned | §7
