#!/bin/sh
# tools/smoke-real-pkg-test.sh - regression tests for tools/smoke-real-pkg.sh timing fail-closed parsing.
set -eu
LC_ALL=C
export LC_ALL

repo=$(CDPATH='' cd -- "$(dirname -- "$0")/.." && pwd)
script=$repo/tools/smoke-real-pkg.sh
test_sh=${SMOKE_REAL_PKG_SH:-sh}

tmp=$(mktemp -d "${TMPDIR:-/tmp}/smoke-real-pkg-test.XXXXXX")
cleanup() { rm -rf "$tmp" || :; }
trap cleanup EXIT
trap 'cleanup; trap - HUP EXIT; kill -HUP $$' HUP
trap 'cleanup; trap - INT EXIT; kill -INT $$' INT
trap 'cleanup; trap - TERM EXIT; kill -TERM $$' TERM

# Extract time_stats() verbatim from the production script.
fn_file=$tmp/time_stats.sh
awk '/^time_stats\(\)/ { on = 1 } on { print } on && /^}$/ { exit }' "$script" > "$fn_file"
[ -s "$fn_file" ] || { printf 'FAIL could not extract time_stats()\n' >&2; exit 1; }

pass=0
fail=0

run_stats() {
    flag=$1
    file=$2
    "$test_sh" -c 'time_flag=$1; . "$2"; time_stats "$3"' _ "$flag" "$fn_file" "$file"
}

expect_ok() {
    label=$1 flag=$2 want=$3 file=$tmp/in.time
    cat > "$file"
    rc=0
    got=$(run_stats "$flag" "$file" 2>"$tmp/err") || rc=$?
    if [ "$rc" -eq 0 ] && [ "$got" = "$want" ]; then
        pass=$((pass + 1))
        printf 'ok   %s\n' "$label"
    else
        fail=$((fail + 1))
        printf 'FAIL %s: rc=%s got=%s want=%s\n' "$label" "$rc" "$got" "$want" >&2
        cat "$tmp/err" >&2
    fi
}

expect_fail() {
    label=$1 flag=$2 file=$3
    rc=0
    got=$(run_stats "$flag" "$file" 2>"$tmp/err") || rc=$?
    if [ "$rc" -ne 0 ] && [ -z "$got" ]; then
        pass=$((pass + 1))
        printf 'ok   %s\n' "$label"
    else
        fail=$((fail + 1))
        printf 'FAIL %s: expected non-zero empty output, got rc=%s out=%s\n' "$label" "$rc" "$got" >&2
    fi
}

# Darwin (-l) valid cases
expect_ok "darwin zero wall and 1 MiB" -l "0 1" <<'EOF'
        0.00 real         0.00 user         0.00 sys
             1048576  maximum resident set size
EOF

expect_ok "darwin fractional wall and 50 MiB" -l "1234 50" <<'EOF'
        1.234 real        0.50 user         0.10 sys
            52428800  maximum resident set size
EOF

# GNU (-v) valid cases
expect_ok "gnu m:ss.cc zero wall and 1 MiB" -v "0 1" <<'EOF'
	Elapsed (wall clock) time (h:mm:ss or m:ss): 0:00.00
	Maximum resident set size (kbytes): 1024
EOF

expect_ok "gnu h:mm:ss.c and 20 MiB" -v "3723400 20" <<'EOF'
	Elapsed (wall clock) time (h:mm:ss or m:ss): 1:02:03.4
	Maximum resident set size (kbytes): 20480
EOF

# Missing file
rm -f "$tmp/missing.time"
expect_fail "darwin missing file" -l "$tmp/missing.time"
expect_fail "gnu missing file" -v "$tmp/missing.time"

# Empty file
: > "$tmp/empty.time"
expect_fail "darwin empty file" -l "$tmp/empty.time"
expect_fail "gnu empty file" -v "$tmp/empty.time"

# Garbage
printf 'unexpected output\n' > "$tmp/garbage.time"
expect_fail "darwin garbage" -l "$tmp/garbage.time"
expect_fail "gnu garbage" -v "$tmp/garbage.time"

