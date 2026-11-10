# اسکریپت‌های messenger-notification-service

هر فایل `PT.MNS.*.js` فقط همان سناریو را اجرا می‌کند. رفتار این سرویس در [`k6/lib/messenger-notification-service/`](../../../k6/lib/messenger-notification-service) است. مسیر gRPC از gateway است. `D-109`. عدد بار، آستانه و timeout از env می‌آید و در اسکریپت نوشته نشده است. مقدار پیش‌فرض برابر [D-106](../../../docs/decisions.md) در [`.env.example`](../../../.env.example) است.

پیش‌نیاز، پر کردن `.env`، دستور اجرا و خواندن نتیجه در [راهنمای k6](../../../k6/README.md) است.

```text
k6/run.sh PT.MNS.TOK.LOAD.001
```
