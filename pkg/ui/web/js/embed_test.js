// Regression tests for shared-module `openWindow`, refcounted `ensureLiveRegions`,
// and `start()` embedding options (`wasm`, `open`, `wheel`).
// Run directly with `bun pkg/ui/web/js/embed_test.js` (also imported by `replay.js`).
import assert from 'node:assert/strict'
import { ABI_VERSION, EV, HEADER } from './abi.js'
import { openWindow } from './window.js'
import { ensureLiveRegions, start } from './host.js'

// Minimal valid zero-import Wasm module: magic + version 1.
const EMPTY_WASM = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00])

// Minimal valid Wasm module declaring one function import `env.f : () -> ()`.
const IMPORT_WASM = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x04, 0x01, 0x60, 0x00, 0x00,
  0x02, 0x09, 0x01, 0x03, 0x65, 0x6e, 0x76, 0x01, 0x66, 0x00, 0x00,
])

function makeExports(overrides = {}) {
  const memory = new WebAssembly.Memory({ initial: 2 })
  let bump = 256
  const calls = { opens: [], closes: [], steps: [] }
  const exports = {
    memory,
    open_surface(w, h, r) { calls.opens.push(['default', w, h, r]); return 1n },
    open_demo(id, w, h, r) { calls.opens.push(['demo', id, w, h, r]); return 7n },
    close_surface(h) { calls.closes.push(h); return 1 },
    blood_alloc(n) { const p = bump; bump += (n + 15) & ~15; return p },
    blood_free() {},
    step_surface(h, _now, kind, _mods, a, b, hdrPtr) {
      calls.steps.push({ h, kind, a, b })
      const dv = new DataView(memory.buffer, hdrPtr, 128)
      for (let i = 0; i < 128; i += 4) dv.setUint32(i, 0, true)
      dv.setUint32(HEADER.abi, ABI_VERSION, true)
      return 1
    },
    ...overrides,
  }
  return { exports, calls }
}

function makeFakeDoc() {
  const byId = new Map()
  const makeCtx = () => new Proxy({}, { get: () => () => {} })
  const makeEl = (tag) => {
    const attrs = new Map()
    const classes = new Set()
    const listeners = new Map()
    let idVal = ''
    const el = {
      tagName: tag.toUpperCase(),
      style: {},
      dataset: {},
      children: [],
      parentNode: null,
      isConnected: false,
      clientWidth: 320,
      clientHeight: 120,
      width: 320,
      height: 120,
      get id() { return idVal },
      set id(v) {
        if (idVal && byId.get(idVal) === el) byId.delete(idVal)
        idVal = String(v)
        if (idVal && el.isConnected) byId.set(idVal, el)
      },
      classList: {
        add: c => classes.add(c),
        remove: c => classes.delete(c),
        contains: c => classes.has(c),
        toggle: (c, force) => {
          const on = force === undefined ? !classes.has(c) : !!force
          if (on) classes.add(c); else classes.delete(c)
          return on
        },
      },
      getAttribute: k => (attrs.has(k) ? attrs.get(k) : null),
      setAttribute: (k, v) => attrs.set(k, String(v)),
      removeAttribute: k => attrs.delete(k),
      getContext: () => makeCtx(),
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 120 }),
      contains(node) {
        for (let cur = node; cur; cur = cur.parentNode) if (cur === el) return true
        return false
      },
      insertBefore(node, ref) {
        if (node.parentNode) node.remove()
        const idx = ref ? el.children.indexOf(ref) : -1
        if (idx >= 0) el.children.splice(idx, 0, node)
        else el.children.push(node)
        node.parentNode = el
        node.isConnected = true
        if (node.id) byId.set(node.id, node)
        return node
      },
      appendChild(node) { return el.insertBefore(node, null) },
      cloneNode() {
        const c = makeEl(tag)
        if (idVal) c.id = idVal
        for (const [k, v] of attrs) c.setAttribute(k, v)
        return c
      },
      replaceWith(next) {
        if (!el.parentNode) return
        const p = el.parentNode
        const idx = p.children.indexOf(el)
        el.remove()
        p.insertBefore(next, p.children[idx] ?? null)
      },
      focus() { doc.activeElement = el },
      blur() { if (doc.activeElement === el) doc.activeElement = body },
      get nextSibling() {
        if (!el.parentNode) return null
        const idx = el.parentNode.children.indexOf(el)
        return idx >= 0 ? (el.parentNode.children[idx + 1] ?? null) : null
      },
      get firstChild() { return el.children[0] ?? null },
      querySelectorAll(sel) {
        const want = sel.toUpperCase()
        const out = []
        const walk = n => { for (const ch of n.children) { if (ch.tagName === want) out.push(ch); walk(ch) } }
        walk(el)
        return out
      },
      setPointerCapture() {},
      releasePointerCapture() {},
      hasPointerCapture() { return false },
      matches() { return false },
      remove() {
        if (el.parentNode) {
          const idx = el.parentNode.children.indexOf(el)
          if (idx >= 0) el.parentNode.children.splice(idx, 1)
          el.parentNode = null
        }
        el.isConnected = false
        if (idVal && byId.get(idVal) === el) byId.delete(idVal)
      },
      addEventListener(type, fn, opts) {
        const list = listeners.get(type) ?? []
        list.push({ fn, opts })
        listeners.set(type, list)
      },
      removeEventListener(type, fn) {
        const list = listeners.get(type)
        if (list) listeners.set(type, list.filter(x => x.fn !== fn))
      },
      listeners,
      emit(type, evt) {
        for (const { fn } of [...(listeners.get(type) ?? [])]) fn(evt)
      },
    }
    return el
  }
  const head = makeEl('head'); head.isConnected = true
  const body = makeEl('body'); body.isConnected = true
  const doc = {
    head,
    body,
    documentElement: body,
    activeElement: body,
    createElement: makeEl,
    getElementById: id => byId.get(id) ?? null,
  }
  return { doc, body, makeEl }
}

