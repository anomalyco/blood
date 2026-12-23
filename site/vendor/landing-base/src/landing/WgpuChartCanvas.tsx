import { useEffect, useRef, useState } from "react"
import { BloodBarEngine, BloodSpringPool, loadBloodMotion } from "./bloodMotion"
import { ChartText, type ChartRow, type MotionTokens, type Ticker } from "./rollModel"

/**
 * The benchmark chart drawn entirely from Blood: blood_motion.wasm steps every spring (bars,
 * reels, digit wheels), then `blood_chart_emit` writes real pkg/ui QuadInst (80 B) and
 * GlyphInst (32 B) records into wasm memory, and those bytes go to a WebGPU queue as they are.
 * JS decides targets when the data changes and bakes the glyph atlas once; it lays nothing out
 * per frame.
 */

export interface WgpuTelemetry {
  /** One Blood frame (spring bank + bars) and one Blood encode, measured over 100 runs each. */
  stepUs: number
  emitUs: number
  quads: number
  glyphs: number
  runs: number
  backend: "webgpu" | "unsupported"
  wasmBytes: number
}

export interface WgpuChartCanvasProps {
  rows: readonly ChartRow[]
  dir: 1 | -1
  motion: MotionTokens
  waveKey: string
  onTelemetry?: (t: WgpuTelemetry) => void
}

/** The landing page's chart geometry (`.bs-full .bs-row-text`), in css px / ch. */
const SLOTS = 6
const ROW_H = 44
const BAR_HALF = 6
const COMPACT_BELOW = 720

/** Type: matches `.bs-full` (OpenMono 15px across labels and metrics). */
const FONTS = [15, 15] as const
const LINE = 1.38
const ROLL_PAD = 0.34
const FACE_TRAVEL = 1.25
const DIGIT_EDGE = 0.1

const RUN_FLOATS = 16
const MAX_RUNS = 512
const TEXT_BYTES = 4096
const MAX_QUADS = 16
const MAX_GLYPHS = 2048
const META_FLOATS = 26
const MASKS = 18
const ATLAS_COLS = 14
const ATLAS_ROWS = 7

// WebGPU flags (lib.dom has the types but not the constant objects).
const BUFFER_UNIFORM = 0x0040
const BUFFER_STORAGE = 0x0080
const BUFFER_COPY_DST = 0x0008
const STAGE_VERTEX = 0x1
const STAGE_FRAGMENT = 0x2
const TEX_BINDING = 0x04
const TEX_COPY_DST = 0x02
const TEX_RENDER_ATTACHMENT = 0x10

