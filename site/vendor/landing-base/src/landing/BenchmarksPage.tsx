import { type ReactNode, useCallback, useEffect, useState } from "react"
import { type BarDatum, VoidBarsCanvas, useSectionKeys } from "./BenchCharts"
import { BCSV } from "./benchSpecs"
import { Tabs } from "./FeatureSections"
import { InkFieldBg } from "./InkFieldBg"
import { BloodLockup, OutArrow, SheetFooter } from "./sheet"
import "./landing.css"

interface BvrRow {
  n: number
  name: string
  blood: number
  std: number
  crates: number
  mi: number
  ratioCrates: number
}

const BVR41: BvrRow[] = [
  { n: 1,  name: "vec_sum_i64",       blood: 0.77,   std: 0.75,   crates: 0.75,   mi: 0.74,   ratioCrates: 1.017 },
  { n: 2,  name: "bytes_eq",          blood: 0.22,   std: 0.22,   crates: 0.24,   mi: 0.24,   ratioCrates: 0.920 },
  { n: 3,  name: "str_split_lines",   blood: 0.69,   std: 2.25,   crates: 0.91,   mi: 0.96,   ratioCrates: 0.760 },
  { n: 4,  name: "u64_to_str",        blood: 102.80, std: 99.59,  crates: 47.17,  mi: 46.85,  ratioCrates: 2.179 },
  { n: 5,  name: "str_to_u64",        blood: 1.97,   std: 2.86,   crates: 2.27,   mi: 2.29,   ratioCrates: 0.870 },
  { n: 6,  name: "hex_encode",        blood: 0.12,   std: 2.40,   crates: 0.12,   mi: 0.12,   ratioCrates: 1.010 },
  { n: 7,  name: "hex_decode",        blood: 0.23,   std: 4.38,   crates: 0.21,   mi: 0.21,   ratioCrates: 1.102 },
  { n: 8,  name: "json_parse",        blood: 2.93,   std: 7.14,   crates: 6.49,   mi: 3.90,   ratioCrates: 0.451 },
  { n: 9,  name: "blake3_16mb",       blood: 6.22,   std: 34.64,  crates: 3.19,   mi: 3.31,   ratioCrates: 1.949 },
  { n: 10, name: "arena_alloc_20k",   blood: 0.06,   std: 0.05,   crates: 0.05,   mi: 0.05,   ratioCrates: 1.147 },
  { n: 11, name: "interner_100k",     blood: 1.42,   std: 4.04,   crates: 1.15,   mi: 1.10,   ratioCrates: 1.231 },
  { n: 12, name: "bitset_and",        blood: 0.08,   std: 0.13,   crates: 0.07,   mi: 0.07,   ratioCrates: 1.166 },
  { n: 13, name: "map_u64_lookup",    blood: 0.90,   std: 4.42,   crates: 0.75,   mi: 0.73,   ratioCrates: 1.199 },
  { n: 14, name: "map_str_insert",    blood: 1.28,   std: 2.73,   crates: 1.02,   mi: 1.00,   ratioCrates: 1.256 },
  { n: 15, name: "diff_10k",          blood: 3.34,   std: 3.92,   crates: 3.87,   mi: 4.13,   ratioCrates: 0.861 },
  { n: 16, name: "str_push",          blood: 0.66,   std: 1.41,   crates: 0.59,   mi: 0.57,   ratioCrates: 1.122 },
  { n: 17, name: "map_count_words",   blood: 11.64,  std: 75.43,  crates: 13.05,  mi: 12.48,  ratioCrates: 0.892 },
  { n: 18, name: "vec_sort_str",      blood: 2.08,   std: 3.76,   crates: 3.93,   mi: 2.88,   ratioCrates: 0.530 },
  { n: 19, name: "str_join",          blood: 5.08,   std: 7.78,   crates: 6.77,   mi: 6.50,   ratioCrates: 0.750 },
  { n: 20, name: "vec_sort_u64",      blood: 1.88,   std: 3.07,   crates: 1.44,   mi: 1.49,   ratioCrates: 1.301 },
  { n: 21, name: "bytes_push",        blood: 1.64,   std: 3.39,   crates: 2.22,   mi: 2.41,   ratioCrates: 0.741 },
  { n: 22, name: "map_insert_u64",    blood: 22.16,  std: 198.06, crates: 55.96,  mi: 55.84,  ratioCrates: 0.396 },
  { n: 23, name: "vec_index_write",   blood: 1.10,   std: 1.14,   crates: 1.15,   mi: 1.15,   ratioCrates: 0.959 },
  { n: 24, name: "vec_push_pop",      blood: 3.04,   std: 18.20,  crates: 17.39,  mi: 6.16,   ratioCrates: 0.175 },
  { n: 25, name: "vec_push",          blood: 1.26,   std: 15.27,  crates: 15.46,  mi: 4.30,   ratioCrates: 0.081 },
  { n: 26, name: "heapsort",          blood: 108.91, std: 115.36, crates: 116.23, mi: 119.29, ratioCrates: 0.937 },
  { n: 27, name: "nbody",             blood: 78.54,  std: 88.43,  crates: 89.38,  mi: 90.08,  ratioCrates: 0.879 },
  { n: 28, name: "particles",         blood: 71.39,  std: 76.72,  crates: 78.71,  mi: 71.01,  ratioCrates: 0.907 },
  { n: 29, name: "hashmap",           blood: 8.06,   std: 7.73,   crates: 7.70,   mi: 7.53,   ratioCrates: 1.046 },
  { n: 30, name: "ast_enum_fold",     blood: 3.71,   std: 3.71,   crates: 3.70,   mi: 3.65,   ratioCrates: 1.003 },
  { n: 31, name: "closure_hof_chain", blood: 1.04,   std: 1.09,   crates: 1.10,   mi: 1.06,   ratioCrates: 0.943 },
  { n: 32, name: "fails_propagate",   blood: 4.50,   std: 3.95,   crates: 3.95,   mi: 3.89,   ratioCrates: 1.140 },
  { n: 33, name: "service_dispatch",  blood: 6.92,   std: 6.89,   crates: 6.91,   mi: 6.88,   ratioCrates: 1.002 },
  { n: 34, name: "alloc_churn_mixed", blood: 23.62,  std: 32.76,  crates: 30.65,  mi: 22.80,  ratioCrates: 0.770 },
  { n: 35, name: "nested_map_vec",    blood: 8.77,   std: 12.42,  crates: 9.09,   mi: 8.42,   ratioCrates: 0.965 },
  { n: 36, name: "bytes_find_any",    blood: 12.23,  std: 102.17, crates: 11.54,  mi: 11.57,  ratioCrates: 1.060 },
  { n: 37, name: "utf8_validate_16m", blood: 0.78,   std: 13.87,  crates: 0.93,   mi: 0.94,   ratioCrates: 0.835 },
  { n: 38, name: "f64_parse_and_fmt", blood: 5.22,   std: 11.42,  crates: 5.92,   mi: 5.93,   ratioCrates: 0.881 },
  { n: 39, name: "wire_varint_codec", blood: 12.25,  std: 11.93,  crates: 11.72,  mi: 11.93,  ratioCrates: 1.045 },
  { n: 40, name: "zstd_decompress",   blood: 6.45,   std: 13.44,  crates: 3.90,   mi: 3.81,   ratioCrates: 1.654 },
  { n: 41, name: "sha256_16mb",       blood: 9.25,   std: 53.38,  crates: 9.16,   mi: 9.22,   ratioCrates: 1.010 },
]

