#!/usr/bin/env python3
"""نمونه‌گیر اشباع. کنار k6 هر SATURATION_INTERVAL_SECONDS یک‌بار می‌خواند."""

import os
import signal
import socket
import subprocess
import time
import urllib.parse

stop = False
breaches = []


def handle_stop(signum, frame):
    global stop
    stop = True


signal.signal(signal.SIGTERM, handle_stop)
signal.signal(signal.SIGINT, handle_stop)


def need(name):
    value = os.environ.get(name, "")
    if value == "":
        raise SystemExit(f"متغیر {name} برای اشباع این سناریو خالی است")
    return value


def pg_count(url, sql):
    result = subprocess.run(
        ["psql", url, "-tAc", sql],
        check=False,
        capture_output=True,
        text=True,
    )
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip() or "psql ناموفق بود")
    return int(result.stdout.strip() or "0")


def redis_clients(url):
    parsed = urllib.parse.urlparse(url)
    host = parsed.hostname or "127.0.0.1"
    port = parsed.port or 6379
    password = urllib.parse.unquote(parsed.password) if parsed.password else ""
    db = (parsed.path or "/0").lstrip("/") or "0"
    sock = socket.create_connection((host, port), timeout=5)
    try:
        def command(parts):
            payload = f"*{len(parts)}\r\n" + "".join(
                f"${len(part.encode())}\r\n{part}\r\n" for part in parts
            )
            sock.sendall(payload.encode())
            header = b""
            while not header.endswith(b"\r\n"):
                chunk = sock.recv(1)
                if not chunk:
                    break
                header += chunk
            if header.startswith(b"-"):
                raise RuntimeError(header.decode(errors="replace").strip())
            if header.startswith(b"$"):
                size = int(header[1:].strip())
                body = b""
                while len(body) < size + 2:
                    body += sock.recv(size + 2 - len(body))
                return body[:size].decode()
            return header.decode(errors="replace").strip()

        if password:
            command(["AUTH", password])
        if db != "0":
            command(["SELECT", db])
        text = command(["INFO", "clients"])
    finally:
        sock.close()
    for line in text.splitlines():
        if line.startswith("connected_clients:"):
            return int(line.split(":", 1)[1])
    raise RuntimeError("connected_clients در INFO clients نبود")


CHECKS = {
    "uas_primary": lambda: ("user-auth primary", pg_count(need("UAS_PG_PRIMARY_URL"), "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND backend_type = 'client backend'"), int(need("UAS_PG_PRIMARY_MAX"))),
    "uas_replica": lambda: ("user-auth replica", pg_count(need("UAS_PG_REPLICA_URL"), "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND backend_type = 'client backend'"), int(need("UAS_PG_REPLICA_MAX"))),
    "uas_redis": lambda: ("user-auth redis", redis_clients(need("UAS_REDIS_URL")), int(need("UAS_REDIS_MAX"))),
    "uas_lock": lambda: ("user-auth lock", pg_count(need("UAS_PG_PRIMARY_URL"), "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"), int(need("UAS_LOCK_MAX"))),
    "sks_primary": lambda: ("signal-keys primary", pg_count(need("SKS_PG_PRIMARY_URL"), "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND backend_type = 'client backend'"), int(need("SKS_PG_PRIMARY_MAX"))),
    "sks_replica": lambda: ("signal-keys replica", pg_count(need("SKS_PG_REPLICA_URL"), "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND backend_type = 'client backend'"), int(need("SKS_PG_REPLICA_MAX"))),
    "sks_redis": lambda: ("signal-keys redis", redis_clients(need("SKS_REDIS_URL")), int(need("SKS_REDIS_MAX"))),
    "mns_primary": lambda: ("messenger-notification primary", pg_count(need("MNS_PG_PRIMARY_URL"), "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND backend_type = 'client backend'"), int(need("MNS_PG_PRIMARY_MAX"))),
    "mns_replica": lambda: ("messenger-notification replica", pg_count(need("MNS_PG_REPLICA_URL"), "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND backend_type = 'client backend'"), int(need("MNS_PG_REPLICA_MAX"))),
    "mns_redis": lambda: ("messenger-notification redis", redis_clients(need("MNS_REDIS_URL")), int(need("MNS_REDIS_MAX"))),
    "uac_primary": lambda: ("user-account primary", pg_count(need("UAC_PG_PRIMARY_URL"), "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND backend_type = 'client backend'"), int(need("UAC_PG_PRIMARY_MAX"))),
    "uac_replica": lambda: ("user-account replica", pg_count(need("UAC_PG_REPLICA_URL"), "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND backend_type = 'client backend'"), int(need("UAC_PG_REPLICA_MAX"))),
    "uac_redis": lambda: ("user-account redis", redis_clients(need("UAC_REDIS_URL")), int(need("UAC_REDIS_MAX"))),
    "mav_replica": lambda: ("messenger-app-version replica", pg_count(need("MAV_REPLICA_PG_URL"), "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND backend_type = 'client backend'"), int(need("MAV_REPLICA_PG_MAX"))),
    "mav_redis": lambda: ("messenger-app-version redis", redis_clients(need("MAV_REDIS_URL")), int(need("MAV_REDIS_MAX"))),
    "mac_replica": lambda: ("messenger-app-config replica", pg_count(need("MAC_PG_REPLICA_URL"), "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND backend_type = 'client backend'"), int(need("MAC_PG_REPLICA_MAX"))),
    "mac_redis": lambda: ("messenger-app-config redis", redis_clients(need("MAC_REDIS_URL")), int(need("MAC_REDIS_MAX"))),
}


def selected(scenario):
    key = scenario.replace(".", "_") + "_SATURATION"
    raw = need(key)
    if raw == "none":
        return []
    names = [item.strip() for item in raw.split(",") if item.strip()]
    unknown = [item for item in names if item not in CHECKS]
    if unknown:
        raise SystemExit(f"اشباع ناشناخته: {', '.join(unknown)}")
    return names


def main():
    scenario = need("K6_SCENARIO_ID")
    names = selected(scenario)
    summary = os.environ.get("SUMMARY_DIR", "k6-results")
    os.makedirs(summary, exist_ok=True)
    path = os.path.join(summary, f"{scenario}.saturation.txt")
    if not names:
        with open(path, "a", encoding="utf-8") as handle:
            handle.write("saturation none\n")
        while not stop:
            time.sleep(1)
        return
    interval = int(need("SATURATION_INTERVAL_SECONDS"))
    while not stop:
        for name in names:
            try:
                label, value, limit = CHECKS[name]()
            except Exception as exc:
                breaches.append(f"{name}: {exc}")
                continue
            line = f"{time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())} {label} {value} <= {limit}"
            with open(path, "a", encoding="utf-8") as handle:
                handle.write(line + "\n")
            if value > limit:
                breaches.append(line)
        for _ in range(interval):
            if stop:
                break
            time.sleep(1)
    if breaches:
        raise SystemExit("اشباع از آستانه گذشت:\n" + "\n".join(breaches))


if __name__ == "__main__":
    main()
