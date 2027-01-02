/* Minimal C11 memory-BIO shim for pkg/tls/awslc (AWS-LC, TLS 1.3 client and server).
 *
 * Isolation and ownership properties:
 * - AWS-LC has no implicit config-file loading (no OPENSSL_CONF / openssl.cnf) and no OSSL_LIB_CTX
 *   or provider registry. Never calls SSL_CTX_set_default_verify_paths or
 *   X509_STORE_set_default_paths*.
 * - Creates one SSL_CTX per connection with an explicit X509_STORE populated solely by add_anchor.
 * - Returns opaque heap pointers owned exclusively by live.blood's mutex-guarded SlotMap, which
 *   enforces handle generations, single-caller exclusion per connection, deferred close, and
 *   context teardown only after every connection and in-flight open finishes.
 * - Never retains borrowed caller slice pointers past return, never prints, and never aborts/exits.
 * - Clears the thread-local AWS-LC error queue (ERR_clear_error) on entry and every exit path.
 */

#ifndef _POSIX_C_SOURCE
#define _POSIX_C_SOURCE 200809L
#endif

#include <limits.h>
#include <stdatomic.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include <openssl/asn1.h>
#include <openssl/bio.h>
#include <openssl/bn.h>
#include <openssl/bytestring.h>
#include <openssl/crypto.h>
#include <openssl/ec.h>
#include <openssl/ec_key.h>
#include <openssl/err.h>
#include <openssl/evp.h>
#include <openssl/objects.h>
#include <openssl/rsa.h>
#include <openssl/base.h>
#include <openssl/mem.h>
#include <openssl/pool.h>
#include <openssl/sha.h>
#include <openssl/ssl.h>
#include <openssl/x509.h>
#include <openssl/x509_vfy.h>
#include <openssl/x509v3.h>

#ifndef OPENSSL_IS_AWSLC
#error "pkg/tls/awslc requires AWS-LC headers"
#endif
#ifdef OPENSSL_NO_THREADS
#error "pkg/tls/awslc requires AWS-LC built with thread support"
#endif

enum {
    STATUS_OK = 0,
    STATUS_NEED_MORE = 1,
    STATUS_ESTABLISHED = 2,
    STATUS_DATA = 3,
    STATUS_HANDLED = 4,
    STATUS_PEER_CLOSED = 5,
    STATUS_SHUTDOWN_SENT = 6,

    STATUS_ERR_INVALID_ARG = -1,
    STATUS_ERR_NOMEM = -2,
    STATUS_ERR_STATE = -5,
    STATUS_ERR_BUF_TOO_SMALL = -6,
    STATUS_ERR_TLS = -7
};

enum {
    NAME_KIND_DNS = 0,
    NAME_KIND_IP4 = 1,
    NAME_KIND_IP6 = 2
};

enum {
    VERIFY_STRICT = 0,
    VERIFY_DANGER_ACCEPT_INVALID = 1,
    VERIFY_PIN_LEAF_SHA256 = 2
};

#define PIN_SHA256_LEN 32u

enum {
    CHAIN_PRIMARY = 0,
    CHAIN_VERIFIED = 1,
    CHAIN_WIRE = 2
};

enum {
    ERR_KIND_NONE = 0,
    ERR_KIND_CERT = 1,
    ERR_KIND_ALERT = 2,
    ERR_KIND_PROTOCOL = 3,
    ERR_KIND_TRUNCATED = 4
};

enum {
    PHASE_CLIENT_HELLO = 0,
    PHASE_SERVER_HELLO = 1,
    PHASE_ENCRYPTED_EXTENSIONS = 2,
    PHASE_CERTIFICATE = 3,
    PHASE_CERTIFICATE_VERIFY = 4,
    PHASE_FINISHED = 5,
    PHASE_CONNECTED = 6
};

enum {
    CERT_BAD_ENCODING = 0,
    CERT_NOT_VERSION3 = 1,
    CERT_UNSUPPORTED_KEY = 2,
    CERT_UNSUPPORTED_SIGNATURE = 3,
    CERT_BAD_SIGNATURE = 4,
    CERT_NOT_YET_VALID = 5,
    CERT_EXPIRED = 6,
    CERT_UNKNOWN_ISSUER = 7,
    CERT_NOT_CA = 8,
    CERT_CA_AS_LEAF = 9,
    CERT_PATH_LEN_EXCEEDED = 10,
    CERT_CHAIN_TOO_DEEP = 11,
    CERT_KEY_USAGE = 12,
    CERT_EXTENDED_KEY_USAGE = 13,
    CERT_UNKNOWN_CRITICAL_EXT = 14,
    CERT_NAME_MISMATCH = 15,
    CERT_NAME_CONSTRAINTS = 16
};

enum {
    RULE_BAD_RECORD = 0,
    RULE_RECORD_OVERFLOW = 1,
    RULE_BAD_RECORD_MAC = 2,
    RULE_SEQ_OVERFLOW = 3,
    RULE_UNEXPECTED_MESSAGE = 4,
    RULE_DECODE = 5,
    RULE_ILLEGAL_PARAMETER = 6,
    RULE_VERSION_DOWNGRADE = 7,
    RULE_UNSUPPORTED_EXTENSION = 8,
    RULE_MISSING_EXTENSION = 9,
    RULE_NO_APPLICATION_PROTOCOL = 10,
    RULE_NO_COMMON_SUITE = 11,
    RULE_NO_COMMON_SIGNATURE = 12,
    RULE_NO_COMMON_GROUP = 13,
    RULE_BAD_KEY_SHARE = 14,
    RULE_BAD_SIGNATURE_SCHEME = 15,
    RULE_BAD_CERTIFICATE_VERIFY = 16,
    RULE_BAD_FINISHED = 17,
    RULE_CHAIN_TOO_LARGE = 18,
    RULE_RENEGOTIATION = 19,
    RULE_BAD_CHANGE_CIPHER_SPEC = 20,
    RULE_INTERNAL_ERROR = 21,
    RULE_UNRECOGNIZED_NAME = 22
};

enum {
    KEY_KIND_ED25519 = 0,
    KEY_KIND_P256 = 1,
    KEY_KIND_P384 = 2,
    KEY_KIND_RSA = 3
};

enum {
    STATE_INIT = 0,
    STATE_HANDSHAKING = 1,
    STATE_ESTABLISHED = 2,
    STATE_CLOSED = 3,
    STATE_FAILED = 4
};

#define MAX_PLAIN_RECORD 16384u
#define MAX_WRITE_CHUNK (MAX_PLAIN_RECORD * 64u)
#define MAX_DNS_LEN 253u
#define MAX_ALPN_PROTO_LEN 255u
#define MAX_CERT_LIST_BYTES 65536L
/* Matches pkg/tls X509_MAX_DEPTH = 8 (1 leaf + up to 7 intermediates below the anchor). */
#define MAX_VERIFY_DEPTH 7
#define MAX_SIG_SCHEMES 6u
#define MAX_GROUPS 3u
/* Matches pkg/tls HS_MAX_CERTS = 32 (max entries in one TLS 1.3 Certificate message). */
#define HS_MAX_CERTS 32u
/* Matches pkg/tls/rsa.blood certificate key bounds. */
#define RSA_MIN_BITS 2048
#define RSA_MAX_BITS 8192
#define RSA_MIN_E 65537u
#define RSA_ANCHOR_MIN_E 3u
#define RSA_E_MAX_BITS 33u
/* Matches pkg/tls HS_MAX_IDLE = 32 (consecutive zero-data records or messages). */
#define MAX_IDLE_RECORDS 32u

static const char TLS13_CIPHERSUITES[] =
    "TLS_AES_128_GCM_SHA256:TLS_AES_256_GCM_SHA384:TLS_CHACHA20_POLY1305_SHA256";
/* Matches tls.SIG_CERT_ONLY (RFC 8446 section 4.2.3): offered for certificate signatures only;
 * AWS-LC and map_peer_sig_scheme both reject RSASSA-PKCS1-v1_5 in TLS 1.3 CertificateVerify. */
static const uint16_t CERT_ONLY_SIGALGS[3] = {
    SSL_SIGN_RSA_PKCS1_SHA256,
    SSL_SIGN_RSA_PKCS1_SHA384,
    SSL_SIGN_RSA_PKCS1_SHA512,
};

typedef struct {
    uint32_t kind;
    uint32_t code;
    uint32_t phase;
    uint32_t depth;
} raw_error;

typedef struct {
    uint64_t consumed;
    uint64_t tx_pending;
    int64_t not_after;
    uint32_t verified_count;
    uint32_t chain_len;
    uint16_t suite_code;
    uint16_t group_code;
    uint16_t scheme_code;
    uint16_t alpn_len;
    uint32_t wire_count;
    uint16_t has_unverified_fault;
    uint16_t unverified_fault;
} raw_step_out;

typedef struct {
    uint64_t consumed;
    uint64_t plain_len;
    uint64_t tx_pending;
    uint32_t has_pending;
    uint32_t peer_closed;
} raw_open_out;

_Static_assert(sizeof(void *) <= sizeof(uint64_t), "opaque handle fits in u64");
_Static_assert(sizeof(raw_error) == 16u, "raw_error ABI size");
_Static_assert(sizeof(raw_step_out) == 48u, "raw_step_out ABI size");
_Static_assert(offsetof(raw_step_out, suite_code) == 32u, "raw_step_out suite_code offset");
_Static_assert(offsetof(raw_step_out, wire_count) == 40u, "raw_step_out wire_count offset");
_Static_assert(sizeof(raw_open_out) == 32u, "raw_open_out ABI size");

typedef struct blood_tls_ctx {
    uint8_t alive;
} blood_tls_ctx;

typedef struct {
    uint8_t *bytes;
    size_t len;
} srv_name;

typedef struct {
    uint32_t key_kind;
    X509 *leaf;
    X509 **chain;
    size_t chain_count;
    EVP_PKEY *pkey;
    srv_name *names;
    size_t name_count;
} srv_identity;

typedef struct blood_tls_server {
    atomic_size_t refs;
    SSL_CTX *ssl_ctx;
    srv_identity *ids;
    size_t id_count;
    size_t fallback;
    uint8_t has_fallback;
    uint8_t *alpn_wire;
    size_t alpn_len;
} blood_tls_server;

static void server_release(blood_tls_server *srv);

typedef struct blood_tls_conn {
    blood_tls_server *server; /* retained ref for server connections; NULL for clients */
    SSL_CTX *ssl_ctx;         /* owned for client connections; NULL for servers */
    SSL *ssl;
    BIO *rbio; /* owned by ssl once SSL_set_bio runs */
    BIO *wbio; /* owned by ssl once SSL_set_bio runs */
    STACK_OF(X509) *bypassed_chain; /* owned; retained for deny checks when verify_result != OK */
    uint8_t *alpn_wire;
    size_t alpn_len;
    int verify_err;
    int bypassed_verify_err;
    int64_t now_secs;
    uint8_t pin_sha256[PIN_SHA256_LEN];
    uint8_t verify_depth;
    uint8_t allow_invalid_certs;
    uint8_t has_pin;
    uint8_t pin_verified;
    uint8_t unverified;
    uint8_t chain_too_large;
    uint8_t rx_alert_seen;
    uint8_t rx_alert_code;
    uint8_t saw_app_header;
    uint8_t saw_non_app;
    uint8_t saw_rx_record;
    uint8_t hs_phase;
    uint8_t is_server;
    uint8_t has_srv_err;
    uint8_t srv_err_rule;
    uint8_t rx_hs_msgs; /* saturated at MAX_IDLE_RECORDS + 1u */
    uint8_t idle;
    uint8_t peer_closed;
    uint8_t state;
} blood_tls_conn;

static void leave_ssl(void) {
    ERR_clear_error();
}

static void set_proto_err(raw_error *err, uint32_t rule, uint32_t phase) {
    if (err == NULL) return;
    err->kind = ERR_KIND_PROTOCOL;
    err->code = rule;
    err->phase = phase;
    err->depth = 0u;
}

static void set_cert_err(raw_error *err, uint32_t fault, uint32_t depth) {
    if (err == NULL) return;
    err->kind = ERR_KIND_CERT;
    err->code = fault;
    err->phase = PHASE_CERTIFICATE;
    err->depth = depth > 255u ? 255u : depth;
}

static void set_alert_err(raw_error *err, uint8_t code, uint32_t phase) {
    if (err == NULL) return;
    err->kind = ERR_KIND_ALERT;
    err->code = (uint32_t)code;
    err->phase = phase;
    err->depth = 0u;
}

static void clear_err(raw_error *err) {
    if (err != NULL) memset(err, 0, sizeof(*err));
}

static void ctx_destroy(blood_tls_ctx *ctx) {
    if (ctx == NULL) return;
    ERR_clear_error();
    OPENSSL_cleanse(ctx, sizeof(*ctx));
    free(ctx);
}

static void conn_destroy(blood_tls_conn *c) {
    if (c == NULL) return;
    if (c->wbio != NULL) (void)BIO_reset(c->wbio);
    if (c->bypassed_chain != NULL) sk_X509_pop_free(c->bypassed_chain, X509_free);
    if (c->ssl != NULL) SSL_free(c->ssl);
    if (c->ssl_ctx != NULL) SSL_CTX_free(c->ssl_ctx);
    if (c->server != NULL) server_release(c->server);
    if (c->alpn_wire != NULL) {
        OPENSSL_cleanse(c->alpn_wire, c->alpn_len);
        free(c->alpn_wire);
    }
    OPENSSL_cleanse(c, sizeof(*c));
    free(c);
}

static int fits_time_t(int64_t secs, time_t *out) {
    const int is_unsigned = ((time_t)-1 > (time_t)0);
    if (is_unsigned && secs < 0) return 0;
    if (sizeof(time_t) < sizeof(int64_t)) {
        if (sizeof(time_t) != 4u) return 0;
        if (is_unsigned) {
            if (secs > (int64_t)UINT32_MAX) return 0;
        } else if (secs < (int64_t)INT32_MIN || secs > (int64_t)INT32_MAX) {
            return 0;
        }
    }
    *out = (time_t)secs;
    return 1;
}

static int alpn_wire_contains(const uint8_t *wire, size_t wire_len,
                              const uint8_t *proto, size_t proto_len) {
    size_t off = 0u;
    while (off < wire_len) {
        size_t plen = (size_t)wire[off];
        if (plen > wire_len - off - 1u) return 0;
        if (plen == proto_len && memcmp(wire + off + 1u, proto, plen) == 0) return 1;
        off += 1u + plen;
    }
    return 0;
}

static int sig_code_supported(uint16_t code) {
    switch (code) {
        case SSL_SIGN_ECDSA_SECP256R1_SHA256:
        case SSL_SIGN_ECDSA_SECP384R1_SHA384:
        case SSL_SIGN_ED25519:
        case SSL_SIGN_RSA_PSS_RSAE_SHA256:
        case SSL_SIGN_RSA_PSS_RSAE_SHA384:
        case SSL_SIGN_RSA_PSS_RSAE_SHA512:
            return 1;
        default:
            return 0;
    }
}

static int build_sigalg_prefs(const uint16_t *codes, size_t count,
                              uint16_t *out, size_t cap, size_t *out_len) {
    if (codes == NULL || count == 0u || count > MAX_SIG_SCHEMES || count + 3u > cap) return 0;
    for (size_t i = 0u; i < count; i++) {
        if (!sig_code_supported(codes[i])) return 0;
        for (size_t j = 0u; j < i; j++) {
            if (codes[j] == codes[i]) return 0;
        }
        out[i] = codes[i];
    }
    out[count] = CERT_ONLY_SIGALGS[0];
    out[count + 1u] = CERT_ONLY_SIGALGS[1];
    out[count + 2u] = CERT_ONLY_SIGALGS[2];
    *out_len = count + 3u;
    return 1;
}

/* Returns the digest length in bytes for an allowed SHA-2 NID, or 0 otherwise. */
static uint64_t sha2_digest_len(int nid) {
    switch (nid) {
        case NID_sha256: return 32u;
        case NID_sha384: return 48u;
        case NID_sha512: return 64u;
        default: return 0u;
    }
}

/* Returns 1 iff alg is an allowed SHA-2 AlgorithmIdentifier with NULL or absent parameters. */
static int check_sha2_algor(const X509_ALGOR *alg, int *out_nid, uint64_t *out_len) {
    if (alg == NULL) return 0;
    const ASN1_OBJECT *obj = NULL;
    int ptype = V_ASN1_UNDEF;
    X509_ALGOR_get0(&obj, &ptype, NULL, alg);
    if (obj == NULL || (ptype != V_ASN1_UNDEF && ptype != V_ASN1_NULL)) return 0;
    int nid = OBJ_obj2nid(obj);
    uint64_t len = sha2_digest_len(nid);
    if (len == 0u) return 0;
    if (out_nid != NULL) *out_nid = nid;
    if (out_len != NULL) *out_len = len;
    return 1;
}

/* Matches pkg/tls x509_read_pss (RFC 4055 section 3.1): explicit SHA-256/384/512 digest, matching
 * MGF1 hash, explicit salt length equal to the digest length, and omitted default trailerField. */
