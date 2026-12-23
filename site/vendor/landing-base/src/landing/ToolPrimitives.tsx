import { type CSSProperties, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { type CodeLang, highlightShell } from "../highlight"
import { ChartDeck, type TabSpec, useSectionKeys } from "./BenchCharts"
import { BloodStamp, BloodTabSpot, BloodText, CopyHint, suggestTravel, useCopy } from "./bloodUi"
import { Tabs } from "./FeatureSections"
import { InkFieldBg } from "./InkFieldBg"
import { NeoBloodCode, type NeoLineSpec } from "./NeoBloodCode"
import { type ChangelogTool, releasesForTool } from "./changelogData"
import { BloodLockup, OutArrow, SheetFooter, type StampWord } from "./sheet"
import { LIVE_TOOLS } from "./toolRegistry"
import "./landing.css"
import "./tool.css"

/*
 * What every tool page (/bgrep, /bfd, /bdu, /bjq, /bawk and the rest) is made of: the sheet with its back link
 * and footer, the masthead with the tool's stamp and its command, the benchmark deck, panes of
 * code, the copyable script, and the small lists. A page is these plus its own numbers.
 */

export { WhyItem } from "./BenchmarksPage"
export { mib, pair, rate } from "./rows"
export { SheetFooter as ToolFooter } from "./sheet"

/* ------------------------------------------------------------------ the page */

/** A tool page's sheet: the way back, the page's bands, the footer, and the arrow keys. */
export function ToolShell({ children }: { children: ReactNode }) {
  useSectionKeys()
  return (
    <div className="blood-sheet bs-has-ink bs-full">
      <main className="bs-wide-main">
        {children}
      </main>
      <SheetFooter />
    </div>
  )
}

/**
 * The masthead: drop, BLOOD and the tool's stamp, the lead, then the ways to get the tool as tabs
 * over one copyable command, and the facts under it.
 */
export function ToolMasthead({ stamp, title, lead, commands, commandsLabel, facts }: {
  /** The chop stamp beside BLOOD. Omitted only while a tool's word is not yet in sheet.tsx's StampWord. */
  stamp?: StampWord
  /** The page's real heading, read aloud in place of the lockup. */
  title: string
  lead: ReactNode
  /** Tab name to shell command. */
  commands: Record<string, string>
  commandsLabel: string
  /** `<p>` lines; a line's children are joined by " · ". */
  facts: ReactNode
}) {
  const names = Object.keys(commands)
  const [name, setName] = useState(names[0]!)
  const [copied, copy] = useCopy(commands[name]!)
  return (
    <header id="top" className="bs-hero">
      <InkFieldBg />
      <BloodLockup stamp={stamp} href="/" />
      <h1 className="bs-sr-only">{title}</h1>

      <div className="bs-hero-sub">
        <p className="bs-hero-lead">{lead}</p>
        <div className="bs-install-inline">
          <div className="bs-install-bar">
            <div className="bs-tabs" role="tablist" aria-label={commandsLabel}>
              {names.map((n, i) => (
                <button
                  key={n}
                  type="button"
                  role="tab"
                  aria-selected={name === n}
                  data-current={name === n ? "" : undefined}
                  onClick={() => { suggestTravel(names.indexOf(name), i); setName(n) }}
                >
                  {n}
                </button>
              ))}
              <BloodTabSpot />
            </div>
          </div>
          {/* `--hang` is the prompt's width: a command that wraps hangs its later lines
              under the first word, clear of "PS> ", "$ " or "› ". */}
          <div
            className="bs-command"
            style={{ "--hang": name === "windows" ? "4ch" : "2ch" } as CSSProperties}
            onClick={copy}
            title="Click to copy"
          >
            <BloodText text={name === "agent" ? `› ${commands[name]}` : name === "windows" ? `PS> ${commands[name]}` : `$ ${commands[name]}`} />
            <CopyHint copied={copied} />
          </div>
        </div>
        {/* Quiet colophon facts below the install block, cleanly separated in rhythm. */}
        <div className="bg-facts">{facts}</div>
      </div>
    </header>
  )
}

/** A band: the rail that says what it is, beside its body. `explain` keeps the body to the reading column. */
export function Band({ id, label, first, explain, rail, children }: {
  id?: string
  label: string
  first?: boolean
  explain?: boolean
  rail: ReactNode
  children: ReactNode
}) {
  return (
    <section id={id} className={first ? "bs-band bs-band-first" : "bs-band"} aria-label={label}>
      <div className="bs-rail">{rail}</div>
      <div className={explain ? "bs-body bs-explain" : "bs-body"}>{children}</div>
    </section>
  )
}

/* ------------------------------------------------------------------ benchmarks */

/** The tabbed bar chart of a tool against its rivals: one `TabSpec` a tab, ←/→ to step, as tall as its longest tab. */
export function ToolChart<Id extends string>({ tabs, specs, bloodName, ariaLabel }: {
  tabs: readonly (readonly [Id, string])[]
  specs: Record<Id, TabSpec>
  bloodName: string
  ariaLabel: string
}) {
  const [tab, setTab] = useState<Id>(tabs[0]![0])
  const step = useCallback((delta: 1 | -1) => {
    setTab(prev => tabs[(tabs.findIndex(([id]) => id === prev) + delta + tabs.length) % tabs.length]![0])
  }, [tabs])
  return (
    <ChartDeck
      tabs={tabs}
      tab={tab}
      active={specs[tab]}
      onSelect={setTab}
      onStep={step}
      bloodName={bloodName}
      ariaLabel={ariaLabel}
      maxRows={Math.max(...tabs.map(([id]) => specs[id].rows.length))}
    />
  )
}

/* ------------------------------------------------------------------ code */

/** Code to show: its language, the file it lives in, and one fact about it. */
export interface CodeSample {
  lang: CodeLang
  /** The word before the file: "blood", "rust", "sh". */
  name: string
  file: string
  fact?: string
  code: string
}

/** A pane of Blood from toolExcerpts.ts, headed by its file and line ranges. */
export const techPane = (t: { file: string; lines: string; code: string }, fact: string): CodeSample =>
  ({ lang: "blood", name: "blood", file: t.lines ? `${t.file}:${t.lines}` : t.file, fact, code: t.code })

/** What one tab of a `CodeDeck` shows: one pane, or two to compare, and the note under them. */
export interface CodeView {
  /** The few words at the right of the tab row. */
  tag: string
  panes: CodeSample[]
  note?: ReactNode
}

/** Whose code a pane holds, stamped at its head: Blood's in the drop's crimson, anyone else's in charcoal. */
function PaneLang({ lang, name }: { lang: CodeLang; name: string }) {
  const text = name.toUpperCase()
  return lang === "blood"
    ? <BloodStamp className="tp-pane-lang">{text}</BloodStamp>
    : <span className="tp-pane-lang tp-pane-other">{text}</span>
}

/**
 * Tabs over panes of code, rendered through the same pooled Blood-spring `NeoBloodCode` engine
 * as the homepage explainers: clean blur-fade & glide transitions, zero left divider bar, fixed
 * height across every tab.
 */
export function CodeDeck<Id extends string>({ tabs, views, label }: {
  tabs: [Id, string][]
  views: Record<Id, CodeView>
  label: string
}) {
  const [tab, setTab] = useState<Id>(tabs[0]![0])
  const neoByTab = useMemo(() => {
    const out = {} as Record<Id, NeoLineSpec[][]>
    for (const [id] of tabs) {
      out[id] = views[id].panes.map((p, pi) =>
        p.code.split("\n").map((code, li) => ({ id: `${id}-p${pi}-l${li}`, code })),
      )
    }
    return out
  }, [tabs, views])
  const paneCount = Math.max(...tabs.map(([id]) => views[id].panes.length))
  const rows = Array.from({ length: paneCount }, (_, p) => Math.max(...tabs.map(([id]) => neoByTab[id][p]?.length ?? 0)))
  const view = views[tab]
  const noted = tabs.some(([id]) => views[id].note !== undefined)

  return (
    <>
      <div className="bs-charts-head bs-charts-head-only">
        <Tabs items={tabs} value={tab} onChange={setTab} label={label} />
      </div>
      {rows.map((count, p) => {
        const pane = view.panes[p]
        const lines = neoByTab[tab][p] ?? []
        return (
          <div key={p} className="tp-pane" data-lang={pane?.lang}>
            <div className="tp-pane-head">
              {pane && <PaneLang lang={pane.lang} name={pane.name} />}
              <BloodText text={pane?.file ?? ""} />
              <span className="tp-pane-fact"><BloodText text={pane?.fact ?? ""} align="right" /></span>
            </div>
            <div className="tp-code">
              <NeoBloodCode lines={lines} rows={count} lang={pane?.lang ?? "blood"} />
            </div>
          </div>
        )
      })}
      {noted && (
        <div className="tp-notes">
          {tabs.map(([id]) => (
            <p key={id} data-current={id === tab ? "" : undefined} aria-hidden={id !== tab}>{views[id].note}</p>
          ))}
        </div>
      )}
    </>
  )
}

/** A script to copy and run: shell-highlighted in the sheet's inks, one click copies all of it. */
export function VerifyBlock({ label, script }: { label: string; script: string }) {
  const [copied, copy] = useCopy(script)
  const html = useMemo(() => highlightShell(script), [script])
  const preRef = useRef<HTMLPreElement>(null)

  // A script longer than its pane scrolls sideways: the right edge fades while there is more to
  // read, so a cut line never looks like the whole line (tool.css's .bg-verify-code[data-more]).
  useEffect(() => {
    const pre = preRef.current
    if (!pre) return
    const mark = () => {
      pre.toggleAttribute("data-more", pre.scrollWidth - pre.scrollLeft - pre.clientWidth > 2)
    }
    mark()
    const ro = new ResizeObserver(mark)
    ro.observe(pre)
    pre.addEventListener("scroll", mark, { passive: true })
    void document.fonts?.ready.then(mark)
    return () => { ro.disconnect(); pre.removeEventListener("scroll", mark) }
  }, [html])

  return (
    <div className="bg-verify" onClick={copy} title="Click to copy">
      <div className="bg-verify-head">
        <span>{label}</span>
        <CopyHint copied={copied} />
      </div>
      <pre ref={preRef} className="bs-code bg-verify-code" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  )
}

/* ------------------------------------------------------------------ lists and links */

/** Short things that work, set as a run of code. */
export function Chips({ items }: { items: string[] }) {
  return (
    <ul className="bg-chips">
      {items.map(f => <li key={f}><code>{f}</code></li>)}
    </ul>
  )
}

/** A sentence whose hyphenated words (--strict, x86-64-v3, AVX-512) stay whole when it wraps. */
function unbroken(text: string): ReactNode {
  return text.split(/(\S*-\S*)/).map((part, i) => (i % 2 ? <span key={i} className="tp-whole">{part}</span> : part))
}

/** Terms and what is true of each: limits, flags, keys. `wide` gives long terms (flags) a wider column. */
export function Defs({ items, wide }: { items: [string, ReactNode][]; wide?: boolean }) {
  return (
    <dl className={wide ? "bg-caveats tp-defs-wide" : "bg-caveats"}>
      {items.map(([k, v]) => (
        <div key={k}><dt>{k}</dt><dd>{typeof v === "string" ? unbroken(v) : v}</dd></div>
      ))}
    </dl>
  )
}

/** One topic: its short key, and the caveat or note itself. */
type Topic = [string, ReactNode]
type WorksTab = "works" | "limits" | "notes"

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect

/** The sheet's reading measure, in characters: a caveat's column is never wider. */
const MEASURE = 58
/** A ledger that would run past this many lines is set in two columns instead. */
const LEDGER_LINES = 24/** The flags stand on tab stops this many characters apart, with at least FLAG_GAP between two. */
const FLAG_STOP = 8
const FLAG_GAP = 3
/** The most stops one flag takes: on the wide sheet, whose narrowest column holds eight, and on a phone's four. */
const FLAG_STOPS_WIDE = 8
const FLAG_STOPS_PHONE = 4

const topicSlug = (key: string) => key.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")

/** Whether a list is too long for one ledger column, counted in the lines it would take there. */
function runsLong(items: readonly Topic[]): boolean {
  const lines = items.reduce((n, [, body]) => n + (typeof body === "string" ? Math.ceil(body.length / (MEASURE - 2)) : 3), 0)
  return lines + 0.75 * (items.length - 1) > LEDGER_LINES
}
const FLAG_JOINS = new Set(["/", "·", "|"])
/** A placeholder for a value (N, EXT, [FILE...]), which is not the thing that works. */
const FLAG_ARG = /^\[?[A-Z]{1,6}(\.\.\.)?\]?$/

/**
 * One thing that works, inked by part so the eye lands on the flag: the flag or command in full
 * ink, the joins between spellings (/ · |) nearly gone, and what it takes (N, EXT) or a gloss in
 * brackets a tone down.
 */
function flagInk(item: string): ReactNode {
  let gloss = false
  return item.split(" ").map((word, i) => {
    if (word.startsWith("(")) gloss = true
    const ink = gloss ? "tp-flag-arg" : FLAG_JOINS.has(word) ? "tp-flag-join" : i > 0 && FLAG_ARG.test(word) ? "tp-flag-arg" : undefined
    const text = i ? ` ${word}` : word
    return ink ? <span key={i} className={ink}>{text}</span> : text
  })
}

/** The things that work, each starting on a tab stop of the character grid, in the order written. */
function FlagGrid({ items }: { items: readonly string[] }) {
  return (
    <ul className="tp-flags">
      {items.map(item => {
        const stops = Math.ceil(([...item].length + FLAG_GAP) / FLAG_STOP)
        const span = { "--stops": Math.min(FLAG_STOPS_WIDE, stops), "--stops-phone": Math.min(FLAG_STOPS_PHONE, stops) } as CSSProperties
        return <li key={item} style={span}><code>{flagInk(item)}</code></li>
      })}
    </ul>
  )
}

const prose = (body: ReactNode) => (typeof body === "string" ? unbroken(body) : body)

/**
 * A list printed whole, every word of it on the sheet: nothing to choose and nothing to open. A
 * short one is a ledger, each key in the left column and its sentence beside it. A long one is set
 * as a colophon, in two columns read down and then across, each key standing over its note. The
 * one a link on the page pointed at (`landed`) has its key in crimson.
 */
function Ledger({ items, ids, landed }: { items: readonly Topic[]; ids: readonly string[]; landed: string | null }) {
  return (
    <dl className="tp-ledger" data-set={runsLong(items) ? "colophon" : undefined}>
      {items.map(([key, body], i) => (
        <div key={key} data-topic={ids[i]} data-landed={ids[i] === landed ? "" : undefined}>
          <dt>{key}</dt>
          <dd>{prose(body)}</dd>
        </div>
      ))}
    </dl>
  )
}
/**
 * What a tool does, behind tabs, each one printed whole: the things that work on the tab stops of
 * the character grid, then its honest limits and the notes its numbers need, every one of them on
 * the sheet with nothing to open. A panel is as tall as what it prints, and the page below glides
 * to its new place when a tab is turned.
 * `works` and `notes` are optional: a tool with a flags band of its own (bdu) shows the rest.
 *
 * Every limit and note has an anchor, `#limits-<its key>` (`#limits-binary-row`, or any start of
 * it: `#limits-binary`), and `#limits` is the limits tab: a link to one opens its tab, lands on
 * its note and turns that note's key crimson.
 */
export function WorksAndLimits({ works, limits, notes, limitsLabel }: {
  works?: string[]
  limits: Topic[]
  notes?: Topic[]
  limitsLabel?: string
}) {
  const hasWorks = !!works?.length
  const hasNotes = !!notes?.length
  const tabs: [WorksTab, string][] = [
    ...(hasWorks ? [["works", "supported"] as [WorksTab, string]] : []),
    ["limits", `${limitsLabel ?? "limits"} (${limits.length})`],
    ...(hasNotes ? [["notes", `bench notes (${notes!.length})`] as [WorksTab, string]] : []),
  ]
  const [tab, setTab] = useState<WorksTab>(hasWorks ? "works" : "limits")
  const rootRef = useRef<HTMLDivElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)

  // A tab turned by hand: the body glides from the height it had to the new panel's own, and the
  // panel comes in under it. A tab opened by a link is simply there, since the page lands on it.
  const [turned, setTurned] = useState(false)
  const was = useRef(0)
  const turn = (to: WorksTab) => {
    was.current = bodyRef.current?.offsetHeight ?? 0
    setTurned(true)
    setTab(to)
  }
  useIso(() => {
    const body = bodyRef.current
    const from = was.current
    was.current = 0
    if (!body || !from || from === body.offsetHeight || typeof body.animate !== "function") return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const glide = body.animate({ height: [`${from}px`, `${body.offsetHeight}px`] }, { duration: 300, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" })
    return () => glide.cancel()
  }, [tab])

  // One anchor a topic. A note that shares a limit's key says it is the note. They are names this
  // component answers to, not element ids: the browser would scroll to an id on its own, to a row
  // of a panel that is not showing yet.
  const ids = useMemo(() => {
    const taken = new Set<string>()
    const name = ([key]: Topic) => {
      let id = `limits-${topicSlug(key)}`
      while (taken.has(id)) id += "-note"
      taken.add(id)
      return id
    }
    return { limits: limits.map(name), notes: (notes ?? []).map(name) }
  }, [limits, notes])

  // An anchor in the address opens its tab, then the page lands on its note: at once when the
  // page arrives with it, and at the page's own pace when a link on the page is followed.
  const [landing, setLanding] = useState<{ topic: string | null; arriving: boolean } | null>(null)
  useEffect(() => {
    const read = (arriving: boolean) => {
      const hash = decodeURIComponent(window.location.hash.slice(1)).toLowerCase()
      if (hash === "limits") { setTab("limits"); setLanding({ topic: null, arriving }); return }
      if (!hash.startsWith("limits-")) return
      for (const list of ["limits", "notes"] as const) {
        const exact = ids[list].indexOf(hash)
        const i = exact >= 0 ? exact : ids[list].findIndex(id => id.startsWith(hash))
        if (i < 0) continue
        setTab(list)
        setLanding({ topic: ids[list][i]!, arriving })
        return
      }
    }
    const onHash = () => read(false)
    read(true)
    window.addEventListener("hashchange", onHash)
    return () => window.removeEventListener("hashchange", onHash)
  }, [ids])
  useIso(() => {
    const root = rootRef.current
    if (!landing || !root) return
    // A band that is itself #limits is the browser's to scroll to.
    if (landing.topic === null && document.getElementById("limits")) return
    // The band's own top, title and tabs included, when the note is in the window from there (the
    // wide sheet, a note near the head of its list); otherwise the note itself, as on a phone.
    const band = root.closest<HTMLElement>("section") ?? root
    const topic = landing.topic ? root.querySelector<HTMLElement>(`[data-topic="${landing.topic}"]`) : null
    const wide = window.matchMedia("(min-width: 641px)").matches
    const inWindow = !topic || topic.getBoundingClientRect().bottom - band.getBoundingClientRect().top <= window.innerHeight
    const target = topic && !(wide && inWindow) ? topic : band
    target.scrollIntoView({ block: "start", behavior: landing.arriving ? "instant" : "auto" })
  }, [landing])

  const list = (which: "limits" | "notes", items: Topic[]) => (
    <Ledger items={items} ids={ids[which]} landed={landing?.topic ?? null} />
  )
  const panel = (which: WorksTab, label: string, body: ReactNode) => (
    <div className="tp-works-panel" role="tabpanel" aria-label={label} data-current={tab === which ? "" : undefined}>{body}</div>
  )
  return (
    <div className="tp-works" ref={rootRef} data-turned={turned ? "" : undefined}>
      {tabs.length > 1 && (
        <div className="bs-charts-head bs-charts-head-only">
          <Tabs items={tabs} value={tab} onChange={turn} label="what it does and its honest limits" />
        </div>
      )}
      {/* Every panel is rendered so its text is in the page, and only the current one is shown. */}
      <div className="tp-works-body" ref={bodyRef}>
        {hasWorks ? panel("works", "works out of the box", <FlagGrid items={works!} />) : null}
        {panel("limits", limitsLabel ?? "honest limits", list("limits", limits))}
        {hasNotes ? panel("notes", "bench notes", list("notes", notes!)) : null}
      </div>
    </div>
  )
}/**
 * A WhyItem (same markup as BenchmarksPage's) with a richer description: inline links, or a plain
 * sentence whose flags and hyphenated names stay whole when it wraps.
 */
export function LinkedWhyItem({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="bp-why-item">
      <svg className="bp-ico" width={15} height={15} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="square" aria-hidden="true">
        {icon}
      </svg>
      <div>
        <div className="bp-why-title">{title}</div>
        <div className="bp-why-desc">{typeof children === "string" ? unbroken(children) : children}</div>
      </div>
    </div>
  )
}

/** Compact per-tool release notes pulled from the single-source-of-truth changelog feed. */
export function ReleaseNotesBand({ tool }: { tool: ChangelogTool }) {
  const entries = releasesForTool(tool)
  const latest = entries[0]
  if (!latest) return null
  return (
    <Band
      id="releases"
      label="Release notes"
      rail={<>
        <h2>release v{latest.version}</h2>
        <p>released {latest.date}.</p>
        <div className="bp-rail-facts">
          <div><span>history</span><a className="bg-inline-link" href={`/changelog#${tool}`}>all {tool} releases →</a></div>
          {latest.sumsUrl && <div><span>verify</span><a className="bg-inline-link" href={latest.sumsUrl}>SHA256SUMS.txt</a></div>}
        </div>
      </>}
    >
      <div className="rn-head">
        <span className="cl-ver">v{latest.version}</span>
        <BloodStamp className="cl-latest">latest</BloodStamp>
        <time className="cl-date" dateTime={latest.date}>{latest.date}</time>
      </div>
      <p className="cl-headline">{latest.headline}</p>
      <ul className="cl-items">
        {latest.items.map((item, idx) => (
          <li key={idx}>
            <span className={`cl-kind cl-kind-${item.kind}`}>{item.kind}</span>
            <span className="cl-item-text">{item.text}</span>
          </li>
        ))}
      </ul>
      <div className="rn-foot">
        <a href={`/changelog#${tool}`}>full changelog →</a>
        {latest.latestJsonUrl && <a href={latest.latestJsonUrl}>latest.json <OutArrow /></a>}
      </div>
    </Band>
  )
}

/** The five tools live today, as the family index prints them: slug, what it is, and the one number that sells it. */
/**
 * What closes a tool page: the family index, one hairline row a shipped tool (its slug, its role,
 * its number), the page's own row marked `here`, then one quiet way back. Automatically scales
 * to a 2-column grid once `LIVE_TOOLS.length > 6`.
 */
export function ToolCta({ current }: {
  current: string
  /** Not rendered: the index's return row replaced each page's own closing links. The dev-only pages still pass theirs. */
  children?: ReactNode
}) {
  return (
    <nav className="tp-index" data-many={LIVE_TOOLS.length > 6 ? "" : undefined} aria-label="Blood CLI tools">
      <p className="tp-index-head">
        <span>blood cli tools</span>
        <span>{LIVE_TOOLS.length} live today</span>
      </p>
      <ol>
        {LIVE_TOOLS.map((tool, i) => {
          const here = tool.href === current
          const row = (
            <>
              <span className="tp-index-n" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
              <span className="tp-index-slug">{tool.slug}</span>
              <span className="tp-index-role">{tool.role}</span>
              <span className="tp-index-stat">{tool.stat}</span>
              <span className="tp-index-go" aria-hidden="true">{here ? "here" : "→"}</span>
            </>
          )
          return (
            <li key={tool.href}>
              {here
                ? <span className="tp-index-row" aria-current="page">{row}</span>
                : <a className="tp-index-row" href={tool.href}>{row}</a>}
            </li>
          )
        })}
      </ol>
      <p className="tp-index-back">
        <a href="/">← blood-lang.org</a>
        <a href="/changelog">changelog</a>
        <a href="https://github.com/anomalyco/blood" target="_blank" rel="noopener">github <OutArrow /></a>
        <a href="/llms.txt">llms.txt</a>
      </p>
    </nav>
  )
}
