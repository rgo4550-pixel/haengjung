# 행정초 오락실 — 여러 게임을 담는 구조

`docs/ARCHITECTURE.md`(달리기왕의 약속)에 더해지는 약속이다. 무궁화 꽃이 피었습니다의 약속은 `docs/FLOWER.md`에 있다. 게임은 앞으로 계속 늘어난다.
그래서 **공통 껍데기 + 게임별 파일**로 나눈다.

## 전체 흐름
첫 화면 `행정초 오락실` → 닉네임 → `행정초 운동장으로 이동중...` → **게임 선택**(A 달리기왕 / B 줄다리기왕 / C 무궁화 꽃이 피었습니다) → 게임 방법 → 그 게임의 대기실 → 경기.
대기실에서는 `게임 고르기`로 되돌아올 수 있다. 관리자가 "모두 부르기"를 누르면 선택창과 다른 게임 대기실에 있는 사람에게 안내가 뜬다.

| 공통 | 게임별 |
|---|---|
| `js/games.js` 게임 목록, `js/main.js` 껍데기(입장·선택·프레임) | `js/games/run.js`, `js/games/tug.js`, `js/games/flower.js` 한 게임의 진행 (개인전 시상식은 `js/games/ceremony.js`를 함께 쓴다) |
| `js/ui.js`, `css/style.css` | `js/ui/tug.js`, `css/tug.css`, `js/ui/flower.js`, `css/flower.css` |
| `js/scene.js` + `js/scene/*` | `js/scene/tug*.js`, `js/scene/flower*.js` |
| `js/net/firebase.js`(자리·접속·이름) | `js/net/tug*.js`, `js/net/flower*.js`, `js/physics.js`, `js/games/tug-rules.js`, `js/games/flower-rules.js` |

### 새 게임을 추가할 때
1. `js/games.js`에 한 줄  2. `js/games/<id>.js` 진행  3. 화면·장면·관리자 탭  4. 서버 규칙은 `rooms/$game`이 공통이라 **다시 게시하지 않아도 된다**(그렇게 만든다).

## 줄다리기왕 규칙 (`js/games/tug-rules.js`, 팀장 작성·시험 완료. 다른 파일에서 다시 만들지 않는다)
- 팀 최대 10명. 관리자가 무작위로 나누고 손으로 옮길 수 있다. 여러 팀이면 토너먼트(부전승 자동, 3·4위전 없음: 공동 3등).
- 20초 연타. **한 사람당 평균 연타 수**로 겨룬다. 평균이 22번 앞서면 시간 전에 완전히 끌려가 끝(KO).
- 화면의 왼쪽 = a팀 = **청팀**(파랑 `#2f7de1`), 오른쪽 = b팀 = **홍팀**(빨강 `#e8413a`). `pos`: -1..1, `+`면 청팀이 끌어오는 중(줄 가운데 표시가 왼쪽으로).
- 경기에 안 나가는 사람은 운동장 가장자리 응원석에서 **1인칭 시점**으로 본다. 버튼을 누르면 내 손이 응원하고 소리가 난다(서버로는 보내지 않는다).

## 게임 진행 파일 (`js/games/<id>.js`)
`createXxx({ui, fx, scene, sound, button, net, me:{idx,name}, fit, toLobby})` → `{world, kind:'run'|'pull'|'cheer', inLobby, covered, frame(now, dtSec), onTap(stamp) → 세기 0..1|null, wake(), stop()}`
`main.js`가 입장이 끝난 net을 넘겨주고, 매 프레임 `frame()` 뒤에 `scene.update(dt, world)`를 부른다. 나갈 때 `stop()` → `net.leave()`.

## net
```js
createHub({demo}) → hub           // 게임을 고르기 전부터 쓰는 가벼운 연결. 앱·연결은 방과 공유한다
hub.on('call', id|null)           // 관리자가 부른 게임
hub.on('counts', {run:n, tug:n})  // 대기 인원(관리자 화면이 적는다. 없으면 {})
hub.adminCall(id|null)            // 관리자
createNet({demo, game:'run'|'tug'}) → net   // 예전 createNet({demo})는 run과 같다
net.leave() → Promise             // 자리를 비우고 모든 구독을 끊는다. 다른 게임으로 갈 때
```
달리기왕은 지금처럼 `/game`, 줄다리기부터는 `/rooms/<id>`를 쓴다. **새 규칙을 게시하기 전에도 달리기왕은 지금처럼 돌아가야 한다**(줄다리기만 안내 문구와 함께 막힌다: Error.code `'rules'`).
자리 idx·입장·새로고침 복귀·연결·관리자 로그인·kick·clearAll은 모든 게임이 같은 코드를 쓴다.

