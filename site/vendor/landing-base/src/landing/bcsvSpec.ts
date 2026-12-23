import type { TabSpec } from "./BenchCharts"
import { mib, pair } from "./rows"

/*
 * /bcsv's chart. Every number is copied from the bcsv rival report: the "wide select" tab from its
 * independent re-run (5 to 15 trials a case), the other tabs from the initial run (15 rounds for
 * counts, 3 for transforms). One Ubuntu 24.04 KVM guest, AMD EPYC 9554P, inputs on tmpfs,
 * affinity to CPU 2 alone ("1 cpu") or CPUs 0-7 ("8 cpus").
 *
 * These are CLI numbers: each sample is a fresh process that opens and reads the CSV and writes to
 * /dev/null. pkg/csv was not timed in process in this run.
 */

const kib = (bytes: number) => bytes / 1024
const mib2 = { ...mib, d: 2 }
const ms1 = { d: 1 }
const size = { d: 1, unit: " kib", win: "× smaller", lose: "× larger" }

export type BcsvTab = "wide" | "cli" | "rss" | "losses"
export const BCSV_TABS: [BcsvTab, string][] = [
  ["wide", "wide select"],
  ["cli", "packaged clis"],
  ["rss", "memory & size"],
  ["losses", "where rivals win"],
]
const detail = { detailLabel: "method ↓", detailHref: "#method" }

export const BCSV: Record<BcsvTab, TabSpec> = {
  wide: {
    rivalTitle: "select 1,500,1000 · 1,000-column file",
    rivalCol: "rival",
    footLeft: "317,876 bytes out · identical on every tool",
    ...detail,
    rows: [
      pair("1 cpu · qsvlite", 35.68, 162.19),
      pair("1 cpu · rust csv", 35.68, 195.78),
      pair("1 cpu · xsv", 35.68, 226.85),
      pair("8 cpus · qsvlite", 36.63, 160.85),
      pair("8 cpus · rust csv", 36.63, 153.33),
      pair("8 cpus · xsv", 36.63, 166.64),
    ],
  },
  cli: {
    rivalTitle: "initial run · 1 cpu · fastest packaged cli",
    rivalCol: "rival",
    footLeft: "115–126 MB inputs · same output bytes",
    ...detail,
    rows: [
      pair("count · qsvlite", 32.22, 173.4, ms1),
      pair("count quoted · qsvlite", 47.43, 150.5, ms1),
      pair("select · qsv", 98.82, 256.5, ms1),
      pair("filter · qsvlite", 84.25, 216.7, ms1),
      pair("stats · qsvlite", 103.4, 464.1, ms1),
      pair("to-json · qsv sql", 167.2, 940.5, ms1),
    ],
  },
  rss: {
    rivalTitle: "initial run · 1 cpu · peak rss and file size",
    rivalCol: "rival",
    footLeft: "rss of a separate output-producing run",
    ...detail,
    rows: [
      pair("select wide · qsvlite", kib(2_784), kib(14_920), mib2),
      pair("select wide · xsv", kib(2_784), kib(3_972), mib2),
      pair("select wide · rust csv", kib(2_784), kib(2_292), mib2),
      pair("count · qsvlite", kib(2_700), kib(13_796), mib2),
      pair("to-json · qsv sql", kib(3_004), kib(419_508), mib2),
      pair("size · qsvlite", kib(1_114_840), kib(27_491_704), size),
    ],
  },
  losses: {
    rivalTitle: "initial run · the cases bcsv lost",
    rivalCol: "rival",
    footLeft: "rust programs are purpose-built counters",
    ...detail,
    rows: [
      pair("count, 8 cpus · rust parallel", 7.23, 6.49),
      pair("wide count, 8 cpus · rust par.", 5.34, 4.90),
      pair("cold count · rust csv", 1.493, 1.309, { d: 3 }),
      pair("count with index · xsv", 32.22, 2.63),
      pair("size · rust csv", kib(1_114_840), kib(402_312), size),
    ],
  },
}