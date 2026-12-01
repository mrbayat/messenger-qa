# ریسک‌های عملکردی — messenger-app-config-service

این فهرست ریسک‌های عملکردی مسیر `messenger.appconfig.v1.ClientConfigService/GetActiveClientConfig` را بر اساس سورس‌کد سرویس ثبت می‌کند.

## 1. حجم پاسخ `config_json` در درخواست‌های بدون `if_none_match_version` زیر بار هم‌زمان

- **توضیح:** وقتی `if_none_match_version` برابر `0` (یا قدیمی) است، کل بایت‌های `config_json` در پاسخ gRPC ارسال می‌شود (سقف `max_send_msg_size` برابر 4MB است).
- **اثر عملکردی:** زیر بار هم‌زمان، serialize و انتقال مکرر `config_json` باعث افزایش مصرف حافظه، CPU و تأخیر شبکه نسبت به حالت `not_modified: true` می‌شود.
- **پوشش تست:** `PT.MAC.CFG.LOAD.001` و `PT.MAC.CFG.SOAK.001` (در مقایسه با `PT.MAC.CFG.LOAD.002`).

## 2. فشار روی PostgreSQL Replica در صورت سرد بودن کش یا قطعی Redis (رفتار fail-open)

- **توضیح:** در `GetActive.Execute`، هر خطای Redis یا cache miss به‌صورت fail-open به کوئری JOIN روی جداول `config_active_versions` و `config_bundles` در PostgreSQL Replica (`max_conns: 40`) هدایت می‌شود.
- **اثر عملکردی:** در صورت انقضای کش، پاک شدن کلید یا اختلال Redis، تمام ترافیک خواندنی کلاینت‌ها به Replica برخورد می‌کند و می‌تواند استخر اتصال Replica را اشباع کند.
- **پوشش تست:** پایش `mac_replica` در هر سه سناریوی `PT.MAC.CFG.*`.

## 3. رقابت روی استخر Redis (`pool_size: 50`) در بار بالا

- **توضیح:** تمام درخواست‌های `GetActiveClientConfig` ابتدا کلید فعال پلتفرم را از Redis می‌خوانند و `json.Unmarshal` روی bundle انجام می‌دهند.
- **اثر عملکردی:** زیر بار هم‌زمان بالا، رقابت روی اتصال‌های استخر Redis (`pool_size: 50`) می‌تواند باعث افزایش تأخیر یا سرریز `read_timeout` (`3s`) و سقوط به مسیر DB شود.
- **پوشش تست:** پایش `mac_redis` (`<= 40`) در `PT.MAC.CFG.LOAD.001`، `PT.MAC.CFG.LOAD.002` و `PT.MAC.CFG.SOAK.001`.