/** kind 10 = caustic-void bar: radii = frac, energy, loss, muted; border = rivalMark, alpha, row. */
const BAR_WGSL = /* wgsl */ `
struct Uni { res: vec4<f32> };
@group(0) @binding(0) var<uniform> uni: Uni;

struct QuadInst {
  rect: vec4<f32>, clip: vec4<f32>, kind: u32, flags: u32,
  radii: vec2<u32>, border: vec2<u32>, fill: vec2<u32>, second_ink: vec2<u32>, shadow: vec2<u32>,
};
@group(0) @binding(1) var<storage, read> quads: array<QuadInst>;

struct VOut {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) @interpolate(flat) idx: u32,
};

@vertex
fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  var corners = array<vec2<f32>, 6>(
    vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 0.0), vec2<f32>(0.0, 1.0),
    vec2<f32>(1.0, 0.0), vec2<f32>(1.0, 1.0), vec2<f32>(0.0, 1.0),
  );
  let c = corners[vi];
  let q = quads[ii];
  let px = q.rect.xy + c * q.rect.zw;
  var o: VOut;
  o.position = vec4<f32>(px.x / uni.res.x * 2.0 - 1.0, 1.0 - px.y / uni.res.y * 2.0, 0.0, 1.0);
  o.uv = c;
  o.idx = ii;
  return o;
}

const RED: vec3<f32> = vec3<f32>(220.0 / 255.0, 31.0 / 255.0, 58.0 / 255.0);

fn hash21(p0: vec2<f32>) -> f32 {
  var p = fract(p0 * vec2<f32>(123.34, 456.21));
  p = p + vec2<f32>(dot(p, p + vec2<f32>(45.32)));
  return fract(p.x * p.y);
}
fn vnoise(p: vec2<f32>) -> f32 {
  let i = floor(p);
  let f = fract(p);
  let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2<f32>(1.0, 0.0)), u.x),
             mix(hash21(i + vec2<f32>(0.0, 1.0)), hash21(i + vec2<f32>(1.0, 1.0)), u.x), u.y);
}
fn fbm(p0: vec2<f32>) -> f32 {
  var v = 0.0;
  var a = 0.5;
  var p = p0;
  let r = mat2x2<f32>(0.8, 0.6, -0.6, 0.8);
  for (var i = 0; i < 4; i = i + 1) { v = v + a * vnoise(p); p = r * p * 2.03 + vec2<f32>(11.7); a = a * 0.5; }
  return v;
}
fn ign(px: vec2<f32>) -> f32 { return fract(52.9829189 * fract(0.06711056 * px.x + 0.00583715 * px.y)); }
fn causticAt(css: vec2<f32>, seed: f32, t: f32) -> f32 {
  let p = vec2<f32>(css.x / 30.0, css.y / 14.0) + vec2<f32>(seed * 3.1, seed * 1.7);
  let w1 = sin(p.x * 2.1 - t * 1.1 + fbm(p + vec2<f32>(-t * 0.35, 0.0)) * 3.6);
  let w2 = sin(p.y * 2.8 + t * 0.85 + fbm(p * 1.2 + vec2<f32>(0.0, t * 0.25)) * 3.0);
  return pow(clamp(0.5 + 0.5 * (w1 * w2), 0.0, 1.0), 1.3);
}

@fragment
fn fs(@builtin(position) fc: vec4<f32>, @location(0) uv: vec2<f32>, @location(1) @interpolate(flat) idx: u32) -> @location(0) vec4<f32> {
  let q = quads[idx];
  if (q.kind != 10u) { discard; }
  let fracE = unpack2x16float(q.radii.x);
  let mixE = unpack2x16float(q.radii.y);
  let markE = unpack2x16float(q.border.x);
  let metaE = unpack2x16float(q.border.y);
  let alpha = clamp(markE.y, 0.0, 1.0);
  if (alpha < 0.01) { discard; }

  let px = q.rect.xy + uv * q.rect.zw;
  let W = q.rect.z;
  let halfH = q.rect.w * 0.5;
  let lx = px.x - q.rect.x;
  let ly = px.y - q.rect.y - halfH;
  let rightEdge = W - 1.0;
  let f = clamp(fracE.x, 0.006, 1.0);
  let barEnd = max(3.0, f * rightEdge);
  let ux = clamp(lx / max(barEnd, 1.0), 0.0, 1.0);
  let energy = clamp(fracE.y, 0.0, 1.0);
  let lossMix = clamp(mixE.x, 0.0, 1.0);
  let mutedMix = clamp(mixE.y, 0.0, 1.0);
  let rivalMark = clamp(markE.x, 0.0, 1.0);
  let t = uni.res.w * 0.8;
  let cell = max(1.0, round(uni.res.z * 1.1));
  let thresh = ign(floor(fc.xy / cell));

  var winCol = vec3<f32>(0.0);
  var winA = 0.0;
  if (lx <= barEnd) {
    let c = causticAt(vec2<f32>(lx, ly), metaE.x + 5.0, t + energy * 1.4);
    let tip = smoothstep(0.68, 1.0, ux) * (0.28 + energy * 0.42);
    let lit = clamp((0.44 + 0.60 * c + tip + energy * 0.36) * alpha, 0.0, 1.0);
    let ink = mix(RED, vec3<f32>(0.98, 0.48, 0.54), smoothstep(0.55, 1.0, ux) * energy * 0.65);
    if (lit >= thresh) { winCol = ink; winA = alpha; }
  } else {
    let diag = lx + ly - 6.0 * floor((lx + ly) / 6.0);
    if (diag < 1.1) { winCol = vec3<f32>(0.16); winA = 0.72 * alpha; }
    if (abs(abs(ly) - (halfH - 0.4)) < 0.55 || lx >= rightEdge - 0.8) { winCol = vec3<f32>(0.19); winA = 0.82 * alpha; }
  }
  let diagL = lx + ly - 5.5 * floor((lx + ly) / 5.5);
  var lossCol = select(vec3<f32>(0.12), vec3<f32>(0.30), diagL < 1.7);
  var lossA = select(0.45, 0.85, diagL < 1.7) * alpha;
  if (abs(lx - rightEdge * rivalMark) < 0.9) { lossCol = vec3<f32>(0.62); lossA = alpha; }
  let mutedCol = select(vec3<f32>(0.0), vec3<f32>(0.22), lx <= barEnd);
  let mutedA = select(0.0, alpha, lx <= barEnd);
  var col = mix(winCol, lossCol, lossMix);
  var outA = mix(winA, lossA, lossMix);
  col = mix(col, mutedCol, mutedMix);
  outA = mix(outA, mutedA, mutedMix);
  if (outA < 0.004) { discard; }
  return vec4<f32>(col * outA, outA);
}
`

