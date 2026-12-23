/**
 * Act IV of the requiem (bloodRequiem.ts): a Gregorian choir singing "BLOOD", built from nothing
 * but Web Audio. No samples: every voice is a source-filter model of a human vocal tract.
 *
 *   source   a Rosenberg-B glottal pulse, differentiated, as a 48-harmonic PeriodicWave, plus
 *            breathy pink noise gated through the same tract.
 *   tract    four parallel band-pass formant resonators (F1..F4), a low chest band, and an
 *            anti-resonance notch at 2050 Hz (Q 5) that opens only for the /l/. Each syllable
 *            sweeps /b/ → /l/ → /ʌ/ (F2 darkening toward /ɔ/) → /d/, with a lip burst going in
 *            and an alveolar burst and exhale coming out.
 *   choir    two isons on a low tonic /u/, a fifth drone, three cantors on a Phrygian chant (the
 *            third in parallel organum a fourth below), each with its own vocal-tract scale
 *            (1.04 / 0.97 / 1.00 / 0.95 / 1.02 / 0.98) and vibrato (4.7–5.6 Hz), and one quiet
 *            whisper hard left, dry.
 *   nave     a 6.5 s cathedral impulse made in JS: 42 ms pre-delay, early reflections, and a
 *            three-band diffuse tail with RT60 7.0 s low / 5.2 s mid / 2.4 s high.
 *
 * All of it is rendered ahead on OfflineAudioContexts during Act III into four-channel buffers
 * (dry L/R, nave L/R), so playing it costs one buffer source and a gain or two: the dry can stop
 * dead at the freeze while the nave rings on, and a release can let the nave tail out alone.
 */

const SR = 32000
/** Seconds of nave after the last syllable of a render. */
const TAIL = 7
const NAVE_SECONDS = 6.5

/* ------------------------------------------------------------------ the tract */

type Phone = "b" | "l" | "ʌ" | "ɔ" | "u" | "d" | "ə"
/** Formant centres (Hz) and band gains for a bass/baritone tract of scale 1. */
const PHONES: Record<Phone, { f: readonly number[]; g: readonly number[] }> = {
  b: { f: [220, 900, 2100, 3200], g: [0.8, 0.25, 0.06, 0.03] },
  l: { f: [360, 1000, 2700, 3400], g: [0.9, 0.4, 0.14, 0.08] },
  ʌ: { f: [620, 1180, 2400, 3350], g: [1, 0.7, 0.24, 0.1] },
  ɔ: { f: [560, 860, 2450, 3300], g: [1, 0.55, 0.16, 0.07] },
  u: { f: [300, 760, 2250, 3300], g: [1, 0.32, 0.07, 0.04] },
  d: { f: [260, 1650, 2600, 3500], g: [0.6, 0.45, 0.3, 0.14] },
  ə: { f: [500, 1500, 2500, 3500], g: [0.7, 0.4, 0.2, 0.1] },
}
/** Formant bandwidths (Hz): Q follows the centre so each band keeps its width as it moves. */
const BW = [70, 90, 130, 170] as const
const NOTCH_HZ = 2050
const NOTCH_OFF = 9000

/** The meter rows the choir fills: ison, fifth, cantor, whisper, nave. */
export const CHOIR_STEMS = 5
const ISON = 0, FIFTH = 1, CANTOR = 2, WHISPER = 3

interface VoiceSpec {
  stem: number
  /** Vocal-tract scale: every formant times this. */
  scale: number
  pan: number
  cents: number
  vibHz: number
  vibCents: number
  level: number
  breath: number
  /** Send into the nave. */
  send: number
  /** Seconds behind the beat: a choir never lands as one. */
  lag: number
  whisper?: boolean
}

const CANTOR_A: VoiceSpec = { stem: CANTOR, scale: 1.04, pan: -0.28, cents: -4, vibHz: 5.1, vibCents: 22, level: 1, breath: 0.05, send: 0.55, lag: 0 }
const ISON_A: VoiceSpec = { stem: ISON, scale: 0.97, pan: -0.12, cents: 0, vibHz: 4.7, vibCents: 9, level: 0.82, breath: 0.04, send: 0.5, lag: 0.006 }
const CANTOR_B: VoiceSpec = { stem: CANTOR, scale: 1.0, pan: 0.22, cents: 5, vibHz: 5.6, vibCents: 18, level: 0.9, breath: 0.05, send: 0.55, lag: 0.014 }
const ISON_B: VoiceSpec = { stem: ISON, scale: 0.95, pan: 0.14, cents: 6, vibHz: 4.9, vibCents: 8, level: 0.74, breath: 0.04, send: 0.5, lag: 0.02 }
const CANTOR_C: VoiceSpec = { stem: CANTOR, scale: 1.02, pan: 0.04, cents: -2, vibHz: 5.3, vibCents: 20, level: 0.85, breath: 0.05, send: 0.6, lag: 0.009 }
const FIFTH_V: VoiceSpec = { stem: FIFTH, scale: 0.98, pan: 0.32, cents: 3, vibHz: 5.0, vibCents: 10, level: 0.62, breath: 0.04, send: 0.5, lag: 0.011 }
const WHISPER_V: VoiceSpec = { stem: WHISPER, scale: 1.0, pan: -1, cents: 0, vibHz: 5, vibCents: 0, level: 0.5, breath: 0, send: 0, lag: 0, whisper: true }

