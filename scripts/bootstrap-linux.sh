#!/usr/bin/env bash
# Local-only pinned toolchain installer. No global settings or auto-updates.
set -euo pipefail
root="$(cd -- "$(dirname -- "$0")/.." && pwd)"
ver=0.0.30
if [[ $# -ge 1 && "$1" == "--version" ]]; then [[ $# -ge 2 ]] || exit 2; ver="$2"; shift 2; fi
case "$ver" in
  0.0.30) sha=634709a5df3dcea0b6922ad6d48c426cfe92987f1457c4a13e678ab4915cf1ab ;;
  0.0.29) sha=9b79537d6096747979ea1d63d92a14aacd4a041ab8e1b4c6e8e74329ab421083 ;;
  *) echo 'Supported pinned versions: 0.0.29, 0.0.30' >&2; exit 2 ;;
esac
[[ "$(uname -s)" == Linux && "$(uname -m)" == x86_64 ]] || { echo 'Pinned bootstrap supports Linux x86_64 only.' >&2; exit 2; }
if [[ $# -gt 1 ]]; then echo 'Usage: bash scripts/bootstrap-linux.sh [--version VERSION] [official-release-archive]' >&2; exit 2; fi
dest="$root/.toolchain/blood-$ver"
if [[ -e "$dest" || -L "$dest" ]]; then echo 'Toolchain directory already exists. No files modified.' >&2; exit 2; fi
mkdir -p "$root/.toolchain"
tmp="$(mktemp -d "$root/.toolchain/staging.XXXXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
url="https://github.com/anomalyco/blood/releases/download/v$ver/blood-$ver-linux-x86_64.tar.gz"
if [[ $# == 1 ]]; then
 cp -- "$1" "$tmp/blood.tar.gz"
else
 curl --fail --location --silent --show-error --proto '=https' --proto-redir '=https' --tlsv1.2 --connect-timeout 15 --max-time 180 "$url" --output "$tmp/blood.tar.gz"
fi
printf '%s  %s\n' "$sha" "$tmp/blood.tar.gz" | sha256sum -c -
mkdir -p "$tmp/bin" "$tmp/home" "$tmp/cache"
tar -xzf "$tmp/blood.tar.gz" -C "$tmp/bin" --no-same-owner --no-same-permissions
version="$(HOME="$tmp/home" XDG_CACHE_HOME="$tmp/cache" "$tmp/bin/blood" --version)"
[[ "$version" == "blood $ver "* || "$version" == "blood $ver" ]] || { echo 'Version mismatch' >&2; exit 2; }
[[ ! -e "$dest" && ! -L "$dest" ]] || { echo 'Toolchain path appeared during staging; refusing overwrite.' >&2; exit 2; }
mv -T "$tmp/bin" "$dest"
printf 'Verified and staged Blood %s locally.\n' "$ver"
