# `wit`

Pure-Blood, sans-I/O WebAssembly Interface Types (WIT) lexer, parser, AST, and semantic
resolver/validator (`namespace wit`, `caps: []`).

## Usage

```blood
let resolved = wit.resolve_str(
    "package example:greeter@0.1.0; interface greet { hello: func(name: string) -> string; } world app { export greet; }",
    "greeter.wit",
)?
let world_id = resolved.find_world(resolved.root, "app")
```

For multi-file packages and external dependencies, pass `PackageSource` values to `wit.resolve`:

```blood
let resolved = wit.resolve(root_pkg, [dep_pkg], wit.Options { features: .StableOnly })?
```

## Entry points

- `wit.lex(source, file = "", options = Options {})`: tokenizes WIT source, preserving `///` and
  `/** ... */` doc comments and ending with `Token.Kind.Eof`.
- `wit.parse(source, file = "", options = Options {})`: parses one `.wit` file into an unresolved
  `Document` with a flat `type_exprs` arena indexed by `TypeExprId`.
- `wit.resolve_str(source, file = "", options = Options {})`: parses, resolves, and validates a
  single WIT source string (including inline nested `package ns:name { ... }` blocks).
- `wit.resolve(root, deps = [], options = Options {})`: parses, resolves, and validates a
  multi-file root package and its dependency packages into an arena-indexed `Resolved`.
- `wit.encode_component(resolve, world, core_wasm, options = EncodeOptions {})`: wraps a core
  WebAssembly module implementing `world` into a binary WebAssembly component (version `0x0d`,
  layer `0x01`) with Canonical ABI flattening, signature checks, `canon lift`/`lower`, resource
  intrinsics, and shim/fixup indirection modules when needed.
- `wit.is_valid_ident(name)` / `wit.is_valid_package_segment(name)`: checks Component Model
  kebab-case `label` and lowercase package `words` rules.

## Scope and validation notes

- Supports packages (versioned via `pkg/semver`, multi-file, and inline nested `package { ... }`),
  file-scoped and item-scoped `use`, `interface` (named and inline), `world` (`import`, `export`,
  `import/export x: path;`, `include` with `with { ... }` renames, and transitive interface import
  elaboration), all primitive and compound types (`record`, `flags` up to 32 entries, `variant`,
  `enum`, `tuple`, `list<T>`, `list<T, N>` with `N > 0`, `option`, `result`, `map<K, V>`,
  `future`, `stream`, `error-context`), `resource` (`own`, `borrow`, fallible constructors,
  methods with implicit `self: borrow<r>`, static functions), `async func`, and `@since` /
  `@unstable` / `@deprecated` feature gates.
- Enforces Component Model strong name uniqueness (case- and hyphen-folded, including
  `[method]`/`[static]` and `r.r` collisions), lowercase package segments, cycle detection across
  types, interfaces, worlds, and packages (including qualified self-references), no `borrow` in function results or `future`/`stream` payloads, no `stream<char>`, and no
  handles in `map` values.
- Rejects control codes (except `\t`, `\n`, `\r`), bidirectional controls (`std.text.is_term_hazard`
  excluding `U+2028`/`U+2029`), Unicode-deprecated scalars (`U+0149`, `U+0673`, `U+0F77`, `U+0F79`,
  `U+17A3`, `U+17A4`, `U+206A..=U+206F`, `U+2329`, `U+232A`, `U+E0001`), and Unicode noncharacters.
  An optional single leading UTF-8 BOM (`U+FEFF`) is skipped.
- Feature gates verify `@since` XOR `@unstable`, `@deprecated` paired with one of them, no
  duplicates, `@since` only on versioned packages with `since <= package.version`, and optional
  omission of `@unstable` items under `FeatureMode.StableOnly`. Stricter cross-item `@since`
  containment/reference-version checks and experimental gated syntax (nested multi-segment
  namespaces, `@external-id`, `get`/`set` accessors, `union`) are not enabled.
- All maps use `std.BTreeMap` / `std.BTreeSet` (no hashing of untrusted identifiers) and all
  traversal/sorting passes are bounded by `Options` and iterative where graphs can be deep.

- `encode_component` covers the synchronous Component Model MVP (all primitives, `record`,
  `variant`, `list<T>`, `tuple`, `flags`, `enum`, `option`, `result`, `resource`, `own`, `borrow`,
  and UTF-8/UTF-16/Latin-1+UTF-16 strings). Post-MVP constructs (`async func`, `future`, `stream`,
  `error-context`, `map`, `list<T, N>`, `memory64`, shared memory, and non-function core imports)
  return `Error.Kind.Unsupported`.
