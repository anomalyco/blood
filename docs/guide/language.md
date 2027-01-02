# Blood Language

Each `.blood` file belongs to one package. `namespace a.b` runs to the next `namespace` or the file's end. No imports: write `p.thing`, or a bare `@prelude` name (`Vec`, `Option`, `Result`, `Map`, `Eq`). `//` and `///` only; omit `;`. Dot paths, never `::`.

## Definitions & visibility
`pub` exports an item or field. A `priv` item is for its file and, by its bare name, for other files of its namespace and package. A `priv fn T.f` is only for its file. You can read a `priv` field only in its package, and write it or build, update or destructure its struct only in its namespace. With neither, it's public for now. Each package declares a qualified name once; `pub` names are globally unique, and qualified `p.helper()` prefers a `pub` match (else declaring-file only). A type's home is its exact `(package, namespace)` (child namespaces like `p.sub` are outside). Bare `@sealed` seals a `trait` (`impl`), non-extern `service` (`layer L: S`), or `struct` (literals, `..`, patterns) to its exact home; `pub` fields stay readable/writable, and a trait's same-home primary `@deriver` may emit its own `@sealed` impl or `priv fn` ops. `linear struct` and `linear enum` construction and destructuring are sealed whole to their exact home even when all fields are `pub` (`privacy_violation` outside).
```blood
namespace shop.cart
pub struct Line { sku: str, qty: u64 = 1 }
@derive(Copy, Eq, Show) pub enum Status { Open, Paid { at: u64 } }
pub fn Line.total(l: Line) -> u64 { l.qty * 3 }
```
A `T.f` that takes a `T` first is a method. Constructors: `T.new`, `T.from_*`, `T.open`.

