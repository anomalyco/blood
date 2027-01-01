// Regression tests for mobile viewport handling, soft-keyboard inset tracking,
// coarse-pointer input sizing, and safe-area / overscroll CSS hooks.
// Run with `bun pkg/ui/web/js/mobile_viewport_test.js` or `node` (also imported by `replay.js`).
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { ABI_VERSION, A11Y, A11Y_FLAG, CTRL_OVERLAY, EV, HEADER, ROLE, STRIDE } from './abi.js'
import { ensureHostStyle, start } from './host.js'

const enc = new TextEncoder()
const noop = () => {}
const ctx2d = { save: noop, restore: noop, setTransform: noop, clearRect: noop, beginPath: noop, rect: noop, clip: noop, fillRect: noop, fillText: noop, measureText: s => ({ width: s.length * 7 }) }
const rectAt = (top, h = 32) => ({ left: 10, top, right: 210, bottom: top + h, width: 200, height: h })

function makeTarget(extra = {}) {
  const listeners = new Map()
  return Object.assign(extra, {
    listeners,
    addEventListener(t, fn) { (listeners.get(t) ?? listeners.set(t, new Set()).get(t)).add(fn) },
    removeEventListener(t, fn) { listeners.get(t)?.delete(fn) },
    emit(t, e = {}) { for (const fn of [...(listeners.get(t) ?? [])]) fn(e) },
  })
}

function makeStyle() {
  const props = new Map(), writes = []
  return {
    writes,
    setProperty(k, v) { props.set(k, String(v)); writes.push([k, String(v)]) },
    getPropertyValue: k => props.get(k) ?? '',
    removeProperty(k) { const p = props.get(k) ?? ''; props.delete(k); return p },
  }
}

function makeMockDom() {
  const byId = new Map()
  const mark = (n, on) => {
    n._inDoc = on
    if (n.id) { if (on) byId.set(n.id, n); else if (byId.get(n.id) === n) byId.delete(n.id) }
    for (const ch of n.children) mark(ch, on)
  }
  const bubble = (n, t, e) => { for (let c = n; c; c = c.parentNode) c.emit(t, e) }
  function makeEl(tag, id = '') {
    let _id = id
    const children = [], classes = new Set()
    const node = makeTarget({
      tagName: tag.toUpperCase(), _inDoc: false, parentNode: null, children,
      dataset: {}, attrs: {}, style: makeStyle(), value: '', hidden: false, textContent: '',
      disabled: false, readOnly: false, selectionStart: 0, selectionEnd: 0, selectionDirection: 'forward',
      clientWidth: 320, clientHeight: 200, width: 0, height: 0, _rect: rectAt(0, 200), scrollCalls: [],
      get id() { return _id },
      set id(v) { if (_id && byId.get(_id) === node) byId.delete(_id); _id = v; if (_id && node._inDoc) byId.set(_id, node) },
      get isConnected() { return node._inDoc },
      get firstChild() { return children[0] ?? null },
      get nextSibling() { const cs = node.parentNode?.children; const i = cs ? cs.indexOf(node) : -1; return i >= 0 ? cs[i + 1] ?? null : null },
      classList: {
        add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c),
        toggle(c, on = !classes.has(c)) { if (on) classes.add(c); else classes.delete(c) },
      },
      getAttribute: k => (Object.hasOwn(node.attrs, k) ? node.attrs[k] : null),
      setAttribute(k, v) { node.attrs[k] = String(v) },
      removeAttribute(k) { delete node.attrs[k] },
      appendChild: ch => node.insertBefore(ch, null),
      insertBefore(ch, ref) {
        if (ch.parentNode) ch.parentNode.children.splice(ch.parentNode.children.indexOf(ch), 1)
        ch.parentNode = node
        const at = ref ? children.indexOf(ref) : -1
        if (at >= 0) children.splice(at, 0, ch); else children.push(ch)
        mark(ch, node._inDoc)
        return ch
      },
      remove() {
        if (!node.parentNode) return
        node.parentNode.children.splice(node.parentNode.children.indexOf(node), 1)
        node.parentNode = null; mark(node, false)
      },
      cloneNode() { return Object.assign(makeEl(tag, _id), { attrs: { ...node.attrs }, width: node.width, height: node.height }) },
      replaceWith(other) { const p = node.parentNode, next = node.nextSibling; if (p) { node.remove(); p.insertBefore(other, next) } },
      contains(o) { for (let c = o; c; c = c.parentNode) if (c === node) return true; return false },
      querySelectorAll(sel) {
        const want = sel.toUpperCase(), out = []
        const walk = cur => { for (const ch of cur.children) { if (ch.tagName === want) out.push(ch); walk(ch) } }
        walk(node); return out
      },
      getContext: () => ctx2d,
      getBoundingClientRect: () => node._rect,
      scrollIntoView(opts) { node.scrollCalls.push(opts); node._onScrollIntoView?.(opts) },
      setSelectionRange(a, z, d = 'forward') { node.selectionStart = a; node.selectionEnd = z; node.selectionDirection = d },
      focus() { doc.activeElement = node; node.onfocus?.({ target: node }); bubble(node, 'focusin', { target: node }) },
      blur() { if (doc.activeElement === node) doc.activeElement = doc.body; node.onblur?.({ target: node }); bubble(node, 'focusout', { target: node, relatedTarget: null }) },
    })
    return node
  }
  const root = makeEl('body'); root._inDoc = true
  const head = makeEl('head'); root.appendChild(head)
  const doc = { head, body: root, documentElement: root, activeElement: root, createElement: makeEl, getElementById: id => byId.get(id) ?? null }
  return { doc, root, makeEl }
}

