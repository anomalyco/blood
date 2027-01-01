// Single-finger touch scroll, momentum fling, and sticky-hover clearing for
// `pkg/ui/web/js/host.js`. Fling constants mirror `pkg/ui/ios/BloodViewController.m`.

const SLOP_PX = 8
const DECEL_PER_MS = 0.998
const LAMBDA = -1000 * Math.log(DECEL_PER_MS)
const MIN_DT_MS = 1
const STALE_DT_MS = 100
const MAX_STEP_DT_MS = 100
const VELOCITY_TAU_MS = 25
const MIN_FLING_VEL = 50
const STOP_VEL = 10
const MAX_VEL = 8000
const MAX_I32 = 0x7fffffff
const MIN_I32 = -0x80000000

const isTouch = e => e?.pointerType === 'touch'
const validPt = pt => Array.isArray(pt) && Number.isFinite(pt[0]) && Number.isFinite(pt[1])
const nowMs = () => (typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : 0)
const readTime = ts => (ts === undefined ? nowMs() : (Number.isFinite(ts) ? ts : NaN))

function takeI32(acc) {
  if (!Number.isFinite(acc)) return [0, 0]
  if (acc >= MAX_I32) return [MAX_I32, 0]
  if (acc <= MIN_I32) return [MIN_I32, 0]
  const whole = Math.trunc(acc) || 0
  return [whole, acc - whole]
}