// 1. openWindow accepts a precompiled WebAssembly.Module, checks imports before instantiate,
//    and invokes opts.open inside callExport (and rejects non-function opts.open).
{
  const mod = new WebAssembly.Module(EMPTY_WASM)
  const badMod = new WebAssembly.Module(IMPORT_WASM)
  const origInst = WebAssembly.instantiate
  let instCalls = 0
  const seen = []
  const fake = makeExports()
  WebAssembly.instantiate = async (src, imports) => {
    instCalls++
    seen.push([src, imports])
    return { exports: fake.exports }
  }
  try {
    await assert.rejects(() => openWindow(mod, 100, 50, false, { open: 42 }), TypeError)
    assert.equal(instCalls, 0)

    await assert.rejects(() => openWindow(badMod, 100, 50, false), /Unexpected imports/)
    assert.equal(instCalls, 0)

    const win = await openWindow(mod, 240, 80, true, {
      open: (e, w, h, r) => e.open_demo(3, w, h, r),
    })
    assert.equal(instCalls, 1)
    assert.equal(seen[0][0], mod)
    assert.deepEqual(fake.calls.opens, [['demo', 3, 240, 80, 1]])
    win.step(1)
    assert.equal(fake.calls.steps[0].h, 7n)
    win.close()
    assert.deepEqual(fake.calls.closes, [7n])

    // Custom opts.open returning 0n rejects cleanly; throwing RuntimeError formats trap.
    await assert.rejects(
      () => openWindow(mod, 100, 50, false, { open: () => 0n }),
      /Failed to open window/,
    )
    const trap = new WebAssembly.RuntimeError('boom')
    await assert.rejects(
      () => openWindow(mod, 100, 50, false, { open: () => { throw trap } }),
      /boom/,
    )
  } finally {
    WebAssembly.instantiate = origInst
  }
}

