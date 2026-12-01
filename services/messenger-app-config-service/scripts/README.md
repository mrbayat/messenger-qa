# اسکریپت‌های messenger-app-config-service

هر فایل `PT.MAC.*.js` فقط همان سناریو را اجرا می‌کند. رفتار این سرویس در [`k6/lib/messenger-app-config-service/`](../../../k6/lib/messenger-app-config-service) است. مسیر gRPC از gateway است (`D-111`). عدد بار، آستانه، پلتفرم کلاینت و timeout از env می‌آید و در اسکریپت نوشته نشده است. مقدار پیش‌فرض برابر [D-106](../../../docs/decisions.md) در [`.env.example`](../../../.env.example) است.

پیش‌نیاز، پر کردن `.env`، دستور اجرا و خواندن نتیجه در [راهنمای k6](../../../k6/README.md) است.

```text
k6/run.sh PT.MAC.CFG.LOAD.001
```
