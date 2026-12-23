import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { type CodeLang, cellsHtml, inkCells } from "../highlight"
import { type BloodSpringPool, type SpringSpec } from "./bloodMotion"
import { BloodText, useBloodPool } from "./bloodUi"
import { reducedMotion } from "./inkSim"
import "./sims.css"

/*
 * Pooled-line, inline width-collapsing animated code block (inspired by Effect Institute's
 * `neo-code-block`), driven directly by Blood's `blood_motion.wasm` closed-form spring pool:
 *
 *   - Every line has a stable `id`. Lines that persist across steps glide vertically
 *     (`translate3d(0, y, 0)`) on snappy critically damped Blood springs.
 *   - Within each line, tokens sit in normal horizontal inline-flex flow (NEVER absolute-positioned
 *     on top of each other). An exact LCS diff matches kept tokens, interleaves leaving tokens
 *     (which collapse `width: naturalW -> 0` + `opacity: 1 -> 0` + soft blur) and entering tokens
 *     (which expand `width: 0 -> naturalW` + `opacity: 0 -> 1` + sharpen).
 *   - Because layout happens in real horizontal flow, tokens can NEVER overlap mid-transition, wide
 *     Unicode glyphs (`…`, `←`) and ligatures (`<=`, `!=`, `->`) shape natively, and right-margin
 *     notes glide automatically alongside the line with zero estimation math.
 */

export type NeoTone = "ok" | "warn" | "fact"

export interface NeoLineSpec {
  /** Stable logical ID across frames (lines sharing an ID glide vertically instead of fading). */
  id: string
  code: string
  /** Substring inside `code` to stamp in crimson. */
  mark?: string
  /** Optional right-margin note beside this line. */
  note?: string
  tone?: NeoTone
}

interface NeoToken {
  text: string
  html: string
}

/**
 * Tokenize a line into exhaustive non-overlapping chunks covering EVERY character (including
 * whitespace runs so spaces collapse cleanly alongside removed tokens, and `//...` comments stay
 * intact for natural font shaping).
 */
const TOKEN_RE = /\/\/.*|\s+|[A-Za-z0-9_]+|"[^"]*"|<=|>=|==|!=|->|\+=|-=|\.\.|[^\w\s"]/g

function tokenizeLine(
  spec: NeoLineSpec,
  lang: CodeLang = "blood",
): { tokens: NeoToken[]; hasMark: boolean; markAt: number; markLen: number } {
  const cells = inkCells(spec.code, lang)
  let markAt = -1
  let markEnd = -1
  let markAtChars = 0
  let markLenChars = 0
  if (spec.mark !== undefined && spec.mark.length > 0) {
    const at = spec.code.indexOf(spec.mark)
    if (at >= 0) {
      markAt = at
      markEnd = Math.min(at + spec.mark.length, cells.length)
      markAtChars = [...spec.code.slice(0, markAt)].length
      markLenChars = [...spec.code.slice(markAt, markEnd)].length
      for (let i = markAt; i < markEnd; i++) {
        const cls = cells[i]!.cls
        cells[i] = { ch: cells[i]!.ch, cls: cls ? `${cls} bs-ref` : "bs-ref" }
      }
    }
  }
  const tokens: NeoToken[] = []
  for (const m of spec.code.matchAll(TOKEN_RE)) {
    const col = m.index ?? 0
    const text = m[0]
    const end = col + text.length
    tokens.push({ text, html: cellsHtml(cells.slice(col, end)) })
  }
  return { tokens, hasMark: markAt >= 0, markAt: markAtChars, markLen: markLenChars }
}

/** Exact DP Longest Common Subsequence over token text, as `[prevIndex, nextIndex]` pairs in order. */
function lcsPairs(a: readonly string[], b: readonly string[]): Array<[number, number]> {
  const n = a.length
  const m = b.length
  if (n === 0 || m === 0) return []
  const w = m + 1
  const dp = new Uint32Array((n + 1) * w)
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] = a[i] === b[j]
        ? dp[(i + 1) * w + (j + 1)]! + 1
        : Math.max(dp[(i + 1) * w + j]!, dp[i * w + (j + 1)]!)
    }
  }
  const pairs: Array<[number, number]> = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      pairs.push([i, j])
      i++
      j++
    } else if (dp[(i + 1) * w + j]! >= dp[i * w + (j + 1)]!) i++
    else j++
  }
  return pairs
}