// 2. ensureLiveRegions is refcounted per document, idempotent on release, spares host-owned
//    and host-replaced nodes, and rolls back on partial mount failure.
{
  const origDoc = globalThis.document
  const { doc, body, makeEl } = makeFakeDoc()
  const s1 = makeEl('div'); const s2 = makeEl('div')
  body.appendChild(s1); body.appendChild(s2)
  globalThis.document = doc
  try {
    const r1 = ensureLiveRegions(s1)
    const r2 = ensureLiveRegions(s2)
    assert.equal(r1.polite, r2.polite)
    assert.equal(r1.assertive, r2.assertive)
    r1.release()
    r1.release() // idempotent: must not drop r2's ref
    assert.equal(doc.getElementById('blood-ui-live-polite'), r1.polite)
    assert.equal(doc.getElementById('blood-ui-live-assertive'), r1.assertive)
    // Release tolerates unset global document.
    globalThis.document = undefined
    r2.release()
    assert.equal(doc.getElementById('blood-ui-live-polite'), null)
    assert.equal(doc.getElementById('blood-ui-live-assertive'), null)

    // Host-owned polite region stays after release; owned assertive region is removed.
    globalThis.document = doc
    const hostPolite = makeEl('div'); hostPolite.id = 'blood-ui-live-polite'
    body.appendChild(hostPolite)
    const r3 = ensureLiveRegions(s1)
    assert.equal(r3.polite, hostPolite)
    r3.release()
    assert.equal(doc.getElementById('blood-ui-live-polite'), hostPolite)
    assert.equal(doc.getElementById('blood-ui-live-assertive'), null)
    hostPolite.remove()

    // Host replacing an owned node before a second mount clears ownership of the replacement.
    const r4 = ensureLiveRegions(s1)
    r4.polite.remove()
    const replacement = makeEl('div'); replacement.id = 'blood-ui-live-polite'
    body.appendChild(replacement)
    const r5 = ensureLiveRegions(s2)
    r4.release(); r5.release()
    assert.equal(doc.getElementById('blood-ui-live-polite'), replacement)
    assert.equal(doc.getElementById('blood-ui-live-assertive'), null)
    replacement.remove()

    // Partial failure on second region removes the first created node and leaves no stale ref.
    const origCreate = doc.createElement
    let n = 0
    doc.createElement = tag => {
      if (++n === 2) throw Error('create failed')
      return origCreate(tag)
    }
    assert.throws(() => ensureLiveRegions(s1), /create failed/)
    doc.createElement = origCreate
    assert.equal(doc.getElementById('blood-ui-live-polite'), null)
    const r6 = ensureLiveRegions(s1)
    r6.release()
    assert.equal(doc.getElementById('blood-ui-live-polite'), null)
  } finally {
    globalThis.document = origDoc
  }
}

