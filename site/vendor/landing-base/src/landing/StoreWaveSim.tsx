import { useEffect, useLayoutEffect, useRef } from "react"
import { playArcGlide, playResolveNote } from "./bloodSfx"
import { reducedMotion, simClock, useNarrowSim } from "./inkSim"
import "./sims.css"

export type StoreCycle = "body" | "rename" | "sig"
export interface StoreNode {
  id: number
  name: string
  alt: string
  tag: string
  x: number
  y: number
}

const G = { w: 880, h: 214, font: 16, ch: 9.6 }

export const STORE_NODES: StoreNode[] = [
  { id: 0, name: "text",   alt: "str",    tag: "#01", x: 32,  y: 78 },
  { id: 1, name: "parse",  alt: "decode", tag: "#02", x: 214, y: 54 },
  { id: 2, name: "query",  alt: "search", tag: "#03", x: 432, y: 46 },
  { id: 3, name: "render", alt: "draw",   tag: "#04", x: 642, y: 56 },
  { id: 4, name: "auth",   alt: "login",  tag: "#05", x: 186, y: 168 },
  { id: 5, name: "export", alt: "dump",   tag: "#06", x: 438, y: 160 },
]

const TESTS_NODE = { label: "tests", x: 742, y: 166 }

export const STORE_EDGES: [number, number][] = [
  [0, 1], // text   -> parse
  [0, 4], // text   -> auth
  [1, 2], // parse  -> query
  [1, 5], // parse  -> export
  [2, 3], // query  -> render
  [5, 3], // export -> render
]

const node = (id: number) => STORE_NODES[id]!
const f = (v: number) => +v.toFixed(1)
const labelOf = (n: StoreNode, renamed: Readonly<Record<number, boolean>>) => (renamed[n.id] ? n.alt : n.name)
const prevLabelOf = (n: StoreNode, renamed: Readonly<Record<number, boolean>>) => (renamed[n.id] ? n.name : n.alt)
const widthOf = (s: string) => s.length * G.ch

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
  wobble = 2.1,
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
    gpts.push([x - jx * 0.8 + jitter(seed + i * 7) * 1.1 * env, y + jy * 0.65 + jitter(seed + i * 11) * 1.1 * env])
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
  const ah = 8.0
  const a1x = tip[0] - Math.cos(ang - 0.46) * ah
  const a1y = tip[1] - Math.sin(ang - 0.46) * ah
  const a2x = tip[0] - Math.cos(ang + 0.52) * (ah * 0.92)
  const a2y = tip[1] - Math.sin(ang + 0.52) * (ah * 0.92)
  const arrow = `M ${f(a1x)} ${f(a1y)} Q ${f((a1x + tip[0]) * 0.5)} ${f((a1y + tip[1]) * 0.5 - 0.7)} ${f(tip[0])} ${f(tip[1])} L ${f(a2x)} ${f(a2y)}`

  return { d: toPath(pts), ghost: toPath(gpts), arrow, len }
}

interface Pt { x: number; y: number }
type Stroke = ReturnType<typeof sketchCubic>
interface Edge extends Stroke { a: number; b: number }

/* Two plans share every label and stroke: the wide sheet (880 units across, the graph flowing
   right) and a phone plan (330 across, flowing down two columns) that fits a 328px column at a
   legible size instead of scrolling sideways. */
export interface StorePlan {
  w: number
  h: number
  narrow: boolean
  pos: readonly Pt[]
  tests: Pt & { label: string }
  edges: Edge[]
  testStroke: (id: number) => Stroke
  check: string
  /** Where a node's `id #0N` tag sits, given its label's width. */
  tagAt: (id: number, w: number) => Pt
}

const NARROW_POS: readonly Pt[] = [
  { x: 24, y: 34 },   // text
  { x: 24, y: 104 },  // parse
  { x: 24, y: 174 },  // query
  { x: 24, y: 244 },  // render
  { x: 196, y: 104 }, // auth
  { x: 196, y: 174 }, // export
]

