import type { TabSpec } from "./BenchCharts"
import { mib, pair } from "./rows"

/*
 * /btoml's chart. Every number is copied from the btoml rival report and its independent re-run,
 * both measured before release on one Linux x86-64 guest (8 vCPUs, AMD EPYC 9554P). Each time is
 * a whole process from spawn to exit, so these are CLI numbers: the rivals are minimal harness
 * programs around each library that parse the full document and write JSON. pkg/toml was not
 * timed in process.
 *
 * Source per tab: the independent re-run (9 interleaved rounds on the lockfile, 25 on Cargo.lock,
 * 31 for start-up; peak RSS the median of three /usr/bin/time runs).
 */

const ms3 = { d: 3 }
const kib = (bytes: number) => bytes / 1024
const mib1 = { ...mib, d: 1 }
const size = { d: 1, unit: " kib", win: "× smaller", lose: "× larger" }

export type BtomlTab = "lock" | "rss" | "small" | "start"
export const BTOML_TABS: [BtomlTab, string][] = [
  ["lock", "12.7 mb lockfile"],
  ["rss", "peak memory"],
  ["small", "Cargo.lock"],
  ["start", "start-up & size"],
]
const detail = { detailLabel: "method ↓", detailHref: "#method" }

export const BTOML: Record<BtomlTab, TabSpec> = {
  lock: {
    rivalTitle: "12,724,424-byte lockfile · wall ms",
    rivalCol: "rival",
    footLeft: "whole process · 9 rounds · same JSON",
    ...detail,
    rows: [
      pair("validate · toml++ 3.5.1", 29.876, 156.755, ms3),
      pair("json · toml++ 3.5.1", 49.383, 264.330, ms3),
      pair("--get · toml++ 3.5.1", 29.898, 152.467, ms3),
      pair("validate · toml 1.2.3", 29.876, 254.473, ms3),
      pair("json · toml 1.2.3", 49.383, 273.808, ms3),
      pair("--get · toml 1.2.3", 29.898, 258.731, ms3),
    ],
  },
  rss: {
    rivalTitle: "12,724,424-byte lockfile · peak rss",
    rivalCol: "rival",
    footLeft: "median of three /usr/bin/time runs",
    ...detail,
    rows: [
      pair("validate · toml++ 3.5.1", kib(14_856), kib(95_924), mib1),
      pair("json · toml++ 3.5.1", kib(37_668), kib(108_728), mib1),
      pair("--get · toml++ 3.5.1", kib(14_864), kib(96_216), mib1),
      pair("validate · toml 1.2.3", kib(14_856), kib(211_756), mib1),
      pair("json · toml 1.2.3", kib(37_668), kib(211_772), mib1),
      pair("--get · toml 1.2.3", kib(14_864), kib(211_812), mib1),
    ],
  },
  small: {
    rivalTitle: "151,584-byte Cargo.lock · wall ms",
    rivalCol: "rival",
    footLeft: "whole process · 25 rounds",
    ...detail,
    rows: [
      pair("validate · toml++ 3.5.1", 1.218, 2.406, ms3),
      pair("json · toml++ 3.5.1", 1.450, 3.261, ms3),
      pair("--get · toml++ 3.5.1", 1.099, 2.400, ms3),
      pair("validate · toml 1.2.3", 1.218, 3.550, ms3),
      pair("json · toml 1.2.3", 1.450, 3.634, ms3),
      pair("--get · toml 1.2.3", 1.099, 3.502, ms3),
    ],
  },
  start: {
    rivalTitle: "start-up on a 4-byte file · stripped size",
    rivalCol: "rival",
    footLeft: "toml++ dynamic links libstdc++",
    ...detail,
    rows: [
      pair("start-up · toml 1.2.3", 0.762, 0.745, ms3),
      pair("start-up · toml++ static", 0.762, 0.787, ms3),
      pair("start-up · toml++ dynamic", 0.762, 1.499, ms3),
      pair("size · toml++ dynamic", kib(601_344), kib(174_400), size),
      pair("size · toml 1.2.3", kib(601_344), kib(529_152), size),
      pair("size · toml++ static", kib(601_344), kib(904_304), size),
    ],
  },
}