// 고객사 DB 하나의 시작 데이터: 담당자 · 브랜드 2 · 곳 6 · 계정 12 · 연결 정보.
// 몇 번 돌려도 같은 결과다(있으면 그대로 둔다). 연결 정보는 모의 서버용이고 무작위로 만든다.
import { randomBytes } from "node:crypto"

/** 데모 계정 → 고객사 · 담당자. 로그인은 이 표로만 고객사를 정한다 */
export const DEMO_ACCOUNTS = /** @type {const} */ ({
  "demo-a": {
    tenant: "a",
    operatorId: "demo-a",
    displayName: "고객사 A 운영 담당자",
  },
  "demo-b": {
    tenant: "b",
    operatorId: "demo-b",
    displayName: "고객사 B 운영 담당자",
  },
})

/** @type {{ code: string, kind: "sales" | "ad", revision_mode: "version" | "time" | "none", display_name: string }[]} */
export const SOURCES = [
  {
    code: "mall-p",
    kind: "sales",
    revision_mode: "version",
    display_name: "모의몰 P",
  },
  {
    code: "mall-c",
    kind: "sales",
    revision_mode: "time",
    display_name: "모의몰 C",
  },
  {
    code: "mall-o",
    kind: "sales",
    revision_mode: "none",
    display_name: "모의몰 O",
  },
  {
    code: "mall-l",
    kind: "sales",
    revision_mode: "time",
    display_name: "모의몰 L",
  },
  { code: "ad-g", kind: "ad", revision_mode: "none", display_name: "매체 G" },
  {
    code: "ad-m",
    kind: "ad",
    revision_mode: "version",
    display_name: "매체 M",
  },
]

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
    await prisma.operator.upsert({
      where: { id: a.operatorId },
      create: { id: a.operatorId, display_name: a.displayName },
      update: {},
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
      await prisma.source_credential.upsert({
        where: { account_id: acc.id },
        create: {
          account_id: acc.id,
          client_id: `${tenant}-${b.id}-${s.code}`,
          secret: randomBytes(24).toString("hex"),
        },
        update: {},
      })
    }
  }
}
