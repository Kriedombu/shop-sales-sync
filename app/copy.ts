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
    navSettings: "설정",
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
        pngFailed: "그림을 만들지 못했습니다",
        pngFailedHelp: "잠시 뒤 다시 시도하거나 PDF로 내보내세요.",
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
        resync: "처음부터 다시 받기",
        file: "파일 넣기",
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
        auth: "인증이 여러 번 거절되어 멈췄습니다. 연결 화면에서 다시 연결한 뒤 다시 돌리세요.",
        other:
          "재시도를 다 쓰고 멈췄습니다. 작업 상세에서 까닭을 보고 다시 돌리세요. 확인함을 누르면 이 띠에서 빠집니다.",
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
        error: "실행 목록을 불러오지 못했습니다",
        loading: "실행 목록을 불러오는 중",
        cols: {
          started: "시작",
          trigger: "계기",
          jobs: "작업",
          fetched: "가져옴",
          inserted: "새로",
          deduped: "중복",
          retries: "재시도",
          took: "소요",
          state: "상태",
          menu: "더보기",
        },
        triggerFilter: {
          label: "계기",
          all: "계기 전체",
          cron: "예약",
          manual: "지금 수집",
          recollect: "기간 다시 수집",
          resync: "처음부터 다시 받기",
          file: "파일 넣기",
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
          "source.threshold": "저절로 멈춤 기준 바꿈",
          "source.reconnect": "다시 연결",
          "source.connect": "연결 추가",
          "fault.set": "사고 스위치",
          "fault.clear": "사고 스위치 모두 끔",
        },
        faultSet: (on: boolean, fault: string) =>
          `사고 스위치 ${on ? "켬" : "끔"} · ${fault}`,
        faultClear: (n: number) => `사고 스위치 모두 끔 · ${n}개`,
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
          `고른 기간이 ${days}일입니다. 끝일을 당기거나 두 번에 나눠 넣으세요.`,
        badRange: "기간을 확인하세요",
        badRangeHelp: "시작일은 끝일보다 앞이고 끝일은 오늘까지입니다.",
        done: "기간 다시 수집을 시작했습니다",
        doneHelp: (from: string, to: string, jobs: number) =>
          `${from} - ${to} · 작업 ${jobs}개를 넣었습니다.`,
      },
      resync: {
        title: "처음부터 다시 받을까요?",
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
          "고른 곳은 지금 처음부터 다시 받는 중입니다. 끝난 뒤 다시 누르세요.",
        done: "처음부터 다시 받기를 시작했습니다",
        doneHelp: (jobs: number) =>
          `작업 ${jobs}개를 넣었습니다. 받는 동안 숫자가 잠시 모자랄 수 있습니다.`,
      },
      cancel: {
        title: "이 실행을 취소할까요?",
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
        tooLongHelp: "기간을 줄이세요.",
        done: "수집 로그를 내려받았습니다",
      },
      dialogError: {
        title: "보내지 못했습니다",
        detail:
          "서버에 닿지 못했습니다. 잠시 뒤 다시 시도하세요. 넣은 값은 그대로 있습니다.",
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
        errorHelp: "잠시 뒤 다시 시도하세요. 다른 칸은 그대로 볼 수 있습니다.",
        none: "—",
        unchecked: (n: number) => `확인 전 ${n}줄`,
        notAcked: "확인 전",
        ack: "확인함",
        ackLabel: (where: string) => `${where} 줄 확인함`,
        acked: (by: string, at: string) => `${by} · ${at}`,
        ackFailed: "확인을 남기지 못했습니다. 잠시 뒤 다시 누르세요.",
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
      errorHelp: "잠시 뒤 다시 시도하세요. 다른 칸은 그대로 볼 수 있습니다.",
      viewerTitle: "관리자만 할 수 있습니다",
      viewerDescription: (what: string) =>
        `조회자로 보고 있습니다. ${what}은 관리자에게 부탁하세요. 보기 · 거르기 · 내보내기는 할 수 있습니다.`,
      none: "—",
    },
    costs: {
      title: "비용 · 목표",
      description:
        "넣은 비용으로 공헌이익 · 순이익 · 손익분기를 계산하고, 목표로 진도를 봅니다.",
      viewerWhat: "비용 · 목표 넣기와 바꾸기",
      tabsLabel: "비용 · 목표 종류",
      targetsTab: "목표",
      breakeven: {
        title: "손익분기 광고 대비 매출",
        description: (from: string, to: string) =>
          `광고 대비 매출이 이 값보다 낮으면 광고비를 쓴 만큼 손해입니다(매출 ÷ 공헌이익 · ${from}-${to} 실적 기준).`,
        none: "원가율 · 수수료율을 넣으면 계산합니다",
        error: "손익분기를 불러오지 못했습니다",
        cols: {
          brand: "브랜드",
          margin: "공헌이익률",
          roas: "손익분기 광고 대비 매출",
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
        `${target}마다 값과 적용 시작일을 넣고 저장하세요. 엑셀 · CSV 파일로 한꺼번에 넣을 수도 있습니다.`,
      error: (tab: string) => `${tab}를 불러오지 못했습니다`,
      file: {
        button: "엑셀 · CSV로 넣기",
        label: (tab: string) => `${tab} 엑셀 · CSV로 넣기`,
        acceptLabel: "CSV · 엑셀(.xlsx)",
        help: "첫 줄 머리: 대상 · 값 · 적용 시작일(YYYY-MM-DD) — 내보낸 파일 꼴 그대로 넣을 수 있습니다.",
        export: "내보내기",
        exportLabel: (tab: string) => `${tab} 내보내기`,
        exportItem: (format: string) => `${format}로 내려받기`,
        pending: "파일을 읽고 넣는 중…",
        done: (n: number) => `파일에서 ${n}줄을 넣었습니다.`,
        failed: "파일을 넣지 못했습니다 — 하나도 넣지 않았습니다",
        sheet: {
          type: "CSV(.csv)나 엑셀(.xlsx) 파일만 넣을 수 있습니다.",
          size: "파일이 너무 큽니다(900KB까지).",
          read: "파일을 읽지 못했습니다. CSV는 UTF-8로 저장하세요.",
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
          unknown: "대상을 찾을 수 없습니다(이름이나 코드를 확인하세요)",
          duplicate: "같은 대상 · 적용 시작일이 앞 줄에 있습니다",
          required: "대상을 넣으세요",
        },
        value: {
          rate: "0 이상 100 미만으로 넣으세요(소수 넷째 자리까지).",
          won: "0부터 1,000,000원까지 정수로 넣으세요.",
          format: "숫자로 넣으세요.",
        },
        effectiveFrom: "YYYY-MM-DD 꼴의 있는 날짜로 넣으세요.",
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
      saveFailedHelp: "빨간 칸을 고친 뒤 다시 저장하세요.",
      saved: (from: string) => `저장했습니다. ${from}부터 적용합니다.`,
      savedMany: (n: number, from: string) =>
        `저장했습니다. ${n}줄 · ${from}부터 적용합니다.`,
      savedNote: "그 앞 기간 숫자는 바뀌지 않습니다.",
      targets: {
        title: "넣은 목표",
        description: "브랜드 × 달 · 진도는 지난 달과 이번 달만",
        empty: "아직 넣은 목표가 없습니다",
        emptyHelp:
          "아래에서 브랜드 · 달마다 매출 · 광고비 · 광고 대비 매출 목표를 넣으면 통합 매출 지표 칸에 진도가 보입니다.",
        error: "목표를 불러오지 못했습니다",
        cols: {
          month: "달",
          brand: "브랜드",
          sales: "매출 목표",
          ad: "광고비 목표",
          roas: "광고 대비 매출 목표",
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
        roas: "광고 대비 매출 목표",
        roasHelp: "매출 ÷ 광고비 · 소수 둘째 자리까지",
        submit: "목표 저장",
        saved: (month: string) => `저장했습니다. ${month}부터 적용합니다.`,
        failed: "저장하지 못했습니다",
        why: {
          won: "0보다 큰 정수로 넣으세요.",
          roas: "0보다 크고 1,000 이하 · 소수 둘째 자리까지 넣으세요.",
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
      removeTitle: (name: string) => `${name}을(를) 멤버에서 뺄까요?`,
      removeNotes: [
        "그 멤버의 세션이 모두 끝나 바로 로그아웃됩니다.",
        "다시 들어오려면 새 초대 링크가 필요합니다.",
      ],
      removeAction: "빼기",
      changed: "바꿨습니다",
      changedRole: (name: string, role: string) =>
        `바꿨습니다 — ${name}은(는) 이제 ${role}입니다.`,
      removed: (name: string) =>
        `바꿨습니다 — ${name}을(를) 멤버에서 뺐습니다.`,
      failed: "바꾸지 못했습니다",
      lastAdminHelp: (name: string) =>
        `${name}은(는) 마지막 관리자입니다. 다른 멤버를 관리자로 바꾼 뒤 다시 하세요.`,
      pending: {
        title: "대기 중 초대",
        description:
          "아직 쓰지 않은 링크입니다. 링크는 만든 때만 보이므로, 잃었으면 새 링크를 만드세요(앞 링크는 못 쓰게 됨).",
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
        revokeTitle: (name: string) => `${name} 초대를 거둘까요?`,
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
        nameRequired: "이름을 넣으세요.",
        nameTooLong: "40자까지 넣을 수 있습니다.",
        role: "역할",
        failed: "링크를 만들지 못했습니다",
      },
      link: {
        made: (name: string, role: string) =>
          `초대 링크를 만들었습니다 — ${name}(${role})`,
        renewed: (name: string) => `새 초대 링크를 만들었습니다 — ${name}`,
        help: "이 링크는 지금만 보입니다. 7일 안에 한 번 쓸 수 있습니다. 데모는 메일을 보내지 않으니 복사해 전하세요.",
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
        "지워졌거나 이 고객사의 작업이 아닙니다. 수집 로그에서 다시 고르세요.",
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
        attemptsValue: (n: number, max: number) =>
          n === 0 ? "아직 실패 없음" : `실패 ${n}번(최대 ${max}번)`,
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
          inserted: "새로",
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
          title: "토큰이 끝났습니다",
          help: "새 토큰을 받아 다시 시도합니다. 계속 실패하면 연결 관리에서 다시 연결하세요.",
          link: "연결 관리로",
        },
        rate_limited: {
          title: "호출 제한에 걸렸습니다",
          help: "곳이 알려 준 시각 뒤에 저절로 다시 받습니다. 따로 할 일은 없습니다.",
        },
        http_5xx: {
          title: "곳의 서버가 응답하지 못했습니다",
          help: "멈춘 페이지부터 다시 받습니다. 끝내 실패했으면 다시 돌리기를 누르세요.",
        },
        invalid_response: {
          title: "곳이 알 수 없는 응답을 보냈습니다",
          help: "받은 줄은 넣지 않았습니다. 곳이 고쳐진 뒤 다시 돌리기를 누르세요.",
        },
        cursor_expired: {
          title: "재개 지점이 끝났습니다",
          help: "처음부터 한 번 다시 받았는데도 끝났습니다. 수집 로그에서 처음부터 다시 받기를 누르세요.",
        },
        duplicate_page: {
          title: "같은 페이지가 두 번 왔습니다",
          help: "같은 줄을 두 번 넣지 않았습니다. 다시 돌리기를 누르면 멈춘 곳부터 받습니다.",
        },
        lease_expired: {
          title: "처리 시간이 끝났습니다",
          help: "다른 실행이 이어 받습니다. 끝내 실패했으면 다시 돌리기를 누르세요.",
        },
        other: {
          title: "작업이 멈췄습니다",
          help: "사건 줄에서 까닭을 보고 다시 돌리기를 누르세요.",
        },
      } as Record<string, { title: string; help: string; link?: string }>,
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
        attempts: "재시도",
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
        auto_paused: "저절로 멈춤",
        file_rows: "파일 줄",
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
      navViewer: "사고 스위치(관리자만)",
      description:
        "모의 서버에 일부러 문제를 일으켜 수집이 어떻게 버티는지 봅니다 · 내 고객사의 모의 계정에만 걸리고, 켜면 30분 뒤 저절로 꺼집니다",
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
      setOn: "켰습니다. 30분 뒤 저절로 꺼집니다.",
      setOff: "껐습니다.",
      cleared: (n: number) =>
        n > 0 ? `켜진 스위치 ${n}개를 껐습니다.` : "켜진 스위치가 없습니다.",
      what: (source: string, fault: string) => `${source} — ${fault}`,
      unsupported: "이 곳에는 없는 사고입니다.",
      error: "스위치 상태를 불러오지 못했습니다.",
      errorHelp:
        "모의 서버에 닿지 못했습니다. 잠시 뒤 다시 시도하세요 — 수집 데이터는 그대로입니다.",
      setError: "스위치를 바꾸지 못했습니다 — 모의 서버에 닿지 못했습니다.",
      confirm: {
        title: "켜진 사고 스위치를 모두 끌까요?",
        body: (n: number) =>
          `켜진 스위치 ${n}개를 바로 끕니다. 진행 중인 수집은 다음 요청부터 정상 응답을 받습니다.`,
        action: "모두 끄기",
        pending: "끄는 중",
        cancel: "취소",
      },
      viewer: {
        title: "관리자만 볼 수 있습니다",
        description:
          "사고 스위치는 모의 서버에 일부러 문제를 일으키는 시험 도구입니다. 관리자에게 부탁하세요.",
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
    connections: {
      title: "연결",
      preparing: "연결 관리 화면을 준비하고 있습니다.",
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
    allPaused:
      "고른 연결이 모두 멈춰 있어 수집하지 않았습니다. 연결 설정에서 다시 켜세요.",
  },
} as const

/** 곳 이름 + 바꿀 수 없는 기준(시안 B 「모의몰 O(정산일 기준)」) — 화면 표와 내보낸 파일이 같은 글(T-53) */
export const sourceName = (r: { source: string; name: string }) => {
  const note = COPY.screens.sales.sourceNote[r.source]
  return note ? `${r.name}(${note})` : r.name
}
