# jsonschema.gen

Pure-Blood, zero-`unsafe` deterministic JSON Schema to Blood type generator
(`namespace jsonschema.gen`, `caps: []`, no FFI, no I/O). Depends only on
[`pkg/jsonschema`](../README.md) and [`pkg/graph`](../../graph/README.md)
(plus `std.json` for RFC 6901 pointers).

## What it emits

- **Objects:** `@derive(std.Json, std.Eq, std.Show)` structs (adding `Copy` when
  non-empty, every field is `Copy`, and conservatively `<= 64` bytes). Optional
  fields emit `Option<T> = .None` with `@std.Json(omit_empty: true)`;
  required-but-nullable fields emit `Option<T>` without `omit_empty` so `null`
  stays on the wire. Objects with an empty `""` property key or explicit
  `additionalProperties` (`true` or a schema) alongside `properties` fall back
  to `std.json.Value` so extra keys are never silently dropped.
- **String enums:** `@derive(Copy, std.Json, std.Eq, std.Show)` enums plus a
  `pub fn <Name>.as_str(v: <Name>) -> str` helper returning the exact wire
  string (`None` / `Some` variants are suffixed with `_`). Unions of
  single-string `enum` / `const` branches collapse into one enum; enums
  containing `""` fall back to `str`, and `enum: []` falls back to
  `std.json.Value` (not `null`).
- **Tagged unions:** non-recursive `oneOf` / `anyOf` object unions with a shared
  required single-literal string property (or explicit `discriminator.propertyName`
  and `discriminator.mapping`) emit `@std.Json(tag: "<prop>")` enums, omitting
  the tag field from each variant.
- **Maps:** `additionalProperties` objects without fixed `properties` emit
  `std.BTreeMap<str, T>` (comparison-based, no unseeded hash maps on untrusted
  keys).
- **Arrays and newtypes:** non-recursive named array aliases within
  `min(max_depth, 127) - 1` (total generic nesting capped at 127 wrappers) inline directly as `Vec<T>`. Named scalars and fallback
  types emit `@std.Json(transparent: true)` single-field `pub raw: T` newtypes
  (with `Copy` on `Copy` scalars). Direct value-size recursion, recursive tagged
  unions, conflicting `allOf`s (including conflicting `additionalProperties`),
  sibling schema keywords on `$ref` (Draft 2020-12) or `oneOf`/`anyOf`, and
  untagged unions fall back to `std.json.Value`.
- **Bounds and validation:** `target_namespace` is validated as dot-separated
  non-keyword ASCII identifiers (`<= 128` bytes per segment, `<= 1024` bytes total). Identifiers are clamped
  to `<= 128` bytes with amortized O(log n) collision suffixes. Local `$ref`s,
  planned type expressions, and `Copy` sizes are memoized per node so diamond
  `$ref`s stay linear, bounded by `max_depth`, `max_nodes`, `max_ref_hops`, and
  `max_steps`. `RefRoot` selects `#/$defs` or `#/components/schemas`.

## API

- **One-call:** `generate`, `Options`, `RefRoot`, `Error`, `Error.Kind`.
- **Incremental (for multi-schema tools such as `pkg/openapi`):** `SchemaSet`
  (`new`, `any_id`, `is_nullable`, `param_shape`, `intern_pointer`,
  `format_pointer`, `find_object_index`, `sorted_object_indices`,
  `load_named_map`, `parse_schema_at`), `ParamShape`, `Planner` (`new`,
  `claim_type`, `plan_expr`, `array_item`, `unwrap_nullable_ref`,
  `format_expr`, `render_file`), `FileHeader`, `PlannedType`, `Presence`,
  `Nullability`, `SchemaId`, `PointerId`.
- **Shared naming helpers:** `NameScope` (`new`, `claim`, `claim_field`),
  `is_keyword`, `is_valid_namespace`, `to_upper_camel`, `to_snake_case`,
  `push_blood_string`, `push_doc_line`.
