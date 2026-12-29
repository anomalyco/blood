#!/bin/sh
# Acquire and build the pinned SQLite oracle into target/oracle/ for acid.sh
# and sync.sh.
#
#   sh tools/bsqlite-trust/oracle/bench_acid_fetch.sh
#
# SQLite is built from the official amalgamation pinned in sqlite.pin (zip
# SHA-256, sqlite3.c SHA3-256 from the upstream release log, and source ID).
# Re-running is cheap: existing verified files are kept.
set -eu

script_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
root=$(CDPATH='' cd -- "$script_dir/../../.." && pwd)
# shellcheck source=sqlite.pin
. "$script_dir/sqlite.pin"
oracle=${ORACLE_DIR:-"$root/target/oracle"}
download="$oracle/download"
src="$oracle/src"
mkdir -p "$download" "$src"

say() { printf '%s\n' "$*"; }
die() { printf 'bench_acid_fetch: %s\n' "$*" >&2; exit 2; }
need() { command -v "$1" >/dev/null 2>&1 || die "need $1"; }
need curl
need sha256sum
need unzip
need gcc
need ar
need openssl

SQLITE_ZIP="$SQLITE_AMALGAMATION.zip"
SQLITE_URL="https://sqlite.org/$SQLITE_YEAR/$SQLITE_ZIP"

sqlite_ok=0
if [ -x "$oracle/sqlite3" ] && [ -f "$oracle/libsqlite3.a" ] && [ -f "$src/$SQLITE_AMALGAMATION/sqlite3.h" ]; then
  case $("$oracle/sqlite3" -version 2>/dev/null || true) in
    "$SQLITE_VERSION "*"$SQLITE_SOURCE_ID"*) sqlite_ok=1 ;;
  esac
fi
if [ "$sqlite_ok" -eq 0 ]; then
  if [ ! -f "$download/$SQLITE_ZIP" ]; then
    say "download $SQLITE_URL"
    part="$download/$SQLITE_ZIP.part.$$"
    trap 'rm -f "$part"' EXIT
    trap 'exit 129' HUP
    trap 'exit 130' INT
    trap 'exit 143' TERM
    curl -fsSL -o "$part" "$SQLITE_URL"
    mv -f "$part" "$download/$SQLITE_ZIP"
    trap - EXIT HUP INT TERM
  fi
  echo "$SQLITE_ZIP_SHA256  $download/$SQLITE_ZIP" | sha256sum -c -
  rm -rf "${src:?}/${SQLITE_AMALGAMATION:?}"
  unzip -q "$download/$SQLITE_ZIP" -d "$src"
  dgst=$(openssl dgst -sha3-256 < "$src/$SQLITE_AMALGAMATION/sqlite3.c") \
    || die "openssl dgst -sha3-256 failed (need OpenSSL >= 1.1.1)"
  got=${dgst##*= }
  [ "$got" = "$SQLITE_C_SHA3" ] || die "sqlite3.c SHA3-256 mismatch: $got != $SQLITE_C_SHA3"
  say "sqlite3.c SHA3-256 ok: $got"
  A="$src/$SQLITE_AMALGAMATION"
  gcc -O2 -fno-lto -c "$A/sqlite3.c" -o "$oracle/sqlite3.o"
  rm -f "$oracle/libsqlite3.a"
  ar rcs "$oracle/libsqlite3.a" "$oracle/sqlite3.o"
  gcc -O2 -fno-lto -o "$oracle/sqlite3" "$A/shell.c" "$oracle/sqlite3.o" -lm -ldl -lpthread
else
  say "SQLite $SQLITE_VERSION already present"
fi
case $("$oracle/sqlite3" -version) in
  "$SQLITE_VERSION "*"$SQLITE_SOURCE_ID"*) ;;
  *) die "sqlite3 version/source id mismatch: $("$oracle/sqlite3" -version)" ;;
esac

{
  echo "SQLite:"
  echo "  version: $SQLITE_VERSION"
  echo "  source_id: $SQLITE_SOURCE_ID"
  echo "  zip_url: $SQLITE_URL"
  echo "  zip_sha256: $SQLITE_ZIP_SHA256"
  echo "  sqlite3_c_sha3_256: $SQLITE_C_SHA3"
  echo "  cli_sha256: $(sha256sum "$oracle/sqlite3" | cut -d' ' -f1)"
  echo "  lib_sha256: $(sha256sum "$oracle/libsqlite3.a" | cut -d' ' -f1)"
} > "$oracle/VERSIONS.txt"

say "wrote $oracle/VERSIONS.txt"
cat "$oracle/VERSIONS.txt"
