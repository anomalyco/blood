# Runtime and standard library defaults

> [!WARNING]
> **Blood's cryptography (`std.crypto` and BLAKE3 in `std.hash`) and TLS are early pre-alpha and unaudited. Do not use them in production.** Their APIs will change.

What Blood picks when you don't say, what each choice costs, and how to change it.

| Area | Default | What it costs | Change it |
|---|---|---|---|
| [Maps](#maps) | Fast hash, no random seed | Chosen keys can make lookups slow | `std.SecureMap` |
| [Memory](#memory) | Each thread keeps some freed memory | The process stays bigger after a burst | `BLOOD_RT_NOCACHE=1`, for debugging |
| [CPU](#cpu) | AVX2 on x86-64, Apple M1 on a Mac | Won't start on older CPUs | `BLOOD_CPU=generic` |
| [macOS version](#macos-version) | 15.0 or newer | Won't start on older systems | `MACOSX_DEPLOYMENT_TARGET=14.4` |
| [Budgets](#budgets) | Compile-time: 50M steps, 1M allocs, 64 MiB, 4,096 nested calls | Over-limit run refused | `@budget` (steps/allocs) |
| [What a package may do](#what-a-package-may-do) | Fetched packages get no access or C calls | Grant access by hand | `Dep { caps, allow_ffi }`, `Grant` |
| [TLS](#tls) | TLS 1.3 only | No check for revoked certificates | Don't use it in production |
| [Standard library](#the-prebuilt-standard-library) | Compiled copy ships with `blood` | None (skips rebuilding `std`) | `BLOOD_STD_STORE` |

## Maps

`std.Map`, `std.Set` and `std.OrderedMap` hash with no random seed. That makes them fast, gives the same
order on every run, and lets them work at compile time. Someone choosing colliding keys can make
every lookup scan the map.

**Don't put untrusted keys in them.** Use `std.SecureMap<K, V>` (or `<T, ()>` for a set), which
uses SipHash-1-3 with a random key (`needs { std.sys.Random }`). In `caps: []` code, prefer
`std.BTreeMap`/`std.BTreeSet` over a fixed-key `with_key(key)` (tests and compile-time code only).

`pkg/http` never puts request headers in a map. It scans them in order and limits how many it accepts: 32
for HTTP/1.1, unless you raise `Config.max_headers`.

## Memory

Blood has no garbage collector and no hidden reference counts. Only types made for sharing, such as
`Shared`, `Channel` and `Sink`, count references. A `str` of up to 23 bytes needs no allocation.

Native uses 4 MiB segments, 64 KiB slices (`wasm32` uses its own):

- **Up to 2,064 B:** per-thread 64 KiB pages (47 classes).
- **Up to 4,128,704 B** (align <=64 KiB): 64 B extents, growing in place.
- **Larger or wider:** direct OS maps (POSIX caches <=32 MiB, <=64 MiB total, 1 s decay).
- **Retention:** 1-64 MiB/thread (purges >2x, 1 s decay), detached on exit. Windows and
  strict-overcommit Linux commit on demand, decommit on purge.

Three switches help find memory bugs (keep the `BLOOD_RT_` prefix):

| Set | Effect |
|---|---|
| `BLOOD_RT_SCRUB=1` | Fills freed memory with `0xDD` and checks it before reuse |
| `BLOOD_RT_NOCACHE=1` | System allocator (`leaks`/Instruments; `--asan`/`--tsan` imply it on Linux/macOS); 64-bit Linux KDF scratch >=128 KiB may still use `mmap` |
| `BLOOD_RT_GUARD=1` | Puts allocations next to guard pages |

## CPU

| Target | Builds for |
|---|---|
| x86-64 | `x86-64-v3`: AVX2, so Intel Haswell, AMD Zen or newer |
| Linux arm64 | `armv8.2-a` with dot product and LSE atomics |
| Windows arm64 | `armv8-a` with LSE atomics and crypto |
| Macs with Apple silicon, and Apple simulators | `apple-m1` |
| iPhone and other Apple devices | Clang's default for the device |
| WebAssembly | 128-bit SIMD, bulk memory, mutable globals, sign extension and saturating conversions |

Override with `BLOOD_CPU`:

- `BLOOD_CPU=generic` omits the optional CPU flag on every target, including `-msimd128` on WebAssembly
  (keeping the other four features above; SIMD lowers without `simd128`). `BLOOD_CPU=no-simd128` also
  passes `-mno-simd128` to LLVM.
- `BLOOD_CPU=x86-64-v4` names another CPU (enables AVX-512).
- Values starting with `-` (such as `-march=armv8-a+crypto`) pass straight to Clang.

Cross-architecture builds ignore `BLOOD_CPU`, except `generic` and WebAssembly features like `no-simd128`.

Some hashing and encryption code (such as SHA-256, AES-GCM and CRC-32) checks for CPU instructions at run
time and uses them if present. On x86-64, `BLOOD_CPU=-mno-sha`, `-mno-aes` or `-mno-pclmul` (and
`BLOOD_CPU=native` without SHA) drop the matching helpers and checks; because `-mno-*` replaces
`-march=x86-64-v3`, `-mno-sha` picks scalar SHA-256, while `native` on an AVX2 CPU without SHA uses direct
AVX2.

`blood test` runs unoptimized and `blood test --release` optimized; both share the CPU target without
reusing each other's results.

## macOS version

Programs built for macOS need 15.0 or newer. `MACOSX_DEPLOYMENT_TARGET` accepts `14.4`, `14.5.1` or `16`;
values below 14.4 or unreadable ones keep the default. Builds for iOS and other Apple systems ignore it.

## Budgets

`@budget(max_steps: .., max_heap_allocs: .., max_buffer_copies: ..)` limits a `fn` or `const` (not
`test`).

- **Compile time:** defaults above; caps are 500M steps and 10M allocs. The 64 MiB cumulative VM
  byte cap and 4,096 nested calls (`host_depth_limit`) are fixed (`@budget` cannot raise them).
- **Run time:** going over traps with `step_budget_exceeded`, `heap_budget_exceeded` or
  `buffer_copy_budget_exceeded` on executed paths. `provide { std.mem.Arena }` memory is uncounted.
  Native `max_steps` skips `std` runtime, sync and task internals (not callbacks); the VM counts
  them.

Budgets can block inlining; wrap a small private `fn` instead of the hot function.

## What a package may do

To limit what a workspace package can `provide` or grant and its `main` can need, set `caps` in its
`package.blood`. Without it, there's no such limit. Callers can pass more: `needs { std.sys.Env }` works
with `caps: []`. Tests also get `test_caps`.

A package you fetch gets nothing until you grant it:

- **Direct dependency:** `Dep { caps: [...] }` is all it gets. Its own manifest can only ask for less.
- **Dependency of a dependency:** if it asks for access, the root manifest needs a `Grant` that names the
  chain, such as `Grant { via: ["http", "tls"], caps: [.Fs] }`. Only the root's grants count. A new chain or a wider
  request needs a new grant.
- **C code:** `allow_ffi: true` on the `Dep` or `Grant`. This runs **trusted native code** with all of
  your program's rights. It isn't a sandbox. `ffi.symbols` lists what the package links, so read it first.
- **C callbacks:** a fetched package may define `@export` or `@c_fn` functions only if you list each
  exact name in `allow_callbacks`.

`package.lock` pins every fetched package's contents. Blood verifies and reads them directly from
the read-only per-user package cache (`~/.cache/blood/v1/pkgs`,
`%LOCALAPPDATA%\blood\cache\v1\pkgs` on Windows) without copying them into the checkout, and
refuses any entry not matching the lock.

### Using a dependency's C service

Your root package can `provide` a C service without an `ffi` block when a direct dependency owns the
service and you gave it `allow_ffi: true`. For example, `provide { ui.WindowHost }` for a desktop app.

The `provide` must be written in the body of the root `main` or a test. It doesn't work in a helper, a
closure or a forked task. It also doesn't cover:

- `std.os.Libc`, `std.Unsafe` or C functions the root declares itself
- a service marked `@indirect`
- `test_deps`, dependencies of dependencies, even with a `Grant`, or packages other than the root

Those need an `ffi` block.

## TLS

`pkg/tls` and `pkg/tls/io` implement TLS 1.3 and X.509 validation in Blood, with no outside TLS library.
They have no TLS 1.2 and don't check whether a certificate was revoked. They are unaudited: see
[`pkg/tls/README.md`](../pkg/tls/README.md) and the [security policy](../.github/SECURITY.md).

## The prebuilt standard library

`blood` ships a prebuilt `std-store`. With local `std/package.blood`, commands stage `std/`, except
POSIX writable-store non-`std` `build`/`run` on a cold or backed private cursor matching `std/`.
`BLOOD_STD_STORE=DIR` picks another copy; `0` stays local here and loads no `std` elsewhere (where
unreadable `DIR` fails). Unset to restore.
