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
      describe: (period: string, brand: string, reflected: string | null) =>
        `${period} · ${brand}${reflected ? ` · ${reflected}까지 반영` : ""}`,
      /** 곳 이름 옆 기준 표시(시안 B — 바꿀 수 없는 것을 드러냄) */
      sourceNote: {
        "mall-o": "정산일 기준",
        "ad-g": "UTC 날짜",
      } as Record<string, string>,
      days: (n: number) => `${n}일`,
      /** 빈 상태 머리(시안 B 「… · 받은 데이터 없음」) */
      noData: "받은 데이터 없음",
      empty: "아직 받은 데이터가 없습니다",
      emptyHelp:
        "수집 로그에서 지금 수집을 누르세요. 끝나면 이 화면에 숫자가 나옵니다.",
      toCollect: "수집 로그로",
      queryReset:
        "주소의 조건을 읽지 못해 기본(어제 · 브랜드 전체)으로 보입니다",
      queryResetWhy: {
        range: "날짜는 YYYY-MM-DD 꼴로 적어야 합니다.",
        order: "시작일이 끝일보다 늦습니다.",
        too_long: "기간은 31일까지 고를 수 있습니다.",
        future: "오늘보다 뒤의 날짜는 고를 수 없습니다.",
        value: "모르는 거르기 값이 있습니다.",
      },
      error: "데이터를 불러오지 못했습니다",
      errorHelp: "잠시 뒤 다시 시도하세요. 다른 칸은 그대로 볼 수 있습니다.",
      viewer: {
        title: "관리자만 할 수 있습니다",
        description:
          "조회자로 보고 있습니다. 수집 · 연결 · 비용 · 목표를 바꾸는 것은 관리자에게 부탁하세요. 보기 · 거르기 · 내보내기 · 내 지표 칸 고르기는 할 수 있습니다.",
      },
      warn: {
        title: (failed: number, checks: number, stale: boolean) =>
          [
            failed > 0 ? `끝내 실패 ${failed}건` : null,
            checks > 0 ? `확인 필요 ${checks}건` : null,
            stale ? "마지막 성공이 24시간보다 오래됨" : null,
          ]
            .filter(Boolean)
            .join(" · "),
        /** 끝내 실패한 곳 — 「모의몰 L(12월 15일까지)」 */
        failedSources: (list: string) =>
          `수집이 멈춘 곳: ${list}. 그 뒤 숫자가 빠져 있을 수 있습니다.`,
        failedSource: (name: string, through: string | null) =>
          through ? `${name}(${through}까지)` : name,
        /** 곳 표를 읽지 못해 어느 곳인지 모를 때(오류 상태) */
        failedSome:
          "수집이 멈춘 곳이 있습니다. 그 뒤 숫자가 빠져 있을 수 있습니다.",
        checks: "확인할 것이 남았습니다. 수집 로그에서 보세요.",
        stale:
          "마지막 성공이 24시간보다 오래되었습니다. 그 뒤 숫자는 아직 없습니다.",
      },
      filter: {
        label: "기간과 거르기",
        period: "기간",
        presets: {
          yesterday: "어제",
          d7: "지난 7일",
          d30: "지난 30일",
          month: "이번 달",
        },
        /** 「지난 7일(12.12 - 12.18)」(시안 B) */
        withRange: (name: string, range: string) => `${name}(${range})`,
        compare: "비교 기간",
        compares: {
          prev: "지난 기간",
          yoy: "작년 같은 기간",
          none: "비교 안 함",
        },
        brand: "브랜드",
        brandAll: "브랜드 전체",
        vat: "부가세",
        vats: { incl: "부가세 포함", excl: "부가세 뺌" },
        /** 명세 REQ-25 「더 거르기」 — 캠페인 · 상품 · 주문 상태를 서랍 하나에(거르기 줄을 시안 B처럼 한 줄로) */
        more: "더 거르기",
        moreResult: "결과 보기",
        any: "전체",
        campaign: "캠페인",
        product: "상품",
        productNone: "상품 정보 없음",
        status: "주문 상태",
        statuses: { normal: "정상 주문", cancelled: "취소 주문" },
      },
      tiles: {
        label: "지표 — 칸을 누르면 그 지표의 표",
        names: {
          sales: "매출",
          ad_cost: "광고비",
          roas: "광고 대비 매출",
          simple_profit: "간이 손익",
          net_profit: "순이익",
          contribution: "공헌이익",
          breakeven_roas: "손익분기 광고 대비 매출",
          target: "목표 대비",
          reported_roas: "매체 보고 광고 대비 매출",
        },
        times: (v: string) => `${v}배`,
        /** 증감 글이 견주는 기간 — 「▲ 8.4% 지난 7일보다」(시안 B · 셋 다 받침으로 끝나 「과」) */
        than: (compare: "prev" | "yoy", days: number) =>
          compare === "yoy"
            ? "작년 같은 기간"
            : days === 1
              ? "전날"
              : `지난 ${days}일`,
        up: (pct: string, than: string) => `▲ ${pct}% ${than}보다`,
        down: (pct: string, than: string) => `▼ ${pct}% ${than}보다`,
        flat: (than: string) => `${than}과 같음`,
        noCompare: "비교 기간: —(데이터 없음)",
        noAd: "광고비가 없습니다",
        simpleNote:
          "원가 · 채널 수수료 · 배송비 · 인건비는 넣지 않았습니다. 손익계산서가 아닙니다.",
        noCosts: "비용을 넣으면 순이익을 볼 수 있습니다",
        noCostsViewer: "관리자가 비용을 넣으면 순이익을 볼 수 있습니다",
        missing: (items: string) => `넣지 않은 비용: ${items}`,
        costNames: { cogs: "원가", fee: "판매 수수료", shipping: "배송비" },
        cancelled: (count: string, won: string) =>
          `이 기간 취소 ${count}건(${won}원).`,
        breakevenOver: (cur: string) => `지금 ${cur}배 — 넘음`,
        breakevenUnder: (cur: string) => `지금 ${cur}배 — 못 미침`,
        /** 「목표 대비」 칸 — 막대 이름 「12월 목표 196억 원 중」(매출이 아니면 「12월 광고비 목표 …」) · 막대 값은 실적 */
        targetOf: (month: string, name: string | null, target: string) =>
          `${month} ${name ? `${name} ` : ""}목표 ${target} 중`,
        /** 다른 지표 칸의 한 줄 — 「12월 목표 8억 2,000만 원의 46.0%」 */
        targetLine: (month: string, target: string, pct: string) =>
          `${month} 목표 ${target}의 ${pct}%`,
        noTarget: "목표를 넣으면 진도를 볼 수 있습니다",
        noTargetViewer: "관리자가 목표를 넣으면 진도를 볼 수 있습니다",
      },
      pick: {
        open: "지표 칸 고르기",
        title: "지표 칸 고르기",
        description:
          "보일 칸을 고르고 순서를 바꿉니다. 고정한 칸은 늘 맨 앞에 둡니다. 담당자마다 기억합니다.",
        list: "지표 칸 순서",
        show: (name: string) => `${name} 보이기`,
        showShort: "보이기",
        pin: (name: string) => `${name} 고정`,
        pinned: "고정",
        drag: (name: string) => `${name} 끌어 옮기기`,
        up: (name: string) => `${name} 위로`,
        down: (name: string) => `${name} 아래로`,
        save: "저장",
        cancel: "취소",
        needOne: "칸을 하나 이상 고르세요.",
        saved: "지표 칸을 저장했습니다.",
      },
      ask: {
        open: "질문하기",
        title: "질문하기",
        body: "숫자에 대해 묻고 근거 숫자 · 기간 · 쓴 지표와 함께 답을 받는 자리입니다. 뒤 순서 12에서 만듭니다.",
      },
      chart: {
        title: "매출 추이",
        series: "매출",
        compare: (name: string) => `${name} 매출`,
        sum: (name: string, prev: string, cur: string) =>
          `${name} 합 ${prev} → 이번 ${cur}`,
        sumNoCompare: (cur: string) => `이번 기간 합 ${cur}`,
      },
      status: {
        title: "수집 상태",
        lastSuccess: "마지막 성공",
        reflected: "반영 기준",
        reflectedValue: (through: string, behind: string[]) =>
          `${through}까지${behind.length ? `(${behind.join(" · ")})` : ""}`,
        running: "수집 중",
        runningValue: (n: number) => `작업 ${n}개 도는 중`,
        retry: "재시도 대기",
        failed: "끝내 실패",
        checks: "확인 필요",
        count: (n: number) => `${n}건`,
        never: "아직 없음",
        link: "수집 로그 보기",
      },
      states: {
        ok: "정상",
        running: "수집 중",
        retry: "재시도 대기",
        failed: "끝내 실패",
      },
      provisional: "잠정",
      none: "—",
      channels: {
        title: "채널별",
        label: "채널별 매출",
        cols: {
          name: "채널",
          sales: "매출",
          orders: "주문 수",
          last: "마지막 수집",
          reflected: "반영 기준",
          state: "상태",
        },
      },
      ads: {
        title: "매체별",
        label: "매체별 광고비",
        cols: {
          name: "매체",
          spend: "광고비",
          imp: "노출",
          clicks: "클릭",
          reported: "매체 보고 광고 대비 매출",
          last: "마지막 수집",
          reflected: "반영 기준",
          state: "상태",
        },
      },
      products: {
        title: "상품별",
        label: "상품별 매출",
        empty: "이 기간에 상품 줄이 없습니다",
        cols: {
          name: "상품",
          sales: "매출",
          orders: "주문 수",
          qty: "수량",
          share: "비중",
        },
      },
      daily: {
        title: "일 · 주 · 월",
        description: "주는 월요일 시작(한국 날짜)",
        /** 가장 긴 기간을 골랐을 때(시안 B 많음 상태) */
        descriptionMax: (max: number) =>
          `${max}일 — 기간은 ${max}일까지 고를 수 있습니다 · 주는 월요일 시작`,
        group: "묶음 단위",
        groups: { day: "일", week: "주", month: "월" },
        label: (g: string) => `${g}별 매출과 광고비`,
        cols: {
          day: "날짜",
          bucket: "기간",
          sales: "매출",
          spend: "광고비",
          roas: "광고 대비 매출",
          compareSales: (name: string) => `${name} 매출`,
        },
      },
      notes: {
        title: "기준",
        items: [
          "매출은 주문 시각(한국 날짜) 기준입니다. 모의몰 O는 주문 시각을 주지 않아 정산일 기준입니다.",
          "취소 · 반품은 일어난 날이 아니라 처음 주문한 날에서 뺍니다. 취소 주문은 0원으로 반영합니다.",
          "매체 G는 UTC 날짜로만 집계를 줘 한국 날짜와 9시간 어긋납니다. 오늘 값과 매체 G의 집계 중인 날은 잠정입니다.",
          "금액은 원 단위로 바꾸며 반올림했습니다(줄마다 0.5원 미만 차이).",
          "부가세 뺌은 금액마다 ÷ 1.1을 원 단위로 반올림합니다. 비율은 바뀌지 않습니다.",
        ],
        defsTitle: "지표 정의",
        defs: {
          sales: "판매 채널 4곳 매출 합(원). 취소 주문은 0원으로 반영합니다.",
          ad_cost: "광고 매체 2곳 광고비 합(원 · 부가세 포함).",
          roas: "매출 ÷ 광고비. 소수 둘째 자리. 광고비가 0이면 「—」.",
          simple_profit:
            "매출 − 광고비. 원가 · 수수료 · 배송비 · 인건비는 넣지 않았습니다.",
          net_profit: "공헌이익 − 광고비. 인건비 · 고정비는 넣지 않았습니다.",
          contribution:
            "매출 − 원가 − 판매 수수료 − 배송비(비용 · 목표 화면에서 넣은 값 · 그날 적용 값).",
          breakeven_roas:
            "매출 ÷ 공헌이익. 광고 대비 매출이 이 값을 넘어야 광고비를 빼고도 남습니다.",
          target:
            "기간 끝이 든 달의 1일부터 기간 끝까지 실적 ÷ 그 달 목표. 목표는 비용 · 목표 화면에서 브랜드 × 달로 넣습니다.",
          reported_roas:
            "매체가 보고한 전환 매출 ÷ 우리 광고비. 매체마다 세는 법이 달라 우리 값과 다릅니다.",
        },
      },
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
