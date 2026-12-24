# Proof architecture and verification contract

> Status: normative — invariants, trust boundaries, and milestone plan for Blood's
> proof-carrying toolchain. Query live symbols with `blood map pkg/proof --docs`.

Blood's verification goal is a single-language, proof-carrying, certifying systems
toolchain: ordinary Blood stays fast and non-dependent, while erased specifications
and proofs scale from bounds-check elision up to machine-checked functional
correctness and constant-time proofs down to executable bytes.

## Current status vs. target

- **Built (M1 foundation):** `pkg/proof` holds a pure-Blood, `caps: []`,
  Lean-4-compatible pCIC kernel, `lean4export` v3.1.0 NDJSON codec, sealed
  `.bproof` v1 framing, and mechanical boundary checking. `apps/blood-check-proof`
  rechecks bundles standalone with no compiler, cache, or `package.blood` access.
  `tools/verify/kernel-lean/CheckExport.lean` cross-checks exported NDJSON in
  Lean 4's C++ kernel.
- **Built (v1 `blood prove`):** `compiler/proof` and `compiler/drive/prove.blood`
  provide certificate-checked quantifier-free arithmetic/BV/LRAT solvers, BIR-level
  secret taint, and anti-weak-spec auditing (vacuity, uniqueness, fallibility,
  injectivity, mutation testing, `SPEC_LOCK`). `compiler/prove` independently
  verifies BIR structure, ownership, and `VerifiedUnit` guards.
- **Built (M2 & W0.2/W1 slice):** `pkg/proof/api.blood` exposes a bounds-checked,
  append-only builder API while keeping `Env` sealed. `compiler/proof/cic` adds
  an untrusted, deterministic tactic engine, proof-script parser (`goal`, `lemma`,
  `theorem`, `loop`), named open-goal runner (with counterexamples and pasteable
  stubs), reflective `ring`/`omega`/`lrat` compilers backed by
  `tools/verify/kernel-lean/Reflect.lean` (sealed as `reflect.bproof`, including
  X.690 DER parser theorems), pure-Blood contract elaboration (`elab.blood`), and
  a unified BIR-to-pCIC generator (`Option`, `Except` for `fails`, modular calls,
  inductive loops, `total: true`). `blood prove --cic` (`--bproof`,
  `--export-lean`, `--proofs`, `--prelude`) verifies 14 `pkg/tls` functions
  from erased user-space `pkg/tls/specs/*_spec.blood` and `pkg/tls/proofs/*.proof`
  under `pkg/tls/specs/tls.spec.lock`. `pkg/tls` is `caps: []` (OS roots live in
  `pkg/tls/io`).
- **Planned (M2.4–M5):** Post-seed inline `spec`/`proof` syntax, reflective `bv`
  and remaining W1 migration (deleting compiler-embedded TLS specs), foundational
  BIR semantics in pCIC (removing `lower.blood`/`elab.blood` from the TCB),
  merging `compiler/proof` into `compiler/prove`, `needs` trace specs, and a
  certifying native backend over `compiler/asm` and
  `compiler/emit/check_bir_rewrite.blood`. Until M4, `requires`/`ensures` remain
  runtime contracts in `blood build` and `blood test`, and LLVM/native codegen
  remains trusted.

## Assurance tiers

Every verified artifact states its lowest transitive tier and never oversells it.
Crossing from a higher tier to a lower one requires an explicit `Grant` recorded
in the verdict.

| Tier | Guarantee | Backend |
| --- | --- | --- |
| L0 Safe | Default Blood: ownership/memory safety, `needs`/`fails`, runtime guards | LLVM or native |
| L1 Bounded | Trap-free, terminating, and `@budget` stack/heap/fuel bounds | LLVM or native |
| L2 Verified (BIR) | Functional contracts, `Model`, `needs` traces, `SPEC_LOCK`, checked against formal BIR semantics | Explicitly labeled (`llvm-unverified` or native) |
| L3 Verified (Bytes) | L2 plus `IsCompiledFrom` refinement to ISA/OS ABI bytes; optional L3-CT machine-code constant time | Certifying native backend + verified assembly |

Unproved builds never weaken memory safety. At M4, verified functions expose an
unchecked inner entry strictly to callers holding a proof of `requires`, and a
checked boundary wrapper to L0 or FFI callers.

## Kernel invariants (`pkg/proof`)

- **Core theory:** Lean-4-compatible pCIC (`Sort`, `Prop`, `Pi`, `Lam`, `App`,
  `Let`, `Proj`, `Nat`/`String` literals, single, mutual, and nested inductives with
  derived recursors, `Quot`). No cubical type theory, no Z3/SMT in the TCB, and
  no compiler-trusting native reduction (`Lean.reduceBool`, `Lean.reduceNat`).
- **Sealed LCF boundary:** `Env`, `ConstTable`, and `Receipt` hide their mutable
  fields and constructors. No declaration can shadow an existing name; `unsafe`
  and `partial` declarations are refused.
