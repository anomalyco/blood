//! Read-only, single-shot `TyCtxt` extractor producing deterministic `schema_version: 1` JSON.
//!
//! Never executes codegen, never mutates the filesystem, and never retains a `TyCtxt` after
//! `after_analysis` returns `Compilation::Stop`.

use std::collections::{BTreeMap, BTreeSet, VecDeque};

use rustc_abi::ExternAbi;
use rustc_hir::Safety;
use rustc_hir::def::{DefKind, Res};
use rustc_infer::infer::TyCtxtInferExt;
use rustc_middle::ty::{
    self, BoundVariableKind, ClauseKind, GenericArgKind, GenericArgs, GenericParamDefKind,
    Mutability, RegionKind, Ty, TyCtxt, TyKind, TypeVisitableExt, TypingEnv,
};
use rustc_span::def_id::{CRATE_DEF_ID, CrateNum, DefId};
use rustc_span::sym;
use rustc_trait_selection::infer::InferCtxtExt;
use rustc_trait_selection::traits::{ObligationCause, ObligationCtxt};

use crate::json::{JsonWriter, hex16};

const MAX_MOD_DEPTH: usize = 32;
const MAX_LOAN_DEPTH: usize = 32;
const MAX_TY_DEPTH: usize = 64;
const MAX_ADT_LIFETIMES: usize = 4096;

#[derive(Clone, Debug)]
pub struct CrateRequest {
    pub name: String,
    pub stable_crate_id: Option<u64>,
    pub alias: String,
}

#[derive(Clone, Debug)]
pub struct BuildInfo {
    pub commit: &'static str,
    pub release: &'static str,
    pub host: &'static str,
    pub llvm_version: &'static str,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
struct DefKey {
    stable_crate_id: u64,
    local_hash: u64,
}

fn def_key(tcx: TyCtxt<'_>, did: DefId) -> DefKey {
    let dph = tcx.def_path_hash(did);
    DefKey {
        stable_crate_id: dph.stable_crate_id().as_u64(),
        local_hash: dph.local_hash().as_u64(),
    }
}

pub fn is_valid_ident(s: &str) -> bool {
    let b = s.as_bytes();
    if b.is_empty() || s == "_" || b.len() > 128 {
        return false;
    }
    if !(b[0].is_ascii_alphabetic() || b[0] == b'_') {
        return false;
    }
    b[1..]
        .iter()
        .all(|&c| c.is_ascii_alphanumeric() || c == b'_')
}

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
enum RustRegion {
    Static,
    Param(u32),
    Erased,
    Unsupported(String),
}

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord)]
enum RustTy {
    Unit,
    Never,
    Bool,
    Char,
    Str,
    Int {
        signed: bool,
        bits: u16,
    },
    Isize,
    Usize,
    Float {
        bits: u16,
    },
    Ref {
        region: RustRegion,
        mutable: bool,
        inner: u32,
    },
    Slice {
        elem: u32,
    },
    Array {
        elem: u32,
        len: u64,
    },
    Tuple {
        items: Vec<u32>,
    },
    Adt {
        def: DefKey,
        regions: Vec<RustRegion>,
        args: Vec<u32>,
    },
    Param {
        index: u32,
        name: String,
    },
    DynTrait {
        def: DefKey,
        region: RustRegion,
        send: bool,
        sync: bool,
    },
    DynFn {
        kind: &'static str,
        region: RustRegion,
        params: Vec<u32>,
        ret: u32,
    },
    Unsupported {
        reason: String,
    },
}

#[derive(Default)]
struct TypeArena {
    nodes: Vec<RustTy>,
    index: BTreeMap<RustTy, u32>,
}

impl TypeArena {
    fn intern(&mut self, node: RustTy) -> Result<u32, String> {
        if let Some(&id) = self.index.get(&node) {
            return Ok(id);
        }
        let id = u32::try_from(self.nodes.len())
            .map_err(|_| "type arena exceeded u32::MAX entries".to_string())?;
        self.index.insert(node.clone(), id);
        self.nodes.push(node);
        Ok(id)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
enum LoanClass {
    Unused,
    View,
    Mut,
    Unmodeled,
}

impl LoanClass {
    fn join(&mut self, other: LoanClass) {
        if other > *self {
            *self = other;
        }
    }

    fn as_str(self) -> &'static str {
        match self {
            LoanClass::Unused | LoanClass::View => "view",
            LoanClass::Mut => "mut",
            LoanClass::Unmodeled => "unmodeled",
        }
    }
}

struct CrateRec {
    stable_crate_id: u64,
    name: String,
    alias: Option<String>,
    is_root: bool,
}

struct LifetimeParamRec {
    name: String,
    variance: &'static str,
    loan: &'static str,
}

struct ReprRec {
    is_c: bool,
    is_transparent: bool,
    is_packed: bool,
    is_simd: bool,
    non_exhaustive: bool,
}

struct FieldRec {
    name: String,
    ty: u32,
    is_tuple_field: bool,
}

struct VariantRec {
    name: String,
    fields: Vec<FieldRec>,
    non_exhaustive: bool,
}

struct MarkersRec {
    copy: bool,
    clone: bool,
    needs_drop: bool,
    direct_drop: bool,
    freeze: bool,
    send: bool,
    sync: bool,
}

struct AdtRec {
    def: DefKey,
    kind: &'static str,
    rust_path: String,
    lifetimes: Vec<LifetimeParamRec>,
    outlives: Vec<OutlivesRec>,
    type_params: Vec<String>,
    has_const_params: bool,
    repr: ReprRec,
    is_sized: bool,
    has_private_fields: bool,
    fields: Vec<FieldRec>,
    variants: Vec<VariantRec>,
    markers: Option<MarkersRec>,
}

struct LayoutRec {
    def: DefKey,
    size: u64,
    align: u32,
    field_offsets: Vec<u64>,
}

struct OutlivesRec {
    longer: RustRegion,
    shorter: RustRegion,
}

struct ParamRec {
    name: String,
    ty: u32,
}

struct FnRec {
    def: DefKey,
    rust_path: String,
    owner_adt: Option<DefKey>,
    name: String,
    is_safe: bool,
    is_const: bool,
    is_async: bool,
    is_variadic: bool,
    abi: String,
    lifetimes: Vec<String>,
    outlives: Vec<OutlivesRec>,
    type_params: Vec<String>,
    type_outlives_static: Vec<u32>,
    type_bounds: Vec<TypeBoundRec>,
    has_const_params: bool,
    has_unmodeled_predicates: bool,
    params: Vec<ParamRec>,
    ret: u32,
    self_kind: Option<&'static str>,
}

enum TypeBoundRec {
    Callback {
        param: u32,
        kind: &'static str,
        params: Vec<u32>,
        ret: u32,
    },
    Trait {
        param: u32,
        trait_def: DefKey,
    },
}

struct TraitMethodRec {
    name: String,
    is_safe: bool,
    has_default: bool,
    has_generics: bool,
    has_unmodeled_predicates: bool,
    self_kind: &'static str,
    params: Vec<ParamRec>,
    ret: u32,
}

struct TraitRec {
    def: DefKey,
    rust_path: String,
    is_safe: bool,
    has_generics: bool,
    has_assoc_items: bool,
    has_unmodeled_supertraits: bool,
    requires_send: bool,
    requires_sync: bool,
    requires_debug: bool,
    methods: Vec<TraitMethodRec>,
}

#[derive(Clone)]
struct ExportRec {
    crate_id: u64,
    ns: String,
    name: String,
    kind: &'static str,
    target: DefKey,
    rust_path: String,
}

#[derive(Clone)]
struct FnMeta {
    did: DefId,
    owner_adt: Option<DefId>,
    impl_did: Option<DefId>,
}

/// Maps `rustc` early-bound and outer late-bound generic indices into separate 0-based
/// lifetime and type-parameter spaces for one item.
struct ParamScope {
    early_lt: BTreeMap<u32, u32>,
    late_lt: BTreeMap<u32, u32>,
    ty_param: BTreeMap<u32, u32>,
    lt_names: Vec<String>,
    ty_names: Vec<String>,
    has_const_params: bool,
    has_unmodeled_bound_vars: bool,
    erase_non_static_regions: bool,
}

impl ParamScope {
    fn erased_regions() -> Self {
        Self {
            early_lt: BTreeMap::new(),
            late_lt: BTreeMap::new(),
            ty_param: BTreeMap::new(),
            lt_names: Vec::new(),
            ty_names: Vec::new(),
            has_const_params: false,
            has_unmodeled_bound_vars: false,
            erase_non_static_regions: true,
        }
    }

    fn for_item(tcx: TyCtxt<'_>, did: DefId) -> Self {
        let mut chain = Vec::new();
        let mut cur = Some(did);
        while let Some(id) = cur {
            let g = tcx.generics_of(id);
            chain.push(g);
            cur = g.parent;
        }
        chain.reverse();

        let mut scope = Self {
            early_lt: BTreeMap::new(),
            late_lt: BTreeMap::new(),
            ty_param: BTreeMap::new(),
            lt_names: Vec::new(),
            ty_names: Vec::new(),
            has_const_params: false,
            has_unmodeled_bound_vars: false,
            erase_non_static_regions: false,
        };
        for g in chain {
            for p in &g.own_params {
                match p.kind {
                    GenericParamDefKind::Lifetime => {
                        let idx = scope.lt_names.len() as u32;
                        scope.early_lt.insert(p.index, idx);
                        scope.lt_names.push(p.name.as_str().to_string());
                    }
                    GenericParamDefKind::Type { .. } => {
                        let idx = scope.ty_names.len() as u32;
                        scope.ty_param.insert(p.index, idx);
                        scope.ty_names.push(p.name.as_str().to_string());
                    }
                    GenericParamDefKind::Const { .. } => {
                        scope.has_const_params = true;
                    }
                }
            }
        }
        scope
    }

