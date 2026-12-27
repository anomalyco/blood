import { afterEach, expect, test } from "bun:test"
import worker from "./worker"

const originalFetch = globalThis.fetch

function makeEnv(canonicalHost = "blood-lang.org", onAsset?: (req: Request) => Response) {
  return {
    CANONICAL_HOST: canonicalHost,
    ASSETS: {
      async fetch(req: Request) {
        if (onAsset) return onAsset(req)
        throw new Error(`unexpected ASSETS.fetch for ${req.url}`)
      },
    },
  }
}

function mockFetch(handler: (input: string, init?: RequestInit) => Promise<Response> | Response) {
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
    return Promise.resolve(handler(url, init))
  }) as typeof fetch
}

function trackedBody(text: string): { stream: ReadableStream<Uint8Array>; cancelled: () => boolean } {
  let didCancel = false
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text))
    },
    cancel() {
      didCancel = true
    },
  })
  return { stream, cancelled: () => didCancel }
}

afterEach(() => {
  globalThis.fetch = originalFetch
})

test("redirects /watch to /watch/ with query parameters and security headers", async () => {
  let called = false
  mockFetch(() => {
    called = true
    return new Response("nope")
  })
  const res = await worker.fetch(new Request("https://blood-lang.org/watch?metric=code&q=http"), makeEnv())
  expect(called).toBe(false)
  expect(res.status).toBe(301)
  expect(res.headers.get("Location")).toBe("https://blood-lang.org/watch/?metric=code&q=http")
  expect(res.headers.get("Strict-Transport-Security")).toBe("max-age=31536000; includeSubDomains")
  expect(res.headers.get("X-Robots-Tag")).toBeNull()

  const dev = await worker.fetch(new Request("https://dev.blood-lang.org/watch"), makeEnv("dev.blood-lang.org"))
  expect(dev.status).toBe(301)
  expect(dev.headers.get("Location")).toBe("https://dev.blood-lang.org/watch/")
  expect(dev.headers.get("X-Robots-Tag")).toBe("noindex, nofollow")
})

test("does not match sibling paths like /watcher", async () => {
  let assetPath = ""
  const res = await worker.fetch(
    new Request("https://blood-lang.org/watcher"),
    makeEnv("blood-lang.org", req => {
      assetPath = new URL(req.url).pathname
      return new Response("ok", { headers: { "Content-Type": "text/html" } })
    }),
  )
  expect(assetPath).toBe("/watcher")
  expect(res.status).toBe(200)
})

test("proxies /watch/ assets without query string and filters headers", async () => {
  let seenUrl = ""
  let seenInit: RequestInit | undefined
  mockFetch((url, init) => {
    seenUrl = url
    seenInit = init
    return new Response("a,b\n1,2\n", {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Cache-Control": "public, max-age=300, must-revalidate",
        ETag: '"abc"',
        "Content-Disposition": 'attachment; filename="blood-watch-repos.csv"',
        "Access-Control-Allow-Origin": "*",
        "Set-Cookie": "leak=1",
        "Content-Security-Policy": "default-src *",
      },
    })
  })
  const res = await worker.fetch(
    new Request("https://blood-lang.org/watch/data/repos.csv?q=ignored", {
      headers: { "If-None-Match": '"prev"', Cookie: "secret=1" },
    }),
    makeEnv(),
  )
  expect(seenUrl).toBe("https://blood-watch.kit-langton.workers.dev/watch/data/repos.csv")
  expect(seenInit?.redirect).toBe("manual")
  const sentHeaders = new Headers(seenInit?.headers)
  expect(sentHeaders.get("If-None-Match")).toBe('"prev"')
  expect(sentHeaders.get("Cookie")).toBeNull()
  expect(res.status).toBe(200)
  expect(await res.text()).toBe("a,b\n1,2\n")
  expect(res.headers.get("Content-Type")).toBe("text/csv; charset=utf-8")
  expect(res.headers.get("Cache-Control")).toBe("public, max-age=300, must-revalidate")
  expect(res.headers.get("ETag")).toBe('"abc"')
  expect(res.headers.get("Content-Disposition")).toBe('attachment; filename="blood-watch-repos.csv"')
  expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*")
  expect(res.headers.get("Set-Cookie")).toBeNull()
  expect(res.headers.get("Content-Security-Policy")).toContain("'wasm-unsafe-eval'")
  expect(res.headers.get("X-Robots-Tag")).toBeNull()
})

test("adds noindex on non-production canonical hosts", async () => {
  mockFetch(() => new Response("<html></html>", { headers: { "Content-Type": "text/html; charset=utf-8" } }))
  const res = await worker.fetch(new Request("https://dev.blood-lang.org/watch/"), makeEnv("dev.blood-lang.org"))
  expect(res.status).toBe(200)
  expect(res.headers.get("X-Robots-Tag")).toBe("noindex, nofollow")
})

