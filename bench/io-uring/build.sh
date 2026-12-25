#!/bin/sh
# Stages std, the minimal pkg/ closure, and bench/io-uring into an isolated
# workspace (leaving root workspace.blood untouched) and runs build, check,
# lint, or test.
#
# Usage:
#   sh bench/io-uring/build.sh [output-path]
#   sh bench/io-uring/build.sh build [output-path]
#   sh bench/io-uring/build.sh check
#   sh bench/io-uring/build.sh lint
#   sh bench/io-uring/build.sh test [blood test args...]
#
# Environment:
#   BLOOD      Compiler binary or command on PATH (default: blood)
#   STAGE_DIR  Optional persistent directory holding ws/ and db/ for warm rebuilds
set -eu
unset CDPATH

call_dir=$(pwd -P)
here=$(cd -- "$(dirname -- "$0")" && pwd -P)
repo=$(cd -- "$here/../.." && pwd -P)

cmd="build"
if [ "$#" -gt 0 ]; then
    case "$1" in
        build|check|lint|test)
            cmd=$1
            shift
            ;;
        -h|--help|help)
            awk 'NR > 1 { if ($0 !~ /^#/) exit; sub(/^# ?/, ""); print }' "$0"
            exit 0
            ;;
        -*)
            printf 'error: unknown option: %s\n' "$1" >&2
            exit 2
            ;;
    esac
fi

resolve_path() {
    case "$1" in
        /*) printf '%s\n' "$1" ;;
        *) printf '%s/%s\n' "${call_dir%/}" "$1" ;;
    esac
}

out="$here/io-uring-bench"
if [ "$cmd" = "build" ]; then
    if [ "$#" -gt 1 ]; then
        printf 'error: build accepts at most one output path\n' >&2
        exit 2
    fi
    if [ "$#" -eq 1 ]; then
        out=$(resolve_path "$1")
    fi
elif [ "$cmd" = "check" ] || [ "$cmd" = "lint" ]; then
    if [ "$#" -gt 0 ]; then
        printf 'error: %s takes no extra arguments\n' "$cmd" >&2
        exit 2
    fi
fi

blood=${BLOOD:-blood}
case "$blood" in
    */*) blood=$(resolve_path "$blood") ;;
    *)
        found=$(command -v "$blood" || true)
        if [ -z "$found" ]; then
            printf 'error: compiler not found: %s (set BLOOD)\n' "$blood" >&2
            exit 1
        fi
        blood=$(resolve_path "$found")
        ;;
esac

keep_stage=0
if [ -n "${STAGE_DIR:-}" ]; then
    base=$(resolve_path "$STAGE_DIR")
    mkdir -p "$base"
    keep_stage=1
else
    base=$(mktemp -d "${TMPDIR:-/tmp}/io-uring-bench.XXXXXX")
fi
base=$(cd -- "$base" && pwd -P)

case "$base" in
    "$repo"|"$repo"/std|"$repo"/std/*|"$repo"/pkg|"$repo"/pkg/*|"$here"|"$here"/*)
        printf 'error: STAGE_DIR must not overlap repository sources: %s\n' "$base" >&2
        if [ "$keep_stage" -eq 0 ]; then rm -rf "$base"; fi
        exit 2
        ;;
esac

cleanup() {
    if [ "$keep_stage" -eq 0 ]; then
        rm -rf "$base"
    fi
}
trap cleanup EXIT
trap 'trap - EXIT; cleanup; exit 129' HUP
trap 'trap - EXIT; cleanup; exit 130' INT
trap 'trap - EXIT; cleanup; exit 143' TERM

ws="$base/ws"
db="$base/db"
mkdir -p "$ws/pkg" "$ws/bench" "$db"
rm -rf "$ws/std" "$ws/bench/io-uring"
cp -R "$repo/std" "$ws/std"
for p in html schedule tls http proto grpc bsqlite verify; do
    rm -rf "$ws/pkg/$p"
    cp -R "$repo/pkg/$p" "$ws/pkg/$p"
done
cp -R "$here" "$ws/bench/io-uring"
rm -rf "$ws/bench/io-uring/io-uring-bench" "$ws/bench/io-uring/out"

cat >"$ws/workspace.blood" <<'EOF'
Workspace {
    members: ["std", "pkg/html", "pkg/schedule", "pkg/tls", "pkg/tls/io", "pkg/http", "pkg/proto", "pkg/grpc", "pkg/bsqlite", "pkg/verify", "bench/io-uring"]
}
EOF

cd -- "$ws"
if [ ! -e "$db/store" ] && [ -z "$(ls -A "$db" 2>/dev/null)" ]; then
    BLOOD_STD_STORE=0 "$blood" --db "$db" load --stage-only .
    frozen="--frozen"
else
    frozen=""
fi

case "$cmd" in
    check)
        # shellcheck disable=SC2086
        BLOOD_STD_STORE=0 "$blood" --db "$db" $frozen check bench/io-uring/
        ;;
    lint)
        # shellcheck disable=SC2086
        BLOOD_STD_STORE=0 "$blood" --db "$db" $frozen lint --json bench/io-uring/
        ;;
    test)
        # shellcheck disable=SC2086
        BLOOD_STD_STORE=0 "$blood" --db "$db" $frozen test "$@" bench/io-uring/src/bench_tests.blood
        ;;
    build)
        mkdir -p "$(dirname -- "$out")"
        # shellcheck disable=SC2086
        BLOOD_STD_STORE=0 "$blood" --db "$db" $frozen build --release bench.io_uring.main -o "$out"
        ;;
esac
