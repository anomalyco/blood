#include "tree_sitter/parser.h"

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <string.h>

/// External tokens for Blood (matching `compiler/syntax/parse/`):
/// - `STRING_CONTENT`: plain fragment of `"..."`, stopping at `"`, `\`, or `$`
///   (newlines are allowed in ordinary strings per `parse/string/scan.blood`).
///   External so `//` / `///` extras cannot swallow text inside a string.
/// - `RAW_STRING`: `r"..."`, `r#"..."#`, ... with matching `#` counts (verbatim,
///   no escapes or interpolation, newlines allowed).
/// - `NO_NL_LBRACKET`: `[` not preceded by a line break, so a line-leading `[...]`
///   starts a list literal rather than indexing the prior expression.
/// - `NO_NL_LPAREN`: `(` not preceded by a line break, so a line-leading `(...)`
///   starts a tuple/match arm rather than calling the prior expression.
/// - `NO_NL_CLOSURE_LBRACE`: `{` not preceded by a line break that opens a
///   brace-closure header (`{ =>`, `{ x =>`, `{ mut x: T =>`, `{ (x) -> R =>`,
///   matching `block_closure_header` in `parse/closure.blood`). Keeps paren-less
///   trailing-closure calls disjoint from `construct_expr` (`Foo.Bar { a: 1 }`)
///   and from line-leading `{ ... }` blocks without merging type and expression
///   LR states.
/// - `MEMBER_DOT`: `.` continuing a postfix/path expression, matching
///   `expr_dot_literal_ahead` (`parse/expr.blood`): rejected after a line break
///   when the next token begins with `[A-Z]` or `{` (implicit variant `.Some` or
///   inferred struct `.{ ... }`), and never splitting `..`, `..=`, or `...`.
/// - `NO_POSTFIX_OPEN`: never emitted; valid immediately after contextual
///   prefix keywords (`assert`, `fail`, `try`, `defer`, `errdefer`) so `(`, `[`,
///   and `{` stay plain literals/blocks rather than postfixing the keyword.
/// - `NO_DETACHED_DOT`: never emitted; valid immediately after `assert` and
///   `fail` so same-line whitespace-separated `.Variant` / `.{` stays a plain
///   `.` while attached `assert.member` / `fail.member` and indented
///   multiline chains like `assert\n  .foo()` / `fail\n  .foo()` stay member
///   accesses (`fail_is_name` and `assert_takes_operand` in
///   `parse/expr.blood`).
/// - `NO_MEMBER_DOT`: never emitted; valid immediately after `try` so `.Variant`
///   and `.{` always start the `try` operand (`parse_try_kind` in
///   `parse/control.blood`).
/// - `ERROR_SENTINEL`: never emitted; lets the scanner back out cleanly during
///   Tree-sitter error recovery when all `valid_symbols` are enabled.

enum TokenType {
  STRING_CONTENT,
  RAW_STRING,
  NO_NL_LBRACKET,
  NO_NL_LPAREN,
  NO_NL_CLOSURE_LBRACE,
  MEMBER_DOT,
  NO_POSTFIX_OPEN,
  NO_DETACHED_DOT,
  NO_MEMBER_DOT,
  ERROR_SENTINEL,
};

enum { MAX_NEST_DEPTH = 64 };

enum TypeStopKind {
  STOP_NONE,
  STOP_COMMA,
  STOP_NEWLINE,
  STOP_RPAREN,
  STOP_FAT_ARROW,
};

void *tree_sitter_blood_external_scanner_create(void) { return NULL; }

void tree_sitter_blood_external_scanner_destroy(void *payload) {
  (void)payload;
}

unsigned tree_sitter_blood_external_scanner_serialize(void *payload,
                                                      char *buffer) {
  (void)payload;
  (void)buffer;
  return 0;
}

void tree_sitter_blood_external_scanner_deserialize(void *payload,
                                                    const char *buffer,
                                                    unsigned length) {
  (void)payload;
  (void)buffer;
  (void)length;
}

static bool is_newline(int32_t c) { return c == '\n' || c == '\r'; }

