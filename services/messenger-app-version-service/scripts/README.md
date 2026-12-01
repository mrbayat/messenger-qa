# اسکریپت‌های messenger-app-version-service

هر فایل `PT.MAV.*.js` فقط همان سناریو را اجرا می‌کند. رفتار این سرویس در [`k6/lib/messenger-app-version-service/`](../../../k6/lib/messenger-app-version-service) است. عدد بار، آستانه، ورودی نسخه/پلتفرم و timeout از env می‌آید و در اسکریپت نوشته نشده است. مقدار پیش‌فرض برابر [D-106](../../../docs/decisions.md) در [`.env.example`](../../../.env.example) است.

پیش‌نیاز، پر کردن `.env`، دستور اجرا و خواندن نتیجه در [راهنمای k6](../../../k6/README.md) است.

```text
k6/run.sh PT.MAV.CHK.LOAD.001
```