# Missing RSS / missing wall
printf '        0.50 real\n' > "$tmp/d_norss.time"
expect_fail "darwin missing rss" -l "$tmp/d_norss.time"
printf '             1048576  maximum resident set size\n' > "$tmp/d_nowall.time"
expect_fail "darwin missing wall" -l "$tmp/d_nowall.time"

printf '\tElapsed (wall clock) time (h:mm:ss or m:ss): 0:01.00\n' > "$tmp/g_norss.time"
expect_fail "gnu missing rss" -v "$tmp/g_norss.time"
printf '\tMaximum resident set size (kbytes): 1024\n' > "$tmp/g_nowall.time"
expect_fail "gnu missing wall" -v "$tmp/g_nowall.time"

# Non-numeric / malformed fields
printf '        abc real\n             1048576  maximum resident set size\n' > "$tmp/d_badwall.time"
expect_fail "darwin non-numeric wall" -l "$tmp/d_badwall.time"
printf '        0.50 real\n             abc  maximum resident set size\n' > "$tmp/d_badrss.time"
expect_fail "darwin non-numeric rss" -l "$tmp/d_badrss.time"

printf '\tElapsed (wall clock) time (h:mm:ss or m:ss): 12\n\tMaximum resident set size (kbytes): 1024\n' > "$tmp/g_bad1.time"
expect_fail "gnu single-field elapsed" -v "$tmp/g_bad1.time"
printf '\tElapsed (wall clock) time (h:mm:ss or m:ss): 1:2:3:4\n\tMaximum resident set size (kbytes): 1024\n' > "$tmp/g_bad2.time"
expect_fail "gnu four-field elapsed" -v "$tmp/g_bad2.time"
printf '\tElapsed (wall clock) time (h:mm:ss or m:ss): 1.5:02\n\tMaximum resident set size (kbytes): 1024\n' > "$tmp/g_bad3.time"
expect_fail "gnu fractional minutes" -v "$tmp/g_bad3.time"
printf '\tElapsed (wall clock) time (h:mm:ss or m:ss): 0:01.00\n\tMaximum resident set size (kbytes): 12k\n' > "$tmp/g_badrss.time"
expect_fail "gnu non-numeric rss" -v "$tmp/g_badrss.time"

# End-to-end fail-closed check: stub /usr/bin/time with a version that emits nothing to -o.
stub_time=$tmp/stub-time
cat > "$stub_time" <<'EOF'
#!/bin/sh
if [ "${1:-}" = "--version" ]; then
    printf 'GNU time (stub)\n'
    exit 0
fi
# Skip -l/-v and -o <file> without writing timing data.
shift 3
exec "$@"
EOF
chmod +x "$stub_time"

fake_blood=$tmp/fake-blood
cat > "$fake_blood" <<'EOF'
#!/bin/sh
printf 'ok: 0 lint findings\n'
exit 0
EOF
chmod +x "$fake_blood"

fake_pkg=$tmp/fake-pkg
mkdir -p "$fake_pkg"
printf 'Package { name: "fake" src: "." }\n' > "$fake_pkg/package.blood"

patched=$tmp/smoke-real-pkg-patched.sh
sed "s|/usr/bin/time|$stub_time|g" "$script" > "$patched"

rc=0
"$test_sh" "$patched" --min-passed 0 "$fake_blood" "$fake_pkg" > "$tmp/e2e.out" 2>&1 || rc=$?
if [ "$rc" -eq 1 ] && grep -q 'missing or unparsed wall time; missing or unparsed peak RSS' "$tmp/e2e.out" && ! grep -q '  ok$' "$tmp/e2e.out"; then
    pass=$((pass + 1))
    printf 'ok   end-to-end missing time file fails closed\n'
else
    fail=$((fail + 1))
    printf 'FAIL end-to-end missing time file: rc=%s\n' "$rc" >&2
    cat "$tmp/e2e.out" >&2
fi

# Extract lint_output_ok() verbatim from the production script.
lint_fn_file=$tmp/lint_output_ok.sh
awk '/^lint_output_ok\(\)/ { on = 1 } on { print } on && /^}$/ { exit }' "$script" > "$lint_fn_file"
[ -s "$lint_fn_file" ] || { printf 'FAIL could not extract lint_output_ok()\n' >&2; exit 1; }

