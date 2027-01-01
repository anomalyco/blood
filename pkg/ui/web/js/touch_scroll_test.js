// Direct unit tests for `touch.js` (no DOM/Wasm mock harness).
// `start()`/`stop()` and `openWindow` integration run in `window_render_test.js`.
import assert from 'node:assert/strict'
import { createTouchScroller } from './touch.js'

const pt = (x, y) => [Math.round(x * 16), Math.round(y * 16)]
const te = (over = {}) => ({ pointerType: 'touch', pointerId: 1, isPrimary: true, target: null, ...over })

function withScroller(opts = {}, fn) {
  const prevRaf = globalThis.requestAnimationFrame
  const prevCaf = globalThis.cancelAnimationFrame
  const prevNow = performance.now
  const rafs = new Map()
  let nextId = 1
  let clock = 1000
  let active = true
  let dragging = !!opts.dragging
  let reduced = !!opts.reduced
  const events = []
  globalThis.requestAnimationFrame = cb => { const id = nextId++; rafs.set(id, cb); return id }
  globalThis.cancelAnimationFrame = id => { rafs.delete(id) }
  performance.now = () => clock
  const scroller = createTouchScroller({
    isActive: () => active,
    isDragging: () => dragging,
    isReducedMotion: () => reduced,
    isEditable: t => !!t?.editable,
    onMove: (x, y) => events.push(['move', x, y]),
    onUp: (x, y) => { events.push(['up', x, y]); opts.afterUp?.(api) },
    onCancel: () => { events.push(['cancel']); opts.afterCancel?.(api) },
    onScroll: (sx, sy) => {
      events.push(['scroll', sx, sy])
      return opts.onScroll ? opts.onScroll(sx, sy, api) : true
    },
    onLeave: () => events.push(['leave']),
  })
  const stepRaf = ts => {
    const first = rafs.entries().next()
    if (first.done) return false
    const [id, cb] = first.value
    rafs.delete(id)
    if (Number.isFinite(ts)) clock = ts
    cb(ts)
    return true
  }
  const api = {
    scroller, events, rafs, stepRaf,
    setClock: v => { clock = v },
    setActive: v => { active = v },
    setDragging: v => { dragging = v },
    setReduced: v => { reduced = v },
  }
  try {
    fn(api)
  } finally {
    if (prevRaf === undefined) delete globalThis.requestAnimationFrame; else globalThis.requestAnimationFrame = prevRaf
    if (prevCaf === undefined) delete globalThis.cancelAnimationFrame; else globalThis.cancelAnimationFrame = prevCaf
    performance.now = prevNow
  }
}

// 1. Tap (including sub-slop jitter): no scroll, emits up then leave to clear sticky hover.
withScroller({}, ({ scroller, events, rafs }) => {
  assert.equal(scroller.begin(te({ timeStamp: 100 }), pt(40, 50)), true)
  assert.equal(scroller.move(te({ timeStamp: 110 }), pt(44, 53)), true) // hypot = 5 <= 8
  assert.equal(scroller.end(te({ timeStamp: 120 }), pt(44, 53)), true)
  assert.deepEqual(events, [['up', 44 * 16, 53 * 16], ['leave']])
  assert.equal(scroller.isTracking(), false)
  assert.equal(rafs.size, 0)
})

// 2. Swipe past slop: cancels press once, exact content-motion 1/16pt sign (up -> negative sy),
//    passes both dx and dy, no up/click on release, clears hover when no fling.
withScroller({ reduced: true }, ({ scroller, events, rafs }) => {
  assert.equal(scroller.begin(te({ timeStamp: 100 }), pt(50, 100)), true)
  assert.equal(scroller.move(te({ timeStamp: 116 }), pt(60, 80)), true) // +10 right, -20 up
  assert.equal(scroller.move(te({ timeStamp: 132 }), pt(60, 70)), true) // 0, -10 up
  assert.equal(scroller.end(te({ timeStamp: 140 }), pt(60, 70)), true)
  assert.deepEqual(events, [
    ['cancel'],
    ['scroll', 10 * 16, -20 * 16],
    ['scroll', 0, -10 * 16],
    ['leave'],
  ])
  assert.equal(rafs.size, 0)
})