/**
 * GlyphInst: pos (css px), color (premultiplied straight-sRGB f16x4), size (css px),
 * uv_pos and uv_size in atlas texels, clip_ix = mask a | mask b << 8 | blur(1/32 px) << 16.
 * A mask is (center y, opaque half-height, linear ramp): `.bs-roll`'s gradient, exactly.
 */
const GLYPH_WGSL = /* wgsl */ `
struct Uni { res: vec4<f32> };
@group(0) @binding(0) var<uniform> uni: Uni;
struct GlyphInst { pos: vec2<f32>, color: vec2<u32>, size: u32, uv_pos: u32, uv_size: u32, clip_ix: u32 };
@group(0) @binding(1) var<storage, read> glyphs: array<GlyphInst>;
@group(0) @binding(2) var<storage, read> masks: array<vec4<f32>>;
@group(0) @binding(3) var atlas: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;

struct VOut {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) py: f32,
  @location(2) @interpolate(flat) idx: u32,
  @location(3) @interpolate(flat) cell: vec4<f32>,
};

@vertex
fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  var corners = array<vec2<f32>, 6>(
    vec2<f32>(0.0, 0.0), vec2<f32>(1.0, 0.0), vec2<f32>(0.0, 1.0),
    vec2<f32>(1.0, 0.0), vec2<f32>(1.0, 1.0), vec2<f32>(0.0, 1.0),
  );
  let c = corners[vi];
  let g = glyphs[ii];
  let px = g.pos + c * unpack2x16float(g.size);
  let uv0 = unpack2x16float(g.uv_pos);
  let uvs = unpack2x16float(g.uv_size);
  var o: VOut;
  o.position = vec4<f32>(px.x / uni.res.x * 2.0 - 1.0, 1.0 - px.y / uni.res.y * 2.0, 0.0, 1.0);
  o.uv = uv0 + c * uvs;
  o.py = px.y;
  o.idx = ii;
  o.cell = vec4<f32>(uv0, uv0 + uvs);
  return o;
}

fn maskAt(i: u32, y: f32) -> f32 {
  if (i >= arrayLength(&masks)) { return 1.0; }
  let m = masks[i];
  if (m.z <= 0.0) { return 1.0; }
  return clamp((m.y + m.z - abs(y - m.x)) / m.z, 0.0, 1.0);
}

@fragment
fn fs(
  @location(0) uv: vec2<f32>,
  @location(1) py: f32,
  @location(2) @interpolate(flat) idx: u32,
  @location(3) @interpolate(flat) cell: vec4<f32>,
) -> @location(0) vec4<f32> {
  let g = glyphs[idx];
  let a = g.clip_ix & 255u;
  let b = (g.clip_ix >> 8u) & 255u;
  var mask = maskAt(a, py);
  if (b != 255u) { mask = mask * maskAt(b, py); }
  if (mask <= 0.001) { discard; }
  let dims = vec2<f32>(textureDimensions(atlas));
  var cov = textureSampleLevel(atlas, samp, uv / dims, 0.0).a;
  let blur = f32(g.clip_ix >> 16u) / 32.0 * uni.res.z;
  if (blur > 0.06) {
    let lo = vec2<f32>(uv.x, clamp(uv.y - blur * 0.5, cell.y + 0.5, cell.w - 0.5));
    let hi = vec2<f32>(uv.x, clamp(uv.y + blur * 0.5, cell.y + 0.5, cell.w - 0.5));
    cov = cov * 0.5 + 0.25 * (textureSampleLevel(atlas, samp, lo / dims, 0.0).a + textureSampleLevel(atlas, samp, hi / dims, 0.0).a);
  }
  cov = cov * mask;
  if (cov < 0.002) { discard; }
  let rg = unpack2x16float(g.color.x);
  let ba = unpack2x16float(g.color.y);
  var rgb = vec3<f32>(rg.x, rg.y, ba.x);
  if (ba.y > 0.01) {
    let unp = rgb / ba.y;
    if (unp.r > 0.85 && unp.g < 0.28 && unp.b < 0.28) {
      rgb = vec3<f32>(220.0 / 255.0, 31.0 / 255.0, 58.0 / 255.0) * ba.y;
    }
  }
  return vec4<f32>(rgb, ba.y) * cov;
}
`

