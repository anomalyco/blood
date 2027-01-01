# `settings` (early)

Pure-Blood (`caps: []`, no FFI) declarative application settings schema, typed
keys, immutable TOML 1.1 snapshots, comment-preserving TOML edits, and the
`Store` persistence service with a deterministic in-memory `Store.Memory` layer.

## Boundary vs `pkg/config`

- `pkg/config` (`caps: [.Env, .Fs]`) loads flat layered `.env`, TOML, and
  environment-variable startup configuration.
- `pkg/settings` (`caps: []`) models user-facing and config-only application
  settings from one data-only `Schema` (no stored closures), preserves comments
  and layout during TOML edits, tracks revisions and BLAKE3 content hashes for
  compare-and-swap writes, and redacts secret values as `"<REDACTED>"`.

## Exports (`namespace settings`)

- **Values & keys (`value.blood`):** `Tier`, `PathKind`, `Value`, `Value.Kind`,
  `Key<T>`, `Error`, `Codec` (built-in impls for `bool`, `i64`, `f64`, `str`,
  `Vec<str>`, `Option<ui.tokens.KeyChord>`), and `@derive(settings.Codec)`
  (`derive_codec`, `snake_case` wire names for non-empty, non-linear, fieldless
  enums).
- **Schema (`schema.blood`):** `OptionItem` (`OptionItem.from_choice`),
  `ActionTone`, `Control`, `Entry` (`Entry.Options`, `Entry.from_key`),
  `ConfigEntry` (`ConfigEntry.Options`), `Row`, `Section`, `Pane`, `Schema`,
  `Schema.Builder`, and `Schema.Error`.
- **Snapshots (`snapshot.blood`):** `Entry.State`, `Snapshot.Status`, and
  `Snapshot` (`empty`, `from_toml`, `from_pairs`, `revision`, `content_hash`,
  `overrides`, `value`, `get`, `state`, `status`, `config_only_overrides`,
  `format_state`).
- **Edits (`edit.blood`):** `Change` (`Set`, `Reset`, `ResetAll`),
  `apply_pairs`, `apply_toml`, and `apply_toml_batch`.
- **Store (`store.blood`):** `Store`, `Store.Error`, `Store.TestControl`, and
  `Store.Memory`.

## Secrets and redaction

`Entry`, `ConfigEntry`, `Schema`, and `Snapshot` implement `std.Show` manually
so secret defaults and stored values are never printed raw (secret defaults
render as `"<REDACTED>"`, and `Snapshot` prints only revision, override count,
and status). `Key<T>` and `Change.Set` are schema-less and print their raw `default` or
`Value` in `std.Show`; avoid logging them when they may carry secrets.
