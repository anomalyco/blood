# Upgrading Blood

Pre-alpha; no backward compatibility before 1.0. Order: compiler, notes, lockfile, rewrites, checks (run `.Rename`/`.Note` before bumping; see 4).

## 1. Compiler and pin

```sh
blood update --check # 0 current/no rollout, 1 available, 2 error
blood update # stable; installs + sets default (POSIX)
blood toolchain use X.Y.Z # pin workspace.blood (or root package.blood)
```

- `blood update` flags: `--check`, `--offline` (plus non-store globals like `--json`; `--offline`/`BLOOD_OFFLINE=1` exits 2). `--check` also exits 0 when newer, paused, or outside a rollout cohort. POSIX updates only `~/.blood/toolchains/`, prints `UPGRADE.md` path if present, never edits `toolchain:`. Windows prints `install.ps1` steps.
- `blood toolchain`: `install|default|use <X.Y.Z>` (no `v`), `list`. Windows lacks `install`, auto-download, `default`. Env vars: `blood guide packages`.

## 2. Notes, API diff, and skill

Archives ship migrations and a stamped skill (also GitHub Release assets: `UPGRADE.md`, `api-diff.txt`):

| Platform | Default root | Migrations | Skill |
|---|---|---|---|
| Linux/macOS | `~/.blood/toolchains/v<X.Y.Z>/` | `share/migrations/{UPGRADE.md,api-diff.txt}` | `share/skill/` |
| Windows | `%LOCALAPPDATA%\Programs\Blood\` | `share/blood/migrations/{UPGRADE.md,api-diff.txt}` | `share/blood/skill/` |

Read `UPGRADE.md` and `api-diff.txt` first. Skill dir: `SKILL.md`, `references/`, `examples/`, `std.sig`, `pkg.sig`, `.version`; refresh local copies.

## 3. Packages

```sh
blood pkg update [NAME] # re-resolve all/one; rewrites package.lock only
blood pkg fetch # fetch and verify existing package.lock
```

- `source: .Blood` locks to active `refs/tags/v<X.Y.Z>` (no `@ref`/`--tag`/`--branch`/`--rev`). Run `blood pkg update` (`--dry-run`, `--offline`; refuses `--frozen`) after switching compilers.
- `blood pkg fetch` (`--offline`) never rewrites `package.lock`; `--frozen` verifies cache read-only, no network.

## 4. `blood rewrite`

```sh
blood rewrite --list # built-in passes (standalone; --json ok)
blood rewrite --pass NAME [--apply] [--in DIR]... # preview diff by default
blood rewrite RULES.blood [--apply] [--in DIR]... # declarative Migration file
```

- `--pass`/`RULES.blood`: Linux/macOS live filesystem only (Windows exits 2, even preview); repeatable relative `--in DIR`; `--json` ok. `--list` rejects other rewrite flags.
- `--pass` and pass-only `RULES.blood` fail closed per file on syntax errors (under `--apply`, earlier edits stay written).
- `--apply` needs a clean Git tree (untracked counts; commit prior edits or pass `--allow-dirty`; one untracked `RULES.blood` is allowed).

Idempotent passes:

| Pass | Rewrites |
|---|---|
| `namespace-semicolon` | Strips trailing `;` on top-level `namespace` lines |
| `explicit-visibility` | Adds `pub` to bare top-level items (not `test`/`impl`) and bare fields of non-`priv` structs |
| `bare-match-variant` | Drops empty `{}`/`{ .. }` on leading-dot variants in `match`, `is`, `let ... else` |
| `callable-type` | Pipe closure types to arrow (`A -> R`); drops redundant single-param parens |
| `attribute-syntax` | `=`-keyed attr args (`@target(os = "linux")`) to `:`; drops empty `@attr()` parens |

**Do not run `flip-visibility` yet:** reserved one-shot, non-idempotent cutover for private-by-default (adds `pub` as above, deletes `priv` on those items/fields). Never run early or twice.

`RULES.blood` (`Migration` data; `schema_version` defaults to `1`; optional `origin` on `.Rename`/`.Note`: `.Std`, `.Blood`, `.Workspace`, `.Git`):

```text
Migration { rules: [
  .Rename { from: "cache.Old", to: "cache.New", origin: .Blood }
  .Note { symbol: "cache.gone", message: "use cache.New", origin: .Blood }
  .Pass { name: "namespace-semicolon" }
] }
```

- `.Rename`/`.Note` match currently staged public symbols and silently skip absent ones: run while old symbols exist (before steps 1 and 3 for `.Std`/`.Blood`; before step 3 for `.Git`). `.Rename` re-stages in memory (blocked moves exit 1, nothing written); `.Pass` runs after `.Rename` without re-staging.
- Not shipped: top-level `to:`, `.Replace`, `--to`. Dot-calls (`x.method()`) are not rewritten: they block unpaired local moves and emit notes on external/merge rules (same-name paired owner+companion moves stay allowed).

## 5. `blood lint --fix` and verify

```sh
blood lint --fix --dry-run # preview (--dry-run requires --fix)
blood lint --fix # writes after in-memory re-check
```

- Writes immediately (no clean-tree check); aborts if overlay check fails. `--frozen` rejects `--fix` without `--dry-run`.
- Autofixable (4): `redundant_self_copy`, `needless_clone` (read-borrow advice gated out), `dead_provide_arena`, `needless_get_cloned`. `unmarked_copy` excluded (`@derive(Copy)` changes ownership).
- Finish: `blood test`, `blood check`, `blood lint` (`blood build` for binaries).
