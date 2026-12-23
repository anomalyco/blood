import { useEffect, useLayoutEffect, useRef } from "react"
import { playArcGlide, playResolveNote } from "./bloodSfx"
import { reducedMotion, simClock, useNarrowSim } from "./inkSim"
import "./sims.css"

/*
 * Compact hand-inked visualization for ZERO UNSAFE:
 *
 *   blood (proved)   loop guard `pos + 32 <= len` fires 3 crimson proof arcs into the hot-loop
 *                    check sites, striking through each runtime trap (`bounds`, `overflow`, `tail`)
 *                    before codegen -> 0 traps, 0 unsafe.
 *   naive checks     same safe code without proof pass -> all 3 runtime traps stay active on every
 *                    loop iteration.
 *   rust (unsafe)    to get the same 0-trap SIMD assembly in Rust, you drop into `unsafe` raw
 *                    pointers / `get_unchecked` (trusted by programmer, not proved by compiler).
 */

export type ProofMode = "proved" | "naive" | "rust"

const G = { w: 880, h: 152, font: 15, ch: 9.0 }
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
  wobble = 1.7,
): { d: string; ghost: string; arrow: string; len: number } {
  const steps = 12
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
    gpts.push([x - jx * 0.75 + jitter(seed + i * 7) * 0.9 * env, y + jy * 0.65 + jitter(seed + i * 11) * 0.9 * env])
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
  const ah = 7.2
  const a1x = tip[0] - Math.cos(ang - 0.46) * ah
  const a1y = tip[1] - Math.sin(ang - 0.46) * ah
  const a2x = tip[0] - Math.cos(ang + 0.50) * (ah * 0.92)
  const a2y = tip[1] - Math.sin(ang + 0.50) * (ah * 0.92)
  const arrow = `M ${f(a1x)} ${f(a1y)} Q ${f((a1x + tip[0]) * 0.5)} ${f((a1y + tip[1]) * 0.5 - 0.5)} ${f(tip[0])} ${f(tip[1])} L ${f(a2x)} ${f(a2y)}`
  return { d: toPath(pts), ghost: toPath(gpts), arrow, len }
}

/* Two plans share every label and stroke: the wide sheet (880 units across) and a phone plan
   (330 across) that stacks each site over its check, so it fits a 328px column at a legible size. */
const SITE_INFO = [
  { id: "load", site: "simd.load(data, pos)", check: "bounds trap",   rust: "unsafe { loadu }" },
  { id: "add",  site: "pos += 32",            check: "overflow trap", rust: "wrapping_add(32)" },
  { id: "tail", site: "data[i]",              check: "bounds trap",   rust: "unsafe { get_unchecked }" },
] as const
type Stroke = ReturnType<typeof sketchCubic>

export interface ProofPlan {
  w: number
  h: number
  narrow: boolean
  guard: { label: string; x: number; y: number }
  /** Baseline start of the note under (or beside) the guard. */
  guardSub: { x: number; y: number }
  sites: ((typeof SITE_INFO)[number] & { y: number })[]
  siteX: number
  checkX: number
  /** How far below its site a check sits (0: on the same line, further right). */
  checkDy: number
  arcs: Stroke[]
  strikes: Stroke[]
  /** The cell over `simd` in the first site. */
  simdCell: { x: number; y: number; w: number; h: number }
}