static bool is_hspace(int32_t c) {
  return c == ' ' || c == '\t' || c == '\v' || c == '\f' || c == 0xFEFF ||
         c == 0x2060 || c == 0x200B;
}

static bool is_string_stop(int32_t c) {
  return c == '"' || c == '\\' || c == '$';
}

static bool is_ident_start(int32_t c) {
  return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || c == '_';
}

static bool is_ident_cont(int32_t c) {
  return is_ident_start(c) || (c >= '0' && c <= '9');
}

/// Scans `#*"..."#*` immediately after a leading `r`. Sets `*matched` to true
/// when a `"` follows the optional `#` run (a raw string literal). Returns
/// false on `#` overflow or an unterminated raw string; returns true with
/// `*matched == false` when no `"` follows (e.g. `r#fn` or identifier `row`).
static bool scan_raw_string_after_r(TSLexer *lexer, bool *matched) {
  *matched = false;
  uint32_t hashes = 0;
  while (!lexer->eof(lexer) && lexer->lookahead == '#') {
    if (hashes == UINT32_MAX) return false;
    hashes++;
    lexer->advance(lexer, false);
  }
  if (lexer->eof(lexer) || lexer->lookahead != '"') return true;
  *matched = true;
  lexer->advance(lexer, false);
  while (!lexer->eof(lexer)) {
    if (lexer->lookahead == '"') {
      lexer->advance(lexer, false);
      uint32_t k = 0;
      while (k < hashes && !lexer->eof(lexer) && lexer->lookahead == '#') {
        k++;
        lexer->advance(lexer, false);
      }
      if (k == hashes) return true;
      continue;
    }
    lexer->advance(lexer, false);
  }
  return false;
}

/// Returns the first non-trivia lookahead code point (or 0 at EOF) without
/// advancing `mark_end`. Sets `*saw_nl` (when non-NULL) if a newline is crossed.
/// On a lone `/` (not starting `//`), the `/` is consumed and `'/'` is returned.
static int32_t peek_next_token_char(TSLexer *lexer, bool *saw_nl) {
  while (!lexer->eof(lexer)) {
    if (is_newline(lexer->lookahead)) {
      if (saw_nl) *saw_nl = true;
      lexer->advance(lexer, false);
    } else if (is_hspace(lexer->lookahead)) {
      lexer->advance(lexer, false);
    } else if (lexer->lookahead == '/') {
      lexer->advance(lexer, false);
      if (!lexer->eof(lexer) && lexer->lookahead == '/') {
        while (!lexer->eof(lexer) && !is_newline(lexer->lookahead)) {
          lexer->advance(lexer, false);
        }
      } else {
        return '/';
      }
    } else {
      return lexer->lookahead;
    }
  }
  return 0;
}

/// Skips whitespace and `//` line comments during lookahead (never calls
/// `mark_end`). Returns false on a lone `/` (not starting `//`) or EOF.
static bool skip_lookahead_trivia(TSLexer *lexer, bool *saw_nl) {
  int32_t c = peek_next_token_char(lexer, saw_nl);
  return c != 0 && c != '/';
}

static bool ident_eq(const char *buf, size_t cap, size_t len, const char *lit) {
  size_t n = strlen(lit);
  return len == n && n <= cap && memcmp(buf, lit, n) == 0;
}

/// Hard keywords excluded from `_ident` in `grammar.js`.
static bool is_hard_keyword(const char *buf, size_t cap, size_t len) {
  static const char *const kKeywords[] = {
      "let",      "if",      "else",     "match", "loop", "while", "for",
      "continue", "return",  "break",    "fn",    "struct", "enum", "const",
      "test",     "namespace", "priv",   "requires", "ensures", "mut", "move",
      "self",     "Self",    "true",     "false",
  };
  for (size_t i = 0; i < sizeof(kKeywords) / sizeof(kKeywords[0]); i++) {
    if (ident_eq(buf, cap, len, kKeywords[i])) return true;
  }
  return false;
}