/* ------------------------------------------------------------------ shared material */

/**
 * One period of the differentiated Rosenberg-B pulse (open quotient 0.40, closing 0.16), as its
 * first 48 harmonics: g(x) = 3x² − 2x³ opening, 1 − ((t − Tp)/Tn)² closing, then shut.
 */
function glottalCoefficients(harmonics = 48): [Float32Array, Float32Array] {
  const N = 4096, Tp = 0.4, Tn = 0.16
  const d = new Float64Array(N)
  for (let i = 0; i < N; i++) {
    const t = i / N
    if (t <= Tp) { const x = t / Tp; d[i] = (6 * x - 6 * x * x) / Tp }
    else if (t <= Tp + Tn) d[i] = (-2 * (t - Tp)) / (Tn * Tn)
    else d[i] = 0
  }
  const real = new Float32Array(harmonics + 1)
  const imag = new Float32Array(harmonics + 1)
  for (let k = 1; k <= harmonics; k++) {
    let re = 0, im = 0
    const w = (2 * Math.PI * k) / N
    for (let i = 0; i < N; i++) { re += d[i]! * Math.cos(w * i); im += d[i]! * Math.sin(w * i) }
    // A gentle tilt above the 24th harmonic: chest, not buzz.
    const tilt = 1 / (1 + (k / 24) ** 2)
    real[k] = (2 / N) * re * tilt
    imag[k] = (2 / N) * im * tilt
  }
  return [real, imag]
}

let glottal: [Float32Array, Float32Array] | null = null
let pink: Float32Array | null = null
let nave: [Float32Array, Float32Array] | null = null

/** Two seconds of pink noise (Kellet's filter), for breath. */
function pinkNoise(): Float32Array {
  const n = SR * 2
  const out = new Float32Array(n)
  let b0 = 0, b1 = 0, b2 = 0, x = 0x9e3779b9, peak = 0
  for (let i = 0; i < n; i++) {
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5
    const w = ((x >>> 0) / 0xffffffff) * 2 - 1
    b0 = 0.99765 * b0 + w * 0.099046
    b1 = 0.963 * b1 + w * 0.2965164
    b2 = 0.57 * b2 + w * 1.0526913
    const v = b0 + b1 + b2 + w * 0.1848
    out[i] = v
    peak = Math.max(peak, Math.abs(v))
  }
  for (let i = 0; i < n; i++) out[i]! /= peak
  return out
}

/**
 * The nave's impulse response, 6.5 s, made in a few milliseconds: 42 ms of pre-delay, eleven early
 * reflections off stone, then a diffuse tail split in three bands that die at their own rates.
 */
