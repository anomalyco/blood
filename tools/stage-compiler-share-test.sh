#!/bin/sh
# tools/stage-compiler-share-test.sh — prove tools/stage-compiler-share.sh's doc stamping,
# share staging and previous-release fetch fail closed and stay deterministic.
#
#   tools/stage-compiler-share-test.sh
#
# Deterministic offline controls only: throwaway repositories, a tiny POSIX sh stub bdev and a
# stub gh on PATH. No compiler, no network, no writes outside the temp directory.
# Exits 0 when every control behaved, 1 naming the control that lied. POSIX sh, zero Python.
set -u
LC_ALL=C
export LC_ALL

here=$(CDPATH= cd "$(dirname "$0")" && pwd) || exit 2
stage=$here/stage-compiler-share.sh
root=$(CDPATH= cd "$here/.." && pwd) || exit 2
seed_pr=$root/.github/release/compiler-seed-pr.sh
rel_lib=$root/.github/release/lib.sh
rel_plan=$root/.github/release/compiler-plan.sh
win_wf=$root/.github/workflows/windows.yml
for f in "$stage" "$root/README.md" "$root/skills/blood/SKILL.md" "$seed_pr" "$rel_lib" "$rel_plan" "$win_wf"; do
    [ -f "$f" ] || {
        printf 'stage-compiler-share-test: no %s\n' "$f" >&2
        exit 2
    }
done

if [ -n "${TMPDIR:-}" ]; then
    case $TMPDIR in
        /*) resolved_tmp=$(CDPATH='' cd -P -- "$TMPDIR" && pwd -P) ;;
        *)  resolved_tmp=$(CDPATH='' cd -P -- "./$TMPDIR" && pwd -P) ;;
    esac || exit 2
    [ -n "$resolved_tmp" ] || exit 2
    TMPDIR=$resolved_tmp; export TMPDIR
fi
work=$(mktemp -d "${TMPDIR:-/tmp}/stage-compiler-share-test.XXXXXX") || exit 2
[ -n "$work" ] && [ -d "$work" ] || exit 2
mac_scratch=
darwin_tmp_scratch=
cleanup() {
    trap '' HUP INT TERM
    trap - EXIT
    [ -z "${mac_scratch:-}" ] || rm -rf -- "$mac_scratch"
    [ -z "${darwin_tmp_scratch:-}" ] || rm -rf -- "$darwin_tmp_scratch"
    [ ! -d "$work" ] || chmod -R u+rwx -- "$work" 2>/dev/null || true
    rm -rf -- "$work"
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
case $work in
    /*) resolved_work=$(CDPATH='' cd -P -- "$work" && pwd -P) ;;
    *)  resolved_work=$(CDPATH='' cd -P -- "./$work" && pwd -P) ;;
esac || exit 2
[ -n "$resolved_work" ] || exit 2
work=$resolved_work

total=0
fail=0
pass() { total=$((total + 1)); printf 'ok    %s\n' "$1"; }
bad() { total=$((total + 1)); fail=$((fail + 1)); printf 'FAIL  %s\n' "$1"; }

last_out=$work/last.out
last_err=$work/last.err
run_ok() {
    _ok_label=$1
    shift
    _ok_rc=0
    "$@" >"$last_out" 2>"$last_err" || _ok_rc=$?
    if [ "$_ok_rc" -eq 0 ]; then
        pass "$_ok_label"
    else
        bad "$_ok_label (rc=$_ok_rc: $(head -n 1 "$last_err" 2>/dev/null))"
    fi
}
run_bad() {
    _bad_label=$1
    shift
    _bad_rc=0
    "$@" >"$last_out" 2>"$last_err" || _bad_rc=$?
    if [ "$_bad_rc" -ne 0 ]; then
        pass "$_bad_label"
    else
        bad "$_bad_label (unexpected success)"
    fi
}
assert_ok() {
    _a_label=$1
    shift
    if "$@" >/dev/null 2>&1; then
        pass "$_a_label"
    else
        bad "$_a_label"
    fi
}
assert_false() {
    _af_label=$1
    shift
    if "$@" >/dev/null 2>&1; then
        bad "$_af_label"
    else
        pass "$_af_label"
    fi
}

ends_with_newline() {
    _en_file=$1
    [ -s "$_en_file" ] || return 1
    [ -z "$(LC_ALL=C tail -c 1 "$_en_file" | tr -d '\n')" ]
}
install_versions_ok() {
    _iv_file=$1
    _iv_want=$2
    awk -v want="ver=$_iv_want" '
        {
            line = $0
            sub(/^[ \t\r]+/, "", line)
            sub(/[ \t\r]+$/, "", line)
            if (line ~ /^ver=/) {
                count++
                if (line != want) bad = 1
            }
        }
        END { exit (bad || count < 1) ? 1 : 0 }
    ' "$_iv_file"
}
seed_pin_ok() {
    _sp_file=$1
    _sp_want=$2
    _sp_suffix='` (is )?pinned in `\.github/release/seed\.json`'
    _sp_bad=$(grep -oE '`v[0-9][^`]*'"$_sp_suffix" "$_sp_file" | grep -vF "\`v$_sp_want\` " || true)
    [ -z "$_sp_bad" ]
}
changed_lines() {
    awk 'FNR == NR { old[NR] = $0; n = NR; next }
        {
            if (FNR > n) extra = 1
            if ($0 != old[FNR]) c++
        }
        END {
            if (extra || FNR != n) { print -1; exit }
            print c + 0
        }' "$1" "$2"
}
tar_owners_ok() {
    awk '
        {
            if (substr($0, 1, 1) != "-") bad = 1
            if ($2 ~ /^[^\/ ]+\/[^\/ ]+$/) {
                # GNU tar -tvf prints owner/group as one field: 0/0.
                if ($2 != "0/0") bad = 1
            } else if (!($3 == "0" && $4 == "0")) {
                # BSD tar -tvf prints separate numeric uid and gid fields: 0 0.
                bad = 1
            }
            n++
        }
        END { exit (bad || n != 2) ? 1 : 0 }
    ' "$1"
}
sha256_of() {
    if command -v sha256sum >/dev/null 2>&1; then
        sha256sum "$1" | awk '{ print $1; exit }'
    else
        shasum -a 256 "$1" | awk '{ print $1; exit }'
    fi
}
mode_of() {
    if stat -c '%a' "$1" >/dev/null 2>&1; then
        stat -c '%a' "$1"
    else
        stat -f '%Lp' "$1"
    fi
}
write_release_json() { # file, api-sigs digest (hex), SHA256SUMS digest (hex)
    printf '{"draft": false, "assets": [{"name": "api-sigs.tar.gz", "state": "uploaded", "digest": "sha256:%s"}, {"name": "SHA256SUMS.txt", "state": "uploaded", "digest": "sha256:%s"}]}\n' "$2" "$3" > "$1"
}
write_sums_5line() { # file, api-sigs digest (hex)
    _ws5_file=$1
    _ws5_api=$2
    printf '%s  %s\n%s  %s\n%s  %s\n%s  %s\n%s  %s\n' \
        '1111111111111111111111111111111111111111111111111111111111111111' 'blood-0.1.0-linux-x86_64.tar.gz' \
        '2222222222222222222222222222222222222222222222222222222222222222' 'blood-0.1.0-macos-arm64.tar.gz' \
        '3333333333333333333333333333333333333333333333333333333333333333' 'UPGRADE.md' \
        '4444444444444444444444444444444444444444444444444444444444444444' 'api-diff.txt' \
        "$_ws5_api" 'api-sigs.tar.gz' > "$_ws5_file"
}

assert_src_diff_pairing() {
    _asdp_label=$1
    _asdp_diff=$2
    _asdp_log=$3
    _asdp_share=$4
    _asdp_oldpart=
    _asdp_newpart=
    _asdp_w=
    _asdp_ok=1
    _asdp_line2=$(awk 'NR == 2 { print; exit }' "$_asdp_diff" 2>/dev/null) || _asdp_ok=0
    _asdp_new_sfx=" new=$_asdp_share/skill/std.sig,$_asdp_share/skill/pkg.sig"
    case $_asdp_line2 in
        old=*"$_asdp_new_sfx")
            _asdp_oldpart=${_asdp_line2#old=}
            _asdp_oldpart=${_asdp_oldpart%"$_asdp_new_sfx"}
            case $_asdp_oldpart in
                */prev-std.sig,*/prev-pkg.sig)
                    _asdp_old1=${_asdp_oldpart%%'/prev-std.sig,'*}
                    _asdp_old2=${_asdp_oldpart#*'/prev-std.sig,'}
                    _asdp_old2=${_asdp_old2%'/prev-pkg.sig'}
                    if [ -n "$_asdp_old1" ] && [ "$_asdp_old1" = "$_asdp_old2" ]; then
                        _asdp_w=$_asdp_old1
                    else
                        _asdp_ok=0
                    fi
                    ;;
                *) _asdp_ok=0 ;;
            esac
            ;;
        *) _asdp_ok=0 ;;
    esac
    [ "$_asdp_line2" = "old=$_asdp_w/prev-std.sig,$_asdp_w/prev-pkg.sig$_asdp_new_sfx" ] || _asdp_ok=0
    [ -n "$_asdp_w" ] || _asdp_ok=0
    [ "$_asdp_w" != "$_asdp_share" ] || _asdp_ok=0
    if [ "$_asdp_ok" = 1 ] && ASDP_W="$_asdp_w" ASDP_SHARE="$_asdp_share" awk '
        BEGIN {
            w = ENVIRON["ASDP_W"]
            share = ENVIRON["ASDP_SHARE"]
            want = "CALL [release-diff] [--old] [" w "/prev-std.sig] [--old] [" w "/prev-pkg.sig] [--new] [" share "/skill/std.sig] [--new] [" share "/skill/pkg.sig] [--out] [" share "/migrations/api-diff.txt]"
        }
        /^CALL \[release-diff\]/ {
            if ($0 ~ /^CALL \[release-diff\] \[--check\]/) next
            n++
            if ($0 != want) bad = 1
        }
        END { exit (bad || n != 1) ? 1 : 0 }
    ' "$_asdp_log" 2>/dev/null; then
        pass "$_asdp_label"
    else
        bad "$_asdp_label"
    fi
}

# --- stub tools -------------------------------------------------------------------------------
mkdir -p "$work/bin" || exit 2
bdev=$work/bin/bdev
cat > "$bdev" <<'STUB_BDEV_EOF'
#!/bin/sh
set -u
log=${STUB_BDEV_LOG:-}
if [ -n "$log" ]; then
    {
        printf 'CALL'
        for a in "$@"; do printf ' [%s]' "$a"; done
        printf '\n'
    } >> "$log"
fi
cmd=${1:-}
if [ $# -gt 0 ]; then shift; fi
case $cmd in
    gen-std-sig)
        root=
        exclude=
        tree=
        while [ $# -gt 0 ]; do
            case $1 in
                --root)
                    [ $# -ge 2 ] || exit 2
                    root=$2; shift 2 ;;
                --root=*)
                    root=${1#--root=}; shift ;;
                --exclude-from)
                    [ $# -ge 2 ] || exit 2
                    exclude=$2; shift 2 ;;
                --exclude-from=*)
                    exclude=${1#--exclude-from=}; shift ;;
                -*)
                    shift ;;
                *)
                    tree=$1; shift ;;
            esac
        done
        mode=${STUB_BDEV_GEN_MODE:-ok}
        case $mode in
            ok)
                ;;
            unmatched)
                printf 'gen-std-sig: unmatched line: widget\n' >&2
                printf 'fn %s.demo\n' "$tree"
                exit 1 ;;
            unmatched-mixed)
                printf 'gen-std-sig: unmatched line: widget\n' >&2
                printf 'gen-std-sig: unmatched in service body: widget\n' >&2
                printf 'fn %s.demo\n' "$tree"
                exit 1 ;;
            unmatched-state)
                printf 'gen-std-sig: unmatched line: widget\n' >&2
                printf 'gen-std-sig: unmatched state: widget\n' >&2
                printf 'fn %s.demo\n' "$tree"
                exit 1 ;;
            unmatched-dirty)
                printf 'gen-std-sig: unmatched line: widget\n' >&2
                printf 'gen-std-sig: unmatched in service body: widget\n' >&2
                printf 'gen-std-sig: unterminated doc block\n' >&2
                printf 'fn %s.demo\n' "$tree"
                exit 1 ;;
            other-diag)
                printf 'gen-std-sig: unmatched line: widget\n' >&2
                printf 'gen-std-sig: something else\n' >&2
                printf 'fn %s.demo\n' "$tree"
                exit 1 ;;
            only-unterminated)
                printf 'gen-std-sig: unterminated doc block\n' >&2
                printf 'fn %s.demo\n' "$tree"
                exit 1 ;;
            unmatched-empty)
                printf 'gen-std-sig: unmatched line: widget\n' >&2
                printf '# comment only\n'
                exit 1 ;;
            empty)
                exit 0 ;;
            comment-only)
                printf '# comment only\n\n'
                exit 0 ;;
            *)
                printf 'stub bdev: unknown gen mode\n' >&2
                exit 2 ;;
        esac
        printf '# generated signature for %s\n' "$tree"
        printf 'fn %s.demo\n' "$tree"
        if [ -n "$exclude" ]; then
            printf 'const %s.exclude %s\n' "$tree" "$exclude"
        fi
        ;;
    gen-guide)
        g_root=
        g_out=
        while [ $# -gt 0 ]; do
            case $1 in
                --root) [ $# -ge 2 ] || exit 2; g_root=$2; shift 2 ;;
                --out) [ $# -ge 2 ] || exit 2; g_out=$2; shift 2 ;;
                *) exit 2 ;;
            esac
        done
        [ -n "$g_root" ] && [ -n "$g_out" ] && [ -d "$g_out" ] || exit 2
        case ${STUB_BDEV_GUIDE:-ok} in
            ok)
                printf 'language\t500\tBlood Language\tSyntax\n' > "$g_out/topics.tsv" || exit 2
                printf '# Blood Language\n' > "$g_out/language.md" || exit 2
                chmod 0600 "$g_out/language.md" || exit 2
                ;;
            fail) exit 1 ;;
            no-topics) printf '# Blood Language\n' > "$g_out/language.md" || exit 2 ;;
            no-cards) printf '# empty\n' > "$g_out/topics.tsv" || exit 2 ;;
            bad-name)
                printf 'language\t500\tBlood Language\tSyntax\n' > "$g_out/topics.tsv" || exit 2
                printf '# Bad\n' > "$g_out/Bad.md" || exit 2
                ;;
            symlink)
                printf 'language\t500\tBlood Language\tSyntax\n' > "$g_out/topics.tsv" || exit 2
                ln -s topics.tsv "$g_out/language.md" || exit 2
                ;;
            *) exit 2 ;;
        esac
        ;;
    release-diff)
        if [ "${1:-}" = --check ]; then
            shift
            file=
            max=65536
            while [ $# -gt 0 ]; do
                case $1 in
                    --max-bytes)
                        [ $# -ge 2 ] || exit 2
                        max=$2; shift 2 ;;
                    --max-bytes=*)
                        max=${1#--max-bytes=}; shift ;;
                    -*)
                        shift ;;
                    *)
                        file=$1; shift ;;
                esac
            done
            [ -n "$file" ] && [ -f "$file" ] && [ ! -L "$file" ] || exit 1
            bn=${file##*/}
            case ":${STUB_BDEV_REJECT:-}:" in
                *":$bn:"*) exit 1 ;;
            esac
            if [ "$max" -gt 0 ]; then
                sz=$(wc -c < "$file" | tr -d ' ')
                [ "$sz" -le "$max" ] || exit 1
            fi
            if LC_ALL=C tr -d '\000' < "$file" | cmp -s - "$file"; then
                :
            else
                exit 1
            fi
            exit 0
        fi
        old1=
        old2=
        new1=
        new2=
        nold=0
        nnew=0
        out=
        while [ $# -gt 0 ]; do
            case $1 in
                --old)
                    [ $# -ge 2 ] || exit 2
                    nold=$((nold + 1))
                    if [ "$nold" = 1 ]; then old1=$2; else old2=$2; fi
                    shift 2 ;;
                --old=*)
                    nold=$((nold + 1))
                    v=${1#--old=}
                    if [ "$nold" = 1 ]; then old1=$v; else old2=$v; fi
                    shift ;;
                --new)
                    [ $# -ge 2 ] || exit 2
                    nnew=$((nnew + 1))
                    if [ "$nnew" = 1 ]; then new1=$2; else new2=$2; fi
                    shift 2 ;;
                --new=*)
                    nnew=$((nnew + 1))
                    v=${1#--new=}
                    if [ "$nnew" = 1 ]; then new1=$v; else new2=$v; fi
                    shift ;;
                --out)
                    [ $# -ge 2 ] || exit 2
                    out=$2; shift 2 ;;
                --out=*)
                    out=${1#--out=}; shift ;;
                *)
                    shift ;;
            esac
        done
        [ -n "$out" ] || exit 1
        if [ -n "${STUB_BDEV_DIFF_FAIL:-}" ]; then
            exit 1
        fi
        printf '# stub api diff\n' > "$out" || exit 1
        printf 'old=%s,%s new=%s,%s\n' "$old1" "$old2" "$new1" "$new2" >> "$out"
        ;;
    ci)
        if [ "${1:-}" = api-diff ]; then
            exit "${STUB_BDEV_API_DIFF_RC:-0}"
        fi
        exit 0 ;;
    *)
        exit 0 ;;
esac
exit 0
STUB_BDEV_EOF
chmod 0755 "$bdev" || exit 2

ghstub=$work/bin/gh
cat > "$ghstub" <<'STUB_GH_EOF'
#!/bin/sh
set -u
_gh_nl='
'
log=${STUB_GH_LOG:-}
envlog=${STUB_GH_ENV_LOG:-}
if [ -n "$envlog" ]; then
    printf 'ENV GH_HOST=%s GH_TOKEN=%s GITHUB_TOKEN=%s GH_ENTERPRISE_TOKEN=%s GITHUB_ENTERPRISE_TOKEN=%s\n' "${GH_HOST:-}" "${GH_TOKEN:-}" "${GITHUB_TOKEN:-}" "${GH_ENTERPRISE_TOKEN:-}" "${GITHUB_ENTERPRISE_TOKEN:-}" >> "$envlog"
fi
if [ -n "$log" ]; then
    {
        printf 'CALL'
        for a in "$@"; do printf ' [%s]' "$a"; done
        printf '\n'
    } >> "$log"
fi
case ${1:-} in
    api)
        endpoint=${2:-}
        case $endpoint in
            repos/*/releases/tags/*)
                mode=${STUB_GH_RELEASE_MODE:-404}
                case $mode in
                    404)
                        printf '{"status":"404"}\n'
                        printf 'gh: Not Found (HTTP 404)\n' >&2
                        exit 1 ;;
                    500)
                        printf 'gh: Internal Server Error (HTTP 500)\n' >&2
                        exit 1 ;;
                    json)
                        cat "${STUB_GH_RELEASE_JSON:-/nonexistent}" ;;
                    *)
                        printf 'gh: stub unknown release mode\n' >&2
                        exit 1 ;;
                esac ;;
            repos/*/git/matching-refs/tags/*)
                mode=${STUB_GH_REFS_MODE:-empty}
                case $mode in
                    500)
                        printf 'gh: Internal Server Error (HTTP 500)\n' >&2
                        exit 1 ;;
                    empty)
                        printf '[]\n' ;;
                    json)
                        cat "${STUB_GH_REFS_JSON:-/nonexistent}" ;;
                    *)
                        printf 'gh: stub unknown refs mode\n' >&2
                        exit 1 ;;
                esac ;;
            *)
                printf 'gh: unexpected api endpoint %s\n' "$endpoint" >&2
                exit 1 ;;
        esac ;;
    release)
        if [ "${2:-}" != download ]; then
            printf 'gh: unexpected release subcommand %s\n' "${2:-}" >&2
            exit 1
        fi
        shift 2
        dl_dir=
        pats=
        while [ $# -gt 0 ]; do
            case $1 in
                -D)
                    [ $# -ge 2 ] || exit 1
                    dl_dir=$2; shift 2 ;;
                -D=*)
                    dl_dir=${1#-D=}; shift ;;
                -R)
                    [ $# -ge 2 ] || exit 1
                    shift 2 ;;
                -R=*)
                    shift ;;
                -p)
                    [ $# -ge 2 ] || exit 1
                    [ -n "$2" ] || exit 1
                    case $2 in
                        *"$_gh_nl"*|*\\*)
                            printf 'gh: invalid download pattern\n' >&2
                            exit 1 ;;
                    esac
                    if [ -z "$pats" ]; then pats=$2; else pats="$pats
$2"; fi
                    shift 2 ;;
                -p=*)
                    _pat=${1#-p=}
                    [ -n "$_pat" ] || exit 1
                    case $_pat in
                        *"$_gh_nl"*|*\\*)
                            printf 'gh: invalid download pattern\n' >&2
                            exit 1 ;;
                    esac
                    if [ -z "$pats" ]; then pats=$_pat; else pats="$pats
$_pat"; fi
                    shift ;;
                *)
                    shift ;;
            esac
        done
        [ -n "$dl_dir" ] || exit 1
        [ -n "$pats" ] || { printf 'gh: missing download pattern\n' >&2; exit 1; }
        if [ "${STUB_GH_DOWNLOAD_FAIL:-0}" = 1 ]; then
            printf 'gh: download failed\n' >&2
            exit 1
        fi
        [ -n "${STUB_GH_DL_DIR:-}" ] || exit 1
        printf '%s\n' "$pats" | while IFS= read -r pat; do
            case $pat in
                ''|*/*|.|..)
                    printf 'gh: invalid download pattern %s\n' "$pat" >&2
                    exit 1 ;;
            esac
            [ -f "$STUB_GH_DL_DIR/$pat" ] || {
                printf 'gh: asset not found %s\n' "$pat" >&2
                exit 1
            }
            cp "$STUB_GH_DL_DIR/$pat" "$dl_dir/$pat" || exit 1
        done || exit 1
        ;;
    *)
        exit 1 ;;
esac
exit 0
STUB_GH_EOF
chmod 0755 "$ghstub" || exit 2
stub_path=$work/bin:$PATH

# --- template fake repository ----------------------------------------------------------------
template=$work/template
mkdir -p "$template/skills/blood/references" || exit 2
cp "$root/README.md" "$template/README.md" || exit 2
cp "$root/skills/blood/SKILL.md" "$template/skills/blood/SKILL.md" || exit 2
printf '# Std reference\n\nStub reference for staging tests.\n' > "$template/skills/blood/references/std.md" || exit 2
printf '#!/bin/sh\nexit 1\n' > "$template/skills/blood/check-examples" || exit 2
printf '#!/bin/sh\nexit 1\n' > "$template/skills/blood/gen-errors" || exit 2
printf '#!/bin/sh\nexit 1\n' > "$template/skills/blood/gen-std-sig" || exit 2
printf 'junk\n' > "$template/skills/blood/.DS_Store" || exit 2
printf 'junk\n' > "$template/skills/blood/._foo" || exit 2
printf 'stale std\n' > "$template/skills/blood/std.sig" || exit 2
printf 'stale pkg\n' > "$template/skills/blood/pkg.sig" || exit 2
printf '0.0.1\n' > "$template/skills/blood/.version" || exit 2

new_root() { # name -> temp fake repo path
    _nr=$work/root-$1
    rm -rf -- "$_nr"
    mkdir -p "$_nr" || exit 2
    cp -R "$template/." "$_nr/" || exit 2
    printf '%s\n' "$_nr"
}

# --- 1. stamp-doc readme ---------------------------------------------------------------------
cp "$root/README.md" "$work/readme-in.md" || exit 2
run_ok "--stamp-doc readme copies a real README without pins unchanged" sh "$stage" --stamp-doc readme 9.8.7 "$work/readme-in.md" "$work/readme-out.md"
assert_ok "readme output is byte-identical to input" cmp -s "$work/readme-in.md" "$work/readme-out.md"
assert_ok "readme trailing newline is preserved" ends_with_newline "$work/readme-out.md"

# --- 2. stamp-doc skill ----------------------------------------------------------------------
cp "$root/skills/blood/SKILL.md" "$work/skill-in.md" || exit 2
run_ok "--stamp-doc skill stamps a real SKILL copy to 9.8.7" sh "$stage" --stamp-doc skill 9.8.7 "$work/skill-in.md" "$work/skill-out.md"
assert_ok "skill snapshot line is rewritten" grep -qF 'The `v9.8.7` snapshot matches the syntax below.' "$work/skill-out.md"
assert_ok "skill ver= line is rewritten" grep -qxF '  ver=9.8.7' "$work/skill-out.md"
assert_ok "skill non-pinned v0.0.17+ line is untouched" grep -qF '(`v0.0.17`+)' "$work/skill-out.md"
assert_ok "skill every ver= line equals 9.8.7" install_versions_ok "$work/skill-out.md" 9.8.7
assert_ok "skill seed-pin notes match 9.8.7" seed_pin_ok "$work/skill-out.md" 9.8.7
assert_ok "skill names v9.8.7" grep -qF '`v9.8.7`' "$work/skill-out.md"
assert_ok "skill only the two pinned lines changed" test "$(changed_lines "$work/skill-in.md" "$work/skill-out.md")" = 2
assert_ok "skill trailing newline is preserved" ends_with_newline "$work/skill-out.md"

# Exercise the other pinned-note forms separately from the current skill.
cat > "$work/skill-legacy-in.md" <<'EOF' || exit 2
  ver=1.2.3
