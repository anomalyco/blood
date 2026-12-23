import { BDU, BDU_EXCERPTS, BDU_TABS } from "./bduSpec"
import { BloodStamp } from "./bloodUi"
import { OutArrow } from "./sheet"
import {
  Band, type CodeView, CodeDeck, Defs, LinkedWhyItem, ReleaseNotesBand, ToolChart, ToolCta, ToolMasthead, ToolShell,
  VerifyBlock, WorksAndLimits,
} from "./ToolPrimitives"

const INSTALLS: Record<string, string> = {
  agent: "Read https://blood-lang.org/bdu.md, install bdu, and benchmark it against du",
  brew: "brew install anomalyco/tap/bdu",
  curl: "curl -fsSL https://blood-lang.org/install-bdu.sh | sh",
  windows: "irm https://blood-lang.org/install-bdu.ps1 | iex",
}

// The numbers charted here, and where each comes from, are in bduSpec.ts (BDU).

/* How the scan is that fast. Each pane is the named lines of the named file, trimmed as
   bduSpec.ts says. */
type HowTab = "linux" | "bulk" | "steal"
const HOW_TABS: [HowTab, string][] = [["linux", "getdents64 + statx"], ["bulk", "one syscall a batch"], ["steal", "work-stealing workers"]]
const HOW: Record<HowTab, CodeView> = {
  linux: {
    tag: "linux · getdents64(2) + statx(2)",
    panes: [{ lang: "blood", name: "blood", file: `${BDU_EXCERPTS.bduLinux.file}:${BDU_EXCERPTS.bduLinux.lines}`, fact: "0 unsafe · 0 allocations/entry", code: BDU_EXCERPTS.bduLinux.code }],
    note: <>
      <code>next_in_chunk</code> reads <code>getdents64</code> records in place. directories (<code>d_type</code> 4) defer sizing; other entries use one <code>statx</code> with <code>AT_STATX_DONT_SYNC</code>.
    </>,
  },
  bulk: {
    tag: "macos · getattrlistbulk(2)",
    panes: [{ lang: "blood", name: "blood", file: `${BDU_EXCERPTS.bduBulk.file}:${BDU_EXCERPTS.bduBulk.lines}`, fact: "0 unsafe · 1 declared ffi symbol", code: BDU_EXCERPTS.bduBulk.code }],
    note: <>
      <code>getattrlistbulk</code> replaces per-entry <code>fstatat</code>. <code>needs {"{ DarwinBulkSys }"}</code> declares the call; <code>Errno</code> distinguishes retries (<code>EINTR</code>) from unsupported targets (<code>ENOSYS</code>).
    </>,
  },
  steal: {
    tag: "DirFd + Tasks",
    panes: [{ lang: "blood", name: "blood", file: `${BDU_EXCERPTS.bduSteal.file}:${BDU_EXCERPTS.bduSteal.lines}`, fact: "scoped workers", code: BDU_EXCERPTS.bduSteal.code }],
    note: <>
      each <code>scope</code> joins its worker. worker 0 takes the output sink and scratch buffer by <code>move</code>.
    </>,
  },
}
const VERIFY = `# 1 · the same total: du counts KiB, bdu counts bytes
du -sk . | cut -f1
bdu --json --no-tui . | jq '.total_bytes / 1024 | floor'

# 2 · warm timing, on a tree nothing is writing to
hyperfine --warmup 1 'bdu --no-tui .' 'du -sk .'`

const FLAGS: [string, string][] = [
  ["--top N", "default 20; unlimited with --tree or --paths-only"],
  ["--json", "compact JSON"],
  ["--by-ext", "totals by extension"],
  ["--flat", "ranked files and directories"],
  ["--tree", "indented tree with Unicode bars"],
  ["-d, --max-depth N", "show N levels"],
  ["--min-bytes SIZE", "minimum size (10M, 1.5G)"],
  ["-a, --apparent", "logical size in bytes"],
  ["--si", "base-1000 units"],
  ["--paths-only", "paths, largest first"],
  ["-0, --print0", "NUL separator (implies --paths-only)"],
  ["-j, --threads N", "workers (0 = auto)"],
  ["-E, --exclude GLOB", "skip matches (repeatable)"],
  ["--exclude-caches", "skip directories with CACHEDIR.TAG"],
  ["--exclude-kernfs", "skip /proc, /sys, /dev"],
  ["-x, --one-file-system", "stay on one filesystem"],
  ["-o, --export-json FILE", "ncdu JSON v1 (- for stdout)"],
  ["-f, --import-file FILE", "ncdu JSON v1 (- for stdin)"],
  ["-r, --read-only", "disable TUI deletion"],
  ["--no-tui", "print on terminals too"],
]

