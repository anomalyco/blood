# WAL oracle

`blood-dev bsqlite-trust gen-oracle <out-dir>` writes `edge.db` plus `wal.db` and a live
`wal.db-wal` (two inserts and one update that exist only in the log).
`blood-dev bsqlite-trust oracle --wal <bsqlite> <wal.db> [queries]` gives each engine a fresh
disposable copy of the pair per query and compares the database and WAL bytes before and after,
so an accidental write, checkpoint, or stray sidecar fails the run.

SQLite checkpoints a WAL when the last connection closes. The generator prevents that by keeping
the writer's `sqlite3` connection open on stdin until it writes a readiness marker, copying
`wal.db` and `wal.db-wal` while the connection stays open, and then closing stdin.

Output directories, input databases, and sidecar paths must be regular non-symlink entries;
child processes run with a minimal environment (so `LD_LIBRARY_PATH` is not forwarded).
