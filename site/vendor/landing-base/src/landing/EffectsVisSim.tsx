import { useEffect, useLayoutEffect, useRef } from "react"
import { playArcGlide, playResolveNote, playSfxIfUnlocked } from "./bloodSfx"
import { reducedMotion, simClock, useNarrowSim } from "./inkSim"
import "./sims.css"

/*
 * Interactive printed-sheet visualization for TYPED EFFECTS (`needs` + `provide`):
 *
 *   swap handlers     `save_note` declares `needs { Fs, Clock }`. Toggle between real OS handlers
 *                     and in-memory test handlers (`MemFs`, `FixedClock`) — ink pulses flow through
 *                     only the declared ports, while clicking `Net` hits a compile-time `✕` barrier
 *                     because `Net` is not in `needs`.
 *
 *   fault injection   5 disk ops inside `kv.commit`. Click any step (1..5) to cut power (`EIO`) at
 *                     that exact op: the crimson wave stops at the fault, drops into the recovery
 *                     swoop (`reboot -> replay wal -> db valid ✓`), and updates `eio_at:` live.
 */

export type EffectMode = "swap" | "faults"
export type HandlerEnv = "test" | "prod"

const G = { w: 880, h: 210, font: 15.5, ch: 9.3 }
const f = (v: number) => +v.toFixed(1)

function jitter(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return (s - Math.floor(s)) * 2 - 1
}

function sketchCubic(
  x0: number, y0: number,
  x1: number, y1: number,
  x2: number, y2: number,
  x3: number, y3: number,
  seed: number,
  wobble = 1.9,
): { d: string; ghost: string; arrow: string; len: number } {
  const steps = 14
  const pts: [number, number][] = []
  const gpts: [number, number][] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, mt = 1 - t
    const x = mt * mt * mt * x0 + 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t * x3
    const y = mt * mt * mt * y0 + 3 * mt * mt * t * y1 + 3 * mt * t * t * y2 + t * t * t * y3
    const env = Math.sin(Math.PI * t)
    const jx = jitter(seed * 19 + i * 3.1) * wobble * env
    const jy = jitter(seed * 29 + i * 5.7) * wobble * env
    pts.push([x + jx, y + jy])
    gpts.push([x - jx * 0.75 + jitter(seed + i * 7) * 1.0 * env, y + jy * 0.65 + jitter(seed + i * 11) * 1.0 * env])
  }
  const toPath = (arr: [number, number][]) => {
    let d = `M ${f(arr[0]![0])} ${f(arr[0]![1])}`
    for (let i = 1; i < arr.length - 1; i++) {
      const mx = (arr[i]![0] + arr[i + 1]![0]) * 0.5
      const my = (arr[i]![1] + arr[i + 1]![1]) * 0.5
      d += ` Q ${f(arr[i]![0])} ${f(arr[i]![1])} ${f(mx)} ${f(my)}`
    }
    const last = arr[arr.length - 1]!
    return `${d} L ${f(last[0])} ${f(last[1])}`
  }
  let len = 0
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1])
  }
  const tip = pts[pts.length - 1]!
  const prev = pts[pts.length - 3]!
  const ang = Math.atan2(tip[1] - prev[1], tip[0] - prev[0])
  const ah = 7.5
  const a1x = tip[0] - Math.cos(ang - 0.46) * ah
  const a1y = tip[1] - Math.sin(ang - 0.46) * ah
  const a2x = tip[0] - Math.cos(ang + 0.50) * (ah * 0.92)
  const a2y = tip[1] - Math.sin(ang + 0.50) * (ah * 0.92)
  const arrow = `M ${f(a1x)} ${f(a1y)} Q ${f((a1x + tip[0]) * 0.5)} ${f((a1y + tip[1]) * 0.5 - 0.6)} ${f(tip[0])} ${f(tip[1])} L ${f(a2x)} ${f(a2y)}`
  return { d: toPath(pts), ghost: toPath(gpts), arrow, len }
}

/* ---------- Geometry ----------
 * Two plans share every label and stroke: the wide sheet (880 units across) and a phone plan
 * (360 across) that stacks the same graph down the page, so it fits a 328px column at a legible
 * size instead of scrolling sideways. useNarrowSim picks one; the engine reads it from `live`.
 */
interface Pt { x: number; y: number }
interface Cell { x: number; y: number; w: number; h: number }
type Stroke = ReturnType<typeof sketchCubic>

