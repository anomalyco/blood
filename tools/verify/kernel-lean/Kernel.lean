/-
  Offline soundness proof for the inference rules of `blood.proof.kernel`
  (`compiler/proof/kernel/arith.blood` and `compiler/proof/kernel/lrat.blood`).

  Role: the `bendtt.lean` role — Lean 4 is NOT on the user/agent workflow and
  is NOT invoked during `blood` builds. It machine-checks the mathematical
  soundness of the primitive `Z[x]` (`ArithStep`, including `GeDiv` Gomory
  tightening and `ModZero` divisibility) and `LratStep` (RUP + deletion) rules.

  Honest scope: this proves the abstract inference rules over `Int` and `Bool`
  (including the exact `checkArith` DAG replay and `checkRup` / `checkLrat`
  loop). It does NOT yet verify the Blood implementation's `Poly`
  canonicalization, `BvArena` Tseitin bit-blaster, `bir_vc.blood` lowering,
  or LLVM codegen.
-/

namespace BloodProofKernel

/-! ## Part 1: `Z[x]` arithmetic certificate rules (`arith.blood`) -/

abbrev Env := Nat → Int

/-- Abstract polynomial syntax with exact evaluation over `Int`. -/
inductive Poly where
  | const (c : Int)
  | var (i : Nat)
  | neg (a : Poly)
  | add (a b : Poly)
  | sub (a b : Poly)
  | mul (a b : Poly)
  deriving Repr

def Poly.eval (ρ : Env) : Poly → Int
  | .const c => c
  | .var i => ρ i
  | .neg a => -a.eval ρ
  | .add a b => a.eval ρ + b.eval ρ
  | .sub a b => a.eval ρ - b.eval ρ
  | .mul a b => a.eval ρ * b.eval ρ

/-- Mirrors `blood.proof.kernel.Fact`. -/
inductive Fact where
  | eqZero (p : Poly)
  | geZero (p : Poly)
  | modZero (p : Poly) (m : Int)
  | false_

def Fact.holds (ρ : Env) : Fact → Prop
  | .eqZero p => p.eval ρ = 0
  | .geZero p => 0 ≤ p.eval ρ
  | .modZero p m => 0 < m ∧ m ∣ p.eval ρ
  | .false_ => False

/-- Inductive mirror of every `ArithStep` rule in `compiler/proof/kernel/arith.blood`.
    Polynomial equality side-conditions are stated semantically (`∀ ρ, ...`),
    matching canonical sparse-polynomial equality in `poly.blood`. -/
