// 브라우저 점검용 HTTPS 중계 — 빌드한 앱(next start · http)을 자체 서명 인증서의 https로 감싼다.
// 까닭(2026-12-23 탐침): 세션 쿠키는 __Host- · Secure라 WebKit은 http://127.0.0.1에서 받지 않아 로그인이 안 된다
// (Chromium · Firefox는 받음). 운영은 HTTPS — 점검도 운영처럼 https로 돌려 엔진 셋을 같은 조건에 둔다.
// 인증서는 실행마다 임시 폴더에 새로 만들고(하루짜리 · 127.0.0.1) 브라우저 쪽은 ignoreHTTPSErrors로 받는다.
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { request as httpRequest } from "node:http"
import { createServer } from "node:https"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { assertPortFree } from "../lib/port-free.mjs"

/** openssl로 127.0.0.1용 자체 서명 인증서(하루) @returns {{ key: Buffer, cert: Buffer }} */
export function selfSignedCert() {
  const dir = mkdtempSync(join(tmpdir(), "sss-bc-tls-"))
  try {
    const r = spawnSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-days",
        "1",
        "-subj",
        "/CN=127.0.0.1",
        "-addext",
        "subjectAltName=IP:127.0.0.1",
        "-keyout",
        join(dir, "key.pem"),
        "-out",
        join(dir, "cert.pem"),
      ],
      { encoding: "utf8" },
    )
    if (r.status !== 0)
      throw new Error(
        `openssl 실패(${r.status}): ${(r.stderr ?? "").slice(0, 300)}`,
      )
    return {
      key: readFileSync(join(dir, "key.pem")),
      cert: readFileSync(join(dir, "cert.pem")),
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/**
 * https://127.0.0.1:<port> → target(http). 요청 · 응답을 그대로 흘려 보낸다(SSE · 흘려 보내기 화면도 끊기지 않게).
 * Host는 그대로 두고 x-forwarded-proto: https를 더한다
 * @param {{ port: number, target: string }} opts
 */
export async function startTlsProxy({ port, target }) {
  await assertPortFree(port)
  const t = new URL(target)
  const { key, cert } = selfSignedCert()
  /** @type {Set<import("node:net").Socket>} */
  const sockets = new Set()
  const server = createServer({ key, cert }, (req, res) => {
    const up = httpRequest(
      {
        hostname: t.hostname,
        port: t.port,
        method: req.method,
        path: req.url,
        headers: {
          ...req.headers,
          "x-forwarded-proto": "https",
          "x-forwarded-host": req.headers.host ?? `127.0.0.1:${port}`,
        },
      },
      (upRes) => {
        res.writeHead(upRes.statusCode ?? 502, upRes.headers)
        upRes.pipe(res)
      },
    )
    up.on("error", () => {
      if (!res.headersSent) res.writeHead(502)
      res.end()
    })
    req.pipe(up)
  })
  server.on("connection", (s) => {
    sockets.add(s)
    s.on("close", () => sockets.delete(s))
  })
  await new Promise((ok, fail) => {
    server.once("error", fail)
    server.listen(port, "127.0.0.1", () => ok(undefined))
  })
  return {
    base: `https://127.0.0.1:${port}`,
    stop: () =>
      new Promise((ok) => {
        for (const s of sockets) s.destroy()
        server.close(() => ok(undefined))
      }),
  }
}