export const FAULT_OPS = [
  { step: 1, label: "open" },
  { step: 2, label: "wal" },
  { step: 3, label: "fsync" },
  { step: 4, label: "page" },
  { step: 5, label: "rename" },
] as const
const PORT_INFO = [
  { id: "fs",    name: "Fs",    testH: "MemFs (ram)",       prodH: "SystemFs (disk)",  allowed: true },
  { id: "clock", name: "Clock", testH: "FixedClock (1700)", prodH: "SystemClock (os)", allowed: true },
  { id: "net",   name: "Net",   testH: "blocked at compile", prodH: "blocked at compile", allowed: false },
] as const
const REC_LABELS = ["reboot", "replay wal", "db valid"] as const
const SUB_CH = 13 * 0.6 // the Net row's 13-unit type

export interface EffectsPlan {
  w: number
  h: number
  narrow: boolean
  fn: Pt & { label: string }
  /** Baseline start of `needs { Fs, Clock }`. */
  fnSub: Pt
  ports: (Pt & (typeof PORT_INFO)[number])[]
  handlerX: number
  /** Baseline start of the Net row's note and error. */
  netNote: Pt
  swapLeft: Stroke[]
  swapRight: Stroke[]
  barrier: string
  ops: (Pt & (typeof FAULT_OPS)[number])[]
  /** Where an op's `op N` index sits, and where the faulted op's `EIO` goes. */
  stepAt: (op: Pt) => Pt
  eioAt: ((op: Pt) => Pt) | null
  faultEdges: Stroke[]
  rec: (Pt & { label: string })[]
  recEdges: Stroke[]
  crashArc: (step: number) => Stroke
  validCheck: string
  /** Cells over the word `needs` under save_note and at the end of the Net error. */
  needsCell: Cell
  netNeedsCell: Cell
}

