import { BJQ, BJQ_TABS } from "./bjqSpec"
import { BloodStamp } from "./bloodUi"
import { OutArrow } from "./sheet"
import {
  Band, type CodeView, CodeDeck, ReleaseNotesBand, ToolChart, ToolCta, ToolMasthead, ToolShell, VerifyBlock, WorksAndLimits,
} from "./ToolPrimitives"

const INSTALLS: Record<string, string> = {
  agent: "Read https://blood-lang.org/bjq.md, install bjq, and benchmark it against jq",
  brew: "brew install anomalyco/tap/bjq",
  curl: "curl -fsSL https://blood-lang.org/install-bjq.sh | sh",
  windows: "irm https://blood-lang.org/install-bjq.ps1 | iex",
}

// The numbers charted here, and where each comes from, are in bjqSpec.ts (BJQ).

const VERIFY = `# 1 · byte-exact: both hashes must match
bjq -c 'select(.status >= 400) | {id: .user.id, path, ms}' access.ndjson | shasum -a 256
jq  -c 'select(.status >= 400) | {id: .user.id, path, ms}' access.ndjson | shasum -a 256

# 2 · warm timing: both write the same bytes to /dev/null
hyperfine --warmup 3 \
  'bjq -r ".user.name" access.ndjson > /dev/null' \
  'jq  -r ".user.name" access.ndjson > /dev/null'`

const WORKS = [
  ".field", '."quoted key"', ".field?", ".[i] · .[-i]", ".[a:b] · .[:b] · .[a:]", ".[] · .[]?", '.["key"]', "..",
  "| pipes · , commas", "[expr] · {k: e, shorthand}", '"string \\(.x)"', "if · elif · else", "try · catch · ?",
  "== != < <= > >= · and · or · //", "+ - * / % · unary -", "$name · as $x", "reduce · foreach", "def f: · def f(g):",
  "--arg · --argjson · --slurpfile · --rawfile · --args · --jsonargs",
  "= · |= · += · -= · *= · /= · //=", "del(..) · walk(..)",
  "@csv · @tsv · @json · @text · @base64 · @uri · @html",
  "test · match (captures) · capture · sub · gsub · scan",
  "-c · -r · --raw-output0 · -j · -S · -s · -R · -n · -e · -M · --unbuffered", "-f · -- · -h · -V",
  "map · map_values · select · empty", "length · utf8bytelength · keys · keys_unsorted · values · type",
  "has · in · contains · inside", "startswith · endswith · split · join", "group_by · sort_by · unique_by · min_by · max_by",
  "transpose · combinations", "first · last · reverse · sort · unique · min · max · add", "to_entries · from_entries",
  "tostring · tonumber · tojson · fromjson", "ascii_downcase · ascii_upcase · not",
]

const LIMITS: [string, string][] = [
  ["path & stream builtins", "unsupported: paths, leaf_paths, getpath, setpath, input, inputs, env/$ENV, label/break, builtins"],
  ["formatting & stream flags", "no --stream, --seq, --tab, --indent, -a or -C. monochrome only"],
  ["strict input", "RFC 8259. exit 5 on 01, 1., invalid UTF-8 or lone surrogates"],
  ["query size", "64 nesting levels, 512 container constructors. unlimited flat chains"],
  ["platforms", "macOS arm64, Linux x86_64 (v3 + baseline) and arm64, Windows x86_64. excludes musl/Alpine and Intel macOS."],
]

/* The measurement and methodology caveats behind the numbers, kept apart from the tool's own limits. */
const BENCH_NOTES: [string, string][] = [
  ["one host", "M5 Max (18 cores), macOS 27.0.1 arm64. bjq 0.1.0 vs Homebrew jq 1.8.2. hyperfine: three warmups, nine runs, median, stdout to /dev/null"],
  ["one corpus", "150,000 generated API logs (22,705,322 bytes NDJSON). from_entries: 5,000 entries (142,781 bytes)"],
  ["byte-exact", "4/4 NDJSON hashes, slurp output and exit codes match jq 1.8.2"],
  ["throughput", "input bytes / median wall time, including startup"],
  ["slurp", "2.8 MiB streaming: -s length, -s map(select(...)) | length, -s .[0].id. -s reverse | .[0].id buffers the array: 216.5 MiB vs 291.2 MiB, 3.2× faster"],
  ["binary row", "macOS arm64, stripped: bjq 0.1.1 2,065,776 B (2.07 MB), regex included. Homebrew jq 1.8.2 1,009,168 B total: launcher 54,272 B, libjq.1.dylib 364,688 B, libonig.5.dylib 590,208 B"],
  ["not timed", "cold cache, large piped arrays, Windows, Linux"],
  ["short row", "from_entries: 4.68 ms below hyperfine’s 5 ms floor (≈1.8×). other four rows ≥18 ms"],
  ["vs rust jaq", "pre-release, 150,000 records. jq 1.8.2 / jaq 3.2.0 time relative to bjq: -c '.' (17.2 ms) 32.8×/17.4×; select + project 15.6×/12.6×; -r .user.name 14.8×/14.4×"],
]

