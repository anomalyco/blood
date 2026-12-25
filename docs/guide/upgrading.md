# Upgrading Blood

Blood is pre-alpha with no backward compatibility before 1.0. Upgrade in order: compiler, notes, lockfile, rewrites, then checks.

## 1. Update the compiler and pin

```sh
blood update --check          # exit 0 current, 1 update available, 2 error
blood update                  # stable channel; installs and sets default (POSIX)
blood toolchain use X.Y.Z     # pin root workspace.blood (or standalone package.blood)
```

- `blood update` accepts only `--check` and `--offline` (`--offline` or `BLOOD_OFFLINE=1` exits 2). On Linux and macOS it updates only managed installs under `~/.blood/toolchains/`, prints the `UPGRADE.md` path when present, and never edits a project's `toolchain:` pin. On Windows it prints `install.ps1` instructions instead of replacing itself.
- `blood toolchain` also provides `install <X.Y.Z>`, `list`, and `default <X.Y.Z>` (no leading `v`). Windows does not support `install`, automatic downloads, or `default`. See `blood guide packages` for `BLOOD_TOOLCHAIN` and `BLOOD_TOOLCHAIN_AUTO`.

## 2. Read the release notes, API diff, and bundled skill

Each release archive ships migration files and a version-matched skill (`UPGRADE.md` and `api-diff.txt` are also uploaded as GitHub Release assets):

| Platform | Default install root | Migrations | Bundled skill |
|---|---|---|---|
| Linux / macOS | `~/.blood/toolchains/v<X.Y.Z>/` | `share/migrations/{UPGRADE.md,api-diff.txt}` | `share/skill/` |
| Windows | `%LOCALAPPDATA%\Programs\Blood\` | `share/blood/migrations/{UPGRADE.md,api-diff.txt}` | `share/blood/skill/` |

- Read `UPGRADE.md` for breaking changes and `api-diff.txt` for changed `std`/`pkg` signatures before editing code.
- `share/skill/` (Windows: `share/blood/skill/`) holds the stamped `SKILL.md`, `references/`, `examples/`, `std.sig`, `pkg.sig`, and `.version`. Refresh any copied local skill from it.

## 3. Relock and fetch packages

```sh
blood pkg update              # re-resolve all deps; rewrites package.lock only
blood pkg update NAME         # re-resolve one dep; add --dry-run or --offline
blood pkg fetch               # materialize and verify existing package.lock
```

- `source: .Blood` dependencies lock to the active compiler's exact tag (`refs/tags/v<X.Y.Z>`) and reject `@ref`, `--tag`, `--branch`, and `--rev`. Run `blood pkg update` after switching compiler versions; it refuses `--frozen`.
- `blood pkg fetch` accepts `--offline` and never rewrites `package.lock`. With `--frozen`, it verifies cached packages read-only without network access.

## 4. Migrate syntax with `blood rewrite`

```sh
blood rewrite --pass NAME                     # preview unified diff (default)
blood rewrite --pass NAME --apply             # write changes (clean Git tree required)
blood rewrite --pass NAME --in src --in tests # limit to relative dirs (repeatable)
```

- Linux and macOS on a live filesystem only; Windows exits 2 even when previewing. Supports `--json` and fails closed on syntax errors (so fix parse errors first).
- `--apply` requires a clean Git worktree (untracked files count as dirty) unless you pass `--allow-dirty`.

Idempotent passes (safe to re-run):

| Pass | Rewrites |
|---|---|
| `namespace-semicolon` | Strips trailing `;` on top-level `namespace` lines |
| `explicit-visibility` | Adds `pub` to bare top-level items (skipping `test`/`impl`) and bare fields of non-`priv` structs |
| `bare-match-variant` | Drops empty `{}` / `{ .. }` on leading-dot variant patterns in `match`, `is`, and `let ... else` |
| `callable-type` | Converts pipe closure types (`\|A\| -> R`) to arrow types (`A -> R`); drops redundant single-param parens |
| `attribute-syntax` | Converts `=`-keyed attribute args (`@target(os = "linux")`) to `:` and drops empty `@attr()` parens |

**Do not run `flip-visibility` yet.** It is a reserved, one-shot, non-idempotent cutover pass for the future private-by-default flip (it deletes explicit `priv` markers). Never run it before that flip or more than once.

## 5. Apply safe lint fixes and verify

```sh
blood lint --fix --dry-run    # preview only (--dry-run requires --fix)
blood lint --fix              # writes immediately after re-checking in memory
```

- Unlike `blood rewrite`, `blood lint --fix` writes immediately with no clean-tree check. It re-checks the edited overlay first and aborts without writing if the overlay is not clean. `--frozen` rejects `--fix` without `--dry-run`.
- Exactly 4 rules are autofixable: `redundant_self_copy`, `needless_clone` (read-borrow advice stays gated out), `dead_provide_arena`, and `needless_get_cloned`. `unmarked_copy` is not autofixed because adding `@derive(Copy)` changes a type's ownership contract.
- Finish with `blood test`, then `blood check` and `blood lint` (plus `blood build` for binaries).
