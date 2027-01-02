// Standalone WebGPU timestamp-query trace regression suite.
// Run directly with `bun pkg/ui/web/js/gpu_trace_test.js` (also imported by `replay.js`).
import assert from 'node:assert/strict'
import { STRIDE, QUAD, QUAD_OVERLAY, QUAD_OVERLAY_BAND_SHIFT } from './abi.js'
import { normalizeRendererOptions, renderer } from './render.js'

const keys = [
  'navigator', 'fetch', 'GPUBufferUsage', 'GPUMapMode', 'GPUTextureUsage',
  '__BLOOD_UI_GPU_TRACE',
]
const saved = Object.fromEntries(keys.map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
const origWarn = console.warn
const origDebug = console.debug
const setG = (k, v) => Object.defineProperty(globalThis, k, {
  value: v, configurable: true, writable: true,
})
const flushMicrotasks = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve()
}

function makeFrame(quadSpecs, runs = []) {
  const quads = new Uint8Array(quadSpecs.length * STRIDE.quad)
  const dv = new DataView(quads.buffer)
  quadSpecs.forEach(({ overlay = false, band = 0 }, i) => {
    const off = i * STRIDE.quad
    dv.setFloat32(off + QUAD.rect, 0, true)
    dv.setFloat32(off + QUAD.rect + 4, 0, true)
    dv.setFloat32(off + QUAD.rect + 8, 20, true)
    dv.setFloat32(off + QUAD.rect + 12, 20, true)
    dv.setUint32(off + QUAD.kind, 0, true)
    const flags = (overlay ? QUAD_OVERLAY : 0) | ((band & 0xff) << QUAD_OVERLAY_BAND_SHIFT)
    dv.setUint32(off + QUAD.flags, flags, true)
  })
  return {
    quads, count: quadSpecs.length,
    strokes: new Uint8Array(0), strokeCount: 0,
    clips: new Uint8Array(0), clipCount: 0,
    runs, controls: [],
  }
}

function makeInk2d() {
  return {
    save() {}, restore() {}, setTransform() {}, clearRect() {}, drawImage() {},
    beginPath() {}, rect() {}, roundRect() {}, clip() {}, fillText() {}, fillRect() {},
    translate() {}, scale() {}, measureText() { return { width: 10 } },
  }
}

function makeCanvas(label) {
  const ctx2d = makeInk2d()
  return {
    width: 64,
    height: 64,
    cloneNode() { return makeCanvas(label) },
    replaceWith() {},
    getContext(kind) {
      if (kind === '2d') return ctx2d
      if (kind === 'webgpu') {
        return {
          configure() {},
          unconfigure() {},
          getCurrentTexture() {
            return { width: 64, height: 64, createView() { return { label } } }
          },
        }
      }
      return null
    },
  }
}

function makeTraceDevice({ hasTs = true, failReadBuf = false } = {}) {
  const state = {
    destroyed: 0,
    querySets: [],
    resolveBufs: [],
    readBufs: [],
    events: [],
    passes: [],
    resolves: 0,
    copies: 0,
    maps: 0,
    unmaps: 0,
    nextPair: [1000n, 1500n],
    throwOnSubmit: false,
  }
  const resetFrame = () => {
    state.events = []
    state.passes = []
    state.resolves = 0
    state.copies = 0
    state.maps = 0
  }
  const device = {
    features: new Set(hasTs ? ['timestamp-query'] : []),
    createShaderModule() { return {} },
    async createRenderPipelineAsync() { return { getBindGroupLayout() { return {} } } },
    createBindGroup() { return {} },
    createTexture() {
      return { createView() { return { label: 'off' } }, destroy() {} }
    },
    createQuerySet(desc) {
      const qs = { desc, destroyed: 0, destroy() { qs.destroyed++ } }
      state.querySets.push(qs)
      return qs
    },
    createBuffer({ size, usage }) {
      if (usage & globalThis.GPUBufferUsage.MAP_READ) {
        if (failReadBuf) throw Error('readBuf OOM')
        const rb = {
          size, usage, destroyed: 0,
          destroy() { rb.destroyed++ },
          async mapAsync() {
            state.maps++
            state.events.push('mapAsync')
          },
          getMappedRange() {
            const ab = new ArrayBuffer(16)
            const u64 = new BigUint64Array(ab)
            u64[0] = state.nextPair[0]
            u64[1] = state.nextPair[1]
            return ab
          },
          unmap() { state.unmaps++ },
        }
        state.readBufs.push(rb)
        return rb
      }
      const buf = { size, usage, destroyed: 0, destroy() { buf.destroyed++ } }
      if (usage & globalThis.GPUBufferUsage.QUERY_RESOLVE) state.resolveBufs.push(buf)
      return buf
    },
    createCommandEncoder() {
      return {
        beginRenderPass(desc) {
          state.passes.push({
            target: desc.colorAttachments[0].view.label,
            ts: desc.timestampWrites ?? null,
          })
          return { setPipeline() {}, setBindGroup() {}, draw() {}, end() {} }
        },
        resolveQuerySet() { state.resolves++; state.events.push('resolve') },
        copyBufferToBuffer() { state.copies++; state.events.push('copy') },
        finish() { state.events.push('finish'); return {} },
      }
    },
    queue: {
      writeBuffer() {},
      submit() {
        state.events.push('submit')
        if (state.throwOnSubmit) throw Error('submit failed')
      },
    },
    destroy() { state.destroyed++ },
    lost: new Promise(() => {}),
  }
  return { device, state, resetFrame }
}

