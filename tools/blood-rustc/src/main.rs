#![feature(rustc_private)]
#![forbid(unsafe_code)]

extern crate rustc_abi;
extern crate rustc_driver;
extern crate rustc_hir;
extern crate rustc_infer;
extern crate rustc_interface;
extern crate rustc_middle;
extern crate rustc_span;
extern crate rustc_trait_selection;

mod extract;
mod json;

use std::collections::BTreeSet;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, ExitCode};

use extract::{BuildInfo, CrateRequest, extract_json, is_valid_ident};
use json::JsonWriter;
use rustc_middle::ty::TyCtxt;

const BUILD_INFO: BuildInfo = BuildInfo {
    commit: env!("BLOOD_RUSTC_BUILD_COMMIT"),
    release: env!("BLOOD_RUSTC_BUILD_RELEASE"),
    host: env!("BLOOD_RUSTC_BUILD_HOST"),
    llvm_version: env!("BLOOD_RUSTC_BUILD_LLVM"),
};

const USAGE: &str = "\
blood-rustc: optional read-only rustc_driver extractor for Blood Rust interop

USAGE:
  blood-rustc --version-json
  blood-rustc --help
  blood-rustc extract --expect-commit <40-lower-hex> --crate <spec> [--crate <spec> ...] [--out <path>] -- <rustc-args...>

CRATE SPEC:
  <name> | <name>=<alias> | <name>@<16-lower-hex-scid> | <name>@<16-lower-hex-scid>=<alias>

NOTES:
  Forwarded <rustc-args...> must include --sysroot <dir> and must not pass -o, --emit, or --out-dir.
  Exits 2 on argument errors or any rustc commit-hash mismatch without writing --out.
";

struct ExtractArgs {
    expect_commit: String,
    crates: Vec<CrateRequest>,
    out_path: Option<PathBuf>,
    sysroot: PathBuf,
    rustc_args: Vec<String>,
}