function cathedral(): [Float32Array, Float32Array] {
  const len = Math.floor(NAVE_SECONDS * SR)
  const pre = Math.floor(0.042 * SR)
  const L = new Float32Array(len), R = new Float32Array(len)
  const early: readonly (readonly [number, number, number])[] = [
    [0, 0.9, 0.35], [7.3, 0.42, 0.78], [12.1, 0.55, 0.31], [19.6, 0.36, 0.6], [26.4, 0.41, 0.45], [33.9, 0.27, 0.74],
    [41.2, 0.3, 0.22], [52.7, 0.22, 0.58], [61.5, 0.19, 0.4], [74.8, 0.15, 0.66], [88.3, 0.12, 0.3],
  ]
  for (const [ms, amp, pan] of early) {
    const i = pre + Math.floor((ms * SR) / 1000)
    L[i]! += amp * (1 - pan); R[i]! += amp * pan
    L[i + 1]! += amp * (1 - pan) * 0.45; R[i + 1]! += amp * pan * 0.45
  }
  const fl = 1 - Math.exp((-2 * Math.PI * 350) / SR)
  const fh = 1 - Math.exp((-2 * Math.PI * 3800) / SR)
  const kLow = -6.9078 / 7.0, kMid = -6.9078 / 5.2, kHigh = -6.9078 / 2.4
  const start = pre + Math.floor(0.012 * SR)
  const fadeAt = len - Math.floor(0.25 * SR)
  ;[L, R].forEach((ch, c) => {
    let x = c ? 0x68e31da4 : 0x1b56c4e9, lp1 = 0, lp2 = 0
    for (let i = start; i < len; i++) {
      x ^= x << 13; x ^= x >>> 17; x ^= x << 5
      const w = ((x >>> 0) / 0xffffffff) * 2 - 1
      lp1 += fl * (w - lp1)
      lp2 += fh * (w - lp2)
      const t = (i - pre) / SR
      const env = Math.min(1, (t - 0.012) / 0.07) * (i > fadeAt ? (len - i) / (len - fadeAt) : 1)
      const y = lp1 * 2.4 * Math.exp(kLow * t) + (lp2 - lp1) * Math.exp(kMid * t) + (w - lp2) * 0.55 * Math.exp(kHigh * t)
      ch[i]! += y * env * 0.32
    }
  })
  return [L, R]
}

/* ------------------------------------------------------------------ one render */

interface Graph {
  ctx: OfflineAudioContext
  dry: GainNode
  wet: GainNode
  /** Straight into the nave channels, past the convolver: for sound that is already reverb. */
  echo: GainNode
  wave: PeriodicWave
  noise: AudioBuffer
  end: number
}

function graph(seconds: number): Graph {
  glottal ??= glottalCoefficients()
  pink ??= pinkNoise()
  nave ??= cathedral()
  const ctx = new OfflineAudioContext({ numberOfChannels: 4, length: Math.ceil(seconds * SR), sampleRate: SR })
  ctx.destination.channelInterpretation = "discrete"
  const merger = ctx.createChannelMerger(4)
  merger.connect(ctx.destination)
  const dry = ctx.createGain()
  const drySplit = ctx.createChannelSplitter(2)
  dry.connect(drySplit)
  drySplit.connect(merger, 0, 0)
  drySplit.connect(merger, 1, 1)
  const wet = ctx.createGain()
  const conv = ctx.createConvolver()
  const ir = ctx.createBuffer(2, nave[0].length, SR)
  ir.copyToChannel(nave[0] as Float32Array<ArrayBuffer>, 0)
  ir.copyToChannel(nave[1] as Float32Array<ArrayBuffer>, 1)
  conv.buffer = ir
  wet.connect(conv)
  const wetSplit = ctx.createChannelSplitter(2)
  conv.connect(wetSplit)
  wetSplit.connect(merger, 0, 2)
  wetSplit.connect(merger, 1, 3)
  const echo = ctx.createGain()
  echo.connect(wetSplit)
  const wave = ctx.createPeriodicWave(glottal[0], glottal[1])
  const noise = ctx.createBuffer(1, pink.length, SR)
  noise.copyToChannel(pink as Float32Array<ArrayBuffer>, 0)
  return { ctx, dry, wet, echo, wave, noise, end: seconds }
}

class Voice {
  readonly osc: OscillatorNode | null
  readonly vib: GainNode
  readonly vox: GainNode
  readonly breath: GainNode
  readonly bp: BiquadFilterNode[] = []
  readonly fg: GainNode[] = []
  readonly notch: BiquadFilterNode

