# ui-live

Opt-in 1280x800 live and headless UI workload suite and interleaved ABBA runner
over `pkg/ui`. Live backing scale and refresh rate depend on the host display.

`bench/ui-live` is pure Blood apart from a lazy macOS-only GPU power helper
(`gpu_power_mac.c`, resolved with `dlopen`/`dlsym` and linked only under
`ffi.macos`; no native sources compile on Linux, Windows, or Wasm). It depends
on `ui` with `allow_ffi: true` so live runs can open a real `ui.Window` via
`ui.WindowHost`. It is kept separate from `bench/ui`, which runs only headless
workloads with no `WindowHost` or native calls.

## Check, test, and build

`bench/ui-live` is an opt-in standalone package that uses `WindowHost` and
`std.sys.Process`, so it sits outside the root `workspace.blood` for now
(matching `bench/io-uring` and `bench/concurrency-arena`); workspace and CI
wiring can be added separately. Stage `std`, `pkg`, `blood-lint.json`, and
`bench/ui-live` into a disposable workspace so the checkout stays untouched:

```sh
work=$(mktemp -d)
cp -R std pkg "$work/"
cp blood-lint.json "$work/"
mkdir -p "$work/bench"
cp -R bench/ui-live "$work/bench/ui-live"
printf 'Workspace { members: ["std", "pkg/**", "bench/ui-live"] }\n' > "$work/workspace.blood"

(
  cd "$work"
  BLOOD_STD_STORE=0 blood load --stage-only .
  BLOOD_STD_STORE=0 blood --read-only-store check bench/ui-live/
  BLOOD_STD_STORE=0 blood --read-only-store lint --json bench/ui-live/
  BLOOD_STD_STORE=0 blood --read-only-store test bench/ui-live/ui_live_tests.blood
  BLOOD_STD_STORE=0 blood --read-only-store build --dev bench.ui_live.main -o /tmp/ui-live
)
rm -rf "$work"
```

Omit `--dev` for a release build.

## Run a workload

Every workload run prints one compact JSON line to stdout (except `--shot`, which
prints `SHOT ok=<bool> path=<path>` and exits `2` on failure). Live runs fail
with exit `1` on `EV_QUIT` (warmup or timed, all modes), on a stall in any mode
other than `idle`, or when a non-`idle` mode finishes with 0 frames or fewer
than `--frames`. Headless runs also exit `1` on 0 or short frames for non-`idle`
modes.

```sh
# Live 1280x800 window (defaults to 3000 ms, or 1 frame for launch):
/tmp/ui-live --mode list --duration-ms 3000 --warmup 10
/tmp/ui-live --mode tabs_cached --tabs 4 --frames 24
/tmp/ui-live --mode launch --shot /tmp/launch.png

# Deterministic headless smoke (no window server or GPU required):
/tmp/ui-live --headless --mode list --frames 3
/tmp/ui-live --headless --mode table_naive --rows 64 --frames 2
```

Flags (also accepted as `--flag=value`; pass `--help` for full usage):

- `--mode <MODE>` (default `launch`): canonical mode name from the table below.
- `--headless`: run with `ui.Window.headless` and `ui.OutlineText`. Cannot be
  combined with `--shot`, `--duration-ms`, `--offscreen`, or `--gpu-power` (exits
  `2`).
- `--offscreen`: open `ui.SurfaceMode.Headless {}` (offscreen GPU renderer)
  instead of a standard window. Works with `--duration-ms`, `--frames`, and
  `--gpu-power`; poll timeouts synthesize ~60 Hz ticks so spinner, scroll, and
  stream modes advance without a WindowServer display link. Cannot be combined
  with `--headless` (exits `2`).
- `--gpu-power`: sample macOS GPU energy through IOReport during the timed
  phase. Reports `gpu_power_status` (`ok` / `unavailable`), `gpu_energy_nj`,
  `gpu_mw`, and `gpu_delta_mw` (signed delta above an idle baseline); missing
  IOReport or `GPU Energy` reports `unavailable` with `null` values, never a
  fabricated `0.0 mW`. macOS-only helper; other hosts cleanly report
  `unavailable`.
- `--gpu-idle-mw <MW>`: optional idle baseline in mW for `gpu_delta_mw`
  (requires `--gpu-power`; exits `2` otherwise or for negative/non-finite
  values). When omitted, an `idle` run uses its own measured mW as baseline
  (`gpu_delta_mw` = `0.0`) and other modes report `null`.
