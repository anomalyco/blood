# tls-audit-dump

> [!WARNING]
> **This is an audit helper for `std.crypto` and `pkg/tls`, which are early pre-alpha and not yet independently audited. Do not use them in production.**

Standalone pure-Blood tool that reproduces LLVM IR, a release binary with symbols, disassembly,
metadata, and `SHA256SUMS.txt` for `std.crypto` and `pkg/tls` verification harnesses (`binsec` or
`wycheproof`). It sits outside the root `workspace.blood` (`Workspace { members: ["."] }`) and has
no dependencies beyond `std`.

## Build, test, and run

```sh
set -eu
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM
(
  cd tools/tls-audit-dump
  BLOOD_LTO=off blood --db "$tmp/db" test
  BLOOD_LTO=off blood --db "$tmp/db" build tls_audit_dump.main -o "$tmp/tls-audit-dump"
)
"$tmp/tls-audit-dump" --dry-run audit-dump/preview
"$tmp/tls-audit-dump" audit-dump/binsec-default
```

Run from anywhere inside the repository, or pass `--root DIR` to point at a checkout explicitly.
`SHA256SUMS.txt` is computed in-process with `std.crypto.Sha256`; verify it independently with
`sha256sum -c SHA256SUMS.txt` (or `shasum -a 256 -c SHA256SUMS.txt`).

See [`pkg/tls/tls-audit-onboarding.md`](../../pkg/tls/tls-audit-onboarding.md) (Section 4.5) for
full usage, output layout, and inspection commands, or run `tls-audit-dump --help`.
