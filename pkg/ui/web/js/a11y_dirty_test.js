// Verifies host.js semantics().sync() dirty-checks style and ARIA attributes across frames.
import assert from 'node:assert/strict'
import { A11Y_FLAG, ROLE } from './abi.js'
import { semantics } from './host.js'
import { makeMockDom } from './test_fixtures.js'

function roundPx(token) {
  const t = token.trim()
  if (t === '0') return '0px'
  const m = /^(-?\d+(?:\.\d+)?)px$/.exec(t)
  return m ? `${Number(Number(m[1]).toFixed(3))}px` : t
}

// Mirrors CSSOM serialization: canonical comma-space/0px on translate3d and rounded fractional px.
function normalizeCss(prop, value) {
  if (typeof value !== 'string' || value === '') return value
  if (prop === 'transform') {
    const m = /^translate3d\(([^,]+),([^,]+),([^)]+)\)$/.exec(value)
    return m ? `translate3d(${roundPx(m[1])}, ${roundPx(m[2])}, ${roundPx(m[3])})` : value
  }
  if (prop === 'width' || prop === 'height') return roundPx(value)
  return value
}

function instrument(el) {
  const counts = { style: 0, setAttr: 0, removeAttr: 0, ariaPressed: 0 }
  const written = {}
  const rawStyle = {}
  for (const [k, v] of Object.entries(el.style)) rawStyle[k] = normalizeCss(k, v)
  el.style = new Proxy(rawStyle, {
    set(target, prop, value) {
      counts.style += 1
      written[prop] = value
      target[prop] = normalizeCss(prop, value)
      return true
    },
  })
  const origSet = el.setAttribute.bind(el)
  const origRem = el.removeAttribute.bind(el)
  el.setAttribute = (k, v) => { counts.setAttr += 1; origSet(k, v) }
  el.removeAttribute = (k) => { counts.removeAttr += 1; origRem(k) }
  let pressed = el.ariaPressed
  Object.defineProperty(el, 'ariaPressed', {
    configurable: true,
    get() { return pressed },
    set(v) { counts.ariaPressed += 1; pressed = v },
  })
  return {
    counts,
    written,
    reset() {
      counts.style = 0
      counts.setAttr = 0
      counts.removeAttr = 0
      counts.ariaPressed = 0
    },
  }
}

const { doc, root, makeEl } = makeMockDom()
const prevDoc = globalThis.document
globalThis.document = doc
try {
  const access = makeEl('div')
  const accessOverlay = makeEl('div')
  root.appendChild(access)
  root.appendChild(accessOverlay)
  const sync = semantics(access, accessOverlay, () => {}, () => {})
  const fracRect = () => new Float32Array([10.333336, 60.666668, 100.333336, 24.666666])
  const frame = () => ({
    focus: 0n,
    ring: false,
    controls: [
      {
        id: 1n,
        role: ROLE.button,
        flags: A11Y_FLAG.selectable | A11Y_FLAG.selected | A11Y_FLAG.expanded,
        rect: [10, 20, 100, 30],
        name: 'Menu',
        value: 'Ctrl+M',
      },
      {
        id: 2n,
        role: ROLE.button,
        flags: 0,
        rect: fracRect(),
        name: 'Plain',
        value: '',
      },
      {
        id: 3n,
        role: ROLE.switch,
        flags: A11Y_FLAG.checked,
        rect: [10, 90, 40, 24],
        name: 'Mute',
        value: '',
      },
    ],
  })

  sync(frame(), false)
  assert.equal(access.children.length, 3)
  const [b1, b2, s3] = access.children
  const p1 = instrument(b1)
  const p2 = instrument(b2)
  const p3 = instrument(s3)
  // Confirm the mock normalizes CSSOM read-back so style-string comparisons would miss.
  assert.equal(b1.style.transform, 'translate3d(10px, 20px, 0px)')
  assert.equal(b2.style.width, '100.333px')

  // Identical frame (including fractional Float32Array rect): zero DOM writes.
  sync(frame(), false)
  assert.deepEqual(p1.counts, { style: 0, setAttr: 0, removeAttr: 0, ariaPressed: 0 })
  assert.deepEqual(p2.counts, { style: 0, setAttr: 0, removeAttr: 0, ariaPressed: 0 })
  assert.deepEqual(p3.counts, { style: 0, setAttr: 0, removeAttr: 0, ariaPressed: 0 })

  // Changed geometry and flags write only the modified attributes, then settle back to zero.
  const next = frame()
  next.controls[0].rect = [12, 20, 100, 30]
  next.controls[0].flags = 0
  next.controls[0].value = ''
  next.controls[2].role = ROLE.button
  next.controls[2].flags = 0
  sync(next, false)
  assert.equal(p1.counts.style, 1)
  assert.equal(p1.written.transform, 'translate3d(12px,20px,0)')
  assert.equal(b1.style.transform, 'translate3d(12px, 20px, 0px)')
  assert.equal(b1.getAttribute('aria-expanded'), null)
  assert.equal(b1.getAttribute('aria-description'), null)
  assert.equal(b1.ariaPressed, null)
  assert.equal(s3.role, null)

  p1.reset()
  p2.reset()
  p3.reset()
  sync(next, false)
  assert.deepEqual(p1.counts, { style: 0, setAttr: 0, removeAttr: 0, ariaPressed: 0 })
  assert.deepEqual(p2.counts, { style: 0, setAttr: 0, removeAttr: 0, ariaPressed: 0 })
  assert.deepEqual(p3.counts, { style: 0, setAttr: 0, removeAttr: 0, ariaPressed: 0 })

  // Parking and unparking a focused editable input invalidates its cached rect so restoring it
  // at the same coordinates rewrites transform, width, and height, then settles back to zero.
  const fieldNode = () => ({
    id: 4n,
    role: ROLE.textField,
    flags: 0,
    rect: [10, 120, 140, 28],
    name: 'Search',
    value: 'hi',
  })
  const fieldFrame = controls => ({
    focus: 4n, focusRev: 1n, focusValue: 'hi', selection: [0, 0], ring: false, controls,
  })
  sync(fieldFrame([fieldNode()]), false)
  assert.equal(access.children.length, 1)
  const inp = access.children[0]
  doc.activeElement = inp
  const pi = instrument(inp)
  sync(fieldFrame([]), false)
  assert.equal(inp.dataset.offscreen, '1')
  assert.equal(inp.style.transform, '')
  assert.equal(inp.style.width, '1px')
  pi.reset()
  sync(fieldFrame([fieldNode()]), false)
  assert.equal(inp.dataset.offscreen, undefined)
  assert.equal(pi.written.transform, 'translate3d(10px,120px,0)')
  assert.equal(pi.written.width, '140px')
  assert.equal(pi.written.height, '28px')
  pi.reset()
  sync(fieldFrame([fieldNode()]), false)
  assert.equal(pi.counts.style, 0)
  console.log('a11y_dirty_test: ok')
} finally {
  globalThis.document = prevDoc
}
