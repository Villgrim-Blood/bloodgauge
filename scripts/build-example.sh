#!/usr/bin/env bash
# Separate source checkout, home/cache and output binary for each pinned version.
set -euo pipefail
root="$(cd -- "$(dirname -- "$0")/.." && pwd)"
ver="0.0.30"
if [[ $# -gt 1 ]]; then echo 'Usage: bash scripts/build-example.sh [VERSION]' >&2; exit 2; fi
if [[ $# == 1 ]]; then ver="$1"; fi
case "$ver" in 0.0.29|0.0.30) ;; *) echo 'Supported pinned versions: 0.0.29, 0.0.30' >&2;exit 2;; esac
blood="$root/.toolchain/blood-$ver/blood"
[[ -x "$blood" ]] || { echo 'Run scripts/bootstrap-linux.sh for this version first.' >&2; exit 2; }
project="$root/build/histogram-$ver"
example="$root/examples/histogram"
out="$example/blood-histogram-$ver"
manifest="$example/manifest-$ver.json"
for p in "$project" "$out" "$manifest"; do [[ ! -e "$p" && ! -L "$p" ]] || { echo 'Build output already exists; use a clean extraction.' >&2; exit 2; }; done
mkdir -p "$root/build" "$root/.lab/home-$ver" "$root/.lab/cache-$ver"
mkdir "$project"
export HOME="$root/.lab/home-$ver" XDG_CACHE_HOME="$root/.lab/cache-$ver"
version="$("$blood" --version)"
[[ "$version" == "blood $ver "* || "$version" == "blood $ver" ]] || { echo 'Wrong Blood version' >&2; exit 2; }
compiler=clang
if [[ -v BLOOD_CC ]]; then compiler="$BLOOD_CC"; fi
cc_version="$("$compiler" --version | sed -n '1p')"
cp -- "$example/blood/main.blood" "$example/blood/package.blood" "$project/"
cd "$project"
"$blood" check
"$blood" lint
"$blood" test --engine vm
"$blood" test
"$blood" build --release --opt 2 -o "$out"
cd "$root"
if [[ ! -e build/measure ]]; then cc -O2 -Wall -Wextra -Werror -o build/measure native/measure.c; fi
compiler_sha="$(sha256sum "$blood" | cut -d' ' -f1)"
cd "$example"
node - "$ver" "$cc_version" "$compiler_sha" <<'JS'
const fs=require('node:fs');const [ver,cc,compilerSha]=process.argv.slice(2);
const m=JSON.parse(fs.readFileSync('manifest.template.json','utf8'));
m.engines[0].version=ver;
m.engines[0].argv=['./blood-histogram-'+ver];
m.engines[0].build='blood build --release --opt 2; '+cc+'; compiler_sha256='+compilerSha;
m.engines[1].version=process.version;
fs.writeFileSync('manifest-'+ver+'.json',JSON.stringify(m,null,2)+'\n',{flag:'wx'});
JS
printf 'Built Blood %s example and manifest.\n' "$ver"
