# blood-rustc

Optional, read-only, out-of-process `rustc_driver` companion that extracts a
deterministic `schema_version: 1` JSON snapshot of compiled Rust crates' public
semantic interface (keyed by `StableCrateId` and `DefPathHash`) and separate
monomorphic `repr(Rust)` byte layouts for Blood's foreign snapshot mounter
(`compiler/drive/foreign_rust/`).

- **Not part of the base compiler or bootstrap closure.** Pure-Blood builds,
  `std/`, `compiler/`, and `tools/bootstrap-members.txt` never depend on Rust or
  `blood-rustc`.
- **Zero external crates.** Depends only on Rust's `std` and the matched
  toolchain's `rustc_private` sysroot crates.
- **Single-shot and read-only.** Stops immediately after `after_analysis`
  (`Compilation::Stop`), rejects `-o`, `--emit`, `--out-dir`, and `-C incremental=...` in forwarded
  `rustc` arguments, and never reuses a `TyCtxt` across revisions.
- **Fail-closed on toolchain mismatch.** `build.rs` bakes in the building
  `rustc -vV` 40-character lowercase `commit-hash`. Every `extract` run requires
  `--expect-commit <40-hex>` and `--sysroot <dir>` and verifies that
  `--expect-commit`, the baked build commit, and `<sysroot>/bin/rustc -vV` all
  match before launching `rustc_driver`.
- **Build-time vs runtime.** Building requires the `rustc-dev` component and
  `RUSTC_BOOTSTRAP=blood_rustc` (scoped strictly to this crate). Running the
  built binary requires neither `rustc-dev` nor `RUSTC_BOOTSTRAP` — only the
  matched sysroot's `rustc_driver` shared library on `PATH` (Windows),
  `LD_LIBRARY_PATH` (Linux), or `DYLD_LIBRARY_PATH` (macOS).

## Build

```sh
RUSTC_BOOTSTRAP=blood_rustc cargo build --release --locked --offline \
  --manifest-path tools/blood-rustc/Cargo.toml \
  --target-dir target/blood-rustc
```

## Usage

```sh
blood-rustc --version-json

blood-rustc extract \
  --expect-commit <40-lower-hex> \
  --crate regex \
  --out snapshot.json \
  -- --edition=2024 --crate-type=lib --sysroot <sysroot> \
     -L dependency=<deps-dir> --extern regex=<libregex.rmeta> probe.rs
```

`--crate` accepts `<name>`, `<name>=<alias>`, `<name>@<16-lower-hex-scid>`, or
`<name>@<16-lower-hex-scid>=<alias>` to mount duplicate crate versions under
distinct `rust.<alias>` namespaces.
