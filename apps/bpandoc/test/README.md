# bpandoc upstream differential compatibility tests

`compat_tests.blood` is a native Blood differential harness comparing a built `bpandoc`
binary against upstream Pandoc (the 3.15 arm64 binary was used for the recorded baseline).
It has no shell/Python runner and no stored golden outputs: each case runs both binaries live
with identical argv, stdin bytes, fixture files, working directory shape, and a controlled
environment, then compares:

- exit status (exit code, signal, timeout/spawn failure),
- exact stdout bytes,
- exact output-file bytes and presence for `-o` / `--output` cases.

stderr is recorded only as diagnostic detail (Pandoc prints warnings on deprecated format
aliases); it is not part of the pass/fail comparison. Every case runs each side in its own fresh
temporary directory with `HOME` and `TMPDIR` redirected there, so file outputs and user
configuration cannot leak between the tool and the oracle or between cases.

## Run

```sh
TC=/path/to/blood-toolchain/v0.0.18/blood
PANDOC=/path/to/pandoc-3.15-arm64/bin/pandoc
BPANDOC=/path/to/built/bpandoc
DB=/tmp/bpandoc-compat-db
REPORT=/tmp/bpandoc-compat-report.tsv

BPANDOC_COMPAT_TOOL="$BPANDOC" \
BPANDOC_COMPAT_ORACLE="$PANDOC" \
BPANDOC_COMPAT_REPORT="$REPORT" \
  "$TC" --db "$DB" test apps/bpandoc/test/compat_tests.blood --show-output
```

Configuration environment variables:

| Variable | Meaning |
|---|---|
| `BPANDOC_COMPAT_TOOL` | explicit bpandoc executable to test (required to enable the differential test; absolute path, relative path, or bare name resolved on `PATH`) |
| `BPANDOC_COMPAT_ORACLE` | explicit upstream Pandoc executable (required for the self-check and differential tests; absolute path, relative path, or bare name resolved on `PATH`) |
| `BPANDOC_COMPAT_REPORT` | write the full 88-case original tab-separated report here (also printed with `--show-output`) |
| `BPANDOC_COMPAT_INCLUDE_REPORT` | write the separate 19-case include-suite tab-separated report here (also printed with `--show-output`) |
| `BPANDOC_COMPAT_FILTER` | run only cases whose id or category contains this substring (applies to whichever compat suite is selected) |

There is no PATH fallback: the self-check runs only when `BPANDOC_COMPAT_ORACLE` is explicitly
set, and the differential test runs only when both `BPANDOC_COMPAT_TOOL` and
`BPANDOC_COMPAT_ORACLE` are explicitly set. Otherwise the test prints `SKIP: ...` and returns, so
ordinary targeted `blood test apps/bpandoc/` runs are not dependent on a `bpandoc` or `pandoc`
being on `PATH`. The differential test fails with a nonzero test verdict whenever any selected
case mismatches; it never treats a mismatch as a pass or skip.

The harness has three test blocks:

- `bpandoc compat harness golden self-check (oracle vs oracle)` runs the full original 88-case
  corpus with the oracle on both sides and requires every case to pass exactly; this validates
  fixture determinism, stdin delivery, file staging and output capture.
- `bpandoc differential compatibility against pandoc` runs the configured tool against the
  oracle on the unchanged original 88-case corpus and prints/writes the per-case report plus
  per-category totals.
- `bpandoc include differential compatibility against pandoc` runs the separate 19-case
  include suite against the oracle and writes `BPANDOC_COMPAT_INCLUDE_REPORT` (when set).

Run one block with `-k self-check`, `-k differential` or `-k include differential`; combine
with `BPANDOC_COMPAT_FILTER=markdown` etc. to narrow a suite. The original 88-corpus fixtures
and cases stay separate from the extra include fixtures/cases, so both suites report their own
totals and the original suite is never rebaselined.

## Corpus (88 cases)

Fixtures are embedded in `compat_tests.blood` as native Blood raw strings and written into each
case workspace. Categories:

- `cli` (23): stdin/stdout defaults and `-f`/`-t`/`--from`/`--to` explicit formats,
  `html5`/`html4`/`commonmark`/`markdown_strict`/`markdown_github`/`gfm`/smart variants,
  `-o -`, empty input, standalone/metadata, `--wrap=none`, `--columns=30`,
  `--shift-heading-level-by=1`, `--list-input-formats`, `--list-output-formats`.
- `files` (13): inferred input/output extensions, `.markdown`, multiple input files,
  `-o out.html/out.json/out.md/out.tex/out.txt`, `--output=...`, HTML/JSON input files.
- `markdown` (22): headings (ATX + setext), emphasis/strong/strikeout, links/images/autolinks,
  blockquotes, nested/ordered lists, inline/fenced/indented code, default syntax highlighting and
  `--syntax-highlighting=none`, pipe tables, footnotes, MathML math, raw HTML, smart punctuation,
  Unicode, escapes/entities, GFM task lists, YAML frontmatter, rich full-document conversion to
  HTML/plain/JSON/Markdown.
- `json` (4): Pandoc JSON AST input to Markdown/HTML/plain and canonical JSON output.
- `html` (4): full HTML document and fragment to Markdown/plain, HTML roundtrip.
- `plain` (1): default 72-column wrap (with `--wrap=none` and `--columns=30` in `cli`).
- `breadth` (9): formats/options outside the old small IR: CommonMark writer, LaTeX/RTF/man
  writers, RST/LaTeX/Org readers, `--citeproc --bibliography`, `--lua-filter`.
- `errors` (12): unknown option, unknown input/output formats (including `-f md` rejection and
  `-t tex`), missing option values, missing file, malformed JSON, missing Lua filter and
  bibliography. Pandoc's distinct nonzero exit codes (6, 21, 22, 64, 83, 99, 1) are compared
  exactly.

`--help` and `--version` are intentionally not byte-compared because program identity and
Pandoc version text are tool-specific; the report records each binary's version first line.

## Baseline observation

With Pandoc 3.15 as oracle, the oracle-vs-oracle self-check matches `88/88` cases and the prior
file-only `bpandoc 0.1.0` binary matches `0/88` cases (cli 0/23, files 0/13, markdown 0/22,
json 0/4, html 0/4, plain 0/1, breadth 0/9, errors 0/12). The per-case report records every
mismatch's exit codes, stdout lengths/diff offset, artifact lengths/presence, and first stderr
lines; it is the entry point for checking progress after integration.

## Separate include corpus (19 cases)

The include feature adds 19 cases in their own fixtures/catalog and test block, leaving the
original 88-case corpus above unchanged. They cover `-H`/`--include-in-header`,
`-B`/`--include-before-body`, `-A`/`--include-after-body`, repeated ordering, raw
normalization (multiline/blank/empty/no-final-newline), standalone forcing, custom templates,
HTML/LaTeX/RST/Org/Typst/Reveal.js/DocBook/Textile boundaries, metadata fallback and CLI
override, missing-file errors, long options, and explicit include lookup under
`--sandbox`/`--resource-path`. Run it independently:

```sh
BPANDOC_COMPAT_TOOL="$BPANDOC" BPANDOC_COMPAT_ORACLE="$PANDOC" \
BPANDOC_COMPAT_INCLUDE_REPORT="/tmp/bpandoc-compat-include-report.tsv" \
  "$TC" --db "$DB" test apps/bpandoc/test/compat_tests.blood \
  -k "include differential compatibility" --show-output
```

The suite fails unless all 19 extra cases run and match exactly.


## Upstream Pandoc 3.15 command-test harness

`upstream_tests.blood` is an opt-in native Blood runner over upstream Pandoc's own
`test/command/*.md` command tests. It does not vendor upstream test files: fetch the official
`3.15` tag into a temporary directory outside the repository and point the runner at its
`test/command` directory.

```sh
UPSTREAM=/tmp/pandoc-3.15
git clone --depth 1 --branch 3.15 --single-branch --filter=blob:none --sparse \
  https://github.com/jgm/pandoc.git "$UPSTREAM"
(cd "$UPSTREAM" && git sparse-checkout set test/command)
UPSTREAM_REV=$(git -C "$UPSTREAM" rev-parse HEAD)

TC=/path/to/blood-toolchain/v0.0.18/blood
PANDOC=/path/to/pandoc-3.15-arm64/bin/pandoc
BPANDOC=/path/to/built/bpandoc
DB=/tmp/bpandoc-upstream-db
REPORT=/tmp/bpandoc-upstream-report.tsv

BPANDOC_UPSTREAM_COMMAND_DIR="$UPSTREAM/test/command" \
BPANDOC_COMPAT_TOOL="$BPANDOC" \
BPANDOC_COMPAT_ORACLE="$PANDOC" \
BPANDOC_UPSTREAM_REVISION="$UPSTREAM_REV" \
BPANDOC_UPSTREAM_REPORT="$REPORT" \
  "$TC" --db "$DB" test apps/bpandoc/test/upstream_tests.blood --timeout 300 --show-output
```

Recorded tag revision: `b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9` (`3.15`). The runner is
opt-in: without `BPANDOC_UPSTREAM_COMMAND_DIR`, `BPANDOC_COMPAT_TOOL` and
`BPANDOC_COMPAT_ORACLE` it prints `SKIP: ...` and returns, so ordinary targeted app tests do
not depend on a fetched upstream checkout or `PATH` binaries. `BPANDOC_UPSTREAM_FILTER`
narrows eligible cases by file/id substring. Use `--timeout 300` for full runs because the
expanded suite is large.

For each fenced upstream command block it parses the `% pandoc ...` line into argv directly
(no shell), handles command continuations and quoted/escaped arguments, extracts stdin up to
`^D`, and compares exact stdout bytes and exit status of the local bpandoc binary against the
Pandoc 3.15 oracle in fresh empty temporary directories with `HOME`/`TMPDIR` redirected.
The parser validates short option clusters (for example `-pstnative` = `-p -s -t native` and
`-iNtslidy` = `-i -N -t slidy`), attached/separate/equals values, case-insensitive booleans in
the extended group (`--standalone=FALSE`), quoted escapes, and default Markdown/HTML formats
when `-f`/`-t` are absent. The oracle conversion invocation always receives
`--sandbox`; commands cannot invoke shells, arbitrary executables, Lua/custom readers, PDF
engines, filters, file paths or external tools.

### Groups and opt-in switches

The four report groups have stable IDs `file.md#block`; enabling a group does not rename or
move cases in the other groups:

- **baseline** (500 fixed cases): eligible without switches; strict existing allowlist.
- **native** (502 cases): `-t native` output cases, opt-in via
  `BPANDOC_UPSTREAM_ENABLE_NATIVE=1` (off by default; native input format remains excluded
  from this group and is handled by the extended group when enabled).
- **extended** (opt-in third group): opt-in via `BPANDOC_UPSTREAM_ENABLE_EXTENDED=1`;
  additional safe, file-free stdin command tests that use known Pandoc 3.15 formats,
  extensions or options regardless of whether bpandoc currently supports them. The extended
  group is independent of the native switch; native output cases already governed by the
  native switch remain in the native group.
- **controlled** (opt-in fourth group): opt-in via `BPANDOC_UPSTREAM_ENABLE_CONTROLLED=1`;
  promotes safe cases still excluded by the active baseline/native/extended groups from the
  citation, explicit template/metadata-file/abbreviations/include-header and file-argument
  categories by staging validated bounded fixture copies under `command/` into each side
  temporary directory. It is independent of the native and extended switches (with all three
  on it draws from the 225 residual exclusions), appends `GROUP=controlled` rows after the
  original groups, and leaves every existing group, ID, result and report row unchanged when
  the switch is off.

```sh
# baseline + native (existing 1002 eligible set)
BPANDOC_UPSTREAM_ENABLE_NATIVE=1 \
BPANDOC_UPSTREAM_COMMAND_DIR="$UPSTREAM/test/command" \
BPANDOC_COMPAT_TOOL="$BPANDOC" BPANDOC_COMPAT_ORACLE="$PANDOC" \
BPANDOC_UPSTREAM_REPORT="$REPORT" \
  "$TC" --db "$DB" test apps/bpandoc/test/upstream_tests.blood --timeout 300 --show-output

# baseline + native + opt-in extended group
BPANDOC_UPSTREAM_ENABLE_NATIVE=1 BPANDOC_UPSTREAM_ENABLE_EXTENDED=1 \
BPANDOC_UPSTREAM_COMMAND_DIR="$UPSTREAM/test/command" \
BPANDOC_COMPAT_TOOL="$BPANDOC" BPANDOC_COMPAT_ORACLE="$PANDOC" \
BPANDOC_UPSTREAM_REPORT="$REPORT" \
  "$TC" --db "$DB" test apps/bpandoc/test/upstream_tests.blood --timeout 300 --show-output

# baseline + native + extended + opt-in controlled fixture-backed group
BPANDOC_UPSTREAM_ENABLE_NATIVE=1 BPANDOC_UPSTREAM_ENABLE_EXTENDED=1 BPANDOC_UPSTREAM_ENABLE_CONTROLLED=1 \
BPANDOC_UPSTREAM_COMMAND_DIR="$UPSTREAM/test/command" \
BPANDOC_COMPAT_TOOL="$BPANDOC" BPANDOC_COMPAT_ORACLE="$PANDOC" \
BPANDOC_UPSTREAM_REPORT="$REPORT" \
  "$TC" --db "$DB" test apps/bpandoc/test/upstream_tests.blood --timeout 300 --show-output

# oracle self-comparison on the full extended safe set (tool and oracle both Pandoc)
BPANDOC_UPSTREAM_ENABLE_NATIVE=1 BPANDOC_UPSTREAM_ENABLE_EXTENDED=1 \
BPANDOC_UPSTREAM_COMMAND_DIR="$UPSTREAM/test/command" \
BPANDOC_COMPAT_TOOL="$PANDOC" BPANDOC_COMPAT_ORACLE="$PANDOC" \
BPANDOC_UPSTREAM_REPORT="$REPORT" \
  "$TC" --db "$DB" test apps/bpandoc/test/upstream_tests.blood --timeout 300 --show-output
```

### Extended safety rules and validation

The extended group keeps strict fixed candidate lists and an allowlist, not shell parsing:

- **Known Pandoc format candidates:** fixed Pandoc 3.15 input (52) and output (77) base
  format lists; format specs may append only `+EXT`/`-EXT` chains whose extension names
  match the fixed known extension set (90 names from all 3.15 formats plus the known `lhs`
  alias), with strict ASCII grammar. Unknown formats, unknown extensions, custom/Lua reader
  names and malformed specs are excluded (`unsupported-format`).
- **Unsafe/binary formats excluded:** binary/asset formats (`binary-format`): input
  `docx`, `epub`, `odt`, `xlsx`, `pptx`; output `docx`, `epub`, `epub2`,
  `epub3`, `odt`, `pptx`, `pdf`, `chunkedhtml`. ODT is supported by the CLI as a native
  typed reader/writer but remains excluded from this safe extended group as a binary format.
- **Never allowed in the extended group:** shell operators/redirection/expansion; filters
  (`-F`, `--filter`, `-L`, `--lua-filter`); citation/bibliography options (`-C`, `--citeproc`,
  `--bibliography`, `--csl`, `--citation-abbreviations`, `--natbib`, `--biblatex`);
  PDF engines (`--pdf-engine`, `--pdf-engine-opt`, reason `unsafe-option`); file/path
  options (templates, defaults, metadata-file, data-dir, reference-doc, resource-path,
  extract-media, embed/self-contained/link-images, request headers/TLS skip, includes, CSS,
  abbreviations, log, chunk-template, syntax definition, EPUB asset paths, print-default-*);
  file arguments and non-`-` output paths; `--sandbox` in test argv (the oracle wrapper
  prepends `--sandbox` itself; bpandoc's CLI implements ipynb + explicit-include
  `--sandbox`/`--resource-path` tool-level resource policy, but this harness keeps them
  excluded from safe corpus groups). Include directives in stdin are excluded
  (`file-include-directive`), including Org/RST/LaTeX forms and Typst `#include`,
  `#import`/`#read(`/`#json(`/`#csv(`/`#xml(`/`#yaml(`/`#image(`/`#bibliography(`.
- **Safe option allowlist:** known pure flags/values such as TOC/numbering, `--ascii`,
  quiet/verbose, reference links/location, section-divs, math methods/URLs, slide level,
  id/title prefix, markdown headings, caption positions, list tables/listings, strip
  comments, preserve tabs/tab-stop, top-level division, eol, dpi, email obfuscation,
  typst-input key/value, completion shell names, file-scope, known highlight styles,
  syntax-highlighting modes, metadata/variables and `-o -`. Unknown options and invalid
  values are excluded (`unsupported-option`/`unsupported-option-value`). `--sandbox`
  in argv is reserved and rejected.
- **Known unsupported reporting:** extended rows have `known=<class>` prefixed to the
  DETAIL column (`supported`, `reader`, `writer`, `reader+writer`, `option`). The
  summary also reports non-exclusive counts for `extended known-unsupported-reader`,
  `extended known-unsupported-writer`, `extended known-unsupported-option` (a case with
  multiple unsupported components contributes to each line) and `extended supported-subset`.
  The classifier mirrors the committed v0.0.18 CLI option set (including `--toc`,
  `--table-of-contents`, `--toc-depth`, `--number-sections`, `--number-offset`,
  `-N`, `--template`, `--variable`, `--verbose`, `--quiet`, `-p`/`--preserve-tabs`,
  `--tab-stop`, `--ascii`, `--list-extensions`, `--list-tables`, `--slide-level`,
  `--incremental`/`-i`, `--natbib`, `--biblatex`, `--section-divs`, `--id-prefix`, `--typst-input`, AsciiDoc output names (`asciidoc`,
  `asciidoc_legacy`, `asciidoctor`), Beamer output `beamer`, JATS output names (`jats`, `jats_archiving`,
  `jats_publishing`, `jats_articleauthoring`), `icml` and
  `--syntax-highlighting=none|pygments|default|idiomatic` and `revealjs` output); safe options outside that set are classified as
  `option`. The known-supported classifier recognizes the 43 implemented Markdown reader
  extension toggles plus Typst, MediaWiki, Jira, man and RTF extension specs (shared plus-wins
  parser; MediaWiki input/output specs; Jira input/output specs with no-op
  `east_asian_line_breaks`; man identifier toggles; RTF accepted
  east_asian_line_breaks), `man`/`rtf` and Jira typed readers/writers, the GFM/CommonMark/CommonMark_x
  typed readers with implemented CommonMark-family `+EXT`/`-EXT` toggles, CSV/TSV typed
  table readers, latex `raw_tex` +/- specs, RST typed reader, JATS/DocBook XML readers, the
  CommonMark_x, Typst, RST, Beamer and Reveal.js typed writers, DocBook writer outputs `docbook`/`docbook4`/`docbook5`,
  `odt`, `bibtex`, `biblatex`, `csljson`, AsciiDoc, ICML, JATS, MS, Typst, Texinfo, MediaWiki,
  Jira and OpenDocument outputs (including `opendocument` extension flags) as supported
  readers/writers while binary-format cases are excluded before classification. Direct typed
  Markdown/HTML/CommonMark/CSV/TSV/LaTeX/RST/Typst+XML readers and Markdown→Beamer output,
  bibliography metadata, grid-table/RST and `ms` writer routes are exercised by eligible
  cases in this extended group; `--list-tables`, `--slide-level`, `--incremental`/`-i` and
  `--list-extensions`/`--typst-input` are recognized supported options; `--abbreviations` is
  never admitted by this uncontrolled option classifier (it stays excluded as
  `file-access-option:--abbreviations`) and is supported only on controlled fixture-backed
  cases.
