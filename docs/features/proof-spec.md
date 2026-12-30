# Proof architecture and verification contract

> Status: normative — invariants, trust boundaries, and milestone plan for Blood's
> proof-carrying toolchain. Query live symbols with `blood map pkg/proof --docs`.

Blood keeps ordinary code fast and non-dependent while erased specs and proofs
scale from bounds elision to functional correctness and constant-time bytes.

## Current status vs. target

- **Built (M1):** `pkg/proof` is a pure-Blood, `caps: []`, Lean-4-compatible pCIC
  kernel (Lean-4 `infer_implicit` + verified `consume_type_annotations` recursors, strict `alpha_eq` NDJSON recursor check, non-transitive unordered-pair defeq cache)
  with `lean4export` v3.1.0 NDJSON, sealed `.bproof` v2 (scoped thm DAGs, pure serial `decode_bproof_into`, sealed `BproofBatch`/`ThmIndepBatch`/`ThmChainBatch` handles for caller-scheduled parallel checking, `keep_proofs`, `encode_bproof_from`), DAG-memoized universe ops, Merkle `level_digest`,
  batched `infer_app`, `Env.save_mark`/`rollback_to`, and `check_boundary`. `apps/blood-check-proof` rechecks bundles standalone
  (`--import`, `--serial`, `--headlines-file`, 500M steps/16M exprs).
  `tools/verify/kernel-lean/CheckExport.lean` replays NDJSON in Lean 4's C++
  kernel anchored to real `.olean`s (`--anchor-module`, `--strict-anchor`, `--allow-unanchored-prefix`, `--spec-prefix`, `--contract-prefix`, `--forbid-prefix`, `--require-sat`, `--headlines-file`).
- **Planned (M2–M5, follow-up PRs):** Out-of-bootstrap pCIC BIR verifier
  (`blood prove` dispatching over a versioned BIR+contract export bundle,
  always-on `defined(e)`, reflective `ring`/`omega`/`lrat`/`bv`, replay-only
  certificate cache, BIR mutation gate, and fail-closed secret-taint analysis),
  formal safe-BIR operational semantics with a certifying VCG and total-callee
  linking (L2-BIR, keeping the VCG and solvers outside the TCB), pure
  `caps: []` `pkg/tls` with locked specs/proofs and Lean-kernel RFC/FIPS
  oracle evaluation, inline `spec`/`proof` syntax, `needs` traces,
  field-level secret taint, and a certifying native backend. Until M4,
  `requires`/`ensures` stay runtime contracts in `blood build`/`test`;
  LLVM, native codegen, and intrinsic backend lowering stay trusted.

## Assurance tiers

Artifacts state their lowest transitive tier; crossing down needs an explicit `Grant`.

| Tier | Guarantee | Backend |
| --- | --- | --- |
| L0 Safe | Default Blood: ownership/memory safety, `needs`/`fails`, runtime guards | LLVM or native |
| L1 Bounded | Trap-free, terminating, `@budget` stack/heap/fuel bounds | LLVM or native |
| L2 Verified (BIR) | Functional contracts, `Model`, `needs` traces, `SPEC_LOCK`, vs. formal BIR | `llvm-unverified` or native |
| L3 Verified (Bytes) | L2 + `IsCompiledFrom` refinement to ISA/OS ABI bytes; optional L3-CT | Certifying native + asm |

Unproved builds never weaken memory safety. At M4, verified functions expose an
unchecked inner entry only to callers proving `requires`, else a checked wrapper.

## Kernel invariants (`pkg/proof`)

- **Core theory:** Lean-4-compatible pCIC (`Sort`, `Prop`, `Pi`, `Lam`, `App`,
  `Let`, `Proj`, `Nat`/`String` literals, single/mutual/nested inductives with
  derived recursors, `Quot`). No cubical TT, no Z3/SMT, and no
  `Lean.reduceBool`/`Lean.reduceNat`.
- **Sealed LCF boundary:** `Env`, `EnvMark`, `ConstTable`, `Receipt`, `ThmOutcome`, and the batch handles (`BproofBatch`, `ThmIndepBatch`, `ThmChainBatch`) hide
  mutable fields/constructors; batch workers bounds-check `name`/`lparams`/`ty` against immutable `base_store` before decoding overlay DAGs. No shadowing; `unsafe`/`partial` refused.
  `Env.rollback_to` reverts only to a saved prefix, evicting post-mark
  `expr_digest_cache` and rejecting stale/foreign marks.