- `--tabs <2|4>` (default `4`): tab count for `tabs_plain` and `tabs_cached`.
- `--frames <N>` (`1..=1000000`): timed frame count. `launch` defaults to `1`
  (live and headless) and accepts at most `1`; other `--headless` modes default
  to `60` (enforced as the expected count for non-`idle` modes, including in
  `abba`). Live `idle` requires `--duration-ms` when `--frames` is set. Without
  `--duration-ms`, a live stall cap fails the run (exit `1`) if a non-`idle`
  scene stops producing
  frames (500 ms when quiescent, 3000 ms otherwise).
- `--duration-ms <MS>` (`1..=3600000`): live timed duration in milliseconds.
  Rejected (exit `2`) with `--headless` and with `--mode launch`.
- `--warmup <N>` (`0..=100000`, default `10` live / `2` headless): warmup
  frames before timing. Live warmup is capped at 200 ms for quiescent scenes and
  2000 ms without progress for tick-driven scenes. With `--warmup 0`, the 200 ms
  scroll settle and 800 ms initial tab delay fall inside the timed window, so a
  shorter `--duration-ms` produces 0 frames and exits `1`.
- `--rows <N>` (`1..=1000000`, or `1..=100000` for `table_naive`): overrides the
  default 100000 list / 10000 table row count.
- `--shot <PATH>`: save the initial live frame as a PNG and exit (`0` on
  success, `2` on failure).

### Modes

| Mode | Description |
| --- | --- |
| `launch` | 12-item sidebar, 4 KPI cards, and 10x4 card grid (1 frame). |
| `idle` | Same scene as `launch`, left idle after warmup. |
| `list` | 100k-row mixed-height virtual list scrolling by 10.0 pt via `shift_list`. |
| `list_odd` | Same as `list`, scrolling by 9.5 pt. |
| `list_odd45` | Same as `list`, scrolling by 4.5 pt. |
| `list_naive` | Same as `list`, forcing `scroll_to` + `invalidate` every tick. |
| `list_unicode` | Same as `list` with non-ASCII UTF-8 glyphs in row titles. |
| `list_focused` | Same as `list` with a focused `View.field` filter control in the header. |
| `table_virt` | 10k-row, 6-column virtualized table scrolling via `shift_list`. |
| `table_naive` | 10k-row, 6-column unvirtualized `v.scroll` table via `set_host_scroll`. |
| `stream_16` | 3-pane chat appending one word every 16 ms. |
| `stream_16_prose` | Same layout as `stream_16`, appending prose chunks (punctuation, Unicode, URLs, spaces, and paragraph breaks) every 16 ms. |
| `stream_16_cached` | Same as `stream_16` with `col_rev` on rails and static messages. |
| `stream_16_surface` | `stream_16` plus a 160 pt `View.surface_styled` slot (slot 1). |
| `stream_50` | 3-pane chat appending one word every 50 ms. |
| `stream_50_cached` | Same as `stream_50` with `col_rev` on rails and static messages. |
| `spinner` | 3-pane chat with `ui.kit.spinner`, driven via `Scene.wants_frame_now()`. |
| `tabs_plain` | 16x9 card grid switching across 2 or 4 tabs (`--tabs 2|4`, default 4). |
| `tabs_cached` | Same as `tabs_plain` with `col_rev` per tab. |

Notes on mode behavior:

- Live `launch` measures the first `step_host_with` + `present` after
  `Window.open`, state setup, and `Scene.open`, excluding counter-sampling
  overhead so `wall_ns` matches `frame_p50_ns`. Headless `launch` times
  `step_with` inside the outer `wall_ns` loop, so `wall_ns` can slightly exceed
  `frame_p50_ns`.
- Scrolling modes clamp to `[0, max_scroll_y]` and reverse at either bound (or
  stay at `0` when all rows fit inside the viewport, which fails closed with
  0 frames).
- `stream_*` appends text into a single growing text node without scrolling, so
  per-frame cost grows over a run; compare runs with matching `--frames` or
  `--duration-ms`.
- `tabs_cached` wraps each tab in `col_rev`; `MemoBook` retains a bounded LRU of
  omitted memos, so inactive tabs can hit the cache while they fit within its
  limits.

## ABBA runner

Runs interleaved `A, B, B, A` quads per round (two pairs per round, via
`std.perf.stats.build_abba_schedule` and `std.sys.Process` with a bounded
`std.sys.timeout`), validates forwarded args up front, and rejects child
summaries with a mismatched `mode`, 0 frames, or a `--frames` mismatch for
non-`idle` modes. Each metric is paired by `slot.round` and summarized with
`std.perf.PairedReport.from_samples` (`VerdictConfig.default()`, which requires
6 pairs / 3 rounds before crowning `Faster` or `Slower`):