static int check_pss_params_struct(const RSA_PSS_PARAMS *pss) {
    if (pss == NULL || pss->hashAlgorithm == NULL || pss->maskGenAlgorithm == NULL ||
        pss->saltLength == NULL || pss->trailerField != NULL) {
        return 0;
    }
    int hash_nid = NID_undef;
    uint64_t hash_len = 0u;
    if (!check_sha2_algor(pss->hashAlgorithm, &hash_nid, &hash_len)) return 0;

    const ASN1_OBJECT *mgf_obj = NULL;
    int mgf_ptype = V_ASN1_UNDEF;
    const void *mgf_pval = NULL;
    X509_ALGOR_get0(&mgf_obj, &mgf_ptype, &mgf_pval, pss->maskGenAlgorithm);
    if (mgf_obj == NULL || OBJ_obj2nid(mgf_obj) != NID_mgf1 ||
        mgf_ptype != V_ASN1_SEQUENCE || mgf_pval == NULL) {
        return 0;
    }
    const ASN1_STRING *mgf_seq = (const ASN1_STRING *)mgf_pval;
    const uint8_t *mdata = ASN1_STRING_get0_data(mgf_seq);
    int mlen = ASN1_STRING_length(mgf_seq);
    if (mdata == NULL || mlen <= 0) return 0;
    const uint8_t *mp = mdata;
    X509_ALGOR *mgf_hash = d2i_X509_ALGOR(NULL, &mp, (long)mlen);
    if (mgf_hash == NULL || mp != mdata + mlen) {
        X509_ALGOR_free(mgf_hash);
        return 0;
    }
    int mgf_hash_nid = NID_undef;
    int mgf_ok = check_sha2_algor(mgf_hash, &mgf_hash_nid, NULL) && mgf_hash_nid == hash_nid;
    X509_ALGOR_free(mgf_hash);
    if (!mgf_ok) return 0;

    uint64_t salt = 0u;
    if (ASN1_INTEGER_get_uint64(&salt, pss->saltLength) != 1 || salt != hash_len) return 0;
    return 1;
}

#define DER_PARAM_MAX_DEPTH 8u

/* Validates one ASN.1 TLV (and nested constructed children up to DER_PARAM_MAX_DEPTH) with
 * AWS-LC's strict-DER CBS parser, rejecting indefinite and non-minimal length encodings. */
static int cbs_check_strict_der_one(CBS *in, unsigned depth) {
    if (depth > DER_PARAM_MAX_DEPTH) return 0;
    CBS body;
    CBS_ASN1_TAG tag = 0u;
    if (!CBS_get_any_asn1(in, &body, &tag)) return 0;
    if (tag == CBS_ASN1_NULL && CBS_len(&body) != 0u) return 0;
    if ((tag & CBS_ASN1_CONSTRUCTED) != 0u) {
        while (CBS_len(&body) > 0u) {
            if (!cbs_check_strict_der_one(&body, depth + 1u)) return 0;
        }
    }
    return 1;
}

/* Checks strict DER outer Certificate framing (SEQUENCE { tbs SEQUENCE, alg SEQUENCE { OID,
 * optional strict-DER param }, sig BIT STRING (0 unused bits, non-empty) }) with no trailing
 * bytes, using AWS-LC CBS with zero allocation. */
static int check_wire_cert_der(const uint8_t *der, size_t len) {
    if (der == NULL || len == 0u) return 0;
    CBS in, cert, tbs, alg, oid, sig;
    CBS_init(&in, der, len);
    if (!CBS_get_asn1(&in, &cert, CBS_ASN1_SEQUENCE) || CBS_len(&in) != 0u) return 0;
    if (!CBS_get_asn1(&cert, &tbs, CBS_ASN1_SEQUENCE) || CBS_len(&tbs) == 0u) return 0;
    if (!CBS_get_asn1(&cert, &alg, CBS_ASN1_SEQUENCE)) return 0;
    if (!CBS_get_asn1(&alg, &oid, CBS_ASN1_OBJECT) || CBS_len(&oid) == 0u) return 0;
    if (CBS_len(&alg) > 0u) {
        if (!cbs_check_strict_der_one(&alg, 0u) || CBS_len(&alg) != 0u) return 0;
    }
    uint8_t unused = 0u;
    if (!CBS_get_asn1(&cert, &sig, CBS_ASN1_BITSTRING) ||
        !CBS_get_u8(&sig, &unused) || unused != 0u || CBS_len(&sig) == 0u) {
        return 0;
    }
    return CBS_len(&cert) == 0u;
}

/* Checks check_wire_cert_der on every CRYPTO_BUFFER in certs (caller enforces HS_MAX_CERTS first).
 * Returns 1 on success, or 0 with *bad_idx set to the first failing wire index. */
static int check_wire_chain_der(const STACK_OF(CRYPTO_BUFFER) *certs, uint8_t *bad_idx) {
    if (certs == NULL) return 1;
    size_t n = sk_CRYPTO_BUFFER_num(certs);
    for (size_t i = 0u; i < n; i++) {
        const CRYPTO_BUFFER *buf = sk_CRYPTO_BUFFER_value(certs, i);
        const uint8_t *data = (buf != NULL) ? CRYPTO_BUFFER_data(buf) : NULL;
        size_t len = (buf != NULL) ? CRYPTO_BUFFER_len(buf) : 0u;
        if (!check_wire_cert_der(data, len)) {
            if (bad_idx != NULL) *bad_idx = (i > 255u) ? 255u : (uint8_t)i;
            return 0;
        }
    }
    return 1;
}

/* Returns 1 iff i2d_X509(cert) reproduces the exact wire bytes [der, der + der_len). */
static int check_x509_matches_wire(X509 *cert, const uint8_t *der, size_t der_len) {
    if (cert == NULL || der == NULL || der_len == 0u) return 0;
    uint8_t *enc = NULL;
    int n = i2d_X509(cert, &enc);
    int ok = (n > 0 && enc != NULL && (size_t)n == der_len && memcmp(enc, der, der_len) == 0);
    OPENSSL_free(enc);
    return ok;
}

static int check_pss_algor(const X509_ALGOR *alg) {
    if (alg == NULL) return 0;
    int ptype = V_ASN1_UNDEF;
    const void *pval = NULL;
    X509_ALGOR_get0(NULL, &ptype, &pval, alg);
    if (ptype != V_ASN1_SEQUENCE || pval == NULL) return 0;
    const ASN1_STRING *seq = (const ASN1_STRING *)pval;
    const uint8_t *data = ASN1_STRING_get0_data(seq);
    int len = ASN1_STRING_length(seq);
    if (data == NULL || len <= 0) return 0;
    CBS pss_cbs;
    CBS_init(&pss_cbs, data, (size_t)len);
    if (!cbs_check_strict_der_one(&pss_cbs, 0u) || CBS_len(&pss_cbs) != 0u) return 0;
    const uint8_t *p = data;
    RSA_PSS_PARAMS *pss = d2i_RSA_PSS_PARAMS(NULL, &p, (long)len);
    if (pss == NULL || p != data + len) {
        RSA_PSS_PARAMS_free(pss);
        return 0;
    }
    int ok = check_pss_params_struct(pss);
    if (ok) {
        uint8_t *enc = NULL;
        int elen = i2d_RSA_PSS_PARAMS(pss, &enc);
        ok = (elen == len && enc != NULL && memcmp(enc, data, (size_t)len) == 0);
        OPENSSL_free(enc);
    }
    RSA_PSS_PARAMS_free(pss);
    return ok;
}

/* Enforces pkg/tls's certificate signature algorithm allowlist over an already-parsed X509.
 * SHA-1 is permitted only on an issuing trust anchor (RFC 5280 section 6.1 never verifies an
 * anchor's own signature); MD5, SHA-224, DSA, and unknown algorithms are always rejected. */
static int check_sig_alg_policy(const X509 *cert, int is_trust_anchor) {
    const ASN1_BIT_STRING *sig = NULL;
    const X509_ALGOR *sig_alg = NULL;
    X509_get0_signature(&sig, &sig_alg, cert);
    if (sig == NULL || sig->data == NULL || sig->length <= 0 ||
        (sig->flags & ASN1_STRING_FLAG_BITS_LEFT) == 0 || (sig->flags & 0x07) != 0) {
        return X509_V_ERR_INVALID_EXTENSION;
    }
    const X509_ALGOR *tbs_alg = X509_get0_tbs_sigalg(cert);
    if (sig_alg == NULL || tbs_alg == NULL || X509_ALGOR_cmp(sig_alg, tbs_alg) != 0) {
        return X509_V_ERR_CA_MD_TOO_WEAK;
    }
    int sig_ptype = V_ASN1_UNDEF;
    int tbs_ptype = V_ASN1_UNDEF;
    X509_ALGOR_get0(NULL, &sig_ptype, NULL, sig_alg);
    X509_ALGOR_get0(NULL, &tbs_ptype, NULL, tbs_alg);
    int both_absent = (sig_ptype == V_ASN1_UNDEF && tbs_ptype == V_ASN1_UNDEF);
    int both_null_or_absent =
        (sig_ptype == V_ASN1_UNDEF || sig_ptype == V_ASN1_NULL) &&
        (tbs_ptype == V_ASN1_UNDEF || tbs_ptype == V_ASN1_NULL) &&
        (sig_ptype == tbs_ptype);
    switch (X509_get_signature_nid(cert)) {
        case NID_sha256WithRSAEncryption:
        case NID_sha384WithRSAEncryption:
        case NID_sha512WithRSAEncryption:
            return both_null_or_absent ? X509_V_OK : X509_V_ERR_CA_MD_TOO_WEAK;
        case NID_ecdsa_with_SHA256:
        case NID_ecdsa_with_SHA384:
        case NID_ecdsa_with_SHA512:
            return both_absent ? X509_V_OK : X509_V_ERR_CA_MD_TOO_WEAK;
        case NID_ED25519:
            if (!both_absent) return X509_V_ERR_CA_MD_TOO_WEAK;
            return (sig->length == 64) ? X509_V_OK : X509_V_ERR_INVALID_EXTENSION;
        case NID_rsassaPss:
            return (check_pss_algor(sig_alg) && check_pss_algor(tbs_alg))
                ? X509_V_OK
                : X509_V_ERR_CA_MD_TOO_WEAK;
        case NID_sha1WithRSAEncryption:
            return (is_trust_anchor && both_null_or_absent) ? X509_V_OK : X509_V_ERR_CA_MD_TOO_WEAK;
        case NID_ecdsa_with_SHA1:
            return (is_trust_anchor && both_absent) ? X509_V_OK : X509_V_ERR_CA_MD_TOO_WEAK;
        default:
            return X509_V_ERR_CA_MD_TOO_WEAK;
    }
}

/* Enforces pkg/tls's public-key policy (RSA 2048..=8192 bits divisible by 8 with odd n and odd e
 * in min_e..2^33, EC P-256/P-384 only, Ed25519) over an already-parsed X509. */
static int check_pubkey_policy(const X509 *cert, int is_trust_anchor) {
    EVP_PKEY *pkey = X509_get0_pubkey(cert);
    if (pkey == NULL) return X509_V_ERR_EE_KEY_TOO_SMALL;
    int id = EVP_PKEY_id(pkey);
    if (id == EVP_PKEY_RSA || id == EVP_PKEY_RSA_PSS) {
        int bits = EVP_PKEY_bits(pkey);
        if (bits < RSA_MIN_BITS || bits > RSA_MAX_BITS || (bits & 7) != 0) {
            return X509_V_ERR_EE_KEY_TOO_SMALL;
        }
        const RSA *rsa = EVP_PKEY_get0_RSA(pkey);
        if (rsa == NULL) return X509_V_ERR_EE_KEY_TOO_SMALL;
        const BIGNUM *n = NULL;
        const BIGNUM *e = NULL;
        RSA_get0_key(rsa, &n, &e, NULL);
        if (n == NULL || e == NULL || BN_is_negative(n) || BN_is_negative(e) ||
            !BN_is_odd(n) || !BN_is_odd(e) || BN_num_bits(e) > RSA_E_MAX_BITS) {
            return X509_V_ERR_EE_KEY_TOO_SMALL;
        }
        uint64_t e_val = 0u;
        uint64_t min_e = is_trust_anchor ? (uint64_t)RSA_ANCHOR_MIN_E : (uint64_t)RSA_MIN_E;
        if (BN_get_u64(e, &e_val) != 1 || e_val < min_e) {
            return X509_V_ERR_EE_KEY_TOO_SMALL;
        }
        if (id == EVP_PKEY_RSA_PSS) {
            /* AWS-LC's RSA_get0_pss_params always returns NULL; inspect SPKI AlgorithmIdentifier. */
            X509_PUBKEY *xpk = X509_get_X509_PUBKEY(cert);
            X509_ALGOR *spki_alg = NULL;
            if (xpk == NULL || X509_PUBKEY_get0_param(NULL, NULL, NULL, &spki_alg, xpk) != 1 ||
                spki_alg == NULL) {
                return X509_V_ERR_EE_KEY_TOO_SMALL;
            }
            int ptype = V_ASN1_UNDEF;
            X509_ALGOR_get0(NULL, &ptype, NULL, spki_alg);
            if (ptype != V_ASN1_UNDEF && !check_pss_algor(spki_alg)) {
                return X509_V_ERR_EE_KEY_TOO_SMALL;
            }
        }
        return X509_V_OK;
    }
    if (id == EVP_PKEY_EC) {
        const EC_KEY *ec = EVP_PKEY_get0_EC_KEY(pkey);
        const EC_GROUP *grp = (ec != NULL) ? EC_KEY_get0_group(ec) : NULL;
        int curve = (grp != NULL) ? EC_GROUP_get_curve_name(grp) : NID_undef;
        if (curve != NID_X9_62_prime256v1 && curve != NID_secp384r1) {
            return X509_V_ERR_EE_KEY_TOO_SMALL;
        }
        return X509_V_OK;
    }
    if (id == EVP_PKEY_ED25519) {
        X509_PUBKEY *xpk = X509_get_X509_PUBKEY(cert);
        X509_ALGOR *spki_alg = NULL;
        if (xpk == NULL || X509_PUBKEY_get0_param(NULL, NULL, NULL, &spki_alg, xpk) != 1 ||
            spki_alg == NULL) {
            return X509_V_ERR_EE_KEY_TOO_SMALL;
        }
        int ptype = V_ASN1_UNDEF;
        X509_ALGOR_get0(NULL, &ptype, NULL, spki_alg);
        return (ptype == V_ASN1_UNDEF) ? X509_V_OK : X509_V_ERR_EE_KEY_TOO_SMALL;
    }
    return X509_V_ERR_EE_KEY_TOO_SMALL;
}

/* Returns 1 iff nid is one of the 5 critical extensions allowed by pkg/tls/x509.blood
 * (identical for peer certificates and trust anchors). */
static int is_allowed_critical_ext(int nid) {
    switch (nid) {
        case NID_basic_constraints:
        case NID_key_usage:
        case NID_ext_key_usage:
        case NID_subject_alt_name:
        case NID_name_constraints:
            return 1;
        default:
            return 0;
    }
}

/* tls.awslc intentionally stays a single-parser AWS-LC backend (without calling tls.Cert.parse),
 * so this small policy floor over X509 * stays in tls_shim.c.
 * Enforces serial, issuer, validity order, subject/SAN, X.509 v3, signature algorithm, public key,
 * and critical-extension policy on cert. Returns X509_V_OK or a non-bypassable X509_V_ERR_* code
 * mapped by map_verify_error. */
static int check_cert_policy(X509 *cert, int is_trust_anchor) {
    if (cert == NULL) return X509_V_ERR_INVALID_EXTENSION;
    if (!is_trust_anchor) {
        const ASN1_INTEGER *serial = X509_get0_serialNumber(cert);
        if (serial == NULL || ASN1_STRING_type(serial) != V_ASN1_INTEGER) {
            return X509_V_ERR_INVALID_EXTENSION;
        }
        const uint8_t *sdata = ASN1_STRING_get0_data(serial);
        int slen = ASN1_STRING_length(serial);
        if (sdata == NULL || slen <= 0) return X509_V_ERR_INVALID_EXTENSION;
        size_t off = 0u;
        size_t rem = (size_t)slen;
        while (off < rem && sdata[off] == 0u) off++;
        if (off == rem) return X509_V_ERR_INVALID_EXTENSION;
        /* RFC 5280 section 4.1.2.2: at most 20 DER content octets, including a 0x00 sign pad when
         * the MSB is set (AWS-LC strips leading zeros from ASN1_INTEGER.data). */
        size_t der_len = (rem - off) + (((sdata[off] & 0x80u) != 0u) ? 1u : 0u);
        if (der_len > 20u) return X509_V_ERR_INVALID_EXTENSION;
    }
    const X509_NAME *issuer = X509_get_issuer_name(cert);
    if (issuer == NULL || X509_NAME_entry_count(issuer) <= 0) {
        return X509_V_ERR_INVALID_EXTENSION;
    }
    const ASN1_TIME *nb = X509_get0_notBefore(cert);
    const ASN1_TIME *na = X509_get0_notAfter(cert);
    int vdays = 0;
    int vsecs = 0;
    if (nb == NULL || na == NULL || ASN1_TIME_diff(&vdays, &vsecs, nb, na) != 1 ||
        vdays < 0 || vsecs < 0) {
        return X509_V_ERR_INVALID_EXTENSION;
    }
    uint32_t ex_flags = X509_get_extension_flags(cert);
    if ((ex_flags & EXFLAG_INVALID) != 0u) return X509_V_ERR_INVALID_EXTENSION;
    const X509_NAME *subject = X509_get_subject_name(cert);
    int subj_entries = (subject != NULL) ? X509_NAME_entry_count(subject) : -1;
    if (subj_entries < 0) return X509_V_ERR_INVALID_EXTENSION;
    int san_idx = X509_get_ext_by_NID(cert, NID_subject_alt_name, -1);
    const X509_EXTENSION *san_ext = (san_idx >= 0) ? X509_get_ext(cert, san_idx) : NULL;
    int san_crit = (san_ext != NULL) && (X509_EXTENSION_get_critical(san_ext) != 0);
    int is_ca = (ex_flags & EXFLAG_CA) != 0u;
    if ((subj_entries == 0 && (is_ca || !san_crit)) ||
        (!is_trust_anchor && subj_entries > 0 && san_crit)) {
        return X509_V_ERR_INVALID_EXTENSION;
    }
    if (X509_get_version(cert) != X509_VERSION_3) {
        return X509_V_ERR_APPLICATION_VERIFICATION;
    }
    int verr = check_sig_alg_policy(cert, is_trust_anchor);
    if (verr != X509_V_OK) return verr;
    verr = check_pubkey_policy(cert, is_trust_anchor);
    if (verr != X509_V_OK) return verr;
    if ((ex_flags & EXFLAG_CRITICAL) != 0u) return X509_V_ERR_UNHANDLED_CRITICAL_EXTENSION;
    /* AWS-LC does not set EXFLAG_CRITICAL for policy or CRL extensions (such as policyConstraints,
     * inhibitAnyPolicy, policyMappings, certificatePolicies, and cRLDistributionPoints), and
     * X509_V_FLAG_POLICY_CHECK is not enabled, so enforce the 5-extension allowlist directly. */
    int pos = -1;
    while ((pos = X509_get_ext_by_critical(cert, 1, pos)) >= 0) {
        const X509_EXTENSION *ext = X509_get_ext(cert, pos);
        const ASN1_OBJECT *obj = (ext != NULL) ? X509_EXTENSION_get_object(ext) : NULL;
        int nid = (obj != NULL) ? OBJ_obj2nid(obj) : NID_undef;
        if (nid == NID_undef || !is_allowed_critical_ext(nid)) {
            return X509_V_ERR_UNHANDLED_CRITICAL_EXTENSION;
        }
    }
    return X509_V_OK;
}