*(Note: `v1.2.3` archives are pending publication on public `example/repo` Releases; until
The `v1.2.3` snapshot matches the syntax below.
Build from source if no `v1.2.3` archive is published yet.
Closures (`v0.0.17`+).
EOF
cat > "$work/skill-legacy-want.md" <<'EOF' || exit 2
  ver=9.8.7
*(Note: `v9.8.7` archives are pending publication on public `example/repo` Releases; until
The `v9.8.7` snapshot matches the syntax below.
Build from source if no `v9.8.7` archive is published yet.
Closures (`v0.0.17`+).
EOF
run_ok "--stamp-doc skill stamps the legacy fixture to 9.8.7" sh "$stage" --stamp-doc skill 9.8.7 "$work/skill-legacy-in.md" "$work/skill-legacy-out.md"
assert_ok "legacy fixture output is exact" cmp -s "$work/skill-legacy-want.md" "$work/skill-legacy-out.md"

# --- 3. stamp-doc edge controls --------------------------------------------------------------
printf '*(Note: `v0.1.2` archives are pending publication on public `example/repo` Releases; until\n  ver=0.1.2' > "$work/nonl.md" || exit 2
run_ok "--stamp-doc skips adding a trailing newline" sh "$stage" --stamp-doc skill 9.8.7 "$work/nonl.md" "$work/nonl-out.md"
assert_false "stamp-doc output keeps the missing trailing newline" ends_with_newline "$work/nonl-out.md"
printf '*(Note: `v9.8.7` archives are pending publication on public `example/repo` Releases; until\n  ver=9.8.7' > "$work/nonl-want.md" || exit 2
assert_ok "stamp-doc without trailing newline has exact bytes" cmp -s "$work/nonl-out.md" "$work/nonl-want.md"

printf '# Blood\nno trailing newline' > "$work/readme-nonl.md" || exit 2
run_ok "--stamp-doc readme skips adding a trailing newline" sh "$stage" --stamp-doc readme 9.8.7 "$work/readme-nonl.md" "$work/readme-nonl-out.md"
assert_ok "stamp-doc readme without trailing newline has exact bytes" cmp -s "$work/readme-nonl.md" "$work/readme-nonl-out.md"

printf '# Blood\nno pins\n' > "$work/readme-inplace.md" || exit 2
cp "$work/readme-inplace.md" "$work/readme-inplace-want.md" || exit 2
run_ok "--stamp-doc readme supports in-place input == output" sh "$stage" --stamp-doc readme 9.8.7 "$work/readme-inplace.md" "$work/readme-inplace.md"
assert_ok "in-place readme copy keeps exact bytes" cmp -s "$work/readme-inplace.md" "$work/readme-inplace-want.md"

printf '  ver=0.1.2\n| Operation | Blood 0.1.2 | Cargo 1.100.1 |\n' > "$work/bench-in.md" || exit 2
run_ok "--stamp-doc skill preserves a non-pinned benchmark header row" sh "$stage" --stamp-doc skill 9.8.7 "$work/bench-in.md" "$work/bench-out.md"
assert_ok "benchmark header row keeps its old version" grep -qxF '| Operation | Blood 0.1.2 | Cargo 1.100.1 |' "$work/bench-out.md"
assert_ok "benchmark fixture ver= line is rewritten" grep -qxF '  ver=9.8.7' "$work/bench-out.md"

printf '  ver=0.1.2\nline\n' > "$work/inplace.md" || exit 2
run_ok "--stamp-doc skill supports in-place input == output" sh "$stage" --stamp-doc skill 9.8.7 "$work/inplace.md" "$work/inplace.md"
assert_ok "in-place stamp rewrote the ver= line" grep -qxF '  ver=9.8.7' "$work/inplace.md"
assert_ok "in-place stamp kept the rest of the file" grep -qxF 'line' "$work/inplace.md"

printf 'only a seed note `v0.1.2` is pinned in `.github/release/seed.json`\n' > "$work/missing-ver.md" || exit 2
run_bad "--stamp-doc skill rejects a missing ver= line" sh "$stage" --stamp-doc skill 9.8.7 "$work/missing-ver.md" "$work/missing-ver-out.md"
assert_ok "missing ver= error names ver=" grep -q 'ver=' "$last_err"
assert_false "missing ver= writes no output file" test -e "$work/missing-ver-out.md"

for badver in 9.8 v9.8.7 9.8.7-rc1 01.2.3; do
    run_bad "--stamp-doc rejects non-semver version $badver" sh "$stage" --stamp-doc readme "$badver" "$work/inplace.md" "$work/badver-out.md"
done

printf '  ver=0.1.2\n' > "$work/nul.md" || exit 2
printf '\000' >> "$work/nul.md" || exit 2
run_bad "--stamp-doc rejects NUL bytes in input" sh "$stage" --stamp-doc readme 9.8.7 "$work/nul.md" "$work/nul-out.md"
assert_ok "NUL error names NUL" grep -q 'NUL' "$last_err"

printf '  ver=0.1.2\n' > "$work/symlink-target.md" || exit 2
ln -s "$work/symlink-target.md" "$work/symlink-input.md" || exit 2
run_bad "--stamp-doc rejects a symlink input" sh "$stage" --stamp-doc readme 9.8.7 "$work/symlink-input.md" "$work/symlink-out.md"
assert_ok "symlink input error names non-symlink" grep -q 'non-symlink' "$last_err"

# Direct --stamp-doc use of the helper works without GH_TOKEN and matches the staged output.
run_ok "compiler-seed-pr.sh --stamp-doc readme works directly without GH_TOKEN" env -u GH_TOKEN bash "$seed_pr" --stamp-doc readme 9.8.7 "$work/readme-in.md" "$work/readme-direct.md"
assert_ok "direct --stamp-doc readme matches stage --stamp-doc output" cmp -s "$work/readme-direct.md" "$work/readme-out.md"
run_ok "compiler-seed-pr.sh --stamp-doc skill works directly without GH_TOKEN" env -u GH_TOKEN bash "$seed_pr" --stamp-doc skill 9.8.7 "$work/skill-in.md" "$work/skill-direct.md"
assert_ok "direct --stamp-doc skill matches stage --stamp-doc output" cmp -s "$work/skill-direct.md" "$work/skill-out.md"

# --- 4. --stage draft mode -------------------------------------------------------------------
r_draft=$(new_root draft)
share_draft=$work/draft-share
readme_draft=$work/draft-out/README.md
upgrade_draft=$work/draft-out/UPGRADE.md
diff_draft=$work/draft-out/api-diff.txt
tar_draft=$work/draft-out/api-sigs.tar.gz
log_draft=$work/draft-bdev.log
: > "$log_draft"
run_ok "--stage draft mode succeeds with a stub bdev" env STUB_BDEV_LOG="$log_draft" sh "$stage" --stage \
    --root "$r_draft" --version 9.8.7 --bdev "$bdev" \
    --share-out "$share_draft" --readme-out "$readme_draft" \
    --upgrade-out "$upgrade_draft" --diff-out "$diff_draft" --sigs-tar-out "$tar_draft" --epoch 0
assert_ok "stage wrote stamped share skill" test -f "$share_draft/skill/SKILL.md"
assert_ok "staged skill ver= lines equal 9.8.7" install_versions_ok "$share_draft/skill/SKILL.md" 9.8.7
assert_ok "staged skill keeps non-pinned line" grep -qF '(`v0.0.17`+)' "$share_draft/skill/SKILL.md"
assert_ok "staged skill keeps trailing newline" ends_with_newline "$share_draft/skill/SKILL.md"
printf '9.8.7\n' > "$work/want-version" || exit 2
assert_ok "stage wrote exact .version bytes" cmp -s "$share_draft/skill/.version" "$work/want-version"
assert_ok "stage wrote generated std.sig" grep -qxF 'fn std.demo' "$share_draft/skill/std.sig"
assert_ok "stage wrote generated pkg.sig" grep -qxF 'fn pkg.demo' "$share_draft/skill/pkg.sig"
assert_false "stage did not reuse stale std.sig" grep -qF 'stale' "$share_draft/skill/std.sig"
assert_false "stage did not reuse stale pkg.sig" grep -qF 'stale' "$share_draft/skill/pkg.sig"
assert_false "stage did not reuse stale .version" grep -qF '0.0.1' "$share_draft/skill/.version"
assert_ok "stage copied references/std.md" cmp -s "$share_draft/skill/references/std.md" "$template/skills/blood/references/std.md"
for skip_name in check-examples gen-errors gen-std-sig .DS_Store ._foo; do
    assert_false "stage skipped $skip_name" test -e "$share_draft/skill/$skip_name"
done
assert_ok "stage wrote guide/topics.tsv" test -f "$share_draft/guide/topics.tsv"
assert_ok "stage wrote guide/language.md with mode 0644" test "$(mode_of "$share_draft/guide/language.md")" = 644
assert_ok "stage wrote the draft UPGRADE.md placeholder" grep -qF 'Draft check build: `releases/pending/v9.8.7.upgrade.md` has not been added yet.' "$share_draft/migrations/UPGRADE.md"
printf '%s\n' '# initial release: no prior baseline' '# full API signatures are in std.sig and pkg.sig' > "$work/want-initial-diff.txt" || exit 2
assert_ok "stage wrote the initial-release api-diff.txt" cmp -s "$share_draft/migrations/api-diff.txt" "$work/want-initial-diff.txt"
assert_ok "stage copied README.md unchanged" cmp -s "$root/README.md" "$readme_draft"
assert_ok "staged README keeps trailing newline" ends_with_newline "$readme_draft"
assert_ok "--upgrade-out matches the staged upgrade" cmp -s "$upgrade_draft" "$share_draft/migrations/UPGRADE.md"
assert_ok "--diff-out matches the staged api-diff" cmp -s "$diff_draft" "$share_draft/migrations/api-diff.txt"
assert_ok "--sigs-tar-out exists" test -f "$tar_draft"
if tar -tf "$tar_draft" > "$work/tar-list" 2>"$work/tar-err"; then :; else : > "$work/tar-list"; fi
if tar -tvf "$tar_draft" > "$work/tar-long" 2>>"$work/tar-err"; then :; else : > "$work/tar-long"; fi
printf 'pkg.sig\nstd.sig\n' > "$work/want-tar-list" || exit 2
assert_ok "api-sigs.tar.gz lists only pkg.sig then std.sig" cmp -s "$work/tar-list" "$work/want-tar-list"
assert_ok "api-sigs.tar.gz has two regular members with public owners" tar_owners_ok "$work/tar-long"

share_draft2=$work/draft-share2
readme_draft2=$work/draft-out2/README.md
tar_draft2=$work/draft-out2/api-sigs.tar.gz
run_ok "--stage draft mode second run succeeds at --epoch 0" env STUB_BDEV_LOG="$log_draft" sh "$stage" --stage \
    --root "$r_draft" --version 9.8.7 --bdev "$bdev" \
    --share-out "$share_draft2" --readme-out "$readme_draft2" \
    --sigs-tar-out "$tar_draft2" --epoch 0
assert_ok "api-sigs.tar.gz bytes are deterministic across runs" cmp -s "$tar_draft" "$tar_draft2"

# --- 5. --require-upgrade controls -----------------------------------------------------------
r_up=$(new_root upgrade)
write_file_size() {
    _wfs_file=$1
    _wfs_size=$2
    printf '# Upgrading to Blood 9.8.7\n' > "$_wfs_file" || exit 2
    _wfs_have=$(wc -c < "$_wfs_file" | tr -d ' ')
    _wfs_need=$((_wfs_size - _wfs_have))
    _wfs_blocks=$((_wfs_need / 1024))
    _wfs_rem=$((_wfs_need % 1024))
    if [ "$_wfs_blocks" -gt 0 ]; then
        dd if=/dev/zero bs=1024 count="$_wfs_blocks" 2>/dev/null | tr '\000' 'x' >> "$_wfs_file" || exit 2
    fi
    if [ "$_wfs_rem" -gt 0 ]; then
        dd if=/dev/zero bs=1 count="$_wfs_rem" 2>/dev/null | tr '\000' 'x' >> "$_wfs_file" || exit 2
    fi
}
write_pending_small() {
    _wps_root=$1
    mkdir -p "$_wps_root/releases/pending" || exit 2
    printf '# Upgrading to Blood 9.8.7\n\nMigration sheet.\n' > "$_wps_root/releases/pending/v9.8.7.upgrade.md" || exit 2
    printf '# Blood 9.8.7\n\nUser-facing release notes.\n' > "$_wps_root/releases/pending/v9.8.7.md" || exit 2
}
write_pending_size() {
    _wpz_root=$1
    _wpz_size=$2
    write_pending_small "$_wpz_root"
    write_file_size "$_wpz_root/releases/pending/v9.8.7.upgrade.md" "$_wpz_size"
}
rm -rf -- "$r_up/releases"
run_bad "--stage --require-upgrade fails when pending upgrade guide is missing" sh "$stage" --stage --root "$r_up" --version 9.8.7 --bdev "$bdev" --share-out "$work/up-missing-share" --readme-out "$work/up-missing/README.md" --require-upgrade
assert_ok "missing pending error names missing required upgrade guide" grep -q 'missing required upgrade guide' "$last_err"

rm -rf -- "$r_up/releases"
write_pending_small "$r_up"
rm -f -- "$r_up/releases/pending/v9.8.7.md"
run_bad "--stage --require-upgrade fails when pending release notes are missing" sh "$stage" --stage --root "$r_up" --version 9.8.7 --bdev "$bdev" --share-out "$work/up-missing-notes-share" --readme-out "$work/up-missing-notes/README.md" --require-upgrade
assert_ok "missing notes error names missing required release notes" grep -q 'missing required release notes' "$last_err"

rm -rf -- "$r_up/releases"
write_pending_small "$r_up"
run_ok "--stage --require-upgrade passes with small pending files" sh "$stage" --stage --root "$r_up" --version 9.8.7 --bdev "$bdev" --share-out "$work/up-small-share" --readme-out "$work/up-small/README.md" --upgrade-out "$work/up-small/UPGRADE.md" --require-upgrade
assert_ok "pending upgrade guide is copied as UPGRADE.md" cmp -s "$work/up-small/UPGRADE.md" "$r_up/releases/pending/v9.8.7.upgrade.md"
assert_ok "user-facing release notes are not copied as UPGRADE.md" test ! -e "$work/up-small-share/migrations/v9.8.7.md"

rm -rf -- "$r_up/releases"
write_pending_size "$r_up" 65536
assert_ok "65536-byte pending upgrade fixture has exact size" test "$(wc -c < "$r_up/releases/pending/v9.8.7.upgrade.md" | tr -d ' ')" = 65536
run_ok "--stage --require-upgrade accepts exactly 65536 bytes" sh "$stage" --stage --root "$r_up" --version 9.8.7 --bdev "$bdev" --share-out "$work/up-65536-share" --readme-out "$work/up-65536/README.md" --require-upgrade

rm -rf -- "$r_up/releases"
write_pending_size "$r_up" 65537
run_bad "--stage --require-upgrade rejects 65537-byte upgrade guide" sh "$stage" --stage --root "$r_up" --version 9.8.7 --bdev "$bdev" --share-out "$work/up-65537-share" --readme-out "$work/up-65537/README.md" --require-upgrade
assert_ok "oversized pending upgrade fails release-diff validation" grep -q 'release-diff validation failed' "$last_err"

rm -rf -- "$r_up/releases"
write_pending_small "$r_up"
write_file_size "$r_up/releases/pending/v9.8.7.md" 70000
run_ok "--stage --require-upgrade accepts uncapped (>64 KiB) user-facing release notes" sh "$stage" --stage --root "$r_up" --version 9.8.7 --bdev "$bdev" --share-out "$work/up-bignotes-share" --readme-out "$work/up-bignotes/README.md" --upgrade-out "$work/up-bignotes/UPGRADE.md" --require-upgrade
assert_ok "UPGRADE.md stays equal to upgrade guide with large release notes" cmp -s "$work/up-bignotes/UPGRADE.md" "$r_up/releases/pending/v9.8.7.upgrade.md"

rm -rf -- "$r_up/releases"
write_pending_small "$r_up"
: > "$r_up/releases/pending/v9.8.7.upgrade.md" || exit 2
run_bad "--stage rejects empty pending upgrade guide" sh "$stage" --stage --root "$r_up" --version 9.8.7 --bdev "$bdev" --share-out "$work/up-empty-share" --readme-out "$work/up-empty/README.md" --require-upgrade
assert_ok "empty pending upgrade error names empty" grep -q 'empty' "$last_err"

rm -rf -- "$r_up/releases"
write_pending_small "$r_up"
printf '   \n\t\n' > "$r_up/releases/pending/v9.8.7.md" || exit 2
run_bad "--stage rejects whitespace-only pending release notes" sh "$stage" --stage --root "$r_up" --version 9.8.7 --bdev "$bdev" --share-out "$work/up-ws-notes-share" --readme-out "$work/up-ws-notes/README.md" --require-upgrade
assert_ok "whitespace-only pending notes error names empty" grep -q 'empty' "$last_err"

rm -rf -- "$r_up/releases"
write_pending_small "$r_up"
rm -f -- "$r_up/releases/pending/v9.8.7.upgrade.md"
printf '# Upgrading to Blood 9.8.7\n' > "$work/pending-target.md" || exit 2
ln -s "$work/pending-target.md" "$r_up/releases/pending/v9.8.7.upgrade.md" || exit 2
run_bad "--stage rejects symlinked pending upgrade guide" sh "$stage" --stage --root "$r_up" --version 9.8.7 --bdev "$bdev" --share-out "$work/up-link-share" --readme-out "$work/up-link/README.md" --require-upgrade
assert_ok "symlinked pending upgrade error names not a regular file" grep -q 'not a regular file' "$last_err"

rm -rf -- "$r_up/releases"
write_pending_small "$r_up"
rm -f -- "$r_up/releases/pending/v9.8.7.md"
ln -s "$work/pending-target.md" "$r_up/releases/pending/v9.8.7.md" || exit 2
run_bad "--stage rejects symlinked pending release notes" sh "$stage" --stage --root "$r_up" --version 9.8.7 --bdev "$bdev" --share-out "$work/up-link-notes-share" --readme-out "$work/up-link-notes/README.md" --require-upgrade
assert_ok "symlinked pending notes error names not a regular file" grep -q 'not a regular file' "$last_err"

rm -rf -- "$r_up/releases"
write_pending_small "$r_up"
printf '\000' >> "$r_up/releases/pending/v9.8.7.upgrade.md" || exit 2
run_bad "--stage rejects pending upgrade guide containing NUL" sh "$stage" --stage --root "$r_up" --version 9.8.7 --bdev "$bdev" --share-out "$work/up-nul-share" --readme-out "$work/up-nul/README.md" --require-upgrade
assert_ok "NUL pending upgrade error names NUL" grep -q 'NUL' "$last_err"

rm -rf -- "$r_up/releases"
write_pending_small "$r_up"
printf '\000' >> "$r_up/releases/pending/v9.8.7.md" || exit 2
run_bad "--stage rejects pending release notes containing NUL" sh "$stage" --stage --root "$r_up" --version 9.8.7 --bdev "$bdev" --share-out "$work/up-nul-notes-share" --readme-out "$work/up-nul-notes/README.md" --require-upgrade
assert_ok "NUL pending notes error names NUL" grep -q 'NUL' "$last_err"

# Staged share/guide validation (via bdev gen-guide) and collision check
r_guide=$(new_root guide)
for gmode in fail no-topics no-cards bad-name symlink; do
    run_bad "--stage rejects gen-guide mode $gmode" env STUB_BDEV_GUIDE="$gmode" sh "$stage" --stage \
        --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
        --share-out "$work/guide-$gmode-share" --readme-out "$work/guide-$gmode/README.md"
done
run_bad "--stage fails when release-diff --check rejects guide/topics.tsv" env STUB_BDEV_REJECT=topics.tsv sh "$stage" --stage \
    --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
    --share-out "$work/guide-rej-share" --readme-out "$work/guide-rej/README.md"
assert_ok "rejected guide/topics.tsv names leak check" grep -q 'leak check failed for' "$last_err"
run_bad "--stage refuses --readme-out inside share-out/guide" sh "$stage" --stage \
    --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
    --share-out "$work/guide-col-share" --readme-out "$work/guide-col-share/guide/README.md"
mkdir -p "$r_guide/docs/guide" || exit 2
printf 'keep\t500\tKeep\tOriginal\n' > "$r_guide/docs/guide/topics.tsv" || exit 2
printf '# Keep uncommitted\n' > "$r_guide/docs/guide/keep.md" || exit 2
for bad_share in "$r_guide/docs" "$r_guide/docs/." "$r_guide/docs/guide" "$r_guide/releases"; do
    run_bad "--stage refuses --share-out overlapping source ($bad_share)" sh "$stage" --stage \
        --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
        --share-out "$bad_share" --readme-out "$work/guide-alias/README.md"
done
assert_ok "source docs/guide/topics.tsv survives refusal" grep -qF 'Original' "$r_guide/docs/guide/topics.tsv"
assert_ok "source docs/guide/keep.md survives refusal" grep -qF '# Keep uncommitted' "$r_guide/docs/guide/keep.md"
assert_false "no nested docs/guide/guide created" test -e "$r_guide/docs/guide/guide"
mkdir -p "$work/guide-anc/guide" || exit 2
cp -R "$r_guide" "$work/guide-anc/guide/repo" || exit 2
run_bad "--stage refuses --share-out whose guide subdir contains --root" sh "$stage" --stage \
    --root "$work/guide-anc/guide/repo" --version 9.8.7 --bdev "$bdev" \
    --share-out "$work/guide-anc" --readme-out "$work/guide-alias/README.md"
assert_ok "ancestor-overlap repo survives refusal" test -f "$work/guide-anc/guide/repo/docs/guide/keep.md"
# Alias surviving physical-path normalization (e.g. bind mount): distinct path, identical dev:ino.
real_stat=$(command -v stat) || exit 2
mkdir -p "$work/stat-shim" "$work/bind-docs/guide" "$work/bind-anc/guide" || exit 2
printf '# Bind keep\n' > "$work/bind-docs/guide/keep.md" || exit 2
printf '# Bind anc keep\n' > "$work/bind-anc/guide/keep.md" || exit 2
cat > "$work/stat-shim/stat" <<'EOF'
#!/bin/sh
if [ "$#" -ge 5 ] && [ "$4" = "--" ]; then
    f1=$1; f2=$2; f3=$3; shift 4
    for p in "$@"; do
        if [ -n "${ALIAS_FROM:-}" ] && [ "$p" = "$ALIAS_FROM" ]; then
            if [ -n "${STAT_FAKE_ID:-}" ]; then
                printf '%s\n' "$STAT_FAKE_ID"
                continue
            fi
            p=$ALIAS_TO
        fi
        "$REAL_STAT" "$f1" "$f2" "$f3" -- "$p" || exit $?
    done
    exit 0
fi
exec "$REAL_STAT" "$@"
EOF
chmod +x "$work/stat-shim/stat" || exit 2
r_guide_phys=$(CDPATH='' cd -P -- "$r_guide" && pwd -P) || exit 2
bind_docs_phys=$(CDPATH='' cd -P -- "$work/bind-docs" && pwd -P) || exit 2
bind_anc_phys=$(CDPATH='' cd -P -- "$work/bind-anc" && pwd -P) || exit 2
run_bad "--stage refuses bind-mount alias of docs/guide" env PATH="$work/stat-shim:$PATH" \
    REAL_STAT="$real_stat" ALIAS_FROM="$bind_docs_phys/guide" ALIAS_TO="$r_guide_phys/docs/guide" \
    sh "$stage" --stage --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
    --share-out "$bind_docs_phys" --readme-out "$work/guide-alias/README.md"
assert_ok "bind-mount alias error names overlap" grep -qF "overlapping source directory" "$last_err"
assert_ok "bind-mount alias guide/keep.md survives refusal" test -f "$bind_docs_phys/guide/keep.md"
run_bad "--stage refuses --share-out nested inside bind-mount alias of docs/guide" env PATH="$work/stat-shim:$PATH" \
    REAL_STAT="$real_stat" ALIAS_FROM="$bind_docs_phys/guide" ALIAS_TO="$r_guide_phys/docs/guide" \
    sh "$stage" --stage --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
    --share-out "$bind_docs_phys/guide/newsub" --readme-out "$work/guide-alias/README.md"
assert_ok "nested bind-mount alias error names overlap" grep -qF "overlapping source directory docs/guide" "$last_err"
assert_false "no subdir created inside bind-mount alias" test -e "$bind_docs_phys/guide/newsub"
run_bad "--stage refuses --share-out whose guide subdir aliases a source ancestor" env PATH="$work/stat-shim:$PATH" \
    REAL_STAT="$real_stat" ALIAS_FROM="$bind_anc_phys/guide" ALIAS_TO="$r_guide_phys" \
    sh "$stage" --stage --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
    --share-out "$bind_anc_phys" --readme-out "$work/guide-alias/README.md"
assert_ok "bind-mount ancestor error names overlap" grep -qF "overlapping source directory" "$last_err"
assert_ok "bind-mount ancestor guide/keep.md survives refusal" test -f "$bind_anc_phys/guide/keep.md"
bind_docs_dev=$("$real_stat" -c '%d' -- "$bind_docs_phys" 2>/dev/null || "$real_stat" -f '%d' -- "$bind_docs_phys") || exit 2
run_bad "--stage fails closed when stat reports zero inode" env PATH="$work/stat-shim:$PATH" \
    REAL_STAT="$real_stat" STAT_FAKE_ID="$bind_docs_dev:0" ALIAS_FROM="$bind_docs_phys/guide" \
    sh "$stage" --stage --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
    --share-out "$bind_docs_phys" --readme-out "$work/guide-alias/README.md"
assert_ok "zero-inode error names staged directory inspection" grep -qF "cannot inspect staged directory" "$last_err"
assert_ok "zero-inode refusal preserves guide/keep.md" test -f "$bind_docs_phys/guide/keep.md"
mkdir -p "$work/bind-desc/guide/old" "$work/bind-refs" "$work/guide-sym-target" "$work/guide-sym-share" || exit 2
printf '# Desc keep\n' > "$work/bind-desc/guide/old/keep.md" || exit 2
printf '# Sym keep\n' > "$work/guide-sym-target/keep.md" || exit 2
ln -s "$work/guide-sym-target" "$work/guide-sym-share/guide" || exit 2
bind_desc_phys=$(CDPATH='' cd -P -- "$work/bind-desc" && pwd -P) || exit 2
bind_refs_phys=$(CDPATH='' cd -P -- "$work/bind-refs" && pwd -P) || exit 2
for alias_target in "$r_guide_phys/docs/guide" "$r_guide_phys" "$r_guide_phys/skills/blood/references"; do
    run_bad "--stage refuses descendant alias below guide ($alias_target)" env PATH="$work/stat-shim:$PATH" \
        REAL_STAT="$real_stat" ALIAS_FROM="$bind_desc_phys/guide/old" ALIAS_TO="$alias_target" \
        sh "$stage" --stage --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
        --share-out "$bind_desc_phys" --readme-out "$work/guide-alias/README.md"
    assert_ok "descendant alias error names overlap" grep -qF "overlapping source directory" "$last_err"
    assert_ok "descendant alias sentinel survives refusal" test -f "$bind_desc_phys/guide/old/keep.md"
done
run_bad "--stage refuses --share-out aliasing source subdir" env PATH="$work/stat-shim:$PATH" \
    REAL_STAT="$real_stat" ALIAS_FROM="$bind_refs_phys" ALIAS_TO="$r_guide_phys/skills/blood/references" \
    sh "$stage" --stage --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
    --share-out "$bind_refs_phys/newsub" --readme-out "$work/guide-alias/README.md"
assert_ok "source-subdir alias error names overlap" grep -qF "overlapping source directory skills/blood" "$last_err"
assert_false "no subdir created inside source-subdir alias" test -e "$bind_refs_phys/newsub"
run_bad "--stage refuses cross-filesystem mount below guide" env PATH="$work/stat-shim:$PATH" \
    REAL_STAT="$real_stat" STAT_FAKE_ID=999999999999:42 ALIAS_FROM="$bind_desc_phys/guide/old" \
    sh "$stage" --stage --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
    --share-out "$bind_desc_phys" --readme-out "$work/guide-alias/README.md"
assert_ok "cross-fs error names filesystem boundary" grep -qF "crossing filesystem boundary" "$last_err"
assert_ok "cross-fs sentinel survives refusal" test -f "$bind_desc_phys/guide/old/keep.md"
bind_desc_dev=$("$real_stat" -c '%d' -- "$bind_desc_phys" 2>/dev/null || "$real_stat" -f '%d' -- "$bind_desc_phys") || exit 2
run_bad "--stage fails closed on zero inode below guide" env PATH="$work/stat-shim:$PATH" \
    REAL_STAT="$real_stat" STAT_FAKE_ID="$bind_desc_dev:0" ALIAS_FROM="$bind_desc_phys/guide/old" \
    sh "$stage" --stage --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
    --share-out "$bind_desc_phys" --readme-out "$work/guide-alias/README.md"
assert_ok "descendant zero-inode error names staged directory inspection" grep -qF "cannot inspect staged directory" "$last_err"
assert_ok "descendant zero-inode refusal preserves sentinel" test -f "$bind_desc_phys/guide/old/keep.md"
nl_dir=$(printf '%s/guide/a\nb' "$bind_desc_phys")
if mkdir "$nl_dir" 2>/dev/null; then
    printf '# NL keep\n' > "$nl_dir/keep.md" || exit 2
    run_bad "--stage refuses newline-named descendant alias below guide" env PATH="$work/stat-shim:$PATH" \
        REAL_STAT="$real_stat" ALIAS_FROM="$nl_dir" ALIAS_TO="$r_guide_phys/docs/guide" \
        sh "$stage" --stage --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
        --share-out "$bind_desc_phys" --readme-out "$work/guide-alias/README.md"
    assert_ok "newline-named alias error names overlap" grep -qF "overlapping source directory" "$last_err"
    assert_ok "newline-named alias sentinel survives refusal" test -f "$nl_dir/keep.md"
    rm -rf -- "$nl_dir" || exit 2
fi
if [ "$(id -u)" -ne 0 ]; then
    chmod 000 "$bind_desc_phys/guide/old" || exit 2
    if ! ls "$bind_desc_phys/guide/old" >/dev/null 2>&1; then
        run_bad "--stage fails closed on unreadable subdir below guide" sh "$stage" --stage \
            --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
            --share-out "$bind_desc_phys" --readme-out "$work/guide-alias/README.md"
        if [ -e "$bind_desc_phys/guide/old" ]; then
            chmod 0755 "$bind_desc_phys/guide/old" || exit 2
        fi
        assert_ok "unreadable subdir sentinel survives refusal" test -f "$bind_desc_phys/guide/old/keep.md"
    else
        chmod 0755 "$bind_desc_phys/guide/old" || exit 2
    fi
fi
run_ok "--stage unlinks unrelated symlinked share-out/guide without traversing" sh "$stage" --stage \
    --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
    --share-out "$work/guide-sym-share" --readme-out "$work/guide-sym-readme/README.md"
assert_ok "symlink target keep.md untouched" test -f "$work/guide-sym-target/keep.md"
assert_ok "share-out/guide replaced by real directory" test -d "$work/guide-sym-share/guide"
assert_false "share-out/guide is no longer a symlink" test -L "$work/guide-sym-share/guide"
mkdir -p "$work/guide-stale-share/guide" || exit 2
printf 'stale\n' > "$work/guide-stale-share/guide/old.md" || exit 2
run_ok "--stage clears stale share-out/guide files" sh "$stage" --stage \
    --root "$r_guide" --version 9.8.7 --bdev "$bdev" \
    --share-out "$work/guide-stale-share" --readme-out "$work/guide-stale/README.md"
assert_false "stale guide/old.md removed" test -e "$work/guide-stale-share/guide/old.md"

# Optional releases/migrations/to-X.Y.Z.blood staging
r_mig=$(new_root rel-migrations)
mkdir -p "$r_mig/releases/migrations" || exit 2
printf 'Migration { to: "9.8.6", rules: [] }\n' > "$r_mig/releases/migrations/to-9.8.6.blood" || exit 2
printf 'Migration { to: "9.8.7", rules: [] }\n' > "$r_mig/releases/migrations/to-9.8.7.blood" || exit 2
chmod 0600 "$r_mig/releases/migrations/to-9.8.7.blood" || exit 2
run_ok "--stage copies releases/migrations/to-X.Y.Z.blood" sh "$stage" --stage --root "$r_mig" --version 9.8.7 --bdev "$bdev" --share-out "$work/mig-ok-share" --readme-out "$work/mig-ok/README.md"
assert_ok "staged to-9.8.6.blood matches source" cmp -s "$work/mig-ok-share/migrations/to-9.8.6.blood" "$r_mig/releases/migrations/to-9.8.6.blood"
assert_ok "staged to-9.8.7.blood matches source" cmp -s "$work/mig-ok-share/migrations/to-9.8.7.blood" "$r_mig/releases/migrations/to-9.8.7.blood"
assert_ok "staged to-9.8.7.blood gets mode 0644" test "$(mode_of "$work/mig-ok-share/migrations/to-9.8.7.blood")" = 644
run_bad "--stage fails when release-diff --check rejects a migration file" env STUB_BDEV_REJECT=to-9.8.7.blood sh "$stage" --stage --root "$r_mig" --version 9.8.7 --bdev "$bdev" --share-out "$work/mig-rej-share" --readme-out "$work/mig-rej/README.md"
assert_ok "rejected migration error names leak check" grep -q 'leak check failed for' "$last_err"

printf 'x\n' > "$r_mig/releases/migrations/to-v9.8.7.blood" || exit 2
run_bad "--stage rejects to-vX.Y.Z.blood filename" sh "$stage" --stage --root "$r_mig" --version 9.8.7 --bdev "$bdev" --share-out "$work/mig-badv-share" --readme-out "$work/mig-badv/README.md"
rm -f -- "$r_mig/releases/migrations/to-v9.8.7.blood"

printf 'x\n' > "$r_mig/releases/migrations/notes.txt" || exit 2
run_bad "--stage rejects unexpected file in releases/migrations" sh "$stage" --stage --root "$r_mig" --version 9.8.7 --bdev "$bdev" --share-out "$work/mig-extra-share" --readme-out "$work/mig-extra/README.md"
rm -f -- "$r_mig/releases/migrations/notes.txt"

mkdir -p "$r_mig/releases/migrations/sub" || exit 2
run_bad "--stage rejects subdirectory in releases/migrations" sh "$stage" --stage --root "$r_mig" --version 9.8.7 --bdev "$bdev" --share-out "$work/mig-sub-share" --readme-out "$work/mig-sub/README.md"
rmdir "$r_mig/releases/migrations/sub"

: > "$r_mig/releases/migrations/to-9.8.8.blood" || exit 2
run_bad "--stage rejects empty release migration" sh "$stage" --stage --root "$r_mig" --version 9.8.7 --bdev "$bdev" --share-out "$work/mig-empty-share" --readme-out "$work/mig-empty/README.md"
printf 'Migration { to: "9.8.8", rules: [] }\000' > "$r_mig/releases/migrations/to-9.8.8.blood" || exit 2
run_bad "--stage rejects release migration containing NUL" sh "$stage" --stage --root "$r_mig" --version 9.8.7 --bdev "$bdev" --share-out "$work/mig-nul-share" --readme-out "$work/mig-nul/README.md"
rm -f -- "$r_mig/releases/migrations/to-9.8.8.blood"

ln -s "$work/pending-target.md" "$r_mig/releases/migrations/to-9.8.8.blood" || exit 2
run_bad "--stage rejects symlinked release migration file" sh "$stage" --stage --root "$r_mig" --version 9.8.7 --bdev "$bdev" --share-out "$work/mig-symf-share" --readme-out "$work/mig-symf/README.md"
rm -rf -- "$r_mig/releases/migrations"
mkdir -p "$work/mig-real-dir" || exit 2
ln -s "$work/mig-real-dir" "$r_mig/releases/migrations" || exit 2
run_bad "--stage rejects symlinked releases/migrations directory" sh "$stage" --stage --root "$r_mig" --version 9.8.7 --bdev "$bdev" --share-out "$work/mig-symd-share" --readme-out "$work/mig-symd/README.md"

# --- 6. symlink refusals ---------------------------------------------------------------------
r_link=$(new_root symlink-inside)
ln -s "$work/template/skills/blood/SKILL.md" "$r_link/skills/blood/extra-link.md" || exit 2
run_bad "--stage refuses a symlink inside skills/blood" sh "$stage" --stage --root "$r_link" --version 9.8.7 --bdev "$bdev" --share-out "$work/link-share" --readme-out "$work/link/README.md"
assert_ok "symlink inside skills/blood error names symlink" grep -q 'refusing symlink under skills/blood' "$last_err"

r_excl_link=$(new_root symlink-exclude)
printf '# exclusions\n' > "$work/exclude-real" || exit 2
ln -s "$work/exclude-real" "$r_excl_link/.oss-export-exclude" || exit 2
run_bad "--stage refuses a symlinked .oss-export-exclude" sh "$stage" --stage --root "$r_excl_link" --version 9.8.7 --bdev "$bdev" --share-out "$work/excl-link-share" --readme-out "$work/excl-link/README.md"
assert_ok "symlinked exclude error names .oss-export-exclude" grep -q 'refusing non-regular .oss-export-exclude' "$last_err"

r_releases_link=$(new_root symlink-releases)
rm -rf -- "$r_releases_link/releases" || exit 2
mkdir -p "$work/releases-real/pending" || exit 2
printf '# Upgrading to Blood 9.8.7\n' > "$work/releases-real/pending/v9.8.7.md" || exit 2
ln -s "$work/releases-real" "$r_releases_link/releases" || exit 2
run_bad "--stage refuses a symlinked releases parent dir" sh "$stage" --stage --root "$r_releases_link" --version 9.8.7 --bdev "$bdev" --share-out "$work/releases-link-share" --readme-out "$work/releases-link/README.md" --require-upgrade
assert_ok "symlinked releases error names refusing symlink" grep -q 'refusing symlink: .*releases' "$last_err"

r_pending_link=$(new_root symlink-pending-parent)
rm -rf -- "$r_pending_link/releases" || exit 2
mkdir -p "$r_pending_link/releases" "$work/pending-dir-real" || exit 2
printf '# Upgrading to Blood 9.8.7\n' > "$work/pending-dir-real/v9.8.7.md" || exit 2
ln -s "$work/pending-dir-real" "$r_pending_link/releases/pending" || exit 2
run_bad "--stage refuses a symlinked releases/pending parent dir" sh "$stage" --stage --root "$r_pending_link" --version 9.8.7 --bdev "$bdev" --share-out "$work/pending-link-share" --readme-out "$work/pending-link/README.md" --require-upgrade
assert_ok "symlinked releases/pending error names refusing symlink" grep -q 'refusing symlink: .*releases/pending' "$last_err"

r_share_link=$(new_root symlink-share-out)
mkdir -p "$work/share-link-real" || exit 2
ln -s "$work/share-link-real" "$work/share-link" || exit 2
run_bad "--stage refuses a symlinked --share-out target" sh "$stage" --stage --root "$r_share_link" --version 9.8.7 --bdev "$bdev" --share-out "$work/share-link" --readme-out "$work/share-link-readme/README.md"
assert_ok "symlinked share-out error names refusing symlink target" grep -q 'refusing symlink target' "$last_err"

# --- 7. exclude-from and gen-std-sig diagnostics ---------------------------------------------
r_excl=$(new_root with-exclude)
printf '# exclusions\n' > "$r_excl/.oss-export-exclude" || exit 2
log_excl=$work/excl-bdev.log
: > "$log_excl"
run_ok "--stage succeeds with a regular .oss-export-exclude" env STUB_BDEV_LOG="$log_excl" sh "$stage" --stage --root "$r_excl" --version 9.8.7 --bdev "$bdev" --share-out "$work/excl-share" --readme-out "$work/excl/README.md"
assert_ok "exclude-from is passed to gen-std-sig when exclude exists" awk '/^CALL \[gen-std-sig\]/ { n++; if ($0 !~ /\[--exclude-from\]/) bad = 1 } END { exit (bad || n < 2) ? 1 : 0 }' "$log_excl"
assert_ok "exclude-from names the root .oss-export-exclude" grep -qF "[$r_excl/.oss-export-exclude]" "$log_excl"

r_noexcl=$(new_root without-exclude)
log_noexcl=$work/noexcl-bdev.log
: > "$log_noexcl"
run_ok "--stage succeeds without .oss-export-exclude" env STUB_BDEV_LOG="$log_noexcl" sh "$stage" --stage --root "$r_noexcl" --version 9.8.7 --bdev "$bdev" --share-out "$work/noexcl-share" --readme-out "$work/noexcl/README.md"
assert_ok "gen-std-sig omits --exclude-from when exclude is absent" awk '/^CALL \[gen-std-sig\]/ { n++; if ($0 ~ /--exclude-from/) bad = 1 } END { exit (bad || n < 2) ? 1 : 0 }' "$log_noexcl"

r_unmatched=$(new_root gen-unmatched)
run_ok "--stage tolerates gen-std-sig exit 1 with only unmatched-line stderr and stdout" env STUB_BDEV_GEN_MODE=unmatched sh "$stage" --stage --root "$r_unmatched" --version 9.8.7 --bdev "$bdev" --share-out "$work/unmatched-share" --readme-out "$work/unmatched/README.md"
assert_ok "tolerated unmatched gen prints a warning" grep -q 'warning: gen-std-sig reported' "$last_err"
assert_ok "tolerated unmatched gen still staged std.sig stdout" grep -qxF 'fn std.demo' "$work/unmatched-share/skill/std.sig"
assert_ok "tolerated unmatched gen still staged pkg.sig stdout" grep -qxF 'fn pkg.demo' "$work/unmatched-share/skill/pkg.sig"

r_unmatched_mixed=$(new_root gen-unmatched-mixed)
run_ok "--stage tolerates gen-std-sig exit 1 with mixed unmatched line and unmatched in service body stderr and stdout" env STUB_BDEV_GEN_MODE=unmatched-mixed sh "$stage" --stage --root "$r_unmatched_mixed" --version 9.8.7 --bdev "$bdev" --share-out "$work/unmatched-mixed-share" --readme-out "$work/unmatched-mixed/README.md"
assert_ok "tolerated mixed unmatched gen prints a warning counting both lines" grep -q 'warning: gen-std-sig reported 2 unmatched line' "$last_err"
assert_ok "tolerated mixed unmatched gen still staged std.sig stdout" grep -qxF 'fn std.demo' "$work/unmatched-mixed-share/skill/std.sig"
assert_ok "tolerated mixed unmatched gen still staged pkg.sig stdout" grep -qxF 'fn pkg.demo' "$work/unmatched-mixed-share/skill/pkg.sig"

r_unmatched_state=$(new_root gen-unmatched-state)
run_bad "--stage rejects gen-std-sig exit 1 with unmatched plus unmatched state stderr" env STUB_BDEV_GEN_MODE=unmatched-state sh "$stage" --stage --root "$r_unmatched_state" --version 9.8.7 --bdev "$bdev" --share-out "$work/unmatched-state-share" --readme-out "$work/unmatched-state/README.md"
assert_ok "unmatched state diagnostic reaches stderr" grep -q 'unmatched state' "$last_err"
assert_ok "unmatched state failure names gen-std-sig failed" grep -q 'gen-std-sig failed' "$last_err"

r_unmatched_dirty=$(new_root gen-unmatched-dirty)
run_bad "--stage rejects gen-std-sig exit 1 with unmatched plus unterminated stderr" env STUB_BDEV_GEN_MODE=unmatched-dirty sh "$stage" --stage --root "$r_unmatched_dirty" --version 9.8.7 --bdev "$bdev" --share-out "$work/unmatched-dirty-share" --readme-out "$work/unmatched-dirty/README.md"
assert_ok "unterminated diagnostic reaches stderr" grep -q 'unterminated' "$last_err"
assert_ok "unterminated failure names gen-std-sig failed" grep -q 'gen-std-sig failed' "$last_err"

r_other=$(new_root gen-other-diag)
run_bad "--stage rejects gen-std-sig exit 1 with another diagnostic" env STUB_BDEV_GEN_MODE=other-diag sh "$stage" --stage --root "$r_other" --version 9.8.7 --bdev "$bdev" --share-out "$work/other-share" --readme-out "$work/other/README.md"
assert_ok "other diagnostic reaches stderr" grep -q 'something else' "$last_err"

r_only_unterm=$(new_root gen-only-unterm)
run_bad "--stage rejects gen-std-sig exit 1 with unterminated stderr alone" env STUB_BDEV_GEN_MODE=only-unterminated sh "$stage" --stage --root "$r_only_unterm" --version 9.8.7 --bdev "$bdev" --share-out "$work/only-unterm-share" --readme-out "$work/only-unterm/README.md"
assert_ok "unterminated-alone diagnostic reaches stderr" grep -q 'unterminated' "$last_err"

r_unmatched_empty=$(new_root gen-unmatched-empty)
run_bad "--stage rejects gen-std-sig exit 1 with no non-comment stdout" env STUB_BDEV_GEN_MODE=unmatched-empty sh "$stage" --stage --root "$r_unmatched_empty" --version 9.8.7 --bdev "$bdev" --share-out "$work/unmatched-empty-share" --readme-out "$work/unmatched-empty/README.md"

# --- 8. release-diff --check rejections ------------------------------------------------------
r_check_up=$(new_root check-upgrade)
run_bad "--stage fails when release-diff --check rejects the placeholder UPGRADE.md" env STUB_BDEV_REJECT=UPGRADE.md sh "$stage" --stage --root "$r_check_up" --version 9.8.7 --bdev "$bdev" --share-out "$work/check-up-share" --readme-out "$work/check-up/README.md"
assert_ok "rejected placeholder error names release-diff validation" grep -q 'release-diff validation failed for placeholder UPGRADE.md' "$last_err"

r_check_pending=$(new_root check-pending)
write_pending_small "$r_check_pending"
run_bad "--stage fails when release-diff --check rejects pending upgrade guide" env STUB_BDEV_REJECT=v9.8.7.upgrade.md sh "$stage" --stage --root "$r_check_pending" --version 9.8.7 --bdev "$bdev" --share-out "$work/check-pending-share" --readme-out "$work/check-pending/README.md" --require-upgrade
assert_ok "rejected pending upgrade error names release-diff validation" grep -q 'release-diff validation failed' "$last_err"
run_bad "--stage fails when release-diff --check rejects pending release notes" env STUB_BDEV_REJECT=v9.8.7.md sh "$stage" --stage --root "$r_check_pending" --version 9.8.7 --bdev "$bdev" --share-out "$work/check-pending-notes-share" --readme-out "$work/check-pending-notes/README.md" --require-upgrade
assert_ok "rejected pending notes error names release-diff validation" grep -q 'release-diff validation failed' "$last_err"

r_check_diff=$(new_root check-diff)
run_bad "--stage fails when release-diff --check rejects api-diff.txt" env STUB_BDEV_REJECT=api-diff.txt sh "$stage" --stage --root "$r_check_diff" --version 9.8.7 --bdev "$bdev" --share-out "$work/check-diff-share" --readme-out "$work/check-diff/README.md"
assert_ok "rejected api-diff error names leak check" grep -q 'leak check failed for' "$last_err"
assert_ok "rejected api-diff error names api-diff.txt" grep -q 'api-diff.txt' "$last_err"

r_check_sig=$(new_root check-std-sig)
run_bad "--stage fails when release-diff --check rejects std.sig" env STUB_BDEV_REJECT=std.sig sh "$stage" --stage --root "$r_check_sig" --version 9.8.7 --bdev "$bdev" --share-out "$work/check-sig-share" --readme-out "$work/check-sig/README.md"
assert_ok "rejected std.sig error names leak check" grep -q 'leak check failed for' "$last_err"
assert_ok "rejected std.sig error names std.sig" grep -q 'std.sig' "$last_err"

# --- 9. --prev-dir forms ---------------------------------------------------------------------
prev_sigs=$work/prev-sigs
mkdir -p "$prev_sigs/sigs" || exit 2
printf 'old std sig\n' > "$prev_sigs/sigs/std.sig" || exit 2
printf 'old pkg sig\n' > "$prev_sigs/sigs/pkg.sig" || exit 2
r_prev_sigs=$(new_root prev-sigs)
share_prev_sigs=$work/prev-sigs-share
log_prev_sigs=$work/prev-sigs.log
: > "$log_prev_sigs"
run_ok "--stage --prev-dir works in sigs/ mode" env STUB_BDEV_LOG="$log_prev_sigs" sh "$stage" --stage --root "$r_prev_sigs" --version 9.8.7 --bdev "$bdev" --share-out "$share_prev_sigs" --readme-out "$work/prev-sigs/README.md" --prev-dir "$prev_sigs"
assert_ok "sigs mode diffs the previous signature pair" grep -qE '^CALL \[release-diff\] \[--old\]' "$log_prev_sigs"
assert_ok "sigs mode passes old std.sig path" grep -qF "[$prev_sigs/sigs/std.sig]" "$log_prev_sigs"
assert_ok "sigs mode passes old pkg.sig path" grep -qF "[$prev_sigs/sigs/pkg.sig]" "$log_prev_sigs"
assert_ok "sigs mode passes new std.sig path" grep -qF "[$share_prev_sigs/skill/std.sig]" "$log_prev_sigs"
assert_ok "sigs mode passes new pkg.sig path" grep -qF "[$share_prev_sigs/skill/pkg.sig]" "$log_prev_sigs"
assert_ok "sigs mode writes the stub api diff" grep -qF '# stub api diff' "$share_prev_sigs/migrations/api-diff.txt"
assert_ok "sigs mode does not call gen-std-sig for a previous tree" awk '/^CALL \[gen-std-sig\]/ { n++ } END { exit (n == 2) ? 0 : 1 }' "$log_prev_sigs"
assert_ok "sigs mode writes the exact old and new signature paths" grep -qxF "old=$prev_sigs/sigs/std.sig,$prev_sigs/sigs/pkg.sig new=$share_prev_sigs/skill/std.sig,$share_prev_sigs/skill/pkg.sig" "$share_prev_sigs/migrations/api-diff.txt"
assert_ok "sigs mode logs exactly one exact release-diff pairing" env \
    OLD_STD="$prev_sigs/sigs/std.sig" OLD_PKG="$prev_sigs/sigs/pkg.sig" \
    NEW_STD="$share_prev_sigs/skill/std.sig" NEW_PKG="$share_prev_sigs/skill/pkg.sig" \
    OUT_F="$share_prev_sigs/migrations/api-diff.txt" \
    awk '
    BEGIN {
        old_std = ENVIRON["OLD_STD"]
        old_pkg = ENVIRON["OLD_PKG"]
        new_std = ENVIRON["NEW_STD"]
        new_pkg = ENVIRON["NEW_PKG"]
        out_f = ENVIRON["OUT_F"]
        want = "CALL [release-diff] [--old] [" old_std "] [--old] [" old_pkg "] [--new] [" new_std "] [--new] [" new_pkg "] [--out] [" out_f "]"
    }
    /^CALL \[release-diff\]/ {
        if ($0 ~ /^CALL \[release-diff\] \[--check\]/) next
        n++
        if ($0 != want) bad = 1
    }
    END { exit (bad || n != 1) ? 1 : 0 }
' "$log_prev_sigs"

r_prev_diff_fail=$(new_root prev-diff-fail)
run_bad "--stage fails when release-diff comparison fails" env STUB_BDEV_DIFF_FAIL=1 sh "$stage" --stage --root "$r_prev_diff_fail" --version 9.8.7 --bdev "$bdev" --share-out "$work/prev-diff-fail-share" --readme-out "$work/prev-diff-fail/README.md" --prev-dir "$prev_sigs"
assert_ok "release-diff failure names release-diff failed" grep -q 'release-diff failed' "$last_err"

# Release-wide `bdev ci api-diff` double-check (dry-run vs pending upgrade vs --require-upgrade).
assert_ok "dry-run sigs mode calls ci api-diff without --strict" awk '/^CALL \[ci\] \[api-diff\]/ { n++; if ($0 ~ /\[--strict\]/) bad = 1 } END { exit (bad || n != 1) ? 1 : 0 }' "$log_prev_sigs"
run_bad "dry-run sigs mode fails closed when ci api-diff exits 2" env STUB_BDEV_API_DIFF_RC=2 sh "$stage" --stage --root "$r_prev_sigs" --version 9.8.7 --bdev "$bdev" --share-out "$work/prev-ad-err-share" --readme-out "$work/prev-ad-err/README.md" --prev-dir "$prev_sigs"
assert_ok "dry-run ci api-diff error names api-diff check failed" grep -q 'api-diff check failed for v9.8.7' "$last_err"

r_prev_req=$(new_root prev-req)
mkdir -p "$r_prev_req/releases/pending" "$r_prev_req/releases/migrations" || exit 2
printf '# Upgrading to 9.8.7\n' > "$r_prev_req/releases/pending/v9.8.7.upgrade.md" || exit 2
printf '# Blood 9.8.7\n' > "$r_prev_req/releases/pending/v9.8.7.md" || exit 2
log_prev_req_nomig=$work/prev-req-nomig.log
: > "$log_prev_req_nomig"
run_ok "--require-upgrade + prev-dir passes without to-9.8.7.blood when api-diff exits 0" env STUB_BDEV_LOG="$log_prev_req_nomig" sh "$stage" --stage --root "$r_prev_req" --version 9.8.7 --bdev "$bdev" --share-out "$work/prev-req-nomig-share" --readme-out "$work/prev-req-nomig/README.md" --prev-dir "$prev_sigs" --require-upgrade
assert_ok "--require-upgrade without to-9.8.7.blood passes empty --migration, --upgrade, and --strict" awk '/^CALL \[ci\] \[api-diff\]/ && /\[--migration\]/ && /empty-migration\.blood\]/ && /\[--upgrade\]/ && /\[--strict\]/ { n++ } END { exit (n == 1) ? 0 : 1 }' "$log_prev_req_nomig"
run_bad "--require-upgrade without to-9.8.7.blood fails when api-diff exits 1" env STUB_BDEV_API_DIFF_RC=1 sh "$stage" --stage --root "$r_prev_req" --version 9.8.7 --bdev "$bdev" --share-out "$work/prev-req-nomig-fail-share" --readme-out "$work/prev-req-nomig-fail/README.md" --prev-dir "$prev_sigs" --require-upgrade
assert_ok "strict api-diff failure names strict coverage check" grep -q 'api-diff strict coverage check failed for v9.8.7' "$last_err"

printf 'Migration { to: "9.8.7", rules: [] }\n' > "$r_prev_req/releases/migrations/to-9.8.7.blood" || exit 2
log_prev_req_mig=$work/prev-req-mig.log
: > "$log_prev_req_mig"
run_ok "--require-upgrade + prev-dir checks staged to-9.8.7.blood and UPGRADE.md" env STUB_BDEV_LOG="$log_prev_req_mig" sh "$stage" --stage --root "$r_prev_req" --version 9.8.7 --bdev "$bdev" --share-out "$work/prev-req-mig-share" --readme-out "$work/prev-req-mig/README.md" --prev-dir "$prev_sigs" --require-upgrade
assert_ok "--require-upgrade passes staged to-9.8.7.blood, UPGRADE.md, and --strict" grep -qF "[$work/prev-req-mig-share/migrations/to-9.8.7.blood] [--upgrade] [$work/prev-req-mig-share/migrations/UPGRADE.md] [--strict]" "$log_prev_req_mig"
log_prev_pend=$work/prev-pend.log
: > "$log_prev_pend"
run_bad "dry-run with pending upgrade.md enforces --strict when api-diff exits 1" env STUB_BDEV_LOG="$log_prev_pend" STUB_BDEV_API_DIFF_RC=1 sh "$stage" --stage --root "$r_prev_req" --version 9.8.7 --bdev "$bdev" --share-out "$work/prev-pend-fail-share" --readme-out "$work/prev-pend-fail/README.md" --prev-dir "$prev_sigs"
assert_ok "dry-run with pending upgrade.md passes --strict and reports strict failure" grep -q 'api-diff strict coverage check failed for v9.8.7' "$last_err"
assert_ok "dry-run with pending upgrade.md logs --strict" awk '/^CALL \[ci\] \[api-diff\]/ && /\[--strict\]/ { n++ } END { exit (n == 1) ? 0 : 1 }' "$log_prev_pend"

prev_src_excl=$work/prev-src-excl
mkdir -p "$prev_src_excl/src/std" "$prev_src_excl/src/pkg" || exit 2
printf 'old std\n' > "$prev_src_excl/src/std/a.blood" || exit 2
printf 'old pkg\n' > "$prev_src_excl/src/pkg/b.blood" || exit 2
printf '# old exclusions\n' > "$prev_src_excl/exclude" || exit 2
r_prev_src_excl=$(new_root prev-src-excl)
share_prev_src_excl=$work/prev-src-excl-share
log_prev_src_excl=$work/prev-src-excl.log
: > "$log_prev_src_excl"
run_ok "--stage --prev-dir works in src/ mode with exclude" env STUB_BDEV_LOG="$log_prev_src_excl" sh "$stage" --stage --root "$r_prev_src_excl" --version 9.8.7 --bdev "$bdev" --share-out "$share_prev_src_excl" --readme-out "$work/prev-src-excl/README.md" --prev-dir "$prev_src_excl"
assert_ok "src mode regenerates previous signatures with exclude-from" awk -v prevroot="$prev_src_excl/src" -v excl="$prev_src_excl/exclude" '
    /^CALL \[gen-std-sig\]/ {
        n++
        is_prev = (index($0, "[" prevroot "]") > 0)
        if (is_prev) {
            pn++
            if (index($0, "[--exclude-from]") == 0 || index($0, "[" excl "]") == 0) bad = 1
        } else {
            cn++
            if (index($0, "[--exclude-from]") > 0) bad = 1
        }
    }
    END { exit (bad || n != 4 || pn != 2 || cn != 2) ? 1 : 0 }
' "$log_prev_src_excl"
assert_ok "src mode diffs regenerated previous signatures" grep -qF 'prev-std.sig' "$log_prev_src_excl"
assert_ok "src mode diffs regenerated previous pkg signature" grep -qF 'prev-pkg.sig' "$log_prev_src_excl"
assert_ok "src mode writes the stub api diff" grep -qF '# stub api diff' "$share_prev_src_excl/migrations/api-diff.txt"
assert_src_diff_pairing "src mode with exclude records the exact old/new pairing" "$share_prev_src_excl/migrations/api-diff.txt" "$log_prev_src_excl" "$share_prev_src_excl"

prev_src_plain=$work/prev-src-plain
mkdir -p "$prev_src_plain/src/std" "$prev_src_plain/src/pkg" || exit 2
printf 'old std\n' > "$prev_src_plain/src/std/a.blood" || exit 2
printf 'old pkg\n' > "$prev_src_plain/src/pkg/b.blood" || exit 2
r_prev_src_plain=$(new_root prev-src-plain)
share_prev_src_plain=$work/prev-src-plain-share
log_prev_src_plain=$work/prev-src-plain.log
: > "$log_prev_src_plain"
run_ok "--stage --prev-dir works in src/ mode without exclude" env STUB_BDEV_LOG="$log_prev_src_plain" sh "$stage" --stage --root "$r_prev_src_plain" --version 9.8.7 --bdev "$bdev" --share-out "$share_prev_src_plain" --readme-out "$work/prev-src-plain/README.md" --prev-dir "$prev_src_plain"
assert_ok "src mode omits --exclude-from when prev exclude is absent" awk -v prevroot="$prev_src_plain/src" '
    /^CALL \[gen-std-sig\]/ {
        n++
        if (index($0, "[" prevroot "]") > 0) pn++
        if (index($0, "[--exclude-from]") > 0) bad = 1
    }
    END { exit (bad || n != 4 || pn != 2) ? 1 : 0 }
' "$log_prev_src_plain"
assert_src_diff_pairing "src mode without exclude records the exact old/new pairing" "$share_prev_src_plain/migrations/api-diff.txt" "$log_prev_src_plain" "$share_prev_src_plain"

prev_none=$work/prev-none
mkdir -p "$prev_none" || exit 2
printf 'missing:v0.1.0\n' > "$prev_none/none" || exit 2
r_prev_none=$(new_root prev-none)
share_prev_none=$work/prev-none-share
log_prev_none=$work/prev-none.log
: > "$log_prev_none"
run_ok "--stage --prev-dir works in none mode" env STUB_BDEV_LOG="$log_prev_none" sh "$stage" --stage --root "$r_prev_none" --version 9.8.7 --bdev "$bdev" --share-out "$share_prev_none" --readme-out "$work/prev-none/README.md" --prev-dir "$prev_none"
assert_ok "none mode writes the initial-release api diff" cmp -s "$share_prev_none/migrations/api-diff.txt" "$work/want-initial-diff.txt"
assert_ok "none mode calls no release-diff comparison" awk '/^CALL \[release-diff\] \[--old\]/ { n++ } END { exit (n == 0) ? 0 : 1 }' "$log_prev_none"
assert_ok "none mode calls no ci api-diff check" awk '/^CALL \[ci\] \[api-diff\]/ { n++ } END { exit (n == 0) ? 0 : 1 }' "$log_prev_none"

prev_empty=$work/prev-empty
mkdir -p "$prev_empty" || exit 2
r_prev_empty=$(new_root prev-empty)
run_bad "--stage rejects an empty --prev-dir" sh "$stage" --stage --root "$r_prev_empty" --version 9.8.7 --bdev "$bdev" --share-out "$work/prev-empty-share" --readme-out "$work/prev-empty/README.md" --prev-dir "$prev_empty"
assert_ok "empty prev-dir error names exactly one form" grep -q 'prev-dir must contain exactly one' "$last_err"

run_bad "--stage rejects a nonexistent --prev-dir" sh "$stage" --stage --root "$r_prev_empty" --version 9.8.7 --bdev "$bdev" --share-out "$work/prev-nope-share" --readme-out "$work/prev-nope/README.md" --prev-dir "$work/prev-does-not-exist"
assert_ok "nonexistent prev-dir error names cannot resolve prev-dir" grep -q 'cannot resolve prev-dir' "$last_err"

prev_multi=$work/prev-multi
mkdir -p "$prev_multi/sigs" || exit 2
printf 'old std sig\n' > "$prev_multi/sigs/std.sig" || exit 2
printf 'old pkg sig\n' > "$prev_multi/sigs/pkg.sig" || exit 2
printf 'missing\n' > "$prev_multi/none" || exit 2
run_bad "--stage rejects a --prev-dir with two forms" sh "$stage" --stage --root "$r_prev_empty" --version 9.8.7 --bdev "$bdev" --share-out "$work/prev-multi-share" --readme-out "$work/prev-multi/README.md" --prev-dir "$prev_multi"
assert_ok "multi-form prev-dir error names exactly one form" grep -q 'prev-dir must contain exactly one' "$last_err"

prev_badsigs=$work/prev-badsigs
mkdir -p "$prev_badsigs/sigs" || exit 2
printf 'old std sig\n' > "$prev_badsigs/sigs/std.sig" || exit 2
run_bad "--stage rejects an invalid --prev-dir sigs/ pair" sh "$stage" --stage --root "$r_prev_empty" --version 9.8.7 --bdev "$bdev" --share-out "$work/prev-badsigs-share" --readme-out "$work/prev-badsigs/README.md" --prev-dir "$prev_badsigs"
assert_ok "invalid prev-dir sigs error names missing pkg.sig" grep -q 'prev-dir sigs/pkg.sig is missing' "$last_err"

# --- 10. --fetch-prev ------------------------------------------------------------------------
gitrepo=$work/git-repo
mkdir -p "$gitrepo/std" "$gitrepo/pkg" || exit 2
printf 'pub fn std_one() -> u8 { 1 }\n' > "$gitrepo/std/one.blood" || exit 2
printf 'pub fn pkg_one() -> u8 { 2 }\n' > "$gitrepo/pkg/one.blood" || exit 2
printf '# old exclusions\n' > "$gitrepo/.oss-export-exclude" || exit 2
git init -q "$gitrepo" || exit 2
git -C "$gitrepo" add std pkg .oss-export-exclude || exit 2
git -C "$gitrepo" -c user.name=Test -c user.email=test@example.invalid -c commit.gpgsign=false commit -q -m 'base' || exit 2
git -C "$gitrepo" tag v0.1.0 || exit 2
git -C "$gitrepo" rm -q .oss-export-exclude || exit 2
printf 'pub fn pkg_two() -> u8 { 3 }\n' > "$gitrepo/pkg/two.blood" || exit 2
git -C "$gitrepo" add pkg/two.blood || exit 2
git -C "$gitrepo" -c user.name=Test -c user.email=test@example.invalid -c commit.gpgsign=false commit -q -m 'drop exclude' || exit 2
git -C "$gitrepo" tag v0.2.0 || exit 2
before_status=$(git -C "$gitrepo" status --porcelain)
before_head=$(git -C "$gitrepo" rev-parse HEAD)
before_refs=$(git -C "$gitrepo" show-ref)

out_local_excl=$work/fetch-local-excl
run_ok "--fetch-prev extracts local tag with .oss-export-exclude" sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out "$out_local_excl"
assert_ok "local tag src/std is extracted" test -f "$out_local_excl/src/std/one.blood"
assert_ok "local tag src/pkg is extracted" test -f "$out_local_excl/src/pkg/one.blood"
assert_ok "local tag exclude has its historical bytes" grep -qxF '# old exclusions' "$out_local_excl/exclude"
assert_ok "local tag wrote no none marker" test ! -e "$out_local_excl/none"

out_local_plain=$work/fetch-local-plain
run_ok "--fetch-prev extracts local tag without .oss-export-exclude" sh "$stage" --fetch-prev --tag v0.2.0 --repo "$gitrepo" --out "$out_local_plain"
assert_ok "local tag without exclude still extracts src/std" test -f "$out_local_plain/src/std/one.blood"
assert_ok "local tag without exclude extracts newer src/pkg file" test -f "$out_local_plain/src/pkg/two.blood"
assert_false "local tag without exclude writes no exclude file" test -e "$out_local_plain/exclude"

after_status=$(git -C "$gitrepo" status --porcelain)
after_head=$(git -C "$gitrepo" rev-parse HEAD)
after_refs=$(git -C "$gitrepo" show-ref)
assert_ok "fetch-prev did not mutate the source repository" test "$before_status" = "$after_status" -a "$before_head" = "$after_head" -a "$before_refs" = "$after_refs"

out_missing_fail=$work/fetch-missing-fail
run_bad "--fetch-prev missing tag fails without --allow-missing" env PATH="$stub_path" STUB_GH_RELEASE_MODE=404 STUB_GH_REFS_MODE=empty sh "$stage" --fetch-prev --tag v9.9.9 --repo "$gitrepo" --out "$out_missing_fail" --gh-repo example/repo
assert_ok "missing tag error names tag not found" grep -q 'tag v9.9.9 not found' "$last_err"

out_missing_ok=$work/fetch-missing-ok
run_ok "--fetch-prev missing tag with --allow-missing writes none" env PATH="$stub_path" STUB_GH_RELEASE_MODE=404 STUB_GH_REFS_MODE=empty sh "$stage" --fetch-prev --tag v9.9.9 --repo "$gitrepo" --out "$out_missing_ok" --gh-repo example/repo --allow-missing
printf 'missing:v9.9.9\n' > "$work/want-none" || exit 2
assert_ok "--allow-missing writes the exact none marker" cmp -s "$out_missing_ok/none" "$work/want-none"
assert_false "--allow-missing writes no src tree" test -e "$out_missing_ok/src"

out_rel_500=$work/fetch-rel-500
run_bad "--fetch-prev release HTTP 500 fails closed even with --allow-missing" env PATH="$stub_path" STUB_GH_RELEASE_MODE=500 STUB_GH_REFS_MODE=empty sh "$stage" --fetch-prev --tag v9.9.9 --repo "$gitrepo" --out "$out_rel_500" --gh-repo example/repo --allow-missing
assert_ok "release HTTP 500 error names release lookup failed" grep -q 'gh api release lookup failed' "$last_err"

out_refs_500=$work/fetch-refs-500
run_bad "--fetch-prev matching-refs HTTP 500 fails closed even with --allow-missing" env PATH="$stub_path" STUB_GH_RELEASE_MODE=404 STUB_GH_REFS_MODE=500 sh "$stage" --fetch-prev --tag v9.9.9 --repo "$gitrepo" --out "$out_refs_500" --gh-repo example/repo --allow-missing
assert_ok "matching-refs HTTP 500 error names matching-refs failed" grep -q 'matching-refs failed' "$last_err"

# Valid api-sigs.tar.gz asset and release metadata.
mkdir -p "$work/arc-ok" "$work/dl-ok" "$work/dl-badsha" "$work/dl-badasset" || exit 2
printf 'std signature\n' > "$work/arc-ok/std.sig" || exit 2
printf 'pkg signature\n' > "$work/arc-ok/pkg.sig" || exit 2
(CDPATH='' cd "$work/arc-ok" && COPYFILE_DISABLE=1 tar -cf "$work/api-sigs.tar" std.sig pkg.sig) || exit 2
gzip -n -9 -c "$work/api-sigs.tar" > "$work/api-sigs.tar.gz" || exit 2
ok_digest=$(sha256_of "$work/api-sigs.tar.gz")
[ -n "$ok_digest" ] || exit 2
cp "$work/api-sigs.tar.gz" "$work/dl-ok/api-sigs.tar.gz" || exit 2
write_sums_5line "$work/dl-ok/SHA256SUMS.txt" "$ok_digest" || exit 2
ok_sums_digest=$(sha256_of "$work/dl-ok/SHA256SUMS.txt")
[ -n "$ok_sums_digest" ] || exit 2
assert_ok "passing SHA256SUMS.txt has five lines" test "$(wc -l < "$work/dl-ok/SHA256SUMS.txt" | tr -d ' ')" = 5
assert_ok "passing SHA256SUMS.txt lists api-sigs.tar.gz last" awk 'NR == 5 && $0 ~ /^[0-9a-f]{64}  api-sigs\.tar\.gz$/ { ok = 1 } END { exit ok ? 0 : 1 }' "$work/dl-ok/SHA256SUMS.txt"
write_release_json "$work/rel-ok.json" "$ok_digest" "$ok_sums_digest"
bad_digest=$(awk 'BEGIN { for (i = 0; i < 64; i++) printf "0" }')
cp "$work/api-sigs.tar.gz" "$work/dl-badsha/api-sigs.tar.gz" || exit 2
awk 'BEGIN { for (i = 0; i < 64; i++) printf "0"; printf "  api-sigs.tar.gz\n" }' > "$work/dl-badsha/SHA256SUMS.txt" || exit 2
badsha_sums_digest=$(sha256_of "$work/dl-badsha/SHA256SUMS.txt")
write_release_json "$work/rel-badsha.json" "$ok_digest" "$badsha_sums_digest"
cp "$work/api-sigs.tar.gz" "$work/dl-badasset/api-sigs.tar.gz" || exit 2
cp "$work/dl-ok/SHA256SUMS.txt" "$work/dl-badasset/SHA256SUMS.txt" || exit 2
write_release_json "$work/rel-badasset.json" "$bad_digest" "$ok_sums_digest"

out_sigs_ok=$work/fetch-sigs-ok
log_gh_dl_ok=$work/gh-dl-ok.log
: > "$log_gh_dl_ok"
run_ok "--fetch-prev unpacks a verified api-sigs.tar.gz asset" env PATH="$stub_path" STUB_GH_LOG="$log_gh_dl_ok" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-ok.json" STUB_GH_DL_DIR="$work/dl-ok" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$out_sigs_ok" --gh-repo example/repo
assert_ok "verified asset writes sigs/std.sig" test -f "$out_sigs_ok/sigs/std.sig"
assert_ok "verified asset writes sigs/pkg.sig" test -f "$out_sigs_ok/sigs/pkg.sig"
assert_ok "verified std.sig has the archive bytes" grep -qxF 'std signature' "$out_sigs_ok/sigs/std.sig"
assert_ok "verified pkg.sig has the archive bytes" grep -qxF 'pkg signature' "$out_sigs_ok/sigs/pkg.sig"
assert_false "verified asset writes no src tree" test -e "$out_sigs_ok/src"
assert_false "verified asset writes no none marker" test -e "$out_sigs_ok/none"
assert_ok "verified asset requests exactly the two release download patterns" env WANT_PFX='CALL [release] [download] [v0.4.0] [-R] [example/repo] [-p] [api-sigs.tar.gz] [-p] [SHA256SUMS.txt] [-D] [' awk '
    BEGIN {
        want_pfx = ENVIRON["WANT_PFX"]
    }
    /^CALL \[release\] \[download\]/ {
        n++
        if (!(substr($0, 1, length(want_pfx)) == want_pfx && substr($0, length($0), 1) == "]" && length($0) > length(want_pfx) + 1)) bad = 1
    }
    END { exit (bad || n != 1) ? 1 : 0 }
' "$log_gh_dl_ok"

printf '{"draft": true, "assets": []}\n' > "$work/rel-draft.json" || exit 2
out_rel_draft=$work/fetch-rel-draft
run_bad "--fetch-prev rejects a draft release" env PATH="$stub_path" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-draft.json" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$out_rel_draft" --gh-repo example/repo
assert_ok "draft release error names release is not published" grep -q 'release v0.4.0 is not published' "$last_err"

out_dl_fail=$work/fetch-dl-fail
run_bad "--fetch-prev reports a failed release download" env PATH="$stub_path" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-ok.json" STUB_GH_DL_DIR="$work/dl-ok" STUB_GH_DOWNLOAD_FAIL=1 sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$out_dl_fail" --gh-repo example/repo
assert_ok "download failure error names gh release download failed" grep -q 'gh release download failed for v0.4.0' "$last_err"
assert_ok "download failure reports gh download failed" grep -q 'gh: download failed' "$last_err"

printf '{"draft": false, "assets": []}\n' > "$work/rel-noasset.json" || exit 2
out_rel_noasset=$work/fetch-rel-noasset
log_gh_fb=$work/gh-fb.log
: > "$log_gh_fb"
run_ok "--fetch-prev falls back to tag fetch when api-sigs.tar.gz is absent" env PATH="$stub_path" STUB_GH_LOG="$log_gh_fb" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-noasset.json" sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out "$out_rel_noasset" --gh-repo example/repo
assert_ok "no-asset fallback extracts src/std/one.blood" test -f "$out_rel_noasset/src/std/one.blood"
assert_ok "no-asset fallback keeps historical exclude bytes" grep -qxF '# old exclusions' "$out_rel_noasset/exclude"
assert_false "no-asset fallback writes no sigs" test -e "$out_rel_noasset/sigs"
assert_ok "no-asset fallback queries the release tag endpoint" grep -qF 'CALL [api] [repos/example/repo/releases/tags/v0.1.0]' "$log_gh_fb"
assert_false "no-asset fallback never calls release download" grep -qF 'CALL [release] [download]' "$log_gh_fb"

out_sigs_badsha=$work/fetch-sigs-badsha
run_bad "--fetch-prev rejects a mismatched SHA256SUMS digest" env PATH="$stub_path" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-badsha.json" STUB_GH_DL_DIR="$work/dl-badsha" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$out_sigs_badsha" --gh-repo example/repo
assert_ok "bad SHA256SUMS error names SHA-256 mismatch" grep -q 'SHA-256 mismatch' "$last_err"

out_sigs_badasset=$work/fetch-sigs-badasset
run_bad "--fetch-prev rejects a mismatched release asset digest" env PATH="$stub_path" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-badasset.json" STUB_GH_DL_DIR="$work/dl-badasset" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$out_sigs_badasset" --gh-repo example/repo
assert_ok "bad asset digest error names asset metadata mismatch" grep -q 'api-sigs.tar.gz or SHA256SUMS.txt asset metadata mismatch' "$last_err"

mkdir -p "$work/dl-dupline" "$work/dl-badline" "$work/dl-missing" || exit 2
cp "$work/api-sigs.tar.gz" "$work/dl-dupline/api-sigs.tar.gz" || exit 2
cp "$work/dl-ok/SHA256SUMS.txt" "$work/dl-dupline/SHA256SUMS.txt" || exit 2
printf '%s  api-sigs.tar.gz\n' "$ok_digest" >> "$work/dl-dupline/SHA256SUMS.txt" || exit 2
dupline_sums_digest=$(sha256_of "$work/dl-dupline/SHA256SUMS.txt")
write_release_json "$work/rel-dupline.json" "$ok_digest" "$dupline_sums_digest"

cp "$work/api-sigs.tar.gz" "$work/dl-badline/api-sigs.tar.gz" || exit 2
awk 'NR == 3 { $0 = "not-a-sha256  UPGRADE.md" } { print }' "$work/dl-ok/SHA256SUMS.txt" > "$work/dl-badline/SHA256SUMS.txt" || exit 2
badline_sums_digest=$(sha256_of "$work/dl-badline/SHA256SUMS.txt")
write_release_json "$work/rel-badline.json" "$ok_digest" "$badline_sums_digest"

cp "$work/api-sigs.tar.gz" "$work/dl-missing/api-sigs.tar.gz" || exit 2
sed -n '1,4p' "$work/dl-ok/SHA256SUMS.txt" > "$work/dl-missing/SHA256SUMS.txt" || exit 2
missing_sums_digest=$(sha256_of "$work/dl-missing/SHA256SUMS.txt")
write_release_json "$work/rel-missing.json" "$ok_digest" "$missing_sums_digest"

printf '{"draft": false, "assets": [{"name": "api-sigs.tar.gz", "state": "uploaded"}, {"name": "SHA256SUMS.txt", "state": "uploaded", "digest": "sha256:%s"}]}\n' "$ok_sums_digest" > "$work/rel-nodigest.json" || exit 2
printf '{"draft": false, "assets": [{"name": "api-sigs.tar.gz", "state": "uploaded", "digest": "sha256:%s"}, {"name": "SHA256SUMS.txt", "state": "uploaded", "digest": "sha256:%s"}]}\n' "$bad_digest" "$ok_sums_digest" > "$work/rel-badapirel.json" || exit 2
printf '{"draft": false, "assets": [{"name": "api-sigs.tar.gz", "state": "uploaded", "digest": "sha256:%s"}, {"name": "SHA256SUMS.txt", "state": "uploaded", "digest": "sha256:%s"}]}\n' "$ok_digest" "$bad_digest" > "$work/rel-badsumsrel.json" || exit 2
printf '{"draft": false, "assets": [{"name": "api-sigs.tar.gz", "state": "processing", "digest": "sha256:%s"}, {"name": "SHA256SUMS.txt", "state": "uploaded", "digest": "sha256:%s"}]}\n' "$ok_digest" "$ok_sums_digest" > "$work/rel-badapistate.json" || exit 2
printf '{"draft": false, "assets": [{"name": "api-sigs.tar.gz", "state": "uploaded", "digest": "sha256:%s"}, {"name": "SHA256SUMS.txt", "state": "processing", "digest": "sha256:%s"}]}\n' "$ok_digest" "$ok_sums_digest" > "$work/rel-badsumsstate.json" || exit 2

out_sigs_dupline=$work/fetch-sigs-dupline
run_bad "--fetch-prev rejects a duplicate api-sigs.tar.gz SHA256SUMS line" env PATH="$stub_path" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-dupline.json" STUB_GH_DL_DIR="$work/dl-dupline" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$out_sigs_dupline" --gh-repo example/repo
assert_ok "duplicate SHA256SUMS error names malformed or no unique entry" grep -q 'SHA256SUMS.txt is malformed or has no unique api-sigs.tar.gz entry' "$last_err"

out_sigs_badline=$work/fetch-sigs-badline
run_bad "--fetch-prev rejects a malformed SHA256SUMS.txt line" env PATH="$stub_path" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-badline.json" STUB_GH_DL_DIR="$work/dl-badline" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$out_sigs_badline" --gh-repo example/repo
assert_ok "malformed SHA256SUMS error names malformed or no unique entry" grep -q 'SHA256SUMS.txt is malformed or has no unique api-sigs.tar.gz entry' "$last_err"

out_sigs_missing=$work/fetch-sigs-missing
run_bad "--fetch-prev rejects SHA256SUMS.txt missing api-sigs.tar.gz" env PATH="$stub_path" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-missing.json" STUB_GH_DL_DIR="$work/dl-missing" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$out_sigs_missing" --gh-repo example/repo
assert_ok "missing api-sigs entry error names malformed or no unique entry" grep -q 'SHA256SUMS.txt is malformed or has no unique api-sigs.tar.gz entry' "$last_err"

out_sigs_nodigest=$work/fetch-sigs-nodigest
run_bad "--fetch-prev rejects missing api-sigs.tar.gz asset .digest in rel.json" env PATH="$stub_path" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-nodigest.json" STUB_GH_DL_DIR="$work/dl-ok" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$out_sigs_nodigest" --gh-repo example/repo
assert_ok "missing asset digest error names metadata mismatch" grep -q 'api-sigs.tar.gz or SHA256SUMS.txt asset metadata mismatch' "$last_err"

out_sigs_badapirel=$work/fetch-sigs-badapirel
run_bad "--fetch-prev rejects mismatched api-sigs.tar.gz asset .digest in rel.json" env PATH="$stub_path" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-badapirel.json" STUB_GH_DL_DIR="$work/dl-ok" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$out_sigs_badapirel" --gh-repo example/repo
assert_ok "mismatched asset digest error names metadata mismatch" grep -q 'api-sigs.tar.gz or SHA256SUMS.txt asset metadata mismatch' "$last_err"

out_sigs_badsumsrel=$work/fetch-sigs-badsumsrel
run_bad "--fetch-prev rejects mismatched SHA256SUMS.txt .digest in rel.json" env PATH="$stub_path" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-badsumsrel.json" STUB_GH_DL_DIR="$work/dl-ok" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$out_sigs_badsumsrel" --gh-repo example/repo
assert_ok "SHA256SUMS asset digest mismatch error names metadata mismatch" grep -q 'api-sigs.tar.gz or SHA256SUMS.txt asset metadata mismatch' "$last_err"

out_sigs_badapistate=$work/fetch-sigs-badapistate
run_bad "--fetch-prev rejects api-sigs.tar.gz asset state other than uploaded" env PATH="$stub_path" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-badapistate.json" STUB_GH_DL_DIR="$work/dl-ok" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$out_sigs_badapistate" --gh-repo example/repo
assert_ok "non-uploaded api-sigs state error names metadata mismatch" grep -q 'api-sigs.tar.gz or SHA256SUMS.txt asset metadata mismatch' "$last_err"

out_sigs_badsumsstate=$work/fetch-sigs-badsumsstate
run_bad "--fetch-prev rejects SHA256SUMS.txt asset state other than uploaded" env PATH="$stub_path" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-badsumsstate.json" STUB_GH_DL_DIR="$work/dl-ok" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$out_sigs_badsumsstate" --gh-repo example/repo
assert_ok "non-uploaded SHA256SUMS state error names metadata mismatch" grep -q 'api-sigs.tar.gz or SHA256SUMS.txt asset metadata mismatch' "$last_err"

mkdir -p "$work/arc-link" "$work/dl-link" "$work/arc-extra" "$work/dl-extra" || exit 2
printf 'pkg from link tar\n' > "$work/arc-link/pkg.sig" || exit 2
ln -s pkg.sig "$work/arc-link/std.sig" || exit 2
(CDPATH='' cd "$work/arc-link" && COPYFILE_DISABLE=1 tar -cf "$work/link.tar" pkg.sig std.sig) || exit 2
gzip -n -9 -c "$work/link.tar" > "$work/link.tar.gz" || exit 2
link_digest=$(sha256_of "$work/link.tar.gz")
cp "$work/link.tar.gz" "$work/dl-link/api-sigs.tar.gz" || exit 2
write_sums_5line "$work/dl-link/SHA256SUMS.txt" "$link_digest" || exit 2
link_sums_digest=$(sha256_of "$work/dl-link/SHA256SUMS.txt")
write_release_json "$work/rel-link.json" "$link_digest" "$link_sums_digest"

out_sigs_link=$work/fetch-sigs-link
run_bad "--fetch-prev rejects an api-sigs.tar.gz containing a symlink" env PATH="$stub_path" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-link.json" STUB_GH_DL_DIR="$work/dl-link" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$out_sigs_link" --gh-repo example/repo
assert_ok "symlink tar error names non-regular member" grep -q 'non-regular member' "$last_err"

printf 'std extra\n' > "$work/arc-extra/std.sig" || exit 2
printf 'pkg extra\n' > "$work/arc-extra/pkg.sig" || exit 2
printf 'extra\n' > "$work/arc-extra/extra.sig" || exit 2
(CDPATH='' cd "$work/arc-extra" && COPYFILE_DISABLE=1 tar -cf "$work/extra.tar" std.sig pkg.sig extra.sig) || exit 2
gzip -n -9 -c "$work/extra.tar" > "$work/extra.tar.gz" || exit 2
extra_digest=$(sha256_of "$work/extra.tar.gz")
cp "$work/extra.tar.gz" "$work/dl-extra/api-sigs.tar.gz" || exit 2
write_sums_5line "$work/dl-extra/SHA256SUMS.txt" "$extra_digest" || exit 2
extra_sums_digest=$(sha256_of "$work/dl-extra/SHA256SUMS.txt")
write_release_json "$work/rel-extra.json" "$extra_digest" "$extra_sums_digest"

out_sigs_extra=$work/fetch-sigs-extra
run_bad "--fetch-prev rejects an api-sigs.tar.gz containing an extra file" env PATH="$stub_path" STUB_GH_RELEASE_MODE=json STUB_GH_RELEASE_JSON="$work/rel-extra.json" STUB_GH_DL_DIR="$work/dl-extra" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$out_sigs_extra" --gh-repo example/repo
assert_ok "extra tar error names the exact expected members" grep -q 'must contain exactly std.sig and pkg.sig' "$last_err"

for badtag in 'v1~1' '--bad' '1.2.3'; do
    run_bad "--fetch-prev rejects invalid tag $badtag" sh "$stage" --fetch-prev --tag "$badtag" --repo "$gitrepo" --out "$work/fetch-badtag-out"
done
run_bad "--fetch-prev rejects explicit empty --tag=" sh "$stage" --fetch-prev --tag= --repo "$gitrepo" --out "$work/fetch-emptytag-out"
run_bad "--stage rejects explicit empty --root=" sh "$stage" --stage --root= --version 9.8.7 --bdev "$bdev" --share-out "$work/emptytag-share" --readme-out "$work/emptytag/README.md"

# --- 11. multi-line option values ------------------------------------------------------------
nl='
'
run_bad "--stage rejects --version with a leading newline" sh "$stage" --stage --root "$r_draft" --version "$nl"'9.8.7' --bdev "$bdev" --share-out "$work/ml-version-lead-share" --readme-out "$work/ml-version-lead/README.md"
assert_ok "leading-newline version error names invalid version" grep -q 'invalid version' "$last_err"
run_bad "--stage rejects --version with a trailing newline" sh "$stage" --stage --root "$r_draft" --version '9.8.7'"$nl" --bdev "$bdev" --share-out "$work/ml-version-trail-share" --readme-out "$work/ml-version-trail/README.md"
assert_ok "trailing-newline version error names invalid version" grep -q 'invalid version' "$last_err"

run_bad "--fetch-prev rejects --tag with a leading newline" sh "$stage" --fetch-prev --tag "$nl"'v0.4.0' --repo "$gitrepo" --out "$work/ml-tag-lead-out"
assert_ok "leading-newline tag error names invalid tag" grep -q 'invalid tag' "$last_err"
run_bad "--fetch-prev rejects --tag with a trailing newline" sh "$stage" --fetch-prev --tag 'v0.4.0'"$nl" --repo "$gitrepo" --out "$work/ml-tag-trail-out"
assert_ok "trailing-newline tag error names invalid tag" grep -q 'invalid tag' "$last_err"

run_bad "--fetch-prev rejects --gh-repo with a leading newline" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$work/ml-ghrepo-lead-out" --gh-repo "$nl"'example/repo'
assert_ok "leading-newline gh-repo error names invalid --gh-repo" grep -q 'invalid --gh-repo' "$last_err"
run_bad "--fetch-prev rejects --gh-repo with a trailing newline" sh "$stage" --fetch-prev --tag v0.4.0 --repo "$gitrepo" --out "$work/ml-ghrepo-trail-out" --gh-repo 'example/repo'"$nl"
assert_ok "trailing-newline gh-repo error names invalid --gh-repo" grep -q 'invalid --gh-repo' "$last_err"

run_bad "--stage rejects --epoch with a leading newline" sh "$stage" --stage --root "$r_draft" --version 9.8.7 --bdev "$bdev" --share-out "$work/ml-epoch-lead-share" --readme-out "$work/ml-epoch-lead/README.md" --epoch "$nl"'0'
assert_ok "leading-newline epoch error names invalid epoch" grep -q 'invalid epoch' "$last_err"
run_bad "--stage rejects --epoch with a trailing newline" sh "$stage" --stage --root "$r_draft" --version 9.8.7 --bdev "$bdev" --share-out "$work/ml-epoch-trail-share" --readme-out "$work/ml-epoch-trail/README.md" --epoch '0'"$nl"
assert_ok "trailing-newline epoch error names invalid epoch" grep -q 'invalid epoch' "$last_err"
run_bad "--stage rejects --epoch with a leading zero" sh "$stage" --stage --root "$r_draft" --version 9.8.7 --bdev "$bdev" --share-out "$work/epoch-leadzero-share" --readme-out "$work/epoch-leadzero/README.md" --epoch 010
assert_ok "leading-zero epoch error names invalid epoch" grep -q 'invalid epoch' "$last_err"
run_bad "--stage rejects --epoch 08" sh "$stage" --stage --root "$r_draft" --version 9.8.7 --bdev "$bdev" --share-out "$work/epoch-08-share" --readme-out "$work/epoch-08/README.md" --epoch 08
assert_ok "octal-like epoch error names invalid epoch" grep -q 'invalid epoch' "$last_err"
run_bad "--stage rejects --epoch 253402300800 above the ustar maximum" sh "$stage" --stage --root "$r_draft" --version 9.8.7 --bdev "$bdev" --share-out "$work/epoch-max-share" --readme-out "$work/epoch-max/README.md" --epoch 253402300800
assert_ok "out-of-range epoch error names invalid epoch" grep -q 'invalid epoch' "$last_err"
run_bad "--stage rejects --epoch 8589934592 one past the ustar maximum" sh "$stage" --stage --root "$r_draft" --version 9.8.7 --bdev "$bdev" --share-out "$work/epoch-ustar-share" --readme-out "$work/epoch-ustar/README.md" --epoch 8589934592
assert_ok "ustar-overflow epoch error names invalid epoch" grep -q 'invalid epoch' "$last_err"
run_ok "--stage rejects --epoch 8589934592 with exit 2" sh -c '"$@" >/dev/null 2>&1; [ $? -eq 2 ]' sh "$stage" --stage --root "$r_draft" --version 9.8.7 --bdev "$bdev" --share-out "$work/epoch-ustar2-share" --readme-out "$work/epoch-ustar2/README.md" --epoch 8589934592
r_epoch_ustar_max=$(new_root epoch-ustar-max)
epoch_ustar_max_tar=$work/epoch-ustar-max.tar.gz
run_ok "--stage accepts --epoch 8589934591 at the ustar maximum" sh "$stage" --stage --root "$r_epoch_ustar_max" --version 9.8.7 --bdev "$bdev" --share-out "$work/epoch-ustar-max-share" --readme-out "$work/epoch-ustar-max/README.md" --sigs-tar-out "$epoch_ustar_max_tar" --epoch 8589934591
if tar -tf "$epoch_ustar_max_tar" > "$work/epoch-ustar-max-list" 2>/dev/null; then :; else : > "$work/epoch-ustar-max-list"; fi
assert_ok "ustar-max sigs tar lists pkg.sig" grep -qxF 'pkg.sig' "$work/epoch-ustar-max-list"
assert_ok "ustar-max sigs tar lists std.sig" grep -qxF 'std.sig' "$work/epoch-ustar-max-list"

# --- 12. path, symlink and trailing-newline regressions ---------------------------------------
r_rel=$(new_root rel-share)
rel_cwd=$work/rel-cwd
mkdir -p "$rel_cwd/sub" || exit 2
run_ok "--stage accepts relative --share-out ./rel-share" sh -c 'cd "$1" || exit 2; shift; exec "$@"' sh "$rel_cwd/sub" sh "$stage" --stage --root "$r_rel" --version 9.8.7 --bdev "$bdev" --share-out ./rel-share --readme-out "$work/rel-readme-a/README.md"
assert_ok "relative ./rel-share landed under cwd" test -f "$rel_cwd/sub/rel-share/skill/SKILL.md"
run_ok "--stage accepts relative --share-out ../rel-up" sh -c 'cd "$1" || exit 2; shift; exec "$@"' sh "$rel_cwd/sub" sh "$stage" --stage --root "$r_rel" --version 9.8.7 --bdev "$bdev" --share-out ../rel-up --readme-out "$work/rel-readme-b/README.md"
assert_ok "relative ../rel-up landed under parent" test -f "$rel_cwd/rel-up/skill/SKILL.md"
run_ok "--stage accepts --share-out -dash-share" sh -c 'cd "$1" || exit 2; shift; exec "$@"' sh "$rel_cwd/sub" sh "$stage" --stage --root "$r_rel" --version 9.8.7 --bdev "$bdev" --share-out -dash-share --readme-out "$work/rel-readme-c/README.md"
assert_ok "dash share-out landed under ./ dash directory" test -f "$rel_cwd/sub/-dash-share/skill/SKILL.md"
run_ok "--fetch-prev accepts relative --out ./rel-out" sh -c 'cd "$1" || exit 2; shift; exec "$@"' sh "$rel_cwd/sub" sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out ./rel-out
assert_ok "relative ./rel-out extracted src/std" test -f "$rel_cwd/sub/rel-out/src/std/one.blood"
run_ok "--fetch-prev accepts relative --out ../fetch-up" sh -c 'cd "$1" || exit 2; shift; exec "$@"' sh "$rel_cwd/sub" sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out ../fetch-up
assert_ok "relative ../fetch-up extracted src/std" test -f "$rel_cwd/fetch-up/src/std/one.blood"
run_ok "--fetch-prev accepts --out -dash-out" sh -c 'cd "$1" || exit 2; shift; exec "$@"' sh "$rel_cwd/sub" sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out -dash-out
assert_ok "dash out extracted src/std" test -f "$rel_cwd/sub/-dash-out/src/std/one.blood"

rootlike_cwd=$work/rootlike-cwd
mkdir -p "$rootlike_cwd" || exit 2
for bad_path in '.' '..' '/' 'C:\' '/c' '/cygdrive/c'; do
    run_bad "--stage rejects root-like --share-out $bad_path" sh -c 'cd "$1" || exit 2; shift; exec "$@"' sh "$rootlike_cwd" sh "$stage" --stage --root "$r_rel" --version 9.8.7 --bdev "$bdev" --share-out "$bad_path" --readme-out "$work/rootlike/README.md"
    assert_ok "root-like share-out error names refusing root-like ($bad_path)" grep -q 'refusing root-like directory' "$last_err"
    run_bad "--fetch-prev rejects root-like --out $bad_path" sh -c 'cd "$1" || exit 2; shift; exec "$@"' sh "$rootlike_cwd" sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out "$bad_path"
    assert_ok "root-like out error names refusing root-like ($bad_path)" grep -q 'refusing root-like directory' "$last_err"
done

sym_real=$work/real-parent
mkdir -p "$sym_real/sub" || exit 2
ln -s "$sym_real" "$work/sym-parent" || exit 2
run_bad "--stage rejects symlinked --share-out parent" sh "$stage" --stage --root "$r_rel" --version 9.8.7 --bdev "$bdev" --share-out "$work/sym-parent/sub/out" --readme-out "$work/sym-readme/README.md"
assert_ok "symlinked share-out parent error names parent" grep -q 'refusing symlinked parent directory' "$last_err"
run_bad "--stage rejects symlinked --readme-out parent" sh "$stage" --stage --root "$r_rel" --version 9.8.7 --bdev "$bdev" --share-out "$work/sym-share-readme" --readme-out "$work/sym-parent/sub/README.md"
assert_ok "symlinked readme-out parent error names parent" grep -q 'refusing symlinked parent directory' "$last_err"
run_bad "--stage rejects symlinked --upgrade-out parent" sh "$stage" --stage --root "$r_rel" --version 9.8.7 --bdev "$bdev" --share-out "$work/sym-share-upgrade" --readme-out "$work/sym-upgrade/README.md" --upgrade-out "$work/sym-parent/sub/UPGRADE.md"
assert_ok "symlinked upgrade-out parent error names parent" grep -q 'refusing symlinked parent directory' "$last_err"
run_bad "--stage rejects symlinked --diff-out parent" sh "$stage" --stage --root "$r_rel" --version 9.8.7 --bdev "$bdev" --share-out "$work/sym-share-diff" --readme-out "$work/sym-diff/README.md" --diff-out "$work/sym-parent/sub/api-diff.txt"
assert_ok "symlinked diff-out parent error names parent" grep -q 'refusing symlinked parent directory' "$last_err"
run_bad "--stage rejects symlinked --sigs-tar-out parent" sh "$stage" --stage --root "$r_rel" --version 9.8.7 --bdev "$bdev" --share-out "$work/sym-share-sigs" --readme-out "$work/sym-sigs/README.md" --sigs-tar-out "$work/sym-parent/sub/api-sigs.tar.gz"
assert_ok "symlinked sigs-tar-out parent error names parent" grep -q 'refusing symlinked parent directory' "$last_err"
run_bad "--fetch-prev rejects symlinked --out parent" sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out "$work/sym-parent/sub/out"
assert_ok "symlinked out parent error names parent" grep -q 'refusing symlinked parent directory' "$last_err"
ln -s "$sym_real" "$work/sym-target" || exit 2
run_bad "--fetch-prev rejects symlinked --out target" sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out "$work/sym-target"
assert_ok "symlinked out target error names symlink target" grep -q 'refusing symlink target' "$last_err"

r_skills_link=$(new_root symlink-skills-parent)
rm -rf -- "$r_skills_link/skills" || exit 2
mkdir -p "$work/skills-real" || exit 2
cp -R "$template/skills/blood" "$work/skills-real/blood" || exit 2
ln -s "$work/skills-real" "$r_skills_link/skills" || exit 2
run_bad "--stage refuses a symlinked skills parent dir" sh "$stage" --stage --root "$r_skills_link" --version 9.8.7 --bdev "$bdev" --share-out "$work/skills-link-share" --readme-out "$work/skills-link/README.md"
assert_ok "symlinked skills error names refusing symlink" grep -q 'refusing symlink' "$last_err"

run_bad "--stage rejects --readme-out with a trailing newline" sh "$stage" --stage --root "$r_rel" --version 9.8.7 --bdev "$bdev" --share-out "$work/ml-readme-out-share" --readme-out "$work/ml-readme-out/README.md$nl"
assert_ok "trailing-newline readme-out error names invalid readme-out path" grep -q 'invalid readme-out path' "$last_err"
run_bad "--stage rejects --upgrade-out with a trailing newline" sh "$stage" --stage --root "$r_rel" --version 9.8.7 --bdev "$bdev" --share-out "$work/ml-upgrade-out-share" --readme-out "$work/ml-upgrade/README.md" --upgrade-out "$work/ml-upgrade/UPGRADE.md$nl"
assert_ok "trailing-newline upgrade-out error names invalid upgrade-out path" grep -q 'invalid upgrade-out path' "$last_err"
run_bad "--stage rejects --diff-out with a trailing newline" sh "$stage" --stage --root "$r_rel" --version 9.8.7 --bdev "$bdev" --share-out "$work/ml-diff-out-share" --readme-out "$work/ml-diff/README.md" --diff-out "$work/ml-diff/api-diff.txt$nl"
assert_ok "trailing-newline diff-out error names invalid diff-out path" grep -q 'invalid diff-out path' "$last_err"
run_bad "--stage rejects --sigs-tar-out with a trailing newline" sh "$stage" --stage --root "$r_rel" --version 9.8.7 --bdev "$bdev" --share-out "$work/ml-sigs-out-share" --readme-out "$work/ml-sigs/README.md" --sigs-tar-out "$work/ml-sigs/api-sigs.tar.gz$nl"
assert_ok "trailing-newline sigs-tar-out error names invalid sigs-tar-out path" grep -q 'invalid sigs-tar-out path' "$last_err"
run_bad "--stage rejects --bdev with a trailing newline" sh "$stage" --stage --root "$r_rel" --version 9.8.7 --bdev "$bdev$nl" --share-out "$work/ml-bdev-share" --readme-out "$work/ml-bdev/README.md"
assert_ok "trailing-newline bdev error names invalid bdev path" grep -q 'invalid bdev path' "$last_err"

mkdir -p "$work/stamp-out-dir" || exit 2
run_ok "stage --stamp-doc writes to a new file" sh "$stage" --stamp-doc readme 9.8.7 "$work/readme-in.md" "$work/stamp-ok.md"
run_bad "stage --stamp-doc rejects an existing directory path as out" sh "$stage" --stamp-doc readme 9.8.7 "$work/readme-in.md" "$work/stamp-out-dir"
assert_ok "stamp-doc directory out error names directory" grep -q 'is a directory' "$last_err"
run_bad "stage --stamp-doc rejects a trailing-slash out" sh "$stage" --stamp-doc readme 9.8.7 "$work/readme-in.md" "$work/stamp-trail/"
run_bad "compiler-seed-pr.sh --stamp-doc rejects an existing directory path as out" bash "$seed_pr" --stamp-doc readme 9.8.7 "$work/readme-in.md" "$work/stamp-out-dir"
run_bad "compiler-seed-pr.sh --stamp-doc rejects a trailing-slash path as out" bash "$seed_pr" --stamp-doc readme 9.8.7 "$work/readme-in.md" "$work/seed-trail/"

if [ "$(uname -s 2>/dev/null || printf '')" = "Darwin" ]; then
    mac_scratch=$(mktemp -d /tmp/scs-mac.XXXXXX) || exit 2
    r_mac=$(new_root mac-tmp)
    run_ok "--stage accepts a /tmp share-out on macOS through the /tmp root symlink" sh "$stage" --stage --root "$r_mac" --version 9.8.7 --bdev "$bdev" --share-out "$mac_scratch/share" --readme-out "$mac_scratch/README.md"
    assert_ok "/tmp share-out staged the skill" test -f "$mac_scratch/share/skill/SKILL.md"
    run_ok "--fetch-prev accepts a /tmp out on macOS through the /tmp root symlink" sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out "$mac_scratch/fetch"
    assert_ok "/tmp fetch out extracted src/std" test -f "$mac_scratch/fetch/src/std/one.blood"
    run_ok "--stamp-doc accepts a /tmp out on macOS" sh "$stage" --stamp-doc readme 9.8.7 "$work/readme-in.md" "$mac_scratch/stamped.md"
    assert_ok "/tmp stamp-doc copied README unchanged" cmp -s "$work/readme-in.md" "$mac_scratch/stamped.md"
    mkdir -p "$mac_scratch/real-parent/sub" || exit 2
    ln -s "$mac_scratch/real-parent" "$mac_scratch/evil-link" || exit 2
    run_bad "--stage rejects a symlinked parent under /tmp on macOS" sh "$stage" --stage --root "$r_mac" --version 9.8.7 --bdev "$bdev" --share-out "$mac_scratch/evil-link/sub/out" --readme-out "$mac_scratch/README2.md"
    assert_ok "symlinked /tmp parent error names parent" grep -q 'refusing symlinked parent directory' "$last_err"
    run_bad "--fetch-prev rejects a symlinked parent under /tmp on macOS" sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out "$mac_scratch/evil-link/sub/out2"
    assert_ok "symlinked /tmp fetch parent error names parent" grep -q 'refusing symlinked parent directory' "$last_err"
fi

# --- 13. fetch-prev root aliases, GH_HOST credentials, and newline skill entries --------------
rm_stub_bin=$work/rm-stub-bin
mkdir -p "$rm_stub_bin" || exit 2
cat > "$rm_stub_bin/rm" <<'RM_STUB_EOF'
#!/bin/sh
if [ -n "${STUB_RM_LOG:-}" ]; then
    printf 'RM %s\n' "$*" >> "$STUB_RM_LOG"
fi
exit 99
RM_STUB_EOF
chmod 0755 "$rm_stub_bin/rm" || exit 2
for bad_out in '///c' '/./c' '/cygdrive//c' '/cygdrive/./c' '/tmp/../../c' '/tmp/..' 'C:\.\' 'foo/..'; do
    : > "$work/rm.log"
    run_bad "--fetch-prev rejects root alias $bad_out before rm" env PATH="$rm_stub_bin:$PATH" STUB_RM_LOG="$work/rm.log" GH_HOST=github.com sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out "$bad_out"
    assert_ok "root alias $bad_out error names refusing root-like" grep -q 'refusing root-like directory' "$last_err"
    assert_ok "root alias $bad_out never ran rm" test ! -s "$work/rm.log"
done

fetch_preserve=$work/fetch-preserve
fetch_managed='sigs src none exclude'
seed_fetch_managed() {
    _sfm_dir=$1
    mkdir -p "$_sfm_dir/sigs" "$_sfm_dir/src/std" || exit 2
    printf 'old sig\n' > "$_sfm_dir/sigs/std.sig" || exit 2
    printf 'missing\n' > "$_sfm_dir/none" || exit 2
    printf '# old exclude\n' > "$_sfm_dir/exclude" || exit 2
    printf 'old blood\n' > "$_sfm_dir/src/std/old.blood" || exit 2
}
assert_fetch_managed_absent() {
    _afma_label=$1
    _afma_dir=$2
    _afma_skip=$3
    _afma_ok=1
    for _afma_e in $fetch_managed; do
        case " $_afma_skip " in
            *" $_afma_e "*) continue ;;
        esac
        if [ -e "$_afma_dir/$_afma_e" ] || [ -L "$_afma_dir/$_afma_e" ]; then
            _afma_ok=0
        fi
    done
    if [ "$_afma_ok" = 1 ]; then
        pass "$_afma_label"
    else
        bad "$_afma_label"
    fi
}
mkdir -p "$fetch_preserve" || exit 2
printf 'keep me\n' > "$fetch_preserve/keep.txt" || exit 2
seed_fetch_managed "$fetch_preserve"
run_ok "--fetch-prev preserves unrelated files in --out" sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out "$work/./fetch-preserve"
assert_ok "preserved out keeps keep.txt bytes" grep -qxF 'keep me' "$fetch_preserve/keep.txt"
assert_false "preserved out removes stale src files" test -e "$fetch_preserve/src/std/old.blood"
assert_ok "preserved out writes fresh src/std/one.blood" test -f "$fetch_preserve/src/std/one.blood"
assert_ok "preserved out keeps historical exclude as a regular file" test -f "$fetch_preserve/exclude"
assert_ok "preserved out keeps historical exclude as a non-symlink" test ! -L "$fetch_preserve/exclude"
assert_ok "preserved out keeps historical exclude bytes" grep -qxF '# old exclusions' "$fetch_preserve/exclude"
assert_fetch_managed_absent "preserved out clears stale managed entries" "$fetch_preserve" "src exclude"
mkdir -p "$fetch_preserve/sigs" "$fetch_preserve/src/std" || exit 2
printf 'old sig\n' > "$fetch_preserve/sigs/std.sig" || exit 2
printf 'missing\n' > "$fetch_preserve/none" || exit 2
printf 'old blood\n' > "$fetch_preserve/src/std/old.blood" || exit 2
run_ok "--fetch-prev transitions from an exclude release to an exclude-less release" sh "$stage" --fetch-prev --tag v0.2.0 --repo "$gitrepo" --out "$work/./fetch-preserve"
assert_ok "exclude-less out keeps keep.txt bytes" grep -qxF 'keep me' "$fetch_preserve/keep.txt"
assert_false "exclude-less out removes stale src files" test -e "$fetch_preserve/src/std/old.blood"
assert_ok "exclude-less out writes fresh src/pkg/two.blood" test -f "$fetch_preserve/src/pkg/two.blood"
assert_fetch_managed_absent "exclude-less out clears sigs, none, and stale exclude" "$fetch_preserve" "src"

fetch_is_file=$work/fetch-is-file
printf 'not a dir\n' > "$fetch_is_file" || exit 2
run_bad "--fetch-prev rejects a regular file --out" sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out "$fetch_is_file"
assert_ok "file out error names not a directory" grep -q 'not a directory' "$last_err"
assert_ok "file out is left untouched" grep -qxF 'not a dir' "$fetch_is_file"

gitrepo_remote=$work/gitrepo-remote
mkdir -p "$gitrepo_remote/std" "$gitrepo_remote/pkg" || exit 2
printf 'pub fn std_one() -> u8 { 1 }\n' > "$gitrepo_remote/std/one.blood" || exit 2
printf 'pub fn pkg_one() -> u8 { 2 }\n' > "$gitrepo_remote/pkg/one.blood" || exit 2
git init -q "$gitrepo_remote" || exit 2
git -C "$gitrepo_remote" add std pkg || exit 2
git -C "$gitrepo_remote" -c user.name=Test -c user.email=test@example.invalid -c commit.gpgsign=false commit -q -m 'base' || exit 2
git -C "$gitrepo_remote" tag v0.1.0 || exit 2
git -C "$gitrepo_remote" remote add origin https://github.com/example/repo.git || exit 2
printf '[{"ref":"refs/tags/v0.5.0"}]\n' > "$work/refs-050.json" || exit 2

git_stub_bin=$work/git-stub-bin
mkdir -p "$git_stub_bin" || exit 2
cat > "$git_stub_bin/git" <<'GIT_STUB_EOF'
#!/bin/sh
set -u
log=${STUB_GIT_LOG:-}
classify() {
    while [ $# -gt 0 ]; do
        case $1 in
            -C|-c) shift 2 ;;
            *) break ;;
        esac
    done
    printf '%s\n' "${1:-}"
}
check_neg() {
    _neg_rc=0
    _neg_out=$("$GIT_ASKPASS" "$1" 2>/dev/null) || _neg_rc=$?
    if [ "$_neg_rc" -eq 0 ] || [ -n "$_neg_out" ]; then
        askpass_neg_bad=$((askpass_neg_bad + 1))
    fi
    askpass_neg_n=$((askpass_neg_n + 1))
}
cmd=$(classify "$@")
real_git=
old_ifs=$IFS
IFS=:
for d in $PATH; do
    case $d in
        */git-stub-bin) continue ;;
    esac
    if [ -x "$d/git" ] && [ ! -d "$d/git" ]; then
        real_git=$d/git
        break
    fi
