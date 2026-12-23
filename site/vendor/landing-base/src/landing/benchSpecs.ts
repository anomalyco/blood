import type { TabSpec } from "./BenchCharts"
import { mib, pair, rate } from "./rows"

/*
 * Every measured pair the site charts, once. A tool's page shows all of its tabs; the home page
 * shows one tab a tool, built from the same rows (HomeBench); the share cards print the first
 * rows of that tab (src/og). Each block says where its numbers come from. Rows carry the reports'
 * unrounded medians and are rounded where they are printed (rows.ts).
 */

const secs = { unit: " s" }
const rss1 = { ...mib, d: 1 }

export { BGREP, BGREP_TABS, type BgrepTab } from "./bgrepSpec"

/* ------------------------------------------------------------------ bcsv */

// Tabs 1 and 2: pkg/csv at commit ef0a3f4c6 against a hand-tuned same-algorithm unsafe AVX2 Rust
// port and BurntSushi's csv 1.4.0. One pinned core of an AMD EPYC 9554P (Zen 4), Linux 6.12, both
// sides built x86-64-v3 (not native), one warmup then five timed in-process passes a run, five
// interleaved ABBA rounds, medians, over five 48 MiB corpora (251,658,515 bytes). Blood's rows are
// its fold with lines counted lazily (163.21 ms in all; 165.78 ms counting them eagerly). Every
// timed pass was checked against a golden checksum: 70/70 workload pairs. Stripped bench
// binaries: 358,152 B (Blood) and 468,744 B (the Rust port).
//
// Tab 3: public suite 4 (csv-owned-win, Blood 908b560f7, on main as b92e47408) on real files and
// the Pollock corpus: pkg/csv against csv 1.4.0 + csv-core 0.1.13, both x86-64-v3, 8 ABBA
// launches a cell (28 timed samples on these 34–68 MB files), in-memory medians. owned is
// csv.for_each_record over csv.OwnedRecord against read_byte_record into a reused ByteRecord,
// one checksum formula on both sides. All 39 cells (13 corpora × 3 modes) favour pkg/csv.
export type BcsvTab = "avx2" | "crate" | "public"
export const BCSV_TABS: [BcsvTab, string][] = [["avx2", "vs unsafe avx2"], ["crate", "vs BurntSushi"], ["public", "public csv"]]
const bcsvDetail = { detailLabel: "how it wins ↓", detailHref: "#how" }
const ms1 = { d: 1 }
export const BCSV: Record<BcsvTab, TabSpec> = {
  avx2: {
    rivalTitle: "unsafe avx2 rust · 1 core",
    rivalCol: "rust",
    footLeft: "5/5 corpora · 70/70 checksums · 0 unsafe",
    ...bcsvDetail,
    rows: [
      pair("plain_ascii", 29.84, 34.70, ms1),
      pair("mixed_quotes", 27.41, 33.81, ms1),
      pair("heavy_escapes", 30.86, 39.14, ms1),
      pair("wide_50col", 51.01, 74.87, ms1),
      pair("unicode_utf8", 24.09, 33.98, ms1),
      pair("stripped binary", 358, 469, { d: 0, unit: " kb", win: "× smaller" }),
    ],
  },
  crate: {
    rivalTitle: "BurntSushi/csv 1.4.0",
    rivalCol: "csv",
    footLeft: "3.20× overall · matching checksums",
    ...bcsvDetail,
    rows: [
      pair("plain_ascii", 29.84, 91.72, ms1),
      pair("mixed_quotes", 27.41, 78.29, ms1),
      pair("heavy_escapes", 30.86, 72.42, ms1),
      pair("wide_50col", 51.01, 196.61, ms1),
      pair("unicode_utf8", 24.09, 83.49, ms1),
      pair("all five · 251.7 mb", 163.21, 522.53, ms1),
    ],
  },
  public: {
    rivalTitle: "csv + csv-core · 34–68 mb",
    rivalCol: "csv",
    footLeft: "100% of public csv cases faster · 0 unsafe",
    ...bcsvDetail,
    rows: [
      pair("cities · count", 7.853, 92.750),
      pair("cities · spans", 37.374, 93.304),
      pair("cities · owned", 68.111, 114.484),
      pair("nfl · owned", 23.305, 38.797),
      pair("pollock · owned", 20.166, 42.717),
      pair("game · owned", 109.247, 124.541),
    ],
  },
}

