#!/bin/sh
# tools/ci-shard-tests-test.sh - deterministic unit tests for tools/ci-shard-tests.sh.
#
#   sh tools/ci-shard-tests-test.sh
set -eu
LC_ALL=C; export LC_ALL

repo=$(CDPATH='' cd -- "$(dirname "$0")/.." && pwd)
script=$repo/tools/ci-shard-tests.sh
test_sh=${TEST_SH:-sh}

tmp=$(mktemp -d "${TMPDIR:-/tmp}/ci-shard-tests-test.XXXXXX")
cleanup() {
  trap '' HUP INT TERM
  trap - EXIT
  rm -rf "$tmp"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

pass=0
fail=0
ok() { pass=$((pass + 1)); printf 'ok   %s\n' "$1"; }
bad() { fail=$((fail + 1)); printf 'FAIL %s: %s\n' "$1" "$2" >&2; }

check_eq() {
  if [ "$2" = "$3" ]; then ok "$1"; else bad "$1" "expected [$2], got [$3]"; fi
}

check_fail() {
  name=$1; shift; rc=0
  "$@" > /dev/null 2>&1 || rc=$?
  if [ "$rc" -eq 2 ]; then ok "$name"; else bad "$name" "expected exit 2, got $rc"; fi
}

check_nonzero() {
  name=$1; shift; rc=0
  "$@" > /dev/null 2>&1 || rc=$?
  if [ "$rc" -ne 0 ]; then ok "$name"; else bad "$name" "expected non-zero exit, got 0"; fi
}

# Verify union across shards 1..total is complete (equals sorted unique input) and disjoint (0 dupes).
# Leaves each shard's output in "$tmp/s.$i" for follow-up assertions.
check_partition() {
  name=$1; total=$2; infile=$3
  awk 'NF > 0' < "$infile" > "$tmp/want.raw"
  LC_ALL=C sort -u "$tmp/want.raw" > "$tmp/want"
  : > "$tmp/all"
  i=1
  while [ "$i" -le "$total" ]; do
    "$test_sh" "$script" "$i" "$total" "$infile" > "$tmp/s.$i"
    LC_ALL=C sort "$tmp/s.$i" > "$tmp/s.$i.sorted"
    if ! cmp -s "$tmp/s.$i" "$tmp/s.$i.sorted"; then
      bad "$name" "shard $i is not LC_ALL=C sorted"
      return
    fi
    cat "$tmp/s.$i" >> "$tmp/all"
    i=$((i + 1))
  done
  LC_ALL=C sort "$tmp/all" > "$tmp/all.sorted"
  LC_ALL=C sort -u "$tmp/all" > "$tmp/all.uniq"
  if ! cmp -s "$tmp/all.sorted" "$tmp/all.uniq"; then
    bad "$name" "duplicate entries across shards"
    return
  fi
  if ! cmp -s "$tmp/want" "$tmp/all.uniq"; then
    bad "$name" "union of shards does not match deduplicated input"
    return
  fi
  ok "$name"
}

# Compare "$tmp/s.1..total" against a ';'-separated list of ','-separated expected entries ('-' = empty).
check_shards() {
  name=$1; total=$2; prefix=$3; spec=$4
  i=1
  rest=$spec
  while [ "$i" -le "$total" ]; do
    case $rest in
      *';'*) cell=${rest%%';'*}; rest=${rest#*';'} ;;
      *) cell=$rest; rest= ;;
    esac
    if [ "$cell" = "-" ] || [ -z "$cell" ]; then
      want=
    else
      want=$(printf '%s\n' "$cell" | tr ',' '\n' | awk -v p="$prefix" '{ print p $0 }')
    fi
    check_eq "$name shard $i" "$want" "$(cat "$tmp/s.$i")"
    i=$((i + 1))
  done
}

mkbytes() { awk -v n="$1" 'BEGIN { for (i = 0; i < n; i++) printf "x" }' > "$2"; }