done
IFS=$old_ifs
git_c_dir=
if [ "$cmd" = ls-remote ] || [ "$cmd" = fetch ]; then
    cfg=
    while [ $# -gt 0 ]; do
        case $1 in
            -C)
                if [ $# -ge 2 ]; then
                    git_c_dir=$2
                    shift 2
                else
                    break
                fi ;;
            -c)
                if [ $# -ge 2 ]; then
                    cfg="$cfg $2"
                    shift 2
                else
                    break
                fi ;;
            *) break ;;
        esac
    done
    shift
    url=
    for a in "$@"; do
        case $a in
            -*) ;;
            *) url=$a; break ;;
        esac
    done
    askpass_set=0
    askpass_tok=
    askpass_tok_rc=0
    askpass_good=
    askpass_good_rc=0
    askpass_user=
    askpass_user_rc=0
    askpass_neg_n=0
    askpass_neg_bad=0
    if [ -n "${GIT_ASKPASS:-}" ]; then
        askpass_set=1
        _ap_rc=0
        askpass_tok=$("$GIT_ASKPASS" "Password for '${url}': " 2>/dev/null) || _ap_rc=$?
        askpass_tok_rc=$_ap_rc
        _ap_rc=0
        askpass_good=$("$GIT_ASKPASS" "Password for 'https://${STAGE_GIT_HOST:-}': " 2>/dev/null) || _ap_rc=$?
        askpass_good_rc=$_ap_rc
        _ap_rc=0
        askpass_user=$("$GIT_ASKPASS" "Username for '${url}': " 2>/dev/null) || _ap_rc=$?
        askpass_user_rc=$_ap_rc
        check_neg "Password for 'https://evil.example': "
        check_neg "Password for 'http://ghe.example.internal': "
        check_neg "Password for 'HTTPS://ghe.example.internal': "
        check_neg "Password for 'http://evil.example/https://ghe.example.internal': "
        check_neg "Password for 'https://evil.example\\@ghe.example.internal': "
        check_neg "Password for 'https://ghe.example.internal'@evil.example': "
        check_neg ""
        check_neg "Password"
    fi
    if [ -n "$log" ]; then
        {
            printf 'CMD %s\n' "$cmd"
            printf 'URL %s\n' "$url"
            printf 'CFG=[%s]\n' "$cfg"
            printf 'ASKPASS_SET %s\n' "$askpass_set"
            printf 'ASKPASS_TOK %s\n' "$askpass_tok"
            printf 'ASKPASS_TOK_RC %s\n' "$askpass_tok_rc"
            printf 'ASKPASS_GOOD=[%s]\n' "$askpass_good"
            printf 'ASKPASS_GOOD_RC %s\n' "$askpass_good_rc"
            printf 'ASKPASS_USER=[%s]\n' "$askpass_user"
            printf 'ASKPASS_USER_RC %s\n' "$askpass_user_rc"
            printf 'ASKPASS_NEG_N %s\n' "$askpass_neg_n"
            printf 'ASKPASS_NEG_BAD %s\n' "$askpass_neg_bad"
            printf 'GITENV %s GH_TOKEN=%s GITHUB_TOKEN=%s GH_ENTERPRISE_TOKEN=%s GITHUB_ENTERPRISE_TOKEN=%s STAGE_GIT_TOKEN=%s STAGE_GIT_HOST=%s GIT_TERMINAL_PROMPT=%s\n' "$cmd" "${GH_TOKEN:-}" "${GITHUB_TOKEN:-}" "${GH_ENTERPRISE_TOKEN:-}" "${GITHUB_ENTERPRISE_TOKEN:-}" "${STAGE_GIT_TOKEN:-}" "${STAGE_GIT_HOST:-}" "${GIT_TERMINAL_PROMPT:-}"
        } >> "$log"
    fi
    if [ "$cmd" = ls-remote ] && [ "${STUB_GIT_LS_OK:-0}" = 1 ]; then
        printf '0123456789012345678901234567890123456789\trefs/tags/%s\n' "${STUB_GIT_TAG:-v0.5.0}"
        exit 0
    fi
    if [ "$cmd" = fetch ] && [ -n "${STUB_GIT_FETCH_REPO:-}" ]; then
        [ -n "$real_git" ] || exit 127
        [ -n "$git_c_dir" ] || exit 1
        exec "$real_git" -C "$git_c_dir" fetch --no-tags --depth=1 "$STUB_GIT_FETCH_REPO" "refs/tags/${STUB_GIT_TAG:-v0.5.0}:refs/tags/${STUB_GIT_TAG:-v0.5.0}"
    fi
    exit 1
