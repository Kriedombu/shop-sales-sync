// 모의 서버 라우터(lib/mock/router.mjs handleMock — app/mock/[...path]/route.ts와 같은 처리)를 시험 안의 HTTP 서버로 띄운다.
// 빌드 없이 앱 코드가 실제 HTTP(fetch · 타임아웃 · 연결 끊김)로 모의 매체를 부르게 한다. 고객사 DB · 관리 키는 process.env에서
import { createServer } from "node:http"
import { handleMock } from "../lib/mock/router.mjs"

/** @returns {Promise<{ base: string, close: () => Promise<void> }>} */
export async function mockServer() {
  const server = createServer(async (req, res) => {
    try {
      /** @type {Buffer[]} */
      const chunks = []
      for await (const c of req) chunks.push(/** @type {Buffer} */ (c))
      const url = `http://127.0.0.1${req.url}`
      /** @type {Record<string, string>} */
      const headers = {}
      for (const [k, v] of Object.entries(req.headers))
        if (typeof v === "string") headers[k] = v
      const r = new Request(url, {
        method: req.method,
        headers,
        body:
          req.method === "GET" || req.method === "HEAD"
            ? undefined
            : Buffer.concat(chunks),
      })
      const path = new URL(url).pathname.split("/").slice(2)
      const out = await handleMock(r, path)
      res.writeHead(out.status, Object.fromEntries(out.headers))
      res.end(Buffer.from(await out.arrayBuffer()))
    } catch {
      res.writeHead(500)
      res.end()
    }
  })
  await new Promise((r) => server.listen(0, "127.0.0.1", () => r(null)))
  const addr = /** @type {import("node:net").AddressInfo} */ (server.address())
  return {
    base: `http://127.0.0.1:${addr.port}`,
    close: () =>
      new Promise((r) => {
        server.closeAllConnections()
        server.close(() => r())
      }),
  }
}

/** 앱 쪽 HTTP 틀(lib/collect/http.mjs HttpCtx) @param {string} baseUrl @param {number} [timeoutMs] */
export const httpCtx = (baseUrl, timeoutMs = 5000) => ({
  baseUrl,
  timeoutMs,
  remainingMs: () => 30_000,
  sleep: (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)),
})
