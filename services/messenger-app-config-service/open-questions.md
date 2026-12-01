# سؤال‌های باز — messenger-app-config-service

| ID | سؤال | اثر بر اجرا | وضعیت |
| --- | --- | --- | --- |
| Q.MAC.001 | آیا روی محیط `qa` پیش از اجرا، migrationهای seed (`000010_seed_initial_config_bundles` و `000011_seed_initial_active_versions`) اجرا شده و برای پلتفرم `MAC_CLIENT_PLATFORM` (پیش‌فرض `android`) یک bundle فعال (`status = 'published'`) وجود دارد؟ | در نبود bundle فعال، متد `GetActiveClientConfig` خطای `NOT_FOUND` برمی‌گرداند و هر سه سناریو (و فاز `prepareNotModified` در `LOAD.002`) ناموفق می‌شوند. | open |
