import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { playResolveNote, playSfx, playSfxIfUnlocked, setScanHum } from "./bloodSfx"
import { BloodNumber } from "./bloodUi"
import { Tabs } from "./FeatureSections"
import { HATCH, INK, InkLayer, TONE, boxIn, reducedMotion, setText, simClock } from "./inkSim"
import "./sims.css"

/*
 * /bgrep · how sorted output stays parallel. Sixteen files, eight lanes, three commands:
 *
 *   bgrep --sort path   every lane searches; a file that finishes before its turn waits in the
 *                       reorder frontier until each path before it has been written
 *   rg --sort path      the same order from one thread
 *   bgrep --sort none   every lane writes as it finishes: no wait, no fixed order
 *
 * It is a schematic, and says so under the stage: the schedule is worked out here, from the
 * sizes below, and only its clock is measured. Each command's run lasts its measured median
 * (content/bgrep.md: `bgrep 0.1.0`, literal `fn `, 1,820 files, M5 Max), slowed 140 times.
 */

export type ReorderMode = "sorted" | "rg" | "none"
type Mode = ReorderMode
const MODES: [Mode, string][] = [["sorted", "bgrep --sort path"], ["rg", "rg --sort path"], ["none", "bgrep --sort none"]]

const FILES = "abcdefghijklmnop"
/** How long each file takes to search, in the schedule's own units. */
const SIZE = [4, 2, 6, 3, 5, 2, 7, 3, 4, 2, 5, 3, 6, 2, 4, 3]
const LANES = 8
/** Measured medians in ms. */
const MEDIAN: Record<Mode, number> = { sorted: 18.407, rg: 37.559, none: 15.25 }
/** Seconds on screen for each measured millisecond. */
const SLOW = 0.14
/** Seconds between two files leaving the frontier in one flush. */
const BURST = 0.05

/*
 * How a file moves, all of it read off the run's clock. A finished bar gathers into a chip at
 * its tip, the chip glides along a shallow arc (to the frontier and on to stdout, or straight
 * to stdout when nothing is sorted), and stdout absorbs it. A glide is minimum-jerk, so it leaves and lands at rest.
 */
/** Seconds a finished bar takes to physically condense into its chip (left edge pulls into right tip). */
const GATHER = 0.14
/** Seconds from the frontier to stdout; and from a lane to the frontier, for the file stdout was waiting for. */
const FLY = 0.32
/** Seconds from a lane to the frontier for a file that will wait there: by then the files leaving ahead of it are gone. */
const ENTER = 0.42
/** Seconds from a lane straight to stdout. */
const DIRECT = 0.42
/** Seconds the file stdout was waiting for spends on its way through the frontier: it swings by the head and never stops. */
const PASS = 0.16
/** Seconds the delicate slipstream behind a moving chip takes to cool. */
const COOL = 0.095
/** How level an arc comes into the frontier: at 0.5 a chip would slide in along its own row, crossing no other. */
const LEAN = 0.4
/** Px above its slot an arc into stdout is aimed (below, past the first row): a chip drops into place and crosses no written letter. */
const HOP = 24
/** The frontier's critically damped spring, in 1/s: a waiting file changes rank without a jolt. */
const STIFF = 22
/** Seconds after the last landing for its ink to soak in. */
const SOAK = 0.5

interface Job {
  file: number; lane: number; start: number; end: number; emit: number; burst: number; slot: number
  /** Whether it goes by way of the frontier; then the seconds its bar ends, it leaves the lane, leaves for stdout, and lands. */
  parks: boolean; done: number; launch: number; flush: number; land: number
  /** Seconds it takes from its lane to the frontier; and the second it gives up its place there: when it leaves, or has swung by. */
  enter: number; hold: number
}
interface Plan { jobs: Job[]; span: number; peak: number; unit: number; rest: number }

