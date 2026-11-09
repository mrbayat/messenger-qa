# اسکریپت‌های user-auth-service

هر فایل `PT.UAS.*.js` فقط همان سناریو را اجرا می‌کند. رفتار این سرویس در [`k6/lib/user-auth-service/`](../../../k6/lib/user-auth-service) است. عدد بار، آستانه و timeout از env می‌آید و در اسکریپت نوشته نشده است. مقدار پیش‌فرض برابر [D-106](../../../docs/decisions.md) در [`.env.example`](../../../.env.example) است.

پیش‌نیاز، پر کردن `.env`، دستور اجرا و خواندن نتیجه در [راهنمای k6](../../../k6/README.md) است.

```text
k6/run.sh PT.UAS.OTP.LOAD.001
```
