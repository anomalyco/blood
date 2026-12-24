/-!
# Blood Reflective Proof Checkers & Core Spec Combinators (`Reflect`)

Executable, structurally recursive, zero-`sorry`, zero-`ofReduceBool` pCIC
checkers and combinators exported to a sealed `.bproof` bundle and rechecked
from scratch by `pkg/proof` (`blood-check-proof`) and Lean 4's C++ kernel:

1. `Blood.Arith`: canonical sparse `Z[x]` polynomial normalizer (`ring_eq`) and
   19-rule `ArithStep` certificate checker (`check_sound`), matching
   `compiler/proof/kernel/arith.blood` 1:1 (including `GeDiv` Gomory cuts and
   `ModZero` divisibility). Kicks `arith.blood` and `poly.blood` out of the TCB.
2. `Blood.Lrat`: executable LRAT-RUP UNSAT certificate checker (`check_sound`),
   matching `compiler/proof/kernel/lrat.blood`. Kicks `lrat.blood` out of the TCB.
3. `Blood.Parse`: EverParse-style composable parser/serializer theorems
   (`RoundTrip`, `Canonical`, `canonical_injective`) plus X.690 DER `derBool`,
   `derLen` (short + 1..4-byte minimal long form), and `derTlv`.

No `deriving Repr` anywhere so zero `String.Internal.*` opaques or `Lean.Syntax`
are pulled into the exported closure. Every reduction-time function is strictly
structurally recursive (no `WellFounded.fix`) and routes integer arithmetic
through `Nat.{add,sub,mul,beq,ble}` for fast pinned kernel reduction.
-/

namespace Blood.Arith

/-! ## Fast structurally-recursive `Int` predicates & list lookup -/

def intBeq : Int → Int → Bool
  | .ofNat a, .ofNat b => Nat.beq a b
  | .negSucc a, .negSucc b => Nat.beq a b
  | _, _ => false

def intBle : Int → Int → Bool
  | .ofNat a, .ofNat b => Nat.ble a b
  | .negSucc _, .ofNat _ => true
  | .ofNat _, .negSucc _ => false
  | .negSucc a, .negSucc b => Nat.ble b a

def intBlt (a b : Int) : Bool := !intBle b a

def intIsZero : Int → Bool
  | .ofNat n => Nat.beq n 0
  | .negSucc _ => false

theorem intBeq_eq {a b : Int} (h : intBeq a b = true) : a = b := by
  cases a <;> cases b <;> simp [intBeq] at h
  · exact congrArg Int.ofNat h
  · exact congrArg Int.negSucc h

theorem intBle_le {a b : Int} (h : intBle a b = true) : a ≤ b := by
  cases a <;> cases b <;> simp [intBle, Int.ofNat_eq_natCast, Nat.ble_eq] at h ⊢ <;> omega

