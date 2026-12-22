# نگه‌داشتن اتصال سوکت با heartbeat

## 1. Scenario ID

`PT.SOCKET.CONN.LOAD.001`

## 2. Scenario Name

اتصال پایدار کاربرهای استخر به سرویس سوکت با `IDENTIFY` در پیش‌زمینه به‌عنوان اولین رویداد و `HEARTBEAT` دوره‌ای بین ۲۰ تا ۳۰ ثانیه

## 3. Business Objective

آیا کاربرهای واردشده، پس از باز کردن برنامه در پیش‌زمینه، به سوکت وصل می‌شوند، خود را معرفی می‌کنند و اتصالشان زیر بار ثابت نمی‌افتد؟ هر قابلیت بلادرنگ پیام‌رسان، از پیام و رسید تا تماس و حضور، روی همین اتصال است. اگر اتصال بیفتد یا heartbeat جواب نگیرد، ورودی مسیریابی کاربر منقضی می‌شود، کاربر آفلاین دیده می‌شود و پیام بلادرنگ به او نمی‌رسد. این سناریو پایهٔ همهٔ سناریوهای بعدی سوکت است. `D-113`

## 4. Description

بازیگر کلاینت موبایل Android است که از APISIX به socket-gateway-service می‌رسد. هر کاربر مجازی یک کاربر یکتای استخر است و یک اتصال Socket.IO نگه می‌دارد. ورود نمی‌زند و refresh نمی‌زند. `D-112`

واحد کار یک اتصال است: upgrade به WebSocket روی `/socket.io/`، دست‌دادن Engine.IO و CONNECT به namespace پیش‌فرض، `IDENTIFY` با `appState` برابر `foreground` به‌عنوان اولین رویداد کاربردی، و پس از `IDENTIFY_ACK`، `HEARTBEAT` با فاصلهٔ ثابت همان اتصال تا پایان اجرا. فاصله یک‌بار برای هر اتصال به‌صورت عدد صحیح یکنواخت در بازهٔ `[20, 30]` ثانیه انتخاب می‌شود؛ مثلاً کاربری که ۲۲ را بگیرد هر ۲۲ ثانیه یک `HEARTBEAT` می‌فرستد. پس ضربان کل سرور هم‌زمان نیست. رویداد کاربردی دیگری فرستاده نمی‌شود.

`IDENTIFY` فقط `appState` را می‌فرستد. `lastDeviceEventSeq`، `chatStatesUpdatedAfterMs` و `groupVersion` اختیاری‌اند و فرستاده نمی‌شوند؛ یعنی کاربر از صفر همگام می‌شود، مثل برنامه‌ای که تازه نصب شده است. با `foreground` نشست فعال است: `IDENTIFY` پیام NATS `presence.device.online` و هر `HEARTBEAT` پیام `presence.device.heartbeat` منتشر می‌کند.

SOURCE: socket-gateway-service — Architecture | commit 7a310f1 | §4.2

اگر اتصال زودتر از پایان اجرا بیفتد، افتادن ثبت می‌شود و همان کاربر مجازی پس از `RECONNECT_DELAY_SECONDS` دوباره وصل می‌شود. پس شمار اتصال باز تا پایان اجرا ثابت می‌ماند.

## 5. Preconditions

- محیط اجرا `qa` است. `D-102`
- استخر دست‌کم `PT_SOCKET_CONN_LOAD_001_VUS` کاربر دارد که access آن‌ها تا طول اجرا به‌علاوهٔ ۶۰ ثانیه معتبر است. پیش از اجرا `k6/pool.sh refresh` زده می‌شود. اگر کم باشد، اجرا پیش از بار رد می‌شود.
- کاربرهای استخر با `MOBILE_OS=Android` ساخته شده‌اند. سرویس سوکت فقط `X-Platform-Id` برابر `Android` یا `Web` را می‌پذیرد. `Q.SOCKET.009`
- روش رساندن access به APISIX در `SOCKET_AUTH_MODE` درست تنظیم شده است. `Q.SOCKET.007`
- هیچ اجرای دیگری هم‌زمان از همین کاربرهای استخر به سوکت وصل نیست. دو اتصال از یک دستگاه ورودی مسیریابی یکدیگر را جایگزین می‌کنند.
- `ratelimit` سرویس سوکت در qa بسته است. پس اینکه همهٔ کاربرهای مجازی از یک IP می‌آیند عدد بار را محدود نمی‌کند. `D-113`

