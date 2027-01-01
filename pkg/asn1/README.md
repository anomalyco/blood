# asn1

> **EARLY PRE-ALPHA and UNAUDITED. Do not use in production.** APIs will change
> without notice. The PBES2 encryption and decryption support in particular has
> not been independently audited; do not rely on it to protect real secrets.

Pure-Blood ASN.1 DER/BER reader, strict DER writer, OID helpers, RFC 7468 PEM,
key containers, and PBES2 encrypted PKCS#8 (`caps: []`, zero FFI, zero
dependencies).

## API

```blood
let spki = asn1.parse_spki(der)?
let public_key: [u8] = spki.public_key.slice(der)
let pem = asn1.pem_encode("PUBLIC KEY", der)?
```

- **Tags, spans and errors:** `Tag` (`Class`, constructed bit, number),
`Span`, `Any`, `BitString` and `DateTime`. Failures are `asn1.Error { kind,
at }` with a typed `Error.Kind` and a byte offset into the source or value
body.
- **DER/BER reader:** `Reader.new(src, rules, max_depth)` defaults to strict
DER (`.Der`) and a nesting cap of 64; `.Ber` accepts indefinite-length
constructed values with an EOC terminator while still rejecting non-minimal
tags and lengths in DER. `read_any`, `expect`, `read_sequence`,
`read_set`, `read_bool`, `read_int_bytes`, `read_uint_bytes`,
`read_int_u64`, `read_int_i64`, `read_null`, `read_oid`, `read_octet_string`
(plus the constructed-segment `read_octet_string_owned`), `read_bit_string`
(plus `read_bit_string_owned`), the string/time readers, and optional
`[n] EXPLICIT`/`IMPLICIT` helpers all enforce the depth cap without
recursing on untrusted nesting. `is_canonical_set_of` checks SET OF order.
- **DER writer:** `Writer` emits canonical DER only: minimal tag and length
encodings, minimal two's-complement integers, validated strings and times, and
`write_set_of` for canonical SET OF sorting. `Writer.wipe` zeroes and clears
the buffer.
- **OIDs:** `oid_validate`, `oid_encode`, `oid_decode`, `oid_parse`,
`oid_format` and `oid_encode_arc_bytes` handle canonical base-128 contents
including arbitrary-length arc magnitudes, with per-arc caps of 256 bytes and 320
decimal digits so untrusted subidentifiers cannot trigger quadratic work. Constants
cover ed25519, EC public
key, P-256/P-384/P-521, RSA encryption, RSASSA-PSS, MGF1, SHA-1/256/384/512,
PBES2, PBKDF2, HMAC-SHA-1/256/384/512, and AES-128/192/256-CBC.
- **PEM (RFC 7468):** `pem_decode_all` reads every block while ignoring
explanatory text outside armor, `pem_decode` requires exactly one block with
blank outside text, and `pem_decode_label` selects blocks by label.
`pem_encode` and `pem_encode_str` write 64-column armor with LF or CRLF line
endings. Labels and base64 are validated strictly.
- **Key containers:** `parse_spki`/`encode_spki` (SubjectPublicKeyInfo),
`parse_pkcs8`/`encode_pkcs8` (PKCS#8 PrivateKeyInfo and RFC 5958
OneAsymmetricKey), `parse_encrypted_pkcs8`/`encode_encrypted_pkcs8`,
`parse_sec1_ec_private_key`/`encode_sec1_ec_private_key`,
`parse_rsa_public_key`/`encode_rsa_public_key`,
`parse_rsa_private_key`, and `parse_rsa_pss_params`/`encode_rsa_pss_params`
(with RFC 8017 defaults, rejecting explicit DEFAULT fields and non-MGF1 mask
generation on parse). Parsed values borrow spans into the caller's source
buffer; encoder parameters take `Option<[u8]>` (`.None` omits the parameters
field), and `wrap_sec1_in_pkcs8` and `wrap_rsa_pkcs1_in_pkcs8` add PKCS#8 wrappers.
- **PBES2 (RFC 8018):** `parse_pbes2_params`, `pbes2_decrypt` and
`pbes2_encrypt` implement PBKDF2 with HMAC-SHA-1/256/384/512 and
AES-128/192/256-CBC with PKCS#7 padding. `pbes2_decrypt` returns the decrypted
PrivateKeyInfo DER as a linear `std.crypto.Secret<Vec<u8>>` and enforces a
default cap of 1,000,000 iterations (override with `max_iterations`). Decrypt
or unpad failure returns `Error.Kind.DecryptionFailed`; callers must not
distinguish it from subsequent DER-parse failures on untrusted ciphertexts and
should report one generic failure externally. `parse_pbes2_params` rejects an
explicitly encoded DEFAULT PRF field (X.690 section 11.5), and `pbes2_encrypt`
omits the default PRF on encode and takes a caller-supplied salt (1 to 1024
bytes) and 16-byte IV. AES, HMAC and PBKDF2 are private to this package; key
schedules, hash states and rejected plaintext are wiped before return.

## Limitations

Key and PEM parsing covers the container formats listed above only: no X.509
certificate validation, signature verification, key agreement, PKCS#12, or CMS.
PBES2 supports only PBKDF2 with the four HMAC-SHA PRFs and AES-CBC with PKCS#7;
it does not support scrypt, Argon2, AES-GCM, or other ciphers. The PEM codec
validates labels and base64 but does not interpret payloads.

## Tests

```sh
blood check pkg/asn1/
blood test pkg/asn1/
```