  constructor(g: Graph, readonly spec: VoiceSpec) {
    const { ctx } = g
    const src = ctx.createGain()
    this.vox = ctx.createGain()
    this.vox.gain.value = 0
    this.vib = ctx.createGain()
    this.vib.gain.value = 0
    const out = ctx.createGain()
    out.gain.value = spec.level
    if (spec.whisper) {
      this.osc = null
    } else {
      this.osc = ctx.createOscillator()
      this.osc.setPeriodicWave(g.wave)
      this.osc.frequency.value = 110
      this.osc.detune.value = spec.cents
      const lfo = ctx.createOscillator()
      lfo.frequency.value = spec.vibHz
      lfo.connect(this.vib)
      this.vib.connect(this.osc.detune)
      // A slow wander under the vibrato: no two monks hold a pitch the same way.
      const drift = ctx.createOscillator()
      drift.frequency.value = 0.23 + spec.scale * 0.11
      const dg = ctx.createGain()
      dg.gain.value = 4
      drift.connect(dg)
      dg.connect(this.osc.detune)
      this.osc.connect(this.vox)
      this.vox.connect(src)
      // The chest: the low partials the formant bands would thin out.
      const chest = ctx.createBiquadFilter()
      chest.type = "lowpass"
      chest.frequency.value = 340
      const cg = ctx.createGain()
      cg.gain.value = 0.28
      this.vox.connect(chest)
      chest.connect(cg)
      cg.connect(out)
      for (const o of [this.osc, lfo, drift]) { o.start(0); o.stop(g.end) }
    }
    const nz = ctx.createBufferSource()
    nz.buffer = g.noise
    nz.loop = true
    this.breath = ctx.createGain()
    this.breath.gain.value = 0
    nz.connect(this.breath)
    this.breath.connect(src)
    nz.start(0, (spec.scale * 7.31) % 2)
    nz.stop(g.end)

    this.notch = ctx.createBiquadFilter()
    this.notch.type = "notch"
    this.notch.frequency.value = NOTCH_OFF
    this.notch.Q.value = 5
    const u = PHONES.u
    for (let i = 0; i < 4; i++) {
      const bp = ctx.createBiquadFilter()
      bp.type = "bandpass"
      bp.frequency.value = u.f[i]! * spec.scale
      bp.Q.value = bp.frequency.value / BW[i]!
      const fg = ctx.createGain()
      fg.gain.value = u.g[i]!
      src.connect(bp)
      bp.connect(fg)
      fg.connect(this.notch)
      this.bp.push(bp)
      this.fg.push(fg)
    }
    this.notch.connect(out)
    const pan = ctx.createStereoPanner()
    pan.pan.value = spec.pan
    out.connect(pan)
    pan.connect(g.dry)
    if (spec.send > 0) {
      const send = ctx.createGain()
      send.gain.value = spec.send
      pan.connect(send)
      send.connect(g.wet)
    }
  }

  tract(ph: Phone, t: number, tau: number): void {
    const p = PHONES[ph]
    for (let i = 0; i < 4; i++) {
      const hz = p.f[i]! * this.spec.scale
      this.bp[i]!.frequency.setTargetAtTime(hz, t, tau)
      this.bp[i]!.Q.setTargetAtTime(hz / BW[i]!, t, tau)
      this.fg[i]!.gain.setTargetAtTime(p.g[i]!, t, tau)
    }
  }
}

interface Syllable {
  t0: number
  end: number
  /** [seconds, Hz]: the melisma on the vowel. */
  notes: readonly (readonly [number, number])[]
  vowel: "ʌ" | "u"
  /** Close on /d/ and exhale; false stops dead at `end`. */
  close: boolean
  amp: number
  /** Where the vowel's level is heading by the end: a crescendo above 1. */
  swell?: number
  /** False: start already on the vowel (no /b/ /l/). */
  onset?: boolean
}

/** One "BLOOD" on one voice: every parameter's events in time order, so they never fight. */
function sing(v: Voice, s: Syllable): void {
  const lag = v.spec.lag
  const t0 = s.t0 + lag, end = s.end + lag
  const A = s.amp
  const W = v.spec.whisper === true
  const base = v.spec.breath * A
  if (v.osc) {
    s.notes.forEach(([t, hz], i) => {
      if (i === 0) v.osc!.frequency.setTargetAtTime(hz, Math.max(0, t + lag - 0.12), 0.004)
      else v.osc!.frequency.setTargetAtTime(hz, t + lag, 0.028)
    })
  }
  const onset = s.onset !== false
  const vt = onset ? t0 + 0.11 : t0
  if (onset) {
    // /b/: lips shut, a murmur behind them, then the burst.
    v.tract("b", Math.max(0, t0 - 0.08), 0.012)
    if (!W) v.vox.gain.setTargetAtTime(A * 0.1, Math.max(0, t0 - 0.08), 0.02)
    v.breath.gain.setTargetAtTime(A * (W ? 0.9 : 0.5), t0, 0.002)
    v.breath.gain.setTargetAtTime(base, t0 + 0.014, 0.02)
    // /l/: the tongue's tip up, and the anti-resonance that makes it an L.
    v.tract("l", t0 + 0.004, 0.022)
    v.notch.frequency.setTargetAtTime(NOTCH_HZ * v.spec.scale, t0 + 0.004, 0.008)
    if (!W) v.vox.gain.setTargetAtTime(A * 0.72, t0 + 0.004, 0.03)
    v.notch.frequency.setTargetAtTime(NOTCH_OFF, vt, 0.03)
  } else {
    v.tract(s.vowel === "u" ? "u" : "ɔ", t0, 0.004)
  }
  // The vowel, darkening from /ʌ/ toward /ɔ/ as it is held.
  if (onset) v.tract(s.vowel, vt, 0.035)
  if (!W) v.vox.gain.setTargetAtTime(A, vt, onset ? 0.06 : 0.02)
  v.breath.gain.setTargetAtTime(W ? A * 0.6 : base, vt, 0.05)
  if (s.vowel === "ʌ" && onset) v.tract("ɔ", vt + 0.3, Math.max(0.1, (end - vt) / 3))
  if (s.swell && !W) v.vox.gain.setTargetAtTime(A * s.swell, vt + 0.3, Math.max(0.1, (end - vt) / 2))
  if (!W) v.vib.gain.setTargetAtTime(v.spec.vibCents, vt + 0.25, 0.35)
  if (s.close) {
    // /d/: the tongue meets the ridge, the voice stops, the burst, the exhale.
    const d = end - 0.12
    v.tract("d", d, 0.022)
    v.vib.gain.setTargetAtTime(0, d, 0.05)
    if (!W) v.vox.gain.setTargetAtTime(0, d + 0.05, 0.012)
    v.breath.gain.setTargetAtTime(0, d + 0.05, 0.01)
    v.breath.gain.setTargetAtTime(A * (W ? 0.7 : 0.42), end - 0.02, 0.002)
    v.breath.gain.setTargetAtTime(A * 0.1, end - 0.006, 0.008)
    v.tract("ə", end, 0.04)
    v.breath.gain.setTargetAtTime(0, end + 0.03, 0.14)
  } else {
    if (!W) v.vox.gain.setTargetAtTime(0, end, 0.003)
    v.breath.gain.setTargetAtTime(0, end, 0.003)
    v.vib.gain.setTargetAtTime(0, end, 0.01)
  }
}

