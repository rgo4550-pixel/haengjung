// 실시간 통신의 입구. 화면 코드는 이 파일의 createNet만 씁니다. (약속: docs/ARCHITECTURE.md)
//
//  net/firebase.js        참가자: 접속, 입장, 내 위치 보내기, 전체 위치 받기
//  net/firebase-admin.js  관리자: 시작·종료, 전원 위치 모아서 중계, 순위 확정
//  net/demo.js            Firebase 없는 체험판(가짜 선수 69명)
//  net/aggregator.js      위치 모으기·끊긴 사람 대신 달리기·경기 종료 판단
//  net/codec.js           전원 위치 ↔ 짧은 문자열
//  net/interp.js          다른 선수의 움직임을 부드럽게 잇기
//
// 문서에 없는 추가 기능
//  - roster의 각 사람에 online(접속 중인지)도 들어 있다.
//  - net.adminResume() → Promise<boolean>  새로고침한 관리자가 암호 없이 이어서 진행. false면 adminLogin 필요
//  - 'adminActive' 이벤트(boolean): 관리자 화면이 여러 개면 마지막에 로그인한 화면만 true.
//    false인 화면에서도 시작 등 단추를 누르면 그 화면이 진행을 넘겨받는다.
//  - adminStart 등의 Error.code: 'no-players'(접속자 없음) | 'already-racing' | 'offline' | 'not-admin'
//    adminLogin의 Error.code: 추가로 'auth-disabled'(콘솔에서 익명 로그인을 켜지 않음) | 'offline'
//  - net.demoStart(): 체험판에서 (다시) 출발
//  - createNet의 config/storage 옵션은 tools/의 시험용
//
// ── 데이터 사용량(70명 한 판, 무료 한도: 하루 360MB·한 달 10GB 다운로드) ──
//  휴대폰 한 대 약 110KB: 전원 위치 문자열(최대 292바이트 + 포장)을 초당 5번 × 약 60초 + 명단 + 순위표
//  관리자 화면 약 1.5~2MB: 70명 × 초당 4번
//  tools/test-net.mjs로 잰 합계는 한 판 약 9MB(암호화 포장 제외, 포함하면 약 10MB) → 하루 30판 정도 가능
//  (모두가 서로를 직접 구독하면 한 판에 100MB가 넘는다)
import { firebaseConfig } from "./firebase-config.js";
import { createEmitter } from "./net/util.js";
import { createDemoNet } from "./net/demo.js";
import { createFirebaseNet } from "./net/firebase.js";

export function createNet({ demo = false, config = firebaseConfig, storage } = {}) {
  const events = createEmitter();
  return demo ? createDemoNet(events) : createFirebaseNet(events, config, storage);
}
