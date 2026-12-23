import { BAWK, BAWK_TABS } from "./bawkSpec"
import { BloodStamp } from "./bloodUi"
import { OutArrow } from "./sheet"
import {
  Band, type CodeView, CodeDeck, ReleaseNotesBand, ToolChart, ToolCta, ToolMasthead, ToolShell,
  VerifyBlock, WhyItem, WorksAndLimits,
} from "./ToolPrimitives"

const INSTALLS: Record<string, string> = {
  agent: "Read https://blood-lang.org/bawk.md, install bawk, and benchmark it against mawk",
  brew: "brew install anomalyco/tap/bawk",
  curl: "curl -fsSL https://blood-lang.org/install-bawk.sh | sh",
  windows: "irm https://blood-lang.org/install-bawk.ps1 | iex",
}

// The numbers charted here, and where each comes from, are in bawkSpec.ts (BAWK).

const VERIFY = `# 1 · same bytes out: one program, both engines, the hashes must match
bawk -F, '{ s += $3 } END { print s }' data.csv | shasum -a 256
mawk -F, '{ s += $3 } END { print s }' data.csv | shasum -a 256

# 2 · warm, piped timing (each engine streams the file itself)
hyperfine --warmup 3 \\
  'bawk -F, "{ s += \$3 } END { print s }" data.csv' \\
  'mawk -F, "{ s += \$3 } END { print s }" data.csv'`

const WORKS = [
  "-F fs", "-v name=value", "-f progfile ×N", "--", "--posix / POSIXLY_CORRECT", "-safe / --safe", "-h · -V",
  "pattern { action }", "BEGIN · END", "/a/, /b/ ranges", "next · nextfile · exit",
  "user functions", "array params by reference", "array[k] · SUBSEP · in", "delete array[k]", "delete array", "length(array)",
  "ARGV · ARGC mutation", "ENVIRON", "name=value operands",
  "getline · getline var", "getline < file", "cmd | getline", "print > file", "print | cmd", "close · fflush", "system()",
  "printf width · precision · *", "RS single byte · regex", "RS=\"\" paragraph mode", "FS single byte · regex · \" \"",
  "\$n = · NF = · \$0 rebuild", "UTF-8 · C/POSIX bytes", "RSTART · RLENGTH", "match · sub · gsub",
  "split · substr · index", "length · tolower · toupper", "sprintf · rand · srand", "exit status 2 on error",
]

const LIMITS: [string, string][] = [
  ["csv mode", "--csv requires One True AWK 2nd edition or gawk 5.3. bawk reports “unknown option”"],
  ["gnu extensions", "unsupported: RT, PROCINFO, asort, asorti, gensub, FPAT, BEGINFILE, ENDFILE. supports nextfile, fflush, delete array and length(array)"],
  ["corpus gaps", "500/512 GoAWK cases match expected output or One True AWK. 12 differences: 7 diagnostics, 2 field limits, 3 process statuses"],
  ["error wording", "negative indices or NF: one error. One True AWK warns first"],
  ["field cap", "field index limit: 1,048,576, as in One True AWK. GoAWK accepts larger indices. exit 2 on syntax, runtime or stdout errors, including EPIPE"],
  ["one core", "single-threaded. parallel filtering gained 8.2% but raised RSS from 3.2 to 12.1 MiB"],
  ["platforms", "macOS arm64, Linux x86_64 (v3 + baseline) and arm64, Windows x86_64. excludes musl/Alpine and Intel macOS."],
  ["-safe", "blocks output redirection, pipes and system(). input files and ENVIRON remain readable even with -safe"],
]

