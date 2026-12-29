# tools/release-tarball-lib.sh — the steps tools/build-linux-tarballs.sh and
# tools/build-macos-tarball.sh share. Source it after setting rt_prog; POSIX sh.
#
#   rt_prog=build-macos-tarball
#   . "$(dirname "$0")/release-tarball-lib.sh"
#   rt_args "$@"        # [--channel c] [--app d] tool version blood out, root, app, pkg, entry; cds to the repo root
#   rt_need tar "install tar"
#   rt_outdir           # makes $out absolute
#   rt_workdir db logs stage
#   rt_load "$db" "$log" macos-arm64
#   rt_notices          # unicode_notice, third_party_notices, license
#   rt_gate 1 "the macOS asset" "$tarfile"
#   rt_resolve_lld "$clang" "$clang_major"               # sets lld, lld_version
#   rt_build_x86_64_v3_isa_note "$clang" "$dir" "$log"   # sets isa_obj, isa_lds

usage() {
    awk 'NR == 1 { next } /^#/ { sub(/^# ?/, ""); print; next } { exit }' "$0"
}

die() {
    printf '%s: %s\n' "$rt_prog" "$*" >&2
    keep=1
    exit 2
}

rt_need() { # command, install hint
    command -v "$1" >/dev/null 2>&1 || die "missing $1; $2"
}

