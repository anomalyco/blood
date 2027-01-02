//! Minimal, deterministic, strict RFC 8259 JSON writer (zero external crates).

use std::fmt::Write;

pub struct JsonWriter {
    buf: String,
    need_comma: Vec<bool>,
}

impl JsonWriter {
    pub fn with_capacity(cap: usize) -> Self {
        Self {
            buf: String::with_capacity(cap),
            need_comma: Vec::with_capacity(16),
        }
    }

    pub fn into_string(mut self) -> String {
        debug_assert!(self.need_comma.is_empty(), "unclosed JSON container");
        self.buf.push('\n');
        self.buf
    }

    fn sep(&mut self) {
        if let Some(flag) = self.need_comma.last_mut() {
            if *flag {
                self.buf.push(',');
            } else {
                *flag = true;
            }
        }
    }

    pub fn begin_obj(&mut self) {
        self.sep();
        self.buf.push('{');
        self.need_comma.push(false);
    }

    pub fn end_obj(&mut self) {
        self.need_comma.pop();
        self.buf.push('}');
    }

    pub fn begin_arr(&mut self) {
        self.sep();
        self.buf.push('[');
        self.need_comma.push(false);
    }

    pub fn end_arr(&mut self) {
        self.need_comma.pop();
        self.buf.push(']');
    }

    pub fn key(&mut self, k: &str) {
        self.sep();
        push_escaped(&mut self.buf, k);
        self.buf.push(':');
        // Suppress the comma before the value that immediately follows this key.
        if let Some(flag) = self.need_comma.last_mut() {
            *flag = false;
        }
    }

    pub fn str_val(&mut self, s: &str) {
        self.sep();
        push_escaped(&mut self.buf, s);
    }

    pub fn opt_str(&mut self, s: Option<&str>) {
        match s {
            Some(v) => self.str_val(v),
            None => self.null_val(),
        }
    }

    pub fn bool_val(&mut self, b: bool) {
        self.sep();
        self.buf.push_str(if b { "true" } else { "false" });
    }

    pub fn u64_val(&mut self, n: u64) {
        self.sep();
        let _ = write!(self.buf, "{n}");
    }

    pub fn u32_val(&mut self, n: u32) {
        self.u64_val(u64::from(n));
    }

    pub fn u16_val(&mut self, n: u16) {
        self.u64_val(u64::from(n));
    }

    pub fn null_val(&mut self) {
        self.sep();
        self.buf.push_str("null");
    }

    pub fn field_str(&mut self, k: &str, v: &str) {
        self.key(k);
        self.str_val(v);
    }

    pub fn field_opt_str(&mut self, k: &str, v: Option<&str>) {
        self.key(k);
        self.opt_str(v);
    }

    pub fn field_bool(&mut self, k: &str, v: bool) {
        self.key(k);
        self.bool_val(v);
    }

    pub fn field_u64(&mut self, k: &str, v: u64) {
        self.key(k);
        self.u64_val(v);
    }

    pub fn field_u32(&mut self, k: &str, v: u32) {
        self.key(k);
        self.u32_val(v);
    }

    pub fn field_u16(&mut self, k: &str, v: u16) {
        self.key(k);
        self.u16_val(v);
    }
}

pub fn hex16(v: u64) -> String {
    format!("{v:016x}")
}

fn push_escaped(out: &mut String, s: &str) {
    out.push('"');
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\x08' => out.push_str("\\b"),
            '\x0c' => out.push_str("\\f"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
}
