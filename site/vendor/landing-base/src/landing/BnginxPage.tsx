import { BNGINX, BNGINX_TABS } from "./bnginxSpec"
import { Band, Defs, ToolChart, ToolMasthead, ToolShell, VerifyBlock, WorksAndLimits } from "./ToolPrimitives"

const SERVE = `(
  set -e
  root=$(mktemp -d)
  head -c 1024 /dev/zero > "$root/hot.bin"
  ./bnginx "$root" --listen 127.0.0.1:8080 --workers 1 &
  pid=$!
  trap 'kill "$pid"' EXIT
  curl -fsS --retry 3 --retry-connrefused --http1.1 \\
    http://127.0.0.1:8080/hot.bin -o "$root/copy.bin"
  cmp "$root/hot.bin" "$root/copy.bin"
  wc -c < "$root/copy.bin"
)`

export function BnginxPage() {
  return (
    <ToolShell>
      <ToolMasthead
        title="bnginx"
        lead={<>
          <code>bnginx</code> serves a directory over HTTP/1.1. It keeps small files in memory and streams larger files from disk.
        </>}
        commands={{ build: "blood build bnginx.main -o ./bnginx" }}
        commandsLabel="Build bnginx from source"
        facts={<p><span>private draft</span><span>build from the source root</span></p>}
      />

      <Band first id="example" label="Serve and check a file" rail={<>
        <h2>serve a 1 KiB file</h2>
        <p>Start one worker on loopback. The client compares the response byte for byte and prints <code>1024</code>.</p>
      </>}>
        <VerifyBlock label="sh · one HTTP/1.1 GET" script={SERVE} />
      </Band>

      <Band id="bench" label="Earlier static file measurements" rail={<>
        <h2>64 connections</h2>
        <p>One worker served a hot 1 KiB file at 118,543 requests/s against tuned nginx at 76,086. The Caddy comparison comes from a separate run.</p>
        <p>Each connection waited for its response before the next GET. Neither run measures pipelined requests or reverse-proxy latency.</p>
      </>}>
        <ToolChart tabs={BNGINX_TABS} specs={BNGINX} bloodName="bnginx" ariaLabel="Unpipelined static HTTP against nginx and Caddy" />
      </Band>

      <Band id="limits" label="HTTP and upstream limits" rail={<>
        <h2>HTTP limits</h2>
        <p>Send <code>SIGHUP</code> to reload files and certificates. Configuration changes require a restart.</p>
      </>}>
        <WorksAndLimits limits={[
          ["files", "Files up to 1 MiB share a 128 MiB cache per generation, excluding encoded copies and metadata. GET accepts one byte range. Multiple or unsatisfiable ranges return 416."],
          ["requests", "IPv4 and HTTP/1.1 only. The server accepts pipelining but rejects chunked requests and caps request bodies at 1 MiB. TLS 1.3 has no session tickets."],
          ["blocking dial", "A path prefix maps to an IPv4 address and port. Pending upstream TCP connects still block the worker (76 of 80 healthy requests timed out alongside a stalled connect on macOS). Nonblocking connect plus deadline, forwarding and host-policy checks are held pending fix and replay."],
          ["retries", "Only a bodyless GET or HEAD on a reused socket can retry, once, before any response. Even an informational response rules out a retry."],
        ]} />
      </Band>

      <Band id="method" label="Benchmark method and pending checks" rail={<>
        <h2>method</h2>
        <p>Earlier Linux x86-64 runs on an AMD EPYC 9554P. One CPU for the server and four for the loopback client.</p>
      </>}>
        <Defs items={[
          ["load", "64 keep-alive sockets, one outstanding request each, with no TLS or compression. The client checked status and length on each GET and body bytes separately. Each column shows the median of three 2 s runs in rotating order after 500 ms of warmup per run."],
          ["servers", "bnginx --workers 1 --max-conns 4096. nginx 1.24.0 used epoll, reuseport, 4,096 worker connections, multi_accept, sendfile, tcp_nopush, tcp_nodelay and open_file_cache. Caddy 2.6.2 used GOMAXPROCS=1. Access logs were off."],
          ["memory", "RSS immediately after the client exited, not peak usage. The count covers the nginx worker without its master and the whole bnginx or Caddy process."],
          ["pending", <>The ten HTTP fixes landed at <code>11d442c11</code>. Rerun the release binaries on Linux and macOS. Before and after nonblocking connect, compare a delayed connection with an upstream that connects but replies slowly. Run healthy traffic alongside both. Check exact headers, retry bounds and timeouts. Healthy requests must keep completing without dropped or mixed responses or leaked descriptors.</>],
        ]} />
      </Band>
    </ToolShell>
  )
}
