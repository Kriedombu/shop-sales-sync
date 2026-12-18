// 고객사 DB 하나의 시작 데이터: 담당자 · 브랜드 2 · 곳 6 · 계정 12 · 연결 정보 · 모의 서버 계정(mock 스키마).
// 몇 번 돌려도 같은 결과다(있으면 그대로 둔다). 연결 정보는 모의 서버용이고 무작위로 만든다.
// 모의 서버 쪽에는 같은 비밀의 해시를 둔다(모의몰 O만 HMAC 확인에 비밀 자체) · 매체 G는 첫 갱신 토큰도 둘에 함께
import { createHash, randomBytes } from "node:crypto"
import { MOCK_SOURCES } from "../mock/sources.mjs"

/** 데모 계정 → 고객사 · 담당자 · 역할. 로그인은 이 표로만 고객사를 정한다(고객사마다 관리자 · 조회자 — REQ-47) */
export const DEMO_ACCOUNTS = /** @type {const} */ ({
  "demo-a": {
    tenant: "a",
    operatorId: "demo-a",
    displayName: "고객사 A 운영 담당자",
    role: "admin",
  },
  "demo-a-viewer": {
    tenant: "a",
    operatorId: "demo-a-viewer",
    displayName: "고객사 A 조회 담당자",
    role: "viewer",
  },
  "demo-b": {
    tenant: "b",
    operatorId: "demo-b",
    displayName: "고객사 B 운영 담당자",
    role: "admin",
  },
  "demo-b-viewer": {
    tenant: "b",
    operatorId: "demo-b-viewer",
    displayName: "고객사 B 조회 담당자",
    role: "viewer",
  },
})

/** 곳 여섯 — 모의 서버의 정한 값(lib/mock/sources.mjs)에서 가져옴 */
export const SOURCES = MOCK_SOURCES.map((s) => ({
  code: s.code,
  kind: s.kind,
  revision_mode: s.revision_mode,
  display_name: s.display_name,
}))

/** @param {string} tenant */
export function brandsOf(tenant) {
  const t = tenant.toUpperCase()
  return [
    { id: "b1", name: `브랜드 ${t}1` },
    { id: "b2", name: `브랜드 ${t}2` },
  ]
}

/**
 * @param {import("@prisma/client").PrismaClient} prisma
 * @param {string} tenant
 */
export async function seedTenant(prisma, tenant) {
  for (const a of Object.values(DEMO_ACCOUNTS).filter(
    (x) => x.tenant === tenant,
  )) {
    // 체험 계정의 역할 · 종류는 늘 표대로(앞 판 시드로 만든 행도 맞춤)
    await prisma.operator.upsert({
      where: { id: a.operatorId },
      create: {
        id: a.operatorId,
        display_name: a.displayName,
        role: a.role,
        kind: "demo",
      },
      update: { role: a.role, kind: "demo", removed_at: null },
    })
  }
  for (const b of brandsOf(tenant))
    await prisma.brand.upsert({ where: { id: b.id }, create: b, update: {} })
  for (const s of SOURCES)
    await prisma.source.upsert({
      where: { code: s.code },
      create: s,
      update: {},
    })
  for (const b of brandsOf(tenant)) {
    for (const s of SOURCES) {
      const acc = await prisma.source_account.upsert({
        where: {
          brand_id_source_code: { brand_id: b.id, source_code: s.code },
        },
        create: { brand_id: b.id, source_code: s.code },
        update: {},
      })
      const clientId = `${tenant}-${b.id}-${s.code}`
      let cred = await prisma.source_credential.upsert({
        where: { account_id: acc.id },
        create: {
          account_id: acc.id,
          client_id: clientId,
          secret: randomBytes(24).toString("hex"),
        },
        update: {},
      })
      await prisma.mock_account.upsert({
        where: { client_id: cred.client_id },
        create: {
          client_id: cred.client_id,
          brand_id: b.id,
          source_code: s.code,
          secret_hash: sha256(cred.secret),
          hmac_secret: s.code === "mall-o" ? cred.secret : null,
        },
        update: {},
      })
      if (s.code === "ad-g" && !cred.refresh_token) {
        const refresh = `${cred.client_id}.${randomBytes(24).toString("base64url")}`
        cred = await prisma.source_credential.update({
          where: { account_id: acc.id },
          data: { refresh_token: refresh },
        })
        await prisma.mock_token.create({
          data: {
            token_hash: sha256(refresh),
            client_id: cred.client_id,
            kind: "refresh",
          },
        })
      }
    }
  }
}

/** SHA-256 바이트(모의 서버가 비밀 · 토큰을 해시로 둔다) */
function sha256(/** @type {string} */ s) {
  return new Uint8Array(createHash("sha256").update(s).digest())
}
