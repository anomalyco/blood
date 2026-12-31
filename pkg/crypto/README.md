# crypto

> [!WARNING]
> **EARLY PRE-ALPHA and UNAUDITED. Do not use in production.** APIs will change.

Capability-free, swappable cryptography interface (`caps: []`, no FFI) built around the shareable
`crypto.Crypto` service, flat `crypto.Error`, fail-closed `crypto.Disabled`, and the opt-in
pure-Blood `crypto.Unaudited` layer.

## Wiring and capabilities

`crypto.Crypto` declares **no `default` layer** and is **not** included in `std.sys.Host`.
Callers must explicitly choose a backend at an entry point or test:

```blood
provide { crypto.Unaudited } {
    let tag = crypto.hmac.sha256(b"key", b"message")?
}
```

`crypto.Unaudited` delegates to `std.crypto` and is strictly unaudited pure Blood, not for
production; it fails `crypto.Error.Unsupported` for all RSA, P-256, and P-384 operations (no
unaudited pure-Blood RSA or ECDSA math). `crypto.Disabled` fails every fallible operation with
`crypto.Error.Unsupported` and returns `false` from `ed25519_verify`. Native or test backends
implement `crypto.Crypto` directly and may report `crypto.Error.Unsupported` or
`crypto.Error.Backend`.

`pkg/crypto` keeps `caps: []` (`test_caps: [.Scheduler]` is used only by its own concurrency test).
Key-generation helpers (`generate()`) and `Crypto.random_bytes` are intentionally omitted so
depending on `crypto` never pulls in `.Random`; callers obtain entropy from `std.sys.Random`, pass
the bytes to `from_bytes`, and wipe their temporary buffer.

`std.crypto` remains pure Blood for non-secret hashing (such as SHA-256, SHA-512, SHA-3, and
BLAKE2) and low-level primitives that do not need backend swapping.

## Sub-namespaces

| Namespace | Main items | Notes |
| --- | --- | --- |
| `crypto` | `Crypto`, `Disabled`, `Unaudited`, `Error` | Shareable service, fail-closed and opt-in layers, flat error enum |
| `crypto.hmac` | `sha256`, `sha384`, `sha512` | RFC 2104 HMAC returning fixed-size arrays |
| `crypto.pbkdf2` | `sha256`, `sha256_into` | RFC 8018 PBKDF2-HMAC-SHA-256 |
| `crypto.argon2` | `Variant`, `Params`, `hash`, `hash_into` | RFC 9106 Argon2 (v0x13) |
| `crypto.ed25519` | `SecretKey`, `PublicKey`, `Signature` | RFC 8032; `SecretKey` is linear |
| `crypto.aes_gcm` | `Key`, `Nonce` | AES-128/256-GCM (96-bit nonce, 128-bit tag) |
| `crypto.rsa` | `Digest`, `Padding`, `SecretKey`, `PublicKey` | PKCS#1 v1.5 and PSS (2048..=8192-bit, PKCS#8 DER); `SecretKey` is linear |
| `crypto.p256` | `SecretKey`, `PublicKey`, `Signature` | NIST P-256 ECDSA-SHA-256 (64 B IEEE P1363 `r \|\| s`); `SecretKey` is linear |
| `crypto.p384` | `SecretKey`, `PublicKey`, `Signature` | NIST P-384 ECDSA-SHA-384 (96 B IEEE P1363 `r \|\| s`, non-`Copy`); `SecretKey` is linear |

`ed25519.SecretKey`, `aes_gcm.Key`, `rsa.SecretKey`, `p256.SecretKey`, and `p384.SecretKey` are
`linear`, store key material in a heap-boxed `std.crypto.Secret<...>`, format as `"<REDACTED>"`
via `std.Show`, and must be consumed with `.wipe()`. `crypto.Error` carries no secret bytes or
messages.

## Argon2 parameter types

`crypto.argon2.Params` and `crypto.argon2.Variant` are decoupled from `std.crypto.Argon2*` so
`crypto.Crypto` and native backends do not depend on `std.crypto`'s Argon2 types, and to avoid
`Argon2*` name stutter inside `crypto.argon2`. `Params {}` uses the RFC 9106 section 4
second-recommended defaults (`Argon2id`, 65,536 KiB, 3 iterations, 4 lanes). Callers accepting
untrusted `mem_kib`, `iterations`, or `out_len` must enforce their own upper bounds, and 32-bit
targets such as `wasm32` must stay within linear-memory limits.