    fn add_outer_binder(&mut self, vars: &[BoundVariableKind<'_>]) {
        for (i, v) in vars.iter().enumerate() {
            match v {
                BoundVariableKind::Region(brk) => {
                    let idx = self.lt_names.len() as u32;
                    self.late_lt.insert(i as u32, idx);
                    let _ = brk;
                    let label = format!("'_b{idx}");
                    self.lt_names.push(label);
                }
                _ => {
                    self.has_unmodeled_bound_vars = true;
                }
            }
        }
    }

    fn map_region(&self, r: ty::Region<'_>) -> RustRegion {
        if self.erase_non_static_regions {
            return match r.kind() {
                RegionKind::ReStatic => RustRegion::Static,
                _ => RustRegion::Erased,
            };
        }
        match r.kind() {
            RegionKind::ReStatic => RustRegion::Static,
            RegionKind::ReErased => RustRegion::Erased,
            RegionKind::ReEarlyParam(ep) => match self.early_lt.get(&ep.index) {
                Some(&idx) => RustRegion::Param(idx),
                None => RustRegion::Unsupported("unbound_early_region".to_string()),
            },
            RegionKind::ReBound(db, br) => {
                if db == ty::BoundVarIndexKind::Bound(ty::INNERMOST) {
                    match self.late_lt.get(&br.var.as_u32()) {
                        Some(&idx) => RustRegion::Param(idx),
                        None => RustRegion::Unsupported("unbound_late_region".to_string()),
                    }
                } else {
                    RustRegion::Unsupported("higher_ranked_region".to_string())
                }
            }
            _ => RustRegion::Unsupported("other_region".to_string()),
        }
    }
}

fn resolve_root_crates(
    tcx: TyCtxt<'_>,
    requests: &[CrateRequest],
) -> Result<Vec<(CrateNum, u64, String)>, String> {
    let mut resolved = Vec::with_capacity(requests.len());
    let mut seen_scids = BTreeSet::new();
    for req in requests {
        let mut exact = Vec::new();
        let mut direct = Vec::new();
        for &cnum in tcx.crates(()) {
            let cname = tcx.crate_name(cnum);
            if cname.as_str() != req.name {
                continue;
            }
            let scid = tcx.stable_crate_id(cnum).as_u64();
            if let Some(want) = req.stable_crate_id {
                if scid == want {
                    exact.push((cnum, scid));
                }
            } else {
                exact.push((cnum, scid));
                if tcx.extern_crate(cnum).is_some_and(|ec| ec.is_direct()) {
                    direct.push((cnum, scid));
                }
            }
        }
        let chosen = if req.stable_crate_id.is_some() || direct.is_empty() {
            exact
        } else {
            direct
        };
        match chosen.as_slice() {
            [(cnum, scid)] => {
                if !seen_scids.insert(*scid) {
                    return Err(format!(
                        "duplicate requested crate `{}` (stable_crate_id={})",
                        req.name,
                        hex16(*scid)
                    ));
                }
                resolved.push((*cnum, *scid, req.alias.clone()));
            }
            [] => {
                let suffix = req
                    .stable_crate_id
                    .map(|s| format!("@{}", hex16(s)))
                    .unwrap_or_default();
                return Err(format!(
                    "requested crate `{}{suffix}` is not loaded in the rustc session (ensure the probe crate references it)",
                    req.name
                ));
            }
            many => {
                // Disambiguate multiple loaded versions of the same crate via the probe crate's
                // `extern crate <alias>;` declaration (paired with `--extern <alias>=<rmeta>`).
                let mut by_alias = None;
                for item_id in tcx.hir_crate_items(()).free_items() {
                    let item = tcx.hir_item(item_id);
                    if let rustc_hir::ItemKind::ExternCrate(_, ident) = item.kind
                        && ident.as_str() == req.alias
                        && let Some(cnum) = tcx.extern_mod_stmt_cnum(item_id.owner_id.def_id)
                        && let Some(&pair) = many.iter().find(|(c, _)| *c == cnum)
                    {
                        by_alias = Some(pair);
                        break;
                    }
                }
                if let Some((cnum, scid)) = by_alias {
                    if !seen_scids.insert(scid) {
                        return Err(format!(
                            "duplicate requested crate `{}` (stable_crate_id={})",
                            req.name,
                            hex16(scid)
                        ));
                    }
                    resolved.push((cnum, scid, req.alias.clone()));
                    continue;
                }
                let ids: Vec<String> = many.iter().map(|(_, s)| hex16(*s)).collect();
                return Err(format!(
                    "requested crate `{}` is ambiguous across {} loaded instances ({}); specify `{}@<16hex>=<alias>`",
                    req.name,
                    many.len(),
                    ids.join(", "),
                    req.name
                ));
            }
        }
    }
    Ok(resolved)
}

fn is_impl_unspecialized<'tcx>(tcx: TyCtxt<'tcx>, imp: DefId, adt_did: DefId) -> bool {
    let self_ty = tcx.type_of(imp).instantiate_identity().skip_normalization();
    let TyKind::Adt(adt, args) = self_ty.kind() else {
        return false;
    };
    if adt.did() != adt_did {
        return false;
    }
    let mut seen_ty = BTreeSet::new();
    let mut seen_lt = BTreeSet::new();
    for arg in args.iter() {
        match arg.kind() {
            GenericArgKind::Lifetime(r) => match r.kind() {
                RegionKind::ReEarlyParam(ep) => {
                    if !seen_lt.insert(ep.index) {
                        return false;
                    }
                }
                _ => return false,
            },
            GenericArgKind::Type(t) => match t.kind() {
                TyKind::Param(p) => {
                    if !seen_ty.insert(p.index) {
                        return false;
                    }
                }
                _ => return false,
            },
            GenericArgKind::Const(_) => return false,
        }
    }
    true
}

fn lower_ty<'tcx>(
    tcx: TyCtxt<'tcx>,
    arena: &mut TypeArena,
    scope: &ParamScope,
    ty: Ty<'tcx>,
    depth: usize,
) -> Result<u32, String> {
    if depth > MAX_TY_DEPTH {
        return arena.intern(RustTy::Unsupported {
            reason: "type_depth_limit".to_string(),
        });
    }
    let node = match ty.kind() {
        TyKind::Never => RustTy::Never,
        TyKind::Bool => RustTy::Bool,
        TyKind::Char => RustTy::Char,
        TyKind::Str => RustTy::Str,
        TyKind::Int(i) => match i {
            ty::IntTy::Isize => RustTy::Isize,
            ty::IntTy::I8 => RustTy::Int {
                signed: true,
                bits: 8,
            },
            ty::IntTy::I16 => RustTy::Int {
                signed: true,
                bits: 16,
            },
            ty::IntTy::I32 => RustTy::Int {
                signed: true,
                bits: 32,
            },
            ty::IntTy::I64 => RustTy::Int {
                signed: true,
                bits: 64,
            },
            ty::IntTy::I128 => RustTy::Int {
                signed: true,
                bits: 128,
            },
        },
        TyKind::Uint(u) => match u {
            ty::UintTy::Usize => RustTy::Usize,
            ty::UintTy::U8 => RustTy::Int {
                signed: false,
                bits: 8,
            },
            ty::UintTy::U16 => RustTy::Int {
                signed: false,
                bits: 16,
            },
            ty::UintTy::U32 => RustTy::Int {
                signed: false,
                bits: 32,
            },
            ty::UintTy::U64 => RustTy::Int {
                signed: false,
                bits: 64,
            },
            ty::UintTy::U128 => RustTy::Int {
                signed: false,
                bits: 128,
            },
        },
        TyKind::Float(f) => match f {
            ty::FloatTy::F32 => RustTy::Float { bits: 32 },
            ty::FloatTy::F64 => RustTy::Float { bits: 64 },
            _ => RustTy::Unsupported {
                reason: "float_width".to_string(),
            },
        },
        TyKind::Ref(r, inner, mutbl) => {
            let region = scope.map_region(*r);
            let inner_id = lower_ty(tcx, arena, scope, *inner, depth + 1)?;
            RustTy::Ref {
                region,
                mutable: matches!(mutbl, Mutability::Mut),
                inner: inner_id,
            }
        }
        TyKind::Slice(elem) => {
            let elem_id = lower_ty(tcx, arena, scope, *elem, depth + 1)?;
            RustTy::Slice { elem: elem_id }
        }
        TyKind::Array(elem, len_const) => {
            if let Some(len) = len_const.try_to_target_usize(tcx) {
                let elem_id = lower_ty(tcx, arena, scope, *elem, depth + 1)?;
                RustTy::Array { elem: elem_id, len }
            } else {
                RustTy::Unsupported {
                    reason: "const_generic_array_len".to_string(),
                }
            }
        }
        TyKind::Tuple(items) => {
            if items.is_empty() {
                RustTy::Unit
            } else {
                let mut ids = Vec::with_capacity(items.len());
                for it in items.iter() {
                    ids.push(lower_ty(tcx, arena, scope, it, depth + 1)?);
                }
                RustTy::Tuple { items: ids }
            }
        }
        TyKind::Adt(adt, args) => {
            if args
                .iter()
                .any(|a| matches!(a.kind(), GenericArgKind::Const(_)))
            {
                RustTy::Unsupported {
                    reason: "const_generic".to_string(),
                }
            } else {
                let mut regions = Vec::new();
                let mut ty_args = Vec::new();
                for a in args.iter() {
                    match a.kind() {
                        GenericArgKind::Lifetime(r) => regions.push(scope.map_region(r)),
                        GenericArgKind::Type(t) => {
                            ty_args.push(lower_ty(tcx, arena, scope, t, depth + 1)?);
                        }
                        GenericArgKind::Const(_) => unreachable!(),
                    }
                }
                RustTy::Adt {
                    def: def_key(tcx, adt.did()),
                    regions,
                    args: ty_args,
                }
            }
        }
        TyKind::Param(p) => match scope.ty_param.get(&p.index) {
            Some(&idx) => RustTy::Param {
                index: idx,
                name: p.name.as_str().to_string(),
            },
            None => RustTy::Unsupported {
                reason: "unbound_type_param".to_string(),
            },
        },
        TyKind::RawPtr(_, _) => RustTy::Unsupported {
            reason: "raw_ptr".to_string(),
        },
        TyKind::FnPtr(_, _) | TyKind::FnDef(_, _) => RustTy::Unsupported {
            reason: "fn_ptr".to_string(),
        },
        TyKind::Dynamic(preds, region) => {
            lower_dynamic_ty(tcx, arena, scope, preds, *region, depth)?
        }
        TyKind::Alias(_, alias_ty)
            if matches!(alias_ty.kind(tcx), ty::AliasTyKind::Opaque { .. }) =>
        {
            RustTy::Unsupported {
                reason: "impl_trait".to_string(),
            }
        }
        TyKind::Alias(_, _) => RustTy::Unsupported {
            reason: "projection".to_string(),
        },
        TyKind::Closure(_, _) | TyKind::Coroutine(_, _) | TyKind::CoroutineClosure(_, _) => {
            RustTy::Unsupported {
                reason: "closure".to_string(),
            }
        }
        TyKind::Foreign(_) => RustTy::Unsupported {
            reason: "foreign_type".to_string(),
        },
        _ => RustTy::Unsupported {
            reason: "other".to_string(),
        },
    };
    arena.intern(node)
}

fn mark_region(
    r: ty::Region<'_>,
    early_lt: &BTreeMap<u32, u32>,
    loans: &mut [LoanClass],
    cls: LoanClass,
) {
    if let RegionKind::ReEarlyParam(ep) = r.kind()
        && let Some(&idx) = early_lt.get(&ep.index)
    {
        loans[idx as usize].join(cls);
    }
}