/* ------------------------------------------------------------------ blood-token */

// Tabs 1 and 2: the public suite on huggingface/tokbench's corpora (8 corpora of about 5 MB,
// both encodings) on an 8-core AMD EPYC 9554P, Linux x86-64. Rivals: quicktok a4ce387 (C++20,
// the same -O3 -march=x86-64-v3), tiktoken 0.14.0 and tokenizers 0.23.3 (prebuilt wheels). Every
// timed number is a median, taken inside the engine's process; ids were hashed first, and 16/16
// encoding × corpus cells (26.0 million ids) gave one SHA-256 from all four engines.
//
// Tab 3: commit 1defd7afd on the same kind of box, against quicktok built -O3 -march=native and
// timed in memory, where Blood's memory is the whole CLI process. Its last row is the public
// suite's eight-document run again, one session a worker.
export type BtokenTab = "open" | "encode" | "batch"
export const BTOKEN_TABS: [BtokenTab, string][] = [["open", "vocab open"], ["encode", "1 thread"], ["batch", "8 threads & ram"]]
const btokenDetail = { detailLabel: "how it does it ↓", detailHref: "#code" }
/** A pair of open times, its gain to one decimal as the report gives it. */
const opened = (label: string, b: number, r: number) => pair(label, b, r, { d: 1, gd: 1 })
export const BTOKEN: Record<BtokenTab, TabSpec> = {
  open: {
    rivalTitle: "vocabulary load · fresh process",
    rivalCol: "rival",
    footLeft: "warm .btok · BLAKE3 verified on open",
    ...btokenDetail,
    rows: [
      opened("quicktok · cl100k", 6.39, 111.7),
      opened("tiktoken · cl100k", 6.39, 127.3),
      opened("quicktok · o200k", 12.09, 417.0),
      opened("tokenizers · o200k", 12.09, 381.9),
      pair("open rss · quicktok", 3.8, 37.1, rss1),
      pair("open rss · tiktoken", 3.8, 61.3, rss1),
    ],
  },
  encode: {
    rivalTitle: "1 thread · 5 mb documents · cold · cl100k",
    rivalCol: "rival",
    footLeft: "fresh process · 16/16 parity",
    ...btokenDetail,
    rows: [
      rate("quicktok · agentic", 149.1, 64.4),
      rate("quicktok · code", 125.0, 85.9),
      rate("quicktok · 8 corpora", 74.9, 57.3),
      rate("tiktoken · 8 corpora", 74.9, 11.4),
      rate("hf · 8 corpora", 74.9, 1.5),
      rate("quicktok · o200k", 62.0, 37.9),
    ],
  },
  batch: {
    rivalTitle: "8 threads vs quicktok (c++)",
    rivalCol: "quicktok",
    footLeft: "rows 1–5: -march=native · row 6: tokbench",
    ...btokenDetail,
    rows: [
      rate("64 docs · cl100k", 761.6, 630.31, { d: 0 }),
      rate("64 docs · o200k", 675.9, 517.43, { d: 0 }),
      pair("64 docs rss · cl100k", 23.6, 315, { ...rss1, rd: 0, gd: 1 }),
      pair("64 docs rss · o200k", 35.4, 323, { ...rss1, rd: 0, gd: 1 }),
      pair("40 mb encode rss", 97.5, 111.7, rss1),
      rate("8 docs · tokbench", 287.5, 258.4),
    ],
  },
}

/* ------------------------------------------------------------------ bdu */