interface FontCell {
  /** advance, cell width, cell height and pen inset in css px; the rest in atlas texels. */
  adv: number
  cellW: number
  cellH: number
  pen: number
  texW: number
  texH: number
  row0: number
  /** the line box height in css px. */
  line: number
}

interface Atlas {
  source: HTMLCanvasElement
  width: number
  height: number
  fonts: [FontCell, FontCell]
  dpr: number
}

const ATLAS_CHARS = Array.from({ length: 98 }, (_, i) => (i < 95 ? String.fromCharCode(32 + i) : ["×", "–", "·"][i - 95]!))
const FONT_STACK = `"OpenMono", "IBM Plex Mono", monospace`

/** Wait until the page's own OpenMono face is loaded before baking the glyph atlas. */
async function plexReady(): Promise<boolean> {
  if (typeof document === "undefined" || !("fonts" in document)) return false
  try {
    await Promise.all(FONTS.map(px => document.fonts.load(`400 ${px}px "OpenMono"`, "0123456789×–·")))
    await document.fonts.ready
  } catch { /* checked below */ }
  return document.fonts.check(`400 ${FONTS[0]}px "OpenMono"`)
}

/**
 * Bake both type sizes at the device pixel ratio as white coverage on transparent, one 14x7 grid
 * of 98 cells per size.
 * Each cell is the CSS line box plus a gutter, with the baseline where CSS puts it.
 */
function bakeAtlas(dpr: number): Atlas {
  const probe = new OffscreenCanvas(8, 8).getContext("2d")!
  const gutter = Math.ceil(3 * dpr)
  const fonts = FONTS.map((px, i) => {
    probe.font = `400 ${px * dpr}px ${FONT_STACK}`
    const m = probe.measureText("0")
    const advDev = m.width
    const padX = Math.max(2, Math.ceil(0.18 * px * dpr))
    const texW = Math.ceil(advDev) + padX * 2
    const lineDev = Math.round(px * LINE * dpr)
    const texH = lineDev + gutter * 2
    // Chrome rounds a font's ascent and descent to whole css px, then centers them in the line
    // box, so the baseline sits (A - D) / 2 below the line's center. Put it exactly there.
    probe.font = `400 ${px}px ${FONT_STACK}`
    const cssM = probe.measureText("0")
    const a = Math.round(cssM.fontBoundingBoxAscent)
    const d = Math.round(cssM.fontBoundingBoxDescent)
    const baseline = Math.round(texH / 2 + ((a - d) / 2) * dpr)
    return { px, i, advDev, padX, texW, texH, baseline, lineDev }
  })
  const width = Math.max(...fonts.map(f => f.texW)) * ATLAS_COLS
  const height = fonts.reduce((h, f) => h + f.texH * ATLAS_ROWS, 0)
  // A canvas element in the document takes its font smoothing from CSS. With
  // `-webkit-font-smoothing: antialiased`, like the page itself, macOS draws without stem
  // dilation; an OffscreenCanvas would bake glyphs about a quarter heavier than the DOM's.
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  canvas.setAttribute("aria-hidden", "true")
  canvas.style.cssText = "position:fixed;left:-100000px;top:0;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale"
  document.body.appendChild(canvas)
  const ctx = canvas.getContext("2d")!
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = "#fff"
  ctx.textBaseline = "alphabetic"
  ctx.textAlign = "left"
  let row0 = 0
  const cells: FontCell[] = []
  for (const f of fonts) {
    ctx.font = `400 ${f.px * dpr}px ${FONT_STACK}`
    ATLAS_CHARS.forEach((ch, k) => {
      const col = k % ATLAS_COLS
      const row = Math.floor(k / ATLAS_COLS)
      ctx.fillText(ch, col * f.texW + f.padX, row0 + row * f.texH + f.baseline)
    })
    cells.push({
      adv: f.advDev / dpr,
      cellW: f.texW / dpr,
      cellH: f.texH / dpr,
      pen: f.padX / dpr,
      texW: f.texW,
      texH: f.texH,
      row0,
      line: f.lineDev / dpr,
    })
    row0 += f.texH * ATLAS_ROWS
  }
  canvas.remove()
  return { source: canvas, width, height, fonts: [cells[0]!, cells[1]!], dpr }
}