fn is_lower_hex(s: &str, len: usize) -> bool {
    s.len() == len
        && s.bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

fn parse_crate_spec(raw: &str) -> Result<CrateRequest, String> {
    let (lhs, alias_opt) = match raw.split_once('=') {
        Some((l, r)) => (l, Some(r)),
        None => (raw, None),
    };
    let (name, scid) = match lhs.split_once('@') {
        Some((n, hex)) => {
            if !is_lower_hex(hex, 16) {
                return Err(format!(
                    "invalid stable crate id in --crate `{raw}` (expected 16 lowercase hex digits)"
                ));
            }
            let parsed = u64::from_str_radix(hex, 16)
                .map_err(|_| format!("invalid stable crate id in --crate `{raw}`"))?;
            (n, Some(parsed))
        }
        None => (lhs, None),
    };
    if !is_valid_ident(name) {
        return Err(format!("invalid Rust crate name in --crate `{raw}`"));
    }
    let alias = alias_opt.unwrap_or(name);
    if !is_valid_ident(alias) {
        return Err(format!("invalid mount alias in --crate `{raw}`"));
    }
    Ok(CrateRequest {
        name: name.to_string(),
        stable_crate_id: scid,
        alias: alias.to_string(),
    })
}

fn validate_rustc_args(args: &[String]) -> Result<PathBuf, String> {
    let mut sysroot: Option<PathBuf> = None;
    let mut i = 0;
    while i < args.len() {
        let a = &args[i];
        if a.starts_with("-o")
            || a == "--emit"
            || a.starts_with("--emit=")
            || a == "--out-dir"
            || a.starts_with("--out-dir=")
            || a.starts_with("-Cincremental=")
            || (a == "-C"
                && args
                    .get(i + 1)
                    .is_some_and(|v| v.starts_with("incremental=")))
        {
            return Err(format!(
                "blood-rustc is read-only; forwarded rustc argument `{a}` is refused"
            ));
        }
        if a == "--sysroot" {
            let val = args
                .get(i + 1)
                .ok_or_else(|| "missing value after --sysroot in rustc arguments".to_string())?;
            if val.is_empty() {
                return Err("empty --sysroot in rustc arguments".to_string());
            }
            if sysroot.is_some() {
                return Err("duplicate --sysroot in rustc arguments".to_string());
            }
            sysroot = Some(PathBuf::from(val));
            i += 2;
            continue;
        }
        if let Some(val) = a.strip_prefix("--sysroot=") {
            if val.is_empty() {
                return Err("empty --sysroot in rustc arguments".to_string());
            }
            if sysroot.is_some() {
                return Err("duplicate --sysroot in rustc arguments".to_string());
            }
            sysroot = Some(PathBuf::from(val));
        }
        i += 1;
    }
    sysroot.ok_or_else(|| {
        "forwarded rustc arguments must specify --sysroot <dir> explicitly".to_string()
    })
}

fn parse_extract_args(args: &[String]) -> Result<ExtractArgs, String> {
    let mut expect_commit: Option<String> = None;
    let mut crates = Vec::new();
    let mut aliases = BTreeSet::new();
    let mut out_path: Option<PathBuf> = None;
    let mut i = 0;
    let mut sep_at: Option<usize> = None;
    while i < args.len() {
        let a = &args[i];
        if a == "--" {
            sep_at = Some(i + 1);
            break;
        }
        match a.as_str() {
            "--expect-commit" => {
                if expect_commit.is_some() {
                    return Err("duplicate --expect-commit".to_string());
                }
                let val = args
                    .get(i + 1)
                    .ok_or_else(|| "missing value after --expect-commit".to_string())?;
                if !is_lower_hex(val, 40) {
                    return Err(format!(
                        "--expect-commit must be 40 lowercase hex digits (got `{val}`)"
                    ));
                }
                expect_commit = Some(val.clone());
                i += 2;
            }
            "--crate" => {
                let val = args
                    .get(i + 1)
                    .ok_or_else(|| "missing value after --crate".to_string())?;
                let req = parse_crate_spec(val)?;
                if !aliases.insert(req.alias.clone()) {
                    return Err(format!("duplicate --crate mount alias `{}`", req.alias));
                }
                crates.push(req);
                i += 2;
            }
            "--out" => {
                if out_path.is_some() {
                    return Err("duplicate --out".to_string());
                }
                let val = args
                    .get(i + 1)
                    .ok_or_else(|| "missing value after --out".to_string())?;
                if val.is_empty() {
                    return Err("--out path must not be empty".to_string());
                }
                out_path = Some(PathBuf::from(val));
                i += 2;
            }
            _ => {
                return Err(format!(
                    "unknown option `{a}` (pass rustc flags after `--`)"
                ));
            }
        }
    }
    let expect_commit = expect_commit
        .ok_or_else(|| "missing required --expect-commit <40-lower-hex>".to_string())?;
    if crates.is_empty() {
        return Err("at least one --crate <spec> is required".to_string());
    }
    let rest_start = sep_at.ok_or_else(|| "missing `-- <rustc-args...>` separator".to_string())?;
    let rustc_args = args[rest_start..].to_vec();
    if rustc_args.is_empty() {
        return Err("expected rustc arguments after `--`".to_string());
    }
    let sysroot = validate_rustc_args(&rustc_args)?;
    Ok(ExtractArgs {
        expect_commit,
        crates,
        out_path,
        sysroot,
        rustc_args,
    })
}

fn verify_sysroot_commit(sysroot: &Path, expected: &str) -> Result<(), String> {
    if expected != BUILD_INFO.commit {
        return Err(format!(
            "rustc commit-hash mismatch: --expect-commit is {expected}, blood-rustc was built for {}",
            BUILD_INFO.commit
        ));
    }
    let exe_name = if cfg!(windows) { "rustc.exe" } else { "rustc" };
    let rustc_bin = sysroot.join("bin").join(exe_name);
    let out = Command::new(&rustc_bin)
        .arg("-vV")
        .output()
        .map_err(|e| format!("failed to probe `{}`: {e}", rustc_bin.display()))?;
    if !out.status.success() {
        return Err(format!(
            "`{} -vV` exited with {}",
            rustc_bin.display(),
            out.status
        ));
    }
    let text = String::from_utf8(out.stdout)
        .map_err(|_| format!("`{} -vV` output is not valid UTF-8", rustc_bin.display()))?;
    let mut found: Option<&str> = None;
    for line in text.lines() {
        if let Some(rest) = line.strip_prefix("commit-hash:") {
            found = Some(rest.trim());
            break;
        }
    }
    let Some(actual) = found else {
        return Err(format!(
            "`{} -vV` did not report a commit-hash",
            rustc_bin.display()
        ));
    };
    if !is_lower_hex(actual, 40) || actual != BUILD_INFO.commit {
        return Err(format!(
            "sysroot rustc commit-hash mismatch: `{}` reported `{actual}`, blood-rustc was built for `{}`",
            rustc_bin.display(),
            BUILD_INFO.commit
        ));
    }
    Ok(())
}

fn version_json() -> String {
    let mut w = JsonWriter::with_capacity(256);
    w.begin_obj();
    w.field_u32("schema_version", 1);
    w.field_str("tool", "blood-rustc");
    w.field_str("rustc_commit", BUILD_INFO.commit);
    w.field_str("rustc_release", BUILD_INFO.release);
    w.field_str("host", BUILD_INFO.host);
    w.field_str("llvm_version", BUILD_INFO.llvm_version);
    w.end_obj();
    w.into_string()
}

struct ExtractorCallbacks {
    requests: Vec<CrateRequest>,
    result: Option<Result<String, String>>,
}

impl rustc_driver::Callbacks for ExtractorCallbacks {
    fn after_analysis<'tcx>(
        &mut self,
        _compiler: &rustc_interface::interface::Compiler,
        tcx: TyCtxt<'tcx>,
    ) -> rustc_driver::Compilation {
        self.result = Some(extract_json(tcx, &BUILD_INFO, &self.requests));
        rustc_driver::Compilation::Stop
    }
}

