# text.font

Early pre-alpha TrueType and OpenType parsing in pure Blood: zero FFI, zero `unsafe`, `caps: []`,
no dependencies beyond `std`. `Face.from_bytes` is zero-copy over the caller's `[u8]`, and
`Scratch` holds reusable buffers for steady-state outline extraction. Verification of
zero-allocation paths uses `@budget(max_heap_allocs: 0)` in `glyf_tests.blood`.

## Usage

```blood
let face = text.font.Face.from_bytes(bytes)?
let scratch = text.font.Scratch.new()
let metrics = face.metrics()
let scaled = face.line_metrics(16.0)?
if face.glyph_id(0x41) is .Some(gid) {
    face.outline_into(gid, mut scratch, mut sink)?
}
```

`sink` implements `text.font.OutlineSink`; coordinates are unscaled font design units (Y-up).

`text.font.Store` owns validated font byte buffers and parsed face metadata keyed by `FaceId`,
sharing one buffer across faces loaded from a collection and lending zero-copy `Face` views in O(1)
without re-parsing. `Face.with_coordinates` and `Face.coordinates` are reserved for variable fonts;
currently non-empty variation coordinates are rejected with `Error.Kind.UnsupportedVariation`.

## Supported tables

- `head`: version 1.0, magic, units per em, bounds, `loca` format and TrueType `glyphDataFormat`
  (must be `0`).
- `maxp`: glyph count (version 1.0 for TrueType, 0.5 for CFF/CFF2, either for `hvgl` or
  bitmap-only faces).
- `hhea`, `hmtx`: version 1.0 horizontal metrics (`metricDataFormat` must be `0`), advance widths
  and left side bearings (following the first `USE_MY_METRICS` link per compound glyph without
  validating trailing components or full outlines; a simple or zero-length (empty) target glyph is a
  valid terminal glyph. Scanned component records are checked only for truncation, conflicting
  transform flags and glyph ID range, not first-component point matching or trailing
  `WE_HAVE_INSTRUCTIONS` blocks. It returns the queried glyph's own entry when that traversal hits
  a cycle, a failed scanned-component check, a missing target glyph span, a
  nonempty target glyph shorter than the 10-byte header, reaches `MAX_COMPOUND_DEPTH`, or exceeds
  `MAX_COMPOUND_COMPONENTS` before a terminal glyph).
- `loca`, `glyf`: TrueType simple and compound glyph bounds and unscaled outlines. Compound records
  reject conflicting transform flags, point matching on the first component, and truncated
  `WE_HAVE_INSTRUCTIONS` blocks.
- `cmap`: version 0, formats 0, 4, 6, 12, 13 and 14 (Unicode variation sequences), including
  Unicode `(0, 0..=4)` and `(0, 6)`, Windows Symbol `(3, 0)` (ranked above MacRoman `(1, 0)`) and
  MacRoman `(1, 0)`. Full-repertoire Unicode encodings (`(3, 10)`, `(0, 4)`, `(0, 6)`) paired with
  format 12 outrank those paired with format 13, and both outrank BMP Unicode encodings (`(3, 1)`,
  `(0, 3)`, `(0, 0..=2)`) paired with formats 0, 4 or 6. Mismatched Unicode encoding/format pairs
  share one fallback rank below matched BMP Unicode and above Windows Symbol `(3, 0)` and MacRoman
  `(1, 0)` (which accept formats 0, 4 and 6). Unsupported formats are excluded when indexing
  priority and UVS bucket spans. Base records are visited in descending effective priority
  (preserving file order within
  each priority), stopping at the first valid mapping. Formats 12 and 13 require `reserved == 0` and
  reject groups above `U+10FFFF`; format 14 checks selectors against the Unicode
  `Variation_Selector` property. Subtable offsets must start at or after the encoding-record array,
  and format 14 UVS parsing is deferred until a supported Unicode base subtable is selected
  (format-14-only, Symbol-only and MacRoman-only tables skip UVS and return `.None` for variation
  selectors). A
  valid `cmap` containing only unsupported encodings or formats loads with `glyph_id` returning
  `.None`.
- `kern`: version 0 (subtable version 0, format 0) kerning pairs; applies horizontal, non-minimum,
  non-cross-stream subtables in order among the first 64 subtables scanned (stopping at the first
  truncated or `< 6`-byte subtable), honoring additive and override subtables, genuine 16-bit
  `length` wrap for subtables with more than 10,920 pairs (`(14 + n_pairs * 6) & 0xFFFF == length`),
  and saturating to `i16`. Subtables with unsorted or duplicate pairs are skipped; out-of-range
  glyph IDs return `0`.
- `OS/2`, `post`: typographic metrics (`OS/2` versions 0 through 5, requiring at least 78 B for v0,
  86 B for v1, 96 B for v2-v4 and 100 B for v5; shorter tables and `version > 5` are ignored;
  `USE_TYPO_METRICS` applies on versions 4 and 5), underline (`post` versions 1.0, 2.0, 2.5, 3.0
  and 4.0) and strikeout values.
