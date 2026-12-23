import { BSQLITE, BSQLITE_TABS } from "./bsqliteSpec"
import { Band, Defs, ToolChart, ToolMasthead, ToolShell, VerifyBlock, WorksAndLimits } from "./ToolPrimitives"

const EDIT = `(
  set -e
  dir=$(mktemp -d)
  db="$dir/stock.db"
  sqlite3 "$db" 'CREATE TABLE stock(id INTEGER PRIMARY KEY, qty INTEGER);
                 INSERT INTO stock VALUES(1, 12);'
  ./bsqlite "$db" 'BEGIN;
                   UPDATE stock SET qty = qty - 1 WHERE id = 1;
                   COMMIT;'
  sqlite3 "$db" 'SELECT qty FROM stock WHERE id = 1;
                 PRAGMA integrity_check;'
)`

export function BsqlitePage() {
  return (
    <ToolShell>
      <ToolMasthead
        title="bsqlite"
        lead={<>
          <code>bsqlite</code> reads and edits SQLite 3 files. In four crash tests, both engines recovered
          the same rows and stock SQLite returned <code>ok</code> on every integrity check.
        </>}
        commands={{ build: "blood build bsqlitecli.main -o ./bsqlite" }}
        commandsLabel="Build bsqlite from source"
        facts={<p><span>private draft</span><span>build from the source root</span></p>}
      />

      <Band first id="example" label="Edit a SQLite file" rail={<>
        <h2>one engine at a time</h2>
        <p>Each command closes the file before the next opens it. The two engines use different locks.</p>
        <p>Stock SQLite should print <code>11</code>, then <code>ok</code>.</p>
      </>}>
        <VerifyBlock label="sh · create, edit, reopen" script={EDIT} />
      </Band>

      <Band id="bench" label="Earlier CLI measurements" rail={<>
        <h2>two SQL shells</h2>
        <p>Against the stock <code>sqlite3</code> 3.54.0 CLI, bsqlite took less time cold and warm and used less peak memory on all seven reads. Direct C won the rowid lookup.</p>
        <p>bsqlite won 5 of 10 writes both cold and warm. Indexed deletes and mixed transactions were slower under both sync settings. Peak RSS was higher on all ten writes.</p>
      </>}>
        <ToolChart tabs={BSQLITE_TABS} specs={BSQLITE} bloodName="bsqlite" ariaLabel="Earlier bsqlite and sqlite3 CLI runs" />
      </Band>

      <Band id="limits" label="SQL and file limits" rail={<>
        <h2>SQL and file limits</h2>
        <p>One writer holds an exclusive lock for the script. Keep the database and its <code>-wal</code> together until checkpoint. Let SQLite recover an existing <code>-shm</code> or nonempty rollback journal first.</p>
      </>}>
        <WorksAndLimits limits={[
          ["queries", "SELECT, VALUES, nonrecursive WITH, INNER/LEFT/CROSS joins, grouping, ordering, LIMIT and set operations. Correlated subqueries require a single equality key. No windows, RIGHT/FULL/NATURAL joins, GLOB, REGEXP or MATCH. Collations are BINARY, NOCASE and RTRIM."],
          ["edits", "Create or drop tables and column indexes. INSERT, UPDATE and DELETE support RETURNING. Scripts can use transactions, savepoints and VACUUM MAIN. No ALTER, UPSERT or bare VACUUM."],
          ["schema", "The writer accepts empty databases or UTF-8 schema format 4 with no reserved bytes or auto-vacuum. It rejects foreign keys, triggers, views, virtual tables, generated columns, AUTOINCREMENT and partial or expression indexes."],
          ["concurrent snapshots", "Only one engine may open a file at a time. Against a live concurrent WAL writer and checkpointer, 291 of 295 reads returned inconsistent totals. Consistent concurrent snapshots or reliable refusal is held pending a fix and independent replay."],
          ["WAL", "The first committed write switches a rollback-mode file to WAL. The earlier build reports wal even for a DELETE-mode file, and the PRAGMA WAL header/directory-sync patch is held pending review. Use stock SQLite to check the mode."],
          ["pragmas", "Scripts accept journal_mode=WAL, synchronous=FULL or NORMAL, wal_autocheckpoint and wal_checkpoint(TRUNCATE). FULL syncs each commit. NORMAL defers sync to checkpoint and risks recent commits on power loss."],
          ["size", "The writer caps the image at 512 MiB or 262,144 pages, whichever comes first. Up to 64 savepoints share 512 MiB. Buffered records stop at 64 MiB and retained results at 128 MiB."],
        ]} />
      </Band>

      <Band id="method" label="Benchmark method and pending checks" rail={<>
        <h2>method</h2>
        <p>Earlier Linux x86-64 runs on an AMD EPYC 9554P. Each CLI started fresh. The release binaries still need a rerun.</p>
      </>}>
        <Defs items={[
          ["reads", "400,000 indexed rows and a separate 96 MiB text value. Both shells returned the expected TSV (sqlite3 -readonly -batch -list with a tab separator). Cold runs used fsync and POSIX_FADV_DONTNEED on the file. GNU time measured peak RSS separately."],
          ["direct C", "The linked C helper took 0.862 ms warm for the rowid lookup, including startup. With the connection already open it took 0.146 ms."],
          ["writes", "Each run used a fresh copy, WAL and wal_autocheckpoint=0. Timings include wal_checkpoint(TRUNCATE). Medians cover three cold and five warm runs per setting. The chart shows warm writes."],
          ["recovery", "SIGKILL before commit or during WAL append left the old rows. After a FULL commit or during checkpoint, both readers saw the committed rows. These tests cover process death, not power loss."],
          ["pending", <>Linux and macOS, baseline <code>11d442c11</code>. After review of the PRAGMA fixes, run 50 round trips and at least 20 interrupted writes. Reopen and compare rows and integrity. Check DELETE and WAL mode queries, explicit switching to WAL, malformed input without partial output, unsupported statements without mutation and <code>UPDATE OR IGNORE</code>.</>],
        ]} />
      </Band>
    </ToolShell>
  )
}