fi
[ -n "$real_git" ] || exit 127
exec "$real_git" "$@"
GIT_STUB_EOF
chmod 0755 "$git_stub_bin/git" || exit 2
git_stub_path=$git_stub_bin:$stub_path

printf '[{"ref":"refs/tags/v0.6.0"}]\n' > "$work/refs-060.json" || exit 2

bare_remote=$work/bare-remote.git
git clone --bare -q "$gitrepo" "$bare_remote" || exit 2
tag_clone=$work/tag-clone
git clone -q "$bare_remote" "$tag_clone" || exit 2
printf 'pub fn pkg_six() -> u8 { 6 }\n' > "$tag_clone/pkg/six.blood" || exit 2
git -C "$tag_clone" add pkg/six.blood || exit 2
git -C "$tag_clone" -c user.name=Test -c user.email=test@example.invalid -c commit.gpgsign=false commit -q -m 'six' || exit 2
git -C "$tag_clone" tag v0.6.0 || exit 2
git -C "$tag_clone" push -q origin refs/tags/v0.6.0 || exit 2

git_consumer=$work/git-consumer
mkdir -p "$git_consumer/std" "$git_consumer/pkg" || exit 2
printf 'pub fn std_consumer() -> u8 { 1 }\n' > "$git_consumer/std/one.blood" || exit 2
printf 'pub fn pkg_consumer() -> u8 { 2 }\n' > "$git_consumer/pkg/one.blood" || exit 2
git init -q "$git_consumer" || exit 2
git -C "$git_consumer" add std pkg || exit 2
git -C "$git_consumer" -c user.name=Test -c user.email=test@example.invalid -c commit.gpgsign=false commit -q -m 'consumer' || exit 2
git -C "$git_consumer" remote add origin "file://$bare_remote" || exit 2

out_fetch_bare_ok=$work/fetch-bare-ok
run_ok "--fetch-prev fetches a missing tag from the origin bare remote" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    sh "$stage" --fetch-prev --tag v0.6.0 --repo "$git_consumer" --out "$out_fetch_bare_ok"
assert_ok "bare remote extraction writes src/pkg/six.blood" test -f "$out_fetch_bare_ok/src/pkg/six.blood"
assert_false "bare remote fetch leaves the consumer tag-free" git -C "$git_consumer" show-ref --verify --quiet refs/tags/v0.6.0

out_fetch_bare_miss=$work/fetch-bare-miss
run_bad "--fetch-prev reports a missing tag on the origin bare remote" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    sh "$stage" --fetch-prev --tag v0.9.9 --repo "$git_consumer" --out "$out_fetch_bare_miss"
assert_ok "bare remote missing tag error names tag not found in origin" grep -q 'tag v0.9.9 not found in origin' "$last_err"

log_git_matched=$work/git-matched.log
: > "$log_git_matched"
out_matched_fetch=$work/fetch-matched-tag
run_ok "matching-refs tag fetch extracts through git fetch" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    PATH="$git_stub_path" STUB_GH_RELEASE_MODE=404 STUB_GH_REFS_MODE=json STUB_GH_REFS_JSON="$work/refs-060.json" \
    STUB_GIT_LOG="$log_git_matched" STUB_GIT_TAG=v0.6.0 STUB_GIT_FETCH_REPO="file://$bare_remote" \
    GH_TOKEN=dotcom-tok \
    sh "$stage" --fetch-prev --tag v0.6.0 --repo "$gitrepo" --out "$out_matched_fetch" --gh-repo example/repo
assert_ok "matching-refs fetch extracts src/pkg/six.blood" test -f "$out_matched_fetch/src/pkg/six.blood"
assert_ok "matching-refs fetch logs askpass enabled" grep -qxF 'ASKPASS_SET 1' "$log_git_matched"
assert_ok "matching-refs fetch logs dotcom askpass token" grep -qxF 'ASKPASS_TOK dotcom-tok' "$log_git_matched"
assert_ok "matching-refs fetch logs git fetch command" grep -qxF 'CMD fetch' "$log_git_matched"
assert_ok "matching-refs fetch logs repository URL" grep -qxF 'URL https://github.com/example/repo.git' "$log_git_matched"
assert_false "matching-refs fetch leaves source tag-free" git -C "$gitrepo" show-ref --verify --quiet refs/tags/v0.6.0

log_gh_a=$work/gh-env-a.log
log_git_a=$work/git-a.log
: > "$log_gh_a"
: > "$log_git_a"
run_bad "fetch-prev on enterprise gh-repo without enterprise token fetches without askpass" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    PATH="$git_stub_path" STUB_GH_ENV_LOG="$log_gh_a" STUB_GH_RELEASE_MODE=404 STUB_GH_REFS_MODE=json STUB_GH_REFS_JSON="$work/refs-050.json" STUB_GIT_LOG="$log_git_a" \
    GH_HOST=ghe.example.internal GH_TOKEN=dotcom-tok GITHUB_TOKEN=dotcom-github-tok \
    sh "$stage" --fetch-prev --tag v0.5.0 --repo "$gitrepo" --out "$work/gh-a-out" --gh-repo example/repo
assert_ok "enterprise gh sees GH_HOST and no dotcom GH_TOKEN" grep -qxF 'ENV GH_HOST=ghe.example.internal GH_TOKEN= GITHUB_TOKEN= GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN=' "$log_gh_a"

log_gh_default=$work/gh-env-default.log
: > "$log_gh_default"
run_ok "fetch-prev on default github.com gh-repo hides enterprise tokens" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    PATH="$git_stub_path" STUB_GH_ENV_LOG="$log_gh_default" STUB_GH_RELEASE_MODE=404 STUB_GH_REFS_MODE=empty \
    GH_TOKEN=dotcom-tok GH_ENTERPRISE_TOKEN=ghe-tok GITHUB_ENTERPRISE_TOKEN=ghe-github-tok \
    sh "$stage" --fetch-prev --tag v0.5.0 --repo "$gitrepo" --out "$work/gh-default-out" --gh-repo example/repo --allow-missing
assert_ok "default github.com gh sees GH_HOST and hides enterprise tokens" grep -qxF 'ENV GH_HOST=github.com GH_TOKEN=dotcom-tok GITHUB_TOKEN= GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN=' "$log_gh_default"
assert_ok "enterprise gh-repo fetch uses enterprise URL" grep -qxF 'URL https://ghe.example.internal/example/repo.git' "$log_git_a"
assert_ok "enterprise fetch without enterprise token uses no askpass" grep -qxF 'ASKPASS_SET 0' "$log_git_a"
assert_ok "enterprise fetch without token clears all token and STAGE_GIT variables" grep -qxF 'GITENV fetch GH_TOKEN= GITHUB_TOKEN= GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN= STAGE_GIT_TOKEN= STAGE_GIT_HOST= GIT_TERMINAL_PROMPT=0' "$log_git_a"

log_git_b=$work/git-b.log
: > "$log_git_b"
run_bad "fetch-prev on enterprise gh-repo with enterprise token uses askpass" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    PATH="$git_stub_path" STUB_GH_RELEASE_MODE=404 STUB_GH_REFS_MODE=json STUB_GH_REFS_JSON="$work/refs-050.json" STUB_GIT_LOG="$log_git_b" \
    GH_HOST=ghe.example.internal GH_TOKEN=dotcom-tok GH_ENTERPRISE_TOKEN=ghe-tok \
    sh "$stage" --fetch-prev --tag v0.5.0 --repo "$gitrepo" --out "$work/gh-b-out" --gh-repo example/repo
assert_ok "enterprise gh-repo fetch uses enterprise URL with token" grep -qxF 'URL https://ghe.example.internal/example/repo.git' "$log_git_b"
assert_ok "enterprise askpass-armed fetch disables credential helpers" grep -qF 'credential.helper=' "$log_git_b"
assert_ok "enterprise askpass-armed fetch disables redirects" grep -qF 'http.followRedirects=false' "$log_git_b"
assert_ok "enterprise token enables askpass" grep -qxF 'ASKPASS_SET 1' "$log_git_b"
assert_ok "enterprise askpass returns the enterprise token" grep -qxF 'ASKPASS_TOK ghe-tok' "$log_git_b"
assert_ok "enterprise askpass real Git prompt exits 0" grep -qxF 'ASKPASS_TOK_RC 0' "$log_git_b"
assert_ok "enterprise askpass answers the matching-host prompt" grep -qxF 'ASKPASS_GOOD=[ghe-tok]' "$log_git_b"
assert_ok "enterprise askpass username prompt returns x-access-token" grep -qxF 'ASKPASS_USER=[x-access-token]' "$log_git_b"
assert_ok "enterprise askpass ran all eight negative prompt checks" grep -qxF 'ASKPASS_NEG_N 8' "$log_git_b"
assert_ok "enterprise askpass rejected every negative prompt" grep -qxF 'ASKPASS_NEG_BAD 0' "$log_git_b"
assert_false "enterprise askpass never returns the dotcom token" grep -qF 'ASKPASS_TOK dotcom-tok' "$log_git_b"

git -C "$gitrepo_remote" remote set-url origin https://github.com/example/repo.git || exit 2
log_git_c=$work/git-c.log
: > "$log_git_c"
run_bad "fetch-prev origin on github.com does not use askpass under another GH_HOST" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    PATH="$git_stub_path" STUB_GIT_LOG="$log_git_c" STUB_GIT_LS_OK=1 \
    GH_HOST=ghe.example.internal GH_TOKEN=dotcom-tok GITHUB_TOKEN=dotcom-github-tok GH_ENTERPRISE_TOKEN=ghe-tok GITHUB_ENTERPRISE_TOKEN=ghe-github-tok \
    sh "$stage" --fetch-prev --tag v0.5.0 --repo "$gitrepo_remote" --out "$work/gh-c-out"
