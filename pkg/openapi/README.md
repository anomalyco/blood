# openapi

Pure-Blood, zero-`unsafe` OpenAPI 3.0 and 3.1 parser, validator, and
deterministic code generator (`namespace openapi`, `caps: []`, no FFI, no I/O).
Built on [`pkg/jsonschema`](../jsonschema/README.md),
[`pkg/jsonschema/gen`](../jsonschema/gen/README.md), and
[`pkg/yaml`](../yaml/README.md). CLI and file I/O live in
[`apps/bopenapi`](../../apps/bopenapi/README.md).

## What it generates

- **`<stem>.openapi.blood`:** models emitted by `jsonschema.gen` (structs with
  `Copy` when `<= 64` bytes, `Copy` string enums with `as_str`,
  `@std.Json(tag:)` discriminated unions, `std.BTreeMap<str, T>` maps, inlined
  `Vec<T>` array aliases, and `@std.Json(transparent: true)` newtypes). Zero
  `http` dependency.
- **`<stem>.client.blood`:** typed `Client { pub base: str, pub auth: Option<Auth> = .None }`
  over `http.Call` (omitted when `ClientMode.TypesOnly` is set or the spec has no
  operations). Path parameters and request bodies are positional; query, header,
  and cookie parameters live in a `<Op>Params` struct (defaulted when every
  field is optional), followed by a trailing
  `options: http.RequestOptions = http.RequestOptions {}`.
  - `Auth` wraps secrets in `std.Redacted<str>` (`Bearer` via `with_bearer`,
    `ApiKeyHeader`, and `Basic` rejecting `:` in `username`), and is skipped on
    operations declaring `security: []`.
  - Sets `Accept` and non-default `Content-Type` headers, rejects `;` and
    control bytes in `Cookie` values, treats `application/jsonl` as raw and
    `HEAD` responses as empty, and fails with `http.ClientError.Response` on
    non-2xx `text/event-stream` responses (draining up to 64 KiB and closing the
    body handle).
- **`bopenapi.manifest`:** sorted tab-separated `source_sha256`, `output_sha256`,
  `source_path`, and `output_path`.

## Scope and limits

- Strict JSON and YAML 1.2.2 loading: duplicate keys are rejected in both
  formats, YAML is single-document with bounded alias, node, and expanded-byte
  (64 MiB) budgets, and non-finite YAML floats are rejected.
- Local `#/...` `$ref`s only; external `$ref`s fail closed with `openapi[E04]`.
- `ParseOptions` bounds `max_input_bytes` (32 MiB), `max_depth` (128),
  `max_schemas` (32,768), `max_operations` (16,384), `max_ref_hops` (64), and
  `max_diagnostics` (128).
