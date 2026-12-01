# سؤال‌های باز — messenger-app-version-service

| ID | سؤال | اثر بر اجرا | وضعیت |
| --- | --- | --- | --- |
| Q.MAV.001 | آیا روی محیط `qa` پیش از اجرای `PT.MAV.CHK.LOAD.002` و `PT.MAV.CHK.SOAK.001` حداقل یک انتشار با وضعیت `active` و `versionCode > MAV_OUTDATED_VERSION_CODE` برای پلتفرم `MAV_PLATFORM_ID` وجود دارد؟ | اگر انتشار `active` نباشد یا `versionCode` آن کوچک‌تر/مساوی `MAV_OUTDATED_VERSION_CODE` باشد، سرویس `updateAvailable: false` برمی‌گرداند و شرط صحت `LOAD.002` و `SOAK.001` رد می‌شود. تیم QA باید پیش از اجرا این پیش‌شرط را روی `qa` تأیید کند. | open |
| Q.MAV.002 | آیا Gateway روی محیط `qa` علاوه بر `X-User-ID`، هدر `X-Device-ID` را هم از توکن JWT تزریق می‌کند یا کلاینت باید `X-Device-ID` را ارسال کند؟ | اسکریپت `k6` هدر `Authorization: Bearer <accessToken>` را می‌فرستد و `X-User-ID` را هرگز دستی جعل نمی‌کند. در صورت نیاز محیط `qa` می‌توان با `MAV_SEND_DEVICE_ID=true` شناسهٔ دستگاه نشست واقعی (`session.deviceId`) را در هدر `X-Device-ID` فرستاد. | open |
