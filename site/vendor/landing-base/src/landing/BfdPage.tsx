import { BFD, BFD_EXCERPTS, BFD_TABS } from "./bfdSpec"
import { BloodStamp } from "./bloodUi"
import { OutArrow } from "./sheet"
import {
  Band, type CodeView, CodeDeck, ReleaseNotesBand, ToolChart, ToolCta, ToolMasthead, ToolShell, VerifyBlock, WorksAndLimits, techPane,
} from "./ToolPrimitives"

const INSTALLS: Record<string, string> = {
  agent: "Read https://blood-lang.org/bfd.md, install bfd, and benchmark it against fd",
  brew: "brew install anomalyco/tap/bfd",
  curl: "curl -fsSL https://blood-lang.org/install-bfd.sh | sh",
  windows: "irm https://blood-lang.org/install-bfd.ps1 | iex",
}

// The numbers charted here, and where each comes from, are in bfdSpec.ts (BFD).

/* How the walk is that fast. Each pane is the named lines of bfd 0.1.1's source, trimmed as
   bfdSpec.ts says. */
type HowTab = "steal" | "flush" | "pattern"
const HOW_TABS: [HowTab, string][] = [["steal", "work-stealing walk"], ["flush", "whole-line output"], ["pattern", "literal fast path"]]
const HOW: Record<HowTab, CodeView> = {
  steal: {
    tag: "directory queue",
    panes: [techPane(BFD_EXCERPTS.bfdWorker, "0 unsafe · pkg/walk")],
    note: <>
      each <code>StealWorker</code> takes a directory from <code>pkg/walk</code>. the <code>loop</code> transfers ownership with <code>recur(move next_act)</code> until <code>stop</code>.
    </>,
  },
  flush: {
    tag: "buffered stdout",
    panes: [techPane(BFD_EXCERPTS.bfdFlush, "0 interleaved lines · stop on EPIPE")],
    note: <>
      <code>with_try</code> locks stdout once per 64 KiB flush. <code>EPIPE</code> sets <code>stop</code>.
    </>,
  },
  pattern: {
    tag: "pattern selection",
    panes: [techPane(BFD_EXCERPTS.bfdPattern, "0 C · pkg/regex")],
    note: <>
      <code>fd</code>-style literals use <code>Exact</code> or <code>Folded</code> with <code>std.bytes.find</code>. <code>-g</code> selects globs; regexes compile once via <code>pkg/regex</code>.
    </>,
  },
}

const VERIFY = `# 1 · the same listing: a parallel walk prints in no fixed order, so sort both
bfd -u '' . | LC_ALL=C sort | shasum -a 256
fd  -u '' . | LC_ALL=C sort | shasum -a 256

# 2 · warm timing, on a tree nothing is writing to
hyperfine --warmup 3 'bfd "" .' 'fd "" .'`

const WORKS = [
  ".gitignore / .ignore / .fdignore", "-F", "-i", "-s", "-g", "-e EXT",
  "-t f | d | l | x | e | s | p | b | c",
  "-d / --max-depth", "--min-depth / --exact-depth", "-H", "-I", "-u", "-L / --follow", "-E GLOB",
  "-S / --size", "--changed-within / --changed-before", "--tracked", "-x / --exec", "-X / --exec-batch",
  "--prune", "--one-file-system", "-p full path", "-a absolute", "--strip-cwd-prefix",
  "-0", "-c", "-q", "-j / --threads", "--max-results",
]

const LIMITS: [string, string][] = [
  ["owner filter", "no -o / --owner. supports -S/--size and --changed-within/--changed-before"],
  ["case", "ASCII only for -i and smart case"],
  ["depth", "warns and skips paths beyond 256 levels"],
  ["-x / -X", "child stdout is a pipe (isatty returns false)"],
  ["-c color", "highlights matches; ignores LS_COLORS"],
  ["platforms", "macOS arm64, Linux x86_64 (v3 + baseline) and arm64, Windows x86_64. excludes musl/Alpine and Intel macOS."],
]

