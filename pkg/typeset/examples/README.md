# Text Lab (`typeset.examples`)

Standalone pure-Blood text-stack demo, headless benchmark, and 1x/2x specimen generator built on
`pkg/font`, `pkg/shape`, `pkg/typeset`, `pkg/color`, and `pkg/image`, with an interactive three-tab
`pkg/ui` window (`Book`, `Messages`, and `Specimen`). It lives in a nested package so dependents of
`typeset` do not pull in `color`, `image`, or `ui`. `pkg/ui`'s own text backends are untouched; the
interactive window uploads our software-composited linear-light sRGB `RGBA8` surface via
`ui.Window.replace_image` and places a live native `v.text` strip beneath the `Specimen` tab.

## Scope and shaping features

This package demonstrates **static** Inter 4.1 and IBM Plex Mono 2.5.0 TrueType faces. Variable
fonts such as SF Pro are out of scope because they require `fvar`, `gvar`, `avar`, `HVAR`, and
`trak` support.

Every shaping call passes `calt=0`, `ccmp=0`, and `locl=0` while leaving `kern` (plus `mark` and
`mkmk`) enabled. `pkg/shape` fails closed on active `GSUB` lookups whose coverage matches a run's
glyphs, and both Inter 4.1 and IBM Plex Mono 2.5.0 cover ASCII glyphs in those default-on `GSUB`
features. Disabling those three lets `shape.Shaper.Pure` run with its `GPOS` `PairPos` kerning and
printable-ASCII fast table; `mark` and `mkmk` guard only on combining-mark coverage, so plain ASCII
and Latin base glyphs stay eligible while combining marks still fail closed.

Because `shape.Shaper.Pure` takes ownership of its `font.Store`, each loaded TTF buffer is inserted
into two stores in identical order (one moved into `Shaper.Pure`, one retained for
`font.Rasterizer`), verifying matching `FaceId` values.

## Pinned external assets

No font binaries or full book texts are committed to git. Download and verify these pinned assets
into a local directory and pass them via `--fonts` and `--book` (when `--book` is omitted outside
`--bench`, a small built-in public-domain sample of Genesis 1, Psalm 23, and Matthew 5 is used):

- **Inter 4.1** (`Inter-4.1.zip`):
  - URL: https://github.com/rsms/inter/releases/download/v4.1/Inter-4.1.zip
  - Archive SHA-256: `9883fdd4a49d4fb66bd8177ba6625ef9a64aa45899767dde3d36aa425756b11e`
  - Extract `extras/ttf/Inter-{Regular,Medium,Bold,Italic}.ttf` into your `--fonts` directory.
- **IBM Plex Mono 2.5.0** (`ibm-plex-mono.zip`, `@ibm/plex-mono@2.5.0`):
  - URL: https://github.com/IBM/plex/releases/download/%40ibm/plex-mono%402.5.0/ibm-plex-mono.zip
  - Archive SHA-256: `6d23f01257663d8cc49a0d64c22ced630b79e0e2a0ac08a0da86e9a38bbc481c`
  - Extract `ibm-plex-mono/fonts/complete/ttf/IBMPlexMono-Regular.ttf` into your `--fonts`
    directory.
- **Project Gutenberg #10 KJV Bible** (`pg10.txt`, 4,455,950 bytes, 99,971 lines):
  - URL: https://www.gutenberg.org/cache/epub/10/pg10.txt
  - File SHA-256: `0204adaed1f25700aa854218cae63c7172228c41088f335e99167a071eed83c0`

Extracted font file checksums:

| File | SHA-256 |
|---|---|
| `Inter-Regular.ttf` | `40d692fce188e4471e2b3cba937be967878f631ad3ebbbdcd587687c7ebe0c82` |
| `Inter-Medium.ttf` | `97ad806f526e41546d46365bb3a393145f75b7b1568913db74549ad8b8dba872` |
| `Inter-Bold.ttf` | `288316099b1e0a47a4716d159098005eef7c0066921f34e3200393dbdb01947f` |
| `Inter-Italic.ttf` | `bbc051dd204b5019a1aa0bc0ae2aa8a05ab13e7a3f979fa357631dc7feb6833a` |
| `IBMPlexMono-Regular.ttf` | `7c6fbddca4b700be918f5f6183d9bd4464fa427fe435f0b480d77fe2bb8c5a43` |