- `name`: versions 0 and 1; family, subfamily, full and PostScript names, returning a newly built
  owned `str`. Validated once at parse time (string storage placement after the header, plus
  version 1 `langTagCount` and even-length, in-bounds language-tag record spans; malformed tables,
  including odd-length language-tag strings, are ignored). Ranks `(3, 1|10)` `0x0409` >
  `(0, 0..=4)` language `0` > `(0, 0..=4)` non-zero language > `(3, 1|10)` other > `(3, 0)`
  `0x0409` > `(3, 0)` other > `(1, 0)` language `0` (MacRoman) > `(1, 0)` non-zero language
  (ASCII-only), with first-match tie-breaking. Skips unsupported encodings, out-of-bounds spans,
  and language IDs `>= 0x8000` lacking a version 1 language-tag entry; UTF-16BE decodes lossily,
  replacing unpaired surrogates and any trailing odd byte with `U+FFFD`.
- Collections (`ttcf`) and single sfnt faces; table checksum verification is available through
  `verify_checksums` (`head.checkSumAdjustment` is verified only for standalone SFNT files, not
  `ttcf` collections).

## Outline formats

`Face.outline_format` reports `OutlineFormat` (non-`OTTO` faces reject `CFF ` and `CFF2`, and
prefer `glyf`+`loca` over `hvgl`, then `hvgl` over bitmap-only tables):

- `TrueType` for faces with `glyf` and `loca` outlines.
- `Cff` or `Cff2` for `OTTO` faces with `CFF ` or `CFF2` tables; `OTTO` faces carrying
  `glyf` or `loca` are rejected.
- `AppleHvgl` for faces carrying an `hvgl` table.
- `BitmapOnly` for faces with bitmap tables (`sbix`, `CBDT`, `EBDT`, `bdat`) and no outlines.

## Resource limits

- `MAX_FONT_BYTES = 268_435_456` (256 MiB input; accommodates large color-emoji and CJK collections)
- `MAX_TABLES = 256`
- `MAX_COLLECTION_FACES = 256`
- Single-face parsing (`Face.from_bytes`, `Store.insert`) and `Store.insert_collection_into` (in
  aggregate across all faces) share an internal 256 MiB (`268_435_456` byte) parse-work budget
  (directory scans, scanned `loca` offset entries excluding trailing padding, scanned `cmap` and
  `kern` bytes, `name` header and version 1
  language-tag record bytes, plus 8 bytes per re-read `cmap` encoding record after the first
  candidate in a priority or UVS bucket). `verify_checksums`
  charges directory work only against that budget, not table payload checksum bytes.
- `Face.name` caps aggregate ASCII validation across non-English `(1, 0)` candidates at
  `min(storage_len, 131_070)` bytes per lookup (the maximum addressable `u16` offset plus `u16`
  length); candidates exceeding the remaining cap are skipped while higher-priority records remain
  eligible.
- `cmap` selects base records in descending effective priority, stopping at the first valid base,
  and defers format 14 UVS parsing until a supported Unicode base is selected. It enforces separate
  `min(4 * cmap_len, 64 MiB)` (`67_108_864` byte) scan budgets for base and format 14 UVS
  candidates, plus a per-format-14 `min(4 * subtable_len, 64 MiB)` scan ceiling across its header,
  selector records and referenced default and non-default maps. Subtable headers and declared
  counts are bounds-checked before charging subtable scan bytes; format 14 map counts are checked
  before charging map bytes (after charging the header and selector records). Fixed 16-entry stack
  caches track recently failed candidate offsets (base and UVS) and recently validated format 14
  UVS maps (separate for default and non-default maps). A base candidate exceeding the remaining
  base budget is treated as malformed and skipped, falling back to another valid supported base
  subtable or failing with `Error.Kind.InvalidTable` if none is selected (overlapping malformed
  higher-priority candidates can therefore exhaust the base budget before a lower-priority one).
  A format 14 candidate exceeding either UVS limit is ignored so base mapping continues.
- `kern` scans at most 64 subtables per face.
- `MAX_COMPOUND_DEPTH = 32`
- `MAX_COMPOUND_COMPONENTS = 1024`
- `MAX_OUTLINE_POINTS = 65_536`
- `MAX_OUTLINE_COORDINATE = 67_108_864.0`

## Current gaps

- No outline decoding for CFF, CFF2, Apple `hvgl` or bitmap tables; only TrueType `glyf`
  outlines are emitted.
- Compound point matching supports physical contour points only; phantom-point indices `n..n+4`
  fail with `Error.Kind.UnsupportedOutline`.
- No variable font support (no `fvar`/`gvar` instancing).
- No `GSUB` or `GPOS` shaping.
- No rasterization, antialiasing or atlas packing.
- No vertical metrics (`vhea`/`vmtx`), `MATH` table or `ROUND_XY_TO_GRID` pixel-grid
  rounding (`outline_into` emits unscaled design-unit coordinates).

## Related readers (planned consolidation)

Three existing in-tree font readers are intentionally left untouched for now
and will be migrated onto `pkg/text/font` and retired in follow-up PRs:

- `pkg/math/tex/sfnt.blood`: SFNT and table reader.
- `pkg/vt/protocol/glyph.blood`: standalone simple-`glyf` protocol decoder; keeps its own
  no-instructions, no-composites and protocol-limit policy at its boundary once a standalone
  simple-`glyf` hook is exposed.
- `pkg/ui/terminal/glyph_raster.blood`: simple-`glyf` rasterizer.