function stampCutFor(id: string): string {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  const cut = (h >>> 0) % 4
  return `url(#bs-stamp-ink${cut ? `-${cut + 1}` : ""})`
}

interface TokenPart {
  key: string
  text: string
  html: string
  visible: boolean
  /** True when newly inserted during a transition (expands from width 0 -> naturalW). */
  fresh: boolean
  /** Measured natural pixel width of the inner span. */
  natW: number
  /** Spring handle for animated pixel width (`-1` when kept steady at natural auto width). */
  sw: number
  /** Spring handle for opacity (`1` in, `0` out under subtle blur). */
  sop: number
}

let nextPartId = 0

interface PoolEntry {
  id: string
  note?: string
  tone?: NeoTone
  hasMark: boolean
  markAt: number
  markLen: number
  parts: TokenPart[]
  visible: boolean
  row: number
  sy: number
  sop: number
  smx: number
  smw: number
  smop: number
}

const LINE_SPRING: SpringSpec = { duration: 0.24, bounce: 0 }  // critically damped vertical glide
const WIDTH_SPRING: SpringSpec = { duration: 0.22, bounce: 0 } // critically damped inline width collapse/expand
const FADE_SPRING: SpringSpec = { duration: 0.18, bounce: 0 }  // fast opacity & blur settle
const MARK_SPRING: SpringSpec = { duration: 0.22, bounce: 0 }  // critically damped crimson stamp glide
const INSTANT: SpringSpec = { duration: 0.01, bounce: 0 }

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect

