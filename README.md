# 행정초 달리기 왕

휴대폰으로 버튼을 연타해 함께 달리는 실시간 경주 게임입니다. 최대 95명이 동시에 달립니다.

- 참가자 화면: `index.html`
- 관리자 화면: `admin.html`
- 혼자 해 보는 체험판: `index.html?demo` (Firebase 없이 가짜 선수 69명과 달립니다)

## 처음 한 번만: Firebase 준비

1. [Firebase 콘솔](https://console.firebase.google.com)에서 **프로젝트를 만듭니다.** (무료 Spark 요금제로 충분합니다)
2. **Realtime Database**를 만듭니다. 위치는 싱가포르(asia-southeast1), 시작 방식은 **잠금 모드**를 고릅니다.
3. Realtime Database의 **규칙** 탭에 `database.rules.json` 내용을 통째로 붙여 넣고 **게시**를 누릅니다.
4. Realtime Database의 **데이터** 탭에서 관리자 암호를 넣습니다. 맨 위 주소 옆 **+** → 키 `secret` → 그 안에 키 `adminKey`, 값에 **길고 추측하기 어려운 암호**(8자 이상이어야 로그인됩니다. 12자 이상을 권합니다). 이 암호는 저장소 파일이나 단체방에 적지 마세요.
5. **Authentication** → 시작하기 → 로그인 방법에서 **익명**을 켭니다. (관리자 화면만 씁니다. 참가자는 로그인하지 않습니다)
6. 프로젝트 설정 → 내 앱 → 웹 앱(`</>`)을 추가하고, 나온 `firebaseConfig` 값을 `js/firebase-config.js`에 옮겨 적습니다. `databaseURL`이 비어 있지 않은지 꼭 확인하세요.

## 인터넷에 올리기

GitHub Pages가 가장 간단합니다. 저장소 **Settings → Pages → Deploy from a branch → main / (root) → Save**.
1~2분 뒤 `https://아이디.github.io/저장소이름/`으로 열립니다. 관리자 화면은 그 뒤에 `admin.html`을 붙입니다.

## 행사 당일

1. 관리자 화면을 열어 로그인합니다. **경기 중에는 이 화면을 켜 두세요.** 모든 선수의 위치를 모아 휴대폰으로 보내는 역할을 합니다. 게임에 직접 참가하려면 다른 기기를 쓰세요.
2. 화면의 QR코드를 보여 주면 참가자가 들어옵니다.
3. 다 모이면 **시작**을 누릅니다. 모든 휴대폰에 3, 2, 1이 뜨고 출발합니다.
4. 꼴찌까지 들어오면 시상식과 순위표가 자동으로 나옵니다. **다시 하기**를 누르면 다음 판입니다.
5. 끝나면 **전원 내보내기**로 정리합니다. 미리 연습했다면 행사 전에도 한 번 눌러 주세요.

연타를 멈추거나 접속이 끊긴 사람도 천천히 달려 약 68초면 들어오므로 경기는 반드시 끝납니다.

## 고치고 싶을 때

| 바꿀 것 | 파일 |
|---|---|
| 경주 거리(경기 시간), 제작 문구 | `js/config.js` |
| 연타의 힘, 최고 속도, 막판 응원 | `js/physics.js` 맨 위 |
| 첫 화면 제목, 화면 디자인 | `css/style.css`, `js/ui.js` |
| 캐릭터와 운동장 | `js/scene/` |

거리나 속도를 바꿨다면 `node tools/test-physics.mjs`로 경기 시간을 확인하고, `database.rules.json`에 적힌 거리(200m)·최고 속도·최소/최대 기록도 함께 고쳐 다시 게시해야 합니다. 그대로 두면 기록이 서버에서 거절됩니다.
전체 구조는 `docs/ARCHITECTURE.md`에 있습니다. 그림과 3D 모델의 출처는 `assets/art/CREDITS.md`, `assets/models/CREDITS.md`에 있습니다.
