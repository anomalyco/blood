# typeset

Early pre-alpha paragraph layout and virtualized galley in pure Blood: zero FFI, zero `unsafe`,
depending only on `std`, `pkg/font`, and `pkg/shape`. Coordinates use exact signed `1/256`-point
`Unit` values (`i64`), design-unit scaling uses exact 128-bit arithmetic rounded half away from
zero, and every failing `shape_into`, `layout_into`, or `Galley.set_layout` call leaves its output
untouched. Warmed `break_into`, `Layout` queries, and `Galley` queries run with zero heap
allocations, verified with `@budget(max_heap_allocs: 0)` in `typeset_tests.blood`.

## Usage

Shape once into a width-independent `ShapedParagraph`, then break or lay out into a reusable
`Layout`:

```blood
let .Some(face_id) = font.FaceId.from_u32(0) else { return }
let .Some(style_id) = typeset.StyleId.from_u32(0) else { return }
let text: [u8] = "Hello, Blood typesetting."
let styles: [typeset.Style; 1] = [typeset.Style { face: face_id, size: typeset.Unit.points(14) }]
let spans: [typeset.Span; 1] = [
    typeset.Span { start: 0, end: text.len().to_u32(), style: style_id },
]
let input = typeset.Input {
    text,
    styles: styles[0..1],
    spans: spans[0..1],
    inline_boxes: [],
    features: [],
    coordinates: [],
}
let scratch = typeset.Scratch.new()
let shaped = typeset.ShapedParagraph.new()
let layout = typeset.Layout.new()
let options = typeset.Layout.Options { max_width: typeset.Unit.points(120) }

provide { shape.Shaper.Fixed(600, 1000) } {
    typeset.shape_into(input, mut scratch, mut shaped)?
    typeset.layout_into(shaped, options, [], mut scratch, mut layout)?
}
```

Use `break_into` directly when you want a pure (`needs {}`) re-break on resize; if it returns
`Layout.Status.NeedsReshape` (an emitted break or a provisional `Greedy`/`Balanced` fit decision
depends on `shape.Glyph.Flag.UnsafeToBreak`), call `layout_into` with `shape.Shaper` to reshape and
refit only the affected slices.

For long documents, build a `Galley` and fill visible paragraphs in any order while preserving
scroll position (the host owns scheduling; `Galley` does not use `std.tasks`):

```blood
let estimate = typeset.Galley.Estimate {
    line_height: typeset.Unit.points(18),
    bytes_per_line: 80,
    paragraph_gap: typeset.Unit.points(6),
}
let galley = typeset.Galley.from_text_lines(document_bytes, estimate)?
let visible = galley.visible_range(scroll_y, viewport_height)
let pending: Vec<typeset.ParagraphId> = Vec.new()
galley.unmeasured_into(visible, mut pending)
let anchor = galley.anchor_at(scroll_y)
let delta = galley.set_layout(paragraph_id, move paragraph_layout, anchor)?
scroll_y = scroll_y.saturating_add(delta)
```

## Coordinate and layout conventions

- **Units and axes:** `Unit` is signed `1/256` logical point (`Unit.PER_POINT == 256`). Paragraph
  and galley coordinates start at `(0, 0)` with `x` positive right and `y` positive down.
  `Style.baseline_shift` is positive upward (superscripts), so
  `Layout.Glyph.y = line.baseline - baseline_shift - scaled_y_offset`.
- **Line metrics:** `ascent` and `descent` are both `>= 0` (`descent` extends downward below
  `baseline`). `line.baseline` is relative to the paragraph top. Leading (`line_gap`, or
  `line_height - (ascent + descent)` when `Style.line_height` is `.Some`) is split evenly above and
  below. When `Style.line_height` is smaller than `ascent + descent`, `line.height` equals that
  non-negative override with half-leading centered on `baseline`, so `line.y` stays monotonic.
- **Line width and whitespace:** `line.width` is the visible advance excluding trailing collapsible
  whitespace (`' '` and `'\t'`), which hangs outside line-fit and alignment width while remaining in
  `line.start..line.end` and in glyphs/clusters for `caret_rect` and `hit_test`. `U+200B` clusters
  receive zero advance and no `letter_spacing`. `'\t'` uses its shaped advance without tab stops.
  `Layout.width` is the maximum `line.width` across all lines (`Unit.ZERO` when empty).
- **Spacing and inline padding:** `letter_spacing` is added to each shaped cluster (except
  `U+200B`); `word_spacing` is added to `' '` and `U+00A0`. `inline_padding` is inserted once before
  a span's first content atom and once after its last, never duplicated across an internal soft
  wrap.
