import Lean

/-!
Independent Lean 4 C++ kernel rechecker and bundle auditor for `lean4export`
v3.1.0 NDJSON files (including files emitted by `blood-check-proof --export-lean`).

Security invariants:
1. Replays every declaration from scratch into a brand-new empty
   `Lean.Kernel.Environment` (`mkEmptyEnvironment (trustLevel := 0)`) through
   `env.addDeclCore 0 4096 d none`, rejecting `unsafe`/`partial` items and
   ignoring exported `quot` types and `inductive` recursors/flags so Lean's C++
   kernel re-derives them from scratch.
2. **Foundation anchoring (prevents forged `propext : False`, fake `Nat.add`,
   and empty `String`):** loads Lean's real compiled `Init` `.olean` (plus any
   repeatable `--anchor-module MOD` on `LEAN_PATH`) and verifies every exported
   declaration whose name appears in the reference environment matches its real
   kind, `levelParams`, `numParams`/`numIndices`, constructors, `type`, and
   (for `def`) `value` (modulo `mdata`, binder names/info, and `letE.nondep`,
   since `lean4export` v3.1.0 emits `nondep: false`). With `--strict-anchor`,
   any declaration not matching a caller-supplied `--allow-unanchored-prefix P`
   must exist in the reference `.olean` environment.
3. **Structural, type-pinned axiom gate:** matches allowed axioms by structural
   `Lean.Name` (never `Name.toString`), unconditionally rejects `sorryAx`,
   `Lean.ofReduceBool`, `Lean.ofReduceNat`, and `Lean.trustCompiler`, requires
   every standard axiom to match `Init`'s exact type and `levelParams`, and
   requires every custom `--allow-axiom NAME` to be anchored as an `axiom` in a
   reference `.olean` loaded via `--anchor-module MOD` (transitively pinning its
   exact `levelParams`, `type`, and referenced constants).
4. **Strict framing & bounds checks:** requires `meta` on line 1 (only once,
   format `3.1.0` or `3.0.0`), rejects unknown top-level record keys, rejects
   out-of-bounds `in`/`il`/`ie` references and missing/duplicate/orphan
   constructors (never falling back to `Inhabited.default`), validates uniform
   `levelParams`/`numParams` across mutual inductive types, and rejects empty
   (0-declaration) bundles.
5. **`CheckContracts` boundary & headlines:** uses strictly structural
   `Lean.Name` matching (never `Name.toString` prefix/suffix). Checks any
   `--headline` / `--headlines-file` entries (including paired non-vacuity
   `sat_prop` shapes: positive `Specs.<sym>.{pre,post}` on matching inputs with
   no orphan `pre`/`post` and a matched `Except.ok` witness for
   `Except`-returning contracts; or for generic headlines, a substantive,
   strictly positive, non-reflexive conjunct sharing a non-`Init` constant — and
   a `--spec-prefix` constant whenever the headline reaches one), optionally
   checks paired `.satisfiable` theorems (`--require-sat`) and contract count
   (`--expect-contracts`), and runs an independent transitive-closure check over
   `--spec-prefix` (default `Specs`), `--contract-prefix` (default `Contracts`),
   and headline roots forbidding `--forbid-prefix` (default `proofs`, `Proofs`,
   `lib`, `test`, `Lean`) and `opaque` (plus 0 axioms in spec prefixes).
-/

open Lean

private def getObj (j : Json) (k : String) : IO Json :=
  match j.getObjVal? k with
  | .ok v => pure v
  | .error e => throw (IO.userError s!"missing key '{k}': {e}")

private def getNat (j : Json) (k : String) : IO Nat := do
  match (← getObj j k).getNat? with
  | .ok n => pure n
  | .error e => throw (IO.userError s!"key '{k}' not nat: {e}")

private def getBool (j : Json) (k : String) : IO Bool := do
  match (← getObj j k).getBool? with
  | .ok b => pure b
  | .error e => throw (IO.userError s!"key '{k}' not bool: {e}")

private def getStr (j : Json) (k : String) : IO String := do
  match (← getObj j k).getStr? with
  | .ok s => pure s
  | .error e => throw (IO.userError s!"key '{k}' not str: {e}")

private def getNatArr (j : Json) (k : String) : IO (Array Nat) := do
  match (← getObj j k).getArr? with
  | .ok a => a.mapM fun x => match x.getNat? with
      | .ok n => pure n
      | .error e => throw (IO.userError s!"array elem not nat: {e}")
  | .error e => throw (IO.userError s!"key '{k}' not array: {e}")

private def getAt {α : Type} (arr : Array α) (i : Nat) (what : String) (lineNo : Nat) : IO α :=
  if h : i < arr.size then pure arr[i]
  else throw (IO.userError s!"line {lineNo}: {what} index {i} out of bounds (len {arr.size})")

