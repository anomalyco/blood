import { BDIFF, BDIFF_TABS } from "./benchSpecs"
import { BloodStamp } from "./bloodUi"
import { OutArrow } from "./sheet"
import { TECHNIQUES } from "./toolExcerpts"
import {
  Band, type CodeView, CodeDeck, ToolChart, ToolCta, ToolMasthead, ToolShell, VerifyBlock, WorksAndLimits, techPane,
} from "./ToolPrimitives"

const BUILD = {
  cli: "blood build bdiff.main -o bdiff",
  wasm32: "blood build pkg/diff --cdylib --target wasm32-unknown-unknown -o libblood_diff.wasm",
  "c11 .so": "blood build pkg/diff --cdylib -o libblood_diff.so --emit-header blood_diff.h",
}

// The numbers charted here, and where each comes from, are in benchSpecs.ts (BDIFF).

/* How the library is that fast and still jsdiff's bytes. Each pane is the named lines of the
   named file, trimmed as toolExcerpts.ts says. */
type HowTab = "budget" | "swar" | "abi"
const HOW_TABS: [HowTab, string][] = [["budget", "jsdiff's bytes, bounded"], ["swar", "8 bytes a load"], ["abi", "slices over a c abi"]]
const HOW: Record<HowTab, CodeView> = {
  budget: {
    tag: "exact, until it is not worth it",
    panes: [techPane(TECHNIQUES.diffBudget, "225/227 byte-identical")],
    note: <>
      <code>pkg/diff</code> runs jsdiff's own search, tie-break for tie-break, so its hunks come out byte for byte.
      two constants bound it: 4,096 edit levels and 8 million diagonal visits. past either, <code>exact</code> is
      false and a bounded patience–Myers diff answers instead: still a patch that applies, with different
      tie-breaks. jsdiff has no such cap, which is the 2.3 s row, and the 2 of 227 that are not byte-identical.
    </>,
  },
  swar: {
    tag: "the fuzzy matcher's ascii test",
    panes: [techPane(TECHNIQUES.diffSwar, "0 unsafe · 0 intrinsics")],
    note: <>
      <code>edit.ts</code>'s typographic folding only matters where a byte is not ASCII, so the matcher tests eight
      bytes a load. <code>has_byte</code> is the has-zero-byte word trick, and its comment says why it
      calls <code>wrapping_sub</code>: Blood's <code>-</code> is checked, and this subtraction is meant to wrap. a
      last partial word is read as the final eight bytes of the range, over bytes already tested, so there is no
      byte-at-a-time tail.
    </>,
  },
  abi: {
    tag: "six @export functions",
    panes: [techPane(TECHNIQUES.diffAbi, "0 imports as wasm32")],
    note: <>
      every exported function takes slices and one <code>mut</code> out buffer, and returns the length it wanted
      to write: a short buffer is filled and the full length still comes back, so a caller can size a second call.
      a <code>[u8]</code> crosses the C ABI as a pointer and a length. there is no handle, no callback and nothing
      for the caller to free, and the wasm32 build of the same six functions imports nothing.
    </>,
  },
}

const VERIFY = `# 1 · a patch that rebuilds the file, byte for byte
bdiff -u old.txt new.txt > change.patch
bdiff --apply -o rebuilt.txt change.patch old.txt && cmp rebuilt.txt new.txt

# 2 · the same check with GNU diff and patch
diff -u old.txt new.txt | patch -o - old.txt | cmp - new.txt`

const WORKS = [
  "bdiff [-u] A B", "-U N", "--label A --label B", "-q / --brief", "-s", "--stat", "--color=WHEN", "-a / --text",
  "--apply PATCH BASE", "--apply --check", "-o OUT", "exit 0 · 1 · 2",
  "blood_diff_unified", "blood_diff_patch", "blood_diff_lines", "blood_edit_find", "blood_edit_replace", "blood_diff_abi_version",
]

const LIMITS: [string, string][] = [
  ["exact up to a bound", "byte-identical to diff@8.0.4 up to 4,096 edit levels and 8 million diagonal visits. past that, roughly a thousand changed lines a side, the patch still applies and round-trips, but its tie-breaks differ: 2 of the 227 cases"],
  ["byte offsets", "match spans are byte offsets. edit.ts reports UTF-16 code units; a JavaScript caller converts with one Buffer.byteLength"],
  ["not ported", "edit.ts's miss hint stays with the caller (line-ending-only edits, bare CR, and headerless formatPatch are now built in)"],
  ["line diffs only", "no word or character diff, and the CLI compares two files, not directories"],
]

