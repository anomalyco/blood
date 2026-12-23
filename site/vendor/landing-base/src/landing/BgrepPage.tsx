import { BGREP, BGREP_TABS } from "./bgrepSpec"
import { BloodStamp } from "./bloodUi"
import { BGREP_LAUNCH } from "./launchMode"
import { ReorderSim } from "./ReorderSim"
import { OutArrow } from "./sheet"
import {
  Band, type CodeView, CodeDeck, LinkedWhyItem, ReleaseNotesBand, ToolChart, ToolCta, ToolMasthead, ToolShell,
  VerifyBlock, WhyItem, WorksAndLimits,
} from "./ToolPrimitives"

const INSTALLS: Record<string, string> = {
  agent: "Read https://blood-lang.org/bgrep.md, install bgrep, and benchmark it against ripgrep",
  brew: "brew install anomalyco/tap/bgrep",
  curl: "curl -fsSL https://blood-lang.org/install-bgrep.sh | sh",
  windows: "irm https://blood-lang.org/install-bgrep.ps1 | iex",
}

// The numbers charted here, and where each comes from, are in bgrepSpec.ts (BGREP).

const VERIFY = `# 1 · same bytes out (both sorted, so line order is deterministic)
bgrep --sort path 'fn [a-z_]+\\(' . | shasum -a 256
rg    --sort path 'fn [a-z_]+\\(' . | shasum -a 256

# 2 · warm, piped timing (both stream unsorted: each tool's default)
hyperfine --warmup 3 --shell=default 'bgrep "fn " . | wc -c' 'rg "fn " . | wc -c'`

const WORKS = [
  ".gitignore / .ignore / .rgignore", "-F", "-i", "-S", "-w", "-x", "-v", "-c", "--count-matches", "-l", "--files",
  "-o", "-r", "-A / -B / -C", "-m", "-t / -T / --type-add", "-g / --iglob", "-U / --multiline",
  "-z (.gz, .zst in pure Blood + .bz2/.xz/.lz4/.Z)", "--null-data", "--path-separator", "--no-unicode",
  "-P (lookaround, backrefs, \\K, (?>…))", "-E utf-8 · utf-16 · latin-1 · cp1252", "--json", "--vimgrep",
  "--max-columns-preview", "--sort / --sortr (path · modified · accessed · created)", "BGREP_CONFIG_PATH · RIPGREP_CONFIG_PATH", "alias rg=bgrep",
]

const LIMITS: [string, string][] = [
  ["multi-entry .zip", "-z / --search-zip skips multi-entry archives. native .gz/.tgz and .zst/.zstd; system tools for .bz2/.xz/.lz4/.Z"],
  ["encodings & scripts", "Unicode 16.0, UTF-8/16, Latin-1/CP1252, ASCII. excludes Shift_JIS, EUC-JP, GBK and Big5 (~700 KB in rg)"],
  ["-P scope", "unsupported PCRE2 syntax: recursion, subroutines ((?1), (?&name)), conditionals and verbs ((*SKIP), (*FAIL))"],
  ["--pre & niche flags", "unsupported: --pre, --pre-glob, --generate, --debug, --trace"],
  ["platforms", "macOS arm64, Linux x86_64 (v3 + baseline, glibc 2.34+) and arm64 (glibc 2.34+), Windows x86_64 (PE32+, 0 MinGW DLLs). excludes musl/Alpine and Intel macOS"],
]

