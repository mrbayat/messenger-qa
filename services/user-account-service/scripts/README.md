# اسکریپت‌های user-account-service

هر فایل `PT.UAC.*.js` فقط همان سناریو را اجرا می‌کند. رفتار این سرویس در [`k6/lib/user-account-service/`](../../../k6/lib/user-account-service) است. مسیر تماس gRPC از gateway است. `D-110`. k6 فایل proto را نسبت به خود فایل سناریو باز می‌کند، و این فایل‌ها چهار پوشه پایین‌تر از ریشهٔ مخزن‌اند. عدد بار، آستانه و timeout از env می‌آید و در اسکریپت نوشته نشده است. مقدار پیش‌فرض برابر [D-106](../../../docs/decisions.md) در [`.env.example`](../../../.env.example) است.

پیش‌نیاز، پر کردن `.env`، دستور اجرا و خواندن نتیجه در [راهنمای k6](../../../k6/README.md) است.

```text
k6/run.sh PT.UAC.PRF.LOAD.001
```