/* ------------------------------------------------------------------ the score */

const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10] as const
function degHz(root: number, deg: number): number {
  const oct = Math.floor(deg / 7)
  return root * 2 ** ((oct * 12 + PHRYGIAN[deg - oct * 7]!) / 12)
}

/** The chant: five "BLOOD"s of two bars each, in beats from their phrase's start. */
const CHANT: readonly { notes: readonly (readonly [number, number])[]; end: number; close: boolean; amp: number; swell?: number }[] = [
  { notes: [[0, 0], [2, 1], [3.5, 0], [5, -1], [6, 0]], end: 7.6, close: true, amp: 0.8 },
  { notes: [[0, 3], [1.5, 4], [3, 5], [4, 4], [5, 3], [6, 1], [6.75, 0]], end: 7.6, close: true, amp: 0.9 },
  { notes: [[0, 4], [1, 5], [2, 7], [3.5, 6], [4.5, 5], [5.5, 4], [6.5, 3]], end: 7.6, close: true, amp: 1 },
  { notes: [[0, 7], [1.5, 8], [2.5, 7], [3.5, 5], [4.5, 4], [5.5, 3], [6.5, 1]], end: 7.6, close: true, amp: 1.05 },
  // The last is never closed: the freeze cuts it on the bar line.
  { notes: [[0, 4], [1, 3], [2, 1], [3, 0], [4.5, 1], [5.5, 0]], end: 8, close: false, amp: 1.05, swell: 1.25 },
]
/** Where the whisper breathes its "blood", in beats from each phrase's start (or never). */
const WHISPERS = [1, -1, 4, 0.5, 2] as const

/** What a meter needs to know about one syllable. */
interface Mark { stem: number; t0: number; t1: number; amp: number }

export interface Score {
  marks: Mark[]
  /** Seconds of singing before the nave is left alone. */
  sung: number
}

/* ------------------------------------------------------------------ the choir */

/** The cantors' tonic for a song's tonic: the same note, in a baritone's reach (128–200 Hz). */
export function choirRoot(tonicHz: number): number {
  let r = tonicHz
  while (r < 128) r *= 2
  while (r >= 200) r /= 2
  return r
}

/** One rendered buffer on its way out: its source and every node it passes. */
interface Playing { src: AudioBufferSourceNode; dry: GainNode; wet: GainNode; nodes: AudioNode[] }

export class RequiemChoir {
  readonly chantScore: Score = { marks: [], sung: 0 }
  readonly verdictScore: Score = { marks: [], sung: 0 }
  private chantBuf: AudioBuffer | null = null
  private verdictBuf: AudioBuffer | null = null
  private exhaleBuf: AudioBuffer | null = null
  private ready: Promise<void> | null = null
  private readonly bus: GainNode
  private readonly comp: DynamicsCompressorNode
  private readonly naveTap: AnalyserNode
  private readonly scope = new Float32Array(512)
  private readonly playing = new Set<Playing>()
  private chantAt = -1
  private verdictAt = -1
  private dead = false
  /** Milliseconds the three renders took, for anyone asking. */
  renderMs = 0
  /** The cantor's tonic, and the isons' an octave down. */
  private readonly root: number

