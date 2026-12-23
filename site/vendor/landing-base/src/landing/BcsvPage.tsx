import { BCSV, BCSV_TABS } from "./bcsvSpec"
import { OutArrow } from "./sheet"
import { Band, type CodeView, CodeDeck, Defs, ToolChart, ToolMasthead, ToolShell, WorksAndLimits } from "./ToolPrimitives"

// Private draft. Not in LIVE_TOOLS and linked from nowhere. Numbers and their sources: bcsvSpec.ts.

const RUN = {
  build: "blood build bcsv.main -o bcsv",
  select: "bcsv select 1,500,1000 wide.csv",
}

type UseTab = "cli" | "lib"
const USE_TABS: [UseTab, string][] = [["cli", "bcsv cli"], ["lib", "pkg/csv library"]]
const USE: Record<UseTab, CodeView> = {
  cli: {
    tag: "one streaming pass each",
    panes: [{
      lang: "sh", name: "sh", file: "bcsv", fact: "FILE or stdin",
      code: `# three columns out of a thousand
bcsv select 1,500,1000 wide.csv

# rows and width; --jobs splits a regular file across workers
bcsv --jobs 8 count orders.csv

# count, sum, min, max, mean and population stddev of a column
bcsv stats amount orders.csv

# every record as a JSON line
bcsv to-json orders.csv`,
    }],
    note: <>
      <code>--jobs</code> applies to <code>count</code> and <code>stats</code> on a regular file. if any worker's range fails to
      end on a record boundary, bcsv discards the partial results and finishes serially, so errors keep their serial location.
    </>,
  },
  lib: {
    tag: "one record at a time",
    panes: [{
      lang: "blood", name: "blood", file: "pkg/csv/README.md", fact: "caps: []",
      code: `let opts = csv.Options.rfc4180()
let cur = csv.Cursor.new(csv.bom_len(data), 1)
let rec = csv.OwnedRecord.new()
let out = std.bytes.Bytes.new()
while cur.next_record(data, opts, mut rec)? is .Some(row) {
    if row.fields >= 2 { csv.write_record(mut out, rec, csv.Options.tsv()) }
}`,
    }],
    note: <>
      the package's own example: an <code>OwnedRecord</code> reuses one buffer and a table of offsets. the package is granted no
      capabilities. none of the times on this page call the library directly.
    </>,
  },
}

const WORKS = [
  "count", "headers", "select 1,3", "select name,price", "filter COL OP VAL", "stats COL", "slice --start N --len M",
  "to-tsv", "to-json", "dump", "--jobs N (count, stats)", "-d / --delimiter", "--tsv", "--no-headers", "--strict", "FILE or stdin",
]

const LIMITS: [string, string][] = [
  ["pending re-run", "these numbers predate fixes for the seed build and blank headers. they are to be re-measured on the release candidate, with checks for quoted newlines, split reads, and parallel against serial output"],
  ["parallel count", "on eight CPUs a purpose-built Rust counter was faster on plain CSV: 6.49 against 7.23 ms, and 4.90 against 5.34 ms on the wide file. the ranges of those two overlap"],
  ["start-up", "counting a one-row file from a cold cache took 1.493 ms against 1.309 ms for the Rust csv harness on one CPU, and 1.914 against 1.623 on eight"],
  ["memory", "bcsv peaked at 2,664 to 3,508 KiB on the large files; the Rust csv harness at 2,128 to 2,444 KiB"],
  ["size", "1,114,840 bytes, 2.77× the Rust csv harness (402,312 bytes)"],
  ["indexes", "bcsv keeps no index. with a prebuilt index xsv counted the normal file in 2.63 ms after a 198.1 ms build, so it overtakes bcsv from the seventh count of an unchanged file"],
  ["stats", "binary64 arithmetic: large sums can overflow, and eight workers change the last digits of the mean and standard deviation"],
  ["library", "pkg/csv was not timed on its own. every number here is a whole bcsv process"],
  ["platforms", "timed on Linux x86-64 only. Windows was checked as far as 118 of 118 compiled COFF objects, not linked or run. no arm64 timings"],
]