/* Returns 1 iff cert matches an entry in xctx's X509_STORE (AWS-LC does not expose
 * X509_STORE_CTX_get_num_untrusted). */
static int cert_is_in_store(X509_STORE_CTX *xctx, const X509 *cert) {
    if (xctx == NULL || cert == NULL) return 0;
    X509_NAME *subj = X509_get_subject_name(cert);
    if (subj == NULL) return 0;
    STACK_OF(X509) *matches = X509_STORE_CTX_get1_certs(xctx, subj);
    if (matches == NULL) return 0;
    int found = 0;
    size_t n = sk_X509_num(matches);
    for (size_t i = 0u; i < n; i++) {
        const X509 *cand = sk_X509_value(matches, i);
        if (cand != NULL && X509_cmp(cand, cert) == 0) {
            found = 1;
            break;
        }
    }
    sk_X509_pop_free(matches, X509_free);
    return found;
}

/* Returns X509_V_OK iff cert has valid extensions and basicConstraints CA:TRUE. */
static int check_issuer_ca(X509 *cert) {
    if (cert == NULL) return X509_V_ERR_INVALID_CA;
    int is_ca = X509_check_ca(cert);
    uint32_t ex_flags = X509_get_extension_flags(cert);
    if ((ex_flags & EXFLAG_INVALID) != 0u) return X509_V_ERR_INVALID_EXTENSION;
    if (is_ca != 1 || (ex_flags & EXFLAG_CA) == 0u) return X509_V_ERR_INVALID_CA;
    return X509_V_OK;
}

/* Returns 1 iff vr is one of the four CertError classes bypassed by
 * VerifyPolicy.DangerAcceptInvalidCerts: trust anchor (UnknownIssuer), hostname/SAN (NameMismatch),
 * or validity window (NotYetValid, Expired). Explicitly untrusted/rejected/revoked and all
 * structural, signature, key, usage, constraint, and depth errors stay fatal. */
static int is_bypassable_verify_error(long vr) {
    switch (vr) {
        case X509_V_ERR_CERT_NOT_YET_VALID:
        case X509_V_ERR_CERT_HAS_EXPIRED:
        case X509_V_ERR_HOSTNAME_MISMATCH:
        case X509_V_ERR_IP_ADDRESS_MISMATCH:
        case X509_V_ERR_UNABLE_TO_GET_ISSUER_CERT:
        case X509_V_ERR_UNABLE_TO_GET_ISSUER_CERT_LOCALLY:
        case X509_V_ERR_UNABLE_TO_VERIFY_LEAF_SIGNATURE:
        case X509_V_ERR_DEPTH_ZERO_SELF_SIGNED_CERT:
        case X509_V_ERR_SELF_SIGNED_CERT_IN_CHAIN:
            return 1;
        default:
            return 0;
    }
}

/* Enforces HS_MAX_CERTS, check_cert_policy, and basicConstraints CA:TRUE on issuers (depth >= 1),
 * recording failure code and depth. Under VERIFY_STRICT, never turns failed preverify_ok into
 * success; under VERIFY_DANGER_ACCEPT_INVALID, overrides only is_bypassable_verify_error codes
 * (still enforcing check_cert_policy and issuer CA:TRUE) and records the first in
 * c->bypassed_verify_err (leaving c->verify_err untouched so later CertificateVerify/Finished
 * failures are not masked). */
static int verify_record_cb(int preverify_ok, X509_STORE_CTX *xctx) {
    if (xctx == NULL) return 0;
    int idx = SSL_get_ex_data_X509_STORE_CTX_idx();
    SSL *ssl = (idx >= 0) ? (SSL *)X509_STORE_CTX_get_ex_data(xctx, idx) : NULL;
    blood_tls_conn *c = (ssl != NULL) ? (blood_tls_conn *)SSL_get_app_data(ssl) : NULL;
    if (c == NULL) return 0;
    const STACK_OF(CRYPTO_BUFFER) *wire_certs = SSL_get0_peer_certificates(ssl);
    if (wire_certs != NULL && sk_CRYPTO_BUFFER_num(wire_certs) > HS_MAX_CERTS) {
        c->chain_too_large = 1u;
        X509_STORE_CTX_set_error(xctx, X509_V_ERR_CERT_CHAIN_TOO_LONG);
        c->verify_err = X509_V_ERR_CERT_CHAIN_TOO_LONG;
        c->verify_depth = 0u;
        return 0;
    }
    uint8_t bad_wire_idx = 0u;
    if (!check_wire_chain_der(wire_certs, &bad_wire_idx)) {
        X509_STORE_CTX_set_error(xctx, X509_V_ERR_INVALID_EXTENSION);
        c->verify_err = X509_V_ERR_INVALID_EXTENSION;
        c->verify_depth = bad_wire_idx;
        return 0;
    }
    int depth = X509_STORE_CTX_get_error_depth(xctx);
    uint8_t d = (depth < 0) ? 0u : (depth > 255 ? 255u : (uint8_t)depth);
    X509 *cur_cert = X509_STORE_CTX_get_current_cert(xctx);
    /* A leaf (depth 0) is never treated as an issuing trust anchor, even when pinned in store.
     * When the leaf itself is pinned in store, skip policy checks on trailing peer intermediates
     * retained by AWS-LC (matching pkg/tls verify_server_chain; effective chain_len is 1). */
    int skip_trailing = (depth >= 1) && cert_is_in_store(xctx, X509_STORE_CTX_get0_cert(xctx));
    int is_anchor = (depth >= 1) && !skip_trailing && cert_is_in_store(xctx, cur_cert);
    if (preverify_ok) {
        int perr = skip_trailing ? X509_V_OK : check_cert_policy(cur_cert, is_anchor);
        if (perr == X509_V_OK && depth >= 1) {
            perr = check_issuer_ca(cur_cert);
        }
        if (perr != X509_V_OK) {
            X509_STORE_CTX_set_error(xctx, perr);
            preverify_ok = 0;
        }
    }
    if (!preverify_ok) {
        int verr = X509_STORE_CTX_get_error(xctx);
        if (c->allow_invalid_certs && is_bypassable_verify_error((long)verr)) {
            int perr = skip_trailing ? X509_V_OK : check_cert_policy(cur_cert, is_anchor);
            if (perr == X509_V_OK && depth >= 1) {
                perr = check_issuer_ca(cur_cert);
            }
            if (perr != X509_V_OK) {
                X509_STORE_CTX_set_error(xctx, perr);
                c->verify_err = perr;
                c->verify_depth = d;
                return 0;
            }
            /* AWS-LC's SSL_get0_verified_chain returns NULL whenever SSL_get_verify_result is
             * not X509_V_OK, so retain the built chain (including any non-wire trust anchor) for
             * post-handshake TrustStore.is_denied checks before draining client Finished. */
            STACK_OF(X509) *cur = X509_STORE_CTX_get0_chain(xctx);
            size_t cur_n = (cur != NULL) ? sk_X509_num(cur) : 0u;
            size_t prev_n = (c->bypassed_chain != NULL) ? sk_X509_num(c->bypassed_chain) : 0u;
            if (cur_n > prev_n) {
                STACK_OF(X509) *copy = X509_STORE_CTX_get1_chain(xctx);
                if (copy == NULL) {
                    X509_STORE_CTX_set_error(xctx, X509_V_ERR_OUT_OF_MEM);
                    c->verify_err = X509_V_ERR_OUT_OF_MEM;
                    c->verify_depth = d;
                    return 0;
                }
                if (c->bypassed_chain != NULL) sk_X509_pop_free(c->bypassed_chain, X509_free);
                c->bypassed_chain = copy;
            }
            if (c->bypassed_verify_err == X509_V_OK) {
                c->bypassed_verify_err = verr;
            }
            return 1;
        }
        c->verify_err = verr;
        c->verify_depth = d;
        return 0;
    }
    return 1;
}

static int asn1_time_to_unix(const ASN1_TIME *t, int64_t *out);

static enum ssl_verify_result_t fail_pin_verify(SSL *ssl, blood_tls_conn *c, int verr,
                                                uint8_t depth, uint8_t alert, uint8_t *out_alert) {
    c->pin_verified = 0u;
    c->verify_err = verr;
    c->verify_depth = depth;
    SSL_set_verify_result(ssl, (long)verr);
    if (out_alert != NULL) *out_alert = alert;
    return ssl_verify_invalid;
}

/* Custom verifier for VERIFY_PIN_LEAF_SHA256. Hashes the exact wire DER of the peer's leaf
 * certificate with SHA-256 and compares it in constant time via CRYPTO_memcmp, then enforces
 * pkg/tls's leaf usage policy and inclusive validity window at c->now_secs. Does not walk
 * intermediates or check server_name SANs; AWS-LC still enforces TLS 1.3 CertificateVerify and
 * Finished. live.blood checks TrustStore.is_denied on the exact wire leaf before draining wbio. */
static enum ssl_verify_result_t verify_pin_cb(SSL *ssl, uint8_t *out_alert) {
    if (ssl == NULL) {
        if (out_alert != NULL) *out_alert = SSL_AD_INTERNAL_ERROR;
        return ssl_verify_invalid;
    }
    blood_tls_conn *c = (blood_tls_conn *)SSL_get_app_data(ssl);
    if (c == NULL || !c->has_pin) {
        if (out_alert != NULL) *out_alert = SSL_AD_INTERNAL_ERROR;
        return ssl_verify_invalid;
    }
    c->pin_verified = 0u;
    const STACK_OF(CRYPTO_BUFFER) *certs = SSL_get0_peer_certificates(ssl);
    size_t cert_count = (certs != NULL) ? sk_CRYPTO_BUFFER_num(certs) : 0u;
    if (cert_count == 0u) {
        return fail_pin_verify(ssl, c, X509_V_ERR_UNABLE_TO_GET_ISSUER_CERT_LOCALLY, 0u,
                               SSL_AD_UNKNOWN_CA, out_alert);
    }
    if (cert_count > HS_MAX_CERTS) {
        c->chain_too_large = 1u;
        return fail_pin_verify(ssl, c, X509_V_ERR_CERT_CHAIN_TOO_LONG, 0u,
                               SSL_AD_BAD_CERTIFICATE, out_alert);
    }
    uint8_t bad_wire_idx = 0u;
    if (!check_wire_chain_der(certs, &bad_wire_idx)) {
        return fail_pin_verify(ssl, c, X509_V_ERR_INVALID_EXTENSION, bad_wire_idx,
                               SSL_AD_BAD_CERTIFICATE, out_alert);
    }
    const CRYPTO_BUFFER *leaf_buf = sk_CRYPTO_BUFFER_value(certs, 0u);
    const uint8_t *der = (leaf_buf != NULL) ? CRYPTO_BUFFER_data(leaf_buf) : NULL;
    size_t der_len = (leaf_buf != NULL) ? CRYPTO_BUFFER_len(leaf_buf) : 0u;
    if (der == NULL || der_len == 0u) {
        return fail_pin_verify(ssl, c, X509_V_ERR_UNABLE_TO_GET_ISSUER_CERT_LOCALLY, 0u,
                               SSL_AD_UNKNOWN_CA, out_alert);
    }
    uint8_t digest[SHA256_DIGEST_LENGTH];
    if (SHA256(der, der_len, digest) == NULL) {
        OPENSSL_cleanse(digest, sizeof(digest));
        return fail_pin_verify(ssl, c, X509_V_ERR_OUT_OF_MEM, 0u,
                               SSL_AD_INTERNAL_ERROR, out_alert);
    }
    int mismatch = CRYPTO_memcmp(digest, c->pin_sha256, PIN_SHA256_LEN);
    OPENSSL_cleanse(digest, sizeof(digest));
    if (mismatch != 0) {
        return fail_pin_verify(ssl, c, X509_V_ERR_CERT_UNTRUSTED, 0u,
                               SSL_AD_UNKNOWN_CA, out_alert);
    }
    if (der_len > (size_t)LONG_MAX) {
        return fail_pin_verify(ssl, c, X509_V_ERR_INVALID_EXTENSION, 0u,
                               SSL_AD_BAD_CERTIFICATE, out_alert);
    }
    const uint8_t *p = der;
    X509 *leaf = d2i_X509(NULL, &p, (long)der_len);
    if (leaf == NULL || p != der + der_len || !check_x509_matches_wire(leaf, der, der_len)) {
        if (leaf != NULL) X509_free(leaf);
        return fail_pin_verify(ssl, c, X509_V_ERR_INVALID_EXTENSION, 0u,
                               SSL_AD_BAD_CERTIFICATE, out_alert);
    }
    int perr = check_cert_policy(leaf, 0);
    if (perr != X509_V_OK) {
        X509_free(leaf);
        return fail_pin_verify(ssl, c, perr, 0u, SSL_AD_BAD_CERTIFICATE, out_alert);
    }
    int is_ca = X509_check_ca(leaf);
    uint32_t ex_flags = X509_get_extension_flags(leaf);
    if (is_ca != 0 || (ex_flags & EXFLAG_CA) != 0u) {
        X509_free(leaf);
        return fail_pin_verify(ssl, c, X509_V_ERR_INVALID_NON_CA, 0u,
                               SSL_AD_BAD_CERTIFICATE, out_alert);
    }
    if (X509_get_ext_by_NID(leaf, NID_name_constraints, -1) >= 0) {
        X509_free(leaf);
        return fail_pin_verify(ssl, c, X509_V_ERR_PERMITTED_VIOLATION, 0u,
                               SSL_AD_BAD_CERTIFICATE, out_alert);
    }
    if ((ex_flags & EXFLAG_KUSAGE) != 0u) {
        uint32_t ku = X509_get_key_usage(leaf);
        if ((ku & X509v3_KU_KEY_CERT_SIGN) != 0u || (ku & X509v3_KU_DIGITAL_SIGNATURE) == 0u) {
            X509_free(leaf);
            return fail_pin_verify(ssl, c, X509_V_ERR_KEYUSAGE_NO_DIGITAL_SIGNATURE, 0u,
                                   SSL_AD_BAD_CERTIFICATE, out_alert);
        }
    }
    if ((ex_flags & EXFLAG_XKUSAGE) != 0u) {
        uint32_t eku = X509_get_extended_key_usage(leaf);
        int eku_idx = X509_get_ext_by_NID(leaf, NID_ext_key_usage, -1);
        const X509_EXTENSION *eku_ext = (eku_idx >= 0) ? X509_get_ext(leaf, eku_idx) : NULL;
        int eku_crit = (eku_ext != NULL) ? X509_EXTENSION_get_critical(eku_ext) : 0;
        if ((eku & XKU_SSL_SERVER) == 0u || (eku & XKU_ANYEKU) != 0u || eku_crit != 0) {
            X509_free(leaf);
            return fail_pin_verify(ssl, c, X509_V_ERR_INVALID_PURPOSE, 0u,
                                   SSL_AD_BAD_CERTIFICATE, out_alert);
        }
    }
    int64_t not_before = 0;
    int64_t not_after = 0;
    if (!asn1_time_to_unix(X509_get0_notBefore(leaf), &not_before) ||
        !asn1_time_to_unix(X509_get0_notAfter(leaf), &not_after)) {
        X509_free(leaf);
        return fail_pin_verify(ssl, c, X509_V_ERR_INVALID_EXTENSION, 0u,
                               SSL_AD_BAD_CERTIFICATE, out_alert);
    }
    X509_free(leaf);
    if (c->now_secs < not_before) {
        return fail_pin_verify(ssl, c, X509_V_ERR_CERT_NOT_YET_VALID, 0u,
                               SSL_AD_CERTIFICATE_EXPIRED, out_alert);
    }
    if (c->now_secs > not_after) {
        return fail_pin_verify(ssl, c, X509_V_ERR_CERT_HAS_EXPIRED, 0u,
                               SSL_AD_CERTIFICATE_EXPIRED, out_alert);
    }
    c->verify_err = X509_V_OK;
    c->verify_depth = 0u;
    c->pin_verified = 1u;
    SSL_set_verify_result(ssl, X509_V_OK);
    return ssl_verify_ok;
}