fn mark_all_early_regions_unmodeled<'tcx>(
    ty: Ty<'tcx>,
    early_lt: &BTreeMap<u32, u32>,
    loans: &mut [LoanClass],
) {
    if !ty.has_free_regions() {
        return;
    }
    for r in ty.walk() {
        if let GenericArgKind::Lifetime(reg) = r.kind() {
            mark_region(reg, early_lt, loans, LoanClass::Unmodeled);
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn walk_loan_ty<'tcx>(
    tcx: TyCtxt<'tcx>,
    ty: Ty<'tcx>,
    early_lt: &BTreeMap<u32, u32>,
    loans: &mut [LoanClass],
    in_mut_ref: bool,
    in_shared_ref: bool,
    in_unsafe_cell: bool,
    visiting: &mut Vec<DefId>,
    depth: usize,
) {
    if !ty.has_free_regions() {
        return;
    }
    if depth > MAX_LOAN_DEPTH {
        mark_all_early_regions_unmodeled(ty, early_lt, loans);
        return;
    }
    match ty.kind() {
        TyKind::Ref(r, inner, Mutability::Mut) => {
            let cls = if in_unsafe_cell || in_shared_ref || in_mut_ref {
                LoanClass::Unmodeled
            } else {
                LoanClass::Mut
            };
            mark_region(*r, early_lt, loans, cls);
            // Any region nested inside `&mut T` is invariant (can be both read and overwritten).
            walk_loan_ty(
                tcx,
                *inner,
                early_lt,
                loans,
                true,
                in_shared_ref,
                in_unsafe_cell,
                visiting,
                depth + 1,
            );
        }
        TyKind::Ref(r, inner, Mutability::Not) => {
            let cls = if in_unsafe_cell || in_mut_ref {
                LoanClass::Unmodeled
            } else {
                LoanClass::View
            };
            mark_region(*r, early_lt, loans, cls);
            walk_loan_ty(
                tcx,
                *inner,
                early_lt,
                loans,
                in_mut_ref,
                true,
                in_unsafe_cell,
                visiting,
                depth + 1,
            );
        }
        TyKind::Tuple(items) => {
            for it in items.iter() {
                walk_loan_ty(
                    tcx,
                    it,
                    early_lt,
                    loans,
                    in_mut_ref,
                    in_shared_ref,
                    in_unsafe_cell,
                    visiting,
                    depth + 1,
                );
            }
        }
        TyKind::Array(elem, _) | TyKind::Slice(elem) => {
            walk_loan_ty(
                tcx,
                *elem,
                early_lt,
                loans,
                in_mut_ref,
                in_shared_ref,
                in_unsafe_cell,
                visiting,
                depth + 1,
            );
        }
        TyKind::Adt(adt, args) => {
            if adt.is_phantom_data() || adt.is_box() {
                for t in args.types() {
                    walk_loan_ty(
                        tcx,
                        t,
                        early_lt,
                        loans,
                        in_mut_ref,
                        in_shared_ref,
                        in_unsafe_cell,
                        visiting,
                        depth + 1,
                    );
                }
                return;
            }
            if adt.is_unsafe_cell() {
                if let Some(t) = args.types().next() {
                    walk_loan_ty(
                        tcx,
                        t,
                        early_lt,
                        loans,
                        in_mut_ref,
                        in_shared_ref,
                        true,
                        visiting,
                        depth + 1,
                    );
                }
                return;
            }
            if adt.is_union() || visiting.contains(&adt.did()) {
                mark_all_early_regions_unmodeled(ty, early_lt, loans);
                return;
            }
            visiting.push(adt.did());
            for variant in adt.variants() {
                for field in &variant.fields {
                    let fty = field.ty(tcx, args).skip_normalization();
                    walk_loan_ty(
                        tcx,
                        fty,
                        early_lt,
                        loans,
                        in_mut_ref,
                        in_shared_ref,
                        in_unsafe_cell,
                        visiting,
                        depth + 1,
                    );
                }
            }
            visiting.pop();
        }
        TyKind::Bool
        | TyKind::Char
        | TyKind::Int(_)
        | TyKind::Uint(_)
        | TyKind::Float(_)
        | TyKind::Str
        | TyKind::Never => {}
        _ => {
            mark_all_early_regions_unmodeled(ty, early_lt, loans);
        }
    }
}

fn variance_str(v: ty::Variance) -> &'static str {
    match v {
        ty::Variance::Covariant => "covariant",
        ty::Variance::Invariant => "invariant",
        ty::Variance::Contravariant => "contravariant",
        ty::Variance::Bivariant => "bivariant",
    }
}

fn classify_adt_lifetimes<'tcx>(
    tcx: TyCtxt<'tcx>,
    did: DefId,
    adt: ty::AdtDef<'tcx>,
    scope: &ParamScope,
) -> Vec<LifetimeParamRec> {
    let n = scope.lt_names.len();
    if n == 0 {
        return Vec::new();
    }
    let mut loans = vec![LoanClass::Unused; n];
    if n > MAX_ADT_LIFETIMES || adt.is_union() || adt.is_unsafe_cell() {
        loans.fill(LoanClass::Unmodeled);
    } else {
        let id_args = GenericArgs::identity_for_item(tcx, did);
        let mut visiting = vec![did];
        for variant in adt.variants() {
            for field in &variant.fields {
                let fty = field.ty(tcx, id_args).skip_normalization();
                walk_loan_ty(
                    tcx,
                    fty,
                    &scope.early_lt,
                    &mut loans,
                    false,
                    false,
                    false,
                    &mut visiting,
                    0,
                );
            }
        }
    }
    let variances = tcx.variances_of(did);
    let mut out = Vec::with_capacity(n);
    // `scope.early_lt` maps rustc generic param index -> 0-based lifetime index.
    let mut rustc_idx_of = vec![0u32; n];
    for (&ridx, &lidx) in &scope.early_lt {
        rustc_idx_of[lidx as usize] = ridx;
    }
    for (i, name) in scope.lt_names.iter().enumerate() {
        let v = variances
            .get(rustc_idx_of[i] as usize)
            .copied()
            .unwrap_or(ty::Variance::Invariant);
        match v {
            ty::Variance::Contravariant => loans[i] = LoanClass::Unmodeled,
            ty::Variance::Invariant if loans[i] != LoanClass::Mut => {
                loans[i] = LoanClass::Unmodeled;
            }
            _ => {}
        }
        out.push(LifetimeParamRec {
            name: name.clone(),
            variance: variance_str(v),
            loan: loans[i].as_str(),
        });
    }
    out
}

fn abi_label(abi: ExternAbi) -> String {
    match abi {
        ExternAbi::Rust => "Rust".to_string(),
        ExternAbi::C { unwind: false } => "C".to_string(),
        ExternAbi::C { unwind: true } => "C-unwind".to_string(),
        other => other.as_str().to_string(),
    }
}

fn eval_markers<'tcx>(
    tcx: TyCtxt<'tcx>,
    did: DefId,
    adt: ty::AdtDef<'tcx>,
    has_lifetimes: bool,
    t_erased: Ty<'tcx>,
    mono_env: TypingEnv<'tcx>,
) -> MarkersRec {
    let mono_infcx = tcx.infer_ctxt().build(ty::TypingMode::PostAnalysis);
    let impls = |trait_did: Option<DefId>| -> bool {
        let Some(td) = trait_did else {
            return false;
        };
        if has_lifetimes {
            // Solve with fresh universally quantified placeholder regions in a dedicated
            // inference context and run full region resolution, so `impl<'a> Copy for Match<'a>`
            // succeeds while `impl Send for Foo<'static>` (or `impl Copy for Foo<'static>`) is
            // rejected for arbitrary `'a`.
            let infcx = tcx.infer_ctxt().build(ty::TypingMode::PostAnalysis);
            let universe = infcx.create_next_universe();
            let mut next_var = 0u32;
            let ph_args = GenericArgs::for_item(tcx, did, |param, _| match param.kind {
                GenericParamDefKind::Lifetime => {
                    let var = ty::BoundVar::from_u32(next_var);
                    next_var += 1;
                    ty::Region::new_placeholder(
                        tcx,
                        ty::PlaceholderRegion::new(
                            universe,
                            ty::BoundRegion {
                                var,
                                kind: ty::BoundRegionKind::Anon,
                            },
                        ),
                    )
                    .into()
                }
                _ => unreachable!("checked is_mono"),
            });
            let t_ph = Ty::new_adt(tcx, adt, ph_args);
            let ocx = ObligationCtxt::new(&infcx);
            ocx.register_bound(ObligationCause::dummy(), ty::ParamEnv::empty(), t_ph, td);
            if !ocx.evaluate_obligations_error_on_ambiguity().is_empty() {
                return false;
            }
            ocx.resolve_regions(CRATE_DEF_ID, ty::ParamEnv::empty(), [t_ph])
                .is_empty()
        } else {
            mono_infcx
                .type_implements_trait(td, [t_erased], mono_env.param_env)
                .must_apply_modulo_regions()
        }
    };
    let copy = tcx.type_is_copy_modulo_regions(mono_env, t_erased)
        && (!has_lifetimes || impls(tcx.lang_items().copy_trait()));
    let clone = copy || impls(tcx.lang_items().clone_trait());
    let send = impls(tcx.get_diagnostic_item(sym::Send));
    let sync = impls(tcx.get_diagnostic_item(sym::Sync));
    let direct_drop = adt.destructor(tcx).is_some();
    let needs_drop = direct_drop || t_erased.needs_drop(tcx, mono_env);
    let freeze = t_erased.is_freeze(tcx, mono_env);
    MarkersRec {
        copy,
        clone,
        needs_drop,
        direct_drop,
        freeze,
        send,
        sync,
    }
}

fn collect_predicates<'tcx>(
    tcx: TyCtxt<'tcx>,
    did: DefId,
    scope: &ParamScope,
    outlives: &mut BTreeSet<(RustRegion, RustRegion)>,
    type_outlives_static: &mut BTreeSet<u32>,
    has_unmodeled: &mut bool,
) {
    let sized_trait = tcx.lang_items().sized_trait();
    let meta_sized = tcx.lang_items().meta_sized_trait();
    let preds = tcx.predicates_of(did);
    for (clause, _) in preds.predicates {
        let Some(kind) = clause.kind().no_bound_vars() else {
            *has_unmodeled = true;
            continue;
        };
        match kind {
            ClauseKind::RegionOutlives(pred) => {
                let longer = scope.map_region(pred.0);
                let shorter = scope.map_region(pred.1);
                outlives.insert((longer, shorter));
            }
            ClauseKind::TypeOutlives(pred) => {
                if let TyKind::Param(p) = pred.0.kind()
                    && matches!(pred.1.kind(), RegionKind::ReStatic)
                    && let Some(&idx) = scope.ty_param.get(&p.index)
                {
                    type_outlives_static.insert(idx);
                } else {
                    *has_unmodeled = true;
                }
            }
            ClauseKind::Trait(tp) => {
                let is_implicit_sized = tp.polarity == ty::PredicatePolarity::Positive
                    && (Some(tp.def_id()) == sized_trait || Some(tp.def_id()) == meta_sized)
                    && matches!(tp.self_ty().kind(), TyKind::Param(_));
                if !is_implicit_sized {
                    *has_unmodeled = true;
                }
            }
            _ => {
                *has_unmodeled = true;
            }
        }
    }
}

fn is_unstable_item(tcx: TyCtxt<'_>, did: DefId) -> bool {
    tcx.lookup_stability(did).is_some_and(|s| s.is_unstable())
}

/// Safe functions carrying `#[target_feature]` (Rust 1.86+) still require `unsafe` to call from
/// a caller without those CPU features; exclude them from the safe thunk bridge.
fn has_target_features(tcx: TyCtxt<'_>, did: DefId) -> bool {
    !tcx.codegen_fn_attrs(did).target_features.is_empty()
}