function effectsPlan(narrow: boolean): EffectsPlan {
  const fn = narrow ? { label: "save_note", x: 24, y: 26 } : { label: "save_note", x: 30, y: 102 }
  const fnSub = narrow ? { x: fn.x + 9 * G.ch + 24, y: fn.y + 4 } : { x: fn.x - 4, y: fn.y + 30 }
  const portX = narrow ? 84 : 344
  const portY = narrow ? [92, 150, 208] : [42, 102, 164]
  const ports = PORT_INFO.map((p, i) => ({ ...p, x: portX, y: portY[i]! }))
  const handlerX = narrow ? 194 : 562
  const net = ports[2]!
  const netNote = narrow ? { x: net.x, y: net.y + 27 } : { x: net.x + 56, y: Math.round(net.y + G.font * 0.34) }

  const swapLeft = ports.map((p, i) => {
    const x3 = p.allowed ? p.x - 16 : p.x - 42
    const y3 = p.y
    if (narrow) {
      // Down from under the stamp, then out to the right into each port.
      const x0 = fn.x + 14 + (i - 1) * 4, y0 = fn.y + 17
      return sketchCubic(x0, y0, x0, y0 + (y3 - y0) * 0.62, x0 + (x3 - x0) * 0.25, y3, x3, y3, 31 + i * 7, 1.6)
    }
    const x0 = fn.x + fn.label.length * G.ch + 16
    const y0 = fn.y + (i - 1) * 5
    const dx = x3 - x0
    return sketchCubic(x0, y0, x0 + dx * 0.36, y0 + (y3 - y0) * 0.12, x0 + dx * 0.62, y3 - (y3 - y0) * 0.1, x3, y3, 31 + i * 7, 2.0)
  })
  const swapRight = ports.slice(0, 2).map((p, i) => {
    const x0 = p.x + p.name.length * G.ch + 16
    const x3 = handlerX - 16
    const dx = x3 - x0
    const arch = (i === 0 ? -7 : 7) * (narrow ? 0.5 : 1)
    return sketchCubic(x0, p.y, x0 + dx * 0.34, p.y + arch, x0 + dx * 0.68, p.y - arch * 0.6, x3, p.y, 61 + i * 11, narrow ? 1.3 : 1.8)
  })
  // Hand-drawn X barrier before undeclared `Net`
  const bx = net.x - 28, by = net.y
  const barrier = `M ${f(bx - 5)} ${f(by - 5)} L ${f(bx + 5)} ${f(by + 5)} M ${f(bx + 5)} ${f(by - 5)} L ${f(bx - 5)} ${f(by + 5)}`

  // Fault injection: one row of disk ops over one recovery row, or on a phone two columns read
  // downward, the ops on the left and the recovery on the right.
  const opX = [34, 194, 350, 526, 696]
  const ops = FAULT_OPS.map((op, i) => narrow ? { ...op, x: 58, y: 30 + i * 54 } : { ...op, x: opX[i]!, y: 58 })
  const recPos = narrow ? [{ x: 204, y: 84 }, { x: 204, y: 165 }, { x: 204, y: 246 }] : [{ x: 214, y: 162 }, { x: 424, y: 162 }, { x: 668, y: 162 }]
  const rec = REC_LABELS.map((label, i) => ({ label, ...recPos[i]! }))
  const down = (a: Pt, b: Pt, seed: number, bow: number) => {
    const x = a.x + 12, y0 = a.y + 16, y3 = b.y - 17, dy = y3 - y0
    return sketchCubic(x, y0, x + bow, y0 + dy * 0.35, x - bow * 0.5, y0 + dy * 0.65, x, y3, seed, 1.0)
  }
  const across = (a: Pt & { label: string }, b: Pt, i: number, seed: number, arch: number) => {
    const x0 = a.x + a.label.length * G.ch + 16
    const x3 = b.x - 16
    const dx = x3 - x0
    return sketchCubic(x0, a.y, x0 + dx * 0.35, a.y + arch, x0 + dx * 0.65, b.y - arch * 0.5, x3, b.y, seed + i, 1.7)
  }
  const faultEdges = ops.slice(0, -1).map((op, i) => narrow
    ? down(op, ops[i + 1]!, 101 + i * 9, i % 2 === 0 ? -3 : 3)
    : across(op, ops[i + 1]!, 0, 101 + i * 9, i % 2 === 0 ? -6 : 6))
  const recEdges = rec.slice(0, -1).map((n, i) => narrow
    ? down(n, rec[i + 1]!, 141 + i * 13, i === 0 ? 3 : -3)
    : across(n, rec[i + 1]!, 0, 141 + i * 13, i === 0 ? 7 : -6))
  const crashArc = (step: number) => {
    const op = ops[Math.max(0, Math.min(ops.length - 1, step - 1))]!
    const target = rec[0]!
    const x3 = target.x - 16, y3 = target.y
    if (narrow) {
      const x0 = op.x + op.label.length * G.ch + 14, y0 = op.y + 2
      return sketchCubic(x0, y0, x0 + 40, y0, x3 - 48, y3, x3, y3, 181 + step * 7, 1.8)
    }
    const x0 = op.x + op.label.length * G.ch * 0.5
    const y0 = op.y + 19
    return sketchCubic(x0, y0, x0, y0 + 54, x3 - 54, y3 - 26, x3, y3, 181 + step * 7, 2.2)
  }
  // Delicate, proportional checkmark beside `db valid`
  const last = rec[2]!
  const vx = last.x + last.label.length * G.ch + 10, vy = last.y
  const validCheck = `M ${f(vx)} ${f(vy + 0.5)} L ${f(vx + 3.2)} ${f(vy + 3.8)} L ${f(vx + 9.2)} ${f(vy - 4.2)}`

  const subBase = Math.round(fnSub.y)
  return {
    w: narrow ? 360 : G.w,
    h: narrow ? 268 : G.h,
    narrow, fn, fnSub, ports, handlerX, netNote, swapLeft, swapRight, barrier,
    ops,
    stepAt: narrow ? op => ({ x: 8, y: Math.round(op.y + G.font * 0.34) }) : op => ({ x: op.x, y: Math.round(op.y - 19) }),
    eioAt: narrow ? op => ({ x: 8, y: Math.round(op.y + 19) }) : null,
    faultEdges, rec, recEdges, crashArc, validCheck,
    needsCell: { x: fnSub.x - 3, y: subBase - 11, w: 41, h: 15 },
    netNeedsCell: { x: netNote.x + 28 * SUB_CH - 3.4, y: Math.round(netNote.y) - 12, w: 45, h: 16 },
  }
}

export const EFFECTS_PLANS = { wide: effectsPlan(false), narrow: effectsPlan(true) } as const

const unit = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (v: number) => v * v * (3 - 2 * v)
const easeOut = (v: number) => 1 - (1 - v) ** 2.6

interface Live {
  mode: EffectMode
  env: HandlerEnv
  tryNet: boolean
  faultStep: number
  crashLen: number
  plan: EffectsPlan
}