- **Residual exclusions:** unsafe cases stay `EXCLUDE	<id>	<reason>` rows; summary
  includes `binary-format` and `unsafe-option` buckets alongside existing buckets.

### Controlled group safety rules and limitations

The controlled switch (`BPANDOC_UPSTREAM_ENABLE_CONTROLLED=1`) is a separate,
strictly opt-in promotion path for the **trusted, pinned upstream `test/command` corpus**
only (revision `b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9`); do not run it against untrusted
or arbitrary corpora. It does not relax the extended group and never changes
baseline/native/extended membership. It considers only cases that the active existing groups
already exclude with one of these residual reasons:

- `citation-or-bibliography-option:*` (`--citeproc`, `-C`, `--csl`, `--bibliography`,
  `--natbib`, `--biblatex`),
- explicit `--template`, `--metadata-file`, `--abbreviations`, `-H`/`--include-in-header`, `-B`/`--include-before-body`, or `-A`/`--include-after-body`,
- explicit positional input file arguments (`file-argument`).

Admission rules:

- **Literal argv/stdin only:** the existing tokenizer strips quotes/escapes and rejects shell
  operators, redirections, command substitution and expansions; commands never run through a
  shell. Filters, Lua readers, PDF engines, custom output formats and unknown options remain
  rejected (`unsupported-option`/`unsafe-option`/`filter-option`).
- **Controlled resources only:** every referenced resource must be a relative path under
  `command/` with at most 16 ASCII `[A-Za-z0-9._-]` segments, no empty/`.`/`..` segment, no
  absolute path or traversal, at most 16 distinct resources, at most 1,000,000 bytes per file
  and 4,000,000 bytes total. Resource paths come only from explicit CLI option values,
  positional input files or `command/...` references and YAML `csl:`/`bibliography:` fields
  in stdin; all other stdin metadata/file references (for example `bibliography: other.bib`)
  are rejected. `--abbreviations=FILE` follows the same controlled-only rule: it is not
  admitted by the generic supported-option classifier, and the controlled parser accepts it
  only through `upstream_controlled_add_resource` for a vetted `command/...` path (rejecting
  missing values, non-`command/` paths and traversal). This is harness-only staging for the
  trusted upstream fixtures, not a general untrusted resource feature for bpandoc.
- **Source validation and staging:** each source component is checked with `lstat`; every
  intermediate component must be a directory and the final component a regular file with no
  symlink. Bytes are read with `std.sys.Fs.read_regular_bounded_nofollow` and copied into a
  fresh per-side `side_dir/command/...` tree before either binary runs; UTF-8 resource text
  containing an include directive or `../` is rejected as `controlled-resource-unsafe`, and
  missing/unreadable/wrong-type/symlink resources as `controlled-resource-unavailable`/
  `controlled-resource-read`. Staging failures are reported as side setup errors, never as a
  pass.
- **Still excluded:** shell operators (27), file-include-directive stdin cases (15, oracle
  sandbox blocks include reads), `--data-dir`/`-d`/`--defaults` configuration and inheritance
  cases (9, defaults can inject filters/PDF engines/templates/traversal such as
  `../../7861.yaml`), `--embed-resources` (8, may dereference local or remote resources),
  missing/traversal paths, `--metadata-file` pointing outside `command/` or absent, `-H`/`-B`/`-A`
  combined with `-d`, and resource files with unsafe include/traversal content (`3752.md#2/#3`).
- **Data-only URLs:** citeproc/CSL/BibTeX URL fields and markdown links in fixture content are
  treated as data and not fetched; no network access is performed.
- **Oracle isolation limits:** the oracle still receives Pandoc's `--sandbox` flag before
  argv, and each side gets its own fresh `HOME`, `TMPDIR` and working directory. That is a
  tool-level Pandoc sandbox flag plus harness allowlisting, **not OS-level isolation** or a
  general-purpose untrusted-resource sandbox; the trusted pinned corpus requirement still
  applies.
- **Reporting:** controlled rows use `GROUP=controlled`, stable IDs `file.md#block`, and the
  same exit/stdout comparison as other groups. Rejected controlled candidates stay `EXCLUDE`
  rows (with explicit `controlled-resource-*` reasons where applicable). Controlled test
  failures are mismatches, not passes.

### Recorded canonical report (v0.0.18 release binary SHA-256 `4f0151087e81e6cc327db63511973fdd67bb774d912035c9be6bb46b53e433dc`, tag `3.15`; report files in session temp `q9-markdown-writer-options-proof/`)

Historical snapshot for the v0.0.18 release binary; the current v0.0.22 gate is recorded in
the controlled-group integrated proof below.

Targeted app/package suite (`q9-markdown-writer-options-proof/tests.log`, `--all-reaching` over `apps/bpandoc`,
`pkg/html`, `pkg/bibtex`, `pkg/docx`, `pkg/epub`, `pkg/pdf`): **1491/1491 passed**. Check and lint
logs: `q9-markdown-writer-options-proof/check.log` (ok: check), `q9-markdown-writer-options-proof/lint.log` (ok: 0 lint
findings). Compression tests (`q9-markdown-writer-options-proof/compress-tests.log` over `std/compress`
deflate/gzip/zstd, `pkg/lz4`, `pkg/brotli`): **396/396 passed**. Isolated `ms` proof
(`bpandoc-ms67-proof/`): 671→685 (+14, zero losses), all 11 `ms` command cases pass; combined
with bibliography: 811→825 (+14, zero losses). Inventory tests in `core/cli/options_tests.blood`
validate sorted exact format lists, Pandoc-inventory membership, rejection of non-format
specs/unsupported names, and end-to-end execution of every listed input and output name; the
two deliberate compat list mismatches are tool 207B/365B vs oracle 360B/628B (30 input/44 output names).

With native switch on and extended off (independent run; `q9-markdown-writer-options-proof/fixednative.log`):
**2049 parsed blocks, 1012 eligible, 1037 excluded, 908 passed / 104 mismatched** — baseline
503 (401/102), native 509 (507/2); exclusions: 768 unsupported-format, 115
citation-bibliography, 81 unsupported-or-missing-option, 43 file-access, 27 shell-syntax, 13
file-include-directive.

With native and extended switches on: **2049 parsed blocks, 1824 eligible, 225 excluded, 1518
passed / 306 mismatched** — baseline 503 (401/102), native 509 (507/2), extended 812
(610 passed / 202 mismatched). Extended summary: known-unsupported-reader 88 (15 passed),
known-unsupported-writer 91 (2 passed), known-unsupported-option 31 (11 passed), supported-subset 612 (the three
known-unsupported flags are non-exclusive; primary row classes are 80 reader, 81 writer, 8
reader+writer, 31 option, 612 supported). The bibliography group matches all 125
`biblatex→markdown`, 2 `biblatex→csljson`, 2 `markdown→biblatex`, 4 `markdown→bibtex`,
1 `biblatex→biblatex`, 4 `bibtex→csljson`, 1 `bibtex→bibtex` and 1 `markdown→csljson`
eligible cases (140 new passes); the MS/grid group adds 14 more (`markdown→ms` 9/9,
`markdown-smart→ms` 1/1, `rst→ms` 1/1 plus RST table/native gains); the CommonMark-family
reader extensions and `commonmark_x` writer add 7 case-level gains
(`6350.md#1`, `7941.md#1`, `alerts.md#3`, `gfm.md#3`, `gfm.md#6`, `gfm.md#11`,
`gfm.md#13`), the CSV/TSV typed tables add 3 case-level gains (`csv.md#1`,
`9797.md#1`, `8661.md#1`), the LaTeX typed reader plus `latex+raw_tex` add 154
case-level gains with zero losses over the post-TSV 835 snapshot (including 109
`latex`→native, 20 `latex+raw_tex`→native, 8 standalone native, 3 quiet, Markdown/HTML
cases and `latex-csname.md#2` raw LaTeX output; isolated reviewed proof 825→978 is +153
before the prior CommonMark/CSV/TSV work and raw-LaTeX writer support), and the Typst writer
adds 51 case-level gains with zero losses over post-LaTeX 989 (isolated reviewed proof +49 vs
825 plus 2 typed LaTeX→Typst gains; 18 HTML→Typst, 16 default Typst, 7 Markdown→Typst, 4
native→Typst, 4 wrapping and 2 typed LaTeX→Typst), and the Texinfo writer adds 6 exact
case-level gains with zero losses over post-Typst (`11749.md#1`, `11758.md#1`, `8534.md#1`,
`figures-texinfo.md#2/#3/#4`; isolated proof +6 vs 825), and the RST typed reader adds 45
case-level gains with zero losses over post-Texinfo (`rst→native` 35/35, `rst→html` 35/35,
`rst→html5` 2/2; isolated proof +45 vs 832), the JATS/DocBook XML readers add 45
case-level gains with zero losses over post-RST (20 `jats→native`, 6 `docbook→latex`, and
DocBook native/Markdown/HTML/AsciiDoc cases; isolated proof +45 vs 832), and the
OpenDocument writer adds 18 exact case-level gains with zero losses over post-Article-XML
(`opendocument` fragment/standalone, extension flags and table/native cases; isolated +18 vs
989), and the typed LaTeX writer plus smart-quote fixes add 29 exact case-level gains with
zero losses over post-OpenDocument (`markdown→latex` 9→38/67, all 6 `docbook→latex` cases
preserved; isolated +29 vs 835), and Markdown reader/CLI extensions add 14 exact case-level
gains with zero losses over post-LaTeX-writer (`11253.md#2`, `3450.md#1`, `3512.md#1`,
`3803.md#1`, `7418.md#1`, `hspace.md#1-4`, `typst-image-alt.md#1-5`; isolated +14 vs
1040), and the Typst reader adds 18 exact case-level gains with zero losses over
post-Markdown-extensions (`11017.md#1`, `11101.md#1`, `11588.md#1`, `11598.md#1`,
`11814.md#1`, `11897.md#1`, `9807.md#1`, `typst-auto-identifiers.md#1-2`,
`typst-highlight.md#1/#3-7`, `typst-hs-80.md#1-3`; isolated +18 vs 1040), and the
MediaWiki reader/writer adds 50 exact case-level gains with zero losses over
post-Typst-reader across all 50 MediaWiki cases in 11 pairs (all MediaWiki pairs pass;
`mediawiki→native` 12/12, `markdown→mediawiki` 12/12, `native→mediawiki` 6/6,
`mediawiki→html`/`html5` 7/7 each, `→gfm`/`texinfo`/`mediawiki` 1/1 each,
`html→mediawiki` 1/1, `rst→mediawiki` 1/1, `mediawiki+smart→native` 1/1; isolated +50/0 vs
1091; 177/177 synthetic MediaWiki probes pass), and the DocBook writer plus
`docbook4`/`docbook5` aliases add 4 exact case-level gains with zero losses over
post-MediaWiki (`5119.md#1`, `8437.md#2`, `alerts.md#4`, `ascii.md#5`; `markdown→docbook`
3/3 and `gfm→docbook` 1/1; isolated +4/0; targeted reader→writer probes 8/8 pass; JATS flow
and 37/37 JATS/DocBook tests preserved), and the typed RST writer plus `--list-tables` add 22
exact case-level gains with zero losses over post-controlled-group (all 19 `native→rst` cases
pass; `10236.md#1-4`, `3516.md#1/#3`, `3526.md#1`, `4320.md#1`, `4420.md#1`, `4564.md#1`,
`4748.md#1`, `4833.md#1-2`, `5128.md#1`, `alerts.md#2`, `figures-rst.md#1`,
`nested-notes.md#2`, `rst-writer-gridtable-if-rowspans.md#1`; isolated +22 vs 1091, 0 losses),
and the typed Beamer writer plus `--slide-level`/`--incremental`/`-i` add 14 exact case-level
gains with zero losses over post-RST (all 11 `markdown→beamer` cases pass: `1710.md#2`,
`4016.md#1`, `4690.md#1`, `4805-beamer-columns-alignment.md#1`, `6030.md#2`, `6033.md#1`,
`6043.md#1`, `6107.md#1`, `7278.md#1`, `7857.md#1`, `8638.md#1`; plus `11954.md#1`,
`5072.md#1` and `5543.md#1`; isolated +14/0 vs 1183; extension-gate probes 13/13 exact vs
oracle, disabled `native_divs`/`raw_tex`/`definition_lists` preserving prior behavior), and the
additional Markdown reader extensions/fixes add 9 exact case-level gains with zero losses over
post-Beamer (`10884.md#1`, `2378.md#1`, `11849.md#1/#2`, `2434.md#2`, `5474-tables.md#1`,
`8256.md#1`, `8764.md#1`, `9136.md#2`; isolated +9/0 vs 1305; then-current 42 reader toggles; now 44 listed / 44 accepted).
The ODT/anchor/OpenDocument fixes add 7 focused tests and leave the upstream 1824/controlled 161
rows unchanged (binary ODT remains excluded by the safe runner); fixture proof
(`odt-proof/fixtures.log`) matches oracle bytes for both sizes' `.pandoc.odt` → native/HTML and
`.md` → opendocument, deterministic ODT and normalized Pandoc readback, unique heading IDs 4/4
and 201/201, zero nested span tags, anchors preserved in HTML/GFM/CommonMark/strict/Markdown/Org/LaTeX/EPUB
(4/201) and dropped in DOCX/RTF/man/RST/PDF/plain (DOCX literal span/anchor matches 0).
The man/RTF readers add 14 focused tests and 32 exact case-level gains with zero losses over
post-ODT (all 32 `-f man`/`-f rtf` cases: `10145.md#1`, `10942.md#1-2`, `11210.md#1`, `11211.md#1`, `11364.md#1`, `11635.md#1`, `11668.md#1`, `11682.md#1`, `12121.md#1-3`, `5039.md#1-3`, `5410.md#1`, `6858.md#1-2`, `8170.md#1`, `8380.md#1`, `8783.md#1`, `8852.md#1-3`, `9201.md#1`, `9445.md#1`, `man-defines.md#1`, `man-skipped-register.md#1`, `man-so.md#1`, `man-unterminated-table.md#1-3`; isolated +32/0; existing raw RTF/man
writer bytes preserved).
The typed LaTeX `--natbib`/`--biblatex` citation modes and citation-suffix fix add 6 focused
tests, 1 original gain (`9452.md#1`) and 12 controlled gains (`10057.md#1`, `4960.md#1-3`,
`5849-prefix.md#1-5`, `8088.md#1`, `9275.md#1-2`; 0 losses; controlled passes 4→16).
The Slidy writer adds 10 focused tests in `ast/ast_slidy_tests.blood` (grouping/pause/fragments/attrs/notes, incremental lists/columns/code modes, numbering/section-divs/slide-level-0, standalone metadata/math/styles/TOC, custom template context, repeated/metadata/custom-template includes, CLI format/extension/routing and the `-iNtslidy` fixture), with default template provenance in `ast/slidy_template.blood` and BSD notice in `THIRD-PARTY-NOTICES.md`.

The Reveal.js writer, templates and `--syntax-highlighting=default|idiomatic` add 6 focused tests,
8 original gains (`10328.md#1`, `11420.md#1`, `1710.md#1`, `5819.md#1`, `6030.md#1`, `7201.md#1`, `7582.md#1`, `8098.md#1`) and 7 controlled template gains (`11486.md#1-7`; 0 losses;
controlled passes 16→23); output inventory is 43 lines/356B and the literal trailing space in the
default `<nav role="doc-toc"> ` line is preserved via a clean split/concatenation representation.
Residual
exclusions: 119 citation-bibliography, 64 file-access, 27 shell-syntax, 15
file-include-directive; binary-format/unsafe-option/other buckets are 0 in this corpus but
enforced by the allowlist and unit tests. Oracle-vs-oracle self-comparison passes the full
1824 original eligible set (1985/1985 with controlled on).

The report includes grouped format-pair totals (`pair in->out: passed=... mismatched=...`),
and each mismatch row carries first differing byte context, exit codes and first stderr lines.
Automated pure unit tests in `upstream_tests.blood` cover tokenization/escapes/clusters/default
argv, the safe allowlist, extended format/extension grammar, unsafe exclusions, controlled
validation/resource staging/symlink/traversal safety, group preservation and malformed blocks;
they run without environment setup, while each upstream differential entry prints `SKIP` when
unconfigured. Limitations: only stdout/exit are compared
(stderr is diagnostic); legacy baseline/native IDs are preserved as-is (including baseline case
`3530.md#1` whose LaTeX `\subfile` input is sandbox-blocked by the oracle wrapper); the
extended group intentionally reports mismatches for known unsupported readers/writers/options
and is not a claim of full Pandoc parity. The existing 88-case embedded `compat_tests.blood`
corpus is unchanged and remains an independent suite.

### Controlled-group integrated proof (harness unchanged; current release)

The controlled group (`BPANDOC_UPSTREAM_ENABLE_CONTROLLED=1`) is a strictly opt-in,
tests-only promotion path for the trusted, pinned upstream `test/command` corpus at
revision `b9c90f7a582ebfc4ae4b5b8a9bd10c6e1ed92ab9`; do not run it against untrusted or
arbitrary corpora. It does not modify production code, CLI classifier semantics, or any
baseline/native/extended membership/IDs/results. Harness staging is bounded to <=16
resources, <=16 ASCII path segments under `command/`, <=1,000,000 bytes/file and
<=4,000,000 bytes total, with lstat non-symlink regular-file checks and include/traversal
content rejection; it is not a general untrusted-resource feature. The oracle receives
Pandoc's `--sandbox` flag and each side gets a fresh `HOME`/`TMPDIR`/cwd, but that is a
tool-level sandbox flag plus harness allowlist, not OS-level isolation.

