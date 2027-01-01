# schedule

Pure-Blood, composable retry and repeat schedules with an inline-first AST (6 nodes inline, spilling
to `Vec` beyond that), epoch-stamped state bound into `Driver` (4 slots inline, spilling to `Vec`
beyond that), `std.time.Duration` delays saturating at `std.i64.MAX` nanoseconds, deterministic
jitter, 5-field cron, and no FFI. The package is pure (`caps: []`); effectful `retry` and `repeat`
runners live in `pkg/schedule/run` (`schedule.run`, `caps: [.Clock]`).

## Files

- `schedule.blood` - schedule AST, validated `Jitter.range` / `exponential_ratio`, and infallible
  `move`-receiver combinators
- `driver.blood` - epoch-stamped iterative `Driver` and deterministic `dry_run` (zero heap
  allocations on the inline path; `dry_run` allocates its returned `Vec`)
- `budget.blood` - zero-allocation inline-atomic `RetryBudget` token bucket; wrap it in
  `std.sync.Shared.new(budget)` when escaping ownership is needed
- `cron.blood`, `cron/parse.blood`, `cron/search.blood` - 5-field cron schedules
  (`CronSchedule.upcoming` allocates its returned `Vec`)
- `math.blood` - `sat_shl_u64`, `sample_inclusive`, and `std.time.Duration` clamping (construct
  durations with `std.time.{millis, seconds, nanos}`)

## Tests

```sh
blood check pkg/schedule/
blood test pkg/schedule/
```
