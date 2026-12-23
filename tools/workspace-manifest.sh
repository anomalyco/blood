# shellcheck shell=sh
# tools/workspace-manifest.sh — shared POSIX helper matching `blood.is_workspace_manifest_text`
# (`compiler/syntax/parse/lex.blood`) and `PKG_MANIFEST_MAX_BYTES` (`16_777_216`): classifies
# whether a bounded (<= 16 MiB), NUL-free, strict RFC 3629 UTF-8 stream or regular file opens
# with a `Workspace {` or `.Workspace {` manifest constructor after optional UTF-8 BOM, `#!`
# shebang, ASCII whitespace (space, TAB, LF, VT, FF, CR), and `//` / `///` comment lines.
#
# Sourced by `tools/lint-ratchet.sh` and `tools/ci-select-compiler-tests.sh`.

workspace_manifest_bom=$(printf '\357\273\277')
# Keep escape sequences unexpanded so awk decodes them via `-v ws=...`; macOS /usr/bin/awk
# rejects a literal newline inside a `-v` assignment.
workspace_manifest_ws=' \t\n\013\014\r'
workspace_manifest_max_bytes=16777216

# Shared AWK UTF-8 / prefix / trivia / head classifier reused by `is_workspace_manifest_stream`
# and `tools/lint-ratchet.sh`'s `manifest-loaded.awk`.
workspace_manifest_prefix_awk='
BEGIN {
    for (wm_o = 1; wm_o < 256; wm_o++) {
        wm_ord[sprintf("%c", wm_o)] = wm_o
    }
}

function wm_is_cont(b) {
    return b >= 128 && b <= 191
}

function wm_valid_utf8(buf,    len, i, b0, b1, b2, b3) {
    len = length(buf)
    i = 1
    while (i <= len) {
        b0 = wm_ord[substr(buf, i, 1)] + 0
        if (b0 >= 1 && b0 <= 127) {
            i++
        } else if (b0 >= 194 && b0 <= 223) {
            if (i + 1 > len) return 0
            b1 = wm_ord[substr(buf, i + 1, 1)] + 0
            if (!wm_is_cont(b1)) return 0
            i += 2
        } else if (b0 == 224) {
            if (i + 2 > len) return 0
            b1 = wm_ord[substr(buf, i + 1, 1)] + 0
            b2 = wm_ord[substr(buf, i + 2, 1)] + 0
            if (b1 < 160 || b1 > 191 || !wm_is_cont(b2)) return 0
            i += 3
        } else if ((b0 >= 225 && b0 <= 236) || b0 == 238 || b0 == 239) {
            if (i + 2 > len) return 0
            b1 = wm_ord[substr(buf, i + 1, 1)] + 0
            b2 = wm_ord[substr(buf, i + 2, 1)] + 0
            if (!wm_is_cont(b1) || !wm_is_cont(b2)) return 0
            i += 3
        } else if (b0 == 237) {
            if (i + 2 > len) return 0
            b1 = wm_ord[substr(buf, i + 1, 1)] + 0
            b2 = wm_ord[substr(buf, i + 2, 1)] + 0
            if (b1 < 128 || b1 > 159 || !wm_is_cont(b2)) return 0
            i += 3
        } else if (b0 == 240) {
            if (i + 3 > len) return 0
            b1 = wm_ord[substr(buf, i + 1, 1)] + 0
            b2 = wm_ord[substr(buf, i + 2, 1)] + 0
            b3 = wm_ord[substr(buf, i + 3, 1)] + 0
            if (b1 < 144 || b1 > 191 || !wm_is_cont(b2) || !wm_is_cont(b3)) return 0
            i += 4
        } else if (b0 >= 241 && b0 <= 243) {
            if (i + 3 > len) return 0
            b1 = wm_ord[substr(buf, i + 1, 1)] + 0
            b2 = wm_ord[substr(buf, i + 2, 1)] + 0
            b3 = wm_ord[substr(buf, i + 3, 1)] + 0
            if (!wm_is_cont(b1) || !wm_is_cont(b2) || !wm_is_cont(b3)) return 0
            i += 4
        } else if (b0 == 244) {
            if (i + 3 > len) return 0
            b1 = wm_ord[substr(buf, i + 1, 1)] + 0
            b2 = wm_ord[substr(buf, i + 2, 1)] + 0
            b3 = wm_ord[substr(buf, i + 3, 1)] + 0
            if (b1 < 128 || b1 > 143 || !wm_is_cont(b2) || !wm_is_cont(b3)) return 0
            i += 4
        } else {
            return 0
        }
    }
    return 1
}