const LIMITS: [string, string][] = [
  ["per-directory rows", "bdu counts each (dev, ino) once and assigns hardlinks to their lowest common ancestor; du counts the first link visited. only ranked and TUI views fold single-child chains. -d, --flat, --json and --paths-only preserve rows"],
  ["platforms", "macOS arm64, Linux x86_64 (v3 + baseline) and arm64, Windows x86_64. excludes musl/Alpine and Intel macOS."],
  ["ffi", "0 C files, one symbol: getattrlistbulk"],
]

const BENCH_NOTES: [string, string][] = [
  ["memory vs du", "bdu keeps the tree for interactive sorting; du streams entries. macOS: 14.0 MiB vs 7.9 MiB (BSD). Linux: 8.9 MiB vs 3.2 MiB (GNU)"],
  ["memory vs parallel scanners", "Linux RSS (MiB): bdu 8.9, dust 113.1, gdu 26.8, diskus 14.0, dua 8.75"],
  ["threads", "Linux CPU (Linux, LLVM, Rust and Go repos): bdu 923 ms (8 cores), GNU du 900 ms (1 thread). macOS: parallel getattrlistbulk(2) 3.73×–3.87× faster than 1-thread BSD du. untested: macOS -j 1, dust, gdu, dua"],
  ["the rival to beat", "dua 140.6 vs bdu 125.3 ms (1.12×), within the shared host’s noise range"],
  ["build flags", "Linux x86-64-v3 for Rust and Go; Blood targets it by default"],
  ["a moving tree", "Blood repo edits on macOS shifted totals by a few MiB. bdu vs du in the same round: 6,347,939,840 B == 6,199,160 KiB × 1024"],
  ["not measured", "cold cache, Linux -j 1, physical disks"],
  ["binary size", "bdu 0.1.1 stripped: macOS arm64 1.43 MB (1,426,272 B) vs /usr/bin/du 217 KB (three architectures). Linux x86_64 1.60 MB (1,596,640 B) vs dua 6.3 MB, gdu 32.6 MB"],
]

