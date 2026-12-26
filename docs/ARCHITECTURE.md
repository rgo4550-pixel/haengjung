# 행정초 달리기 왕 — 구조와 모듈 약속

휴대폰 세로 화면에서 60~70명(최대 95명)이 동시에 달리는 실시간 웹 게임.
큰 화면은 없다. 모든 참가자가 자기 휴대폰에서 버튼을 연타하며 동시에 전원의 경기를 본다.
빌드 단계 없음: 순수 ES 모듈, 정적 호스팅. 외부에서 불러오는 것은 Google Fonts와 Firebase SDK뿐.

## 흐름
1. 첫 화면: 행정초 로고가 둥둥 뜸 + `press to start` + 오른쪽 아래 `제작 : 행정초 귀여운 친목회장`. 누르면 입장
2. 닉네임 입력 → `행정초 운동장으로 이동중...` → 경기장
3. 경기장에 들어오면 게임 방법 팝업(`확인`으로 닫음)
4. 관리자가 `시작` → 모든 휴대폰에 3, 2, 1 → 출발
5. 버튼 연타로 달림. 빨리 누를수록 빠름. 보통 연타(초당 5~6회)로 30~40초
6. 꼴찌까지 결승선을 통과하면 끝 → 3등, 2등, 1등 순서로 시상식 → 전체 순위표(꼴찌까지 스크롤)

## 서버 구조
Firebase Realtime Database 하나, 방도 하나(`/game`). 참가자는 로그인하지 않는다
(익명 로그인은 같은 와이파이에서 시간당 100개 제한에 걸릴 수 있음). 관리자만 익명 로그인 + 관리자 암호.

휴대폰 → (초당 4회) 자기 위치 → DB → 관리자 화면이 모아서 (초당 5회) **전원 위치를 문자열 하나로** 중계 → 모든 휴대폰.
서로가 서로를 직접 구독하면 하루 다운로드 무료 한도(360MB)를 몇 판 만에 넘기 때문이다.
완주 기록은 각 휴대폰이 출발 순간부터 잰 `finishMs`라서 통신 지연이 순위에 영향을 주지 않는다.

## 모듈과 담당 (자기 파일만 수정한다)
| 파일 | 담당 |
|---|---|
| `js/scene.js` (+`js/scene/*`) | 그래픽 |
| `js/physics.js`, `tools/test-physics.mjs` | 물리 |
| `js/net.js` (+`js/net/*`), `database.rules.json`, `firebase.json`, `tools/loadtest.mjs`, `tools/test-net.mjs` | 서버 |
| `js/ui.js`, `css/style.css`, `index.html`, `admin.html`, `js/admin-ui.js` | 화면 |
| `js/fx.js` | 타격감 |
| `js/config.js`, `js/main.js`, `js/admin.js`, `docs/`, `README.md` | 팀장 |

선수는 `idx`(0..94 정수)로 부른다. 배열은 모두 `idx`로 찾고, 없는 자리의 위치는 `-1`.

### physics.js — DOM 없음, Node에서도 동작, 결정적
```js
createRunner() → r            // {x(m), v(m/s), t(ms), finishMs|null, lastTap}
tap(r, tMs) → boolean         // 출발 뒤 경과 ms. 너무 빠른 연타/완주 뒤/t<0이면 false
advance(r, tMs)               // tMs까지 고정 간격으로 진행. 큰 간격(화면 꺼짐)도 정확. finishMs는 보간
advanceIdle({x,v,t}, tMs) → {x,v,t,finishMs|null}  // 연타 없는 선수의 예측(끊긴 참가자용), advance와 같은 식
speedRatio(v) → 0..1          // 화면·효과용
rank({x, finish}, idx, entrants) → 1..n   // 완주자는 기록순, 그다음 거리순
sortRanking([{idx,finishMs}]) → 순위순
```
연타를 멈춘 사람도 반드시 완주해 경기가 끝나야 한다(천천히 조깅 + 45초부터 점점 빨라지는 막판 응원). 아무도 안 눌러도 75초 안에 끝난다.