/// Reads an identifier or `r#` raw identifier during lookahead. Stores up to
/// `cap` bytes in `buf` and saturates `*out_len` at `cap + 1` so `ident_eq`
/// never matches truncated names and cannot overflow.
static bool scan_ident(TSLexer *lexer, char *buf, size_t cap, size_t *out_len,
                       bool *is_raw) {
  *out_len = 0;
  *is_raw = false;
  if (lexer->eof(lexer) || !is_ident_start(lexer->lookahead)) return false;
  if (lexer->lookahead == 'r') {
    lexer->advance(lexer, false);
    if (!lexer->eof(lexer) && lexer->lookahead == '#') {
      lexer->advance(lexer, false);
      if (lexer->eof(lexer) || !is_ident_start(lexer->lookahead)) return false;
      *is_raw = true;
    } else {
      if (cap > 0) buf[0] = 'r';
      *out_len = 1;
    }
  }
  while (!lexer->eof(lexer) && is_ident_cont(lexer->lookahead)) {
    if (*out_len < cap) {
      buf[*out_len] = (char)lexer->lookahead;
      (*out_len)++;
    } else if (*out_len == cap) {
      (*out_len)++;
    }
    lexer->advance(lexer, false);
  }
  return *out_len > 0;
}

static bool skip_char_literal(TSLexer *lexer) {
  lexer->advance(lexer, false);
  while (!lexer->eof(lexer)) {
    if (lexer->lookahead == '\\') {
      lexer->advance(lexer, false);
      if (lexer->eof(lexer) || is_newline(lexer->lookahead)) return false;
      lexer->advance(lexer, false);
    } else if (lexer->lookahead == '\'') {
      lexer->advance(lexer, false);
      return true;
    } else if (is_newline(lexer->lookahead)) {
      return false;
    } else {
      lexer->advance(lexer, false);
    }
  }
  return false;
}

static bool skip_balanced(TSLexer *lexer, int32_t open, size_t depth);

/// Skips `"..."` or `"""..."""` starting with the opening `"` already checked.
/// Handles `\` escapes in both forms and, when `allow_interp` is true (not
/// `b"` / `c"`), skips `$$` and nested `${...}` interpolation holes.
static bool skip_string_or_block_string(TSLexer *lexer, size_t depth,
                                        bool allow_interp) {
  lexer->advance(lexer, false);
  bool is_block = false;
  if (!lexer->eof(lexer) && lexer->lookahead == '"') {
    lexer->advance(lexer, false);
    if (!lexer->eof(lexer) && lexer->lookahead == '"') {
      lexer->advance(lexer, false);
      is_block = true;
    } else {
      return true;
    }
  }
  uint32_t quotes = 0;
  while (!lexer->eof(lexer)) {
    int32_t c = lexer->lookahead;
    if (c == '\\') {
      quotes = 0;
      lexer->advance(lexer, false);
      if (lexer->eof(lexer)) return false;
      lexer->advance(lexer, false);
    } else if (allow_interp && c == '$') {
      quotes = 0;
      lexer->advance(lexer, false);
      if (!lexer->eof(lexer) && lexer->lookahead == '$') {
        lexer->advance(lexer, false);
      } else if (!lexer->eof(lexer) && lexer->lookahead == '{') {
        if (!skip_balanced(lexer, '{', depth + 1)) return false;
      }
    } else if (c == '"') {
      lexer->advance(lexer, false);
      if (!is_block) return true;
      quotes++;
      if (quotes == 3) return true;
    } else {
      quotes = 0;
      lexer->advance(lexer, false);
    }
  }
  return false;
}

