/**
 * /requiem-lab (dev only, :5295): the Requiem Audition Deck wrapped directly around the REAL
 * blood-lang.org homepage (`<RedactedDossierPage />`). Hold ←/→ to step the actual homepage tabs
 * and morph seamlessly into the selected track, or click ▶ Full Arc to watch the entire progression
 * run automatically through Bar 18 Freeze → Bar 19 White-Hot Charge → Bar 20 GPU Finale → Reverse
 * Ink-Mask Reveal. Collapse the sticky deck anytime for an unobstructed full-page view.
 *
 * Never shipped: `scripts/build-public-bgrep.ts` builds only public routes, and this route exists
 * only when `import.meta.env.DEV`.
 */
import { useEffect, useRef, useState } from "react"
import { hushTabSfx, setTabSfxGain } from "./bloodSfx"
import { auditionHemoAnimeChoirSolo, createHemoAnimeOpController, HEMO_ANIME_OP_ID, HEMO_ANIME_OP_META, type HemoAnimeOpId, stopAllHemoAnimeOp } from "./hemoAnimeOp"
import { activateHemoKawaiiMode, deactivateHemoKawaiiMode } from "./hemoKawaiiMode"
import { RedactedDossierPage } from "./RedactedDossierPage"
import type { BeatEvent, RequiemPhase, StemLevels, VariationCallbacks, VariationController, VariationId, VariationMeta } from "./requiemLabTypes"
import type { GpuBackend } from "./requiemGpu"
import { createStageFx, type FinaleKind, hemoKawaiiOn, type StageFx } from "./requiemStageFx"
import * as Variations from "./requiemVariations"
import { auditionExtraChoirSolo, createExtraVariationController, EXTRA_VARIATIONS, type ExtraVariationId, getExtraVariationMeta, stopAllExtraVariations } from "./requiemVariationsExtra"

type Gear = BeatEvent["gear"]
type Act = Exclude<RequiemPhase, "idle">

interface VariationsApi {
  getVariationMeta(id: VariationId): VariationMeta
  createVariationController(id: VariationId, cb: VariationCallbacks): VariationController
  stopAllVariations(): void
  auditionChoirSolo(id: VariationId): unknown
}
const V = Variations as unknown as VariationsApi

type LabId = VariationId | ExtraVariationId | HemoAnimeOpId
type LabController = Omit<VariationController, "id"> & { readonly id: LabId }
const EXTRA_IDS: readonly ExtraVariationId[] = EXTRA_VARIATIONS.map(v => v.id)
const EXTRA_SET = new Set<string>(EXTRA_IDS)
const isExtra = (id: LabId): id is ExtraVariationId => EXTRA_SET.has(id)
/** 08: Run #2, the anime encore (played from Kawaii Mode; its Bar 20 wipes back to the dark sheet). */
const isAnime = (id: LabId): id is HemoAnimeOpId => id === HEMO_ANIME_OP_ID
const IDS: readonly LabId[] = ["iron-abbey", "dies-irae", "catacomb", ...EXTRA_IDS, HEMO_ANIME_OP_ID]

const getLabMeta = (id: LabId): VariationMeta & { fxId: VariationId } => {
  if (isAnime(id)) return { ...HEMO_ANIME_OP_META, id: HEMO_ANIME_OP_META.fxStyle, fxId: HEMO_ANIME_OP_META.fxStyle }
  if (isExtra(id)) {
    const m = getExtraVariationMeta(id)
    return { ...m, id: m.fxStyle, fxId: m.fxStyle }
  }
  const m = V.getVariationMeta(id)
  return { ...m, fxId: m.id }
}

const stopEveryTrack = () => {
  V.stopAllVariations()
  stopAllExtraVariations()
  stopAllHemoAnimeOp()
}

const JUMPS: readonly { act: Act; label: string }[] = [
  { act: "leadin", label: "Lead-in (8th)" },
  { act: "lockin", label: "Lock-in (1x)" },
  { act: "doubletime", label: "Bar 4 · 2x" },
  { act: "choir", label: "Bar 8 · Choir" },
  { act: "rain", label: "Bar 12 · Storm" },
  { act: "freeze", label: "Bar 18 → Finale" },
]