## Build and run

Build a release binary (recommended for `--bench` and `--specimen`):

```sh
blood build typeset.demo.main -o /tmp/text-lab
```

Run the headless benchmark (`--book` is required; `--rounds` defaults to `9`, range `1..=100`):

```sh
/tmp/text-lab --fonts /path/to/fonts --book /path/to/pg10.txt --bench --rounds 9
```

Generate 1x and 2x specimen PNGs, side-by-side comparisons, tab captures, and the TSV manifest:

```sh
/tmp/text-lab --fonts /path/to/fonts --book /path/to/pg10.txt --specimen /tmp/specimens
```

This writes `specimen_smoothed_1x.png`, `specimen_crisp_1x.png`, `specimen_compare_1x.png`,
`specimen_smoothed_2x.png`, `specimen_crisp_2x.png`, `specimen_compare_2x.png`, `tab_book_2x.png`,
`tab_book_redletter_2x.png`, `tab_feed_2x.png`, and `specimen_manifest.tsv`. Each manifest row uses
`panel`, `font_key`, `size_pt`, `x_pt`, `y_pt`, `bg_hex`, `fg_hex`, and `text`, with `x_pt` and
`y_pt` formatted to at most 8 trimmed decimal digits so every `1/256` pt unit is exact. Here `x_pt`
is the line's left origin and `y_pt` is its unsnapped logical baseline in Y-down points (the
renderer snaps to `round(y_pt * scale)` in pixels). The manifest is recorded at `1x`, so the
subpixel staircase shifts (`0`, `0.25`, `0.5`, `0.75`) are physical pixels; divide the fractional
shift by `scale` when rendering at `2x`. Passing both `--bench` and `--specimen <dir>` runs the
benchmark first against cold shapers, then writes the specimen files without opening a window.

Open the interactive three-tab window (macOS Metal or Linux wgpu/Vulkan; exits `2` when no display
or GPU surface can be opened):

```sh
/tmp/text-lab --fonts /path/to/fonts --book /path/to/pg10.txt
```

Shortcuts: `1`/`2`/`3` switch tabs, `m` toggles `Smoothed`/`Crisp`, `t` toggles `Light`/`Dark`,
`r` toggles red-letter roles, `p` toggles hanging poetry `LineBand` indents, `f` triggers an
inertial fling, `Up`/`Down`/`PageUp`/`PageDown`/`Home`/`End` scroll, and `Escape` quits. On
`Messages`, drag with the left mouse button to select across runs and messages.

Run the self-contained unit and zero-allocation tests (no external files required):

```sh
blood test pkg/typeset/examples/demo_tests.blood
```

## Benchmark clock and visual review

All `--bench` timings use monotonic nanoseconds from `std.sys.Clock.now()`. The `cold_open` clock
measures in-memory UTF-8 bytes (after skipping an optional leading UTF-8 BOM) through
`Galley.from_text_lines` and shaping plus breaking the first visible viewport (`680 pt` content
width, `660 pt` height, `24 pt` top and bottom padding) and `330 pt` overscan. It reports both line
`0` and the first `1:1` verse line, splitting round `0` (before `Shaper.Pure` builds its
`AsciiTable`) from subsequent warm-shaper rounds. Disk I/O (`disk_read_ms`), font loading
(`font_load_ms`), and software compositing (1x and 2x first-frame and warm-scroll) are measured and
reported separately.

The compositor blends glyph coverage in Q0.14 integer linear light via `pkg/color` lookup tables.
Cross-platform SSIM between Linux and macOS PNGs checks determinism only; visual quality should be
reviewed against native OS text rendering such as CoreText using `specimen_manifest.tsv`.

## Red-letter highlight note

The `Book` tab's red-letter toggle is a deterministic demo `typeset.RoleRange` heuristic, not a
scholarly edition. It marks text following `said, `, `saying, `, `saith, `, or `said unto ` (after
the next `, ` when present on the same line) through the end of the line, demonstrating zero-reshape
and zero-relayout paint-role overlays.
