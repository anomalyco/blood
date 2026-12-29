# bsqlite ACID oracle and sync check

The standalone `bench_acid.sh` / `bench_acid_gen.sh` benchmark harness has been
removed; use [`bench/bsqlite/`](../../../bench/bsqlite/README.md) for `bsqlite`
benchmarks. This directory keeps the pinned SQLite oracle fetcher, the
interop/crash oracle (`acid.sh`), and the Linux `fsync`/`fdatasync` check
(`sync.sh`).

## Setup and run

From the repository root, fetch and build the SQLite release pinned in
`sqlite.pin` (verifying zip SHA-256, `sqlite3.c` SHA3-256, and source ID, and
writing `target/oracle/VERSIONS.txt`):

```sh
sh tools/bsqlite-trust/oracle/bench_acid_fetch.sh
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
sh tools/bsqlite-trust/oracle/sync.sh /path/to/bsqlite
```

`sync.sh` generates its empty WAL base fixture, 1,000-insert SQL scripts, and
in-process `libsqlite3.a` runner inside a temporary directory and deletes them
on exit.
