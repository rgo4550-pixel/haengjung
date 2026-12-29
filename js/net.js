// 실시간 통신의 입구. 화면 코드는 이 파일의 createHub와 createNet만 씁니다. (약속: docs/ARCHITECTURE.md, docs/GAMES.md)
//
//  net/link.js            서버 연결 하나: Firebase 앱, 접속 상태, 서버 시계, 관리자 로그인. 아래 모두가 함께 쓴다
//  net/hub.js             게임을 고르기 전: 관리자가 부른 게임, 게임별 인원
//  net/firebase.js        게임 방 공통(참가자): 자리, 이름, 명단, 새로고침 복귀, 나가기
//  net/firebase-admin.js  게임 방 공통(관리자): 진행 맡기, 선수 소식 모으기, 내보내기
//  net/run.js             달리기왕: 내 위치 보내기, 전원 위치 중계, 순위 확정
//    aggregator.js 위치 모으기·끊긴 사람 대신 달리기   codec.js 전원 위치 ↔ 짧은 문자열   interp.js 움직임 잇기
//  net/tug.js             줄다리기왕: 내 연타 보내기, 줄 위치 중계
//    tug-host.js 대회 진행(심판)   tug-codec.js 상태 ↔ 서버에 넣는 모양
//  net/flower.js          무궁화 꽃이 피었습니다: 내 모습 보내기   flower-host.js 진행표·중계   flower-interp.js 움직임 잇기
//  net/demo.js, tug-demo.js, flower-demo.js   Firebase 없는 체험판
//
// ── 새 게임을 더할 때 ── run.js나 tug.js처럼 createRoom({base:"rooms/<id>"})와 createAdmin으로 파일 하나를 만들고
//  아래 ROOMS에 한 줄 더한다. 규칙(rooms/$game)은 공통이라 다시 게시하지 않아도 된다. 규칙이 정해 둔 것:
//  - 방 이름은 영어 소문자·숫자 2~16자. 관리자가 새 게임 방에 한 번 로그인해야 참가자가 들어올 수 있다
//  - 선수는 state.entrants(",0,3,")에 있을 때만 prog를 쓴다. 칸은 r, t(ms)는 꼭, n(누른 횟수), x y v f a b(숫자), s(40자)
//  - state에 v를 쓰면 고칠 때마다 정확히 +1이어야 한다(옛 관리자 화면의 뒤늦은 저장 막기)
//
// 문서에 없는 추가 기능(두 게임 공통)
//  - roster의 각 사람에 online(접속 중인지)도 들어 있다.
//  - net.adminResume() → Promise<boolean>  새로고침한 관리자가 암호 없이 이어서 진행. false면 adminLogin 필요
//  - 'adminActive' 이벤트(boolean): 관리자 화면이 여러 개면 마지막에 로그인한 화면만 true.
//    false인 화면에서도 시작 등 단추를 누르면 그 화면이 진행을 넘겨받는다.
//  - 관리자 화면 하나가 달리기와 줄다리기 net을 동시에 열고 두 경기를 함께 진행할 수 있다(로그인은 각 net에서 한 번씩).
//  - 경기 중에 net.leave()를 하면 자리는 '끊김'으로 남고, 다시 들어오면 그 자리로 돌아온다.
//  - 화면을 10분 넘게 가려 두면 연결을 끊어 데이터를 아끼고, 다시 보면 저절로 이어진다(관리자 화면 제외).
//  - Error.code: 공통 'offline' | 'rules'(새 규칙을 게시하지 않음) | 'left'(나간 방) | 'not-admin' | 'auth-disabled'(콘솔에서 익명 로그인을 켜지 않음)
//    달리기  'no-players' | 'already-racing'
//    줄다리기 'no-players' | 'already-racing'(경기 중) | 'not-ready'(지금 단계에서 못 누름) | 'one-team'(팀이 하나뿐)
//            | 'finished'(남은 경기 없음 → adminCeremony) | 'bad-teams'(한 팀 10명 초과·겹친 사람)
//            | 'already-started'(대회 중에 팀 수를 바꿈) | 'stale'(다른 관리자 화면이 먼저 바꿈. 다시 누르면 됨)
//  - adminSetTeams는 대진표가 나온 뒤에도 쓸 수 있다. 팀은 그대로 두고 사람만 바뀌며 다음 경기부터 반영된다.
//  - net.demoStart(): 체험판에서 (다시) 시작
//  - createHub/createNet의 config/storage/link 옵션은 tools/의 시험용
//
// 데이터 사용량과 요금 계산: docs/COST.md
import { firebaseConfig } from "./firebase-config.js";
import { createEmitter } from "./net/util.js";
import { createLink } from "./net/link.js";
import { createHub as createLiveHub, createDemoHub } from "./net/hub.js";
import { createRunNet } from "./net/run.js";
import { createTugNet } from "./net/tug.js";
import { createFlowerNet } from "./net/flower.js";
import { createDemoFlowerNet } from "./net/flower-demo.js";
import { createDemoNet } from "./net/demo.js";
import { createDemoTugNet } from "./net/tug-demo.js";

const ROOMS = {
  run: { live: createRunNet, demo: createDemoNet },
  tug: { live: createTugNet, demo: createDemoTugNet },
  flower: { live: createFlowerNet, demo: createDemoFlowerNet },
};

function safeStorage() {
  try { return globalThis.sessionStorage; } catch { return null; } // 쿠키 차단 환경
}

let shared = null;
/** 이 화면의 연결은 하나뿐이다. config를 따로 주면(시험) 새 연결을 만든다 */
const linkFor = ({ link, config }) => link ?? (config ? createLink(config) : (shared ??= createLink(firebaseConfig)));

export function createHub({ demo = false, ...options } = {}) {
  return demo ? createDemoHub() : createLiveHub(linkFor(options));
}

export function createNet({ demo = false, game = "run", storage = safeStorage(), ...options } = {}) {
  const events = createEmitter();
  return demo ? ROOMS[game].demo(events) : ROOMS[game].live(linkFor(options), events, storage);
}
