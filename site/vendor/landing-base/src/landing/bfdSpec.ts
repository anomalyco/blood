import type { TabSpec } from "./BenchCharts"
import { mib, pair } from "./rows"

// Standalone leak-free bfd spec + code excerpts (extracted from benchSpecs.ts / toolExcerpts.ts
// so public builds of /bfd never bundle unreleased sibling tool specs).
const ms1 = { d: 1 }

export type BfdTab = "time" | "rss" | "cpu" | "serial"
export const BFD_TABS: [BfdTab, string][] = [
  ["time", "time"],
  ["rss", "memory"],
  ["cpu", "cpu"],
  ["serial", "one thread"],
]
const bfdDetail = { detailLabel: "verify ↓", detailHref: "#verify" }

export const BFD: Record<BfdTab, TabSpec> = {
  time: {
    rivalTitle: "fd 10.5.2 · 8 cores · warm",
    rivalCol: "fd",
    rivalHead: "fd (8 cores)",
    footLeft: "373,809 files · 23/23 byte-exact sorted",
    ...bfdDetail,
    rows: [
      pair("default ''", 62.27, 149.71, ms1),
      pair("-u ''", 47.93, 100.30, ms1),
      pair("-H -I -e jpg", 47.83, 76.29, ms1),
      pair("-H -I -t l", 48.41, 74.84, ms1),
      pair("regex [0-9]\\.rs$", 64.40, 131.00, ms1),
      pair("-t f -t e (empty)", 125.37, 218.63, ms1),
    ],
  },
  rss: {
    rivalTitle: "peak rss",
    rivalCol: "fd",
    footLeft: "/usr/bin/time -v · 6 runs",
    ...bfdDetail,
    rows: [
      pair("default ''", 7.75, 25.35, mib),
      pair("-u ''", 5.73, 20.29, mib),
      pair("-H -I -e jpg", 4.82, 20.78, mib),
      pair("-H -I -t l", 5.05, 19.54, mib),
      pair("regex [0-9]\\.rs$", 7.45, 24.34, mib),
      pair("-t f -t e (empty)", 7.12, 23.75, mib),
    ],
  },
  cpu: {
    rivalTitle: "child cpu · user + system",
    rivalCol: "fd",
    footLeft: "total cpu time · 8 cores",
    ...bfdDetail,
    rows: [
      pair("default ''", 456.14, 1054.24, { d: 0 }),
      pair("-u ''", 358.77, 723.61, { d: 0 }),
      pair("-H -I -e jpg", 357.43, 526.73, { d: 0 }),
      pair("-H -I -t l", 351.70, 508.00, { d: 0 }),
      pair("regex [0-9]\\.rs$", 473.23, 948.81, { d: 0 }),
      pair("-t f -t e (empty)", 950.68, 1646.54, { d: 0 }),
    ],
  },
  serial: {
    rivalTitle: "bfd -j 1 vs fd -j 1 · 1 thread · warm",
    rivalCol: "fd",
    rivalHead: "fd (1 thread)",
    footLeft: "296,111 files · sorted SHA-256 match",
    ...bfdDetail,
    rows: [
      pair("-j 1 default ''", 260, 546, ms1),
      pair("-j 1 -u ''", 251, 510, ms1),
      pair("-j 1 -H -I -e jpg", 239, 382, ms1),
      pair("-j 1 -H -I -t l", 240, 366, ms1),
    ],
  },
}