/// Skips a balanced `(...)`, `[...]`, or `{...}` starting at `open`, ignoring
/// delimiters inside strings, raw strings, chars, and `//` line comments.
static bool skip_balanced(TSLexer *lexer, int32_t open, size_t depth) {
  if (depth >= MAX_NEST_DEPTH) return false;
  char stack[MAX_NEST_DEPTH];
  size_t sp = 1;
  stack[0] = (char)open;
  lexer->advance(lexer, false);
  while (!lexer->eof(lexer) && sp > 0) {
    int32_t c = lexer->lookahead;
    if (c == '/') {
      lexer->advance(lexer, false);
      if (!lexer->eof(lexer) && lexer->lookahead == '/') {
        while (!lexer->eof(lexer) && !is_newline(lexer->lookahead)) {
          lexer->advance(lexer, false);
        }
      }
    } else if (c == '"') {
      if (!skip_string_or_block_string(lexer, depth + sp, true)) return false;
    } else if (c == '\'') {
      if (!skip_char_literal(lexer)) return false;
    } else if (c == 'r') {
      lexer->advance(lexer, false);
      bool matched = false;
      if (!scan_raw_string_after_r(lexer, &matched)) return false;
      if (!matched) {
        while (!lexer->eof(lexer) && is_ident_cont(lexer->lookahead)) {
          lexer->advance(lexer, false);
        }
      }
    } else if (c == 'b' || c == 'c') {
      lexer->advance(lexer, false);
      if (!lexer->eof(lexer) && lexer->lookahead == '"') {
        if (!skip_string_or_block_string(lexer, depth + sp, false)) {
          return false;
        }
      } else {
        while (!lexer->eof(lexer) && is_ident_cont(lexer->lookahead)) {
          lexer->advance(lexer, false);
        }
      }
    } else if (is_ident_start(c)) {
      while (!lexer->eof(lexer) && is_ident_cont(lexer->lookahead)) {
        lexer->advance(lexer, false);
      }
    } else if (c == '(' || c == '[' || c == '{') {
      if (depth + sp >= MAX_NEST_DEPTH) return false;
      stack[sp++] = (char)c;
      lexer->advance(lexer, false);
    } else if (c == ')' || c == ']' || c == '}') {
      char want = (c == ')') ? '(' : (c == ']') ? '[' : '{';
      if (stack[sp - 1] != want) return false;
      sp--;
      lexer->advance(lexer, false);
    } else {
      lexer->advance(lexer, false);
    }
  }
  return sp == 0;
}

/// Skips `{ a, b.c }` (`brace_list` in `from { ... }` / `fails { ... }`).
/// Rejects `=>` so `S { a: from { b => b } }` never looks like a type.
static bool skip_brace_list(TSLexer *lexer) {
  if (lexer->eof(lexer) || lexer->lookahead != '{') return false;
  lexer->advance(lexer, false);
  for (;;) {
    if (!skip_lookahead_trivia(lexer, NULL)) return false;
    if (lexer->lookahead == '}') {
      lexer->advance(lexer, false);
      return true;
    }
    char buf[16];
    size_t len = 0;
    bool is_raw = false;
    if (!scan_ident(lexer, buf, sizeof(buf), &len, &is_raw)) return false;
    for (;;) {
      if (!skip_lookahead_trivia(lexer, NULL)) return false;
      if (lexer->lookahead != '.') break;
      lexer->advance(lexer, false);
      if (!skip_lookahead_trivia(lexer, NULL)) return false;
      if (!scan_ident(lexer, buf, sizeof(buf), &len, &is_raw)) return false;
    }
    if (lexer->lookahead == ',') {
      lexer->advance(lexer, false);
    }
  }
}

