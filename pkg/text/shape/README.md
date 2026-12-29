# text.shape

Early pre-alpha OpenType text shaping in pure Blood: zero FFI, zero `unsafe`, `caps: []`, depending
only on `std`, `pkg/cache`, and `pkg/text/font`. Outputs exact font design units with UTF-8
byte-offset clusters, fails closed whenever an active unsupported OpenType or AAT feature could
affect a run, and leaves the output `Buffer` untouched on every error. Warmed `Engine.shape_into`
runs with zero heap allocations, verified with `@budget(max_heap_allocs: 0)` in
`ascii_tests.blood`.

## Usage

Direct shaping with `Engine` (call `engine.clear()` before switching `text.font.Store` instances):

```blood
let store = text.font.Store.new()
let face_id = store.insert(move font_bytes)?
let .Some(face) = store.face(face_id) else { return }
let engine = text.shape.Engine.new()
let out = text.shape.Buffer.new()
let input: [u8] = "AVATAR"
let request = text.shape.Request {
    face: face_id,
    text: input,
    start: 0,
    end: input.len().to_u32(),
    coordinates: [],
    features: [],
}
engine.shape_into(face, request, mut out)?
```

Disabling unsupported default-on `GSUB` features explicitly (later entries for the same tag win):

```blood
let features: [text.shape.Feature; 3] = [
    // liga, calt, ccmp
    text.shape.Feature { tag: text.font.Tag.from_bytes([0x6C, 0x69, 0x67, 0x61]), value: 0 },
    text.shape.Feature { tag: text.font.Tag.from_bytes([0x63, 0x61, 0x6C, 0x74]), value: 0 },
    text.shape.Feature { tag: text.font.Tag.from_bytes([0x63, 0x63, 0x6D, 0x70]), value: 0 },
]
let request = text.shape.Request {
    face: face_id,
    text: input,
    start: 0,
    end: input.len().to_u32(),
    coordinates: [],
    features: features[0..3],
}
engine.shape_into(face, request, mut out)?
```

Shaping through the `Shaper` service with `Shaper.Pure` or the deterministic monospace test layer
`Shaper.Fixed`:

```blood
provide { text.shape.Shaper.Pure(move store) } {
    let metrics = text.shape.Shaper.metrics(face_id, [])?
    text.shape.Shaper.shape_into(request, mut out)?
}

provide { text.shape.Shaper.Fixed(600, 1000) } {
    text.shape.Shaper.shape_into(request, mut out)?
}
```

## Current scope

- **Scripts and direction:** left-to-right `Latin` (`Latn`), `Common` (`Zyyy`), and `Inherited`
  (`Zinh`). `Script.Tag` spellings of those three ISO 15924 tags are normalized automatically;
  `Zzzz` and all other tags (including lowercase `latn`) fail closed.
- **OpenType layout selection:** `GSUB` and `GPOS` versions 1.0 and 1.1 (an in-bounds non-zero
  `featureVariationsOffset` fails closed with `UnsupportedVariation`, while out-of-bounds offsets or
  truncated 8-byte `FeatureVariations` headers fail first with `OffsetOverflow` or `Truncated`),
  `ScriptList` lookup (`latn`, `DFLT`, `dflt` for `Latin`; `DFLT`, `dflt`, `latn` for `Common` and
  `Inherited`), `LangSys` selection (requested tag, then `dflt`, then `defaultLangSys`),
  `requiredFeatureIndex` (separate and cannot be disabled), first-record-wins deduplication per tag
  in `LangSys.featureIndices`, one shared set of 18 default-on horizontal LTR features across both
  `GSUB` and `GPOS`, `Extension` unwrapping (`GSUB` type 7, `GPOS` type 9), and ascending
  deduplicated `LookupList` execution.
- **Positioning:** `GPOS` `PairPos` formats 1 and 2 (`Coverage` and `ClassDef` formats 1 and 2,
  with contiguous format-2 `startCoverageIndex`, matching `pairSetCount`, and strictly ascending
  `PairSet` `secondGlyph` validation; signed `xPlacement`, `yPlacement`, and `xAdvance`
  `ValueRecord` fields, while `yAdvance` is consumed for stride and ignored in horizontal layout;
  zero Device offsets; and first-subtable-wins). `Glyph.Flag.UnsafeToBreak` is set on the second
  glyph for any non-zero horizontal adjustment; when `valueFormat2 != 0` skips the second glyph, it
  is always set on the second glyph and (if present) the following third glyph, even when both
  `ValueRecord`s are all zeros. Legacy `kern` fallback runs when `kern` is enabled and the selected
  `GPOS` `LangSys.featureIndices` has no `kern` feature (a required-only `kern` does not suppress
  it). It checks `text.font.Face.kern_status` first, failing closed with `UnsupportedFeature(kern)`
  when `.Unsupported` (such as Apple `kern` v1, cross-stream or minimum subtables, non-zero subtable
  versions, non-format-0 subtables, truncation, unsorted or duplicate pairs, or more than 64
  subtables), and otherwise delegates to `text.font.Face.kern_advance` (OpenType v0, subtable v0,
  format 0, additive and override subtables, `i16`-saturated). Each non-zero legacy `kern` delta
  is split with floor division (`k1 = delta >> 1`, `k2 = delta - k1`): `k1` is added to the first
  glyph's `x_advance`, `k2` is added to the second glyph's `x_offset` and `x_advance`, and
  `UnsafeToBreak` is set on the second glyph. If `GDEF` provides a `GlyphClassDef`, any class-3
  mark glyph in the run fails closed with `UnsupportedFeature(kern)` under active legacy `kern`,
  and otherwise has its `x_advance` zeroed after `GPOS`; without `GDEF`, Unicode mark classes are
  not synthesized (consistent with precomposed-only input).
