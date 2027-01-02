# Resilience: Retries, Limits, Pools and Timeouts

Blood builds fault handling from small, explicit primitives: `pkg/schedule` for backoff and retry
budgets, `pkg/ratelimit` for token buckets, `pkg/pool` for bounded resource reuse, and `std.sync` /
`std.tasks` for concurrency caps, coalescing, and deadlines. There is no standalone circuit-breaker
or request-hedging package yet; compose `RetryBudget`, `Limiter`, `Semaphore`, and `with_timeout`.

## Schedules and retries (`pkg/schedule`, namespace `schedule`)

- Constructors (`std.time.Duration` spans, `-> Schedule`): `never()`, `once()`, `forever()`,
  `recurs(n)`, `spaced(d)`, `fixed(d)`, `windowed(d)`, `linear(d)`, `exponential(d)`,
  `exponential_ratio(d, num, den)` (`fails { Error }`), `fibonacci(d)`.
- Combinators (infallible, `move` receiver): `.jittered(kind)`, `.capped(d)`, `.min_delay(d)`,
  `.max_elapsed(d)`, `.reset_after(d)`, `.with_recurs(n)`, `.intersect(b)`, `.union(b)`,
  `.and_then(b)`.
- `Jitter`: `.Full`, `.Equal`, `.Decorrelated`, `Jitter.range(min_bps, max_bps)?`. Place
  `.capped(d)` directly around `.jittered(.Decorrelated)` (before `.max_elapsed` or another
  `.jittered`) so decorrelated draws stay bounded.
- Runners (`pkg/schedule/run`, `schedule.run`, need `std.sys.Clock`): `retry`, `retry_if`,
  `retry_with`, `retry_with_hint`, `retry_with_budget`, `repeat`, `repeat_while`.
- `RetryBudget`: `RetryBudget.new(capacity, reward)`, `with_initial(capacity, initial, reward)`,
  and `close(move b)` cap aggregate retry amplification across callers.
- Pure stepping and cron: `Driver.step(mut d, now_ns, entropy, delay_hint) -> Step`
  (`.Continue { delay, next_at_ns, step }` or `.Done`) and
  `CronSchedule.parse(expr) -> CronSchedule fails { CronError }`.

## Rate limiting (`pkg/ratelimit`, namespace `ratelimit`)

All limiters take an explicit `now_ns: u64` for deterministic tests and caller-owned clocks:

- `Limiter.new(config: Config)`: `allow(mut lim, now_ns)`, `allow_n`, `check`, `check_n`
  (`-> Decision`), `reserve(mut lim, now_ns, max_wait_ns)` / `reserve_n` (`-> ReserveDecision`),
  `cancel(mut lim, now_ns, reservation)`, `available_tokens`, `reset`, `set_config`/`set_rate`/`set_burst`.
- `AtomicLimiter.new(config)` / `with_origin(config, origin_ns)` for shared lock-free limiting.
- `KeyedLimiter.new<K>(config: KeyedConfig)` and `ShardedKeyedLimiter.new<K>(config)` for per-key
  limits (both `fails { ratelimit.Error }`).

## Resource pools (`pkg/pool`, namespace `pool`)

- `Pool.new<T: ?Discard>(config: Config) -> Pool<T> fails { Error }` and
  `KeyedPool.new<K, T>(config, max_per_key)`.
- `Pool.acquire(mut p, now_ns) -> AcquireOutcome<T> fails { Error }` hands out a linear
  `LeaseTicket` (or `KeyedTicket`). Return it via `Pool.release`, `Pool.release_if_healthy`, or
  `Pool.discard(mut p, move ticket)`.
- Lifecycle: `evict_expired(mut p, now_ns)`, `drain_retired(mut p)`, `close(mut p)`,
  `into_idle(move p)`, `stats(p) -> Stats`.

## Concurrency caps, coalescing and timeouts (`std`)

- `std.sync.Semaphore`: `Semaphore.new(permits)`, `with_permit(s, n, body)` (forwards `fails E` and
  releases on exit), `acquire_timeout(s, n, timeout: std.time.Duration) -> bool`. Note that task
  cancellation does not wake `Semaphore.acquire`; use `acquire_timeout` when bounding waits.
- `std.sync.SingleFlight<K, V, E>` coalesces concurrent calls for the same key into one run:
  `new()`, `share(sf)`, `release(move sf)`, `in_flight(sf)`, `forget(sf, key)`, `run_shared`, and
  `run_cloned` (both `fails { std.tasks.Cancelled }`).
- Deadlines and fan-out caps: `with_timeout(d) { ... }` (fails `std.tasks.Timeout`; `d <= 0` fails
  immediately; needs a concurrent `Tasks` layer to preempt blocked work),
  `scope(max_concurrency = N)`, `std.tasks.for_n_bounded`/`for_n_unordered`, and
  `CancelToken.wait_timeout(tok, timeout_ns)`.

```blood
test "singleflight coalesces" {
    let sf = std.sync.SingleFlight.new<str, u64, u64>()
    defer std.sync.SingleFlight.release(move sf)
    let res = sf.run_cloned("k") { .Ok(7u64) }?
    assert res is .Ok(7u64)
}
```

## Protocol helpers

- HTTP (`pkg/http/client`): `http.client.Retry(move config: RetryConfig)` and
  `http.client.execute_with_retry(req, move config)`.
- SQL (`pkg/sql`): `is_retryable`, `tx_retry`, `tx_retry_with`, `tx_retry_write`.
- gRPC (`pkg/grpc`): `Deadline`, `CallOptions.with_timeout_ms`, `with_deadline_unix_ns`.
- Cache (`pkg/cache`): `Loading<K, V, E>` with `Loading.Config.retry_ns` and `run_refresher`.

See also: `blood guide concurrency`, `blood guide http`, `blood guide testing`.
