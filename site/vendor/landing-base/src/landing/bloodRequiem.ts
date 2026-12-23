/**
 * Requiem in Five Acts: what the arrow-key groove (bloodGroove.ts) becomes if the reader keeps
 * holding. Acts I and II are the groove's own (the six-second hold, then the bloom); this module
 * is loaded only once a groove has begun, so a visitor who never holds a key never downloads it.
 *
 * Every act lands on a bar line of the groove's clock (122 BPM, a bar ≈ 1.97 s):
 *   bar  4  III   liturgy: numbers turn to their hashes, then stamps, headings and some prose to
 *                 compiler liturgy (requiemLiturgy.ts), and a candle-dark vignette closes in. The
 *                 choir is rendered ahead, off the critical path, while this act plays.
 *   bar  8  IV    the choir sings "BLOOD" (requiemChoir.ts); the chart's rack shows its voices.
 *   bar 12  V     the crimson weeps (requiemRain.ts); bar 14 it rains.
 *   bar 18        the freeze: the rhythm stops dead, only the nave rings, every drop hangs.
 *   bar 19        the return: every drop springs home to its owner over a reversed swell.
 *   bar 20        the verdict: a Picardy chord on "BLOOD", and a stamp: dropped exactly once.
 *   bar 22        amen: the rhythm returns, the page heals; the groove plays on as before.
 *
 * Letting go at any moment ends it gracefully: the choir closes on its /d/ and the nave rings
 * out, the rain sinks into the paper, and every word heals, viewport first, over 1.5 s. A blur, a
 * hidden tab, leaving the page, going back, or muting ends it at once and synchronously, and a
 * dead-man's watchdog does the same if the groove's clock stops feeding it for 500 ms.
 */

import { RequiemChoir, choirRoot } from "./requiemChoir"
import { Liturgy } from "./requiemLiturgy"
import { BloodRain } from "./requiemRain"

/** What the groove lends the requiem: its clock, its sound and the page's ink. */
export interface RequiemHost {
  ac: AudioContext | null
  /** performance.now() of the groove's sixteenth 0, and a sixteenth's length. */
  t0: number
  s16Ms: number
  /** performance.now() the key went down. */
  heldFrom: number
  /** The playing song's tonic: the choir sings in its key. */
  tonicHz: number
  /** The audio-clock time of a performance.now() time, once the groove's sound is running. */
  audioAt(perf: number): number | null
  /** The chart's live levels. */
  meters(): Float32Array | null
  pulseInk(x: number, y: number, strength?: number): void
  /** Cut the groove's own sound dead at audio time `t`, or bring it back. */
  hush(t: number, on: boolean): void
  crash(t: number): void
}

/** What the rack prints while the requiem is on: its rows, its act and its counts. */
export interface RequiemDress {
  rack: readonly string[] | null
  act: string | null
  hits: readonly number[] | null
}

export interface Requiem {
  /** Whether sixteenth `n` falls in the freeze: no rhythm, no steps. */
  still(n: number): boolean
  /** The groove's clock: sixteenth `n` lands at performance.now() time `at`. */
  sixteenth(n: number, at: number): void
  dress(bar: number, kickHits: number): RequiemDress
  /** Overwrite the rack's meters with the choir's while it sings (row 0, the kick, moves to row 5). */
  meters(raw: Float32Array): void
  /** The groove is over: `grace` lets everything close and heal; otherwise it is gone now. */
  release(grace: boolean): void
}

/** The acts, in sixteenths of the groove's clock. */
const BAR = 16
const ACT_III = 4 * BAR
const ACT_IV = 8 * BAR
const WEEP = 12 * BAR
const POUR = 14 * BAR
const FREEZE = 18 * BAR
const RETURN = 19 * BAR
const VERDICT = 20 * BAR
const AMEN = 22 * BAR
const REST = 24 * BAR
const HEAL_MS = 1500
const WATCHDOG_MS = 500

let current: RequiemRun | null = null

/** A groove has begun: the requiem waits for its bar lines. Only one runs at a time. */
export function summonRequiem(host: RequiemHost): Requiem {
  current?.exorcise()
  current = new RequiemRun(host)
  return current
}

const NOTE = ["c", "db", "d", "eb", "e", "f", "gb", "g", "ab", "a", "bb", "b"] as const
function noteName(hz: number): string {
  const m = Math.round(69 + 12 * Math.log2(hz / 440))
  return `${NOTE[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`
}