assert_ok "cross-host ls-remote still targets the github.com origin" grep -qxF 'URL https://github.com/example/repo.git' "$log_git_c"
assert_ok "cross-host origin lookup uses no askpass" test "$(grep -cxF 'ASKPASS_SET 0' "$log_git_c")" = 2
assert_ok "cross-host ls-remote clears all token and STAGE_GIT variables" grep -qxF 'GITENV ls-remote GH_TOKEN= GITHUB_TOKEN= GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN= STAGE_GIT_TOKEN= STAGE_GIT_HOST= GIT_TERMINAL_PROMPT=0' "$log_git_c"
assert_ok "cross-host fetch clears all token and STAGE_GIT variables" grep -qxF 'GITENV fetch GH_TOKEN= GITHUB_TOKEN= GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN= STAGE_GIT_TOKEN= STAGE_GIT_HOST= GIT_TERMINAL_PROMPT=0' "$log_git_c"

git -C "$gitrepo_remote" remote set-url origin https://ghe.example.internal/example/repo.git || exit 2
log_git_d1=$work/git-d1.log
: > "$log_git_d1"
run_bad "fetch-prev enterprise origin without enterprise token uses no askpass" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    PATH="$git_stub_path" STUB_GIT_LOG="$log_git_d1" STUB_GIT_LS_OK=1 \
    GH_HOST=ghe.example.internal GH_TOKEN=dotcom-tok \
    sh "$stage" --fetch-prev --tag v0.5.0 --repo "$gitrepo_remote" --out "$work/gh-d1-out"
assert_ok "enterprise origin fetch uses no askpass without enterprise token" test "$(grep -cxF 'ASKPASS_SET 0' "$log_git_d1")" = 2
assert_ok "enterprise origin ls-remote without token clears all token and STAGE_GIT variables" grep -qxF 'GITENV ls-remote GH_TOKEN= GITHUB_TOKEN= GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN= STAGE_GIT_TOKEN= STAGE_GIT_HOST= GIT_TERMINAL_PROMPT=0' "$log_git_d1"
assert_ok "enterprise origin fetch without token clears all token and STAGE_GIT variables" grep -qxF 'GITENV fetch GH_TOKEN= GITHUB_TOKEN= GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN= STAGE_GIT_TOKEN= STAGE_GIT_HOST= GIT_TERMINAL_PROMPT=0' "$log_git_d1"

log_git_d2=$work/git-d2.log
: > "$log_git_d2"
run_bad "fetch-prev enterprise origin with enterprise token uses askpass" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    PATH="$git_stub_path" STUB_GIT_LOG="$log_git_d2" \
    GH_HOST=ghe.example.internal GH_TOKEN=dotcom-tok GH_ENTERPRISE_TOKEN=ghe-tok \
    sh "$stage" --fetch-prev --tag v0.5.0 --repo "$gitrepo_remote" --out "$work/gh-d2-out"
assert_ok "enterprise token enables askpass on enterprise origin" grep -qxF 'ASKPASS_SET 1' "$log_git_d2"
assert_ok "enterprise origin askpass returns the enterprise token" grep -qxF 'ASKPASS_TOK ghe-tok' "$log_git_d2"
assert_ok "enterprise origin askpass-armed fetch sets credential.helper=" grep -qF 'credential.helper=' "$log_git_d2"
assert_ok "enterprise origin askpass-armed fetch disables redirects" grep -qF 'http.followRedirects=false' "$log_git_d2"
assert_ok "enterprise origin askpass rejected every negative prompt" grep -qxF 'ASKPASS_NEG_BAD 0' "$log_git_d2"

git -C "$gitrepo_remote" remote set-url origin https://github.com/example/repo.git || exit 2
log_git_e=$work/git-e.log
: > "$log_git_e"
run_bad "fetch-prev default gh host uses dotcom token for github.com origin" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    PATH="$git_stub_path" STUB_GIT_LOG="$log_git_e" \
    GH_TOKEN=dotcom-tok GH_ENTERPRISE_TOKEN=ghe-tok \
    sh "$stage" --fetch-prev --tag v0.5.0 --repo "$gitrepo_remote" --out "$work/gh-e-out"
assert_ok "default host github.com origin uses askpass" grep -qxF 'ASKPASS_SET 1' "$log_git_e"
assert_ok "github.com origin askpass returns dotcom token" grep -qxF 'ASKPASS_TOK dotcom-tok' "$log_git_e"
assert_ok "github.com origin askpass-armed fetch sets credential.helper=" grep -qF 'credential.helper=' "$log_git_e"
assert_ok "github.com origin askpass-armed fetch disables redirects" grep -qF 'http.followRedirects=false' "$log_git_e"
assert_ok "github.com origin askpass rejected every negative prompt" grep -qxF 'ASKPASS_NEG_BAD 0' "$log_git_e"

git -C "$gitrepo_remote" remote set-url origin https://ghe.example.internal/example/repo.git || exit 2
log_git_f=$work/git-f.log
: > "$log_git_f"
run_bad "fetch-prev default gh host does not askpass for another host origin" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    PATH="$git_stub_path" STUB_GIT_LOG="$log_git_f" STUB_GIT_LS_OK=1 \
    GH_TOKEN=dotcom-tok GITHUB_TOKEN=dotcom-github-tok GH_ENTERPRISE_TOKEN=ghe-tok GITHUB_ENTERPRISE_TOKEN=ghe-github-tok \
    sh "$stage" --fetch-prev --tag v0.5.0 --repo "$gitrepo_remote" --out "$work/gh-f-out"
assert_ok "default host github.com does not askpass for enterprise origin" test "$(grep -cxF 'ASKPASS_SET 0' "$log_git_f")" = 2
assert_ok "default host github.com ls-remote for enterprise origin clears all token variables" grep -qxF 'GITENV ls-remote GH_TOKEN= GITHUB_TOKEN= GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN= STAGE_GIT_TOKEN= STAGE_GIT_HOST= GIT_TERMINAL_PROMPT=0' "$log_git_f"
assert_ok "default host github.com fetch for enterprise origin clears all token variables" grep -qxF 'GITENV fetch GH_TOKEN= GITHUB_TOKEN= GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN= STAGE_GIT_TOKEN= STAGE_GIT_HOST= GIT_TERMINAL_PROMPT=0' "$log_git_f"

for bad_host in 'evil.com/path' 'user@github.com' 'github.com?x' 'bad host' '-flag'; do
    run_bad "--fetch-prev rejects invalid GH_HOST $bad_host" env GH_HOST="$bad_host" sh "$stage" --fetch-prev --tag v0.5.0 --repo "$gitrepo" --out "$work/gh-host-bad-out"
    assert_ok "invalid GH_HOST $bad_host error names invalid GH_HOST" grep -q 'invalid GH_HOST' "$last_err"
done

r_nl=$(new_root nl-skill)
mkdir -p "$work/nl-outside" || exit 2
printf 'top-secret-value\n' > "$work/nl-outside/secret.txt" || exit 2
printf 'plain\n' > "$r_nl/skills/blood/x" || exit 2
mkdir -p "$r_nl/skills/blood/x${nl}${work}/nl-outside" || exit 2
printf 'decoy\n' > "$r_nl/skills/blood/x${nl}${work}/nl-outside/secret.txt" || exit 2
run_bad "--stage refuses a newline in a skills/blood directory name" sh "$stage" --stage --root "$r_nl" --version 9.8.7 --bdev "$bdev" --share-out "$work/nl-share" --readme-out "$work/nl-readme/README.md"
assert_ok "newline skill directory error names newline" grep -q 'newline' "$last_err"
assert_false "newline skill directory does not copy mirrored outside file" test -e "$work/nl-share/skill${work}/nl-outside/secret.txt"

r_nl2=$(new_root nl-skill-file)
printf 'x\n' > "$r_nl2/skills/blood/bad${nl}name.md" || exit 2
run_bad "--stage refuses a newline in a skills/blood file name" sh "$stage" --stage --root "$r_nl2" --version 9.8.7 --bdev "$bdev" --share-out "$work/nl-file-share" --readme-out "$work/nl-file-readme/README.md"
assert_ok "newline skill file error names newline" grep -q 'newline' "$last_err"

# --- 14. focused directory targets, tool requirements, empty signatures, chmod scope, tokens ---
r_focus=$(new_root focus)

focus_stamp_dir=$work/focus-stamp-dir
mkdir -p "$focus_stamp_dir" || exit 2
run_bad "--stamp-doc rejects an existing directory target" sh "$stage" --stamp-doc readme 9.8.7 "$work/readme-in.md" "$focus_stamp_dir"
assert_ok "stamp-doc existing directory error names directory target" grep -q 'refusing directory target' "$last_err"
assert_ok "stamp-doc existing directory target stays empty" test -z "$(ls -A "$focus_stamp_dir")"
run_bad "--stamp-doc rejects a trailing-slash directory target" sh "$stage" --stamp-doc readme 9.8.7 "$work/readme-in.md" "$work/focus-stamp-trail/"
assert_ok "stamp-doc trailing-slash error names directory target" grep -q 'refusing directory target' "$last_err"
assert_false "stamp-doc trailing-slash creates no target" test -e "$work/focus-stamp-trail"

focus_sigs_dir=$work/focus-sigs-dir
mkdir -p "$focus_sigs_dir" || exit 2
run_bad "--stage rejects a --sigs-tar-out directory target" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$work/focus-sigs-share" --readme-out "$work/focus-sigs-readme/README.md" --sigs-tar-out "$focus_sigs_dir"
assert_ok "sigs-tar existing directory error names directory target" grep -q 'refusing directory target' "$last_err"
assert_ok "sigs-tar existing directory target stays empty" test -z "$(ls -A "$focus_sigs_dir")"
run_bad "--stage rejects a trailing-slash --sigs-tar-out target" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$work/focus-sigs-trail-share" --readme-out "$work/focus-sigs-trail-readme/README.md" --sigs-tar-out "$work/focus-sigs-trail/"
assert_ok "sigs-tar trailing-slash error names directory target" grep -q 'refusing directory target' "$last_err"
assert_false "sigs-tar trailing-slash creates no target" test -e "$work/focus-sigs-trail"

focus_diff_dir=$work/focus-diff-dir
mkdir -p "$focus_diff_dir" || exit 2
run_bad "--stage rejects a --diff-out directory target" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$work/focus-diff-share" --readme-out "$work/focus-diff-readme/README.md" --diff-out "$focus_diff_dir"
assert_ok "diff-out existing directory error names directory target" grep -q 'refusing directory target' "$last_err"
assert_ok "diff-out existing directory target stays empty" test -z "$(ls -A "$focus_diff_dir")"
run_bad "--stage rejects a trailing-slash --diff-out target" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$work/focus-diff-trail-share" --readme-out "$work/focus-diff-trail-readme/README.md" --diff-out "$work/focus-diff-trail/"
assert_ok "diff-out trailing-slash error names directory target" grep -q 'refusing directory target' "$last_err"
assert_false "diff-out trailing-slash creates no target" test -e "$work/focus-diff-trail"

focus_up_dir=$work/focus-up-dir
mkdir -p "$focus_up_dir" || exit 2
run_bad "--stage rejects an --upgrade-out directory target" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$work/focus-up-share" --readme-out "$work/focus-up-readme/README.md" --upgrade-out "$focus_up_dir"
assert_ok "upgrade-out existing directory error names directory target" grep -q 'refusing directory target' "$last_err"
assert_ok "upgrade-out existing directory target stays empty" test -z "$(ls -A "$focus_up_dir")"
run_bad "--stage rejects a trailing-slash --upgrade-out target" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$work/focus-up-trail-share" --readme-out "$work/focus-up-trail-readme/README.md" --upgrade-out "$work/focus-up-trail/"
assert_ok "upgrade-out trailing-slash error names directory target" grep -q 'refusing directory target' "$last_err"
assert_false "upgrade-out trailing-slash creates no target" test -e "$work/focus-up-trail"

no_gh_bin=$work/no-gh-bin
mkdir -p "$no_gh_bin" || exit 2
ln -s "$(command -v sh)" "$no_gh_bin/sh" || exit 2
ln -s "$(command -v grep)" "$no_gh_bin/grep" || exit 2
run_bad "--fetch-prev --gh-repo fails closed when gh is missing" env PATH="$no_gh_bin" GH_HOST=github.com sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out "$work/no-gh-out" --gh-repo example/repo
assert_ok "missing gh error names gh is required" grep -q 'gh is required when --gh-repo is set' "$last_err"
assert_false "missing gh creates no --out directory" test -e "$work/no-gh-out"

no_jq_bin=$work/no-jq-bin
mkdir -p "$no_jq_bin" || exit 2
ln -s "$(command -v sh)" "$no_jq_bin/sh" || exit 2
ln -s "$(command -v grep)" "$no_jq_bin/grep" || exit 2
ln -s "$ghstub" "$no_jq_bin/gh" || exit 2
run_bad "--fetch-prev --gh-repo fails closed when jq is missing" env PATH="$no_jq_bin" GH_HOST=github.com sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out "$work/no-jq-out" --gh-repo example/repo
assert_ok "missing jq error names jq is required" grep -q 'jq is required when --gh-repo is set' "$last_err"
assert_false "missing jq creates no --out directory" test -e "$work/no-jq-out"

r_sig_empty=$(new_root gen-empty)
run_bad "--stage rejects gen-std-sig exit 0 with empty stdout" env STUB_BDEV_GEN_MODE=empty sh "$stage" --stage --root "$r_sig_empty" --version 9.8.7 --bdev "$bdev" --share-out "$work/gen-empty-share" --readme-out "$work/gen-empty/README.md"
assert_ok "empty gen-std-sig error names no signatures for std" grep -q 'gen-std-sig produced no signatures for std' "$last_err"

r_sig_comment=$(new_root gen-comment-only)
run_bad "--stage rejects gen-std-sig exit 0 with comment-only stdout" env STUB_BDEV_GEN_MODE=comment-only sh "$stage" --stage --root "$r_sig_comment" --version 9.8.7 --bdev "$bdev" --share-out "$work/gen-comment-share" --readme-out "$work/gen-comment/README.md"
assert_ok "comment-only gen-std-sig error names no signatures for std" grep -q 'gen-std-sig produced no signatures for std' "$last_err"

r_chmod=$(new_root chmod-scope)
mkdir -p "$r_chmod/skills/blood/sub" || exit 2
printf 'extra\n' > "$r_chmod/skills/blood/extra.md" || exit 2
chmod 0755 "$r_chmod/skills/blood/extra.md" "$r_chmod/skills/blood/SKILL.md" || exit 2
chmod 0700 "$r_chmod/skills/blood/sub" || exit 2
share_chmod=$work/chmod-scope-share
mkdir -p "$share_chmod/keepdir" || exit 2
printf 'keep\n' > "$share_chmod/keep" || exit 2
printf 'keep inner\n' > "$share_chmod/keepdir/inner" || exit 2
chmod 0600 "$share_chmod/keep" "$share_chmod/keepdir/inner" || exit 2
chmod 0700 "$share_chmod/keepdir" || exit 2
run_ok "--stage normalizes only managed share subdirectories" sh "$stage" --stage --root "$r_chmod" --version 9.8.7 --bdev "$bdev" --share-out "$share_chmod" --readme-out "$work/chmod-readme/README.md"
assert_ok "unrelated --share-out file keeps mode 0600" test "$(mode_of "$share_chmod/keep")" = 600
assert_ok "unrelated --share-out directory keeps mode 0700" test "$(mode_of "$share_chmod/keepdir")" = 700
assert_ok "unrelated --share-out directory file keeps mode 0600" test "$(mode_of "$share_chmod/keepdir/inner")" = 600
assert_ok "staged skill directory gets mode 0755" test "$(mode_of "$share_chmod/skill")" = 755
assert_ok "staged skill file gets mode 0644" test "$(mode_of "$share_chmod/skill/SKILL.md")" = 644
assert_ok "staged extra skill file gets mode 0644" test "$(mode_of "$share_chmod/skill/extra.md")" = 644
assert_ok "staged nested skill directory gets mode 0755" test "$(mode_of "$share_chmod/skill/sub")" = 755
assert_ok "staged migrations directory gets mode 0755" test "$(mode_of "$share_chmod/migrations")" = 755
assert_ok "staged migrations file gets mode 0644" test "$(mode_of "$share_chmod/migrations/UPGRADE.md")" = 644

sens_share=$work/sentinel-share
mkdir -p "$sens_share/skill/old-dir" || exit 2
printf 'SENTINEL\n' > "$sens_share/skill/old-dir/sentinel" || exit 2
printf 'KEEP\n' > "$sens_share/skill/keep.txt" || exit 2
printf 'KEEP_README\n' > "$work/sentinel-readme.md" || exit 2
printf 'KEEP_README\n' > "$work/sentinel-readme-want" || exit 2
run_bad "--stage rejects a --diff-out directory target before clearing share-out" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$sens_share" --readme-out "$work/sentinel-readme.md" --diff-out "$sens_share/skill/old-dir"
assert_ok "diff-out directory target error names directory target" grep -q 'refusing directory target' "$last_err"
assert_ok "diff-out directory target preserves existing share sentinel" test -f "$sens_share/skill/old-dir/sentinel"
assert_ok "diff-out directory target preserves unrelated share file" test -f "$sens_share/skill/keep.txt"
assert_ok "diff-out directory target preserves existing readme" cmp -s "$work/sentinel-readme.md" "$work/sentinel-readme-want"

run_bad "--stage rejects a trailing-slash --sigs-tar-out before clearing share-out" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$sens_share" --readme-out "$work/sentinel-readme.md" --sigs-tar-out "$work/nonexistent-dir/"
assert_ok "trailing-slash sigs-tar-out error names directory target" grep -q 'refusing directory target' "$last_err"
assert_ok "trailing-slash sigs-tar-out preserves existing share sentinel" test -f "$sens_share/skill/old-dir/sentinel"
assert_ok "trailing-slash sigs-tar-out preserves existing readme" cmp -s "$work/sentinel-readme.md" "$work/sentinel-readme-want"
assert_false "trailing-slash sigs-tar-out creates no target" test -e "$work/nonexistent-dir"

fake_win_bin=$work/fake-win-bin
mkdir -p "$fake_win_bin" || exit 2
for _cmd in sh bash mkdir rm cat awk grep sed tar gzip env pwd dirname basename git mktemp chmod mv cp tr wc head sort find date touch sha256sum shasum; do
    _old_ifs=$IFS
    IFS=:
    for _d in $PATH; do
        if [ -f "$_d/$_cmd" ] && [ -x "$_d/$_cmd" ]; then
            ln -s "$_d/$_cmd" "$fake_win_bin/$_cmd" || exit 2
            break
        fi
    done
    IFS=$_old_ifs
done
cat > "$fake_win_bin/uname" <<'FAKE_UNAME_EOF'
#!/bin/sh
printf '%s\n' MSYS_NT-10.0
FAKE_UNAME_EOF
chmod 0755 "$fake_win_bin/uname" || exit 2
win_stage_in_work() {
    _wsw_path=$1
    shift
    (CDPATH='' cd "$work" && env PATH="$_wsw_path" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" "$@")
}
for _win_target in 'foo\.' 'foo\..' 'C:'; do
    run_bad "--stage rejects Windows-style directory target $_win_target under MSYS uname without cygpath" win_stage_in_work "$fake_win_bin" --share-out "$sens_share" --readme-out "$work/sentinel-readme.md" --diff-out "$_win_target"
    assert_ok "MSYS uname target $_win_target error names directory target" grep -q 'refusing directory target' "$last_err"
    assert_ok "MSYS uname target $_win_target preserves existing share sentinel" test -f "$sens_share/skill/old-dir/sentinel"
    assert_ok "MSYS uname target $_win_target preserves existing share file" test -f "$sens_share/skill/keep.txt"
    assert_ok "MSYS uname target $_win_target preserves existing readme" cmp -s "$work/sentinel-readme.md" "$work/sentinel-readme-want"
done

coll_share=$work/collision-share
mkdir -p "$coll_share/migrations" || exit 2
printf 'MIGRATION_SENTINEL\n' > "$coll_share/migrations/keep.txt" || exit 2
printf 'MIGRATION_SENTINEL\n' > "$work/migration-sentinel-want" || exit 2
run_bad "--stage rejects a --diff-out colliding with a nonexistent managed skill directory before clearing share-out" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$coll_share" --readme-out "$work/sentinel-readme.md" --diff-out "$coll_share/skill"
assert_ok "managed-dir collision error names directory target" grep -q 'refusing directory target' "$last_err"
assert_ok "managed-dir collision preserves existing migrations sentinel" cmp -s "$coll_share/migrations/keep.txt" "$work/migration-sentinel-want"
assert_ok "managed-dir collision preserves existing readme" cmp -s "$work/sentinel-readme.md" "$work/sentinel-readme-want"
assert_false "managed-dir collision creates no skill directory" test -e "$coll_share/skill"

fresh_coll=$work/fresh-coll
run_bad "--stage rejects a managed-dir collision before creating an absent --share-out" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$fresh_coll/share" --readme-out "$work/sentinel-readme.md" --diff-out "$fresh_coll/share/skill"
assert_ok "absent share-out collision error names directory target" grep -q 'refusing directory target' "$last_err"
assert_false "absent share-out collision creates no share-out parent" test -e "$fresh_coll"
assert_ok "absent share-out collision preserves existing readme" cmp -s "$work/sentinel-readme.md" "$work/sentinel-readme-want"

stage_in_work() {
    (CDPATH='' cd "$work" && sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" "$@")
}

case $(uname -s 2>/dev/null || printf '') in
    MINGW*|MSYS*|CYGWIN*) ;;
    *)
        colon_share=$work/x:out
        mkdir -p "$colon_share/migrations" || exit 2
        printf 'MIGRATION_SENTINEL\n' > "$colon_share/migrations/keep.txt" || exit 2
        printf 'KEEP_README\n' > "$work/sentinel-readme.md" || exit 2
        run_bad "--stage rejects a mixed absolute-vs-relative POSIX x:out managed-dir collision" stage_in_work --share-out "$colon_share" --diff-out 'x:out/skill' --readme-out "$work/sentinel-readme.md"
        assert_ok "POSIX x:out collision error names directory target" grep -q 'refusing directory target' "$last_err"
        assert_ok "POSIX x:out collision preserves migrations sentinel" cmp -s "$work/x:out/migrations/keep.txt" "$work/migration-sentinel-want"
        assert_ok "POSIX x:out collision preserves readme sentinel" cmp -s "$work/sentinel-readme.md" "$work/sentinel-readme-want"
        assert_false "POSIX x:out collision creates no skill directory" test -e "$work/x:out/skill"
        ;;
esac

