import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { type RowSpec, VoidBarsCanvas } from "./BenchCharts"
import { STATIC_TABS, type StaticTabId } from "./HomeBench"
import { type BloodMotion, BloodSpringPool, jsBenchSprings, loadBloodMotion } from "./bloodMotion"
import { BloodRoll } from "./bloodDom"
import { type MotionTokens, SITE_MOTION, tokenMotion } from "./rollModel"
import { InkFieldBg } from "./InkFieldBg"
import { BloodLockup, OutArrow, SheetFooter } from "./sheet"
import { WgpuChartCanvas, type WgpuTelemetry } from "./WgpuChartCanvas"
import "./landing.css"

const TABS: Array<[StaticTabId, string]> = [
  ["bgrep", "bgrep"],
  ["bcsv", "bcsv"],
  ["btoken", "btoken"],
  ["bdu", "bdu"],
  ["suite", "41-suite"],
]

interface Preset {
  id: string
  label: string
  motion: MotionTokens
}

/** The landing page's own motion first, then Kit's pkg/ui motion tokens. */
const PRESETS: Preset[] = [
  { id: "site", label: "site (1:1)", motion: SITE_MOTION },
  { id: "snap", label: "snap", motion: tokenMotion(0.25, 0) },
  { id: "swift", label: "swift", motion: tokenMotion(0.2, 0) },
  { id: "pop", label: "pop", motion: tokenMotion(0.25, 0.15) },
  { id: "morph", label: "morph", motion: tokenMotion(0.3, 0.16) },
  { id: "drift", label: "drift", motion: tokenMotion(0.65, 0) },
]

const ROW_H = 44
const SLOTS = [0, 1, 2, 3, 4, 5] as const
const STAGE_H = SLOTS.length * ROW_H
const INSTANT = tokenMotion(0.012, 0)

interface Bench {
  bloodMs: number
  jsMs: number
  bloodSum: number
  jsSum: number
  reps: number
}

/** Time fn by repeating it for at least 60 ms, so a coarse performance.now() still resolves it. */
function timeRepeated(fn: () => number): { ms: number; sum: number; reps: number } {
  let reps = 0
  let sum = 0
  const t0 = performance.now()
  do { sum = fn(); reps++ } while (performance.now() - t0 < 60 && reps < 2000)
  return { ms: (performance.now() - t0) / reps, sum, reps }
}

function runBench(m: BloodMotion): Bench {
  const blood = () => m.wasm.blood_bench_springs(1000, 60)
  const js = () => jsBenchSprings(1000, 60)
  blood(); js()
  const w1 = timeRepeated(blood)
  const j1 = timeRepeated(js)
  const j2 = timeRepeated(js)
  const w2 = timeRepeated(blood)
  return {
    bloodMs: Math.min(w1.ms, w2.ms),
    jsMs: Math.min(j1.ms, j2.ms),
    bloodSum: w1.sum,
    jsSum: j1.sum,
    reps: w1.reps + w2.reps,
  }
}

const fmtMs = (ms: number) => (ms >= 10 ? ms.toFixed(1) : ms >= 1 ? ms.toFixed(2) : ms.toFixed(3))
const fmtUs = (us: number) => (us >= 100 ? us.toFixed(0) : us >= 10 ? us.toFixed(1) : us.toFixed(2))

