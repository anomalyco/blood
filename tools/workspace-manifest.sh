#!/bin/sh
# tools/workspace-manifest.sh — shared POSIX helper matching `blood.is_workspace_manifest_text`
# (`compiler/syntax/parse/lex.blood`): classifies whether a stream or regular file opens with a
# `Workspace {` or `.Workspace {` manifest constructor after optional UTF-8 BOM, `#!` shebang,
# ASCII whitespace (space, TAB, LF, VT, FF, CR), and `//` / `///` comment lines.
#
# Sourced by `tools/lint-ratchet.sh` and `tools/ci-select-compiler-tests.sh`.

workspace_manifest_bom=$(printf '\357\273\277')
# Keep escape sequences unexpanded so awk decodes them via `-v ws=...`; macOS /usr/bin/awk
# rejects a literal newline inside a `-v` assignment.
workspace_manifest_ws=' \t\n\013\014\r'

is_workspace_manifest_stream() {
    awk -v bom="$workspace_manifest_bom" -v ws="$workspace_manifest_ws" '
        function skip_trivia(buf, len, i,    c, ch) {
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
        { buf = buf $0 "\n" }
        END {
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
            }
            i = skip_trivia(buf, len, i)
            if (i <= len && substr(buf, i, 1) == ".") {
                i = skip_trivia(buf, len, i + 1)
            }
            if (substr(buf, i, 9) != "Workspace") exit 1
            i += 9
            if (i <= len && substr(buf, i, 1) ~ /[A-Za-z0-9_]/) exit 1
            i = skip_trivia(buf, len, i)
            if (i <= len && substr(buf, i, 1) == "{") exit 0
            exit 1
        }
    '
}

is_regular_workspace_manifest() {
    [ -f "$1" ] && [ ! -L "$1" ] && is_workspace_manifest_stream < "$1"
}