/** The whole run of a command, decided before it plays: who searches what, and when stdout takes it. */
function plan(mode: Mode): Plan {
  const lanes = mode === "rg" ? 1 : LANES
  const free: number[] = Array(lanes).fill(0)
  const jobs: Job[] = []
  // Work is handed out in path order, to whichever lane is free first.
  for (let file = 0; file < FILES.length; file++) {
    let lane = 0
    for (let i = 1; i < lanes; i++) if (free[i]! < free[lane]!) lane = i
    jobs.push({ file, lane, start: free[lane]!, end: free[lane]! + SIZE[file]!, emit: 0, burst: 0, slot: 0, parks: false, done: 0, launch: 0, flush: 0, land: 0, enter: 0, hold: 0 })
    free[lane]! += SIZE[file]!
  }
  // Sorted, stdout takes a file only once every path before it is out. Unsorted, at once.
  let frontier = 0
  for (const j of jobs) {
    frontier = Math.max(frontier, j.end)
    j.emit = mode === "sorted" ? frontier : j.end
  }
  const written = [...jobs].sort((x, y) => x.emit - y.emit || (mode === "none" ? x.lane - y.lane : x.file - y.file))
  written.forEach((j, i) => {
    j.slot = mode === "none" ? i : j.file
    j.burst = i > 0 && written[i - 1]!.emit === j.emit ? written[i - 1]!.burst + 1 : 0
  })
  const span = Math.max(...jobs.map(j => j.emit))
  const peak = Math.max(...jobs.map(at => jobs.filter(j => j.end <= at.end && j.emit > at.end).length))
  const unit = (MEDIAN[mode] * SLOW) / span
  // The flights, in seconds. Sorted, every file goes by way of the frontier, and the files of one
  // flush leave it a BURST apart, so they land in path order. Otherwise a file goes straight to stdout.
  for (const j of jobs) {
    const due = j.emit * unit + j.burst * BURST
    j.done = j.end * unit
    j.parks = mode === "sorted"
    j.launch = j.parks ? j.done + GATHER : Math.max(due, j.done + GATHER)
    j.flush = j.parks ? due + GATHER + PASS : j.launch
    j.land = j.flush + (j.parks ? FLY : DIRECT)
    j.enter = due > j.done ? ENTER : FLY
    j.hold = Math.max(j.flush, j.launch + j.enter)
  }
  return { jobs, span, peak, unit, rest: Math.max(...jobs.map(j => j.land)) + SOAK }
}
const PLAN: Record<Mode, Plan> = { sorted: plan("sorted"), rg: plan("rg"), none: plan("none") }

const name = (file: number) => `${FILES[file]}.blood`
const ms = (v: number) => `${v.toFixed(2)} ms`
/** Minimum-jerk travel from 0 to 1: no speed and no acceleration at either end. */
const glide = (p: number) => p <= 0 ? 0 : p >= 1 ? 1 : p * p * p * (p * (p * 6 - 15) + 10)

/** What each command's stage reads once its run has settled; also what the server renders. */
function settled(mode: Mode) {
  const { jobs, peak } = PLAN[mode]
  const out: string[] = []
  for (const j of jobs) out[j.slot] = FILES[j.file]!
  const last = (lane: number) => jobs.filter(j => j.lane === lane).pop()
  return {
    out,
    lane: (lane: number) => { const j = last(lane); return j ? name(j.file) : "idle · 1 thread" },
    clock: ms(MEDIAN[mode]),
    wait: mode === "sorted" ? "drained" : mode === "rg" ? "not needed" : "skipped",
    verdict: mode === "sorted" ? ["in path order", "same every run"]
      : mode === "rg" ? ["in path order", "2.04× slower"]
      : ["any order", "1.21× faster"],
    status: mode === "sorted" ? `16 files in path order · at most ${peak} waited in the frontier at once`
      : mode === "rg" ? "16 files in path order · one thread, 2.04× the time of bgrep --sort path"
      : "16 files in the order they finished, which differs from run to run",
  }
}

interface StatusState { mode: Mode; written: number; waiting: number; nextName: string | null; done: boolean }
interface Engine { play(mode: Mode): void; dispose(): void }

