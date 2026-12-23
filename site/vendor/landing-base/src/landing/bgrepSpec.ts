import type { TabSpec } from "./BenchCharts"
import { mib, pair } from "./rows"

const secs = { unit: " s" }

/*
 * Measured pairs for `bgrep`.
 *
 * Tab 1 (`vs rg 16`) & repo `-P` rows: `bgrep 0.1.4` (2,115,952 B arm64, stripped, libSystem only)
 * against Homebrew `ripgrep 16.0.0` (4,568,944 B stripped; 6,589,088 B unstripped) on an Apple M5
 * Max over this repo's 2,530 files (warm cache, 3 warmups, 9 ABBA rounds, medians, stdout piped,
 * unsorted default, byte-identical output). Binary row compares stripped vs stripped fairly.
 *
 * Earlier runs (each named in the page's bench notes):
 *   - 45.6 MB `-P` rows: `bgrep 0.1.2` at -j 1 (9 and 1,132 lines);
 *   - `4 rivals`: `bgrep 0.1.0` (git grep, fd, BSD grep) and `0.1.1` (ugrep to a real file);
 *   - `real traces` row 1: 78-query agent replay geomean (1.66× vs rg 16.0.0, commit 3339c0a81);
 *   - `memory`: 97,292-file Linux kernel walk (MB) and M5 Max runs (MiB) at 116f5f0a8;
 *   - `build`: `blood 0.0.1` vs `rustc 1.100.1` on M5 Max before compiler speed waves 1a–2a.
 */
export type BgrepTab = "rg" | "pcre" | "rivals" | "replay" | "rss" | "build"
export const BGREP_TABS: [BgrepTab, string][] = [
  ["rg", "vs rg 16"],
  ["pcre", "vs rg -P"],
  ["rivals", "4 rivals"],
  ["replay", "real traces"],
  ["rss", "memory"],
  ["build", "build"],
]
const bgrepDetail = { detailLabel: "verify ↓", detailHref: "#verify" }

export const BGREP: Record<BgrepTab, TabSpec> = {
  rg: {
    rivalTitle: "ripgrep 16.0.0 · m5 max",
    rivalCol: "ripgrep",
    footLeft: "bgrep 0.1.5 · 5/5 byte-identical (sorted)",
    ...bgrepDetail,
    rows: [
      pair("literal 'fn '", 21.50, 24.81),
      pair("-l fn", 19.63, 35.19),
      pair("-c fn", 20.14, 36.21),
      pair("--files", 3.98, 7.91),
      pair("-z · 40 .zst files", 5.51, 17.97),
      // Stripped bgrep 0.1.5 (incl. pure-Blood gzip/zstd) vs stripped ripgrep 16.0.0 (MB = 1,000,000 B).
      pair("binary · stripped", 2.447040, 4.568944, { d: 3, unit: " mb", win: "× smaller" }),
    ],
  },
  pcre: {
    rivalTitle: "rg -P · pcre2 jit",
    rivalCol: "rg -P",
    footLeft: "bgrep -P · Blood regex engine",
    ...bgrepDetail,
    rows: [
      pair("lookbehind · repo", 19.73, 30.70),
      pair("lookahead · repo", 30.17, 40.67),
      pair("backref · repo", 20.42, 809.85),
      pair("lookahead · 45.6 mb", 7.19, 29.80),
      pair("backref · 45.6 mb", 46.53, 278.13),
      pair("lookaround · linux", 17, 43, { ...secs, d: 0 }),
    ],
  },
  rivals: {
    rivalTitle: "ugrep, git grep, fd, bsd grep",
    rivalCol: "rival",
    footLeft: "bgrep 0.1.0 and 0.1.1",
    ...bgrepDetail,
    rows: [
      pair("ugrep 7.8.5 · 'fn '", 21.39, 45.58),
      pair("git grep · 3-way alt", 15.732, 67.091),
      pair("fd 10.5.2 · --files", 5.603, 9.716),
      pair("bsd grep · 'fn '", 15.25, 220.477),
      pair("ugrep -P lookahead", 5.11, 75.02),
      pair("ugrep -P backref", 47.49, 309.34),
    ],
  },
  replay: {
    rivalTitle: "agent searches vs rg 16",
    rivalCol: "ripgrep",
    footLeft: "78/78 searches · rows 2–6: repo",
    ...bgrepDetail,
    rows: [
      pair("all 78 (geomean)", 1 / 1.66, 1, { unit: "×", gain: { n: 1.66, d: 2, suffix: "× faster" } }),
      pair("literal search", 18.67, 23.39),
      pair("file list (-l)", 16.97, 33.76),
      pair("match counts (-c)", 17.66, 34.62),
      pair("regex alternation", 19.14, 24.00),
      pair("path list (--files)", 4.65, 7.41),
    ],
  },
  rss: {
    rivalTitle: "peak rss",
    rivalCol: "rival",
    footLeft: "linux kernel 97k files · 6/6 vs rg",
    ...bgrepDetail,
    rows: [
      pair("kernel 'fn ' · rg", 9.9, 15.0, { ...mib, unit: " mb", d: 1 }),
      pair("kernel 'fn ' · ugrep", 9.9, 13.5, { ...mib, unit: " mb", d: 1 }),
      pair("kernel 3 alts · rg", 11.1, 15.6, { ...mib, unit: " mb", d: 1 }),
      pair("kernel --files · rg", 7.8, 13.9, { ...mib, unit: " mb", d: 1 }),
      pair("m5 --files · fd", 5.80, 10.33, mib),
      pair("m5 -j1 45.6 mb · rg", 3.81, 5.28, mib),
    ],
  },
  build: {
    rivalTitle: "blood 0.0.1 vs rustc 1.100.1",
    rivalCol: "rustc",
    footLeft: "m5 max · earlier compiler",
    detailLabel: "source ↓",
    detailHref: "#code",
    rows: [
      pair("clean release (-O3)", 4.13, 7.35, secs),
      pair("clean release +pcre2", 4.13, 9.73, secs),
      pair("clean dev (-O0)", 2.89, 4.67, secs),
      pair("1-line edit · release", 1.12, 2.11, secs),
      pair("1-line edit · dev", 0.25, 0.40, secs),
      pair("1-line edit · check", 0.14, 0.16, secs),
    ],
  },
}