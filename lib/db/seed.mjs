// 고객사 DB 하나의 시작 데이터: 담당자 · 브랜드 2 · 곳 11 · 계정 21(판매 · 광고 12 · 정산서 8 · 은행 1 — 뒤 순서 13) · 연결 정보 ·
// 모의 서버 계정(mock 스키마).
// 몇 번 돌려도 같은 결과다(있으면 그대로 둔다). 연결 정보는 모의 서버용이고 무작위로 만든다.
// 모의 서버 쪽에는 같은 비밀의 해시를 둔다(모의몰 O만 HMAC 확인에 비밀 자체) · 매체 G는 첫 갱신 토큰도 둘에 함께
import { createHash, randomBytes } from "node:crypto"
import { ALL_SOURCES } from "../mock/sources.mjs"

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

/** 곳 열하나 — 모의 서버의 정한 값(lib/mock/sources.mjs)에서 가져옴 */
export const SOURCES = ALL_SOURCES.map((s) => ({
  code: s.code,
  kind: s.kind,
  revision_mode: s.revision_mode,
  display_name: s.display_name,
}))

/** @param {string} tenant */
export function brandsOf(tenant) {
  const t = tenant.toUpperCase()
  return [
    { id: "b1", name: `브랜드 ${t}1`, seller_no: "S-B1" },
    { id: "b2", name: `브랜드 ${t}2`, seller_no: "S-B2" },
  ]
}

/**
 * 고객사의 계정 짝: 브랜드마다 은행이 아닌 곳 하나씩 + 은행은 고객사에 하나(브랜드 없음 — 결정 D-047)
 * @param {string} tenant
 * @returns {{ brand: string | null, code: string }[]}
 */
export function seedPairs(tenant) {
  return [
    ...brandsOf(tenant).flatMap((b) =>
      SOURCES.filter((s) => s.kind !== "bank").map((s) => ({
        brand: /** @type {string | null} */ (b.id),
        code: s.code,
      })),
    ),
    ...SOURCES.filter((s) => s.kind === "bank").map((s) => ({
      brand: null,
      code: s.code,
    })),
  ]
}

/** 고객사마다 시드 계정 수(판매 · 광고 12 · 정산서 8 · 은행 1 = 21) — 예약 한 번의 작업 수 · 한 실행의 작업 수(JOBS_PER_RUN)와 같음 */
export const SEED_ACCOUNTS = seedPairs("a").length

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
  // 판매자 번호(입금자 표기 꼴 — 뒤 순서 13)는 앞 판 시드로 만든 브랜드에도 채움
  for (const b of brandsOf(tenant))
    await prisma.brand.upsert({
      where: { id: b.id },
      create: b,
      update: { seller_no: b.seller_no },
    })
  for (const s of SOURCES)
    await prisma.source.upsert({
      where: { code: s.code },
      create: s,
      update: {},
    })
  for (const { brand, code } of seedPairs(tenant)) {
    const acc =
      brand === null
        ? ((await prisma.source_account.findFirst({
            where: { brand_id: null, source_code: code },
          })) ??
          (await prisma.source_account.create({
            data: { brand_id: null, source_code: code },
          })))
        : await prisma.source_account.upsert({
            where: {
              brand_id_source_code: { brand_id: brand, source_code: code },
            },
            create: { brand_id: brand, source_code: code },
            update: {},
          })
    const clientId =
      brand === null ? `${tenant}-${code}` : `${tenant}-${brand}-${code}`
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
        brand_id: brand,
        source_code: code,
        secret_hash: sha256(cred.secret),
        hmac_secret: ["mall-o", "settle-o"].includes(code) ? cred.secret : null,
      },
      update: {},
    })
    if (code === "ad-g" && !cred.refresh_token) {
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

/** SHA-256 바이트(모의 서버가 비밀 · 토큰을 해시로 둔다) */
function sha256(/** @type {string} */ s) {
  return new Uint8Array(createHash("sha256").update(s).digest())
}
