import type { TabSpec } from "./BenchCharts"
import { mib, pair, rate } from "./rows"

/*
 * /bzstd's chart. Every number is copied from the bzstd rival report and its independent re-run.
 * Both pit the bzstd command against the stock zstd 1.5.5 command on one Linux x86-64 guest
 * (8 vCPUs, AMD EPYC 9554P), alternating the two programs in pairs. Each compression writes a
 * real output file with checksums on; rates are MiB of original input per second of wall time.
 * These are CLI numbers. The matcher and entropy coder live in apps/bzstd; the decoder is
 * std.compress.zstd. Neither was timed in process.
 *
 * Source per tab: "-19" and "streaming rss" from the independent re-run; "frame size" (identical
 * in both runs, and identical at -T1 and -T4) and "where zstd wins" from the initial run. The
 * last frame-size row is a separate macOS archive cross-check against zstd 1.5.7.
 */

const kib = (bytes: number) => bytes / 1024
const mibs2 = { d: 2, unit: " mib/s" }
const mibs1 = { d: 1, unit: " mib/s" }
const mib1 = { ...mib, d: 1 }

/** One frame-size row: decimal MB, and the gain as the percentage difference the report prints. */
function frame(label: string, blood: number, c: number) {
  const pct = 100 * (blood / c - 1)
  return pair(label, blood / 1e6, c / 1e6, {
    d: 3,
    unit: " mb",
    gain: { n: Math.abs(pct), d: 3, suffix: pct < 0 ? "% smaller" : "% larger" },
  })
}

export type BzstdTab = "high" | "size" | "rss" | "losses"
export const BZSTD_TABS: [BzstdTab, string][] = [
  ["high", "-19 speed"],
  ["size", "frame size"],
  ["rss", "streaming rss"],
  ["losses", "where zstd wins"],
]
const detail = { detailLabel: "method ↓", detailHref: "#method" }

export const BZSTD: Record<BzstdTab, TabSpec> = {
  high: {
    rivalTitle: "-19 · compression rate · zstd 1.5.5",
    rivalCol: "zstd",
    footLeft: "frames 1.67–2.72% larger than zstd's",
    ...detail,
    rows: [
      rate("text · -T1 · +2.72% size", 2.99, 2.05, mibs2),
      rate("source · -T1 · +1.67% size", 2.96, 1.92, mibs2),
      rate("binary · -T1 · +1.92% size", 2.50, 1.85, mibs2),
      rate("192 mib pipe · -T1 · +2.18%", 3.07, 2.10, mibs2),
      rate("text · -T4 · +2.72% size", 7.24, 4.38, mibs2),
      rate("source · -T4 · +1.67% size", 8.03, 3.57, mibs2),
      rate("binary · -T4 · +1.92% size", 6.85, 3.56, mibs2),
      rate("192 mib pipe · -T4 · +2.18%", 10.22, 6.45, mibs2),
    ],
  },
  size: {
    rivalTitle: "compressed frame size · zstd 1.5.5",
    rivalCol: "zstd",
    footLeft: "rows 1–9: 55 MiB files · -T1 = -T4 bytes",
    ...detail,
    rows: [
      frame("-1 · text", 14_877_885, 15_503_471),
      frame("-1 · source", 12_262_716, 12_431_198),
      frame("-1 · binary", 22_828_015, 23_290_093),
      frame("-3 · text", 13_185_712, 13_191_667),
      frame("-3 · source", 11_046_582, 11_254_671),
      frame("-3 · binary", 19_398_255, 19_493_443),
      frame("-19 · text", 10_607_940, 10_326_919),
      frame("-19 · source", 8_418_955, 8_280_429),
      frame("-19 · binary", 15_665_594, 15_369_966),
      // A separate cross-check on a macOS archive against stock zstd 1.5.7, reported in MB to two
      // decimals and without timings; all six round trips there were exact.
      pair("mac archive · -3 -T4 · zstd 1.5.7", 14.91, 14.33, {
        d: 2,
        unit: " mb",
        gain: { n: 100 * (14.91 / 14.33 - 1), d: 2, suffix: "% larger" },
      }),
    ],
  },
  rss: {
    rivalTitle: "192 MiB through a pipe · compress · peak rss",
    rivalCol: "zstd",
    footLeft: "decompressed output identical (SHA-256)",
    ...detail,
    rows: [
      pair("-1 · -T1", kib(6_496), kib(14_988), mib1),
      pair("-1 · -T4", kib(17_912), kib(25_788), mib1),
      pair("-3 · -T1", kib(10_668), kib(45_484), mib1),
      pair("-3 · -T4", kib(33_776), kib(82_588), mib1),
      pair("-19 · -T1", kib(97_396), kib(231_940), mib1),
      pair("-19 · -T4", kib(378_032), kib(565_292), mib1),
    ],
  },
  losses: {
    rivalTitle: "initial run · where zstd 1.5.5 is ahead",
    rivalCol: "zstd",
    footLeft: "192 MiB pipe unless the row says otherwise",
    ...detail,
    rows: [
      rate("-1 · -T1", 245.59, 338.64, mibs1),
      rate("-1 · -T4", 561.96, 1048.99, mibs1),
      rate("-3 · -T1", 194.93, 244.83, mibs1),
      rate("-3 · -T4", 429.96, 748.74, mibs1),
      rate("-d decompress", 752.48, 990.39, mibs1),
      rate("-t verify", 682.13, 896.62, mibs1),
      pair("-19 -T4 rss · text file", kib(338_984), kib(237_068), mib1),
    ],
  },
}