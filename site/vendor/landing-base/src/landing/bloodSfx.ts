/**
 * Procedural UI micro-foley & simulation-reactive synth engine for blood-lang.org:
 *  - Short tactile UI cues (buttons, tabs, links, copy, drop): a soft paper press, rendered
 *    offline in this file at 48 kHz with nothing below 300 Hz (see "Paper press" below).
 *  - Sustained, physics-matched simulation gestures (rising held scan hum, ink-arc glides,
 *    proof strikethroughs, power-cut sags, WAL recovery sweeps, sorted vs unsorted scales)
 *    synthesized on the same Web Audio graph in one cohesive dark-analog D-minor palette.
 */

export type SfxKind = "tab" | "copy" | "drop" | "tick" | "star" | "pop" | "grow"
export type GlideVoice = "ink" | "powerdown" | "recover" | "shimmer" | "dissolve"
export type ResolveKind = "land" | "strike" | "check" | "reject"

/** `blood_sfx.wasm`'s "reese sub" bank, kept only for the rare cues the paper press doesn't cover. */
const BANK = 4

interface BloodSfxWasm {
  memory: WebAssembly.Memory
  blood_alloc: (size: number, align: number) => number
  blood_free: (ptr: number, size: number) => void
  blood_sfx_render: (ptr: number, len: number, sr: number, kindBank: number, pitch: number, seed: number) => number
}

const MUTE_KEY = "blood:sfx-muted"
const KIND_ID: Record<SfxKind, number> = { tab: 0, copy: 1, drop: 2, tick: 3, star: 3, pop: 4, grow: 5 }
const KIND_SEC: Record<SfxKind, number> = { tab: 0.078, copy: 0.142, drop: 0.142, tick: 0.056, star: 0.056, pop: 0.058, grow: 0.026 }
const BASS_PEAK: Record<SfxKind, number> = { tab: 0.29, copy: 0.42, drop: 0.34, tick: 0.22, star: 0.22, pop: 0.25, grow: 0.14 }

const SYNTH_PITCHES = [0.8909, 1.0, 1.1225, 1.1892, 1.3348, 1.4983, 1.0, 1.1892] as const
const SEEDS = [0.4173, 0.2917, 0.6341, 0.7823, 0.3519, 0.5629, 0.8191, 0.2387] as const

// 16-note climbing D-minor pentatonic scale (D2 -> D5) for sorted vs unsorted stdout landings
const SCALE_16 = [
  110.00, 130.81, 146.83, 174.61, 196.00, 220.00, 261.63, 293.66,
  329.63, 349.23, 392.00, 440.00, 523.25, 587.33, 659.25, 698.46,
] as const

let wasmPromise: Promise<BloodSfxWasm | null> | null = null
let wasmReady: BloodSfxWasm | null = null
let ctx: AudioContext | null = null
const cache = new Map<string, AudioBuffer>()
const lastByKind: Record<SfxKind, number> = { tab: 0, copy: 0, drop: 0, tick: 0, star: 0, pop: 0, grow: 0 }
/** When the last cue sounded, so the page-wide click listener (Click.ts) never adds a second one. */
let cueAt = -1e9
let rr = 0

let muted = false
const subs = new Set<() => void>()

if (typeof window !== "undefined") {
  try {
    muted = window.localStorage.getItem(MUTE_KEY) === "1"
  } catch {}
}

// Persistent smooth held bass-synth drone while ReorderSim bars are lengthening
interface ScanHum {
  osc1: OscillatorNode
  osc2: OscillatorNode
  filter: BiquadFilterNode
  gain: GainNode
}
let hum: ScanHum | null = null
let lastHumLanes = 0
let humWatchdog: number | null = null

function ensureHum(ac: AudioContext): ScanHum {
  if (hum) return hum
  const osc1 = ac.createOscillator()
  const osc2 = ac.createOscillator()
  const filter = ac.createBiquadFilter()
  const gain = ac.createGain()
  osc1.type = "triangle"
  osc2.type = "triangle"
  osc1.frequency.value = 73.42 // D2
  osc2.frequency.value = 73.92
  filter.type = "lowpass"
  filter.frequency.value = 140
  filter.Q.value = 1.5
  gain.gain.value = 0
  osc1.connect(filter)
  osc2.connect(filter)
  filter.connect(gain)
  gain.connect(ac.destination)
  osc1.start()
  osc2.start()
  hum = { osc1, osc2, filter, gain }
  return hum
}

