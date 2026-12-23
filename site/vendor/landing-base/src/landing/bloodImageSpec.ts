import type { TabSpec } from "./BenchCharts"
import { mib, pair, rate } from "./rows"

/*
 * /blood-image's chart. Every number is copied from the image rival report. These are library
 * numbers: one call into pkg/image (or the rival library) in a fresh process, timed after the
 * input file is read and before the result is written, in millions of input pixels per second.
 * The blood-image command was not timed. One logical CPU of a Linux x86-64 KVM guest (AMD EPYC
 * 9554P); each rate is the median of five calls on one 3840×2160 photograph.
 */

const mps = { d: 1, unit: " mp/s" }
const mps2 = { d: 1, rd: 2, unit: " mp/s" }
const mib1 = { ...mib, d: 1 }

export type ImageTab = "jpeg" | "webp" | "qoi" | "png" | "resize"
export const IMAGE_TABS: [ImageTab, string][] = [
  ["jpeg", "jpeg"],
  ["webp", "lossless webp"],
  ["qoi", "qoi"],
  ["png", "png"],
  ["resize", "lanczos3 resize"],
]
const detail = { detailLabel: "method ↓", detailHref: "#method" }

export const IMAGE: Record<ImageTab, TabSpec> = {
  jpeg: {
    rivalTitle: "quality 92 · in-process · mp/s",
    rivalCol: "rival",
    footLeft: "4:2:0 file identical to turbo's, 2,054,620 B",
    ...detail,
    rows: [
      rate("4:2:0 write · libjpeg-turbo", 172.18, 341.60, mps),
      rate("4:2:0 write · jpeg-encoder", 172.18, 133.93, mps),
      rate("4:2:0 read · libjpeg-turbo", 121.99, 219.60, mps),
      rate("4:2:0 read · zune-jpeg", 121.99, 189.07, mps),
      rate("4:4:4 write · libjpeg-turbo", 97.65, 206.43, mps),
    ],
  },
  webp: {
    rivalTitle: "VP8L lossless · in-process · mp/s",
    rivalCol: "rival",
    footLeft: "write rates differ in effort: sizes below",
    ...detail,
    rows: [
      rate("rgb write · image-webp", 117.92, 97.22, mps),
      rate("rgba write · image-webp", 110.10, 91.76, mps),
      rate("rgb write · libwebp m0", 117.92, 3.17, mps2),
      rate("rgb read · libwebp", 46.27, 43.80, mps),
      rate("rgba read · libwebp", 43.15, 44.88, mps),
      rate("rgba read · image-webp", 43.15, 59.16, mps),
    ],
  },
  qoi: {
    rivalTitle: "in-process · mp/s",
    rivalCol: "rival",
    footLeft: "encodes byte-identical to qoi.h",
    ...detail,
    rows: [
      rate("rgb read · qoi.h", 185.84, 123.90, mps),
      rate("rgb read · qoi-rs", 185.84, 157.09, mps),
      rate("rgba read · qoi.h", 173.94, 144.30, mps),
      rate("rgba read · qoi-rs", 173.94, 176.04, mps),
      rate("rgb write · qoi.h", 134.85, 112.19, mps),
      rate("rgba write · qoi-rs", 144.47, 179.74, mps),
    ],
  },
  png: {
    rivalTitle: "in-process · mp/s",
    rivalCol: "rival",
    footLeft: "rgb file 7.4% smaller than png fast's",
    ...detail,
    rows: [
      rate("rgb write · libpng level 6", 88.35, 2.49, mps2),
      rate("rgb write · png fast", 88.35, 102.24, mps),
      rate("rgba write · png fast", 71.21, 103.24, mps),
      rate("rgb read · libpng", 41.22, 57.14, mps),
      rate("rgba read · zune-png", 34.06, 54.68, mps),
    ],
  },
  resize: {
    rivalTitle: "3840×2160 → 1920×1080 · in-process",
    rivalCol: "rival",
    footLeft: "output identical to pillow's; fir's differs",
    ...detail,
    rows: [
      rate("alpha · pillow 13", 133.79, 41.82, mps),
      rate("alpha · fast_image_resize", 133.79, 187.51, mps),
      rate("opaque · pillow 13", 157.62, 40.65, mps),
      rate("opaque · fast_image_resize", 157.62, 351.78, mps),
      pair("alpha peak rss · pillow 13", 57.79, 101.86, mib1),
      pair("alpha peak rss · fir", 57.79, 90.87, mib1),
    ],
  },
}