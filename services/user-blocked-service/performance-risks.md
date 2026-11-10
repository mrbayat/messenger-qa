# ریسک‌های Performance — user-blocked-service

هر ردیف یک نقطهٔ حساس است که از مستند همین سرویس درآمده. شناسه: `RSK.<SCOPE>.<NNN>`.

SLO محصول در سند تحویلی نیست. پیش‌فرض بار فاز ۱ در [D-106](../../docs/decisions.md) است. سقف pool در سند نیامده و آستانهٔ اشباع این سرویس در فاز ۱ عدد ندارد. `Q.UBS.001`. این عدد ظرفیت سرویس نیست و نوع `CAPACITY` ساخته نشده است.

| ID | عملیات Business | نوع حساسیت | شاهد | نوع تست کاندید | سناریو |
| --- | --- | --- | --- | --- | --- |
| RSK.UBS.001 | مسدود کردن جفت تازه | io | تراکنش Primary درج می‌کند و بعد Kafka و `SAdd` ناهمگام‌اند. SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §18 و §32.1 | LOAD | PT.UBS.BLK.LOAD.001 |
| RSK.UBS.002 | تکرار مسدود کردن جفت موجود | io | درج و رویداد تازه نیست. `SAdd` ناهمگام همچنان زمان‌بندی می‌شود. SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §7 و §19 | LOAD | PT.UBS.BLK.LOAD.002 |
| RSK.UBS.003 | چند مسدودسازی همزمان یک جفت | contention | قید یکتا و `ON CONFLICT DO NOTHING`. هر دو سوی رقابت از دید API موفق‌اند. SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §7 و §18 | STRESS | PT.UBS.BLK.STRESS.001 |
| RSK.UBS.004 | درج طولانی رابطه | data-growth | ردیف تا رفع مسدودیت می‌ماند. partitioning و job پاکسازی در سند نیست. SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §18 | SOAK | PT.UBS.BLK.SOAK.001 |
| RSK.UBS.005 | خواندن فهرست | io | اول SET در Redis. در نبود کلید، Replica و سپس پر کردن ناهمگام. صفحه‌بندی نیست. SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §19 و §30 | LOAD | PT.UBS.LST.LOAD.001 |
| RSK.UBS.006 | رفع یک مسدودیت موجود | io | حذف روی Primary. نبود ردیف هم OK است و فقط پرچم را عوض می‌کند. SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §14 و §18 | LOAD | PT.UBS.UNB.LOAD.001 |
| RSK.UBS.007 | چند رفع همزمان یک ردیف | contention | یک حذف ردیف را برمی‌دارد و بقیه `alreadyUnblocked: true` می‌گیرند. SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §7 و §18 | STRESS | PT.UBS.UNB.STRESS.001 |
| RSK.UBS.008 | گزارش جفت تازه | io | یک درج Primary. گزارش پرتکرارترین کار این سرویس نیست. SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §18 و §32.3 | LOAD | PT.UBS.RPT.LOAD.001 |
| RSK.UBS.009 | چند گزارش همزمان یک جفت | contention | `23505` به موفقیت API ترجمه می‌شود و نباید `INTERNAL` شود. SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §12 و §18 | STRESS | PT.UBS.RPT.STRESS.001 |
| RSK.UBS.010 | مجموعهٔ ناقص Redis | io | `SAdd` بدون دیدن وجود کلید می‌تواند SET ناقص بسازد و فهرست بعدی همان را برگرداند. SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §19 و §34 | LOAD | هنوز نوشته نشده |
| RSK.UBS.011 | گرم‌کردن کش از Kafka | queue | مصرف‌کننده offset را حتی بعد از خطا mark می‌کند. از gateway دستوری برای این کار نیست. SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §20 | LOAD | هنوز نوشته نشده |
| RSK.UBS.012 | فهرست بدون کش | io | خواندن Replica می‌تواند از Primary عقب بماند و بعد مجموعه را ناهمگام بسازد. SOURCE: Architecture Document — user-blocked-service \| version: unversioned \| §18 و §19 | LOAD | هنوز نوشته نشده |

نوع حساسیت یکی از این‌هاست: `cpu`، `io`، `fan-out`، `contention`، `downstream`، `connection`، `data-growth`، `queue`.

انتشار Kafka در مسدودسازی و رفع مسدودیت پاسخ را خراب نمی‌کند. به‌همین دلیل آن ردیف‌ها `downstream` نشده‌اند. SOURCE: Architecture Document — user-blocked-service | version: unversioned | §23

سقف pool در سند عدد ندارد. SOURCE: Architecture Document — user-blocked-service | version: unversioned | §30
