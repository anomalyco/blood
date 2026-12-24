# epub

Pure-Blood bounded EPUB container reader and deterministic writer over [`pkg/zip`](../zip/) and
[`pkg/xml`](../xml/) (`caps: []`, zero `unsafe`, zero FFI, no I/O). HTML parsing, XHTML
generation and document-IR mapping stay in callers.

## Read an EPUB

```blood
let book = epub.Book.open(data)?
let meta = book.metadata()          // identifier, title, language
let manifest = book.manifest()      // id, href, media_type, path, properties
let chapters = book.chapters()      // XHTML spine chapters in spine order

let chapter_count: u64 = chapters.len()
let manifest_count: u64 = manifest.len()
let first_chapter_len: u64 = if chapter_count > 0 {
    chapters[0].bytes.len()
} else {
    0u64
}
let css: Vec<u8> = book.read_resource("OEBPS/Styles/book.css")?
let summary: str = "${meta.title}: ${chapter_count} chapters, ${manifest_count} items, ${css.len()} CSS bytes, ${first_chapter_len} first-chapter bytes"
```

- `Book.open(data)` uses `Options.default()`; `Book.open_with(data, opts)` overrides ZIP and
  package limits.
- Reading follows `META-INF/container.xml` to the OPF `rootfile` (preferring
  `application/oebps-package+xml` when several are listed), decodes OPF metadata
  (`dc:identifier`, `dc:title`, `dc:language`, with XML entities), and resolves manifest hrefs
  relative to the OPF directory (query/fragment stripped, `.`/`..` segments normalized).
- `Book.chapters()` contains every linear XHTML spine item (`application/xhtml+xml`,
  `text/html` or empty media type) in spine order, with its validated uncompressed `bytes`.
  Non-XHTML and `linear="no"` spine entries are skipped; a non-linear-only spine is
  `Error.EmptySpine`.
- `Book.read_resource(path)` reads verified bytes for any exact archive path. `Book.manifest()`
  exposes all OPF manifest items (including images/styles/nav) with their resolved `path`.
- Metadata fields default to `Metadata.default()` values when the OPF omits them. The OPF path
  is available from `Book.package_path()`.

## Write an EPUB

```blood
let meta: epub.Metadata = epub.Metadata {
    identifier: "urn:uuid:6f5f6b1c-0f2d-4a8e-9b7a-2d8f3a1c4e5b",
    title: "Field Notes",
    language: "en",
}
let chapters: [epub.ChapterInput; 1] = [
    epub.ChapterInput { title: "Introduction", xhtml: intro_xhtml },
]
let bytes = epub.write(meta, chapters)?
```

Both `ChapterInput` fields are borrowed views: `title: view str` labels the navigation entry and
`xhtml: [u8]` is emitted verbatim as `OEBPS/chapter1.xhtml`, `OEBPS/chapter2.xhtml`, ... in input
order. The caller owns the title and XHTML backing buffers and keeps them alive for the call
(including every backing entry when a growable vector is used):

```blood
let count: u64 = ...
let titles: Vec<str> = Vec.with_capacity(count)
let bodies: Vec<std.bytes.Bytes> = Vec.with_capacity(count)
for i in 0..count {
    let title: str = "Chapter ${i + 1u64}"
    titles.push(title)
    let body = std.bytes.Bytes.with_capacity(128)
    body.push_str("<html xmlns=\"http://www.w3.org/1999/xhtml\"><body>...</body></html>")
    bodies.push(body)
}
let chapters: Vec<epub.ChapterInput> = Vec.with_capacity(count)
for i in 0..count {
    let title_view: view str = titles.get_view(i) ?? ""
    let xhtml_view: [u8] = bodies[i].view_of()
    chapters.push(epub.ChapterInput { title: title_view, xhtml: xhtml_view })
}
let bytes = epub.write(meta, chapters.view_of())?
```