/**
 * Smoothly hold a rising warm bass-synth hum while ReorderSim worker bars lengthen.
 * - `progress` (0..1) climbs pitch softly by a musical fourth and opens the low-pass filter.
 * - `activeLanes` (1..8) widens harmonic spread (`rg` stays narrow/solitary, 8-lane `bgrep` swells wider).
 * - Protected by a 140 ms dead-man's watchdog so scrolling offscreen or navigating away can never stick it on.
 */
export function setScanHum(activeLanes: number, progress = 0): void {
  if (typeof window === "undefined") return
  if (humWatchdog !== null) { window.clearTimeout(humWatchdog); humWatchdog = null }
  const lanes = muted || reducedMotion() ? 0 : Math.max(0, Math.min(8, activeLanes))
  if (!ctx || ctx.state !== "running") {
    lastHumLanes = 0
    return
  }
  if (lanes === 0 && !hum) return
  if (lanes === lastHumLanes && lanes === 0) return
  lastHumLanes = lanes

  const h = ensureHum(ctx)
  const now = ctx.currentTime
  if (lanes === 0) {
    h.gain.gain.setTargetAtTime(0, now, 0.045)
    h.filter.frequency.setTargetAtTime(110, now, 0.05)
    return
  }

  humWatchdog = window.setTimeout(() => {
    humWatchdog = null
    setScanHum(0)
  }, 140)

  const p = Math.max(0, Math.min(1, progress))
  if (h.osc1.type !== "sawtooth") h.osc1.type = "sawtooth"
  const root = 58.27 // Bb1, the reese sub bank's root
  const spread = (lanes - 1) / 7
  // Subtle, musical upward rise (up a fourth over the run!) as bars lengthen across the timeline
  const climb = 1 + p * 0.3348
  const baseHz = root * climb * (1 + spread * 0.03)
  const detuneRatio = 1.012
  h.osc1.frequency.setTargetAtTime(baseHz, now, 0.075)
  h.osc2.frequency.setTargetAtTime(baseHz * detuneRatio, now, 0.075)
  const cutoff = 155 + spread * 160 + p * 185
  h.filter.frequency.setTargetAtTime(cutoff, now, 0.065)
  const level = 0.072 + spread * 0.032 + p * 0.014
  h.gain.gain.setTargetAtTime(level, now, 0.045)
}

/**
 * Play a sustained, gliding analog synth gesture synced to an animated arc or state sweep:
 * - `ink`: warm rising pitch+filter glide as a crimson proof/effect/dependency arc draws
 * - `powerdown`: warm analog voltage sag for `EIO` crash / power cut
 * - `recover`: upward harmonic lift for `reboot -> replay wal`
 * - `shimmer`: subtle crystalline zero-cost flutter for in-place `rename`
 * - `dissolve`: quiet downward breath when proof rays fade away
 */
export function playArcGlide(opts: {
  fromHz: number
  toHz: number
  dur: number
  gain?: number
  voice?: GlideVoice
}): void {
  if (typeof window === "undefined" || muted || reducedMotion()) return
  if (!ctx || ctx.state !== "running") return
  const ac = ctx
  const now = ac.currentTime
  const dur = Math.max(0.08, Math.min(0.8, opts.dur))
  const voice = opts.voice ?? "ink"

  const osc1 = ac.createOscillator()
  const osc2 = ac.createOscillator()
  const filter = ac.createBiquadFilter()
  const g = ac.createGain()

  if (voice === "powerdown") {
    osc1.type = "sawtooth"
    osc2.type = "triangle"
    osc1.frequency.setValueAtTime(opts.fromHz, now)
    osc1.frequency.exponentialRampToValueAtTime(Math.max(36, opts.toHz), now + dur)
    osc2.frequency.setValueAtTime(opts.fromHz * 0.5, now)
    osc2.frequency.exponentialRampToValueAtTime(Math.max(28, opts.toHz * 0.5), now + dur)
    filter.type = "lowpass"
    filter.frequency.setValueAtTime(620, now)
    filter.frequency.exponentialRampToValueAtTime(95, now + dur)
    filter.Q.value = 2.2
  } else if (voice === "shimmer") {
    osc1.type = "sine"
    osc2.type = "triangle"
    osc1.frequency.setValueAtTime(opts.fromHz, now)
    osc1.frequency.exponentialRampToValueAtTime(opts.toHz, now + dur)
    osc2.frequency.setValueAtTime(opts.fromHz * 1.4983, now)
    osc2.frequency.exponentialRampToValueAtTime(opts.toHz * 1.503, now + dur)
    filter.type = "bandpass"
    filter.frequency.setValueAtTime(opts.fromHz * 1.8, now)
    filter.Q.value = 1.4
  } else if (voice === "dissolve") {
    osc1.type = "triangle"
    osc2.type = "sine"
    osc1.frequency.setValueAtTime(opts.fromHz, now)
    osc1.frequency.exponentialRampToValueAtTime(Math.max(45, opts.toHz), now + dur)
    osc2.frequency.setValueAtTime(opts.fromHz * 0.5, now)
    osc2.frequency.exponentialRampToValueAtTime(Math.max(36, opts.toHz * 0.5), now + dur)
    filter.type = "lowpass"
    filter.frequency.setValueAtTime(340, now)
    filter.frequency.exponentialRampToValueAtTime(120, now + dur)
    filter.Q.value = 0.8
  } else {
    // `ink` or `recover`
    osc1.type = "sawtooth"
    osc2.type = "sine"
    osc1.frequency.setValueAtTime(opts.fromHz, now)
    osc1.frequency.exponentialRampToValueAtTime(opts.toHz, now + dur)
    const ratio = voice === "recover" ? 1.4983 : 0.5
    osc2.frequency.setValueAtTime(opts.fromHz * ratio, now)
    osc2.frequency.exponentialRampToValueAtTime(opts.toHz * ratio, now + dur)
    filter.type = "lowpass"
    filter.frequency.setValueAtTime(voice === "recover" ? 260 : 210, now)
    filter.frequency.exponentialRampToValueAtTime(voice === "recover" ? 720 : 540, now + dur * 0.85)
    filter.Q.value = 1.4
  }

  const peak = (opts.gain ?? (voice === "powerdown" ? 0.13 : voice === "shimmer" ? 0.065 : 0.095))
  const atk = Math.min(0.024, dur * 0.2)
  g.gain.setValueAtTime(0.0001, now)
  g.gain.linearRampToValueAtTime(peak, now + atk)
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.04)

  osc1.connect(filter)
  osc2.connect(filter)
  filter.connect(g)
  g.connect(ac.destination)

  osc1.start(now)
  osc2.start(now)
  osc1.stop(now + dur + 0.05)
  osc2.stop(now + dur + 0.05)
}

