# ریسک‌های Performance — user-account-service

هر ردیف یک نقطهٔ حساس است که از مستند همین سرویس درآمده. شناسه: `RSK.<SCOPE>.<NNN>`.

SLO محصول در سند تحویلی نیست. پیش‌فرض بار فاز ۱ در [D-106](../../docs/decisions.md) است. سقف pool در §26 و §29 آمده و آستانهٔ فاز ۱ هشتاد درصد همان سقف است. این عدد ظرفیت سرویس نیست و نوع `CAPACITY` ساخته نشده است.

| ID | عملیات Business | نوع حساسیت | شاهد | نوع تست کاندید | سناریو |
| --- | --- | --- | --- | --- | --- |
| RSK.UAC.001 | خواندن پروفایل خود | io | کش `account:profile` و در نبود کلید Replica. soft-fail خالی را `OK` می‌دهد. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §14 و §18 | LOAD | PT.UAC.PRF.LOAD.001 |
| RSK.UAC.002 | خواندن پروفایل دیگران | downstream | همان کش، به‌علاوهٔ `SISMEMBER` روی فهرست مسدود. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §18 و §31.2 | LOAD | PT.UAC.PRF.LOAD.002 |
| RSK.UAC.003 | پنهان شدن بیو | downstream | بیو فقط در کپی پاسخ پاک می‌شود. خطای Redis بیو را نشان می‌دهد. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §18 | LOAD | PT.UAC.PRF.LOAD.003 |
| RSK.UAC.004 | خواندن نام نمایشی | io | RPC جدا، بدون بررسی مسدودیت، روی همان کش پروفایل. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §14 | LOAD | PT.UAC.PRF.LOAD.004 |
| RSK.UAC.005 | تغییر نام | io | خواندن Replica، upsert کل ردیف روی Primary، سپس `DEL` و Kafka ناهمگام. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §14 و §31.1 | LOAD | PT.UAC.PRF.LOAD.005 |
| RSK.UAC.006 | تغییر بیو | io | همان نوشتن پروفایل با سقف ۳۰۰ نویسه. رشتهٔ خالی پاک می‌کند. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §7 و §14 | LOAD | PT.UAC.PRF.LOAD.006 |
| RSK.UAC.007 | چند تغییر نام همزمان | contention | upsert یک `user_id`. ردیف تازه ساخته نمی‌شود. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §17 | STRESS | PT.UAC.PRF.STRESS.001 |
| RSK.UAC.008 | جایگزینی طولانی نام | connection | تکرار upsert و `DEL` ناهمگام. رشد ردیف نیست. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §17 و §18 | SOAK | PT.UAC.PRF.SOAK.001 |
| RSK.UAC.009 | خواندن حریم | io | کش `account:privacy` یا Replica. نبود ردیف پیش‌فرض را کش می‌کند. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §14 و §18 | LOAD | PT.UAC.PRV.LOAD.001 |
| RSK.UAC.010 | جایگزینی حریم | io | upsert و `SET` ناهمگام. Kafka ندارد. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §14 و §18 | LOAD | PT.UAC.PRV.LOAD.002 |
| RSK.UAC.011 | چند جایگزینی همزمان حریم | contention | یک ردیف `privacy_settings`. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §17 | STRESS | PT.UAC.PRV.STRESS.001 |
| RSK.UAC.012 | جایگزینی طولانی حریم | connection | `SET` تکراری همان کلید، نه `DEL`. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §18 | SOAK | PT.UAC.PRV.SOAK.001 |
| RSK.UAC.013 | خواندن پرچم اعلان | io | کش `account:notification`. پیش‌فرض true. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §14 و §18 | LOAD | PT.UAC.NTF.LOAD.001 |
| RSK.UAC.014 | جایگزینی پرچم اعلان | io | upsert یک ستون و `SET` ناهمگام. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §14 | LOAD | PT.UAC.NTF.LOAD.002 |
| RSK.UAC.015 | چند جایگزینی همزمان پرچم | contention | یک ردیف `notification_settings`. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §17 | STRESS | PT.UAC.NTF.STRESS.001 |
| RSK.UAC.016 | خطای Replica هنگام نوشتن پروفایل | io | هر خطای `Find` موجودیت تازه می‌سازد و upsert ستون‌های دیگر را خالی می‌کند. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §33 | STRESS | هنوز نوشته نشده |
| RSK.UAC.017 | پر شدن دوبارهٔ کش کهنه | io | بعد از `DEL`، خواندن Replica می‌تواند مقدار کهنه را برای TTL سی‌روزه برگرداند. اجراکننده کلید Redis را پاک نمی‌کند. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §18 و §33 | LOAD | هنوز نوشته نشده |
| RSK.UAC.018 | خواندن دسته‌ای حریم داخلی | fan-out | تا ۱۰۰ شناسه، Redis و سپس Replica. از gateway به کلاینت داده نمی‌شود. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §14 و §29 | LOAD | هنوز نوشته نشده |
| RSK.UAC.019 | گرم کردن کش از Kafka | queue | `SET NX`. پیام خراب پارتیشن را بدون backoff نگه می‌دارد. از gateway دستوری نیست. SOURCE: User Account Service — Architecture Document \| version: unversioned \| §19 و §23 | LOAD | هنوز نوشته نشده |

نوع حساسیت یکی از این‌هاست: `cpu`، `io`، `fan-out`، `contention`، `downstream`، `connection`، `data-growth`، `queue`.