const DREAD_CSS = `
[data-requiem="dread"]{position:fixed;inset:0;pointer-events:none;z-index:29;opacity:var(--bs-dread,0);transition:opacity var(--bs-dread-fade,1.5s) ease;
background:radial-gradient(120% 95% at 50% 44%,rgba(0,0,0,0) 50%,rgba(16,0,4,.5) 78%,rgba(4,0,1,.88) 100%);box-shadow:inset 0 0 150px 26px rgba(74,0,13,.34)}
[data-requiem="dread"]>i{position:absolute;inset:0;background:radial-gradient(70% 60% at 50% 40%,rgba(0,0,0,0) 40%,rgba(30,0,6,.42) 100%);animation:bs-requiem-candle 3.7s ease-in-out infinite alternate}
@keyframes bs-requiem-candle{0%{opacity:.55}31%{opacity:.95}46%{opacity:.7}63%{opacity:1}82%{opacity:.6}100%{opacity:.85}}
[data-requiem="verdict"]{position:fixed;left:50%;top:40%;z-index:31;pointer-events:none;user-select:none;display:flex;flex-direction:column;align-items:center;gap:6px;
padding:14px 24px 11px;border:3px solid #dc1f3a;border-radius:4px;color:#dc1f3a;background:rgba(10,10,10,.74);
font-family:"OpenMono Kinky","Open Mono",ui-monospace,monospace;text-transform:uppercase;letter-spacing:.08em;white-space:nowrap;
filter:url(#bs-stamp-ink);opacity:0;transform:translate(-50%,-50%) rotate(-3deg) scale(1.18);
transition:opacity 90ms ease-out,transform 150ms cubic-bezier(.2,.9,.3,1.25)}
[data-requiem="verdict"][data-on]{opacity:1;transform:translate(-50%,-50%) rotate(-3deg) scale(1)}
[data-requiem="verdict"][data-off]{opacity:0;transition:opacity .6s ease}
[data-requiem="verdict"] b{font-size:clamp(20px,3.2vw,34px);font-weight:700;line-height:1}
[data-requiem="verdict"] span{font-size:13px;letter-spacing:.16em;color:#f46876}
`

class RequiemRun implements Requiem {
  private state: "live" | "healing" | "spent" | "gone" = "live"
  private readonly fired = new Set<number>()
  private readonly timers = new Set<number>()
  private readonly liturgy = new Liturgy()
  private readonly choir: RequiemChoir | null
  private rain: BloodRain | null = null
  private style: HTMLStyleElement | null = null
  private dread: HTMLElement | null = null
  private stamp: HTMLElement | null = null
  private fedAt = performance.now()
  private healFrom = 0
  private hushed = false
  private watchdog = 0
  private readonly rack: readonly string[]

  constructor(private readonly host: RequiemHost) {
    this.choir = host.ac ? new RequiemChoir(host.ac, host.tonicHz, (host.s16Ms * BAR) / 1000) : null
    const low = choirRoot(host.tonicHz) / 2
    this.rack = [`ison · ${noteName(low)}`, `fifth · ${noteName(low * 1.5)}`, "cantor · blood", "whisper · dry", "nave · 6.5 s", "heart"]
    window.addEventListener("blur", this.exorcise)
    window.addEventListener("pagehide", this.exorcise)
    window.addEventListener("popstate", this.exorcise)
    document.addEventListener("visibilitychange", this.onVisibility)
    this.watchdog = window.setInterval(this.watch, 250)
  }

  /* ---------------------------------------------------------------- the clock */

  private at(n: number): number { return this.host.t0 + n * this.host.s16Ms }

  /** Run `fn` on the bar line (or sixteenth) `n` lands on: the clock calls ahead of time. */
  private on(n: number, fn: () => void): void {
    const id = window.setTimeout(() => {
      this.timers.delete(id)
      if (this.state === "live") fn()
    }, Math.max(0, this.at(n) - performance.now()))
    this.timers.add(id)
  }

  /** Once, the first time the clock reaches sixteenth `n`. */
  private cue(n: number, now: number, fn: () => void): void {
    if (now < n || this.fired.has(n)) return
    this.fired.add(n)
    fn()
  }

  still(n: number): boolean {
    return this.state === "live" && n >= FREEZE && n < AMEN
  }

