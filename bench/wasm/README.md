# wasm

This directory holds the `resolver-probe` WebAssembly stack regression probe and the historical
[size snapshot](#size) below. The six-workload Blood-vs-Rust WebAssembly benchmark suite
(`csv_parse`, `csv_count`, `regex_teddy`, `json_ndjson`, `blake3_4mb`, `sha256_4mb`, compiled for
freestanding `wasm32-unknown-unknown` with zero host imports) is maintained outside this
repository.

## Resolver stack regression

`resolver-probe/run.mjs` builds and executes the real parse→resolve path for numeric and
non-numeric literals. It is a regression probe for the old 64 KiB default wasm stack, whose
roughly 71 KiB resolver call chain trapped in `num_suffix_code`; current builds use an explicit
1 MiB stack. Set `BLOOD` to select the compiler binary:

```sh
BLOOD=/path/to/blood node bench/wasm/resolver-probe/run.mjs
```

The probe requires all seven cases to return one resolved expression and rejects host imports.
Each run uses an isolated store under `bench/wasm/out/` with `BLOOD_OBJ_CACHE=0`.

## Size

Measured 2026-12-22 with Blood 0.0.18 and Rust 1.100.1: the same six workloads, SIMD on, no host
imports. Every module returned the pinned answer for all six before its size was recorded.

| build | Blood raw | Rust raw | Blood gzip | Rust gzip |
|---|---:|---:|---:|---:|
| for speed (default, `opt-level=3`) | **228,558** | 255,238 | **70,195** | 95,585 |
| for size (`--opt z`, `opt-level="z"`) | **154,361** | 200,803 | **56,040** | 74,777 |
| for size, then `wasm-opt -Oz` | **140,377** | 175,300 | **52,093** | 71,464 |

Sizes are in bytes. Compressed, Blood is 25% to 27% smaller. Rust uses its stock standard library
with `lto="fat"`, `codegen-units=1`, `panic="abort"` and stripped symbols. Rebuilding that library
for size could shrink it further. This compares these six workloads, not every program.

In that snapshot, Blood compiled with zero `unsafe`, default overflow traps enabled (with explicit
`@overflow(wrap)` on the harness checksum fold and called library helpers), per-shard `-flto=thin`,
and `wasm-ld --lto-O3`; Rust compiled with `-C target-feature=+simd128` over `aho-corasick`,
`serde_json`, `blake3` (`wasm32_simd`), `sha2`, and a crate-free RFC 4180 span walk (3 `unsafe`
blocks, all outside the kernels for allocation and slice entry). Both halves linked with
`--stack-first -zstack-size=1048576` and instantiated with `new WebAssembly.Instance(mod, {})`.
The `regex_teddy` row was asymmetric (`pkg/regex` SIMD128 Teddy vs scalar `aho-corasick`).

To rebuild the size rows in the external suite, add `--opt z` to
`blood build` and set `CARGO_PROFILE_RELEASE_OPT_LEVEL=z`. The last row runs Binaryen 132 on both
modules:

```sh
wasm-opt -Oz --enable-simd --enable-bulk-memory --enable-nontrapping-float-to-int \
    --enable-sign-ext --enable-mutable-globals --enable-multivalue --enable-reference-types \
    in.wasm -o out.wasm
gzip -9 -n -c out.wasm | wc -c     # Apple gzip 487.0.1
```