Current gate at release binary `79ec733a2fc54c8b37bc07ef2399c6d05ea026d4c4d4e75dde7758157cf5d4fd`
(Blood `v0.0.22`, 19,723,404 bytes): load/check clean, lint 0 errors, 0 warnings (77 advice),
`tools/kaizen-check --strict` exit 0 (0 hard; existing `std` 52-file breadth warning),
`--all-reaching` tests **2,274/2,274**, skill-drift tests **23/23**, and 8/8 synthetic checks
on the release binary verifying the seven fixed text/HTML/LaTeX/ConTeXt/citeproc fidelity diffs;
embedded 88-case compat **88/88** (0 mismatches; format lists byte-identical to Pandoc 3.15),
19-case include compat **19/19**, 12-case include CLI **12/12**, supplemental CLI differential
**157/166** (9 mismatches: `inventory-help` plus 8 `--list-extensions` cases; format-list
cases pass), cli-self **166/166**. Original upstream set (native+extended on): **2049 parsed
blocks, 1824 eligible, 225 excluded, 1821 passed / 3 mismatched** (`completion.md#1/#2/#3`
only; baseline 512 = 512/0, native 512 = 512/0, extended 800 = 797/3; `non_exact_pass=0`).
Controlled group on: **2049 parsed blocks, 1985 eligible, 64 excluded, 1982 passed / 3
mismatched** (same three mismatch IDs; original 1824 rows unchanged 1821/3, 161 controlled
cases all pass 161/161; `non_exact_pass=0`). All 800/800 extended rows are `known=supported`
(`reader=0`, `writer=0`, `option=0`, `reader+writer=0`; classifier labels refreshed in item
165). Timings above remain from the prior `196692421e` `v0.0.20` quiet-host benchmark. Residual excluded categories (64): 27
shell-operator, 15 file-include-directive, 9 defaults/data-dir, 8 embed-resources, 1 missing
metadata-file, 1 `-H`+defaults, 1 missing file argument, and 2 unsafe `../` resource-content
cases (`3752.md#2/#3`). URLs in citeproc/markdown fixtures are data and never fetched.
Controlled report comparison covers exit status and stdout bytes only; candidate controlled
mismatches are feature gaps, not passes.

## Supplemental CLI differential harness (`cli_differential_tests.blood`)

`cli_differential_tests.blood` is a separate opt-in app-local Blood differential harness for
CLI parity gaps beyond the fixed upstream command-test corpus. It does not modify or duplicate
`compat_tests.blood` (88 original cases + 19 separate include cases) or `upstream_tests.blood`
(2049 parsed blocks / 1985 eligible with native+extended+controlled), and it keeps its own
configuration, case catalog, report and counts. Its unchanged original **166 synthetic cases**
are split into five categories: `stdin_stdout` (12), `inventory` (22), `diagnostics` (52),
`precedence` (44) and `inference` (36). A separate **12-case include CLI differential suite**
with its own fixtures/catalog and report variable covers repeated includes, templates, formats,
Typst, metadata override/fallback, standalone forcing, diagnostics, ASCII inclusion and the
5904 colon-variable case without changing the original 166-case suite.

Environment variables:

| Variable | Meaning |
|---|---|
| `BPANDOC_CLI_TOOL` | explicit bpandoc executable for the differential test |
| `BPANDOC_CLI_ORACLE` | explicit Pandoc 3.15 executable; enables self-check and differential |
| `BPANDOC_CLI_REPORT` | write the full original 166-case tab-separated report here (self-check or differential) |
| `BPANDOC_CLI_INCLUDE_REPORT` | write the separate 12-case include differential report here |
| `BPANDOC_CLI_FILTER` | narrow cases by ID or category substring (applies to whichever CLI suite is selected) |

Every case runs both binaries in fresh per-side temporary directories with literal argv,
embedded synthetic fixtures, `HOME`/`TMPDIR` inside the side directory, and fixed
`PATH=/usr/bin:/bin`; no shell, network, external converter, or uncontrolled file path is used.
Cases cover stdin/stdout defaults and explicit formats, help/list/format/extension inventories,
unknown names and malformed values, exit codes and stderr diagnostics, repeated-option and
action precedence, `--`/`-` handling, boolean/value forms and safe synthetic extension
inference. Stderr diagnostics are compared after normalizing only genuine program-name
diagnostic prefixes (line-leading `bpandoc: `/`pandoc: ` and the exact
`Try pandoc --help...`/`Try bpandoc --help...` hint line to `<tool>`); paths and diagnostic
content containing those substrings are never rewritten. Raw stderr equality is recorded
separately as `STDERR_RAW`, and stdout/artifact bytes and exit statuses are exact. Artifact files created by
`-o` cases are compared byte-for-byte inside each side directory. Pure unit tests validate the
catalog (166 cases, unique IDs, known fixture references, no absolute/traversal/network/shell
arguments or URL fixtures) and stderr normalization; each differential test block skips unless
configured.

```sh
TC=/path/to/blood-toolchain/v0.0.18/blood
PANDOC=/path/to/pandoc-3.15
BPANDOC=/path/to/built/bpandoc
DB=/tmp/bpandoc-cli-db
REPORT=/tmp/bpandoc-cli-report.tsv

# oracle self-check (must be 166/166 exact)
BPANDOC_CLI_ORACLE="$PANDOC" BPANDOC_CLI_REPORT="$REPORT" \
  "$TC" --db "$DB" test apps/bpandoc/test/cli_differential_tests.blood -k self-check --show-output

# candidate differential report (known gaps fail this assertion; report still written)
BPANDOC_CLI_TOOL="$BPANDOC" BPANDOC_CLI_ORACLE="$PANDOC" BPANDOC_CLI_REPORT="$REPORT" \
  "$TC" --db "$DB" test apps/bpandoc/test/cli_differential_tests.blood \
  -k "supplemental CLI differential compatibility" --show-output

# separate 12-case include differential suite (all 12 must pass)
BPANDOC_CLI_TOOL="$BPANDOC" BPANDOC_CLI_ORACLE="$PANDOC" \
BPANDOC_CLI_INCLUDE_REPORT="/tmp/bpandoc-cli-include-report.tsv" \
  "$TC" --db "$DB" test apps/bpandoc/test/cli_differential_tests.blood \
  -k "supplemental include CLI differential compatibility" --show-output
```

### Recorded CLI parity assessment and proof (fixed commit `be3222edab`)

Measured build: isolated archive of `be3222edab8f211e90135f6915c22448614dfb1a`, built with
Blood v0.0.18 release binary SHA-256
`b03121cd570cf7895605df6d3fed9c262c7be01b3dcf278cebf9876dc99c472e` (matching the canonical
build SHA recorded in `apps/bpandoc/PARITY.md`). Prior release
`docbook-writer-proof/bpandoc-release` (`7e32f0ea...`) has identical input/output/extension
inventories and basic conversion behavior; the matching build was used for the differential run.
Pandoc oracle is `3.15`; proof artifacts live in session temp `cli-parity-be3222-proof/`
(`inventory-gaps.txt`, `assessment.md`, `proof.md`, `oracle-self-report-v2.tsv`,
`before-candidate-report.tsv`, `after-candidate-report.tsv`, logs and
`isolated-cli-harness-v2.patch`).

- **Inventory comparison:** oracle vs bpandoc: input formats 52 vs 26 (26 missing), output
  formats 77 vs 41 (36 missing), default Markdown extensions 74 (`47 + / 27 -`) vs 23 (51
  missing, all positive), help 110 lines / 114 long option names vs 66 lines / 31 long names
  (83 missing), `--list-highlight-languages` 195 vs exit 6, `--list-highlight-styles` 8 vs
  exit 6. Per-format extension listings match exactly only for `opendocument` (5), `typst` (6)
  and `mediawiki` (5); 13 checked formats differ (for example `html` 17 vs 0 lines, `latex`
  10 vs 1, `markdown` 74 vs 23).
- **Self-check / candidate:** oracle-vs-oracle **166/166 exact** (0 mismatches); base
  candidate bpandoc **111/166 passed / 55 mismatched** (stdin_stdout 11/12, inventory 5/22,
  diagnostics 33/52, precedence 28/44, inference 34/36; 48 raw stderr differences, of which
  7 are passing cases differing only in tool identity).
- **Ranked CLI gaps:** (1) format/option/extension/highlight inventory gaps and list action
  parity (`--list-extensions` extra/repeated/action arguments oracle exits 0, bpandoc exits 6;
  missing `ansi`/`revealjs` outputs exit 22 vs 0); (2) option forms and value acceptance
  (case-insensitive boolean values for `--standalone`/`-s`/`--toc`/`--number-sections`,
  optional `--ascii=true|false`, `--file-scope`, `--syntax-highlighting=default|idiomatic`,
  arbitrary huge `--shift-heading-level-by`, case-insensitive format names, `--from=` exit
  20 vs 21, output extension-spec exit 23 vs 22); (3) diagnostics/exit-code wording and
  filesystem behavior (GHC IO wording vs custom messages for missing/directory/invalid JSON
  paths, missing-argument wording for `--shift-heading-level-by`/`--toc-depth`/
  `--number-offset`, `--bogus=1` token echo, flag-with-value errors, and oracle creating
  missing output parent directories while bpandoc exits 1); (4) semantic edge gaps
  (`-- -` treats dash as stdin in oracle vs literal file in bpandoc, duplicate multi-input
  heading IDs not deduplicated, repeated `-M title` / `-V pagetitle` differences, `.adoc`/
  `.xml` input inference differences).
- **Preserved checks:** `compat_tests.blood` oracle self-check remains **88/88** unchanged;
  `apps/bpandoc/ --all-reaching` **1242/1242 passed** (new unit tests included); `check` ok;
  `lint` **0 findings**.

### Integrated CLI parity proof (`cli-product-proof/`, commit `8d740d1ea4` + harness/product commits)

- **Harness/build gates:** `test/cli_differential_tests.blood` oracle-vs-oracle self-check
  **166/166 exact** (`cli-self-report.tsv`; all five categories exact, 0 raw stderr
  differences). Prefix-only stderr normalization strips line-leading `bpandoc: `/`pandoc: `
  and exact help-hint lines; raw stderr equality is counted separately as `STDERR_RAW`
  (no global text substitution). Fresh-DB release build SHA-256 `4eabca1b694bd2bc1ba44ff3d4bcc2da9878a17a89ebd46b1bb04e0886e394c5`; targeted
  app/package tests **1414/1414**, compression **396/396**, check ok, lint **0 findings**;
  embedded 88-case compat **86/88** with row-for-row identical statuses (only deliberate
  `--list-input-formats`/`--list-output-formats` subset mismatches, tool 193B/356B vs
  oracle 360B/628B).
- **Integrated CLI differential (pre-product `4f862f36d2a188f85d1dd9aff002eb35fb8bba95fd85586ef068ec4cd6935b3f` → post-product `4eabca1b694bd2bc1ba44ff3d4bcc2da9878a17a89ebd46b1bb04e0886e394c5`):**
  before **116/166 passed / 50 mismatched**, after **127/166 passed / 39 mismatched** —
  **+11 fixed, 0 lost**, exact 166-case ID set in both reports. Categories before→after:
  `stdin_stdout` 11/12→11/12, `inventory` 6/22→6/22, `diagnostics` 33/52→38/52,
  `precedence` 32/44→38/44, `inference` 34/36→34/36; raw stderr differences 43→32.
  Fixed cases (11): `diag-bad-ascii`, `diag-empty-from`, `diag-missing-number-offset-value`, `diag-missing-shift-value`, `diag-missing-toc-depth-value`, `prec-ascii-false`, `prec-ascii-true`, `prec-case-input-format`, `prec-case-output-format`, `prec-number-sections-upper`, `prec-toc-upper`. The 4 action/list cases
  (`inventory-extensions-extra-arg`, `inventory-extensions-repeat`,
  `inventory-extensions-with-help`, `inventory-list-before-help`) now match exit status and
  stderr and behave as first-action/list outputs but stay byte-mismatched only because
  bpandoc inventories are truthful subsets rather than Pandoc's full inventories.
- **Isolated older-base proof (`cli-parity-be3222-proof/`, `be3222edab`):** independently
  re-verified with provided `bpandoc-release` → `bpandoc-after` binaries: **111/166 passed /
  55 mismatched → 124/166 passed / 42 mismatched** (**+13 fixed, 0 lost**, exact 166 IDs;
  raw stderr differences 48→35; fixed cases: `diag-bad-ascii`, `diag-empty-from`, `diag-missing-number-offset-value`, `diag-missing-shift-value`, `diag-missing-toc-depth-value`, `prec-ascii-false`, `prec-ascii-true`, `prec-case-input-format`, `prec-case-output-format`, `prec-number-sections-upper`, `prec-short-s-upper`, `prec-standalone-upper`, `prec-toc-upper`). Oracle self-check 166/166.
- **Remaining integrated 39 mismatches (limits, outside this scoped patch):** 16 truthful
  subset inventory/help/highlight-list/ansi cases (including missing
  `--list-highlight-languages`/`--list-highlight-styles` and `ansi` output; `revealjs`
  output now already passes on this branch); 14 diagnostics wording/exit gaps
  (`--bogus=1` echo, `-sq` cluster, IO/JSON wording, flag-with-value messages, JATS
  extension wording, missing output-parent creation); 6 precedence/semantic edges (repeated
  `-M title`/`-V pagetitle`, `--file-scope`, huge shift overflow, `-- -` separator
  semantics); 2 inference gaps (`.adoc`/`.xml`); 1 duplicate multi-input heading ID.
- **Regression gates:** upstream fixed+native **838/164**, controlled-off **1386/438**,
  controlled-on **1409/576** (controlled 23/161), oracle-vs-oracle **1985/1985**; all status
  rows are identical to `mdhtml-proof/` (0 upstream gains/losses), with 64 residual
  exclusions unchanged.

### Typed GFM/CommonMark/CommonMark_x writer proof (`q1-gfm-proof/`, release SHA-256 `10a87efae653f97d96d48d50a5cd0b7e875943483b7939ca77e2f2ed76cc283d`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1420/1420**,
  compression **396/396**; embedded 88-case compat **86/88** row-identical (tool 193B/356B vs
  oracle 360B/628B); CLI differential oracle self-check **166/166** exact and candidate stays
  **127/166 passed / 39 mismatched** with exact 166 ids and 0/0 delta.
- **Differential:** fixed+native **851/151** (baseline 375/125, native 476/26; +13/0 vs
  `cli-product-proof/`), extended off **1422/402** (baseline 375/125, native 476/26, extended
  571/251; **+36/0**, 13 baseline + 23 extended; exact 1824 ID set), controlled on **1445/540**
  (controlled 161 = 23/138 unchanged, exact controlled IDs), oracle **1985/1985**.
  Extended summary: known reader 99 / writer 94 / option 35 / supported-subset 606 (571/35);
  primary classes reader 89, writer 82, reader+writer 10, option 35, supported 606.
- **Gains (36):** `11341.md#1`, `11479.md#1/#2`, `12160.md#1`, `4113.md#1`,
  `6768.md#1/#2`, `7009.md#1`, `8011.md#1`, `8307.md#1/#2`, `9569.md#1`,
  `alerts.md#1/#5`, `11571.md#2`, `4528.md#1/#2/#4-7/#12/#13/#17/#18`, `5195.md#1`,
  `7847.md#3`, `7965.md#2`, `ascii.md#9/#10`, `gfm.md#7-10`,
  `wikilinks_title_after_pipe.md#2`, `wikilinks_title_before_pipe.md#2`.
- **Scope:** typed GFM/CommonMark/CommonMark_x writers cover tables/notes/alerts/tasks/strike/
  math/raw HTML/attrs/smart/hard breaks/YAML/emoji/fancy lists/wikilinks/fallbacks and accept
  their full Pandoc writer extension inventory through shared `core/format_options.blood` and
  `commonmark/writer_options.blood`; unknown extensions exit 23. Templates and standalone TOC
  stay on legacy/rejected limits; reader gaps (emoji/fancy_lists/implicit_header_references/
  sourcepos for GFM/CommonMark readers) remain.

### Typed Org writer proof (`q2-org-proof/`, release SHA-256 `97398683228fcb678529b12209af4ca702a71ee34456efb280d2708901349c12`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1426/1426**
  (+6: 4 `org_writer_tests.blood` + 1 CLI Org extensions test + 1 routing Org writer route test),
  compression **396/396**; embedded 88-case compat **86/88** row-identical (tool 193B/356B);
  CLI oracle self-check **166/166** exact and candidate **127/166 passed / 39 mismatched** with
  exact 166 IDs and 0/0 delta.
- **Differential:** fixed+native **865/137** (baseline 389/111, native 476/26; +14/0 vs
  `q1-gfm-proof/`), extended off **1443/381** (baseline 389/111, native 476/26, extended
  578/244; **+21/0**, 14 baseline + 7 extended; exact 1824 ID set), controlled on **1466/519**
  (controlled 161 = 23/138 unchanged, exact controlled IDs), oracle **1985/1985**. Extended
  summary: known reader 99 (2 passed) / writer 94 (2 passed) / option 35 / supported-subset 606
  (574/32); primary classes reader 89, writer 82, reader+writer 10, option 35, supported 606.
- **Gains (21):** `3771.md#1`, `4171.md#1-3`, `5178.md#1`, `7132.md#1`, `7329.md#1`, `7482.md#1`, `7810.md#1/#3`, `8204.md#1`, `8513.md#1`, `9000.md#1`, `9218.md#1`, `10919.md#1/#2`, `5178.md#3`, `8513.md#2/#3`, `9475.md#2`, `figures-org.md#1`. Isolated Org patch proof was +22 including `9452.md#1`, which
  already passed here from the preserved natbib Markdown citation-suffix fix, so the integrated
  delta is 21/0. Org output pairs: `org→org` 7/7, `native→org` 4/4, `markdown→org` 6/7,
  `html→org` 2/2, `rst→org` 1/1, `org-auto_identifiers→org` 2/2,
  `markdown→org+smart_quotes` 1/1, `markdown→org+smart_quotes-special_strings` 1/1.
- **Scope/limitations:** typed Org writer has BSD `default.org` template notice; legacy
  Document-backed Org routes (e.g. default org→html/markdown, DOCX/ODT/RTF→org) keep the
  structural writer/reader. Known remaining gaps: `ipynb→org` missing reader,
  `markdown→org-citations` and legacy org→html duplicate-title/style tightness; ten Org
  modifiers are accepted/listed with real writer effects for smart/smart_quotes/special_strings/
  citations/task_lists; `--ascii` is a no-op like Pandoc; templates unsupported.

### DokuWiki reader/writer proof (`q3-dokuwiki-proof/`, release SHA-256 `261f0043a6bbda0539e95b6f9e303fdc0894f8d2116f4864e3388cdbe30c4531`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1438/1438**
  (+12: 10 `wiki/dokuwiki_tests.blood` + 2 CLI DokuWiki tests), compression **396/396**; embedded
  88-case compat **86/88** row-identical except expected inventory sizes now **202B/365B** vs
  oracle 360B/628B (29 input / 44 output names); CLI oracle self-check **166/166** exact and
  candidate **127/166 passed / 39 mismatched** with exact 166 IDs and 0/0 delta.