- **Unicode fallbacks and default ignorables:** when `cmap` leaves a blank space (`U+00A0`,
  `U+2000..=U+200A`, `U+202F`, `U+205F`, `U+3000`; excluding `U+1680` and ASCII controls) unmapped
  and `U+0020` is mapped, it maps to the `U+0020` glyph with a half-up rounded fallback advance
  (`U+2007` prefers mapped `'0'`, `U+2008` prefers mapped `'.'`). Unmapped `U+2011` falls back to
  `U+2010`, then `U+002D`. Both `GPOS` `PairPos` and legacy `kern` step over UCD 16.0.0
  `Default_Ignorable_Code_Point` glyphs, marking any skipped ignorables and the right glyph
  `UnsafeToBreak` when a pair adjusts or skips the second glyph (and, when `valueFormat2 != 0`,
  marking through the next visible glyph as well). After positioning, default ignorables are
  replaced with the mapped `U+0020` glyph at zero advance and zero offset (preserving flags), or
  omitted when `U+0020` is unmapped.
- **Fail-closed gating:** active `GSUB` lookups and non-`PairPos` `GPOS` lookups check each
  subtable's required primary `Coverage` against the run's glyphs, so unrelated runs (such as plain
  Latin under `mark`/`mkmk`) still succeed. `PairPos` `lookupFlag` ignore and mark-filtering bits
  consult `GDEF` `GlyphClassDef` (failing closed when `GDEF` lacks one or when any glyph in the run
  has an ignored class). `U+2044` fails closed when `frac`, `numr`, or `dnom` is present in
  `LangSys` and not disabled. On non-empty runs, AAT `morx`, `mort`, `kerx`, and `trak` fail closed
  unconditionally with `UnsupportedFeature` whenever present, regardless of `GSUB`, `GPOS`, or
  `STAT` tables, `size_points`, or feature overrides (including `kern=0` and `trak=0`).
- **Printable-ASCII fast path:** eligible cached plans lazily build a flat table for `0x20..=0x7E`
  that produces identical glyph output and flags to the general path when both paths succeed,
  retaining each `95 x 95` `i16` matrix (`GPOS` and legacy `kern`) only when the plan is eligible
  and at least one ASCII pair is non-zero (and bailing out when any printable-ASCII glyph has
  `GDEF` class 3).

## Non-goals

- No Unicode NFC/NFD normalization; input is mapped directly via `text.font.Face.glyph_id`.
- No bidirectional reordering, right-to-left shaping, or vertical shaping.
- No control-character glyph synthesis, and no complex-script shapers.
- No `cmap` format-14 Unicode variation sequence (UVS) resolution; the base scalar is mapped alone
  and the variation selector is hidden as default-ignorable.
- No `GSUB` substitution execution, `GPOS` mark/cursive/contextual positioning, or non-zero Device
  table adjustments. `GDEF` class-3 mark zeroing clears `x_advance` without adjusting `x_offset`,
  so spacing-width marks in fonts without `GPOS` mark positioning are not shifted back over the base
  glyph.
- No variable-font instancing (non-empty `coordinates` fail closed via
  `text.font.Face.with_coordinates`, and an in-bounds non-zero v1.1 `featureVariationsOffset` fails
  closed with `text.font.Error.Kind.UnsupportedVariation`, while out-of-bounds offsets or truncated
  8-byte `FeatureVariations` headers fail first with `text.font.Error.Kind.OffsetOverflow` or
  `text.font.Error.Kind.Truncated`).

## Errors and limits

| Error variant | When returned |
|---|---|
| `UnknownFace(FaceId)` | `Shaper.Pure` has no registered face for the ID |
| `InvalidUtf8 { at }` | Invalid UTF-8 in `start..end`, or `start`/`end` on a continuation byte |
| `InvalidRange { start, end, len }` | `start > end` or `end > text.len()` |
| `InvalidSize` | Non-finite or negative `size_points`, or invalid `Shaper.Fixed` metrics |
| `UnsupportedScript(Script)` | Normalized script is not `Latin`, `Common`, or `Inherited` |
| `UnsupportedDirection(Direction)` | Direction is `RightToLeft` or `TopToBottom` |
| `UnsupportedFeature(Tag)` | Active unsupported `GSUB`/`GPOS`, legacy `kern` table/mark, or AAT |
| `LimitExceeded` | Any cap below, `text.len() > u32.MAX`, work budget, or `i32` overflow |
| `Font(text.font.Error)` | Malformed layout table (table-relative `at`) or unsupported variation |

| Constant | Value | Meaning |
|---|---|---|
| `MAX_GLYPHS` | `1_048_576` | Maximum glyphs emitted per `shape_into` call |
| `MAX_FEATURES` | `256` | Maximum entries in `Request.features` |
| `MAX_LOOKUPS` | `4_096` | Maximum unique active lookups inspected per plan |
| `MAX_SUBTABLES` | `4_096` | Maximum lookup subtables inspected per plan |

Internal traversal caps also bound `ScriptList` (`1_024`), `LangSys` (`4_096`), `FeatureList`
(`4_096`), `LangSys` feature indices (`4_096`), raw feature-to-lookup references (`16_384`), and
per-plan/per-run work (`16_777_216` steps; legacy `kern` charges `Face.kern_subtable_count` per
visible pair, and each skipped default ignorable charges 1 step). Because `MAX_SHAPE_WORK` counts
actual general-path probes, a huge printable-ASCII run with many disjoint non-ASCII guards can
succeed on the flat `AsciiTable` path while hitting `LimitExceeded` on the general path. Each
`Engine` also retains up
to 64 LRU-cached plans, evicting the least recently used entry instead of returning `LimitExceeded`.
