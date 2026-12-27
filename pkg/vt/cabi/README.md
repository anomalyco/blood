# vt.cabi

Exported C11 and WebAssembly ABI entry points (`blood_vt_*` functions and `BLOOD_VT_*` constants)
over pure `pkg/vt`.

Separating this `@export` root from `pkg/vt` keeps pure-Blood consumers free of FFI
authority while letting native and WebAssembly hosts embed the terminal emulator directly.

## Build

```sh
blood check pkg/vt/cabi/
blood test pkg/vt/cabi/
blood build vt.cabi --cdylib --release --emit-header blood_vt.h -o libblood_vt.so
blood build vt.cabi --staticlib --release --emit-header blood_vt.h -o libblood_vt.a
blood build vt.cabi --cdylib --release --target wasm32-unknown-unknown -o blood_vt.wasm
```

## Status codes

| Constant | Value | Meaning |
|---|---:|---|
| `BLOOD_VT_TRAP` | `0` | On native targets, the runtime returns `0` when a trap crosses the export boundary; the handle is poisoned (later calls return `BLOOD_VT_BUSY` and the slot cannot be reclaimed) only when a lease was held at the time of the trap. On freestanding WebAssembly (`wasm32-unknown-unknown`), a trap executes `unreachable` (`llvm.trap`) instead of returning `0` |
| `BLOOD_VT_OK` | `1` | Success |
| `BLOOD_VT_BUSY` | `-5` | Handle is in use on another thread, poisoned by an earlier trap while a lease was held, or the slot table is full |
| `BLOOD_VT_NOT_FOUND` | `-12` | Absent item (for example, no hyperlink at cell) |
| `BLOOD_VT_MISUSE` | `-21` | Null, invalid, freed, or foreign-typed handle, or unknown enum/button value |
| `BLOOD_VT_RANGE` | `-25` | Zero dimension, out-of-bounds row/col/target, unmapped Kitty PUA key (`57344..=63743`), or invalid Unicode scalar |
| `BLOOD_VT_TRUNCATED` | `-1005` | Output buffer too small; no bytes copied and `needed`/`written` holds required size |
| `BLOOD_VT_INVALID_UTF8` | `-1007` | Input slice is not valid UTF-8 |

All output pointers (`out_handle`, `needed`, `written`, etc.) must be non-null. `blood_vt_new` and
`blood_vt_resize` clamp `rows` and `cols` to `4096`; call `blood_vt_size` to inspect the clamped dimensions.

## Resolved cell wire format (`BLOOD_VT_CELL_STRIDE = 32`)

Written little-endian by `blood_vt_row_cells` (`needed = cols * 32`):

| Offset | Size | Field | Notes |
|---|---:|---|---|
| `0` | 4 | `codepoint` | Unicode scalar (`0` for empty, bg-only, or grapheme cells; read graphemes with `blood_vt_grapheme_at`) |
| `4` | 1 | `width` | `0` narrow, `1` wide, `2` wide-tail, `3` wide-head spacer (`BLOOD_VT_WIDTH_*`) |
| `5` | 1 | `cell_flags` | Bitmask of `BLOOD_VT_CELL_*` |
| `6` | 2 | `attrs` | Bitmask of `BLOOD_VT_ATTR_*` (`BLOOD_VT_ATTR_UNDERLINE` and `BLOOD_VT_ATTR_UNDERCURL` are reserved; underline lives in `ul_style`) |
| `8` | 4 | `fg` | `[tag, r_or_idx, g, b]` (`BLOOD_VT_COLOR_TAG_*`) |
| `12` | 4 | `bg` | `[tag, r_or_idx, g, b]` (`BLOOD_VT_COLOR_TAG_*`) |
| `16` | 1 | `ul_style` | `0` none, `1` single, `2` double, `3` curly, `4` dotted, `5` dashed (`BLOOD_VT_UNDERLINE_*`) |
| `17` | 4 | `ul_color` | `[tag, r_or_idx, g, b]` (`BLOOD_VT_COLOR_TAG_*`) |
| `21` | 1 | `semantic` | `0` none, `1` prompt, `2` input, `3` output (`BLOOD_VT_SEMANTIC_*`) |
| `22` | 2 | `reserved` | Always `0` |
| `24` | 8 | `raw_cell` | Packed 8-byte `vt.Cell.raw()` |

## Search match wire format (`BLOOD_VT_MATCH_STRIDE = 24`)

Written little-endian by `blood_vt_find_all` (`needed = matches * 24`):

| Offset | Size | Field | Notes |
|---|---:|---|---|
| `0` | 8 | `abs_row` | Absolute row index (scrollback followed by active screen) |
| `8` | 8 | `start_col` | Inclusive starting column |
| `16` | 8 | `end_col` | Exclusive ending column; for matches that wrap across rows, `end_col` is `(end_row - abs_row) * cols + row_end_col` and can exceed `cols` |