export function NeoBloodCode({
  lines,
  rows,
  tally,
  lang = "blood",
}: {
  lines: readonly NeoLineSpec[]
  /** Reserved row count so the band never changes height across states. */
  rows: number
  tally?: string
  lang?: CodeLang
}) {
  const pool = useBloodPool()
  const stageRef = useRef<HTMLDivElement>(null)
  const probeRef = useRef<HTMLSpanElement>(null)
  const rowRefs = useRef(new Map<string, HTMLDivElement>())
  const codeRefs = useRef(new Map<string, HTMLElement>())
  const markRefs = useRef(new Map<string, HTMLSpanElement>())
  const tokRefs = useRef(new Map<string, HTMLSpanElement>())
  const tokInnerRefs = useRef(new Map<string, HTMLSpanElement>())
  const poolMapRef = useRef(new Map<string, PoolEntry>())
  const lastKeyRef = useRef<string | null>(null)
  const addedIdsRef = useRef(new Set<string>())
  const metricsRef = useRef({ lh: 26 })
  const [lineH, setLineH] = useState(26)
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [, bump] = useState(0)

  const compiled = useMemo(
    () =>
      lines.map(spec => {
        const { tokens, hasMark, markAt, markLen } = tokenizeLine(spec, lang)
        return { id: spec.id, code: spec.code, note: spec.note, tone: spec.tone, mark: spec.mark, tokens, hasMark, markAt, markLen }
      }),
    [lines, lang],
  )

  const compiledKey = useMemo(
    () => `${lang}\x02${compiled.map(l => `${l.id}\x00${l.code}\x00${l.mark ?? ""}\x00${l.note ?? ""}\x00${l.tone ?? ""}`).join("\x01")}`,
    [compiled, lang],
  )

  const still = typeof window !== "undefined" && reducedMotion()

  // Keep real CSS line-height tracked on resize & font swap
  useEffect(() => {
    const probe = probeRef.current
    if (!probe) return
    const measure = () => {
      const h = probe.getBoundingClientRect().height
      if (h > 0 && Math.abs(h - metricsRef.current.lh) > 0.05) {
        metricsRef.current.lh = h
        setLineH(h)
      }
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(probe)
    void document.fonts?.ready.then(measure)
    return () => ro.disconnect()
  }, [])

  // A stage narrower than its code scrolls sideways; a soft fade marks each edge with more code
  // beyond it, so a clipped line never looks whole (sims.css's .nb-stage[data-more] / [data-less]).
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const mark = () => {
      stage.toggleAttribute("data-more", stage.scrollWidth - stage.scrollLeft - stage.clientWidth > 2)
      stage.toggleAttribute("data-less", stage.scrollLeft > 2)
    }
    mark()
    const ro = new ResizeObserver(mark)
    ro.observe(stage)
    for (const line of stage.querySelectorAll(".nb-line")) ro.observe(line)
    stage.addEventListener("scroll", mark, { passive: true })
    void document.fonts?.ready.then(mark)
    return () => { ro.disconnect(); stage.removeEventListener("scroll", mark) }
  }, [compiledKey])

  // Clear hover highlight if the hovered line disappears or loses its note
  useEffect(() => {
    if (hoverId && !lines.some(l => l.id === hoverId && l.note !== undefined)) {
      setHoverId(null)
    }
  }, [lines, hoverId])

  // Reconcile incoming lines strictly once per content change (idempotent under StrictMode)
  const isFirstCompile = lastKeyRef.current === null
  if (lastKeyRef.current !== compiledKey) {
    lastKeyRef.current = compiledKey
    addedIdsRef.current.clear()
    const present = new Set<string>()
    compiled.forEach((line, idx) => {
      present.add(line.id)
      const existing = poolMapRef.current.get(line.id)
      if (existing) {
        existing.note = line.note
        existing.tone = line.tone
        existing.visible = true
        existing.row = idx
        existing.hasMark = line.hasMark
        existing.markAt = line.markAt
        existing.markLen = line.markLen
        diffTokens(existing, line.tokens, false)
      } else {
        const entry: PoolEntry = {
          id: line.id,
          note: line.note,
          tone: line.tone,
          hasMark: line.hasMark,
          markAt: line.markAt,
          markLen: line.markLen,
          parts: [],
          visible: true,
          row: idx,
          sy: -1,
          sop: -1,
          smx: -1,
          smw: -1,
          smop: -1,
        }
        poolMapRef.current.set(line.id, entry)
        diffTokens(entry, line.tokens, true)
        if (!isFirstCompile) addedIdsRef.current.add(line.id)
      }
    })
    for (const [id, entry] of poolMapRef.current) {
      if (!present.has(id)) {
        if (!pool || entry.sy < 0) poolMapRef.current.delete(id)
        else entry.visible = false
      }
    }
  }
  const allEntries = [...poolMapRef.current.values()]

  // Measure the live clipped bounding range of visible `.bs-ref` spans inside a line
  const measureMarkBounds = (entry: PoolEntry): { x: number; w: number } | null => {
    if (!entry.hasMark || !entry.visible) return null
    const codeEl = codeRefs.current.get(entry.id)
    if (!codeEl) return null
    const refs = codeEl.querySelectorAll<HTMLElement>(".bs-ref")
    if (refs.length === 0) return null
    const cRect = codeEl.getBoundingClientRect()
    let minL = Infinity
    let maxR = -Infinity
    for (const rEl of refs) {
      const tok = rEl.closest<HTMLElement>(".nb-tok")
      if (!tok || tok.getAttribute("aria-hidden") === "true") continue
      const rr = rEl.getBoundingClientRect()
      const tr = tok.getBoundingClientRect()
      const left = Math.min(Math.max(rr.left, tr.left), tr.right)
      const right = Math.max(left, Math.min(rr.right, tr.right))
      if (left < minL) minL = left
      if (right > maxR) maxR = right
    }
    if (!Number.isFinite(minL) || maxR < minL) return null
    return { x: minL - cRect.left, w: maxR - minL }
  }

  // Every frame writes straight onto DOM: line y/opacity, token collapsing widths, and live stamp rect
  const paintRef = useRef<((p: BloodSpringPool) => void) | null>(null)
  if (!paintRef.current) {
    paintRef.current = p => {
      for (const e of poolMapRef.current.values()) {
        const rowEl = rowRefs.current.get(e.id)
        if (rowEl && e.sy >= 0) {
          const y = p.x(e.sy)
          const op = clamp01(p.x(e.sop))
          const blur = (1 - op) * 3.0
          rowEl.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`
          rowEl.style.opacity = op >= 0.996 ? "1" : op <= 0.004 ? "0" : op.toFixed(3)
          rowEl.style.filter = blur < 0.08 ? "" : `blur(${blur.toFixed(2)}px)`
          rowEl.style.visibility = op <= 0.004 ? "hidden" : "visible"
          rowEl.style.pointerEvents = e.visible ? "auto" : "none"
        }

        let anyTokTracked = false
        for (const part of e.parts) {
          const el = tokRefs.current.get(part.key)
          if (!el) continue
          if (part.sw >= 0) {
            anyTokTracked = true
            const w = Math.max(0, p.x(part.sw))
            const settledVisible = part.visible && Math.abs(w - part.natW) < 0.25 && (part.sop < 0 || p.x(part.sop) > 0.99)
            if (settledVisible) {
              el.style.width = ""
              el.style.overflow = ""
            } else {
              el.style.width = `${w.toFixed(2)}px`
              el.style.overflow = "hidden"
            }
          } else {
            el.style.width = ""
            el.style.overflow = ""
          }
          if (part.sop >= 0) {
            const op = clamp01(p.x(part.sop))
            const blur = (1 - op) * 2.6
            el.style.opacity = op >= 0.996 ? "1" : op <= 0.004 ? "0" : op.toFixed(3)
            el.style.filter = blur < 0.08 ? "" : `blur(${blur.toFixed(2)}px)`
            if (!part.visible && op <= 0.004 && (part.sw < 0 || p.x(part.sw) < 0.3)) {
              el.style.display = "none"
            } else {
              el.style.display = ""
            }
          } else {
            el.style.opacity = ""
            el.style.filter = ""
            el.style.display = ""
          }
        }

        // Update crimson stamp after token widths have been applied this frame
        const markEl = markRefs.current.get(e.id)
        if (markEl && e.smop >= 0) {
          const mop = clamp01(p.x(e.smop))
          const springGliding = p.moving(e.smx) || p.moving(e.smw)
          let mx: number
          let mw: number
          if (springGliding && !anyTokTracked) {
            mx = p.x(e.smx)
            mw = Math.max(0, p.x(e.smw))
          } else if (anyTokTracked && e.visible && e.hasMark) {
            const live = measureMarkBounds(e)
            if (live) {
              p.snap(e.smx, live.x)
              p.snap(e.smw, live.w)
              mx = live.x
              mw = live.w
            } else {
              mx = p.x(e.smx)
              mw = Math.max(0, p.x(e.smw))
            }
          } else {
            mx = p.x(e.smx)
            mw = Math.max(0, p.x(e.smw))
          }
          markEl.style.transform = `translate3d(${(mx - 3).toFixed(2)}px, 0, 0)`
          markEl.style.width = `${(mw + 6).toFixed(2)}px`
          markEl.style.opacity = mop >= 0.996 ? "1" : mop <= 0.004 ? "0" : mop.toFixed(3)
          markEl.style.visibility = mop <= 0.004 || mw < 0.5 ? "hidden" : "visible"
        }
      }
    }
  }
  const paint = paintRef.current

  // Allocate BloodSpringPool tracks, measure natural token widths, and retarget springs
  useIso(() => {
    if (!pool) return
    // Measure probe synchronously before allocating line Y tracks so warm client navigations never bounce
    if (probeRef.current) {
      const h = probeRef.current.getBoundingClientRect().height
      if (h > 0) metricsRef.current.lh = h
    }
    const { lh } = metricsRef.current
    const lSpring = still ? INSTANT : LINE_SPRING
    const wSpring = still ? INSTANT : WIDTH_SPRING
    const fSpring = still ? INSTANT : FADE_SPRING
    const mSpring = still ? INSTANT : MARK_SPRING

    // Prune fully collapsed ghost lines and ghost tokens, and recycle settled visible token tracks
    let pruned = false
    for (const [id, e] of poolMapRef.current) {
      if (!e.visible && (e.sop < 0 || pool.x(e.sop) < 0.01)) {
        for (const s of [e.sy, e.sop, e.smx, e.smw, e.smop]) if (s >= 0) pool.free(s)
        for (const p of e.parts) {
          if (p.sw >= 0) pool.free(p.sw)
          if (p.sop >= 0) pool.free(p.sop)
        }
        poolMapRef.current.delete(id)
        pruned = true
        continue
      }
      const keep: TokenPart[] = []
      for (const p of e.parts) {
        if (!p.visible && p.sw >= 0 && pool.x(p.sw) < 0.25 && (p.sop < 0 || pool.x(p.sop) < 0.01)) {
          pool.free(p.sw)
          if (p.sop >= 0) pool.free(p.sop)
          p.sw = -1
          p.sop = -1
          pruned = true
        } else {
          if (p.visible && !p.fresh && p.sw >= 0 && !pool.moving(p.sw) && (p.sop < 0 || !pool.moving(p.sop))) {
            pool.free(p.sw)
            if (p.sop >= 0) pool.free(p.sop)
            p.sw = -1
            p.sop = -1
          }
          keep.push(p)
        }
      }
      e.parts = keep
    }

    const hasLeavingLines = [...poolMapRef.current.values()].some(e => !e.visible)

    for (const e of poolMapRef.current.values()) {
      const targetY = e.row * lh
      const targetOp = e.visible ? 1 : 0
      const hasMark = e.visible && e.hasMark
      const newlyAdded = addedIdsRef.current.has(e.id)
      const isInitialLineAlloc = e.sy < 0 && !newlyAdded
      const wasMarked = e.smop >= 0 && pool.x(e.smop) > 0.05

      // Measure natural pixel widths from inner spans (inner span is never width-clipped)
      for (const p of e.parts) {
        const inner = tokInnerRefs.current.get(p.key)
        if (inner) {
          const w = inner.getBoundingClientRect().width
          if (w > 0) p.natW = w
        }
      }

      const enterDelay = !still && newlyAdded && hasLeavingLines ? 0.05 : 0

      if (e.sy < 0) {
        const startOp = newlyAdded && e.visible ? 0 : targetOp
        e.sy = pool.alloc(targetY, 0.05)
        e.sop = pool.alloc(startOp, 0.002)
        e.smx = pool.alloc(0, 0.05)
        e.smw = pool.alloc(0, 0.05)
        e.smop = pool.alloc(newlyAdded && hasMark ? 0 : hasMark ? 1 : 0, 0.002)
        if (startOp !== targetOp) pool.set(e.sop, targetOp, fSpring, enterDelay)
        if (newlyAdded && hasMark) pool.set(e.smop, 1, mSpring, enterDelay)
      } else {
        pool.set(e.sy, targetY, lSpring)
        pool.set(e.sop, targetOp, fSpring)
        if (hasMark) {
          pool.set(e.smop, 1, mSpring)
        } else {
          pool.set(e.smop, 0, fSpring)
        }
      }

      // Per-token inline width collapse/expand springs
      let anyTokAnimating = false
      for (const p of e.parts) {
        if (p.visible) {
          if (p.fresh && !isInitialLineAlloc && !newlyAdded) {
            // Newly inserted token inside an existing line: expand from 0 -> natW
            if (p.sw < 0) p.sw = pool.alloc(0, 0.05)
            if (p.sop < 0) p.sop = pool.alloc(0, 0.002)
            pool.set(p.sw, p.natW, wSpring)
            pool.set(p.sop, 1, fSpring)
            p.fresh = false
            anyTokAnimating = true
          } else {
            // Kept or initial-line token: ensure it is at full width & opacity 1
            if (p.sw >= 0) {
              pool.set(p.sw, p.natW, wSpring)
              anyTokAnimating = true
            }
            if (p.sop >= 0) pool.set(p.sop, 1, fSpring)
            p.fresh = false
          }
        } else {
          // Leaving token: collapse natW -> 0 and soften opacity -> 0
          if (p.sw < 0) p.sw = pool.alloc(p.natW, 0.05)
          if (p.sop < 0) p.sop = pool.alloc(1, 0.002)
          pool.set(p.sw, 0, wSpring)
          pool.set(p.sop, 0, fSpring)
          anyTokAnimating = true
        }
      }

      // Apply initial token widths before measuring mark bounds so fresh tokens start clipped at 0px
      for (const p of e.parts) {
        const el = tokRefs.current.get(p.key)
        if (!el || p.sw < 0) continue
        const w = Math.max(0, pool.x(p.sw))
        el.style.width = `${w.toFixed(2)}px`
        el.style.overflow = "hidden"
      }

      const bounds = measureMarkBounds(e)
      if (bounds) {
        if (wasMarked && !newlyAdded && !anyTokAnimating) {
          pool.set(e.smx, bounds.x, mSpring)
          pool.set(e.smw, bounds.w, mSpring)
        } else {
          pool.snap(e.smx, bounds.x)
          pool.snap(e.smw, bounds.w)
        }
      }
    }

    paint(pool)
    pool.wake()
    if (pruned) bump(n => n + 1)
  }, [pool, compiledKey, lineH, still])

  useEffect(() => {
    if (!pool) return
    paint(pool)
    const off = pool.onFrame(() => paint(pool))
    return off
  }, [pool, paint])

  useEffect(() => {
    if (!pool) return
    return () => {
      for (const e of poolMapRef.current.values()) {
        for (const id of [e.sy, e.sop, e.smx, e.smw, e.smop]) if (id >= 0) pool.free(id)
        e.sy = e.sop = e.smx = e.smw = e.smop = -1
        for (const p of e.parts) {
          if (p.sw >= 0) pool.free(p.sw)
          if (p.sop >= 0) pool.free(p.sop)
          p.sw = -1
          p.sop = -1
        }
      }
    }
  }, [pool])

  return (
    <div className="nb-wrap">
      <span ref={probeRef} className="nb-probe" aria-hidden="true">0</span>

      <div
        ref={stageRef}
        className="nb-stage"
        style={{ height: `calc(${rows} * 1em * var(--bs-lh))` }}
        onPointerLeave={() => setHoverId(null)}
      >
        {allEntries.map(e => {
          const initStyle: CSSProperties = pool
            ? {}
            : {
                transform: `translate3d(0, calc(${e.row} * 1em * var(--bs-lh)), 0)`,
                opacity: e.visible ? 1 : 0,
                visibility: e.visible ? "visible" : "hidden",
                pointerEvents: e.visible ? "auto" : "none",
              }
          const stampFilter = stampCutFor(e.id)
          const hot = hoverId === e.id && !!e.note
          const markFallback: CSSProperties = pool
            ? {}
            : e.hasMark && e.visible
              ? {
                  transform: `translate3d(calc(${e.markAt}ch - 3px), 0, 0)`,
                  width: `calc(${e.markLen}ch + 6px)`,
                  opacity: 1,
                  visibility: "visible",
                }
              : { opacity: 0, width: 0, visibility: "hidden" }
          return (
            <div
              key={e.id}
              ref={el => {
                if (el) rowRefs.current.set(e.id, el)
                else rowRefs.current.delete(e.id)
              }}
              className="nb-line"
              data-hot={hot ? "" : undefined}
              aria-hidden={!e.visible}
              style={initStyle}
              onPointerEnter={() => { if (e.visible && e.note) setHoverId(e.id) }}
            >
              <code
                ref={el => {
                  if (el) codeRefs.current.set(e.id, el)
                  else codeRefs.current.delete(e.id)
                }}
                className="nb-code"
              >
                <span
                  ref={el => {
                    if (el) markRefs.current.set(e.id, el)
                    else markRefs.current.delete(e.id)
                  }}
                  className="nb-mark"
                  style={{
                    "--bs-stamp-ink": stampFilter,
                    ...markFallback,
                  } as unknown as CSSProperties}
                  aria-hidden="true"
                />
                {e.parts.map(part => (
                  <span
                    key={part.key}
                    ref={el => {
                      if (el) tokRefs.current.set(part.key, el)
                      else tokRefs.current.delete(part.key)
                    }}
                    className="nb-tok"
                    aria-hidden={!part.visible}
                    style={!pool && !part.visible ? { display: "none" } : undefined}
                  >
                    <span
                      ref={el => {
                        if (el) tokInnerRefs.current.set(part.key, el)
                        else tokInnerRefs.current.delete(part.key)
                      }}
                      className="nb-tok-in"
                      dangerouslySetInnerHTML={{ __html: part.html }}
                    />
                  </span>
                ))}
              </code>
              {e.note !== undefined && (
                <span className={`nb-note${e.tone ? ` nb-note-${e.tone}` : ""}`}>
                  <BloodText text={e.note} />
                </span>
              )}
            </div>
          )
        })}
      </div>

      {tally !== undefined && (
        <div className="bs-foot">
          <span className="bs-foot-left">{tally}</span>
        </div>
      )}
    </div>
  )
}

/**
 * Interleave old and new tokens in exact visual order using LCS:
 *   - Matched tokens stay right where they are (never fade, never collapse).
 *   - Unmatched old tokens stay in place with `visible = false` and collapse width -> 0.
 *   - Unmatched new tokens sit immediately adjacent with `fresh = true` and expand 0 -> naturalW.
 * Existing still-collapsing ghosts from an earlier rapid click stay cleanly interleaved until pruned.
 */
function diffTokens(entry: PoolEntry, tokens: readonly NeoToken[], initial: boolean): void {
  if (initial || entry.parts.length === 0) {
    entry.parts = tokens.map(tok => ({
      key: `t${nextPartId++}`,
      text: tok.text,
      html: tok.html,
      visible: true,
      fresh: !initial,
      natW: 0,
      sw: -1,
      sop: -1,
    }))
    return
  }

  // Separate currently visible tokens (keeping index positions inside `entry.parts` for any existing ghosts)
  const visIndices: number[] = []
  const prevVis: TokenPart[] = []
  entry.parts.forEach((p, idx) => {
    if (p.visible) {
      visIndices.push(idx)
      prevVis.push(p)
    }
  })

  const pairs = lcsPairs(prevVis.map(p => p.text), tokens.map(t => t.text))
  const merged: TokenPart[] = []

  let partCursor = 0 // index into entry.parts
  let nextCursor = 0 // index into tokens

  const flushUpTo = (targetVis: number, targetNext: number) => {
    const endPartIdx = targetVis < visIndices.length ? visIndices[targetVis]! : entry.parts.length
    // Emit any old parts (existing ghosts + newly leaving tokens) before the matched anchor
    while (partCursor < endPartIdx) {
      const p = entry.parts[partCursor++]!
      if (p.visible) p.visible = false
      merged.push(p)
    }
    // Emit newly inserted tokens right beside the collapsing ones
    while (nextCursor < targetNext) {
      const tok = tokens[nextCursor++]!
      merged.push({
        key: `t${nextPartId++}`,
        text: tok.text,
        html: tok.html,
        visible: true,
        fresh: true,
        natW: 0,
        sw: -1,
        sop: -1,
      })
    }
  }

  for (const [pi, nj] of pairs) {
    flushUpTo(pi, nj)
    const kept = entry.parts[visIndices[pi]!]!
    const tok = tokens[nj]!
    kept.text = tok.text
    kept.html = tok.html
    kept.visible = true
    kept.fresh = false
    merged.push(kept)
    partCursor = visIndices[pi]! + 1
    nextCursor = nj + 1
  }

  flushUpTo(prevVis.length, tokens.length)
  entry.parts = merged
}