- **Hard breaks and inline boxes:** `\r\n` (one 2-byte break, even across a span boundary), `\n`,
  `\r`, `U+2028`, and `U+2029` end lines and are never passed to `shape.Shaper`. A trailing hard
  break adds a trailing empty line (`is_hard_break: false`) so `caret_rect` at `text.len()` lands on
  the new line. Empty `text` with non-empty `styles` produces one empty line using `styles[0]`;
  empty `text` with empty `styles` produces zero lines. Each `InlineBox` anchors at a 3-byte UTF-8
  `U+FFFC` (`0xEF 0xBF 0xBC`) that is not passed to `shape.Shaper`. A span splitting `U+FFFC` is
  rejected during span validation with `Error.InvalidUtf8` at the continuation byte.
- **Soft breaks and policies:** extended grapheme boundaries are computed across the entire
  paragraph text (including across span boundaries), and neither soft nor emergency breaks split a
  grapheme. Soft breaks are allowed after `' '`, `'\t'`, `U+200B`, and `'-'`, and before/after
  `InlineBox` (never immediately before `' '` or `'\t'`, never immediately adjacent to `U+00A0`,
  and never inside a `Keep.Together` span). Emergency breaks split at the last fitting
  grapheme-aligned cluster and always emit at least one full grapheme cluster or box per line.
  `Balanced` runs `Greedy` per hard-break segment and performs a bounded binary search for a
  narrower qualifying target width in `0..=max_width` that keeps the exact greedy line count without
  increasing overflow count or maximum overflow against the original `max_width` and `bands`, with
  no global-minimum guarantee (under varying `LineBand` indents, the combined line-count and
  overflow predicate can be non-monotone), then aligns against the original `max_width` and `bands`.
  `break_into` (and hint selection) runs a pure full-range binary search (at most 63 steps, zero
  heap allocations), whereas `layout_into` runs at most `MAX_RESHAPE_PASSES` exact-reshape probes
  when a segment requires reshaping. `Balanced` falls back to exact `Greedy` when `max_width <= 0`,
  when the original segment has a negative-advance atom, or when exact reshaping of the baseline or
  a probed candidate produces a negative-advance atom. Otherwise `Balanced` selects its target width
  over the whole hard-break segment even when `max_lines` truncates it, so kept lines can be
  narrower than `Greedy`'s. `NoWrap` breaks only at hard breaks.
- **Truncation and overflow:** `max_lines: .Some(0)` produces literally zero lines.
  `Layout.is_truncated` is `true` when `max_lines` drops at least one line or when any emitted
  line's visible `width` exceeds its band's available width
  `max(0, max_width - indent_start - indent_end)` (computed without premature intermediate
  saturation). `Overflow` is a renderer-only hint stored on `Layout` with negative `FadeEnd` widths
  clamped to `Unit.ZERO`; `pkg/typeset` does not clip or drop glyphs.
- **Hit-testing and affinity:** `Hit.tag` is `Option<u32>` (`.None` outside any span's horizontal
  bounds, `.Some(span.tag)` inside a span including its `inline_padding`). `Layout.hit_test` runs in
  `O(log L + log C)` when the hit line's cluster geometry is monotone, and scans all `C` clusters on
  the line (`O(log L + C)`) when negative advances make geometry non-monotone. At soft-wrap line
  ends and padded same-line span boundaries, `hit_test` preserves `.Upstream` versus `.Downstream`
  affinity so `caret_rect` matches the nearer caret edge.
- **Reshape and refit:** `layout_into` runs the pure `break_into` path first and returns with zero
  extra `shape.Shaper` calls when the result is `.Complete`. Otherwise it breaks each hard-break
  segment line by line over the unsplit remainder: when a candidate break falls on an
  `UnsafeToBreak` boundary inside a run (including a lookahead probe immediately after the first
  overflowing atom when it is followed by a grapheme-starting `UnsafeToBreak` edge and either no
  earlier soft break exists or that edge is itself a soft break), it reshapes only the left slice
  from the line-local run start to the break. If that slice fits (or is the earliest legal grapheme
  break on the line), the line is committed and only the following suffix up to the next
  grapheme-starting atom carrying neither `UnsafeToBreak` nor `UnsafeToConcat` (or the end of the
  run) is reshaped for subsequent lines, exposing any newly unsafe boundaries while leaving unbroken
  edges intact with original kerning. Boundaries with neither `UnsafeToBreak` nor `UnsafeToConcat`
  are treated as independent splice points for glyph selection, positioning, and break correctness:
  `shape.Shaper.Pure` satisfies this via `PairPos` (including flagging the third glyph when
  `valueFormat2 != 0` skips the second) and legacy `kern`, and custom contextual shapers must mark
  boundaries whose shaping can change after an earlier split with `UnsafeToBreak` or
  `UnsafeToConcat`. Emitted `Layout.Glyph.flags` reflects the original or reshaped slices and can
  differ from conservative whole-line shaping flags (for example, when a `PairPos`
  `valueFormat2 != 0` skip flag would cross a splice boundary). If a reshaped left slice overflows,
  the line backs off to the best earlier legal break (preferring soft breaks, else the last
  grapheme-aligned break) on the unsplit remainder, failing `Error.LimitExceeded` after more than
  `MAX_RESHAPE_PASSES` backoffs on one line. Each greedy reshape pass is also bounded to
  `2 * (MAX_RESHAPE_PASSES + 1) * segment_bytes` work units and each `layout_into` call to
  `MAX_TEXT_BYTES * MAX_RESHAPE_PASSES` work units (counting shaped bytes plus retained-tail atom
  and glyph copies), failing `Error.LimitExceeded` with `out` untouched if exceeded. Under
  `Balanced`, known-fallback segments (`max_width <= 0` or an original negative-advance atom)
  dispatch straight to exact `Greedy`, and segments whose pure baseline and chosen target have no
  `UnsafeToBreak` edges or lookahead probes skip reshaping. Remaining segments compute the exact
  reshaped `Greedy` baseline and run at most `MAX_RESHAPE_PASSES` exact-reshape target-width probes
  (probing the pure hint first when below `max_width`, then `hint - 1` once accepted, or starting at
  `max_width - 1` when the hint equals `max_width`, so tight hints exit early), accepting a
  candidate only when it keeps the exact line count and does not worsen overflow against the
  original `max_width` and `bands`, and falling back to the exact `Greedy` baseline if reshaping the
  baseline or a probed candidate produces a negative-advance atom. `Greedy` (and `Balanced` on
  known-fallback or pure-safe segments) skips suffix reshaping when `max_lines` stops emission;
  genuinely balanced segments that require reshaping may reshape beyond `max_lines` to evaluate the
  whole segment. `layout_into` guarantees `out.status() == .Complete` on success.
