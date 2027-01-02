# crypto

> [!WARNING]
> **EARLY PRE-ALPHA and UNAUDITED. Do not use in production.** APIs will change.

Capability-free, swappable cryptography interface (`caps: []`, no FFI) built around the shareable
`crypto.Crypto` service (32 operations), flat `crypto.Error`, fail-closed `crypto.Disabled`, and
the opt-in pure-Blood `crypto.Unaudited` layer.

## Wiring and capabilities

`crypto.Crypto` declares **no `default` layer** and is **not** included in `std.sys.Host`.
Callers must explicitly choose a backend at an entry point or test:

```blood
provide { crypto.Unaudited } {
    let tag = crypto.hmac.sha256(b"key", b"message")?
}
```

`crypto.Unaudited` delegates to `std.crypto` and is strictly unaudited pure Blood, not for
production; it fails `crypto.Error.Unsupported` for all RSA, P-256, P-384, and P-521 operations
(including prehash signing, prehash verification, P-521 key generation, and P-521 ECDH; no
unaudited pure-Blood RSA or ECDSA math). `crypto.Disabled` fails every fallible operation with
`crypto.Error.Unsupported` and returns `false` from `ed25519_verify`. Native or test backends implement `crypto.Crypto` directly
and may report `crypto.Error.Unsupported` or `crypto.Error.Backend`.

The service exposes symmetric primitives, RSA (message and precomputed-digest signing and
verification with `Pkcs1v15`, `Pss`, explicit-salt `PssSalt(u32)`, or maximum-salt `PssMaxSalt`),
ECDSA over P-256, P-384, and P-521 (message and precomputed-digest signing and verification),
P-521 key generation, and P-521 ECDH. Prehash operations require a digest of the matching hash length
(32, 48, or 64 bytes for SHA-256, SHA-384, or SHA-512) and fail `crypto.Error.InvalidParams`
otherwise.

`pkg/crypto` keeps `caps: []`; its tests declare `test_caps: [.Scheduler]`. `crypto.Crypto` has no
`std.sys.Random` dependency and `Crypto.random_bytes` is intentionally omitted so depending on
`crypto` never pulls in `.Random`. `crypto.p521.SecretKey.generate()` routes through
`crypto.Crypto.p521_generate_into` (backends that draw OS entropy declare `.Random` themselves, as
`crypto.awslc` does), while `crypto.Unaudited` and `crypto.Disabled` fail it with
`crypto.Error.Unsupported`. The other key types construct from caller-supplied `from_bytes` input;
callers obtain entropy from `std.sys.Random`, pass the bytes to `from_bytes`, and wipe their
temporary buffer. Custom `crypto.Crypto` layers must implement `p521_generate_into`.

`std.crypto` remains pure Blood for non-secret hashing (such as SHA-256, SHA-512, SHA-3, and
BLAKE2) and low-level primitives that do not need backend swapping.

## Sub-namespaces

| Namespace | Main items | Notes |
| --- | --- | --- |
| `crypto` | `Crypto`, `Disabled`, `Unaudited`, `Error` | Shareable 32-operation service, fail-closed and opt-in layers, flat error enum |
| `crypto.hmac` | `sha256`, `sha384`, `sha512` | RFC 2104 HMAC returning fixed-size arrays |
| `crypto.pbkdf2` | `sha256`, `sha256_into` | RFC 8018 PBKDF2-HMAC-SHA-256 |
| `crypto.argon2` | `Variant`, `Params`, `hash`, `hash_into` | RFC 9106 Argon2 (v0x13) |
| `crypto.ed25519` | `SecretKey`, `PublicKey`, `Signature` | RFC 8032; `SecretKey` is linear |
| `crypto.aes_gcm` | `Key`, `Nonce` | AES-128/256-GCM (96-bit nonce, 128-bit tag) |
| `crypto.rsa` | `Digest`, `Padding`, `SecretKey`, `PublicKey` | PKCS#1 v1.5 and PSS (digest-length, explicit `PssSalt(u32)`, or `PssMaxSalt`), message and prehash signing, 2048..=8192-bit PKCS#8 DER; `SecretKey` is linear |
| `crypto.ecdsa` | `MAX_COORD_BYTES`, `MAX_DER_SIGNATURE_BYTES`, `scalar_valid`, `is_low_s`, `normalize_low_s`, `signature_is_low_s`, `signature_normalize_low_s`, `der_to_p1363`, `p1363_to_der` | Shared ECDSA scalar, low-S, and strict DER helpers |
| `crypto.p256` | `SecretKey`, `PublicKey`, `Signature` | NIST P-256 ECDSA-SHA-256 (64 B IEEE P1363 `r \|\| s`), message and prehash signing, DER and low-S helpers; `SecretKey` is linear |
| `crypto.p384` | `SecretKey`, `PublicKey`, `Signature` | NIST P-384 ECDSA-SHA-384 (96 B IEEE P1363 `r \|\| s`, non-`Copy`), message and prehash signing, DER and low-S helpers; `SecretKey` is linear |
| `crypto.p521` | `SecretKey`, `PublicKey`, `Signature`, `SharedSecret` | NIST P-521 ECDSA-SHA-512 and ECDH (132 B IEEE P1363 `r \|\| s`, 66 B scalar, 133 B SEC 1 point, non-`Copy`), `SecretKey.generate()` via `Crypto.p521_generate_into`, prehash signing, DER and low-S helpers; `SecretKey` and `SharedSecret` are linear |

`ed25519.SecretKey`, `aes_gcm.Key`, `rsa.SecretKey`, `p256.SecretKey`, `p384.SecretKey`,
`p521.SecretKey`, and `p521.SharedSecret` are `linear`, store key material in a heap-boxed
`std.crypto.Secret<...>`, format as `"<REDACTED>"` via `std.Show`, and must be consumed with
`.wipe()`. `crypto.Error` carries no secret bytes or messages.

## Argon2 parameter types

`crypto.argon2.Params` and `crypto.argon2.Variant` are decoupled from `std.crypto.Argon2*` so
`crypto.Crypto` and native backends do not depend on `std.crypto`'s Argon2 types, and to avoid
`Argon2*` name stutter inside `crypto.argon2`. `Params {}` uses the RFC 9106 section 4
second-recommended defaults (`Argon2id`, 65,536 KiB, 3 iterations, 4 lanes). Callers accepting
untrusted `mem_kib`, `iterations`, or `out_len` must enforce their own upper bounds, and 32-bit
targets such as `wasm32` must stay within linear-memory limits.