test("supports HEAD and 304 without a body and passes 404 through", async () => {
  const headBody = trackedBody("wasm-bytes")
  mockFetch(url => {
    if (url.endsWith("/missing")) return new Response("not found", { status: 404, headers: { "Content-Type": "text/html" } })
    if (url.endsWith("/cached")) return new Response(null, { status: 304, headers: { ETag: '"v1"' } })
    return new Response(headBody.stream, { status: 200, headers: { "Content-Type": "application/wasm" } })
  })
  const head = await worker.fetch(new Request("https://blood-lang.org/watch/assets/app.wasm", { method: "HEAD" }), makeEnv())
  expect(head.status).toBe(200)
  expect(head.body).toBeNull()
  expect(head.headers.get("Content-Type")).toBe("application/wasm")
  expect(headBody.cancelled()).toBe(true)

  const notMod = await worker.fetch(new Request("https://blood-lang.org/watch/cached"), makeEnv())
  expect(notMod.status).toBe(304)
  expect(notMod.body).toBeNull()
  expect(notMod.headers.get("ETag")).toBe('"v1"')

  const missing = await worker.fetch(new Request("https://blood-lang.org/watch/missing"), makeEnv())
  expect(missing.status).toBe(404)
  expect(await missing.text()).toBe("not found")
})

test("rewrites same-prefix and relative upstream redirects, cancels bodies, and rejects escapes", async () => {
  const okBody = trackedBody("redirecting")
  const badBody = trackedBody("nope")
  mockFetch(url => {
    if (url.endsWith("/rel/index.html")) {
      return new Response(null, { status: 307, headers: { Location: "./" } })
    }
    if (url.endsWith("/index.html")) {
      return new Response(okBody.stream, { status: 307, headers: { Location: "/watch/" } })
    }
    if (url.endsWith("/escape-path")) {
      return new Response(badBody.stream, { status: 302, headers: { Location: "/other" } })
    }
    return new Response(null, { status: 302, headers: { Location: "https://example.com/watch/" } })
  })
  const ok = await worker.fetch(new Request("https://blood-lang.org/watch/index.html?sort=stars"), makeEnv())
  expect(ok.status).toBe(307)
  expect(ok.headers.get("Location")).toBe("https://blood-lang.org/watch/?sort=stars")
  expect(ok.headers.get("Strict-Transport-Security")).toBe("max-age=31536000; includeSubDomains")
  expect(okBody.cancelled()).toBe(true)

  const rel = await worker.fetch(new Request("https://blood-lang.org/watch/rel/index.html"), makeEnv())
  expect(rel.status).toBe(307)
  expect(rel.headers.get("Location")).toBe("https://blood-lang.org/watch/rel/")

  const badPath = await worker.fetch(new Request("https://blood-lang.org/watch/escape-path"), makeEnv())
  expect(badPath.status).toBe(502)
  expect(badBody.cancelled()).toBe(true)

  const badHost = await worker.fetch(new Request("https://blood-lang.org/watch/escape-host"), makeEnv())
  expect(badHost.status).toBe(502)
})

test("rejects non-GET/HEAD methods and returns 502 with cancelled body on upstream errors", async () => {
  let postCalled = false
  mockFetch(() => {
    postCalled = true
    return new Response("nope")
  })
  const post = await worker.fetch(new Request("https://blood-lang.org/watch/", { method: "POST" }), makeEnv())
  expect(postCalled).toBe(false)
  expect(post.status).toBe(405)
  expect(post.headers.get("Allow")).toBe("GET, HEAD")

  const errBody = trackedBody("boom")
  mockFetch(() => new Response(errBody.stream, { status: 500 }))
  const err500 = await worker.fetch(new Request("https://blood-lang.org/watch/"), makeEnv())
  expect(err500.status).toBe(502)
  expect(err500.headers.get("Cache-Control")).toBe("no-store")
  expect(errBody.cancelled()).toBe(true)

  mockFetch(() => new Response("boom", { status: 500 }))
  const headErr = await worker.fetch(new Request("https://blood-lang.org/watch/", { method: "HEAD" }), makeEnv())
  expect(headErr.status).toBe(502)
  expect(headErr.body).toBeNull()

  mockFetch(() => new Response("forbidden", { status: 403 }))
  const err403 = await worker.fetch(new Request("https://blood-lang.org/watch/"), makeEnv())
  expect(err403.status).toBe(502)

  mockFetch(() => {
    throw new TypeError("network down")
  })
  const netErr = await worker.fetch(new Request("https://blood-lang.org/watch/"), makeEnv())
  expect(netErr.status).toBe(502)
})

test("redirects non-canonical host and http before proxying /watch", async () => {
  let called = false
  mockFetch(() => {
    called = true
    return new Response("nope")
  })
  const www = await worker.fetch(new Request("https://www.blood-lang.org/watch/"), makeEnv())
  expect(www.status).toBe(301)
  expect(www.headers.get("Location")).toBe("https://blood-lang.org/watch/")

  const http = await worker.fetch(new Request("http://blood-lang.org/watch/?q=test"), makeEnv())
  expect(http.status).toBe(301)
  expect(http.headers.get("Location")).toBe("https://blood-lang.org/watch/?q=test")
  expect(called).toBe(false)
})
