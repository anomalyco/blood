import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { HATCH, INK, InkLayer, boxIn, reducedMotion, setText, simClock } from "./inkSim"
import "./sims.css"

/*
 * /btoken · the cold start as a race on one time line, ten times slower than it happened.
 * blood-token opens its compiled .btok, checks the whole image against its BLAKE3 digest, maps
 * it and is ready in 6.39 ms: on this line that is the first twentieth. tiktoken's bar takes the
 * other 121 ms to cross.
 *
 * Both totals are the measured ones for cl100k_base (the public tokbench suite, "vocabulary
 * open": a fresh process, median of 5). tiktoken's three phases are its load path in order, drawn
 * as equal thirds: their split was not timed.
 */

const BLOOD_MS = 6.39
const TIKTOKEN_MS = 127.3
/** Seconds on screen for each measured millisecond: ten times slower. */
const SLOW = 0.01
const PHASES = ["read base64", "decode ranks", "build hash tables"]
const DONE = `${TIKTOKEN_MS} ms · 19.9× slower`
const clockText = (v: number) => `${v.toFixed(1)} ms`

interface Engine { play(): void; dispose(): void }

function startEngine(stage: HTMLElement, canvas: HTMLCanvasElement, clockEl: HTMLElement): Engine {
  const tracks = [...stage.querySelectorAll<HTMLElement>(".cs-track")]
  const times = [...stage.querySelectorAll<HTMLElement>(".cs-time")]
  const layer = InkLayer.create(canvas)
  const still = reducedMotion()
  const total = TIKTOKEN_MS * SLOW
  let t = Infinity // seconds into the race; a settled one is past its end
  let wall = 0
  let grind = 0    // px the hatching has travelled while tiktoken works

  const frame = (dt: number): boolean => {
    wall += dt
    const running = t < total + 0.7
    if (running) t += dt
    const [a, b] = tracks.map(el => boxIn(stage, el)) as [ReturnType<typeof boxIn>, ReturnType<typeof boxIn>]
    const ready = t - BLOOD_MS * SLOW // seconds since blood-token was ready
    const p = Math.min(1, t / total)
    if (running && p < 1) grind += dt * 26
    layer?.begin()
    // blood-token: the whole of its bar, and for a moment the ink it threw
    if (ready >= 0) {
      const y = a.y + (a.h - 12) / 2
      if (ready < 0.6) layer?.rect(a.x, y, 3 + 44 * (1 - Math.exp(-ready * 12)), 12, INK, 1.5 * Math.exp(-ready * 7), 1, 2)
      layer?.rect(a.x, y, Math.max(2, (a.w * BLOOD_MS) / TIKTOKEN_MS), 12, INK, 2.4, Math.exp(-ready * 5), 2)
    }
    // tiktoken: hatching that grinds on until the whole line is crossed
    const y = b.y + b.h / 2
    layer?.rect(b.x, y - 6, Math.max(1, b.w * p), 12, HATCH, 0.36, 0, 0, grind)
    layer?.draw(wall)

    if (!running) return false
    if (t >= total + 0.7) { t = Infinity; return true } // one more frame draws the settled race
    setText(clockEl, clockText(p * TIKTOKEN_MS))
    times[0]!.toggleAttribute("data-on", ready >= 0)
    times[1]!.toggleAttribute("data-on", p >= 1)
    setText(times[1], p >= 1 ? DONE : PHASES[Math.min(2, Math.floor(p * 3))]!)
    return true
  }

  const clock = simClock(stage, frame, () => { if (!still) play() })
  const play = () => {
    if (still) { clock.wake(); return }
    t = 0
    clock.wake()
  }
  const ro = new ResizeObserver(() => clock.wake())
  ro.observe(stage)
  clock.wake()
  return { play, dispose() { ro.disconnect(); clock.dispose(); layer?.dispose() } }
}

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect

export function ColdStartSim() {
  const [run, setRun] = useState(0)
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const clockEl = useRef<HTMLSpanElement>(null)
  const engine = useRef<Engine | null>(null)

  useEffect(() => {
    if (!stage.current || !canvas.current || !clockEl.current) return
    const e = startEngine(stage.current, canvas.current, clockEl.current)
    engine.current = e
    return () => { engine.current = null; e.dispose() }
  }, [])
  const ran = useRef(false)
  useIso(() => { if (ran.current) engine.current?.play(); else ran.current = true }, [run])

  return (
    <>
      <div className="bs-charts-head">
        <span className="cs-what">a new process, the vocabulary on disk</span>
        <button type="button" className="sim-replay" onClick={() => setRun(r => r + 1)}>10× slow motion · replay ↻</button>
      </div>
      <div
        className="sim-stage cs-stage"
        ref={stage}
        role="img"
        aria-label={`A cold start, slowed ten times. blood-token is ready after ${BLOOD_MS} milliseconds; tiktoken after ${TIKTOKEN_MS}, 19.9 times as long.`}
      >
        <canvas className="sim-ink" ref={canvas} aria-hidden="true" />
        <div className="cs-row" aria-hidden="true">
          <span className="cs-name cs-blood">blood-token</span>
          <span className="cs-track"><span className="cs-steps">open → blake3 → mmap</span></span>
          <span className="cs-time" data-on="">{BLOOD_MS} ms · ready</span>
        </div>
        <div className="cs-row" aria-hidden="true">
          <span className="cs-name">tiktoken</span>
          <span className="cs-track" />
          <span className="cs-time" data-on="">{DONE}</span>
        </div>
      </div>
      <div className="bs-foot">
        <span className="bs-foot-left">
          <span>elapsed <span className="cs-clock" ref={clockEl}>{clockText(TIKTOKEN_MS)}</span></span>
          <span>totals are measured · tiktoken's three phases are in order, drawn as equal thirds</span>
        </span>
      </div>
    </>
  )
}