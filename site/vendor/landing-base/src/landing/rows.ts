import type { RowSpec } from "./BenchCharts"

/*
 * A chart row from one measured pair. Every ratio and every bar is worked out from the two
 * numbers as the chart prints them (rounded to their shown decimals), so dividing what a reader
 * sees always gives the gain beside it.
 */

/** A number as the chart prints it. */
const shown = (n: number, d: number): number => Number(n.toFixed(d))

export interface PairOpts {
  /** Decimals of both values (2), of the rival's alone (`rd`), and of the gain (`gd`, 2). */
  d?: number; rd?: number; gd?: number
  unit?: string; win?: string; lose?: string
  /** The gain itself, for a row that is not one pair of numbers (a geomean of ratios). */
  gain?: RowSpec["gain"]
}

/**
 * One pair where less is better (time, memory, size). Blood's bar is its share of the rival's.
 * Where Blood is behind, the bar is full and hatched, and a tick marks where the rival stopped.
 */
export function pair(label: string, b: number, r: number, opts: PairOpts = {}): RowSpec {
  const { d = 2, unit = " ms", win = "× faster", lose = "× slower" } = opts
  const rd = opts.rd ?? d
  const bs = shown(b, d), rs = shown(r, rd)
  const loss = bs > rs
  return {
    label,
    frac: loss ? 1 : bs / rs,
    loss: loss || undefined,
    rivalMark: loss ? rs / bs : undefined,
    gain: opts.gain ?? { n: loss ? bs / rs : rs / bs, d: opts.gd ?? 2, suffix: loss ? lose : win },
    bloodVal: { n: b, d, suffix: unit },
    rivalVal: { n: r, d: rd, suffix: unit },
  }
}

/** One pair of throughputs, where more is better: the bar is the rival's share of Blood's. */
export function rate(label: string, b: number, r: number, opts: PairOpts = {}): RowSpec {
  const { d = 1, unit = " mb/s", win = "× faster", lose = "× slower" } = opts
  const rd = opts.rd ?? d
  const bs = shown(b, d), rs = shown(r, rd)
  const loss = bs < rs
  return {
    label,
    frac: loss ? 1 : rs / bs,
    loss: loss || undefined,
    rivalMark: loss ? bs / rs : undefined,
    gain: opts.gain ?? { n: loss ? rs / bs : bs / rs, d: opts.gd ?? 2, suffix: loss ? lose : win },
    bloodVal: { n: b, d, suffix: unit },
    rivalVal: { n: r, d: rd, suffix: unit },
  }
}

/** `pair` options for a row of peak memory. */
export const mib = { unit: " mib", win: "× lower", lose: "× higher" }