fn fn_trait_kind(tcx: TyCtxt<'_>, did: DefId) -> Option<(u8, &'static str)> {
    let li = tcx.lang_items();
    if Some(did) == li.fn_trait() {
        Some((3, "fn"))
    } else if Some(did) == li.fn_mut_trait() {
        Some((2, "fn_mut"))
    } else if Some(did) == li.fn_once_trait() {
        Some((1, "fn_once"))
    } else {
        None
    }
}

fn is_send_trait(tcx: TyCtxt<'_>, did: DefId) -> bool {
    tcx.is_diagnostic_item(sym::Send, did)
}

fn is_sync_trait(tcx: TyCtxt<'_>, did: DefId) -> bool {
    Some(did) == tcx.lang_items().sync_trait()
}

fn is_debug_trait(tcx: TyCtxt<'_>, did: DefId) -> bool {
    tcx.is_diagnostic_item(sym::Debug, did)
}

/// Lower a type inside a scoped callback or trait-method signature, erasing inner/outer
/// lifetime binders to `RustRegion::Erased` (while keeping `'static` distinct and rejecting
/// non-region bound vars or unresolved type params). Blood's lowering only admits these for
/// strictly scoped, non-borrow-returning callback/trait-method parameters.
fn lower_scoped_ty<'tcx>(
    tcx: TyCtxt<'tcx>,
    arena: &mut TypeArena,
    ty: Ty<'tcx>,
    depth: usize,
) -> Result<u32, String> {
    let empty = ParamScope::erased_regions();
    lower_ty(tcx, arena, &empty, ty, depth)
}

fn lower_dynamic_ty<'tcx>(
    tcx: TyCtxt<'tcx>,
    arena: &mut TypeArena,
    scope: &ParamScope,
    preds: &'tcx ty::List<ty::PolyExistentialPredicate<'tcx>>,
    region: ty::Region<'tcx>,
    depth: usize,
) -> Result<RustTy, String> {
    let mut principal: Option<(DefId, Vec<GenericArgKind<'tcx>>)> = None;
    let mut fn_output: Option<Ty<'tcx>> = None;
    let mut send = false;
    let mut sync = false;
    let fn_once_out = tcx.lang_items().fn_once_output();
    for pred in preds.iter() {
        if pred
            .bound_vars()
            .iter()
            .any(|bv| !matches!(bv, BoundVariableKind::Region(_)))
        {
            return Ok(RustTy::Unsupported {
                reason: "dyn_trait_bound_var".to_string(),
            });
        }
        match pred.skip_binder() {
            ty::ExistentialPredicate::Trait(et) => {
                if principal.is_some() {
                    return Ok(RustTy::Unsupported {
                        reason: "dyn_trait_multi_principal".to_string(),
                    });
                }
                principal = Some((et.def_id, et.args.iter().map(|a| a.kind()).collect()));
            }
            ty::ExistentialPredicate::Projection(ep) => {
                if Some(ep.def_id) == fn_once_out
                    && fn_output.is_none()
                    && let Some(out_ty) = ep.term.as_type()
                {
                    fn_output = Some(out_ty);
                } else {
                    return Ok(RustTy::Unsupported {
                        reason: "dyn_trait_projection".to_string(),
                    });
                }
            }
            ty::ExistentialPredicate::AutoTrait(adid) => {
                if is_send_trait(tcx, adid) {
                    send = true;
                } else if is_sync_trait(tcx, adid) {
                    sync = true;
                } else {
                    return Ok(RustTy::Unsupported {
                        reason: "dyn_trait_auto_trait".to_string(),
                    });
                }
            }
        }
    }
    let Some((pdid, pargs)) = principal else {
        return Ok(RustTy::Unsupported {
            reason: "dyn_trait_no_principal".to_string(),
        });
    };
    if let Some((_, kind)) = fn_trait_kind(tcx, pdid) {
        if send || sync || pargs.len() != 1 {
            return Ok(RustTy::Unsupported {
                reason: "dyn_fn_unsupported".to_string(),
            });
        }
        let Some(out_ty) = fn_output else {
            return Ok(RustTy::Unsupported {
                reason: "dyn_fn_missing_output".to_string(),
            });
        };
        let GenericArgKind::Type(tup_ty) = pargs[0] else {
            return Ok(RustTy::Unsupported {
                reason: "dyn_fn_args".to_string(),
            });
        };
        let TyKind::Tuple(items) = tup_ty.kind() else {
            return Ok(RustTy::Unsupported {
                reason: "dyn_fn_args".to_string(),
            });
        };
        let mut params = Vec::with_capacity(items.len());
        for it in items.iter() {
            params.push(lower_scoped_ty(tcx, arena, it, depth + 1)?);
        }
        let ret = lower_scoped_ty(tcx, arena, out_ty, depth + 1)?;
        return Ok(RustTy::DynFn {
            kind,
            region: scope.map_region(region),
            params,
            ret,
        });
    }
    if !pargs.is_empty() || fn_output.is_some() {
        return Ok(RustTy::Unsupported {
            reason: "dyn_trait_generic".to_string(),
        });
    }
    Ok(RustTy::DynTrait {
        def: def_key(tcx, pdid),
        region: scope.map_region(region),
        send,
        sync,
    })
}

fn collect_referenced_traits_and_adts<'tcx>(
    tcx: TyCtxt<'tcx>,
    ty: Ty<'tcx>,
    adts: &mut Vec<DefId>,
    traits: &mut Vec<DefId>,
    depth: usize,
) {
    if depth > MAX_TY_DEPTH {
        return;
    }
    match ty.kind() {
        TyKind::Ref(_, inner, _) | TyKind::Slice(inner) | TyKind::Array(inner, _) => {
            collect_referenced_traits_and_adts(tcx, *inner, adts, traits, depth + 1);
        }
        TyKind::Tuple(items) => {
            for it in items.iter() {
                collect_referenced_traits_and_adts(tcx, it, adts, traits, depth + 1);
            }
        }
        TyKind::Adt(adt, args) => {
            if args
                .iter()
                .any(|a| matches!(a.kind(), GenericArgKind::Const(_)))
            {
                return;
            }
            adts.push(adt.did());
            for a in args.iter() {
                if let GenericArgKind::Type(t) = a.kind() {
                    collect_referenced_traits_and_adts(tcx, t, adts, traits, depth + 1);
                }
            }
        }
        TyKind::Dynamic(preds, _) => {
            for pred in preds.iter() {
                match pred.skip_binder() {
                    ty::ExistentialPredicate::Trait(et) => {
                        if fn_trait_kind(tcx, et.def_id).is_some() {
                            for a in et.args.iter() {
                                if let GenericArgKind::Type(t) = a.kind() {
                                    collect_referenced_traits_and_adts(
                                        tcx,
                                        t,
                                        adts,
                                        traits,
                                        depth + 1,
                                    );
                                }
                            }
                        } else if et.args.is_empty() {
                            traits.push(et.def_id);
                        }
                    }
                    ty::ExistentialPredicate::Projection(ep) => {
                        if let Some(t) = ep.term.as_type() {
                            collect_referenced_traits_and_adts(tcx, t, adts, traits, depth + 1);
                        }
                    }
                    ty::ExistentialPredicate::AutoTrait(_) => {}
                }
            }
        }
        _ => {}
    }
}

struct FnCbAccum {
    rank: u8,
    kind: &'static str,
    params: Vec<u32>,
    ret: Option<u32>,
}

#[allow(clippy::too_many_arguments)]
fn collect_fn_predicates<'tcx>(
    tcx: TyCtxt<'tcx>,
    did: DefId,
    scope: &ParamScope,
    arena: &mut TypeArena,
    outlives: &mut BTreeSet<(RustRegion, RustRegion)>,
    type_outlives_static: &mut BTreeSet<u32>,
    cbs: &mut BTreeMap<u32, FnCbAccum>,
    trait_bounds: &mut BTreeSet<(u32, DefKey)>,
    has_unmodeled: &mut bool,
) -> Result<(), String> {
    let sized_trait = tcx.lang_items().sized_trait();
    let meta_sized = tcx.lang_items().meta_sized_trait();
    let fn_once_out = tcx.lang_items().fn_once_output();
    let preds = tcx.predicates_of(did);
    for (clause, _) in preds.predicates {
        let binder = clause.kind();
        if binder
            .bound_vars()
            .iter()
            .any(|bv| !matches!(bv, BoundVariableKind::Region(_)))
        {
            *has_unmodeled = true;
            continue;
        }
        let has_hrtb = !binder.bound_vars().is_empty();
        match binder.skip_binder() {
            ClauseKind::RegionOutlives(pred) if !has_hrtb => {
                let longer = scope.map_region(pred.0);
                let shorter = scope.map_region(pred.1);
                outlives.insert((longer, shorter));
            }
            ClauseKind::TypeOutlives(pred) if !has_hrtb => {
                if let TyKind::Param(p) = pred.0.kind()
                    && matches!(pred.1.kind(), RegionKind::ReStatic)
                    && let Some(&idx) = scope.ty_param.get(&p.index)
                {
                    type_outlives_static.insert(idx);
                } else {
                    *has_unmodeled = true;
                }
            }
            ClauseKind::Trait(tp) if tp.polarity == ty::PredicatePolarity::Positive => {
                let TyKind::Param(p) = tp.self_ty().kind() else {
                    *has_unmodeled = true;
                    continue;
                };
                let Some(&pidx) = scope.ty_param.get(&p.index) else {
                    *has_unmodeled = true;
                    continue;
                };
                let tdid = tp.def_id();
                if !has_hrtb && (Some(tdid) == sized_trait || Some(tdid) == meta_sized) {
                    continue;
                }
                if let Some((rank, kind)) = fn_trait_kind(tcx, tdid) {
                    let args = tp.trait_ref.args;
                    if args.len() != 2 {
                        *has_unmodeled = true;
                        continue;
                    }
                    let Some(tup_ty) = args[1].as_type() else {
                        *has_unmodeled = true;
                        continue;
                    };
                    let TyKind::Tuple(items) = tup_ty.kind() else {
                        *has_unmodeled = true;
                        continue;
                    };
                    let mut p_ids = Vec::with_capacity(items.len());
                    for it in items.iter() {
                        p_ids.push(lower_scoped_ty(tcx, arena, it, 0)?);
                    }
                    match cbs.get_mut(&pidx) {
                        Some(acc) => {
                            if acc.params != p_ids {
                                *has_unmodeled = true;
                            } else if rank > acc.rank {
                                acc.rank = rank;
                                acc.kind = kind;
                            }
                        }
                        None => {
                            cbs.insert(
                                pidx,
                                FnCbAccum {
                                    rank,
                                    kind,
                                    params: p_ids,
                                    ret: None,
                                },
                            );
                        }
                    }
                } else if !has_hrtb
                    && tp.trait_ref.args.len() == 1
                    && !is_send_trait(tcx, tdid)
                    && !is_sync_trait(tcx, tdid)
                    && !is_debug_trait(tcx, tdid)
                {
                    trait_bounds.insert((pidx, def_key(tcx, tdid)));
                } else {
                    *has_unmodeled = true;
                }
            }
            ClauseKind::Projection(pp) if matches!(pp.projection_term.kind, ty::AliasTermKind::ProjectionTy { def_id } if Some(def_id) == fn_once_out) =>
            {
                let args = pp.projection_term.args;
                if args.len() != 2 {
                    *has_unmodeled = true;
                    continue;
                }
                let Some(self_ty) = args[0].as_type() else {
                    *has_unmodeled = true;
                    continue;
                };
                let TyKind::Param(p) = self_ty.kind() else {
                    *has_unmodeled = true;
                    continue;
                };
                let Some(&pidx) = scope.ty_param.get(&p.index) else {
                    *has_unmodeled = true;
                    continue;
                };
                let Some(tup_ty) = args[1].as_type() else {
                    *has_unmodeled = true;
                    continue;
                };
                let TyKind::Tuple(items) = tup_ty.kind() else {
                    *has_unmodeled = true;
                    continue;
                };
                let Some(out_ty) = pp.term.as_type() else {
                    *has_unmodeled = true;
                    continue;
                };
                let mut p_ids = Vec::with_capacity(items.len());
                for it in items.iter() {
                    p_ids.push(lower_scoped_ty(tcx, arena, it, 0)?);
                }
                let ret_id = lower_scoped_ty(tcx, arena, out_ty, 0)?;
                match cbs.get_mut(&pidx) {
                    Some(acc) => {
                        if acc.params != p_ids || (acc.ret.is_some() && acc.ret != Some(ret_id)) {
                            *has_unmodeled = true;
                        } else {
                            acc.ret = Some(ret_id);
                        }
                    }
                    None => {
                        cbs.insert(
                            pidx,
                            FnCbAccum {
                                rank: 0,
                                kind: "fn_once",
                                params: p_ids,
                                ret: Some(ret_id),
                            },
                        );
                    }
                }
            }
            _ => {
                *has_unmodeled = true;
            }
        }
    }
    Ok(())
}