function makeFakeWasm(controls) {
  const memory = new WebAssembly.Memory({ initial: 4 }), steps = []
  let bump = 256, names = new Uint8Array(0), meta = []
  const exports = {
    memory, open_surface: () => 1n, close_surface: () => 1, blood_free: noop, edit_surface: () => 1,
    blood_alloc(n) { const p = bump; bump += (n + 15) & ~15; return p },
    step_surface(_h, _now, kind, mods, a, b, hdrPtr) {
      steps.push({ kind, mods, a, b })
      const chunks = []; let len = 0
      meta = controls.map(c => {
        const nb = enc.encode(c.name ?? ''), vb = enc.encode(c.value ?? '')
        const m = { la: len, ll: nb.length, va: len + nb.length, vl: vb.length }
        chunks.push(nb, vb); len += nb.length + vb.length; return m
      })
      names = new Uint8Array(len); let off = 0
      for (const ch of chunks) { names.set(ch, off); off += ch.length }
      const dv = new DataView(memory.buffer, hdrPtr, 128)
      new Uint8Array(memory.buffer, hdrPtr, 128).fill(0)
      dv.setUint32(HEADER.abi, ABI_VERSION, true)
      dv.setUint32(HEADER.controls, controls.length, true)
      dv.setUint32(HEADER.nameBytes, names.length, true)
      return 1
    },
    read_surface_controls(_h, ptr, cap) {
      const n = Math.min(controls.length, cap)
      new Uint8Array(memory.buffer, ptr, n * STRIDE.control).fill(0)
      for (let i = 0; i < n; i++) {
        const c = controls[i], m = meta[i], dv = new DataView(memory.buffer, ptr + i * STRIDE.control, STRIDE.control)
        dv.setBigUint64(A11Y.id, c.id, true)
        c.rect.forEach((v, j) => dv.setFloat32(A11Y.x + j * 4, v, true))
        dv.setUint32(A11Y.labelAt, m.la, true); dv.setUint32(A11Y.labelLen, m.ll, true)
        dv.setUint32(A11Y.valueAt, m.va, true); dv.setUint32(A11Y.valueLen, m.vl, true)
        dv.setUint8(A11Y.role, c.role); dv.setUint8(A11Y.flags, c.flags ?? 0)
      }
      return n
    },
    read_surface_names(_h, ptr, cap) { const n = Math.min(names.length, cap); new Uint8Array(memory.buffer, ptr, n).set(names.subarray(0, n)); return n },
  }
  return { exports, steps }
}

async function withHostEnv({ visualViewport, innerHeight = 800, controls = [], startOpts }, fn) {
  const { doc, root, makeEl } = makeMockDom()
  const surface = makeEl('div', 'surface'), access = makeEl('div', 'access'), outsideInput = makeEl('input', 'outside')
  for (const ch of [makeEl('canvas', 'back'), makeEl('canvas', 'labels'), access]) surface.appendChild(ch)
  root.appendChild(surface); root.appendChild(outsideInput)
  const win = makeTarget(visualViewport !== undefined ? { innerHeight, visualViewport } : { innerHeight })
  const fake = makeFakeWasm(controls)
  const keys = ['document', 'window', 'matchMedia', 'ResizeObserver', 'devicePixelRatio', 'fetch']
  const saved = Object.fromEntries(keys.map(k => [k, globalThis[k]]))
  const origInst = WebAssembly.instantiate, origImp = WebAssembly.Module.imports
  const origGpu = globalThis.navigator ? Object.getOwnPropertyDescriptor(globalThis.navigator, 'gpu') : null
  Object.assign(globalThis, {
    document: doc, window: win, matchMedia: () => ({ matches: true }), devicePixelRatio: 1,
    ResizeObserver: class { observe() {} disconnect() {} },
    fetch: async () => ({ ok: true, arrayBuffer: async () => new Uint8Array(0).buffer }),
  })
  WebAssembly.instantiate = async () => ({ module: {}, instance: { exports: fake.exports } })
  WebAssembly.Module.imports = () => []
  if (globalThis.navigator) Object.defineProperty(globalThis.navigator, 'gpu', { configurable: true, value: undefined })
  try {
    const stop = await start(startOpts)
    try { await fn({ doc, surface, access, outsideInput, fake, stop }) } finally { stop() }
  } finally {
    for (const k of keys) { if (saved[k] === undefined) delete globalThis[k]; else globalThis[k] = saved[k] }
    WebAssembly.instantiate = origInst; WebAssembly.Module.imports = origImp
    if (globalThis.navigator) { if (origGpu) Object.defineProperty(globalThis.navigator, 'gpu', origGpu); else delete globalThis.navigator.gpu }
  }
}

