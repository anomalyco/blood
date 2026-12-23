import { type MouseEvent, type ReactNode, useState } from "react"
import { useSectionKeys } from "./BenchCharts"
import { BenchCharts } from "./HomeBench"
import { BloodStamp, BloodTabSpot, BloodText, CopyHint, suggestTravel, useBloodPool, useCopy } from "./bloodUi"
import { EffectsBand, ProofBand, StoreBand, ToolchainBand } from "./FeatureSections"
import { glideTo } from "./glide"
import { InkFieldBg } from "./InkFieldBg"
import { BloodLockup, OutArrow, SheetFooter } from "./sheet"
import "./landing.css"

const INSTALLS = {
  curl: "curl -fsSL https://blood-lang.org/install | sh",
  brew: "brew install anomalyco/tap/blood",
} as const
type Manager = keyof typeof INSTALLS
const MANAGERS = Object.keys(INSTALLS) as Manager[]

/** A 14 px risograph mark beside an idea's title: one stroke weight, red ink, no fill. */
function Mark({ children }: { children: ReactNode }) {
  return (
    <svg className="bs-idea-ico" width={14} height={14} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="square" aria-hidden="true">
      {children}
    </svg>
  )
}

/** Where a click on one of the hero's stamps puts its band's title, in px down the window. */
const TITLE_AT = 96

/**
 * The line under the wordmark: one sentence, its four claims stamped in the drop's crimson. A
 * stamp dips a pixel under the press (landing.css) and the page glides to the band that shows
 * the claim.
 */
function HeroLead() {
  const pool = useBloodPool()
  const jump = (e: MouseEvent<HTMLAnchorElement>) => {
    const band = document.getElementById((e.currentTarget.getAttribute("href") ?? "").slice(1))
    if (!band) return
    e.preventDefault()
    const title = band.querySelector(".bs-rail h2") ?? band
    const most = Math.max(0, document.documentElement.scrollHeight - window.innerHeight)
    glideTo(pool, Math.min(most, Math.max(0, Math.round(title.getBoundingClientRect().top + window.scrollY - TITLE_AT))))
  }
  const stamp = (href: string, text: string) => <BloodStamp href={href} onClick={jump}>{text}</BloodStamp>
  return (
    <p className="bs-hero-lead">
      Blood compiles to <span className="bs-lead-keep">{stamp("#bench", "native code")}</span> and wasm. it has {stamp("#effects", "typed effects")},{" "}
      {stamp("#proof", "zero unsafe")} and no garbage collector. the {stamp("#store", "typed store")} rechecks edits in milliseconds.
    </p>
  )
}
interface Idea { title: string; mark: ReactNode; body: ReactNode; href: string; link: string }

/** The rest of Blood in four lines, each with the page that explains it. */
const IDEAS: Idea[] = [
  {
    title: "applications",
    mark: <><polyline points="3 4 7 8 3 12" /><line x1="9" y1="12" x2="13" y2="12" /></>,
    body: <>native CLIs, servers, tokenizers, UIs and compilers.</>,
    href: "/why",
    link: "why blood",
  },
  {
    title: "ownership",
    mark: <><circle cx="8" cy="3.5" r="1.5" /><circle cx="4" cy="12.5" r="1.5" /><circle cx="12" cy="12.5" r="1.5" /><line x1="7.3" y1="5" x2="4.7" y2="11" /><line x1="8.7" y1="5" x2="11.3" y2="11" /></>,
    body: <>values have one owner. <code>mut</code> marks a mutable borrow and <code>move</code> transfers ownership. the compiler inserts frees.</>,
    href: "/syntax",
    link: "syntax",
  },
  {
    title: "self-hosted",
    mark: <><path d="M13 8a5 5 0 1 1-1.5-3.5" /><polyline points="13 2.5 13 5.5 10 5.5" /></>,
    body: <>the compiler builds itself from 197k lines of Blood.</>,
    href: "/internal-architecture",
    link: "internals",
  },
  {
    title: "pre-alpha",
    mark: <><circle cx="8" cy="8" r="5.5" /><line x1="8" y1="5" x2="8" y2="8.5" /><line x1="8" y1="10.6" x2="8" y2="11.2" /></>,
    body: <>version 0.0.1. syntax and store formats may change.</>,
    href: "https://github.com/anomalyco/blood",
    link: "github",
  },
]

export function LandingPage() {
  const [mgr, setMgr] = useState<Manager>("curl")
  const [copied, copyCommand] = useCopy(INSTALLS[mgr])
  useSectionKeys()

  return (
    <div className="blood-sheet bs-has-ink bs-full bs-home">
      <main className="bs-wide-main">
        <header className="bs-hero">
          <InkFieldBg />
          <BloodLockup />
          <h1 className="bs-sr-only">Blood</h1>

          <div className="bs-hero-sub">
            <HeroLead />
            <div className="bs-install-inline">
              <div className="bs-install-bar">
                <div className="bs-tabs" role="tablist" aria-label="Install with">
                  {MANAGERS.map((name, i) => (
                    <button
                      key={name}
                      type="button"
                      role="tab"
                      aria-selected={mgr === name}
                      data-current={mgr === name ? "" : undefined}
                      onClick={() => { suggestTravel(MANAGERS.indexOf(mgr), i); setMgr(name) }}
                    >
                      {name}
                    </button>
                  ))}
                  <BloodTabSpot />
                </div>
                <a className="bs-install-link" href="https://github.com/anomalyco/blood" target="_blank" rel="noopener">github <OutArrow /></a>
              </div>
              <div className="bs-command" onClick={copyCommand} title="Click to copy">
                <BloodText text={`$ ${INSTALLS[mgr]}`} />
                <CopyHint copied={copied} />
              </div>
            </div>
          </div>
        </header>

        {/* Systems speed */}
        <section id="bench" className="bs-band bs-band-first" aria-label="Systems speed">
          <div className="bs-rail">
            <h2>benchmarks</h2>
            <p>native and wasm32 builds vs Rust and C, including <code>unsafe</code> AVX2.</p>
          </div>
          <div className="bs-body">
            <BenchCharts />
          </div>
        </section>

        <EffectsBand />
        <ProofBand />
        <StoreBand />
        <ToolchainBand />

        {/* In short: the rest of the language, one link each. The coda: it has no number. */}
        <section className="bs-band bs-band-coda" aria-label="In short">
          <div className="bs-rail">
            <h2>language</h2>
          </div>
          <div className="bs-body bs-explain">
            <dl className="bs-ideas">
              {IDEAS.map(idea => (
                <div key={idea.title} className="bs-idea">
                  <dt><Mark>{idea.mark}</Mark>{idea.title}</dt>
                  <dd>
                    {idea.body}
                    {" "}
                    {/* A page of this site is an arrow along; another site is the arrow out. */}
                    <a className="bs-idea-link" href={idea.href}>{idea.href.startsWith("/") ? `${idea.link} →` : <>{idea.link} <OutArrow /></>}</a>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>

      <SheetFooter home />

    </div>
  )
}