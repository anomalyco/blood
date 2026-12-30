# s3.sigv4

Pure-Blood AWS Signature Version 4 (`AWS4-HMAC-SHA256`) request header and presigned URL signing.
Zero FFI, `caps: []`, and a single dependency on `crypto`.

`sign` and `presign_url` declare `needs { crypto.Crypto }` for HMAC-SHA-256 key derivation and
signing. Provide a backend layer at the entry point (such as `crypto.awslc.Live`, or
`crypto.Unaudited` in tests). Unkeyed payload and canonical-request hashing use
`std.crypto.sha256`.

## Usage

```blood
let credentials = s3.sigv4.Credentials {
    access_key_id: "AKIAIOSFODNN7EXAMPLE",
    secret_access_key: std.Redacted.new("wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY"),
}
let scope = s3.sigv4.Scope { region_name: "us-east-1" }
let input = s3.sigv4.SignInput {
    method: "GET",
    path: "/test.txt",
    headers: [("host", "examplebucket.s3.amazonaws.com")],
    payload: s3.sigv4.hash_payload(b""),
    timestamp: std.time.parse_rfc3339("2013-05-24T00:00:00Z")?,
}
let signed = provide { crypto.Unaudited } {
    s3.sigv4.sign(credentials, scope, input)?
}
```

## Contracts

- **Paths:** `SignInput.path` is raw (unencoded), must start with `'/'`, and rejects CR, LF, NUL,
  `'?'`, and `'#'`. `PathEncoding.Single` (default, for S3) preserves `//` and `.`/`..` and
  percent-encodes each segment once with RFC 3986 unreserved bytes and uppercase hex.
  `PathEncoding.Double` collapses `//`, resolves `.`/`..`, encodes once for the returned URL in
  `presign_url`, and encodes twice for the canonical request.
- **Headers:** `headers` must contain a single non-empty `host`. Names are lowercased and sorted;
  values are trimmed, internal SP/HTAB runs collapse to a single SP, and duplicates merge with `,`
  in input order. `sign` supplies `x-amz-date`, `x-amz-content-sha256`, and optional
  `x-amz-security-token`, rejecting caller-supplied copies of those headers or `authorization`.
- **Presigned URLs:** `endpoint` must be `http://` or `https://` plus `host[:port]` (optional
  trailing `'/'`, no userinfo, path, query, or fragment) matching `host` case-insensitively.
  `expires` must be whole seconds in `1..=604_800`. Reserved `X-Amz-*` query keys are rejected.
- **Timestamps:** UTC timestamps are truncated to whole seconds; timestamps before
  `1970-01-01T00:00:00Z` fail with `Error.Kind.InvalidTimestamp`.
- **Secrets:** `Credentials` and `SignedHeaders` redact secrets, tokens, and `authorization` in
  `std.Show`. `Error` messages never echo secrets, tokens, or signatures. Intermediate signing keys,
  the signature buffer, the canonical request, and the string to sign are wiped via
  `std.crypto.Wipe.wipe_in_place`.
