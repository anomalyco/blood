import { BRC, BRC_TABS } from "./benchSpecs"
import { BloodStamp } from "./bloodUi"
import { OutArrow } from "./sheet"
import { TECHNIQUES } from "./toolExcerpts"
import {
  Band, type CodeView, CodeDeck, ToolChart, ToolCta, ToolMasthead, ToolShell, VerifyBlock, WorksAndLimits, techPane,
} from "./ToolPrimitives"

/* The three builds, as the report ran them. */
const BUILD = {
  blood: "blood build brc.main -o blood_1brc",
  c11: "clang -O3 -march=x86-64-v3 -flto -pthread c_1brc.c -lm -o c_1brc",
  rust: "rustc --edition 2024 -C opt-level=3 -C lto=thin -C codegen-units=1 -C target-cpu=x86-64-v3 -C panic=abort rust_1brc.rs -o rust_1brc",
}

// The numbers charted here, and where each comes from, are in benchSpecs.ts (BRC).

/* One algorithm, and where Blood's source differs from the other two. Each pane is the named
   lines of the benchmark's blood_1brc.blood, trimmed as toolExcerpts.ts says. */
type HowTab = "map" | "simd" | "parse" | "steal"
const HOW_TABS: [HowTab, string][] = [["map", "a safe mmap"], ["simd", "64 bytes a step"], ["parse", "branchless tenths"], ["steal", "2 MiB tiles"]]
const HOW: Record<HowTab, CodeView> = {
  map: {
    tag: "13.8 gb, borrowed",
    panes: [techPane(TECHNIQUES.brcMap, "0 unsafe · 0 raw pointers")],
    note: <>
      <code>std.ReadMap.of(std.os.mmap_ro(path)?)</code> gives a <code>[u8]</code> that the ownership checker ties
      to the map: no slice can outlive <code>ReadMap.close(move map)</code>. the C and Rust entries
      call <code>mmap</code> and build a slice from a raw pointer. <code>needs {"{ Libc, Tasks }"}</code> and{" "}
      <code>fails {"{ IoFail }"}</code> are the whole of what this function may do and how it may fail.
    </>,
  },
  simd: {
    tag: "every semicolon in a block",
    panes: [techPane(TECHNIQUES.brcSimd, "0 unsafe · 0 intrinsics")],
    note: <>
      one compare finds every semicolon in 64 bytes, so a row's start no longer waits on the row before it. the
      loop's bound is what proves the 64-byte load in bounds, and the compiled loop carries no check for it. a name
      of 16 bytes or fewer that matches its slot is four field updates in place; anything else goes
      to <code>record_slow</code>.
    </>,
  },
  parse: {
    tag: "a temperature in one word",
    panes: [techPane(TECHNIQUES.brcParse, "0 branches")],
    note: <>
      Quan Anh Mai's parser, as the other two entries use it: a temperature becomes integer tenths by arithmetic on
      one 8-byte load, with no branch on its sign or its width, and the same word says where the next row
      starts. <code>@overflow(wrap)</code> says this arithmetic is meant to wrap, so no overflow check is emitted
      for it.
    </>,
  },
  steal: {
    tag: "one counter, no queue",
    panes: [techPane(TECHNIQUES.brcSteal, "0 locks while scanning")],
    note: <>
      a worker claims the next 2 MiB tile with one <code>fetch_add</code> and snaps both of its ends to a line
      break, so no row is split or read twice, and a slow tile never holds up a fast worker. each <code>fork</code>{" "}
      is joined inside its <code>scope</code>, before the counter leaves the stack. every worker fills a 1 MiB table
      of its own, and the tables are merged once at the end.
    </>,
  },
}

const VERIFY = `# 1 · all three for the same instruction set (blood's linux default is x86-64-v3)
blood build brc.main -o blood_1brc
clang -O3 -march=x86-64-v3 -flto -pthread c_1brc.c -lm -o c_1brc
rustc --edition 2024 -C opt-level=3 -C lto=thin -C codegen-units=1 \\
      -C target-cpu=x86-64-v3 -C panic=abort rust_1brc.rs -o rust_1brc

# 2 · the same 10,664 bytes out: 136eeb99f5bc… on the official 1b-row file
./blood_1brc measurements.txt | sha256sum

# 3 · warm, then cold
hyperfine --warmup 2 './blood_1brc measurements.txt'
sync && echo 3 | sudo tee /proc/sys/vm/drop_caches && time ./blood_1brc measurements.txt`

const LIMITS: [string, string][] = [
  ["unsafe rust is faster", "by 27 ms on 8 cores (1.536 vs 1.563 s) and by 190 ms on one (10.127 vs 10.317 s). that entry has 8 unsafe blocks; the C one is raw pointers and intrinsics throughout"],
  ["the c binary", "5.3× smaller: 18.3 KiB against 97.7. blood's is 3.8× smaller than Rust's 372.3"],
  ["source lines", "blood's is the longest: 563 lines against 449 (C) and 484 (Rust)"],
  ["the data", "the official 413-station distribution. names of 1 to 100 bytes and up to 10,000 stations work, and that vector is checked for correctness, not timed"],
  ["where the source is", "the three sources and the harness are in the benchmark's report bundle; they are not in the repository tree yet"],
]

