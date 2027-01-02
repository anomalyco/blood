# actor

Typed, pure-Blood local actor runtime (`namespace actor`, `caps: [.Clock, .Scheduler]`, zero FFI,
zero `unsafe`, depending only on `pkg/schedule`; `pkg/verify` is a test-only dependency).

One unified package brings together the local actor patterns of Actix, Erlang/OTP, Gleam OTP,
Ractor, Kameo, Akka/Pekko Typed, Pony/CAF, and Orleans over Blood's ownership model, effect
system, and structured concurrency. Because Blood has no `async`/`await` or native stackful fibers,
`Pool` multiplexes many actors onto `W` worker tasks using turn-based scheduling with per-worker
ready queues, work stealing, and a per-turn `throughput` quantum, while `Arbiter` runs actors on a
single thread with zero locks and a virtual clock.

## Design principles & Blood advantages

- **Non-blocking `tell`, caller-chosen waiting, mandatory `ask` timeout.** `tell` and `request`
  never wait for mailbox capacity or a reply (they may briefly contend on short internal mutexes
  such as a per-actor `UserBox`). Waiting is chosen explicitly at the call site via `tell_within(msg, timeout)` (FIFO
  direct slot handoff, like Go's `hchan.sendq` / `select` with `time.After`) and
  `ask(timeout, build)` (one shared monotonic deadline covering admission, waiter registration, and
  reply). Together with `Cell.wait` / `Cell.wait_within` and `Address.wait` / `Address.wait_within`,
  they declare `needs { std.sys.Clock }`, so pure `Actor` / `SyncActor` / `StateMachine` / `Grain`
  handlers (`needs {}`, including `stopped`) cannot call them at compile time.
- **Zero-`dyn`, zero-copy message passing.** Handlers are monomorphized (no per-message `Box<dyn>`
  envelope), owned buffers move with zero refcounting, `Reply<R>`/`Pending<R>` use a single
  `WaitFlag`-backed slot (64 bytes for a `u64` payload, growing with `R`; 8 B handles, lock-free
  `Reply.is_closed()`), and `Context.tell_local`
  inlines the first outbound send per turn for zero-allocation forwarding.
- **Linear replies and payload-lock-free `decline`.** `Reply<R>`, `Pending<R>`, `Address<M>`,
  `WeakAddress<M>`, and `Cell` are must-consume (`!Discard`) yet `Portable + Shareable` (so they
  borrow directly into `fork { ... }`). `Reply.decline` and `Reply.reject` encode errors directly in
  the atomic state without locking the payload mutex (calling `WaitFlag.notify_all`, which may
  briefly take `WaitFlag`'s internal waiter-line lock, only if `Pending` is already parked). Every
  `Message.decline` runs strictly outside internal runtime locks, and `on_stop` always completes
  before `Cell.wait` / `Cell.watch` wakes.
- **Honest per-runner contexts.** `Inbox`, `Arbiter`, `Arbiter.Live`, and `Pool` share `Context<M>`
  (verified by a shared conformance suite). `SyncArbiter` uses the narrower `SyncContext` (no
  timers or local links), and `Silo` uses `GrainContext<K, M>` (`tell_key`, `deactivate_on_idle`,
  `delay_deactivation`, volatile timers, no ephemeral `Id` links).
- **Strict `MailboxConfig` parity.** `Overflow` is `{ Reject, DropOldest, DropNewest }`.
  `DropOldest` evicts atomically at admission time (even while a handler is blocked) across every
  runner, and unstashed messages replay from a separate lane that is never evicted.

## Honest boundaries

- **Runtime traps are not caught.** Supervision, links, and monitors handle typed failures
  (`Outcome.Fail`, `ExitReason.Failed`), `kill`, `LinkedExit`, and normal/shutdown exits. Blood
  runtime traps (integer overflow, bounds checks, failed assertions) abort the process with exit
  101; isolate untrusted or trapping work in separate OS processes.
- **Cooperative turns and `kill()`.** Turns are not preempted. `Supervisor.Group` never starts a
  replacement while the previous incarnation is still alive; after `shutdown_timeout` (default 5 s)
  it calls `kill()`, and after `kill_timeout` (default 5 s) it escalates with `ExitReason.Failed`
  (or quarantines the slot in `Stuck` when `kill_timeout` is `.None`).
- **Priority signal lane.** `Exit`, `Down`, and timers travel ahead of user messages (capped at 16
  consecutive signals when user work is queued), so `Exit`/`Down` may overtake earlier user
  messages from the same sender (matching Pekko, Ractor, and Proto.Actor). Cancelled timer ticks
  and `demonitor`ed `Down` signals are suppressed before dispatch.
- **Volatile `Silo`.** `Silo` is an in-memory, single-process activation cache with volatile timers
  (no built-in durable reminders or distributed placement). On `Silo.open_sharded`, `max_active`
  and `ingress_capacity` apply per shard; pass a secret `seed` for untrusted keys (same for
  `Router.new`).
- **Inline-`fork` targets & single-process scope.** Live runners (`Inbox`, `SyncArbiter`,
  `Arbiter.Live`, `Pool`, `Silo.Live`, `Supervisor.Group`) require concurrent `fork` execution
  (such as `std.tasks.Tasks.Live`); on native `Tasks.Deterministic` and `wasm32`, use pure
  `Arbiter` and `Silo`. Effectful `*_with` callbacks can still capture `std.sys.Clock`, so avoid
  calling `ask`, `tell_within`, `wait`, or `wait_within` toward the current actor (including in
  `on_stop`, before `Cell` completion) or peers sharing the same worker pool or `Silo.Live` shard
  (pass a `reply_to` `Address` and correlation ID instead). Remote actors and OS-process isolation
  are out of scope.
- **Single-actor `4P -> 1C` fan-in.** Because `pkg/` contains zero `unsafe`, unbounded `UserBox`
  uses a per-actor `std.sync.Mutex` (with O(1) full-ring swap on dequeue); for bounded power-of-two
  `1..=4096` `Inbox` and `SyncArbiter` (`Reject`/`DropNewest`), `std.sync.Channel`'s lock-free Vyukov ring is used.

## Components

| Concept | Types | Notes |
| --- | --- | --- |
| Identity & lifecycle | `Id`, `TimerId`, `MonitorId`, `WatchId`, `ChildId`, `Actor<M>`, `Message`, `Plain<T>`, `Event<M>`, `Outcome`, `Running`, `Status`, `ExitReason`, `Signal`, `Error`, `SendError<M>` | IDs wrap `std.NonZeroU64` (`Option<Id>` is 8 B). `Outcome.Stop` and `Context.stop()` invoke `Actor.stopping`. |
| Handles & RPC | `Address<M>`, `WeakAddress<M>`, `Cell`, `Reply<R>`, `Pending<R>`, `pipe` | `Address`/`WeakAddress` are 24 B and cycle-safe (`Ping <-> Pong`, `A -> B -> C -> D`, `Reply<Address<Self>>`). `Reply`/`Pending` are 8 B and work uniformly for linear `?Discard + Message` replies. |
| Context & stash | `Context<M>`, `Stash<M>`, `MailboxConfig`, `Overflow`, `Disconnect`, `DeadLetter`, `Stats` | Priority signal lane, separate `replay` lane, bounded `user` lane, bounded `notify`, `tell_local`, `std.sys.TimerHeap` timers, lazy `set_receive_timeout`, and `Disconnect` (`.Stop` default on `open`/`SyncArbiter.Config`, `.KeepAlive` on `Pool`/`Arbiter.Live`). |
| Dedicated & sync pool | `open`, `Inbox<M>`, `SyncArbiter<M>`, `SyncActor<M>`, `SyncContext` | `Inbox` supports `run_restarting` (in-place, `Event.Restarting`) and `run_supervised` (fresh state, `Event.Started`). `SyncArbiter` bounds in-flight wakeups to `<= workers`. |
| Pinned & simulation | `Arbiter<S, M>`, `Arbiter.Live<S, M>`, `Arbiter.Handle` | Pure `Arbiter` has no `needs` and no `Portable` bound on state `S` (`M: Portable` when stepping), in-place `SlotMap.update`, virtual-time `run_for`, and `.Seeded` order. `Arbiter.Live` pins `!Portable` state to one thread. |
| M:N dispatcher | `Pool<S, M>`, `Pool.Config` | Sharded directory, per-actor `UserBox`, per-worker ready queues with work stealing, bounded 1-slot `runnext`, and batched parallel shutdown/abort reaping. |
| Supervision | `Supervisor`, `Supervisor.Group`, `Supervisor.Handle`, `RestartPolicy`, `RestartTracker` | `OneForOne`, `OneForAll`, `RestForOne`; `Permanent`, `Transient`, `Temporary`; per-child `pkg/schedule` backoff with healthy-uptime reset; non-blocking single-incarnation gate. |
| State machines | `Machine<S, D, M>`, `StateMachine<S, M>` | Implements `Actor<M>` (`S: Clone + Eq + Storable`): `state_enter`, bounded `Postpone`, `RepeatState`, `state_timeout`, `event_timeout`, `next_event`, `stopping`/`restarting`. |
| Discovery & routing | `Registry<M>`, `Group<M>`, `PubSub<M>`, `Router<M>` | `Registry` stores `WeakAddress` with `Cell.watch` auto-cleanup. `Group`/`PubSub` use O(1) indexed sets and in-place topic updates. `Router` uses lazy pruning, `Address.load()`, and seeded HRW hashing. |
| Virtual actors | `Grain<K, M>`, `GrainContext<K, M>`, `Silo<K, S, M>`, `Silo.Live<K, M>`, `Silo.Handle<K, M>`, `Silo.Sharded<K, M>` | Lazy single activation, idle-only LRU (O(1) hot path), activate-before-evict, `DeactivateOnIdle`, `delay_deactivation`, `tell_key`, bounded ingress + priority control channel, seeded sharding. |

## Install & quick example

Add `actor` in `package.blood` (`deps: [Dep { name: "actor", caps: [.Clock, .Scheduler] }]`, or
`blood pkg add actor` and follow any printed `Grant` prompt for `schedule`'s `.Clock` edge).

```blood
namespace demo

priv enum Msg {
    Add(u64),
    Get(actor.Reply<u64>),
}

impl actor.Message for Msg {
    fn decline(move m: Msg) {
        match move m {
            .Add(_) => {}
            .Get(r) => r.decline()
        }
    }
}

@derive(Copy)
priv struct Counter { priv total: u64 }

impl actor.Actor<Msg> for Counter {
    fn handle(mut state: Self, move msg: Msg, mut _context: actor.Context<Msg>) -> actor.Outcome {
        match move msg {
            .Add(n) => { state.total += n; .Continue }
            .Get(r) => { let _ = r.send(state.total); .Continue }
        }
    }
    fn stopped(move _state: Self, _reason: actor.ExitReason) {}
}

pub fn main() fails { actor.Error } {
    provide { std.tasks.Tasks.Live, std.sys.Clock.Live } {
        let (addr, inbox) = actor.open<Msg>()?
        defer inbox.close()
        scope {
            let task = fork { inbox.run(Counter { total: 0 }) }
            match move addr.tell(.Add(42)) {
                .Ok(_) => {}
                .Err(e) => actor.Message.decline(e.into_inner())
            }
            assert (try addr.ask<Msg, u64>(std.time.seconds(5), { move r => .Get(move r) })) == .Ok(42)
            addr.release()
            let _ = task.join_ok()
        }
    }
}
```

Inspect the live API with `blood map 'actor.*' --docs`.

## Verification

```sh
blood test pkg/actor/
blood check pkg/actor/ && blood lint pkg/actor/
```
