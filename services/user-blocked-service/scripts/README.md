# اسکریپت‌های user-blocked-service

هر فایل `PT.UBS.*.js` فقط همان سناریو را اجرا می‌کند. رفتار این سرویس در [`k6/lib/user-blocked-service/`](../../../k6/lib/user-blocked-service) است. مسیر تماس gRPC از gateway است. `D-108`. k6 فایل proto را نسبت به خود فایل سناریو باز می‌کند، و این فایل‌ها چهار پوشه پایین‌تر از ریشهٔ مخزن‌اند. عدد بار، آستانه و timeout از env می‌آید و در اسکریپت نوشته نشده است. مقدار پیش‌فرض برابر [D-106](../../../docs/decisions.md) در [`.env.example`](../../../.env.example) است.

پیش‌نیاز، پر کردن `.env`، دستور اجرا و خواندن نتیجه در [راهنمای k6](../../../k6/README.md) است.

```text
k6/run.sh PT.UBS.BLK.LOAD.001
```
