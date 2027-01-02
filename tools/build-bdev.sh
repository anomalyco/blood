#!/bin/sh
# tools/build-bdev.sh <blood-bin> <src-dir> <db-dir> <out-bin> [repo-root]
# tools/build-bdev.sh --check [repo-root]
# Stage the minimal bdev workspace from a checkout and build blood-dev with
# <blood-bin> (--dev), or verify that every required member manifest exists.
# Shared by .github/actions/build-bdev and tools/release-tarball-lib.sh so the
# bdev member list is stated once.
set -eu

bdev_members='std pkg/binfmt pkg/tar apps/bdev'

check_members() {
    for m in $bdev_members; do
        if [ ! -f "$1/$m/package.blood" ]; then
            printf '%s: %s/package.blood is missing\n' "$0" "$m" >&2
            exit 2
        fi
    done
}

if [ "${1:-}" = --check ]; then
    if [ $# -gt 2 ]; then
        printf 'usage: %s --check [repo-root]\n' "$0" >&2
        exit 2
    fi
    root=${2:-$(CDPATH='' cd "$(dirname "$0")/.." && pwd)}
    check_members "$root"
    exit 0
fi

if [ $# -lt 4 ] || [ $# -gt 5 ]; then
    printf 'usage: %s <blood-bin> <src-dir> <db-dir> <out-bin> [repo-root]\n' "$0" >&2
    printf '       %s --check [repo-root]\n' "$0" >&2
    exit 2
fi

blood=$1
src=$2
db=$3
out=$4
root=${5:-$(CDPATH='' cd "$(dirname "$0")/.." && pwd)}

check_members "$root"
rm -rf -- "$src" "$db" "$out"
ws_list=
for m in $bdev_members; do
    mkdir -p "$src/$(dirname "$m")"
    cp -R "$root/$m" "$src/$m"
    ws_list="${ws_list:+$ws_list, }\"$m\""
done
printf 'Workspace { members: [%s] }\n' "$ws_list" > "$src/workspace.blood"
(
    cd "$src"
    env -u BLOOD_CPU -u BLOOD_NO_RELR -u BLOOD_NATIVE_TARGET -u BLOOD_CODEGEN BLOOD_STD_STORE=0 \
        "$blood" --db "$db" build --dev bdev.main -o "$out"
)
chmod 0755 "$out"