## 6. Test Flow

1. آماده‌سازی، در init: بارگذار استخر کاربرهای معتبر را می‌خواند. کاربر مجازی `n` کاربر `n` را برمی‌دارد.
2. اتصال: `GET <SOCKET_URL>/socket.io/?EIO=4&transport=websocket` با access کاربر. پاسخ باید `101` باشد. سرور قاب open Engine.IO (`0{...}`) را می‌فرستد و کلاینت `40` می‌فرستد. سرور `40{"sid":...}` می‌دهد. زمان از شروع upgrade تا همین قاب، تأخیر اتصال است.
3. اولین رویداد: کلاینت `42["IDENTIFY",{"appState":"foreground"}]` را یک‌بار می‌فرستد. پاسخ روی کانال `message` با `event` برابر `IDENTIFY_ACK` و `status` برابر `success` است. `data.profile.id` همان `userId` کاربر استخر است و `data.devices` دستگاه جاری را ندارد. با رسیدن این پاسخ اتصال «برقرار» شمرده می‌شود.
4. پیام‌های خودکار پس از `IDENTIFY`: سرور پس از `IDENTIFY_ACK` بدون درخواست دیگر کلاینت `group:list:ack` و، اگر برای دستگاه رویداد ذخیره‌شده باشد، `DEVICE_EVENT_BATCH` را می‌فرستد. کلاینت تا `ACK_TIMEOUT_SECONDS` پس از `IDENTIFY_ACK` منتظر هر دو می‌ماند و رسیدن، تأخیر از فرستادن `IDENTIFY`، و تعداد رویدادهای دستگاه را ثبت می‌کند. اگر `hasMore` درست باشد، `DEVICE_SYNC_NEXT` فرستاده نمی‌شود؛ فقط برچسب `has_more` ثبت می‌شود.
5. نگه‌داشتن: فقط پس از `IDENTIFY_ACK`، هر `beat` ثانیه یک `42["HEARTBEAT"]` فرستاده می‌شود. پاسخ `HEARTBEAT_ACK` با `status` برابر `success` است. پاسخ‌ها به ترتیب فرستادن با heartbeatها جفت می‌شوند. ping Engine.IO سرور (`2`) با `3` جواب می‌گیرد.
6. پایان: در پایان steady، کلاینت `41` می‌فرستد و اتصال را می‌بندد. این بستن تمیز است و افتادن شمرده نمی‌شود.
7. افتادن: اگر اتصال پیش از پایان بسته شود، `socket_dropped` ثبت می‌شود، heartbeatهای بی‌پاسخ ناموفق‌اند، و کاربر مجازی پس از مکث دوباره از گام ۲ شروع می‌کند.

## 7. API / Operations

