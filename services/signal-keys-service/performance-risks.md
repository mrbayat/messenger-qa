# ریسک‌های Performance — signal-keys-service

هر ردیف یک نقطهٔ حساس است که از مستند همین سرویس درآمده. شناسه: `RSK.<SCOPE>.<NNN>`.

SLO محصول در سندهای تحویلی نیست. پیش‌فرض بار فاز ۱ در [D-106](../../docs/decisions.md) است و سناریوهای نوشته‌شده `ready` هستند. این عدد ظرفیت سرویس نیست و نوع `CAPACITY` ساخته نشده است. هر ردیف به سناریوی خودش وصل است. موارد بدون سناریو در [`deferred.md`](deferred.md) مانده‌اند.

| ID | عملیات Business | نوع حساسیت | شاهد | نوع تست کاندید | سناریو |
| --- | --- | --- | --- | --- | --- |
| RSK.SKS.001 | ثبت دستگاه | io | یک تراکنش Primary هویت، دستگاه، کلید امضاشده، و تا ۱۵۰ کلید یک‌بارمصرف را می‌نویسد و بعد هش Redis را بازنویسی می‌کند. SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §17.1 و §18.4 | LOAD | PT.SKS.REG.LOAD.001 |
| RSK.SKS.002 | تحویل باندل با موجودی | io | GET روی Primary می‌نویسد و حداکثر یک کلید را برمی‌دارد. SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §13.8 و §18.4 | LOAD | PT.SKS.BDL.LOAD.001 |
| RSK.SKS.003 | چند مصرف همزمان یک دستگاه | contention | `FOR UPDATE SKIP LOCKED` کلیدها را بدون صف قفل بین فرستنده‌ها جدا می‌کند. مخزن خالی همچنان ۲۰۰ است. SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §5 و §18.4 | STRESS | PT.SKS.BDL.STRESS.001 |
| RSK.SKS.004 | مصرف طولانی باندل | data-growth | کلید مصرف‌شده پاک نمی‌شود. ایندکس جزئی روی استفاده‌نشده‌ها مسیر داغ را جدا می‌کند. SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §18.4 و §25 | SOAK | PT.SKS.BDL.SOAK.001 |
| RSK.SKS.005 | خواندن کلید همتا | io | هویت و کلید امضاشدهٔ فعال را می‌خواند و کلید یک‌بارمصرف را مصرف نمی‌کند. SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §13.6 | LOAD | PT.SKS.PEER.LOAD.001 |
| RSK.SKS.006 | شارژ کلید یک‌بارمصرف | io | تا ۱۰۰ ردیف در یک درخواست روی Primary درج می‌شود. شناسهٔ تکراری ۵۰۰ است. SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §13.7 | LOAD | PT.SKS.OPK.LOAD.001 |
| RSK.SKS.007 | شمارش باقی‌مانده | io | `COUNT` استفاده‌نشده از Replica است و می‌تواند عقب بماند. SOURCE: Signal Keys Service — REST API Reference \| 2.0.0 \| §9 و §21.1 | LOAD | PT.SKS.OPK.LOAD.002 |
| RSK.SKS.008 | چرخش کلید امضاشده | io | کلید فعال قبلی غیرفعال می‌شود و ردیف تازه زیر ایندکس یکتای جزئی درج می‌شود. SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §13.9 و §18.4 | LOAD | PT.SKS.SPK.LOAD.001 |
| RSK.SKS.009 | برچسب دستگاه | io | به‌روزرسانی Primary و سپس بازنویسی هش Redis. Kafka ندارد. SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §13.10 | LOAD | PT.SKS.LBL.LOAD.001 |
| RSK.SKS.010 | شمارش دستگاه | io | `COUNT` روی `user_device` از Replica. کاربر ناشناس صفر است نه `NotFound`. SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §15 | LOAD | PT.UAS.QR.LOAD.003 |
| RSK.SKS.011 | گرم کردن کش دستگاه | io | فهرست Replica خوانده می‌شود و هش Redis با `DEL` و `HSET` و `EXPIRE` بازنویسی می‌شود. از gateway مسیری ندارد. SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §15 و §17.5 | LOAD | PT.SKS.DEV.LOAD.002 بازنشسته، D-107 |
| RSK.SKS.012 | خروج یک دستگاه وب | io | یک تراکنش دستگاه وب و هویتش را حذف می‌کند، سپس فیلد Redis را برمی‌دارد. بستر غیر وب `InvalidArgument` است. SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §15 و §17.3 | LOAD | PT.UAS.DLO.LOAD.001 و PT.UAS.WLO.LOAD.001 |
| RSK.SKS.013 | حذف همهٔ دستگاه‌های کاربر | fan-out | یک تراکنش همهٔ ردیف‌های دستگاه و هویت را حذف می‌کند و cascade کلیدها را می‌برد، سپس کل هش Redis پاک می‌شود. SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §15 و §17.4 | LOAD | PT.UAS.OTP.LOAD.003 |
| RSK.SKS.014 | ثبت دوبارهٔ همان دستگاه | contention | ایندکس کلید فعال ۴۰۹ می‌دهد و تکرار شناسهٔ کلید امضاشده ۵۰۰. REST حذف ندارد. سناریو شناسه‌های متمایز را می‌زند تا مسیر ۴۰۹ سنجیده شود. SOURCE: Signal Keys Service — Architecture & Design Reference \| 2.0.0 \| §5 و §18.4؛ SOURCE: Signal Keys Service — REST API Reference \| 2.0.0 \| §21.2 | STRESS | PT.SKS.REG.STRESS.001 |
| RSK.SKS.015 | شارژ با شناسهٔ کلید تکراری | contention | دو شارژ همزمان با یک بدنه: یکی ۲۰۰ و دیگری به‌خاطر کلید اصلی ۵۰۰، نه ۴۰۹. SOURCE: Signal Keys Service — REST API Reference \| 2.0.0 \| §11 و §21.2 | STRESS | PT.SKS.OPK.STRESS.001 |
| RSK.SKS.016 | چرخش همزمان یک دستگاه | contention | یکی ۲۰۰ می‌شود و دیگری به‌خاطر ایندکس کلید فعال ۴۰۹. SOURCE: Signal Keys Service — REST API Reference \| 2.0.0 \| §21.2 | STRESS | PT.SKS.SPK.STRESS.001 |

نوع حساسیت یکی از این‌هاست: `cpu`، `io`، `fan-out`، `contention`، `downstream`، `connection`، `data-growth`، `queue`.

انتشار Kafka در ثبت و در مصرف باندل best-effort است و پاسخ HTTP را خراب نمی‌کند. به‌همین دلیل نوع آن ردیف‌ها `io` مانده است. SOURCE: Signal Keys Service — REST API Reference | 2.0.0 | §21.3

سقف pool در YAML تحویلی برای Primary برابر ۲۰، Replica برابر ۴۰، و Redis برابر ۵۰ است. این عددها آستانهٔ قبولی سناریو نیستند. SOURCE: Signal Keys Service — Architecture & Design Reference | 2.0.0 | §20.3