- **Differential:** fixed+native eligibility grows to **1012** (1037 excluded) with **875/137**
  (baseline 503 = 392/111, native 509 = 483/26; +10 newly classified DokuWiki cases all pass);
  extended off **1455/369** (baseline 503/392/111, native 509/483/26, extended 812/580/232;
  **+12/0** vs q2: 3 baseline + 7 native + 2 extended; 10 cases moved from extended to
  baseline/native as DokuWiki input/output specs became recognized; exact 1824 ID set);
  controlled on **1478/507** (controlled 161 = 23/138 unchanged), oracle **1985/1985**
  (baseline 503/503, native 509/509, extended 812/812). Extended summary: known reader 88
  (2 passed) / writer 91 (2 passed) / option 35 / supported-subset 608 (576/32); primary
  classes reader 80, writer 81, reader+writer 8, option 35, supported 608.
- **Gains (12):** `8182.md#1`, `9630.md#1`, `9632.md#1`, `11739.md#1`, `5416.md#1/#2`, `8178.md#1/#3`, `8863.md#1`, `dokuwiki-quote.md#1`, `3824.md#1`, `8178.md#2`. DokuWiki pairs: `dokuwiki→native` 7/7, `native→dokuwiki` 1/1,
  `dokuwiki+tex_math_dollars→native` 1/1, `dokuwiki→html` 2/2, `dokuwiki→rst` 1/1;
  `muse→dokuwiki` passes 2/2 through the Muse reader.
- **Scope/limitations:** seven DokuWiki extensions with Pandoc defaults, shared plus-wins
  parsing, truthful `--list-extensions=dokuwiki`, `.dokuwiki` input/output inference; depth 256,
  work 2,000,000, 4,096 notes/headings, 65,536 list items/table cells, 64 MiB output. Malformed
  table/input diagnostics remain bpandoc's generic exit-64 stderr rather than Pandoc's detailed
  line/column message; Muse input handled by the Muse reader/writer; bounded pure-wikitext subset, not a full
  plugin/macro engine.

### Typst DPI and image-dimension scaling proof (`q4-typst-dpi-proof/`, release SHA-256 `ebb00320ed604cc320b9ed7fcffb80f537ec24d5fbd3b300d7110f8d498b1721`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1446/1446**
  (+8 focused DPI tests: Typst/LaTeX/ICML/Texinfo/AsciiDoc/CLI/classifier), compression **396/396**;
  embedded 88-case compat **86/88** row-identical (202B/365B vs 360B/628B; 29/44 names);
  CLI oracle self-check **166/166** exact and candidate **127/166 passed / 39 mismatched** with
  exact 166 IDs and 0/0 delta.
- **Differential:** fixed+native **875/137** (1012 eligible, 1037 excluded; unchanged baseline
  503=392/111, native 509=483/26), extended off **1460/364** (baseline 503/392/111, native
  509/483/26, extended 812/585/227; **+5/0** vs q3), controlled on **1483/502** (controlled
  161 = 23/138 unchanged), oracle **1985/1985**. Extended summary: known reader 88 (2 passed) /
  writer 91 (2 passed) / option 31 / supported-subset 612 (581/31); primary classes reader 80,
  writer 81, reader+writer 8, option 31, supported 612.
- **Gains (5):** `3450.md#2`, `9945.md#1/#2/#3/#4`. All are extended cases; 4 cases moved from known-unsupported-option
  to supported-subset as the classifier recognizes `--dpi` (35→31 option, 608→612 supported).
- **Scope/limitations:** `--dpi=NUMBER` defaults to 96, accepts Pandoc-style positive integer
  forms (surrounding whitespace, leading zeros, `0x`/`0o`) and rejects zero/negative/signed/
  fractional/exponent/nonnumeric/overflow with exit 6 + `Argument of --dpi must be a number greater than 0`.
  Scales existing image-dimension conversion in Typst, typed LaTeX, ICML, Texinfo and AsciiDoc
  writers (px/unitless to inches or points; physical units to pixels for AsciiDoc; percent
  relative/fallback; invalid/negative omitted). MediaWiki/MS/HTML/OpenDocument/DocBook/legacy
  LaTeX keep prior image handling; Beamer/natbib routing and existing Typst/LaTeX entrypoints are
  preserved; no local/remote image file is read. Extreme fixed-point magnitudes and tiny
  scientific percent formatting remain limits.

### mdoc reader and general plain LineBlock proof (`q5-mdoc-proof/`, release SHA-256 `a46880c270148fdda702a541220be6072717af8178151e6c9747be6a0a44bebf`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1455/1455**
  (+9 focused mdoc/LineBlock tests: `mdoc_tests.blood` and `plain_lineblock_tests.blood` plus
  CLI/routing coverage), compression **396/396**; embedded 88-case compat **86/88** row-identical
  except input inventory now 207B/365B (vs 360B/628B; 30/44 names); CLI oracle self-check
  **166/166** exact and candidate **127/166 passed / 39 mismatched** with exact 166 IDs and
  0/0 delta.
- **Differential:** fixed+native **875/137** (1012 eligible, 1037 excluded; unchanged baseline
  503=392/111, native 509=483/26), extended off **1469/355** (baseline 503=392/111, native
  509=483/26, extended 812=594/218; **+9/0** vs q4), controlled on **1492/493** (controlled
  161 = 23/138 unchanged), oracle **1985/1985**. Extended summary: known reader 88 (11 passed) /
  writer 91 (2 passed) / option 31 / supported-subset 612 (581/31); primary classes reader 80,
  writer 81, reader+writer 8, option 31, supported 612.
- **Gains (9):** `12199.md#1`, `mdoc-An.md#1`, `mdoc-Bd-unfilled.md#1`, `mdoc-Bl-tag.md#1`, `mdoc-Xo.md#1`, `mdoc-ig.md#1`, `mdoc-line-continuation.md#1`, `mdoc-os-argument.md#1/#2`. All are extended cases; no reclassifications.
- **Scope/limitations:** in-memory byte-only typed mdoc reader (standard `ConversionPlan` route,
  `.mdoc` input inference only), no writer and no Djot shortcut; bounded
  by 1 MB text, depth 64, work 400,000 and 256×10,000/65,536 table limits. Shared plain
  LineBlock preservation keeps leading/trailing whitespace and blank rows for every typed input.
  Unfilled display tabs use fixed 4-column stops rather than CLI `--tab-stop`; macro
  definitions/conditionals, `tbl`/`eqn`, and `.so`/`.mso` includes are not processed.
  `mdoc-Bl-column.md#1` remains the known reader+writer mismatch because Djot output is not
  implemented yet.

### Typed citeproc and markdown citations writer extension proof (`q6-citeproc-proof/`, release SHA-256 `5a2f96f4146ba9b8215b13b36f8e4b6e4fb54fa7f1ce69a81fdd5c94b48ace07`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1464/1464**
  (+9 focused citeproc/citations tests: typed citeproc plan/order/budgets/custom-CSL rejection
  and `markdown±citations` CLI), compression **396/396**; embedded 88-case compat **86/88**
  row-identical (207B/365B vs 360B/628B; 30/44 names); CLI oracle self-check **166/166** exact
  and candidate **127/166 passed / 39 mismatched** with exact 166 IDs and 0/0 delta.
- **Differential:** fixed+native **875/137** unchanged (1012 eligible, 1037 excluded; baseline
  503=392/111, native 509=483/26); original controlled-off **1469/355** unchanged (baseline
  503=392/111, native 509=483/26, extended 812=594/218; **0/0** vs q5); controlled on
  **1523/462** (controlled 161 = 54/107; **+31/0** controlled, original rows unchanged), oracle
  **1985/1985**. Extended summary unchanged: known reader 88 (11 passed) / writer 91 (2 passed) /
  option 31 / supported-subset 612 (581/31); primary classes reader 80, writer 81,
  reader+writer 8, option 31, supported 612.
- **Gains (31 controlled):** `6783.md#1`, `6951.md#1`, `7219.md#1`, `7321.md#1`, `7323.md#1`, `7324.md#1`, `7826.md#5`, `pandoc-citeproc-118.md#1`, `pandoc-citeproc-136.md#1`, `pandoc-citeproc-14.md#1`, `pandoc-citeproc-25.md#1`, `pandoc-citeproc-250.md#1`, `pandoc-citeproc-301.md#1`, `pandoc-citeproc-307.md#1`, `pandoc-citeproc-325.md#1`, `pandoc-citeproc-356.md#1`, `pandoc-citeproc-371.md#1`, `pandoc-citeproc-38.md#1`, `pandoc-citeproc-401.md#1`, `pandoc-citeproc-408.md#1`, `pandoc-citeproc-416.md#1`, `pandoc-citeproc-47.md#1`, `pandoc-citeproc-51.md#1`, `pandoc-citeproc-65.md#1`, `pandoc-citeproc-7.md#1`, `pandoc-citeproc-70.md#1`, `pandoc-citeproc-76.md#1`, `pandoc-citeproc-87.md#1`, `pandoc-citeproc-chicago-author-date.md#1`, `pandoc-citeproc-no-author.md#1`, `pandoc-citeproc-number-of-volumes.md#1`.
- **Scope/limitations:** typed `.TypedCiteproc` route for JSON/native/Markdown(+smart)/GFM/
  CommonMark/CommonMark_x/RST/Org to plain and `markdown-citations`, with shared `ConversionPlan`
  multi-input/metadata/tab handling and exact Lua/citeproc order; HTML retains legacy citeproc.
  Shared budgets work 2,000,000 / bytes 8,000,000 / inlines 500,000 / blocks 200,000 / entries
  4,096 / AST+metadata depth. Default Chicago author-date subset with English and basic French
  locale; custom non-empty `csl` metadata fails explicitly exit 64 instead of silently falling
  back; no arbitrary CSL styles/locales, CSL JSON citeproc input or BibLaTeX-only features.
  Org citation suffix spacing was adapted so baseline `7329.md#1` remains exact;
  `pandoc-citeproc-175.md#1` remains a preexisting Setext-heading reader mismatch.

### Metadata-file support proof (`q7-metadata-file-proof/`, release SHA-256 `b5da665ae175995c9911e8e421cda056db3fc04fb37389131525846cc9f15504`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1476/1476**
  (+12 focused metadata-file parser/CLI tests including original oversized-aliased-scalar
  regression), compression **396/396**; embedded 88-case compat **86/88** row-identical
  (207B/365B vs 360B/628B; 30/44 names); CLI oracle self-check **166/166** exact and candidate
  **127/166 passed / 39 mismatched** with exact 166 IDs and 0/0 delta.
- **Differential:** fixed+native **875/137** unchanged (1012 eligible, 1037 excluded; baseline
  503=392/111, native 509=483/26); original controlled-off **1469/355** unchanged (baseline
  503=392/111, native 509=483/26, extended 812=594/218; **0/0** vs q6); controlled on
  **1527/458** (controlled 161 = 58/103; **+4/0** metadata-file controlled, original rows
  unchanged), oracle **1985/1985**. Extended summary unchanged: known reader 88 (11 passed) /
  writer 91 (2 passed) / option 31 / supported-subset 612 (581/31).
- **Gains (4 controlled):** `5700.md#1`, `7813.md#1`, `yaml-metadata-blocks.md#4`, `yaml-metadata-blocks.md#5`.
- **Scope/limitations:** app-local `core/metadata_file.blood` over existing `pkg/yaml` YAML 1.2.2
  syntax/Core Schema; explicit local regular files only, no includes/network; limits 16 files,
  1 MB/file, 4 MB total, depth 64, 10,000 aliases, 1,000,000 nodes, plus an 8,000,000-byte
  aggregate expanded key/scalar budget checked before repeated alias target cloning/Markdown
  metadata parsing (oversized aliased scalar regression). Precedence CLI `-M` > document > later
  file > earlier file; missing exit 98, parse/UTF-8/limit exit 64 with path/line/column; custom
  tags unresolved. Existing typed citeproc metadata-file base overlay preserved; pre-existing
  writer/template gaps remain documented.

### Bounded LaTeX reader proof (`q8-latex-reader-proof/`, release SHA-256 `4a73fb0fb987acf85637f3327f8e3eac23ae836d5b94980982f704148e00f4cf`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1483/1483**
  (+7 focused tests: 6 reader/preprocessor regressions + 1 CLI), compression **396/396**;
  embedded 88-case compat **86/88** row-identical (207B/365B vs 360B/628B; 30/44 names); CLI
  oracle self-check **166/166** exact and candidate **127/166 passed / 39 mismatched** with
  exact 166 IDs and 0/0 delta.
- **Differential:** fixed+native **907/105** (**+32/0** vs q7; 1012 eligible, 1037 excluded;
  baseline 503=400/103, native 509=507/2); original controlled-off **1506/318** (**+37/0**:
  8 baseline + 24 native + 5 extended; baseline 503=400/103, native 509=507/2, extended
  812=599/213); controlled on **1564/421** (controlled 161 = 58/103 unchanged; 0 losses),
  oracle **1985/1985**. Extended summary: known reader 88 (15 passed) / writer 91 (2 passed) /
  option 31 / supported-subset 612 (582/30); primary classes reader 80, writer 81,
  reader+writer 8, option 31, supported 612.
- **Gains (37 original):** `10915.md#1`, `3523.md#1`, `3534.md#1/#4/#5`, `6658.md#1`,
  `latex3-usrguide.md#16`, `tex-group.md#1`, `7003.md#1`, `7939.md#1`, `9555.md#1`,
  `latex-active-character-defs.md#1`, `latex-arg-newline.md#5`, `latex-csname.md#1`,
  `latex-def-delimited-args.md#1`, `latex-def-parameter-text.md#1/#2`,
  `latex-expandafter-csname.md#1`, `latex-font-blocks.md#1`, `latex-graphicx-boxes.md#6`,
  `latex-ifmmode-dollar.md#1`, `latex-inline-rule-centerline.md#1/#3`,
  `latex-macro-environment-end.md#1`, `latex-macro-name-tokens.md#1/#2`,
  `latex-opt-arg-state.md#2`, `latex-vbox-rules.md#1`, `translations.md#1/#2/#3/#4`,
  `1745.md#1`, `1905.md#1/#2/#3`, `3983.md#3` (8 baseline + 24 native + 5 extended).
- **Scope/limitations:** bounded macro preprocessor/reader covers macro families, active
  characters, delimited args/makeatletter, newif/ifmmode/toggles, csname/expandafter,
  boxes/rules/wrappers, siunitx and localized labels (CLI `-M lang=...`: de-DE, sr-Latn,
  german, en); virtual `filecontents`/`lstinputlisting` stay in memory only with no external
  file IO/network; aggregate work_bytes budgets pre-charge allocations/growth and fail
  `Fault.Format`. `auto_identifiers` defaults on and combines plus-wins with `raw_tex` (default
  off) via shared format specs and truthful `--list-extensions=latex` (`+auto_identifiers`,
  `-raw_tex`). Controlled-on `latex→native` is 257/258 (254/254 noncontrolled; only controlled
  `6873.md#1` remains because native `--citeproc` is unsupported), `latex+raw_tex→native` 23/23,
  `latex+auto_identifiers→html` 1/1 and `latex-auto_identifiers→html` 3/3. Preserves HTML,
  metadata-file, citeproc, mdoc and existing readers; not a full TeX/package/layout engine.

### Typed Markdown writer options proof (`q9-markdown-writer-options-proof/`, release SHA-256 `4f0151087e81e6cc327db63511973fdd67bb774d912035c9be6bb46b53e433dc`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1491/1491**
  (+8 focused writer-options/scale-budget tests in `markdown_writer_options_tests.blood` and
  `markdown_writer_scale_tests.blood`), compression **396/396**; embedded 88-case compat
  **86/88** row-identical (207B/365B vs 360B/628B; 30/44 names); CLI oracle self-check
  **166/166** exact and candidate **127/166 passed / 39 mismatched** with exact 166 IDs and
  0/0 delta.
- **Differential:** fixed+native **908/104** (**+1/0** vs q8; 1012 eligible, 1037 excluded;
  baseline 503=401/102, native 509=507/2; baseline gain `8437.md#3`); original controlled-off
  **1518/306** (**+12/0**: 1 baseline + 11 extended; baseline 503=401/102, native 509=507/2,
  extended 812=610/202); controlled on **1576/409** (controlled 161 = 58/103 unchanged; 0
  losses), oracle **1985/1985**. Extended summary: known reader 88 (15 passed) / writer 91
  (2 passed) / option 31 (11 passed) / supported-subset 612 (582/30); primary classes reader
  80, writer 81, reader+writer 8, option 31, supported 612.
- **Gains (12 original):** `8437.md#3`, `3615.md#1`, `3615.md#2`, `3619.md#1`, `3619.md#2`,
  `3619.md#3`, `3630.md#1`, `3674.md#1`, `3701.md#1`, `5495.md#1`, `6837.md#1`, `6837.md#3`
  (1 baseline + 11 extended).
- **Scope/limitations:** typed `markdown`/`markdown_strict`/`gfm`/`commonmark`/`commonmark_x`
  writers implement `--reference-links[=true|false]`, `--reference-location=block|section|document`
  and `--markdown-headings=setext|atx` with target/title/attribute dedup, normalized label
  collision/fallback, shortcut/collapsed/full links/images, metadata and table-caption refs,
  note/reference placement, wrapped definitions and setext/ATX behavior; indexed lookup keeps
  first-use order and per-scope resets with cumulative bounds 65,536 defs/labels, 2,000,000
  comparisons and 32 MiB bytes (over-budget exit 64). Preserves citation flags/options, typed
  HTML and output ordering; HTML footnote placement and plain inline-link behavior were still on
  existing paths at q9 (typed HTML placement is covered by the reference-location notes below).
  Option probes: reviewed 839 probes passed, local rerun 48 specs/2544 comparisons 0
  mismatches; reviewed indexed-reference profile improves instructions ~13.7x
  (6.881B/6.933B → 502.26M/507.16M).

### Typed Djot reader/writer proof (`q10-djot-proof/`, release SHA-256 `c5298260b9f3976ee9697ffce2c5a888925a2628955bbadb712d09af6727448b`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1512/1512**
  (+21 focused Djot reader/writer, HTML wrapper/span, CLI options/extensions/inference and
  routing tests), compression **396/396**; embedded 88-case compat **86/88** with only the two
  known list-inventory mismatches (212B/370B vs 360B/628B; +5 bytes for `djot`); CLI oracle
  self-check **166/166** exact and candidate **127/166 passed / 39 mismatched** with exact 166
  IDs and 0/0 delta.
