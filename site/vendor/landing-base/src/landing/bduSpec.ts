import type { TabSpec } from "./BenchCharts"
import { mib, pair } from "./rows"

// Standalone leak-free bdu spec + code excerpts (extracted from benchSpecs.ts / toolExcerpts.ts
// so public builds of /bdu never bundle unreleased sibling tool specs).
const ms1 = { d: 1 }
const rss1 = { ...mib, d: 1 }

// linux: the public suite of 2026-12-09 on an 8-vCPU AMD EPYC 9554P (Linux 6.12, x86-64) over
// shallow checkouts of linux, llvm-project, rust and go: 373,787 files, 30,580 directories, 129
// symlinks, 5.02 GiB apparent. Page cache warm, one warmup, then 7 timed runs a command in ABBA
// order, twice over; each row is the median of the two passes. The Rust and Go rivals were built
// for x86-64-v3; bdu with stock Blood compilation, whose Linux x86-64 default is the same
// x86-64-v3. Allocated and apparent totals, file, directory and link counts all equal GNU du's.
//
// macos: a pre-release build of apps/bdu (7,030 lines) against /usr/bin/du over
// the whole Blood repo (141,620 files, 31,590 symlinks, 21,805 directories, 5.9 GiB) on an Apple
// M5 Max, macOS 27.0.1. One warmup a command, then 5 rounds in ABBA order, medians. du -sk
// printed 6,199,160 KiB and bdu --json reported 6,347,939,840 bytes in the same round: the
// same total exactly.
export type BduTab = "linux" | "mac"
export const BDU_TABS: [BduTab, string][] = [["linux", "linux · 373,787 files"], ["mac", "macos · vs du"]]
const bduDetail = { detailLabel: "verify ↓", detailHref: "#verify" }
export const BDU: Record<BduTab, TabSpec> = {
  linux: {
    rivalTitle: "5 rivals · linux x86-64 · 8 cores · warm",
    rivalCol: "rival",
    footLeft: "373,787 files · totals match gnu du",
    ...bduDetail,
    rows: [
      pair("gnu du -s", 125.3, 897.3, ms1),
      pair("gdu -npc (go)", 125.3, 355.9, ms1),
      pair("dust -d 0 (rust)", 125.3, 313.6, ms1),
      pair("diskus (rust)", 125.3, 196.9, ms1),
      pair("dua aggregate (rust)", 125.3, 140.6, ms1),
      pair("peak rss · dust", 8.94, 113.11, rss1),
    ],
  },
  mac: {
    rivalTitle: "bsd du · 141,620 files · 5.9 gib",
    rivalCol: "du",
    footLeft: "141,620 files · matches du -sk",
    ...bduDetail,
    rows: [
      pair("summary · du -sk", 167.0, 623.3, ms1),
      pair("human · du -sh", 167.0, 647.1, ms1),
      pair("--json · du -sk", 170.1, 623.3, ms1),
      pair("512B blocks · du -s", 167.0, 607.7, ms1),
    ],
  },
}