| ترتیب | بازیگر | عملیات | پروتکل | کلاس درخواست | نشانهٔ موفقیت | منبع |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | کلاینت موبایل از APISIX | upgrade روی `/socket.io/` با `EIO=4` و `transport=websocket` | WebSocket | access موبایل معتبر کاربر استخر | `101` و سپس قاب open Engine.IO | SOURCE: socket-gateway-service — Architecture \| commit 7a310f1 \| §4.1 و §4.2 |
| 2 | کلاینت | CONNECT به namespace `/` (`40`) | Socket.IO v4 | بدون payload | `40{"sid":...}` | SOURCE: socket-gateway-service — Architecture \| commit 7a310f1 \| §4.1 |
| 3 | کلاینت | `IDENTIFY`، یک‌بار و اولین رویداد | Socket.IO event | `{"appState":"foreground"}` | `IDENTIFY_ACK` با `status: success`، `profile.id` برابر کاربر و `devices` بدون دستگاه جاری | SOURCE: socket-gateway-service — Architecture \| commit 7a310f1 \| §4.2، §4.3 و §12.1 |
| 4 | سرور، خودکار پس از `IDENTIFY_ACK` | `group:list:ack` و `DEVICE_EVENT_BATCH` | Socket.IO event روی `message` | — | `group:list:ack` با `status: success` و `groups` آرایه برای هر `IDENTIFY` موفق؛ `DEVICE_EVENT_BATCH` فقط اگر رویداد ذخیره‌شده باشد | SOURCE: socket-gateway-service \| commit 7a310f1 \| internal/interfaces/socketio/identify/groups.go و internal/application/service/devicesync/service.go |
| 5 | کلاینت | `HEARTBEAT`، هر `beat` ثانیه پس از `IDENTIFY_ACK` | Socket.IO event | بدون payload | `HEARTBEAT_ACK` با `status: success` | SOURCE: socket-gateway-service — Architecture \| commit 7a310f1 \| §4.3، Session, presence & devices |
| 6 | سرور و کلاینت | ping و pong Engine.IO | Engine.IO v4 | — | کلاینت هر `2` را با `3` جواب می‌دهد | SOURCE: config.qa.yaml \| commit 7a310f1 \| socketio.ping_interval و ping_timeout |

## 8. Test Data

| موجودیت | حجم | کاردینالیتی | مبدأ مقدار | یکتا به‌ازای کاربر مجازی | پیش‌ساخته یا داخل تست |
| --- | --- | --- | --- | --- | --- |
| کاربر استخر | `PT_SOCKET_CONN_LOAD_001_VUS`، پیش‌فرض ۱۰۰۰ | یک اتصال باز برای هر کاربر | فایل استخر | بله | پیش‌ساخته با `PT.SOCKET.POOL.LOAD.001` |
| فاصلهٔ heartbeat | یکی برای هر اتصال | — | عدد صحیح تصادفی یکنواخت در `[HEARTBEAT_MIN_SECONDS, HEARTBEAT_MAX_SECONDS]` | بله | داخل تست |

## 9. Load Profile

| فیلد | مقدار |
| --- | --- |
| Workload model | closed — هر کاربر مجازی یک اتصال پایدار است. منبع: D-113 |
| Virtual users / concurrency | ۱۰۰۰ اتصال هم‌زمان. منبع: D-113 |
| Arrival rate | ۵ اتصال تازه در ثانیه در ramp. منبع: D-113 |
| Ramp-up | `VUS / CONNECT_RATE`، برای ۱۰۰۰ برابر ۲۰۰ ثانیه، خطی. منبع: D-113 |
| Steady state | ۶۰۰ ثانیه با همهٔ اتصال‌ها باز. منبع: D-113 |
| Ramp-down | بستن هم‌زمان همهٔ اتصال‌ها در پایان steady با `41` |
| Think time | فاصلهٔ heartbeat، ۲۰ تا ۳۰ ثانیه برای هر اتصال. منبع: درخواست تیم QA؛ زیر `expected_client_heartbeat` برابر ۳۰ ثانیه در config.qa.yaml |
| Data mix | not applicable — همهٔ کاربرها یک رفتار دارند |
| Stop condition | پایان steady، یا توقف خودکار وقتی نسبت اتصال ناموفق پس از ۶۰ ثانیه از ۱۰٪ بگذرد، یا وقتی تعداد قاب فرستاده‌شده از ۵۰۰ در ثانیه بگذرد. منبع: D-106 |

بار پیام روی سرور در steady برای ۱۰۰۰ اتصال حدود ۴۰ heartbeat در ثانیه است و بیشینهٔ آن، اگر همه ۲۰ ثانیه انتخاب کنند، ۵۰ در ثانیه.

