import { IMAGE, IMAGE_TABS } from "./bloodImageSpec"
import { OutArrow } from "./sheet"
import { Band, type CodeView, CodeDeck, Defs, ToolChart, ToolMasthead, ToolShell, WorksAndLimits } from "./ToolPrimitives"

// Private draft. Not in LIVE_TOOLS and linked from nowhere. Numbers and their sources: bloodImageSpec.ts.

const RUN = {
  build: "blood build blood_image.main -o blood-image",
  probe: "blood-image probe photo.jpg",
  wasm: "blood build image.abi -o blood-image.wasm --cdylib --target wasm32-unknown-unknown",
}

type UseTab = "lib" | "cli" | "wasm"
const USE_TABS: [UseTab, string][] = [["lib", "pkg/image library"], ["cli", "blood-image cli"], ["wasm", "wasm module"]]
const USE: Record<UseTab, CodeView> = {
  lib: {
    tag: "decode · resample · encode",
    panes: [{
      lang: "blood", name: "blood", file: "pkg/image/README.md", fact: "caps: []",
      code: `fn thumbnail(bytes: [u8]) -> Vec<u8> fails { image.Error } {
    let src = image.decode(bytes, image.Caps.default())?
    let thumb = image.resample(src, 320, 180, .Lanczos)?
    image.png_encode(thumb)?
}`,
    }],
    note: <>
      the package's own example. <code>decode</code> returns straight RGBA8; each format has its own encoder, such as{" "}
      <code>jpeg_encode_420(src, 92)</code>. every timing on this page calls the library in process.
    </>,
  },
  cli: {
    tag: "probe · normalize",
    panes: [{
      lang: "sh", name: "sh", file: "apps/blood-image/README.md", fact: "exit 0 · 1 image · 2 usage or i/o",
      code: `blood-image probe photo.png
# {"format":"image/png","width":17,"height":9,"channels":4,"has_alpha":true}

blood-image --max-pixels 50000000 probe scan.jpg
blood-image normalize photo.png`,
    }],
    note: <>
      the command has two verbs. <code>normalize</code> cannot write its output yet: when an image needs resizing or
      re-encoding it says so and exits 2. the command was not timed.
    </>,
  },
  wasm: {
    tag: "no imports",
    panes: [{
      lang: "sh", name: "sh", file: "apps/blood-image/README.md", fact: "img_probe · img_normalize",
      code: `blood build image.abi -o blood-image.wasm \\
  --cdylib --target wasm32-unknown-unknown
node apps/blood-image/test/run.mjs blood-image.wasm
bun apps/blood-image/test/run.mjs blood-image.wasm`,
    }],
    note: <>
      the module imports nothing and exports <code>memory</code>, <code>blood_alloc</code>, <code>blood_free</code>,{" "}
      <code>img_probe</code> and <code>img_normalize</code>. its tests passed under Node 22; it was not timed.
    </>,
  },
}

const WORKS = [
  "decode PNG", "decode JPEG", "decode GIF", "decode WebP (VP8, VP8L, ALPH)", "decode BMP", "decode QOI", "decode PPM",
  "png_encode", "jpeg_encode (4:4:4)", "jpeg_encode_420", "gif_encode (one frame)", "webp_encode (lossless)", "bmp_encode",
  "qoi_encode", "ppm_encode", "resample (Pillow filters)", "resize (Lanczos3)", "gif_open / gif_next",
]

const LIMITS: [string, string][] = [
  ["jpeg speed", "libjpeg-turbo is about twice as fast: 219.60 against 121.99 MP/s reading 4:2:0, 341.60 against 172.18 writing it, and 206.43 against 97.65 writing 4:4:4"],
  ["png speed", "reads at 0.71× (RGB) and 0.62× (RGBA) of zune-png's rate, and writes slower than the png crate's fast preset, though Blood's files are 7.4% smaller"],
  ["lossless webp", "RGBA reads lose to image-webp (0.73×) and libwebp. the fast writer's files are 9.5% (RGB) and 34.7% (RGBA) larger than libwebp's method 3; the write lead is against method 0 and image-webp"],
  ["qoi writes", "the qoi Rust crate writes faster: 147.36 against 134.85 MP/s for RGB and 179.74 against 144.47 for RGBA"],
  ["resize speed", "fast_image_resize is 2.23× faster on the opaque image and 1.40× on the alpha one, but its output differs from Pillow's by up to 4 and 19 levels. Blood's matches Pillow exactly"],
  ["encoders", "jpeg_encode writes 4:4:4; 4:2:0 is jpeg_encode_420. webp_encode writes lossless VP8L only. GIF encodes one frame of at most 256 colors. JPEG and PPM drop alpha"],
  ["decoders", "arithmetic-coded and 12-bit JPEG are refused. 16-bit PNG samples are reduced to 8 bits. no EXIF orientation, gamma correction or ICC transform"],
  ["animation", "decode returns the first frame of a GIF or WebP animation. gif_open and gif_next step through GIF frames; WebP has no frame iterator"],
  ["size limits", "32,000,000 pixels and 4,096 chunks by default; one RGBA raster at most 67,108,864 pixels (256 MiB); a PNG's inflated stream at most 256 MiB; checked before allocating, per structure, not for the whole process"],
  ["cli -o held", "pkg/image normalizes large images in process, but CLI -o output is held: the first output patch widened 0600 file permissions and confused distinct raw path bytes on Linux and macOS. the command and Wasm expose probe and normalize only; Wasm was checked for correctness, not timed"],
  ["one photograph", "every timing is one 3840×2160 photograph, on x86. not a survey of graphics, noise or independent alpha, and no ARM timings"],
]

