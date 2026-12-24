# Architecture invariants and review bar

Status: normative

Cross-cutting architecture rules, canonical module owners, and the PR review checklist. Enforce rules with types, `compiler/lint/`, `compiler/rewrite/`, and CI diff ratchets first; keep prose here only to locate an owner or guide reviewer judgment.

## Where each rule lives

Edit each rule in its single owner; never copy it across pages.

| Topic | Owner |
| --- | --- |
| Workflow, tooling, zero back-compat, top-level gates | [`AGENTS.md`](../AGENTS.md), [`compiler-workflow.md`](compiler-workflow.md) |
| Syntax, idioms, visibility, folders, APIs, DSLs, lint | [`blood-style.md`](blood-style.md) |
| Naming, `Owner.Companion`, `Service.Impl`, errors, verbs, `@derive` tags | [`lexicon.md`](lexicon.md) |
| Runtime and `std` defaults, trust boundaries | [`blood-defaults.md`](blood-defaults.md) |
| Architecture invariants, canonical owners, PR checklist | This page |

## Core invariants

- **Stop instead of hacking.** Do not duplicate, mirror, or stack local workarounds around an analysis, parser, table, resolver, or invariant another module owns. Fix the root, or stop and report the upstream gap.
- **No forced merging or surface bloat.** Keep distinct concepts separate. Do not widen `std` for trivial codec-local `const` tables, or widen a `priv` type to `pub` just for cross-file helpers (prefer free `priv fn`s; use a `priv` type with `pub fn Type.method` only when dot syntax is needed). Keep test-only helpers and oracles in `*_tests.blood`.
- **Pure, tracked queries.** Query producers implement `Stage<R>` over `R: Reads` (`pkg/core/query.blood`) with no ambient filesystem, environment, or cache. Every read (including absence) enters a canonically sorted `blood_core.CacheKey`.
- **No new bespoke caches or hand-rolled keys.** Do not add a persistent cache layer, sidecar, `*_DOMAIN` constant, raw `std.hash.Blake3.derive_key` / `std.hash.blake3_derive_key` / unkeyed BLAKE3 call, or custom key-framing helper for compiler caching outside the digest and store owners below. *(target)* Consolidate post-query caching onto one closed domain registry, one derived key encoder, and one lookup path: one input struct is each step's sole argument and whole key, and later steps key on earlier outputs instead of re-deriving inputs.
- **Cache-key soundness.** Lookup keys use full 256-bit digests (never truncated), length-framed and variant-tagged fields (no raw string concatenation; no `if x is .Some { pack }` without an `else` tag), and preserve order unless order-independence is proven. Keep zero-digest sentinels, `stat` metadata (accelerator only, never key material), and store-local ordinals out of shared keys. Name new domains `blood.*` (not `b2.*` or `k2.*`), bump versions when inputs change, and register persistent caches with `blood cache prune`. *(target)* Key objects by IR bytes plus resolved toolchain identity; keep keys that skip IR rendering workspace-local until recompute-and-compare verification runs clean; keep incrementally patched dev binaries unshared.
- **No untracked bypass knobs.** Avoid new `BLOOD_*` bypass or debug env vars. Any env var affecting compilation, output, or caching reads via `compiler/drive_core/host.blood` and is listed in `compiler/drive/test_run/verdicts.blood` (guarded by `compiler/drive/test_run/verdict_env_drift_tests.blood`).
- **No duplicate checks in scripts.** Put syntax, naming, and style rules in `compiler/lint/` and `compiler/rewrite/`, and formatting in `compiler/print/`, never as duplicate regexes in `apps/bdev/` or shell scripts.

## Canonical owners

Check here before adding a helper. Query live symbols with `blood map` and `blood show` instead of copying inventories.

