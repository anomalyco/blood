# html

WHATWG HTML character reference decoding, sealed `Html`, `Css`, `Js`, and `Url` types, `Srcset`,
`Css.Value`, `Style`, `Attr` and `Attrs`, `Buffer` and `Tag` builders, small combinators,
attribute-name validation, and context-aware escapers for HTML text, attributes, JavaScript, CSS,
and URLs. Pure Blood (`caps: []`), no FFI, no C, and no I/O.

```blood
let title = html.decode_entities("Tom &amp; Jerry &notit; &#x20AC; &#128; &#00000065")
let href = html.Url.parse("/search?q=a%20%26%20b&page=2")?
let style = html.Style.new().set("color", html.Css.Value.hex("#1a2b3c")?)
let attrs = html.Attrs.new().class("btn").style(style).url("href", href)
let page = html.build { b =>
    b.doctype()
    b.element_with("a", { t => t.attrs(attrs) }) { b =>
        b.text(title)
    }
}
let _ = page.as_str()
```

## Character references

- `decode_entities(s)` decodes HTML character references in `DecodeContext.Data`.
- `decode_entities_in(s, context)` decodes in `DecodeContext.Data` or
  `DecodeContext.Attribute` per WHATWG HTML §13.2.5.72-§13.2.5.80.
- `decode_entities_into(src, context, mut out)` appends decoded bytes into `out`,
  preserving surrounding raw bytes (including ill-formed UTF-8) verbatim.
- `named_entity_into(name, mut out)` looks up an exact semicolon-terminated WHATWG name
  (without `&` or `;`), writes `1..=6` UTF-8 bytes into `out`, and returns the byte count
  (`0`, leaving `out` untouched, if unknown or if `out` is too small) with zero heap
  allocations.
- Covers all 2,231 WHATWG `entities.json` entries (2,125 semicolon-terminated names,
  including 93 dual-codepoint entries, plus all 106 semicolon-less names), longest-match
  consumption, decimal and `&#x`/`&#X` hex numeric references (unlimited digits saturating
  at `0x11_0000`, optional `;`), Windows-1252 C1 remapping for `0x80..=0x9F`, and
  `U+FFFD` replacement for `0`, surrogates, and values above `0x10_FFFF`.
- Two entries (`&nGt;` and `&nLt;`) expand from 5 encoded bytes to 6 UTF-8 bytes
  (worst-case output ratio `6/5`); every other entry is `<=` its encoded length.

## Sealed types and errors

`Html`, `Css`, `Js`, and `Url` each store a `priv text: str`, derive `Eq` and `Show`, and expose
`raw_trusted(move s)`, `as_str(v) -> view str`, `into_str(move v) -> str`, and
`is_empty(v) -> bool`. `raw_trusted` is the unchecked escape hatch; pass only program-controlled
or already-escaped values.

- `Html` also provides `Html.empty()` (zero allocations), `Html.concat(parts)`, and `std.Default`.
- `Js` wraps trusted inline script source for `Buffer.script`.
- `Error` (`@derive(Eq, Show)`) has `UnsafeUrl { value }`, `InvalidTag { tag }`,
  `InvalidAttr { name }`, `InvalidCss { value }`, and `InvalidMediaType { value }`.

## URLs and `Srcset`

Unlike `std.url.Url` (a general-purpose structured parser for arbitrary schemes), `html.Url` is a
sealed, scheme-allowlisted URL string for HTML sinks and `Css.Value.url`. Scheme filtering does not
establish origin or resource trust.