  constructor(private readonly ac: AudioContext, tonicHz: number, private readonly barSec: number) {
    this.root = choirRoot(tonicHz)
    this.comp = ac.createDynamicsCompressor()
    this.comp.threshold.value = -9
    this.comp.knee.value = 6
    this.comp.ratio.value = 5
    this.comp.attack.value = 0.006
    this.comp.release.value = 0.25
    this.bus = ac.createGain()
    this.bus.gain.value = 0.9
    this.bus.connect(this.comp)
    this.comp.connect(ac.destination)
    this.naveTap = ac.createAnalyser()
    this.naveTap.fftSize = 512
  }

  get rendered(): boolean { return this.chantBuf !== null }

  /** Start the three renders (aux, chant, verdict) off the main thread's critical path. */
  prepare(): Promise<void> {
    this.ready ??= this.renderAll().catch(() => {})
    return this.ready
  }

  /** The chant from the bar line at audio time `at` (bar 8), however late the render lands. */
  chant(at: number): void {
    this.chantAt = at
    void this.prepare().then(() => { if (this.chantBuf) this.play(this.chantBuf, at) })
  }

  /** The return's reversed swell from `at` (bar 19), then the Picardy verdict on the next bar line. */
  verdict(at: number): void {
    this.verdictAt = at
    void this.prepare().then(() => { if (this.verdictBuf) this.play(this.verdictBuf, at) })
  }

  /** Fill meter rows 0..4 (ison, fifth, cantor, whisper, nave) at audio time `t`, each 0..1. */
  meters(out: Float32Array, t: number): void {
    for (let i = 0; i < 4; i++) out[i] = 0
    const read = (score: Score, from: number) => {
      if (from < 0) return
      const x = t - from
      for (const m of score.marks) {
        if (x < m.t0 - 0.05 || x > m.t1 + 0.4) continue
        const att = Math.min(1, Math.max(0, (x - m.t0) / 0.09))
        const rel = x > m.t1 ? Math.exp(-(x - m.t1) / 0.1) : 1
        const wob = 0.9 + 0.1 * Math.sin(2 * Math.PI * 5.2 * x + m.stem)
        out[m.stem] = Math.max(out[m.stem]!, Math.min(1, m.amp * att * rel * wob))
      }
    }
    if (this.playing.size > 0) {
      read(this.chantScore, this.chantAt)
      read(this.verdictScore, this.verdictAt)
    }
    this.naveTap.getFloatTimeDomainData(this.scope)
    let peak = 0
    for (let i = 0; i < this.scope.length; i++) peak = Math.max(peak, Math.abs(this.scope[i]!))
    out[4] = Math.min(1, (peak / 0.22) ** 0.8)
  }

  /** Syllables sung so far per meter row, and phrases rung for the nave. */
  hits(t: number): number[] {
    const out = [0, 0, 0, 0, 0]
    const count = (score: Score, from: number) => {
      if (from < 0) return
      for (const m of score.marks) if (t - from >= m.t0) { out[m.stem]!++; if (m.stem === CANTOR) out[4]!++ }
    }
    count(this.chantScore, this.chantAt)
    count(this.verdictScore, this.verdictAt)
    return out
  }

  /** Whether a voice is mid-syllable at audio time `t` (so a release owes it a /d/). */
  singing(t: number): boolean {
    const on = (score: Score, from: number) => from >= 0 && score.marks.some(m => t - from >= m.t0 && t - from < m.t1 - 0.1)
    return this.playing.size > 0 && (on(this.chantScore, this.chantAt) || on(this.verdictScore, this.verdictAt))
  }

  /** Let go: the dry voices close on a /d/ exhale, and the nave rings its tail out alone. */
  release(): void {
    if (this.dead) return
    this.dead = true
    const t = this.ac.currentTime
    const owed = this.singing(t)
    for (const p of this.playing) {
      p.dry.gain.setTargetAtTime(0, t, 0.035)
      p.wet.gain.setTargetAtTime(0, t + 0.5, 0.8)
      p.src.stop(t + 5)
    }
    if (owed && this.exhaleBuf) this.play(this.exhaleBuf, t + 0.02, true)
    window.setTimeout(() => this.teardown(), 6000)
  }