const FINALES: readonly { kind: FinaleKind; label: string; name: string; title: string }[] = [
  { kind: "shatter", label: "01 GPU Shatter", name: "01 · gpu shatter", title: "White-hot drop cracks obsidian volcanic glass, holds, reverses home, cools white → red, and wipes back via GPU ink mask" },
  { kind: "bloom", label: "02 Arterial Bloom", name: "02 · arterial bloom", title: "Domain-warped curl-noise marbled ink plume billowing from the drop" },
  { kind: "caustic", label: "03 Crimson Caustic", name: "03 · crimson caustic", title: "Darkfield optical caustic interference filaments radiating from the drop" },
]

const FINALE_ACTS = new Set<RequiemPhase>(["freeze", "return", "verdict"])
const BACKEND_NAME: Record<GpuBackend, string> = { webgpu: "WebGPU", webgl2: "WebGL2" }

const CHOIR_SOLO: Record<LabId, string> = {
  "iron-abbey": "01 Sub Oktavist",
  "dies-irae": "02 Dies Irae",
  catacomb: "03 Byzantine",
  "acid-monastery": "04 Acid Unison",
  "phantom-synth": "05 Gothic",
  "sub-ritual": "06 Sub Oktavist",
  "infinite-blood": "07 Infinite Choir",
  "hemo-anime-op": "08 Ahh! Choir",
}

const GEAR_NAME: Record<Gear, string> = { "8th": "8TH", "1x": "1x", "2x": "2x DOUBLE", "1/2x": "1/2x HALF", "1/4x": "1/4x", still: "STILL" }
const ACT_NAME: Record<RequiemPhase, string> = {
  idle: "rest", leadin: "lead-in", lockin: "lock-in", doubletime: "double-time",
  choir: "choir", rain: "blood rain", freeze: "freeze", return: "return", verdict: "finale",
}
const furyOf = (p: RequiemPhase, b: number) => p !== "rain" ? "" : b >= 16 ? "APOCALYPSE" : b >= 14 ? "OVERDRIVE" : ""

const editable = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")

/** Step the real homepage's `.bs-chart-tabs` tablist by +1 or -1 without stealing focus. */
function stepHomeTab(root: HTMLElement | null, delta: 1 | -1): void {
  if (!root) return
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('.bs-chart-tabs button[role="tab"]')]
  if (tabs.length < 2) return
  const cur = tabs.findIndex(b => b.getAttribute("aria-selected") === "true")
  const next = ((cur < 0 ? 0 : cur) + delta + tabs.length) % tabs.length
  hushTabSfx(140)
  tabs[next]?.click()
}

const LAB_CSS = `
.rql-wrap{position:relative;min-height:100vh}
.rql-stage-pad{padding-bottom:205px}
.rql-stage-pad[data-collapsed]{padding-bottom:0}
.rql-deck{position:fixed;left:0;right:0;bottom:0;z-index:2147483640;display:grid;gap:7px;padding:10px 14px 12px;background:rgba(10,10,10,.95);border-top:1px solid #dc1f3a;font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:11px;color:#d8d8d8;backdrop-filter:blur(8px)}
.rql-vars{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
@media (min-width:1280px){.rql-vars{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media (max-width:900px){.rql-vars{grid-template-columns:1fr}}
.rql-var{display:grid;gap:2px;padding:5px 9px;text-align:left;background:transparent;border:1px solid #242424;color:inherit;cursor:pointer}
.rql-var:hover{border-color:#666}
.rql-var[aria-selected=true]{border-color:#dc1f3a;background:rgba(220,31,58,.08)}
.rql-var-top{display:flex;align-items:baseline;gap:7px;flex-wrap:wrap}
.rql-var-num{color:#dc1f3a;font-weight:700}
.rql-var-name{color:#fff;font-weight:700;letter-spacing:.06em}
.rql-var-bpm{color:#9a9a9a;font-size:10px}
.rql-var-live{margin-left:auto;display:flex;gap:5px;font-variant-numeric:tabular-nums}
.rql-badge{padding:1px 5px;border:1px solid #3a3a3a;color:#d8d8d8;font-size:10px;letter-spacing:.06em}
.rql-badge[data-hot]{background:#dc1f3a;border-color:#dc1f3a;color:#0a0a0a;font-weight:700}
.rql-var-sum{color:#8a8a8a;font-size:10px;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rql-fury{padding:4px 8px;border:1px solid #2a2a2a;color:#555;font-size:10px;letter-spacing:.08em;white-space:nowrap;font-weight:700}
.rql-fury[data-on]{border-color:#dc1f3a;color:#fff;background:#3a0510;animation:rql-fury .3s steps(2) infinite}
.rql-fury[data-on=APOCALYPSE]{background:#dc1f3a;color:#0a0a0a;font-weight:700;animation-duration:.16s}
@keyframes rql-fury{50%{background:#dc1f3a;color:#0a0a0a}}
.rql-row2{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.rql-k{color:#777;text-transform:uppercase;letter-spacing:.1em;font-size:10px;margin-right:2px}
.rql-btn{all:unset;box-sizing:border-box;cursor:pointer;padding:4px 8px;border:1px solid #2a2a2a;color:#d8d8d8;font-size:11px;letter-spacing:.05em;white-space:nowrap}
.rql-btn:hover{border-color:#dc1f3a;color:#fff}
.rql-btn:focus-visible{outline:1px solid #dc1f3a;outline-offset:2px}
.rql-btn[data-on]{background:#dc1f3a;border-color:#dc1f3a;color:#0a0a0a;font-weight:700}
.rql-btn[data-go]{border-color:#dc1f3a;color:#fff;font-weight:700}
.rql-gpu{margin-left:auto;display:flex;align-items:center;gap:5px}
.rql-status{margin-left:auto;display:flex;gap:10px;align-items:center;color:#9a9a9a;font-variant-numeric:tabular-nums;white-space:nowrap}
.rql-status b{color:#fff;font-weight:600}
.rql-status i{color:#dc1f3a;font-style:normal}
.rql-pill{position:fixed;right:14px;bottom:14px;z-index:2147483640;display:flex;align-items:center;gap:8px;padding:6px 11px;background:rgba(10,10,10,.92);border:1px solid #dc1f3a;color:#fff;font-family:"IBM Plex Mono",ui-monospace,monospace;font-size:11px;letter-spacing:.05em;cursor:pointer;backdrop-filter:blur(8px)}
.rql-pill:hover{background:#dc1f3a;color:#0a0a0a}
`

