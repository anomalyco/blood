# tls.awslc

AWS-LC TLS 1.3 client and server backend (`namespace tls.awslc`) implementing
[`tls.Tls`](../service.blood) via `tls.awslc.Sys` and `tls.awslc.Live` over a minimal C11
memory-BIO shim (`tls_shim.c`).

## Platform and native dependency

- **Pinned prebuilt archives (`Ffi.archives`):** `linux-x64`, `linux-arm64`, `macos-arm64`,
  `macos-x64`, `windows-x64`, `ios-arm64`, `ios-sim-arm64`, and `android-arm64`, from
  [`anomalyco/awslc`](https://github.com/anomalyco/awslc) (`v5.19.0-1`). Statically links
  symbol-prefixed `libanomaly_awslc_ssl` and `libanomaly_awslc_crypto` (no system OpenSSL, no
  dynamic `libssl`/`libcrypto`, and shares the exact same cache entry as `crypto.awslc`).

## Usage

Opt into native FFI explicitly on the dependency edge and provide both `tls.awslc.Sys` and
`tls.awslc.Live` at an authorized root. `tls.Tls` has no default layer, and `tls.awslc` never
silently falls back to `tls.Unaudited` or plaintext.

```blood
Package {
    name: "my_app"
    caps: [.Fs, .Random]
    deps: [
        Dep { name: "tls", caps: [.Fs] },
        Dep { name: "tls.awslc", allow_ffi: true, caps: [.Fs, .Random] },
    ]
}
```

```blood
provide { tls.awslc.Sys, tls.awslc.Live } {
    // Call tls.Tls operations with an explicit tls.TrustStore and timestamp.
}
```

## Trust boundary and capabilities

- **`allow_ffi: true`:** `tls_shim.c`, `libanomaly_awslc_ssl`, and `libanomaly_awslc_crypto` run as trusted native code with
  full host process privileges. Blood does not sandbox foreign libraries. Blood code in this
  package uses zero `std.Unsafe`, keeps every `Sys` operation `priv fn`, lists the exact 19
  `blood_tls_*` symbols with no wildcards, and holds opaque `@repr(transparent)` native handles
  solely inside `Live`'s mutex-guarded `std.SlotMap` (which owns slot generations, lease exclusion,
  deferred close, and context teardown).
- **`caps: [.Fs, .Random]`:** `.Fs` is forwarded solely to satisfy
  `Dep { name: "tls", caps: [.Fs] }` (used by `TrustStore.system()`); `tls.awslc` never requests
  `std.sys.Fs` and never reads `openssl.cnf` or default CA files. `.Random` declares AWS-LC's
  OS-seeded DRBG.

## Behavior and limits

- **Client and server, TLS 1.3 only, sans-I/O:** sets both minimum and maximum protocol version to TLS
  1.3 over memory BIOs, disables session caching (`SSL_SESS_CACHE_OFF`) and `SSL_OP_NO_TICKET`
  (any TLS 1.3 `NewSessionTicket` sent by a server is absorbed and discarded without caching or
  resumption), and restricts cipher suites, groups, and handshake signature schemes to variants
  representable in `tls.CipherSuite`, `tls.Group`, and the 6 `tls.SigScheme` variants supported by AWS-LC (`EcdsaP256Sha256`, `EcdsaP384Sha384`, `Ed25519`, `RsaPssRsaeSha{256,384,512}`; `RsaPssPss*` is not supported by AWS-LC and is rejected if passed explicitly). Offered
  `signature_algorithms` also append `tls.SIG_CERT_ONLY` (`rsa_pkcs1_sha256`, `rsa_pkcs1_sha384`,
  `rsa_pkcs1_sha512`) for certificate chains, never accepted in TLS 1.3 `CertificateVerify`.
- **No automatic AEAD key rotation:** unlike `tls.Unaudited`, `tls.awslc.Live` does not
  automatically rotate AEAD traffic keys at `2^23` records. Callers on very long connections must
  call `Tls.update_keys`.