/* The measurement and methodology caveats behind the numbers, kept apart from the tool's own limits. */
const BENCH_NOTES: [string, string][] = [
  ["repo-walk rss", "Linux kernel (97,292 files): 9.9–11.1 MB vs rg/ugrep 13.5–15.6 MB. M5 Max, bgrep 0.1.5 vs rg 16.0.0: repo and -z 4.97–8.58 MiB vs 6.56–9.66 MiB; --sort path 10.38 vs 5.94 MiB"],
  ["two units", "kernel: MB · M5: MiB"],
  ["output order", "timed unsorted; verified with --sort path"],
  ["binary row", "macOS arm64, stripped: bgrep 0.1.7 2.73 MB (2,728,080 B) vs ripgrep 16.0.0 4.569 MB (1.67× smaller). chart: 0.1.5 2.447 MB (1.87×). Homebrew rg: 6.589 MB unstripped, links libpcre2 and libiconv"],
  ["-P rows", "0.1.4 matches rg -P on 2,530 files. (\\w+) == \\1: 20.42 ms vs 809.85 ms. PCRE2 JIT leads without literals, e.g. (\\w+)\\s+\\1\\b. 45.6 MB: 0.1.2 -j 1. Linux: pre-0.1.0"],
  ["4 rivals", "0.1.0 vs git grep, fd, BSD grep. 0.1.1 vs ugrep: file output avoids automatic -q on /dev/null. -P: 45.6 MB, 1,132 backreference matches"],
  ["real traces", "row 1: 78/78 agent searches vs rg 16.0.0, predating 0.1.4. rows 2–6: Blood repo (2,530 files). Linux: 0.1.0 vs rg 14.1.0, 1.43× geomean, 27/30 faster, 30/30 identical"],
  ["public suite losses", "3 of 30: kernel \\w{5} (0.55×), Sherlock Holmes {10,100} (78.9 vs 4.4 ms), one tie (3.5 ms)"],
  ["build tab", "six M5 Max comparisons with an older Blood compiler"],
  ["cold cache", "untested. dense -n / --json reads twice"],
  ["binary vs ugrep", "stripped: Homebrew ugrep 7.8.5 1.01 MB plus shared libraries (PCRE2, compression, libc++). bgrep 0.1.7 2.73 MB includes Unicode 16.0, gzip/zstd and three regex engines; links only libSystem"],
]

/* The same job in Blood and in Rust. Each pane is an excerpt of the named file, trimmed to fit:
   `// …` marks lines left out, a line too long for the column is broken, never reworded, and a
   comment that starts `// ←` is this page's own (the rail says so). */
type CodeTab = "simd" | "fd" | "tests"
const CODE_TABS: [CodeTab, string][] = [["simd", "safe simd"], ["fd", "linear fd"], ["tests", "in-memory fs tests"]]

