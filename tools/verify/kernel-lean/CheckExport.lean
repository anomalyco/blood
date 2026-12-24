import Lean

/-!
Independent Lean 4 C++ kernel rechecker for `lean4export` v3.1.0 NDJSON files
(including files emitted by `blood-check-proof --export-lean`).

Creates a brand-new empty `Lean.Environment` (`mkEmptyEnvironment`, trustLevel = 0)
and replays every declaration through `Environment.addDecl` (Lean's own C++ kernel),
ignoring exported `quot` types and exported `inductive` recursors/flags so Lean
re-derives them from scratch.
-/

open Lean

private def getObj (j : Json) (k : String) : IO Json :=
  match j.getObjVal? k with
  | .ok v => pure v
  | .error e => throw (IO.userError s!"missing key '{k}': {e}")

private def getNat (j : Json) (k : String) : IO Nat := do
  let v ← getObj j k
  match v.getNat? with
  | .ok n => pure n
  | .error e => throw (IO.userError s!"key '{k}' not nat: {e}")

private def getBool (j : Json) (k : String) : IO Bool := do
  let v ← getObj j k
  match v.getBool? with
  | .ok b => pure b
  | .error e => throw (IO.userError s!"key '{k}' not bool: {e}")

private def getStr (j : Json) (k : String) : IO String := do
  let v ← getObj j k
  match v.getStr? with
  | .ok s => pure s
  | .error e => throw (IO.userError s!"key '{k}' not str: {e}")

private def getNatArr (j : Json) (k : String) : IO (Array Nat) := do
  let v ← getObj j k
  match v.getArr? with
  | .ok a => a.mapM fun x => match x.getNat? with
      | .ok n => pure n
      | .error e => throw (IO.userError s!"array elem not nat: {e}")
  | .error e => throw (IO.userError s!"key '{k}' not array: {e}")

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
  | .obj _ => do
      let h ← getNat j "regular"
      pure (.regular h.toUInt32)
  | _ => throw (IO.userError s!"bad hints: {j}")

private def addChecked (env : Kernel.Environment) (d : Declaration) (label : String) : IO Kernel.Environment :=
  match env.addDecl {} d with
  | .ok env' => pure env'
  | .error ex => do
      let msg ← (ex.toMessageData {}).toString
      throw (IO.userError s!"Lean kernel REJECTED {label}: {msg}")

def main (args : List String) : IO Unit := do
  let path :: rest := args | throw (IO.userError "usage: CheckExport <file.ndjson> [--allow-axiom NAME]...")
  let mut allowed : List String := ["propext", "Quot.sound", "Classical.choice"]
  let mut custom := false
  let mut it := rest
  while !it.isEmpty do
    match it with
    | "--no-axioms" :: tl => allowed := []; custom := true; it := tl
    | "--allow-axiom" :: nm :: tl =>
        if !custom then allowed := []; custom := true
        allowed := nm :: allowed; it := tl
    | x :: _ => throw (IO.userError s!"unknown arg: {x}")
    | [] => break

  let mut env : Kernel.Environment := (← mkEmptyEnvironment (trustLevel := 0)).toKernelEnv
  let mut names : Array Name := #[.anonymous]
  let mut levels : Array Level := #[.zero]
  let mut exprs : Array Expr := #[]
  let mut decls : Nat := 0
  let mut axioms : Array String := #[]
  let mut quotDone := false
  let mut lineNo : Nat := 0

  let h ← IO.FS.Handle.mk path .read
  repeat do
    let line ← h.getLine
    if line.isEmpty then break
    lineNo := lineNo + 1
    let trimmed := line.trimAscii.toString
    if trimmed.isEmpty then continue
    let j ← match Json.parse trimmed with
      | .ok v => pure v
      | .error e => throw (IO.userError s!"line {lineNo}: JSON error: {e}")
    if (j.getObjVal? "meta").isOk then
      continue
    else if let .ok idxJ := j.getObjVal? "in" then
      let .ok idx := idxJ.getNat? | throw (IO.userError s!"line {lineNo}: bad in")
      if idx != names.size then throw (IO.userError s!"line {lineNo}: non-seq in {idx}")
      if let .ok so := j.getObjVal? "str" then
        let pre := names[← getNat so "pre"]!
        let s ← getStr so "str"
        names := names.push (.str pre s)
      else if let .ok no := j.getObjVal? "num" then
        let pre := names[← getNat no "pre"]!
        let i ← getNat no "i"
        names := names.push (.num pre i)
      else throw (IO.userError s!"line {lineNo}: bad name")
    else if let .ok idxJ := j.getObjVal? "il" then
      let .ok idx := idxJ.getNat? | throw (IO.userError s!"line {lineNo}: bad il")
      if idx != levels.size then throw (IO.userError s!"line {lineNo}: non-seq il {idx}")
      if (j.getObjVal? "succ").isOk then
        levels := levels.push (.succ levels[← getNat j "succ"]!)
      else if (j.getObjVal? "max").isOk then
        let a ← getNatArr j "max"
        levels := levels.push (.max levels[a[0]!]! levels[a[1]!]!)
      else if (j.getObjVal? "imax").isOk then
        let a ← getNatArr j "imax"
        levels := levels.push (.imax levels[a[0]!]! levels[a[1]!]!)
      else if (j.getObjVal? "param").isOk then
        levels := levels.push (.param names[← getNat j "param"]!)
      else throw (IO.userError s!"line {lineNo}: bad level")
    else if let .ok idxJ := j.getObjVal? "ie" then
      let .ok idx := idxJ.getNat? | throw (IO.userError s!"line {lineNo}: bad ie")
      if idx != exprs.size then throw (IO.userError s!"line {lineNo}: non-seq ie {idx}")
      let e : Expr ←
        if (j.getObjVal? "bvar").isOk then pure (.bvar (← getNat j "bvar"))
        else if (j.getObjVal? "sort").isOk then pure (.sort levels[← getNat j "sort"]!)
        else if let .ok co := j.getObjVal? "const" then
          let nm := names[← getNat co "name"]!
          let us := (← getNatArr co "us").toList.map (fun i => levels[i]!)
          pure (.const nm us)
        else if let .ok ao := j.getObjVal? "app" then
          pure (.app exprs[← getNat ao "fn"]! exprs[← getNat ao "arg"]!)
        else if let .ok lo := j.getObjVal? "lam" then
          pure (.lam names[← getNat lo "name"]! exprs[← getNat lo "type"]! exprs[← getNat lo "body"]! (← parseBI (← getStr lo "binderInfo")))
        else if let .ok po := j.getObjVal? "forallE" then
          pure (.forallE names[← getNat po "name"]! exprs[← getNat po "type"]! exprs[← getNat po "body"]! (← parseBI (← getStr po "binderInfo")))
        else if let .ok lo := j.getObjVal? "letE" then
          pure (.letE names[← getNat lo "name"]! exprs[← getNat lo "type"]! exprs[← getNat lo "value"]! exprs[← getNat lo "body"]! false)
        else if let .ok po := j.getObjVal? "proj" then
          pure (.proj names[← getNat po "typeName"]! (← getNat po "idx") exprs[← getNat po "struct"]!)
        else if (j.getObjVal? "natVal").isOk then
          let s ← getStr j "natVal"
          let some n := s.toNat? | throw (IO.userError s!"line {lineNo}: bad natVal")
          pure (.lit (.natVal n))
        else if (j.getObjVal? "strVal").isOk then
          pure (.lit (.strVal (← getStr j "strVal")))
        else throw (IO.userError s!"line {lineNo}: bad expr")
      exprs := exprs.push e
    else if let .ok ao := j.getObjVal? "axiom" then
      let nm := names[← getNat ao "name"]!
      let lps := (← getNatArr ao "levelParams").toList.map (fun i => names[i]!)
      let ty := exprs[← getNat ao "type"]!
      let isU ← getBool ao "isUnsafe"
      if isU then throw (IO.userError s!"unsafe axiom {nm}")
      if !allowed.contains nm.toString then throw (IO.userError s!"disallowed axiom {nm}")
      env ← addChecked env (.axiomDecl { name := nm, levelParams := lps, type := ty, isUnsafe := false }) nm.toString
      axioms := axioms.push nm.toString
      decls := decls + 1
    else if let .ok do_ := j.getObjVal? "def" then
      let nm := names[← getNat do_ "name"]!
      let lps := (← getNatArr do_ "levelParams").toList.map (fun i => names[i]!)
      let ty := exprs[← getNat do_ "type"]!
      let val := exprs[← getNat do_ "value"]!
      let hints ← parseHints (← getObj do_ "hints")
      let safety ← getStr do_ "safety"
      if safety != "safe" then throw (IO.userError s!"non-safe def {nm}: {safety}")
      env ← addChecked env (.defnDecl { name := nm, levelParams := lps, type := ty, value := val, hints, safety := .safe }) nm.toString
      decls := decls + 1
    else if let .ok to_ := j.getObjVal? "thm" then
      let nm := names[← getNat to_ "name"]!
      let lps := (← getNatArr to_ "levelParams").toList.map (fun i => names[i]!)
      let ty := exprs[← getNat to_ "type"]!
      let val := exprs[← getNat to_ "value"]!
      env ← addChecked env (.thmDecl { name := nm, levelParams := lps, type := ty, value := val }) nm.toString
      decls := decls + 1
    else if let .ok oo := j.getObjVal? "opaque" then
      let nm := names[← getNat oo "name"]!
      let lps := (← getNatArr oo "levelParams").toList.map (fun i => names[i]!)
      let ty := exprs[← getNat oo "type"]!
      let val := exprs[← getNat oo "value"]!
      if (← getBool oo "isUnsafe") then throw (IO.userError s!"unsafe opaque {nm}")
      env ← addChecked env (.opaqueDecl { name := nm, levelParams := lps, type := ty, value := val, isUnsafe := false }) nm.toString
      decls := decls + 1
    else if (j.getObjVal? "quot").isOk then
      if !quotDone then
        env ← addChecked env .quotDecl "Quot"
        quotDone := true
        decls := decls + 1
    else if let .ok io := j.getObjVal? "inductive" then
      let .ok ts := (← getObj io "types").getArr? | throw (IO.userError "bad types")
      let .ok cs := (← getObj io "ctors").getArr? | throw (IO.userError "bad ctors")
      let mut cmap : NameMap Expr := {}
      for c in cs do
        if (← getBool c "isUnsafe") then throw (IO.userError "unsafe ctor")
        cmap := cmap.insert names[← getNat c "name"]! exprs[← getNat c "type"]!
      let lps := (← getNatArr ts[0]! "levelParams").toList.map (fun i => names[i]!)
      let np ← getNat ts[0]! "numParams"
      let mut itypes : List InductiveType := []
      for t in ts do
        if (← getBool t "isUnsafe") then throw (IO.userError "unsafe inductive")
        let tn := names[← getNat t "name"]!
        let tty := exprs[← getNat t "type"]!
        let cns := (← getNatArr t "ctors").toList.map (fun i => names[i]!)
        let ctors := cns.map fun cn => ({ name := cn, type := cmap.get! cn } : Constructor)
        itypes := itypes ++ [{ name := tn, type := tty, ctors }]
      env ← addChecked env (.inductDecl lps np itypes false) itypes.head!.name.toString
      decls := decls + 1
    else
      throw (IO.userError s!"line {lineNo}: unknown record")

  IO.println s!"LEAN_KERNEL_OK lines={lineNo} decls={decls} axioms={axioms.toList}"
