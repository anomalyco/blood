import type { TabSpec } from "./BenchCharts"
import { pair } from "./rows"

/*
 * /blood-token's chart. Every number is copied from the blood-token rival report, whose patch an
 * independent review approved before it merged. The reviewer rebuilt base and patch and re-timed
 * Blood's own rows; it did not re-run the five Rust programs and audited their raw receipts
 * instead. So every Rust number below is the author's receipt.
 *
 * Hardware: one Linux x86-64 KVM guest, 8 vCPUs, AMD EPYC 9554P. Rust programs: standalone
 * x86-64-v3 release builds, fat LTO, one codegen unit. "tiktoken 5.9.1" is the Rust crate of that
 * name, not OpenAI's Python package.
 *
 * Tabs:
 * - "96 MB, 8 threads": the whole CLI, start to exit, writing decimal IDs for the 96 MB mix (code,
 *   English, multilingual and JSON six times over, no repeated-text file). Three runs a cell.
 * - "where rust wins": in-process API rows (warm encode and 8-thread encode summed over the four
 *   natural files, first encode after the model is open, over all five) and the stripped
 *   executable size of the stock build.
 * - "start-up & load": whole-process start-up counting "hello world" (seven runs a cell), and the
 *   in-process path from calling the model loader to holding the first ID array (three five-file
 *   sums, one new process per file).
 */

const ms1 = { d: 1 }
const ms2 = { d: 2 }
const kib = (bytes: number) => bytes / 1024
const size = { d: 1, unit: " kib", win: "× smaller", lose: "× larger" }

export type TokenTab = "mix" | "losses" | "start"
export const TOKEN_TABS: [TokenTab, string][] = [
  ["mix", "96 mb, 8 threads"],
  ["losses", "where rust wins"],
  ["start", "start-up & load"],
]
const detail = { detailLabel: "method ↓", detailHref: "#method" }

export const TOKEN: Record<TokenTab, TabSpec> = {
  mix: {
    rivalTitle: "whole cli · 96 MB mix · 8 threads · ms",
    rivalCol: "rust",
    footLeft: "same decimal ids from every program",
    ...detail,
    rows: [
      pair("cl100k · tiktoken 5.9.1", 214.2, 259.2, ms1),
      pair("cl100k · hf tokenizers", 214.2, 621.2, ms1),
      pair("cl100k · rs-bpe", 214.2, 1269.7, ms1),
      pair("o200k · tiktoken 5.9.1", 282.5, 322.5, ms1),
      pair("o200k · hf tokenizers", 282.5, 1049.5, ms1),
      pair("o200k · rs-bpe", 282.5, 1323.0, ms1),
    ],
  },
  losses: {
    rivalTitle: "in-process api and file size · ms",
    rivalCol: "rust",
    footLeft: "warm rows: 4 natural files, no repeat file",
    ...detail,
    rows: [
      pair("cl100k warm · tiktoken 5.9.1", 69.4, 49.2, ms1),
      pair("o200k warm · tiktoken 5.9.1", 70.5, 47.3, ms1),
      pair("cl100k 8T · tiktoken 5.9.1", 14.6, 9.4, ms1),
      pair("o200k 8T · tiktoken 5.9.1", 17.7, 8.5, ms1),
      pair("cl100k first encode · hf", 197.0, 137.0, ms1),
      pair("o200k first encode · hf", 280.4, 186.5, ms1),
      pair("stock size · hf tokenizers", kib(1_462_656), kib(939_280), size),
    ],
  },
  start: {
    rivalTitle: "fastest rust program per row · ms",
    rivalCol: "rust",
    footLeft: "load + first: model open to first id array",
    ...detail,
    rows: [
      pair("cl100k · cached start-up", 5.18, 16.2, ms2),
      pair("o200k · cached start-up", 8.24, 32.4, ms2),
      pair("cl100k · uncached start-up", 9.25, 16.0, ms2),
      pair("o200k · uncached start-up", 25.4, 32.4, ms2),
      pair("cl100k · load + first encode", 224.2, 494.5, ms1),
      pair("o200k · load + first encode", 372.7, 864.5, ms1),
    ],
  },
}