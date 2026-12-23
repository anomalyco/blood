import type { TabSpec } from "./BenchCharts"
import { mib, pair } from "./rows"

/*
 * /bmd's chart. Every number is copied from the bmd rival report and its independent re-run, on
 * one Linux x86-64 KVM guest (8 vCPUs, AMD EPYC 9554P), renderer pinned to CPU 2 and any pipe
 * producer to CPU 3. Each sample is a fresh bmd process against md4c 0.6.0's md_html behind an
 * mmap adapter, writing full HTML to /dev/null. These are CLI numbers; pkg/md was not timed in
 * process.
 *
 * Source per tab: "42 mb memory" and "42 mb time" from the independent re-run (7 interleaved
 * rounds for time, 3 runs for peak RSS); "small files" from the initial run (35 cold and 105 warm
 * rounds).
 */

const kib = (bytes: number) => bytes / 1024
const mib1 = { ...mib, d: 1 }
const mib2 = { ...mib, d: 2 }
const ms1 = { d: 1 }
const ms3 = { d: 3 }
const size = { d: 1, unit: " kib", win: "× smaller", lose: "× larger" }

export type BmdTab = "rss" | "time" | "small"
export const BMD_TABS: [BmdTab, string][] = [
  ["rss", "42 mb memory"],
  ["time", "42 mb time"],
  ["small", "small files"],
]
const detail = { detailLabel: "method ↓", detailHref: "#method" }

export const BMD: Record<BmdTab, TabSpec> = {
  rss: {
    rivalTitle: "peak rss · md4c 0.6.0 (mmap)",
    rivalCol: "md4c",
    footLeft: "42 MB inputs · CM = CommonMark",
    ...detail,
    rows: [
      pair("docs · CM · file", kib(3_328), kib(47_984), mib1),
      pair("docs · GFM · file", kib(3_284), kib(48_008), mib1),
      pair("docs · CM · pipe", kib(3_388), kib(47_896), mib1),
      pair("docs · GFM · pipe", kib(3_376), kib(47_784), mib1),
      pair("matched · CM", kib(2_864), kib(58_436), mib1),
      pair("matched · GFM", kib(2_824), kib(58_352), mib1),
      pair("tables · GFM", kib(2_968), kib(50_652), mib1),
    ],
  },
  time: {
    rivalTitle: "wall ms · md4c 0.6.0 (mmap)",
    rivalCol: "md4c",
    footLeft: "matched rows: identical HTML from both",
    ...detail,
    rows: [
      pair("docs · CM · file", 167.38, 216.06, ms1),
      pair("docs · GFM · file", 198.39, 262.51, ms1),
      pair("docs · CM · pipe", 194.03, 243.96, ms1),
      pair("docs · GFM · pipe", 230.80, 292.20, ms1),
      pair("matched · CM", 153.25, 183.67, ms1),
      pair("matched · GFM", 182.34, 193.55, ms1),
      pair("tables · GFM", 197.06, 379.83, ms1),
    ],
  },
  small: {
    rivalTitle: "initial run · small inputs · md4c 0.6.0",
    rivalCol: "md4c",
    footLeft: "6.7 KB cold · 5.2 KB warm",
    ...detail,
    rows: [
      pair("cold · CM", 1.305, 0.863, ms3),
      pair("cold · GFM", 1.266, 0.850, ms3),
      pair("warm · CM", 0.639, 0.485, ms3),
      pair("warm · GFM", 0.670, 0.505, ms3),
      pair("warm peak rss · CM", kib(2_672), kib(1_576), mib2),
      pair("80k unclosed <!-- rss", kib(4_396), kib(1_992), mib2),
      pair("stripped size", kib(813_400), kib(219_624), size),
    ],
  },
}