- **Never trust wire metadata:** `add_quot` verifies canonical `Eq` and derives
  `Quot*`; `add_inductive` checks strict positivity, index non-occurrence,
  universe bounds, large elimination, and K-like eligibility, strips `outParam`/`semiOutParam`/`optParam`/`autoParam` only on verified safe zero-axiom identity `Def`s, derives recursors from scratch, and rolls back atomically on failure. The `Bool.true` fast path requires scoped canonical `Bool` and zero universe levels.
- **Normalized `Prop` checks:** `Prop` tests normalize universes to zero so
  `imax 1 0` cannot leak non-`Prop` data via projections or struct eta, and fail closed (`ExpectedSort`/`InvalidProj`) when a type does not reduce to a `Sort` (e.g. under `UnfoldPolicy.Explicit` or cheap reduction).
- **Pinned `Nat`/`String`:** Fast `BigInt` `Nat.*` reduction and `StrLit`
  (`String.ofList`, `Char.ofNat`, 0 axioms, canonical `List`) require matching
  built-in transitive BLAKE3 `full_digest` pins (`NatReduceMode` is `Disabled | Pinned`; no caller-supplied pins). `Env.new_unpinned_bootstrap` (`--unpinned-nat-reduce`) stamps `used_unpinned_nat` transitively on `ConstInfo` and `Receipt` (`PROOF_UNPINNED`, exit 1, rejected by `check_boundary`, disallowed with `--write-bproof`/`--export-lean`).
- **Unfolding & determinism:** `UnfoldPolicy.Explicit` keeps defs opaque unless
  named. Theorems hash by `type_digest`. No wall-clock timeouts; `Budget` caps
  steps (incl. wire DAG nodes), expr/level depth, names/levels/exprs, and `Nat`
  bits. `.bproof` v2 uses a 48-byte BLAKE3-framed header.

## Threat model and boundary gate

`check_boundary` uses structural `NameId`s (never strings) and `hash_name` in `SPEC_LOCK`:

1. **Namespace isolation:** `spec`/`contract` prefixes and all headline
   `Prop`/`sat_prop`/theorem types cannot reach `proofs`, `Proofs`, `lib`,
   `test`, `Lean` (plus any caller-supplied `--forbid-prefix`).
2. **Architecture isolation:** shared contracts cannot reference arch prefixes;
   one architecture cannot reference another.
3. **Purity & pinned axioms:** no `axiom`/`opaque` in `spec`/`contract`;
   `sorryAx`, `Lean.ofReduceBool`, `Lean.ofReduceNat`, `Lean.trustCompiler` are
   always rejected. `propext`, `Quot.sound`, `Classical.choice` are pinned to
   `LEAN4_AXIOM_PINS` (non-overridable); custom `--allow-axiom` requires
   `NAME=HEX64` in `blood-check-proof` (or `--anchor-module MOD` in `CheckExport.lean`).
4. **Closed headlines & non-vacuity:** 0-lparam `def : Prop` proved by a
   0-lparam `theorem`. Paired `sat_prop` for
   `Contracts.<sym>.{bir_valid,verified}` must positively assert
   `Specs.<sym>.pre` and `Specs.<sym>.post` on matching inputs under canonical
   outer `Exists`/`And` (rejecting orphan `pre`/`post`, and requiring a matched
   `Except.ok` witness for `Except`-returning contracts); generic headlines
   reject `True`, reflexive `Eq`, and `Or`/`Pi`/`Not`/`Iff`, and require a
   substantive positive conjunct sharing a non-foundation/non-`Init` constant
   (and a `spec_prefixes` constant whenever the headline reaches one).
5. **Anti-weak-spec & CT:** `blood-check-proof --show` escapes `Name` segments
   and prints `@Const.{u}` + `#depth` binders. BIR taint tracks may-alias origin
   sets, sibling aliases, secret slice lengths, and whole-slot drops (not
   machine-code CT). Specs are checked against `tools/wycheproof`, `tools/tls-bogo`, `tools/tls-limbo`, `tools/binsec`, and
   `tools/ctgrind`, and locked via `SPEC_LOCK`.

## Roles and scope

Separate roles: **Spec**, **Impl/Proof**, **Red-Team**, and **Gate CI**
(`blood-check-proof`, Lean, `nanoda_bin`, oracles, CT). Excludes crypto hardness, entropy freshness, and FIPS 140-3 CMVP.
