#!/bin/sh
# Linux and Apple Darwin interop and crash oracle. Drives the pinned sqlite3
# executable and bsqlite CLI via the pure-Blood runner in acid/.
#
# Usage:
#   sh tools/bsqlite-trust/oracle/acid.sh BSQLITE SQLITE3
#   sh tools/bsqlite-trust/oracle/acid.sh --build-only
#
# Environment:
#   BLOOD  Compiler binary (default: blood on PATH)
#   OUT    Optional path to keep the compiled oracle binary
set -eu
unset CDPATH

BUILD_ONLY=0
BSQLITE_ARG=""
SQLITE3_ARG=""
if [ "${1:-}" = "--build-only" ]; then
    if [ "$#" -ne 1 ]; then
        printf 'usage: acid.sh --build-only | acid.sh bsqlite sqlite3\n' >&2
        exit 2
    fi
    BUILD_ONLY=1
elif [ "$#" -eq 2 ] && [ -n "$1" ] && [ -n "$2" ]; then
    BSQLITE_ARG=$1
    SQLITE3_ARG=$2
else
    printf 'usage: acid.sh --build-only | acid.sh bsqlite sqlite3\n' >&2
    exit 2
fi

CALL_DIR=$(pwd)
SCRIPT_DIR=$(cd -- "$(dirname -- "$0")" && pwd)
ROOT=$(cd -- "$SCRIPT_DIR/../../.." && pwd)
# shellcheck source=sqlite.pin
. "$SCRIPT_DIR/sqlite.pin"
: "${SQLITE_VERSION:?missing SQLITE_VERSION in sqlite.pin}"
: "${SQLITE_SOURCE_ID:?missing SQLITE_SOURCE_ID in sqlite.pin}"

abspath() {
    p=$1
    case "$p" in
        /*) ;;
        *) p="${CALL_DIR%/}/$p" ;;
    esac
    awk -v p="$p" 'BEGIN {
        n = split(p, a, "/")
        k = 0
        for (i = 1; i <= n; i++) {
            if (a[i] == "" || a[i] == ".") continue
            if (a[i] == "..") { if (k > 0) k--; continue }
            s[++k] = a[i]
        }
        out = ""
        for (i = 1; i <= k; i++) out = out "/" s[i]
        print (out == "" ? "/" : out)
    }'
}

BSQLITE=""
SQLITE3=""
if [ "$BUILD_ONLY" -eq 0 ]; then
    BSQLITE=$(abspath "$BSQLITE_ARG")
    SQLITE3=$(abspath "$SQLITE3_ARG")
fi

if [ -z "${BLOOD:-}" ]; then
    if command -v blood >/dev/null 2>&1; then
        BLOOD=blood
    else
        printf 'acid.sh: set BLOOD or put blood on PATH\n' >&2
        exit 1
    fi
fi
case "$BLOOD" in
    /*) ;;
    */*) BLOOD=$(abspath "$BLOOD") ;;
esac
if ! command -v "$BLOOD" >/dev/null 2>&1; then
    printf 'acid.sh: BLOOD compiler not found or not executable: %s\n' "$BLOOD" >&2
    exit 1
fi

TMP=$(mktemp -d "${TMPDIR:-/tmp}/bsqlite-acid-build.XXXXXX")
cleanup() {
    chmod -R u+w "$TMP" 2>/dev/null || true
    rm -rf "$TMP"
}
trap cleanup EXIT
trap 'trap - EXIT; cleanup; exit 129' HUP
trap 'trap - EXIT; cleanup; exit 130' INT
trap 'trap - EXIT; cleanup; exit 143' TERM

if [ -n "${OUT:-}" ]; then
    BIN=$(abspath "$OUT")
    mkdir -p "$(dirname -- "$BIN")"
else
    BIN="$TMP/bsqlite-acid"
fi

DB="$TMP/db"
WS="$TMP/ws"
mkdir -p "$DB" "$WS/tools/bsqlite-trust/oracle"
cp -R "$ROOT/std" "$WS/std"
cp -R "$SCRIPT_DIR/acid" "$WS/tools/bsqlite-trust/oracle/acid"
printf 'Workspace { members: ["std", "tools/bsqlite-trust/oracle/acid"] }\n' >"$WS/workspace.blood"

cd -- "$WS"
"$BLOOD" --db "$DB" build --dev bsqlite.acid.main -o "$BIN"

if [ "$BUILD_ONLY" -eq 1 ]; then
    exit 0
fi

cd -- "$CALL_DIR"
rc=0
"$BIN" "$BSQLITE" "$SQLITE3" "$SQLITE_VERSION" "$SQLITE_SOURCE_ID" || rc=$?
exit "$rc"
