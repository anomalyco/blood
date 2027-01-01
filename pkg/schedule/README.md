# schedule

Pure-Blood, composable retry and repeat schedules with an inline-first AST (6 nodes inline, spilling
to `Vec` beyond that), epoch-stamped state bound into `Driver` (4 slots inline, spilling to `Vec`
beyond that), `std.time.Duration` delays saturating at `std.i64.MAX` nanoseconds, deterministic
jitter, 5-field cron, and no FFI. Only the runners need a capability, `std.sys.Clock`, so the
package declares `caps: [.Clock]`.

## Files

- `schedule.blood` - schedule AST, validated `Jitter.range` / `exponential_ratio`, and infallible
  `move`-receiver combinators
- `driver.blood`, `run.blood` - epoch-stamped iterative `Driver`, deterministic `dry_run` (zero
  heap allocations on the inline path; `dry_run` allocates its returned `Vec`), and runner helpers
  (`retry`, `retry_if`, `retry_with_hint`, `retry_with`, `retry_with_budget`, `repeat`,
  `repeat_while`); `retry_with_budget` charges budget tokens only for `Step.Continue` retries,
  never the terminal `Step.Done` failure
- `budget.blood` - zero-allocation inline-atomic `RetryBudget` token bucket borrowed directly by
  `retry_with_budget`; wrap it in `std.sync.Shared.new(budget)` when escaping ownership is needed
- `cron.blood`, `cron/parse.blood`, `cron/search.blood` - 5-field cron schedules
  (`CronSchedule.upcoming` allocates its returned `Vec`)
- `math.blood` - `sat_shl_u64`, `sample_inclusive`, and `std.time.Duration` clamping (construct
  durations with `std.time.{millis, seconds, nanos}`)

## Tests

```sh
blood check pkg/schedule/
blood test pkg/schedule/
```
