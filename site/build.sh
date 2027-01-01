#!/bin/sh
# Build blood-lang.org (pure Blood via anomalyco/blood-web, zero Node/npm/Bun).
# Outputs dist/assets/ and dist/worker/ for site/thermite.js.
set -eu

BLOOD_WEB_REPO="${BLOOD_WEB_REPO:-https://github.com/anomalyco/blood-web.git}"
BLOOD_WEB_REV="${BLOOD_WEB_REV:-902671ab369fa9dabde4d755c5154a99b82f4a38}"
BLOOD_BIN="${BLOOD_BIN:-blood}"
BLOOD_DB="${BLOOD_DB:-target/blood-store}"
BASE_PATH="${BASE_PATH:-}"

# True when directory $1 is the same as or an ancestor of $2 (by device/inode).
is_ancestor_of() {
  anc="$1"
  cur="$2"
  while :; do
    if [ "$cur" -ef "$anc" ]; then return 0; fi
    parent="$(cd -P "${cur%/}/.." && pwd -P)" || {
      echo "error: cannot resolve parent of $cur" >&2
      exit 1
    }
    if [ "$parent" -ef "$cur" ]; then return 1; fi
    cur="$parent"
  done
}

case "$BLOOD_BIN" in
  */*) BLOOD_BIN="$(cd "$(dirname "$BLOOD_BIN")" && pwd -P)/$(basename "$BLOOD_BIN")" ;;
esac

BLOOD_WEB_SRC=""
if [ -n "${BLOOD_WEB_DIR:-}" ]; then
  BLOOD_WEB_SRC="$(cd "$BLOOD_WEB_DIR" && pwd -P)"
fi

cd "$(dirname "$0")"
SITE_DIR="$(pwd -P)"

if [ -n "$BLOOD_WEB_SRC" ]; then
  if [ ! -d .blood-web ] || [ -L .blood-web ] || ! [ "$BLOOD_WEB_SRC" -ef .blood-web ]; then
    if is_ancestor_of "$BLOOD_WEB_SRC" "$SITE_DIR" ||
       { [ -d .blood-web ] && [ ! -L .blood-web ] && is_ancestor_of .blood-web "$BLOOD_WEB_SRC"; }; then
      echo "error: BLOOD_WEB_DIR overlaps .blood-web: $BLOOD_WEB_SRC" >&2
      exit 1
    fi
    tmp_bw="$(mktemp -d .blood-web.tmp.XXXXXX)"
    trap 'rm -rf "$tmp_bw"' EXIT
    trap 'rm -rf "$tmp_bw"; exit 1' INT TERM
    cp -R "$BLOOD_WEB_SRC" "$tmp_bw/tree"
    rm -rf "$tmp_bw/tree/.blood-web-local"
    (set -C; : > "$tmp_bw/tree/.blood-web-local")
    if [ -L .blood-web ]; then rm -f .blood-web; else rm -rf .blood-web; fi
    mv "$tmp_bw/tree" .blood-web
    rmdir "$tmp_bw"
    trap - EXIT INT TERM
  fi
else
  cur_rev=""
  if [ ! -L .blood-web ] && [ -d .blood-web/.git ] && [ ! -e .blood-web/.blood-web-local ] && [ ! -L .blood-web/.blood-web-local ]; then
    cur_rev="$(git -C .blood-web rev-parse HEAD 2>/dev/null || true)"
  fi
  if [ ! -d .blood-web/pkg/web ] || [ ! -d .blood-web/pkg/web/runtime ] || [ ! -d .blood-web/pkg/web/build ] || [ ! -d .blood-web/examples/docs ] || [ "$cur_rev" != "$BLOOD_WEB_REV" ]; then
    if [ -L .blood-web ]; then rm -f .blood-web; else rm -rf .blood-web; fi
    git init -q .blood-web
    git -C .blood-web remote add origin "$BLOOD_WEB_REPO"
    git -C .blood-web fetch -q --depth 1 origin "$BLOOD_WEB_REV"
    git -C .blood-web checkout -q FETCH_HEAD
  fi
fi

mkdir -p target
export BLOOD_CALLS=off

"$BLOOD_BIN" --db "$BLOOD_DB" check --all-errors
"$BLOOD_BIN" --db "$BLOOD_DB" lint
if [ "${SKIP_TESTS:-0}" != "1" ]; then
  "$BLOOD_BIN" --db "$BLOOD_DB" test --engine native worker/worker_tests.blood
  "$BLOOD_BIN" --db "$BLOOD_DB" test --engine native builder/changelog_tests.blood
  "$BLOOD_BIN" --db "$BLOOD_DB" test --engine native app/motion_tests.blood
  "$BLOOD_BIN" --db "$BLOOD_DB" test --engine native app/parity_tests.blood
fi

"$BLOOD_BIN" --db "$BLOOD_DB" build bl_app.bw_call -o target/page.wasm --emit cdylib --target wasm32-unknown-unknown --opt z
"$BLOOD_BIN" --db "$BLOOD_DB" build bl_worker.root -o target/server.wasm --emit cdylib --target wasm32-unknown-unknown --opt z
"$BLOOD_BIN" --db "$BLOOD_DB" build bl_seq.root -o target/seq.wasm --emit cdylib --target wasm32-unknown-unknown --opt z
"$BLOOD_BIN" --db "$BLOOD_DB" build bl_anime_seq.root -o target/anime-seq.wasm --emit cdylib --target wasm32-unknown-unknown --opt z
"$BLOOD_BIN" --db "$BLOOD_DB" build bl_req.bw_call -o target/requiem.wasm --emit cdylib --target wasm32-unknown-unknown --opt z
"$BLOOD_BIN" --db "$BLOOD_DB" build bl_site.main -o target/site-build

rm -rf dist
mkdir -p dist/worker
if [ -n "$BASE_PATH" ]; then
  ./target/site-build dist/assets .. "$BASE_PATH"
else
  ./target/site-build dist/assets ..
fi

mv dist/assets/server/server.wasm dist/worker/server.wasm
mv dist/assets/server/blood-worker.js dist/worker/blood-worker.js
rm -rf dist/assets/server
cat > dist/worker/index.js <<'EOF'
import wasm from "./server.wasm";
import { createWorker } from "./blood-worker.js";
export default createWorker(wasm);
EOF

# Build the blood-web docs and tutorial directly from the pinned checkout into /docs/web/.
DOCS_BLOOD_DB="${DOCS_BLOOD_DB:-$SITE_DIR/target/docs-blood-store}"
case "$DOCS_BLOOD_DB" in
  /*) ;;
  *) DOCS_BLOOD_DB="$SITE_DIR/$DOCS_BLOOD_DB" ;;
esac
case "$BASE_PATH" in
  ""|/*) DOCS_BASE_PATH="${BASE_PATH%/}/docs/web" ;;
  *) DOCS_BASE_PATH="/${BASE_PATH%/}/docs/web" ;;
esac
(
  cd .blood-web
  mkdir -p target
  for island in docs.search demo.app demo.slots demo.tasks demo.kit; do
    island_out="target/$(printf '%s' "$island" | tr . -).wasm"
    "$BLOOD_BIN" --db "$DOCS_BLOOD_DB" build "$island.bw_call" -o "$island_out" \
      --emit cdylib --target wasm32-unknown-unknown --opt z --lto full
  done
  "$BLOOD_BIN" --db "$DOCS_BLOOD_DB" build docs.site.main -o target/docs-site-build
  ./target/docs-site-build "$SITE_DIR/dist/assets/docs/web" \
    --base-path "$DOCS_BASE_PATH" --origin https://blood-lang.org --clean
)
test -f dist/assets/docs/web/index.html
test -f dist/assets/docs/web/llms.txt