- `Url.parse(s)` trims leading/trailing ASCII bytes `<= 0x20`, strips embedded TAB/LF/CR per
  WHATWG URL §4.3, rejects remaining ASCII controls (`< 0x20` or `0x7F`), and allows relative
  references plus `http:`, `https:`, `mailto:`, and `tel:` (sharing `is_safe_url`'s allowlist).
- `Url.parse_local(s)` accepts only same-origin paths starting with a single `/`, rejecting `//`,
  `/\`, leading whitespace, and every ASCII control byte (including NUL/TAB/LF/CR/DEL) without
  stripping.
- `Url.from_data(media_type, bytes)` base64-encodes `bytes` for exact, ASCII case-insensitive,
  parameter-free non-active types: `image/{png,jpeg,webp,gif,avif,x-icon}`, `font/woff2`,
  `application/wasm`, and `audio/{mpeg,ogg,wav}`.
- `Url.from_cid(id)` validates both the raw spelling and single-pass percent-decoded RFC 2392
  content ID via `std.url.decode_segment` (no `cid:` prefix or `<...>`, no raw or encoded
  whitespace, controls, or HTML/URL delimiters; literal `+` and `%25` allowed; at most one
  interior `@`) and emits `cid:<id>`.
- `Url.invalid()` returns `about:invalid`.
- `Srcset` (`new`, `width`, `density`, `as_str`, `into_str`, `is_empty`, `std.Default`) skips empty
  URLs, `data:` URLs whose mandatory `,` is missing or trailing, `width_px == 0`, and non-finite or
  `<= 0.0` densities, and percent-encodes ASCII whitespace/controls plus leading and trailing
  commas (keeping interior commas such as in non-empty `data:` URLs) so one `Url` cannot inject
  another candidate.

## CSS values, `Style`, and `Css`

- `Css.Value` (`as_str`, `into_str`, `is_empty`): `hex` (`#rgb`/`#rgba`/`#rrggbb`/`#rrggbbaa`),
  `rgb` and `oklch` (CSS Color 4 space-separated; `l` and `a` clamped to `0..=1` with `NaN` as
  `0`, negative/non-finite `c` and non-finite `h` as `0`), dimensions
  `px`, `rem`, `em`, `percent`, `vw`, `vh`, `ms`, `deg`, `number`, `mm`, `pt`, `in` (non-finite
  floats and `-0.0` become `0`), `list` (space-joined non-empty items), `keyword`
  (`^[a-zA-Z0-9_-]+$`), `str` and `url` (double-quoted via `escape_css_string_into`), and `var_ref`
  (`^--[a-zA-Z0-9_-]+$`).
- `Style` (`new`, `set`, `var`, `merge`, `is_empty`, `std.Default`): zero-allocation when empty.
  Accepts standard properties (`^[a-zA-Z-]+$` with at least one letter, lowercased and matched
  case-insensitively) and custom properties (`^--[a-zA-Z0-9_-]+$`, case-sensitive). Invalid names
  and empty values are ignored without recording an error.
- `Css` (`empty`, `vars`, `layer`, `layer_order`, `join`, `from_style`, `std.Default`): `vars`
  restricts selectors to `:root`, `.ident`, `#ident`, and `[data-<name>="<value>"]`. `layer` and
  `layer_order` accept `.`-separated ASCII CSS identifiers excluding CSS-wide keywords.

## Attributes (`Attr`, `Attrs`, `classes`)

One shared policy governs `attr`, `attr_strict`, `flag`, `Attrs`, `Tag`, and `Buffer`: names must
pass `is_valid_attr_name` (WHATWG HTML §13.1.2.3: non-empty valid UTF-8, no C0/DEL/C1 controls,
space, `"`, `'`, `>`, `/`, `=`, or Unicode noncharacters), and cannot be `on*` handlers,
JS-expression attributes (`data-on-*`, `hx-on:*`, `x-on:*`, `@*`), or typed-only attributes
(`srcdoc`, `srcset`, `imagesrcset`, `style`), all matched ASCII case-insensitively. For raw string
values, URL-bearing local names (after any `:`, so `xlink:href` is covered): `href`, `src`,
`action`, `formaction`, `poster`, `cite`, `data`, `background`, and `ping` must pass `is_safe_url`
(every ASCII-whitespace-separated token for `ping`). Typed `Url` setters (`Attrs.url`, `Tag.url`)
accept sealed `Url` values, including `data:`, `cid:`, and `about:invalid` (still rejecting `ping`
values containing ASCII whitespace).

- `attr`, `attr_strict`, `attr_if_some`, `attr_if`, `flag`, `Attr.raw_trusted`, `Attr.is_empty`,
  `Attr.error`, and `classes(items)` (splits truthy entries on ASCII whitespace, deduplicates).
- `Attrs` (`new`, `set`, `set_strict`, `set_if_some`, `flag`, `class`, `class_if`, `style`,
  `css_var`, `data`, `aria`, `url`, `srcset`, `srcdoc`, `json`, `raw_trusted`, `merge`, `error`,
  `is_empty`, `std.Default`): zero-allocation when empty, never emits a duplicate attribute name
  (ASCII case-insensitive; ordinary stored attributes preserve caller casing such as `viewBox`,
  while `class` and typed `style` are emitted under canonical lowercase names). `set("class", ...)`
  replaces the class list; `class` and `merge` append and deduplicate; `merge` merges `Style` and
  lets `other` win on duplicate names; `data` blocks `data-on-*`; `srcset` allows only
  `srcset`/`imagesrcset`; `srcdoc` entity-escapes `Html`; `raw_trusted` bypasses policy while still
  requiring `is_valid_attr_name` and HTML-attribute-escaping the value.

## `Buffer`, `Tag`, and combinators

`Buffer` builds an HTML document in one doubling buffer with conservative HTML/SVG/MathML context
tracking (not a full HTML5 tree builder) and text-only guards, latches the first refused `Error`,
and seals into `Html` via `finish` (fail-closed; auto-closes an unclosed `open` text-only element)
or `finish_strict` (`fails { Error }`; also fails on an unclosed `open` text-only element) without
copying valid UTF-8 again.

- Lifecycle and inspection: `new`, `with_capacity(capacity)`, `clear` (keeps capacity, invalidates
  prior marks), `len`, `is_empty`, `as_bytes() -> [u8]`, `to_str() -> str` (copies, matching
  `std.text.Builder.to_str` because `std.bytes.Bytes` cannot borrow a `view str`), `error`,
  `mark() -> Buffer.Mark` (opaque `Copy` checkpoint), `rollback(mark) -> bool` (restores byte
  length, text-only guard, and clears errors latched after `mark`; rejects marks from another scope
  or invalidated by `clear` or an earlier state-changing `rollback` that truncated bytes or cleared
  a latched error in the same scope; `mark` must come from the same `Buffer`), and `with_rollback`
  (nested mark scope; restores length, markup context, text-only state, and latched error on
  failure, or leaves `b` empty in top-level HTML with the saved error if `body` called `clear`).
- Content: `doctype` (unrestricted HTML only), `raw_trusted`, `html` (assumes a balanced HTML
  fragment in unrestricted HTML; text-only escaping takes precedence and escapes `h` without
  latching an error, even inside `svg` -> `title` or other restricted subtrees; otherwise refused
  inside `<svg>`, `<math>`, `<select>`, and `<template>` subtrees with `InvalidTag("html")`),
  `text`, `u64`, `i64`, `f64(n, decimals = .None)`, `js_string`, `js_value`, `css_string`, and
  `comment` (WHATWG §13.1.6: NUL to `U+FFFD`, breaks `<!--`, `-->`, `--!>`, leading `>`/`->`, and
  trailing `-`; refused inside text-only elements).
- Elements and attributes: `open`, `close`, `element`, `void_element`, `element_with`, and
  `void_element_with` accept ASCII-letter-initial `[A-Za-z0-9-]*`, rejecting `script`, `style`,
  `plaintext`, and `frameset` (latching `InvalidTag`). Unpaired `open`/`close` refuse `svg`,
  `math`, `select`, and `template` and are refused anywhere inside their subtrees; keep
  `open`/`close` balanced and use `element_with` there. `element_with` conservatively tracks SVG vs
  MathML namespaces, restricted HTML (`select`/`template`, refusing `svg`/`math` where classic
  `in select` or `template` + `col` can ignore them), non-HTML MathML `annotation-xml` (`svg`
  enters SVG; other children stay in MathML), and integration points (SVG `foreignObject`/`desc`,
  MathML `mi`/`mo`/`mn`/`ms`/`mtext`, and MathML `annotation-xml` whose first `encoding` is
  `text/html` or `application/xhtml+xml`). Inside integration points, only a stack-balanced HTML
  subset plus nested `svg`/`math` is accepted so descendants cannot pop enclosing foreign elements:
  flow containers, phrasing-only blocks (restricting descendants to phrasing tags and `svg`/`math`),
  non-formatting phrasing tags, and phrasing void tags (plus `hr` outside phrasing-only blocks)
  only via `void_element` / `void_element_with`; see `INTEGRATION_FLOW_TAGS`,
  `INTEGRATION_PHRASING_BLOCK_TAGS`, `INTEGRATION_PHRASING_TAGS`, and
  `INTEGRATION_VOID_PHRASING_TAGS` in `buffer.blood`. Table, form, `select`, `template`, list/ruby
  auto-closing, scoping, document, text-only, `mglyph`/`malignmark`, and active-formatting tags are
  refused there. Foreign content refuses WHATWG §13.2.6.5 breakout start tags and SVG animation tags
  that can target URL/style attributes (`FOREIGN_BREAKOUT_TAGS` and `FOREIGN_BLOCKED_TAGS` in
  `buffer.blood`). `element_with` runs in a nested mark scope and rolls back its partial bytes,
  context, text-only state, and latched error if `body` fails (same `clear` handling as
  `with_rollback`). Outside integration points, HTML void helpers accept only `HTML_VOID_TAGS`
  (WHATWG §13.1.2) plus empty `svg`/`math` roots (outside `select`/`template`); void helpers emit
  `/>` for foreign elements (including empty `svg`/`math` roots) and refuse text-only tags in all
  contexts. Where allowed (including SVG `title`), text-only elements (`TEXT_ONLY_TAGS` in
  `buffer.blood`) restrict writes to escaped text (refusing nested tags, comments, `attr`,
  `attr_url`, `doctype`, `style`, and script helpers, and escaping `html` without latching an
  error; `raw_trusted` stays unchecked).
  `Tag` (`attr`, `flag`, `url`, `attrs`) borrows the buffer's storage via `std.mem.take` for
  zero-allocation valid writes when preallocated (refusals may allocate to clone the latched
  `Error`). Standalone `attr` and `attr_url` (for start tags opened with `raw_trusted` in
  unrestricted HTML) are refused inside text-only elements and
  `<svg>`/`<math>`/`<select>`/`<template>` subtrees, returning `bool` and latching errors on
  refusal.
- Raw-text helpers: `style` (rewrites `</` before `style` + end-tag delimiter/EOF to `<\2f `),
  `script` (rewrites `</` before `script` + end-tag delimiter/EOF to `<\/` and `<!--` to `<\!--`;
  preserves meaning only in ordinary cooked JS string literals and `//` or `/* ... */` comments,
  not bare tokens like `0</script/` or `a<!--b`, regex literals like `/<!--/u`, Annex B HTML-like
  comments `<!-- ...`, or tagged-template raw contents like ``String.raw`</script>` ``),
  `script_src`, and `json_script` (accepts `application/json`, `importmap`, `speculationrules`, and
  `application/<subtype>+json`; uses `escape_js_value_into`). All four are refused inside text-only
  elements and anywhere inside `<svg>`, `<math>`, `<select>`, and `<template>` subtrees (including
  integration points). The three script helpers strip conflicting `src`, `href`, and `xlink:href`
  (plus `type` for `json_script`), latching `InvalidAttr`.
- Combinators: `build`, `each`, `each_indexed`, `when`, `format_message` (escapes literal text,
  substitutes `{name}` from `slots`, keeps unknown/empty/unclosed placeholders literal-escaped),
  `comment`, and `format_f64` (delegates to `std.text.fmt_f64_fixed`, clamping `decimals` to 18).

## Context escapers

Every non-`_into` `escape_*` helper returns a `str` (`escape_css_value` also declares
`fails { Error }`); every `*_into` helper appends into a trailing `mut out: std.bytes.Bytes`
(`escape_attr_unquoted_into` has only the `_into` form).

- `escape_text` / `escape_text_into` and `escape_attr` / `escape_attr_into`: escape
  `&`, `<`, `>`, `"`, `'` to `&amp;`, `&lt;`, `&gt;`, `&quot;`, `&#39;`.
- `escape_attr_unquoted_into`: produces a complete unquoted HTML attribute value (not a
  fragment), escaping HTML specials plus `` ` ``, `=`, `+`, ASCII C0 controls/space, and
  DEL (`NUL` becomes `&#65533;`). An empty string emits `""` so `name=` cannot consume a
  following attribute name or leave a missing attribute value before `>`.
- `escape_js_string` / `escape_js_string_into`: escapes the interior of an existing JS
  `'...'`, `"..."`, or `` `...` `` literal (`\`, `\t`, `\n`, `\r`, quotes, `` ` ``, `$`,
  `{`, `}`, `<`, `>`, `&`, `/`, `=`, `+`, remaining C0/DEL, and `U+2028`/`U+2029`).
- `escape_js_value` / `escape_js_value_into`: encodes via `std.json.encode` and escapes
  `<`, `>`, `&`, `U+2028`, and `U+2029` as `\uXXXX`. Object keys such as `"__proto__"` are
  preserved as JSON text; for arbitrary or untrusted keys, embed via `Buffer.json_script` and read
  with `JSON.parse`, or wrap with `escape_js_string` inside `JSON.parse('...')`.
- `escape_css_string` / `escape_css_string_into`: escapes the interior of a quoted CSS
  string using 6-hex-digit CSS escapes plus a space terminator (`\00003c `, `NUL` as `\00fffd `).
  Filter with `escape_url` first for `url('...')`.
- `is_safe_css_value`, `escape_css_value`, `escape_css_value_into`: validate unquoted CSS
  declaration values (safe ASCII identifiers, numbers/percentages/dimensions, and 3/4/6/8-digit
  hex colors separated by spaces or single commas); strict helpers fail with `Error.InvalidCss`.
- `is_safe_url`: allows relative references (no `:` before `/`, `?`, `#`, including `//`)
  and `http`, `https`, `mailto`, or `tel` after skipping leading ASCII bytes `<= 0x20` without
  stripping embedded controls.
- `escape_url` / `escape_url_into`: emits `about:invalid` when `!is_safe_url(s)`, else strips
  leading ASCII bytes `<= 0x20`, preserves valid `%XX` and safe RFC 3986 URL bytes, and
  percent-encodes all other bytes. Wrap with `escape_attr` (or `escape_attr_unquoted_into`) before
  writing into HTML markup so `&colon;` or `&#58;` cannot decode into `:`.

## Tolerant parser and flat-arena DOM

Alongside the sealed builder types, `pkg/html` includes a separate tolerant HTML tokenizer,
bounded flat-arena tree builder and iterative traversal helpers. It shares
`decode_entities_into` from this package (no second entity table) and does no I/O, FFI or
external entity loading.

```blood
let tree: html.Tree = html.parse(bytes)?
let script_id: u64 = tree.find_first(0, "script") ?? 0
let embedded_json: str = tree.text_content(script_id)
let textarea_id: u64 = tree.find_first(0, "textarea") ?? 0
let default_value: str = tree.text_content(textarea_id)
let all_text: str = tree.text_content(0)
```

- `parse(data: [u8]) -> Tree fails { ParseError }` parses UTF-8 HTML bytes with standard options.
- `parse_with(data: [u8], options: ParseOptions) -> Tree fails { ParseError }` accepts explicit limits.
- `decode_bytes(src: [u8]) -> str` decodes character references using `DecodeContext.Attribute`
  rules (exact semicolon-terminated names and numeric references decode; a semicolon-less legacy
  name followed by an ASCII alphanumeric or `=` stays literal, as does an unknown name such as
  `&notit;`; ill-formed UTF-8 becomes U+FFFD). Use `decode_entities`/`decode_entities_in` for
  full WHATWG context rules.
- `Tree.attr(id, name) -> Option<str>`, `Tree.has_attr(id, name) -> bool`,
  `Tree.children(id) -> [u64]`, `Tree.find_first(id, tag) -> Option<u64>`,
  `Tree.title() -> Option<str>`, `Tree.text_content(id) -> str`,
  `Tree.walk(id, visit)`. Traversals are iterative.
- `is_void_tag`, `is_raw_text_tag`, `is_rcdata_tag`, `is_block_tag`, `heading_level`
  classify lowercase HTML tag names.
- `Node { kind, tag, text, attrs, children }` exposes `NodeKind.Document | Element | Text`;
  attributes are decoded into `NodeAttr { name, value }` with lowercase names.

### Parsing behavior

- Input is validated as UTF-8 first (`ParseError.InvalidUtf8 { at }`) and a leading UTF-8 BOM is
  stripped.
- The parser is tolerant rather than an HTML5 tree-construction algorithm: it accepts
  comments, declarations, CDATA, quoted/unquoted/boolean attributes, void and self-closing tags,
  decodes entities in text and attributes, and implies closing of `p`, `li` and an open
  `head` on `body`.
- `script` and `style` are raw text elements: their element node keeps content in `Node.text`
  without markup parsing or entity decoding.
- `title` and `textarea` are RCDATA elements: their element node keeps content in
  `Node.text`, decoded for character references but not parsed as child markup.
  `Tree.title()` returns the first title element's text (including an empty title).
- `template` and `noscript` are preserved as ordinary elements whose contents are parsed into
  child nodes. This keeps their text and markup queryable; it does not implement an HTML5
  template-contents fragment or the scripting-dependent raw-text mode for `noscript`.
- `Tree.text_content(id)` concatenates the node text and every descendant's text, including
  all raw text/RCDATA content and template/noscript children; `<br>` contributes a newline.
- Element nesting depth is bounded at construction by `ParseOptions.max_depth` (default 128; root
  document node is depth 0), including raw text/RCDATA element nodes. Exceeding it fails
  `ParseError.DepthLimit { limit }`. Iterative construction and traversal avoid call-stack growth
  when a caller selects a large custom `max_depth`.

### Parser errors and limits

`ParseError` has `InvalidUtf8 { at }` and `DepthLimit { limit }`. No other input is rejected; the
tokenizer treats unknown markup as text. Raw/RCDATA end tags are matched case-insensitively at
the first matching `</name` boundary (there is no HTML5 script-data escaping state machine).
Comments are ignored and template/noscript tree shapes are simplified as described above. The
parser is unsupported for untrusted full-page sanitization: attribute values, raw text and tree
shape are exposed as parsed, not sanitized.