// Coordinates `pt` are `[x, y]` in 1/16 logical pt (matching `host.js` `readPoint`).
// Emitted `onScroll(sx, sy)` deltas are 1/16 logical pt in content-motion sign
// (`+sx` content right, `+sy` content down, matching `EV_SCROLL`).
export function createTouchScroller({
  isActive, isDragging, isReducedMotion, isEditable,
  onMove, onUp, onCancel, onScroll, onLeave,
}) {
  let activeId = null
  let mode = 'idle' // 'idle' | 'pending' | 'drag' | 'scroll'
  let originX = 0, originY = 0
  let prevX = 0, prevY = 0
  let sampleX = 0, sampleY = 0
  let lastSampleMs = NaN, lastMoveMs = NaN
  let hasVel = false, vx = 0, vy = 0
  let remX = 0, remY = 0
  let flingRaf = 0, flingGen = 0, flingLastMs = NaN
  let flingVx = 0, flingVy = 0

  function clearGesture() {
    activeId = null
    mode = 'idle'
    hasVel = false
    vx = 0
    vy = 0
    lastSampleMs = NaN
    lastMoveMs = NaN
  }

  function stopFling() {
    flingGen++
    if (flingRaf) {
      const id = flingRaf
      flingRaf = 0
      if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(id)
    }
    flingVx = 0
    flingVy = 0
    flingLastMs = NaN
    remX = 0
    remY = 0
  }

  function reset() {
    stopFling()
    clearGesture()
  }

  function recordVelocity(x, y, t) {
    if (!Number.isFinite(t) || !Number.isFinite(lastSampleMs) || t < lastSampleMs) {
      hasVel = false; vx = 0; vy = 0
      if (Number.isFinite(t)) { sampleX = x; sampleY = y; lastSampleMs = t }
      return
    }
    const dtMs = t - lastSampleMs
    if (dtMs > STALE_DT_MS) {
      hasVel = false; vx = 0; vy = 0
      sampleX = x; sampleY = y; lastSampleMs = t
      return
    }
    if (dtMs < MIN_DT_MS) return
    const dx = x - sampleX, dy = y - sampleY
    if (dx === 0 && dy === 0) {
      if (!Number.isFinite(lastMoveMs) || t - lastMoveMs > STALE_DT_MS) {
        hasVel = false; vx = 0; vy = 0
      }
      return
    }
    let ivx = (dx * 1000) / dtMs
    let ivy = (dy * 1000) / dtMs
    if (!Number.isFinite(ivx) || !Number.isFinite(ivy)) {
      hasVel = false; vx = 0; vy = 0
      sampleX = x; sampleY = y; lastSampleMs = t
      return
    }
    const speed = Math.hypot(ivx, ivy)
    if (speed > MAX_VEL) {
      const s = MAX_VEL / speed
      ivx *= s; ivy *= s
    }
    if (hasVel) {
      const alpha = 1 - Math.exp(-dtMs / VELOCITY_TAU_MS)
      vx += (ivx - vx) * alpha
      vy += (ivy - vy) * alpha
    } else {
      vx = ivx; vy = ivy; hasVel = true
    }
    sampleX = x; sampleY = y; lastSampleMs = t; lastMoveMs = t
  }

  function emitDelta(dxPt, dyPt) {
    const [sx, rx] = takeI32(remX + dxPt * 16)
    const [sy, ry] = takeI32(remY + dyPt * 16)
    remX = rx; remY = ry
    if (sx === 0 && sy === 0) return true
    return onScroll(sx, sy) !== false && isActive()
  }

  function scheduleFling() {
    const gen = ++flingGen
    flingRaf = requestAnimationFrame(ts => {
      if (gen !== flingGen) return
      flingRaf = 0
      if (!isActive()) { stopFling(); return }
      const cur = Number.isFinite(ts) ? ts : nowMs()
      if (!Number.isFinite(cur) || !Number.isFinite(flingLastMs)) { stopFling(); return }
      const rawDt = cur - flingLastMs
      flingLastMs = cur
      if (!Number.isFinite(rawDt) || rawDt <= 0) {
        scheduleFling()
        return
      }
      const dtMs = Math.min(rawDt, MAX_STEP_DT_MS)
      const factor = Math.pow(DECEL_PER_MS, dtMs)
      const vx1 = flingVx * factor
      const vy1 = flingVy * factor
      const dx = (flingVx - vx1) / LAMBDA
      const dy = (flingVy - vy1) / LAMBDA
      if (!emitDelta(dx, dy) || gen !== flingGen) {
        if (gen === flingGen) stopFling()
        return
      }
      if (!Number.isFinite(vx1) || !Number.isFinite(vy1) || Math.hypot(vx1, vy1) < STOP_VEL) {
        stopFling()
        if (isActive()) onLeave()
        return
      }
      flingVx = vx1; flingVy = vy1
      scheduleFling()
    })
  }

  function cancel() {
    stopFling()
    if (activeId === null) return
    const wasScroll = mode === 'scroll'
    clearGesture()
    if (!isActive()) return
    if (wasScroll) onLeave()
    else onCancel()
  }

  function begin(e, pt, dragging = false) {
    if (!isTouch(e)) return false
    if (!e.isPrimary || (activeId !== null && e.pointerId !== activeId)) {
      cancel()
      return false
    }
    stopFling()
    if (isEditable(e.target) || !validPt(pt) || !isActive()) return false
    const x = pt[0] / 16, y = pt[1] / 16
    const t = readTime(e.timeStamp)
    activeId = e.pointerId
    mode = (dragging || isDragging()) ? 'drag' : 'pending'
    originX = prevX = sampleX = x
    originY = prevY = sampleY = y
    lastSampleMs = lastMoveMs = t
    hasVel = false; vx = 0; vy = 0
    remX = 0; remY = 0
    return true
  }

  function move(e, pt) {
    if (!isTouch(e) || activeId === null || e.pointerId !== activeId) return false
    if (!isActive()) { reset(); return true }
    if (!validPt(pt)) { hasVel = false; vx = 0; vy = 0; return true }
    const x = pt[0] / 16, y = pt[1] / 16
    if (mode === 'pending' && isDragging()) mode = 'drag'
    if (mode === 'drag') {
      if (x !== prevX || y !== prevY) {
        prevX = x; prevY = y
        onMove(pt[0], pt[1])
        if (!isActive()) reset()
      }
      return true
    }
    recordVelocity(x, y, readTime(e.timeStamp))
    if (mode === 'pending') {
      if (Math.hypot(x - originX, y - originY) <= SLOP_PX) return true
      mode = 'scroll'
      // Cancel the active press (EV_BLUR -> Input.Cancel) without clearing focus
      // or overwriting Scene's pointer_x/pointer_y so EV_SCROLL hits the origin.
      onCancel()
      if (!isActive() || activeId === null) { reset(); return true }
    }
    const dx = x - prevX, dy = y - prevY
    prevX = x; prevY = y
    if (!emitDelta(dx, dy)) reset()
    return true
  }

  function end(e, pt) {
    if (activeId === null || e?.pointerId !== activeId) return false
    if (validPt(pt)) move(e, pt)
    if (activeId === null) return true
    const wasScroll = mode === 'scroll'
    const endHasVel = hasVel, endVx = vx, endVy = vy, endMoveMs = lastMoveMs
    const endT = readTime(e.timeStamp)
    clearGesture()
    if (!isActive()) { stopFling(); return true }
    if (!wasScroll) {
      remX = 0; remY = 0
      if (validPt(pt)) {
        onUp(pt[0], pt[1])
        if (isActive()) onLeave()
      } else {
        onCancel()
      }
      return true
    }
    const fresh = endHasVel && Number.isFinite(endT) && Number.isFinite(endMoveMs)
      && endT >= endMoveMs && (endT - endMoveMs) <= STALE_DT_MS
    const speed = Math.hypot(endVx, endVy)
    if (fresh && Number.isFinite(speed) && speed >= MIN_FLING_VEL
        && !isReducedMotion() && typeof requestAnimationFrame === 'function') {
      flingVx = endVx; flingVy = endVy
      flingLastMs = nowMs()
      scheduleFling()
    } else {
      remX = 0; remY = 0
      onLeave()
    }
    return true
  }

  return {
    begin,
    move,
    end,
    cancel,
    reset,
    stopFling,
    isTracking: id => activeId !== null && (id === undefined || activeId === id),
  }
}
