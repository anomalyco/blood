import { BTOML, BTOML_TABS } from "./btomlSpec"
import { OutArrow } from "./sheet"
import { Band, type CodeView, CodeDeck, Defs, ToolChart, ToolMasthead, ToolShell, WorksAndLimits } from "./ToolPrimitives"

// Private draft. Not in LIVE_TOOLS and linked from nowhere. Numbers and their sources: btomlSpec.ts.

const RUN = {
  build: "blood build btoml.main -o btoml",
  get: "btoml --get package.4096.name big.lock",
}

type UseTab = "cli" | "lib"
const USE_TABS: [UseTab, string][] = [["cli", "btoml cli"], ["lib", "pkg/toml library"]]
const USE: Record<UseTab, CodeView> = {
  cli: {
    tag: "check · get · json",
    panes: [{
      lang: "sh", name: "sh", file: "btoml", fact: "exit 0 · 1 missing · 2 malformed",
      code: `# exit 0 when valid, 2 when not
btoml --check Cargo.lock && echo valid

# one value; the rest of the file is still validated
btoml --get package.4096.name big.lock

# the whole document as compact JSON
btoml Cargo.lock > lock.json`,
    }],
    note: <>
      <code>--get</code> checks the whole file before it prints anything, so a malformed value after the selected key
      still exits 2 with nothing on stdout. errors carry a line, a column and a byte offset.
    </>,
  },
  lib: {
    tag: "parse · query",
    panes: [{
      lang: "blood", name: "blood", file: "pkg/toml/README.md", fact: "caps: []",
      code: `let doc = toml.parse("title = 'build'\\n[[job]]\\nsteps = ['test', 'ship']")?
let title = doc.get_str("title") ?? "untitled"
let step = toml.TomlValue.query(move doc, "job.0.steps.1")?
if step is .Some(v) { assert toml.encode(v, false) == "\\"ship\\"" }`,
    }],
    note: <>
      <code>toml.check</code> and <code>toml.check_bytes</code> validate without keeping values. the package is granted no
      capabilities, so it cannot read files or the clock. none of the times on this page call the library directly.
    </>,
  },
}

const WORKS = [
  "TOML 1.0.0", "btoml [FILE]", "FILE, - or stdin", "--check", "--get PATH", "--tagged", "exit 0 · 1 · 2",
  "toml.parse", "toml.parse_bytes", "toml.check", "toml.check_bytes", "TomlValue.query",
]

const LIMITS: [string, string][] = [
  ["toml 1.1", "TOML 1.1 additions are refused, as TOML 1.0 requires: omitted seconds, newlines or trailing commas in inline tables, and \\xXX byte escapes. current toml 1.2.3, toml_edit and toml++ 3.5.1 accept them"],
  ["executable size", "601,344 bytes stripped, 3.4× the dynamically linked toml++ (174,400) and larger than toml 1.2.3 (529,152). a build of the same command-line parser with no TOML code in it is already 247,616 bytes"],
  ["start-up", "0.762 ms on a 4-byte file against 0.745 ms for toml 1.2.3: a narrow loss"],
  ["small-file memory", "on pandas' 23 KB pyproject.toml, JSON output peaked at 2,612 KiB, 16 KiB above the lowest rival (initial run)"],
  ["writes json", "it writes JSON, not TOML, and does not keep comments or layout"],
  ["--get memory", "a selected inline table, or an element of an array written with =, can still be built in full before the lookup returns"],
  ["library", "pkg/toml was not timed on its own. every number here is a whole btoml process"],
  ["platforms", "timed on Linux x86-64 only. Windows was checked as far as 43 of 43 compiled COFF objects, not linked or run. no macOS or arm64 timings"],
]

const NOTES: [string, string][] = [
  ["two runs", "the chart is the independent re-run. the author's initial run (7 rounds) measured 28.865 / 50.258 / 28.563 ms on the lockfile against 150.680 / 260.573 / 150.126 for static toml++. neither has been repeated on release binaries"],
  ["conformance", "717 of 717 official toml-test cases for TOML 1.0: 208 valid documents decoded to the expected values and 509 invalid ones refused. a further 1,022 checks against Python 3.12's tomllib (1,009 generated documents, date and time probes, representation limits and depth) found no differences"],
  ["late errors", "20 probes in the author's run and 371 in the review place a malformed value after the selected key. every one exited 2 with an empty stdout"],
  ["rival conformance", "on the same 717 cases: toml 1.2.3 and toml++ 3.5.1 708, because they accept TOML 1.1 syntax; toml 0.8.23 and toml++ 3.4.0 717; Taplo 0.10.0 708; Dasel 3.12.1 598"],
  ["taplo", "Taplo 0.10.0 took 67,150.845 ms to validate the lockfile in one sample and is left off the chart"],
  ["lto build", "a separate whole-program link of the same source is 440,816 bytes and led every wall-time and memory row in the author's run. it is an experiment, not the release build"],
]