// 3. dragging=true never hijacked into scroll (both set on down and set before move).
for (const onDown of [true, false]) {
  withScroller({ dragging: onDown }, ({ scroller, events, setDragging }) => {
    assert.equal(scroller.begin(te({ timeStamp: 10 }), pt(20, 20), onDown), true)
    if (!onDown) setDragging(true)
    assert.equal(scroller.move(te({ timeStamp: 20 }), pt(20, 80)), true)
    // Even if dragging flips false mid-gesture, stay in drag mode until lift.
    setDragging(false)
    assert.equal(scroller.move(te({ timeStamp: 30 }), pt(20, 120)), true)
    assert.equal(scroller.end(te({ timeStamp: 40 }), pt(20, 120)), true)
    assert.deepEqual(events, [
      ['move', 20 * 16, 80 * 16],
      ['move', 20 * 16, 120 * 16],
      ['up', 20 * 16, 120 * 16],
      ['leave'],
    ])
  })
}

// 4. Mouse/pen and editable targets are ignored.
withScroller({}, ({ scroller, events }) => {
  for (const pointerType of ['mouse', 'pen', undefined]) {
    assert.equal(scroller.begin(te({ pointerType }), pt(10, 10)), false)
    assert.equal(scroller.move(te({ pointerType }), pt(10, 90)), false)
  }
  assert.equal(scroller.begin(te({ target: { editable: true } }), pt(10, 10)), false)
  assert.equal(scroller.isTracking(), false)
  assert.deepEqual(events, [])
})

// 5. pointercancel cancels without fling (both pending and scroll); 2nd finger cancels scroll/press.
withScroller({}, ({ scroller, events, rafs }) => {
  scroller.begin(te({ timeStamp: 10 }), pt(10, 10))
  scroller.cancel()
  assert.deepEqual(events, [['cancel']])
  events.length = 0

  scroller.begin(te({ timeStamp: 10 }), pt(10, 100))
  scroller.move(te({ timeStamp: 20 }), pt(10, 40))
  scroller.cancel()
  assert.deepEqual(events, [['cancel'], ['scroll', 0, -60 * 16], ['leave']])
  assert.equal(rafs.size, 0)
  events.length = 0

  scroller.begin(te({ pointerId: 1, timeStamp: 10 }), pt(10, 100))
  scroller.move(te({ pointerId: 1, timeStamp: 20 }), pt(10, 40))
  assert.equal(scroller.begin(te({ pointerId: 2, isPrimary: false, timeStamp: 25 }), pt(80, 100)), false)
  assert.equal(scroller.isTracking(), false)
  assert.equal(scroller.move(te({ pointerId: 1, timeStamp: 30 }), pt(10, 10)), false)
  assert.equal(scroller.end(te({ pointerId: 1, timeStamp: 35 }), pt(10, 10)), false)
  assert.deepEqual(events, [['cancel'], ['scroll', 0, -60 * 16], ['leave']])
  assert.equal(rafs.size, 0)
})

// 6. Fling decays exponentially, defers leave until done, and stops on new down / wheel / reset / quit.
const startFling = ({ scroller, setClock }, endTs = 120) => {
  setClock(endTs)
  scroller.begin(te({ timeStamp: 100 }), pt(50, 200))
  scroller.move(te({ timeStamp: 116 }), pt(50, 160)) // -40 pt / 16 ms = -2500 pt/s
  scroller.end(te({ timeStamp: endTs }), pt(50, 160))
}

