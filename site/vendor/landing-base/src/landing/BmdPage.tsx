import { BMD, BMD_TABS } from "./bmdSpec"
import { OutArrow } from "./sheet"
import { Band, type CodeView, CodeDeck, Defs, ToolChart, ToolMasthead, ToolShell, WorksAndLimits } from "./ToolPrimitives"

// Private draft. Not in LIVE_TOOLS and linked from nowhere. Numbers and their sources: bmdSpec.ts.

const RUN = {
  build: "blood build bmd.main -o bmd",
  html: "bmd --commonmark README.md > readme.html",
}

type UseTab = "cli" | "lib"
const USE_TABS: [UseTab, string][] = [["cli", "bmd cli"], ["lib", "pkg/md library"]]
const USE: Record<UseTab, CodeView> = {
  cli: {
    tag: "terminal or html",
    panes: [{
      lang: "sh", name: "sh", file: "pkg/md/README.md", fact: "FILE or stdin",
      code: `bmd --ansi --width 100 README.md
bmd --gfm --ansi notes.md
bmd --commonmark --unsafe-html trusted.md > fragment.html`,
    }],
    note: <>
      <code>bmd</code> prints ANSI at 80 columns by default; a dialect flag selects HTML unless <code>--ansi</code> is given.
      raw HTML is escaped unless <code>--unsafe-html</code> says the input is trusted.
    </>,
  },
  lib: {
    tag: "one parser, two renderers",
    panes: [{
      lang: "blood", name: "blood", file: "pkg/md/README.md", fact: "caps: []",
      code: `let page = md.to_html("# Notes")
let html = md.to_html_with("# Notes", md.Options.commonmark())
let tasks = md.to_html_with("- [x] Ship it", md.Options.gfm())
let terminal = md.to_ansi("**Ready**", 80)`,
    }],
    note: <>
      the package's own example. <code>Renderer.html</code> and <code>Renderer.ansi</code> also take UTF-8 in chunks. the package
      performs no I/O. none of the times on this page call the library directly.
    </>,
  },
}

const WORKS = [
  "CommonMark 0.31.2", "--commonmark", "--gfm", "--html", "--ansi", "--width N", "--unsafe-html", "FILE, - or stdin",
  "pipe tables", "task lists", "~strike~", "extended autolinks", "tag filter", "md.to_html", "md.to_ansi", "md.Renderer",
]

const LIMITS: [string, string][] = [
  ["gfm and tables", "matches 23 of 30 cmark-gfm extension fixtures: three unsupported footnotes, three checkbox serialization differences and one xmpp: trailing-punctuation error. strict GFM unescaped pipes inside code spans (GFM example 200) and default ANSI table clipping / soft-break handling remain open. no full-GFM claim"],
  ["matched speed", "when every renderer produced identical HTML, bmd was only 1.06× (GFM) to 1.20× (CommonMark) faster than md4c"],
  ["start-up", "md4c starts faster: 0.863 against 1.305 ms cold and 0.485 against 0.639 ms warm on CommonMark (initial run)"],
  ["small inputs", "on a 5.2 KB file bmd peaked at 2,672 KiB against md4c's 1,576"],
  ["unclosed comments", "a paragraph of 80,000 unclosed <!-- peaked at 4,396 KiB against md4c's 1,992, and the gap grows with the input"],
  ["giant blocks", "a single giant paragraph, list, fence or table can need memory in proportion to its size"],
  ["size", "813,400 bytes stripped, against 219,624 for md4c and 326,472 for cmark-gfm. a one-flag program using the same command-line parser is already 421,760 bytes"],
  ["xmpp links", "under --gfm --unsafe-html, a sentence-ending period after an xmpp: address with a resource is included in the link"],
  ["library", "pkg/md was not timed on its own. every number here is a whole bmd process"],
  ["platforms", "timed on Linux x86-64 only. Windows was checked as far as compiled COFF objects, not linked or run"],
]