- **Differential:** fixed+native **908/104** unchanged (1012 eligible, 1037 excluded; baseline
  503=401/102, native 509=507/2); original controlled-off **1525/299** (**+7/0**, all extended:
  `10459.md#1`, `10984.md#1`, `10984.md#2`, `11014.md#1`, `5793.md#1`,
  `5793.md#2`, `mdoc-Bl-column.md#1`; baseline 503=401/102, native 509=507/2, extended
  812=617/195); controlled on **1583/402** (controlled 161 = 58/103 unchanged; 0 losses),
  oracle **1985/1985**. Extended summary: known reader 88 (19 passed) / writer 91 (6 passed) /
  option 31 (11 passed) / supported-subset 612 (582/30); primary classes reader 80, writer 81,
  reader+writer 8, option 31, supported 612.
- **Gains (7 original):** `10459.md#1`, `10984.md#1`, `10984.md#2`, `11014.md#1`,
  `5793.md#1`, `5793.md#2`, `mdoc-Bl-column.md#1` (all extended).
- **Scope/limitations:** typed `djot` reader/writer with `.dj`-only inference (`.djot`
  input warns/defaults to Markdown, output to HTML), plus-wins `east_asian_line_breaks` and
  `sourcepos` options behind shared format specs, `--list-extensions=djot`, and exit-23
  rejection of unsupported extensions. HTML preserves existing multi-class span rendering,
  adds `abbr`/`underline`/`mark`/`kbd` mappings and unwraps single-child `wrapper="1"`
  Divs with attribute transfer (Typst `pagebreak` now emits Pandoc's
  `<hr class="page-break" />`). Bounds: reader input 16,777,216 bytes, depth 256, 2,000,000
  work ticks, 65,536 table cells/columns, 4,096 note expansions and 1,000,000 expanded note
  bytes; writer 2,000,000 work, 16,777,216 output bytes, 65,536 table cells. Docs cover the
  semantic subset rather than the full Djot specification (two documented synthetic parser-edge
  differences: invalid attribute-looking trailing `}` and contrived `.table` inline-`+`
  fallback; exotic source-position ranges may differ in exact columns). Legacy Document-backed
  inputs inherit `document_to_ast` limits.

### Native ipynb reader and writer proof (`q11-ipynb-proof/`, release SHA-256 `93aa82d8913cf0a0fd1dfc3d2bec5a3fdfa04210006ced4337af67a4455773fe`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1525/1525**
  (+13 focus tests covering CLI inventory/inference/validation, byte-exact native/markdown/
  org output, strict Markdown-cell preset, ANSI modes, JSON AST writer IDs/order, in-memory
  attachment roundtrip, missing-image exit 99, malformed exit 93, expanded-number/media
  budgets and generic Org cell/output rendering), compression **396/396**; embedded 88-case
  compat **86/88** with only the two known list-inventory mismatches (218B/376B vs
  360B/628B; +6 bytes for `ipynb`); CLI oracle self-check **166/166** exact and candidate
  **127/166 passed / 39 mismatched** with exact 166 IDs and 0/0 delta.
- **Differential:** fixed+native **908/104** unchanged (1012 eligible, 1037 excluded;
  baseline 503=401/102, native 509=507/2); original controlled-off **1527/297** (**+2/0**,
  both extended: `6367.md#1` ipynb→org, `7744.md#1` ipynb→native; baseline 503=401/102,
  native 509=507/2, extended 812=619/193); controlled on **1585/400** (controlled 161 =
  58/103 unchanged; 0 losses), oracle **1985/1985**. Extended summary: known reader 86
  (19 passed) / writer 91 (6 passed) / option 31 (11 passed) / supported-subset 614
  (584/30); two cases moved from known-reader unsupported to supported-subset.
- **Gains (2 original):** `6367.md#1`, `7744.md#1` (extended).
- **Scope/limitations:** native nbformat-4 typed `ipynb` reader/writer with `.ipynb`
  inference and `--ipynb-output=all|none|best`; generic class-driven Org cell/output
  rendering preserves normal Org attribute behavior outside those classes. Media and
  attachments stay in memory; unreferenced attachments are not re-emitted; generated cell
  IDs are deterministic valid v4-shaped UUIDs. Malformed notebooks fail exit 93 with
  `ipynb decoding error:` prefix and missing local writer images exit 99. Bounds: 64 MB
  aggregate input/media-work/output, 16,000,000 bytes/input, 20,000 cells, 10,000 outputs,
  JSON/value depth 128, 4,096 B/number, 1 MB aggregate expanded numbers, 32 MB encoded
  media. Limitations: nbformat 3 notebooks fail exit 93 unsupported nbformat; some malformed
  syntax diagnostics use a generic message while preserving exit 93/prefix; ipynb→HTML and
  ipynb→LaTeX inherit pre-existing shared writer gaps; Markdown cells use the documented
  typed Markdown preset; isolated reviewed probes cover 22/22 extra synthetic cases and
  57/69 broader cases with the 12 pre-existing HTML/LaTeX writer differences.

### Bounded custom CSL style proof (`q12-csl-style-proof/`, release SHA-256 `f0dc91b2f8032b462a78766bc7539a9f194cce20137e4a657befbfa4df6d6688`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1540/1540**
  (+15 CSL parser/render/budget/safety/CLI tests), compression **396/396**; embedded 88-case
  compat **86/88** row-identical (218B/376B vs 360B/628B); CLI oracle self-check **166/166**
  exact and candidate **127/166 passed / 39 mismatched** with exact 166 IDs and 0/0 delta.
- **Differential:** fixed+native **908/104** unchanged; original controlled-off **1527/297**
  unchanged (**0/0**); controlled on **1599/386** (controlled 161 = 72/89; **+14/0**
  controlled), oracle **1985/1985**. Controlled gains:
  `pandoc-citeproc-119.md#1`, `152.md#1`, `213.md#1`, `27.md#1`, `292.md#1`,
  `312.md#1`, `327.md#1`, `338.md#1`, `386.md#1`, `392.md#1`, `399.md#1`,
  `57.md#1`, `58.md#1`, `75.md#1`.
- **Scope/limitations:** local CSL 1.0 XML style interpreter on typed plain /
  `markdown-citations` citeproc routes via `--csl=FILE` or metadata `csl`; in-text
  citations, layouts, macros, conditionals, names/dates/labels/numbers, sorting, disambiguation
  and bibliography rendering share `CaBudget` (style parse/read, repeated citations, sorts,
  clones/index maps, bibliography append all charged). Local regular files only, bounded
  no-follow read (1 MiB max); remote URLs, DTDs, includes, invalid UTF-8, symlinks,
  directories, FIFOs and oversized files reject explicitly; missing style exit 99, legacy
  HTML custom CSL exit 64, budget overflow exit 64. No external style fetching or shared
  package extraction; isolated reviewed probes 7/7 exact numeric/author-year/link/
  superscript style outputs plus limits probes.

### Typed Textile reader/writer proof (`q13-textile-proof/`, release SHA-256 `135bf2237a8d03b449d714f7095bab0e581e6385b3becbcd96f860a5facd8ae7`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1549/1549**
  (+9 focused Textile reader/writer/options/CLI tests), compression **396/396**; embedded
  88-case compat **86/88** with only the two known list-inventory mismatches (226B/384B vs
  360B/628B; +8 bytes for `textile`); CLI oracle self-check **166/166** exact and candidate
  **127/166 passed / 39 mismatched** with exact 166 IDs and 0/0 delta.
- **Differential:** fixed+native **908/104** unchanged; original controlled-off **1538/286**
  (**+11/0**, all extended: `10414.md#1`, `11455.md#1`, `2465.md#1`,
  `3667.md#1`, `3916.md#1`, `4513.md#1`, `8487.md#1`, `9878.md#1`,
  `9878.md#2`, `figures-textile.md#1`, `figures-textile.md#2`); controlled on
  **1610/375** (controlled 161 = 72/89 unchanged; 0 losses), oracle **1985/1985**.
  Extended summary: known reader 77 (19 passed) / writer 89 (6 passed) / option 31 (11
  passed) / supported-subset 625 (595/30); Textile format recognition reclassified relevant
  cases from known-unsupported to supported.
- **Gains (11 original):** `10414.md#1`, `11455.md#1`, `2465.md#1`,
  `3667.md#1`, `3916.md#1`, `4513.md#1`, `8487.md#1`, `9878.md#1`,
  `9878.md#2`, `figures-textile.md#1`, `figures-textile.md#2` (all extended).
- **Scope/limitations:** typed `textile` reader/writer with shared format-spec extension
  handling (`ascii_identifiers`, `auto_identifiers`, `east_asian_line_breaks`,
  `gfm_auto_identifiers`, `old_dashes`, `raw_tex`, `smart`), truthful
  `--list-extensions=textile`, `.textile` inference, plus-wins validation and standard
  exit-23 diagnostics; writer output is intentionally identical across accepted writer
  toggles matching Pandoc. Bounds: reader 16,000,000 input bytes, depth 256, 4,000,000 work,
  65,536 table cells/columns, 4,096 aggregate note expansions/definitions and 1,000,000
  expanded note bytes (bounded note cycle/count expansion); writer 2,000,000 work,
  67,108,864 output bytes, 4,096 notes and 65,536 table cells. Covers the documented Textile
  semantic subset (blocks/signatures, attributes, headings, blockquotes/code/pre, lists and
  definition lists, tables, figures/captions, notes, links/images/spans, raw HTML/TeX,
  entities and smart punctuation); unsupported/exotic formatting corners remain outside
  the claim.

### Isolated CLI features v3 proof (`q14-cli-features-proof/`, release SHA-256 `d2a201464066158c6598e7d013d23ca731f79120e4e46b6862b8ee46974b0784`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1560/1560**
  (+11 focused CLI feature/boundary tests), compression **396/396**; embedded 88-case compat
  **86/88** with only the two known list-inventory mismatches (input/output inventory mismatch vs
  360B/628B); CLI oracle self-check **166/166** exact and candidate **139/166 passed /
  27 mismatched** with exact 166 IDs and **+12/0** status gains.
- **Differential:** fixed+native **908/104** unchanged; original controlled-off
  **1539/285** (**+1/0**: extended `6709.md#1`); controlled on **1612/373** (controlled
  161 = 73/88; **+1/0** controlled `6384.md#1`; extended known-unsupported-option
  passed 11→12); oracle **1985/1985**. CLI gains: `diag-directory-input`,
  `diag-directory-output`, `diag-empty-output`, `diag-missing-input`,
  `diag-missing-input-quiet`, `diag-output-parent-missing`,
  `infer-asciidoc-input`, `infer-xml-input`, `multi-input-duplicate-heading`,
  `prec-dash-after-separator`, `prec-dash-separator-second`, `prec-file-scope`.
- **Scope/limitations:** `--file-scope` typed multi-input Markdown per-file parsing with
  filename-namespaced IDs/link rewriting, cross-file heading/footnote behavior and duplicate
  warnings; AsciiDoc and generic XML typed readers plus inference; iterative bounded missing
  output-parent creation (64 levels) only after conversion succeeds, atomic writes and
  existing-file preservation on failure; Pandoc path diagnostics exit 1, invalid XML exit 44
  and repeated-stdin closed-handle diagnostics. Bounds: file-scope rewrite 2,000,000 input
  AST bytes/depth 256/200,000 work/500,000 generated bytes/4,096 files; AsciiDoc 2,000,000
  input bytes/depth 64/1,000,000 work/1,000,000 generated bytes/100,000 lines+blocks/
  200,000 inlines/10,000 metadata; XML 2,000,000 input bytes/1,000,000 token bytes/4,096
  attrs per tag/200,000 attrs/250,000 nodes/depth 64/500,000 work/1,000,000 generated
  bytes/100,000 blocks/200,000 inlines. AsciiDoc is a semantic subset, generic XML has no
  writer and loads no external entities; isolated reviewed probes passed 63/63 fixed and
  73/73 extra cases.

### CLI diagnostics and shift hardening proof (`q14b-diagnostics-shift-proof/`, release SHA-256 `05760e4a3e3bc80e9cbb1ef84924392eccff6228527c3508e4d1b8ffc97bd797`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1562/1562**
  (+2 scanner/JSON/shift regression tests), compression **396/396**; embedded 88-case
  compat **86/88** row-identical (input/output inventory mismatch vs 360B/628B); CLI oracle self-check
  **166/166** exact and candidate **148/166 passed / 18 mismatched** with exact 166 IDs and
  **+9/0** status gains.
- **Differential:** fixed+native **908/104** unchanged; original controlled-off
  **1539/285** unchanged (0/0); controlled on **1612/373** unchanged (73/88); oracle
  **1985/1985**; stderr raw differences 22→17. Gains:
  `diag-unknown-option-equals`, `diag-unknown-short-cluster`, `diag-bad-json`,
  `diag-bad-output-extension-spec`, `diag-bad-jats-extension-spec`,
  `diag-help-value`, `diag-version-value`, `diag-list-input-value`,
  `prec-shift-overflow`.
- **Scope/limitations:** structural option scanner (stripped unknown long option names,
  disallowed value diagnostics for flag options, accumulated known-before-unknown errors with
  single `Try bpandoc --help...` line, optional-boolean short cluster suffix rule, all
  unknown short chars reported); Pandoc-style malformed JSON parse diagnostics (exit 64,
  valid-shape errors keep generic malformed diagnostics); honest format/extension validation
  with lower-cased base/ext exact wording, unknown-base base-only errors, leading +/- syntax
  errors, asciidoctor warning before extension error; wrapping whitespace/hex/octal
  `--shift-heading-level-by` and wrapping heading-level addition. Retains current
  implemented writer extensions and `--reference-location`/`--markdown-headings` missing
  argument diagnostics. Remaining 18 CLI mismatches are truthful subset inventory/help rows
  and two highlight precedence cases; upstream parity unchanged.

### HTML smart reader proof (`q14c-html-smart-proof/`, release SHA-256 `48cc2245a2363e1ec757ea6daa618c4480749d50709b937d064172a585eca6cf`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1567/1567**
  (+5 HTML smart/regression tests including nested-depth bound failure), compression
  **396/396**; embedded 88-case compat **86/88** row-identical (input/output inventory mismatch vs
  360B/628B); CLI oracle self-check **166/166** exact and candidate **148/166 passed / 18
  mismatched** with exact 166 IDs and **0/0** status delta vs q14b.
- **Differential:** fixed+native **908/104** unchanged (0/0); original controlled-off
  **1539/285** unchanged (0/0); controlled on **1612/373** unchanged (73/88); command oracle
  **1985/1985**.
- **Scope/limitations:** `html+smart` reader smart punctuation on typed/legacy HTML routes
  (paired double/single `Quoted` nodes, unmatched quotes/apostrophes, dashes, ellipses,
  entities, `<title>`, inline `<code>` flattening, quote reset at inline boundaries;
  `<pre>`/`alt`/attributes unchanged); `html`/`html-smart` keep smart off; writer
  `smart` modifiers validate and are inert matching Pandoc; `--list-extensions=html/html4/html5`
  prints the exact 17-line Pandoc inventory (all 17 validated; `epub_html_exts` converts
  `epub:type` footnote/noteref notes; `task_lists`/`literate_haskell` match Pandoc's observed
  inert HTML-reader behavior); unknown extensions exit 23 with exact lower-cased diagnostics.
  Typed HTML inputs use the full option state on typed routes; legacy Document routes forward
  `smart`/`raw_html`/`raw_tex`/`native_spans`/`empty_paragraphs` to the legacy HTML reader.
  Bounds: quote stack and typed HTML AST depth capped by `AST_MAX_DEPTH`, tokenizer ops capped
  at 1,000,000, table 65,536 cells, raw-text scan work 8,000,000, the typed HTML reader's private
  heading-ID allocator (64 MiB precharged generated-byte cap, per-base suffix cursor + reserved
  set, direct `Fault.Format` propagation), and raw_html preprocessing expansion capped at 16x
  input + 64 KiB with a case-insensitive collision-free nonce marker. Failures exit 64 with no
  stdout. No broad HTML5/DOM expansion; exotic mixed adjacent quote runs not claimed;
  pre-existing base HTML writer differences unchanged.

### HTML math methods proof (`q15-math-proof/`, release SHA-256 `ede03ca5737af25ea92e0727b43e111883cea8eb2a90e141cb9e56b459260759`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1576/1576**
  (+9 math/CLI/metadata regression tests), compression **396/396**; embedded 88-case compat
  **86/88** row-identical (input/output inventory mismatch vs 360B/628B); CLI oracle self-check
  **166/166** exact and candidate **148/166 passed / 18 mismatched** with exact 166 IDs and
  **0/0** status delta vs q14c.
- **Differential:** fixed+native **908/104** unchanged (0/0); original controlled-off
  **1544/280** (**+5/0** extended: `3816.md#1`, `4639.md#1`, `5655.md#1/#2`,
  `6739.md#2`; known-unsupported-option passed 12→17; baseline 401/102, native 507/2,
  extended 636/176); controlled on **1617/368** controlled IDs unchanged (73/88); command
  oracle **1985/1985**.
- **Scope/limitations:** `--math-method` and legacy aliases (`--mathml`, `--mathjax`,
  `--katex`, `--webtex`, `--gladtex`) parse URLs/order/last-wins with per-occurrence
  warnings through the single warning route (plain warnings retained under `--quiet`);
  typed/legacy HTML math rendering with standalone assets, metadata math (title/author/date/
  pagetitle) and plain fallback warnings; no remote fetching or script execution; native TeX
  parser subset with bounded input/depth fallback; preexisting HTML writer differences remain.

### Strip-comments proof (`q16-strip-comments-proof/`, release SHA-256 `5852512b91df82208b81864d6a6efd65efd3b34eb7dc27104a18ef513fe55a08`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1583/1583**
  (+7 strip-comments/bound regression tests), compression **396/396**; embedded 88-case compat
  **86/88** row-identical (input/output inventory mismatch vs 360B/628B); CLI oracle self-check
  **166/166** exact and candidate **148/166 passed / 18 mismatched** with exact 166 IDs and
  **0/0** status delta vs q15.
- **Differential:** fixed+native **908/104** unchanged (0/0); original controlled-off
  **1546/278** (**+2/0** extended: `2552.md#1`, `7521.md#1`; known-unsupported-option
  eligible 29, supported-subset 627 (597/30); baseline 401/102, native 507/2, extended
  638/174); controlled on **1619/366** controlled IDs unchanged (73/88); command oracle
  **1985/1985**.
- **Scope/limitations:** `--strip-comments[=true|false]` optional boolean parsing/last-wins
  and exact invalid-value exit 6; Markdown/GFM/CommonMark/CommonMark_x/MarkdownStrict/Smart
  reader option on typed/Document routes; protected-context source preprocessing and AST
  comment cleanup (metadata/paragraphs/lists/headings/quotes/footnotes/tables/images),
  GFM/CommonMark raw-HTML scrubbing; HTML/JSON/native inputs untouched; over-depth explicit
  `Fault.Format`, deduplicated 4,000,000 work budget and linear malformed/unclosed comment
  scanning. Exotic parser-difference edge cases remain unclaimed.

