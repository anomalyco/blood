import { TOKEN, TOKEN_TABS } from "./btokenSpec"
import { OutArrow } from "./sheet"
import { Band, type CodeView, CodeDeck, Defs, ToolChart, ToolMasthead, ToolShell, WorksAndLimits } from "./ToolPrimitives"

// Private draft. Not in LIVE_TOOLS and linked from nowhere. Numbers and their sources: btokenSpec.ts.

const RUN = {
  cli: "blood build tok.main -o blood-token",
  "c library": "blood build tok.main --cdylib -o libblood_token.so",
}

type UseTab = "cli" | "c"
const USE_TABS: [UseTab, string][] = [["cli", "blood-token cli"], ["c", "c11 library"]]
const USE: Record<UseTab, CodeView> = {
  cli: {
    tag: "encode · decode · count",
    panes: [{
      lang: "sh", name: "sh", file: "apps/blood-token/README.md", fact: "-e picks the encoding",
      code: `printf 'hello world' | ./blood-token -e cl100k_base encode
# 15339 1917
printf '15339 1917\\n' | ./blood-token -e cl100k_base decode
# hello world
./blood-token -e o200k_base -j 8 count README.md docs/VISION.md`,
    }],
    note: <>
      rank files are read from <code>$TOK_VOCAB_DIR</code>. the first open compiles a <code>.btok</code> cache beside each one,
      and every later open checks the whole cache against its BLAKE3 digest.
    </>,
  },
  c: {
    tag: "tok_* · opaque handles",
    panes: [{
      lang: "c", name: "c11", file: "apps/blood-token/blood_token.h", fact: "one handle per thread",
      code: `uint64_t tok_open(uint32_t enc_id, const uint8_t *path, uint64_t path_len);

/* Count tokens. Default: encode_ordinary.
 * Returns token count >= 0, or negative TOK_ERR_*. */
int64_t tok_count(uint64_t handle, const uint8_t *text, uint64_t text_len, uint32_t flags);

/* Encode input (see TOK_FLAG_*). Returns total token count n >= 0 and writes
 * min(n, out_cap) token IDs, or negative TOK_ERR_*. */
int64_t tok_encode(uint64_t handle, const uint8_t *text, uint64_t text_len,
                   uint32_t flags, uint32_t *out, uint64_t out_cap);

void tok_close(uint64_t handle);`,
    }],
    note: <>
      the in-process rows on this page call these functions. <code>tok_encode</code> always returns the full count, so a call
      with <code>out_cap</code> 0 asks how much room to bring.
    </>,
  },
}

const WORKS = [
  "cl100k_base", "o200k_base", "o200k_harmony", "r50k_base / gpt2", "p50k_base", "p50k_edit",
  "count [FILE...]", "encode [FILE]", "encode --lines", "decode [FILE]", "-j N", "--allowed-special", "--disallowed-special",
  "--bytes", "--vocab PATH", "--no-btok-cache", "tok_count", "tok_encode", "tok_decode", "tok_count_utf16",
]

const LIMITS: [string, string][] = [
  ["not the fastest in general", "the lead is scoped to the whole CLI on eight threads over the 96 MB mix. other comparisons below go the other way"],
  ["warm, in process", "on the four natural files without the repeat file, the Rust tiktoken 5.9.1 crate is faster once warm: encode 49.2 against 69.4 ms (cl100k) and 47.3 against 70.5 (o200k); count 42.6 against 63.7 and 41.2 against 64.7; eight-thread encode 9.4 against 14.6 and 8.5 against 17.7"],
  ["first encode", "Hugging Face tokenizers encodes faster right after the model is open: 137.0 against 197.0 ms (cl100k) and 186.5 against 280.4 (o200k), and still leads when Blood's tables are built beforehand"],
  ["executable size", "the stock build is 1,462,656 bytes stripped against Hugging Face's 939,280. an optional LTO build is 929,680 bytes but loses the o200k mixed-file CLI runs to tiktoken 5.9.1"],
  ["one thread", "on the 96 MB mix with one thread, nine paired rounds against tiktoken 5.9.1 gave Blood 5 wins on cl100k and 4 on o200k (median ratio 0.945×). there is no repeatable serial lead"],
  ["vocabularies", "the rank files are not bundled. the .btok caches take 8,882,880 bytes (cl100k) and 16,847,168 (o200k) on disk"],
  ["special tokens", "count and encode follow encode_ordinary by default; markers such as <|endoftext|> are ordinary text unless --allowed-special or a TOK_FLAG says otherwise"],
  ["threads", "a C handle must not be shared across threads without a lock; open one per thread"],
  ["platforms", "timed on Linux x86-64 only. Windows was checked as far as compiled COFF objects, not linked or run"],
]