## Types & ownership
- `u8..u64`, `i8..i64`, `f32`, `f64`, `bool`, `str`, `[T]`, `[T; N]`, `Vec<T>`, `Option<T>`, `Box<T>`, tuples `(A, B)` (`.0`/`.1`), `view T`. Float `*` and `+` are never fused (`a * b + c` rounds twice); call `std.f32.fma` or `std.f64.fma` for one rounding.
- Strings: `"$name"`, or `"${user.name}"` for anything longer (`"$user.name"` is `user`, then the text `.name`); types need `Show`, and a derived one writes `Status.Open`, not `Open`. `$$` is a dollar (`\$` is not an escape; `$` before a non-name like `"$5"` is plain text; write `"${r#if}"` for keyword locals), `r".."`/`r#".."#` are raw, `"""` block strings need a newline after the opener (strip the closing line's indent and preceding newline; still interpolate), `b".."` does not interpolate, and `s.push(t)` appends (no `+`). Single-quoted char literals (`','`, `'\u{e9}'`) are Unicode scalars typed by their integer slot (`u8`/`i8` reject `> 127`; no `b'x'`).
- Struct fields may have defaults; `Row { n: 6, ..old }` takes the rest from `old` (moving fields that aren't `Copy`), `Row { next, n: 0 }` shorthands a local. Recursive structs use `Vec`/`Box`; enums can recurse.
- In a call, labels after the other arguments fill one struct parameter: `list("ab", offset: 5)` is `list("ab", .{ offset: 5 })`. A label never names a parameter.
- Enums: `Shape.Pt(3, 4)` or `.Pt(3, 4)`; a sole named field sits at position 0 (`Option.Some(x)`, `.Ok(v)`, `.Err(e)`); multi-field use braces `.Note { tag: "ok" }`; units `.None`, `.Empty`. No bare `Some(x)`/`Ok(x)`: write `.Some(x)` where the type is known, else `Option.Some(x)`.
- `type Percent = u64 where self <= 100` traps on violation (`Percent(n)`); `Percent.check(n)` -> `Option`. On integer bases, the checker proves literals and path-guarded values (`if n <= 100`).
- `let` is mutable (no `mut`). Params are read borrows unless `mut`/`move`; repeat at call sites (dot receiver `mut` automatic). `@derive(Copy)` copies; `linear` consumes once; others affine (move/`.clone()`).

## Pattern matching
`if x is .Some(v)`, `while x is .Some(v)`, `k is .A | .B`, `let .Some(v) = x else { return }`, `match x { .Some(v) if v > 0 => v, .Some(_) => 0, .None => 0 }`. `match` is exhaustive; `Row { a, .. }` skips the rest; no range/slice patterns; guards only read. `is` takes no tuple, `match` does: `match (a, b) { (.Some(x), .Some(y)) => x + y, _ => 0 }`. `is` binds tighter than `??`. Keep `is` on the left of `&&` to bind in the RHS and true branch; `!(x is .Some(v)) || rhs` binds `v` only in `rhs`; `if mut ... is` is unsupported; nested linear payloads (`Option<Option<Fd>>`) need `match move x`. Positional variant patterns take no `..` rest (write `Pt(a, _)`).

## Loops
```blood
for i in 0..n { }     // or 1..=n
for x in xs { }       // borrow
for x in mut xs { }   // edit in place
for x in move xs { }  // consume Vec
loop (i: u64 = 0, acc: u64 = 0) {
    if i > n { break acc }
    continue(i + 1, acc + i)
}
```
`for` walks ranges, arrays, slices, `Vec`s and `std.Iter`s; for others use `text.chars()`, `map.entries()` (clones), `map.keys_view()`, `set.items_view()`, `bytes.view_of()`. It may take `else`. `if`/`match` are expressions; `break val` is the loop value; bare `break`/`return` yield `()`. Stateful loops step via `continue(..)` or exit via `break`, `return`, or a non-unit tail.

## Generics & traits
`fn twice<T>(x: T, f: T -> T from { f }) -> T { f(f(x)) }`. Type args infer; write `<Line>` only when unconstrained. Plain `<T>` on `fn`/`impl`/`trait` requires `Discard`; `?Discard` accepts linear values. `struct`/`enum` headers have no implicit `Discard`; `<T: Discard>` opts in. `@derive(...)` writes impls; `==`/`!=` dispatch via `std.Eq`, `< <= > >=` via `std.Ord` (only operator traits; arithmetic built-in). Common derives: `Copy`, `Eq`, `Ord`, `Hash`, `Show`, `Default`, `std.Draw`, `bind.Pack`, `cli.Command`, `abi.C`, `abi.Metal`. `.clone()` is built in (structural for non-`linear`, non-`@interior_mut` types whose fields are `Clone`; views/slices clone the borrow, `mut` refs do not): never derive it, and never `impl` a structural trait (`std.Clone`, `std.Copy`, `std.Discard`, `std.Storable`, `std.Portable`, `std.Shareable`). No `as`: write `x.to_u64()`.

## Functions, failures, closures
`fn f(x: T) -> U needs { S } fails { E }`: return type precedes `needs`/`fails`; optional `requires cond`, `ensures { r => cond }`. `fail .Bad { code: 42 }` picks the unique `fails` variant. `?` propagates, `??` defaults, `catch { E { .. } => v }` handles: name an enum error's variant, join patterns with `|`, pass others on: `_ => ?`. Closures go straight into calls: `xs.filter { x => x.ok }`, `{ (a: T, b: T) -> Ordering => b.n.cmp(a.n) }`; zero-arg `retry() { refresh() }` / `{ => refresh() }` (argument). Types: `A -> B` (read borrow, right-assoc), `() -> R`, `(A, B) -> R`, `(mut T) -> R`; clauses `from { .. }` then `fails E`. A stored closure (`fn(T) -> R`) can't capture (call a field via a local: `let run = job.run; run(2)`). Trailing `{` must sit on the same line (parenthesize closures in `if`/`while`/`match`/`for` headers); bare `retry { refresh() }` is rejected (use `retry() { refresh() }` or `retry { => refresh() }`). Unannotated binders inherit `mut` from an expected `mut` param (`move` and `: T` stay explicit); explicit `-> R` requires parenthesized params (`{ (x) -> R => body }`; parens without `-> R` are rejected). Prefix `view` binds tighter than `->`; `from { .. }` and `fails E` bind to the rightmost `->`. `requires`/`ensures` are pure, total runtime contracts on free functions only (not trait/impl, service/layer, or intrinsic ops): `requires` blames the caller, `ensures` blames the callee and is skipped on `fail`, and trivial unsigned-literal violations fail `contract_violation_static`.

## Numbers & operators
`/` truncates toward zero; `%` takes the left operand's sign. `+ - *`, unary `-`, `/ 0`, `MIN / -1`, `MIN % -1`, and shifts `>= width` are checked in dev and release; use `checked_add`/`checked_div`, `wrapping_add`, or `@overflow(wrap)` (division/remainder stay checked). Compound assignments (`+=`, `-=`, `*=`, `/=`, `%=`, `|=`, `&=`, `^=`, `<<=`, `>>=`) work on locals and `mut` places. Int `to_*()` keeps low bits on narrow, preserves bits at equal width, and widens by source signedness (never traps); `>>` is arithmetic on signed, logical on unsigned. Float `to_*()` truncates toward zero and saturates (NaN -> `0`; `to_i32_sat`/`to_u32_sat` make it explicit). `rotate_left`/`rotate_right` take a same-type count reduced mod width without trapping; `reverse_bits` works on all int widths; `swap_bytes` is unsigned-only. Precedence (tightest first, left-assoc except `??` and `=`): `-x !x ~x`, `* / %`, `+ -`, `<< >>`, `&`, `^`, `|`, `< <= > >=`, `== !=`, `is`, `&&`, `||`, `??`, `=`. Unsigned comparisons and unsigned-LHS shift counts zero-extend the narrower unsigned operand (no `usize`); arithmetic, bitwise, and signed ops do not widen. Put a space after `-` or `|` to continue a line.

See also: `blood guide std`, `blood guide ownership`, `blood guide effects`