const BENCH_NOTES: [string, string][] = [
  ["the 70× row", "it is the bounded fallback at work, and it buys its speed with the byte-identical property: jsdiff takes 2.3 s with no work cap; pkg/diff stops the exact search after 8 million diagonal visits and writes a valid patch with a different tie-break"],
  ["gnu diff on repetitive input", "the cli tab's losses: GNU's Myers is about 1.15× faster on both synthetic pairs (7.65 vs 8.80 ms, 3.76 vs 4.15 ms), and level on the two mid-sized real commits. under about 2 ms every tool is mostly start-up"],
  ["imara-diff", "on the 437-line commit imara's histogram is ahead: 0.78 vs 1.07 ms. on the two synthetic pairs bdiff is 2.2–4.2× faster than git and imara-diff"],
  ["wasm vs native", "the module is about 30% behind the .so on the large cases and 1.7× behind on the fuzzy hit"],
  ["wasm size", "122,253 B raw and 46,388 B gzipped (119.4 and 45.3 KiB), over the 100 / 40 KiB the design set out to hit: a freestanding image carries its own allocator and trap paths. nothing was run through wasm-opt"],
  ["binary size", "GNU diff is 169,296 B against bdiff's 324,672"],
  ["one machine", "one Linux x86-64 server under Bun 1.4.5; no arm64 or browser-engine numbers are published"],
]

export function BdiffPage() {
  return (
    <ToolShell>
      <ToolMasthead
        stamp="DIFF"
        title="bdiff (Blood diff)"
        commands={BUILD}
        commandsLabel="Build"
        lead={<>
          a unified diff and patch command, and <code>pkg/diff</code> under it as a wasm32 module and a C11 shared library, in pure safe Blood — <BloodStamp>zero unsafe</BloodStamp>, <code>caps: []</code>.
          <span className="bg-lead-2"> <BloodStamp>6–70× faster</BloodStamp> than <code>jsdiff</code> natively and 3.5–50× as wasm, with 225 of 227 patches byte-identical.</span>
        </>}
        facts={<>
          <p><span>122,253 B wasm32 (46,388 B gzip -9 · 0 imports)</span><span>137,400 B stripped .so</span></p>
          <p><span>0 unsafe</span><span>caps: []</span><span>3,003 lines of Blood</span><span>99/99 tests under allocator poison</span></p>
          <p>
            <a href="/performance#tools">all cli tools <OutArrow /></a>
            <a href="https://github.com/anomalyco/blood" target="_blank" rel="noopener">github <OutArrow /></a>
          </p>
        </>}
      />

      <Band
        id="bench"
        label="Benchmarks"
        first
        rail={<>
          <h2>jsdiff's patches, 6–70× sooner</h2>
          <p>an AMD EPYC 9554P, Linux x86-64, Bun 1.4.5. the rival is what a JavaScript agent harness runs today: <code>diff@8.0.4</code>'s <code>fileDiff</code>, and the fuzzy <code>matchView</code> from OpenCode's <code>edit.ts</code>. same process, same bytes, the median of 10 samples of ABBA rounds, garbage collected outside each sample.</p>
          <div className="bp-rail-facts">
            <div><span>parity</span>225 of 227 patches byte-identical to <code>diff@8.0.4</code>; 227 of 227 round-trip through jsdiff's own <code>applyPatch</code>; 31 of 31 edit cases match <code>edit.ts</code></div>
            <div><span>the cli tab</span>a separate suite: <code>bdiff</code> against GNU diffutils 3.12, process start-up included, the median of 8 runs</div>
          </div>
        </>}
      >
        <ToolChart tabs={BDIFF_TABS} specs={BDIFF} bloodName="pkg/diff" ariaLabel="pkg/diff against jsdiff and GNU diff (left and right arrows navigate)" />
      </Band>

      <Band
        id="how"
        label="How it stays byte-identical and bounded"
        explain
        rail={<>
          <h2>how it stays byte-identical, and bounded</h2>
          <p>three things in the source that the numbers above come from: jsdiff's search with a budget on it, an ASCII test eight bytes wide, and an ABI that is nothing but slices.</p>
          <p>each pane is the named lines of the named file: <code>// …</code> marks what was left out, and a line too long for the column is broken, never reworded.</p>
        </>}
      >
        <CodeDeck tabs={HOW_TABS} views={HOW} label="How pkg/diff does it" />
      </Band>

      <Band
        id="verify"
        label="Verify on your own files"
        rail={<>
          <h2>verify on your own files</h2>
          <p>make a patch, apply it, and compare: <code>cmp</code> prints nothing when the rebuilt file is the new one, byte for byte.</p>
        </>}
      >
        <VerifyBlock label="sh · on your own files" script={VERIFY} />
      </Band>

      <Band
        id="limits"
        label="What it does and honest limits"
        rail={<>
          <h2>what it does &amp; honest limits</h2>
          <p>line diffs, unified hunks, a strict patch applier and a fuzzy edit matcher, from a CLI, a C call or a wasm import.</p>
        </>}
      >
        <WorksAndLimits works={WORKS} limits={LIMITS} notes={BENCH_NOTES} />
        <ToolCta current="/bdiff">
          <a href="/">explore blood →</a>
          <a href="/performance#tools">more cli tools →</a>
        </ToolCta>
      </Band>
    </ToolShell>
  )
}