/**
 * Play a musical, restrained dark-analog resolution note synced to a simulation milestone:
 * - `land`: pitched by file index (`0..15`) on a rising D-minor pentatonic scale so sorted output
 *   audibly climbs in order while unsorted output scatters; final landing adds a warm fifth tail!
 * - `strike`: crisp cancel-snick + warm triad confirmation as a proof strikes out a runtime trap
 * - `check`: calm warm two-note fifth bloom for `tests ✓`, `db valid ✓`, or swapped handlers
 * - `reject`: dry, dead-stopped low tritone refusal when undeclared `Net` hits the `✕` barrier
 */
export function playResolveNote(step: number, opts?: { kind?: ResolveKind; final?: boolean; warm?: boolean }): void {
  if (typeof window === "undefined" || muted || reducedMotion()) return
  if (!ctx || ctx.state !== "running") return
  const ac = ctx
  const now = ac.currentTime
  const kind = opts?.kind ?? "land"

  const filter = ac.createBiquadFilter()
  const g = ac.createGain()
  filter.type = "lowpass"
  filter.connect(g)
  g.connect(ac.destination)

  if (kind === "reject") {
    // Dead-stopped dry low tritone thud — zero ring!
    const o1 = ac.createOscillator()
    const o2 = ac.createOscillator()
    o1.type = "triangle"
    o2.type = "sawtooth"
    o1.frequency.setValueAtTime(92, now)
    o1.frequency.exponentialRampToValueAtTime(64, now + 0.085)
    o2.frequency.setValueAtTime(130, now) // tritone crunch
    o2.frequency.exponentialRampToValueAtTime(90, now + 0.085)
    filter.frequency.setValueAtTime(340, now)
    filter.frequency.exponentialRampToValueAtTime(110, now + 0.085)
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(0.19, now + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.095)
    o1.connect(filter)
    o2.connect(filter)
    o1.start(now); o2.start(now)
    o1.stop(now + 0.11); o2.stop(now + 0.11)
    return
  }

  if (kind === "check") {
    // Calm two-note fifth bloom (`D3 + A3`, or `A2 + E3` when warm/OS)
    const root = opts?.warm ? 110.0 : 146.83
    const base = root * (1 + (step % 3) * 0.12)
    const o1 = ac.createOscillator()
    const o2 = ac.createOscillator()
    o1.type = "triangle"
    o2.type = "sine"
    o1.frequency.setValueAtTime(base, now)
    o2.frequency.setValueAtTime(base * 1.4983, now)
    filter.frequency.setValueAtTime(680, now)
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.24)
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(0.11, now + 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26)
    o1.connect(filter)
    o2.connect(filter)
    o1.start(now); o2.start(now)
    o1.stop(now + 0.28); o2.stop(now + 0.28)
    return
  }

  if (kind === "strike") {
    // Crisp proof slash transient + warm triad confirmation (`D3`, `F3`, `A3`)
    const triad = [146.83, 174.61, 220.0] as const
    const hz = triad[Math.abs(step) % triad.length]!
    const o1 = ac.createOscillator()
    const o2 = ac.createOscillator()
    o1.type = "triangle"
    o2.type = "sine"
    o1.frequency.setValueAtTime(hz * 1.25, now)
    o1.frequency.exponentialRampToValueAtTime(hz, now + 0.025)
    o2.frequency.setValueAtTime(hz * 2, now)
    filter.frequency.setValueAtTime(920, now)
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.15)
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(0.125, now + 0.003)
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.17)
    o1.connect(filter)
    o2.connect(filter)
    o1.start(now); o2.start(now)
    o1.stop(now + 0.19); o2.stop(now + 0.19)
    return
  }

  // `land` (ReorderSim stdout slot 0..15): pitch maps to file index so sorted runs climb cleanly!
  const hz = SCALE_16[Math.max(0, Math.min(SCALE_16.length - 1, step))]!
  const dur = opts?.final ? 0.28 : 0.11
  const o1 = ac.createOscillator()
  const o2 = ac.createOscillator()
  o1.type = "triangle"
  o2.type = "sine"
  o1.frequency.setValueAtTime(hz, now)
  o2.frequency.setValueAtTime(opts?.final ? hz * 0.5 : hz * 0.5, now)
  filter.frequency.setValueAtTime(Math.min(1100, hz * 2.8), now)
  filter.frequency.exponentialRampToValueAtTime(Math.max(180, hz * 1.1), now + dur)
  g.gain.setValueAtTime(0.0001, now)
  g.gain.linearRampToValueAtTime(opts?.final ? 0.13 : 0.095, now + 0.004)
  g.gain.exponentialRampToValueAtTime(0.0001, now + dur)
  o1.connect(filter)
  o2.connect(filter)
  o1.start(now); o2.start(now)
  o1.stop(now + dur + 0.02)
  o2.stop(now + dur + 0.02)
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) setScanHum(0)
  })
}
if (typeof window !== "undefined") {
  const stopHum = () => setScanHum(0)
  window.addEventListener("blur", stopHum)
  window.addEventListener("pagehide", stopHum)
  window.addEventListener("popstate", stopHum)
}

