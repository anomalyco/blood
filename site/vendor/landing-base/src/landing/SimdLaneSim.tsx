import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Tabs } from "./FeatureSections"
import { INK, InkLayer, TONE, boxIn, reducedMotion, setText, simClock } from "./inkSim"
import "./sims.css"

/*
 * /bcsv · one 64-byte block of CSV and the three bit rows the parser makes of it:
 *
 *   quotes   v == '"'           a bit under every quote
 *   inside   prefix_xor(q)      the running XOR of those bits: set from an opening quote to the
 *                               byte before its closing one
 *   records  lf & ~inside       the line breaks that are not inside quotes
 *
 * `std.simd (64B)` makes each row in one step, as pkg/csv does; `scalar (1B)` walks a cursor over
 * the same bytes, one a step, to the same rows. The rows are worked out here with the parser's
 * own arithmetic (prefixXorCarry below is csv.blood's prefix_xor_carry, shift for shift), so a
 * click that makes a byte a quote flips `inside` on every byte after it, as it would in Blood.
 */

type Mode = "simd" | "scalar"
const MODES: [Mode, string][] = [["simd", "std.simd (64B)"], ["scalar", "scalar (1B)"]]
type Preset = "quoted" | "escapes"
const PRESETS: [Preset, string][] = [["quoted", "quoted csv"], ["escapes", "heavy escapes"]]

/** Sixty-four bytes each; a block may end mid-record, as one does in a real file. */
const SAMPLE: Record<Preset, string> = {
  quoted: `"id","note","val"\n1,"a,b\nc",42\n2,"he said ""hi""",99\n3,"ok",7\n4,`,
  escapes: `"k","v"\n"a ""b"" c","x\ny"\n"""q""","1,2"\n"p ""r""\ns","""z"""\n"end`,
}
const N = 64
const ALL = (1n << 64n) - 1n

/** pkg/csv/csv.blood's prefix_xor_carry: bit i is the XOR of the quote bits up to and including i. */
function prefixXorCarry(q: bigint, prev: bigint): bigint {
  let p = (q ^ (q << 1n)) & ALL
  p ^= (p << 2n) & ALL
  p ^= (p << 4n) & ALL
  p ^= (p << 8n) & ALL
  p ^= (p << 16n) & ALL
  return ((p ^ (p << 32n)) & ALL) ^ prev
}
/** `(v == ch).bitmask()`: bit i is set where byte i is `ch`. */
const bitmask = (bytes: readonly string[], ch: string) => bytes.reduce((m, b, i) => (b === ch ? m | (1n << BigInt(i)) : m), 0n)
const bit = (m: bigint, i: number) => ((m >> BigInt(i)) & 1n) === 1n

interface Rows { quotes: bigint; inside: bigint; records: bigint }
function classify(bytes: readonly string[]): Rows {
  const quotes = bitmask(bytes, '"')
  const inside = prefixXorCarry(quotes, 0n)
  return { quotes, inside, records: bitmask(bytes, "\n") & ~inside & ALL }
}
const count = (m: bigint) => { let n = 0; for (let i = 0; i < N; i++) if (bit(m, i)) n++; return n }