### net.js
```js
createNet({ demo:boolean }) → net      // demo면 Firebase 없이 가짜 선수 69명과 자동 진행
net.on(event, cb) → off                // 늦게 구독해도 마지막 값을 바로 한 번 준다
  'connection' boolean
  'state'    {phase:'lobby'|'racing'|'ceremony', round, startAt, entrants:number[], ceremonyAt}  // 시각은 서버 ms
  'roster'   Map<idx,{idx,name}>
  'snapshot' {round, t, x:Float32Array(95), finish:Map<idx,ms>}  // t=출발 뒤 ms
  'ranking'  [{idx,name,finishMs}]      // ceremony에서 확정된 전체 순위
  'kicked'
net.serverNow() → ms
net.join(name) → Promise<{idx}>        // 실패 시 Error.code: 'full'|'offline'|'unconfigured'. 관리자가 없어도 가능
net.resume() → Promise<{idx,name}|null> // 새로고침 복귀(sessionStorage)
net.sendProgress({x,v,t,finishMs})     // 매 프레임 불러도 됨. 내부에서 초당 4회로 제한, 완주는 즉시+확실히 전달
// 관리자(admin.html)
net.adminLogin(password) → Promise     // Error.code:'wrong-password'|'unconfigured'
net.adminStart(); net.adminFinishNow(); net.adminLobby(); net.adminKick(idx); net.adminClearAll()
```
- `racing`은 3,2,1을 포함한다: `serverNow() < startAt`이면 카운트다운.
- `entrants`에 없는 사람(경기 중 입장)은 이번 판은 구경한다. 시작 때 접속이 끊긴 사람은 entrants에서 뺀다.
- 꼴찌가 완주하면 관리자 쪽 코드가 자동으로 `ceremony`로 넘긴다. 관리자가 새로고침해도 이어진다.

### scene.js — three.js(`js/vendor/three.module.min.js`)
```js
createScene(canvas) → scene
scene.setRoster(Map, myIdx|null)
scene.setMode('title'|'lobby'|'race'|'watch'|'podium')
   // title: 첫 화면 배경, lobby: 출발선에 모인 전원, race: 나를 따라가는 카메라, watch: 선두~꼴찌를 훑는 구경 카메라
scene.update(dtSec, {x:Float32Array, v:Float32Array, finish:Map})   // main이 매 프레임 호출. 그리기 포함
scene.punch(power 0..1)                // 연타 순간의 화면 반동·먼지
scene.showPodium(ranking상위3, stage)  // stage 0=빈 시상대, 1=3등, 2=2등, 3=1등(+축포)
scene.colorOf(idx) → '#rrggbb'         // 캐릭터 대표색. UI의 미니 트랙과 순위표가 같이 씀
scene.setViewport({bottom:px})         // 아래쪽 버튼 패널에 가려지는 높이
scene.setQuality(0|1|2); scene.info() → {drawCalls, triangles}; scene.dispose()
```

### ui.js
```js
createUI(root) → ui    // index.html의 #app. canvas#scene, #tapHost, canvas#fx는 index.html에 있음
ui.showTitle() → Promise            // 누르면 resolve
ui.askNickname(tryJoin) → Promise   // tryJoin(name)이 Error를 던지면 사유를 보여주고 다시 입력
ui.showTravel(ms) → Promise         // '행정초 운동장으로 이동중...'
ui.showHowto() → Promise            // '확인'으로 닫힘
ui.showLobby({count, names, me}); ui.showCountdown(3|2|1|0)   // 0='출발!'
ui.showRace({watching}); ui.updateRace({rank,total,t,x,v,xs,finish,entrants,myIdx,roster,colorOf})
ui.showFinish({rank,ms}); ui.showCeremony(stage, entry|null, {me}); ui.showResults(ranking, myIdx, colorOf)
ui.setConnection(bool); ui.toast(text); ui.showFatal(title, body)
ui.panelHeight() → px               // 버튼 패널 높이
```
`js/admin-ui.js`: `createAdminUI(root, handlers{login,start,finishNow,lobby,kick,clearAll}) → {showLogin(err), showPanel(), update({state,roster,online,finishCount,elapsed,connected}), showFatal}`

### fx.js
```js
createTapButton(host, {onTap(timeStampMs)}) → {setEnabled(b), setSpeed(0..1), destroy()}
   // pointerdown 즉시 반응. 여러 손가락 허용. onTap이 false를 돌려주면 효과를 줄인다
createFx(canvas) → {tapBurst(x,y,power), confetti(), speedLines(0..1), update(dt), resize()}
sound.unlock(); sound.play('tap'|'count'|'go'|'finish'|'drum'|'fanfare'|'click', {power}); sound.setMuted(b); sound.muted
sound.music(name|null, 초); // 배경음악(js/music.js). 매 프레임 부른다. 모든 휴대폰이 서버 시각으로 같은 지점을 재생
sound.musicReady(name); sound.musicPlaying // {name, at}
```

## 공통 규칙
- 대상은 성인 교사. 휴대폰 세로(360~430px)가 기준이고 PC에서는 가운데 세로 화면으로 보인다.
- 색: 로고의 보라 `#3f2f4f`, 빨강 `#c8352b`, 초록 `#549b3d`, 노랑 `#ffe600` + 맑은 운동장 하늘. 글꼴: 제목 `Jua`, 본문 `Noto Sans KR`.
- 사용자 입력(닉네임)은 `textContent`로만 넣는다. 확대·선택·길게 누르기 메뉴가 연타를 방해하지 않게 한다.
- `prefers-reduced-motion`을 존중하고, 중저가 안드로이드에서 70명 30fps 이상을 목표로 한다.
- 데모: `index.html?demo`는 Firebase 없이 전체 흐름이 돌아간다.