function wm_skip_trivia(buf, len, i,    c, ch) {
    while (i <= len) {
        c = substr(buf, i, 1)
        if (index(ws, c) > 0) {
            i++
            continue
        }
        if (c == "/" && i < len && substr(buf, i + 1, 1) == "/") {
            i += 2
            while (i <= len) {
                ch = substr(buf, i, 1)
                if (ch == "\n" || ch == "\r") { i++; break }
                i++
            }
            continue
        }
        break
    }
    return i
}

function wm_strip_prefix(buf,    len, i, ch) {
    if (bom != "" && substr(buf, 1, length(bom)) == bom) {
        buf = substr(buf, length(bom) + 1)
    }
    len = length(buf)
    i = 1
    if (i + 1 <= len && substr(buf, i, 2) == "#!") {
        i += 2
        while (i <= len) {
            ch = substr(buf, i, 1)
            if (ch == "\n" || ch == "\r") { i++; break }
            i++
        }
        buf = substr(buf, i)
    }
    return buf
}

function wm_has_workspace_head(buf,    body, len, i) {
    body = wm_strip_prefix(buf)
    len = length(body)
    i = wm_skip_trivia(body, len, 1)
    if (i <= len && substr(body, i, 1) == ".") {
        i = wm_skip_trivia(body, len, i + 1)
    }
    if (substr(body, i, 9) != "Workspace") return 0
    i += 9
    if (i <= len && substr(body, i, 1) ~ /[A-Za-z0-9_]/) return 0
    i = wm_skip_trivia(body, len, i)
    return (i <= len && substr(body, i, 1) == "{")
}
'

# Returns 0 if any parent directory component of relative path REL under DIR is a symlink.
has_symlink_parent_under() {
    _hsp_dir=$1
    _hsp_rel=$2
    _hsp_cur=''
    _hsp_rest=${_hsp_rel%/*}
    [ "$_hsp_rest" != "$_hsp_rel" ] || return 1
    while [ -n "$_hsp_rest" ]; do
        case $_hsp_rest in
            */*)
                _hsp_seg=${_hsp_rest%%/*}
                _hsp_rest=${_hsp_rest#*/}
                ;;
            *)
                _hsp_seg=$_hsp_rest
                _hsp_rest=''
                ;;
        esac
        [ -n "$_hsp_seg" ] && [ "$_hsp_seg" != "." ] || continue
        _hsp_cur=${_hsp_cur:+"$_hsp_cur/"}$_hsp_seg
        if [ -L "$_hsp_dir/$_hsp_cur" ]; then
            return 0
        fi
    done
    return 1
}

is_workspace_manifest_stream() {
    _wm_tmp=$(mktemp "${TMPDIR:-/tmp}/blood-ws-manifest.XXXXXX") || return 1
    _wm_rc=1
    _wm_limit=$((workspace_manifest_max_bytes + 1))
    if head -c "$_wm_limit" > "$_wm_tmp" 2>/dev/null; then
        _wm_n=$(wc -c < "$_wm_tmp" | tr -d ' \t\n')
        if [ "$_wm_n" -le "$workspace_manifest_max_bytes" ]; then
            _wm_no_nul=$(LC_ALL=C tr -d '\000' < "$_wm_tmp" | wc -c | tr -d ' \t\n')
            if [ "$_wm_no_nul" -eq "$_wm_n" ]; then
                if LC_ALL=C awk -v bom="$workspace_manifest_bom" -v ws="$workspace_manifest_ws" "
$workspace_manifest_prefix_awk
{ buf = buf \$0 \"\\n\" }
END {
    if (wm_valid_utf8(buf) && wm_has_workspace_head(buf)) exit 0
    exit 1
}
" < "$_wm_tmp"; then
                    _wm_rc=0
                fi
            fi
        fi
    fi
    rm -f "$_wm_tmp"
    return "$_wm_rc"
}

is_regular_workspace_manifest() {
    [ ! -L "$1" ] && [ -f "$1" ] && is_workspace_manifest_stream < "$1"
}
