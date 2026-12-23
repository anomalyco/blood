import type { TabSpec } from "./BenchCharts"
import { pair } from "./rows"

const secs3 = { unit: " s", d: 3 }
const secs4 = { unit: " s", d: 4 }
const kib = { unit: " kib", d: 0, win: "× lower", lose: "× higher" }
const mb3 = { unit: " mb", d: 3, win: "× smaller", lose: "× larger" }

/*
 * Measured pairs for `bawk 0.1.0`, a POSIX awk in safe Blood. Every number is one of the tables
 * in apps/bawk/README.md; nothing here is projected or extrapolated.
 *
 * Tabs 1-3 (`text`, `csv`, `hard`): the "Final full workload comparison" in that README, which
 * splits its 18 rows three ways here with no overlap and no row left out. One thread of an Apple
 * M5, a 220 MiB log and a 57 MiB TSV, every output checked against a reference SHA-256 before it
 * is timed, two-run medians rounded to the nearest 0.005 s, and the best *matching* rival named on
 * each row. frawk is excluded where its float text differed and its Mandelbrot build failed.
 *
 * Tab 4 (`linux`): the "Linux x86-64 checkpoint", 1.132 GB of input on one pinned AMD EPYC 9554P
 * core against mawk 1.3.4 (20240123), medians of three, output hashes matching.
 *
 * Tab 5 (`rss`): peak RSS from the same Linux checkpoint, `/usr/bin/time -f %M`, in KiB as
 * reported. bawk holds more than One True AWK and mawk on that row and less than gawk, GoAWK and
 * frawk, which is why the rivals are named on each row.
 *
 * Tab 6 (`binary`): stripped Linux x86-64 binaries as each platform's tool left them; bawk's row is
 * the released 0.1.1 (1,596,336 B). macOS arm64 sizes are in the page's bench notes.
 */
export type BawkTab = "text" | "csv" | "hard" | "linux" | "rss" | "binary"
export const BAWK_TABS: [BawkTab, string][] = [
  ["text", "18 · text"],
  ["csv", "18 · csv & more"],
  ["hard", "18 · hard"],
  ["linux", "1.13 gb linux"],
  ["rss", "memory"],
  ["binary", "binary size"],
]
const bawkDetail = { detailLabel: "verify ↓", detailHref: "#verify" }

export const BAWK: Record<BawkTab, TabSpec> = {
  text: {
    rivalTitle: "best matching rival · m5 · 1 thread",
    rivalCol: "best rival",
    footLeft: "18/18 sha-verified · fastest match per row",
    ...bawkDetail,
    rows: [
      pair("sum column · frawk", 0.075, 0.240, secs3),
      pair("print $1 · frawk", 0.070, 0.275, secs3),
      pair("count by key · mawk/goawk", 0.105, 0.390, secs3),
      pair("regex filter · mawk", 0.070, 0.310, secs3),
      pair("literal filter · mawk", 0.200, 0.220, secs3),
      pair("field projection · frawk", 0.130, 0.720, secs3),
    ],
  },
  csv: {
    rivalTitle: "best matching rival · m5 · 1 thread",
    rivalCol: "best rival",
    footLeft: "18/18 sha-verified · 2-run medians, 0.005 s",
    ...bawkDetail,
    rows: [
      pair("formatted printf · mawk", 0.215, 1.050, secs3),
      pair("word frequency · goawk", 0.910, 2.210, secs3),
      pair("global substitution · mawk", 0.120, 0.320, secs3),
      pair("CSV sum and filter · mawk", 0.065, 0.130, secs3),
      pair("sum2 · frawk", 0.020, 0.090, secs3),
      pair("published filter · frawk", 0.010, 0.095, secs3),
    ],
  },
  hard: {
    rivalTitle: "best matching rival · m5 · 1 thread",
    rivalCol: "best rival",
    footLeft: "18/18 sha-verified · register evaluator",
    ...bawkDetail,
    rows: [
      pair("published select · frawk", 0.020, 0.120, secs3),
      pair("groupby · mawk", 0.020, 0.120, secs3),
      pair("complex_sum · goawk", 0.180, 0.290, secs3),
      pair("stat_2 · mawk", 0.172, 0.280, secs3),
      pair("sum_loop · frawk", 0.0119, 0.0136, secs4),
      pair("mandelbrot · mawk", 0.165, 0.215, secs3),
    ],
  },
  linux: {
    rivalTitle: "mawk 1.3.4 · one zen 4 core",
    rivalCol: "mawk",
    footLeft: "1.132 gb · pinned core · 5/5 hashes match",
    ...bawkDetail,
    rows: [
      pair("sum column", 0.887, 2.910, secs3),
      pair("print $1", 0.618, 2.632, secs3),
      pair("count by key", 0.686, 2.676, secs3),
      pair("regex filter", 0.455, 1.384, secs3),
      pair("literal filter", 0.292, 0.928, secs3),
    ],
  },
  rss: {
    rivalTitle: "peak rss",
    rivalCol: "rival",
    footLeft: "linux · peak rss · bawk 3,512 kib",
    ...bawkDetail,
    rows: [
      pair("sum column · one true awk", 3512, 2484, kib),
      pair("sum column · mawk", 3512, 2572, kib),
      pair("sum column · gawk", 3512, 4048, kib),
      pair("sum column · goawk", 3512, 9024, kib),
      pair("sum column · frawk", 3512, 10008, kib),
    ],
  },
  binary: {
    rivalTitle: "stripped binary",
    rivalCol: "rival",
    footLeft: "linux x86-64 · stripped · bawk 1.60 mb",
    ...bawkDetail,
    rows: [
      pair("one true awk", 1.596336, 0.204448, mb3),
      pair("mawk", 1.596336, 0.170768, mb3),
      pair("gawk", 1.596336, 0.739840, mb3),
      pair("goawk", 1.596336, 3.338648, mb3),
      pair("frawk", 1.596336, 8.014536, mb3),
    ],
  },
}