fn extract_trait<'tcx>(
    tcx: TyCtxt<'tcx>,
    key: DefKey,
    did: DefId,
    arena: &mut TypeArena,
) -> Result<TraitRec, String> {
    let tdef = tcx.trait_def(did);
    let is_safe = tdef.safety == Safety::Safe;
    let generics = tcx.generics_of(did);
    // `own_params[0]` is always the implicit `Self` type parameter.
    let has_generics = generics.parent.is_some() || generics.own_params.len() > 1;
    let sized_trait = tcx.lang_items().sized_trait();
    let meta_sized = tcx.lang_items().meta_sized_trait();
    let mut requires_send = false;
    let mut requires_sync = false;
    let mut requires_debug = false;
    let mut has_unmodeled_supertraits = false;
    for (clause, _) in tcx.predicates_of(did).predicates {
        let Some(kind) = clause.kind().no_bound_vars() else {
            has_unmodeled_supertraits = true;
            continue;
        };
        match kind {
            ClauseKind::Trait(tp)
                if tp.polarity == ty::PredicatePolarity::Positive
                    && matches!(tp.self_ty().kind(), TyKind::Param(p) if p.index == 0) =>
            {
                let sd = tp.def_id();
                if sd == did || Some(sd) == sized_trait || Some(sd) == meta_sized {
                    continue;
                } else if is_send_trait(tcx, sd) {
                    requires_send = true;
                } else if is_sync_trait(tcx, sd) {
                    requires_sync = true;
                } else if is_debug_trait(tcx, sd) {
                    requires_debug = true;
                } else {
                    has_unmodeled_supertraits = true;
                }
            }
            _ => {
                has_unmodeled_supertraits = true;
            }
        }
    }
    let mut has_assoc_items = false;
    let mut methods = Vec::new();
    for assoc in tcx.associated_items(did).in_definition_order() {
        if !matches!(assoc.kind, ty::AssocKind::Fn { .. }) {
            has_assoc_items = true;
            continue;
        }
        let mdid = assoc.def_id;
        let mname = assoc.name().as_str().to_string();
        if !is_valid_ident(&mname) {
            has_assoc_items = true;
            continue;
        }
        let mg = tcx.generics_of(mdid);
        let m_has_generics = mg.own_params.iter().any(|p| {
            matches!(
                p.kind,
                GenericParamDefKind::Type { .. } | GenericParamDefKind::Const { .. }
            )
        });
        let mut m_unmodeled = is_unstable_item(tcx, mdid);
        for (clause, _) in tcx.predicates_of(mdid).predicates {
            let Some(ck) = clause.kind().no_bound_vars() else {
                m_unmodeled = true;
                continue;
            };
            let ok = matches!(
                ck,
                ClauseKind::Trait(tp)
                    if tp.polarity == ty::PredicatePolarity::Positive
                        && (Some(tp.def_id()) == sized_trait || Some(tp.def_id()) == meta_sized)
                        && matches!(tp.self_ty().kind(), TyKind::Param(p) if p.index == 0)
            );
            if !ok {
                m_unmodeled = true;
            }
        }
        let poly = tcx.fn_sig(mdid).instantiate_identity().skip_normalization();
        if poly
            .bound_vars()
            .iter()
            .any(|bv| !matches!(bv, BoundVariableKind::Region(_)))
        {
            m_unmodeled = true;
        }
        let sig = poly.skip_binder();
        let m_safe = sig.safety() == Safety::Safe
            && !sig.c_variadic()
            && !tcx.asyncness(mdid).is_async()
            && matches!(sig.abi(), ExternAbi::Rust);
        let self_kind = if !assoc.is_method() {
            "other"
        } else if let Some(&first) = sig.inputs().first() {
            match first.kind() {
                TyKind::Ref(r, inner, Mutability::Not)
                    if !matches!(r.kind(), RegionKind::ReStatic)
                        && matches!(inner.kind(), TyKind::Param(p) if p.index == 0) =>
                {
                    "ref"
                }
                TyKind::Ref(r, inner, Mutability::Mut)
                    if !matches!(r.kind(), RegionKind::ReStatic)
                        && matches!(inner.kind(), TyKind::Param(p) if p.index == 0) =>
                {
                    "ref_mut"
                }
                _ => "other",
            }
        } else {
            "other"
        };
        let arg_idents = tcx.fn_arg_idents(mdid);
        let skip = usize::from(self_kind != "other");
        let mut params = Vec::new();
        for (i, &pty) in sig.inputs().iter().enumerate().skip(skip) {
            let pname = arg_idents
                .get(i)
                .and_then(|o| *o)
                .map(|id| id.as_str().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| format!("arg{i}"));
            let tid = lower_scoped_ty(tcx, arena, pty, 0)?;
            params.push(ParamRec {
                name: pname,
                ty: tid,
            });
        }
        let ret = lower_scoped_ty(tcx, arena, sig.output(), 0)?;
        methods.push(TraitMethodRec {
            name: mname,
            is_safe: m_safe,
            has_default: assoc.defaultness(tcx).has_value(),
            has_generics: m_has_generics,
            has_unmodeled_predicates: m_unmodeled,
            self_kind,
            params,
            ret,
        });
    }
    Ok(TraitRec {
        def: key,
        rust_path: tcx.def_path_str(did),
        is_safe,
        has_generics,
        has_assoc_items,
        has_unmodeled_supertraits,
        requires_send,
        requires_sync,
        requires_debug,
        methods,
    })
}

fn insert_export(
    map: &mut BTreeMap<(String, String), ExportRec>,
    collided: &mut BTreeSet<(String, String)>,
    rec: ExportRec,
) {
    let key = (rec.ns.clone(), rec.name.clone());
    if collided.contains(&key) {
        return;
    }
    if let Some(prev) = map.get(&key) {
        if prev.target != rec.target || prev.kind != rec.kind {
            map.remove(&key);
            collided.insert(key);
        }
    } else {
        map.insert(key, rec);
    }
}