static void info_alert_cb(const SSL *ssl, int where, int ret) {
    if ((where & SSL_CB_READ_ALERT) != SSL_CB_READ_ALERT || ssl == NULL) return;
    blood_tls_conn *c = (blood_tls_conn *)SSL_get_app_data(ssl);
    if (c == NULL) return;
    int level = (ret >> 8) & 0xff;
    int desc = ret & 0xff;
    if (level == SSL3_AL_FATAL ||
        (desc != SSL_AD_CLOSE_NOTIFY && desc != SSL_AD_USER_CANCELLED)) {
        c->rx_alert_seen = 1u;
        c->rx_alert_code = (uint8_t)desc;
    }
}

/* Tracks handshake phase for error reporting and observes inbound post-handshake TLS 1.3 records
 * (marking application-data records so empty ones report STATUS_DATA) and handshake messages. */
static void msg_record_cb(int write_p, int version, int content_type,
                          const void *buf, size_t len, SSL *ssl, void *arg) {
    (void)version;
    (void)arg;
    if (buf == NULL || ssl == NULL || len == 0u) return;
    blood_tls_conn *c = (blood_tls_conn *)SSL_get_app_data(ssl);
    if (c == NULL) return;
    const uint8_t *bytes = (const uint8_t *)buf;
    if (write_p != 0) {
        if (c->state == STATE_HANDSHAKING && content_type == SSL3_RT_HANDSHAKE) {
            if (bytes[0] == SSL3_MT_CLIENT_HELLO) c->hs_phase = PHASE_SERVER_HELLO;
            else if (bytes[0] == SSL3_MT_SERVER_HELLO) c->hs_phase = PHASE_SERVER_HELLO;
            else if (bytes[0] == SSL3_MT_FINISHED) c->hs_phase = PHASE_FINISHED;
        }
        return;
    }
    if (c->state == STATE_HANDSHAKING) {
        if (c->is_server) {
            if (content_type == SSL3_RT_HANDSHAKE) {
                if (bytes[0] == SSL3_MT_CLIENT_HELLO) c->hs_phase = PHASE_CLIENT_HELLO;
                else if (bytes[0] == SSL3_MT_FINISHED) c->hs_phase = PHASE_FINISHED;
            }
            return;
        }
        if (content_type == SSL3_RT_HANDSHAKE) {
            switch (bytes[0]) {
                case SSL3_MT_SERVER_HELLO:
                    c->hs_phase = PHASE_SERVER_HELLO;
                    break;
                case SSL3_MT_ENCRYPTED_EXTENSIONS:
                    c->hs_phase = PHASE_ENCRYPTED_EXTENSIONS;
                    break;
                case SSL3_MT_CERTIFICATE_REQUEST:
                    c->hs_phase = PHASE_CERTIFICATE;
                    break;
                case SSL3_MT_CERTIFICATE:
                    c->hs_phase = PHASE_CERTIFICATE;
                    break;
                case SSL3_MT_CERTIFICATE_VERIFY:
                    c->hs_phase = PHASE_CERTIFICATE_VERIFY;
                    break;
                case SSL3_MT_FINISHED:
                    c->hs_phase = PHASE_FINISHED;
                    break;
                default:
                    break;
            }
        }
        return;
    }
    if (c->state != STATE_ESTABLISHED) return;
    if (content_type == SSL3_RT_HEADER && len >= 5u) {
        c->saw_rx_record = 1u;
        /* AWS-LC does not emit SSL3_RT_INNER_CONTENT_TYPE and discards empty inner handshake
         * records without calling msg_record_cb, so a 17-byte outer application_data record
         * (1-byte inner content type + 16-byte AEAD tag) cannot be distinguished from an empty
         * inner handshake record via the public API. Both report 0-byte STATUS_DATA (preserving
         * Opened.Data for unpadded empty app-data) and both charge MAX_IDLE_RECORDS. Padded empty
         * app-data and partial post-handshake fragments report STATUS_HANDLED and charge idle. */
        uint16_t rlen = (uint16_t)(((uint16_t)bytes[3] << 8) | (uint16_t)bytes[4]);
        if (bytes[0] == SSL3_RT_APPLICATION_DATA && rlen == 17u) c->saw_app_header = 1u;
        else c->saw_non_app = 1u;
    } else if (content_type == SSL3_RT_HANDSHAKE) {
        c->saw_non_app = 1u;
        if (c->rx_hs_msgs <= MAX_IDLE_RECORDS) c->rx_hs_msgs++;
    } else if (content_type == SSL3_RT_ALERT || content_type == SSL3_RT_CHANGE_CIPHER_SPEC) {
        c->saw_non_app = 1u;
    }
}

static int charge_idle(blood_tls_conn *c, uint32_t count, raw_error *err) {
    if (count > MAX_IDLE_RECORDS || (uint32_t)c->idle > MAX_IDLE_RECORDS - count) {
        (void)BIO_reset(c->wbio);
        c->state = STATE_FAILED;
        set_proto_err(err, RULE_UNEXPECTED_MESSAGE, PHASE_CONNECTED);
        return 0;
    }
    c->idle = (uint8_t)((uint32_t)c->idle + count);
    return 1;
}

static uint32_t current_phase(const blood_tls_conn *c, uint32_t fallback) {
    if (c->state == STATE_ESTABLISHED) return PHASE_CONNECTED;
    if (c->state == STATE_INIT) return PHASE_CLIENT_HELLO;
    if (c->hs_phase <= PHASE_CONNECTED) return (uint32_t)c->hs_phase;
    return fallback;
}

static void map_verify_error(long vr, uint32_t depth, raw_error *err) {
    switch (vr) {
        case X509_V_ERR_CERT_NOT_YET_VALID:
            set_cert_err(err, CERT_NOT_YET_VALID, depth); return;
        case X509_V_ERR_CERT_HAS_EXPIRED:
            set_cert_err(err, CERT_EXPIRED, depth); return;
        case X509_V_ERR_HOSTNAME_MISMATCH:
        case X509_V_ERR_IP_ADDRESS_MISMATCH:
            set_cert_err(err, CERT_NAME_MISMATCH, depth); return;
        case X509_V_ERR_UNABLE_TO_GET_ISSUER_CERT:
        case X509_V_ERR_UNABLE_TO_GET_ISSUER_CERT_LOCALLY:
        case X509_V_ERR_UNABLE_TO_VERIFY_LEAF_SIGNATURE:
        case X509_V_ERR_DEPTH_ZERO_SELF_SIGNED_CERT:
        case X509_V_ERR_SELF_SIGNED_CERT_IN_CHAIN:
        case X509_V_ERR_CERT_UNTRUSTED:
        case X509_V_ERR_CERT_REJECTED:
        case X509_V_ERR_CERT_REVOKED:
        case X509_V_ERR_SUBJECT_ISSUER_MISMATCH:
        case X509_V_ERR_AKID_SKID_MISMATCH:
        case X509_V_ERR_AKID_ISSUER_SERIAL_MISMATCH:
            set_cert_err(err, CERT_UNKNOWN_ISSUER, depth); return;
        case X509_V_ERR_CERT_SIGNATURE_FAILURE:
        case X509_V_ERR_UNABLE_TO_DECRYPT_CERT_SIGNATURE:
            set_cert_err(err, CERT_BAD_SIGNATURE, depth); return;
        case X509_V_ERR_CA_MD_TOO_WEAK:
            set_cert_err(err, CERT_UNSUPPORTED_SIGNATURE, depth); return;
        case X509_V_ERR_UNABLE_TO_DECODE_ISSUER_PUBLIC_KEY:
        case X509_V_ERR_EE_KEY_TOO_SMALL:
        case X509_V_ERR_CA_KEY_TOO_SMALL:
        case X509_V_ERR_EC_KEY_EXPLICIT_PARAMS:
            set_cert_err(err, CERT_UNSUPPORTED_KEY, depth); return;
        case X509_V_ERR_INVALID_CA:
            set_cert_err(err, CERT_NOT_CA, depth); return;
        case X509_V_ERR_INVALID_NON_CA:
            set_cert_err(err, CERT_CA_AS_LEAF, depth); return;
        case X509_V_ERR_PATH_LENGTH_EXCEEDED:
        case X509_V_ERR_PROXY_PATH_LENGTH_EXCEEDED:
            set_cert_err(err, CERT_PATH_LEN_EXCEEDED, depth); return;
        case X509_V_ERR_CERT_CHAIN_TOO_LONG:
            set_cert_err(err, CERT_CHAIN_TOO_DEEP, depth); return;
        case X509_V_ERR_KEYUSAGE_NO_CERTSIGN:
        case X509_V_ERR_KEYUSAGE_NO_DIGITAL_SIGNATURE:
            set_cert_err(err, CERT_KEY_USAGE, depth); return;
        case X509_V_ERR_INVALID_PURPOSE:
            set_cert_err(err, CERT_EXTENDED_KEY_USAGE, depth); return;
        case X509_V_ERR_UNHANDLED_CRITICAL_EXTENSION:
            set_cert_err(err, CERT_UNKNOWN_CRITICAL_EXT, depth); return;
        case X509_V_ERR_PERMITTED_VIOLATION:
        case X509_V_ERR_EXCLUDED_VIOLATION:
        case X509_V_ERR_SUBTREE_MINMAX:
        case X509_V_ERR_UNSUPPORTED_CONSTRAINT_TYPE:
        case X509_V_ERR_UNSUPPORTED_CONSTRAINT_SYNTAX:
        case X509_V_ERR_UNSUPPORTED_NAME_SYNTAX:
        case X509_V_ERR_NAME_CONSTRAINTS_WITHOUT_SANS:
            set_cert_err(err, CERT_NAME_CONSTRAINTS, depth); return;
        case X509_V_ERR_OUT_OF_MEM:
        case X509_V_ERR_INVALID_CALL:
        case X509_V_ERR_STORE_LOOKUP:
            set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CERTIFICATE); return;
        case X509_V_ERR_APPLICATION_VERIFICATION:
            /* Used solely by check_cert_policy for non-v3 certificates. */
            set_cert_err(err, CERT_NOT_VERSION3, depth); return;
        case X509_V_ERR_INVALID_EXTENSION:
        default:
            set_cert_err(err, CERT_BAD_ENCODING, depth); return;
    }
}

static uint32_t map_ssl_reason(int reason, uint32_t phase) {
    switch (reason) {
        case SSL_R_DECRYPTION_FAILED:
        case SSL_R_DECRYPTION_FAILED_OR_BAD_RECORD_MAC:
            return RULE_BAD_RECORD_MAC;
        case SSL_R_RECORD_TOO_LARGE:
        case SSL_R_ENCRYPTED_LENGTH_TOO_LONG:
        case SSL_R_DATA_LENGTH_TOO_LONG:
            return RULE_RECORD_OVERFLOW;
        case SSL_R_RECORD_LENGTH_MISMATCH:
        case SSL_R_UNEXPECTED_RECORD:
            return RULE_BAD_RECORD;
        case SSL_R_BAD_CHANGE_CIPHER_SPEC:
            return RULE_BAD_CHANGE_CIPHER_SPEC;
        case SSL_R_UNEXPECTED_MESSAGE:
        case SSL_R_EXCESS_HANDSHAKE_DATA:
        case SSL_R_TOO_MANY_KEY_UPDATES:
        case SSL_R_TOO_MANY_WARNING_ALERTS:
        case SSL_R_TOO_MANY_EMPTY_FRAGMENTS:
            return RULE_UNEXPECTED_MESSAGE;
        case SSL_R_DECODE_ERROR:
        case SSL_R_BAD_HANDSHAKE_RECORD:
        case SSL_R_BAD_PACKET_LENGTH:
        case SSL_R_BAD_LENGTH:
        case SSL_R_LENGTH_MISMATCH:
        case SSL_R_BAD_DIGEST_LENGTH:
            return RULE_DECODE;
        case SSL_R_UNSUPPORTED_PROTOCOL:
        case SSL_R_VERSION_TOO_LOW:
        case SSL_R_VERSION_TOO_HIGH:
        case SSL_R_WRONG_VERSION_NUMBER:
        case SSL_R_WRONG_SSL_VERSION:
        case SSL_R_NO_PROTOCOLS_AVAILABLE:
        case SSL_R_INAPPROPRIATE_FALLBACK:
            return RULE_VERSION_DOWNGRADE;
        case SSL_R_UNEXPECTED_EXTENSION:
            return RULE_UNSUPPORTED_EXTENSION;
        case SSL_R_MISSING_EXTENSION:
        case SSL_R_MISSING_KEY_SHARE:
            return RULE_MISSING_EXTENSION;
        case SSL_R_NO_APPLICATION_PROTOCOL:
            return RULE_NO_APPLICATION_PROTOCOL;
        case SSL_R_NO_SHARED_CIPHER:
        case SSL_R_NO_CIPHERS_AVAILABLE:
            return RULE_NO_COMMON_SUITE;
        case SSL_R_NO_COMMON_SIGNATURE_ALGORITHMS:
            return RULE_NO_COMMON_SIGNATURE;
        case SSL_R_NO_SHARED_GROUP:
        case SSL_R_WRONG_CURVE:
            return RULE_NO_COMMON_GROUP;
        case SSL_R_BAD_ECPOINT:
            return RULE_BAD_KEY_SHARE;
        case SSL_R_WRONG_SIGNATURE_TYPE:
            return RULE_BAD_SIGNATURE_SCHEME;
        case SSL_R_BAD_SIGNATURE:
            return RULE_BAD_CERTIFICATE_VERIFY;
        case SSL_R_DIGEST_CHECK_FAILED:
            return RULE_BAD_FINISHED;
        case SSL_R_EXCESSIVE_MESSAGE_SIZE:
            return (phase == PHASE_CERTIFICATE) ? RULE_CHAIN_TOO_LARGE : RULE_DECODE;
        case SSL_R_ERROR_PARSING_EXTENSION:
        case SSL_R_BAD_ALERT:
        case SSL_R_WRONG_CIPHER_RETURNED:
            return RULE_ILLEGAL_PARAMETER;
        case SSL_R_RENEGOTIATION_ENCODING_ERR:
        case SSL_R_RENEGOTIATION_MISMATCH:
        case SSL_R_RENEGOTIATION_EMS_MISMATCH:
            return RULE_RENEGOTIATION;
        default:
            return RULE_INTERNAL_ERROR;
    }
}

static void capture_ssl_error(const blood_tls_conn *c, int ssl_err,
                              uint32_t fallback, raw_error *err) {
    uint32_t phase = current_phase(c, fallback);
    int ssl_reason = 0;
    int saw_asn1_err = 0;
    uint32_t code = 0;
    while ((code = ERR_get_error()) != 0u) {
        int lib = ERR_GET_LIB(code);
        if (lib == ERR_LIB_SSL) {
            int r = ERR_GET_REASON(code);
            if (r == SSL_R_CERTIFICATE_VERIFY_FAILED || ssl_reason == 0) {
                ssl_reason = r;
            }
        } else if (lib == ERR_LIB_ASN1) {
            saw_asn1_err = 1;
        }
    }
    if (c->rx_alert_seen) {
        set_alert_err(err, c->rx_alert_code, phase);
        return;
    }
    if (ssl_err == SSL_ERROR_ZERO_RETURN) {
        if ((SSL_get_shutdown(c->ssl) & SSL_RECEIVED_SHUTDOWN) != 0) {
            set_alert_err(err, (uint8_t)SSL_AD_CLOSE_NOTIFY, phase);
        } else if (err != NULL) {
            err->kind = ERR_KIND_TRUNCATED;
            err->code = 0u;
            err->phase = phase;
            err->depth = 0u;
        }
        return;
    }
    if (c->is_server && c->has_srv_err) {
        set_proto_err(err, (uint32_t)c->srv_err_rule, PHASE_CLIENT_HELLO);
        return;
    }
    if (c->state != STATE_ESTABLISHED && c->chain_too_large) {
        set_proto_err(err, RULE_CHAIN_TOO_LARGE, PHASE_CERTIFICATE);
        return;
    }
    if (c->state != STATE_ESTABLISHED && c->has_pin && c->verify_err != X509_V_OK) {
        map_verify_error((long)c->verify_err, (uint32_t)c->verify_depth, err);
        return;
    }
    long vr = SSL_get_verify_result(c->ssl);
    if (c->state != STATE_ESTABLISHED && vr != X509_V_OK &&
        (ssl_reason == SSL_R_CERTIFICATE_VERIFY_FAILED || c->verify_err != X509_V_OK)) {
        uint32_t depth = (c->verify_err == vr) ? (uint32_t)c->verify_depth : 0u;
        map_verify_error(vr, depth, err);
        return;
    }
    if (ssl_reason >= SSL_AD_REASON_OFFSET && ssl_reason <= SSL_AD_REASON_OFFSET + 255) {
        set_alert_err(err, (uint8_t)(ssl_reason - SSL_AD_REASON_OFFSET), phase);
        return;
    }
    if (!c->is_server && c->state != STATE_ESTABLISHED && phase == PHASE_CERTIFICATE &&
        (ssl_reason == SSL_R_CANNOT_PARSE_LEAF_CERT || ssl_reason == SSL_R_CERT_LENGTH_MISMATCH ||
         ssl_reason == SSL_R_PEER_DID_NOT_RETURN_A_CERTIFICATE || ssl_reason == SSL_R_X509_LIB ||
         ((ssl_reason == 0 || ssl_reason == SSL_R_DECODE_ERROR) && saw_asn1_err))) {
        set_cert_err(err, CERT_BAD_ENCODING, 0u);
        return;
    }
    /* msg_record_cb advances hs_phase to PHASE_CERTIFICATE only once a complete Certificate
     * arrives, so an oversized Certificate after EncryptedExtensions fails while phase is still
     * PHASE_ENCRYPTED_EXTENSIONS. Because AWS-LC rejects before msg_record_cb sees the type byte,
     * any other oversized handshake message right after EncryptedExtensions also maps here. */
    if (!c->is_server && ssl_reason == SSL_R_EXCESSIVE_MESSAGE_SIZE &&
        phase == PHASE_ENCRYPTED_EXTENSIONS) {
        phase = PHASE_CERTIFICATE;
    }
    set_proto_err(err, map_ssl_reason(ssl_reason, phase), phase);
}

