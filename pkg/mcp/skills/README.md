# `mcp.skills`

Pure-Blood, zero-unsafe, sans-I/O implementation of the MCP Skills extension
(`io.modelcontextprotocol/skills`, **beta**, SEP-2640) for MCP `2026-07-28` and later
(`namespace mcp.skills`, `caps: []`).

> **Status: beta.** This package tracks the beta `io.modelcontextprotocol/skills` specification
> (`skills/list`, `skills/get`, and optional `resources/directory/read`). Wire shapes and APIs may
> change as the upstream extension evolves.

## Overview

- **Capabilities:** `EXTENSION_ID`, `Capability`, `server_capability`, `server_extensions`,
  `client_capability`, `server_supports`, and `name_header_mappings`.
- **Types & validation:** `Skill`, `SkillResource`, `SkillResources` (`.Manifest` or `.Dynamic`),
  `SkillOrigin`, `SkillPage`, `SkippedSkill`, `SkillResult`, `DirectoryPage`, `VerifyLimits`,
  `validate_skill`, `digest_sha256`, `is_valid_digest`, `skill_root_uri`, `skill_name_from_uri`,
  and `is_directory`.
- **Client helpers (over `mcp.client.Client`):** `list_page`, `get`, `read_directory`,
  `decode_list`, `decode_get`, and `decode_directory`.
- **Read-time verification:** `verify_file` and `verify_resource_contents` (handles `.Text` UTF-8
  and `.Blob` standard base64 via `std.enc`, SHA-256 via `std.crypto.sha256` with constant-time
  `std.crypto.ct_eq`, and YAML 1.2.2 Core Schema frontmatter comparison via `pkg/yaml`).
- **Server helpers (over `mcp.Session` + `mcp.RawRequest`):** `Registry`, `Registry.Config`, and
  `handle_request` (returns `false` for unrelated methods so callers can chain other extensions).

## Design decisions and trade-offs

- **Strictly layered on public APIs (`caps: []`):** `mcp.skills` composes solely over the public
  surfaces of `pkg/mcp` (`Session.Config.extensions`, `Event.Request`, `Session.reply_raw`,
  `Session.reply_error`), `pkg/mcp/client` (`Client.request`, `RequestOptions`, `CacheHint`),
  `pkg/jsonrpc`, and `pkg/yaml`. It requires no private hooks, sockets, filesystem access, or
  capabilities.
- **Base `resources` capability required:** `server_supports` returns `.None` unless the server
  declares both `capabilities.resources` (as a JSON object) and an inline
  `capabilities.extensions["io.modelcontextprotocol/skills"]` object, per the beta specification.
- **Lazy retrieval only:** `list_page`, `get`, and `read_directory` never prefetch `SKILL.md` or
  supporting files. Hosts fetch individual files on demand with `Client.read_resource` and verify
  each payload with `verify_resource_contents` or `verify_file`.
- **Explicit provenance (`SkillOrigin`):** a skill URI is scoped to the server that serves it.
  `SkillOrigin { server, uri }` pairs a host-assigned server label (never the server's
  self-reported `serverInfo.name`) with the skill URI and derives `Eq`, `Ord`, and `Hash` so hosts
  can key registries, approvals, and caches in `std.BTreeMap` without letting one server shadow
  another.
- **No automatic copying or execution:** this package never writes skill files into local
  filesystem-skill directories, never activates a skill on `resources/read`, and never grants
  `allowed-tools` or runs bundled scripts. Digests prove consistency with the server's own entry,
  not trustworthiness; hosts remain responsible for user approval and content-bound approval
  revocation when a manifest changes.
- **Strict duplicate-key rejection in frontmatter:** unlike general MCP JSON objects (which follow
  last-key-wins), `validate_skill` and `verify_file` reject duplicate decoded JSON keys anywhere
  inside `skill.frontmatter` (including nested objects) and disable duplicate YAML keys. Because
  frontmatter comparison is a trust and approval boundary, rejecting duplicates prevents parser
  differentials such as `{"allowed-tools":"Read","allowed-tools":"Bash"}`.
- **URI normalization, empty authorities, and case sensitivity:** URIs must be printable ASCII with
  no raw spaces, backslashes, `?`, or `#`, and a non-empty first segment after `://` (empty
  authorities such as `skill:///SKILL.md` are rejected). Path segments are strictly percent-decoded
  via `std.enc.percent_decode_bytes`, rejecting malformed escapes, decoded control/separator bytes,
  `.`/`..`, and double-encoded traversal/separator/control escapes. Manifest deduplication,
  file-vs-directory collision checks, and `SKILL.md` identity checks run on decoded segments.
  Deduplication is case-sensitive per URI semantics; hosts materializing skill files onto
  case-insensitive filesystems (such as macOS or Windows) must guard against case-only collisions
  (for example `a.md` and `A.md`) themselves.
- **External Agent Skills `name` charset:** `validate_skill` checks that `frontmatter.name` is
  non-empty and equals the decoded final `<skill-path>` segment, without hardcoding the external
  Agent Skills `name` character-set regex, because `skills.mdx` delegates skill format rules and
  future revisions to the Agent Skills specification.
- **Tolerant listing, strict `skills/get`:** `decode_list` skips invalid or over-limit entries and
  records them in `SkillPage.skipped` (matching `mcp.client.ToolPage`) so one malformed skill does
  not block the rest of a catalog, while never handing an invalid entry to the host. `decode_get`
  fails strictly and returns `SkillResult` to preserve `CacheHint` (`ttlMs`, `cacheScope`) and
  `_meta`.
- **No invented `Mcp-Name` mapping:** the beta specification defines no `Mcp-Name` header mapping
  for `skills/get` or `resources/directory/read`, so `name_header_mappings()` returns `[]` and
  `get` / `read_directory` leave `options.mcp_name` untouched to avoid `-32020` header-mismatch
  rejections on strict servers.
- **Deterministic, DoS-safe containers and YAML bounds:** `Registry` and all validation checks use
  `std.BTreeMap` and `std.BTreeSet` (never `std.Map`). Both JSON and YAML frontmatter enforce
  `max_frontmatter_bytes` and `max_frontmatter_depth`. YAML comparison rejects non-string map keys
  (including untagged plain scalars), mismatched or non-JSON tags, and non-finite floats, compares
  integers and floats symmetrically without rounding outside `[-2^53, 2^53]`, and bounds both alias
  expansions and total visited nodes.
- **Disabled `resources/directory/read`:** when `Registry.Config.directory_read` is `false`,
  `handle_request` answers `resources/directory/read` with `-32601` (Method not found) and returns
  `true`, since the method name is owned by this extension.