const NOTES: [string, string][] = [
  ["id checks", "47,185,202 IDs: five files under seven encoding names. aliases repeat streams, so the four distinct families account for 26,371,144 (cl100k 5,557,086, o200k 4,687,195, r50k 8,906,934, p50k 7,219,929). the review also matched the 96 MB mix (29,593,566 and 24,733,602 IDs), a 32 MB run of one letter and a 978,000-byte adversarial file against tiktoken 0.14.0"],
  ["review scope", "the independent review rebuilt and re-timed Blood (216.47 ms against the author's 214.2 on the cl100k mix) and audited the Rust programs' source and raw receipts. it did not re-run them"],
  ["the repeat file", "the scoped claims leave out the repeated-text file: tiktoken 5.9.1 takes 252.8 ms on it with one thread against Blood's 3.1, which would decide any five-file total"],
  ["other rust", "on the 96 MB mix with eight threads, tiktoken-rs took 2,679.0 and 2,093.9 ms and kitoken 14,104.5 and 14,770.3 (cl100k, o200k)"],
  ["with loading", "counting the model load, from the loader call to the first ID array, Blood took 224.2 and 372.7 ms; Hugging Face took 1,315.1 and 3,465.8 because it parses JSON"],
  ["utf-8", "Blood validates UTF-8 inside every timed call. the Rust programs receive already-validated strings"],
]

const METHOD: [string, string][] = [
  ["machine", "Linux x86-64 KVM guest, 8 vCPUs, AMD EPYC 9554P. single-thread work on CPU 3"],
  ["rust", "tiktoken-rs 0.12.1, rs-bpe at 8af937aa, kitoken 0.11.1, Hugging Face tokenizers 1.0.0-rc.6 (BPE only) and the tiktoken 5.9.1 crate, each a standalone binary: rustc 1.100.1, x86-64-v3, opt-level 3, fat LTO, one codegen unit, panic=abort, stripped"],
  ["blood", "release build for x86-64-v3 with clang 21, no LTO"],
  ["cli timing", "a posix_spawn and wait4 supervisor measures wall time and child peak RSS. start-up counts hello world in a fresh process with a warm OS file cache, seven runs. the 96 MB mix writes decimal IDs to /dev/null, three runs, load, reads, validation and formatting included"],
  ["api timing", "five 4 MB files, 19,999,999 bytes in all, input in memory; each total is the median of three sums. first encode is the first call after the model is open"],
  ["corpora", "code (compiler source), English (War and Peace, Gutenberg 2600), multilingual sentences (Universal Dependencies 2.15), JSON, and a repeated-text file. the 96 MB mix is code, English, multilingual and JSON six times over"],
  ["status", "independently reviewed and approved on the merged patch. to be re-run on the release binaries before publication"],
]

export function BtokenPage() {
  return (
    <ToolShell>
      <ToolMasthead
        stamp="TOKEN"
        title="blood-token (Blood Token)"
        commands={RUN}
        commandsLabel="Build"
        lead={<>
          <code>blood-token</code> turns text into BPE token IDs and back, as a command and as a C11 library.
          <span className="bg-lead-2"> on five files it produced the same 47,185,202 token IDs as <code>tiktoken 0.14.0</code> under seven named encodings. on a 96 MB mixed file the whole CLI, on eight threads, finished ahead of all five Rust tokenizers tested for both <code>cl100k</code> and <code>o200k</code>. in process it is not the fastest: the losses are listed below.</span>
        </>}
        facts={<>
          <p><span>draft, not released</span><span>independent review approved</span><span>linux x86-64 timings</span></p>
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
          <p>build from a checkout of the repository, with the published rank files in <code>$TOK_VOCAB_DIR</code>.</p>
          <p>both panes are from the package's own files.</p>
        </>}
      >
        <CodeDeck tabs={USE_TABS} views={USE} label="blood-token and libblood_token" />
      </Band>

      <Band
        id="bench"
        label="Benchmarks"
        rail={<>
          <h2>against five rust tokenizers</h2>
          <p>Blood's rows were re-timed by the independent review; the Rust rows are the author's receipts, audited but not re-run. a hatched bar is a loss.</p>
          <div className="bp-rail-facts">
            <div className="bg-rivals"><span>rivals</span><i><code>tiktoken 5.9.1</code></i><i><code>hf tokenizers</code></i><i><code>rs-bpe</code></i><i><code>tiktoken-rs</code></i><i><code>kitoken</code></i></div>
            <div><span>ids</span>47,185,202 of 47,185,202 match tiktoken 0.14.0</div>
          </div>
        </>}
      >
        <ToolChart tabs={TOKEN_TABS} specs={TOKEN} bloodName="blood-token" ariaLabel="blood-token against Rust tokenizers (left and right arrows navigate)" />
      </Band>

      <Band
        id="limits"
        label="What it does and its limits"
        rail={<>
          <h2>limits and losses</h2>
          <p>the tiktoken 5.9.1 crate is faster warm and in process. Hugging Face encodes first after loading faster and ships a smaller executable.</p>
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