# 1. Argument validation
check_fail "reject missing args" "$test_sh" "$script"
check_fail "reject 1 arg" "$test_sh" "$script" 1
check_fail "reject too many args" "$test_sh" "$script" 1 4 a b
check_fail "reject shard 0" "$test_sh" "$script" 0 4
check_fail "reject total 0" "$test_sh" "$script" 1 0
check_fail "reject leading zero shard" "$test_sh" "$script" 01 4
check_fail "reject leading zero total" "$test_sh" "$script" 1 04
check_fail "reject non-numeric shard" "$test_sh" "$script" a 4
check_fail "reject non-numeric total" "$test_sh" "$script" 1 a
check_fail "reject negative shard" "$test_sh" "$script" -1 4
check_fail "reject negative total" "$test_sh" "$script" 1 -4
check_fail "reject empty shard" "$test_sh" "$script" "" 4
check_fail "reject empty total" "$test_sh" "$script" 1 ""
check_fail "reject plus-prefixed shard" "$test_sh" "$script" +1 4
check_fail "reject shard > total" "$test_sh" "$script" 5 4
check_fail "reject overflow shard" "$test_sh" "$script" 99999999999999999999999999 4
check_fail "reject overflow total" "$test_sh" "$script" 1 99999999999999999999999999
check_fail "reject overflow both" "$test_sh" "$script" 99999999999999999999999999 99999999999999999999999999
check_fail "reject total > 9999 cap" "$test_sh" "$script" 1 10000
check_fail "reject missing input file" "$test_sh" "$script" 1 4 "$tmp/does-not-exist"
check_fail "reject directory input" "$test_sh" "$script" 1 4 "$tmp"
rc=0
printf 'a_tests.blood\n' | "$test_sh" "$script" 1 4 "" > /dev/null 2>&1 || rc=$?
check_eq "reject explicit empty input arg without reading stdin" "2" "$rc"

if "$test_sh" "$script" --help | grep -q 'SHARD TOTAL'; then
  ok "--help prints usage"
else
  bad "--help prints usage" "missing usage text"
fi

# 2. Small-cardinality zero-byte partitions (name|total|csv_input|expected_shards)
while IFS='|' read -r cname ctotal cin cwant; do
  if [ "$cin" = "-" ]; then
    : > "$tmp/case.in"
  else
    printf '%s\n' "$cin" | tr ',' '\n' > "$tmp/case.in"
  fi
  check_partition "$cname" "$ctotal" "$tmp/case.in"
  check_shards "$cname" "$ctotal" "" "$cwant"
done <<'CASES'
0 tests across 4 shards|4|-|-;-;-;-
1 test across 4 shards|4|a_tests.blood|a_tests.blood;-;-;-
2 tests across 4 shards|4|b_tests.blood,a_tests.blood|a_tests.blood;b_tests.blood;-;-
3 tests across 4 shards|4|c_tests.blood,a_tests.blood,b_tests.blood|a_tests.blood;b_tests.blood;c_tests.blood;-
5 tests across 4 shards|4|e.blood,d.blood,c.blood,b.blood,a.blood|a.blood,e.blood;b.blood;c.blood;d.blood
CASES
check_eq "0 tests via stdin is empty" "" "$("$test_sh" "$script" 1 4 < /dev/null)"

# 3. Duplicates, blank lines, stdin `-`, missing trailing newline, TOTAL=1, and TOTAL >= 10
printf '\nb.blood\n\na.blood\na.blood\nd.blood\nc.blood\n   \n' > "$tmp/dups"
check_partition "4 tests with blanks and duplicates across 4 shards" 4 "$tmp/dups"
check_eq "stdin dash matches file" "$("$test_sh" "$script" 2 4 "$tmp/dups")" "$("$test_sh" "$script" 2 4 - < "$tmp/dups")"
check_partition "single shard TOTAL=1" 1 "$tmp/dups"

printf 'b.blood\na.blood' > "$tmp/nonl"
check_partition "input without trailing newline" 4 "$tmp/nonl"
check_shards "input without trailing newline" 4 "" "a.blood;b.blood;-;-"

: > "$tmp/f15"
i=1
while [ "$i" -le 15 ]; do
  printf 't%02d_tests.blood\n' "$i" >> "$tmp/f15"
  i=$((i + 1))
done
check_partition "15 tests across 12 shards (TOTAL >= 10)" 12 "$tmp/f15"
check_eq "TOTAL=12 shard 10 gets t10" "t10_tests.blood" "$(cat "$tmp/s.10")"
check_eq "TOTAL=12 shard 12 gets t12" "t12_tests.blood" "$(cat "$tmp/s.12")"

