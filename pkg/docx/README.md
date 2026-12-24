# docx

Standalone pure-Blood WordprocessingML (DOCX) reader and deterministic minimal writer over `pkg/zip` and `pkg/xml`.

**Status:** alpha · `caps: []` · zero `unsafe` · zero FFI

## Usage

`docx` owns the WordprocessingML model and package bytes; callers own file I/O and map it to their own document representation.

```blood
let runs: Vec<docx.Run> = [docx.Run { text: "Report", bold: true }]
let cells: Vec<docx.TableCell> = [
    docx.TableCell {
        blocks: [docx.Block.Paragraph { paragraph: docx.Paragraph { runs } }],
        alignment: docx.TableAlignment.Left,
    },
]
let table: docx.Table = docx.Table {
    columns: [docx.TableColumn { alignment: docx.TableAlignment.Left }],
    rows: [docx.TableRow { cells, header: true }],
}
let blocks: Vec<docx.Block> = [
    docx.Block.Paragraph { paragraph: docx.Paragraph {
        runs: [docx.Run { text: "Heading" }], style_id: "Heading1",
    } },
    docx.Block.Table { table },
]
let doc: docx.Document = docx.Document.new(blocks)
let bytes: Vec<u8> = docx.render(doc)?

let parsed: docx.Document = docx.parse(bytes.view_of())?
for i in 0..parsed.blocks.len() {
    match parsed.blocks[i] {
        .Paragraph { paragraph } => {
            let level: u64 = paragraph.heading_level()
            let _ = level
        },
        .Table { table } => {
            let _ = table.rows.len()
        },
    }
}
```

Lower-level parts are public for inspection and testing:

```blood
let numbering: docx.Numbering = docx.parse_numbering(numbering_xml)?
let blocks: Vec<docx.Block> = docx.parse_document(document_xml, numbering)?
```

## Public API

### Package entry points

| Function | Behavior |
|---|---|
| `docx.parse(data: [u8]) -> Document fails { Error }` | Reads `word/document.xml` plus optional `word/numbering.xml`, `word/styles.xml`, `word/_rels/document.xml.rels`, comments and footnotes/endnotes parts from a DOCX ZIP archive; part relationships resolve hyperlinks inside comments/notes; local image targets must resolve to archive entries |
| `docx.parse_numbering(data: [u8]) -> Numbering fails { Error }` | Parses a `word/numbering.xml` part |
| `docx.parse_document(data: [u8], numbering: Numbering) -> Vec<Block> fails { Error }` | Parses a `word/document.xml` part against numbering definitions into ordered body blocks |
| `docx.render(doc: Document) -> Vec<u8> fails { Error }` | Writes a deterministic fresh minimal DOCX package from ordered body blocks |

Part-name constants: `docx.MAIN_PART` (`word/document.xml`), `docx.NUMBERING_PART` (`word/numbering.xml`), and `docx.STYLES_PART` (`word/styles.xml`). `docx.MAX_LIST_LEVEL` is 8 (Word levels 0..8). Table limit constants: `docx.MAX_TABLE_CELLS` (65,536), `docx.MAX_TABLE_DEPTH` (256), `docx.MAX_RENDER_WORK` (2,000,000), `docx.MAX_RENDER_XML_BYTES` (67,108,864), `docx.MAX_READ_WORK` (2,000,000).

### Proposed extended reader fields

These additive defaulted fields expose the WordprocessingML data needed by typed callers without a second parser. They are the minimum surface for the mapped features; existing constructors omit them.

