/**
 * Shared contract between the dev-only Requiem Audition Lab's audio/choir variations
 * (`requiemVariations.ts`) and whole-page visual escalation / transport UI
 * (`requiemStageFx.ts`, `RequiemLabPage.tsx`).
 *
 * Dev-only (:5295 `/requiem-lab`): excluded from `scripts/build-public-bgrep.ts`.
 */

export type VariationId = "iron-abbey" | "dies-irae" | "catacomb"

export type RequiemPhase =
  | "idle"
  | "leadin"      // Subtle 8th-note capped hold lead-in (bars -3..-1)
  | "lockin"      // Act II: Heavy groove + sub bass locks in (bars 0..3)
  | "doubletime"  // Act III (bar 4): Unmistakable double-time surge + whole-page shift
  | "choir"       // Act IV (bar 8): Half/quarter-time drop + Gregorian monk choir
  | "rain"        // Act V (bar 12): Full takeover + weeping ink + blood rain
  | "freeze"      // Bar 18: Hard-cut silence, reverb rings, drops hang mid-air
  | "return"      // Bar 19: Drops spring back + reverse swell
  | "verdict"     // Bar 20: Picardy/cathedral finale chord + iconic stamp

export interface VariationMeta {
  id: VariationId
  name: string
  bpm: number
  key: string
  tagline: string
  grooveSummary: string
  choirName: string
  choirSummary: string
  pageFxSummary: string
  verdictTitle: string
  verdictSub: string
  /** Names of the 6 live rack rows during groove vs choir phases. */
  grooveLabels: readonly [string, string, string, string, string, string]
  choirLabels: readonly [string, string, string, string, string, string]
}

export interface BeatEvent {
  phase: RequiemPhase
  /** Bar index relative to Act II lock-in (lead-in is -3..-1, Act II is 0..3, etc.). */
  bar: number
  /** Sixteenth inside the bar (0..15). */
  step16: number
  /** Current rhythmic gear for UI display. */
  gear: "8th" | "1x" | "2x" | "1/2x" | "1/4x" | "still"
  /** Trigger intensities 0..1 on this tick. */
  kick: number
  snare: number
  sub: number
  hat: number
  choir: number
  bell: number
}

export interface StemLevels {
  /** Six 0..1 live meters matching the chart rows. */
  levels: [number, number, number, number, number, number]
  /** Total hit counters per row. */
  hits: [number, number, number, number, number, number]
  /** Overall RMS 0..1 for page glow/vignette. */
  energy: number
}

export interface VariationCallbacks {
  onPhase?: (phase: RequiemPhase, bar: number, gear: BeatEvent["gear"]) => void
  onBeat?: (ev: BeatEvent) => void
  onLeadStep?: (stepIndex: number) => void
  onStop?: () => void
}

export interface VariationController {
  readonly id: VariationId
  /** Start from any phase (defaults to "leadin" for full experience, or jump straight to "doubletime"/"choir"/etc.). */
  start(fromPhase?: Exclude<RequiemPhase, "idle">): void
  /** Jump seamlessly while playing to another phase. */
  jumpTo(phase: Exclude<RequiemPhase, "idle">): void
  /** Feed one manual held-arrow step during lead-in (returns true if handled). */
  stepLeadIn(): boolean
  /** Smooth release/fade out with cathedral tail ringing out. */
  release(): void
  /** Immediate hard stop & full node teardown. */
  stop(): void
  /** Read current 6-stem meters (zero-alloc friendly). */
  readMeters(): StemLevels
  /** Current phase. */
  getPhase(): RequiemPhase
}