function storePlan(narrow: boolean): StorePlan {
  const pos = narrow ? NARROW_POS : STORE_NODES.map(n => ({ x: n.x, y: n.y }))
  const tests = narrow ? { label: "tests", x: 196, y: 244 } : TESTS_NODE
  const at = (id: number) => ({ ...pos[id]!, name: node(id).name, id })
  const right = (id: number) => pos[id]!.x + widthOf(node(id).name) + 14
  const cx = (id: number) => pos[id]!.x + widthOf(node(id).name) * 0.5

  const wideEdge = (ai: number, bi: number, idx: number): Stroke => {
    const a = at(ai), b = at(bi)
    const aR = right(ai)
    const bL = b.x - 16
    if (Math.abs(a.y - b.y) < 36) {
      const dx = bL - aR
      const arch = (idx % 2 === 0 ? -1 : 1) * (10 + (idx % 3) * 4)
      return sketchCubic(aR, a.y, aR + dx * 0.34, a.y + arch, aR + dx * 0.68, b.y - arch * 0.45, bL, b.y, idx + 1, 2.0)
    }
    if (b.y > a.y) {
      const x0 = cx(ai) + 4, y0 = a.y + 18
      const x3 = bL, y3 = b.y - 2
      return sketchCubic(x0, y0, x0 + (x3 - x0) * 0.16, y3 - 10, x3 - (x3 - x0) * 0.42, y3 + 6, x3, y3, idx + 11, 2.3)
    }
    const x0 = aR, y0 = a.y - 4
    const x3 = cx(bi) - 8, y3 = b.y + 19
    return sketchCubic(x0, y0, x0 + (x3 - x0) * 0.52, y0 - 8, x3 - 20, y3 + 38, x3, y3, idx + 23, 2.3)
  }
  const narrowEdge = (ai: number, bi: number, idx: number): Stroke => {
    const a = at(ai), b = at(bi)
    if (a.x === b.x) {
      // Straight down a column, a slight bow so it reads as ink.
      const x = a.x + 12, y0 = a.y + 16, y3 = b.y - 20, dy = y3 - y0, bow = idx % 2 === 0 ? 4 : -4
      return sketchCubic(x, y0, x + bow, y0 + dy * 0.35, x - bow * 0.5, y0 + dy * 0.65, x, y3, idx + 1, 1.2)
    }
    if (b.x > a.x) {
      const x0 = right(ai), y0 = a.y + 3, x3 = b.x - 16, y3 = b.y
      return sketchCubic(x0, y0, x0 + (x3 - x0) * 0.45, y0 + 2, x3 - (x3 - x0) * 0.4, y3, x3, y3, idx + 11, 1.6)
    }
    // Back across to the left column, landing on the label's top right.
    const x0 = b.x + 8 + (a.x - b.x) * 0.92, y0 = a.y + 16, x3 = cx(bi) + 16, y3 = b.y - 20
    return sketchCubic(x0, y0, x0 - 6, y0 + 30, x3 + 40, y3 - 14, x3, y3, idx + 23, 1.6)
  }
  const edges = STORE_EDGES.map(([a, b], idx) => ({ a, b, ...(narrow ? narrowEdge : wideEdge)(a, b, idx) }))

  const testStroke = (id: number): Stroke => {
    const n = at(id)
    if (narrow) {
      if (id === 3) return sketchCubic(right(3), n.y + 2, right(3) + 28, n.y - 4, tests.x - 44, tests.y + 6, tests.x - 16, tests.y + 2, 73, 1.4)
      if (n.x === tests.x) {
        const x0 = n.x + 12, y0 = n.y + 16
        // auth goes round export on its right; export drops straight onto tests.
        if (id === 4) return sketchCubic(right(4) - 2, n.y + 4, 318, n.y + 40, 304, tests.y - 40, tests.x + 32, tests.y - 18, 81 + id, 1.6)
        return sketchCubic(x0, y0, x0 + 4, y0 + 18, x0 - 2, tests.y - 36, x0, tests.y - 20, 81 + id, 1.2)
      }
      const x0 = right(id), y0 = n.y + 4, x3 = tests.x - 12, y3 = tests.y - 16
      return sketchCubic(x0, y0, x0 + 34, y0 + 40, x3 - 40, y3 - 40, x3, y3, 91 + id, 1.8)
    }
    const tx = tests.x - 18, ty = tests.y
    if (id === 3) {
      const x0 = cx(3) + 14, y0 = n.y + 18
      const x3 = tests.x + 18, y3 = tests.y - 18
      return sketchCubic(x0, y0, x0 + 34, y0 + 28, x3 + 12, y3 - 30, x3, y3, 73, 2.1)
    }
    if (n.y > 120) {
      const x0 = right(id), y0 = n.y + 4
      const dx = tx - x0
      return sketchCubic(x0, y0, x0 + dx * 0.34, y0 + 24, x0 + dx * 0.68, ty + 20, tx, ty + 2, 81 + id, 2.2)
    }
    const x0 = cx(id) + 8, y0 = n.y + 18
    const dx = tx - x0
    return sketchCubic(x0, y0, x0 + dx * 0.34, y0 + 52, tx - dx * 0.24, y0 + 44, tx, ty - 4, 91 + id, 2.2)
  }

  // Delicate, proportional checkmark seated cleanly on the baseline beside `tests`
  const check = `M ${f(tests.x + 55)} ${f(tests.y + 0.5)} L ${f(tests.x + 58.2)} ${f(tests.y + 3.8)} L ${f(tests.x + 64.2)} ${f(tests.y - 4.2)}`
  return {
    w: narrow ? 330 : G.w,
    h: narrow ? 268 : G.h,
    narrow, pos, tests, edges, testStroke, check,
    tagAt: narrow
      ? (id, w) => ({ x: pos[id]!.x + w + 10, y: Math.round(pos[id]!.y - 9) })
      : id => ({ x: pos[id]!.x, y: Math.round(pos[id]!.y - 17) }),
  }
}

