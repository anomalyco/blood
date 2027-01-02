// Verifies host.js semantics().sync() dirty-checks style and ARIA attributes across frames.
import assert from 'node:assert/strict'
import { A11Y_FLAG, ROLE } from './abi.js'
import { semantics } from './host.js'
import { makeMockDom } from './test_fixtures.js'

function instrument(el) {
  const counts = { style: 0, setAttr: 0, removeAttr: 0, ariaPressed: 0 }
  const rawStyle = { ...el.style }
  el.style = new Proxy(rawStyle, {
    set(target, prop, value) {
      counts.style += 1
      target[prop] = value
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
        rect: [10, 60, 80, 24],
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

  // Identical frame: zero DOM style, setAttribute, removeAttribute, or ariaPressed writes.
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
  assert.equal(b1.style.transform, 'translate3d(12px,20px,0)')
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
  console.log('a11y_dirty_test: ok')
} finally {
  globalThis.document = prevDoc
}