## Event frame wire format (`BLOOD_VT_EVENT_HEADER_BYTES = 8`)

Written little-endian by `blood_vt_drain_events`. Events are buffered per handle so a small buffer
never drops records; if the next single record exceeds the caller buffer and nothing was written,
`blood_vt_drain_events` returns `BLOOD_VT_TRUNCATED` with `written` set to `8 + len`. Unread buffered bytes
are capped at 1 MiB (`1048576` bytes); once reached, excess events (including drained batches) are
dropped until the caller drains. The limit is a soft threshold checked before each frame, so the
last accepted frame can cross 1 MiB on a nonempty queue (and a single event larger than 1 MiB is
still encoded when the buffer is empty).

Upstream `vt.Terminal` also bounds its internal event queue before `vt.cabi` flushes events on
`blood_vt_pending_event_bytes` or `blood_vt_drain_events`, so excess events can be dropped inside
`vt.Terminal` before reaching `vt.cabi`'s 1 MiB soft cap:

- `MAX_QUEUED_EVENTS = 1024` total for replies and other non-tmux events: `MAX_QUEUED_REPLIES = 256`
  for `Reply` events, and `MAX_QUEUED_OTHER = 768` (`1024 - 256`) for all other non-reply, non-tmux
  events (bells, titles, icon titles, CWD, prompt marks, palette changes, and `OSC_EXT`).
- `MAX_QUEUED_TMUX = 65536` for `TmuxControl` events (`Enter` and `Exit` lifecycle events are never
  dropped).

| Offset | Size | Field | Notes |
|---|---:|---|---|
| `0` | 1 | `kind` | `BLOOD_VT_EV_*` (`1` bell, `2` title, `3` icon title, `4` cwd, `5` reply, `6` prompt mark, `7` palette changed, `8` osc ext, `9` tmux control) |
| `1` | 1 | `flags` | Prompt phase (`\| BLOOD_VT_PROMPT_HAS_EXIT` if 4-byte LE `i32` exit code follows), palette set (`1`) vs reset (`0`), or variant sub-kind for `OSC_EXT`/`TMUX_CONTROL` |
| `2` | 2 | `pad` | Always `0` |
| `4` | 4 | `len` | Payload byte length |
| `8` | `len` | `payload` | Event bytes (UTF-8 for strings, raw bytes for `REPLY`, 8-byte `[target:u32, r, g, b, 0]` for `PALETTE_CHANGED`, diagnostic UTF-8 summary in v1 for `OSC_EXT`/`TMUX_CONTROL`) |

### `BLOOD_VT_EV_OSC_EXT` `flags` sub-kinds (`1..=13`)

| `flags` | Variant | `flags` | Variant |
|---:|---|---:|---|
| 1 | `KittyColor` | 8 | `SelectionColor` |
| 2 | `TextSizing` | 9 | `Font` |
| 3 | `KittyNotification` | 10 | `Clipboard` |
| 4 | `Iterm2` | 11 | `Progress` |
| 5 | `ProgramStatus` | 12 | `Notification` |
| 6 | `ContextSignal` | 13 | `PointerShape` |
| 7 | `KittyClipboard` | | |

### `BLOOD_VT_EV_TMUX_CONTROL` `flags` sub-kinds (`1..=23`)

| `flags` | Variant | `flags` | Variant |
|---:|---|---:|---|
| 1 | `Enter` | 13 | `WindowRenamed` |
| 2 | `Exit` | 14 | `WindowPaneChanged` |
| 3 | `Begin` | 15 | `SessionChanged` |
| 4 | `End` | 16 | `SessionRenamed` |
| 5 | `Error` | 17 | `SessionWindowChanged` |
| 6 | `Output` | 18 | `SessionsChanged` |
| 7 | `ExtendedOutput` | 19 | `ClientDetached` |
| 8 | `LayoutChange` | 20 | `ClientSessionChanged` |
| 9 | `WindowAdd` | 21 | `Pause` |
| 10 | `WindowClose` | 22 | `Continue` |
| 11 | `UnlinkedWindowAdd` | 23 | `Line` |
| 12 | `UnlinkedWindowClose` | | |

## Minimal C11 example

```c
#include <stdint.h>
#include <stdio.h>
#include "blood_vt.h"

int main(void) {
    uint64_t vt = 0;
    if (blood_vt_new(24, 80, BLOOD_VT_SCROLLBACK_LINES, 0, &vt) != BLOOD_VT_OK) return 1;

    const uint8_t msg[] = "\x1b[1mhello\x1b[0m";
    blood_vt_feed(vt, msg, sizeof(msg) - 1);

    uint8_t row[128];
    uint64_t needed = 0;
    if (blood_vt_row_text(vt, 0, row, sizeof(row), &needed) == BLOOD_VT_OK) {
        printf("%.*s\n", (int)needed, (const char *)row);
    }

    blood_vt_free(vt);
    return 0;
}
```
