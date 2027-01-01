# `ui.hot`

Pure-Blood hot-reload and update-gating primitives (`namespace ui.hot`, `caps: []`, zero
dependencies, zero FFI). Kept independent of `pkg/ui` so desktop, release, and packaging packages
can share identifiers, holds, signing metadata, and transition decisions without linking a UI host.

## Modules

| File | Main public items |
|---|---|
| `id.blood` | `Error` (`std.Show`), `TeamId`, `BundleId` (`parse`, `as_str`) |
| `signing.blood` | `RuntimeHardening`, `Signature`, `HostVerifier`, `HostVerifier.Test`, `SigningMeta` |
| `holds.blood` | `IdleGate`, `Hold`, `Hold.Kind`, `ActiveHold`, `BusyLease`, `Holds`, `Holds.Registry`, `Holds.TestControl`, `Holds.Memory`, `with_hold` |
| `meta.blood` | `SCHEMA_VERSION`, `SCHEMA_TAG`, `NominalAbi`, `NominalDiff`, `SnapshotRange`, `ImageMeta` (`with_signing`, `parse_json`, `to_json`) |
| `transition.blood` | `ReloadMode`, `ReloadPolicy`, `ReloadInfo`, `ReloadInfo.Kind`, `SnapshotPlan`, `RestartReason`, `RejectReason`, `Transition` (`classify`, `std.Show`) |

## Key contracts

- **Identifiers:** `TeamId` matches `[A-Z0-9]{10}`. `BundleId` is reverse-DNS with at least 2
  dot-separated labels, at most 255 bytes total, and `1..=63` ASCII `[A-Za-z0-9-]` bytes per label
  with no leading or trailing `-`.
- **Holds:** `Holds` has no default layer; callers provide a host layer or `Holds.Memory`.
  `Holds.Registry` owns `BusyLease` creation and release so external host layers reuse one hold
  table while keeping the lease ID private. Scoped leases appear in `holds()` as `"lease:<u64>"`;
  `clear_hold(id)` removes matching holds and makes a later `release(move lease)` a no-op.
  `set_holds(owner, holds)` replaces only `owner`'s `.Keyed` holds and preserves `since` for
  already-active IDs. `IdleGate.min_user_idle` defaults to 5 seconds (`ReloadPolicy.idle` defaults
  to `.None`).
- **Signing trust:** `SigningMeta.verified` requires `HostVerifier` (unsealed, no default layer;
  `HostVerifier.Test` for tests). `ImageMeta.parse_json` ignores any `"verified"` JSON field and
  always returns `is_verified() == false`; `ImageMeta.to_json` never emits `"verified"`.
- **`.state-abi.json` v4:** `schema` is `"blood.hot_state_abi.v4"` (other `v<u32>` tags return
  `Error.UnsupportedSchema`). Hashes are 32 hex digits (emitted lowercase). `setup_hash` may be
  omitted or `null`; `mutable_statics` may be omitted (defaults to `[]`). `signing.signature` is
  `{"kind":"unsigned"}`, `{"kind":"ad_hoc"}`, or
  `{"kind":"signed","team_id":"...","notarized":true|false}`. Duplicate keys in root and parsed
  nested objects, unsorted or
  duplicate `nominals`, non-power-of-two `align`, and `snapshot.min_read > current` are rejected.
- **Mutable statics:** Per-dylib mutable statics start fresh on every `PatchInPlace` or
  `MigrateInPlace`; keep durable state in the root state type or host-owned services.
  `ReloadPolicy.allow_mutable_statics` defaults to `false`, forcing `Restart(.StaticsChanged)` when
  either image lists any entry in `mutable_statics`.
- **Deferred:** The dynamic-library `Entry` vtable and host loader live in a later wave.
