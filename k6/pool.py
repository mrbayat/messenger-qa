"""استخر کاربر سوکت: فایل محلی کاربرهای واقعی qa که تست‌های سوکت بدون ورود از آن می‌خوانند.

k6 فایل نمی‌نویسد. اسکریپت‌های PT.SOCKET.POOL.* هر کاربر ساخته‌شده یا تازه‌شده را
با نشانهٔ SOCKET_POOL_RECORD: روی console می‌نویسند و این فایل آن خط‌ها را ادغام می‌کند.
قاعدهٔ انتخاب کاربر برای تازه‌سازی فقط همین‌جاست.

فرمان‌ها را k6/pool.sh صدا می‌زند:
  init                          ساخت فایل خالی یا بررسی پایهٔ شماره
  plan-grow --target N          چاپ «START COUNT» برای رساندن استخر به N
  plan-refresh --out FILE       نوشتن کاربرهای نیازمند تازه‌سازی و چاپ تعداد
  merge --mode grow|refresh --console FILE [--start S --count C]
  status
"""

import argparse
import base64
import datetime
import fcntl
import json
import os
import re
import sys
import time

VERSION = 1
MARK = re.compile(r"SOCKET_POOL_RECORD:([A-Za-z0-9_-]+)")
GROW_FIELDS = (
    "index", "phone", "userId", "deviceId", "accessToken", "refreshToken",
    "accessExpiresAt", "refreshExpiresAt", "displayName", "pushToken",
    "pushPlatform", "os", "registrationId", "opkCount", "createdAt", "refreshedAt",
)
REFRESH_FIELDS = ("index", "accessToken", "refreshToken", "accessExpiresAt", "refreshExpiresAt", "refreshedAt")


def fail(message, code=2):
    print(message, file=sys.stderr)
    sys.exit(code)


def need(name):
    value = os.environ.get(name, "")
    if value == "":
        fail(f"متغیر محیطی {name} خالی است")
    return value


def need_int(name):
    value = need(name)
    if not re.fullmatch(r"-?\d+", value):
        fail(f"متغیر محیطی {name} باید عدد صحیح باشد")
    return int(value)


def pool_path():
    return need("SOCKET_POOL_FILE")


def now():
    return int(time.time())


def iso_now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")


