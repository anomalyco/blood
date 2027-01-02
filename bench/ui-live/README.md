# ui-live

Opt-in 1280x800 live (2x/120 Hz) and headless UI workload suite and interleaved
ABBA runner over `pkg/ui`.

`bench/ui-live` is pure Blood with no own `ffi:` block (it depends on `ui` with
`allow_ffi: true` so live runs can open a real `ui.Window` via
`ui.WindowHost`). It is kept separate from `bench/ui`, which also has no own
`ffi:` block and runs only headless workloads with no `WindowHost` calls.

## Check, test, and build

`bench/ui-live` sits outside the root `workspace.blood` (matching other opt-in
suites such as `bench/io-uring` and `bench/concurrency-arena`). Stage `std`,
`pkg`, and `bench/ui-live` into a disposable workspace directory so the checkout
stays untouched:

```sh
work=$(mktemp -d)
cp -R std pkg "$work/"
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
prints `SHOT ok=<bool> path=<path>` and exits `2` on failure).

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
  combined with `--shot` or `--duration-ms` (exits `2`).
- `--tabs <2|4>` (default `4`): tab count for `tabs_plain` and `tabs_cached`.
- `--frames <N>` (`1..=1000000`): timed frame count. `launch` accepts at most
  `1`; live `idle` requires `--duration-ms` when `--frames` is set. When a live
  mode runs with `--frames` and no `--duration-ms`, a wall-clock stall cap stops
  the run if the scene becomes quiescent (500 ms, e.g. a compositor-lifted
  spinner) or stops producing frames (3000 ms).
- `--duration-ms <MS>` (`1..=3600000`): live timed duration in milliseconds.
- `--warmup <N>` (`0..=100000`, default `10` live / `2` headless): warmup
  frames before timing. Live warmup is capped at 200 ms for quiescent scenes and
  2000 ms without progress for tick-driven scenes.
- `--rows <N>` (`1..=1000000`, or `1..=100000` for `table_naive`): overrides the
  default 100000 list / 10000 table row count.
- `--shot <PATH>`: save the initial live frame as a PNG and exit (`0` on
  success, `2` on failure).

### Modes

| Mode | Description |
| --- | --- |
| `launch` | 12-item sidebar, 4 KPI cards, and 10x4 card grid (defaults to 1 frame live). |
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
| `stream_16_cached` | Same as `stream_16` with `col_rev` on rails and static messages. |
| `stream_16_surface` | `stream_16` plus a 160 pt `View.surface_styled` slot (slot 1). |
| `stream_50` | 3-pane chat appending one word every 50 ms. |
| `stream_50_cached` | Same as `stream_50` with `col_rev` on rails and static messages. |
| `spinner` | 3-pane chat with `ui.kit.spinner`, driven strictly via `Scene.wants_frame_now()`. |
| `tabs_plain` | 16x9 card grid switching across 2 or 4 tabs (`--tabs 2|4`, default 4). |
| `tabs_cached` | Same as `tabs_plain` with `col_rev` per tab (see note below). |

Notes on mode behavior:

- `launch` measures the first `step_host_with` + `present` after `Window.open`,
  state setup, and `Scene.open`, excluding counter-sampling overhead so
  `wall_ns` matches `frame_p50_ns`.
- Scrolling modes clamp to `[0, max_scroll_y]` and reverse at either bound (or
  stay at `0` when all rows fit inside the viewport).
- `tabs_cached`: because `MemoBook.advance` currently retains only entries seen
  on the previous draw, omitting inactive tabs drops them on the next draw. This
  mode therefore currently measures `col_rev` recording overhead on tab switches
  until multi-frame memo retention lands.

## ABBA runner

Runs interleaved `A, B, B, A` quads per round (via
`std.perf.stats.build_abba_schedule` and `std.sys.Process`) and prints per-arm
median, p95, and delta percent (`n/a` in text and `null` in JSON whenever the
baseline is `0`):

```sh
/tmp/ui-live abba --bin-a /tmp/ui-live-a --bin-b /tmp/ui-live-b \
  --mode list --rounds 3 -- --duration-ms 3000
```

Pass `--json` for a single-line JSON report, or `abba --help` for full usage.
Extra arguments after `--` are forwarded to each child invocation.

## JSON schema (one compact line per workload run)

Resource counters (`std.perf.HwCounters`, `std.perf.heap_allocs`, and RSS) are
sampled only at phase start and end, never per frame. Per-frame CPU durations
are stored in a pre-allocated `Vec<u64>`.

| Field | Type | Notes |
| --- | --- | --- |
| `mode` | string | Canonical mode name. |
| `frames` | u64 | Non-idle frames rendered during the timed phase. |
| `wall_ns` | u64 | Timed-phase wall duration in nanoseconds. |
| `fps` | f64 | `frames * 1e9 / wall_ns` (`0.0` when either is 0). |
| `frame_p50_ns` | u64 | Median per-frame CPU duration (ns). |
| `frame_p95_ns` | u64 | Nearest-rank p95 per-frame CPU duration (ns). |
| `instructions` | u64 or null | `std.perf.HwCounters` delta (`null` if unavailable). |
| `instr_per_frame` | u64 or null | `instructions / frames` (`0` at 0 frames; `null` if absent). |
| `peak_rss_bytes` | u64 | `std.perf.peak_rss_bytes()` (`0` if unavailable). |
| `rss_bytes` | u64 | `std.perf.rss_bytes()` (`0` if unavailable). |
| `warm_allocs` | u64 | `std.perf.heap_allocs()` delta across the timed phase. |

`phys_footprint_bytes`, `energy_nj`, and self `user_time` / `system_time` are
omitted because `std.perf` does not expose a self `RUSAGE_INFO_V6` snapshot yet.
GPU frame-time and startup-trace fields are likewise omitted until `pkg/ui`
emits them.