  /** Stop now: a few milliseconds of fade so nothing clicks, then every node let go. */
  kill(): void {
    const t = this.ac.currentTime
    this.dead = true
    for (const p of this.playing) {
      p.dry.gain.setTargetAtTime(0, t, 0.006)
      p.wet.gain.setTargetAtTime(0, t, 0.006)
      try { p.src.stop(t + 0.05) } catch { /* never started */ }
    }
    this.bus.gain.setTargetAtTime(0, t, 0.006)
    window.setTimeout(() => this.teardown(), 120)
  }

  private torn = false

  private teardown(): void {
    for (const p of this.playing) this.drop(p)
    if (this.torn) return
    this.torn = true
    this.bus.disconnect()
    this.comp.disconnect()
    this.naveTap.disconnect()
    this.chantBuf = this.verdictBuf = this.exhaleBuf = null
  }

  private drop(p: Playing): void {
    for (const n of p.nodes) n.disconnect()
    p.src.onended = null
    this.playing.delete(p)
  }

  private play(buf: AudioBuffer, at: number, exhale = false): void {
    if ((this.dead && !exhale) || this.torn) return
    const ac = this.ac
    const now = ac.currentTime
    const offset = Math.max(0, now + 0.01 - at)
    if (offset >= buf.duration) return
    const src = ac.createBufferSource()
    src.buffer = buf
    const split = ac.createChannelSplitter(4)
    const dryM = ac.createChannelMerger(2)
    const wetM = ac.createChannelMerger(2)
    const dry = ac.createGain()
    const wet = ac.createGain()
    src.connect(split)
    split.connect(dryM, 0, 0)
    split.connect(dryM, 1, 1)
    split.connect(wetM, 2, 0)
    split.connect(wetM, 3, 1)
    dryM.connect(dry)
    wetM.connect(wet)
    dry.connect(this.bus)
    wet.connect(this.bus)
    wet.connect(this.naveTap)
    const p: Playing = { src, dry, wet, nodes: [src, split, dryM, wetM, dry, wet] }
    this.playing.add(p)
    src.onended = () => this.drop(p)
    src.start(Math.max(at, now + 0.005), offset)
  }

  private async renderAll(): Promise<void> {
    const t = performance.now()
    const aux = await this.renderAux()
    if (this.dead) return
    this.chantBuf = await this.renderChant()
    if (this.dead) { this.chantBuf = null; return }
    this.verdictBuf = await this.renderVerdict(aux.swell)
    this.exhaleBuf = aux.exhale
    this.renderMs = performance.now() - t
  }

  /** The chant: bars 8–18 of the groove, then the nave alone. */
  private async renderChant(): Promise<AudioBuffer> {
    const beat = this.barSec / 4
    const g = graph(this.barSec * 10 + TAIL)
    const root = this.root, low = root / 2
    const cantA = new Voice(g, CANTOR_A), cantB = new Voice(g, CANTOR_B), cantC = new Voice(g, CANTOR_C)
    const isonA = new Voice(g, ISON_A), isonB = new Voice(g, ISON_B), fifth = new Voice(g, FIFTH_V)
    const whisper = new Voice(g, WHISPER_V)
    const marks = this.chantScore.marks
    CHANT.forEach((ph, k) => {
      const at = k * this.barSec * 2
      const end = at + ph.end * beat
      const notes = ph.notes.map(([b, deg]) => [at + b * beat, degHz(root, deg)] as const)
      const syl = (n: readonly (readonly [number, number])[], amp: number, vowel: "ʌ" | "u"): Syllable =>
        ({ t0: at, end, notes: n, vowel, close: ph.close, amp: ph.amp * amp, swell: ph.swell })
      sing(cantA, syl(notes, 1, "ʌ"))
      sing(cantB, syl(notes, 0.95, "ʌ"))
      marks.push({ stem: CANTOR, t0: at, t1: end, amp: ph.amp })
      // Parallel organum a fourth below, from the third phrase on.
      if (k >= 2) sing(cantC, syl(notes.map(([t, hz]) => [t, hz * 0.75] as const), 0.9, "ʌ"))
      sing(isonA, syl([[at, low]], 0.85, "u"))
      sing(isonB, syl([[at, low]], 0.8, "u"))
      marks.push({ stem: ISON, t0: at, t1: end, amp: ph.amp * 0.85 })
      if (k >= 1) {
        sing(fifth, syl([[at, low * 1.5]], 0.8, "u"))
        marks.push({ stem: FIFTH, t0: at, t1: end, amp: ph.amp * 0.8 })
      }
      const w = WHISPERS[k]!
      if (w >= 0) {
        const wt = at + w * beat
        sing(whisper, { t0: wt, end: wt + 1.6 * beat, notes: [], vowel: "ʌ", close: true, amp: 0.55 })
        marks.push({ stem: WHISPER, t0: wt, t1: wt + 1.6 * beat, amp: 0.7 })
      }
    })
    this.chantScore.sung = this.barSec * 10
    return normalize(await g.ctx.startRendering(), 0.34)
  }