- `Run.underline`: `bool = false` — direct `w:u` state; `none`/`0`/`false`/`off` is false.
- `Run.link`: `str = ""` — field target for text runs (`#name` for REF/PAGEREF, URL for HYPERLINK); empty when not linked.
- `Run.anchor`: `str = ""` — bookmark marker in inline order (parser emits a marker run with empty `text`); empty for non-marker runs. Avoids a parallel paragraph anchor array.
- `Run.image_target`: `str = ""` — canonical relationship target path relative to package root with leading `word/` removed (or empty); image runs have empty `text`; missing local media and external relationships are omitted without fetching.
- `Run.image_alt`: `str = ""` — decoded `wp:docPr descr` alt text, capped at 64 KiB; empty when absent.
- `Run.image_width_emu`, `Run.image_height_emu`: `u64 = 0` — raw `wp:extent` dimensions in English Metric Units (914,400 EMU = 1 inch); 0 when absent.
- `Paragraph.rule_after`: `bool = false` — truthy `w:pBdr/w:bottom` border; missing or `none` is false.
- `Paragraph.style_name`: `str = ""` — resolved paragraph style `w:name` from `word/styles.xml`; empty when unresolved.
- `Paragraph.custom_style`: `bool = false` — resolved paragraph style `w:customStyle` flag; false when unresolved.
- `TableColumn.width`: `u64 = 0` — raw `w:gridCol w:w` in twips (1/20 point); 0 when missing. All columns must be positive for a caller to normalize widths; any 0 means default widths.
- `Table.first_row`: `bool = false` — truthy `w:tblLook w:firstRow` hint; when true row 0 participates in the header prefix.
- `Table.style_id`: `str = ""` — raw `w:tblStyle w:val` ID; empty when absent, not resolved through styles.
- `Document.page_text_width`: `u64 = 9350` — page text width in twips: `pgSz.w - left - right - gutter - 10` when `pgMar` has `gutter`, otherwise default 9350; width normalization divides by `max(sum(gridCol widths), page_text_width)`.
- `Run.kind`: `RunKind = .Normal` — payload kind: `.Normal`, `.MathInline`, `.MathDisplay`, `.CommentStart`, `.CommentEnd`, `.FootnoteRef`, `.EndnoteRef`. Marker runs carry comment/note IDs in `Run.text`; math runs carry normalized TeX text (bounded OMML subset: runs, fractions, sub/superscript, operator spacing and literal caret).
- `Run.link_wrap`: `bool = false` — true for runs inside a `w:hyperlink` wrapper even when the relationship is missing and `link` is empty, preserving empty-target Link wrappers.
- `Run.revisions`: `Vec<Revision> = []` — enclosing `w:ins`/`w:del`/`w:moveTo`/`w:moveFrom` wrappers outer-to-inner; `Revision` stores `deleted` and attribute-presence `author`/`date` options. Run-property revision marks and table-row revisions are ignored like Pandoc. Reader copies of revision metadata are aggregate-bounded (16,384 entries / 1 MiB per parse, charged before clone allocation).
- `Paragraph.mark_revision`: `Option<Revision> = Option.None` — paragraph-mark revision from `w:pPr/w:rPr/w:ins|del`.
- `Document.comments`: `Vec<Comment> = []` — parsed `comments` part entries with `id`, attribute-presence `author`/`date`, and parsed `blocks`.
- `Document.notes`: `Vec<Note> = []` — parsed footnotes/endnotes (`id`, `endnote` flag, `blocks`); separator/continuation notes are omitted.

The independent `pkg/docx/docx_tests.blood` consumer covers every extended field, canonical relationship resolution (dot segments, absolute OPC paths, root escape rejection, long chains), external relationships with no implicit fetch, and read/layout bounds without importing `apps/bpandoc`.

### WordprocessingML model

