// Regression tests for shared-module `openWindow`, refcounted `ensureLiveRegions`,
// and `start()` embedding options (`wasm`, `open`, `wheel`).
// Run directly with `bun pkg/ui/web/js/embed_test.js` (also imported by `replay.js`).
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { EV } from './abi.js'
import { isWasmSource, openWindow } from './window.js'
import { ensureLiveRegions, start } from './host.js'
import { emitEvent, makeFakeWasm, makeMockDom } from './test_fixtures.js'

const EMPTY_WASM = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00])
const IMPORT_WASM = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x04, 0x01, 0x60, 0x00, 0x00,
  0x02, 0x09, 0x01, 0x03, 0x65, 0x6e, 0x76, 0x01, 0x66, 0x00, 0x00,
])
const foreignModule = bytes => vm.runInNewContext(`new WebAssembly.Module(new Uint8Array([${bytes.join(',')}]))`)
const foreignBuffer = () => vm.runInNewContext('new ArrayBuffer(8)')
const foreignView = () => vm.runInNewContext('new Uint8Array(8)')

function makeDoc() {
  const { doc, root, makeEl } = makeMockDom()
  const head = makeEl('head')
  const body = makeEl('body')
  root.appendChild(head)
  root.appendChild(body)
  doc.head = head
  doc.body = body
  doc.documentElement = root
  doc.activeElement = body
  return { doc, body, makeEl }
}

function makeDemoWasm(overrides = {}) {
  const opens = []
  const closes = []
  const fake = makeFakeWasm({
    open_surface(w, h, r) { opens.push(['default', w, h, r]); return 1n },
    open_demo(id, w, h, r) { opens.push(['demo', id, w, h, r]); return 7n },
    close_surface(h) { closes.push(h); return 1 },
    ...overrides,
  })
  return { fake, opens, closes }
}

// 1. openWindow & isWasmSource handle same- and foreign-realm Modules/BufferSources, check
//    imports before instantiate, enforce synchronous handles, and format opts.open traps.
{
  const mod = new WebAssembly.Module(EMPTY_WASM)
  const fMod = foreignModule(EMPTY_WASM)
  const fBadMod = foreignModule(IMPORT_WASM)
  const fAb = foreignBuffer()
  const fU8 = foreignView()
  assert.equal(fMod instanceof WebAssembly.Module, false)
  assert.equal(fAb instanceof ArrayBuffer, false)
  assert.equal(isWasmSource(mod), true)
  assert.equal(isWasmSource(fMod), true)
  assert.equal(isWasmSource(fAb), true)
  assert.equal(isWasmSource(fU8), true)
  assert.equal(isWasmSource({}), false)
  assert.equal(isWasmSource('surface.wasm'), false)

  const origInst = WebAssembly.instantiate
  let instCalls = 0
  const seen = []
  const { fake, opens, closes } = makeDemoWasm()
  let activeExports = fake.exports
  WebAssembly.instantiate = async src => {
    instCalls++
    seen.push(src)
    return { exports: activeExports }
  }
  try {
    await assert.rejects(() => openWindow(mod, 100, 50, false, { open: 42 }), TypeError)
    await assert.rejects(() => openWindow(new WebAssembly.Module(IMPORT_WASM), 100, 50, false), /Unexpected imports/)
    await assert.rejects(() => openWindow(fBadMod, 100, 50, false), /Unexpected imports/)
    assert.equal(instCalls, 0)

    const win = await openWindow(fMod, 240, 80, true, {
      open: (e, w, h, r) => e.open_demo(3, w, h, r),
    })
    assert.equal(instCalls, 1)
    assert.equal(seen[0], fMod)
    assert.deepEqual(opens, [['demo', 3, 240, 80, 1]])
    win.step(1)
    assert.equal(fake.calls.steps[0].handle, 7n)
    win.close()
    assert.deepEqual(closes, [7n])

    // 0n, non-safe-integer, and async (incl. rejecting) openers reject without unhandled rejections.
    await assert.rejects(() => openWindow(mod, 100, 50, false, { open: () => 0n }), /Failed to open window/)
    for (const bad of [async () => 1n, async () => { throw Error('late') }, () => 1.5, () => Infinity]) {
      await assert.rejects(() => openWindow(mod, 100, 50, false, { open: bad }), TypeError)
    }
    await new Promise(r => setImmediate(r))

    // RuntimeError from opts.open runs through callExport and decodes __blood_last_trap_ptr.
    const trapFake = makeFakeWasm({
      __blood_last_trap_ptr() { return 64 },
      open_demo() {
        const dv = new DataView(trapFake.memory.buffer)
        const name = new TextEncoder().encode('open_demo')
        new Uint8Array(trapFake.memory.buffer, 128, name.length).set(name)
        dv.setUint32(64, 6, true)
        dv.setUint32(68, 19, true)
        dv.setUint32(72, 128, true)
        dv.setUint32(76, name.length, true)
        throw new WebAssembly.RuntimeError('unreachable')
      },
    })
    activeExports = trapFake.exports
    await assert.rejects(
      () => openWindow(mod, 100, 50, false, { open: e => e.open_demo() }),
      /Blood Wasm trap kind=6 expr=19 in open_demo/,
    )
  } finally {
    WebAssembly.instantiate = origInst
  }
}