- **Idle records and queued `KeyUpdate` records:** like `tls.Unaudited`, `Live` rejects more than
  32 consecutive inbound records or post-handshake messages delivering no application data
  (`Rule.UnexpectedMessage` at `Phase.Connected`, reset on non-empty inbound data or non-empty
  `seal_pair`; shim-enforced rejections send no fatal alert). Because AWS-LC `v5.19.0` does not emit
  `SSL3_RT_INNER_CONTENT_TYPE`, unpadded empty application-data records (17-byte TLS 1.3 ciphertext)
  report `Data` with 0 bytes, while zero-padded empty application-data records report `Handled` (and
  still count toward the 32-record idle cap). `Live` flushes each `KeyUpdate(update_not_requested)`
  reply immediately and bounds the undrained
  `KeyUpdate` tail of `tx` to 32 records (864 B) rather than coalescing replies to 1 like
  `tls.Unaudited`, retiring the connection with `Rule.UnexpectedMessage` when a peer-requested reply
  would exceed that bound. Explicit `Tls.update_keys` calls (`.NotRequested` and `.Requested`) share
  the same 864 B tail bound: a pre-check before rotating the write key fails with
  `Rule.InternalError` and leaves the connection alive when `tx` cannot fit another 27 B record
  (drain `tx` before retrying), while unexpected oversized output after rotation skips draining,
  retires the connection, and fails with `Rule.InternalError`.
- **Server-side TLS 1.3:** `open_server` validates `ServerConfig` via `ServerConfig.validate`, loads Ed25519, P-256, P-384, and RSA (CRT) identities into one `SSL_CTX` per `tls.Server` (wiping `ServerConfig` on every exit path and freeing temporary `BIGNUM`s with `BN_clear_free`), disables session tickets (`SSL_CTX_set_num_tickets(0)`), selects identities by exact SNI then `*.` wildcard matching the client's `signature_algorithms` (falling back to `fallback` or failing `Rule.UnrecognizedName`), and selects ALPN in server-preference order (failing `Rule.NoApplicationProtocol` on no overlap). `accept` calls `SSL_new` and retains a reference to the native server context so `close_server` leaves already-accepted connections valid.
- **`seed` is ignored:** `open_client` and `accept` ignore `seed` because AWS-LC uses its own
  OS-seeded DRBG. It does not obey a mocked `std.sys.Random`.
- **No config, no default roots:** AWS-LC has no implicit `OPENSSL_CONF` / `openssl.cnf` loading
  and no `OSSL_LIB_CTX` or provider registry. Each connection gets its own `SSL_CTX` and explicit
  `X509_STORE`; the shim never calls default verify-path loaders, and clears `ERR_clear_error()` on
  entry and exit. Anchors come strictly from `TrustStore.anchors()`, and an empty store fails
  closed with `CertError.UnknownIssuer`.
- **SAN-only verification and explicit time:** checks `dNSName` and `iPAddress` SAN entries only
  (`X509_CHECK_FLAG_NEVER_CHECK_SUBJECT | X509_CHECK_FLAG_NO_PARTIAL_WILDCARDS`, no CN fallback),
  omits SNI for IPv4 and IPv6 literals, enables `X509_V_FLAG_PARTIAL_CHAIN` for pinned non-CA leaves
  and trusted intermediates, always rejects a `CA:TRUE` leaf at depth 0 (`CertError.CaAsLeaf` with
  unsent bytes discarded and no fatal alert, or `CertError.ExtendedKeyUsage` when its `keyUsage`
  lacks `digitalSignature`), and validates against `open_client`'s `now` timestamp (floored to whole
  Unix seconds).
- **SHA-256 leaf fingerprint pinning (`VerifyPolicy.PinLeafSha256`):** installs a custom AWS-LC
  verify callback (`SSL_CTX_set_custom_verify`) that hashes the exact wire DER bytes of the peer's
  leaf certificate (`SSL_get0_peer_certificates`) with `SHA256` and compares against the 32-byte pin
  with `CRYPTO_memcmp`. Works with self-signed certificates and an empty `TrustStore` (anchors are
  not loaded and intermediates are not walked), and skips `server_name` SAN matching while still
  sending DNS SNI. Rejects empty chains (`CertError.BadEncoding` at depth 0) and fingerprint
  mismatches (`CertError.UnknownIssuer` at depth 0, with `unknown_ca` alert) before client
  `Finished`, and still enforces `TrustStore.is_denied` on the
  exact wire-DER leaf (checked before draining `wbio`, discarding client `Finished` with no alert),
  the shim's certificate policy (X.509 v3, key/signature/curve allowlist, and unhandled critical
  extensions), the 32-certificate wire-chain cap, leaf usage policy (`CA:TRUE`, `nameConstraints`,
  `keyUsage`, `extKeyUsage`), validity window at
  `now` (`NotYetValid`, `Expired`), TLS 1.3 `CertificateVerify`, and `Finished`. Reports
  `PeerInfo.chain_len == 1`, `peer_certs() == [leaf]`, and `PeerInfo.unverified_fault == None`.
