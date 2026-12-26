import { join } from "node:path"

export interface Highlight {
  title: string
  /** One or two sentences of inline Markdown. */
  text: string
  refs?: number[]
  link?: { label: string; href: string }
  blood?: string
  sh?: string
}

export interface ReleaseHighlights {
  /** The day the release was published, in UTC. */
  date: string
  lead: string
  items: Highlight[]
}

const DOCS = "https://github.com/anomalyco/blood/blob/HEAD"
const source = await Bun.file(join(import.meta.dir, "Changelog.blood")).text()

/** The declarations in Changelog.blood that start with these lines, each up to its closing brace. */
function cut(...starts: string[]): string {
  return starts.map(start => {
    const at = source.indexOf("\n" + start)
    if (at < 0 || source.indexOf("\n" + start, at + 1) >= 0) throw new Error(`Changelog.blood needs one "${start}"`)
    const text = source.slice(at + 1)
    const end = /\n\n|\n}\n/.exec(text)!
    return text.slice(0, end.index) + end[0].trimEnd()
  }).join("\n\n")
}

/**
 * What /changelog leads with, by release tag. The archived notes in releases/ stay as published and
 * open below. A release that isn't here shows its notes instead, and a tag without notes stays off
 * the page.
 */
export const highlights: Record<string, ReleaseHighlights> = {
  "v0.0.24": {
    date: "2026-12-26",
    lead: "easier upgrades, fewer copies and more exact math.",
    items: [
      {
        title: "upgrade your code",
        text: "`blood rewrite --to` renames what moved and lists what to change by hand. this is only a preview. add `--apply --allow-dirty` to write the files.",
        refs: [6254, 6641],
        link: { label: "upgrade guide", href: `${DOCS}/docs/guide/upgrading.md` },
        sh: "export BLOOD_TOOLCHAIN=local\nblood pkg update\nblood rewrite --to 0.0.24 --from 0.0.23",
      },
      {
        title: "a string's bytes, without a copy",
        text: "`into_bytes` hands over the string's own memory. only strings short enough to be stored inline are copied.",
        refs: [6557],
        blood: cut("fn payload("),
      },
      {
        title: "more exact math",
        text: "`f32` `sin` and `cos`, and `f64` `atan2` and `erf`, stayed within 1 ULP in our tests against MPFR.",
        refs: [6561],
      },
      {
        title: "clearer permission errors",
        text: "`EPERM` is now `IoKind.NotPermitted` and reads “Operation not permitted”. add it where you `match` every kind.",
        refs: [599],
      },
    ],
  },
  "v0.0.23": {
    date: "2026-12-25",
    lead: "debugging in VS Code, safer HTML and a fix for wrong results in nested loops.",
    items: [
      {
        title: "breakpoints in VS Code",
        text: "click beside a line in a `.blood` file and the program stops there. `str`, tuple and enum values don't show yet.",
        refs: [5149],
        link: { label: "set it up", href: `${DOCS}/editors/textmate/README.md#debug-a-program` },
        sh: "code --install-extension vadimcn.vscode-lldb\nblood build --dev --symbols",
      },
      {
        title: "HTML that escapes itself",
        text: "a `<b>` in `name` shows up as text. it can't become a tag.",
        refs: [1716, 4519],
        blood: cut("fn greeting("),
      },
      {
        title: "`mut` needs a place",
        text: "pass a variable, a field or an element. to choose between two, make the call in each branch, so a write can't land on a copy.",
        refs: [4709],
        blood: cut("fn tally("),
      },
      {
        title: "nested loops fixed",
        text: "v0.0.21 and v0.0.22 could compile a nested pair loop wrong. rebuild programs you made with them.",
        refs: [4872],
      },
      {
        title: "`io_uring` for more servers",
        text: "`http` servers built on `Exchange` now use it on Linux. servers with TLS or Unix sockets don't yet.",
        refs: [5079],
      },
    ],
  },
  "v0.0.22": {
    date: "2026-12-24",
    lead: "tighter checks on private fields, files and host names.",
    items: [
      {
        title: "private between packages",
        text: "code in another package can call `total`, but it can't read `units`.",
        blood: cut("@derive(Copy)", "pub fn Meter.total("),
      },
      {
        title: "see hard links",
        text: "`nlink` counts a file's names. `kv` checks it and won't write to a file that has a second one.",
        blood: cut("fn has_alias("),
      },
      {
        title: "no look-alike addresses",
        text: "`tls`, `quic`, `pg` and `redis` refuse hosts such as `127.1` and `0x7f000001`, which some resolvers read as an IP address.",
      },
      {
        title: "safer installs",
        text: "the installers unpack the same copy of the archive that they verified.",
      },
    ],
  },
  "v0.0.21": {
    date: "2026-12-23",
    lead: "a Windows compiler, simpler locks and better compression for short messages.",
    items: [
      {
        title: "one `with` for every lock",
        text: "the body can fail now. the lock opens either way, and the caller gets the error. `with_try` is gone.",
        refs: [2038],
        blood: cut("fn add("),
      },
      {
        title: "shrink short messages",
        text: "give `lz4` a sample of similar data and it can refer back to it.",
        refs: [298],
        blood: cut("fn pack("),
      },
      {
        title: "Windows x86-64",
        text: "the first archives for Windows 10 and 11. still experimental.",
        link: { label: "Windows guide", href: `${DOCS}/docs/windows-bootstrap.md` },
      },
    ],
  },
  "v0.0.20": {
    date: "2026-12-23",
    lead: "a patch release with ownership and method lookup fixes.",
    items: [
      {
        title: "update your pin",
        text: "a project pinned to 0.0.19 needs a new pin. its cache rebuilds on the first run.",
        sh: "blood toolchain use 0.0.20",
      },
      {
        title: "stricter ownership",
        text: "fixes several memory-safety bugs in the ownership checker.",
      },
      {
        title: "calls go where you expect",
        text: "a private trait, or an implementation you didn't import, no longer takes over a method call.",
        refs: [1178],
      },
    ],
  },
  "v0.0.19": {
    date: "2026-12-22",
    lead: "the first public release.",
    items: [
      {
        title: "test without mocks",
        text: "`needs` lists the services a function uses. `provide` replaces them, so this test has its own files and its own clock.",
        blood: cut("fn save_note(", 'test "save a note"'),
      },
      {
        title: "types with limits",
        text: "a `Month` is 1 through 12, so the `match` needs no default.",
        blood: cut("type Month", "fn quarter("),
      },
      {
        title: "no lifetime annotations",
        text: "the compiler sees that the result borrows from `x` or `y`, and checks that it doesn't outlive them.",
        blood: cut("fn longer("),
      },
      {
        title: "self-hosting",
        text: "the compiler is written in Blood and compiles itself on macOS and Linux.",
      },
      {
        title: "quick to check again",
        text: "`blood check` and `blood test` reuse what didn't change and run the tests your edit affects.",
      },
    ],
  },
}