// 2. ensureLiveRegions anchors in surface.ownerDocument.body (surviving wrapper removal),
//    keys by ownerDocument (not ambient global document), is refcounted/idempotent, spares
//    host-owned and host-replaced nodes, and rolls back on partial mount failure.
{
  const origDoc = globalThis.document
  const { doc, body, makeEl } = makeDoc()
  const w1 = makeEl('div'); const s1 = makeEl('div'); w1.appendChild(s1); body.appendChild(w1)
  const w2 = makeEl('div'); const s2 = makeEl('div'); w2.appendChild(s2); body.appendChild(w2)
  globalThis.document = doc
  try {
    const r1 = ensureLiveRegions(s1)
    const r2 = ensureLiveRegions(s2)
    assert.equal(r1.polite, r2.polite)
    assert.equal(r1.assertive, r2.assertive)
    assert.equal(r1.polite.parentNode, body)
    assert.equal(r1.assertive.parentNode, body)

    // Releasing r1 (twice) and removing s1's wrapper leaves shared regions connected for s2.
    r1.release()
    r1.release()
    w1.remove()
    assert.equal(r2.polite.isConnected, true)
    assert.equal(r2.assertive.isConnected, true)
    assert.equal(doc.getElementById('blood-ui-live-polite'), r2.polite)
    assert.equal(doc.getElementById('blood-ui-live-assertive'), r2.assertive)

    // A surface from another document mounts into its own ownerDocument, not ambient document.
    const frame = makeDoc()
    const fs = frame.makeEl('div'); frame.body.appendChild(fs)
    const rf = ensureLiveRegions(fs)
    assert.notEqual(rf.polite, r2.polite)
    assert.equal(rf.polite.parentNode, frame.body)
    assert.equal(frame.doc.getElementById('blood-ui-live-polite'), rf.polite)
    rf.release()
    assert.equal(frame.doc.getElementById('blood-ui-live-polite'), null)
    assert.equal(doc.getElementById('blood-ui-live-polite'), r2.polite)

    // Release tolerates unset global document.
    globalThis.document = undefined
    r2.release()
    assert.equal(doc.getElementById('blood-ui-live-polite'), null)
    assert.equal(doc.getElementById('blood-ui-live-assertive'), null)

    // Host-owned polite region stays after release; owned assertive region is removed.
    globalThis.document = doc
    const hostPolite = makeEl('div', 'blood-ui-live-polite')
    body.appendChild(hostPolite)
    const r3 = ensureLiveRegions(s2)
    assert.equal(r3.polite, hostPolite)
    r3.release()
    assert.equal(doc.getElementById('blood-ui-live-polite'), hostPolite)
    assert.equal(doc.getElementById('blood-ui-live-assertive'), null)
    hostPolite.remove()

    // Host replacing an owned node before a second mount clears ownership of the replacement.
    const r4 = ensureLiveRegions(s2)
    r4.polite.remove()
    const replacement = makeEl('div', 'blood-ui-live-polite')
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
    assert.throws(() => ensureLiveRegions(s2), /create failed/)
    doc.createElement = origCreate
    assert.equal(doc.getElementById('blood-ui-live-polite'), null)
    ensureLiveRegions(s2).release()
    assert.equal(doc.getElementById('blood-ui-live-polite'), null)
  } finally {
    globalThis.document = origDoc
  }
}