rt_args() {
    channel=stable
    app=
    while [ $# -gt 0 ]; do
        case $1 in
            -h | --help)
                usage
                exit 0
                ;;
            --channel)
                [ $# -ge 2 ] || die "--channel needs a value: dev or stable"
                channel=$2
                shift 2
                ;;
            --app)
                [ $# -ge 2 ] && [ -n "$2" ] || die "--app needs a non-empty app directory name under apps/"
                app=$2
                shift 2
                ;;
            --)
                shift
                break
                ;;
            -*)
                die "unknown option: '$1'"
                ;;
            *)
                break
                ;;
        esac
    done
    [ $# -eq 4 ] || {
        usage >&2
        exit 2
    }

    tool=$1
    version=$2
    blood=$3
    out=$4
    [ -n "$app" ] || app=$tool

    case $tool in
        '' | *[!a-z0-9-]*) die "the tool name must be lower-case letters, digits and dashes: '$tool'" ;;
        -* | *-) die "the tool name must not begin or end with a dash: '$tool'" ;;
    esac
    case $app in
        '' | *[!a-z0-9-]*) die "the app name must be lower-case letters, digits and dashes: '$app'" ;;
        -* | *-) die "the app name must not begin or end with a dash: '$app'" ;;
    esac
    case $version in
        '' | *[!0-9A-Za-z.+~-]*) die "the version must look like 0.1.0: '$version'" ;;
    esac

    root=$(CDPATH= cd "$(dirname "$0")/.." && pwd) || die "cannot locate the repository root"
    cd "$root" || die "cannot enter $root"

    pkg=apps/$app/package.blood
    [ -f "$pkg" ] || die "no such app: $pkg (apps/<app>/package.blood is the app's manifest)"
    for _rt_req in tools/build-bdev.sh apps/bdev/package.blood pkg/binfmt/package.blood pkg/tar/package.blood; do
        [ -f "$_rt_req" ] || die "$_rt_req is missing"
    done
    [ -f tools/release-readme.sh ] || die "tools/release-readme.sh is missing"
    # Render one README up front, so a bad channel or registry row fails before any build does;
    # tools/release-readme.sh owns those rules and names the fault on stderr.
    sh tools/release-readme.sh --channel "$channel" macos "$tool" "$version" "$tool.tar.gz" \
        >/dev/null || die "tools/release-readme.sh cannot render $tool's README for channel '$channel'"

    entry=$(awk '
        /^[[:space:]]*\/\// { next }
        !match($0, /(^|[,{[:space:]])entry[[:space:]]*:/) { next }
        {
            s = substr($0, RSTART + RLENGTH)
            if (!match(s, /"[^"]*"/)) next
            print substr(s, RSTART + 1, RLENGTH - 2)
            exit
        }
    ' "$pkg") || die "cannot read $pkg"
    [ -n "$entry" ] || die "$pkg has no entry: \"<def>\" line"
    printf '%s\n' "$entry" | grep -Eq '^[a-z_][a-z0-9_]*(\.[a-z_][a-z0-9_]*)+$' ||
        die "$pkg has a malformed entry def: '$entry' (expected a.b or apps.a.main)"

    case $blood in
        */*) case $blood in /*) ;; *) blood=$root/$blood ;; esac ;;
        *)
            found=$(command -v "$blood" 2>/dev/null) || die "no blood compiler named '$blood' on PATH"
            blood=$found
            ;;
    esac
    [ -x "$blood" ] || die "the blood compiler is not executable: $blood"
}

rt_outdir() {
    mkdir -p "$out" || die "cannot create $out"
    out=$(CDPATH= cd "$out" && pwd) || die "cannot enter $out"
}

rt_workdir() { # subdirectories to create under $work
    work=
    keep=${BLOOD_KEEP_WORK:-0}
    _rt_cleaned=0
    trap rt_cleanup EXIT
    trap 'exit 129' HUP
    trap 'exit 130' INT
    trap 'exit 143' TERM
    work=$(mktemp -d "${TMPDIR:-/tmp}/build-$tool.XXXXXX") || die "cannot create a temporary directory"
    for d in "$@"; do
        mkdir -p "$work/$d"
    done
}

rt_cleanup() {
    trap '' HUP INT TERM
    trap - EXIT
    [ "${_rt_cleaned:-0}" = 0 ] || return 0
    _rt_cleaned=1
    if [ -n "${work:-}" ] && [ "${keep:-0}" = 1 ]; then
        printf '%s: staging kept at %s\n' "$rt_prog" "$work" >&2
    elif [ -n "${work:-}" ]; then
        rm -rf -- "$work"
    fi
}

# Stage-loads the workspace into a database and sets $db, so the pinned seed does not check
# unrelated test files that rely on post-seed compiler fixes (matching seed-load-check).
# BLOOD_SHARED_DB reuses one database across calls and loads it only while it is empty;
# otherwise the caller's own database is loaded.
rt_load() { # database, log, label for failures
    db=$1
    if [ -n "${BLOOD_SHARED_DB:-}" ]; then
        db=$BLOOD_SHARED_DB
        if [ -d "$db" ] && [ -n "$(ls -A "$db" 2>/dev/null)" ]; then
            return 0
        fi
    fi
    mkdir -p "$db"
    if ! "$blood" --db "$db" load --stage-only . > "$2" 2>&1; then
        printf 'FAILED\n'
        tail -n 20 "$2" >&2
        die "blood load failed for $3 (full log: $2)"
    fi
}

rt_notices() {
    if [ -f UNICODE-LICENSE.txt ]; then
        unicode_notice=UNICODE-LICENSE.txt
    else
        die "no UNICODE-LICENSE.txt at the repository root"
    fi

    if [ -f THIRD-PARTY-NOTICES.md ]; then
        third_party_notices=THIRD-PARTY-NOTICES.md
    else
        die "no THIRD-PARTY-NOTICES.md at the repository root"
    fi

    if [ -f LICENSE-APACHE ] && [ -f LICENSE-MIT ]; then
        license=$work/LICENSE
        cat LICENSE-APACHE LICENSE-MIT > "$license"
    elif [ -f LICENSE ]; then
        license=LICENSE
    else
        die "no LICENSE or LICENSE-APACHE + LICENSE-MIT at the repository root"
    fi
}

rt_gate() { # asset count, what the assets are, tarballs...
    count=$1
    what=$2
    shift 2
    # Always build blood-dev from this checkout so an older external binary cannot omit newer checks.
    gate_bdev=$work/blood-dev
    if [ ! -x "$gate_bdev" ]; then
        bdev_log=$work/logs/bdev-build.log
        printf '  blood-dev  building release-check from checkout\n'
        if ! sh "$root/tools/build-bdev.sh" "$blood" "$work/bdev-src" "$work/bdev-db" "$gate_bdev" "$root" > "$bdev_log" 2>&1; then
            tail -n 40 "$bdev_log" >&2
            die "failed to build blood-dev for release-check (log: $bdev_log)"
        fi
    fi
    printf '  gate       blood-dev release-check --strict\n'
    gate_log=$work/logs/gate.log
    status=0
    "$gate_bdev" release-check --strict --name "$tool" "$@" > "$gate_log" 2>&1 || status=$?
    cat "$gate_log"
    [ "$status" -eq 0 ] || die "the release gate rejected $what (log: $gate_log)"
    if grep -q '^skip ' "$gate_log"; then
        die "the release gate skipped a check; --strict must inspect every asset"
    fi
    grep -q "^blood-dev release-check: ok: $count asset(s), 0 check(s) skipped\$" "$gate_log" ||
        die "the release gate did not report $count clean asset(s) for $what (log: $gate_log)"
}
# Resolve an ld.lld matching $1 (clang) and $2 (clang_major, may be empty) via Clang's own
# -print-prog-name= so an off-PATH InstalledDir is searched before PATH. Sets `lld` (absolute
# executable path) and `lld_version` (first line of --version). Rejects an ld.lld whose major
# version cannot be read or is older than clang_major so ThinLTO bitcode never hits an older LLD.
rt_resolve_lld() { # clang, clang_major
    _rt_clang=$1
    _rt_cmaj=$2
    lld=
    _rt_names=ld.lld
    if [ -n "$_rt_cmaj" ]; then
        _rt_names="ld.lld-$_rt_cmaj ld.lld"
    fi
    for _rt_name in $_rt_names; do
        _rt_cand=$("$_rt_clang" -print-prog-name="$_rt_name" 2>/dev/null || true)
        case $_rt_cand in
            */*)
                if [ -f "$_rt_cand" ] && [ -x "$_rt_cand" ]; then
                    lld=$_rt_cand
                    break
                fi
                ;;
        esac
    done
    [ -n "$lld" ] || die "missing ld.lld; install lld"
    case $lld in
        /*) ;;
        *) lld=$(CDPATH='' cd "$(dirname "$lld")" && pwd)/$(basename "$lld") ;;
    esac
    [ -f "$lld" ] && [ -x "$lld" ] || die "ld.lld is not executable: $lld"
    lld_version=$("$lld" --version 2>/dev/null | head -n 1 || true)
    case $_rt_cmaj in
        '' | *[!0-9]*) ;;
        *)
            _rt_lmaj=$(printf '%s\n' "$lld_version" | sed -n 's/.*LLD \([0-9][0-9]*\).*/\1/p' | head -n 1)
            [ -n "$_rt_lmaj" ] || die "cannot read the ld.lld major version from: $lld_version"
            if [ "$_rt_lmaj" -lt "$_rt_cmaj" ]; then
                die "ld.lld at $lld is major $_rt_lmaj ($lld_version), older than clang $_rt_cmaj"
            fi
            ;;
    esac
}

# ld.lld ignores -z x86-64-v3 and drops GNU_PROPERTY_X86_ISA_1_NEEDED from input
# .note.gnu.property sections. Place the note in a custom input section and map it into the
# output .note.gnu.property via INSERT AFTER so ld.lld emits both PT_GNU_PROPERTY and PT_NOTE
# on executable links. Sets `isa_obj` and `isa_lds`.
rt_build_x86_64_v3_isa_note() { # clang, out_dir, log_file
    _rt_clang=$1
    _rt_dir=$2
    _rt_log=$3
    _rt_src=$_rt_dir/isa-x86-64-v3.S
    isa_obj=$_rt_dir/isa-x86-64-v3.o
    isa_lds=$_rt_dir/isa-x86-64-v3.lds
    cat > "$_rt_src" <<'ISA_ASM' || die "cannot write x86-64-v3 property note assembly"
.section .note.blood.isa,"a",@note
.p2align 3
.long 4          /* n_namesz: "GNU\0" */
.long 16         /* n_descsz: one 8-byte-padded GNU property */
.long 5          /* NT_GNU_PROPERTY_TYPE_0 */
.asciz "GNU"
.long 0xc0008002 /* GNU_PROPERTY_X86_ISA_1_NEEDED */
.long 4          /* pr_datasz */
.long 0x4        /* GNU_PROPERTY_X86_ISA_1_V3 */
.long 0          /* 8-byte alignment padding */
.section .note.GNU-stack,"",@progbits
ISA_ASM
    if ! "$_rt_clang" --target=x86_64-unknown-linux-gnu -c "$_rt_src" -o "$isa_obj" \
        > "$_rt_log" 2>&1; then
        cat "$_rt_log" >&2
        die "cannot assemble x86-64-v3 GNU property note"
    fi
    cat > "$isa_lds" <<'ISA_LDS' || die "cannot write x86-64-v3 property note linker script"
SECTIONS {
  .note.gnu.property : ALIGN(8) { KEEP(*(.note.blood.isa)) }
} INSERT AFTER .note.ABI-tag;
ISA_LDS
}
