// 화면 문구는 이 파일 하나에 모은다(합니다체 · 전달문 5-2절 10번)
export const COPY = {
  appName: "매출 · 광고비 통합",
  demoBadge: "지원자 개인 데모",
  login: {
    title: "로그인",
    description: "체험 계정으로 들어갑니다.",
    asideLabel: "이 데모 소개",
    aside:
      "가상 쇼핑몰 운영사 두 곳의 판매 채널 매출과 광고비를 모아 한 화면에서 봅니다.",
    tenantA: "고객사 A 담당자로 체험",
    tenantB: "고객사 B 담당자로 체험",
    shared: "체험 계정은 여럿이 함께 씁니다. 로그아웃은 내 세션만 없앱니다.",
  },
  home: {
    preparing: "통합 매출 화면을 준비하고 있습니다.",
    signedInAs: (tenant: string, name: string) =>
      `고객사 ${tenant.toUpperCase()} · ${name}`,
    logout: "로그아웃",
  },
  error: {
    origin: "다른 곳에서 보낸 요청이라 처리하지 않았습니다.",
    unauthenticated: "로그인이 필요합니다.",
    invalid: "입력을 확인하세요.",
    notFound: "찾을 수 없습니다.",
  },
} as const