private def getAtList {α : Type} (arr : Array α) (idxs : Array Nat) (what : String) (lineNo : Nat) : IO (List α) := do
  let mut out : Array α := Array.mkEmpty idxs.size
  for i in idxs do
    out := out.push (← getAt arr i what lineNo)
  pure out.toList

private def checkOnlyKeys (j : Json) (allowed : List String) (lineNo : Nat) : IO Unit := do
  let .ok obj := j.getObj? | throw (IO.userError s!"line {lineNo}: expected JSON object")
  for (k, _) in obj.toList do
    if !allowed.contains k then
      throw (IO.userError s!"line {lineNo}: unexpected JSON key '{k}'")

private def parseBI (s : String) : IO BinderInfo :=
  match s with
  | "default" => pure .default
  | "implicit" => pure .implicit
  | "strictImplicit" => pure .strictImplicit
  | "instImplicit" => pure .instImplicit
  | _ => throw (IO.userError s!"bad binderInfo: {s}")

private def parseHints (j : Json) : IO ReducibilityHints :=
  match j with
  | .str "opaque" => pure .opaque
  | .str "abbrev" => pure .abbrev
  | .obj _ => do pure (.regular (← getNat j "regular").toUInt32)
  | _ => throw (IO.userError s!"bad hints: {j}")

private def dottedName (s : String) : Name :=
  (s.splitOn ".").foldl (fun acc p => .str acc p) .anonymous

private def stripRootSeg? (root : String) : Name → Option Name
  | .anonymous => none
  | .str .anonymous s => if s == root then some .anonymous else none
  | .str p s => (stripRootSeg? root p).map (fun r => .str r s)
  | .num p i => (stripRootSeg? root p).map (fun r => .num r i)

private def matchBracketName (root suf : String) (n : Name) : Option Name :=
  match n with
  | .str p s =>
    if s == suf then
      match stripRootSeg? root p with
      | none | some .anonymous => none
      | some sym => some sym
    else none
  | _ => none

private def appendRelName (base : Name) : Name → Name
  | .anonymous => base
  | .str p s => .str (appendRelName base p) s
  | .num p i => .num (appendRelName base p) i

private def mkBracketName (root : String) (sym : Name) (suf : String) : Name :=
  .str (appendRelName (.str .anonymous root) sym) suf

private def isConst0 (e : Expr) (n : Name) : Bool :=
  match e with
  | .const cn [] => cn == n
  | _ => false

private def isNeverAllowedAxiom (n : Name) : Bool :=
  n == `sorryAx || n == `Lean.ofReduceBool || n == `Lean.ofReduceNat || n == `Lean.trustCompiler

private def isStdAxiom (n : Name) : Bool :=
  n == `propext || n == `Quot.sound || n == `Classical.choice

/-- Structural expression equality modulo `mdata`, binder names/info, and `letE.nondep`. -/
private partial def exprEqModMeta (a b : Expr) : Bool :=
  if Expr.eqv a b then true else
  match a, b with
  | .mdata _ x, y => exprEqModMeta x y
  | x, .mdata _ y => exprEqModMeta x y
  | .app f1 x1, .app f2 x2 => exprEqModMeta f1 f2 && exprEqModMeta x1 x2
  | .lam _ t1 b1 _, .lam _ t2 b2 _ => exprEqModMeta t1 t2 && exprEqModMeta b1 b2
  | .forallE _ t1 b1 _, .forallE _ t2 b2 _ => exprEqModMeta t1 t2 && exprEqModMeta b1 b2
  | .letE _ t1 v1 b1 _, .letE _ t2 v2 b2 _ =>
      exprEqModMeta t1 t2 && exprEqModMeta v1 v2 && exprEqModMeta b1 b2
  | .proj s1 i1 e1, .proj s2 i2 e2 => s1 == s2 && i1 == i2 && exprEqModMeta e1 e2
  | _, _ => false

private def addChecked (env : Kernel.Environment) (d : Declaration) (label : String) : IO Kernel.Environment :=
  match env.addDeclCore 0 4096 d none with
  | .ok env' => pure env'
  | .error ex => do
      let msg ← (ex.toMessageData {}).toString
      throw (IO.userError s!"Lean kernel REJECTED {label}: {msg}")

private partial def peelExists (e : Expr) (fuel : Nat := 64) : Expr :=
  if fuel == 0 then e else
  let args := e.getAppArgs
  match e.getAppFn with
  | .const `Exists [_] =>
    if args.size == 2 then
      match args[1]! with
      | .lam _ _ body _ => peelExists body (fuel - 1)
      | _ => e
    else e
  | _ => e

