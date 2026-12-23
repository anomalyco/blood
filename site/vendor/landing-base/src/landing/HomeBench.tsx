import { useCallback, useRef, useState } from "react"
import { BCSV, BDIFF, BDU, BFD, BGREP, BRC, BTOKEN, BTOML, SUITE } from "./benchSpecs"
import { ChartDeck, type RowSpec, type TabSpec } from "./BenchCharts"
import { jsBenchSprings, loadBloodMotion } from "./bloodMotion"
import { pair, rate } from "./rows"

/*
 * The home page's benchmark showcase: one tab a tool, each one coherent chart on one machine with
 * a link to the tool's own page, and a last tab that runs Blood's wasm32 in the reader's browser.
 * A tab's rows are the tool page's own rows (benchSpecs), so the two can never disagree.
 */

export type StaticTabId = "bgrep" | "bcsv" | "btoken" | "bdu" | "bfd" | "btoml" | "bdiff" | "brc" | "suite"
type TabId = Exclude<StaticTabId, "suite"> | "wasm"

const TABS: [TabId, string][] = [
  ["bgrep", "bgrep"],
  ["bcsv", "bcsv"],
  ["btoken", "btoken"],
  ["bdu", "bdu"],
  ["bfd", "bfd"],
  ["btoml", "btoml"],
  ["bdiff", "bdiff"],
  ["brc", "1brc"],
  ["wasm", "live wasm"],
]

/** A tool's tab as the home page shows it: its rows, a subtitle that names rival and machine, and the way to its page. */
const home = (spec: TabSpec, rivalTitle: string, footLeft: string, name: string, href: string, rows: RowSpec[] = spec.rows): TabSpec =>
  ({ ...spec, rivalTitle, footLeft, rows, detailLabel: `${name} details`, detailHref: href })

export const STATIC_TABS: Record<StaticTabId, TabSpec> = {
  bgrep: home(BGREP.rg, "", "vs ripgrep 16.0 · m5 max · 7/7 byte-exact", "bgrep", "/bgrep"),
  bcsv: home(BCSV.avx2, "", "vs unsafe avx2 rust · 1 core · 70/70 exact", "bcsv", "/bcsv"),
  btoken: home(BTOKEN.open, "", "vs quicktok (c++) · 8 cores · 16/16 exact", "btoken", "/btoken", [
    pair("load cl100k vocab", 6.39, 111.7, { d: 1, gd: 1 }),
    pair("load o200k vocab", 12.09, 417.0, { d: 1, gd: 1 }),
    rate("agentic-swe · 1 core", 149.1, 64.4),
    rate("tokbench 8 · 1 core", 74.9, 57.3),
    rate("64 docs · 8 threads", 761.6, 630.31, { d: 0 }),
    BTOKEN.batch.rows[2]!,
  ]),
  bdu: home(BDU.linux, "", "vs 5 rivals · 8 cores · 373k files", "bdu", "/bdu"),
  bfd: home(BFD.time, "", "vs fd 10.5.2 · 8 cores · 23/23 byte-exact", "bfd", "/bfd"),
  btoml: home(BTOML.validate, "", "vs toml-rs / toml++ · 679/679 toml-test", "btoml", "/btoml", [
    { ...BTOML.validate.rows[0]!, label: "validate · toml-rs" },
    { ...BTOML.dom.rows[0]!, label: "full dom · toml-rs" },
    { ...BTOML.dom.rows[1]!, label: "full dom · toml++" },
    { ...BTOML.dom.rows[2]!, label: "full dom · toml_edit" },
    { ...BTOML.rss.rows[0]!, label: "peak rss · toml-rs" },
    BTOML.rss.rows[4]!,
  ]),
  bdiff: home(BDIFF.native, "", "vs diff@8.0.4 · 227/227 round-trip", "bdiff", "/bdiff"),
  brc: home(BRC.time, "", "vs c11 & unsafe rust · 1b rows · 0 unsafe", "1brc", "/1brc", [
    ...BRC.time.rows.slice(0, 4),
    ...BRC.size.rows.slice(0, 2),
  ]),
  suite: SUITE,
}

interface WasmExports {
  memory: WebAssembly.Memory
  blood_alloc: (size: number, align: number) => number
  blood_free: (ptr: number, size: number) => void
  blood_csv_count_rows: (ptr: number, len: number) => number
}

function jsCsvCountRows(bytes: Uint8Array): number {
  let rows = 0, inQ = false, fieldHas = false
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!
    if (inQ) {
      if (b === 34) {
        if (i + 1 < bytes.length && bytes[i + 1] === 34) i++
        else inQ = false
      }
    } else {
      if (b === 34) { inQ = true; fieldHas = true }
      else if (b === 10) { rows++; fieldHas = false }
      else if (b !== 13) fieldHas = true
    }
  }
  if (inQ) return -1
  if (fieldHas) rows++
  return rows
}

const WASM_ROWS = 18000

interface Duel { csvW: number; csvJ: number; sprW: number; sprJ: number; rows: number }

/**
 * Runs two real zero-import Blood wasm32 kernels live on the reader's CPU against identical JS:
 * 1) 18,000-row RFC 4180 CSV parser (pkg/csv)
 * 2) 60,000 spring physics ticks (the blood_motion.wasm solver animating this page)
 */