withScroller({}, api => {
  startFling(api)
  // No leave yet: Scene keeps pointer_x/pointer_y at the touch origin during fling.
  assert.deepEqual(api.events, [['cancel'], ['scroll', 0, -40 * 16]])
  assert.equal(api.rafs.size, 1)
  api.events.length = 0
  let t = 120
  let prevMag = Infinity
  let steps = 0
  while (api.rafs.size > 0 && steps < 400) {
    t += 16
    api.stepRaf(t)
    steps++
    const last = api.events.at(-1)
    if (last?.[0] === 'scroll') {
      assert.ok(last[2] < 0, 'fling keeps upward content-motion sign')
      assert.ok(Math.abs(last[2]) <= prevMag + 1, 'fling magnitude decays')
      prevMag = Math.abs(last[2])
    }
  }
  assert.equal(api.rafs.size, 0)
  assert.ok(steps > 5 && steps < 400)
  assert.deepEqual(api.events.at(-1), ['leave'])
})

withScroller({}, api => {
  // New pointerdown stops fling immediately.
  startFling(api)
  assert.equal(api.rafs.size, 1)
  api.scroller.begin(te({ pointerId: 3, timeStamp: 130 }), pt(50, 160))
  assert.equal(api.rafs.size, 0)
  api.scroller.reset()

  // Wheel (stopFling) and teardown (reset) cancel pending rAF with 0 leaks.
  startFling(api)
  api.scroller.stopFling()
  assert.equal(api.rafs.size, 0)
  startFling(api)
  api.scroller.reset()
  assert.equal(api.rafs.size, 0)

  // Stale pause (> 100 ms) before lift suppresses fling and clears hover immediately.
  api.events.length = 0
  startFling(api, 250)
  assert.equal(api.rafs.size, 0)
  assert.deepEqual(api.events.at(-1), ['leave'])
})

// 7. onScroll returning false (e.g. FLAG_QUIT / ui.dead) and non-finite / huge dt guards.
withScroller({ onScroll: (_sx, _sy, api) => { if (api.events.filter(e => e[0] === 'scroll').length >= 2) return false; return true } }, api => {
  startFling(api)
  api.stepRaf(136)
  assert.equal(api.rafs.size, 0)
  assert.notDeepEqual(api.events.at(-1), ['leave'])
})

withScroller({}, api => {
  // Non-finite timeStamp on move/end never produces NaN scroll or fling.
  api.scroller.begin(te({ timeStamp: 100 }), pt(0, 100))
  api.scroller.move(te({ timeStamp: NaN }), pt(0, 50))
  api.scroller.end(te({ timeStamp: Infinity }), pt(0, 50))
  assert.equal(api.rafs.size, 0)
  assert.deepEqual(api.events, [['cancel'], ['scroll', 0, -50 * 16], ['leave']])

  // Huge velocity is clamped to MAX_VEL (8000 pt/s) and huge/non-positive rAF dt is clamped/skipped.
  api.events.length = 0
  api.setClock(102)
  api.scroller.begin(te({ timeStamp: 100 }), pt(0, 100000))
  api.scroller.move(te({ timeStamp: 102 }), pt(0, 0))
  api.scroller.end(te({ timeStamp: 102 }), pt(0, 0))
  api.events.length = 0
  api.stepRaf(100) // dt <= 0: no scroll, stays scheduled
  assert.deepEqual(api.events, [])
  assert.equal(api.rafs.size, 1)
  api.stepRaf(100_000) // huge dt clamped to 100 ms -> <= 800 pt = 12800 units
  assert.equal(api.events.length, 1)
  assert.ok(api.events[0][2] < 0 && Math.abs(api.events[0][2]) <= 800 * 16)
  api.scroller.reset()
  assert.equal(api.rafs.size, 0)
})

// 8. Inactive mid-cancel (e.g. FLAG_QUIT during EV_BLUR) skips scroll and fling.
withScroller({ afterCancel: api => api.setActive(false) }, ({ scroller, events, rafs }) => {
  scroller.begin(te({ timeStamp: 10 }), pt(0, 100))
  scroller.move(te({ timeStamp: 20 }), pt(0, 40))
  scroller.end(te({ timeStamp: 25 }), pt(0, 40))
  assert.deepEqual(events, [['cancel']])
  assert.equal(rafs.size, 0)
})

console.log('touch_scroll_test: ok (8 groups)')
