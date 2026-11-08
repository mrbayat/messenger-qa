# سؤال‌های باز — signal-keys-service

شناسه طبق [قرارداد شناسه](../../docs/standards/id-convention.md) است: `Q.<SCOPE>.<NNN>`. کار موکول‌شدهٔ همین سرویس در [`deferred.md`](deferred.md) یکجا فهرست شده است.

سؤال محصولی بازی که طراحی سناریوی این فاز را عوض کند نیست. شکل تماس HTTP همان تصمیمی است که برای gateway در `Q.UAS.001` بسته شد: موبایل `Authorization: Bearer <accessToken>` می‌فرستد و وب کوکی‌های `accessToken` و `refreshToken` را. gateway بعد از اعتبارسنجی، چهار هدر هویتی را می‌سازد. سرویس خودش توکن را نمی‌بیند.

SOURCE: Signal Keys Service — REST API Reference | 2.0.0 | §3؛ SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §6

عدد بار و آستانه سؤال باز نیستند. پیش‌فرض فاز ۱ در [D-106](../../docs/decisions.md) است و SLO محصول نیست.

| ID | موضوع | شکاف یا تناقض | اثری که بر طراحی می‌گذارد | وضعیت |
| --- | --- | --- | --- | --- |

ردیفی با وضعیت `open` نیست.

`CountUserDevices` برای کاربر ناشناس `OK` با `count` برابر ۰ برمی‌گرداند، نه `NotFound`. `Q.UAS.003` با همین قرارداد بسته شد: ۴۰۰ تأیید QR در user-auth برای سقف دستگاه ثانویه است، نه برای کاربر بدون دستگاه.

SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §15