if [ "$(uname -s 2>/dev/null || printf '')" = "Darwin" ]; then
    darwin_tmp_scratch=
    case $work in
        /private/tmp/*)
            canon_share=$work/darwin-tmp-share
            uncanon_share=/tmp/${work#/private/tmp/}/darwin-tmp-share
            ;;
        /private/var/*)
            canon_share=$work/darwin-tmp-share
            uncanon_share=/var/${work#/private/var/}/darwin-tmp-share
            ;;
        *)
            darwin_tmp_scratch=$(mktemp -d /tmp/scs-darwin.XXXXXX) || exit 2
            canon_share=$(CDPATH='' cd -P -- "$darwin_tmp_scratch" && pwd -P) || exit 2
            canon_share=$canon_share/share
            uncanon_share=$darwin_tmp_scratch/share
            ;;
    esac
    mkdir -p "$canon_share/migrations" || exit 2
    printf 'MIGRATION_SENTINEL\n' > "$canon_share/migrations/keep.txt" || exit 2
    run_bad "--stage rejects an uncanonicalized /tmp --share-out with canonical --diff-out collision" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$uncanon_share" --readme-out "$work/sentinel-readme.md" --diff-out "$canon_share/skill"
    assert_ok "uncanonicalized /tmp share with canonical diff error names directory target" grep -q 'refusing directory target' "$last_err"
    assert_ok "uncanonicalized /tmp share with canonical diff preserves migrations sentinel" cmp -s "$canon_share/migrations/keep.txt" "$work/migration-sentinel-want"
    assert_false "uncanonicalized /tmp share with canonical diff creates no skill directory" test -e "$canon_share/skill"
    run_bad "--stage rejects a canonical --share-out with uncanonicalized /tmp --diff-out collision" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$canon_share" --readme-out "$work/sentinel-readme.md" --diff-out "$uncanon_share/skill"
    assert_ok "canonical share with uncanonicalized /tmp diff error names directory target" grep -q 'refusing directory target' "$last_err"
    assert_ok "canonical share with uncanonicalized /tmp diff preserves migrations sentinel" cmp -s "$canon_share/migrations/keep.txt" "$work/migration-sentinel-want"
    assert_false "canonical share with uncanonicalized /tmp diff creates no skill directory" test -e "$canon_share/skill"
    run_bad "--stage rejects both uncanonicalized /tmp --share-out and --diff-out collision" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$uncanon_share" --readme-out "$work/sentinel-readme.md" --diff-out "$uncanon_share/skill"
    assert_ok "both uncanonicalized /tmp collision error names directory target" grep -q 'refusing directory target' "$last_err"
    assert_ok "both uncanonicalized /tmp collision preserves migrations sentinel" cmp -s "$canon_share/migrations/keep.txt" "$work/migration-sentinel-want"
    assert_false "both uncanonicalized /tmp collision creates no skill directory" test -e "$canon_share/skill"
    run_bad "--stage rejects an uppercase SKILL collision on a case-insensitive host" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$canon_share" --readme-out "$work/sentinel-readme.md" --diff-out "$canon_share/SKILL"
    assert_ok "uppercase SKILL collision error names directory target" grep -q 'refusing directory target' "$last_err"
    assert_ok "uppercase SKILL collision preserves migrations sentinel" cmp -s "$canon_share/migrations/keep.txt" "$work/migration-sentinel-want"
    assert_ok "uppercase SKILL collision preserves readme sentinel" cmp -s "$work/sentinel-readme.md" "$work/sentinel-readme-want"
    [ -z "$darwin_tmp_scratch" ] || rm -rf -- "$darwin_tmp_scratch"
    darwin_tmp_scratch=
fi

case $(uname -s 2>/dev/null || printf '') in
    MINGW*|MSYS*|CYGWIN*) ;;
    *)
        bs_share=$work/bs-share
        run_ok "--stage accepts a literal backslash sibling POSIX --diff-out" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$bs_share" --readme-out "$work/bs-readme/README.md" --diff-out "$work/bs-share\\skill"
        assert_ok "literal backslash POSIX --diff-out was created outside managed dirs" test -f "$work/bs-share\\skill"
        assert_false "literal backslash POSIX --diff-out did not land inside share skill dir" test -e "$bs_share/skill/bs-share\\skill"
        ;;
esac

run_bad "--stage rejects a dot-leaf --upgrade-out before clearing share-out" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$sens_share" --readme-out "$work/sentinel-readme.md" --upgrade-out "$work/nonexistent/."
assert_ok "dot-leaf upgrade-out error names directory target" grep -q 'refusing directory target' "$last_err"
assert_ok "dot-leaf upgrade-out preserves existing share sentinel" test -f "$sens_share/skill/old-dir/sentinel"
assert_ok "dot-leaf upgrade-out preserves existing readme" cmp -s "$work/sentinel-readme.md" "$work/sentinel-readme-want"
assert_false "dot-leaf upgrade-out creates no target" test -e "$work/nonexistent"

mkdir -p "$work/symlink-dir-target" || exit 2
printf 'SYMLINK_SENTINEL\n' > "$work/symlink-dir-target/keep" || exit 2
ln -s "$work/symlink-dir-target" "$work/symlink-diff-out" || exit 2
run_bad "--stage rejects a symlink-to-directory --diff-out without trailing slash" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$sens_share" --readme-out "$work/sentinel-readme.md" --diff-out "$work/symlink-diff-out"
assert_ok "symlink-to-directory diff-out error names refusing symlink target" grep -q 'refusing symlink target' "$last_err"
assert_ok "symlink-to-directory diff-out preserves existing share sentinel" test -f "$sens_share/skill/old-dir/sentinel"
assert_ok "symlink-to-directory diff-out preserves existing readme" cmp -s "$work/sentinel-readme.md" "$work/sentinel-readme-want"

git -C "$gitrepo_remote" remote set-url origin https://github.com/example/repo.git || exit 2
log_tok_gh=$work/tok-gh.log
: > "$log_tok_gh"
run_bad "fetch-prev github.com fallback uses GITHUB_TOKEN and strips enterprise tokens on ls-remote and fetch" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    PATH="$git_stub_path" STUB_GIT_LOG="$log_tok_gh" STUB_GIT_LS_OK=1 \
    GITHUB_TOKEN=gh-fallback-tok GH_ENTERPRISE_TOKEN=ent-tok GITHUB_ENTERPRISE_TOKEN=ent-gh-tok \
    sh "$stage" --fetch-prev --tag v0.5.0 --repo "$gitrepo_remote" --out "$work/tok-gh-out"
assert_ok "github.com fallback asks with GITHUB_TOKEN" grep -qxF 'ASKPASS_TOK gh-fallback-tok' "$log_tok_gh"
assert_ok "github.com fallback strips enterprise tokens on ls-remote" grep -qxF 'GITENV ls-remote GH_TOKEN= GITHUB_TOKEN=gh-fallback-tok GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN= STAGE_GIT_TOKEN=gh-fallback-tok STAGE_GIT_HOST=github.com GIT_TERMINAL_PROMPT=0' "$log_tok_gh"
assert_ok "github.com fallback strips enterprise tokens on fetch" grep -qxF 'GITENV fetch GH_TOKEN= GITHUB_TOKEN=gh-fallback-tok GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN= STAGE_GIT_TOKEN=gh-fallback-tok STAGE_GIT_HOST=github.com GIT_TERMINAL_PROMPT=0' "$log_tok_gh"

git -C "$gitrepo_remote" remote set-url origin https://ghe.example.internal/example/repo.git || exit 2
log_tok_ghe=$work/tok-ghe.log
: > "$log_tok_ghe"
run_bad "fetch-prev enterprise fallback uses GITHUB_ENTERPRISE_TOKEN and strips dotcom tokens on ls-remote and fetch" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    PATH="$git_stub_path" STUB_GIT_LOG="$log_tok_ghe" STUB_GIT_LS_OK=1 \
    GH_HOST=ghe.example.internal GH_TOKEN=dotcom-tok GITHUB_TOKEN=dotcom-github-tok GITHUB_ENTERPRISE_TOKEN=ghe-fallback-tok \
    sh "$stage" --fetch-prev --tag v0.5.0 --repo "$gitrepo_remote" --out "$work/tok-ghe-out"
assert_ok "enterprise fallback asks with GITHUB_ENTERPRISE_TOKEN" grep -qxF 'ASKPASS_TOK ghe-fallback-tok' "$log_tok_ghe"
assert_ok "enterprise fallback strips dotcom tokens on ls-remote" grep -qxF 'GITENV ls-remote GH_TOKEN= GITHUB_TOKEN= GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN=ghe-fallback-tok STAGE_GIT_TOKEN=ghe-fallback-tok STAGE_GIT_HOST=ghe.example.internal GIT_TERMINAL_PROMPT=0' "$log_tok_ghe"
assert_ok "enterprise fallback strips dotcom tokens on fetch" grep -qxF 'GITENV fetch GH_TOKEN= GITHUB_TOKEN= GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN=ghe-fallback-tok STAGE_GIT_TOKEN=ghe-fallback-tok STAGE_GIT_HOST=ghe.example.internal GIT_TERMINAL_PROMPT=0' "$log_tok_ghe"

log_tok_none=$work/tok-none.log
: > "$log_tok_none"
run_bad "fetch-prev enterprise without token strips dotcom and STAGE_GIT variables on ls-remote and fetch" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    PATH="$git_stub_path" STUB_GIT_LOG="$log_tok_none" STUB_GIT_LS_OK=1 \
    GH_HOST=ghe.example.internal GH_TOKEN=dotcom-tok GITHUB_TOKEN=dotcom-github-tok \
    GIT_ASKPASS="$work/tok-stale-askpass" STAGE_GIT_TOKEN=stale STAGE_GIT_HOST=stale.example \
    sh "$stage" --fetch-prev --tag v0.5.0 --repo "$gitrepo_remote" --out "$work/tok-none-out"
assert_ok "enterprise no-token lookups both use no askpass" test "$(grep -cxF 'ASKPASS_SET 0' "$log_tok_none")" = 2
assert_ok "enterprise no-token ls-remote clears dotcom and STAGE_GIT variables" grep -qxF 'GITENV ls-remote GH_TOKEN= GITHUB_TOKEN= GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN= STAGE_GIT_TOKEN= STAGE_GIT_HOST= GIT_TERMINAL_PROMPT=0' "$log_tok_none"
assert_ok "enterprise no-token fetch clears dotcom and STAGE_GIT variables" grep -qxF 'GITENV fetch GH_TOKEN= GITHUB_TOKEN= GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN= STAGE_GIT_TOKEN= STAGE_GIT_HOST= GIT_TERMINAL_PROMPT=0' "$log_tok_none"

git -C "$gitrepo_remote" remote set-url origin https://github.com/example/repo.git || exit 2
log_tok_prec_gh=$work/tok-prec-gh.log
: > "$log_tok_prec_gh"
run_bad "fetch-prev prefers GH_TOKEN over GITHUB_TOKEN on github.com" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    PATH="$git_stub_path" STUB_GIT_LOG="$log_tok_prec_gh" STUB_GIT_LS_OK=1 \
    GH_TOKEN=gh-top-tok GITHUB_TOKEN=gh-fallback-tok \
    sh "$stage" --fetch-prev --tag v0.5.0 --repo "$gitrepo_remote" --out "$work/tok-prec-gh-out"
assert_ok "github.com precedence asks with GH_TOKEN on ls-remote and fetch" test "$(grep -cxF 'ASKPASS_TOK gh-top-tok' "$log_tok_prec_gh")" = 2
assert_ok "github.com precedence carries GH_TOKEN in STAGE_GIT_TOKEN on ls-remote" grep -qxF 'GITENV ls-remote GH_TOKEN=gh-top-tok GITHUB_TOKEN=gh-fallback-tok GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN= STAGE_GIT_TOKEN=gh-top-tok STAGE_GIT_HOST=github.com GIT_TERMINAL_PROMPT=0' "$log_tok_prec_gh"
assert_ok "github.com precedence carries GH_TOKEN in STAGE_GIT_TOKEN on fetch" grep -qxF 'GITENV fetch GH_TOKEN=gh-top-tok GITHUB_TOKEN=gh-fallback-tok GH_ENTERPRISE_TOKEN= GITHUB_ENTERPRISE_TOKEN= STAGE_GIT_TOKEN=gh-top-tok STAGE_GIT_HOST=github.com GIT_TERMINAL_PROMPT=0' "$log_tok_prec_gh"

git -C "$gitrepo_remote" remote set-url origin https://ghe.example.internal/example/repo.git || exit 2
log_tok_prec_ghe=$work/tok-prec-ghe.log
: > "$log_tok_prec_ghe"
run_bad "fetch-prev prefers GH_ENTERPRISE_TOKEN over GITHUB_ENTERPRISE_TOKEN on enterprise" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    PATH="$git_stub_path" STUB_GIT_LOG="$log_tok_prec_ghe" STUB_GIT_LS_OK=1 \
    GH_HOST=ghe.example.internal GH_ENTERPRISE_TOKEN=ghe-top-tok GITHUB_ENTERPRISE_TOKEN=ghe-fallback-tok \
    sh "$stage" --fetch-prev --tag v0.5.0 --repo "$gitrepo_remote" --out "$work/tok-prec-ghe-out"
assert_ok "enterprise precedence asks with GH_ENTERPRISE_TOKEN on ls-remote and fetch" test "$(grep -cxF 'ASKPASS_TOK ghe-top-tok' "$log_tok_prec_ghe")" = 2
assert_ok "enterprise precedence carries GH_ENTERPRISE_TOKEN in STAGE_GIT_TOKEN on ls-remote" grep -qxF 'GITENV ls-remote GH_TOKEN= GITHUB_TOKEN= GH_ENTERPRISE_TOKEN=ghe-top-tok GITHUB_ENTERPRISE_TOKEN=ghe-fallback-tok STAGE_GIT_TOKEN=ghe-top-tok STAGE_GIT_HOST=ghe.example.internal GIT_TERMINAL_PROMPT=0' "$log_tok_prec_ghe"
assert_ok "enterprise precedence carries GH_ENTERPRISE_TOKEN in STAGE_GIT_TOKEN on fetch" grep -qxF 'GITENV fetch GH_TOKEN= GITHUB_TOKEN= GH_ENTERPRISE_TOKEN=ghe-top-tok GITHUB_ENTERPRISE_TOKEN=ghe-fallback-tok STAGE_GIT_TOKEN=ghe-top-tok STAGE_GIT_HOST=ghe.example.internal GIT_TERMINAL_PROMPT=0' "$log_tok_prec_ghe"

# --- 15. mixed-toolchain sigs tar ------------------------------------------------------------
mix_gnu_bin=$work/mix-gnu
mkdir -p "$mix_gnu_bin" || exit 2
cat > "$mix_gnu_bin/tar" <<'MIX_GNU_TAR_EOF'
#!/bin/sh
if [ "${1:-}" = --version ]; then
    printf 'tar (GNU tar) 1.35\n'
    exit 0
fi
if [ -n "${STUB_MIX_TAR_LOG:-}" ]; then
    {
        printf 'TAR'
        for a in "$@"; do printf ' [%s]' "$a"; done
        printf '\n'
    } >> "$STUB_MIX_TAR_LOG"
fi
case "${1:-}" in
    -tf)
        printf 'pkg.sig\nstd.sig\n'
        exit 0 ;;
    -tvf)
        printf '%s\n' '-rw-r--r-- 0 0 0 0 Jan 1 1970 pkg.sig' '-rw-r--r-- 0 0 0 0 Jan 1 1970 std.sig'
        exit 0 ;;
esac
out=
want_out=0
for a in "$@"; do
    if [ "$want_out" = 1 ]; then
        out=$a
        want_out=0
        continue
    fi
    case $a in
        -cf) want_out=1 ;;
        -f?*) out=${a#-f} ;;
    esac
done
[ -n "$out" ] || exit 1
printf 'tar-ok\n' > "$out" || exit 1
exit 0
MIX_GNU_TAR_EOF
chmod 0755 "$mix_gnu_bin/tar" || exit 2
cat > "$mix_gnu_bin/touch" <<'MIX_GNU_TOUCH_EOF'
#!/bin/sh
if [ -n "${STUB_MIX_TOUCH_LOG:-}" ]; then
    {
        printf 'TZ=%s' "${TZ:-}"
        for a in "$@"; do printf ' [%s]' "$a"; done
        printf '\n'
    } >> "$STUB_MIX_TOUCH_LOG"
fi
exit 99
MIX_GNU_TOUCH_EOF
chmod 0755 "$mix_gnu_bin/touch" || exit 2

mix_nongnu_bin=$work/mix-nongnu
mkdir -p "$mix_nongnu_bin" || exit 2
cat > "$mix_nongnu_bin/tar" <<'MIX_NONGNU_TAR_EOF'
#!/bin/sh
if [ "${1:-}" = --version ]; then
    printf 'bsdtar 3.7.4\n'
    exit 0
fi
if [ -n "${STUB_MIX_TAR_LOG:-}" ]; then
    {
        printf 'TAR'
        for a in "$@"; do printf ' [%s]' "$a"; done
        printf '\n'
    } >> "$STUB_MIX_TAR_LOG"
fi
case "${1:-}" in
    -tf)
        printf 'pkg.sig\nstd.sig\n'
        exit 0 ;;
    -tvf)
        printf '%s\n' '-rw-r--r-- 0 0 0 0 Jan 1 1970 pkg.sig' '-rw-r--r-- 0 0 0 0 Jan 1 1970 std.sig'
        exit 0 ;;
esac
out=
want_out=0
for a in "$@"; do
    if [ "$want_out" = 1 ]; then
        out=$a
        want_out=0
        continue
    fi
    case $a in
        -cf) want_out=1 ;;
        -f?*) out=${a#-f} ;;
    esac
done
[ -n "$out" ] || exit 1
printf 'tar-ok\n' > "$out" || exit 1
exit 0
MIX_NONGNU_TAR_EOF
chmod 0755 "$mix_nongnu_bin/tar" || exit 2
cat > "$mix_nongnu_bin/touch" <<'MIX_NONGNU_TOUCH_EOF'
#!/bin/sh
if [ -n "${STUB_MIX_TOUCH_LOG:-}" ]; then
    {
        printf 'TZ=%s' "${TZ:-}"
        for a in "$@"; do printf ' [%s]' "$a"; done
        printf '\n'
    } >> "$STUB_MIX_TOUCH_LOG"
fi
for a in "$@"; do
    case $a in
        -h|-d|-h*|-d*) exit 1 ;;
    esac
done
exit 0
MIX_NONGNU_TOUCH_EOF
chmod 0755 "$mix_nongnu_bin/touch" || exit 2

mix_date_gnu_bin=$work/mix-date-gnu
mkdir -p "$mix_date_gnu_bin" || exit 2
cat > "$mix_date_gnu_bin/date" <<'MIX_DATE_GNU_EOF'
#!/bin/sh
seen_u=0
seen_d=0
fmt=
epoch=
while [ $# -gt 0 ]; do
    case $1 in
        -u) seen_u=1; shift ;;
        -d)
            [ $# -ge 2 ] || exit 1
            seen_d=1; epoch=$2; shift 2 ;;
        -d=*)
            seen_d=1; epoch=${1#-d=}; shift ;;
        -r*)
            if [ -n "${STUB_MIX_DATE_ERR:-}" ]; then
                printf 'BAD_R\n' > "$STUB_MIX_DATE_ERR"
            fi
            exit 1 ;;
        +*) fmt=$1; shift ;;
        *) exit 1 ;;
    esac
done
[ "$seen_u" = 1 ] && [ "$seen_d" = 1 ] || exit 1
[ "$fmt" = '+%Y%m%d%H%M.%S' ] || exit 1
case $epoch in
    @0) printf '197001010000.00\n' ;;
    @86400) printf '197001020000.00\n' ;;
    @1700000000) printf '202311142213.20\n' ;;
    *) exit 1 ;;
esac
MIX_DATE_GNU_EOF
chmod 0755 "$mix_date_gnu_bin/date" || exit 2

mix_date_bsd_bin=$work/mix-date-bsd
mkdir -p "$mix_date_bsd_bin" || exit 2
cat > "$mix_date_bsd_bin/date" <<'MIX_DATE_BSD_EOF'
#!/bin/sh
seen_u=0
seen_r=0
fmt=
epoch=
while [ $# -gt 0 ]; do
    case $1 in
        -u) seen_u=1; shift ;;
        -d|-d=*) exit 1 ;;
        -r)
            [ $# -ge 2 ] || exit 1
            seen_r=1; epoch=$2; shift 2 ;;
        -r=*)
            seen_r=1; epoch=${1#-r=}; shift ;;
        +*) fmt=$1; shift ;;
        *) exit 1 ;;
    esac
done
[ "$seen_u" = 1 ] && [ "$seen_r" = 1 ] || exit 1
[ "$fmt" = '+%Y%m%d%H%M.%S' ] || exit 1
case $epoch in
    0) printf '197001010000.00\n' ;;
    86400) printf '197001020000.00\n' ;;
    1700000000) printf '202311142213.20\n' ;;
    *) exit 1 ;;
esac
MIX_DATE_BSD_EOF
chmod 0755 "$mix_date_bsd_bin/date" || exit 2

mix_date_none_bin=$work/mix-date-none
mkdir -p "$mix_date_none_bin" || exit 2
cat > "$mix_date_none_bin/date" <<'MIX_DATE_NONE_EOF'
#!/bin/sh
exit 1
MIX_DATE_NONE_EOF
chmod 0755 "$mix_date_none_bin/date" || exit 2

mix_date_stuck_bin=$work/mix-stuck-date
mkdir -p "$mix_date_stuck_bin" || exit 2
cat > "$mix_date_stuck_bin/date" <<'MIX_DATE_STUCK_EOF'
#!/bin/sh
seen_d=0
while [ $# -gt 0 ]; do
    case $1 in
        -u) shift ;;
        -d)
            [ $# -ge 2 ] || exit 1
            seen_d=1; shift 2 ;;
        -d=*)
            seen_d=1; shift ;;
        +*) shift ;;
        *) exit 1 ;;
    esac
done
[ "$seen_d" = 1 ] || exit 1
printf '197001010000.00\n'
MIX_DATE_STUCK_EOF
chmod 0755 "$mix_date_stuck_bin/date" || exit 2

mix_drop_bin=$work/mix-drop
mkdir -p "$mix_drop_bin" || exit 2
cat > "$mix_drop_bin/tar" <<'MIX_DROP_TAR_EOF'
#!/bin/sh
if [ "${1:-}" = --version ]; then
    printf 'tar (GNU tar) 1.35\n'
    exit 0
fi
case "${1:-}" in
    -tf)
        printf 'pkg.sig\n'
        exit 0 ;;
    -tvf)
        printf '%s\n' '-rw-r--r-- 0 0 0 0 Jan 1 1970 pkg.sig'
        exit 0 ;;
esac
out=
want_out=0
for a in "$@"; do
    if [ "$want_out" = 1 ]; then
        out=$a
        want_out=0
        continue
    fi
    case $a in
        -cf) want_out=1 ;;
        -f?*) out=${a#-f} ;;
    esac
done
[ -n "$out" ] || exit 1
printf 'tar-ok\n' > "$out" || exit 1
exit 0
MIX_DROP_TAR_EOF
chmod 0755 "$mix_drop_bin/tar" || exit 2

mix_decoy=$work/mix-decoy
mkdir -p "$mix_decoy" || exit 2
: > "$mix_decoy/1700000000" || exit 2

r_mix_gnu=$(new_root mix-gnu)
: > "$work/mix-gnu-tar.log"
: > "$work/mix-gnu-touch.log"
run_ok "GNU tar passes --mtime directly without touch" \
    env PATH="$mix_gnu_bin:$PATH" STUB_MIX_TAR_LOG="$work/mix-gnu-tar.log" STUB_MIX_TOUCH_LOG="$work/mix-gnu-touch.log" \
    sh "$stage" --stage --root "$r_mix_gnu" --version 9.8.7 --bdev "$bdev" --share-out "$work/mix-gnu-share" --readme-out "$work/mix-gnu-readme/README.md" --sigs-tar-out "$work/mix-gnu.tar.gz" --epoch 1700000000
assert_ok "GNU tar branch never invokes touch" test ! -s "$work/mix-gnu-touch.log"
assert_ok "GNU tar branch passes the epoch mtime option" grep -qF -- '[--mtime=@1700000000]' "$work/mix-gnu-tar.log"

r_mix_gnu_date=$(new_root mix-gnu-date)
: > "$work/mix-gnu-date-tar.log"
: > "$work/mix-gnu-date-touch.log"
: > "$work/mix-gnu-date-err.log"
saved_pwd=$(pwd)
CDPATH='' cd "$mix_decoy" || exit 2
run_ok "non-GNU tar with GNU date formats the epoch despite a decoy file" \
    env PATH="$mix_date_gnu_bin:$mix_nongnu_bin:$PATH" STUB_MIX_TAR_LOG="$work/mix-gnu-date-tar.log" STUB_MIX_TOUCH_LOG="$work/mix-gnu-date-touch.log" STUB_MIX_DATE_ERR="$work/mix-gnu-date-err.log" \
    sh "$stage" --stage --root "$r_mix_gnu_date" --version 9.8.7 --bdev "$bdev" --share-out "$work/mix-gnu-date-share" --readme-out "$work/mix-gnu-date-readme/README.md" --sigs-tar-out "$work/mix-gnu-date.tar.gz" --epoch 1700000000
CDPATH='' cd "$saved_pwd" || exit 2
assert_ok "GNU date branch never probes -r" test ! -s "$work/mix-gnu-date-err.log"
assert_ok "GNU date branch touch receives the UTC epoch stamp" grep -qF 'TZ=UTC [-t] [202311142213.20]' "$work/mix-gnu-date-touch.log"
assert_ok "GNU date branch writes the tar log" test -s "$work/mix-gnu-date-tar.log"

r_mix_bsd_date=$(new_root mix-bsd-date)
: > "$work/mix-bsd-date-tar.log"
: > "$work/mix-bsd-date-touch.log"
run_ok "non-GNU tar with BSD date formats the epoch" \
    env PATH="$mix_date_bsd_bin:$mix_nongnu_bin:$PATH" STUB_MIX_TAR_LOG="$work/mix-bsd-date-tar.log" STUB_MIX_TOUCH_LOG="$work/mix-bsd-date-touch.log" \
    sh "$stage" --stage --root "$r_mix_bsd_date" --version 9.8.7 --bdev "$bdev" --share-out "$work/mix-bsd-date-share" --readme-out "$work/mix-bsd-date-readme/README.md" --sigs-tar-out "$work/mix-bsd-date.tar.gz" --epoch 1700000000
assert_ok "BSD date branch touch receives the UTC epoch stamp" grep -qF 'TZ=UTC [-t] [202311142213.20]' "$work/mix-bsd-date-touch.log"
assert_ok "BSD date branch writes the tar log" test -s "$work/mix-bsd-date-tar.log"

r_mix_no_date=$(new_root mix-no-date)
: > "$work/mix-no-date-tar.log"
: > "$work/mix-no-date-touch.log"
run_bad "non-GNU tar fails closed when date supports neither form" \
    env PATH="$mix_date_none_bin:$mix_nongnu_bin:$PATH" STUB_MIX_TAR_LOG="$work/mix-no-date-tar.log" STUB_MIX_TOUCH_LOG="$work/mix-no-date-touch.log" \
    sh "$stage" --stage --root "$r_mix_no_date" --version 9.8.7 --bdev "$bdev" --share-out "$work/mix-no-date-share" --readme-out "$work/mix-no-date-readme/README.md" --sigs-tar-out "$work/mix-no-date.tar.gz" --epoch 1700000000
assert_ok "unsupported date error names date failed" grep -q 'date failed' "$last_err"
assert_ok "unsupported date never writes a tar" test ! -s "$work/mix-no-date-tar.log"
assert_ok "unsupported date never touches files" test ! -s "$work/mix-no-date-touch.log"

r_mix_stuck_date=$(new_root mix-stuck-date)
: > "$work/mix-stuck-date-tar.log"
: > "$work/mix-stuck-date-touch.log"
run_bad "non-GNU tar fails closed when date sticks at epoch zero" \
    env PATH="$mix_date_stuck_bin:$mix_nongnu_bin:$PATH" STUB_MIX_TAR_LOG="$work/mix-stuck-date-tar.log" STUB_MIX_TOUCH_LOG="$work/mix-stuck-date-touch.log" \
    sh "$stage" --stage --root "$r_mix_stuck_date" --version 9.8.7 --bdev "$bdev" --share-out "$work/mix-stuck-date-share" --readme-out "$work/mix-stuck-date-readme/README.md" --sigs-tar-out "$work/mix-stuck-date.tar.gz" --epoch 1700000000
assert_ok "stuck date error names date failed" grep -q 'date failed' "$last_err"
assert_ok "stuck date never touches files" test ! -s "$work/mix-stuck-date-touch.log"
assert_ok "stuck date never writes a tar" test ! -s "$work/mix-stuck-date-tar.log"

r_mix_drop=$(new_root mix-drop)
drop_out=$work/mix-drop.tar.gz
run_bad "sigs tar verification fails closed when tar drops std.sig" \
    env PATH="$mix_drop_bin:$PATH" sh "$stage" --stage --root "$r_mix_drop" --version 9.8.7 --bdev "$bdev" --share-out "$work/mix-drop-share" --readme-out "$work/mix-drop-readme/README.md" --sigs-tar-out "$drop_out" --epoch 1700000000
assert_ok "dropped member error names the exact expected members" grep -q 'must contain exactly std.sig and pkg.sig' "$last_err"
assert_ok "dropped member never installs the sigs tar" test ! -e "$drop_out"

for _bad_gh in '../..' 'owner/..' 'owner/.' '../repo' '-owner/repo' 'owner/-repo'; do
    run_bad "--fetch-prev rejects --gh-repo $_bad_gh" sh "$stage" --fetch-prev --tag v0.1.0 --repo "$gitrepo" --out "$work/gh-invalid-out" --gh-repo "$_bad_gh"
    assert_ok "--fetch-prev invalid --gh-repo $_bad_gh names invalid --gh-repo" grep -q 'invalid --gh-repo' "$last_err"
done

dash_origin_repo=$work/dash-origin-repo
mkdir -p "$dash_origin_repo/std" "$dash_origin_repo/pkg" || exit 2
printf 'pub fn std_dash() -> u8 { 1 }\n' > "$dash_origin_repo/std/one.blood" || exit 2
printf 'pub fn pkg_dash() -> u8 { 2 }\n' > "$dash_origin_repo/pkg/one.blood" || exit 2
git init -q "$dash_origin_repo" || exit 2
git -C "$dash_origin_repo" config remote.origin.url '--upload-pack=touch://evil' || exit 2
log_dash_origin=$work/dash-origin.log
: > "$log_dash_origin"
run_bad "--fetch-prev rejects an origin url starting with a dash" \
    env -u GH_HOST -u GH_TOKEN -u GITHUB_TOKEN -u GH_ENTERPRISE_TOKEN -u GITHUB_ENTERPRISE_TOKEN -u GIT_ASKPASS \
    GIT_CONFIG_NOSYSTEM=1 GIT_CONFIG_GLOBAL=/dev/null \
    PATH="$git_stub_path" STUB_GIT_LOG="$log_dash_origin" \
    sh "$stage" --fetch-prev --tag v0.5.0 --repo "$dash_origin_repo" --out "$work/dash-origin-out"
assert_ok "dash origin url error names refusing origin url" grep -q "refusing origin url starting with '-'" "$last_err"
assert_ok "dash origin url never invokes ls-remote or fetch" test ! -s "$log_dash_origin"

for _win_drive in 'C:share/out' 'C:/share/out'; do
    run_bad "--stage rejects MSYS drive path $_win_drive without cygpath" win_stage_in_work "$fake_win_bin" --share-out "$sens_share" --readme-out "$work/sentinel-readme.md" --diff-out "$_win_drive"
    assert_ok "MSYS drive path $_win_drive error names directory target" grep -q 'refusing directory target' "$last_err"
    assert_ok "MSYS drive path $_win_drive preserves existing share file" test -f "$sens_share/skill/keep.txt"
done

abs_ancestor=$work/abs-anc
run_bad "--stage rejects --readme-out containing absent share-out ancestor" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$abs_ancestor/share" --readme-out "$abs_ancestor"
assert_ok "absent ancestor readme-out error names directory target" grep -q 'refusing directory target' "$last_err"
assert_false "absent ancestor readme-out creates no ancestor" test -e "$abs_ancestor"

run_bad "--stage rejects --readme-out colliding with managed skill directory" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$sens_share" --readme-out "$sens_share/skill/SKILL.md"
assert_ok "skill readme-out error names directory target" grep -q 'refusing directory target' "$last_err"
assert_ok "skill readme-out preserves existing share sentinel" test -f "$sens_share/skill/old-dir/sentinel"
assert_ok "skill readme-out preserves existing share file" test -f "$sens_share/skill/keep.txt"

run_bad "--stage rejects --diff-out colliding with managed migrations directory" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$sens_share" --readme-out "$work/sentinel-readme.md" --diff-out "$sens_share/migrations/UPGRADE.md"
assert_ok "migrations diff-out error names directory target" grep -q 'refusing directory target' "$last_err"
assert_ok "migrations diff-out preserves existing share sentinel" test -f "$sens_share/skill/old-dir/sentinel"

run_bad "--stage rejects duplicate output targets" sh "$stage" --stage --root "$r_focus" --version 9.8.7 --bdev "$bdev" --share-out "$sens_share" --readme-out "$work/dup-out" --diff-out "$work/dup-out"
assert_ok "duplicate output error names duplicate output target" grep -q 'refusing duplicate output target' "$last_err"
assert_ok "duplicate output preserves existing share sentinel" test -f "$sens_share/skill/old-dir/sentinel"
assert_ok "duplicate output preserves existing share file" test -f "$sens_share/skill/keep.txt"


# --- 16. release metadata parity (.github/release/lib.sh) ------------------------------------
if command -v jq >/dev/null 2>&1; then
    run_ok "release metadata parity passes on live repo (--allow-older-seed)" \
        bash -c '. "$1" && check_release_metadata_parity --allow-older-seed --root "$2" --skill "$2/skills/blood/SKILL.md"' \
        _ "$rel_lib" "$root"

    p_root=$work/parity-root
    mkdir -p "$p_root/compiler/ir" "$p_root/.github/release" "$p_root/skills/blood" "$p_root/releases" "$p_root/staged" || exit 2
    cp "$rel_lib" "$rel_plan" "$p_root/.github/release/" || exit 2
    p_sha=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
    write_p_ver() {
        printf 'pub const BLOOD_VERSION_MAJOR: u16 = %su16\npub const BLOOD_VERSION_MINOR: u16 = %su16\npub const BLOOD_VERSION_PATCH: u16 = %su16\n' \
            "$1" "$2" "$3" > "$p_root/compiler/ir/version.blood" || exit 2
    }
    write_p_seed() {
        printf '{"tag":"v%s","sha256":{"linux-x86_64":"%s","macos-arm64":"%s"}}\n' \
            "$1" "$p_sha" "$p_sha" > "$p_root/.github/release/seed.json" || exit 2
    }
    write_p_skill() {
        printf 'The `v%s` snapshot matches the syntax below.\n  ver=%s\n' "$2" "$2" > "$1" || exit 2
    }
    write_p_ver 0 0 20
    write_p_seed 0.0.20
    write_p_skill "$p_root/skills/blood/SKILL.md" 0.0.20
    write_p_skill "$p_root/staged/SKILL.md" 0.0.20
    printf '# Release v0.0.20\n\nNotes.\n' > "$p_root/releases/v0.0.20.md" || exit 2
    printf '# Release v0.0.19\n\nNotes.\n' > "$p_root/releases/v0.0.19.md" || exit 2
    git init -q "$p_root" || exit 2
    git -C "$p_root" add .github compiler skills releases || exit 2
    git -C "$p_root" -c user.name=Test -c user.email=test@example.invalid -c commit.gpgsign=false commit -q -m 'parity fixture' || exit 2

    run_ok "semver_cmp orders equal, multi-digit, and >64-bit versions without overflow" \
        bash -c '. "$1" && [ "$(semver_cmp 0.0.9 0.0.10)" = -1 ] && [ "$(semver_cmp 0.10.0 0.2.0)" = 1 ] && [ "$(semver_cmp 1.2.3 1.2.3)" = 0 ] && [ "$(semver_cmp 18446744073709551616.0.0 0.0.0)" = 1 ] && [ "$(semver_cmp 0.0.0 18446744073709551616.0.0)" = -1 ] && [ "$(semver_cmp 99999999999999999999.0.1 99999999999999999999.0.2)" = -1 ]' \
        _ "$rel_lib"

    p_crlf=$work/parity-crlf
    mkdir -p "$p_crlf/compiler/ir" || exit 2
    printf 'pub const BLOOD_VERSION_MAJOR: u16 = 0u16\r\npub const BLOOD_VERSION_MINOR: u16 = 0u16\r\npub const BLOOD_VERSION_PATCH: u16 = 20u16\r\n' \
        > "$p_crlf/compiler/ir/version.blood" || exit 2
    run_ok "compiler_version reads CRLF version.blood" \
        bash -c '. "$1" && [ "$(compiler_version "$2")" = "0.0.20" ]' _ "$rel_lib" "$p_crlf"

    run_ok "strict parity passes when version, seed, skill, staged skill, and notes agree" \
        bash -c '. "$1" && check_release_metadata_parity --root "$2" --skill "$2/skills/blood/SKILL.md" --staged-skill "$2/staged/SKILL.md" --notes "$2/releases/v0.0.20.md"' \
        _ "$rel_lib" "$p_root"

    write_p_seed 0.0.19
    write_p_skill "$p_root/skills/blood/SKILL.md" 0.0.19
    run_bad "strict parity rejects older seed (0.0.19 < 0.0.20)" \
        bash -c '. "$1" && check_release_metadata_parity --root "$2" --skill "$2/skills/blood/SKILL.md"' \
        _ "$rel_lib" "$p_root"
    assert_ok "strict older-seed error names seed tag" grep -q 'v0.0.19' "$last_err"

    run_ok "allow-older-seed passes pre-release bump when repo skill=seed and staged skill=compiler" \
        bash -c '. "$1" && check_release_metadata_parity --allow-older-seed --root "$2" --skill "$2/skills/blood/SKILL.md" --staged-skill "$2/staged/SKILL.md" --notes "$2/releases/v0.0.19.md"' \
        _ "$rel_lib" "$p_root"

    write_p_skill "$p_root/staged/SKILL.md" 0.0.19
    run_bad "allow-older-seed rejects stale staged SKILL.md (0.0.19 != 0.0.20)" \
        bash -c '. "$1" && check_release_metadata_parity --allow-older-seed --root "$2" --staged-skill "$2/staged/SKILL.md"' \
        _ "$rel_lib" "$p_root"
    assert_ok "stale staged skill error names ver=0.0.20" grep -q 'ver=0.0.20' "$last_err"
    write_p_skill "$p_root/staged/SKILL.md" 0.0.20

    write_p_seed 0.0.21
    run_bad "allow-older-seed rejects seed newer than compiler (0.0.21 > 0.0.20)" \
        bash -c '. "$1" && check_release_metadata_parity --allow-older-seed --root "$2"' \
        _ "$rel_lib" "$p_root"
    assert_ok "newer-seed error names newer than compiler" grep -q 'newer than compiler' "$last_err"

    write_p_seed 0.0.20
    run_bad "parity rejects stale repo SKILL.md ver=0.0.19 against seed v0.0.20" \
        bash -c '. "$1" && check_release_metadata_parity --root "$2" --skill "$2/skills/blood/SKILL.md"' \
        _ "$rel_lib" "$p_root"

    printf 'The `v0.0.20` snapshot matches.\n  ver=0.0.20\n  ver=0.0.19\n' > "$p_root/skills/blood/SKILL.md" || exit 2
    run_bad "parity rejects mixed ver= lines in SKILL.md" \
        bash -c '. "$1" && check_release_metadata_parity --root "$2" --skill "$2/skills/blood/SKILL.md"' \
        _ "$rel_lib" "$p_root"

    printf 'The `v0.0.19` snapshot matches.\n  ver=0.0.20\n' > "$p_root/skills/blood/SKILL.md" || exit 2
    run_bad "parity rejects SKILL.md missing backticked vX.Y.Z reference" \
        bash -c '. "$1" && check_release_metadata_parity --root "$2" --skill "$2/skills/blood/SKILL.md"' \
        _ "$rel_lib" "$p_root"

    printf 'The `v0.0.20` snapshot matches.\n  ver=0.0.20' > "$p_root/skills/blood/SKILL.md" || exit 2
    run_ok "parity accepts SKILL.md with ver= on final line without trailing newline" \
        bash -c '. "$1" && check_release_metadata_parity --root "$2" --skill "$2/skills/blood/SKILL.md"' \
        _ "$rel_lib" "$p_root"

    write_p_skill "$p_root/skills/blood/SKILL.md" 0.0.20
    ln -s "$p_root/.github/release/seed.json" "$work/seed-link.json" || exit 2
    run_bad "parity rejects symlinked seed.json" \
        bash -c '. "$1" && check_release_metadata_parity --root "$2" --seed "$3"' \
        _ "$rel_lib" "$p_root" "$work/seed-link.json"

    run_bad "parity rejects missing archived release notes" \
        bash -c '. "$1" && check_release_metadata_parity --root "$2" --notes "$2/releases/v9.9.9.md"' \
        _ "$rel_lib" "$p_root"
    printf '   \n\t\n' > "$work/empty-notes.md" || exit 2
    run_bad "parity rejects whitespace-only archived release notes" \
        bash -c '. "$1" && check_release_metadata_parity --root "$2" --notes "$3"' \
        _ "$rel_lib" "$p_root" "$work/empty-notes.md"
    printf 'notes\000here\n' > "$work/nul-notes.md" || exit 2
    run_bad "parity rejects NUL bytes in archived release notes" \
        bash -c '. "$1" && check_release_metadata_parity --root "$2" --notes "$3"' \
        _ "$rel_lib" "$p_root" "$work/nul-notes.md"
    ln -s "$p_root/releases/v0.0.20.md" "$work/notes-link.md" || exit 2
    run_bad "parity rejects symlinked archived release notes" \
        bash -c '. "$1" && check_release_metadata_parity --root "$2" --notes "$3"' \
        _ "$rel_lib" "$p_root" "$work/notes-link.md"

    run_bad "parity fails closed inside if-condition when compiler_version fails" \
        bash -c '. "$1"; if check_release_metadata_parity --root "$2" --seed "$3"; then exit 0; else exit 1; fi' \
        _ "$rel_lib" "$work/no-such-parity-root" "$p_root/.github/release/seed.json"
    assert_ok "if-condition compiler_version error names missing version.blood" grep -q 'compiler/ir/version.blood' "$last_err"
    run_bad "parity fails closed inside if-condition when semver_cmp fails" \
        bash -c '. "$1"; semver_cmp() { echo "::error::forced semver_cmp failure" >&2; return 1; }; if check_release_metadata_parity --root "$2"; then exit 0; else exit 1; fi' \
        _ "$rel_lib" "$p_root"
    assert_ok "if-condition semver_cmp error names forced failure" grep -q 'forced semver_cmp failure' "$last_err"

    p_dash_dir=$work/parity-dash
    mkdir -p "$p_dash_dir" || exit 2
    write_p_skill "$p_dash_dir/-skill.md" 0.0.20
    printf '# Release v0.0.20\n\nNotes.\n' > "$p_dash_dir/-notes.md" || exit 2
    run_ok "parity handles dash-prefixed skill and notes filenames" \
        bash -c 'cd "$1" && . "$2" && check_release_metadata_parity --root "$3" --skill "-skill.md" --notes "-notes.md"' \
        _ "$p_dash_dir" "$rel_lib" "$p_root"
    printf 'bad\000notes\n' > "$p_dash_dir/-nul-notes.md" || exit 2
    run_bad "parity rejects NUL bytes in dash-prefixed notes filename" \
        bash -c 'cd "$1" && . "$2" && check_release_metadata_parity --root "$3" --notes "-nul-notes.md"' \
        _ "$p_dash_dir" "$rel_lib" "$p_root"

    run_plan_env() {
        env -u GITHUB_SHA -u GH_TOKEN -u GITHUB_OUTPUT -u GITHUB_STEP_SUMMARY \
            -u INITIAL_RELEASE -u EVENT_REPO_PRIVATE -u INPUT_PUBLISH -u INPUT_TAG \
            -u INPUT_RELEASE_SHA -u GITHUB_REF -u INPUT_OPEN_SEED_PR \
            -u INPUT_INCLUDE_LINUX_ARM64 -u INPUT_INCLUDE_WINDOWS \
            "$@" bash "$p_root/.github/release/compiler-plan.sh"
    }

    run_ok "compiler-plan.sh passes offline on matching public anomalyco/blood fixture" \
        run_plan_env GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=anomalyco/blood EVENT_REPO_PRIVATE=false
    rm -f "$p_root/releases/v0.0.20.md"
    run_bad "compiler-plan.sh rejects missing archived release notes on anomalyco/blood" \
        run_plan_env GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=anomalyco/blood EVENT_REPO_PRIVATE=false
    run_ok "compiler-plan.sh skips public archived-notes check when INITIAL_RELEASE=true" \
        run_plan_env GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=anomalyco/blood EVENT_REPO_PRIVATE=false INITIAL_RELEASE=true
    run_bad "compiler-plan.sh rejects invalid EVENT_REPO_PRIVATE" \
        run_plan_env GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=example/blood EVENT_REPO_PRIVATE=maybe
    assert_ok "invalid EVENT_REPO_PRIVATE error names EVENT_REPO_PRIVATE" grep -q 'Invalid EVENT_REPO_PRIVATE' "$last_err"
    run_bad "compiler-plan.sh rejects invalid INITIAL_RELEASE" \
        run_plan_env GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=example/blood INITIAL_RELEASE=1
    assert_ok "invalid INITIAL_RELEASE error names INITIAL_RELEASE" grep -q 'Invalid INITIAL_RELEASE' "$last_err"
    run_bad "compiler-plan.sh rejects INITIAL_RELEASE=true with publish=true" \
        run_plan_env GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=example/blood INITIAL_RELEASE=true INPUT_PUBLISH=true
    assert_ok "INITIAL_RELEASE+publish error names INITIAL_RELEASE=true" grep -q 'INITIAL_RELEASE=true is only valid when publish=false' "$last_err"
    run_bad "compiler-plan.sh rejects publish=true open_seed_pr=true include_windows=false" \
        run_plan_env GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=example/blood INPUT_PUBLISH=true INPUT_OPEN_SEED_PR=true INPUT_INCLUDE_WINDOWS=false
    assert_ok "include_windows=false error names open_seed_pr=true" grep -q 'open_seed_pr=true requires include_windows=true' "$last_err"
    run_ok "compiler-plan.sh passes offline when publish=false and include_windows=false" \
        run_plan_env GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=example/blood INPUT_PUBLISH=false INPUT_INCLUDE_WINDOWS=false
    run_bad "compiler-plan.sh allows publish=true open_seed_pr=false include_windows=false past guard" \
        run_plan_env GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=example/blood INPUT_PUBLISH=true INPUT_OPEN_SEED_PR=false INPUT_INCLUDE_WINDOWS=false
    assert_ok "open_seed_pr=false+include_windows=false reaches GH_TOKEN check" grep -q 'GH_TOKEN is required when publish=true' "$last_err"

    seed_z64=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
    run_seed_pr_env() {
        env -u WINDOWS_SHA256 -u LINUX_ARM64_SHA256 -u RUN_URL \
            GH_REPO=example/blood GITHUB_REF=refs/heads/dev VERSION=0.0.20 TAG=v0.0.20 \
            LINUX_SHA256="$seed_z64" INCLUDE_LINUX_ARM64=false MACOS_SHA256="$seed_z64" \
            RELEASE_BODY_SHA256="$seed_z64" GH_TOKEN=offline-test-token \
            "$@" bash "$seed_pr"
    }
    run_bad "compiler-seed-pr.sh rejects missing WINDOWS_SHA256" run_seed_pr_env
    assert_ok "missing WINDOWS_SHA256 error names WINDOWS_SHA256" grep -q 'WINDOWS_SHA256 is required' "$last_err"
    run_bad "compiler-seed-pr.sh rejects invalid WINDOWS_SHA256" run_seed_pr_env WINDOWS_SHA256=not-a-sha256
    assert_ok "invalid WINDOWS_SHA256 error names WINDOWS_SHA256" grep -q 'Invalid WINDOWS_SHA256' "$last_err"

    for opt in --root --version --seed --skill --staged-skill --notes; do
        run_bad "parity rejects explicit empty value for $opt" \
            bash -c '. "$1" && check_release_metadata_parity --root "$2" "$3" ""' \
            _ "$rel_lib" "$p_root" "$opt"
    done

    write_p_skill "$p_root/skills/blood/SKILL.md" 0.0.19
    run_bad "compiler-plan.sh rejects stale SKILL.md offline" \
        run_plan_env GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=example/blood

    write_p_skill "$p_root/skills/blood/SKILL.md" 0.0.20
    printf '# Release v0.0.20\n\nNotes.\n' > "$work/archived-v0.0.20.md" || exit 2
    p_head_sha=$(git -C "$p_root" rev-parse HEAD) || exit 2
    p_anc_sha=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
    p_gh_bin=$work/parity-gh-bin
    mkdir -p "$p_gh_bin" || exit 2
    cat <<'EOF_GH' > "$p_gh_bin/gh"
#!/bin/sh
set -eu
endpoint=""
for a in "$@"; do
    case "$a" in
        repos/*) endpoint=$a ;;
    esac
done
emit_blob() {
    sha=$1
    file=$2
    b64=$(base64 < "$file" | tr -d '\n')
    sz=$(wc -c < "$file" | tr -d '[:space:]')
    printf '{"sha":"%s","encoding":"base64","size":%s,"content":"%s"}\n' "$sha" "$sz" "$b64"
}
case "$endpoint" in
    */compare/*)
        printf '{"status":"ahead","behind_by":0,"merge_base_commit":{"sha":"%s"}}\n' "$STUB_ANC_SHA"
        ;;
    */git/trees/*)
        tsha=${endpoint##*/git/trees/}
        if [ -n "${STUB_TREE_FAIL_SHA:-}" ] && [ "$tsha" = "$STUB_TREE_FAIL_SHA" ]; then
            printf '%s\n' "${STUB_TREE_FAIL_MSG:-gh: HTTP 500 Internal Server Error}" >&2
            exit 1
        fi
        case "$tsha" in
            "$STUB_ANC_SHA")
                printf '{"sha":"%s","truncated":false,"tree":[' "$tsha"
                printf '{"path":"compiler","mode":"040000","type":"tree","sha":"1111111111111111111111111111111111111111"},'
                printf '{"path":".github","mode":"040000","type":"tree","sha":"2222222222222222222222222222222222222222"},'
                printf '{"path":"skills","mode":"%s","type":"%s","sha":"3333333333333333333333333333333333333333"},' \
                    "${STUB_SKILLS_MODE:-040000}" "${STUB_SKILLS_TYPE:-tree}"
                printf '{"path":"releases","mode":"%s","type":"%s","sha":"4444444444444444444444444444444444444444"}' \
                    "${STUB_RELEASES_MODE:-040000}" "${STUB_RELEASES_TYPE:-tree}"
                printf ']}\n'
                ;;
            1111111111111111111111111111111111111111)
                printf '{"sha":"%s","truncated":false,"tree":[{"path":"ir","mode":"040000","type":"tree","sha":"1111111111111111111111111111111111111112"}]}\n' "$tsha"
                ;;
            1111111111111111111111111111111111111112)
                printf '{"sha":"%s","truncated":false,"tree":[{"path":"version.blood","mode":"100644","type":"blob","sha":"b111111111111111111111111111111111111111"}]}\n' "$tsha"
                ;;
            2222222222222222222222222222222222222222)
                printf '{"sha":"%s","truncated":false,"tree":[{"path":"release","mode":"040000","type":"tree","sha":"2222222222222222222222222222222222222223"}]}\n' "$tsha"
                ;;
            2222222222222222222222222222222222222223)
                printf '{"sha":"%s","truncated":false,"tree":[{"path":"seed.json","mode":"100644","type":"blob","sha":"b222222222222222222222222222222222222221"},{"path":"lib.sh","mode":"100644","type":"blob","sha":"b222222222222222222222222222222222222222"}]}\n' "$tsha"
                ;;
            3333333333333333333333333333333333333333)
                printf '{"sha":"%s","truncated":false,"tree":[{"path":"blood","mode":"%s","type":"%s","sha":"3333333333333333333333333333333333333334"}]}\n' \
                    "$tsha" "${STUB_BLOOD_DIR_MODE:-040000}" "${STUB_BLOOD_DIR_TYPE:-tree}"
                ;;
            3333333333333333333333333333333333333334)
                printf '{"sha":"%s","truncated":false,"tree":[{"path":"SKILL.md","mode":"%s","type":"%s","sha":"b333333333333333333333333333333333333331"}]}\n' \
                    "$tsha" "${STUB_SKILL_MODE:-100644}" "${STUB_SKILL_TYPE:-blob}"
                ;;
            4444444444444444444444444444444444444444)
                if [ "${STUB_HAS_ARCHIVED:-true}" = true ]; then
                    printf '{"sha":"%s","truncated":false,"tree":[{"path":"v0.0.20.md","mode":"%s","type":"%s","sha":"b444444444444444444444444444444444444441"}]}\n' \
                        "$tsha" "${STUB_ARCHIVED_MODE:-100644}" "${STUB_ARCHIVED_TYPE:-blob}"
                else
                    printf '{"sha":"%s","truncated":false,"tree":[]}\n' "$tsha"
                fi
                ;;
            *)
                printf 'unexpected tree sha: %s\n' "$tsha" >&2
                exit 1
                ;;
        esac
        ;;
    */git/blobs/*)
        bsha=${endpoint##*/git/blobs/}
        case "$bsha" in
            b111111111111111111111111111111111111111) emit_blob "$bsha" "$STUB_ROOT/compiler/ir/version.blood" ;;
            b222222222222222222222222222222222222221) emit_blob "$bsha" "$STUB_ROOT/.github/release/seed.json" ;;
            b222222222222222222222222222222222222222) emit_blob "$bsha" "$STUB_LIB_FILE" ;;
            b333333333333333333333333333333333333331) emit_blob "$bsha" "$STUB_ROOT/skills/blood/SKILL.md" ;;
            b444444444444444444444444444444444444441) emit_blob "$bsha" "$STUB_ARCHIVED_FILE" ;;
            *)
                printf 'unexpected blob sha: %s\n' "$bsha" >&2
                exit 1
                ;;
        esac
        ;;
    */releases*)
        if [ -n "${STUB_RELEASES_FAIL:-}" ]; then
            printf '%s\n' "$STUB_RELEASES_FAIL" >&2
            exit 1
        fi
        printf '%s\n' "${STUB_RELEASES_JSON:-[]}"
        ;;
    *)
        printf 'unexpected gh api endpoint: %s\n' "$endpoint" >&2
        exit 1
        ;;