private partial def flattenAnd (e : Expr) (acc : Array Expr := #[]) : Array Expr :=
  let args := e.getAppArgs
  if isConst0 e.getAppFn `And && args.size == 2 then
    flattenAnd args[1]! (flattenAnd args[0]! acc)
  else
    acc.push e

private def piArityAndLastDom : Expr → Nat × Option Expr
  | .forallE _ d b _ =>
    let (n, last) := piArityAndLastDom b
    (n + 1, match last with | some x => some x | none => some d)
  | _ => (0, none)

private def checkSatShape (env : Kernel.Environment) (sym : Name) (sval : Expr) : Except String Unit := do
  let preN := mkBracketName "Specs" sym "pre"
  let postN := mkBracketName "Specs" sym "post"
  let some (.defnInfo preCi) := env.find? preN | throw s!"missing/non-def {preN}"
  let some (.defnInfo postCi) := env.find? postN | throw s!"missing/non-def {postN}"
  if !preCi.levelParams.isEmpty || !postCi.levelParams.isEmpty then
    throw s!"{preN}/{postN} must have 0 universe params"
  let (preAr, _) := piArityAndLastDom preCi.type
  let (postAr, retDom?) := piArityAndLastDom postCi.type
  let wantsOk :=
    if postAr > preAr then
      match retDom? with
      | some rd => rd.getAppFn.isConstOf `Except && rd.getAppNumArgs == 2
      | none => false
    else false
  let conjs := flattenAnd (peelExists sval)
  let mut pres : Array (Array Expr) := #[]
  let mut posts : Array (Array Expr) := #[]
  for c in conjs do
    let fn := c.getAppFn; let args := c.getAppArgs
    if isConst0 fn preN && args.size == preAr then pres := pres.push args
    else if isConst0 fn postN && args.size == postAr && postAr >= preAr then posts := posts.push args
  let mut matched := false
  let mut matchedOk := false
  for pa in pres do
    for qa in posts do
      if (List.range preAr).all (fun k => Expr.eqv pa[k]! qa[k]!) then
        matched := true
        if !wantsOk then
          matchedOk := true
        else
          let rv := qa[postAr - 1]!
          if rv.getAppFn.isConstOf `Except.ok && rv.getAppNumArgs == 3 then
            matchedOk := true
  if !matched then
    throw s!"Contracts.{sym}.satisfiable does not positively assert both {preN} and {postN} on matching inputs"
  if !matchedOk then
    throw s!"Contracts.{sym}.satisfiable returns Except and lacks a matched positive Except.ok witness"

private def directDeps (ci : ConstantInfo) : NameSet :=
  let base := ci.type.getUsedConstantsAsSet
  match ci with
  | .defnInfo i => base.union i.value.getUsedConstantsAsSet
  | .opaqueInfo i => base.union i.value.getUsedConstantsAsSet
  | .inductInfo i => i.ctors.foldl (fun s c => s.insert c) (i.all.foldl (fun s m => s.insert m) base)
  | .ctorInfo i => base.insert i.induct
  | .recInfo i => i.rules.foldl (fun s r => s.union r.rhs.getUsedConstantsAsSet) (i.all.foldl (fun s m => s.insert m) base)
  | .thmInfo _ | .axiomInfo _ | .quotInfo _ => base

private def bfs (env : Kernel.Environment) (roots : Array Name) : Std.HashSet Name := Id.run do
  let mut vis : Std.HashSet Name := {}
  let mut stk := roots
  while !stk.isEmpty do
    let cur := stk.back!; stk := stk.pop
    if vis.contains cur then continue
    vis := vis.insert cur
    if let some ci := env.find? cur then
      for d in directDeps ci do
        if !vis.contains d then stk := stk.push d
  return vis

private def checkGenericSat (env : Kernel.Environment) (initEnv : Environment) (specPrefs : Array Name) (pn sp : Name) (sval : Expr) : IO Unit := do
  if sval == .const `True [] then
    throw (IO.userError s!"satisfiable Prop {sp} for {pn} is trivially True")
  let pReach := bfs env #[pn]
  let pHasSpec := pReach.any fun n => n != pn && specPrefs.any (·.isPrefixOf n)
  let bannedHeads : List Name := [`True, `False, `Or, `Not, `Iff, `And, `Exists]
  let conjs := flattenAnd (peelExists sval)
  let ok := conjs.any fun c =>
    let fn := c.getAppFn; let args := c.getAppArgs
    match fn with
    | .const hn _ =>
      if bannedHeads.contains hn then false
      else
        let used? : Option NameSet :=
          if hn == `Eq || hn == `Ne then
            if args.size == 3 && !Expr.eqv args[1]! args[2]! then
              some (args[1]!.getUsedConstantsAsSet.union args[2]!.getUsedConstantsAsSet)
            else none
          else if hn == `HEq then
            if args.size == 4 && !Expr.eqv args[1]! args[3]! then
              some (args[1]!.getUsedConstantsAsSet.union args[3]!.getUsedConstantsAsSet)
            else none
          else some c.getUsedConstantsAsSet
        match used? with
        | none => false
        | some used =>
          used.any fun d =>
            d != pn && pReach.contains d && !initEnv.contains d &&
            (!pHasSpec || specPrefs.any (·.isPrefixOf d))
    | _ => false
  if !ok then
    throw (IO.userError s!"satisfiable Prop {sp} has no substantive, strictly positive, non-reflexive witness sharing a domain/spec constant with {pn}")

private def checkHeadline (env : Kernel.Environment) (propN thmN : Name) : IO Expr := do
  let some (.defnInfo pi) := env.find? propN | throw (IO.userError s!"missing/non-def headline Prop {propN}")
  if !pi.levelParams.isEmpty then throw (IO.userError s!"headline {propN} has universe params")
  if pi.type != .sort .zero then throw (IO.userError s!"headline {propN} does not have type Prop")
  let some (.thmInfo ti) := env.find? thmN | throw (IO.userError s!"missing/non-thm headline proof {thmN}")
  if !ti.levelParams.isEmpty then throw (IO.userError s!"headline proof {thmN} has universe params")
  if ti.type != .const propN [] then
    throw (IO.userError s!"headline proof {thmN} type is {ti.type}, expected {propN}")
  pure pi.value

private def parseHeadlineSpec (s : String) : IO (Name × Name × Option (Name × Name)) := do
  match s.splitOn ":" with
  | [p, t] =>
    if p.isEmpty || t.isEmpty then throw (IO.userError s!"bad headline '{s}'")
    pure (dottedName p, dottedName t, none)
  | [p, t, sp, st] =>
    if p.isEmpty || t.isEmpty || sp.isEmpty || st.isEmpty then throw (IO.userError s!"bad headline '{s}'")
    pure (dottedName p, dottedName t, some (dottedName sp, dottedName st))
  | _ => throw (IO.userError s!"bad headline '{s}'")

def main (args : List String) : IO Unit := do
  let path :: rest := args | throw (IO.userError
    "usage: CheckExport <file.ndjson> [--no-axioms] [--allow-axiom NAME] [--anchor-module MOD] [--strict-anchor] [--allow-unanchored-prefix P] [--spec-prefix P] [--contract-prefix P] [--forbid-prefix P] [--require-sat] [--expect-contracts M] [--headline SPEC] [--headlines-file PATH]")
  let mut allowed : List Name := [`propext, `Quot.sound, `Classical.choice]
  let mut customAx := false
  let mut anchorMods : Array Name := #[`Init]
  let mut strictNs := false
  let mut unanchoredPrefs : Array Name := #[]
  let mut specPrefs : Array Name := #[`Specs]
  let mut customSpec := false
  let mut contractPrefs : Array Name := #[`Contracts]
  let mut customContract := false
  let mut reqSat := false
  let mut expectContracts : Option Nat := none
  let mut forbidPrefs : Array Name := #[`proofs, `Proofs, `lib, `test, `Lean]
  let mut headlines : Array (Name × Name × Option (Name × Name)) := #[]
  let mut it := rest
  while !it.isEmpty do
    match it with
    | "--no-axioms" :: tl => allowed := []; customAx := true; it := tl
    | "--allow-axiom" :: nm :: tl =>
        if nm.contains '=' then
          throw (IO.userError s!"--allow-axiom '{nm}': pass NAME and pin its exact type/levelParams via --anchor-module MOD")
        if !customAx then allowed := []; customAx := true
        let n := dottedName nm
        if isNeverAllowedAxiom n then throw (IO.userError s!"cannot allow forbidden axiom {n}")
        allowed := n :: allowed; it := tl
    | "--anchor-module" :: m :: tl =>
        anchorMods := anchorMods.push (dottedName m); it := tl
    | "--strict-anchor" :: tl =>
        strictNs := true; it := tl
    | "--allow-unanchored-prefix" :: p :: tl =>
        unanchoredPrefs := unanchoredPrefs.push (dottedName p); it := tl
    | "--spec-prefix" :: p :: tl =>
        if !customSpec then specPrefs := #[]; customSpec := true
        specPrefs := specPrefs.push (dottedName p); it := tl
    | "--contract-prefix" :: p :: tl =>
        if !customContract then contractPrefs := #[]; customContract := true
        contractPrefs := contractPrefs.push (dottedName p); it := tl
    | "--require-sat" :: tl => reqSat := true; it := tl
    | "--expect-contracts" :: s :: tl =>
        let some n := s.toNat? | throw (IO.userError s!"bad --expect-contracts {s}")
        expectContracts := some n; it := tl
    | "--forbid-prefix" :: p :: tl => forbidPrefs := forbidPrefs.push (dottedName p); it := tl
    | "--headline" :: s :: tl => headlines := headlines.push (← parseHeadlineSpec s); it := tl
    | "--headlines-file" :: fp :: tl =>
        let txt ← IO.FS.readFile fp
        for raw in txt.splitOn "\n" do
          let ln := raw.trimAscii.toString
          if ln.isEmpty || ln.startsWith "#" then continue
          headlines := headlines.push (← parseHeadlineSpec ln)
        it := tl
    | x :: _ => throw (IO.userError s!"unknown arg: {x}")
    | [] => break

  initSearchPath (← findSysroot)
  let initEnv ← importModules #[{ module := `Init }] {} (trustLevel := 0)
  let refEnv ← if anchorMods.size == 1 then pure initEnv
    else importModules (anchorMods.map fun m => { module := m }) {} (trustLevel := 0)

  for ax in allowed do
    let src := if isStdAxiom ax then initEnv else refEnv
    match src.find? ax with
    | some (.axiomInfo _) => pure ()
    | _ =>
      throw (IO.userError s!"--allow-axiom `{ax}` is not anchored as an axiom in reference .olean (pass --anchor-module MOD to pin its exact type and levelParams)")

  let mut env : Kernel.Environment := (← mkEmptyEnvironment (trustLevel := 0)).toKernelEnv
  let mut names : Array Name := #[.anonymous]
  let mut levels : Array Level := #[.zero]
  let mut exprs : Array Expr := #[]
  let mut order : Array Name := #[]
  let mut decls : Nat := 0
  let mut anchored : Nat := 0
  let mut axioms : Array Name := #[]
  let mut quotDone := false
  let mut sawMeta := false
  let mut lineNo : Nat := 0

  let checkAnchor (nm : Name) (ok : ConstantInfo → Bool) : IO Bool := do
    match refEnv.find? nm with
    | some ci =>
      if !(ok ci) then
        throw (IO.userError s!"ANCHOR MISMATCH: exported `{nm}` disagrees with reference .olean")
      pure true
    | none =>
      if strictNs && !(unanchoredPrefs.any (·.isPrefixOf nm)) then
        throw (IO.userError s!"UNANCHORED declaration `{nm}` outside allowed bundle namespaces")
      pure false

  let h ← IO.FS.Handle.mk path .read
  repeat do
    let line ← h.getLine
    if line.isEmpty then break
    lineNo := lineNo + 1
    let trimmed := line.trimAscii.toString
    if trimmed.isEmpty then throw (IO.userError s!"line {lineNo}: blank line in NDJSON")
    let j ← match Json.parse trimmed with
      | .ok v => pure v
      | .error e => throw (IO.userError s!"line {lineNo}: JSON error: {e}")
    if let .ok mo := j.getObjVal? "meta" then
      if sawMeta || lineNo != 1 then throw (IO.userError s!"line {lineNo}: unexpected `meta` line")
      checkOnlyKeys j ["meta"] lineNo
      let fmt ← getObj mo "format"
      let fv ← getStr fmt "version"
      if fv != "3.1.0" && fv != "3.0.0" then
        throw (IO.userError s!"line {lineNo}: unsupported format version '{fv}'")
      sawMeta := true
      continue
    if !sawMeta then throw (IO.userError s!"line {lineNo}: missing initial `meta` header")
    if let .ok idxJ := j.getObjVal? "in" then
      let .ok idx := idxJ.getNat? | throw (IO.userError s!"line {lineNo}: bad in")
      if idx != names.size then throw (IO.userError s!"line {lineNo}: non-seq in {idx}")
      if let .ok so := j.getObjVal? "str" then
        checkOnlyKeys j ["in", "str"] lineNo
        names := names.push (.str (← getAt names (← getNat so "pre") "name" lineNo) (← getStr so "str"))
      else if let .ok no := j.getObjVal? "num" then
        checkOnlyKeys j ["in", "num"] lineNo
        names := names.push (.num (← getAt names (← getNat no "pre") "name" lineNo) (← getNat no "i"))
      else throw (IO.userError s!"line {lineNo}: bad name")
    else if let .ok idxJ := j.getObjVal? "il" then
      let .ok idx := idxJ.getNat? | throw (IO.userError s!"line {lineNo}: bad il")
      if idx != levels.size then throw (IO.userError s!"line {lineNo}: non-seq il {idx}")
      if (j.getObjVal? "succ").isOk then
        checkOnlyKeys j ["il", "succ"] lineNo
        levels := levels.push (.succ (← getAt levels (← getNat j "succ") "level" lineNo))
      else if (j.getObjVal? "max").isOk then
        checkOnlyKeys j ["il", "max"] lineNo
        let a ← getNatArr j "max"
        if a.size != 2 then throw (IO.userError s!"line {lineNo}: max expects 2 args")
        levels := levels.push (.max (← getAt levels a[0]! "level" lineNo) (← getAt levels a[1]! "level" lineNo))
      else if (j.getObjVal? "imax").isOk then
        checkOnlyKeys j ["il", "imax"] lineNo
        let a ← getNatArr j "imax"
        if a.size != 2 then throw (IO.userError s!"line {lineNo}: imax expects 2 args")
        levels := levels.push (.imax (← getAt levels a[0]! "level" lineNo) (← getAt levels a[1]! "level" lineNo))
      else if (j.getObjVal? "param").isOk then
        checkOnlyKeys j ["il", "param"] lineNo
        levels := levels.push (.param (← getAt names (← getNat j "param") "name" lineNo))
      else throw (IO.userError s!"line {lineNo}: bad level")
    else if let .ok idxJ := j.getObjVal? "ie" then
      let .ok idx := idxJ.getNat? | throw (IO.userError s!"line {lineNo}: bad ie")
      if idx != exprs.size then throw (IO.userError s!"line {lineNo}: non-seq ie {idx}")
      let e : Expr ←
        if (j.getObjVal? "bvar").isOk then checkOnlyKeys j ["ie", "bvar"] lineNo; pure (.bvar (← getNat j "bvar"))
        else if (j.getObjVal? "sort").isOk then checkOnlyKeys j ["ie", "sort"] lineNo; pure (.sort (← getAt levels (← getNat j "sort") "level" lineNo))
        else if let .ok co := j.getObjVal? "const" then
          checkOnlyKeys j ["ie", "const"] lineNo
          pure (.const (← getAt names (← getNat co "name") "name" lineNo) (← getAtList levels (← getNatArr co "us") "level" lineNo))
        else if let .ok ao := j.getObjVal? "app" then
          checkOnlyKeys j ["ie", "app"] lineNo
          pure (.app (← getAt exprs (← getNat ao "fn") "expr" lineNo) (← getAt exprs (← getNat ao "arg") "expr" lineNo))
        else if let .ok lo := j.getObjVal? "lam" then
          checkOnlyKeys j ["ie", "lam"] lineNo
          pure (.lam (← getAt names (← getNat lo "name") "name" lineNo) (← getAt exprs (← getNat lo "type") "expr" lineNo) (← getAt exprs (← getNat lo "body") "expr" lineNo) (← parseBI (← getStr lo "binderInfo")))
        else if let .ok po := j.getObjVal? "forallE" then
          checkOnlyKeys j ["ie", "forallE"] lineNo
          pure (.forallE (← getAt names (← getNat po "name") "name" lineNo) (← getAt exprs (← getNat po "type") "expr" lineNo) (← getAt exprs (← getNat po "body") "expr" lineNo) (← parseBI (← getStr po "binderInfo")))
        else if let .ok lo := j.getObjVal? "letE" then
          checkOnlyKeys j ["ie", "letE"] lineNo
          let nd ← match lo.getObjVal? "nondep" with
            | .ok v => match v.getBool? with | .ok b => pure b | .error e => throw (IO.userError e)
            | .error _ => pure false
          pure (.letE (← getAt names (← getNat lo "name") "name" lineNo) (← getAt exprs (← getNat lo "type") "expr" lineNo) (← getAt exprs (← getNat lo "value") "expr" lineNo) (← getAt exprs (← getNat lo "body") "expr" lineNo) nd)
        else if let .ok po := j.getObjVal? "proj" then
          checkOnlyKeys j ["ie", "proj"] lineNo
          pure (.proj (← getAt names (← getNat po "typeName") "name" lineNo) (← getNat po "idx") (← getAt exprs (← getNat po "struct") "expr" lineNo))
        else if (j.getObjVal? "natVal").isOk then
          checkOnlyKeys j ["ie", "natVal"] lineNo
          let s ← getStr j "natVal"
          let some n := s.toNat? | throw (IO.userError s!"line {lineNo}: bad natVal")
          pure (.lit (.natVal n))
        else if (j.getObjVal? "strVal").isOk then
          checkOnlyKeys j ["ie", "strVal"] lineNo
          pure (.lit (.strVal (← getStr j "strVal")))
        else throw (IO.userError s!"line {lineNo}: bad expr")
      exprs := exprs.push e
    else if let .ok ao := j.getObjVal? "axiom" then
      checkOnlyKeys j ["axiom"] lineNo
      let nm ← getAt names (← getNat ao "name") "name" lineNo
      let lps ← getAtList names (← getNatArr ao "levelParams") "name" lineNo
      let ty ← getAt exprs (← getNat ao "type") "expr" lineNo
      if (← getBool ao "isUnsafe") then throw (IO.userError s!"unsafe axiom {nm}")
      if isNeverAllowedAxiom nm then throw (IO.userError s!"forbidden axiom {nm}")
      if !allowed.contains nm then throw (IO.userError s!"disallowed axiom {nm}")
      let axOk (ci : ConstantInfo) : Bool := match ci with
        | .axiomInfo i => lps == i.levelParams && exprEqModMeta ty i.type
        | _ => false
      if isStdAxiom nm then
        match initEnv.find? nm with
        | some ci => if !axOk ci then throw (IO.userError s!"ANCHOR MISMATCH: standard axiom `{nm}` disagrees with Init")
        | none => throw (IO.userError s!"standard axiom {nm} missing from reference Init environment")
      let hit ← checkAnchor nm axOk
      if !hit then
        throw (IO.userError s!"UNANCHORED axiom `{nm}`: must match reference .olean via --anchor-module")
      anchored := anchored + 1
      env ← addChecked env (.axiomDecl { name := nm, levelParams := lps, type := ty, isUnsafe := false }) nm.toString
      axioms := axioms.push nm; order := order.push nm; decls := decls + 1
    else if let .ok do_ := j.getObjVal? "def" then
      checkOnlyKeys j ["def"] lineNo
      let nm ← getAt names (← getNat do_ "name") "name" lineNo
      let lps ← getAtList names (← getNatArr do_ "levelParams") "name" lineNo
      let ty ← getAt exprs (← getNat do_ "type") "expr" lineNo
      let val ← getAt exprs (← getNat do_ "value") "expr" lineNo
      let hints ← parseHints (← getObj do_ "hints")
      let safety ← getStr do_ "safety"
      if safety != "safe" then throw (IO.userError s!"non-safe def {nm}: {safety}")
      if (← checkAnchor nm fun ci => match ci with
          | .defnInfo i => lps == i.levelParams && exprEqModMeta ty i.type && exprEqModMeta val i.value
          | _ => false) then anchored := anchored + 1
      env ← addChecked env (.defnDecl { name := nm, levelParams := lps, type := ty, value := val, hints, safety := .safe }) nm.toString
      order := order.push nm; decls := decls + 1
    else if let .ok to_ := j.getObjVal? "thm" then
      checkOnlyKeys j ["thm"] lineNo
      let nm ← getAt names (← getNat to_ "name") "name" lineNo
      let lps ← getAtList names (← getNatArr to_ "levelParams") "name" lineNo
      let ty ← getAt exprs (← getNat to_ "type") "expr" lineNo
      let val ← getAt exprs (← getNat to_ "value") "expr" lineNo
      if (← checkAnchor nm fun ci => match ci with
          | .thmInfo i => lps == i.levelParams && exprEqModMeta ty i.type
          | _ => false) then anchored := anchored + 1
      env ← addChecked env (.thmDecl { name := nm, levelParams := lps, type := ty, value := val }) nm.toString
      order := order.push nm; decls := decls + 1
    else if let .ok oo := j.getObjVal? "opaque" then
      checkOnlyKeys j ["opaque"] lineNo
      let nm ← getAt names (← getNat oo "name") "name" lineNo
      let lps ← getAtList names (← getNatArr oo "levelParams") "name" lineNo
      let ty ← getAt exprs (← getNat oo "type") "expr" lineNo
      let val ← getAt exprs (← getNat oo "value") "expr" lineNo
      if (← getBool oo "isUnsafe") then throw (IO.userError s!"unsafe opaque {nm}")
      if (← checkAnchor nm fun ci => match ci with
          | .opaqueInfo i => lps == i.levelParams && exprEqModMeta ty i.type
          | _ => false) then anchored := anchored + 1
      env ← addChecked env (.opaqueDecl { name := nm, levelParams := lps, type := ty, value := val, isUnsafe := false }) nm.toString
      order := order.push nm; decls := decls + 1
    else if let .ok qo := j.getObjVal? "quot" then
      checkOnlyKeys j ["quot"] lineNo
      let qn ← getAt names (← getNat qo "name") "name" lineNo
      if qn != `Quot && qn != `Quot.mk && qn != `Quot.lift && qn != `Quot.ind then
        throw (IO.userError s!"line {lineNo}: unexpected quot name {qn}")
      if !quotDone then
        env ← addChecked env .quotDecl "Quot"
        quotDone := true; decls := decls + 1
    else if let .ok io := j.getObjVal? "inductive" then
      checkOnlyKeys j ["inductive"] lineNo
      let .ok ts := (← getObj io "types").getArr? | throw (IO.userError "bad types")
      if ts.isEmpty then throw (IO.userError s!"line {lineNo}: empty inductive")
      let .ok cs := (← getObj io "ctors").getArr? | throw (IO.userError "bad ctors")
      let mut cmap : NameMap Expr := {}
      for c in cs do
        if (← getBool c "isUnsafe") then throw (IO.userError "unsafe ctor")
        let cn ← getAt names (← getNat c "name") "name" lineNo
        if cmap.contains cn then throw (IO.userError s!"line {lineNo}: duplicate ctor {cn}")
        cmap := cmap.insert cn (← getAt exprs (← getNat c "type") "expr" lineNo)
      let lps ← getAtList names (← getNatArr ts[0]! "levelParams") "name" lineNo
      let np ← getNat ts[0]! "numParams"
      let mut itypes : List InductiveType := []
      let mut totalCtors : Nat := 0
      for t in ts do
        if (← getBool t "isUnsafe") then throw (IO.userError "unsafe inductive")
        let tlps ← getAtList names (← getNatArr t "levelParams") "name" lineNo
        let tnp ← getNat t "numParams"
        let tni ← getNat t "numIndices"
        if tlps != lps || tnp != np then
          throw (IO.userError s!"line {lineNo}: inconsistent mutual inductive levelParams/numParams")
        let tn ← getAt names (← getNat t "name") "name" lineNo
        let tty ← getAt exprs (← getNat t "type") "expr" lineNo
        let cns ← getAtList names (← getNatArr t "ctors") "name" lineNo
        let mut ctors : List Constructor := []
        for cn in cns do
          let some cty := cmap.find? cn | throw (IO.userError s!"line {lineNo}: missing ctor {cn}")
          ctors := ctors ++ [{ name := cn, type := cty }]
          totalCtors := totalCtors + 1
        if (← checkAnchor tn fun ci => match ci with
            | .inductInfo i =>
              tlps == i.levelParams && tnp == i.numParams && tni == i.numIndices &&
              exprEqModMeta tty i.type && cns == i.ctors &&
              ctors.all fun ct => match refEnv.find? ct.name with
                | some (.ctorInfo cci) => exprEqModMeta ct.type cci.type
                | _ => false
            | _ => false) then anchored := anchored + 1
        itypes := itypes ++ [{ name := tn, type := tty, ctors }]
        order := order.push tn
      if totalCtors != cs.size then
        throw (IO.userError s!"line {lineNo}: unreferenced constructor(s) in inductive block")
      env ← addChecked env (.inductDecl lps np itypes false) itypes.head!.name.toString
      decls := decls + 1
    else
      throw (IO.userError s!"line {lineNo}: unknown record")

  if decls == 0 then
    throw (IO.userError "empty NDJSON bundle (0 declarations)")

  let mut hlRoots : Array Name := #[]
  let mut auditErrs : Array String := #[]
  for (pn, tn, sat?) in headlines do
    let _ ← checkHeadline env pn tn
    hlRoots := hlRoots.push pn
    if let some (sp, st) := sat? then
      let sval ← checkHeadline env sp st
      hlRoots := hlRoots.push sp
      let sym? := (matchBracketName "Contracts" "bir_valid" pn).orElse
        (fun _ => matchBracketName "Contracts" "verified" pn)
      let mut checkedSpec := false
      if let some sym := sym? then
        let hasPre := (env.find? (mkBracketName "Specs" sym "pre")).isSome
        let hasPost := (env.find? (mkBracketName "Specs" sym "post")).isSome
        if hasPre || hasPost then
          if let .error msg := checkSatShape env sym sval then
            auditErrs := auditErrs.push msg
          checkedSpec := true
      if !checkedSpec then
        checkGenericSat env initEnv specPrefs pn sp sval

  let specRoots := order.filter fun n => specPrefs.any (·.isPrefixOf n)
  let stmtRoots := (order.filter fun n => specPrefs.any (·.isPrefixOf n) || contractPrefs.any (·.isPrefixOf n)) ++ hlRoots
  for n in bfs env specRoots do
    if let some (.axiomInfo _) := env.find? n then
      throw (IO.userError s!"BOUNDARY: spec prefix transitively reaches axiom {n}")
  for n in bfs env stmtRoots do
    if forbidPrefs.any (·.isPrefixOf n) then
      throw (IO.userError s!"BOUNDARY: statement/headline transitively reaches forbidden {n}")
    match env.find? n with
    | some (.opaqueInfo _) => throw (IO.userError s!"BOUNDARY: statement/headline transitively reaches opaque {n}")
    | some (.axiomInfo _) =>
      if !allowed.contains n || isNeverAllowedAxiom n then
        throw (IO.userError s!"BOUNDARY: statement/headline transitively reaches disallowed axiom {n}")
    | _ => pure ()

  let mut contractCnt := 0
  let mut satCnt := 0
  if reqSat || expectContracts.isSome then
    for nm in order do
      if let some sym := matchBracketName "Specs" "pre" nm then
        let postN := mkBracketName "Specs" sym "post"
        if (env.find? postN).isNone then
          auditErrs := auditErrs.push s!"BOUNDARY: orphan {nm} without {postN}"
      if let some sym := matchBracketName "Specs" "post" nm then
        contractCnt := contractCnt + 1
        let preN := mkBracketName "Specs" sym "pre"
        if (env.find? preN).isNone then
          auditErrs := auditErrs.push s!"BOUNDARY: orphan {nm} without {preN}"
        let sp := mkBracketName "Contracts" sym "satisfiable"
        let st := mkBracketName "Proofs" sym "satisfiable"
        if (env.find? sp).isSome || (env.find? st).isSome || reqSat then
          let sval ← checkHeadline env sp st
          match checkSatShape env sym sval with
          | .ok () => satCnt := satCnt + 1
          | .error msg => auditErrs := auditErrs.push msg
    if let some ec := expectContracts then
      if contractCnt != ec then
        auditErrs := auditErrs.push s!"BOUNDARY: expected {ec} Specs.*.post contracts, found {contractCnt}"

  if !auditErrs.isEmpty then
    throw (IO.userError ("\n".intercalate (auditErrs.toList.eraseDups)))

  IO.println s!"LEAN_KERNEL_OK lines={lineNo} decls={decls} anchored={anchored} contracts={contractCnt} sat={satCnt} headlines={headlines.size} axioms={axioms.toList}"