/** Glyph bytes: ASCII as is, then the atlas's three extra cells. */
function glyphByte(ch: string): number {
  const c = ch.charCodeAt(0)
  if (c >= 32 && c <= 126) return c
  if (ch === "×") return 127
  if (ch === "–" || ch === "—") return 128
  if (ch === "·" || ch === "…") return 129
  return 63
}

interface Layout {
  width: number
  compact: boolean
  barX: number
  barW: number
  anchors: [number, number, number, number]
}

/** Below this width the compact columns shrink with the canvas instead of squeezing the bar. */
const NARROW_BELOW = 520

function layoutFor(width: number, ch: number): Layout {
  if (width < COMPACT_BELOW) {
    // Under NARROW_BELOW the label and gain columns scale with the width (continuous at the
    // threshold), so a phone keeps the same proportions instead of a 33-cell reserve and a sliver
    // of bar.
    const k = Math.min(1, Math.max(0.55, width / NARROW_BELOW))
    const gap = Math.max(6, 8 * k)
    const labelW = 20 * ch * k
    const gainW = 13 * ch * k
    const barX = labelW + gap
    const gainRight = width
    return { width, compact: true, barX, barW: Math.max(1, gainRight - gainW - gap - barX), anchors: [0, gainRight, -1, -1] }
  }
  const gap = 20
  const labelW = 20 * ch
  const gainW = 14 * ch
  const numW = 9 * ch
  const rivalRight = width
  const bloodRight = rivalRight - numW - gap
  const gainRight = bloodRight - numW - gap
  const barX = labelW + gap
  const barW = Math.max(1, gainRight - gainW - gap - barX)
  return { width, compact: false, barX, barW, anchors: [0, gainRight, bloodRight, rivalRight] }
}