inductive StepValid (hyps derived : List Fact) : Fact → Prop where
  | hyp {i : Nat} {f : Fact} (h : hyps[i]? = some f) : StepValid hyps derived f
  | constGe {c : Int} (hc : 0 ≤ c) : StepValid hyps derived (.geZero (.const c))
  | eqRefl : StepValid hyps derived (.eqZero (.const 0))
  | eqAdd {a b : Nat} {p q : Poly}
      (ha : derived[a]? = some (.eqZero p)) (hb : derived[b]? = some (.eqZero q)) :
      StepValid hyps derived (.eqZero (.add p q))
  | eqScale {a : Nat} {p factor : Poly}
      (ha : derived[a]? = some (.eqZero p)) :
      StepValid hyps derived (.eqZero (.mul factor p))
  | eqToGePos {a : Nat} {p : Poly}
      (ha : derived[a]? = some (.eqZero p)) :
      StepValid hyps derived (.geZero p)
  | eqToGeNeg {a : Nat} {p : Poly}
      (ha : derived[a]? = some (.eqZero p)) :
      StepValid hyps derived (.geZero (.neg p))
  | geAdd {a b : Nat} {p q : Poly}
      (ha : derived[a]? = some (.geZero p)) (hb : derived[b]? = some (.geZero q)) :
      StepValid hyps derived (.geZero (.add p q))
  | geMul {a b : Nat} {p q : Poly}
      (ha : derived[a]? = some (.geZero p)) (hb : derived[b]? = some (.geZero q)) :
      StepValid hyps derived (.geZero (.mul p q))
  | square (e : Poly) : StepValid hyps derived (.geZero (.mul e e))
  | geDiv {a : Nat} {p q : Poly} {d r : Int}
      (ha : derived[a]? = some (.geZero p))
      (hd : 0 < d)
      (hrem : ∀ ρ, p.eval ρ - d * q.eval ρ = r)
      (hr : r < d) :
      StepValid hyps derived (.geZero q)
  | antisym {pos neg : Nat} {p q : Poly}
      (hp : derived[pos]? = some (.geZero p))
      (hn : derived[neg]? = some (.geZero q))
      (hsum : ∀ ρ, p.eval ρ + q.eval ρ = 0) :
      StepValid hyps derived (.eqZero p)
  | contraGe {a : Nat} {p : Poly} {c : Int}
      (ha : derived[a]? = some (.geZero p))
      (hc : ∀ ρ, p.eval ρ = c) (hneg : c < 0) :
      StepValid hyps derived .false_
  | contraEq {a : Nat} {p : Poly} {c : Int}
      (ha : derived[a]? = some (.eqZero p))
      (hc : ∀ ρ, p.eval ρ = c) (hnz : c ≠ 0) :
      StepValid hyps derived .false_
  | contraFalse {a : Nat}
      (ha : derived[a]? = some .false_) :
      StepValid hyps derived .false_
  | modSelf {m : Int} (hm : 0 < m) :
      StepValid hyps derived (.modZero (.const m) m)
  | eqToMod {a : Nat} {p : Poly} {m : Int}
      (ha : derived[a]? = some (.eqZero p)) (hm : 0 < m) :
      StepValid hyps derived (.modZero p m)
  | modAdd {a b : Nat} {p q : Poly} {m : Int}
      (ha : derived[a]? = some (.modZero p m))
      (hb : derived[b]? = some (.modZero q m)) :
      StepValid hyps derived (.modZero (.add p q) m)
  | modScale {a : Nat} {p factor : Poly} {m : Int}
      (ha : derived[a]? = some (.modZero p m)) :
      StepValid hyps derived (.modZero (.mul factor p) m)
  | modMul {a b : Nat} {p q : Poly} {m1 m2 : Int}
      (ha : derived[a]? = some (.modZero p m1))
      (hb : derived[b]? = some (.modZero q m2)) :
      StepValid hyps derived (.modZero (.mul p q) (m1 * m2))
  | modWeaken {a : Nat} {p : Poly} {mOld m k : Int}
      (ha : derived[a]? = some (.modZero p mOld))
      (hm : 0 < m) (hk : 0 < k) (heq : m * k = mOld) :
      StepValid hyps derived (.modZero p m)
  | exFalso {bot : Nat} (hbot : derived[bot]? = some .false_) (goal : Fact) :
      StepValid hyps derived goal
  | canonEq {a : Nat} {p p' : Poly}
      (ha : derived[a]? = some (.eqZero p)) (heq : ∀ ρ, p.eval ρ = p'.eval ρ) :
      StepValid hyps derived (.eqZero p')
  | canonGe {a : Nat} {p p' : Poly}
      (ha : derived[a]? = some (.geZero p)) (heq : ∀ ρ, p.eval ρ = p'.eval ρ) :
      StepValid hyps derived (.geZero p')
  | canonMod {a : Nat} {p p' : Poly} {m : Int}
      (ha : derived[a]? = some (.modZero p m)) (heq : ∀ ρ, p.eval ρ = p'.eval ρ) :
      StepValid hyps derived (.modZero p' m)

def AllHold (ρ : Env) (fs : List Fact) : Prop :=
  ∀ (i : Nat) (f : Fact), fs[i]? = some f → f.holds ρ

theorem int_mul_self_nonneg (x : Int) : 0 ≤ x * x := by
  cases Int.le_total 0 x with
  | inl h => exact Int.mul_nonneg h h
  | inr h => exact Int.mul_nonneg_of_nonpos_of_nonpos h h

/-- Key Gomory-cut lemma used by `ArithStep.GeDiv` (no division called in kernel). -/
theorem ge_div_sound {p q d r : Int} (hp : 0 ≤ p) (hd : 0 < d) (hrem : p - d * q = r) (hr : r < d) :
    0 ≤ q := by
  by_cases hq : 0 ≤ q
  · exact hq
  · have hq1 : q ≤ -1 := by omega
    have hmul : d * q ≤ d * (-1) := Int.mul_le_mul_of_nonneg_left hq1 (Int.le_of_lt hd)
    have : d * (-1) = -d := by omega
    omega

theorem step_sound {ρ : Env} {hyps derived : List Fact} {f : Fact}
    (hh : AllHold ρ hyps) (hd : AllHold ρ derived) (hs : StepValid hyps derived f) :
    f.holds ρ := by
  cases hs with
  | hyp h => exact hh _ _ h
  | constGe hc => exact hc
  | eqRefl => rfl
  | eqAdd ha hb =>
    have h1 := hd _ _ ha; have h2 := hd _ _ hb
    simp [Fact.holds, Poly.eval] at *; omega
  | eqScale ha =>
    have h1 := hd _ _ ha
    simp [Fact.holds, Poly.eval] at *; simp [h1]
  | eqToGePos ha =>
    have h1 := hd _ _ ha; simp [Fact.holds] at *; omega
  | eqToGeNeg ha =>
    have h1 := hd _ _ ha; simp [Fact.holds, Poly.eval] at *; omega
  | geAdd ha hb =>
    have h1 := hd _ _ ha; have h2 := hd _ _ hb
    simp [Fact.holds, Poly.eval] at *; omega
  | geMul ha hb =>
    have h1 := hd _ _ ha; have h2 := hd _ _ hb
    exact Int.mul_nonneg h1 h2
  | square e => exact int_mul_self_nonneg (e.eval ρ)
  | geDiv ha hpos hrem hr =>
    exact ge_div_sound (hd _ _ ha) hpos (hrem ρ) hr
  | antisym hp hn hsum =>
    have h1 := hd _ _ hp; have h2 := hd _ _ hn; have h3 := hsum ρ
    simp [Fact.holds] at *; omega
  | contraGe ha hc hneg =>
    have h1 := hd _ _ ha; have h2 := hc ρ; simp [Fact.holds] at *; omega
  | contraEq ha hc hnz =>
    have h1 := hd _ _ ha; have h2 := hc ρ; simp [Fact.holds] at *; omega
  | contraFalse ha => exact hd _ _ ha
  | modSelf hm => exact ⟨hm, Int.dvd_refl _⟩
  | eqToMod ha hm =>
    have h1 := hd _ _ ha; simp [Fact.holds] at *
    exact ⟨hm, h1 ▸ Int.dvd_zero _⟩
  | modAdd ha hb =>
    have ⟨hm, d1⟩ := hd _ _ ha; have ⟨_, d2⟩ := hd _ _ hb
    exact ⟨hm, Int.dvd_add d1 d2⟩
  | @modScale _ _ factor _ ha =>
    have ⟨hm, ⟨t, ht⟩⟩ := hd _ _ ha
    refine ⟨hm, ⟨factor.eval ρ * t, ?_⟩⟩
    simp [Poly.eval, ht, Int.mul_left_comm]
  | modMul ha hb =>
    have ⟨hm1, ⟨t1, ht1⟩⟩ := hd _ _ ha
    have ⟨hm2, ⟨t2, ht2⟩⟩ := hd _ _ hb
    refine ⟨Int.mul_pos hm1 hm2, ⟨t1 * t2, ?_⟩⟩
    simp [Poly.eval, ht1, ht2]
    rw [Int.mul_assoc, Int.mul_assoc]
    congr 1
    rw [← Int.mul_assoc, Int.mul_comm t1, Int.mul_assoc]
  | @modWeaken _ _ _ _ k ha hm _ heq =>
    have ⟨_, ⟨t, ht⟩⟩ := hd _ _ ha
    refine ⟨hm, ⟨k * t, ?_⟩⟩
    rw [ht, ← heq, Int.mul_assoc]
  | exFalso hbot _ => exact False.elim (hd _ _ hbot)
  | canonEq ha heq =>
    have h1 := hd _ _ ha; simp [Fact.holds] at *; rw [← heq ρ]; exact h1
  | canonGe ha heq =>
    have h1 := hd _ _ ha; simp [Fact.holds] at *; rw [← heq ρ]; exact h1
  | canonMod ha heq =>
    have ⟨hm, d1⟩ := hd _ _ ha; exact ⟨hm, (heq ρ) ▸ d1⟩

/-- A flat arithmetic DAG derivation appends one valid fact per step. -/
inductive DagValid (hyps : List Fact) : List Fact → Prop where
  | nil : DagValid hyps []
  | snoc {derived : List Fact} {f : Fact}
      (hprev : DagValid hyps derived) (hstep : StepValid hyps derived f) :
      DagValid hyps (derived ++ [f])

theorem dag_sound {ρ : Env} {hyps derived : List Fact}
    (hh : AllHold ρ hyps) (hdag : DagValid hyps derived) :
    AllHold ρ derived := by
  induction hdag with
  | nil => intro i f h; simp at h
  | @snoc d f0 _ hstep ih =>
    intro i f h
    rw [List.getElem?_append] at h
    split at h
    · exact ih i f h
    · have hf : f0 = f := by
        cases hidx : i - d.length with
        | zero => simp [hidx] at h; exact h
        | succ n => simp [hidx] at h
      exact hf ▸ step_sound hh ih hstep

/-! ## Part 2: LRAT-RUP propositional UNSAT rules (`lrat.blood`) -/

structure Lit where
  var : Nat
  pos : Bool
  deriving DecidableEq, Repr

def Lit.neg (l : Lit) : Lit := { var := l.var, pos := !l.pos }

abbrev Clause := List Lit
abbrev Valuation := Nat → Bool

def Lit.sat (τ : Valuation) (l : Lit) : Prop := τ l.var = l.pos
def Clause.sat (τ : Valuation) (c : Clause) : Prop := ∃ l ∈ c, l.sat τ
def DbSat (τ : Valuation) (db : List (Nat × Clause)) : Prop :=
  ∀ id c, (id, c) ∈ db → c.sat τ

/-- Partial assignment tracking assumed/propagated true literals. -/
def Consistent (τ : Valuation) (assumed : List Lit) : Prop :=
  ∀ l ∈ assumed, l.sat τ

/-- A clause `c` is falsified except for at most `u` under `assumed`. -/
def IsUnitUnder (assumed : List Lit) (c : Clause) (u : Lit) : Prop :=
  ∀ l ∈ c, l = u ∨ l.neg ∈ assumed

def IsConflictUnder (assumed : List Lit) (c : Clause) : Prop :=
  ∀ l ∈ c, l.neg ∈ assumed

/-- Valid reverse-unit-propagation hint chain reaching a conflict clause in `db`. -/
inductive RupChain (db : List (Nat × Clause)) : List Lit → List Nat → Prop where
  | conflict {assumed : List Lit} {hid : Nat} {c : Clause}
      (hmem : (hid, c) ∈ db) (hconf : IsConflictUnder assumed c) :
      RupChain db assumed [hid]
  | unit {assumed : List Lit} {hid : Nat} {c : Clause} {u : Lit} {rest : List Nat}
      (hmem : (hid, c) ∈ db) (hunit : IsUnitUnder assumed c u)
      (hrest : RupChain db (u :: assumed) rest) :
      RupChain db assumed (hid :: rest)

theorem lit_neg_not_sat {τ : Valuation} {l : Lit} (h1 : l.sat τ) (h2 : l.neg.sat τ) : False := by
  simp [Lit.sat, Lit.neg] at h1 h2
  cases l.pos <;> simp_all

theorem rup_chain_unsat {τ : Valuation} {db : List (Nat × Clause)} {assumed : List Lit} {hints : List Nat}
    (hdb : DbSat τ db) (hcons : Consistent τ assumed) (hrup : RupChain db assumed hints) :
    False := by
  induction hrup with
  | conflict hmem hconf =>
    obtain ⟨l, hl, hlsat⟩ := hdb _ _ hmem
    exact lit_neg_not_sat hlsat (hcons _ (hconf l hl))
  | @unit _ _ _ u _ hmem hunit _ ih =>
    obtain ⟨l, hl, hlsat⟩ := hdb _ _ hmem
    have husat : Lit.sat τ u := by
      cases hunit l hl with
      | inl heq => exact heq ▸ hlsat
      | inr hneg => exact False.elim (lit_neg_not_sat hlsat (hcons _ hneg))
    apply ih
    intro x hx
    cases hx with
    | head => exact husat
    | tail _ ht => exact hcons x ht

/-- Every RUP-derived clause is entailed by `db`. -/
theorem rup_add_sound {τ : Valuation} {db : List (Nat × Clause)} {c : Clause} {hints : List Nat}
    (hdb : DbSat τ db) (hrup : RupChain db (c.map Lit.neg) hints) :
    c.sat τ := by
  by_cases hsat : ∃ l ∈ c, τ l.var = l.pos
  · exact hsat
  · exfalso
    apply rup_chain_unsat hdb _ hrup
    intro nl hnl
    obtain ⟨l, hl, rfl⟩ := List.mem_map.mp hnl
    have hne : τ l.var ≠ l.pos := fun heq => hsat ⟨l, hl, heq⟩
    simp [Lit.sat, Lit.neg]
    cases h1 : τ l.var <;> cases h2 : l.pos <;> simp_all

/-- LRAT-RUP proof sequence (additions + deletions) deriving the empty clause. -/
inductive LratValid : List (Nat × Clause) → Prop where
  | hasEmpty {db : List (Nat × Clause)} {id : Nat} (h : (id, []) ∈ db) : LratValid db
  | addRup {db : List (Nat × Clause)} {id : Nat} {c : Clause} {hints : List Nat}
      (hrup : RupChain db (c.map Lit.neg) hints)
      (hrest : LratValid ((id, c) :: db)) : LratValid db
  | delete {db : List (Nat × Clause)} {ids : List Nat}
      (hrest : LratValid (db.filter (fun p => !ids.contains p.1))) : LratValid db

theorem lrat_sound {db : List (Nat × Clause)} (h : LratValid db) :
    ∀ τ, ¬ DbSat τ db := by
  induction h with
  | hasEmpty hmem =>
    intro τ hdb
    obtain ⟨l, hl, _⟩ := hdb _ _ hmem
    simp at hl
  | addRup hrup _ ih =>
    intro τ hdb
    have hc := rup_add_sound hdb hrup
    apply ih τ
    intro id' c' hmem
    cases hmem with
    | head => exact hc
    | tail _ ht => exact hdb id' c' ht
  | delete _ ih =>
    intro τ hdb
    apply ih τ
    intro id' c' hmem
    exact hdb id' c' (List.mem_filter.mp hmem).1

/-! ## Part 3: `powB`, `limbs`, `while` induction, and bit-product rules (`loop_vc.blood`) -/

/-- `B ^ j` over `Int` for base `B` (instantiated at `B = 2^64` in `loop_vc.blood`). -/
def powB (B : Int) : Nat → Int
  | 0 => 1
  | j + 1 => B * powB B j

theorem powB_zero (B : Int) : powB B 0 = 1 := rfl
theorem powB_succ (B : Int) (j : Nat) : powB B (j + 1) = B * powB B j := rfl

theorem powB_add (B : Int) (a b : Nat) : powB B (a + b) = powB B a * powB B b := by
  induction b with
  | zero => simp [powB]
  | succ b ih =>
    rw [Nat.add_succ, powB, powB, ih, Int.mul_left_comm]

theorem powB_step4 (B : Int) (j : Nat) : powB B (j + 4) = (B * B * B * B) * powB B j := by
  simp [powB, Int.mul_assoc]

theorem powB_pos {B : Int} (hB : 0 < B) (j : Nat) : 1 ≤ powB B j := by
  induction j with
  | zero => simp [powB]
  | succ j ih =>
    simp [powB]
    have h1 : 0 < powB B j := by omega
    have h2 : 0 < B * powB B j := Int.mul_pos hB h1
    omega

/-- Little-endian base-`B` value of `s[lo .. lo + len)`. -/
def limbsLen (B : Int) (s : Nat → Int) (lo : Nat) : Nat → Int
  | 0 => 0
  | n + 1 => s lo + B * limbsLen B s (lo + 1) n

/-- Little-endian base-`B` value of `s[lo .. hi)` (`0` when `hi ≤ lo`). -/
def limbs (B : Int) (s : Nat → Int) (lo hi : Nat) : Int :=
  limbsLen B s lo (hi - lo)

theorem limbs_empty (B : Int) (s : Nat → Int) (lo : Nat) : limbs B s lo lo = 0 := by
  simp [limbs, limbsLen]

theorem limbs_single (B : Int) (s : Nat → Int) (lo : Nat) : limbs B s lo (lo + 1) = s lo := by
  simp [limbs, limbsLen]

theorem limbsLen_add (B : Int) (s : Nat → Int) (lo a b : Nat) :
    limbsLen B s lo (a + b) = limbsLen B s lo a + powB B a * limbsLen B s (lo + a) b := by
  induction a generalizing lo with
  | zero => simp [limbsLen, powB]
  | succ a ih =>
    rw [Nat.succ_add, limbsLen, limbsLen, ih (lo + 1), powB]
    have hlo : lo + 1 + a = lo + (a + 1) := by omega
    rw [hlo, Int.mul_add, Int.add_assoc, Int.mul_assoc]

theorem limbs_split (B : Int) (s : Nat → Int) {lo mid hi : Nat}
    (h1 : lo ≤ mid) (h2 : mid ≤ hi) :
    limbs B s lo hi = limbs B s lo mid + powB B (mid - lo) * limbs B s mid hi := by
  unfold limbs
  have hlen : hi - lo = (mid - lo) + (hi - mid) := by omega
  have hmid : lo + (mid - lo) = mid := by omega
  rw [hlen, limbsLen_add, hmid]

theorem limbsLen_bounds {B : Int} (hB : 0 < B) (s : Nat → Int) (lo n : Nat)
    (hs : ∀ i, lo ≤ i → i < lo + n → 0 ≤ s i ∧ s i < B) :
    0 ≤ limbsLen B s lo n ∧ limbsLen B s lo n ≤ powB B n - 1 := by
  induction n generalizing lo with
  | zero => simp [limbsLen, powB]
  | succ n ih =>
    have ⟨h0, h0b⟩ := hs lo (Nat.le_refl _) (by omega)
    have ⟨hr0, hrb⟩ := ih (lo + 1) (fun i hi1 hi2 => hs i (by omega) (by omega))
    simp [limbsLen, powB]
    constructor
    · have : 0 ≤ B * limbsLen B s (lo + 1) n := Int.mul_nonneg (Int.le_of_lt hB) hr0
      omega
    · have hm : B * limbsLen B s (lo + 1) n ≤ B * (powB B n - 1) :=
        Int.mul_le_mul_of_nonneg_left hrb (Int.le_of_lt hB)
      rw [Int.mul_sub, Int.mul_one] at hm
      omega

theorem limbs_bounds {B : Int} (hB : 0 < B) (s : Nat → Int) {lo hi : Nat}
    (hs : ∀ i, lo ≤ i → i < hi → 0 ≤ s i ∧ s i < B) :
    0 ≤ limbs B s lo hi ∧ limbs B s lo hi ≤ powB B (hi - lo) - 1 := by
  unfold limbs
  apply limbsLen_bounds hB
  intro i h1 h2
  exact hs i h1 (by omega)

theorem limbsLen_congr (B : Int) (s1 s2 : Nat → Int) (lo n : Nat)
    (heq : ∀ i, lo ≤ i → i < lo + n → s1 i = s2 i) :
    limbsLen B s1 lo n = limbsLen B s2 lo n := by
  induction n generalizing lo with
  | zero => rfl
  | succ n ih =>
    simp [limbsLen, heq lo (Nat.le_refl _) (by omega),
          ih (lo + 1) (fun i h1 h2 => heq i (by omega) (by omega))]

theorem limbs_congr (B : Int) (s1 s2 : Nat → Int) {lo hi : Nat}
    (heq : ∀ i, lo ≤ i → i < hi → s1 i = s2 i) :
    limbs B s1 lo hi = limbs B s2 lo hi :=
  limbsLen_congr B s1 s2 lo (hi - lo) (fun i h1 h2 => heq i h1 (by omega))

theorem limbs_write_range_disjoint (B : Int) (s s' : Nat → Int) {lo hi wlo whi : Nat}
    (hframe : ∀ i, (i < wlo ∨ whi ≤ i) → s' i = s i)
    (hdisj : hi ≤ wlo ∨ whi ≤ lo) :
    limbs B s' lo hi = limbs B s lo hi := by
  apply limbs_congr
  intro i h1 h2
  apply hframe
  omega

/-- Canonical uniqueness of base-`B` limb representations. -/
theorem limbsLen_inj {B : Int} (hB : 0 < B) (s1 s2 : Nat → Int) (lo n : Nat)
    (h1 : ∀ i, lo ≤ i → i < lo + n → 0 ≤ s1 i ∧ s1 i < B)
    (h2 : ∀ i, lo ≤ i → i < lo + n → 0 ≤ s2 i ∧ s2 i < B)
    (heq : limbsLen B s1 lo n = limbsLen B s2 lo n) :
    ∀ i, lo ≤ i → i < lo + n → s1 i = s2 i := by
  induction n generalizing lo with
  | zero => intro i a b; omega
  | succ n ih =>
    simp [limbsLen] at heq
    have ⟨a0, ab⟩ := h1 lo (Nat.le_refl _) (by omega)
    have ⟨b0, bb⟩ := h2 lo (Nat.le_refl _) (by omega)
    let r1 := limbsLen B s1 (lo + 1) n
    let r2 := limbsLen B s2 (lo + 1) n
    have hdiff : B * (r1 - r2) = s2 lo - s1 lo := by
      rw [Int.mul_sub]; dsimp [r1, r2]; omega
    have hr_ge : 0 ≤ r1 - r2 :=
      ge_div_sound (p := B * (r1 - r2) + (B - 1)) (q := r1 - r2) (d := B) (r := B - 1)
        (by omega) hB (by omega) (by omega)
    have hr_le : 0 ≤ r2 - r1 :=
      ge_div_sound (p := B * (r2 - r1) + (B - 1)) (q := r2 - r1) (d := B) (r := B - 1)
        (by have : B * (r2 - r1) = -(B * (r1 - r2)) := by rw [Int.mul_sub, Int.mul_sub]; omega
            omega) hB (by omega) (by omega)
    have hreq : r1 = r2 := by omega
    have hhead : s1 lo = s2 lo := by
      have : B * (r1 - r2) = 0 := by rw [hreq, Int.sub_self, Int.mul_zero]
      omega
    intro i hi1 hi2
    by_cases h : i = lo
    · exact h ▸ hhead
    · exact ih (lo + 1) (fun j x y => h1 j (by omega) (by omega))
        (fun j x y => h2 j (by omega) (by omega)) hreq i (by omega) (by omega)

/-- Bitwise AND on `{0, 1}` equals integer multiplication (used in `mont_reduce`). -/
theorem bit_and_eq_mul (a b : Nat) (ha : a ≤ 1) (hb : b ≤ 1) : (a &&& b) = a * b := by
  have h1 : a = 0 ∨ a = 1 := by omega
  have h2 : b = 0 ∨ b = 1 := by omega
  rcases h1 with rfl | rfl <;> rcases h2 with rfl | rfl <;> decide

/-- Coprimality of `B^k` and `N` from `n0 * n0inv + 1 = B * c` and `N ≡ n0 (mod B)`. -/
theorem coprime_powB {B N n0 n0inv c q : Int}
    (hN : N = n0 + B * q) (hinv : n0 * n0inv + 1 = B * c) (k : Nat) :
    ∃ u v : Int, u * powB B k + v * N = 1 := by
  have hbase : ∃ u1 v1 : Int, u1 * B + v1 * N = 1 := by
    refine ⟨c + q * n0inv, -n0inv, ?_⟩
    rw [hN]
    have h1 : (c + q * n0inv) * B = B * c + B * q * n0inv := by
      rw [Int.add_mul, Int.mul_comm c B, Int.mul_comm (q * n0inv) B, Int.mul_assoc]
    have h2 : -n0inv * (n0 + B * q) = -(n0 * n0inv) - B * q * n0inv := by
      rw [Int.neg_mul, Int.mul_add, Int.mul_comm n0inv n0, Int.mul_comm n0inv (B * q)]
      omega
    omega
  induction k with
  | zero => exact ⟨1, 0, by simp [powB]⟩
  | succ k ih =>
    obtain ⟨u1, v1, h1⟩ := hbase
    obtain ⟨uk, vk, hk⟩ := ih
    refine ⟨u1 * uk, u1 * B * vk + v1, ?_⟩
    simp [powB]
    have e1 : u1 * uk * (B * powB B k) + (u1 * B * vk + v1) * N
            = u1 * B * (uk * powB B k + vk * N) + v1 * N := by
      rw [Int.add_mul, Int.mul_add, Int.add_assoc]
      congr 1
      · rw [Int.mul_assoc u1 uk, ← Int.mul_assoc uk B, Int.mul_comm uk B,
            Int.mul_assoc B uk, ← Int.mul_assoc u1 B]
      · rw [Int.mul_assoc (u1 * B) vk N]
    rw [e1, hk, Int.mul_one, h1]

def iterStep {S : Type} (step : S → S) : Nat → S → S
  | 0, s => s
  | n + 1, s => iterStep step n (step s)

/-- Total-correctness Floyd-Hoare `while` rule with an `Int` termination variant. -/
theorem while_sound {S : Type} (Inv : S → Prop) (cond : S → Bool) (step : S → S) (var : S → Int)
    (hstep : ∀ s, Inv s → cond s = true → Inv (step s) ∧ 0 ≤ var s ∧ var (step s) < var s) :
    ∀ s, Inv s → ∃ n : Nat, Inv (iterStep step n s) ∧ cond (iterStep step n s) = false := by
  have aux : ∀ (fuel : Nat) (s : S), Inv s → var s < (fuel : Int) →
      ∃ n : Nat, Inv (iterStep step n s) ∧ cond (iterStep step n s) = false := by
    intro fuel
    induction fuel with
    | zero =>
      intro s hinv hlt
      cases hc : cond s with
      | false => exact ⟨0, hinv, hc⟩
      | true =>
        have ⟨_, h0, _⟩ := hstep s hinv hc
        omega
    | succ fuel ih =>
      intro s hinv hlt
      cases hc : cond s with
      | false => exact ⟨0, hinv, hc⟩
      | true =>
        have ⟨hinv', _, hdec⟩ := hstep s hinv hc
        obtain ⟨n, hn1, hn2⟩ := ih (step s) hinv' (by omega)
        exact ⟨n + 1, hn1, hn2⟩
  intro s hinv
  exact aux (var s).toNat.succ s hinv (by omega)

end BloodProofKernel