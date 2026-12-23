import { type KeyboardEvent, useMemo, useRef, useState } from "react"
import { type BarDatum, type TabSpec, VoidBarsCanvas, useChartRow, useSectionKeys } from "./BenchCharts"
import { BAWK } from "./bawkSpec"
import { BDU } from "./bduSpec"
import { BFD } from "./bfdSpec"
import { BGREP } from "./bgrepSpec"
import { BJQ } from "./bjqSpec"
import { BloodRoll } from "./bloodDom"
import { playSfx } from "./bloodSfx"
import { BloodMetricVal, BloodSlotRow, BloodStamp, BloodTabSpot, BloodText, suggestTravel, useBloodPool, useTabStrip } from "./bloodUi"
import { EFFECTS_PLANS, EffectsVisSim } from "./EffectsVisSim"
import { Tabs } from "./FeatureSections"
import { InkFieldBg } from "./InkFieldBg"
import { useGrooveRack } from "./grooveRack"
import { useNarrowSim } from "./inkSim"
import { PROOF_PLANS, type ProofMode, ProofVisSim } from "./ProofVisSim"
import { STORE_NODES, StoreWaveSim, storeBfs } from "./StoreWaveSim"
import { SITE_MOTION } from "./rollModel"
import { mib, pair, rate } from "./rows"
import { BloodLockup, OutArrow, SheetFooter } from "./sheet"
import "./landing.css"

const ROW_H = 44
const MAX_ROWS = 6
const ROW_STAGGER = 0.018

const ms1 = { d: 1 }
const rss1 = { ...mib, d: 1 }

/** The five tools live today, each with a chart of its own page: the same rows, the same numbers. bawk's is its
    one-rival table against mawk, whose workload names fit this chart's label column. */
const LIVE: readonly { slug: string; href: string; spec: TabSpec }[] = [
  { slug: "bgrep", href: "/bgrep", spec: BGREP.rg },
  { slug: "bfd", href: "/bfd", spec: BFD.time },
  { slug: "bdu", href: "/bdu", spec: BDU.linux },
  { slug: "bjq", href: "/bjq", spec: BJQ.jq },
  { slug: "bawk", href: "/bawk", spec: BAWK.linux },
]

/**
 * The two Blood tools still to come, as tabs of real verified numbers and bars whose names stay
 * under ink. No unreleased tool name, workload label or rival name exists anywhere in this module
 * or the public JS bundle.
 */
const SIBLINGS = [
  {
    id: "s1", n: 4, seed: 11, rivalCh: 5,
    lens: [11, 12, 13, 10, 12, 15],
    rows: [
      pair("", 29.84, 34.70, ms1),
      pair("", 27.41, 33.81, ms1),
      pair("", 30.86, 39.14, ms1),
      pair("", 51.01, 74.87, ms1),
      pair("", 24.09, 33.98, ms1),
      pair("", 358, 469, { d: 0, unit: " kb", win: "× smaller" }),
    ],
  },
  {
    id: "s2", n: 6, seed: 23, rivalCh: 8,
    lens: [15, 15, 16, 15, 15, 16],
    rows: [
      pair("", 6.39, 111.7, { d: 1, gd: 1 }),
      pair("", 12.09, 417.0, { d: 1, gd: 1 }),
      rate("", 149.1, 64.4),
      rate("", 74.9, 57.3),
      rate("", 761.6, 630.31, { d: 0 }),
      pair("", 23.6, 315, { ...rss1, rd: 0, gd: 1 }),
    ],
  },
] as const
/** Coarse matte hand-inked redaction bar (`#bs-stamp-ink`). */
function InkBar({ ch, seed = 11 }: { ch: number; seed?: number }) {
  const cut = seed % 4
  const filter = `url(#bs-stamp-ink${cut ? `-${cut + 1}` : ""})`
  return <span className="rd-ink-bar" style={{ width: `${ch}ch`, ["--bs-stamp-ink" as string]: filter }} aria-hidden="true" />
}