- **Galley:** stores a 16-byte entry per paragraph with a 4-byte `Option<std.NonMaxU32>` slot into
  a dense `Vec<Layout>` (zero `Layout` allocations for unmeasured paragraphs) plus a 1-based Fenwick
  tree built in `O(N)`. `visible_range` returns in `O(log N)` the tightest contiguous `Range`
  covering all paragraphs whose `[y, y + height)` has a non-empty intersection with the viewport
  plus overscan (excluding zero-height paragraphs at the edges; a zero-height paragraph strictly
  between two visible positive-height paragraphs stays inside the half-open span). Each `set_layout`
  updates the running-mean line height in `O(1)` and the tree in `O(log N)`, plus `O(log L)` to
  binary-search the anchor paragraph's `L` lines when anchored on an exact `Layout`, returning
  `new_anchor_y - old_anchor_y` to eliminate scroll jumps. `anchor_at` and `scroll_y_for_anchor`
  likewise take `O(log N)` paragraph lookup plus `O(log L)` when the anchor paragraph is exact (with
  `scroll_y_for_anchor` returning `.None` for an unknown paragraph). `Galley.hit_test` takes
  `O(log N)` paragraph lookup plus `Layout.hit_test` (`O(log L + log C)` on a monotone line, or
  `O(log L + C)` when the hit line's cluster geometry is non-monotone).

## Non-goals

- No full Unicode line breaking (UAX #14) or hyphenation dictionary.
- No bidirectional reordering (UAX #9), right-to-left layout, or vertical writing modes.
- No tab-stop calculation, justification, ellipsis glyph insertion, or font fallback.
- No internal task scheduling in `Galley`; callers drive shaping and layout on their own executor.

## Errors and limits

| Error variant | When returned |
|---|---|
| `InvalidUtf8 { at }` | Invalid UTF-8 byte, or a span boundary on a continuation byte |
| `InvalidRange { start, end, len }` | `start > end` or `end > len` for a span or style range |
| `InvalidSpan` | Empty, unsorted, overlapping, gapped, or incomplete spans |
| `UnknownStyle(StyleId)` | Span references a style index `>= Input.styles.len()` |
| `InvalidSize` | Non-positive size, negative metric/box/estimate, or zero `bytes_per_line` |
| `InvalidInlineBox { at }` | Non-ascending `at`, not pointing to `U+FFFC`, or outside one span |
| `UnknownParagraph(ParagraphId)` | `id` or `anchor.paragraph` is `>= galley.len()` |
| `IncompleteLayout` | `Galley.set_layout` received a `.NeedsReshape` layout |
| `LimitExceeded` | Any cap below, `i64` overflow, or reshape backoff/work budget exceeded |
| `Shape(shape.Error)` | Failure returned by `shape.Shaper` |

| Constant | Value | Meaning |
|---|---|---|
| `MAX_TEXT_BYTES` | `16_777_216` | Max UTF-8 bytes in `shape_into` and `Galley.from_text_lines` |
| `MAX_STYLES` | `65_536` | Maximum entries in `Input.styles` |
| `MAX_SPANS` | `1_048_576` | Maximum entries in `Input.spans` |
| `MAX_INLINE_BOXES` | `65_536` | Maximum entries in `Input.inline_boxes` |
| `MAX_RESHAPE_PASSES` | `8` | Max line backoffs, `Balanced` probes, and reshape work factor |
| `MAX_PARAGRAPHS` | `1_048_576` | Maximum paragraphs in `Galley.from_text_lines` |
