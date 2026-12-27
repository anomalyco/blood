# im

Persistent immutable collections with structural sharing: a 32-way HAMT `Map<K, V>`, its thin `Set<T>` wrapper, and a 32-way RRB `Vector<T>` with a tail leaf. Pure Blood: `caps: []`, no FFI, zero `unsafe`.

## Ownership and reads

All three handles are linear: duplicate a snapshot with `.share()` and dispose every handle with `.release()`. Mutating operations consume the handle and return a new version; unchanged subtrees are shared through `Shared` nodes and reclaimed when the last handle on a node is released.

Values live behind `Shared` nodes, so lookups borrow through non-escaping `*_with` callbacks and require `R: std.Storable` on the callback result:

```blood
let m: im.Map<u64, u64> = im.Map.new()
let m = im.Map.insert<u64, u64>(move m, move 7u64, move 42u64)
let found = im.Map.get_with<u64, u64, u64>(m, 7u64, |v: view u64| -> u64 { v })
assert found is .Some(x) && x == 42u64
im.Map.release<u64, u64>(move m)

let v: im.Vector<u64> = im.Vector.new()
let v = im.Vector.push<u64>(move v, move 9u64)
let (v, popped) = im.Vector.pop_with<u64, u64>(move v, |x: view u64| -> u64 { x })
assert popped is .Some(x) && x == 9u64
im.Vector.release<u64>(move v)
```

## API

- `Map<K, V>`: `new`, `len`, `share`, `release`, `insert`, `remove`, `contains`, `get_with`, `for_each`, plus `root_refs` and `shared_nodes` diagnostics.
- `Set<T>`: `new`, `len`, `is_empty`, `share`, `release`, `insert`, `remove`, `contains`, `for_each`, `root_refs`, `shared_nodes`.
- `Vector<T>`: `new`, `len`, `is_empty`, `share`, `release`, `get_with`, `first_with`, `last_with`, `push`, `pop` (drops the last element), `pop_with`, `set`, `split_at`, `concat`, `root_refs`, `tail_refs`, `shared_nodes`.

Bounds: keys/members/values must be `std.Portable + std.Shareable`; map operations also require `K: std.Eq + std.Hash`. No `Clone`, `Default` or `Storable` bound is needed on stored keys or values (only on callback results). `Vector.set` and `Vector.split_at` fail with `std.NotFound` past the end and release their input handle before failing.

## Properties

- `Map` branches 32 ways with 5 hash bits per level, bitmap-compressed children, and collision buckets when 64-bit hashes match. Expected `O(log32 n)` lookup, insert and remove with path copying of at most one branch per level.
- `Set<T>` wraps `Map<T, ()>`, so it shares the same trie and ownership behavior.
- `Vector` keeps a 1..=32 element tail leaf and a 32-way RRB tree with cumulative size tables; leaves and branches are relaxed (1..=32 children) with element-balanced splitting during concat, giving expected `O(log32 n)` index, push, pop, set and split, and `O(log n)` concat across heights.
- `root_refs`, `tail_refs` and `shared_nodes` expose `Shared.strong_count()` so tests can assert snapshot handles and shared structural nodes directly.

## Verification

```sh
blood test pkg/im/
```