/* The measurement and methodology caveats behind the numbers, kept apart from the tool's own limits. */
const BENCH_NOTES: [string, string][] = [
  ["one thread", "296,111 files: bfd -j 1 260 ms vs fd -j 1 546 ms (2.10×). other filters: 1.52–2.03×"],
  ["output order", "parallel: unordered. -j 1: readdir order. 23/23 sorted outputs match fd, rg --files and find after LC_ALL=C sort"],
  ["the empty-file row", "-t e opens or stats each candidate on both tools: 125.4 vs 218.6 ms"],
  ["build flags", "fd: -C target-cpu=x86-64-v3. bfd: x86-64-v3 by default on Linux"],
  ["one machine", "shared Linux x86-64 guest, 8 vCPUs. noise below ~1.2×. no macOS or arm64 timings. corpus: Linux, LLVM, Rust and Go repos"],
  ["binary row", "stripped Linux x86_64: bfd 0.1.2 1.66 MiB (1,743,888 B) vs fd 10.5.2 3.99 MiB (2.40× smaller). macOS arm64: 1.44 MiB (1,506,800 B). bfd links only the system C library"],
  ["not timed", "cold cache; parallel vs rg --files (parity only, 1 of 23)"],
  ["two baselines", "release suite: 2.23× faster, 1.90× lower peak RSS, 1.69× serial. charts: 373,809 files parallel (2.40×), 296,111 serial (2.10×)"],
]

export function BfdPage() {
  return (
    <ToolShell>
      <ToolMasthead
        stamp="FD"
        title="bfd (Blood fd)"
        commands={INSTALLS}
        commandsLabel="Install with"
        lead={<>
          parallel <code>fd</code>-compatible search in Blood. <BloodStamp>zero unsafe</BloodStamp>, no C.
          <span className="bg-lead-2"> <BloodStamp>2.40× faster</BloodStamp> than <code>fd 10.5.2</code> listing 373,809 files, with under a third of the RAM. 1.55–2.40× across six workloads. <BloodStamp>2.40× smaller</BloodStamp> binary.</span>
        </>}
        facts={<>
          <p><span>v0.1.2</span><span>MIT</span><span>macOS · Linux · Windows</span><span><a className="bg-inline-link" href="#limits-binary-row" title="See the binary row note">1.44 MiB stripped macOS arm64*</a></span></p>
          <p>
            <a href="/bfd.md">bfd.md <OutArrow /></a>
            <a href="/install-bfd.sh">install-bfd.sh <OutArrow /></a>
            <a href="/install-bfd.ps1">install-bfd.ps1 <OutArrow /></a>
            <a href="/changelog#bfd">changelog</a>
            <a href="https://github.com/anomalyco/blood" target="_blank" rel="noopener">github <OutArrow /></a>
          </p>
        </>}
      />

      <Band
        id="bench"
        label="Benchmarks"
        first
        rail={<>
          <h2>directory benchmarks</h2>
          <p>AMD EPYC 9554P, 8 vCPUs, Linux x86-64. 373,809 files in 30,580 directories; warm median of two seven-run ABBA passes.</p>
          <div className="bp-rail-facts">
            <div><span>parity</span>23/23 match <code>fd</code>, <code>rg --files</code> and <code>find</code> after <code>LC_ALL=C sort</code></div>
            <div><span>threads</span>one per core, up to 32. <code>-j 1</code> uses readdir order</div>
            <div><span>* binary</span>1.66 MiB vs fd 3.99 MiB (<a className="bg-inline-link" href="#limits-binary-row">details</a>)</div>
          </div>
        </>}
      >
        <ToolChart tabs={BFD_TABS} specs={BFD} bloodName="bfd" ariaLabel="bfd against fd (left and right arrows navigate)" />
      </Band>

      <Band
        id="how"
        label="How it walks six million entries a second"
        explain
        rail={<>
          <h2>6 million entries/s</h2>
          <p>402,743 entries in 62.3 ms (6.5 million/s).</p>
          <p><code>// …</code> marks omitted lines.</p>
        </>}
      >
        <CodeDeck tabs={HOW_TABS} views={HOW} label="How bfd walks" />
      </Band>

      <Band
        id="verify"
        label="Verify on your own tree"
        rail={<>
          <h2>verify</h2>
          <p>compare sorted hashes.</p>
          <p>time warm runs on an unchanged tree.</p>
        </>}
      >
        <VerifyBlock label="sh · directory" script={VERIFY} />
      </Band>

      <Band
        id="limits"
        label="What it does and honest limits"
        rail={<>
          <h2>fd compatibility</h2>
          <p><code>bfd 0.1.2</code> supports <code>fd</code> filters, all nine <code>-t</code> types, <code>--tracked</code> and <code>-x</code>/<code>-X</code>.</p>
          <p>commands receive matching paths as arguments.</p>
        </>}
      >
        <WorksAndLimits works={WORKS} limits={LIMITS} notes={BENCH_NOTES} />
        <ToolCta current="/bfd" />
      </Band>

      <ReleaseNotesBand tool="bfd" />
    </ToolShell>
  )
}
