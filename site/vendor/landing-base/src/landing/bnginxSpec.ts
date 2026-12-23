import type { TabSpec } from "./BenchCharts"
import { mib, pair, rate } from "./rows"

export const BNGINX_TABS = [
  ["nginx", "tuned nginx"],
  ["caddy", "Caddy"],
] as const

const detail = { detailLabel: "method ↓", detailHref: "#method", workloadCol: "1 KiB · HTTP/1.1" }
const requests = { d: 0, unit: "" }
const latency = { d: 0, unit: " µs", win: "× lower", lose: "× higher" }
const rss = { ...mib, d: 0, unit: " KiB" }

export const BNGINX: Record<typeof BNGINX_TABS[number][0], TabSpec> = {
  // carbon-review.md, independent static hot-file rerun.
  nginx: {
    ...detail,
    rivalTitle: "nginx 1.24.0",
    rivalCol: "nginx",
    footLeft: "independent rerun · no pipelining",
    rows: [
      rate("requests/s", 118543, 76086, requests),
      pair("latency · p50", 534, 823, latency),
      pair("latency · p99", 997, 1136, latency),
      pair("retained RSS", 3916, 4364, rss),
    ],
  },
  // final.tsv, hot, one worker. Use the matching bnginx samples from this run.
  caddy: {
    ...detail,
    rivalTitle: "Caddy 2.6.2",
    rivalCol: "Caddy",
    footLeft: "original run · no pipelining",
    rows: [
      rate("requests/s", 118007.5, 18739.5, { ...requests, d: 1 }),
      pair("latency · p50", 528, 3175, latency),
      pair("latency · p99", 1046, 10331, latency),
      pair("retained RSS", 3840, 42392, rss),
    ],
  },
}