  sixteenth(n: number, _at: number): void {
    if (this.state !== "live") return
    this.fedAt = performance.now()
    const audio = (k: number) => this.host.audioAt(this.at(k))

    this.cue(ACT_III, n, () => this.on(ACT_III, () => {
      this.mark("iii")
      this.liturgy.wave(0)
      this.summonDread()
    }))
    // The choir renders while the liturgy plays: a few sixteenths after the bar line, off its beat.
    this.cue(ACT_III + 6, n, () => void this.choir?.prepare())
    this.cue(ACT_III + BAR, n, () => this.on(ACT_III + BAR, () => this.liturgy.wave(1)))
    this.cue(ACT_III + 2 * BAR, n, () => this.on(ACT_III + 2 * BAR, () => this.liturgy.wave(2)))
    this.cue(ACT_III + 3 * BAR, n, () => this.on(ACT_III + 3 * BAR, () => this.liturgy.wave(3)))
    // Upkeep, mid-bar: words the app rewrote (a tab stepped) are taken again.
    for (let b = 8; b < 22; b++) this.cue(b * BAR + 8, n, () => this.liturgy.wave(3))

    this.cue(ACT_IV, n, () => {
      const t = audio(ACT_IV)
      if (t !== null) this.choir?.chant(t)
      this.on(ACT_IV, () => this.mark("iv"))
    })
    this.cue(WEEP, n, () => {
      this.rain ??= new BloodRain({ pulseInk: this.host.pulseInk, meters: this.host.meters })
      this.rain.mount()
      this.rain.weep(this.at(WEEP))
      this.on(WEEP, () => this.mark("v"))
    })
    this.cue(POUR, n, () => this.rain?.pour(this.at(POUR)))
    this.cue(FREEZE, n, () => {
      this.rain?.freeze(this.at(FREEZE))
      const t = audio(FREEZE)
      if (t !== null) { this.host.hush(t, true); this.hushed = true }
      this.on(FREEZE, () => this.mark("freeze"))
    })
    this.cue(RETURN, n, () => {
      const t = audio(RETURN)
      if (t !== null) this.choir?.verdict(t)
      this.rain?.gather(this.at(RETURN), this.at(VERDICT) - 120)
      this.on(RETURN, () => this.mark("return"))
    })
    this.cue(VERDICT, n, () => this.on(VERDICT, () => {
      this.mark("verdict")
      this.printVerdict()
    }))
    this.cue(VERDICT + BAR, n, () => this.on(VERDICT + BAR, () => { this.rain?.destroy(); this.rain = null }))
    this.cue(AMEN, n, () => {
      const t = audio(AMEN)
      if (t !== null && this.hushed) { this.host.hush(t, false); this.host.crash(t); this.hushed = false }
      this.on(AMEN, () => {
        this.mark(null)
        this.liturgy.heal(HEAL_MS)
        this.banishDread()
      })
    })
    this.cue(REST, n, () => this.on(REST, () => this.finish()))
  }

  /* ---------------------------------------------------------------- the rack */

  dress(bar: number, kickHits: number): RequiemDress {
    if (this.state !== "live" || bar < 4 || bar >= 22) return { rack: null, act: null, hits: null }
    const act = bar < 8 ? "act iii · liturgy" : bar < 12 ? "act iv · choir" : bar < 14 ? "act v · weeping"
      : bar < 18 ? "act v · blood rain" : bar < 19 ? "the freeze" : bar < 20 ? "the return" : "picardy verdict"
    if (bar < 8 || !this.choir) return { rack: null, act, hits: null }
    const h = this.choir.hits(this.host.ac!.currentTime)
    return { rack: this.rack, act, hits: [...h, kickHits] }
  }

  meters(raw: Float32Array): void {
    if (this.state !== "live" || !this.choir || !this.host.ac) return
    const bar = Math.floor((performance.now() - this.host.t0) / (this.host.s16Ms * BAR))
    if (bar < 8 || bar >= 22) return
    const kick = raw[0]!
    this.choir.meters(raw, this.host.ac.currentTime)
    raw[5] = kick
  }

  /* ---------------------------------------------------------------- the page */

  /** The act, on <html> (data-requiem-act) for anything that wants to dress for it. */
  private mark(act: string | null): void {
    const el = document.documentElement
    if (act) el.dataset.requiemAct = act
    else delete el.dataset.requiemAct
  }

  private summonDread(): void {
    if (!this.style) {
      this.style = document.createElement("style")
      this.style.dataset.requiem = "style"
      this.style.textContent = DREAD_CSS
      document.head.appendChild(this.style)
    }
    if (this.dread) return
    const d = document.createElement("div")
    d.dataset.requiem = "dread"
    d.setAttribute("aria-hidden", "true")
    d.appendChild(document.createElement("i"))
    document.body.appendChild(d)
    this.dread = d
    const root = document.documentElement.style
    // Closes in over the four bars of the liturgy.
    root.setProperty("--bs-dread-fade", `${((this.host.s16Ms * BAR * 4) / 1000).toFixed(2)}s`)
    root.setProperty("--bs-dread", "0")
    void d.offsetWidth
    root.setProperty("--bs-dread", "1")
  }