/**
 * The five live tools' real charts, then two tabs of real numbers whose names stay under ink.
 * While the arrow-key groove is in full bloom the chart is its rack (grooveRack.ts) on every tab:
 * the kit's stems in the open, the bars their meters. The ink is back the moment the music stops.
 */
function SystemsSpeedChart() {
  const [tab, setTab] = useState(0)
  const stripRef = useTabStrip(tab)
  const pool = useBloodPool()
  const prev = useRef(0)
  const dir = useRef<1 | -1>(1)
  if (tab !== prev.current) {
    dir.current = tab > prev.current ? 1 : -1
    prev.current = tab
  }
  /** The live tool the chart shows; on an inked tab, the live one picked last. */
  const lastLive = useRef(0)
  if (tab < LIVE.length) lastLive.current = tab
  const live = LIVE[lastLive.current]!
  const spec = live.spec
  const rack = useGrooveRack(spec, MAX_ROWS)
  const sibling = tab >= LIVE.length ? SIBLINGS[tab - LIVE.length]! : null
  /** A sibling tab's names are under ink, except while the rack has the chart. */
  const inked = sibling !== null && rack === null
  const activeRows = rack ? rack.rows : sibling ? sibling.rows : spec.rows
  const rows: BarDatum[] = [...activeRows]
  const row = useChartRow(ROW_H)
  const stageH = MAX_ROWS * row.rowH
  const pick = (next: number) => { suggestTravel(tab, next); setTab(next) }

  return (
    <div className="bs-charts">
      <div className="bs-charts-head bs-charts-head-only">
        <div className="bs-chart-tabs" role="tablist" aria-label="Blood CLI tools, live and upcoming" ref={stripRef}>
          {LIVE.map((l, i) => (
            <button key={l.slug} type="button" role="tab" aria-selected={tab === i} data-current={tab === i ? "" : undefined} onClick={() => pick(i)}>
              {l.slug}
            </button>
          ))}
          {SIBLINGS.map((s, i) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              className="rd-tab-bar"
              aria-label="upcoming Blood tool"
              aria-selected={tab === LIVE.length + i}
              data-current={tab === LIVE.length + i ? "" : undefined}
              onClick={() => pick(LIVE.length + i)}
            >
              <InkBar ch={s.n} seed={s.seed} />
            </button>
          ))}
          <BloodTabSpot />
        </div>
        {/* The rival and machine the live tool's numbers were measured on, in the chart head's own quiet ink. */}
        <span className="bs-rival-tag rd-machine" data-on={sibling === null ? "" : undefined} aria-hidden={sibling !== null ? true : undefined}>
          {spec.rivalTitle}
        </span>
      </div>

      <div className="bs-col-head">
        <span className="bs-ch-left">
          <BloodText text={rack?.workloadCol ?? spec.workloadCol ?? "workload"} />
        </span>
        <span className="bs-ch-bar">
          <span className="bs-ch-blood">blood</span>
          <span className="bs-ch-rival rd-swap-cell rd-swap-right">
            <span className="rd-swap-layer" data-on={!inked ? "" : undefined}><BloodText text={rack?.rivalHead ?? spec.rivalHead ?? `${spec.rivalCol} (100%)`} align="right" /></span>
            <span className="rd-swap-layer" data-on={inked ? "" : undefined}><InkBar ch={sibling?.rivalCh ?? 6} seed={107} /></span>
          </span>
        </span>
        <span className="bs-ch-right"><BloodText text={rack?.gainCol ?? "difference"} align="right" /></span>
        <span className="bs-ch-right"><BloodText text={rack?.bloodCol ?? "blood"} align="right" /></span>
        <span className="bs-ch-right rd-swap-cell rd-swap-right">
          <span className="rd-swap-layer" data-on={!inked ? "" : undefined}><BloodText text={rack?.rivalCol ?? spec.rivalCol} align="right" /></span>
          <span className="rd-swap-layer" data-on={inked ? "" : undefined}><InkBar ch={sibling?.rivalCh ?? 5} seed={127} /></span>
        </span>
      </div>

      <div className="bs-stage" style={{ height: stageH }}>
        <div className="bs-bar-anchor">
          <div />
          <VoidBarsCanvas rows={rows} waveKey={String(tab)} rowH={row.rowH} barCy={row.barCy} maxSlots={MAX_ROWS} barHalfH={row.barHalfH} spring={SITE_MOTION.bar} stagger={SITE_MOTION.stagger} viz={rack !== null} />
          <div />
          <div />
          <div />
        </div>
        <div className="bs-rows-layer" style={{ height: stageH }}>
          {Array.from({ length: MAX_ROWS }, (_, i) => {
            const visible = i < activeRows.length
            const r = visible ? activeRows[i]! : spec.rows[i]
            if (!r) return null
            const delay = i * ROW_STAGGER
            const maskLen = sibling ? (sibling.lens[i] ?? 12) : Math.max(7, Math.min(16, r.label.length))
            const openLabel = rack ? r.label : spec.rows[i]?.label ?? r.label
            return (
              <BloodSlotRow
                key={i}
                visible={visible}
                delay={delay}
                className="bs-row-text"
                style={{ height: row.rowH, top: i * row.rowH, pointerEvents: visible ? "auto" : "none" }}
                aria-hidden={!visible}
              >
                <span className="bs-lbl rd-swap-cell">
                  <span className="rd-swap-layer" data-on={!inked ? "" : undefined}>
                    <BloodRoll pool={pool} value={openLabel} dir={dir.current} motion={SITE_MOTION} delay={delay} />
                  </span>
                  <span className="rd-swap-layer" data-on={inked ? "" : undefined} aria-hidden="true">
                    <InkBar ch={maskLen} seed={211 + i * 19} />
                  </span>
                </span>
                <span aria-hidden="true" />
                <span className={`bs-cell-right ${r.loss || r.muted ? "bs-gain-muted" : "bs-gain"}`}>
                  <BloodMetricVal value={r.gain} />
                </span>
                <span className="bs-cell-right bs-val-blood">
                  <BloodMetricVal value={r.bloodVal} />
                </span>
                <span className="bs-cell-right bs-val-rival">
                  <BloodMetricVal value={r.rivalVal} />
                </span>
              </BloodSlotRow>
            )
          })}
        </div>
      </div>

      <div className="bs-foot">
        <span className="bs-foot-left">
          <BloodText text={rack ? rack.footLeft : sibling ? "unreleased benchmarks" : spec.footLeft} />
        </span>
        <span className="bs-foot-right">
          <BloodStamp href={live.href} className="rd-cta-stamp">try {live.slug}</BloodStamp>
        </span>
      </div>
    </div>
  )
}