const NOTES: [string, string][] = [
  ["two runs", "the wide-select tab is the independent re-run (35.68 ms on one CPU). the author's initial run measured 26.26 ms against qsvlite's 158.8 and xsv's 155.2. the other tabs are that initial run"],
  ["output", "select, filter and to-json output had the same length and SHA-256 as the Rust csv harness and as a separate Python reader and JSON encoder, 620,906,290 bytes in all across eight operations"],
  ["quoted filter", "the one serial case that slowed against the previous bcsv: quoted filtering on eight CPUs went from 94.18 to 102.8 ms, with overlapping ranges. it still beat every rival"],
  ["what counts as a rival", "packaged CLIs: xsv 0.13.0, qsv and qsvlite 30.0.0, qsv's Polars SQL (sqlp) and csvtk 0.39.0. the Rust programs are harnesses written for this comparison, not tools you can install"],
]

const METHOD: [string, string][] = [
  ["machine", "Ubuntu 24.04 KVM guest, AMD EPYC 9554P, 8 vCPUs, inputs and binaries on tmpfs"],
  ["cpus", "process affinity to CPU 2 alone for 1 cpu, CPUs 0 to 7 for 8 cpus. thread counts for every tool set through its own option or environment variable"],
  ["timing", "a fresh process per sample from Popen to exit on a monotonic clock, stdout to /dev/null, tools shuffled within each round. initial run: 15 rounds for counts, 3 for transforms; re-run: 5 to 15 trials a case"],
  ["memory", "peak RSS from a separate run under /usr/bin/time that also checks the output"],
  ["inputs", "generated with a fixed seed: normal (125,941,627 bytes, 8 columns), quoted with embedded newlines (123,644,654), wide with 1,000 columns (106,005,924) and numeric (115,158,267)"],
  ["rust harness", "csv 1.4.0 and memchr 2.8.4, rustc 1.100.1, target-cpu native, fat LTO, one codegen unit, panic=abort, 64 KiB buffers"],
  ["status", "measured on the patch before it merged. to be re-run on the release binaries before publication"],
]

export function BcsvPage() {
  return (
    <ToolShell>
      <ToolMasthead
        stamp="CSV"
        title="bcsv (Blood CSV)"
        commands={RUN}
        commandsLabel="Build and run"
        lead={<>
          <code>bcsv</code> counts, selects, filters, summarizes and converts CSV in one streaming pass.
          <span className="bg-lead-2"> on one CPU, <code>bcsv select 1,500,1000</code> on a 1,000-column file took 35.68 ms against 162.19 ms for <code>qsvlite</code>, with identical output. these are whole-process CLI times; the <code>pkg/csv</code> library under it was not timed on its own.</span>
        </>}
        facts={<>
          <p><span>draft, not released</span><span>re-run pending</span><span>linux x86-64 timings</span></p>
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
          <p>build from a checkout of the repository. every command reads a file or standard input.</p>
          <p>the library pane is the package's own example.</p>
        </>}
      >
        <CodeDeck tabs={USE_TABS} views={USE} label="bcsv and pkg/csv" />
      </Band>

      <Band
        id="bench"
        label="Benchmarks"
        rail={<>
          <h2>against packaged csv tools</h2>
          <p>whole-process wall time and peak memory, with every output checked by length and SHA-256. lower is better; a hatched bar is a loss.</p>
          <div className="bp-rail-facts">
            <div className="bg-rivals"><span>rivals</span><i><code>qsvlite</code></i><i><code>qsv</code></i><i><code>xsv</code></i><i><code>csvtk</code></i></div>
            <div><span>controls</span>two Rust harnesses built for this test, on the csv and memchr crates</div>
          </div>
        </>}
      >
        <ToolChart tabs={BCSV_TABS} specs={BCSV} bloodName="bcsv" ariaLabel="bcsv against qsv, qsvlite, xsv and Rust csv (left and right arrows navigate)" />
      </Band>

      <Band
        id="limits"
        label="What it does and its limits"
        rail={<>
          <h2>limits and losses</h2>
          <p>a re-run on the release candidate is pending. purpose-built Rust counters and xsv with an index win the cases listed.</p>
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