```sh
/tmp/ui-live abba --bin-a /tmp/ui-live-a --bin-b /tmp/ui-live-b \
  --mode list --rounds 3 -- --duration-ms 3000
```

Non-`idle` modes report `frame_p50_ns`, `frame_p95_ns`, `instr_per_frame` (when
every slot reports hardware instructions), `peak_rss_bytes`, and `warm_allocs`.
When every child summary carries `gpu_energy_nj` (forward `--gpu-power` after
`--`), the report also includes a `gpu_energy_nj` metric in `nj`. Forward
`--gpu-idle-mw` the same way to compute each child's `gpu_delta_mw`.
`idle` allows 0 frames and reports `wall_ns`, total `instructions` (when
present), `peak_rss_bytes`, and `warm_allocs` instead of per-frame metrics.
`abba` rejects `--frames` for live `idle` (exit `2`) so a candidate that paints
a frame cannot exit early with a shorter `wall_ns`; `--headless` `idle` still
accepts `--frames` (default `60`) because headless runs execute a fixed step
loop.
Text output prints `PairedReport.to_table()` under a `[name] unit=<unit>` header
(its columns are always labeled `median_ns` / `p95_ns`, even for `count` and
`bytes` metrics). Pass `--json` for a single-line JSON report.

## JSON schema (one compact line per workload run)

Resource counters (`std.perf.HwCounters`, `std.perf.heap_allocs`, and RSS) are
sampled only at phase start and end, never per frame. Per-frame CPU durations
are stored in a pre-allocated `Vec<u64>` capped at 65,536 samples (live
`--duration-ms` runs without `--frames` reserve
`min(duration_ms * 480 / 1000 + 128, 65536)`, covering up to 480 Hz); later
frames are still counted in `frames` and `fps` but excluded from `frame_p50_ns`
and `frame_p95_ns` (computed via `std.perf.BenchStats.from_batches`).

| Field | Type | Notes |
| --- | --- | --- |
| `mode` | string | Canonical mode name. |
| `frames` | u64 | Non-idle frames rendered during the timed phase. |
| `wall_ns` | u64 | Timed-phase wall duration in nanoseconds. |
| `fps` | f64 | `frames * 1e9 / wall_ns` (`0.0` when either is 0). |
| `frame_p50_ns` | u64 | Rounded median per-frame CPU duration (ns). |
| `frame_p95_ns` | u64 | Rounded nearest-rank p95 per-frame CPU duration (ns). |
| `instructions` | u64 or null | `std.perf.HwCounters` delta (`null` if unavailable). |
| `instr_per_frame` | u64 or null | `instructions / frames` (`0` at 0 frames; `null` if absent). |
| `peak_rss_bytes` | u64 | `std.perf.peak_rss_bytes()` (`0` if unavailable). |
| `rss_bytes` | u64 | `std.perf.rss_bytes()` (`0` if unavailable). |
| `warm_allocs` | u64 | `std.perf.heap_allocs()` delta across the timed phase. |
| `gpu_power_status` | string | `off` (flag not requested), `ok`, or `unavailable`. |
| `gpu_energy_nj` | u64 or null | Timed-phase IOReport `GPU Energy` delta in nJ. |
| `gpu_mw` | f64 or null | `gpu_energy_nj` over `wall_ns` in mW. |
| `gpu_delta_mw` | f64 or null | Signed delta above `--gpu-idle-mw` (idle self-baseline is `0.0`); null without a baseline or when unavailable. |

The GPU probe settles (drains `ui.WindowHost.gpu_fence` and sleeps briefly)
before its opening sample, and drains the fence with a bounded wait before its
closing sample; windowed drains poll `sh.poll` to keep the main thread
responsive. Only non-idle presentations with `sh.present(...) > 0` count as
frames, so failed presents fail closed as zero/short-frame runs.
`GPU Energy` from IOReport is system-wide GPU energy, not per-process: run on a
quiet host and use idle baselines/ABBA comparisons; on a locked display
WindowServer scanout is inactive.

`phys_footprint_bytes` and self `user_time` / `system_time` are omitted because
`std.perf` does not expose a self `RUSAGE_INFO_V6` snapshot yet.
`Window.present` returns GPU microseconds, which `ui-live` currently discards;
GPU frame-time and startup-trace fields are not yet recorded.