/// Scans a `_type_nfa` annotation (after `:` or `->`) during lookahead.
/// Leaves the cursor on `,` (`STOP_COMMA`), `)` (`STOP_RPAREN`), or the start
/// of the next line's binder (`STOP_NEWLINE`); consumes `=>` when returning
/// `STOP_FAT_ARROW`.
static enum TypeStopKind scan_type_until(TSLexer *lexer, bool allow_comma,
                                         bool allow_rparen,
                                         bool allow_fat_arrow) {
  uint32_t angles = 0;
  uint32_t pipes = 0;
  bool saw_token = false;
  bool after_dot = false;
  bool after_brace_kw = false;
  bool after_dollar = false;
  bool after_arrow = false;
  bool after_pipe_opener = true;
  bool expect_atom = true;
  for (;;) {
    bool saw_nl = false;
    if (!skip_lookahead_trivia(lexer, &saw_nl)) return STOP_NONE;
    int32_t c = lexer->lookahead;
    bool top = (angles == 0 && pipes == 0);
    if (top) {
      bool complete = saw_token && !after_dot && !after_dollar && !after_arrow;
      if (allow_comma && c == ',') return complete ? STOP_COMMA : STOP_NONE;
      if (allow_rparen && c == ')') return complete ? STOP_RPAREN : STOP_NONE;
      if (c == '=') {
        lexer->advance(lexer, false);
        if (allow_fat_arrow && complete && !lexer->eof(lexer) &&
            lexer->lookahead == '>') {
          lexer->advance(lexer, false);
          return STOP_FAT_ARROW;
        }
        return STOP_NONE;
      }
      if (allow_rparen && saw_nl && saw_token && !expect_atom &&
          is_ident_start(c)) {
        return STOP_NEWLINE;
      }
    }
    bool prev_dot = after_dot;
    bool prev_brace_kw = after_brace_kw;
    bool prev_dollar = after_dollar;
    bool prev_pipe_opener = after_pipe_opener;
    bool prev_expect_atom = expect_atom;
    after_dot = false;
    after_brace_kw = false;
    after_dollar = false;
    after_arrow = false;
    after_pipe_opener = false;
    expect_atom = false;

    if (c == '{') {
      if (!prev_brace_kw || !skip_brace_list(lexer)) return STOP_NONE;
      saw_token = true;
    } else if (c == '(' || c == '[') {
      if (!prev_expect_atom || !skip_balanced(lexer, c, 0)) return STOP_NONE;
      saw_token = true;
    } else if (c == '<') {
      if (!saw_token || angles >= MAX_NEST_DEPTH) return STOP_NONE;
      angles++;
      lexer->advance(lexer, false);
      after_pipe_opener = true;
      expect_atom = true;
    } else if (c == '>') {
      if (angles == 0) return STOP_NONE;
      angles--;
      lexer->advance(lexer, false);
    } else if (c == '|') {
      if (prev_pipe_opener) {
        if (pipes >= MAX_NEST_DEPTH) return STOP_NONE;
        pipes++;
      } else if (pipes > 0) {
        pipes--;
      } else {
        return STOP_NONE;
      }
      lexer->advance(lexer, false);
      saw_token = true;
      expect_atom = (pipes > 0);
    } else if (c == '-') {
      lexer->advance(lexer, false);
      if (lexer->eof(lexer) || lexer->lookahead != '>') return STOP_NONE;
      lexer->advance(lexer, false);
      saw_token = true;
      after_arrow = true;
      after_pipe_opener = true;
      expect_atom = true;
    } else if (c == '.') {
      if (!saw_token || prev_dot) return STOP_NONE;
      lexer->advance(lexer, false);
      after_dot = true;
      expect_atom = true;
    } else if (c == '$') {
      lexer->advance(lexer, false);
      saw_token = true;
      after_dollar = true;
      expect_atom = true;
    } else if ((c == ',' || c == ':') && !top) {
      lexer->advance(lexer, false);
      after_pipe_opener = true;
      expect_atom = true;
    } else if (c == '=' && !top) {
      lexer->advance(lexer, false);
      if (lexer->eof(lexer) || lexer->lookahead != '>') return STOP_NONE;
      lexer->advance(lexer, false);
      after_pipe_opener = true;
      expect_atom = true;
    } else if (c >= '0' && c <= '9' && angles > 0) {
      while (!lexer->eof(lexer) && is_ident_cont(lexer->lookahead)) {
        lexer->advance(lexer, false);
      }
      saw_token = true;
    } else if (is_ident_start(c)) {
      char buf[16];
      size_t len = 0;
      bool is_raw = false;
      if (!scan_ident(lexer, buf, sizeof(buf), &len, &is_raw)) return STOP_NONE;
      bool plain = !is_raw && !prev_dot && !prev_dollar;
      bool is_fn = plain && ident_eq(buf, sizeof(buf), len, "fn");
      bool is_self_ty = plain && ident_eq(buf, sizeof(buf), len, "Self");
      bool is_pipe_binder =
          plain && pipes > 0 &&
          (ident_eq(buf, sizeof(buf), len, "mut") ||
           ident_eq(buf, sizeof(buf), len, "move"));
      if (plain && !is_fn && !is_self_ty && !is_pipe_binder &&
          is_hard_keyword(buf, sizeof(buf), len)) {
        return STOP_NONE;
      }
      bool is_view = plain && ident_eq(buf, sizeof(buf), len, "view");
      bool is_dyn = plain && ident_eq(buf, sizeof(buf), len, "dyn");
      after_brace_kw =
          plain && (ident_eq(buf, sizeof(buf), len, "from") ||
                    ident_eq(buf, sizeof(buf), len, "fails"));
      after_pipe_opener = is_view || is_pipe_binder;
      expect_atom =
          is_fn || is_view || is_dyn || after_brace_kw || is_pipe_binder;
      saw_token = true;
    } else {
      return STOP_NONE;
    }
  }
}