export function isSfxMuted(): boolean { return muted }

/** Whether anything may sound at all: not muted, and no reduced-motion preference. */
export function sfxAudible(): boolean {
  return typeof window !== "undefined" && !muted && !reducedMotion()
}

/** The page's one AudioContext, made on demand. Ask inside a user gesture, as playSfx does. */
export function sfxContext(): AudioContext | null { return ensureCtx() }

let tabHushUntil = 0
let tabGainScale = 1

export function setTabSfxGain(gain: number): void {
  tabGainScale = Math.max(0, Math.min(1, gain))
}
/**
 * Keep the next tab click silent for a moment. The arrow-key groove (bloodGroove.ts) plays a
 * note of its riff for each tab it steps, in place of the click.
 */
export function hushTabSfx(ms = 90): void {
  if (typeof performance !== "undefined") tabHushUntil = performance.now() + ms
}
export function subscribeSfx(fn: () => void): () => void {
  subs.add(fn)
  return () => { subs.delete(fn) }
}
export const subscribeSfxMuted = subscribeSfx

export function toggleSfxMuted(): boolean {
  muted = !muted
  if (muted) setScanHum(0)
  try { window.localStorage.setItem(MUTE_KEY, muted ? "1" : "0") } catch {}
  for (const fn of subs) fn()
  if (!muted) playSfx("tab", 2)
  return muted
}

function reducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
}

function ensureWasm(): Promise<BloodSfxWasm | null> {
  if (wasmReady) return Promise.resolve(wasmReady)
  if (!wasmPromise) {
    wasmPromise = (async () => {
      try {
        const res = await fetch("/wasm/blood_sfx.wasm")
        if (!res.ok) return null
        const bytes = await res.arrayBuffer()
        const { instance } = await WebAssembly.instantiate(bytes, {})
        const exp = instance.exports as unknown as BloodSfxWasm
        if (typeof exp.blood_sfx_render !== "function") return null
        wasmReady = exp
        return exp
      } catch {
        return null
      }
    })()
  }
  return wasmPromise
}

if (typeof window !== "undefined" && !reducedMotion()) {
  void ensureWasm()
}