// linux: the public suite of 2026-12-09 on an 8-vCPU AMD EPYC 9554P (Linux 6.12, x86-64) over
// shallow checkouts of linux, llvm-project, rust and go: 373,787 files, 30,580 directories, 129
// symlinks, 5.02 GiB apparent. Page cache warm, one warmup, then 7 timed runs a command in ABBA
// order, twice over; each row is the median of the two passes. The Rust and Go rivals were built
// for x86-64-v3; bdu (846,752 B stripped) was built with no extra flags. Allocated and
// apparent totals, file, directory and link counts all equal GNU du's.
//
// macos: a fresh build of apps/bdu (869,888 B arm64, 7,030 lines) against /usr/bin/du over
// the whole Blood repo (141,620 files, 31,590 symlinks, 21,805 directories, 5.9 GiB) on an Apple
// M5 Max, macOS 27.0.1. One warmup a command, then 5 rounds in ABBA order, medians. du -sk
// printed 6,199,160 KiB and bdu --json reported 6,347,939,840 bytes in the same round: the
// same total exactly.
export type BduTab = "linux" | "mac"
export const BDU_TABS: [BduTab, string][] = [["linux", "linux · 373,787 files"], ["mac", "macos · vs du"]]
const bduDetail = { detailLabel: "verify ↓", detailHref: "#verify" }
export const BDU: Record<BduTab, TabSpec> = {
  linux: {
    rivalTitle: "5 rivals · linux x86-64 · 8 cores · warm",
    rivalCol: "rival",
    footLeft: "373,787 files · totals match gnu du",
    ...bduDetail,
    rows: [
      pair("gnu du -s", 125.3, 897.3, ms1),
      pair("gdu -npc (go)", 125.3, 355.9, ms1),
      pair("dust -d 0 (rust)", 125.3, 313.6, ms1),
      pair("diskus (rust)", 125.3, 196.9, ms1),
      pair("dua aggregate (rust)", 125.3, 140.6, ms1),
      pair("peak rss · dust", 8.94, 113.11, rss1),
    ],
  },
  mac: {
    rivalTitle: "bsd du · 141,620 files · 5.9 gib",
    rivalCol: "du",
    footLeft: "141,620 files · matches du -sk",
    ...bduDetail,
    rows: [
      pair("summary · du -sk", 167.0, 623.3, ms1),
      pair("human · du -sh", 167.0, 647.1, ms1),
      pair("--json · du -sk", 170.1, 623.3, ms1),
      pair("512B blocks · du -s", 167.0, 607.7, ms1),
    ],
  },
}

/* ------------------------------------------------------------------ bfd */

// The parallel walk of 3e4c0a05b (2026-12-09) on an 8-vCPU AMD EPYC 9554P (KVM, Linux x86-64)
// over shallow checkouts of linux, llvm-project, rust and go: 373,809 files, 30,580 directories,
// 129 symlinks. Page cache warm, 7 timed runs a command in ABBA order, twice over; each row is
// the median of the two passes, timed around a blocking wait4. fd 10.5.2 was built with
// RUSTFLAGS="-C target-cpu=x86-64-v3"; bfd with a stock `blood build bfd.main` (805,272 B
// stripped; fd is 4,181,624 B). Peak RSS is from separate /usr/bin/time -v runs; CPU is the
// child's user + system time. 23 of 23 differential checks are byte-exact after LC_ALL=C sort.
export type BfdTab = "time" | "rss" | "cpu" | "serial"
export const BFD_TABS: [BfdTab, string][] = [["time", "vs fd 10.5.2"], ["rss", "memory"], ["cpu", "cpu time"], ["serial", "one thread"]]
const bfdDetail = { detailLabel: "how it walks ↓", detailHref: "#how" }
export const BFD: Record<BfdTab, TabSpec> = {
  time: {
    rivalTitle: "fd 10.5.2 · 8 cores · warm",
    rivalCol: "fd",
    rivalHead: "fd (8 cores)",
    footLeft: "373,809 files · 23/23 byte-exact sorted",
    ...bfdDetail,
    rows: [
      pair("default ''", 62.27, 149.71, ms1),
      pair("-u ''", 47.93, 100.30, ms1),
      pair("-H -I -e jpg", 47.83, 76.29, ms1),
      pair("-H -I -t l", 48.41, 74.84, ms1),
      pair("regex [0-9]\\.rs$", 64.40, 131.00, ms1),
      pair("-t f -t e (empty)", 125.37, 218.63, ms1),
    ],
  },
  rss: {
    rivalTitle: "peak rss",
    rivalCol: "fd",
    footLeft: "/usr/bin/time -v · 6 runs",
    ...bfdDetail,
    rows: [
      pair("default ''", 7.75, 25.35, mib),
      pair("-u ''", 5.73, 20.29, mib),
      pair("-H -I -e jpg", 4.82, 20.78, mib),
      pair("-H -I -t l", 5.05, 19.54, mib),
      pair("regex [0-9]\\.rs$", 7.45, 24.34, mib),
      pair("-t f -t e (empty)", 7.12, 23.75, mib),
    ],
  },
  cpu: {
    rivalTitle: "child cpu · user + system",
    rivalCol: "fd",
    footLeft: "total cpu time · 8 cores",
    ...bfdDetail,
    rows: [
      pair("default ''", 456.14, 1054.24, { d: 0 }),
      pair("-u ''", 358.77, 723.61, { d: 0 }),
      pair("-H -I -e jpg", 357.43, 526.73, { d: 0 }),
      pair("-H -I -t l", 351.70, 508.00, { d: 0 }),
      pair("regex [0-9]\\.rs$", 473.23, 948.81, { d: 0 }),
      pair("-t f -t e (empty)", 950.68, 1646.54, { d: 0 }),
    ],
  },
  // bfd -j 1 is the deterministic sorted walk on one thread, against fd on all eight.
  serial: {
    rivalTitle: "bfd -j 1 vs fd on 8 cores",
    rivalCol: "fd",
    footLeft: "serial bfd vs parallel fd",
    ...bfdDetail,
    rows: [
      pair("-j 1 default ''", 472.20, 149.71, ms1),
      pair("-j 1 -u ''", 409.38, 100.30, ms1),
      pair("-j 1 -H -I -e jpg", 405.42, 76.29, ms1),
      pair("-j 1 -H -I -t l", 406.23, 74.84, ms1),
      pair("-j 1 rss · default", 3.13, 25.35, mib),
      pair("stripped binary", 786, 4084, { d: 0, unit: " kib", win: "× smaller" }),
    ],
  },
}