/* ---------- Band 2 · Next week (the three pillars as tabs over one fixed stage) ---------- */

type Pillar = "effects" | "proof" | "store"

/** One plain sentence per pillar. No code is shown on this page, so none has to be inked out. */
const PILLARS: readonly { id: Pillar; title: string; say: string; hint: string }[] = [
  {
    id: "effects",
    title: "typed effects",
    say: "functions declare which services they use. tests can replace the filesystem or clock at compile time.",
    hint: "click save_note or Net",
  },
  {
    id: "proof",
    title: "refinement types",
    say: "the compiler removes bounds and overflow checks it can prove redundant.",
    hint: "click to compare",
  },
  {
    id: "store",
    title: "millisecond rechecks",
    say: "Blood caches checks and tests per function, so it can recheck an edit in milliseconds.",
    hint: "click any function",
  },
]
const PILLAR_TABS: [Pillar, string][] = PILLARS.map(p => [p.id, p.title])

/**
 * Ink laid over a label inside a live diagram. The diagrams are the full site's own, and three
 * of their labels spell a token the teaser keeps under wraps. The same matte ink covers exactly
 * those cells, placed in the diagram's own units so it holds at every width.
 */
interface Plan { w: number; h: number }

function InkMask({ plan, x, y, w, h, on = true, seed = 0 }: { plan: Plan; x: number; y: number; w: number; h: number; on?: boolean; seed?: number }) {
  const pct = (v: number) => `${(v * 100).toFixed(3)}%`
  const cut = seed % 4
  return (
    <span
      className="rd-mask"
      data-on={on ? "" : undefined}
      style={{
        left: pct(x / plan.w), top: pct(y / plan.h), width: pct(w / plan.w), height: pct(h / plan.h),
        ["--bs-stamp-ink" as string]: `url(#bs-stamp-ink${cut ? `-${cut + 1}` : ""})`,
      }}
      aria-hidden="true"
    />
  )
}