pub fn extract_json<'tcx>(
    tcx: TyCtxt<'tcx>,
    build: &BuildInfo,
    requests: &[CrateRequest],
) -> Result<String, String> {
    if tcx.dcx().has_errors().is_some() {
        return Err("rustc analysis reported errors; refusing to emit snapshot".to_string());
    }
    let roots = resolve_root_crates(tcx, requests)?;
    let mut root_alias_by_scid: BTreeMap<u64, String> = BTreeMap::new();
    for &(_, scid, ref alias) in &roots {
        root_alias_by_scid.insert(scid, alias.clone());
    }

    let mut adt_dids: BTreeMap<DefKey, DefId> = BTreeMap::new();
    let mut adt_queue: BTreeMap<DefKey, DefId> = BTreeMap::new();
    let mut fn_metas: BTreeMap<DefKey, FnMeta> = BTreeMap::new();
    let mut trait_dids: BTreeMap<DefKey, DefId> = BTreeMap::new();
    let mut exports: BTreeMap<(String, String), ExportRec> = BTreeMap::new();
    let mut collided: BTreeSet<(String, String)> = BTreeSet::new();
    let mut crate_names: BTreeMap<u64, String> = BTreeMap::new();

    let enqueue_adt = |did: DefId,
                       adt_dids: &mut BTreeMap<DefKey, DefId>,
                       adt_queue: &mut BTreeMap<DefKey, DefId>| {
        let k = def_key(tcx, did);
        if let std::collections::btree_map::Entry::Vacant(e) = adt_dids.entry(k) {
            e.insert(did);
            adt_queue.insert(k, did);
        }
        k
    };

    // Phase 1a: BFS each requested root crate's public module tree.
    for &(root_cnum, root_scid, ref alias) in &roots {
        crate_names.insert(root_scid, tcx.crate_name(root_cnum).as_str().to_string());
        let mut visited_mods: BTreeSet<DefKey> = BTreeSet::new();
        let mut mod_q: VecDeque<(DefId, String, String, usize)> = VecDeque::new();
        let root_did = root_cnum.as_def_id();
        visited_mods.insert(def_key(tcx, root_did));
        mod_q.push_back((root_did, format!("rust.{alias}"), alias.clone(), 0));

        while let Some((mod_did, ns, rpath, depth)) = mod_q.pop_front() {
            let mut children: Vec<_> = tcx
                .module_children(mod_did)
                .iter()
                .filter(|ch| ch.vis.is_public())
                .collect();
            children.sort_by(|a, b| {
                a.ident.as_str().cmp(b.ident.as_str()).then_with(|| {
                    a.res
                        .opt_def_id()
                        .map(|d| def_key(tcx, d))
                        .cmp(&b.res.opt_def_id().map(|d| def_key(tcx, d)))
                })
            });
            for ch in children {
                let ident = ch.ident.as_str();
                if !is_valid_ident(ident) {
                    continue;
                }
                let reexport_hidden = ch.reexport_chain.iter().any(|r| {
                    r.id()
                        .is_some_and(|id| tcx.is_doc_hidden(id) || is_unstable_item(tcx, id))
                });
                if reexport_hidden {
                    continue;
                }
                match ch.res {
                    Res::Def(DefKind::Mod, did) => {
                        if did.krate != root_cnum
                            || depth >= MAX_MOD_DEPTH
                            || tcx.is_doc_hidden(did)
                            || is_unstable_item(tcx, did)
                        {
                            continue;
                        }
                        if visited_mods.insert(def_key(tcx, did)) {
                            mod_q.push_back((
                                did,
                                format!("{ns}.{ident}"),
                                format!("{rpath}::{ident}"),
                                depth + 1,
                            ));
                        }
                    }
                    Res::Def(DefKind::Struct | DefKind::Enum | DefKind::Union, did) => {
                        if tcx.is_doc_hidden(did) || is_unstable_item(tcx, did) {
                            continue;
                        }
                        let ak = enqueue_adt(did, &mut adt_dids, &mut adt_queue);
                        let item_rpath = format!("{rpath}::{ident}");
                        insert_export(
                            &mut exports,
                            &mut collided,
                            ExportRec {
                                crate_id: root_scid,
                                ns: ns.clone(),
                                name: ident.to_string(),
                                kind: "adt",
                                target: ak,
                                rust_path: item_rpath.clone(),
                            },
                        );
                        // Export public, safe inherent associated functions and methods.
                        let method_ns = format!("{ns}.{ident}");
                        let mut impls: Vec<DefId> = tcx.inherent_impls(did).to_vec();
                        impls.sort_by_key(|&i| def_key(tcx, i));
                        for imp in impls {
                            if !is_impl_unspecialized(tcx, imp, did) {
                                continue;
                            }
                            for assoc in tcx.associated_items(imp).in_definition_order() {
                                if !matches!(assoc.kind, ty::AssocKind::Fn { .. }) {
                                    continue;
                                }
                                let mdid = assoc.def_id;
                                if !tcx.visibility(mdid).is_public()
                                    || tcx.is_doc_hidden(mdid)
                                    || is_unstable_item(tcx, mdid)
                                    || has_target_features(tcx, mdid)
                                {
                                    continue;
                                }
                                let msym = assoc.name();
                                let mname = msym.as_str();
                                if !is_valid_ident(mname) {
                                    continue;
                                }
                                let sig =
                                    tcx.fn_sig(mdid).instantiate_identity().skip_normalization();
                                if sig.skip_binder().safety() != Safety::Safe {
                                    continue;
                                }
                                let fk = def_key(tcx, mdid);
                                fn_metas.entry(fk).or_insert(FnMeta {
                                    did: mdid,
                                    owner_adt: Some(did),
                                    impl_did: Some(imp),
                                });
                                insert_export(
                                    &mut exports,
                                    &mut collided,
                                    ExportRec {
                                        crate_id: root_scid,
                                        ns: method_ns.clone(),
                                        name: mname.to_string(),
                                        kind: "fn",
                                        target: fk,
                                        rust_path: format!("{item_rpath}::{mname}"),
                                    },
                                );
                            }
                        }
                    }
                    Res::Def(DefKind::Trait, did) => {
                        if tcx.is_doc_hidden(did)
                            || is_unstable_item(tcx, did)
                            || tcx.trait_def(did).safety != Safety::Safe
                        {
                            continue;
                        }
                        let tk = def_key(tcx, did);
                        trait_dids.entry(tk).or_insert(did);
                        insert_export(
                            &mut exports,
                            &mut collided,
                            ExportRec {
                                crate_id: root_scid,
                                ns: ns.clone(),
                                name: ident.to_string(),
                                kind: "trait",
                                target: tk,
                                rust_path: format!("{rpath}::{ident}"),
                            },
                        );
                    }
                    Res::Def(DefKind::Fn, did) => {
                        if tcx.is_doc_hidden(did)
                            || is_unstable_item(tcx, did)
                            || has_target_features(tcx, did)
                        {
                            continue;
                        }
                        let sig = tcx.fn_sig(did).instantiate_identity().skip_normalization();
                        if sig.skip_binder().safety() != Safety::Safe {
                            continue;
                        }
                        let fk = def_key(tcx, did);
                        fn_metas.entry(fk).or_insert(FnMeta {
                            did,
                            owner_adt: None,
                            impl_did: None,
                        });
                        insert_export(
                            &mut exports,
                            &mut collided,
                            ExportRec {
                                crate_id: root_scid,
                                ns: ns.clone(),
                                name: ident.to_string(),
                                kind: "fn",
                                target: fk,
                                rust_path: format!("{rpath}::{ident}"),
                            },
                        );
                    }
                    _ => {}
                }
            }
        }
    }

    // Phase 1b: close over ADTs referenced by discovered fn signatures and ADT public surfaces.
    for meta in fn_metas.values() {
        let sig = tcx
            .fn_sig(meta.did)
            .instantiate_identity()
            .skip_normalization()
            .skip_binder();
        let mut refs = Vec::new();
        let mut trefs = Vec::new();
        for &t in sig.inputs() {
            collect_referenced_traits_and_adts(tcx, t, &mut refs, &mut trefs, 0);
        }
        collect_referenced_traits_and_adts(tcx, sig.output(), &mut refs, &mut trefs, 0);
        let sized_trait = tcx.lang_items().sized_trait();
        let meta_sized = tcx.lang_items().meta_sized_trait();
        let fn_once_out = tcx.lang_items().fn_once_output();
        for pred_owner in [meta.impl_did, Some(meta.did)].into_iter().flatten() {
            for (clause, _) in tcx.predicates_of(pred_owner).predicates {
                match clause.kind().skip_binder() {
                    ClauseKind::Trait(tp) if tp.polarity == ty::PredicatePolarity::Positive => {
                        let tdid = tp.def_id();
                        if fn_trait_kind(tcx, tdid).is_some() {
                            if let Some(t) = tp.trait_ref.args.get(1).and_then(|a| a.as_type()) {
                                collect_referenced_traits_and_adts(
                                    tcx, t, &mut refs, &mut trefs, 0,
                                );
                            }
                        } else if tp.trait_ref.args.len() == 1
                            && Some(tdid) != sized_trait
                            && Some(tdid) != meta_sized
                            && !is_send_trait(tcx, tdid)
                            && !is_sync_trait(tcx, tdid)
                            && !is_debug_trait(tcx, tdid)
                        {
                            trefs.push(tdid);
                        }
                    }
                    ClauseKind::Projection(pp) if matches!(pp.projection_term.kind, ty::AliasTermKind::ProjectionTy { def_id } if Some(def_id) == fn_once_out) => {
                        if let Some(t) = pp.term.as_type() {
                            collect_referenced_traits_and_adts(tcx, t, &mut refs, &mut trefs, 0);
                        }
                    }
                    _ => {}
                }
            }
        }
        for rdid in refs {
            enqueue_adt(rdid, &mut adt_dids, &mut adt_queue);
        }
        for tdid in trefs {
            trait_dids.entry(def_key(tcx, tdid)).or_insert(tdid);
        }
    }
    // Also close over ADTs referenced by discovered trait method signatures.
    let mut trait_adt_refs = Vec::new();
    let mut trait_nested_refs = Vec::new();
    for &tdid in trait_dids.values() {
        for assoc in tcx.associated_items(tdid).in_definition_order() {
            if !matches!(assoc.kind, ty::AssocKind::Fn { .. }) {
                continue;
            }
            let msig = tcx
                .fn_sig(assoc.def_id)
                .instantiate_identity()
                .skip_normalization()
                .skip_binder();
            for &t in msig.inputs() {
                collect_referenced_traits_and_adts(
                    tcx,
                    t,
                    &mut trait_adt_refs,
                    &mut trait_nested_refs,
                    0,
                );
            }
            collect_referenced_traits_and_adts(
                tcx,
                msig.output(),
                &mut trait_adt_refs,
                &mut trait_nested_refs,
                0,
            );
        }
    }
    for rdid in trait_adt_refs {
        enqueue_adt(rdid, &mut adt_dids, &mut adt_queue);
    }
    while let Some((_, did)) = adt_queue.pop_first() {
        let adt = tcx.adt_def(did);
        let id_args = GenericArgs::identity_for_item(tcx, did);
        let mut refs = Vec::new();
        if adt.is_struct() {
            let v = adt.non_enum_variant();
            for f in &v.fields {
                if f.vis.is_public() {
                    let mut tr_tmp = Vec::new();
                    collect_referenced_traits_and_adts(
                        tcx,
                        f.ty(tcx, id_args).skip_normalization(),
                        &mut refs,
                        &mut tr_tmp,
                        0,
                    );
                }
            }
        } else if adt.is_enum() {
            for v in adt.variants() {
                for f in &v.fields {
                    let mut tr_tmp = Vec::new();
                    collect_referenced_traits_and_adts(
                        tcx,
                        f.ty(tcx, id_args).skip_normalization(),
                        &mut refs,
                        &mut tr_tmp,
                        0,
                    );
                }
            }
        }
        for rdid in refs {
            enqueue_adt(rdid, &mut adt_dids, &mut adt_queue);
        }
    }

    // Record every crate contributing at least one ADT or fn.
    for &did in adt_dids.values() {
        let scid = tcx.stable_crate_id(did.krate).as_u64();
        crate_names
            .entry(scid)
            .or_insert_with(|| tcx.crate_name(did.krate).as_str().to_string());
    }
    for meta in fn_metas.values() {
        let scid = tcx.stable_crate_id(meta.did.krate).as_u64();
        crate_names
            .entry(scid)
            .or_insert_with(|| tcx.crate_name(meta.did.krate).as_str().to_string());
    }
    for &tdid in trait_dids.values() {
        let scid = tcx.stable_crate_id(tdid.krate).as_u64();
        crate_names
            .entry(scid)
            .or_insert_with(|| tcx.crate_name(tdid.krate).as_str().to_string());
    }

    // Phase 2: build sorted ADTs, separate layouts, and sorted fns over one deterministic arena.
    let mono_env = TypingEnv::fully_monomorphized();
    let mut arena = TypeArena::default();
    let mut adts = Vec::with_capacity(adt_dids.len());
    let mut layouts = Vec::new();

    for (&key, &did) in &adt_dids {
        let adt = tcx.adt_def(did);
        let scope = ParamScope::for_item(tcx, did);
        let is_mono = scope.ty_names.is_empty() && !scope.has_const_params;
        let kind = if adt.is_struct() {
            "struct"
        } else if adt.is_enum() {
            "enum"
        } else {
            "union"
        };
        let r = adt.repr();
        let non_exhaustive = if adt.is_enum() {
            adt.is_variant_list_non_exhaustive()
        } else {
            adt.non_enum_variant().is_field_list_non_exhaustive()
        };
        let repr = ReprRec {
            is_c: r.c(),
            is_transparent: r.transparent(),
            is_packed: r.packed(),
            is_simd: r.simd(),
            non_exhaustive,
        };
        let lifetimes = classify_adt_lifetimes(tcx, did, adt, &scope);
        let mut adt_outlives_set = BTreeSet::new();
        if !lifetimes.is_empty() {
            let mut unused_ty_static = BTreeSet::new();
            let mut unused_unmod = false;
            collect_predicates(
                tcx,
                did,
                &scope,
                &mut adt_outlives_set,
                &mut unused_ty_static,
                &mut unused_unmod,
            );
            for (clause, _) in tcx.inferred_outlives_of(did) {
                if let Some(ClauseKind::RegionOutlives(pred)) = clause.kind().no_bound_vars() {
                    adt_outlives_set.insert((scope.map_region(pred.0), scope.map_region(pred.1)));
                }
            }
        }
        let adt_outlives: Vec<OutlivesRec> = adt_outlives_set
            .into_iter()
            .map(|(longer, shorter)| OutlivesRec { longer, shorter })
            .collect();
        let id_args = GenericArgs::identity_for_item(tcx, did);

        let mut fields = Vec::new();
        let mut pub_field_indices = Vec::new();
        let mut variants = Vec::new();
        let mut has_private_fields = non_exhaustive;

        if adt.is_struct() {
            let v = adt.non_enum_variant();
            for (fi, f) in v.fields.iter().enumerate() {
                if !f.vis.is_public() || tcx.is_doc_hidden(f.did) || is_unstable_item(tcx, f.did) {
                    has_private_fields = true;
                    continue;
                }
                let fname = f.name.as_str().to_string();
                let is_tuple_field = fname.bytes().all(|b| b.is_ascii_digit());
                let fty = lower_ty(
                    tcx,
                    &mut arena,
                    &scope,
                    f.ty(tcx, id_args).skip_normalization(),
                    0,
                )?;
                fields.push(FieldRec {
                    name: fname,
                    ty: fty,
                    is_tuple_field,
                });
                pub_field_indices.push(fi);
            }
        } else if adt.is_enum() {
            has_private_fields = true;
            for v in adt.variants() {
                let mut vfields = Vec::with_capacity(v.fields.len());
                for f in &v.fields {
                    let fname = f.name.as_str().to_string();
                    let is_tuple_field = fname.bytes().all(|b| b.is_ascii_digit());
                    let fty = lower_ty(
                        tcx,
                        &mut arena,
                        &scope,
                        f.ty(tcx, id_args).skip_normalization(),
                        0,
                    )?;
                    vfields.push(FieldRec {
                        name: fname,
                        ty: fty,
                        is_tuple_field,
                    });
                }
                variants.push(VariantRec {
                    name: v.name.as_str().to_string(),
                    fields: vfields,
                    non_exhaustive: v.is_field_list_non_exhaustive(),
                });
            }
        } else {
            has_private_fields = true;
        }

        let (is_sized, markers) = if is_mono {
            let erased_args = GenericArgs::for_item(tcx, did, |param, _| match param.kind {
                GenericParamDefKind::Lifetime => tcx.lifetimes.re_erased.into(),
                _ => unreachable!("checked is_mono"),
            });
            let t_erased = Ty::new_adt(tcx, adt, erased_args);
            let sized = t_erased.is_sized(tcx, mono_env);
            let m = if sized {
                if !is_unstable_item(tcx, did)
                    && let Ok(lay) = tcx.layout_of(mono_env.as_query_input(t_erased))
                {
                    let align_u64 = lay.align.abi.bytes();
                    if let Ok(align) = u32::try_from(align_u64) {
                        let mut field_offsets = Vec::with_capacity(pub_field_indices.len());
                        for &fi in &pub_field_indices {
                            field_offsets.push(lay.fields.offset(fi).bytes());
                        }
                        layouts.push(LayoutRec {
                            def: key,
                            size: lay.size.bytes(),
                            align,
                            field_offsets,
                        });
                    }
                }
                Some(eval_markers(
                    tcx,
                    did,
                    adt,
                    !lifetimes.is_empty(),
                    t_erased,
                    mono_env,
                ))
            } else {
                None
            };
            (sized, m)
        } else {
            (false, None)
        };

        adts.push(AdtRec {
            def: key,
            kind,
            rust_path: tcx.def_path_str(did),
            lifetimes,
            outlives: adt_outlives,
            type_params: scope.ty_names,
            has_const_params: scope.has_const_params,
            repr,
            is_sized,
            has_private_fields,
            fields,
            variants,
            markers,
        });
    }

    let mut fns = Vec::with_capacity(fn_metas.len());
    for (&key, meta) in &fn_metas {
        let did = meta.did;
        let mut scope = ParamScope::for_item(tcx, did);
        let poly_sig = tcx.fn_sig(did).instantiate_identity().skip_normalization();
        scope.add_outer_binder(poly_sig.bound_vars());
        let sig = poly_sig.skip_binder();

        let mut outlives_set = BTreeSet::new();
        let mut ty_static_set = BTreeSet::new();
        let mut cbs: BTreeMap<u32, FnCbAccum> = BTreeMap::new();
        let mut tbounds: BTreeSet<(u32, DefKey)> = BTreeSet::new();
        let mut has_unmodeled = scope.has_unmodeled_bound_vars;
        if let Some(imp) = meta.impl_did {
            collect_fn_predicates(
                tcx,
                imp,
                &scope,
                &mut arena,
                &mut outlives_set,
                &mut ty_static_set,
                &mut cbs,
                &mut tbounds,
                &mut has_unmodeled,
            )?;
        }
        collect_fn_predicates(
            tcx,
            did,
            &scope,
            &mut arena,
            &mut outlives_set,
            &mut ty_static_set,
            &mut cbs,
            &mut tbounds,
            &mut has_unmodeled,
        )?;
        let mut type_bounds = Vec::new();
        for (param, acc) in cbs {
            if acc.rank == 0 {
                has_unmodeled = true;
            } else if let Some(ret) = acc.ret {
                type_bounds.push(TypeBoundRec::Callback {
                    param,
                    kind: acc.kind,
                    params: acc.params,
                    ret,
                });
            } else {
                has_unmodeled = true;
            }
        }
        for (param, trait_def) in tbounds {
            type_bounds.push(TypeBoundRec::Trait { param, trait_def });
        }

        let arg_idents = tcx.fn_arg_idents(did);
        let mut params = Vec::with_capacity(sig.inputs().len());
        for (i, &pty) in sig.inputs().iter().enumerate() {
            let pname = arg_idents
                .get(i)
                .and_then(|o| *o)
                .map(|id| id.as_str().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| format!("arg{i}"));
            let tid = lower_ty(tcx, &mut arena, &scope, pty, 0)?;
            params.push(ParamRec {
                name: pname,
                ty: tid,
            });
        }
        let ret = lower_ty(tcx, &mut arena, &scope, sig.output(), 0)?;

        let self_kind = if let Some(owner_did) = meta.owner_adt {
            let has_self = tcx.associated_item(did).is_method();
            if !has_self {
                None
            } else if let Some(&first) = sig.inputs().first() {
                match first.kind() {
                    TyKind::Adt(a, _) if a.did() == owner_did => Some("value"),
                    TyKind::Ref(_, inner, Mutability::Not) if matches!(inner.kind(), TyKind::Adt(a, _) if a.did() == owner_did) => {
                        Some("ref")
                    }
                    TyKind::Ref(_, inner, Mutability::Mut) if matches!(inner.kind(), TyKind::Adt(a, _) if a.did() == owner_did) => {
                        Some("ref_mut")
                    }
                    _ => Some("other"),
                }
            } else {
                None
            }
        } else {
            None
        };

        let outlives = outlives_set
            .into_iter()
            .map(|(longer, shorter)| OutlivesRec { longer, shorter })
            .collect();
        let name = tcx.item_name(did).as_str().to_string();
        fns.push(FnRec {
            def: key,
            rust_path: tcx.def_path_str(did),
            owner_adt: meta.owner_adt.map(|o| def_key(tcx, o)),
            name,
            is_safe: sig.safety() == Safety::Safe,
            is_const: tcx.is_const_fn(did),
            is_async: tcx.asyncness(did).is_async(),
            is_variadic: sig.c_variadic(),
            abi: abi_label(sig.abi()),
            lifetimes: scope.lt_names,
            outlives,
            type_params: scope.ty_names,
            type_outlives_static: ty_static_set.into_iter().collect(),
            type_bounds,
            has_const_params: scope.has_const_params,
            has_unmodeled_predicates: has_unmodeled,
            params,
            ret,
            self_kind,
        });
    }

    let mut traits = Vec::with_capacity(trait_dids.len());
    for (&key, &tdid) in &trait_dids {
        traits.push(extract_trait(tcx, key, tdid, &mut arena)?);
    }

    let crates: Vec<CrateRec> = crate_names
        .into_iter()
        .map(|(scid, name)| {
            let alias = root_alias_by_scid.get(&scid).cloned();
            let is_root = alias.is_some();
            CrateRec {
                stable_crate_id: scid,
                name,
                alias,
                is_root,
            }
        })
        .collect();
    let export_list: Vec<ExportRec> = exports.into_values().collect();
    let target = tcx.sess.opts.target_triple.tuple().to_string();
    let ptr_bits = u16::try_from(tcx.data_layout.pointer_size().bits())
        .map_err(|_| "pointer width does not fit u16".to_string())?;

    Ok(write_json(
        build,
        &target,
        ptr_bits,
        &crates,
        &arena.nodes,
        &adts,
        &fns,
        &traits,
        &export_list,
        &layouts,
    ))
}

