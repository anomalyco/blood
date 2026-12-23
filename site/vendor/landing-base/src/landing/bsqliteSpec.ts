import type { TabSpec } from "./BenchCharts"
import { mib, pair } from "./rows"

export const BSQLITE_TABS = [
  ["warm", "warm reads"],
  ["cold", "cold reads"],
  ["rss", "read RSS"],
  ["full", "FULL writes"],
  ["normal", "NORMAL writes"],
] as const

// results.json: bsqlite and sqlite CLI, not the linked C helper.
// Each pair is [bsqlite, sqlite3]. Times in ms, peak RSS in KiB.
const reads = [
  { label: "rowid lookup", warm: [0.863, 1.261], cold: [1.486, 1.687], rss: [3176, 3504] },
  { label: "index equality", warm: [0.937, 1.289], cold: [4.016, 4.364], rss: [3032, 3588] },
  { label: "filtered groups", warm: [34.340, 58.644], cold: [38.446, 64.957], rss: [3400, 7320] },
  { label: "join + group", warm: [119.834, 134.824], cold: [119.512, 142.069], rss: [3212, 7296] },
  { label: "stream all rows", warm: [111.418, 193.576], cold: [119.176, 198.621], rss: [3476, 5276] },
  { label: "stream 96 MiB", warm: [70.967, 246.499], cold: [97.060, 294.245], rss: [3560, 200180] },
  { label: "top 10 by score", warm: [20.217, 24.125], cold: [22.681, 27.758], rss: [3496, 5460] },
] as const

const writes = [
  { label: "100k inserts", full: [145.142, 156.317], normal: [137.580, 136.476] },
  { label: "1k autocommits", full: [789.314, 888.630], normal: [24.055, 28.105] },
  { label: "indexed update", full: [37.171, 133.021], normal: [43.811, 132.237] },
  { label: "indexed delete", full: [28.691, 13.321], normal: [31.705, 13.197] },
  { label: "mixed", full: [98.546, 17.734], normal: [83.063, 13.421] },
] as const

const comparison = {
  rivalTitle: "sqlite3 3.54.0 CLI",
  rivalCol: "sqlite3",
  detailLabel: "method ↓",
  detailHref: "#method",
}
const ms = { d: 3 }
const writeTab = (mode: "full" | "normal"): TabSpec => ({
  ...comparison,
  footLeft: "warm median · includes final checkpoint",
  rows: writes.map(row => pair(row.label, row[mode][0], row[mode][1], ms)),
})

export const BSQLITE: Record<typeof BSQLITE_TABS[number][0], TabSpec> = {
  warm: {
    ...comparison,
    footLeft: "median of 11 runs after one warmup",
    rows: reads.map(({ label, warm: [b, r] }) => pair(label, b, r, ms)),
  },
  cold: {
    ...comparison,
    footLeft: "median of 9 runs · cold database pages",
    rows: reads.map(({ label, cold: [b, r] }) => pair(label, b, r, ms)),
  },
  rss: {
    ...comparison,
    footLeft: "peak RSS in KiB · one run per query",
    rows: reads.map(({ label, rss: [b, r] }) => pair(label, b, r, { ...mib, d: 0, unit: " KiB" })),
  },
  full: writeTab("full"),
  normal: writeTab("normal"),
}
