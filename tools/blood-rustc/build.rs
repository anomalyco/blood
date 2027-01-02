use std::env;
use std::process::Command;

fn is_lower_hex_40(s: &str) -> bool {
    s.len() == 40
        && s.bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn parse_field<'a>(text: &'a str, key: &str) -> Option<&'a str> {
    for line in text.lines() {
        if let Some(rest) = line.strip_prefix(key) {
            let val = rest.trim();
            if !val.is_empty() {
                return Some(val);
            }
        }
    }
    None
}

fn main() {
    println!("cargo:rerun-if-env-changed=RUSTC");
    println!("cargo:rerun-if-env-changed=RUSTUP_TOOLCHAIN");

    let rustc = env::var_os("RUSTC").unwrap_or_else(|| {
        panic!("blood-rustc build.rs: RUSTC environment variable is not set");
    });
    let out = Command::new(&rustc)
        .arg("-vV")
        .output()
        .unwrap_or_else(|e| panic!("blood-rustc build.rs: failed to execute rustc -vV: {e}"));
    if !out.status.success() {
        panic!(
            "blood-rustc build.rs: rustc -vV exited with {}: {}",
            out.status,
            String::from_utf8_lossy(&out.stderr)
        );
    }
    let text = String::from_utf8(out.stdout)
        .unwrap_or_else(|e| panic!("blood-rustc build.rs: rustc -vV output is not UTF-8: {e}"));

    let commit = parse_field(&text, "commit-hash:")
        .unwrap_or_else(|| panic!("blood-rustc build.rs: missing commit-hash in rustc -vV"));
    if !is_lower_hex_40(commit) {
        panic!(
            "blood-rustc build.rs: commit-hash must be 40 lowercase hex digits (got {commit:?})"
        );
    }
    let release = parse_field(&text, "release:")
        .unwrap_or_else(|| panic!("blood-rustc build.rs: missing release in rustc -vV"));
    let host = parse_field(&text, "host:")
        .unwrap_or_else(|| panic!("blood-rustc build.rs: missing host in rustc -vV"));
    let llvm = parse_field(&text, "LLVM version:")
        .unwrap_or_else(|| panic!("blood-rustc build.rs: missing LLVM version in rustc -vV"));

    println!("cargo:rustc-env=BLOOD_RUSTC_BUILD_COMMIT={commit}");
    println!("cargo:rustc-env=BLOOD_RUSTC_BUILD_RELEASE={release}");
    println!("cargo:rustc-env=BLOOD_RUSTC_BUILD_HOST={host}");
    println!("cargo:rustc-env=BLOOD_RUSTC_BUILD_LLVM={llvm}");
}