function startEngine(box: HTMLElement, live: Live): { fire(): void; dispose(): void } {
  const svg = box.querySelector("svg")!
  const still = reducedMotion()
  let t = Infinity
  const cues = new Set<string>()
  const once = (key: string, fn: () => void) => {
    if (cues.has(key)) return
    cues.add(key)
    fn()
  }

  const draw = (el: SVGPathElement | null, len: number, p: number) => {
    if (!el) return
    el.style.strokeDasharray = `${f(len + 2)}`
    el.style.strokeDashoffset = `${f((len + 2) * (1 - p))}`
    el.style.visibility = p > 0 ? "visible" : "hidden"
  }

  const nibLayer = (el: SVGPathElement | null, len: number, raw: number, segLen: number, baseOpacity: number) => {
    if (!el) return
    const tailExtra = Math.max(0.28, segLen / Math.max(len, 1))
    if (raw <= 0 || raw >= 1 + tailExtra) {
      el.style.visibility = "hidden"
      el.style.opacity = ""
      return
    }
    const head = easeOut(Math.min(1, raw)) * len
    const absorb = raw > 1 ? smooth(unit((raw - 1) / tailExtra)) : 0
    const tail = raw <= 1 ? Math.max(0, head - segLen) : head - segLen * (1 - absorb)
    const span = Math.max(0, head - tail)
    if (span < 0.4) { el.style.visibility = "hidden"; return }
    const enter = unit(raw / 0.1)
    const cool = 1 - absorb * absorb
    el.style.strokeDasharray = `${f(span)} ${f(len + segLen + 8)}`
    el.style.strokeDashoffset = `${f(-tail)}`
    el.style.opacity = `${f(baseOpacity * enter * cool)}`
    el.style.visibility = "visible"
  }

  const paintNib = (selPrefix: string, len: number, raw: number) => {
    const wLen = Math.min(44, Math.max(16, len * 0.24))
    const gLen = Math.min(20, Math.max(8, len * 0.11))
    const nLen = Math.min(6.5, Math.max(3, len * 0.038))
    nibLayer(svg.querySelector<SVGPathElement>(`${selPrefix}-wake`), len, raw, wLen, 0.46)
    nibLayer(svg.querySelector<SVGPathElement>(`${selPrefix}-glow`), len, raw, gLen, 0.78)
    nibLayer(svg.querySelector<SVGPathElement>(`${selPrefix}-nib`), len, raw, nLen, 0.96)
  }

  const runDuration = () => {
    if (live.mode === "swap") return live.tryNet ? 0.82 : 1.05
    return (live.faultStep - 1) * 0.20 + 0.36 + 0.22 * 2 + 0.32
  }

  const apply = (at: number) => {
    const { swapLeft: SWAP_LEFT, swapRight: SWAP_RIGHT, faultEdges: FAULT_EDGES, recEdges: REC_EDGES } = live.plan
    if (live.mode === "swap") {
      if (live.tryNet) {
        // Outgoing Fs/Clock traces hold their last stroke and dissolve via `.ef-ink`; Net probe fires into barrier
        for (let i = 0; i < 2; i++) {
          paintNib(`.ef-sl-${i}`, SWAP_LEFT[i]!.len, -1)
          paintNib(`.ef-sr-${i}`, SWAP_RIGHT[i]!.len, -1)
        }
        const raw = at / 0.34
        const p = easeOut(unit(raw))
        if (raw >= 0.02) once("net-go", () => playArcGlide({ fromHz: 138, toHz: 196, dur: 0.28, voice: "ink", gain: 0.085 }))
        if (raw >= 0.85) once("net-block", () => playResolveNote(0, { kind: "reject" }))
        draw(svg.querySelector(".ef-sl-2"), SWAP_LEFT[2]!.len, p)
        paintNib(".ef-sl-2", SWAP_LEFT[2]!.len, raw)
        return
      }
      // Normal swap flow: save_note -> Fs & Clock -> active handlers (`.ef-sl-2` dissolves via `.ef-ink`)
      paintNib(".ef-sl-2", SWAP_LEFT[2]!.len, -1)
      for (let i = 0; i < 2; i++) {
        const delay = i * 0.08
        const r1 = (at - delay) / 0.28
        const p1 = easeOut(unit(r1))
        if (r1 >= 0.02) once(`sl-${i}`, () => playArcGlide({ fromHz: i === 0 ? 110 : 146.83, toHz: i === 0 ? 146.83 : 220, dur: 0.25, voice: "ink", gain: 0.08 }))
        draw(svg.querySelector(`.ef-sl-${i}`), SWAP_LEFT[i]!.len, p1)
        paintNib(`.ef-sl-${i}`, SWAP_LEFT[i]!.len, r1)
        const a1 = svg.querySelector<SVGPathElement>(`.ef-sla-${i}`)
        if (a1) a1.style.visibility = p1 > 0.88 ? "visible" : "hidden"

        const r2 = (at - (delay + 0.26)) / 0.26
        const p2 = easeOut(unit(r2))
        if (r2 >= 0.80) once(`sr-${i}`, () => playResolveNote(i, { kind: "check", warm: live.env === "prod" }))
        draw(svg.querySelector(`.ef-sr-${i}`), SWAP_RIGHT[i]!.len, p2)
        paintNib(`.ef-sr-${i}`, SWAP_RIGHT[i]!.len, r2)
        const a2 = svg.querySelector<SVGPathElement>(`.ef-sra-${i}`)
        if (a2) a2.style.visibility = p2 > 0.88 ? "visible" : "hidden"
      }
      return
    }

    // Mode 2: fault injection wave along ops 1..faultStep, then crash arc -> reboot -> replay wal -> db valid ✓
    const stepStride = 0.19
    const edgeDur = 0.18
    for (let i = 0; i < FAULT_EDGES.length; i++) {
      const active = i + 1 < live.faultStep
      const raw = active ? (at - i * stepStride) / edgeDur : -1
      const p = active ? easeOut(unit(raw)) : 0
      if (raw >= 0.05) once(`fe-${i}`, () => playResolveNote(i + 2, { kind: "land" }))
      draw(svg.querySelector(`.ef-fe-${i}`), FAULT_EDGES[i]!.len, p)
      paintNib(`.ef-fe-${i}`, FAULT_EDGES[i]!.len, raw)
      const ar = svg.querySelector<SVGPathElement>(`.ef-fea-${i}`)
      if (ar) ar.style.visibility = p > 0.86 ? "visible" : "hidden"
    }
    const crashStart = (live.faultStep - 1) * stepStride + 0.08
    const cRaw = (at - crashStart) / 0.34
    const cp = easeOut(unit(cRaw))
    if (cRaw >= 0.06) once("crash", () => playArcGlide({ fromHz: 215, toHz: 52, dur: 0.30, voice: "powerdown" }))
    draw(svg.querySelector(".ef-crash"), live.crashLen, cp)
    paintNib(".ef-crash", live.crashLen, cRaw)
    const car = svg.querySelector<SVGPathElement>(".ef-crasha")
    if (car) car.style.visibility = cp > 0.88 ? "visible" : "hidden"

    for (let i = 0; i < REC_EDGES.length; i++) {
      const rStart = crashStart + 0.32 + i * 0.21
      const raw = (at - rStart) / 0.20
      const p = easeOut(unit(raw))
      if (raw >= 0.05) once(`rec-${i}`, () => playArcGlide({ fromHz: 110 + i * 36, toHz: 165 + i * 55, dur: 0.20, voice: "recover", gain: 0.085 }))
      draw(svg.querySelector(`.ef-re-${i}`), REC_EDGES[i]!.len, p)
      paintNib(`.ef-re-${i}`, REC_EDGES[i]!.len, raw)
      const ar = svg.querySelector<SVGPathElement>(`.ef-rea-${i}`)
      if (ar) ar.style.visibility = p > 0.88 ? "visible" : "hidden"
    }
    const chk = svg.querySelector<SVGPathElement>(".ef-valid-check")
    const validOn = at > crashStart + 0.32 + 0.40
    if (chk) chk.style.visibility = validOn ? "visible" : "hidden"
    if (validOn) once("valid", () => playResolveNote(2, { kind: "check" }))
  }

  const settle = () => {
    t = Infinity
    svg.querySelectorAll<SVGElement>("[class*='ef-']").forEach(el => {
      if (el.tagName === "path") {
        el.style.strokeDasharray = ""
        el.style.strokeDashoffset = ""
        el.style.opacity = ""
        el.style.visibility = ""
      }
    })
    svg.removeAttribute("data-run")
  }

  const fire = () => {
    if (still) return
    if (t !== Infinity) settle()
    cues.clear()
    t = 0
    svg.setAttribute("data-run", "")
    apply(0)
    clock.wake()
  }

  const clock = simClock(box, dt => {
    if (t === Infinity) return false
    t += dt
    if (t >= runDuration()) { settle(); return false }
    apply(t)
    return true
  }, fire)

  const ro = new ResizeObserver(() => box.style.setProperty("--sw-u", `${f(live.plan.w / Math.max(1, box.clientWidth))}`))
  ro.observe(box)
  return { fire, dispose() { ro.disconnect(); clock.dispose(); settle() } }
}

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect

