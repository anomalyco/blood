# `ui.hot`

Pure-Blood hot-reload and update-gating primitives (`namespace ui.hot`, `caps: []`, zero
dependencies, zero FFI). Kept independent of `pkg/ui` so desktop, release, and packaging packages
can share identifiers, holds, signing metadata, and transition decisions without linking a UI host.

## Modules

| File | Main public items |
|---|---|
| `id.blood` | `Error` (`std.Show`), `TeamId`, `BundleId` (`parse`, `as_str`) |
| `signing.blood` | `RuntimeHardening`, `Signature`, `HostVerifier`, `SigningMeta` |
| `holds.blood` | `IdleGate`, `Hold`, `Hold.Kind`, `ActiveHold`, `BusyLease`, `Holds`, `Holds.Registry`, `Holds.TestControl`, `Holds.Memory`, `with_hold` |
| `meta.blood` | `SCHEMA_VERSION`, `SCHEMA_TAG`, `NominalAbi`, `NominalDiff`, `SnapshotRange`, `ImageMeta` (`with_signing`, `parse_json`, `to_json`) |
| `transition.blood` | `ReloadMode`, `ReloadPolicy`, `ReloadInfo`, `ReloadInfo.Kind`, `SnapshotPlan`, `RestartReason`, `RejectReason`, `Transition` (`classify`, `std.Show`) |

## Key contracts

- **Identifiers:** `TeamId` matches `[A-Z0-9]{10}`. `BundleId` is reverse-DNS with at least 2
  dot-separated labels, at most 255 bytes total, and `1..=63` ASCII `[A-Za-z0-9-]` bytes per label
  with no leading or trailing `-`.
- **Holds:** `Holds` and `Holds.TestControl` are `shareable` services; `Holds` has no default layer,
  so callers provide a host layer or `Holds.Memory` (`Holds.TestControl` is its deterministic
  simulation clock control). `Holds.Registry` is structurally non-`Clone` (via
  `std.sync.Atomic<u64>`, staying affine and `Portable + Shareable`), owns `BusyLease` creation and
  release, and stamps each lease with a unique non-zero issuer token from
  `std.sync.next_unique_id()`; passing a lease to a
  different registry or `Holds.Memory` scope traps (outside the mutex in `Holds.Memory`). Scoped
  leases appear in `holds()` as `"lease:<u64>"`; `clear_hold(id)` removes matching holds and makes a
  later `release(move lease)` on the issuing registry a no-op. `set_holds(owner, holds)` replaces
  only `owner`'s `.Keyed` holds in `O((n + m) log m)` time via `std.BTreeMap`, preserving original
  insertion position and `since` for already-active IDs and collapsing duplicates last-write-wins.
  `IdleGate.min_user_idle` defaults to 5 seconds (`ReloadPolicy.idle.min_user_idle` defaults to
  `.None`, while `require_no_active_drag` and `require_no_modal` remain `true`).
- **Signing trust:** `SigningMeta.verified` requires `HostVerifier` (an unsealed, `shareable`, open
  caller-attestation marker with no default layer; tests define a local `layer: HostVerifier {}`).
  It guards against accidental construction, not untrusted Blood code. `ImageMeta.parse_json`
  ignores any `"verified"` JSON field and always returns `is_verified() == false`;
  `ImageMeta.to_json` never emits `"verified"`. In `Transition.classify`, the `Hardened`
  team-match check compares declared `Signed.team_id` to predict load compatibility only unless
  `require_notarized` or `expected_team_id` is set; hosts must independently validate candidate
  images before loading.
- **`.state-abi.json` v4:** `schema` is `"blood.hot_state_abi.v4"` (other canonical `v<u32>` tags
  return `Error.UnsupportedSchema`; leading-zero tags such as `v04` return `Error.InvalidJson`).
  Digests are full 256-bit `[u8; 32]` values encoded as 64 hex digits (mixed case accepted, emitted
  lowercase). `snapshot` is required (object or `null`); `setup_hash` may be omitted or `null`;
  `mutable_statics` may be omitted (defaults to `[]`). `signing.signature` is
  `{"kind":"unsigned"}`, `{"kind":"ad_hoc"}`, or
  `{"kind":"signed","team_id":"...","notarized":true|false}` (a malformed `team_id` returns
  `Error.InvalidTeamId`). Duplicate keys in root and parsed nested objects, unsorted or duplicate
  `nominals`, non-power-of-two `align`, and `snapshot.min_read > current` are rejected. Nesting is
  capped at depth 16; `parse_json` materializes the JSON DOM (including ignored fields), so callers
  must bound external sidecar byte size before calling it. `to_json` writes `nominals` in caller
  order without re-validating public fields.
- **Mutable statics:** Per-dylib mutable statics start fresh on every `PatchInPlace` or
  `MigrateInPlace`; keep durable state in the root state type or host-owned services.
  `ReloadPolicy.allow_mutable_statics` defaults to `false`, forcing `Restart(.StaticsChanged)` when
  either image lists any entry in `mutable_statics`.
- **Deferred:** The compiler currently still emits `.state-abi.json` v3 (which `parse_json` rejects
  with `Error.UnsupportedSchema { got: 3 }`). The v4 compiler emitter, dynamic-library `Entry`
  vtable, and host loader live in a later wave.
