# شاخص سناریو — signal-keys-service

این فایل فهرست قابل پیاده‌سازی است. شرح اجرا داخل فایل هر سناریو است، نه این‌جا.

روش این فاز: هر قابلیت Business یک پوشه دارد، نه هر Endpoint. برای هر سؤال عملکردی مستقل فقط نوعی آمده که همان سؤال را جواب می‌دهد. پنج نوع برای یک مسیر ساخته نشده است. سلامت سناریو ندارد. فهرست بازگشت در [`deferred.md`](deferred.md) است. سؤال باز و ریسک در [`open-questions.md`](open-questions.md) و [`performance-risks.md`](performance-risks.md) مانده‌اند.

پیش‌فرض بار فاز ۱ از [D-106](../../docs/decisions.md) در فایل هر سناریو نشسته است. این عدد SLO محصول نیست. سناریوهای HTTP این فهرست `implemented` هستند. چهار سناریوی device-admin طبق [D-107](../../docs/decisions.md) `retired` هستند.

## Capabilityها

| Code | Slug | قابلیت Business | وضعیت |
| --- | --- | --- | --- |
| REG | device-registration | ثبت دستگاه و کلید اول | active |
| BDL | key-bundle | تحویل باندل و مصرف کلید یک‌بارمصرف | active |
| PEER | peer-key | خواندن کلید همتا | active |
| OPK | prekey-inventory | شارژ و شمارش کلید یک‌بارمصرف | active |
| SPK | signed-prekey | چرخش کلید امضاشده | active |
| LBL | device-label | برچسب نمایشی دستگاه | active |
| DEV | device-admin | موجودی و حذف دستگاه از gRPC داخلی | retired |

## سناریوها

| ID | نام | Capability | نوع | اولویت | وضعیت | مسدود به |
| --- | --- | --- | --- | --- | --- | --- |
| [PT.SKS.REG.LOAD.001](scenarios/device-registration/PT.SKS.REG.LOAD.001.md) | پایداری ثبت دستگاه تازه | REG | LOAD | P0 | implemented | |
| [PT.SKS.REG.STRESS.001](scenarios/device-registration/PT.SKS.REG.STRESS.001.md) | ثبت همزمان یک دستگاه | REG | STRESS | P1 | implemented | |
| [PT.SKS.BDL.LOAD.001](scenarios/key-bundle/PT.SKS.BDL.LOAD.001.md) | پایداری تحویل باندل با موجودی | BDL | LOAD | P0 | implemented | |
| [PT.SKS.BDL.STRESS.001](scenarios/key-bundle/PT.SKS.BDL.STRESS.001.md) | مصرف همزمان یک مخزن کلید | BDL | STRESS | P1 | implemented | |
| [PT.SKS.BDL.SOAK.001](scenarios/key-bundle/PT.SKS.BDL.SOAK.001.md) | مصرف طولانی و انباشت کلید مصرف‌شده | BDL | SOAK | P1 | implemented | |
| [PT.SKS.PEER.LOAD.001](scenarios/peer-key/PT.SKS.PEER.LOAD.001.md) | پایداری خواندن کلید همتا | PEER | LOAD | P1 | implemented | |
| [PT.SKS.OPK.LOAD.001](scenarios/prekey-inventory/PT.SKS.OPK.LOAD.001.md) | پایداری شارژ کلید یک‌بارمصرف | OPK | LOAD | P1 | implemented | |
| [PT.SKS.OPK.LOAD.002](scenarios/prekey-inventory/PT.SKS.OPK.LOAD.002.md) | پایداری شمارش باقی‌مانده | OPK | LOAD | P2 | implemented | |
| [PT.SKS.OPK.STRESS.001](scenarios/prekey-inventory/PT.SKS.OPK.STRESS.001.md) | شارژ همزمان با شناسهٔ تکراری | OPK | STRESS | P1 | implemented | |
| [PT.SKS.SPK.LOAD.001](scenarios/signed-prekey/PT.SKS.SPK.LOAD.001.md) | پایداری چرخش کلید امضاشده | SPK | LOAD | P1 | implemented | |
| [PT.SKS.SPK.STRESS.001](scenarios/signed-prekey/PT.SKS.SPK.STRESS.001.md) | چرخش همزمان یک دستگاه | SPK | STRESS | P1 | implemented | |
| [PT.SKS.LBL.LOAD.001](scenarios/device-label/PT.SKS.LBL.LOAD.001.md) | پایداری برچسب دستگاه موبایل | LBL | LOAD | P2 | implemented | |
| [PT.SKS.DEV.LOAD.001](scenarios/device-admin/PT.SKS.DEV.LOAD.001.md) | پایداری شمارش دستگاه | DEV | LOAD | P1 | retired | |
| [PT.SKS.DEV.LOAD.002](scenarios/device-admin/PT.SKS.DEV.LOAD.002.md) | پایداری گرم کردن کش دستگاه | DEV | LOAD | P2 | retired | |
| [PT.SKS.DEV.LOAD.003](scenarios/device-admin/PT.SKS.DEV.LOAD.003.md) | پایداری خروج یک دستگاه وب | DEV | LOAD | P1 | retired | |
| [PT.SKS.DEV.LOAD.004](scenarios/device-admin/PT.SKS.DEV.LOAD.004.md) | پایداری حذف دستگاه‌های یک کاربر | DEV | LOAD | P1 | retired | |

ستون «مسدود به» برای وضعیت `blocked` شناسهٔ `Q.*` یا `DECISION_REQUIRED` همان فایل است. برای `ready` خالی است.

اولویت `P0`، `P1`، یا `P2`. نوع یکی از `LOAD`، `STRESS`، `SPIKE`، `SOAK`، `CAPACITY`. وضعیت یکی از `blocked`، `ready`، `implemented`، `retired`.