export function WgpuChartCanvas({ rows, dir, motion, waveKey, onTelemetry }: WgpuChartCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const latest = useRef({ rows, dir, motion, waveKey, onTelemetry })
  latest.current = { rows, dir, motion, waveKey, onTelemetry }
  const [status, setStatus] = useState<"boot" | "live" | "unsupported">("boot")

  useEffect(() => {
    const canvas = canvasRef.current
    const wrap = wrapRef.current
    if (!canvas || !wrap) return
    let disposed = false
    let raf = 0
    const cleanup: Array<() => void> = []
    const fail = (wasmBytes = 0) => {
      if (disposed) return
      setStatus("unsupported")
      latest.current.onTelemetry?.({ stepUs: 0, emitUs: 0, quads: 0, glyphs: 0, runs: 0, backend: "unsupported", wasmBytes })
    }

    void (async () => {
      const motionWasm = await loadBloodMotion().catch(() => null)
      if (!motionWasm) return fail()
      const gpu = typeof navigator !== "undefined" ? navigator.gpu : undefined
      if (!gpu) return fail(motionWasm.wasmBytes)
      const adapter = await gpu.requestAdapter({ powerPreference: "low-power" }).catch(() => null)
      const device = adapter ? await adapter.requestDevice().catch(() => null) : null
      if (!device) return fail(motionWasm.wasmBytes)
      if (disposed) { device.destroy(); return }
      cleanup.push(() => device.destroy())
      const context = canvas.getContext("webgpu") as GPUCanvasContext | null
      if (!context) return fail(motionWasm.wasmBytes)
      await plexReady()
      if (disposed) return

      const wasm = motionWasm.wasm
      const format = gpu.getPreferredCanvasFormat()
      context.configure({ device, format, alphaMode: "premultiplied" })

      // Blood state: one spring bank for every reel, wheel, glide and fade; one bar engine.
      const pool = new BloodSpringPool(motionWasm, 1536)
      const bars = new BloodBarEngine(motionWasm, SLOTS)
      const text = new ChartText(pool, latest.current.rows, SLOTS)
      bars.seed(latest.current.rows)
      const alloc = (bytes: number) => wasm.blood_alloc(bytes, 16)
      const runsPtr = alloc(MAX_RUNS * RUN_FLOATS * 4)
      const textsPtr = alloc(TEXT_BYTES)
      const metaPtr = alloc(META_FLOATS * 4)
      const quadsPtr = alloc(MAX_QUADS * 80)
      const glyphsPtr = alloc(MAX_GLYPHS * 32)
      cleanup.push(() => {
        text.dispose()
        bars.dispose()
        pool.dispose()
        wasm.blood_free(runsPtr, MAX_RUNS * RUN_FLOATS * 4)
        wasm.blood_free(textsPtr, TEXT_BYTES)
        wasm.blood_free(metaPtr, META_FLOATS * 4)
        wasm.blood_free(quadsPtr, MAX_QUADS * 80)
        wasm.blood_free(glyphsPtr, MAX_GLYPHS * 32)
      })
      const mem = () => wasm.memory.buffer
      const runsView = () => new Float32Array(mem(), runsPtr, MAX_RUNS * RUN_FLOATS)
      const textsView = () => new Uint8Array(mem(), textsPtr, TEXT_BYTES)
      const metaView = () => new Float32Array(mem(), metaPtr, META_FLOATS)

      // GPU pipelines.
      const blend: GPUBlendState = {
        color: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
        alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
      }
      const uniformBuf = device.createBuffer({ size: 16, usage: BUFFER_UNIFORM | BUFFER_COPY_DST })
      const quadBuf = device.createBuffer({ size: MAX_QUADS * 80, usage: BUFFER_STORAGE | BUFFER_COPY_DST })
      const glyphBuf = device.createBuffer({ size: MAX_GLYPHS * 32, usage: BUFFER_STORAGE | BUFFER_COPY_DST })
      const maskBuf = device.createBuffer({ size: MASKS * 16, usage: BUFFER_STORAGE | BUFFER_COPY_DST })
      const quadLayout = device.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: STAGE_VERTEX | STAGE_FRAGMENT, buffer: { type: "uniform" } },
          { binding: 1, visibility: STAGE_VERTEX | STAGE_FRAGMENT, buffer: { type: "read-only-storage" } },
        ],
      })
      const glyphLayout = device.createBindGroupLayout({
        entries: [
          { binding: 0, visibility: STAGE_VERTEX | STAGE_FRAGMENT, buffer: { type: "uniform" } },
          { binding: 1, visibility: STAGE_VERTEX | STAGE_FRAGMENT, buffer: { type: "read-only-storage" } },
          { binding: 2, visibility: STAGE_FRAGMENT, buffer: { type: "read-only-storage" } },
          { binding: 3, visibility: STAGE_FRAGMENT, texture: { sampleType: "float" } },
          { binding: 4, visibility: STAGE_FRAGMENT, sampler: { type: "filtering" } },
        ],
      })
      const barModule = device.createShaderModule({ code: BAR_WGSL })
      const glyphModule = device.createShaderModule({ code: GLYPH_WGSL })
      const quadPipeline = device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: [quadLayout] }),
        vertex: { module: barModule, entryPoint: "vs" },
        fragment: { module: barModule, entryPoint: "fs", targets: [{ format, blend }] },
        primitive: { topology: "triangle-list" },
      })
      const glyphPipeline = device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: [glyphLayout] }),
        vertex: { module: glyphModule, entryPoint: "vs" },
        fragment: { module: glyphModule, entryPoint: "fs", targets: [{ format, blend }] },
        primitive: { topology: "triangle-list" },
      })
      const sampler = device.createSampler({ magFilter: "linear", minFilter: "linear" })
      const quadBind = device.createBindGroup({
        layout: quadLayout,
        entries: [{ binding: 0, resource: { buffer: uniformBuf } }, { binding: 1, resource: { buffer: quadBuf } }],
      })

      let atlas: Atlas | null = null
      let atlasTex: GPUTexture | null = null
      let glyphBind: GPUBindGroup | null = null
      cleanup.push(() => { atlasTex?.destroy(); uniformBuf.destroy(); quadBuf.destroy(); glyphBuf.destroy(); maskBuf.destroy() })

      const ensureAtlas = (dpr: number) => {
        if (atlas && atlas.dpr === dpr) return
        atlas = bakeAtlas(dpr)
        atlasTex?.destroy()
        atlasTex = device.createTexture({
          size: { width: atlas.width, height: atlas.height },
          format: "rgba8unorm",
          usage: TEX_BINDING | TEX_COPY_DST | TEX_RENDER_ATTACHMENT,
        })
        device.queue.copyExternalImageToTexture({ source: atlas.source }, { texture: atlasTex }, { width: atlas.width, height: atlas.height })
        glyphBind = device.createBindGroup({
          layout: glyphLayout,
          entries: [
            { binding: 0, resource: { buffer: uniformBuf } },
            { binding: 1, resource: { buffer: glyphBuf } },
            { binding: 2, resource: { buffer: maskBuf } },
            { binding: 3, resource: atlasTex.createView() },
            { binding: 4, resource: sampler },
          ],
        })
      }

      // Layout: meta for Blood, masks for the shader, both rewritten only on resize.
      let layout = layoutFor(1, 9.3)
      let dpr = 1
      const cssH = SLOTS * ROW_H
      const relayout = () => {
        dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1))
        ensureAtlas(dpr)
        const width = Math.max(1, wrap.getBoundingClientRect().width)
        layout = layoutFor(width, atlas!.fonts[0].adv)
        const pw = Math.max(1, Math.round(width * dpr))
        const ph = Math.max(1, Math.round(cssH * dpr))
        if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph }
        const [f0, f1] = atlas!.fonts
        const meta = metaView()
        meta.set([
          width, ROW_H, layout.barX, layout.barW, dpr, BAR_HALF, f1.line, 0.0042,
          f0.adv, f0.cellW, f0.cellH, f0.pen, f0.texW, f0.texH, f0.row0, f0.line * FACE_TRAVEL,
          f1.adv, f1.cellW, f1.cellH, f1.pen, f1.texW, f1.texH, f1.row0, f1.line * FACE_TRAVEL,
          SLOTS, -4,
        ])
        const masks = new Float32Array(MASKS * 4)
        for (let r = 0; r < SLOTS; r++) {
          const cy = r * ROW_H + ROW_H / 2
          FONTS.forEach((px, f) => {
            const box = px * (LINE + 2 * ROLL_PAD)
            masks.set([cy, box * 0.22, box * 0.22, 0], (r * 2 + f) * 4)
          })
          masks.set([cy, f1.line / 2 - FONTS[1] * DIGIT_EDGE, FONTS[1] * DIGIT_EDGE, 0], (12 + r) * 4)
        }
        device.queue.writeBuffer(maskBuf, 0, masks)
        serialized = -1
      }

      // Runs: every ticker's runs as 16-float records, rebuilt only when a run appears or goes.
      let serialized = -1
      let runCount = 0
      let textLen = 0
      const serialize = () => {
        const out = runsView()
        const bytes = textsView()
        runCount = 0
        textLen = 0
        text.rows.forEach((row, r) => {
          const cy = r * ROW_H + ROW_H / 2
          const cells: Array<[Ticker, number, number]> = [[row.label, 0, 0], [row.gain, 1, 1], [row.blood, 2, 1], [row.rival, 3, 1]]
          for (const [ticker, col, font] of cells) {
            const anchor = layout.anchors[col]!
            if (anchor < 0) continue
            for (const run of ticker.runs()) {
              if (runCount >= MAX_RUNS) return
              const chars = [...run.text]
              if (textLen + chars.length > TEXT_BYTES) return
              const o = runCount * RUN_FLOATS
              out[o] = anchor; out[o + 1] = cy; out[o + 2] = run.xTrack; out[o + 3] = run.xStatic
              out[o + 4] = ticker.reel; out[o + 5] = run.face; out[o + 6] = run.wheel; out[o + 7] = run.alpha
              out[o + 8] = run.lift; out[o + 9] = font; out[o + 10] = ticker.ink; out[o + 11] = r
              out[o + 12] = textLen; out[o + 13] = chars.length; out[o + 14] = 0; out[o + 15] = 0
              for (const ch of chars) bytes[textLen++] = glyphByte(ch)
              runCount++
            }
          }
        })
        serialized = text.version
      }

      const emit = () => wasm.blood_chart_emit(
        bars.ptr, bars.len, pool.ptr, pool.liveLen, runsPtr, runCount * RUN_FLOATS, runCount,
        textsPtr, textLen, metaPtr, META_FLOATS, quadsPtr, MAX_QUADS, glyphsPtr, MAX_GLYPHS,
      ) >>> 0

      // Data: a new tab sends every ticker and bar to its next target, once.
      let appliedKey = latest.current.waveKey
      let waveStart = -1
      const applyIfChanged = (now: number) => {
        const cur = latest.current
        if (cur.waveKey === appliedKey) return
        appliedKey = cur.waveKey
        text.apply(cur.rows, cur.dir, cur.motion)
        bars.setTargets(cur.rows)
        waveStart = now
      }

      const uni = new Float32Array(4)
      const t0 = performance.now()
      let lastQuads = 0
      let lastGlyphs = 0
      const frame = (now: number, dt: number) => {
        applyIfChanged(now)
        pool.step(dt)
        bars.step(dt, waveStart < 0 ? 99 : (now - waveStart) / 1000, latest.current.motion.bar, latest.current.motion.stagger)
        if (serialized !== text.version) serialize()
        const packed = emit()
        const quadCount = Math.min(packed >>> 16, MAX_QUADS)
        const glyphCount = Math.min(packed & 0xffff, MAX_GLYPHS)
        lastQuads = quadCount
        lastGlyphs = glyphCount
        uni[0] = layout.width; uni[1] = cssH; uni[2] = dpr; uni[3] = ((now - t0) / 1000) + 1.5
        device.queue.writeBuffer(uniformBuf, 0, uni)
        if (quadCount > 0) device.queue.writeBuffer(quadBuf, 0, mem(), quadsPtr, quadCount * 80)
        if (glyphCount > 0) device.queue.writeBuffer(glyphBuf, 0, mem(), glyphsPtr, glyphCount * 32)
        const encoder = device.createCommandEncoder()
        const pass = encoder.beginRenderPass({
          colorAttachments: [{ view: context.getCurrentTexture().createView(), clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: "clear", storeOp: "store" }],
        })
        if (quadCount > 0) { pass.setPipeline(quadPipeline); pass.setBindGroup(0, quadBind); pass.draw(6, quadCount) }
        if (glyphCount > 0 && glyphBind) { pass.setPipeline(glyphPipeline); pass.setBindGroup(0, glyphBind); pass.draw(6, glyphCount) }
        pass.end()
        device.queue.submit([encoder.finish()])
      }

      // Honest timing under a coarse performance.now(): Blood frames at dt = 0 (which move nothing
      // but walk every live track) and encodes, each repeated for at least 1.5 ms and averaged.
      let lastProbe = 0
      const probe = (now: number) => {
        if (now - lastProbe < 700) return
        lastProbe = now
        const batch = (fn: () => void) => {
          let n = 0
          const a = performance.now()
          let t = a
          do { for (let k = 0; k < 50; k++) fn(); n += 50; t = performance.now() } while (t - a < 1.5 && n < 20000)
          return ((t - a) * 1000) / n
        }
        const stepUs = batch(() => { pool.step(0); bars.step(0, 99, latest.current.motion.bar) })
        const emitUs = batch(() => { emit() })
        latest.current.onTelemetry?.({
          stepUs,
          emitUs,
          quads: lastQuads,
          glyphs: lastGlyphs,
          runs: runCount,
          backend: "webgpu",
          wasmBytes: motionWasm.wasmBytes,
        })
      }

      relayout()
      serialize()
      const ro = new ResizeObserver(() => relayout())
      ro.observe(wrap)
      cleanup.push(() => ro.disconnect())
      let visible = true
      const io = new IntersectionObserver(e => { visible = e[0]?.isIntersecting ?? true })
      io.observe(canvas)
      cleanup.push(() => io.disconnect())

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      let last = performance.now()
      const tick = (now: number) => {
        const dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000))
        last = now
        if (visible && !document.hidden) {
          frame(now, reduced ? 10 : dt)
          probe(now)
        }
        raf = requestAnimationFrame(tick)
      }
      setStatus("live")
      raf = requestAnimationFrame(tick)
    })().catch(() => fail())

    return () => {
      disposed = true
      cancelAnimationFrame(raf)
      for (const fn of cleanup.reverse()) fn()
    }
  }, [])

  return (
    <div ref={wrapRef} className="bm-gpu" style={{ height: SLOTS * ROW_H }}>
      <canvas ref={canvasRef} aria-hidden="true" style={{ opacity: status === "live" ? 1 : 0 }} />
      {status === "unsupported" && (
        <div className="bm-gpu-none">
          <span>webgpu unavailable</span>
          <span>this browser exposes no WebGPU adapter; the DOM chart below runs on the same Blood springs.</span>
        </div>
      )}
    </div>
  )
}