const BENCH_NOTES: [string, string][] = [
  ["two earlier losses", "before the register evaluator, mawk led stat_2 (0.28 vs 0.40 s) and mandelbrot (0.13 vs 0.20 s). final bawk: 0.172 and 0.165 s (18/18). mandelbrot varies most"],
  ["best rival only", "fastest matching SHA. frawk: float output differs on CSV, groupby, complex_sum and stat_2; Cranelift fails on Mandelbrot"],
  ["startup and rss", "system awk vs bawk: BEGIN 0.9 ms vs 1.4 ms, peak RSS 1.4 MiB vs 2.3 MiB"],
  ["inputs", "18 workloads: 220 MiB log, 57 MiB TSV. Linux: 1.132 GB, one pinned core. macOS: 269.7 MB log, 134.7 MB CSV, 54.8 MB TSV, 47.4 MB Apache logs"],
  ["rivals", "Linux: One True AWK 72e9b56, mawk 1.3.4 (20240123), gawk 5.2.1, GoAWK 1.32.0, frawk 0.4.8 (Cranelift). macOS: mawk 1.3.4 (20260302), gawk 5.4.2"],
  ["timing", "hash before timing; sort unordered output. median of three interleaved runs to /dev/null. sum loop: 20 runs"],
  ["widest gap", "gsub: bawk 0.106 s vs GoAWK 1.32.0 30.4 s (287×) and One True AWK 9.189 s (87×)"],
  ["binary", "stripped, default linkage. bawk 0.1.1: Linux x86_64 1,596,336 B; macOS arm64 1,357,504 B vs gawk 1,069,232 B, GoAWK 4,435,232 B, frawk 6,439,168 B"],
]

/* Three places in bawk's own source where the speed comes from. Each pane is an excerpt of the
   file it names, trimmed to fit: `// …` marks what was left out, a line too long for the column
   is broken, never reworded. */
type CodeTab = "plan" | "fields" | "ere"
const CODE_TABS: [CodeTab, string][] = [["plan", "one bytecode, many plans"], ["fields", "32 bytes a step"], ["ere", "its own lazy dfa"]]

const CODE: Record<CodeTab, CodeView> = {
  plan: {
    tag: "execution plans",
    panes: [{
      lang: "blood", name: "blood", file: "apps/bawk/fast.blood:107-134 · 308-309", fact: "output checked against VM",
      code: `fn build_fast_plan(prog: CompiledProgram, re_cache: RegexCache) -> FastPlan {
    // … first, an END-only program: two instructions, LoadVar(NR) then Print
    if !prog.has_rules || prog.range_count > 0 {
        return FastPlan.None
    }

    // 1. Check \`chunk_filter\` (\`/re/\` or \`!/re/\`)
    if prog.chunk_filter is .Some(wf) {
        return FastPlan.RegexFilter {
            regex_id: wf.regex_id,
            invert: wf.invert,
        }
    }

    let start: u64 = prog.rules_pc.to_u64();
    let end: u64 = start;
    while end < prog.code.len() && !(prog.code[end].op is Op.NextRec) {
        end += 1
    }
    // … WordFreq, GsubLiteral, PrintfFields and the FlatOps guard/sum/group projections follow
    FastPlan.None
}`,
    }],
    note: <>
      <code>build_fast_plan</code> recognizes counters (<code>END {"{ print NR }"}</code>), 256 KiB filters (<code>/re/</code>) and word counts (<code>{"{ for (i=1;i<=NF;i++) w[$i]++ }"}</code>). other programs use the VM.
    </>,
  },
  fields: {
    tag: "field boundaries",
    panes: [{
      lang: "blood", name: "blood", file: "apps/bawk/record.blood:594-619", fact: "0 unsafe · lazy scan",
      code: `/// 32-byte SIMD scan for the first \`' '\`, \`'\\t'\`, or \`'\\n'\` at or after \`from\` in \`rec\`.
@inline
@overflow(wrap)
priv fn find_awk_ws(rec: [u8], from: u64) -> u64 {
    let n: u64 = rec.len;
    let at: u64 = from;
    let vsp: simd<u8, 32> = std.simd.u8x32.splat(' ');
    let vtb: simd<u8, 32> = std.simd.u8x32.splat('\\t');
    let vnl: simd<u8, 32> = std.simd.u8x32.splat('\\n');
    while n - at >= 32 {
        let v: simd<u8, 32> = std.simd.u8x32.load(rec, at);
        let m: u32 = ((v == vsp) | (v == vtb) | (v == vnl)).bitmask();
        if m != 0 {
            return at + m.to_u64().trailing_zeros()
        }
        at += 32
    }
    while at < n {
        let b: u8 = rec[at];
        if b == ' ' || b == '\\t' || b == '\\n' {
            return at
        }
        at += 1
    }
    n
}`,
    }],
    note: <>
      <code>find_awk_ws</code> scans 32 bytes at a time up to <code>$n</code>. changes to fields or <code>NF</code> defer rebuilding <code>$0</code> until the next read.
    </>,
  },
  ere: {
    tag: "regex dispatch",
    panes: [{
      lang: "blood", name: "blood", file: "apps/bawk/ere.blood:1497-1534", fact: "literal, prefix, suffix, dfa, nfa",
      code: `/// Boolean match test (\`hay ~ re\`) with SIMD literal, \`<lit1>.*<lit2>\`, and lazy byte-DFA fast paths.
fn AwkRegex.is_match(re: AwkRegex, hay: [u8], mut scratch: NfaScratch) -> bool {
    match re.engine {
        .Empty => true,
        .Literal { needle } => {
            if needle.len() == 0 { return true }
            if needle.len() > hay.len { return false }
            std.bytes.find(hay, 0, hay.len, needle) < hay.len
        },
        .Prefix { needle } => hay.len >= needle.len() && std.bytes.eq(hay[0..needle.len()], needle),
        .Suffix { needle } => hay.len >= needle.len() && std.bytes.eq(hay[hay.len - needle.len()..hay.len], needle),
        .Exact { needle } => hay.len == needle.len() && std.bytes.eq(hay, needle),
        .Compiled { prefilter, nfa, anchored_start } => {
            match prefilter {
                // … .LitPair, .AltPair and .ReqLit answer or reject on literals first
                .None => (),
            }
            if !nfa.has_anchors && nfa.insts.len() <= 64
                && ((re.enc is Encoding.Single) || std.bytes.is_ascii(hay)) {
                let dfa_idx: u64 = scratch.get_or_init_dfa(nfa, re.raw, re.enc);
                if scratch.dfas[dfa_idx].is_match_bytes(nfa, hay) is .Some(ans) {
                    return ans
                }
            }
            nfa_find_in(nfa, anchored_start, hay, 0, 0, re.enc, mut scratch) is .Some(_)
        },
    }
}`,
    }],
    note: <>
      <code>^lit</code> and <code>lit$</code> use byte comparisons. bawk implements a lazy DFA and Thompson NFA independently of <code>pkg/regex</code>.
    </>,
  },
}

