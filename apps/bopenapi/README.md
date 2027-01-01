# bopenapi

Deterministic OpenAPI 3.0/3.1 binding generator for Blood. Emits
`<stem>.openapi.blood` (models), `<stem>.client.blood` (typed `http.Call`
client), and a sorted SHA-256 `bopenapi.manifest`.

## CLI

    bopenapi generate --out DIR [options] <file>
    bopenapi check    --out DIR [options] <file>
    bopenapi --help
    bopenapi --version

Options: `--namespace NS`, `--stem NAME`, `--types-only`, `--max-schemas N`
(default `32768`).

Exit codes: `0` ok, `1` drift detected by `check`, `2` usage, non-UTF-8
argument, I/O, schema diagnostic, or refused unsafe path.

## Safety

Parses `argv` via `@derive(cli.Command)`, `cli.parse_versioned_bytes`, `cli.report`,
and `std.path.OsPath` (with `std.path.host_flavor()`), and rejects
empty paths, NUL/control bytes, invalid or keyword `--namespace` segments,
invalid or Windows-reserved `--stem` values, non-directory `--out`, input/output
collisions (by normalized path and `(dev, inode, inode_hi)`), and symlinks (via
`std.sys.Fs.lstat`, stripping trailing separators and checking ancestors) on the
input, `--out`, output files, or `bopenapi.manifest`.
Writes are atomic via `std.sys.Fs.write_atomic`.
