# bibtex

Pure-Blood BibTeX database reader with structured entries and typed errors
(`caps: []`, no FFI, no dependencies).

## API

```blood
let entries = bibtex.parse(src)?
let entry = entries[0]
let key = entry.key
let kind = entry.kind          // ASCII-lowercased, e.g. "book"
let fields = entry.fields      // Vec<bibtex.Field>, source order
let title = entry.get("title") // Option<str>; pass the lowercase field name
```

`Entry.get(name)` expects an ASCII-lowercased field name: `entry.get("title")` works,
while `entry.get("Title")` returns `None`.

- `bibtex.parse(src: str) -> Vec<bibtex.Entry> fails { bibtex.Error }` parses
  entries in source order. Supported syntax: `@book`, `@article`, and arbitrary
  entry types; `{` or `(` entry delimiters; braced, quoted, and bare values;
  `%` line comments; and `@comment`/`@string`/`@preamble` blocks.
- `bibtex.Entry { key, kind, fields }` and `bibtex.Field { name, value }` keep
  raw BibTeX text. Field names and entry kinds are ASCII-lowercased; values
  retain source bytes between their outer delimiters, including inner braces,
  escapes, whitespace, and `%` inside values. Duplicate fields are preserved in
  `fields`; `Entry.get(name)` expects a lowercase name and returns the first match as an
  owned string.
- `bibtex.Error { kind, offset }` carries a `bibtex.ErrorKind` and a zero-based
  byte offset: `MissingEntryType`, `MissingEntryBody`, `UnclosedGroup`,
  `EmptyKey`, `MissingFieldName`, `MissingEquals`, `MissingValue`,
  `UnterminatedValue`, `EmptyValue`, and `UnexpectedEnd`.

## Limitations

The reader is intentionally a raw syntax layer: it does not expand `@string`
macros or `#` concatenation, decode LaTeX accents/commands, parse BibTeX names,
sort entries, or render citations. Those normalizations stay with callers.

## Tests

```sh
blood check pkg/bibtex/
blood test pkg/bibtex/
```