- **Never trust wire metadata:** `add_quot` verifies canonical `Eq` and derives
  `Quot*`; `add_inductive` checks strict positivity, index non-occurrence,
  universe bounds, large elimination, and K-like eligibility, derives every
  recursor from scratch, and rolls back atomically on failure.
- **Normalized `Prop` checks:** Every `Prop` test uses universe normalization to
  zero so `imax 1 0` cannot leak non-`Prop` data through projections or struct eta.
- **Pinned `Nat` reduction:** Fast `BigInt` reduction of `Nat.*` runs only after
  canonical `Nat` (and `Bool` for predicates) are declared and the `Def`'s
  transitive BLAKE3 `full_digest` matches a pin. Unpinned mode is opt-in and
  explicitly stamps `strict: false`.
- **Controlled unfolding and caching:** `UnfoldPolicy.Explicit` keeps definitions
  opaque unless named. Every `Receipt` records its exact `read_set` of unfolded
  definitions and transitive axioms. `type_digest` references theorems only by
  `type_digest`, so proof-body edits never alter `SPEC_LOCK`.
- **Determinism and tamper evidence:** No wall-clock timeouts; `Budget` caps
  steps, recursion depth, arena expressions, and `Nat` bit width. `.bproof` v1
  wraps bodies in a 48-byte header with a domain-tagged BLAKE3 digest and exact
  length; caches store replayable certificates, never trusted booleans.

## Threat model and boundary gate

`check_boundary` (modeled on BoringSSL's `CheckContracts`) inspects every
constant, including private ones:

1. **Namespace isolation:** `spec` and `contract` prefixes may not transitively
   reach forbidden prefixes (`proofs`, `Proofs`, `lib`, `test`, `Lean`).
2. **Architecture isolation:** shared contracts cannot reference arch-specific
   contract prefixes; one architecture cannot reference another.
3. **Purity and axioms:** no `axiom` or `opaque` inside `spec`/`contract`
   namespaces; `sorryAx`, `Lean.ofReduceBool`, `Lean.ofReduceNat`, and
   `Lean.trustCompiler` are always rejected; default allowed axioms are strictly
   `propext`, `Quot.sound`, and `Classical.choice`.
4. **Closed headlines and non-vacuity:** each headline is a closed 0-universe-param
   `def : Prop` proved by a 0-universe-param `theorem`, paired with a
   satisfiability `Prop` and proof when specified.
5. **Anti-weak-spec and frontend gap:** `blood-check-proof --show` prints
   fully-qualified `@Const.{u}` names and unique `#depth` binder suffixes so
   shadowing cannot mislead reviewers. Executable specs are checked against
   outside oracles (`tools/wycheproof`, `tools/tls-bogo`, `tools/tls-limbo`,
   `tools/binsec`, `tools/ctgrind`) and locked via `SPEC_LOCK`.

## Milestones and crypto/TLS roadmap

| Phase | Toolchain deliverable | Crypto / TLS wave (`std/crypto`, `pkg/tls`) |
| --- | --- | --- |
| M0 | Keep solver DCE/counterexamples; RFC; fast `blood prove` selection | W0: `caps: []` core boundary, oracle harnesses, `SPEC_LOCK` |
| M1 | `pkg/proof`, `apps/blood-check-proof`, `lean4export` v3.1.0, `.bproof` v1 | W0: import & recheck BoringSSL Lean EC specs (P-256/384/521) |
| M2 | Erased `spec`/`proof` (zero twin), open goals, `ring`/`omega`/`bv` tactics, core lemmas | W1: `ct`, symmetric/AEAD, DER, record, `mont` in user space; delete compiler-embedded TLS specs |
| M3 | Formal safe-BIR semantics in pCIC + verified reflective checker (VCG leaves TCB) | W2: X25519, Ed25519, P-256/384/521, RSA, ML-KEM, ML-DSA, SLH-DSA, X-Wing, HPKE, CTR-DRBG |
| M4 | Merge with `compiler/prove`, checked/verified entry shims, `needs` traces, `@budget` | W3: full X.509/PKI (`ValidPath`, CRL/OCSP), TLS 1.3 (mTLS, resumption, 0-RTT, ECH), QUIC-TLS, DTLS 1.3 |
| M5 | Tier-2 substrate CSL (`std/rt`), certifying `compiler/asm` + `RewriteWitness`, verified asm, L3-CT | W4: ~12–15 profiled verified asm kernels, stack/zeroization proofs, L3-CT, optional C-ABI shim |

Autonomous implementation enforces four separated roles: **Spec** (writes only
specs/contracts/oracles; reviewed via `--show` before freezing `SPEC_LOCK`),
**Impl/Proof** (writes only implementation/proofs/lemmas in three passes: simple,
fast portable CT, verified asm; escalates spec defects without editing specs),
**Red-Team** (attempts buggy implementations against locked specs and `False`
against the kernel), and **Gate CI** (replays `blood-check-proof`, Lean
cross-check, oracles, and binary CT). Formal proof does not prove cryptographic
hardness assumptions, physical entropy freshness, or FIPS 140-3 CMVP validation.