function ensureCtx(): AudioContext | null {
  if (typeof window === "undefined") return null
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return null
    try { ctx = new Ctor() } catch { return null }
  }
  return ctx
}

function bufferFor(w: BloodSfxWasm, ac: AudioContext, kind: SfxKind, variant: number): AudioBuffer {
  const key = `${kind}:${variant}`
  const hit = cache.get(key)
  if (hit) return hit
  const sr = ac.sampleRate || 48000
  const frames = Math.max(256, Math.round(sr * KIND_SEC[kind]))
  const bytes = frames * 4
  const ptr = w.blood_alloc(bytes, 4)
  const pitch = SYNTH_PITCHES[variant % SYNTH_PITCHES.length]!
  w.blood_sfx_render(ptr, frames, sr, (BANK << 3) | KIND_ID[kind], pitch, SEEDS[variant % SEEDS.length]!)
  const raw = new Float32Array(w.memory.buffer, ptr, frames)
  let maxAbs = 0
  for (let i = 0; i < frames; i++) {
    const a = Math.abs(raw[i]!)
    if (a > maxAbs) maxAbs = a
  }
  const targetPeak = BASS_PEAK[kind]
  const scale = maxAbs > 1e-5 ? targetPeak / maxAbs : 1
  const pcm = new Float32Array(frames)
  for (let i = 0; i < frames; i++) pcm[i] = raw[i]! * scale
  w.blood_free(ptr, bytes)
  const buf = ac.createBuffer(1, frames, sr)
  buf.copyToChannel(pcm, 0)
  cache.set(key, buf)
  return buf
}

function fire(w: BloodSfxWasm, ac: AudioContext, kind: SfxKind, variant: number) {
  const scale = kind === "tab" ? tabGainScale : 1
  if (scale <= 0.005) return
  const start = () => {
    const buf = bufferFor(w, ac, kind, variant)
    const src = ac.createBufferSource()
    src.buffer = buf
    if (scale < 0.999) {
      const g = ac.createGain()
      g.gain.value = scale
      src.connect(g).connect(ac.destination)
    } else {
      src.connect(ac.destination)
    }
    src.start()
  }
  if (ac.state === "suspended") {
    void ac.resume().then(start).catch(() => {})
  } else {
    start()
  }
}

/* ------------------------------------------------------------------ Kawaii Mode voices */

/**
 * Kawaii Mode (hemoKawaiiMode.ts sets `data-hemo-mode="1"`) swaps the reese-sub cues for bright,
 * soft toy-box ones, synthesized right here on the same AudioContext. The dark sheet never
 * reaches this code: its wasm path below is unchanged.
 */
const kawaiiOn = (): boolean => typeof document !== "undefined" && document.documentElement.dataset.hemoMode === "1"

/** Japanese-flavoured major pentatonic from C5: each tab owns a note, so ← → walks a scale. */
const KAWAII_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51, 1567.98, 1760.0] as const
const NOTE = { C6: 1046.5, E6: 1318.51, G6: 1567.98, B6: 1975.53, D7: 2349.32 } as const
const GLOCK = [NOTE.E6, NOTE.G6, NOTE.B6, NOTE.D7] as const

/** The kawaii voices' own round-robin, so the dark sheet's variant order is never disturbed. */
let kawaiiRr = 0
let kawaiiBus: { ac: AudioContext; in: GainNode } | null = null

/** One soft bus for every kawaii voice: a gentle high shelf trim and a limiter so stacks never clip. */
function kawaiiOut(ac: AudioContext): GainNode {
  if (kawaiiBus?.ac === ac) return kawaiiBus.in
  const input = ac.createGain()
  const shelf = ac.createBiquadFilter()
  shelf.type = "highshelf"
  shelf.frequency.value = 5200
  shelf.gain.value = -6
  const limit = ac.createDynamicsCompressor()
  limit.threshold.value = -10
  limit.knee.value = 6
  limit.ratio.value = 8
  limit.attack.value = 0.002
  limit.release.value = 0.08
  input.connect(shelf).connect(limit).connect(ac.destination)
  kawaiiBus = { ac, in: input }
  return input
}