esac
EOF_GH
    chmod +x "$p_gh_bin/gh" || exit 2
    printf '# old lib without parity helper\ncompiler_version() { echo 0.0.20; }\n' > "$work/old-lib.sh" || exit 2
    run_bad "compiler-plan.sh rejects ancestor release_sha lacking check_release_metadata_parity" \
        run_plan_env \
        PATH="$p_gh_bin:$PATH" GH_TOKEN=stub-token \
        GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=example/blood \
        GITHUB_SHA="$p_head_sha" INPUT_RELEASE_SHA="$p_anc_sha" \
        STUB_ANC_SHA="$p_anc_sha" STUB_ROOT="$p_root" STUB_LIB_FILE="$work/old-lib.sh" \
        STUB_ARCHIVED_FILE="$work/archived-v0.0.20.md"
    assert_ok "incompatible ancestor error names check_release_metadata_parity" grep -q 'check_release_metadata_parity' "$last_err"
    run_ok "compiler-plan.sh accepts compatible ancestor release_sha" \
        run_plan_env \
        PATH="$p_gh_bin:$PATH" GH_TOKEN=stub-token \
        GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=example/blood \
        GITHUB_SHA="$p_head_sha" INPUT_RELEASE_SHA="$p_anc_sha" \
        STUB_ANC_SHA="$p_anc_sha" STUB_ROOT="$p_root" STUB_LIB_FILE="$rel_lib" \
        STUB_ARCHIVED_FILE="$work/archived-v0.0.20.md"

    run_bad "compiler-plan.sh rejects ancestor-symlink (mode 120000) in remote release_sha" \
        run_plan_env \
        PATH="$p_gh_bin:$PATH" GH_TOKEN=stub-token \
        GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=example/blood \
        GITHUB_SHA="$p_head_sha" INPUT_RELEASE_SHA="$p_anc_sha" \
        STUB_ANC_SHA="$p_anc_sha" STUB_ROOT="$p_root" STUB_LIB_FILE="$rel_lib" \
        STUB_ARCHIVED_FILE="$work/archived-v0.0.20.md" \
        STUB_BLOOD_DIR_MODE=120000 STUB_BLOOD_DIR_TYPE=blob
    assert_ok "ancestor-symlink error reports non-directory mode 120000" grep -q 'not a directory (mode=120000' "$last_err"

    run_bad "compiler-plan.sh rejects leaf-symlink (mode 120000) in remote release_sha" \
        run_plan_env \
        PATH="$p_gh_bin:$PATH" GH_TOKEN=stub-token \
        GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=example/blood \
        GITHUB_SHA="$p_head_sha" INPUT_RELEASE_SHA="$p_anc_sha" \
        STUB_ANC_SHA="$p_anc_sha" STUB_ROOT="$p_root" STUB_LIB_FILE="$rel_lib" \
        STUB_ARCHIVED_FILE="$work/archived-v0.0.20.md" \
        STUB_SKILL_MODE=120000 STUB_SKILL_TYPE=blob
    assert_ok "leaf-symlink error reports non-regular mode 120000" grep -q 'not a regular file (mode=120000' "$last_err"

    run_bad "compiler-plan.sh rejects gitlink/submodule leaf (mode 160000) in remote release_sha" \
        run_plan_env \
        PATH="$p_gh_bin:$PATH" GH_TOKEN=stub-token \
        GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=example/blood \
        GITHUB_SHA="$p_head_sha" INPUT_RELEASE_SHA="$p_anc_sha" \
        STUB_ANC_SHA="$p_anc_sha" STUB_ROOT="$p_root" STUB_LIB_FILE="$rel_lib" \
        STUB_ARCHIVED_FILE="$work/archived-v0.0.20.md" \
        STUB_SKILL_MODE=160000 STUB_SKILL_TYPE=commit
    assert_ok "gitlink leaf error reports non-regular mode 160000" grep -q 'not a regular file (mode=160000' "$last_err"

    run_bad "compiler-plan.sh reports missing archived notes when entry absent in remote tree" \
        run_plan_env \
        PATH="$p_gh_bin:$PATH" GH_TOKEN=stub-token \
        GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=anomalyco/blood EVENT_REPO_PRIVATE=false \
        GITHUB_SHA="$p_head_sha" INPUT_RELEASE_SHA="$p_anc_sha" \
        STUB_ANC_SHA="$p_anc_sha" STUB_ROOT="$p_root" STUB_LIB_FILE="$rel_lib" \
        STUB_ARCHIVED_FILE="$work/archived-v0.0.20.md" \
        STUB_HAS_ARCHIVED=false
    assert_ok "absent archived notes error reports Missing archived release notes" grep -q 'Missing archived release notes releases/v0.0.20.md' "$last_err"

    run_bad "compiler-plan.sh distinguishes HTTP 500 API failure from missing archived notes" \
        run_plan_env \
        PATH="$p_gh_bin:$PATH" GH_TOKEN=stub-token \
        GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=anomalyco/blood EVENT_REPO_PRIVATE=false \
        GITHUB_SHA="$p_head_sha" INPUT_RELEASE_SHA="$p_anc_sha" \
        STUB_ANC_SHA="$p_anc_sha" STUB_ROOT="$p_root" STUB_LIB_FILE="$rel_lib" \
        STUB_ARCHIVED_FILE="$work/archived-v0.0.20.md" \
        STUB_TREE_FAIL_SHA=4444444444444444444444444444444444444444
    assert_ok "HTTP 500 error reports Could not read archived notes with HTTP 500 stderr" grep -q 'Could not read releases/v0.0.20.md.*HTTP 500' "$last_err"

    run_bad "compiler-plan.sh distinguishes HTTP 404 tree error from missing archived notes" \
        run_plan_env \
        PATH="$p_gh_bin:$PATH" GH_TOKEN=stub-token \
        GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=anomalyco/blood EVENT_REPO_PRIVATE=false \
        GITHUB_SHA="$p_head_sha" INPUT_RELEASE_SHA="$p_anc_sha" \
        STUB_ANC_SHA="$p_anc_sha" STUB_ROOT="$p_root" STUB_LIB_FILE="$rel_lib" \
        STUB_ARCHIVED_FILE="$work/archived-v0.0.20.md" \
        STUB_TREE_FAIL_SHA=4444444444444444444444444444444444444444 \
        STUB_TREE_FAIL_MSG='gh: Not Found (HTTP 404)'
    assert_ok "HTTP 404 tree error reports Could not read archived notes with HTTP 404 stderr" grep -q 'Could not read releases/v0.0.20.md.*HTTP 404' "$last_err"

    # prev_tag resolution: picks highest published non-draft, non-prerelease stable vX.Y.Z < version
    # independently from seed_tag (keeping releases/$seed_tag.md parity), falls back to seed_tag when
    # offline / initial_release / no older stable release exists, and fails closed on API/JSON error.
    printf '# Release v0.0.20\n\nNotes.\n' > "$p_root/releases/v0.0.20.md" || exit 2
    printf 'pub const BLOOD_VERSION_MAJOR: u16 = 0u16\npub const BLOOD_VERSION_MINOR: u16 = 0u16\npub const BLOOD_VERSION_PATCH: u16 = 25u16\n' > "$p_root/compiler/ir/version.blood" || exit 2
    p_out_file=$work/plan-prev-tag.out
    : > "$p_out_file"
    p_rel_pages='[{"tag_name":"v0.0.26","draft":false,"prerelease":false},{"tag_name":"v0.0.25","draft":false,"prerelease":false},{"tag_name":"v0.0.25-dev.20261226.1","draft":false,"prerelease":true},{"tag_name":"v0.0.24","draft":true,"prerelease":false},{"tag_name":"v0.0.23","draft":false,"prerelease":true},{"tag_name":"v0.0.22","draft":false,"prerelease":false}]
[{"tag_name":"v0.0.24","draft":false,"prerelease":false},{"tag_name":"v0.0.9","draft":false,"prerelease":false},{"tag_name":"not-a-tag","draft":false,"prerelease":false}]'
    run_ok "compiler-plan.sh resolves prev_tag to highest published stable release < version across pages" \
        run_plan_env \
        PATH="$p_gh_bin:$PATH" GH_TOKEN=stub-token \
        GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=anomalyco/blood EVENT_REPO_PRIVATE=false \
        GITHUB_OUTPUT="$p_out_file" STUB_RELEASES_JSON="$p_rel_pages"
    assert_ok "prev_tag output is v0.0.24 (not seed v0.0.20)" grep -qx 'prev_tag=v0.0.24' "$p_out_file"
    assert_ok "plan output reports seed_tag=v0.0.20 and prev_tag=v0.0.24" grep -q 'seed_tag=v0.0.20 prev_tag=v0.0.24' "$last_out"

    : > "$p_out_file"
    run_ok "compiler-plan.sh falls back to seed_tag when offline (no GH_TOKEN)" \
        run_plan_env \
        PATH="$p_gh_bin:$PATH" \
        GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=anomalyco/blood EVENT_REPO_PRIVATE=false \
        GITHUB_OUTPUT="$p_out_file" STUB_RELEASES_FAIL="must not be called offline"
    assert_ok "offline prev_tag falls back to seed v0.0.20" grep -qx 'prev_tag=v0.0.20' "$p_out_file"

    : > "$p_out_file"
    run_ok "compiler-plan.sh skips releases query when INITIAL_RELEASE=true" \
        run_plan_env \
        PATH="$p_gh_bin:$PATH" GH_TOKEN=stub-token \
        GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=anomalyco/blood EVENT_REPO_PRIVATE=false \
        INITIAL_RELEASE=true GITHUB_OUTPUT="$p_out_file" STUB_RELEASES_FAIL="must not be called on initial_release"
    assert_ok "initial_release prev_tag falls back to seed v0.0.20" grep -qx 'prev_tag=v0.0.20' "$p_out_file"

    : > "$p_out_file"
    run_ok "compiler-plan.sh falls back to seed_tag when no published stable release < version exists" \
        run_plan_env \
        PATH="$p_gh_bin:$PATH" GH_TOKEN=stub-token \
        GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=anomalyco/blood EVENT_REPO_PRIVATE=false \
        GITHUB_OUTPUT="$p_out_file" STUB_RELEASES_JSON='[{"tag_name":"v0.0.25","draft":false,"prerelease":false},{"tag_name":"v0.0.24","draft":true,"prerelease":false}]'
    assert_ok "no-older-stable prev_tag falls back to seed v0.0.20" grep -qx 'prev_tag=v0.0.20' "$p_out_file"

    run_bad "compiler-plan.sh fails closed when releases API errors with GH_TOKEN set" \
        run_plan_env \
        PATH="$p_gh_bin:$PATH" GH_TOKEN=stub-token \
        GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=anomalyco/blood EVENT_REPO_PRIVATE=false \
        STUB_RELEASES_FAIL="gh: HTTP 500 Internal Server Error"
    assert_ok "releases API error names HTTP 500" grep -q 'Could not query releases for anomalyco/blood.*HTTP 500' "$last_err"

    run_bad "compiler-plan.sh fails closed on non-array releases JSON payload" \
        run_plan_env \
        PATH="$p_gh_bin:$PATH" GH_TOKEN=stub-token \
        GITHUB_EVENT_NAME=workflow_dispatch GITHUB_REPOSITORY=anomalyco/blood EVENT_REPO_PRIVATE=false \
        STUB_RELEASES_JSON='{"message":"API rate limit exceeded"}'
    assert_ok "malformed releases payload reports parse failure" grep -q 'Could not parse releases response for anomalyco/blood' "$last_err"

    # Release manifest, staging, push, and seed directory validation.
    rv_dir=$work/rel-val
    rv_rel=$root/.github/release
    mkdir -p "$rv_dir/bin" "$rv_dir/out" "$rv_dir/seed-real" "$rv_dir/home" "$rv_dir/cwd" "$rv_dir/bad-rel" || exit 2
    rv_sha2=fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210
    for rv_cmd in git curl gh; do
        printf '#!/bin/sh\n: > "%s/%s.called"\nexit 99\n' "$rv_dir" "$rv_cmd" > "$rv_dir/bin/$rv_cmd" || exit 2
        chmod +x "$rv_dir/bin/$rv_cmd" || exit 2
    done
    rv_path=$rv_dir/bin:$PATH

    jq -n --arg s "$p_sha" '{
        release: {
            version: "1.2.3",
            targets: {
                "linux-x64": {url: "/release/bgrep/files/bgrep-1.2.3-linux-x64.tar.gz", sha256: $s},
                "linux-arm64": {url: "/release/bgrep/files/bgrep-1.2.3-linux-arm64.tar.gz", sha256: $s},
                "macos-arm64": {url: "/release/bgrep/files/bgrep-1.2.3-macos-arm64.tar.gz", sha256: $s}
            }
        }
    }' > "$rv_dir/good.json" || exit 2
    run_ok "stage-aur renders valid manifest" \
        env PATH="$rv_path" bash "$rv_rel/stage-aur.sh" --render-only --manifest "$rv_dir/good.json" bgrep 1.2.3 "$rv_dir/out/aur"
    run_ok "stage-homebrew renders valid manifest" \
        env PATH="$rv_path" bash "$rv_rel/stage-homebrew.sh" --manifest "$rv_dir/good.json" bgrep 1.2.3 "$rv_dir/out/brew"
    run_ok "stage-aur renders tool with depends array" \
        env PATH="$rv_path" bash "$rv_rel/stage-aur.sh" --render-only --manifest "$rv_dir/good.json" blood-tools 1.2.3 "$rv_dir/out/aur-deps"
    run_ok "stage-homebrew renders tool with depends array" \
        env PATH="$rv_path" bash "$rv_rel/stage-homebrew.sh" --manifest "$rv_dir/good.json" blood-tools 1.2.3 "$rv_dir/out/brew-deps"

    jq '.release.targets["linux-arm64"].url = "/a b"' "$rv_dir/good.json" > "$rv_dir/bad-url.json" || exit 2
    jq '.release.targets["linux-x64"].sha256 = "not-a-sha256"' "$rv_dir/good.json" > "$rv_dir/bad-sha.json" || exit 2
    { cat "$rv_dir/good.json"; printf '{}\n'; } > "$rv_dir/multi.json" || exit 2
    jq '.release.version = "1.2\u0000.3"' "$rv_dir/good.json" > "$rv_dir/nul-ver.json" || exit 2
    jq '.release.targets["linux-x64"].url = "/a\u0000b"' "$rv_dir/good.json" > "$rv_dir/nul-url.json" || exit 2
    jq '.release.targets["linux-x64"].sha256 = "000000000000000000000000000000000000000000000000000000000000000\u00000"' "$rv_dir/good.json" > "$rv_dir/nul-sha.json" || exit 2
    jq '.release.targets["linux-arm64"] = "bad"' "$rv_dir/good.json" > "$rv_dir/bad-target.json" || exit 2
    for rv_case in bad-url bad-sha multi nul-ver nul-url nul-sha bad-target; do
        run_bad "stage-aur rejects $rv_case manifest" \
            env PATH="$rv_path" bash "$rv_rel/stage-aur.sh" --render-only --manifest "$rv_dir/$rv_case.json" bgrep 1.2.3 "$rv_dir/out/aur-$rv_case"
        run_bad "stage-homebrew rejects $rv_case manifest" \
            env PATH="$rv_path" bash "$rv_rel/stage-homebrew.sh" --manifest "$rv_dir/$rv_case.json" bgrep 1.2.3 "$rv_dir/out/brew-$rv_case"
    done
    run_bad "stage-aur rejects empty --manifest without fetching" \
        env PATH="$rv_path" bash "$rv_rel/stage-aur.sh" --render-only --manifest "" bgrep 1.2.3 "$rv_dir/out/aur-empty"
    run_bad "stage-homebrew rejects empty --manifest without fetching" \
        env PATH="$rv_path" bash "$rv_rel/stage-homebrew.sh" --manifest "" bgrep 1.2.3 "$rv_dir/out/brew-empty"
    assert_false "stage-aur/stage-homebrew made no curl call" test -e "$rv_dir/curl.called"

    # Non-ASCII characters must not match ASCII ranges under UTF-8 locales (LC_ALL unset).
    rv_utf8=$(locale -a 2>/dev/null | grep -iE '^en_US\.utf-?8$' | head -n 1 || true)
    if [ -n "$rv_utf8" ]; then
        run_ok "lib.sh validators and publish.sh reject non-ASCII under $rv_utf8" \
            env -u LC_ALL -u LC_COLLATE -u LC_CTYPE LANG="$rv_utf8" bash -c '
                . "$1/lib.sh"
                e=$'\''\xc3\xa9'\''
                half=$'\''\xc2\xbd'\''
                if is_sha256 "000000000000000000000000000000000000000000000000000000000000000${e}"; then exit 1; fi
                if is_git_sha "000000000000000000000000000000000000000${e}"; then exit 1; fi
                if is_semver "1.${half}.0"; then exit 1; fi
                if is_channel "d${e}v"; then exit 1; fi
                is_channel "stable"
                err=$(bash "$1/publish.sh" bgrep 1.2.3 "d${e}v" "$2" 2>&1) && exit 1
                case "$err" in *"Invalid channel"*) ;; *) exit 1 ;; esac
            ' _ "$rv_rel" "$rv_dir"
    else
        printf 'skip  release validator UTF-8 locale check (en_US.UTF-8 not installed)\n'
    fi

    # Invalid tools.json depends must fail closed instead of being dropped.
    cp "$rv_rel/lib.sh" "$rv_rel/stage-aur.sh" "$rv_rel/stage-homebrew.sh" "$rv_dir/bad-rel/" || exit 2
    for rv_dep in '"bgrep"' '[""]' '["bawk\nbfd"]' '["bawk\u0000bfd"]'; do
        jq -n --argjson d "$rv_dep" '{bgrep: {summary: "s", homepage: "https://example.invalid", depends: $d}}' > "$rv_dir/bad-rel/tools.json" || exit 2
        run_bad "stage-aur rejects invalid depends $rv_dep" \
            env PATH="$rv_path" bash "$rv_dir/bad-rel/stage-aur.sh" --render-only --manifest "$rv_dir/good.json" bgrep 1.2.3 "$rv_dir/out/aur-dep"
        run_bad "stage-homebrew rejects invalid depends $rv_dep" \
            env PATH="$rv_path" bash "$rv_dir/bad-rel/stage-homebrew.sh" --manifest "$rv_dir/good.json" bgrep 1.2.3 "$rv_dir/out/brew-dep"
    done

    # push-aur.sh and push-homebrew.sh reject digest mismatch and symlinks before git clone.
    rv_pkg_sha=$(bash -c '. "$1" && sha256_of "$2"' _ "$rel_lib" "$rv_dir/out/aur/PKGBUILD") || exit 2
    rv_src_sha=$(bash -c '. "$1" && sha256_of "$2"' _ "$rel_lib" "$rv_dir/out/aur/.SRCINFO") || exit 2
    rv_rb_sha=$(bash -c '. "$1" && sha256_of "$2"' _ "$rel_lib" "$rv_dir/out/brew/bgrep.rb") || exit 2
    run_bad "push-aur rejects PKGBUILD digest mismatch" \
        env PATH="$rv_path" AUR_SSH_PRIVATE_KEY=dummy bash "$rv_rel/push-aur.sh" bgrep "$rv_dir/out/aur" 1.2.3 "$rv_sha2" "$rv_src_sha"
    run_bad "push-aur rejects .SRCINFO digest mismatch" \
        env PATH="$rv_path" AUR_SSH_PRIVATE_KEY=dummy bash "$rv_rel/push-aur.sh" bgrep "$rv_dir/out/aur" 1.2.3 "$rv_pkg_sha" "$rv_sha2"
    mkdir -p "$rv_dir/out/aur-sym" "$rv_dir/out/brew-sym" || exit 2
    ln -s "$rv_dir/out/aur/PKGBUILD" "$rv_dir/out/aur-sym/PKGBUILD" || exit 2
    cp "$rv_dir/out/aur/.SRCINFO" "$rv_dir/out/aur-sym/.SRCINFO" || exit 2
    ln -s "$rv_dir/out/aur" "$rv_dir/out/aur-dir-sym" || exit 2
    ln -s "$rv_dir/out/brew/bgrep.rb" "$rv_dir/out/brew-sym/bgrep.rb" || exit 2
    run_bad "push-aur rejects symlinked PKGBUILD" \
        env PATH="$rv_path" AUR_SSH_PRIVATE_KEY=dummy bash "$rv_rel/push-aur.sh" bgrep "$rv_dir/out/aur-sym" 1.2.3 "$rv_pkg_sha" "$rv_src_sha"
    run_bad "push-aur rejects symlinked staged dir" \
        env PATH="$rv_path" AUR_SSH_PRIVATE_KEY=dummy bash "$rv_rel/push-aur.sh" bgrep "$rv_dir/out/aur-dir-sym" 1.2.3 "$rv_pkg_sha" "$rv_src_sha"
    run_bad "push-homebrew rejects formula digest mismatch" \
        env PATH="$rv_path" HOMEBREW_TAP_DEPLOY_KEY=dummy bash "$rv_rel/push-homebrew.sh" bgrep "$rv_dir/out/brew/bgrep.rb" 1.2.3 "$rv_sha2"
    run_bad "push-homebrew rejects symlinked formula" \
        env PATH="$rv_path" HOMEBREW_TAP_DEPLOY_KEY=dummy bash "$rv_rel/push-homebrew.sh" bgrep "$rv_dir/out/brew-sym/bgrep.rb" 1.2.3 "$rv_rb_sha"
    assert_false "push scripts exited before invoking git" test -e "$rv_dir/git.called"

    # seed.sh rejects symlinked BLOOD_SEED_DIR (including trailing /.) and '..' leaf, and ignores relative XDG_CACHE_HOME.
    ln -s "$rv_dir/seed-real" "$rv_dir/seed-link" || exit 2
    run_bad "seed.sh rejects symlinked BLOOD_SEED_DIR" \
        env PATH="$rv_path" BLOOD_SEED_DIR="$rv_dir/seed-link" bash "$rv_rel/seed.sh" linux-x86_64
    run_bad "seed.sh rejects symlinked BLOOD_SEED_DIR with trailing /." \
        env PATH="$rv_path" BLOOD_SEED_DIR="$rv_dir/seed-link/." bash "$rv_rel/seed.sh" linux-x86_64
    run_bad "seed.sh rejects BLOOD_SEED_DIR ending in .." \
        env PATH="$rv_path" BLOOD_SEED_DIR="$rv_dir/seed-real/.." bash "$rv_rel/seed.sh" linux-x86_64
    assert_false "seed.sh rejected invalid dirs before invoking curl" test -e "$rv_dir/curl.called"
    run_bad "seed.sh with relative XDG_CACHE_HOME stops at stub curl" \
        sh -c 'cd "$1" && env -u BLOOD_SEED_DIR -u RUNNER_TEMP -u GH_TOKEN -u GITHUB_TOKEN PATH="$2" XDG_CACHE_HOME=relcache HOME="$3" bash "$4/seed.sh" linux-x86_64' \
        _ "$rv_dir/cwd" "$rv_path" "$rv_dir/home" "$rv_rel"
    assert_false "seed.sh ignored relative XDG_CACHE_HOME" test -e "$rv_dir/cwd/relcache"
    assert_ok "seed.sh fell back to HOME/.cache/blood/seed" test -d "$rv_dir/home/.cache/blood/seed"
else
    printf 'skip  release metadata parity and compiler-plan checks (jq not installed)\n'
fi

# Keep the Windows cold-bootstrap baseline CPU pin and strict release-check gate wired.
if [ ! -f "$win_wf" ]; then
    total=$((total + 1))
    fail=$((fail + 1))
    printf 'FAIL  .github/workflows/windows.yml is absent\n'
else
    if awk '
        /^[[:space:]]*#/ { next }
        /^jobs:[[:space:]]*$/ { in_jobs = 1; job = ""; next }
        /^[^[:space:]]/ { in_jobs = 0; job = ""; in_emit_step = 0; in_emit_env = 0; in_win_env = 0; in_pkg_env = 0 }
        in_jobs && /^  [a-zA-Z0-9_-]+:/ {
            job = $1
            sub(/:$/, "", job)
            in_emit_step = 0
            in_emit_env = 0
            in_win_env = 0
            in_pkg_env = 0
            next
        }
        /(^|[[:space:]])id-token:[[:space:]]*["\047]?write["\047]?([[:space:]]|$)/ {
            if (in_jobs && job == "sign-windows") sign_id_token = 1
            else other_id_token++
        }
        job == "sign-windows" {
            if (/actions\/checkout/ || /\*[a-zA-Z0-9_-]*checkout/) sign_checkout = 1
        }
        job == "cold-bootstrap-emit" {
            if (/^      - name: Stage 1 \(K2\) emits x86_64-pc-windows-msvc LLVM IR/) { in_emit_step = 1; next }
            if (in_emit_step && /^      - /) { in_emit_step = 0; in_emit_env = 0 }
            if (in_emit_step && /^        env:/) { in_emit_env = 1; next }
            if (in_emit_env && /^        [^ ]/) { in_emit_env = 0 }
            if (in_emit_env && /^          BLOOD_CPU:[[:space:]]*["\047]?x86-64["\047]?[[:space:]]*$/) emit_cpu = 1
            if (in_emit_step && /grep/ && /MANIFEST\.txt/) {
                chk = $0
                sub(/\|\|.*$/, "", chk)
                if (chk ~ /-march=x86-64([^a-zA-Z0-9-]|$)/) emit_chk = 1
            }
        }
        job == "cold-bootstrap-windows" {
            if (/^    env:/) { in_win_env = 1; next }
            if (in_win_env && /^    [^ ]/) { in_win_env = 0 }
            if (in_win_env && /^      BLOOD_CPU:[[:space:]]*["\047]?x86-64["\047]?[[:space:]]*$/) win_cpu = 1
        }
        job == "cold-bootstrap-package" {
            if (/^    env:/) { in_pkg_env = 1; next }
            if (in_pkg_env && /^    [^ ]/) { in_pkg_env = 0 }
            if (in_pkg_env && /^      BLOOD_CPU:[[:space:]]*["\047]?x86-64["\047]?[[:space:]]*$/) pkg_cpu = 1
        }
        job == "cold-bootstrap-gate" {
            if (/release-check/ && /--strict([[:space:]]|$)/ && /--name blood([[:space:]]|$)/ && /--target windows-x86_64([[:space:]]|$)/) gate_ok = 1
        }
        END {
            if (emit_cpu && emit_chk && win_cpu && pkg_cpu && gate_ok && sign_id_token && !other_id_token && !sign_checkout) exit 0
            printf "emit_cpu=%d emit_chk=%d win_cpu=%d pkg_cpu=%d gate_ok=%d sign_id_token=%d other_id_token=%d sign_checkout=%d\n", emit_cpu+0, emit_chk+0, win_cpu+0, pkg_cpu+0, gate_ok+0, sign_id_token+0, other_id_token+0, sign_checkout+0 > "/dev/stderr"
            exit 1
        }
    ' "$win_wf" 2>"$work/win-wf.err"; then
        pass "windows.yml cold-bootstrap pins BLOOD_CPU=x86-64, scopes id-token: write to sign-windows, and runs the strict release gate"
    else
        total=$((total + 1))
        fail=$((fail + 1))
        printf 'FAIL  windows.yml cold-bootstrap failed BLOOD_CPU, sign-windows, or strict gate check: %s\n' "$(cat "$work/win-wf.err")"
    fi
fi

# Verify build-linux-compiler-release.sh fails closed (exit 2) when readelf fails on the sysroot probe.
blcr=$here/build-linux-compiler-release.sh
assert_ok "build-linux-compiler-release.sh calls check_sysroot_probe_elf" grep -qx 'check_sysroot_probe_elf' "$blcr"
assert_ok "build-linux-compiler-release.sh calls check_probe_no_relr on probe.so" \
    grep -q '^check_probe_no_relr "\$work/tmp/probe\.so" "sysroot shared-library probe"$' "$blcr"
blcr_dir=$work/blcr-probe
mkdir -p "$blcr_dir/bin" "$blcr_dir/w/tmp" || exit 2
: > "$blcr_dir/w/tmp/probe"
cat > "$blcr_dir/bin/readelf" <<'EOF'
#!/bin/sh
if [ "${STUB_READELF_FAIL:-}" = "$1" ]; then
    exit 1
fi
case $1 in
    -n) printf 'x86-64-v3\n' ;;
    -d) [ "${STUB_READELF_RELR:-0}" = 1 ] && printf ' 0x0000000000000024 (RELR)\n' ;;
    -V) ;;
esac
exit 0
EOF
chmod +x "$blcr_dir/bin/readelf" || exit 2
{
    printf 'set -eu\nwork=$1\ncross=0\nkeep=0\n' &&
    sed -n '/^die() {$/,/^}$/p' "$blcr" &&
    sed -n '/^check_probe_no_relr() {$/,/^}$/p' "$blcr" &&
    sed -n '/^check_sysroot_probe_elf() {$/,/^}$/p' "$blcr" &&
    printf 'check_sysroot_probe_elf\n'
} > "$blcr_dir/run.sh" || exit 2
run_ok "build-linux-compiler-release probe ELF check accepts clean probe" \
    env PATH="$blcr_dir/bin:$PATH" sh "$blcr_dir/run.sh" "$blcr_dir/w"
for flag in -n -d -V; do
    _pr_rc=0
    env PATH="$blcr_dir/bin:$PATH" STUB_READELF_FAIL="$flag" sh "$blcr_dir/run.sh" "$blcr_dir/w" >"$last_out" 2>"$last_err" || _pr_rc=$?
    if [ "$_pr_rc" -eq 2 ] && grep -q "readelf $flag failed on sysroot probe binary" "$last_err"; then
        pass "build-linux-compiler-release fails closed (exit 2) when readelf $flag fails"
    else
        bad "build-linux-compiler-release readelf $flag failure (rc=$_pr_rc, err=$(cat "$last_err"))"
    fi
done
_pr_rc=0
env PATH="$blcr_dir/bin:$PATH" STUB_READELF_RELR=1 sh "$blcr_dir/run.sh" "$blcr_dir/w" >"$last_out" 2>"$last_err" || _pr_rc=$?
if [ "$_pr_rc" -eq 2 ] && grep -q 'sysroot probe binary carries DT_RELR' "$last_err"; then
    pass "build-linux-compiler-release rejects DT_RELR on sysroot probe binary (exit 2)"
else
    bad "build-linux-compiler-release DT_RELR rejection (rc=$_pr_rc, err=$(cat "$last_err"))"
fi

# --- build-linux-compiler-release.sh PGO training jobs, topology and parallel steps ------------
assert_ok "build-linux-compiler-release.sh calls resolve_pgo_train_jobs" \
    grep -q '^resolve_pgo_train_jobs "\$jobs" "\${BLOOD_PGO_TRAIN_JOBS:-}"$' "$blcr"
assert_ok "build-linux-compiler-release.sh calls log_cpu_topology" grep -qx 'log_cpu_topology' "$blcr"
assert_ok "build-linux-compiler-release.sh calls run_pgo_train" grep -qx '    run_pgo_train' "$blcr"
assert_ok "build-linux-compiler-release.sh unsets BLOOD_PGO_TRAIN_JOBS and BLOOD_THREADS" \
    grep -q '^unset .*BLOOD_PGO_TRAIN_JOBS BLOOD_THREADS' "$blcr"
assert_ok "build-linux-compiler-release.sh binds and defers INT trap (130)" \
    sh -c 'grep -qF "trap '\''trap \"\" HUP INT TERM; exit 130'\'' INT" "$1" && grep -qF "pgo_pending_sig=130'\'' INT" "$1"' _ "$blcr"

pgo_tdir=$work/blcr-pgo
mkdir -p "$pgo_tdir/bin" || exit 2
# Extract the production cleanup/trap installation block verbatim (no test-installed traps).
{
    printf 'set -eu\nwork=\nkeep=0\n'
    sed -n '/^die() {/,/^target=linux-x86_64$/{ /^target=/d; p; }' "$blcr"
    for _fn in resolve_pgo_train_jobs log_cpu_topology pgo_lsp_msg pgo_copy_dir \
        pgo_exec_step pgo_start_step pgo_finish_step pgo_run_step run_pgo_train; do
        sed -n "/^${_fn}() {/,/^}$/p" "$blcr"
    done
} > "$pgo_tdir/lib.sh" || exit 2
assert_ok "extracted PGO helpers and traps parse under POSIX sh" sh -n "$pgo_tdir/lib.sh"