export const STORE_PLANS = { wide: storePlan(false), narrow: storePlan(true) } as const

export function storeBfs(start: number): number[] {
  const hops = Array(STORE_NODES.length).fill(99)
  hops[start] = 0
  let changed = true
  for (let step = 0; changed && step < STORE_NODES.length; step++) {
    changed = false
    for (const [u, v] of STORE_EDGES) {
      if (hops[u] === step && hops[v] === 99) {
        hops[v] = step + 1
        changed = true
      }
    }
  }
  return hops
}

const reached = (hops: readonly number[], id: number) => (hops[id] ?? 99) < 99

const EDGE_DUR = 0.27
const WORD_SWEEP = 0.14
const HOP_STRIDE = EDGE_DUR + WORD_SWEEP * 0.72
const TEST_FLIGHT = 0.40
const ABSORB = 0.24
const RENAME_DUR = 0.34
const GLITCH_GLYPHS = ":/#*_~-=+<>"

const REST_HEX = "#6c6c6c"
const RED_HEX = "#dc1f3a"
const unit = (v: number) => Math.min(1, Math.max(0, v))
const smooth = (v: number) => v * v * (3 - 2 * v)
const easeOut = (v: number) => 1 - (1 - v) ** 2.6

interface Live {
  cycle: StoreCycle
  selected: number
  hops: readonly number[]
  testLen: number
  fromText: string
  toText: string
  plan: StorePlan
}

function runSeconds({ cycle, hops }: Live): number {
  if (cycle === "rename") return RENAME_DUR + 0.04
  if (cycle === "body") return 0.05 + TEST_FLIGHT + WORD_SWEEP + ABSORB + 0.12
  const maxHop = Math.max(0, ...hops.filter(h => h < 99))
  return maxHop * HOP_STRIDE + EDGE_DUR + WORD_SWEEP + ABSORB + 0.16
}

