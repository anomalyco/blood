# `pkg/mcp/tasks`

Pure-Blood, zero-`unsafe`, sans-I/O implementation of the Model Context Protocol (MCP) Tasks
extension (`io.modelcontextprotocol/tasks`, `namespace mcp.tasks`, `caps: []`), layered strictly on
the public APIs of `pkg/mcp`, `pkg/mcp/client`, and `pkg/jsonrpc`.

> **Status (Beta to Core, SEP-2663):** This package targets the `2026-07-28` `ext-tasks`
> specification only. The superseded `2025-11-25` experimental core tasks surface (including
> `tasks/list`, blocking `tasks/result`, nested `task` envelopes, and the renamed `ttl` /
> `pollInterval` fields) is intentionally excluded; `parse_request` rejects unknown `tasks/*`
> methods with `-32601`.

## Surface

- **Capabilities and routing:** `EXTENSION_ID`, `server_capability`, `client_capability`,
  `server_supports`, `client_supports`, and `name_header_mappings` (`tasks/get`, `tasks/update`,
  and `tasks/cancel` all map `Mcp-Name` to `taskId`).
- **Types and state machine:** `Status` (`working`, `input_required`, `completed`, `failed`,
  `cancelled`) with `Status.is_terminal` and `Status.can_transition`; `Task` (flat
  `CreateTaskResult` metadata using `ttlMs` and `pollIntervalMs`); `DetailedTask` and `Task.State`
  (pairing `input_required` with `inputRequests`, `completed` with `result`, and `failed` with
  `error`); `PollPolicy` with `PollPolicy.clamp_poll_interval`.
- **Client helpers (over `mcp.client.Client`):** `get`, `update`, and `cancel` (each sets
  `RequestOptions.mcp_name` to `task_id`), plus `decode_call_outcome`, `decode_get`,
  `decode_update`, `decode_cancel`, and `decode_notification`.
- **Server helpers (over `mcp.Session`):** `parse_request` (returns `.None` for non-`tasks/*`
  methods so extension parsers chain; enforces per-request `io.modelcontextprotocol/tasks`
  capability with `-32021`), `reply_task`, `reply_ack`, `encode_task_created`,
  `encode_detailed_task`, `notify_status`,
  `missing_capability_error`, `task_not_found_error`, `task_expired_error`, and the bounded
  in-memory `Store`.

## Design decisions and trade-offs

- **Paired `Task.State` instead of loose optional fields:** `DetailedTask` stores status-specific
  payloads inside `Task.State` so a `completed` task without `result`, a `failed` task without
  `error`, or an `input_required` task without `inputRequests` cannot be constructed. Base `Task`
  stays separate because `CreateTaskResult` carries only base metadata.
- **`2026-07-28` revision gate:** `get`, `update`, and `cancel` reject handshake-era clients with
  `mcp.client.Error.Kind.VersionMismatch`, and `parse_request` rejects non-modern requests with
  `-32601` before checking client capabilities. Note that `mcp.Session.Config.extensions` is
  advertised in both `initialize` and `server/discover`.
- **Strict `ttlMs` and `pollIntervalMs` validation:** matching the official MCP conformance
  `wire-fields.ts` checks (stricter than `schema.json`'s `@format int`), `ttlMs` is required on the
  wire as either `null` (`.None`) or a positive integer, and `pollIntervalMs` is optional and must
  be a positive integer when present. Zero, negative, and non-integer values are rejected; legacy
  `ttl` and `pollInterval` keys are never emitted.
- **Bounded, non-echoed `taskId`:** `taskId` is capped at `1_024` bytes (matching
  `mcp.Session.Config.max_id_bytes`; configurable in `Store.Config.max_task_id_bytes`). Error
  messages never echo `taskId`, unknown method names, or untrusted `resultType` / `status` strings.
- **`subscriptions/listen` `taskIds`:** `with_task_ids` and `task_ids` attach and extract bounded,
  deduplicated `notifications.taskIds` (up to 1,024 IDs of at most 1,024 bytes each) on
  `mcp.SubscriptionFilter` for requests and acknowledgements (omitting the key when empty).
  `parse_listen_task_ids` enforces `io.modelcontextprotocol/tasks` with `-32021`
  (`missing_capability_error()`) whenever `taskIds` is present on a `mcp.ListenRequest`, and
  returns `.None` when absent. `notify_status` sends `notifications/tasks` via
  `mcp.Session.notify_subscription` so every frame carries
  `_meta["io.modelcontextprotocol/subscriptionId"]`.
- **No `mcp.http` dependency:** `name_header_mappings()` returns `Vec<(str, str)>` so callers
  using `pkg/mcp/http` can convert entries into `mcp.http.NameMapping` without pulling HTTP/SSE
  code into stdio-only consumers.
- **Caller-supplied clock and task IDs in `Store`:** `Store` uses `std.BTreeMap` (bounded by
  `max_tasks`, default `1_024`) with caller-supplied monotonic `now_ns` and `task_id` so the
  package remains `caps: []`. Because task IDs may act as bearer tokens, servers must generate
  them with a cryptographically secure random source and enforce authorization per request.
- **Task-augmented `tools/call` on `mcp.Session`:** `encode_task_created` returns
  `(body, "task")` (with `"resultType":"task"` also included in `body` for standalone framing).
  Pass `(body, result_type)` to `mcp.Session.reply_raw(call.id, move body, result_type)`, which
  accepts pending `Event.CallTool` as well as `Event.Request` calls on `2026-07-28`.