static int asn1_time_to_unix(const ASN1_TIME *t, int64_t *out) {
    if (t == NULL) return 0;
    ASN1_TIME *epoch = ASN1_TIME_new();
    if (epoch == NULL) return 0;
    int ok = 0;
    int days = 0;
    int secs = 0;
    if (ASN1_TIME_set_string_X509(epoch, "19700101000000Z") == 1 &&
        ASN1_TIME_diff(&days, &secs, epoch, t) == 1) {
        int64_t d = (int64_t)days;
        int64_t s = (int64_t)secs;
        if (d <= INT64_MAX / 86400 && d >= INT64_MIN / 86400) {
            int64_t base = d * 86400;
            if ((s >= 0 && base <= INT64_MAX - s) || (s < 0 && base >= INT64_MIN - s)) {
                *out = base + s;
                ok = 1;
            }
        }
    }
    ASN1_TIME_free(epoch);
    return ok;
}

static uint16_t map_group_id(uint16_t id) {
    if (id == 0x001du || id == 0x0017u || id == 0x0018u) return id;
    return 0u;
}

static int build_group_prefs(const uint16_t *codes, size_t count,
                             uint16_t out[MAX_GROUPS], size_t *out_len) {
    if (count == 0u) {
        out[0] = 0x001du;
        out[1] = 0x0017u;
        out[2] = 0x0018u;
        *out_len = 3u;
        return 1;
    }
    if (codes == NULL || count > MAX_GROUPS) return 0;
    for (size_t i = 0u; i < count; i++) {
        if (map_group_id(codes[i]) == 0u) return 0;
        for (size_t j = 0u; j < i; j++) {
            if (codes[j] == codes[i]) return 0;
        }
        out[i] = codes[i];
    }
    *out_len = count;
    return 1;
}

static uint16_t map_peer_sig_scheme(const SSL *ssl) {
    uint16_t alg = SSL_get_peer_signature_algorithm(ssl);
    return sig_code_supported(alg) ? alg : 0u;
}

static int extract_server_peer_info(blood_tls_conn *c, uint8_t *alpn_out, size_t alpn_cap,
                                    raw_step_out *out, raw_error *err) {
    if (SSL_version(c->ssl) != TLS1_3_VERSION) {
        set_proto_err(err, RULE_VERSION_DOWNGRADE, PHASE_CLIENT_HELLO);
        return 0;
    }
    const SSL_CIPHER *cipher = SSL_get_current_cipher(c->ssl);
    uint16_t suite = (cipher != NULL) ? SSL_CIPHER_get_protocol_id(cipher) : 0u;
    if (suite != 0x1301u && suite != 0x1302u && suite != 0x1303u) {
        set_proto_err(err, RULE_ILLEGAL_PARAMETER, PHASE_CLIENT_HELLO);
        return 0;
    }
    uint16_t group = map_group_id(SSL_get_group_id(c->ssl));
    if (group == 0u) {
        set_proto_err(err, RULE_ILLEGAL_PARAMETER, PHASE_CLIENT_HELLO);
        return 0;
    }
    const unsigned char *alpn = NULL;
    unsigned int alpn_len = 0u;
    SSL_get0_alpn_selected(c->ssl, &alpn, &alpn_len);
    if (alpn_len > 0u) {
        if (alpn == NULL || alpn_len > MAX_ALPN_PROTO_LEN ||
            alpn_out == NULL || (size_t)alpn_len > alpn_cap) {
            set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_ENCRYPTED_EXTENSIONS);
            return 0;
        }
        memcpy(alpn_out, alpn, (size_t)alpn_len);
    }
    out->suite_code = suite;
    out->group_code = group;
    out->alpn_len = (uint16_t)alpn_len;
    return 1;
}

static int extract_peer_info(blood_tls_conn *c, uint8_t *alpn_out, size_t alpn_cap,
                             raw_step_out *out, raw_error *err) {
    if (SSL_version(c->ssl) != TLS1_3_VERSION) {
        set_proto_err(err, RULE_VERSION_DOWNGRADE, PHASE_SERVER_HELLO);
        return 0;
    }
    uint16_t has_unverified_fault = 0u;
    uint16_t unverified_fault = 0u;
    const STACK_OF(CRYPTO_BUFFER) *wbufs = SSL_get0_peer_certificates(c->ssl);
    size_t wcount = (wbufs != NULL) ? sk_CRYPTO_BUFFER_num(wbufs) : 0u;
    if (c->chain_too_large || wcount > HS_MAX_CERTS) {
        set_proto_err(err, RULE_CHAIN_TOO_LARGE, PHASE_CERTIFICATE);
        return 0;
    }
    uint8_t bad_wire_idx = 0u;
    if (!check_wire_chain_der(wbufs, &bad_wire_idx)) {
        set_cert_err(err, CERT_BAD_ENCODING, (uint32_t)bad_wire_idx);
        return 0;
    }
    STACK_OF(X509) *wchain = SSL_get_peer_cert_chain(c->ssl);
    size_t vcount = 0u;
    STACK_OF(X509) *chain = NULL;
    size_t chain_len = 0u;
    if (c->has_pin != 0u) {
        /* AWS-LC documents SSL_get0_verified_chain as UB when SSL_CTX_set_custom_verify is set;
         * verify_pin_cb already verified the exact wire-DER leaf fingerprint, so read wchain[0]. */
        if (c->pin_verified == 0u || c->verify_err != X509_V_OK) {
            long bad_vr = (c->verify_err != X509_V_OK)
                ? (long)c->verify_err
                : X509_V_ERR_CERT_UNTRUSTED;
            map_verify_error(bad_vr, (uint32_t)c->verify_depth, err);
            return 0;
        }
        if (wcount == 0u || wchain == NULL || sk_X509_num(wchain) == 0u) {
            set_cert_err(err, CERT_UNKNOWN_ISSUER, 0u);
            return 0;
        }
        vcount = 1u;
        chain = wchain;
        chain_len = 1u;
    } else {
        long vr = SSL_get_verify_result(c->ssl);
        if (vr != X509_V_OK || c->bypassed_verify_err != X509_V_OK) {
            if (!c->allow_invalid_certs) {
                long bad_vr = (vr != X509_V_OK) ? vr : (long)c->bypassed_verify_err;
                map_verify_error(bad_vr, (uint32_t)c->verify_depth, err);
                return 0;
            }
            if (vr != X509_V_OK && !is_bypassable_verify_error(vr)) {
                map_verify_error(vr, (uint32_t)c->verify_depth, err);
                return 0;
            }
            long first_vr = (c->bypassed_verify_err != X509_V_OK)
                ? (long)c->bypassed_verify_err
                : vr;
            if (!is_bypassable_verify_error(first_vr)) {
                map_verify_error(first_vr, (uint32_t)c->verify_depth, err);
                return 0;
            }
            raw_error mapped;
            memset(&mapped, 0, sizeof(mapped));
            map_verify_error(first_vr, 0u, &mapped);
            if (mapped.kind != ERR_KIND_CERT || mapped.code > UINT16_MAX) {
                set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CERTIFICATE);
                return 0;
            }
            has_unverified_fault = 1u;
            unverified_fault = (uint16_t)mapped.code;
        }
        STACK_OF(X509) *vchain = SSL_get0_verified_chain(c->ssl);
        if (vchain == NULL && has_unverified_fault != 0u) {
            vchain = c->bypassed_chain;
        }
        vcount = (vchain != NULL) ? sk_X509_num(vchain) : 0u;
        if (vcount > 256u) {
            set_cert_err(err, CERT_CHAIN_TOO_DEEP, 255u);
            return 0;
        }
        if (wcount > 0u) {
            if (wchain == NULL || sk_X509_num(wchain) != wcount) {
                set_cert_err(err, CERT_BAD_ENCODING, 0u);
                return 0;
            }
            /* Guarantee every parsed wire certificate re-encodes identically to its wire bytes so
             * CHAIN_VERIFIED entries match CHAIN_WIRE before live.blood checks TrustStore.is_denied. */
            for (size_t i = 0u; i < wcount; i++) {
                const CRYPTO_BUFFER *wbuf = sk_CRYPTO_BUFFER_value(wbufs, i);
                const uint8_t *wdata = (wbuf != NULL) ? CRYPTO_BUFFER_data(wbuf) : NULL;
                size_t wlen = (wbuf != NULL) ? CRYPTO_BUFFER_len(wbuf) : 0u;
                if (!check_x509_matches_wire(sk_X509_value(wchain, i), wdata, wlen)) {
                    set_cert_err(err, CERT_BAD_ENCODING, (uint32_t)i);
                    return 0;
                }
            }
        }
        if (has_unverified_fault != 0u) {
            if (wcount == 0u || wchain == NULL || sk_X509_num(wchain) == 0u) {
                set_cert_err(err, CERT_UNKNOWN_ISSUER, 0u);
                return 0;
            }
            /* Match pkg/tls: enforce certificate policy on every presented wire certificate
             * (including unused extras returned by peer_certs) before draining client Finished. */
            for (size_t i = 0u; i < wcount; i++) {
                int werr = check_cert_policy(sk_X509_value(wchain, i), 0);
                if (werr != X509_V_OK) {
                    map_verify_error((long)werr, (uint32_t)i, err);
                    return 0;
                }
            }
            chain = wchain;
            chain_len = wcount;
        } else {
            if (vcount == 0u) {
                set_cert_err(err, CERT_UNKNOWN_ISSUER, 0u);
                return 0;
            }
            /* pkg/tls PeerInfo.chain_len excludes the signing anchor; a pinned leaf has length 1. */
            chain = vchain;
            chain_len = (vcount == 1u) ? 1u : (vcount - 1u);
            if (chain_len > 255u) {
                set_cert_err(err, CERT_CHAIN_TOO_DEEP, 255u);
                return 0;
            }
        }
    }
    X509 *leaf = sk_X509_value(chain, 0);
    if (leaf == NULL) {
        set_cert_err(err, CERT_UNKNOWN_ISSUER, 0u);
        return 0;
    }
    /* Match pkg/tls: reject any CA certificate as the leaf, including a pinned anchor.
     * X509_check_ca returns 0 for CA:TRUE when keyUsage omits keyCertSign, so also check
     * EXFLAG_CA (and EXFLAG_INVALID) via X509_get_extension_flags. */
    int is_ca = X509_check_ca(leaf);
    uint32_t ex_flags = X509_get_extension_flags(leaf);
    if ((ex_flags & EXFLAG_INVALID) != 0u) {
        set_cert_err(err, CERT_BAD_ENCODING, 0u);
        return 0;
    }
    if (is_ca != 0 || (ex_flags & EXFLAG_CA) != 0u) {
        set_cert_err(err, CERT_CA_AS_LEAF, 0u);
        return 0;
    }
    const SSL_CIPHER *cipher = SSL_get_current_cipher(c->ssl);
    uint16_t suite = (cipher != NULL) ? SSL_CIPHER_get_protocol_id(cipher) : 0u;
    if (suite != 0x1301u && suite != 0x1302u && suite != 0x1303u) {
        set_proto_err(err, RULE_ILLEGAL_PARAMETER, PHASE_SERVER_HELLO);
        return 0;
    }
    uint16_t group = map_group_id(SSL_get_group_id(c->ssl));
    if (group == 0u) {
        set_proto_err(err, RULE_ILLEGAL_PARAMETER, PHASE_SERVER_HELLO);
        return 0;
    }
    uint16_t scheme = map_peer_sig_scheme(c->ssl);
    if (scheme == 0u) {
        set_proto_err(err, RULE_BAD_SIGNATURE_SCHEME, PHASE_CERTIFICATE_VERIFY);
        return 0;
    }
    int64_t not_after = 0;
    if (!asn1_time_to_unix(X509_get0_notAfter(leaf), &not_after)) {
        set_cert_err(err, CERT_BAD_ENCODING, 0u);
        return 0;
    }
    const unsigned char *alpn = NULL;
    unsigned int alpn_len = 0u;
    SSL_get0_alpn_selected(c->ssl, &alpn, &alpn_len);
    if (alpn_len > 0u) {
        if (c->alpn_len == 0u) {
            set_proto_err(err, RULE_UNSUPPORTED_EXTENSION, PHASE_ENCRYPTED_EXTENSIONS);
            return 0;
        }
        if (alpn == NULL || alpn_len > MAX_ALPN_PROTO_LEN ||
            !alpn_wire_contains(c->alpn_wire, c->alpn_len, alpn, (size_t)alpn_len)) {
            set_proto_err(err, RULE_ILLEGAL_PARAMETER, PHASE_ENCRYPTED_EXTENSIONS);
            return 0;
        }
        if (alpn_out == NULL || (size_t)alpn_len > alpn_cap) {
            set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_ENCRYPTED_EXTENSIONS);
            return 0;
        }
        memcpy(alpn_out, alpn, (size_t)alpn_len);
    }
    c->unverified = (has_unverified_fault != 0u) ? 1u : 0u;
    out->not_after = not_after;
    out->verified_count = (uint32_t)vcount;
    out->chain_len = (uint32_t)chain_len;
    out->suite_code = suite;
    out->group_code = group;
    out->scheme_code = scheme;
    out->alpn_len = (uint16_t)alpn_len;
    out->wire_count = (uint32_t)wcount;
    out->has_unverified_fault = has_unverified_fault;
    out->unverified_fault = unverified_fault;
    return 1;
}

static int ssl_write_all(blood_tls_conn *c, const uint8_t *data, size_t len, raw_error *err) {
    size_t off = 0u;
    while (off < len) {
        size_t chunk = len - off;
        if (chunk > MAX_WRITE_CHUNK) chunk = MAX_WRITE_CHUNK;
        size_t written = 0u;
        ERR_clear_error();
        int wr = SSL_write_ex(c->ssl, data + off, chunk, &written);
        if (wr != 1 || written != chunk) {
            int se = SSL_get_error(c->ssl, wr);
            capture_ssl_error(c, se, PHASE_CONNECTED, err);
            c->state = STATE_FAILED;
            return 0;
        }
        off += written;
    }
    return 1;
}

blood_tls_ctx *blood_tls_ctx_new(void) {
    ERR_clear_error();
    blood_tls_ctx *ctx = calloc(1u, sizeof(*ctx));
    if (ctx == NULL) return NULL;
    ctx->alive = 1u;
    return ctx;
}

void blood_tls_ctx_free(blood_tls_ctx *ctx) {
    if (ctx == NULL) return;
    ctx_destroy(ctx);
}

static int configure_server_name(SSL *ssl, X509_VERIFY_PARAM *param,
                                 uint32_t name_kind, const uint8_t *name, size_t name_len) {
    if (name == NULL) return 0;
    X509_VERIFY_PARAM_set_hostflags(
        param, X509_CHECK_FLAG_NEVER_CHECK_SUBJECT | X509_CHECK_FLAG_NO_PARTIAL_WILDCARDS);
    if (name_kind == NAME_KIND_DNS) {
        if (name_len == 0u || name_len > MAX_DNS_LEN) return 0;
        char host[MAX_DNS_LEN + 1u];
        memcpy(host, name, name_len);
        host[name_len] = '\0';
        int ok = (SSL_set_tlsext_host_name(ssl, host) == 1 &&
                  X509_VERIFY_PARAM_set1_host(param, host, name_len) == 1);
        OPENSSL_cleanse(host, name_len + 1u);
        return ok;
    }
    /* RFC 6066: never send SNI for IP literals. */
    if (name_kind == NAME_KIND_IP4 && name_len == 4u) {
        return X509_VERIFY_PARAM_set1_ip(param, name, 4u) == 1;
    }
    if (name_kind == NAME_KIND_IP6 && name_len == 16u) {
        return X509_VERIFY_PARAM_set1_ip(param, name, 16u) == 1;
    }
    return 0;
}

