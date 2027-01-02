# bsqlite.cabi

Exported C and WebAssembly ABI entry points (`bsqlite_*` functions and `BSQLITE_*` constants)
over pure `pkg/bsqlite`.

Separating these `@export` cdylib roots from `pkg/bsqlite` lets pure-Blood packages import
`bsqlite` and `sql.sqlite` without FFI authority, callback allowlists, or non-entry
`provide { std.sys.SystemFs }` blocks.

```sh
blood check pkg/bsqlite/cabi/
blood test pkg/bsqlite/cabi/
blood build bsqlite.cabi --cdylib --release --emit-header blood_sqlite.h -o libbsqlite.so
```

Native `bsqlite_open`, `bsqlite_open_image`, and `bsqlite_open_v2` draw each connection's
`hash_key` and SQL RNG seed from `std.sys.Random.Live` automatically (returning `BSQLITE_IO` or
`BSQLITE_LIMIT` on failure, or `BSQLITE_CANTOPEN` when `bsqlite_open_v2` fails while drawing
`hash_key`, and closing any already-opened handle). On freestanding `wasm32`, those calls stay
import-free by providing `std.sys.Random.Fixed`, so every opened connection keeps a fixed
deterministic `hash_key`, and leave SQL `random()` / `randomblob()` unseeded until the host calls
`bsqlite_set_random_seed(db, seed_ptr, 32)` with a non-null 32-byte buffer
(`bsqlite_set_random_seed` only seeds SQL `random()` / `randomblob()`, not `hash_key`); passing a
length other than 32 returns `BSQLITE_MISUSE`, and passing a null pointer with a non-zero length
traps in the `@export` slice wrapper (returning `BSQLITE_TRAP` (`0`) on native and raising a Wasm
trap on `wasm32`).

Writable file-backed `bsqlite_open` and `bsqlite_open_v2` follow `Database.Mode.Write`'s default
`Database.Admission.Trusted`. Pass `BSQLITE_OPEN_FULL_ADMISSION` (`0x40000000`) alongside
`BSQLITE_OPEN_WRITER` (or `BSQLITE_OPEN_READWRITE` in `bsqlite_open_v2`) for
`Database.Admission.Full` on untrusted files; combining it with `BSQLITE_OPEN_READONLY` (or passing
it bare to `bsqlite_open`) returns `BSQLITE_MISUSE`. `bsqlite_open_image` and in-memory
`bsqlite_open`/`bsqlite_open_v2` opens stay `.Full` via `Database.open_memory`. The drop-in
`pkg/bsqlite/compat` `sqlite3_open`/`sqlite3_open_v2` shim forwards only standard `SQLITE_OPEN_*`
flags, so its writable file opens use `.Trusted`.