export function BawkPage() {
  return (
    <ToolShell>
      <ToolMasthead
        stamp="AWK"
        title="bawk (Blood AWK)"
        commands={INSTALLS}
        commandsLabel="Install with"
        lead={<>
          POSIX <code>awk</code> in Blood. <BloodStamp>zero unsafe</BloodStamp>, built-in regex.
          <span className="bg-lead-2"> <BloodStamp>fastest on 18 of 18</BloodStamp> SHA-verified workloads. 5.9× <BloodStamp>faster</BloodStamp> than mawk summing a 270 MB log, up to 87× faster than One True AWK on gsub.</span>
        </>}
        facts={<>
          <p><span>v0.1.1</span><span>MIT</span><span>macOS · Linux · Windows</span><span><a className="bg-inline-link" href="#limits-binary" title="See the binary size note">1.60 MB stripped linux x86-64*</a></span></p>
          <p><span>2,500/2,500 fuzz parity</span><span>246/246 one true awk</span><span>500/512 goawk corpus</span></p>
          <p>
            <a href="/bawk.md">bawk.md <OutArrow /></a>
            <a href="/install-bawk.sh">install-bawk.sh <OutArrow /></a>
            <a href="/install-bawk.ps1">install-bawk.ps1 <OutArrow /></a>
            <a href="/changelog#bawk">changelog</a>
            <a href="https://github.com/anomalyco/blood" target="_blank" rel="noopener">github <OutArrow /></a>
          </p>
        </>}
      />

      <Band
        id="bench"
        label="Benchmarks"
        first
        rail={<>
          <h2>18 workloads · five rivals</h2>
          <p>M5 (one thread): 220 MiB log, 57 MiB TSV · 1.13 GB: one pinned Zen 4 core.</p>
          <p>1.60 MB binary · 1 MiB slab and buffers add ~1 MiB RSS over mawk.</p>
          <div className="bp-rail-facts">
            <div className="bg-rivals"><span>rivals</span><i><code>one true awk 72e9b56</code></i><i><code>mawk 1.3.4</code></i><i><code>gawk 5.4.2</code></i><i><code>goawk 1.32.0</code></i><i><code>frawk 0.4.8</code></i></div>
            <div><span>parity</span>One True AWK: 2,500/2,500 fuzz cases, 246/246 scripts</div>
          </div>
        </>}
      >
        <ToolChart tabs={BAWK_TABS} specs={BAWK} bloodName="bawk" ariaLabel="bawk against mawk, gawk, One True AWK, GoAWK and frawk (left and right arrows navigate)" />
      </Band>

      <Band
        id="verify"
        label="Verify on your own data"
        rail={<>
          <h2>verify</h2>
          <p>compare <code>%.6g</code> output hashes.</p>
          <p>time warm runs.</p>
        </>}
      >
        <VerifyBlock label="sh · data.csv" script={VERIFY} />
      </Band>

      <Band
        id="ergonomics"
        label="Drop-in behavior and honest limits"
        rail={<>
          <h2>awk compatibility</h2>
          <p>POSIX 1003.1-2024 with One True AWK defaults. <code>-F</code>, <code>-v</code>, repeatable <code>-f</code>, <code>--posix</code>, <code>-safe</code>.</p>
        </>}
      >
        <WorksAndLimits works={WORKS} limits={LIMITS} notes={BENCH_NOTES} />
      </Band>

      <Band
        id="code"
        label="How it goes fast"
        explain
        rail={<>
          <h2>execution</h2>
          <p>regex filters (<code>~</code>) scan whole chunks.</p>
          <p><code>// …</code> marks omitted lines.</p>
        </>}
      >
        <CodeDeck tabs={CODE_TABS} views={CODE} label="How bawk does it" />
      </Band>

      <Band
        id="blood"
        label="Built in Blood"
        rail={<>
          <h2>100% blood</h2>
          <p>0 <code>unsafe</code>, 0 C, no FFI.</p>
          <p>links only the system C library.</p>
        </>}
      >
        <div className="bp-why-grid">
          <div className="bp-why-col">
            <h3>interpreter</h3>
            <WhyItem
              icon={<><path d="M2 4h12M2 8h8M2 12h5" /><polyline points="11 10 14 12 11 14" /></>}
              title="256 KiB chunks"
              desc="one pass for filters, gsub, counts and projections"
            />
            <WhyItem
              icon={<><rect x="2" y="3" width="12" height="10" /><path d="M5 6h2M9 6h2M5 9h2M9 9h2" /></>}
              title="register bytecode"
              desc="reusable f64 registers and fused branches"
            />
            <WhyItem
              icon={<><circle cx="8" cy="8" r="5.5" /><path d="M4.5 8h7M8 4.5v7" /><path d="M8 2.5v2M8 11.5v2" /></>}
              title="POSIX leftmost-longest"
              desc="SIMD literal filter, lazy byte DFA, Thompson NFA"
            />
            <WhyItem
              icon={<><path d="M3 8h4l2-4 2 8 2-4h1" /></>}
              title="lazy field splitting"
              desc="32-byte SIMD scan · rebuild $0 on read"
            />
          </div>
          <div className="bp-why-col">
            <h3>runtime</h3>
            <WhyItem
              icon={<><rect x="2" y="4" width="12" height="8" /><line x1="6" y1="4" x2="6" y2="12" /><line x1="10" y1="4" x2="10" y2="12" /></>}
              title="24-byte str and Bytes"
              desc="borrowed fields · 256 KiB stdout buffer"
            />
            <WhyItem
              icon={<><line x1="2" y1="4" x2="14" y2="4" /><line x1="2" y1="8" x2="14" y2="8" /><line x1="2" y1="12" x2="14" y2="12" /></>}
              title="std.simd"
              desc="arm64 NEON, x86-64-v3 AVX2, wasm simd128"
            />
            <WhyItem
              icon={<><path d="M8 2l5 2v4c0 3-2 5-5 6-3-1-5-3-5-6V4l5-2z" /><path d="M5.5 8l1.7 1.7 3.3-3.4" /></>}
              title="VM capabilities"
              desc="needs { std.sys.Fs, std.sys.Stdio } · in-memory tests"
            />
            <WhyItem
              icon={<><rect x="2" y="2" width="12" height="12" /><path d="M5 8h6M8 5v6" /></>}
              title="built-in routines"
              desc="ERE matching, number formatting and field splitting"
            />
          </div>
        </div>
        <ToolCta current="/bawk" />
      </Band>

      <ReleaseNotesBand tool="bawk" />
    </ToolShell>
  )
}