### ipynb shared-writer follow-up proof (`q17-ipynb-followup-proof/`, release SHA-256 `b5871eb596d584f6ca363721890a67a06ef729fc8aa34f9ab866ab564d7f1d89`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1587/1587**
  (+4 follow-up writer/route tests), compression **396/396**; embedded 88-case compat **86/88**
  row-identical (input/output inventory mismatch vs 360B/628B); CLI oracle self-check **166/166**
  exact and candidate **148/166 passed / 18 mismatched** with exact 166 IDs and **0/0** status
  delta vs q16.
- **Differential:** all unchanged vs q16: fixed+native **908/104**, original controlled-off
  **1546/278**, controlled on **1619/366** (73/88), command oracle **1985/1985**.
- **Scope/limitations:** single `AstLatexOptions`/`render_ast_latex_with_settings` path
  threading DPI/citation mode/highlight with compatibility adapters; LaTeX code highlighting
  via bounded neutral token macros and conditional standalone preamble (fancyvrb/token
  definitions, graphicx, SVG fallback, pandocbounded, footnote macros), verbatim when
  highlighting disabled; typed HTML preserves code-block trailing newlines and supports JSON
  highlighter tokens; `--syntax-highlighting=none` JSON→HTML stays typed-direct. No TeX
  compiler was available locally (static preamble verification only); no Skylighting styles
  copied; legacy notebook reader not included in this item.

### Legacy ipynb notebook reader proof (`q18-legacy-ipynb-proof/`, release SHA-256 `825d2ccf2552b5f6e51523172694c5a423df2f2068f03a89e963672def713309`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1590/1590**
  (+3 legacy notebook tests), compression **396/396**; embedded 88-case compat **86/88**
  row-identical (input/output inventory mismatch vs 360B/628B); CLI oracle self-check **166/166**
  exact and candidate **148/166 passed / 18 mismatched** with exact 166 IDs and **0/0** status
  delta vs q17.
- **Differential:** all unchanged vs q17: fixed+native **908/104**, original controlled-off
  **1546/278**, controlled on **1619/366** (73/88), command oracle **1985/1985**.
- **Scope/limitations:** nbformat 1-3 worksheets/code/heading cells and legacy
  `stream`/`pyout`/`pyerr`/`display_data` outputs translate through the bounded v4
  pipeline with MIME key mapping, metadata keyvals, `--ipynb-output` behavior, in-memory
  media and exit-93 malformed-input diagnostics; nbformat >4 remains rejected; malformed
  legacy structural messages are generic in several cases.

### CSL note styles proof (`q19-csl-note-proof/`, release SHA-256 `810dddbe98e9801ee98b681f90447100aecb9836e79360111824c4adb6f43187`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1593/1593**
  (+3 note-style tests), compression **396/396**; embedded 88-case compat **86/88**
  row-identical (input/output inventory mismatch vs 360B/628B); CLI oracle self-check **166/166**
  exact and candidate **148/166 passed / 18 mismatched** with exact 166 IDs and **0/0** status
  delta vs q18.
- **Differential:** fixed+native **908/104** unchanged; original controlled-off **1546/278**
  unchanged (0/0); controlled on **1654/331** with controlled 161 IDs **108/53** (**+35/0**
  vs q18: full gain list in README); command oracle **1985/1985**. Original evidence probe
  suite **16/16** exact stdout/exit parity (plain and markdown-citations for 8 note-style
  documents).
- **Scope/limitations:** bounded `class="note"` CSL evaluation, note citation state
  (first/subsequent/ibid/ibid-with-locator/near-note, locators, first-reference-note-number,
  reset-citation-positions), punctuation placement, author-in-text narrative notes, in-note
  citations, locale/language subsets, rich metadata titles, names/substitute profiles,
  subsequent-author-substitute, chicago page ranges and shared `CaBudget` charges; Markdown
  reader/writer note and citation suffix support. Remaining limits: no display-group spans,
  full locale/Unicode collation catalog, full locator syntax, NBSP abbreviation handling, or
  custom CSL on non-plain/markdown-citations routes; no network/DTD/includes.

### Local family-folder cleanup proof (`q20-cleanup-proof/`, release SHA-256 `10757eaedf135fcd8869e63c1469f942a0240f2a59bf6c520f1132c0589acd2b`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1593/1593**
  (discovery unchanged), compression **396/396**; embedded 88-case compat **86/88**
  row-identical (input/output inventory mismatch vs 360B/628B); CLI oracle self-check **166/166**
  exact and candidate **148/166 passed / 18 mismatched** with exact 166 IDs and **0/0** status
  delta vs q19.
- **Differential:** all unchanged vs q19: fixed+native **908/104**, original controlled-off
  **1546/278**, controlled on **1654/331** (108/53), command oracle **1985/1985**.
- **Cleanup/verification:** 169 manifest family moves plus integration-added module/test
  mapping into `articles/`, `ast/`, `citeproc/`, `core/`, `html/`, `ipynb/`,
  `markdown/`, `outputs/`, `textile/`; production `format_spec.blood` renamed to
  `core/format_options.blood` with path references updated and no production `*_spec.blood`
  left under `apps/bpandoc` (compiler-side `*_spec.blood` out of scope); flagged comments
  reworded; `bdev gen-guide` regenerated `compiler/drive/guide_data.blood` and `--check` 0;
  third-party notices paths swept; ungraded grade-ledger entries added for `apps/bpandoc`
  and new package directories; `tools/kaizen-check --strict` exits 0 with real git history
  and no ratchet edits. Real release `markdown+smart` conversion matches Pandoc 3.15 exactly
  on stdout/stderr/exit (`<p>He said “hello” – it’s fine…</p>`).

### WHATWG named entity replacement proof (`q23-entities-proof/`, release SHA-256 `7ea852fda2191bb8a518734f3d0f9bd5e9f5d5c7cac10cfd72fcc051981d6ec5`)

- **Build gates:** `pkg/html` **13/13** tests, app/pkg check ok, lint 0 findings, targeted
  app/package tests **1597/1597** (+4 entity tests), compression **396/396**; strict kaizen
  passes with real history.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **148/166 passed / 18 mismatched** with exact 166
  IDs and **0/0** delta vs q20; fixed+native **908/104**, original **1546/278**, controlled on
  **1654/331** (108/53), command oracle **1985/1985**, all unchanged.
- **Scope/limitations:** 2,125 semicolon-terminated WHATWG entities with sorted table and
  UTF-8 values; `lang`/`rang` modern values; semicolon-required lookup and numeric decoder
  preserved (106 semicolonless legacy forms remain verbatim); package notice + root reference,
  README docs, independent tests (sortedness/digest/numeric); no `pkg/md` or shared
  extraction; dataset snapshot pinned to 2026-12-22.

### Clean-room math/list helper proof (`q24-cleanroom-proof/`, release SHA-256 `fb05b1db1c145a39971c0daeab314d0a43e0d76cfab89f2590c6914b6e346fd3`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1602/1602**
  (+5 original math/list regression tests), compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **148/166 passed / 18 mismatched** with exact 166
  IDs and **0/0** delta vs q23; fixed+native **908/104**, original **1546/278**, controlled on
  **1654/331** (108/53), command oracle self-check **1985/1985** kept distinct from tool
  report, all unchanged.
- **Scope/limitations:** independently implemented `shared/tex_symbols.blood` parser/event
  stream, man/RTF math emitters, RTF list scaffolding in `rtf/fields.blood` with original
  bounds (work 100,000 / events 4,000 / expanded bytes 65,536 / depth 128) and full escaped
  fallback on overflow; provenance updates in `THIRD-PARTY-NOTICES.md`; 5 regression tests.
  TeX math remains the bounded native subset; nested-list/flat-IR RTF edge cases remain
  pre-existing limits.

### Typed CSL output wiring proof (`q25-csl-wire-proof/`, release SHA-256 `9a42ea0aa5ea3504617a6dbc05e7c2774d565996dea0365b90df18a2fc9b442f`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1610/1610**
  (+8 wiring/reader/writer tests), compression **396/396**; embedded 88-case compat **86/88**
  row-identical (inventory mismatch vs 360B/628B); CLI oracle self-check **166/166** exact and candidate
  **148/166 passed / 18 mismatched** with exact 166 IDs and **0/0** status delta vs q24.
- **Differential:** fixed+native **908/104** unchanged; original controlled-off **1546/278**
  unchanged (0/0); controlled on **1665/320** with controlled 161 IDs **119/42** (**+11/0**
  vs q24: `10185.md#1`, `10185.md#2`, `6873.md#1`, `6890.md#1`, `7016.md#1`,
  `7042.md#1`, `8354.md#1`, `8364.md#1`, `9017.md#1`, `9021.md#1`, `9904.md#1`);
  command oracle **1985/1985**.
- **Probes/limits:** original evidence probes **43/43** pass (40 oracle comparisons plus 3
  explicit diagnostics); static standalone LaTeX checks confirm expected bytes, CSL macro/
  environment definitions, `calc`, brace/list balance and no CSL preamble for plain/cite-only
  docs; no local TeX engine (no actual LaTeX compilation). Scope: standalone HTML/native/JSON/
  LaTeX/JATS typed citeproc, conditional LaTeX CSL preamble and label encoding, shared HTML
  chrome/CSS, native/reference control escaping, JATS `element_citations` with preserved
  unsupported-extension diagnostics, RST citation roles/bibliography and LaTeX citation
  bracket/brace-group reader support; prior CSL locale/collation/locator/display-block limits
  and rich-title/placeholder-Div HTML limits remain.

### pkg/epub borrowed chapter API proof (`q26-pkg-epub-proof/`, release SHA-256 `b1e80df5d65dcf85989a13841db16778bb8ebdc4f9d1e9ed4c006caaaa048c68`)

- **Package/app gates:** `pkg/epub` **9/9** tests, check ok, lint 0 findings, targeted
  app/package tests **1613/1613** (+3), compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **148/166 passed / 18 mismatched** with exact 166
  IDs and **0/0** delta vs q25; fixed+native **908/104**, original **1546/278**, controlled on
  **1665/320** (119/42), command oracle **1985/1985**, all unchanged.
- **Scope/limits:** borrowed `view str` title + `[u8]` XHTML `ChapterInput`, fixed
  four-entry ZIP reservation (`DEFAULT_MAX_ENTRIES - 4`), private app call-site adaptation,
  README/test coverage; lifetimes are caller-managed and no shared package extraction is
  introduced.

### ANSI terminal writer proof (`q27-ansi-proof/`, release SHA-256 `c92fb83107180d3b77c6a2f88aefb7a255fdf824c408899d4cbce1779141e702`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1622/1622**
  (+9 ANSI tests), compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** same two inventory mismatches (tool output list then differed
  from oracle 628B due to added `ansi`; now byte-identical 628B); CLI oracle self-check **166/166** exact and candidate
  **149/166 passed / 17 mismatched** with exact 166 IDs and **+1/0** (`inventory-output-ansi`;
  stderr raw 16); fixed+native **908/104** unchanged; original controlled-off **1548/276**
  (**+2/0** extended `10149.md#1`, `10149.md#2`; known-unsupported writer passed 6→8);
  controlled on **1667/318** with controlled 161 IDs **119/42** unchanged; command oracle
  **1985/1985**.
- **Probes/limits:** original byte-only probe **13/13** passed (raw `cmp` with escaped diffs
  only; no raw terminal sequences printed) covering styles, links, code, blocks, wrapping,
  standalone metadata, tables, notes, safety sanitization and oversized-width rejection.
  Scope: typed ANSI writer via shared plan, SGR/OSC 8 output, URL-index table, control
  sanitization, 16 MiB intermediate budget, 64 MiB output cap, 1,048,576 column cap and
  documented limits (raw TeX math, plain code style, rejected templates, inert
  east-asian option, caption flattening limits).

### Syntax-highlighting parity proof (`q28-highlight-proof/`, release SHA-256 `8e35d53995c1ed859f44eed8ca6a913e9ccbe610febfa3fb6b627d7060ae6668`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1627/1627**
  (+5 syntax-highlighting tests), compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **149/166 passed / 17 mismatched** with exact 166
  IDs and **0/0** delta vs q27 (stderr raw 16); fixed+native **908/104** unchanged; original
  controlled-off **1548/276** unchanged (known-unsupported writer 8); controlled on
  **1667/318** with controlled 161 IDs **119/42** unchanged; command oracle **1985/1985**.
- **Probes/limits:** original parity certification **7/7** checks passed (valid-language
  fragment matrix 144/144, legacy CLI interactions 31/31, standalone 24/24, typed dispatch
  27/27, explicit unsupported-style diagnostics); extended fragment probe 198/204 with the
  same 6 known pre-existing differences (4 malformed Python multiline-string recovery cases,
  2 Markdown `{.c++}` attribute cases); parser/flag-value/action probe 103/104 exact against
  Pandoc 3.15 (sole remaining difference: unsupported Slidy output). Scope: canonical
  `CliParseResult`/`CliError.warning/notice` carriage puts deprecated highlight warnings in
  argv order even under `--quiet` while notices remain quiet-controlled; structural errors win
  with pending warnings suppressed; `--version`/`-v` prescan and first semantic action stop
  processing; deferred highlight-style validation preserves action/format error ordering;
  shared default/idiomatic/none modes across HTML/LaTeX/Beamer/Reveal.js with typed routing,
  Beamer/Reveal options, LaTeX token/listings paths, HTML tokenizers/standalone styles and
  typed HTML no-highlight direct routing. Limits: bounded native tokenizer subset (not full
  Skylighting; other languages fall back plain), neutral TeX token macros without Skylighting
  color payloads, no GPL Skylighting styles/code/themes/fixtures copied, no local TeX engine
  (static/oracle checks only), unsupported named styles/custom theme paths reject exit 6,
  and highlight-list options remain unsupported.

### Metadata-file validation and invocation budgets proof (`q29-metadata-proof/`, release SHA-256 `5f6c8baa3a0e6276e7d7ae44fd4e038ea11edb0af2da323f783a115d67dcefe3`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1638/1638**
  (+11 metadata-file tests; 23/23 metadata-file core/CLI tests), compression **396/396**;
  strict kaizen passes.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **149/166 passed / 17 mismatched** with exact 166
  IDs and **0/0** delta vs q28 (stderr raw 16); fixed+native **908/104** unchanged; original
  controlled-off **1548/276** unchanged; controlled on **1667/318** with controlled 161 IDs
  **119/42** unchanged; command oracle **1985/1985**.
- **Probes/limits:** original duplicate/tag/alias/complex-key probe **24/24** exact
  status/stdout/stderr; extended 576-case corpus **571/576** exact with the same 5 known
  malformed-YAML parser wording/position differences. Scope: app-local
  `metadata/pandoc.blood` (budgets/sink/canonical keys/alias scan),
  `metadata/positions.blood` (bounded preorder source positions) and
  `metadata/validate.blood` (post-order validation and conversion) with
  `MetadataFileError.detail` rich snippets, one invocation-wide `MfBudget` shared across
  files, total-size check before parsing the crossing file, 32,000,000 work ticks,
  12,000,000 intermediate bytes, 4,000,000 diagnostic bytes, 10,000 aliases, 1,000,000 nodes,
  8,000,000 expanded bytes, O(n) child walking and explicit limit failures; no shared
  `pkg/yaml` edits, no PR595 patch. Limits: 5 malformed-YAML syntax wording/position
  differences remain parser-specific; custom tags unresolved; huge numeric canonicalization
  caps (exponents >18 significant digits/10^18 and BigInt work/intermediate) documented.

### Markdown warning prefilter optimization proof (`q30-warnprefilter-proof/`, release SHA-256 `9881ea58a76fe632561a0fac207a4f2ba04eb72850dcdc11aacba139bafa6b38`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1641/1641**
  (+3 permanent `markdown/markdown_warning_prefilter_tests.blood` tests), compression
  **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **149/166 passed / 17 mismatched** with exact 166
  IDs and **0/0** delta vs q29 (stderr raw 16); fixed+native **908/104** unchanged; original
  controlled-off **1548/276** unchanged; controlled on **1667/318** with controlled 161 IDs
  **119/42** unchanged; command oracle **1985/1985**.
- **Probes/profile/limits:** reviewed `optimization.patch` SHA-256
  `e5c911e11a431a09fd6156157954157323be687073740258d53f5f8eac596c64` integrated alone in
  `main.blood`; conservative `markdown_input_may_warn` skips only the impossible warning
  reparse (`{` or `[` + `\r*` + `^`), never the actual Markdown reader; consolidated
  helpers preserve multi-file/stdin/`--file-scope` warnings without extra buffer clones.
  Hot-path `blood profile` smoke on reviewed large Markdown fixture (`-t docx`, 5 runs + 2
  warmups, host load 13.53): insns **161.80M → 104.66M**, allocs **43.7K → 38.0K**, wall
  median **9.75ms → 6.55ms**. Limits: brace/footnote-trigger inputs still pay the conservative
  scan plus warning pass; prefilter depends on audited warning-source invariants; stack
  sampling unavailable and timing dispersion load-sensitive (deterministic instruction/alloc
  counts primary).

### ipynb local image embedding and resource policy proof (`q31-ipynb-images-proof/`, release SHA-256 `ababb2da683c23200daf541a76049730828e87e96aaba8ba926b079e96e21953`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1648/1648**
  (+7 ipynb resource-policy/image tests: 5 reviewed + 2 hardening), compression **396/396**;
  strict kaizen passes.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **149/166 passed / 17 mismatched** with exact 166
  IDs and **0/0** delta vs q30 (stderr raw 16); fixed+native **908/104** unchanged; original
  controlled-off **1548/276** unchanged; controlled on **1667/318** with controlled 161 IDs
  **119/42** unchanged; command oracle **1985/1985**.
- **Probes/limits:** reviewed rev2 patch SHA-256
  `b2f7254b605558bfb473742f358ba440ba3caa0ee77d587eda07efc7ac203740` integrated with
  family-path/context adaptations only plus explicit hardening: resource-policy probe
  **108/108** exact oracle parity, **4/4** non-ipynb rejection checks, **4/4** safety bounds;
  local-image regression **139/139** exact parity (including synthetic fixture parity, 14
  old-baseline matches) and **4/4** safety; hardening probe **6/6** (embedded NUL including
  rendered `%00` rejects before Fs with exit 64, sandbox NUL exit 99, path attempts 4,095
  still exit 99 while 4,096 cap exits 64, non-ipynb rejection and benign conversion). Scope:
  typed notebook local images only from rendered cells/outputs through active `std.sys.Fs`,
  percent-decoded lookup with raw URL keys, MIME mapping, repeats/dedup, 76-column base64,
  ipynb + explicit-include shared CLI `--sandbox`/`--resource-path`, sandbox denial before Fs
  on every ipynb route, explicit CLI input/metadata/template/include/filter reads allowed, 256 distinct files /
  24,000,000 raw read bytes / 32,000,000 encoded bytes / 4,096 aggregate path attempts,
  embedded-NUL rejection before Fs, no network fetch. Limits/gaps: `--sandbox` is a
  tool-level policy, not OS/filesystem confinement; unsandboxed output embeds absolute,
  parent (`../`) and symlink-reachable files; `--resource-path` is not a confinement
  boundary and joins are not normalized; output images load even with
  `--ipynb-output=none`; safety caps stricter than Pandoc; POSIX path lists verified only.