fn write_output(path: Option<&Path>, text: &str) -> Result<(), String> {
    match path {
        Some(p) => {
            let tmp_name = format!(
                ".{}.blood-rustc-tmp-{}",
                p.file_name().and_then(|n| n.to_str()).unwrap_or("snapshot"),
                std::process::id()
            );
            let tmp = p.with_file_name(tmp_name);
            let mut file = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&tmp)
                .map_err(|e| format!("failed to create `{}`: {e}", tmp.display()))?;
            if let Err(e) = file
                .write_all(text.as_bytes())
                .and_then(|()| file.sync_data())
            {
                drop(file);
                let _ = fs::remove_file(&tmp);
                return Err(format!("failed to write `{}`: {e}", tmp.display()));
            }
            drop(file);
            if let Err(e) = fs::rename(&tmp, p) {
                let _ = fs::remove_file(&tmp);
                return Err(format!("failed to publish `{}`: {e}", p.display()));
            }
            Ok(())
        }
        None => io::stdout()
            .write_all(text.as_bytes())
            .map_err(|e| format!("failed to write stdout: {e}")),
    }
}

fn run() -> ExitCode {
    let args: Vec<String> = std::env::args().collect();
    if args.len() < 2 {
        let _ = io::stderr().write_all(USAGE.as_bytes());
        return ExitCode::from(2);
    }
    match args[1].as_str() {
        "--help" | "-h" if args.len() == 2 => {
            let _ = io::stdout().write_all(USAGE.as_bytes());
            ExitCode::SUCCESS
        }
        "--version-json" if args.len() == 2 => {
            let _ = io::stdout().write_all(version_json().as_bytes());
            ExitCode::SUCCESS
        }
        "extract" => {
            let parsed = match parse_extract_args(&args[2..]) {
                Ok(p) => p,
                Err(msg) => {
                    eprintln!("blood-rustc: error: {msg}");
                    return ExitCode::from(2);
                }
            };
            if let Err(msg) = verify_sysroot_commit(&parsed.sysroot, &parsed.expect_commit) {
                eprintln!("blood-rustc: error: {msg}");
                return ExitCode::from(2);
            }
            let mut driver_args = Vec::with_capacity(parsed.rustc_args.len() + 1);
            driver_args.push("blood-rustc".to_string());
            driver_args.extend(parsed.rustc_args);
            let mut cb = ExtractorCallbacks {
                requests: parsed.crates,
                result: None,
            };
            let code = rustc_driver::catch_with_exit_code(|| {
                rustc_driver::run_compiler(&driver_args, &mut cb);
            });
            if code != ExitCode::SUCCESS {
                return ExitCode::from(1);
            }
            let json = match cb.result {
                Some(Ok(text)) => text,
                Some(Err(msg)) => {
                    eprintln!("blood-rustc: error: {msg}");
                    return ExitCode::from(1);
                }
                None => {
                    eprintln!("blood-rustc: error: rustc stopped before after_analysis");
                    return ExitCode::from(1);
                }
            };
            if let Err(msg) = write_output(parsed.out_path.as_deref(), &json) {
                eprintln!("blood-rustc: error: {msg}");
                return ExitCode::from(1);
            }
            ExitCode::SUCCESS
        }
        other => {
            eprintln!("blood-rustc: error: unknown command `{other}` (try --help)");
            ExitCode::from(2)
        }
    }
}

fn main() -> ExitCode {
    run()
}