| Type | Fields / purpose |
|---|---|
| `Run` | `text`, `bold`, `italic`, `underline`, `link`, `link_wrap`, `anchor`, image fields, `kind`, `revisions` — direct run text, formatting, links, inline hyperlinks, markers, math and revision wrappers |
| `RunKind` | `.Normal`, `.MathInline`, `.MathDisplay`, `.CommentStart`, `.CommentEnd`, `.FootnoteRef`, `.EndnoteRef` |
| `Revision` / `Comment` / `Note` | Tracked-change metadata, comment metadata+blocks, footnote/endnote body |
| `ListKind` | `.Bullet`, `.Ordered`, or `.Unknown` for unresolved ids, missing abstracts/levels, or unrecognized formats |
| `ListInfo` | Resolved level-specific `kind`, `format` (effective `w:numFmt`, empty when unresolved), raw `num_id` and `level` from `w:numPr` |
| `Paragraph` | `runs`, raw paragraph `style_id`, optional `list`, `mark_revision` |
| `TableAlignment` | `.Default`, `.Left`, `.Center`, `.Right` — column default and cell paragraph `w:jc` alignment |
| `TableColumn` | `alignment` — one grid column and its default alignment |
| `TableCell` | `blocks` (ordered paragraphs/nested tables), `colspan`, `rowspan`, `alignment` — spans occupy rectangular grid slots |
| `TableRow` | `cells` in grid order (omitting slots covered by earlier rowspans) and boolean `header` (`w:tblHeader`) |
| `Table` | `columns` and `rows` — one native WordprocessingML table |
| `Block` | `.Paragraph { paragraph }` or `.Table { table }` — ordered body block |
| `Document` | `blocks` in body order plus parsed `numbering`, `comments` and `notes` |
| `LevelDef` | `level`, `format`, `start`, `text` — one `w:lvl` |
| `LevelOverride` | `level`, optional `start` from `w:startOverride`, optional `format` |
| `AbstractNum` | `abstract_id`, `ordered`, primary `format`, `levels` |
| `NumDef` | `num_id`, `abstract_id`, `overrides` |
| `Numbering` | `abstracts` and `nums`, with `new()`, `is_empty()`, `is_ordered(num_id)`, `kind(num_id)`, `kind_at(num_id, level)`, `level_format(num_id, level)`, `start(num_id, level)`; methods compute from the public fields (no retained cache) |
| `Error` | Typed faults: `.Zip(zip.Error)`, `.Xml(xml.Error)`, `.MissingDocument`, `.LevelOutOfRange { level }`, `.InvalidTable`, `.TableTooLarge { limit }`, `.DepthLimit { limit }`, `.RenderLimit { limit }`, `.ReadLimit { limit }` |

Heading helpers: `docx.heading_level(style_id)` parses `Heading1`..`Heading6` (also accepting a space after `Heading`), `docx.heading_style_id(level)` clamps to 1..6, and `Paragraph.heading_level()` delegates to the helper.

## Supported vs missing