blood_tls_conn *blood_tls_conn_new(blood_tls_ctx *ctx,
                                   uint32_t name_kind, const uint8_t *name, size_t name_len,
                                   const uint8_t *alpn_wire, size_t alpn_len,
                                   const uint16_t *sig_codes, size_t sig_count,
                                   const uint16_t *group_codes, size_t group_count,
                                   int64_t now_secs, uint32_t verify_policy,
                                   const uint8_t *pin_sha256, size_t pin_sha256_len,
                                   raw_error *err) {
    clear_err(err);
    if (ctx == NULL || ctx->alive == 0u) {
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        return NULL;
    }
    time_t check_time = 0;
    uint16_t sigalgs[MAX_SIG_SCHEMES + 3u];
    size_t sigalgs_len = 0u;
    uint16_t groups[MAX_GROUPS];
    size_t groups_len = 0u;
    int policy_ok =
        (verify_policy == VERIFY_STRICT && pin_sha256_len == 0u) ||
        (verify_policy == VERIFY_DANGER_ACCEPT_INVALID && pin_sha256_len == 0u) ||
        (verify_policy == VERIFY_PIN_LEAF_SHA256 && pin_sha256 != NULL &&
         pin_sha256_len == PIN_SHA256_LEN);
    if (name == NULL || !policy_ok ||
        (alpn_len > 0u && (alpn_wire == NULL || alpn_len > (size_t)UINT_MAX)) ||
        !fits_time_t(now_secs, &check_time) ||
        !build_sigalg_prefs(sig_codes, sig_count, sigalgs, MAX_SIG_SCHEMES + 3u, &sigalgs_len) ||
        !build_group_prefs(group_codes, group_count, groups, &groups_len)) {
        set_proto_err(err, RULE_ILLEGAL_PARAMETER, PHASE_CLIENT_HELLO);
        return NULL;
    }

    ERR_clear_error();
    uint32_t fail_rule = RULE_INTERNAL_ERROR;
    blood_tls_conn *c = calloc(1u, sizeof(*c));
    if (c == NULL) goto fail;
    c->hs_phase = PHASE_CLIENT_HELLO;
    c->verify_err = X509_V_OK;
    c->bypassed_verify_err = X509_V_OK;
    c->now_secs = now_secs;
    c->allow_invalid_certs = (verify_policy == VERIFY_DANGER_ACCEPT_INVALID) ? 1u : 0u;
    if (verify_policy == VERIFY_PIN_LEAF_SHA256) {
        memcpy(c->pin_sha256, pin_sha256, PIN_SHA256_LEN);
        c->has_pin = 1u;
    }
    c->state = STATE_INIT;

    if (alpn_len > 0u) {
        c->alpn_wire = malloc(alpn_len);
        if (c->alpn_wire == NULL) goto fail;
        memcpy(c->alpn_wire, alpn_wire, alpn_len);
        c->alpn_len = alpn_len;
    }

    c->ssl_ctx = SSL_CTX_new(TLS_client_method());
    if (c->ssl_ctx == NULL) goto fail;
    if (SSL_CTX_set_min_proto_version(c->ssl_ctx, TLS1_3_VERSION) != 1 ||
        SSL_CTX_set_max_proto_version(c->ssl_ctx, TLS1_3_VERSION) != 1 ||
        SSL_CTX_set_ciphersuites(c->ssl_ctx, TLS13_CIPHERSUITES) != 1 ||
        SSL_CTX_set1_group_ids(c->ssl_ctx, groups, groups_len) != 1) {
        goto fail;
    }
    if (SSL_CTX_set_verify_algorithm_prefs(c->ssl_ctx, sigalgs, sigalgs_len) != 1) {
        fail_rule = RULE_ILLEGAL_PARAMETER;
        goto fail;
    }
    /* No session caching or resumption; TLS 1.3 NewSessionTicket records are discarded. */
    (void)SSL_CTX_set_session_cache_mode(c->ssl_ctx, SSL_SESS_CACHE_OFF);
    (void)SSL_CTX_set_options(c->ssl_ctx, SSL_OP_NO_TICKET);
#ifdef SSL_OP_NO_RX_CERTIFICATE_COMPRESSION
    /* Keep inbound server certificates uncompressed (RFC 8879) so msg_record_cb sees type 11. */
    (void)SSL_CTX_set_options(c->ssl_ctx, SSL_OP_NO_RX_CERTIFICATE_COMPRESSION);
#endif
    (void)SSL_CTX_clear_mode(c->ssl_ctx, SSL_MODE_ENABLE_PARTIAL_WRITE);
    (void)SSL_CTX_set_max_cert_list(c->ssl_ctx, MAX_CERT_LIST_BYTES);
    if (c->has_pin != 0u) {
        SSL_CTX_set_custom_verify(c->ssl_ctx, SSL_VERIFY_PEER, verify_pin_cb);
    } else {
        SSL_CTX_set_verify(c->ssl_ctx, SSL_VERIFY_PEER, verify_record_cb);
        SSL_CTX_set_verify_depth(c->ssl_ctx, MAX_VERIFY_DEPTH);
    }

    c->ssl = SSL_new(c->ssl_ctx);
    if (c->ssl == NULL || SSL_set_app_data(c->ssl, c) != 1) goto fail;
    SSL_set_info_callback(c->ssl, info_alert_cb);
    SSL_set_msg_callback(c->ssl, msg_record_cb);
    SSL_set_connect_state(c->ssl);

    X509_VERIFY_PARAM *param = SSL_get0_param(c->ssl);
    if (param == NULL || !configure_server_name(c->ssl, param, name_kind, name, name_len)) {
        fail_rule = RULE_ILLEGAL_PARAMETER;
        goto fail;
    }
    X509_VERIFY_PARAM_set_time(param, check_time);
    if (X509_VERIFY_PARAM_set_flags(
            param, X509_V_FLAG_USE_CHECK_TIME | X509_V_FLAG_PARTIAL_CHAIN |
                   X509_V_FLAG_TRUSTED_FIRST) != 1) {
        goto fail;
    }
    if (alpn_len > 0u && SSL_set_alpn_protos(c->ssl, alpn_wire, (unsigned int)alpn_len) != 0) {
        fail_rule = RULE_ILLEGAL_PARAMETER;
        goto fail;
    }

    BIO *rbio = BIO_new(BIO_s_mem());
    BIO *wbio = BIO_new(BIO_s_mem());
    if (rbio == NULL || wbio == NULL) {
        BIO_free(rbio);
        BIO_free(wbio);
        goto fail;
    }
    (void)BIO_set_mem_eof_return(rbio, -1);
    SSL_set_bio(c->ssl, rbio, wbio);
    c->rbio = rbio;
    c->wbio = wbio;

    leave_ssl();
    return c;

fail:
    set_proto_err(err, fail_rule, PHASE_CLIENT_HELLO);
    conn_destroy(c);
    leave_ssl();
    return NULL;
}

int32_t blood_tls_conn_add_anchor(blood_tls_conn *c,
                                  const uint8_t *der, size_t der_len, raw_error *err) {
    clear_err(err);
    if (c == NULL) {
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        return STATUS_ERR_INVALID_ARG;
    }
    if (der == NULL || der_len == 0u || der_len > (size_t)LONG_MAX) {
        set_cert_err(err, CERT_BAD_ENCODING, 0u);
        return STATUS_ERR_INVALID_ARG;
    }
    ERR_clear_error();
    int32_t rc = STATUS_OK;
    if (c->is_server || c->state != STATE_INIT) {
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        rc = STATUS_ERR_STATE;
        goto done;
    }
    X509 *cert = X509_new();
    if (cert == NULL) {
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        rc = STATUS_ERR_NOMEM;
        goto done;
    }
    const unsigned char *p = der;
    if (d2i_X509(&cert, &p, (long)der_len) == NULL || p != der + der_len) {
        X509_free(cert);
        set_cert_err(err, CERT_BAD_ENCODING, 0u);
        rc = STATUS_ERR_TLS;
        goto done;
    }
    X509_STORE *store = SSL_CTX_get_cert_store(c->ssl_ctx);
    if (store == NULL) {
        X509_free(cert);
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        rc = STATUS_ERR_TLS;
        goto done;
    }
    if (X509_STORE_add_cert(store, cert) != 1) {
        uint32_t e = ERR_peek_last_error();
        if (ERR_GET_LIB(e) != ERR_LIB_X509 ||
            ERR_GET_REASON(e) != X509_R_CERT_ALREADY_IN_HASH_TABLE) {
            X509_free(cert);
            set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
            rc = STATUS_ERR_TLS;
            goto done;
        }
    }
    X509_free(cert);

done:
    leave_ssl();
    return rc;
}

/* Feeds at most one caller-framed record (or offending 5-byte header) and runs SSL_do_handshake. */
int32_t blood_tls_conn_step(blood_tls_conn *c,
                            const uint8_t *rec, size_t rec_len,
                            uint8_t *alpn_out, size_t alpn_cap,
                            raw_step_out *out, raw_error *err) {
    clear_err(err);
    if (c == NULL || out == NULL || (rec_len > 0u && rec == NULL) ||
        (alpn_cap > 0u && alpn_out == NULL)) {
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        return STATUS_ERR_INVALID_ARG;
    }
    memset(out, 0, sizeof(*out));
    ERR_clear_error();
    int32_t rc = STATUS_NEED_MORE;
    if (c->state == STATE_INIT) {
        c->state = STATE_HANDSHAKING;
    } else if (c->state != STATE_HANDSHAKING) {
        set_proto_err(err, RULE_INTERNAL_ERROR,
                      c->state == STATE_ESTABLISHED ? PHASE_CONNECTED : PHASE_CLIENT_HELLO);
        rc = STATUS_ERR_STATE;
        goto done;
    }

    if (rec_len > 0u) {
        size_t written = 0u;
        if (BIO_write_ex(c->rbio, rec, rec_len, &written) != 1 || written != rec_len) {
            out->consumed = (uint64_t)written;
            set_proto_err(err, RULE_INTERNAL_ERROR, current_phase(c, PHASE_SERVER_HELLO));
            c->state = STATE_FAILED;
            rc = STATUS_ERR_TLS;
            goto finish;
        }
        out->consumed = (uint64_t)written;
    }

    ERR_clear_error();
    int hr = SSL_do_handshake(c->ssl);
    if (hr == 1) {
        int info_ok = c->is_server
            ? extract_server_peer_info(c, alpn_out, alpn_cap, out, err)
            : extract_peer_info(c, alpn_out, alpn_cap, out, err);
        if (!info_ok) {
            (void)BIO_reset(c->wbio);
            c->state = STATE_FAILED;
            rc = STATUS_ERR_TLS;
        } else {
            if (c->alpn_wire != NULL) {
                OPENSSL_cleanse(c->alpn_wire, c->alpn_len);
                free(c->alpn_wire);
                c->alpn_wire = NULL;
                c->alpn_len = 0u;
            }
            c->state = STATE_ESTABLISHED;
            /* Leave wbio buffered so the caller checks the verified chain before draining. */
            rc = STATUS_ESTABLISHED;
        }
    } else {
        int se = SSL_get_error(c->ssl, hr);
        if (se == SSL_ERROR_WANT_READ) {
            if (err != NULL) err->phase = current_phase(c, PHASE_SERVER_HELLO);
            rc = STATUS_NEED_MORE;
        } else if (se == SSL_ERROR_WANT_WRITE) {
            (void)BIO_reset(c->wbio);
            c->state = STATE_FAILED;
            set_proto_err(err, RULE_INTERNAL_ERROR, current_phase(c, PHASE_FINISHED));
            rc = STATUS_ERR_TLS;
        } else {
            capture_ssl_error(c, se, PHASE_SERVER_HELLO, err);
            c->state = STATE_FAILED;
            rc = STATUS_ERR_TLS;
        }
    }

finish:
    out->tx_pending = (uint64_t)BIO_ctrl_pending(c->wbio);

done:
    leave_ssl();
    return rc;
}

int32_t blood_tls_conn_chain_cert(blood_tls_conn *c, uint32_t source, uint32_t index,
                                  uint8_t *out, size_t out_cap, uint64_t *need_len) {
    if (c == NULL || need_len == NULL || (out_cap > 0u && out == NULL) ||
        (source != CHAIN_PRIMARY && source != CHAIN_VERIFIED && source != CHAIN_WIRE)) {
        return STATUS_ERR_INVALID_ARG;
    }
    *need_len = 0u;
    ERR_clear_error();
    int32_t rc = STATUS_OK;
    if (c->state != STATE_ESTABLISHED) { rc = STATUS_ERR_STATE; goto done; }
    int use_wire = (source == CHAIN_WIRE) || (c->has_pin != 0u) ||
                   (source == CHAIN_PRIMARY && c->unverified != 0u);
    if (use_wire) {
        const STACK_OF(CRYPTO_BUFFER) *wbufs = SSL_get0_peer_certificates(c->ssl);
        size_t wcount = (wbufs != NULL) ? sk_CRYPTO_BUFFER_num(wbufs) : 0u;
        if (c->has_pin != 0u && source != CHAIN_WIRE && wcount > 1u) {
            wcount = 1u;
        }
        if (wcount == 0u || (size_t)index >= wcount) { rc = STATUS_ERR_INVALID_ARG; goto done; }
        const CRYPTO_BUFFER *buf = sk_CRYPTO_BUFFER_value(wbufs, (size_t)index);
        const uint8_t *data = (buf != NULL) ? CRYPTO_BUFFER_data(buf) : NULL;
        size_t len = (buf != NULL) ? CRYPTO_BUFFER_len(buf) : 0u;
        if (data == NULL || len == 0u) { rc = STATUS_ERR_TLS; goto done; }
        *need_len = (uint64_t)len;
        if (out_cap < len) { rc = STATUS_ERR_BUF_TOO_SMALL; goto done; }
        memcpy(out, data, len);
        rc = STATUS_OK;
        goto done;
    }
    STACK_OF(X509) *chain = SSL_get0_verified_chain(c->ssl);
    if (chain == NULL && source == CHAIN_VERIFIED && c->unverified != 0u) {
        chain = c->bypassed_chain;
    }
    size_t count = (chain != NULL) ? sk_X509_num(chain) : 0u;
    if (count == 0u || (size_t)index >= count) { rc = STATUS_ERR_INVALID_ARG; goto done; }
    X509 *cert = sk_X509_value(chain, (size_t)index);
    if (cert == NULL) { rc = STATUS_ERR_TLS; goto done; }
    int n = i2d_X509(cert, NULL);
    if (n <= 0) { rc = STATUS_ERR_TLS; goto done; }
    *need_len = (uint64_t)n;
    if (out_cap < (size_t)n) { rc = STATUS_ERR_BUF_TOO_SMALL; goto done; }
    unsigned char *p = out;
    int w = i2d_X509(cert, &p);
    rc = (w == n) ? STATUS_OK : STATUS_ERR_TLS;

done:
    leave_ssl();
    return rc;
}

/* Copies the TLS 1.3 client Finished verify_data (32 B for SHA-256, 48 B for SHA-384) without the
 * 4-byte handshake header: the value sent for clients, or received and verified for servers. */
int32_t blood_tls_conn_client_finished(blood_tls_conn *c,
                                       uint8_t *out, size_t out_cap, uint64_t *out_len) {
    ERR_clear_error();
    if (c == NULL || out_len == NULL || (out_cap > 0u && out == NULL)) {
        leave_ssl();
        return STATUS_ERR_INVALID_ARG;
    }
    *out_len = 0u;
    int32_t rc = STATUS_OK;
    uint8_t tmp[48];
    memset(tmp, 0, sizeof(tmp));
    if (c->state != STATE_ESTABLISHED || c->ssl == NULL) {
        rc = STATUS_ERR_STATE;
        goto done;
    }
    size_t n = c->is_server
        ? SSL_get_peer_finished(c->ssl, tmp, sizeof(tmp))
        : SSL_get_finished(c->ssl, tmp, sizeof(tmp));
    if (n != 32u && n != 48u) {
        rc = STATUS_ERR_TLS;
        goto done;
    }
    *out_len = (uint64_t)n;
    if (out_cap < n) {
        rc = STATUS_ERR_BUF_TOO_SMALL;
        goto done;
    }
    memcpy(out, tmp, n);

done:
    OPENSSL_cleanse(tmp, sizeof(tmp));
    leave_ssl();
    return rc;
}

/* AWS-LC queues a peer-requested KeyUpdate until SSL_write; flush it with a zero-length write. */
static int flush_pending_key_update(blood_tls_conn *c, raw_error *err) {
    if (SSL_get_key_update_type(c->ssl) == SSL_KEY_UPDATE_NONE) return 1;
    ERR_clear_error();
    int wr = SSL_write(c->ssl, NULL, 0);
    if (wr < 0 || SSL_get_key_update_type(c->ssl) != SSL_KEY_UPDATE_NONE) {
        int ke = SSL_get_error(c->ssl, wr);
        capture_ssl_error(c, ke, PHASE_CONNECTED, err);
        c->state = STATE_FAILED;
        return 0;
    }
    return 1;
}

