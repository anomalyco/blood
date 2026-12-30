# jsonschema.gen

Pure-Blood, zero-`unsafe` deterministic JSON Schema to Blood type generator
(`namespace jsonschema.gen`, `caps: []`, no FFI, no I/O). Depends only on
[`pkg/jsonschema`](../README.md).

## What it emits

- **Objects:** `@derive(std.Json, std.Eq, std.Show)` structs (adding `Copy` when
  every field is `Copy` and conservatively `<= 64` bytes). Optional fields emit
  `Option<T> = .None` with `@std.Json(omit_empty: true)`; required-but-nullable
  fields emit `Option<T>` without `omit_empty` so `null` stays on the wire.
  `@std.Json(rename: ...)` is emitted whenever the Blood field name differs from
  the wire name; objects with an empty `""` property key fall back to
  `std.json.Value` (since `@std.Json(rename: "")` is rejected).
- **String enums:** `@derive(Copy, std.Json, std.Eq, std.Show)` enums plus a
  `pub fn <Name>.as_str(v: <Name>) -> str` helper returning the exact wire
  string (`None` / `Some` variants are suffixed with `_`). Unions of
  single-string `enum` / `const` branches collapse into one enum; enums
  containing `""` fall back to `str`.
- **Tagged unions:** non-recursive `oneOf` / `anyOf` object unions with a shared
  required single-literal string property (or explicit `discriminator.propertyName`
  and `discriminator.mapping`) emit `@std.Json(tag: "<prop>")` enums, omitting
  the tag field from each variant.
- **Maps:** `additionalProperties` objects without fixed `properties` emit
  `std.BTreeMap<str, T>` (comparison-based, no unseeded hash maps on untrusted
  keys).
- **Arrays and newtypes:** non-recursive named array aliases (such as `Pets`)
  inline directly as `Vec<Pet>`. Named scalars and fallback types emit
  `@std.Json(transparent: true)` single-field `pub raw: T` newtypes (with `Copy`
  on `Copy` scalars). Direct value-size recursion (structs/newtypes not broken
  by `Vec` or `BTreeMap`), recursive tagged unions, conflicting `allOf`s, and
  untagged unions fall back to `std.json.Value`.
- **Bounds:** identifiers are clamped to `<= 128` bytes with amortized O(log n)
  collision suffixes via `NameScope`. Local `$ref`s are walked by borrowed view,
  memoized by interned pointer, and bounded by `max_depth`, `max_nodes`,
  `max_ref_hops`, and `max_steps`.

## API

`generate`, `Options`, `RefRoot`, `Error`, and `Error.Kind`.