run_lint_ok() {
    "$test_sh" -c '. "$1"; lint_output_ok "$2"' _ "$lint_fn_file" "$1"
}

expect_lint() {
    label=$1 want_rc=$2 file=$tmp/in.lint
    cat > "$file"
    rc=0
    run_lint_ok "$file" 2>"$tmp/err" || rc=$?
    if { [ "$want_rc" -eq 0 ] && [ "$rc" -eq 0 ]; } || { [ "$want_rc" -ne 0 ] && [ "$rc" -ne 0 ]; }; then
        pass=$((pass + 1))
        printf 'ok   %s\n' "$label"
    else
        fail=$((fail + 1))
        printf 'FAIL %s: rc=%s want=%s\n' "$label" "$rc" "$want_rc" >&2
        cat "$tmp/err" >&2
    fi
}

expect_lint "lint zero findings" 0 <<'EOF'
ok: 0 lint findings
EOF

expect_lint "lint advice-only lines (with and without span/symbol)" 0 <<'EOF'
cst.blood:807:1: advice lint[bool_param_flag] (toml.build_cst_validated): function `toml.build_cst_validated` takes 2 `bool` parameters | fix: group flags
parse/value.blood:12: advice lint[needless_clone] (toml.test (case 1)): copy passed to read param
toml.helper: advice lint[too_many_params]: takes 12 parameters
EOF

rm -f "$tmp/missing.lint"
rc=0
run_lint_ok "$tmp/missing.lint" 2>/dev/null || rc=$?
if [ "$rc" -ne 0 ]; then
    pass=$((pass + 1))
    printf 'ok   lint missing file fails closed\n'
else
    fail=$((fail + 1))
    printf 'FAIL lint missing file unexpectedly passed\n' >&2
fi

expect_lint "lint empty file fails closed" 1 <<'EOF'
EOF

expect_lint "lint blank line fails closed" 1 <<'EOF'

EOF

expect_lint "lint garbage fails closed" 1 <<'EOF'
unexpected output
EOF

expect_lint "lint warning fails closed" 1 <<'EOF'
cst.blood:1:1: warning lint[unused_local] (toml.f): unused local `x`
EOF

expect_lint "lint error fails closed" 1 <<'EOF'
cst.blood:1:1: error check[type_mismatch] (toml.f): expected u64
EOF

expect_lint "lint warning mentioning advice fails closed" 1 <<'EOF'
cst.blood:1:1: warning lint[unused_local] (toml.f): advice lint[bool_param_flag]: spoof
EOF

expect_lint "lint advice plus warning fails closed" 1 <<'EOF'
cst.blood:1:1: advice lint[bool_param_flag] (toml.f): two bools
cst.blood:2:1: warning lint[unused_local] (toml.f): unused local `x`
EOF

expect_lint "lint advice plus trailing garbage fails closed" 1 <<'EOF'
cst.blood:1:1: advice lint[bool_param_flag] (toml.f): two bools
stderr noise
EOF

expect_lint "lint ok line plus extra line fails closed" 1 <<'EOF'
ok: 0 lint findings
cst.blood:1:1: advice lint[bool_param_flag] (toml.f): two bools
EOF

expect_lint "lint duplicate ok line fails closed" 1 <<'EOF'
ok: 0 lint findings
ok: 0 lint findings
EOF

# End-to-end lint cold/warm parity check using a stub /usr/bin/time that writes valid stats.
ok_time=$tmp/ok-time
cat > "$ok_time" <<'EOF'
#!/bin/sh
if [ "${1:-}" = "--version" ]; then
    printf 'GNU time (stub)\n'
    exit 0
fi
flag=$1
tfile=$3
shift 3
rc=0
"$@" || rc=$?
if [ "$flag" = -l ]; then
    printf '        0.01 real         0.00 user         0.00 sys\n             1048576  maximum resident set size\n' > "$tfile"
else
    printf '\tElapsed (wall clock) time (h:mm:ss or m:ss): 0:00.01\n\tMaximum resident set size (kbytes): 1024\n' > "$tfile"
