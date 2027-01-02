# ui-live

Standalone 1280x800 live (2x/120 Hz) and headless UI workload suite, interleaved
ABBA runner, and 1-line incremental-build probe over `pkg/ui`.

`bench/ui-live` is intentionally separate from `bench/ui`: `bench/ui` stays
zero-FFI (no native `rusage.c` or `WindowHost` calls), while `bench/ui-live`
links a minimal phase-boundary `rusage.c` probe (`RUSAGE_INFO_V6` on macOS,
no-op returning `0` elsewhere) and opens a real `ui.Window` unless `--headless`
is passed.

## Build

```sh
blood build bench.ui_live.main -o /tmp/ui-live
# or fast dev build:
blood build --dev bench.ui_live.main -o /tmp/ui-live
```

## Run a workload

```sh
# Live 1280x800 window (defaults to 3000 ms, or 1 frame for launch):
/tmp/ui-live --mode list --duration-ms 3000 --warmup 10 --json
/tmp/ui-live --mode tabs_cached --tabs 4 --frames 24 --json
/tmp/ui-live --mode launch --shot /tmp/launch.png

# Deterministic headless smoke (no window server or GPU required):
/tmp/ui-live --headless --mode list --frames 3 --json
/tmp/ui-live --headless --mode table_naive --rows 64 --frames 2 --json
```

Flags: `--mode <mode>` (or positional `<mode>`), `--headless`, `--json`,
`--tabs 2|4` (default `4`), `--frames N`, `--duration-ms N`, `--warmup N`,
`--rows N` (overrides the default 100000 list / 10000 table row count),
`--shot <path>`, `--startup-trace`.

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
| `list_focused` | Same as `list` with a filter box in the header. |
| `table_virt` | 10k-row, 6-column virtualized table scrolling via `shift_list`. |
| `table_naive` | 10k-row, 6-column unvirtualized `v.scroll` table via `set_host_scroll`. |
| `stream_16` | 3-pane chat appending one word every 16 ms. |
| `stream_16_cached` | Same as `stream_16` with `col_rev` on rails and static messages. |
| `stream_16_surface` | Same as `stream_16` with an embedded `View.surface_styled` slot (slot 1, 160 pt tall) above the streaming card. |
| `stream_50` | 3-pane chat appending one word every 50 ms. |
| `stream_50_cached` | Same as `stream_50` with `col_rev` on rails and static messages. |
| `spinner` | 3-pane chat with `ui.kit.spinner`, driven strictly via `Scene.wants_frame_now()`. |
| `tabs_plain` | 16x9 card grid switching across 2 or 4 tabs (`--tabs 2|4`, default 4). |
| `tabs_cached` | Same as `tabs_plain` with `col_rev` per tab. |

Shorthands `tabs_plain_2`, `tabs_plain_4`, `tabs_cached_2`, and `tabs_cached_4`
are also accepted.

## ABBA runner

Runs interleaved `A, B, B, A` per round via `std.sys.Process`, merges any GPU
trace tokens from stderr, and prints per-arm median, p95, and delta percent:

```sh
/tmp/ui-live abba --bin-a /tmp/ui-live-a --bin-b /tmp/ui-live-b \
  --mode list --rounds 3 --metal-trace -- --duration-ms 3000
```

Pass `--startup-trace` to set `BLOOD_UI_STARTUP_TRACE=1` in each child and
collect startup trace lines, and `--json` for a single-line JSON report.

## 1-line incremental-build probe

Toggles `EDIT_MARKER` (`"Workspace"` <-> `"Workspac2"`), times one warm
`blood build --dev`, and always restores the original exact bytes (even on
failure):

```sh
/tmp/ui-live build-probe --blood blood --target . \
  --file bench/ui-live/workloads.blood --json
```

Optional flags: `--entry <sym>` (default `bench.ui_live.main`), `--out <path>`
(defaults to a temporary `.ui-live-probe-bin` inside `--target`, removed after
the run).

## JSON schema (one compact line per workload run)

Resource counters (`RUSAGE_INFO_V6`, `std.perf.heap_allocs`, RSS) are sampled
only at phase start and end, never per frame. Per-frame CPU durations are stored
in a pre-allocated `Vec<u64>`.

| Field | Type | Notes |
| --- | --- | --- |
| `mode` | string | Canonical mode name. |
| `frames` | u64 | Non-idle frames rendered during the timed phase. |
| `wall_ns` | u64 | Timed-phase wall duration in nanoseconds. |
| `fps` | f64 | `frames * 1e9 / wall_ns` (`0.0` when either is 0). |
| `frame_p50_ns` | u64 | Median per-frame CPU duration (ns). |
| `frame_p95_ns` | u64 | Nearest-rank p95 per-frame CPU duration (ns). |
| `gpu_p50_ns` | u64 or null | Populated from stderr trace in `abba`; `null` when absent. |
| `gpu_p95_ns` | u64 or null | Populated from stderr trace in `abba`; `null` when absent. |
| `instructions` | u64 | `ri_instructions` delta (`0` when `rusage_v6` is `false`). |
| `instr_per_frame` | u64 | `instructions / frames` (`0` when `frames == 0`). |
| `phys_footprint_bytes` | u64 | End-of-phase `ri_phys_footprint` gauge (bytes). |
| `energy_nj` | u64 | `ri_energy_nj` delta (nanojoules). |
| `peak_rss_bytes` | u64 | `std.perf.peak_rss_bytes()` (`0` if unavailable). |
| `rss_bytes` | u64 | `std.perf.rss_bytes()` (`0` if unavailable). |
| `user_time` | u64 | `ri_user_time` delta (raw Mach time units on macOS). |
| `system_time` | u64 | `ri_system_time` delta (raw Mach time units on macOS). |
| `warm_allocs` | u64 | `std.perf.heap_allocs()` delta across the timed phase. |
| `rusage_v6` | bool | `true` when `proc_pid_rusage(..., RUSAGE_INFO_V6, ...)` succeeded. |

## Host stderr trace contract

- **GPU trace (`BLOOD_UI_METAL_TRACE=1`):** whitespace-separated `key=value`
  tokens on stderr lines beginning with `ui metal trace:` or `ui gpu trace:`:
  - `gpu_ns=<u64>` (optional, repeatable): per-frame GPU duration sample in ns.
    When one or more `gpu_ns=` tokens are present, `gpu_p50_ns` and `gpu_p95_ns`
    are computed directly from those samples.
  - `gpu_p50_ns=<u64>` and `gpu_p95_ns=<u64>` (optional): bucket summary
    percentiles in ns, used when no `gpu_ns=` sample tokens are present.
  - Lines containing `offscreen=1` are used only when no live (`offscreen=0`)
    GPU tokens were emitted.
- **Startup trace (`BLOOD_UI_STARTUP_TRACE=1`):** stderr lines beginning with
  `ui startup trace:` or `startup_trace`, with an optional `total_ns=<u64>`
  token.
