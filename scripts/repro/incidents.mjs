// 재현 기록의 사고 넷(먼저 순서 9 · D-037 · docs/repro-log.md R-101 – R-104)
// 사고마다 막는 장치를 하나씩 걷어낸 옛 꼴 갈래(scripts/repro/patches/<갈래>.patch)와 그 갈래에서 빨강이어야 할 시험,
// 그리고 갈래를 모두 얹은 옛 꼴(<사고>.patch)에서 돌릴 장면(scripts/repro/scenario.mjs)
// 패치를 다시 만들 때: 레포 밖 worktree를 지금 코드로 맞춘 뒤 그 장치를 걷어내고 `git diff -U2`(합친 패치는 갈래를 모두 얹은 diff)

/**
 * @typedef {{ project: "unit" | "db" | "e2e", file: string, grep?: string }} TestRef grep은 vitest -t(정규식)
 * @typedef {{ key: string, device: string, oldForm: string, tests: TestRef[] }} Variant
 * @typedef {{ id: string, title: string, oldForm: string, variants: Variant[] }} Incident
 */

/** @type {Record<string, Incident>} */
export const INCIDENTS = {
  duplicate: {
    id: "R-101",
    title: "중복 집계",
    oldForm:
      "받은 줄을 같은 줄인지 보지 않고 넣고 그날 합계에 더함 · 임대 번호를 보지 않음 · 계정 잠금 없음 · 첫 페이지 다시 받음을 못 알아챔",
    variants: [
      {
        key: "duplicate-sum",
        device:
          "원본 고유 제약(외부 ID + 내용 해시) · 집계는 지금 판에서 다시 계산(queue.mjs writeRows · rebuildTotals)",
        oldForm: "받은 줄을 모두 넣고 그날 합계에 더해 감",
        tests: [
          { project: "db", file: "test/db/versions.test.mjs", grep: "V3 " },
          { project: "e2e", file: "test/e2e/versions.test.mjs", grep: "V13" },
        ],
      },
      {
        key: "duplicate-lease",
        device: "임대 번호 · 만료 확인(queue.mjs guarded)",
        oldForm: "멈췄다 돌아온 옛 작업자의 늦은 쓰기도 받음",
        tests: [
          {
            project: "db",
            file: "test/db/queue.test.mjs",
            grep: "C8|C9|잠금을 기다리는 동안|C14 .*새 꼴",
          },
        ],
      },
      {
        key: "duplicate-lock",
        device: "계정 행 잠금(queue.mjs writeRows FOR UPDATE OF a)",
        oldForm: "같은 계정의 두 작업이 판 견주기를 동시에 함",
        tests: [
          { project: "db", file: "test/db/versions.test.mjs", grep: "V18" },
        ],
      },
      {
        key: "duplicate-firstsig",
        device:
          "같은 페이지 중복을 그 기간의 첫 페이지와도 견줌(run.mjs fetchChecked)",
        oldForm: "바로 앞 페이지와만 견줌(순서 5 명세 F06의 첫 글)",
        tests: [
          {
            project: "unit",
            file: "test/unit/collect-guards.test.mjs",
            grep: "첫 페이지를 다시 주면",
          },
        ],
      },
    ],
  },
  missing: {
    id: "R-102",
    title: "누락",
    oldForm:
      "겹치지 않고 다음 100건으로 · 빠졌는지 견주지 않음 · 응답이 덮은 끝을 보지 않음 · 증분을 되감지 않음",
    variants: [
      {
        key: "missing-overlap",
        device: "모의몰 O 다음 오프셋 20건 겹침(sources.mjs mallO)",
        oldForm: "다음 오프셋 = offset + 100",
        tests: [
          {
            project: "e2e",
            file: "test/e2e/versions.test.mjs",
            grep: "5건: 20건 겹쳐",
          },
        ],
      },
      {
        key: "missing-gap",
        device: "첫/끝 total 견주기 → 「빠졌을 수 있음」(sources.mjs mallO)",
        oldForm: "total을 견주지 않음",
        tests: [
          {
            project: "e2e",
            file: "test/e2e/versions.test.mjs",
            grep: "30건\\(many\\)",
          },
        ],
      },
      {
        key: "missing-partial",
        device:
          "응답이 덮은 끝 → 남은 구간을 이어 받음(sources.mjs P · C · O · M)",
        oldForm: "요청한 끝까지 받은 것으로 침",
        tests: [
          { project: "e2e", file: "test/e2e/collect.test.mjs", grep: "C19" },
        ],
      },
      {
        key: "missing-rewind",
        device: "모의몰 L 증분 = 마지막 반영 − 5분(sources.mjs mallL)",
        oldForm: "마지막 반영 시각부터",
        tests: [
          {
            project: "unit",
            file: "test/unit/collect-guards.test.mjs",
            grep: "모의몰 L 증분",
          },
        ],
      },
    ],
  },
  "late-amount": {
    id: "R-103",
    title: "뒤늦게 바뀐 금액",
    oldForm:
      "어제 · 오늘만 다시 받음 · 판을 견주지 않고 마지막에 받은 것으로 덮음",
    variants: [
      {
        key: "late-window",
        device:
          "겹쳐 받는 날 수 7일(config.mjs WINDOW_DAYS · queue.mjs jobWindow)",
        oldForm: "2일(어제 · 오늘)",
        tests: [
          {
            project: "unit",
            file: "test/unit/collect-guards.test.mjs",
            grep: "오늘을 넣어 지난 7일",
          },
        ],
      },
      {
        key: "late-versions",
        device:
          "판 규칙(versions.mjs decide — 수정 버전 · 수정 시각 · 같은 판 다른 내용은 「확인 필요」)",
        oldForm: "마지막에 받은 것을 지금 판으로",
        tests: [
          { project: "db", file: "test/db/versions.test.mjs", grep: "V4 |V5" },
          { project: "e2e", file: "test/e2e/versions.test.mjs", grep: "V1 " },
        ],
      },
    ],
  },
  "auth-stop": {
    id: "R-104",
    title: "인증 만료 뒤 멈춤",
    oldForm:
      "토큰을 새로 받지 않음 · 연결 정보가 틀려도 다시 해 봄 · 끝내 실패를 알리지도 멈추지도 않음 · 다시 연결이 작업을 이어 받게 하지 않음",
    variants: [
      {
        key: "auth-renew",
        device: "401이면 토큰을 한 번 새로 받아 같은 요청(http.mjs send)",
        oldForm: "그 작업을 실패로",
        tests: [
          { project: "e2e", file: "test/e2e/collect.test.mjs", grep: "C16" },
          {
            project: "unit",
            file: "test/unit/collect-guards.test.mjs",
            grep: "한 번 만료",
          },
        ],
      },
      {
        key: "auth-final",
        device:
          "연결 정보가 틀리면 재시도 없이 끝내 실패(http.mjs auth_invalid final)",
        oldForm: "다른 실패처럼 다시 해 봄",
        tests: [
          { project: "e2e", file: "test/e2e/collect.test.mjs", grep: "C24" },
          {
            project: "unit",
            file: "test/unit/collect-guards.test.mjs",
            grep: "인증이 없는 곳",
          },
        ],
      },
      {
        key: "auth-alert",
        device:
          "끝내 실패 → 알림 · 잇단 실패면 저절로 멈춤(queue.mjs failedFinal)",
        oldForm: "끝내 실패를 적기만",
        tests: [
          { project: "db", file: "test/db/ops.test.mjs", grep: "T-72" },
          {
            project: "e2e",
            file: "test/e2e/auth-stop.test.mjs",
            grep: "모의 매체 M",
          },
        ],
      },
      {
        key: "auth-reconnect",
        device:
          "다시 연결 → auth_invalid 작업을 다시 대기(커서 그대로) · 저절로 멈춤도 풂(ops/sources.ts reconnectSource)",
        oldForm: "자격만 저장",
        tests: [
          { project: "e2e", file: "test/e2e/mock.test.mjs", grep: "T-69" },
          {
            project: "e2e",
            file: "test/e2e/auth-stop.test.mjs",
            grep: "모의 매체 M",
          },
        ],
      },
    ],
  },
}
