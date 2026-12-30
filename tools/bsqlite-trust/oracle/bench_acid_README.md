# bsqlite ACID oracle and sync check

The standalone `bench_acid.sh` / `bench_acid_gen.sh` benchmark harness has been
removed; use [`bench/bsqlite/`](../../../bench/bsqlite/README.md) for `bsqlite`
benchmarks. This directory keeps the pinned SQLite release (`sqlite.pin`), the
query lists, and the interop/crash oracle (`acid.sh`); the pinned SQLite
fetcher and Linux `fsync`/`fdatasync` check live under
`blood-dev bsqlite-trust`.

## Setup and run

From the repository root, fetch and build the SQLite release pinned in
`sqlite.pin` (verifying zip SHA-256, `sqlite3.c` SHA3-256, and source ID, and
writing `target/oracle/VERSIONS.txt`):

```sh
blood-dev bsqlite-trust fetch-oracle
```

Run the interop and crash oracle (Linux checks the pinned release from
`sqlite.pin`; macOS expects `/usr/bin/sqlite3`):

```sh
sh tools/bsqlite-trust/oracle/acid.sh /path/to/bsqlite target/oracle/sqlite3
```

On Linux (with `gcc` and `strace`), count completed `fsync`/`fdatasync` calls
across 1,000 WAL autocommit inserts under `synchronous=NORMAL` and `FULL` for
the pinned `sqlite3` CLI, an in-process `libsqlite3.a` runner, and `bsqlite`:

```sh
blood-dev bsqlite-trust sync /path/to/bsqlite
```

`blood-dev bsqlite-trust sync` generates its empty WAL base fixture,
1,000-insert SQL scripts, and in-process `libsqlite3.a` runner inside a
temporary directory and deletes them on exit. Output directories and oracle
inputs must be regular non-symlink entries, and child processes run with a
minimal environment (`LD_LIBRARY_PATH` is not forwarded).
