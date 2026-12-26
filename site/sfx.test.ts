import {afterAll, expect, test} from "bun:test"
import {cpSync, mkdtempSync, rmSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"

// A stand-in browser, so the real playSfx path runs without making a sound.
type Source = {data: Float32Array, rate: number, gain: number}
const played: Source[] = [], fetched: string[] = []
let release: (() => void) | null = null
class FakeContext {
  static live: FakeContext
  state = "running"; sampleRate = 44100; currentTime = 0; destination = {}; hold = false
  constructor() { FakeContext.live = this }
  resume() {
    if (!this.hold) { this.state = "running"; return Promise.resolve() }
    return new Promise<void>(done => { release = () => { this.state = "running"; done() } })
  }
  createBuffer(_: number, length: number, rate: number) {
    const data = new Float32Array(length)
    return {data, rate, getChannelData: () => data}
  }
  createGain() { return {gain: {value: 1}, connect: (n: unknown) => n, disconnect() {}} }
  createBufferSource() {
    let node: {gain: {value: number}} | null = null
    const source = {buffer: null as {data: Float32Array, rate: number} | null, onended: null, disconnect() {},
      connect: (n: {gain?: {value: number}}) => { if (n.gain) node = n as {gain: {value: number}}; return n },
      start: () => played.push({data: source.buffer!.data, rate: source.buffer!.rate, gain: node ? node.gain.value : 1})}
    return source
  }
}
const media = {matches: false}
let onLoad: (() => void) | null = null
let idleTimeout = 0
const had = {window: "window" in globalThis, document: "document" in globalThis}
const saved = {window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch}
Object.assign(globalThis, {
  window: {
    AudioContext: FakeContext,
    localStorage: {getItem: () => null, setItem() {}},
    matchMedia: () => media,
    addEventListener: (ev: string, fn: () => void) => { if (ev === "load") onLoad = fn },
    requestIdleCallback: (fn: () => void, opts?: {timeout?: number}) => { idleTimeout = opts?.timeout ?? 0; fn(); return 1 },
  },
  document: {documentElement: {dataset: {}}, addEventListener() {}, hidden: false},
  fetch: (url: string) => { fetched.push(String(url)); return Promise.resolve({ok: false}) },
})
// The build lays the vendored bloodSfx.ts next to SfxVoice.ts; do the same here.
const dir = mkdtempSync(join(tmpdir(), "blood-sfx-"))
cpSync("vendor/landing-base/src/landing/bloodSfx.ts", join(dir, "bloodSfx.ts"))
cpSync("SfxVoice.ts", join(dir, "SfxVoice.ts"))
const sfx = await import(join(dir, "bloodSfx.ts"))
afterAll(() => {
  rmSync(dir, {recursive: true, force: true})
  Object.assign(globalThis, {fetch: saved.fetch})
  for (const key of ["window", "document"] as const) {
    if (had[key]) Object.assign(globalThis, {[key]: saved[key]})
    else delete (globalThis as Record<string, unknown>)[key]
  }
})

// Each cue ignores repeats within 16 ms (of the clock's start, too), and the click window is 60 ms.
const after = (ms: number) => Bun.sleepSync(ms)
const live = () => (sfx.sfxContext(), FakeContext.live)
const press = (kind: string) => { const n = played.length; sfx.playSfx(kind); return played.slice(n) }
const lowShare = (x: Float32Array, rate: number, below: number) => {
  // Parseval over an n-point DFT: the share of energy in the bins under `below` Hz.
  let n = 1; while (n < x.length) n <<= 1
  let total = 0, low = 0
  for (const v of x) total += v * v
  for (let k = 0; k * rate / n < below; k++) {
    let re = 0, im = 0
    for (let i = 0; i < x.length; i++) { const a = -2 * Math.PI * k * i / n; re += x[i]! * Math.cos(a); im += x[i]! * Math.sin(a) }
    low += (k ? 2 : 1) * (re * re + im * im) / n
  }
  return low / total
}

test("module load never fetches and warms the audio context on idle only while audible", () => {
  expect(fetched).toEqual([])
  expect(FakeContext.live).toBeUndefined()
  expect(onLoad).not.toBeNull()
  media.matches = true
  onLoad!()
  expect(FakeContext.live).toBeUndefined()
  media.matches = false
  onLoad!()
  expect(idleTimeout).toBe(2000)
  expect(FakeContext.live).toBeInstanceOf(FakeContext)
  expect(fetched).toEqual([])
})

test("each plain cue plays a quiet, short paper press with no sub, and never fetches", () => {
  after(20)
  // Quick plain presses in a row get quieter: the third is about 0.83 of the first.
  const want = {tab: [-22, 20, 1], tick: [-22, 20, 0.96], star: [-23, 20, 0.83], copy: [-21, 70, 1], drop: [-21.5, 44, 1]} as const
  const heard: Record<string, Float32Array> = {}
  for (const [kind, [peakDb, ms, gain]] of Object.entries(want)) {
    const out = press(kind)
    expect(out.length).toBe(1)
    expect(out[0]!.gain).toBeCloseTo(gain, 1)
    const {data, rate} = out[0]!
    heard[kind] = data
    expect(rate).toBe(48000)
    expect(data.length).toBe(ms * 48)
    expect(data.every(Number.isFinite)).toBe(true)
    expect(20 * Math.log10(Math.max(...Array.from(data, Math.abs)))).toBeCloseTo(peakDb, 0)
    expect(Math.abs(data[0]!)).toBeLessThan(1e-4)
    expect(data[data.length - 1]).toBe(0)
    expect(lowShare(data, rate, 300)).toBeLessThan(0.001)
  }
  expect(heard.tick).toBe(heard.tab!)
  expect(fetched).toEqual([])
  expect(sfx.cuedRecently()).toBe(true)
})

test("a hushed or faded groove step stays silent and still counts as the gesture's cue", () => {
  after(70)
  expect(sfx.cuedRecently()).toBe(false)
  sfx.hushTabSfx(90)
  expect(press("tab")).toEqual([])
  expect(sfx.cuedRecently()).toBe(true)
  after(100)
  sfx.setTabSfxGain(0)
  expect(press("tick")).toEqual([])
  expect(press("star")).toEqual([])
  sfx.setTabSfxGain(0.5)
  const faded = press("tab")[0]!.gain
  expect(faded).toBeGreaterThan(0.1)
  expect(faded).toBeLessThan(0.5)
  sfx.setTabSfxGain(1)
})

test("a press waiting on a suspended context plays once it resumes, unless the reader mutes or it goes stale", async () => {
  const ac = live()
  const settle = async () => { release!(); await Promise.resolve(); await Promise.resolve() }
  const suspend = () => { ac.state = "suspended"; ac.hold = true; after(20); return played.length }

  let n = suspend()
  sfx.playSfx("copy")
  await settle()
  expect(played.length).toBe(n + 1)

  n = suspend()
  sfx.playSfx("copy")
  sfx.toggleSfxMuted()
  await settle()
  expect(played.length).toBe(n)
  after(20)
  expect(press("copy")).toEqual([])
  sfx.toggleSfxMuted()

  n = suspend()
  sfx.playSfx("drop")
  after(200)
  await settle()
  expect(played.length).toBe(n)
  ac.hold = false
})

test("pop is a silent no-op outside kawaii mode and never fetches", () => {
  const ac = live()
  ac.state = "running"; ac.hold = false
  after(70)
  expect(press("pop")).toEqual([])
  expect(sfx.cuedRecently()).toBe(false)
  expect(fetched).toEqual([])
})