const METHOD: [string, string][] = [
  ["machine", "Linux x86-64 KVM guest, 8 vCPUs, AMD EPYC 9554P"],
  ["timing", "posix_spawn to wait4 on a monotonic clock: the whole process, including reading the file and writing JSON to /dev/null. randomized interleaved rounds: 9 on the lockfile, 25 on Cargo.lock, 31 for start-up. every command had to exit 0"],
  ["memory", "peak RSS, the median of three /usr/bin/time -f %M runs"],
  ["inputs", "Cargo.lock from the Rust repository (151,584 bytes, 629 packages), and a lockfile made of its header once and its package section 84 times (12,724,424 bytes, 52,836 packages). queries: package.100.name and package.4096.name"],
  ["toml++", "3.5.1 single header, GCC 13.3.0, -O3 -march=x86-64-v3. static adds -static-libstdc++ -static-libgcc and keeps dynamic libc"],
  ["rust toml", "toml 1.2.3, toml::from_str into toml::Value, rustc 1.100.0, x86-64-v3, fat LTO, one codegen unit, panic=abort"],
  ["harnesses", "each rival is a minimal program that parses the whole document and writes JSON through a 64 KiB buffer. none implements btoml's help, completions or tagged output"],
  ["output", "every tool's output was checked against Python 3.12's tomllib"],
  ["status", "measured on the patch before it merged. to be re-run on the release binaries before publication"],
]

export function BtomlPage() {
  return (
    <ToolShell>
      <ToolMasthead
        stamp="TOML"
        title="btoml (Blood TOML)"
        commands={RUN}
        commandsLabel="Build and run"
        lead={<>
          <code>btoml</code> reads TOML 1.0 and writes JSON, checks a file, or prints one value from it.
          <span className="bg-lead-2"> on a 12,724,424-byte lockfile the command validated in 29.876 ms, wrote JSON in 49.383 ms and answered <code>--get</code> in 29.898 ms. static <code>toml++ 3.5.1</code> took 156.755, 264.330 and 152.467 ms. these are whole-process CLI times; the <code>pkg/toml</code> library under it was not timed on its own.</span>
        </>}
        facts={<>
          <p><span>draft, not released</span><span>717/717 toml-test 1.0</span><span>linux x86-64 timings</span></p>
          <p><a href="https://github.com/anomalyco/blood" target="_blank" rel="noopener">github <OutArrow /></a></p>
        </>}
      />

      <Band
        id="use"
        label="Run it"
        first
        explain
        rail={<>
          <h2>run it</h2>
          <p>build from a checkout of the repository, then point it at a file or standard input.</p>
          <p>the library pane is the package's own example.</p>
        </>}
      >
        <CodeDeck tabs={USE_TABS} views={USE} label="btoml and pkg/toml" />
      </Band>

      <Band
        id="bench"
        label="Benchmarks"
        rail={<>
          <h2>against toml++ and rust toml</h2>
          <p>whole-process wall time and peak memory from an independent re-run before release. lower is better; a hatched bar is a loss.</p>
          <div className="bp-rail-facts">
            <div className="bg-rivals"><span>rivals</span><i><code>toml++ 3.5.1</code></i><i><code>toml 1.2.3</code></i></div>
            <div><span>conformance</span>717 of 717 official TOML 1.0 cases</div>
          </div>
        </>}
      >
        <ToolChart tabs={BTOML_TABS} specs={BTOML} bloodName="btoml" ariaLabel="btoml against toml++ and Rust toml (left and right arrows navigate)" />
      </Band>

      <Band
        id="limits"
        label="What it does and its limits"
        rail={<>
          <h2>limits and losses</h2>
          <p>it is larger on disk than both rivals and starts about as fast as Rust toml.</p>
        </>}
      >
        <WorksAndLimits works={WORKS} limits={LIMITS} notes={NOTES} />
      </Band>

      <Band
        id="method"
        label="Method"
        rail={<>
          <h2>method</h2>
          <p>the timing harness is not published with this draft.</p>
        </>}
      >
        <Defs items={METHOD} />
      </Band>
    </ToolShell>
  )
}