import type { TabSpec } from "./BenchCharts"
import { mib, pair, rate } from "./rows"

export const BKV_TABS = [
  ["rocks", "RocksDB"],
  ["lmdb", "LMDB"],
  ["redb", "redb"],
  ["async", "async writes"],
] as const

// carbon-review.md, table C: stable, 400k random keys, 100 B values.
// Write and scan rates count rows, not transactions or cursor seeks.
const blood = {
  batch: 82950, close: 78653, hit: 821397, miss: 14827828,
  prefix: 18180372, range: 27661157, full: 30496182, rss: 48.89,
}
const detail = { detailLabel: "method ↓", detailHref: "#method", workloadCol: "rows/s · RSS in MiB" }
const rows = { unit: "", d: 0 }

function stable(name: string, rival: typeof blood): TabSpec {
  return {
    ...detail,
    rivalTitle: name,
    rivalCol: name,
    footLeft: "durable batches of 100 · warm reads",
    rows: [
      rate("random writes", blood.batch, rival.batch, rows),
      rate("through close", blood.close, rival.close, rows),
      rate("hit", blood.hit, rival.hit, rows),
      rate("miss", blood.miss, rival.miss, rows),
      rate("prefix · 100", blood.prefix, rival.prefix, rows),
      rate("range · 1,024", blood.range, rival.range, rows),
      rate("full scan", blood.full, rival.full, rows),
      pair("warm peak RSS", blood.rss, rival.rss, mib),
    ],
  }
}

export const BKV: Record<typeof BKV_TABS[number][0], TabSpec> = {
  rocks: stable("RocksDB", {
    batch: 52077, close: 50308, hit: 388496, miss: 3060783,
    prefix: 3833617, range: 4443302, full: 4686043, rss: 59.59,
  }),
  lmdb: stable("LMDB", {
    batch: 26214, close: 26204, hit: 1157484, miss: 1276288,
    prefix: 19211430, range: 20590710, full: 17790945, rss: 76.94,
  }),
  redb: stable("redb", {
    batch: 21935, close: 21908, hit: 700025, miss: 847604,
    prefix: 7998983, range: 10632933, full: 10540379, rss: 74.57,
  }),
  // all-phases.csv: async, 400000, 100, rand, load, batch 100.
  async: {
    ...detail,
    workloadCol: "random · rows/s",
    rivalTitle: "async writes",
    rivalCol: "rival",
    footLeft: "100 per batch · no per-commit sync",
    rows: [
      rate("RocksDB", 921513, 187172, rows),
      rate("RocksDB + close", 540154, 164705, rows),
      rate("LMDB", 921513, 241240, rows),
      rate("LMDB + close", 540154, 228975, rows),
      rate("redb", 921513, 179279, rows),
      rate("redb + close", 540154, 166304, rows),
    ],
  },
}