/* Feeds at most one caller-framed record (or offending 5-byte header) unless data is buffered. */
int32_t blood_tls_conn_open_record(blood_tls_conn *c,
                                   const uint8_t *rec, size_t rec_len,
                                   uint8_t *plain_out, size_t plain_cap,
                                   raw_open_out *out, raw_error *err) {
    clear_err(err);
    if (c == NULL || out == NULL || plain_out == NULL || plain_cap == 0u ||
        (rec_len > 0u && rec == NULL)) {
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CONNECTED);
        return STATUS_ERR_INVALID_ARG;
    }
    memset(out, 0, sizeof(*out));
    ERR_clear_error();
    int32_t rc = STATUS_OK;
    if (c->state != STATE_ESTABLISHED) {
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CONNECTED);
        rc = STATUS_ERR_STATE;
        goto done;
    }

    size_t wbio_before = BIO_ctrl_pending(c->wbio);
    int had_buffered = (SSL_has_pending(c->ssl) != 0) || (BIO_ctrl_pending(c->rbio) > 0u);
    size_t fed = 0u;
    if (!had_buffered) {
        if (c->peer_closed) {
            rc = STATUS_PEER_CLOSED;
            goto finish;
        }
        if (rec_len == 0u) {
            rc = STATUS_NEED_MORE;
            goto finish;
        }
        size_t written = 0u;
        if (BIO_write_ex(c->rbio, rec, rec_len, &written) != 1 || written != rec_len) {
            out->consumed = (uint64_t)written;
            set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CONNECTED);
            c->state = STATE_FAILED;
            rc = STATUS_ERR_TLS;
            goto finish;
        }
        fed = written;
        out->consumed = (uint64_t)fed;
    }

    size_t read_cap = (plain_cap < MAX_PLAIN_RECORD) ? plain_cap : MAX_PLAIN_RECORD;
    size_t read_n = 0u;
    c->saw_app_header = 0u;
    c->saw_non_app = 0u;
    c->saw_rx_record = 0u;
    c->rx_hs_msgs = 0u;
    ERR_clear_error();
    int rr = SSL_read_ex(c->ssl, plain_out, read_cap, &read_n);
    if (rr == 1) {
        if (c->rx_hs_msgs > 0u && !charge_idle(c, (uint32_t)c->rx_hs_msgs, err)) {
            OPENSSL_cleanse(plain_out, read_cap);
            rc = STATUS_ERR_TLS;
        } else if (read_n > 0u) {
            c->idle = 0u;
            out->plain_len = (uint64_t)read_n;
            rc = STATUS_DATA;
        } else if (c->rx_hs_msgs == 0u && !charge_idle(c, 1u, err)) {
            OPENSSL_cleanse(plain_out, read_cap);
            rc = STATUS_ERR_TLS;
        } else {
            out->plain_len = 0u;
            rc = STATUS_DATA;
        }
        if (rc == STATUS_DATA && !flush_pending_key_update(c, err)) {
            OPENSSL_cleanse(plain_out, read_cap);
            out->plain_len = 0u;
            rc = STATUS_ERR_TLS;
        }
    } else {
        int se = SSL_get_error(c->ssl, rr);
        OPENSSL_cleanse(plain_out, read_cap);
        if (se == SSL_ERROR_ZERO_RETURN) {
            c->peer_closed = 1u;
            rc = STATUS_PEER_CLOSED;
        } else if (se == SSL_ERROR_WANT_READ || se == SSL_ERROR_WANT_WRITE) {
            if (c->saw_rx_record || c->rx_hs_msgs > 0u) {
                uint32_t charge = (c->rx_hs_msgs > 0u) ? (uint32_t)c->rx_hs_msgs : 1u;
                if (!charge_idle(c, charge, err)) rc = STATUS_ERR_TLS;
            }
            if (rc == STATUS_OK && !flush_pending_key_update(c, err)) {
                rc = STATUS_ERR_TLS;
            }
            if (rc == STATUS_OK) {
                int rbio_empty = (BIO_ctrl_pending(c->rbio) == 0u);
                int drained_buf = had_buffered && SSL_has_pending(c->ssl) == 0 && rbio_empty;
                int saw_empty_app = c->saw_app_header && !c->saw_non_app && c->rx_hs_msgs == 0u;
                if (se == SSL_ERROR_WANT_READ && read_n == 0u && saw_empty_app && rbio_empty) {
                    out->plain_len = 0u;
                    rc = STATUS_DATA;
                } else if (fed > 0u || BIO_ctrl_pending(c->wbio) > wbio_before || drained_buf) {
                    rc = STATUS_HANDLED;
                } else {
                    rc = STATUS_NEED_MORE;
                }
            }
        } else {
            capture_ssl_error(c, se, PHASE_CONNECTED, err);
            c->state = STATE_FAILED;
            rc = STATUS_ERR_TLS;
        }
    }

finish:
    out->tx_pending = (uint64_t)BIO_ctrl_pending(c->wbio);
    out->has_pending = (SSL_has_pending(c->ssl) != 0 || BIO_ctrl_pending(c->rbio) > 0u) ? 1u : 0u;
    out->peer_closed = c->peer_closed;

done:
    leave_ssl();
    return rc;
}

int32_t blood_tls_conn_seal_pair(blood_tls_conn *c,
                                 const uint8_t *head, size_t head_len,
                                 const uint8_t *body, size_t body_len,
                                 uint64_t *tx_pending, raw_error *err) {
    clear_err(err);
    if (c == NULL || tx_pending == NULL || (head_len > 0u && head == NULL) ||
        (body_len > 0u && body == NULL)) {
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CONNECTED);
        return STATUS_ERR_INVALID_ARG;
    }
    *tx_pending = 0u;
    ERR_clear_error();
    int32_t rc = STATUS_OK;
    if (c->state != STATE_ESTABLISHED) {
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CONNECTED);
        rc = STATUS_ERR_STATE;
        goto done;
    }
    int ok = 1;
    if (head_len > 0u && body_len > 0u &&
        head_len <= MAX_PLAIN_RECORD && body_len <= MAX_PLAIN_RECORD - head_len) {
        uint8_t combined[MAX_PLAIN_RECORD];
        size_t total = head_len + body_len;
        memcpy(combined, head, head_len);
        memcpy(combined + head_len, body, body_len);
        ok = ssl_write_all(c, combined, total, err);
        OPENSSL_cleanse(combined, total);
    } else {
        if (head_len > 0u) ok = ssl_write_all(c, head, head_len, err);
        if (ok && body_len > 0u) ok = ssl_write_all(c, body, body_len, err);
    }
    if (ok && (head_len > 0u || body_len > 0u)) c->idle = 0u;
    *tx_pending = (uint64_t)BIO_ctrl_pending(c->wbio);
    rc = ok ? STATUS_OK : STATUS_ERR_TLS;

done:
    leave_ssl();
    return rc;
}

int32_t blood_tls_conn_update_keys(blood_tls_conn *c, uint32_t request,
                                   uint64_t *tx_pending, raw_error *err) {
    clear_err(err);
    if (c == NULL || tx_pending == NULL || request > 1u) {
        set_proto_err(err, RULE_ILLEGAL_PARAMETER, PHASE_CONNECTED);
        return STATUS_ERR_INVALID_ARG;
    }
    *tx_pending = 0u;
    ERR_clear_error();
    int32_t rc = STATUS_OK;
    if (c->state != STATE_ESTABLISHED) {
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CONNECTED);
        rc = STATUS_ERR_STATE;
        goto done;
    }
    int mode = (request == 1u) ? SSL_KEY_UPDATE_REQUESTED : SSL_KEY_UPDATE_NOT_REQUESTED;
    int kr = SSL_key_update(c->ssl, mode);
    int wr = (kr == 1) ? SSL_write(c->ssl, NULL, 0) : -1;
    if (kr != 1 || wr < 0 || SSL_get_key_update_type(c->ssl) != SSL_KEY_UPDATE_NONE) {
        int se = SSL_get_error(c->ssl, kr == 1 ? wr : kr);
        capture_ssl_error(c, se, PHASE_CONNECTED, err);
        c->state = STATE_FAILED;
        rc = STATUS_ERR_TLS;
    }
    *tx_pending = (uint64_t)BIO_ctrl_pending(c->wbio);

done:
    leave_ssl();
    return rc;
}

int32_t blood_tls_conn_take_tx(blood_tls_conn *c,
                               uint8_t *out, size_t out_cap,
                               uint64_t *read_out, uint64_t *rem_out) {
    if (c == NULL || read_out == NULL || rem_out == NULL || (out_cap > 0u && out == NULL)) {
        return STATUS_ERR_INVALID_ARG;
    }
    *read_out = 0u;
    *rem_out = 0u;
    ERR_clear_error();
    int32_t rc = STATUS_OK;
    size_t pending = BIO_ctrl_pending(c->wbio);
    if (pending > 0u && out_cap > 0u) {
        size_t want = (pending < out_cap) ? pending : out_cap;
        size_t got = 0u;
        if (BIO_read_ex(c->wbio, out, want, &got) != 1) {
            rc = STATUS_ERR_TLS;
            goto done;
        }
        *read_out = (uint64_t)got;
    }
    *rem_out = (uint64_t)BIO_ctrl_pending(c->wbio);

done:
    leave_ssl();
    return rc;
}

int32_t blood_tls_conn_shutdown(blood_tls_conn *c, uint64_t *tx_pending) {
    if (c == NULL || tx_pending == NULL) return STATUS_ERR_INVALID_ARG;
    *tx_pending = 0u;
    ERR_clear_error();
    int32_t rc = STATUS_OK;
    if (c->state != STATE_ESTABLISHED) goto done;
    int sr = SSL_shutdown(c->ssl);
    if (sr >= 0 && (SSL_get_shutdown(c->ssl) & SSL_SENT_SHUTDOWN) != 0) {
        c->state = STATE_CLOSED;
        *tx_pending = (uint64_t)BIO_ctrl_pending(c->wbio);
        rc = STATUS_SHUTDOWN_SENT;
    } else {
        c->state = STATE_FAILED;
    }

done:
    leave_ssl();
    return rc;
}

void blood_tls_conn_free(blood_tls_conn *c) {
    if (c == NULL) return;
    ERR_clear_error();
    conn_destroy(c);
    leave_ssl();
}

/* ---- Server-side TLS 1.3 (one SSL_CTX per blood_tls_server, SSL_new per accept) ---- */

static uint8_t ascii_lower(uint8_t b) {
    return (b >= 'A' && b <= 'Z') ? (uint8_t)(b + ('a' - 'A')) : b;
}

static int ascii_eq_ci(const uint8_t *a, size_t alen, const uint8_t *b, size_t blen) {
    if (alen != blen) return 0;
    for (size_t i = 0u; i < alen; i++) {
        if (ascii_lower(a[i]) != ascii_lower(b[i])) return 0;
    }
    return 1;
}

static int looks_like_ipv4_ascii(const uint8_t *s, size_t len) {
    if (len == 0u) return 0;
    size_t dots = 0u;
    size_t part_len = 0u;
    unsigned part = 0u;
    for (size_t i = 0u; i <= len; i++) {
        if (i == len || s[i] == '.') {
            if (part_len == 0u || part_len > 3u || part > 255u) return 0;
            if (i < len) dots++;
            part_len = 0u;
            part = 0u;
        } else if (s[i] >= '0' && s[i] <= '9') {
            part = part * 10u + (unsigned)(s[i] - '0');
            part_len++;
        } else {
            return 0;
        }
    }
    return dots == 3u;
}

static int host_label_ok(const uint8_t *s, size_t len) {
    if (len == 0u || len > 63u) return 0;
    if (s[0] == '-' || s[len - 1u] == '-') return 0;
    for (size_t i = 0u; i < len; i++) {
        uint8_t b = s[i];
        int ok = (b >= 'a' && b <= 'z') || (b >= 'A' && b <= 'Z') ||
                 (b >= '0' && b <= '9') || b == '-';
        if (!ok) return 0;
    }
    return 1;
}

/* Matches pkg/tls dns_name_matches for validated ServerIdentity.names patterns (exact or `*.`). */
static int srv_dns_matches(const uint8_t *pat, size_t plen, const uint8_t *host, size_t hlen) {
    if (plen == 0u || plen > MAX_DNS_LEN || hlen == 0u || hlen > MAX_DNS_LEN) return 0;
    int wild = (plen >= 2u && pat[0] == '*' && pat[1] == '.');
    if (!wild) {
        return ascii_eq_ci(pat, plen, host, hlen);
    }
    if (looks_like_ipv4_ascii(host, hlen)) return 0;
    size_t dot = 0u;
    while (dot < hlen && host[dot] != '.') dot++;
    if (dot == 0u || dot >= hlen) return 0;
    if (!host_label_ok(host, dot)) return 0;
    return ascii_eq_ci(host + dot + 1u, hlen - dot - 1u, pat + 2u, plen - 2u);
}

static int srv_key_matches_sigalgs(uint32_t key_kind, const uint16_t *sigs, size_t n) {
    for (size_t i = 0u; i < n; i++) {
        uint16_t s = sigs[i];
        if (key_kind == KEY_KIND_ED25519 && s == SSL_SIGN_ED25519) return 1;
        if (key_kind == KEY_KIND_P256 && s == SSL_SIGN_ECDSA_SECP256R1_SHA256) return 1;
        if (key_kind == KEY_KIND_P384 && s == SSL_SIGN_ECDSA_SECP384R1_SHA384) return 1;
        if (key_kind == KEY_KIND_RSA &&
            (s == SSL_SIGN_RSA_PSS_RSAE_SHA256 ||
             s == SSL_SIGN_RSA_PSS_RSAE_SHA384 ||
             s == SSL_SIGN_RSA_PSS_RSAE_SHA512)) {
            return 1;
        }
    }
    return 0;
}

static int srv_any_name_matches(const blood_tls_server *srv, const uint8_t *host, size_t hlen) {
    for (size_t i = 0u; i < srv->id_count; i++) {
        const srv_identity *id = &srv->ids[i];
        for (size_t j = 0u; j < id->name_count; j++) {
            if (srv_dns_matches(id->names[j].bytes, id->names[j].len, host, hlen)) return 1;
        }
    }
    return 0;
}

static int srv_sni_cb(SSL *ssl, int *out_alert, void *arg) {
    const blood_tls_server *srv = (const blood_tls_server *)arg;
    blood_tls_conn *c = (ssl != NULL) ? (blood_tls_conn *)SSL_get_app_data(ssl) : NULL;
    if (srv == NULL || ssl == NULL) {
        if (out_alert != NULL) *out_alert = SSL_AD_INTERNAL_ERROR;
        return SSL_TLSEXT_ERR_ALERT_FATAL;
    }
    const char *sni = SSL_get_servername(ssl, TLSEXT_NAMETYPE_host_name);
    if (sni == NULL) return SSL_TLSEXT_ERR_NOACK;
    size_t slen = strlen(sni);
    if (srv_any_name_matches(srv, (const uint8_t *)sni, slen)) {
        return SSL_TLSEXT_ERR_OK;
    }
    if (srv->has_fallback) {
        return SSL_TLSEXT_ERR_NOACK;
    }
    if (c != NULL) {
        c->has_srv_err = 1u;
        c->srv_err_rule = RULE_UNRECOGNIZED_NAME;
    }
    if (out_alert != NULL) *out_alert = SSL_AD_UNRECOGNIZED_NAME;
    return SSL_TLSEXT_ERR_ALERT_FATAL;
}

static int srv_install_identity(SSL *ssl, const srv_identity *id) {
    if (id->leaf == NULL || id->pkey == NULL) return 0;
    if (SSL_use_certificate(ssl, id->leaf) != 1) return 0;
    for (size_t i = 0u; i < id->chain_count; i++) {
        if (SSL_add1_chain_cert(ssl, id->chain[i]) != 1) return 0;
    }
    if (SSL_use_PrivateKey(ssl, id->pkey) != 1) return 0;
    return 1;
}

static int srv_cert_cb(SSL *ssl, void *arg) {
    const blood_tls_server *srv = (const blood_tls_server *)arg;
    blood_tls_conn *c = (ssl != NULL) ? (blood_tls_conn *)SSL_get_app_data(ssl) : NULL;
    if (srv == NULL || ssl == NULL || srv->id_count == 0u) return 0;
    const uint16_t *peer_sigs = NULL;
    size_t peer_sig_count = SSL_get0_peer_verify_algorithms(ssl, &peer_sigs);
    const char *sni = SSL_get_servername(ssl, TLSEXT_NAMETYPE_host_name);
    if (sni != NULL) {
        const uint8_t *host = (const uint8_t *)sni;
        size_t hlen = strlen(sni);
        size_t first_matched = srv->id_count;
        for (int wild = 0; wild <= 1; wild++) {
            for (size_t i = 0u; i < srv->id_count; i++) {
                const srv_identity *id = &srv->ids[i];
                for (size_t j = 0u; j < id->name_count; j++) {
                    const srv_name *nm = &id->names[j];
                    int is_wild = (nm->len >= 2u && nm->bytes[0] == '*' && nm->bytes[1] == '.');
                    if (is_wild != wild) continue;
                    if (!srv_dns_matches(nm->bytes, nm->len, host, hlen)) continue;
                    if (first_matched == srv->id_count) first_matched = i;
                    if (srv_key_matches_sigalgs(id->key_kind, peer_sigs, peer_sig_count)) {
                        return srv_install_identity(ssl, id);
                    }
                }
            }
        }
        if (first_matched < srv->id_count) {
            /* Install the matched identity so AWS-LC emits handshake_failure for no common sigalg. */
            if (c != NULL) {
                c->has_srv_err = 1u;
                c->srv_err_rule = RULE_NO_COMMON_SIGNATURE;
            }
            return srv_install_identity(ssl, &srv->ids[first_matched]);
        }
        if (!srv->has_fallback || srv->fallback >= srv->id_count) {
            if (c != NULL) {
                c->has_srv_err = 1u;
                c->srv_err_rule = RULE_UNRECOGNIZED_NAME;
            }
            return 0;
        }
        return srv_install_identity(ssl, &srv->ids[srv->fallback]);
    }
    size_t idx = (srv->has_fallback && srv->fallback < srv->id_count) ? srv->fallback : 0u;
    return srv_install_identity(ssl, &srv->ids[idx]);
}

/* RFC 7301 server-preference ALPN selection; no overlap is fatal (no_application_protocol). */
static int srv_alpn_cb(SSL *ssl, const uint8_t **out, uint8_t *out_len,
                       const uint8_t *in, unsigned in_len, void *arg) {
    const blood_tls_server *srv = (const blood_tls_server *)arg;
    blood_tls_conn *c = (ssl != NULL) ? (blood_tls_conn *)SSL_get_app_data(ssl) : NULL;
    if (srv == NULL || srv->alpn_len == 0u) return SSL_TLSEXT_ERR_NOACK;
    size_t soff = 0u;
    while (soff < srv->alpn_len) {
        size_t slen = (size_t)srv->alpn_wire[soff];
        if (slen == 0u || slen > srv->alpn_len - soff - 1u) break;
        const uint8_t *sproto = srv->alpn_wire + soff + 1u;
        size_t coff = 0u;
        while (coff < (size_t)in_len) {
            size_t clen = (size_t)in[coff];
            if (clen > (size_t)in_len - coff - 1u) break;
            if (clen == slen && memcmp(in + coff + 1u, sproto, slen) == 0) {
                *out = in + coff + 1u;
                *out_len = (uint8_t)clen;
                return SSL_TLSEXT_ERR_OK;
            }
            coff += 1u + clen;
        }
        soff += 1u + slen;
    }
    if (c != NULL) {
        c->has_srv_err = 1u;
        c->srv_err_rule = RULE_NO_APPLICATION_PROTOCOL;
    }
    return SSL_TLSEXT_ERR_ALERT_FATAL;
}