/** One sine (or triangle) partial: a 2–3 ms attack, then an exponential fall to silence at `at + dur`. */
function partial(ac: AudioContext, out: AudioNode, at: number, hz: number, peak: number, dur: number,
  opts?: { type?: OscillatorType; toHz?: number; glide?: number; from?: number }): void {
  const osc = ac.createOscillator()
  const g = ac.createGain()
  osc.type = opts?.type ?? "sine"
  osc.frequency.setValueAtTime(hz * (opts?.from ?? 1), at)
  if (opts?.from !== undefined) osc.frequency.exponentialRampToValueAtTime(hz, at + 0.018)
  if (opts?.toHz !== undefined) osc.frequency.exponentialRampToValueAtTime(opts.toHz, at + (opts.glide ?? dur))
  g.gain.setValueAtTime(0.0001, at)
  g.gain.linearRampToValueAtTime(peak, at + 0.0025)
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  osc.connect(g).connect(out)
  osc.start(at)
  osc.stop(at + dur + 0.02)
  osc.onended = () => { osc.disconnect(); g.disconnect() }
}

function kawaiiVoice(ac: AudioContext, kind: SfxKind, index: number | undefined, scale: number): void {
  const out = kawaiiOut(ac)
  const t = ac.currentTime + 0.002
  const s = scale
  switch (kind) {
    case "tab": {
      // Kalimba / marimba chime: warm sine with a tiny strike-drop, a soft 3x bell, a breath of 2x.
      const i = index ?? (kawaiiRr++ % KAWAII_SCALE.length)
      const hz = KAWAII_SCALE[((i % KAWAII_SCALE.length) + KAWAII_SCALE.length) % KAWAII_SCALE.length]!
      partial(ac, out, t, hz, 0.15 * s, 0.13, { from: 1.012 })
      partial(ac, out, t, hz * 3, 0.034 * s, 0.065)
      partial(ac, out, t, hz * 2, 0.022 * s, 0.05)
      return
    }
    case "star":
    case "tick": {
      // A pastel bubble plip: one sine bending up a fifth-and-a-bit in 45 ms.
      partial(ac, out, t, 660, 0.12 * s, 0.05, { toHz: 920, glide: 0.045 })
      partial(ac, out, t, 1320, 0.018 * s, 0.03, { toHz: 1840, glide: 0.03, type: "triangle" })
      return
    }
    case "copy": {
      // Fairy harp: C6, E6, G6, D7, 28 ms apart, the last one left to ring.
      const notes = [NOTE.C6, NOTE.E6, NOTE.G6, NOTE.D7]
      notes.forEach((hz, k) => {
        const at = t + k * 0.028
        const last = k === notes.length - 1
        partial(ac, out, at, hz, (last ? 0.085 : 0.07) * s, last ? 0.42 : 0.24)
        partial(ac, out, at, hz * 2, 0.016 * s, last ? 0.16 : 0.1)
      })
      return
    }
    case "pop": {
      // Glockenspiel star ping (the bar's inharmonic 2.76x partial) and a quieter twinkle a step up.
      const k = index ?? (kawaiiRr++ & 3)
      const hz = GLOCK[((k % GLOCK.length) + GLOCK.length) % GLOCK.length]!
      const up = GLOCK[(((k + 1) % GLOCK.length) + GLOCK.length) % GLOCK.length]!
      partial(ac, out, t, hz, 0.1 * s, 0.34)
      partial(ac, out, t, hz * 2.76, 0.022 * s, 0.09)
      partial(ac, out, t + 0.045, up, 0.045 * s, 0.24)
      return
    }
    case "drop": {
      // A bouncy jelly bloop: up from 420 to 780 Hz with a little settle, plus a soft fifth.
      partial(ac, out, t, 420, 0.14 * s, 0.17, { toHz: 780, glide: 0.075 })
      partial(ac, out, t, 630, 0.035 * s, 0.11, { toHz: 1170, glide: 0.075, type: "triangle" })
      return
    }
    case "grow": {
      partial(ac, out, t, 1200, 0.035 * s, 0.03, { toHz: 1500, glide: 0.025 })
      return
    }
  }
}

/** Play a kawaii cue now, or as soon as a suspended context resumes inside this gesture. */
function fireKawaii(ac: AudioContext, kind: SfxKind, index: number | undefined): void {
  const scale = kind === "tab" ? tabGainScale : 1
  if (scale <= 0.005) return
  const go = () => { try { kawaiiVoice(ac, kind, index, scale) } catch { /* audio is a nicety */ } }
  if (ac.state === "running") go()
  else void ac.resume().then(go).catch(() => {})
}

/* ------------------------------------------------------------------ Paper press */

/**
 * The plain UI cues are one soft paper press: noise band-passed to roughly 450 to 1900 Hz with a
 * faint body, high-passed so nothing lands below 300 Hz, about 20 ms long. Copy presses and
 * lifts; the drop adds a small bubble. Each is rendered once, deterministically, at 48 kHz and
 * the browser resamples it to the device rate.
 */