| Area | Supported | Missing |
|---|---|---|
| Reader | Ordered paragraph/table blocks; direct `w:b`/`w:i`/`w:u` runs (including `w:val="0"`/`false`/`off` and underline `none`); paragraph style ID, style name/custom flag from `word/styles.xml`, `w:pBdr/w:bottom` rule-after, bookmark anchors with run positions and `REF`/`PAGEREF`/`HYPERLINK` complex/simple fields plus `w:hyperlink` r:id/anchor targets (empty-target wrappers preserved); XML entities and CDATA verbatim; `w:t`/`w:delText` text, empty-text runs and empty paragraphs dropped except artificial empty paragraphs needed after a marked paragraph for callers' merge semantics; drawings read `wp:extent` EMU dimensions, `a:blip` canonical relationship target and `wp:docPr descr` alt text (missing local media and external relationships are omitted without fetching); section `pgSz`/`pgMar` yields page text width; tracked-change wrappers (`w:ins`/`w:del`/`w:moveTo`/`w:moveFrom`, nested up to 64, author/date attribute presence) and paragraph-mark revisions; bounded OMML `m:oMath`/`m:oMathPara` text with fractions, sub/superscript, operator spacing and literal caret; comments part metadata/blocks and footnotes/endnotes parts (relationship targets or fixed fallback paths, own part relationships, separator/continuation notes skipped); tables read from `w:tbl`/`w:tblGrid`/`w:tr`/`w:tc` with `w:tblHeader` headers, `w:gridCol` widths, `w:tblLook` first-row flag, `w:tblStyle` ID, `w:jc` paragraph alignment, `w:gridSpan`/`w:vMerge` rectangular spans, nested tables and cell paragraphs/lists; `w:gridBefore`/`w:gridAfter` and omitted trailing cells are preserved as padded empty cells | Character styles, theme fonts, custom heading style inheritance, headers/footers, macros, encryption, other field instructions, full OMML conversion, drawing groups/charts and media bytes; table column defaults read as `.Default`, mixed per-cell paragraph alignments collapse to the first non-default value, table borders/shading/cell widths/captions are not parsed; zero/orphan spans, bad grid values and over-limit tables are refused |
| Lists | `w:numPr` -> `ListInfo` with raw `numId`/`w:ilvl` and level-specific effective format/kind (override format, level format, then abstract fallback only when the abstract defines no levels); numbering `w:abstractNum`/`w:lvl`/`w:num`/`w:lvlOverride` including `w:startOverride` restarts; document parse builds private O(1) lookup tables once per parse | Nested list structure beyond exposing level, evaluating numbering placeholders/display labels, list continuation across non-list blocks |
| Writer | Deterministic ZIP entry order and DEFLATE; minimal document/styles/numbering/relationships/content-types parts; XML escaping; headings clamped to 1..6; direct bold/italic runs; default accept-style serialization writes only normal runs without any deleted revision wrapper, omitting non-`Normal` marker/math runs and any deleted-revision run so reader/writer roundtrip never reintroduces deleted text (paragraph-mark revisions are not merged and comments/notes/math/links are not serialized); document-wide aggregate 65,536 table-cell limit; bullet list numId 1; each contiguous ordered list group gets a new numId with `w:lvlOverride`/`w:startOverride` 1 so lists restart; nested list levels 0..8 emit matching `w:lvl` definitions (and restarts for every ordered level used); flat level-0 documents keep byte-identical output; native `w:tbl` blocks with `w:tblGrid`, `w:tblHeader` rows, paragraph `w:jc` alignment, `w:gridSpan` and `w:vMerge` restart/continue cells (synthesizing rectangular continuation/empty cells for sparse rows), nested cell tables and rich runs/lists; level > 8 fails `Error.LevelOutOfRange` | Preserving an input package's styles, numbering definitions, sections, metadata or media; images/notes/comments; table captions/widths/table styles are not parsed or preserved |
| Tables/limits | Document-wide aggregate rectangular grid validation with overflow-safe `columns * rows <= 65,536` across siblings, nested tables and comments/notes/document parts combined, span positivity/overlap/row bounds, nested table depth <= 256, aggregate validation/render work <= 2,000,000 and pre-growth document XML <= 67,108,864 bytes (fixed base 65,536, paragraph 256/style attr 6x, list 128/ordered group 2,048, run 128/text 5x, table structure base 256/grid column 64/row 64/cell 128 per grid slot); deterministic equal `w:gridCol` widths (9360 twips split across columns, minimum 1); private read caps 4,096 relationships/styles/comments/notes, 1 MiB relationship/style string bytes, 256 fields, 4,096-byte field instructions, 256 paragraph anchors, 4,096 inline markers, 64 revision nesting, 4,096-byte per-attribute revision metadata, 16,384 aggregate revision copies/1 MiB aggregate revision metadata, 64 KiB image alt/math bytes and 64 math nesting, and document-wide 65,536 rectangular table cells across parts/nested tables with pre-growth work charges | Merged cells outside rectangular spans, table style/borders/cell shading/cell widths, repeated non-contiguous header rows, native table caption/width/style preservation |
| Numbering API | `kind_at(num_id, level)` / `level_format(num_id, level)` resolve override, level, or abstract fallback; unknown ids, missing levels and unrecognized format tokens answer `Unknown`/`""` with their raw format preserved rather than coerced; `start` consults `startOverride` then level start | Evaluating arbitrary numbering placeholders or display labels |

## Faults and limits

`docx` has no file or host capabilities. Archive and XML failures surface typed as `Error.Zip` or `Error.Xml` with the underlying `zip.Error`/`xml.Error` payload; an archive without `word/document.xml` returns `Error.MissingDocument`; writing a list paragraph outside Word levels 0..8 returns `Error.LevelOutOfRange`. Missing numbering is not an error.

Table faults: `Error.InvalidTable` for empty grids, zero/out-of-bounds/overlapping spans, orphan continuations or non-numeric grid values; `Error.TableTooLarge { limit }` when a table exceeds 65,536 rectangular cells, columns, spans or raw cells; `Error.DepthLimit { limit }` when nested tables exceed depth 256; `Error.RenderLimit { limit }` when aggregate validation/render work or conservative document XML preflight (covering top-level and nested paragraphs, runs, style attributes, escaped text, list groups and table structure) exceeds `MAX_RENDER_WORK`/`MAX_RENDER_XML_BYTES`; `Error.ReadLimit { limit }` when aggregate reader work (grid columns, rows, cells and allocated table layout slots, including sibling `w:gridSpan` tables) exceeds `MAX_READ_WORK`. Validation charges are checked before body XML/package growth and before table read layout allocation. Other limits are inherited from `pkg/zip` and `pkg/xml` defaults.

## Tests

```sh
blood test pkg/docx/
```
