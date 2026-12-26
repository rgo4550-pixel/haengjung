// 모든 모듈이 함께 쓰는 게임 상수. 값을 바꿀 때는 docs/ARCHITECTURE.md도 확인하세요.
export const CREDIT = "제작 : 행정초 귀여운 친목회장";
export const TRACK_M = 200; // 경주 거리(m)
export const MAX_PLAYERS = 95; // 무료 동시 연결 100개에서 관리자와 재접속 여유를 뺀 수
export const NAME_MAX = 8;
export const COUNTDOWN_MS = 3000; // 3, 2, 1
export const START_LEAD_MS = 4500; // 관리자가 시작을 누른 뒤 출발까지 (3,2,1 포함)
export const SNAPSHOT_HZ = 5; // 전체 위치 중계 횟수(초당)
export const PROGRESS_HZ = 4; // 휴대폰이 내 위치를 올리는 횟수(초당)
