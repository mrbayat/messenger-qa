# messenger-app-config-service

## مسئولیت سرویس

`messenger-app-config-service` مرجع ارائهٔ کانفیگ فعال (Active Client Config Bundle) برای کلاینت‌های پیام‌رسان بر اساس پلتفرم (`android`، `ios`، `web`، `desktop`) است. کلاینت‌ها در استارت‌آپ یا به‌صورت دوره‌ای متد gRPC `GetActiveClientConfig` را فراخوانی می‌کنند و در صورت ارسال `if_none_match_version` برابر با نسخهٔ فعال، پاسخ سبک `not_modified: true` دریافت می‌کنند.

## محدودهٔ این فاز

- **داخل محدوده:** فقط متد gRPC `messenger.appconfig.v1.ClientConfigService/GetActiveClientConfig`.
- **خارج از محدوده:** سرویس سلامت gRPC (`grpc.health.v1.Health`).

## قرارداد `GetActiveClientConfig`

- **متد gRPC:** `messenger.appconfig.v1.ClientConfigService/GetActiveClientConfig`
- **Metadataهای ورودی:**
  - `authorization: Bearer <accessToken>` (کلاینت از مسیر `D-104` می‌فرستد و Gateway پس از اعتبارسنجی، `x-user-id` را تزریق می‌کند — `D-111`).
  - `x-client-platform`: الزامی؛ یکی از `android`، `ios`، `web` یا `desktop` (نرمال‌سازی به حروف کوچک در سرویس انجام می‌شود).
- **درخواست (`GetActiveClientConfigRequest`):**
  - `if_none_match_version` (`int64`): اگر `0` یا متفاوت از نسخهٔ فعال باشد، کانفیگ کامل (`config_json`) برگردانده می‌شود؛ اگر مثبت و برابر با نسخهٔ فعال باشد، `not_modified: true` و بدون `config_json` برگردانده می‌شود.
- **پاسخ (`GetActiveClientConfigResponse`):** `not_modified`، `etag`، `version`، `platform`، `published_at` و `config_json`.

SOURCE: `source/client_config.proto`؛ `src/internal/interfaces/grpc/clientconfig/handler.go`؛ `src/internal/interfaces/grpc/interceptor/auth.go`

## وابستگی‌ها در مسیر `GetActiveClientConfig`

- **Redis (`pool_size: 50`، `active_config_ttl: 24h`):** کش کردن bundle فعال به‌ازای هر پلتفرم. سیاست کش fail-open است (در خطا یا miss به PostgreSQL Replica می‌رود).
- **PostgreSQL Replica (`max_conns: 40`، `default_query_timeout: 5s`):** خواندن bundle فعال با JOIN بین `config_active_versions` و `config_bundles` (`status = 'published'`) در صورت cache miss یا خطای Redis.
- **PostgreSQL Primary (`max_conns: 20`):** در مسیر خواندنی `GetActiveClientConfig` استفاده نمی‌شود.

SOURCE: `src/internal/application/clientconfig/get_active.go`

## قواعد مؤثر بر بار

- در حالت گرم بودن کش Redis، هر دو مسیر Full Payload (`if_none_match_version = 0`) و Not Modified (`if_none_match_version = activeVersion`) از Redis خوانده می‌شوند؛ تفاوت اصلی در حجم پاسخ serializeشده و ترافیک شبکه (`config_json`) است.
- در صورت سرد بودن کش یا خطای Redis، درخواست‌ها به PostgreSQL Replica می‌رسند.

## مستندات منبع

- [`source/client_config.proto`](source/client_config.proto)
