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
summary="${SUMMARY_DIR:-k6-results}"
mkdir -p "$summary"

script="$(find services -path '*/scripts/*' -name "${scenario}.js" -print -quit)"
if [[ -z "$script" ]]; then
  echo "اسکریپت ${scenario} پیدا نشد" >&2
  exit 2
fi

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

set +e
k6 run --include-system-env-vars "$script"
k6_status=$?
set -e

kill "$sampler" 2>/dev/null || true
set +e
wait "$sampler"
sampler_status=$?
set -e
trap - EXIT

if [[ "$k6_status" -ne 0 ]]; then
  exit "$k6_status"
fi
if [[ "$sampler_status" -ne 0 ]]; then
  exit "$sampler_status"
fi
exit 0