export function EffectsVisSim({
  mode,
  env,
  tryNet,
  faultStep,
  wave,
  onToggleEnv,
  onTryNet,
  onPickFault,
}: {
  mode: EffectMode
  env: HandlerEnv
  tryNet: boolean
  faultStep: number
  wave: number
  onToggleEnv: (next: HandlerEnv) => void
  onTryNet: () => void
  onPickFault: (step: number) => void
}) {
  const narrow = useNarrowSim()
  const P = narrow ? EFFECTS_PLANS.narrow : EFFECTS_PLANS.wide
  const crashArc = P.crashArc(faultStep)
  const boxRef = useRef<HTMLDivElement>(null)
  const live = useRef<Live>({ mode, env, tryNet, faultStep, crashLen: crashArc.len, plan: P })
  Object.assign(live.current, { mode, env, tryNet, faultStep, crashLen: crashArc.len, plan: P })
  const engine = useRef<{ fire(): void } | null>(null)

  useEffect(() => {
    if (!boxRef.current) return
    const e = startEngine(boxRef.current, live.current)
    engine.current = e
    return () => { engine.current = null; e.dispose() }
  }, [])

  const mounted = useRef(false)
  useIso(() => { if (mounted.current) engine.current?.fire(); else mounted.current = true }, [wave])
  useIso(() => { boxRef.current?.style.setProperty("--sw-u", `${f(P.w / Math.max(1, boxRef.current.clientWidth))}`) }, [P])

  return (
    <div className="bs-store-graph sw-box ef-box" data-narrow={narrow ? "" : undefined} ref={boxRef}>
      <svg viewBox={`0 0 ${P.w} ${P.h}`} role="img" aria-label={mode === "swap" ? "Typed effects handler wiring" : "Deterministic fault injection timeline"}>
        <defs>
          <filter id="ef-sketch" x="-6%" y="-12%" width="112%" height="124%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.038 0.065" numOctaves={2} seed={17} result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale={1.9} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>

        {/* Both scenes stay mounted so switching tabs dissolves instead of replacing the sheet. */}
        <g className="ef-scene ef-scene-swap" data-on={mode === "swap" ? "" : undefined}>
          <g filter="url(#ef-sketch)">
            {/* Resting charcoal tracks */}
            {P.swapLeft.map((e, i) => (
              <g key={`tl-${i}`}>
                <path d={e.ghost} className="sw-track-ghost" />
                <path d={e.d} className={i === 2 ? "sw-track ef-track-dim" : "sw-track"} />
                {i < 2 && <path d={e.arrow} className="sw-arrow" />}
              </g>
            ))}
            {P.swapRight.map((e, i) => (
              <g key={`tr-${i}`}>
                <path d={e.ghost} className="sw-track-ghost" />
                <path d={e.d} className="sw-track" />
                <path d={e.arrow} className="sw-arrow" />
              </g>
            ))}

            {/* Active crimson ink traces */}
            {P.swapLeft.map((e, i) => {
              const on = i < 2 ? !tryNet : tryNet
              return (
                <g key={`al-${i}`}>
                  <path d={e.d} className={`sw-trace ef-ink ef-sl-${i}`} data-on={on ? "" : undefined} />
                  {i < 2 && <path d={e.arrow} className={`sw-arrow-lit ef-ink ef-sla-${i}`} data-on={on ? "" : undefined} />}
                </g>
              )
            })}
            {P.swapRight.map((e, i) => (
              <g key={`ar-${i}`}>
                <path d={e.d} className={`sw-trace ef-ink ef-sr-${i}`} data-on={!tryNet ? "" : undefined} />
                <path d={e.arrow} className={`sw-arrow-lit ef-ink ef-sra-${i}`} data-on={!tryNet ? "" : undefined} />
              </g>
            ))}

            {/* Compile-time barrier before undeclared Net */}
            <path d={P.barrier} className="ef-barrier" data-on={tryNet ? "" : undefined} />
          </g>

          {/* Tapered 3-layer liquid nibs */}
          {P.swapLeft.map((e, i) => (
            <g key={`nl-${i}`}>
              <path d={e.d} className={`sw-wake ef-sl-${i}-wake`} />
              <path d={e.d} className={`sw-glow ef-sl-${i}-glow`} />
              <path d={e.d} className={`sw-nib ef-sl-${i}-nib`} />
            </g>
          ))}
          {P.swapRight.map((e, i) => (
            <g key={`nr-${i}`}>
              <path d={e.d} className={`sw-wake ef-sr-${i}-wake`} />
              <path d={e.d} className={`sw-glow ef-sr-${i}-glow`} />
              <path d={e.d} className={`sw-nib ef-sr-${i}-nib`} />
            </g>
          ))}

          {/* Source function stamp */}
          <g className="sw-node" data-edited="" onClick={() => onToggleEnv(env === "test" ? "prod" : "test")}>
            <rect x={P.fn.x - 12} y={P.fn.y - 22} width={P.fn.label.length * G.ch + 24} height={48} fill="transparent" />
            <rect
              className="sw-stamp"
              x={f(P.fn.x - 8)}
              y={f(P.fn.y - 13)}
              width={f(P.fn.label.length * G.ch + 16)}
              height={26}
              rx={2}
              filter="url(#bs-stamp-ink)"
            />
            <text className="sw-name" x={f(P.fn.x)} y={Math.round(P.fn.y + G.font * 0.34)} fontSize={G.font}>
              {P.fn.label}
            </text>
            <text className="ef-sub" x={f(P.fnSub.x)} y={Math.round(P.fnSub.y)} fontSize={12}>
              needs &#123; Fs, Clock &#125;
            </text>
          </g>

          {/* Capability ports + clickable handlers */}
          {P.ports.map((p, i) => {
            const isBlocked = !p.allowed
            const lit = isBlocked ? tryNet : !tryNet
            return (
              <g key={p.id}>
                <g
                  className="sw-node"
                  data-lit={lit ? "" : undefined}
                  onClick={() => isBlocked ? onTryNet() : onToggleEnv(env === "test" ? "prod" : "test")}
                >
                  <rect x={p.x - 14} y={p.y - 18} width={88} height={36} fill="transparent" />
                  <text className="sw-name" x={f(p.x)} y={Math.round(p.y + G.font * 0.34)} fontSize={G.font}>
                    {p.name}
                  </text>
                </g>

                {p.allowed ? (
                  <g
                    className="sw-node ef-handler"
                    data-lit={lit ? "" : undefined}
                    onClick={() => onToggleEnv(env === "test" ? "prod" : "test")}
                  >
                    <rect x={P.handlerX - 12} y={p.y - 18} width={220} height={36} fill="transparent" />
                    {/* Both wirings stay mounted; the tab change cross-fades the handler name. */}
                    <g className="ef-layer" data-on={env === "test" ? "" : undefined} style={{ transitionDelay: `${i * 45}ms` }}>
                      <text className="sw-name" x={f(P.handlerX)} y={Math.round(p.y + G.font * 0.34)} fontSize={G.font}>
                        {p.testH}
                      </text>
                    </g>
                    <g className="ef-layer" data-on={env === "test" ? undefined : ""} style={{ transitionDelay: `${i * 45}ms` }}>
                      <text className="sw-name" x={f(P.handlerX)} y={Math.round(p.y + G.font * 0.34)} fontSize={G.font}>
                        {p.prodH}
                      </text>
                    </g>
                    {i === 0 && (
                      <>
                        <g className="ef-layer" data-on={env === "test" ? "" : undefined} style={{ transitionDelay: "90ms" }}>
                          <text className="ef-sub" x={f(P.handlerX)} y={Math.round(p.y - 20)} fontSize={11.5}>
                            in-memory · 0 temp dirs
                          </text>
                        </g>
                        <g className="ef-layer" data-on={env === "test" ? undefined : ""} style={{ transitionDelay: "90ms" }}>
                          <text className="ef-sub" x={f(P.handlerX)} y={Math.round(p.y - 20)} fontSize={11.5}>
                            real OS · zero overhead
                          </text>
                        </g>
                      </>
                    )}
                  </g>
                ) : (
                  <g className="sw-node" onClick={onTryNet}>
                    <rect x={P.netNote.x - 8} y={P.netNote.y - 23} width={P.narrow ? 270 : 260} height={36} fill="transparent" />
                    <g className="ef-layer" data-on={tryNet ? undefined : ""}>
                      <text className="ef-sub" x={f(P.netNote.x)} y={P.netNote.y} fontSize={13}>
                        undeclared · try calling Net
                      </text>
                    </g>
                    <g className="ef-layer" data-on={tryNet ? "" : undefined}>
                      <text className="ef-err-active" x={f(P.netNote.x)} y={P.netNote.y} fontSize={13}>
                        ✕ compile error: Net not in needs
                      </text>
                    </g>
                  </g>
                )}
              </g>
            )
          })}
        </g>

        <g className="ef-scene ef-scene-fault" data-on={mode === "swap" ? undefined : ""}>
          <g filter="url(#ef-sketch)">
            {/* Forward disk-op tracks */}
            {P.faultEdges.map((e, i) => (
              <g key={`ft-${i}`}>
                <path d={e.ghost} className="sw-track-ghost" />
                <path d={e.d} className="sw-track" />
                <path d={e.arrow} className="sw-arrow" />
              </g>
            ))}
            {/* Recovery tracks */}
            {P.recEdges.map((e, i) => (
              <g key={`rt-${i}`}>
                <path d={e.ghost} className="sw-track-ghost" />
                <path d={e.d} className="sw-track" />
                <path d={e.arrow} className="sw-arrow" />
              </g>
            ))}

            {/* Active crimson forward path up to faultStep */}
            {P.faultEdges.map((e, i) => {
              const on = i + 1 < faultStep
              return (
                <g key={`fa-${i}`}>
                  <path d={e.d} className={`sw-trace ef-fe-${i}`} data-on={on ? "" : undefined} />
                  <path d={e.arrow} className={`sw-arrow-lit ef-fea-${i}`} data-on={on ? "" : undefined} />
                </g>
              )
            })}

            {/* Crash swoop from faultStep -> reboot -> replay wal -> db valid ✓ */}
            <path d={crashArc.d} className="sw-trace ef-crash" data-on="" />
            <path d={crashArc.arrow} className="sw-arrow-lit ef-crasha" data-on="" />
            {P.recEdges.map((e, i) => (
              <g key={`ra-${i}`}>
                <path d={e.d} className={`sw-trace ef-re-${i}`} data-on="" />
                <path d={e.arrow} className={`sw-arrow-lit ef-rea-${i}`} data-on="" />
              </g>
            ))}
            <path d={P.validCheck} className="sw-check ef-valid-check" data-on="" />
          </g>

          {/* Tapered nibs */}
          {P.faultEdges.map((e, i) => (
            <g key={`fn-${i}`}>
              <path d={e.d} className={`sw-wake ef-fe-${i}-wake`} />
              <path d={e.d} className={`sw-glow ef-fe-${i}-glow`} />
              <path d={e.d} className={`sw-nib ef-fe-${i}-nib`} />
            </g>
          ))}
          <path d={crashArc.d} className="sw-wake ef-crash-wake" />
          <path d={crashArc.d} className="sw-glow ef-crash-glow" />
          <path d={crashArc.d} className="sw-nib ef-crash-nib" />
          {P.recEdges.map((e, i) => (
            <g key={`rn-${i}`}>
              <path d={e.d} className={`sw-wake ef-re-${i}-wake`} />
              <path d={e.d} className={`sw-glow ef-re-${i}-glow`} />
              <path d={e.d} className={`sw-nib ef-re-${i}-nib`} />
            </g>
          ))}

          {/* Clickable disk-op nodes (1..5) */}
          {P.ops.map(op => {
            const isFault = op.step === faultStep
            const isReached = op.step < faultStep
            const w = op.label.length * G.ch
            const step = P.stepAt(op)
            const eio = P.eioAt?.(op)
            return (
              <g
                key={op.step}
                className="sw-node"
                data-lit={isReached || isFault ? "" : undefined}
                data-edited={isFault ? "" : undefined}
                onClick={() => onPickFault(op.step)}
              >
                <rect x={f(op.x - 14)} y={op.y - 24} width={f(w + 28)} height={46} fill="transparent" />
                {/* One stamp per node, held at rest and settled onto the faulted op. */}
                <rect
                  className="sw-stamp ef-stamp"
                  data-on={isFault ? "" : undefined}
                  x={f(op.x - 8)}
                  y={f(op.y - 13)}
                  width={f(w + 16)}
                  height={26}
                  rx={2}
                  filter={`url(#bs-stamp-ink${op.step % 4 ? `-${(op.step % 4) + 1}` : ""})`}
                />
                <g className="ef-layer" data-on={isFault ? undefined : ""}>
                  <text className="ef-step-num" x={f(step.x)} y={step.y} fontSize={11.5}>
                    op {op.step}
                  </text>
                </g>
                <g className="ef-layer" data-on={isFault ? "" : undefined}>
                  <text className="ef-step-num" x={f(step.x)} y={step.y} fontSize={11.5}>
                    {eio ? `op ${op.step}` : `op ${op.step} · EIO`}
                  </text>
                  {eio && (
                    <text className="ef-step-num" x={f(eio.x)} y={eio.y} fontSize={11.5}>
                      EIO
                    </text>
                  )}
                </g>
                <text className="sw-name" x={f(op.x)} y={Math.round(op.y + G.font * 0.34)} fontSize={G.font}>
                  {op.label}
                </text>
              </g>
            )
          })}

          {/* Recovery row */}
          {P.rec.map((n, i) => (
            <g key={n.label} className={i === 2 ? "sw-tests" : "sw-node"} data-lit="" data-on="">
              <text className={i === 2 ? undefined : "sw-name"} x={f(n.x)} y={Math.round(n.y + G.font * 0.34)} fontSize={G.font}>
                {n.label}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </div>
  )
}