function paintWordWave(grad: SVGLinearGradientElement, textEl: SVGTextElement, p: number) {
  if (p <= 0) { textEl.style.fill = REST_HEX; return }
  if (p >= 1.55) { textEl.style.fill = RED_HEX; return }
  const center = -0.22 + smooth(unit(p / 1.15)) * 1.52
  const cool = unit((p - 0.95) / 0.55)
  const s0 = unit(center - 0.48), s1 = unit(center - 0.18), s2 = unit(center), s3 = unit(center + 0.14), s4 = unit(center + 0.30)
  const cr = Math.round(255 + (220 - 255) * cool)
  const cg = Math.round(255 + (31 - 255) * cool)
  const cb = Math.round(255 + (58 - 255) * cool)
  const mr = Math.round(255 + (220 - 255) * cool)
  const mg = Math.round(168 + (31 - 168) * cool)
  const mb = Math.round(182 + (58 - 182) * cool)
  const peak = `rgb(${cr},${cg},${cb})`
  const mid = `rgb(${mr},${mg},${mb})`
  const stops = grad.children as unknown as SVGStopElement[]
  stops[0]!.setAttribute("offset", `${(s0 * 100).toFixed(1)}%`)
  stops[0]!.setAttribute("stop-color", RED_HEX)
  stops[1]!.setAttribute("offset", `${(s1 * 100).toFixed(1)}%`)
  stops[1]!.setAttribute("stop-color", mid)
  stops[2]!.setAttribute("offset", `${(s2 * 100).toFixed(1)}%`)
  stops[2]!.setAttribute("stop-color", peak)
  stops[3]!.setAttribute("offset", `${(s3 * 100).toFixed(1)}%`)
  stops[3]!.setAttribute("stop-color", mid)
  stops[4]!.setAttribute("offset", `${(s4 * 100).toFixed(1)}%`)
  stops[4]!.setAttribute("stop-color", p > 1.05 ? RED_HEX : REST_HEX)
  textEl.style.fill = `url(#${grad.id})`
}

/** Crisp left-to-right monospace glitch scrub from `from` -> `to` in place. */
function glitchWord(from: string, to: string, p: number): string {
  const total = Math.max(from.length, to.length)
  const cursor = p * (total + 1.4)
  let out = ""
  for (let i = 0; i < total; i++) {
    if (i < cursor - 1.1) {
      if (i < to.length) out += to[i]
    } else if (i < cursor) {
      const idx = Math.abs(Math.floor((p * 42 + i * 7) % GLITCH_GLYPHS.length))
      out += GLITCH_GLYPHS[idx]
    } else {
      if (i < from.length) out += from[i]
    }
  }
  return out
}