## 10. Expected Behavior

### رفتار مستند محصول

- سرویس فقط Socket.IO v4 روی Engine.IO با transport برابر `websocket` دارد. پاسخ سرور همیشه روی رویداد `message` با پاکت `{event, status, data}` است.
- اتصال فقط از هدرهایی ساخته می‌شود که gateway بالادست پس از بررسی JWT می‌گذارد. هدر نامعتبر یا ناموجود اتصال را بی‌صدا قطع می‌کند.
- `IDENTIFY` اختیاری است ولی کلاینت پیش‌زمینه آن را اول می‌فرستد. `appState` خالی یا `foreground` نشست را فعال می‌کند و `background` غیرفعال. مقدار دیگر `BAD_REQUEST` می‌دهد و اتصال قطع می‌شود. پاسخ `IDENTIFY_ACK` شامل `profile{id}`، `config`، `devices` (شناسهٔ دستگاه‌های دیگر کاربر)، `messageStates` و `chatStates` است. پس از آن سرور ممکن است `group:list:ack` و `DEVICE_EVENT_BATCH` بفرستد.
- `HEARTBEAT` پاسخ `{}` دارد و TTL ورودی مسیریابی را تازه می‌کند. `conn_ttl` صد ثانیه و `expected_client_heartbeat` سی ثانیه است.
- محدودکنندهٔ نرخ در qa بسته است. اگر روشن باشد، رویدادی که از سقف بگذرد حذف می‌شود و سرور `rate_limit_exceeded` می‌فرستد؛ اسکریپت آن رویداد را ناموفق ثبت می‌کند. SOURCE: تیم QA \| 2026-12-22 \| ratelimit در qa بسته است

SOURCE: socket-gateway-service — Architecture | commit 7a310f1 | §4.1، §4.2، §4.3، §4.6؛ SOURCE: config.qa.yaml | commit 7a310f1 | routing.conn_ttl و routing.expected_client_heartbeat

### شرط قبولی این تست

- اتصال ناموفق است اگر upgrade برابر `101` نباشد، CONNECT تا `CONNECT_TIMEOUT_SECONDS` نرسد، سرور `44` بدهد، اتصال پیش از پاسخ `IDENTIFY` بسته شود، یا پاسخ آن درست نباشد.
- پاسخ `IDENTIFY` ناموفق است اگر تا `ACK_TIMEOUT_SECONDS` نرسد، به‌جایش خطا یا `rate_limit_exceeded` بیاید، یا `status` برابر `success` نباشد. اگر `profile.id` کاربر دیگری باشد یا دستگاه جاری در `devices` باشد، خطای صحت است.
- `group:list:ack` ناموفق است اگر تا `ACK_TIMEOUT_SECONDS` پس از `IDENTIFY_ACK` نرسد، `status` برابر `success` نباشد، `groups` آرایه نباشد، یا اتصال پیش از آن بسته شود.
- نرسیدن `DEVICE_EVENT_BATCH` خطا نیست. سرور آن را فقط وقتی می‌فرستد که برای دستگاه رویداد ذخیره‌شده باشد. سهم دریافت آن گزارش می‌شود و آستانه ندارد. `INTERNAL_SERVER_ERROR` در همان پنجره خطای خواندن رویداد دستگاه شمرده می‌شود.
- heartbeat ناموفق است اگر پاسخ تا `ACK_TIMEOUT_SECONDS` نرسد، `status` برابر `success` نباشد، برای آن `rate_limit_exceeded` بیاید، یا اتصال پیش از پاسخ بسته شود.
- اتصال افتاده است اگر اتصال برقرارشده پیش از پایان steady، بدون بستن کلاینت، بسته شود.
- رویدادهای `BAD_REQUEST`، `ACCESS_DENIED`، `NOT_FOUND`، `INTERNAL_SERVER_ERROR` و `auth:access-token:expired` در `socket_server_events` با برچسب `event` شمرده می‌شوند.