try {
  setG('GPUBufferUsage', {
    UNIFORM: 1, STORAGE: 2, COPY_DST: 4, COPY_SRC: 8, MAP_READ: 16, QUERY_RESOLVE: 32,
  })
  setG('GPUMapMode', { READ: 1 })
  setG('GPUTextureUsage', { RENDER_ATTACHMENT: 1, TEXTURE_BINDING: 2 })
  let adapterCalls = 0
  let fetches = 0
  let warns = []
  let debugs = []
  console.warn = (...a) => warns.push(a.join(' '))
  console.debug = (...a) => debugs.push(a.join(' '))
  setG('fetch', async () => { fetches++; return { ok: true, async text() { return '' } } })
  setG('navigator', {
    gpu: {
      async requestAdapter() { adapterCalls++; return null },
      getPreferredCanvasFormat() { return 'bgra8unorm' },
    },
  })

  // 1. normalizeRendererOptions preserves gpuTrace and rejects non-booleans up front.
  assert.equal(normalizeRendererOptions().gpuTrace, false)
  assert.equal(normalizeRendererOptions({ gpuTrace: false }).gpuTrace, false)
  assert.equal(normalizeRendererOptions({ gpuTrace: true }).gpuTrace, true)
  for (const bad of ['false', 'true', 0, 1, null, {}]) {
    assert.throws(() => normalizeRendererOptions({ gpuTrace: bad }), TypeError)
    await assert.rejects(() => renderer(makeCanvas('b'), () => {}, null, { gpuTrace: bad }), TypeError)
  }
  assert.equal(adapterCalls, 0)
  assert.equal(fetches, 0)
  assert.equal(warns.length, 0)

  // 2. Ambient globalThis.__BLOOD_UI_GPU_TRACE is ignored; draw.lastGpuNs is removed.
  setG('__BLOOD_UI_GPU_TRACE', true)
  {
    const { device, state } = makeTraceDevice()
    const [kind, draw, stop] = await renderer(makeCanvas('base'), () => {}, makeCanvas('ov'), { device })
    assert.equal(kind, 'WebGPU')
    assert.equal(draw.lastGpuNs, undefined)
    assert.equal(state.querySets.length, 0)
    stop()
  }
  delete globalThis.__BLOOD_UI_GPU_TRACE

  // 3. Dual-canvas overlayGpu non-interleaved: base+overlay, base-only, overlay-only, empty.
  {
    const { device, state, resetFrame } = makeTraceDevice()
    const [kind, draw, stop] = await renderer(
      makeCanvas('base'), () => {}, makeCanvas('ov'), { device, gpuTrace: true },
    )
    assert.equal(kind, 'WebGPU')
    assert.equal(draw.lastGpuNs, undefined)
    const qs = state.querySets[0]

    // 3a. Both base and overlay non-empty.
    resetFrame()
    state.nextPair = [1000n, 1500n]
    draw(makeFrame([{ overlay: false }, { overlay: true }]), 64, 64, 1)
    assert.deepEqual(state.passes.map(p => [p.target, p.ts]), [
      ['off', { querySet: qs, beginningOfPassWriteIndex: 0 }],
      ['base', null],
      ['off', null],
      ['ov', { querySet: qs, endOfPassWriteIndex: 1 }],
    ])
    assert.deepEqual(state.events, ['resolve', 'copy', 'finish', 'submit', 'mapAsync'])
    await flushMicrotasks()
    assert.equal(
      debugs.at(-1),
      'ui gpu trace: seq=1 offscreen=0 gpu_n=1 gpu_p50_ns=500 gpu_p95_ns=500 gpu_p99_ns=500 gpu_max_ns=500',
    )

    // 3b. Base-only (overlayDirty clears overlay without stamping it).
    resetFrame()
    state.nextPair = [2000n, 2250n]
    draw(makeFrame([{ overlay: false }]), 64, 64, 1)
    assert.deepEqual(state.passes.map(p => [p.target, p.ts]), [
      ['off', { querySet: qs, beginningOfPassWriteIndex: 0 }],
      ['base', { querySet: qs, endOfPassWriteIndex: 1 }],
      ['ov', null],
    ])
    assert.equal(state.resolves, 1)
    assert.equal(state.copies, 1)
    await flushMicrotasks()
    assert.equal(
      debugs.at(-1),
      'ui gpu trace: seq=2 offscreen=0 gpu_n=1 gpu_p50_ns=250 gpu_p95_ns=250 gpu_p99_ns=250 gpu_max_ns=250',
    )

    // 3c. Overlay-only (base clears without stamping).
    resetFrame()
    state.nextPair = [3000n, 3750n]
    draw(makeFrame([{ overlay: true }]), 64, 64, 1)
    assert.deepEqual(state.passes.map(p => [p.target, p.ts]), [
      ['base', null],
      ['off', { querySet: qs, beginningOfPassWriteIndex: 0 }],
      ['ov', { querySet: qs, endOfPassWriteIndex: 1 }],
    ])
    assert.equal(state.resolves, 1)
    assert.equal(state.copies, 1)
    await flushMicrotasks()
    assert.equal(
      debugs.at(-1),
      'ui gpu trace: seq=3 offscreen=0 gpu_n=1 gpu_p50_ns=750 gpu_p95_ns=750 gpu_p99_ns=750 gpu_max_ns=750',
    )

    // 3d. Empty frame does not stamp or map.
    resetFrame()
    draw(makeFrame([]), 64, 64, 1)
    assert.ok(state.passes.every(p => p.ts === null))
    assert.equal(state.resolves, 0)
    assert.equal(state.maps, 0)

    // 3e. Interleaved frame (shape in band 1 above text run in band 0) is skipped completely,
    // including its non-interleaved overlay sibling layer.
    resetFrame()
    const beforeLogs = debugs.length
    const run0 = {
      x: 0, y: 0, w: 30, h: 12, text: 'hi', size: 12, face: 0,
      ink: '#fff', overlay: false, band: 0, align: 0, bounds: [0, 0, 64, 64], radii: null,
    }
    const interleaved = draw(
      makeFrame([{ overlay: false, band: 1 }, { overlay: true, band: 0 }], [run0]),
      64, 64, 1, { baseInk: makeInk2d(), overlayInk: makeInk2d() },
    )
    assert.equal(interleaved, true)
    assert.ok(state.passes.every(p => p.ts === null))
    assert.equal(state.resolves, 0)
    assert.equal(state.maps, 0)
    await flushMicrotasks()
    assert.equal(debugs.length, beforeLogs)

    // 3f. mapAsync is skipped when queue.submit throws, and tracing is not wedged busy.
    resetFrame()
    state.throwOnSubmit = true
    assert.throws(() => draw(makeFrame([{ overlay: false }]), 64, 64, 1), /submit failed/)
    assert.equal(state.maps, 0)
    state.throwOnSubmit = false
    resetFrame()
    state.nextPair = [10n, 110n]
    draw(makeFrame([{ overlay: false }]), 64, 64, 1)
    assert.equal(state.maps, 1)
    await flushMicrotasks()
    assert.equal(
      debugs.at(-1),
      'ui gpu trace: seq=4 offscreen=0 gpu_n=1 gpu_p50_ns=100 gpu_p95_ns=100 gpu_p99_ns=100 gpu_max_ns=100',
    )

    stop()
    assert.equal(qs.destroyed, 1)
    assert.equal(state.resolveBufs[0].destroyed, 1)
    assert.equal(state.readBufs[0].destroyed, 1)
    assert.equal(state.destroyed, 0)
  }

  // 4. Partial-init failure destroys querySet and resolveBuf on a borrowed device.
  {
    const { device, state } = makeTraceDevice({ failReadBuf: true })
    const [kind, _draw, stop] = await renderer(
      makeCanvas('base'), () => {}, null, { device, gpuTrace: true },
    )
    assert.equal(kind, 'WebGPU')
    assert.equal(state.querySets.length, 1)
    assert.equal(state.querySets[0].destroyed, 1)
    assert.equal(state.resolveBufs.length, 1)
    assert.equal(state.resolveBufs[0].destroyed, 1)
    assert.equal(state.readBufs.length, 0)
    assert.equal(state.destroyed, 0)
    stop()
    assert.equal(state.destroyed, 0)
  }

  // 5. requestDevice rejecting with timestamp-query retries without it instead of Canvas 2D.
  {
    const reqArgs = []
    let owned = null
    setG('navigator', {
      gpu: {
        async requestAdapter() {
          return {
            features: new Set(['timestamp-query']),
            async requestDevice(desc) {
              reqArgs.push(desc)
              if (desc?.requiredFeatures?.includes('timestamp-query')) {
                throw Error('feature denied')
              }
              owned = makeTraceDevice({ hasTs: false })
              return owned.device
            },
          }
        },
        getPreferredCanvasFormat() { return 'bgra8unorm' },
      },
    })
    const [kind, _draw, stop] = await renderer(
      makeCanvas('base'), () => {}, null, { gpuTrace: true },
    )
    assert.equal(kind, 'WebGPU')
    assert.deepEqual(reqArgs, [{ requiredFeatures: ['timestamp-query'] }, undefined])
    assert.equal(owned.state.querySets.length, 0)
    stop()
    assert.equal(owned.state.destroyed, 1)
  }
} finally {
  console.warn = origWarn
  console.debug = origDebug
  for (const k of keys) {
    if (saved[k]) Object.defineProperty(globalThis, k, saved[k])
    else delete globalThis[k]
  }
}
console.log('gpu_trace_test: ok')
