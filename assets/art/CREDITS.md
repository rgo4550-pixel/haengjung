# 그림 출처

| 파일 | 만든 방법과 출처 | 사용 조건 |
|---|---|---|
| `travel_bg.webp` | Canva 이미지 생성(학교와 벚꽃길). 소유자의 Canva 계정에서 생성 | Canva 이용 약관 |
| `travel_run.webp`, `faces.webp`, `howto_podium.webp` | 이 게임의 3D 캐릭터와 시상대를 그대로 촬영 (`tools/render-art.mjs`) | 이 프로젝트 |
| `runner_*.webp` | 이 게임의 3D 캐릭터 촬영(그래픽 담당) | 이 프로젝트 |
| `howto_tap.webp`, `howto_pull.webp` | 이 게임의 실제 버튼 화면 + Microsoft Fluent Emoji 3D의 손 | MIT |
| `card_run_bg.webp`, `card_run.webp` | 이 게임의 운동장과 3D 캐릭터를 그대로 촬영 | 이 프로젝트 |
| `card_tug_bg.webp` | `travel_bg.webp`(Canva)의 위쪽에 모래 운동장을 이어 붙임 | Canva 이용 약관 |
| `card_tug.webp`, `howto_tug.webp`, `howto_team.webp`, `tug_rope.webp`, `tug_knot.webp` | 이 게임의 3D 캐릭터와 줄 촬영 | 이 프로젝트 |
| `card_flower.webp`, `card_flower_bg.webp`, `howto_flower1~3.webp` | 이 게임의 3D 장면(`js/scene/flower.js`)과 캐릭터 촬영 | 이 프로젝트 |
| `crew.webp`(자리 번호 순서로 95명), `podium.webp` | 이 게임의 3D 캐릭터와 시상대 촬영. 캐릭터 모습을 바꾸면 `faces.webp`와 함께 다시 찍는다 | 이 프로젝트 |
| `logo.svg` | 이 프로젝트의 로고. 글자는 Jua(우아한형제들, OFL 1.1)를 윤곽선으로 바꾼 것이고, 조이스틱과 동전은 Microsoft Fluent Emoji 3D(MIT) | OFL 1.1, MIT |
| `teams.webp` | 팀 동물 16마리(4×4, 순서는 `js/games/tug-rules.js`의 `TEAM_LOOKS`). Microsoft Fluent Emoji 3D (`@lobehub/fluent-emoji-3d` 1.1.0) | MIT |
| `medal1~3.webp`, `crown.webp`, `trophy.webp`, `horn.webp`, `star.webp` | Microsoft Fluent Emoji 3D (`@lobehub/fluent-emoji-3d` 1.1.0) | MIT |
| 소리, 휴대폰, 뒤로, 사람들 아이콘(코드 안) | Phosphor Icons 2.1.1 | MIT |

캐릭터 모습(`js/scene/looks.js`, `models.js`)을 바꾸면 `faces.webp`도 다시 찍어야 순위표 얼굴이 맞는다.

## MIT License
Fluent Emoji: Copyright (c) Microsoft Corporation. Phosphor Icons: Copyright (c) 2023 Phosphor Icons. flag-icons(만국기, `assets/models/flower_flags.webp`): Copyright (c) 2013 Panayiotis Lipiridis.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