fn write_def_key(w: &mut JsonWriter, k: DefKey) {
    w.begin_obj();
    w.field_str("stable_crate_id", &hex16(k.stable_crate_id));
    w.field_str("local_hash", &hex16(k.local_hash));
    w.end_obj();
}

fn write_region(w: &mut JsonWriter, r: &RustRegion) {
    w.begin_obj();
    match r {
        RustRegion::Static => w.field_str("kind", "static"),
        RustRegion::Param(index) => {
            w.field_str("kind", "param");
            w.field_u32("index", *index);
        }
        RustRegion::Erased => w.field_str("kind", "erased"),
        RustRegion::Unsupported(reason) => {
            w.field_str("kind", "unsupported");
            w.field_str("reason", reason);
        }
    }
    w.end_obj();
}

fn write_ty(w: &mut JsonWriter, t: &RustTy) {
    w.begin_obj();
    match t {
        RustTy::Unit => w.field_str("kind", "unit"),
        RustTy::Never => w.field_str("kind", "never"),
        RustTy::Bool => w.field_str("kind", "bool"),
        RustTy::Char => w.field_str("kind", "char"),
        RustTy::Str => w.field_str("kind", "str"),
        RustTy::Int { signed, bits } => {
            w.field_str("kind", "int");
            w.field_bool("signed", *signed);
            w.field_u16("bits", *bits);
        }
        RustTy::Isize => w.field_str("kind", "isize"),
        RustTy::Usize => w.field_str("kind", "usize"),
        RustTy::Float { bits } => {
            w.field_str("kind", "float");
            w.field_u16("bits", *bits);
        }
        RustTy::Ref {
            region,
            mutable,
            inner,
        } => {
            w.field_str("kind", "ref");
            w.key("lifetime");
            write_region(w, region);
            w.field_bool("mutable", *mutable);
            w.field_u32("inner", *inner);
        }
        RustTy::Slice { elem } => {
            w.field_str("kind", "slice");
            w.field_u32("elem", *elem);
        }
        RustTy::Array { elem, len } => {
            w.field_str("kind", "array");
            w.field_u32("elem", *elem);
            w.field_u64("len", *len);
        }
        RustTy::Tuple { items } => {
            w.field_str("kind", "tuple");
            w.key("items");
            w.begin_arr();
            for &id in items {
                w.u32_val(id);
            }
            w.end_arr();
        }
        RustTy::Adt { def, regions, args } => {
            w.field_str("kind", "adt");
            w.key("def");
            write_def_key(w, *def);
            w.key("regions");
            w.begin_arr();
            for r in regions {
                write_region(w, r);
            }
            w.end_arr();
            w.key("args");
            w.begin_arr();
            for &a in args {
                w.u32_val(a);
            }
            w.end_arr();
        }
        RustTy::Param { index, name } => {
            w.field_str("kind", "param");
            w.field_u32("index", *index);
            w.field_str("name", name);
        }
        RustTy::DynTrait {
            def,
            region,
            send,
            sync,
        } => {
            w.field_str("kind", "dyn_trait");
            w.key("def");
            write_def_key(w, *def);
            w.key("lifetime");
            write_region(w, region);
            w.field_bool("send", *send);
            w.field_bool("sync", *sync);
        }
        RustTy::DynFn {
            kind,
            region,
            params,
            ret,
        } => {
            w.field_str("kind", "dyn_fn");
            w.field_str("fn_kind", kind);
            w.key("lifetime");
            write_region(w, region);
            w.key("params");
            w.begin_arr();
            for &p in params {
                w.u32_val(p);
            }
            w.end_arr();
            w.field_u32("ret", *ret);
        }
        RustTy::Unsupported { reason } => {
            w.field_str("kind", "unsupported");
            w.field_str("reason", reason);
        }
    }
    w.end_obj();
}