fi
exit "$rc"
EOF
chmod +x "$ok_time"

ok_patched=$tmp/smoke-real-pkg-oktime.sh
sed "s|/usr/bin/time|$ok_time|g" "$script" > "$ok_patched"

make_lint_blood() {
    mode=$1
    target=$tmp/fake-blood-$mode
    cat > "$target" <<EOF
#!/bin/sh
mode=$mode
state=$tmp/lint-calls-$mode
case "\$*" in
    *--version*) printf 'blood 0.0.0 (stub)\n' ;;
    *" check") printf 'ok: check\n' ;;
    *" show --sig "*) printf 'pub fn toml.parse(s: str) -> u64\n' ;;
    *" map --sig"*) i=0; while [ "\$i" -lt 10 ]; do printf 'pub fn f%d()\n' "\$i"; i=\$((i + 1)); done ;;
    *" lint")
        if [ "\$mode" = same ]; then
            printf 'a.blood:1:1: advice lint[bool_param_flag] (toml.f): two bools\n'
        elif [ ! -f "\$state" ]; then
            : > "\$state"
            printf 'a.blood:1:1: advice lint[bool_param_flag] (toml.f): two bools\n'
        else
            printf 'a.blood:2:1: advice lint[bool_param_flag] (toml.g): two bools\n'
        fi
        ;;
    *" --json test") printf '{"tier":"Pure","cached":true,"executed":0,}\n' ;;
    *" test --list .") printf 'listed=1 picked=1 skipped=0\n' ;;
    *" test --engine vm "*) printf 'ok listed=0 picked=1 executed=1 passed=1 failed=0 skipped=0 refused=0\n' ;;
    *" test")
        if [ ! -f "\$state.t" ]; then
            : > "\$state.t"
            printf 'ok listed=0 picked=1 executed=1 passed=1 failed=0 skipped=0 refused=0\n'
        else
            printf 'ok listed=0 picked=1 executed=0 passed=1 failed=0 skipped=0 refused=0 cached=1\n'
        fi
        ;;
esac
EOF
    chmod +x "$target"
}

make_lint_blood same
rc=0
"$test_sh" "$ok_patched" --min-passed 1 "$tmp/fake-blood-same" "$fake_pkg" > "$tmp/e2e-same.out" 2>&1 || rc=$?
if [ "$rc" -eq 0 ] && grep -q 'smoke-real-pkg: ok' "$tmp/e2e-same.out"; then
    pass=$((pass + 1))
    printf 'ok   end-to-end matching advice-only cold/warm lint passes\n'
else
    fail=$((fail + 1))
    printf 'FAIL end-to-end matching advice-only lint: rc=%s\n' "$rc" >&2
    cat "$tmp/e2e-same.out" >&2
fi

make_lint_blood diff
rc=0
"$test_sh" "$ok_patched" --min-passed 1 "$tmp/fake-blood-diff" "$fake_pkg" > "$tmp/e2e-diff.out" 2>&1 || rc=$?
if [ "$rc" -eq 1 ] && grep -q 'warm lint output differs from cold' "$tmp/e2e-diff.out"; then
    pass=$((pass + 1))
    printf 'ok   end-to-end differing warm lint output fails closed\n'
else
    fail=$((fail + 1))
    printf 'FAIL end-to-end differing warm lint: rc=%s\n' "$rc" >&2
    cat "$tmp/e2e-diff.out" >&2
fi