  private banishDread(ms = HEAL_MS): void {
    const root = document.documentElement.style
    root.setProperty("--bs-dread-fade", `${ms / 1000}s`)
    root.setProperty("--bs-dread", "0")
    const d = this.dread
    if (d) window.setTimeout(() => { if (this.dread === d) { d.remove(); this.dread = null; this.sweep() } }, ms + 50)
  }

  private printVerdict(): void {
    const rain = this.rain
    rain?.settle()
    const leaks = rain ? rain.spawned - rain.returned : 0
    const held = (this.at(VERDICT) - this.host.heldFrom) / 1000
    const s = document.createElement("div")
    s.dataset.requiem = "verdict"
    s.setAttribute("aria-hidden", "true")
    const b = document.createElement("b")
    b.textContent = "dropped exactly once."
    const line = document.createElement("span")
    line.textContent = `held ${held.toFixed(1)} s · ${leaks} leaks`
    s.append(b, line)
    document.body.appendChild(s)
    this.stamp = s
    void s.offsetWidth
    s.dataset.on = ""
    const drop = document.querySelector(".bs-lockup-drop")?.getBoundingClientRect()
    if (drop && drop.bottom > 0 && drop.top < window.innerHeight) this.host.pulseInk(drop.left + drop.width / 2, drop.top + drop.height * 0.62, 1.6)
  }

  private liftStamp(ms: number): void {
    const s = this.stamp
    if (!s) return
    s.style.transition = `opacity ${ms}ms ease`
    s.dataset.off = ""
    window.setTimeout(() => { s.remove(); if (this.stamp === s) { this.stamp = null; this.sweep() } }, ms + 30)
  }

  /* ---------------------------------------------------------------- the ways out */

  /** The requiem has played to its end: the page is clean, the groove plays on alone. */
  private finish(): void {
    this.liftStamp(600)
    this.state = "spent"
    window.setTimeout(() => this.unwire(), 700)
  }

  release(grace: boolean): void {
    if (this.state === "gone") return
    if (!grace) { this.exorcise(); return }
    if (this.state === "spent") { this.choir?.release(); return }
    if (this.state === "healing") return
    this.state = "healing"
    this.healFrom = performance.now()
    for (const id of this.timers) window.clearTimeout(id)
    this.timers.clear()
    this.mark(null)
    this.choir?.release()
    this.rain?.blot(() => { this.rain = null })
    this.liftStamp(300)
    this.banishDread()
    this.liturgy.heal(HEAL_MS, () => {
      if (this.state !== "healing") return
      this.state = "spent"
      this.unwire()
    })
  }

  /** Everything back, now, synchronously: every word, no canvas, no vignette, no stamp, no sound. */
  readonly exorcise = (): void => {
    if (this.state === "gone") return
    const wasLive = this.state === "live"
    this.state = "gone"
    for (const id of this.timers) window.clearTimeout(id)
    this.timers.clear()
    this.liturgy.exorcise()
    this.rain?.destroy()
    this.rain = null
    if (wasLive) this.choir?.kill()
    else this.choir?.release()
    if (this.hushed && this.host.ac) { this.host.hush(this.host.ac.currentTime, false); this.hushed = false }
    this.stamp?.remove()
    this.stamp = null
    this.dread?.remove()
    this.dread = null
    this.mark(null)
    this.unwire()
  }

  private readonly onVisibility = () => { if (document.hidden) this.exorcise() }

  /** The dead man's switch: a clock that stops feeding the requiem ends it. */
  private readonly watch = () => {
    const now = performance.now()
    if (this.state === "live" && now - this.fedAt > WATCHDOG_MS) this.exorcise()
    else if (this.state === "healing" && now - this.healFrom > HEAL_MS + WATCHDOG_MS) this.exorcise()
  }

  private unwire(): void {
    window.clearInterval(this.watchdog)
    window.removeEventListener("blur", this.exorcise)
    window.removeEventListener("pagehide", this.exorcise)
    window.removeEventListener("popstate", this.exorcise)
    document.removeEventListener("visibilitychange", this.onVisibility)
    this.sweep()
    if (current === this && this.state === "gone") current = null
  }

  /** Once the vignette and the stamp are both gone (and the requiem is over), so is their stylesheet. */
  private sweep(): void {
    if (this.state === "live" || this.state === "healing" || this.dread || this.stamp) return
    const root = document.documentElement.style
    root.removeProperty("--bs-dread")
    root.removeProperty("--bs-dread-fade")
    this.style?.remove()
    this.style = null
  }
}