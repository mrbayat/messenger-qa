#!/usr/bin/env bash
# استخر کاربر سوکت. کاربر واقعی qa را یک‌بار می‌سازد و نگه می‌دارد تا تست سوکت بدون ورود وصل شود.
#
#   k6/pool.sh grow <هدف>   استخر را به <هدف> کاربر می‌رساند؛ فقط کمبود را وارد می‌کند (PT.SOCKET.POOL.LOAD.001)
#   k6/pool.sh refresh      توکن کاربرهای نزدیک به انقضا را تازه می‌کند (PT.SOCKET.POOL.LOAD.002)
#   k6/pool.sh status       وضعیت استخر بدون تماس با gateway
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

usage() {
  echo "استفاده: k6/pool.sh grow <تعداد هدف> | refresh | status" >&2
  exit 2
}

[[ $# -ge 1 ]] || usage
command="$1"

env_file="${ENV_FILE:-$root/.env}"
if [[ ! -f "$env_file" ]]; then
  echo "فایل $env_file نیست. از .env.example کپی کنید و مقدارهای خالی را پر کنید." >&2
  exit 2
fi
set -a
# shellcheck disable=SC1090
source "$env_file"
set +a

pool_file="${SOCKET_POOL_FILE:?SOCKET_POOL_FILE خالی است}"
[[ "$pool_file" = /* ]] || pool_file="$root/$pool_file"
export SOCKET_POOL_FILE="$pool_file"
mkdir -p "$(dirname "$pool_file")"
chmod 700 "$(dirname "$pool_file")"

summary="${SUMMARY_DIR:-k6-results}"
mkdir -p "$summary"
export SUMMARY_DIR="$summary"
k6_bin="${K6_BIN:-k6}"

run_k6() {
  local id="$1" console="$2"
  local script="socket/scripts/user-pool/${id}.js"
  rm -f "$console"
  export K6_SCENARIO_ID="$id"
  set +e
  "$k6_bin" run --include-system-env-vars --console-output "$console" "$script"
  local status=$?
  set -e
  return "$status"
}

# فایل console توکن زنده دارد. فقط وقتی ادغام انجام شده پاک می‌شود؛ وگرنه برای ادغام دستی می‌ماند.
keep_console() {
  local console="$1" merge_status="$2"
  if [[ "$merge_status" -eq 0 || "$merge_status" -eq 3 ]]; then
    rm -f "$console"
  else
    chmod 600 "$console" 2>/dev/null || true
    echo "ادغام انجام نشد. $console برای ادغام دستی با k6/pool.py merge مانده است" >&2
  fi
}

python3 k6/pool.py init

case "$command" in
  status)
    python3 k6/pool.py status
    ;;

  grow)
    [[ $# -eq 2 && "$2" =~ ^[0-9]+$ && "$2" -ge 1 ]] || usage
    read -r start count < <(python3 k6/pool.py plan-grow --target "$2")
    if [[ "$count" -eq 0 ]]; then
      echo "استخر همین حالا حداقل $2 کاربر دارد. ورودی زده نشد."
      python3 k6/pool.py status
      exit 0
    fi
    echo "ساخت $count کاربر تازه از شاخص $start" >&2
    export SOCKET_POOL_START="$start" SOCKET_POOL_COUNT="$count"
    console="$summary/PT.SOCKET.POOL.LOAD.001.console.log"
    k6_status=0
    run_k6 PT.SOCKET.POOL.LOAD.001 "$console" || k6_status=$?
    # کاربرهای ساخته‌شده حتی وقتی k6 رد شده یا قطع شده ادغام می‌شوند، وگرنه ورودشان گم می‌شود.
    merge_status=0
    python3 k6/pool.py merge --mode grow --console "$console" --start "$start" --count "$count" || merge_status=$?
    keep_console "$console" "$merge_status"
    python3 k6/pool.py status
    [[ "$k6_status" -eq 0 ]] || exit "$k6_status"
    exit "$merge_status"
    ;;

  refresh)
    [[ $# -eq 1 ]] || usage
    plan="$(dirname "$pool_file")/refresh-plan.json"
    count="$(python3 k6/pool.py plan-refresh --out "$plan")"
    if [[ "$count" -eq 0 ]]; then
      rm -f "$plan"
      echo "هیچ کاربری به تازه‌سازی نیاز ندارد."
      python3 k6/pool.py status
      exit 0
    fi
    echo "تازه‌سازی $count کاربر" >&2
    export SOCKET_POOL_REFRESH_PLAN="$plan"
    console="$summary/PT.SOCKET.POOL.LOAD.002.console.log"
    k6_status=0
    run_k6 PT.SOCKET.POOL.LOAD.002 "$console" || k6_status=$?
    merge_status=0
    python3 k6/pool.py merge --mode refresh --console "$console" --count "$count" || merge_status=$?
    keep_console "$console" "$merge_status"
    rm -f "$plan"
    python3 k6/pool.py status
    [[ "$k6_status" -eq 0 ]] || exit "$k6_status"
    exit "$merge_status"
    ;;

  *)
    usage
    ;;
esac
