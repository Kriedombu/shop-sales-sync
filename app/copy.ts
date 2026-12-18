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
      "관리자는 수집 · 설정을 바꾸고, 조회자는 보기 · 내보내기만 합니다.",
    ],
    disclosure:
      "지원자가 혼자 만든 개인 데모입니다. 판매 채널 · 광고 매체 · 금액은 모두 지어낸 것입니다.",
    tenantA: "고객사 A 관리자로 체험",
    tenantAViewer: "고객사 A 조회자로 체험",
    tenantB: "고객사 B 관리자로 체험",
    tenantBViewer: "고객사 B 조회자로 체험",
    shared: "체험 계정은 여럿이 함께 씁니다. 로그아웃은 내 세션만 없앱니다.",
    tenantNameA: "고객사 A",
    tenantNameB: "고객사 B",
    asAdmin: "관리자로 체험",
    asViewer: "조회자로 체험",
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
      collectNow: "지금 수집",
      started: "수집을 시작했습니다",
      alreadyRunning: "이미 수집 중입니다",
      running: (done: number, jobs: number) =>
        `수집 중 · 작업 ${jobs}개 중 ${done}개 끝`,
      finished: (done: number, jobs: number, failed: number) =>
        failed > 0
          ? `작업 ${jobs}개 중 ${done}개 끝 · ${failed}개 끝내 실패`
          : `작업 ${jobs}개 중 ${done}개 끝`,
      waiting: (n: number) =>
        `끝나지 않은 작업 ${n}개는 다음 실행에서 이어 받습니다.`,
      trigger: {
        cron: "예약",
        manual: "지금 수집",
        recollect: "기간 다시 수집",
        rerun: "다시 돌리기",
      },
      last: (trigger: string, at: string) => `마지막 실행: ${trigger} · ${at}`,
      none: "아직 수집한 적이 없습니다.",
      runs: "실행",
      checks: {
        title: "확인 필요",
        label: "확인 필요 목록",
        pages: "확인 필요 쪽",
        kept: "집계는 앞서 유효하던 판 그대로입니다. 어느 판이 맞는지 가릴 수 없거나 빠진 건이 있을 수 있는 줄입니다.",
        loading: "확인 필요 목록을 불러오는 중",
        empty: "확인할 것이 없습니다",
        emptyHelp:
          "판이 같은데 금액이 다른 줄이나 빠졌을 수 있는 기간이 생기면 여기에 보입니다.",
        error: "확인 필요 목록을 불러오지 못했습니다",
        errorHelp: "잠시 뒤 다시 시도하세요. 다른 칸은 그대로 볼 수 있습니다.",
        none: "—",
        cols: {
          where: "곳",
          external: "외부 ID",
          what: "무엇",
          current: "지금 판",
          incoming: "새 판",
          at: "알아챈 시각",
        },
      },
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
    forbidden: "관리자만 할 수 있습니다.",
    lastAdmin: "마지막 관리자는 바꾸거나 뺄 수 없습니다.",
    demoAccount: "체험 계정은 바꾸거나 뺄 수 없습니다.",
    inviteUnusable:
      "이 초대 링크는 쓸 수 없습니다. 관리자에게 새 링크를 받으세요.",
    invalid: "입력을 확인하세요.",
    notFound: "찾을 수 없습니다.",
  },
} as const