static const char *suite_code_name(uint16_t code) {
    switch (code) {
        case 0x1301u: return "TLS_AES_128_GCM_SHA256";
        case 0x1302u: return "TLS_AES_256_GCM_SHA384";
        case 0x1303u: return "TLS_CHACHA20_POLY1305_SHA256";
        default: return NULL;
    }
}

static int format_ciphersuites(const uint16_t *codes, size_t count, char *buf, size_t cap) {
    if (count == 0u) {
        size_t n = sizeof(TLS13_CIPHERSUITES);
        if (n > cap) return 0;
        memcpy(buf, TLS13_CIPHERSUITES, n);
        return 1;
    }
    if (codes == NULL || count > 3u) return 0;
    size_t pos = 0u;
    for (size_t i = 0u; i < count; i++) {
        const char *name = suite_code_name(codes[i]);
        if (name == NULL) return 0;
        for (size_t j = 0u; j < i; j++) {
            if (codes[j] == codes[i]) return 0;
        }
        size_t nlen = strlen(name);
        size_t need = nlen + (i > 0u ? 1u : 0u);
        if (need >= cap - pos) return 0;
        if (i > 0u) buf[pos++] = ':';
        memcpy(buf + pos, name, nlen);
        pos += nlen;
    }
    buf[pos] = '\0';
    return 1;
}

static EVP_PKEY *build_ec_pkey(int nid, const uint8_t *scalar, size_t scalar_len) {
    EC_KEY *ec = EC_KEY_new_by_curve_name(nid);
    BIGNUM *priv = BN_bin2bn(scalar, scalar_len, NULL);
    EC_POINT *pub = NULL;
    EVP_PKEY *pkey = NULL;
    if (ec == NULL || priv == NULL) goto done;
    const EC_GROUP *group = EC_KEY_get0_group(ec);
    if (group == NULL) goto done;
    pub = EC_POINT_new(group);
    if (pub == NULL) goto done;
    if (EC_KEY_set_private_key(ec, priv) != 1 ||
        EC_POINT_mul(group, pub, priv, NULL, NULL, NULL) != 1 ||
        EC_KEY_set_public_key(ec, pub) != 1 ||
        EC_KEY_check_key(ec) != 1) {
        goto done;
    }
    pkey = EVP_PKEY_new();
    if (pkey == NULL || EVP_PKEY_assign_EC_KEY(pkey, ec) != 1) {
        EVP_PKEY_free(pkey);
        pkey = NULL;
        goto done;
    }
    ec = NULL; /* owned by pkey */

done:
    EC_POINT_free(pub);
    BN_clear_free(priv);
    EC_KEY_free(ec);
    return pkey;
}

static EVP_PKEY *build_rsa_pkey(const uint8_t *secret, size_t secret_len) {
    /* Layout from tls.internal.expose_server_key_secret: u16_be(k) || n(k) || e(8) || d,p,q,dp,dq,q_inv(k each). */
    if (secret_len < 10u) return NULL;
    size_t k = ((size_t)secret[0] << 8) | (size_t)secret[1];
    if (k == 0u || k > (SIZE_MAX - 10u) / 7u || secret_len != 10u + 7u * k) return NULL;
    size_t off = 2u;
    BIGNUM *n = BN_bin2bn(secret + off, k, NULL); off += k;
    BIGNUM *e = BN_bin2bn(secret + off, 8u, NULL); off += 8u;
    BIGNUM *d = BN_bin2bn(secret + off, k, NULL); off += k;
    BIGNUM *p = BN_bin2bn(secret + off, k, NULL); off += k;
    BIGNUM *q = BN_bin2bn(secret + off, k, NULL); off += k;
    BIGNUM *dp = BN_bin2bn(secret + off, k, NULL); off += k;
    BIGNUM *dq = BN_bin2bn(secret + off, k, NULL); off += k;
    BIGNUM *qi = BN_bin2bn(secret + off, k, NULL);
    RSA *rsa = NULL;
    EVP_PKEY *pkey = NULL;
    if (n == NULL || e == NULL || d == NULL || p == NULL ||
        q == NULL || dp == NULL || dq == NULL || qi == NULL) {
        goto done;
    }
    rsa = RSA_new_private_key(n, e, d, p, q, dp, dq, qi);
    if (rsa == NULL || RSA_check_key(rsa) != 1) goto done;
    pkey = EVP_PKEY_new();
    if (pkey == NULL || EVP_PKEY_assign_RSA(pkey, rsa) != 1) {
        EVP_PKEY_free(pkey);
        pkey = NULL;
        goto done;
    }
    rsa = NULL; /* owned by pkey */

done:
    RSA_free(rsa);
    BN_clear_free(qi);
    BN_clear_free(dq);
    BN_clear_free(dp);
    BN_clear_free(q);
    BN_clear_free(p);
    BN_clear_free(d);
    BN_free(e);
    BN_free(n);
    return pkey;
}

static EVP_PKEY *build_server_pkey(uint32_t key_kind, const uint8_t *secret, size_t secret_len) {
    if (secret == NULL) return NULL;
    switch (key_kind) {
        case KEY_KIND_ED25519:
            if (secret_len != 32u) return NULL;
            return EVP_PKEY_new_raw_private_key(EVP_PKEY_ED25519, NULL, secret, 32u);
        case KEY_KIND_P256:
            if (secret_len != 32u) return NULL;
            return build_ec_pkey(NID_X9_62_prime256v1, secret, 32u);
        case KEY_KIND_P384:
            if (secret_len != 48u) return NULL;
            return build_ec_pkey(NID_secp384r1, secret, 48u);
        case KEY_KIND_RSA:
            return build_rsa_pkey(secret, secret_len);
        default:
            return NULL;
    }
}

static X509 *parse_strict_x509(const uint8_t *der, size_t der_len) {
    if (der == NULL || der_len == 0u || der_len > (size_t)LONG_MAX) return NULL;
    const unsigned char *p = der;
    X509 *cert = d2i_X509(NULL, &p, (long)der_len);
    if (cert == NULL || p != der + der_len) {
        X509_free(cert);
        return NULL;
    }
    return cert;
}

static void server_destroy(blood_tls_server *srv) {
    if (srv == NULL) return;
    if (srv->ssl_ctx != NULL) SSL_CTX_free(srv->ssl_ctx);
    for (size_t i = 0u; i < srv->id_count; i++) {
        srv_identity *id = &srv->ids[i];
        X509_free(id->leaf);
        for (size_t j = 0u; j < id->chain_count; j++) X509_free(id->chain[j]);
        free(id->chain);
        EVP_PKEY_free(id->pkey);
        for (size_t j = 0u; j < id->name_count; j++) {
            if (id->names[j].bytes != NULL) {
                OPENSSL_cleanse(id->names[j].bytes, id->names[j].len);
                free(id->names[j].bytes);
            }
        }
        free(id->names);
    }
    free(srv->ids);
    if (srv->alpn_wire != NULL) {
        OPENSSL_cleanse(srv->alpn_wire, srv->alpn_len);
        free(srv->alpn_wire);
    }
    OPENSSL_cleanse(srv, sizeof(*srv));
    free(srv);
}

static void server_release(blood_tls_server *srv) {
    if (srv == NULL) return;
    if (atomic_fetch_sub_explicit(&srv->refs, 1u, memory_order_acq_rel) == 1u) {
        server_destroy(srv);
    }
}

blood_tls_server *blood_tls_server_new(blood_tls_ctx *ctx,
                                       const uint8_t *alpn_wire, size_t alpn_len,
                                       const uint16_t *suite_codes, size_t suite_count,
                                       const uint16_t *group_codes, size_t group_count,
                                       uint64_t fallback_idx, uint32_t has_fallback,
                                       raw_error *err) {
    clear_err(err);
    if (ctx == NULL || ctx->alive == 0u) {
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        return NULL;
    }
    char suites_str[128];
    uint16_t groups[MAX_GROUPS];
    size_t groups_len = 0u;
    if ((alpn_len > 0u && alpn_wire == NULL) ||
        has_fallback > 1u ||
        (has_fallback == 1u && fallback_idx > (uint64_t)SIZE_MAX) ||
        !format_ciphersuites(suite_codes, suite_count, suites_str, sizeof(suites_str)) ||
        !build_group_prefs(group_codes, group_count, groups, &groups_len)) {
        set_proto_err(err, RULE_ILLEGAL_PARAMETER, PHASE_CLIENT_HELLO);
        return NULL;
    }

    static const uint16_t SIGN_PREFS[6] = {
        SSL_SIGN_ECDSA_SECP256R1_SHA256,
        SSL_SIGN_ECDSA_SECP384R1_SHA384,
        SSL_SIGN_ED25519,
        SSL_SIGN_RSA_PSS_RSAE_SHA256,
        SSL_SIGN_RSA_PSS_RSAE_SHA384,
        SSL_SIGN_RSA_PSS_RSAE_SHA512,
    };

    ERR_clear_error();
    blood_tls_server *srv = calloc(1u, sizeof(*srv));
    if (srv == NULL) goto fail;
    atomic_init(&srv->refs, 1u);
    srv->has_fallback = (uint8_t)has_fallback;
    srv->fallback = (size_t)fallback_idx;

    if (alpn_len > 0u) {
        srv->alpn_wire = malloc(alpn_len);
        if (srv->alpn_wire == NULL) goto fail;
        memcpy(srv->alpn_wire, alpn_wire, alpn_len);
        srv->alpn_len = alpn_len;
    }

    srv->ssl_ctx = SSL_CTX_new(TLS_server_method());
    if (srv->ssl_ctx == NULL) goto fail;
    if (SSL_CTX_set_min_proto_version(srv->ssl_ctx, TLS1_3_VERSION) != 1 ||
        SSL_CTX_set_max_proto_version(srv->ssl_ctx, TLS1_3_VERSION) != 1 ||
        SSL_CTX_set_ciphersuites(srv->ssl_ctx, suites_str) != 1 ||
        SSL_CTX_set1_group_ids(srv->ssl_ctx, groups, groups_len) != 1 ||
        SSL_CTX_set_signing_algorithm_prefs(srv->ssl_ctx, SIGN_PREFS, 6u) != 1) {
        goto fail;
    }
    (void)SSL_CTX_set_session_cache_mode(srv->ssl_ctx, SSL_SESS_CACHE_OFF);
    (void)SSL_CTX_set_options(srv->ssl_ctx, SSL_OP_NO_TICKET | SSL_OP_CIPHER_SERVER_PREFERENCE);
    (void)SSL_CTX_set_num_tickets(srv->ssl_ctx, 0u);
    (void)SSL_CTX_clear_mode(srv->ssl_ctx, SSL_MODE_ENABLE_PARTIAL_WRITE);
    (void)SSL_CTX_set_tlsext_servername_callback(srv->ssl_ctx, srv_sni_cb);
    (void)SSL_CTX_set_tlsext_servername_arg(srv->ssl_ctx, srv);
    SSL_CTX_set_cert_cb(srv->ssl_ctx, srv_cert_cb, srv);
    if (alpn_len > 0u) {
        SSL_CTX_set_alpn_select_cb(srv->ssl_ctx, srv_alpn_cb, srv);
    }

    leave_ssl();
    return srv;

fail:
    set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
    server_destroy(srv);
    leave_ssl();
    return NULL;
}

int32_t blood_tls_server_add_identity(blood_tls_server *srv,
                                      uint32_t key_kind,
                                      const uint8_t *secret, size_t secret_len,
                                      const uint8_t *leaf_der, size_t leaf_len,
                                      uint64_t *out_idx, raw_error *err) {
    clear_err(err);
    if (srv == NULL || out_idx == NULL || secret == NULL || leaf_der == NULL) {
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        return STATUS_ERR_INVALID_ARG;
    }
    ERR_clear_error();
    X509 *leaf = parse_strict_x509(leaf_der, leaf_len);
    if (leaf == NULL) {
        set_cert_err(err, CERT_BAD_ENCODING, 0u);
        leave_ssl();
        return STATUS_ERR_TLS;
    }
    EVP_PKEY *pkey = build_server_pkey(key_kind, secret, secret_len);
    if (pkey == NULL || X509_check_private_key(leaf, pkey) != 1) {
        EVP_PKEY_free(pkey);
        X509_free(leaf);
        set_proto_err(err, RULE_ILLEGAL_PARAMETER, PHASE_CLIENT_HELLO);
        leave_ssl();
        return STATUS_ERR_TLS;
    }
    if (srv->id_count == SIZE_MAX / sizeof(srv_identity)) {
        EVP_PKEY_free(pkey);
        X509_free(leaf);
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        leave_ssl();
        return STATUS_ERR_NOMEM;
    }
    srv_identity *grown = realloc(srv->ids, (srv->id_count + 1u) * sizeof(srv_identity));
    if (grown == NULL) {
        EVP_PKEY_free(pkey);
        X509_free(leaf);
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        leave_ssl();
        return STATUS_ERR_NOMEM;
    }
    srv->ids = grown;
    srv_identity *slot = &srv->ids[srv->id_count];
    memset(slot, 0, sizeof(*slot));
    slot->key_kind = key_kind;
    slot->leaf = leaf;
    slot->pkey = pkey;
    *out_idx = (uint64_t)srv->id_count;
    srv->id_count++;
    leave_ssl();
    return STATUS_OK;
}

int32_t blood_tls_server_add_chain_cert(blood_tls_server *srv, uint64_t id_idx,
                                        const uint8_t *der, size_t der_len,
                                        raw_error *err) {
    clear_err(err);
    if (srv == NULL || id_idx >= (uint64_t)srv->id_count || der == NULL) {
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        return STATUS_ERR_INVALID_ARG;
    }
    ERR_clear_error();
    X509 *cert = parse_strict_x509(der, der_len);
    if (cert == NULL) {
        set_cert_err(err, CERT_BAD_ENCODING, 0u);
        leave_ssl();
        return STATUS_ERR_TLS;
    }
    srv_identity *id = &srv->ids[(size_t)id_idx];
    if (id->chain_count == SIZE_MAX / sizeof(X509 *)) {
        X509_free(cert);
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        leave_ssl();
        return STATUS_ERR_NOMEM;
    }
    X509 **grown = realloc(id->chain, (id->chain_count + 1u) * sizeof(X509 *));
    if (grown == NULL) {
        X509_free(cert);
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        leave_ssl();
        return STATUS_ERR_NOMEM;
    }
    id->chain = grown;
    id->chain[id->chain_count++] = cert;
    leave_ssl();
    return STATUS_OK;
}

int32_t blood_tls_server_add_name(blood_tls_server *srv, uint64_t id_idx,
                                  const uint8_t *name, size_t name_len,
                                  raw_error *err) {
    clear_err(err);
    if (srv == NULL || id_idx >= (uint64_t)srv->id_count ||
        name == NULL || name_len == 0u || name_len > MAX_DNS_LEN) {
        set_proto_err(err, RULE_ILLEGAL_PARAMETER, PHASE_CLIENT_HELLO);
        return STATUS_ERR_INVALID_ARG;
    }
    uint8_t *copy = malloc(name_len);
    if (copy == NULL) {
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        return STATUS_ERR_NOMEM;
    }
    for (size_t i = 0u; i < name_len; i++) copy[i] = ascii_lower(name[i]);
    srv_identity *id = &srv->ids[(size_t)id_idx];
    if (id->name_count == SIZE_MAX / sizeof(srv_name)) {
        free(copy);
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        return STATUS_ERR_NOMEM;
    }
    srv_name *grown = realloc(id->names, (id->name_count + 1u) * sizeof(srv_name));
    if (grown == NULL) {
        free(copy);
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        return STATUS_ERR_NOMEM;
    }
    id->names = grown;
    id->names[id->name_count].bytes = copy;
    id->names[id->name_count].len = name_len;
    id->name_count++;
    return STATUS_OK;
}

blood_tls_conn *blood_tls_server_accept(blood_tls_server *srv, raw_error *err) {
    clear_err(err);
    if (srv == NULL || srv->ssl_ctx == NULL || srv->id_count == 0u) {
        set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
        return NULL;
    }
    ERR_clear_error();
    blood_tls_conn *c = calloc(1u, sizeof(*c));
    if (c == NULL) goto fail;
    (void)atomic_fetch_add_explicit(&srv->refs, 1u, memory_order_relaxed);
    c->server = srv;
    c->is_server = 1u;
    c->verify_err = X509_V_OK;
    c->bypassed_verify_err = X509_V_OK;
    c->hs_phase = PHASE_CLIENT_HELLO;
    c->state = STATE_INIT;

    c->ssl = SSL_new(srv->ssl_ctx);
    if (c->ssl == NULL || SSL_set_app_data(c->ssl, c) != 1) goto fail;
    SSL_set_info_callback(c->ssl, info_alert_cb);
    SSL_set_msg_callback(c->ssl, msg_record_cb);
    SSL_set_accept_state(c->ssl);

    BIO *rbio = BIO_new(BIO_s_mem());
    BIO *wbio = BIO_new(BIO_s_mem());
    if (rbio == NULL || wbio == NULL) {
        BIO_free(rbio);
        BIO_free(wbio);
        goto fail;
    }
    (void)BIO_set_mem_eof_return(rbio, -1);
    SSL_set_bio(c->ssl, rbio, wbio);
    c->rbio = rbio;
    c->wbio = wbio;

    leave_ssl();
    return c;

fail:
    set_proto_err(err, RULE_INTERNAL_ERROR, PHASE_CLIENT_HELLO);
    conn_destroy(c);
    leave_ssl();
    return NULL;
}

void blood_tls_server_free(blood_tls_server *srv) {
    if (srv == NULL) return;
    ERR_clear_error();
    server_release(srv);
    leave_ssl();
}