# End-to-end warm --json tier gate checks (Pure and TargetPure allowed, >= 1 Pure, all cached).
expect_tiers() {
    label=$1 count=$2 json=$3 want_rc=$4 want_msg=$5
    slug=$(printf '%s' "$label" | tr -c 'A-Za-z0-9' '_')
    fb=$tmp/fake-blood-tier-$slug
    jf=$tmp/tier-json-$slug
    st=$tmp/tier-state-$slug
    printf '%s\n' "$json" > "$jf"
    cat > "$fb" <<EOF
#!/bin/sh
case "\$*" in
    *--version*) printf 'blood 0.0.0 (stub)\n' ;;
    *" check") printf 'ok: check\n' ;;
    *" show --sig "*) printf 'pub fn toml.parse(s: str) -> u64\n' ;;
    *" map --sig"*) i=0; while [ "\$i" -lt 10 ]; do printf 'pub fn f%d()\n' "\$i"; i=\$((i + 1)); done ;;
    *" lint") printf 'ok: 0 lint findings\n' ;;
    *" --json test") cat "$jf" ;;
    *" test --list .") printf 'listed=$count picked=$count skipped=0\n' ;;
    *" test --engine vm "*) printf 'ok listed=0 picked=1 executed=1 passed=1 failed=0 skipped=0 refused=0\n' ;;
    *" test")
        if [ ! -f "$st" ]; then
            : > "$st"
            printf 'ok listed=0 picked=$count executed=$count passed=$count failed=0 skipped=0 refused=0\n'
        else
            printf 'ok listed=0 picked=$count executed=0 passed=$count failed=0 skipped=0 refused=0 cached=$count\n'
        fi
        ;;
esac
EOF
    chmod +x "$fb"
    rc=0
    "$test_sh" "$ok_patched" --min-passed "$count" "$fb" "$fake_pkg" > "$tmp/tier-$slug.out" 2>&1 || rc=$?
    if [ "$rc" -eq "$want_rc" ] && grep -qF "$want_msg" "$tmp/tier-$slug.out"; then
        pass=$((pass + 1))
        printf 'ok   %s\n' "$label"
    else
        fail=$((fail + 1))
        printf 'FAIL %s: rc=%s want=%s msg=%s\n' "$label" "$rc" "$want_rc" "$want_msg" >&2
        cat "$tmp/tier-$slug.out" >&2
    fi
}

expect_tiers "tiers all Pure passes" 2 \
    '{"choices":[{"tier":"Pure","cached":true},{"tier":"Pure","cached":true}],"executed":0,"ok":true}' \
    0 'warm tiers: Pure=2 (cached 2/2)'

expect_tiers "tiers Pure plus TargetPure passes and prints breakdown" 2 \
    '{"choices":[{"tier":"Pure","cached":true},{"tier":"TargetPure","cached":true}],"executed":0,"ok":true}' \
    0 'warm tiers: Pure=1 TargetPure=1 (cached 2/2)'

expect_tiers "tiers all TargetPure fails closed (0 Pure)" 2 \
    '{"choices":[{"tier":"TargetPure","cached":true},{"tier":"TargetPure","cached":true}],"executed":0,"ok":true}' \
    1 '0/2 Pure (want >= 1)'

expect_tiers "tiers Sandboxed fails closed" 2 \
    '{"choices":[{"tier":"Pure","cached":true},{"tier":"Sandboxed","cached":true}],"executed":0,"ok":true}' \
    1 'only 1/2 Pure or TargetPure'

expect_tiers "tiers RunDependent fails closed" 2 \
    '{"choices":[{"tier":"Pure","cached":true},{"tier":"RunDependent","cached":true}],"executed":0,"ok":true}' \
    1 'only 1/2 Pure or TargetPure'

expect_tiers "tiers HostEffectful fails closed" 2 \
    '{"choices":[{"tier":"Pure","cached":true},{"tier":"HostEffectful","cached":true}],"executed":0,"ok":true}' \
    1 'only 1/2 Pure or TargetPure'

expect_tiers "tiers unknown tier fails closed" 2 \
    '{"choices":[{"tier":"Pure","cached":true},{"tier":"Other","cached":true}],"executed":0,"ok":true}' \
    1 'only 1/2 Pure or TargetPure'

expect_tiers "tiers uncached TargetPure fails closed" 2 \
    '{"choices":[{"tier":"Pure","cached":true},{"tier":"TargetPure","cached":false}],"executed":0,"ok":true}' \
    1 'only 1/2 choices cached'

expect_tiers "tiers executed nonzero fails closed" 2 \
    '{"choices":[{"tier":"Pure","cached":true},{"tier":"TargetPure","cached":true}],"executed":1,"ok":true}' \
    1 'executed != 0'

printf 'smoke-real-pkg-test: %d passed, %d failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