type BvrFilter = "all" | "wins" | "losses"
type Section = "why" | "wasm" | "suite" | "tools"

const SECTIONS: [Section, string][] = [
  ["why", "why blood is fast"],
  ["wasm", "wasm32 duel"],
  ["suite", "41-program suite"],
  ["tools", "all tools"],
]

const FILTER_TABS: [BvrFilter, string][] = [
  ["all", "all 41"],
  ["wins", "blood wins (21)"],
  ["losses", "rust wins / ties (20)"],
]

function MiniIcon({ children }: { children: ReactNode }) {
  return (
    <svg className="bp-ico" width={15} height={15} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="square" aria-hidden="true">
      {children}
    </svg>
  )
}

export function WhyItem({ icon, title, desc }: { icon: ReactNode; title: string; desc: string }) {
  return (
    <div className="bp-why-item">
      <MiniIcon>{icon}</MiniIcon>
      <div>
        <div className="bp-why-title">{title}</div>
        <div className="bp-why-desc">{desc}</div>
      </div>
    </div>
  )
}

const HASH_REDIRECTS: Record<string, string> = {
  bgrep: "/bgrep",
  bcsv: "/bcsv",
  token: "/btoken",
}

function sectionFromHash(): Section {
  if (typeof window === "undefined") return "why"
  const h = window.location.hash.slice(1)
  return SECTIONS.find(([id]) => id === h)?.[0] ?? "why"
}

