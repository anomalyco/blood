import { starResponse, type ExecutionContext, type StarSource } from "./stars"

type Env = StarSource & {
  ASSETS: { fetch(request: Request): Promise<Response> }
  ANY_HOST?: string
}

const INSTALL_SCRIPTS: Record<string, string> = {
  "/install.sh": "https://raw.githubusercontent.com/anomalyco/blood/HEAD/tools/install/install.sh",
  "/install.ps1": "https://raw.githubusercontent.com/anomalyco/blood/HEAD/tools/install/install.ps1",
}

const TOOL_REDIRECTS: Record<string, string> = {
  "/bgrep": "https://github.com/anomalyco/blood/tree/dev/apps/bgrep",
  "/bfd": "https://github.com/anomalyco/blood/tree/dev/apps/bfd",
  "/bdu": "https://github.com/anomalyco/blood/tree/dev/apps/bdu",
  "/bjq": "https://github.com/anomalyco/blood/tree/dev/apps/bjq",
  "/bawk": "https://github.com/anomalyco/blood/tree/dev/apps/bawk2",
}

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' data: blob:",
    "connect-src 'self' https://cloudflareinsights.com",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; "),
}

const WATCH_ORIGIN = "https://blood-watch.kit-langton.workers.dev"
const WATCH_REQUEST_HEADERS = ["If-None-Match", "If-Modified-Since"]
const WATCH_RESPONSE_HEADERS = [
  "Content-Type",
  "Cache-Control",
  "ETag",
  "Last-Modified",
  "Content-Disposition",
  "Access-Control-Allow-Origin",
  "Vary",
]

function isWatchPath(pathname: string): boolean {
  return pathname === "/watch" || pathname.startsWith("/watch/")
}

function applySecurityHeaders(headers: Headers, canonicalHost: string): void {
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    headers.set(k, v)
  }
  if (canonicalHost !== "blood-lang.org") {
    headers.set("X-Robots-Tag", "noindex, nofollow")
  }
}

function watchRedirect(location: string, status: number, canonicalHost: string): Response {
  const headers = new Headers({ Location: location })
  applySecurityHeaders(headers, canonicalHost)
  return new Response(null, { status, headers })
}

function watchError(
  status: number,
  body: string,
  method: string,
  canonicalHost: string,
  extra?: Record<string, string>,
): Response {
  const headers = new Headers({
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store",
    ...extra,
  })
  applySecurityHeaders(headers, canonicalHost)
  return new Response(method === "HEAD" ? null : body, { status, headers })
}

async function discardBody(res: Response): Promise<void> {
  await res.body?.cancel().catch(() => {})
}

async function proxyWatch(request: Request, url: URL, canonicalHost: string): Promise<Response> {
  const unavailable = () => watchError(502, "Upstream Blood Watch unavailable\n", request.method, canonicalHost)
  if (request.method !== "GET" && request.method !== "HEAD") {
    return watchError(405, "Method not allowed\n", request.method, canonicalHost, { Allow: "GET, HEAD" })
  }
  if (url.pathname === "/watch") {
    const next = new URL(url.toString())
    next.pathname = "/watch/"
    return watchRedirect(next.toString(), 301, canonicalHost)
  }

  // `url.pathname` is already WHATWG-normalized and starts with "/watch/", so `target` stays on
  // WATCH_ORIGIN under /watch/. Omit query parameters because filters run client-side.
  const target = new URL(url.pathname, WATCH_ORIGIN)

  const reqHeaders = new Headers({ "User-Agent": canonicalHost })
  for (const name of WATCH_REQUEST_HEADERS) {
    const value = request.headers.get(name)
    if (value) reqHeaders.set(name, value)
  }

  let res: Response
  try {
    res = await fetch(target.toString(), {
      method: request.method,
      headers: reqHeaders,
      redirect: "manual",
    })
  } catch {
    return unavailable()
  }

  if (res.status === 301 || res.status === 302 || res.status === 307 || res.status === 308) {
    await discardBody(res)
    const location = res.headers.get("Location")
    const resolved = location && URL.canParse(location, target) ? new URL(location, target) : null
    if (resolved && resolved.origin === WATCH_ORIGIN && isWatchPath(resolved.pathname)) {
      const next = new URL(resolved.pathname === "/watch" ? "/watch/" : resolved.pathname, url.origin)
      next.search = url.search
      return watchRedirect(next.toString(), res.status, canonicalHost)
    }
    return unavailable()
  }

  if (res.status !== 200 && res.status !== 304 && res.status !== 404) {
    await discardBody(res)
    return unavailable()
  }

  const headers = new Headers()
  for (const name of WATCH_RESPONSE_HEADERS) {
    const value = res.headers.get(name)
    if (value) headers.set(name, value)
  }
  applySecurityHeaders(headers, canonicalHost)

  const noBody = request.method === "HEAD" || res.status === 304
  if (noBody) await discardBody(res)
  return new Response(noBody ? null : res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  })
}

function redirectToCanonical(url: URL, host: string): Response {
  const next = new URL(url.toString())
  next.protocol = "https:"
  next.hostname = host
  next.port = ""
  return Response.redirect(next.toString(), 301)
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)

    if (!env.ANY_HOST && (url.hostname !== env.CANONICAL_HOST || url.protocol !== "https:")) {
      return redirectToCanonical(url, env.CANONICAL_HOST)
    }

    const normalizedPath = url.pathname.length > 1 ? url.pathname.replace(/\/+$/, "") : url.pathname
    const toolTarget = TOOL_REDIRECTS[normalizedPath]
    if (toolTarget) {
      return Response.redirect(toolTarget, 301)
    }

    if (normalizedPath === "/changelog" && url.pathname !== "/changelog") {
      const next = new URL(url.toString())
      next.pathname = "/changelog"
      return Response.redirect(next.toString(), 301)
    }
    if (url.pathname === "/api/stars") return starResponse(request, env, ctx)

    const upstream = INSTALL_SCRIPTS[url.pathname]
    if (upstream && (request.method === "GET" || request.method === "HEAD")) {
      const res = await fetch(upstream, {
        method: request.method,
        headers: { "User-Agent": env.CANONICAL_HOST },
      })
      if (!res.ok) return new Response("Upstream install script unavailable\n", { status: 502 })
      return new Response(request.method === "HEAD" ? null : res.body, {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=60",
          "X-Content-Type-Options": "nosniff",
          "Referrer-Policy": "strict-origin-when-cross-origin",
        },
      })
    }

    if (isWatchPath(url.pathname)) {
      return proxyWatch(request, url, env.CANONICAL_HOST)
    }

    const response = await env.ASSETS.fetch(request)
    const headers = new Headers(response.headers)
    const contentType = headers.get("Content-Type") ?? ""

    if (url.searchParams.has("v") || url.pathname.startsWith("/fonts/")) {
      headers.set("Cache-Control", "public, max-age=31536000, immutable")
    } else if (contentType.includes("text/html")) {
      headers.set("Cache-Control", "public, max-age=0, must-revalidate")
    }

    applySecurityHeaders(headers, env.CANONICAL_HOST)

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    })
  },
}