/* Three places the source does the work. Each pane is an excerpt of the file it names, trimmed
   the way this site says: `// …` marks lines left out, and no line is reworded. */
type CodeTab = "path" | "scan" | "output"
const CODE_TABS: [CodeTab, string][] = [["path", "the fast path"], ["scan", "zero-DOM scan"], ["output", "jq's exact bytes"]]
const CODE: Record<CodeTab, CodeView> = {
  path: {
    tag: "field paths",
    panes: [
      {
        lang: "blood", name: "blood", file: "apps/bjq/plan.blood:3-42", fact: "0 unsafe · no value tree",
        code: `/// A query that is nothing but field steps, \`.a.b.c\`: the shape a raw byte scanner can answer
/// without building a value tree.
priv struct FastPath {
    keys: std.Vec<str>,
}

/// The field chain \`root\` names, or \`None\` when the query does anything else. An optional step
/// is left to the general evaluator, which knows exactly which errors \`?\` swallows.
priv fn fast_path_of(ast: Ast, root: NodeId) -> std.Option<FastPath> {
    let mut chain: std.Vec<NodeId> = std.Vec.new();
    let mut cur: NodeId = root;
    loop {
        match ast.nodes[cur.raw] {
            Node.Pipe { left, right } => {
                chain.push(right);
                cur = left
            },
            Node.Field { .. } => {
                chain.push(cur);
                break
            },
            Node.Identity => break,
            _ => return std.Option.None {},
        }
    }
    // … walks the chain back to front, refusing an optional step
}`
      },
    ],
    note: <>
      bjq compiles <code>.user.name</code> to keys and copies the matching bytes. <code>select</code> uses the general evaluator.
    </>,
  },
  scan: {
    tag: "duplicate keys",
    panes: [
      {
        lang: "blood", name: "blood", file: "apps/bjq/fast_scan.blood:3-25", fact: "0 unsafe · zero-DOM walk",
        code: `/// Register-only state threaded through a single validating object walk (zero heap allocations).
priv copy struct WalkState {
    present: u64,
    plain: u64,
    clean: bool,
    dup_ok: bool,
}

/// Reusable duplicate-key checker for zero-DOM JSON walks: zero allocation per object for
/// \`<= 16\` keys (per-depth 64-bit bloom filter) and an epoch-stamped open-addressing hash table
/// for wide objects. Returns \`false\` on any duplicate or simultaneous nested \`> 16\`-key objects
/// so callers fall back cleanly to DOM \`dedup_object_keys\`.
priv struct DupScratch {
    hashes: std.Vec<u64>,
    starts: std.Vec<u64>,
    ends: std.Vec<u64>,
    bases: std.Vec<u64>,
    blooms: std.Vec<u64>,
    // … the open-addressing table and its epoch
}`
      },
    ],
    note: <>
      a 64-bit Bloom filter per depth or a hash table flags duplicates. <code>std.json.Value</code> resolves them as jq does.
    </>,
  },
  output: {
    tag: "jq output",
    panes: [
      {
        lang: "blood", name: "blood", file: "apps/bjq/format.blood:27-67", fact: "0 unsafe · byte-compared",
        code: `/// Appends \`v\` as JSON, the way jq writes it: pretty with two spaces unless \`f.compact\`, and
/// objects' keys in codepoint order when \`f.sorted\`. No trailing newline.
priv fn render(v: std.json.Value, f: Format, indent: u64, mut out: std.bytes.Bytes) {
    match v {
        // … null, bool, number, string, list
        std.json.Value.Object { keys, values } => {
            // … open the brace at next_indent
            if f.sorted {
                let order: Vec<u64> = sorted_order(keys);
                for i in 0..order.len() {
                    let at: u64 = order[i];
                    render_member(keys.get(at), values.get(at), f, next_indent, i == 0, mut out);
                }
            } else {
                // … the order the document wrote
            }
            // … close the brace at indent
        },
    }
}`
      },
    ],
    note: <>
      both paths escape strings with <code>std.json.put_str</code>. hashes match jq for pretty, <code>-c</code>, <code>-r</code>, <code>-j</code> and <code>-S</code> output.
    </>,
  },
}

