import { useEffect, useState } from "react"
import { playSfxIfUnlocked } from "./bloodSfx"
import { BloodStamp, CopyHint, useCopy } from "./bloodUi"
import {
  CHANGELOG_ENTRIES,
  CHANGELOG_TOOLS,
  type ChangelogTool,
  type ReleaseEntry,
} from "./changelogData"
import { OutArrow } from "./sheet"
import { Band, ToolMasthead, ToolShell } from "./ToolPrimitives"

type Filter = "all" | ChangelogTool

function hashFilter(): Filter {
  if (typeof window === "undefined") return "all"
  const raw = window.location.hash.replace(/^#/, "").trim().toLowerCase()
  if (!raw) return "all"
  const prefix = raw.split("-")[0] as ChangelogTool
  return CHANGELOG_TOOLS.some(t => t.tool === prefix) ? prefix : "all"
}

function UpgradeLine({ entry }: { entry: ReleaseEntry }) {
  const cmds: [string, string][] = []
  if (entry.install?.brew) cmds.push(["brew", entry.install.brew])
  if (entry.install?.curl) cmds.push(["curl", entry.install.curl])
  if (entry.install?.windows) cmds.push(["windows", entry.install.windows])
  const [tab, setTab] = useState(0)
  const active = cmds[tab] ?? cmds[0]
  const [copied, copy] = useCopy(active?.[1] ?? "")
  if (cmds.length === 0 || !active) return null

  return (
    <div className="cl-upgrade">
      <div className="cl-upgrade-tabs" role="tablist" aria-label={`Install or upgrade ${entry.tool}`}>
        {cmds.map(([k], i) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={i === tab}
            onClick={() => { setTab(i); playSfxIfUnlocked("tab") }}
          >
            {k}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="cl-upgrade-cmd"
        onClick={() => { copy(); playSfxIfUnlocked("copy") }}
        aria-label={`Copy ${entry.tool} install command`}
      >
        <span className="cl-prompt">{active[0] === "windows" ? "PS>" : "$"}</span>
        <span className="cl-cmd-text">{active[1]}</span>
        <CopyHint copied={copied} />
      </button>
    </div>
  )
}

export function ChangelogPage() {
  const [filter, setFilter] = useState<Filter>(() => hashFilter())
  const filterOrder: Filter[] = ["all", ...CHANGELOG_TOOLS.map(t => t.tool)]

  useEffect(() => {
    const onHash = () => setFilter(hashFilter())
    window.addEventListener("hashchange", onHash)
    return () => window.removeEventListener("hashchange", onHash)
  }, [])

  // Left/Right arrow navigation across tool filter tabs (consistent with chart tabs)
  useEffect(() => {
    if (filterOrder.length <= 1) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && t.closest("input, textarea, select, [contenteditable]")) return
      e.preventDefault()
      setFilter(cur => {
        const i = filterOrder.indexOf(cur)
        const next = filterOrder[(i + (e.key === "ArrowRight" ? 1 : -1) + filterOrder.length) % filterOrder.length]!
        playSfxIfUnlocked("tab")
        return next
      })
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [filterOrder.length])

  const shown = filter === "all"
    ? CHANGELOG_ENTRIES
    : CHANGELOG_ENTRIES.filter(e => e.tool === filter)

  const activeToolMeta = filter === "all"
    ? CHANGELOG_TOOLS[0]
    : CHANGELOG_TOOLS.find(t => t.tool === filter) ?? CHANGELOG_TOOLS[0]

  const mastCommands: Record<string, string> = {}
  if (activeToolMeta?.install.brew) mastCommands.brew = activeToolMeta.install.brew
  if (activeToolMeta?.install.curl) mastCommands.curl = activeToolMeta.install.curl
  if (activeToolMeta?.install.windows) mastCommands.windows = activeToolMeta.install.windows

  const selectFilter = (next: Filter) => {
    setFilter(next)
    playSfxIfUnlocked("tab")
    if (typeof window !== "undefined") {
      const targetHash = next === "all" ? "" : `#${next}`
      if (window.location.hash !== targetHash) {
        window.history.replaceState(null, "", `${window.location.pathname}${targetHash}`)
      }
    }
  }

  return (
    <ToolShell>
      <ToolMasthead
        title="Blood Changelog"
        commands={Object.keys(mastCommands).length > 0 ? mastCommands : { curl: "curl -fsSL https://blood-lang.org/install-bgrep.sh | sh" }}
        commandsLabel={activeToolMeta ? `Install or upgrade ${activeToolMeta.label}` : "Install or upgrade"}
        lead={<>
          Blood CLI releases. <BloodStamp>zero unsafe</BloodStamp>. installers use <code>/releases/&lt;tool&gt;/latest</code>.
          <span className="bg-lead-2"> re-run the installer to upgrade.</span>
        </>}
        facts={<>
          <p>
            <span>{CHANGELOG_ENTRIES.length} {CHANGELOG_ENTRIES.length === 1 ? "release" : "releases"}</span>
            <span>{CHANGELOG_TOOLS.map(t => t.label).join(" · ")}</span>
            <span>macOS · Linux · Windows</span>
          </p>
          <p>
            <a href="/changelog.json">changelog.json <OutArrow /></a>
            <a href="/changelog.md">changelog.md <OutArrow /></a>
            <a href="/bgrep">bgrep →</a>
            <a href="/">blood language</a>
          </p>
        </>}
      />

      <Band
        id="releases"
        label="Releases"
        first
        rail={<>
          <h2>releases</h2>
          <p>
            check each binary against its SHA-256 manifest.
          </p>
          <div className="bp-rail-facts">
            <div><span>feed</span><a className="bg-inline-link" href="/changelog.json">changelog.json</a> and <a className="bg-inline-link" href="/changelog.md">changelog.md</a></div>
            <div><span>upgrade</span>run <code>curl</code>, <code>irm</code>, or <code>brew upgrade</code></div>
          </div>
        </>}
      >
        <div className="cl-filters" role="tablist" aria-label="Filter changelog by tool">
          <button
            type="button"
            role="tab"
            aria-selected={filter === "all"}
            onClick={() => selectFilter("all")}
          >
            all <span className="cl-count">{CHANGELOG_ENTRIES.length}</span>
          </button>
          {CHANGELOG_TOOLS.map(t => {
            const count = CHANGELOG_ENTRIES.filter(e => e.tool === t.tool).length
            return (
              <button
                key={t.tool}
                type="button"
                role="tab"
                aria-selected={filter === t.tool}
                onClick={() => selectFilter(t.tool)}
              >
                {t.label} <span className="cl-count">{count}</span>
              </button>
            )
          })}
        </div>

        <ol className="cl-list">
          {shown.map(entry => {
            const meta = CHANGELOG_TOOLS.find(t => t.tool === entry.tool)
            return (
              <li key={entry.id} id={entry.id} className="cl-entry">
                <div className="cl-meta">
                  <div className="cl-ver-row">
                    <a className="cl-tool" href={meta?.href ?? "/"}>{entry.tool}</a>
                    <span className="cl-ver">v{entry.version}</span>
                    {entry.latest && <BloodStamp className="cl-latest">latest</BloodStamp>}
                  </div>
                  <time className="cl-date" dateTime={entry.date}>{entry.date}</time>
                  {entry.platforms && entry.platforms.length > 0 && (
                    <div className="cl-platforms">
                      {entry.platforms.map(platform => <span key={platform}>{platform}</span>)}
                    </div>
                  )}
                  <div className="cl-links">
                    {entry.sumsUrl && <a href={entry.sumsUrl}>SHA256SUMS.txt <OutArrow /></a>}
                    {entry.latestJsonUrl && <a href={entry.latestJsonUrl}>latest.json <OutArrow /></a>}
                  </div>
                </div>

                <div className="cl-body">
                  <p className="cl-headline">{entry.headline}</p>
                  <ul className="cl-items">
                    {entry.items.map((item, idx) => (
                      <li key={idx}>
                        <span className={`cl-kind cl-kind-${item.kind}`}>{item.kind}</span>
                        <span className="cl-item-text">{item.text}</span>
                      </li>
                    ))}
                  </ul>
                  <UpgradeLine entry={entry} />
                </div>
              </li>
            )
          })}
        </ol>
      </Band>
    </ToolShell>
  )
}