function startEngine(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  foot: HTMLElement,
  first: Mode,
  onStatus: (s: StatusState) => void,
): Engine {
  const all = <T extends Element = HTMLElement>(sel: string) => [...stage.querySelectorAll<T>(sel)]
  const files = all(".rs-file"), tracks = all(".rs-track"), slots = all(".rs-slot"), chips = all(".rs-chip"), verdicts = all(".rs-verdict")
  const front = stage.querySelector<HTMLElement>(".rs-front")!, wait = stage.querySelector<HTMLElement>(".rs-wait")!
  const clockEl = stage.querySelector<HTMLElement>(".rs-clock")!
  let lastStatusKey = ""
  const emitStatus = (s: StatusState) => {
    const key = `${s.mode}|${s.written}|${s.waiting}|${s.nextName ?? ""}|${s.done ? 1 : 0}`
    if (key === lastStatusKey) return
    lastStatusKey = key
    onStatus(s)
  }
  const layer = InkLayer.create(canvas)
  const still = reducedMotion()

  let mode = first
  let t = Infinity // seconds into the run; a settled run is past its end
  // All a chip remembers: its rank in the frontier, in lines, on a spring; and what its element was last told.
  const chip = Array.from({ length: FILES.length }, () => ({ rank: 0, vel: 0, goal: 0, out: false, popped: false, landed: false, tf: "", op: "0" }))
  let geo = { tracks: tracks.map(el => boxIn(stage, el)), front: boxIn(stage, front), slots: slots.map(el => boxIn(stage, el)) }
  let chipW = 16, chipH = 16, dpr = 1
  /** Onto the ink layer's pixel grid: a chip's letter and its square then move as one. */
  const snap = (v: number) => Math.round(v * dpr) / dpr
  const measure = () => {
    geo = { tracks: tracks.map(el => boxIn(stage, el)), front: boxIn(stage, front), slots: slots.map(el => boxIn(stage, el)) }
    dpr = Math.min(devicePixelRatio || 1, 2)
    chipW = Math.max(8, Math.floor((geo.slots[0]!.w - 2) * dpr) / dpr)
    chipH = Math.floor(Math.min(18, geo.tracks[0]!.h - 7) * dpr) / dpr
    stage.style.setProperty("--rs-chip-w", `${chipW}px`)
    stage.style.setProperty("--rs-chip-h", `${chipH}px`)
  }
  const hide = () => chips.forEach((el, i) => { el.style.opacity = chip[i]!.op = "0" })

  /** Put the type in its settled state; a run then rewrites it as it goes. */
  const settle = () => {
    const s = settled(mode)
    files.forEach((el, lane) => { setText(el, s.lane(lane)); el.removeAttribute("data-live") })
    slots.forEach((el, i) => { setText(el, s.out[i]!); el.setAttribute("data-on", "") })
    hide()
    chips.forEach(el => { el.style.willChange = "" })
    verdicts.forEach((el, i) => { setText(el, s.verdict[i]!); el.setAttribute("data-on", "") })
    setText(clockEl, s.clock)
    setText(wait, s.wait)
    emitStatus({ mode, written: FILES.length, waiting: 0, nextName: null, done: true })
  }

  /** Where a chip's top left is at second `tau` of the run, and how hard it is moving (0 at rest, 1 mid-flight). */
  let px = 0, py = 0, heat = 0
  const where = (j: Job, tau: number) => {
    const box = geo.tracks[j.lane]!, slot = geo.slots[j.slot]!
    const ax = box.x + (j.end * box.w) / PLAN[mode].span - chipW - 3, ay = box.y + (box.h - chipH) / 2
    const sx = slot.x + (slot.w - chipW) / 2, sy = slot.y + (slot.h - chipH) / 2
    // Each flight is a quadratic arc: `bow` is how far the chip is pulled off the chord toward the arc's control point.
    const hop = slot.y > geo.slots[0]!.y + 1 ? -HOP : HOP
    if (!j.parks) {
      const s = glide((tau - j.launch) / DIRECT), bow = s * (1 - s)
      px = ax + (sx - ax) * (s + bow)
      py = ay + (sy - ay) * (s + bow) - 2 * bow * hop
      heat = 4 * bow
      return
    }
    // Two arcs through the chip's place in the frontier. That place rides the spring, so both arcs bend with it.
    const fx = geo.front.x, fy = geo.front.y + chip[j.file]!.rank * box.h + (box.h - chipH) / 2
    const a = glide((tau - j.launch) / j.enter), b = glide((tau - j.flush) / FLY)
    const bowA = a * (1 - a), bowB = b * (1 - b)
    px = ax + (fx - ax) * a + (sx - fx) * (b + bowB)
    py = ay + (fy - ay) * (a + 2 * LEAN * bowA) + (sy - fy) * (b + bowB) - 2 * bowB * hop
    heat = 4 * Math.max(bowA, bowB)
  }

  /** Subtle, fast-cooling slipstream behind a flying chip — keeps the chip itself as the focal object. */
  const wake = (j: Job) => {
    const head = Math.min(t, j.land)
    if (!layer || head <= j.launch || t - head >= COOL) return
    if (j.parks && t < j.flush && t > j.launch + j.enter + COOL) return
    where(j, head)
    let tau = head, step = 0.0035, lx = px, ly = py
    for (let n = 0; n < 96; n++) {
      tau -= step
      const since = t - tau
      if (tau <= j.launch || since >= COOL) break
      where(j, tau)
      const moved = Math.hypot(px - lx, py - ly), cool = 1 - since / COOL
      const thick = 0.9 + 1.5 * cool * cool
      if (moved > 0.08) layer.rect(px + (chipW - thick) / 2, py + (chipH - thick) / 2, thick, thick, INK, 0.34 * Math.pow(cool, 2.2), 0.15 + 0.35 * cool, j.file)
      step = Math.min(0.025, Math.max(0.0015, (step * thick * 0.65) / Math.max(moved, 0.02)))
      lx = px
      ly = py
    }
  }

  /** A chip's letter, set over its square. */
  const show = (file: number, x: number, y: number, opacity: number) => {
    const c = chip[file]!, el = chips[file]!
    const tf = `translate3d(${x}px, ${y}px, 0)`
    if (tf !== c.tf) el.style.transform = c.tf = tf
    const op = opacity >= 0.995 ? "1" : opacity <= 0.01 ? "0" : opacity.toFixed(3)
    if (op !== c.op) el.style.opacity = c.op = op
  }

  const frame = (dt: number, now: number): boolean => {
    const { jobs, span, unit, rest } = PLAN[mode]
    const total = span * unit
    const running = t !== Infinity
    if (running) t += dt
    const u = t / unit
    const lineH = geo.tracks[0]!.h
    layer?.begin()

    // The lanes: each file a bar on its lane's own time line; crimson while it is searched.
    const lanes = mode === "rg" ? 1 : LANES
    let liveCount = 0
    for (let lane = 0; lane < lanes; lane++) {
      const box = geo.tracks[lane]!, per = box.w / span, y = box.y + (lineH - 12) / 2
      let shown = -1, live = false
      for (const j of jobs) {
        if (j.lane !== lane || u < j.start) continue
        const x = box.x + j.start * per, w = (j.end - j.start) * per - 3
        shown = j.file
        if (u >= j.end) {
          layer?.rect(x, y, w, 12, HATCH, 0.26)
          continue
        }
        live = true
        const done = Math.max(2, (w * (u - j.start)) / (j.end - j.start))
        layer?.rect(x, y, done, 12, INK, 1, 0.5, lane)
        layer?.rect(x + done + 1, y, w - done - 1, 12, HATCH, 0.17)
      }
      if (live) liveCount++
      if (running) {
        setText(files[lane], shown < 0 ? "" : name(shown))
        files[lane]!.toggleAttribute("data-live", live)
      }
    }
    if (!running) { setScanHum(0); layer?.draw(now / 1000); return false }
    setScanHum(liveCount, Math.min(1, t / Math.max(0.1, total)))

    // The frontier keeps path order. A file's rank is a spring's target, so a retarget carries its speed over.
    let rank = 0
    for (const j of jobs) {
      if (!j.parks || t < j.done) continue
      const c = chip[j.file]!
      // A file has its place from the moment its bar ends, so the files after it make room before it
      // arrives. Once it has left, or swung by, it keeps the place it left from.
      if (t < j.hold) c.goal = rank++
      if (!c.out) { c.out = true; c.rank = c.goal; c.vel = 0; continue }
      const d = c.rank - c.goal, k = c.vel + STIFF * d, decay = Math.exp(-STIFF * dt)
      c.rank = c.goal + (d + k * dt) * decay
      c.vel = (c.vel - k * STIFF * dt) * decay
    }

    for (const j of jobs) wake(j)
    for (const j of jobs) {
      if (t < j.done) continue
      const jc = chip[j.file]!
      if (!jc.popped) {
        jc.popped = true
        playSfxIfUnlocked("pop", j.lane)
      }
      const age = t - j.land
      if (age >= 0) {
        // Absorb: on contact the slot takes the letter, and the chip's ink soaks into the sheet.
        const c = chip[j.file]!
        if (!c.landed) {
          c.landed = true
          setText(slots[j.slot], FILES[j.file]!)
          slots[j.slot]!.setAttribute("data-on", "")
          playResolveNote(j.file, { kind: "land", final: j.slot === FILES.length - 1 })
        }
        where(j, j.land)
        const x = snap(px), y = snap(py), ink = Math.exp(-age * 11)
        if (ink > 0.004) {
          const seep = 1.5 * (1 - Math.exp(-age * 9))
          layer?.rect(x - seep, y - seep, chipW + 2 * seep, chipH + 2 * seep, INK, 2.4 * ink, 0.5 + 0.5 * Math.exp(-age * 24), j.file)
          layer?.rect(x, y, chipW, chipH, TONE, 0.55 * Math.exp(-age * 26), 0, j.file)
        }
        show(j.file, x, y, ink)
        continue
      }
      where(j, t)
      const x = snap(px), y = snap(py), flying = heat
      const gatherP = Math.min(1, Math.max(0, (t - j.done) / GATHER))
      if (gatherP < 1) {
        // Continuity morph: the exact searched rectangle bar condenses smoothly into the chip
        // (left edge glides to chip left, height eases 12px -> chipH, no pop, no pulsar box!).
        const gp = glide(gatherP)
        const box = geo.tracks[j.lane]!, per = box.w / span
        const barX = box.x + j.start * per
        const barW = Math.max(chipW, (j.end - j.start) * per - 3)
        const barY = box.y + (lineH - 12) / 2
        const curX = snap(barX + (x - barX) * gp)
        const curY = snap(barY + (y - barY) * gp)
        const curW = snap(barW + (chipW - barW) * gp)
        const curH = snap(12 + (chipH - 12) * gp)
        const inkBoost = 1 + 1.3 * gp
        const sheen = 0.25 * Math.sin(Math.PI * gp)
        layer?.rect(curX, curY, curW, curH, INK, inkBoost, 0.45 * (1 - gp), j.file)
        if (sheen > 0.01) layer?.rect(curX, curY, curW, curH, TONE, sheen, 0, j.file)
        // Reveal the file letter cleanly during the second half of condensation
        const letterOp = Math.max(0, (gp - 0.42) / 0.58)
        show(j.file, x, y, letterOp * letterOp)
        continue
      }
      // In flight / resting in frontier: calm solid crimson chip with subtle warm sheen on launch
      const launchGlow = Math.exp(-(t - j.launch) * 16) * 0.28
      layer?.rect(x, y, chipW, chipH, INK, 2.3, 0.55 * flying, j.file)
      if (launchGlow > 0.01) layer?.rect(x, y, chipW, chipH, TONE, launchGlow, 0, j.file)
      show(j.file, x, y, 1)
    }
    layer?.draw(now / 1000)

    // What the type says: a file is written when it lands; one being flushed is no longer waiting.
    const written = jobs.filter(j => t >= j.land).length
    const waiting = jobs.filter(j => u >= j.end && u < j.emit).length
    const next = jobs.find(j => u < j.emit)
    setText(clockEl, ms(Math.min(t / total, 1) * MEDIAN[mode]))
    if (t >= rest) { setScanHum(0); settle(); t = Infinity; return true } // one more frame draws the settled lanes
    setText(wait, mode !== "sorted" ? settled(mode).wait : next ? `next: ${FILES[next.file]}` : "drained")
    emitStatus({ mode, written, waiting, nextName: next ? name(next.file) : null, done: false })
    return true
  }

  const clock = simClock(stage, frame, () => { if (!still) play(mode) }, () => setScanHum(0))
  const play = (next: Mode) => {
    mode = next
    measure()
    if (still) { settle(); t = Infinity; clock.wake(); return }
    t = 0
    for (const c of chip) { c.out = c.popped = c.landed = false; c.rank = c.vel = c.goal = 0 }
    hide()
    chips.forEach((el, i) => { el.style.willChange = "transform, opacity"; setText(el, FILES[i]!) })
    slots.forEach(el => { setText(el, "·"); el.removeAttribute("data-on") })
    verdicts.forEach(el => el.removeAttribute("data-on"))
    files.forEach((el, lane) => { if (lane < (mode === "rg" ? 1 : LANES)) setText(el, "") })
    clock.wake()
  }
  const ro = new ResizeObserver(() => { measure(); clock.wake() })
  ro.observe(stage)
  measure()
  clock.wake()
  return {
    play,
    dispose() { setScanHum(0); ro.disconnect(); clock.dispose(); layer?.dispose() },
  }
}

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect

