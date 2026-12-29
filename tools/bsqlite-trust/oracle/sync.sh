#!/bin/sh
# Linux: count completed fsync/fdatasync calls for 1,000 WAL autocommit inserts
# under synchronous=NORMAL and FULL across the pinned sqlite3 CLI, an in-process
# libsqlite3 runner, and bsqlite. strace -y identifies the WAL by descriptor
# path, including descriptor reuse.
set -eu

blood_arg=${1:?usage: sync.sh bsqlite [oracle_dir]}
root_arg=${2:-target/oracle}
script_dir=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
# shellcheck source=sqlite.pin
. "$script_dir/sqlite.pin"

die() { printf 'sync.sh: %s\n' "$*" >&2; exit 1; }

resolve_path() {
  if command -v realpath >/dev/null 2>&1; then
    realpath -- "$1"
  elif [ -d "$1" ]; then
    (CDPATH='' cd -P -- "$1" && pwd -P)
  else
    dir=$(CDPATH='' cd -P -- "$(dirname -- "$1")" && pwd -P)
    printf '%s/%s\n' "$dir" "$(basename -- "$1")"
  fi
}

blood=$(resolve_path "$blood_arg")
root=$(resolve_path "$root_arg")
sqlite="$root/sqlite3"
sqlite_lib="$root/libsqlite3.a"
sqlite_inc="$root/src/$SQLITE_AMALGAMATION"

[ -x "$sqlite" ] || die "missing $sqlite (run tools/bsqlite-trust/oracle/bench_acid_fetch.sh)"
version=$("$sqlite" -version)
case "$version" in
  "$SQLITE_VERSION "*"$SQLITE_SOURCE_ID"*) ;;
  *) die "unexpected sqlite3 version: $version (need $SQLITE_VERSION $SQLITE_SOURCE_ID)" ;;
esac
[ -f "$sqlite_lib" ] || die "missing $sqlite_lib (run tools/bsqlite-trust/oracle/bench_acid_fetch.sh)"
[ -f "$sqlite_inc/sqlite3.h" ] || die "missing $sqlite_inc/sqlite3.h (run tools/bsqlite-trust/oracle/bench_acid_fetch.sh)"
command -v gcc >/dev/null 2>&1 || die "need gcc"
command -v strace >/dev/null 2>&1 || die "need strace"

tmp=$(mktemp -d "${TMPDIR:-/tmp}/bsqlite-sync.XXXXXXXX")
tmp=$(resolve_path "$tmp")
trap 'rm -rf "$tmp"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Build the disposable in-process libsqlite3 runner against the pinned archive.
lib_bin="$tmp/bench_acid_lib"
cat > "$tmp/bench_acid_lib.c" <<'SYNC_CLIENT'
#include "sqlite3.h"
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static int fail(const char *what, const char *detail) {
    fprintf(stderr, "bench_acid_lib: %s%s%s\n", what, detail ? ": " : "", detail ? detail : "");
    return 1;
}

static char *read_file(const char *path) {
    FILE *f = fopen(path, "rb");
    if (!f) return NULL;
    if (fseek(f, 0, SEEK_END) != 0) { fclose(f); return NULL; }
    long n = ftell(f);
    if (n < 0 || fseek(f, 0, SEEK_SET) != 0) { fclose(f); return NULL; }
    char *buf = (char *)malloc((size_t)n + 1);
    if (!buf) { fclose(f); return NULL; }
    if (fread(buf, 1, (size_t)n, f) != (size_t)n) { free(buf); fclose(f); return NULL; }
    buf[n] = 0;
    fclose(f);
    return buf;
}

int main(int argc, char **argv) {
    if (argc != 6 || strcmp(argv[1], "--exec") != 0) {
        fprintf(stderr, "usage: bench_acid_lib --exec DB FILE PIN_VERSION PIN_SOURCE_ID\n");
        return 2;
    }
    const char *ver = sqlite3_libversion();
    const char *sid = sqlite3_sourceid();
    if (strcmp(ver, SQLITE_VERSION) != 0 || strcmp(sid, SQLITE_SOURCE_ID) != 0) {
        return fail("version", "libsqlite3.a does not match sqlite3.h");
    }
    const char *sp = strrchr(sid, ' ');
    const char *sid_hash = sp ? sp + 1 : sid;
    if (argv[4][0] == '\0' || argv[5][0] == '\0' ||
        strcmp(ver, argv[4]) != 0 || strcmp(sid_hash, argv[5]) != 0) {
        return fail("version", "libsqlite3.a does not match sqlite.pin");
    }
    char *sql = read_file(argv[3]);
    if (!sql) return fail("read", strerror(errno));
    sqlite3 *db = NULL;
    int rc = sqlite3_open_v2(argv[2], &db, SQLITE_OPEN_READWRITE, NULL);
    if (rc != SQLITE_OK) {
        int e = fail("open", db ? sqlite3_errmsg(db) : sqlite3_errstr(rc));
        free(sql);
        sqlite3_close(db);
        return e;
    }
    sqlite3_busy_timeout(db, 15000);
    char *err = NULL;
    rc = sqlite3_exec(db, sql, NULL, NULL, &err);
    free(sql);
    if (rc != SQLITE_OK) {
        int e = fail("exec", err ? err : sqlite3_errmsg(db));
        sqlite3_free(err);
        sqlite3_close(db);
        return e;
    }
    rc = sqlite3_close(db);
    return rc == SQLITE_OK ? 0 : fail("close", sqlite3_errstr(rc));
}
SYNC_CLIENT
gcc -std=c11 -O2 -Wall -Wextra -Werror -I "$sqlite_inc" \
  -o "$lib_bin" "$tmp/bench_acid_lib.c" "$sqlite_lib" -lm -ldl -lpthread