/* ------------------------------------------------------------------ btoml */

// Public suite 4, 2026-12-10, on an 8-vCPU AMD EPYC 9554P (Linux 6.12) at Blood f71009615:
// btoml 1.0.0 (382,520 B stripped) against toml 0.9.12 and toml_edit 0.23.10 (rustc 1.100.1,
// x86-64-v3, lto, one codegen unit, panic=abort) and toml++ 3.5.1 (g++ 13.3 -O3
// -march=x86-64-v3). 2 warm-up rounds, then 15 measured rounds in a rotating order reversed on
// odd rounds; every number is the median child CPU time (user + system), because that VM's wall
// clock steps in 50 ms. Peak RSS from isolated /usr/bin/time -v runs. toml-test v2.2.0:
// 679/679 for TOML 1.0.0 and 671/681 for TOML 1.1.0.
export type BtomlTab = "validate" | "dom" | "rss"
export const BTOML_TABS: [BtomlTab, string][] = [["validate", "validate"], ["dom", "full dom"], ["rss", "memory & size"]]
const btomlDetail = { detailLabel: "how it scans ↓", detailHref: "#how" }
export const BTOML: Record<BtomlTab, TabSpec> = {
  validate: {
    rivalTitle: "toml-rs 0.9 · validate · cpu",
    rivalCol: "toml-rs",
    footLeft: "679/679 toml-test 1.0 · cpu time · 0 unsafe",
    ...btomlDetail,
    rows: [
      pair("Cargo.lock · 10 mb", 48.78, 123.20),
      pair("deep tables · 4 mb", 53.07, 150.73),
      pair("dense strings · 4 mb", 13.17, 27.50),
      pair("dense numbers · 4 mb", 44.35, 122.59),
      pair("real lock · 148 kib", 1.75, 3.14),
    ],
  },
  dom: {
    rivalTitle: "full dom → json · cpu",
    rivalCol: "rival",
    footLeft: "default input · 10 mb Cargo.lock",
    ...btomlDetail,
    rows: [
      pair("toml-rs 0.9", 85.80, 146.64),
      pair("toml++ 3.5.1", 85.80, 163.87),
      pair("toml_edit 0.23", 85.80, 241.69),
      pair("toml++ · deep tables", 87.92, 116.03),
      pair("toml-rs · real lock", 2.32, 3.18),
      pair("toml_edit · numbers", 64.30, 212.69),
    ],
  },
  rss: {
    rivalTitle: "peak rss & stripped size",
    rivalCol: "rival",
    footLeft: "10 mb input · harness binary sizes",
    ...btomlDetail,
    rows: [
      pair("validate · toml-rs", 42.7, 136.4, rss1),
      pair("dom · toml-rs", 64.7, 136.3, rss1),
      pair("dom · toml_edit", 64.7, 226.1, rss1),
      pair("dom · toml++", 64.7, 69.0, rss1),
      pair("binary · toml-rs", 373.6, 543.2, { d: 1, unit: " kib", win: "× smaller", lose: "× larger" }),
      pair("binary · toml++", 373.6, 142.3, { d: 1, unit: " kib", win: "× smaller", lose: "× larger" }),
    ],
  },
}

