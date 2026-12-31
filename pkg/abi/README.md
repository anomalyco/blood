# abi

`@derive(abi.C, abi.Metal, abi.Wgsl, abi.Hlsl)` layout calculation and prototype/header generation for C11, Metal, WGSL, and HLSL. Pure Blood (`caps: []`, no C sources).

## Files

- `scalar.blood`: shared `Scalar` and `IntRepr` enums
- `bridge_derive.blood`, `crossing.blood` — derive expansion and ABI crossing checks
- `c/syntax.blood` (`namespace abi.c`): shared C/C++ lexical, identifier, guard, declarator, and prelude helpers
- `c/header.blood`, `c/render.blood` (`namespace abi.c`): target-resolved `Header` IR, `WrapRule`, and C11/C++ header renderer (used by `abi.C` and `compiler/emit/cdylib_header.blood`)
- `c_header.blood`, `c_layout.blood`, `c_names.blood`, `c_proto.blood` — C11 layout, naming, prototypes, and header emission
- `shader_decl.blood`, `type_spell.blood` — shader buffer/struct declarations and type spelling

## Tests

```sh
blood check pkg/abi/
blood test pkg/abi/
```