// 3. start() validates options before mutating DOM, forwards wasm (incl. foreign-realm Module,
//    foreign-realm ArrayBuffer, and URL string) and open, and honors wheel modes & data-wheel.
{
  const mod = new WebAssembly.Module(EMPTY_WASM)
  const fMod = foreignModule(EMPTY_WASM)
  const fAb = foreignBuffer()
  const keys = ['document', 'window', 'navigator', 'fetch', 'matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver', 'devicePixelRatio']
  const saved = Object.fromEntries(keys.map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  const origInst = WebAssembly.instantiate
  const setG = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true })

  function mountSurface(dataset = {}) {
    const { doc, body, makeEl } = makeDoc()
    const surface = makeEl('div', 'surface')
    surface.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 120 })
    Object.assign(surface.dataset, dataset)
    const access = makeEl('div', 'access')
    const btn = makeEl('button')
    access.appendChild(btn)
    surface.appendChild(makeEl('canvas', 'back'))
    surface.appendChild(makeEl('canvas', 'labels'))
    surface.appendChild(access)
    body.appendChild(surface)
    return { doc, body, makeEl, surface, btn }
  }

  async function withHost(dataset, opts, fn) {
    const env = mountSurface(dataset)
    const fetches = []
    const demo = makeDemoWasm()
    setG('document', env.doc)
    setG('window', env.makeEl('window'))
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
      src === mod || src === fMod
        ? { exports: demo.fake.exports }
        : { module: mod, instance: { exports: demo.fake.exports } }
    )
    const stop = await start(opts)
    try {
      await fn({ ...env, fetches, ...demo })
    } finally {
      stop()
    }
  }

  try {
    const { doc } = mountSurface()
    setG('document', doc)
    await assert.rejects(() => start({ wheel: 'bogus' }), RangeError)
    await assert.rejects(() => start({ open: 'nope' }), TypeError)
    await assert.rejects(() => start({ wasm: 123 }), TypeError)
    assert.equal(doc.getElementById('overlay'), null)
    assert.equal(doc.getElementById('blood-ui-live-polite'), null)

    // Foreign-realm Module skips fetch; opts.open receives exports; wheel: 'none' omits listener.
    await withHost({}, { wasm: fMod, open: (e, w, h, r) => e.open_demo(9, w, h, r), wheel: 'none' }, ({ surface, fetches, opens }) => {
      assert.deepEqual(fetches, [])
      assert.deepEqual(opens, [['demo', 9, 200, 120, 0]])
      assert.equal(surface.listeners.get('wheel')?.size ?? 0, 0)
    })

    // Foreign-realm ArrayBuffer skips fetch; URL object and string fetch their target; data-wheel works.
    await withHost({ wheel: 'none' }, { wasm: fAb }, ({ surface, fetches }) => {
      assert.deepEqual(fetches, [])
      assert.equal(surface.listeners.get('wheel')?.size ?? 0, 0)
    })
    for (const [wasm, want] of [
      ['custom/demo.wasm', 'custom/demo.wasm'],
      [new URL('https://example.invalid/demo.wasm'), 'https://example.invalid/demo.wasm'],
    ]) {
      await withHost({ wheel: 'none' }, { wasm }, ({ surface, fetches }) => {
        assert.deepEqual(fetches, [want])
        assert.equal(surface.listeners.get('wheel')?.size ?? 0, 0)
      })
    }

    // wheel: 'focused' ignores wheel while unfocused and dispatches when focus is inside.
    await withHost({}, { wasm: mod, wheel: 'focused', captureScroll: true }, ({ doc, body, surface, btn, fake }) => {
      assert.equal(surface.listeners.get('wheel')?.size ?? 0, 1)
      const scrolls = () => fake.calls.steps.filter(s => s.kind === EV.scroll).length
      const mkEvt = () => ({ clientX: 10, clientY: 10, deltaX: 0, deltaY: 20, deltaMode: 0, defaultPrevented: false, prevented: false, preventDefault() { this.prevented = true } })
      doc.activeElement = body
      const e1 = mkEvt(); emitEvent(surface, 'wheel', e1)
      assert.equal(scrolls(), 0)
      assert.equal(e1.prevented, false)
      doc.activeElement = btn
      const e2 = mkEvt(); emitEvent(surface, 'wheel', e2)
      assert.equal(scrolls(), 1)
      assert.equal(e2.prevented, true)
    })

    // opts.wheel: 'auto' overrides data-wheel="none" and dispatches when focus is on body.
    await withHost({ wheel: 'none' }, { wasm: mod, wheel: 'auto' }, ({ doc, body, surface, fake }) => {
      doc.activeElement = body
      emitEvent(surface, 'wheel', { clientX: 10, clientY: 10, deltaX: 0, deltaY: 20, deltaMode: 0, defaultPrevented: false, preventDefault() {} })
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
