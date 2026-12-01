# شاخص سناریو — messenger-app-config-service

این فایل فهرست قابل پیاده‌سازی است. شرح اجرا داخل فایل هر سناریو است، نه این‌جا.

روش این فاز: فقط متد gRPC `messenger.appconfig.v1.ClientConfigService/GetActiveClientConfig` در محدوده است. سرویس سلامت gRPC (`grpc.health.v1.Health`) خارج از محدوده است.

پیش‌فرض بار فاز ۱ از [D-106](../../docs/decisions.md) در فایل هر سناریو نشسته است. این عدد SLO محصول نیست. سطح تماس gRPC در [D-111](../../docs/decisions.md) است. هر سه سناریو `implemented` هستند.

## Capabilityها

| Code | Slug | قابلیت Business | وضعیت |
| --- | --- | --- | --- |
| CFG | client-config | دریافت کانفیگ فعال کلاینت | active |

## سناریوها

| ID | نام | Capability | نوع | اولویت | وضعیت | مسدود به |
| --- | --- | --- | --- | --- | --- | --- |
| [PT.MAC.CFG.LOAD.001](scenarios/client-config/PT.MAC.CFG.LOAD.001.md) | دریافت کامل کانفیگ فعال (Full Payload) | CFG | LOAD | P0 | implemented | |
| [PT.MAC.CFG.LOAD.002](scenarios/client-config/PT.MAC.CFG.LOAD.002.md) | بررسی شرطی بدون تغییر کانفیگ (Not Modified / ETag) | CFG | LOAD | P0 | implemented | |
| [PT.MAC.CFG.SOAK.001](scenarios/client-config/PT.MAC.CFG.SOAK.001.md) | پایداری طولانی‌مدت دریافت کامل کانفیگ فعال | CFG | SOAK | P1 | implemented | |