### Typed AST DOCX mapper proof (`q32-typed-docx-proof/`, release SHA-256 `3a356a615ce804e11ddac275994847bcf2a54c5b2ae9bafee4a049df72bf0480`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1656/1656**
  (+8 routing/DOCX tests), compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **149/166 passed / 17 mismatched** with exact 166
  IDs and **0/0** delta vs q31 (stderr raw 16); fixed+native **908/104** unchanged; original
  controlled-off **1548/276** unchanged; controlled on **1667/318** with controlled 161 IDs
  **119/42** unchanged; command oracle **1985/1985**.
- **Probes/limits:** reviewed `01-typed-ast-docx.patch` (`ff0fd292...`) and
  `02-typed-ast-docx-tests.patch` (`fee349bc...`) integrated; `merge_ast_documents` fast
  path is only `empty target && src.meta.len() <= 1 -> return src`, otherwise original
  general merge (duplicate metadata regression test passes). Synthetic fixture probe
  **46/46**: Markdown/JSON DOCX identical and deterministic, six-entry ZIP integrity,
  `xmllint` all XML parts, Pandoc 3.15 DOCX readback JSON/plain (rich runs/lists/styles,
  tables/notes/links/images/math/Div fallbacks, no `:::` or cell concatenation), bounds and
  escape tests. Limits: native tables/notes/links/images/bookmarks/math/style definitions
  remain shared-model extensions; raw HTML/XML dropped; DOCX input/reader and Document-input
  IR mapper minimal; bounded preflight/output caps stricter than Pandoc.

### Typed EPUB writer proof (`q33-typed-epub-proof/`, release SHA-256 `8336e565348155c0bf79e92b7398dcdb1bc3ed117c5dc6c7b6ba8aac0ec47f00`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1661/1661**
  (+5 typed EPUB/HTML/Markdown tests), compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **149/166 passed / 17 mismatched** with exact 166
  IDs and **0/0** delta vs q32 (stderr raw 16); fixed+native **908/104** unchanged; original
  controlled-off **1548/276** unchanged; controlled on **1667/318** with controlled 161 IDs
  **119/42** unchanged; command oracle **1985/1985**.
- **Probes/limits:** reviewed `01-typed-epub-bounds-and-xml-safety.patch` (`19a1702d...`)
  integrated alone (item 34 held separate); synthetic Markdown fixture EPUB verified
  deterministic bytes, `unzip -t` integrity, `xmllint` validity on all four XML/OPF/XHTML/
  NCX entries, expected XHTML content and no `:::` markers, plus Pandoc 3.15 EPUB readback
  JSON/plain retaining Header/Table/Note/CodeBlock/lists/DefinitionList/BlockQuote/Link/Image/
  Math/Strong/Emph/Div rich structure. Scope/limits: one chapter per archive; `pkg/epub`
  borrowed `ChapterInput` API retained; title/lang metadata only with fixed deterministic
  identifier/modified; external image refs only (no embedded media); raw HTML/XML escaped as
  text in XHTML; no cover/fonts/title-page/EPUB options; no shared package changes.

### Shared Markdown/HTML optimizations proof (`q34-shared-opt-proof/`, release SHA-256 `318b4d693a4ae3bc96c61e7df73de2f930f9692508f7c523dbd05b234aa94c83`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1668/1668**
  (+7 shared optimization regressions), compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **149/166 passed / 17 mismatched** with exact 166
  IDs and **0/0** delta vs q33 (stderr raw 16); fixed+native **908/104** unchanged; original
  controlled-off **1548/276** unchanged; controlled on **1667/318** with controlled 161 IDs
  **119/42** unchanged; command oracle **1985/1985**.
- **Independent benefit/limits:** reviewed patch SHA-256
  `9213c7d921dc057ab04175ba6c57a428175e0a932f98ec4a8c783c76eb503bc0`; typed-alone q33 vs
  q34 proof releases on large fixture (`blood profile`, 5 runs + 2 warmups): HTML insns
  140.46M→103.40M, allocs 91.1K→39.0K, wall 12.04→9.78ms; EPUB insns 150.69M→114.52M,
  allocs 91.1K→39.1K, wall 13.04→10.41ms; byte-identical HTML/EPUB outputs. Fast paths cover
  Markdown reader trim/display/raw lines, inline text/heading-ID bases and HTML escaping/
  wrapping/inline/metadata skip; evidence 1627-case differential matrix 0 diffs; no shared
  package edits. Limits: fast paths rely on audited marker/control/wrap invariants; no new
  full fuzz matrix; hidden/internal and multi-input duplicate-metadata behavior remains
  covered by existing suites/differentials.

### ODT and OpenDocument parity proof (`q35-odt-odf-proof/`, release SHA-256 `dfc4300bdde96011afd54d26ebddfead78912757af3a2f299274bac37625fa8b`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1679/1679**
  (+11 ODT/OpenDocument/template tests), compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **149/166 passed / 17 mismatched** with exact 166
  IDs and **0/0** delta vs q34 (stderr raw 16); fixed+native **908/104** unchanged; original
  controlled-off **1548/276** unchanged; controlled on **1678/307** with controlled 161 IDs
  **130/31** (**+11/0**: `11301.md#1`, `11301.md#2`, `11301.md#3`, `11301.md#4`,
  `2623.md#1`, `opendocument-styles.md#1`, `opendocument-styles.md#2`,
  `opendocument-styles.md#3`, `opendocument-styles.md#4`, `opendocument-styles.md#5`,
  `opendocument-styles.md#6`); command oracle **1985/1985**.
- **Probes/limits:** reviewed replacement patch SHA-256
  `d863587682c5749b282929da34199e7dbaaf309eee91351acdf503ab46ed4ddd`; review probes passed:
  rich OpenDocument byte-identical to Pandoc 3.15 (sha256 `0b2f685f...`), rich ODT ZIP/XML
  `xmllint` clean and Pandoc ODT readback with 17 known image/code diff lines, `2623.md#1`
  exact match, highlight matrix exact, one-root MathML formula XML + 4,000-line annotation
  roundtrip, repeated 256/distinct 512 `-V` OpenDocument templates, RTL template byte match
  (`8eea5a21...`), huge highlighted line/block exit 64 with 0 output bytes. Scope:
  ODT reader paragraph-style/math/annotation/bookmark fixes and OpenDocument
  highlighting/RTL/combined styles/Figure styles/template fragments with shared linear bounded
  template variable grouping. Limits: external ODT images only, plain ODT code, ODT reader
  style gaps in table cells/headings, writer-only OpenDocument/no reader or `fodt`, bounded
  template variable/abstract subset, highlighter language subset, existing Pandoc ODT reader
  limitations, no shared package changes.

### LaTeX writer fidelity proof (`q36-latex-writer-proof/`, release SHA-256 `abf3281bc51130be88ae603375fae1c4a77297e66122f857778f73585d9a035e`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1691/1691**
  (+12 LaTeX/routing tests), compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **149/166 passed / 17 mismatched** with exact 166
  IDs and **0/0** delta vs q35 (stderr raw 16); fixed+native **916/96** (+8 baseline);
  original **1566/258** and controlled on **1696/289** with exact **+18/0** IDs
  (`2874.md#2`, `4254.md#1`, `4558.md#1`, `4558.md#2`, `5340.md#1`, `7272.md#1`,
  `8219.md#1`, `9350.md#1`, `11936.md#1`, `1629.md#1`, `3422.md#1`, `4880.md#1`,
  `5420.md#1`, `6360.md#1`, `6821.md#1`, `7497.md#1`, `7497.md#2`, `9366.md#1`);
  controlled 161 unchanged **130/31**; command oracle **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256
  `97bfdb5b8e0979a6870f7d9d34942521c5570cf1449a07d491c2539c8fc6df0e`; HTML/RST direct
  typed LaTeX routing; bounded inline code/delimiters, `\VerbBar{}`/CRLF, closing-env
  fallback, deferred table notes, math comments/display env, URL/ID anchors, longtable caption
  variants and standalone preamble detection; 61 synthetic LaTeX writer tests. Limits: no local
  TeX engine (exact-output/oracle/static validation only); 14 writer-target residual edge
  mismatches remain documented in reviewed report; bounded depth/note/table/output rejection;
  no shared package edits.

### Native Org reader fidelity proof (`q37-orgfid-proof/`, release SHA-256 `4bdcdea412e840f4676748ceb4454123d2196f5069ce30eec727cc4ed423a382`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1695/1695**
  (+4 Org/routing tests), compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **149/166 passed / 17 mismatched** with exact 166
  IDs and **0/0** delta vs q36 (stderr raw 16); fixed+native **930/82** (+14 baseline);
  original **1581/243** and controlled on **1711/274** with exact **+15/0** IDs (`10836.md#1`, `11188.md#4`, `3314.md#1`, `3499.md#1`, `4186.md#2`, `4885.md#1`, `6441.md#1`, `8201.md#1`, `8204.md#2`, `8204.md#3`, `8302.md#1`, `8659.md#1`, `8659.md#2`, `9042.md#1`, `9042.md#2`);
  controlled 161 unchanged **130/31**; command oracle **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256
  `2802503322e2d82b6af66ab51671ffb2cdf428cd2da06e9fbf051399214a0ba9`; typed Org AST/
  metadata matches Pandoc exactly on all 19 targeted bucket IDs; four remaining excluded CLI
  rows (`7329.md#4`, `9279.md#2–4`) have exact reader ASTs and differ only in typed-Markdown
  writer formatting. Stress: display-column grapheme grid slicing, repeated 20k unmatched
  math/cite/src openers linear, unbalanced nesting/65,537-cell rejects bounded, 65,536 pipe
  cell cap and 4,000,000 inline work caps. Scope: Org math/LaTeX environments, inline src/
  export omission, abstract metadata, custom blocks, file URI normalization, list indentation,
  grid/pipe table bounds, bare/bracketed citations; legacy routes remain structural subset;
  writer fidelity beyond reader-required paths out of scope; no shared package edits.

### Native DOCX table model proof (`q38-docx-tables-proof/`, release SHA-256 `78bb2bf624a6f9f2461eec59f7fc0ccec003bb121f07c4d514ed93f9326934ee`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1708/1708**
  (+13 pkg/app DOCX table tests; pkg/docx tests included), compression **396/396**; strict
  kaizen passes.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **149/166 passed / 17 mismatched** with exact 166
  IDs and **0/0** delta vs q37 (stderr raw 16); fixed+native **930/82** unchanged; original
  **1581/243** unchanged; controlled on **1711/274** with controlled 161 **130/31** unchanged;
  command oracle **1985/1985**.
- **Probes/limits:** reviewed `pkg/docx` patch (`49006523...`) + bpandoc patch
  (`701922e3...`) integrated together with `Document.blocks` and all callers updated.
  DOCX table probe **30/30**: deterministic ZIP/XML, six-part `unzip -t`/`xmllint`, native
  table/header/grid/alignment/rich runs/block order, span/nested/caption markup, Pandoc 3.15
  DOCX readback of Table/Strong/Emph/alignments/rowspan/colspan/nested table/block order,
  non-table byte/readback parity vs prerequisite, grid omissions/padding/legacy flattening,
  65,536-cell accept and over-limit/malformed span/read-overflow exit 64 with zero output.
  Limits: notes/links/images/bookmarks/math still need shared model extensions; TableBody
  head/foot rows emit as normal rows; captions are paragraphs not `w:tblCaption`; default
  table widths/styles; custom styles raw; raw HTML/XML dropped.

### App-only ordered delimiter and list looseness proof (`q39-residuals-proof/`, release SHA-256 `8552a4ec8297ad49885cabab22c0506b345eea536f3fda0835ef9f5bb55f3b34`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1710/1710**
  (+2 CommonMark/Markdown reader tests), compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **149/166 passed / 17 mismatched** exact 166 IDs
  **0/0** delta vs q38 (stderr raw 16); fixed+native **930/82**, original **1581/243**,
  controlled on **1711/274** (controlled 130/31), command oracle **1985/1985**, all unchanged.
- **Probes/limits:** reviewed app-only patch SHA-256
  `98683d69a22922d7a29b154bf81cd9dc1bbef1fc21957b6e7c9d2a973dcec85c`; no public #1113 or
  `pkg/md` edits. 114-probe matrix fixed 6 IDs/0 regressions (10 fixed with excluded scanner
  variant); item source spans distinguish loose parent/nested blanks and ordered Period vs
  OneParen delimiters. Remaining shared scanner residuals: mixed bullet markers, nested empty
  items after blank lines, indented empty-item continuation, empty-bullet code block; logic to
  preserve during later reader extension reconciliation including `four_space_rule`.