/* ------------------------------------------------------------------ libblood_diff */

// pkg/diff at 1b6d1f83c, measured on an AMD EPYC 9554P (Linux x86-64) under Bun 1.4.5 against
// diff@8.0.4 (`fileDiff`) and OpenCode's edit.ts (`matchView`): warm, same process, same bytes,
// each cell the median of 10 samples of A B B A rounds with Bun.gc(true) outside every sample.
// libblood_diff.so is 137,400 B stripped; libblood_diff.wasm is 122,253 B (46,388 B gzip -9)
// and imports nothing. 225 of 227 patches are byte-identical to diff@8.0.4's (2 take the
// bounded fallback), 227 of 227 round-trip through jsdiff's applyPatch, and 31 of 31 edit cases
// match edit.ts.
//
// cli: a separate public suite on an 8-vCPU AMD EPYC 9554P: the bdiff command against GNU
// diffutils 3.12 (built x86-64-v3), the median of 8 runs after 2 warmups, process start-up
// included. Four pairs are real commits from ripgrep's history, two are synthetic and highly
// repetitive. 36 of 36 outputs (six tools × six pairs) apply with patch and rebuild the file.
export type BdiffTab = "native" | "wasm" | "cli"
export const BDIFF_TABS: [BdiffTab, string][] = [["native", "native .so"], ["wasm", "wasm32"], ["cli", "cli vs gnu diff"]]
const bdiffDetail = { detailLabel: "how it diffs ↓", detailHref: "#how" }
const us = { d: 1, rd: 0, gd: 1, unit: " µs" }
const ms2 = { d: 2, rd: 1, gd: 1 }
export const BDIFF: Record<BdiffTab, TabSpec> = {
  native: {
    rivalTitle: "diff@8.0.4 & edit.ts · bun",
    rivalCol: "js",
    footLeft: "225/227 byte-identical · 227/227 round-trip",
    ...bdiffDetail,
    rows: [
      pair("3 hunks · 10 kb", 6.3, 75.3, { ...us, rd: 1 }),
      pair("50 hunks · 250 kb", 244.3, 3943, us),
      pair("500 hunks · 5 mb", 18.82, 489.5, ms2),
      pair("80% rewrite · 200 kb", 32.85, 2308.1, ms2),
      pair("edit.ts fuzzy miss", 191.5, 1591, us),
      pair("edit.ts fuzzy hit", 332.2, 2014, us),
    ],
  },
  wasm: {
    rivalTitle: "wasm32 · six workloads",
    rivalCol: "js",
    footLeft: "46.4 kb gzipped · 0 imports · 0 unsafe",
    ...bdiffDetail,
    rows: [
      pair("3 hunks · 10 kb", 12.4, 75.3, { ...us, rd: 1 }),
      pair("50 hunks · 250 kb", 408.4, 3943, us),
      pair("500 hunks · 5 mb", 24.09, 489.5, ms2),
      pair("80% rewrite · 200 kb", 46.30, 2308.1, ms2),
      pair("edit.ts fuzzy miss", 267.5, 1591, us),
      pair("edit.ts fuzzy hit", 569.0, 2014, us),
    ],
  },
  cli: {
    rivalTitle: "gnu diff 3.12 · includes startup",
    rivalCol: "gnu diff",
    footLeft: "36/36 reconstructed · slower on 4 of 6",
    ...bdiffDetail,
    rows: [
      pair("small · 12 changed", 0.91, 1.11),
      pair("medium · 437 changed", 1.07, 1.05),
      pair("dense · 1,038 lines", 1.02, 0.97),
      pair("large · 8,161 lines", 1.51, 2.40),
      pair("120k repeated lines", 8.80, 7.65),
      pair("68k lines + splice", 4.15, 3.76),
    ],
  },
}

