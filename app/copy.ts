// 화면 문구는 이 파일 하나에 모은다(합니다체 · 전달문 5-2절 10번)
export const COPY = {
  appName: "매출 · 광고비 통합",
  demoBadge: "지원자 개인 데모",
  login: {
    title: "로그인",
    description: "체험 계정으로 들어갑니다.",
    asideLabel: "이 데모 소개",
    aside:
      "가상 쇼핑몰 운영사 두 곳(고객사 A · B)의 판매 채널 4곳 매출과 광고 매체 2곳 광고비를 모아 한 화면에서 봅니다.",
    tryTitle: "해 볼 수 있는 것",
    tryList: [
      "어제 매출 · 광고비 · 광고 대비 매출을 채널 · 매체 · 브랜드별로 봅니다.",
      "지금 수집 · 기간 다시 수집으로 모의 채널에서 데이터를 받아 옵니다.",
      "사고 스위치로 인증 만료 · 호출 제한 같은 장애를 일으키고, 멈춘 곳부터 다시 받아 복구되는 것을 봅니다.",
      "고객사 A · B는 데이터베이스가 따로라 서로의 데이터를 볼 수 없습니다.",
    ],
    disclosure:
      "지원자가 혼자 만든 개인 데모입니다. 판매 채널 · 광고 매체 · 금액은 모두 지어낸 것입니다.",
    tenantA: "고객사 A 담당자로 체험",
    tenantB: "고객사 B 담당자로 체험",
    shared: "체험 계정은 여럿이 함께 씁니다. 로그아웃은 내 세션만 없앱니다.",
  },
  home: {
    logout: "로그아웃",
  },
  frame: {
    tenant: (tenant: string) => `고객사 ${tenant.toUpperCase()}`,
    navCollect: "수집",
  },
  screens: {
    sales: {
      title: "통합 매출",
      preparing: "통합 매출 화면을 준비하고 있습니다.",
    },
    collect: {
      title: "수집 로그",
      preparing: "수집 로그 화면을 준비하고 있습니다.",
    },
    job: { title: "작업 상세" },
    faults: {
      title: "사고 스위치",
      preparing: "사고 스위치 화면을 준비하고 있습니다.",
    },
  },
  error: {
    origin: "다른 곳에서 보낸 요청이라 처리하지 않았습니다.",
    unauthenticated: "로그인이 필요합니다.",
    invalid: "입력을 확인하세요.",
    notFound: "찾을 수 없습니다.",
  },
} as const