| Concern | Owner | Entry points |
| --- | --- | --- |
| Tracked queries, cache keys | `pkg/core/query.blood`, `pkg/core/cache.blood`, `compiler/query/` | `Stage<R>`, `Reads`, `CacheKey`, `cache_key` |
| Digests, cache format | `pkg/core/identity.blood`, `compiler/ir/hash.blood`, `std/hash.blood` | `blood_core.digest`, `ContentDigest`, `CACHE_FORMAT`, `blood.Hash` |
| Store, WAL, envelopes, packs | `compiler/store_v2/wal.blood`, `compiler/store_v2/backing/pin.blood` | `envelope`, `open_envelope`, `detach_shared_pack_at`, `verify_and_sync_private_copy` |
| Cache roots, access, pruning | `compiler/host/cache_paths.blood`, `compiler/drive_core/paths.blood`, `compiler/drive/cache/` | `CacheEnv`, `CacheAccess`, `cache_override_dir`, `WorkspaceStore`, `is_cache_dir_usable` |
| Private dirs, POSIX masks | `compiler/dev/worker.blood`, `compiler/drive_core/paths.blood` | `GROUP_OTHER_WRITE_MASK`, `verify_private_dir`, `private_worker_dir_path` |
| Stage IDs, object cache | `compiler/drive_core/identity/stage_identity.blood`, `compiler/emit/cc/objcache.blood` | `StageIds`, `ObjCacheSelection`, `emit_host_obj_cache_select` |
| Env reads, drift table | `compiler/drive_core/host.blood`, `compiler/drive/test_run/verdicts.blood` | `env_text`, `env_is_one`, `env_value_disabled` |
| Paths, `std/` check | `std/path.blood`, `std/path/os_path.blood`, `std/sys/fs/physical_path.blood`, `compiler/drive_core/host_path.blood`, `compiler/resolve/names.blood` | `PathFlavor`, `OsPath`, `parse_win_prefix`, `std.os.physical_path`, `is_std_path` |
| FS, atomic writes, locks, dirfds | `std/sys/fs.blood`, `std/sys/fs/lock.blood`, `std/os/fd/dir.blood` | `std.sys.Fs`, `write_atomic`, `Fs.Lock`, `DirFd`, `BorrowedDirFd` |
| Errno, I/O errors | `std/os.blood`, `std/os/errno.blood`, `std/sys.blood`, `std/sys/pal/win/host.blood`, `std/sys/pal/win/fs/convert.blood` | `std.os.Errno`, `IoError`, `IoKind`, `io_of`, `win32_error_to_errno`, `win_ntstatus_to_errno` |
| Git, manifests, mirrors | `pkg/git/`, `compiler/drive/pkg_git/`, `compiler/drive_core/workspace/` | `pkg_name_fault`, `win_reserved_device`, `manifest.blood`, `pkg_mount.blood` |
| Targets, toolchain, linker | `compiler/drive_core/target.blood`, `compiler/drive_core/link_policy.blood`, `compiler/drive_core/toolchain/`, `compiler/emit/cc/probe.blood` | `Target`, `LinkLld`, `link_elf_lld`, `probe_cc` |
| Codecs, URLs, HTML | `std/bind/`, `compiler/codec/`, `std/enc/`, `std/url/`, `pkg/html/` | `bind.Pack`, hex/base64/percent, `html.Html`, `html.Buffer` |
| Untrusted-key maps | `std/btree/`, `std/map/secure.blood` | `std.BTreeMap`, `std.BTreeSet`, `std.SecureMap` |
| CLI, print, lint, rewrite | `std/cli/`, `compiler/drive/cli_parse.blood`, `compiler/print/`, `compiler/lint/`, `compiler/rewrite/` | `cli.Command`, `VERB_SPECS` |

## PR review checklist

Judge design first, before line-by-line bugs. Leave mechanically checkable syntax, formatting, and visibility to `blood check`, `blood lint`, `blood rewrite`, and CI ratchets (not line-count rules).

1. **New cache or domain?** Reuses `Stage<R>`, `store_v2`, or an existing pruned cache instead of a new sidecar or `*_DOMAIN`?
2. **New hash or key site?** Uses the canonical digest/envelope owner with full 256-bit, framed, tagged, order-honest, `stat`-free, non-zero inputs, bumping the version when inputs change?
3. **Duplicate helper or workaround?** Reuses or extends the canonical owner (fixing upstream roots) instead of copying a helper, mirroring a pass, or force-merging distinct concepts?
4. **New or changed `pub` API?** Minimal (no test-only exports, internal `pub` widening, or compat shims; old path deleted with its last caller), matches [`blood-style.md`](blood-style.md) and [`lexicon.md`](lexicon.md), with honest `needs`, `fails`, and `///`?
5. **New env var, flag, or bypass?** Justified (no hidden bypass or unimplemented `--help` flag), named `BLOOD_*`, read via `compiler/drive_core/host.blood`, and listed in `verdicts.blood` / `VERB_SPECS`?
6. **Correctness, proof, and rent?** Zero soundness bugs or unresolved in-diff defects, complexity pays rent, tests (plus outside judges for LLVM, parser, or runtime edits) cover the contract, and non-trivial `perf` PRs show a measured before/after win?