for _case in "1::1" "01::1" "2::2" "3::2" "4::2" "04::2" "08::2" "16::2" "32::2" "16:1:1" "16:4:4" "16:04:4" "16:08:8" "4:8:8" "16:4096:4096"; do
    _bj=${_case%%:*}; _rest=${_case#*:}; _ov=${_rest%%:*}; _want=${_rest#*:}
    _got=$(sh -c '. "$1"; resolve_pgo_train_jobs "$2" "$3"; printf "%s" "$pgo_train_jobs"' _ "$pgo_tdir/lib.sh" "$_bj" "$_ov" 2>"$last_err") || _got="ERR:$?"
    if [ "$_got" = "$_want" ]; then
        pass "resolve_pgo_train_jobs jobs=$_bj override='${_ov}' -> $_want"
    else
        bad "resolve_pgo_train_jobs jobs=$_bj override='${_ov}' got='$_got' want='$_want' err=$(cat "$last_err")"
    fi
done
for _bad in 0 00 -1 abc 4097 99999999999; do
    _brc=0
    sh -c '. "$1"; resolve_pgo_train_jobs 8 "$2"' _ "$pgo_tdir/lib.sh" "$_bad" >"$last_out" 2>"$last_err" || _brc=$?
    if [ "$_brc" -eq 2 ]; then
        pass "resolve_pgo_train_jobs rejects '$_bad' (exit 2)"
    else
        bad "resolve_pgo_train_jobs accepted '$_bad' (rc=$_brc)"
    fi
done
# Verify BLOOD_JOBS keeps accepting leading zeros (e.g. 04) and rejecting 0/00.
_bj_snip=$(sed -n '/^jobs=\${BLOOD_JOBS:-2}$/,/^\[ "\$jobs" -ge 1 \]/p' "$blcr")
assert_ok "BLOOD_JOBS=04 remains accepted" env BLOOD_JOBS=04 sh -c '. "$1"; eval "$2"; [ "$jobs" -eq 4 ]' _ "$pgo_tdir/lib.sh" "$_bj_snip"
assert_ok "BLOOD_JOBS=00 remains rejected" sh -c '! env BLOOD_JOBS=00 sh -c ". \"\$1\"; eval \"\$2\"" _ "$1" "$2" 2>/dev/null' _ "$pgo_tdir/lib.sh" "$_bj_snip"

printf '#!/bin/sh\nprintf "32\\n"\n' > "$pgo_tdir/bin/nproc"
printf '#!/bin/sh\nshift\nexec "$@"\n' > "$pgo_tdir/bin/timeout"
cat > "$pgo_tdir/bin/lscpu" <<'EOF'
#!/bin/sh
printf 'Model name:          TestCPU: Rev 2\n'
printf 'L3 cache:            128 MiB (4 instances)\n'
printf 'NUMA node0 CPU(s):   0-15\n'
printf 'Flags:               ignored_flag\n'
EOF
chmod +x "$pgo_tdir/bin/nproc" "$pgo_tdir/bin/lscpu" "$pgo_tdir/bin/timeout" || exit 2
run_ok "log_cpu_topology prints stubbed nproc and lscpu" \
    env PATH="$pgo_tdir/bin:$PATH" sh -c '. "$1"; log_cpu_topology' _ "$pgo_tdir/lib.sh"
assert_ok "log_cpu_topology includes nproc, Model name colon, L3, NUMA and omits Flags" \
    sh -c 'grep -q "^  cpu-topo   nproc=32 " "$1" && grep -qxF "  lscpu      Model name: TestCPU: Rev 2" "$1" && grep -qxF "  lscpu      L3 cache: 128 MiB (4 instances)" "$1" && grep -qxF "  lscpu      NUMA node0 CPU(s): 0-15" "$1" && ! grep -q ignored_flag "$1"' _ "$last_out"

mk_pgo_work() {
    _pw="$pgo_tdir/$1"; _pr="$pgo_tdir/$1-rec"
    chmod -R u+rwX "$_pw" 2>/dev/null || :
    rm -rf "$_pw" "$_pr"
    mkdir -p "$_pw/bin" "$_pw/logs" "$_pw/tmp" "$_pw/home" "$_pw/profraw" "$_pw/src" "$_pr" || exit 2
    printf 'key\n' > "$_pw/home/plan.key"
    cat > "$_pw/bin/blood-pgo-gen" <<'EOF'
#!/bin/sh
set -eu
rec=$STUB_REC
base=${LLVM_PROFILE_FILE##*/}
id=${base#blood-}; id=${id%%-%p-*}
db=$2
if [ "$id" = check ]; then
    mkdir -p "$db/k2"
    printf 'sealed\n' > "$db/k2/sentinel"
    chmod 0444 "$db/k2/sentinel"
else
    [ -f "$rec/check.done" ] || { printf 'ORDER_ERR: %s before check\n' "$id" >&2; exit 91; }
    [ -f "$db/k2/sentinel" ] && [ -f "$HOME/plan.key" ] || { printf 'COPY_ERR: %s missing sentinel\n' "$id" >&2; exit 93; }
fi
if [ "$id" = lsp ]; then
    for s in show-sig show-callers show-expanded map lint test; do
        [ -f "$rec/$s.done" ] || { printf 'ORDER_ERR: lsp before %s\n' "$s" >&2; exit 92; }
    done
    cat > "$rec/lsp.stdin"
fi
if [ "$id" = map ] || [ "$id" = emit-ir ]; then
    ls -i "$db/k2/sentinel" | awk '{print $1}' > "$rec/$id.inode"
fi
printf 'jobs=%s threads=%s lto=%s pgen=%s puse=%s home=%s tmp=%s args=%s\n' \
    "${BLOOD_JOBS:-}" "${BLOOD_THREADS:-}" "${BLOOD_LTO:-unset}" \
    "${BLOOD_PGO_GENERATE:-unset}" "${BLOOD_PGO_USE:-unset}" "${HOME:-}" "${TMPDIR:-}" "$*" > "$rec/$id.env"
case " ${STUB_SLEEP_STEPS:-} " in
    *" $id "*)
        if [ "${STUB_SLOW_TERM:-}" = "$id" ]; then
            trap 'trap "" TERM; : > "$rec/$id.termed"; _k=0; while [ ! -f "$rec/$id.release" ] && [ "$_k" -lt 60 ]; do sleep 0.05 2>/dev/null || sleep 1; _k=$((_k + 1)); done; exit 143' TERM
            printf '%s\n' "$$" > "$rec/$id.pid.tmp"; mv "$rec/$id.pid.tmp" "$rec/$id.pid"
            _k=0; while [ "$_k" -lt 600 ]; do sleep 0.05 2>/dev/null || sleep 1; _k=$((_k + 1)); done
            exit 0
        fi
        printf '%s\n' "$$" > "$rec/$id.pid.tmp"; mv "$rec/$id.pid.tmp" "$rec/$id.pid"
        exec sleep 30
        ;;
esac
if [ "${STUB_OVERLAP:-0}" = 1 ]; then
    case $id in
        emit-ir|map)
            : > "$rec/$id.running"; _i=0
            while [ "$_i" -lt 100 ]; do
                if [ -f "$rec/overlapped" ] || { [ -f "$rec/emit-ir.running" ] && [ -f "$rec/map.running" ]; }; then : > "$rec/overlapped"; break; fi
                sleep 0.1 2>/dev/null || sleep 1; _i=$((_i + 1))
            done
            rm -f "$rec/$id.running"
            [ -f "$rec/overlapped" ] || { printf 'OVERLAP_ERR: %s timed out\n' "$id" >&2; exit 94; }
            ;;
    esac
fi
if [ "${STUB_FAIL_STEP:-}" = "$id" ]; then
    for _ws in ${STUB_SLEEP_STEPS:-}; do
        _i=0
        while [ ! -s "$rec/$_ws.pid" ] && [ "$_i" -lt 100 ]; do sleep 0.1 2>/dev/null || sleep 1; _i=$((_i + 1)); done
    done
    printf 'boom from %s\n' "$id" >&2
    exit "${STUB_FAIL_RC:-7}"
fi
[ "$id" != emit-ir ] || { mkdir -p "$TMPDIR/ir" && printf 'ir\n' > "$TMPDIR/ir/a.ll"; }
pfile=$(printf '%s' "$LLVM_PROFILE_FILE" | sed "s/%p/$$/g; s/%m/deadbeef/g")
if [ "${STUB_EMPTY_PROF:-}" = "$id" ]; then : > "$pfile"; else printf 'profraw:%s\n' "$id" > "$pfile"; fi
: > "$rec/$id.done"
EOF
    chmod +x "$_pw/bin/blood-pgo-gen" || exit 2
}

mk_pgo_work w16
run_ok "run_pgo_train parallel-2 (jobs=16, train_jobs=2) succeeds" \
    env PATH="$pgo_tdir/bin:$PATH" STUB_REC="$pgo_tdir/w16-rec" STUB_OVERLAP=1 \
    BLOOD_LTO=thin BLOOD_PGO_GENERATE=/x BLOOD_PGO_USE=/y BLOOD_JOBS=16 \
    sh -c '. "$1"; work=$2; keep=1; jobs=16; resolve_pgo_train_jobs "$jobs" ""; run_pgo_train; printf "COUNT=%s\n" "$profraw_count"' _ "$pgo_tdir/lib.sh" "$pgo_tdir/w16"
assert_ok "parallel-2 reports 9 profraw, mode, overlap and distinct inodes" \
    sh -c 'grep -qxF COUNT=9 "$1" && grep -qF "(train_jobs=2, post_check=parallel-2)" "$1" && test -f "$2/overlapped" && [ "$(cat "$2/emit-ir.inode")" != "$(cat "$2/map.inode")" ]' _ "$last_out" "$pgo_tdir/w16-rec"
assert_ok "parallel-2 emits 9 UTC start and 9 UTC done lines" \
    sh -c '[ "$(grep -cE "^  \[[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z\] pgo-step   [^ ]+ start \(jobs=2\)$" "$1")" -eq 9 ] && [ "$(grep -cE "^  \[[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z\] pgo-step   [^ ]+ done rc=0 elapsed=[0-9]+s$" "$1")" -eq 9 ]' _ "$last_out"
for _s in check emit-ir; do
    assert_ok "parallel-2 step $_s uses primary db/home and caps jobs=2 threads=2" \
        grep -qF "jobs=2 threads=2 lto=unset pgen=unset puse=unset home=$pgo_tdir/w16/home tmp=$pgo_tdir/w16/tmp/pgo-train-$_s args=--db $pgo_tdir/w16/train-db " "$pgo_tdir/w16-rec/$_s.env"
done
for _s in show-sig show-callers show-expanded map lint test lsp; do
    assert_ok "parallel-2 aux step $_s uses isolated db/home and caps jobs=2 threads=2" \
        grep -qF "jobs=2 threads=2 lto=unset pgen=unset puse=unset home=$pgo_tdir/w16/home-aux tmp=$pgo_tdir/w16/tmp/pgo-train-$_s args=--db $pgo_tdir/w16/train-db-aux " "$pgo_tdir/w16-rec/$_s.env"
done
for _s in emit-ir show-sig show-callers show-expanded map lint test; do
    assert_ok "parallel-2 step $_s keeps stock --frozen without --read-only-store" \
        sh -c 'grep -qF -- " --frozen " "$1" && ! grep -qF -- "--read-only-store" "$1"' _ "$pgo_tdir/w16-rec/$_s.env"
done
for _s in check lsp; do
    assert_ok "parallel-2 step $_s omits --frozen and --read-only-store" \
        sh -c '! grep -qE -- "--(frozen|read-only-store)" "$1"' _ "$pgo_tdir/w16-rec/$_s.env"
done
assert_ok "parallel-2 lsp receives initialize, initialized, shutdown and id-less exit" \
    sh -c 'grep -qF "\"method\":\"initialize\"" "$1" && grep -qF "{\"jsonrpc\":\"2.0\",\"method\":\"initialized\",\"params\":{}}" "$1" && grep -qF "{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"shutdown\",\"params\":null}" "$1" && grep -qF "{\"jsonrpc\":\"2.0\",\"method\":\"exit\",\"params\":null}" "$1"' _ "$pgo_tdir/w16-rec/lsp.stdin"
assert_ok "parallel-2 cleans up per-step TMPDIRs, train-db-aux (0444 file) and home-aux" \
    sh -c '[ -z "$(find "$1/tmp" -maxdepth 1 -name "pgo-train-*" -print)" ] && [ ! -e "$1/train-db-aux" ] && [ ! -e "$1/home-aux" ]' _ "$pgo_tdir/w16"

for _sj in 1 2 3; do
    mk_pgo_work "ws$_sj"
    run_ok "run_pgo_train serial (jobs=$_sj) succeeds" \
        env PATH="$pgo_tdir/bin:$PATH" STUB_REC="$pgo_tdir/ws$_sj-rec" \
        sh -c '. "$1"; work=$2; keep=1; jobs=$3; resolve_pgo_train_jobs "$jobs" ""; run_pgo_train; printf "COUNT=%s\n" "$profraw_count"' _ "$pgo_tdir/lib.sh" "$pgo_tdir/ws$_sj" "$_sj"
    assert_ok "serial (jobs=$_sj) reports 9 profraw and shares primary train-db" \
        sh -c 'grep -qxF COUNT=9 "$1" && grep -qF post_check=serial "$1" && grep -qF "args=--db $2/train-db " "$3/map.env"' _ "$last_out" "$pgo_tdir/ws$_sj" "$pgo_tdir/ws$_sj-rec"
done

# Aux failure triggers production EXIT cleanup, masks TERM arriving inside cleanup, and stops emit-ir.
mk_pgo_work wfail_aux
env PATH="$pgo_tdir/bin:$PATH" STUB_REC="$pgo_tdir/wfail_aux-rec" STUB_FAIL_STEP=lint STUB_FAIL_RC=5 \
    STUB_SLEEP_STEPS=emit-ir STUB_SLOW_TERM=emit-ir \
    sh -c '. "$1"; work=$2; jobs=4; pgo_train_jobs=2; run_pgo_train' _ "$pgo_tdir/lib.sh" "$pgo_tdir/wfail_aux" >"$last_out" 2>"$last_err" &
_fparent=$!; _fi=0
while [ ! -f "$pgo_tdir/wfail_aux-rec/emit-ir.termed" ] && kill -0 "$_fparent" 2>/dev/null && [ "$_fi" -lt 100 ]; do
    sleep 0.05 2>/dev/null || sleep 1; _fi=$((_fi + 1))
done
kill -TERM "$_fparent" 2>/dev/null || :
sleep 0.15 2>/dev/null || sleep 1
: > "$pgo_tdir/wfail_aux-rec/emit-ir.release"
_frc=0; wait "$_fparent" || _frc=$?
_spid=$(cat "$pgo_tdir/wfail_aux-rec/emit-ir.pid" 2>/dev/null || true)
if [ "$_frc" -eq 2 ] && [ -f "$pgo_tdir/wfail_aux-rec/emit-ir.termed" ] && grep -qF "step 'lint' failed (rc=5" "$last_err" && grep -qF 'boom from lint' "$last_err" && grep -qF 'work directory kept at' "$last_err" && [ -n "$_spid" ] && ! kill -0 "$_spid" 2>/dev/null; then
    pass "parallel-2 reports failing step 'lint', masks TERM during cleanup, and stops emit-ir"
else
    [ -n "$_spid" ] && kill -KILL "$_spid" 2>/dev/null || :
    bad "parallel-2 aux fail/cleanup-mask check failed (rc=$_frc pid=$_spid err=$(cat "$last_err"))"
fi

mk_pgo_work wfail_ir
_frc=0
env PATH="$pgo_tdir/bin:$PATH" STUB_REC="$pgo_tdir/wfail_ir-rec" STUB_FAIL_STEP=emit-ir STUB_FAIL_RC=9 \
    sh -c '. "$1"; work=$2; jobs=8; pgo_train_jobs=2; run_pgo_train' _ "$pgo_tdir/lib.sh" "$pgo_tdir/wfail_ir" >"$last_out" 2>"$last_err" || _frc=$?
if [ "$_frc" -eq 2 ] && grep -qF "step 'emit-ir' failed (rc=9" "$last_err" && grep -qF 'boom from emit-ir' "$last_err"; then
    pass "parallel-2 reports failing emit-ir step and log tail"
else
    bad "parallel-2 emit-ir failure check failed (rc=$_frc err=$(cat "$last_err"))"
fi

mk_pgo_work wchk
_frc=0
env PATH="$pgo_tdir/bin:$PATH" STUB_REC="$pgo_tdir/wchk-rec" STUB_FAIL_STEP=check STUB_FAIL_RC=3 \
    sh -c '. "$1"; work=$2; jobs=8; pgo_train_jobs=2; run_pgo_train' _ "$pgo_tdir/lib.sh" "$pgo_tdir/wchk" >"$last_out" 2>"$last_err" || _frc=$?
if [ "$_frc" -eq 2 ] && grep -qF "step 'check' failed (rc=3" "$last_err" && [ ! -f "$pgo_tdir/wchk-rec/map.env" ]; then
    pass "run_pgo_train stops before post-check steps when check fails"
else
    bad "run_pgo_train check failure did not stop early (rc=$_frc err=$(cat "$last_err"))"
fi

mk_pgo_work wempty
_frc=0
env PATH="$pgo_tdir/bin:$PATH" STUB_REC="$pgo_tdir/wempty-rec" STUB_EMPTY_PROF=map \
    sh -c '. "$1"; work=$2; jobs=4; pgo_train_jobs=2; run_pgo_train' _ "$pgo_tdir/lib.sh" "$pgo_tdir/wempty" >"$last_out" 2>"$last_err" || _frc=$?
if [ "$_frc" -eq 2 ] && grep -qF "step 'map' produced no non-empty .profraw" "$last_err"; then
    pass "run_pgo_train fails closed when a step writes an empty .profraw"
else
    bad "run_pgo_train empty profraw check failed (rc=$_frc err=$(cat "$last_err"))"
fi

# Top-level production traps must run cleanup and remove work before any pgo_start_step call.
for _pcase in "HUP:129" "TERM:143"; do
    _psig=${_pcase%%:*}; _pwant=${_pcase#*:}
    mkdir -p "$pgo_tdir/wpre_$_psig" || exit 2
    _prc=0
    sh -c '. "$1"; work=$2; kill -"$3" "$$"; :' _ "$pgo_tdir/lib.sh" "$pgo_tdir/wpre_$_psig" "$_psig" >"$last_out" 2>"$last_err" || _prc=$?
    if [ "$_prc" -eq "$_pwant" ] && [ ! -e "$pgo_tdir/wpre_$_psig" ]; then
        pass "top-level $_psig trap exits $_pwant and removes work dir before pgo_start_step"
    else
        bad "top-level $_psig trap failed (rc=$_prc want=$_pwant exists=$(test -e "$pgo_tdir/wpre_$_psig" && echo yes || echo no))"
    fi
done

# Production traps (keep=0): SIGTERM mid-parallel-2 plus a second TERM and HUP during cleanup.
mk_pgo_work wterm
env PATH="$pgo_tdir/bin:$PATH" STUB_REC="$pgo_tdir/wterm-rec" STUB_SLEEP_STEPS="emit-ir map" STUB_SLOW_TERM=emit-ir \
    sh -c '. "$1"; work=$2; jobs=8; pgo_train_jobs=2; run_pgo_train' _ "$pgo_tdir/lib.sh" "$pgo_tdir/wterm" >"$last_out" 2>"$last_err" &
_tparent=$!; _ti=0
while { [ ! -s "$pgo_tdir/wterm-rec/emit-ir.pid" ] || [ ! -s "$pgo_tdir/wterm-rec/map.pid" ]; } && [ "$_ti" -lt 100 ]; do
    sleep 0.1 2>/dev/null || sleep 1; _ti=$((_ti + 1))
done
_spid_ir=$(cat "$pgo_tdir/wterm-rec/emit-ir.pid" 2>/dev/null || true)
_spid_map=$(cat "$pgo_tdir/wterm-rec/map.pid" 2>/dev/null || true)
kill -TERM "$_tparent" 2>/dev/null || :
_ti=0
while [ ! -f "$pgo_tdir/wterm-rec/emit-ir.termed" ] && kill -0 "$_tparent" 2>/dev/null && [ "$_ti" -lt 100 ]; do
    sleep 0.05 2>/dev/null || sleep 1; _ti=$((_ti + 1))
done
kill -TERM "$_tparent" 2>/dev/null || :
kill -HUP "$_tparent" 2>/dev/null || :
sleep 0.15 2>/dev/null || sleep 1
: > "$pgo_tdir/wterm-rec/emit-ir.release"
_trc=0; wait "$_tparent" || _trc=$?
if [ "$_trc" -eq 143 ] && [ -f "$pgo_tdir/wterm-rec/emit-ir.termed" ] && [ -n "$_spid_ir" ] && [ -n "$_spid_map" ] && ! kill -0 "$_spid_ir" 2>/dev/null && ! kill -0 "$_spid_map" 2>/dev/null && [ ! -e "$pgo_tdir/wterm" ]; then
    pass "repeated SIGTERM/SIGHUP mid-parallel-2 exits 143, stops both children and removes work dir"
else
    [ -n "$_spid_ir" ] && kill -KILL "$_spid_ir" 2>/dev/null || :
    [ -n "$_spid_map" ] && kill -KILL "$_spid_map" 2>/dev/null || :
    bad "SIGTERM parent cleanup failed (rc=$_trc ir=$_spid_ir map=$_spid_map exists=$(test -e "$pgo_tdir/wterm" && echo yes || echo no) err=$(cat "$last_err"))"
fi

# Cancellation injected strictly between `pgo_exec_step ... &` and PID registration (both slots).
awk '{ print } /pgo_exec_step .* &$/ { print "    printf \"%s\\n\" \"$!\" > \"$REG_PID_FILE\"; for _rs in $REG_SIGS; do kill -\"$_rs\" \"$$\"; done" }' \
    "$pgo_tdir/lib.sh" > "$pgo_tdir/lib-reg.sh" || exit 2
assert_ok "registration-window probe hooked pgo_exec_step launch" grep -qF 'REG_PID_FILE' "$pgo_tdir/lib-reg.sh"
for _rcase in "fg:check:HUP TERM:129" "ir:emit-ir:TERM:143"; do
    _rslot=${_rcase%%:*}; _rr=${_rcase#*:}; _rid=${_rr%%:*}; _rr=${_rr#*:}; _rsigs=${_rr%%:*}; _rwant=${_rr#*:}
    mk_pgo_work "wreg_$_rslot"
    if [ "$_rslot" = ir ]; then
        mkdir -p "$pgo_tdir/wreg_ir/train-db/k2"
        printf 'sealed\n' > "$pgo_tdir/wreg_ir/train-db/k2/sentinel"
        : > "$pgo_tdir/wreg_ir-rec/check.done"
    fi
    _rpidf="$pgo_tdir/wreg_$_rslot-rec/reg.pid"
    _rrc=0
    env PATH="$pgo_tdir/bin:$PATH" STUB_REC="$pgo_tdir/wreg_$_rslot-rec" STUB_SLEEP_STEPS="$_rid" \
        REG_PID_FILE="$_rpidf" REG_SIGS="$_rsigs" \
        sh -c '. "$1"; work=$2; pgo_train_jobs=2; pgo_start_step "$3" "$4" "$work/train-db" "$work/home"' \
        _ "$pgo_tdir/lib-reg.sh" "$pgo_tdir/wreg_$_rslot" "$_rslot" "$_rid" >"$last_out" 2>"$last_err" || _rrc=$?
    _rpid=$(cat "$_rpidf" 2>/dev/null || true)
    if [ "$_rrc" -eq "$_rwant" ] && [ -n "$_rpid" ] && ! kill -0 "$_rpid" 2>/dev/null && [ ! -e "$pgo_tdir/wreg_$_rslot" ]; then
        pass "signal ($_rsigs) during $_rslot PID registration exits $_rwant, stops child and removes work dir"
    else
        [ -n "$_rpid" ] && kill -KILL "$_rpid" 2>/dev/null || :
        bad "registration-window signal ($_rslot/$_rsigs) failed (rc=$_rrc want=$_rwant pid=$_rpid exists=$(test -e "$pgo_tdir/wreg_$_rslot" && echo yes || echo no))"
    fi
done
# Stale slot pointing at a live non-child (even with matching start token) must stay untouched
# across initial TERM, retries and KILL escalation, while a stubborn owned child is stopped.
mkdir -p "$pgo_tdir/wstale" "$pgo_tdir/wstale-rec" || exit 2
sh -c 'trap ": > \"$1/nc.termed\"; exit 143" TERM; : > "$1/nc.ready"; _k=0; while [ "$_k" -lt 600 ]; do sleep 0.05 2>/dev/null || sleep 1; _k=$((_k + 1)); done' _ "$pgo_tdir/wstale-rec" &
_nc_pid=$!; _si=0
while [ ! -f "$pgo_tdir/wstale-rec/nc.ready" ] && [ "$_si" -lt 100 ]; do sleep 0.05 2>/dev/null || sleep 1; _si=$((_si + 1)); done
_nc_start=$(sh -c '. "$1"; pgo_read_proc "$2" && printf "%s" "$pgo_ps_start"' _ "$pgo_tdir/lib.sh" "$_nc_pid" 2>/dev/null || true)
_src=0
sh -c '
    . "$1"; work=$2; rec=$3
    sh -c "trap \"\" TERM; : > \"$rec/own.ready\"; _k=0; while [ \"\$_k\" -lt 600 ]; do sleep 0.05 2>/dev/null || sleep 1; _k=\$((_k + 1)); done" &
    pgo_fg_pid=$!
    pgo_read_proc "$pgo_fg_pid" && pgo_fg_start=$pgo_ps_start
    printf "%s\n" "$pgo_fg_pid" > "$rec/own.pid"
    _k=0; while [ ! -f "$rec/own.ready" ] && [ "$_k" -lt 100 ]; do sleep 0.05 2>/dev/null || sleep 1; _k=$((_k + 1)); done
    pgo_ir_pid=$4; pgo_ir_start=$5
    kill -TERM "$$"; :
' _ "$pgo_tdir/lib.sh" "$pgo_tdir/wstale" "$pgo_tdir/wstale-rec" "$_nc_pid" "$_nc_start" >"$last_out" 2>"$last_err" || _src=$?
_own_pid=$(cat "$pgo_tdir/wstale-rec/own.pid" 2>/dev/null || true)
_nc_state=$(sh -c '. "$1"; pgo_read_proc "$2" && printf "%s" "$pgo_ps_state"' _ "$pgo_tdir/lib.sh" "$_nc_pid" 2>/dev/null || true)
case $_nc_state in '' | Z* | X* | x*) _nc_alive=0 ;; *) _nc_alive=1 ;; esac
if [ "$_src" -eq 143 ] && [ -n "$_nc_start" ] && [ "$_nc_alive" -eq 1 ] && [ ! -f "$pgo_tdir/wstale-rec/nc.termed" ] && [ -n "$_own_pid" ] && ! kill -0 "$_own_pid" 2>/dev/null && [ ! -e "$pgo_tdir/wstale" ]; then
    pass "cleanup leaves stale live non-child untouched and SIGKILLs stubborn owned child"
else
    [ -n "$_own_pid" ] && kill -KILL "$_own_pid" 2>/dev/null || :
    bad "stale non-child check failed (rc=$_src nc_start=$_nc_start nc_state=$_nc_state termed=$(test -f "$pgo_tdir/wstale-rec/nc.termed" && echo yes || echo no) own=$_own_pid exists=$(test -e "$pgo_tdir/wstale" && echo yes || echo no))"
fi
kill -TERM "$_nc_pid" 2>/dev/null || :; wait "$_nc_pid" 2>/dev/null || :

# Direct child with mismatched or empty start token is also skipped, and retired slots are not re-signaled.
assert_ok "stop_pgo_bg skips mismatched/empty start token and retires exited slots" \
    sh -c '
        . "$1"
        sleep 30 & _c=$!
        pgo_read_proc "$_c" && _cs=$pgo_ps_start
        pgo_ir_pid=$_c; pgo_ir_start="${_cs}9"; pgo_fg_pid=$_c; pgo_fg_start=
        stop_pgo_bg
        _ok=0
        if [ -z "$pgo_ir_pid$pgo_ir_start$pgo_fg_pid$pgo_fg_start" ] && pgo_child_state "$_c" "$_cs"; then _ok=1; fi
        kill -TERM "$_c" 2>/dev/null || :; wait "$_c" 2>/dev/null || :
        [ "$_ok" -eq 1 ] || exit 1
        # Slot retirement: 111 is alive on initial TERM, gone on tick 0, then "alive" again; must get only 1 signal.
        _n1=0; _n2=0; _k1=0
        pgo_child_state() {
            if [ "$1" = 111 ]; then _n1=$((_n1 + 1)); [ "$_n1" -ne 2 ]; return $?; fi
            _n2=$((_n2 + 1)); [ "$_n2" -le 3 ]
        }
        kill() { [ "$2" != 111 ] || _k1=$((_k1 + 1)); }
        wait() { :; }
        pgo_fg_pid=111; pgo_fg_start=1; pgo_ir_pid=222; pgo_ir_start=2
        stop_pgo_bg
        [ "$_k1" -eq 1 ] && [ "$_n1" -eq 2 ]
    ' _ "$pgo_tdir/lib.sh"
chmod -R u+rwX "$pgo_tdir" 2>/dev/null || :

# --- ci.yml api-diff --upgrade selection ignores user-facing pending notes -------------------
ci_yml=$root/.github/workflows/ci.yml
if [ -f "$ci_yml" ]; then
    ci_dir=$work/ci-api-diff
    mkdir -p "$ci_dir/releases/pending" || exit 2
    printf '# Blood 9.8.7\n\nRemoved `std.only_in_notes`.\n' > "$ci_dir/releases/pending/v9.8.7.md" || exit 2
    printf '# Upgrading to Blood 9.8.7\n\nNo mention here.\n' > "$ci_dir/releases/pending/v9.8.7.upgrade.md" || exit 2
    mkdir -p "$ci_dir/sig" || exit 2
    printf '#!/bin/sh\nprintf "%%s\\n" "$@"\n' > "$ci_dir/bdev" || exit 2
    chmod +x "$ci_dir/bdev" || exit 2
    {
        printf 'set -euo pipefail\ncd %s\nBDEV=%s/bdev\nSIG_DIR=%s/sig\nBASE_REF=HEAD^1\n' "$ci_dir" "$ci_dir" "$ci_dir"
        sed -n '/^          upgrade_args=()$/,/^            > "\$SIG_DIR\/diff\.md" || rc=\$?$/p' "$ci_yml" | sed 's/^          //'
        printf 'cat "$SIG_DIR/diff.md"\n'
    } > "$ci_dir/run.sh"
    run_ok "ci.yml api-diff selects only pending .upgrade.md and enables --strict" bash "$ci_dir/run.sh"
    assert_ok "ci.yml api-diff passes v9.8.7.upgrade.md" grep -qxF 'releases/pending/v9.8.7.upgrade.md' "$last_out"
    assert_ok "ci.yml api-diff excludes user-facing v9.8.7.md (notes-only mention cannot pass)" sh -c '! grep -qxF "releases/pending/v9.8.7.md" "$1"' _ "$last_out"
    assert_ok "ci.yml api-diff passes --migrations-base" grep -qxF -- '--migrations-base' "$last_out"
    assert_ok "ci.yml api-diff keeps --strict when .upgrade.md exists" grep -qxF -- '--strict' "$last_out"
    rm -f "$ci_dir/releases/pending/v9.8.7.upgrade.md"
    run_ok "ci.yml api-diff still runs --strict without pending .upgrade.md" bash "$ci_dir/run.sh"
    assert_ok "ci.yml api-diff passes --migrations-base without pending .upgrade.md" grep -qxF -- '--migrations-base' "$last_out"
    assert_ok "ci.yml api-diff keeps --strict without pending .upgrade.md" grep -qxF -- '--strict' "$last_out"
fi

# --- release-tool.yml / lib.sh tag_and_release_checksums retry & fail-closed checks -----------
rel_lib=$root/.github/release/lib.sh
rel_yml=$root/.github/workflows/release-tool.yml
if [ -f "$rel_lib" ] && command -v bash >/dev/null 2>&1 && command -v jq >/dev/null 2>&1; then
    tr_dir=$work/tag-release-checksums
    mkdir -p "$tr_dir/bin" || exit 2
    cat > "$tr_dir/bin/gh" <<'GHSTUB'
#!/usr/bin/env bash
set -eu
printf 'CALL: %s\n' "$*" >> "$GH_LOG"
case "$1 $2" in
  "api repos/example/repo/git/ref/tags/bsed-v0.1.0")
    case "$TAG_MODE" in
      missing) echo "gh: Not Found (HTTP 404)" >&2; exit 1 ;;
      err500) echo "gh: Internal Server Error (HTTP 500)" >&2; exit 1 ;;
      light_ok) printf '{"object":{"type":"commit","sha":"%s"}}\n' "$GOOD_SHA" ;;
      light_bad) printf '{"object":{"type":"commit","sha":"%s"}}\n' "$BAD_SHA" ;;
      annot_ok|annot_bad) printf '{"object":{"type":"tag","sha":"%s"}}\n' "$TAG_OBJ" ;;
    esac ;;
  "api repos/example/repo/git/tags/"*)
    if [ "$TAG_MODE" = annot_ok ]; then
      printf '{"object":{"type":"commit","sha":"%s"}}\n' "$GOOD_SHA"
    else
      printf '{"object":{"type":"commit","sha":"%s"}}\n' "$BAD_SHA"
    fi ;;
  "api repos/example/repo/git/refs") echo '{}' ;;
  "release view")
    case "$REL_MODE" in
      missing) echo "release not found" >&2; exit 1 ;;
      err500) echo "gh: HTTP 502" >&2; exit 1 ;;
      draft) echo '{"isDraft":true,"assets":[{"name":"SHA256SUMS.txt","state":"uploaded"}]}' ;;
      no_asset) echo '{"isDraft":false,"assets":[]}' ;;
      starter) echo '{"isDraft":false,"assets":[{"name":"SHA256SUMS.txt","state":"starter"}]}' ;;
      dup) echo '{"isDraft":false,"assets":[{"name":"SHA256SUMS.txt","state":"uploaded"},{"name":"SHA256SUMS.txt","state":"uploaded"}]}' ;;
      ok|bad_bytes) echo '{"isDraft":false,"assets":[{"name":"SHA256SUMS.txt","state":"uploaded"}]}' ;;
    esac ;;
  "release download")
    dir=""
    while [ $# -gt 0 ]; do
      if [ "$1" = "--dir" ]; then dir="$2"; shift 2; else shift; fi
    done
    if [ "$REL_MODE" = bad_bytes ]; then printf 'stale\n' > "$dir/SHA256SUMS.txt"; else cp "$GOOD_SUMS" "$dir/SHA256SUMS.txt"; fi ;;
  "release create") echo "https://example.invalid/release" ;;
  *) echo "unexpected gh call: $*" >&2; exit 99 ;;
esac
GHSTUB
    chmod +x "$tr_dir/bin/gh" || exit 2
    cat > "$tr_dir/run.sh" <<'TRRUN'
set -euo pipefail
lib=$1 dir=$2
. "$lib"
export GOOD_SHA=1111111111111111111111111111111111111111
export BAD_SHA=2222222222222222222222222222222222222222
export TAG_OBJ=3333333333333333333333333333333333333333
export GOOD_SUMS="$dir/SHA256SUMS.txt"
printf 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa  bsed-0.1.0-linux-x64.tar.gz\n' > "$GOOD_SUMS"
good_digest=$(sha256_of "$GOOD_SUMS")
bad_digest=0000000000000000000000000000000000000000000000000000000000000000
export PATH="$dir/bin:$PATH"
cases=(
  "fresh:missing:missing:ok:tagcreate"
  "retry_light:light_ok:ok:ok:nocreate"
  "retry_annot:annot_ok:ok:ok:nocreate"
  "tag_ok_new_rel:light_ok:missing:ok:create"
  "tag_mismatch:light_bad:missing:fail:nocreate"
  "annot_mismatch:annot_bad:missing:fail:nocreate"
  "tag_err500:err500:missing:fail:noref"
  "rel_err500:light_ok:err500:fail:nocreate"
  "rel_draft:light_ok:draft:fail:nodl"
  "rel_no_asset:light_ok:no_asset:fail:nodl"
  "rel_starter:light_ok:starter:fail:nodl"
  "rel_dup:light_ok:dup:fail:nodl"
  "rel_bad_bytes:light_ok:bad_bytes:fail:nocreate"
)
for row in "${cases[@]}"; do
  IFS=: read -r name tm rm want check <<< "$row"
  log="$dir/log-$name"; : > "$log"
  rc=0
  GH_LOG="$log" TAG_MODE="$tm" REL_MODE="$rm" \
    bash -c '. "$1"; shift; tag_and_release_checksums "$@"' _ "$lib" \
    example/repo bsed 0.1.0 "$GOOD_SHA" "$GOOD_SUMS" "$good_digest" \
    >"$dir/out-$name" 2>&1 || rc=$?
  if [ "$want" = ok ] && [ "$rc" -ne 0 ]; then cat "$dir/out-$name" >&2; echo "FAIL $name rc=$rc" >&2; exit 1; fi
  if [ "$want" = fail ] && [ "$rc" -eq 0 ]; then echo "FAIL $name expected non-zero" >&2; exit 1; fi
  case "$check" in
    tagcreate)
      if ! grep -qF "git/refs -f ref=refs/tags/bsed-v0.1.0 -f sha=$GOOD_SHA" "$log"; then echo "FAIL $name missing tag create" >&2; exit 1; fi
      if ! grep -qF 'release create bsed-v0.1.0' "$log" || ! grep -qF -- '--verify-tag' "$log" || ! grep -qF -- '--latest=false' "$log"; then echo "FAIL $name missing release create flags" >&2; exit 1; fi ;;
    create)
      if grep -qF 'git/refs' "$log"; then echo "FAIL $name unexpected tag create" >&2; exit 1; fi
      if ! grep -qF 'release create bsed-v0.1.0' "$log" || ! grep -qF -- '--verify-tag' "$log" || ! grep -qF -- '--latest=false' "$log"; then echo "FAIL $name missing release create flags" >&2; exit 1; fi ;;
    nocreate)
      if grep -qF 'release create' "$log"; then echo "FAIL $name unexpected release create" >&2; exit 1; fi ;;
    nodl)
      if grep -qF 'release download' "$log" || grep -qF 'release create' "$log"; then echo "FAIL $name unexpected download/create" >&2; exit 1; fi ;;
    noref)
      if grep -qF 'git/refs' "$log" || grep -qF 'release create' "$log"; then echo "FAIL $name unexpected ref/create" >&2; exit 1; fi ;;
  esac
done
# Local artifact digest mismatch must fail closed before calling gh.
: > "$dir/log-badlocal"
if GH_LOG="$dir/log-badlocal" TAG_MODE=missing REL_MODE=missing \
    tag_and_release_checksums example/repo bsed 0.1.0 "$GOOD_SHA" "$GOOD_SUMS" "$bad_digest" >/dev/null 2>&1; then
  echo "FAIL bad_local expected non-zero" >&2; exit 1
fi
if [ -s "$dir/log-badlocal" ]; then echo "FAIL bad_local called gh" >&2; exit 1; fi
TRRUN
    run_ok "tag_and_release_checksums handles fresh, retry, and fail-closed cases (14/14)" bash "$tr_dir/run.sh" "$rel_lib" "$tr_dir"
    if [ -f "$rel_yml" ]; then
        assert_ok "release-tool.yml delegates tag/release checksums to tag_and_release_checksums" grep -q 'tag_and_release_checksums ' "$rel_yml"
    fi
fi

printf '\n'
if [ "$fail" -gt 0 ]; then
    printf 'stage-compiler-share-test: FAILED: %s of %s check(s) failed\n' "$fail" "$total"
    exit 1
fi
printf 'stage-compiler-share-test: ok: %s check(s)\n' "$total"