export function WasmMotionLab() {
  const [tabIdx, setTabIdx] = useState(0)
  const [dir, setDir] = useState<1 | -1>(1)
  const [presetIdx, setPresetIdx] = useState(0)
  const [blood, setBlood] = useState<BloodMotion | null>(null)
  const [pool, setPool] = useState<BloodSpringPool | null>(null)
  const [gpu, setGpu] = useState<WgpuTelemetry | null>(null)
  const [bench, setBench] = useState<Bench | null>(null)
  const [benchRunning, setBenchRunning] = useState(false)
  const [domState, setDomState] = useState({ springs: 0, awake: false })
  const [reduced, setReduced] = useState(false)

  const tabRef = useRef(0)
  const tabsRef = useRef<HTMLDivElement>(null)
  const lineRef = useRef<HTMLSpanElement>(null)
  const rowRefs = useRef<Array<HTMLDivElement | null>>([])
  const tracks = useRef<{ lineX: number; lineW: number; rows: number[] } | null>(null)
  const lastSlots = useRef<RowSpec[]>([...STATIC_TABS.bgrep.rows])

  const tabId = TABS[tabIdx]![0]
  const active = STATIC_TABS[tabId]
  for (let i = 0; i < active.rows.length; i++) lastSlots.current[i] = active.rows[i]!
  const preset = PRESETS[presetIdx]!
  const motion = reduced ? INSTANT : preset.motion

  const go = useCallback((next: number, delta?: 1 | -1) => {
    const cur = tabRef.current
    const target = ((next % TABS.length) + TABS.length) % TABS.length
    if (target === cur) return
    setDir(delta ?? (target > cur ? 1 : -1))
    tabRef.current = target
    setTabIdx(target)
  }, [])

  // Blood: one load for the page, one spring pool for every DOM motion on it.
  useEffect(() => {
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    let cancelled = false
    let made: BloodSpringPool | null = null
    void loadBloodMotion().then(m => {
      if (cancelled) return
      made = new BloodSpringPool(m, 1024)
      tracks.current = { lineX: made.alloc(0, 0.01), lineW: made.alloc(0, 0.01), rows: SLOTS.map(() => made!.alloc(1)) }
      setBlood(m)
      setPool(made)
    }).catch(() => { /* the static sheet stays readable */ })
    return () => {
      cancelled = true
      made?.dispose()
    }
  }, [])

  // Every DOM frame the pool drives: the tab underline and the row fades.
  useEffect(() => {
    if (!pool || !tracks.current) return
    const t = tracks.current
    const style = { line: "", rows: SLOTS.map(() => "") }
    const off = pool.onFrame(p => {
      const line = lineRef.current
      if (line) {
        const s = `translate3d(${p.x(t.lineX).toFixed(3)}px,0,0) scaleX(${Math.max(0.001, p.x(t.lineW)).toFixed(3)})`
        if (s !== style.line) { line.style.transform = s; line.style.opacity = "1"; style.line = s }
      }
      SLOTS.forEach(i => {
        const el = rowRefs.current[i]
        if (!el) return
        const a = Math.max(0, Math.min(1, p.x(t.rows[i]!)))
        const s = `${a.toFixed(3)}|${((1 - a) * -4).toFixed(2)}`
        if (s === style.rows[i]) return
        style.rows[i] = s
        el.style.opacity = a >= 0.999 ? "" : a.toFixed(3)
        el.style.transform = a >= 0.999 ? "" : `translate3d(0,${((1 - a) * -4).toFixed(2)}px,0)`
        el.style.pointerEvents = a > 0.5 ? "" : "none"
      })
    })
    pool.wake()
    return off
  }, [pool])

  // The underline follows the selected tab on the tab spring; a resize lands it at once.
  const placeLine = useCallback((animate: boolean) => {
    const t = tracks.current
    const tabs = tabsRef.current
    if (!pool || !t || !tabs) return
    const button = tabs.querySelectorAll<HTMLButtonElement>("button[role=tab]")[tabRef.current]
    if (!button) return
    const x = button.offsetLeft
    const w = button.offsetWidth
    if (animate && pool.x(t.lineW) > 0) {
      pool.set(t.lineX, x, motion.tab)
      pool.set(t.lineW, w, motion.tab)
    } else {
      pool.snap(t.lineX, x)
      pool.snap(t.lineW, w)
      pool.wake()
    }
  }, [pool, motion])

  useLayoutEffect(() => { placeLine(true) }, [tabIdx, placeLine])
  useEffect(() => {
    if (!pool) return
    const relayout = () => placeLine(false)
    window.addEventListener("resize", relayout)
    void document.fonts?.ready.then(relayout)
    return () => window.removeEventListener("resize", relayout)
  }, [pool, placeLine])

  // Rows past the suite's length fade up and out on the same crisp timing as bars.alpha in WebGPU.
  useEffect(() => {
    const t = tracks.current
    if (!pool || !t) return
    const barAlphaSpring = { duration: Math.min(0.20, motion.roll.duration), bounce: 0 }
    SLOTS.forEach(i => pool.set(t.rows[i]!, i < active.rows.length ? 1 : 0, barAlphaSpring, i * motion.stagger))
  }, [pool, tabIdx, active.rows.length, motion])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
      e.preventDefault()
      const delta = e.key === "ArrowRight" ? 1 : -1
      go(tabRef.current + delta, delta)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [go])

  const measure = useCallback(() => {
    if (!blood || benchRunning) return
    setBenchRunning(true)
    window.setTimeout(() => {
      setBench(runBench(blood))
      setBenchRunning(false)
    }, 30)
  }, [blood, benchRunning])

  useEffect(() => {
    if (!blood || bench) return
    const id = window.setTimeout(measure, 600)
    return () => window.clearTimeout(id)
  }, [blood, bench, measure])

  useEffect(() => {
    if (!pool) return
    const id = window.setInterval(() => setDomState({ springs: pool.liveLen / 8, awake: pool.awake }), 400)
    return () => window.clearInterval(id)
  }, [pool])

  const slots = SLOTS.map(i => (i < active.rows.length ? active.rows[i]! : lastSlots.current[i]!))
  const wasmKb = blood ? (blood.wasmBytes / 1024).toFixed(1) : "—"
  const checksumOk = bench ? Math.abs(bench.bloodSum - bench.jsSum) < 1e-3 * Math.max(1, Math.abs(bench.jsSum)) : false

  const colHead = (
    <div className="bs-col-head">
      <span className="bs-ch-left">workload</span>
      <span className="bs-ch-bar">
        <span className="bs-ch-blood">blood</span>
        <span className="bs-ch-rival">
          <BloodRoll pool={pool} value={`${active.rivalCol} (100%)`} dir={dir} motion={motion} align="right" />
        </span>
      </span>
      <span className="bs-ch-right">difference</span>
      <span className="bs-ch-right">blood</span>
      <span className="bs-ch-right">
        <BloodRoll pool={pool} value={active.rivalCol} dir={dir} motion={motion} align="right" />
      </span>
    </div>
  )

  return (
    <div className="blood-sheet bs-has-ink bs-full">
      <main className="bs-wide-main">
        <header className="bs-hero">
          <InkFieldBg />
          <BloodLockup href="/" />
          <h1 className="bs-sr-only">Blood motion</h1>
          <div className="bs-hero-sub">
            <p className="bs-hero-lead">
              live inspection of <code>blood_motion.wasm</code> ({wasmKb} kb · 0 imports · 0 unsafe) driving the site's WebGPU and DOM springs.
            </p>
          </div>
        </header>

        <section className="bs-band bs-band-first" aria-label="Blood motion">
          <div className="bs-rail bm-rail">
            <h2>blood motion</h2>
            <p>
              the landing page's benchmark chart, drawn twice from the same Blood springs. first, <code>blood_motion.wasm</code> encodes
              every bar and glyph for one WebGPU pass. second, the same springs move plain DOM spans.
            </p>
            <p className="bp-rail-note">the presets swap in <code>pkg/ui</code> motion tokens.</p>
            <div className="bp-rail-facts">
              <div><span>blood_motion.wasm</span>{wasmKb} kb · 0 imports · 0 unsafe{blood ? ` · loaded in ${blood.loadMs.toFixed(0)} ms` : ""}</div>
              <div><span>one spring</span>closed-form <code>ui.motion.sample</code>; velocity carries through every retarget</div>
              <div><span>site timing</span>rolls 0.16 s visual, digits 460 ms, bars k = 420, rows 22 ms apart</div>
            </div>
          </div>

          <div className="bs-body">
            <div className="bm-controls">
              <div className="bs-charts-head">
                <div className="bs-chart-tabs" role="tablist" aria-label="Benchmark suites (left and right arrows navigate)" ref={tabsRef}>
                  {TABS.map(([id, label], i) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={tabIdx === i}
                      data-current={tabIdx === i ? "" : undefined}
                      onClick={() => go(i)}
                    >
                      {label}
                    </button>
                  ))}
                  <span ref={lineRef} className="bs-tab-line bm-tab-line" aria-hidden="true" />
                </div>
                <span className="bs-rival-tag">
                  <BloodRoll pool={pool} value={active.rivalTitle} dir={dir} motion={motion} align="right" />
                </span>
              </div>
              <div className="bm-presets" role="radiogroup" aria-label="Motion preset">
                {PRESETS.map((p, i) => (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={presetIdx === i}
                    className="bs-pill"
                    data-active={presetIdx === i ? "" : undefined}
                    onClick={() => setPresetIdx(i)}
                  >
                    {p.label}
                  </button>
                ))}
                <span className="bm-preset-note">
                  {preset.id === "site"
                    ? "exactly the landing page"
                    : `${preset.motion.roll.duration.toFixed(2)} s${preset.motion.roll.bounce > 0 ? ` · bounce ${preset.motion.roll.bounce}` : ""}`}
                </span>
              </div>
            </div>

            <div className="bm-panel">
              <div className="bs-vis-kicker">
                <span><span className="bs-vis-accent">blood wasm → webgpu</span> · bars, labels and digit wheels encoded in Blood</span>
                <span>
                  {gpu?.backend === "unsupported"
                    ? "no webgpu adapter"
                    : gpu
                      ? `${gpu.quads} quads · ${gpu.glyphs} glyphs · one pass`
                      : "starting…"}
                </span>
              </div>
              {colHead}
              <div className="bs-stage" style={{ height: STAGE_H }}>
                <WgpuChartCanvas rows={active.rows} dir={dir} motion={motion} waveKey={tabId} onTelemetry={setGpu} />
              </div>
            </div>

            <div className="bm-panel">
              <div className="bs-vis-kicker">
                <span><span className="bs-vis-accent">blood wasm → dom</span> · the same springs writing translate3d</span>
                <span>{pool ? `${domState.springs} springs · ${domState.awake ? "moving" : "asleep, no frames"}` : "starting…"}</span>
              </div>
              {colHead}
              <div className="bs-stage" style={{ height: STAGE_H }}>
                <div className="bs-bar-anchor">
                  <div />
                  <VoidBarsCanvas rows={active.rows} waveKey={tabId} rowH={ROW_H} maxSlots={SLOTS.length} barHalfH={6} spring={motion.bar} stagger={motion.stagger} />
                  <div />
                  <div />
                  <div />
                </div>
                <div className="bs-rows-layer" style={{ height: STAGE_H }}>
                  {SLOTS.map(i => {
                    const r = slots[i]!
                    const delay = i * motion.stagger
                    return (
                      <div
                        key={i}
                        ref={el => { rowRefs.current[i] = el }}
                        className="bs-row-text"
                        style={{ height: ROW_H, top: i * ROW_H }}
                        aria-hidden={i >= active.rows.length}
                      >
                        <BloodRoll pool={pool} value={r.label} dir={dir} motion={motion} delay={delay} className="bs-lbl" />
                        <span aria-hidden="true" />
                        <span className={`bs-cell-right ${r.loss || r.muted ? "bs-gain-muted" : "bs-gain"}`}>
                          <BloodRoll pool={pool} value={r.gain} dir={dir} motion={motion} delay={delay} align="right" className="bs-metric-roll" />
                        </span>
                        <span className="bs-cell-right bs-val-blood">
                          <BloodRoll pool={pool} value={r.bloodVal} dir={dir} motion={motion} delay={delay} align="right" className="bs-metric-roll" />
                        </span>
                        <span className="bs-cell-right bs-val-rival">
                          <BloodRoll pool={pool} value={r.rivalVal} dir={dir} motion={motion} delay={delay} align="right" className="bs-metric-roll" />
                        </span>
                      </div>
                    )
                  })}
                </div>
              </div>
              <div className="bs-foot">
                <BloodRoll pool={pool} value={active.footLeft} dir={dir} motion={motion} className="bs-foot-left" />
                <a className="bs-foot-link bs-foot-detail" href={active.detailHref}>
                  <BloodRoll pool={pool} value={active.detailLabel} dir={dir} motion={motion} align="right" />
                  <OutArrow />
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="bs-band" aria-label="Speed">
          <div className="bs-rail">
            <h2>speed</h2>
            <p>
              one thousand springs, sixty frames each: Blood's closed form compiled to wasm32 against the same formula in
              JavaScript, timed in this browser. equal checksums mean the two curves agree.
            </p>
            <button type="button" className="bs-rail-link bm-run-again" disabled={!blood || benchRunning} onClick={measure}>
              {benchRunning ? "measuring…" : bench ? "measure again" : "measure"}
            </button>
          </div>
          <div className="bs-body">
            <div className="bs-stat-bar">
              <div className="bs-stat-cell">
                <span className="bs-stat-big bs-accent">{bench ? `${fmtMs(bench.bloodMs)} ms` : "—"}</span>
                <span className="bs-stat-l">blood wasm · 60,000 samples</span>
              </div>
              <div className="bs-stat-cell">
                <span className="bs-stat-big">{bench ? `${fmtMs(bench.jsMs)} ms` : "—"}</span>
                <span className="bs-stat-l">javascript · same formula</span>
              </div>
              <div className="bs-stat-cell">
                <span className="bs-stat-big bs-accent">
                  {bench ? `${(bench.jsMs / bench.bloodMs).toFixed(2)}× ${bench.jsMs >= bench.bloodMs ? "faster" : "slower"}` : "—"}
                </span>
                <span className="bs-stat-l">{bench ? `${((bench.bloodMs * 1e6) / 60000).toFixed(1)} ns per spring step` : "blood vs js"}</span>
              </div>
              <div className="bs-stat-cell">
                <span className="bs-stat-big">{bench ? (checksumOk ? "match" : "differ") : "—"}</span>
                <span className="bs-stat-l">{bench ? `${bench.bloodSum.toFixed(3)} vs ${bench.jsSum.toFixed(3)}` : "checksum"}</span>
              </div>
            </div>
            <div className="bp-kv-2col bm-kv">
              <div className="bp-kv-stack">
                <div><span>one blood frame (spring bank + bars)</span><strong>{gpu && gpu.backend === "webgpu" ? `${fmtUs(gpu.stepUs)} µs` : "—"}</strong></div>
                <div><span>one blood encode (quads + glyphs)</span><strong>{gpu && gpu.backend === "webgpu" ? `${fmtUs(gpu.emitUs)} µs` : "—"}</strong></div>
                <div><span>text runs on the gpu chart</span><strong>{gpu ? gpu.runs : "—"}</strong></div>
              </div>
              <div className="bp-kv-stack">
                <div><span>instances this frame</span><strong>{gpu ? `${gpu.quads} quads · ${gpu.glyphs} glyphs` : "—"}</strong></div>
                <div><span>dom springs</span><strong>{pool ? `${domState.springs} in one bank · ${domState.awake ? "stepping" : "asleep"}` : "—"}</strong></div>
                <div><span>timing method</span><strong>{bench ? `best of two batches, ${bench.reps} blood runs` : "batched, ≥ 60 ms per batch"}</strong></div>
              </div>
            </div>
          </div>
        </section>
      </main>
      <SheetFooter />
    </div>
  )
}