const CODE: Record<CodeTab, CodeView> = {
  simd: {
    tag: "byte-pair prefilter",
    panes: [
      {
        lang: "blood", name: "blood", file: "apps/bgrep/prefilter.blood", fact: "0 unsafe · 1 portable routine",
        code: `let vc1: simd<u8, 32> = std.simd.u8x32.splat(c1)
let vc2: simd<u8, 32> = std.simd.u8x32.splat(c2)
// … 128-byte unrolled loop omitted; the 32-byte tail follows
while starts - at >= 32 {
    let mut pm: u64 = ((std.simd.u8x32.load(a, at) == vc1)
                     & (std.simd.u8x32.load(b, at) == vc2)).bitmask().to_u64()
    while pm != 0 {
        let cand: u64 = from + at + pm.trailing_zeros()
        if lit_holds(data, cand, needle) { return cand }
        pm = pm & (pm - 1)
    }
    at = at + 32
}`,
      },
      {
        lang: "rust", name: "rust", file: "BurntSushi/memchr · src/arch/generic/packedpair.rs", fact: "+ 4 unsafe arch backends",
        code: `/// # Safety
///
/// It must be safe to do an unaligned read of size(V) bytes starting at
/// both (cur + self.index1) and (cur + self.index2). It must also be safe
/// to do unaligned loads on cur up to (end - needle.len()).
#[inline(always)]
unsafe fn find_in_chunk(
    // … &self, needle: &[u8], cur: *const u8, end: *const u8, mask
) -> Option<usize> {
    // …
    let chunk1 = V::load_unaligned(cur.add(index1));
    let chunk2 = V::load_unaligned(cur.add(index2));
    let eq1 = chunk1.cmpeq(self.v1);
    let eq2 = chunk2.cmpeq(self.v2);
    let mut offsets = eq1.and(eq2).movemask().and(mask);
    while offsets.has_non_zero() {
        // … compares the needle at each offset and returns the match
    }
    None
}`,
      },
    ],
    note: <>
      Blood proves <code>std.simd</code> loads stay in bounds. memchr selects an <code>unsafe</code> backend at runtime and documents the preconditions in <code className="tp-whole"># Safety</code>.
    </>,
  },
  fd: {
    tag: "descriptor ownership",
    panes: [
      {
        lang: "blood", name: "blood", file: "apps/bgrep/read.blood · bgrep_tests.blood", fact: "unconsumed fd: compile error",
        code: `linear enum Load {
    Binary { at: u64, stream: bool = false },
    Whole,
    Huge { fd: std.os.Fd, size: u64 },
    HugeBom { fd: std.os.Fd, size: u64, tc: Transcoder },
    Failed { code: i32 },
}
match move load {
    Load.Binary { at, .. } => LoadTag.Binary { at },
    Load.Whole => LoadTag.Whole,
    Load.Huge { fd, size: _ } => { std.os.close_quiet(move fd); LoadTag.Huge },
    Load.HugeBom { fd, .. } => { std.os.close_quiet(move fd); LoadTag.Huge },
    Load.Failed { code } => LoadTag.Failed { code },
}`,
      },
      {
        lang: "rust", name: "rust", file: "rust-lang/rust · library/std/src/os/fd/owned.rs", fact: "Drop closes the fd",
        code: `impl Drop for OwnedFd {
    #[inline]
    fn drop(&mut self) {
        unsafe {
            // Note that errors are ignored when closing a file descriptor. …
            #[cfg(not(target_os = "hermit"))]
            {
                // …
                let _ = libc::close(self.fd.as_inner());
            }
            // …
        }
    }
}`,
      },
    ],
    note: <>
      Rust closes <code>OwnedFd</code> via <code>Drop</code> unless skipped by <code>mem::forget</code>. Blood requires every path to consume a <code>linear</code> descriptor.
    </>,
  },
  tests: {
    tag: "walker tests",
    panes: [
      {
        lang: "blood", name: "blood", file: "apps/bgrep/bgrep_tests.blood", fact: "in-memory Fs · 0 temp dirs",
        code: `fn collect_files(root: str, opts: Options, gitignore: walk.GitIgnorePolicy,
                 mut out: std.Vec<str>) -> std.Option<str>
    needs { std.sys.Fs, std.sys.Env } {
    // … walks root with pkg/walk
}
test "walk skips per-dir exists/stat probes and preserves deterministic sorted order" {
    provide { WalkSpyFs, EmptyEnv } {
        let mut got: std.Vec<str> = std.Vec.new()
        assert collect_files("/r", Options.new(), walk.GitIgnorePolicy.RepoOnly, mut got)
            is std.Option.None
        assert got == ["/r/a/keep.txt", "/r/b/a.txt", "/r/b/sub/m.txt", "/r/b/z.txt"]
        assert std.sys.Fs.read_link("@counts")? == "5,1,0,3"
    }
}`,
      },
      {
        lang: "rust", name: "rust", file: "BurntSushi/ripgrep · crates/ignore/src/walk.rs", fact: "real files in a temp dir",
        code: `#[test]
fn gitignore() {
    let td = tmpdir();
    mkdirp(td.path().join(".git"));
    mkdirp(td.path().join("a"));
    wfile(td.path().join(".gitignore"), "foo");
    wfile(td.path().join("foo"), "");
    // … three more real files
    assert_paths(
        td.path(),
        &WalkBuilder::new(td.path()),
        &["bar", "a", "a/bar"],
    );
}`,
      },
    ],
    note: <>
      ripgrep uses <code>std::fs</code> on disk. bgrep tests use <code>provide</code> with <code>WalkSpyFs</code> and <code>EmptyEnv</code> for in-memory <code>Fs</code> tests.
    </>,
  },
}