export type Paper = "button" | "star" | "copy" | "drop"
export const PAPER_RATE = 48000
const PAPER_CUE: Partial<Record<SfxKind, Paper>> = { tab: "button", tick: "button", star: "star", copy: "copy", drop: "drop" }

/** Which paper press a cue plays, or null for a cue that keeps its own voice. */
export function paperFor(kind: SfxKind): Paper | null { return PAPER_CUE[kind] ?? null }

const frames = (ms: number) => Math.round(ms * PAPER_RATE / 1000)

function lcg(seed: number): () => number {
  let s = seed >>> 0
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2147483648 - 1 }
}

function biquad(x: Float32Array, type: "lp" | "hp" | "bp", hz: number, q: number): Float32Array {
  const w = 2 * Math.PI * hz / PAPER_RATE, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al
  const [b0, b1, b2] = type === "lp" ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : type === "hp" ? [(1 + c) / 2, -(1 + c), (1 + c) / 2] : [al, 0, -al]
  const a1 = -2 * c / a0, a2 = (1 - al) / a0, n0 = b0 / a0, n1 = b1 / a0, n2 = b2 / a0
  const y = new Float32Array(x.length)
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < x.length; i++) {
    const v = n0 * x[i]! + n1 * x1 + n2 * x2 - a1 * y1 - a2 * y2
    x2 = x1; x1 = x[i]!; y2 = y1; y1 = v; y[i] = v
  }
  return y
}

/** Add a sine partial with a linear attack and exponential decay (ms), gliding by `glide`x. */
function sine(out: Float32Array, at: number, hz: number, amp: number, tau: number, atk: number, glide = 1, glideMs = 10) {
  const s0 = frames(at), a = Math.max(1, frames(atk)), k = 1000 / (tau * PAPER_RATE)
  let ph = 0
  for (let i = 0; s0 + i < out.length; i++) {
    const g = Math.exp(-i * k) * Math.min(1, i / a)
    if (g < 1e-5 && i > a) break
    ph += 2 * Math.PI * hz * Math.pow(glide, Math.min(1, i * 1000 / (glideMs * PAPER_RATE))) / PAPER_RATE
    out[s0 + i]! += amp * g * Math.sin(ph)
  }
}

/** Add a band-passed noise burst. */
function burst(out: Float32Array, amp: number, tau: number, atk: number, hz: number, q: number, len: number, seed: number) {
  const n = frames(len), next = lcg(seed), raw = new Float32Array(n), a = Math.max(1, frames(atk)), k = 1000 / (tau * PAPER_RATE)
  for (let i = 0; i < n; i++) raw[i] = next() * Math.exp(-i * k) * Math.min(1, i / a)
  const f = biquad(raw, "bp", hz, q)
  for (let i = 0; i < n && i < out.length; i++) out[i]! += amp * f[i]!
}

/** High-pass (4th-order Butterworth), fade the last `fade` ms to an exact zero, set the peak in dBFS. */
function finish(x: Float32Array, hp: number, peakDb: number, fade: number): Float32Array {
  const y = biquad(biquad(x, "hp", hp, 0.5412), "hp", hp, 1.3066), f = Math.min(y.length, frames(fade))
  for (let i = 0; i < f; i++) y[y.length - 1 - i]! *= i / f
  let peak = 0
  for (const v of y) peak = Math.max(peak, Math.abs(v))
  const g = peak > 0 ? Math.pow(10, peakDb / 20) / peak : 0
  for (let i = 0; i < y.length; i++) y[i]! *= g
  return y
}

function press(hz: number, peakDb: number, seed: number, len = 20): Float32Array {
  const y = new Float32Array(frames(len))
  burst(y, 1, 3.8, 1.4, hz, 0.75, len - 2, seed)
  sine(y, 0, hz * 0.82, 0.05, 3.5, 1)
  return finish(biquad(y, "lp", 1900, 0.7), 450, peakDb, 2)
}

/** A small bubble: a wet tick, then a resonance rising from 760 Hz as it closes. */
function plink(peakDb: number): Float32Array {
  const y = new Float32Array(frames(42))
  burst(y, 0.35, 0.6, 0.15, 3800, 1, 4, 9)
  sine(y, 1, 760, 1, 9, 0.8, 1.9, 16)
  sine(y, 1, 2280, 0.12, 4, 0.8, 1.6, 12)
  return finish(y, 420, peakDb, 6)
}

function layer(len: number, parts: [Float32Array, number][]): Float32Array {
  const y = new Float32Array(frames(len))
  for (const [x, at] of parts) { const s = frames(at); for (let i = 0; i < x.length && s + i < y.length; i++) y[s + i]! += x[i]! }
  return y
}

