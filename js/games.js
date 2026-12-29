// 게임 목록. 새 게임을 만들면 여기에 한 줄 추가하고 js/games/ 아래에 파일을 둔다(방법: docs/GAMES.md).
// 게임 선택창, 관리자 화면, 서버의 방 이름이 모두 이 목록을 따른다.
export const GAMES = [
  { id: "run", letter: "A", title: "달리기왕", line: "버튼을 연타해 결승선까지 달려요" },
  { id: "tug", letter: "B", title: "줄다리기왕", line: "팀끼리 힘을 모아 줄을 당겨요" },
  { id: "flower", letter: "C", title: "무궁화 꽃이 피었습니다", line: "술래가 돌아보면 멈춰요" },
];
export const gameOf = (id) => GAMES.find((g) => g.id === id) ?? null;
