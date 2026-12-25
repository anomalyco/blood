import {afterEach, expect, mock, setSystemTime, spyOn, test} from "bun:test"
import worker from "./worker"
import {githubStars, seed, validCount} from "./stars"

const env = { CANONICAL_HOST: "blood-lang.org", ASSETS: { fetch: async () => new Response(null, {status: 404}) } }
const url = "https://blood-lang.org/api/stars"
const get = () => worker.fetch(new Request(url), env)
afterEach(() => {
  mock.restore()
  setSystemTime()
})

test("star requests follow canonical redirects and only accept GET and HEAD", async () => {
  const redirected = await worker.fetch(new Request("http://www.blood-lang.org/api/stars"), env)
  expect(redirected.headers.get("Location")).toBe(url)
  const post = await worker.fetch(new Request(url, {method:"POST"}), env)
  expect(post.status).toBe(405)
  expect(post.headers.get("Allow")).toBe("GET, HEAD")
})

test("GitHub receives the validator and optional credentials on a conditional refresh", async () => {
  const upstream = spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, {status:304}))
  const token = crypto.randomUUID()
  const previous = {...seed, etag:'W/"count"'}
  const reading = await githubStars({...env, GITHUB_TOKEN:token}, previous)
  const [target, init] = upstream.mock.calls[0]!
  expect(target).toBe("https://api.github.com/repos/anomalyco/blood")
  const headers = new Headers(init?.headers)
  expect(headers.get("Accept")).toBe("application/vnd.github+json")
  expect(headers.get("User-Agent")).toBe(env.CANONICAL_HOST)
  expect(headers.get("Authorization")).toBe(`Bearer ${token}`)
  expect(headers.get("If-None-Match")).toBe(previous.etag!)
  expect(reading.stars).toBe(previous.stars)
  expect(reading.updatedAt).not.toBe(previous.updatedAt)
})

test("a cold failure uses the seed, then GET and HEAD share one validated reading", async () => {
  const now = Date.parse(seed.updatedAt) + 1000
  setSystemTime(now)
  const upstream = spyOn(globalThis, "fetch").mockRejectedValueOnce(new DOMException("timeout", "TimeoutError"))
  expect(await (await get()).json()).toEqual({...seed, stale:true})
  setSystemTime(now + 61_000)
  upstream.mockResolvedValueOnce(Response.json({stargazers_count:12000}, {headers:{ETag:'"one"'}}))
  const inbound = new Request(url, {headers:{Authorization:crypto.randomUUID()}})
  const [a, b] = await Promise.all([worker.fetch(inbound, env), get()])
  const live = await a.json()
  expect(live).toEqual({stars:12000, updatedAt:new Date().toISOString()})
  expect(await b.json()).toEqual(live)
  expect(a.headers.get("Cache-Control")).toBe("public, max-age=30, stale-while-revalidate=300")
  expect(a.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin")
  expect(a.headers.get("X-Content-Type-Options")).toBe("nosniff")
  const head = await worker.fetch(new Request(url, {method:"HEAD"}), env)
  expect(head.status).toBe(200)
  expect(head.headers.get("Content-Type")).toContain("application/json")
  expect(head.body).toBeNull()
  expect(upstream).toHaveBeenCalledTimes(2)
  expect(new Headers(upstream.mock.calls[1]![1]?.headers).has("Authorization")).toBe(false)

  for (const failure of [403, 429, 503, 200]) {
    setSystemTime(Date.now() + 61_000)
    upstream.mockResolvedValueOnce(Response.json({stargazers_count:-1}, {status:failure}))
    expect(await (await get()).json()).toEqual({...live, stale:true})
  }
  expect(upstream).toHaveBeenCalledTimes(6)
  expect([0, -1, 1.5, 2**53, "5", null].filter(validCount)).toEqual([0])
})

test("an older edge reading serves immediately and revalidates in the background", async () => {
  const now = Date.parse(seed.updatedAt) + 86_400_000
  setSystemTime(now)
  const saved = {stars:12121, updatedAt:new Date(now-75_000).toISOString()}
  const cache = {
    match: mock(async () => Response.json({...saved, etag:'"a"'})),
    put: mock(async (_key: string, _response: Response) => {}),
  }
  const before = Object.getOwnPropertyDescriptor(globalThis, "caches")
  Object.defineProperty(globalThis, "caches", {configurable:true, value:{default:cache}})
  try {
    const upstream = spyOn(globalThis, "fetch").mockResolvedValue(Response.json({stargazers_count:12122}, {headers:{ETag:'"b"'}}))
    const work: Promise<unknown>[] = []
    const res = await worker.fetch(new Request(url+"?v=2"), env, {waitUntil:p => work.push(p)})
    expect(await res.json()).toEqual({...saved, stale:true})
    expect(work).toHaveLength(1)
    await Promise.all(work)
    expect(new Headers(upstream.mock.calls[0]![1]?.headers).get("If-None-Match")).toBe('"a"')
    const [key, written] = cache.put.mock.calls[0]!
    expect(key).toBe(url)
    const next = {stars:12122, updatedAt:new Date(now).toISOString()}
    expect(await written.json()).toEqual({...next, etag:'"b"'})
    expect(await (await get()).json()).toEqual(next)
    expect(upstream).toHaveBeenCalledTimes(1)
  } finally {
    if (before) Object.defineProperty(globalThis, "caches", before)
    else Reflect.deleteProperty(globalThis, "caches")
  }
})
