# `mcp.process`

Local subprocess stdio runner for `mcp.client.Client` (`namespace mcp.process`,
`caps: [.Clock, .Process]`), built on `std.sys.IoChild` and `mcp.LineFramer`.

`Child` spawns a caller-supplied `std.sys.Command` with piped stdin, stdout, and stderr, flushes
newline-delimited JSON-RPC frames from `Client.take_outbound()`, feeds inbound lines to
`Client.feed()` in strict arrival order, and captures a bounded, UTF-8-safe tail of child stderr.
`connect` wraps spawning and protocol negotiation (including `ProtocolMode.Auto` probing and
single-restart legacy fallback) under one `startup_timeout` deadline.

## Design decisions and trade-offs

- **Separate from `pkg/mcp/stdio`:** `pkg/mcp/stdio` is the server-side runner and stays at
  `caps: [.Stdio]`. Putting the subprocess client runner in `pkg/mcp/process` avoids forcing
  `.Process` or `.Clock` onto MCP servers and keeps the flat two-segment package layout (`mcp`,
  `mcp.client`, `mcp.process`, `mcp.stdio`, `mcp.testing`).
- **Caller passes `std.sys.Command` directly (no `std.sys.Env`):** `Child.spawn` and `connect` take
  `std.sys.Command` instead of introducing a duplicate `program`/`args`/`cwd`/`env` struct, and
  never require `std.sys.Env`. `cmd.env: .None` inherits the parent environment, `.Some([])` runs
  with a strictly empty environment, and `.Some([...])` replaces it.
- **Linear `Child` handle, `close_grace`, and `abort`:** `Child` wraps `std.sys.IoChild`, so it is
  structurally linear and must be consumed by `Child.close` or `Child.abort`. `Child.close` closes
  stdin, waits up to `close_grace` (default 2s), drains remaining stderr, and calls `IoChild.abort`
  to terminate any lingering process group (and release pipes and the scoped `SIGPIPE` guard).
- **`Auto` probe and restart-once-in-legacy:** `connect` caps the `server/discover` probe at
  `min(probe_timeout, startup_timeout / 3)`. On probe timeout, it calls `Client.probe_timed_out()`
  to fall back to legacy `initialize` on the same child. If the child exits during the `Auto` probe
  (common for handshake-era servers that exit on an unknown `server/discover`), `connect` restarts
  `cmd` once with `ProtocolMode.Legacy` using the remaining `startup_timeout` budget. It never
  runs a sibling probe and never restarts on `LimitExceeded` or `VersionMismatch`.
- **Single framing limit and fail-closed overflow:** `Child` reads the maximum inbound line length
  from `client.max_message_bytes()` via `mcp.LineFramer`. On an overlong line (`.TooLong`), `Child`
  immediately aborts the subprocess instead of continuing to read a corrupt or oversized stream,
  closes `client`, and rewrites pending call failures to `Error.Kind.LimitExceeded` while
  preserving each call's `Execution` (`NotStarted` or `MayHaveRun`). When no call is pending, it
  emits `Event.InvalidMessage` with `LimitExceeded`.
- **Bounded, UTF-8-safe `stderr_tail` and sliced polling:** `Child.next` polls stdout in slices of
  at most `read_slice` (default 50ms) and drains stderr non-blockingly on every step so a chatty
  server cannot fill the pipe or grow `IoChild`'s internal stderr buffer without bound. Only the
  last `max_stderr_bytes` (default 4,096; `0` disables capture) are kept, skipping up to 3 leading
  UTF-8 continuation bytes after a cut so multi-byte scalars are never split. The tail is attached
  to `Client.close` on EOF, broken pipe, or `Child.close`. `Child` never writes to the host
  process's stdout or stderr.
- **Outbound newline guard:** `Child.flush` scans every drained frame for embedded `\r` or `\n` and
  fails with `Error.Kind.InvalidMessage` without writing to the pipe.
