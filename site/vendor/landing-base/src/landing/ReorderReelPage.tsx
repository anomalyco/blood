import { useEffect, useState } from "react"
import { InkFieldBg } from "./InkFieldBg"
import { getReorderTimeline, type ReorderMode, ReorderSim } from "./ReorderSim"
import { BloodStamp } from "./bloodUi"
import { BloodLockup } from "./sheet"
import "./landing.css"
import "./tool.css"

/**
 * Framed 16:9 seamless auto-cycling showcase of `ReorderSim` for X / launch video capture.
 * Locked to exact 100.0 BPM (0.600 s/beat, 7 bars = 16.800 s total loop):
 *   0.000 s -> 4.800 s  ( 8 beats): bgrep --sort path  (parallel bounded reorder)
 *   4.800 s -> 12.000 s (12 beats): rg --sort path     (single-threaded walk)
 *   12.000 s -> 16.800 s (8 beats): bgrep --sort none  (immediate parallel write)
 */
const CYCLE: readonly { mode: ReorderMode; ms: number; label: string }[] = [
  { mode: "sorted", ms: 4800, label: "parallel bounded reorder" },
  { mode: "rg",     ms: 7200, label: "single-thread sorted walk" },
  { mode: "none",   ms: 4800, label: "unsorted parallel stream" },
]

export function ReorderReelPage() {
  const [step, setStep] = useState(0)
  const [run, setRun] = useState(1)
  const cur = CYCLE[step]!

  useEffect(() => {
    ;(window as unknown as { __REORDER_REEL?: unknown }).__REORDER_REEL = {
      bpm: 100,
      loopSec: 16.8,
      cycle: CYCLE,
      timeline: getReorderTimeline(),
      jump(idx: number) {
        setStep(idx % CYCLE.length)
        setRun(r => r + 1)
      },
    }
  }, [])

  useEffect(() => {
    const manual = new URLSearchParams(window.location.search).has("manual")
    if (manual) return
    const t = window.setTimeout(() => {
      setStep(s => (s + 1) % CYCLE.length)
      setRun(r => r + 1)
    }, cur.ms)
    return () => window.clearTimeout(t)
  }, [step, cur.ms])

  return (
    <div className="blood-sheet bs-has-ink bs-full rr-viewport">
      <div className="rr-frame">
        <InkFieldBg />
        <div className="rr-head">
          <BloodLockup stamp="GREP" />
          <p className="rr-lead">
            how sorted search stays <BloodStamp>parallel</BloodStamp>: 8 lanes + bounded reorder frontier vs ripgrep's single-thread <code>--sort path</code>.
          </p>
        </div>
        <div className="rr-stage">
          <ReorderSim hideReplay controlledMode={cur.mode} controlledRun={run} />
        </div>
        <div className="rr-foot">
          <span>bgrep 0.1.4 · 0 unsafe · 0 C · byte-identical when sorted</span>
          <span>blood-lang.org/bgrep</span>
        </div>
      </div>
    </div>
  )
}