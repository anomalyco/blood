import { BZSTD, BZSTD_TABS } from "./bzstdSpec"
import { OutArrow } from "./sheet"
import { Band, type CodeView, CodeDeck, Defs, ToolChart, ToolMasthead, ToolShell, WorksAndLimits } from "./ToolPrimitives"

// Private draft. Not in LIVE_TOOLS and linked from nowhere. Numbers and their sources: bzstdSpec.ts.

const RUN = {
  build: "blood build bzstd.main -o bzstd",
  compress: "bzstd -19 -T4 -k events.log",
}

type UseTab = "cli" | "interop"
const USE_TABS: [UseTab, string][] = [["cli", "bzstd cli"], ["interop", "with zstd"]]
const USE: Record<UseTab, CodeView> = {
  cli: {
    tag: "compress · decompress · verify · list",
    panes: [{
      lang: "sh", name: "sh", file: "apps/bzstd/README.md", fact: "one frame per input",
      code: `bzstd -k events.log                    # writes events.log.zst, keeps the source
bzstd -t events.log.zst                # decode and verify without writing
bzstd -lv events.log.zst               # headers and checksum metadata
bzstd -f -o joined.zst a.log b.log
bzstd -d --rm -o joined.log joined.zst`,
    }],
    note: <>
      outputs go to a temporary sibling file and are published only after a successful flush and close. <code>--rm</code>{" "}
      syncs the output directory and rechecks the input before deleting it.
    </>,
  },
  interop: {
    tag: "frames either way",
    panes: [{
      lang: "sh", name: "sh", file: "apps/bzstd/README.md", fact: "2,376 interop checks",
      code: `bzstd -3T4c events.log | zstd -tq
zstd -19c events.log | bzstd -dc > restored.log`,
    }],
    note: <>
      every frame either tool writes, the other decodes. the encoder and matcher live in <code>apps/bzstd</code>; the decoder is{" "}
      <code>std.compress.zstd</code>. neither was timed in process: every number on this page is a whole command.
    </>,
  },
}

const WORKS = [
  "-1 … -19", "--fast[=N]", "-T N / -T0", "-c", "-o FILE", "-k / --rm", "-f", "-d", "-t", "-l / -lv", "FILE or -",
  "concatenated frames", "skippable frames", "--no-check", "--no-content-size", "bzcat · zstdcat · unzstd",
]

const LIMITS: [string, string][] = [
  ["fast levels", "in the initial run -1 and -3 compressed at 0.536× to 0.876× of zstd 1.5.5's rate. the one exception, -3 -T1 on text, measured 1.003× over three rounds and 0.799× over eleven"],
  ["decompression", "slower: 752.48 against 990.39 MiB/s on the 192 MiB pipe, and 0.726× on the binary file over 11 rounds. all four -t medians trail zstd"],
  ["-19 frames", "1.67% to 2.72% larger than zstd's at -19. the parser leaves more literals than zstd's"],
  ["-19 -T4 memory", "on the three 55 MiB files, -19 -T4 peaked higher than zstd (338,984 against 237,068 KiB on text). each lane can hold 64 MiB of tree links"],
  ["a counter-example", "on a separate macOS archive, -3 -T4 wrote 14.91 MB where stock zstd 1.5.7 wrote 14.33 MB. all six round trips there were exact; that check recorded no times"],
  ["other memory", "decompress, verify, list and start-up use more memory than zstd (for example 7,724 against 6,524 KiB decoding the pipe)"],
  ["windows", "-d and -t refuse a frame that declares more than a 128 MiB window. -l still lists it"],
  ["scope", "no dictionaries, no --ultra, no other compression formats"],
  ["platforms", "timed on Linux x86-64. Windows was checked as far as 74 of 74 compiled COFF objects, not linked or run"],
]