export function BjqPage() {
  return (
    <ToolShell>
      <ToolMasthead
        stamp="JQ"
        title="bjq (Blood jq)"
        commands={INSTALLS}
        commandsLabel="Install with"
        lead={<>
          streaming jq queries in Blood. <BloodStamp>zero unsafe</BloodStamp>, built-in regex.
          <span className="bg-lead-2"> 13–30× <BloodStamp>faster</BloodStamp> than <code>jq 1.8.2</code> on 22.7 MB of NDJSON. <BloodStamp>byte-identical</BloodStamp> benchmark output.</span>
        </>}
        facts={<>
          <p><span>v0.1.1</span><span>MIT</span><span>macOS · Linux · Windows</span><span><a className="bg-inline-link" href="#limits-binary-row" title="See the binary row note">2.07 MB stripped macOS arm64*</a></span></p>
          <p>
            <a href="/bjq.md">bjq.md <OutArrow /></a>
            <a href="/install-bjq.sh">install-bjq.sh <OutArrow /></a>
            <a href="/install-bjq.ps1">install-bjq.ps1 <OutArrow /></a>
            <a href="/changelog#bjq">changelog</a>
            <a href="https://github.com/anomalyco/blood" target="_blank" rel="noopener">github <OutArrow /></a>
          </p>
        </>}
      />

      <Band
        id="bench"
        label="Benchmarks"
        first
        rail={<>
          <h2>query benchmarks</h2>
          <p>bjq 0.1.0 vs <code>jq 1.8.2</code>, warm medians on M5 Max (18 cores). 150,000 NDJSON records (22.7 MB) or a 5,000-entry array.</p>
          <div className="bp-rail-facts">
            <div><span>parity</span>stdout hashes match <code>jq 1.8.2</code></div>
            <div><span>* binary</span>2.07 MB stripped vs jq + libraries 1.01 MB (<a className="bg-inline-link" href="#limits-binary-row">details</a>)</div>
            <div><span>rivals</span><code>jq 1.8.2</code> · <code>Rust jaq 3.2.0</code> · <a className="bg-inline-link" href="#limits-vs-rust-jaq">earlier pass</a></div>
          </div>
        </>}
      >
        <ToolChart tabs={BJQ_TABS} specs={BJQ} bloodName="bjq" ariaLabel="bjq against jq (left and right arrows navigate)" />
      </Band>

      <Band
        id="verify"
        label="Verify on your own data"
        rail={<>
          <h2>verify</h2>
          <p>use the same <code>.ndjson</code> file.</p>
          <p>compare hashes, then time warm runs.</p>
        </>}
      >
        <VerifyBlock label="sh · ndjson" script={VERIFY} />
      </Band>

      <Band
        id="code"
        label="How a filter runs without a tree"
        explain
        rail={<>
          <h2>field lookup</h2>
          <p>bjq validates UTF-8 as it scans for keys.</p>
          <p><code>// …</code> marks omitted lines.</p>
        </>}
      >
        <CodeDeck tabs={CODE_TABS} views={CODE} label="How bjq runs a filter" />
      </Band>

      <Band
        id="limits"
        label="What it does and honest limits"
        rail={<>
          <h2>jq compatibility</h2>
          <p><code>bjq 0.1.0</code> supports <code>reduce</code>, <code>foreach</code> and <code>def</code>.</p>
          <p>unsupported filters fail at compile time.</p>
        </>}
      >
        <WorksAndLimits works={WORKS} limits={LIMITS} notes={BENCH_NOTES} />
        <ToolCta current="/bjq" />
      </Band>

      <ReleaseNotesBand tool="bjq" />
    </ToolShell>
  )
}
