# `tools/mutants`

Nightly-only, pure-Blood curated semantic mutation-testing runner. It has its own
`workspace.blood` outside the root workspace so PR builds and loads pay zero cost.

## Catalog format

`catalog.tsv` holds five tab-separated columns (blank lines and `#` comment lines are skipped):

```text
id	file	old	new	test
```

- `id`: unique lowercase identifier matching `[a-z0-9][a-z0-9_-]*`.
- `file`: normalized repo-relative non-test `.blood` source file (no `..`, no symlinks).
- `old`: single-line snippet that must occur **exactly once** in `file` (overlapping matches count).
- `new`: non-empty, single-line, compile-valid replacement differing from `old`.
- `test`: repo-relative `.blood` test file or directory (trailing `/`) passed to `blood test`.

## Usage

Build and run the runner's own unit tests (with a compiler that has a `std-store`):

```sh
(cd tools/mutants && blood test && blood build mutants.main -o /tmp/blood-mutants)
```

Validate the catalog without executing tests, or run it against a **disposable** checkout:

```sh
/tmp/blood-mutants --root . check
/tmp/blood-mutants --root . run --blood ./blood --test-timeout 120 --cmd-timeout 600
/tmp/blood-mutants --root . run --blood ./blood crypto_ct_eq_len_xor
```

`run` checks all selected entries first, runs the unmutated baseline across their unique `test`
targets, and then for each matched entry atomically writes the mutation, runs `blood check <file>`
followed by `blood --json test --fail-fast --timeout <SEC> <test>`, and atomically restores and
verifies the original bytes. Every child `blood` invocation forces `BLOOD_STD_STORE=0` so `std/`
mutations compile from the checkout instead of a sealed `std-store`. Because `SIGKILL` cannot run
the restore step, always run against a disposable checkout or worktree.

## Outcomes and exit codes

- `KILLED`: `blood check` passed and `blood test` exited 1 with `refused == 0` and at least one
  `Failed` or `Crash` observation.
- `SURVIVED`, `STALE` (missing path, symlink, 0 matches, or 2+ matches), `UNCOMPILABLE` (check
  failure or `refused > 0`), `TIMEOUT`, `NO_TESTS`, `ERROR`: all fail the run with exit code `1`.
- Exit code `0`: every selected mutant was `KILLED` (or matched uniquely for `check`).
- Exit code `2`: CLI usage error, malformed catalog, red baseline, or file-restore failure.