## 11. Performance Metrics

| شاخص | تعریف در این سناریو | پنجره |
| --- | --- | --- |
| Throughput | اتصال برقرارشده (`socket_established`)، `IDENTIFY` فرستاده‌شده و موفق (`socket_identify_sent`، `socket_identify_acked`)، `group:list:ack` و `DEVICE_EVENT_BATCH` دریافت‌شده (`socket_group_list_received`، `socket_device_batch_received`)، heartbeat فرستاده‌شده (`socket_heartbeats_sent`) | کل اجرا |
| Latency | تأخیر اتصال تا `40` (`socket_connect_latency`)، تأخیر `IDENTIFY` تا `IDENTIFY_ACK` (`socket_identify_latency`)، تأخیر `group:list:ack` و `DEVICE_EVENT_BATCH` از فرستادن `IDENTIFY` (`socket_group_list_latency`، `socket_device_batch_latency`)، تأخیر heartbeat تا ACK (`socket_heartbeat_latency`). p50، p95، p99، max | کل اجرا |
| Error rate | اتصال ناموفق (`socket_connect_failed`)، پاسخ `IDENTIFY` ناموفق (`socket_identify_failed`)، `group:list:ack` ناموفق (`socket_group_list_failed`)، سهم دریافت `DEVICE_EVENT_BATCH` (`socket_device_batch_rate`، فقط گزارش)، heartbeat ناموفق (`socket_heartbeat_failed`)، اتصال افتاده (`socket_dropped`) | کل اجرا |
| Saturation | not applicable — دسترسی اجراکننده به Redis و NATS سرویس سوکت تعریف نشده است. اشباع از داشبورد سرویس سوکت جدا خوانده می‌شود | — |

## 12. Success Criteria

- Throughput: اتصال برقرارشده ≥ ۹۹٪ VUS | پنجره: کل اجرا | منبع: D-113، D-106
- Latency p95: < 1000 ms برای اتصال، `IDENTIFY`، `group:list:ack` و heartbeat | پنجره: کل اجرا | منبع: D-106
- Latency p99: < 2000 ms برای اتصال، `IDENTIFY`، `group:list:ack` و heartbeat | پنجره: کل اجرا | منبع: D-106
- Error rate: < 1% برای اتصال، `IDENTIFY`، `group:list:ack`، heartbeat و افتادن | پنجره: کل اجرا | منبع: D-106
- Saturation: not applicable
- صحت زیر بار: `profile.id` در `IDENTIFY_ACK` همان کاربر است و دستگاه جاری در `devices` نیست (`correctness_failed` برابر ۰)

## 13. Dependencies

| وابستگی | نقش در مسیر | مرز |
| --- | --- | --- |
| APISIX | بررسی JWT و ساخت هدرهای `X-User-*` | داخل اندازه‌گیری |
| socket-gateway-service | تحت آزمون | داخل اندازه‌گیری |
| Redis مسیریابی و rate limit سرویس سوکت | ثبت اتصال، TTL، سطل نرخ، دستگاه‌های دیگر کاربر برای `IDENTIFY` | داخل اندازه‌گیری |
| message_state (gRPC) | `GetChatStates` در `IDENTIFY`، با بودجهٔ ۳ ثانیه و بازگشت به فهرست خالی | داخل اندازه‌گیری |
| device_event_store و group_messaging (gRPC) | `LoadBatch` و همگام‌سازی گروه پس از `IDENTIFY_ACK`، خارج از زمان پاسخ | داخل مسیر، بیرون از تأخیر اندازه‌گیری‌شده |
| NATS | `presence.device.online` پس از `IDENTIFY` و `presence.device.heartbeat` با هر `HEARTBEAT`، چون نشست در پیش‌زمینه است | داخل اندازه‌گیری |
| user-auth-service، signal-keys-service | ساخت کاربر | حذف شده؛ پیش‌ساخته در استخر |

## 14. Cleanup

