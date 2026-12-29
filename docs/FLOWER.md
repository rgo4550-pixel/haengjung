# C 무궁화 꽃이 피었습니다 

게임 id는 `flower`. 구조 약속은 `docs/GAMES.md`를 따른다. 숫자는 시험하며 다듬는다.

## 규칙 (사용자 확정: 걸리면 탈락이 아니라 뒤로 날려 보낸다)
1. **개인전, 전원 동시.** 최대 95명이 출발선에 서고, 60m 앞 무궁화나무 아래 술래(커다란 호랑이)에게 간다.
2. **제한 시간 2분 30초.** 3,2,1 뒤 시작.
3. 술래가 나무를 보고 "무궁화 꽃이 피었습니다"를 외치는 동안 **연타하면 전진**한다. 빨리 누를수록 빠르다.
4. **멈추기가 핵심.** 손을 떼도 속도에 따라 0.2~0.8초 미끄러진다. 욕심내면 못 멈춘다.
5. **외치는 빠르기가 매번 무작위로 다르다**(사용자가 꼽은 핵심 재미). 느릿느릿(4.6~6초), 보통(2.9~3.7), 빠르게(1.8~2.3), 번개(1.25~1.5), 뜸 들이기('피었습니……다!'), 휘리릭(느리게 시작해 뒤를 몰아치기). 같은 방식이 잇달아 나오지 않고, 뒤로 갈수록 빠른 것과 속임수가 많다. 한 판 안에서는 모두에게 똑같다.
6. 술래가 돌아본 뒤 0.3초가 지나서도 움직이거나 누르면 **걸린다.** 물풍선을 맞고 8m 뒤로(여러 번 걸리면 7, 6, 5, 4m로 줄어든다) 날아가 2초 동안 넘어져 있다. **탈락은 없다.** 다음 외침에 다시 출발한다.
7. 두 번 연속 걸리지 않고 멈추면 '얼음!' 보너스로 다음 출발이 조금 빠르다.
8. 술래에게 닿으면 **도착.** 도착 순서가 등수. 도착한 사람은 나무 옆에서 응원한다.
9. 끝: 시간이 다 되거나 모두 도착. 못 간 사람은 간 거리로 등수를 매긴다. 마지막 20초는 음악과 외침이 빨라진다.
10. 시상식 1·2·3위 → 최종 결과(기록, 걸린 횟수, 한 번도 안 걸린 '얼음왕').

공정함: 술래가 돌아보는 시각표는 관리자 화면이 출발 때 정해 모두에게 준다. 판정은 각 휴대폰이 맞춘 시계로 하므로 통신이 느려도 억울하게 걸리지 않는다.

## 장면 약속 (js/scene/flower*.js, 그래픽 담당)
```js
scene.setMode('flower-lobby' | 'flower-play' | 'flower-podium')
scene.update(dt, {x, v, finish, flower})
  // x, v: idx별 간 거리(m, 0..GOAL_M)와 속도(m/s). 달리기왕과 같은 배열 모양
  // flower: {phase:'ready'|'count'|'play'|'over', it:{pose:'away'|'turn'|'look'|'back', k:0..1, t}, me, left}
  //   away 나무를 보고 외침(k = 외친 정도), turn 휙 돌아봄, look 노려봄, back 다시 나무로
scene.flower.setPlayers({ids, me, view:'me'|'watch'})
scene.flower.caught(idx, {from, to})   // 술래가 물풍선을 던져 맞힘. 물보라, 날아가 구르고, 젖은 채 일어남
scene.flower.arrive(idx, place)        // 술래를 '터치'하고 나무 옆으로 가 환호
scene.flower.safe()                    // 내가 아슬아슬하게 멈춤: '얼음!' 순간 연출
scene.punch(power)                     // 내 연타
```

## 통신 (팀장). `createNet({game:'flower'})`
```js
'state' {phase:'lobby'|'racing'|'ceremony', round, startAt, seed, entrants:[idx], ceremonyAt}   // 달리기와 같은 phase 이름
'snapshot' {round, t, x:Float32Array(없는 자리 -1), finish:Map(idx→ms), caught:Uint8Array}      // 초당 5번
'ranking' [{idx, name, x, finishMs|null, caught}]   // 순위대로
net.sendProgress({x, v, t, finishMs, caught})
net.adminStart(); net.adminFinishNow(); net.adminLobby(); net.adminKick(idx); net.adminClearAll()
```
시각표는 `makeCalls(state.seed)`로 누구나 똑같이 만든다. 관리자 화면도 `itAt(calls, elapsed)`로 술래의 지금 모습을 안다.

## 화면 (js/ui/flower.js, css/flower.css) → `ui.flower`
```js
ui.flower.showPlay({watching})                 // 경기 화면. 버튼 이름은 '살금살금'
ui.flower.update({t, left, it, x, rank, total, home, caught, streak, moving, xs, finish, entrants, myIdx, colorOf, watching, down})  // 매 프레임
   // it = itAt() 결과. it.said 0..1에 맞춰 '무궁화 꽃이 피었습니다' 열 글자가 한 자씩 크게 켜지고, look이면 '멈춰!' 경고
ui.flower.caught({n})  ui.flower.safe({streak, close})  ui.flower.bonus()   // 잠깐 뜨는 글자
ui.flower.showArrive({rank, ms})               // 도착. 이어서 구경
ui.flower.showTimeUp({rank, x})                // 시간 끝, 도착 못 함
ui.flower.showResults({ranking, myIdx, colorOf})   // 최종 결과. 기록 또는 간 거리, 걸린 횟수, '얼음왕'(한 번도 안 걸린 사람 중 가장 앞선 사람)
```
대기실·3,2,1·시상식은 달리기왕의 `ui.showLobby / showCountdown / showCeremony`를 그대로 쓴다.

## 소리 (fx.js)
```js
sound.prepare('flower')
sound.chant({say, left, style})   // 술래의 외침을 say(ms) 길이에 맞춰 시작한다. left는 남은 ms(중간에 들어온 사람)
sound.chant(null)                 // 외침을 멈춘다
sound.play('turn' 휙 돌아봄+쿵, 'splash' 물풍선, 'throw' 던짐, 'ice' 아슬아슬 멈춤, 'arrive' 술래 터치, 'gasp' 다 같이 헉, 'sneak' 내 살금 발소리(power))
sound.music('flower', 초)         // 외치는 동안의 곡. sound.musicDuck(true)면 노려보는 동안 확 줄인다
fx.splash(big)                    // 화면에 물이 튐(내가 맞음)   fx.frost() 화면 가장자리 얼음   fx.tapBurst(..., 'sneak')
```