# Generate the empty WAL base fixture and 1,000-insert autocommit scripts in $tmp.
base_db="$tmp/auto_base.db"
"$sqlite" -init /dev/null -batch -bail "$base_db" <<'SQL' >/dev/null
PRAGMA page_size=4096;
PRAGMA journal_mode=WAL;
PRAGMA synchronous=NORMAL;
CREATE TABLE items(id INTEGER PRIMARY KEY, v INTEGER NOT NULL, s TEXT NOT NULL);
PRAGMA wal_checkpoint(TRUNCATE);
SQL
rm -f "${base_db}-wal" "${base_db}-shm"
jmode=$("$sqlite" -init /dev/null -batch "$base_db" 'PRAGMA journal_mode;')
[ "$jmode" = "wal" ] || die "auto_base.db is not WAL (got $jmode)"

expected_check=$(printf 'ok\n1000\nx')

for mode in normal full; do
  sql="$tmp/autocommit1k_${mode}.sql"
  LC_ALL=C MODE="$mode" awk '
    BEGIN {
      printf "PRAGMA journal_mode=WAL;\nPRAGMA synchronous=%s;\nPRAGMA wal_autocheckpoint=0;\n", toupper(ENVIRON["MODE"])
      for (i = 300001; i <= 301000; i++) {
        printf "INSERT INTO items(id,v,s) VALUES (%d,%d,\047auto%06d\047);\n", i, i, i
      }
      printf "PRAGMA wal_checkpoint(TRUNCATE);\n"
    }
  ' > "$sql"
  inserts=$(LC_ALL=C awk '{ n += gsub(/INSERT INTO/, "") } END { print n + 0 }' "$sql")
  [ "$inserts" -eq 1000 ] || die "expected 1000 INSERT INTO in $sql, got $inserts"

  min_wal=1
  if [ "$mode" = "full" ]; then
    min_wal=1000
  fi

  for engine in "$sqlite" "$lib_bin" "$blood"; do
    name=$(basename -- "$engine")
    db="$tmp/${name}-${mode}.db"
    log="$tmp/sync.trace"
    cp "$base_db" "$db"

    if [ "$engine" = "$sqlite" ]; then
      timeout 120 strace -qq -y -o "$log" -e trace=fsync,fdatasync \
        "$sqlite" -init /dev/null -batch -bail "$db" <"$sql" >/dev/null
    elif [ "$engine" = "$blood" ]; then
      timeout 120 strace -qq -y -o "$log" -e trace=fsync,fdatasync \
        "$blood" "$db" <"$sql" >/dev/null
    else
      timeout 120 strace -qq -y -o "$log" -e trace=fsync,fdatasync \
        "$engine" --exec "$db" "$sql" "$SQLITE_VERSION" "$SQLITE_SOURCE_ID" </dev/null >/dev/null
    fi

    counts=$(LC_ALL=C WAL_PAT="${db}-wal>" MAIN_PAT="${db}>" awk '
      length($0) >= 3 && substr($0, length($0) - 2) == "= 0" {
        total++
        if (index($0, ENVIRON["WAL_PAT"]) > 0) wal++
        if (index($0, ENVIRON["MAIN_PAT"]) > 0) main++
      }
      END { printf "%d %d %d\n", wal + 0, main + 0, total + 0 }
    ' "$log")
    IFS=' ' read -r wal main total <<EOF
$counts
EOF

    if [ "$main" -lt 1 ] || [ "$wal" -lt "$min_wal" ]; then
      die "sync count check failed: engine=$engine mode=$mode wal=$wal main=$main"
    fi
    if [ -s "${db}-wal" ]; then
      die "WAL not checkpointed: ${db}-wal"
    fi

    if ! check=$("$sqlite" -init /dev/null -batch "$db" "PRAGMA integrity_check; PRAGMA foreign_key_check; SELECT count(*) FROM items;" && printf x); then
      die "integrity check command failed for $engine $mode"
    fi
    if [ "$check" != "$expected_check" ]; then
      die "integrity check failed for $engine $mode"
    fi

    printf '%s %s: WAL=%d main=%d total=%d; checkpointed, count=1000, integrity_check=ok, foreign_key_check=empty\n' \
      "$name" "$mode" "$wal" "$main" "$total"
  done
done
