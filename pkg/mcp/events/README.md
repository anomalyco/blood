# `mcp.events`

Pure-Blood, zero-unsafe, sans-I/O implementation of the **MCP Events** extension
(`io.modelcontextprotocol/events`, `namespace mcp.events`, `caps: []`), layered strictly on the
public APIs of `pkg/crypto`, `pkg/mcp`, `pkg/mcp/client`, and `pkg/jsonrpc`.

> **Status: Beta (SEP-3415).** Requires MCP protocol revision `2026-07-28` or later (relies on
> `server/discover`, per-request client capabilities, and `subscriptions/listen`). Webhook HMAC
> helpers require `needs { crypto.Crypto }` (`crypto.hmac.sha256`); callers provide a backend layer at the root.

## What is included

- **Capabilities and constants:** `EXTENSION_ID`, `MIN_PROTOCOL_VERSION`, `META_SUBSCRIPTION_ID`,
  method/notification/header constants, SEP-3415 error codes (`-32023` through `-32027`),
  `is_stream_rejected`, `server_capability`, `client_capability`, `server_supports`, and
  `name_header_mappings`.
- **Client helpers (`client.blood`, `codec.blood`):** `list_page`, `poll`, `open_stream`,
  `subscribe`, `unsubscribe`, plus `decode_list`, `decode_poll`, `decode_subscribe`, and
  `decode_notification`. For `x-mcp-header` annotations on `EventType.input_schema`, call
  `mcp.client.validate_mcp_headers` and `mcp.client.extract_mcp_headers` directly; per SEP-3415,
  Streamable HTTP clients MUST exclude event types whose `input_schema` fails
  `validate_mcp_headers` (non-HTTP transports may ignore the annotation).
- **Server helpers (`server.blood`):** `Catalog` (validated with `std.BTreeSet<str>`),
  `parse_request` (returns `.None` for non-`events/*` methods for chaining), `reply_list`,
  `reply_poll`, `reply_subscribe`, `reply_unsubscribe`, `reply_stream_end`, and `emit_stream`
  (delegates to `mcp.Session.notify_call` so `Session.Config` outbound bounds apply automatically).
- **Liveness and policy (`policy.blood`):** `StreamPolicy`, `HeartbeatTracker`,
  `clamp_poll_interval`, and bounded FIFO `EventDeduper`.
- **Webhooks (`webhook.blood`):** `validate_webhook_secret`, `is_valid_webhook_id`, `sign_webhook`,
  `WebhookHeaders`, `verify_webhook` (Standard Webhooks `v1,` HMAC-SHA256 with built-in timestamp
  freshness check before hashing, single-pass HMAC, at most 16 space-delimited tokens, and `v1a,`
  tolerance), `verify_webhook_timestamp`, `verify_challenge`,
  `decode_webhook_body`, and `encode_webhook_body`.

## Design decisions and trade-offs

- **All three delivery modes, open `DeliveryMode`:** supports `poll` (`events/poll`), `push`
  (`events/stream`), and `webhook` (`events/subscribe` / `events/unsubscribe`).
  `DeliveryMode.Other { name }` preserves unknown future modes instead of dropping them.
- **No `Clock` capability (`caps: []`):** `HeartbeatTracker` takes caller-supplied monotonic
  `now_ns: u64` timestamps and `verify_webhook_timestamp` takes `now_secs: i64`. All deadline math
  uses `saturating_mul` / `saturating_add`, and `is_dead` compares elapsed time so a deadline
  saturated at `std.u64.MAX` does not report dead early.
- **`3 x heartbeat` liveness (`90s` ungranted):** `StreamPolicy` defaults to
  `missed_heartbeats: 3` and `ungranted_heartbeat: 30s`, matching SEP-3415's three-interval
  liveness rule and `30s` recommended default before `notifications/events/active` arrives.
- **`3s` poll interval floor:** `clamp_poll_interval` raises a server's `nextPollMs` to
  `StreamPolicy.poll_interval_floor` (default `3s`, stricter than the spec's `1s` suggested
  default) so a misbehaving server cannot induce a tight poll loop when `hasMore` is `false`.
- **Events are untrusted and grant no authority:** `Occurrence.data` is untrusted external input.
  Receiving an event never grants authorization to execute a tool; callers must still apply normal
  MCP authorization and policy checks at action time. Webhook receivers must verify signatures over
  the exact raw HTTP body bytes before calling `decode_webhook_body`, and servers remain
  responsible for authentication, delivery-time SSRF IP checks, no-redirect POSTs, and endpoint
  verification.
- **Strict composition over public `mcp` / `mcp.client` APIs:** `pkg/mcp` and `pkg/mcp/client` are
  left untouched. Two `pkg/mcp` boundaries follow from that:
  - `mcp.RawRequest` does not yet expose the inbound JSON-RPC wire `id`, so server callers pass
    `SubscriptionId` explicitly in `StreamMessage` and `reply_stream_end` (captured from the raw
    JSON-RPC frame before `Session.feed`).
  - `mcp.Session` counts forwarded `events/stream` calls against `Session.Config.max_in_flight`;
    hosts serving many concurrent push streams should size `max_in_flight` accordingly until
    `pkg/mcp` supports exempting long-lived stream requests.
- **Tolerant `events/list`, strict wire types:** `decode_list` skips malformed entries into
  `EventTypePage.skipped` (matching `mcp.client.ToolPage`) and preserves the full entry in
  `EventType.raw`. `reply_list` emits `ListEventsResult` (`PaginatedResult`, without
  `CacheableResult` fields) to match the SEP-3415 Beta schema. `Occurrence.data` is
  `mcp.JsonObject` per SEP-3415, and absent or `null` cursors both decode to `.None`.
  `WebhookDelivery` implements `std.Show` manually to redact `secret` as `"<redacted>"`.
