# text.font

Early pre-alpha TrueType and OpenType parsing, analytic grayscale glyph rasterization, and
multi-page atlas allocation in pure Blood: zero FFI, zero `unsafe`, `caps: []`, no dependencies
beyond `std`. `Face.from_bytes` is zero-copy over the caller's `[u8]`, while `Scratch` and
`Rasterizer` hold reusable buffers for steady-state outline extraction and rasterization.
Zero-allocation paths are verified with `@budget(max_heap_allocs: 0)` in `glyf_tests.blood` and
`raster_tests.blood`.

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

## Rasterization and atlas

```blood
let rasterizer = text.font.Rasterizer.new()
let mask: Vec<u8> = []
let atlas = text.font.Atlas.new()?
if text.font.quantize_subpixel_x(pen_x, 14.0) is .Some((px, phase)) {
    let options = text.font.Rasterizer.Options { pixels_per_em: 14.0, subpixel_phase_x: phase }
    let placed = rasterizer.rasterize_into(face, gid, options, mut mask)?
    let slot = atlas.place(placed.width.to_u16(), placed.height.to_u16(), frame)
}
```

- **Analytic AA (`Rasterizer`):** maps X as
  `(60 * x * pixels_per_em + subpixel_phase_x * units_per_em) / (60 * units_per_em)` and Y as
  `-(y * pixels_per_em) / units_per_em` in `f64` (exact `f32`-to-`f64` products before a single
  division, preserving exact integer pixel boundaries for every phase in `0..60`), and flattens
  quadratic and cubic `OutlineSink` curves with power-of-two midpoint L-infinity subdivision
  (`0.20` px tolerance, rounding Wang's L-infinity second-difference step count up to a power of
  two) and bounds-preserving de Casteljau evaluation in `f64` Y-down pixel space (preserving
  subpixel phase, constant axes, and flattening accuracy up to `MAX_OUTLINE_COORDINATE`). Both
  `quad_to` and `cubic_to` canonicalize control-point order before computing the step count and
  sampling (and fold symmetric closed loops), so reversed curves emit identical step counts and
  reversed vertices bit-for-bit. In both `.Crisp` and `.Smoothed`, closed contours keep all
  non-identical consecutive points and skip collinear contours unconditionally (within a
  coordinate-scaled tolerance, anchored at the lexicographically smallest vertex with ties broken
  lexicographically so reversal and rotation agree). Undilated paths (`.Crisp`, zero-radius, the
  zero-total-area fallback, and per-contour zero-area rings) emit raw flattened vertices directly
  with no lossy simplification, so exact retraces emit identical opposite edges that cancel
  bit-for-bit in the Q24.40 `i64` accumulator. Surviving
  segments are shifted by the integer bitmap origin and stay in `f64` (no narrowing to `f32`),
  accumulating signed trapezoidal area into a reusable Q24.40 signed `i64` fixed-point grid (exact,
  associative addition so opposite edges cancel bit-for-bit regardless of order or winding depth),
  followed by a fused integer row prefix-sum, `u8` quantization
  (`((min(|acc|, 2^40) * 255 + 2^39) >> 40)`), and zeroing pass. Because both modes integrate signed
  winding area per pixel rather than exact non-zero sub-pixel coverage, overlapping
  `|winding| >= 2` regions in a partially covered pixel can over-darken it toward `255`, and
  disjoint opposite-winding sub-pixel contours sharing the same pixel can cancel (potentially
  yielding an empty mask). `Placement` is Y-down relative to
  the baseline origin (`top` is negative for ascenders, so `pen_y + placed.top` is the top row).
  Empty, out-of-range, degenerate zero-area, and all-zero-coverage glyphs (whose quantized mask has
  no non-zero byte, including tiny positive `pixels_per_em` that round to zero coverage) clear `out`
  and return a zeroed `Placement`; any error leaves `out` untouched and never leaks a dirty
  accumulator into later calls.