export function RequiemLabPage() {
  const stageRef = useRef<HTMLDivElement>(null)
  const fxRef = useRef<StageFx | null>(null)
  const ctrlRef = useRef<LabController | null>(null)
  const soloRef = useRef<{ stop?: () => void; readMeters?: () => StemLevels } | null>(null)
  const selRef = useRef<LabId>("infinite-blood")
  const holdRef = useRef(false)
  const holdDirRef = useRef<1 | -1>(1)
  const releasingRef = useRef(false)
  const live = useRef({ phase: "idle" as RequiemPhase, gear: "8th" as Gear, bar: 0 })
  const [sel, setSel] = useState<LabId>("infinite-blood")
  const [phase, setPhase] = useState<RequiemPhase>("idle")
  const [gear, setGear] = useState<Gear>("8th")
  const [bar, setBar] = useState(0)
  const [solo, setSolo] = useState<LabId | null>(null)
  const [holding, setHolding] = useState(false)
  const [fxStats, setFxStats] = useState("")
  const [backend, setBackend] = useState<GpuBackend | null>(null)
  const [finale, setFinaleState] = useState<FinaleKind>("shatter")
  const [collapsed, setCollapsed] = useState(false)
  const [kawaii, setKawaii] = useState(false)
  const finaleRef = useRef<FinaleKind>("shatter")

  const metas = IDS.map(id => ({ labId: id, ...getLabMeta(id) }))

  const show = (p: RequiemPhase, g: Gear, b: number) => {
    live.current = { phase: p, gear: g, bar: b }
    setPhase(p); setGear(g); setBar(b)
  }

  const stopSolo = () => {
    soloRef.current?.stop?.()
    soloRef.current = null
    setSolo(null)
  }

  const makeController = (id: LabId): LabController => {
    const fx = fxRef.current!
    const cb: VariationCallbacks = {
      onPhase: (p, b, g) => {
        if (ctrlRef.current !== ctrl) return
        show(p, g, b)
        fx.onPhase(p, b, g)
      },
      onBeat: ev => {
        if (ctrlRef.current !== ctrl) return
        if (ev.bar !== live.current.bar || ev.gear !== live.current.gear || ev.phase !== live.current.phase) {
          show(ev.phase, ev.gear, ev.bar)
        }
        // Cycle the real homepage tabs on the exact musical gear (8th in lead-in, 1x in lock-in,
        // 2x in double-time & overdrive, 1/2x in choir/storm, reverse 1x in return, still in freeze/finale).
        const dir = holdDirRef.current
        if (
          (ev.phase === "leadin" && ev.step16 % 2 === 0) ||
          (ev.phase === "lockin" && ev.step16 % 4 === 0) ||
          (ev.phase === "doubletime" && ev.step16 % 2 === 0) ||
          (ev.phase === "choir" && ev.step16 % 8 === 0) ||
          (ev.phase === "rain" && (ev.bar >= 14 ? ev.step16 % 2 === 0 : ev.step16 % 8 === 0))
        ) {
          stepHomeTab(stageRef.current, dir)
        } else if (ev.phase === "return" && ev.step16 % 4 === 0) {
          stepHomeTab(stageRef.current, (dir === 1 ? -1 : 1))
        }
        fx.onBeat(ev)
      },
      onStop: () => {
        if (ctrlRef.current !== ctrl) return
        ctrlRef.current = null
        releasingRef.current = false
        setTabSfxGain(1)
        fx.release()
        setKawaii(hemoKawaiiOn())
        show("idle", live.current.gear, live.current.bar)
      },
    }
    const ctrl: LabController = isAnime(id)
      ? createHemoAnimeOpController(cb)
      : isExtra(id)
        ? createExtraVariationController(id, cb)
        : V.createVariationController(id, cb)
    return ctrl
  }

  const play = (act: Act) => {
    const fx = fxRef.current
    if (!fx) return
    stopSolo()
    setTabSfxGain(0)
    hushTabSfx(300)
    // 08 is Run #2: it starts from Kawaii Mode (summoned here if a Run #1 finale hasn't yet) and
    // its Bar 20 wipe hands back the dark sheet, so one click auditions Kawaii → Anime OP → Dark.
    const anime = isAnime(selRef.current)
    if (anime && !hemoKawaiiOn()) { activateHemoKawaiiMode(); setKawaii(true) }
    fx.setVariation(getLabMeta(selRef.current))
    fx.setFinale(finaleRef.current)
    let c = ctrlRef.current
    const cp = c?.getPhase()
    if (c && c.id === selRef.current && cp !== "idle" && cp !== "verdict" && !releasingRef.current) {
      fx.setAnimeEncore(anime)
      fx.listen()
      c.jumpTo(act)
    } else {
      releasingRef.current = false
      c?.stop()
      stopEveryTrack()
      fx.reset()
      fx.setAnimeEncore(anime)
      fx.listen()
      c = makeController(selRef.current)
      ctrlRef.current = c
      c.start(act)
    }
    const mine = c
    window.setTimeout(() => {
      if (ctrlRef.current !== mine) return
      const p = mine.getPhase()
      if (p !== fx.phase) { fx.onPhase(p, live.current.bar, live.current.gear); show(p, live.current.gear, live.current.bar) }
    }, 420)
  }

  const stop = () => {
    releasingRef.current = false
    ctrlRef.current?.stop()
    ctrlRef.current = null
    stopSolo()
    stopEveryTrack()
    fxRef.current?.reset()
    setTabSfxGain(1)
    holdRef.current = false
    setHolding(false)
    show("idle", "8th", 0)
  }

  const replay = (act: Act) => {
    releasingRef.current = false
    ctrlRef.current?.stop()
    ctrlRef.current = null
    fxRef.current?.reset()
    play(act)
  }

  const pickFinale = (kind: FinaleKind) => {
    finaleRef.current = kind
    setFinaleState(kind)
    fxRef.current?.setFinale(kind)
    const p = live.current.phase
    if (p === "idle" || FINALE_ACTS.has(p)) replay("freeze")
  }

  const select = (id: LabId) => {
    selRef.current = id
    setSel(id)
    fxRef.current?.setVariation(getLabMeta(id))
    if (isAnime(id) && !hemoKawaiiOn()) {
      activateHemoKawaiiMode()
      setKawaii(true)
    }
    const p = live.current.phase
    if (p !== "idle" && p !== "verdict") {
      releasingRef.current = false
      ctrlRef.current?.stop()
      ctrlRef.current = null
      stopEveryTrack()
      fxRef.current?.reset()
      play(p)
    } else if (solo) {
      choirSolo(id)
    }
  }

  const choirSolo = (id: LabId) => {
    releasingRef.current = false
    ctrlRef.current?.stop()
    ctrlRef.current = null
    stopSolo()
    stopEveryTrack()
    fxRef.current?.reset()
    show("idle", "still", 0)
    const handle = (isAnime(id) ? auditionHemoAnimeChoirSolo() : isExtra(id) ? auditionExtraChoirSolo(id) : V.auditionChoirSolo(id)) as { stop?: () => void; readMeters?: () => StemLevels } | (() => void) | undefined | null
    soloRef.current = typeof handle === "function" ? { stop: handle } : (handle ?? {})
    setSolo(id)
  }

  useEffect(() => {
    const root = stageRef.current
    if (!root) return
    const fx = createStageFx({
      root,
      meta: getLabMeta(selRef.current),
      meters: () => ctrlRef.current?.readMeters() ?? soloRef.current?.readMeters?.() ?? null,
    })
    fx.setFinale(finaleRef.current)
    fxRef.current = fx

    // Hold ← or → on the REAL homepage: step the real tabs and morph seamlessly into the selected
    // track's 24-step lead-in, which then runs automatically all the way to the Bar 20 Finale!
    const onDown = (e: KeyboardEvent) => {
      if ((e.key !== "ArrowRight" && e.key !== "ArrowLeft") || e.metaKey || e.ctrlKey || e.altKey || editable(e.target)) return
      e.preventDefault()
      e.stopImmediatePropagation()
      const dir: 1 | -1 = e.key === "ArrowRight" ? 1 : -1
      holdDirRef.current = dir
      if (!holdRef.current) {
        holdRef.current = true
        setHolding(true)
        const c = ctrlRef.current
        if (!c || c.getPhase() === "idle") {
          // If Kawaii Mode is active, holding ←/→ launches Run #2 (08 HEMO ANIME OP) automatically!
          if (hemoKawaiiOn() && !isAnime(selRef.current)) {
            selRef.current = HEMO_ANIME_OP_ID
            setSel(HEMO_ANIME_OP_ID)
          }
          play("leadin")
        } else if (c.id !== selRef.current) {
          play("leadin")
        }
      }
    }
    const onUp = (e: KeyboardEvent) => {
      if ((e.key !== "ArrowRight" && e.key !== "ArrowLeft") || !holdRef.current) return
      e.preventDefault()
      e.stopImmediatePropagation()
      holdRef.current = false
      setHolding(false)
      // Once you're already in the Freeze/Return/Finale climax, let it play out automatically!
      if (FINALE_ACTS.has(live.current.phase)) return
      if (ctrlRef.current) releasingRef.current = true
      ctrlRef.current?.release()
      fx.release()
    }
    const onBlur = () => { if (holdRef.current) stop() }
    window.addEventListener("keydown", onDown, true)
    window.addEventListener("keyup", onUp, true)
    window.addEventListener("blur", onBlur)

    let raf = 0
    let statsAt = 0
    const loop = (ms: number) => {
      raf = requestAnimationFrame(loop)
      if (ms - statsAt > 250) {
        statsAt = ms
        const s = fx.stats()
        setFxStats(s.armed ? `ink ${String(s.particles).padStart(4, " ")} · ${String(s.fps).padStart(2, " ")} fps` : "")
        setBackend(s.backend)
        setKawaii(hemoKawaiiOn())
      }
    }
    raf = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener("keydown", onDown, true)
      window.removeEventListener("keyup", onUp, true)
      window.removeEventListener("blur", onBlur)
      ctrlRef.current?.stop()
      ctrlRef.current = null
      soloRef.current?.stop?.()
      soloRef.current = null
      stopEveryTrack()
      setTabSfxGain(1)
      fx.reset()
      fxRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const playing = phase !== "idle"
  const hotGear = gear === "2x" || gear === "still"
  const fury = playing ? furyOf(phase, bar) : ""

  return (
    <div className="rql-wrap">
      <style>{LAB_CSS}</style>
      <div className="rql-stage-pad" ref={stageRef} data-collapsed={collapsed ? "" : undefined}>
        <RedactedDossierPage />
      </div>

      {collapsed ? (
        <button type="button" className="rql-pill" data-rqfx-noledge="" data-rqfx-sacred="" onClick={() => setCollapsed(false)}>
          <span>LAB DECK</span>
          {playing && <span>· {ACT_NAME[phase]} · BAR {bar}</span>}
        </button>
      ) : (
        <div className="rql-deck" data-rqfx-noledge="" data-rqfx-sacred="" aria-label="Requiem audition deck">
          <div className="rql-vars" role="tablist" aria-label="Variation">
            {metas.map((m, i) => {
              const on = m.labId === sel
              return (
                <button key={m.labId} type="button" role="tab" aria-selected={on} className="rql-var" onClick={() => select(m.labId)} title={m.tagline}>
                  <span className="rql-var-top">
                    <span className="rql-var-num">{String(i + 1).padStart(2, "0")}</span>
                    <span className="rql-var-name">{m.name.toUpperCase()}</span>
                    <span className="rql-var-bpm">{m.bpm} BPM · {m.key}</span>
                    {on && (
                      <span className="rql-var-live">
                        <span className="rql-badge" data-hot={playing && hotGear ? "" : undefined}>{solo ? "SOLO" : playing ? GEAR_NAME[gear] : "--"}</span>
                        <span className="rql-badge" data-hot={fury ? "" : undefined}>BAR {playing ? String(bar).padStart(2, " ") : "--"}</span>
                      </span>
                    )}
                  </span>
                  <span className="rql-var-sum">{m.grooveSummary}</span>
                  <span className="rql-var-sum">{m.choirName}</span>
                </button>
              )
            })}
          </div>

          <div className="rql-row2">
            <span className="rql-k">play</span>
            <button type="button" className="rql-btn" data-go="" onClick={() => play("leadin")} title="Plays automatically from Lead-in all the way through Bar 18 Freeze → Bar 19 Charge → Bar 20 GPU Finale">▶ Full Arc (Auto → Finale)</button>
            {JUMPS.map(j => (
              <button key={j.act} type="button" className="rql-btn" data-on={phase === j.act || (j.act === "freeze" && (phase === "return" || phase === "verdict")) ? "" : undefined} onClick={() => play(j.act)}>
                {j.label}
              </button>
            ))}
            <span className="rql-fury" data-on={fury || undefined} title="Bar 12 storm turns to overdrive at bar 14 and apocalypse at bar 16">
              {fury === "APOCALYPSE" ? "BAR 16+ APOCALYPSE" : "BAR 14+ OVERDRIVE"}
            </span>
            <button type="button" className="rql-btn" onClick={stop}>■ Stop</button>
            <button type="button" className="rql-btn" data-on={kawaii ? "" : undefined} onClick={() => {
              if (hemoKawaiiOn()) {
                deactivateHemoKawaiiMode(); setKawaii(false)
                if (isAnime(selRef.current) && live.current.phase === "idle") { selRef.current = "infinite-blood"; setSel("infinite-blood") }
              } else {
                activateHemoKawaiiMode(); setKawaii(true)
                if (live.current.phase === "idle") { selRef.current = HEMO_ANIME_OP_ID; setSel(HEMO_ANIME_OP_ID) }
              }
            }}>{kawaii ? "♥ Kawaii: ON" : "♡ Kawaii: OFF"}</button>
            <button type="button" className="rql-btn" style={{ marginLeft: "auto" }} onClick={() => setCollapsed(true)}>Hide Deck</button>
          </div>

          <div className="rql-row2" role="group" aria-label="Bar 20 finale">
            <span className="rql-k">finale (auto at bar 20)</span>
            {FINALES.map(f => (
              <button key={f.kind} type="button" className="rql-btn" data-on={finale === f.kind ? "" : undefined} aria-pressed={finale === f.kind} onClick={() => pickFinale(f.kind)} title={f.title}>
                {f.label}
              </button>
            ))}
            <button type="button" className="rql-btn" onClick={() => replay("freeze")} title="Quick preview: Bar 18 bullet time → Bar 19 white-hot charge → Bar 20 Finale">Preview 18→20</button>
            <span className="rql-gpu" data-backend={backend ?? undefined}>
              <span className="rql-k">gpu</span>
              <span className="rql-badge" data-hot={backend === "webgpu" ? "" : undefined}>{backend ? BACKEND_NAME[backend] : "…"}</span>
            </span>
          </div>

          <div className="rql-row2">
            <span className="rql-k">solo choir</span>
            {IDS.map(id => (
              <button key={id} type="button" className="rql-btn" data-on={solo === id ? "" : undefined} onClick={() => choirSolo(id)}>
                {CHOIR_SOLO[id]}
              </button>
            ))}
            <span className="rql-status">
              <span><i>{holding ? "holding →" : "hold ←/→"}</i> real tabs</span>
              <span>act <b>{solo ? "choir solo" : ACT_NAME[phase]}</b></span>
              {fxStats && <span>{fxStats}</span>}
              <span>finale <b>{FINALES.find(f => f.kind === finale)!.name}</b></span>
            </span>
          </div>
        </div>
      )}
    </div>
  )
}