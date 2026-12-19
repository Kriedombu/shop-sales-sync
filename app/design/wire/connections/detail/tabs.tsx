// 와이어프레임 SC-6 연결 상세 탭 내용(개요 · 기록 · 설정) — 탭마다 그림을 찍으려고 고른 탭을 바꿔 쓴다
import { Region } from "../../box"

export const OVERVIEW = (
  <>
    <Region name="기간 고르기" basis="첫 탭 본문 5/8" lines={1} />
    <Region name="시간축 그림(최근 실행)" basis="6/8 · REQ-39" lines={6} />
    <Region
      name="요약 칸 — 연속 실패 · 반영 기준 · 다음 예정 · 저절로 멈춤 기준"
      basis="요약 칸 4/8(절반) · REQ-30 · REQ-35 · REQ-40"
      lines={2}
    />
    <Region
      name="해결 안내(끝내 실패일 때)"
      basis="경고 · 오류 띠 0/10(근거 없음) · REQ-36"
      lines={1}
    />
  </>
)

export const HISTORY = (
  <>
    <Region
      name="거르기 — 상태 · 계기(표 위 왼쪽)"
      basis="W8d 거르기 8/10 · 상태 6/10(드롭다운 4/6) · 표 위 왼쪽 4"
      lines={1}
    />
    <Region
      name="수집 기록 표 — 시작 · 상태 · 계기 · 걸린 시간 · 가져온 · 새로 · 오류"
      basis="시작 8/8 · 상태 7/7(둘째 열 — 판정 W8-10) · 실행 종류 5/8 · 걸린 시간 8/8 · 행 수 5/8 · 실패 배지 ⓘ 말풍선 + 사건 줄 링크(3/8 · 요구) · 20줄씩(명세)"
      lines={7}
    />
  </>
)

export const SETTINGS = (
  <>
    <Region
      name="연결 정보 — 가려 보인 자격 증명(••••끝 4자) · 다시 연결"
      basis="절 + 설명 3/3 · 가려 보임 0/4(근거 없음 — 요구 REQ-37)"
      lines={2}
    />
    <Region
      name="저절로 멈춤 기준(1-10) · 취소 · 저장"
      basis="기준 칸 0(근거 없음 — 요구 REQ-40) · Cancel 왼쪽 · Save 오른쪽 2/2"
      lines={2}
    />
    <Region
      name="멈추기 · 다시 켜기 안내 글(동작은 머리 오른쪽)"
      basis="멈춤 머리 쪽 7/8 · 설정 본문 0"
      lines={1}
    />
    <Region
      name="위험 구역 — 처음부터 다시 받기"
      basis="위험 구역 1/7(얇음) · 다시 받기 설정 칸 2 · 판정 W8-11 · REQ-42"
      lines={2}
    />
  </>
)