function liveSpec(duel: Duel | null, error: string | null): TabSpec {
  const waiting = (label: string): RowSpec => ({
    label, frac: 0, gain: { text: error ? "—" : "running…" }, bloodVal: { text: "…" }, rivalVal: { text: "…" },
  })
  return {
    rivalTitle: "",
    rivalCol: "javascript",
    footLeft: error
      ? `error: ${error}`
      : "local cpu · wasm32 vs js · 0 imports",
    detailLabel: "wasm32 details",
    detailHref: "/performance#wasm",
    rows: duel
      ? [
          pair("18k csv rows · wasm", duel.csvW, duel.csvJ, { d: 2 }),
          pair("60k springs · wasm", duel.sprW, duel.sprJ, { d: 2 }),
        ]
      : [waiting("18k csv rows · wasm"), waiting("60k springs · wasm")],
  }
}

export function BenchCharts() {
  const [tab, setTab] = useState<TabId>("bgrep")
  const wasmRef = useRef<WasmExports | null>(null)
  const [wasmRunning, setWasmRunning] = useState(false)
  const [duel, setDuel] = useState<Duel | null>(null)
  const [wasmError, setWasmError] = useState<string | null>(null)

  const runWasmDuel = useCallback(async () => {
    setWasmRunning(true)
    setWasmError(null)
    try {
      if (!wasmRef.current) {
        const bytes = await fetch("/wasm/blood_site.wasm").then(r => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`)
          return r.arrayBuffer()
        })
        const { instance } = await WebAssembly.instantiate(bytes, {})
        wasmRef.current = instance.exports as unknown as WasmExports
      }
      const api = wasmRef.current
      const lines: string[] = []
      for (let i = 0; i < WASM_ROWS; i++) {
        lines.push(`${i},"item-${i}, ""verified""",${(i * 17) % 997},blood_pre,ok`)
      }
      const payload = new TextEncoder().encode(lines.join("\n") + "\n")
      const ptr = api.blood_alloc(payload.length, 16)
      new Uint8Array(api.memory.buffer, ptr, payload.length).set(payload)

      const wRows = api.blood_csv_count_rows(ptr, payload.length)
      const jRows = jsCsvCountRows(payload)
      if (wRows !== jRows) throw new Error(`row parity mismatch: ${wRows} vs ${jRows}`)
      await new Promise(r => setTimeout(r, 16))

      let iters = 4
      const tCal = performance.now()
      for (let k = 0; k < iters; k++) api.blood_csv_count_rows(ptr, payload.length)
      iters = Math.max(6, Math.min(120, Math.ceil((48 / Math.max(0.5, performance.now() - tCal)) * iters)))

      const timeW = () => {
        const t0 = performance.now()
        let s = 0
        for (let k = 0; k < iters; k++) s += api.blood_csv_count_rows(ptr, payload.length)
        return { ms: performance.now() - t0, s }
      }
      const timeJ = () => {
        const t0 = performance.now()
        let s = 0
        for (let k = 0; k < iters; k++) s += jsCsvCountRows(payload)
        return { ms: performance.now() - t0, s }
      }

      const w1 = timeW(), j1 = timeJ(), j2 = timeJ(), w2 = timeW()
      api.blood_free(ptr, payload.length)
      const csvW = (w1.ms + w2.ms) / 2 / iters
      const csvJ = (j1.ms + j2.ms) / 2 / iters

      // Second real kernel: 1,000 springs × 60 frames in blood_motion.wasm vs identical JS math
      const motion = await loadBloodMotion()
      const runBatch = (fn: () => number) => {
        fn()
        let reps = 0
        const t0 = performance.now()
        do { fn(); reps++ } while (performance.now() - t0 < 40 && reps < 800)
        return (performance.now() - t0) / reps
      }
      const sw1 = runBatch(() => motion.wasm.blood_bench_springs(1000, 60))
      const sj1 = runBatch(() => jsBenchSprings(1000, 60))
      const sj2 = runBatch(() => jsBenchSprings(1000, 60))
      const sw2 = runBatch(() => motion.wasm.blood_bench_springs(1000, 60))
      setDuel({ csvW, csvJ, sprW: Math.min(sw1, sw2), sprJ: Math.min(sj1, sj2), rows: wRows })
    } catch (err) {
      setWasmError(err instanceof Error ? err.message : String(err))
    } finally {
      setWasmRunning(false)
    }
  }, [])

  const selectTab = useCallback((next: TabId) => {
    setTab(next)
    if (next === "wasm" && !duel && !wasmRunning) void runWasmDuel()
  }, [runWasmDuel, duel, wasmRunning])

  const step = useCallback((delta: 1 | -1) => {
    const idx = TABS.findIndex(([id]) => id === tab)
    selectTab(TABS[(idx + delta + TABS.length) % TABS.length]![0])
  }, [tab, selectTab])

  return (
    <ChartDeck
      tabs={TABS}
      tab={tab}
      active={tab === "wasm" ? liveSpec(duel, wasmError) : STATIC_TABS[tab]}
      onSelect={selectTab}
      onStep={step}
      ariaLabel="Benchmarks, one tab a tool (left and right arrows navigate)"
      action={{ label: "rerun ↻", shown: tab === "wasm", busy: wasmRunning, onClick: runWasmDuel }}
    />
  )
}