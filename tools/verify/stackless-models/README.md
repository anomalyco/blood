# Stackless Runtime Protocol Models (`tools/verify/stackless-models`)

Standalone bounded breadth-first search (BFS) protocol models built on `pkg/verify` for the
stackless scheduler, futex, wait-line, cancel, poller, pacer, and slot-lifecycle designs.

This directory is an opt-in workspace (`Workspace { members: ["."] }`) kept outside the root
`workspace.blood` and `tools/bootstrap-members.txt` so it stays out of compiler bootstrap and
unrelated CI runs.

## Scope

All 12 files are pure, self-contained, bounded abstract specifications in `namespace
stackless_models` with no `pub` items and no `std.rt` imports. Each suite checks safety invariants,
deadlock freedom, weak-fairness liveness, non-vacuity reachability witnesses, and pinned fail-first
mutants via `verify.breaks`. Most models assume sequential consistency; the futex, join, and
netpoll leader/follower suites also include bounded per-thread store-buffer models.

## Run

Stage a disposable workspace containing `std`, `pkg/verify`, and `tools/verify/stackless-models`:

```sh
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK/pkg" "$WORK/tools/verify"
cp -R std "$WORK/std"
cp -R pkg/verify "$WORK/pkg/verify"
cp -R tools/verify/stackless-models "$WORK/tools/verify/stackless-models"
printf 'Workspace { members: ["std", "pkg/verify", "tools/verify/stackless-models"] }\n' \
  > "$WORK/workspace.blood"

(
  cd "$WORK"
  export BLOOD_STD_STORE=0
  blood --db .db load --stage-only .
  blood --db .db check tools/verify/stackless-models/
  blood --db .db lint tools/verify/stackless-models/
  blood --db .db test tools/verify/stackless-models/
)
```
