// Regression tests for shared-module `openWindow`, refcounted `ensureLiveRegions`,
// `start()` embedding options (`wasm`, `open`, `wheel`), and `renderer()` options (`backend`, `wgslUrl`, `device`).
// Run directly with `bun pkg/ui/web/js/embed_test.js` (also imported by `replay.js`).
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { EV } from './abi.js'
import { isWasmSource, openWindow } from './window.js'
import { ensureLiveRegions, start } from './host.js'
import { isUrlObject, normalizeRendererOptions, renderer } from './render.js'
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

function makeDoc(opts) {
  const { doc, root, makeEl } = makeMockDom(opts)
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

function mountSurface(dataset = {}, docOpts) {
  const { doc, body, makeEl } = makeDoc(docOpts)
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

function installHostEnv(setG, dataset = {}, { docOpts, instantiate } = {}) {
  const env = mountSurface(dataset, docOpts)
  const demo = makeDemoWasm()
  setG('document', env.doc)
  setG('window', env.makeEl('window'))
  setG('devicePixelRatio', 1)
  setG('matchMedia', () => ({ matches: false }))
  setG('requestAnimationFrame', () => 1)
  setG('cancelAnimationFrame', () => {})
  setG('ResizeObserver', class { observe() {} disconnect() {} })
  WebAssembly.instantiate = instantiate
    ? src => instantiate(src, demo)
    : async () => ({ exports: demo.fake.exports })
  return { ...env, ...demo }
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

  async function withHost(dataset, opts, fn) {
    const fetches = []
    const env = installHostEnv(setG, dataset, {
      instantiate: async (src, demo) => (
        src === mod || src === fMod
          ? { exports: demo.fake.exports }
          : { module: mod, instance: { exports: demo.fake.exports } }
      ),
    })
    setG('navigator', {})
    setG('fetch', async url => {
      fetches.push(String(url))
      return { ok: true, arrayBuffer: async () => EMPTY_WASM.buffer.slice(0) }
    })
    const stop = await start(opts)
    try {
      await fn({ ...env, fetches })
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

// 4. renderer() and start() validate and honor `backend`, `wgslUrl`, and borrowed `device`.
{
  const keys = ['document', 'window', 'navigator', 'fetch', 'GPUBufferUsage', 'matchMedia', 'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver', 'devicePixelRatio']
  const saved = Object.fromEntries(keys.map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  const origWarn = console.warn
  const origInst = WebAssembly.instantiate
  const setG = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true })

  function makeMockDevice({ failBindGroup = false } = {}) {
    const state = {
      destroyed: 0, buffersCreated: 0, buffersDestroyed: 0,
      lostThenCalls: 0, lostReactions: [], resolveLost: null,
    }
    const lostPromise = new Promise(r => { state.resolveLost = r })
    const device = {
      createShaderModule() { return {} },
      async createRenderPipelineAsync() { return { getBindGroupLayout() { return {} } } },
      createBuffer() {
        state.buffersCreated++
        let freed = false
        return { destroy() { if (!freed) { freed = true; state.buffersDestroyed++ } } }
      },
      createBindGroup() {
        if (failBindGroup) throw Error('bind group failed')
        return {}
      },
      queue: { writeBuffer() {}, submit() {} },
      destroy() { state.destroyed++ },
      lost: {
        then(onFulfilled, onRejected) {
          state.lostThenCalls++
          const p = lostPromise.then(onFulfilled, onRejected)
          state.lostReactions.push(p)
          return p
        },
      },
    }
    return { device, state }
  }

  function makeCanvas({ webgpu = true, onUnconfigure = () => {}, onConfigure = () => {} } = {}) {
    const ctx2d = { setTransform() {}, clearRect() {}, save() {}, restore() {} }
    const node = {
      width: 100,
      height: 100,
      cloneNode() { return makeCanvas({ webgpu: false }) },
      replaceWith() {},
      getContext(kind) {
        if (kind === '2d') return ctx2d
        if (kind === 'webgpu' && webgpu) {
          return {
            configure() { onConfigure() },
            unconfigure() { onUnconfigure() },
            getCurrentTexture() { return { createView() { return {} } } },
          }
        }
        return null
      },
    }
    return node
  }

  const flushMicrotasks = async () => { await Promise.resolve(); await Promise.resolve() }

  try {
    setG('GPUBufferUsage', { UNIFORM: 1, STORAGE: 2, COPY_DST: 4 })
    let adapterCalls = 0
    let fetches = []
    let warns = []
    let owned = null
    console.warn = (...args) => { warns.push(args.join(' ')) }
    setG('fetch', async url => {
      fetches.push(String(url))
      return { ok: true, async text() { return '' }, async arrayBuffer() { return EMPTY_WASM.buffer.slice(0) } }
    })
    const installGpu = () => setG('navigator', {
      gpu: {
        async requestAdapter() {
          adapterCalls++
          return { async requestDevice() { owned = makeMockDevice(); return owned.device } }
        },
        getPreferredCanvasFormat() { return 'bgra8unorm' },
      },
    })
    const reset = () => { adapterCalls = 0; fetches = []; warns = []; owned = null; installGpu() }

    // 4a. Validation rejects before entering WebGPU fallback try.
    reset()
    assert.equal(isUrlObject(new URL('https://example.test/ui.wgsl')), true)
    assert.equal(isUrlObject({ href: 'https://example.test/ui.wgsl' }), false)
    assert.deepEqual(normalizeRendererOptions(), { backend: 'auto', wgslUrl: undefined, device: undefined })
    for (const bad of ['webgpu', '', null, 123, Symbol('b')]) {
      await assert.rejects(() => renderer(makeCanvas(), () => {}, null, { backend: bad }), RangeError)
    }
    for (const bad of [null, 123, { href: 'https://example.test/a.wgsl' }]) {
      await assert.rejects(() => renderer(makeCanvas(), () => {}, null, { wgslUrl: bad }), TypeError)
    }
    for (const bad of [null, 'gpu', 42, () => {}]) {
      await assert.rejects(() => renderer(makeCanvas(), () => {}, null, { device: bad }), TypeError)
    }
    assert.equal(adapterCalls, 0)
    assert.equal(fetches.length, 0)
    assert.equal(warns.length, 0)

    // 4b. backend: 'canvas2d' skips WebGPU, wgslUrl fetch, and warnings, and ignores device.
    reset()
    const ignored = makeMockDevice()
    const [k2d, _d2d, stop2d] = await renderer(
      makeCanvas(), () => assert.fail('unexpected fail'), makeCanvas(),
      { backend: 'canvas2d', wgslUrl: 'https://example.test/hashed.wgsl', device: ignored.device },
    )
    assert.equal(k2d, 'Canvas 2D')
    stop2d()
    assert.equal(adapterCalls, 0)
    assert.equal(fetches.length, 0)
    assert.equal(warns.length, 0)
    assert.equal(ignored.state.buffersCreated, 0)
    assert.equal(ignored.state.destroyed, 0)

    // 4c. wgslUrl accepts string and URL, and defaults to sibling ui.wgsl.
    reset()
    const [, , stopStr] = await renderer(makeCanvas(), () => {}, null, { wgslUrl: '/assets/ui-abc.wgsl' })
    stopStr()
    assert.deepEqual(fetches, ['/assets/ui-abc.wgsl'])
    assert.equal(owned.state.destroyed, 1)

    reset()
    const urlObj = new URL('https://example.test/assets/ui-def.wgsl')
    const [, , stopUrl] = await renderer(makeCanvas(), () => {}, null, { wgslUrl: urlObj })
    stopUrl()
    assert.deepEqual(fetches, [urlObj.href])

    reset()
    const [, , stopDef] = await renderer(makeCanvas(), () => {}, null)
    stopDef()
    assert.equal(fetches.length, 1)
    assert.ok(fetches[0].endsWith('/ui.wgsl'))

    // 4d. Borrowed device is shared without requestAdapter, attaches one pending `lost.then`
    //     reaction across repeated mount/stop cycles, and is never destroyed on teardown.
    reset()
    const shared = makeMockDevice()
    let staleFails = 0
    for (let i = 0; i < 5; i++) {
      const [k, , stop] = await renderer(makeCanvas(), () => { staleFails++ }, null, { device: shared.device })
      assert.equal(k, 'WebGPU')
      stop()
    }
    assert.equal(shared.state.lostThenCalls, 1)
    assert.equal(shared.state.buffersCreated, 20)
    assert.equal(shared.state.buffersDestroyed, 20)
    let unconf1 = 0, unconf2 = 0, fail1 = 0, fail2 = 0, fail3 = 0
    let stop3 = () => {}
    const [ks1, , stop1] = await renderer(
      makeCanvas({ onUnconfigure: () => unconf1++ }), () => { fail1++ },
      makeCanvas({ onUnconfigure: () => unconf1++ }), { device: shared.device },
    )
    const [ks2, , stop2] = await renderer(
      makeCanvas({ onUnconfigure: () => unconf2++ }), () => { fail2++; stop3() },
      makeCanvas({ onUnconfigure: () => unconf2++ }), { device: shared.device },
    )
    const [, , s3] = await renderer(makeCanvas(), () => { fail3++ }, null, { device: shared.device })
    stop3 = s3
    assert.equal(ks1, 'WebGPU')
    assert.equal(ks2, 'WebGPU')
    assert.equal(adapterCalls, 0)
    assert.equal(shared.state.lostThenCalls, 1)
    assert.equal(shared.state.buffersCreated, 32)
    stop1()
    stop1()
    assert.equal(unconf1, 2)
    assert.equal(unconf2, 0)
    assert.equal(shared.state.buffersDestroyed, 24)
    assert.equal(shared.state.destroyed, 0)
    shared.state.resolveLost({ reason: 'unknown' })
    await flushMicrotasks()
    assert.equal(staleFails, 0)
    assert.equal(fail1, 0)
    assert.equal(fail2, 1)
    assert.equal(fail3, 0)
    stop2()
    assert.equal(unconf2, 2)
    assert.equal(shared.state.buffersDestroyed, 32)
    assert.equal(shared.state.destroyed, 0)

    // Mounting on an already-lost shared device still notifies the new subscriber;
    // a throwing subscriber does not suppress later active subscribers.
    let failAfter = 0
    const [, , stopAfter] = await renderer(makeCanvas(), () => { failAfter++ }, null, { device: shared.device })
    await flushMicrotasks()
    assert.equal(shared.state.lostThenCalls, 2)
    assert.equal(failAfter, 1)
    stopAfter()

    const errDev = makeMockDevice()
    let failB = 0
    const [, , stopA] = await renderer(makeCanvas(), () => { throw Error('sub A boom') }, null, { device: errDev.device })
    const [, , stopB] = await renderer(makeCanvas(), () => { failB++ }, null, { device: errDev.device })
    assert.equal(errDev.state.lostThenCalls, 1)
    const reaction = assert.rejects(errDev.state.lostReactions[0], /sub A boom/)
    errDev.state.resolveLost({ reason: 'unknown' })
    await reaction
    assert.equal(failB, 1)
    stopA()
    stopB()

    // When `globalThis.gc` is exposed (`node --expose-gc`), verify stopped
    // renderers' `fail` closures (including the first subscriber) are
    // collectable while the shared device's `lost` promise stays pending.
    if (typeof globalThis.gc === 'function') {
      class LostPayload {}
      const gcDev = makeMockDevice()
      const refs = []
      const mountAndStop = async () => {
        const payload = new LostPayload()
        refs.push(new WeakRef(payload))
        const [, , stop] = await renderer(makeCanvas(), () => payload, null, { device: gcDev.device })
        stop()
      }
      for (let i = 0; i < 5; i++) await mountAndStop()
      assert.equal(gcDev.state.lostThenCalls, 1)
      for (let i = 0; i < 3; i++) {
        await new Promise(r => setTimeout(r, 0))
        globalThis.gc()
      }
      assert.deepEqual(refs.map(r => r.deref()), [undefined, undefined, undefined, undefined, undefined])
    }

    // 4e. Missing navigator.gpu falls back to Canvas 2D without fetching or destroying device.
    reset()
    setG('navigator', {})
    const noGpuDev = makeMockDevice()
    const [kNoGpu, , stopNoGpu] = await renderer(makeCanvas(), () => {}, null, { device: noGpuDev.device })
    assert.equal(kNoGpu, 'Canvas 2D')
    stopNoGpu()
    assert.equal(fetches.length, 0)
    assert.equal(noGpuDev.state.destroyed, 0)

    // 4f. Overlay context failure cleans up configured back context & buffers; destroys device iff owned.
    reset()
    const fbDev = makeMockDevice()
    let fbUnconf = 0, fbFail = 0
    const [kFb] = await renderer(
      makeCanvas({ onUnconfigure: () => fbUnconf++ }), () => { fbFail++ },
      makeCanvas({ webgpu: false }), { device: fbDev.device },
    )
    assert.equal(kFb, 'Canvas 2D')
    assert.equal(fbUnconf, 1)
    assert.equal(fbDev.state.buffersCreated, 4)
    assert.equal(fbDev.state.buffersDestroyed, 4)
    assert.equal(fbDev.state.destroyed, 0)
    assert.equal(fbDev.state.lostThenCalls, 0)
    assert.equal(warns.length, 1)
    fbDev.state.resolveLost({ reason: 'unknown' })
    await flushMicrotasks()
    assert.equal(fbFail, 0)

    reset()
    let ownedUnconf = 0
    const [kOwnedFb] = await renderer(
      makeCanvas({ onUnconfigure: () => ownedUnconf++ }), () => {},
      makeCanvas({ webgpu: false }),
    )
    assert.equal(kOwnedFb, 'Canvas 2D')
    assert.equal(ownedUnconf, 1)
    assert.equal(owned.state.buffersDestroyed, 4)
    assert.equal(owned.state.destroyed, 1)

    // 4g. Partial shapePass failure destroys already-allocated buffers without destroying borrowed device.
    reset()
    const partDev = makeMockDevice({ failBindGroup: true })
    const [kPart] = await renderer(makeCanvas(), () => {}, null, { device: partDev.device })
    assert.equal(kPart, 'Canvas 2D')
    assert.equal(partDev.state.buffersCreated, 4)
    assert.equal(partDev.state.buffersDestroyed, 4)
    assert.equal(partDev.state.destroyed, 0)

    // 4h. start() validates before DOM mutation/fetch and forwards backend, wgslUrl, and device.
    const mod = new WebAssembly.Module(EMPTY_WASM)
    const gpuCtx2d = { setTransform() {}, clearRect() {}, save() {}, restore() {}, fillRect() {}, beginPath() {}, rect() {}, clip() {}, fillText() {} }
    const gpuDocOpts = {
      getContext(kind) {
        if (kind === '2d') return gpuCtx2d
        if (kind === 'webgpu') {
          return {
            configure() {},
            unconfigure() {},
            getCurrentTexture() { return { createView() { return {} } } },
          }
        }
        return null
      },
    }
    const mountGpuHost = (dataset = {}) => installHostEnv(setG, dataset, { docOpts: gpuDocOpts })

    reset()
    const badEnv = mountGpuHost({ height: '240' })
    await assert.rejects(() => start({ wasm: '/app.wasm', backend: 'webgpu' }), RangeError)
    await assert.rejects(() => start({ wasm: '/app.wasm', wgslUrl: 99 }), TypeError)
    await assert.rejects(() => start({ wasm: '/app.wasm', device: null }), TypeError)
    assert.equal(badEnv.surface.style.height, undefined)
    assert.equal(badEnv.doc.getElementById('overlay'), null)
    assert.equal(fetches.length, 0)
    assert.equal(adapterCalls, 0)

    reset()
    mountGpuHost()
    const hostDev = makeMockDevice()
    const stopHost2d = await start({ wasm: mod, backend: 'canvas2d', wgslUrl: '/assets/x.wgsl', device: hostDev.device })
    stopHost2d()
    assert.equal(adapterCalls, 0)
    assert.equal(fetches.length, 0)
    assert.equal(hostDev.state.buffersCreated, 0)
    assert.equal(hostDev.state.destroyed, 0)

    reset()
    mountGpuHost()
    const stopHostGpu = await start({ wasm: mod, wgslUrl: '/assets/ui-host.wgsl', device: hostDev.device })
    assert.equal(adapterCalls, 0)
    assert.deepEqual(fetches, ['/assets/ui-host.wgsl'])
    assert.equal(hostDev.state.buffersCreated, 4)
    stopHostGpu()
    assert.equal(hostDev.state.buffersDestroyed, 4)
    assert.equal(hostDev.state.destroyed, 0)

    // Wasm fetch failure during start() still preserves a borrowed device and frees its buffers.
    reset()
    mountGpuHost()
    const failWasmDev = makeMockDevice()
    setG('fetch', async url => {
      const s = String(url)
      fetches.push(s)
      if (s.endsWith('.wasm')) return { ok: false, status: 500 }
      return { ok: true, async text() { return '' } }
    })
    await assert.rejects(() => start({ wasm: '/missing.wasm', wgslUrl: '/assets/ui-host.wgsl', device: failWasmDev.device }), /HTTP 500/)
    assert.equal(failWasmDev.state.buffersDestroyed, 4)
    assert.equal(failWasmDev.state.destroyed, 0)
  } finally {
    console.warn = origWarn
    WebAssembly.instantiate = origInst
    for (const k of keys) {
      if (saved[k]) Object.defineProperty(globalThis, k, saved[k])
      else delete globalThis[k]
    }
  }
}

console.log('embed_test: ok (4 groups)')