fn write_field(w: &mut JsonWriter, f: &FieldRec) {
    w.begin_obj();
    w.field_str("name", &f.name);
    w.field_u32("ty", f.ty);
    w.field_bool("is_tuple_field", f.is_tuple_field);
    w.end_obj();
}

#[allow(clippy::too_many_arguments)]
fn write_json(
    build: &BuildInfo,
    target: &str,
    ptr_bits: u16,
    crates: &[CrateRec],
    types: &[RustTy],
    adts: &[AdtRec],
    fns: &[FnRec],
    traits: &[TraitRec],
    exports: &[ExportRec],
    layouts: &[LayoutRec],
) -> String {
    let mut w = JsonWriter::with_capacity(64 * 1024);
    w.begin_obj();
    w.field_u32("schema_version", 1);

    w.key("toolchain");
    w.begin_obj();
    w.field_str("rustc_commit", build.commit);
    w.field_str("rustc_release", build.release);
    w.field_str("host", build.host);
    w.field_str("target", target);
    w.field_str("llvm_version", build.llvm_version);
    w.field_u16("pointer_width_bits", ptr_bits);
    w.end_obj();

    w.key("crates");
    w.begin_arr();
    for c in crates {
        w.begin_obj();
        w.field_str("stable_crate_id", &hex16(c.stable_crate_id));
        w.field_str("name", &c.name);
        w.field_opt_str("alias", c.alias.as_deref());
        w.field_bool("is_root", c.is_root);
        w.end_obj();
    }
    w.end_arr();

    w.key("types");
    w.begin_arr();
    for t in types {
        write_ty(&mut w, t);
    }
    w.end_arr();

    w.key("adts");
    w.begin_arr();
    for a in adts {
        w.begin_obj();
        w.key("def");
        write_def_key(&mut w, a.def);
        w.field_str("kind", a.kind);
        w.field_str("rust_path", &a.rust_path);
        w.key("lifetimes");
        w.begin_arr();
        for lt in &a.lifetimes {
            w.begin_obj();
            w.field_str("name", &lt.name);
            w.field_str("variance", lt.variance);
            w.field_str("loan", lt.loan);
            w.end_obj();
        }
        w.end_arr();
        w.key("outlives");
        w.begin_arr();
        for ol in &a.outlives {
            w.begin_obj();
            w.key("longer");
            write_region(&mut w, &ol.longer);
            w.key("shorter");
            write_region(&mut w, &ol.shorter);
            w.end_obj();
        }
        w.end_arr();
        w.key("type_params");
        w.begin_arr();
        for tp in &a.type_params {
            w.str_val(tp);
        }
        w.end_arr();
        w.field_bool("has_const_params", a.has_const_params);
        w.key("repr");
        w.begin_obj();
        w.field_bool("is_c", a.repr.is_c);
        w.field_bool("is_transparent", a.repr.is_transparent);
        w.field_bool("is_packed", a.repr.is_packed);
        w.field_bool("is_simd", a.repr.is_simd);
        w.field_bool("non_exhaustive", a.repr.non_exhaustive);
        w.end_obj();
        w.field_bool("is_sized", a.is_sized);
        w.field_bool("has_private_fields", a.has_private_fields);
        w.key("fields");
        w.begin_arr();
        for f in &a.fields {
            write_field(&mut w, f);
        }
        w.end_arr();
        w.key("variants");
        w.begin_arr();
        for v in &a.variants {
            w.begin_obj();
            w.field_str("name", &v.name);
            w.key("fields");
            w.begin_arr();
            for f in &v.fields {
                write_field(&mut w, f);
            }
            w.end_arr();
            w.field_bool("non_exhaustive", v.non_exhaustive);
            w.end_obj();
        }
        w.end_arr();
        w.key("markers");
        match &a.markers {
            Some(m) => {
                w.begin_obj();
                w.field_bool("copy", m.copy);
                w.field_bool("clone", m.clone);
                w.field_bool("needs_drop", m.needs_drop);
                w.field_bool("direct_drop", m.direct_drop);
                w.field_bool("freeze", m.freeze);
                w.field_bool("send", m.send);
                w.field_bool("sync", m.sync);
                w.end_obj();
            }
            None => w.null_val(),
        }
        w.end_obj();
    }
    w.end_arr();

    w.key("fns");
    w.begin_arr();
    for f in fns {
        w.begin_obj();
        w.key("def");
        write_def_key(&mut w, f.def);
        w.field_str("rust_path", &f.rust_path);
        w.key("owner_adt");
        match f.owner_adt {
            Some(o) => write_def_key(&mut w, o),
            None => w.null_val(),
        }
        w.field_str("name", &f.name);
        w.field_bool("is_safe", f.is_safe);
        w.field_bool("is_const", f.is_const);
        w.field_bool("is_async", f.is_async);
        w.field_bool("is_variadic", f.is_variadic);
        w.field_str("abi", &f.abi);
        w.key("lifetimes");
        w.begin_arr();
        for lt in &f.lifetimes {
            w.str_val(lt);
        }
        w.end_arr();
        w.key("outlives");
        w.begin_arr();
        for ol in &f.outlives {
            w.begin_obj();
            w.key("longer");
            write_region(&mut w, &ol.longer);
            w.key("shorter");
            write_region(&mut w, &ol.shorter);
            w.end_obj();
        }
        w.end_arr();
        w.key("type_params");
        w.begin_arr();
        for tp in &f.type_params {
            w.str_val(tp);
        }
        w.end_arr();
        w.key("type_outlives_static");
        w.begin_arr();
        for &idx in &f.type_outlives_static {
            w.u32_val(idx);
        }
        w.end_arr();
        w.key("type_bounds");
        w.begin_arr();
        for tb in &f.type_bounds {
            w.begin_obj();
            match tb {
                TypeBoundRec::Callback {
                    param,
                    kind,
                    params,
                    ret,
                } => {
                    w.field_str("kind", "callback");
                    w.field_u32("param", *param);
                    w.field_str("fn_kind", kind);
                    w.key("params");
                    w.begin_arr();
                    for &p in params {
                        w.u32_val(p);
                    }
                    w.end_arr();
                    w.field_u32("ret", *ret);
                }
                TypeBoundRec::Trait { param, trait_def } => {
                    w.field_str("kind", "trait");
                    w.field_u32("param", *param);
                    w.key("trait_def");
                    write_def_key(&mut w, *trait_def);
                }
            }
            w.end_obj();
        }
        w.end_arr();
        w.field_bool("has_const_params", f.has_const_params);
        w.field_bool("has_unmodeled_predicates", f.has_unmodeled_predicates);
        w.key("params");
        w.begin_arr();
        for p in &f.params {
            w.begin_obj();
            w.field_str("name", &p.name);
            w.field_u32("ty", p.ty);
            w.end_obj();
        }
        w.end_arr();
        w.field_u32("ret", f.ret);
        w.field_opt_str("self_kind", f.self_kind);
        w.end_obj();
    }
    w.end_arr();

    w.key("traits");
    w.begin_arr();
    for tr in traits {
        w.begin_obj();
        w.key("def");
        write_def_key(&mut w, tr.def);
        w.field_str("rust_path", &tr.rust_path);
        w.field_bool("is_safe", tr.is_safe);
        w.field_bool("has_generics", tr.has_generics);
        w.field_bool("has_assoc_items", tr.has_assoc_items);
        w.field_bool("has_unmodeled_supertraits", tr.has_unmodeled_supertraits);
        w.field_bool("requires_send", tr.requires_send);
        w.field_bool("requires_sync", tr.requires_sync);
        w.field_bool("requires_debug", tr.requires_debug);
        w.key("methods");
        w.begin_arr();
        for m in &tr.methods {
            w.begin_obj();
            w.field_str("name", &m.name);
            w.field_bool("is_safe", m.is_safe);
            w.field_bool("has_default", m.has_default);
            w.field_bool("has_generics", m.has_generics);
            w.field_bool("has_unmodeled_predicates", m.has_unmodeled_predicates);
            w.field_str("self_kind", m.self_kind);
            w.key("params");
            w.begin_arr();
            for p in &m.params {
                w.begin_obj();
                w.field_str("name", &p.name);
                w.field_u32("ty", p.ty);
                w.end_obj();
            }
            w.end_arr();
            w.field_u32("ret", m.ret);
            w.end_obj();
        }
        w.end_arr();
        w.end_obj();
    }
    w.end_arr();

    w.key("exports");
    w.begin_arr();
    for e in exports {
        w.begin_obj();
        w.field_str("crate_id", &hex16(e.crate_id));
        w.field_str("ns", &e.ns);
        w.field_str("name", &e.name);
        w.field_str("kind", e.kind);
        w.key("target");
        write_def_key(&mut w, e.target);
        w.field_str("rust_path", &e.rust_path);
        w.end_obj();
    }
    w.end_arr();

    w.key("layouts");
    w.begin_arr();
    for l in layouts {
        w.begin_obj();
        w.key("def");
        write_def_key(&mut w, l.def);
        w.field_u64("size", l.size);
        w.field_u32("align", l.align);
        w.key("field_offsets");
        w.begin_arr();
        for &off in &l.field_offsets {
            w.u64_val(off);
        }
        w.end_arr();
        w.end_obj();
    }
    w.end_arr();

    w.end_obj();
    w.into_string()
}
