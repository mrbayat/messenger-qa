# اسکریپت‌های signal-keys-service

هر فایل `PT.SKS.*.js` فقط همان سناریو را اجرا می‌کند. رفتار این سرویس در [`k6/lib/signal-keys-service/`](../../../k6/lib/signal-keys-service) است. مسیر HTTP از gateway است. چهار سناریوی device-admin اسکریپت ندارند. `D-107`. عدد بار، آستانه و timeout از env می‌آید و در اسکریپت نوشته نشده است. مقدار پیش‌فرض برابر [D-106](../../../docs/decisions.md) در [`.env.example`](../../../.env.example) است.

پیش‌نیاز، پر کردن `.env`، دستور اجرا و خواندن نتیجه در [راهنمای k6](../../../k6/README.md) است.

```text
k6/run.sh PT.SKS.REG.LOAD.001
```
