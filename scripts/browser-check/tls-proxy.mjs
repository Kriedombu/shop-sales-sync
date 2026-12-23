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
    const slow = req.headers["rsc"]
      ? Number(req.headers["x-bc-slow-body"] ?? 0)
      : 0
    delete req.headers["x-bc-slow-body"] // 앱에는 넘기지 않음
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
        // 점검이 고른 화면 받기(RSC)만 본문 도중에 붙잡음 — x-bc-slow-body: ms(점검 11이 route로 그 요청에만 붙임).
        // 첫 조각만 바로 · 나머지는 ms 뒤 — 본문을 받던 중 사람이 문서 이동을 하는 경우를 매번 만든다(R-322)
        if (slow > 0) {
          res.on("error", () => {}) // 브라우저가 끊은 뒤의 쓰기
          /** @type {Buffer[]} */
          const rest = []
          let first = true
          let ended = false
          upRes.on("data", (c) => {
            if (first) {
              first = false
              res.write(c)
            } else rest.push(c)
          })
          upRes.on("end", () => (ended = true))
          setTimeout(() => {
            if (res.destroyed) return
            for (const c of rest) res.write(c)
            if (ended) res.end()
            else upRes.pipe(res)
          }, slow)
          return
        }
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
