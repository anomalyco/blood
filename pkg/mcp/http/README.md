# `pkg/mcp/http`

Pure-Blood, zero-`unsafe`, sans-I/O Model Context Protocol (MCP) Streamable HTTP server and SSE
framing core (`namespace mcp.http`, `caps: []`), layered on `pkg/mcp` and `pkg/jsonrpc`.

Any HTTP server (including `pkg/http`) can plug `mcp.http.Server` into its MCP endpoint without
granting `pkg/http`'s six capabilities (`[.Clock, .Fs, .Net, .Process, .Random, .Scheduler]`) or
pulling in `pkg/tls`.

> **TLS warning:** `pkg/mcp/http` is sans-I/O and performs no socket or TLS I/O itself. When paired
> with `pkg/http` and `pkg/tls`, note that `pkg/tls` is early pre-alpha and **unaudited**; do not
> use it in production.

## Supported protocol surface

- **Dual-era Streamable HTTP:** `2025-06-18`, `2025-11-25`, and `2026-07-28` (set
  `Server.Config.era = .ModernOnly` to disable legacy sessions and return `405` with `Allow: POST`
  on `GET` and `DELETE`). Deprecated HTTP+SSE (`2024-11-05`), JSON-RPC batching, and `Last-Event-ID`
  resumption (removed in `2026-07-28`, SEP-2575) are intentionally excluded.
- **Stateless `2026-07-28` isolation (SEP-2567):** every `2026-07-28` `POST` runs against its own
  fresh `mcp.Session` keyed by a monotonic `stream_id: u64`. Concurrent clients sending identical
  JSON-RPC IDs (such as `"id": 1`) never collide, `saw_modern` never leaks across requests, and
  `Mcp-Session-Id` is never minted or required.
- **Legacy `Mcp-Session-Id` sessions (`2025-06-18`, `2025-11-25`):** stored in a `std.BTreeMap`
  (never an unseeded `std.Map`), bounded by `max_sessions` (default `1_024`, returning `503` when
  full after eviction) and `session_ttl_ns` (default 30 minutes, evicted lazily on access and
  explicitly via `Server.evict_expired`). `DELETE` removes the session, closes its active streams,
  and returns `204`.
  - **Caller-supplied clock and CSPRNG:** because `caps: []` includes neither `Clock` nor `Random`,
    callers pass monotonic `now_ns: u64` and `new_session_id: Option<str>` to `Server.handle`.
    Callers **MUST** generate `new_session_id` with a cryptographically secure random source (for
    example, at least 128 bits from `std.sys.Random`). Values are validated to `1..=256` visible
    ASCII bytes (`0x21..=0x7E`) via `SessionId.parse`.
- **DNS rebinding protection:** `OriginPolicy` defaults to `.LoopbackOnly` (allowing `http` and
  `https` on `localhost`, `127.0.0.1`, and `[::1]` with valid ports `1..=65535`, parsed via
  `std.url.parse` with strict RFC 6454 origin checks so `http://localhost.evil.com`, `"null"`,
  userinfo, paths, and port `0` return `403 Forbidden`). Missing `Origin` is allowed for non-browser
  clients. Duplicate or CTL-bearing `Host` headers are always rejected (`403`). When `allowed_hosts`
  is non-empty, `Host` is required and matched case-insensitively; when empty and `origin` is
  `.LoopbackOnly`, any present `Host` must be a loopback host (`localhost`, `127.0.0.1`, `[::1]`,
  optional port `1..=65535`) to block DNS-rebinding `GET` requests that omit `Origin` (missing
  `Host` is allowed only when `allowed_hosts` is empty).
- **HTTP and SEP-2243 header validation:**
  - All requests enforce `max_headers` (default `128`) and `max_header_bytes` (default `65_536`)
    before scanning headers (`431`). Open streams are bounded by `max_streams` (default `1_024`,
    `503` after evicting expired sessions), `max_listen_streams_per_session` (default `4`, `429`),
    and `max_stream_buffer_bytes` (default 16 MiB; drops notifications when full, never drops final
    replies). Unsolicited legacy notifications are delivered to at most one open `GET` stream per
    session.
  - `POST` enforces `max_message_bytes` (`413`, `-32600`), `Content-Type: application/json` (`415`,
    ignoring parameters), and `Accept` covering both `application/json` and `text/event-stream`
    (`406`, honoring `q=0` and specificity for wildcards).
  - `2026-07-28` requests validate `MCP-Protocol-Version` against
    `params._meta["io.modelcontextprotocol/protocolVersion"]` (`400` with `-32020`
    `ERROR_HEADER_MISMATCH`, or `-32022` when unsupported), `Mcp-Method`, `Mcp-Name` (built-in
    `tools/call`, `prompts/get`, `resources/read`, plus `extra_name_mappings` for extensions), and
    `Mcp-Param-*` from `x-mcp-header` annotations on statically reachable `inputSchema.properties`
    (deduplicated last-key-wins via `std.BTreeMap`, with `=?base64?...?=` decoding). Set
    `require_standard_headers: .IfPresent` to validate only headers that are sent.
- **SSE framing and cancellation:** `format_sse_message` emits `event: message\ndata: <line>\n\n`
  (rejecting embedded CR/LF, with no `id:` field) and `format_sse_keepalive` emits
  `: keepalive\n\n`. SSE responses include `X-Accel-Buffering: no` and `Cache-Control: no-cache`.
  Call `Server.disconnect(stream_id)` when a client closes the stream to obtain the cancelled
  `mcp.CallId`. When a handler replies without emitting any `CallNotification`s,
  `Server.take_json_reply(stream_id)` returns the raw JSON body so the adapter may respond with
  `200 application/json` instead of SSE; otherwise drain frames with `Server.take_stream_frames`.

## Why SSE framing and `SseDecoder` live here

`pkg/mcp/http` includes `format_sse_message`, `format_sse_keepalive`, and a small, bounded,
linear-time `SseDecoder` so that `mcp.http` stays at `caps: []` instead of depending on `pkg/http`
and forcing callers to grant `pkg/http`'s six capabilities. Callers already using `pkg/http` can
use `http.SseParser` and `http.SseWriter` directly.

## Design trade-offs and notes

- **No `std.bytes.Bytes` in `pub` signatures:** request/response bodies and SSE frames use
  `Vec<u8>` and `[u8]`.
- **Per-request `Catalog` clone on `2026-07-28`:** each stateless request constructs a fresh
  `mcp.Session` from `Server`'s stored `Session.Config` and `Catalog` snapshot for strict isolation.
  If a future workload serves very large catalogs at high request rates, sharing `Catalog` across
  sessions belongs in `pkg/mcp`.
- **Single-value header discipline:** duplicate `Origin`, `Host`, `Content-Type`,
  `MCP-Protocol-Version`, `Mcp-Session-Id`, `Mcp-Method`, `Mcp-Name`, or recognized `Mcp-Param-*`
  headers are rejected rather than picking the first or last value, preventing header-smuggling
  disagreements with intermediaries.