const NOTES: [string, string][] = [
  ["two runs", "-19 and streaming memory are the independent re-run, whose frame sizes match the initial run byte for byte. the initial run measured -19 at 1.36× to 2.36×; the re-run at 1.35× to 2.25×"],
  ["frame sizes", "at -1 bzstd's frames were 1.355% to 4.035% smaller than zstd's on the three files and the pipe, and at -3 0.045% to 1.849% smaller. the narrowest margin is 5,955 bytes on 55 MiB of text"],
  ["192 mib frames", "-1: 56,577,592 against 58,005,851 bytes. -3: 49,523,441 against 49,690,850. -19: 39,373,401 against 38,535,149"],
  ["interop", "2,376 checks: 592 valid frames from both encoders through both decoders, compared with cmp, plus damaged and truncated checksums refused by both. 176 more boundary checks, and -T1 and -T4 output byte-identical"],
  ["-19 pipe", "the 192 MiB rows at -19 are single observations"],
  ["listing", "zstd 1.5.5 refuses -l on standard input; bzstd lists the frame. only regular-file -l was timed, where bzstd's medians were lower"],
]

const METHOD: [string, string][] = [
  ["machine", "Linux 6.12 x86-64 KVM guest, 8 vCPUs, AMD EPYC 9554P"],
  ["rival", "the distribution's stock zstd 1.5.5 command, 64-bit, not linked to a separate libzstd"],
  ["inputs", "55 MiB each of documentation and man pages (text), C headers (source) and ELF binaries (binary), plus the first 192 MiB of text, source, binary and text again through a pipe from cat"],
  ["timing", "the two programs alternate in pairs. every compression uses -q -c with checksums on and writes a real output file. rates are MiB of original input per second of wall time around fork, exec and wait, I/O included. three pairs a cell, eleven for the two confirmation rows"],
  ["memory", "the highest peak RSS from /usr/bin/time -f %M, excluding the cat that feeds the pipe"],
  ["checks", "each encoder's stream was validated by both testers and decoded by both decoders to the original bytes; every repeat was compared to that stream"],
  ["status", "measured on the patch before it merged. to be re-run on the release binaries before publication"],
]

export function BzstdPage() {
  return (
    <ToolShell>
      <ToolMasthead
        title="bzstd (Blood zstd)"
        commands={RUN}
        commandsLabel="Build and run"
        lead={<>
          <code>bzstd</code> compresses, decompresses, verifies and lists Zstandard frames, and its frames and <code>zstd</code>'s decode in either tool.
          <span className="bg-lead-2"> at <code>-19</code> it compressed 1.35× to 2.25× faster than <code>zstd 1.5.5</code>, and its frames came out 1.67% to 2.72% larger. compressing 192 MiB through a pipe, its peak memory was 30.5% to 76.5% lower. at <code>-1</code> and <code>-3</code>, and when decompressing, it is slower. these are whole-command CLI numbers.</span>
        </>}
        facts={<>
          <p><span>draft, not released</span><span>2,376 interop checks</span><span>linux x86-64 timings</span></p>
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
          <p>build from a checkout of the repository. without a file, or with <code>-</code>, it reads standard input.</p>
        </>}
      >
        <CodeDeck tabs={USE_TABS} views={USE} label="bzstd and zstd" />
      </Band>

      <Band
        id="bench"
        label="Benchmarks"
        rail={<>
          <h2>against zstd 1.5.5</h2>
          <p>speed and size side by side: each -19 row names how much larger the frame came out. a hatched bar is a loss.</p>
          <div className="bp-rail-facts">
            <div><span>-19</span>1.35× to 2.25× faster, frames 1.67% to 2.72% larger</div>
            <div><span>-1, -3</span>frames smaller on all 16 rows, compression slower</div>
            <div><span>decode</span>slower</div>
          </div>
        </>}
      >
        <ToolChart tabs={BZSTD_TABS} specs={BZSTD} bloodName="bzstd" ariaLabel="bzstd against zstd (left and right arrows navigate)" />
      </Band>

      <Band
        id="limits"
        label="What it does and its limits"
        rail={<>
          <h2>limits and losses</h2>
          <p>zstd is faster at the fast levels and at decompression, and smaller at -19.</p>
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