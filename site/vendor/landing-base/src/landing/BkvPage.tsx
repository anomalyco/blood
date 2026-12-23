import { BKV, BKV_TABS } from "./bkvSpec"
import { Band, Defs, ToolChart, ToolMasthead, ToolShell, VerifyBlock, WorksAndLimits } from "./ToolPrimitives"

const STORE = `(
  set -e
  db=$(mktemp -d)
  ./bkv --sync stable "$db" put user/42 Ada
  ./bkv "$db" get user/42
  ./bkv "$db" scan user/
  ./bkv "$db" del user/42
  ./bkv "$db" has user/42
  ./bkv "$db" fsck
)`

export function BkvPage() {
  return (
    <ToolShell>
      <ToolMasthead
        title="bkv"
        lead={<>
          <code>bkv</code> stores byte strings under ordered keys in a directory.
          It’s the command line for <code>pkg/kv</code>, the embedded library.
        </>}
        commands={{ build: "blood build bkv.main -o ./bkv" }}
        commandsLabel="Build bkv from source"
        facts={<p><span>private draft</span><span>build from the source root</span></p>}
      />

      <Band first id="example" label="Write, scan and delete a key" rail={<>
        <h2>reopen a store</h2>
        <p>Each command reopens the directory. <code>get</code> prints <code>416461</code> (Ada in hex). After deletion, <code>has</code> prints <code>0</code>.</p>
      </>}>
        <VerifyBlock label="sh · durable writes" script={STORE} />
      </Band>

      <Band id="bench" label="Earlier library measurements" rail={<>
        <h2>100 rows per commit</h2>
        <p>The libraries wrote 400,000 random keys with 100-byte values. With a sync per batch, Blood wrote 82,950 rows/s against RocksDB’s 52,077. Through close, the rates were 78,653 and 50,308.</p>
        <p>LMDB led warm hits and prefix scans. Sequential writes nearly tied RocksDB. The async tab shows a separate run without durable commits.</p>
      </>}>
        <ToolChart tabs={BKV_TABS} specs={BKV} bloodName="pkg/kv" ariaLabel="Embedded library rates and memory with matched sync policies" />
      </Band>

      <Band id="limits" label="Store and durability limits" rail={<>
        <h2>durability</h2>
        <p><code>stable</code> is the default. On Linux it calls <code>fsync</code> per commit. <code>ordered</code> uses <code>fdatasync</code>. With <code>async</code>, a power loss can undo acknowledged writes before sync.</p>
      </>}>
        <WorksAndLimits limits={[
          ["access", "One open handle locks the directory. The library supports atomic batches and snapshots, but no cross-handle transactions, savepoints or range deletes."],
          ["keys", "Keys can contain up to 65,535 bytes. Use --hex for binary arguments. A range includes the lower key and excludes the upper key. Empty bounds mean unbounded."],
          ["recovery", "A clean close syncs outstanding writes, and 147 compaction interruptions preserved 263,125 acknowledged operations. However, a checksum error on a complete record followed by a zero-filled sector silently truncated later durable records. Recovery and fsck are held until ambiguous corruption returns an error and leaves files unchanged."],
          ["repair", "fsck checks table and blob seals. repair can select the newest valid manifest but cannot restore state found only in a damaged one. Compaction runs inline and can pause writes."],
        ]} />
      </Band>

      <Band id="method" label="Benchmark method and pending checks" rail={<>
        <h2>method</h2>
        <p>Earlier Linux x86-64 runs on an AMD EPYC 9554P, ext4 under KVM. One client thread called each library directly. Timings exclude CLI startup and database open.</p>
      </>}>
        <Defs items={[
          ["load", "One run per cell, fresh directory, shuffled 16-byte keys. Each batch committed 100 rows. Through close includes final flush and shutdown. Sequential durable writes ran at 92,791 vs 93,109 rows/s for RocksDB, then 89,930 vs 89,488 through close."],
          ["sync", "Blood used Stable, RocksDB 8.9.1 used sync=true with WAL on and compression off, LMDB 0.9.31 used its default sync and redb 5.0.1 used Immediate. The non-durable run used Async, sync=false, MDB_NOSYNC and None respectively."],
          ["reads", "A full scan and a lookup of every key warmed the store. Each engine then ran 400,000 hits, 400,000 misses, 2,000 prefix scans, 500 ranges and a full scan. The harness checked value lengths, stamps and scan totals. Peak RSS includes warmup and mapped pages."],
          ["recovery", "All 520 SIGKILL checks passed: 280 stable and 240 async. The store rejected all 192 single-bit flips across the log, tables, manifest and CURRENT. Killing a process does not simulate power loss."],
          ["pending", <>Linux and macOS, baseline <code>11d442c11</code>. Interrupt active compaction at least 30 times. Reopen, compare every acknowledged durable write and deletion with a reference model and run <code>fsck</code>. Rerun the release binaries in interleaved order with matched batch sizes and sync policies to check storage variance.</>],
        ]} />
      </Band>
    </ToolShell>
  )
}