const BENCH_NOTES: [string, string][] = [
  ["parity, not a ranking", "blood is 1.2% ahead of C and 1.7% behind unsafe Rust on 8 cores. the spread between rounds (24 to 43 ms) is as large as the gaps between the three (19 and 27 ms)"],
  ["scaling", "8 cores buy blood 6.6× over one, and C 6.87×"],
  ["cold, it is the disk", "with the page cache dropped all three run at 1.31–1.37 GB/s on that host's virtual disk, and C's median is the fastest of three rounds"],
  ["memory", "peak RSS is the mapped file for all three (13,166 MiB): Linux counts resident page-cache pages. above the file each holds about 10 MiB, almost all of it the eight 1 MiB tables"],
  ["one machine", "8 cores of one Linux x86-64 server. no arm64 or macOS run is published"],
]

export function OneBrcPage() {
  return (
    <ToolShell>
      <ToolMasthead
        stamp="1BRC"
        title="1BRC (the One Billion Row Challenge in Blood)"
        commands={BUILD}
        commandsLabel="Built with"
        lead={<>
          the One Billion Row Challenge in 563 lines of safe Blood — <BloodStamp>zero unsafe</BloodStamp>, no dependencies.
          <span className="bg-lead-2"> <BloodStamp>1.563 s</BloodStamp> on 8 cores, between the same algorithm in C11 (1.582 s) and in Rust with 8 <code>unsafe</code> blocks (1.536 s): parity, not a ranking.</span>
        </>}
        facts={<>
          <p><span>1,000,000,000 rows · 13.80 GB · 8.83 GB/s</span><span>97.7 KiB stripped</span></p>
          <p><span>0 unsafe</span><span>0 dependencies</span><span>13/13 SHA-256 exact</span><span>563 lines of Blood</span></p>
          <p>
            <a href="https://github.com/gunnarmorling/1brc" target="_blank" rel="noopener">the challenge <OutArrow /></a>
            <a href="/performance">all benchmarks <OutArrow /></a>
          </p>
        </>}
      />

      <Band
        id="bench"
        label="Benchmarks"
        first
        rail={<>
          <h2>level with c and unsafe rust</h2>
          <p>8 Zen 4 cores of an AMD EPYC 9554P, Linux 6.12, 31 GiB. one algorithm and one data layout in three languages, all built for x86-64-v3. the file is in the page cache: 11 interleaved rounds in alternating order, medians.</p>
          <div className="bp-rail-facts">
            <div><span>parity</span>13 of 13 SHA-256 digests match a naive single-threaded oracle's: the 12 official test vectors and the 1,000,000,000-row file</div>
            <div><span>unsafe</span>Blood: 0. Rust: 8 blocks. C11: all of it</div>
          </div>
        </>}
      >
        <ToolChart tabs={BRC_TABS} specs={BRC} bloodName="blood" ariaLabel="Blood against C11 and unsafe Rust on the One Billion Row Challenge (left and right arrows navigate)" />
      </Band>

      <Band
        id="how"
        label="How it reads 640 million rows a second"
        explain
        rail={<>
          <h2>how it reads 640 million rows a second</h2>
          <p>the three entries share one algorithm, so the comparison is of the languages and their compilers. four places where the Blood source says what the other two leave to the programmer.</p>
          <p>each pane is the named lines of the benchmark's <code>blood_1brc.blood</code>: <code>// …</code> marks what was left out, and a line too long for the column is broken, never reworded.</p>
        </>}
      >
        <CodeDeck tabs={HOW_TABS} views={HOW} label="How the Blood entry does it" />
      </Band>

      <Band
        id="verify"
        label="Run it yourself"
        rail={<>
          <h2>run it yourself</h2>
          <p>the builds as the report ran them, the digest the output should have, then the clock. the entry takes the file as its one argument.</p>
        </>}
      >
        <VerifyBlock label="sh · linux x86-64" script={VERIFY} />
      </Band>

      <Band
        id="limits"
        label="Where it loses and honest limits"
        rail={<>
          <h2>where it loses &amp; honest limits</h2>
          <p>safe Blood lands between C and hand-written <code>unsafe</code> Rust. these are the rows it does not win, and what one machine cannot show.</p>
        </>}
      >
        <WorksAndLimits limits={LIMITS} notes={BENCH_NOTES} limitsLabel="where it loses" />
        <ToolCta current="/1brc">
          <a href="/">explore blood →</a>
          <a href="/performance">all benchmarks →</a>
        </ToolCta>
      </Band>
    </ToolShell>
  )
}