class Locked:
    """قفل انحصاری کنار فایل استخر تا دو اجرای pool.sh همزمان فایل را خراب نکنند."""

    def __enter__(self):
        path = pool_path() + ".lock"
        os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
        self.handle = open(path, "w")
        try:
            fcntl.flock(self.handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            fail("اجرای دیگری از استخر همین حالا فایل را در دست دارد")
        return self

    def __exit__(self, *exc):
        fcntl.flock(self.handle, fcntl.LOCK_UN)
        self.handle.close()


def load():
    path = pool_path()
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as handle:
        pool = json.load(handle)
    if pool.get("version") != VERSION or not isinstance(pool.get("users"), list):
        fail(f"{path} نسخهٔ {VERSION} استخر نیست")
    return pool


def save(pool):
    path = pool_path()
    pool["updatedAt"] = iso_now()
    pool["users"].sort(key=lambda user: user["index"])
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as handle:
        json.dump(pool, handle, ensure_ascii=False, indent=1)
        handle.write("\n")
    if os.path.exists(path):
        os.replace(path, path + ".bak")
    os.replace(tmp, path)
    os.chmod(path, 0o600)


def checked_pool():
    pool = load()
    if pool is None:
        fail("فایل استخر نیست. اول k6/pool.sh grow <تعداد> را اجرا کنید")
    base = need_int("SOCKET_POOL_PHONE_BASE")
    if pool["phoneBase"] != base:
        fail(
            f"SOCKET_POOL_PHONE_BASE برابر {base} است ولی استخر با {pool['phoneBase']} ساخته شده. "
            "عوض کردن پایه شماره‌ها را جابه‌جا می‌کند؛ برای استخر تازه SOCKET_POOL_FILE دیگری بدهید"
        )
    return pool


def cmd_init(_args):
    with Locked():
        if load() is None:
            base = need_int("SOCKET_POOL_PHONE_BASE")
            save({"version": VERSION, "phoneBase": base, "nextIndex": 0, "createdAt": iso_now(), "users": []})
            print(f"استخر تازه در {pool_path()} ساخته شد", file=sys.stderr)
        checked_pool()


def cmd_plan_grow(args):
    pool = checked_pool()
    have = len(pool["users"])
    count = max(0, args.target - have)
    print(f"{pool['nextIndex']} {count}")


def needs_refresh(user, margin, moment):
    return user["accessExpiresAt"] - moment < margin and user["refreshExpiresAt"] > moment


def cmd_plan_refresh(args):
    pool = checked_pool()
    margin = need_int("SOCKET_POOL_REFRESH_MARGIN_SECONDS")
    moment = now()
    chosen = [
        {"index": u["index"], "userId": u["userId"], "deviceId": u["deviceId"], "refreshToken": u["refreshToken"]}
        for u in pool["users"]
        if needs_refresh(u, margin, moment)
    ]
    with open(args.out, "w", encoding="utf-8") as handle:
        json.dump(chosen, handle)
    os.chmod(args.out, 0o600)
    print(len(chosen))


def records(console_path):
    if not os.path.exists(console_path):
        return []
    found = []
    with open(console_path, encoding="utf-8", errors="replace") as handle:
        for line in handle:
            match = MARK.search(line)
            if not match:
                continue
            raw = match.group(1)
            raw += "=" * (-len(raw) % 4)
            try:
                found.append(json.loads(base64.urlsafe_b64decode(raw).decode("utf-8")))
            except (ValueError, UnicodeDecodeError):
                print(f"خط خراب در {console_path} نادیده گرفته شد", file=sys.stderr)
    return found


def cmd_merge(args):
    with Locked():
        pool = checked_pool()
        by_index = {user["index"]: user for user in pool["users"]}
        found = records(args.console)
        if args.mode == "grow":
            if args.start is None or args.count is None:
                fail("merge grow به --start و --count نیاز دارد")
            added = 0
            for record in found:
                user = {key: record.get(key) for key in GROW_FIELDS}
                if not (args.start <= user["index"] < args.start + args.count):
                    fail(f"رکورد با شاخص {user['index']} بیرون از بازهٔ همین اجراست")
                if user["index"] not in by_index:
                    added += 1
                by_index[user["index"]] = user
            # همهٔ شاخص‌های این اجرا مصرف‌شده حساب می‌شوند، حتی اگر ورودشان شکست خورده باشد.
            pool["nextIndex"] = max(pool["nextIndex"], args.start + args.count)
            pool["users"] = list(by_index.values())
            save(pool)
            print(f"{added} کاربر از {args.count} درخواست‌شده به استخر اضافه شد. اندازهٔ استخر: {len(pool['users'])}")
            if added < args.count:
                print(
                    f"{args.count - added} کاربر ساخته نشد. دوباره k6/pool.sh grow را با همان هدف اجرا کنید تا کمبود پر شود",
                    file=sys.stderr,
                )
                return 3
        else:
            updated = 0
            for record in found:
                index = record.get("index")
                if index not in by_index:
                    fail(f"رکورد تازه‌سازی برای شاخص ناشناس {index}")
                for key in REFRESH_FIELDS:
                    by_index[index][key] = record.get(key)
                updated += 1
            pool["users"] = list(by_index.values())
            save(pool)
            planned = args.count if args.count is not None else updated
            print(f"{updated} کاربر از {planned} تازه شد")
            if updated < planned:
                return 3
    return 0


def cmd_status(_args):
    pool = checked_pool()
    moment = now()
    margin = need_int("SOCKET_POOL_REFRESH_MARGIN_SECONDS")
    valid = need_int("SOCKET_POOL_MIN_VALID_SECONDS")
    users = pool["users"]
    usable = sum(1 for u in users if u["accessExpiresAt"] > moment + valid)
    refreshable = sum(1 for u in users if needs_refresh(u, margin, moment))
    dead = sum(1 for u in users if u["refreshExpiresAt"] <= moment)
    print(f"فایل: {pool_path()}")
    print(f"پایهٔ شماره: {pool['phoneBase']}  شاخص بعدی: {pool['nextIndex']}  به‌روزرسانی: {pool.get('updatedAt', '-')}")
    print(f"کاربر: {len(users)}")
    print(f"قابل استفاده برای سوکت (access تا {valid} ثانیهٔ دیگر معتبر): {usable}")
    print(f"نیازمند تازه‌سازی (کمتر از {margin} ثانیه مانده): {refreshable}")
    print(f"refresh منقضی، فقط با ورود دوباره برمی‌گردد: {dead}")
    if users:
        soonest = min(u["accessExpiresAt"] for u in users)
        print(f"زودترین انقضای access: {datetime.datetime.fromtimestamp(soonest, datetime.timezone.utc).isoformat()}")
    return 0


def main():
    parser = argparse.ArgumentParser(description="استخر کاربر سوکت")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("init")
    grow = sub.add_parser("plan-grow")
    grow.add_argument("--target", type=int, required=True)
    refresh = sub.add_parser("plan-refresh")
    refresh.add_argument("--out", required=True)
    merge = sub.add_parser("merge")
    merge.add_argument("--mode", choices=["grow", "refresh"], required=True)
    merge.add_argument("--console", required=True)
    merge.add_argument("--start", type=int)
    merge.add_argument("--count", type=int)
    sub.add_parser("status")
    args = parser.parse_args()
    if getattr(args, "target", 1) < 1:
        fail("هدف استخر باید حداقل ۱ باشد")
    handlers = {
        "init": cmd_init,
        "plan-grow": cmd_plan_grow,
        "plan-refresh": cmd_plan_refresh,
        "merge": cmd_merge,
        "status": cmd_status,
    }
    sys.exit(handlers[args.command](args) or 0)


if __name__ == "__main__":
    main()