export function BenchmarksPage() {
  const [sec, setSec] = useState<Section>("why")
  const [filter, setFilter] = useState<BvrFilter>("all")
  useSectionKeys()

  useEffect(() => {
    const read = () => {
      const h = window.location.hash.slice(1)
      if (h in HASH_REDIRECTS) { window.location.replace(HASH_REDIRECTS[h]!); return }
      setSec(sectionFromHash())
    }
    read()
    window.addEventListener("hashchange", read)
    window.addEventListener("popstate", read)
    return () => {
      window.removeEventListener("hashchange", read)
      window.removeEventListener("popstate", read)
    }
  }, [])

  const go = useCallback((next: Section) => {
    setSec(next)
    if (window.location.hash !== `#${next}`) window.history.pushState(null, "", `#${next}`)
  }, [])

  const shownBvr = filter === "all"
    ? BVR41
    : filter === "wins"
      ? [...BVR41].filter(r => r.ratioCrates < 1).sort((a, b) => a.ratioCrates - b.ratioCrates)
      : [...BVR41].filter(r => r.ratioCrates >= 1).sort((a, b) => b.ratioCrates - a.ratioCrates)

  const bvrBars: BarDatum[] = shownBvr.map(r => {
    const win = r.ratioCrates < 1
    return {
      frac: win ? r.ratioCrates : 1,
      loss: !win,
      rivalMark: !win ? Math.max(0.05, Math.min(0.99, 1 / r.ratioCrates)) : undefined,
    }
  })

  return (
    <div className="blood-sheet bs-has-ink bs-full">
      <main className="bs-wide-main">
        <header className="bs-hero">
          <InkFieldBg />
          <BloodLockup href="/" />
          <h1 className="bs-sr-only">Blood benchmarks</h1>
          <div className="bs-hero-sub">
            <p className="bs-hero-lead">
              every measured number, rival version, hardware setup and honest loss behind the homepage — all pure safe Blood with <code>0 unsafe</code> and checksum parity before timing.
            </p>
            <Tabs items={SECTIONS} value={sec} onChange={go} label="Benchmark sections" />
          </div>
        </header>

        {/* Why Blood is fast */}
        {sec === "why" && (
          <section className="bs-band bs-band-first" aria-label="Why Blood is fast">
            <div className="bs-rail">
              <h2>why blood is fast</h2>
              <p>native LLVM codegen with zero GC, zero <code>unsafe</code>, and bounds/overflow checks proved away at compile time.</p>
              <a className="bs-rail-link" href="/bgrep">bgrep benchmarks →</a>
            </div>
            <div className="bs-body">
              <div className="bp-why-grid">
                <div className="bp-why-col">
                  <h3>language &amp; compiler</h3>
                  <WhyItem
                    icon={<><rect x="2" y="4" width="12" height="8" /><line x1="6" y1="4" x2="6" y2="12" /><line x1="10" y1="4" x2="10" y2="12" /></>}
                    title="23-byte inline str"
                    desc="short strings live inline with zero heap allocation or allocator traffic"
                  />
                  <WhyItem
                    icon={<><path d="M2 12V4h12v8" /><line x1="2" y1="12" x2="14" y2="12" /></>}
                    title="region scratch arenas"
                    desc="deterministic bump memory freed at scope exit — no GC, no refcounts"
                  />
                  <WhyItem
                    icon={<><line x1="2" y1="4" x2="14" y2="4" /><line x1="2" y1="8" x2="14" y2="8" /><line x1="2" y1="12" x2="14" y2="12" /></>}
                    title="safe portable std.simd"
                    desc="SIMD vectors are ordinary values with zero unsafe blocks"
                  />
                  <WhyItem
                    icon={<><path d="M8 2l5 2v4c0 3-2 5-5 6-3-1-5-3-5-6V4l5-2z" /><path d="M5.5 8l1.7 1.7 3.3-3.4" /></>}
                    title="static prove pass"
                    desc="loop guards discharge bounds and overflow traps at compile time"
                  />
                </div>
                <div className="bp-why-col">
                  <h3>paired algorithms</h3>
                  <WhyItem
                    icon={<><path d="M2 5h8M2 8h12M2 11h9" /><polyline points="11 6 14 8 11 10" /></>}
                    title="per-file parallel pread"
                    desc="streams 128–256 KiB chunks across cores without faulting whole files"
                  />
                  <WhyItem
                    icon={<><path d="M3 4c2 0 4 4 6 4s4-4 4-4" /><path d="M3 12c2 0 4-4 6-4s4 4 4 4" /></>}
                    title="SIMD prefix-XOR CSV"
                    desc="branchless quote and delimiter masks over 64-byte blocks"
                  />
                  <WhyItem
                    icon={<><circle cx="8" cy="3.5" r="1.5" /><circle cx="4" cy="12.5" r="1.5" /><circle cx="12" cy="12.5" r="1.5" /><line x1="7.3" y1="5" x2="4.7" y2="10.5" /><line x1="8.7" y1="5" x2="11.3" y2="10.5" /></>}
                    title="lock-free LIFO walk"
                    desc="work-stealing directory traversal shared by bgrep, bfd, and bdu"
                  />
                  <WhyItem
                    icon={<><rect x="2" y="3" width="12" height="10" /><line x1="2" y1="7" x2="14" y2="7" /><circle cx="5" cy="10" r="0.8" fill="currentColor" /></>}
                    title="zero-copy .btok mmap"
                    desc="0.3 ms cold tokenizer startup with mandatory BLAKE3 verification"
                  />
                </div>
              </div>
            </div>
          </section>
        )}

        {/* WebAssembly 6-kernel duel */}
        {sec === "wasm" && (
          <section className="bs-band bs-band-first" aria-label="WebAssembly duel">
            <div className="bs-rail">
              <h2>webassembly duel</h2>
              <p>6-kernel pure <code>0 unsafe</code> Blood vs Rust <code>wasm32</code> duel — both compiled with <code>+simd128</code>, zero JS imports, and no <code>wasm-opt</code>.</p>
              <a className="bs-rail-link" href="/wasm-motion">inspect blood_motion.wasm →</a>
            </div>
            <div className="bs-body">
              <dl className="bg-caveats">
                <div>
                  <dt>module size</dt>
                  <dd>174.1 KB raw / 58.7 KB gz vs Rust 255.5 / 95.6 KB (31.9% / 38.7% smaller)</dd>
                </div>
                <div>
                  <dt>bun / jsc (6 of 6)</dt>
                  <dd>csv_parse 1.11× · csv_count 1.52× · regex_teddy 11.7× · json 1.12× · sha256 1.40× · blake3 1.02×</dd>
                </div>
                <div>
                  <dt>node / v8 (4W · 1T · 1L)</dt>
                  <dd>csv_count 1.19× · regex_teddy 12.4× · json 1.03× · sha256 1.07× · blake3 0.99× (tie)</dd>
                </div>
                <div>
                  <dt>honest gap</dt>
                  <dd>csv_parse is 0.94× on V8 (1.11× on Bun/JSC); u32x4 blake3 beats Rust wasm32_simd on Bun (1,521 vs 1,493 MB/s)</dd>
                </div>
                <div>
                  <dt>site motion engine</dt>
                  <dd><code>blood_motion.wasm</code> (18 KB gz, 0 imports, 0 unsafe) drives every spring, bar wave, and ink field on this page</dd>
                </div>
              </dl>
            </div>
          </section>
        )}

        {/* 41-program suite */}
        {sec === "suite" && (
          <section className="bs-band bs-band-first" aria-label="41-program suite">
            <div className="bs-rail">
              <h2>41-program suite</h2>
              <p><code>blood 0.0.1</code> vs <code>rustc 1.100.0</code> on AMD EPYC 9554P, 1 pinned core, matched <code>x86-64-v3</code>, 9 interleaved passes × <code>med5</code> (4,756/4,756 checksums).</p>
              <div className="bp-rail-facts">
                <div><span>geomean</span>0.43× vs std (32/41) · 0.88× vs crates glibc (21/41) · 0.96× vs crates+mi (19/41)</div>
                <div><span>service_dispatch</span>6.92 ms Blood vs 6.91 ms Rust static generic (1.002× — zero runtime cost)</div>
                <div><span>biggest gaps</span><code>u64_to_str</code> (2.18×), <code>blake3</code> (1.95× vs AVX-512), <code>zstd</code> (1.65× vs C libzstd)</div>
              </div>
            </div>
            <div className="bs-body">
              <div className="bs-charts-head bs-charts-head-only">
                <Tabs items={FILTER_TABS} value={filter} onChange={setFilter} label="Suite filter" />
              </div>

              <div className="bp-caustic-table">
                <div className="bp-bvr-grid bp-head">
                  <span>#</span>
                  <span>benchmark</span>
                  <span className="bp-bar-head"><span>blood</span><span>crates (100%)</span></span>
                  <span className="bp-r">ratio</span>
                  <span className="bp-r">blood</span>
                  <span className="bp-r">crates</span>
                  <span className="bp-r">crates+mi</span>
                  <span className="bp-r">std</span>
                </div>
                <div className="bp-ct-stage" style={{ height: shownBvr.length * 32 }}>
                  <div className="bp-bvr-grid bp-ct-anchor">
                    <div /><div />
                    <VoidBarsCanvas rows={bvrBars} waveKey={filter} rowH={32} maxSlots={shownBvr.length} barHalfH={4.6} />
                    <div /><div /><div /><div /><div />
                  </div>
                  <div className="bp-ct-rows">
                    {shownBvr.map(r => {
                      const win = r.ratioCrates < 1
                      return (
                        <div key={r.n} className="bp-bvr-grid bp-ct-row" style={{ height: 32 }}>
                          <span className="bp-dim">{String(r.n).padStart(2, "0")}</span>
                          <span className="bp-lbl">{r.name}</span>
                          <span aria-hidden="true" />
                          <span className={`bp-r ${win ? "bp-red" : "bp-dim"}`}>{r.ratioCrates.toFixed(2)}×</span>
                          <span className="bp-r bp-hi">{r.blood.toFixed(2)}</span>
                          <span className="bp-r bp-dim">{r.crates.toFixed(2)}</span>
                          <span className="bp-r bp-dim">{r.mi.toFixed(2)}</span>
                          <span className="bp-r bp-dim">{r.std.toFixed(2)}</span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
              <div className="bs-foot">
                <span className="bs-foot-left">ratio = blood / crates (&lt; 1.00× = blood wins · ms)</span>
              </div>
            </div>
          </section>
        )}

        {/* All standalone tool pages */}
        {sec === "tools" && (
          <section className="bs-band bs-band-first" aria-label="Dedicated tool benchmarks">
            <div className="bs-rail">
              <h2>tool benchmarks</h2>
              <p>every standalone Blood tool has its own page with full methodology, rival flags, checksums, and honest gaps.</p>
            </div>
            <div className="bs-body">
              <dl className="bg-caveats">
                <div><dt><a className="bs-idea-link" href="/bgrep">bgrep →</a></dt><dd>1.25–1.99× faster than ripgrep 16.0 on M5 Max · 1.4–1.8× lower peak RSS · 2.16× smaller stripped binary</dd></div>
                <div><dt><a className="bs-idea-link" href="/bcsv">bcsv →</a></dt><dd>100% sweep vs BurntSushi/csv (3.20×) and unsafe AVX2 Rust ({BCSV.avx2.rows[0]?.gain.text ?? "1.33× faster"}) · 70/70 checksums</dd></div>
                <div><dt><a className="bs-idea-link" href="/btoken">btoken →</a></dt><dd>0.3 ms cold vocab start (~360× vs tiktoken) · 762 MB/s 8-core BPE · 16/16 SHA-256 parity</dd></div>
                <div><dt><a className="bs-idea-link" href="/bdu">bdu →</a></dt><dd>2.50× faster than dust, 7.16× faster than du on a 373k-file Linux tree</dd></div>
                <div><dt><a className="bs-idea-link" href="/bfd">bfd →</a></dt><dd>1.21–1.56× faster than fd 10.5.2 across 373k files · 23/23 byte-exact sorted</dd></div>
                <div><dt><a className="bs-idea-link" href="/btoml">btoml →</a></dt><dd>2.2–5.1× faster than toml-rs, toml++, and toml_edit · 679/679 toml-test 1.0</dd></div>
                <div><dt><a className="bs-idea-link" href="/bdiff">bdiff →</a></dt><dd>0.46 ms 5 MiB fuzzy edit · 227/227 round-trip · 99/99 poison tests</dd></div>
                <div><dt><a className="bs-idea-link" href="/1brc">1brc →</a></dt><dd>1.563 s (8.83 GB/s) on 1 billion rows · faster than C11, within 1.7% of unsafe AVX2 Rust</dd></div>
              </dl>
            </div>
          </section>
        )}
      </main>

      <SheetFooter />
    </div>
  )
}