const NOTES: [string, string][] = [
  ["two runs", "the 42 MB tabs are the independent re-run. the author's initial run measured docs in 166.2 ms (CommonMark) and 218.8 ms (GFM) against md4c's 209.8 and 270.0, at 3,304 and 3,208 KiB against 47,872 and 47,988"],
  ["docs output differs", "on the docs rows the tools do not write the same HTML: bmd's CommonMark output equals cmark-gfm's and comrak's byte for byte, and md4c's serializes differently. only the matched and table rows require one output hash from every renderer"],
  ["other rivals", "on docs as CommonMark in the initial run: md2html 256.3 ms, pulldown-cmark 361.6, cmark-gfm 784.0, comrak 865.8. peak memory: pulldown-cmark 276,284 KiB, comrak 528,768, cmark-gfm 687,316"],
  ["conformance", "652 of 652 CommonMark 0.31.2 examples (md4c 598, pulldown-cmark 630, cmark-gfm 641, comrak 652). 23 of 23 cmark-gfm extension examples and its tag-filter case. 28 of 28 extension examples on the published GFM page. 24 of 24 cmark pathological cases with complete expected HTML"],
  ["deep nesting", "80,000 levels of quotes, lists, brackets, images or emphasis on a 512 KiB stack: correct HTML on all nine cases. md4c, cmark-gfm and comrak wrote wrong HTML for 80,000 nested lists"],
  ["streaming", "bmd was the only renderer to write HTML for inline links before standard input closed, in 7 of 7 runs in both modes"],
]

const METHOD: [string, string][] = [
  ["machine", "Linux x86-64 KVM guest, 8 vCPUs, AMD EPYC 9554P. renderer pinned to CPU 2, the cat feeding a pipe to CPU 3"],
  ["timing", "posix_spawn to exit, a new process every sample, full HTML to /dev/null, rounds in seeded rotating order. 7 rounds on each 42 MB input, 35 cold and 105 warm on the small files"],
  ["memory", "peak RSS, the median of three separate /usr/bin/time -f %M runs, resident file mappings included"],
  ["inputs", "docs: the repository's own Markdown repeated to 42,025,448 bytes. matched: a mixed document tiled to 41,943,535 bytes that every renderer turns into the same HTML. tables: 42,000,000 bytes"],
  ["bmd", "--commonmark or --gfm, both with --unsafe-html, through the real command including UTF-8 validation"],
  ["md4c", "0.6.0, md_html with XHTML, the file read through mmap and a 64 KiB output buffer, Clang 23 -O3 -march=x86-64-v3. GFM mode enables tables, task lists, strikethrough and permissive autolinks"],
  ["others", "cmark-gfm 0.29.0.gfm.14 (--unsafe), pulldown-cmark 0.13.6 and comrak 1.4.0 (rustc 1.100.1, x86-64-v3, fat LTO)"],
  ["status", "measured on the patch before it merged. to be re-run on the release binaries before publication"],
]

export function BmdPage() {
  return (
    <ToolShell>
      <ToolMasthead
        title="bmd (Blood Markdown)"
        commands={RUN}
        commandsLabel="Build and run"
        lead={<>
          <code>bmd</code> renders Markdown to HTML or to a terminal, as CommonMark 0.31.2 or a bounded set of GFM extensions.
          <span className="bg-lead-2"> on 42 MB inputs its peak memory was 2.8 to 3.3 MiB against 46.7 to 57.1 MiB for <code>md4c</code>. where both wrote identical HTML, <code>bmd</code> was 1.06× to 1.20× faster. these are whole-process CLI numbers; the <code>pkg/md</code> library under it was not timed on its own.</span>
        </>}
        facts={<>
          <p><span>draft, not released</span><span>652/652 CommonMark 0.31.2</span><span>linux x86-64 timings</span></p>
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
          <p>both panes are the package's own examples.</p>
        </>}
      >
        <CodeDeck tabs={USE_TABS} views={USE} label="bmd and pkg/md" />
      </Band>

      <Band
        id="bench"
        label="Benchmarks"
        rail={<>
          <h2>against md4c</h2>
          <p>md4c was the fastest of five rivals on every large input. memory is the clear difference; speed is close where the output is identical. a hatched bar is a loss.</p>
          <div className="bp-rail-facts">
            <div className="bg-rivals"><span>rivals</span><i><code>md4c 0.6.0</code></i><i><code>cmark-gfm</code></i><i><code>pulldown-cmark</code></i><i><code>comrak</code></i></div>
            <div><span>commonmark</span>652 of 652 examples</div>
          </div>
        </>}
      >
        <ToolChart tabs={BMD_TABS} specs={BMD} bloodName="bmd" ariaLabel="bmd against md4c (left and right arrows navigate)" />
      </Band>

      <Band
        id="limits"
        label="What it does and its limits"
        rail={<>
          <h2>limits and losses</h2>
          <p>md4c starts faster, is smaller, and uses less memory on small and malformed inputs. GFM support is a bounded subset.</p>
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