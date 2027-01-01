#!/usr/bin/env bash
# Verified on Linux x86-64. Run in a fresh source extraction.
set -euo pipefail
root="$(cd -- "$(dirname -- "$0")/.." && pwd)"
ver=0.0.30
if [[ $# -ge 1 && "$1" == "--version" ]]; then [[ $# -ge 2 ]] || exit 2; ver="$2"; shift 2; fi
case "$ver" in 0.0.29|0.0.30) ;; *) echo 'Supported versions: 0.0.29, 0.0.30' >&2; exit 2;; esac
if [[ $# -gt 1 ]]; then echo 'Usage: bash scripts/verify.sh [--version VERSION] [official-release-archive]' >&2;exit 2;fi
[[ "$(uname -s)" == Linux && "$(uname -m)" == x86_64 ]] || { echo 'Verified setup supports Linux x86_64.' >&2; exit 2; }
command -v node >/dev/null; command -v python3 >/dev/null; command -v cc >/dev/null
archive=""
if [[ $# == 1 ]]; then archive="$(realpath "$1")"; fi
cd "$root"
node --test tests/core.test.cjs tests/runner.test.cjs
PYTHONDONTWRITEBYTECODE=1 python3 scripts/check-fixtures.py
if [[ -n "$archive" ]]; then bash scripts/bootstrap-linux.sh --version "$ver" "$archive"; else bash scripts/bootstrap-linux.sh --version "$ver"; fi
bash scripts/build-example.sh "$ver"
node bloodgauge.cjs validate "examples/histogram/manifest-$ver.json"
node bloodgauge.cjs run "examples/histogram/manifest-$ver.json" "build/verified-$ver.report.json" --execute-trusted --rss-launcher ../../build/measure > /dev/null
node bloodgauge.cjs verify "build/verified-$ver.report.json"
node bloodgauge.cjs replay "examples/histogram/manifest-$ver.json" tiny blood --execute-trusted --rss-launcher ../../build/measure >/dev/null
printf 'Verified full workflow and report at build/verified-%s.report.json\n' "$ver"