/// Scans one `[mut|move] name [: _type_nfa]` binder and returns the delimiter
/// following it (`STOP_COMMA`, `STOP_NEWLINE`, `STOP_RPAREN`, or consumed
/// `STOP_FAT_ARROW`), or `STOP_NONE`.
static enum TypeStopKind scan_one_binder(TSLexer *lexer, bool in_paren) {
  char buf[16];
  size_t len = 0;
  bool is_raw = false;
  if (!scan_ident(lexer, buf, sizeof(buf), &len, &is_raw)) return STOP_NONE;
  if (!is_raw && (ident_eq(buf, sizeof(buf), len, "mut") ||
                  ident_eq(buf, sizeof(buf), len, "move"))) {
    if (!skip_lookahead_trivia(lexer, NULL)) return STOP_NONE;
    if (!scan_ident(lexer, buf, sizeof(buf), &len, &is_raw)) return STOP_NONE;
  }
  if (!is_raw && is_hard_keyword(buf, sizeof(buf), len)) return STOP_NONE;

  bool saw_nl = false;
  if (!skip_lookahead_trivia(lexer, &saw_nl)) return STOP_NONE;
  if (lexer->lookahead == ':') {
    lexer->advance(lexer, false);
    return scan_type_until(lexer, true, in_paren, !in_paren);
  }
  if (lexer->lookahead == ',') return STOP_COMMA;
  if (in_paren && lexer->lookahead == ')') return STOP_RPAREN;
  if (in_paren && saw_nl && is_ident_start(lexer->lookahead)) {
    return STOP_NEWLINE;
  }
  if (!in_paren && lexer->lookahead == '=') {
    lexer->advance(lexer, false);
    if (!lexer->eof(lexer) && lexer->lookahead == '>') {
      lexer->advance(lexer, false);
      return STOP_FAT_ARROW;
    }
  }
  return STOP_NONE;
}

/// Returns true iff the stream immediately after `{` starts a `_block_header`:
/// `=>`, `block_params =>`, or `(block_params?) -> _type_nfa =>`.
static bool scan_closure_header(TSLexer *lexer) {
  if (!skip_lookahead_trivia(lexer, NULL)) return false;
  if (lexer->lookahead == '=') {
    lexer->advance(lexer, false);
    return !lexer->eof(lexer) && lexer->lookahead == '>';
  }
  if (lexer->lookahead == '(') {
    lexer->advance(lexer, false);
    for (;;) {
      if (!skip_lookahead_trivia(lexer, NULL)) return false;
      if (lexer->lookahead == ')') {
        lexer->advance(lexer, false);
        break;
      }
      enum TypeStopKind stop = scan_one_binder(lexer, true);
      if (stop == STOP_RPAREN) {
        lexer->advance(lexer, false);
        break;
      }
      if (stop == STOP_COMMA) {
        lexer->advance(lexer, false);
      } else if (stop != STOP_NEWLINE) {
        return false;
      }
    }
    if (!skip_lookahead_trivia(lexer, NULL)) return false;
    if (lexer->lookahead != '-') return false;
    lexer->advance(lexer, false);
    if (lexer->eof(lexer) || lexer->lookahead != '>') return false;
    lexer->advance(lexer, false);
    return scan_type_until(lexer, false, false, true) == STOP_FAT_ARROW;
  }
  for (;;) {
    enum TypeStopKind stop = scan_one_binder(lexer, false);
    if (stop == STOP_FAT_ARROW) return true;
    if (stop != STOP_COMMA) return false;
    lexer->advance(lexer, false);
    if (!skip_lookahead_trivia(lexer, NULL)) return false;
    if (lexer->lookahead == '=') {
      lexer->advance(lexer, false);
      return !lexer->eof(lexer) && lexer->lookahead == '>';
    }
  }
}