// The panes of the page's technique deck: named line ranges of bdu 0.1.0's apps/bdu/scan.blood, as
// released (a `// …` line marks what was left out, a long line is broken, never reworded).
export const BDU_EXCERPTS = {
  bduBulk: {
    file: "apps/bdu/scan.blood",
    lines: "43-48 · 851-874",
    code: "shareable extern service DarwinBulkSys {\n    @target(os = \"macos\")\n    priv fn getattrlistbulk(\n        dirfd: i32, mut attr_list: DarwinAttrList, mut buf: [u8], options: u64,\n    ) -> i32 fails { std.os.Errno } = \"getattrlistbulk\";\n}\n// …\npriv fn darwin_read_bulk_chunk(\n    dir: std.os.DirFd, want_mtime: bool, mut buf: std.bytes.Bytes,\n) -> i32 needs { std.os.Libc, DarwinBulkSys } fails { std.os.Errno } {\n    if buf.len() < DENT_BUF_BYTES { buf = std.bytes.Bytes.zeroed(DENT_BUF_BYTES) }\n    let raw_fd: i32 = dir.borrow().raw_fd()\n    let mut al: DarwinAttrList = darwin_bulk_attr_list(want_mtime)\n    loop {\n        let attempt: std.Result<i32, i32> = try {\n            let n: i32 = if std.os.target_os() == 1u8 {\n                let mut slice: [u8] = buf.slice_mut(0u64, DENT_BUF_BYTES)\n                DarwinBulkSys.getattrlistbulk(\n                    raw_fd, mut al, mut slice, DARWIN_BULK_OPTS)?\n            } else {\n                fail std.os.Errno { code: std.os.ENOSYS }\n            }\n            .Ok(n)\n        } catch {\n            std.os.Errno { code } => .Err(code),\n        }\n        match attempt {\n            .Ok(n) => return n,\n            .Err(code) => if code == std.os.EINTR { continue }\n                          else { fail std.os.Errno { code } },\n        }\n    }\n}",
  },
  bduSteal: {
    file: "apps/bdu/scan.blood",
    lines: "1484-1508",
    code: "priv fn fork_tree_workers_down<H: OpenHook + ?Discard>(\n    wi: u64, w_opts: ScanOpts, root_dev: u64, pin_budget: u32,\n    sh: (std.sync.Channel<walk.DirJob>, std.sync.Atomic<u64>, std.sync.Atomic<u32>,\n         std.sync.Atomic<u32>, walk.StealCfg),\n    prog: SlowProgress, hook: H,\n    move sink0: TreeSink, move ws0: WorkerScratch,\n    mut out: std.Vec<TreeWorkerRes>,\n) needs { std.tasks.Tasks, std.os.Libc, DarwinBulkSys } {\n    if wi == 0u64 {\n        let (sink, leftover) = run_walk_worker_with_scratch<TreeSink, H>(\n            0u64, w_opts, root_dev, pin_budget, sh, prog, hook, move sink0, move ws0)\n        out.push(TreeWorkerRes { sink, leftover })\n        return\n    }\n    let f_opts: ScanOpts = w_opts.clone_opts()\n    scope {\n        let t: std.tasks.Task<TreeWorkerRes, std.tasks.NoError> = fork {\n            let (sink, leftover) = run_walk_worker_with_hook<TreeSink, H>(\n                wi, f_opts, root_dev, pin_budget, sh, prog, hook, move TreeSink.new())\n            TreeWorkerRes { sink, leftover }\n        }\n        fork_tree_workers_down<H>(\n            wi - 1u64, w_opts, root_dev, pin_budget, sh, prog, hook,\n            move sink0, move ws0, mut out)\n        match std.tasks.Task.join<TreeWorkerRes, std.tasks.NoError>(move t) {\n            std.Result.Ok { value } => out.push(move value),\n            std.Result.Err { .. } => (),\n        }\n    }\n}",
  },
  bduLinux: {
    file: "apps/bdu/scan.blood",
    lines: "6 · 694-702 · 775-822",
    code: "const STATX_FLAGS: i32 = std.os.AT_SYMLINK_NOFOLLOW | std.os.AT_STATX_DONT_SYNC\n// …\npriv fn stat_dirent_raw(\n    dir: std.os.DirFd, cbuf: std.bytes.Bytes, noff: u64, raw_len: u64,\n    cur_ord: u32, init_kind: EntryKind, cur_dev: u64, want_mtime: bool,\n    mut stx: std.os.StatxBuf, mut st: std.sys.CStat,\n) -> (RawEntry, u32) needs { std.os.Libc } {\n    if std.os.target_os() == 0u8 {\n        let mask: u32 = if want_mtime { std.os.STATX_LITE_MTIME } else { std.os.STATX_LITE }\n        let code: i32 = try { dir.statx_in(cbuf, noff, raw_len, STATX_FLAGS, mask, mut stx)?; 0 }\n            catch { std.os.Errno { code } => code }\n        if code != 0 {\n            // …\n// …\npriv fn process_dirent_chunk<S: WalkSink>(\n    // …\n) needs { std.os.Libc } fails { std.os.Errno } {\n    // …\n    loop {\n        let next_d: std.Option<std.os.RawDirent> = match slot {\n            ChunkSlot.Primary => cur.next_in_chunk(ws.dent_buf)?,\n            ChunkSlot.Secondary => cur.next_in_chunk(ws.dent_buf2)?,\n        }\n        let d: std.os.RawDirent = match next_d { .Some(v) => v, .None => break }\n        // …\n        let dt: u8 = if opts.force_dt_unknown { 0u8 } else { d.dtype }\n        // …\n        if pre_excl is ExcludeKind.None {\n            if dt == 4u8 && !opts.one_file_system && !opts.exclude_kernfs\n                && (std.os.target_os() == 0u8 || std.os.target_os() == 2u8) {\n                we.nlink = 0u32; deferred_subdir = true\n            } else {\n                let (st_we, fl) = match slot {\n                    ChunkSlot.Primary => stat_dirent_raw(dir, ws.dent_buf, noff, raw_len, cur_ord,\n                        init_kind, cur_dev, want_mtime, mut ws.stx, mut ws.st),\n                    // …\n                }\n                we = st_we; st_fl = fl\n            }\n        }",
  },
} as const