- **Stem darkening and vertical zone alignment (`RenderingMode`):** `.Crisp` rasterizes the scaled
  outline directly without dilation, baseline shift, or vertical zone alignment. `.Smoothed`
  (default) emits a `u8` grayscale mask intended for standard sRGB code-value alpha blending. It
  quantizes Rec.709 linear foreground `ink_luminance` in `[0.0, 1.0]` into 5 discrete bins via
  `bin = clamp(floor(4.0 * L + 0.5), 0.0, 4.0)` (thresholds `1/8`, `3/8`, `5/8`, `7/8`) and uses
  the symmetric per-side radius `r = min((0.00585 + 0.0025 * bin) * ppem, 0.30)` px (remaining
  active at the `0.30` px cap for large sizes). When `r > 0`, it applies a baseline-anchored,
  axis-signed L-infinity box offset in `f64` oriented by the glyph's compensated global signed-area
  winding: each directed edge shifts by `(sign0(nx) * r, sign0(ny) * r)` with zero square roots, and
  dilated vertices then shift by `y -= r` in Y-down space (snapping `|y| < 1e-9` to `0.0`) so flat
  `y = 0` baselines stay anchored at `0.0` while flat tops rise by `2 * r`. Orientation and
  degeneracy signed-area checks run on the raw (un-stripped, un-deduped) non-collinear contours
  using the edge-delta shoelace identity (`px * dy - py * dx`), keeping the rounding-error bound
  independent of vertex count under straight-edge subdivision. When total signed area falls within
  its rounding-error bound, every non-collinear contour is emitted raw and undilated; otherwise any
  individual contour within its own error bound (such as a symmetric bowtie or exact retrace) is
  emitted raw and undilated. Drift-bounded forward-collinear stripping (keeping every dropped
  vertex within the contour's collinearity tolerance of its surviving chord, up to `f64` rounding)
  and near-duplicate (`< 1e-5` px) deduplication run only on the remaining contours selected for
  dilation, skipping any contour that shrinks below 3 vertices or becomes collinear. Same-quadrant
  corners emit 1 vertex, convex corners and exact 180-degree folds join with a direct 2-vertex
  bevel, and concave corners trim to the exact offset-line intersection when it lies within both
  incident half-edges (1 vertex) or emit a winding-number-preserving 3-vertex `p_a -> v -> p_b`
  join (Chen and McMains 2005) otherwise. Collapsed counters, thin arms, and narrow ink traps
  retain `|winding| >= 1` and stay filled while surviving lobes stay open; because the analytic
  accumulator integrates signed winding, overlapping `|winding| >= 2` ribbons inside a partially
  covered pixel can slightly over-darken that pixel toward `255`. At strictly integer sizes of
  `18` ppem and below, `.Smoothed` then applies a stack-allocated (zero-allocation), strictly
  monotone piecewise-linear Y-down zone map with up to 3 anchors (cap-height, lowercase top,
  baseline), preferring `'H'` and `'x'` glyph `y_max` with fallback to `OS/2` `cap_height` and
  `x_height`, and preferring `'o'` `y_max` for the lowercase top whenever positive and below
  cap-height. It snaps the lowercase top (`lo_raw >= 3` px) to
  `floor(lo_raw * 1.035 + cap_pull + 0.5)` where `cap_pull` is
  `0.15 * clamp(floor(ch_raw * 1.005 + 0.5) - ch_raw, -1.0, 1.0)` when cap-height is active, snaps
  cap-height (`ch_raw >= 4` px) to `floor(ch_raw + 0.5)` alone or, when paired with a lowercase
  anchor, to `target` (`ceil(ch_raw)` if `xh_snap >= lo_raw`, else `floor(ch_raw + 0.5)`) when
  `target >= xh_snap + 1` and `|(target - xh_snap) - gap| + r <= 0.20 * gap` (otherwise pinning at
  `max(ch_src, xh_snap + 0.5)`), and leaves X coordinates and descenders (`y > 0`) untouched.
- **Subpixel bins:** `subpixel_bin_count` selects `4` bins below `20` ppem, `2` below `40` ppem,
  and `1` at `40` ppem or above (or for non-finite/`<= 0` sizes). `quantize_subpixel_x` rounds in
  `f64` (ties toward `+infinity`, carrying `bin == bins` into `pixel_x + 1`) to `(pixel_x, phase)`
  with `phase` in `1 / SUBPIXEL_PHASE_DENOMINATOR` (`1/60`) px. It returns `.None` when `x` is
  non-finite or its rounded integer pixel falls outside `i32`; non-positive or non-finite
  `pixels_per_em` selects `1` bin (matching `subpixel_bin_count`).
- **Atlas (`Atlas`):** metadata-only, growable, multi-page skyline bottom-left allocator
  (`Atlas.Config {}` defaults: `2048 x 128` initial page, `2048` max height, `8` max pages, `1` px
  right/bottom padding; invalid `Atlas.Config` fails with `Error.Kind.InvalidConfig`).
  `Atlas.place` fits existing pages, doubles a page vertically up to `max_height` only when the
  rectangle fits at `max_height` (preserving `generation`), appends new pages up to `max_pages`,
  and then evicts the least-recently-used page with `last_used_frame < frame` (lowest index on
  ties, bumping `generation`). `Atlas.touch` pins a page without regressing `last_used_frame`;
  `Atlas.reset` clears skylines while keeping page heights and node capacity and bumps each
  `generation`.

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
- `MAX_OUTLINE_COORDINATE = 67_108_864.0` (also enforced on scaled and dilated raster coordinates)
- `MAX_SEGMENTS = 262_144` (flattened outline segments per glyph across all contours and curves;
  `.Smoothed` emits 1 vertex for same-quadrant or trimmed concave joins, 2 for convex bevel joins,
  and at most 3 for untrimmed concave joins; total scanline and cell-crossing work remains capped
  by `MAX_RASTER_WORK`)
- `MAX_DIMENSION_PIXELS = 4096` (max bitmap width/height and max `Atlas.Config` width/max height)
- `MAX_BITMAP_PIXELS = 4_194_304` (max `width * height`, 4 MiB R8)
- `MAX_RASTER_WORK = 16_777_216` (max scanline row and cell-crossing steps per glyph)

## Current gaps

- No outline decoding for CFF, CFF2, Apple `hvgl` or bitmap tables; only TrueType `glyf`
  outlines are emitted.
- Compound point matching supports physical contour points only; phantom-point indices `n..n+4`
  fail with `Error.Kind.UnsupportedOutline`.
- No variable font support (no `fvar`/`gvar` instancing).
- No `GSUB` or `GPOS` shaping.
- No TrueType bytecode hinting (only integer-ppem vertical zone alignment at 18 ppem and below in
  `.Smoothed`), subpixel LCD (RGB) rendering, or signed-distance-field output (grayscale R8
  analytic AA only).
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