# 4. Weighted LPT and tie-break partitions (id|name|total|file:bytes,...|expected_shards)
# - skew: 1000 alone on s1; 500 on s2; 400+100 on s3; 300+200 on s4.
# - eqsz: equal 128B files break ties by LC_ALL=C path order regardless of input order.
# - tie: 100->s1, 80->s2, 40->s2(120,2), 10a->s1(110,2), 10b->s1(120,3), 5->s2 (cnt 2 < 3).
while IFS='|' read -r wid wname wtotal wspec wwant; do
  wdir="$tmp/w-$wid"
  mkdir -p "$wdir"
  : > "$wdir.list"
  old_ifs=$IFS; IFS=','
  for pair in $wspec; do
    fn=${pair%%:*}; sz=${pair#*:}
    mkbytes "$sz" "$wdir/$fn"
    printf '%s\n' "$wdir/$fn" >> "$wdir.list"
  done
  IFS=$old_ifs
  check_partition "$wname" "$wtotal" "$wdir.list"
  check_shards "$wname" "$wtotal" "$wdir/" "$wwant"
done <<'CASES'
skew|skewed 6 files across 4 shards|4|f0100.blood:100,f0200.blood:200,f0300.blood:300,f0400.blood:400,f0500.blood:500,f1000.blood:1000|f1000.blood;f0500.blood;f0100.blood,f0400.blood;f0200.blood,f0300.blood
eqsz|shuffled equal-size non-zero files|4|d.blood:128,a.blood:128,f.blood:128,b.blood:128,e.blood:128,c.blood:128|a.blood,e.blood;b.blood,f.blood;c.blood;d.blood
tie|cnt[i] < cnt[best] tie-breaker|2|f005.blood:5,f010b.blood:10,f010a.blood:10,f040.blood:40,f080.blood:80,f100.blood:100|f010a.blood,f010b.blood,f100.blood;f005.blood,f040.blood,f080.blood
CASES
LC_ALL=C sort "$tmp/w-eqsz.list" > "$tmp/w-eqsz.sorted"
check_eq "equal-size shuffled matches sorted on shard 1" \
  "$("$test_sh" "$script" 1 4 "$tmp/w-eqsz.sorted")" "$("$test_sh" "$script" 1 4 "$tmp/w-eqsz.list")"
check_eq "equal-size shuffled matches sorted on shard 2" \
  "$("$test_sh" "$script" 2 4 "$tmp/w-eqsz.sorted")" "$("$test_sh" "$script" 2 4 "$tmp/w-eqsz.list")"

# 5. Paths with spaces and leading '-'
mkdir -p "$tmp/weird"
mkbytes 200 "$tmp/weird/-lead.blood"
mkbytes 100 "$tmp/weird/has space.blood"
mkbytes 50  "$tmp/weird/-e.blood"
printf '%s\n' "-lead.blood" "has space.blood" "-e.blood" > "$tmp/weird.list"
if (
  CDPATH='' cd -- "$tmp/weird" || exit 1
  s1=$("$test_sh" "$script" 1 2 "$tmp/weird.list") || exit 1
  s2=$("$test_sh" "$script" 2 2 "$tmp/weird.list") || exit 1
  [ "$s1" = "-lead.blood" ] || exit 1
  [ "$s2" = "$(printf '%s\n%s' "-e.blood" "has space.blood")" ] || exit 1
); then
  ok "paths with spaces and leading dash preserve names and byte weights"
else
  bad "paths with spaces and leading dash preserve names and byte weights" "unexpected shard output"
fi

# 6. Failed pipeline stages and wc probes must fail closed (no silent masking)
printf 'a_tests.blood\n' > "$tmp/one"
real_awk=$(command -v awk)
real_sort=$(command -v sort)

mkdir -p "$tmp/fail-stage1-awk" "$tmp/fail-stage2-sort" "$tmp/fail-stage2-awk" "$tmp/fail-wc"
printf '#!/bin/sh\nexit 1\n' > "$tmp/fail-stage1-awk/awk"
printf '#!/bin/sh\n[ ! -f "%s" ] || exit 1\n: > "%s"\nexec "%s" "$@"\n' \
  "$tmp/sort-called" "$tmp/sort-called" "$real_sort" > "$tmp/fail-stage2-sort/sort"
printf '#!/bin/sh\n[ ! -f "%s" ] || exit 1\n: > "%s"\nexec "%s" "$@"\n' \
  "$tmp/awk-called" "$tmp/awk-called" "$real_awk" > "$tmp/fail-stage2-awk/awk"
chmod +x "$tmp/fail-stage1-awk/awk" "$tmp/fail-stage2-sort/sort" "$tmp/fail-stage2-awk/awk"
check_nonzero "stage-1 awk failure aborts script" env PATH="$tmp/fail-stage1-awk:$PATH" "$test_sh" "$script" 1 4 "$tmp/one"
check_nonzero "stage-2 sort failure aborts script" env PATH="$tmp/fail-stage2-sort:$PATH" "$test_sh" "$script" 1 4 "$tmp/one"
check_nonzero "stage-2 awk failure aborts script" env PATH="$tmp/fail-stage2-awk:$PATH" "$test_sh" "$script" 1 4 "$tmp/one"

printf '%s\n' "$tmp/w-skew/f0100.blood" > "$tmp/real-one"
for wc_case in "exit:printf '100\n'; exit 1" "empty:printf ''" "garbled:printf 'abc\n'" "split:printf ' 12 34 \n'"; do
  wc_label=${wc_case%%:*}; wc_body=${wc_case#*:}
  printf '#!/bin/sh\n%s\n' "$wc_body" > "$tmp/fail-wc/wc"
  chmod +x "$tmp/fail-wc/wc"
  check_fail "wc $wc_label fails closed" env PATH="$tmp/fail-wc:$PATH" "$test_sh" "$script" 1 4 "$tmp/real-one"
done

# 7. --list-focused refuses unexpected paths with newlines (with valid positive control)
mkdir -p "$tmp/badfocus/compiler/query" "$tmp/badfocus/compiler/store_v2" "$tmp/badfocus/compiler/dev_arm64" \
  "$tmp/badfocus/compiler/drive" "$tmp/badfocus/compiler/own" "$tmp/badfocus/std"
touch "$tmp/badfocus/compiler/query/ok_tests.blood" "$tmp/badfocus/compiler/drive/query_v2_tests.blood" \
  "$tmp/badfocus/compiler/own/strict_tests.blood" "$tmp/badfocus/std/core_tests.blood"
if (
  CDPATH='' cd -- "$tmp/badfocus" || exit 1
  "$test_sh" "$script" --list-focused > "$tmp/badfocus.ok" || exit 1
  grep -qx 'compiler/query/ok_tests.blood' "$tmp/badfocus.ok" || exit 1
  touch "compiler/query/bad
name_tests.blood"
  rc=0
  "$test_sh" "$script" --list-focused > /dev/null 2> "$tmp/badfocus.err" || rc=$?
  [ "$rc" -eq 2 ] || exit 1
  grep -q 'refusing path' "$tmp/badfocus.err" || exit 1
); then
  ok "--list-focused rejects path containing newline"
else
  bad "--list-focused rejects path containing newline" "positive control or newline rejection failed"
fi

# 8. Live repo focused test set (run from repo root so relative paths resolve to real byte sizes)
orig_pwd=$(pwd)
CDPATH='' cd -- "$repo"
"$test_sh" "$script" --list-focused > "$tmp/focused.list"
if [ -s "$tmp/focused.list" ]; then
  LC_ALL=C sort -u "$tmp/focused.list" > "$tmp/focused.su"
  if cmp -s "$tmp/focused.list" "$tmp/focused.su"; then
    ok "live focused suite: --list-focused is sorted and unique"
  else
    bad "live focused suite: --list-focused is sorted and unique" "unsorted or duplicate entries"
  fi
  check_partition "live focused suite: disjoint and complete across 4 shards" 4 "$tmp/focused.list"
  max_b=0; min_b=-1; max_file_b=0; i=1
  while [ "$i" -le 4 ]; do
    sb=0
    while IFS= read -r f; do
      sz=$(wc -c < "$f"); sz=$((sz + 0)); sb=$((sb + sz))
      if [ "$sz" -gt "$max_file_b" ]; then max_file_b=$sz; fi
    done < "$tmp/s.$i"
    if [ "$sb" -gt "$max_b" ]; then max_b=$sb; fi
    if [ "$min_b" -lt 0 ] || [ "$sb" -lt "$min_b" ]; then min_b=$sb; fi
    i=$((i + 1))
  done
  if [ $((max_b - min_b)) -le "$max_file_b" ]; then
    ok "live focused suite: byte-balanced within max file size"
  else
    bad "live focused suite: byte-balanced within max file size" "spread $((max_b - min_b)) > $max_file_b"
  fi
else
  bad "live focused suite: non-empty" "--list-focused returned nothing"
fi
CDPATH='' cd -- "$orig_pwd"

printf 'ci-shard-tests-test: %d passed, %d failed\n' "$pass" "$fail"
[ "$fail" -eq 0 ]