줄다리기 net:
```js
'state' {phase, round, teams, bracket, match, startAt, result, ceremonyAt, stats}
  phase: 'lobby'    모이는 중
         'teams'    팀 발표. 관리자가 고치는 대로 모두에게 바로 보인다
         'bracket'  대진표 공개, 첫 경기 전
         'match'    3,2,1 포함 경기 중 (serverNow() < startAt이면 카운트다운)
         'result'   방금 끝난 경기의 결과. 7초 동안 넘어지고 환호하는 장면, 그 뒤에는 화면이 알아서 대진표를 보여 준다
         'ceremony' 시상식. ceremonyAt 기준으로 모두 동시에
  round: 경기마다 +1
  teams: [{id,name,color,members:[idx]}]   bracket: tug-rules의 대진표   (빈 값은 [])
  match: {round, index, a:{team, members}, b:{team, members}} | null    // members = 출발할 때 접속해 있던 사람
  result: {winner:'a'|'b', how:'ko'|'time', pos, sumA, sumB, at, mvp:{idx,taps}} | null
  stats: [{idx, name, taps, perSec}]   // 시상식에서만. 대회 전체 연타왕 순
'snapshot' = decodeTug 결과. 초당 5번
net.sendTaps({n, t})     // 매 프레임 불러도 됨. 초당 4번으로 제한, t가 TUG_MS면 마지막 값을 확실히 전달
// 관리자
net.adminMakeTeams(count?); net.adminSetTeams(teams); net.adminOpenBracket(); net.adminStartMatch();
net.adminFinishNow(); net.adminCeremony(); net.adminLobby(); net.adminKick(idx); net.adminClearAll()
```
- `adminStartMatch`는 `bracket`·`result`에서 다음 경기를 시작한다. 한 팀이 통째로 접속해 있지 않으면 상대가 부전승(`how:'bye'`)하고 그다음 경기로 넘어간다.
- 심판은 관리자 화면(`createMatch`)이고 새로고침해도 이어진다. 경기 중에 끊긴 선수는 그때까지의 연타 수로 남는다.
- 팀을 나눈 뒤 들어온 사람은 팀이 없다(구경). 관리자가 팀에 넣을 수 있다.
- 체험판(demo): 나 + 가짜 39명. 대기 → 팀 발표 → 대진표 → 경기들 → 시상식까지 자동으로 돈다. 내 팀의 첫 경기가 가장 먼저 나오게 한다.

## scene
```js
scene.setMode('tug-lobby' | 'tug-match' | 'tug-podium')   // 달리기 모드와 같은 canvas·캐릭터·운동장
scene.tug.setMatch({a:{members,name}, b:{members,name}, crowd:[idx], view:'a'|'b'|'watch', me:idx})
scene.update(dt, {x, v, finish, tug})     // tug: {phase:'ready'|'count'|'pull'|'over', pos, rates:[a…,b…], myRate, winner, how, over: 끝난 뒤 초}
scene.punch(power)                        // 내 연타: 내 캐릭터가 움찔, 화면 반동
scene.tug.cheer(power)                    // 구경 중 탭: 1인칭으로 보이는 내 손이 박수·응원봉
scene.tug.showPodium({first:[idx], second:[idx], third:[idx], names}, stage)   // stage 0..3
```
장면: 운동장 잔디·모래판 가운데 굵은 줄, 가운데 빨간 리본, 바닥 기준선. 양 팀이 줄을 잡고 뒤로 눕듯 버틴다.
팀 힘이 셀수록 발을 구르며 끌어당기고, 밀리는 팀은 발이 질질 끌리며 흙먼지가 난다. 완전히 끌려가면 앞으로 우르르 넘어지고(사람마다 다르게), 이긴 팀은 뒤로 엉덩방아를 찧었다가 일어나 환호한다. 시간 종료 승부도 진 팀은 주저앉는다.
출전 선수 시점: 내 팀 뒤 비스듬한 카메라로 줄과 상대편이 모두 보인다. 내 캐릭터가 눈에 띄어야 한다.

## ui
```js
ui.showGameSelect({games, counts, call}) → Promise<id>;  ui.updateGameSelect({counts, call})
ui.showHowto(gameId = 'run') → Promise
ui.onBack(cb)                      // 대기실의 '게임 고르기'. cb가 null이면 단추를 숨긴다
ui.showCall({title}) → Promise<boolean>   // "관리자가 줄다리기왕으로 불러요" 이동/나중에
ui.tug.showLobby({count, names, me});  ui.tug.showTeams({teams, roster, myIdx})
ui.tug.showBracket({teams, bracket, next, myTeam})       // next = nextMatch 결과
ui.tug.showMatch({match, teams, roster, myIdx, title, role:'a'|'b'|'watch'})   // title '준결승 1경기'
ui.tug.updateMatch({left: 남은 ms, pos, sumA, sumB, avgA, avgB, myTaps})        // 매 프레임
ui.tug.showResult({match, result, teams, roster, myIdx, role});
ui.tug.showCeremony(stage, {teams:[team], roster} | null, {mine});   // 공동 3등이면 teams가 둘
  ui.tug.showResults({standings, teams, roster, stats, myIdx})
```
출전 선수는 `ui.showCountdown`과 버튼(`당겨!`)을 쓰고, 구경하는 사람의 버튼은 `응원!`이다.

## fx
```js
createTapButton(host, {onTap, label}) → {…, setLabel(text)}      // '달려!' | '당겨!' | '응원!'
sound.play(…기존…, 'whistle' 호루라기, 'heave' 영차, 'crowd' 함성, 'slip' 미끄러짐, 'thud' 우르르 넘어짐, 'win' 이김, 'lose' 짐, 'reveal' 팀 발표)
sound.music('lobby'|'race'|'victory'|'tug'|null, 초)
sound.ambience(0..1)      // 응원석 함성. 매 프레임 불러도 된다. 0이면 끈다
sound.prepare('tug')      // 그 게임에 들어갈 때 소리 파일을 미리 받는다
```
