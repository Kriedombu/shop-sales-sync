// 화면 문구는 이 파일 하나에 모은다(합니다체 · 전달문 5-2절 10번)
/**
 * 값 뒤 조사(블랙박스 채점 1회차 — 「담당자이(가)」 · 「빼기은」 · 「매체 M가」). 끝소리를 읽는 법으로 고른다:
 * 한글은 받침 · 로마자는 읽는 이름(L 엘 · M 엠 · N 엔 · R 알만 받침) · 숫자는 읽는 소리(0 영 · 1 일 · 3 삼 · 6 육 · 7 칠 · 8 팔).
 * 끝의 괄호 덧말(「모의몰 O(정산일 기준)」)과 공백 · 문장 부호는 건너뛴다. 받침 없음 0 · 받침 1 · ㄹ 받침 2
 */
const coda = (w: string): 0 | 1 | 2 => {
  const t = w.replace(/\([^()]*\)\s*$/, "").replace(/[\s.,·…"'」』)\]]+$/, "")
  const ch = t.at(-1) ?? ""
  const c = ch.charCodeAt(0) - 0xac00
  if (c >= 0 && c <= 11171) return c % 28 === 0 ? 0 : c % 28 === 8 ? 2 : 1
  if (/[LR]/i.test(ch) || /[178]/.test(ch)) return 2
  if (/[MN]/i.test(ch) || /[036]/.test(ch)) return 1
  return 0
}
/** 주격 「이 / 가」 */
const iGa = (w: string) => (coda(w) ? "이" : "가")
/** 목적격 「을 / 를」 */
const eulReul = (w: string) => (coda(w) ? "을" : "를")
/** 보조사 「은 / 는」 */
const eunNeun = (w: string) => (coda(w) ? "은" : "는")
/** 「과 / 와」 */
const waGwa = (w: string) => (coda(w) ? "과" : "와")
/** 「으로 / 로」 — ㄹ 받침은 「로」 */
const euro = (w: string) => (coda(w) === 1 ? "으로" : "로")

/** 조회자가 할 수 있는 일 — 명세 screens.md 「역할」 표 · README 체험 계정 줄과 같은 글(블랙박스 6회차: 세 곳이 셋으로 달랐음 · test/unit/viewer-can.test.mjs) */
export const VIEWER_CAN =
  "보기 · 거르기 · 내보내기 · 내 지표 칸 고르기 · AI 질문"

export const COPY = {
  appName: "매출 · 광고비 통합",
  demoBadge: "지원자 개인 데모",
  /** 숫자 뒤 단위 · 파일 꼴 이름(화면 여러 곳이 같이 씀) */
  unit: {
    won: "원",
    count: "건",
    person: "명",
    sec: "초",
    pct: "%",
    times: "번",
    min: "분",
    hour: "시간",
    man: "만",
    eok: "억",
    xlsx: "엑셀",
  },
  notFoundPage: { title: "페이지를 찾을 수 없습니다", home: "홈으로" },
  login: {
    title: "로그인",
    description: "체험 계정으로 들어갑니다.",
    asideLabel: "이 데모 소개",
    aside:
      "가상 쇼핑몰 운영사 두 곳(고객사 A · B)의 판매 채널 4곳 매출과 광고 매체 2곳 광고비를 모아 한 화면에서 봅니다.",
    tryTitle: "해 볼 수 있는 것",
    tryList: [
      "어제 매출 · 광고비 · ROAS를 채널 · 매체 · 브랜드별로 봅니다.",
      "지금 수집 · 기간 다시 수집으로 모의 채널에서 데이터를 받아 옵니다.",
      "사고 스위치로 인증 만료 · 호출 제한 같은 장애를 일으키고, 멈춘 곳부터 다시 받아 복구되는 것을 봅니다.",
      "고객사 A · B는 데이터베이스가 따로라 서로의 데이터를 볼 수 없습니다.",
      `관리자는 수집 · 설정을 바꾸고, 조회자는 ${VIEWER_CAN}만 합니다.`,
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
    /** 누른 버튼만 이 글(상태 명세 SC-1 로딩) — 초대 받기 「들어가기」도 같은 글 */
    entering: "들어가는 중",
    /** 상태 명세 SC-1 오류 — 계정 거절 · 서버 실패 뒤 로그인 화면으로 돌아와서 */
    failed: "로그인하지 못했습니다",
    failedHelp: "다시 시도하십시오.",
  },
  home: {
    logout: "로그아웃",
  },
  frame: {
    tenant: (tenant: string) => `고객사 ${tenant.toUpperCase()}`,
    navCollect: "수집",
    navSettings: "설정",
    /** 옆 메뉴 항목 보조 글 — 조회자에게 흐린 항목(SideNav isDisabled · description — 명세 SC-5) */
    adminOnly: "관리자만",
  },
  screens: {
    notes: {
      title: "알림",
      nav: (unread: string | null) => (unread ? `알림 ${unread}` : "알림"),
      description: (unread: number, keep: number) =>
        `안 읽은 알림 ${unread}개 · 최근 ${keep}개까지`,
      readAll: "모두 읽음 처리",
      readAllPending: "표시하는 중",
      readAllDone: "모두 읽음 처리했습니다",
      readAllHelp: "내 알림만 바뀝니다. 다른 멤버의 읽음은 그대로입니다.",
      readAllError: "읽음으로 표시하지 못했습니다",
      viewer: {
        title: "조회자도 알림을 봅니다",
        description: "읽음 표시는 내 것만 바뀝니다.",
      },
      filters: "알림 거르기",
      filter: {
        label: "종류",
        all: "종류 전체",
        unread: "안 읽음",
        fail: "실패 · 멈춤",
        anomaly: "이상 감지 · 입금 불일치",
        report: "정기 보고",
      } as Record<string, string>,
      list: "알림",
      kinds: {
        job_failed_final: "끝내 실패",
        source_auto_paused: "자동 멈춤",
        anomaly: "이상 감지",
        report_daily: "일간 보고",
        report_weekly: "주간 보고",
        recon_mismatch: "입금 불일치",
      } as Record<string, string>,
      kindTone: {
        job_failed_final: "danger",
        source_auto_paused: "warning",
        anomaly: "info",
        report_daily: "neutral",
        report_weekly: "neutral",
        recon_mismatch: "warning",
      } as Record<string, string>,
      unread: "안 읽음",
      empty: "새 알림이 없습니다",
      emptyHelp:
        "끝내 실패 · 자동 멈춤 · 이상 감지 · 입금 불일치 · 정기 보고가 여기에 쌓입니다.",
      none: "고른 종류의 알림이 없습니다",
      more: (shown: number, total: number) =>
        `더 보기(${total}개 중 ${shown}개 보임)`,
      /** 알림이 보이는 상한보다 많을 때만(지우지 않음 — 보관 기간은 README 「하지 않는 것」) */
      keep: (all: number, keep: number) =>
        `알림 ${all.toLocaleString("ko-KR")}개 가운데 최근 ${keep}개만 보입니다`,
      error: "알림을 불러오지 못했습니다",
      loading: "알림을 불러오는 중",
      settings: "알림 설정",
      /** 알림 본문 뒤 안내 — 읽을 때 대상의 지금 상태로 고름(R-347 · lib/data/notifications-query.ts noteBody) */
      now: {
        jobOpen: "수집 기록에서 다시 돌리거나 확인함을 누르십시오.",
        jobRunning: "지금 다시 돌리는 중입니다.",
        jobDone: "그 뒤 다시 돌려 끝났습니다. 할 일이 없습니다.",
        jobAcked: "확인함을 남겼습니다. 할 일이 없습니다.",
        jobCancelled: "그 뒤 작업을 취소했습니다.",
        jobGone: "작업 기록이 남아 있지 않습니다.",
        pausedOpen: "연결 설정에서 다시 켜십시오.",
        pausedResumed: "그 뒤 다시 켰습니다. 할 일이 없습니다.",
        pausedGone: "연결이 남아 있지 않습니다.",
        reconOpen: (left: number, n: number) =>
          left >= n
            ? "입금 대조에서 확인하십시오."
            : `${n}건 가운데 ${left}건이 아직 맞지 않습니다. 입금 대조에서 확인하십시오.`,
        reconDone: "모두 처리했습니다. 할 일이 없습니다.",
      },
    },
    notify: {
      title: "알림 · 보고",
      description: "알림 종류마다 켜고 끄고, 받을 곳을 정합니다",
      formLabel: "알림 · 보고 설정",
      save: "저장",
      saving: "저장하는 중",
      saved: "저장했습니다",
      savedHelp: "다음 수집이 끝날 때부터 이 기준으로 알립니다.",
      saveError: "저장하지 못했습니다",
      saveErrorHelp: "잠시 뒤 다시 시도하십시오. 넣은 값은 그대로 있습니다.",
      bad: (n: number) => `고칠 칸 ${n}개`,
      forbidden: {
        title: "관리자만 볼 수 있습니다",
        description:
          "알림 받을 곳과 기준은 관리자가 정합니다. 알림함은 조회자도 봅니다.",
      },
      error: "알림 설정을 불러오지 못했습니다",
      loading: "알림 설정을 불러오는 중",
      to: {
        title: "받는 곳",
        description: "앱 안 알림함은 늘 켜져 있습니다",
        webhook: "웹훅",
        webhookOn: "켜짐 — 수집이 끝날 때마다 보냅니다",
        webhookOff: "꺼짐 — 알림함에만 쌓입니다",
        webhookNone: "모의 수신함을 만들면 웹훅을 볼 수 있습니다",
        url: "웹훅 주소",
        urlHelp: "이 데모의 모의 수신함 주소만 받습니다",
        urlBad:
          "이 데모의 모의 수신함 주소만 넣을 수 있습니다 — 「모의 수신함 만들기」로 만드십시오",
        urlRequired: "웹훅을 켜려면 주소를 넣으십시오",
        make: "모의 수신함 만들기",
        making: "만드는 중",
        made: "모의 수신함을 만들고 웹훅을 켰습니다",
        madeHelp: "다음 알림부터 이 주소로 보냅니다.",
        makeError: "모의 수신함을 만들지 못했습니다",
        makeErrorHelp: "모의 서버에 닿지 못했습니다. 잠시 뒤 다시 누르십시오.",
        copy: "주소 복사",
        open: "수신함 열기",
        pending: (n: number) =>
          `보내지 못한 알림 ${n}건 — 다음 수집 때 다시 보냅니다`,
        pendingHelp: "5번 넘게 못 보내면 그 알림은 버립니다.",
        failed: (n: number) => `버린 알림 ${n}건(5번 보내지 못함)`,
      },
      fail: {
        title: "끝내 실패 · 자동 멈춤 · 입금 불일치",
        failure: "끝내 실패 알림",
        failureHelp: "작업이 끝내 실패하면 바로 알립니다",
        autoPaused: "자동 멈춤 알림",
        autoPausedHelp: "연결이 연속 끝내 실패로 자동으로 멈추면 바로 알립니다",
        recon: "입금 불일치 알림",
        reconHelp:
          "예약 수집 뒤 입금 대조에서 새로 불일치 건이 생기면 한 번 알립니다(같은 건은 다시 알리지 않음)",
      },
      report: {
        title: "정기 보고",
        description: "예약 수집이 정한 시각 뒤 첫 실행에서 한 번 보냅니다",
        label: "보낼 보고",
        daily: (h: number) => `어제 보고 — 매일 ${h}시`,
        weekly: (h: number) => `지난주 보고 — 월요일 ${h}시`,
        hour: "보내는 시각",
        dailyHour: "어제 보고 시각",
        weeklyHour: "지난주 보고 시각",
        hourOption: (h: number) => `${h}시`,
      },
      anomaly: {
        title: "이상 감지",
        description: "한 줄로 기준을 정합니다",
        toggle: "이상 감지",
        metric: "지표",
        metrics: {
          sales: "매출",
          ad_cost: "광고비",
          roas: "ROAS",
        } as Record<string, string>,
        pct: "직전 7일 평균보다 몇 % 넘게 바뀌면",
        pctRange: (min: number, max: number) =>
          `${min}%에서 ${max}% 사이로 정하십시오`,
        now: "지금 기준",
        nowValue: (metric: string, pct: number, on: boolean) =>
          on
            ? `${metric}${iGa(metric)} 직전 7일 평균보다 ${pct}% 넘게 바뀌면 알림 · 하루 한 번(06시 수집 뒤)`
            : "꺼짐 — 알리지 않습니다",
      },
    },
    inbox: {
      title: "모의 수신함",
      meta: (n: number) => `최근 ${n}개 · 이 데모의 웹훅만 받습니다`,
      list: "받은 웹훅",
      empty: "받은 웹훅이 없습니다",
      emptyHelp: "알림 설정에서 웹훅을 켜면 수집이 끝날 때 여기에 쌓입니다.",
      notFound: "찾을 수 없습니다 — 주소의 수신함 키를 확인하십시오",
      error: "수신함을 불러오지 못했습니다",
      errorHelp: "새로 고침을 누르십시오.",
      detail: "고른 웹훅",
      pick: "왼쪽에서 웹훅을 고르십시오",
      itemNotFound: "이 웹훅을 찾을 수 없습니다",
      back: "받은 목록으로",
      receivedAt: "받은 시각",
      key: "키",
      headers: "머리글",
      body: "본문",
      copyBody: "본문 복사",
      copyUrl: "주소 복사",
      reload: "새로 고침",
      loading: "수신함을 불러오는 중",
    },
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
        "수집 로그에서 지금 수집을 누르십시오. 끝나면 이 화면에 숫자가 나옵니다.",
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
      errorHelp: "잠시 뒤 다시 시도하십시오. 다른 칸은 그대로 볼 수 있습니다.",
      viewer: {
        title: "관리자만 할 수 있습니다",
        description: `조회자로 보고 있습니다. 수집 · 연결 · 비용 · 목표를 바꾸는 것은 관리자에게 부탁하십시오. ${VIEWER_CAN}${eunNeun(VIEWER_CAN)} 할 수 있습니다.`,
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
        checks: "확인할 것이 남았습니다. 수집 로그에서 보십시오.",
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
        vats: { incl: "부가세 포함", excl: "부가세 제외" },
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
          roas: "ROAS",
          simple_profit: "간이 손익",
          net_profit: "순이익",
          contribution: "공헌이익",
          breakeven_roas: "손익분기 ROAS",
          target: "목표 대비",
          reported_roas: "매체 보고 ROAS",
        },
        times: (v: string) => `${v}배`,
        /** 증감 글이 견주는 기간 — 「▲ 8.4% 직전 7일보다」(시안 B는 「지난 7일보다」 — 고른 기간 이름 「지난 7일」과 같아 무엇과 견주는지 헷갈림: 블랙박스 9회차 · 셋 다 받침으로 끝나 「과」) */
        than: (compare: "prev" | "yoy", days: number) =>
          compare === "yoy"
            ? "작년 같은 기간"
            : days === 1
              ? "전날"
              : `직전 ${days}일`,
        up: (pct: string, than: string) => `▲ ${pct}% ${than}보다`,
        down: (pct: string, than: string) => `▼ ${pct}% ${than}보다`,
        flat: (than: string) => `${than}${waGwa(than)} 같음`,
        noCompare: "비교 기간: — (데이터 없음)",
        /** 이번 기간에 받은 줄이 없을 때 칸의 까닭(README 시나리오 ① 「왜 비었는지를 칸마다」 · 블랙박스 채점 1회차 「0원 ▼100%」) */
        empty: {
          notYet: (through: string) =>
            `반영 전 — ${through}까지 반영했습니다. 그 뒤 날은 다음 수집에 받습니다`,
          failed:
            "수집 실패 — 이 기간을 받지 못했습니다. 수집 로그에서 확인하십시오",
          none: "데이터 없음 — 이 기간에 받은 매출 · 광고비가 없습니다",
        },
        noAd: "광고비가 없습니다",
        /** 한쪽에만 걸리는 거르기(R-349 · R-364 — lib/sales/query.ts FILTER_SIDE) — 섞은 칸(ROAS · 간이 손익 · 순이익)과 거르지 않은 쪽 칸의 한 줄 */
        oneSided: {
          campaign: (tile: string) =>
            `캠페인으로 거르면 매출을 캠페인별로 나눌 수 없어 ${tile}${eulReul(tile)} 내지 않습니다`,
          product: (tile: string) =>
            `상품으로 거르면 광고비를 상품별로 나눌 수 없어 ${tile}${eulReul(tile)} 내지 않습니다`,
          status: (tile: string) =>
            `주문 상태로 거르면 광고비를 주문 상태별로 나눌 수 없어 ${tile}${eulReul(tile)} 내지 않습니다`,
          /** 거르기 이름(쪽마다 켜진 것을 「 · 」로 이음) */
          names: { campaign: "캠페인", product: "상품", status: "주문 상태" },
          salesWhole: (names: string) =>
            `${names} 거르기는 광고비에만 걸립니다. 매출은 고른 브랜드 전체입니다.`,
          adWhole: (names: string) =>
            `${names} 거르기는 매출에만 걸립니다. 광고비는 고른 브랜드 전체입니다.`,
        },
        simpleNote:
          "원가 · 채널 수수료 · 배송비 · 인건비는 넣지 않았습니다. 손익계산서가 아닙니다.",
        // 칸 이름을 받음 — 비용이 드는 칸 셋(순이익 · 공헌이익 · 손익분기 ROAS)이 한 글을 나눠 쓰면 칸 이름과 어긋남(R-339)
        noCosts: (tile: string) =>
          `비용을 넣으면 ${tile}${eulReul(tile)} 볼 수 있습니다`,
        noCostsViewer: (tile: string) =>
          `관리자가 비용을 넣으면 ${tile}${eulReul(tile)} 볼 수 있습니다`,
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
          "보일 칸을 고르고 순서를 바꿉니다. 고정한 칸은 늘 맨 앞에 둡니다. 담당자마다 기억합니다 — 체험 계정은 여럿이 함께 써서 다른 방문자에게도 같이 바뀝니다.",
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
        needOne: "칸을 하나 이상 고르십시오.",
        saved: "지표 칸을 저장했습니다.",
      },
      ask: {
        open: "질문하기",
      },
      export: {
        open: "내보내기",
        csv: "표 — CSV",
        xlsx: "표 — 엑셀",
        screen: "화면 전체",
        pdf: "PDF — 인쇄 창에서 「PDF로 저장」",
        png: "그림(PNG)",
        tables: {
          channels: "채널별",
          ads: "매체별",
          daily: "일 · 주 · 월",
          products: "상품별",
        },
        item: (table: string, format: string) => `${table} ${format}`,
        failed: "내보내지 못했습니다",
        failedHelp: "기간(31일까지)과 파일 꼴을 확인하고 다시 시도하십시오.",
        pngFailed: "그림을 만들지 못했습니다",
        pngFailedHelp: "잠시 뒤 다시 시도하거나 PDF로 내보내십시오.",
      },
      chart: {
        title: "매출 추이",
        series: "매출",
        compare: (name: string) => `${name} 매출`,
        // 범위를 함께 — 하루를 골라도 추이는 그날까지 7일 · 비교는 앞 7일이라 칸의 비교(전날)와 다름(R-342)
        sum: (
          name: string,
          prev: string,
          cur: string,
          prevRange: string,
          curRange: string,
        ) => `${name}(${prevRange}) 합 ${prev} → 이번(${curRange}) ${cur}`,
        sumNoCompare: (cur: string) => `이번 기간 합 ${cur}`,
        /** 점 이름(툴팁 제목 · 화면 낭독기 숨은 표의 줄 머리) — 받는 중인 날은 일별 표처럼 「잠정」을 붙임(R-367) */
        point: (range: string, provisional: boolean) =>
          provisional ? `${range}(잠정)` : range,
      },
      status: {
        title: "수집 상태",
        lastSuccess: "마지막 성공",
        reflected: "반영 기준",
        /** 머리 「○○까지 반영」과 같은 날 — 가장 늦은 곳 · 나머지 곳의 날(R-354) */
        reflectedValue: (
          through: string,
          slowest: string[],
          rest: string | null,
        ) =>
          `${through}까지${rest ? `(${slowest.join(" · ")} 기준 — 나머지 곳은 ${rest}까지)` : ""}`,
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
      /** 그 곳의 반영 기준이 고른 기간 끝보다 앞 — 정상이어도 기간 뒤쪽은 아직 받지 않음 */
      notYet: "반영 전",
      /** 고른 기간 뒤쪽이 반영 기준보다 늦을 때 머리 띠(반쪽 날을 다 받은 날처럼 견주지 않게 — 블랙박스 채점 1회차) */
      partial: {
        title: (through: string) =>
          `${through}까지 반영했습니다 — 그 뒤 날은 잠정입니다`,
        /** 기간 전체가 반영 기준 뒤(R-341) */
        allTitle: (through: string) =>
          `${through}까지 반영했습니다 — 고른 기간은 모두 잠정입니다`,
        /** 칸 증감 끝(잠정인 기간) */
        change: (text: string) => `${text}(잠정)`,
        description:
          "그 뒤 날은 아직 다 받지 않은 값이라 다음 수집에서 바뀔 수 있습니다. 전날과 견준 증감도 잠정입니다.",
      },
      none: "—",
      /** 이 기간 · 거르기에 받은 줄이 없는 표 칸(R-359 — 「0원」 대신 「—」와 까닭 하나 · 명세 SC-2 「받은 줄이 없는 칸」) — 상태 칸 배지 */
      rowEmpty: {
        none: "데이터 없음",
        product: "이 상품 줄 없음",
        campaign: "이 캠페인 줄 없음",
        /** 표 위 한 줄(「—」인 줄이 있을 때) */
        note: "「—」는 이 기간에 받은 줄이 없는 칸입니다. 까닭은 상태 칸에 적습니다.",
        /** 상품으로 거를 때 채널 표 위 한 줄 */
        productNote:
          "상품 칸을 주지 않는 판매 곳의 주문은 「상품 정보 없음」에만 들어가, 상품 하나로 거르면 그 곳은 「—」입니다.",
      },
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
          reported: "매체 보고 ROAS",
          last: "마지막 수집",
          reflected: "반영 기준",
          state: "상태",
        },
      },
      products: {
        title: "상품별",
        label: "상품별 매출",
        // 「상품 정보 없음」 줄의 까닭(블랙박스 2회차 — 절반이 넘는데 까닭이 없었음 · R-340 · 명세 REQ-20)
        noneNote:
          "상품 칸을 주지 않는 판매 곳의 주문과, 상품 줄 합이 주문 금액과 다른 차액은 「상품 정보 없음」 한 줄로 묶습니다.",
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
        // 기간 앞뒤의 주 · 월 칸은 기간에 든 날만(하루를 고르고 주로 묶으면 첫 칸이 이틀일 수 있음 — 블랙박스 8회차 · R-367)
        description: "주는 월요일 시작(한국 날짜) · 앞뒤 칸은 기간에 든 날만",
        /** 가장 긴 기간을 골랐을 때(시안 B 많음 상태) */
        descriptionMax: (max: number) =>
          `${max}일 — 기간은 ${max}일까지 고를 수 있습니다 · 주는 월요일 시작 · 앞뒤 칸은 기간에 든 날만`,
        group: "묶음 단위",
        groups: { day: "일", week: "주", month: "월" },
        label: (g: string) => `${g}별 매출과 광고비`,
        cols: {
          day: "날짜",
          bucket: "기간",
          sales: "매출",
          spend: "광고비",
          roas: "ROAS",
          compareSales: (name: string) => `${name} 매출`,
          /** 비교 자리의 날 — 하루를 골라도 추이는 7일이라 앞 7일의 같은 자리(R-342) */
          compareRange: (name: string) => `${name} 날짜`,
          compareFrom: "비교 시작일",
          compareTo: "비교 끝일",
        },
      },
      notes: {
        title: "기준",
        items: [
          "매출은 주문 시각(한국 날짜) 기준입니다. 모의몰 O는 주문 시각이 없어 정산일 기준입니다.",
          "취소 · 반품은 일어난 날이 아니라 처음 주문한 날에서 뺍니다. 취소 주문은 0원으로 반영합니다.",
          "매체 G는 UTC 날짜로만 집계를 줘 한국 날짜와 9시간 어긋납니다. 오늘 값과 매체 G의 집계 중인 날은 잠정입니다.",
          "금액은 원 단위로 바꾸며 반올림했습니다(줄마다 0.5원 미만 차이).",
          "부가세 제외는 금액마다 ÷ 1.1을 원 단위로 반올림합니다. 비율은 같습니다.",
        ],
        defsTitle: "지표 정의",
        defs: {
          sales: "판매 채널 4곳 매출 합(원). 취소 주문은 0원으로 반영합니다.",
          ad_cost: "광고 매체 2곳 광고비 합(원 · 부가세 포함).",
          roas: "광고 대비 매출(매출 ÷ 광고비). 소수 둘째 자리. 광고비가 0이면 「—」.",
          simple_profit:
            "매출 − 광고비. 원가 · 수수료 · 배송비 · 인건비는 넣지 않았습니다.",
          net_profit: "공헌이익 − 광고비. 인건비 · 고정비는 넣지 않았습니다.",
          contribution:
            "매출 − 원가 − 판매 수수료 − 배송비(비용 · 목표 화면에서 넣은 값 · 그날 적용 값).",
          breakeven_roas:
            "매출 ÷ 공헌이익. ROAS가 이 값을 넘어야 광고비를 빼고도 남습니다.",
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
      finished: (done: number, jobs: number, failed: number, retry = 0) =>
        [
          `작업 ${jobs}개 중 ${done}개 끝`,
          retry > 0 ? `${retry}개 재시도 대기` : null,
          failed > 0 ? `${failed}개 끝내 실패` : null,
        ]
          .filter(Boolean)
          .join(" · "),
      waiting: (n: number) =>
        `끝나지 않은 작업 ${n}개는 다음 실행에서 이어 받습니다.`,
      /** 진행 · 끝 요약 띠가 어느 실행의 것인지(블랙박스 9회차 — 누르지 않았는데 「1개 중 1개 끝」이 떠 내가 돌린 것처럼 보임 · 명세 「예약이 깨웠음, 작업 3개 중 2개 끝」) */
      lastRun: (at: string, trigger: string) =>
        `마지막 실행 ${at} · ${trigger}`,
      trigger: {
        cron: "예약",
        manual: "지금 수집",
        recollect: "기간 다시 수집",
        rerun: "다시 돌리기",
        resync: "처음부터 다시 받기",
        file: "파일 올리기",
      },
      last: (trigger: string, at: string) => `마지막 실행: ${trigger} · ${at}`,
      none: "아직 수집한 적이 없습니다.",
      next: (at: string) => `다음 예약 ${at} 무렵 · 하루 두 번(06시 · 18시)`,
      nextNone: (at: string) =>
        `아직 수집한 적이 없습니다 · 다음 예약 ${at} 무렵`,
      skipped: (n: number) => `멈춘 연결 ${n}곳은 건너뛰었습니다.`,
      runs: "실행",
      actions: {
        recollect: "기간 다시 수집",
        resync: "처음부터 다시 받기",
        download: "내려받기",
      },
      viewerWhat:
        "지금 수집 · 기간 다시 수집 · 처음부터 다시 받기 · 취소 · 다시 돌리기 · 확인함",
      failed: {
        title: (n: number, where: string) => `끝내 실패 ${n}건 — ${where}`,
        auth: "연결 정보가 거절되어 재시도하지 않고 멈췄습니다. 연결 관리에서 다시 연결하면 멈춘 곳부터 이어 받습니다.",
        other:
          "재시도를 다 쓰고 멈췄습니다. 작업 상세에서 까닭을 보고 다시 돌리십시오. 확인함을 누르면 이 띠에서 빠집니다.",
      },
      paused: {
        title: (n: number) =>
          `멈춘 연결 ${n}곳 — 예약 · 지금 수집에서 건너뜁니다`,
        description: "연결 관리에서 다시 켤 수 있습니다.",
        link: "연결 관리로",
      },
      empty: {
        title: "아직 수집한 적이 없습니다",
        description: (n: number) =>
          `지금 수집을 누르면 연결된 ${n}곳에서 지난 7일을 받습니다. 하루 두 번 예약도 그때부터 돕니다.`,
      },
      today: {
        title: "오늘 실행",
        summary: (n: number) =>
          `오늘 넣은 작업 ${n.toLocaleString("ko-KR")}개를 두 시간 칸으로 셌습니다. 막대 색은 그 시간의 가장 나쁜 결과입니다.`,
        name: "작업 수",
        hour: (h: string) => `${h}시`,
        error: "오늘 실행을 불러오지 못했습니다",
        loading: "오늘 실행을 불러오는 중",
      },
      table: {
        label: "실행 목록",
        filters: "실행 거르기",
        search: "실행 ID",
        searchPlaceholder: "ID 앞부분 · 요청 ID",
        pages: "실행 쪽",
        many: (n: number) =>
          `전체 ${n.toLocaleString("ko-KR")}건 · 최근 것부터 한 쪽 20줄`,
        none: "고른 조건에 맞는 실행이 없습니다",
        noneHelp: "거르기를 풀면 모든 실행을 봅니다.",
        clear: "거르기 풀기",
        // 운영 지표(SC-12)의 실패 링크가 건 거르기 띠 — 「매체 M · 끝내 실패만 · 12.16 - 12.22」(screens.md SC-3)
        linked: {
          label: "걸린 거르기",
          failed: "끝내 실패만",
          band: (parts: readonly string[]) => parts.join(" · "),
        },
        error: "실행 목록을 불러오지 못했습니다",
        loading: "실행 목록을 불러오는 중",
        cols: {
          started: "시작",
          trigger: "계기",
          jobs: "작업",
          fetched: "가져옴",
          inserted: "신규",
          deduped: "중복",
          stale: "옛 판",
          retries: "실패 횟수",
          /** 다시 돌리기 전에 끝내 실패한 횟수(R-350 — 내보내기 머리 · 칸 덧글) */
          pastFinal: "앞서 끝내 실패",
          took: "소요",
          state: "상태",
          menu: "더보기",
        },
        /** 실패 횟수 칸 · 연결 기록 상태 칸의 덧글(R-350) */
        pastFinal: (n: number) => `앞서 끝내 실패 ${n}번`,
        triggerFilter: {
          label: "계기",
          all: "계기 전체",
          cron: "예약",
          manual: "지금 수집",
          recollect: "기간 다시 수집",
          resync: "처음부터 다시 받기",
          file: "파일 올리기",
          action: "사람 행동",
        },
        stateFilter: {
          label: "상태",
          all: "상태 전체",
        },
        states: {
          running: "도는 중",
          wait: "재시도 대기",
          ok: "정상",
          partial: "일부만 성공",
          fail: "끝내 실패",
          cancelled: "취소됨",
          later: "다음 실행 대기",
          none: "작업 없음",
          action: "사람 행동",
        },
        by: (trigger: string, who: string) => `${trigger} — ${who}`,
        runningTook: (t: string) => `도는 중 · ${t}`,
        dash: "—",
        action: {
          "job.rerun": "다시 돌리기",
          "job.ack": "끝내 실패 확인함",
          "check.ack": "확인 필요 확인함",
          "run.cancel": "실행 취소",
          "source.pause": "연결 멈춤",
          "source.resume": "연결 다시 켬",
          "source.threshold": "자동 멈춤 기준 바꿈",
          "source.reconnect": "다시 연결",
          "source.connect": "연결 추가",
          "source.auto_paused": "자동 멈춤",
          "source.secret": "비밀 다시 만듦",
          "file.upload": "파일 올림",
          "file.rows": "손 입력",
          "fault.set": "사고 스위치",
          "fault.clear": "사고 스위치 모두 끔",
        },
        faultSet: (on: boolean, fault: string) =>
          `사고 스위치 ${on ? "켬" : "끔"} · ${fault}`,
        faultClear: (n: number) => `사고 스위치 모두 끔 · ${n}개`,
        autoPaused: (n: number) => `자동 멈춤 · 연속 ${n}번 끝내 실패`,
        fileRows: (what: string, rows: number, inserted: number) =>
          `${what} · ${rows.toLocaleString("ko-KR")}줄(새로 ${inserted.toLocaleString("ko-KR")})`,
        actionText: (who: string, what: string, target: string | null) =>
          target ? `${who} — ${what} · ${target}` : `${who} — ${what}`,
        menu: {
          label: (at: string) => `${at} 실행`,
          copyId: "실행 ID 복사",
          copyLink: "링크 복사",
          cancel: "실행 취소",
        },
        copied: "복사했습니다",
        copyFailed: "복사하지 못했습니다 — 브라우저가 클립보드를 막았습니다",
      },
      recollect: {
        title: "기간 다시 수집",
        submit: "다시 수집",
        pending: "넣는 중",
        sources: "곳",
        all: (n: number, paused: number) =>
          paused > 0
            ? `모든 연결(${n}곳 · 멈춘 곳 ${paused}곳은 건너뜀)`
            : `모든 연결(${n}곳)`,
        range: "기간",
        plan: (n: number, days: number) =>
          `고른 ${n}곳의 ${days}일을 다시 받습니다. 받은 데이터는 같은 주문을 고쳐 쓰고 두 번 넣지 않습니다.`,
        tooLong: "한 번에 31일까지 다시 받을 수 있습니다",
        tooLongHelp: (days: number) =>
          `고른 기간이 ${days}일입니다. 끝일을 당기거나 두 번에 나눠 넣으십시오.`,
        badRange: "기간을 확인하십시오",
        badRangeHelp:
          "시작일은 끝일보다 앞이어야 하고, 끝일은 오늘까지 고를 수 있습니다.",
        done: "기간 다시 수집을 시작했습니다",
        doneHelp: (from: string, to: string, jobs: number) =>
          `${from} - ${to} · 작업 ${jobs}개를 넣었습니다.`,
      },
      resync: {
        title: "처음부터 다시 받으시겠습니까?",
        action: "다시 받기",
        pending: "넣는 중",
        sources: "곳",
        all: "모든 연결",
        body: "고른 곳의 지난 60일을 처음부터 다시 받습니다. 재개 지점과 반영 기준을 버리고 첫 수집처럼 받습니다.",
        notes: [
          "넣은 데이터는 지우지 않고 같은 주문을 고쳐 씁니다",
          "작업이 많아 끝날 때까지 시간이 걸립니다",
        ],
        running: "이미 받는 중입니다",
        runningHelp:
          "고른 곳은 지금 처음부터 다시 받는 중입니다. 끝난 뒤 다시 누르십시오.",
        done: "처음부터 다시 받기를 시작했습니다",
        doneHelp: (jobs: number) =>
          `작업 ${jobs}개를 넣었습니다. 받는 동안 숫자가 잠시 모자랄 수 있습니다.`,
      },
      cancel: {
        title: "이 실행을 취소하시겠습니까?",
        action: "실행 취소",
        pending: "취소하는 중",
        keep: "계속 진행",
        notes: [
          "받은 데이터는 그대로 둡니다",
          "취소한 작업은 다시 돌리기로 이어 받을 수 있습니다",
        ],
        run: "실행",
        open: "남은 작업",
        openValue: (n: number) =>
          `${n}개 — 기다리던 것은 바로 빼고, 받는 중인 것은 지금 페이지를 마친 뒤 멈춥니다`,
        nothing: "이미 끝난 실행입니다",
        nothingHelp: "그 사이 실행이 끝나 취소할 작업이 없습니다.",
        done: "실행을 취소했습니다",
        doneHelp: (cancelled: number, requested: number) =>
          requested > 0
            ? `기다리던 작업 ${cancelled}개를 뺐습니다. 받는 중이던 작업 ${requested}개는 지금 페이지를 마친 뒤 멈춥니다.`
            : `기다리던 작업 ${cancelled}개를 뺐습니다.`,
      },
      download: {
        title: "수집 로그 내려받기",
        submit: "내려받기",
        range: "기간",
        format: "형식",
        csv: "CSV(UTF-8 · 엑셀에서 열림)",
        xlsx: "엑셀",
        perJob: "작업마다 한 줄(끄면 실행 요약만)",
        filters: "지금 고른 거르기(계기 · 상태 · ID)를 그대로 씁니다.",
        tooLong: "한 번에 92일까지 내려받을 수 있습니다",
        tooLongHelp: "기간을 줄이십시오.",
        done: "수집 로그를 내려받았습니다",
        failed: "내보내지 못했습니다",
        failedHelp:
          "기간과 꼴을 확인하고 다시 시도하십시오. 로그인이 끝났으면 다시 로그인하십시오.",
      },
      dialogError: {
        title: "보내지 못했습니다",
        detail:
          "서버에 닿지 못했습니다. 잠시 뒤 다시 시도하십시오. 넣은 값은 그대로 있습니다.",
      },
      cancelText: "취소",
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
        errorHelp:
          "잠시 뒤 다시 시도하십시오. 다른 칸은 그대로 볼 수 있습니다.",
        none: "—",
        unchecked: (n: number) => `확인 전 ${n}줄`,
        /** 줄의 「무엇」 글(F10 · F11 · F12) — range는 「시작 - 끝 」(없으면 빈 글) · counts는 「(처음 N건 → 끝 N건)」(없으면 빈 글) */
        what: {
          gap: (range: string, counts: string) =>
            `${range}기간에 빠진 건이 있을 수 있습니다${counts}. 기간 다시 수집을 누르십시오.`,
          counts: (first: string, last: string) =>
            `(처음 ${first}건 → 끝 ${last}건)`,
          sameRevision: (v: string) =>
            `같은 수정 버전(${v})인데 금액이 다릅니다`,
          sameRevisedAt: (t: string) =>
            `같은 수정 시각(${t})인데 금액이 다릅니다`,
        },
        notAcked: "확인 전",
        ack: "확인함",
        ackLabel: (where: string) => `${where} 줄 확인함`,
        acked: (by: string, at: string) => `${by} · ${at}`,
        ackFailed: "확인을 남기지 못했습니다. 잠시 뒤 다시 누르십시오.",
        cols: {
          ack: "확인",
          where: "곳",
          external: "외부 ID",
          what: "무엇",
          current: "지금 판",
          incoming: "새 판",
          at: "알아챈 시각",
        },
      },
    },
    settings: {
      errorHelp: "잠시 뒤 다시 시도하십시오. 다른 칸은 그대로 볼 수 있습니다.",
      viewerTitle: "관리자만 할 수 있습니다",
      viewerDescription: (what: string) =>
        `조회자로 보고 있습니다. ${what}${eunNeun(what)} 관리자에게 부탁하십시오. 보기 · 거르기 · 내보내기는 할 수 있습니다.`,
      none: "—",
    },
    costs: {
      title: "비용 · 목표",
      /** 로딩 자리 표시의 읽는 글(상태 명세 SC-7 로딩) */
      loading: "비용 · 목표를 불러오는 중",
      description:
        "넣은 비용으로 공헌이익 · 순이익 · 손익분기를 계산하고, 목표로 진도를 봅니다.",
      viewerWhat: "비용 · 목표 넣기와 바꾸기",
      tabsLabel: "비용 · 목표 종류",
      targetsTab: "목표",
      breakeven: {
        title: "손익분기 ROAS",
        description: (from: string, to: string) =>
          `ROAS가 이 값보다 낮으면 광고비를 쓴 만큼 손해입니다(매출 ÷ 공헌이익 · ${from}-${to} 실적 기준).`,
        none: "원가율 · 수수료율을 넣으면 계산합니다",
        error: "손익분기를 불러오지 못했습니다",
        cols: {
          brand: "브랜드",
          margin: "공헌이익률",
          roas: "손익분기 ROAS",
        },
        noSales: "실적 없음",
        loss: "공헌이익이 0 이하",
      },
      kinds: {
        fee_rate: {
          tab: "판매 수수료",
          title: "판매 곳마다 수수료율",
          target: "판매 곳",
          unit: "%",
        },
        cogs_rate: {
          tab: "원가",
          title: "브랜드마다 원가율",
          target: "브랜드",
          unit: "%",
        },
        shipping_won: {
          tab: "배송비",
          title: "브랜드마다 주문당 배송비",
          target: "브랜드",
          unit: "원",
        },
      },
      filterLabel: (tab: string) => `${tab} 거르기`,
      searchPlaceholder: (target: string) => `${target} 이름`,
      tableDescription:
        "값을 바꾸면 적용 시작일부터 계산에 씁니다. 그 앞 기간 숫자는 바뀌지 않습니다.",
      cols: {
        now: "지금 값",
        from: "적용 시작일",
        value: (unit: string) => `새 값(${unit})`,
      },
      noMatch: "찾는 이름이 없습니다",
      empty: "아직 넣은 비용이 없습니다",
      emptyHelp: (target: string) =>
        `${target}마다 값과 적용 시작일을 넣고 저장하십시오. 엑셀 · CSV 파일로 한꺼번에 넣을 수도 있습니다.`,
      error: (tab: string) => `${tab}${eulReul(tab)} 불러오지 못했습니다`,
      file: {
        button: "엑셀 · CSV로 넣기",
        label: (tab: string) => `${tab} 엑셀 · CSV로 넣기`,
        acceptLabel: "CSV · 엑셀(.xlsx)",
        help: "첫 줄 머리: 대상 · 값 · 적용 시작일(YYYY-MM-DD) — 내보낸 파일 꼴 그대로 넣을 수 있습니다.",
        export: "내보내기",
        exportLabel: (tab: string) => `${tab} 내보내기`,
        exportItem: (format: string) => `${format}${euro(format)} 내려받기`,
        pending: "파일을 읽고 넣는 중…",
        done: (n: number) => `파일에서 ${n}줄을 넣었습니다.`,
        failed: "파일을 넣지 못했습니다 — 하나도 넣지 않았습니다",
        sheet: {
          type: "CSV(.csv)나 엑셀(.xlsx) 파일만 넣을 수 있습니다.",
          size: "파일이 너무 큽니다(900KB까지).",
          read: "파일을 읽지 못했습니다. CSV는 UTF-8로 저장하십시오.",
          header:
            "첫 줄에 「대상」 · 「값」 · 「적용 시작일」 머리가 있어야 합니다.",
          empty: "넣을 줄이 없습니다.",
          rows: "한 번에 500줄까지 넣을 수 있습니다.",
        },
        line: (line: number, why: string) => `${line}줄: ${why}`,
        more: (n: number) => `그 밖에 ${n}줄`,
      },
      why: {
        target: {
          unknown: "대상을 찾을 수 없습니다(이름이나 코드를 확인하십시오)",
          duplicate: "앞 줄에 같은 대상 · 적용 시작일이 있습니다",
          required: "대상을 넣으십시오",
        },
        value: {
          rate: "0 이상 100 미만으로 넣으십시오(소수 넷째 자리까지).",
          won: "0부터 1,000,000원까지 정수로 넣으십시오.",
          format: "숫자로 넣으십시오.",
        },
        effectiveFrom: "YYYY-MM-DD 꼴의 있는 날짜로 넣으십시오.",
      },
      history: {
        title: "바뀐 내역",
        description: "최근 것부터",
        descriptionMany: (n: number) => `최근 것부터 · 모두 ${n}줄`,
        empty: "아직 바꾼 적이 없습니다",
        pages: "바뀐 내역 쪽",
        cols: {
          from: "적용 시작일",
          target: "대상",
          value: "값",
          by: "바꾼 사람",
          at: "바꾼 시각",
        },
      },
      save: "저장",
      revert: "되돌리기",
      saveFailed: "저장하지 못했습니다",
      saveFailedHelp: "빨간 칸을 고친 뒤 다시 저장하십시오.",
      saved: (from: string) => `저장했습니다. ${from}부터 적용합니다.`,
      savedMany: (n: number, from: string) =>
        `저장했습니다. ${n}줄 · ${from}부터 적용합니다.`,
      savedNote: "그 앞 기간 숫자는 바뀌지 않습니다.",
      targets: {
        title: "넣은 목표",
        description: "브랜드 × 달 · 진도는 지난 달과 이번 달만",
        empty: "아직 넣은 목표가 없습니다",
        emptyHelp:
          "아래에서 브랜드 · 달마다 매출 · 광고비 · ROAS 목표를 넣으면 통합 매출 지표 칸에 진도가 보입니다.",
        error: "목표를 불러오지 못했습니다",
        cols: {
          month: "달",
          brand: "브랜드",
          sales: "매출 목표",
          ad: "광고비 목표",
          roas: "ROAS 목표",
          actual: "매출 실적",
          progress: "매출 진도",
        },
        notStarted: "아직 시작 전",
        progressLabel: (month: string, brand: string) =>
          `${month} ${brand} 매출 진도`,
        formTitle: "목표 넣기",
        formDescription:
          "같은 브랜드 · 달에 다시 넣으면 바꿉니다. 칸을 비우면 그 목표를 지웁니다.",
        brand: "브랜드",
        month: "달",
        sales: "매출 목표",
        ad: "광고비 목표",
        roas: "ROAS 목표",
        roasHelp: "매출 ÷ 광고비 · 소수 둘째 자리까지",
        submit: "목표 저장",
        saved: (month: string) => `저장했습니다. ${month}부터 적용합니다.`,
        failed: "저장하지 못했습니다",
        why: {
          won: "0보다 큰 정수로 넣으십시오.",
          roas: "0보다 크고 1,000 이하 · 소수 둘째 자리까지 넣으십시오.",
        },
        progressForm: (month: string) => `${month} 매출 진도`,
        progressFuture: "아직 시작 전 — 달이 시작되면 실적을 견줍니다",
        progressNone: "매출 목표를 넣으면 진도를 봅니다",
      },
    },
    members: {
      title: "멤버 · 역할",
      description: (tenant: string, n: number, pending: number) =>
        `${tenant} · 멤버 ${n}명 · 대기 중 초대 ${pending}`,
      viewerWhat: "초대 · 역할 바꾸기 · 멤버 빼기",
      invite: "초대",
      filterLabel: "멤버 거르기",
      search: "이름",
      role: "역할",
      roleAll: "역할 전체",
      roles: { admin: "관리자", viewer: "조회자" },
      kinds: { demo: "체험 계정", invited: "초대" },
      demoNote: "체험 계정 — 여럿이 함께 써서 바꾸거나 뺄 수 없습니다",
      cols: {
        name: "이름",
        role: "역할",
        kind: "종류",
        seen: "마지막 접속",
        actions: "동작",
      },
      never: "아직 없음",
      loading: "멤버를 불러오는 중",
      error: "멤버를 불러오지 못했습니다",
      noMatch: "찾는 멤버가 없습니다",
      pages: "멤버 쪽",
      toViewer: "조회자로 바꾸기",
      toAdmin: "관리자로 바꾸기",
      remove: "멤버에서 빼기",
      removeTitle: (name: string) =>
        `${name}${eulReul(name)} 멤버에서 빼시겠습니까?`,
      removeNotes: [
        "그 멤버의 세션이 모두 끝나 바로 로그아웃됩니다.",
        "다시 들어오려면 새 초대 링크가 필요합니다.",
      ],
      removeAction: "빼기",
      changed: "바꿨습니다",
      changedRole: (name: string, role: string) =>
        `바꿨습니다 — ${name}${eunNeun(name)} 이제 ${role}입니다.`,
      removed: (name: string) =>
        `바꿨습니다 — ${name}${eulReul(name)} 멤버에서 뺐습니다.`,
      failed: "바꾸지 못했습니다",
      lastAdminHelp: (name: string) =>
        `${name}${eunNeun(name)} 마지막 관리자입니다. 다른 멤버를 관리자로 바꾼 뒤 다시 하십시오.`,
      pending: {
        title: "대기 중 초대",
        description:
          "아직 쓰지 않은 링크입니다. 링크는 만든 때만 보이므로, 잃었으면 새 링크를 만드십시오(앞 링크는 못 쓰게 됨).",
        empty: "대기 중인 초대가 없습니다",
        cols: {
          name: "이름",
          role: "역할",
          by: "만든 사람",
          until: "만료",
        },
        expired: "만료됨",
        until: (when: string) => `${when}까지`,
        renew: "새 링크 만들기",
        revoke: "초대 거두기",
        revokeTitle: (name: string) => `${name} 초대를 거두시겠습니까?`,
        revokeNotes: ["그 링크로는 더 들어올 수 없습니다."],
        revokeAction: "거두기",
        revoked: (name: string) => `${name} 초대를 거뒀습니다.`,
      },
      dialog: {
        title: "멤버 초대",
        submit: "링크 만들기",
        pending: "만드는 중…",
        cancel: "취소",
        name: "이름",
        nameHelp: "멤버 목록에 보일 이름 · 40자까지",
        nameRequired: "이름을 넣으십시오.",
        nameTooLong: "40자까지 넣을 수 있습니다.",
        role: "역할",
        failed: "링크를 만들지 못했습니다",
      },
      link: {
        made: (name: string, role: string) =>
          `초대 링크를 만들었습니다 — ${name}(${role})`,
        renewed: (name: string) => `새 초대 링크를 만들었습니다 — ${name}`,
        help: "이 링크는 지금만 보입니다. 7일 안에 한 번 쓸 수 있습니다. 데모는 메일을 보내지 않으니 복사해 전하십시오.",
        copy: "링크 복사",
        copyLabel: "초대 링크 복사",
      },
    },
    invite: {
      title: "초대 받기",
      description: "초대받은 고객사에 이 이름 · 역할로 들어갑니다.",
      tenant: "고객사",
      name: "이름",
      role: "역할",
      enter: "들어가기",
      unusable: "이 초대 링크는 쓸 수 없습니다",
      toLogin: "로그인 화면으로",
    },
    job: {
      title: "작업 상세",
      drawerTitle: (where: string) => `${where} — 작업 상세`,
      close: "닫기",
      open: "작업 상세",
      openFailed: "작업 상세 보기",
      sibling: "같은 실행의 작업",
      siblingOption: (where: string, state: string) => `${where} · ${state}`,
      status: {
        queued: "기다림",
        running: "받는 중",
        retry_wait: "재시도 대기",
        done: "끝",
        failed_final: "끝내 실패",
        cancelled: "취소됨",
      },
      statusTone: {
        queued: "neutral",
        running: "info",
        retry_wait: "warning",
        done: "success",
        failed_final: "danger",
        cancelled: "neutral",
      },
      rerun: "다시 돌리기",
      rerunPending: "넣는 중",
      rerunDone: "다시 돌리기를 시작했습니다",
      rerunDoneHelp:
        "재개 지점부터 받습니다. 3초마다 다시 읽어 진행을 고칩니다.",
      cancel: "실행 취소",
      ack: "확인함",
      ackDone: "확인함을 남겼습니다",
      copyId: "작업 ID 복사",
      copy: "복사",
      copyOf: (label: string) => `${label} 복사`,
      viewerWhat: "다시 돌리기 · 실행 취소 · 확인함",
      notFound: "작업을 찾을 수 없습니다",
      notFoundHelp:
        "지워졌거나 이 고객사의 작업이 아닙니다. 수집 로그에서 다시 고르십시오.",
      error: "작업 상세를 불러오지 못했습니다",
      loading: "작업 상세를 불러오는 중",
      failedAction: "보내지 못했습니다",
      summary: {
        run: "실행 ID",
        job: "작업 ID",
        request: "요청 ID",
        window: "받는 기간",
        started: "시작",
        finished: "끝",
        took: "소요",
        attempts: "시도",
        // 앞서 끝내 실패한 뒤 다시 돌린 작업은 「아직 실패 없음」이 아니라 그 기록을 함께(블랙박스 2회차 · R-343)
        attemptsValue: (
          n: number,
          max: number,
          past: { n: number; lastError: string | null },
        ) =>
          [
            n === 0
              ? past.n
                ? "다시 돌린 뒤 실패 없음"
                : "아직 실패 없음"
              : `실패 ${n}번(최대 ${max}번)`,
            past.n
              ? `앞서 끝내 실패 ${past.n}번${past.lastError ? `(${past.lastError})` : ""}`
              : null,
          ]
            .filter(Boolean)
            .join(" · "),
        next: "다음 재시도",
        lease: "임대 번호",
        acked: "확인",
        ackedValue: (by: string, at: string) => `${by} · ${at}`,
        none: "—",
        notYet: "아직",
      },
      steps: {
        label: "진행 단계",
        auth: "인증",
        fetch: "가져오기",
        merge: "정리 · 집계",
      },
      resume: "다음 실행 시작점",
      resumeStart: "처음부터 — 받는 기간의 시작",
      resumeKeys: {
        page: "페이지",
        cur: "커서",
        offset: "오프셋",
        since: "수정 시각",
        restarts: "커서 다시 시작",
      } as Record<string, string>,
      pages: {
        label: "페이지별 결과",
        empty: "아직 받은 페이지가 없습니다 — 기다리는 작업입니다",
        cols: {
          n: "페이지",
          fetched: "가져옴",
          inserted: "신규",
          deduped: "중복",
          at: "시각",
          result: "결과",
        },
        page: (n: number) => `${n}쪽`,
        ok: "받음",
      },
      events: "사건 줄 전체 보기",
      fix: {
        auth_invalid: {
          title: "연결 정보가 거절되었습니다",
          help: "다시 해도 같으므로 재시도하지 않았습니다. 연결 관리에서 다시 연결하면 이 작업이 멈춘 곳부터 이어 받습니다.",
          link: "연결 관리로",
        },
        auth_expired: {
          title: "인증 토큰이 만료되었습니다",
          help: "새 토큰을 받아 다시 시도합니다. 계속 실패하면 연결 관리에서 다시 연결하십시오.",
          wait: "새 토큰을 받아 자동으로 다시 시도합니다. 따로 할 일은 없습니다.",
          link: "연결 관리로",
        },
        rate_limited: {
          title: "호출 제한에 걸렸습니다",
          help: "곳이 알려 준 시각 뒤에 자동으로 다시 받습니다. 따로 할 일은 없습니다.",
          wait: "곳이 알려 준 시각 뒤에 자동으로 다시 받습니다. 따로 할 일은 없습니다.",
        },
        timeout: {
          title: "곳의 응답이 늦었습니다",
          help: "멈춘 페이지부터 다시 받습니다. 끝내 실패했으면 곳의 상태를 확인한 뒤 다시 돌리기를 누르십시오.",
        },
        network: {
          title: "곳에 연결하지 못했습니다",
          help: "멈춘 페이지부터 다시 받습니다. 끝내 실패했으면 연결 관리에서 연결 확인을 누른 뒤 다시 돌리기를 누르십시오.",
          link: "연결 관리로",
        },
        budget_exhausted: {
          title: "이번 실행 시간이 끝났습니다",
          help: "멈춘 곳을 저장해 두었고 다음 실행에서 이어 받습니다. 따로 할 일은 없습니다.",
          wait: "멈춘 곳을 저장해 두었고 다음 실행에서 이어 받습니다. 따로 할 일은 없습니다.",
        },
        db_unavailable: {
          title: "DB에 닿지 못했습니다",
          help: "받은 줄은 넣지 않았고 재개 지점도 그대로입니다. 저장소가 돌아오면 다시 돌리기를 누르십시오.",
        },
        internal_error: {
          title: "처리 중 예상하지 못한 오류가 났습니다",
          help: "받은 줄은 넣지 않았고 재개 지점도 그대로입니다. 요청 ID를 복사해 운영 담당에게 알리십시오.",
        },
        http_5xx: {
          title: "곳의 서버가 응답하지 못했습니다",
          help: "멈춘 페이지부터 다시 받습니다. 끝내 실패했으면 다시 돌리기를 누르십시오.",
        },
        invalid_response: {
          title: "응답 꼴이 달라 받지 못했습니다",
          help: "받은 줄은 넣지 않았습니다. 곳이 고쳐진 뒤 다시 돌리기를 누르십시오.",
        },
        cursor_expired: {
          title: "재개 지점이 끝났습니다",
          help: "처음부터 한 번 다시 받았는데도 끝났습니다. 수집 로그에서 처음부터 다시 받기를 누르십시오.",
        },
        duplicate_page: {
          title: "같은 페이지가 두 번 왔습니다",
          help: "같은 줄을 두 번 넣지 않았습니다. 다시 돌리기를 누르면 멈춘 곳부터 받습니다.",
        },
        lease_expired: {
          title: "처리 시간이 끝났습니다",
          help: "다른 실행이 이어 받습니다. 끝내 실패했으면 다시 돌리기를 누르십시오.",
        },
        other: {
          title: "작업이 멈췄습니다",
          help: "사건 줄에서 까닭을 보고 다시 돌리기를 누르십시오.",
        },
      } as Record<
        string,
        { title: string; help: string; wait?: string; link?: string }
      >,
      /** 재시도 대기 중인 작업의 안내 — 사람이 할 일이 없음(유형에 wait가 없을 때) */
      fixWait:
        "자동으로 다시 시도합니다. 따로 할 일은 없고, 끝내 실패하면 여기에 고칠 것을 알려 드립니다.",
    },
    events: {
      title: "사건 줄",
      meta: (where: string, n: number) =>
        `${where} · 사건 ${n.toLocaleString("ko-KR")}개`,
      label: "사건",
      filters: "사건 거르기",
      search: "요청 ID",
      searchPlaceholder: "요청 ID 전체",
      group: {
        label: "종류",
        all: "종류 전체",
        fail: "실패 · 거절",
        retry: "다시 시도",
        page: "가져감 · 페이지 · 끝",
        people: "사람 동작",
      },
      error: { label: "오류 유형", all: "오류 유형 전체" },
      pages: "사건 쪽",
      empty: "아직 일어난 일이 없습니다 — 기다리는 작업입니다",
      none: "고른 조건에 맞는 사건이 없습니다",
      loadError: "사건 줄을 불러오지 못했습니다",
      loading: "사건 줄을 불러오는 중",
      download: "내려받기",
      csv: "CSV",
      xlsx: "엑셀",
      cols: {
        at: "발생 시각",
        type: "사건",
        request: "요청 ID",
        tenant: "고객사",
        job: "작업 ID",
        lease: "임대 번호",
        error: "오류 유형",
        attempts: "실패 횟수",
        recovered: "복구 시각",
      },
      types: {
        claimed: "가져감",
        page_done: "페이지 끝",
        yielded: "넘김",
        retry_scheduled: "재시도 예약",
        lease_expired: "임대 끝남",
        stale_write_rejected: "늦은 쓰기 거절",
        done: "끝",
        failed_final: "끝내 실패",
        recovered: "복구",
        conflict: "판 충돌",
        possible_gap: "빠졌을 수 있음",
        cancel_requested: "취소 요청",
        cancelled: "취소됨",
        rerun: "다시 돌리기",
        acked: "확인함",
        auto_paused: "자동 멈춤",
        file_rows: "파일 줄",
      } as Record<string, string>,
      /** 사건 이름 — 화면 · 내려받기가 함께 씀. 다시 연결이 인증 거절로 끝내 실패한 작업을 되살린 것은 「다시 돌리기」와 가름(R-343) */
      nameOf: (type: string, detail: Record<string, unknown>) =>
        type === "rerun" && detail.reason === "reconnect"
          ? "다시 연결로 다시 대기"
          : (COPY.screens.events.types[type] ?? type),
      /** 페이지 사건에 남긴 표시(notes) → 사건 문장(예외 명세 F01 · F02 · F03 · F04 · F05 · E18 화면 칸) */
      notes: {
        auth_expired: "인증을 갱신했습니다",
        rate_limited: "호출 제한으로 기다렸다 받았습니다",
        http_5xx: "서버 오류를 다시 시도해 넘어갔습니다",
        timeout: "응답이 늦어 다시 시도해 넘어갔습니다",
        network: "연결 오류를 다시 시도해 넘어갔습니다",
        partial_range: "일부 구간만 받아 나머지를 이어 받습니다",
        cursor_expired: "커서가 만료되어 처음부터 다시 받습니다",
      } as Record<string, string>,
      typeTone: {
        failed_final: "danger",
        stale_write_rejected: "danger",
        lease_expired: "warning",
        retry_scheduled: "warning",
        conflict: "warning",
        possible_gap: "warning",
        auto_paused: "danger",
        done: "success",
        recovered: "success",
        cancelled: "neutral",
        cancel_requested: "neutral",
      } as Record<
        string,
        "danger" | "warning" | "success" | "neutral" | "info"
      >,
    },
    faults: {
      title: "사고 스위치",
      description:
        "모의 서버에 일부러 장애를 일으켜 수집이 어떻게 버티는지 봅니다 · 내 고객사의 모의 계정에만 걸리고, 사고를 정한 횟수만큼(대부분 한 번) 내면 꺼집니다. 내지 못해도 켠 뒤 30분이면 자동으로 꺼집니다",
      table: "곳 × 사고 스위치",
      source: "곳",
      legend: "사고 번호",
      clearAll: "모두 끄기",
      on: "켜짐",
      off: "꺼짐",
      left: (min: number) => (min <= 1 ? "1분 안에 꺼짐" : `${min}분 남음`),
      switchName: (source: string, fault: string) => `${source} — ${fault}`,
      onCount: (n: number) => `사고 스위치 ${n}개가 켜져 있습니다`,
      onHelp: (soonest: string) =>
        `가장 빨리 꺼지는 시각 ${soonest} · 다 끄면 모든 화면 위의 띠가 사라집니다.`,
      setOn:
        "켰습니다. 사고를 정한 횟수만큼 내면 꺼지고, 내지 못해도 30분 뒤 자동으로 꺼집니다.",
      setOff: "껐습니다.",
      cleared: (n: number) =>
        n > 0 ? `켜진 스위치 ${n}개를 껐습니다.` : "켜진 스위치가 없습니다.",
      what: (source: string, fault: string) => `${source} — ${fault}`,
      unsupported: "이 곳에는 없는 사고입니다.",
      error: "스위치 상태를 불러오지 못했습니다.",
      errorHelp:
        "모의 서버에 닿지 못했습니다. 잠시 뒤 다시 시도하십시오 — 수집 데이터는 그대로입니다.",
      setError: "스위치를 바꾸지 못했습니다 — 모의 서버에 닿지 못했습니다.",
      confirm: {
        title: "켜진 사고 스위치를 모두 끄시겠습니까?",
        body: (n: number) =>
          `켜진 스위치 ${n}개를 바로 끕니다. 진행 중인 수집은 다음 요청부터 정상 응답을 받습니다.`,
        action: "모두 끄기",
        pending: "끄는 중",
        cancel: "취소",
      },
      viewer: {
        title: "관리자만 볼 수 있습니다",
        description:
          "사고 스위치는 모의 서버에 일부러 장애를 일으키는 시험 도구입니다. 관리자에게 부탁하십시오.",
      },
      loading: "사고 스위치를 불러오는 중",
      band: {
        label: "사고 스위치 알림",
        text: (n: number, soonest: string) =>
          `사고 스위치 ${n}개가 켜져 있습니다 · 가장 빨리 꺼지는 시각 ${soonest}`,
        short: (n: number) => `사고 스위치 ${n}개 켜짐`,
        action: "사고 스위치 보기",
      },
    },
    // AI 질문 · 승인형 에이전트(뒤 순서 12 · docs/spec/screens.md 「AI 질문 · 승인형 에이전트」)
    agent: {
      open: "질문하기",
      title: "AI 질문",
      newChat: "새 대화",
      close: "닫기",
      conversation: "AI와 나눈 대화",
      me: "나",
      ai: "AI",
      turnLimit:
        "한 대화는 20번까지 물을 수 있습니다. 「새 대화」를 눌러 이어 물으십시오",
      readFailed: "답을 읽지 못했습니다 — 잠시 뒤 다시 읽습니다",
      sendFailed: "보내지 못했습니다. 다시 보내십시오.",
      mode: {
        mock: "모의 응답 — 실제 AI를 부르지 않습니다",
        live: "실제 AI — 답마다 비용이 듭니다",
        short: { mock: "모의", live: "실제" } as Record<string, string>,
        label: { mock: "모의 응답", live: "실제 AI" } as Record<string, string>,
      },
      input: {
        label: "질문",
        placeholder: "매출 · 광고비에 대해 물어보십시오",
        send: "보내기",
        privacy: "데모입니다 — 개인 정보를 넣지 마십시오",
        tooLong: "질문은 500자까지입니다.",
        tooMany: "1분에 5번까지 물을 수 있습니다. 잠시 뒤 다시 물으십시오.",
      },
      suggestions: [
        "어제 매출은?",
        "지난 7일 광고비는?",
        "광고비가 급증한 캠페인이 있습니까?",
      ],
      step: {
        model: "생각하는 중",
        read_metrics: "지표를 읽는 중",
        find_spikes: "급증을 찾는 중",
        propose_budget_change: "제안을 만드는 중",
      },
      evidence: {
        metric: "지표",
        period: "기간",
        brand: "브랜드",
        value: "숫자",
        used: "쓴 지표 · 기간 · 조건",
        unverified: "근거에서 찾지 못한 숫자",
        table: "근거 표",
        none: "근거로 쓴 숫자가 없습니다",
        metrics: {
          sales: "매출",
          ad_cost: "광고비",
          ad_cost_avg7: "앞 7일 평균 광고비",
          roas: "ROAS",
          simple_profit: "매출에서 광고비를 뺀 금액",
        } as Record<string, string>,
        all: "모든 브랜드",
        times: (v: string) => `${v}배`,
        tool: {
          read_metrics: "지표 읽기",
          find_spikes: "급증 찾기",
          propose_budget_change: "제안 만들기",
        } as Record<string, string>,
      },
      noSpike:
        "기준(앞 7일 평균의 2.5배 · 1만 원 이상)을 넘은 캠페인이 없습니다",
      mockUnknown:
        "모의 응답이라 이 질문에는 답하지 못합니다. 이런 질문을 해 보십시오:",
      failed: {
        title: "AI를 부르지 못했습니다",
        unfinished: "답을 끝내지 못했습니다",
        retry: "다시 묻기",
        type: {
          model_auth: "AI 키가 맞지 않습니다",
          model_rate_limited: "AI 호출이 너무 많습니다",
          model_unavailable: "AI 서비스에 닿지 못했습니다",
          model_error: "AI가 오류를 냈습니다",
          timeout: "60초 안에 끝나지 않았습니다",
          refusal: "AI가 이 요청을 거절했습니다",
          truncated: "답이 너무 길어 잘렸습니다",
          too_many_steps: "도구를 8번 넘게 불러 멈췄습니다",
          tool_error: "도구가 오류를 냈습니다",
        },
      },
      proposal: {
        title: "예산 조정 제안",
        current: "지금 예산",
        proposed: "제안 예산",
        daily: "일 예산",
        sentence: (cur: string, next: string) =>
          `일 예산을 ${cur}에서 ${next}${euro(next)} 줄이자고 제안합니다.`,
        /** 근거 날의 광고비 — 「어제」로 고정하면 날이 바뀐 뒤 다시 보인 카드에서 틀린 말(R-360) */
        spendOn: (day: string) => `${day} 광고비`,
        avg7: "앞 7일 평균",
        ratio: "배수",
        vsNow: (pct: string) => `지금보다 ${pct}`,
        window: (from: string, to: string) => `${from} – ${to} 기준`,
        // 예산을 줄인 폭 — 모의 광고비는 예산에 묶이지 않아(명세 api.md 결정 12-8 ①) 「광고비 절감」을 약속하지 않음(블랙박스 채점 1회차)
        saves: (v: string) => `일 예산 ${v} 줄임`,
        reasonLabel: "AI가 쓴 까닭",
        detail: "근거 자세히 — 기록 보기",
        rejectSend: "거절하기",
        rejectCancel: "취소",
        requestId: (id: string) => `요청 ID ${id}`,
        /** 배포 뒤 확인이 시험으로 실행한 뒤 모의 예산을 데모 처음 값으로 되돌림(R-348 — 기록과 지금 예산이 어긋나 보이지 않게) */
        restored: (at: string) =>
          `배포 뒤 확인이 시험으로 실행한 제안입니다 — ${at}에 매체 예산을 데모 처음 값으로 되돌렸습니다`,
        alreadyNote:
          "다른 관리자가 먼저 처리했거나, 24시간이 지났거나, 근거 날이 지나 새 제안으로 바뀌었습니다.",
        mediaErrorNote:
          "매체 예산은 그대로입니다. 잠시 뒤 다시 물어 새 제안을 받으십시오.",
        changedNote: (now: string) =>
          `매체 예산이 지금 ${now}입니다. 다시 물어 새 제안을 받으십시오.`,
        changedNoteUnknown: "다시 물어 새 제안을 받으십시오.",
        expiredNote: "24시간 안에 결정하지 않아 만료되었습니다.",
        /** 같은 캠페인의 새 급증 날이 근거 날보다 뒤라 만료(R-360 — 옛 근거로 승인되지 않게) */
        supersededNote: (day: string) =>
          `근거 날이 지나 만료되었습니다 — ${day} 급증으로 새 제안을 만들었습니다.`,
        approve: "승인",
        reject: "거절",
        rejectNote: "거절 까닭(고름)",
        viewer: "관리자만 할 수 있습니다",
        expiresIn: (h: string) => `${h} 뒤 만료`,
        history: "기록 보기",
        status: {
          pending: "대기",
          approved: "결과 미확인",
          executed: "실행됨",
          failed: "실패",
          rejected: "거절됨",
          expired: "만료",
        },
        done: (who: string, at: string, before: string, after: string) =>
          `${who}${iGa(who)} ${at}에 승인 · 매체 예산 ${before} → ${after}`,
        rejectedBy: (who: string, at: string) =>
          `${who}${iGa(who)} ${at}에 거절`,
        already: "이미 처리된 제안입니다",
      },
      confirm: {
        title: "예산을 바꾸시겠습니까?",
        warn: "매체 예산이 바로 바뀝니다. 지난 광고비는 바뀌지 않습니다",
        action: "승인하고 실행",
        pending: "실행하는 중",
        cancel: "취소",
        close: "닫기",
        next: "바꿀 일 예산",
        busy: "매체에 예산 바꾸기를 요청했습니다",
        undo: "되돌리려면 매체에서 예산을 다시 바꾸십시오.",
        keep: "매체 예산은 그대로입니다.",
        reread: "창을 닫으면 카드 상태를 새로 읽습니다.",
      },
      result: {
        executed: (after: string) =>
          `승인했습니다. 매체 예산을 ${after}${euro(after)} 바꿨습니다`,
        rejected: "거절했습니다",
        media_error: "매체가 예산을 바꾸지 못했습니다",
        budget_changed: "제안 뒤 예산이 바뀌어 실행하지 않았습니다",
        unknown:
          "결과를 아직 모릅니다 — 「결과 확인」을 누르면 같은 요청으로 매체에 다시 묻습니다",
        recheck: "결과 확인",
      },
      history: {
        title: "에이전트 기록",
        description:
          "AI에게 물은 것 · AI가 한 제안 · 사람이 내린 결정 · 매체에 실행한 결과를 모읍니다",
        empty: "아직 AI에게 물은 적이 없습니다",
        unknownBand: (n: number) => `결과를 모르는 실행 ${n}건이 있습니다`,
        error: "불러오지 못했습니다",
        notFound: "찾을 수 없습니다",
        toSales: "통합 매출로",
        none: "고른 조건에 맞는 기록이 없습니다",
        clear: "거르기 풀기",
        unknownLink: "그 실행 보기",
        loading: "에이전트 기록을 불러오는 중",
        viewer: {
          title: "조회자로 보고 있습니다",
          body: "기록은 볼 수 있고, 승인 · 거절 · 결과 확인은 관리자만 할 수 있습니다.",
        },
        table: "에이전트 기록",
        filters: "기록 거르기",
        pages: "기록 쪽",
        cols: {
          at: "시각",
          asker: "물은 사람",
          question: "질문",
          mode: "모드",
          proposal: "제안(일 예산)",
          decision: "결정",
          decider: "결정한 사람",
          outcome: "실행 결과",
          open: "자세히",
        },
        openLink: "보기",
        filter: {
          status: "상태",
          asker: "물은 사람",
          period: "기간",
          statuses: {
            all: "상태 전체",
            pending: "제안 대기",
            executed: "실행됨",
            failed: "실패 · 결과 미확인",
            rejected: "거절 · 만료",
            none: "제안 없음",
          } as Record<string, string>,
          anyone: "모든 사람",
          days: { 7: "최근 7일", 30: "최근 30일" } as Record<string, string>,
        },
        state: {
          running: "묻는 중",
          done: "답함",
          failed: "실패",
          pending: "제안 대기",
          approved: "결과 미확인",
          executed: "실행됨",
          rejected: "거절됨",
          expired: "만료",
          proposalFailed: "실행 실패",
        } as Record<string, string>,
        decision: {
          pending: "대기",
          approved: "승인",
          executed: "승인",
          failed: "승인",
          rejected: "거절됨",
          expired: "만료",
        } as Record<string, string>,
        outcome: {
          executed: "실행됨",
          approved: "결과 미확인",
          media_error: "매체 오류",
          budget_changed: "그사이 바뀜",
        } as Record<string, string>,
        more: (n: number) => `외 ${n}건`,
        decidedAt: (who: string, at: string) => `${who} · ${at}`,
        /** 결정 전에 다른 실행에서 다시 보인 제안(R-360 — 질문 시각과 결정 시각이 벌어져 보이던 것) — 그 실행으로 가는 링크 글.
         *  승인은 어느 실행 화면에서 눌렀는지 남지 않아 「거기서 결정」이라 하지 않음 */
        shownAgainIn: (at: string) => `${at} 실행에서 다시 보임`,
      },
      run: {
        loading: "기록을 불러오는 중",
        notFound: "기록을 찾을 수 없습니다",
        error: "기록을 불러오지 못했습니다",
        fields: {
          state: "상태",
          asker: "물은 사람",
          at: "물은 시각",
          mode: "모드",
          model: "모델",
          took: "걸린 시간",
          usage: "사용량",
          id: "실행 ID",
        },
        usage: (i: string, o: string) => `입력 ${i} · 출력 ${o} 토큰`,
        noUsage: "모의 응답 — 토큰을 쓰지 않음",
        copyId: "실행 ID 복사",
        copyOutput: "출력 복사",
        copyRequest: "매체 요청 ID 복사",
        steps: "단계",
        step: {
          question: "질문",
          model: (n: number) => `모델 왕복 ${n}`,
          answer: "답",
          proposal: "제안",
          decision: "결정",
          execute: "실행",
          input: "입력",
          output: "결과",
          error: (e: string) => `오류 — ${e}`,
          calls: (names: string) => `도구 부름: ${names}`,
          wrote: "답을 썼습니다",
          rows: (n: number) => `${n}줄`,
          spikes: (n: number) => `기준을 넘은 캠페인 ${n}개`,
          proposed: (who: string, cur: string, next: string) =>
            `${who} — 일 예산 ${cur} → ${next}`,
          existing: "같은 캠페인의 대기 제안을 다시 보임",
          approvedBy: (who: string, at: string) => `승인 — ${who} · ${at}`,
          rejectedBy: (who: string, at: string) => `거절 — ${who} · ${at}`,
          rejectNote: (n: string) => `거절 까닭: ${n}`,
          expired: "24시간 안에 결정하지 않아 만료",
          /** 근거 날로 만료(R-360) — 카드 글과 같은 까닭(R-366 — 서랍이 늘 「24시간」이라 적던 것) */
          superseded: (day: string) =>
            `근거 날이 지나 만료 — ${day} 급증으로 새 제안`,
          waiting: "관리자의 결정을 기다립니다",
          requestId: "매체 요청 ID",
          budget: "일 예산",
          beforeAfter: (a: string, b: string) => `${a} → ${b}`,
        },
        noProposal:
          "기준을 넘은 캠페인이 없어 제안 · 결정 · 실행 단계가 없습니다",
        recheckNote: "결과 확인은 관리자만 누를 수 있습니다.",
        took: (s: string) => `${s}초`,
      },
    },
    // 뒤 순서 13 — 입금 대조(SC-11 – SC-11.3 · 시안 W13 · 예외 F15 – F21 · E51 – E57)
    recon: {
      title: "입금 대조",
      description: (bank: string | null, statement: string | null) =>
        bank || statement
          ? `마지막으로 받은 시각 — 은행 ${bank ?? "—"} · 정산서 ${statement ?? "—"}`
          : "아직 받은 은행 입금이 없습니다",
      loading: "입금 대조를 불러오는 중",
      readFailed: "대조 건을 불러오지 못했습니다",
      csv: "CSV 내려받기",
      csvFailed: "내려받지 못했습니다 — 잠시 뒤 다시 시도하십시오",
      viewerNotice: {
        title: "조회자로 보고 있습니다",
        description:
          "대조 건은 볼 수 있고, 처리 · 되돌리기 · 이어 붙이기 · 떼기는 관리자만 할 수 있습니다.",
      },
      viewerOnly: "관리자만 할 수 있습니다",
      stale: {
        one: (name: string, days: number) =>
          `${name} — ${days}일째 받지 못했습니다`,
        many: (n: number) => `정산서 ${n}곳을 받지 못했습니다`,
        item: (name: string, days: number) => `${name} — ${days}일째`,
        description: (malls: string) =>
          `${malls} 건이 「기다림」에 남아 있을 수 있습니다. 연결 상세에서 다시 받으십시오.`,
      },
      rangeRejected: {
        title: "기간은 90일까지 고를 수 있습니다",
        description: (from: string, to: string) =>
          `${from} - ${to}${eulReul(to)} 골랐습니다. 최근 30일로 되돌렸습니다.`,
      },
      empty: {
        title: "아직 대조할 입금이 없습니다",
        description:
          "통장을 연결하면 하루 두 번 입금을 받아 정산서와 맞춥니다.",
        action: "통장 연결하기",
      },
      tableEmpty: {
        title: "이 조건에 맞는 건이 없습니다",
        description: "기간 · 거르기를 바꾸거나 다른 탭을 보십시오.",
      },
      summary: {
        label: "이 기간 요약",
        expected: "정산서 지급액 합",
        matched: "맞은 입금 합",
        open: "불일치 건수",
        diff: "차액 합",
        count: (n: number) => `${n.toLocaleString("ko-KR")}건`,
        waitingApart: (n: number) => `기다림 ${n}건은 따로`,
        diffHint: "받은 입금 − 지급액 · 기다림 뺌",
      },
      tabs: {
        label: "대조 상태",
        mismatch: "불일치",
        waiting: "기다림",
        matched: "맞음",
        resolved: "처리함",
        all: "전체",
      },
      filter: {
        label: "대조 거르기",
        period: "기간",
        // 「최근 N일」은 오늘까지 · 「지난 N일」은 어제까지(R-357 — 통합 매출 「지난 30일」은 어제까지인데 여기는 오늘까지였음)
        presets: {
          d30: "최근 30일",
          month: "이번 달",
          last: "지난달",
          d90: "최근 90일",
          custom: "직접 고르기(90일까지)",
        },
        range: "직접 고른 기간",
        source: "판매 곳",
        brand: "브랜드",
        kind: "불일치 종류",
        allSources: "판매 곳 전체",
        allBrands: "브랜드 전체",
        allKinds: "꼴 전체",
      },
      cols: {
        label: "대조 건",
        payDate: "정산서 예정일",
        source: "판매 곳 · 브랜드 · 정산 기간",
        expected: "지급액",
        receivedOn: "입금일",
        received: "입금액",
        counterparty: "입금자 표기",
        diff: "차액",
        status: "상태",
        noStatement: "정산서 없음",
        more: (n: number) => `외 ${n}건`,
        allBrands: "고객사 전체",
      },
      pages: "대조 건 쪽",
      status: {
        matched: "맞음",
        batch: "맞음(묶음)",
        manual: "맞음(사람)",
        late: "맞음 · 늦음",
        waiting: "기다림",
        missing: "입금 없음",
        amount_diff: "금액 다름",
        duplicate: "중복 입금",
        ambiguous: "확인 필요",
        no_statement: "정산서 없는 입금",
        resolved: "처리함",
      },
      reasons: {
        fee_adjust: "수수료 조정",
        refund_deduct: "환불 차감",
        reserve_hold: "보류금",
        bank_fee: "은행 수수료",
        other: "기타",
      },
      event: {
        opened: "불일치 발생",
        changed: "꼴이 바뀜",
        resolved: "처리함",
        reopened: "처리를 되돌림",
        reopened_by_change: "처리 뒤 바뀜 — 다시 불일치",
        linked: "손으로 이어 붙임",
        unlinked: "이어 붙인 것을 뗌",
        closed: "맞음이 됨",
        removed: "다른 건에 합쳐짐",
        server: "서버",
      },
      notFound: "찾을 수 없습니다",
      notFoundHelp: "이 대조 건이 없거나 볼 수 없습니다. 주소를 확인하십시오.",
      already: "이미 처리했습니다",
      conflict: {
        not_open: "불일치 건만 처리할 수 있습니다 — 그사이 맞음이 됐습니다",
        not_resolved: "처리한 건이 아닙니다 — 그사이 되돌렸습니다",
        linked:
          "그사이 고른 입금이나 정산서가 다른 짝에 들었습니다. 후보를 새로 읽었습니다",
        not_linked: "이미 뗀 짝입니다",
        not_deposit: "입금이 아닌 거래는 이어 붙일 수 없습니다",
      },
      drawer: {
        close: "닫기",
        body: "대조 건 내용",
        loading: "대조 건을 불러오는 중",
        payout: (won: string) => `지급액 ${won}`,
        statement: "정산서",
        statementCount: (n: number) => `정산서 ${n}건`,
        gross: "판매액",
        fee: "수수료",
        deduction: "공제",
        payoutLabel: "지급액",
        payDate: "지급 예정일",
        period: "정산 기간",
        revision: "판",
        revisionValue: (n: number) => `${n}판`,
        deposits: "이어진 입금",
        noDeposits: "이어진 입금이 없습니다",
        day: "입금일",
        amount: "금액",
        counterparty: "입금자 표기",
        txn: "거래 ID",
        action: "동작",
        unlink: "떼기",
        diff: "차이",
        lateBy: (n: number) =>
          n > 0
            ? `지급 예정일보다 ${n}영업일 늦게 들어왔습니다`
            : n < 0
              ? `지급 예정일보다 ${-n}영업일 먼저 들어왔습니다`
              : "지급 예정일에 들어왔습니다",
        overdue: (n: number) => `지급 예정일에서 ${n}영업일이 지났습니다`,
        lines: (n: number) => `정산서 줄 비교 — 다른 줄 ${n}개`,
        linesNone: "정산서 줄 비교 — 다른 줄 없음",
        order: "주문 ID",
        theirs: "정산서 금액",
        ours: "우리 금액",
        oursMissing: "우리에게 없음",
        feeCheck: "수수료 비교",
        feeStatement: "정산서 수수료",
        feeCalc: "넣은 수수료율로 셈",
        feeNoRate: "수수료율을 넣지 않아 셈하지 않았습니다",
        history: "건 기록",
        historyEmpty: "아직 기록이 없습니다",
        resolvedNote: (reason: string, note: string) =>
          `${reason} · 「${note}」`,
        resolve: "처리",
        reopen: "되돌리기",
        link: "이어 붙이기",
      },
      resolve: {
        title: "불일치 건 처리",
        target: "대상 지급액",
        reason: "까닭",
        reasonRequired: "까닭을 고르십시오",
        note: "메모",
        noteRequired: "메모를 1 – 200자로 적으십시오",
        cancel: "취소",
        submit: "처리함",
        pending: "처리하는 중",
        failed: "처리하지 못했습니다",
        failedHelp:
          "잠시 뒤 다시 시도하십시오. 고른 까닭 · 메모는 그대로 있습니다.",
        done: "처리했습니다",
        doneHelp:
          "이 건은 「처리함」 탭으로 옮겼습니다. 되돌리면 다시 「불일치」로 돌아갑니다.",
      },
      undo: {
        title: "처리를 되돌리시겠습니까?",
        action: "되돌리기",
        pending: "되돌리는 중",
        cancel: "취소",
        note: "다시 「불일치」 탭으로 돌아갑니다. 처리 기록은 남습니다.",
        case: "건",
        reason: "처리한 까닭",
        who: "처리한 사람",
        failed: "되돌리지 못했습니다",
        reread: "창을 닫으면 건을 새로 읽습니다.",
        done: "되돌렸습니다 — 다시 「불일치」에 있습니다",
      },
      link: {
        title: "이어 붙이기",
        back: "← 한 건으로 돌아가기",
        txn: "맞출 입금",
        statement: "맞출 정산서",
        search: "후보 찾기",
        searchPlaceholder: "정산 기간 · 브랜드 · 금액",
        scopeStatements: (mall: string) =>
          `같은 곳(${mall}) · 입금 날짜 앞뒤 30일 · 짝 없는 정산서 — 금액 차 · 날짜 차가 작은 차례`,
        scopeTxns:
          "지급 예정일 앞뒤 30일 · 정산서와 맞지 않은 입금 — 금액 차 · 날짜 차가 작은 차례",
        candidates: "후보",
        noCandidates: "짝 없는 후보가 없습니다",
        noCandidatesHelp: "앞뒤 30일 안 후보가 모두 짝을 찾았습니다.",
        txnAmount: "입금 금액",
        picked: (n: number) => `고른 합계(${n}건)`,
        left: "남는 차액",
        ok: "금액이 맞습니다",
        pickFirst: "후보를 고르십시오",
        leftover: (won: string) =>
          `남는 차액 ${won} — 이어 붙이면 「금액 다름」으로 남아 처리할 수 있습니다`,
        resolveInstead: "+ 차이 처리",
        cancel: "취소",
        submit: "이어 붙이기",
        pending: "이어 붙이는 중",
        failed: "이어 붙이지 못했습니다",
        done: "이어 붙였습니다 — 다시 셈했습니다",
        unlinked: "뗐습니다 — 다시 셈했습니다",
        max: (n: number) => `정산서는 ${n}건까지 고를 수 있습니다`,
      },
    },
    // SC-12 운영 지표(뒤 순서 14 · 시안 W14 · 명세 screens.md SC-12 · 예외 E59 · E60)
    metrics: {
      title: "운영 지표",
      description: (range: string) =>
        `수집 실패율 · 걸린 시간 — 곳별 · 날별 · ${range}`,
      loading: "운영 지표를 불러오는 중",
      period: "기간",
      filters: "기간 고르기",
      presets: { today: "오늘", "7d": "최근 7일", "30d": "최근 30일" },
      withRange: (name: string, range: string) => `${name}(${range})`,
      rangeTooLong: "기간은 90일까지 고를 수 있습니다",
      rangeReset:
        "고른 기간을 쓸 수 없어 최근 7일로 되돌렸습니다. 직접 고를 때는 시작이 끝보다 앞서고 오늘까지인 기간을 고르십시오.",
      loadError: "지표를 불러오지 못했습니다",
      loadErrorHelp: "잠시 뒤 다시 시도하십시오. 고른 기간은 그대로입니다.",
      unfinished: (n: number) =>
        `끝나지 않은 작업 ${n.toLocaleString("ko-KR")}개는 셈에 넣지 않았습니다`,
      unfinishedHelp: "끝나면 다음에 열 때 셈에 들어갑니다.",
      unfinishedLink: "수집 로그 보기",
      none: "이 기간에 수집 실행이 없습니다",
      dash: "–",
      seconds: (s: number) => `${s.toLocaleString("ko-KR")}초`,
      minutes: (m: number, s: number) => `${m}분 ${s}초`,
      hours: (h: number, m: number) => `${h}시간 ${m}분`,
      rate: (pct: string) => `${pct}%`,
      tiles: {
        label: "이 기간 지표",
        rate: "실패율",
        rateHint: (n: number, total: number) =>
          `실패 ${n.toLocaleString("ko-KR")} / 전체 ${total.toLocaleString("ko-KR")}`,
        failLink: (n: number) => `실패 ${n.toLocaleString("ko-KR")}건 보기 ›`,
        noJobs: "끝난 작업 없음",
        fetched: "처리 건수",
        fetchedHint: "받은 건수 합",
        p50: "걸린 시간 · 중앙값",
        p95: "걸린 시간 · p95",
        tookHint: "작업 시작 → 끝",
      },
      footnote:
        "실패 = 지금 끝내 실패 상태인 작업(다시 돌려 끝난 작업은 끝남으로 셈 · 사이 재시도는 셈하지 않음) · 걸린 시간 = 작업 시작부터 끝까지 · 사람 취소는 셈에서 뺌 · p95(95번째 백분위) = 100개 가운데 95번째로 오래 걸린 작업",
      jobsChart: {
        title: "날별 작업 수",
        summary: (total: number, n: number) =>
          `끝난 작업 ${total.toLocaleString("ko-KR")}개 가운데 끝내 실패 ${n.toLocaleString("ko-KR")}개`,
        jobs: "작업 수",
        failed: "끝내 실패",
        /** 두 막대 위 이름표(누적 막대 부품이 없어 둘로 나눈 근사 — K-14 · 블랙박스 채점 1회차 「둘째 그래프에 제목 없음」) */
        jobsCaption: "위: 날별 끝난 작업 수",
        failedCaption: (n: number) =>
          n === 0
            ? "아래: 그중 끝내 실패 — 이 기간에 없습니다"
            : `아래: 그중 끝내 실패(빨강) — ${n.toLocaleString("ko-KR")}개`,
      },
      tookChart: {
        title: "날별 걸린 시간",
        summary: (p50: string, p95: string) =>
          `기간 전체 중앙값 ${p50} · p95 ${p95}`,
        p50: "중앙값",
        p95: "p95",
      },
      sources: {
        title: "곳별",
        label: "곳별 운영 지표",
        cols: {
          name: "곳",
          last: "마지막 상태",
          jobs: "작업 수",
          rate: "실패율",
          p50: "걸린 시간 · 중앙값",
          p95: "p95",
          fetched: "처리 건수",
          lastAt: "마지막 실행",
        },
        rateCell: (pct: string, n: number, total: number) =>
          `${pct}% (실패 ${n.toLocaleString("ko-KR")} / 작업 ${total.toLocaleString("ko-KR")})`,
        never: "아직 없음",
      },
    },
    connections: {
      title: "연결",
      description: (n: {
        sales: number
        ad: number
        settlement: number
        bank: number
        file: number
        failed: number
      }) =>
        [
          `판매 채널 ${n.sales}곳`,
          `광고 매체 ${n.ad}곳`,
          ...(n.settlement > 0 ? [`정산서 ${n.settlement}곳`] : []),
          ...(n.bank > 0 ? [`은행 통장 ${n.bank}곳`] : []),
          ...(n.file > 0 ? [`파일로 넣는 곳 ${n.file}곳`] : []),
          ...(n.failed > 0 ? [`끝내 실패 ${n.failed}곳`] : []),
        ].join(" · "),
      add: "연결 추가",
      upload: "파일 올리기",
      filters: "연결 거르기",
      search: "연결 이름",
      searchPlaceholder: "모의몰 P …",
      kind: {
        label: "종류",
        all: "종류 전체",
        sales: "판매 채널",
        ad: "광고 매체",
        settlement: "정산서",
        bank: "은행 통장",
        file: "파일로 넣는 곳",
      },
      stateFilter: { label: "상태", all: "상태 전체" },
      states: {
        paused: "멈춤",
        failed: "끝내 실패",
        retry: "재시도 대기",
        running: "받는 중",
        late: "데이터 늦음",
        ok: "정상",
        never: "아직 받지 않음",
      },
      autoPaused: "자동 멈춤",
      stateTone: {
        paused: "neutral",
        failed: "danger",
        retry: "warning",
        running: "info",
        late: "warning",
        ok: "success",
        never: "neutral",
      },
      table: "연결 목록",
      cols: {
        name: "연결",
        kind: "종류",
        every: "주기",
        last: "마지막 수집",
        reflected: "반영 기준",
        next: "다음 수집",
        state: "상태",
      },
      every: { api: "하루 두 번(06시 · 18시)", file: "파일 올릴 때" },
      reflected: (day: string) =>
        `${Number(day.slice(5, 7))}.${Number(day.slice(8, 10))}까지`,
      dash: "—",
      none: "조건에 맞는 연결이 없습니다",
      noneHelp: "거르기를 바꾸거나 지우십시오.",
      clear: "거르기 지우기",
      empty: {
        title: "아직 연결이 없습니다",
        description:
          "판매 채널이나 광고 매체를 연결하면 하루 두 번 매출 · 광고비를 받습니다.",
      },
      error: "연결 목록을 불러오지 못했습니다",
      loading: "연결을 불러오는 중",
      pages: "연결 쪽",
      many: (n: number) => `전체 ${n}곳 · 20곳씩`,
      viewer: {
        title: "관리자만 할 수 있습니다",
        description: (what: string) =>
          `조회자로 보고 있습니다. ${what}${eunNeun(what)} 관리자에게 부탁하십시오. 보기 · 거르기 · 내보내기는 할 수 있습니다.`,
      },
      viewerList: "연결 추가 · 파일 올리기 · 다시 연결",
      addFlow: {
        title: "연결 추가",
        description: "어디서 가져올지 고르십시오",
        steps: {
          label: "연결 추가 단계",
          pick: "곳 고르기",
          cred: "인증 정보 · 연결 확인",
          info: "이름 · 브랜드",
          save: "저장",
        },
        search: "곳 찾기",
        searchPlaceholder: "곳 이름",
        group: "갈래",
        all: "전체",
        tiles: "곳",
        none: "찾는 곳이 없습니다 — 이름을 바꿔 찾거나 「파일로 넣는 곳」을 고르십시오",
        connected: (note: string, n: number) =>
          n > 0 ? `${note} · 연결됨 ${n}` : note,
        notes: {
          "mall-p": "주문 · 상품 줄 · 취소",
          "mall-c": "주문 · 상품 · 커서 60분",
          "mall-o": "정산일 기준 · 상품 칸 없음",
          "mall-l": "주문 · 고친 건만 받음",
          "ad-g": "광고비 · 노출 · 클릭(UTC 날짜)",
          "ad-m": "광고비 · 캠페인 · 전환 매출",
          "file-sales": "매출 CSV · 엑셀 · 손 입력",
          "file-ad": "광고비 CSV · 엑셀 · 손 입력",
          "settle-p": "정산서 · 발행일 기준 · 정정 판",
          "settle-c": "정산서 · 커서",
          "settle-o": "정산서 · 서명 · 판 정보 없음",
          "settle-l": "정산서 · 고친 건만 받음",
          "bank-k": "입금 거래 · 하루 두 번",
        } as Record<string, string>,
        error: "곳 목록을 불러오지 못했습니다",
        loading: "곳 목록을 불러오는 중",
        back: "곳 다시 고르기",
        unknown: "모르는 곳입니다",
        unknownHelp: "곳 고르기에서 다시 고르십시오.",
        api: {
          title: (name: string) => `${name} 연결`,
          description:
            "이 곳은 브랜드마다 이미 연결돼 있습니다 — 같은 곳을 두 번 연결하지 않습니다. 자격 증명이 바뀌었으면 다시 연결하십시오.",
          list: "연결된 브랜드",
          connected: "연결됨",
          none: "이 곳에 연결된 브랜드가 없습니다",
        },
        // SC-6.7 통장 연결(뒤 순서 13 · 시안 W13 BankPickSian · BankAuthSian · BankAccountsSian)
        bank: {
          steps: ["곳 고르기", "은행", "인증", "계좌 · 기간"] as const,
          title: "은행 통장 연결",
          description: "입금 대조에 쓸 통장의 은행을 고르십시오",
          search: "은행 찾기",
          searchPlaceholder: "은행 이름",
          tiles: "은행",
          banks: [
            { id: "k", name: "모의은행 K", demo: true },
            { id: "a", name: "모의은행 A", demo: false },
            { id: "b", name: "모의은행 B", demo: false },
            { id: "c", name: "모의은행 C", demo: false },
            { id: "d", name: "모의은행 D", demo: false },
            { id: "e", name: "모의은행 E", demo: false },
            { id: "f", name: "모의은행 F", demo: false },
            { id: "g", name: "모의은행 G", demo: false },
          ] as const,
          demo: "모의 계정 · 시드 값으로 채움",
          notDemo: "데모에서 쓸 수 없음",
          none: "찾는 은행이 없습니까? — 데모에서는 모의은행 K만 연결할 수 있습니다",
          unavailable: {
            title: "데모에서는 모의은행 K만 연결할 수 있습니다",
            description:
              "다른 은행은 실제 은행 빠른조회가 필요합니다. 모의은행 K를 고르십시오.",
          },
          noAccount: {
            title: "모의은행 K 계정이 없습니다",
            description:
              "이 고객사에 은행 계정이 만들어지지 않았습니다. 시드를 다시 넣으십시오.",
          },
          auth: {
            title: (bank: string) => `${bank} 빠른조회 로그인`,
            id: "빠른조회 아이디",
            password: "빠른조회 비밀번호",
            bizNo: "사업자등록번호",
            bizNoValue: "000-00-00000",
            seed: "데모 계정의 시드 값입니다",
            filling: "시드 값을 받는 중",
            note: "데모: 실제 은행에 연결하지 않습니다. 인증하면 고른 계좌의 거래 내역 조회에 동의합니다.",
            submit: "인증",
            pending: "인증하는 중",
            cancel: "취소",
            rejected: {
              title: "인증하지 못했습니다",
              detail:
                "빠른조회 아이디나 비밀번호가 틀립니다. 은행 누리집에서 빠른조회 가입을 확인하십시오.",
            },
            unreachable: {
              title: "은행에 닿지 못했습니다",
              detail: "잠시 뒤 다시 시도하십시오. 넣은 값은 그대로 있습니다.",
            },
            required: "빈 칸을 채우십시오",
          },
          accounts: {
            title: (bank: string) => `${bank} — 계좌 고르기`,
            description: "대조할 통장과 거래 내역을 받을 시작일을 고르십시오",
            label: "계좌",
            required: "계좌를 하나 이상 고르십시오",
            none: "이 인증으로 볼 수 있는 계좌가 없습니다",
            noneHelp:
              "빠른조회에 계좌를 등록했는지 은행 누리집에서 확인하십시오.",
            from: "거래 내역 받을 시작일",
            fromHelp: (days: number) => `최대 ${days}일 전까지`,
            fromRange: (days: number) =>
              `시작일은 오늘부터 ${days}일 전까지 고를 수 있습니다`,
            aside: "무엇을 받습니까",
            gets: "받는 것",
            getsValue:
              "고른 계좌의 입금 거래 — 날짜 · 금액 · 입금자 표기 · 적요",
            notGets: "받지 않는 것",
            notGetsValue: "출금 · 잔액 · 다른 계좌",
            every: "주기",
            everyValue:
              "하루 두 번(06시 · 18시) — 처음에는 시작일부터 오늘까지",
            submit: "연결",
            pending: "연결하는 중",
            back: "뒤로",
            failed: "연결하지 못했습니다",
            failedHelp:
              "잠시 뒤 다시 시도하십시오. 고른 계좌 · 시작일은 그대로 있습니다.",
            authLost: "인증이 풀렸습니다 — 은행을 다시 고르십시오",
          },
        },
        file: {
          title: (kind: string) => `${kind} 만들기`,
          kinds: { sales: "매출 파일로 넣는 곳", ad: "광고비 파일로 넣는 곳" },
          description:
            "자격 증명 없이 이름과 브랜드만 정합니다. 만든 뒤 파일을 올리거나 줄을 손으로 넣습니다.",
          section: "이름 · 브랜드",
          name: "연결 이름",
          namePlaceholder: "오프라인 매장",
          brand: "브랜드",
          submit: "만들기",
          pending: "만드는 중",
          required: "이름을 넣으십시오",
          tooLong: "30자까지 넣을 수 있습니다",
          brandUnknown: "브랜드를 고르십시오",
          exists:
            "이 브랜드에는 이 종류의 파일 곳이 이미 있습니다 — 연결 목록에서 그 연결로 가십시오",
          error: "만들지 못했습니다",
        },
        added: "파일로 넣는 곳을 만들었습니다",
        addedHelp: "파일을 올리거나 줄을 손으로 넣으면 통합 매출에 더해집니다.",
      },
      reconnect: {
        title: (name: string) => `${name} 다시 연결`,
        description: "자격 증명을 넣고 시험 연결이 맞으면 저장합니다",
        steps: {
          label: "다시 연결 단계",
          cred: "자격 증명 넣기",
          test: "시험 연결",
          save: "저장",
        },
        section: "자격 증명",
        sectionHelp: "저장하면 끝 4자만 보입니다",
        clientId: "클라이언트 ID",
        secret: "클라이언트 비밀",
        required: "넣으십시오",
        tooLong: "200자까지 넣을 수 있습니다",
        test: "시험 연결",
        testing: "묻는 중",
        testOk: "맞습니다 — 연결할 수 있습니다",
        testOkHelp:
          "저장하면 인증 거절로 멈춘 작업이 멈춘 곳부터 이어 받습니다.",
        testFirst: "저장하기 전에 시험 연결이 맞아야 합니다",
        auth: (source: string) =>
          `인증 정보가 맞지 않습니다 — ${source}${iGa(source)} 거절했습니다. 비밀을 다시 만들었다면 새 값을 넣으십시오`,
        unreachable: "모의 서버에 닿지 못했습니다",
        unreachableHelp:
          "잠시 뒤 다시 시험하십시오. 넣은 값은 그대로 있습니다.",
        save: "저장",
        saving: "저장하는 중",
        saveError: "저장하지 못했습니다",
        cancel: "연결 상세로",
        done: "다시 연결했습니다",
        doneHelp: (n: number) =>
          n > 0
            ? `인증 거절로 멈춘 작업 ${n}개를 멈춘 곳부터 다시 받습니다.`
            : "다음 수집부터 새 자격 증명을 씁니다.",
        help: {
          title: "어디서 찾습니까",
          clientId: "곳의 판매자 센터 → 앱 관리 → 앱 정보",
          secret:
            "같은 화면 「비밀 다시 만들기」 — 만들면 앞 비밀은 바로 못 씁니다",
          mock: "이 데모의 곳은 모의 서버입니다. 아래 단추가 모의 판매자 센터의 「비밀 다시 만들기」를 대신 누릅니다.",
        },
        rotate: "비밀 다시 만들기",
        rotating: "만드는 중",
        rotateTitle: "비밀을 다시 만드시겠습니까?",
        rotateBody: (source: string) =>
          `${source}의 모의 판매자 센터에서 새 비밀을 만듭니다.`,
        rotateNotes: [
          "앞 비밀은 바로 못 씁니다 — 저장할 때까지 이 연결의 수집은 인증 거절로 실패합니다",
          "새 비밀은 이 화면에서 한 번만 보입니다",
        ],
        rotated: "새 비밀을 칸에 넣었습니다",
        rotatedHelp:
          "이 화면을 떠나면 다시 볼 수 없습니다. 시험 연결이 맞으면 저장하십시오.",
        rotateError: "비밀을 만들지 못했습니다",
        rotateErrorHelp:
          "모의 서버에 닿지 못했습니다. 잠시 뒤 다시 누르십시오.",
        file: "파일로 넣는 곳은 다시 연결이 없습니다",
        fileHelp: "자격 증명 없이 파일을 올리거나 줄을 손으로 넣습니다.",
      },
      uploadFlow: {
        title: (name: string) => `파일 올리기 — ${name}`,
        description: "CSV(UTF-8) · 엑셀 첫 시트 · 900KB · 2,000줄까지",
        steps: {
          label: "파일 올리기 단계",
          pick: "파일 고르기",
          check: "머리 확인 · 미리 보기",
          done: "결과",
        },
        file: "파일",
        fileHelp: (heads: string) =>
          `끌어 놓거나 고르십시오 · 견본 파일의 머리(${heads}) 그대로`,
        acceptLabel: "CSV · 엑셀(.xlsx)",
        sample: "견본 파일 내려받기(CSV)",
        sampleXlsx: "엑셀",
        reading: "파일을 읽는 중",
        empty:
          "아직 고른 파일이 없습니다 — 파일을 고르면 머리와 첫 다섯 줄을 보여 줍니다",
        head: "머리 확인",
        headHelp: "정한 머리 이름과 맞는지 봅니다",
        headCols: { header: "파일 머리", target: "넣을 칸", ok: "맞음" },
        headOk: "맞음",
        headSkip: "넣지 않음",
        preview: "미리 보기",
        previewHelp: (n: number) =>
          n > 5
            ? `첫 다섯 줄 · 전체 ${n.toLocaleString("ko-KR")}줄`
            : "첫 다섯 줄",
        line: "줄",
        fields: {
          day: "날짜",
          key: "줄 키",
          amount: "금액",
          orders: "주문 수",
          impressions: "노출",
          clicks: "클릭",
        } as Record<string, string>,
        ready: (n: number) =>
          `넣을 줄 ${n.toLocaleString("ko-KR")} · 틀린 줄 0`,
        readyHelp:
          "같은 날짜 · 같은 줄 키(줄 키가 없으면 같은 날짜 · 같은 내용)의 줄이 이미 있으면 다시 넣지 않습니다.",
        bad: (n: number) => `틀린 줄 ${n}개 — 고친 뒤 다시 올리십시오`,
        badCols: { line: "파일 줄", field: "칸", reason: "까닭" },
        badNote: (total: number, bad: number) =>
          `전체 ${total.toLocaleString("ko-KR")}줄 · 틀린 줄 ${bad} — 틀린 줄이 하나라도 있으면 파일 전체를 넣지 않습니다`,
        sheet: {
          type: "CSV(.csv)나 엑셀(.xlsx) 파일만 올릴 수 있습니다.",
          size: "파일이 너무 큽니다(900KB까지).",
          read: "파일을 읽지 못했습니다. CSV는 UTF-8로 저장하십시오.",
          header: "첫 줄에 「날짜」 · 「금액」 머리가 있어야 합니다.",
          empty: "넣을 줄이 없습니다.",
          rows: "한 번에 2,000줄까지 올릴 수 있습니다.",
        } as Record<string, string>,
        sheetTitle: "이 파일은 넣을 수 없습니다",
        why: {
          "day:format": "날짜는 YYYY-MM-DD 꼴로 적으십시오",
          "day:range": "오늘부터 지난 60일 안의 날짜만 넣을 수 있습니다",
          "amount:format": "금액은 숫자만 적으십시오",
          "amount:range": "금액은 0 이상 정수로 적으십시오",
          "orders:format": "주문 수는 0 이상 정수로 적으십시오",
          "impressions:format": "노출은 0 이상 정수로 적으십시오",
          "clicks:format": "클릭은 0 이상 정수로 적으십시오",
          "key:format": "줄 키는 글자로 적으십시오",
          "key:range": "줄 키는 100자까지 적을 수 있습니다",
          "key:duplicate": "같은 날짜 · 같은 줄 키의 줄이 또 있습니다",
        } as Record<string, string>,
        whyOther: "값을 확인하십시오",
        submit: "넣기",
        submitting: "넣는 중",
        noFile: "먼저 파일을 고르십시오",
        back: "연결 상세로",
        done: (n: number, dup: number) =>
          `${n.toLocaleString("ko-KR")}줄을 넣었습니다(이미 넣은 줄 ${dup.toLocaleString("ko-KR")}건)`,
        doneHelp:
          "통합 매출에 바로 보입니다. 같은 파일을 다시 올려도 한 번만 반영합니다.",
        error: "넣지 못했습니다",
        errorHelp:
          "서버에 닿지 못했습니다. 파일은 그대로 있으니 다시 누르십시오.",
        notFile: "API로 받는 곳은 파일을 올리지 않습니다",
        notFileHelp:
          "이 연결은 하루 두 번 자동으로 받습니다. 연결 상세에서 지금 수집을 누르십시오.",
      },
      manual: {
        title: (name: string) => `손 입력 — ${name}`,
        description:
          "줄마다 날짜 · 줄 키 · 금액 · 수 — 같은 날짜 · 같은 줄 키(없으면 같은 내용)는 한 번만 들어갑니다",
        table: "넣을 줄",
        cols: {
          day: "날짜(YYYY-MM-DD)",
          key: "줄 키(행사 이름 · 고름)",
          amount: "금액(원)",
          orders: "주문 수(고름)",
          impressions: "노출(고름)",
          clicks: "클릭(고름)",
        } as Record<string, string>,
        rowName: (n: number) => `${n}줄`,
        add: "줄 더하기",
        remove: "줄 빼기",
        removeName: (n: number) => `${n}줄 빼기`,
        empty: "아직 넣을 줄이 없습니다 — 「줄 더하기」로 시작하십시오",
        max: (n: number) => `한 번에 ${n}줄까지 넣을 수 있습니다`,
        submit: "넣기",
        submitting: "넣는 중",
        bad: (n: number) => `틀린 칸 ${n}개`,
        cell: (row: number, col: string) => `${row}줄 ${col}`,
        number: "숫자만 적으십시오(쉼표는 괜찮음)",
        none: "넣을 줄을 하나 이상 적으십시오",
        done: (n: number, dup: number) =>
          `${n.toLocaleString("ko-KR")}줄을 넣었습니다(이미 넣은 줄 ${dup.toLocaleString("ko-KR")}건)`,
        doneHelp: "통합 매출에 바로 보입니다.",
        error: "넣지 못했습니다",
        errorHelp: "잠시 뒤 다시 시도하십시오. 적은 줄은 그대로 있습니다.",
      },
      detail: {
        title: "연결 상세",
        meta: (source: string, tenant: string, every: string) =>
          `${source} → ${tenant} DB · ${every}`,
        collectNow: "지금 수집",
        pause: "멈추기",
        resume: "다시 켜기",
        reconnect: "다시 연결",
        upload: "파일 올리기",
        manual: "손 입력",
        pending: "처리하는 중",
        started: "수집을 시작했습니다",
        startedHelp:
          "이 연결만 지금 받습니다. 수집 기록 탭에서 진행을 볼 수 있습니다.",
        alreadyRunning: "이미 수집 중입니다",
        alreadyRunningHelp:
          "이 연결은 지금 받는 중이라 새 작업을 넣지 않았습니다. 수집 기록 탭에서 진행을 보십시오.",
        paused: "멈췄습니다",
        pausedHelp:
          "예약 · 지금 수집에서 이 연결을 건너뜁니다. 다시 켜면 멈춘 곳부터 이어 받습니다.",
        resumed: "다시 켰습니다",
        resumedHelp:
          "연속 끝내 실패를 0으로 돌렸습니다. 다음 예약부터 멈춘 곳부터 이어 받습니다.",
        pausedBand: (at: string) =>
          `멈춘 연결입니다 — ${at}부터 예약 · 지금 수집에서 건너뜁니다`,
        pausedBandHelp: "다시 켜면 멈춘 곳부터 이어 받습니다.",
        autoBand: (n: number) => `연속 ${n}번 끝내 실패해 자동으로 멈췄습니다`,
        autoBandHelp: (at: string) =>
          `${at}에 멈췄습니다. 아래 해결 안내대로 고친 뒤 다시 켜면 멈춘 곳부터 이어 받습니다.`,
        notFound: "연결을 찾을 수 없습니다",
        notFoundHelp:
          "없는 연결이거나 다른 고객사의 연결입니다. 연결 목록에서 다시 고르십시오.",
        toList: "연결 목록으로",
        error: "연결을 불러오지 못했습니다",
        loading: "연결 상세를 불러오는 중",
        tabs: {
          label: "연결 상세",
          overview: "개요",
          history: "수집 기록",
          settings: "설정",
        },
        tabLoading: "탭을 불러오는 중",
        viewerWhat: "지금 수집 · 멈추기 · 다시 연결 · 설정 바꾸기",
        viewerWhatFile: "파일 올리기 · 손 입력",
        fileEmpty: {
          title: "아직 넣은 줄이 없습니다",
          description:
            "CSV · 엑셀 파일을 올리거나 줄을 손으로 넣으면 통합 매출에 더해집니다.",
        },
        overview: {
          period: "기간",
          d7: "최근 7일",
          d30: "최근 30일",
          periodReset: "주소의 기간을 읽지 못해 최근 7일로 보입니다",
          chart: "최근 실행",
          chartName: "작업 수",
          chartSummary: (jobs: number, days: number) =>
            `${days}일 동안 작업 ${jobs.toLocaleString("ko-KR")}개 — 막대 색은 그날 가장 나쁜 결과`,
          chartEmpty: "이 기간에 받은 작업이 없습니다",
          chartError: "최근 실행을 불러오지 못했습니다",
          tiles: "요약 — 칸을 누르면 자세한 탭",
          fails: "연속 끝내 실패",
          failsUnit: "번",
          reflected: "반영 기준",
          next: "다음 수집",
          auto: "자동 멈춤",
          autoValue: (n: number) => `연속 ${n}번 끝내 실패하면`,
          nextPaused: "멈춤 — 건너뜀",
          nextFile: "파일 올릴 때",
          autoFile: "파일 곳은 없음",
          fixTitle: (title: string) => `해결 안내 — ${title}`,
          fixReconnect: "다시 연결",
          fixHistory: "수집 기록 보기",
          okTitle: "끝내 실패하면 여기에 해결 안내가 나옵니다",
          okHelp:
            "인증 거절이면 다시 연결, 한도 초과면 다음 예약을 기다리라고 알려 줍니다.",
        },
        history: {
          filters: "기록 거르기",
          status: { label: "상태", all: "상태 전체" },
          trigger: { label: "계기", all: "계기 전체" },
          table: "이 연결의 실행",
          cols: {
            at: "시작",
            status: "상태",
            trigger: "계기",
            took: "걸린 시간",
            fetched: "가져온",
            inserted: "신규",
            deduped: "중복",
          },
          events: "사건 줄",
          empty: "아직 끝난 실행이 없습니다",
          none: "고른 조건에 맞는 실행이 없습니다",
          error: "기록을 불러오지 못했습니다",
          pages: "실행 쪽",
        },
        settings: {
          info: "연결 정보",
          infoHelp: "자격 증명은 끝 4자만 보입니다",
          clientId: "클라이언트 ID",
          secret: "클라이언트 비밀",
          secretValue: (tail: string, at: string) => `•••• ${tail}(${at} 넣음)`,
          noCredential: "저장된 자격 증명이 없습니다",
          brand: "브랜드",
          source: "곳",
          name: "이름",
          kind: "종류",
          fileInfoHelp:
            "파일로 넣는 곳은 자격 증명 · 예약 수집 · 자동 멈춤이 없습니다",
          auto: "자동 멈춤",
          autoHelp: "연속으로 끝내 실패하면 이 연결을 멈추고 알립니다",
          autoLabel: "연속 실패 횟수",
          autoRange: "1번에서 10번 사이로 정하십시오",
          save: "저장",
          saving: "저장하는 중",
          saved: "저장했습니다",
          savedHelp: (n: number) =>
            `연속 ${n}번 끝내 실패하면 자동으로 멈춥니다.`,
          saveError: "저장하지 못했습니다",
          danger: "위험 구역",
          dangerHelp: "되돌리기 어려운 일입니다",
          resync: "처음부터 다시 받기",
          resyncHelp:
            "재개 지점을 버리고 지난 60일을 다시 받습니다. 넣은 데이터는 지우지 않고 같은 주문을 고쳐 씁니다.",
          resyncBody: (name: string) =>
            `${name}의 지난 60일을 처음부터 다시 받습니다. 재개 지점과 반영 기준을 버리고 첫 수집처럼 받습니다.`,
        },
      },
    },
  },
  error: {
    origin: "다른 곳에서 보낸 요청이라 처리하지 않았습니다.",
    unauthenticated: "로그인이 필요합니다.",
    network: "서버에 닿지 못했습니다. 연결을 확인하고 다시 시도하십시오.",
    noScript:
      "자바스크립트가 꺼져 있어 화면 내용을 불러올 수 없습니다. 브라우저에서 자바스크립트를 켜고 새로고침하십시오.",
    noScriptLabel: "자바스크립트 꺼짐",
    forbidden: "관리자만 할 수 있습니다.",
    lastAdmin: "마지막 관리자는 바꾸거나 뺄 수 없습니다.",
    demoAccount: "체험 계정은 바꾸거나 뺄 수 없습니다.",
    inviteUnusable:
      "이 초대 링크는 쓸 수 없습니다. 관리자에게 새 링크를 받으십시오.",
    invalid: "입력을 확인하십시오.",
    notFound: "찾을 수 없습니다.",
    allPaused:
      "고른 연결이 모두 멈춰 있어 수집하지 않았습니다. 연결 설정에서 다시 켜십시오.",
  },
  /**
   * 내보내기 파일 머리 가운데 화면 칸에 없는 것(R-351). 화면 칸과 같은 머리는 그 화면의 cols를 쓴다 —
   * 손으로 적은 머리는 화면 글을 고칠 때 따라가지 않음(실행 요약 「새로」가 화면 「신규」로 바뀐 뒤에도 남았음)
   */
  exports: {
    utc: (label: string) => `${label}(UTC)`,
    seconds: (label: string) => `${label}(초)`,
    won: (label: string) => `${label}(원)`,
    id: "ID",
    who: "누가",
    action: "사람 행동",
    runId: "실행 ID",
    runStarted: "실행 시작",
    source: "곳",
    brand: "브랜드",
    errorKind: "오류 종류",
    tenantId: "고객사 ID",
    detailJson: "내용(JSON)",
    from: "시작일",
    to: "끝일",
    recon: {
      id: "건 ID",
      mall: "판매 곳",
      periodFrom: "정산 기간 시작",
      periodTo: "정산 기간 끝",
      statements: "정산서 수",
      txns: "입금 수",
    },
  },
} as const

/** 곳 이름 + 바꿀 수 없는 기준(시안 B 「모의몰 O(정산일 기준)」) — 화면 표와 내보낸 파일이 같은 글(T-53) */
export const sourceName = (r: { source: string; name: string }) => {
  const note = COPY.screens.sales.sourceNote[r.source]
  return note ? `${r.name}(${note})` : r.name
}