/* ------------------------------------------------------------------ 1brc */

// The One Billion Row Challenge, 2026-12-10, on 8 Zen 4 cores of an AMD EPYC 9554P (Linux 6.12,
// 31 GiB): the official 413-station distribution, 1,000,000,000 rows, 13,795,314,997 bytes. One
// algorithm in three languages, all built for x86-64-v3: blood 0.0.1 (#1c032eaf, 0 unsafe),
// clang 18.1.3 -O3 -flto, and rustc 1.100.1 opt-level=3 lto=thin with 8 unsafe blocks. Warm: 11
// interleaved ABBA rounds, medians. One core: taskset -c 0, 5 rounds. Cold: drop_caches before
// every run, 3 rounds. Every run's output was hashed: 13 of 13 SHA-256 digests (the 1b-row file
// and the 12 official vectors) match a naive oracle's. Stripped: 100,064 B, 18,776 B (C) and
// 381,264 B (Rust).
export type BrcTab = "time" | "size"
export const BRC_TABS: [BrcTab, string][] = [["time", "1 billion rows"], ["size", "binary, ram & cpu"]]
const brcDetail = { detailLabel: "how it scans ↓", detailHref: "#how" }
const s3 = { ...secs, d: 3 }
const kib1 = { d: 1, unit: " kib", win: "× smaller", lose: "× larger" }
export const BRC: Record<BrcTab, TabSpec> = {
  time: {
    rivalTitle: "c11 & unsafe rust · same algorithm",
    rivalCol: "rival",
    footLeft: "13/13 sha-256 exact · x86-64-v3 · 0 unsafe",
    ...brcDetail,
    rows: [
      pair("8-core · c11", 1.563, 1.5822, s3),
      pair("8-core · unsafe rust", 1.563, 1.5363, s3),
      pair("1-core · c11", 10.317, 10.8734, s3),
      pair("1-core · unsafe rust", 10.317, 10.1271, s3),
      pair("cold · c11", 10.323, 10.055, s3),
      pair("cold · unsafe rust", 10.323, 10.534, s3),
    ],
  },
  size: {
    rivalTitle: "stripped size, private ram, cpu",
    rivalCol: "rival",
    footLeft: "ram excludes 13.2 gib mapped file",
    ...brcDetail,
    rows: [
      pair("binary · unsafe rust", 97.7, 372.3, kib1),
      pair("binary · c11", 97.7, 18.3, kib1),
      pair("private ram · c11", 10.00, 9.73, mib),
      pair("private ram · rust", 10.00, 9.86, mib),
      pair("user cpu · c11", 10.09, 10.50, { ...secs, win: "× less", lose: "× more" }),
      pair("user cpu · rust", 10.09, 9.74, { ...secs, win: "× less", lose: "× more" }),
    ],
  },
}

/* ------------------------------------------------------------------ the 41-program suite */

// blood 0.0.1 against Rust over 41 programs: the like-for-like rows first (crates, with glibc's
// allocator and with mimalloc), then two programs and the binaries. Ratios of suite geomeans.
export const SUITE: TabSpec = {
  rivalTitle: "blood 0.0.1 · 41 programs vs rust",
  rivalCol: "rust",
  footLeft: "535 vs 538 ms · 4,756/4,756 checksums",
  detailLabel: "all 41 rows",
  detailHref: "/performance#suite",
  rows: [
    pair("vs crates (glibc)", 0.88, 1.00, { unit: "×" }),
    pair("vs crates + mimalloc", 0.96, 1.00, { unit: "×" }),
    pair("json parse (crates)", 2.93, 6.49),
    pair("vec sort str", 2.08, 3.93),
    pair("binary size (vs std)", 490, 579, { d: 0, unit: " kb", win: "× smaller" }),
  ],
}