const controls = [
  { id: 1n, role: ROLE.textField, flags: 0, name: 'Name', rect: [10, 10, 200, 32] },
  { id: 2n, role: ROLE.textField, flags: A11Y_FLAG.readOnly, name: 'Locked', value: 'x', rect: [10, 50, 200, 32] },
  { id: 3n, role: ROLE.button, flags: 0, name: 'Save', rect: [10, 90, 80, 32] },
  { id: 4n, role: ROLE.textField, flags: CTRL_OVERLAY, name: 'Modal', rect: [10, 130, 200, 32] },
]
const coarseRe = /@media\s*\(pointer:\s*coarse\)\s*\{\s*:is\(#access,\s*#access-overlay\)\s*input\s*\{\s*font-size:\s*(\d+)px;?\s*\}\s*\}/
const makeVv = (height = 800, offsetTop = 0, scale = 1) => makeTarget({ offsetLeft: 0, offsetTop, width: 390, height, scale })
let passed = 0

// 1. CSS & HTML: >=16px on coarse pointers, desktop 13px kept, scoped overscroll, safe-area, strict CSP.
{
  const { doc } = makeMockDom(), prev = globalThis.document
  globalThis.document = doc
  try {
    const release = ensureHostStyle(), css = doc.getElementById('blood-ui-host-style').textContent
    assert.match(css, /font:\s*13px system-ui/)
    assert.ok(Number(css.match(coarseRe)?.[1]) >= 16)
    assert.match(css, /#surface\[data-capture-scroll="true"\]\s*\{\s*overscroll-behavior:\s*contain;\s*\}/)
    assert.doesNotMatch(css, /#surface\s*\{[^}]*overscroll-behavior/)
    release()
  } finally { if (prev === undefined) delete globalThis.document; else globalThis.document = prev }

  const html = await readFile(new URL('../../../../tools/ui-preview/index.html', import.meta.url), 'utf8')
  assert.match(html, /<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">/)
  for (const side of ['top', 'right', 'bottom', 'left']) assert.ok(html.includes(`env(safe-area-inset-${side},0px)`))
  assert.match(html, /overscroll-behavior:contain/)
  assert.ok(Number(html.match(coarseRe)?.[1]) >= 16)
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/i)
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i)
  passed++
}

// 2. Absent visualViewport is a no-op; start({ captureScroll: true }) syncs and cleans up data-capture-scroll.
await withHostEnv({ controls, startOpts: { captureScroll: true } }, async ({ surface, stop }) => {
  assert.equal(surface.style.writes.length, 0)
  assert.equal(surface.listeners.get('focusin')?.size ?? 0, 0)
  assert.equal(surface.getAttribute('data-capture-scroll'), 'true')
  stop()
  assert.equal(surface.getAttribute('data-capture-scroll'), null)
  passed++
})

// 3. Keyboard inset tracks resize/scroll, deduplicates writes, ignores pinch-zoom, avoids redundant EV.resize, cleans up.
{
  const vv = makeVv()
  await withHostEnv({ visualViewport: vv, controls }, async ({ surface, fake, stop }) => {
    const resizes = () => fake.steps.filter(s => s.kind === EV.resize).length
    const inset = () => surface.style.getPropertyValue('--blood-ui-keyboard-inset')
    assert.equal(vv.listeners.get('resize')?.size, 1)
    assert.equal(vv.listeners.get('scroll')?.size, 1)
    assert.equal(surface.listeners.get('focusin')?.size, 1)
    assert.equal(surface.style.writes.length, 0)
    const r0 = resizes()

    vv.height = 500; vv.emit('resize')
    assert.equal(inset(), '300px'); assert.equal(surface.style.writes.length, 1); assert.equal(resizes(), r0)
    vv.emit('resize')
    assert.equal(surface.style.writes.length, 1)

    vv.offsetTop = 80; vv.emit('scroll')
    assert.equal(inset(), '220px'); assert.equal(surface.style.writes.length, 2)

    vv.scale = 1.5; vv.height = 300; vv.offsetTop = 0; vv.emit('resize')
    assert.equal(inset(), '0px'); assert.equal(surface.style.writes.length, 3)

    vv.scale = 1; vv.height = 800; globalThis.devicePixelRatio = 2; vv.emit('resize')
    assert.equal(resizes(), r0 + 1); assert.equal(surface.style.writes.length, 3)

    vv.height = 520; vv.emit('resize')
    assert.equal(inset(), '280px')
    stop()
    assert.equal(vv.listeners.get('resize')?.size ?? 0, 0)
    assert.equal(vv.listeners.get('scroll')?.size ?? 0, 0)
    assert.equal(surface.listeners.get('focusin')?.size ?? 0, 0)
    assert.equal(inset(), '')
  })
  passed++
}

// 4. Reveal only occluded focused editable inputs in #surface on resize/focusin; ignore manual vv scroll,
// unfocused/external/button/readOnly/parked/pinch-zoomed states, and re-entrant or duplicate events.
{
  const vv = makeVv()
  await withHostEnv({ visualViewport: vv, controls }, async ({ doc, surface, access, outsideInput }) => {
    const [input, readOnlyInput, button] = access.children
    const overlayInput = doc.getElementById('access-overlay').children[0]
    const nearest = { block: 'nearest', inline: 'nearest' }

    input._rect = rectAt(600); vv.height = 500; vv.emit('resize')
    assert.equal(input.scrollCalls.length, 0)
    for (const el of [outsideInput, button, readOnlyInput]) {
      el._rect = rectAt(600); el.focus(); vv.emit('resize'); assert.equal(el.scrollCalls.length, 0)
    }

    // Closed keyboard preserves preventScroll on focus; visible input is untouched on open.
    vv.height = 800; vv.emit('resize')
    input._rect = rectAt(900); input.focus(); assert.equal(input.scrollCalls.length, 0)
    input._rect = rectAt(100); vv.height = 500; vv.emit('resize'); assert.equal(input.scrollCalls.length, 0)

    // Occluded below bottom on resize (with re-entrant vv resize changing geometry).
    input._rect = rectAt(600)
    input._onScrollIntoView = () => { vv.height = 490; vv.emit('resize') }
    vv.emit('resize')
    assert.deepEqual(input.scrollCalls, [nearest])
    input._onScrollIntoView = null

    // Duplicate occluded geometry on resize does not loop.
    vv.height = 500; vv.offsetTop = 0; vv.emit('resize')
    assert.equal(input.scrollCalls.length, 1)

    // Manual vv scroll updates inset without snapping the user back (unchanged or shifted offsetTop).
    input._rect = rectAt(620); vv.offsetLeft = 40; vv.emit('scroll')
    assert.equal(input.scrollCalls.length, 1)
    input._rect = rectAt(100); vv.offsetTop = 200; vv.emit('scroll')
    assert.equal(surface.style.getPropertyValue('--blood-ui-keyboard-inset'), '100px')
    assert.equal(input.scrollCalls.length, 1)

    // A subsequent vv resize reveals an input occluded above offsetTop.
    vv.emit('resize')
    assert.equal(input.scrollCalls.length, 2)

    // Pinch-zoom and parked offscreen inputs never scroll on resize.
    vv.scale = 2; vv.height = 300; vv.offsetTop = 250; vv.emit('resize'); assert.equal(input.scrollCalls.length, 2)
    vv.scale = 1; input.dataset.offscreen = '1'; input._rect = rectAt(-9999, 1)
    vv.offsetTop = 0; vv.emit('resize'); assert.equal(input.scrollCalls.length, 2)
    delete input.dataset.offscreen

    // Focusing an overlay input while the keyboard is already open reveals it immediately.
    overlayInput._rect = rectAt(560); overlayInput.focus()
    assert.deepEqual(overlayInput.scrollCalls, [nearest])
  })
  passed++
}

// 5. Keyboard already open at start() sets --blood-ui-keyboard-inset immediately.
await withHostEnv({ visualViewport: makeVv(480) }, async ({ surface }) => {
  assert.equal(surface.style.getPropertyValue('--blood-ui-keyboard-inset'), '320px')
  passed++
})

console.log(`mobile_viewport_test: ok (${passed} groups)`)