/** What the line under the stage says once a run has settled. */
function summary(mode: Mode, rows: Rows): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`
  const found = `${plural(count(rows.quotes), "quote")}, ${plural(count(rows.records), "record")}`
  if (mode === "scalar") return `64 steps, one byte each · ${found}: the same three rows`
  return `1 step · ${found}${bit(rows.inside, N - 1) ? " · the block ends inside a quote, and the next one starts there" : ""}`
}

/** Seconds: when each row of the SIMD step appears, and how long the scalar cursor spends on a byte. */
const AT = { quotes: 0.28, inside: 0.56, records: 0.84, end: 1.7 }
const STEP = 0.055

interface Live { mode: Mode; rows: Rows }
interface Engine { play(): void; pulse(): void; dispose(): void }

function startEngine(stage: HTMLElement, canvas: HTMLCanvasElement, status: HTMLElement, live: { current: Live }, say: () => string): Engine {
  const cells = [...stage.querySelectorAll<HTMLElement>(".sl-b")]
  const strip = stage.querySelector<HTMLElement>(".sl-bytes")!
  const rowEls = [...stage.querySelectorAll<HTMLElement>(".sl-row")]
  const layer = InkLayer.create(canvas)
  const still = reducedMotion()
  let t = Infinity     // seconds into the run; a settled picture is past its end
  let pulsed = -Infinity // when a byte was last toggled, on the frame clock
  let wall = 0
  let seen = N
  const mark = (upTo: number) => {
    if (upTo === seen) return
    for (let i = Math.min(seen, upTo); i < Math.max(seen, upTo); i++) cells[i]!.toggleAttribute("data-unseen", i >= upTo)
    seen = upTo
  }

  const frame = (dt: number): boolean => {
    wall += dt
    const { mode, rows } = live.current
    const end = mode === "simd" ? AT.end : N * STEP + 0.45
    const running = t < end
    if (running) t += dt
    const box = boxIn(stage, strip), cw = box.w / N
    const row = rowEls.map(el => boxIn(stage, el))
    const flash = Math.exp(-(wall - pulsed) * 7)
    // How much of each row shows, in bytes, and how freshly it was laid.
    const cursor = mode === "scalar" && running ? Math.min(N, Math.floor(t / STEP)) : N
    const shows = (at: number) => (mode === "scalar" || !running ? cursor : t >= at ? N : 0)
    const fresh = (at: number) => Math.max(flash, mode === "simd" && running ? Math.exp(-Math.max(0, t - at) * 6) : 0)
    mark(mode === "simd" ? N : cursor)
    layer?.begin()

    if (running && mode === "simd") {
      // one load: the whole block at once
      if (t < 0.7) layer?.rect(box.x, box.y + 1, box.w, box.h - 2, INK, 0.85 * Math.exp(-t * 5), 1, 9)
      layer?.rect(box.x, box.y + box.h - 2, box.w, 2, TONE, 1 - Math.min(1, Math.max(0, (t - 1) / 0.5)), 1)
    } else if (running && cursor < N) {
      layer?.rect(box.x + cursor * cw, box.y + 1, cw, box.h - 2, INK, 0.9, 1, 9)
      layer?.rect(box.x + cursor * cw, box.y + box.h - 2, cw, 2, TONE, 1, 1)
    }

    const [rq, ri, rr] = row as [typeof box, typeof box, typeof box]
    const nq = shows(AT.quotes), ni = shows(AT.inside), nr = shows(AT.records)
    for (let i = 0; i < nq; i++) if (bit(rows.quotes, i)) layer?.rect(box.x + (i + 0.5) * cw - 1, rq.y + (rq.h - 12) / 2, 2, 12, TONE, 1, 1)
    const quoteFlash = fresh(AT.quotes)
    if (quoteFlash > 0.03) for (let i = 0; i < nq; i++) if (bit(rows.quotes, i)) layer?.rect(box.x + i * cw, rq.y + (rq.h - 12) / 2, cw, 12, INK, 0.9 * quoteFlash, 1, i)
    for (let i = 0; i < ni; i++) {
      if (!bit(rows.inside, i)) continue
      let j = i
      while (j + 1 < ni && bit(rows.inside, j + 1)) j++
      layer?.rect(box.x + i * cw, ri.y + (ri.h - 8) / 2, (j - i + 1) * cw, 8, INK, 0.66, fresh(AT.inside) * 0.8, 3)
      i = j
    }
    for (let i = 0; i < nr; i++) {
      if (!bit(rows.records, i)) continue
      const e = fresh(AT.records)
      if (e > 0.02) layer?.rect(box.x + (i - 0.5) * cw, rr.y + (rr.h - 14) / 2, 2 * cw, 14, INK, 1.1 * e, 1, i)
      layer?.rect(box.x + (i + 0.5) * cw - 1.5, rr.y + (rr.h - 14) / 2, 3, 14, TONE, 1, 0)
    }
    layer?.draw(wall)

    if (running && t < end) {
      setText(status, mode === "simd"
        ? "one load: all 64 bytes are compared at once, in registers"
        : cursor < N ? `byte ${cursor + 1} of 64 · ${bit(rows.inside, cursor) ? "inside" : "outside"} quotes` : say())
      return true
    }
    if (running) { t = Infinity; setText(status, say()) }
    return flash > 0.02
  }

  const clock = simClock(stage, frame, () => { if (!still) play() })
  const play = () => {
    if (still) { clock.wake(); return }
    t = 0
    pulsed = -Infinity
    clock.wake()
  }
  const ro = new ResizeObserver(() => clock.wake())
  ro.observe(stage)
  clock.wake()
  return {
    play,
    pulse() { t = Infinity; if (!still) pulsed = wall; mark(N); clock.wake() },
    dispose() { ro.disconnect(); clock.dispose(); layer?.dispose() },
  }
}

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect
const glyph = (b: string) => (b === "\n" ? "↵" : b === " " ? "\u00a0" : b)

export function SimdLaneSim() {
  const [mode, setMode] = useState<Mode>("simd")
  const [preset, setPreset] = useState<Preset>("quoted")
  const [bytes, setBytes] = useState<string[]>(() => [...SAMPLE.quoted])
  // A new run restarts the scan; a new edit only relays the rows.
  const [run, setRun] = useState(0)
  const [edit, setEdit] = useState(0)
  const rows = useMemo(() => classify(bytes), [bytes])
  const stage = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const status = useRef<HTMLSpanElement>(null)
  const live = useRef<Live>({ mode, rows })
  live.current = { mode, rows }
  const engine = useRef<Engine | null>(null)

  useEffect(() => {
    if (!stage.current || !canvas.current || !status.current) return
    const e = startEngine(stage.current, canvas.current, status.current, live, () => summary(live.current.mode, live.current.rows))
    engine.current = e
    return () => { engine.current = null; e.dispose() }
  }, [])
  const ran = useRef(false)
  useIso(() => { if (ran.current) engine.current?.play(); else ran.current = true }, [run])
  const edited = useRef(false)
  useIso(() => { if (edited.current) engine.current?.pulse(); else edited.current = true }, [edit])

  const pickPreset = (p: Preset) => { setPreset(p); setBytes([...SAMPLE[p]]); setRun(r => r + 1) }
  // A byte becomes a quote; a quote goes back to what the sample had there, or to a space.
  const toggle = (i: number) => {
    const was = SAMPLE[preset][i]!
    setBytes(bs => bs.map((b, at) => (at !== i ? b : b === '"' ? (was === '"' ? " " : was) : '"')))
    setEdit(n => n + 1)
  }

  return (
    <>
      <div className="bs-charts-head">
        <Tabs items={MODES} value={mode} onChange={m => { setMode(m); setRun(r => r + 1) }} label="Scanner" />
        <span className="sl-actions">
          <span className="sl-presets" role="group" aria-label="Sample">
            {PRESETS.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={preset === id} data-current={preset === id ? "" : undefined} onClick={() => pickPreset(id)}>{label}</button>
            ))}
          </span>
          <button type="button" className="sim-replay" onClick={() => setRun(r => r + 1)}>replay ↻</button>
        </span>
      </div>
      <div className="sl-scroll">
        <div
          className="sim-stage sl-stage"
          ref={stage}
          role="img"
          aria-label={`Sixty-four bytes of CSV and three rows of bits under them: quotes, bytes inside quotes, and record ends. ${summary(mode, rows)}.`}
        >
          <canvas className="sim-ink" ref={canvas} aria-hidden="true" />
          <div className="sl-grid" aria-hidden="true">
            <span className="sl-label">bytes<span className="sl-expr">u8x64.load</span></span>
            <span className="sl-bytes" onClick={e => { const i = (e.target as HTMLElement).dataset.i; if (i !== undefined) toggle(Number(i)) }}>
              {bytes.map((b, i) => (
                <span
                  key={i}
                  className="sl-b"
                  data-i={i}
                  data-rec={bit(rows.records, i) ? "" : undefined}
                  data-nl={b === "\n" && !bit(rows.records, i) ? "" : undefined}
                >
                  {glyph(b)}
                </span>
              ))}
            </span>
            <span className="sl-label">quotes<span className="sl-expr">v == '"'</span></span><span className="sl-row" />
            <span className="sl-label">inside<span className="sl-expr">prefix_xor(q)</span></span><span className="sl-row" />
            <span className="sl-label">records<span className="sl-expr">lf &amp; ~inside</span></span><span className="sl-row" />
          </div>
        </div>
      </div>
      <div className="bs-foot">
        <span className="bs-foot-left">
          <span className="sl-status" ref={status}>{summary(mode, rows)}</span>
          <span>click a byte to make it a quote, or a quote to remove it: every byte after it changes sides</span>
        </span>
      </div>
    </>
  )
}