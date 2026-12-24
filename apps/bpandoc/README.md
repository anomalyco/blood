# bpandoc

`bpandoc` is a native Blood document converter targeting a subset of Pandoc 3.15's command-line
and text conversion behavior. It does not launch Pandoc or any other external format tool.
It is not a Pandoc replacement and makes no claim of full Pandoc parity: only the formats,
options and document subset documented here are implemented, and unrecognized options or
format names are rejected.

## Build

```sh
blood build bpandoc.main -o bpandoc
```

## CLI usage

```text
bpandoc [OPTIONS] [FILES]

Convert documents between supported formats using unified typed routing:
the complete typed AST for JSON/native/ODT/FODT, Markdown and HTML readers/writers, with direct
in-memory bridges to the shared IR when a legacy document format, filter or custom template
requires it.

Arguments:
  FILES                 Input files; "-" or omitted reads stdin

Options:
  -f FORMAT, -r FORMAT  --from=FORMAT, --read=FORMAT
                        Input format (inferred from first FILE extension; default markdown)
  -t FORMAT, -w FORMAT  --to=FORMAT, --write=FORMAT
                        Output format (inferred from -o extension; default html)
  -o FILE               --output=FILE
                        Write output to FILE; "-" or omitted writes stdout
                        --data-dir=DIRECTORY
                        Specify user data directory for defaults, templates, CSL styles and Lua filters
  -M KEY[=VALUE]        --metadata=KEY[=VALUE]
                        Set document metadata (title/pagetitle used by standalone output)
                        --metadata-file=FILE
                        Read YAML/JSON metadata from local FILE (repeatable; later wins)
  -d FILE               --defaults=FILE
                        Read defaults from FILE (repeatable; later options win)
                        --file-scope[=true|false]
                        Parse each input file separately before combining
                        --sandbox[=true|false]
                        Deny implicit local image reads in ipynb output (tool-level resource policy, not an OS sandbox)
                        Warning: unsandboxed ipynb output embeds referenced local files, including
                        absolute paths, parent (../) references and symlinks; --resource-path does not
                        restrict path traversal. Lookup is bounded to 4096 path attempts per notebook
                        and embedded NUL paths are rejected before filesystem access. Both options are
                        supported for ipynb output and explicit -H/-B/-A include or --abbreviations file lookup; explicitly
                        supplied input/metadata/template/include/abbreviation/filter files are still read under --sandbox.
  -s[true|false]        --standalone[=true|false]
                        Produce a standalone document where supported (HTML, native)
                        --template=FILE
                        Use FILE as a custom template (HTML, Reveal.js, Slidy, DZSlides, S5, Slideous, plain, Markdown, LaTeX)
  -V KEY[=VALUE]        --variable=KEY[=VALUE]
                        Set template variable (repeatable; no "=" means true)
                        --wrap=auto|none|preserve
                        Text wrapping for text output (default auto)
                        --ascii[=true|false]
                        Escape non-ASCII characters where supported by the output format
                        --toc[=true|false], --table-of-contents[=true|false]
                        Add a table of contents to standalone HTML, Slidy, DZSlides, S5, Slideous or Markdown output
                        --toc-depth=NUMBER
                        Limit HTML table-of-contents headings to depth 1-6 (default 3)
  -N[true|false]        --number-sections[=true|false]
                        Number HTML section headings
                        --number-offset=NUMBERS
                        Offset HTML section numbers with comma-separated integers
                        --extract-media=PATH
                        Extract images and other media from the source document to PATH (local files, data URIs and ZIP-packaged media; no network fetching)
                        --resource-path=SEARCHPATH
                        Colon-separated local resource search path for ipynb images and -H/-B/-A includes (last use wins; cwd is searched when unset)
                        --self-contained[=true|false]
                        Produce a standalone HTML file with no external dependencies (deprecated; use --embed-resources --standalone)
                        --embed-resources[=true|false]
                        Embed local images, stylesheets and scripts in HTML-family output as data URIs (no network fetching)
  -H FILE               --include-in-header=FILE
                        Include contents of FILE verbatim in the document header (repeatable)
  -B FILE               --include-before-body=FILE
                        Include contents of FILE verbatim before the document body (repeatable)
  -A FILE               --include-after-body=FILE
                        Include contents of FILE verbatim after the document body (repeatable)
                        --no-highlight
                        Disable syntax highlighting of code blocks (same as --syntax-highlighting=none) (deprecated)
                        --highlight-style=STYLE|FILE
                        Old spelling for --syntax-highlighting (deprecated)
                        --syntax-highlighting=none|default|idiomatic|<stylename>|<themepath>
                        Syntax highlighting mode for code blocks (default: default)
                        --dpi=NUMBER
                        Pixels per inch for image dimensions (default 96)
                        --columns=NUMBER
                        Column width for wrapping (default 72)
  -p[true|false]        --preserve-tabs[=true|false]
                        Preserve tabs instead of converting them to spaces
                        --tab-stop=NUMBER
                        Number of spaces per tab (default 4)
                        --abbreviations=FILE
                        --typst-input=KEY=VALUE
                        Set Typst reader sys.inputs KEY[=VALUE] (repeatable; missing value defaults true)
  -F PROGRAM            --filter=PROGRAM
                        External JSON filter
  -L SCRIPTPATH         --lua-filter=SCRIPTPATH
                        Run a local Lua filter (repeatable; explicit file only)
                        --shift-heading-level-by=NUMBER
                        Shift heading levels by an integer (negative -1 promotes first H1 to title)
                        --track-changes=accept|reject|all
                        Specify how to handle tracked changes in DOCX input (default accept)
                        --strip-comments[=true|false]
                        Strip HTML comments from Markdown input
                        --reference-links[=true|false]
                        Use reference links in Markdown output
                        --reference-location=block|section|document
                        Location of reference definitions (default document)
                        --figure-caption-position=above|below
                        Figure caption position (default below)
                        --table-caption-position=above|below
                        Table caption position (default above)
                        --markdown-headings=setext|atx
                        Markdown heading style (default atx)
                        --list-tables[=true|false]
                        Use list-table directives for RST tables
  -i[true|false]        --incremental[=true|false]
                        Make lists in Beamer, Reveal.js, Slidy, DZSlides, S5 or Slideous output appear incrementally
                        --slide-level=NUMBER
                        The heading level that defines slides (Beamer, Reveal.js, Slidy, DZSlides, S5, Slideous, 0-6)
                        --section-divs[=true|false]
                        Wrap HTML and slide heading sections in section or div elements
                        --id-prefix=STRING
                        Prefix HTML and slide identifiers and internal links
                        --ipynb-output=all|none|best
                        Handling of ipynb output cells (default best)
  -C                    --citeproc
                        Process citations and append a bibliography (plain, HTML, native, JSON, LaTeX, JATS)
                        --bibliography=FILE
                        BibTeX bibliography file (repeatable; read only with --citeproc)
                        --csl=FILE
                        Use FILE as the CSL citation style (read only with --citeproc)
                        --natbib
                        Use natbib commands for citations in LaTeX output
                        --biblatex
                        Use biblatex commands for citations in LaTeX output
                        --math-method=METHOD
                        Math rendering for HTML and slides: plain, mathml, webtex, mathjax, katex, gladtex
                        --mathml
                        Use MathML for HTML math
                        --webtex[=URL]
                        Use WebTeX for HTML math
                        --mathjax[=URL]
                        Use MathJax for HTML math
                        --katex[=URL]
                        Use KaTeX for HTML math
                        --gladtex
                        Use gladTeX for HTML math
                        --verbose
                        Verbose diagnostic output
                        --quiet
                        Suppress warning messages
                        --completion=SHELL
                        Print shell completion script (bash, zsh or fish)
                        --bash-completion
                        Print the bash completion script (deprecated alias for --completion=bash)
                        --list-input-formats
                        Print supported input formats and exit
                        --list-output-formats
                        Print supported output formats and exit
                        --list-extensions[=FORMAT]
                        Print supported input extensions for FORMAT (default markdown)
  -v                    --version
                        Print version and exit
  -h                    --help
                        Show this help and exit
```


Shell completion is available for bash, zsh and fish via `bpandoc --completion=SHELL`
(`--bash-completion` remains a visible deprecated alias for `--completion=bash`). Generated
scripts use bpandoc identity and advertise only canonical implemented options, formats and
accepted option values; enable bash completion with `eval "$(bpandoc --completion=bash)"`.
`-H`/`--include-in-header`, `-B`/`--include-before-body`, and
`-A`/`--include-after-body` expose their required `FILE` arguments as file completions
across bash, zsh and fish. `--data-dir` completes directories.

Defaults files (`-d FILE` / `--defaults=FILE`) follow Pandoc 3.15 precedence, lookup
(`FILE`, `FILE.yaml`, `<data-dir>/defaults/...`), nested `defaults` lists,
`${.}`/`${USERDATA}`/`${ENV}` path expansion, variables/metadata maps, citeproc/Lua filters,
and bounded YAML parsing (16 files, depth 8, 1 MiB/file, 4 MiB total, 10,000 aliases,
8 MiB expanded, 32M work ticks). `--data-dir=DIRECTORY` (or `$XDG_DATA_HOME/pandoc`,
`~/.local/share/pandoc`) is used for defaults lookup and template/CSL/Lua-filter fallback.
Unimplemented Pandoc defaults keys fail with exit 6 rather than being ignored; nested metadata
collections remain a residual limit.

```sh
./bpandoc apps/bpandoc/example.md -o example.html
printf '# Hi\n\nBody.\n' | ./bpandoc -f markdown -t html
./bpandoc first.md second.md --to=markdown -o combined.md
./bpandoc -s -M title="My Title" -t html page.html -o page.html
./bpandoc -t plain --wrap=none --columns=72 notes.md
./bpandoc --shift-heading-level-by=1 -t html notes.md
./bpandoc -s --toc --toc-depth=2 -t html notes.md
./bpandoc -N --number-offset=5 -t html notes.md
./bpandoc --template=letter.tpl -M title="My Title" -V footer="2026" -t html notes.md
./bpandoc -C --bibliography=refs.bib -t html paper.md
./bpandoc --citeproc --bibliography=refs.bib -t plain paper.md
./bpandoc -L local-filter.lua -t html notes.md
./bpandoc -F upper.py -t html notes.md
./bpandoc -f json -t native doc.json
./bpandoc -f native -t json doc.native
./bpandoc -t native notes.md
./bpandoc --list-input-formats
./bpandoc blank.md -t docx -o blank.docx
```

### Defaults, inference and overrides

- With no `-f`, the input format is inferred from the first recognized file extension (skipping
  `-`); stdin and unknown input extensions default to Markdown, with a
  `Could not deduce format ... Defaulting to markdown` warning for unknown file extensions.
- With no `-t`, the output format is inferred from `-o`; `-` and omitted `-o` mean HTML output
  on stdout, and an unknown output extension warns and defaults to HTML.
- Explicit `-f`/`-r`/`--from`/`--read` and `-t`/`-w`/`--to`/`--write` override extension
  inference; format names are case-insensitive and an explicitly empty format exits 20 with
  Pandoc's parse-format diagnostic. Same-format conversions are allowed and write atomically,
  including in-place `input -o input` after the input has been read.
- Boolean values for `-s`/`--standalone`, `--toc`/`--table-of-contents`, `-N`/
  `--number-sections`, `--ascii` and `-p`/`--preserve-tabs` are case-insensitive; bare flags
  enable and `=false` disables. List/help actions use the first action option encountered and
  ignore extra positional arguments (`--list-extensions` uses the first requested format); an
  exact `--version`/`-v` token before `--` takes precedence. Missing separate option values use
  the generic `option ... requires an argument ...` diagnostic.
- Long options (and supported aliases) accept unique case-sensitive prefixes matching Pandoc 3.15,
  with exact names winning over prefixes. Each supported spelling stores the oracle-probed shortest
  unambiguous token length (for example `--number-s` for `--number-sections`, `--fig` for
  `--figure-caption-position`, `--fro`/`--writ` for `--from`/`--write`); shorter proper
  prefixes exit 6 as ambiguous before semantic parsing, even when Pandoc's ambiguity also involves
  unsupported options (`--d`, `--va`, `--fil`, `--cs`, `--se`, `--list-o`, `--syntax-`,
  `--=...`), so no conversion or resource action runs. Ambiguity synopses list supported matching
  options only and can be incomplete where unsupported Pandoc options also compete; unknown prefixes
  exit 6. Optional/required values, attached `=` forms, last-wins precedence, `--` termination,
  and structural-before-action error ordering match the supported option set; exact
  `--version`/`-v` pre-scan precedence is retained.
- Multiple input files are processed in order. On the direct typed JSON/ODT/Markdown/HTML/Org
  pipeline, each file is parsed and documents concatenate their blocks while metadata merges
  right-biased by key (later files override values while earlier key positions stay, new keys
  append); native input files are joined with two newlines and parsed as one native document
  exactly like Pandoc 3.15 (a document may span files, while multiple complete non-empty
  native documents fail with exit `64`). Other IR-based multi-input conversions concatenate IR
  blocks.
- `-` or omitted files read stdin. `--` ends option parsing; `-- -` is a literal file named
  `-`. `-o -` writes to stdout.
- `.native` is recognized for input and output inference and maps to Pandoc 3.15
  native syntax over the typed AST described below. `-f native` / `-t native` can be
  combined with `json` and each other.
- JSON output ends with a newline in fragment mode and omits that trailing newline under
  `-s/--standalone`, matching Pandoc 3.15; native output keeps its trailing newline.
- Binary formats (DOCX, EPUB, PDF, ODT) are refused when stdout is a terminal; they are
  allowed to files and redirected pipes.
- `-M/--metadata` writes `MetaString`/`MetaBool`/`MetaList` entries into document
  metadata (on the direct typed AST path these merge in place/append in CLI order preserving
  rich metadata values; multiple JSON/ODT/Markdown/HTML/Org typed inputs merge right-biased by key
  first). Metadata
  `title` supplies standalone titles (HTML title block, Org `#+title`, RTF/man/LaTeX/RST
  titles). Repeated `-M title` entries stay an ordered list (JSON/template `$for(title)$`
  preserve order; default HTML/LaTeX title rendering concatenates list items without a
  separator), while scalar-only consumers treat even one-item lists as non-scalar.
  `pagetitle` metadata or `-V pagetitle` overrides only the HTML `<title>`; repeated/
  non-scalar `pagetitle` falls back to the input stem and blocks metadata-title fallback.
  Without a scalar metadata title, HTML uses the input basename (or `-` for stdin) as its
  `<title>` and emits no title block; other standalone formats receive no title. JSON metadata `title`
  values are read as a fallback title. Markdown input also extracts leading YAML
  metadata/frontmatter: direct typed Markdown routes preserve typed values (including
  `title`/`author`/`date` and other keys across `MetaInlines`/`MetaString`/`MetaBool`/`MetaList`/
  `MetaMap`/`MetaBlocks` within the bounded YAML subset), while Document-backed Markdown paths
  keep the `title`/`author`/`date`/`lang`/`pagetitle` scalar/list subset (including quoted
  values, comments, CRLF and `---`/`...` delimiters). HTML input extracts `<title>` as typed `MetaInlines`
  metadata on direct typed routes. Org input populates typed metadata from `#+title`/`#+author`/
  `#+date`/`#+subtitle`/`#+keywords`/`#+description`/`#+language` directives, top property drawers
  and lowercase `#+begin_abstract` blocks (other block-name casings stay typed Divs) on direct
  Org routes; CLI `-M` metadata overrides it. Standalone HTML can emit
  author/date metadata and title-block entries from `meta_json`. This remains a practical
  metadata subset, not full YAML/template processing.
- `--metadata-file=FILE` (repeatable; explicit local paths only) reads a YAML/JSON metadata
  mapping into typed metadata (`MetaInlines`/`MetaString`/`MetaBool`/`MetaList`/`MetaMap`/
  `MetaBlocks`) using the existing pure-Blood `pkg/yaml` YAML 1.2.2 parser for syntax,
  Core Schema resolution, flow/block collections and explicit depth failures; the app-local
  `core/metadata_file.blood`/validation layers apply Pandoc scalar stringification, duplicate-key
  identity across quoted/escaped/typed/aliased/container keys with context/snippet diagnostics,
  Markdown metadata inlines/blocks/footnotes. It supports YAML/JSON mappings, flow sequences/maps,
  quoted escapes, block scalars, core bool/int/float/null/str tags, bounded local aliases and
  nested maps/lists while ignoring keys ending in `_`; cyclic aliases (including aliases under
  preceding-line wrapper anchors) report Pandoc's location-specific
  `the alias *NAME refers to a node that contains it` diagnostic from node identity and source
  positions instead of a depth-limit error. Precedence is CLI `-M` overrides document
  metadata overrides later files overrides earlier files; each merge is shallow right-biased
  overwrite preserving first-source key order and appending new keys. Multi-input, typed citeproc
  and custom-template Document routes receive the merged metadata (Markdown Document inputs use
  typed metadata extraction when metadata files are present so document keys override file keys).
  Limits are enforced per CLI invocation across all `--metadata-file` inputs: one shared budget is
  initialized before loading and is not reset per file (standalone single-source parsing uses a
  fresh budget). At most 16 files, 1,000,000 bytes/file, and 4,000,000 bytes total across the
  invocation (the total is checked before parsing the file that would cross it); YAML container
  nesting depth 64 (root mapping plus nested collections); 10,000 aggregate alias resolutions and
  1,000,000 converted metadata nodes across all files; an 8,000,000-byte aggregate expanded
  key/scalar budget charged before repeated alias target cloning or Markdown metadata parsing
  (oversized aliased-scalar regression covered); a 32,000,000-tick aggregate work budget shared
  across validation/canonicalization/conversion/diagnostics for all files; 12,000,000 intermediate
  bytes charged before allocation/growth (paths, canonical keys, maps, copied text and diagnostics
  index); and 4,000,000 diagnostic bytes capped before append with explicit limit failures;
  explicit local regular files only, with no includes, external resources or network
  access (custom tags are not resolved). Missing files exit 98 with `Could not find metadata file '<path>'`;
  parse/UTF-8/limit diagnostics exit 64 with the path, line and column. No shared package is edited.
- `--wrap`, `--columns` and `-s/--standalone` are passed to text writers that support them
  (native fragments vs standalone `Pandoc`/metadata output included).
- `--ascii[=true|false]` (bare enables, case-insensitive optional boolean) converts non-ASCII output text where Pandoc changes output: HTML/JATS/ICML/DocBook use
  uppercase hex character references (`&#xE9;`); Markdown/GFM/CommonMark/plain use Pandoc's
  named-entity table with decimal fallback (`&eacute;`, `&COPY;`, `&#20013;`) in text while
  keeping code spans/blocks, URLs, raw markup and (except strict/plain math rendering) math
  untouched; LaTeX prose uses its command/accent mappings and man uses groff escapes
  (`\('e`, `\(co`, `\C'u4E2D'`). No-op formats (`rst`, `org`, `rtf`, `asciidoc`,
  `asciidoc_legacy`, `json`, `native`, `docx`, `odt`, `epub`) are byte-identical with or
  without `--ascii`. LaTeX code/URL contexts retain the writer's existing escaping instead
  of Pandoc's NFKD decomposition, and non-HTML template literal text is not rewritten.
- `--dpi=NUMBER` (positive integer default 96) scales existing image-dimension conversion in typed Typst, LaTeX, ICML, Texinfo, ConTeXt and AsciiDoc writers: `px`/unitless dimensions convert through dpi to inches (Typst/LaTeX/Texinfo) or points (ICML), while AsciiDoc physical units convert to pixels at dpi; percent remains relative in Typst/LaTeX/AsciiDoc and is rejected/fallback in ICML/Texinfo; invalid or negative dimensions are omitted. Pandoc-style surrounding whitespace, leading zeros and `0x`/`0o` bases are accepted; zero, negative, sign-prefixed, fractional, exponent, nonnumeric and overflow values exit 6. Writers without existing dimension scaling (MediaWiki, MS, HTML, OpenDocument, DocBook, legacy LaTeX) keep their prior image handling; Beamer/natbib routing and the existing Typst/LaTeX entrypoints are preserved; no local or remote image file is read. Extreme magnitude fixed-point and tiny scientific percent formatting remain limits.
- `--resource-path=SEARCHPATH` and `--sandbox[=true|false]` implement Pandoc 3.15
  local image resource policy for **ipynb output** and explicit `-H`/`-B`/`-A` include
  or `--abbreviations=FILE` lookup (other output formats reject both options explicitly with
  exit 6 when no include or abbreviation file is requested; abbreviation paths remain direct
  local reads and are not searched through `--resource-path`). Search paths are colon-separated, repeatable (last use wins), empty
  components mean cwd, and Pandoc's cwd fallback is searched after the supplied entries for
  ipynb; relative include names search the supplied entries in order (or cwd when
  unset/empty), including explicit include lookup under `--sandbox`; relative URLs
  percent-decode to filesystem paths, candidate directories/permission failures/broken links
  are skipped in order, symlinks are followed, and absolute URLs are read directly ignoring
  search paths. `--sandbox` is a tool-level reader/writer resource policy that denies
  implicit local ipynb image reads (decoded path, exit 99) before any Fs access; it is
  **not an OS sandbox** and still allows explicitly supplied CLI
  input/metadata/template/include/abbreviation/filter files to be read. Enabling includes under
  `--sandbox`/`--resource-path` does not enable unrelated implicit image/resource reads
  (verified with local-image ipynb inputs). Only rendered AST cells/outputs are candidates
  (metadata, raw cells, extra code blocks, unknown outputs and nested output wrappers are not
  read); all reads stay bounded through the active `std.sys.Fs` capability, aggregate
  local-image lookup attempts are capped at 4,096 candidate paths per notebook, embedded NUL
  path bytes reject before any filesystem call, and no network fetch happens. **Warning:**
  unsandboxed Pandoc-compatible ipynb output embeds referenced local files, including
  absolute paths, parent (`../`) references and symlinks followed through the active Fs
  layer, and `--resource-path` does not restrict traversal.
- `--extract-media=PATH`, `--embed-resources[=true|false]` and deprecated
  `--self-contained[=true|false]` implement bounded local media handling with canonical
  `CLI_LONG_OPTIONS` rows (prefixes `--ex`, `--emb`, `--sel`; missing
  `--extract-media` argument exit 6; completion uses `.Dir`). `--self-contained` prints Pandoc's deprecation warning per
  occurrence; true forces both `--embed-resources` and `--standalone` regardless of later
  false flags while the last `--self-contained` occurrence wins. `--embed-resources`
  applies to HTML-family output (HTML/HTML4/HTML5 and supported slide HTML writers) without
  implying standalone: local `img/source/video/audio/input/track/embed/object` URLs,
  `link rel=stylesheet` (inlined `<style type="text/css">`), `script src` (inlined
  `<script>`) and CSS `url(...)` in `<style>`/linked CSS become
  `data:<mime>;base64,...`; existing `data:`, `#fragment`, `javascript:` and other
  non-http schemes stay untouched; `http(s)://` is never fetched (warning
  `Could not fetch resource URL: network access disabled ...`, unchanged). Local lookups
  search `--resource-path` then cwd through active `std.sys.Fs`; missing resources warn
  `[WARNING] Could not fetch resource URL` and stay unchanged; `--sandbox` denies
  implicit local reads the same way (ipynb's exit-99 policy is unchanged).
  `--extract-media` extracts base64 data URI images to SHA-1+extension files, copies local
  image files (preserving safe relative paths; absolute/unsafe paths hash to SHA-1+ext) and
  extracts matching ZIP-packaged `docx` (`word/media/*`), `epub` (`EPUB/media/*` or
  `OEBPS/...`), `odt` (`Pictures/*`) and `pptx` (`ppt/media/*`) media, rewriting
  image targets to `DIR/<relative>` (lazy directory creation; existing file DIR fails exit
  1); under `--sandbox` data/local extraction is skipped silently while ZIP-packaged media
  still extracts. Empty `--extract-media=` and NUL paths are rejected exit 64 (unlike
  Pandoc's empty=cwd behavior); extracted relative paths reject `..`, leading `/`,
  backslash, NUL and symlinked extraction subdirectories. Bounds: 256 embedded files / 16 MiB
  per embedded file / 4,096 lookup attempts / 64 MiB output growth for
  `--embed-resources`; 512 extracted files / 16 MiB per file / 64 MiB aggregate for
  `--extract-media` (all checked before growth/write). `--sandbox` and
  `--resource-path` are allowed when either media option is active without enabling
  unrelated implicit reads. Limits: zero network fetching, no CSS `@import` inlining, no
  `srcset` rewriting, no Pandoc missing-image placeholder replacement, non-HTML writers
  ignore `--embed-resources`, and slide outputs do not embed Pandoc's built-in slide assets.
- `--reference-links[=true|false]`, `--reference-location=block|section|document` and
  `--markdown-headings=setext|atx` implement Pandoc 3.15 Markdown-family writer options on
  typed `markdown`/`markdown_strict`/`gfm`/`commonmark`/`commonmark_x` output (including
  metadata and table-caption references): target/title/attribute deduplication, normalized
  reference labels with collision/fallback rules, shortcut/collapsed/full link and image
  syntax, wrapped definitions honoring `--wrap`/`--columns`, definitions at document, section
  or top-level block scope (note definitions move with the location), and setext/ATX heading
  selection (levels 1-2 setext, level 3+ ATX, dialect attribute/line-break behavior, empty
  setext headings dropped). Reference lookup uses indexed maps preserving first-use definition
  order and per-scope resets, with cumulative bounds (65,536 definitions, 65,536 generated
  labels, 2,000,000 lookup/comparison charges and 32 MiB reference bytes; over-budget work fails
  exit 64). Repeated options use the last value; invalid values/missing arguments exit 6 with
  Pandoc diagnostics. HTML footnote placement and `plain` output remain on their existing
  end-of-document/IR paths. Commands/citation flags, typed HTML and output ordering are
  preserved.
- `--figure-caption-position=above|below` and `--table-caption-position=above|below`
  implement Pandoc 3.15 writer caption placement with required above/below values, last
  occurrence wins, and exact exit-6 invalid/missing-argument diagnostics (including missing
  at end versus a consumed next token). Defaults remain figure below/table above. Typed
  HTML/HTML4, Reveal.js/EPUB figure rendering and Markdown-family HTML figure fallback move
  `<figcaption>`/html4 `figcaption` markup while preserving note numbering/order and
  leaving HTML table captions in their required first-child position. Default typed LaTeX and
  Beamer reorder figure captions and longtable/float/Beamer table captions (including
  repeat-caption footer/endfoot bodies, headerless/empty labels and nested notes),
  concatenating metadata title lists as before. Flat OpenDocument honors both positions while
  preserving caption-vs-body note numbering; the package ODT writer remains on its existing
  layout path.
- `-p[true|false]`, `--preserve-tabs[=true|false]` and `--tab-stop=NUMBER` implement Pandoc
  3.15 tab handling. Tabs in textual input expand at Unicode-scalar columns by default
  (default tab stop 4); `--tab-stop` accepts decimal, `0x` hex and `0o` octal values greater
  than 0 up to `i64` max, and boolean values are case-insensitive. Repeated options use the
  last value, and attached short clusters such as `-pstnative` work. `--preserve-tabs` keeps
  tab bytes in source content; CRLF/lone CR are normalized as in Pandoc. Markdown
  (`markdown` legacy indentation rules, GFM/CommonMark), HTML (including `<pre>` NBSP columns
  and diagnostics columns), Org, LaTeX, RST, CSV and TSV readers preprocess textual input (CSV/TSV always strip CR and preserve tab bytes; tabs delimit TSV fields); JSON,
  native and binary container inputs are not tab-preprocessed. Markdown/plain writers use the
  writer tab stop for indented code, list marker fields and footnote indentation; other
  writers keep tabs and ignore tab-stop. Unreasonable tab amplification (over 16 MiB) fails
  explicitly with exit `64` instead of attempting unbounded allocation.
  `--shift-heading-level-by` shifts heading levels on the typed AST for JSON/native/ODT and
  direct Markdown/HTML/Org paths and on the shared IR otherwise; `-1` promotes the first H1 to document title metadata and
  converts later H1s to paragraphs. Shift arithmetic is range checked and fails with a
  diagnostic instead of overflowing/trapping.
- `--toc` / `--table-of-contents` adds a Pandoc 3.15-style `<nav id="TOC" role="doc-toc">`
  table of contents to standalone HTML, and a nested Markdown/plain bullet list to standalone
  Markdown, markdown_strict, GFM, CommonMark, CommonMark_x and plain output (link/span
  attributes follow each dialect's link_attributes/attributes state; plain renders plain-text
  labels; templates expose `$toc$` with TOC excluded from `$body$` for these formats, including
  CommonMark_x templates); fragments ignore `--toc` (matching Pandoc 3.15).
  `--toc-depth=N` (1-6, default 3) limits entries by absolute heading level. Standalone TOC
  rendering is bounded to 65,536 entries, 1,000,000 inline visits and 4,000,000 aggregate
  scan/output bytes (exit 64 when exceeded); plain TOC rendering enforces
  the output budget before growth (ASCII entity expansion, prefixes/indentation, wrapping, links/attrs).
  List TOCs render `--number-sections`/`--number-offset` prefixes with Pandoc absolute-level numbering,
  skipped-level zeros, `.unnumbered` skipping without counter advancement, and `.unlisted`
  subtree filtering (dialect link/span rendering controls the number span); list TOCs ignore
  number offsets like Pandoc while HTML keeps offset support.
  `-N` / `--number-sections` adds `data-number` attributes and header section-number spans to
  HTML headings in both fragments and standalone output. `--number-offset=NUMBERS` accepts
  comma-separated signed integers and enables numbering unless a later
  `--number-sections=false` disables it. Numbering and TOC follow the probed Pandoc 3.15
  behavior for heading jumps (`1.0.1`), absolute/relative base levels, number offsets,
  `.unnumbered` / `.unlisted` headings, duplicate and empty IDs, inline heading markup and
  escaping (TOC labels flatten links and omit footnote references), wrapping, heading shifts,
  and `-M title` / title-block ordering.
- Non-HTML outputs that would change under TOC or section-numbering options are rejected with
  exit `64` rather than silently ignoring the option: standalone TOC for RTF when the document has
  TOC entries, standalone TOC for LaTeX/RST (whose standalone templates change even with no headings),
  standalone LaTeX/RST numbering, DOCX/EPUB/PDF TOC, DOCX numbering when headings exist, and EPUB/PDF
  numbering. Option forms that Pandoc ignores without changing output (for example
  `--toc-depth` without `--toc`, `--toc` on fragments or JSON/native/Org/man outputs, and
  non-standalone LaTeX/RST/RTF/plain/Markdown numbering) remain accepted unchanged.

### Diagnostics and verbosity controls

`--verbose` and `--quiet` control Pandoc-style diagnostics on stderr without changing stdout
or exit status; when repeated, the last flag wins. The default level shows warnings and
hides informational messages, `--quiet` skips HTML diagnostic scanning entirely and suppresses
warnings/information, and `--verbose` enables informational messages while still showing
warnings. Errors and their exit codes are never suppressed.

- Controlled warnings include unknown-extension format inference, missing citeproc
  citations, and HTML duplicate heading identifiers
  (`[WARNING] Duplicate identifier 'x' at input line L column C`).
- With `--verbose`, custom-template and bibliography loading report
  `[INFO] Loaded FILE from FILE` (template loading happens before input parsing/filter
  execution; bibliography loading happens inside citeproc), and each `-L/--lua-filter` or
  `-C/--citeproc` stage reports `Running filter NAME` and `Completed filter NAME in N ms`
  in command-line order. Failures stop before the completion line.
- Standalone HTML (built-in or custom HTML templates that reference `lang`/`pagetitle`) and
  EPUB report missing title/language metadata as `[INFO]` messages with the input-stem
  fallback (or `-` for stdin). Empty `lang` values still suppress the language notice;
  empty title/pagetitle values do not suppress the title notice.
- The HTML reader emits `[INFO] Skipped '...' at input line L column C` for unknown or
  context-invalid tags, comments, declarations, processing instructions, raw
  `script`/`style`/`textarea`, and self-closing unknown tags, plus duplicate heading ID
  warnings. Positions count Unicode scalar values and treat CRLF as a line break. The same
  diagnostics run for legacy HTML routes and direct typed HTML routes (JSON/native/typed outputs and eligible HTML fragments).
- The diagnostic scanner is bounded: quiet returns before UTF-8 decoding or scanning; default
  mode avoids building skipped-tag display strings; stack depth is capped at 512, tracked IDs
  at 1,024 (ID bytes 512, heading text 2,048), and table/definition-list lookahead uses a
  bounded per-scan window plus a linear global work budget. Deep markup tests exercise these
  caps. Limits: it mirrors Pandoc's supported HTML subset and common malformed constructs,
  not a full HTML5 tree builder; deeply misnested block/inline markup can produce different
  cascading skip messages, and PDF-engine process logs/Lua stack traces are not reproduced.

### Batch-2 CLI options

- `-D FORMAT` / `--print-default-template=FORMAT` prints exact Pandoc 3.15 default
  template output for bundled BSD-3-Clause `data/templates` formats already embedded in
  bpandoc (`html`/`html5`, `latex`, `beamer`, `revealjs`, `slidy`, `dzslides`, `s5`,
  `slideous`, `typst`, `man`, `ms`, `rtf`, `docbook`/`docbook5`, `docbook4`, `org`,
  `tei`, `t2t`, `vimdoc`, `jats`/`jats_archiving`, `jats_publishing`,
  `jats_articleauthoring`, `texinfo`, `context` (byte-identical 5,856 B), plus trivial `$body$\n` templates for the BBCode
  family and `haddock`). Other recognized output formats exit 64 (`default template for
  'FORMAT' is not bundled`) and unknown names exit 22.
- `--listings[=true|false]` emits Pandoc's deprecation warning, sets idiomatic
  syntax-highlighting when true (false is a no-op), and otherwise uses the existing
  `--syntax-highlighting` path.
- `--top-level-division=default|section|chapter|part` maps LaTeX headings (default
  chooses chapter for book-like `documentclass` values), Beamer section commands and
  ConTeXt section/chapter/part commands; DocBook 4/5 chapter/part tags are remapped and JATS
  ignores the flag like Pandoc.
- `--lof`/`--list-of-figures` and `--lot`/`--list-of-tables` insert
  `\listoffigures`/`\listoftables` in LaTeX/Beamer standalone output and expose
  `lof`/`lot` boolean template variables to LaTeX/Beamer templates.
- `--trace[=true|false]` emits bounded `[trace]` stage summaries on stderr regardless
  of `--quiet`/`--verbose` without changing stdout or exit status; `--log=FILE` writes
  collected structured diagnostics as a Pandoc-compatible pretty JSON array (empty
  `[]`, exact `INFO`/`WARNING` entry schemas, `--quiet` still collects, NUL paths
  rejected, 16 MiB pre-growth cap).

### Extended CLI options: EOL, warnings, arguments, images, HTML chrome, templates

The following Pandoc 3.15 options are parsed from canonical `CLI_LONG_OPTIONS`
metadata and implemented with differential-oracle coverage:

- `--eol=crlf|lf|native` (case-insensitive, last wins) controls line endings for textual
  outputs only: `crlf` replaces every LF with CRLF without collapsing existing CRLF,
  `lf`/`native` are Unix no-ops, and expansion is bounded before allocation; binary
  outputs (`docx`, `epub`, `odt`, `pdf`, `pptx`, …) are never modified.
- `--fail-if-warnings[=true|false]` exits 3 with `Failing because there were warnings.`
  after printing counted warnings and suppresses output; format-inference notices,
  HTML duplicate-identifier diagnostics, plain-math warnings and citeproc missing-key
  warnings count even under `--quiet`, while parse-time deprecation notices do not.
- `--dump-args[=true|false]` prints the output path (default `-`) and raw input paths
  one per line and exits 0 (action precedence: help/version/list/completion first);
  `--ignore-args[=true|false]` forces conversion inputs to stdin while preserving the
  positional stem title and raw dump arguments.
- `--default-image-extension=EXTENSION` normalizes a leading dot and appends the
  extension to extensionless image URLs in Markdown-family, LaTeX, Muse and ipynb
  readers, skipping lowercase `data:` URLs and URLs whose last path segment already
  contains a dot. Typed AST and legacy Document walks are bounded by inline work, URL
  length and added-byte limits.
- `--indented-code-classes=STRING` adds comma/whitespace-separated classes to Markdown
  indented code blocks only; repeated options use last-wins, with canonical `--ind`
  prefix, NUL rejection, 4,096-byte value and 256-class bounds; fenced code blocks and
  `commonmark`/`gfm`/`rst` readers are unaffected.
- `-T STRING`/`--title-prefix=STRING` prefixes standalone HTML/slide titles with
  `PREFIX – TITLE` (plain metadata head titles, while rich title-block markup stays
  rich); repeatable `-c URL`/`--css=URL` links stylesheets in standalone HTML,
  HTML4 and slide output after the style block and before header includes/math assets.
  Title prefix and CSS follow metadata < CLI defaults/events precedence, replace
  metadata CSS when no CLI `css` variable event exists, and are exposed to custom
  templates.
- `--html-q-tags[=true|false]` emits `<q>` for Quoted inlines in HTML, HTML4,
  Reveal.js and Slidy fragments/titles and adds the quoted-text CSS rule only when a
  Quoted inline was actually rendered.
- `--email-obfuscation=none|javascript|references` obfuscates exact lowercase
  `mailto:` links in body and metadata title/author/date rendering (references
  entity encoding with odd code points hex and even decimal; JavaScript
  script/noscript wrapping with humanized fallback and class handling), dropping
  mailto titles and preserving nested-link behavior.
- `--variable-json=KEY[:JSON]` (earliest `:` or `=`, missing separator means
  `true`, empty keys validated then ignored) validates/converts JSON template values with
  Pandoc-compatible diagnostics, number formatting and ordered variable-event
  precedence alongside `-V`, under shared byte/depth/node limits.
- `--base-header-level=NUMBER` (1-5) is the deprecated alias for
  `--shift-heading-level-by=(NUMBER - 1)`, order-sensitive with explicit shifts,
  warns on every occurrence (including values that fail validation) and does not
  count as a `--fail-if-warnings` warning.

### Custom templates and `-V` variables

`--template=FILE` renders one explicit template file (relative paths are read directly, not
searched in hidden data directories; missing files fail with exit `97`) for HTML, Reveal.js,
Slidy, DZSlides, S5, Slideous, plain, Markdown/GFM/CommonMark and LaTeX output. Supplying `--template` replaces the built-in
standalone wrapper for that conversion whether or not `-s` is given; the built-in default
templates remain unchanged when no `--template` is supplied. Template output is the template
file with variables substituted exactly; `$body$` is the rendered fragment body, normalized
to Pandoc's template-body convention (HTML/LaTeX drop the final writer newline, plain and
Markdown-family outputs keep Pandoc's trailing blank line).

Supported template syntax (Pandoc 3.15 behavior verified against the local oracle):

- `$name$` and `${name}` variable interpolation, including dotted nested metadata fields such
  as `$obj.nested.value$` or `${obj.nested.value}`; optional spaces around a variable
  expression are accepted.
- `$if(path)$...$else$...$endif$` conditionals with nesting; missing, empty-string, false and
  empty-list values are false, while non-empty strings/lists and maps (even empty maps) are
  true.
- `$for(path)$...$sep$...$endfor$` loops with one optional `$sep$` separator. Lists iterate
  their items; scalar strings/booleans loop once (even when empty/false); missing values loop
  zero times; maps loop once as a truthy value. Loop variables are scoped and can be nested or
  shadow outer bindings.
- `$$` produces a literal `$`; `$--` starts a line comment that runs to end of line (the line
  ending is preserved); CRLF and lone CR in template files normalize to LF.
- Malformed templates (unclosed/mismatched blocks, invalid variable names, stray terminators,
  unsupported expressions such as pipes `/` or filters) fail with exit `5` and a diagnostic
  including the template path, line and column. Template limits fail with exit `64`:
  template files up to 1 MiB, up to 50,000 syntax nodes, nesting depth up to 64, metadata value
  depth up to 32 and 100,000 value nodes, 100,000 loop iterations, and 16 MiB output.
  Invalid UTF-8 template files fail with exit `92`.

Template context:

- Every document metadata field (`MetaString`, `MetaBool`, `MetaList`, `MetaMap`,
  `MetaInlines`, `MetaBlocks`) is exposed using its format-appropriate writer rendering and
  escaping (HTML markup/escaping, Markdown escaping, LaTeX markup/escaping, plain text).
- CLI `-V KEY=VALUE` / `--variable` values override metadata and special variables and are
  inserted raw (not writer-escaped); Beamer standalone output also consumes `-V` template
  variables (theme, colortheme, fonttheme, innertheme, outertheme, fontsize, classoption,
  geometry, logo, beameroption, background-image, mainfont, etc.). `-V KEY` without `=` sets `"true"`; repeating the same
  variable forms a list whose direct interpolation concatenates the raw values and whose loop
  iterates them in order. Empty keys are ignored. `-V` also continues to supply `pagetitle`
  for built-in HTML standalone output.
- `$title$` is metadata `title` (or a `-V title` override), empty when absent; repeated
  `-V title` and `-M title` values remain ordered lists whose direct interpolation
  concatenates items and whose `$for(title)$` loop iterates them in order. For HTML
  `$pagetitle$` uses a nonempty scalar metadata/CLI-variable value (an explicit list, even
  one item, or an empty value falls back to the first input stem or `-` for stdin and blocks
  title fallback); when `pagetitle` is absent, a nonempty scalar metadata `title` supplies
  it, else the input stem. Repeated `-V pagetitle` stays a list for non-HTML templates and
  falls back to the input stem in HTML; `-V title` overrides the built-in HTML title block
  raw (repeated values concatenate in order and an empty value suppresses the block) without
  changing metadata or the head fallback. Outside HTML `$pagetitle$` is present only when
  explicitly supplied.
- For Reveal.js, custom templates receive the rendered fragment body plus Reveal defaults and
  metadata variables (`revealjs-url`, `author-meta`, `date-meta`, `title-slide-attributes-html`,
  `styles` with highlight CSS, Reveal option defaults) and the template engine supports
  `$elseif(path)$` chains and `/nowrap` path suffixes within existing node/depth/output bounds.
- For Slidy, custom templates receive the rendered HTML4 slide fragment body plus Slidy
  defaults and metadata variables (`slidy-url`, `idprefix`, `author-meta`, `date-meta`, and
  `math` for MathJax/KaTeX when math appears); `--id-prefix` supplies `idprefix` unless overridden
  by metadata or `-V`. The default standalone template embeds base/highlight/math-display CSS
  and optional math tags, XHTML 1.0 Strict chrome, title-page metadata, CSS/JS links and the
  optional TOC slide. For DZSlides, S5 and Slideous, custom templates receive the rendered
  HTML5/HTML4 slide fragment body plus `s5-url`, `slideous-url`, `slidy-url`, `idprefix`,
  `author-meta`, `date-meta`, `table-of-contents`, and `math` (Slideous appends Pandoc's
  `MathJax.Hub.Queue` MathJax call); S5 ignores `--toc` like Pandoc. Their default standalone
  templates are adapted from Pandoc's BSD-3-Clause `default.dzslides`, `default.s5` and
  `default.slideous` (see `THIRD-PARTY-NOTICES.md`); DZSlides omits the unclear-license
  `$dzslides-core$` resource unless provided via `-V`/metadata.
- For HTML with `--toc`, `$toc$` expands to the inner TOC list (`<ul>...</ul>` without the
  outer `<nav>`; empty when there are no entries) and `$body$` excludes the TOC, matching
  Pandoc custom templates. For Slidy, `$toc$` and `$table-of-contents$` both expand to the TOC
  `<ul>` list and the default template wraps it in a TOC slide. Heading numbering options still
  apply to the body.
- A metadata key named `body` overrides the rendered fragment body, as in Pandoc.
- Unsupported template output formats (Beamer, RST, Org, RTF, man, JSON, native, DOCX, EPUB, PDF) are
  rejected explicitly with exit `64` rather than silently ignoring `--template`.

Gaps: template partials/includes, template filters and pipe syntax, other slash/index lookup syntax,
and writers outside HTML/Reveal.js/Slidy/plain/Markdown-family/LaTeX are not implemented. Inline/block
metadata values are rendered with writer wrapping at a fresh line width rather than accounting
for the column offset of preceding template text, so very long rich metadata values can wrap
at slightly different points than Pandoc. YAML frontmatter keeps the existing
title/author/date/lang/pagetitle subset for ordinary legacy routes, plus simple scalar/list
include metadata; custom templates for Markdown inputs containing include metadata keys use
typed Markdown metadata extraction so lists, block scalars and inline markup in include
values are preserved (rich OpenDocument template values still have the fresh-width caveat).
The template parser/evaluator is original native Blood code derived only from
black-box Pandoc 3.15 probes; no upstream template implementation was copied. Focused
template tests cover parser/evaluator semantics, CLI rendering for HTML/plain/Markdown/LaTeX,
HTML TOC variables, diagnostics and limits.

### Header and body include files (`-H`, `-B`, `-A`)

`-H FILE`/`--include-in-header=FILE`, `-B FILE`/`--include-before-body=FILE`, and
`-A FILE`/`--include-after-body=FILE` read local text files verbatim into the canonical
`header-includes`, `include-before`, and `include-after` template variables. Options are
repeatable and preserve argument order; each occurrence also implies standalone output even
when `--standalone=false` is given. Short/spaced/attached/`=` forms, exact short-cluster
handling, Pandoc 3.15 unambiguous long-prefix thresholds (`--include-i`, `--include-b`,
`--include-a`; `--include-` is ambiguous), canonical help rows, and generated bash/zsh/fish
file-argument completions are generated from the shared `CLI_LONG_OPTIONS` table.

Include values are raw and unescaped. Explicit `-V` entries are applied before include-file
values regardless of argv interleaving, then include files in argv order; supplying `-V` or
an include file for one of the three keys replaces that key's document metadata, while
metadata remains the fallback per key when no CLI value exists. `-V` and `-M` accept the
earliest `:` or `=` delimiter. Custom templates, Reveal.js, and Typst receive values
through the shared template context; built-in standalone writers insert them at their
emission boundaries (no delimiter scanning or post-render string surgery), so document text
and include payloads may contain `</head>`, `<body>`, `</body>`, `\begin{document}`,
`\end{document}`, `#show`, or other marker lookalikes verbatim. Built-in standalone
templates for HTML, LaTeX/Beamer, Markdown-family/plain/ANSI, RST, Org, AsciiDoc, Muse,
Textile, DokuWiki, RTF, man, MS, DocBook, OpenDocument, Texinfo, ConTeXt, and Typst insert includes at
their default-template positions; OpenDocument custom templates also expose scalar/list/rich
include metadata variables. Formats whose default templates omit includes (for example
DocBook `header-includes`, Textile/DokuWiki `header-includes`, JATS/ICML, JSON/native,
and binary writers) follow that omission; `bibtex`/`biblatex` include variables remain
unsupported as a documented limitation.

File handling reuses the active `std.sys.Fs` bounded regular-file reader (no network or
shellouts): per-file limit 1,000,000 bytes, aggregate limit 4,000,000 bytes, and at most 64
files, with aggregate accounting before growth. Relative names search `--resource-path`
entries in order (or the current directory when unset/empty), including explicit `-H/-B/-A`
lookups under `--sandbox`; absolute names read directly. File contents are UTF-8 validated
before BOM removal, carriage-return removal (CRLF becomes LF), and dropping one trailing
newline, matching Pandoc 3.15. Missing/directory relative paths exit `99` with `File '<path>'
not found in resource path`; absolute I/O failures exit `1` with the `withBinaryFile` reason;
invalid UTF-8 exits `92`; oversized/too-many includes exit `64`. Template read/compile errors
precede include loading, while include errors precede metadata/input loading. Metadata
`header-includes`/`include-before`/`include-after` lookup uses exact typed metadata keys
(never raw JSON substring scans), with writer-converted values for template-supported
formats (HTML/Reveal.js/Markdown-family/plain/LaTeX/OpenDocument) and plain metadata text
fallback elsewhere (Typst's existing metadata include-list rendering for keys without CLI
overrides is preserved). Writer output buffers precharge exact include byte lengths before
allocation; ASCII hex conversion computes its exact escaped size before allocation and
writers with output ceilings use the bounded escape path.
Focused tests cover CLI/completion forms, marker-safe boundaries, malformed metadata
lookalikes, repeated precedence, sandbox/include isolation and ASCII precharge in
`core/includes_tests.blood`; separate 19-case compat and 12-case CLI differential suites sit
outside the unchanged original 88/166 cases.
Exit status: `0` success, `1` I/O error, `5` template compilation error, `6`
option/option-value error, `21` unknown input format, `22` unknown output format, `23`
unsupported format extension specifier, `64`
malformed input, unsupported citeproc/Lua/template mode, template/include limit or
render/terminal-refusal error, `83` Lua or external JSON filter missing/syntax/runtime/unsupported-feature
error, `92` invalid UTF-8 template or include file, `97` missing template file, `99` missing
bibliography or include resource file.

## Formats

Exact input format names (54 accepted): `asciidoc`, `bits`, `markdown`, `markdown_strict`, `markdown-smart`, `markdown_mmd`, `markdown_phpextra`,
`gfm`, `markdown_github`, `commonmark`, `commonmark_x`, `creole`, `haddock`, `html`, `docx`, `epub`, `fb2`, `pdf`, `odt`, `fodt`,
`csv`, `tsv`, `json`, `native`, `xlsx`, `pptx`, `latex`, `typst`, `rst`, `opml`, `org`, `pod`, `mediawiki`, `dokuwiki`, `jats`, `jira`, `docbook`, `rtf`, `man`, `mdoc`, `bibtex`, `biblatex`, `csljson`, `ris`, `endnotexml`, `djot`, `ipynb`, `muse`, `t2t`, `textile`, `tikiwiki`, `twiki`, `vimwiki`, `xml`.
`--list-input-formats` prints the 52 sorted Pandoc-inventory names: `asciidoc`, `biblatex`, `bibtex`, `bits`,
`commonmark`, `commonmark_x`, `creole`, `csljson`, `csv`, `djot`, `docbook`, `docx`, `dokuwiki`, `endnotexml`, `epub`, `fb2`, `fodt`, `gfm`, `haddock`, `html`, `ipynb`, `jats`, `jira`, `json`, `latex`, `man`,
`markdown`, `markdown_github`, `markdown_mmd`, `markdown_phpextra`, `markdown_strict`, `mdoc`, `mediawiki`, `muse`, `native`, `odt`, `opml`, `org`, `pod`, `pptx`, `ris`, `rst`, `rtf`, `t2t`, `textile`, `tikiwiki`, `tsv`, `twiki`, `typst`, `vimwiki`, `xml`, `xlsx`.
Every listed name is in Pandoc's input inventory and works; non-inventory accepted
`markdown-smart` (extension-mode input) and the non-Pandoc `pdf` reader remain accepted but
unlisted, and `latex+EXT`/`latex-EXT` (`auto_identifiers`, `raw_tex`), `typst+EXT`/`typst-EXT`, `mediawiki+EXT`/`mediawiki-EXT`,
`man+EXT`/`man-EXT`, `rtf+EXT`/`rtf-EXT`, `ris+EXT`/`ris-EXT`, `endnotexml+EXT`/`endnotexml-EXT`, `dokuwiki+EXT`/`dokuwiki-EXT`, `jira+EXT`/`jira-EXT`, `pod+EXT`/`pod-EXT`, `tikiwiki+EXT`/`tikiwiki-EXT`, `twiki+EXT`/`twiki-EXT`, `creole+EXT`/`creole-EXT`, `fb2+EXT`/`fb2-EXT`, `t2t+EXT`/`t2t-EXT`, `vimwiki+EXT`/`vimwiki-EXT`, `haddock+EXT`/`haddock-EXT`, `fodt+EXT`/`fodt-EXT`, `opml+EXT`/`opml-EXT` and `xml±east_asian_line_breaks` input specs are accepted.

Exact output format names (77 accepted): `ansi`, `asciidoc`, `asciidoc_legacy`, `asciidoctor`, `bbcode`, `bbcode_fluxbb`, `bbcode_hubzilla`, `bbcode_phpbb`, `bbcode_steam`, `bbcode_xenforo`, `beamer`, `biblatex`, `bibtex`, `chunkedhtml`, `commonmark`, `commonmark_x`, `context`, `csljson`, `djot`, `docbook`, `docbook4`, `docbook5`, `docx`, `dokuwiki`, `dzslides`, `epub`, `epub2`, `epub3`, `fb2`, `fodt`, `gfm`, `haddock`, `html`, `html4`, `html5`, `icml`, `ipynb`, `jats`, `jats_archiving`, `jats_articleauthoring`, `jats_publishing`, `jira`, `json`, `latex`, `man`, `markdown`, `markdown_github`, `markdown_mmd`, `markdown_phpextra`, `markdown_strict`, `markua`, `mediawiki`, `ms`, `muse`, `native`, `odt`, `opendocument`, `opml`, `org`, `pdf`, `plain`, `pptx`, `revealjs`, `rst`, `rtf`, `s5`, `slideous`, `slidy`, `t2t`, `tei`, `textile`, `texinfo`, `typst`, `vimdoc`, `xml`, `xwiki`, `zimwiki`.
`--list-output-formats` prints all 77 sorted accepted names (including `bbcode`/`bbcode_fluxbb`/`bbcode_hubzilla`/`bbcode_phpbb`/`bbcode_steam`/`bbcode_xenforo`, `beamer`, `revealjs`, `dzslides`, `s5`, `slideous`, `slidy`, `t2t`, `tei`, `commonmark_x`, `context`, `markua`, `vimdoc`,
AsciiDoc, ICML, DocBook 4/5 aliases, JATS, Jira, Haddock, Markua, FB2, TEI, T2T, Vimdoc, XWiki, ZimWiki, Slidy, MultiMarkdown, MS, HTML variants `html`/`html4`/`html5`, EPUB
variants `epub`/`epub2`/`epub3`, `opendocument`, `opml`, `mediawiki`, `dokuwiki`, `muse`, `djot`, `ipynb`, `t2t`, `textile`, `vimdoc`, `xml`, `xwiki`, `zimwiki` and bibliography names). `markdown_strict` output is a real strict writer (strict
escapes/HTML fallbacks/TeX conversion), while `markdown_strict` input remains the
CommonMark-derived partial reader. `asciidoctor` is a deprecated alias of `asciidoc` and
emits `[WARNING] Deprecated: asciidoctor. use asciidoc instead` unless `--quiet`.

`--list-input-formats` and `--list-output-formats` print only the supported native
input/output lists below; formats outside these lists are not claimed. The input list is
the intersection with Pandoc's input inventory (52 names); accepted non-inventory extras
`pdf` and `markdown-smart` are not listed. The output list matches all 77 accepted names
and Pandoc 3.15's 77-name output inventory (both format lists are sorted and byte-identical
to Pandoc 3.15 at `f64dd153fd`). Aliases are limited to those exact names:
`markdown_github` selects the GFM machinery, `markdown_mmd` selects the MultiMarkdown reader/writer preset, `markdown_phpextra` selects the PHP Markdown Extra reader/writer preset, `html4`/`html5` select the HTML writer,
`epub2`/`epub3` select the EPUB 2/3 writers (both output-only; `-f epub2` exits 21), and `markdown-smart` is an input mode with smart
punctuation off (it routes through typed Document Markdown with `smart=false`). All
`FORMAT+EXT`/`FORMAT-EXT` input specs are parsed by the shared `core/format_options.blood`
parser. Repeated modifiers for the same extension use plus-wins semantics (any `+` wins
over `-` regardless of order, matching Pandoc 3.15). Markdown writer output specs accept
implemented writer toggles through shared `format_spec`: `citations` (`markdown+citations`
default, `markdown-citations` disables citation rendering), `bracketed_spans`, `emoji`,
`fenced_code_attributes`, `fenced_divs`, `four_space_rule`, `grid_tables`, `gutenberg`,
`implicit_figures`, `intraword_underscores`, `link_attributes`, `mark`, `markdown_in_html_blocks`,
`multiline_tables`, `native_divs`, `native_spans`, `pipe_tables`, `raw_attribute`, `raw_html`,
`raw_tex`, `simple_tables`, `smart`, `strikeout`, `subscript`, `superscript`, `table_captions`,
`wikilinks_title_after_pipe` and `wikilinks_title_before_pipe`; unknown switches (including
`task_lists`) exit 23 and legacy `markdown-smart` output keeps its class-22 unknown-format
diagnostic. `markdown_strict` output accepts `pipe_tables`/`raw_html`/`strikeout`/`subscript`/
`superscript`; `plain` accepts `four_space_rule`/`gutenberg`/`smart`; `org` accepts its ten
input/output modifiers (`ascii_identifiers`, `auto_identifiers`, `citations`,
`east_asian_line_breaks`, `fancy_lists`, `gfm_auto_identifiers`, `smart`, `smart_quotes`,
`special_strings`, `task_lists`); `typst` accepts `smart`; `djot` accepts
`east_asian_line_breaks`/`sourcepos`; `latex` and `rst` accept `smart`; `html` accepts
`smart`/`raw_html`/`empty_paragraphs`. The Markdown reader supports 44 listed / 44 accepted
(31 `+`, 13 `-`, including listed `+markdown_in_html_blocks` in alphabetical order; 30 missing
vs Pandoc's 74: 16 `+`, 14 `-`) reader extensions through
`markdown+EXT`/`markdown-EXT` (`markdown/options.blood`:
alerts, ascii_identifiers, auto_identifiers, autolink_bare_uris, citations, definition_lists,
emoji, example_lists, fancy_lists, fenced_divs, footnotes, four_space_rule, grid_tables,
header_attributes, implicit_figures, inline_notes, latex_macros, line_blocks,
lists_without_preceding_blankline, mark, markdown_in_html_blocks, multiline_tables, native_divs, native_spans,
pipe_tables, raw_attribute, raw_html, raw_tex, rebase_relative_paths, simple_tables, smart,
space_in_atx_header, spaced_reference_links, startnum, strikeout, subscript, superscript,
table_captions, tex_math_dollars, tex_math_double_backslash, tex_math_single_backslash,
wikilinks_title_after_pipe, wikilinks_title_before_pipe, yaml_metadata_block). Markdown
example lists cover `(@)`, `(@label)`, `(N@label)` and direct `@label.`/`@label)`/`N@label.` markers
with Pandoc-compatible global numbering, duplicate and explicit-label ordering, forward/bare/ranged
references (`@label`, `(@label)`, `(@a--@b)`), Unicode label grammar, list-boundary splitting,
nested-container rules, and `example_lists`/`fancy_lists` toggles (typed AST; per-line context
state keeps indented list lookahead linear); `markdown_mmd`
selects the Pandoc 3.15 MultiMarkdown preset with its canonical 69-switch implemented
extension inventory (`markdown_mmd+EXT`/`markdown_mmd-EXT`, truthful
`--list-extensions=markdown_mmd`, plus-wins precedence; unimplemented names such as
`east_asian_line_breaks`, `gutenberg`, `literate_haskell`, `old_dashes` and
`table_attributes` are rejected with exit 23): reader defaults include MMD title-block metadata (lowercased keys,
plain inline values, no YAML/`%` title block), trailing heading identifiers and implicit
header references, reference-definition link attributes (continuation lines, id/class
mapping), `markdown="1"` raw block divs, short `~`/`^` sub/superscripts, backtick code
fences (tilde fences via `+fenced_code_blocks`), manual backslash hard breaks, all-symbol
escaping and disabled smart/citations/strikeout/native-divs/fenced-divs/YAML defaults; writer
defaults emit MMD title-block metadata (or YAML with `+yaml_metadata_block`), explicit
heading `[id]` suffixes, `<div ... markdown="1">` blocks, raw HTML span/link fallbacks,
two-space hard breaks, space-before-language code fences, MMD list normalization and the
matching `markdown_mmd` output extension preset; `markdown_phpextra` reuses the shared Markdown reader/writer and 69-switch implemented inventory with Pandoc 3.15 PHP Extra defaults (`+abbreviations`, `+definition_lists`, `+fenced_code_blocks`, `+footnotes`, `+header_attributes`, `+intraword_underscores`, `+link_attributes`, `+markdown_attribute`, `+pipe_tables`, `+raw_html`, `+shortcut_reference_links`, `+spaced_reference_links`; smart punctuation, raw TeX/attributes, backtick fences, fenced code attributes, YAML metadata and Pandoc-only tables/lists/spans/divs are off). Its reader covers abbreviation-definition stripping, header/link attributes without automatic IDs, tilde fenced blocks, footnotes, definition lists and pipe tables, raw HTML and `markdown="1"` divs, intraword underscores and reference links; its writer emits PHP Extra attrs, tilde fences, pipe tables without caption markers, raw HTML/span/link fallbacks, two-space hard breaks, raw blocks, `<div markdown="1">` divs, smart/script/strikeout/math/structure toggles, standalone metadata behavior and `-H/-B/-A` includes. The five unmodeled Pandoc extension names (`east_asian_line_breaks`, `gutenberg`, `literate_haskell`, `old_dashes`, `table_attributes`) are intentionally unadvertised and rejected exit 23; the CommonMark-family readers `gfm` (and `markdown_github`), `commonmark` and `commonmark_x`
accept their 26 implemented toggles (alerts, ascii_identifiers, attributes,
autolink_bare_uris, bracketed_spans, definition_lists, emoji, fenced_divs, footnotes,
gfm_auto_identifiers, hard_line_breaks, implicit_figures, pipe_tables, raw_attribute,
raw_html, smart, sourcepos, strikeout, subscript, superscript, task_lists,
tex_math_dollars, tex_math_gfm, wikilinks_title_after_pipe,
wikilinks_title_before_pipe, yaml_metadata_block) with real effects (GFM and commonmark_x
default emoji on; commonmark default off); `latex+raw_tex`/`latex-raw_tex` toggle raw TeX,
`latex+auto_identifiers`/`latex-auto_identifiers` toggle automatic heading IDs, and
`latex+latex_macros`/`latex-latex_macros` toggle macro expansion and definition
preservation (defaults on; repeated modifiers plus-wins); the HTML reader accepts the
17 Pandoc HTML reader modifiers (`ascii_identifiers`, `auto_identifiers`,
`east_asian_line_breaks`, `empty_paragraphs`, `epub_html_exts`,
`gfm_auto_identifiers`, `line_blocks`, `literate_haskell`, `native_divs`,
`native_spans`, `raw_html`, `raw_tex`, `smart`, `task_lists`, `tex_math_dollars`,
`tex_math_double_backslash`, `tex_math_single_backslash`) through
`html+EXT`/`html-EXT`; the typed HTML reader implements the reader-affecting switches
(`epub_html_exts` handles `epub:type` footnote/noteref markup; `task_lists` and
`literate_haskell` validate and match Pandoc's observed inert HTML-reader behavior).
Legacy Document-backed HTML routes forward the legacy reader switches (`smart`,
`raw_html`, `raw_tex`, `native_spans`, `empty_paragraphs`), while typed HTML routes
apply the full option state; and `typst+EXT`/`typst-EXT` toggle
the six Typst reader extensions (`auto_identifiers`, `smart`, `ascii_identifiers`,
`gfm_auto_identifiers`, `citations`, `east_asian_line_breaks`), the five MediaWiki
extensions (`auto_identifiers`, `ascii_identifiers`, `east_asian_line_breaks`,
`gfm_auto_identifiers`, `smart`), the seven DokuWiki extensions
(`ascii_identifiers`, `auto_identifiers`, `east_asian_line_breaks`,
`gfm_auto_identifiers`, `raw_html`, `smart`, `tex_math_dollars`), the T2T `east_asian_line_breaks` toggle, the four TikiWiki reader extensions (`ascii_identifiers`, `auto_identifiers`, `east_asian_line_breaks`, `gfm_auto_identifiers`), the five TWiki reader extensions (`ascii_identifiers`, `auto_identifiers`, `east_asian_line_breaks`, `gfm_auto_identifiers`, `smart`), the four VimWiki reader extensions (`ascii_identifiers`, `auto_identifiers`, `east_asian_line_breaks`, `gfm_auto_identifiers`), the Creole reader extension (`east_asian_line_breaks`), the five Muse extensions
(`amuse`, `ascii_identifiers`, `auto_identifiers`, `east_asian_line_breaks`,
`gfm_auto_identifiers`), the T2T `east_asian_line_breaks` toggle (reader-affecting; output validated inert), the four man reader toggles
(`auto_identifiers`, `ascii_identifiers`, `gfm_auto_identifiers`, accepted no-op
`east_asian_line_breaks`), the RTF `east_asian_line_breaks` toggle, the Jira, Markua, XWiki, ZimWiki, FB2, TEI and Vimdoc
`east_asian_line_breaks` toggles, and the six BBCode dialects' `east_asian_line_breaks` toggles (validated and advertised as `-east_asian_line_breaks`;
Haddock's reader removes soft breaks between East Asian wide characters while the listed formats are accepted no-ops), the ConTeXt writer's eight output toggles (ntb/tagging change output; identifier/smart/raw/line-break toggles validated like Pandoc) and the ten Org
modifiers (`auto_identifiers`, `ascii_identifiers`, `gfm_auto_identifiers`, `citations`,
`special_strings`, `task_lists`, `fancy_lists`, `smart`, `smart_quotes`,
`east_asian_line_breaks`) through the same shared parser; MediaWiki, DokuWiki, TikiWiki, TWiki, VimWiki, Muse, T2T, Jira, Haddock, Markua, XWiki, ZimWiki, FB2, TEI, Vimdoc, ConTeXt, the six BBCode dialects and OPML specs
are validated for both input and output (Haddock supports both input and output; Markua, XWiki, ZimWiki, TEI, Vimdoc, ConTeXt and the six BBCode dialects output-only; FB2, T2T and OPML input/output; OPML shares the truthful implemented Markdown inventory), with DokuWiki's `raw_html` affecting HTML writer (TikiWiki, Creole and VimWiki are read-only; TikiWiki's and Creole's `east_asian_line_breaks` is accepted as a no-op and VimWiki's filters wide-character SoftBreaks, and TWiki is read-only with effective `smart` and no-op `east_asian_line_breaks`)
output and all other output modifiers ignored like Pandoc, while Org input and output specs
are parsed independently into `OrgOptions` with exact exit-23 errors on unknown
extensions. Every advertised reader toggle has a real effect except documented
preserving/inert switches matching Pandoc (CommonMark-family `raw_html`; HTML
`task_lists`/`literate_haskell`; Jira/Markua/XWiki/ZimWiki/FB2/TEI/Vimdoc and BBCode-family `east_asian_line_breaks`); unknown or
unimplemented extensions fail with exit `23` and Pandoc's unsupported-extension diagnostic
instead of being accepted as no-ops. Emoji shortcodes use an original curated subset
(208 entries / 215 shortcode names mapped to Unicode code points, no copied GPL/CC-BY/GitHub
mapping table; unknown shortcodes stay literal), with GFM/commonmark_x enabled by default
and Markdown/CommonMark opt-in. CommonMark `sourcepos` is bounded/indexed and covers
top-level paragraph wrapper `Div`s, heading `data-pos`, direct `data-pos` on inline
Code/Link/Image, and inline `Str`/`Space`/emphasis/strong/strikeout/Math/RawInline
wrapper `Span`s; list-item/container/other block wrappers and punctuation-split inline
tokens remain approximate or unannotated, and columns count Unicode scalar values. The
typed GFM/CommonMark/CommonMark_x readers also follow Pandoc pipe-table cell splitting
(including escaped/backslash/code-span pipes and header/delimiter shape checks), strict
first-closer multiline TeX math and GFM backtick math, task marker/tightness details,
container alerts and quote/list footnote definitions (including nested-reference empty
Str and self-reference literals), heading-attribute closing order, empty-attribute
rejection, Pandoc inline-attribute token splitting, container definition lists, smart
dash/quote runs, literal ! plus newline wikilinks, and linear bounded unclosed
delimiter/URL scans. Markdown `rebase_relative_paths` checks aggregate relative
link/image prefix growth before allocation against the existing shared 500,000-byte
file-scope aggregate generated-output limit (`FILE_SCOPE_MAX_OUTPUT_BYTES`) across direct,
multi-input and `--file-scope` inputs, including YAML metadata; exhaustion fails with an
explicit exit-64 conversion error
(`bpandoc: rebase_relative_paths URL prefix expansion exceeds the 500000-byte aggregate output limit`)
before stdout/output-file writes and without reading link targets. Known non-extension format names (`html-smart` etc.),
`md` and `tex` reject as unknown input format exit `21`.
`--list-extensions[=FORMAT]` prints accurate implemented inventories (default `markdown`;
CommonMark-family defaults; `latex` `+auto_identifiers
+latex_macros
-raw_tex`; `fodt` nine switches
`-ascii_identifiers\n+auto_identifiers\n-east_asian_line_breaks\n-empty_paragraphs\n-gfm_auto_identifiers\n-native_numbering\n-styles\n-xrefs_name\n-xrefs_number\n`;
`html`/`html4`/`html5` 17 lines
`-ascii_identifiers\n+auto_identifiers\n-east_asian_line_breaks\n-empty_paragraphs\n-epub_html_exts\n-gfm_auto_identifiers\n+line_blocks\n-literate_haskell\n+native_divs\n+native_spans\n-raw_html\n-raw_tex\n-smart\n-task_lists\n-tex_math_dollars\n-tex_math_double_backslash\n-tex_math_single_backslash\n` (all 17 validated; `epub_html_exts` effective; `task_lists` and `literate_haskell` match Pandoc's inert HTML-reader behavior); `opendocument` five output switches;
`typst` `-ascii_identifiers\n-auto_identifiers\n+citations\n-east_asian_line_breaks\n-gfm_auto_identifiers\n+smart\n`;
`mediawiki` `-ascii_identifiers\n+auto_identifiers\n-east_asian_line_breaks\n-gfm_auto_identifiers\n-smart\n`;
`man` `-ascii_identifiers\n+auto_identifiers\n-east_asian_line_breaks\n-gfm_auto_identifiers\n`;
`rtf` `-east_asian_line_breaks\n`; `jira` `-east_asian_line_breaks\n`; `tikiwiki` `-ascii_identifiers\n+auto_identifiers\n-east_asian_line_breaks\n-gfm_auto_identifiers\n`; `twiki` `-ascii_identifiers\n+auto_identifiers\n-east_asian_line_breaks\n-gfm_auto_identifiers\n-smart\n`; `vimwiki` `-ascii_identifiers\n+auto_identifiers\n-east_asian_line_breaks\n-gfm_auto_identifiers\n`; `creole` `-east_asian_line_breaks\n`; `haddock` `-east_asian_line_breaks\n`; `markua` `-east_asian_line_breaks\n`; `context` output-only eight defaults `-ascii_identifiers\n+auto_identifiers\n-east_asian_line_breaks\n-gfm_auto_identifiers\n-ntb\n-raw_tex\n+smart\n-tagging\n`; `fb2` `-east_asian_line_breaks\n`; `tei` `-east_asian_line_breaks\n`; `xwiki` `-east_asian_line_breaks\n`; `zimwiki` `-east_asian_line_breaks\n`; `vimdoc` `-east_asian_line_breaks\n`; `bbcode`, `bbcode_fluxbb`, `bbcode_hubzilla`, `bbcode_phpbb`, `bbcode_steam` and `bbcode_xenforo` `-east_asian_line_breaks\n`; `opml` shares the truthful implemented Markdown inventory;
`dokuwiki` `-ascii_identifiers\n-auto_identifiers\n-east_asian_line_breaks\n-gfm_auto_identifiers\n-raw_html\n+smart\n-tex_math_dollars\n`; `t2t` `-east_asian_line_breaks\n`; `muse` five modifiers
`+amuse\n-ascii_identifiers\n+auto_identifiers\n-east_asian_line_breaks\n-gfm_auto_identifiers\n`; `org` ten modifiers
`-ascii_identifiers\n+auto_identifiers\n+citations\n-east_asian_line_breaks\n-fancy_lists\n-gfm_auto_identifiers\n-smart\n-smart_quotes\n+special_strings\n+task_lists\n`;
known formats with no extension support return an empty string; unknown formats or extra
arguments exit `6`). `--abbreviations=FILE` reads a bounded local UTF-8 regular file of one
literal abbreviation per line (one leading BOM and CR bytes removed, sorted/deduplicated, no
trim/comments) and replaces the built-in Markdown abbreviation list; an empty file disables all
abbreviations. Only the final repeated path is read, only during conversion (not help/version/
list/completion actions), with Pandoc's `withBinaryFile` exit 1 for path/directory errors and
the shared include-file UTF-8 offset/width-2 hex exit 92 diagnostic (`core/includes.blood`).
Typed `markdown`/`markdown_mmd` routes apply exact Unicode/ASCII alphanumeric+dot token plus
whitespace NBSP replacement only with smart enabled, in ordinary text and citation
prefix/suffix/author-in-text/suppress-author contexts (quoted and emphasis content expands;
code/math contexts do not); GFM/CommonMark/CommonMark_x ignore abbreviations like Pandoc and
the existing legacy `markdown_strict`/`markdown-smart` routing is unchanged. `--typst-input KEY[=VALUE]` supplies bounded `sys.inputs` values to
the Typst reader. Explicit JATS
writer extension specifiers such as `jats+element_citations`, `jats+auto_identifiers` or
`jats_archiving-east_asian_line_breaks` are rejected with exit `23` and an explicit
unsupported-extension diagnostic instead of being silently ignored; plain `jats`/`jats_*`
names remain available. The `opendocument` writer accepts `+EXT`/`-EXT` chains for its
implemented layout switches (`native_numbering`, `xrefs_name`, `xrefs_number`,
`empty_paragraphs`, plus Pandoc's accepted no-op `east_asian_line_breaks`); unknown
extensions reject with exit `23` and point to `--list-extensions=opendocument`. The
`fodt` reader/writer accepts the full Pandoc 3.15 `fodt` inventory (nine switches:
`native_numbering`, `xrefs_name`, `xrefs_number`, `empty_paragraphs` have real
layout effects; the identifier toggles, `east_asian_line_breaks` and `styles` are
accepted for both directions, with `+styles` reader styling currently inert); unknown
extensions reject with exit `23` and point to `--list-extensions=fodt`. The
`mediawiki` writer accepts the same five MediaWiki switches with validation and ignored
effect like Pandoc; unknown extensions reject exit `23`. The GFM/CommonMark/CommonMark_x
writers accept their full Pandoc 3.15 writer extension inventory through shared
`core/format_options.blood` and `commonmark/writer_options.blood` (real toggles for tables, notes,
alerts, attributes/spans, divs/definitions, task/strike/scripts, raw HTML/raw attributes,
smart, emoji, fancy lists, math, hard breaks, YAML metadata and wikilinks; read-only names
accepted as preserving no-ops); unknown extensions reject exit `23`. The Markdown family
writers parse output extension specs through shared `format_spec`: Markdown accepts its full
implemented switch inventory (`raw_html`, `raw_tex`, `raw_attribute`, tables, `implicit_figures`,
spans/link attributes, fenced divs/code attributes, HTML-block handling, captions, `smart`,
`mark`, `four_space_rule`, `gutenberg`, `lhs`, `emoji`, wikilinks title order, strikeout,
superscript/subscript) with real writer effects and `markdown-smart`/`-EXT`/`+EXT` plus-wins
ordering; `markdown_strict` accepts `raw_html`, `pipe_tables`, `strikeout`, `superscript` and
`subscript`; `plain` accepts `four_space_rule`, `gutenberg` and `smart`. Typst, LaTeX and RST
output specs accept `smart` with real effects, and HTML output accepts `smart`/`raw_html` as
verified Pandoc-inert pass-through toggles plus `empty_paragraphs`. Unsupported output switches
reject exit `23`; remaining writer-side format families without extension parsing still reject
output extension specs.

| Format | Input | Output | Native status / notes |
|---|---|---|---|
| Markdown | `markdown`, `markdown+EXT`/`markdown-EXT`, `markdown_strict`, `markdown-smart` | `markdown`, `markdown+EXT`/`markdown-EXT`, `markdown_strict`, `markdown-smart` | Default Markdown reader enables smart punctuation and supports 44 listed / 44 accepted (31 `+`, 13 `-`, including listed `+markdown_in_html_blocks` in alphabetical order; 30 missing vs Pandoc's 74: 16 `+`, 14 `-`) `+EXT`/`-EXT` reader toggles (`core/format_options.blood`, `markdown/options.blood`, `--list-extensions=markdown`, plus-wins for repeated modifiers) and implements `--indented-code-classes=STRING` for Markdown indented code blocks (comma/whitespace split, last-wins, `--ind` prefix, NUL/4,096 B/256-class bounds; fenced blocks and `commonmark`/`gfm`/`rst` unaffected), including alerts, emoji spans/shortcodes, `==mark==` spans, wikilinks, TeX backslash math, bare autolinks, spaced reference links, blankline/space-in-ATX/four-space list and heading rules, ASCII heading IDs and input-path rebasing (aggregate prefix growth bounded by the reused 500,000-byte limit with explicit exit-64 failure on exhaustion, no silent skip); `markdown-smart` routes typed Document Markdown with `smart=false`. Direct `markdown` inputs use the complete typed AST reader (`markdown/reader.blood`, `markdown/inline.blood`, `markdown/meta.blood`) for JSON/native/ODT/Markdown/AsciiDoc/JATS/ICML/MS outputs and eligible HTML fragments: YAML metadata variants, Div/Figure/DefinitionList/LineBlock (line_blocks extension with continuations, blank rows, NBSP leading indentation, inline formatting, block-like continuation lines and pipe-table disambiguation), Citations, rich multi-block Notes, full Tables (pipe/grid with alignment and `--columns` widths), attributes, styled spans/scripts/smallcaps/quotes, math, raw TeX/HTML, fancy/start/example lists, table captions (before/after, including attribute-only), multiline/simple header-derived alignment and relative widths, canonical grid separator/span/block-cell parsing, degenerate or mismatched pipe-table headers, leading-blank YAML metadata blocks, smart default abbreviations plus `--abbreviations=FILE` custom/default/empty token lists (literal BOM/CR file parsing, repeat last-wins, bounded local regular file and shared include UTF-8 diagnostics, citation prefix/suffix/author forms with code/math exclusion), examples and macro expansion within bounded limits (shared plus-wins parsing and caps preserved), plus single-quoted attribute values, bracketed-span attrs/underline/smallcaps, semantic span bridge tags, title-only reference definitions, implicit-figure alt normalization and grid-table alignment/footer rows. Typed Markdown output (`ast/markdown.blood`, `markdown/tables.blood`, `markdown/to_md.blood`, `markdown/writer_options.blood`) renders JSON/native/Markdown/strict/HTML/ODT typed ASTs directly to Pandoc 3.15 Markdown (headings/attrs, spans/citations/notes, lists/definition lists/figures/divs/raw blocks, pipe/grid/simple/multiline tables with widths/alignment, standalone YAML metadata and standalone nested `--toc` lists (with link attributes according to extension state), `--wrap`/`--columns`) when there are no filters/citeproc/templates, including HTML→Markdown with `--wrap=preserve` through the typed writer, plus real writer extension switches through shared `format_spec` (raw HTML/TeX/attribute ordering, table style/caption/pipe spanning/width layout with exact
| Markdown PHP Extra | `markdown_phpextra`, `markdown_phpextra+EXT`/`markdown_phpextra-EXT` | `markdown_phpextra`, `markdown_phpextra+EXT`/`markdown_phpextra-EXT` | Pandoc 3.15 PHP Markdown Extra reader/writer preset reusing the typed Markdown AST/parser/writer (`markdown/options.blood`, `markdown/writer_options.blood`, `ast/markdown.blood`): truthful canonical 69-switch `--list-extensions=markdown_phpextra` inventory with exact Pandoc `+`/`-` PHP Extra defaults, plus-wins parsing, unknown/reader-only writer names rejected exit 23 and the five unmodeled Pandoc names (`east_asian_line_breaks`, `gutenberg`, `literate_haskell`, `old_dashes`, `table_attributes`) intentionally absent; reader covers abbreviation-definition stripping, header/link/image attrs without automatic IDs, intraword underscores, footnotes/definition lists/pipe tables, tilde fenced blocks and `markdown="1"` HTML divs, raw HTML/reference links and all wired PHP Extra overrides; writer covers PHP Extra heading/link attrs, tilde/backtick code fences, pipe tables/caption placement, raw HTML/span/link fallbacks, markdown-attribute divs, two-space/backslash hard breaks, smart/strikeout/script/math/div/figure/table toggles, standalone metadata omission (or YAML/MMD title block when enabled), standalone TOC and bounded `-H/-B/-A` includes, with no new parser/writer duplication and existing Markdown/MMD/strict/GFM/CommonMark behavior and bounds preserved. |
| Markdown MMD | `markdown_mmd`, `markdown_mmd+EXT`/`markdown_mmd-EXT` | `markdown_mmd`, `markdown_mmd+EXT`/`markdown_mmd-EXT` | Pandoc 3.15 MultiMarkdown reader/writer preset sharing the typed Markdown AST and parser (`markdown/options.blood`, `ast/markdown.blood`): truthful canonical 69-switch `--list-extensions=markdown_mmd` inventory shared by reader/writer option dispatch and CLI/upstream spec validation with plus-wins parsing and unsupported names rejected exit 23; reader covers bounded MMD title-block metadata, `[id]` heading identifiers and emoji-aware gfm_auto_identifiers (actual Unicode reverse lookup, shortcode aliases, ascii folding, sequential explicit-ID reservation and linear bounded collision cursors), indexed event-driven implicit header references (setext/nested headings; fences, indented code, raw HTML/TeX and comments excluded; explicit definitions win) with synthetic definitions bounded before growth, reference-definition link attributes (including continuations and id/class mapping), `<div markdown="1">` raw-block markdown attributes, short sub/superscripts, backtick vs fenced code defaults, escapers, escaped-line-break toggle and MMD extension overrides; writer covers MMD title-block metadata vs YAML override, explicit heading `[id]` suffixes, `markdown="1"` HTML divs, raw HTML span/link/image fallbacks, raw attribute fences/inlines, two-space/backslash hard breaks, backtick/tilde code fences, MMD list normalization, smart/strikeout/script toggles and token-level escaping. Typed routes cover native/JSON/HTML/Markdown/plain and Document-backed conversions; the plain writer preserves AST list markers/start numbers/styles (including roman and example lists) and renders sub/superscripts (unicode or `_()`/`^()` fallback) identically for direct and JSON→plain output with no input-format flag. All 69 advertised MMD switches are wired to real reader effects (abbreviations strip definitions outside code and preserve container prefixes; `markdown_in_html_blocks` is reader-only in the writer spec). Title-block and synthetic implicit-reference buffers enforce bounded metadata/inline/work/expansion/output budgets; sink expansion prechecks the exact next growth-class capacity delta before allocation, charges the actual reserved delta after allocation, and rejects/rolls back without retaining oversize capacity on error. Known limits: implicit labels over pkg/md's 999-scalar reference-label cap are left literal rather than emitting junk definitions; listed reader-only toggles are rejected by the writer format spec; RST writer subscript backslash and image class rendering remains on the pre-existing legacy path. Five switch limitations remain from the audited 69-switch mapping (none is a no-semantics flag): `fenced_code_blocks` off has a fence parity edge, `markdown_in_html_blocks` is oracle-default no-effect while wired as a reader switch here, `multiline_tables` has a column-width shape difference, and `subscript`/`superscript` off differ under `short_subsuperscripts`. |
| GFM | `gfm`, `markdown_github` | `gfm`, `markdown_github` | Direct typed GFM reader (`commonmark/reader.blood`, `commonmark/inline.blood`, `commonmark/options.blood`) for typed outputs (JSON/native/ODT/Markdown/HTML fragments/AsciiDoc/JATS/ICML) with Pandoc 3.15 GFM defaults: straight punctuation, pipe tables, bullet task lists, strikeout, GFM heading identifiers (emoji-aware via the curated bidirectional 208-entry table: actual Unicode sequences map to canonical shortcode names while shortcode span aliases keep their exact spelling; ascii_identifiers folding; pre-collected explicit IDs and linear per-base suffix cursors with a precharged 8 MiB generated-byte cap), bare URI/email autolinks, footnotes, TeX dollar math, YAML metadata and alerts as `Div` with a `title` `Div`; explicit `+EXT`/`-EXT` toggles have real effects and unsupported extensions reject exit 23. Emoji shortcodes use the curated 208-entry/215-shortcode subset (default on; unknown literal; no copied GPL/CC mapping table) with `-emoji` disabling them; fancy_lists and implicit_header_references remain known limits. CommonMark-family `raw_html` is an explicitly documented preserving toggle accepted in any order (raw HTML blocks/inlines preserved like Pandoc); sourcepos is bounded/indexed and adds wrapper/data-pos attributes for top-level paragraphs, headings and supported inline spans (limits below); wikilinks_title_* parses wiki links/images. Typed GFM output (`commonmark/x_writer.blood`, `ast/markdown.blood`, `commonmark/writer_options.blood`) renders from the complete AST: padded pipe tables with captions/attributes/foot/multi-head body rows and HTML fallback for complex or line-break cells; footnote definitions `[^1]`; GFM alerts (`> [!NOTE]` etc.); task lists, strikeout, HTML sup/sub, GFM math (dollar-code inline/math fence or dollar math with toggle), raw HTML/raw-attribute blocks/spans, smart escaping, setext headings with hard breaks, language-class code fences/sourceCode div unwrapping, greedy attribute wrapping and standalone YAML metadata; `gfm+EXT`/`gfm-EXT` writer toggles cover the full Pandoc writer extension inventory (real switches plus read-only preserving names) with unknown extensions exit 23. Reader known limits: fancy_lists and implicit_header_references; emoji uses the curated 208-entry/215-shortcode subset (default on; unknown literal); sourcepos covers top-level paragraph wrapper Divs, heading data-pos and inline Str/Space/emphasis/strong/strikeout Spans (list/container wrappers, other block kinds and punctuation-split inline tokens are approximate/unannotated; columns count Unicode scalar values); standalone `--toc` emits bounded GFM bullet lists (with `{#toc-ID}` attributes only under `+attributes`), and templates support `$toc$` placement. |
| CommonMark | `commonmark` | `commonmark` | Direct typed CommonMark reader with strict CommonMark defaults (no smart punctuation, tables, tasks, strikeout, math, footnotes, emoji or heading IDs; raw HTML blocks/inlines preserved) plus implemented `+EXT`/`-EXT` toggles including emoji (curated 208-entry/215-shortcode subset, default off; unknown literal), emoji-aware gfm_auto_identifiers (actual Unicode reverse lookup, shortcode aliases, ascii folding, explicit-ID reservation and linear bounded collision cursors), sourcepos (bounded indexed top-level paragraph wrapper Divs, heading data-pos and inline Str/Space/emphasis/strong/strikeout Spans; container/other-block/punctuation limits), wikilinks_title_* and commonmark_x default attributes/spans/definitions; documented preserving `raw_html` toggles match Pandoc; JSON/native/ODT/Markdown/HTML fragments/AsciiDoc/JATS/ICML outputs use the typed AST, other Document-backed routes keep the legacy reader/bridge. Typed CommonMark output renders through the shared CommonMark-family writer: HTML table fallback with caption/colgroup/alignment/foot/header/footnote HTML, `[1]` note definitions, native TeX math, HTML `<s>/<sup>/<sub>/Div/Figure` fallbacks (or unicode/plain/`[TABLE]`/`&nbsp;` fallbacks when raw_html is disabled), definition-list fallback, setext headings with hard breaks, raw HTML/raw-attribute handling, no standalone YAML metadata unless `+yaml_metadata_block`, and `commonmark+EXT`/`commonmark-EXT` writer toggles through the shared format-spec parser. Standalone `--toc` emits bounded CommonMark bullet lists (attributes require `+attributes`) and templates support `$toc$`. |
| CommonMark_x | `commonmark_x` | `commonmark_x` | Direct typed CommonMark_x reader and writer with Pandoc 3.15 richer defaults: smart punctuation, header/link/image/code attributes, bracketed spans, fenced divs, definition lists, footnotes, emoji-aware GFM heading IDs (curated Unicode/shortcode aliases, explicit IDs pre-reserved before auto assignment, linear bounded collision cursors), pipe tables, raw attributes, strikeout, sub/superscript, task lists, TeX math, YAML metadata and alerts as `Div`; reader explicit toggles reject unsupported extensions exit 23. Output `commonmark_x` uses the typed AST writer (`commonmark/x_writer.blood`): pipe tables like GFM with HTML fallback for complex cells, footnote definitions, braced fenced-div/attribute output, raw attribute blocks/spans, smart escaping, hard-break line blocks, HTML figure fallbacks and standalone YAML metadata; unlike `commonmark`, tables/notes/attrs stay markdown syntax. Reader implements default emoji (curated 208-entry/215-shortcode subset; unknown literal), sourcepos (same bounded top-level paragraph/heading/inline-span coverage and limits as GFM) and wikilinks_title_* toggles; fancy_lists and implicit_header_references remain known limits; standalone `--toc` and templates (including `$toc$`) are supported. Typed CommonMark_x output preserves pipe tables, braced attrs/divs, raw attributes, smart escaping, hard-break line blocks, HTML figure fallbacks and standalone YAML metadata, and adds alerts (`> [!NOTE]`), emoji shortcodes, wikilinks, fancy list markers, raw_html-disabled fenced figure/caption short-caption output, uppercase smallcaps fallback and `&nbsp;` list separation; `commonmark_x+EXT`/`commonmark_x-EXT` format specs accept the full writer extension inventory. |
| Plain | — | `plain`, `plain+EXT`/`plain-EXT` | Writer-only plain text dialect with a direct typed-AST writer (`markdown/plain.blood`) for eligible typed inputs (including Markdown/LaTeX/JSON/native/DOCX/OPML/RIS/Typst/Djot/etc. without template/citeproc/Lua stages) and legacy Document fallback: paragraphs/headings/lists/definitions/quotes/code/figures/divs, LineBlock indentation/wrapping/Unicode width/notes, simple/multiline/grid tables with captions/alignment/spans/rowspans/foot/body groups/notes, nested notes once, standalone title/author/date metadata, `--wrap`/`--columns`/`--tab-stop`/`--ascii`, output specs with real `four_space_rule` (4-space list/definition markers), `gutenberg` (uppercase level-1 headings with blank-line framing) and `smart` (ASCII smart punctuation/quotes) effects, and bounded standalone `--toc` plain bullet lists (metadata/depth/template `$toc$` placement). Bounds: depth, aggregate rectangular table cells 65,536, work 4,000,000, 64 MiB pre-growth output guard, 4,096 notes; cells render once and reflow rendered tokens without recursive re-render. Standalone TOC, template, Lua and citeproc routes are preserved; writer-only. |
| Creole | `creole`, `creole+EXT`/`creole-EXT` (no `.creole` inference) | — | Native typed AST reader-only module (`wiki/creole_reader.blood`, `wiki/creole_options.blood`, `wiki/creole_tests.blood`, `wiki/creole_cli_tests.blood`): levels 1-6 raw-text headings, paragraphs, exact four-hyphen rules, nowiki blocks and inline Code, bold/italic with Pandoc's observed recursive/unclosed delimiter behavior, explicit links/images, free URLs with entity decoding/trimming, tilde escapes, line breaks, nested lists, inline-aware pipe tables (optional first-row header, synthetic header, aggregate 65,536 rectangular cells), shared tab expansion honoring `--tab-stop`/`--preserve-tabs`, and one validated/listed no-op `east_asian_line_breaks` extension with shared plus-wins parsing; reader-only (unknown output format exit 22). Bounds: 16 MiB input, 65,536 lines, depth 256, work 2,000,000, 131,072 expansions/4,000,000 expanded bytes, 4,096 headings, 65,536 list items/table cells, 16 MiB output, 524,288 nodes. Limits: generic exit-64 malformed diagnostics and pure-WikiCreole subset without plugins/blockquote rendering. |
| MediaWiki | `mediawiki`, `mediawiki+EXT`/`mediawiki-EXT`, `.wiki` | `mediawiki`, `mediawiki+EXT`/`mediawiki-EXT`, `.wiki` | Native typed AST reader/writer (`wiki/mediawiki_reader.blood`, `wiki/mediawiki_writer.blood`, `wiki/mediawiki_tests.blood`). Reader covers headings with Pandoc's first-closing `=` run/remainder split and duplicate IDs, paragraphs, inline markup (quote-run nesting/adjacent true-emphasis merging and unclosed fallback, HTML tags, code, math, entities, multiline/spaced nowiki, complete-comment handling), wiki/external links (pipe trick, Unicode linktrail, nested-bracket rejection), categories, standalone-image Figure conversion and inline images, nested/definition/enum lists, tables with captions/attributes/spans/template cells/continuations/nested tables with fail-closed unclosed errors, templates (preserved RawInline/RawBlock, nested brace matching, unclosed fallback), references (nested/named/cycles bounded), mid-line pre/syntaxhighlight/source/blockquotes/lists, 19 behavior-switch metadata booleans and smart quotes; five options with Pandoc defaults (`auto_identifiers` on; `ascii_identifiers`, `east_asian_line_breaks`, `gfm_auto_identifiers`, `smart` off), shared plus-wins parsing and accurate `--list-extensions=mediawiki`. Writer emits headings without implicit IDs, inline markup/links/images/figures, simple vs HTML list fallback with ordered styles/starts/empty items, definitions, occupancy-aware tables with rowspan/colspan clamping and padding, blocks/code/raw/notes/wrapping/escaping and `--wrap`; output modifiers are accepted/validated but ignored matching Pandoc. Bounds: depth 256, 4096 headings/notes, 65536 list items/table cells/ref work, template depth and bounded malformed-delimiter scans. Limits: extended non-Latin `ascii_identifiers` uses the existing limited transliteration table (e.g. Cyrillic), templates are preserved rather than expanded, and external resources are unsupported. |
| HTML | `html`, `.html`, `.htm`, `.xhtml` | `html`, `html4`, `html5` | Direct `html` input with the 17 Pandoc HTML reader modifiers (plus-wins; `raw_html`, `native_divs`, `native_spans`, `raw_tex`, `empty_paragraphs`, `line_blocks`, identifier, math, smart, east-asian and task checkbox behavior) uses the complete typed AST reader (`html/reader_ast.blood`) over the tolerant tokenizer: section/Div/heading/span attributes, auto/ascii/GFM heading IDs, Figures, DefinitionLists, footnote Notes (role doc-noteref/doc-endnotes and `epub_html_exts`, with empty notes for missing targets), full Tables (caption-first/cell-bearing validation, colgroup-order checks, colgroup `width` and CSS `style` widths, body-row column alignment, header rows/body head rows/padding/spans and consistent row-head columns), lists/line blocks/preformatted code and inline semantics, inline styles/marks/small/links/math/raw, head-only last-`<title>` metadata plus `<meta name=...>` MetaInlines/MetaList and `lang`/`xml:lang` precedence, body-title markup, template/noscript content, WHATWG legacy semicolonless named/numeric entity normalization, Pandoc URL percent-escaping, form-feed preservation, comments/self-closing raw tags, implied closing for anchors/table rows/cells/sections/definition terms, and `<br>` whitespace trimming; `<var>`/`<samp>` map to Code with `variable`/`sample` classes, `<tt>` to Code, `<kbd>`/`<small>` to semantic Spans, with preformatted inline semantics and no adjacent Code merging. Eligible HTML fragments (`-t html`, `html+raw_html`, standalone typed options; smart HTML input stays legacy) and JSON/native/Markdown/AsciiDoc/JATS/ICML/MS/Djot/Org/LaTeX outputs use the typed reader/writer path; ODT/DOCX/template/citeproc/Lua, HTML4 standalone, TOC/numbering and smart HTML output keep the legacy Document IR reader/bridge path, while eligible plain output uses the typed plain writer (the legacy reader honors `smart`, `raw_html`, `raw_tex`, `native_spans` and `empty_paragraphs`; remaining modifier effects apply on typed routes). Bounds: 65,536 table cells, recursion depth 128, note refs/work 1,024/65,536, raw-TeX/math scan work 8,000,000, the typed HTML reader's private heading-ID allocator charges generated bytes (64 MiB cap) through a per-base suffix cursor plus reserved set and propagates `Fault.Format` directly, and raw_html preprocessing is capped at 16x input + 64 KiB with a case-insensitive collision-free nonce marker. Writer: Pandoc 3.15-style fragment/standalone IR writer with heading IDs/attributes, partial HTML-only TOC (`--toc`/`--toc-depth`) and section numbering (`--number-sections`/`--number-offset`), wrapping, rich blocks, native syntax-highlighting module (`apps/bpandoc/highlight/`: 59 canonical languages with Pandoc-exact aliases, 8 built-in styles, default/idiomatic/none modes, 1 MiB bounded linear scanners), MathML math, footnotes and author/date metadata. Eligible JSON/native/ODT/Markdown/HTML typed-input HTML fragments (including HTML4 fragments) and standalone HTML5 use the direct typed-AST writer for all block/inline kinds, including full tables, shared `html_pd_standalone_document` chrome, rich title/author/date blocks, `--section-divs` and `--id-prefix`; standalone HTML4, smart input, TOC/numbering, template, citeproc and Lua paths stay legacy IR; highlight modes and deprecated highlight aliases work on both typed and legacy HTML routes; writer output specs accept `smart`/`raw_html` as inert Pandoc-compatible toggles and `empty_paragraphs` to emit `<p></p>` for empty paragraphs. Limits: no full HTML5/DOM/CSS/forms/media implementation; `epub_html_exts` converts `epub:type` footnote/noteref markup, while `literate_haskell` and `task_lists` are validated/inert matching Pandoc 3.15's observed HTML-reader behavior (checkboxes and literate class attributes are handled unconditionally); `small` and `bdo` attributes follow Pandoc (small keeps only its semantic class, bdo only dir), `epub:type` tokens are appended to Div/Span/Link/Image/Code/Figure/Table classes where Pandoc does so; remaining reader residuals are nonstandard p-wrapped main splitting, line-block with nested blocks, multi-cell colspan=0 handling, and legacy Document routes keeping title-only metadata plus template/noscript filtering; raw HTML script/input splitting, comments, marker-collision escaping and checkbox/br whitespace are covered for direct blocks/paragraphs, not arbitrary misnested legacy markup. |
| OPML | `opml`, `opml+EXT`/`opml-EXT`, `.opml` | `opml`, `opml+EXT`/`opml-EXT`, `.opml` | Native typed AST reader/writer (`opml/options.blood`, `opml/reader.blood`, `opml/writer.blood`, `opml/opml_tests.blood`, `opml/opml_cli_tests.blood`). Reader parses OPML through the canonical bounded `pkg/xml` scanner, walks `outline` elements at any depth (nested outlines become nested Header levels; outline `text` is parsed by the shared typed HTML reader and flattened with Pandoc's blocks-to-inlines rules; `_note` is parsed by the typed Markdown reader with the OPML extension state), validates XML attribute/text entity syntax with the canonical `pkg/xml` decoder (bare `&`, unknown/malformed entities and invalid numeric references reject `Invalid XML`; valid CDATA is preserved; no external entity loading), coalesces adjacent outline `Str` fragments once through a precharged run buffer, honors case-insensitive `type="link"` + `url` wrapping, and reads `title`/`dateModified`/`ownerName` elements in document order (last wins) into typed metadata (`title` MetaInlines, `author` singleton MetaList, `date` MetaInlines). The Markdown extension inventory (`--list-extensions=opml`, same truthful implemented set as Markdown) drives both `_note` and the derived HTML options for `text` (smart, raw_html, native_divs/native_spans, footnotes, definition_lists, math and other toggles). Writer derives nested outlines from top-level Header blocks, lifts top-level Divs whose leading block is a Header with no additional outline Header into standalone root outlines with the remaining blocks as `_note`, renders outline `text` through the typed HTML inline renderer at Pandoc's fixed 72-column layout, renders attached content to Markdown `_note` at CLI `--wrap`/`--columns`, emits `_note`/`text` XML-attribute escaping and Markdown metadata head values (title/author Markdown, formatted dateModified from Pandoc's accepted civil date forms), standalone XML head/body, empty fragment newline, and `--ascii` uppercase hex references; output extension specs validate the Markdown extension inventory as inert toggles. Bounds: 16 MiB input, 1 MiB token, 4,096 attrs/tag and 200,000 total attrs, 250,000 XML nodes, depth 256, 2,000,000 work ticks, 131,072 expansions / 16 MiB expanded bytes, 600,000 AST nodes, 65,536 aggregate rectangular table cells across parsed subdocs/notes and writer helper calls (nested tables included), 65,536 writer outlines and 64 MiB output, all checked before growth. Limits: top-level Divs with a leading single Header lift to outlines, while nested-header Div edge cases and Pandoc Markdown section-Div note wrappers stay subset; XML error wording is bpandoc-style after `Invalid XML:`; only the shared implemented Markdown extension subset is accepted (unadvertised Pandoc names reject exit 23); no custom OPML templates/data files; dateModified accepts common civil date forms only (not full ISO timestamps/RFC strings); multi-input OPML empty metadata keys can right-bias over earlier non-empty values via the shared AST merge; bare/invalid XML entities and numeric references reject `Invalid XML` while valid CDATA is preserved and external entities are never fetched; internal DTD general entity declarations remain unsupported. |
| XML | `xml`, `xml±east_asian_line_breaks`, `.xml` | `xml`, `xml±east_asian_line_breaks`, `.xml` | Original typed-AST Pandoc 3.15 XML AST writer (`articles/xml/writer.blood`) plus the existing generic XML reader (`articles/xml/reader.blood`): fragment/standalone `Pandoc api-version="1,24"` documents, every API [1,24] block/inline/metadata constructor, 2-space structural layout, inline whitespace/adjacent-`Str` elision, XML name/attribute/text escaping, column-width formatting, includes ignored while implying standalone, and truthful `--list-extensions=xml` (`-east_asian_line_breaks`, accepted no-op); bounds depth 256, 2,000,000 work, 64 MiB pre-growth output and document-wide 65,536 aggregate rectangular table cells. |
| JSON | `json`, `.json` | `json`, `.json` | Full Pandoc 3.15 API `[1,24]` typed AST schema (14 block / 20 inline kinds and metadata variants) on the direct path: Figures, Divs, Citations, nested formatted multi-block Notes, full Tables and arbitrary metadata survive JSON/native roundtrips. Canonical compact output normalizes `ColWidth` doubles with Haskell `Show` shortest round-trip formatting, including widths below `0.1` (`0.05` → `5.0e-2`, `5/72` → `6.944444444444445e-2`), signed zero and nonfinite values, escapes backspace/formfeed as `\u0008`/`\u000c`, accepts integral numeric spellings for integer fields, rejects lone surrogate escapes, and enforces 64 MiB input/output, 600,000 arena nodes, depth 256 and overflow-safe 65,536 table row/cell caps. Eligible JSON/native/ODT/Markdown→HTML fragments and typed JSON/native/Markdown/HTML/ODT→Markdown outputs also use the direct AST writers; direct HTML→JSON/native uses the typed HTML reader. Limits: schema validation is deliberately stricter than Pandoc/Aeson for unknown object keys, legacy API minors, list-form metadata, duplicate object/meta keys, raw control bytes (including unexpanded tabs) and non-UTF-8 input (Pandoc warns and falls back to latin1); legacy IR bridging is used only when a Document-backed stage or legacy format is involved and is lossy; not a full parity claim (see PARITY.md). |
| Native | `native`, `.native` | `native`, `.native` | Pandoc 3.15 native syntax reader/writer over the typed AST (`native/reader.blood`, `native/writer.blood`): fragment/standalone forms, metadata, top-level list/single-block/single-inline recovery, Tables, Notes, Citations, Figures, fixed-width ribbon layout, Haskell string escapes/string gaps/adjacent decimal escape protection, hex/octal/whitespace-after-minus integers, and `ColWidth` canonicalization including parenthesized negative, negative-zero and `Infinity`/`-Infinity`/`NaN` spellings match the 3.15 oracle in differential probes. Shared JSON/native bounds apply (64 MiB input/output, 600,000 nodes, depth 256, 65,536 table rows/cells). Limits: comments and non-UTF-8 latin1 fallback are rejected; legacy Document-backed routes are lossy; not a full parity claim (see PARITY.md). |
| BibTeX / BibLaTeX / CSL JSON / RIS | `bibtex`, `biblatex`, `csljson`, `ris`; `.bib` infers `biblatex`, `.ris` infers `ris` | `bibtex`, `biblatex`, `csljson`; `.bib` infers `biblatex` | Native typed bibliography readers/writers (`bibliography*.blood`) over metadata references: CSL JSON HTML-like inline tags (`i`/`b`/`sup`/`sub`/`sc`/`u`/`span`) and nested smart quotes, date-parts/raw/literal EDTF parsing (negative years/seasons/months/`circa`), `shortTitle`/`journalAbbreviation` priority, name/scalar/date validation with unknown-field handling, empty/string repeated-name entries, sorted name maps, nested quote glyphs and empty-value stringify; `pkg/bibtex` raw parsing plus app-side `@string`/`#` expansion, LaTeX inline/accent/symbol/quotes handling, sentence/title casing (apostrophe/digit/last-word behavior, component-wise titles, derived vs explicit shorttitle), BibTeX/BibLaTeX names (von/particle/brace/comma/extended/empty entries), `month`/`day`/EDTF date normalization (uncertainty/circa/ranges/`u`/BCE/`0000`/invalid rejection), type/field/location/language/genre/pubstate/options/eprint/PMID/PMCID mapping, page-dash normalization and type-aware `@xdata`/`crossref` inheritance (BibTeX generic vs BibLaTeX inbook/bookinbook/suppbook/collection/mv* title/bookauthor rules) with Pandoc 3.15 field output. Bounded resolution uses an indexed parent map and iterative depth traversal (max 1024 parent edges) with aggregate caps of 65,536 inherited fields and 16 MiB inherited name+value bytes; cycles/self-references, over-depth chains, and excess expansion fail `Fault.Format` instead of silently truncating. Typed metadata paths cover `biblatex`/`bibtex`/`csljson`/`ris`→Markdown/JSON/native and Markdown/JSON/native metadata references→bibliography outputs; all 125 upstream `biblatex→markdown` command cases match. RIS is an input-only Pandoc 3.15 reader (`bibliography/ris.blood`): multiple records, `TY` type table, `TI/T1/CT`, `T2/BT/JF/JO`, `AU/A1`, `ED/A2`, `PY/Y1` dates, `SP/EP` pages, `ID` or deterministic author/date fallback IDs (repeated raw base IDs get Pandoc's `a`/`b`/... suffix disambiguation encoded as UTF-8 up to U+10FFFF), `ET`, `VL`, `IS`, `PB`, `PP`, `SN`, `DO`, `UR/LK`, `AB`, `KW` (reverse-order comma join), `LA` and `NV`; indented continuation lines are rejected like Pandoc 3.15 with line/column unexpected-token diagnostics; UTF-8 BOM/CRLF and first-value alias/duplicate semantics match Pandoc. Multiple RIS inputs concatenate in file order with blank-line separation (typed and legacy routes; `--file-scope` keeps per-file merge), and `.ris` bibliography files load through the same canonical RIS reader in `--citeproc` CLI `--bibliography` and metadata `bibliography:` paths. Bounds: 16 MiB input, 65,536 records, 4,096 fields/record, 262,144 total fields, 4 MiB field value, 32 MiB expanded bytes, 64 MiB output, 500,000 inlines/metas and 2,000,000 work ticks charged before growth; invalid UTF-8 and parser budget failures fail `Fault.Format` (exit 64), malformed RIS lines fail exit 64 with line/column diagnostics rather than Pandoc's latin1 fallback. `ris` lists `-east_asian_line_breaks` as an accepted no-op extension; output `-t ris` is rejected (22). Exact format names only (no `csl_json`/`csl-json`/`bib` aliases; `.bibtex`/`.csljson` are not inferred). Conversion only, not a CSL style/citation renderer; `--citeproc` remains the separate subset below. |
| EndNote XML | `endnotexml`, `endnotexml+EXT`/`endnotexml-EXT` | — | Input-only bounded EndNote XML reader (`bibliography/endnotexml_reader.blood`) matching Pandoc 3.15's observable field/ref-type/name/date mappings: `record` discovery, first recursive `rec-number`/`ref-type name`, direct `contributors/authors/author` names, `titles/title`+`secondary-title`, direct `pages`/`volume`/`number`/`publisher`/`pub-location`/`isbn`/`abstract`, direct `dates/year` parsing/formatting, flattened `style` rich text with entity/CDATA/SoftBreak handling, ignored unsupported EndNote fields, bounded internal text entities (external entities rejected, never loaded) and `Invalid XML in 'EndNote references':` diagnostics. `endnotexml±east_asian_line_breaks` is accepted as a no-op; no output writer (`-t endnotexml` rejects 22) and no extension inference matching Pandoc (`.xml` stays `xml`). Bounds: 16 MiB input, depth 256, 250,000 XML nodes, 65,536 records, 262,144 fields, 64 MiB expanded/output, 500,000 inlines/metas, 32,000,000 work ticks and entity depth/expansion/byte caps. |
| ODT | `odt`, `.odt` | `odt`, `.odt` | Native app-local ODT ZIP reader/writer (`odt*.blood`, `odt_tests.blood`) over the typed AST, preserving JSON/native↔ODT structures without IR flattening on direct routes; ODT→Markdown is verified through the typed Markdown writer. Covers metadata, headings with collision-safe derived unique IDs (bounded 2.4M probe budget), styled spans with combined automatic text styles (no nested span wrappers), paragraph-style character formatting on export paragraphs/lists/quotes/definitions/captions, bookmark/reference-mark anchor Spans, links, notes, lists/quotes, code blocks, tables including mixed rowspan/colspan occupancy, external image references, and formula-annotation math (one-root MathML bodies plus bounded multiline TeX annotations scanned in linear passes). The reader expands repeated table rows/columns under the document-wide 65,536-cell aggregate budget, maps `text:s`/`text:tab`/`text:line-break` and ignores comments/tracked changes, resolves normalized `Object N/content.xml` formulas with StarMath fallback, and keeps parent-style inheritance cycle-safe at depth 64; the writer encodes ODF space runs/`text:tab` and emits Pandoc-style figure body/caption order plus external `xlink:href` images without reading local files. Empty attributed Spans bridge as anchor runs: native/JSON roundtrip preserves them; HTML/EPUB emit `<span id>`, Markdown emits `[]{#id}` or `<span id>`, LaTeX emits `\hypertarget{id}{}` and Org emits `<<id>>`; outputs without anchor support (DOCX, RTF, man, RST, PDF/plain) drop anchors without literal HTML/span text (DOCX verified). Limitations: images are external `xlink:href` references only (no embedded image parts), math is stored as ODF formula objects with a MathML wrapper and StarMath/TeX annotation (no formula evaluation or layout), and raw inline/block/citation metadata or layout outside the documented subset is dropped. Pandoc's ODT reader ignores `meta.xml`/title-page metadata, definition lists, table captions/alignment, start values and small-caps/underline mapping; bpandoc's reader intentionally retains the richer typed AST, while hard bounds fail closed (65,536 aggregate cells, depth-64 style cycles, 1,000,000 `text:s` spaces). `-t odt` is binary and refuses to write to a terminal (use `-o FILE`); `--toc`/`--number-sections` are rejected, and `--template` is unsupported. |
| OpenDocument | — | `opendocument` (flat XML fragment/standalone; explicit flags `+native_numbering`, `+xrefs_name`, `+xrefs_number`, `+empty_paragraphs`) | Native typed-AST flat OpenDocument XML writer (`odt/opendocument.blood`, `odt/opendocument_tests.blood`) matching Pandoc 3.15 `-t opendocument`: content fragment by default and standalone `office:document-content` with font declarations/automatic styles/body XML, ODF space-run/escaping rules, headings/bookmarks/xref targets, paragraphs/inline styles/spans/notes with combined nested inline style runs (no duplicate nested span wrappers), lists/quotes/code with native syntax-highlighting token spans for recognized languages, figures/images and links, tables with captions/spans/alignment/column styles, math fallback (including invalid-math fallback and `\text` spacing), RTL metadata/lang/Div direction paragraph styles, standalone metadata, wrapping/columns and `--ascii`/tab-stop behavior, plus Pandoc 3.15 edge parity for code-block trailing newlines/empty blocks, span class hints/empty bookmarks, definition-list tightness and boolean metadata; syntax highlighting and text output use a 64 MiB output cap, 1,000,000 tokens and per-line pre-tokenization work guards; custom `--template` files support writer-generated `$body$`/`$automatic-styles$`/`$abstract$` fragments and ordered `-V` variables (bounded linear grouping). Typed inputs route directly and Document inputs bridge once; `native_numbering`/`xrefs_name`/`xrefs_number`/`empty_paragraphs` have real effects, `east_asian_line_breaks` is accepted as a no-op like Pandoc, and unknown extensions reject exit 23. Bounds: 65,536 rectangular cells and 1,000,000 table work units. No OpenDocument input reader; complete flat documents use the separate `fodt` reader/writer. |
| FODT | `fodt`, `fodt+EXT`/`fodt-EXT`, `.fodt` | `fodt`, `fodt+EXT`/`fodt-EXT`, `.fodt` | Native typed-AST flat OpenDocument reader/writer (`fodt/reader.blood`, `fodt/writer.blood`, `fodt/options.blood`, `fodt/template.blood`, `fodt/fodt_tests.blood`, `fodt/fodt_cli_tests.blood`) matching Pandoc 3.15 `fodt` (and `-t fodt` complete `office:document` output). Reader: bounded namespace-aware flat XML parse reusing the ODT style book/block/inline/table parsers, ignores `office:meta` and keeps title-page-styled paragraphs in the body like Pandoc, accepts Pandoc's nine `fodt` extension switches, rejects malformed XML with exit 44 `Invalid XML:` diagnostics and missing styles/body with Pandoc's exit-64 messages, and enforces a document-wide 65,536 aggregate rectangular table-cell budget (shared body readers also expand repeated table rows/columns within that budget, map ODF whitespace tokens, ignore annotations/tracked changes and normalize object formula hrefs); no external entity/filesystem access. Writer: wraps the shared OpenDocument body/automatic-style renderer (no wrapping) in the flat frame with dynamic metadata, minimal original ODF 1.3 language-default styles, conditional highlight token styles, master styles, self-closed empty paragraphs, include-before/after placement (header-includes ignored like Pandoc), `-s` trailing-newline behavior, `native_numbering`/`xrefs_name`/`xrefs_number`/`empty_paragraphs` and `SOURCE_DATE_EPOCH`/wall-clock timestamps. The wrapper and default stylesheet are independently authored from ODF 1.3 (not Pandoc's GPL `reference.odt` / `data/odt/styles.xml`), so exact byte-level `<office:styles>` CSS/metrics differ from Pandoc while XML structure, body content, and round-trips match. Bounds: 64 MiB input/output, shared XML token/node/depth/text limits, 65,536 rectangular table cells and writer guards. Limits: `+styles` reader style wrappers are accepted but inert; FODT math uses the OpenDocument fallback rather than StarMath MathML, embedded image resources are emitted as external hrefs rather than base64, and custom `--template` is unsupported. |
| LaTeX | `latex`, `latex+EXT`/`latex-EXT`, `.tex`, `.latex`, `.ltx` | `latex`, `.tex`, `.latex`, `.ltx` | Direct typed AST reader (`latex/ast.blood`, `parse_latex_ast*`) for eligible no-stage `latex`/`latex+EXT` inputs to JSON/native, eligible HTML fragments, Markdown and markdown_strict: metadata, headings/IDs/starred classes, sections, quotes, lists/definitions, figures/captions, tables with alignments/spans/cell bounds, footnotes/notes, citations/refs/labels, theorems/counters, math environments/subequations/grouped paragraphs/trailing labels/comments, links/code/accents/siunitx/spans, and `raw_tex` custom commands/environments as RawInline/RawBlock; `auto_identifiers` (default on) controls automatic heading IDs, `raw_tex` defaults off, `latex_macros` (default on) toggles TeX macro expansion and preserves definitions as RawBlocks when disabled with plus-wins repeated modifiers, localized labels honor CLI metadata `-M lang=...` (de-DE, sr-Latn, german, en) plus style-localized figure names, and bounded virtual `filecontents`/`lstinputlisting` stay in memory only with no external file IO. Code blocks support `--syntax-highlighting=default|idiomatic|none` plus all eight built-in style names (`pygments`, `tango`, `espresso`, `zenburn`, `kate`, `monochrome`, `breezedark`, `haddock`) and deprecated `--no-highlight`/`--highlight-style` aliases (deprecation warnings preserve argv order and remain visible under `--quiet`; unknown styles reject exit 6; custom `.theme` JSON files are bounded as in CLI support): `default` emits `Shaded`/`Highlighting` token macros with the selected style's standalone preamble (neutral for direct `AstLatexOptions` defaults when no style is set), `idiomatic` emits `lstlisting` with language/options mapping and standalone listings preamble, `none` emits verbatim. The bounded preprocessor covers macro families/active characters/delimited arguments/makeatletter, newif/ifmmode/toggles, csname/expandafter, boxes/rules/wrappers, siunitx and translations with aggregate work_bytes pre-charged before allocations (adversarial budgets fail `Fault.Format`); depth 64, work 2,000,000 and 65,536 table cells. Direct typed AST LaTeX writer (`ast/latex.blood`, `ast/ast_latex_tests.blood`) renders typed and Document-bridged inputs for eligible no-stage conversions (including typed HTML and RST inputs): metadata/standalone chrome, headings/attrs/IDs, rich inlines/links/notes/cites/raw/math, lists/definitions, figures/images, code blocks, thematic breaks, verbatim/layout wrappers, tables with merged `\\multicolumn`/`\\multirow` cells (occupancy grid, explicit/default width spans, captions/foot rows, 65,536-cell rectangular cap), `--ascii`, tab-stop, wrapping/columns, depth/note/node/output bounds, and `--natbib`/`--biblatex` citation commands with standalone package/bibliography metadata and `\nocite`; smart-quote parsing fixes preserve unpaired quote glyphs and nested marks. Writer fidelity adds idiomatic/highlighted inline code with collision-free `\lstinline` delimiters and safe escaped fallback, `\VerbBar{}` pipe escaping and CR/LF preservation, safe closing-environment fallback for dangerous idiomatic blocks and `Verbatim` code blocks, nested table-note parent-first ordering with bounded deferred-note accumulation, math comment/display-environment handling, line-block blank-line struts and NBSP indentation output, canonical first-block/nested list tightness, structurally tracked flush-left code spans in list items and description-list code separators, percent-decoded URL and link-id anchor links with soul `\mbox` wrappers, caption-aware longtable layout (repeat-caption, id-only captions, zero-column defaulting, linebreak-cell minipages), raw caption wrapping, and standalone preamble detection for inline `\VERB`, `\Verbatim` (including `\VerbatimFootnotes`), and `Shaded` fallback when highlighting is disabled (61 synthetic tests). `latex+raw_tex` also bridges through the typed reader to Document IR for filters/citeproc/template/other writers so raw TeX is never silently dropped before stages (Lua filters, templates, legacy Markdown/RST/LaTeX preserve raw; HTML/plain drop non-HTML raw like Pandoc); other LaTeX routes keep the structural `latex.blood` reader/writer. Not a full TeX engine/package/layout system; virtual files exist only in memory, no external IO/network/package installation is performed, writer `latex±smart` toggles literal smart-punctuation/quote protection (Unicode output when off) while default smart output stays unchanged; unsupported extension names reject exit 23 and format name `tex` rejects. |
| Beamer | — | `beamer` | Typed AST Beamer writer (`ast/beamer.blood`, `ast_beamer_tests.blood`; BSD `default.beamer` notice in `THIRD-PARTY-NOTICES.md`): slide-level selection (default inference, explicit 0-6), sections/subsection frames, blocks/columns, speaker notes, incremental list/footnote overlays, fragile detection, longtable layout and standalone Beamer template chrome with metadata/variables. Code blocks share the LaTeX `default`/`idiomatic`/`none` modes and deprecated highlight aliases. Supports `--incremental`/`-i` and `--slide-level`; input `beamer`, custom templates, standalone Beamer TOC frames and extension specs remain unsupported; bounds reuse LaTeX writer caps. |
| Reveal.js | — | `revealjs` | Typed AST Reveal.js writer (`ast/revealjs.blood`, `ast_revealjs_tests.blood`; BSD `default.revealjs`/styles/highlight attribution in `THIRD-PARTY-NOTICES.md`): slide-level inference or explicit 0-6, title/normal/implicit slides, vertical stacks/separators, horizontal-rule breaks, pause fragments, slide/heading attributes, speaker notes (aside/suppression), incremental lists/definitions, columns, inline note anchors and code highlight modes default/idiomatic/none; default standalone rendering uses the bounded native template engine with Reveal variables/metadata/styles. Supports `--slide-level`, `--incremental`/`-i`, `--syntax-highlighting=none|default|idiomatic` plus all eight built-in style names, deprecated `--no-highlight`/`--highlight-style`, `--template` and `-V`; standalone `--toc`/`--toc-title`/`--number-sections`, input `revealjs` and output extension specs are unsupported. |
| Slidy | — | `slidy`, `slidy+EXT`/`slidy-EXT` | Typed AST Slidy HTML4 slide writer (`ast/slidy.blood`, `ast/slidy_template.blood`, `ast/ast_slidy_tests.blood`; BSD `default.slidy`/styles notice in `THIRD-PARTY-NOTICES.md`): slide-level inference or explicit 0-6, title/normal/implicit slides, flat `div.slide.section.levelN` wrappers and grouping blank lines, horizontal-rule breaks, pause `div.incremental` groups, slide/heading HTML4 attributes, notes-div suppression, incremental/nonincremental Div state, nested list/definition classes and ordered `list-style-type`, columns width styles, HTML4 table/figure/block output, code highlight default/idiomatic/none (HTML4 anchors), footnotes as final `div.footnotes.slide` or block/section locations, slide/section numbering (`number` attrs and `header-section-number` spans, offsets, unnumbered), standalone XHTML 1.0 Strict head/titlepage/metadata/TOC/MathJax/KaTeX scripts and custom templates (`slidy-url`, `idprefix`, `author-meta`, `date-meta`, `math`). Supports `-t slidy`, inert `±east_asian_line_breaks` format specs (`--list-extensions=slidy`), `--slide-level`, `-i`/`--incremental`, `--syntax-highlighting=none|default|idiomatic` plus all eight built-in style names, `--template`, `-V`, `--toc`/`--toc-depth`, `-N`/`--number-offset`, `--section-divs`, `--reference-location`, `--id-prefix`, `--math-method` and `--ascii`; `slidy` input is unsupported (exit 21) and the double-style duplicate attribute warning is not emitted. |
| Chunked HTML | — | `chunkedhtml`, `chunkedhtml+EXT`/`chunkedhtml-EXT` | Direct typed-AST chunked HTML writer (`ast/chunkedhtml.blood`, `ast/chunkedhtml_template.blood`, `ast/ast_chunkedhtml_tests.blood`, `ast/chunkedhtml_cli_tests.blood`; BSD `default.chunkedhtml`/styles notice in `THIRD-PARTY-NOTICES.md`): `--split-level=1..6` (default 1) controls chunk splitting with nested `sitemap.json`/index/prev/next/up navigation and cross-chunk links, and bounded `--chunk-template` (default `%s-%i.html`; `%i`/`%h`/`%s`/`%n` ordered expansion, 1,024-byte template/filename limits, validated non-traversal names), deterministic ZIP output to stdout or `.zip`/any-dot names and directory extraction otherwise (existing/trailing-slash directory exit 4, path-traversal/naming guards), `sitemap.json`/index/navigation/TOC, local footnotes, metadata/abstract/date/description/author/title-prefix/includes, id-prefix/ascii/wrap/columns, code highlighting, MathJax/KaTeX/WebTeX, section-divs and section-like Divs, inert `±east_asian_line_breaks` format specs (`--list-extensions=chunkedhtml`); bounds 4,096 chunks, 131,072 IDs, 4,096-byte IDs, 1,024-byte filenames, 64 MiB output, 65,536 table cells, depth/work guards. Custom templates and EPUB split remain unsupported; input `chunkedhtml` rejected (exit 21). |
| DZSlides | — | `dzslides`, `dzslides+EXT`/`dzslides-EXT` | Typed AST HTML5 slide writer (`ast/html_slides.blood`, `ast/dzslides_template.blood`, `ast/ast_html_slides_tests.blood`; BSD `default.dzslides`/styles notice in `THIRD-PARTY-NOTICES.md`): shared Slidy slide splitter with `section.slide.levelN` wrappers, HTML5 data-* attributes/tables/figures/code/footnotes, visible `div.notes[role=note]`, heading-level preservation, `data-number` numbering, incremental lists/definitions/fragments, section-divs, columns, reference locations, standalone metadata/TOC/MathJax/KaTeX/styles and custom templates (`s5-url`, `slidy-url`, `slideous-url`, `idprefix`, `author-meta`, `date-meta`, `math`); supports `--slide-level`, `-i`/`--incremental`, `--syntax-highlighting`, `--template`, `-V`, `--toc`, `-N`/`--number-offset`, `--section-divs`, `--reference-location`, `--id-prefix`, `--math-method`, `--ascii`; input `dzslides` rejected (exit 21); `$dzslides-core$` omitted (unclear upstream license) unless supplied via `-V`/metadata; double-style duplicate attribute warning not emitted. |
| S5 | — | `s5`, `s5+EXT`/`s5-EXT` | Typed AST HTML4 slide writer (`ast/html_slides.blood`, `ast/s5_template.blood`, `ast/ast_html_slides_tests.blood`; BSD `default.s5`/styles notice): shared Slidy splitter with heading-level preservation, HTML4 wrappers/attributes, notes suppression, incremental lists/definitions/fragments, section-divs, columns, tables/figures/code/footnotes, numbering, standalone XHTML 1.0 Transitional template/titlepage/metadata/TOC/MathJax/KaTeX and custom templates; `--toc` ignored matching Pandoc; inert `±east_asian_line_breaks` specs; `.s5` output extension inference; input `s5` rejected (exit 21). |
| Slideous | — | `slideous`, `slideous+EXT`/`slideous-EXT` | Typed AST HTML4 slide writer (`ast/html_slides.blood`, `ast/slideous_template.blood`, `ast/ast_html_slides_tests.blood`; BSD `default.slideous`/styles notice): as S5 plus XHTML 1.0 Strict standalone statusbar/titlepage/TOC and Pandoc's `MathJax.Hub.Queue` MathJax template variable; inert `±east_asian_line_breaks` specs; input `slideous` rejected (exit 21). |
| reStructuredText | `rst`, `.rst` | `rst`, `.rst` | Direct typed AST reader (`rst/ast.blood`, `rst/ast_inline.blood`, `rst/tables.blood`) for eligible no-stage `rst` inputs to JSON/native, Markdown/markdown_strict and eligible HTML fragments: headings (under/overline, targets, duplicate IDs), links/references (named/anonymous/embedded/indirect/heading targets, multiline target continuations), lists/definitions/field/option lists, quotes/code/line blocks, grid/simple/list/csv tables (spans, header separators, options/widths/captions, span-rule validation), figures/images (scaled dimensions, classes, captions/legends), substitutions, footnotes/citations (auto/symbol/labeled), inline markup/roles/custom roles/escaped joins/math/raw, directives (code/parsed-literal/math/raw/container/topic/sidebar/line-block/epigraph/highlights/pull-quote/compound/rubric/class/role/default-role/meta/contents/admonitions) and standalone title/subtitle/docinfo with bounded document-wide 65,536-cell tables/recursion/work. External file/URL resources are never loaded in the typed path: `csv-table` `:file:`/`:url:` and `.. include::` fail closed with `Fault.ResourceMissing`/exit 99 (`File 'PATH' not found in resource path`), the same resource error used for missing bibliographies; `list-table` file/url options are never read. Direct typed AST writer (`rst/writer.blood`, `rst/rst_writer_tests.blood`) renders typed/Document inputs for `rst` output: inline formatting/escaping/scripts/links/images/notes/citations, `--reference-links` definitions and anonymous embedded fallback, headings/section targets, lists/definitions, quotes/code blocks (`:number-lines:`)/line/raw blocks (raw `rst` passthrough), divs/admonitions/containers, figures (attributes, legend `float` containers/substitutions), math, simple/grid tables (multiline/block/linebreak/list/empty cells, Unicode widths, colspans/dash rules, spans, `.. table::` captions and `--list-tables` list-table directives), wrapping/columns, standalone title/subtitle/author/date/address/contact/copyright/organization/revision/status/version/abstract/includes and bounds depth 256, 2,000,000 work, 4,096 notes, 64 MiB output and overflow-safe document-wide 65,536 table cells. Writer `rst±smart` toggles smart punctuation/quote escaping (default off). Template/citeproc/filter routes keep the documented gates; RST remains a bounded subset, not full reST. |

| Org | `org`, `.org`, `org+EXT`/`org-EXT` | `org`, `.org`, `org+EXT`/`org-EXT` | Typed Org reader (`org/ast.blood`) serves JSON/native/Markdown/LaTeX/eligible HTML/typed Org/AsciiDoc/JATS/ICML outputs: headings/TODO/tags/properties (additive `#+TODO:`/`#+SEQ_TODO:`, `COMMENT`, `:CUSTOM_ID:`/`:ID:` precedence, `:CLASS:`/`:UNNUMBERED:`, planning lines and `p:t`, logbook/custom drawers, ARCHIVE modes, exclude/select tag subtrees), metadata directives (`email`/`creator`/`institute`/`bibliography`)/top property drawers/abstract blocks, `#+OPTIONS:` toggles, `#+LINK:` abbreviations, fail-closed `#+INCLUDE:` placeholders (no file reads), nested/loose lists, `[@N]` counters, checkboxes, definition-list runs, pipe/grid tables with header/separator and alignment/width cookies, captions/labels/attrs/cell blocks, source/example/export/quote/center/verse/admonition/custom/dynamic blocks and switches, results/exports, fixed-width lines, links/images/spurious links with absolute `file:` URI normalization and `<<target>>` anchors (captioned/labeled images as canonical typed `Figure` with combined caption/label/`attr_html` attributes, empty-caption and nested-container figures, uncaptioned label/attr image metadata, and raw fallback for unattached directives), footnotes (labeled/inline), macros, `$...$`/`$$...$$`/`\(...\)`/`\[...\]` math, LaTeX math environments, inline `src_lang[...]{...}` code/export omission, `@@fmt:...@@` raw inlines, `#+HTML:`/`#+LATEX:`/`#+BEAMER:` raw blocks, citations, emphasis/scripts/entities, hard-break Plain paragraphs, whitespace normalization and smart punctuation, with bounded depth/work/expansion and overflow-safe 65,536-cell table guards. Org input routes Markdown and eligible HTML through the typed reader/writer, avoiding a duplicated legacy parser; other Org outputs, filters/citeproc/templates and legacy routes keep the structural IR reader/writer (`org.blood`: headings/properties/todo, links, comments/directives/source-block subset, standalone title) as a documented subset rather than mirroring typed-only features. Direct typed Org writer (`org/writer.blood`, `org/org_writer_tests.blood`; BSD `default.org` standalone chrome notice in `THIRD-PARTY-NOTICES.md`) renders typed and eligible Document-bridged `org→org`, `native→org`, `Markdown/HTML/RST→org` and other typed routes: headings/IDs/classes/tags/properties, inline formatting/escaping/links/images/math/notes/citations (comma/NBSP suffix handling), lists/definitions (contiguous items)/quotes/line blocks/code/raw/admonitions/divs (including `center` with `#+name:` + `#+begin_center`), figures/tables with spans/captions, wrapping with Org line-start safety, standalone metadata/abstract/options and real `smart`/`smart_quotes`/`special_strings`/`citations`/`task_lists` writer modifiers; input and output specs parse independently into `OrgOptions`, `--list-extensions=org` is truthful and unknown extensions exit 23. Writer bounds: depth 256/work 2,000,000/notes 4,096/output 64 MiB/65,536 rectangular table cells; `--ascii` is a no-op for Org like Pandoc; templates remain unsupported; not full Org/export. Limits: nested grid `ColWidth` JSON numbers below 0.1 inherit the shared JSON writer's decimal formatting; rare stacked same-marker emphasis runs and entity-digit relations remain subset gaps. |
| mdoc | `mdoc`, `.mdoc` | — | Native typed byte-only mdoc (roff) reader (`roff/mdoc_reader.blood`, `mdoc_tests.blood`, `plain_lineblock_tests.blood`) routed through the standard `TypedReader.Mdoc`/`ConversionPlan` path: headings/metadata `Dt` title/section/architecture and `Dd` date, `Sh` sections, `Sx`/`Xr`/`Nm` cross-references, `Bl`/`El` bullet/dash/enum/item/tag/hang/ohang/inset/diag/column lists, `Bd`/`Ed` displays, `Bf`/`Ef` fonts, `An` authors, `Xo`/`Xc`/`Oo`/`Oc` enclosures, `.Rs`/`.Re` bibliographic blocks, `.Ex`/`.Rv`/`.St` standard expansions, `.Sm`/`.Ns` spacing, `br`/`sp`, quoted macro arguments, punctuation and line continuation; bounded 1 MB text, depth 64, work 400,000, 256×10,000/65,536 table limits; byte-only with no file/network IO. Shared LineBlock plain bridge preserves leading/trailing spaces/tabs and blank rows across mdoc/native/JSON inputs without input-specific routes. No mdoc writer, no `-f djot`/`-t djot` shortcut; `.mdoc` input inference only; unfilled display tabs use fixed 4-column stops rather than CLI `--tab-stop`; macro definitions/conditionals, `tbl`/`eqn` and `.so`/`.mso` includes are not processed; invalid UTF-8 is rejected and malformed syntax is handled leniently. |
| RTF / man / ms | `rtf`, `.rtf`, `man`, `man+EXT`/`man-EXT`, `.1`..`.9` | `rtf`, `man`, `ms`; `.rtf` and `.ms` output extensions map to RTF/MS | Native typed AST readers and writers (`rtf/reader.blood`, `roff/man_reader.blood`, `rtf/writer.blood`, `man.blood`, `roff/ms.blood`). The man reader handles roff/man/tbl structure (pre-expansion, strings/macros/conditionals, fonts/layout, lists/tables/links, `.SY`/`.OP`/`.YS`, identifiers via the four shared toggles, and `.TH` title/section/date/footer/header metadata as rich inlines with ordered updates) with bounded work and no file reads (`.so`/`.mso` ignored). Multiple man inputs follow Pandoc 3.15 multi-file semantics: without `--file-scope`, sources are line-preprocessed separately while sharing roff definitions, metadata, heading-ID state and open block containers in input order; newline-terminated paragraph boundaries and non-terminated continuations follow the source bytes, stdin participates in the same order, and `--file-scope` resets state per source and prefixes duplicate heading IDs. `.TH` metadata flows through `-M`/`--metadata-file` precedence and JSON/direct/standalone outputs; the RTF reader handles RTF 1.x stylesheets, codepages/Unicode, fields/images (suppressed shape text), lists/tables, breaks and binary payload bounds; raw RTF writer outputs remain preserved. The native typed man writer renders sections/paragraphs, formatting/escaping, nested/ordered/definition lists with continuation blocks, `.TS` tables with header bolding, widths, row/column spans, cell paragraphs `.sp` and lists `.PD 0`, line-start `T}`/dot escaping, math/links/notes and standalone metadata/`-V` variables (`pandoc-version`, title/section/date/footer/header), with depth 256/work 2,000,000 (blocks, inline/metadata nodes and byte work)/4,096 notes/output 64 MiB with pre-growth output, escape, cell and note checks and overflow-safe 65,536 rectangular table-cell bounds; JSON-fed and typed Markdown grid-table block-cell man output matches Pandoc 3.15. `.rtf` is inferred for input/output, `.1`..`.9` input infer man; `.man` is not inferred from an output extension, matching Pandoc (use `-t man`). `ms` emits groff ms fragment/standalone output (headings, paragraphs, lists/definitions, quotes/code, tables, notes, links, TOC entries, groff `-ms` macros and `--ascii` groff escapes with 4-digit hex fallback); MS input is unsupported. |
| AsciiDoc | `asciidoc`, `.adoc`, `.asciidoc` input inference | `asciidoc`, `asciidoc_legacy`, `asciidoctor`; `.asciidoc`, `.adoc` output inference | Native typed-AST AsciiDoc reader (`outputs/asciidoc_reader.blood`) and writer (`outputs/asciidoc.blood`) for modern/legacy flavors. Reader covers document metadata/title/author/revision/attributes (bounded one-pass `{attr}` expansion and builtins), sections/anchors/roles/discrete headings, paragraphs/soft and hard breaks, inline styles/spans/escapes/links/xrefs (resolved against headings)/images/footnotes/footnoterefs/kbd/btn/menu/math/passthrough, typography and Latin-1/numeric entities, nested lists/checklists/continuations/ordered styles/definition lists, delimited listing/source/literal/example/admonition/quote/verse/sidebar/open/passthrough/comment blocks with titles/attrs, and tables (`cols`, header/footer options, alignment/styles, colspan/rowspan, block cells, CSV, captions). Writer covers headings/guarded paragraphs, inline escaping/styles/links/images/math, notes, lists/definitions/quotes/admonitions/sidebar, figures/rules, code blocks, full tables widths/alignment/captions/spans/cell escaping, wrapping/columns, standalone metadata/stem/lang header, legacy math/quote/code delimiters, raw `asciidoc` content and `-H/-B/-A` includes. Deprecated `asciidoctor` alias warns unless `--quiet`. Bounds: existing reader depth/work/output caps plus document-wide 65,536 table-cell aggregate, bounded attribute expansion and linear malformed-delimiter scanning; `include::` remains inert/fail-closed and never reads local files. Limits: documented semantic subset (no full AsciiDoc engine; a few exotic table/delimiter quirks and pathological nested delimiter runs remain approximate). |
| ICML | — | `icml`; `.icml` output extension maps to ICML | Writer-only native typed AST module (`outputs/icml.blood`, `outputs/icml_tests.blood`). Fragment and standalone InCopy interchange XML from any supported reader (direct typed AST or one Document bridge), with deterministic sorted character/paragraph/object styles, XML-safe escaping and sanitized heading/span destinations, links with footer destinations, bullet/ordered/definition lists, line blocks, code blocks, blockquotes, multi-block footnotes, full tables (widths/alignment/captions/cells), figures/fallback, images with width/height/object-style scaling, raw `icml` content, inline formatting, math formatting and bounded depth/style/link/table cells. Images use the 300x200 fallback dimensions when resource dimensions are unavailable; TeX math is a common-operator subset, templates are unsupported, and input ICML remains unsupported. |
| JATS | `jats` (exact input name only) | `jats`, `jats_archiving`, `jats_publishing`, `jats_articleauthoring` | Shared bounded XML tree and typed AST reader (`articles/xml/codec.blood`, `articles/jats.blood`) for `jats` input: metadata ordering/authors/abstracts/dates/rights/license/references (sub-article `front/article-meta` overrides, `string-date`, publisher/place/ISSN/ISBN, multi-rid citations), sections/xrefs/footnotes/index/toc groups (table-fn notes), inline formatting/citations/code/figures/math (MathML spacing/symbols, munder/mover, and mfenced delimiters, math-priority and multi-graphic/media alternatives, raw-direct-text URI/email and ext-link fallbacks), lists/quotes/tables with spans/alignment, nested table flattening and aggregate 65,536-cell cap, standard HTML4 named entities and Pandoc-style stream tab expansion, no external entities; plus writer-only `jats_writer*.blood` with Pandoc 3.15 templates in `THIRD-PARTY-NOTICES.md`, wrapping/columns and `--ascii` hex escaping, container/header/Div wrapper quirks, canonical code-language class scanning and self-closing empty xrefs. Input aliases `jats_archiving`/`jats_publishing`/`jats_articleauthoring`, citeproc for JATS and JATS writer extensions are unsupported/rejected explicitly. Limits: HTML5-only entity names and DTD-declared/unknown entities remain literal; bare MathML delimiter operators remain approximated. |
| BITS | `bits`, `bits±east_asian_line_breaks` (exact input name; no `.bits` or `.xml` inference change) | — | Input-only native BITS reader (`articles/bits_reader.blood`) sharing the bounded XML tree and JATS/BITS AST builders (`articles/xml/codec.blood`, `articles/jats.blood`): `<book>`/`<book-meta>` metadata (book title/subtitle, authors, institutes, abstract, pub-date/string-date, merged copyright, first license), `<front-matter>`, `<book-body>`, nested `<book-part>`, `<book-back>`, sections/lists/definitions/quotes/code/figures/tables (thead/tbody/tfoot, spans, alignment, captions), footnotes/xrefs/citations/references, inline styles/links/math/boxed-text/break/hr, multiple roots/top-level text, and Pandoc 3.15 XML error diagnostics (malformed XML exit 44; internal DTD entities via `std.Map` with bounds and external/undeclared entity rejection; invalid UTF-8/budget exit 64). `--list-extensions=bits` truthfully reports `-east_asian_line_breaks`; `-t bits` rejects exit 22. Bounds: 32 MiB input, depth 200, 250,000 elements, 4,096 attrs/tag and 2,000,000 total attrs, 2,000,000 tokens / 32,000,000 work, 64 MiB expanded bytes, 4,096 entity declarations / depth 16 / 262,144 expansions / 16 MiB entity bytes, shared AST and 65,536 aggregate rectangular table cell caps. |
| DocBook | `docbook` (exact input name only) | `docbook`, `docbook4`, `docbook5` (DocBook 5 default; `docbook4` flavor) | Shared bounded XML tree and typed AST reader (`articles/xml/codec.blood`, `articles/docbook.blood`) plus native typed AST writer (`docbook/writer.blood`, `docbook/docbook_tests.blood`; BSD template notices in `THIRD-PARTY-NOTICES.md`). Reader covers info/article metadata, sections/xrefs/footnotes/admonitions/quotes, inline formatting (phrase role/id spans, indexterm attrs, classname/citerefentry code, ignored sbr), glossary/glossdiv headers and definition lists, refentry/reference transparent containers, mediaobject figures, code/literallayout, titled/variable/procedure/callout lists, HTML tables (first thead/tbody or direct tr, captions, align) and CALS/Pandoc column-count rules with dbfo/colspec widths/alignment/spans and aggregate 65,536-cell cap, HTML4 named entities and Pandoc-style stream tab expansion without external loads; only exact `docbook` input name works (`docbook4`/`docbook5` rejected as readers). Writer covers sections/headers/IDs/roles (nested and sibling Div header sections, effective-level DocBook 5 namespace placement), paragraphs, inline formatting/escaping/links/code/math/MathML, lists/definitions/quotes/line blocks, code/raw blocks, admonitions/divs, figures/images/mediaobjects, tables with captions/column widths/alignment/spans/padding in 65,536 total rectangular cells, footnotes, standalone article info (title/subtitle/authors/date/typing language, comma/whitespace author name splitting), wrapping/columns and `--ascii` hex escaping; `--wrap=preserve` behaves like none like Pandoc. Bounds: depth 256, work 2,000,000 nodes, 4,096 notes, 64 MiB output, 65,536 table cells; the shared `jw_flow` layout carries the `JW_RESTORE` continuation fix keeping JATS output intact. Deliberate Pandoc 3.15 quirks: DocBook 5 multi-block figures repeat block rendering, DocBook 4 figures emit mediaobjects only for top-level `Plain [Image]` blocks and drop other content, table row placement preserves the `rowHeadColumns` colSpan quirk and emits empty occupancy entries for rowspan/colspan. Limits: HTML5-only entity names and DTD-declared/unknown entities remain literal; no DocBook extension specs or custom templates. |
| Texinfo | — | `texinfo`; `.texi`/`.texinfo` output inference | Writer-only native typed AST module (`outputs/texinfo.blood`, `outputs/texinfo_tests.blood`; BSD template attribution in `THIRD-PARTY-NOTICES.md`): @node/@menu labels/refs, chapters/sections, inline formatting/escaping, lists/definitions, quotes/examples/code/rules/divs, tables/captions/spans/column fractions/padding within a document-wide 65,536 aggregate rectangular-cell budget across sibling, nested and caption tables over sparse rows, Pandoc 3.15 Figure float semantics (SimpleFigure `@float Figure` with alt-preferred caption, single-table wrappers with table/fallback `@float Table`, untyped other/empty `@float`, ignored attrs/labels, flattened caption blocks) and images, math/notes/citations, wrapping/columns, standalone metadata/titlepage/authors/date and `--ascii` behavior; ready from typed and Document routes. Input Texinfo, extension specs and custom templates remain unsupported. |
| DokuWiki | `dokuwiki`, `dokuwiki+EXT`/`dokuwiki-EXT`, `.dokuwiki` | `dokuwiki`, `dokuwiki+EXT`/`dokuwiki-EXT`, `.dokuwiki` | Native typed AST reader/writer (`wiki/dokuwiki_reader.blood`, `wiki/dokuwiki_writer.blood`, `wiki/dokuwiki_tests.blood`). Reader covers headings/IDs, paragraphs, inline formatting (bold/italic/underline/monospace/tags), links with built-in `wp`/`wpde`/`wpes`/`wpfr`/`wpjp`/`wppl`/`doku`/`tel` interwiki targets and unknown-prefix labels, images with namespace/query/width/height/alignment attributes, footnotes, nested lists, blockquotes with code blocks/tags, tables (header/alignment/ragged cells, 65,536-cell cap), pre/code/file/nowiki/html/latex plus case-sensitive `<HTML>`/`<PHP>` raw blocks and lowercase `<html>`/`<php>` inline raw spans, `~~NOTOC~~`/`~~NOCACHE~~` macro stripping, entities, nowiki spans, smart punctuation and seven extensions with Pandoc defaults (`smart` on; others off), shared plus-wins parsing and truthful `--list-extensions=dokuwiki`. Writer renders headings, inline markup/escaping, links/media/notes, nested lists with WRAP blocks, blockquotes, definition lists, tables with captions/alignment/spans, Figure caption layout, code/raw blocks, wrapping and `raw_html` output wrapping. Bounds: depth 256, work 2,000,000, 4,096 notes/headings, 65,536 list items/table cells, 64 MiB output. Limits: malformed-input diagnostics use bpandoc's generic exit-64 message instead of Pandoc's detailed line/column diagnostics, and support remains a bounded pure-wikitext subset rather than a full plugin/macro engine. |
| TikiWiki | `tikiwiki`, `tikiwiki+EXT`/`tikiwiki-EXT` (no `.tikiwiki`/`.tiki` inference) | — | Native typed AST reader-only module (`wiki/tikiwiki_reader.blood`, `wiki/tikiwiki_tests.blood`, `wiki/tikiwiki_cli_tests.blood`): headings with auto/ascii/GFM identifiers, emoji-aware curated Unicode/shortcode identifiers and multi-line headings, paragraphs, bold/italic/underline/strikeout (nested and run boundaries), wiki/external links, TikiWiki images with attributes, nested bullet/ordered lists, definition lists, tables with synthetic header rows and aggregate 65,536-cell cap, `{CODE(...)}` blocks with class/keyval attributes, horizontal rules, entities, `~np~` raw spans, `~hs~` and unsupported boxed/colored/centered markers, plus global tab expansion honoring `--tab-stop`/`--preserve-tabs`. Heading IDs use the shared `MdHeadingIdState` checked allocator (per-base suffix cursors, precharged 8 MiB generated-byte cap) and bounded `cm_gfm_heading_id_bounded`/streaming ASCII/default builders; line metadata is indexed once and an incremental open-inline scanner plus indexed CODE/definition close lookups avoid quadratic rescans, with precharged block/heading/definition/code/ID buffers. Four reader extensions (`ascii_identifiers`, `auto_identifiers`, `east_asian_line_breaks` accepted no-op, `gfm_auto_identifiers`) with Pandoc defaults, shared plus-wins parsing and truthful `--list-extensions=tikiwiki`; reader-only (unknown output format exit 22). Bounds: input 16 MiB, 65,536 lines, depth 256, work 2,000,000, 131,072 expansions/4,000,000 expanded bytes, 4,096 headings, 65,536 list items, document-wide 65,536 rectangular table cells including synthetic header rows, 8 MiB generated heading-ID bytes and 16 MiB output. Limits: generic exit-64 malformed diagnostics, bounded pure-wikitext subset without plugin/macro rendering, exotic long delimiter runs follow Pandoc 3.15's observed recursive bracketing, and emoji identifiers use the curated 208-entry/215-shortcode table rather than an external dataset. |
| TWiki | `twiki`, `twiki+EXT`/`twiki-EXT` (no `.twiki` inference) | — | Native typed AST reader-only module (`wiki/twiki_options.blood`, `wiki/twiki_reader.blood`, `wiki/twiki_tests.blood`, `wiki/twiki_cli_tests.blood`): `---+` headings levels 1-6 with `!!` unnumbered markers and multiline continuation, auto/ascii/GFM heading identifiers and duplicate suffixes, paragraphs, bold/italic/bold-italic/fixed-width markup with Pandoc closing-follower and stray-delimiter rules, escapes/`<nop>`/entities/HTML comments/tags, WikiWord/wiki-link/URL/email links, `%MACRO{...}%` macro spans, bullet/ordered/definition lists, pipe tables with header alignment and aggregate 65,536 rectangular cells, `<verbatim>`/`<literal>`/`<blockquote>`/`<noautolink>` tags and smart punctuation (`smart` extension). Five reader extensions (`ascii_identifiers`, `auto_identifiers`, `east_asian_line_breaks` accepted no-op, `gfm_auto_identifiers`, `smart`) use shared plus-wins parsing and truthful `--list-extensions=twiki`; reader-only with unknown output format exit 22 and no `.twiki` inference. One-pass inline close-delimiter indexing, precomputed table row-end chains and bounded scans keep malformed delimiter/table lookahead linear; direct typed routes honor `--tab-stop`/`--preserve-tabs`. Bounds: input 16 MiB, 65,536 lines, depth 256, work 4,000,000, 524,288 nodes, 16 MiB output, 4,096 headings, 65,536 list items/document-wide rectangular table cells and 1,024 attributes. Limits: generic exit-64 malformed diagnostics, bounded pure-wikitext subset without macro evaluation/plugin rendering, and Pandoc's pathological long delimiter runs are not emulated. |
| Muse | `muse`, `muse+EXT`/`muse-EXT`, `.muse` | `muse`, `muse+EXT`/`muse-EXT`, `.muse` | Native typed AST reader/writer (`muse/reader.blood`, `muse/writer.blood`, `muse/options.blood`, `muse/muse_tests.blood`, `muse/muse_cli_tests.blood`). Reader covers header metadata directives and multi-line directive continuations, headings with auto/ascii/GFM identifiers, paragraphs, emphasis/strong/code, links/images, footnotes with renumbered definitions, nested bullet/ordered/definition lists, block quotes, line blocks, simple and grid tables with captions/header rows (bounded 65,536 cells, per-row cells and grid positions, distinct note definitions and metadata keys), example/literal/code/tag blocks, divs, comments, verbatim escaping, follow-up inline `<em>/<strong>/<math>` tags, block `center`/`right`/`verse`/`biblio`/`play`/`comment` tags, multi-line heading continuation, image `r`/`l` alignment, indented line blocks, continuation notes and next-line `::` definitions, and five extensions (`amuse`, `ascii_identifiers`, `auto_identifiers`, `east_asian_line_breaks`, `gfm_auto_identifiers`) with Pandoc defaults and shared plus-wins parsing. Writer renders headings, metadata `#key` header order (author/title/lang/subtitle/date/source), inline markup/escaping/verbatim guards with `<em>`/`<strong>` edge-space fallback, links/images/notes with image title/width/alignment target suffixes, figure body+caption, note list/block layouts, math conversion, nested lists/definitions, simple tables with alignment padding/captions, table-cell line-start guards and grid fallback, block quotes/examples/raw/code/line blocks, wrapping with link-label breaks and note-reference safety, and truthfully listed extensions. Table preflight checks zero-column tables, all actual rows/cells, spans, ragged width×height and grid padding/output amplification before row replication or grid output allocation; note pre-scan uses map/set lookups and fails closed on the 4,096 unique-definition cap. Bounds: depth 256, work 2,000,000, 4,096 distinct notes/metadata keys/headings, 8,192 note references/4,000,000 expanded note bytes, 65,536 list items/table cells, 16 MiB input, 64 MiB output. Limits: malformed diagnostics use bpandoc's generic exit-64 message; uncommon grid/Unicode grid/note-continuation and exotic escaping edge cases remain subset gaps. |
| POD | `pod`, `pod+EXT`/`pod-EXT`, `.pod` | — | Native typed AST reader (`pod/reader.blood`, `pod/options.blood`, `pod/pod_tests.blood`, `pod/pod_cli_tests.blood`). Covers POD framing (`=pod`/`=cut`/`=encoding`), headings 1-6, paragraphs, verbatim code blocks (indentation preserved, adjacent verbatim paragraphs merged, whitespace-only blanks normalized), nested bullet/ordered/definition lists with Pandoc's all-`*`/empty vs `1...` ordered vs definition-term Span rules, links (URL/mailto schemes, `text|target`, `manual/section` keyvals and auto "section in name" Quoted display, `/section` internal `#` links), formatting codes B/I/C/F/S/L/E/X/Z with nested/repeated-angle delimiters (nonclosing > runs skipped once, opening/closing scans charged work, malformed nested fallback avoids rescanning), whitespace collapse with empty-prefix X/Z/S leading-space elision and C<< >> paired/single-sided whitespace trimming, adjacent Strong/Emph/Str merge behavior, entities via shared `pkg/html` named table plus decimal/hex/octal numeric replacement rules, quoted `manual/"section"` section quoting, and raw plus `:fmt` POD-parsed `=for`/`=begin`/`=end` regions (the latter wrap parsed blocks/inlines in class-named Divs; whitespace-only `=for :fmt` rejects; line/format/remainder output precharged before buffer/string growth). Typed-direct routes honor shared `--tab-stop`/`--preserve-tabs` preprocessing; accepted/listed `east_asian_line_breaks` toggle is inert matching Pandoc; `.pod` input inference only (no POD writer, `-t pod`/output `.pod` reject exit 22). Bounds: 16 MiB input, 131,072 lines, depth 256, 4,000,000 work, 131,072 expansions/4,000,000 expanded bytes, 64 MiB output, 500,000 nodes, 4,096 headings and 65,536 list items. Limits: malformed diagnostics use bpandoc's generic exit-64 message; Document-backed legacy POD outputs (e.g. plain without TOC or html4 standalone) keep default tab preprocessing / legacy HTML raw normalization; shared HTML/Markdown writer residuals (control-character escaping, Markdown raw trailing newlines, empty-heading leading Space and edge manual-link layout) can differ from Pandoc even when typed AST JSON/native output matches. |
| Jira | `jira`, `jira+EXT`/`jira-EXT` | `jira`, `jira+EXT`/`jira-EXT` | Native typed AST reader/writer (`jira/options.blood`, `jira/reader.blood`, `jira/writer.blood`, `jira/jira_tests.blood`, `jira/jira_cli_tests.blood`). Reader covers panels (`Div` with `panel`/`panelheader` classes, keyvals and title), headings, horizontal rules, blockquotes (`bq.`/`{quote}`), code/noformat blocks, nested bullet/ordered lists, pipe tables (header/body rows, ragged cells, protected link/image pipes and a document-wide 65,536 aggregate rectangular cell budget across multiple and nested tables), links/images, anchors/colors with six-digit hex normalization and empty anchors, inline formatting, emoticons, backslash escapes and hard line breaks, dash bullets, smart `--`/`---` runs, `#anchor`/`~user-account` links, `thumbnail` image classes, single-line quote/noformat blocks and nested-delimiter boundary handling; the single `east_asian_line_breaks` extension is validated plus-wins and truthfully listed (`-east_asian_line_breaks`) but observably no-op matching Pandoc Jira output. Writer mirrors Pandoc 3.15: headings always emit `{anchor:<id>}`, panels for Div/Figure with keyvals or `panel` class, context-aware escaping, notes with end definitions, nested lists/definitions, tables preflighted against a document-wide 65,536 aggregate rectangular cell budget (multiple and nested tables, rows/cells/spans/ragged bounds), raw Jira blocks/inlines, `{~}`/`{^}` script markers, Jira-style math conversion and code-block anchors. Bounds: reader depth 256, work 2,000,000 (charged suffix scans), input 16 MiB, 65,536 input lines, 131,072 expansions/4,000,000 expanded bytes, 4,096 headings, 65,536 list items and document-wide rectangular table cells; writer depth 256, work 2,000,000, 65,536 expansions/4,000,000 expanded bytes, 64 MiB output, document-wide 65,536 aggregate rectangular table cells. Limits: no `.jira` extension inference (Pandoc warns and defaults format on `.jira` paths), unsupported complex TeX math falls back to escaped `$...$` text, zero-column tables fail closed exit 64, and malformed diagnostics use generic exit 64. |
| Markua | — | `markua`, `markua+EXT`/`markua-EXT`, `.markua` output inference | Native typed AST Markua writer (`markua/options.blood`, `markua/writer.blood`, `markua/markua_tests.blood`, `markua/markua_cli_tests.blood`; output-only, input `-f markua`/inferred `.markua` rejected exit 21, `.markua` output inferred like Pandoc). Covers heading/block attributes, inline markup/quotes/code/math/links/images/spans, `{format: latex}` display-math code blocks, blurb/aside divs, lists/definitions/quotes/line/code/raw blocks, figures, traversal-order notes, wrapping (`auto`/`none`/`preserve` with Unicode widths), standalone `titleblock` and `-H/-B/-A` includes, pipe tables with alignment/widths/captions/span occupancy/`[TABLE]` fallback, and validated/listed no-op `east_asian_line_breaks`. Bounds depth 256/work 2,000,000/65,536 expansions/4,000,000 expanded bytes/64 MiB output/document-wide 65,536 aggregate rectangular table cells with span-bound preflight/64 MiB scratch. Limits: no Markua reader or standalone TOC/templates, malformed/overflowing spans fail closed where Pandoc clamps, and generic exit-64 malformed diagnostics. |
| ConTeXt | — | `context`, `context+EXT`/`context-EXT`, `.ctx`/`.context` output inference | Native typed AST ConTeXt (MkIV/LMTX) writer (`context/options.blood`, `context/writer.blood`, `context/template.blood`, `context/context_tests.blood`, `context/context_cli_tests.blood`; output-only, `-f context` and inferred `.ctx`/`.context` input reject exit 21; BSD `default.context` template notice). Covers headings/sections and `top_level_division` default/section/chapter/part (CLI `--top-level-division` wired; nested header commands), escaping/text/labels/URLs/highlighting/code/line blocks/quotes/divs/lists/definitions/figures/notes, xtable and `+ntb` tables, `+tagging` paragraph markers, wrapping (`auto`/`none`/`preserve`, columns, CJK widths), `--syntax-highlighting`/`--no-highlight`/idiomatic modes, `--dpi` image scaling, metadata/standalone template/`-V`/`-H/-B/-A` includes and truthful eight-toggle `--list-extensions=context`. Bounds depth 256/work 2,000,000/notes 4,096/pre-growth 64 MiB output/overflow-safe document-wide 65,536 aggregate rectangular table cells. Limits: no ConTeXt reader, no custom templates, generic exit-64 malformed diagnostics. |
| TEI | — | `tei`, `tei+EXT`/`tei-EXT`, `.tei` output inference | Native typed AST TEI (Simple XML) writer (`tei/options.blood`, `tei/writer.blood`, `tei/tei_tests.blood`, `tei/tei_cli_tests.blood`; output-only, no reader or `.tei` input inference; `-f tei` and `.tei` input reject exit 21; BSD template notice). Covers fragment and standalone template output with title/author/publicationStmt/license/publisher/pubPlace/address/date/sourceDesc/lang metadata, `-V` raw overrides and metadata include-before/after plus `-B/-A` includes (`-H` ignored like the TEI template), normalized header sections/levels/IDs and Div section-ID rules, paragraphs/plain/line blocks, inline markup/quotes/cite/code/math/spans/links/images/notes, blockquotes/lists/definitions/code blocks (curated canonical syntax-language map, 140 common names/aliases)/raw `tei` blocks and inlines/horizontal rules, flattened figures/captions, inline image/display-math/note figures, XML text/attribute escaping and invalid-control filtering, display-width wrapping (`--wrap=auto|none|preserve`, `--columns`), and spanned rectangular TEI tables with occupancy placeholders, first head-row label role, multi-block cells, zero-column Pandoc quirk and ignored captions/alignment. `--list-extensions=tei` lists validated inert `east_asian_line_breaks`. Bounds depth 256, work 2,000,000, pre-growth 64 MiB output, document-wide 65,536 aggregate rectangular table cells with overflow-safe row×col preflight and bounded event/render work. Limits: output-only, generic exit-64 malformed diagnostics, custom `--template` rejected exit 64 while `-H` is inert and `-V` raw values insert unescaped like Pandoc; overlapping spans are best-effort. |
| Haddock | `haddock`, `haddock+EXT`/`haddock-EXT` (no `.haddock` inference) | `haddock`, `haddock+EXT`/`haddock-EXT` | Native typed AST Haddock reader/writer (`haddock/options.blood`, `haddock/reader.blood`, `haddock/writer.blood`, `haddock/haddock_tests.blood`, `haddock/haddock_cli_tests.blood`, `haddock/haddock_reader_tests.blood`, `haddock/haddock_reader_cli_tests.blood`). Reader covers headings (`=`..`======`, `#id#` anchors as anchor Spans, standalone anchor Plain), paragraphs and soft breaks, emphasis/strong/monospace (nested code-mode markup), identifiers/backtick code, module links, URL tags/`[label](url)`/bare URLs, images, anchors, numeric character references, math, escapes, bullet/ordered/definition lists (including blank grouping and empty items), property/example/code blocks, birdtracks `>` lines, `@since` line annotations, escaped multiline `@...@` blocks and grid tables with header separators and aggregate 65,536-cell bounds, plus the `east_asian_line_breaks` reader effect. Writer preserves the existing escaping/markup/heading/anchor/list/definition/blockquote/code/raw/line-block/rule/wrapping/notes/grid-table behavior and bounds. Reuses canonical `AST_MAX_DEPTH`, display-width and shared format-spec/tab helpers; bounds depth 256, work 2,000,000, 16 MiB input, 65,536 lines, 131,072 expansions/4,000,000 expanded bytes, 16 MiB output, 524,288 nodes, 4,096 headings, 65,536 list items, document-wide 65,536 aggregate rectangular table cells across multiple/nested tables and writer 64 MiB output/64 MiB scratch with O(1) indexed span lookups; generic exit-64 malformed diagnostics; `.haddock` inference absent matching Pandoc. Limits: no standalone/template/`--ascii` effect like Pandoc, uncommon ragged/span/table geometry edge widths are best-effort, malformed grid-table rows fall back conservatively, and malformed diagnostics use bpandoc's generic exit-64 message. |
| XWiki | — | `xwiki`, `xwiki+EXT`/`xwiki-EXT` | Native typed AST XWiki 2.1 writer (`wiki/xwiki_options.blood`, `wiki/xwiki_writer.blood`, `wiki/xwiki_tests.blood`, `wiki/xwiki_cli_tests.blood`, shared URI scheme helpers in `shared/uri.blood`; output-only, no XWiki reader or `.xwiki` extension inference, matching Pandoc). Renders headings with `=` markers and `{{id name="..." /}}` id macros, inline escaping (tilde doubling plus `//`, `**`, `--`, `^^`, `,,` pair escapes), emphasis/strong/underline/strikeout/sup/sub/quoted/code/math/raw inline/span/link/image/notes (label-equals-URL autolinks with recognized URI schemes emit the URL directly), line blocks, inline/block code language selection by the first class in Pandoc's case-sensitive XWiki language set (skipping `numberLines`/unknown classes), raw `xwiki` blocks, horizontal rules, nested bullet/ordered lists with XWiki prefix markers, definition lists, blockquotes, divs/figures with id macros and `(((...)))` wrappers, and normalized rectangular tables (synthetic header, first head row as header, spans/rowspan occupancy, multi-block `(((...)))` cells). One validated/listed `east_asian_line_breaks` no-op extension through shared plus-wins parsing; standalone/wrap/columns/ascii flags are inert like Pandoc. Bounds: depth 256, work 2,000,000, 65,536 expansions/4,000,000 expanded bytes, 64 MiB output prechecked before growth, and document-wide 65,536 aggregate rectangular table cells including nested tables preflighted before row/cell work. Limits: generic exit-64 malformed diagnostics, table caption/attrs/alignment ignored like Pandoc, zero-column tables emit blank lines matching Pandoc, and output-only input rejection (unknown input format exit 21). |
| Vimdoc | — | `vimdoc`, `vimdoc+EXT`/`vimdoc-EXT` | Native typed AST Vimdoc writer (`vimdoc/options.blood`, `vimdoc/writer.blood`, `vimdoc/vimdoc_tests.blood`, `vimdoc/vimdoc_cli_tests.blood`; output-only, no reader or `.vim`/`.vimdoc` inference, matching Pandoc). Covers rulers and padded heading tags, level-3 uppercase, inline flattening/code/math/link targets/raw inline, wrapped paragraphs, line blocks with preserve soft breaks, blockquotes, nested lists/definitions, Vim `>lang` code fences, raw `vimdoc` blocks, rules, simple aligned tables with captions/multi-line cells/fallback `[TABLE]` and blank lines between rows when explicit column widths are present, traversal-order footnotes and nested-note numbering, standalone Vimdoc template (filename/abstract/combined-title/toc-reminder/modeline/TOC/metadata/CLI variables), TOC indentation/numbering/truncation, and inert `--wrap=none`/`--ascii`. Bounds depth 256, work 2,000,000, 65,536 expansions/4,000,000 expanded bytes, 64 MiB output/scratch, 4,096 notes and document-wide 65,536 aggregate rectangular table cells with overflow-safe preflight. Limits: output-only, no custom templates (exit 64), generic exit-64 malformed diagnostics, and `east_asian_line_breaks` validated/listed as a no-op. |
| ZimWiki | — | `zimwiki`, `zimwiki+EXT`/`zimwiki-EXT` | Native typed AST ZimWiki writer (`zimwiki/options.blood`, `zimwiki/writer.blood`, `zimwiki/zimwiki_tests.blood`, `zimwiki/zimwiki_cli_tests.blood`; output-only, no reader or `.zimwiki` inference, matching Pandoc). Covers level-scaled headers, paragraphs/plain/line blocks, inline markup/quotes/math/code/links/images with Pandoc label/title autolink (`label==URL`/`mailto:` angle) and numeric `?WxH` dimension conversion (px/pt/pc/in/inch/cm/mm/em, truncation, large f64 integer formatting) rules, `**`/`//`/`__`/`~~` pair escaping via `''` in inline/header/caption/table/note/alt text (raw link labels/URLs), notes as `**{Note:** ...**}**`, nested bullet/ordered/definition lists with tab indentation, code blocks (`'''`/`{{{code: lang=... linenumbers="True"}}}`), raw `zimwiki` blocks/inlines, blockquotes, Div/Figure wrappers, horizontal rules, standalone `Content-Type`/`Wiki-Format` preamble, and aligned pipe tables with caption flattening, no-head first-row duplicate headers, alignment markers, span occupancy placeholders, ragged/empty columns and nested-table header flattening. Reuses canonical `AST_MAX_DEPTH` and shared format-spec helpers; bounds depth 256, work 2,000,000, 65,536 expansions/4,000,000 expanded bytes, 64 MiB output pre-growth checks, document-wide 65,536 aggregate rectangular table cells across multiple/nested/header-flattened/sibling tables with true rectangle and span-bound preflight, 64 MiB aggregate scratch charged before table allocations, pre-growth cell-text limits bounded by remaining expansion bytes, and a `@derive(Copy)` offset `ZwCell` table over one shared cell-text buffer (no whole-cell AST/cell copies); generic exit-64 malformed diagnostics and validated/listed no-op `east_asian_line_breaks`. Limits: output-only (no ZimWiki reader or `.zimwiki` inference), custom `--template` rejected exit 64 while wrapping/`--columns`/`--ascii` are inert like Pandoc, malformed/overflowing spans fail closed even where Pandoc clamps, uncommon ragged/multi-span edge widths are best-effort, and malformed diagnostics use bpandoc's generic exit-64 message. |
| BBCode family | — | `bbcode`, `bbcode_fluxbb`, `bbcode_hubzilla`, `bbcode_phpbb`, `bbcode_steam`, `bbcode_xenforo`, `FORMAT+EXT`/`FORMAT-EXT` (all output-only) | Shared native typed-AST BBCode engine (`bbcode/options.blood`, `bbcode/writer.blood`, `bbcode/bbcode_tests.blood`, `bbcode/bbcode_cli_tests.blood`) configured per dialect with no duplicated writers: Pandoc-compatible heading tags/levels, inline emphasis/strong/underline/strikeout/quotes/code/math/raw bbcode/links/email autolinks/images (dialect alt/title rules and Steam image drop), Unicode punctuation normalization, hidden nested-note numbering and footer rules, bullet/ordered list style tags, Hubzilla definition lists vs plain definition lists, blockquotes, Div/Figure body/caption joining, line blocks, raw bbcode blocks (case-insensitive)/inline (lowercase), horizontal rules, table captions with flattened inline blocks, first-head-row `<th>`, per-section rowspan/colspan star occupancy with placeholders, invalid-cell/LineBreak table dropping (while FluxBB/phpBB emit `(TABLE)` placeholders), and `east_asian_line_breaks` validated/listed but observably inert like Pandoc. Bounds depth 256, work 2,000,000, 64 MiB pre-growth output and aggregate temporary bytes, document-wide overflow-safe 65,536 aggregate rectangular table cells across nested tables and 65,536 raw cell/span guards; `.bbcode*` inference absent matching Pandoc's warning/default-format behavior, output-only input rejection exit 21, no custom templates (exit 64), inert `--wrap`/`--columns`/`--ascii`/`-s` body output matching Pandoc. Limits: generic exit-64 malformed diagnostics and fail-closed oversized spans. |
| FB2 | `fb2`, `fb2+EXT`/`fb2-EXT`, `.fb2` | `fb2`, `fb2+EXT`/`fb2-EXT`, `.fb2` | Native typed AST FictionBook 2 reader and writer (`fb2/options.blood`, `fb2/reader.blood`, `fb2/writer.blood`, `fb2/fb2_tests.blood`, `fb2/fb2_reader_tests.blood`, `fb2/fb2_cli_tests.blood`, `fb2/fb2_reader_cli_tests.blood`): reader parses `description`/`title-info` metadata (title, date, abstract, keywords, cover-image, author list) and bodies/sections as `section` Divs with Header levels/ids, titles/subtitles/paragraphs/empty-line rules/epigraphs/cites/poems/stanzas/verses/annotations, inline emphasis/strong/strike/sub/sup/code/style/xlink-namespace links/images, first `name="notes"` body note expansion with nested-note links kept as Links, namespace-declared `xlink:href` attributes, Pandoc-compatible whitespace/tab column expansion and internal DTD entity expansion (bounded, no external entity loading/XXE), and ignores `table` contents like Pandoc under a document-wide 65,536 rectangular table-cell cap. Writer preserves metadata genre/title/authors/abstract/date/lang, recursive Header sections with IDs, paragraphs/inline markup/escaping/links/images (body fallback alt text; annotation/note inline and block images), blockquotes/lists/definitions/line blocks/code/figure/rule, captions/footers, tables with alignment/rowspan/colspan/caption rendering, first-head-row `<th>`, section-local span/overlap/colspan validation and ragged/zero-column handling, traversal-order note numbering/bodies with nested-note link behavior, metadata-title image mode, and normalized `fb2` raw XML through the shared `pkg/xml` scanner (invalid XML exit 44). `fb2+EXT`/`-EXT` (`east_asian_line_breaks`) validated/listed for input and output through the shared parser and ignored like Pandoc; bounds depth 256/work 2,000,000/notes 4,096/64 MiB output/pre-growth bounded escaping and checks/true row×col document-wide 65,536 aggregate rectangular table cells across nested/multiple tables/16 MiB raw XML. Limits: no implicit file/network image access, XML diagnostics after `Invalid XML:` are bpandoc-style, malformed/limit failures use exit-64 generic diagnostics, no custom templates. |
| Typst | `typst`, `typst+EXT`/`typst-EXT`, `.typ` | `typst`; `.typ` output extension maps to Typst | Native typed AST reader and writer (`typst/reader.blood`, `typst/reader_math.blood`, `typst.blood`, `typst/math.blood`, `typst/template.blood`; BSD template attribution in `THIRD-PARTY-NOTICES.md`). Reader parses static markup directly to `AstDocument`: paragraphs/soft-hard breaks/escapes/smart punctuation, strong/emphasis, headings/labels/real-auto identifiers, wiki/URL links, citations/label refs (including merged adjacent #cite and #ref-as-Cite), `#sym.*` symbols, images (including content alt), raw inline/fenced code, math subset (fractions/roots/matrices/cases/fonts/accents/limits/dif/lr, `#sym.*` module names, `&` alignment and `\\` line breaks), lists/definitions/quotes (with attribution)/footnotes/highlights/inline styles, tables/figures, grid/columns/stack/rect/pad/place/rotate/align/block/box wrappers, line/divider rules, page breaks, bibliography metadata (no file read), metadata/title and a bounded safe expression subset (`#let` constants/content/functions with default/named parameters, `#if`/`#else`/`#for`, dictionaries/arrays/string concatenation/range/methods, `#set`, `#show heading`, `#raw`, `#image`, `#list`/`#enum`/`#terms`, `#table`/`#figure`, `#sys.inputs.at`, `--typst-input`); defaults match Pandoc (`smart` and `citations` on; `auto_identifiers`, `ascii_identifiers`, `gfm_auto_identifiers`, `east_asian_line_breaks` off) with shared plus-wins parsing and `--list-extensions=typst`. Bounds: 16,000,000-byte input, depth 64, 8,000,000 work, 512 expansions/4,000,000 expanded bytes, 32 expand depth, 65,536 table cells, math depth; external includes/imports/readers/plugins/eval/imperative code (including reads inside expressions/arguments) fail closed with no filesystem or network access. Writer covers headings/inlines/lists/quotes/code/raw/math/links/images/figures/tables within 65,536 cells, notes/citations/attrs/labels, wrapping/columns and standalone template, including rule-block spacing in Div/BlockQuote/list wrappers and `\\boldsymbol`/`\\bm` math fonts; reaches typed/Document inputs directly. TeX math conversion reuses the bounded `typst/math.blood` parser for equation/equation*/math/displaymath/align/align*/gather/gather*/multline/multline*/eqnarray/flalign/alignat environments, extracts the first literal `\label{...}` from raw math source (including comment text) as a valid Typst label or quoted `#label(...)`, removes labels/`\tag`/`\nonumber`, and canonicalizes text groups/escapes/fonts; `reference-type=ref` links emit `@label` for valid labels or `#ref(label(...))` otherwise, while other reference types stay regular links. `--ascii` is a no-op like Pandoc, writers ignore tab-stop while input readers honor tab options, writer `typst±smart` toggles smart punctuation escaping/quotes matching Pandoc while templates remain unsupported and output extension specs accept only `smart`. |
| DOCX | `docx` | `docx` | WordprocessingML package over `pkg/docx` with app-local rich OOXML reader/writer extensions (`office/from_docx.blood`, `office/ast_docx.blood`, `office/docx_ooxml_ext.blood`, `office/docx_ooxml_math.blood`). Typed reader: ordered paragraphs/tables, collision-safe heading IDs (charged 8 MiB candidate budget), nested Strong/Emph/Underline/Strikeout/Superscript/Subscript/SmallCaps/Code inlines with raw run props (`w:strike`, `w:vertAlign`, `w:smallCaps`, `VerbatimChar`) and `w:br` LineBreak, cycle-safe `w:basedOn` style inheritance via `std.Map` (custom Heading/BlockText-Quote/SourceCode/character styles), Title/Subtitle/Author-list/Date metadata plus core-properties fallback when body meta is absent, rules from `w:pBdr` and sanitized VML `o:hr` paragraphs, bookmark anchors, REF/PAGEREF/HYPERLINK fields and `w:hyperlink` r:id/anchor targets (heading bookmark resolution, empty rel target sanitization), source-code/custom styles, bounded images/captions, nested lists with `numbering.xml` start/delim/format, full tables (headers, first-row, grid widths matched to Pandoc normalization, alignment, spans, nested/simple cells, gridBefore/After), `docx±styles`, comments/footnotes/endnotes (empty comment-id sanitization, separator skip, own part rels), bounded OMML math (fractions, roots, scripts, n-ary, delimiters/matrices, accents, bars, eqArr, limLow; depth 128/64 KiB fail-closed), and `--track-changes=accept|reject|all` (default accept; exact validation; nested revision/move filtering or all-mode insertion/deletion/paragraph Spans; all-mode comment-start/end Spans with author-presence gating and formatted multi-paragraph bodies). `mc:AlternateContent` is stripped to avoid duplicate Choice/Fallback text; headers/footers are ignored like Pandoc. Typed writer: native OOXML over `pkg/zip`/`pkg/xml`+OMML helper for hyperlinks (external http/https/mailto rels, internal anchor bookmarks, plain fallback for unsafe schemes), footnotes, comments, tracked insertions/deletions/paragraph marks, OMML inline/display math (common TeX subset with safe `m:r/m:t` fallback), underline/strike/super/sub/smallcaps/code/linebreak runs, bookmarks, table spans/rowspans/headers/captions/nested cells, nested lists with start/style/delim numbering, blockquotes/definitions/code/line blocks, horizontal rules, styles/numbering/core metadata (title/creator/subject/description/keywords/created) and body meta paragraphs; images remain alt-text/external fallback with no implicit file/network reads and raw HTML/XML is dropped. Bounds: depth 256, work 2,000,000, 600,000 nodes, 33 MiB text, 64 MiB preflight/output, document-wide 65,536 rectangular table cells, 4,096 notes/comments/bookmarks/hyperlinks, 4,096 part expansions with cycle rejection, 131,072 revision copies/8 MiB metadata. Legacy Document-backed outputs use budgeted `parse_docx_with_track_changes`. Remaining limits: headers/footers/macros ignored, VML textbox paragraph splitting differs from Pandoc, media bytes not embedded, theme/character style inheritance limited to `w:basedOn`+direct props, complex LaTeX/OMML and table borders/shading remain subset-only, internal anchors keep raw IDs, and Word/LibreOffice visual rendering is untested. |
| EPUB | `epub` | `epub`, `epub2`, `epub3` | Typed multi-chapter EPUB 3.2/3.3 writer (`TypedWriter.Epub`, `epub/epub.blood`, shared `epub/common.blood`) over the shared typed HTML/XHTML renderer and `pkg/zip`: stored `mimetype` first, OCF container, OPF 3.0 Dublin Core metadata (identifier/title+subtitle title-type refines/creators+role/contributor/date/language/publisher/rights/subjects/description + deterministic `dcterms:modified` + accessibility metadata), manifest with `properties="nav"`/`"mathml"`, spine `toc="ncx"`, `toc.ncx`, EPUB 3 `nav.xhtml` nested TOC + landmarks, title page, H1-split preamble/chapters `EPUB/text/ch001.xhtml`.., ID-to-chapter cross-link rewriting, EPUB footnote semantics, XHTML 5 pages, original bpandoc stylesheet, header/before/after includes, math (MathML), tables, notes, code and link/image refs with XML-valid escaping; reads spine XHTML through `pkg/epub`. EPUB 2.0 output (`TypedWriter.Epub2`, `epub/epub2.blood`) shares chapter splitting/OPF/NCX helpers and keeps XHTML 1.1/OPF 2.0 output unchanged. CLI options (`epub/options.blood`): `--epub-subdirectory` (alphanumeric/empty ZIP subdirectory, invalid exit 31), `--epub-title-page[=true|false]`, `--epub-chapter-level=1-6` (deprecated warning, <= level splitting), `--epub-metadata` (1 MiB bounded XML dc/meta injection, XXE rejected), `--epub-cover-image` (16 MiB bounded cover + cover.xhtml/manifest/spine/guide/landmarks), `--epub-embed-font` (repeatable max 32, 16 MiB each/64 MiB aggregate, manifest MIME + @font-face CSS). Limits: legacy Document bridge keeps the `pkg/epub.write` single-chapter archive; external image refs only beyond cover media; `--epub-embed-font` uses literal local font paths (no glob, resource-path lookup or network fetch); EPUB splitting uses `--epub-chapter-level=1-6` (not `--split-level`; `--split-level`/`--chunk-template` are chunkedhtml options); Pandoc 3.15 has no EPUB font-glob flag; raw HTML escaped as text in XHTML; truthful empty `--list-extensions` and output-only `epub2`. |
| PDF | `pdf` | `pdf` | Bounded typed-AST PDF 1.7 writer (`office/pdf_typed.blood`, `render_ast_pdf`): metadata/title block, rich blocks/inlines, tables with spans/captions, safe http/https/mailto URI links, endnotes/page numbers, ASCII transliteration into the Type1/WinAnsi subset, and explicit depth/work/page/note/link/output/65,536-cell table bounds; legacy Document path stays printable-ASCII only. See PDF restrictions. |
| CSV / TSV | `csv`, `tsv`, `.csv`/`.tsv` inference | — | Pandoc 3.15 typed AST table readers (`core/csv.blood`): first record is the `TableHead`, remaining records are `TableBody` rows, with `AlignDefault`/`ColWidthDefault` colspecs and one `Plain` cell per non-empty field. Optional UTF-8 BOM and global CR filtering (CRLF or lone CR), CSV quoted fields with doubled-quote unescaping, spaces after commas skipped, trailing spaces/tabs after closing quotes allowed only before EOL/EOF, bare quotes literal, empty physical line terminates the table (only whitespace may follow), ragged rows padded/truncated to the header width, empty fields yield empty cell block lists, and cell inlines tokenize horizontal whitespace as `Space` and newlines as repeated `LineBreak` while NBSP/vertical-tab/formfeed stay in `Str`. TSV never interprets quotes or backslashes and skips spaces after tabs while preserving tab delimiters. Bounds: 65,536 rectangular cells (256×256 passes, 257×256 and 65,537 fields fail), 4 MiB per field, 16 MiB total text; malformed input fails exit 64. Target parity verified for native/JSON/HTML/GFM/Markdown/plain. No CSV/TSV writers or output-extension inference (`-t csv`/`-t tsv` and `.csv`/`.tsv` outputs exit 22); invalid UTF-8 is rejected exit 64 instead of Pandoc's latin1 warning fallback, and RST table output still has known width/multiline/alignment gaps for these cells. |
| XLSX | `xlsx` | — | Native typed AST reader (`office/xlsx.blood`, `TypedReader.Xlsx`) matching Pandoc 3.15 observable behavior for typed routes: level-2 `sheet-N` headers plus one table per non-empty sheet (first row head), sparse cell-reference normalization and duplicates, shared/inline strings (rich runs concatenated, `rPh` skipped), numeric/boolean/error/formula-result/inlineStr cells, Pandoc 15-significant-digit numeric formatting, `styles.xml` bold/italic fonts and builtin/custom date-time formats (1900/1904 epochs, serial 60 fallback, second rounding), clipped `mergeCells` spans, whitespace/SoftBreak text tokenization, strict XML DTD/entity rejection, package-confined targets, and a document-wide 65,536 rectangular table-cell cap. Limits: formulas not evaluated, hyperlinks/charts/media ignored, Document-backed stages (templates/Lua/citeproc) use the legacy flattened-paragraph reader, minimal workbooks without `_rels/.rels` are accepted as an existing-fixture fallback even though Pandoc rejects them, depth>256 XML is rejected by the existing office bound, and malformed diagnostics are bpandoc-style. |
| PPTX | `pptx`, `.pptx` | `pptx`, `.pptx`, `pptx±east_asian_line_breaks` | Original typed AST PresentationML writer (`pptx/options.blood`, `pptx/ooxml.blood`, `pptx/writer.blood`, `pptx_writer_tests.blood`, `pptx_writer_cli_tests.blood`) building a minimal valid ECMA-376 package from scratch over `pkg/zip`/`pkg/xml` with metadata/title slide, slide-level inference and `--slide-level`, Title/Title+Content/Section/Two-Content/Blank layouts, paragraphs/inlines/lists/definitions/quotes/code/line blocks/figures with alt/caption fallback, `a:tbl` tables with `gridSpan`/`rowSpan`/`hMerge`/`vMerge` and header style, `Div.columns` two-content layout, safe `http(s)`/`mailto` hyperlink rels (unsafe/internal schemes plain-text), speaker notes slides and footnote endnote slide, plus a typed Pandoc-3.15-compatible AST reader (`office/pptx.blood`, `parse_pptx_ast`) covering slide ordering and `slide-N` headings, master/layout bullet styles, nested lists, runs/line breaks, hyperlinks, OMML math subset, tables with spans, notes as `Div.notes`, media-part-backed images with `descr` alt text, and `mc:AlternateContent` selection, with ZIP-confined bounded input and no external reads. Bounds: depth 256, work 2,000,000, 4,096 slides, 4,096 links/slide, 4,096 notes, 64 MiB aggregate pre-growth parts and overflow-safe 65,536 rectangular table cells. Limits: `--reference-doc` templates, `--incremental` overlays, embedded image media bytes and OMML math are unsupported/not implemented (images use alt/caption text fallback; math is a plain TeX text run; raw blocks/inlines are dropped without injecting XML); `--list-extensions=pptx` reports inert `-east_asian_line_breaks`; binary output refuses a terminal like DOCX/EPUB/ODT/PDF. |

Extension inference is case-insensitive. Markdown extensions: `.md`, `.markdown`, `.mdown`,
`.mkdn`, `.mkd`, `.txt`, `.text`. HTML: `.html`, `.htm`, `.xhtml`. LaTeX:
`.tex`, `.latex`, `.ltx`. RST/Org/Mdoc: `.rst`, `.org`, `.mdoc` (input). JSON: `.json`. Native syntax:
`.native` (input and output). OPML: `.opml` (input and output). FB2: `.fb2` (input and output). ODT: `.odt` (input and output; binary ZIP package). FODT: `.fodt` (input and output; flat XML document). ICML
output: `.icml`. Typst input/output: `.typ`. MediaWiki input/output: `.wiki`. DokuWiki input/output: `.dokuwiki`. T2T input/output: `.t2t`. TikiWiki/TWiki input only (no extension inference): `.tikiwiki`/`.tiki` and `.twiki` remain unknown and warn/default like Pandoc. Haddock input/output has no `.haddock` inference, also warning/defaulting like Pandoc. RTF output: `.rtf`. MS output: `.ms`. BibLaTeX: `.bib` (input and
output; `.bibtex` and `.csljson` are deliberately not inferred, matching Pandoc's
warning/default behavior). RIS input: `.ris` (case-insensitive). EndNote XML (`endnotexml`) has no extension inference matching Pandoc (`.enl`/`.enw`/`.endnotexml` warn/default, `.xml` stays `xml`). Other recognized extensions follow the format names above. Flat OpenDocument output uses `-t opendocument` for the content fragment/standalone
`office:document-content` form, or `-t fodt`/`.fodt` for the complete
`office:document` flat package; `.fodt` input and output inference both select `fodt`.
`.rtf` and `.man` are not
accepted as input formats because no native readers exist for them.

### Native text-format backends

Pandoc native syntax (`native/reader.blood`, `native/writer.blood`) reads and writes the
complete typed AST schema directly; unit fixtures cover Pandoc-style fragment/standalone
output, metadata, Tables, Notes, Citations, Figures and fixed-width layout. JSON, native,
app-local ODT (`odt.blood`, `odt/reader.blood`, `odt/writer.blood`), direct typed Markdown
(`markdown/reader.blood`, `markdown/inline.blood`, `markdown/meta.blood`,
`ast/markdown.blood`, `markdown/tables.blood`), direct typed HTML
(`html/reader_ast.blood`), direct typed Org (`org/ast.blood`), OPML (`opml/reader.blood`, `opml/writer.blood`) and FB2 (`fb2/reader.blood`, `fb2/writer.blood`) inputs/outputs share the
unified typed routing pipeline when no Document-backed stage is needed; ODT preserves its
documented typed subset, Markdown builds the complete AST directly and renders typed
Markdown output directly, HTML builds the complete AST for JSON/native/Markdown outputs
without IR flattening, and Org builds the complete AST for JSON/native outputs without IR
flattening. This is schema/direct-path coverage, not a claim of full Pandoc parity (see
PARITY.md and the opt-in upstream report).

LaTeX (`latex.blood`), reStructuredText (`rst.blood`) and the legacy Org path
(`org.blood`) each provide native readers and writers over the shared IR. RTF
(`rtf/reader.blood`/`rtf/writer.blood`/`rtf/doc_to_ast.blood`) and man (`roff/man_reader.blood`/`man.blood`) provide native
typed readers and writers. All are compiled
directly into `bpandoc`; there is no external-tool fallback or runtime dependency on
Pandoc. Each backend covers a documented subset of its format and is not a full
TeX/reST/Org/RTF/roff implementation.

## Conversion model and limitations

`core/routing.blood` derives one conversion plan from the input reader, output writer and active
options. JSON, native and ODT readers/writers, the direct Markdown/HTML/Org/GFM/CommonMark/
CommonMark_x readers (`markdown`/`html`/`org`/`gfm`/`commonmark`/`commonmark_x` input),
and the typed Markdown/strict/commonmark_x/AsciiDoc/MS/JATS/ICML/bibliography writers consume
the complete typed `AstDocument`; other readers (including `markdown_strict` input,
`markdown-smart`, and Document-backed Markdown/HTML/Org/GFM/CommonMark fallback routes)
operate on the shared `Document` IR. Lua filters, citeproc and
custom templates are Document-backed stages. The plan dispatches one of five routes:

- **Typed → typed (direct):** JSON/native/ODT and direct Markdown/GFM/CommonMark/
  CommonMark_x inputs (plus direct HTML inputs targeting JSON/native/Markdown/AsciiDoc/JATS/ICML
  and direct Org inputs targeting JSON/native/AsciiDoc/JATS/ICML) parse and merge once into
  `AstDocument`, CLI metadata and heading shifts apply once with `transform_ast`, and the
  result renders once with the typed writer (JSON, native, ODT, Markdown, strict Markdown,
  commonmark_x, AsciiDoc, MS, JATS, ICML, bibliography, or an eligible HTML fragment). No
  Document bridge or JSON/text roundtrip is involved.
- **Typed → typed via Document:** when a Document-backed stage is active (Lua filters,
  citeproc or `--template`), typed JSON/native/ODT input bridges once through
  `ast_to_document`, runs the stage with existing Document semantics, and bridges once
  through `document_to_ast` to the typed writer; Markdown, HTML, Org and CommonMark-family
  readers keep their existing Document reader on fallback routes. Direct HTML fragments are
  disabled for these stages.
- **Typed → Document:** typed JSON/native/ODT input bridges once into `Document` and uses the
  existing Document transforms/filters and legacy writer; Markdown, HTML, Org and
  CommonMark-family fallback routes retain their existing Document reader.
- **Document → typed:** legacy readers produce `Document`, apply existing Document
  transforms/filters, then bridge once through `document_to_ast` to the typed writer.
- **Document → Document:** the existing legacy reader/transform/writer path.

Bridges are direct in-memory typed conversions; no intermediate JSON or text serialization
roundtrip is added. Metadata and heading shifts stay on the active representation (typed
`transform_ast` on direct typed routes; existing Document transforms on bridged/legacy
routes), filters and citeproc keep their Document semantics, and standalone/wrap/columns
reach the active writer (standalone JSON omits the trailing newline; standalone HTML,
`html4`, disabled highlighting, active TOC/numbering and custom templates use the Document
HTML writer). The typed Markdown writer (`ast/markdown.blood`, `markdown/tables.blood`,
`markdown/strict.blood`) is selected for typed JSON/native/Markdown/HTML/ODT inputs
without filters/citeproc/custom templates, including standalone Markdown/MarkdownStrict TOCs; HTML→Markdown with
`--wrap=preserve` uses the typed Markdown writer, real `markdown_strict` output uses the
strict writer, GFM/CommonMark/CommonMark_x use the typed CommonMark-family writer
(`ast/markdown.blood`, `commonmark/x_writer.blood`, `commonmark/writer_options.blood`), Org
output uses the typed Org writer for eligible typed/Document routes, and
Markdown/GFM/CommonMark/CommonMark_x/plain standalone TOCs use the typed TOC writers, Markdown-input template bodies for Markdown/GFM/CommonMark/CommonMark_x/plain outputs use the typed renderers, and eligible typed plain outputs use the typed plain writer; other fallback Markdown/template routes and the preserved standalone-TOC/template/Lua/citeproc stage routing keep the existing IR writers. The typed HTML fragment writer is selected only for typed
inputs with default fragment options; Document HTML input keeps the legacy HTML layout so
raw inline HTML and wrapping stay byte-identical. Direct Markdown routing is gated the same
way: it applies to JSON/native/ODT/Markdown outputs or eligible HTML fragments with no
Document-backed stage; standalone HTML, `html4`, disabled highlighting, TOC/numbering,
filters, citeproc, custom templates and legacy outputs keep the existing Markdown Document
reader/bridge path. Direct HTML routing is gated to JSON/native/Markdown/AsciiDoc/JATS/ICML outputs with no
filters/citeproc/templates (HTML→Markdown `--wrap=preserve` now uses the typed writer); HTML
output, ODT, standalone and all legacy/Document-backed outputs keep the existing HTML
Document reader/bridge path. Direct Org input routing covers JSON/native/typed Org/AsciiDoc/JATS/ICML outputs; Org writer
routes (`org→org`, `native→org`, `Markdown/HTML/RST→org`) use the typed AST writer with
independent input/output `OrgOptions`; all other Org outputs, filters/citeproc/templates and
Document-backed stages keep the existing Org Document reader/bridge path.
Multiple JSON, ODT, direct Markdown, direct HTML and direct Org inputs parse each file,
concatenate blocks
and merge AST metadata right-biased with arena-id remapping; multiple native inputs
concatenate with `\n\n` and parse as one document, matching Pandoc. Adding a new typed reader/writer requires its `Format`
alias/extension, a `TypedReader`/`TypedWriter` descriptor arm, its parse/render arm and its
module; adding a legacy reader/writer uses the existing Document switches. Custom templates
operate on the Document IR, so typed inputs with `--template` bridge once and rich containers
may flatten before template body rendering.

The shared Document IR shapes are:

   - blocks: headings (level, runs, optional Pandoc attributes); paragraphs with a `kind`
     (`para`, `code`, `rule`, `html`, `table`), `info` payload (code language or table
     alignment string) and `quote_depth`; flat list items with `ordered`, `depth` and
     `task` (`checked`/`unchecked`/empty);
   - runs: text, bold/italic, code, link/image (target/title), `uri`/`email` autolinks,
     soft/hard breaks, strikeout, raw HTML, inline/display TeX math and footnote notes;
   - document fields: serialized Pandoc JSON metadata (`meta_json`), a `highlight` flag and typed
     `highlight_idiomatic` mode controlled by `--syntax-highlighting=none|default|idiomatic`
     (plus all eight built-in style names and `highlight_style` on writer options; deprecated
     `--no-highlight`/`--highlight-style` aliases).

### Behavior and limitations

- Legacy Markdown/GFM Document IR readers (used by `markdown_strict` input,
  `markdown-smart`, default Document-backed GFM/CommonMark routes and legacy Markdown
  routes; strict Markdown output uses the typed strict writer) build rich blocks and runs for
  blockquotes (grouped by `quote_depth`), nested/ordered/bullet/task lists (flattened labels
  with `depth`/`task`), fenced and indented code blocks (language in `info`), pipe tables
  (header row, row-major cell runs and column alignment info; merged/multi-block cells are
  not modeled), horizontal rules, footnotes (one level, rich body preserved; body input
  capped at 65,536 bytes/4,096 runs), inline/display math (including TeX comments/brace
  rules), raw HTML blocks, `{=html}` raw fences and heading attributes in Markdown mode
  (GFM/CommonMark keep those literal), and autolinks. Complex containers such as `Div`
  flatten to their content; list depth and math/HTML nesting are bounded, and tight/loose
  list distinctions collapse to tight items.
- Direct typed Markdown routes (`markdown` input to JSON/native/ODT or an eligible HTML
  fragment) use `markdown/reader.blood`, `markdown/inline.blood` and `markdown/meta.blood` to build
  the complete typed AST directly: YAML metadata variants, Div/Figure/DefinitionList/
  LineBlock, Citations, rich multi-block Notes, full Tables (pipe/grid/simple/multiline,
  alignment and `--columns` widths), heading/link/code attributes, styled spans/scripts/
  smallcaps/quotes, inline/display math, raw TeX/HTML, examples and bounded macro expansion
  (recursive macro loops exit 91 with Pandoc's `Loop encountered in expanding macro NAME`
  message; expansion/safety limits exit 64 with `bpandoc: macro expansion limit exceeded`;
  strict multiline raw-TeX `newcommand` continuation detection is cached only up to 131,072
  source lines, and above that cap multiline definitions are not joined across lines).
  Recursive notes, inline/block nesting, table amplification and YAML depth are bounded.
- Direct typed CommonMark-family routes (`gfm`, `commonmark`, `commonmark_x`) use
  `commonmark/reader.blood`, `commonmark/inline.blood` and `commonmark/options.blood` over
  `pkg/md` and the shared typed arena/inline helpers. They implement Pandoc 3.15 defaults
  per dialect, GFM alerts as nested `Div`s, task lists, strikeout, bare/angle autolinks,
  pipe tables (default column widths), GFM heading identifiers (with Latin diacritic
  ASCII folding), smart punctuation, footnotes, math, YAML metadata, raw HTML and the
  CommonMark_x richer attribute/span/fenced-div/definition-list/script defaults; explicit
  extension toggles change behavior and unknown/unimplemented extensions reject exit 23.
  Heading/Div/Span/Code attribute keyvals normalize `id=`/`class=` in source order with
  dialect-specific ID precedence and duplicate-key handling matching Pandoc 3.15.
  `raw_html` is the documented preserving toggle accepted in either direction matching
  Pandoc (raw HTML blocks/inlines stay raw; ordering/last-toggle rules follow the
  extension chain); emoji shortcodes (GFM/commonmark_x default on), wikilinks_title_* and
  sourcepos have real effects. Emoji uses the curated 208-entry/215-shortcode subset
  (no copied GPL/CC mapping table; unknown shortcodes stay literal). Sourcepos is
  linear/indexed and bounded to top-level paragraph wrapper `Div`s, heading `data-pos`
  attributes and inline `Str`/`Space`/emphasis/strong/strikeout wrapper `Span`s;
  list/quote container wrappers, other block kinds and punctuation-split inline tokens
  are approximate or unannotated, and columns count Unicode scalar values. Known limits:
  fancy lists and implicit header references are unsupported; exotic Unicode symbols are
  not transliterated by `ascii_identifiers`.
- Direct typed HTML routes (`html` input with the 17 Pandoc HTML reader modifiers, plus-wins;
  HTML→HTML fragments except smart HTML input, and JSON/native/Markdown/AsciiDoc/JATS/ICML/
  MS/Djot/Org/LaTeX outputs, no filters/citeproc/templates) use `html/reader_ast.blood`
  over the tolerant tokenizer: section/Div/heading/span attributes, auto/ascii/GFM heading IDs,
  Figures/captions, DefinitionLists, footnote Notes, full Tables (caption/colgroup `width` and
  CSS `style` widths/alignment/header rows/body head rows/padding/spans/row-head columns),
  lists/line blocks/preformatted code, inline styles/marks/`<small>`/links/math/raw,
  `<title>` metadata, comments/self-closing raw tags, `<br>` whitespace trimming,
  `epub_html_exts` epub:type footnotes/noterefs, and raw_html/native_divs/native_spans/raw_tex/
  empty_paragraphs/line_blocks/identifier/math/task-checkbox/smart/east-asian switches;
  bounded 65,536-cell tables, recursion depth 128, note refs/work 1,024/65,536, raw-TeX/math
  scan work 8,000,000, private heading-ID allocator (64 MiB precharged generated-byte cap,
  per-base suffix cursor + reserved set, direct `Fault.Format` propagation), and raw_html
  preprocessing capped at 16x input + 64 KiB with collision-free case-insensitive markers.
  `<var>`/`<samp>` map to Code with `variable`/`sample` classes, `<tt>` to Code,
  `<kbd>`/`<small>` to semantic Spans, with preformatted inline semantics and no adjacent Code
  merging. Legacy Document routes forward `smart`/`raw_html`/`raw_tex`/`native_spans`/
  `empty_paragraphs` to the legacy HTML reader (other modifiers apply on typed routes);
  ODT/DOCX, templates/filters/citeproc/Lua, standalone HTML4, TOC/numbering and plain/smart
  HTML output keep the existing Document IR reader/bridge path (which flattens rich containers).
- Typed Markdown output (`ast/markdown.blood`, `markdown/tables.blood`,
  `markdown/strict.blood`) renders typed ASTs from JSON/native/Markdown/HTML/ODT inputs
  when there are no filters, citeproc or custom templates (HTML→Markdown
  `--wrap=preserve` uses the typed Markdown writer): standalone YAML metadata,
  headings/attrs, styled inlines/citations/notes, lists, definition lists, figures/divs/raw
  blocks, pipe/grid/simple/multiline tables honoring alignment/`--columns`, `--wrap`, and
  real strict `markdown_strict` output (strict escapes, HTML fallbacks, TeX conversion),
  including bounded standalone Markdown/MarkdownStrict TOC lists. `markdown_strict` is a
  listed accepted name with a real strict writer rather than a plain Markdown alias. Table
  cells/work/line width, depth and note expansion
  are bounded (65,536 cells, 4,000,000 work units, 1,000,000-byte line cap, depth 256,
  4,096 notes) and invalid width specs/oversized tables fail cleanly with exit 64. Eligible typed plain output and template bodies use the
  typed plain renderer (with metadata/depth/options, LineBlocks, plain tables and plain-text
  TOC labels); preserved standalone-TOC/template/Lua/citeproc stage routes and fallback
  Document/plain routes still use the Document IR writers.
- Typed GFM/CommonMark/CommonMark_x output (`commonmark/x_writer.blood`, `ast/markdown.blood`,
  `markdown/tables.blood`, `commonmark/writer_options.blood`) renders typed and
  Document-bridged inputs through shared typed Markdown machinery with dialect/extension
  defaults: GFM pipe tables/footnotes/alerts/tasks/GFM math, CommonMark HTML tables and
  `[1]` notes, CommonMark_x attributes/spans/divs/definitions/scripts, raw HTML/raw-attribute
  handling and raw_html fallbacks, smart/punctuation escaping, setext headings with hard
  line breaks, alerts, emoji shortcodes, fancy lists, wikilinks, hard-break line blocks,
  HTML figure fallbacks, standalone YAML metadata where enabled, and
  `--ascii`/`--wrap`/`--columns`. GFM/CommonMark/CommonMark_x output format specs parse
  through shared `core/format_options.blood` with real toggles and exit 23 on unknown extensions.
  Standalone TOC lists (bounded typed heading traversal with Div acceptance, depth indentation,
  unicode/link/escape semantics and GFM auto-ID behavior) and templates (including `$toc$`
  placement and CommonMark_x templates) are supported; legacy Document IR writers remain for
  non-CommonMark-family paths.
- ICML output (`outputs/icml.blood`, `outputs/icml_tests.blood`) is writer-only and renders fragment or standalone
  InCopy ICML from the typed AST (direct or via one Document bridge). Coverage includes deterministic
  sorted styles/groups, XML-safe text/attributes and sanitized destinations, links/footers, lists,
  definition/line blocks, code/quotes, multi-block footnotes, tables/widths/captions, figures,
  images, raw `icml` blocks/inlines, header `unnumbered` styles, note paths and table
  head/body/foot counts, widths/captions/spans and empty-cell padding. Limits: image dimensions
  use fixed 300x200 fallback scaling units rather than reading local/remote resources, TeX math
  conversion is a bounded event-based subset (common operators/commands such as `\nmid`,
  `\prime`, `\dag`/`\ddag`, `\pounds`, spacing, nested scripts, grouped runs and link/note
  styles), custom templates are not supported, and style/link/table sizes are bounded with exit
  64 diagnostics. `--ascii` escapes non-ASCII ICML output characters as uppercase hex references
  like HTML/JATS.
- Markdown smart punctuation is enabled for `markdown` and `commonmark_x` by default and
  disabled for `gfm`, `commonmark` and `markdown-smart`. Markdown and CommonMark-family
  readers accept explicit extension toggles with real effects (see Formats), parse all specs
  through `core/format_options.blood` with plus-wins repeated-modifier semantics, and reject unknown
  or unimplemented extensions with exit `23`; `--list-extensions[=FORMAT]` prints
  implementation-oriented inventories (markdown, gfm/commonmark/commonmark_x, latex,
  opendocument and empty lists for known non-extension formats; across all 129 Pandoc 3.15
  format entries (52 input + 77 output) 68/129 match stdout+exit, 0 have an exit-only diff
  (`pdf` exits 6 with `pdf is not a recognized reader or writer format`), and 61 differ in
  extension sets (24 only omit `-east_asian_line_breaks`, 37 broader/other)). `--list-extensions=markdown`
  lists 44 toggles (31 `+`, 13 `-`) and accepts 44 spec names (`markdown_in_html_blocks` is
  listed in exact alphabetical order); Pandoc lists 74 (47 `+`, 27 `-`), so 30 names remain
  missing (16 default-enabled, 14 default-disabled). Unlisted wired default-enabled Markdown
  names have `MdAstOptions` fields but reject `+EXT` exit `23`; `implicit_header_references`
  defaults `false` vs Pandoc `true` (MMD enables it; `+EXT` rejects exit 23),
  `table_attributes` has no field and rejects its toggle, and 14 default-disabled Markdown
  names remain unimplemented; CommonMark-family readers miss 4
  Pandoc names (`east_asian_line_breaks`, `fancy_lists`, `implicit_header_references`,
  `rebase_relative_paths`). Writer-side extension specs are supported for the typed writer
  families listed under Formats; unsupported writer-side specs reject exit `23`; explicit
  JATS writer extensions reject exit `23` rather than being accepted as no-ops. Every
  advertised Markdown/CommonMark/HTML/LaTeX reader toggle has a real
  reader effect or, for CommonMark-family `raw_html`, is the explicitly documented
  preserving toggle matching Pandoc; unknown extension names reject instead of being
  silently ignored. HTML and LaTeX reader extensions are validated with real reader
  effects and truthful inventories. The GFM/CommonMark/CommonMark_x writers accept their full Pandoc extension
  inventory (read-only reader names are preserving no-ops; `--list-extensions` still reports
  the implemented reader inventories). Pandoc `--ascii` is
  implemented for HTML/JATS/ICML/DocBook,
  Markdown/GFM/CommonMark/plain, LaTeX prose and man, and deliberately leaves no-op formats
  unchanged as documented above;
  JATS writer extensions and JATS citeproc remain unsupported (no partial support advertised).
- JSON, native, ODT, direct Markdown and direct HTML interchange uses the Pandoc 3.15 typed
  AST schema (API `1.24`, all 14 block and 20 inline kinds plus 6 metadata variants), not the
  earlier custom `schema_version` format. On direct typed routes, complex documents roundtrip
  through JSON/native/ODT, Markdown and HTML build the same structure directly, and typed
  Markdown output renders the shared AST without IR flattening: `Figure`, `Div`, `DefinitionList`, `LineBlock`, all
  ordered-list styles/delimiters, `Cite`, `Note` with rich multi-block content, complete
  `Table` structures (caption, colspecs, spans, attributes), inline styles/attributes and
  metadata values. ODT preserves its documented typed subset (metadata, headings, spans,
  links, notes, lists/quotes, code blocks, full table occupancy including mixed rowspan/
  colspan cells, external image references and formula-annotation math). Legacy IR bridges
  (`ast_to_document`/`document_to_ast`) apply only when a Document-backed stage or legacy
  format is involved and remain lossy: `Div`/`Figure`/`DefinitionList`/rich tables/lists
  flatten, tables/lists use the simplified IR model, and extended fallback kinds are
  writer-dependent. Typed JSON/native/ODT inputs targeting legacy outputs parse into the
  typed AST once and use direct `ast_to_document`; legacy inputs targeting typed outputs
  bridge once with `document_to_ast`; Markdown and HTML fallback routes keep the existing
  Document reader. Tight/loose list distinction is collapsed only on the legacy IR path.
- Table conversions are capped at **65,536 cells** in direct AST HTML, `ast_to_document`,
  the HTML reader and the direct Org reader (256×256 succeeds; 257×256 exits 64). The direct Markdown reader also
  bounds table rows/columns/amplification, YAML depth, note expansions and inline/block
  nesting; the typed Markdown writer bounds table cells/work/line width and note/depth
  expansion; the direct HTML AST reader bounds table cells, depth 128 and note expansion
  work; the direct Org AST reader bounds depth (32), rectangular pipe/grid tables at 65,536
  cells with overflow-safe row×column checks (256×256 passes; 257×256 fails), and cyclic or
  over-budget macro/note expansion graphs (512 macro expansions / 256 note expansions /
  1,000,000-byte macro-expansion and note-work caps, rejecting cycles before allocation).
  MathML TeX input and Markdown footnote bodies are also capped at 65,536 bytes (over-cap
  math/note bodies fall back safely); AST/native nesting is capped at 256.
- HTML rendering includes the native rich-block subset: blockquotes, nested/task lists,
  tables with alignment/colgroup markup, horizontal rules, raw HTML blocks, footnotes,
  inline/display TeX math to native MathML with safe fallback for unsupported TeX, and
  native syntax highlighting for all 195 Pandoc 3.15 canonical languages (10 legacy
  tokenizers plus 185 table-driven languages in `apps/bpandoc/highlight/`: the original 49
  full specs and 136 compact defaults-driven `HlLangSpec` entries with a binary-searched
  canonical inventory) with Pandoc-exact case-insensitive canonical/alias lookup
  (unrecognized spellings such as `shell`, `golang`, `patch`, `tsx` fall back plain like
  Pandoc 3.15). `default` emits sourceCode token spans for code blocks and inline code;
  `idiomatic` is unhighlighted in HTML fragments and uses idiomatic output in
  LaTeX/Beamer/Reveal.js; `none` disables highlighting. All eight built-in Pandoc 3.15
  styles (`pygments`, `tango`, `espresso`, `zenburn`, `kate`, `monochrome`, `breezedark`,
  `haddock`) are accepted case-insensitively by `--syntax-highlighting` and deprecated
  `--highlight-style` (argv-order deprecation warnings and last-wins precedence preserved),
  emitting exact standalone CSS palettes for HTML/Reveal.js/Slidy/DZSlides/S5/Slideous
  (including dark `espresso`/`zenburn`/`breezedark` backgrounds) and styled LaTeX/Beamer
  `\KeywordTok`/`shadecolor` preambles derived from observable Pandoc 3.15 output (no
  Skylighting source copied); `--list-highlight-languages` lists Pandoc's exact 195
  canonical names, `--list-highlight-styles` prints Pandoc's exact eight styles, and
  `--print-highlight-style=STYLE|FILE.theme` prints Pandoc's exact JSON theme for all eight
  built-in styles and canonicalizes custom themes. Custom `.theme` JSON files are accepted
  by `--syntax-highlighting` and deprecated `--highlight-style` when the value ends in
  `.theme` (1 MiB file, JSON depth 16, 1,024 entries, strict `#RRGGBB` colors validated
  and normalized before CSS/LaTeX; missing files exit 1 and invalid themes exit 6 with
  Pandoc wording; unknown token names are ignored). Tokenization is linear-time with a 1 MiB
  highlight input cap (plain escaped fallback above it), work budget and 16 MiB rendering
  cap; unknown languages fall back plain, unknown styles reject exit 6, and
  `--syntax-definition` remains an unimplemented follow-up.
  Eligible typed-input (JSON/native/ODT/Markdown) HTML fragments use the direct AST writer
  (`ast/html.blood`) for all typed block and inline kinds rather than the flattening IR
  bridge: Div, DefinitionList, Figure, BlockQuote, LineBlock, Plain/Para, ordered/loose/task
  lists, full Tables (caption, colgroup, head/bodies/foot, colspan/rowspan, cell attributes,
  alignment and wrapping), and inline styles/links/images/spans/citations/notes/math/raw. A
  Figure whose caption text matches its image alt text emits
  `<figcaption aria-hidden="true">` like Pandoc; other captions omit the attribute.
  Eligible typed inputs route through the direct AST writer for HTML fragments (including HTML4
  fragments), standalone HTML5 with shared `html_pd_standalone_document` chrome and rich title
  blocks, and the HTML writer features below: section-divs, id-prefix for IDs/links/notes,
  semantic span tags (`mark`, `kbd`, `dfn`, `u`, `smallcaps`), nested-link spans, media
  video/audio/embed, empty paragraph omission and column Div newline handling. Standalone
  `html4`, disabled highlighting, TOC/numbering, citeproc, Lua filters and custom templates
  keep the legacy IR writer.
- ODT output is a fresh deterministic ODT 1.3 ZIP package (`mimetype` stored first). Images
  are external references only (`xlink:href`, no embedded image parts); math is stored as
  ODF formula objects with a MathML wrapper and StarMath/TeX annotation (read back from
  `%% TeX:`) rather than evaluated/layout-rendered; raw inline/block/citation metadata and
  layout outside the documented subset are dropped, and there is no embedded media, charts,
  fields, comments, tracked changes or complex page/section styling. Nested text styles merge
  into combined automatic styles (avoiding duplicate nested span wrappers), heading IDs are
  derived uniquely with bounded collision probing, and bookmark/reference anchors survive the
  typed bridge as empty Spans; anchor-free outputs (DOCX, RTF, man, RST, PDF/plain) drop them
  cleanly (no literal HTML/span text in DOCX). Direct Markdown↔ODT routes use the same typed
  pipeline (subject to the ODT subset above). ODT `--toc` / `--number-sections` are rejected
  and `--template` is unsupported.
- **Raw HTML is unsanitized.** HTML and Markdown/JSON raw-HTML runs are emitted verbatim by
  the HTML and Markdown writers (ordinary text is escaped). Do not serve or embed output
  produced from untrusted input without sanitizing it.
- HTML reading is a tolerant tokenizer rather than a full DOM/tree browser; it handles span
  attributes/semantic tags, code languages, table alignment styles/rectangular padding and
  title metadata, while skipping script/style/head/textarea/noscript/template content (the
  typed reader additionally exposes sections, Figures, DefinitionLists, Notes, full tables
  and inline semantics described above). Tables are capped at 65,536 cells; HTML output is a
  fresh HTML5 document or fragment; CSS/layout/forms/media are not preserved.
- LaTeX and reStructuredText readers/writers and the legacy Org reader/writer handle a
  structural subset of those formats; the direct typed LaTeX, RST and Org readers and the
  direct typed RST/LaTeX/Beamer writers target the documented AST-backed routes while remaining
  legacy routes stay structural. Typed RST never reads external file/URL resources
  (csv-table `:file:`/`:url:` and `.. include::` fail closed with exit 99 `File 'PATH'
  not found in resource path`; list-table file/url options are never read).
  The typed RST writer supports `--wrap`/`--columns`, `--reference-links`, standalone
  title/subtitle/docinfo metadata, `--list-tables`, multiline/empty/block/Unicode simple
  tables and spanned grid tables with bounded depth/work/notes/output and document-wide
  65,536-cell table limits, but remains a subset (not full reST). `latex+raw_tex` is
  accepted as an exact input spec and keeps RawInline/RawBlock through Document stages and
  the writers that support raw TeX rather than silently discarding it; it is not a full
  TeX/package/macro/layout engine. The RST/Org paths are likewise not full reST/Org
  implementations.
- JATS and DocBook XML readers are bounded subsets accepting only the exact `jats` and
  `docbook` input names; alias names (`jats_archiving`, `jats_publishing`,
  `jats_articleauthoring`, `docbook4`, `docbook5`) are rejected as readers. DocBook output
  is writer-only for `docbook`/`docbook4`/`docbook5` (DocBook 5 default; DocBook 4 legacy
  flavor), bounded to depth 256, 2,000,000 nodes, 4,096 notes, 64 MiB output and 65,536
  rectangular table cells; its `--wrap=preserve` equals none and it preserves Pandoc's
  documented figure/table quirks rather than full DocBook toolchain semantics. Readers never
  load external entities (predefined/numeric only), cap input at 33,554,432 bytes, depth at
  200, aggregate rectangular table cells at 65,536 and expansion work at 65,536; JATS
  citeproc and JATS writer extensions remain unsupported.
- The typed LaTeX writer routes typed/Document inputs directly for eligible LaTeX output
  (no templates/citeproc/Lua), including typed HTML and RST inputs; `--syntax-highlighting=default|idiomatic|none`
  plus all eight built-in style names (and deprecated `--no-highlight`/`--highlight-style`)
  selects `Shaded`/`Highlighting` token output with the selected style's standalone preamble,
  lstlisting output or verbatim code. Unknown styles and non-NFD
  inline-code/URL `--ascii` transformations remain outside the subset, while invalid span overlaps are safely clamped and rowspan occupancy is
  tracked per table section. `--figure-caption-position`/`--table-caption-position` cover
  typed LaTeX/Beamer figures and longtable/float/Beamer tables; legacy Document LaTeX routes
  keep their structural layout.
  Structural `latex.blood` remains the path for other stages/options.
- OpenDocument is a writer-only flat XML destination for `opendocument` targeting Pandoc's
  content-fragment/standalone `-t opendocument` output; the separate `fodt` reader/writer
  handles complete flat `office:document` XML with `.fodt` inference (metadata, automatic/master
  styles, includes and layout flags) and reuses the same body renderer. FODT uses an
  independently authored minimal original ODF 1.3 stylesheet (not Pandoc's `reference.odt` /
  `data/odt/styles.xml`), so exact byte-level `<office:styles>` CSS/metrics differ from
  Pandoc while XML structure, body content, and round-trips match; it highlights recognized
  code languages,
  honors metadata/lang/Div RTL direction, combines nested inline text properties, and supports
  custom `--template` fragments via `$body$`/`$automatic-styles$`/`$abstract$` plus `-V`
  variables (linear bounded grouping); syntax highlighting and text output enforce 64 MiB,
  1,000,000-token and per-line pre-tokenization bounds. It enforces 65,536-cell and
  1,000,000 table-work bounds rather than full ODF layout/editor compatibility.
- MediaWiki reader/writer covers the documented pure-wikitext subset with depth/4096
  headings-notes/65536 list-item-table-cell-ref-work/template bounds; the five extensions
  use shared plus-wins parsing and output modifiers are validated but ignored like Pandoc.
  Reader/writer now match Pandoc across heading `=` remainders, all 19 behavior-switch
  metadata booleans (with nowiki protection), quote-run nesting/unclosed/merge behavior,
  multiline/spaced nowiki, nested/closed templates and unclosed fallbacks, pipe-trick and
  Unicode linktrail links, Figure conversion for standalone images, nested/fail-closed
  tables with span-aware cols/rows, mid-line block-tag splitting, simple-vs-HTML lists,
  occupancy-aware table spans/attrs and HTML-attribute keyval handling. Extended non-Latin
  `ascii_identifiers` transliteration remains limited by the existing common helper table;
  templates are preserved rather than expanded, external includes/resources are not
  supported, and malformed diagnostics use generic exit 64.
- DokuWiki reader/writer covers the pure-wikitext subset with depth 256, work 2,000,000, 4,096 notes/headings, 65,536 list items/table cells and 64 MiB output; seven extensions use shared plus-wins parsing (`raw_html` affects HTML writer output, other output modifiers validated/ignored), `.dokuwiki` inference, and `--tab-stop`/`--preserve-tabs` behavior matches Pandoc. Reader/writer now cover built-in interwiki targets and labels, uppercase `<HTML>`/`<PHP>` block raw spans and lowercase inline `<html>`/`<php>` raw spans, `~~NOTOC~~`/`~~NOCACHE~~` stripping, image query width/height parsing, and Figure caption layout. General parser rules cover multiline heading boundaries, overlapping emphasis delimiter precedence, smart quote closure/apostrophes, multiline code openers and invalid bare-pipe table rejection. Remaining limits: malformed-input diagnostics use bpandoc's generic exit-64 message rather than Pandoc's detailed diagnostic, only those two macros are stripped, and the reader/writer remains a bounded pure-wikitext subset. Both upstream Muse→DokuWiki corpus cases now pass through the Muse reader.
- TikiWiki reader (reader-only) covers headings/IDs (including emoji-aware ASCII/GFM identifiers via the shared curated emoji table and shared `MdHeadingIdState` checked allocator with precharged 8 MiB generated-byte cap), paragraphs, inline formatting including `-+...+-` code, nested lists/definitions with `+` continuation, single- and multiline tables with synthetic header rows and 65,536 aggregate cells, `{CODE(...)}` blocks with Pandoc's key/value scanner, links, images, entities, `~np~` raw spans and unsupported marker diagnostics; one indexed line table and incremental inline scan state keep code/definition lookahead and multiline headings/paragraphs bounded, and block/heading/definition/code/ID buffers are precharged before growth. Four extensions use shared plus-wins parsing with `east_asian_line_breaks` accepted no-op, `tikiwiki+EXT` input validation, no `.tikiwiki`/`.tiki` inference, and `--tab-stop`/`--preserve-tabs` global tab expansion. Bounds: input 16 MiB, 65,536 lines, depth 256, work 2,000,000, 131,072 expansions/4,000,000 expanded bytes, 4,096 headings, 65,536 list items/document-wide rectangular table cells, 8 MiB generated heading-ID bytes and 16 MiB output. Remaining limits: generic exit-64 malformed diagnostics, bounded pure-wikitext subset without plugin/macro rendering, and emoji identifiers use the curated 208-entry/215-shortcode table.
- TWiki reader (reader-only) covers the bounded typed subset above: `---+` headings with auto/ascii/GFM identifiers and multiline continuation, paragraphs, inline formatting, escapes/entities/links/macros, lists, definitions, tables with header alignment and 65,536 aggregate cells, verbatim/literal/blockquote/noautolink tags and smart punctuation; five reader extensions use shared plus-wins parsing (`east_asian_line_breaks` accepted no-op, `smart` effective), `twiki+EXT` input validation, no `.twiki` inference, unknown output exit 22, and `--tab-stop`/`--preserve-tabs` global tab expansion. Bounds: input 16 MiB, 65,536 lines, depth 256, work 4,000,000, 524,288 nodes, 4,096 headings, 65,536 list items/document-wide rectangular table cells, 1,024 attributes and 16 MiB output. Remaining limits: generic exit-64 malformed diagnostics, bounded pure-wikitext subset without macro evaluation, and Pandoc's pathological long delimiter runs are not emulated.
- Muse reader/writer covers the bounded typed subset above (five extensions, `.muse` input/output inference, `--list-extensions=muse` truthful, plus-wins parsing, metadata header order, map/set note lookups with fail-closed note/metadata caps, notes/escaping/lists/tables/quotes/divs and wrapping, plus follow-up inline/block tag coverage, heading continuation, image alignment, line-block edges, next-line definitions, figure/note/table writer layouts, math conversion and link-label wrapping); table preflight validates zero-column, span, ragged-dimension and grid output-amplification caps before row/output allocation, with original limit/malformed stress tests. Limits are generic exit-64 malformed diagnostics, uncommon Unicode-grid/exotic escaping edges and unsupported rare tag corners.
- Jira reader/writer covers the bounded typed subset above (panels as Div/panelheader classes with keyvals/title, headings, rules, quotes, code/noformat, nested lists including dash bullets, pipe tables within a document-wide 65,536 aggregate rectangular cell budget across multiple/nested tables, links/images including `#anchor`/`~user-account` links and `thumbnail` classes, anchors/colors with six-digit hex normalization, markup, emoticons, escapes, hard line breaks, smart dash runs, single-line quote/noformat blocks and nested-delimiter boundaries; one validated/listed `east_asian_line_breaks` no-op extension; `.jira` inference intentionally absent matching Pandoc's warning/default-format behavior; charged linear/suffix scan work with 65,536-line precheck; writer mirrors Pandoc anchors/panels/tables/notes/escaping/raw blocks, `{~}`/`{^}` scripts, Jira-style math conversion and code-block anchors with document-wide preflight table bounds and 64 MiB output). Limits are generic exit-64 malformed diagnostics, unsupported complex TeX math escaped `$...$` fallback, and zero-column tables failing closed exit 64.
- Markua writer covers the bounded typed output-only subset above (attributes, inline markup/quotes/code/math/links/images/spans, display math, blurb/aside divs, lists/definitions/quotes/line/code/raw blocks, figures, traversal-order notes, wrapping auto/none/preserve with Unicode widths, standalone `titleblock` and `-H/-B/-A` includes, aligned pipe tables with captions/spans/`[TABLE]` fallback; one validated/listed `east_asian_line_breaks` no-op extension; `.markua` output inference and `-f markua`/inferred Markua input rejection exit 21; depth 256/work 2,000,000/65,536 expansions/4,000,000 expanded bytes/64 MiB output/document-wide 65,536 aggregate rectangular table cells/64 MiB scratch). Limits: no Markua reader, no standalone TOC/templates, generic exit-64 malformed diagnostics, malformed/overflowing spans fail closed where Pandoc clamps.
- Haddock reader/writer covers the bounded typed subset above (reader: headings/anchors, paragraphs/soft breaks, emphasis/strong/monospace with recursive code-mode markup, identifiers/modules, URL tags/Markdown links/bare URLs/images/anchors, numeric entities, math, escapes, bullet/ordered/definition lists, property/example/birdtracks/`@...@` code blocks, `@since` line annotations, grid tables with headers and 65,536 aggregate cells, and the `east_asian_line_breaks` soft-break suppression effect; writer preserves escaping/markup, headings/anchors, lists/definitions, blockquotes/divs/figures, code/raw/line blocks, rules, wrapping, notes and grid tables; `.haddock` inference absent matching Pandoc; depth 256/work 2,000,000/65,536 expansions/4,000,000 expanded bytes/16 MiB reader input/output/524,288 nodes/4,096 headings/65,536 list items/64 MiB writer output/document-wide 65,536 aggregate rectangular table cells across multiple and nested tables/64 MiB aggregate writer scratch). Limits: generic exit-64 malformed diagnostics, no standalone/template/`--ascii` effect matching Pandoc, and uncommon ragged/span/table geometry edge widths are best-effort.
- XWiki writer covers the bounded typed output-only subset above (headings/id macros, inline escaping/markup/links/images/notes, line blocks, inline/block code language selection by Pandoc's case-sensitive XWiki language class set (skipping `numberLines`/unknown classes), code/raw/math, lists/definitions, blockquotes, divs/figures, normalized rectangular tables with spans and multi-block cells; one validated/listed `east_asian_line_breaks` no-op extension; no `.xwiki` inference or reader; depth 256/work 2,000,000/65,536 expansions/4,000,000 expanded bytes/64 MiB output/document-wide 65,536 aggregate rectangular table cells across sibling and nested tables). Limits: generic exit-64 malformed diagnostics, zero-column tables emit blank lines matching Pandoc, table captions/attrs/alignment ignored like Pandoc, and standalone/wrap/columns/ascii options inert matching Pandoc.
- ZimWiki writer covers the bounded typed output-only subset above (level-scaled headers, inline markup/quotes/math/code/links/images with `''` pair escaping and autolink/`mailto:`/`?WxH` dimension rules, notes, nested lists/definitions, code/raw/line/quote/Div/Figure blocks, standalone header, aligned pipe tables with captions/spans/empty columns/ragged rows, no-head first-row duplicate headers, nested-table header flattening and nested body/sibling tables; one validated/listed `east_asian_line_breaks` no-op extension; `.zimwiki` inference absent; depth 256/work 2,000,000/65,536 expansions/4,000,000 expanded bytes/64 MiB output/document-wide 65,536 aggregate rectangular table cells with true rectangle and per-group span-bound preflight/64 MiB aggregate scratch charged before allocations/borrowed slice-cell access and tiny Copy offset cells over a bounded shared text buffer). Limits: no ZimWiki reader or custom template rendering, generic exit-64 malformed diagnostics, wrap/columns/ascii options have Pandoc's inert behavior, malformed/overflowing spans fail closed where Pandoc clamps, and uncommon ragged/multi-span edge widths are best-effort.
- Vimdoc writer covers the bounded typed output-only subset above (rulers and padded heading tags, level-3 uppercase, inline flattening/code/math/link targets/raw inline, wrapped paragraphs and line blocks with preserve soft breaks, blockquotes, nested lists/definitions, Vim `>lang` code fences, raw `vimdoc` blocks, rules, simple aligned tables with captions/multi-line cells/fallback `[TABLE]` and explicit-column-width row spacing, traversal-order footnotes and nested-note numbering, standalone template metadata/modeline/TOC, TOC indentation/numbering/truncation; one validated/listed `east_asian_line_breaks` no-op extension; no `.vim`/`.vimdoc` inference or reader; depth 256/work 2,000,000/65,536 expansions/4,000,000 expanded bytes/4,096 notes/64 MiB output/scratch/document-wide 65,536 aggregate rectangular table cells with overflow-safe preflight). Limits: output-only, no custom templates (exit 64), generic exit-64 malformed diagnostics, and east_asian_line_breaks validated/listed as a no-op.
- BBCode family writers (`bbcode`, `bbcode_fluxbb`, `bbcode_hubzilla`, `bbcode_phpbb`, `bbcode_steam`, `bbcode_xenforo`) share the bounded typed output-only engine above: dialect tags/levels, inline markup/links/email/images, Unicode punctuation normalization, hidden nested-note numbering/footers, lists/definitions/quotes/figures/divs/line-block/raw handling, table captions/spans/placeholders/invalid-cell drops, FluxBB/phpBB `(TABLE)` placeholders and Steam image drops; one validated/listed `east_asian_line_breaks` no-op per dialect; `.bbcode*` inference absent; depth 256/work 2,000,000/64 MiB pre-growth output and temporary bytes/overflow-safe document-wide 65,536 aggregate rectangular table cells/65,536 raw cells and span bounds. Limits: no reader or custom template rendering, generic exit-64 malformed diagnostics, fail-closed oversized spans, and `--wrap`/`--columns`/`--ascii` inert like Pandoc.
- FB2 reader/writer covers the bounded FictionBook 2 subset above: the typed reader
  (metadata/sections/titles/subtitles/paragraphs/empty lines/epigraphs/cites/poems/stanzas/
  verses/annotations/inline markup/notes/poem dates and nested-note links, namespaces,
  bounded internal DTD entities with no external loading, ignored tables under a 65,536-cell
  cap) and writer (metadata/sections, inline markup/escaping/links/images, flat lists/
  definitions/quotes/code/figures/tables with captions/alignment/spans, metadata-title and
  annotation image handling, traversal-order notes and nested-note links, bounded raw `fb2`
  XML normalization); one validated/listed `east_asian_line_breaks` no-op extension and
  `.fb2` input/output inference; depth 256/work 2,000,000/notes 4,096/64 MiB output/16 MiB
  raw XML/document-wide 65,536 aggregate table cells across multiple/nested tables. Limits:
  no implicit image file/network access, XML diagnostics after `Invalid XML:` are
  bpandoc-style, generic exit-64 malformed diagnostics, no custom templates.
- TEI writer covers the bounded output-only TEI Simple XML subset above (standalone/fragment
  metadata/header/footer includes, normalized section divs, inline/block/note/image/math/
  figure/raw rendering, XML escaping, display-width wrapping, curated canonical code-block
  language names, spanned rectangular tables; one validated/listed `east_asian_line_breaks` no-op
  extension and `.tei` output inference only; depth 256/work 2,000,000/64 MiB pre-growth
  output/document-wide 65,536 aggregate table cells). Limits: output-only input rejection
  exit 21, generic exit-64 malformed diagnostics, custom templates rejected exit 64, and
  overlapping/malformed span edge placements are best-effort.
- POD reader covers the bounded typed subset above (16 MiB input, 131,072 lines, depth 256, 4,000,000 work, 131,072 expansions/4,000,000 expanded bytes, 64 MiB pre-charged output, 500,000 nodes, 4,096 headings, 65,536 list items; `:fmt` POD-parsed `=begin`/`=for` regions, quoted manual sections, C code whitespace rules and empty-prefix leading-space collapse; `.pod` input inference only, `pod±east_asian_line_breaks` accepted/listed but inert like Pandoc, no POD writer). Malformed-input diagnostics use bpandoc's generic exit-64 message; Document-backed legacy POD outputs (e.g. plain without TOC, html4 standalone) use default tab preprocessing / legacy raw-block normalization; shared HTML/Markdown writer residuals (control-character escaping, Markdown raw trailing newlines, empty-heading leading Space and edge manual-link layout) can differ from Pandoc while JSON/native AST matches.
- mdoc is a bounded typed reader only (1 MB text, depth 64, work 400,000, 256×10,000/65,536 table limits; byte-only, no file/network IO or `.so`/`.mso`). General plain LineBlock preservation flows through the shared AST-to-Document bridge marker and plain writer for all inputs; mdoc-to-Djot remains unsupported and `mdoc-Bl-column.md#1` is the known reader+writer mismatch. Unfilled display tabs use fixed 4-column stops; macro definitions/conditionals/tbl/eqn are not processed.
- HTML/Markdown edge limits: legacy Document HTML→HTML routes keep prior semantic span behavior; standalone HTML4, TOC/numbering, custom-template, citeproc and Lua HTML paths stay on the legacy IR writer (highlight modes and deprecated aliases work on both typed and legacy HTML routes); `--reference-location` on this legacy HTML/Markdown edge route, slide-output options remain unsupported; owned Markdown list/definition tightness, table-caption/grid-caption and extension gaps remain.
- RTF has a native typed reader and typed AST writer (with a bounded Document adapter for the
  legacy entry point): nested/mixed lists and list tables, tables, blockquotes, definitions,
  headings, code/quotes/notes/links/math/formatting, Unicode escaping, `{\info}` metadata,
  font-table monospace code, footnotes, stylesheet outline levels and standalone
  metadata/`-V`/`-H/-B/-A` includes match Pandoc 3.15 differential probes; malformed/unclosed
  braces and truncated `\bin` reject, with depth/work/output/65,536-table bounds. The man reader
  is structural with bounded `.TH` metadata and cross-file state (definitions, metadata,
  heading IDs and open block containers; per-source `--file-scope` resets and prefixes); rich
  `.TH` metadata in standalone man output flattens to plain text in the native writer. The native
  typed man writer renders Pandoc-compatible roff layout for sections/lists/definitions/tbl
  tables/escaping/standalone variables with bounded traversal and 65,536-cell tables, including
  ordered list styles/delimiters, underline/scripts, man-only raw content, figure captions and
  standalone author sections. The man reader covers `.MR`, formatted link labels, `\\[uXXXX]`
  glyphs, `tbl` width/span tokens and `T{` multi-line cells; the mdoc reader covers `.Rs`, `.Ex`/`.Rv`,
  `.St`, `.Sx`, `.Sm` and all tag-family `Bl` list modes; the ms writer covers standalone abstract
  and inline-math prelude. JSON-fed and typed Markdown grid-table block-cell man writer output match
  Pandoc 3.15, including `man-writer-table-cells.md#1`. Exotic groff escapes outside the man subset
  and residual RTF edge inputs outside the tested Pandoc subset remain limits. Reveal.js standalone `--toc`/`--toc-title` and
  `--number-sections` are not implemented, definition-list Markdown blank-line gaps remain,
  and `--syntax-highlighting=idiomatic` gives unhighlighted HTML, `lstlisting` LaTeX/Beamer
  and highlight.js Reveal.js output (default uses native token spans; `none` disables
  highlighting); template partials/includes remain unsupported. Typst has a bounded
  safe reader (static markup plus restricted expression subset) and typed writer; external
  includes/imports/readers/plugins/eval/imperative code and filesystem/network access are
  rejected, input is capped at 16 MB/depth 64/work 8,000,000/512 expansions and output
  extension specs/custom templates remain unsupported. Its table/figure/math subset leaves
  unsupported constructs to explicit errors/fallbacks rather than full Typst layout fidelity.
  Texinfo is likewise writer-only (no Texinfo input, extension specs or custom templates) with its
  documented table/numbering/escaping subset, block-aware table cells, group-local span grids,
  width-marker joining/trimming, zero-column/empty-header rows, note/heading newline trimming and
  BSD-noticed standalone chrome; writer-only `-V` custom standalone variables and `--toc`
  `@contents` insertion remain unwired.
- DOCX output is a fresh minimal package via `pkg/docx` (typed AST inputs use the direct
  `ast_docx` mapper with native bounded tables, headers, alignment, spans and nested cell
  blocks; Document inputs keep the minimal IR mapper and legacy DOCX input flattens tables to
  readable paragraphs); EPUB output is a fresh
  deterministic one-chapter EPUB 3 archive rendered from the typed AST through the shared
  HTML/XHTML renderer (rich structural markup, notes, tables, math and local anchors survive,
  while raw HTML is escaped as text); neither preserves existing container layout, styles,
  headers/footers, comments, equations/macros or embedded media.
- XLSX uses the typed AST reader (`office/xlsx.blood`, `TypedReader.Xlsx`) on typed routes:
  sheet headers, tables, styles/dates, merges, numeric formatting and strict bounds, while
  formulas are not evaluated and charts/media/hyperlinks are ignored; Document-backed
  stages keep the legacy flattened-paragraph reader. PPTX uses the typed AST reader
  (`parse_pptx_ast`) matching Pandoc 3.15 observable output: slide ordering and `slide-N`
  level-2 headings, master/layout bullet styles, nested lists, `Strong`/`Emph`/superscript
  and line breaks, hyperlinks, OMML math subset, tables with spans and plain cells,
  speaker notes as `Div.notes`, images with `descr` alt text when media parts exist, and
  `mc:AlternateContent` selection; charts, animations, comments and core metadata are
  ignored like Pandoc.
  PPTX output is an original minimal PresentationML
  writer built from scratch (no Pandoc `data/pptx` bytes): it supports metadata/title and
  content slides, `--slide-level`, layouts, lists/definitions/quotes/code/line blocks,
  span-aware tables, columns, safe external hyperlinks, speaker notes and endnote slides,
  with depth/work/slide/link/note/64 MiB-part/65,536-cell bounds; `--reference-doc`,
  `--incremental` overlays, embedded image bytes and OMML math are unsupported v1 limits
  (images fall back to alt/caption text, math to a plain TeX text run, raw blocks/inlines
  are dropped safely).
- CSV/TSV are typed table readers without writers: CSV/TSV fields become a Pandoc-style AST
  table with default alignments/widths rather than row paragraphs. CSV uses BOM/CR filtering,
  CSV quoting/unescaping and documented whitespace rules; TSV is tab-delimited with literal
  quotes/backslashes. Both bound rectangular cells/fields, reject malformed input at exit 64,
  require valid UTF-8 (Pandoc warns and falls back to latin1), and do not infer writes from
  `.csv`/`.tsv` outputs. RST table output handles the bounded simple/grid cell shapes
  (including multiline, empty and Unicode-width cells) through the typed writer; rare
  all-empty/single-row colspan layout quirks remain.

### Native citeproc / bibliography subset

`-C` / `--citeproc` runs a native typed citeproc pipeline over shared AST metadata
references and explicit `--bibliography=FILE` (or `--bibliography FILE`) files. Bibliography
format detection is case-insensitive by path suffix: `.ris` uses the canonical RIS reader,
`.json` uses CSL JSON, `.yaml`/`.yml` uses bounded CSL YAML, and all other paths
(including `.bib`/`.bibtex`, extensionless paths and unknown suffixes such as `.xml`
through the legacy BibTeX fallback) use BibTeX/BibLaTeX; both CLI and metadata
`bibliography:` paths share these readers and key-ordered first-definition deduplication. Supported typed readers are
JSON, native, Markdown (including explicit `markdown-smart`), GFM, CommonMark, CommonMark_x,
RST, Org, LaTeX, HTML, Typst, DOCX, JATS, DocBook, AsciiDoc, CSL JSON, BibTeX, BibLaTeX, RIS
and EndNote XML. The unified `ConversionPlan` route `.TypedCiteproc` applies multi-input
merges, heading shifts, CLI metadata, tab options and exact `-L`/`-C` filter order on the
typed AST (Lua filters run over the typed AST, carrying `Cite` nodes through).

Typed outputs cover plain, Markdown (citations disabled), GFM/CommonMark/CommonMark_x
(citations flattened to rendered text), Org, HTML/HTML4/HTML5 fragments and standalone
without TOC/numbering, no-flag LaTeX/Beamer, Typst, RST, AsciiDoc, DocBook/DocBook4/DocBook5,
JATS family, native, JSON, DOCX, EPUB and ODT/OpenDocument; HTML5 bibliography entries carry
`role="doc-biblioref"` reference links, LaTeX/Beamer emit the CSL preamble/bibliography
environment, and Typst receives processed citation inlines with Pandoc escaping. CLI
`--bibliography`/`--csl` values are injected as metadata after processing for JSON/native
parity. Routes outside this typed matrix (for example custom templates, HTML TOC/numbering,
or legacy readers) keep the Document citeproc stage with its HTML/plain subset and still
reject explicit `--csl` with exit 64; external `--natbib`/`--biblatex` LaTeX citation mode
remains separate and typed-direct.

Supported source forms include explicit BibTeX/RIS metadata references, BibTeX/BibLaTeX
files (`@string`/`@comment`/`@preamble`, nested braces, TeX accents, sentence casing,
authors/editors/translators, page ranges, journaltitle/date/location/subtitle/maintitle and
online/thesis/report/inreference/dataset/software/institution kinds), CSL JSON and CSL YAML
files (including date-parts, name arrays, identifiers, container-title, publisher place,
edition, accessed, title-short and nocase marker support), and RIS files (RIS bibliography
sources include all their records like Pandoc's RIS reader nocite behavior, while BibTeX
sources stay citation-driven). Supported citation syntax includes bracketed, narrative and
multiple citations, rich prefixes/suffixes, brace-delimited and integrated locators (labels,
ranges, escaped brackets, suffix splitting, ibid/subsequent positions and abbreviation NBSPs),
`link-citations`, `suppress-bibliography`, `nocite`, `reference-section-title`, explicit
`references` placeholder Divs, missing-key warnings and fallback markers, author/year suffix
disambiguation, author grouping, stable key-precomputed sorting with bounded Latin-script
collation (common precomposed diacritics and combining marks U+0300-U+036F, Spanish `ñ`,
French backward secondary, and collision-free full-codepoint fallback weights for other
Unicode characters), CSL display block/left-margin/right-inline/indent spans and
lowercase-name `nocase` spans. Pandoc-style output covers the default Chicago author-date
subset and the bounded local CSL interpreter (in-text author-date/numeric and note classes;
`layout`/`choose`/`group`/`macro`/`names`/`name`/`name-part`/`label`/`date`/`number`/
`text`; font/display/vertical formatting; substitute, et-al and delimiter options including
`et-al-use-last` and `delimiter-precedes-last=after-inverted-name`; title/sentence/capitalize/
lowercase/uppercase case changes with BibTeX brace nocase protection; quote terms and inline
locale overrides; date text/numeric/localized and ranges; number roman/ordinal/long-ordinal
1-10/ranges; citation collapse, year and year-suffix disambiguation; bibliography
second-field-align/hanging-indent/spacing options; English (US/GB), German, French and Spanish
term/month tables). Shared budgets bound work (2,000,000), expanded bytes (8,000,000), inlines
(500,000), blocks (200,000), entries (4,096) and AST/metadata depth before cloning or growth;
sort keys are precomputed once per entry/sort field and charged before growth, with bounded
live sort scratch (6,000,000 bytes) and total sort scan/preparation work (64,000,000
units) tracked separately from expanded output accounting, with compact ordered collation
keys and exact per-field/per-key comparison charges; over-budget, cyclic or malformed
metadata/style inputs fail cleanly (macro recursion cycles report exit 64). A custom `csl`
metadata style or `--csl=FILE` selects the bounded local CSL XML interpreter; remote style
URLs and EndNote XML/`.xml` bibliography auto-detection are not supported (unknown suffixes
fall back to BibTeX rather than Pandoc's undetermined-format error). `--citation-abbreviations=FILE` loads a bounded local JSON
(Pandoc 3.15 `default` schema: <=4 MiB, <=65,536 entries, depth 16, NUL-safe local no-follow
read, missing exit 99, malformed schema/JSON exit 24 `CiteprocParseError`) only when citeproc
is active and supplies CSL `form="short"` abbreviations across variables (including the
case-insensitive `number` table). Not supported: the full
Unicode/CSL locale catalog or locale fallback chain, arbitrary CSL 1.0.2/CSL-M features
beyond the documented subset, metadata `citation-abbreviations`,
dependent/remote style fetching, full Unicode collation, arbitrary brace nesting beyond the
documented nocase markers, or CSL JSON citation input. Independent `-f/-t bibtex`, `biblatex` and `csljson` bibliography
conversion, plus input-only `-f ris`/`-f endnotexml`, is described in
[Formats](#formats) and does not run CSL citation formatting.

### External LaTeX citation modes (`--natbib` / `--biblatex`)

`--natbib` and `--biblatex` select one `LatexCiteMode` (`Off`, `Natbib`, `Biblatex`)
with last-flag-wins semantics (no argument; attached `=true`/`=false` exits 6). They apply to
`-t latex` typed/Document-eligible conversions: citations render as natbib
(`\citep`/`\citet`/... with optional pre/post notes, locator prefixes and language-aware
formats) or biblatex (`\autocite`/`\textcite`/... with multi-cites, locator wrapping and
language-aware formats), including grouping/collapsing and rich citation suffixes. Standalone
mode emits natbib `\usepackage[...]{natbib}`, `\bibliographystyle{...}`, `\bibliography{...}`,
or biblatex `\usepackage[...]{biblatex}`, `\addbibresource{...}`, `\printbibliography`,
plus `\nocite` from metadata/CLI; YAML metadata `natbib`/`biblatex`, `bibliography`,
`nocite`, `natbiboptions`, `biblatexoptions`, `biblio-style`, `biblio-title` and `lang` are
honored, and CLI `--bibliography` entries are appended as bibliography metadata for external
LaTeX citations. Both flags may appear with `--citeproc`: the external citation mode takes
precedence for LaTeX output (matching Pandoc's ordering and keeping the typed direct route
instead of native citeproc processing). Limits: Beamer output and custom `--template` routes do
not honor `--natbib`/`--biblatex` (citations stay literal there), and these modes do not run
CSL formatting; `--citeproc` remains the separate typed citeproc pipeline described above.

### External JSON filters (`-F` / `--filter`)

`-F PROGRAM` / `--filter=PROGRAM` runs external Pandoc JSON filters through the granular
`std.sys.Process` layer directly (never `/bin/sh` and never `pandoc` itself). A path containing
`/` is resolved and checked directly; a bare name is searched through explicit absolute
`PATH` entries only (no implicit `cwd` fallback). The program receives the target writer base
name as `argv[1]` (`html5` stays `html5`, `markdown+smart` becomes `markdown`, `pdf` becomes
`latex`), the canonical compact Pandoc `[1,24]` JSON AST on stdin without a trailing newline,
and its stdout is parsed through the same bounded `parse_ast` decoder before continuing. The
filter's stderr is forwarded before status/parse diagnostics. `-F`, `-L` and `-C` stages execute
strictly in argv order, including on the typed AST routes.

Errors use Pandoc's exit `83` and diagnostic shape `Error running filter 'PROGRAM':\nDETAIL`
(missing/non-executable program, non-zero exit status, signal status, malformed or non-Pandoc
JSON, timeout/limit). Diagnostics cover missing `PROGRAM` arguments (exit 6, short and long
forms), `--fil` ambiguity with `--file-scope`, `--filt` unique prefix resolution, help text and
bash/zsh/fish `FILE` completions.

Limits and known differences: at most 64 filter stages, 64 MiB serialized JSON per direction
(checked before send and after captured stdout), a 300 s per-invocation timeout, and existing
`parse_ast` depth/shape bounds; embedded NUL bytes in program/arguments are rejected. The
child inherits the process environment (Blood strips its profiling channel), but
`PANDOC_VERSION` and `PANDOC_READER_OPTIONS` are not injected; bare-name resolution never
searches `cwd`; filter output JSON must use API `[1,24]` (older API versions are rejected rather
than upgraded); non-executable programs report `Could not find executable PROGRAM` rather than
probing script interpreter names/extensions. `--sandbox` remains a tool-level ipynb resource
policy and still permits explicit filter programs.

### Native Lua filter subset

`-L SCRIPTPATH` / `--lua-filter=SCRIPTPATH` runs local filter files through a native Blood Lua
parser and evaluator (`lua/parser.blood`, `lua/eval.blood`, `lua/pattern.blood`,
`lua/filter.blood`). Filters are read only from explicit CLI arguments (repeatable, applied in
CLI order with `--citeproc`), are never discovered from document metadata or default paths,
and no external Lua interpreter or Pandoc binary is invoked. Missing filters exit `83` with
Pandoc's diagnostic:

```text
Error running filter 'missing.lua':
cannot open missing.lua: No such file or directory
```

For typed-input/typed-output invocations without templates, citeproc, unsupported writer
options or legacy gates, Lua filters run directly on the canonical typed Pandoc API `[1,24]`
`AstDocument`/`AstArena` (not a flattened IR): all inline/block/meta nodes, citations, table
cells/captions/head/bodies/foot, figure captions, definition lists and line blocks are exposed
and preserved. Other Document-backed routes (custom templates, legacy writers, TOC/numbering
or legacy HTML4) apply filters through the existing `Document` bridge with the same engine;
metadata/inline traversal still follows Pandoc typewise semantics.

Supported Lua 5.4 subset:

- values: `nil`, booleans, integer/float numbers (Lua `%.14g` float formatting), strings
  (quoted escapes, decimal/hex/`\z` escapes, `[[...]]`/`[=[...]=]` long brackets), tables,
  closures with shared mutable upvalues, user functions, builtins and Pandoc AST userdata;
- statements: global/local variables, multiple assignment, recursion, `function` definitions
  (including dotted names and `:` methods), `if/elseif/else`, `while`, `repeat ... until`,
  numeric `for`, generic `for ... in ipairs(t)`/`pairs(t)`/`next`/custom iterators, `return`
  (multiple values), `break`, `do ... end`, `--`/`--[[...]]`/`--[=[...]=]` comments;
- expressions: arithmetic/precedence including `//`, `%`, `^`, comparisons/logical operators,
  bitwise `&`/`|`/`~`/`<<`/`>>`/unary `~`, `..` concatenation, `#` length, field/index
  access, function calls, colon method syntax, varargs `...`, table/function literals;
- safe standard library: `ipairs`, `pairs`, `next`, `type`, `tostring`, `tonumber`,
  `select`, `unpack`/`table.unpack`, `assert`, `error`, `pcall`, `xpcall`, `rawget`,
  `rawset`, `rawequal`, `rawlen`; `string.len/sub/byte/char/lower/upper/rep/reverse/format`
  (`%s/%d/%i/%u/%o/%x/%X/%c/%f/%e/%g/%q/%%`, flags/width/precision) and bounded Lua-pattern
  `find`/`match`/`gmatch`/`gsub` (plain `find`, sets/classes/anchors/quantifiers/captures/
  backrefs/`%b`/`%f`, string/table/function replacements, explicit step budget);
  `table.insert/remove/concat/sort/move/pack/unpack` (custom comparator bounded);
  `math.abs/floor/ceil/min/max/sqrt/fmod/huge/pi/tointeger/type`;
  `pandoc.List` `new`/`insert`/`remove`/`extend`/`filter`/`map`/`find`/`find_if`/`includes`/
  `clone`/`sort`/`concat` plus `..` concatenation and `#`; safe `print` and
  `io.stderr:write`/`io.stdout:write` only (no file open/read/popen/process/network).

Supported Pandoc filter behavior:

- global functions or a returned module table (or a list of filter tables applied in order)
  for `Pandoc`, `Meta`, `Inlines`, `Blocks`, `Inline`, `Block` and every specific inline/block
  tag; specific tag wins over generic `Inline`/`Block`; typewise default phases are
  `Inline -> Inlines -> Block -> Blocks -> Meta -> Pandoc`; `traverse = 'topdown'` applies
  callbacks before children and honors a second return `false` to prune children;
- returning `nil` leaves the element unchanged (mutations are discarded, matching Pandoc);
  returning an element replaces it; returning a table splices elements (empty table deletes);
  typewise/topdown list callbacks may replace `Inlines`/`Blocks` lists;
- all standard constructors and fields: `Str`, `Emph`, `Underline`, `Strong`, `Strikeout`,
  `Superscript`, `Subscript`, `SmallCaps`, `Quoted`, `Cite`, `Citation`, `Code`, `Space`,
  `SoftBreak`, `LineBreak`, `Math`, `RawInline`, `Link`, `Image`, `Note`, `Span`, `Plain`,
  `Para`, `LineBlock`, `CodeBlock`, `RawBlock`, `BlockQuote`, `OrderedList`, `BulletList`,
  `DefinitionList`, `Header`, `HorizontalRule`, `Table` (+ `Caption`, `TableHead`,
  `TableBody`, `TableFoot`, `Row`, `Cell`), `Figure`, `Div`, `Attr`, `ListAttributes`,
  `Pandoc`, `Meta`/`MetaMap`/`MetaList`/`MetaBool`/`MetaString`/`MetaInlines`/`MetaBlocks`;
  element `.t`/`.tag`, `.clone()`, `.walk(filter)`, `Attr` shortcuts `.identifier`/
  `.classes`/`.attributes` (and `.attr`), `Image.src`, `OrderedList.listAttributes`/
  `start`/`style`/`delimiter`, metadata tables, and read/write validation;
- globals `FORMAT`, `PANDOC_VERSION` (`3.15`), `PANDOC_API_VERSION` (`1.24`),
  `PANDOC_WRITER_OPTIONS` safe read-only subset (`columns`, `tab_stop`, `wrap_text`,
  `toc_depth`, `dpi`, `slide_level`, `reference_location`, `number_sections`, `section_divs`)
  and `PANDOC_STATE` (`verbosity`, `input_files`, `output_file`);
- helpers `pandoc.utils.stringify`, `type`, `equals`, `normalize_date`,
  `blocks_to_inlines`, `make_sections`, `Version`; UTF-8-aware `pandoc.text.lower/upper/
  len/sub/reverse`; `pandoc.walk_block(block, filter)` and
  `pandoc.walk_inline(inline, filter)` (children only, root callback excluded like Pandoc);
  traversal includes metadata, table cells/captions, figure captions, definition lists,
  line blocks, notes and citations.

Safety and bounds: no `os`, `io.open`/`popen`/`read`, `debug`, `package`, `require`,
`dofile`, `loadfile`, `load`, `collectgarbage`, `pandoc.pipe`, `pandoc.mediabag` or
`pandoc.system` filesystem/process/env/network access; attempts fail cleanly with exit `83`
and an explicit unsupported-feature diagnostic. Budgets: 5,000,000 interpreter steps, 500,000
iterations per loop/generic-for, call depth 64, Lua parser nesting 128, AST/value traversal
depth 128, 65,536 table fields, 16 MiB string/concat/rep/format growth, 8 MiB stdout/stderr,
300,000 Lua-pattern steps (backtracking bounded, no ReDoS hangs), 1,000,000 sort comparisons,
200,000 unpack elements and 500,000 AST nodes; syntax/runtime/limit failures exit `83` with
`Error running filter 'FILE': ...`. Known limits: no `goto`, metatables/getmetatable/
setmetatable, coroutines, arbitrary module loading, `-F` external filters or default filter
discovery; `pandoc.utils.sha1` and full Lua 5.4 library/Unicode semantics are not provided;
invalid UTF-8 bytes created with `string.char` are stored lossily; `pcall`/`xpcall` error
strings omit file/line prefixes; legacy Document-backed routes do not preserve constructs
outside the Document bridge. Unsupported Lua/filter features fail clearly rather than
running unsandboxed code.
### PDF restrictions

The typed-AST PDF writer (`render_ast_pdf` through `TypedWriter.Pdf`) emits deterministic
classic-xref PDF 1.7 with standard Type1 fonts (Helvetica family and Courier, `/WinAnsiEncoding`
declared for a printable-ASCII glyph subset). It maps `/Info` metadata (title, author, subject,
keywords, ISO `CreationDate`) and page-1 centered title blocks; H1-H6 headings; wrapped,
paginated paragraphs; nested bullet/ordered (decimal/alpha/roman, custom start, delimiters) and
definition lists; blockquotes; line blocks; shaded Courier code blocks; horizontal rules;
recursive Divs and Figure/Table captions; tables with header shading, alignment, grid lines,
cell wrapping and clean colspan/rowspan grid flattening; and rich inlines (bold/italic/
bold-italic, underline, strikeout, super/subscript, smallcaps, code, quotes, citation text,
spans, plain-TeX math text, superscript note markers with endnotes, image alt-text placeholders
and safely dropped raw inline/block content). Only safe `http://`, `https://` and `mailto:`
links become URI link annotations; unsafe schemes such as `javascript:`, `file:` and `data:`
render as plain text and never emit `/URI` entries. Text is transliterated to printable ASCII
for the Type1/WinAnsi subset: smart punctuation, symbols and Latin-1/Latin Extended-A accents
fold to readable ASCII (for example em dash to `--`, ellipsis to `...`, café to `cafe`) and
unrepresentable CJK/emoji/other scalars become `?`; control characters are dropped or
whitespace-normalized. Limits: fonts are the Type1/WinAnsi subset only (no embedded TrueType or
CJK fonts), images are alt-text placeholders only (no image bytes, local file reads or
network fetches), math is a plain TeX text run, and there is no TeX layout engine or typesetting
fidelity. Bounds fail closed with exit 64: depth 256, work 2,000,000, 4,096 pages, 4,096 notes,
4,096 link annotations, 64 MiB pre-growth text/output, and a document-wide overflow-safe 65,536
aggregate rectangular table-cell limit (including nested tables/captions).

The legacy Document-backed `render_pdf` entry used by Document-only routes still accepts
**printable ASCII only** (`0x20`..`0x7E`) and rejects other bytes with
`PDF output supports printable ASCII characters (0x20-0x7E) only`, emitting v1 structure
markers so headings, paragraphs, flat lists and bold/italic recover on re-read. `-f pdf`
remains a non-Pandoc input: v1 owned PDFs recover structure markers, v2 owned PDFs and other
ASCII PDFs use bounded raw text extraction as generic plain-text paragraphs (one per extracted
line); non-ASCII/control extraction, scanned/image-only pages, unsupported stream filters and
encryption fail. Forms, encryption, vector graphics and visual layout of input PDFs are not
preserved, and PDF output is not a Pandoc PDF-engine wrapper.

## Fixture-based Pandoc 3.15 oracle harness

`test/compat_tests.blood` is a native Blood differential harness with an embedded 88-case
fixture corpus. For each case it runs the built bpandoc binary and an upstream Pandoc 3.15
binary in separate fresh temporary workspaces with identical argv, stdin bytes, fixture files
and environment, then compares exit status, exact stdout bytes and output-file bytes/presence.
stderr is recorded for diagnosis only. The corpus covers CLI semantics, extension inference,
Markdown/HTML/JSON/plain fixtures, breadth formats, and error/exit-code cases; its oracle
self-check runs Pandoc against itself to validate fixture determinism.

```sh
BPANDOC_COMPAT_TOOL=/path/to/bpandoc \
BPANDOC_COMPAT_ORACLE=/path/to/pandoc-3.15 \
BPANDOC_COMPAT_REPORT=/tmp/bpandoc-report.tsv \
  blood --db /tmp/bpandoc-compat-db test apps/bpandoc/test/compat_tests.blood --show-output
```

`BPANDOC_COMPAT_FILTER` narrows cases by id or category; see `test/README.md` for details.
The harness is a differential test over its fixture corpus, not a claim of full Pandoc parity:
cases outside the native subset (general Lua/filter features beyond the documented subset,
general CSL styles/bibliographies, templates, PDF engines, unsupported formats/AST nodes and
options) remain outside this implementation and must not be reported as supported.

`test/cli_differential_tests.blood` is a separate **opt-in** 166-case synthetic CLI differential
harness (`BPANDOC_CLI_TOOL`/`BPANDOC_CLI_ORACLE`/`BPANDOC_CLI_REPORT`/`BPANDOC_CLI_FILTER`):
166/166 oracle self-check exact; prefix-only stderr normalization (line-leading `bpandoc: `/`pandoc: `
and exact help-hint lines) with raw `STDERR_RAW` recorded separately. At `196692421e`:
157/166 passed / 9 mismatched (`inventory-help` plus 8 `--list-extensions` cases; the three
list-order cases `inventory-list-input`/`inventory-list-output`/`inventory-list-before-help`
are fixed from `f64dd153fd` and pass). Separate 12-case include CLI differential passes 12/12.

`test/upstream_tests.blood` is an **opt-in** runner over upstream Pandoc 3.15's own
`test/command` suite (fetch the 3.15 tag's `test/command` outside the repo and set
`BPANDOC_UPSTREAM_COMMAND_DIR` plus the explicit binary/report env vars; see
`test/README.md`). The `-t native` output group is additionally opt-in via
`BPANDOC_UPSTREAM_ENABLE_NATIVE=1` (off by default; native input format remains excluded).
Latest recorded gate at release binary `79ec733a2fc54c8b37bc07ef2399c6d05ea026d4c4d4e75dde7758157cf5d4fd` (Blood v0.0.22,
19,723,404 bytes): load/check clean, lint 0 errors, 0 warnings (77 advice),
`tools/kaizen-check --strict` exit 0 (0 hard; existing `std` 52-file breadth warning), targeted
app/package `--all-reaching` tests **2,274/2,274**, skill-drift tests **23/23**, and 8/8 synthetic
checks on the release binary verifying all seven previously observed
text/HTML/LaTeX/ConTeXt/citeproc fidelity diffs (combined rich Markdown and multi-citation BibTeX
fixtures). Embedded 88-case compat harness: **88/88** at the gate (0 mismatches; format lists
byte-identical to Pandoc 3.15); separate 19-case include compat differential **19/19**. Original
upstream set (native+extended on): **2049 parsed blocks, 1824 eligible, 225 excluded, 1821
passed / 3 mismatched** (baseline 512 = 512/0, native 512 = 512/0, extended 800 = 797/3;
mismatches `completion.md#1/#2/#3` only; `non_exact_pass=0`). Extended summary: all 800/800
rows `known=supported` (797 pass / 3 mismatch; `reader=0`, `writer=0`, `option=0`,
`reader+writer=0`). Controlled group on (native+extended+controlled): **2049 parsed blocks, 1985
eligible, 64 excluded, 1982 passed / 3 mismatched** (same three mismatch IDs; original 1824 rows
unchanged 1821/3, 161 controlled cases all pass 161/161; `non_exact_pass=0`). Supplemental CLI
differential: **157/166** (9 mismatches: `inventory-help` + 8 `--list-extensions` cases;
include CLI **12/12**, cli-self **166/166**). Staging remains bounded to <=16 resources/16 path
segments, <=1,000,000 bytes/file, <=4,000,000 bytes total, non-symlink regular files under
`command/` and no traversal/unsafe includes; harness-only for the trusted pinned corpus; oracle
receives Pandoc's `--sandbox` flag (tool-level sandboxing, not OS isolation). Exclusions are
neither passes nor failures; safe runner policy excludes shell syntax, filters,
citeproc/bibliography, file options/arguments and include directives; see `PARITY.md`.
(Detailed item-by-item historical proof snapshots follow below for earlier release binaries.)

### Quiet-host benchmark (`196692421e`, Blood `v0.0.20`)

On an Apple M5 Max (18 cores, 64 GiB RAM, macOS 27.2.1), 15 ABBA rounds (30 samples/tool,
3 warmups), `bpandoc-release` (`196692421e`, 19.57 MB) vs Pandoc 3.15 (204.99 MB):
**5.91×–15.97× faster** across all 19 directly comparable workloads (plus 7.28 ms native PDF
where Pandoc exits 47 without `pdflatex`), **10.53–27.20 MiB** peak RSS vs Pandoc's
**121.94–157.27 MiB**, byte-deterministic outputs (including DOCX/EPUB3/PDF). Offline Rust
crates: `md2docx 0.1.0` essentially tied on 51 KB MD→DOCX (`7.519 ms` vs `7.598 ms`, 1.01×);
`pulldown-cmark 0.13.5` (CommonMark-only, no Pandoc extensions/heading IDs/highlighting)
1.36×–5.81× faster (`2.33–4.20 ms` vs `3.18–24.42 ms`). These timings are from the prior
`196692421e` `v0.0.20` quiet-host benchmark (no new timings were measured for the `v0.0.22`
release binary). The seven previously observed text/HTML/LaTeX/ConTeXt/citeproc differences:
Python f-string/`__init__` highlighting, standalone HTML `lang`/`xml:lang`, LaTeX `longtable`
preamble, ConTeXt heading wrap, HTML→MD fenced div around `sourceCode`, LaTeX→native
inline-code NBSP, and citeproc source-vs-sorted order are fixed and verified exact on the
`v0.0.22` release binary; the minimal DOCX reference package difference remains.
`fseventsd` ~100% of one core was disclosed host noise.

### Metadata-file support proof

The native `--metadata-file` implementation reuses the existing workspace `pkg/yaml` YAML 1.2.2
parser for syntax and bounded parsing (no shared package edits or new packages) plus an app-local
`core/metadata_file.blood` layer for Pandoc scalar/Markdown semantics; explicit local files only.
Current limits (shared per CLI invocation across all `--metadata-file` inputs, never reset per
file; the single-source test helper uses a fresh budget) are 16 files, 1,000,000 bytes/file,
4,000,000 bytes total checked before parsing the crossing file, YAML container nesting depth 64
(root plus nested collections), 10,000 aggregate alias resolutions across validation/
canonicalization/conversion, 1,000,000 converted metadata nodes, 8,000,000 aggregate expanded
key/scalar bytes, 32,000,000 aggregate work ticks, 12,000,000 intermediate bytes, and 4,000,000
diagnostic bytes; precedence is CLI `-M` > document metadata > later file > earlier file.
Latest proof (`q7-metadata-file-proof/`, release SHA-256 `b5da665ae175995c9911e8e421cda056db3fc04fb37389131525846cc9f15504`): check ok, lint 0 findings,
**1476/1476** targeted app/package tests (including 12 focused metadata-file parser/CLI tests
with an original large-aliased-scalar over-budget regression), **396/396** compression; embedded
88-case compat **86/88** row-identical (207B/365B); CLI differential **127/39** exact 166 IDs
(0/0 delta); fixed+native **875/137** unchanged; original 1824 **1469/355** unchanged (0/0);
controlled on **1527/458** with controlled 161 IDs exact and **+4/0** controlled gains
(`5700.md#1`, `7813.md#1`, `yaml-metadata-blocks.md#4/#5`; controlled 54/107→58/103); oracle
1985/1985. Aliases are local and bounded; custom tags are not resolved, no includes/external
resources/network are used, and pre-existing unrelated writer/template gaps remain documented.

### Bounded LaTeX reader proof

The LaTeX reader/preprocessor adds bounded TeX macro families, active characters, delimited
arguments, makeatletter, newif/ifmmode/toggles, csname/expandafter, boxes/rules/wrappers,
siunitx and localized figure labels (CLI `-M lang=...`: de-DE, sr-Latn, german, en), with
in-memory-only virtual `filecontents`/`lstinputlisting` and no external file IO/network.
Aggregate work_bytes budgets are pre-charged before allocations/growth (adversarial
csname/expandafter/virtual-file cases fail `Fault.Format`); `auto_identifiers` defaults on and
combines plus-wins with `raw_tex` (default off) through shared format specs and truthful
`--list-extensions=latex` (`+auto_identifiers\n-raw_tex`). Latest proof
(`q8-latex-reader-proof/`, release SHA-256 `4a73fb0fb987acf85637f3327f8e3eac23ae836d5b94980982f704148e00f4cf`):
check ok, lint 0 findings, **1483/1483** targeted app/package tests (7 original regressions:
6 reader/preprocessor + 1 CLI), **396/396** compression; compat **86/88** row-identical
(207B/365B); CLI differential **127/39** exact 166 IDs (0/0 delta); fixed+native **907/105**
(+32/0; baseline 503=400/103, native 509=507/2); original 1824 **1506/318** (+37/0: 8 baseline +
24 native + 5 extended; known reader 88 (15 passed), writer 91 (2 passed), option 31,
supported-subset 612 (582/30)); controlled on **1564/421** with controlled 161 IDs and 58/103
statuses unchanged; oracle **1985/1985**. Controlled-on `latex→native` is 257/258 (254/254 in
the noncontrolled group; only controlled `6873.md#1` remains because native `--citeproc` is
unsupported), `latex+raw_tex→native` 23/23, `latex+auto_identifiers→html` 1/1 and
`latex-auto_identifiers→html` 3/3. Metadata, HTML, citeproc, mdoc and existing readers remain
unchanged.
### Typed Markdown writer options proof

The typed `markdown`, `markdown_strict`, `gfm`, `commonmark` and `commonmark_x` writers support
`--reference-links[=true|false]`, `--reference-location=block|section|document` and
`--markdown-headings=setext|atx` with Pandoc-style target/title/attribute deduplication,
normalized labels/collision fallback, shortcut/collapsed/full links/images, metadata and table
caption references, document/section/block definition and note placement, setext/ATX selection
and wrapped definitions. Reference lookup is hash-indexed with first-use order, per-scope
resets and cumulative bounds (65,536 definitions, 65,536 generated labels, 2,000,000
lookup/comparison charges, 32 MiB bytes) failing cleanly with exit 64. Latest proof
(`q9-markdown-writer-options-proof/`, release SHA-256 `4f0151087e81e6cc327db63511973fdd67bb774d912035c9be6bb46b53e433dc`):
check ok, lint 0 findings, **1491/1491** targeted app/package tests (8 focused writer-option and
scale/budget tests), **396/396** compression; compat **86/88** row-identical (207B/365B); CLI
differential **127/39** exact 166 IDs (0/0 delta); fixed+native **908/104** (+1/0: baseline
503=401/102, native 509=507/2; gain `8437.md#3`); original 1824 **1518/306** (+12/0: 1
baseline + 11 extended; known reader 88 (15 passed), writer 91 (2 passed), option 31 (11
passed), supported-subset 612 (582/30)); controlled on **1576/409** with controlled 161 IDs and
58/103 statuses unchanged; oracle **1985/1985**. Option probe evidence: reviewed 839 probes
passed, local rerun 48 specs/2544 comparisons 0 mismatches; indexed reference-store profile
improved instructions ~13.7x (6.881B/6.933B → 502.26M/507.16M) with hotspots removed.
Remaining option-flagged mismatches are the three `8770` HTML footnote/table cases; HTML
footnote placement and plain-output inline-link/definition behavior are unchanged.
### Typed Djot reader and writer proof

The typed `djot` reader and writer cover Pandoc-compatible blocks, inlines, attributes
(including multiline block attributes, inline attachment/merging and comment handling),
reference-link definitions, symbol/emoji spans, heading auto-ID deduplication, task and ordered
list marker disambiguation, lazy heading/quote/list continuations, lists, tables (pipe, spans and
nested-list `.table` fallback), notes, source-position wrappers, smart punctuation, autolinks and
standalone metadata. `.dj` alone infers Djot for input and output;
`.djot` warns and defaults to Markdown input/HTML output. `djot` accepts
`east_asian_line_breaks` and `sourcepos` through shared plus-wins format specs (including
combined option handling), lists `-east_asian_line_breaks\n-sourcepos` truthfully, and rejects
unsupported extensions with exit 23. The HTML writer preserves existing multi-class span
rendering, maps `abbr`/`underline`/`mark`/`kbd` span classes and unwraps single-child
`Div` `wrapper="1"` blocks with transferred attributes, matching Pandoc HTML (including Typst
`pagebreak` output). Limits fail closed: input 16,777,216 bytes, depth `AST_MAX_DEPTH` (256),
2,000,000 work ticks, 65,536 table cells/columns, 4,096 aggregate note expansions and 1,000,000
expanded note bytes; writer output 16,777,216 bytes and 65,536 table cells. Latest proof
(`q10-djot-proof/`, release SHA-256 `c5298260b9f3976ee9697ffce2c5a888925a2628955bbadb712d09af6727448b`):
check ok, lint 0 findings, **1512/1512** targeted app/package tests (+21 Djot reader/writer,
HTML, CLI, routing and template regression coverage), **396/396** compression; compat **86/88**
with only the two known list-inventory mismatches (212B/370B vs 360B/628B; +5 bytes for
`djot`); CLI differential **127/39** exact 166 IDs (0/0 delta); fixed+native **908/104**
unchanged (0/0); original 1824 **1525/299** (**+7/0**, all extended: `10459.md#1`,
`10984.md#1/#2`, `11014.md#1`, `5793.md#1/#2`, `mdoc-Bl-column.md#1`; known reader 88
(19 passed), writer 91 (6 passed), option 31 (11 passed), supported-subset 612 (582/30));
controlled on **1583/402** with controlled 161 IDs and 58/103 unchanged; oracle 1985/1985.
Reviewed isolated synthetic probes cover writer semantics/wrapping, 137/139 reader probes with
two documented parser-edge differences, 61/61 option/source-position probes and CLI inference.
Differential follow-up: **312/312** reader and **100/100** writer probes match Pandoc 3.15
exactly (baseline 201/312 and 70/100; **+111/+30**, 0 losses), covering writer autolinks,
adjacent bullet-list marker switching, dynamic block fences, table spans/fallback/zero-column
handling, colon escaping, heading section-class/id filtering, and reader symbols, reference
definitions, multiline and inline attributes and comment edges; **20/20** targeted Djot tests
pass, check ok, lint 0 findings, and 32,768/65,536-cell tables pass while 65,537-cell input
fails closed with unchanged unclosed-token scaling. Remaining limits: the emoji shortcode table
is partial (unknown names produce Pandoc-compatible `symbol` spans), exotic source-position
ranges may differ in columns, legacy Document-backed inputs inherit `document_to_ast` limits,
the writer rejects output extensions outside its supported set, and the contrived `.table`
inline-`+` fallback differs.

### Native ipynb reader and writer proof

`bpandoc` supports typed nbformat-4 `ipynb` input and output (ContentProvider serialization
version 4.5-compatible JSON) with in-memory media/attachments (and bounded local image embedding
for rendered cells/outputs with the shared `--resource-path`/`--sandbox` policy above
for both ipynb local images and explicit `-H/-B/-A` includes),
deterministic valid
v4-shaped cell IDs, `--ipynb-output=all|none|best` target-aware output selection, ANSI
stripping only in best non-ipynb mode, truthful `--list-extensions=ipynb` inventory, and
`.ipynb` inference. Markdown image `attachment:` targets are prefixed with the cell id
when the cell has an `id` field (matching Pandoc media keys/writer roundtrips), and raw
cells read `raw_mimetype` before `format`. Malformed notebooks report `ipynb decoding error: ...` with exit 93;
missing local writer images fail with exit 99. Markdown cells use Pandoc's strict ipynb
preset (pipe tables, strikeout, math, task lists, GFM ids, raw HTML blocks, colon paragraph
breaks, normalized ordered lists) and interoperate with the existing typed Markdown writer
options/metadata paths. Generic typed Org cell/output rendering is class-driven
(`.cell .code` emits `#+begin_src jupyter-<language>`; execute-result output cells emit
`#+RESULTS:`, suppressing cell/output ids as Pandoc does) with no ipynb-specific Org
module or pair dispatch. Limits fail closed: input/output 64 MB aggregate, 16,000,000 bytes
per notebook input, 20,000 cells, 10,000 outputs, JSON/depth 128, per-number expansion
4,096 B, aggregate expanded numbers 1 MB, aggregate media work 64 MB, encoded media output
32 MB and compact output 64 MB. Latest proof (`q11-ipynb-proof/`, release SHA-256
`93aa82d8913cf0a0fd1dfc3d2bec5a3fdfa04210006ced4337af67a4455773fe`): check ok, lint 0
findings, **1525/1525** targeted app/package tests (+13 ipynb unit/oracle/CLI/Org tests),
**396/396** compression; compat **86/88** with only the two known list-inventory mismatches
(218B/376B vs 360B/628B; +6 bytes for `ipynb`); CLI differential **127/39** exact 166 IDs
(0/0 delta); fixed+native **908/104** unchanged (0/0); original 1824 **1527/297** (**+2/0**,
both extended: `6367.md#1` ipynb→org and `7744.md#1` ipynb→native ANSI; baseline
503=401/102, native 509=507/2, extended 812=619/193; two cases reclassified from
known-reader unsupported to supported-subset: known reader 86 (19 passed), writer 91
(6 passed), option 31 (11 passed), supported-subset 614 (584/30)); controlled on
**1585/400** with controlled 161 IDs and 58/103 unchanged; oracle 1985/1985. Isolated
reviewed probe evidence: 22/22 additional synthetic oracle cases exact, 57/69 broader
synthetic matrix exact with 12 pre-existing shared HTML/LaTeX writer differences; malformed
notebook exit/stderr and bounds probes verified; legacy nbformat 1–3 notebooks are
accepted by the follow-up legacy reader (see item 18 below), while nbformat >4 remains
rejected exit 93. Limitations: some malformed JSON syntax detail uses a generic decoding
message while preserving exit 93/prefix, ipynb→HTML
and ipynb→LaTeX inherit existing shared writer gaps, media/attachments stay in memory and
unreferenced attachments are not re-emitted, and Markdown cells follow the documented typed
Markdown subset.

### Bounded custom CSL style proof

Typed citeproc routes (plain and `markdown-citations` output over the eligible typed readers)
accept a local CSL 1.0 style through `--csl=FILE` or document `csl` metadata, using a
bounded native CSL XML interpreter with the shared citeproc `CaBudget` (work/bytes/nodes
plus style parse, repeated citations, sorting, clones/index maps and bibliography append all
charged). The style reader requires an explicit local regular file read without following
symlinks, rejects remote URLs, DTDs, `<include>` elements, invalid UTF-8, FIFOs, directories,
symlinks and oversized sources (>1 MiB) with explicit diagnostics and zero stdout; missing
style files exit 99, unsupported HTML/legacy routes reject explicit custom CSL exit 64, and
over-budget styles fail closed with exit 64. Latest proof (`q12-csl-style-proof/`, release
SHA-256 `f0dc91b2f8032b462a78766bc7539a9f194cce20137e4a657befbfa4df6d6688`): check ok, lint
0 findings, **1540/1540** targeted app/package tests (+15 CSL unit/CLI/bounds tests),
**396/396** compression; compat **86/88** row-identical (218B/376B vs 360B/628B); CLI
differential **127/39** exact 166 IDs (0/0 delta); fixed+native **908/104** unchanged;
original 1824 **1527/297** unchanged (0/0); controlled on **1599/386** with controlled 161
IDs exact and **+14/0** controlled gains (`pandoc-citeproc-119.md#1`, `152.md#1`,
`213.md#1`, `27.md#1`, `292.md#1`, `312.md#1`, `327.md#1`, `338.md#1`,
`386.md#1`, `392.md#1`, `399.md#1`, `57.md#1`, `58.md#1`, `75.md#1`; controlled
58/103→72/89); oracle 1985/1985. Isolated reviewed probes: 7/7 exact external numeric/
author-year/link/superscript style outputs and limits probes. No external style fetching,
network, includes or shared package extraction; legacy HTML citeproc still rejects custom CSL
metadata.

### Typed Textile reader and writer proof

Typed Textile input and output cover Pandoc's Textile blocks/signatures, attributes, headings,
blockquotes/code/pre, paragraphs, lists/definition lists, tables, figures/captions, footnote
definitions/references, raw HTML/TeX, links/images/spans, inline markers, entities and smart
punctuation, with the shared format-spec parser handling plus-wins `ascii_identifiers`,
`auto_identifiers`, `east_asian_line_breaks`, `gfm_auto_identifiers`, `old_dashes`,
`raw_tex` and `smart` toggles for both input and output (truthful
`--list-extensions=textile`, `.textile` input/output inference, exit-23 diagnostics).
Reader bounds fail closed: 16,000,000 input bytes, depth `AST_MAX_DEPTH` (256), 4,000,000
work units, 65,536 table cells/columns, 4,096 aggregate note expansions/definitions and
1,000,000 aggregate expanded note bytes (cycle/count checked); writer: 2,000,000 work,
67,108,864 output bytes, 4,096 notes and 65,536 table cells. Latest proof
(`q13-textile-proof/`, release SHA-256
`135bf2237a8d03b449d714f7095bab0e581e6385b3becbcd96f860a5facd8ae7`): check ok, lint 0
findings, **1549/1549** targeted app/package tests (+9 Textile reader/writer/CLI/options
tests), **396/396** compression; compat **86/88** with only the two known list-inventory
mismatches (226B/384B vs 360B/628B; +8 bytes for `textile`); CLI differential **127/39**
exact 166 IDs (0/0 delta); fixed+native **908/104** unchanged (0/0); original 1824
**1538/286** (**+11/0**, all extended: `10414.md#1`, `11455.md#1`, `2465.md#1`,
`3667.md#1`, `3916.md#1`, `4513.md#1`, `8487.md#1`, `9878.md#1/#2`,
`figures-textile.md#1/#2`; baseline 503=401/102, native 509=507/2, extended
812=630/182; Textile recognition reclassified cases: known reader 77 (19 passed), writer 89
(6 passed), option 31 (11 passed), supported-subset 625 (595/30)); controlled on
**1610/375** with controlled 161 IDs and 72/89 unchanged; oracle 1985/1985. Quote/note/table boundaries and malformed-input fallback tests are included. Limitations: Textile reader/writer covers
the documented semantic subset plus follow-up inline `==raw==` spans, acronym expansion,
linked images, extended `bc..`/`pre..`/comment blocks, table span-marker stripping,
uniform list markers, duplicate style merge, header style/lang writer attributes, empty
standalone output and HTML-list blockquotes (243/243 differential probe across all six
Textile/Jira/Muse codecs); writer extension toggles validate and list truthfully but writer
output is intentionally identical across toggles matching Pandoc; uncommon Textile
extension/formatting corners and shorthand/pagination edge cases outside the tested subset
remain unclaimed.

### Isolated CLI features v3 proof (file-scope, AsciiDoc/XML, paths)

The CLI adds `--file-scope[=true|false]` (last-wins case-insensitive boolean) for typed
multi-input conversions: multi-file Markdown default parsing treats inputs as one logical
document (cross-file heading-ID deduplication, last-definition-wins notes, duplicate warnings,
right-biased metadata), while `--file-scope` parses each file independently and rewrites
non-empty identifiers/links with Pandoc's filename identifier namespace; rewriting is bounded
to 2,000,000 input AST bytes, depth 256, 200,000 work, 500,000 generated bytes and 4,096
files. `.adoc`/`.asciidoc` infer AsciiDoc and `.xml` infers generic Pandoc XML; unknown
input extensions warn listing all requested extensions joined by ` or `. The typed AsciiDoc
reader covers title/author/attributes, sections, paragraphs, loose/nested lists, code blocks,
quotes, rules, admonitions and inline markup (2,000,000-byte input, depth 64, 1,000,000 work,
1,000,000 generated bytes, 100,000 lines/blocks, 200,000 inlines, 10,000 metadata entries).
The generic XML reader validates Pandoc XML with `Invalid XML:` diagnostics (exit 44),
parses block/inline constructors and bounds input 2,000,000 bytes, token 1,000,000 bytes,
4,096 attrs/tag, 200,000 total attrs, 250,000 nodes, depth 64, 500,000 work, 1,000,000
generated bytes, 100,000 blocks and 200,000 inlines. Path handling uses Pandoc
`withBinaryFile`/`withFile`/`createDirectory` diagnostics (exit 1): missing output
parents are created iteratively only after successful conversion (max 64 missing levels),
writes remain atomic and preserve existing files on failure, `-- -` reads stdin, and a
second stdin fails with the closed-handle diagnostic. Latest proof
(`q14-cli-features-proof/`, release SHA-256
`d2a201464066158c6598e7d013d23ca731f79120e4e46b6862b8ee46974b0784`): check ok, lint 0
findings, **1560/1560** targeted app/package tests (+11 CLI feature/boundary tests),
**396/396** compression; compat **86/88** with only the two known list-inventory mismatches
(input/output inventory mismatch vs 360B/628B); CLI differential **139/166 passed /
27 mismatched** with exact 166 IDs and **+12/0** status gains vs q13
(`diag-directory-input`, `diag-directory-output`, `diag-empty-output`,
`diag-missing-input`, `diag-missing-input-quiet`, `diag-output-parent-missing`,
`infer-asciidoc-input`, `infer-xml-input`, `multi-input-duplicate-heading`,
`prec-dash-after-separator`, `prec-dash-separator-second`, `prec-file-scope`; the
remaining two isolated v3 gains were already present in the integrated baseline); fixed+native
**908/104** unchanged (0/0); original 1824 **1539/285** (**+1/0**: extended
`6709.md#1`); controlled on **1612/373** (controlled 161 = 73/88; **+1/0** controlled
`6384.md#1`; extended known-unsupported-option passed 11→12); oracle 1985/1985. Isolated
reviewed probes: 63/63 fixed and 73/73 extended CLI behavior cases. Limitations: AsciiDoc
reader is a documented semantic subset (no full AsciiDoc engine); generic XML reader has no
XML writer and loads no external entities; file-scope rewriting covers typed multi-input paths
and fails closed over budget; pre-existing unmatched CLI diagnostics/inventory rows remain.

### CLI diagnostics and shift hardening proof (v4 Patch A)

The CLI option scanner now matches Pandoc's structural diagnostics: unknown long options
strip `=value` from the reported name; value-free flags with `=value` report
`option ... doesn't allow an argument`; known structural errors accumulate and precede
unknown-option errors with one trailing `Try bpandoc --help for more information.` line;
short clusters implement the optional-boolean suffix rule and report every unknown short
character (`-qx` reports both). Malformed JSON syntax reports `JSON parse error: ...`
with exit 64 while valid JSON with a bad AST shape retains malformed-input diagnostics.
Format specs distinguish unknown/empty extensions from unknown bases: known bases with
unsupported/empty modifiers reject exit 23 with exact
`The extension '<ext>' is not supported for <base>.`/`Use --list-extensions=<base>...`
wording (lower-cased base/ext), unknown bases with modifiers report only the base
(exit 21/22), leading `+`/`-` specs exit 20, and `asciidoctor+...` preserves the
deprecation warning before the extension error. Existing implemented writer extensions
(Markdown `citations`, CommonMark-family writer options) and current
`--reference-location`/`--markdown-headings` diagnostics are retained.
`--shift-heading-level-by` accepts surrounding whitespace, optional `-`, decimal, `0x`
hex and `0o` octal with unsigned wrapping modulo 2^64 and wrapping heading-level
addition like Pandoc `Int`. Latest proof (`q14b-diagnostics-shift-proof/`, release
SHA-256 `05760e4a3e3bc80e9cbb1ef84924392eccff6228527c3508e4d1b8ffc97bd797`): check ok,
lint 0 findings, **1562/1562** targeted app/package tests (+2 scanner/JSON/shift regression
tests), **396/396** compression; compat **86/88** row-identical (inventory mismatch vs 360B/628B);
CLI differential **148/166 passed / 18 mismatched** with exact 166 IDs and **+9/0** status
gains (`diag-unknown-option-equals`, `diag-unknown-short-cluster`, `diag-bad-json`,
`diag-bad-output-extension-spec`, `diag-bad-jats-extension-spec`, `diag-help-value`,
`diag-version-value`, `diag-list-input-value`, `prec-shift-overflow`; stderr raw
differences 22→17); fixed+native **908/104** unchanged; original **1539/285** unchanged
(0/0); controlled on **1612/373** unchanged (73/88); oracle **1985/1985**. Remaining CLI
mismatches are the truthful subset inventory/help cases and two highlight precedence cases.

### HTML smart reader parity proof (v4 Patch B)

`-f html+smart` enables real Pandoc-style smart punctuation on typed and legacy HTML reader
routes: paired double/single quotes become `Quoted DoubleQuote/SingleQuote` on typed AST
routes (curly glyphs on legacy Document routes), unmatched quotes, intra-word apostrophes,
dashes, ellipses, entities, `<title>` metadata, inline `<code>` flattening and quote-state
resets at inline element boundaries are handled by the shared `html/smart.blood` tokenizer.
`<pre>` blocks, image `alt` and other attributes stay unchanged. `html`/`html-smart` keep
smart off; `-t html/html4/html5` with `smart` modifiers validate and are accepted inert
because Pandoc's HTML writer is byte-identical across those toggles. `--list-extensions` for
`html`/`html4`/`html5` truthfully prints `-smart\n`; other HTML extensions reject exit 23
with the exact lower-cased base/extension diagnostic. Quote stack depth and typed HTML AST
depth are bounded by `AST_MAX_DEPTH`, with a 1,000,000-op tokenizer guard failing closed as
malformed input (exit 64). Latest proof (`q14c-html-smart-proof/`, release SHA-256
`48cc2245a2363e1ec757ea6daa618c4480749d50709b937d064172a585eca6cf`): check ok, lint 0
findings, **1567/1567** targeted app/package tests (+5 HTML smart/regression tests including
nested-depth failure), **396/396** compression; compat **86/88** row-identical
(inventory mismatch vs 360B/628B); CLI differential **148/166 passed / 18 mismatched** with exact 166
IDs and **0/0** delta vs q14b; fixed+native **908/104**, original **1539/285**, controlled
on **1612/373** (73/88), CLI oracle self-check **166/166**, command oracle **1985/1985**,
all unchanged. Limitations: no broad HTML5/DOM expansion; exotic mixed adjacent quote runs
(e.g. `''""''`) are not claimed as full smart parity; pre-existing base HTML writer
differences remain unchanged.

### HTML math methods proof (item 15)

HTML math options are implemented with Pandoc-compatible CLI parsing and precedence:
`--math-method=METHOD` / `--math-method METHOD` for `plain`, `mathml`, `webtex`,
`mathjax`, `katex` and `gladtex`, each accepting an optional `:URL`/`=URL`;
deprecated aliases `--mathml`, `--mathjax[=URL]`, `--katex[=URL]`, `--webtex[=URL]`
and `--gladtex` emit one warning per occurrence through the single warning route (plain
warnings remain visible under `--quiet`), with last-wins/reset semantics. Typed and legacy
HTML routes render inline/display math using the selected method, including standalone
assets (MathJax/KaTeX/WebTeX/gladTeX), Reveal.js/Beamer contexts, metadata `title`,
`author`, `date` and `pagetitle` math, metadata-only assets, escaping and column wrapping.
`plain` uses the native strict-math fallback and emits Pandoc-style per-occurrence
`Could not convert TeX math ..., rendering as TeX` warnings in metadata/body order
(suppressed by `--quiet`). No remote fetching or script execution is performed; math
rendering remains the bounded native subset and already-implemented HTML writer options are
retained. Latest proof (`q15-math-proof/`, release SHA-256
`ede03ca5737af25ea92e0727b43e111883cea8eb2a90e141cb9e56b459260759`): check ok, lint 0
findings, **1576/1576** targeted app/package tests (+9 math/CLI/metadata regression tests),
**396/396** compression; compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI
differential **148/166 passed / 18 mismatched** with exact 166 IDs and **0/0** delta vs q14c;
fixed+native **908/104** unchanged; original **1544/280** (**+5/0** extended:
`3816.md#1`, `4639.md#1`, `5655.md#1/#2`, `6739.md#2`; known-unsupported-option
12→17); controlled on **1617/368** unchanged controlled IDs (73/88); oracle
**1985/1985**. Limitations: no remote fetching/script execution, MathML/plain use the
existing native parser subset and may fall back with warnings, and preexisting HTML writer
format differences remain unchanged.

### Strip-comments proof (item 16)

`--strip-comments[=true|false]` (case-insensitive optional boolean, last occurrence wins;
invalid value exits 6 with `Argument of --strip-comments must be either true or false`;
bare flag enables) is wired through Markdown, GFM, CommonMark, CommonMark_x,
MarkdownSmart and MarkdownStrict reader options on typed and Document routes. Standard
Markdown preprocessing removes HTML comments outside protected contexts while preserving
inline code, fenced/indented code, `{=html}` raw-attribute blocks, raw literal elements
(script/style/pre/textarea), attributes, escaped comments and link destinations/titles;
standalone comment lines collapse without splitting paragraph lines, and multiline/nested
comments follow observed Pandoc token behavior. AST cleanup strips comment RawInline nodes
from paragraphs, lists, headings, quotes, footnotes, tables, images and metadata, normalizing
adjacent spaces/soft breaks; GFM/CommonMark scrub comment substrings from raw HTML inlines
and blocks while leaving code untouched; HTML, JSON and native inputs are unmodified.
Traversal is bounded and fails closed: all AST paths propagate `Fault.Format` past
`AST_MAX_DEPTH`, a unified deduplicating walker charges every visited reference against a
4,000,000-unit work budget, and malformed/unclosed comment scanning is linear. Latest proof
(`q16-strip-comments-proof/`, release SHA-256
`5852512b91df82208b81864d6a6efd65efd3b34eb7dc27104a18ef513fe55a08`): check ok, lint 0
findings, **1583/1583** targeted app/package tests (+7 strip-comments/bound regression tests),
**396/396** compression; compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI
differential **148/166 passed / 18 mismatched** with exact 166 IDs and **0/0** delta vs q15;
fixed+native **908/104** unchanged; original **1546/278** (**+2/0** extended
`2552.md#1` and `7521.md#1`; known-unsupported-option eligible 29, supported-subset
627 (597/30)); controlled on **1619/366** controlled IDs unchanged (73/88); oracle
**1985/1985**. Limitations: exotic container-indented fences/pathological HTML comments
where the existing Markdown reader already differs remain unclaimed; HTML/JSON/native inputs
are intentionally untouched.

### ipynb shared-writer follow-up proof (item 17)

Typed writer follow-up integrates the shared LaTeX options path and writer fidelity fixes
without adding legacy notebook input yet. `AstLatexOptions` now carries standalone, wrap,
columns, tab stop, ASCII, image DPI, citation mode and highlight settings through one
`render_ast_latex_with_settings` implementation; existing `render_ast_latex*` DPI/Beamer/
natbib adapters funnel through it. Typed LaTeX code blocks with a known language emit
bounded `Shaded`/`Highlighting` token macros (neutral direct-API default plus built-in-style preambles derived from observable Pandoc 3.15 output; no Skylighting source copied), with
conditional standalone `fancyvrb`/token preamble, `graphicx`/SVG `\includesvg` fallback,
`pandocbounded`, and table-footnote macro definitions; plain/no-highlight documents add no
packages, and `--syntax-highlighting=none` emits verbatim without highlight preamble.
Typed HTML preserves code-block trailing newlines (including no-highlight routes) and JSON
tokenization is supported by the shared HTML highlighter; JSON→HTML no-highlight now stays
on the direct typed fragment route. Latest proof (`q17-ipynb-followup-proof/`, release
SHA-256 `b5871eb596d584f6ca363721890a67a06ef729fc8aa34f9ab866ab564d7f1d89`): check ok, lint
0 findings, **1587/1587** targeted app/package tests (+4 follow-up writer/route tests),
**396/396** compression; compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI
differential **148/166 passed / 18 mismatched** with exact 166 IDs and **0/0** delta vs q16;
fixed+native **908/104**, original **1546/278**, controlled on **1619/366** (73/88), CLI
oracle self-check **166/166**, command oracle **1985/1985**, all unchanged. Limitations:
no local TeX engine was available for compilation, so standalone preamble safety was
verified statically; token macros are neutral compile-safe definitions; legacy notebook
readers remain for the next item.

### Legacy ipynb notebook reader proof (item 18)

The typed ipynb reader now accepts legacy nbformat 1, 2 and 3 notebooks in addition to
nbformat 4. Legacy code cells translate `input`/`prompt_number`/`language` and
`stream`/`pyout`/`pyerr`/`display_data` outputs (including legacy MIME keys
`text`/`html`/`latex`/`png`/`jpeg`/`svg`/`json`/`pdf`) into the existing
bounded v4 output pipeline, preserving cell metadata keyvals, `--ipynb-output` target
behavior, media extraction/writing and in-memory attachments. Heading cells map to headers
with level normalization; legacy worksheets/cells are bounded by the existing ipynb
input/output/media/node limits and malformed structures keep the `ipynb decoding error:`
exit-93 prefix. Later-format notebooks (>4) remain rejected. Latest proof
(`q18-legacy-ipynb-proof/`, release SHA-256
`825d2ccf2552b5f6e51523172694c5a423df2f2068f03a89e963672def713309`): check ok, lint 0
findings, **1590/1590** targeted app/package tests (+3 legacy notebook tests), **396/396**
compression; compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI differential
**148/166 passed / 18 mismatched** with exact 166 IDs and **0/0** delta vs q17; fixed+native
**908/104**, original **1546/278**, controlled on **1619/366** (73/88), CLI oracle
self-check **166/166**, command oracle **1985/1985**, all unchanged. Limitations: malformed
legacy structural diagnostics use generic exit-93 wording in several cases; nbformat >4
remains unsupported; no legacy workbook conversion beyond the documented notebook subset.

### CSL note styles proof (item 19)

Bounded custom CSL now supports `class="note"` styles on the typed plain and
`markdown-citations` citeproc routes. Note citations become `AstInline.Note` nodes on
typed/Markdown outputs with author-in-text narrative splitting, footnote placement and
punctuation rules (`notes-after-punctuation` default true for note styles), existing
Markdown notes without nesting, and in-note citation handling. Note state tracks
physical/citation sequence numbers, previous-note single-cite state, locators,
first-reference-note-number and near-note distance, supporting `first`, `subsequent`,
`ibid`, `ibid-with-locator` and `near-note` conditions, `near-note-distance`,
locator/prefix/suffix text and `reset-citation-positions` on headers/divs. Locale/language
resolution (document language, style `default-locale`, item language, localized terms and
quotes), rich metadata title formatting/links, name-part formatting, substitute profiles,
`subsequent-author-substitute` and `page-range-format="chicago"` are handled by the
bounded CSL interpreter with shared `CaBudget` charging. Latest proof
(`q19-csl-note-proof/`, release SHA-256
`810dddbe98e9801ee98b681f90447100aecb9836e79360111824c4adb6f43187`): check ok, lint 0
findings, **1593/1593** targeted app/package tests (+3 note-style unit/CLI integration
tests), **396/396** compression; compat **86/88** row-identical (inventory mismatch vs 360B/628B);
CLI differential **148/166 passed / 18 mismatched** with exact 166 IDs and **0/0** delta vs
q18; fixed+native **908/104**, original **1546/278**, oracle **1985/1985**, all unchanged;
controlled on **1654/331** with controlled 161 IDs **108/53** (**+35/0**
`10983.md#1`, `11013.md#1`, `6723.md#1`, `6741.md#1`, `6765.md#1`,
`7394.md#1`, `7826.md#1-4`, `author-in-text-move-note.md#1`, `citeproc-20.md#1`,
`citeproc-7a.md#1`, `citeproc-7b.md#1`, `citeproc-87.md#1-3`,
`pandoc-citeproc-13.md#1`, `pandoc-citeproc-197.md#1`, `pandoc-citeproc-31.md#1`,
`pandoc-citeproc-320.md#1`, `pandoc-citeproc-322.md#1`, `pandoc-citeproc-351.md#1`,
`pandoc-citeproc-360.md#1`, `pandoc-citeproc-361.md#1`, `pandoc-citeproc-365.md#1`,
`pandoc-citeproc-437.md#1`, `pandoc-citeproc-61.md#1`, `pandoc-citeproc-64.md#1`,
`pandoc-citeproc-82.md#1`, `pandoc-citeproc-chicago-fullnote-bibliography.md#1`,
`pandoc-citeproc-ieee.md#1`, `pandoc-citeproc-move-period-inside-quote.md#1`,
`pandoc-citeproc-page-range.md#1`, `reset-citation-positions.md#1`); original evidence
probes **16/16** exact stdout/exit parity (plain and markdown-citations across 8 note-style
documents) against Pandoc 3.15. Limitations: full locale/Unicode
collation catalog (bounded Latin-script collation covers common precomposed diacritics and
combining marks U+0300-U+036F, Spanish `ñ`, French backward secondary and a collision-free
full-codepoint fallback; common single-accent order follows observed Pandoc order, e.g.
acute before grave, while composite/multi-accent marks, catch-all extended marks and
non-Latin/non-BMP UCA/DUCET ordering are approximate, and leading combining marks are
ignored), over-deep brace nesting beyond Pandoc's single nested level, some footnote
continuation/prerequisite differences and preexisting Setext/footnote reader gaps remain;
no network/DTD/include loading and no GPL fixtures/styles copied.

### Local family-folder cleanup proof (item 20)

The flat `apps/bpandoc/` root is reorganized into plain capability subfolders while keeping
`main.blood`, `package.blood`, the eleven single-word facade modules, `namespace bpandoc`,
`entry: "bpandoc.main"` and test discovery unchanged. Manifest moves cover 169 existing
production/test files; integration-added modules and tests are mapped into the same families
(`articles/xml/reader.blood`, `ast/djot*.blood`, `citeproc/csl_style*.blood`,
`core/cli/feature_tests.blood`, `html/smart.blood`, `ipynb/{common,reader,writer}.blood`,
`markdown/{multi,strip_comments,writer_options}.blood`, `textile/{options,reader,writer}.blood`,
and matching tests) with no new package manifests. The production file formerly named
`format_spec.blood` is renamed to `core/format_options.blood` (per public Blood #478:
`*_spec.blood` is treated as test-only) and all path references point at the new name; no
production `*_spec.blood` remains under `apps/bpandoc`, and the unrelated compiler-side
`*_spec.blood` files are outside this scope. Two flagged historical-alias comments were
reworded, `compiler/drive/guide_data.blood` was regenerated with the built `bdev gen-guide`
(`--check` exits 0), third-party notice paths were updated, and ungraded grade-ledger entries
were added for `apps/bpandoc` and the new package directories so `tools/kaizen-check --strict`
passes with real git history and no ratchet changes. Latest proof
(`q20-cleanup-proof/`, release SHA-256
`10757eaedf135fcd8869e63c1469f942a0240f2a59bf6c520f1132c0589acd2b`): check ok, lint 0
findings, **1593/1593** targeted app/package tests (identical count/status), **396/396**
compression; compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI differential
**148/166 passed / 18 mismatched** with exact 166 IDs and **0/0** delta vs q19; fixed+native
**908/104**, original **1546/278**, controlled on **1654/331** (controlled 108/53), CLI
oracle self-check **166/166**, command oracle **1985/1985**, all unchanged; `gen-guide --check`
ok; strict kaizen exits 0 with grade ledger, folder shape, notices and docs drift clean. A
real `markdown+smart` conversion (`He said "hello" -- it's fine...` → HTML) matches Pandoc
3.15 byte-for-byte on stdout/stderr/exit (`<p>He said “hello” – it’s fine…</p>`).

### WHATWG named entity replacement proof (item 23)

`pkg/html/entities.blood` now embeds the full 2,125-entry semicolon-terminated WHATWG HTML
Living Standard named character-reference table (replacing the stale 239-entry table), sorted
by name with values encoded as Blood UTF-8 escapes; `lang`/`rang` now decode to U+27E8/U+27E9.
Decoder signatures and numeric/semicolon-required behavior are preserved: legacy
semicolonless forms, unknown names and malformed references remain verbatim, and numeric
decoding is unchanged. Package-local provenance/license/changes are in
`pkg/html/ENTITIES-NOTICE.md` with a root `THIRD-PARTY-NOTICES.md` reference for binary
distribution; `pkg/html/README.md` describes the new table and explicit semicolon rule. No
shared extraction or `pkg/md` change. Latest proof (`q23-entities-proof/`, release SHA-256
`7ea852fda2191bb8a518734f3d0f9bd5e9f5d5c7cac10cfd72fcc051981d6ec5`): `pkg/html` tests
**13/13** passed; check ok, lint 0 findings, **1597/1597** targeted app/package tests (+4
entity tests), **396/396** compression; compat **86/88** row-identical (inventory mismatch vs
360B/628B); CLI differential **148/166 passed / 18 mismatched** with exact 166 IDs and
**0/0** delta vs q20; fixed+native **908/104**, original **1546/278**, controlled on
**1654/331** (controlled 108/53), CLI oracle **166/166**, command oracle **1985/1985**, all
unchanged; strict kaizen passes. Limitations: dataset pinned to the 2026-12-22 retrieval
snapshot; semicolonless legacy entries (106) remain unsupported by design; this remains
HTML5 entity decoding, not full parser/attribute semantics.

### Clean-room math/list helper proof (item 24)

The shared TeX math symbol/scanner/event helpers (`shared/tex_symbols.blood`), the man and
RTF math emitter scopes (`man.blood`, `rtf/writer.blood`) and RTF list-item/list-definition
scaffolding (`rtf/writer.blood`, `rtf/fields.blood`) are independently written replacements,
preserving the existing man/RTF math and list behavior without reintroducing the old
implementation. Parser work is bounded before growth by `TEX_MATH_MAX_WORK = 100000`,
`TEX_MATH_MAX_EVENTS = 4000`, `TEX_MATH_MAX_EXPANDED_BYTES = 65536` and
`TEX_MATH_MAX_DEPTH = 128`; exceeding any limit aborts the whole parse and emits complete
escaped TeX fallback with no truncation. Provenance and public reference notes are recorded
in `THIRD-PARTY-NOTICES.md`, preserving template attribution and license text. Latest proof
(`q24-cleanroom-proof/`, release SHA-256
`fb05b1db1c145a39971c0daeab314d0a43e0d76cfab89f2590c6914b6e346fd3`): check ok, lint 0
findings, **1602/1602** targeted app/package tests (+5 original math/list regression tests),
**396/396** compression; compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI
differential **148/166 passed / 18 mismatched** with exact 166 IDs and **0/0** delta vs q23;
fixed+native **908/104**, original **1546/278**, controlled on **1654/331** (108/53), oracle
**1985/1985**, all unchanged (oracle self-check report kept separate from tool report); strict
kaizen passes. Limitations: TeX math remains the bounded native subset with full escaped
fallback on limit/unsupported input (no TeX engine/scripting), and RTF nested-list/flat-IR
edge cases remain pre-existing limits; provenance notes are not legal advice.

### Typed CSL output wiring proof (item 25)

Custom-CSL typed citeproc now renders standalone HTML, native, JSON, LaTeX and JATS in
addition to plain and `markdown-citations`, while external `--natbib`/`--biblatex` LaTeX
citation modes remain on the direct typed LaTeX route. Standalone LaTeX emits original
conditionally gated CSL definitions only when the rendered body actually uses CSL
constructs (`CSLReferences`, `\citeproctext`, `\citeproc{`, `CSLLeftMargin`,
`CSLRightInline`, `CSLBlock`, `CSLIndent`), including `calc` and all emitted CSL
macros; plain and citation-only standalone documents receive no CSL preamble. LaTeX labels,
hypertargets/hyperrefs, CSL labels and `\bibitem` keys use Pandoc-compatible label escaping.
Standalone HTML uses the existing shared `AstHtmlOptions`/chrome path (math options
preserved), inserting citation CSS derived from `data-entry-spacing` and supporting
`--syntax-highlighting=none`. Reference/native escaping protects literal controls and
non-BibTeX metadata braces/percent/tilde/backslash from BibTeX or markup misinterpretation;
JATS reference ids use the normalized-id path and `element_citations` is supported for JATS
output specs while retaining exact prior unsupported-extension diagnostics. RST citation roles/
bibliography directives and LaTeX optional-bracket/brace-group citation parsing are wired to the
same typed citeproc path; note-style CSL support is preserved. Latest proof
(`q25-csl-wire-proof/`, release SHA-256
`9a42ea0aa5ea3504617a6dbc05e7c2774d565996dea0365b90df18a2fc9b442f`): check ok, lint 0
findings, **1610/1610** targeted app/package tests (+8 wiring/reader/writer tests),
**396/396** compression; compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI
differential **148/166 passed / 18 mismatched** with exact 166 IDs and **0/0** delta vs q24;
fixed+native **908/104**, original **1546/278**, oracle **1985/1985**, all unchanged;
controlled on **1665/320** with controlled 161 IDs **119/42** (**+11/0**:
`10185.md#1`, `10185.md#2`, `6873.md#1`, `6890.md#1`, `7016.md#1`, `7042.md#1`,
`8354.md#1`, `8364.md#1`, `9017.md#1`, `9021.md#1`, `9904.md#1`). Original evidence
probes **43/43** passed (40 exact oracle comparisons plus 3 explicit diagnostic checks); static
standalone LaTeX checks verified byte-expected outputs, CSL macro/environment definitions,
`calc`, brace/list balance and absence of CSL preamble for plain/citation-only documents.
Limitations: no TeX engine is installed locally, so LaTeX compilation was not run (static
checks only); standalone HTML retains pre-existing rich-title/placeholder-Div layout limits;
typed standalone HTML citeproc routes cover typed-eligible inputs only (HTML4/TOC/numbering/
custom templates/other writers remain legacy/rejected); the bounded Latin-script locale
collation (with documented fallback/accuracy limits), delimited/integrated locator,
display-block and nocase subsets are covered while the full CSL catalog and arbitrary locales
remain out of scope.

### pkg/epub borrowed chapter API proof (item 26)

`pkg/epub.ChapterInput` now uses borrowed fields (`title: view str`, `xhtml: [u8]`) and
is `Copy`; `write` accepts static arrays or growable `Vec` views built from caller-owned
backing buffers, and reserves the four fixed ZIP entries so the chapter limit is
`zip.DEFAULT_MAX_ENTRIES - 4` (rejecting overflow with `TooManySpineItems`). The private
`bpandoc` EPUB caller passes a one-element borrowed array. Latest proof
(`q26-pkg-epub-proof/`, release SHA-256
`b1e80df5d65dcf85989a13841db16778bb8ebdc4f9d1e9ed4c006caaaa048c68`): `pkg/epub`
tests **9/9** passed, check ok, lint 0 findings, **1613/1613** app/package tests (+3),
**396/396** compression; compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI
differential **148/166 passed / 18 mismatched** with exact 166 IDs and **0/0** delta vs q25;
fixed+native **908/104**, original **1546/278**, controlled on **1665/320** (119/42), CLI
oracle **166/166**, command oracle **1985/1985**, all unchanged; strict kaizen passes.
Limits: borrowed lifetime is documented and caller-managed; no shared package extraction;
deterministic four-entry overhead is fixed.

### ANSI terminal writer proof (item 27)

`-t ansi` selects the typed ANSI writer (`outputs/ansi.blood`) through the shared
`ConversionPlan` route. It renders the typed AST directly with Pandoc 3.15 SGR order
`intensity, italic, fg, bg, underline, strike` and OSC 8 hyperlinks, per-line resets and
trailing reset/OSC-close, inline-code padding/background, headings (level 1 uppercase,
level 2 bold, level 3+ italic; `--number-sections`), nested lists/definitions, quotes,
code/line blocks, rules, tables with spans/alignment/captions/width allocation and container
wrapping, figures, notes (centered rules, aligned traversal markers and nested-note
suppression), Unicode display-width wrapping, centered standalone metadata filtering/groups,
event-based TeX math conversion and table-driven syntax highlighting. Untrusted C0/C1/DEL controls are
replaced with U+FFFD and unsafe hyperlink URLs omit OSC 8; URL indices avoid cloning into
tokens; limits are depth 256, columns 1,048,576, work 2,000,000, notes 4,096, table cells
65,536, aggregate intermediate bytes 16 MiB and output 64 MiB (fail `Fault.Format`/exit 64
before growth). `-t ansi+east_asian_line_breaks` is accepted/listed and inert like the probed
writer behavior; extensions reject exit 23; `--list-output-formats` now reports 45 names;
ANSI input rejects exit 21; `--ascii`, `--toc`, `--list-tables` and `--number-offset`
are accepted inert; `--template` rejects exit 64. Latest proof
(`q27-ansi-proof/`, release SHA-256
`c92fb83107180d3b77c6a2f88aefb7a255fdf824c408899d4cbce1779141e702`): check ok, lint 0
findings, **1622/1622** targeted app/package tests (+9 ANSI tests), **396/396** compression;
compat **86/88** same two inventory statuses with tool output list then differing from oracle 628B (now byte-identical 628B);
CLI differential **149/166 passed / 17 mismatched** with exact 166 IDs and **+1/0** gain
(`inventory-output-ansi`; stderr raw diffs 17→16); fixed+native **908/104** unchanged;
original **1548/276** (**+2/0** extended `10149.md#1` and `10149.md#2`; known-unsupported
writer passed 6→8); controlled on **1667/318** controlled IDs unchanged (119/42); oracle
**1985/1985**; original byte-only probe **13/13** passed (raw bytes compared with escaped
diffs only; no raw terminal sequences printed). Limitations: TeX math uses bounded event conversion with common
operator/command mappings, scripts, link/note styles and sanitized display fallback (not a full
TeX engine); syntax highlighting uses the shared table-driven tokenizers for `python`, `json`,
`rust`, `c`/`cpp`/`java`, `javascript`, `html` and `haskell` (other languages use plain code,
and exotic token classes beyond those lexers remain approximate vs Pandoc); custom templates
rejected; rare nested list/definition/table blocks in figure/table captions flatten only for
documented content; `east_asian_line_breaks` is inert; intentional safety limits may reject
inputs Pandoc would attempt.

### Syntax-highlighting parity and table-driven highlight module (item 28)

Syntax highlighting routes Pandoc 3.15 modes through shared CLI options and writers:
`--syntax-highlighting=none|default|idiomatic` plus all eight built-in Pandoc 3.15 style
names (`pygments`, `tango`, `espresso`, `zenburn`, `kate`, `monochrome`, `breezedark`,
`haddock`, accepted case-insensitively; `default` maps to `pygments`) in HTML, LaTeX,
Beamer, Reveal.js and Slidy, with deprecated `--no-highlight` and
`--highlight-style=STYLE|none` aliases. Legacy spellings record Pandoc deprecation warnings
in argv order through the canonical parser (`CliParseResult`/`CliError.warning`); warnings
are printed unconditionally, including under `--quiet`, while report-controlled notices
(format inference, `asciidoctor`) stay suppressed by `--quiet` and are ordered before
errors. Structural option errors win with pending warnings suppressed, `--version`/`-v`
pre-scan before `--`, and the first semantic action (`--help`/list) stops semantic option
processing. Highlight-style validation is deferred until after action handling and format
resolution, so `--syntax-highlighting=bogus --help` is help while
`--syntax-highlighting=bogus -f nope` reports unknown input format; last-wins precedence is
preserved across all spellings.

The clean-room `apps/bpandoc/highlight/` module (`tokens.blood`, `languages.blood`,
`lexer.blood`, `styles.blood`, `theme.blood`, plus focused tests) adds 185 table-driven languages on top of
the 10 legacy tokenizers (Python, JSON, Rust, JavaScript, HTML, Haskell, C, C++, Java,
default/txt) for all 195 Pandoc 3.15 canonical language names (49 original full specs plus
136 compact defaults-driven `HlLangSpec` entries with binary-searched sorted lookup) with
Pandoc-exact case-insensitive canonical/alias lookup; unrecognized spellings (`shell`,
`golang`, `patch`, `tsx`, etc.) fall back plain like Pandoc 3.15. The scanner is a compact
data-driven linear-time lexer with line/block/nested/multiple comment families, strings/
triple/raw/parenthesized quotes, char literals, numbers, keyword families, preprocessor/
decorator/variable prefixes, plus small specialized markup/config/template/plain scanners;
code blocks are capped at 1 MiB for highlighting with plain escaped fallback above that,
explicit work budgets, and a 16 MiB rendering cap. `--list-highlight-languages` prints
Pandoc 3.15's exact 195 canonical names (sorted, trailing newline), `--list-highlight-styles`
prints Pandoc's exact eight style names in order, and `--print-highlight-style=STYLE|FILE.theme`
prints Pandoc's exact JSON theme for all eight built-in styles and canonicalizes custom themes; they support first-action
precedence, unambiguous prefixes (`--list-highlight-l`, `--list-highlight-s`,
`--print-h`; `--list-highlight`/`--print-` are ambiguous exit 6) and fixed eight-style
completion choices. All eight styles emit Pandoc 3.15-matching standalone CSS for
HTML/Reveal.js/Slidy/DZSlides/S5/Slideous (including dark backgrounds) and styled LaTeX/
Beamer `\KeywordTok`/`shadecolor` preambles derived from observable Pandoc output; custom
`.theme` JSON files are parsed by `theme.blood` (max 1 MiB, depth 16, 1,024 entries, strict
`#RRGGBB` validation, unknown token names ignored, bounded CSS/LaTeX rendering);
`--syntax-definition` remains an unimplemented follow-up. HTML/LaTeX/Beamer/Reveal.js/Slidy standalone dependencies,
attributes (`numberLines`, `startFrom`, IDs), escaping and trailing-newline preservation match
the verified matrix; legacy CSS and XML/LaTeX escaping behavior is preserved. Targeted
verification: `blood check apps/bpandoc/` ok, `blood lint` 0 findings, targeted tests
230/230, and the 100-check Pandoc 3.15 oracle probe passed 100/100 (CSS and LaTeX palettes
exact for all eight styles, 59 canonical + 27 alias lookups exact, 49 language HTML round-trips
exact, 500 KB unclosed comment/string/quote and nested-comment scaling in 10-16 ms, 1 MiB+
fallback in 23 ms).
Limitations: no local TeX engine (standalone LaTeX/Beamer verified statically against the
Pandoc oracle, not compiled); tokenizers are a bounded native subset covering the full
Pandoc 3.15 language inventory, not full Skylighting (one malformed Python multiline-string
sample differs); custom `.theme` files are bounded (1 MiB, depth 16, 1,024 entries, strict
`#RRGGBB`; unknown token names ignored instead of mapping to Other) and
`--syntax-definition` is unimplemented; ODT/MS writers retain only their legacy tokenizer subset.

### Metadata-file validation and invocation budgets proof (item 29)

`--metadata-file` parsing now uses app-local Pandoc parity layers
(`metadata/pandoc.blood`, `metadata/positions.blood`,
`metadata/validate.blood`, wired through `core/metadata_file.blood` and
`main.blood`) without shared `pkg/yaml` edits or PR 595: duplicate-key identity across
quoted/escaped/typed/aliased/container keys, explicit core-tag validation, complex-key
aggregation, multi-document validation and bounded source-line/caret diagnostics
(`MetadataFileError.detail`). Canonical keys use a prefix-free self-delimiting grammar
(kind tokens, decimal length/count prefixes, tags and terminators) with non-allocating scalar
checks, linear u64 fast paths and explicit caps for huge numeric conversions. One
`MfBudget` is initialized per CLI invocation and shared across all `--metadata-file`
inputs without per-file reset; total input bytes are checked against bytes already accepted
before UTF-8 decoding/parsing the file that would cross the 4,000,000-byte limit. Aggregate
limits cover 16 files / 1,000,000 bytes/file / 4,000,000 total input bytes / YAML container
depth 64 / 10,000 alias resolutions across validation-canonicalization-conversion /
1,000,000 converted nodes / 8,000,000 expanded key+scalar bytes / 32,000,000 work ticks /
12,000,000 intermediate bytes charged before growth / 4,000,000 diagnostic bytes capped
before append. Validation/canonicalization/conversion/diagnostics walk the public preorder
tape in O(n) child steps instead of repeated random-access scans; oversized inputs fail
explicitly with limit diagnostics rather than sentinel fallbacks. Latest proof
(`q29-metadata-proof/`, release SHA-256
`5f6c8baa3a0e6276e7d7ae44fd4e038ea11edb0af2da323f783a115d67dcefe3`): check ok, lint 0 findings, **1638/1638** targeted app/package tests (+11
metadata-file core/CLI tests; 23/23 metadata tests), **396/396** compression; compat
**86/88** row-identical (inventory mismatch vs 360B/628B); CLI differential **149/166 passed / 17
mismatched** with exact 166 IDs and **0/0** delta vs q28 (stderr raw 16); fixed+native
**908/104**, original controlled-off **1548/276**, controlled on **1667/318** (controlled
119/42), CLI oracle **166/166**, command oracle **1985/1985**, all unchanged; strict kaizen
passes. Original probes: 24/24 exact status/stdout/stderr on duplicate/tag/alias/complex-key/
nested semantics; extended 576-case corpus 571/576 exact with the same 5 remaining
malformed-YAML parser wording/position differences (explicit block map position, two
multiline implicit quoted-key cases, invalid root list indentation, invalid flow delimiter
indentation). Limitations: custom tags remain unresolved for metadata values; numeric
canonicalization has explicit caps for exponents beyond 18 significant digits/10^18 and
BigInt conversion work/intermediate bytes; no shared `pkg/yaml` changes or PR 595
dependency; explicit local files only, no includes/resources/network.

### Markdown warning prefilter optimization proof (item 30)

The reviewed warning prefilter (`optimization.patch`, SHA-256
`e5c911e11a431a09fd6156157954157323be687073740258d53f5f8eac596c64`) adds a conservative
byte prefilter before Markdown warning collection and consolidates the warning source/emission
helpers used by multi-file and stdin/single-input paths (`make_markdown_warn_source`,
`emit_markdown_warnings`). The prefilter skips warning reparsing only when no input can
possibly trigger `collect_markdown_warnings`: explicit duplicate heading IDs require a
`{...}` attribute block (automatic IDs deduplicate silently and never warn), and duplicate
footnote definitions require `[^` after `mm_strip_cr` removes carriage returns, so any
`{` or `[` followed by zero or more CR bytes and `^` triggers the full warning pass.
Actual Markdown parsing/reading is never shortcut or changed: only the extra warning prepass
is skipped when warning output is provably impossible. Consolidated helpers preserve
multi-file warnings, stdin/single-file warnings and `--file-scope` behavior, while avoiding
extra input-buffer clones; the three permanent regression tests in
`markdown/markdown_warning_prefilter_tests.blood` cover CR-normalized note definitions
(`[\r^n]`, `[\r\r^n]`), boundary tails, automatic IDs, closing-hash headings, CR-separated
brace attrs, stdin and multi-file `--file-scope` resets. Latest proof
(`q30-warnprefilter-proof/`, release SHA-256
`9881ea58a76fe632561a0fac207a4f2ba04eb72850dcdc11aacba139bafa6b38`): check ok, lint 0 findings, **1641/1641** targeted app/package tests (+3),
**396/396** compression; compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI
differential **149/166 passed / 17 mismatched** with exact 166 IDs and **0/0** delta vs q29
(stderr raw 16); fixed+native **908/104**, original controlled-off **1548/276**, controlled on
**1667/318** (controlled 119/42), CLI oracle **166/166**, command oracle **1985/1985**, all
unchanged; strict kaizen passes. Hot-path smoke profile on the reviewed large Markdown
fixture (`-t docx`, 5 measured runs + 2 warmups, stable host load 13.53): instructions
**161.80M → 104.66M** (-35.3%), allocations **43.7K → 38.0K**, wall median **9.75ms → 6.55ms**,
consistent with the reviewed REPORT.md causal isolation. Limitations/gaps: documents containing
`{` or CR-normalized `[^` footnote syntax still pay the conservative prefilter scan plus the
original warning pass (semantics preserved); the prefilter relies on the audited invariant that
those are the only Markdown warning sources; no stack-sampling profile was available and host
timing dispersion remains load-sensitive, so deterministic instruction/allocation counts are
the primary evidence.

### ipynb local image embedding and resource policy proof (item 31)

The reviewed rev2 patch (SHA-256
`b2f7254b605558bfb473742f358ba440ba3caa0ee77d587eda07efc7ac203740`) integrates
typed notebook local-image embedding through the app-local `ipynb/common.blood` and
`ipynb/writer.blood` stages: rendered cell/output image targets are preloaded through the
active `std.sys.Fs` capability only, percent-decoded for lookup while preserving raw URL keys,
MIME-mapped, deduplicated, output-cell filtered (unknown output MIME skipped) and encoded with
76-column newline-wrapped base64. `--sandbox[=true|false]` and
`--resource-path=SEARCHPATH` use the actual shared CLI parser and are accepted for `-t ipynb`
or when explicit `-H/-B/-A` include files are requested (other outputs without includes reject
exit 6, including explicit `--sandbox=false`); search paths are colon-separated, repeatable
last-wins, empty components mean cwd, cwd fallback follows user entries for ipynb and relative
include lookup searches entries in order (or cwd when unset/empty), and absolute URLs ignore
search paths. `--sandbox` denies every implicit local image read before any Fs access with
decoded-path exit 99 on every route (typed direct, typed-via-Document and Document-to-typed
ipynb), while explicit CLI input/metadata/template/include/filter files remain allowed; it is a tool-level policy, not an OS sandbox. Bounded local
resource limits are 256 distinct files, 24,000,000 aggregate raw bytes, 32,000,000 encoded
bytes and a new 4,096 aggregate lookup-attempt cap per notebook; embedded NUL path bytes
(including rendered `%00` targets and NUL resource-path entries) reject before any filesystem
call. Review hardening added two focused tests beyond the reviewed patch (NUL-before-Fs and
path-attempt exhaustion). No network fetch occurs, external schemes are not local resources,
and images in metadata/raw cells/unused outputs are never read. Latest proof
(`q31-ipynb-images-proof/`, release SHA-256
`ababb2da683c23200daf541a76049730828e87e96aaba8ba926b079e96e21953`): check ok, lint 0 findings, **1648/1648** targeted app/package tests (+7: 5
reviewed tests + 2 hardening tests), **396/396** compression; compat **86/88** row-identical
(inventory mismatch vs 360B/628B); CLI differential **149/166 passed / 17 mismatched** with exact 166
IDs and **0/0** delta vs q30 (stderr raw 16); fixed+native **908/104**, original
controlled-off **1548/276**, controlled on **1667/318** (controlled 119/42), CLI oracle
**166/166**, command oracle **1985/1985**, all unchanged; strict kaizen passes. Synthetic
probes: resource-policy matrix **108/108** exact oracle parity, **4/4** non-ipynb rejections
and **4/4** safety bounds; local-image regression **139/139** parity (including synthetic
fixture parity and 14 old-baseline matches) plus **4/4** safety checks; hardening probe
**6/6** (NUL rejects exit 64 before Fs, sandbox NUL exit 99, 4,095 path entries still exit
99 and 4,096 entries hit the cap exit 64, non-ipynb rejection and benign conversion).
**Warning/limitations:** `--sandbox` is not an OS sandbox or filesystem confinement;
unsandboxed Pandoc-compatible ipynb output embeds referenced local files including absolute
paths, parent (`../`) references and files reached through symlinks, and `--resource-path`
is a search order that does not restrict traversal or normalize `..`/symlink escapes;
output images are loaded even when `--ipynb-output=none` hides them (Pandoc behavior);
limits are stricter than Pandoc's uncapped reads; POSIX colon-separated paths verified,
Windows list semantics not exercised; bare-space Markdown destination limit in shared
`pkg/md` remains unchanged.

### Typed AST DOCX mapper proof (item 32)

Typed AST inputs (including Markdown, JSON and native) now route directly to DOCX through
`TypedWriter.Docx` and the app-local `office/ast_docx.blood` mapper, which translates into
the existing `pkg/docx` model and calls `docx.render` once (no ZIP/XML post-processing,
duplicate writer or shared package changes). Headings, bold/italic runs, nested bullet/ordered
lists, definition terms/definitions, code/quote/caption paragraphs and paragraph-preserving
readable fallbacks for tables (cell separators, no concatenation), notes, links, images, math,
Div/Figure and unsupported inline styles are preserved; raw HTML/XML is dropped and no `:::`
markers leak. Explicit pre-growth limits cover depth 256, 2,000,000 work ticks, 33,554,432 text
bytes, 67,108,864 output bytes, 65,536 rectangular table cells/spans and 4,096 queued notes,
with XML preflight charging escaped text/attributes, paragraph/run/list/note overhead before
model growth and a final package byte check; `--number-sections`/heading-numbering rejects
where it would change heading numbering. `merge_ast_documents` keeps a single safe fast path:
an empty target with `src.meta.len() <= 1` returns `src` directly; all other cases
(including multiple metadata entries with duplicate keys) use the original general merge
without a duplicated normalization loop, preserving duplicate-metadata regression tests.
Latest proof (`q32-typed-docx-proof/`, release SHA-256
`3a356a615ce804e11ddac275994847bcf2a54c5b2ae9bafee4a049df72bf0480`): check ok, lint 0 findings, **1656/1656** targeted app/package tests (+8 DOCX/routing
tests), **396/396** compression; compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI
differential **149/166 passed / 17 mismatched** with exact 166 IDs and **0/0** delta vs q31
(stderr raw 16); fixed+native **908/104**, original controlled-off **1548/276**, controlled on
**1667/318** (controlled 119/42), CLI oracle **166/166**, command oracle **1985/1985**, all
unchanged; strict kaizen passes. Synthetic fixture probe **46/46** passed: Markdown vs JSON
typed DOCX byte-identical and deterministic, six-entry ZIP integrity with `unzip -t`, every
XML part validated by `xmllint`, Pandoc 3.15 DOCX-to-JSON/plain readback verifies rich blocks,
styles, tables/notes/links/images/math/Div fallbacks and absence of markers/concatenation, plus
the 65,536-cell guard. Limitations/gaps: `pkg/docx` has no native table, footnote, link,
image, bookmark, math or extra style-definition model yet, so those remain readable fallbacks;
custom paragraph style IDs above survive only as raw style references and run formatting beyond
bold/italic is flattened; raw HTML/XML is dropped; DOCX input remains the minimal reader;
Document-input DOCX conversions keep the minimal IR mapper; no shared `pkg/docx` edits.

### Typed EPUB writer proof (item 33)

Typed AST inputs now route to EPUB through `TypedWriter.Epub` and
`epub/epub.blood`'s `render_epub_ast`, which renders a rich XHTML chapter through the
shared typed HTML/XHTML renderer (headings/IDs, nested lists, tables, notes, definition lists,
divs/figures, MathML math, code, links/images, local heading/footnote anchors) with XML-valid
attribute/class/escaping handling and wraps it in a well-formed XHTML document before feeding
the existing borrowed-`ChapterInput` `pkg/epub.write` API. Metadata title/lang come from the
typed AST, raw HTML is escaped as text in XHTML mode, and whole-chapter growth is checked
against the 67,108,864-byte chapter bound with overflow-safe escaped-length planning before
allocation. Latest proof (`q33-typed-epub-proof/`, release SHA-256
`8336e565348155c0bf79e92b7398dcdb1bc3ed117c5dc6c7b6ba8aac0ec47f00`): check ok, lint 0 findings, **1661/1661** targeted app/package tests (+5 EPUB/typed
tests), **396/396** compression; compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI
differential **149/166 passed / 17 mismatched** with exact 166 IDs and **0/0** delta vs q32
(stderr raw 16); fixed+native **908/104**, original controlled-off **1548/276**, controlled on
**1667/318** (controlled 119/42), CLI oracle **166/166**, command oracle **1985/1985**, all
unchanged; strict kaizen passes. Synthetic EPUB probe passed: deterministic repeated bytes,
`unzip -t` container integrity, all 4 XML/OPF/XHTML/NCX parts validated by `xmllint`,
XHTML contains heading/table/footnote/raw-HTML text and no `:::` leakage, and Pandoc 3.15
EPUB-to-JSON/plain readback preserves Header/Table/Note/CodeBlock/BulletList/OrderedList/
DefinitionList/BlockQuote/Link/Image/Math/Strong/Emph/Div tags and readable text. Limitations:
one chapter per archive; external image refs only (no embedded media); metadata identifier/
modified fixed to deterministic defaults, title/lang supported; no cover/fonts/title-page/
EPUB options; raw HTML/XML escaped/dropped as text in XHTML; no shared `pkg/epub` changes.


### EPUB 3 multi-chapter writer proof (item 35)

`epub/epub.blood` now emits a full deterministic multi-chapter EPUB 3.2/3.3 package
matching Pandoc 3.15's observable OCF layout (`EPUB/content.opf` 3.0, `EPUB/toc.ncx`,
`EPUB/nav.xhtml`, `EPUB/text/title_page.xhtml`, H1-split preamble/`ch001.xhtml`..,
`EPUB/styles/stylesheet1.css`, stored `mimetype` first) through `pkg/zip` while sharing
bounded XML output, metadata extraction, chapter splitting, TOC/NCX and versioned OPF
generation with `epub/epub2.blood` via `epub/common.blood` (EPUB 2 output/test
behavior unchanged). Added cross-chapter `#id` link rewriting through an ID-to-chapter
`std.Map`, `epub:type` footnote/noteref semantics, title-page metadata, header/before/after
include placement, original minimal bpandoc CSS, and bounds for 4,096 chapters/TOC entries,
131,072 IDs, recursion depth 128, work 2,000,000, pre-growth 64 MiB aggregate output and
document-wide overflow-safe 65,536-cell rectangular tables. Focused tests live in
`epub/epub_typed_tests.blood`. `epub/options.blood` resolves the six
`--epub-*` CLI options with bounded local metadata/cover/font loading and safe archive paths;
tests live in `epub/options_tests.blood`. Limits: external image refs only beyond cover
media; `--epub-embed-font` takes literal local font paths (no glob, resource-path lookup or
network fetch); EPUB splitting uses `--epub-chapter-level=1-6` (not `--split-level`);
`--split-level`/`--chunk-template` are implemented for `chunkedhtml`; legacy Document bridge
keeps `pkg/epub.write`.

### Shared Markdown/HTML optimizations proof (item 34)

The reviewed shared-optimization patch (SHA-256
`9213c7d921dc057ab04175ba6c57a428175e0a932f98ec4a8c783c76eb503bc0`) was integrated as
its own scoped step after typed EPUB, with byte-preserving fast paths for Markdown reader trim/
display/raw-line handling, inline text flattening and heading-ID base generation, plus HTML
text escaping/control handling, wrapping/layout, inline-leaf and fragment metadata-skip paths;
permanent regressions cover form-feed/VT/FF boundaries, control/noncharacters, wrap modes,
marker/CR/LF softbreaks and heading-ID uniqueness. Independent benefit was verified against
typed-alone (item 33) on the reviewed large Markdown fixture with the two proof release
binaries: HTML instructions **140.46M → 103.40M** (-26.4%), allocations **91.1K → 39.0K**,
wall median **12.04ms → 9.78ms**; EPUB instructions **150.69M → 114.52M** (-24.0%),
allocations **91.1K → 39.1K**, wall median **13.04ms → 10.41ms**, with byte-identical HTML
and EPUB outputs between typed-alone and typed+shared. The evidence differential matrix
also reported 1627 cases with 0 byte diffs (shared-only vs base and A+B vs typed-only).
Latest proof (`q34-shared-opt-proof/`, release SHA-256
`318b4d693a4ae3bc96c61e7df73de2f930f9692508f7c523dbd05b234aa94c83`): check ok, lint 0 findings, **1668/1668** targeted app/package tests (+7 shared
optimization regressions), **396/396** compression; compat **86/88** row-identical
(inventory mismatch vs 360B/628B); CLI differential **149/166 passed / 17 mismatched** with exact 166
IDs and **0/0** delta vs q33 (stderr raw 16); fixed+native **908/104**, original
controlled-off **1548/276**, controlled on **1667/318** (controlled 119/42), CLI oracle
**166/166**, command oracle **1985/1985**, all unchanged; strict kaizen passes. Limitations:
optimizations are byte-preserving fast paths for the documented inputs, not semantic changes;
force-form-feed/VT policy and raw-line non-ASCII fallback are carefully delegated/split;
hidden/internal or multi-input duplicate-metadata behavior remains covered by existing tests
and differentials rather than a new full fuzz matrix; no shared `pkg/` changes.

### ODT and OpenDocument parity proof (item 35)

The reviewed replacement patch (SHA-256
`d863587682c5749b282929da34199e7dbaaf309eee91351acdf503ab46ed4ddd`) adds ODT reader/
writer and OpenDocument parity fixes plus shared bounded template variable grouping:
ODT paragraph-style character properties apply to direct paragraphs/quotes/lists/
definitions/captions; formula parts emit valid one-`<mrow>`-root MathML with bounded
multiline `%% TeX:` annotations scanned linearly and round-tripped; header bookmarks and
duplicate anchor suppression preserve IDs; table header/definition styles/alignment/bookmarks
are emitted. OpenDocument gains native token highlighting spans for recognized languages
(with `--syntax-highlighting=none`), bounded 64 MiB output/1,000,000 token/pre-tokenization
line work guards, RTL direction styles from metadata/lang/Div, combined nested text-property
style runs and Figure/FigureWithCaption styles. Custom `--template` support for
`opendocument` runs on the typed-direct route (Document fallback otherwise) with
`$body$`, `$automatic-styles$`, `$abstract$` and ordered `-V` variables; shared
`tpl_entries_apply_variables` groups entries linearly in a `Map<str,u64>` with byte/node
bounds shared by highlight/reveal and OpenDocument template paths. Latest proof
(`q35-odt-odf-proof/`, release SHA-256
`dfc4300bdde96011afd54d26ebddfead78912757af3a2f299274bac37625fa8b`): check ok, lint 0 findings, **1679/1679** targeted app/package tests (+11
ODT/OpenDocument/template tests), **396/396** compression; compat **86/88** row-identical
(inventory mismatch vs 360B/628B); CLI differential **149/166 passed / 17 mismatched** with exact 166
IDs and **0/0** delta vs q34 (stderr raw 16); fixed+native **908/104**, original
controlled-off **1548/276**, CLI oracle **166/166**, command oracle **1985/1985** unchanged;
controlled on **1678/307** with controlled 161 **130/31** (**+11/0**:
`11301.md#1`, `11301.md#2`, `11301.md#3`, `11301.md#4`, `2623.md#1`,
`opendocument-styles.md#1`, `opendocument-styles.md#2`, `opendocument-styles.md#3`,
`opendocument-styles.md#4`, `opendocument-styles.md#5`, `opendocument-styles.md#6`);
strict kaizen passes. Probes: rich OpenDocument byte-identical to Pandoc 3.15; rich ODT ZIP
valid, all XML parts `xmllint` clean, Pandoc ODT readback tags match with only 17 diff lines
(embedded image transport/attrs and code whitespace); `2623.md#1` oracle byte-match;
highlight matrix (python/txt/unknown/json/rust/none) exact; multi-element formula XML and
4,000-line annotation roundtrip clean; repeated 256/distinct 512 `-V` template probes and
RTL template byte parity; 900,000-byte highlighted line and 850,000-line block fail cleanly
exit 64 with 0 output bytes. Limitations/gaps: ODT images remain external refs only (no
embedded media/width/height), ODT writer code is plain without token spans, ODT reader
paragraph-style character properties are not applied inside table cells and headings bypass
paragraph-style wrapping; OpenDocument remains writer-only, while FODT has a separate typed
reader/writer with an independently authored minimal ODF 1.3 stylesheet (not Pandoc's
`reference.odt` / `data/odt/styles.xml`), so exact `<office:styles>` CSS/metrics differ while
XML structure, body content, and round-trips match; custom templates expose the documented fragments/variables and separate abstract-style pass
rather than full Pandoc template metadata; highlighter covers its existing language subset
(unknown falls back plain); shared Pandoc ODT reader inline/display math, table alignment
and definition-list limitations remain; no shared package edits.

### LaTeX writer fidelity proof (item 36)

The reviewed LaTeX writer patch (SHA-256
`97bfdb5b8e0979a6870f7d9d34942521c5570cf1449a07d491c2539c8fc6df0e`) adds bounded writer
fidelity while preserving all earlier highlight modes/routing: HTML and RST inputs route
through the direct typed LaTeX writer; idiomatic/highlighted inline code uses collision-free
inline delimiters with safe escaped fallback; pipe escaping via `\VerbBar{}` and CR/LF
preservation; dangerous idiomatic/Verbatim closing-environment fallback; nested table-note
parent-first ordering with bounded deferred-note accumulation; math comment line endings and
display-environment handling; percent-decoded URL/ID anchor links with soul `\mbox`
wrappers; longtable repeat-caption/id-only-caption/zero-column/linebreak-cell layout and raw
caption wrapping; standalone preamble detection for inline `\VERB`, `\Verbatim`
(including `\VerbatimFootnotes`) and `Shaded` fallback when highlighting is disabled.
Latest proof (`q36-latex-writer-proof/`, release SHA-256
`abf3281bc51130be88ae603375fae1c4a77297e66122f857778f73585d9a035e`): check ok, lint 0 findings, **1691/1691** targeted app/package tests (+12
LaTeX/routing tests), **396/396** compression; compat **86/88** row-identical (inventory mismatch vs
360B/628B); CLI differential **149/166 passed / 17 mismatched** with exact 166 IDs and **0/0**
delta vs q35 (stderr raw 16); fixed+native **908→916 passed / 96 mismatched** (+8 baseline:
`2874.md#2`, `4254.md#1`, `4558.md#1`, `4558.md#2`, `5340.md#1`, `7272.md#1`,
`8219.md#1`, `9350.md#1`); original **1548→1566 / 258** and controlled-on
**1678→1696 / 289** with exact **+18/0** IDs from the reviewed report
(`2874.md#2`, `4254.md#1`, `4558.md#1`, `4558.md#2`, `5340.md#1`, `7272.md#1`,
`8219.md#1`, `9350.md#1`, `11936.md#1`, `1629.md#1`, `3422.md#1`, `4880.md#1`,
`5420.md#1`, `6360.md#1`, `6821.md#1`, `7497.md#1`, `7497.md#2`, `9366.md#1`),
0 losses; controlled 161 unchanged at 130/31; CLI oracle **166/166**, command oracle
**1985/1985**; strict kaizen passes. Limitations/gaps: no local TeX engine is installed, so
validation is exact-output/static/oracle comparison rather than real TeX compilation;
remaining LaTeX writer mismatches include the documented disabled/unknown macro, table/quote
and smart-punctuation edge cases (the 14 writer-target residual IDs in the reviewed report);
bounded note/table/output/depth limits still reject oversized inputs; no shared package
changes.

### Native Org reader fidelity proof (item 37)

The reviewed Org reader patch (SHA-256
`2802503322e2d82b6af66ab51671ffb2cdf428cd2da06e9fbf051399214a0ba9`) extends
`org/ast.blood` with math/LaTeX environments, inline `src_lang[...]{...}` code/export
omission, abstract metadata and case-preserving custom blocks, bare/absolute `file:` link
URIs, block-aware list indentation/looseness, display-column grid-table slicing/alignment/
blank-line/nested/zero-column edges, pipe-cell bounds and shared inline work budgets; Org
Markdown/LaTeX/eligible HTML outputs route through the typed reader/writer while legacy
outputs keep the structural subset. Latest proof (`q37-orgfid-proof/`, release SHA-256
`4bdcdea412e840f4676748ceb4454123d2196f5069ce30eec727cc4ed423a382`): check ok, lint 0 findings, **1695/1695** targeted app/package tests (+4
Org/routing tests), **396/396** compression; compat **86/88** row-identical (inventory mismatch vs
360B/628B); CLI differential **149/166 passed / 17 mismatched** with exact 166 IDs and **0/0**
delta vs q36 (stderr raw 16); fixed+native **916→930/82** (+14 baseline); original
**1566→1581/243** and controlled-on **1696→1711/274** with exact **+15/0** IDs (`10836.md#1`, `11188.md#4`, `3314.md#1`, `3499.md#1`, `4186.md#2`, `4885.md#1`, `6441.md#1`, `8201.md#1`, `8204.md#2`, `8204.md#3`, `8302.md#1`, `8659.md#1`, `8659.md#2`, `9042.md#1`, `9042.md#2`);
controlled 161 unchanged **130/31**; CLI oracle **166/166**, command oracle **1985/1985**;
strict kaizen passes. Limitations/gaps: typed Org reader AST matches Pandoc exactly on the
reviewed bucket IDs; the four remaining excluded CLI rows (`7329.md#4`, `9279.md#2–4`)
have exact reader ASTs and differ only in typed-Markdown writer formatting (citation suffix
bracket/multiline simple-table layout); malformed/irregular grid rows that Pandoc coalesces
differently remain a documented subset limit; stress probes confirm linear scanning and
bounded pipe/work caps; writer fidelity beyond reader-required paths remains out of scope; no
shared package changes.

### Native DOCX table model proof (item 38)

The reviewed `pkg/docx` table patch (SHA-256
`4900652309b365b1bb84dba210db019bf1745a3fc1aad5f951ec26056a56d14a`) and bpandoc native
DOCX table patch (SHA-256
`701922e392e81b510130e30a9f23266d458c64917647e969c17a4f4461f54438`) were integrated
together as one buildable change: `docx.Document` now uses ordered `blocks`
(paragraphs/tables) instead of flat `paragraphs`, and every pkg/app caller and test was
updated (`pkg/docx`, `office/ast_docx.blood`, `office/from_docx.blood`,
`office/to_docx.blood`, office tests/routing). Typed Markdown/JSON DOCX tables preserve
block order, rich cell runs/lists/nested tables, `w:tblHeader` header rows,
`w:gridSpan`/`w:vMerge` rectangular colspan/rowspan with continuation cells, effective
cell/column `w:jc` alignment, captions as preceding `TableCaption` paragraphs and
`w:gridBefore`/`w:gridAfter` padded empty cells on read; legacy `from_docx` flattens
tables to readable ` | ` paragraphs omitting padded empties. Pre-growth bounds cover
65,536 rectangular table cells/spans, nested package table depth 256, 2,000,000 aggregate
package validation/render work, 67,108,864 pre-growth document XML and reader work
2,000,000, plus existing paragraph/run/list/note/text output bounds. Latest proof
(`q38-docx-tables-proof/`, release SHA-256
`78bb2bf624a6f9f2461eec59f7fc0ccec003bb121f07c4d514ed93f9326934ee`): check ok, lint 0 findings, **1708/1708** targeted app/package tests (+13
pkg/app DOCX table tests; pkg/docx tests included in the suite), **396/396** compression;
compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI differential **149/166 passed /
17 mismatched** with exact 166 IDs and **0/0** delta vs q37 (stderr raw 16); fixed+native
**930/82**, original **1581/243**, controlled on **1711/274** (controlled 130/31), CLI oracle
**166/166**, command oracle **1985/1985**, all unchanged; strict kaizen passes. DOCX table
probe **30/30** passed: deterministic ZIP/XML with all six parts `unzip -t`/`xmllint`
clean, native w:tbl/header/grid/alignment/rich runs/block order, spans/nested table/caption
markup, Pandoc 3.15 DOCX readback of Table/Strong/Emph/alignment/rowspan/colspan/nested
table/block order, non-table byte/readback identical to prerequisite, grid omission padding
and legacy fallback, 65,536-cell accept and over-limit/malformed span/sibling overflow exit 64
with zero output. Remaining gaps: native notes, links, images, bookmarks and math still need
shared `pkg/docx` model extensions; `TableBody.head`/foot rows emit as normal rows
(OOXML lacks intermediate row flag, matching Pandoc's writer); captions are paragraphs rather
than `w:tblCaption`; table widths/styles are defaults; custom paragraph style IDs beyond
Heading/List/Normal remain raw references; raw HTML/XML dropped.

### App-only ordered delimiter and list looseness proof (item 39)

The reviewed app-only patch (SHA-256
`98683d69a22922d7a29b154bf81cd9dc1bbef1fc21957b6e7c9d2a973dcec85c`) fixes typed
Markdown/CommonMark/GFM list semantics without touching shared `pkg/md` or importing
public #1113: item source spans distinguish loose parent paragraphs, blank lines inside
nested lists/quotes/divs and Pandoc empty-item/ends-with-list tightness rules, and the
CommonMark-family reader derives ordered `Period` vs `OneParen` delimiters from source
event spans. The 114-probe matrix fixed 6 IDs with 0 regressions on pristine 67ccfe17 (and
10 fixed/0 regressed with the excluded scanner variant). Latest proof
(`q39-residuals-proof/`, release SHA-256
`8552a4ec8297ad49885cabab22c0506b345eea536f3fda0835ef9f5bb55f3b34`): check ok, lint 0 findings, **1710/1710** targeted app/package tests (+2
CommonMark/Markdown reader tests), **396/396** compression; compat **86/88** row-identical
(inventory mismatch vs 360B/628B); CLI **149/166** exact 166 IDs **0/0**; fixed+native **930/82**,
original **1581/243**, controlled on **1711/274** (130/31), CLI oracle **166/166**, command
oracle **1985/1985**, all 0 deltas vs q38; strict kaizen passes. Limitations: shared scanner
residuals remain for mixed bullet markers, nested empty items after blank lines, indented
empty-item continuations and empty-bullet code blocks (requires `pkg/md` scanner/event
changes, intentionally not modified here); this logic must be preserved by later reader
extension reconciliation including `four_space_rule`; no shared package changes.

### Writer extension semantics proof (item 40)

The reviewed writer-extensions patch (SHA-256
`ac080290aec44ee1e1dfda94b0bc876ba073784cf79bf05b30ddfeb0022ccd41`) adds scoped
writer output-extension semantics without altering reader allowlists: Markdown-family writer
specs share `format_spec` (Markdown full implemented switch inventory including
`four_space_rule`, `gutenberg`, `smart`, `mark`, raw/TeX/attribute/table/figure/
span/code/div/emoji/wikilink/script switches; strict 5-switch allowlist; plain
`four_space_rule`/`gutenberg`/`smart`), Typst/LaTeX/RST `smart` toggles, HTML inert
`smart`/`raw_html` plus `empty_paragraphs`, and bounded pipe-table output preflight
(exact UTF-8 byte/padding/separator/caption widths before growth, 4,000,000 work cap) and
typed standalone Markdown/MarkdownStrict TOC lists (65,536 entries, 1,000,000 inline visits,
4,000,000 scan/output bytes). Item 36 LaTeX fidelity, EPUB XHTML handling, highlight modes,
item 39 list logic and all routing were preserved during reconciliation. Latest proof
(`q40-writer-ext-proof/`, release SHA-256 `051f264d2b669193ef99ead3530237c6113d0d39c4d9fcda07fd9af32239510a`): check ok, lint 0 findings,
**1722/1722** targeted app/package tests (+12 writer-extension tests), **396/396**
compression; compat **86/88** row-identical (inventory mismatch vs 360B/628B); CLI **149/166** exact
166 IDs and **0/0** delta vs q39 (stderr raw 16); fixed+native **930/82** unchanged vs q39;
original controlled-off **1631/193** and controlled-on **1762/223** with exact **+50/0**
original and **+51/0** controlled IDs from the reviewed target list (including
`11046.md#1` controlled; 0 losses); combined vs 67ccfe17 baseline +83 original/+95
controlled IDs with 0 losses; controlled 161 **131/30**; CLI oracle **166/166**, command
oracle **1985/1985**; strict kaizen passes. Limitations/gaps: 14 writer-target residuals
remain reader/input-route cases (`2228.md#1`, `4529.md#1`, `6958.md#1`,
`7743.md#6`, `7743.md#8`, `7847.md#1`, `8689.md#1`, `9047.md#2/#3`,
`emoji.md#1/#2`, `macros.md#1/#6/#7`); standalone GFM/CommonMark TOC remains rejected
exit 64; pipe-table overflow rejects exit 64 instead of unbounded padded output; legacy
Document-IR plain path flattens AST Quoted nodes to ASCII (plain `smart` writer-real on
smart-punctuation text); no shared package edits.

### Muse reader/writer proof (item 41)

The reviewed Muse parity patches (01 code SHA-256
`36f3b3e831b76e601461f7a3cef37606f02dcf8db9961f0a1f594c7759642ff2`, 02 tests
`7032bc2e0fd64a2125dc6b7c817023482fa5142b5887ec369522337fe57e5aea`, 03 docs
`26aa25b41f0912c141097d370f164949c65ebb2b83711b49da7ba495dbc0461c`) add app-local
typed Muse reader/writer/options (`muse/options.blood`, `muse/reader.blood`,
`muse/writer.blood`), `TypedReader.Muse`/`TypedWriter.Muse` routing, five plus-wins
extensions (`amuse`, `ascii_identifiers`, `auto_identifiers`,
`east_asian_line_breaks`, `gfm_auto_identifiers`), `.muse` inference and truthful
`--list-extensions=muse`; the upstream harness classifier admits Muse specs only, with no
exclusion changes. Latest proof (`q41-muse-proof/`, release SHA-256
`ef5ae7317976f084617e1ff94aeebb1046f043be4e16679fd981d087aa19e31b`): check ok, lint 0 findings, **1730/1730** targeted app/package tests (+8 Muse
tests), **396/396** compression; compat **86/88** (Muse inventory rows 244B/394B vs
360B/628B, otherwise unchanged); CLI **149/166** exact 166 IDs **0/0** vs q40; fixed+native
**930/82** unchanged; controlled-off **1635/189** (+4/0) and controlled-on **1766/219**
(+4/0; controlled 161 **131/30**) with exactly `4172.md#1`, `4172.md#2`,
`5107.md#1`, `5107.md#2` gained and 0 losses; cumulative vs 67ccfe17 **+87 original
(+1548→1635) / +99 controlled (+1667→1766)** with 0 losses; CLI oracle **166/166**, command
oracle **1985/1985**; strict kaizen passes. Focused oracle probes: reader **228/228**,
writer JSON **18/18**, writer roundtrip **227/232** (same 5 known mismatches), routes
**10/12**, wrap **5/5**. Limitations: generic exit-64 malformed input diagnostics; inspected
edge gaps remain 3 indented note-continuation block markers and 2 Unicode grid cases failing
closed, plus 5 writer roundtrip list/table/note-definition mismatches; legacy Muse→plain
DefinitionList indentation and md→muse quote/example literal wrapping remain outside the
direct typed path; custom Muse templates unsupported; no shared package edits.

### Reader extensions proof (item 42)

The reviewed reader-extensions patch (SHA-256
`711c76cab9567d8651b3414959e4544c38ce0f38582292679e17a3bd7829b900`) adds
reader-side extension semantics reconciled with item 36 LaTeX, item 39 list fixes
(including explicit `four_space_rule`), item 40 writer extensions and item 41 Muse routing:
then-current 42 reader toggles at this proof; now 44 listed / 44 accepted (alerts, curated 208-entry/215-shortcode emoji subset per
`shared/emoji.blood`, `==mark==`, wikilinks title order, TeX backslash math, bare autolinks,
spaced references, `space_in_atx_header`, `lists_without_preceding_blankline`,
`four_space_rule`, ASCII heading IDs and bounded `rebase_relative_paths`), 26 CommonMark-family
toggles (curated emoji, bounded indexed `sourcepos`, wikilinks), five HTML reader toggles
(`smart`, `raw_html`, `raw_tex`, `native_spans`, `empty_paragraphs`) and LaTeX
`latex_macros`; Markdown rebasing reuses the 500,000-byte aggregate output limit and
over-budget multi-file/`--file-scope` invocations fail atomically with exit 64 and no output.
Latest proof (`q42-reader-ext-proof/`, release SHA-256
`2c4070d1f6945b9a961b1f67bb2d72986dbcff605429f7820c42a33efd68766c`): check ok, lint 0 findings, **1745/1745** app/package tests (+15),
**396/396** compression; compat **86/88** row-identical to q41; CLI **149/166** exact 166 IDs
**0/0**; fixed+native **931/81** (+1 `gfm.md#4` native) vs q41; controlled-off **1674/150**
(+39/0) and controlled-on **1807/178** (+41/0; controlled 161 **133/28**) vs q41, with all 37
expected controlled target IDs and 35 original target IDs passing; cumulative vs 67ccfe17
**+126 original / +140 controlled**, 0 losses; synergy with item 40 writer extensions adds
`9047.md#2/#3` and `emoji.md#1/#2`; command oracle **1985/1985**; strict kaizen passes.
Rebase probes: multi-file and `--file-scope` each exit 64 with 0 stdout bytes, exact stderr
and no `-o` output on exhaustion; success paths exit 0 with each target rebased exactly once.
Limitations: CommonMark sourcepos is approximate/unannotated for list/quote container
wrappers, non-paragraph/heading blocks and punctuation-split inline tokens; emoji remains a
curated subset (unknown shortcodes literal); over-budget rebase exits 64 and does not normalize
`..`; residual `7743.md#3` still differs (`mark` writer to RST).

### Typed Markdown table fidelity proof (item 43)

The reviewed table-fidelity patch (SHA-256
`cbe42f5b8d0aa063f154c1b1832f19a317992ae477ceadc9b32e7189bc16e809`) and combined writer
table-semantics patch (SHA-256
`f6a565ea8bc7f9a682f13cf3f1276c45514a65ae820003011007af7220f7c567`) extend the direct
Markdown reader to preserved table captions before/after tables (including attribute-only
captions), header-derived alignment and relative widths for multiline/simple tables,
canonical grid separator/span/block-cell parsing, degenerate/mismatched pipe headers and
bounded repeated caption scans; the LaTeX writer emits table caption/header/foot/body cell
semantics (unnumbered/pretty captions, minipage cells, line breaks, soft breaks) while
preserving items 36/39/40/41/42. Latest proof (`q43-md-tables-proof/`, release SHA-256
`0e625eadd91de95250b19717814d32818e2e56e4edeb56861900f4651d76d226`): check ok, lint 0
findings, **1752/1752** app/package tests (+7), **396/396** compression; compat **86/88**
row-identical to q42; CLI **149/166** exact 166 IDs **0/0**; fixed+native **940/72**
(+9/0) vs q42; controlled-off **1685/139** (+11/0) and controlled-on **1820/165**
(+13/0; controlled 161 **135/26**) vs q42, with all 25 focused table/caption/Latex target
IDs passing (including `1023.md#1/#2/#3`, `11795.md#1/#2`, `5116.md#1`,
`5367.md#1`) plus controlled `pandoc-citeproc-160.md#1` and
`pandoc-citeproc-175.md#1`, 0 losses; cumulative vs 67ccfe17 **+137 original / +153
controlled**, 0 losses; command oracle **1985/1985**; strict kaizen passes. Limits:
grid/pipe/multiline table dimensions and repeated caption scans remain bounded;
table-cell grids reject over-limit cells; no shared package edits.

### Typed Markdown writer parity proof (item 44)

The reviewed writer patch (SHA-256
`2cf242b906ca94f22c32c78f0d463ae478057bee1347ab5786a44286cd95848a`) is reconciled with
item 40 writer extensions and item 43 table fidelity: citation author/suffix/brace handling,
metadata notes, fence CRLF/lone-CR handling, padded multiline/grid work bounds, table cell
reflow/width/narrowing semantics with real notes/references emitted once and no recursive
grid-cell re-render, and Pandoc multiline-table row spacing (single-row trailing blank,
blank lines between multiple body rows). Latest proof (`q44-mdwriter-proof/`, release
SHA-256 `b502d07d83f9809e72afd54f8b43c9af5e71d90a95d6a9424c1dfc3ade2ef535`): check ok,
lint 0 findings, **1764/1764** app/package tests (+12), **396/396** compression; compat
**86/88** row-identical to q43; CLI **149/166** exact 166 IDs **0/0**; fixed+native
**953/59** (+13/0) vs q43; controlled-off **1698/126** (+13/0) and controlled-on
**1833/152** (+13/0; controlled 161 **135/26**) vs q43, with all writer 6 and Org 19
target IDs and all item 43 target IDs passing, including `7329.md#4` and
`9279.md#2/#3/#4`, 0 losses; cumulative vs 67ccfe17 **+150 original / +166 controlled**,
0 losses; command oracle **1985/1985**; strict kaizen passes. Limits: grid narrowing
reflows already-rendered lines to avoid recursive re-rendering; simple-table
`wrap=preserve` SoftBreak remains baseline behavior; bounded table work/cells; no shared
package edits.

### Typed man writer proof (item 45)

The reviewed man-writer patch (SHA-256
`c850ae18d038a5b72babae9e02a60017f3b29fb0efde6198820a105a2bc2592c`) adds the native
typed-AST roff writer routed through `TypedWriter.Man` for typed and Document inputs,
preserving the legacy depth bound and quote transitions through a local adapter: headings,
paragraphs, inline formatting/escaping, nested/ordered/definition lists with continuation
blocks and non-paragraph `.RS`, typed tables (`tab(@)`, header bolding, alignment/widths,
row/column spans, cell paragraphs `.sp`, lists `.PD 0`, line-start `T}`/dot escaping),
math/links/notes, standalone metadata and `-V` variables, with pre-growth work/output/
note/escape bounds and overflow-safe 65,536-cell tables. Latest proof (`q45-man-proof/`,
release SHA-256 `c4b26280015c193d1bd5d74c13bfd29ae97da384e1b16480a23bdef0f3447a16`): check ok, lint 0 findings, **1769/1769** app/package
tests (+5), **396/396** compression; compat **86/88** row-identical to q44; CLI
**149/166** exact 166 IDs **0/0**; fixed+native **964/48** (+11/0) vs q44; controlled-off
**1710/114** (+12/0) and controlled-on **1845/140** (+12/0; controlled 161 **135/26**)
vs q44, with all 12 man targets passing (including `man-writer-table-cells.md#1`,
`man-writer-term-links.md#1`, `5620.md#1`, `9943.md#1/#2`), 0 losses; cumulative vs
67ccfe17 **+162 original / +178 controlled**, 0 losses; command oracle **1985/1985**;
strict kaizen passes. Limits: exotic groff escapes outside the man subset and malformed RTF
`\bin` edges remain; bounded output/work/notes/tables; no shared package edits.

### CLI metadata/variable precedence proof (item 46)

The reviewed CLI precedence patch (SHA-256
`9f09701f154309230bb0d5a6e4b2a824153ba8bf0e24c2fff34ee4b2eba2113e`) preserves repeated
`-M`/`-V` order as ordered lists, scalar-only pagetitle/title fallback with input-stem
behavior, raw template variables distinct from escaped metadata, default HTML/LaTeX title
list rendering, and custom-template list interpolation/loops while reconciling items
36/40 and later routing. Latest proof (`q46-cli-prec-proof/`, release SHA-256
`7a8683e58bfa8a9efb3735e82deda4bb59eee683cfbf3cc6dad1e9f90758d388`): check ok, lint 0 findings, **1773/1773** app/package tests (+4), **396/396**
compression; compat **86/88** row-identical to q45; CLI **151/166** with precedence **44/44**
and **+2/0** exact gains `prec-metadata-title-repeat` and
`prec-variable-pagetitle-last` (0 losses); upstream fixed+native **964/48**,
controlled-off **1710/114** and controlled-on **1845/140** (controlled 161 **135/26**)
all row-identical **0/0** to q45; cumulative vs 67ccfe17 **+162 original / +178
controlled**, 0 losses; command oracle **1985/1985**; strict kaizen passes. Limits:
bounded app-local template/YAML/writer subset; raw CLI variable strings remain unsanitized
template HTML; remaining 15 CLI mismatches are truthful inventory/help/list-action cases;
no shared package edits.

### Standalone TOC, numbering, and attribute proof (item 47)

The reviewed incremental TOC/attribute patch (SHA-256
`496e758cfa5520df959325e94b623ef676cd49cd628ba6cfa8da15589fcd3676`) adds standalone
list TOCs and section numbering across Markdown/MarkdownStrict/GFM/CommonMark/CommonMark_x/
plain and templates (including `$toc$` placement, depth, offsets, skipped-level counters,
unnumbered/unlisted filtering, dialect link/span attributes and GFM auto-IDs), strict
pre-growth TOC budgets (plain ASCII expansion/indentation/wrapping/links, Markdown long-ID
and scan bounds), source-order `id=`/`class=` attribute normalization with dialect-specific
precedence/duplicates, and typed MarkdownStrict/CommonMark_x template bodies while keeping
HTML direct/template output byte-identical. Latest proof (`q47-toc-proof/`, release SHA-256
`a027fc2ded10937f79960e0aea1dabf7e9907f3735c5e43ec238f41d97cf1586`): check ok, lint 0 findings, **1781/1781** app/package tests (+8), **396/396**
compression; compat **86/88** row-identical to q46; CLI **151/166** exact 166 IDs **0/0**;
fixed+native **964/48** row-identical **0/0**; controlled-off **1715/109** (+5/0) and
controlled-on **1850/135** (+5/0; controlled 161 **135/26**) vs q46, exact gains
`5967.md#1`, `8131.md#1`, `8131.md#3`, `8402.md#1`, `toc.md#1`, 0 losses;
cumulative vs 67ccfe17 **+167 original / +183 controlled**, 0 losses; command oracle
**1985/1985**; probes exact: list numbering **180/180**, toggles **12/12**, HTML
preservation **27/27**, TOC extensions **137/137**, new formats **31/31**, templates
**43/43**, Markdown TOC **17/17**, attribute readers/markdown **25/25** and **22/22**,
stress **11/11**, plain+smart template byte-identical. Limits: HTML direct/template
semantics unchanged from q46; legacy Document plain routes keep prior flattening behavior;
TOC budgets reject over-limit work/output; no shared package edits.

### Typed DOCX input reader proof (item 48)

The reviewed app-only DOCX reader patch (SHA-256
`602dc8352c015d313ed0c565c1ffa894bc1bc90326ea4f86fc37bb3d6646cfc4`) adds `TypedReader.Docx` and
`parse_docx_ast`/`docx_document_to_ast` in `office/from_docx.blood` over
`pkg/docx`: ordered paragraphs/tables, headings with collision-safe unique IDs
(per-base next-suffix cursors, explicit suffixed-ID conflict checks and 8,388,608-byte
generated-candidate budget), merged nested Strong/Emph runs, nested lists,
`TableCaption` captions, `w:tblHeader` header partitions, body-derived
`w:jc` alignment, spans, nested tables and padded `w:gridBefore`/
`w:gridAfter` cells; legacy `parse_docx` plain/Document fallback stays
unchanged and malformed archive/XML diagnostics remain exact. Latest proof
(`q48-docx-reader-proof/`, release SHA-256
`602dc8352c015d313ed0c565c1ffa894bc1bc90326ea4f86fc37bb3d6646cfc4`): check ok, lint 0 findings, **1789/1789** app/package
tests (+8), **396/396** compression; compat **86/88** row-identical to q47; CLI
**151/166** exact 166 IDs **0/0**; fixed+native **964/48** and controlled-off **1715/109**
row-identical **0/0**; controlled-on **1851/134** (+1/0, controlled 161 **136/25**) with
`11989.md#1` fixed and 0 losses; cumulative vs 67ccfe17 **+167 original / +184
controlled**, 0 losses; command oracle **1985/1985**; strict kaizen passes. Focused DOCX
tests **19/19** (including interleaved/2,500 repeated/long-base heading-ID bounds),
routing **25/25**, Beamer CLI **4/4**. Limits: `pkg/docx` model gaps remain grid
widths, `w:tblLook`/style first-row hints, Title/Subtitle metadata, field/SEQ
captions, bookmarks/images/footnotes/media and post-table captions; no shared package
changes.

### Typed LaTeX reader fidelity proof (item 49)

The reviewed LaTeX reader patch (SHA-256
`1cfb3f40f7dd95158140f8b448a9e17b01510894dfa5273e7387596f24aa7889`) preserves item
42 explicit extension options/routing and adds post-macro-expansion deferred footnote
resolution (macro-defined marks/notes, unresolved marks as empty Str, bounded linear
literal/verbatim/URL-preserving scans and pre-growth budgets), SI uncertainty/`\pm`/
short-unit/sign normalization with trimmed trailing zeros, Beamer `\alert` spans,
apacite angle-prefix citations with non-breaking-space suffix text, `\let`
point-of-definition builtin aliases and `\b` accents, xparse `c`-type
verbatim environment arguments (U+2423 visible spaces, literal percent/math, line breaks),
passthrough verbatim-escape decoding, and display-math environments joined inline in
paragraphs/table cells with paragraph-column multicolumn alignment under bounded
work/depth pre-growth guards. Latest proof (`q49-latex-reader-proof/`, release SHA-256
`7989612c8d479fd4d123fac0712ee53932f5a5612e3d20783ed6ab9dc4545c27`): check ok, lint 0 findings, **1797/1797** app/package
tests (+8), **396/396** compression; compat **86/88** row-identical to q48; CLI
**151/166** exact 166 IDs **0/0**; fixed+native **970/42** (+6/0) vs q48; controlled-off
**1721/103** (+6/0) and controlled-on **1857/128** (+6/0; controlled 161 **136/25**) vs
q48, exact gains `11936.md#2`, `11936.md#3`, `4091.md#1`,
`6620.md#1`, `latex-apacite-cite.md#1`, `macros.md#3` (and
`8179.md#1` passing), 0 losses; cumulative vs 67ccfe17 **+173 original / +190
controlled**, 0 losses; command oracle **1985/1985**; strict kaizen passes. Limits:
pre-existing unknown raw-TeX classification and a few downstream writer/legacy-route
residuals remain (`macros.md#5`, `11342.md#1`, `latex3-usrguide.md#18`,
`latex3-usrguide.md#17`); no shared package/routing/writer changes.

### Markdown line_blocks proof (item 50)

The reviewed incremental `line_blocks` patch (SHA-256
`d8df34dee3abe15d894f0db9753a0b56a535f498d949c4bc82210359432b1c6f`) adds the
43rd Markdown reader toggle: marker syntax (`|`/`| `), one optional marker
space, leading spaces as NBSP, trailing trim, blank rows, indented continuations with
block-like masking, quote/list containers, lazy continuations and pipe-table precedence;
pre-growth budgets (65,536 lines / 16,000,000 bytes including NBSP expansion) and
allocation-free marker/trigger preprocessing preserving the item 40/42/43/44 fast paths,
lists, tables, heading attrs and toggle behavior. Latest proof (`q50-line-blocks-proof/`,
release SHA-256 `d74181c7fdb7ebd561a769fb9595349025008f7312f832ba629d0e3966cb9b4c`): check ok, lint 0 findings,
**1801/1801** app/package tests (+4), **396/396** compression; compat **86/88** row-identical
to q49; CLI **151/166** exact 166 IDs **0/0**; fixed+native **972/40** (+2/0) vs q49;
controlled-off **1723/101** (+2/0) and controlled-on **1859/126** (+2/0; controlled 161
**136/25**) vs q49, with all six `line_blocks` target IDs passing
(`2103.md#1`, `3511.md#2`, `4743.md#2`, `7216.md#1`,
`8853.md#1`, `9478.md#1`; `2103.md#1` and `7216.md#1`
newly gained), 0 losses; cumulative vs 67ccfe17 **+175 original / +192 controlled**,
0 losses; command oracle **1985/1985**; strict kaizen passes. Limits: line-block semantic
fallback on over-budget input remains a paragraph (bounded), pipe-table precedence and
block-like masking follow the documented subset; no shared package edits.

### LaTeX JATS routing proof (item 51)

The reviewed incremental routing patch (SHA-256
`7ffc83f3a7dad406edcb3fc9372d417980a060255b94ac118b2212a6635c743f`) enables
direct typed LaTeX reader routing for the JATS output family (`jats`,
`jats_archiving`, `jats_publishing`, `jats_articleauthoring`) through
the complete-AST JATS writer, preserves template/Lua filter gates and routes JATS citeproc
through the typed citeproc path. Latest proof (`q51-jats-routing-proof/`, release
SHA-256 `89b3ac943c29cb42d87bc1a944384888b77811e3946666c6de2fdf6306d6d331`): check ok, lint 0 findings, **1802/1802**
app/package tests (+1), **396/396** compression; compat **86/88** row-identical to q50;
CLI **151/166** exact 166 IDs **0/0** (oracle self-check **166/166**; transient first
self-check timeout superseded by retry log); fixed+native **972/40** row-identical
**0/0**; controlled-off **1724/100** (+1/0) and controlled-on **1860/125** (+1/0;
controlled 161 **136/25**) vs q50, exact gain `11342.md#1`, 0 losses; cumulative
vs 67ccfe17 **+176 original / +193 controlled**, 0 losses; command oracle **1985/1985**;
strict kaizen passes. Limits: LaTeX direct output remains legacy/gated (`macros.md#5`
and `latex3-usrguide.md#18` residuals), plain table grid layout remains on the
Document bridge, and no shared package changes.

### LaTeX reader/routing fix proof (item 52)

The reviewed incremental reader/routing patch (SHA-256
`4f7081dad326a48fffc7dff79dcc7397b66e5eeec7f4af4e3a66bc7f05146c4b`) adds
delimiter-aware paragraph scanning that skips escaped dollars, inline verbatim spans,
comments and multiline math with bounded cross-paragraph no-close caching, out-of-band
protected theorem-title macro expansion at use, and enables typed LaTeX routing for
`latex` output and the `plain` Document bridge while preserving typed citeproc
and Lua/template route gates; item 42 explicit `latex_macros` options remain wired
through preprocessing. Latest proof (`q52-latex-reader-fix-proof/`, release SHA-256
`a081bb9badaae40a440fdea7750b2f896078abbba2c4bd6b319a3f6a1de642d0`): check ok, lint 0 findings, **1807/1807** app/package
tests (+5), **396/396** compression; compat **86/88** row-identical to q51; CLI
**151/166** exact 166 IDs **0/0** (oracle self-check **166/166**); fixed+native
**974/38** (+2/0) vs q51; controlled-off **1727/97** (+3/0) and controlled-on
**1863/122** (+3/0; controlled 161 **136/25**) vs q51, exact gains
`latex3-usrguide.md#18`, `macros.md#5`, `4529.md#1` with
`5010.md#1`, `11608.md#1`, `4134.md#3`, `11342.md#1`
retained, 0 losses; cumulative vs 67ccfe17 **+179 original / +196 controlled**, 0 losses;
command oracle **1985/1985**; strict kaizen passes. Limits: plain table grid layout still
uses the Document renderer; pre-existing raw-TeX/literal edge residuals and remaining
downstream writer residuals stay documented; no shared package edits.

### Typed citeproc parity proof (item 53)

The reviewed app-only citeproc patch (SHA-256
`5b4f76ed6d0c0056be4392ea6af88d24a92db5ac3234519fd617a2cda2db6a7a`) adds Org and
Org citations output routes, brace-delimited and integrated locator parsing (labels,
ranges, escaped brackets, suffix splitting, ibid/subsequent positions, abbreviation NBSPs),
author grouping and stable key-precomputed sorting with bounded Latin-script collation
(common diacritics/combining marks, Spanish ñ, French backward secondary, collision-free
full-codepoint fallback), CSL display block/margin/indent spans and lowercase-name nocase
spans, exact per-field/key comparison charges and bounded sort scratch/work budgets,
reconciled with the current Org citation route, item 43 tables, item 44/47 Markdown,
item 46 titles, item 51 JATS and item 52 routes. Latest proof (`q53-citeproc-proof/`,
release SHA-256 `6320177e4590a92b352e03f9451f717ba517616fe8aa6d842dbd6bee83e1ffb5`): check ok, lint 0 findings,
**1817/1817** app/package tests (+10), **396/396** compression; compat **86/88**
row-identical to q52; CLI **151/166** exact 166 IDs **0/0**; fixed+native **974/38**
row-identical **0/0**; controlled-off **1727/97** row-identical **0/0**; controlled-on
**1874/111** (+11/0; controlled 161 **147/14**) vs q52, exact gains `7329.md#2`,
`7329.md#3`, `pandoc-citeproc-320a.md#1`, `pandoc-citeproc-53.md#1`,
`pandoc-citeproc-68.md#1`, `pandoc-citeproc-77.md#1`,
`pandoc-citeproc-locators-delimited.md#1`,
`pandoc-citeproc-locators-integrated.md#1`, `unicode-collation.md#1`,
`unicode-collation.md#2`, `unicode-collation.md#3`, while retaining
`pandoc-citeproc-160.md#1`/`pandoc-citeproc-175.md#1` and all earlier IDs,
0 losses; cumulative vs 67ccfe17 **+179 original / +207 controlled**, 0 losses; command
oracle **1985/1985**; strict kaizen passes. Limits: bounded Latin-script collation (common
single-accent order observed; composite/catch-all and non-Latin ordering approximate),
single nested-brace locator depth, no full CSL locale/DUPE catalog or CSL JSON citeproc
input; no shared package edits.

### HTML reader parity proof (item 54)

The reviewed HTML reader patch (SHA-256
`c56ffbf0b66324a20aeda4379fbaf5474438204c705bef18d2257d8e6d7b814f`) adds
the 17-line Pandoc HTML reader inventory with `epub_html_exts` and inert
`task_lists`/`literate_haskell` matching observed Pandoc behavior; typed reader
options for `raw_html`, `native_divs`, `native_spans`, `raw_tex`,
`empty_paragraphs`, `line_blocks`, auto/ASCII/GFM heading IDs, East-Asian line
breaks, TeX math variants, smart punctuation and task checkboxes; a private
precharged heading-ID allocator (per-base suffix cursor, reserved set, 64 MiB cap,
direct `Fault.Format` propagation); collision-free case-insensitive raw marker
nonces with `16x input + 64 KiB` preprocessing cap; comments/self-closing raw
tags/script-input splitting; CSS/col width table parsing and body head rows; and
minimally fixed ANSI table rows preserving the original assertions. It is reconciled
with item 42 explicit HTML options and legacy reader forwarding (the legacy reader
honors `smart`, `raw_html`, `raw_tex`, `native_spans` and `empty_paragraphs`, while
typed routes apply all 17). Latest proof (`q54-html-reader-proof/`, release SHA-256
`d98edeaa53e3822275fead5baa5f68e421c5bd4aeefa5ab517e1cf9ee164af40`): check ok, lint 0 findings, **1828/1828** app/package tests (+11),
**396/396** compression; compat **86/88** row-identical to q53; CLI **152/166**
exact 166 IDs **0/0** (+1 `inventory-extensions-html`; oracle self-check
**166/166**); fixed+native **980/32** (+6/0) vs q53; controlled-off **1740/84**
(+13/0) and controlled-on **1887/98** (+13/0; controlled 161 **147/14**) vs q53,
with all 21 target HTML IDs passing (`10643.md#1`, `1126.md#2`, `12147.md#1`,
`5080.md#2`, `5795.md#1`, `5797.md#1`, `5805.md#1`, `7326.md#1`,
`7326.md#3`, `7326.md#4`, `7326.md#5`, `7847.md#1`, `7871.md#1`,
`7884.md#1`, `8711.md#1`, `8711.md#2`, `9047.md#2`, `9047.md#3`,
`9047.md#4`, `empty_paragraphs.md#7`, `parse-raw.md#3`; 13 newly gained vs q53
plus 8 already passing), 0 losses; cumulative vs 67ccfe17 **+192 original / +220
controlled**, 0 losses; command oracle **1985/1985**; strict kaizen passes. Focused
probes: ANSI rows **18/18**, heading IDs **7/7**, raw collisions **12/12**, raw
edges **13/13**, routes/inventory **11/11**. Limits: known non-reader residuals
remain (`4558.md#3` unsupported caption position; ConTeXt output is now implemented and
`figures-context.md#1/#2` pass at `7987bb39c1`), AST-only URL normalization/JSON float formatting/CJK Str
grouping differences, bounded tolerant HTML subset (not a full HTML5 DOM/CSS/forms/
media engine), and legacy route forwarding documented above; no shared package edits.

### Caption position proof (item 59)

The reviewed caption-position patch (SHA-256
`c1095c82eb1f8a639b2d1c37190c23bcf4cafd4970b89c6776cf757b296aca04`) adds
Pandoc 3.15 `--figure-caption-position=above|below` and
`--table-caption-position=above|below` with exact exit-6 required-value
diagnostics and last-wins precedence. Typed HTML/HTML4, Reveal.js/EPUB, and
Markdown-family HTML figure fallbacks reorder figure captions while preserving
note numbering/order; HTML table captions remain first-child. Typed LaTeX/Beamer
reorder figures and longtable/float/Beamer tables (including repeat-caption
endfoot/endlastfoot, headerless labels and nested notes); flat OpenDocument
reorders figure/table captions while preserving note numbering, while the package
ODT writer and legacy Document LaTeX routes retain existing layout. Latest proof
(`q59-caption-position-proof/`, release SHA-256 `e9d1a33ec0da93aa3afe54e913033c5056ecf55686eba08c2699576a7c33acff`): check ok,
lint 0 findings, **1836/1836** app/package tests (+6), **396/396** compression;
compat **86/88** row-identical to q58; CLI **152/166** exact 166 ids **0/0**;
fixed+native **980/32** row-identical **0/0**; controlled-off **1743/81** (+3/0)
and controlled-on **1890/95** (+3/0; controlled 147/14) vs q58, exact gains
`4558.md#3`, `5116.md#2`, `5116.md#3`, 0 losses; cumulative vs 67ccfe17
**+195 original / +223 controlled**, 0 losses; command oracle **1985/1985**;
strict kaizen passes. Independent probes **52/52**, default-preservation
comparison **13/13** byte-identical vs q58. Limits: HTML table caption stays
first-child; Markdown honors figure position only in HTML figure fallback; legacy
Document LaTeX routes retain structural layout; package ODT writer retains existing
layout; documented default OpenDocument multi-block figure newline difference
remains.

### Native FB2 writer parity proof (item 60)

The native FB2 writer patch adds output-only `fb2` format support (`Format.Fb2`,
`TypedWriter.Fb2`, output inventory/inference and inert `east_asian_line_breaks`) with
`fb2/options.blood`, `fb2/writer.blood`, `fb2/fb2_tests.blood` and
`fb2/fb2_cli_tests.blood`. It implements the bounded typed AST FictionBook 2 writer
(metadata genres/title/authors/abstract/date/lang, recursive Header sections/IDs,
paragraphs/inline markup/escaping/links/images with body alt fallback and annotation/note
image references, blockquotes/lists/definitions/line blocks/code/figure/rule,
captions/footers, span-aware tables with first-head-row `th`, caption layout, true row×col
aggregate budgeting, section-local rowspan/overlap/colspan checks and ragged/zero-column handling,
traversal-order note bodies/images with nested-note links, bounded pre-growth uppercase/escaping,
metadata-title image mode and
normalized raw `fb2` XML through `pkg/xml`; invalid XML exits 44) with bounds depth 256,
work 2,000,000, notes 4,096, raw XML 16 MiB, pre-growth 64 MiB output checks and
document-wide 65,536 aggregate rectangular table cells across multiple/nested tables.
Latest proof (release SHA-256 `a9c6cbb835c5596abc2134881f27940025a1136c92bed0f9b9dac3aa1a7c9aa1`):
check ok, lint 0 findings, **1885/1885** app/package tests (+7); compat **86/88**
row-identical **0/0**; CLI **152/166** exact 166 IDs **0/0**; original **1787→1788/1824**
(+1/0; extended group **783→784/800**) and controlled **1945→1946/1985** (+1/0) with exact
gain `figures-fb2.md#1` (`native->fb2` pair **1/1**), 0 losses, 0 group changes; focused
differential probes **352/352** valid JSON cases exact, **42/42** focused
JSON/native/Markdown/CLI matrix, **1300/1300** seeded fuzz ASTs exact (400 primary + 900
extended seeds). Limits: output-only
(`-f fb2` remains unknown input exit 21), no implicit file/network image access, body
images fall back to alt text while annotation/note images emit references without embedding
bytes, generic exit-64 malformed diagnostics, no custom templates; no shared package edits.

## Out of scope

No shelling out to Pandoc or other converters; no arbitrary Lua/OS/IO runtime or Lua filters
outside the documented native subset; no arbitrary/unbounded custom CSL styles or full
citeproc/bibliography support beyond the documented bounded subset; no PDF engines,
full syntax-highlighting engines
(only the documented tokenizer subset), non-HTML TOC/section numbering (HTML-only partial
TOC/numbering is documented above), arbitrary Pandoc format extensions, full YAML metadata,
or template partials/includes/filters and non-prioritized template output writers (the
documented custom-template subset is above). Unsupported options, formats/modes, Lua features,
template features and citeproc modes are rejected instead of ignored.

## Upstream notices

Third-party notices, license texts and pinned upstream template links are in
[`../../THIRD-PARTY-NOTICES.md`](../../THIRD-PARTY-NOTICES.md).

Pandoc 3.15 template-derived materials embedded or adapted by `bpandoc` (matching
`THIRD-PARTY-NOTICES.md`):

- `core/cli/batch2_options.blood`: exact default template outputs from the listed
  `data/templates` files (html5, latex, beamer, revealjs, slidy, dzslides, s5, slideous,
  typst, man, ms, rtf, docbook4, docbook5, org, tei, t2t, vimdoc, jats_archiving,
  jats_publishing, jats_articleauthoring, texinfo) printed by `-D`/`--print-default-template`,
  plus trivial `$body$` templates for the BBCode family and Haddock
- `html/template.blood`: `data/templates/default.html5` and `data/templates/styles.html`
- `citeproc.blood`: citation CSS from `data/templates/styles.citations.html`, included by
  `data/templates/styles.html` under `$if(csl-css)$`
- `latex.blood`: `data/templates/default.latex` and rendered partials `passoptions.latex`,
  `fonts.latex`, `font-settings.latex`, `common.latex`, `after-header-includes.latex` and
  `hypersetup.latex`
- `ast/beamer.blood`: standalone Beamer template chrome from `data/templates/default.beamer`
  and its rendered `*.latex` partials
- `ast/slidy_template.blood`: standalone Slidy template chrome from
  `data/templates/default.slidy` and `data/templates/styles.html` partials
- `ast/dzslides_template.blood`: standalone DZSlides template chrome and inline default CSS
  from `data/templates/default.dzslides` plus shared `styles.html` partials. Pandoc's
  `$dzslides-core$` resource originates in `data/dzslides/template.html` (outside
  `data/templates`, no clear copyright/license header), is **not** copied or embedded, and
  DZSlides standalone output omits that block unless supplied through `-V`/metadata.
- `ast/s5_template.blood`: standalone S5 template chrome from `data/templates/default.s5`
  and shared `styles.html` partials (external S5 scripts/stylesheets referenced only via URL)
- `ast/slideous_template.blood`: standalone Slideous template chrome from
  `data/templates/default.slideous` and shared `styles.html` partials (external assets only via URL)
- `ast/revealjs_template.blood`: standalone Reveal.js template chrome from
  `data/templates/default.revealjs`, the `data/templates/styles.html` base partial, and its
  default syntax-highlighting CSS
- `ast/chunkedhtml_template.blood`: standalone chunked HTML template chrome from
  `data/templates/default.chunkedhtml`, the `data/templates/styles.html` base/display styles,
  and default syntax-highlighting CSS
- `man.blood`: standalone template chrome from `data/templates/default.man`
- `roff/ms.blood`: standalone template chrome from `data/templates/default.ms`
- `rtf/writer.blood`: standalone template chrome from `data/templates/default.rtf`
- `jats/writer_meta.blood`: JATS standalone template chrome and front matter from
  `data/templates/default.jats_archiving`, `default.jats_publishing`,
  `default.jats_articleauthoring`, `article.jats_publishing` and `affiliations.jats`
- `outputs/texinfo.blood`: standalone template chrome from `data/templates/default.texinfo`
- `docbook/writer.blood`: standalone template chrome from `data/templates/default.docbook4`
  and `data/templates/default.docbook5`
- `org/writer.blood`: standalone template chrome from `data/templates/default.org`
- `t2t/writer.blood`: standalone default template chrome from `data/templates/default.t2t`
- `tei/writer.blood`: standalone TEI template chrome from `data/templates/default.tei`
- `typst/template.blood`: static Typst template prefix from `data/templates/default.typst`
  and rendered partial `data/templates/template.typst`; localized abstract-title strings were
  independently obtained from black-box Pandoc 3.15 CLI observations on synthetic JSON inputs
- `vimdoc/writer.blood`: standalone Vimdoc template chrome from `data/templates/default.vimdoc`
- `context/template.blood`: standalone ConTeXt template chrome from `data/templates/default.context`

`fodt/template.blood` is not Pandoc-derived: it is an independently authored minimal ODF 1.3
frame and default stylesheet that does not copy Pandoc's `reference.odt` or `data/odt/styles.xml`.

Pandoc's template materials in `data/templates` are dual-licensed as GPL-2.0-or-later or
BSD-3-Clause; this repository takes the BSD-3-Clause option for those template materials
only, with the required copyright/license text in `THIRD-PARTY-NOTICES.md`. Pandoc core code
(including its writers) is GPL-2.0-or-later and is not covered by that notice.

The default Chicago citation/bibliography formatting was derived by probing Pandoc 3.15
oracle output for the documented book/article cases and encoding the observed shapes in
native Blood. The bounded local CSL interpreter implements the documented subset from the
CSL 1.0.2 specification and observable Pandoc 3.15 output; no upstream citeproc Haskell
source or CSL style file was copied. The only upstream data embedded for citeproc is the
citation CSS from `styles.citations.html` listed above.