// The panes of /bfd's technique deck: named line ranges of bfd 0.1.1's own source, as released.
// A `// …` line marks what was left out, and a line too long for the column is broken, never reworded.
export const BFD_EXCERPTS = {
  bfdWorker: {
    file: "apps/bfd/par_walk.blood",
    lines: "1197-1241",
    code: "let w: walk.StealWorker = walk.StealWorker.new(eff_pin_budget)\n// …\nlet final_active: Option<walk.ActiveDirJob> =\n    loop (cur_active: Option<walk.ActiveDirJob> = .None) {\n    if stop.load(std.sync.Ordering.Relaxed) != 0u32 {\n        sh.0.close()\n        break move cur_active\n    }\n    let next_opt: Option<walk.ActiveDirJob> = w.next_job(sh, move cur_active, || { () })\n    let active: walk.ActiveDirJob = match move next_opt {\n        .Some(a) => move a,\n        .None => break .None,\n    }\n    // …\n    let (job, open_res) = open_active_dir(move active, w.pins, opts.follow)\n    match move open_res {\n        .Err(_) => {\n            // …\n        },\n        .Ok(dir) => {\n            let rmeta: ParRoot = roots[job.known_dev]\n            scan_open_subdir(\n                opts, pat, want_mask, false, dir, mut job, rmeta,\n                dig_mx, anc_mx, mut ws, mut wb, out_mx, stop,\n            )\n            // …\n            let (done, next_act) =\n                w.dispatch_children(sh, job.depth, move dir, mut ws.child_jobs)\n            if done { break move next_act }\n            recur(move next_act)\n        },\n    }\n}",
  },
  bfdFlush: {
    file: "apps/bfd/par_walk.blood",
    lines: "478-521",
    code: "priv fn flush_par_buf(\n    mut wb: ParWorkerBuf,\n    out_mx: std.sync.Mutex<ParOut>,\n    stop: std.sync.Atomic<u32>,\n) -> bool needs { std.sys.Stdio } {\n    if wb.sink.buf.len() == 0 && wb.sink.count == 0 { return true }\n    let cnt: u64 = wb.sink.count\n    wb.sink.count = 0\n    let held: u64 = wb.sink.buf.len()\n    let view: [u8] = wb.sink.buf.view_of()\n    let keep_going: bool = out_mx.with_try(|mut po: ParOut| -> bool {\n        if cnt > 0 {\n            po.found = true\n            po.count += cnt\n        }\n        if po.epipe || (po.io_err is .Some(_)) {\n            false\n        } else if held == 0 {\n            true\n        } else {\n            match po.mode {\n                // …\n                OutMode.Stdout => try {\n                    let ok: bool = cli.write_stdout_or_epipe(view)?\n                    if !ok { po.epipe = true }\n                    ok\n                // …\n            }\n        }\n    })\n    wb.sink.buf.clear()\n    if !keep_going {\n        stop.store(1u32, std.sync.Ordering.Release)\n    }\n    keep_going\n}",
  },
  bfdPattern: {
    file: "apps/bfd/pattern.blood",
    lines: "5-18 · 62-68 · 145-152",
    code: "/// Whether `c` is a regex metacharacter, so a pattern with none of them stays a plain substring.\npriv fn is_meta(c: u8) -> bool {\n    match c {\n        '^' | '$' | '.' | '*' | '+' | '?' | '(' | ')' | '[' | ']' | '{' | '}' | '|' | '\\\\'\n            => true,\n        _ => false,\n    }\n}\n\npriv fn needs_regex(raw: [u8]) -> bool {\n    for i in 0..raw.len {\n        if is_meta(raw[i]) { return true }\n    }\n    false\n}\n// …\npriv enum Compiled {\n    Empty,\n    Exact { needle: std.bytes.Bytes },\n    Folded { needle_lo: std.bytes.Bytes },\n    Glob { pat: str, folded: bool },\n    Regex { re: regex.Matcher },\n}\n// …\n@inline\npriv fn span_exact_bytes(buf: [u8], needle: [u8]) -> Option<Span> {\n    let nlen: u64 = needle.len\n    if nlen == 0 { return .Some(Span { lo: 0, hi: 0 }) }\n    if buf.len < nlen { return .None }\n    let at: u64 = std.bytes.find(buf, 0, buf.len, needle)\n    if at < buf.len { .Some(Span { lo: at, hi: at + nlen }) } else { .None }\n}",
  },
} as const