const NOTES: [string, string][] = [
  ["4:2:0 parity", "238 encodes of random and saturated images, full and partial blocks, at qualities 1, 17, 50, 75, 92, 99 and 100 matched Pillow's libjpeg-turbo 3.2.0 byte for byte. on the photograph at quality 92 both wrote the same 2,054,620 bytes"],
  ["file sizes", "VP8L RGB: Blood 10,183,508 bytes, libwebp method 3 9,303,330, method 0 10,287,384, image-webp 11,163,628. RGBA: 14,379,804, 10,676,538, 14,246,222 and 15,596,024. PNG RGB: Blood 11,991,671, libpng level 6 12,018,709, png fast 12,953,953"],
  ["x86 kernels", "libjpeg-turbo with its SIMD turned off read 4:2:0 at 120.11 MP/s and wrote it at 132.32. fast_image_resize with its x86 dispatch turned off resized the alpha image at 64.31"],
  ["wins", "4 of 16 throughput medians led every rival measured: both lossless WebP writes, the opaque WebP read (by 2.5%) and the opaque QOI read"],
  ["malformed input", "11,362 truncated files, 37,500 mutations and 5,000 random strings were handled under a 768 MiB address-space cap, peaking at 27.98 MiB"],
  ["wasm tests", "under Node 22.18.0: 6,776 structural, 10,000 fuzz, 43 JPEG, 176 PNG decode, 8 PNG encode and 6 resize cases passed"],
]

const METHOD: [string, string][] = [
  ["machine", "one logical CPU of a Linux x86-64 KVM guest, AMD EPYC 9554P"],
  ["timing", "425 fresh processes, one operation each. the timer starts after the input file is read and stops before the result is written, so it includes first-call setup, output allocation and format conversion. median of five calls"],
  ["memory", "whole-process peak RSS from wait4"],
  ["input", "Hannes Röst's Fronalpstock photograph (Wikimedia Commons, CC BY-SA 3.0), cropped and resampled to 3840×2160 with Pillow 13.0.0. the alpha image uses its green channel as alpha"],
  ["c", "libpng 1.6.59 with zlib 1.4, libjpeg-turbo 3.2.1 with SIMD, libwebp 1.6.0, qoi.h. Clang 23 -O3 -march=x86-64-v3"],
  ["rust", "zune-png 0.5.2, zune-jpeg 0.5.15, png 0.18.1, jpeg-encoder 0.7.1, image-webp 0.2.5, qoi 0.4.1, fast_image_resize 6.2.0. rustc 1.100.1, x86-64-v3, thin LTO"],
  ["python", "Pillow 13.0.0, Image.resize with LANCZOS"],
  ["blood", "release build, Clang 23 -O3 -march=x86-64-v3, calling pkg/image directly"],
  ["status", "measured on the patch before it merged. to be re-run on the release binaries, native and Wasm, before publication"],
]

export function BloodImagePage() {
  return (
    <ToolShell>
      <ToolMasthead
        title="blood-image (Blood image codecs)"
        commands={RUN}
        commandsLabel="Build and run"
        lead={<>
          <code>pkg/image</code> decodes and encodes PNG, JPEG, GIF, WebP, BMP, QOI and PPM, and resizes, in Blood. <code>blood-image</code> is a small command and a Wasm module over it.
          <span className="bg-lead-2"> its 4:2:0 JPEG encoder wrote the same bytes as <code>libjpeg-turbo</code> on 238 test images and on a 4K photograph, at about half turbo's speed. every number here is the library in process; the command was not timed.</span>
        </>}
        facts={<>
          <p><span>draft, not released</span><span>238/238 jpeg 4:2:0 byte-exact</span><span>x86-64 timings</span></p>
          <p><a href="https://github.com/anomalyco/blood" target="_blank" rel="noopener">github <OutArrow /></a></p>
        </>}
      />

      <Band
        id="use"
        label="Run it"
        first
        explain
        rail={<>
          <h2>run it</h2>
          <p>the library, the native command and the Wasm module, built from a checkout of the repository.</p>
          <p>each pane is from the package's own README.</p>
        </>}
      >
        <CodeDeck tabs={USE_TABS} views={USE} label="pkg/image, blood-image and its Wasm module" />
      </Band>

      <Band
        id="bench"
        label="Benchmarks"
        rail={<>
          <h2>codec by codec</h2>
          <p>millions of input pixels a second, one call in a fresh process, on one 3840×2160 photograph. each codec has its own tab and its own rivals. a hatched bar is a loss.</p>
          <div className="bp-rail-facts">
            <div className="bg-rivals"><span>c</span><i><code>libjpeg-turbo</code></i><i><code>libpng</code></i><i><code>libwebp</code></i><i><code>qoi.h</code></i></div>
            <div><span>leads</span>4 of 16 throughput medians</div>
          </div>
        </>}
      >
        <ToolChart tabs={IMAGE_TABS} specs={IMAGE} bloodName="pkg/image" ariaLabel="pkg/image against C, Rust and Python image libraries (left and right arrows navigate)" />
      </Band>

      <Band
        id="limits"
        label="What it does and its limits"
        rail={<>
          <h2>limits and losses</h2>
          <p>JPEG and PNG are well behind their C and Rust rivals, and resize trails fast_image_resize. timed codecs: PNG, JPEG, lossless WebP, QOI and Lanczos3 resize.</p>
        </>}
      >
        <WorksAndLimits works={WORKS} limits={LIMITS} notes={NOTES} />
      </Band>

      <Band
        id="method"
        label="Method"
        rail={<>
          <h2>method</h2>
          <p>the timing harness is not published with this draft.</p>
        </>}
      >
        <Defs items={METHOD} />
      </Band>
    </ToolShell>
  )
}