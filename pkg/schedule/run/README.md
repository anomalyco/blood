# schedule.run

Retry and repeat runners over `pkg/schedule` (`retry`, `retry_if`, `retry_with_hint`, `retry_with`,
`retry_with_budget`, `repeat`, `repeat_while`). Each runner reads monotonic time and sleeps via
`std.sys.Clock`, so the package declares `caps: [.Clock]` while `pkg/schedule` itself stays
`caps: []`.

`retry_with_budget` charges budget tokens only for `Step.Continue` retries, never the terminal
`Step.Done` failure.

## Tests

```sh
blood check pkg/schedule/run/
blood test pkg/schedule/run/
```