function proofPlan(narrow: boolean): ProofPlan {
  const guard = narrow ? { label: "pos + 32 <= len", x: 22, y: 24 } : { label: "pos + 32 <= len", x: 24, y: 76 }
  const guardSub = narrow ? { x: guard.x + 16 * G.ch + 22, y: Math.round(guard.y + 4) } : { x: guard.x, y: Math.round(guard.y + 28) }
  const ys = narrow ? [88, 152, 216] : [28, 76, 124]
  const sites = SITE_INFO.map((s, i) => ({ ...s, y: ys[i]! }))
  const siteX = narrow ? 70 : 338
  const checkX = narrow ? siteX : 564
  const checkDy = narrow ? 22 : 0
  const arcs = sites.map((s, i) => {
    const x3 = siteX - 16, y3 = s.y
    if (narrow) {
      const x0 = guard.x + 14 + (i - 1) * 4, y0 = guard.y + 17
      return sketchCubic(x0, y0, x0, y0 + (y3 - y0) * 0.62, x0 + (x3 - x0) * 0.25, y3, x3, y3, 41 + i * 13, 1.4)
    }
    const x0 = guard.x + guard.label.length * G.ch + 16
    const y0 = guard.y + (i - 1) * 4
    const dx = x3 - x0
    return sketchCubic(x0, y0, x0 + dx * 0.36, y0 + (y3 - y0) * 0.14, x0 + dx * 0.64, y3 - (y3 - y0) * 0.12, x3, y3, 41 + i * 13, 1.8)
  })
  // Hand-drawn crimson strikethrough across each check label when proved away
  const strikes = sites.map((s, i) => {
    const w = s.check.length * 8.4
    const y = s.y + checkDy + 0.5
    return sketchCubic(checkX - 3, y + 1.2, checkX + w * 0.35, y - 1.5, checkX + w * 0.7, y + 1.0, checkX + w + 3, y - 0.8, 91 + i * 7, 1.1)
  })
  return {
    w: narrow ? 330 : G.w,
    h: narrow ? 256 : G.h,
    narrow, guard, guardSub, sites, siteX, checkX, checkDy, arcs, strikes,
    simdCell: { x: siteX - 3, y: sites[0]!.y - 8.5, w: 84.5, h: 17 },
  }
}

export const PROOF_PLANS = { wide: proofPlan(false), narrow: proofPlan(true) } as const

const unit = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (v: number) => v * v * (3 - 2 * v)
const easeOut = (v: number) => 1 - (1 - v) ** 2.6

