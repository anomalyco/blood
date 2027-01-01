# ui.web

Reusable browser host adapter for `ui.App` (`namespace ui.web`; `caps: []`, depends on `ui`, `ui.authority`, `ui.doc`, and `abi`). Provides a zero-import, growable 12-plane frame snapshot, accessibility projection, portal placement, and input/edit bridge alongside browser JavaScript modules.

## Key files

- `package.blood` — package manifest
- `surface.blood` — Blood-side `Surface` over headless `ui.Scene` and `ui.Window`, exposing `FrameHeader` and plane reads
- `surface_tests.blood` — Blood unit tests
- `js/abi.js`, `js/abi_check.js` — JS wire contract and drift check against `pkg/ui` and `surface.blood`
- `js/window.js`, `js/host.js` — WebAssembly window loader (`openWindow`), scheduling, overlay canvas, and host entry (`start`)
- `js/render.js`, `js/editor.js`, `js/viewport.js`, `js/touch.js`, `js/trap.js` - quad/label renderer, UTF-16/UTF-8 DOM editor bridge, `visualViewport` soft-keyboard reveal helper, touch scroll/fling state machine, and wasm32 trap decoder
- `js/window_render_test.js`, `js/mobile_viewport_test.js`, `js/touch_scroll_test.js` - standalone JS regression suites (`bun` or `node`, also imported by `tools/ui-preview/replay.js`)

Set `captureScroll: true` (or `data-capture-scroll="true"` on `#surface`) so `start()` applies `touch-action: pinch-zoom` for 1-finger vertical `v.scroll` scrolling and horizontal/vertical `EV_SCROLL` delivery to `View.on_input` wheel handlers while keeping 2-finger pinch-zoom; embedded surfaces default to `touch-action: pan-y pinch-zoom` so vertical host-page scrolling stays intact (and can also set `touch-action: pinch-zoom` via CSS when hosting a vertical `v.scroll`).

## Check & test

```sh
blood check pkg/ui/web/
blood test pkg/ui/web/
```