### Writer extension semantics proof (`q40-writer-ext-proof/`, release SHA-256 `051f264d2b669193ef99ead3530237c6113d0d39c4d9fcda07fd9af32239510a`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1722/1722**
  (+12 writer-extension tests), compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI oracle
  self-check **166/166** exact and candidate **149/166 passed / 17 mismatched** exact 166 IDs
  **0/0** delta vs q39 (stderr raw 16); fixed+native **930/82** unchanged vs q39; original
  controlled-off **1631/193** (+50/0) and controlled-on **1762/223** (+51/0 including
  `11046.md#1`) with 0 losses; controlled 161 **131/30**; combined vs 67ccfe17 baseline
  **+83 original / +95 controlled**, 0 losses; command oracle **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256
  `ac080290aec44ee1e1dfda94b0bc876ba073784cf79bf05b30ddfeb0022ccd41`; reconciled with
  item36 LaTeX fidelity, EPUB XHTML, highlight modes, item39 list/ordered-delimiter fixes and
  routing. Writer extension semantics: Markdown full implemented switch inventory including
  `four_space_rule`/`gutenberg`/`smart`, strict 5-switch allowlist, plain
  `four_space_rule`/`gutenberg`/`smart`, Typst/LaTeX/RST `smart`, HTML inert
  `smart`/`raw_html`+`empty_paragraphs`; pipe-table width/padding preflight bounded at
  4,000,000 work with exit 64 overflow; typed standalone Markdown strict TOC lists bounded.
  Limits: 14 reader/input-route residual target IDs remain (2228#1, 4529#1, 6958#1, 7743#6/#8,
  7847#1, 8689#1, 9047#2/#3, emoji#1/#2, macros#1/#6/#7); standalone GFM/CommonMark TOC
  rejected; pipe overflow exit 64; legacy plain Quoted flattening limit; no shared packages.

### Muse reader/writer proof (`q41-muse-proof/`, release SHA-256 `ef5ae7317976f084617e1ff94aeebb1046f043be4e16679fd981d087aa19e31b`)

- **Build gates:** `check` ok, `lint` 0 findings, targeted app/package tests **1730/1730**
  (+8 Muse tests), compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** (Muse list bytes 244B/394B vs 360B/628B, 0 other
  changes); CLI oracle **166/166**, candidate **149/166** exact 166 IDs **0/0** vs q40
  (stderr raw 16); fixed+native **930/82** unchanged; controlled-off **1635/189** (+4/0) and
  controlled-on **1766/219** (+4/0; controlled 161 **131/30**) with exact `4172.md#1`,
  `4172.md#2`, `5107.md#1`, `5107.md#2`; cumulative vs 67ccfe17 **+87 original /
  +99 controlled**, 0 losses; command oracle **1985/1985**.
- **Focused probes/limits:** reviewed patches SHA-256 `36f3b3e8...` (code),
  `7032bc2e...` (tests), `26aa25b4...` (docs); reader **228/228**, writer JSON **18/18**,
  writer roundtrip **227/232**, routes **10/12**, wrap **5/5**; `--list-extensions=muse`
  matches (`+amuse/-ascii_identifiers/+auto_identifiers/-east_asian_line_breaks/
  -gfm_auto_identifiers`), 36 input/49 output list lines. Limits: generic exit-64 malformed
  diagnostics; 3 indented note-continuation block-marker + 2 Unicode grid reader edge
  gaps; 5 writer roundtrip mismatches; legacy Muse→plain DefinitionList indentation and
  md→muse quote/example literal wrapping; custom templates unsupported; no shared pkg edits.


## Typed reader extension tests

`markdown/reader_extension_tests.blood` covers the added reader-side extension behavior
(alerts, emoji, wikilinks, mark, TeX backslash math, bare autolinks, spaced references,
list/ATX/four-space rules, ASCII identifiers, input-path rebasing, line_blocks with NBSP
indentation, indented continuations, blank rows, block-like continuation text, inline
formatting, pipe-table precedence and on/off/plus-wins toggles, bounded 4,096-line stress,
NBSP pre-growth budget and oversized fallback preserving following tables, CommonMark
sourcepos, HTML raw_html/raw_tex/native_spans/empty_paragraphs, and LaTeX latex_macros) with
synthetic positive/negative/ordering probes. It also includes focused scaling/bounded-scan tests at
several sizes: unicode long-line CommonMark sourcepos, repeated unmatched wikilinks/marks/
TeX math/dollar math/HTML raw-TeX runs, metadata exactly-once rebasing, shared multi-file
rebase prefix-expansion budgets and excessive input paths without touching referenced
resources; exhaustion now fails explicitly with the reused 500,000-byte
`FILE_SCOPE_MAX_OUTPUT_BYTES` aggregate output limit and exit 64, asserted with empty stdout
and no output file for both multi-file and `--file-scope` CLI regressions (no silent link
skipping or partial input rebasing). Emoji uses an original curated 208-entry/215-shortcode subset in
`shared/emoji.blood` (Unicode code points authored for this project; no copied GPL/CC/GitHub
mapping table; unknown shortcodes stay literal). CommonMark sourcepos limits:
top-level paragraph wrapper Divs, heading data-pos and inline Str/Space/emphasis/strong/
strikeout Spans; list/container wrappers, other block kinds and punctuation-split inline
tokens are approximate or unannotated. It does not read upstream fixture files or external
resources.

### Reader extensions proof (`q42-reader-ext-proof/`, release SHA-256 `2c4070d1f6945b9a961b1f67bb2d72986dbcff605429f7820c42a33efd68766c`)

- **Build gates:** `check` ok, `lint` 0 findings, app/package tests **1745/1745** (+15),
  compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical to q41; CLI oracle **166/166**, candidate
  **149/166** exact 166 IDs **0/0**; fixed+native **931/81** (+1 `gfm.md#4`); controlled-off
  **1674/150** (+39/0) and controlled-on **1807/178** (+41/0; controlled 133/28) vs q41, all
  37 expected controlled + 35 original target IDs pass; cumulative vs 67ccfe17 **+126
  original / +140 controlled**, 0 losses; command oracle **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256 `711c76ca...`; external rebase probes show
  multi-file/`--file-scope` exit 64, 0 stdout, exact stderr, no `-o` file on over-budget
  500,000-byte expansion and exact-once targets on success. Limits: sourcepos approximates
  container/non-paragraph/punctuation-split nodes; curated emoji subset; rebase preserves
  `..`; residual `7743.md#3` writer mismatch; no shared package edits.

### Typed Markdown table fidelity proof (`q43-md-tables-proof/`, release SHA-256 `0e625eadd91de95250b19717814d32818e2e56e4edeb56861900f4651d76d226`)

- **Build gates:** `check` ok, `lint` 0 findings, app/package tests **1752/1752** (+7),
  compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical to q42; CLI oracle **166/166**, candidate
  **149/166** exact 166 IDs **0/0**; fixed+native **940/72** (+9/0); controlled-off
  **1685/139** (+11/0) and controlled-on **1820/165** (+13/0; controlled 135/26) vs q42,
  all 25 focused table/caption/Latex target IDs pass, 0 losses; cumulative vs 67ccfe17
  **+137 original / +153 controlled**, 0 losses; command oracle **1985/1985**.
- **Probes/limits:** reviewed patches SHA-256 `cbe42f5b...` and `f6a565ea...`; tests cover
  caption before/after tables, attribute-only captions, header-derived alignment/relative
  widths, canonical grid spans/block cells, degenerate pipe headers, definition-list
  caption lookalikes, repeated caption scan and 65,537-cell bounds, plus LaTeX table
  caption/header/foot/body cell semantics. Limits: table dimensions/work and caption scans
  stay bounded; no shared package edits.

### Typed Markdown writer parity proof (`q44-mdwriter-proof/`, release SHA-256 `b502d07d83f9809e72afd54f8b43c9af5e71d90a95d6a9424c1dfc3ade2ef535`)

- **Build gates:** `check` ok, `lint` 0 findings, app/package tests **1764/1764** (+12),
  compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical to q43; CLI oracle **166/166**, candidate
  **149/166** exact 166 IDs **0/0**; fixed+native **953/59** (+13/0); controlled-off
  **1698/126** (+13/0) and controlled-on **1833/152** (+13/0; controlled 135/26) vs q43,
  writer 6 and Org 19 target IDs plus all item 43 IDs pass, including `7329.md#4` and
  `9279.md#2/#3/#4`, 0 losses; cumulative vs 67ccfe17 **+150 original / +166 controlled**,
  0 losses; command oracle **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256 `2cf242b9...`; table notes/references emit once,
  grid cells render once with bounded reflow, padded multiline/grid work rejects before
  growth, CRLF/lone-CR fences and Pandoc multiline row spacing covered; limits line-level
  grid narrowing, baseline simple preserve SoftBreak behavior, bounded table work/cells; no
  shared package edits.

### Typed man writer proof (`q45-man-proof/`, release SHA-256 `c4b26280015c193d1bd5d74c13bfd29ae97da384e1b16480a23bdef0f3447a16`)

- **Build gates:** `check` ok, `lint` 0 findings, app/package tests **1769/1769** (+5),
  compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical to q44; CLI oracle **166/166**, candidate
  **149/166** exact 166 IDs **0/0**; fixed+native **964/48** (+11/0); controlled-off
  **1710/114** (+12/0) and controlled-on **1845/140** (+12/0; controlled 135/26) vs q44,
  all 12 man targets pass, 0 losses; cumulative vs 67ccfe17 **+162 original / +178
  controlled**, 0 losses; command oracle **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256 `c850ae18...`; tests cover typed definition
  lists/continuation blocks, non-paragraph lists, heading links/images/breaks/quotes,
  typed tables with widths/spans/cell blocks/T-brace escaping, standalone metadata and
  `-V` variables, overflow-safe tables and pre-growth work/output/note/escape bounds.
  Limits: exotic groff escapes, malformed RTF `\bin` edges, bounded work/tables; no
  shared package edits.

### CLI metadata/variable precedence proof (`q46-cli-prec-proof/`, release SHA-256 `7a8683e58bfa8a9efb3735e82deda4bb59eee683cfbf3cc6dad1e9f90758d388`)

- **Build gates:** `check` ok, `lint` 0 findings, app/package tests **1773/1773** (+4),
  compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical to q45; CLI oracle **166/166**, candidate
  **151/166** with precedence **44/44**, **+2/0** gains `prec-metadata-title-repeat` and
  `prec-variable-pagetitle-last`; upstream fixed+native **964/48**, controlled-off
  **1710/114** and controlled-on **1845/140** (controlled 135/26) all row-identical **0/0**
  to q45; cumulative vs 67ccfe17 **+162 original / +178 controlled**, 0 losses; command
  oracle **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256 `9f09701f...`; tests cover repeated `-M`/`-V`
  ordered list identity, scalar pagetitle/title fallback, raw variable template behavior,
  default HTML/LaTeX title lists, and `--toc` legacy paths. Limited to bounded app-local
  template/YAML/writer subset; raw CLI variables remain unsanitized template HTML; 15
  truthful CLI residuals; no shared package edits.

### Standalone TOC/numbering/attribute proof (`q47-toc-proof/`, release SHA-256 `a027fc2ded10937f79960e0aea1dabf7e9907f3735c5e43ec238f41d97cf1586`)

- **Build gates:** `check` ok, `lint` 0 findings, app/package tests **1781/1781** (+8),
  compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical to q46; CLI oracle **166/166**, candidate
  **151/166** exact 166 IDs **0/0**; fixed+native **964/48** **0/0**; controlled-off
  **1715/109** (+5/0) and controlled-on **1850/135** (+5/0; controlled 135/26) vs q46, exact
  gains `5967.md#1`, `8131.md#1`, `8131.md#3`, `8402.md#1`, `toc.md#1`, 0 losses;
  cumulative vs 67ccfe17 **+167 original / +183 controlled**, 0 losses; command oracle
  **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256 `496e758c...`; list numbering 180/180 + toggles
  12/12 + HTML preservation 27/27; TOC extensions 137/137, new formats 31/31, templates
  43/43, Markdown TOC 17/17; attribute reader/markdown 25/25 and 22/22; stress 11/11;
  plain+smart template byte-identical. Limits: HTML output unchanged from q46, legacy plain
  flattening remains, bounded TOC work/output; no shared package edits.

### Typed DOCX input reader proof (`q48-docx-reader-proof/`, release SHA-256 `602dc8352c015d313ed0c565c1ffa894bc1bc90326ea4f86fc37bb3d6646cfc4`)

- **Build gates:** `check` ok, `lint` 0 findings, app/package tests **1789/1789** (+8),
  compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical to q47; CLI oracle **166/166**, candidate
  **151/166** exact 166 IDs **0/0**; fixed+native **964/48** **0/0**; controlled-off
  **1715/109** **0/0**; controlled-on **1851/134** (+1/0; controlled 136/25) with `11989.md#1`
  fixed, 0 losses; cumulative vs 67ccfe17 **+167 original / +184 controlled**, 0 losses;
  command oracle **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256 `d0dc0ffb...`; focused DOCX tests 19/19
  include interleaved, 2,500 repeated and long-base heading-ID bounds; routing 25/25,
  Beamer CLI 4/4. Limits: `pkg/docx` model gaps for grid widths, `w:tblLook`/
  style first-row hints, Title/Subtitle metadata, field/SEQ labels, bookmarks/images/
  footnotes/media and post-table captions; no shared package changes.

### Typed LaTeX reader fidelity proof (`q49-latex-reader-proof/`, release SHA-256 `7989612c8d479fd4d123fac0712ee53932f5a5612e3d20783ed6ab9dc4545c27`)

- **Build gates:** `check` ok, `lint` 0 findings, app/package tests **1797/1797** (+8),
  compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical to q48; CLI oracle **166/166**, candidate
  **151/166** exact 166 IDs **0/0**; fixed+native **970/42** (+6/0); controlled-off
  **1721/103** (+6/0) and controlled-on **1857/128** (+6/0; controlled 136/25) vs q48, exact
  gains `11936.md#2`, `11936.md#3`, `4091.md#1`, `6620.md#1`,
  `latex-apacite-cite.md#1`, `macros.md#3`, with `8179.md#1` passing,
  0 losses; cumulative vs 67ccfe17 **+173 original / +190 controlled**, 0 losses; command
  oracle **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256 `1cfb3f40...`; tests cover deferred
  footnote resolution after macro expansion, SI/alert/apacite/let/xparse/passthrough/
  display-math fidelity, bounded malformed scans and pre-growth guards, and item42 explicit
  options. Limits: pre-existing unknown raw-TeX classification and documented downstream
  residuals (`macros.md#5`, `11342.md#1`, `latex3-usrguide.md#17/#18`); no
  shared package/routing/writer changes.

### Markdown line_blocks proof (`q50-line-blocks-proof/`, release SHA-256 `d74181c7fdb7ebd561a769fb9595349025008f7312f832ba629d0e3966cb9b4c`)

- **Build gates:** `check` ok, `lint` 0 findings, app/package tests **1801/1801** (+4),
  compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical to q49; CLI oracle **166/166**, candidate
  **151/166** exact 166 IDs **0/0**; fixed+native **972/40** (+2/0); controlled-off
  **1723/101** (+2/0) and controlled-on **1859/126** (+2/0; controlled 136/25) vs q49, all
  six `line_blocks` target IDs pass, 0 losses; cumulative vs 67ccfe17 **+175
  original / +192 controlled**, 0 losses; command oracle **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256 `d8df34de...`; tests cover marker/NBSP/
  continuation/blank-row/block-like/quote-list/pipe-table semantics, on/off/plus-wins
  toggles, 65,536-line and NBSP pre-growth budget fallback preserving tables, oversized
  continuation/toggle behavior. Limits: over-budget fallback is bounded paragraph emission;
  documented subset only; no shared package edits.

### LaTeX JATS routing proof (`q51-jats-routing-proof/`, release SHA-256 `89b3ac943c29cb42d87bc1a944384888b77811e3946666c6de2fdf6306d6d331`)

- **Build gates:** `check` ok, `lint` 0 findings, app/package tests **1802/1802** (+1),
  compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical to q50; CLI oracle **166/166** (retry),
  candidate **151/166** exact 166 IDs **0/0**; fixed+native **972/40** **0/0**;
  controlled-off **1724/100** (+1/0) and controlled-on **1860/125** (+1/0; controlled 136/25)
  vs q50, gain `11342.md#1`, 0 losses; cumulative vs 67ccfe17 **+176 original /
  +193 controlled**, 0 losses; command oracle **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256 `7ffc83f3...`; routing test covers all four
  JATS output names, citeproc typed route, Lua/template gates and figure/caption/ID output.
  Limits: LaTeX direct and plain downstream residuals, plain table grid uses Document
  renderer; no shared package edits.


### LaTeX reader/routing fix proof (`q52-latex-reader-fix-proof/`, release SHA-256 `a081bb9badaae40a440fdea7750b2f896078abbba2c4bd6b319a3f6a1de642d0`)

- **Build gates:** `check` ok, `lint` 0 findings, app/package tests **1807/1807** (+5),
  compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical to q51; CLI oracle **166/166**, candidate
  **151/166** exact 166 IDs **0/0**; fixed+native **974/38** (+2/0); controlled-off
  **1727/97** (+3/0) and controlled-on **1863/122** (+3/0; controlled 136/25) vs q51, gains
  `latex3-usrguide.md#18`, `macros.md#5`, `4529.md#1` with
  `5010.md#1`, `11608.md#1`, `4134.md#3`, `11342.md#1`
  retained, 0 losses; cumulative vs 67ccfe17 **+179 original / +196 controlled**, 0 losses;
  command oracle **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256 `4f7081da...`; tests cover delimiter-aware
  math/verbatim scanning, protected theorem titles and LaTeX/plain typed routing with
  citeproc/Lua/template gates; item42 macros preserved. Limits: plain grid Document renderer
  and documented raw-TeX/literal/downstream residuals; no shared package edits.


### Typed citeproc parity proof (`q53-citeproc-proof/`, release SHA-256 `6320177e4590a92b352e03f9451f717ba517616fe8aa6d842dbd6bee83e1ffb5`)

- **Build gates:** `check` ok, `lint` 0 findings, app/package tests **1817/1817** (+10),
  compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical to q52; CLI oracle **166/166**, candidate
  **151/166** exact 166 IDs **0/0**; fixed+native **974/38** **0/0**; controlled-off
  **1727/97** **0/0**; controlled-on **1874/111** (+11/0; controlled 147/14) vs q52, exact 11
  gains (`7329.md#2/#3`, `pandoc-citeproc-320a/53/68/77`,
  `locators-delimited/integrated`, `unicode-collation#1/#2/#3`), retaining
  `pandoc-citeproc-160/175` and prior IDs, 0 losses; cumulative vs 67ccfe17 **+179
  original / +207 controlled**, 0 losses; command oracle **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256 `5b4f76ed...`; new citeproc parity tests
  cover Org/org-citations, locators, Latin collation, display/nocase spans, sort budgets and
  acceptance bounds. Limits: bounded Latin collation, single nested-brace locators, no full
  CSL locale catalog/CSL JSON citeproc input; no shared package edits.

### HTML reader parity proof (`q54-html-reader-proof/`, release SHA-256 `d98edeaa53e3822275fead5baa5f68e421c5bd4aeefa5ab517e1cf9ee164af40`)

- **Build gates:** `check` ok, `lint` 0 findings, app/package tests **1828/1828** (+11),
  compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical to q53; CLI oracle **166/166**, candidate
  **152/166** exact 166 IDs **0/0** (+1 `inventory-extensions-html`); fixed+native
  **980/32** (+6/0); controlled-off **1740/84** (+13/0) and controlled-on
  **1887/98** (+13/0; controlled 147/14) vs q53, all 21 target HTML IDs pass (13 newly
  gained plus 8 already passing), 0 losses; cumulative vs 67ccfe17 **+192
  original / +220 controlled**, 0 losses; command oracle **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256 `c56ffbf0...`; focused ANSI rows **18/18**,
  heading IDs **7/7**, raw collisions **12/12**, raw edges **13/13**, routes/inventory
  **11/11**; app gates/check/lint/release verified. Limits: known non-reader residuals
  (`4558.md#3`, `figures-context.md#1/#2`), AST-only URL/float/CJK grouping differences,
  bounded HTML subset; no shared package edits.

### Caption position proof (`q59-caption-position-proof/`, release SHA-256 `e9d1a33ec0da93aa3afe54e913033c5056ecf55686eba08c2699576a7c33acff`)

- **Build gates:** `check` ok, `lint` 0 findings, app/package tests **1836/1836** (+6),
  compression **396/396**; strict kaizen passes.
- **Differential:** compat **86/88** row-identical to q58; CLI oracle **166/166**, candidate
  **152/166** exact 166 ids **0/0**; fixed+native **980/32** **0/0**; controlled-off
  **1743/81** (+3/0) and controlled-on **1890/95** (+3/0; controlled 147/14) vs q58, gains
  `4558.md#3`, `5116.md#2`, `5116.md#3`, 0 losses; cumulative vs 67ccfe17 **+195
  original / +223 controlled**, 0 losses; command oracle **1985/1985**.
- **Probes/limits:** reviewed patch SHA-256 `c1095c82...`; independent probes **52/52**
  and default preservation **13/13** byte-identical vs q58. Limits: HTML table captions
  stay first-child, Markdown figure position only in HTML fallback, legacy LaTeX and
  package ODT retain layout, preexisting default OpenDocument multi-block figure newline
  difference unchanged.

### Typed HTML reference-location notes

- Typed direct/standalone HTML fragments honor `--reference-location=document` (default
  end-of-document section), `block` (footnotes-end-of-block aside/div groups after each
  top-level block, including tables/captions), and `section` (footnotes-end-of-section groups
  at top-level heading boundaries or generated section-divs ends, with end-of-document fallback
  when no headings); scoped aside IDs/`<ol start>`, backlinks, heading extra IDs, nested notes
  and HTML4 `<div>` equivalents match Pandoc 3.15.
- Probe guidance: compare JSON ASTs across block/section/document x `--section-divs` x
  `--id-prefix` x html/html4/html5 with sibling, recursive and nested notes plus backlinks;
  section-mode heading-only/orphan note drops advance footnote group suffixes. Nested notes emit
  a reference using the enclosing note's local number and omit nested note bodies, matching
  Pandoc 3.15; `ast_html_tests.blood` covers this explicitly plus cyclic/deep arena rejection.
  Legacy Document HTML routes keep document-end placement. Bounds cap note count/depth and
  reject id-prefix expansion beyond 4,096 bytes before rendering.

## MultiMarkdown (markdown_mmd) coverage

markdown_mmd is a registered input and output format with a truthful canonical
69-switch implemented --list-extensions=markdown_mmd inventory (unsupported/inactive
names reject exit 23; reader, writer, CLI and upstream validation share the same inventory).
The opt-in upstream extended classifier recognizes markdown_mmd+EXT/markdown_mmd-EXT input
and output specs separately (writer-only validation for outputs), so the existing
command-test harness compares the six markdown_mmd inventory cases (including
rst -t markdown_mmd, markdown_mmd -t markdown_mmd -s, link attributes, title-block
metadata and example lists) directly against the oracle. Native Blood tests in
markdown/md_ast_options_tests.blood, markdown/markdown_extensions_cli_tests.blood and
markdown/markdown_mmd_hardening_tests.blood cover preset defaults, extension toggles and
plus-wins precedence, title-block metadata, heading identifiers/implicit references,
reference-definition attributes, markdown-attribute divs, short sub/superscripts, code
fence defaults, escaped line breaks, writer metadata/divs, CLI inventory/error classes,
reader/writer/metadata conversion routes, bounded title-block/synthetic-reference budgets,
doubling-buffer charge ordering, fence/code/raw/comment preservation, repeated long targets
and default plain-writer isolation, pre-growth sink capacity charging/rollback boundaries, and five documented switch limits (none a no-semantics flag): `fenced_code_blocks` off fence edge, `markdown_in_html_blocks` oracle-default no-effect vs reader effect, `multiline_tables` column-width shape, and `subscript`/`superscript` off under `short_subsuperscripts`.