  /** The verdict: a reversed swell into bar 20, the Picardy chord on "BLOOD", and the nave alone. */
  private async renderVerdict(swell: AudioBuffer | null): Promise<AudioBuffer> {
    const B = this.barSec
    const g = graph(B * 3 + TAIL)
    const root = this.root, low = root / 2
    const third = root * 2 ** (4 / 12)
    const t0 = B, end = B * 2.75
    const parts: [VoiceSpec, number, "ʌ" | "u", number][] = [
      [ISON_A, low, "u", 0.85], [ISON_B, low, "u", 0.8], [FIFTH_V, low * 1.5, "u", 0.75],
      [CANTOR_A, root, "ʌ", 1], [CANTOR_B, third, "ʌ", 0.95], [CANTOR_C, root * 1.5, "ʌ", 0.85],
    ]
    for (const [spec, hz, vowel, amp] of parts) {
      sing(new Voice(g, spec), { t0, end, notes: [[t0, hz]], vowel, close: true, amp: amp * 1.1, swell: 1.15 })
      this.verdictScore.marks.push({ stem: spec.stem, t0, t1: end, amp })
    }
    if (swell) {
      const src = g.ctx.createBufferSource()
      src.buffer = swell
      const sg = g.ctx.createGain()
      sg.gain.value = 0.9
      src.connect(sg)
      sg.connect(g.echo)
      const len = swell.duration
      src.start(Math.max(0, t0 - len), Math.max(0, len - t0))
    }
    this.verdictScore.sung = end
    return normalize(await g.ctx.startRendering(), 0.46)
  }

  /** Two small things: the /d/ exhale a release owes, and the verdict chord's nave, reversed. */
  private async renderAux(): Promise<{ exhale: AudioBuffer; swell: AudioBuffer | null }> {
    const g = graph(7.3)
    const root = this.root
    for (const [spec, hz] of [[CANTOR_A, root], [ISON_A, root / 2]] as const) {
      sing(new Voice(g, spec), { t0: 0.02, end: 0.34, notes: [[0.02, hz]], vowel: "ʌ", close: true, amp: 0.6, onset: false })
    }
    const third = root * 2 ** (4 / 12)
    for (const [spec, hz] of [[ISON_A, root / 2], [FIFTH_V, root * 0.75], [CANTOR_A, root], [CANTOR_B, third], [CANTOR_C, root * 1.5]] as const) {
      sing(new Voice(g, spec), { t0: 5, end: 5.45, notes: [[5, hz]], vowel: "ʌ", close: false, amp: 0.9, onset: false })
    }
    const all = await g.ctx.startRendering()
    const n = Math.floor(4.6 * SR)
    const exhale = this.ac.createBuffer(4, n, SR)
    for (let c = 0; c < 4; c++) exhale.copyToChannel(all.getChannelData(c).subarray(0, n), c)
    normalize(exhale, 0.26)
    // The swell: the chord's nave alone, from its first instant, played backwards.
    const from = Math.floor(5 * SR), len = all.length - from
    const swell = this.ac.createBuffer(2, len, SR)
    let peak = 0
    for (let c = 0; c < 2; c++) {
      const src = all.getChannelData(c + 2)
      const dst = swell.getChannelData(c)
      for (let i = 0; i < len; i++) { const v = src[from + len - 1 - i]!; dst[i] = v; peak = Math.max(peak, Math.abs(v)) }
    }
    if (peak > 0) for (let c = 0; c < 2; c++) { const d = swell.getChannelData(c); for (let i = 0; i < len; i++) d[i]! *= 0.5 / peak }
    return { exhale, swell: peak > 0 ? swell : null }
  }
}

/** Scale a four-channel render so dry + nave peaks at `target` on either side. */
function normalize(buf: AudioBuffer, target: number): AudioBuffer {
  const d = [0, 1, 2, 3].map(c => buf.getChannelData(c))
  let peak = 0
  for (let i = 0; i < buf.length; i++) {
    peak = Math.max(peak, Math.abs(d[0]![i]! + d[2]![i]!), Math.abs(d[1]![i]! + d[3]![i]!))
  }
  if (peak === 0) return buf
  const k = target / peak
  for (const ch of d) for (let i = 0; i < ch.length; i++) ch[i]! *= k
  return buf
}