const PAPER_MAKE: Record<Paper, () => Float32Array> = {
  button: () => press(1000, -22, 5),
  star: () => press(1350, -23, 8),
  copy: () => layer(70, [[press(950, -21, 5), 0], [press(1500, -25, 6, 16), 46]]),
  // The drop is its own line so it can change on its own.
  drop: () => layer(44, [[press(700, -23, 11, 22), 0], [plink(-26), 2]]),
}
const paperPcm = new Map<Paper, Float32Array>()
const paperBuffers = new WeakMap<BaseAudioContext, Map<Paper, AudioBuffer>>()

/** The 48 kHz mono samples of one paper press (cached; treat as read-only). */
export function paperSamples(kind: Paper): Float32Array {
  let pcm = paperPcm.get(kind)
  if (!pcm) paperPcm.set(kind, pcm = PAPER_MAKE[kind]())
  return pcm
}

/** Play one paper press into any BaseAudioContext (live or offline). */
export function playPaper(ac: BaseAudioContext, kind: Paper, gain = 1, out: AudioNode = ac.destination): void {
  if (gain <= 0.005) return
  let map = paperBuffers.get(ac)
  if (!map) paperBuffers.set(ac, map = new Map())
  let buf = map.get(kind)
  if (!buf) {
    const pcm = paperSamples(kind)
    buf = ac.createBuffer(1, pcm.length, PAPER_RATE)
    buf.getChannelData(0).set(pcm)
    map.set(kind, buf)
  }
  const src = ac.createBufferSource()
  src.buffer = buf
  const g = gain < 0.999 ? ac.createGain() : null
  if (g) { g.gain.value = gain; src.connect(g).connect(out) } else src.connect(out)
  src.onended = () => { src.disconnect(); g?.disconnect() }
  src.start()
}

// Quick plain presses in a row, or a held arrow key, get quieter.
let pressHeat = 0, pressAt = -1e9

function firePaper(ac: AudioContext, paper: Paper, scale: number): void {
  if (paper === "button" || paper === "star") {
    const now = performance.now()
    pressHeat = Math.min(1, pressHeat * Math.exp((pressAt - now) / 900) + 0.12)
    pressAt = now
    scale *= 1 - 1.06 * Math.max(0, pressHeat - 0.2)
  }
  if (scale < 0.01) return
  const go = () => { try { playPaper(ac, paper, scale) } catch { /* audio is a nicety */ } }
  if (ac.state === "running") go()
  else void ac.resume().then(go).catch(() => {})
}

/** True when a cue sounded in the last `ms`; a tab or chart that already pressed wins over the page-wide click. */
export function cuedRecently(ms = 60): boolean {
  return typeof performance !== "undefined" && performance.now() - cueAt < ms
}

export function playSfx(kind: SfxKind, index?: number): void {
  if (typeof window === "undefined" || muted || reducedMotion()) return
  const now = performance.now()
  if (kind === "tab" && now < tabHushUntil) return
  if (now - lastByKind[kind] < 16) return
  lastByKind[kind] = now
  cueAt = now
  const ac = ensureCtx()
  if (!ac) return
  if (kawaiiOn()) { fireKawaii(ac, kind, index); return }
  // Safari and iOS only start audio inside the gesture that asked for it: resume now, before
  // anything else resolves, so the first click of a visit is never swallowed.
  if (ac.state !== "running") void ac.resume().catch(() => {})
  const paper = paperFor(kind)
  if (paper) { firePaper(ac, paper, kind === "tab" ? tabGainScale : 1); return }
  const variant = index !== undefined ? Math.abs(index) & 7 : (++rr & 7)
  if (wasmReady) {
    fire(wasmReady, ac, kind, variant)
    return
  }
  void ensureWasm().then(w => { if (w && !muted) fire(w, ac, kind, variant) })
}

export function playSfxIfUnlocked(kind: SfxKind, index?: number): void {
  if (typeof window === "undefined" || muted || reducedMotion()) return
  if (ctx && ctx.state === "running" && kawaiiOn()) {
    const now = performance.now()
    if (now - lastByKind[kind] < 14) return
    lastByKind[kind] = now
    fireKawaii(ctx, kind, index)
    return
  }
  const paper = paperFor(kind)
  if (!ctx || ctx.state !== "running" || (!paper && !wasmReady)) return
  const now = performance.now()
  if (now - lastByKind[kind] < 14) return
  lastByKind[kind] = now
  cueAt = now
  if (paper) { firePaper(ctx, paper, kind === "tab" ? tabGainScale : 1); return }
  const variant = index !== undefined ? Math.abs(index) & 7 : (++rr & 7)
  fire(wasmReady!, ctx, kind, variant)
}