- **`TrustStore` deny-set check:** when `roots.has_denied()` is true, `step` checks every
  certificate in `SSL_get0_verified_chain` (leaf through anchor) with `TrustStore.is_denied` before
  draining the outbound BIO. On a match, unsent bytes (including the client `Finished` flight) are
  discarded with no fatal alert sent, the connection is marked failed, and `step` fails with
  `Error.Cert { fault: .UnknownIssuer, depth }`. AWS-LC does not backtrack to an alternate chain
  when the selected verified chain contains a denied certificate; it fails closed instead.
- **Single certificate parser and policy:** AWS-LC `v5.19.0` is the sole X.509 parser in
  `tls.awslc` (`live.blood` does not re-parse certificates in Blood). Wire-chain reads
  (`CHAIN_WIRE`, pinned leaves, and bypassed `peer_certs()`) copy exact wire bytes from
  `SSL_get0_peer_certificates`, and wire chains are capped at 32 entries (`Rule.ChainTooLarge` at
  `Phase.Certificate`). Every received wire `CRYPTO_BUFFER` (including unused extras, across all
  three `VerifyPolicy` modes) is checked for strict DER outer `Certificate` framing with AWS-LC
  `CBS` (outer `SEQUENCE`, non-empty `TBSCertificate` `SEQUENCE`, `AlgorithmIdentifier` with OID and
  at most one bounded strict-DER parameter TLV, non-empty primitive `BIT STRING` signature with 0
  unused bits, and no trailing bytes), and parsed wire certificates are checked for `i2d_X509`
  byte-equality against their wire bytes (the pinned leaf in `verify_pin_cb`, and every entry of
  `SSL_get_peer_cert_chain` in `extract_peer_info` for `Strict` and `DangerAcceptInvalidCerts`).
  Both `verify_record_cb` (including under `DangerAcceptInvalidCerts`) and `verify_pin_cb` enforce
  positive peer serial numbers of at most 20 DER content octets, non-empty issuer, `notBefore <=
  notAfter`, subject/critical-SAN rules, X.509 v3, RSA `2048..=8192` bits (divisible by 8, odd `n`,
  odd `e` in `65537..2^33`, or `3..2^33` on issuing trust anchors), EC P-256/P-384, Ed25519 (absent
  SPKI parameters), SHA-2/Ed25519 signature algorithms and `AlgorithmIdentifier` parameters (absent
  for Ed25519 and ECDSA, NULL or absent for PKCS#1, 64-byte Ed25519 signatures, RSA-PSS requiring
  matching SHA-2 digest, MGF1 hash, salt length, omitted default trailerField, and canonical DER;
  SHA-1 allowed only on issuing trust anchors), `EXFLAG_INVALID` rejection, and an explicit
  5-extension critical-extension allowlist (`basicConstraints`, `keyUsage`, `extKeyUsage`,
  `subjectAltName`, and `nameConstraints`; any other critical extension fails with
  `CertError.UnknownCriticalExtension`). When `DangerAcceptInvalidCerts` bypasses a verification
  fault, `extract_peer_info` also enforces certificate policy on every presented wire certificate
  (including unused extras) before draining client `Finished`, discarding unsent bytes with no fatal
  alert on unused-extra rejections.
  Non-minimal encodings deep inside `TBSCertificate` accepted by AWS-LC `d2i_X509` do not have 1:1
  parity with `tls.Unaudited`, malformed intermediate or extra wire entries rejected earlier by
  AWS-LC `d2i_X509` report `depth: 0` (entries caught by the `CBS` check report their wire index),
  and certificate policy rejections during verification emit a fatal alert without sending client
  `Finished`.
  RFC 8879 receive certificate compression is disabled when `SSL_OP_NO_RX_CERTIFICATE_COMPRESSION`
  is available.

## Verification

```sh
blood check pkg/tls/awslc/
blood lint pkg/tls/awslc/
blood test pkg/tls/awslc/awslc_tests.blood
```