function startEngine(box: HTMLElement, modeRef: { current: ProofMode }, planRef: { current: ProofPlan }): { fire(): void; dispose(): void } {
  const svg = box.querySelector("svg")!
  const still = reducedMotion()
  let t = Infinity
  const SITES = SITE_INFO
  const arcHit = SITES.map(() => false)
  const strikeHit = SITES.map(() => false)

  const draw = (el: SVGPathElement | null, len: number, p: number) => {
    if (!el) return
    el.style.strokeDasharray = `${f(len + 2)}`
    el.style.strokeDashoffset = `${f((len + 2) * (1 - p))}`
    el.style.visibility = p > 0 ? "visible" : "hidden"
  }

  const nibLayer = (el: SVGPathElement | null, len: number, raw: number, segLen: number, baseOpacity: number) => {
    if (!el) return
    const tailExtra = Math.max(0.28, segLen / Math.max(len, 1))
    if (raw <= 0 || raw >= 1 + tailExtra) { el.style.visibility = "hidden"; el.style.opacity = ""; return }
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

  const apply = (at: number) => {
    const { arcs: ARCS, strikes: STRIKES } = planRef.current
    for (let i = 0; i < SITES.length; i++) {
      const start = i * 0.09
      const raw = (at - start) / 0.28
      const p = easeOut(unit(raw))
      if (raw >= 0.02 && !arcHit[i]) {
        arcHit[i] = true
        const froms = [110, 130.81, 146.83] as const
        const tos = [146.83, 174.61, 220.0] as const
        playArcGlide({ fromHz: froms[i]!, toHz: tos[i]!, dur: 0.26, voice: "ink", gain: 0.085 })
      }
      draw(svg.querySelector(`.pf-arc-${i}`), ARCS[i]!.len, p)
      nibLayer(svg.querySelector(`.pf-wake-${i}`), ARCS[i]!.len, raw, 34, 0.46)
      nibLayer(svg.querySelector(`.pf-glow-${i}`), ARCS[i]!.len, raw, 16, 0.78)
      nibLayer(svg.querySelector(`.pf-nib-${i}`), ARCS[i]!.len, raw, 5.5, 0.96)
      const ar = svg.querySelector<SVGPathElement>(`.pf-arca-${i}`)
      if (ar) ar.style.visibility = p > 0.88 ? "visible" : "hidden"

      const sRaw = (at - (start + 0.26)) / 0.18
      if (sRaw >= 0.12 && !strikeHit[i]) {
        strikeHit[i] = true
        playResolveNote(i, { kind: "strike" })
      }
      draw(svg.querySelector(`.pf-strike-${i}`), STRIKES[i]!.len, easeOut(unit(sRaw)))
    }
  }

  const settle = () => {
    t = Infinity
    svg.querySelectorAll<SVGPathElement>("path[class*='pf-']").forEach(el => {
      el.style.strokeDasharray = ""
      el.style.strokeDashoffset = ""
      el.style.opacity = ""
      el.style.visibility = ""
    })
    svg.removeAttribute("data-run")
  }

  const fire = () => {
    if (still) return
    const ARCS = planRef.current.arcs
    if (modeRef.current !== "proved") {
      // Hold whatever stroke geometry was last drawn (even mid-flight) and let `.pf-ink` dissolve it
      t = Infinity
      for (let i = 0; i < SITES.length; i++) {
        nibLayer(svg.querySelector(`.pf-wake-${i}`), ARCS[i]!.len, -1, 30, 0.45)
        nibLayer(svg.querySelector(`.pf-glow-${i}`), ARCS[i]!.len, -1, 14, 0.78)
        nibLayer(svg.querySelector(`.pf-nib-${i}`), ARCS[i]!.len, -1, 5, 0.96)
        for (const sel of [`.pf-arc-${i}`, `.pf-arca-${i}`, `.pf-strike-${i}`]) {
          const el = svg.querySelector<SVGPathElement>(sel)
          if (el) el.style.opacity = ""
        }
      }
      svg.removeAttribute("data-run")
      playArcGlide({ fromHz: 155, toHz: 92, dur: 0.18, voice: "dissolve", gain: 0.07 })
      return
    }
    settle()
    for (let i = 0; i < SITES.length; i++) { arcHit[i] = false; strikeHit[i] = false }
    t = 0
    svg.setAttribute("data-run", "")
    apply(0)
    clock.wake()
  }

  const clock = simClock(box, dt => {
    if (t === Infinity) return false
    t += dt
    if (t >= 0.85) { settle(); return false }
    apply(t)
    return true
  }, fire)

  const ro = new ResizeObserver(() => box.style.setProperty("--sw-u", `${f(planRef.current.w / Math.max(1, box.clientWidth))}`))
  ro.observe(box)
  return { fire, dispose() { ro.disconnect(); clock.dispose(); settle() } }
}

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect

export function ProofVisSim({ mode, wave }: { mode: ProofMode; wave: number }) {
  const boxRef = useRef<HTMLDivElement>(null)
  const modeRef = useRef<ProofMode>(mode)
  modeRef.current = mode
  const narrow = useNarrowSim()
  const P = narrow ? PROOF_PLANS.narrow : PROOF_PLANS.wide
  const planRef = useRef<ProofPlan>(P)
  planRef.current = P
  const engine = useRef<{ fire(): void } | null>(null)

  useEffect(() => {
    if (!boxRef.current) return
    const e = startEngine(boxRef.current, modeRef, planRef)
    engine.current = e
    return () => { engine.current = null; e.dispose() }
  }, [])

  const mounted = useRef(false)
  useIso(() => { if (mounted.current) engine.current?.fire(); else mounted.current = true }, [wave, mode])
  useIso(() => { boxRef.current?.style.setProperty("--sw-u", `${f(P.w / Math.max(1, boxRef.current.clientWidth))}`) }, [P])

  const proved = mode === "proved"
  const rust = mode === "rust"

  return (
    <div className="bs-store-graph sw-box pf-box" data-narrow={narrow ? "" : undefined} ref={boxRef}>
      <svg viewBox={`0 0 ${P.w} ${P.h}`} role="img" aria-label="Static proof pass removing redundant runtime checks">
        <defs>
          <filter id="pf-sketch" x="-6%" y="-14%" width="112%" height="128%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.038 0.065" numOctaves={2} seed={23} result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale={1.8} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>

        <g filter="url(#pf-sketch)">
          {P.arcs.map((e, i) => (
            <g key={`t-${i}`}>
              <path d={e.ghost} className="sw-track-ghost" />
              <path d={e.d} className="sw-track" />
              <path d={e.arrow} className="sw-arrow" />
            </g>
          ))}
          {P.arcs.map((e, i) => (
            <g key={`a-${i}`}>
              <path d={e.d} className={`sw-trace pf-arc-${i} pf-ink`} data-on={proved ? "" : undefined} />
              <path d={e.arrow} className={`sw-arrow-lit pf-arca-${i} pf-ink`} data-on={proved ? "" : undefined} />
            </g>
          ))}
          {P.strikes.map((s, i) => (
            <path key={`s-${i}`} d={s.d} className={`sw-trace pf-strike-${i} pf-ink`} data-on={proved ? "" : undefined} />
          ))}
        </g>

        {P.arcs.map((e, i) => (
          <g key={`n-${i}`}>
            <path d={e.d} className={`sw-wake pf-wake-${i}`} />
            <path d={e.d} className={`sw-glow pf-glow-${i}`} />
            <path d={e.d} className={`sw-nib pf-nib-${i}`} />
          </g>
        ))}

        {/* Left source fact / programmer trust: all three readings stay mounted, so a tab change
            cross-fades the type instead of hard-swapping a string. */}
        <g className="sw-node">
          <rect
            className="sw-stamp pf-stamp"
            data-on={proved ? "" : undefined}
            x={f(P.guard.x - 8)}
            y={f(P.guard.y - 13)}
            width={f(P.guard.label.length * G.ch + 16)}
            height={26}
            rx={2}
            filter="url(#bs-stamp-ink-2)"
          />
          <g className="pf-layer" data-on={proved ? "" : undefined}>
            <text className="pf-root-name pf-root-fact" x={f(P.guard.x)} y={Math.round(P.guard.y + G.font * 0.34)} fontSize={G.font}>
              {P.guard.label}
            </text>
            <text className="ef-sub" x={f(P.guardSub.x)} y={P.guardSub.y} fontSize={11.5}>
              compiler fact
            </text>
          </g>
          <g className="pf-layer" data-on={!proved && !rust ? "" : undefined} style={{ transitionDelay: "45ms" }}>
            <text className="pf-root-name" x={f(P.guard.x)} y={Math.round(P.guard.y + G.font * 0.34)} fontSize={G.font}>
              {P.guard.label}
            </text>
            <text className="ef-sub" x={f(P.guardSub.x)} y={P.guardSub.y} fontSize={11.5}>
              facts ignored
            </text>
          </g>
          <g className="pf-layer" data-on={rust ? "" : undefined} style={{ transitionDelay: "90ms" }}>
            <text className="pf-root-name" x={f(P.guard.x)} y={Math.round(P.guard.y + G.font * 0.34)} fontSize={G.font}>
              programmer audit
            </text>
            <text className="ef-sub" x={f(P.guardSub.x)} y={P.guardSub.y} fontSize={11.5}>
              trusted manually
            </text>
          </g>
        </g>

        {/* Three hot-loop sites + outcome: the trap, the `0 traps` mark, and the unsafe stand-in
            all live here at once, staggered a row at a time. */}
        {P.sites.map((s, i) => (
          <g key={s.id}>
            <text
              className={proved ? "pf-site-ok" : "pf-site-dim"}
              x={f(P.siteX)}
              y={Math.round(s.y + G.font * 0.34)}
              fontSize={G.font}
            >
              {s.site}
            </text>
            <g className="pf-layer" data-on={rust ? undefined : ""} style={{ transitionDelay: `${i * 45}ms` }}>
              <text
                className={proved ? "pf-check-struck" : "pf-check-live"}
                x={f(P.checkX)}
                y={Math.round(s.y + P.checkDy + G.font * 0.34)}
                fontSize={13.5}
              >
                {s.check}
              </text>
            </g>
            <g className="pf-layer" data-on={proved ? "" : undefined} style={{ transitionDelay: `${i * 45}ms` }}>
              <text className="pf-proved-tag" x={f(P.checkX + 124)} y={Math.round(s.y + P.checkDy + G.font * 0.34)} fontSize={13.5}>
                0 traps
              </text>
            </g>
            <g className="pf-layer" data-on={rust ? "" : undefined} style={{ transitionDelay: `${i * 45}ms` }}>
              <text className="pf-rust-tag" x={f(P.checkX)} y={Math.round(s.y + P.checkDy + G.font * 0.34)} fontSize={13.5}>
                {s.rust}
              </text>
            </g>
          </g>
        ))}
      </svg>
    </div>
  )
}