type Wiring = "test" | "prod" | "net"
const NO_RENAMES: Readonly<Record<number, boolean>> = {}
const noop = () => {}

function NextWeekBand() {
  const [pillar, setPillar] = useState<Pillar>("effects")
  const [wiring, setWiring] = useState<Wiring>("test")
  const [proof, setProof] = useState<ProofMode>("proved")
  const [edited, setEdited] = useState(1)
  // One ink wave per diagram: it replays on its own clicks and each time its tab is opened.
  const [waves, setWaves] = useState<Record<Pillar, number>>({ effects: 0, proof: 0, store: 0 })
  const replay = (id: Pillar) => setWaves(w => ({ ...w, [id]: w[id] + 1 }))
  // The masks sit in the same plan the diagrams draw (wide, or stacked on a phone).
  const narrow = useNarrowSim()
  const fx = narrow ? EFFECTS_PLANS.narrow : EFFECTS_PLANS.wide
  const pf = narrow ? PROOF_PLANS.narrow : PROOF_PLANS.wide

  const pickPillar = (next: Pillar) => { setPillar(next); replay(next) }
  const pickWiring = (next: Wiring) => { playSfx("tick", next === "net" ? 4 : next === "prod" ? 2 : 0); setWiring(next); replay("effects") }
  const cycleProof = () => { playSfx("tick"); setProof(m => (m === "proved" ? "naive" : m === "naive" ? "rust" : "proved")); replay("proof") }
  const pickFunction = (id: number) => { playSfx("drop", id); setEdited(id); replay("store") }
  const onProofKey = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return
    e.preventDefault()
    cycleProof()
  }

  const hops = useMemo(() => storeBfs(edited), [edited])
  const callers = Math.max(0, hops.filter(h => h < 99).length - 1)
  const fnName = STORE_NODES[edited]!.name
  const tally =
    pillar === "effects"
      ? wiring === "net" ? "undeclared effect · compile error"
        : wiring === "test" ? "in-memory handlers · static dispatch · 0 temp dirs"
        : "direct OS calls · monomorphized · 0 vtable dispatch"
    : pillar === "proof"
      ? proof === "proved" ? "3 checks proved away · 0 runtime traps · 0 unsafe"
        : proof === "naive" ? "3 runtime checks left: 2 bounds, 1 overflow"
        : "same machine code · 3 unsafe blocks"
    : callers === 0 ? `${fnName}: 0 callers · only its tests rerun`
    : `${fnName} + ${callers} ${callers === 1 ? "caller" : "callers"} + reached tests  (cargo: whole crate)`
  const current = PILLARS.find(p => p.id === pillar)!
  const on = (id: Pillar) => (pillar === id ? "" : undefined)

  return (
    <section id="next" className="bs-band" aria-label="Next week: typed effects, refinement types, millisecond rechecks">
      <div className="bs-rail">
        <h2>next week</h2>
        <p>the compiler ships with the language reference.</p>
      </div>
      <div className="bs-body bs-explain">
        <div className="bs-charts-head bs-charts-head-only">
          <Tabs label="The language, next week" items={PILLAR_TABS} value={pillar} onChange={pickPillar} />
        </div>
        {/* Every pillar stays mounted and they trade places by light alone: the band never changes height. */}
        <div className="rd-stack rd-says">
          {PILLARS.map(p => <p key={p.id} className="rd-layer" data-on={on(p.id)} aria-hidden={pillar !== p.id}>{p.say}</p>)}
        </div>
        <div className="rd-stack">
          <div className="rd-layer rd-fit" data-on={on("effects")} inert={pillar !== "effects"}>
            <div className="rd-masked">
              <EffectsVisSim
                mode="swap"
                env={wiring === "prod" ? "prod" : "test"}
                tryNet={wiring === "net"}
                faultStep={4}
                wave={waves.effects}
                onToggleEnv={pickWiring}
                onTryNet={() => pickWiring("net")}
                onPickFault={noop}
              />
              <InkMask plan={fx} {...fx.needsCell} seed={1} />
              <InkMask plan={fx} {...fx.netNeedsCell} on={wiring === "net"} seed={2} />
            </div>
          </div>
          <div className="rd-layer rd-fit" data-on={on("proof")} inert={pillar !== "proof"}>
            <div className="rd-masked rd-click" role="button" tabIndex={0} aria-label="Compare proved, naive and unsafe" onClick={cycleProof} onKeyDown={onProofKey}>
              <ProofVisSim mode={proof} wave={waves.proof} />
              <InkMask plan={pf} {...pf.simdCell} seed={3} />
            </div>
          </div>
          <div className="rd-layer rd-fit" data-on={on("store")} inert={pillar !== "store"}>
            <StoreWaveSim cycle="sig" selected={edited} hops={hops} wave={waves.store} renamed={NO_RENAMES} onPick={pickFunction} />
          </div>
        </div>
        <div className="bs-foot">
          <span className="bs-foot-left"><BloodText text={tally} /></span>
          <span className="bs-foot-right rd-hint"><BloodText text={current.hint} align="right" /></span>
        </div>
      </div>
    </section>
  )
}