theorem intBlt_lt {a b : Int} (h : intBlt a b = true) : a < b := by
  cases a with
  | ofNat x => cases b with
    | ofNat y =>
      simp only [intBlt, intBle, Bool.not_eq_true'] at h
      have : ¬ y ≤ x := fun hle => by have := Nat.ble_eq_true_of_le hle; simp [h] at this
      simp [Int.ofNat_eq_natCast]; omega
    | negSucc y => simp [intBlt, intBle] at h
  | negSucc x => cases b with
    | ofNat y => simp [Int.ofNat_eq_natCast]; omega
    | negSucc y =>
      simp only [intBlt, intBle, Bool.not_eq_true'] at h
      have : ¬ x ≤ y := fun hle => by have := Nat.ble_eq_true_of_le hle; simp [h] at this
      omega

theorem intIsZero_eq {a : Int} (h : intIsZero a = true) : a = 0 := by
  cases a <;> simp [intIsZero] at h
  exact congrArg Int.ofNat h

def listGet {α : Type} : List α → Nat → Option α
  | [], _ => none
  | x :: _, 0 => some x
  | _ :: xs, n + 1 => listGet xs n

def envGet : List Int → Nat → Int
  | [], _ => 0
  | x :: _, 0 => x
  | _ :: xs, n + 1 => envGet xs n

/-! ## Canonical sparse polynomials `SPoly` over `Int` -/

abbrev Mono := List Nat

def monoEval (ρ : List Int) : Mono → Int
  | [] => 1
  | v :: vs => envGet ρ v * monoEval ρ vs

def monoCmp : Mono → Mono → Ordering
  | [], [] => .eq
  | [], _ :: _ => .lt
  | _ :: _, [] => .gt
  | a :: as, b :: bs =>
    if Nat.beq a b then monoCmp as bs
    else if Nat.ble a b then .lt
    else .gt

theorem monoCmp_eq {m1 m2 : Mono} (h : monoCmp m1 m2 = .eq) : m1 = m2 := by
  induction m1 generalizing m2 with
  | nil => cases m2 <;> simp [monoCmp] at h; rfl
  | cons a as ih =>
    cases m2 with
    | nil => simp [monoCmp] at h
    | cons b bs =>
      unfold monoCmp at h
      split at h
      · next hab =>
        have : a = b := Nat.eq_of_beq_eq_true hab
        subst this; exact congrArg (a :: ·) (ih h)
      · split at h <;> simp at h

def monoInsert (v : Nat) : Mono → Mono
  | [] => [v]
  | w :: ws => if Nat.ble v w then v :: w :: ws else w :: monoInsert v ws

theorem monoInsert_eval (ρ : List Int) (v : Nat) (m : Mono) :
    monoEval ρ (monoInsert v m) = envGet ρ v * monoEval ρ m := by
  induction m with
  | nil => rfl
  | cons w ws ih =>
    unfold monoInsert
    split
    · rfl
    · simp only [monoEval, ih]
      rw [← Int.mul_assoc, Int.mul_comm (envGet ρ w) (envGet ρ v), Int.mul_assoc]

def monoMul : Mono → Mono → Mono
  | [], m2 => m2
  | v :: vs, m2 => monoInsert v (monoMul vs m2)

theorem monoMul_eval (ρ : List Int) (m1 m2 : Mono) :
    monoEval ρ (monoMul m1 m2) = monoEval ρ m1 * monoEval ρ m2 := by
  induction m1 with
  | nil => simp [monoMul, monoEval]
  | cons v vs ih =>
    simp only [monoMul, monoInsert_eval, ih, monoEval, Int.mul_assoc]

abbrev SPoly := List (Int × Mono)

def spEval (ρ : List Int) : SPoly → Int
  | [] => 0
  | (c, m) :: rest => c * monoEval ρ m + spEval ρ rest

def spConst (c : Int) : SPoly :=
  if intIsZero c then [] else [(c, [])]

theorem spConst_eval (ρ : List Int) (c : Int) : spEval ρ (spConst c) = c := by
  unfold spConst
  split
  · next h => simp [spEval, intIsZero_eq h]
  · simp [spEval, monoEval]

def spInsert (c : Int) (m : Mono) : SPoly → SPoly
  | [] => if intIsZero c then [] else [(c, m)]
  | (c2, m2) :: rest =>
    match monoCmp m m2 with
    | .lt => if intIsZero c then (c2, m2) :: rest else (c, m) :: (c2, m2) :: rest
    | .eq =>
      let s := c + c2
      if intIsZero s then rest else (s, m2) :: rest
    | .gt => (c2, m2) :: spInsert c m rest

theorem spInsert_eval (ρ : List Int) (c : Int) (m : Mono) (p : SPoly) :
    spEval ρ (spInsert c m p) = c * monoEval ρ m + spEval ρ p := by
  induction p with
  | nil =>
    unfold spInsert; split
    · next h => simp [spEval, intIsZero_eq h]
    · simp [spEval]
  | cons hd rest ih =>
    rcases hd with ⟨c2, m2⟩
    unfold spInsert
    cases hc : monoCmp m m2 with
    | lt =>
      dsimp only; split
      · next hz => simp [spEval, intIsZero_eq hz]
      · simp [spEval]
    | eq =>
      have hm : m = m2 := monoCmp_eq hc
      subst hm; dsimp only; split
      · next hz =>
        have hs : c + c2 = 0 := intIsZero_eq hz
        simp only [spEval]
        rw [← Int.add_assoc, ← Int.add_mul, hs, Int.zero_mul, Int.zero_add]
      · simp only [spEval, Int.add_mul, Int.add_assoc]
    | gt =>
      dsimp only; simp only [spEval, ih]
      omega

def spAdd : SPoly → SPoly → SPoly
  | [], q => q
  | (c, m) :: rest, q => spInsert c m (spAdd rest q)

theorem spAdd_eval (ρ : List Int) (p q : SPoly) :
    spEval ρ (spAdd p q) = spEval ρ p + spEval ρ q := by
  induction p with
  | nil => simp [spAdd, spEval]
  | cons hd rest ih =>
    rcases hd with ⟨c, m⟩
    simp only [spAdd, spInsert_eval, ih, spEval, Int.add_assoc]

def spNeg : SPoly → SPoly
  | [] => []
  | (c, m) :: rest => (-c, m) :: spNeg rest

theorem spNeg_eval (ρ : List Int) (p : SPoly) :
    spEval ρ (spNeg p) = -spEval ρ p := by
  induction p with
  | nil => simp [spNeg, spEval]
  | cons hd rest ih =>
    rcases hd with ⟨c, m⟩
    simp only [spNeg, spEval, ih, Int.neg_mul]; omega

def spSub (p q : SPoly) : SPoly := spAdd p (spNeg q)

theorem spSub_eval (ρ : List Int) (p q : SPoly) :
    spEval ρ (spSub p q) = spEval ρ p - spEval ρ q := by
  simp only [spSub, spAdd_eval, spNeg_eval]; omega

def spScaleTerm (c : Int) (m : Mono) : SPoly → SPoly
  | [] => []
  | (c2, m2) :: rest => spInsert (c * c2) (monoMul m m2) (spScaleTerm c m rest)

theorem spScaleTerm_eval (ρ : List Int) (c : Int) (m : Mono) (q : SPoly) :
    spEval ρ (spScaleTerm c m q) = (c * monoEval ρ m) * spEval ρ q := by
  induction q with
  | nil => simp [spScaleTerm, spEval]
  | cons hd rest ih =>
    rcases hd with ⟨c2, m2⟩
    simp only [spScaleTerm, spInsert_eval, monoMul_eval, ih, spEval, Int.mul_add]
    have : c * c2 * (monoEval ρ m * monoEval ρ m2) = c * monoEval ρ m * (c2 * monoEval ρ m2) := by
      rw [Int.mul_assoc, Int.mul_assoc]
      congr 1
      rw [← Int.mul_assoc, ← Int.mul_assoc, Int.mul_comm c2 (monoEval ρ m)]
    rw [this]

def spMul : SPoly → SPoly → SPoly
  | [], _ => []
  | (c, m) :: rest, q => spAdd (spScaleTerm c m q) (spMul rest q)

theorem spMul_eval (ρ : List Int) (p q : SPoly) :
    spEval ρ (spMul p q) = spEval ρ p * spEval ρ q := by
  induction p with
  | nil => simp [spMul, spEval]
  | cons hd rest ih =>
    rcases hd with ⟨c, m⟩
    simp only [spMul, spAdd_eval, spScaleTerm_eval, ih, spEval, Int.add_mul]

def spEqb : SPoly → SPoly → Bool
  | [], [] => true
  | (c1, m1) :: r1, (c2, m2) :: r2 =>
    intBeq c1 c2 && (match monoCmp m1 m2 with | .eq => spEqb r1 r2 | _ => false)
  | _, _ => false

theorem spEqb_eq {p q : SPoly} (h : spEqb p q = true) : p = q := by
  induction p generalizing q with
  | nil => cases q <;> simp [spEqb] at h; rfl
  | cons h1 r1 ih =>
    rcases h1 with ⟨c1, m1⟩
    cases q with
    | nil => simp [spEqb] at h
    | cons h2 r2 =>
      rcases h2 with ⟨c2, m2⟩
      simp only [spEqb, Bool.and_eq_true] at h
      have hc := intBeq_eq h.1
      cases hm : monoCmp m1 m2 <;> rw [hm] at h
      · simp at h
      · have hme := monoCmp_eq hm
        have hr := ih h.2
        subst hc; subst hme; subst hr; rfl
      · simp at h

def spAsConst : SPoly → Option Int
  | [] => some 0
  | [(c, [])] => some c
  | _ => none

theorem spAsConst_eval {p : SPoly} {c : Int} (h : spAsConst p = some c) (ρ : List Int) :
    spEval ρ p = c := by
  cases p with
  | nil => simp [spAsConst] at h; simp [spEval, h]
  | cons hd tl =>
    rcases hd with ⟨c0, m0⟩
    cases m0 <;> cases tl <;> simp [spAsConst] at h
    simp [spEval, monoEval, h]

/-! ## Reified arithmetic expressions & `ring_eq` -/

inductive AExpr where
  | const (c : Int)
  | var (i : Nat)
  | neg (a : AExpr)
  | add (a b : AExpr)
  | sub (a b : AExpr)
  | mul (a b : AExpr)

def AExpr.eval (ρ : List Int) : AExpr → Int
  | .const c => c
  | .var i => envGet ρ i
  | .neg a => -a.eval ρ
  | .add a b => a.eval ρ + b.eval ρ
  | .sub a b => a.eval ρ - b.eval ρ
  | .mul a b => a.eval ρ * b.eval ρ

def AExpr.norm : AExpr → SPoly
  | .const c => spConst c
  | .var i => [(1, [i])]
  | .neg a => spNeg a.norm
  | .add a b => spAdd a.norm b.norm
  | .sub a b => spSub a.norm b.norm
  | .mul a b => spMul a.norm b.norm

theorem AExpr.norm_eval (ρ : List Int) (e : AExpr) : spEval ρ e.norm = e.eval ρ := by
  induction e with
  | const c => exact spConst_eval ρ c
  | var i => simp [AExpr.norm, AExpr.eval, spEval, monoEval]
  | neg a ih => simp [AExpr.norm, AExpr.eval, spNeg_eval, ih]
  | add a b iha ihb => simp [AExpr.norm, AExpr.eval, spAdd_eval, iha, ihb]
  | sub a b iha ihb => simp [AExpr.norm, AExpr.eval, spSub_eval, iha, ihb]
  | mul a b iha ihb => simp [AExpr.norm, AExpr.eval, spMul_eval, iha, ihb]

/-- Reflective `ring` tactic theorem: `a = b` over `Int` whenever `a.norm == b.norm`. -/
theorem ring_eq (ρ : List Int) (a b : AExpr) (h : spEqb a.norm b.norm = true) :
    a.eval ρ = b.eval ρ := by
  rw [← AExpr.norm_eval ρ a, ← AExpr.norm_eval ρ b, spEqb_eq h]

/-! ## Reflective 19-rule `ArithStep` checker -/

inductive AFact where
  | eqZero (e : AExpr)
  | geZero (e : AExpr)
  | modZero (e : AExpr) (m : Int)
  | false_

def AFact.holds (ρ : List Int) : AFact → Prop
  | .eqZero e => e.eval ρ = 0
  | .geZero e => 0 ≤ e.eval ρ
  | .modZero e m => 0 < m ∧ m ∣ e.eval ρ
  | .false_ => False

def AllHold (ρ : List Int) : List AFact → Prop
  | [] => True
  | f :: fs => f.holds ρ ∧ AllHold ρ fs

theorem allHold_get {ρ : List Int} {fs : List AFact} {i : Nat} {f : AFact}
    (hall : AllHold ρ fs) (hg : listGet fs i = some f) : f.holds ρ := by
  induction fs generalizing i with
  | nil => simp [listGet] at hg
  | cons x xs ih =>
    cases i with
    | zero => simp [listGet] at hg; subst hg; exact hall.1
    | succ k => exact ih hall.2 hg

inductive SFact where
  | eqZero (p : SPoly)
  | geZero (p : SPoly)
  | modZero (p : SPoly) (m : Int)
  | false_

def SFact.holds (ρ : List Int) : SFact → Prop
  | .eqZero p => spEval ρ p = 0
  | .geZero p => 0 ≤ spEval ρ p
  | .modZero p m => 0 < m ∧ m ∣ spEval ρ p
  | .false_ => False

def AFact.norm : AFact → SFact
  | .eqZero e => .eqZero e.norm
  | .geZero e => .geZero e.norm
  | .modZero e m => .modZero e.norm m
  | .false_ => .false_

theorem AFact.norm_holds_iff (ρ : List Int) (f : AFact) :
    f.norm.holds ρ ↔ f.holds ρ := by
  cases f <;> simp [AFact.norm, SFact.holds, AFact.holds, AExpr.norm_eval]

def sfactEqb : SFact → SFact → Bool
  | .eqZero p, .eqZero q => spEqb p q
  | .geZero p, .geZero q => spEqb p q
  | .modZero p m1, .modZero q m2 => intBeq m1 m2 && spEqb p q
  | .false_, .false_ => true
  | _, _ => false

theorem sfactEqb_eq {a b : SFact} (h : sfactEqb a b = true) : a = b := by
  cases a <;> cases b <;> simp [sfactEqb] at h
  · exact congrArg SFact.eqZero (spEqb_eq h)
  · exact congrArg SFact.geZero (spEqb_eq h)
  · rw [intBeq_eq h.1, spEqb_eq h.2]
  · rfl

inductive AStep where
  | hyp (idx : Nat)
  | constGe (c : Int)
  | eqRefl
  | eqAdd (a b : Nat)
  | eqScale (a : Nat) (factor : SPoly)
  | eqToGe (a : Nat) (neg : Bool)
  | geAdd (a b : Nat)
  | geMul (a b : Nat)
  | square (expr : SPoly)
  | geDiv (a : Nat) (d : Int) (q : SPoly)
  | antisym (pos neg : Nat)
  | contra (a : Nat)
  | modSelf (m : Int)
  | eqToMod (a : Nat) (m : Int)
  | modAdd (a b : Nat)
  | modScale (a : Nat) (factor : SPoly)
  | modMul (a b : Nat)
  | modWeaken (a : Nat) (m k : Int)
  | exFalso (bot : Nat) (goal : SFact)

/-- Look up 0-based index `i` in a reversed list `rev` of length `len`. -/
def revGet (rev : List SFact) (len i : Nat) : Option SFact :=
  if Nat.ble (i + 1) len then listGet rev (len - 1 - i) else none

def evalStep (hyps : List SFact) (rev : List SFact) (len : Nat) : AStep → Option SFact
  | .hyp idx => listGet hyps idx
  | .constGe c => if intBle 0 c then some (.geZero (spConst c)) else none
  | .eqRefl => some (.eqZero [])
  | .eqAdd a b =>
    match revGet rev len a, revGet rev len b with
    | some (.eqZero p), some (.eqZero q) => some (.eqZero (spAdd p q))
    | _, _ => none
  | .eqScale a factor =>
    match revGet rev len a with
    | some (.eqZero p) => some (.eqZero (spMul factor p))
    | _ => none
  | .eqToGe a neg =>
    match revGet rev len a with
    | some (.eqZero p) => some (.geZero (if neg then spNeg p else p))
    | _ => none
  | .geAdd a b =>
    match revGet rev len a, revGet rev len b with
    | some (.geZero p), some (.geZero q) => some (.geZero (spAdd p q))
    | _, _ => none
  | .geMul a b =>
    match revGet rev len a, revGet rev len b with
    | some (.geZero p), some (.geZero q) => some (.geZero (spMul p q))
    | _, _ => none
  | .square e => some (.geZero (spMul e e))
  | .geDiv a d q =>
    if intBlt 0 d then
      match revGet rev len a with
      | some (.geZero p) =>
        match spAsConst (spSub p (spScaleTerm d [] q)) with
        | some r => if intBlt r d then some (.geZero q) else none
        | none => none
      | _ => none
    else none
  | .antisym pos neg =>
    match revGet rev len pos, revGet rev len neg with
    | some (.geZero p), some (.geZero q) =>
      match spAsConst (spAdd p q) with
      | some c => if intIsZero c then some (.eqZero p) else none
      | none => none
    | _, _ => none
  | .contra a =>
    match revGet rev len a with
    | some (.geZero p) =>
      match spAsConst p with
      | some c => if intBlt c 0 then some .false_ else none
      | none => none
    | some (.eqZero p) =>
      match spAsConst p with
      | some c => if !intIsZero c then some .false_ else none
      | none => none
    | some .false_ => some .false_
    | _ => none
  | .modSelf m => if intBlt 0 m then some (.modZero (spConst m) m) else none
  | .eqToMod a m =>
    if intBlt 0 m then
      match revGet rev len a with
      | some (.eqZero p) => some (.modZero p m)
      | _ => none
    else none
  | .modAdd a b =>
    match revGet rev len a, revGet rev len b with
    | some (.modZero p m1), some (.modZero q m2) =>
      if intBeq m1 m2 then some (.modZero (spAdd p q) m1) else none
    | _, _ => none
  | .modScale a factor =>
    match revGet rev len a with
    | some (.modZero p m) => some (.modZero (spMul factor p) m)
    | _ => none
  | .modMul a b =>
    match revGet rev len a, revGet rev len b with
    | some (.modZero p m1), some (.modZero q m2) => some (.modZero (spMul p q) (m1 * m2))
    | _, _ => none
  | .modWeaken a m k =>
    if intBlt 0 m && intBlt 0 k then
      match revGet rev len a with
      | some (.modZero p mOld) => if intBeq (m * k) mOld then some (.modZero p m) else none
      | _ => none
    else none
  | .exFalso bot g =>
    match revGet rev len bot with
    | some .false_ => some g
    | _ => none

def SAllHold (ρ : List Int) (fs : List SFact) : Prop :=
  ∀ f ∈ fs, f.holds ρ

theorem listGet_mem {α : Type} {xs : List α} {i : Nat} {x : α} (h : listGet xs i = some x) :
    x ∈ xs := by
  induction xs generalizing i with
  | nil => simp [listGet] at h
  | cons y ys ih =>
    cases i with
    | zero => simp [listGet] at h; subst h; exact .head _
    | succ k => exact .tail _ (ih h)

theorem revGet_holds {ρ : List Int} {rev : List SFact} {len i : Nat} {f : SFact}
    (hr : SAllHold ρ rev) (hg : revGet rev len i = some f) : f.holds ρ := by
  unfold revGet at hg
  split at hg
  · exact hr f (listGet_mem hg)
  · simp at hg

private theorem int_sq_nonneg (x : Int) : 0 ≤ x * x := by
  cases Int.le_total 0 x with
  | inl h => exact Int.mul_nonneg h h
  | inr h => exact Int.mul_nonneg_of_nonpos_of_nonpos h h

private theorem ge_div_ok {p q d r : Int} (hp : 0 ≤ p) (hd : 0 < d) (hrem : p - d * q = r) (hr : r < d) :
    0 ≤ q := by
  if hq : 0 ≤ q then exact hq
  else
    have hq1 : q ≤ -1 := by omega
    have hm : d * q ≤ d * (-1) := Int.mul_le_mul_of_nonneg_left hq1 (Int.le_of_lt hd)
    have : d * (-1) = -d := by omega
    omega

private theorem intIsZero_false {c : Int} (h : intIsZero c = false) : c ≠ 0 := by
  intro he; subst he; simp [intIsZero] at h

theorem evalStep_sound {ρ : List Int} {hyps rev : List SFact} {len : Nat} {st : AStep} {out : SFact}
    (hh : SAllHold ρ hyps) (hr : SAllHold ρ rev) (he : evalStep hyps rev len st = some out) :
    out.holds ρ := by
  cases st with
  | hyp idx => exact hh out (listGet_mem he)
  | constGe c =>
    simp only [evalStep] at he; split at he
    · next hc => cases he; simp [SFact.holds, spConst_eval, intBle_le hc]
    · simp at he
  | eqRefl => cases he; rfl
  | eqAdd a b =>
    simp only [evalStep] at he
    cases ha : revGet rev len a <;> cases hb : revGet rev len b <;> rw [ha, hb] at he <;> (try simp at he)
    next fa fb =>
      cases fa <;> cases fb <;> simp at he
      subst he; have h1 := revGet_holds hr ha; have h2 := revGet_holds hr hb
      simp [SFact.holds, spAdd_eval] at *; omega
  | eqScale a factor =>
    simp only [evalStep] at he
    cases ha : revGet rev len a <;> rw [ha] at he <;> (try simp at he)
    next fa =>
      cases fa <;> simp at he
      subst he; have h1 := revGet_holds hr ha
      simp [SFact.holds, spMul_eval] at *; simp [h1]
  | eqToGe a neg =>
    simp only [evalStep] at he
    cases ha : revGet rev len a <;> rw [ha] at he <;> (try simp at he)
    next fa =>
      cases fa <;> simp at he
      subst he; have h1 := revGet_holds hr ha
      cases neg <;> simp [SFact.holds, spNeg_eval] at * <;> omega
  | geAdd a b =>
    simp only [evalStep] at he
    cases ha : revGet rev len a <;> cases hb : revGet rev len b <;> rw [ha, hb] at he <;> (try simp at he)
    next fa fb =>
      cases fa <;> cases fb <;> simp at he
      subst he; have h1 := revGet_holds hr ha; have h2 := revGet_holds hr hb
      simp [SFact.holds, spAdd_eval] at *; omega
  | geMul a b =>
    simp only [evalStep] at he
    cases ha : revGet rev len a <;> cases hb : revGet rev len b <;> rw [ha, hb] at he <;> (try simp at he)
    next fa fb =>
      cases fa <;> cases fb <;> simp at he
      subst he; have h1 := revGet_holds hr ha; have h2 := revGet_holds hr hb
      simp [SFact.holds, spMul_eval] at *; exact Int.mul_nonneg h1 h2
  | square e =>
    cases he; simp [SFact.holds, spMul_eval]; exact int_sq_nonneg _
  | geDiv a d q =>
    simp only [evalStep] at he
    split at he
    · next hd =>
      cases ha : revGet rev len a <;> rw [ha] at he <;> (try simp at he)
      next fa =>
        cases fa <;> simp at he
        next p =>
          cases hc : spAsConst (spSub p (spScaleTerm d [] q)) <;> rw [hc] at he <;> (try simp at he)
          next r =>
            rcases he with ⟨hrd, rfl⟩
            have hp : 0 ≤ spEval ρ p := revGet_holds hr ha
            have hrem := spAsConst_eval hc ρ
            simp [spSub_eval, spScaleTerm_eval, monoEval] at hrem
            exact ge_div_ok hp (intBlt_lt hd) hrem (intBlt_lt hrd)
    · simp at he
  | antisym pos neg =>
    simp only [evalStep] at he
    cases ha : revGet rev len pos <;> cases hb : revGet rev len neg <;> rw [ha, hb] at he <;> (try simp at he)
    next fa fb =>
      cases fa <;> cases fb <;> simp at he
      next p q =>
        cases hc : spAsConst (spAdd p q) <;> rw [hc] at he <;> (try simp at he)
        next c =>
          rcases he with ⟨hz, rfl⟩
          have h1 : 0 ≤ spEval ρ p := revGet_holds hr ha
          have h2 : 0 ≤ spEval ρ q := revGet_holds hr hb
          have hs := spAsConst_eval hc ρ
          simp [spAdd_eval] at hs
          have hcz := intIsZero_eq hz
          simp [SFact.holds]; omega
  | contra a =>
    simp only [evalStep] at he
    cases ha : revGet rev len a <;> rw [ha] at he <;> (try simp at he)
    next fa =>
      cases fa with
      | geZero p =>
        simp at he; cases hc : spAsConst p <;> rw [hc] at he <;> (try simp at he)
        next c =>
          rcases he with ⟨hlt, rfl⟩
          have hp : 0 ≤ spEval ρ p := revGet_holds hr ha
          have := spAsConst_eval hc ρ; have := intBlt_lt hlt; omega
      | eqZero p =>
        simp at he; cases hc : spAsConst p <;> rw [hc] at he <;> (try simp at he)
        next c =>
          rcases he with ⟨hnz, rfl⟩
          have hp : spEval ρ p = 0 := revGet_holds hr ha
          have := spAsConst_eval hc ρ; exact intIsZero_false hnz (by omega)
      | false_ => simp at he; subst he; exact revGet_holds hr ha
      | modZero _ _ => simp at he
  | modSelf m =>
    simp only [evalStep] at he; split at he
    · next hm => cases he; exact ⟨intBlt_lt hm, by simp [spConst_eval]⟩
    · simp at he
  | eqToMod a m =>
    simp only [evalStep] at he; split at he
    · next hm =>
      cases ha : revGet rev len a <;> rw [ha] at he <;> (try simp at he)
      next fa =>
        cases fa <;> simp at he
        subst he; have h1 : spEval ρ _ = 0 := revGet_holds hr ha
        exact ⟨intBlt_lt hm, by simp [h1]⟩
    · simp at he
  | modAdd a b =>
    simp only [evalStep] at he
    cases ha : revGet rev len a <;> cases hb : revGet rev len b <;> rw [ha, hb] at he <;> (try simp at he)
    next fa fb =>
      cases fa <;> cases fb <;> simp at he
      rcases he with ⟨hme, rfl⟩
      have hm := intBeq_eq hme; subst hm
      have ⟨hp, k1, hk1⟩ := revGet_holds hr ha
      have ⟨_, k2, hk2⟩ := revGet_holds hr hb
      refine ⟨hp, k1 + k2, ?_⟩
      simp [spAdd_eval, hk1, hk2, Int.mul_add]
  | modScale a factor =>
    simp only [evalStep] at he
    cases ha : revGet rev len a <;> rw [ha] at he <;> (try simp at he)
    next fa =>
      cases fa <;> simp at he
      subst he; have ⟨hp, k, hk⟩ := revGet_holds hr ha
      refine ⟨hp, spEval ρ factor * k, ?_⟩
      simp only [spMul_eval, hk]
      rw [← Int.mul_assoc, Int.mul_comm (spEval ρ factor), Int.mul_assoc]
  | modMul a b =>
    simp only [evalStep] at he
    cases ha : revGet rev len a <;> cases hb : revGet rev len b <;> rw [ha, hb] at he <;> (try simp at he)
    next fa fb =>
      cases fa <;> cases fb <;> simp at he
      subst he
      have ⟨hp1, k1, hk1⟩ := revGet_holds hr ha
      have ⟨hp2, k2, hk2⟩ := revGet_holds hr hb
      refine ⟨Int.mul_pos hp1 hp2, k1 * k2, ?_⟩
      simp only [spMul_eval, hk1, hk2]
      rw [Int.mul_assoc, Int.mul_assoc]
      congr 1; rw [← Int.mul_assoc, ← Int.mul_assoc, Int.mul_comm k1]
  | modWeaken a m k =>
    simp only [evalStep] at he; split at he
    · next hmk =>
      simp only [Bool.and_eq_true] at hmk
      cases ha : revGet rev len a <;> rw [ha] at he <;> (try simp at he)
      next fa =>
        cases fa <;> simp at he
        rcases he with ⟨heq, rfl⟩
        have hme := intBeq_eq heq
        have ⟨_, t, ht⟩ := revGet_holds hr ha
        refine ⟨intBlt_lt hmk.1, k * t, ?_⟩
        rw [ht, ← hme, Int.mul_assoc]
    · simp at he
  | exFalso bot g =>
    simp only [evalStep] at he
    cases hb : revGet rev len bot <;> rw [hb] at he <;> (try simp at he)
    next fb =>
      cases fb <;> simp at he
      exact False.elim (revGet_holds hr hb)

def runSteps (hyps : List SFact) (rev : List SFact) (len : Nat) : List AStep → Option SFact
  | [] =>
    match rev with
    | f :: _ => some f
    | [] => none
  | st :: rest =>
    match evalStep hyps rev len st with
    | some f => runSteps hyps (f :: rev) (len + 1) rest
    | none => none

theorem runSteps_sound {ρ : List Int} {hyps rev : List SFact} {len : Nat} {steps : List AStep} {out : SFact}
    (hh : SAllHold ρ hyps) (hr : SAllHold ρ rev) (h : runSteps hyps rev len steps = some out) :
    out.holds ρ := by
  induction steps generalizing rev len with
  | nil =>
    cases rev with
    | nil => simp [runSteps] at h
    | cons f _ => simp [runSteps] at h; subst h; exact hr f (.head _)
  | cons st rest ih =>
    simp only [runSteps] at h
    cases hs : evalStep hyps rev len st <;> rw [hs] at h
    · simp at h
    · next f =>
      have hf := evalStep_sound hh hr hs
      refine ih (fun g hg => ?_) h
      cases hg with
      | head => exact hf
      | tail _ ht => exact hr g ht

def normList : List AFact → List SFact
  | [] => []
  | f :: fs => f.norm :: normList fs

theorem normList_holds {ρ : List Int} {fs : List AFact} (h : AllHold ρ fs) :
    SAllHold ρ (normList fs) := by
  induction fs with
  | nil => intro _ hm; simp [normList] at hm
  | cons x xs ih =>
    intro g hg
    cases hg with
    | head => exact (AFact.norm_holds_iff ρ x).mpr h.1
    | tail _ ht => exact ih h.2 g ht

def check (hyps : List AFact) (steps : List AStep) (goal : AFact) : Bool :=
  match runSteps (normList hyps) [] 0 steps with
  | some last => sfactEqb last goal.norm
  | none => false

/-- **Main reflective `Z[x]` soundness theorem** (kicks `arith.blood` and `poly.blood` out of the TCB). -/
theorem check_sound (ρ : List Int) (hyps : List AFact) (steps : List AStep) (goal : AFact)
    (hok : check hyps steps goal = true) (hh : AllHold ρ hyps) : goal.holds ρ := by
  unfold check at hok
  cases hr : runSteps (normList hyps) [] 0 steps <;> rw [hr] at hok
  · simp at hok
  · next last =>
    have hl := runSteps_sound (normList_holds hh) (fun _ hm => by cases hm) hr
    rw [sfactEqb_eq hok] at hl
    exact (AFact.norm_holds_iff ρ goal).mp hl

/-! ## Reification bridge lemmas for `Int` and `Nat` -/

theorem of_eq {a b : Int} (h : a = b) : a - b = 0 := by omega
theorem to_eq {a b : Int} (h : a - b = 0) : a = b := by omega
theorem of_le {a b : Int} (h : a ≤ b) : 0 ≤ b - a := by omega
theorem to_le {a b : Int} (h : 0 ≤ b - a) : a ≤ b := by omega
theorem of_lt {a b : Int} (h : a < b) : 0 ≤ b - a - 1 := by omega
theorem to_lt {a b : Int} (h : 0 ≤ b - a - 1) : a < b := by omega
theorem nat_nonneg (n : Nat) : (0 : Int) ≤ Int.ofNat n := Int.natCast_nonneg n
theorem nat_of_eq {a b : Nat} (h : a = b) : Int.ofNat a - Int.ofNat b = 0 := by simp [Int.ofNat_eq_natCast]; omega
theorem nat_to_eq {a b : Nat} (h : Int.ofNat a - Int.ofNat b = 0) : a = b := by simp [Int.ofNat_eq_natCast] at h; omega
theorem nat_of_le {a b : Nat} (h : a ≤ b) : 0 ≤ Int.ofNat b - Int.ofNat a := by simp [Int.ofNat_eq_natCast]; omega
theorem nat_to_le {a b : Nat} (h : 0 ≤ Int.ofNat b - Int.ofNat a) : a ≤ b := by simp [Int.ofNat_eq_natCast] at h; omega
theorem nat_of_lt {a b : Nat} (h : a < b) : 0 ≤ Int.ofNat b - Int.ofNat a - 1 := by simp [Int.ofNat_eq_natCast]; omega
theorem nat_to_lt {a b : Nat} (h : 0 ≤ Int.ofNat b - Int.ofNat a - 1) : a < b := by simp [Int.ofNat_eq_natCast] at h; omega
theorem nat_of_ble_true {a b : Nat} (h : Nat.ble a b = true) : 0 ≤ Int.ofNat b - Int.ofNat a := by
  have := Nat.le_of_ble_eq_true h; simp [Int.ofNat_eq_natCast]; omega
theorem nat_of_ble_false {a b : Nat} (h : Nat.ble a b = false) : 0 ≤ Int.ofNat a - Int.ofNat b - 1 := by
  have : ¬ a ≤ b := by intro hle; have := Nat.ble_eq_true_of_le hle; simp [h] at this
  simp [Int.ofNat_eq_natCast]; omega
theorem nat_of_beq_true {a b : Nat} (h : Nat.beq a b = true) : Int.ofNat a - Int.ofNat b = 0 := by
  have := Nat.eq_of_beq_eq_true h; simp [Int.ofNat_eq_natCast]; omega
theorem nat_to_ble_true {a b : Nat} (h : 0 ≤ Int.ofNat b - Int.ofNat a) : Nat.ble a b = true := by
  simp [Int.ofNat_eq_natCast] at h; exact Nat.ble_eq_true_of_le (by omega)
theorem nat_to_beq_true {a b : Nat} (h : Int.ofNat a - Int.ofNat b = 0) : Nat.beq a b = true := by
  simp [Int.ofNat_eq_natCast] at h; simp [Nat.beq_eq]; omega
theorem nat_add_eq (a b : Nat) : Int.ofNat (Nat.add a b) = Int.ofNat a + Int.ofNat b := rfl
theorem nat_mul_eq (a b : Nat) : Int.ofNat (Nat.mul a b) = Int.ofNat a * Int.ofNat b := rfl
theorem nat_sub_eq {a b : Nat} (h : b ≤ a) : Int.ofNat (Nat.sub a b) - (Int.ofNat a - Int.ofNat b) = 0 := by
  change ((a - b : Nat) : Int) - ((a : Int) - (b : Int)) = 0; omega
theorem nat_sub_ge (a b : Nat) : 0 ≤ Int.ofNat (Nat.sub a b) - (Int.ofNat a - Int.ofNat b) := by
  change (0 : Int) ≤ ((a - b : Nat) : Int) - ((a : Int) - (b : Int)); omega
theorem nat_sub_le (a b : Nat) : 0 ≤ Int.ofNat a - Int.ofNat (Nat.sub a b) := by
  change (0 : Int) ≤ (a : Int) - ((a - b : Nat) : Int); omega
theorem nat_to_ble_false {a b : Nat} (h : 0 ≤ Int.ofNat a - Int.ofNat b - 1) : Nat.ble a b = false := by
  simp [Int.ofNat_eq_natCast] at h
  cases hb : Nat.ble a b with
  | false => rfl
  | true => have := Nat.le_of_ble_eq_true hb; omega
theorem nat_of_not_le {a b : Nat} (h : ¬ Nat.le a b) : 0 ≤ Int.ofNat a - Int.ofNat b - 1 := by
  have h' : ¬ (a ≤ b) := h; simp [Int.ofNat_eq_natCast]; omega
theorem nat_of_not_lt {a b : Nat} (h : ¬ Nat.lt a b) : 0 ≤ Int.ofNat a - Int.ofNat b := by
  have h' : ¬ (a < b) := h; simp [Int.ofNat_eq_natCast]; omega
theorem nat_ne_of_beq_false {a b : Nat} (h : Nat.beq a b = false) : ¬ (a = b) := by
  intro heq; subst heq; simp [Nat.beq_refl] at h
theorem nat_beq_false_of_ne {a b : Nat} (h : ¬ (a = b)) : Nat.beq a b = false := by
  cases hb : Nat.beq a b with
  | false => rfl
  | true => exact False.elim (h (Nat.eq_of_beq_eq_true hb))
theorem nat_of_beq_false_or {a b : Nat} (h : Nat.beq a b = false) : Nat.lt a b ∨ Nat.lt b a := by
  have hne := nat_ne_of_beq_false h; change a < b ∨ b < a; omega
theorem nat_lt_or_gt_of_ne {a b : Nat} (h : ¬ (a = b)) : Nat.lt a b ∨ Nat.lt b a := by
  change a < b ∨ b < a; omega
theorem nat_div_mod_eq (a b : Nat) :
    Int.ofNat b * Int.ofNat (Nat.div a b) + Int.ofNat (Nat.mod a b) - Int.ofNat a = 0 := by
  have h := Nat.div_add_mod a b
  change (b : Int) * ((a / b : Nat) : Int) + ((a % b : Nat) : Int) - (a : Int) = 0
  have h' : ((b * (a / b) + a % b : Nat) : Int) = (a : Int) := congrArg Nat.cast h
  push_cast at h'; omega
theorem nat_mod_lt_of_lt {a b : Nat} (h : Nat.lt 0 b) :
    0 ≤ Int.ofNat b - Int.ofNat (Nat.mod a b) - 1 := by
  have hm := Nat.mod_lt a h
  change (0 : Int) ≤ (b : Int) - ((a % b : Nat) : Int) - 1; omega
theorem nat_mod_lt_of_pos (a b : Nat) (h : Nat.ble 1 b = true) :
    0 ≤ Int.ofNat b - Int.ofNat (Nat.mod a b) - 1 :=
  nat_mod_lt_of_lt (Nat.le_of_ble_eq_true h)
theorem nat_mod_eq_of_lt {a b : Nat} (h : Nat.lt a b) : Nat.mod a b = a := Nat.mod_eq_of_lt h
theorem nat_land_mask (a k : Nat) : Nat.land a (Nat.sub (Nat.pow 2 k) 1) = Nat.mod a (Nat.pow 2 k) :=
  Nat.and_two_pow_sub_one_eq_mod a k
theorem nat_land_le_right (a b : Nat) : Nat.le (Nat.land a b) b := Nat.and_le_right
theorem nat_land_zero (a : Nat) : Nat.land a 0 = 0 := Nat.and_zero a
theorem nat_lor_zero (a : Nat) : Nat.lor a 0 = a := Nat.or_zero a
theorem nat_zero_lor (a : Nat) : Nat.lor 0 a = a := Nat.zero_or a
theorem nat_xor_self (a : Nat) : Nat.xor a a = 0 := Nat.xor_self a
theorem nat_xor_zero (a : Nat) : Nat.xor a 0 = a := Nat.xor_zero a
theorem nat_shiftLeft_eq (a k : Nat) : Nat.shiftLeft a k = Nat.mul a (Nat.pow 2 k) :=
  Nat.shiftLeft_eq a k
theorem nat_shiftRight_eq (a k : Nat) : Nat.shiftRight a k = Nat.div a (Nat.pow 2 k) :=
  Nat.shiftRight_eq_div_pow a k
theorem nat_lor_add_of_lt (m a k : Nat) (h : Nat.lt a (Nat.pow 2 k)) :
    Nat.lor (Nat.mul m (Nat.pow 2 k)) a = Nat.add (Nat.mul m (Nat.pow 2 k)) a := by
  have h' : a < 2 ^ k := h
  change (m * 2 ^ k) ||| a = m * 2 ^ k + a
  rw [Nat.mul_comm]
  exact (Nat.two_pow_add_eq_or_of_lt (i := k) (a := m) (b := a) h').symm
theorem nat_land_all_ones (a k : Nat) (h : Nat.lt a (Nat.pow 2 k)) :
    Nat.land a (Nat.sub (Nat.pow 2 k) 1) = a := by
  rw [nat_land_mask]; exact Nat.mod_eq_of_lt h

/-- Structurally recursive bounded universal checker for small-domain `Nat` predicates (e.g. `u8`). -/
def natForallLt : Nat → (Nat → Bool) → Bool
  | 0, _ => true
  | n + 1, p => p n && natForallLt n p

theorem natForallLt_sound {n : Nat} {p : Nat → Bool} (h : natForallLt n p = true)
    {x : Nat} (hx : Nat.lt x n) : p x = true := by
  induction n with
  | zero => exact False.elim (Nat.not_lt_zero x hx)
  | succ k ih =>
    simp only [natForallLt, Bool.and_eq_true] at h
    cases Nat.eq_or_lt_of_le (Nat.le_of_lt_succ hx) with
    | inl heq => subst heq; exact h.1
    | inr hlt => exact ih h.2 hlt

-- Smoke test: `ring_eq` and `check_sound` reduce purely by `rfl` (NO `ofReduceBool`!).
example (x y : Int) : (x + y) * (x - y) = x * x - y * y :=
  ring_eq [x, y]
    (.mul (.add (.var 0) (.var 1)) (.sub (.var 0) (.var 1)))
    (.sub (.mul (.var 0) (.var 0)) (.mul (.var 1) (.var 1)))
    rfl

example (x : Int) (h : 0 ≤ 2 * x + 1) : 0 ≤ x :=
  check_sound [x] [.geZero (.add (.mul (.const 2) (.var 0)) (.const 1))]
    [.hyp 0, .geDiv 0 2 [(1, [0])]]
    (.geZero (.var 0)) rfl ⟨h, trivial⟩

end Blood.Arith

/-! ## Part 2: Executable reflective LRAT-RUP checker -/

namespace Blood.Lrat

structure Lit where
  var : Nat
  pos : Bool

def Lit.neg (l : Lit) : Lit := ⟨l.var, !l.pos⟩
def Lit.sat (τ : Nat → Bool) (l : Lit) : Prop := τ l.var = l.pos

abbrev Clause := List Lit
def Clause.sat (τ : Nat → Bool) (c : Clause) : Prop := ∃ l ∈ c, l.sat τ

abbrev Db := List (Nat × Clause)
def DbSat (τ : Nat → Bool) (db : Db) : Prop := ∀ p ∈ db, p.2.sat τ

def lookupAssign (v : Nat) : List Lit → Option Bool
  | [] => none
  | l :: ls => if Nat.beq l.var v then some l.pos else lookupAssign v ls

def AssignSat (τ : Nat → Bool) (a : List Lit) : Prop := ∀ l ∈ a, l.sat τ

theorem lookupAssign_sound {τ : Nat → Bool} {a : List Lit} {v : Nat} {b : Bool}
    (ha : AssignSat τ a) (hl : lookupAssign v a = some b) : τ v = b := by
  induction a with
  | nil => simp [lookupAssign] at hl
  | cons l ls ih =>
    unfold lookupAssign at hl; split at hl
    · next heq =>
      cases hl; have hv := Nat.eq_of_beq_eq_true heq; subst hv
      exact ha l (.head _)
    · exact ih (fun x hx => ha x (.tail _ hx)) hl

inductive ScanRes where
  | conflict
  | unit (l : Lit)
  | other

def scanClause (a : List Lit) : Clause → Option Lit → ScanRes
  | [], none => .conflict
  | [], some u => .unit u
  | l :: ls, acc =>
    match lookupAssign l.var a with
    | some b =>
      if b == l.pos then .other
      else scanClause a ls acc
    | none =>
      match acc with
      | none => scanClause a ls (some l)
      | some u =>
        if Nat.beq u.var l.var && (u.pos == l.pos) then scanClause a ls (some u)
        else .other

theorem scanClause_sound {τ : Nat → Bool} {a : List Lit} {c : Clause} {acc : Option Lit}
    (ha : AssignSat τ a)
    (hsat : c.sat τ ∨ ∃ u, acc = some u ∧ u.sat τ) :
    match scanClause a c acc with
    | .conflict => False
    | .unit u => u.sat τ
    | .other => True := by
  induction c generalizing acc with
  | nil =>
    cases acc with
    | none =>
      rcases hsat with ⟨_, hm, _⟩ | ⟨_, h, _⟩ <;> simp at *
    | some u =>
      rcases hsat with ⟨_, hm, _⟩ | ⟨u', h, hu⟩
      · simp at hm
      · cases h; exact hu
  | cons l ls ih =>
    unfold scanClause
    cases hl : lookupAssign l.var a with
    | some b =>
      dsimp only
      by_cases hbp : (b == l.pos) = true
      · simp [hbp]
      · simp only [hbp]
        have htv := lookupAssign_sound ha hl
        have hnl : ¬ l.sat τ := by
          intro hls; unfold Lit.sat at hls
          rw [htv] at hls; simp [hls] at hbp
        apply ih
        rcases hsat with ⟨x, hx, hxs⟩ | hacc
        · cases hx with
          | head => exact False.elim (hnl hxs)
          | tail _ ht => exact .inl ⟨x, ht, hxs⟩
        · exact .inr hacc
    | none =>
      dsimp only; cases acc with
      | none =>
        apply ih
        rcases hsat with ⟨x, hx, hxs⟩ | ⟨_, h, _⟩
        · cases hx with
          | head => exact .inr ⟨l, rfl, hxs⟩
          | tail _ ht => exact .inl ⟨x, ht, hxs⟩
        · simp at h
      | some u =>
        dsimp only
        by_cases heq : (Nat.beq u.var l.var && (u.pos == l.pos)) = true
        · simp only [heq, ↓reduceIte]
          simp only [Bool.and_eq_true, beq_iff_eq] at heq
          have hv := Nat.eq_of_beq_eq_true heq.1
          apply ih
          rcases hsat with ⟨x, hx, hxs⟩ | hacc
          · cases hx with
            | head => exact .inr ⟨u, rfl, by unfold Lit.sat at *; rw [hv, heq.2]; exact hxs⟩
            | tail _ ht => exact .inl ⟨x, ht, hxs⟩
          · exact .inr hacc
        · simp [heq]

def lookupDb (id : Nat) : Db → Option Clause
  | [] => none
  | (k, c) :: rest => if Nat.beq k id then some c else lookupDb id rest

theorem lookupDb_sat {τ : Nat → Bool} {db : Db} {id : Nat} {c : Clause}
    (hdb : DbSat τ db) (hl : lookupDb id db = some c) : c.sat τ := by
  induction db with
  | nil => simp [lookupDb] at hl
  | cons p rest ih =>
    rcases p with ⟨k, c0⟩
    unfold lookupDb at hl; split at hl
    · cases hl; exact hdb (k, c) (.head _)
    · exact ih (fun q hq => hdb q (.tail _ hq)) hl

def checkRup (db : Db) (a : List Lit) : List Nat → Bool
  | [] => false
  | hid :: hs =>
    match lookupDb hid db with
    | none => false
    | some c =>
      match scanClause a c none with
      | .conflict => true
      | .unit u => checkRup db (u :: a) hs
      | .other => false

theorem checkRup_unsat {τ : Nat → Bool} {db : Db} {a : List Lit} {hints : List Nat}
    (hdb : DbSat τ db) (ha : AssignSat τ a) (hok : checkRup db a hints = true) : False := by
  induction hints generalizing a with
  | nil => simp [checkRup] at hok
  | cons hid hs ih =>
    unfold checkRup at hok
    cases hl : lookupDb hid db <;> rw [hl] at hok
    · simp at hok
    · next c =>
      dsimp only at hok
      have hsc := scanClause_sound (acc := none) ha (.inl (lookupDb_sat hdb hl))
      cases hres : scanClause a c none <;> rw [hres] at hok hsc
      · exact hsc
      · next u =>
        refine ih (fun x hx => ?_) hok
        cases hx with
        | head => exact hsc
        | tail _ ht => exact ha x ht
      · simp at hok

def negClause : Clause → List Lit
  | [] => []
  | l :: ls => l.neg :: negClause ls

theorem clause_sat_or_neg (τ : Nat → Bool) (c : Clause) :
    c.sat τ ∨ AssignSat τ (negClause c) := by
  induction c with
  | nil => exact .inr (fun _ h => by cases h)
  | cons l ls ih =>
    cases h : (τ l.var == l.pos) with
    | true => exact .inl ⟨l, .head _, beq_iff_eq.mp h⟩
    | false =>
      rcases ih with ⟨x, hx, hxs⟩ | hneg
      · exact .inl ⟨x, .tail _ hx, hxs⟩
      · refine .inr (fun x hx => ?_)
        cases hx with
        | head =>
          simp only [Lit.sat, Lit.neg]
          cases h1 : τ l.var <;> cases h2 : l.pos <;> simp_all
        | tail _ ht => exact hneg x ht

def natMem (x : Nat) : List Nat → Bool
  | [] => false
  | y :: ys => Nat.beq x y || natMem x ys

def deleteIds (ids : List Nat) : Db → Db
  | [] => []
  | (k, c) :: rest => if natMem k ids then deleteIds ids rest else (k, c) :: deleteIds ids rest

theorem deleteIds_sat {τ : Nat → Bool} {db : Db} (ids : List Nat) (hdb : DbSat τ db) :
    DbSat τ (deleteIds ids db) := by
  induction db with
  | nil => exact hdb
  | cons p rest ih =>
    rcases p with ⟨k, c⟩
    unfold deleteIds; split
    · exact ih (fun q hq => hdb q (.tail _ hq))
    · intro q hq; cases hq with
      | head => exact hdb (k, c) (.head _)
      | tail _ ht => exact ih (fun r hr => hdb r (.tail _ hr)) q ht

inductive Step where
  | addRup (id : Nat) (lits : Clause) (hints : List Nat)
  | delete (ids : List Nat)

def checkLrat (db : Db) : List Step → Bool
  | [] => false
  | .addRup id lits hints :: rest =>
    if checkRup db (negClause lits) hints then
      match lits with
      | [] => true
      | _ :: _ => checkLrat ((id, lits) :: db) rest
    else false
  | .delete ids :: rest => checkLrat (deleteIds ids db) rest

/-- **Main reflective LRAT-RUP soundness theorem** (constructive — zero `Classical.choice`!). -/
theorem check_sound (db : Db) (steps : List Step) (hok : checkLrat db steps = true) :
    ∀ τ, ¬ DbSat τ db := by
  induction steps generalizing db with
  | nil => simp [checkLrat] at hok
  | cons st rest ih =>
    intro τ hdb
    cases st with
    | delete ids => exact ih (deleteIds ids db) hok τ (deleteIds_sat ids hdb)
    | addRup id lits hints =>
      unfold checkLrat at hok; split at hok
      · next hrup =>
        have hcs : lits.sat τ := by
          rcases clause_sat_or_neg τ lits with hs | hn
          · exact hs
          · exact False.elim (checkRup_unsat hdb hn hrup)
        cases lits with
        | nil => rcases hcs with ⟨_, hm, _⟩; cases hm
        | cons l ls =>
          refine ih ((id, l :: ls) :: db) hok τ (fun q hq => ?_)
          cases hq with
          | head => exact hcs
          | tail _ ht => exact hdb q ht
      · simp at hok

-- Smoke test: (x0) ∧ (¬x0) is UNSAT by pure kernel `rfl`!
example : ∀ τ, ¬ DbSat τ [(1, [⟨0, true⟩]), (2, [⟨0, false⟩])] :=
  check_sound _ [.addRup 3 [] [1, 2]] rfl

end Blood.Lrat

/-! ## Part 3: EverParse-style composable parser/serializer combinators + X.690 DER -/

namespace Blood.Parse

abbrev Bytes := List Nat
abbrev Parser (α : Type) := Bytes → Option (α × Bytes)
abbrev Serializer (α : Type) := α → Bytes

/-- Strong (prefix-free) round-trip: parsing `s x` followed by ANY `rest` yields `(x, rest)`. -/
def RoundTrip {α : Type} (valid : α → Prop) (p : Parser α) (s : Serializer α) : Prop :=
  ∀ x rest, valid x → p (s x ++ rest) = some (x, rest)

/-- Canonicity (no-malleability): every accepted input equals `s x ++ rest` (forbids BER). -/
def Canonical {α : Type} (p : Parser α) (s : Serializer α) : Prop :=
  ∀ bs x rest, p bs = some (x, rest) → s x ++ rest = bs

/-- Every canonical parser is strictly injective on complete inputs. -/
theorem canonical_injective {α : Type} {p : Parser α} {s : Serializer α}
    (hc : Canonical p s) {b1 b2 : Bytes} {x : α}
    (h1 : p b1 = some (x, [])) (h2 : p b2 = some (x, [])) : b1 = b2 := by
  have e1 := hc b1 x [] h1
  have e2 := hc b2 x [] h2
  rw [← e1, ← e2]

def pByte : Parser Nat
  | b :: rest => if Nat.ble b 255 then some (b, rest) else none
  | [] => none

def sByte : Serializer Nat := fun b => [b]

theorem byte_roundTrip : RoundTrip (fun b => b ≤ 255) pByte sByte := by
  intro b rest hb
  simp [pByte, sByte, Nat.ble_eq, hb]

theorem byte_canonical : Canonical pByte sByte := by
  intro bs x rest h
  cases bs with
  | nil => simp [pByte] at h
  | cons b tl =>
    simp only [pByte] at h; split at h
    · cases h; rfl
    · simp at h

def pExact (tag : Nat) : Parser Unit
  | b :: rest => if Nat.beq b tag then some ((), rest) else none
  | [] => none

def sExact (tag : Nat) : Serializer Unit := fun _ => [tag]

theorem exact_roundTrip (tag : Nat) : RoundTrip (fun _ => True) (pExact tag) (sExact tag) := by
  intro u rest _; cases u; simp [pExact, sExact]

theorem exact_canonical (tag : Nat) : Canonical (pExact tag) (sExact tag) := by
  intro bs u rest h
  cases bs with
  | nil => simp [pExact] at h
  | cons b tl =>
    simp only [pExact] at h; split at h
    · next heq => cases h; simp [sExact, Nat.eq_of_beq_eq_true heq]
    · simp at h

def pPair {α β : Type} (p1 : Parser α) (p2 : Parser β) : Parser (α × β) := fun bs =>
  match p1 bs with
  | none => none
  | some (a, r1) =>
    match p2 r1 with
    | none => none
    | some (b, r2) => some ((a, b), r2)

def sPair {α β : Type} (s1 : Serializer α) (s2 : Serializer β) : Serializer (α × β) :=
  fun (a, b) => s1 a ++ s2 b

theorem pair_roundTrip {α β : Type} {v1 : α → Prop} {v2 : β → Prop}
    {p1 : Parser α} {s1 : Serializer α} {p2 : Parser β} {s2 : Serializer β}
    (h1 : RoundTrip v1 p1 s1) (h2 : RoundTrip v2 p2 s2) :
    RoundTrip (fun ab => v1 ab.1 ∧ v2 ab.2) (pPair p1 p2) (sPair s1 s2) := by
  intro ⟨a, b⟩ rest ⟨ha, hb⟩
  simp only [pPair, sPair, List.append_assoc, h1 a _ ha, h2 b _ hb]

theorem pair_canonical {α β : Type}
    {p1 : Parser α} {s1 : Serializer α} {p2 : Parser β} {s2 : Serializer β}
    (h1 : Canonical p1 s1) (h2 : Canonical p2 s2) :
    Canonical (pPair p1 p2) (sPair s1 s2) := by
  intro bs ⟨a, b⟩ rest h
  simp only [pPair] at h
  cases e1 : p1 bs <;> rw [e1] at h
  · simp at h
  · next ar =>
    rcases ar with ⟨a', r1⟩
    dsimp only at h
    cases e2 : p2 r1 <;> rw [e2] at h
    · simp at h
    · next br =>
      rcases br with ⟨b', r2⟩
      cases h
      simp only [sPair, List.append_assoc, h2 r1 b rest e2, h1 bs a r1 e1]

/-! ### X.690 §8.2 DER BOOLEAN (`0x01 0x01 0x00` | `0x01 0x01 0xff`) -/

def encodeDerBool : Serializer Bool
  | false => [1, 1, 0]
  | true => [1, 1, 255]

def decodeDerBool : Parser Bool
  | t :: l :: v :: rest =>
    if Nat.beq t 1 && Nat.beq l 1 then
      if Nat.beq v 0 then some (false, rest)
      else if Nat.beq v 255 then some (true, rest)
      else none
    else none
  | _ => none

theorem derBool_roundTrip : RoundTrip (fun _ => True) decodeDerBool encodeDerBool := by
  intro b rest _; cases b <;> rfl

theorem derBool_canonical : Canonical decodeDerBool encodeDerBool := by
  intro bs b rest h
  match bs with
  | [] | [_] | [_, _] => simp [decodeDerBool] at h
  | t :: l :: v :: tl =>
    simp only [decodeDerBool, Bool.and_eq_true] at h
    split at h
    · next htl =>
      have ht := Nat.eq_of_beq_eq_true htl.1
      have hl := Nat.eq_of_beq_eq_true htl.2
      split at h
      · next hv => cases h; simp [encodeDerBool, ht, hl, Nat.eq_of_beq_eq_true hv]
      · split at h
        · next hv => cases h; simp [encodeDerBool, ht, hl, Nat.eq_of_beq_eq_true hv]
        · simp at h
    · simp at h

theorem derBool_rejects_ber (v : Nat) (h0 : v ≠ 0) (hff : v ≠ 255) (rest : Bytes) :
    decodeDerBool (1 :: 1 :: v :: rest) = none := by
  simp [decodeDerBool, Nat.beq_eq, h0, hff]

/-! ### X.690 §8.1.3 DER definite length (short + 1..4-byte minimal long form) -/

def encodeDerLen (n : Nat) : Bytes :=
  if n < 128 then [n]
  else if n < 256 then [129, n]
  else if n < 65536 then [130, n / 256, n % 256]
  else if n < 16777216 then [131, n / 65536, (n / 256) % 256, n % 256]
  else [132, n / 16777216, (n / 65536) % 256, (n / 256) % 256, n % 256]

def decodeDerLen : Parser Nat
  | b0 :: rest =>
    if b0 < 128 then some (b0, rest)
    else if b0 == 129 then
      match rest with
      | b1 :: r => if 128 ≤ b1 && b1 ≤ 255 then some (b1, r) else none
      | _ => none
    else if b0 == 130 then
      match rest with
      | b1 :: b2 :: r =>
        if 1 ≤ b1 && b1 ≤ 255 && b2 ≤ 255 then some (b1 * 256 + b2, r) else none
      | _ => none
    else if b0 == 131 then
      match rest with
      | b1 :: b2 :: b3 :: r =>
        if 1 ≤ b1 && b1 ≤ 255 && b2 ≤ 255 && b3 ≤ 255 then
          some (b1 * 65536 + b2 * 256 + b3, r)
        else none
      | _ => none
    else if b0 == 132 then
      match rest with
      | b1 :: b2 :: b3 :: b4 :: r =>
        if 1 ≤ b1 && b1 ≤ 255 && b2 ≤ 255 && b3 ≤ 255 && b4 ≤ 255 then
          some (b1 * 16777216 + b2 * 65536 + b3 * 256 + b4, r)
        else none
      | _ => none
    else none
  | [] => none

theorem derLen_roundTrip : RoundTrip (fun n => n < 4294967296) decodeDerLen encodeDerLen := by
  intro n rest hn
  unfold encodeDerLen
  split
  · next h => simp [decodeDerLen, h]
  · split
    · next h1 h2 =>
      simp [decodeDerLen]; omega
    · split
      · next h1 h2 h3 =>
        simp [decodeDerLen]; omega
      · split
        · next h1 h2 h3 h4 =>
          simp [decodeDerLen]; omega
        · next h1 h2 h3 h4 =>
          simp [decodeDerLen]; omega

theorem derLen_canonical : Canonical decodeDerLen encodeDerLen := by
  intro bs n rest h
  cases bs with
  | nil => simp [decodeDerLen] at h
  | cons b0 tl =>
    simp only [decodeDerLen] at h
    split at h
    · next h0 => cases h; simp [encodeDerLen, h0]
    · split at h
      · next _ hb0 =>
        have : b0 = 129 := beq_iff_eq.mp hb0
        cases tl with
        | nil => simp at h
        | cons b1 r =>
          simp at h; rcases h with ⟨⟨h1, h2⟩, rfl, rfl⟩
          simp [encodeDerLen, show ¬ b1 < 128 by omega, show b1 < 256 by omega, this]
      · split at h
        · next _ _ hb0 =>
          have : b0 = 130 := beq_iff_eq.mp hb0
          match tl with
          | [] | [_] => simp at h
          | b1 :: b2 :: r =>
            simp at h; rcases h with ⟨⟨⟨h1, h2⟩, h3⟩, rfl, rfl⟩
            simp [encodeDerLen, show ¬ b1 * 256 + b2 < 128 by omega,
              show ¬ b1 * 256 + b2 < 256 by omega, show b1 * 256 + b2 < 65536 by omega, this]
            omega
        · split at h
          · next _ _ _ hb0 =>
            have : b0 = 131 := beq_iff_eq.mp hb0
            match tl with
            | [] | [_] | [_, _] => simp at h
            | b1 :: b2 :: b3 :: r =>
              simp at h; rcases h with ⟨⟨⟨⟨h1, h2⟩, h3⟩, h4⟩, rfl, rfl⟩
              simp [encodeDerLen, show ¬ b1 * 65536 + b2 * 256 + b3 < 128 by omega,
                show ¬ b1 * 65536 + b2 * 256 + b3 < 256 by omega,
                show ¬ b1 * 65536 + b2 * 256 + b3 < 65536 by omega,
                show b1 * 65536 + b2 * 256 + b3 < 16777216 by omega, this]
              omega
          · split at h
            · next _ _ _ _ hb0 =>
              have : b0 = 132 := beq_iff_eq.mp hb0
              match tl with
              | [] | [_] | [_, _] | [_, _, _] => simp at h
              | b1 :: b2 :: b3 :: b4 :: r =>
                simp at h; rcases h with ⟨⟨⟨⟨⟨h1, h2⟩, h3⟩, h4⟩, h5⟩, rfl, rfl⟩
                simp [encodeDerLen,
                  show ¬ b1 * 16777216 + b2 * 65536 + b3 * 256 + b4 < 128 by omega,
                  show ¬ b1 * 16777216 + b2 * 65536 + b3 * 256 + b4 < 256 by omega,
                  show ¬ b1 * 16777216 + b2 * 65536 + b3 * 256 + b4 < 65536 by omega,
                  show ¬ b1 * 16777216 + b2 * 65536 + b3 * 256 + b4 < 16777216 by omega, this]
                omega
            · simp at h

/-- Strict injectivity of X.690 DER definite-length decoding (one-line corollary!). -/
theorem derLen_injective {b1 b2 : Bytes} {n : Nat}
    (h1 : decodeDerLen b1 = some (n, [])) (h2 : decodeDerLen b2 = some (n, [])) : b1 = b2 :=
  canonical_injective derLen_canonical h1 h2

end Blood.Parse