export function BgrepPage() {
  return (
    <ToolShell>
      <ToolMasthead
        stamp="GREP"
        title="bgrep (Blood grep)"
        commands={INSTALLS}
        commandsLabel="Install with"
        lead={<>
          <code>ripgrep</code>-compatible search in Blood. <BloodStamp>zero unsafe</BloodStamp>, no C or PCRE2.
          <span className="bg-lead-2"> 1.15–1.99× <BloodStamp>faster</BloodStamp> than ripgrep 16 on repos (3.26× on <code>-z</code> .zst). 1.67× <BloodStamp>smaller</BloodStamp> binary. <BloodStamp>less ram</BloodStamp> on unsorted repo searches.</span>
        </>}
        facts={<>
          <p><span>v0.1.7</span><span>MIT</span><span>macOS · Linux · Windows</span><span><a className="bg-inline-link" href="#limits-binary-row" title="See the binary row note">2.73 MB stripped*</a></span></p>
          <p>
            <a href="/bgrep.md">bgrep.md <OutArrow /></a>
            <a href="/install-bgrep.sh">install-bgrep.sh <OutArrow /></a>
            <a href="/install-bgrep.ps1">install-bgrep.ps1 <OutArrow /></a>
            <a href="/changelog#bgrep">changelog</a>
            <a href="https://github.com/anomalyco/blood" target="_blank" rel="noopener">github <OutArrow /></a>
          </p>
        </>}
      />

      <Band
        id="bench"
        label="Benchmarks"
        first
        rail={<>
          <h2>search benchmarks</h2>
          <p>M5 Max (18 cores), warm medians. <code>vs rg 16</code>: bgrep 0.1.5, 2,530 files + 40 for <code>-z</code> · 45.6 MB at <code>-j 1</code> · <code>memory</code>: 97,292 Linux kernel files.</p>
          <div className="bp-rail-facts">
            <div><span>parity</span>bgrep 0.1.5 vs <code>ripgrep 16.0.0</code>: 10/10 + <code>-z</code> identical after sorting</div>
            <div><span>* binary</span>both stripped (<a className="bg-inline-link" href="#limits-binary-row">details</a>); see <a className="bg-inline-link" href="#limits-encodings-scripts">encodings</a></div>
          </div>
        </>}
      >
        <ToolChart tabs={BGREP_TABS} specs={BGREP} bloodName="bgrep" ariaLabel="bgrep against rivals (left and right arrows navigate)" />
      </Band>

      <Band
        id="verify"
        label="Verify on your own repo"
        rail={<>
          <h2>verify</h2>
          <p>pipe output. some tools stop early on <code>/dev/null</code>.</p>
          <p>compare sorted hashes before timing warm runs.</p>
        </>}
      >
        <VerifyBlock label="sh · repo root" script={VERIFY} />
      </Band>

      <Band
        id="ergonomics"
        label="Drop-in ergonomics and honest limits"
        rail={<>
          <h2>ripgrep compatibility</h2>
          <p>rg exit codes and <code>--json</code>. <code>BGREP_CONFIG_PATH</code> overrides <code>RIPGREP_CONFIG_PATH</code>; <code>--sort path</code> stabilizes order.</p>
        </>}
      >
        <WorksAndLimits works={WORKS} limits={LIMITS} notes={BENCH_NOTES} />
      </Band>

      <Band
        id="code"
        label="Blood beside Rust"
        explain
        rail={<>
          <h2>blood beside rust</h2>
          <p>bgrep, memchr, Rust std and ripgrep excerpts.</p>
          <p><code>// …</code> marks omitted lines.</p>
        </>}
      >
        <CodeDeck tabs={CODE_TABS} views={CODE} label="Blood and Rust, side by side" />
      </Band>

      <Band
        id="reorder"
        label="Sorted output from every core"
        explain
        rail={<>
          <h2>parallel sorting</h2>
          <p><code>--sort path</code> buffers out-of-order results in a bounded queue.</p>
          <p><code>rg --sort path</code> runs serially. <code>pkg/verify</code> checks for deadlocks and missing files.</p>
        </>}
      >
        <ReorderSim />
      </Band>

      <Band
        id="blood"
        label="Built in Blood"
        rail={<>
          <h2>100% blood</h2>
          <p>the walker and regex engine use 0 <code>unsafe</code> blocks.</p>
          <p>0 C files or external regex crates.</p>
        </>}
      >
        <div className="bp-why-grid">
          <div className="bp-why-col">
            <h3>search</h3>
            <WhyItem
              icon={<><rect x="2" y="3" width="12" height="10" /><path d="M5 6.5h6M5 9.5h3.5" /></>}
              title="SIMD prefilter · zero-copy Teddy"
              desc="rejects nonmatches before regex evaluation"
            />
            <WhyItem
              icon={<><path d="M2 5h8M2 8h12M2 11h9" /><polyline points="11 6 14 8 11 10" /></>}
              title="per-file parallel pread"
              desc="128–256 KiB line-aligned chunks"
            />
            <WhyItem
              icon={<><circle cx="8" cy="3.5" r="1.5" /><circle cx="4" cy="12" r="1.5" /><circle cx="12" cy="12" r="1.5" /><line x1="7" y1="5" x2="4.7" y2="10.5" /><line x1="9" y1="5" x2="11.3" y2="10.5" /></>}
              title="lock-free --sort none walk"
              desc="work stealing across directories"
            />
            <WhyItem
              icon={<><path d="M3 8h4l2-4 2 8 2-4h1" /></>}
              title="-P literal prefilter"
              desc="auto-possessification limits backtracking"
            />
          </div>
          <div className="bp-why-col">
            <h3>runtime</h3>
            <WhyItem
              icon={<><rect x="2" y="4" width="12" height="8" /><line x1="6" y1="4" x2="6" y2="12" /><line x1="10" y1="4" x2="10" y2="12" /></>}
              title="str & Vec · zero RC"
              desc="24-byte str (23 inline) · pooled 32-byte Bytes"
            />
            <WhyItem
              icon={<><line x1="2" y1="4" x2="14" y2="4" /><line x1="2" y1="8" x2="14" y2="8" /><line x1="2" y1="12" x2="14" y2="12" /></>}
              title="std.simd · 0 unsafe"
              desc="arm64 NEON, x86-64-v3 AVX2, wasm simd128"
            />
            <WhyItem
              icon={<><path d="M2 12V4h12v8" /><line x1="2" y1="12" x2="14" y2="12" /></>}
              title="nounwind · unwind tables"
              desc="0 B on macOS arm64 · rg ~406 KB macOS / 511 KB Linux"
            />
            <LinkedWhyItem
              icon={<><path d="M8 2l5 2v4c0 3-2 5-5 6-3-1-5-3-5-6V4l5-2z" /><path d="M5.5 8l1.7 1.7 3.3-3.4" /></>}
              title="profiling & verification"
            >
              {BGREP_LAUNCH ? (
                <><code>blood profile</code> (--prove/--alloc/--mca, Linux --sample) · <code>pkg/verify</code>{" "}</>
              ) : (
                <>
                  <a className="bg-inline-link" href="/tooling#progressive-optimization-loop">blood profile</a> (--prove/--alloc/--mca, Linux --sample) ·{" "}
                  <a className="bg-inline-link" href="/tooling#formal-verification-and-conformance">pkg/verify</a>{" "}
                </>
              )}
              for walk ordering
            </LinkedWhyItem>
          </div>
        </div>
        <ToolCta current="/bgrep" />
      </Band>

      <ReleaseNotesBand tool="bgrep" />
    </ToolShell>
  )
}