bool tree_sitter_blood_external_scanner_scan(void *payload, TSLexer *lexer,
                                             const bool *valid_symbols) {
  (void)payload;
  if (valid_symbols[ERROR_SENTINEL]) return false;

  if (valid_symbols[STRING_CONTENT]) {
    if (lexer->eof(lexer) || is_string_stop(lexer->lookahead)) return false;
    lexer->advance(lexer, false);
    while (!lexer->eof(lexer) && !is_string_stop(lexer->lookahead)) {
      lexer->advance(lexer, false);
    }
    lexer->mark_end(lexer);
    lexer->result_symbol = STRING_CONTENT;
    return true;
  }

  if (!valid_symbols[RAW_STRING] && !valid_symbols[NO_NL_LBRACKET] &&
      !valid_symbols[NO_NL_LPAREN] && !valid_symbols[NO_NL_CLOSURE_LBRACE] &&
      !valid_symbols[MEMBER_DOT]) {
    return false;
  }

  bool saw_newline = false;
  bool saw_hspace = false;
  while (!lexer->eof(lexer)) {
    if (is_newline(lexer->lookahead)) {
      saw_newline = true;
      lexer->advance(lexer, true);
    } else if (is_hspace(lexer->lookahead)) {
      saw_hspace = true;
      lexer->advance(lexer, true);
    } else {
      break;
    }
  }
  if (lexer->eof(lexer)) return false;

  if (valid_symbols[RAW_STRING] && lexer->lookahead == 'r') {
    lexer->advance(lexer, false);
    bool matched = false;
    if (!scan_raw_string_after_r(lexer, &matched) || !matched) return false;
    lexer->mark_end(lexer);
    lexer->result_symbol = RAW_STRING;
    return true;
  }

  if (valid_symbols[NO_NL_LBRACKET] && !valid_symbols[NO_POSTFIX_OPEN] &&
      !saw_newline && lexer->lookahead == '[') {
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    lexer->result_symbol = NO_NL_LBRACKET;
    return true;
  }

  if (valid_symbols[NO_NL_LPAREN] && !valid_symbols[NO_POSTFIX_OPEN] &&
      !saw_newline && lexer->lookahead == '(') {
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    lexer->result_symbol = NO_NL_LPAREN;
    return true;
  }

  if (valid_symbols[NO_NL_CLOSURE_LBRACE] && !valid_symbols[NO_POSTFIX_OPEN] &&
      !saw_newline && lexer->lookahead == '{') {
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    if (scan_closure_header(lexer)) {
      lexer->result_symbol = NO_NL_CLOSURE_LBRACE;
      return true;
    }
    return false;
  }

  if (valid_symbols[MEMBER_DOT] && !valid_symbols[NO_MEMBER_DOT] &&
      !(valid_symbols[NO_DETACHED_DOT] && !saw_newline && saw_hspace) &&
      lexer->lookahead == '.') {
    lexer->advance(lexer, false);
    lexer->mark_end(lexer);
    if (!lexer->eof(lexer) && lexer->lookahead == '.') return false;
    if (saw_newline) {
      int32_t c = peek_next_token_char(lexer, NULL);
      if ((c >= 'A' && c <= 'Z') || c == '{') return false;
    }
    lexer->result_symbol = MEMBER_DOT;
    return true;
  }

  return false;
}
