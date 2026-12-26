import {afterAll, expect, test} from "bun:test"

// A stand-in browser, so the real playSfx path runs without making a sound.
type Source = {buffer: {data: Float32Array, sampleRate: number} | null, gain: number}
const played: Source[] = [], fetched: string[] = []
class FakeContext {
  state = "running"; sampleRate = 44100; currentTime = 0; destination = {}
  resume() { return Promise.resolve() }
  createBuffer(_: number, length: number, sampleRate: number) {
    const data = new Float32Array(length)
    return {data, sampleRate, getChannelData: () => data}
  }
  createGain() {
    const node = {gain: {value: 1}, connect: (n: unknown) => n, disconnect() {}}
    return node
  }
  createBufferSource() {
    const source: Source & Record<string, unknown> = {buffer: null, gain: 1, onended: null, disconnect() {}, start: () => played.push(source)}
    source.connect = (n: {gain?: {value: number}}) => { if (n.gain) source.gain = n.gain.value; return n }
    return source
  }
}
const saved = {window: globalThis.window, document: globalThis.document, fetch: globalThis.fetch}
Object.assign(globalThis, {
  window: {AudioContext: FakeContext, localStorage: {getItem: () => null, setItem() {}}, matchMedia: () => ({matches: false}), addEventListener() {}},
  document: {documentElement: {dataset: {}}, addEventListener() {}, hidden: false},
  fetch: (url: string) => { fetched.push(String(url)); return Promise.resolve({ok: false}) },
})
afterAll(() => Object.assign(globalThis, saved))
const sfx = await import("./vendor/landing-base/src/landing/bloodSfx")

const want = {button: [-22, 20], star: [-23, 20], copy: [-21, 70], drop: [-21.5, 44]} as const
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

for (const [kind, [peakDb, ms]] of Object.entries(want) as [keyof typeof want, readonly [number, number]][]) {
  test(`the ${kind} press is quiet, short and has no sub`, () => {
    const x = sfx.paperSamples(kind)
    expect(x.every(Number.isFinite)).toBe(true)
    const peak = Math.max(...Array.from(x, Math.abs))
    expect(20 * Math.log10(peak)).toBeCloseTo(peakDb, 0)
    expect(x.length).toBe(ms * sfx.PAPER_RATE / 1000)
    expect(Math.abs(x[0]!)).toBeLessThan(1e-4)
    expect(x[x.length - 1]).toBe(0)
    expect(lowShare(x, sfx.PAPER_RATE, 300)).toBeLessThan(0.001)
  })
}

test("plain cues route to the paper press; the rest keep their voices", () => {
  expect(["tab", "tick", "star", "copy", "drop", "pop", "grow"].map(k => sfx.paperFor(k as never)))
    .toEqual(["button", "button", "star", "copy", "drop", null, null])
})

test("a click plays the press at 48 kHz, never fetches the wasm voice, and respects mute", () => {
  const before = fetched.length
  // Each cue ignores repeats within 16 ms of the clock's start, as it does of its last press.
  Bun.sleepSync(20)
  for (const kind of ["copy", "drop", "tab", "star"] as const) sfx.playSfx(kind)
  expect(played.map(s => s.buffer!.data)).toEqual(["copy", "drop", "button", "star"].map(k => sfx.paperSamples(k as never)))
  expect(played.every(s => s.buffer!.sampleRate === 48000 && s.gain > 0.9)).toBe(true)
  expect(fetched.length).toBe(before)
  expect(sfx.cuedRecently()).toBe(true)
  sfx.toggleSfxMuted()
  const count = played.length
  sfx.playSfx("copy")
  expect(played.length).toBe(count)
})
