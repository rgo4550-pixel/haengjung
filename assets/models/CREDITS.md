# 3D 모델 출처

`props.glb`는 아래 모델을 한 파일로 합치고, 크기를 맞추고, 색을 정점에 옮겨 담은 것입니다.
전부 **CC0 1.0 (퍼블릭 도메인)** 이라 상업적 이용이 가능하고 출처 표시 의무도 없습니다. 고마움의 뜻으로 적어 둡니다.
내려받은 곳: Mint 무료 모델 라이브러리 (2026-12-26)

| 이름 | 원래 모델 | 만든 이 | 쓰인 곳 |
|---|---|---|---|
| oak | [Low-Poly Game Oak Tree](https://mint.gg/free-3d-models/low-poly-game-oak-tree) | Kenney | 나무, 벚나무(색 변경) |
| forest | [Low-Poly Autumn Forest Tree](https://mint.gg/free-3d-models/low-poly-autumn-forest-tree) | Kenney | 나무, 벚나무(색 변경) |
| pine | [Low-Poly Round Pine Tree](https://mint.gg/free-3d-models/low-poly-round-pine-tree) | Kenney | 소나무 |
| hotdog | [Hot Dog Stand](https://mint.gg/free-3d-models/hot-dog-stand) | Kenney | 간식 매점 |
| booth | [Information Booth](https://mint.gg/free-3d-models/information-booth) | Kenney | 안내소 |
| stand | [Racing Grandstand](https://mint.gg/free-3d-models/grandstand) | Kenney | 결승선 옆 관람석 |
| car | [Luxury SUV](https://mint.gg/free-3d-models/luxury-suv) | Kenney | 학교 앞 주차장 |
| market | [Medieval Market Stand](https://mint.gg/free-3d-models/medieval-market-stand) | Quaternius | 장터 가판대 |
| shiba | [Low-Poly Shiba Inu](https://mint.gg/free-3d-models/low-poly-shiba-inu) | Quaternius | 시상대 옆 강아지 |
| pug | [Low-Poly Pug Dog](https://mint.gg/free-3d-models/low-poly-pug-dog) | Quaternius | 출발선·시상대 옆 강아지 |

달리는 캐릭터, 학교, 트랙, 만국기, 시상대는 이 게임을 위해 코드로 직접 만들었습니다(`js/scene/`).

## 줄다리기 소품 (`tug.glb`)

| 이름 | 원래 모델 | 만든 이 | 쓰인 곳 |
|---|---|---|---|
| megaphone | [Megaphone](https://mint.gg/free-3d-models/megaphone) | Ethan Simon-Law (Poly Haven), CC0 | 응원단장의 확성기 (단순하게 줄임) |
| flag | [Racing Checkered Flag](https://mint.gg/free-3d-models/checkered-flag) | Kenney, CC0 | 팀 깃발 (색 변경) |
| drumBlue, drumRed, cooler, bench, trophy | 직접 만듦 | mojulo 3.3.0(Apache-2.0)으로 설계 | 큰북, 아이스박스, 벤치, 시상대 트로피 |

줄, 리본, 응원 막대, 팀 조끼, 심판의 깃발은 코드로 직접 만들었습니다.

## 무궁화 꽃이 피었습니다 (`flower.glb`, `flower_tiger.webp`, `flower_props.webp`, `flower_bloom.webp`, `flower_flags.webp`)

술래 호랑이, 무궁화나무 줄기, 무궁화 꽃과 잎 그림은 모두 이 게임을 위해 직접 만들었습니다(파이썬으로 모양을 만들고 Blender 5.3.1로 구움). 밖에서 받은 모델은 없습니다.
'술래' 글자의 글꼴은 Jua(우아한형제들, SIL OFL 1.1)입니다. 담장, 울타리, 만국기 줄은 코드로 만들었고(`js/scene/flower-field.js`), 길가의 나무는 위 표의 oak·forest입니다.

만국기 그림 24장(`flower_flags.webp`, 첫 칸이 태극기)은 [flag-icons](https://github.com/lipis/flag-icons) 7.10.0의 4:3 국기를 그대로 모은 것입니다. MIT License, Copyright (c) 2013 Panayiotis Lipiridis. 허가 문구 전문은 `assets/art/CREDITS.md`의 MIT License와 같습니다.
