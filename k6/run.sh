#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

if [[ $# -lt 1 ]]; then
  echo "استفاده: k6/run.sh PT.UAS.OTP.LOAD.001" >&2
  exit 2
fi

scenario="$1"
env_file="${ENV_FILE:-$root/.env}"
if [[ ! -f "$env_file" ]]; then
  echo "فایل $env_file نیست. از .env.example کپی کنید و مقدارهای خالی را پر کنید." >&2
  exit 2
fi

set -a
# shellcheck disable=SC1090
source "$env_file"
set +a

export K6_SCENARIO_ID="$scenario"
# open() در k6 مسیر نسبی را از محل اسکریپت می‌خواند؛ فایل استخر نسبت به ریشهٔ مخزن مطلق می‌شود.
if [[ -n "${SOCKET_POOL_FILE:-}" && "$SOCKET_POOL_FILE" != /* ]]; then
  export SOCKET_POOL_FILE="$root/$SOCKET_POOL_FILE"
fi
summary="${SUMMARY_DIR:-k6-results}"
mkdir -p "$summary"

saturation_enabled="${SATURATION_ENABLED:-true}"
case "$saturation_enabled" in
  true|false) ;;
  *)
    echo "SATURATION_ENABLED باید true یا false باشد" >&2
    exit 2
    ;;
esac

# اسکریپت‌های سرویس زیر services/ و اسکریپت‌های سوکت زیر socket/ هستند.
script="$(find services socket -path '*/scripts/*' -name "${scenario}.js" -print -quit)"
if [[ -z "$script" ]]; then
  echo "اسکریپت ${scenario} پیدا نشد" >&2
  exit 2
fi

sampler=""
if [[ "$saturation_enabled" == "true" ]]; then
  python3 k6/saturation.py &
  sampler=$!
  trap 'kill "$sampler" 2>/dev/null || true' EXIT

  if ! kill -0 "$sampler" 2>/dev/null; then
    wait "$sampler"
    exit $?
  fi
  sleep 1
  if ! kill -0 "$sampler" 2>/dev/null; then
    wait "$sampler"
    exit $?
  fi
else
  echo "نمونه‌گیر اشباع خاموش است؛ نتیجه فقط از k6 است" >&2
fi

set +e
k6 run --include-system-env-vars "$script"
k6_status=$?
set -e

sampler_status=0
if [[ -n "$sampler" ]]; then
  kill "$sampler" 2>/dev/null || true
  set +e
  wait "$sampler"
  sampler_status=$?
  set -e
  trap - EXIT
fi

if [[ "$k6_status" -ne 0 ]]; then
  exit "$k6_status"
fi
exit "$sampler_status"
