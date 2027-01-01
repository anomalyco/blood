# ui.web

Reusable browser host adapter for `ui.App` (`namespace ui.web`; `caps: []`, depends on `ui`, `ui.authority`, `ui.doc`, and `abi`). Provides a zero-import, growable 12-plane frame snapshot, accessibility projection, portal placement, and input/edit bridge alongside browser JavaScript modules.

## Key files

- `package.blood` — package manifest
- `surface.blood` — Blood-side `Surface` over headless `ui.Scene` and `ui.Window`, exposing `FrameHeader` and plane reads
- `surface_tests.blood` — Blood unit tests
- `js/abi.js`, `js/abi_check.js` — JS wire contract and drift check against `pkg/ui` and `surface.blood`
- `js/window.js`, `js/host.js` — WebAssembly window loader (`openWindow`), scheduling, overlay canvas, and host entry (`start`)
- `js/render.js`, `js/editor.js`, `js/viewport.js`, `js/touch.js`, `js/trap.js` - quad/label renderer, UTF-16/UTF-8 DOM editor bridge, `visualViewport` soft-keyboard reveal helper, touch scroll/fling state machine, and wasm32 trap decoder
- `js/window_render_test.js`, `js/window_trap_test.js`, `js/mobile_viewport_test.js`, `js/touch_scroll_test.js`, `js/embed_test.js` - standalone JS regression suites (`bun` or `node`, also imported by `tools/ui-preview/replay.js`); `js/test_fixtures.js` holds shared fixtures for `window_render_test.js` and `embed_test.js`

Set `captureScroll: true` (or `data-capture-scroll="true"` on `#surface`) so `start()` applies `touch-action: pinch-zoom` for 1-finger vertical `v.scroll` scrolling and horizontal/vertical `EV_SCROLL` delivery to `View.on_input` wheel handlers while keeping 2-finger pinch-zoom; embedded surfaces default to `touch-action: pan-y pinch-zoom` so vertical host-page scrolling stays intact (and can also set `touch-action: pinch-zoom` via CSS when hosting a vertical `v.scroll`).

For embedded pages, `openWindow(source, width, height, reduced, opts)` accepts a precompiled `WebAssembly.Module` (checked for zero imports before instantiation) or a `BufferSource` across same-origin realms (via `isWasmSource`), plus an optional `opts.open(exports, width, height, reducedFlag)` hook overriding `open_surface` that must synchronously return a non-zero handle unchanged in the type expected by the module's surface exports (not a `Promise`; `openWindow` checks for `bigint` or a safe-integer `number`, and Blood's `u64` preview ABI requires `bigint`, so a safe-integer `number` works only with exports that accept `Number` handles). `start(opts)` accepts `wasm` (URL/string, `BufferSource`, or `WebAssembly.Module`, defaulting to `'surface.wasm'`), `open`, and `wheel` (`'auto'`, `'focused'`, or `'none'`, also via `data-wheel` on `#surface`; `'none'` omits the non-passive wheel listener and `'focused'` ignores wheel events while focus is outside the surface; `captureScroll: true` does not override `wheel`, so with `wheel: 'none'` touch capture still applies while DOM wheel events are not forwarded). `ensureLiveRegions(surface)` anchors newly created or parentless shared live regions in `surface.ownerDocument.body` (falling back to ambient `document` when `ownerDocument` is unset, and to `documentElement`, then `surface.parentNode`; existing attached host-provided nodes are reused in place), refcounts them per owning document like `ensureHostStyle`, and returns `{ polite, assertive, release }`.

`renderer(back, fail, overlay = null, opts = {})` (and `start(opts)`, which forwards the same three keys) also accepts `backend` (`'auto'` or `'canvas2d'`, default `'auto'`; unknown values throw `RangeError`), `wgslUrl` (`string` or `URL` checked via `isUrlObject`, default `new URL('ui.wgsl', import.meta.url)`, overridable for hashed shader assets; wrong types throw `TypeError`), and `device` (optional caller-owned `GPUDevice`, checked as a non-null object; wrong types throw `TypeError`). Both entry points validate these options before `start()` mutates the DOM or fetches `wasm` and before `renderer()` enters its WebGPU fallback `try`. With `backend: 'canvas2d'`, WebGPU is skipped without calling `requestAdapter`, fetching `wgslUrl`, or logging a fallback warning, and any supplied `device` is ignored without being touched or destroyed. With `backend: 'auto'`, `navigator.gpu` is still required for `getPreferredCanvasFormat()`; when absent, `renderer()` falls back to Canvas 2D without fetching `wgslUrl` or destroying `device`. When `device` is supplied, `renderer()` skips `requestAdapter`/`requestDevice` and never calls `device.destroy()` on teardown or init fallback, while still unconfiguring any canvas contexts it configured, destroying its own allocated GPU buffers and textures (including buffers created before a partial `shapePass` failure), and sharing one pending `device.lost` subscription per device while unsubscribing on teardown so stopped renderers are neither retained nor notified on subsequent `device.lost` events.

## Check & test

```sh
blood check pkg/ui/web/
blood test pkg/ui/web/
```