export function BduPage() {
  return (
    <ToolShell>
      <ToolMasthead
        stamp="DU"
        title="bdu (Blood du)"
        commands={INSTALLS}
        commandsLabel="Install with"
        lead={<>
          disk usage in Blood. <BloodStamp>zero unsafe</BloodStamp>, no C.
          <span className="bg-lead-2"> <BloodStamp>7.16× faster</BloodStamp> than GNU <code>du</code>, 2.50× faster than <code>dust</code> on 373,787 files.</span>
        </>}
        facts={<>
          <p><span>v0.1.1</span><span>MIT</span><span>macOS · Linux · Windows</span><span><a className="bg-inline-link" href="#limits-binary-size" title="See the binary size note">1.43 MB stripped macOS arm64*</a></span></p>
          <p>
            <a href="/bdu.md">bdu.md <OutArrow /></a>
            <a href="/install-bdu.sh">install-bdu.sh <OutArrow /></a>
            <a href="/install-bdu.ps1">install-bdu.ps1 <OutArrow /></a>
            <a href="/changelog#bdu">changelog</a>
            <a href="https://github.com/anomalyco/blood" target="_blank" rel="noopener">github <OutArrow /></a>
          </p>
        </>}
      />

      <Band
        id="bench"
        label="Benchmarks"
        first
        rail={<>
          <h2>7× faster than GNU du</h2>
          <p>Linux: 373,787 files, 30,580 directories, 8 cores, two warm seven-run ABBA passes.</p>
          <p>macOS M5 Max: 141,620 files, 5.9 GiB, median of 5 interleaved rounds.</p>
          <div className="bp-rail-facts">
            <div><span>parity</span>GNU <code>du</code> totals match, including hardlinks and sparse files</div>
          </div>
        </>}
      >
        <ToolChart tabs={BDU_TABS} specs={BDU} bloodName="bdu" ariaLabel="bdu against du and its parallel rivals (left and right arrows navigate)" />
      </Band>

      <Band
        id="scan"
        label="How it walks three million files a second"
        explain
        rail={<>
          <h2>3 million files/s</h2>
          <p>Linux: <code>getdents64</code> + <code>statx</code>, 373,787 files in 125 ms (2.98 million/s).</p>
          <p><code>// …</code> marks omitted lines.</p>
        </>}
      >
        <CodeDeck tabs={HOW_TABS} views={HOW} label="How bdu scans" />
        <div className="bs-foot">
          <span className="bs-foot-left">
            <span>scan.blood · 1,631 lines · FFI: getattrlistbulk</span>
          </span>
        </div>
      </Band>

      <Band
        id="features"
        label="Interactive and scriptable"
        rail={<>
          <h2>output modes</h2>
          <p>TUI on terminals, text in pipes.</p>
        </>}
      >
        <div className="bp-why-grid">
          <div className="bp-why-col">
            <h3>terminal</h3>
            <LinkedWhyItem
              icon={<><rect x="2" y="3" width="12" height="10" /><path d="M5 10V8M8 10V6M11 10V7" /></>}
              title="live counters"
            >
              shows blocked paths after 2 seconds
            </LinkedWhyItem>
            <LinkedWhyItem
              icon={<><circle cx="8" cy="8" r="5.5" /><path d="M8 5v3l2 1.5" /></>}
              title="q / Esc · exit within 12 ms"
            >
              works during a blocked openat
            </LinkedWhyItem>
            <LinkedWhyItem
              icon={<><path d="M8 2l5 2v4c0 3-2 5-5 6-3-1-5-3-5-6V4l5-2z" /><path d="M6 6.5l4 4M10 6.5l-4 4" /></>}
              title="d then y · delete"
            >
              O_NOFOLLOW on parents; refuses root. -r disables deletion
            </LinkedWhyItem>
            <LinkedWhyItem
              icon={<><path d="M2 4h12M4 8h8M6 12h4" /></>}
              title="sort keys"
            >
              s size · A apparent · n name · C count · / filter · r rescan
            </LinkedWhyItem>
          </div>
          <div className="bp-why-col">
            <h3>pipe</h3>
            <LinkedWhyItem
              icon={<><path d="M6 3H5v4L3.5 8 5 9v4h1M10 3h1v4l1.5 1-1.5 1v4h-1" /></>}
              title="--json · --tree · --flat · --by-ext"
            >
              JSON, tree, ranking or extension totals
            </LinkedWhyItem>
            <LinkedWhyItem
              icon={<><path d="M2 8h9" /><polyline points="8 5 11 8 8 11" /><line x1="14" y1="4" x2="14" y2="12" /></>}
              title="--paths-only"
            >
              largest first. -0 emits NUL for xargs -0
            </LinkedWhyItem>
            <LinkedWhyItem
              icon={<><path d="M3 6h7" /><polyline points="8 4 10 6 8 8" /><path d="M13 10H6" /><polyline points="8 8 6 10 8 12" /></>}
              title="ncdu JSON v1"
            >
              -o export · -f import
            </LinkedWhyItem>
            <LinkedWhyItem
              icon={<><circle cx="6" cy="8" r="3.5" /><circle cx="10" cy="8" r="3.5" /></>}
              title="scan filters"
            >
              -x stays on one filesystem · --exclude-caches, --exclude-kernfs, -E
            </LinkedWhyItem>
          </div>
        </div>
      </Band>

      <Band
        id="flags"
        label="Every flag"
        rail={<>
          <h2>flags</h2>
          <p><code>bdu [OPTIONS] [PATH]</code></p>
          <p><code>j</code> <code>k</code> move · <code>Enter</code> open · <code>h</code> up · <code>g</code> bars/percent · <code>?</code> help</p>
        </>}
      >
        <Defs items={FLAGS} wide />
      </Band>

      <Band
        id="verify"
        label="Verify on your own disk"
        rail={<>
          <h2>verify</h2>
          <p>compare KiB totals on an unchanged tree.</p>
          <p>time warm runs.</p>
        </>}
      >
        <VerifyBlock label="sh · directory" script={VERIFY} />
      </Band>

      <Band
        id="limits"
        label="Honest limits"
        rail={<>
          <h2>limits</h2>
          <p>hardlinks can shift per-directory totals.</p>
        </>}
      >
        <WorksAndLimits limits={LIMITS} notes={BENCH_NOTES} />
        <ToolCta current="/bdu" />
      </Band>

      <ReleaseNotesBand tool="bdu" />
    </ToolShell>
  )
}