// 3. start() validates options before mutating DOM, forwards wasm (Module/URL) and open,
//    and honors wheel modes ('none', 'focused', 'auto') and data-wheel.
{
  const mod = new WebAssembly.Module(EMPTY_WASM)
  const keys = ['document', 'window', 'navigator', 'fetch', 'matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver', 'devicePixelRatio']
  const saved = Object.fromEntries(keys.map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  const origInst = WebAssembly.instantiate
  const setG = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true })

  async function withHost(dataset, opts, fn) {
    const { doc, body, makeEl } = makeFakeDoc()
    const surface = makeEl('div'); surface.id = 'surface'
    Object.assign(surface.dataset, dataset)
    const back = makeEl('canvas'); back.id = 'back'
    const labels = makeEl('canvas'); labels.id = 'labels'
    const access = makeEl('div'); access.id = 'access'
    const btn = makeEl('button'); access.appendChild(btn)
    surface.appendChild(back); surface.appendChild(labels); surface.appendChild(access)
    body.appendChild(surface)
    const win = makeEl('window')
    const fetches = []
    const fake = makeExports()
    setG('document', doc)
    setG('window', win)
    setG('navigator', {})
    setG('devicePixelRatio', 1)
    setG('matchMedia', () => ({ matches: false }))
    setG('requestAnimationFrame', () => 1)
    setG('cancelAnimationFrame', () => {})
    setG('ResizeObserver', class { observe() {} disconnect() {} })
    setG('fetch', async url => {
      fetches.push(String(url))
      return { ok: true, arrayBuffer: async () => EMPTY_WASM.buffer.slice(0) }
    })
    WebAssembly.instantiate = async src => (
      src instanceof WebAssembly.Module
        ? { exports: fake.exports }
        : { module: mod, instance: { exports: fake.exports } }
    )
    const stop = await start(opts)
    try {
      await fn({ doc, body, surface, btn, fetches, fake })
    } finally {
      stop()
    }
  }

  try {
    // Invalid opts reject before creating overlays or live regions.
    const { doc, body, makeEl } = makeFakeDoc()
    const surface = makeEl('div'); surface.id = 'surface'
    for (const [tag, id] of [['canvas', 'back'], ['canvas', 'labels'], ['div', 'access']]) {
      const n = makeEl(tag); n.id = id; surface.appendChild(n)
    }
    body.appendChild(surface)
    setG('document', doc)
    await assert.rejects(() => start({ wheel: 'bogus' }), RangeError)
    await assert.rejects(() => start({ open: 'nope' }), TypeError)
    await assert.rejects(() => start({ wasm: 123 }), TypeError)
    assert.equal(doc.getElementById('overlay'), null)
    assert.equal(doc.getElementById('blood-ui-live-polite'), null)

    // Precompiled Module skips fetch; opts.open receives exports; wheel: 'none' omits listener.
    await withHost({}, { wasm: mod, open: (e, w, h, r) => e.open_demo(9, w, h, r), wheel: 'none' }, ({ surface, fetches, fake }) => {
      assert.deepEqual(fetches, [])
      assert.deepEqual(fake.calls.opens, [['demo', 9, 320, 120, 0]])
      assert.equal((surface.listeners.get('wheel') ?? []).length, 0)
    })

    // data-wheel="none" omits listener; custom URL string fetches that URL.
    await withHost({ wheel: 'none' }, { wasm: 'custom/demo.wasm' }, ({ surface, fetches }) => {
      assert.deepEqual(fetches, ['custom/demo.wasm'])
      assert.equal((surface.listeners.get('wheel') ?? []).length, 0)
    })

    // wheel: 'focused' ignores wheel while focus is outside and dispatches when focused inside.
    await withHost({}, { wasm: mod, wheel: 'focused', captureScroll: true }, ({ doc, body, surface, btn, fake }) => {
      assert.equal((surface.listeners.get('wheel') ?? []).length, 1)
      const scrollCount = () => fake.calls.steps.filter(s => s.kind === EV.scroll).length
      const wheelEvt = () => ({ clientX: 10, clientY: 10, deltaX: 0, deltaY: 20, deltaMode: 0, defaultPrevented: false, prevented: false, preventDefault() { this.prevented = true } })
      doc.activeElement = body
      const e1 = wheelEvt(); surface.emit('wheel', e1)
      assert.equal(scrollCount(), 0)
      assert.equal(e1.prevented, false)
      doc.activeElement = btn
      const e2 = wheelEvt(); surface.emit('wheel', e2)
      assert.equal(scrollCount(), 1)
      assert.equal(e2.prevented, true)
    })

    // Default wheel: 'auto' dispatches even when focus is on body (and opts.wheel overrides data-wheel).
    await withHost({ wheel: 'none' }, { wasm: mod, wheel: 'auto' }, ({ doc, body, surface, fake }) => {
      doc.activeElement = body
      const e = { clientX: 10, clientY: 10, deltaX: 0, deltaY: 20, deltaMode: 0, defaultPrevented: false, preventDefault() {} }
      surface.emit('wheel', e)
      assert.equal(fake.calls.steps.filter(s => s.kind === EV.scroll).length, 1)
    })
  } finally {
    WebAssembly.instantiate = origInst
    for (const k of keys) {
      if (saved[k]) Object.defineProperty(globalThis, k, saved[k])
      else delete globalThis[k]
    }
  }
}

console.log('embed_test: ok (3 groups)')