Bind each borrowed field to a local `view str` / `[u8]` before pushing so the loan stays tied to
the backing buffer. `write` rejects an empty chapter list with `Error.EmptySpine` and more than
`zip.DEFAULT_MAX_ENTRIES - 4` chapters with `Error.TooManySpineItems` (four fixed ZIP entries:
mimetype, container, OPF and navigation).

Output is deterministic: entry order, fixed DOS timestamps, canonical ZIP headers and fixed
`dcterms:modified` (`2000-01-01T00:00:00Z`). Entries are always written in this order:

1. `mimetype` — stored (uncompressed), first, with no extra field: `application/epub+zip`
2. `META-INF/container.xml` — deflated, pointing at `OEBPS/content.opf`
3. `OEBPS/content.opf` — deflated metadata, manifest and spine
4. `OEBPS/nav.xhtml` — deflated EPUB 3 navigation document
5. `OEBPS/chapter1.xhtml`, ... — deflated caller-supplied XHTML

Metadata strings are XML-escaped in the OPF; the language attribute is escaped in the
navigation document and chapter titles are escaped as navigation link text. Multiple chapters
produce `nav` plus `chapterN` manifest items and matching spine itemrefs.

## Errors and limits

`Error` has typed variants:

- `Zip(zip.Error)` / `Xml(xml.Error)` wrap underlying failures.
- `InvalidMimetype` — `mimetype` entry is missing or not `application/epub+zip` (surrounding
  ASCII whitespace is ignored).
- `MissingRootfile` — container XML has no usable `rootfile full-path`.
- `DuplicateManifestId`, `MissingManifestItem` — OPF identity/reference validation.
- `DuplicateSpinePath` — two XHTML spine items resolve to the same archive path (for example
  `Text/ch1.xhtml` and `Text/./ch1.xhtml`).
- `EmptySpine` — an EPUB with no linear spine entries or a writer call with no chapters.
- `TooManyManifestItems`, `TooManySpineItems`, `SpineTooLarge` — configurable bounds.
- Missing `mimetype`, container, OPF or chapter entries surface as `Error.Zip` (`Missing`).

`Options` defaults match `pkg/zip` defaults, with additional package and spine bounds:

| Field | Default | Bound |
|---|---|---|
| `max_entries` | 16,384 | ZIP central-directory entries |
| `max_archive_bytes` | 256 MiB | input archive size |
| `max_entry_bytes` | 64 MiB | one declared entry size |
| `max_inflated_bytes` | 128 MiB | declared aggregate entry size |
| `max_inflate_bytes` | 64 MiB | one entry's decoded output |
| `max_manifest_items` | 16,384 | OPF manifest item count |
| `max_spine_items` | 16,384 | linear OPF spine item count |
| `max_spine_bytes` | 128 MiB | aggregate decoded XHTML spine bytes |

Every ZIP entry decode still verifies declared size and CRC-32. XML scanning is bounded by
`pkg/xml`'s scanner limits.

## Limitations

- Reads EPUB 2/3 container structure and spine XHTML bytes only; it does not parse HTML/DOM,
  CSS, media types beyond XHTML media filtering, encryption/DRM, signatures, fixed-layout
  metadata, NCX navigation, media overlays or encryption.xml obfuscation.
- OPF metadata exposes `identifier`, `title` and `language`; additional Dublin Core fields,
  creators, dates and manifests properties beyond `properties` text are not interpreted.
- The writer always produces a fresh minimal EPUB 3 package with `OEBPS/` layout, one nav
  document and sequential `chapterN.xhtml` names; it does not preserve existing container
  layout, styles, cover images, fonts or media.
- Paths are matched exactly as ZIP names; percent-decoding of hrefs and case folding are not
  performed.

## Verification

`pkg/epub/epub_tests.blood` covers deterministic single-chapter output, multi-chapter escaping
and roundtrip, container rootfile selection, metadata decoding, spine ordering and path
resolution, arbitrary resource reads, invalid input/error variants and configurable limits.
Run `blood test pkg/epub/epub_tests.blood`.