| مورد | اقدام | در صورت شکست پاک‌سازی |
| --- | --- | --- |
| اتصال‌ها | در پایان با `41` و بستن WebSocket | سرور ورودی مسیریابی را پس از `conn_ttl` منقضی می‌کند |
| کاربر و توکن استخر | دست نمی‌خورد | — |

## 15. Implementation Notes

- اجرا: `k6/run.sh PT.SOCKET.CONN.LOAD.001`. پیش از آن `k6/pool.sh refresh` و `k6/pool.sh status`.
- اسکریپت: [`socket/scripts/connection/PT.SOCKET.CONN.LOAD.001.js`](../../scripts/connection/PT.SOCKET.CONN.LOAD.001.js). رفتار: [`k6/lib/socket/connection.js`](../../../k6/lib/socket/connection.js). قاب‌های Socket.IO: [`k6/lib/socket/engineio.js`](../../../k6/lib/socket/engineio.js). `D-101`
- k6 کلاینت Socket.IO ندارد. اسکریپت با `k6/ws` همان قاب‌های Engine.IO و Socket.IO v4 را می‌سازد و می‌خواند. ack callback فرستاده نمی‌شود، چون سرویس پاسخ را روی `message` می‌دهد.
- روش رساندن توکن با `SOCKET_AUTH_MODE` است: `bearer-header`، `query` با نام `SOCKET_TOKEN_QUERY_PARAM`، یا `direct-headers` برای اتصال مستقیم به سرویس بدون APISIX. حالت آخر اعتبار JWT را نمی‌سنجد و فقط برای عیب‌یابی qa است. `Q.SOCKET.007`
- `ACK_TIMEOUT_SECONDS` باید از کمینهٔ فاصلهٔ heartbeat کمتر باشد. اسکریپت در غیر این صورت پیش از بار رد می‌شود.
- اسکریپت `auth:access-token:resume` نمی‌فرستد. توکن کاربر استخر باید تا پایان اجرا معتبر باشد و بارگذار همین را می‌سنجد.
- برچسب `heartbeat_s` روی متریک heartbeat فاصلهٔ همان اتصال است.
- گزارش اجرا روی خروجی استاندارد و در `k6-results/PT.SOCKET.CONN.LOAD.001.report.txt` است. برای هر اجرا شمار `IDENTIFY` فرستاده‌شده، `IDENTIFY_ACK` موفق، `group:list:ack` و `DEVICE_EVENT_BATCH` دریافت‌شده، درصد و تأخیر هر کدام را دارد. خلاصهٔ خام k6 در `k6-results/PT.SOCKET.CONN.LOAD.001.json` است.
- `IDENTIFY_ACK` در qa به کلاینت `heartbeatIntervalMilliSeconds` برابر ۱۵۰۰۰ را می‌گوید. این سناریو به درخواست تیم QA بازهٔ ۲۰ تا ۳۰ ثانیه را نگه می‌دارد که زیر `expected_client_heartbeat` سی ثانیه است. SOURCE: config.qa.yaml \| commit 7a310f1 \| identify.heartbeat_interval_ms
- `GET_MY_FULL_DEVICES` در این سناریو فرستاده نمی‌شود.

## تاریخچه

| تاریخ | ارجاع | شرح |
| --- | --- | --- |
| 2026-12-21 | D-113 | ثبت اولیه و اسکریپت k6 |
| 2026-12-22 | D-113 | `IDENTIFY` با `appState: foreground` اولین رویداد شد؛ `GET_MY_FULL_DEVICES` حذف شد؛ نرخ اتصال ۲ در ثانیه برای سقف IP `IDENTIFY` |
| 2026-12-22 | D-113 | ratelimit در qa بسته است؛ نرخ اتصال به ۵ در ثانیه برگشت |
| 2026-12-22 | D-113 | سنجش و گزارش `group:list:ack` و `DEVICE_EVENT_BATCH` پس از هر `IDENTIFY` |