export function getReorderTimeline() {
  return (["sorted", "rg", "none"] as const).map(m => {
    const p = PLAN[m]
    return {
      mode: m,
      medianMs: MEDIAN[m],
      activeSec: +p.rest.toFixed(4),
      jobs: p.jobs.map(j => ({
        file: FILES[j.file]!,
        lane: j.lane,
        slot: j.slot,
        startSec: +(j.start * p.unit).toFixed(4),
        popSec: +j.done.toFixed(4),
        launchSec: +j.launch.toFixed(4),
        landSec: +j.land.toFixed(4),
      })),
    }
  })
}

export function ReorderSim({
  hideReplay = false,
  controlledMode,
  controlledRun,
}: {
  hideReplay?: boolean
  controlledMode?: ReorderMode
  controlledRun?: number
} = {}) {
  const [innerMode, setInnerMode] = useState<Mode>("sorted")
  const mode = controlledMode ?? innerMode
  const [live, setLive] = useState<StatusState>({ mode: "sorted", written: FILES.length, waiting: 0, nextName: null, done: true })
  // Counts runs: a tab or the replay button starts the next one.
  const [innerRun, setInnerRun] = useState(0)
  const run = controlledRun ?? innerRun
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const foot = useRef<HTMLDivElement>(null)
  const engine = useRef<Engine | null>(null)
  const modeRef = useRef(mode)
  modeRef.current = mode

  useEffect(() => {
    if (!stage.current || !canvas.current || !foot.current) return
    const e = startEngine(stage.current, canvas.current, foot.current, modeRef.current, setLive)
    engine.current = e
    return () => { engine.current = null; e.dispose() }
  }, [])
  const started = useRef(false)
  useIso(() => {
    if (!started.current) { started.current = true; return }
    engine.current?.play(mode)
  }, [run, mode])

  const s = settled(mode)
  return (
    <>
      <div className="bs-charts-head">
        <Tabs items={MODES} value={mode} onChange={m => { setInnerMode(m); setInnerRun(r => r + 1) }} label="Sort modes" />
        {!hideReplay && (
          <button type="button" className="sim-replay" onClick={() => { playSfx("tab"); setInnerRun(r => r + 1) }}>replay ↻</button>
        )}
      </div>
      <div
        className="sim-stage rs-stage"
        ref={stage}
        role="img"
        aria-label={`Eight worker lanes search sixteen files. ${mode === "sorted" ? "Files that finish early wait in the reorder frontier and are written in path order" : mode === "rg" ? "One thread searches them in path order while seven lanes stay idle" : "Each file is written the moment it finishes, in no fixed order"}. The run takes ${s.clock}.`}
      >
        <canvas className="sim-ink" ref={canvas} aria-hidden="true" />
        <div className="rs-grid" aria-hidden="true">
          <div className="rs-head"><span className="rs-wide">8 lanes · </span>16 files</div>
          <div className="rs-head"><span className="rs-wide">reorder </span>frontier</div>
          <div className="rs-head">stdout</div>
          <div className="rs-lanes">
            {Array.from({ length: LANES }, (_, lane) => (
              <div key={lane} className="rs-lane" data-idle={mode === "rg" && lane > 0 ? "" : undefined}>
                <span className="rs-w">w{lane}</span>
                <span className="rs-file">{s.lane(lane)}</span>
                <span className="rs-track" />
              </div>
            ))}
          </div>
          <div className="rs-front"><span className="rs-wait">{s.wait}</span></div>
          <div className="rs-out">
            <div className="rs-slots">
              {s.out.map((ch, i) => <span key={i} className="rs-slot" data-on="">{ch}</span>)}
            </div>
            <div className="rs-clock">{s.clock}</div>
            <div className="rs-verdict" data-on="">{s.verdict[0]}</div>
            <div className="rs-verdict" data-on="">{s.verdict[1]}</div>
          </div>
        </div>
        <div className="rs-chips" aria-hidden="true">
          {[...FILES].map(ch => <span key={ch} className="rs-chip">{ch}</span>)}
        </div>
      </div>
      <div className="bs-foot" ref={foot}>
        <span className="bs-foot-left">
          <span className="rs-status">
            {live.done ? (
              s.status
            ) : live.mode === "rg" ? (
              <>w0 walks alone · <BloodNumber n={live.written} /> of 16 written</>
            ) : live.mode === "none" ? (
              <><BloodNumber n={live.written} /> of 16 written, each as it finishes</>
            ) : live.waiting > 0 && live.nextName ? (
              <><BloodNumber n={live.waiting} /> waiting in the frontier for {live.nextName} · <BloodNumber n={live.written} /> of 16 written</>
            ) : (
              <><BloodNumber n={live.written} /> of 16 written</>
            )}
          </span>
          <span>schematic: 16 of the 1,820 files in bgrep 0.1.0’s ‘fn ’ run · clocks run to the measured medians, slowed 140×</span>
        </span>
      </div>
    </>
  )
}