function startEngine(box: HTMLElement, live: Live): { fire(): void; dispose(): void } {
  const svg = box.querySelector("svg")!
  const all = <T extends Element>(sel: string) => [...svg.querySelectorAll<T>(sel)]
  const traces = all<SVGPathElement>(".sw-trace")
  const arrows = all<SVGPathElement>(".sw-arrow-lit")
  const wakeEdge = all<SVGPathElement>(".sw-wake-edge")
  const glowEdge = all<SVGPathElement>(".sw-glow-edge")
  const nibEdge = all<SVGPathElement>(".sw-nib-edge")
  const names = all<SVGTextElement>(".sw-node text.sw-name")
  const wordGrads = STORE_NODES.map(n => svg.querySelector<SVGLinearGradientElement>(`#sw-wg-${n.id}`)!)
  const testGrad = svg.querySelector<SVGLinearGradientElement>("#sw-wg-tests")!
  const testTrace = svg.querySelector<SVGPathElement>(".sw-test-trace")!
  const testArrow = svg.querySelector<SVGPathElement>(".sw-test-arrow")!
  const wakeTest = svg.querySelector<SVGPathElement>(".sw-wake-test")!
  const glowTest = svg.querySelector<SVGPathElement>(".sw-glow-test")!
  const nibTest = svg.querySelector<SVGPathElement>(".sw-nib-test")!
  const testText = svg.querySelector<SVGTextElement>(".sw-tests text")!
  const testCheck = svg.querySelector<SVGPathElement>(".sw-check")!
  const still = reducedMotion()
  let t = Infinity
  const cues = new Set<string>()
  const once = (key: string, fn: () => void) => {
    if (cues.has(key)) return
    cues.add(key)
    fn()
  }

  const draw = (el: SVGPathElement, len: number, p: number) => {
    el.style.strokeDasharray = `${f(len + 2)}`
    el.style.strokeDashoffset = `${f((len + 2) * (1 - p))}`
    el.style.visibility = p > 0 ? "" : "hidden"
  }

  const nibLayer = (el: SVGPathElement, len: number, raw: number, segLen: number, baseOpacity: number) => {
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

  const paintNib = (wake: SVGPathElement, glow: SVGPathElement, nib: SVGPathElement, len: number, raw: number) => {
    const wLen = Math.min(50, Math.max(20, len * 0.26))
    const gLen = Math.min(24, Math.max(10, len * 0.12))
    const nLen = Math.min(7.5, Math.max(3.5, len * 0.04))
    nibLayer(wake, len, raw, wLen, 0.48)
    nibLayer(glow, len, raw, gLen, 0.78)
    nibLayer(nib, len, raw, nLen, 0.96)
  }

  const apply = (at: number) => {
    const { cycle, selected, hops, testLen, fromText, toText } = live
    const EDGES = live.plan.edges
    const sig = cycle === "sig"
    const body = cycle === "body"

    EDGES.forEach((e, i) => {
      const active = sig && reached(hops, e.a) && reached(hops, e.b)
      const startAt = hops[e.a]! * HOP_STRIDE
      const raw = active ? (at - startAt) / EDGE_DUR : -1
      const p = active ? easeOut(unit(raw)) : 0
      if (raw >= 0.02) once(`hop-${hops[e.a]!}`, () => {
        const h = hops[e.a]!
        const f0 = 110 * Math.pow(1.1892, h)
        playArcGlide({ fromHz: f0, toHz: f0 * 1.3348, dur: 0.24, voice: "ink", gain: 0.08 })
      })
      draw(traces[i]!, e.len, p)
      paintNib(wakeEdge[i]!, glowEdge[i]!, nibEdge[i]!, e.len, raw)
      arrows[i]!.style.visibility = p > 0.88 ? "visible" : "hidden"
    })

    if (cycle === "rename") {
      draw(testTrace, testLen, 0)
      paintNib(wakeTest, glowTest, nibTest, testLen, -1)
      testArrow.style.visibility = "hidden"
      testCheck.style.visibility = "hidden"
      testText.style.fill = REST_HEX
      const rp = unit(at / RENAME_DUR)
      if (rp >= 0.02) once("rename-go", () => playArcGlide({ fromHz: 261.63, toHz: 392.0, dur: 0.17, voice: "shimmer" }))
      if (rp >= 0.92) once("rename-done", () => playResolveNote(1, { kind: "check" }))
      STORE_NODES.forEach((_, id) => {
        if (id === selected) {
          names[id]!.textContent = rp >= 1 ? toText : glitchWord(fromText, toText, rp)
          names[id]!.style.fill = rp < 0.85 ? "#ffffff" : "#f2f2f2"
        } else {
          names[id]!.style.fill = REST_HEX
        }
      })
      return
    }

    const testStart = body ? 0.04 : Math.min(0.42, Math.max(1, ...hops.filter(h => h < 99)) * HOP_STRIDE * 0.5)
    const tRaw = (at - testStart) / TEST_FLIGHT
    const tp = easeOut(unit(tRaw))
    if (tRaw >= 0.02) once("test-go", () => playArcGlide({ fromHz: 146.83, toHz: 220.0, dur: 0.24, voice: "recover", gain: 0.08 }))
    draw(testTrace, testLen, tp)
    paintNib(wakeTest, glowTest, nibTest, testLen, tRaw)
    testArrow.style.visibility = tp > 0.88 ? "visible" : "hidden"

    const testWordP = (at - (testStart + TEST_FLIGHT * 0.86)) / (WORD_SWEEP * 1.25)
    paintWordWave(testGrad, testText, testWordP)
    testCheck.style.visibility = testWordP > 0.65 ? "visible" : "hidden"
    if (testWordP > 0.65) once("test-ok", () => playResolveNote(2, { kind: "check" }))

    STORE_NODES.forEach((_, id) => {
      if (id === selected) { names[id]!.style.fill = "#0a0a0a"; return }
      if (!sig || !reached(hops, id)) { names[id]!.style.fill = REST_HEX; return }
      const arrive = (hops[id]! - 1) * HOP_STRIDE + EDGE_DUR * 0.86
      paintWordWave(wordGrads[id]!, names[id]!, (at - arrive) / WORD_SWEEP)
    })
  }

  const settle = () => {
    t = Infinity
    for (const el of [
      ...traces, ...arrows, ...wakeEdge, ...glowEdge, ...nibEdge,
      testTrace, testArrow, wakeTest, glowTest, nibTest, testCheck,
    ]) {
      el.style.strokeDasharray = ""
      el.style.strokeDashoffset = ""
      el.style.opacity = ""
      el.style.visibility = ""
    }
    if (live.cycle === "rename" && names[live.selected]) {
      names[live.selected]!.textContent = live.toText
    }
    for (const el of names) el.style.fill = ""
    testText.style.fill = ""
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
    if (t >= runSeconds(live)) { settle(); return false }
    apply(t)
    return true
  }, fire)

  const ro = new ResizeObserver(() => box.style.setProperty("--sw-u", `${f(live.plan.w / Math.max(1, box.clientWidth))}`))
  ro.observe(box)
  return { fire, dispose() { ro.disconnect(); clock.dispose(); settle() } }
}

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect

export function StoreWaveSim({ cycle, selected, hops, wave, renamed, onPick }: {
  cycle: StoreCycle
  selected: number
  hops: readonly number[]
  wave: number
  renamed: Readonly<Record<number, boolean>>
  onPick: (id: number) => void
}) {
  const narrow = useNarrowSim()
  const P = narrow ? STORE_PLANS.narrow : STORE_PLANS.wide
  const edited = node(selected)
  const testStroke = P.testStroke(selected)
  const toText = labelOf(edited, renamed)
  const fromText = prevLabelOf(edited, renamed)
  const boxRef = useRef<HTMLDivElement>(null)
  const live = useRef<Live>({ cycle, selected, hops, testLen: testStroke.len, fromText, toText, plan: P })
  Object.assign(live.current, { cycle, selected, hops, testLen: testStroke.len, fromText, toText, plan: P })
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

  const sig = cycle === "sig"
  const isRename = cycle === "rename"
  const testsActive = !isRename

  return (
    <div className="bs-store-graph sw-box" data-narrow={narrow ? "" : undefined} ref={boxRef}>
      <svg viewBox={`0 0 ${P.w} ${P.h}`} role="img" aria-label="Which modules and tests recheck after an edit">
        <defs>
          <filter id="sw-sketch" x="-6%" y="-12%" width="112%" height="124%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency="0.038 0.065" numOctaves={2} seed={11} result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale={2.1} xChannelSelector="R" yChannelSelector="G" />
          </filter>
          {STORE_NODES.map(n => (
            <linearGradient key={n.id} id={`sw-wg-${n.id}`} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={RED_HEX} />
              <stop offset="0%" stopColor={RED_HEX} />
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="0%" stopColor={REST_HEX} />
              <stop offset="0%" stopColor={REST_HEX} />
            </linearGradient>
          ))}
          <linearGradient id="sw-wg-tests" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={RED_HEX} />
            <stop offset="0%" stopColor={RED_HEX} />
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="0%" stopColor={REST_HEX} />
            <stop offset="0%" stopColor={REST_HEX} />
          </linearGradient>
        </defs>

        <g filter="url(#sw-sketch)">
          {P.edges.map((e, i) => (
            <g key={i}>
              <path d={e.ghost} className="sw-track-ghost" />
              <path d={e.d} className="sw-track" />
              <path d={e.arrow} className="sw-arrow" />
            </g>
          ))}

          {P.edges.map((e, i) => {
            const on = sig && reached(hops, e.a) && reached(hops, e.b)
            return (
              <g key={i}>
                <path d={e.d} className="sw-trace" data-on={on ? "" : undefined} />
                <path d={e.arrow} className="sw-arrow-lit" data-on={on ? "" : undefined} />
              </g>
            )
          })}

          <path d={testStroke.d} className="sw-test-trace" data-on={testsActive ? "" : undefined} />
          <path d={testStroke.arrow} className="sw-test-arrow" data-on={testsActive ? "" : undefined} />
          <path d={P.check} className="sw-check" data-on={testsActive ? "" : undefined} />
        </g>

        {P.edges.map((e, i) => (
          <g key={`nib-${i}`}>
            <path d={e.d} className="sw-wake sw-wake-edge" />
            <path d={e.d} className="sw-glow sw-glow-edge" />
            <path d={e.d} className="sw-nib sw-nib-edge" />
          </g>
        ))}
        <path d={testStroke.d} className="sw-wake sw-wake-test" />
        <path d={testStroke.d} className="sw-glow sw-glow-test" />
        <path d={testStroke.d} className="sw-nib sw-nib-test" />

        <g className="sw-tests" data-on={testsActive ? "" : undefined}>
          <text x={f(P.tests.x)} y={Math.round(P.tests.y + G.font * 0.34)} fontSize={G.font}>
            {P.tests.label}
          </text>
        </g>

        {STORE_NODES.map(n => {
          const text = labelOf(n, renamed)
          const w = widthOf(text)
          const isEdited = n.id === selected
          const isStamped = !isRename && isEdited
          const isRenamedFocus = isRename && isEdited
          const isLit = !isRename && (isEdited || (sig && reached(hops, n.id)))
          const stampFilter = `url(#bs-stamp-ink${(n.id % 4) ? `-${(n.id % 4) + 1}` : ""})`
          const { x, y } = P.pos[n.id]!
          const textY = Math.round(y + G.font * 0.34)
          const tag = P.tagAt(n.id, Math.max(w, widthOf(n.name)))
          return (
            <g
              key={n.id}
              className="sw-node"
              data-lit={isLit ? "" : undefined}
              data-edited={isStamped ? "" : undefined}
              data-renamed={isRenamedFocus ? "" : undefined}
              onClick={() => onPick(n.id)}
            >
              <rect x={f(x - 16)} y={y - 20} width={f(Math.max(w, widthOf(n.name)) + 32)} height={40} fill="transparent" />
              {/* Held at rest and settled onto its mark, so picking a node never pops a stamp in. */}
              <rect
                className="sw-stamp sw-stamp-fade"
                data-on={isStamped ? "" : undefined}
                x={f(x - 8)}
                y={f(y - 13)}
                width={f(w + 16)}
                height={26}
                rx={2}
                filter={stampFilter}
              />
              <text className="sw-name" x={f(x)} y={textY} fontSize={G.font}>
                {text}
              </text>
              <g className="sw-id-tag-wrap" data-on={isRenamedFocus ? "" : undefined}>
                <text className="sw-id-tag" x={f(tag.x)} y={tag.y} fontSize={11.5}>
                  {`id ${n.tag}`}
                </text>
              </g>
            </g>
          )
        })}
      </svg>
    </div>
  )
}