export function RedactedDossierPage() {
  useSectionKeys()

  return (
    <div className="blood-sheet bs-has-ink bs-full bs-home rd-page">
      <main className="bs-wide-main">
        <header id="top" className="bs-hero">
          <InkFieldBg />
          <BloodLockup />
          <h1 className="bs-sr-only">Blood: bgrep, bfd, bdu, bjq and bawk. compiler and docs next week.</h1>

          <div className="bs-hero-sub">
            <p className="bs-hero-lead">
              Blood compiles to <BloodStamp>native code</BloodStamp> and wasm with <BloodStamp>zero unsafe</BloodStamp> and no garbage collector.{" "}
              <BloodStamp>refinement types</BloodStamp> prove bounds at compile time. <BloodStamp>typed effects</BloodStamp> declare which services a function uses.
            </p>
            {/* The lead's four stamps are the hero's only crimson: the status is one plain line. */}
            <p className="rd-status">
              <a href="/bgrep"><code>bgrep</code></a>, <a href="/bfd"><code>bfd</code></a>, <a href="/bdu"><code>bdu</code></a>,{" "}
              <a href="/bjq"><code>bjq</code></a> and <a href="/bawk"><code>bawk</code></a> are written in Blood. the compiler and docs arrive next week.
            </p>
            <div className="bs-install-inline rd-install-redacted" aria-label="Blood compiler install, under ink until the release">
              <div className="bs-install-bar">
                <div className="bs-tabs rd-tabs-redacted" aria-hidden="true">
                  <InkBar ch={4} seed={71} />
                  <InkBar ch={4} seed={79} />
                  <InkBar ch={6} seed={83} />
                </div>
                <a className="bs-install-link" href="https://github.com/anomalyco/blood" target="_blank" rel="noopener">github <OutArrow /></a>
              </div>
              <div className="rd-slot">
                <div className="bs-command rd-command-redacted" aria-hidden="true">
                  <span className="rd-prompt">$</span>
                  <InkBar ch={31} seed={97} />
                </div>
                <a className="bs-install-link" href="#bench">5 tools live ↓</a>
              </div>
            </div>
          </div>
        </header>

        <section id="bench" className="bs-band bs-band-first" aria-label="Systems speed">
          <div className="bs-rail">
            <h2>benchmarks</h2>
            <p>
              benchmarks against Rust, C and Go implementations.
            </p>
          </div>
          <div className="bs-body">
            <SystemsSpeedChart />
          </div>
        </section>

        <NextWeekBand />
      </main>

      <SheetFooter home />
    </div>
  )
}