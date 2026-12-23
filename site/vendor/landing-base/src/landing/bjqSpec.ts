import type { TabSpec } from "./BenchCharts"
import { mib, pair, rate } from "./rows"

/*
 * Measured pairs for `bjq`.
 *
 * 2026-12-10, Apple M5 Max (18 cores), macOS 27.0.1, arm64. `bjq 0.1.0` against Homebrew
 * `jq 1.8.2` (54,272 B plus libjq.1.dylib 364,688 B and oniguruma libonig.5.dylib 590,208 B).
 * One corpus: 22,705,322 bytes of NDJSON, 150,000 generated API-log records (id, ts,
 * user { id, name }, status, path, ms, tags); the from_entries row is a separate 142,781-byte
 * array of 5,000 entries. hyperfine 2.0.0, three warmups, nine runs, medians, stdout to
 * /dev/null. Every timed query's stdout was hashed: 4 of 4 NDJSON digests equal jq's, and each
 * slurp run's output agrees.
 *
 * The `ndjson` tab divides those bytes by the median wall time, process start included; it is
 * not a parse-only rate. The `binary` tab's first row is a loss, shown as one: the released
 * bjq 0.1.1 is 2,065,776 B stripped on macOS arm64, self-contained with its own pure-Blood regex
 * engine, against jq's 1,009,168 B of launcher and libraries. Its last two rows are the one case
 * where bjq must keep the whole array: 216.5 MiB against jq's 291.2 MiB, still 3.2× faster. Where a
 * filter can be answered from a stream (`-s length`, `-s '.[0].id'`, `-s 'map(...) | length'`)
 * bjq never builds it.
 */
export type BjqTab = "jq" | "ndjson" | "memory" | "binary"
export const BJQ_TABS: [BjqTab, string][] = [
  ["jq", "vs jq 1.8.2"],
  ["ndjson", "ndjson throughput"],
  ["memory", "memory"],
  ["binary", "binary & slurp"],
]
const bjqDetail = { detailLabel: "verify ↓", detailHref: "#verify" }
const mb0 = { d: 0 }

export const BJQ: Record<BjqTab, TabSpec> = {
  jq: {
    rivalTitle: "jq 1.8.2 · 22.7 mb ndjson · warm",
    rivalCol: "jq",
    rivalHead: "jq (1.8.2)",
    footLeft: "5 queries · byte-identical output",
    ...bjqDetail,
    rows: [
      pair(".user.name -r", 20.25, 269.99),
      pair(".user.name -S -r", 18.50, 250.66),
      pair("select · project -c", 19.05, 412.78),
      pair("-c '.' reformat", 21.40, 641.44),
      pair("from_entries · 5,000", 4.68, 8.34),
    ],
  },
  ndjson: {
    rivalTitle: "throughput including startup",
    rivalCol: "jq",
    rivalHead: "jq (1.8.2)",
    footLeft: "mb/s over 22,705,322 bytes of ndjson",
    ...bjqDetail,
    rows: [
      rate(".user.name -r", 1121.3, 84.1, mb0),
      rate(".user.name -S -r", 1227.3, 90.6, mb0),
      rate("select · project -c", 1191.9, 55.0, mb0),
      rate("-c '.' reformat", 1061.0, 35.4, mb0),
      rate("from_entries · 142 kb", 30.5, 17.1, { d: 1 }),
    ],
  },
  memory: {
    rivalTitle: "peak rss",
    rivalCol: "jq",
    rivalHead: "jq (1.8.2)",
    footLeft: "peak resident memory per query",
    ...bjqDetail,
    rows: [
      pair(".user.name -r", 2.80, 3.20, mib),
      pair(".user.name -S -r", 2.80, 3.22, mib),
      pair("select · project -c", 2.88, 3.28, mib),
      pair("-c '.' reformat", 2.78, 3.19, mib),
      pair("from_entries · 5,000", 6.55, 9.44, mib),
    ],
  },
  binary: {
    rivalTitle: "binary size & array memory",
    rivalCol: "jq",
    rivalHead: "jq (1.8.2)",
    footLeft: "binary + libraries · 22.7 mb array",
    ...bjqDetail,
    rows: [
      pair("binary + libraries", 2.066, 1.009, { d: 3, unit: " mb", win: "× smaller", lose: "× larger" }),
      pair("-s reverse · rss", 216.5, 291.2, { ...mib, d: 1 }),
      pair("-s reverse · time", 86.50, 274.70),
    ],
  },
}
